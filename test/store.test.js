import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creaStore } from '../app/store.js';

const URL_API = 'https://script.google.com/macros/s/finto/exec';
const TOKEN = 'token-di-prova-lungo-almeno-32-caratteri';

// Svuota le promesse in sospeso (più giri: fetch → json → passi successivi).
const attendi = async (giri = 10) => { for (let i = 0; i < giri; i++) await new Promise((r) => setImmediate(r)); };

function memoria(iniziale = {}) {
  const m = new Map(Object.entries(iniziale).map(([k, v]) => [k, JSON.stringify(v)]));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m, leggi: (k) => JSON.parse(m.get(k) || 'null') };
}

// Finto server: tiene i movimenti, risponde come l'API, si può spegnere o rallentare.
function server() {
  const s = {
    online: true,
    chiamate: [],
    visti: new Map(),
    prossimoId: 11,
    ultimi: [{ id: 'M-0010', data: '2026-12-18', categoria: 'Famiglia', sottocategoria: 'Salute', importo: 20.5 }],
    residuo: 508.07,
    rispostaForzata: null, // (corpo) => risposta, per simulare errori
    sospese: null, // se è un array, le risposte aspettano finché non si chiama libera()
  };
  s.libera = () => { const q = s.sospese || []; s.sospese = null; q.forEach((f) => f()); };
  s.fetch = async (url, opzioni) => {
    if (!s.online) throw new TypeError('Failed to fetch');
    const corpo = JSON.parse(opzioni.body);
    s.chiamate.push({ url, opzioni, corpo });
    if (s.sospese) await new Promise((r) => s.sospese.push(r));
    if (!s.online) throw new TypeError('Failed to fetch');
    const risposta = s.rispostaForzata ? s.rispostaForzata(corpo) : s.rispondi(corpo);
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(risposta)) };
  };
  s.rispondi = (c) => {
    if (c.token !== TOKEN) return { ok: false, errore: 'non autorizzato' };
    if (c.azione === 'stato') return { ok: true, ciclo: 'dicembre 2026', residuo: s.residuo, ultimi: s.ultimi.slice(), avvisi: [] };
    if (s.visti.has(c.idCliente)) return { ...s.visti.get(c.idCliente), doppione: true };
    let r;
    if (c.azione === 'aggiungi') {
      const nuovi = c.movimenti || [c.movimento];
      const ids = nuovi.map(() => `M-${String(s.prossimoId++).padStart(4, '0')}`);
      nuovi.forEach((m, i) => s.ultimi.unshift({ ...m, id: ids[i] }));
      r = { ok: true, id: ids[0], ids };
    } else if (c.azione === 'modifica') {
      const m = s.ultimi.find((x) => x.id === c.id);
      if (!m) return { ok: false, errore: 'movimento ' + c.id + ' non trovato' };
      Object.assign(m, c.movimento);
      r = { ok: true, id: c.id };
    } else {
      const i = s.ultimi.findIndex((x) => x.id === c.id);
      if (i < 0) return { ok: false, errore: 'movimento ' + c.id + ' non trovato' };
      s.ultimi.splice(i, 1);
      r = { ok: true, id: c.id };
    }
    s.visti.set(c.idCliente, r);
    return r;
  };
  s.scritture = () => s.chiamate.filter((c) => c.corpo.azione !== 'stato');
  return s;
}

function finestra() {
  const asc = {};
  return { addEventListener: (e, f) => { asc[e] = f; }, emetti: (e) => asc[e] && asc[e]() };
}

function timer() {
  const t = { pianificati: [] };
  t.pianifica = (f, ms) => { const x = { f, ms }; t.pianificati.push(x); return x; };
  t.annulla = (x) => { t.pianificati = t.pianificati.filter((y) => y !== x); };
  t.scatta = () => { const q = t.pianificati; t.pianificati = []; q.forEach((x) => x.f()); };
  return t;
}

