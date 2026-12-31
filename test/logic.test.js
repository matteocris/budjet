import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTI,
  cicloDi,
  giorniAlFine,
  sottocategorieDi,
  dividiConMoglie,
  validaMovimento,
  formatEuro,
} from '../app/logic.js';

const d = (g, m, a) => new Date(a, m - 1, g);
const stessoGiorno = (x, y) =>
  x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();

// Estratto della scheda Categorie (Tipo, Categoria, Sottocategoria, Gruppo)
const CATEGORIE = [
  { tipo: 'Entrata', categoria: 'Entrate', sottocategoria: 'Stipendio', gruppo: 'Entrata' },
  { tipo: 'Uscita', categoria: 'Famiglia', sottocategoria: 'Spesa alimentare', gruppo: 'Variabile' },
  { tipo: 'Uscita', categoria: 'Famiglia', sottocategoria: 'Animali', gruppo: 'Variabile' },
  { tipo: 'Uscita', categoria: 'Famiglia', sottocategoria: 'Michele', gruppo: 'Variabile' },
  { tipo: 'Uscita', categoria: 'Personale', sottocategoria: 'Cura persona', gruppo: 'Variabile' },
  { tipo: 'Uscita', categoria: 'Rimborsabili', sottocategoria: 'Credem', gruppo: 'Credito' },
  { tipo: 'Giroconto', categoria: 'Giroconto', sottocategoria: 'Tra conti', gruppo: 'Neutro' },
  { tipo: 'Uscita', categoria: 'Conti famiglia', sottocategoria: 'Moglie', gruppo: 'Partita aperta' },
  { tipo: 'Entrata', categoria: 'Conti famiglia', sottocategoria: 'Moglie', gruppo: 'Partita aperta' },
];

const base = (extra = {}) => ({
  data: d(17, 12, 2026),
  tipo: 'Uscita',
  conto: 'Principale',
  contoDestinazione: '',
  categoria: 'Famiglia',
  sottocategoria: 'Animali',
  descrizione: 'Pappa',
  importo: 59,
  statoRimborso: '',
  note: '',
  ...extra,
});

// --- cicloDi ---------------------------------------------------------------

test('cicloDi 17/12/2026 = dicembre 2026, dal 26/11 al 25/12', () => {
  const c = cicloDi(d(17, 12, 2026));
  assert.equal(c.nome, 'dicembre 2026');
  assert.equal(c.breve, 'dic 2026');
  assert.ok(stessoGiorno(c.dal, d(26, 11, 2026)));
  assert.ok(stessoGiorno(c.al, d(25, 12, 2026)));
});

test('cicloDi 26/12/2026 = gennaio 2027', () => {
  const c = cicloDi(d(26, 12, 2026));
  assert.equal(c.nome, 'gennaio 2027');
  assert.ok(stessoGiorno(c.dal, d(26, 12, 2026)));
  assert.ok(stessoGiorno(c.al, d(25, 1, 2027)));
});

test('cicloDi 25/12/2026 resta dicembre; 25/01 resta gennaio', () => {
  assert.equal(cicloDi(d(25, 12, 2026)).nome, 'dicembre 2026');
  assert.equal(cicloDi(d(25, 1, 2027)).nome, 'gennaio 2027');
});

test('cicloDi accetta un orario qualsiasi nel giorno', () => {
  assert.equal(cicloDi(new Date(2026, 11, 25, 23, 59)).nome, 'dicembre 2026');
  assert.equal(cicloDi(new Date(2026, 11, 26, 0, 1)).nome, 'gennaio 2027');
});

test('cicloDi rifiuta una data non valida', () => {
  assert.throws(() => cicloDi(new Date('x')));
});

// --- giorniAlFine ----------------------------------------------------------

test('giorniAlFine 17/12/2026 = 8', () => {
  assert.equal(giorniAlFine(d(17, 12, 2026)), 8);
});

test('giorniAlFine: 25 = 0, 26 = 30 (fino al 25/01)', () => {
  assert.equal(giorniAlFine(d(25, 12, 2026)), 0);
  assert.equal(giorniAlFine(d(26, 12, 2026)), 30);
});

test('giorniAlFine non sbaglia col cambio ora legale (26/03 → 25/04)', () => {
  assert.equal(giorniAlFine(d(26, 3, 2027)), 30);
});

// --- sottocategorieDi ------------------------------------------------------

test('sottocategorieDi restituisce solo quelle della categoria, senza doppioni', () => {
  assert.deepEqual(sottocategorieDi('Famiglia', CATEGORIE), ['Spesa alimentare', 'Animali', 'Michele']);
  assert.deepEqual(sottocategorieDi('Conti famiglia', CATEGORIE), ['Moglie']);
});

test('sottocategorieDi di una categoria che non esiste = lista vuota', () => {
  assert.deepEqual(sottocategorieDi('Inesistente', CATEGORIE), []);
});

test('sottocategorieDi filtra anche per tipo, se indicato', () => {
  assert.deepEqual(sottocategorieDi('Entrate', CATEGORIE, 'Uscita'), []);
  assert.deepEqual(sottocategorieDi('Entrate', CATEGORIE, 'Entrata'), ['Stipendio']);
});

