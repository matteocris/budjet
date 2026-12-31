// BudJet – dati locali e sincronizzazione con l'API Apps Script (Compito 2).
//
// - carica(): restituisce subito i dati salvati sul telefono (o null la prima volta)
//   e intanto chiede al foglio quelli aggiornati; quando arrivano emette "aggiornato".
// - salva(azione, dati): mette l'operazione in una coda salvata sul telefono, aggiorna
//   subito la vista (movimento "in attesa") e la invia. Senza rete resta in coda e
//   riparte da sola (evento "online", tentativi a intervalli crescenti, riapertura dell'app).
// - Ogni operazione ha un idCliente: lo stesso idCliente non parte mai due volte
//   e, se il server l'ha già visto, non scrive di nuovo.
//
// Nessun accesso diretto a window, localStorage o fetch: arrivano da fuori,
// così la logica si prova con node --test.

const CHIAVE_STATO = 'budjet.stato';
const CHIAVE_CODA = 'budjet.coda';
const CHIAVE_SCARTATI = 'budjet.scartati';
const CHIAVE_CODA_ROTTA = 'budjet.coda.illeggibile';
const CHIAVE_ANGOLETTO = 'budjet.angoletto'; // pagina Angoletto: ultima lettura per anno
const MAX_SCARTATI = 20;
const MAX_RISPOSTE_STRANE = 8; // risposte illeggibili di fila per la stessa operazione prima di scartarla
const ATTESE = [5000, 15000, 60000, 300000]; // tra un tentativo e l'altro, senza rete
const AZIONI = ['aggiungi', 'modifica', 'elimina'];

// Errori del server dopo i quali conviene riprovare: il movimento resta in coda.
// Oltre a quelli dell'API, i guasti passeggeri di Google che l'API inoltra come errore.
const ERRORI_TEMPORANEI = [/occupato/i, /non autorizzato/i, /riprova/i, /timed out/i, /timeout/i,
  /non disponibile/i, /unavailable/i, /too many/i, /quota/i, /service .* failed/i, /internal error/i, /errore interno/i];

export class ErroreRete extends Error {}

// Risposta arrivata ma senza senso (pagina HTML, errore 5xx): si riprova, ma non all'infinito.
export class RispostaStrana extends ErroreRete {}