let n = 0;
function ambiente({ cache, coda, rete = server(), storage } = {}) {
  const mem = storage || memoria({ ...(cache ? { 'budjet.stato': cache } : {}), ...(coda ? { 'budjet.coda': coda } : {}) });
  const fin = finestra();
  const tim = timer();
  const store = creaStore({
    url: URL_API, token: TOKEN, fetch: rete.fetch, storage: mem, ascolta: fin,
    pianifica: tim.pianifica, annulla: tim.annulla, generaId: () => `id-generato-${n++}`,
    inLinea: () => rete.online,
  });
  const eventi = [];
  for (const e of ['aggiornato', 'errore', 'avviso', 'coda']) store.on(e, (d) => eventi.push([e, d]));
  return { store, rete, mem, fin, tim, eventi };
}

const spesa = (extra = {}) => ({ data: '2026-12-20', tipo: 'Uscita', conto: 'Principale', categoria: 'Famiglia',
  sottocategoria: 'Spesa alimentare', descrizione: 'Coop', importo: 12.5, ...extra });
const cacheVecchia = { ciclo: 'dicembre 2026', residuo: 400, ultimi: [{ id: 'M-0009', importo: 1 }] };

// ---------- lettura ----------

test('carica: i dati salvati sul telefono subito, poi quelli del foglio', async () => {
  const { store, rete, mem, eventi } = ambiente({ cache: cacheVecchia });
  const subito = store.carica();
  assert.equal(subito.residuo, 400, 'prima della rete si vede la cache');
  assert.equal(rete.chiamate.length, 1, 'e intanto parte la richiesta');
  await attendi();
  const agg = eventi.filter(([e]) => e === 'aggiornato').at(-1)[1];
  assert.equal(agg.residuo, 508.07);
  assert.equal(store.stato().residuo, 508.07);
  assert.equal(mem.leggi('budjet.stato').residuo, 508.07, 'la cache è aggiornata per la prossima apertura');
});

test('carica la prima volta (nessuna cache): null, poi i dati', async () => {
  const { store, eventi } = ambiente();
  assert.equal(store.carica(), null);
  await attendi();
  assert.equal(eventi.find(([e]) => e === 'aggiornato')[1].residuo, 508.07);
});

test('carica senza rete: resta la cache, errore di rete segnalato', async () => {
  const rete = server();
  rete.online = false;
  const { store, eventi } = ambiente({ cache: cacheVecchia, rete });
  assert.equal(store.carica().residuo, 400);
  await attendi();
  assert.equal(store.stato().residuo, 400);
  assert.equal(eventi.find(([e]) => e === 'errore')[1].tipo, 'rete');
});

test('il token viaggia nel corpo della richiesta, mai nell\'indirizzo', async () => {
  const { store, rete } = ambiente();
  store.carica();
  await attendi();
  const c = rete.chiamate[0];
  assert.equal(c.url, URL_API);
  assert.ok(!c.url.includes(TOKEN));
  assert.equal(c.opzioni.method, 'POST');
  assert.equal(c.corpo.token, TOKEN);
  assert.match(c.opzioni.headers['Content-Type'], /^text\/plain/);
});

test('dati del foglio che arrivano dopo una scrittura riuscita: si rilegge', async () => {
  const rete = server();
  const { store } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const lettura = store.aggiorna(); // parte la lettura e resta in sospeso
  await attendi();
  const lettureSospese = rete.sospese;
  rete.sospese = null; // la scrittura passa subito
  await store.salva('aggiungi', { movimento: spesa() });
  lettureSospese.forEach((f) => f()); // ora arriva la lettura vecchia, partita prima della scrittura
  await lettura;
  await attendi();
  assert.ok(store.stato().ultimi.some((m) => m.id === 'M-0011'), 'il movimento nuovo non sparisce');
});

// ---------- scrittura ----------

test('salva: il movimento compare subito "in attesa", prima della risposta del foglio', async () => {
  const rete = server();
  const { store } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const p = store.salva('aggiungi', { movimento: spesa() });
  const v = store.stato();
  assert.equal(v.ultimi[0].descrizione, 'Coop');
  assert.equal(v.ultimi[0].inAttesa, true);
  assert.equal(v.inAttesa, 1);
  await attendi();
  rete.libera();
  const r = await p;
  assert.equal(r.ok, true);
  assert.equal(r.id, 'M-0011');
  assert.equal(store.stato().ultimi[0].id, 'M-0011');
  assert.equal(store.stato().ultimi[0].inAttesa, undefined);
  assert.equal(store.stato().inAttesa, 0);
});

