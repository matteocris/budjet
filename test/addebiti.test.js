import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FintoFoglio, FintoSS, caricaApi } from './finto-foglio.js';

const TOKEN = 'token-di-prova-lungo-almeno-32-caratteri';
const d = (s) => { const [a, m, g] = s.split('-').map(Number); return new Date(a, m - 1, g); };
const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;

// movimenti: [data, tipo, conto, importo, destinazione?]
function ambiente(elenco = [], opzioni = {}) {
  const cat = { Uscita: ['Famiglia', 'Casa'], Entrata: ['Entrate', 'Vendite'], Giroconto: ['Giroconto', 'Tra conti'] };
  const mov = new FintoFoglio('Movimenti', [
    ['ID', 'Data', 'Ciclo', 'Tipo', 'Conto', 'Conto destinazione', 'Categoria', 'Sottocategoria', 'Descrizione', 'Importo', 'Stato rimborso', 'Note', 'Gruppo', 'Netto'],
    ...elenco.map(([data, tipo, conto, importo, dest = ''], i) =>
      [`M-${String(i + 1).padStart(4, '0')}`, d(data), '', tipo, conto, dest, ...cat[tipo], '', importo, '', '']),
  ], { maxRighe: 100, formule: [3, 13, 14] });
  const categorie = new FintoFoglio('Categorie', [
    ['Chiave', 'Tipo', 'Categoria', 'Sottocategoria', 'Gruppo'],
    ...Object.entries(cat).map(([t, [c, s]]) => [`${c}|${s}`, t, c, s, 'Variabile']),
    ...(opzioni.senzaAbbonamenti ? [] : [['Personale|Abbonamenti', 'Uscita', 'Personale', 'Abbonamenti', 'Fissa']]),
  ]);
  const ss = new FintoSS([mov, categorie]);
  const api = caricaApi({ ss, proprieta: { TOKEN }, ...opzioni });
  const righe = () => mov.dati.slice(1).filter((r) => r[0]);
  let n = 0;
  return {
    api, righe, mov,
    bolli: () => righe().filter((r) => /bollo/i.test(`${r[8]} ${r[11]}`)).reverse()
      .map((r) => [iso(r[1]), r[3], r[4], r[6], r[7], r[8], r[9], r[11]]),
    gira: (oggi) => api.esegui('registraAddebiti_', ss, d(oggi)),
    avvisi: (oggi) => [...api.esegui('avvisiCarte_', righe(), d(oggi))],
    addebiti: () => righe().filter((r) => r[3] === 'Giroconto' && /^Addebito /.test(r[11])).reverse()
      .map((r) => [iso(r[1]), r[4], r[5], r[9], r[11].split(' · ')[0]]),
    invia: (azione, dati) => {
      const r = api.post({ token: TOKEN, azione, idCliente: `cliente-prova-${n++}`, ...dati });
      assert.equal(r.ok, true, r.errore);
      return r;
    },
  };
}
const spesa = (data, conto, importo, extra = {}) => ({ data, tipo: 'Uscita', conto, categoria: 'Famiglia', sottocategoria: 'Casa', importo, ...extra });

test('Amex: la spesa del 14 va nell\'estratto del mese, quelle del 15 e del 20 nel successivo', () => {
  const a = ambiente([['2027-01-14', 'Uscita', 'Amex', 10], ['2027-01-15', 'Uscita', 'Amex', 20], ['2027-01-20', 'Uscita', 'Amex', 40]]);
  a.gira('2027-01-26');
  assert.deepEqual(a.addebiti(), []);
  a.gira('2027-01-27');
  assert.deepEqual(a.addebiti(), [['2027-01-27', 'Principale', 'Amex', 10, 'Addebito Amex 2027-01']]);
  a.gira('2027-02-27');
  assert.deepEqual(a.addebiti()[1], ['2027-02-27', 'Principale', 'Amex', 60, 'Addebito Amex 2027-02']);
});

test('contano solo i movimenti dal 01/01/2027', () => {
  const a = ambiente([['2026-12-15', 'Uscita', 'Amex', 100], ['2026-12-31', 'Uscita', 'Amex', 100], ['2026-12-31', 'Uscita', 'Ego C', 100],
    ['2026-12-31', 'Uscita', 'Ego B', 100], ['2027-01-01', 'Uscita', 'Amex', 7]]);
  a.gira('2027-01-31');
  assert.deepEqual(a.addebiti(), [['2027-01-27', 'Principale', 'Amex', 7, 'Addebito Amex 2027-01']]);
});