// --- validaMovimento -------------------------------------------------------

test('validaMovimento: movimento corretto = nessun errore', () => {
  assert.deepEqual(validaMovimento(base(), CATEGORIE), []);
});

test('validaMovimento: sottocategoria di un\'altra categoria = errore', () => {
  const errori = validaMovimento(base({ sottocategoria: 'Cura persona' }), CATEGORIE);
  assert.equal(errori.length, 1);
  assert.match(errori[0], /sottocategoria/i);
});

test('validaMovimento: categoria del tipo sbagliato = errore', () => {
  const errori = validaMovimento(base({ tipo: 'Entrata' }), CATEGORIE);
  assert.ok(errori.some((e) => /categoria/i.test(e)));
});

test('validaMovimento: importo zero, negativo, con più di due decimali o non numero', () => {
  for (const importo of [0, -5, 1.234, NaN, '12', 0.1 + 0.2, 2e9]) {
    assert.ok(validaMovimento(base({ importo }), CATEGORIE).some((e) => /importo/i.test(e)), String(importo));
  }
});

test('validaMovimento: data mancante o non valida', () => {
  assert.ok(validaMovimento(base({ data: null }), CATEGORIE).some((e) => /data/i.test(e)));
  assert.ok(validaMovimento(base({ data: new Date('x') }), CATEGORIE).some((e) => /data/i.test(e)));
});

test('validaMovimento: conto mancante o sconosciuto', () => {
  assert.ok(validaMovimento(base({ conto: '' }), CATEGORIE).some((e) => /conto/i.test(e)));
  assert.ok(validaMovimento(base({ conto: 'Visa' }), CATEGORIE).some((e) => /conto/i.test(e)));
});

test('validaMovimento: tipo sconosciuto', () => {
  assert.ok(validaMovimento(base({ tipo: 'Spesa' }), CATEGORIE).some((e) => /tipo/i.test(e)));
});

test('validaMovimento: giroconto valido e giroconti sbagliati', () => {
  const g = base({ tipo: 'Giroconto', categoria: 'Giroconto', sottocategoria: 'Tra conti', conto: 'Secondario', contoDestinazione: 'Contanti' });
  assert.deepEqual(validaMovimento(g, CATEGORIE), []);
  assert.ok(validaMovimento({ ...g, contoDestinazione: '' }, CATEGORIE).some((e) => /destinazione/i.test(e)));
  assert.ok(validaMovimento({ ...g, contoDestinazione: 'Secondario' }, CATEGORIE).some((e) => /destinazione/i.test(e)));
});

test('validaMovimento: conto di destinazione solo per i giroconti', () => {
  assert.ok(validaMovimento(base({ contoDestinazione: 'Contanti' }), CATEGORIE).some((e) => /destinazione/i.test(e)));
});

test('validaMovimento: stato rimborso solo per Rimborsabili, e tra quelli ammessi', () => {
  const r = base({ categoria: 'Rimborsabili', sottocategoria: 'Credem', statoRimborso: 'Da chiedere' });
  assert.deepEqual(validaMovimento(r, CATEGORIE), []);
  assert.ok(validaMovimento({ ...r, statoRimborso: '' }, CATEGORIE).some((e) => /rimborso/i.test(e)));
  assert.ok(validaMovimento({ ...r, statoRimborso: 'Boh' }, CATEGORIE).some((e) => /rimborso/i.test(e)));
  assert.ok(validaMovimento(base({ statoRimborso: 'Richiesto' }), CATEGORIE).some((e) => /rimborso/i.test(e)));
});

test('validaMovimento: elenco conti personalizzabile', () => {
  const opzioni = { conti: ['Principale', 'Amex'] };
  assert.deepEqual(validaMovimento(base({ conto: 'Amex' }), CATEGORIE, opzioni), []);
});

// --- dividiConMoglie -------------------------------------------------------

test('dividiConMoglie(59, io) riproduce M-0413 / M-0414', () => {
  const righe = dividiConMoglie(base({ importo: 59 }), 'io');
  assert.equal(righe.length, 2);
  const [mia, sua] = righe;
  assert.equal(mia.categoria, 'Famiglia');
  assert.equal(mia.sottocategoria, 'Animali');
  assert.equal(mia.importo, 29.5);
  assert.equal(mia.note, 'metà mia di 59,00 € (vedi {altro})');
  assert.equal(sua.categoria, 'Conti famiglia');
  assert.equal(sua.sottocategoria, 'Moglie');
  assert.equal(sua.tipo, 'Uscita');
  assert.equal(sua.conto, 'Principale');
  assert.equal(sua.descrizione, 'Pappa');
  assert.equal(sua.importo, 29.5);
  assert.equal(sua.note, 'metà sua di 59,00 € (vedi {altro})');
});

test('dividiConMoglie(117.59, io): il centesimo dispari va a me (M-0411 58,80 / M-0412 58,79)', () => {
  const [mia, sua] = dividiConMoglie(base({ importo: 117.59, sottocategoria: 'Michele' }), 'io');
  assert.equal(mia.importo, 58.8);
  assert.equal(sua.importo, 58.79);
  assert.equal(mia.note, 'metà mia di 117,59 € (vedi {altro})');
});