test('senza rete il movimento resta in coda e parte da solo al ritorno della rete', async () => {
  const rete = server();
  rete.online = false;
  const { store, mem, fin, eventi } = ambiente({ cache: cacheVecchia, rete });
  const r = await store.salva('aggiungi', { movimento: spesa() });
  assert.deepEqual([r.ok, r.inAttesa], [false, true]);
  assert.equal(mem.leggi('budjet.coda').length, 1, 'la coda è salvata sul telefono');
  assert.ok(eventi.some(([e]) => e === 'coda'));
  assert.equal(store.stato().ultimi[0].inAttesa, true);

  rete.online = true;
  fin.emetti('online');
  await attendi();
  assert.equal(rete.scritture().length, 1);
  assert.equal(mem.leggi('budjet.coda').length, 0);
  assert.equal(store.stato().ultimi[0].id, 'M-0011');
});

test('senza rete si riprova a intervalli crescenti', async () => {
  const rete = server();
  rete.online = false;
  const { store, tim } = ambiente({ cache: cacheVecchia, rete });
  await store.salva('aggiungi', { movimento: spesa() });
  assert.equal(tim.pianificati[0].ms, 5000);
  tim.scatta();
  await attendi();
  assert.equal(tim.pianificati[0].ms, 15000);
  tim.scatta();
  await attendi();
  assert.equal(tim.pianificati[0].ms, 60000);
  rete.online = true;
  tim.scatta();
  await attendi();
  assert.equal(store.coda().length, 0);
  assert.equal(tim.pianificati.length, 0);
});

test('app chiusa con movimenti in coda: alla riapertura partono', async () => {
  const rete = server();
  rete.online = false;
  const mem = memoria({ 'budjet.stato': cacheVecchia });
  const a = ambiente({ rete, storage: mem });
  await a.store.salva('aggiungi', { movimento: spesa() });
  // l'app si chiude; si riapre con la rete
  rete.online = true;
  const b = ambiente({ rete, storage: mem });
  assert.equal(b.store.carica().ultimi[0].inAttesa, true, 'alla riapertura il movimento è ancora visibile');
  await attendi();
  assert.equal(rete.scritture().length, 1);
  assert.equal(b.store.coda().length, 0);
});

test('due salvataggi con lo stesso idCliente: una sola chiamata utile', async () => {
  const rete = server();
  const { store } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const p1 = store.salva('aggiungi', { movimento: spesa() }, { idCliente: 'pannello-1234' });
  const p2 = store.salva('aggiungi', { movimento: spesa() }, { idCliente: 'pannello-1234' });
  assert.equal(p1, p2, 'stessa promessa');
  assert.equal(store.stato().ultimi.filter((m) => m.inAttesa).length, 1);
  await attendi();
  rete.libera();
  await p1;
  await attendi();
  assert.equal(rete.scritture().length, 1);
});

test('stesso idCliente rimasto in coda senza rete: non si aggiunge una seconda volta', async () => {
  const rete = server();
  rete.online = false;
  const { store } = ambiente({ cache: cacheVecchia, rete });
  await store.salva('aggiungi', { movimento: spesa() }, { idCliente: 'pannello-5678' });
  const r = await store.salva('aggiungi', { movimento: spesa() }, { idCliente: 'pannello-5678' });
  assert.equal(r.inAttesa, true);
  assert.equal(store.coda().length, 1);
});

test('risposta persa per strada: il nuovo invio non scrive di nuovo (il foglio riconosce l\'idCliente)', async () => {
  const rete = server();
  const { store, tim } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const p = store.salva('aggiungi', { movimento: spesa() });
  await attendi();
  // il foglio scrive, ma la rete cade prima della risposta
  rete.rispondi({ token: TOKEN, ...rete.chiamate[0].corpo });
  rete.online = false;
  rete.libera();
  assert.equal((await p).inAttesa, true);
  rete.online = true;
  tim.scatta();
  await attendi();
  assert.equal(store.coda().length, 0);
  assert.equal(rete.ultimi.filter((m) => m.descrizione === 'Coop').length, 1, 'una sola riga nel foglio');
});