test('cambio d\'anno: dicembre 2027 si addebita a gennaio 2028', () => {
  const a = ambiente([['2027-12-14', 'Uscita', 'Amex', 1], ['2027-12-15', 'Uscita', 'Amex', 2], ['2028-01-14', 'Uscita', 'Amex', 4],
    ['2027-12-01', 'Uscita', 'Ego C', 8], ['2027-12-31', 'Uscita', 'Ego C', 16], ['2027-12-31', 'Uscita', 'Ego B', 32], ['2028-01-01', 'Uscita', 'Ego C', 64]]);
  a.gira('2028-01-31');
  assert.deepEqual(a.addebiti(), [
    ['2027-12-27', 'Principale', 'Amex', 1, 'Addebito Amex 2027-12'],
    ['2028-01-10', 'Principale', 'Ego C', 24, 'Addebito Ego C 2028-01'],
    ['2028-01-27', 'Principale', 'Amex', 6, 'Addebito Amex 2028-01'],
    ['2028-01-31', 'Principale', 'Ego B', 32, 'Addebito Ego B 2028-01'],
  ]);
});

test('febbraio: Ego B il 28 (29 negli anni bisestili), spese di febbraio intere a marzo', () => {
  const a = ambiente([['2027-01-31', 'Uscita', 'Ego B', 5], ['2027-02-28', 'Uscita', 'Ego C', 9]]);
  a.gira('2027-02-27');
  assert.deepEqual(a.addebiti(), []);
  a.gira('2027-02-28');
  a.gira('2027-03-10');
  assert.deepEqual(a.addebiti(), [['2027-02-28', 'Principale', 'Ego B', 5, 'Addebito Ego B 2027-02'],
    ['2027-03-10', 'Principale', 'Ego C', 9, 'Addebito Ego C 2027-03']]);
  const b = ambiente([['2028-01-10', 'Uscita', 'Ego B', 5], ['2028-02-29', 'Uscita', 'Ego C', 3]]);
  b.gira('2028-03-10');
  assert.deepEqual(b.addebiti().map((x) => [x[0], x[3]]), [['2028-02-29', 5], ['2028-03-10', 3]]);
});

test('doppia esecuzione: un solo giroconto; anche se si perde la memoria dello script', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]]);
  a.gira('2027-01-27'); a.gira('2027-01-27'); a.gira('2027-01-28');
  assert.equal(a.addebiti().length, 1);
  for (const k of Object.keys(a.api.props)) if (k.startsWith('addebito:')) delete a.api.props[k];
  a.gira('2027-01-29');
  assert.equal(a.addebiti().length, 1);
});

test('giorni saltati: recupera tutti gli estratti con la data giusta', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10], ['2027-01-20', 'Uscita', 'Amex', 20], ['2027-01-08', 'Uscita', 'Ego C', 30]]);
  assert.equal(a.avvisi('2027-01-28').length, 1);
  assert.match(a.avvisi('2027-01-28')[0], /non è ancora stato registrato/);
  a.gira('2027-03-02');
  assert.deepEqual(a.addebiti().map((x) => [x[0], x[2], x[3]]), [['2027-01-27', 'Amex', 10], ['2027-02-10', 'Ego C', 30], ['2027-02-27', 'Amex', 20]]);
  assert.equal(new Set(a.righe().map((r) => r[0])).size, a.righe().length);
  assert.deepEqual(a.avvisi('2027-03-02'), []);
});

test('storno: si sottrae; giroconti e altri conti non contano', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 50.1], ['2027-01-06', 'Uscita', 'Amex', 0.2], ['2027-01-07', 'Entrata', 'Amex', 20.05],
    ['2027-01-08', 'Giroconto', 'Principale', 500, 'Amex'], ['2027-01-08', 'Uscita', 'Principale', 99]]);
  a.gira('2027-01-27');
  assert.equal(a.addebiti()[0][3], 30.25);
});