test('dividiConMoglie(30, io): 15 + 15', () => {
  const righe = dividiConMoglie(base({ importo: 30 }), 'io');
  assert.deepEqual(righe.map((r) => r.importo), [15, 15]);
});

test('dividiConMoglie: le note dell\'utente seguono quelle automatiche', () => {
  const [mia, sua] = dividiConMoglie(base({ importo: 10.5, note: '13/11: parcheggio 10,50' }), 'io');
  assert.equal(mia.note, 'metà mia di 10,50 € (vedi {altro}). 13/11: parcheggio 10,50');
  assert.equal(sua.note, 'metà sua di 10,50 € (vedi {altro}). 13/11: parcheggio 10,50');
});

test('dividiConMoglie(30,01, lei): due righe su Contanti, uscita mia e entrata Moglie di pari importo', () => {
  const [mia, sua] = dividiConMoglie(base({ importo: 30.01, conto: 'Principale', note: 'cena' }), 'lei');
  assert.equal(mia.tipo, 'Uscita');
  assert.equal(mia.conto, 'Contanti');
  assert.equal(mia.categoria, 'Famiglia');
  assert.equal(mia.importo, 15.01);
  assert.equal(mia.note, 'pagata da mia moglie, metà mia di 30,01 € (vedi {altro}). cena');
  assert.equal(sua.tipo, 'Entrata');
  assert.equal(sua.conto, 'Contanti');
  assert.deepEqual([sua.categoria, sua.sottocategoria, sua.importo], ['Conti famiglia', 'Moglie', 15.01]);
  assert.equal(sua.note, 'pagata da lei: la mia metà di 30,01 €, non passata dal portafoglio (vedi {altro}). cena');
});

test('dividiConMoglie non modifica il movimento di partenza', () => {
  const m = base({ importo: 30 });
  dividiConMoglie(m, 'io');
  assert.equal(m.importo, 30);
  assert.equal(m.note, '');
});

test('dividiConMoglie rifiuta chi ha pagato sconosciuto, entrate e giroconti', () => {
  assert.throws(() => dividiConMoglie(base(), 'suocera'));
  assert.throws(() => dividiConMoglie(base({ tipo: 'Entrata' }), 'io'));
  assert.throws(() => dividiConMoglie(base({ tipo: 'Giroconto' }), 'io'));
});

test('dividiConMoglie rifiuta una spesa già in Conti famiglia', () => {
  assert.throws(() => dividiConMoglie(base({ categoria: 'Conti famiglia', sottocategoria: 'Moglie' }), 'io'));
});

test('dividiConMoglie rifiuta importi non validi o non divisibili', () => {
  for (const importo of [1.005, NaN, -4, 0, 0.01]) {
    assert.throws(() => dividiConMoglie(base({ importo }), 'io'), String(importo));
  }
});

test('dividiConMoglie: le due righe non condividono la stessa data', () => {
  const m = base({ importo: 30 });
  const [a, b] = dividiConMoglie(m, 'io');
  assert.notEqual(a.data, b.data);
  assert.notEqual(a.data, m.data);
  assert.ok(stessoGiorno(a.data, m.data) && stessoGiorno(b.data, m.data));
});

// --- formatEuro ------------------------------------------------------------

test('formatEuro scrive gli importi come nel foglio', () => {
  assert.equal(formatEuro(59), '59,00 €');
  assert.equal(formatEuro(117.59), '117,59 €');
  assert.equal(formatEuro(1538.16), '1.538,16 €');
  assert.equal(formatEuro(-643.16), '-643,16 €');
  assert.equal(formatEuro(-0.001), '0,00 €');
});

// --- carte di credito -------------------------------------------------------

test('conti: ordine con le carte in fondo', () => {
  assert.deepEqual(CONTI, ['Principale', 'Secondario', 'Contanti', 'Amex', 'Ego C', 'Ego B']);
});

test('carte: spesa, addebito con giroconto e conto sconosciuto', () => {
  for (const carta of ['Amex', 'Ego C', 'Ego B']) {
    assert.deepEqual(validaMovimento(base({ conto: carta }), CATEGORIE), []);
    const addebito = base({ tipo: 'Giroconto', categoria: 'Giroconto', sottocategoria: 'Tra conti', conto: 'Principale', contoDestinazione: carta });
    assert.deepEqual(validaMovimento(addebito, CATEGORIE), []);
  }
  assert.deepEqual(validaMovimento(base({ conto: 'Visa' }), CATEGORIE), ['Conto sconosciuto: Visa']);
});

test('dividiConMoglie con una carta: le due metà restano sulla carta', () => {
  const righe = dividiConMoglie(base({ importo: 30.01, conto: 'Amex' }), 'io');
  assert.deepEqual(righe.map((r) => [r.tipo, r.conto, r.importo]), [['Uscita', 'Amex', 15.01], ['Uscita', 'Amex', 15]]);
  for (const r of righe) assert.deepEqual(validaMovimento({ ...r, note: '' }, CATEGORIE), []);
});