test('rifiutato dal foglio: tolto dalla coda, conservato tra gli scartati, errore all\'interfaccia', async () => {
  const rete = server();
  rete.rispostaForzata = (c) => (c.azione === 'stato' ? rete.rispondi(c) : { ok: false, errore: 'La sottocategoria "X" non appartiene a Famiglia' });
  const { store, eventi } = ambiente({ cache: cacheVecchia, rete });
  const r = await store.salva('aggiungi', { movimento: spesa() });
  assert.equal(r.ok, false);
  assert.match(r.errore, /sottocategoria/);
  assert.equal(store.coda().length, 0);
  assert.equal(store.scartati()[0].dati.movimento.descrizione, 'Coop');
  assert.ok(eventi.some(([e, d]) => e === 'errore' && d.tipo === 'scartato'));
  assert.ok(!store.stato().ultimi.some((m) => m.inAttesa), 'il movimento rifiutato non resta in lista');
});

test('foglio occupato o codice segreto sbagliato: il movimento resta in coda', async () => {
  for (const errore of ['foglio occupato, riprova', 'non autorizzato']) {
    const rete = server();
    rete.rispostaForzata = () => ({ ok: false, errore });
    const { store, tim, eventi } = ambiente({ cache: cacheVecchia, rete });
    const r = await store.salva('aggiungi', { movimento: spesa() });
    assert.equal(r.inAttesa, true, errore);
    assert.equal(store.coda().length, 1);
    assert.equal(tim.pianificati.length, 1);
    assert.ok(eventi.some(([e, d]) => e === 'errore' && d.errore === errore));
    assert.equal(store.scartati().length, 0);
  }
});

test('risposta con avvisi: salvato, avviso all\'interfaccia', async () => {
  const rete = server();
  rete.rispostaForzata = (c) => (c.azione === 'stato' ? rete.rispondi(c) : { ...rete.rispondi(c), avvisi: ['riordino: errore'] });
  const { store, eventi } = ambiente({ cache: cacheVecchia, rete });
  assert.equal((await store.salva('aggiungi', { movimento: spesa() })).ok, true);
  assert.ok(eventi.some(([e, d]) => e === 'avviso' && d.avvisi[0] === 'riordino: errore'));
});

test('avvisi sugli addebiti delle carte: all\'interfaccia, da chiudere a mano', async () => {
  const rete = server();
  rete.rispostaForzata = (c) => ({ ...rete.rispondi(c), avvisiCarte: ['Addebito Amex: prova'] });
  const { store, eventi } = ambiente({ cache: cacheVecchia, rete });
  await store.aggiorna();
  assert.ok(eventi.some(([e, d]) => e === 'avviso' && d.daChiudere && d.avvisi[0] === 'Addebito Amex: prova'));
});

test('tempo scaduto: trattato come rete assente, il movimento resta in coda', async () => {
  const mem = memoria({ 'budjet.stato': cacheVecchia });
  const tim = timer();
  const fetchLento = (_u, o) => new Promise((_r, rifiuta) => {
    o.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rifiuta(e); });
  });
  const store = creaStore({ url: URL_API, token: TOKEN, fetch: fetchLento, storage: mem, pianifica: tim.pianifica, annulla: tim.annulla, timeoutMs: 5 });
  const r = await store.salva('aggiungi', { movimento: spesa() });
  assert.equal(r.inAttesa, true);
  assert.equal(r.errore, 'tempo scaduto');
  assert.equal(store.coda().length, 1);
});

test('configurazione mancante: nessuna chiamata, il movimento resta in coda', async () => {
  const mem = memoria();
  let chiamate = 0;
  const store = creaStore({ url: '', token: '', fetch: async () => { chiamate++; }, storage: mem, pianifica: () => 1, annulla: () => {} });
  const r = await store.salva('aggiungi', { movimento: spesa() });
  assert.equal(r.inAttesa, true);
  assert.equal(chiamate, 0);
});

// ---------- modifica ed eliminazione ----------

