/**
 * BudJet – API JSON per l'app (PWA). Progetto Apps Script legato al foglio BudJet 2.0.
 *
 * GET  ?token=…&azione=stato           → tutti i dati che l'app mostra
 * POST {token, azione, idCliente, …}   → aggiungi | modifica | elimina
 *
 * Proprietà dello script (Impostazioni progetto → Proprietà script):
 *   TOKEN         codice segreto condiviso con l'app (almeno 16 caratteri)
 *   ANGOLETTO_ID  ID del foglio Angoletto (per le spese della casa vacanze)
 *
 * Regole riprese dalla web app di oggi (Codice.js):
 * - le righe nuove si scrivono in fondo a Movimenti, poi il foglio si riordina
 *   per data decrescente e, a parità di data, per ID decrescente;
 * - gli ID sono M-0001, M-0002, …: il successivo è il più alto + 1;
 * - le colonne C (Ciclo), M (Gruppo) e N (Netto) sono formule: non si scrivono mai;
 * - i movimenti si trovano per ID, mai per numero di riga.
 */

const API = {
  MOV: 'Movimenti',
  CAT: 'Categorie',
  DASH: 'Dashboard',
  ANG_COSTI: 'Altri costi',
  CONTI: ['Principale', 'Secondario', 'Contanti', 'Amex', 'Ego C', 'Ego B'], // stesso elenco di app/logic.js
  TIPI: ['Uscita', 'Entrata', 'Giroconto'],
  STATI_RIMBORSO: ['Da chiedere', 'Richiesto', 'Incassato', 'Da verificare'],
  FAMIGLIA_CAT: 'Conti famiglia',
  MOGLIE: 'Moglie',
  ULTIMI: 30,
  MAX_ID_CLIENTE: 300,
  MAX_TESTO: 500
};

// Colonne di Movimenti (A = 1). C, M, N sono formule del foglio.
const MCOL = { ID: 1, DATA: 2, TIPO: 4, CONTO: 5, DEST: 6, CAT: 7, SUB: 8, DESC: 9, IMPORTO: 10, STATO: 11, NOTE: 12 };


/* ============================== INGRESSO ============================== */

function doGet(e) {
  return rispostaJson_(gestisciGet_((e && e.parameter) || {}));
}

function doPost(e) {
  let corpo;
  try {
    corpo = JSON.parse(e.postData.contents);
  } catch (err) {
    return rispostaJson_({ ok: false, errore: 'richiesta non valida' });
  }
  return rispostaJson_(gestisciPost_(corpo));
}

function rispostaJson_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function gestisciGet_(p) {
  if (!tokenValido_(p.token)) return { ok: false, errore: 'non autorizzato' };
  try {
    if (p.azione === 'stato') return leggiStato_(SpreadsheetApp.getActive());
    if (p.azione === 'angoletto') return cruscottoAngoletto_(p.anno);
    return { ok: false, errore: 'azione sconosciuta' };
  } catch (err) {
    return { ok: false, errore: String(err && err.message || err) };
  }
}

/**
 * Ogni azione che scrive, appena il foglio è stato scritto, chiama fatto(r): l'idCliente viene ricordato
 * subito, prima del riordino e dei passi successivi. Così, se un passo dopo la scrittura fallisce,
 * l'app riceve comunque ok:true (con avvisi) e un nuovo tentativo non scrive una seconda volta.
 */
function gestisciPost_(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { ok: false, errore: 'richiesta non valida' };
  if (!tokenValido_(c.token)) return { ok: false, errore: 'non autorizzato' };
  // Lettura anche via POST: il token resta nel corpo della richiesta e non compare nell'indirizzo.
  if (c.azione === 'stato') return gestisciGet_({ token: c.token, azione: 'stato' });
  if (c.azione === 'angoletto') return gestisciGet_({ token: c.token, azione: 'angoletto', anno: c.anno });
  if (['aggiungi', 'modifica', 'elimina'].indexOf(c.azione) < 0) return { ok: false, errore: 'azione sconosciuta' };
  if (typeof c.idCliente !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(c.idCliente)) {
    return { ok: false, errore: 'idCliente mancante o non valido' };
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, errore: 'foglio occupato, riprova' };
  let scritto = null;
  try {
    // Stessa richiesta già eseguita (doppio tocco, rete lenta, coda che riprova): nessuna nuova scrittura.
    const gia = giaVisto_(c.idCliente);
    if (gia) {
      if (gia.azione !== c.azione) return { ok: false, errore: 'idCliente già usato per un\'altra azione' };
      gia.r.doppione = true;
      return gia.r;
    }
    const fatto = function (r) {
      scritto = r;
      r.avvisi = r.avvisi || [];
      try { ricordaIdCliente_(c.idCliente, c.azione, r); } catch (err) { r.avvisi.push('idCliente non ricordato: ' + err.message); }
    };
    const ss = SpreadsheetApp.getActive();
    let r;
    if (c.azione === 'aggiungi') r = aggiungi_(ss, c, fatto);
    else if (c.azione === 'modifica') r = modifica_(ss, c, fatto);
    else r = elimina_(ss, c, fatto);
    if (r.avvisi && !r.avvisi.length) delete r.avvisi;
    return r;
  } catch (err) {
    const msg = String(err && err.message || err);
    if (!scritto) return { ok: false, errore: msg };
    // Il foglio è già stato scritto: non si dice "errore", altrimenti l'app riproverebbe.
    scritto.avvisi.push('dopo la scrittura: ' + msg);
    return scritto;
  } finally {
    lock.releaseLock();
  }
}