test('zero: niente giroconto né avviso; negativo: niente giroconto, avviso', () => {
  const zero = ambiente([['2027-01-05', 'Uscita', 'Amex', 20], ['2027-01-07', 'Entrata', 'Amex', 20]]);
  zero.gira('2027-01-27');
  assert.deepEqual([zero.addebiti(), zero.avvisi('2027-01-27')], [[], []]);
  const neg = ambiente([['2027-01-07', 'Entrata', 'Amex', 20]]);
  neg.gira('2027-01-27');
  assert.deepEqual(neg.addebiti(), []);
  assert.match(neg.avvisi('2027-01-27')[0], /Amex.*storni.*20,00 €/);
});

test('importo corretto a mano: non si sovrascrive, non si duplica, nessun avviso', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]]);
  a.gira('2027-01-27');
  const g = a.righe().find((r) => r[3] === 'Giroconto');
  a.invia('modifica', { id: g[0], movimento: { data: '2027-01-27', tipo: 'Giroconto', conto: 'Principale', contoDestinazione: 'Amex',
    categoria: 'Giroconto', sottocategoria: 'Tra conti', descrizione: g[8], importo: 12, note: g[11] } });
  a.gira('2027-01-28');
  assert.deepEqual(a.addebiti().map((x) => x[3]), [12]);
  assert.deepEqual(a.avvisi('2027-01-28'), []);
});

test('spese cambiate dopo l\'addebito: giroconto intatto e avviso, finché non torna', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]]);
  a.gira('2027-01-27');
  a.invia('aggiungi', { movimento: spesa('2027-01-10', 'Amex', 5) });
  a.gira('2027-01-28');
  assert.deepEqual(a.addebiti().map((x) => x[3]), [10]);
  assert.match(a.avvisi('2027-01-28')[0], /Amex.*10,00 €.*15,00 €/);
  a.invia('modifica', { id: 'M-0001', movimento: spesa('2027-01-05', 'Amex', 5) });
  assert.deepEqual(a.avvisi('2027-01-28'), []);
  // spesa aggiunta a un estratto chiuso a zero: segnalata, non addebitata da sola
  a.invia('aggiungi', { movimento: spesa('2026-12-31', 'Ego C', 5) });
  a.gira('2027-02-10');
  a.invia('aggiungi', { movimento: spesa('2027-01-10', 'Ego C', 8) });
  a.gira('2027-02-11');
  assert.equal(a.addebiti().length, 1);
  assert.match(a.avvisi('2027-02-11')[0], /Ego C.*8,00 €/);
});

test('giroconto eliminato a mano: non si ricrea', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]]);
  a.gira('2027-01-27');
  a.invia('elimina', { id: a.righe().find((r) => r[3] === 'Giroconto')[0] });
  a.gira('2027-01-28');
  assert.deepEqual(a.addebiti(), []);
  assert.deepEqual(a.avvisi('2027-01-28'), []);
  a.invia('aggiungi', { movimento: spesa('2027-01-10', 'Amex', 5) });
  assert.match(a.avvisi('2027-01-28')[0], /M-0002 non c'è più/);
});

test('giro interrotto dopo la scrittura: nessun doppione e la spesa aggiunta nel frattempo è segnalata', () => {
  let guasto = true;
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]], { guastoProprieta: (k) => guasto && k === 'addebito:Amex:2027-01' });
  assert.throws(() => a.gira('2027-01-27'));
  assert.equal(a.addebiti().length, 1);
  guasto = false;
  a.invia('aggiungi', { movimento: spesa('2027-01-10', 'Amex', 5) });
  a.gira('2027-01-28');
  assert.deepEqual(a.addebiti().map((x) => x[3]), [10]);
  assert.match(a.avvisi('2027-01-28')[0], /10,00 €.*15,00 €/);
});

test('giroconto registrato a mano con il codice: non si duplica e nessun avviso se l\'importo è diverso', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]]);
  a.invia('aggiungi', { movimento: { data: '2027-01-27', tipo: 'Giroconto', conto: 'Principale', contoDestinazione: 'Amex',
    categoria: 'Giroconto', sottocategoria: 'Tra conti', importo: 11, note: 'Addebito Amex 2027-01' } });
  a.gira('2027-01-27');
  assert.deepEqual(a.addebiti().map((x) => x[3]), [11]);
  assert.deepEqual(a.avvisi('2027-01-28'), []);
});