test('modifica ed elimina: subito nella vista, poi sul foglio', async () => {
  const { store, rete } = ambiente({ cache: { ...cacheVecchia, ultimi: [{ id: 'M-0010', descrizione: 'Farmacia', importo: 20.5 }] } });
  const p = store.salva('modifica', { id: 'M-0010', movimento: { descrizione: 'Farmacia centrale', importo: 21 } });
  assert.equal(store.stato().ultimi[0].descrizione, 'Farmacia centrale');
  assert.equal(store.stato().ultimi[0].inAttesa, true);
  await p;
  assert.equal(rete.ultimi[0].descrizione, 'Farmacia centrale');
  const e = store.salva('elimina', { id: 'M-0010' });
  assert.ok(!store.stato().ultimi.some((m) => m.id === 'M-0010'));
  assert.equal((await e).ok, true);
  assert.equal(rete.ultimi.length, 0);
});

test('modifica di un movimento non ancora partito: cambia quello in coda, una sola scrittura', async () => {
  const rete = server();
  rete.online = false;
  const { store, fin } = ambiente({ cache: cacheVecchia, rete });
  await store.salva('aggiungi', { movimento: spesa() });
  const tmp = store.stato().ultimi[0].id;
  assert.match(tmp, /^tmp-/);
  const r = await store.salva('modifica', { id: tmp, movimento: { importo: 13 } });
  assert.equal(r.inCoda, true);
  assert.equal(store.coda().length, 1);
  assert.equal(store.stato().ultimi[0].importo, 13);
  rete.online = true;
  fin.emetti('online');
  await attendi();
  assert.equal(rete.scritture().length, 1);
  assert.equal(rete.ultimi[0].importo, 13);
});

test('eliminazione di un movimento non ancora partito: non parte niente', async () => {
  const rete = server();
  rete.online = false;
  const { store, fin } = ambiente({ cache: cacheVecchia, rete });
  const p = store.salva('aggiungi', { movimento: spesa() });
  const tmp = store.stato().ultimi[0].id;
  await p;
  assert.equal((await store.salva('elimina', { id: tmp })).ok, true);
  assert.equal(store.coda().length, 0);
  assert.ok(!store.stato().ultimi.some((m) => m.id === tmp));
  rete.online = true;
  fin.emetti('online');
  await attendi();
  assert.equal(rete.scritture().length, 0);
});

test('modifica mentre il movimento sta viaggiando: parte dopo, con l\'ID vero', async () => {
  const rete = server();
  const { store } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const p = store.salva('aggiungi', { movimento: spesa() });
  const tmp = store.stato().ultimi[0].id;
  await attendi();
  const m = store.salva('modifica', { id: tmp, movimento: { importo: 14 } });
  rete.libera();
  await p;
  const r = await m;
  assert.equal(r.ok, true, r.errore);
  assert.deepEqual(rete.scritture().map((c) => [c.corpo.azione, c.corpo.id]), [['aggiungi', undefined], ['modifica', 'M-0011']]);
  assert.equal(rete.ultimi[0].importo, 14);
});

test('ID provvisorio usato dopo la conferma: si usa quello vero', async () => {
  const { store, rete } = ambiente({ cache: cacheVecchia });
  const p = store.salva('aggiungi', { movimento: spesa() });
  const tmp = store.stato().ultimi[0].id;
  await p;
  assert.equal((await store.salva('elimina', { id: tmp })).ok, true);
  assert.equal(rete.scritture().at(-1).corpo.id, 'M-0011');
});

test('spesa divisa: due righe in attesa, poi i due ID veri', async () => {
  const { store } = ambiente({ cache: cacheVecchia });
  const p = store.salva('aggiungi', { movimenti: [spesa({ importo: 6.26 }), spesa({ categoria: 'Conti famiglia', sottocategoria: 'Moglie', importo: 6.25 })] });
  assert.equal(store.stato().ultimi.filter((m) => m.inAttesa).length, 2);
  const r = await p;
  assert.deepEqual(r.ids, ['M-0011', 'M-0012']);
  assert.deepEqual(store.stato().ultimi.slice(0, 2).map((m) => m.id), ['M-0011', 'M-0012']);
});

