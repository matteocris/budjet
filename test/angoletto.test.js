import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datiAngoletto } from '../app/angoletto.js';
import { creaStore, ErroreRete } from '../app/store.js';

// Risposta con la stessa forma di app_cruscotto dello script dell'Angoletto (numeri inventati).
const t = (inc, spe) => ({ inc, spe, ris: Math.round((inc - spe) * 100) / 100, ced: 0, tassaContanti: 0 });
const risposta = (anno = 2026) => ({
  anno, anni: [2025, 2026, 2027],
  meseCorrente: { nome: 'dicembre 2026', t: t(500.5, 1480.25) },
  annoTot: t(17289.07, 19464.14),
  sempre: t(27000, 35000),
  dal: 'marzo 2025',
  tabella: [
    { mese: 'gennaio', chiave: `${anno}-01`, ...t(3376.13, 1017.83), futuro: false },
    { mese: 'febbraio', chiave: `${anno}-02`, ...t(321.38, 900), futuro: false },
    { mese: 'dicembre', chiave: `${anno}-12`, ...t(0, 0), futuro: true },
  ],
  prossimi: [{ dal: '27/12', al: '02/01/27', canale: 'Airbnb', notti: 6, netto: 410.2 }, { dal: '05/01', al: '06/01/27', canale: 'Booking', notti: 1, netto: 80 }],
  prossimiTot: 490.2,
  ultimaSync: '21/12 03:10', esitoSync: 'OK',
  conti: {
    pulizie: { pagateFino: '14/12/26', anticipate: 2, daPagare: 0, importoDaPagare: 0 },
    lavanderia: { pagataFino: '10/12/26', maturato: 60, pagato: 0, daPagare: 60, righe: [{ data: '14/12', ospiti: 2, importo: 30 }, { data: '20/12', ospiti: 2, importo: 30 }] },
  },
});

test('datiAngoletto: le stesse informazioni dell\'app dell\'Angoletto', () => {
  const d = datiAngoletto(risposta());
  assert.equal(d.mese.titolo, 'Questo mese · dicembre 2026');
  assert.deepEqual(d.mese.tre.map((x) => [x.nome, x.valore, x.tono]),
    [['Incassato', '500,50 €', ''], ['Speso', '1.480,25 €', ''], ['Risultato', '−979,75 €', 'male']]);
  assert.deepEqual(d.anni, [2027, 2026, 2025]);
  assert.equal(d.annoTot[2].valore, '−2.175,07 €');
  assert.equal(d.sempre.titolo, 'Da marzo 2025 a oggi');
  // Mese per mese: euro interi, mesi futuri senza colore
  assert.deepEqual(d.tabella[0], { mese: 'gen', inc: '3.376 €', spe: '1.018 €', ris: '2.358 €', futuro: false, tono: 'bene' });
  assert.equal(d.tabella[1].tono, 'male');
  assert.equal(d.tabella[2].tono, '');
  assert.equal(d.pulizie.stato, '2 in anticipo');
  assert.equal(d.pulizie.daPagare, false);
  assert.equal(d.lavanderia.stato, 'da pagare 60,00 €');
  assert.deepEqual(d.lavanderia.righe[0], { voce: 'Check-out 14/12 · 2 ospiti', valore: '30,00 €' });
  assert.deepEqual(d.prossimi.map((x) => x.nota), ['Airbnb · 6 notti', 'Booking · 1 notte']);
  assert.equal(d.prossimiTot, '490,20 €');
  assert.equal(d.avviso, '');
  assert.equal(d.sync, 'Prenotazioni aggiornate da Lodgify: 21/12 03:10');
});

test('datiAngoletto: Lodgify non riuscito, pulizie da pagare, niente in arrivo, dati assenti', () => {
  const r = risposta();
  r.esitoSync = 'Errore: 401';
  r.conti.pulizie = { pagateFino: '01/12/26', anticipate: 0, daPagare: 3, importoDaPagare: 90 };
  r.prossimi = [];
  const d = datiAngoletto(r);
  assert.equal(d.avviso, 'Ultimo aggiornamento da Lodgify non riuscito: Errore: 401');
  assert.equal(d.pulizie.stato, 'da pagare 3 (90,00 €)');
  assert.equal(d.pulizie.daPagare, true);
  assert.equal(d.prossimiTot, '');
  assert.equal(datiAngoletto(null), null);
  assert.doesNotThrow(() => datiAngoletto({}));
});

function memoria() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('store.angoletto: chiede al foglio, tiene una copia per anno, sopravvive alla riapertura', async () => {
  const corpi = [];
  let online = true;
  const fetch = async (_u, o) => {
    if (!online) throw new Error('offline');
    const c = JSON.parse(o.body);
    corpi.push(c);
    return { ok: true, json: async () => ({ ok: true, ...risposta(c.anno || 2026) }) };
  };
  const mem = memoria();
  const store = creaStore({ url: 'https://script.google.com/macros/s/x/exec', token: 't'.repeat(40), fetch, storage: mem, pianifica: () => 1, annulla: () => {} });
  assert.equal(store.angolettoInMemoria(), null);
  const r = await store.angoletto();
  assert.equal(r.anno, 2026);
  assert.equal('ok' in r, false);
  await store.angoletto(2025);
  assert.deepEqual(corpi.map((c) => [c.azione, c.anno]), [['angoletto', undefined], ['angoletto', 2025]]);
  // Riapertura dell'app: copie ancora lì
  const dopo = creaStore({ url: 'https://script.google.com/macros/s/x/exec', token: 't'.repeat(40), fetch, storage: mem, pianifica: () => 1, annulla: () => {} });
  assert.equal(dopo.angolettoInMemoria().anno, 2026);
  assert.equal(dopo.angolettoInMemoria(2025).anno, 2025);
  // Senza rete: errore di rete, la copia resta
  online = false;
  await assert.rejects(dopo.angoletto(), ErroreRete);
  assert.equal(dopo.angolettoInMemoria().anno, 2026);
});

test('store.angoletto: errore dell\'API non cancella la copia; al massimo 3 anni passati in memoria', async () => {
  let errore = null;
  const fetch = async (_u, o) => {
    const c = JSON.parse(o.body);
    return { ok: true, json: async () => (errore ? { ok: false, errore } : { ok: true, ...risposta(c.anno || 2026) }) };
  };
  const store = creaStore({ url: 'https://script.google.com/macros/s/x/exec', token: 't'.repeat(40), fetch, storage: memoria(), pianifica: () => 1, annulla: () => {} });
  await store.angoletto();
  for (const a of [2021, 2022, 2023, 2024]) { await store.angoletto(a); await new Promise((r) => setTimeout(r, 2)); }
  assert.equal(store.angolettoInMemoria(2021), null); // il più vecchio letto è uscito
  assert.equal(store.angolettoInMemoria(2024).anno, 2024);
  assert.equal(store.angolettoInMemoria().anno, 2026);
  errore = 'ANGOLETTO_ID mancante';
  await assert.rejects(store.angoletto(), /ANGOLETTO_ID mancante/);
  assert.equal(store.angolettoInMemoria().anno, 2026);
});