/** Confronto a tempo costante: non rivela quanti caratteri del token sono giusti. */
function tokenValido_(t) {
  const vero = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!vero || vero.length < 32 || typeof t !== 'string' || t.length !== vero.length) return false;
  let diff = 0;
  for (let i = 0; i < vero.length; i++) diff |= vero.charCodeAt(i) ^ t.charCodeAt(i);
  return diff === 0;
}


/* ======================= IDCLIENTE (DOPPIONI) ======================= */

function giaVisto_(idCliente) {
  const s = PropertiesService.getScriptProperties().getProperty('ic:' + idCliente);
  if (!s) return null;
  try { return JSON.parse(s); } catch (err) { return null; }
}

/** Tiene gli ultimi MAX_ID_CLIENTE risultati; i più vecchi si cancellano. */
function ricordaIdCliente_(idCliente, azione, r) {
  const props = PropertiesService.getScriptProperties();
  const breve = { ok: true, id: r.id === undefined ? null : r.id };
  ['ids', 'idKm', 'eccedenza'].forEach(function (k) { if (r[k] !== undefined) breve[k] = r[k]; });
  props.setProperty('ic:' + idCliente, JSON.stringify({ t: Date.now(), azione: azione, r: breve }));

  const tutte = props.getProperties();
  const chiavi = Object.keys(tutte).filter(function (k) { return k.indexOf('ic:') === 0; });
  if (chiavi.length <= API.MAX_ID_CLIENTE) return;
  const tempo = function (k) { try { return JSON.parse(tutte[k]).t || 0; } catch (err) { return 0; } };
  chiavi.sort(function (a, b) { return tempo(a) - tempo(b); })
    .slice(0, chiavi.length - API.MAX_ID_CLIENTE)
    .forEach(function (k) { props.deleteProperty(k); });
}


/* ============================== SCRITTURA ============================== */

/**
 * aggiungi: {movimento} oppure {movimenti: [mia metà, sua metà]} (spesa divisa, "{altro}" nelle note
 * diventa l'ID dell'altra riga). Opzioni come nella web app di oggi:
 *   idsDaChiudere: anticipi Rimborsabili coperti da un rimborso (Rimborsi, Entrata) → Incassato;
 *                  la parte che supera gli anticipi diventa una riga Entrate / Rimborsi chilometrici.
 *   angoletto: {categoria, tipoCosto, registra} per Casa vacanze / Anticipo spese → anche in Angoletto.
 *   soloAngoletto: {data, descrizione, importo, note, categoria, tipoCosto} → solo Angoletto.
 */
