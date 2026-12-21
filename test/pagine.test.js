import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titoloLeggibile, cicloBreve, datiSituazione, datiAnno } from '../app/pagine.js';
import { formatEuro } from '../app/logic.js';

// Stato con la stessa forma di quello dell'API (numeri inventati).
const voce = (v, valore, nota = '') => ({ voce: v, valore, testo: valore === null ? 'collega Angoletto' : formatEuro(valore), nota });
const stato = {
  ciclo: 'dicembre 2026', dal: '26/11/2026', al: '25/12/2026', cicloScelto: false,
  situazione: [
    { titolo: 'QUANTO POSSO SPENDERE', voci: [voce('Entrate del ciclo', 3000), voce('− Rate fisse', -1000), voce('Disponibile per le spese variabili', 2000), voce('Residuo del ciclo', -12.5), voce('Giorni rimanenti nel ciclo', 6)] },
    { titolo: 'FUORI BUDGET NEL CICLO', voci: [voce('Spese straordinarie', 0, 'una tantum')] },
    { titolo: 'LIQUIDITÀ', voci: [voce('Liquidità libera', 4000.4)] },
    { titolo: 'CASA VACANZE (da Angoletto)', voci: [voce('Risultato del mese', null), voce('Risultato da inizio anno', 321)] },
  ],
  rimborsi: {
    enti: [
      { ente: 'Credem', daChiedere: 40, richiesto: 120.5, daVerificare: 0 },
      { ente: 'FBA', daChiedere: 0, richiesto: 0, daVerificare: 0 },
    ],
    totale: { ente: 'Totale', daChiedere: 40, richiesto: 120.5, daVerificare: 0 },
    altre: [{ voce: 'Casa vacanze: messi dal tuo conto', valore: 1856.73, testo: '1.856,73 €', nota: 'netto da sempre' }],
  },
  variabili: [
    { categoria: 'Veicoli', sottocategoria: 'Carburante', importo: 100 },
    { categoria: 'Famiglia', sottocategoria: 'Animali', importo: 156.2 },
    { categoria: 'Famiglia', sottocategoria: 'Salute', importo: 20.5 },
    { categoria: 'Personale', sottocategoria: 'Altro', importo: 3 },
    { categoria: 'Famiglia', sottocategoria: 'Bar e ristoranti', importo: 70 },
    { categoria: 'Veicoli', sottocategoria: 'Multe', importo: 15 },
    { categoria: 'Famiglia', sottocategoria: 'Michele', importo: 58.8 },
  ],
  anno: [
    { ciclo: 'ott 2026', entrate: 3824.48, fisse: 1321.22, variabili: 667.42, accantonate: 0, straordinarie: 0, saldo: 1835.84, casaVacanze: 0 },
    { ciclo: 'nov 2026', entrate: 3559.37, fisse: 1318.26, variabili: 1878.77, accantonate: 0, straordinarie: 0, saldo: -558.49, casaVacanze: 920.83 },
    { ciclo: 'dic 2026', entrate: 3717.6, fisse: 1316.73, variabili: 739.4, accantonate: 1538.16, straordinarie: 0, saldo: -732.69, casaVacanze: 856 },
  ],
};

test('titoli e cicli leggibili', () => {
  assert.equal(titoloLeggibile('QUANTO POSSO SPENDERE'), 'Quanto posso spendere');
  assert.equal(titoloLeggibile('CASA VACANZE (da Angoletto)'), 'Casa vacanze (da Angoletto)');
  assert.equal(titoloLeggibile('LIQUIDITÀ'), 'Liquidità');
  assert.equal(cicloBreve('dicembre 2026'), 'dic 2026');
  assert.equal(cicloBreve(''), '');
});

test('situazione: prime 5 spese a barre, poi "Altre", in ordine di importo', () => {
  const d = datiSituazione(stato);
  assert.deepEqual(d.barre.prime.map((b) => b.nome), ['Animali', 'Carburante', 'Bar e ristoranti', 'Michele', 'Salute']);
  assert.equal(d.barre.prime[0].frazione, 1);
  assert.deepEqual(d.barre.altre.map((b) => b.nome), ['Multe', 'Altro']);
  assert.equal(d.barre.totale, '423,50 €');
});