test('foglio occupato: errore, nessuna scrittura (si recupera al giro dopo)', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]], { lockLibero: false });
  assert.throws(() => a.gira('2027-01-27'), /occupato/);
  assert.deepEqual(a.addebiti(), []);
});

const giro = (data, dest, importo, extra = {}) => ({ data, tipo: 'Giroconto', conto: 'Principale', contoDestinazione: dest,
  categoria: 'Giroconto', sottocategoria: 'Tra conti', importo, ...extra });

test('giroconto a mano dall\'app: codice e descrizione automatici, nessun doppione', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10], ['2027-01-05', 'Uscita', 'Ego B', 20]]);
  const x = a.invia('aggiungi', { movimento: giro('2027-01-25', 'Amex', 11, { note: 'da estratto' }) });
  const y = a.invia('aggiungi', { movimento: giro('2027-03-02', 'Ego B', 20) }); // in ritardo: vale per febbraio
  const riga = (id) => a.righe().find((r) => r[0] === id);
  assert.deepEqual(riga(x.id).slice(8, 12), ['Addebito Amex', 11, '', 'Addebito Amex 2027-01 · da estratto']);
  assert.equal(riga(y.id)[11], 'Addebito Ego B 2027-02');
  a.gira('2027-02-28');
  assert.equal(a.addebiti().length, 2);
  // il codice resta anche se in modifica lo si cancella
  a.invia('modifica', { id: x.id, movimento: giro('2027-01-25', 'Amex', 12) });
  assert.equal(riga(x.id)[11], 'Addebito Amex 2027-01');
});

test('giroconto a mano: a cavallo d\'anno, lontano dall\'addebito, estratto già addebitato', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]]);
  const riga = (id) => a.righe().find((r) => r[0] === id);
  assert.equal(riga(a.invia('aggiungi', { movimento: giro('2028-01-02', 'Ego B', 5) }).id)[11], 'Addebito Ego B 2027-12');
  assert.equal(riga(a.invia('aggiungi', { movimento: giro('2027-01-15', 'Amex', 5) }).id)[11], '');
  assert.equal(riga(a.invia('aggiungi', { movimento: giro('2027-01-27', 'Secondario', 5) }).id)[11], '');
  a.gira('2027-01-27');
  const doppio = a.invia('aggiungi', { movimento: giro('2027-01-28', 'Amex', 10) });
  assert.match(doppio.avvisi[0], /Addebito Amex 2027-01 è già registrato \(M-\d+\)/);
  assert.equal(riga(doppio.id)[11], '');
});

test('giroconto scritto a mano nel foglio, senza codice: riconosciuto, non si duplica', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10], ['2027-01-26', 'Giroconto', 'Principale', 10, 'Amex']]);
  a.gira('2027-01-27');
  assert.equal(a.righe().filter((r) => r[3] === 'Giroconto').length, 1);
  a.invia('aggiungi', { movimento: spesa('2027-01-10', 'Amex', 5) });
  assert.match(a.avvisi('2027-01-28')[0], /M-0002 resta di 10,00 €/);
});

test('giroconto a mano: l\'app dice a quale estratto vale; con "extra" resta un pagamento in più', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]]);
  const riga = (id) => a.righe().find((r) => r[0] === id);
  const x = a.invia('aggiungi', { movimento: giro('2027-01-22', 'Amex', 3) });
  assert.match(x.avvisi[0], /vale come Addebito Amex 2027-01/);
  // corretto in "extra": perde il codice e l'addebito automatico parte
  a.invia('modifica', { id: x.id, movimento: giro('2027-01-22', 'Amex', 3, { note: 'Addebito Amex 2027-01 · Extra' }) });
  assert.equal(riga(x.id)[11], 'Extra');
  a.gira('2027-01-27');
  assert.deepEqual(a.addebiti().map((g) => g[3]), [10]);
});

test('modifica: giroconto spostato su una carta o su un\'altra carta prende il codice giusto', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 10]]);
  const riga = (id) => a.righe().find((r) => r[0] === id);
  const x = a.invia('aggiungi', { movimento: giro('2027-01-27', 'Secondario', 10) });
  assert.match(a.invia('modifica', { id: x.id, movimento: giro('2027-01-27', 'Amex', 10) }).avvisi[0], /vale come Addebito Amex 2027-01/);
  assert.equal(riga(x.id)[11], 'Addebito Amex 2027-01');
  a.invia('modifica', { id: x.id, movimento: giro('2027-01-28', 'Ego B', 10, { note: 'Addebito Amex 2027-01' }) });
  assert.equal(riga(x.id)[11], 'Addebito Ego B 2027-01');
});