function aggiungi_(ss, c, fatto) {
  if (c.soloAngoletto) return soloAngoletto_(c.soloAngoletto, fatto);

  const elenco = Array.isArray(c.movimenti) ? c.movimenti : (c.movimento ? [c.movimento] : []);
  if (elenco.length < 1 || elenco.length > 2) return { ok: false, errore: 'servono uno o due movimenti' };

  const categorie = leggiCategorie_(ss);
  const righe = [];
  for (let i = 0; i < elenco.length; i++) {
    const n = normalizza_(elenco[i], categorie);
    if (n.errori.length) return { ok: false, errore: (elenco.length > 1 ? 'Riga ' + (i + 1) + ': ' : '') + n.errori.join('; ') };
    righe.push(n.v);
  }
  if (righe.length === 2) {
    const a = righe[0], b = righe[1];
    // Ho pagato io: due uscite sullo stesso conto (mia metà + sua metà in Conti famiglia/Moglie).
    // Ha pagato lei: su Contanti la mia metà come uscita e la stessa cifra come entrata da Conti famiglia/Moglie.
    const base = a.tipo === 'Uscita' && a.data.getTime() === b.data.getTime() && a.categoria !== API.FAMIGLIA_CAT &&
      b.categoria === API.FAMIGLIA_CAT && b.sotto === API.MOGLIE;
    const pagoIo = b.tipo === 'Uscita' && a.conto === b.conto;
    const pagaLei = b.tipo === 'Entrata' && a.conto === 'Contanti' && b.conto === 'Contanti' && a.importo === b.importo;
    const divisa = base && (pagoIo || pagaLei);
    if (!divisa) return { ok: false, errore: 'due righe insieme solo per una spesa divisa con la moglie' };
  } else if (righe[0].note.indexOf('{altro}') >= 0 || righe[0].desc.indexOf('{altro}') >= 0) {
    return { ok: false, errore: '"{altro}" vale solo per le spese divise su due righe' };
  }

  const sh = ss.getSheetByName(API.MOV);
  const movimenti = leggiMovimenti_(sh);

  // Rimborso che chiude degli anticipi
  const ids = Array.isArray(c.idsDaChiudere)
    ? c.idsDaChiudere.map(String).filter(function (x, i, a) { return a.indexOf(x) === i; })
    : [];
  let eccedenza = 0;
  if (ids.length) {
    const m = righe[0];
    if (righe.length !== 1 || m.tipo !== 'Entrata' || m.categoria !== 'Rimborsi') {
      return { ok: false, errore: 'gli anticipi si chiudono solo con un rimborso (Entrata, Rimborsi)' };
    }
    let totAnticipi = 0;
    for (let i = 0; i < ids.length; i++) {
      const trovati = movimenti.filter(function (r) { return String(r[MCOL.ID - 1]) === ids[i]; });
      if (trovati.length !== 1) return { ok: false, errore: 'anticipo ' + ids[i] + ' non trovato' };
      const r = trovati[0];
      if (r[MCOL.CAT - 1] !== 'Rimborsabili' || r[MCOL.STATO - 1] === 'Incassato') {
        return { ok: false, errore: ids[i] + ' non è un anticipo da incassare' };
      }
      totAnticipi += Number(r[MCOL.IMPORTO - 1]) || 0;
    }
    totAnticipi = arrotonda_(totAnticipi);
    if (m.importo - totAnticipi > 0.004) {
      eccedenza = arrotonda_(m.importo - totAnticipi);
      if (!categorie.gruppi['Entrate|Rimborsi chilometrici']) return { ok: false, errore: 'manca Entrate / Rimborsi chilometrici in Categorie' };
      m.importo = totAnticipi;
    } else if (totAnticipi - m.importo > 0.004) {
      m.note = [m.note, 'Rimborso inferiore agli anticipi di ' + (totAnticipi - m.importo).toFixed(2) + ' €'].filter(String).join(' · ');
    }
  }

  const avvisoCarta = righe.length === 1 ? completaAddebito_(righe[0], movimenti) : '';

  // ID nuovi. Il contatore ULTIMO_ID evita di riusare l'ID di un movimento eliminato.
  const props = PropertiesService.getScriptProperties();
  let prossimo = Math.max(maxId_(movimenti), Number(props.getProperty('ULTIMO_ID')) || 0) + 1;
  const nuoviId = righe.map(function () { return formatId_(prossimo++); });
  if (righe.length === 2) {
    righe[0].note = righe[0].note.split('{altro}').join(nuoviId[1]);
    righe[1].note = righe[1].note.split('{altro}').join(nuoviId[0]);
  }
  let idKm = null;
  if (eccedenza) {
    idKm = formatId_(prossimo++);
    const m = righe[0];
    righe.push({
      data: m.data, tipo: 'Entrata', conto: m.conto, dest: '', categoria: 'Entrate', sotto: 'Rimborsi chilometrici',
      desc: 'Rimborso km ' + m.sotto + (m.desc ? ' · ' + m.desc : ''), importo: eccedenza, stato: '',
      note: 'Parte eccedente del rimborso ' + nuoviId[0]
    });
    nuoviId.push(idKm);
  }

  scriviInFondo_(sh, righe, nuoviId);
  const r = { ok: true, id: nuoviId[0], ids: nuoviId };
  if (idKm) { r.idKm = idKm; r.eccedenza = eccedenza; }
  fatto(r);
  if (avvisoCarta) r.avvisi.push(avvisoCarta);

  // Da qui in poi il foglio è scritto: un errore diventa un avviso, mai un ok:false.
  const passo = function (nome, f) {
    try { return f(); } catch (err) { r.avvisi.push(nome + ': ' + (err && err.message || err)); }
  };
  passo('contatore ID', function () { props.setProperty('ULTIMO_ID', String(prossimo - 1)); });
  if (ids.length) r.chiusi = passo('anticipi', function () { return segnaIncassati_(sh, ids); });
  const p = righe[0];
  if (p.categoria === 'Casa vacanze' && p.sotto === 'Anticipo spese' && c.angoletto && c.angoletto.registra) {
    r.angoletto = scriviInAngoletto_(p.data, c.angoletto, p.desc, p.importo, p.note, nuoviId[0]);
  }
  passo('riordino', function () { ordinaMovimenti_(sh); SpreadsheetApp.flush(); });
  return r;
}

function modifica_(ss, c, fatto) {
  if (typeof c.id !== 'string' || !/^M-\d+$/.test(c.id)) return { ok: false, errore: 'ID del movimento mancante' };
  const n = normalizza_(c.movimento || {}, leggiCategorie_(ss));
  if (n.errori.length) return { ok: false, errore: n.errori.join('; ') };
  if (n.v.note.indexOf('{altro}') >= 0 || n.v.desc.indexOf('{altro}') >= 0) {
    return { ok: false, errore: 'in modifica "{altro}" va sostituito con l\'ID vero' };
  }
  const sh = ss.getSheetByName(API.MOV);
  const riga = rigaDiId_(sh, c.id);
  if (riga.errore) return { ok: false, errore: riga.errore };
  conservaCodice_(n.v, sh.getRange(riga.riga, MCOL.NOTE).getValue());
  const avvisoCarta = completaAddebito_(n.v, leggiMovimenti_(sh).filter(function (m) { return m[MCOL.ID - 1] !== c.id; }));
  sh.getRange(riga.riga, MCOL.TIPO, 1, 9).setValues([valoriDaDaL_(n.v)]);
  sh.getRange(riga.riga, MCOL.DATA).setValue(n.v.data);
  const r = { ok: true, id: c.id };
  fatto(r);
  if (avvisoCarta) r.avvisi.push(avvisoCarta);
  try { ordinaMovimenti_(sh); SpreadsheetApp.flush(); } catch (err) { r.avvisi.push('riordino: ' + err.message); }
  return r;
}