test('l\'ordine delle operazioni in coda si rispetta', async () => {
  const rete = server();
  rete.online = false;
  const { store, fin } = ambiente({ cache: cacheVecchia, rete });
  store.salva('aggiungi', { movimento: spesa({ descrizione: 'prima' }) });
  store.salva('modifica', { id: 'M-0010', movimento: { importo: 1 } });
  store.salva('aggiungi', { movimento: spesa({ descrizione: 'terza' }) });
  await attendi();
  rete.online = true;
  fin.emetti('online');
  await attendi(20);
  assert.deepEqual(rete.scritture().map((c) => c.corpo.azione + (c.corpo.movimento?.descrizione ? ':' + c.corpo.movimento.descrizione : '')),
    ['aggiungi:prima', 'modifica', 'aggiungi:terza']);
});

test('azione sconosciuta: rifiutata subito', async () => {
  const { store } = ambiente();
  await assert.rejects(store.salva('cancella-tutto', {}));
});

test('memoria del telefono non disponibile: l\'app funziona lo stesso', async () => {
  const rotta = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('piena'); } };
  const rete = server();
  const store = creaStore({ url: URL_API, token: TOKEN, fetch: rete.fetch, storage: rotta, pianifica: () => 1, annulla: () => {} });
  assert.equal(store.carica(), null);
  await attendi();
  assert.equal(store.stato().residuo, 508.07);
  assert.equal((await store.salva('aggiungi', { movimento: spesa() })).ok, true);
});

// ---------- dopo la revisione ----------

test('modifica di un movimento già partito con risposta persa: parte dopo, con l\'ID vero', async () => {
  const rete = server();
  const { store, tim } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const p = store.salva('aggiungi', { movimento: spesa() });
  const tmp = store.stato().ultimi[0].id;
  await attendi();
  // il foglio scrive, la risposta si perde
  rete.rispondi({ token: TOKEN, ...rete.chiamate[0].corpo });
  rete.online = false;
  rete.libera();
  await p;
  const m = store.salva('modifica', { id: tmp, movimento: { importo: 99 } });
  assert.equal(store.coda().length, 2, 'la modifica non tocca l\'aggiungi già tentato');
  rete.online = true;
  tim.scatta();
  await attendi(20);
  assert.equal((await m).ok, true);
  assert.equal(rete.ultimi.find((x) => x.descrizione === 'Coop').importo, 99);
});

test('eliminazione di un movimento già partito con risposta persa: si elimina davvero dal foglio', async () => {
  const rete = server();
  const { store, tim } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const p = store.salva('aggiungi', { movimento: spesa() });
  const tmp = store.stato().ultimi[0].id;
  await attendi();
  rete.rispondi({ token: TOKEN, ...rete.chiamate[0].corpo });
  rete.online = false;
  rete.libera();
  await p;
  store.salva('elimina', { id: tmp });
  rete.online = true;
  tim.scatta();
  await attendi(20);
  assert.equal(rete.ultimi.filter((x) => x.descrizione === 'Coop').length, 0);
  assert.equal(store.coda().length, 0);
});

test('metà di una spesa divisa ancora in coda: l\'eliminazione aspetta l\'ID vero', async () => {
  const rete = server();
  rete.online = false;
  const { store, fin } = ambiente({ cache: cacheVecchia, rete });
  store.salva('aggiungi', { movimenti: [spesa({ importo: 6.26 }), spesa({ categoria: 'Conti famiglia', sottocategoria: 'Moglie', importo: 6.25 })] });
  const tmpSua = store.stato().ultimi[1].id;
  store.salva('elimina', { id: tmpSua });
  assert.equal(store.coda().length, 2);
  rete.online = true;
  fin.emetti('online');
  await attendi(20);
  assert.deepEqual(rete.scritture().map((c) => [c.corpo.azione, c.corpo.id]), [['aggiungi', undefined], ['elimina', 'M-0012']]);
});

test('due letture che arrivano al contrario: vince la più recente', async () => {
  const rete = server();
  const { store } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const vecchia = store.aggiorna();
  await attendi();
  const sospesaVecchia = rete.sospese;
  rete.sospese = null;
  rete.residuo = 300;
  await store.aggiorna();
  rete.residuo = 999; // la lettura vecchia risponderebbe con questo
  sospesaVecchia.forEach((f) => f());
  await vecchia;
  assert.equal(store.stato().residuo, 300);
});