test('situazione: confronto con il ciclo precedente, spese in su = peggio', () => {
  const c = datiSituazione(stato).confronto;
  assert.equal(c.prima, 'nov 2026');
  assert.equal(c.inCorso, true);
  const r = Object.fromEntries(c.righe.map((x) => [x.nome, x]));
  assert.equal(r.Entrate.differenza, '+159 €'); // euro interi: centesimi inutili nel confronto
  assert.ok(c.righe.every((x) => !/,\d\d/.test(x.ora + x.prima + x.differenza)));
  assert.equal(r.Entrate.tono, ''); // ciclo in corso: numeri parziali, nessun colore
  assert.equal(r['Spese straordinarie'].differenza, '=');
  // ciclo scelto in Dashboard (chiuso): i colori dicono meglio/peggio
  const s = Object.fromEntries(datiSituazione({ ...stato, cicloScelto: true }).confronto.righe.map((x) => [x.nome, x]));
  assert.equal(s.Entrate.tono, 'bene');
  assert.equal(s['Spese variabili'].differenza, '−1.140 €');
  assert.equal(s['Spese variabili'].tono, 'bene');
  assert.equal(s['Pagato dagli accantonamenti'].tono, 'male');
  assert.equal(s['Saldo del ciclo'].tono, 'male');
});

test('situazione: senza ciclo precedente niente confronto; rimborsi solo enti con importi', () => {
  assert.equal(datiSituazione({ ...stato, anno: stato.anno.slice(2) }).confronto, null);
  const d = datiSituazione(stato);
  assert.deepEqual(d.rimborsi.enti.map((e) => e.ente), ['Credem']);
  assert.equal(d.rimborsi.totale.richiesto, '120,50 €');
  assert.equal(d.rimborsi.totale.daVerificare, '—'); // zero: trattino
  assert.equal(datiSituazione(null), null);
});

test('situazione: sezioni nell\'ordine della Dashboard, totali in evidenza, testo quando manca il numero', () => {
  const d = datiSituazione(stato);
  assert.deepEqual(d.sezioni.map((s) => s.titolo), ['Quanto posso spendere', 'Fuori budget nel ciclo', 'Liquidità', 'Casa vacanze (da Angoletto)']);
  const q = d.sezioni[0].voci;
  assert.ok(q.find((v) => v.voce === 'Residuo del ciclo').totale);
  assert.ok(q.find((v) => v.voce === 'Residuo del ciclo').negativo);
  assert.ok(!q.find((v) => v.voce === 'Entrate del ciclo').totale);
  assert.equal(d.sezioni[3].voci[0].valore, 'collega Angoletto');
});

test('anno: barre del saldo in proporzione, ultimo ciclo scelto, tocco su un altro ciclo', () => {
  const d = datiAnno(stato);
  assert.equal(d.barre.length, 3);
  assert.equal(d.barre[0].frazione, 1);
  assert.equal(d.barre[2].verso, 'giu');
  assert.equal(d.dettaglio.ciclo, 'dic 2026');
  assert.equal(d.dettaglio.saldo, '-732,69 €');
  assert.ok(d.dettaglio.negativo);
  assert.equal(datiAnno(stato, 'ott 2026').dettaglio.ciclo, 'ott 2026');
  assert.equal(datiAnno(stato, 'mai esistito').dettaglio.ciclo, 'dic 2026');
  assert.equal(d.totali.righe.at(-1).valore, '544,66 €');
  assert.equal(d.totali.media, '638,67 €'); // solo ott e nov: dic è in corso
  assert.ok(d.totali.conInCorso);
  assert.deepEqual(datiAnno({ anno: [] }).barre, []);
});

// Verifica del piano: ogni numero della Dashboard compare in una delle due pagine.
test('ogni numero della Dashboard compare in Situazione o in Anno', () => {
  const testi = new Set();
  const raccogli = (x) => {
    if (typeof x === 'string') { testi.add(x); testi.add(x.replace(/^[+−-]/, '')); }
    else if (Array.isArray(x)) x.forEach(raccogli);
    else if (x && typeof x === 'object') Object.values(x).forEach(raccogli);
  };
  raccogli(datiSituazione(stato));
  for (const c of stato.anno) raccogli(datiAnno(stato, c.ciclo)); // ogni ciclo si apre col tocco
  const mancanti = [];
  const deve = (n) => { if (typeof n === 'number' && !testi.has(formatEuro(Math.abs(n))) && !testi.has(formatEuro(n))) mancanti.push(n); };
  stato.situazione.forEach((s) => s.voci.forEach((v) => { if (v.valore !== null && !testi.has(v.testo)) mancanti.push(v.voce); }));
  stato.rimborsi.enti.filter((e) => e.daChiedere || e.richiesto || e.daVerificare).forEach((e) => [e.daChiedere, e.richiesto, e.daVerificare].forEach(deve));
  [stato.rimborsi.totale.daChiedere, stato.rimborsi.totale.richiesto, stato.rimborsi.totale.daVerificare, stato.rimborsi.altre[0].valore].forEach(deve);
  stato.variabili.forEach((v) => deve(v.importo));
  stato.anno.forEach((c) => Object.entries(c).forEach(([k, v]) => { if (k !== 'ciclo') deve(v); }));
  assert.deepEqual(mancanti, []);
});