function elimina_(ss, c, fatto) {
  if (typeof c.id !== 'string' || !/^M-\d+$/.test(c.id)) return { ok: false, errore: 'ID del movimento mancante' };
  const sh = ss.getSheetByName(API.MOV);
  const riga = rigaDiId_(sh, c.id);
  if (riga.errore) return { ok: false, errore: riga.errore };
  const props = PropertiesService.getScriptProperties();
  const prima = Number(props.getProperty('ULTIMO_ID')) || 0;
  const massimo = maxId_(leggiMovimenti_(sh));
  sh.deleteRow(riga.riga);
  const r = { ok: true, id: c.id };
  fatto(r);
  try {
    if (massimo > prima) props.setProperty('ULTIMO_ID', String(massimo));
    SpreadsheetApp.flush();
  } catch (err) { r.avvisi.push('dopo l\'eliminazione: ' + err.message); }
  return r;
}

/** Riga del movimento con quell'ID; errore se manca o se l'ID compare più volte. */
function rigaDiId_(sh, id) {
  const n = ultimaRiga_(sh);
  if (n < 2) return { errore: 'movimento ' + id + ' non trovato' };
  const col = sh.getRange(2, MCOL.ID, n - 1, 1).getValues();
  const righe = [];
  col.forEach(function (r, i) { if (String(r[0]) === id) righe.push(i + 2); });
  if (!righe.length) return { errore: 'movimento ' + id + ' non trovato' };
  if (righe.length > 1) return { errore: 'ID ' + id + ' presente ' + righe.length + ' volte nel foglio: sistemalo a mano' };
  return { riga: righe[0] };
}

/**
 * Scrive D:L e poi A:B (C è la formula del Ciclo) nelle prime righe libere in fondo.
 * L'ID si scrive per ultimo: se la scrittura si interrompe a metà, la riga resta senza ID,
 * non conta come movimento (ultimaRiga_ guarda la colonna A) e la prossima scrittura la ricopre.
 */
function scriviInFondo_(sh, righe, ids) {
  const prima = ultimaRiga_(sh) + 1;
  const servono = prima + righe.length - 1;
  if (servono > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), Math.max(200, servono - sh.getMaxRows()));
  sh.getRange(prima, MCOL.TIPO, righe.length, 9).setValues(righe.map(valoriDaDaL_));
  sh.getRange(prima, MCOL.ID, righe.length, 2).setValues(righe.map(function (v, i) { return [ids[i], v.data]; }));
}

function valoriDaDaL_(v) {
  return [v.tipo, v.conto, v.dest, v.categoria, v.sotto, testoSicuro_(v.desc), v.importo, v.stato, testoSicuro_(v.note)];
}

/**
 * Controlla e ripulisce un movimento ricevuto dall'app (stesse regole di validaMovimento in app/logic.js).
 * Il foglio non riceve mai una sottocategoria che non appartiene alla sua categoria.
 */
function normalizza_(m, categorie) {
  const errori = [];
  const data = parseData_(m.data);
  if (!data) errori.push('Data mancante o non valida');
  const tipo = m.tipo;
  if (API.TIPI.indexOf(tipo) < 0) errori.push('Tipo non valido: ' + (tipo || '(vuoto)'));

  const importo = m.importo;
  if (typeof importo !== 'number' || !isFinite(importo) || importo <= 0) errori.push('Importo mancante o non positivo');
  else if (importo > 1e9 || Math.round(importo * 100) / 100 !== importo) errori.push('Importo con più di due decimali o troppo grande');

  const conto = m.conto;
  if (!conto) errori.push('Conto mancante');
  else if (API.CONTI.indexOf(conto) < 0) errori.push('Conto sconosciuto: ' + conto);

  const dest = m.contoDestinazione || '';
  if (tipo === 'Giroconto') {
    if (!dest) errori.push('Conto di destinazione mancante');
    else if (API.CONTI.indexOf(dest) < 0) errori.push('Conto di destinazione sconosciuto: ' + dest);
    else if (dest === conto) errori.push('Conto di destinazione uguale al conto di partenza');
  } else if (dest) {
    errori.push('Il conto di destinazione vale solo per i giroconti');
  }

  const categoria = m.categoria, sotto = m.sottocategoria;
  if (API.TIPI.indexOf(tipo) >= 0) {
    const delTipo = categorie.righe.filter(function (r) { return r.tipo === tipo; });
    if (!delTipo.some(function (r) { return r.categoria === categoria; })) {
      errori.push('Categoria non valida per ' + tipo + ': ' + (categoria || '(vuota)'));
    } else if (!delTipo.some(function (r) { return r.categoria === categoria && r.sottocategoria === sotto; })) {
      errori.push('La sottocategoria "' + (sotto || '') + '" non appartiene a ' + categoria);
    }
  }

  const stato = m.statoRimborso || '';
  if (categoria === 'Rimborsabili') {
    if (API.STATI_RIMBORSO.indexOf(stato) < 0) errori.push('Stato rimborso mancante o non valido');
  } else if (stato) {
    errori.push('Lo stato rimborso vale solo per i Rimborsabili');
  }

  const desc = String(m.descrizione || '').trim();
  const note = String(m.note || '').trim();
  if (desc.length > API.MAX_TESTO || note.length > API.MAX_TESTO) errori.push('Descrizione o note troppo lunghe');

  return {
    errori: errori,
    v: {
      data: data, tipo: tipo, conto: conto, dest: dest, categoria: categoria, sotto: sotto,
      desc: desc, importo: importo, stato: stato, note: note
    }
  };
}

