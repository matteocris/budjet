// BudJet – Home "Notte".
// Le funzioni pure (datiHome, rigaMovimento, leggiCodiceCollegamento…) si provano con node --test;
// avvia() collega la pagina allo store e disegna.

import { formatEuro } from './logic.js?v=202612311201';
import { creaStore, ErroreRete } from './store.js?v=202612311201';
import { el } from './dom.js?v=202612311201';
import { apriPannello } from './pannello.js?v=202612311201';
import { datiSituazione, datiAnno, disegnaSituazione, disegnaAnno } from './pagine.js?v=202612311201';
import { datiAngoletto, disegnaAngoletto, spostaMese } from './angoletto.js?v=202612311201';

const CHIAVE_CONFIG = 'budjet.config';
const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const ULTIMI_IN_HOME = 8;
const SOGLIA_POCO = 0.15; // sotto il 15% del disponibile l'anello diventa ambra

// ---------- funzioni pure ----------

// "budjet1:" + base64url(JSON {u: indirizzo API, t: codice segreto})
export function leggiCodiceCollegamento(testo) {
  const s = String(testo || '').replace(/\s+/g, '');
  const m = s.match(/^budjet1:([A-Za-z0-9_-]+=*)$/);
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
    if (typeof json.u !== 'string' || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(json.u)) return null;
    if (typeof json.t !== 'string' || json.t.length < 32) return null;
    return { url: json.u, token: json.t };
  } catch {
    return null;
  }
}

function euro(n) {
  return typeof n === 'number' && Number.isFinite(n) ? formatEuro(n).replace(/^-/, '−') : '—';
}

// Importo senza simbolo, con il segno: "−42,30" / "+3.854,20"
export function importoBreve(n, segno) {
  const s = formatEuro(Math.abs(n)).replace(/\s?€$/, '');
  return segno === '-' ? `−${s}` : segno === '+' ? `+${s}` : s;
}