export function nuovoIdCliente() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // iPhone con iOS più vecchio di 15.4: stesso formato, da getRandomValues
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function creaStore({
  url,
  token,
  fetch = globalThis.fetch,
  storage,
  ascolta = null, // oggetto con addEventListener (window): si ascolta "online"
  pianifica = (f, ms) => setTimeout(f, ms),
  annulla = (t) => clearTimeout(t),
  timeoutMs = 45000, // l'API aspetta il foglio fino a 20 s, più il tempo di scrittura
  generaId = nuovoIdCliente,
  // Il telefono sa di essere senza rete (navigator.onLine): allora non si prova nemmeno a inviare,
  // e un movimento mai partito resta modificabile in coda.
  inLinea = () => true,
} = {}) {
  const ascoltatori = new Map();
  let stato = leggi(CHIAVE_STATO, null);
  let coda = leggiCoda();
  let inVolo = null; // promessa dell'invio della coda in corso
  let opInVolo = null; // idCliente dell'operazione che sta viaggiando
  let tentativi = 0;
  let timer = null;
  let scritture = 0; // cresce a ogni scrittura riuscita: scarta gli aggiornamenti partiti prima
  let letture = 0; // numero dell'ultima lettura partita: una lettura più vecchia non sovrascrive una più nuova
  const attese = new Map(); // idCliente → {promessa, risolvi}
  const idVeri = new Map(); // tmp-… → M-… per gli "aggiungi" già confermati

  if (ascolta && ascolta.addEventListener) ascolta.addEventListener('online', () => { riprova(); });

  // ---------- memoria del telefono ----------

  function leggi(chiave, predefinito) {
    try {
      const s = storage.getItem(chiave);
      return s ? JSON.parse(s) : predefinito;
    } catch {
      return predefinito;
    }
  }

  function scrivi(chiave, valore) {
    try {
      storage.setItem(chiave, JSON.stringify(valore));
      return true;
    } catch {
      return false; // memoria piena o non disponibile: si continua con i dati in memoria
    }
  }

  // La coda è la cosa più preziosa: se non si riesce a salvarla, l'interfaccia deve saperlo.
  function salvaCoda() {
    if (!scrivi(CHIAVE_CODA, coda)) {
      emetti('errore', { tipo: 'memoria', errore: 'non riesco a salvare la coda sul telefono: non chiudere l\'app finché non è vuota' });
    }
  }

  // Coda illeggibile: non la si cancella, la si mette da parte (si potrà recuperare a mano).
  function leggiCoda() {
    let s = null;
    try { s = storage.getItem(CHIAVE_CODA); } catch { return []; }
    if (!s) return [];
    try {
      const c = JSON.parse(s);
      if (Array.isArray(c) && c.every((op) => op && typeof op.idCliente === 'string' && op.dati)) return c;
    } catch { /* sotto */ }
    try { storage.setItem(CHIAVE_CODA_ROTTA, s); } catch { /* niente da fare */ }
    return [];
  }

  // ---------- eventi ----------

  function on(evento, f) {
    if (!ascoltatori.has(evento)) ascoltatori.set(evento, new Set());
    ascoltatori.get(evento).add(f);
    return () => ascoltatori.get(evento).delete(f);
  }

  function emetti(evento, dati) {
    for (const f of ascoltatori.get(evento) || []) {
      try { f(dati); } catch { /* un ascoltatore rotto non ferma gli altri */ }
    }
  }

  // ---------- rete ----------

  async function chiama(corpo) {
    if (!url || !token) throw new ErroreRete('configurazione mancante: indirizzo o codice segreto');
    const controllo = new AbortController();
    let scaduto = false;
    // Il tempo massimo vale fino alla lettura completa della risposta, non solo fino alle intestazioni.
    const t = setTimeout(() => { scaduto = true; controllo.abort(); }, timeoutMs);
    try {
      let risposta;
      try {
        // text/plain: nessuna richiesta preliminare CORS; il token viaggia nel corpo, non nell'indirizzo.
        risposta = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ ...corpo, token }),
          redirect: 'follow',
          signal: controllo.signal,
        });
      } catch {
        throw new ErroreRete(scaduto ? 'tempo scaduto' : 'rete non disponibile');
      }
      if (!risposta.ok) throw new RispostaStrana('risposta del server ' + risposta.status);
      const lettura = risposta.json();
      const scadenza = new Promise((_, rifiuta) => controllo.signal.addEventListener('abort', () => rifiuta(new Error('abort'))));
      try {
        return await Promise.race([lettura, scadenza]);
      } catch {
        if (scaduto) throw new ErroreRete('tempo scaduto');
        throw new RispostaStrana('risposta non leggibile');
      }
    } finally {
      clearTimeout(t);
    }
  }

  // ---------- vista: stato del foglio + operazioni ancora in coda ----------

  function vista() {
    if (!stato) return null;
    let ultimi = (stato.ultimi || []).map((m) => ({ ...m }));
    for (const op of coda) {
      if (op.azione === 'aggiungi') {
        const nuovi = op.dati.movimenti || (op.dati.movimento ? [op.dati.movimento] : []);
        const temp = nuovi.map((m, i) => ({ ...m, id: idTemporaneo(op.idCliente, i), inAttesa: true }));
        ultimi = [...temp, ...ultimi];
      } else if (op.azione === 'modifica') {
        ultimi = ultimi.map((m) => (m.id === op.dati.id ? { ...m, ...op.dati.movimento, id: m.id, inAttesa: true } : m));
      } else if (op.azione === 'elimina') {
        ultimi = ultimi.filter((m) => m.id !== op.dati.id);
      }
    }
    return { ...stato, ultimi, inAttesa: coda.length };
  }

  function idTemporaneo(idCliente, i = 0) {
    return `tmp-${idCliente}-${i}`;
  }

  function notifica() {
    emetti('aggiornato', vista());
  }

  // ---------- lettura ----------

  function carica() {
    aggiorna().catch(() => {});
    if (coda.length) riprova();
    return vista();
    // Nota per l'interfaccia: chiamare riprova() anche su visibilitychange/pageshow,
    // perché iOS congela i timer quando l'app è in secondo piano.
  }

  async function aggiorna() {
    const partenza = scritture;
    const numero = ++letture;
    let s;
    try {
      s = await chiama({ azione: 'stato' });
    } catch (e) {
      emetti('errore', { tipo: 'rete', errore: e.message });
      throw e;
    }
    if (!s || s.ok !== true) {
      const errore = (s && s.errore) || 'risposta non valida';
      emetti('errore', { tipo: 'server', errore });
      throw new Error(errore);
    }
    // È partita una lettura più nuova: vale quella.
    if (numero !== letture) return vista();
    // Una scrittura è finita mentre leggevamo: questi dati potrebbero non contenerla.
    if (scritture !== partenza) return aggiorna();
    delete s.ok;
    stato = s;
    scrivi(CHIAVE_STATO, stato);
    if (s.avvisi && s.avvisi.length) emetti('avviso', { avvisi: s.avvisi });
    if (s.avvisiCarte && s.avvisiCarte.length) emetti('avviso', { avvisi: s.avvisiCarte, daChiudere: true });
    notifica();
    return vista();
  }

  // ---------- scrittura ----------

  // dati: per "aggiungi" {movimento} o {movimenti}, più eventuali idsDaChiudere, angoletto, soloAngoletto;
  //       per "modifica" {id, movimento}; per "elimina" {id}.
  // opzioni.idCliente: lo stesso per tutta la vita del pannello, così un doppio tocco non crea doppioni.
  // La promessa si risolve con {ok:true, ...risposta} quando il foglio ha confermato,
  // con {ok:false, inAttesa:true} se per ora non è partito, con {ok:false, errore} se il foglio l'ha rifiutato.
  function salva(azione, dati, opzioni = {}) {
    if (!AZIONI.includes(azione)) return Promise.reject(new Error('azione sconosciuta: ' + azione));
    const idCliente = opzioni.idCliente || generaId();

    // Stesso idCliente già in coda o in viaggio: nessuna seconda operazione (anche se i dati sono
    // cambiati: per un movimento diverso l'interfaccia deve usare un idCliente nuovo).
    if (attese.has(idCliente)) return attese.get(idCliente).promessa;
    if (coda.some((op) => op.idCliente === idCliente)) return Promise.resolve({ ok: false, inAttesa: true });

    // L'interfaccia può avere ancora in mano l'ID provvisorio di un movimento già confermato.
    if (typeof dati.id === 'string' && idVeri.has(dati.id)) dati = { ...dati, id: idVeri.get(dati.id) };

    // Modifica o eliminazione di un movimento che non è ancora partito: si cambia l'operazione in coda.
    if (azione !== 'aggiungi' && typeof dati.id === 'string' && dati.id.startsWith('tmp-')) {
      const esito = cambiaInCoda(azione, dati);
      if (esito) return Promise.resolve(esito);
    }

    const op = { idCliente, azione, dati: JSON.parse(JSON.stringify(dati)), creato: Date.now() };
    coda.push(op);
    salvaCoda();
    notifica();

    let risolvi;
    const promessa = new Promise((r) => { risolvi = r; });
    attese.set(idCliente, { promessa, risolvi });
    invia().catch(() => {});
    return promessa;
  }

  // Il movimento tmp-… appartiene a un "aggiungi" ancora in coda.
  function cambiaInCoda(azione, dati) {
    const [, idCliente] = dati.id.match(/^tmp-(.+)-(\d+)$/) || [];
    const i = coda.findIndex((op) => op.idCliente === idCliente && op.azione === 'aggiungi');
    if (i < 0) return null;
    const op = coda[i];
    // Già partito almeno una volta (magari è nel foglio e la risposta si è persa): non lo si tocca,
    // la modifica o l'eliminazione partirà dopo, con l'ID vero (vedi sostituisciId).
    if (idCliente === opInVolo || op.tentata) return null;
    const singolo = op.dati.movimento && !op.dati.movimenti;
    if (azione === 'elimina') {
      if (!singolo) return null; // una metà di una spesa divisa: si lascia decidere al foglio
      coda.splice(i, 1);
      risolviAttesa(op.idCliente, { ok: false, annullato: true });
    } else {
      if (!singolo) return null;
      op.dati.movimento = { ...op.dati.movimento, ...dati.movimento };
    }
    salvaCoda();
    notifica();
    return { ok: true, inCoda: true };
  }

  function risolviAttesa(idCliente, esito) {
    const a = attese.get(idCliente);
    if (a) {
      attese.delete(idCliente);
      a.risolvi(esito);
    }
  }

  // Dopo un "aggiungi" riuscito, le operazioni successive che usano tmp-… ricevono l'ID vero.
  function sostituisciId(op, risposta) {
    const ids = risposta.ids || (risposta.id ? [risposta.id] : []);
    ids.forEach((vero, i) => {
      const temp = idTemporaneo(op.idCliente, i);
      idVeri.set(temp, vero);
      for (const altra of coda) if (altra.dati.id === temp) altra.dati.id = vero;
    });
  }

  // Il foglio ha confermato: la lista locale si aggiorna subito con gli ID veri, senza aspettare
  // la rilettura (che poi la sostituisce con i dati del foglio).
  function applicaAStato(op, risposta) {
    if (!stato) return;
    let ultimi = stato.ultimi || [];
    if (op.azione === 'aggiungi') {
      const nuovi = op.dati.movimenti || (op.dati.movimento ? [op.dati.movimento] : []);
      const ids = risposta.ids || [risposta.id];
      const presenti = new Set(ultimi.map((m) => m.id));
      // Già presenti (lettura arrivata prima della risposta, o doppione): non si duplicano.
      ultimi = [...nuovi.map((m, i) => ({ ...m, id: ids[i] })).filter((m) => m.id && !presenti.has(m.id)), ...ultimi];
    } else if (op.azione === 'modifica') {
      ultimi = ultimi.map((m) => (m.id === op.dati.id ? { ...m, ...op.dati.movimento, id: m.id } : m));
    } else {
      ultimi = ultimi.filter((m) => m.id !== op.dati.id);
    }
    stato = { ...stato, ultimi };
    scrivi(CHIAVE_STATO, stato);
  }

  function invia() {
    if (inVolo) return inVolo;
    if (timer) { annulla(timer); timer = null; }
    inVolo = (async () => {
      // Prima si lascia finire l'assegnazione di inVolo: senza questa attesa, una coda che si ferma
      // subito (nessuna rete) azzererebbe inVolo prima che venga assegnato, bloccando gli invii futuri.
      await null;
      try {
        while (coda.length) {
          const op = coda[0];
          if (typeof op.dati.id === 'string' && op.dati.id.startsWith('tmp-')) {
            // L'"aggiungi" da cui dipende è stato scartato: questa operazione non ha senso.
            scarta(op, 'il movimento da cambiare non è mai arrivato al foglio');
            continue;
          }
          if (!inLinea()) { rimandaDopoErrore('rete non disponibile'); return; }
          opInVolo = op.idCliente;
          // Da qui la richiesta può arrivare al foglio anche se la risposta si perde.
          if (!op.tentata) { op.tentata = true; salvaCoda(); }
          let r;
          try {
            r = await chiama({ azione: op.azione, idCliente: op.idCliente, ...op.dati });
          } catch (e) {
            if (e instanceof RispostaStrana) {
              op.risposteStrane = (op.risposteStrane || 0) + 1;
              salvaCoda();
              if (op.risposteStrane >= MAX_RISPOSTE_STRANE) { scarta(op, 'il foglio continua a rispondere male: ' + e.message); continue; }
            }
            rimandaDopoErrore(e instanceof ErroreRete ? e.message : 'errore imprevisto: ' + (e && e.message));
            return;
          } finally {
            opInVolo = null;
          }
          if (r && r.ok === true) {
            coda.shift();
            salvaCoda();
            scritture++;
            tentativi = 0;
            try {
              sostituisciId(op, r);
              salvaCoda();
              applicaAStato(op, r);
              if (r.avvisi && r.avvisi.length) emetti('avviso', { op, avvisi: r.avvisi });
            } finally {
              risolviAttesa(op.idCliente, r);
              notifica();
            }
            continue;
          }
          const errore = (r && r.errore) || 'risposta non valida';
          if (ERRORI_TEMPORANEI.some((re) => re.test(errore))) {
            emetti('errore', { tipo: 'server', op, errore });
            rimandaDopoErrore(errore);
            return;
          }
          scarta(op, errore);
        }
        // Coda vuota: si rilegge il foglio per avere residuo e ID veri.
        if (scritture) aggiorna().catch(() => {});
      } catch (e) {
        // Imprevisto: nessuna promessa resta appesa, la coda resta e si riprova più tardi.
        rimandaDopoErrore('errore imprevisto: ' + (e && e.message));
      } finally {
        inVolo = null;
      }
    })();
    return inVolo;
  }

  // Rifiutato dal foglio per un motivo che non passa riprovando: si toglie dalla coda
  // ma si conserva tra gli scartati, così il movimento non si perde in silenzio.
  function scarta(op, errore) {
    coda.shift();
    salvaCoda();
    const scartati = leggi(CHIAVE_SCARTATI, []);
    scartati.unshift({ ...op, errore, scartato: Date.now() });
    scrivi(CHIAVE_SCARTATI, scartati.slice(0, MAX_SCARTATI));
    emetti('errore', { tipo: 'scartato', op, errore });
    risolviAttesa(op.idCliente, { ok: false, errore });
    notifica();
  }

  function rimandaDopoErrore(errore) {
    for (const op of coda) {
      const a = attese.get(op.idCliente);
      if (a) { attese.delete(op.idCliente); a.risolvi({ ok: false, inAttesa: true, errore }); }
    }
    const ms = ATTESE[Math.min(tentativi, ATTESE.length - 1)];
    tentativi++;
    if (!timer) timer = pianifica(() => { timer = null; invia(); }, ms);
    emetti('coda', { inAttesa: coda.length, prossimoTentativoMs: ms, errore });
  }

  // ---------- pagina Angoletto (sola lettura) ----------

  // anno null = anno in corso. La copia sul telefono fa aprire la pagina subito, anche senza rete.
  function angolettoInMemoria(anno = null) {
    const tutti = leggi(CHIAVE_ANGOLETTO, {});
    return (tutti && tutti[anno || 'corrente']) || null;
  }

  async function angoletto(anno = null) {
    const r = await chiama(anno ? { azione: 'angoletto', anno } : { azione: 'angoletto' });
    if (!r || r.ok !== true) throw new Error((r && r.errore) || 'risposta non valida');
    delete r.ok;
    r.letto = Date.now();
    const tutti = leggi(CHIAVE_ANGOLETTO, {}) || {};
    tutti[anno || 'corrente'] = r;
    // Al massimo l'anno in corso e altri 3: la memoria del telefono non si riempie.
    const vecchi = Object.keys(tutti).filter((k) => k !== 'corrente').sort((a, b) => tutti[b].letto - tutti[a].letto).slice(3);
    vecchi.forEach((k) => { delete tutti[k]; });
    scrivi(CHIAVE_ANGOLETTO, tutti);
    return r;
  }

  // Da chiamare quando torna la rete o l'app torna in primo piano.
  function riprova() {
    tentativi = 0;
    return invia().catch(() => {});
  }

  return {
    carica,
    aggiorna,
    salva,
    riprova,
    on,
    stato: vista,
    coda: () => coda.map((op) => ({ ...op })),
    scartati: () => leggi(CHIAVE_SCARTATI, []),
    angoletto,
    angolettoInMemoria,
  };
}