/**
 * Il foglio interpreta il testo scritto come se lo avessi digitato: "=…" diventa una formula,
 * "10/12" una data, "0012" il numero 12, "vero" un booleano. Con l'apostrofo davanti resta testo così com'è
 * (l'apostrofo non fa parte del valore). Si applica solo al momento di scrivere nella cella.
 */
function testoSicuro_(s) {
  s = String(s);
  return /^[=+\-@]/.test(s) || /^[\d\s.,\/:%€]+$/.test(s) || /^(true|false|vero|falso)$/i.test(s) ? "'" + s : s;
}

function segnaIncassati_(sh, ids) {
  const n = ultimaRiga_(sh);
  const col = sh.getRange(2, MCOL.ID, n - 1, 1).getValues();
  let c = 0;
  col.forEach(function (r, i) {
    if (ids.indexOf(String(r[0])) >= 0) {
      sh.getRange(i + 2, MCOL.STATO).setValue('Incassato');
      c++;
    }
  });
  return c;
}

/** Ordina dal più recente: data decrescente, a parità di data ID decrescente (come la web app di oggi). */
function ordinaMovimenti_(sh) {
  const n = ultimaRiga_(sh);
  if (n < 3) return;
  sh.getRange(2, 1, n - 1, MCOL.NOTE).sort([
    { column: MCOL.DATA, ascending: false },
    { column: MCOL.ID, ascending: false }
  ]);
}


/* ============================== ANGOLETTO ============================== */

function foglioAngoletto_() {
  const id = PropertiesService.getScriptProperties().getProperty('ANGOLETTO_ID');
  if (!id) throw new Error('ANGOLETTO_ID mancante nelle proprietà dello script');
  const sh = SpreadsheetApp.openById(id).getSheetByName(API.ANG_COSTI);
  if (!sh) throw new Error('scheda "' + API.ANG_COSTI + '" non trovata in Angoletto');
  return sh;
}

function soloAngoletto_(a, fatto) {
  const data = parseData_(a.data);
  const importo = a.importo;
  const descrizione = String(a.descrizione || '').trim(), note = String(a.note || '').trim();
  if (!data) return { ok: false, errore: 'Data mancante o non valida' };
  if (typeof importo !== 'number' || !(importo > 0) || importo > 1e9 || Math.round(importo * 100) / 100 !== importo) {
    return { ok: false, errore: 'Importo non valido' };
  }
  if (descrizione.length > API.MAX_TESTO || note.length > API.MAX_TESTO) return { ok: false, errore: 'Descrizione o note troppo lunghe' };
  const esito = scriviInAngoletto_(data, a, descrizione, importo, note, '');
  if (!esito.ok) return { ok: false, errore: 'Angoletto: ' + esito.errore };
  const r = { ok: true, id: null, angoletto: esito };
  fatto(r);
  return r;
}

/**
 * Aggiunge una riga ad "Altri costi" (Data, Categoria, Descrizione, Importo, Tipo, Note) e riordina dal più recente.
 * La colonna Tipo (E) ha una formula: si scrive un valore solo se nella riga la formula manca.
 */