/* ---------- Imposta di bollo ---------- */

const BOLLO_GEN = ['2027-01-14', 'Uscita', 'Amex', 'Personale', 'Abbonamenti', 'Imposta di bollo Amex', 2, 'Bollo Amex 2027-01'];
const rigaBollo = (a) => a.righe().find((r) => /bollo/i.test(`${r[8]} ${r[11]}`));
const bolloAMano = (extra = {}) => ({ data: '2027-01-12', tipo: 'Uscita', conto: 'Amex', categoria: 'Personale',
  sottocategoria: 'Abbonamenti', descrizione: 'bollo estratto conto', importo: 2, ...extra });

test('bollo Amex: 77,46 e 77,47 no, 77,48 sì, e il giroconto lo comprende', () => {
  for (const [spese, bolli, addebito] of [[77.46, [], 77.46], [77.47, [], 77.47], [77.48, [BOLLO_GEN], 79.48]]) {
    const a = ambiente([['2027-01-05', 'Uscita', 'Amex', spese]]);
    a.gira('2027-01-27');
    assert.deepEqual(a.bolli(), bolli, String(spese));
    assert.deepEqual(a.addebiti().map((x) => x[3]), [addebito]);
    assert.deepEqual(a.avvisi('2027-01-28'), []);
    assert.equal(new Set(a.righe().map((r) => r[0])).size, a.righe().length);
  }
});

test('bollo: uno storno che riporta sotto soglia lo evita', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100], ['2027-01-07', 'Entrata', 'Amex', 22.53]]);
  a.gira('2027-01-27');
  assert.deepEqual([a.bolli(), a.addebiti()[0][3]], [[], 77.47]);
});

test('bollo: spento per Ego C ed Ego B', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Ego C', 500], ['2027-01-05', 'Uscita', 'Ego B', 500]]);
  a.gira('2027-02-28');
  assert.deepEqual([a.bolli(), a.addebiti().map((x) => x[3])], [[], [500, 500]]);
});

test('bollo: doppia esecuzione e memoria dello script persa, sempre uno solo', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]]);
  a.gira('2027-01-27'); a.gira('2027-01-27');
  for (const k of Object.keys(a.api.props)) if (/^(addebito|bollo):/.test(k)) delete a.api.props[k];
  a.gira('2027-01-28');
  assert.deepEqual([a.bolli(), a.addebiti().map((x) => x[3])], [[BOLLO_GEN], [102]]);
  assert.deepEqual(a.avvisi('2027-01-28'), []);
});

test('bollo: giorni saltati, uno per estratto con la data e il mese giusti', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100], ['2027-01-20', 'Uscita', 'Amex', 76]]);
  a.invia('aggiungi', { movimento: spesa('2027-02-14', 'Amex', 50) });
  a.gira('2027-03-02');
  assert.deepEqual(a.bolli().map((b) => [b[0], b[7]]), [['2027-01-14', 'Bollo Amex 2027-01'], ['2027-02-14', 'Bollo Amex 2027-02']]);
  assert.deepEqual(a.addebiti().map((x) => x[3]), [102, 128]);
});

test('bollo: giro interrotto subito dopo averlo scritto, nessun doppione', () => {
  let guasto = true;
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]], { guastoProprieta: (k) => guasto && k === 'bollo:Amex:2027-01' });
  assert.throws(() => a.gira('2027-01-27'));
  assert.deepEqual([a.bolli(), a.addebiti()], [[BOLLO_GEN], []]);
  guasto = false;
  a.gira('2027-01-28');
  assert.deepEqual([a.bolli(), a.addebiti().map((x) => x[3])], [[BOLLO_GEN], [102]]);
});