function dataLocale(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

export function dataRelativa(iso, oggi = new Date()) {
  const d = dataLocale(iso);
  if (!d) return '';
  const zero = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  const diff = Math.round((zero - d) / 86400000);
  if (diff === 0) return 'oggi';
  if (diff === 1) return 'ieri';
  if (diff === -1) return 'domani';
  return `${d.getDate()} ${MESI_BREVI[d.getMonth()]}`;
}

export function rigaMovimento(m, oggi = new Date()) {
  const segno = m.tipo === 'Uscita' ? '-' : m.tipo === 'Entrata' ? '+' : '';
  const titolo = m.descrizione || m.sottocategoria || m.categoria || '—';
  const dove = m.tipo === 'Giroconto'
    ? `${m.conto} → ${m.contoDestinazione}`
    : m.descrizione ? m.sottocategoria : m.categoria;
  return {
    id: m.id,
    titolo,
    dettaglio: [dataRelativa(m.data, oggi), dove].filter(Boolean).join(' · '),
    importo: `${importoBreve(Number(m.importo) || 0, segno)} €`,
    tono: segno === '+' ? 'entrata' : segno === '-' ? 'uscita' : 'giroconto',
    inAttesa: !!m.inAttesa,
  };
}

function voce(stato, titolo, nome) {
  const sez = (stato.situazione || []).find((s) => s.titolo === titolo);
  const v = sez && sez.voci.find((x) => x.voce === nome);
  return v && typeof v.valore === 'number' ? v.valore : null;
}

// Tutto ciò che la Home mostra, calcolato dallo stato dello store.
export function datiHome(stato, oggi = new Date()) {
  if (!stato) return null;
  const disponibile = voce(stato, 'QUANTO POSSO SPENDERE', 'Disponibile per le spese variabili');
  const residuo = typeof stato.residuo === 'number' ? stato.residuo : null;
  let frazione = null;
  if (residuo !== null && disponibile > 0) frazione = Math.max(0, Math.min(1, residuo / disponibile));
  const tono = residuo === null ? 'neutro' : residuo < 0 ? 'rosso' : frazione !== null && frazione < SOGLIA_POCO ? 'ambra' : 'menta';

  const giorni = typeof stato.giorni === 'number' ? stato.giorni : null;
  const giorniTesto = giorni === null ? '' : giorni <= 1 ? 'ultimo giorno del ciclo' : `${giorni} giorni al 25`;

  const chip = (stato.famiglia || []).map((f) => ({ nome: f.nome, valore: euro(f.saldo), nota: f.voce || '' }));
  // Rimborsi: sempre presente; somma delle colonne della riga Totale di "MI DEVONO ANCORA"
  const t = stato.rimborsi && stato.rimborsi.totale;
  const totale = t ? [t.daChiedere, t.richiesto, t.daVerificare].reduce((a, x) => a + (Number(x) || 0), 0) : null;
  chip.push({ nome: 'Rimborsi', valore: euro(totale), nota: 'Rimborsi: mi devono ancora' });

  const nomeCiclo = String(stato.ciclo || '').split(' ')[0];
  return {
    ciclo: nomeCiclo ? `Ciclo ${nomeCiclo}` : '',
    cicloScelto: !!stato.cicloScelto,
    giorni: giorniTesto,
    residuo: euro(residuo),
    residuoLungo: euro(residuo).length > 10, // es. "-1.234,56 €": carattere più piccolo, resta dentro l'anello
    alGiorno: typeof stato.alGiorno === 'number' && giorni > 0 && residuo > 0 ? `≈ ${euro(stato.alGiorno)} al giorno` : '',
    frazione: frazione === null ? 0 : frazione,
    tono,
    chip,
    movimenti: (stato.ultimi || []).slice(0, ULTIMI_IN_HOME).map((m) => rigaMovimento(m, oggi)),
    inAttesa: stato.inAttesa || 0,
    aggiornato: stato.aggiornato || null,
    avvisi: stato.avvisi || [],
  };
}

export function testoStato({ inAttesa = 0, aggiornato = null, senzaRete = false, ora = new Date() } = {}) {
  const hhmm = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const parti = [];
  if (inAttesa) parti.push(inAttesa === 1 ? '1 movimento in attesa' : `${inAttesa} movimenti in attesa`);
  if (senzaRete) parti.push(aggiornato ? `senza rete · dati delle ${hhmm(aggiornato)}` : 'senza rete');
  else if (aggiornato) {
    const d = new Date(aggiornato);
    const stessoGiorno = d.toDateString() === ora.toDateString();
    parti.push(`aggiornato ${stessoGiorno ? 'alle' : 'il ' + d.getDate() + ' ' + MESI_BREVI[d.getMonth()] + ' alle'} ${hhmm(aggiornato)}`);
  }
  return parti.join(' · ');
}

// ---------- pagina ----------

function leggiConfig() {
  try { return JSON.parse(localStorage.getItem(CHIAVE_CONFIG) || 'null'); } catch { return null; }
}

// Avvisi informativi: spariscono da soli. Errori: restano finché non si toccano
// (una spesa rifiutata non deve passare inosservata).
function mostraAvviso(testo, tipo = 'info', azione = null) {
  const box = document.getElementById('avvisi');
  const a = el('div', { class: `avviso ${tipo}` }, el('span', {}, testo));
  if (azione) a.append(el('button', { class: 'avviso-azione', type: 'button', onclick: (e) => { e.stopPropagation(); a.remove(); azione.fai(); } }, azione.testo));
  if (tipo === 'errore') {
    a.append(el('span', { class: 'avviso-chiudi', 'aria-hidden': 'true' }, '✕'));
    a.addEventListener('click', () => a.remove());
  } else {
    setTimeout(() => a.classList.add('via'), 4500);
    setTimeout(() => a.remove(), 5000);
  }
  box.append(a);
}

function disegna(d, extra) {
  const $ = (id) => document.getElementById(id);
  if (!d) {
    $('home').classList.add('vuota');
    $('stato').textContent = extra.erroreLettura
      ? `Non riesco a leggere il foglio (${extra.erroreLettura}). Tocca per riprovare.`
      : extra.senzaRete ? 'Senza rete: tocca per riprovare quando sei connesso.' : 'Carico i dati…';
    return;
  }
  $('home').classList.remove('vuota');
  $('ciclo').textContent = d.ciclo + (d.cicloScelto ? ' (scelto in Dashboard)' : '');
  $('giorni').textContent = d.giorni;
  $('residuo').textContent = d.residuo;
  // L'anello è un collegamento: VoiceOver legge l'etichetta, quindi deve contenere anche il residuo.
  $('anello').setAttribute('aria-label', `Residuo del ciclo ${d.residuo}. Tocca per la casa vacanze (Angoletto)`);
  $('residuo').classList.toggle('lungo', d.residuoLungo);
  $('algiorno').textContent = d.alGiorno;

  const anello = $('anello');
  anello.dataset.tono = d.tono;
  anello.dataset.vuoto = d.frazione === 0 ? 'si' : 'no';
  anello.querySelector('.arco').style.strokeDasharray = `${(Math.min(d.frazione, 0.999) * 100).toFixed(2)} 100`;

  $('chips').replaceChildren(...d.chip.map((c) => el('span', { class: 'chip', 'aria-label': `${c.nota || c.nome}: ${c.valore}` },
    el('span', { class: 'chip-nome' }, c.nome), ' ', el('b', {}, c.valore))));

  $('movimenti').replaceChildren(...(d.movimenti.length
    ? d.movimenti.map((m) => el('li', { class: `mv ${m.tono}${m.inAttesa ? ' attesa' : ''}`, 'data-id': m.id, role: 'button', tabindex: '0', 'aria-label': `${m.titolo}, ${m.dettaglio}, ${m.importo}: tocca per modificare` },
      el('span', { class: 'mv-testo' }, el('span', { class: 'mv-titolo' }, m.titolo), el('small', {}, m.dettaglio, m.inAttesa ? el('em', {}, ' · in attesa') : null)),
      el('b', { class: 'mv-importo' }, m.importo)))
    : [el('li', { class: 'mv vuoto' }, 'Nessun movimento')]));

  const testo = testoStato({ inAttesa: d.inAttesa, aggiornato: d.aggiornato, senzaRete: extra.senzaRete });
  $('stato').textContent = extra.erroreLettura ? `${testo} · lettura non riuscita, tocca per riprovare` : testo;
}

function schermataCollegamento(onFatto) {
  const fuori = [...document.querySelectorAll('main, .dock')];
  fuori.forEach((x) => x.setAttribute('inert', ''));
  const campo = el('textarea', { id: 'codice', rows: 4, autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false',
    placeholder: 'budjet1:…', 'aria-label': 'Codice di collegamento' });
  const errore = el('p', { class: 'errore', role: 'alert' });
  const pannello = el('section', { class: 'collega', 'aria-modal': 'true', role: 'dialog', 'aria-label': 'Collega BudJet' },
    el('h1', {}, 'Collega BudJet'),
    el('p', {}, 'Incolla qui il codice di collegamento che ti ha dato Claude (tieni premuto nel riquadro e scegli Incolla). Si fa una volta sola.'),
    campo,
    errore,
    el('button', { class: 'pulsante', type: 'button', onclick: () => {
      const c = leggiCodiceCollegamento(campo.value);
      if (!c) { errore.textContent = 'Codice non valido: ricopialo per intero.'; return; }
      localStorage.setItem(CHIAVE_CONFIG, JSON.stringify(c));
      location.reload(); // si riparte puliti con il nuovo collegamento
    } }, 'Collega'));
  document.body.append(pannello);
  if (onFatto) onFatto();
}

function ricollega() {
  localStorage.removeItem(CHIAVE_CONFIG);
  schermataCollegamento();
}

// Service worker (sw.js): tiene i file dell'app sul telefono. Quando ne arriva una versione nuova
// la pagina si ricarica da sola, ma mai con un pannello aperto: in quel caso aspetta che l'app
// vada in sottofondo. I movimenti in coda sono in localStorage e non si perdono.
export function installaAggiornamenti(nav = globalThis.navigator, doc = globalThis.document, ricarica = () => location.reload()) {
  if (!nav || !nav.serviceWorker) return;
  const avevaVersione = !!nav.serviceWorker.controller; // alla prima installazione non serve ricaricare
  let fatto = false;
  const prova = () => {
    if (fatto) return;
    if (doc.visibilityState === 'visible' && doc.querySelector('[aria-modal="true"]')) return;
    fatto = true;
    ricarica();
  };
  nav.serviceWorker.addEventListener('controllerchange', () => {
    if (!avevaVersione) return;
    prova();
    if (!fatto) doc.addEventListener('visibilitychange', prova);
  });
  // Senza ./ né ?v (strumenti/versione.mjs non lo tocca): l'indirizzo del service worker non deve
  // mai cambiare, altrimenti la pagina vecchia in memoria registrerebbe sempre quello vecchio.
  nav.serviceWorker.register('sw.js').then((reg) => {
    // Sull'iPhone l'app torna dallo sfondo senza ricaricare la pagina: si controlla qui se c'è una
    // versione nuova, al massimo una volta all'ora.
    let ultimo = Date.now();
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState !== 'visible' || Date.now() - ultimo < 3600e3) return;
      ultimo = Date.now();
      reg.update().catch(() => {});
    });
  }).catch(() => {});
}