function scriviInAngoletto_(data, ang, descrizione, importo, note, idBudjet) {
  try {
    if (!ang || !ang.categoria) return { ok: false, errore: 'scegli la categoria di Angoletto' };
    const sh = foglioAngoletto_();
    const riga = ultimaRigaAngoletto_(sh) + 1;
    if (riga > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
    const nota = [idBudjet ? 'Da BudJet ' + idBudjet + ' (pagato da conto personale)' : 'Da BudJet', note]
      .filter(String).join(' · ');
    sh.getRange(riga, 1, 1, 4).setValues([[data, testoSicuro_(ang.categoria), testoSicuro_(descrizione), importo]]);
    sh.getRange(riga, 6).setValue(testoSicuro_(nota));
    const cellaTipo = sh.getRange(riga, 5);
    if (!cellaTipo.getFormula()) cellaTipo.setValue(ang.tipoCosto === 'Fisso' ? 'Fisso' : 'Variabile');
    ordinaAltriCosti_(sh);
    return { ok: true };
  } catch (err) {
    return { ok: false, errore: String(err && err.message || err) };
  }
}

function ultimaRigaAngoletto_(sh) {
  const colA = sh.getRange(3, 1, sh.getMaxRows() - 2, 1).getValues();
  for (let i = colA.length - 1; i >= 0; i--) if (colA[i][0] !== '') return i + 3;
  return 2;
}

function ordinaAltriCosti_(sh) {
  SpreadsheetApp.flush();
  const filtro = sh.getFilter();
  if (filtro) { filtro.sort(1, false); return; }
  const ultima = ultimaRigaAngoletto_(sh);
  if (ultima > 3) sh.getRange(3, 1, ultima - 2, 6).sort({ column: 1, ascending: false });
}

/** Categorie usate in "Altri costi" e, per ciascuna, il tipo (Fisso/Variabile) usato più spesso. */
function categorieAngoletto_() {
  try {
    const sh = foglioAngoletto_();
    const n = ultimaRigaAngoletto_(sh);
    if (n < 3) return { categorie: [], tipi: {} };
    const conteggi = {};
    sh.getRange(3, 2, n - 2, 4).getValues().forEach(function (r) {
      const cat = String(r[0]).trim(), tipo = String(r[3]).trim();
      if (!cat) return;
      conteggi[cat] = conteggi[cat] || { Fisso: 0, Variabile: 0 };
      if (tipo === 'Fisso' || tipo === 'Variabile') conteggi[cat][tipo]++;
    });
    const tipi = {};
    Object.keys(conteggi).forEach(function (c) { tipi[c] = conteggi[c].Fisso >= conteggi[c].Variabile ? 'Fisso' : 'Variabile'; });
    return { categorie: Object.keys(conteggi).sort(), tipi: tipi };
  } catch (err) {
    return { categorie: [], tipi: {}, errore: String(err && err.message || err) };
  }
}


/* ============================== LETTURA ============================== */

/**
 * Tutto ciò che l'app mostra. I numeri del ciclo si leggono dalla Dashboard (i calcoli restano quelli
 * del foglio); categorie, ultimi movimenti e anticipi da Movimenti e Categorie.
 */
function leggiStato_(ss) {
  const tz = ss.getSpreadsheetTimeZone();
  const categorie = leggiCategorie_(ss);
  const sh = ss.getSheetByName(API.MOV);
  const movimenti = leggiMovimenti_(sh);
  const dash = leggiDashboard_(ss, categorie);
  return {
    ok: true,
    aggiornato: new Date().toISOString(),
    ciclo: dash.ciclo, dal: dash.dal, al: dash.al, cicloScelto: dash.cicloScelto,
    residuo: dash.residuo, giorni: dash.giorni, alGiorno: dash.alGiorno,
    famiglia: dash.famiglia,
    rimborsi: dash.rimborsi,
    situazione: dash.situazione,
    variabili: dash.variabili,
    anno: dash.anno,
    ultimi: ultimiMovimenti_(movimenti, tz, API.ULTIMI),
    anticipiAperti: anticipiAperti_(movimenti, tz),
    descrizioni: descrizioniRecenti_(movimenti),
    categorie: categorie.righe,
    conti: API.CONTI,
    statiRimborso: API.STATI_RIMBORSO,
    angoletto: categorieAngoletto_(),
    avvisiCarte: avvisiCarteSicuri_(movimenti, new Date()),
    // Voci che la Dashboard non ha dato (etichetta rinominata o spostata): l'app lo può segnalare
    avvisi: ['ciclo', 'residuo', 'giorni', 'alGiorno']
      .filter(function (k) { return dash[k] === null || dash[k] === undefined || dash[k] === ''; })
      .map(function (k) { return 'Dashboard: ' + k + ' non trovato'; })
      .concat(dash.famiglia.length ? [] : ['Dashboard: conti di famiglia non trovati'])
      .concat(dash.anno.length ? [] : ['Dashboard: andamento non trovato'])
  };
}

/**
 * Legge la Dashboard cercando le voci per nome (colonna B a sinistra, E a destra), non per cella fissa:
 * se una riga si sposta, l'API continua a funzionare.
 */
function leggiDashboard_(ss, categorie) {
  const sh = ss.getSheetByName(API.DASH);
  if (!sh) throw new Error('scheda Dashboard non trovata');
  const rng = sh.getRange(1, 1, sh.getLastRow(), Math.min(sh.getLastColumn(), 11));
  const v = rng.getValues(), t = rng.getDisplayValues();
  const testo = function (r, c) { return String(t[r] && t[r][c] !== undefined ? t[r][c] : '').trim(); };
  const valore = function (r, c) { return v[r] ? v[r][c] : ''; };
  const numero = function (r, c) { const x = valore(r, c); return typeof x === 'number' ? arrotonda_(x) : null; };
  const maiuscolo = function (s) { return s !== '' && s === s.toUpperCase() && /[A-Z]/.test(s); };
  const riga = function (col, etichetta) {
    for (let r = 0; r < t.length; r++) if (testo(r, col) === etichetta) return r;
    return -1;
  };

  const out = { famiglia: [], situazione: [], variabili: [], anno: [], rimborsi: { enti: [], totale: null, altre: [] } };

  const rCiclo = riga(1, 'Ciclo mostrato');
  if (rCiclo >= 0) {
    out.ciclo = testo(rCiclo, 2); out.dal = testo(rCiclo, 4); out.al = testo(rCiclo, 6);
    out.cicloScelto = testo(riga(1, 'Ciclo da mostrare'), 2) !== '';
  }
  const num = function (etichetta) { const r = riga(1, etichetta); return r >= 0 ? numero(r, 2) : null; };
  out.residuo = num('Residuo del ciclo');
  out.giorni = num('Giorni rimanenti nel ciclo');
  out.alGiorno = num('Puoi spendere al giorno');

  // Sezioni a sinistra (B titolo in maiuscolo, poi righe voce | valore | nota) fino ad ANDAMENTO
  const rAnd = riga(1, 'ANDAMENTO ULTIMI 12 CICLI');
  const fineSinistra = rAnd >= 0 ? rAnd : t.length;
  let sez = null;
  for (let r = 0; r < fineSinistra; r++) {
    const b = testo(r, 1);
    if (!b || b === 'BUDJET · DASHBOARD' || b === 'Ciclo da mostrare' || b === 'Ciclo mostrato') continue;
    if (maiuscolo(b) && testo(r, 2) === '') { sez = { titolo: b, voci: [] }; out.situazione.push(sez); continue; }
    if (sez) sez.voci.push({ voce: b, valore: numero(r, 2), testo: testo(r, 2), nota: testo(r, 3) });
  }

  // Conti di famiglia: le voci che iniziano con il nome di una sottocategoria "Partita aperta"
  const nomiFamiglia = categorie.righe
    .filter(function (c) { return c.gruppo === 'Partita aperta'; })
    .map(function (c) { return c.sottocategoria; });
  out.situazione.forEach(function (s) {
    s.voci.forEach(function (x) {
      const nome = x.voce.split(':')[0].trim();
      if (nomiFamiglia.indexOf(nome) >= 0 && x.voce.indexOf(':') > 0) out.famiglia.push({ nome: nome, saldo: x.valore, voce: x.voce, nota: x.nota });
    });
  });

  // Sezioni a destra (colonna E)
  let destra = null;
  for (let r = 0; r < fineSinistra; r++) {
    const e = testo(r, 4);
    if (!e) { if (destra !== 'MI DEVONO ANCORA') destra = null; continue; }
    if (maiuscolo(e.split(' (')[0]) && testo(r, 5) === '') {
      destra = e.indexOf('MI DEVONO ANCORA') === 0 ? 'MI DEVONO ANCORA'
        : e.indexOf('SPESE VARIABILI') === 0 ? 'VARIABILI' : e;
      if (destra !== 'MI DEVONO ANCORA' && destra !== 'VARIABILI') out.situazione.push({ titolo: e, voci: [] });
      continue;
    }
    if (destra === 'MI DEVONO ANCORA') {
      if (e === 'Ente') continue;
      const enteRiga = { ente: e, daChiedere: numero(r, 5), richiesto: numero(r, 6), daVerificare: numero(r, 7) };
      if (e === 'Totale') out.rimborsi.totale = enteRiga;
      else if (enteRiga.daChiedere !== null && enteRiga.richiesto !== null) out.rimborsi.enti.push(enteRiga);
      else out.rimborsi.altre.push({ voce: e, valore: numero(r, 5), testo: testo(r, 5), nota: testo(r, 6) });
    } else if (destra === 'VARIABILI') {
      out.variabili.push({ categoria: e, sottocategoria: testo(r, 5), importo: numero(r, 6) });
    } else if (destra) {
      out.situazione[out.situazione.length - 1].voci.push({ voce: e, valore: numero(r, 5), testo: testo(r, 5), nota: testo(r, 6) });
    }
  }

  // Andamento ultimi 12 cicli
  if (rAnd >= 0) {
    const nomi = { 'Entrata': 'entrate', 'Fissa': 'fisse', 'Variabile': 'variabili', 'Accantonata': 'accantonate',
      'Straordinaria': 'straordinarie', 'Saldo del ciclo': 'saldo', 'Casa vacanze': 'casaVacanze' };
    const larghezza = (t[rAnd + 1] || []).length;
    for (let r = rAnd + 2; r < t.length && testo(r, 1); r++) {
      const ciclo = { ciclo: testo(r, 1) };
      for (let c = 2; c < larghezza; c++) {
        const h = testo(rAnd + 1, c);
        if (h) ciclo[nomi[h] || h] = numero(r, c);
      }
      out.anno.push(ciclo);
    }
  }
  return out;
}

function leggiCategorie_(ss) {
  const sh = ss.getSheetByName(API.CAT);
  const n = sh.getLastRow();
  const righe = [], gruppi = {};
  if (n < 2) return { righe: righe, gruppi: gruppi };
  sh.getRange(2, 2, n - 1, 4).getValues().forEach(function (r) { // B:E = Tipo, Categoria, Sottocategoria, Gruppo
    const tipo = String(r[0]).trim(), cat = String(r[1]).trim(), sub = String(r[2]).trim(), gr = String(r[3]).trim();
    if (!tipo || !cat || !sub || !gr) return;
    gruppi[cat + '|' + sub] = gr;
    righe.push({ tipo: tipo, categoria: cat, sottocategoria: sub, gruppo: gr });
  });
  return { righe: righe, gruppi: gruppi };
}

function leggiMovimenti_(sh) {
  const n = ultimaRiga_(sh);
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, MCOL.NOTE).getValues().filter(function (r) { return r[0] !== ''; });
}