test('bollo: giro interrotto prima del giroconto; se nel frattempo lo elimino non torna', () => {
  for (const elimino of [false, true]) {
    const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]]);
    const scrivi = a.mov.scrivi;
    a.mov.scrivi = function (r, c, x, ...altro) {
      if (x === 'Giroconto') throw new Error('foglio giù (finto)');
      return scrivi.call(this, r, c, x, ...altro);
    };
    assert.throws(() => a.gira('2027-01-27'), /foglio giù/);
    assert.deepEqual([a.bolli(), a.addebiti()], [[BOLLO_GEN], []]);
    a.mov.scrivi = scrivi;
    if (elimino) a.invia('elimina', { id: rigaBollo(a)[0] });
    a.gira('2027-01-28');
    assert.deepEqual([a.bolli().length, a.addebiti().map((x) => x[3])], elimino ? [0, [100]] : [1, [102]]);
    assert.deepEqual(a.avvisi('2027-01-28'), []);
  }
});

test('bollo: giro interrotto dopo il giroconto, l\'estratto non si rielabora', () => {
  let guasto = true;
  const opzioni = { guastoProprieta: (k) => guasto && k === 'addebito:Amex:2027-01' };
  // era sotto soglia: la spesa aggiunta dopo si segnala, non aggiunge il bollo
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 70]], opzioni);
  assert.throws(() => a.gira('2027-01-27'));
  guasto = false;
  a.invia('aggiungi', { movimento: spesa('2027-01-10', 'Amex', 20) });
  a.gira('2027-01-28');
  assert.deepEqual([a.bolli(), a.addebiti().map((x) => x[3])], [[], [70]]);
  assert.match(a.avvisi('2027-01-28')[0], /70,00 €.*90,00 €/);
  // era sopra soglia: bollo eliminato prima del recupero, nessun falso avviso
  guasto = true;
  const b = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]], opzioni);
  assert.throws(() => b.gira('2027-01-27'));
  guasto = false;
  b.invia('elimina', { id: rigaBollo(b)[0] });
  b.gira('2027-01-28');
  assert.deepEqual([b.bolli(), b.addebiti().map((x) => x[3]), b.avvisi('2027-01-28')], [[], [102], []]);
});

test('bollo già inserito a mano nel periodo: non se ne aggiunge un altro e non conta per la soglia', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]]);
  a.invia('aggiungi', { movimento: bolloAMano() });
  a.gira('2027-01-27');
  assert.deepEqual([a.bolli().length, a.addebiti().map((x) => x[3])], [1, [102]]);
  const b = ambiente([['2027-01-05', 'Uscita', 'Amex', 77]]);
  b.invia('aggiungi', { movimento: bolloAMano({ descrizione: '', note: 'Bollo Amex' }) });
  b.gira('2027-01-27');
  assert.deepEqual([b.bolli().length, b.addebiti().map((x) => x[3])], [1, [79]]);
  // soglia: il bollo di un altro estratto finito in questo periodo (76 + 2) non la fa superare
  const c = ambiente([['2027-01-05', 'Uscita', 'Amex', 76]]);
  c.invia('aggiungi', { movimento: bolloAMano({ note: 'Bollo Amex 2026-12' }) });
  c.gira('2027-01-27');
  assert.deepEqual([c.bolli().length, c.addebiti().map((x) => x[3])], [1, [78]]);
  for (const descrizione of ['Bollo', 'Imposta di bollo', 'Bollo carta']) {
    const d = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]]);
    d.invia('aggiungi', { movimento: bolloAMano({ descrizione }) });
    d.gira('2027-01-27');
    assert.equal(d.bolli().length, 1, descrizione);
  }
});

test('bollo: bollo auto, marca da bollo, francobolli, altri conti e altri periodi non sono il bollo Amex', () => {
  for (const m of [{ descrizione: 'Bollo auto', importo: 150 }, { descrizione: 'Marca da bollo' }, { descrizione: 'Francobollo' },
    { descrizione: 'Bollo fattura dentista' }, { descrizione: 'Imposta di bollo su fattura' }, { descrizione: 'Marca bollo' },
    { descrizione: 'Visita: bollo' }, { descrizione: 'Imposta di bollo c/c' },
    { conto: 'Ego C' }, { data: '2027-01-15' }, { data: '2027-01-15', note: 'Bollo Amex 2027-02' }]) {
    const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]]);
    a.invia('aggiungi', { movimento: bolloAMano(m) });
    a.gira('2027-01-27');
    assert.equal(a.bolli().filter((b) => b[7] === 'Bollo Amex 2027-01').length, 1, JSON.stringify(m));
  }
});

