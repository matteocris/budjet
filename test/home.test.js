import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datiHome, rigaMovimento, dataRelativa, leggiCodiceCollegamento, testoStato, importoBreve } from '../app/home.js';

const OGGI = new Date(2026, 11, 20, 10, 0);
const codice = (o) => 'budjet1:' + Buffer.from(JSON.stringify(o)).toString('base64url');
const URL_OK = 'https://script.google.com/macros/s/AKfycbAbc_123-x/exec';
const TOKEN = 'x'.repeat(44);

function stato(extra = {}) {
  return {
    ciclo: 'dicembre 2026', residuo: 508.07, giorni: 6, alGiorno: 84.68, cicloScelto: false,
    situazione: [{ titolo: 'QUANTO POSSO SPENDERE', voci: [{ voce: 'Disponibile per le spese variabili', valore: 1937.88 }] }],
    famiglia: [{ nome: 'Suocera', saldo: 514.74, voce: 'Suocera: ti deve ancora' }, { nome: 'Moglie', saldo: -12 }, { nome: 'Michele', saldo: 0 }],
    rimborsi: { totale: { daChiedere: 10, richiesto: 305.19, daVerificare: 0 } },
    ultimi: [
      { id: 'M-0420', data: '2026-12-20', tipo: 'Uscita', categoria: 'Famiglia', sottocategoria: 'Spesa alimentare', descrizione: 'Coop', importo: 42.3 },
      { id: 'tmp-a-0', data: '2026-12-19', tipo: 'Entrata', categoria: 'Entrate', sottocategoria: 'Stipendio', descrizione: '', importo: 3854.2, inAttesa: true },
      { id: 'M-0418', data: '2026-12-05', tipo: 'Giroconto', conto: 'Principale', contoDestinazione: 'Contanti', categoria: 'Giroconto', sottocategoria: 'Tra conti', importo: 50 },
    ],
    inAttesa: 1,
    aggiornato: '2026-12-20T08:30:00.000Z',
    ...extra,
  };
}

test('datiHome: residuo, giorni, al giorno, anello', () => {
  const d = datiHome(stato(), OGGI);
  assert.equal(d.ciclo, 'Ciclo dicembre');
  assert.equal(d.giorni, '6 giorni al 25');
  assert.equal(d.residuo, '508,07 €');
  assert.equal(d.alGiorno, '≈ 84,68 € al giorno');
  assert.ok(Math.abs(d.frazione - 508.07 / 1937.88) < 1e-9);
  assert.equal(d.tono, 'menta');
});

test('datiHome: anello ambra quando resta poco, rosso sotto zero, vuoto senza disponibile', () => {
  assert.equal(datiHome(stato({ residuo: 100 }), OGGI).tono, 'ambra');
  const neg = datiHome(stato({ residuo: -20.5 }), OGGI);
  assert.equal(neg.tono, 'rosso');
  assert.equal(neg.frazione, 0);
  assert.equal(neg.residuo, '−20,50 €');
  assert.equal(datiHome(stato({ situazione: [] }), OGGI).frazione, 0);
  assert.equal(datiHome(stato({ residuo: 5000 }), OGGI).frazione, 1);
});

test('datiHome: ultimo giorno e giorni mancanti', () => {
  const d = datiHome(stato({ giorni: 1 }), OGGI);
  assert.equal(d.giorni, 'ultimo giorno del ciclo');
  assert.equal(datiHome(stato({ giorni: 0 }), OGGI).alGiorno, '');
  assert.equal(datiHome(stato({ giorni: null }), OGGI).giorni, '');
});

test('datiHome: chip della famiglia e dei rimborsi', () => {
  const d = datiHome(stato(), OGGI);
  assert.deepEqual(d.chip.map((c) => [c.nome, c.valore]), [['Suocera', '514,74 €'], ['Moglie', '−12,00 €'], ['Michele', '0,00 €'], ['Rimborsi', '315,19 €']]);
});

test('datiHome: dati mancanti non rompono la Home', () => {
  assert.equal(datiHome(null), null);
  const d = datiHome({ ciclo: '', residuo: null }, OGGI);
  assert.equal(d.residuo, '—');
  assert.equal(d.tono, 'neutro');
  assert.deepEqual(d.chip.map((c) => c.nome), ['Rimborsi']);
  assert.deepEqual(d.movimenti, []);
});

test('datiHome: al massimo 8 movimenti', () => {
  const ultimi = Array.from({ length: 30 }, (_, i) => ({ id: `M-${i}`, data: '2026-12-01', tipo: 'Uscita', importo: 1 }));
  assert.equal(datiHome(stato({ ultimi }), OGGI).movimenti.length, 8);
});