/** Ultima riga con un ID in colonna A (le colonne con formule non contano). */
function ultimaRiga_(sh) {
  const ids = sh.getRange(2, 1, sh.getMaxRows() - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) if (ids[i][0] !== '') return i + 2;
  return 1;
}

function numId_(id) {
  const m = String(id).match(/^M-(\d+)$/);
  return m ? Number(m[1]) : 0;
}

function maxId_(movimenti) {
  return movimenti.reduce(function (max, r) { return Math.max(max, numId_(r[MCOL.ID - 1])); }, 0);
}

function formatId_(n) {
  return 'M-' + String(n).padStart(4, '0');
}

function perInserimento_(movimenti) {
  return movimenti.slice().sort(function (a, b) { return numId_(b[MCOL.ID - 1]) - numId_(a[MCOL.ID - 1]); });
}

function movimentoJson_(r, tz) {
  const d = r[MCOL.DATA - 1];
  return {
    id: String(r[MCOL.ID - 1]),
    data: d instanceof Date ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : '',
    tipo: String(r[MCOL.TIPO - 1]),
    conto: String(r[MCOL.CONTO - 1]),
    contoDestinazione: String(r[MCOL.DEST - 1]),
    categoria: String(r[MCOL.CAT - 1]),
    sottocategoria: String(r[MCOL.SUB - 1]),
    descrizione: String(r[MCOL.DESC - 1]),
    importo: Number(r[MCOL.IMPORTO - 1]) || 0,
    statoRimborso: String(r[MCOL.STATO - 1]),
    note: String(r[MCOL.NOTE - 1])
  };
}