export function avvia() {
  const t0 = performance.now();
  installaAggiornamenti();
  const extra = { senzaRete: !navigator.onLine, erroreLettura: null };
  let vista = null;
  const avvisiVisti = new Set();
  // Pagine: Oggi (Home), Situazione, Anno e Angoletto (si apre toccando l'anello).
  // L'indirizzo (#situazione, #anno, #angoletto) permette di tornare indietro col gesto.
  let cicloScelto = null; // ciclo toccato nella pagina Anno
  const PAGINE = { '#situazione': 'situazione', '#anno': 'anno', '#angoletto': 'angoletto' };
  const pagina = () => PAGINE[location.hash] || 'home';
  // Angoletto: anno scelto (null = in corso), stato della lettura, lettura dal foglio (dopo il collegamento)
  const ang = { anno: null, mese: null, soggiorno: null, stato: '', numero: 0, ultima: 0, leggi: null, inMemoria: () => null };
  // Lo script dell'Angoletto recente manda tutti gli anni insieme (perAnno): il cambio d'anno non chiede nulla.
  // Con una versione vecchia della libreria si legge l'anno scelto, come prima.
  const tuttiGliAnni = () => { const c = ang.inMemoria(null); return !!(c && c.perAnno); };
  const annoDaLeggere = () => (tuttiGliAnni() ? null : ang.anno);
  const ridisegna = () => {
    disegna(datiHome(vista, new Date()), extra);
    const p = pagina();
    if (p === 'situazione') disegnaSituazione(document.getElementById('pagina-situazione'), datiSituazione(vista));
    if (p === 'anno') disegnaAnno(document.getElementById('pagina-anno'), datiAnno(vista, cicloScelto), (c) => {
      cicloScelto = c;
      ridisegna();
      const b = document.querySelector('#pagina-anno .colonna.scelta'); // il fuoco resta sul ciclo toccato (VoiceOver)
      if (b) b.focus({ preventScroll: true });
    });
    // Selettore dell'anno aperto: non lo si rifà sotto il dito (iOS lo chiuderebbe).
    const sceltaAperta = document.activeElement && document.activeElement.classList.contains('scegli-anno');
    if (p === 'angoletto' && !sceltaAperta) disegnaAngoletto(document.getElementById('pagina-angoletto'),
      datiAngoletto(ang.inMemoria(annoDaLeggere()), { anno: ang.anno, mese: ang.mese, soggiorno: ang.soggiorno }), {
        stato: ang.stato,
        scegliAnno: (a) => {
          const corrente = ang.inMemoria(null);
          ang.anno = corrente && corrente.anno === a ? null : a;
          if (tuttiGliAnni()) ridisegna(); else caricaAngoletto(true);
        },
        scegliMese: (passi) => {
          const ora = new Date();
          ang.mese = spostaMese(ang.mese || `${ora.getFullYear()}-${String(ora.getMonth() + 1).padStart(2, '0')}`, passi);
          ang.soggiorno = null;
          ridisegna();
          const b = document.querySelector(`#pagina-angoletto .cal-freccia[aria-label="${passi < 0 ? 'Mese precedente' : 'Mese successivo'}"]`);
          if (b) b.focus({ preventScroll: true }); // il fuoco resta sulla freccia (VoiceOver)
        },
        scegliSoggiorno: (chiave, data) => {
          ang.soggiorno = ang.soggiorno === chiave ? null : chiave;
          ridisegna();
          const b = document.querySelector(`#pagina-angoletto .cal-giorno[data-data="${data}"]`);
          if (b) b.focus({ preventScroll: true }); // il fuoco resta sul giorno toccato (VoiceOver)
        },
      });
  };
  // Legge il cruscotto dell'Angoletto (lento: ~8 s). Intanto la pagina mostra l'ultima copia sul telefono.
  const caricaAngoletto = (subito = false) => {
    if (!ang.leggi) return;
    if (!subito && Date.now() - ang.ultima < 60000) return; // appena letto: niente doppioni
    ang.ultima = Date.now();
    const numero = ++ang.numero;
    const anno = annoDaLeggere();
    ang.stato = 'aggiorno…';
    ridisegna();
    ang.leggi(anno).then(() => {
      if (numero !== ang.numero) return; // è partita una lettura più nuova
      ang.stato = '';
      ridisegna();
    }).catch((e) => {
      if (numero !== ang.numero) return;
      ang.ultima = 0; // si riprova alla prossima apertura
      const copia = ang.inMemoria(anno);
      const ora = copia ? new Date(copia.letto).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      const rete = e instanceof ErroreRete;
      // Anno mai letto e lettura fallita: si torna all'anno in corso, così il selettore resta disponibile.
      if (!copia && anno !== null) ang.anno = null;
      ang.stato = rete ? (copia ? `senza rete · dati del ${ora}` : 'senza rete') : `errore: ${e.message}`;
      ridisegna();
    });
  };
  const mostraPagina = () => {
    if (pannello) pannello.chiudi(); // gesto "indietro" col pannello aperto: si chiude il pannello
    const p = pagina();
    for (const [nome, id] of [['home', 'home'], ['situazione', 'pagina-situazione'], ['anno', 'pagina-anno'], ['angoletto', 'pagina-angoletto']]) document.getElementById(id).hidden = nome !== p;
    document.querySelectorAll('.dock a').forEach((a) => {
      if (a.dataset.pagina === p) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    ridisegna();
    window.scrollTo(0, 0);
    if (p === 'angoletto') caricaAngoletto();
  };
  window.addEventListener('hashchange', mostraPagina);
  // Tocco sull'anello della Home: pagina Angoletto
  const anello = document.getElementById('anello');
  const apriAngoletto = () => { if (ang.leggi) location.hash = '#angoletto'; }; // solo dopo il collegamento
  anello.addEventListener('click', apriAngoletto);
  anello.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apriAngoletto(); } });

  const config = leggiConfig();
  if (!config || !config.url || !config.token) {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    ridisegna();
    schermataCollegamento();
    return;
  }

  const store = creaStore({ url: config.url, token: config.token, storage: localStorage, ascolta: window, inLinea: () => navigator.onLine });
  ang.leggi = (anno) => store.angoletto(anno);
  ang.inMemoria = (anno) => store.angolettoInMemoria(anno);
  let pannello = null; // pannello aperto, se c'è
  store.on('aggiornato', (v) => { vista = v; extra.erroreLettura = null; extra.senzaRete = !navigator.onLine; ridisegna(); if (pannello) pannello.aggiorna(); });
  store.on('errore', (e) => {
    if (e.tipo === 'rete') { if (!e.op) { extra.senzaRete = true; ridisegna(); } return; }
    if (e.tipo === 'scartato') { mostraAvviso(`Il foglio ha rifiutato un movimento: ${e.errore}`, 'errore'); return; }
    if (e.tipo === 'memoria') { mostraAvviso(e.errore, 'errore'); return; }
    if (/non autorizzato/.test(e.errore)) {
      mostraAvviso('Il foglio non accetta il codice segreto di questa app.', 'errore', { testo: 'Ricollega', fai: ricollega });
      return;
    }
    if (!e.op) { extra.erroreLettura = e.errore; ridisegna(); }
  });
  store.on('avviso', (a) => {
    if (a.op) { mostraAvviso(`Salvato, ma: ${a.avvisi.join('; ')}`); return; }
    // Avvisi della lettura (es. una voce della Dashboard non trovata): una volta sola per apertura.
    const nuovi = a.avvisi.filter((x) => !avvisiVisti.has(x));
    nuovi.forEach((x) => avvisiVisti.add(x));
    // Avvisi sugli addebiti delle carte: restano finché non si toccano.
    if (a.daChiudere) nuovi.forEach((x) => mostraAvviso(x, 'errore'));
    else if (nuovi.length) mostraAvviso(nuovi.join('; '));
  });

  vista = store.carica();
  mostraPagina();
  document.documentElement.dataset.primoDisegnoMs = String(Math.round(performance.now() - t0));

  // Ritorno in primo piano, rete tornata, tocco sulla riga di stato: una sola rilettura alla volta.
  let ultimaRilettura = 0;
  const torna = () => {
    if (document.visibilityState !== 'visible') return;
    ridisegna(); // "oggi" e "ieri" giusti anche dopo la mezzanotte
    if (Date.now() - ultimaRilettura < 2000) return;
    ultimaRilettura = Date.now();
    store.riprova();
    store.aggiorna().catch(() => {});
    if (pagina() === 'angoletto') caricaAngoletto();
  };
  document.addEventListener('visibilitychange', torna);
  window.addEventListener('pageshow', (e) => { if (e.persisted) torna(); });
  window.addEventListener('online', () => { extra.senzaRete = false; torna(); });
  window.addEventListener('offline', () => { extra.senzaRete = true; ridisegna(); });
  document.getElementById('stato').addEventListener('click', () => { ultimaRilettura = 0; torna(); });

  // Pannello: "＋ Spesa" per un movimento nuovo, tocco su un movimento per modificarlo o eliminarlo.
  const apri = (movimento = null) => {
    if (pannello) return;
    // Metà di una spesa divisa non ancora sul foglio: la nota ha ancora il segnaposto dell'altro ID.
    if (movimento && String(movimento.id).startsWith('tmp-') && String(movimento.note || '').includes('{altro}')) {
      mostraAvviso('Questa spesa divisa è ancora in invio: potrai modificarla appena è sul foglio.');
      return;
    }
    pannello = apriPannello({ store, leggiVista: () => vista, movimento, avviso: mostraAvviso, quandoChiuso: () => { pannello = null; } });
  };
  document.getElementById('spesa').addEventListener('click', () => apri());
  const lista = document.getElementById('movimenti');
  const apriDaLista = (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const m = ((vista && vista.ultimi) || []).find((x) => x.id === li.dataset.id);
    if (m) apri(m);
  };
  lista.addEventListener('click', apriDaLista);
  lista.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apriDaLista(e); } });
}