test('bollo eliminato o corretto dopo l\'elaborazione: resta com\'è, nessun avviso', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]]);
  a.gira('2027-01-27');
  const id = rigaBollo(a)[0];
  a.invia('modifica', { id, movimento: bolloAMano({ descrizione: 'Tassa', importo: 3, note: '' }) }); // non si riconosce più dal testo
  a.gira('2027-01-28');
  assert.deepEqual([a.righe().length, a.righe().find((r) => r[0] === id)[9], a.avvisi('2027-01-28')], [3, 3, []]);
  a.invia('elimina', { id });
  a.gira('2027-01-29');
  assert.deepEqual([a.bolli(), a.addebiti().map((x) => x[3]), a.avvisi('2027-01-29')], [[], [102], []]);
  // un cambiamento vero delle spese si segnala ancora
  a.invia('aggiungi', { movimento: spesa('2027-01-10', 'Amex', 5) });
  assert.match(a.avvisi('2027-01-29')[0], /cambiate da 100,00 € a 105,00 €/);
});

test('bollo con giroconto registrato a mano: si aggiunge, il giroconto non cambia, avviso se non lo comprende', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]]);
  const g = a.invia('aggiungi', { movimento: giro('2027-01-26', 'Amex', 100) });
  a.gira('2027-01-27');
  assert.deepEqual([a.bolli(), a.addebiti().map((x) => x[3])], [[BOLLO_GEN], [100]]);
  const avvisi = a.avvisi('2027-01-28');
  assert.equal(avvisi.length, 1);
  assert.match(avvisi[0], new RegExp(`${g.id} di 100,00 € non comprende l'imposta di bollo.*102,00 €`));
  a.invia('modifica', { id: g.id, movimento: giro('2027-01-26', 'Amex', 102) });
  assert.deepEqual(a.avvisi('2027-01-28'), []);
  a.invia('modifica', { id: g.id, movimento: giro('2027-01-26', 'Amex', 100) });
  a.invia('elimina', { id: rigaBollo(a)[0] });
  assert.deepEqual(a.avvisi('2027-01-28'), []);

  const b = ambiente([['2027-01-05', 'Uscita', 'Amex', 100]]);
  b.invia('aggiungi', { movimento: giro('2027-01-26', 'Amex', 102) });
  b.gira('2027-01-27');
  assert.deepEqual([b.bolli(), b.avvisi('2027-01-28')], [[BOLLO_GEN], []]);
});

test('bollo: se la categoria non esiste più, errore e Amex rimandata; le altre carte vanno avanti', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 100], ['2027-01-05', 'Uscita', 'Ego B', 20], ['2027-01-05', 'Uscita', 'Ego C', 30]], { senzaAbbonamenti: true });
  assert.throws(() => a.gira('2027-02-28'), /Personale \/ Abbonamenti/);
  assert.deepEqual([a.bolli(), a.addebiti().map((x) => [x[2], x[3]])], [[], [['Ego C', 30], ['Ego B', 20]]]);
  assert.match(a.avvisi('2027-02-28')[0], /Amex.*non è ancora stato registrato/);
});

test('bollo inserito a mano dopo l\'elaborazione: avviso che il giroconto non lo comprende, non "spese cambiate"', () => {
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 70]]);
  a.gira('2027-01-27');
  a.invia('aggiungi', { movimento: bolloAMano() });
  a.gira('2027-01-28');
  const avvisi = a.avvisi('2027-01-28');
  assert.equal(avvisi.length, 1);
  assert.match(avvisi[0], /di 70,00 € non comprende l'imposta di bollo.*72,00 €.*correggi/i);
});

test('bollo inserito a mano dopo un giro interrotto: le spese non risultano cambiate', () => {
  let guasto = true;
  const a = ambiente([['2027-01-05', 'Uscita', 'Amex', 70]], { guastoProprieta: (k) => guasto && k === 'addebito:Amex:2027-01' });
  assert.throws(() => a.gira('2027-01-27'));
  guasto = false;
  a.invia('aggiungi', { movimento: bolloAMano() });
  a.gira('2027-01-28');
  const avvisi = a.avvisi('2027-01-28');
  assert.equal(avvisi.length, 1);
  assert.match(avvisi[0], /non comprende l'imposta di bollo/);
});