function ultimiMovimenti_(movimenti, tz, n) {
  return perInserimento_(movimenti).slice(0, n).map(function (r) { return movimentoJson_(r, tz); });
}

function anticipiAperti_(movimenti, tz) {
  return movimenti
    .filter(function (r) { return r[MCOL.CAT - 1] === 'Rimborsabili' && r[MCOL.STATO - 1] !== 'Incassato'; })
    .map(function (r) { return movimentoJson_(r, tz); });
}

function descrizioniRecenti_(movimenti) {
  const viste = [];
  perInserimento_(movimenti).slice(0, 400).forEach(function (r) {
    const d = String(r[MCOL.DESC - 1]).trim();
    if (d && viste.indexOf(d) < 0) viste.push(d);
  });
  return viste.slice(0, 120);
}

/** "2026-10-10" → data locale a mezzanotte; null se non è una data vera (es. 2026-02-30). */
function parseData_(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

function arrotonda_(n) {
  return Math.round(n * 100) / 100;
}


/* ============================== MANUTENZIONE ============================== */

/* ============================== ANGOLETTO (pagina dell'app) ============================== */

/**
 * Cruscotto della casa vacanze, calcolato dallo script dell'Angoletto (libreria "Angoletto",
 * versione fissa nel manifest): stessi numeri della sua app, nessun calcolo rifatto qui. Sola lettura.
 */
function cruscottoAngoletto_(anno) {
  const id = PropertiesService.getScriptProperties().getProperty('ANGOLETTO_ID');
  if (!id) throw new Error('ANGOLETTO_ID mancante nelle proprietà dello script');
  const n = /^\d{4}$/.test(String(anno || '')) ? Number(anno) : null;
  const a = n !== null && n >= 2000 && n <= 2100 ? n : null;
  const d = Angoletto.cruscottoPerBudjet(id, a);
  return Object.assign({ ok: true }, JSON.parse(JSON.stringify(d)));
}

/**
 * Da eseguire una volta dall'editor (▶ Esegui) dopo la prima installazione: fa comparire la richiesta
 * di autorizzazione di Google e controlla che l'API legga il foglio. Non mostra il token.
 */
function provaApi() {
  const props = PropertiesService.getScriptProperties();
  const stato = leggiStato_(SpreadsheetApp.getActive());
  Logger.log('TOKEN impostato: ' + (String(props.getProperty('TOKEN') || '').length >= 16 ? 'sì' : 'NO'));
  Logger.log('Ciclo: ' + stato.ciclo + ' · residuo ' + stato.residuo + ' · giorni ' + stato.giorni);
  Logger.log('Ultimo movimento: ' + (stato.ultimi[0] ? stato.ultimi[0].id : '-'));
  Logger.log('Angoletto: ' + (stato.angoletto.errore || stato.angoletto.categorie.length + ' categorie'));
}