test('lettura che arriva prima della conferma: la spesa non compare due volte', async () => {
  const rete = server();
  const { store } = ambiente({ cache: cacheVecchia, rete });
  rete.sospese = [];
  const p = store.salva('aggiungi', { movimento: spesa() });
  await attendi();
  const scrittura = rete.sospese;
  rete.sospese = null;
  rete.rispondi({ token: TOKEN, ...rete.chiamate[0].corpo }); // il foglio ha scritto
  await store.aggiorna(); // e la lettura lo vede, prima della risposta
  scrittura.forEach((f) => f());
  await p;
  assert.equal(store.stato().ultimi.filter((m) => m.id === 'M-0011').length, 1);
});

test('risposta che si blocca a metà: il tempo massimo vale anche per la lettura del corpo', async () => {
  const mem = memoria({ 'budjet.stato': cacheVecchia });
  const fetchMuto = async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) });
  const store = creaStore({ url: URL_API, token: TOKEN, fetch: fetchMuto, storage: mem, pianifica: () => 1, annulla: () => {}, timeoutMs: 5 });
  const r = await store.salva('aggiungi', { movimento: spesa() });
  assert.equal(r.inAttesa, true);
  assert.equal(r.errore, 'tempo scaduto');
});

test('guasti passeggeri di Google: il movimento resta in coda', async () => {
  for (const errore of ['Service Spreadsheets timed out while accessing document', 'Servizio non disponibile', 'Too many simultaneous invocations']) {
    const rete = server();
    rete.rispostaForzata = () => ({ ok: false, errore });
    const { store } = ambiente({ cache: cacheVecchia, rete });
    assert.equal((await store.salva('aggiungi', { movimento: spesa() })).inAttesa, true, errore);
    assert.equal(store.coda().length, 1);
  }
});

test('risposte illeggibili di fila: dopo 8 tentativi il movimento va tra gli scartati', async () => {
  const mem = memoria({ 'budjet.stato': cacheVecchia });
  const tim = timer();
  const fetchHtml = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('<html>'); } });
  const store = creaStore({ url: URL_API, token: TOKEN, fetch: fetchHtml, storage: mem, pianifica: tim.pianifica, annulla: tim.annulla });
  await store.salva('aggiungi', { movimento: spesa() });
  for (let i = 0; i < 10 && store.coda().length; i++) { tim.scatta(); await attendi(); }
  assert.equal(store.coda().length, 0);
  assert.match(store.scartati()[0].errore, /rispondere male/);
});

test('coda non salvabile sul telefono: l\'interfaccia viene avvisata', async () => {
  const m = new Map();
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { if (k === 'budjet.coda') throw new Error('QuotaExceededError'); m.set(k, v); } };
  const rete = server();
  rete.online = false;
  const eventi = [];
  const store = creaStore({ url: URL_API, token: TOKEN, fetch: rete.fetch, storage, pianifica: () => 1, annulla: () => {}, inLinea: () => false });
  store.on('errore', (e) => eventi.push(e));
  await store.salva('aggiungi', { movimento: spesa() });
  assert.ok(eventi.some((e) => e.tipo === 'memoria'));
});

test('coda illeggibile sul telefono: messa da parte, non cancellata', () => {
  const mem = memoria();
  mem.m.set('budjet.coda', '{rotto');
  creaStore({ url: URL_API, token: TOKEN, fetch: async () => {}, storage: mem });
  assert.equal(mem.m.get('budjet.coda.illeggibile'), '{rotto');
});

test('errore imprevisto durante l\'invio: nessuna promessa resta appesa', async () => {
  const mem = memoria({ 'budjet.stato': cacheVecchia });
  const store = creaStore({ url: URL_API, token: TOKEN, storage: mem, pianifica: () => 1, annulla: () => {},
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, get ids() { throw new Error('dati strani'); } }) }) });
  const r = await store.salva('aggiungi', { movimento: spesa() });
  assert.equal(r.ok, true);
  assert.equal(store.coda().length, 0);
});

test('idCliente anche senza crypto.randomUUID (iOS vecchi)', async () => {
  const { nuovoIdCliente } = await import('../app/store.js');
  const originale = globalThis.crypto.randomUUID;
  try {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
    const id = nuovoIdCliente();
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  } finally {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: originale, configurable: true });
  }
});