test('rigaMovimento: titolo, dettaglio, segno, attesa', () => {
  const [a, b, c] = stato().ultimi.map((m) => rigaMovimento(m, OGGI));
  assert.deepEqual([a.titolo, a.dettaglio, a.importo, a.tono], ['Coop', 'oggi · Spesa alimentare', '−42,30 €', 'uscita']);
  assert.deepEqual([b.titolo, b.dettaglio, b.importo, b.tono, b.inAttesa], ['Stipendio', 'ieri · Entrate', '+3.854,20 €', 'entrata', true]);
  assert.deepEqual([c.titolo, c.dettaglio, c.importo, c.tono], ['Tra conti', '5 dic · Principale → Contanti', '50,00 €', 'giroconto']);
});

test('dataRelativa', () => {
  assert.equal(dataRelativa('2026-12-20', OGGI), 'oggi');
  assert.equal(dataRelativa('2026-12-19', OGGI), 'ieri');
  assert.equal(dataRelativa('2026-12-21', OGGI), 'domani');
  assert.equal(dataRelativa('2027-01-01', OGGI), '1 gen');
  assert.equal(dataRelativa('', OGGI), '');
  assert.equal(dataRelativa('20/12/2026', OGGI), '');
});

test('importoBreve', () => {
  assert.equal(importoBreve(1538.16, '-'), '−1.538,16');
  assert.equal(importoBreve(-5, '+'), '+5,00');
});

test('codice di collegamento: valido, con spazi o a capo, o rifiutato', () => {
  assert.deepEqual(leggiCodiceCollegamento(codice({ u: URL_OK, t: TOKEN })), { url: URL_OK, token: TOKEN });
  const conSpazi = codice({ u: URL_OK, t: TOKEN }).replace(/(.{20})/g, '$1\n ');
  assert.deepEqual(leggiCodiceCollegamento(conSpazi), { url: URL_OK, token: TOKEN });
  for (const brutto of ['', 'ciao', 'budjet1:!!!', codice({ u: 'https://evil.example/exec', t: TOKEN }),
    codice({ u: URL_OK, t: 'corto' }), codice({ u: URL_OK }), 'budjet1:' + Buffer.from('non json').toString('base64url')]) {
    assert.equal(leggiCodiceCollegamento(brutto), null, brutto);
  }
});

test('testoStato: in attesa, senza rete, aggiornato', () => {
  const ora = new Date('2026-12-20T09:00:00.000Z');
  const hh = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const agg = '2026-12-20T08:30:00.000Z';
  assert.equal(testoStato({ aggiornato: agg, ora }), `aggiornato alle ${hh(agg)}`);
  assert.equal(testoStato({ inAttesa: 2, aggiornato: agg, senzaRete: true, ora }), `2 movimenti in attesa · senza rete · dati delle ${hh(agg)}`);
  assert.equal(testoStato({ inAttesa: 1, ora }), '1 movimento in attesa');
  assert.match(testoStato({ aggiornato: '2026-12-18T08:30:00.000Z', ora }), /^aggiornato il 18 dic alle/);
});

test('residuo lungo: carattere più piccolo per restare dentro l\'anello', () => {
  assert.equal(datiHome(stato(), OGGI).residuoLungo, false);
  assert.equal(datiHome(stato({ residuo: -1234.56 }), OGGI).residuoLungo, true);
});

test('chip Rimborsi sempre presente, anche senza riga Totale', () => {
  const d = datiHome(stato({ rimborsi: null }), OGGI);
  assert.deepEqual(d.chip.at(-1), { nome: 'Rimborsi', valore: '—', nota: 'Rimborsi: mi devono ancora' });
  assert.equal(datiHome(stato({ famiglia: [{ nome: 'Suocera', saldo: null }] }), OGGI).chip[0].valore, '—');
});

test('residuo zero o disponibile zero: anello vuoto', () => {
  assert.equal(datiHome(stato({ residuo: 0 }), OGGI).frazione, 0);
  const d = datiHome(stato({ situazione: [{ titolo: 'QUANTO POSSO SPENDERE', voci: [{ voce: 'Disponibile per le spese variabili', valore: 0 }] }] }), OGGI);
  assert.equal(d.frazione, 0);
  assert.equal(datiHome({ ...stato(), ultimi: undefined }, OGGI).movimenti.length, 0);
});

test('codice di collegamento: niente http, niente parametri, token solo testo', () => {
  assert.equal(leggiCodiceCollegamento(codice({ u: URL_OK.replace('https', 'http'), t: TOKEN })), null);
  assert.equal(leggiCodiceCollegamento(codice({ u: URL_OK + '?x=1', t: TOKEN })), null);
  assert.equal(leggiCodiceCollegamento(codice({ u: URL_OK, t: 12345678901234567890123456789012345 })), null);
  const conUguale = 'budjet1:' + Buffer.from(JSON.stringify({ u: URL_OK, t: TOKEN })).toString('base64');
  assert.deepEqual(leggiCodiceCollegamento(conUguale), { url: URL_OK, token: TOKEN });
});

test('testoStato con data non valida: nessun errore', () => {
  assert.doesNotThrow(() => testoStato({ aggiornato: 'boh' }));
});

test('residuo sotto zero: niente "al giorno"', () => {
  assert.equal(datiHome(stato({ residuo: -10, alGiorno: -1.67 }), OGGI).alGiorno, '');
});
