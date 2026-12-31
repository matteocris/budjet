import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  premiTasto, importoDaTesto, testoDaImporto, importoInVista, dataDaIso, isoDi,
  nuovoModulo, moduloDaMovimento, impostaTipo, impostaCategoria, impostaSottocategoria, impostaConto,
  divisibile, categorieRapide, aggiornaUso, cercaVoci, anticipiDellEnte, riepilogoRimborso,
  preparaInvio, avvisiCollegati,
} from '../app/pannello.js';

const categorie = [
  { tipo: 'Uscita', categoria: 'Famiglia', sottocategoria: 'Spesa alimentare' },
  { tipo: 'Uscita', categoria: 'Famiglia', sottocategoria: 'Animali' },
  { tipo: 'Uscita', categoria: 'Veicoli', sottocategoria: 'Carburante' },
  { tipo: 'Uscita', categoria: 'Personale', sottocategoria: 'Cura persona' },
  { tipo: 'Uscita', categoria: 'Conti famiglia', sottocategoria: 'Moglie' },
  { tipo: 'Uscita', categoria: 'Rimborsabili', sottocategoria: 'Credem' },
  { tipo: 'Uscita', categoria: 'Rimborsabili', sottocategoria: 'Fondo pensione' },
  { tipo: 'Uscita', categoria: 'Casa vacanze', sottocategoria: 'Anticipo spese' },
  { tipo: 'Uscita', categoria: 'Casa vacanze', sottocategoria: 'Mutuo Roma' },
  { tipo: 'Entrata', categoria: 'Entrate', sottocategoria: 'Stipendio' },
  { tipo: 'Entrata', categoria: 'Entrate', sottocategoria: 'Rimborsi chilometrici' },
  { tipo: 'Entrata', categoria: 'Rimborsi', sottocategoria: 'Credem' },
  { tipo: 'Entrata', categoria: 'Rimborsi', sottocategoria: 'Fondo pensione' },
  { tipo: 'Entrata', categoria: 'Conti famiglia', sottocategoria: 'Moglie' },
  { tipo: 'Giroconto', categoria: 'Giroconto', sottocategoria: 'Tra conti' },
];
const stato = {
  categorie,
  conti: ['Principale', 'Secondario', 'Contanti'],
  ultimi: [
    { id: 'M-0010', tipo: 'Uscita', categoria: 'Veicoli' },
    { id: 'M-0009', tipo: 'Uscita', categoria: 'Veicoli' },
    { id: 'M-0008', tipo: 'Uscita', categoria: 'Personale' },
  ],
  anticipiAperti: [
    { id: 'M-0001', data: '2026-11-26', sottocategoria: 'Fondo pensione', descrizione: 'Pranzo', importo: 23, statoRimborso: 'Richiesto' },
    { id: 'M-0002', data: '2026-11-26', sottocategoria: 'Fondo pensione', descrizione: 'Cena', importo: 27.5, statoRimborso: 'Da chiedere' },
    { id: 'M-0003', data: '2026-11-20', sottocategoria: 'Credem', descrizione: 'Treno', importo: 40, statoRimborso: 'Da chiedere' },
  ],
  angoletto: { categorie: ['Pulizie', 'Utenze'], tipi: { Pulizie: 'Variabile', Utenze: 'Fisso' } },
};
const oggi = new Date(2026, 11, 20);
const modulo = (campi = {}) => ({ ...nuovoModulo({ oggi }), ...campi });

test('tastierino: cifre, virgola, due decimali, niente zeri davanti', () => {
  let t = '';
  for (const k of ['0', '0', '1', '2', ',', '5', '0', '9']) t = premiTasto(t, k);
  assert.equal(t, '12,50');
  assert.equal(premiTasto('', ','), '0,');
  assert.equal(premiTasto('3,', ','), '3,');
  assert.equal(premiTasto('12,5', 'canc'), '12,');
  assert.equal(premiTasto('', 'canc'), '');
  assert.equal(premiTasto('1234567', '8'), '1234567');
  assert.equal(premiTasto('12', 'x'), '12');
});

test('importo: dal testo e ritorno', () => {
  assert.equal(importoDaTesto('12,5'), 12.5);
  assert.equal(importoDaTesto('12,'), 12);
  assert.equal(importoDaTesto('0,'), null);
  assert.equal(importoDaTesto(''), null);
  assert.equal(importoDaTesto('0,07'), 0.07);
  assert.equal(importoDaTesto('1.2'), null);
  assert.equal(testoDaImporto(29.5), '29,50');
  assert.equal(testoDaImporto(70), '70');
  assert.equal(importoInVista('1234,5'), '1.234,5 €');
  assert.equal(importoInVista(''), '0 €');
});

test('date: solo giorni veri', () => {
  assert.equal(isoDi(oggi), '2026-12-20');
  assert.equal(dataDaIso('2026-02-30'), null);
  assert.equal(dataDaIso('2026-12-20').getDate(), 20);
  assert.equal(dataDaIso(''), null);
});

test('nuovo modulo: Uscita, conto Principale, data di oggi', () => {
  const m = nuovoModulo({ oggi });
  assert.equal(m.tipo, 'Uscita');
  assert.equal(m.conto, 'Principale');
  assert.equal(m.data, '2026-12-20');
});

test('cambiando categoria la sottocategoria si azzera; con una sola si sceglie da sola', () => {
  let m = impostaCategoria(modulo(), 'Famiglia', categorie);
  m = impostaSottocategoria(m, 'Animali');
  m = impostaCategoria(m, 'Veicoli', categorie);
  assert.equal(m.sottocategoria, 'Carburante');
  m = impostaCategoria(m, 'Famiglia', categorie);
  assert.equal(m.sottocategoria, '');
});

test('cambiando tipo si azzerano categoria, divisione e anticipi; Giroconto si compila da solo', () => {
  let m = impostaSottocategoria(impostaCategoria(modulo(), 'Famiglia', categorie), 'Animali');
  m.dividi = 'io';
  m = impostaTipo(m, 'Entrata', categorie);
  assert.equal(m.categoria, '');
  assert.equal(m.dividi, '');
  m = impostaTipo(m, 'Giroconto', categorie);
  assert.equal(m.categoria, 'Giroconto');
  assert.equal(m.sottocategoria, 'Tra conti');
  assert.equal(m.contoDestinazione, 'Secondario');
  m = impostaConto(m, 'Secondario');
  assert.equal(m.contoDestinazione, 'Principale');
});

test('Rimborsabili: stato "Da chiedere" proposto, tolto cambiando categoria', () => {
  let m = impostaCategoria(modulo(), 'Rimborsabili', categorie);
  assert.equal(m.statoRimborso, 'Da chiedere');
  m = impostaCategoria(m, 'Famiglia', categorie);
  assert.equal(m.statoRimborso, '');
});

test('divisibile solo per uscite nuove fuori da Conti famiglia, Rimborsabili, Casa vacanze', () => {
  assert.ok(divisibile(impostaCategoria(modulo(), 'Famiglia', categorie)));
  for (const c of ['Conti famiglia', 'Rimborsabili', 'Casa vacanze']) assert.ok(!divisibile(impostaCategoria(modulo(), c, categorie)));
  assert.ok(!divisibile({ ...impostaCategoria(modulo(), 'Famiglia', categorie), modo: 'modifica' }));
  const m = impostaCategoria({ ...modulo(), dividi: 'io' }, 'Conti famiglia', categorie);
  assert.equal(m.dividi, '');
});

test('categorie rapide: prima le più usate, poi l\'ordine del foglio', () => {
  assert.deepEqual(categorieRapide(stato, 'Uscita', {}, 3), ['Veicoli', 'Personale', 'Famiglia']);
  const uso = aggiornaUso(aggiornaUso({}, 'Uscita', 'Famiglia'), 'Uscita', 'Famiglia');
  assert.equal(uso['Uscita|Famiglia'], 2);
  assert.equal(categorieRapide(stato, 'Uscita', uso, 3)[0], 'Famiglia');
  assert.deepEqual(categorieRapide(stato, 'Entrata', uso), ['Entrate', 'Rimborsi', 'Conti famiglia']);
  assert.deepEqual(categorieRapide(null, 'Uscita'), []);
});

test('ricerca "Tutte…": per gruppi, senza badare a maiuscole e accenti', () => {
  const g = cercaVoci(categorie, 'Uscita', 'anim');
  assert.deepEqual(g, [{ categoria: 'Famiglia', voci: ['Animali'] }]);
  assert.equal(cercaVoci(categorie, 'Uscita', 'FAMIGLIA').length, 2); // Famiglia e Conti famiglia
  assert.equal(cercaVoci(categorie, 'Uscita', '').length, 6);
  assert.deepEqual(cercaVoci([{ tipo: 'Uscita', categoria: 'Città', sottocategoria: 'Più' }], 'Uscita', 'citta piu')[0].voci, ['Più']);
  assert.deepEqual(cercaVoci(categorie, 'Uscita', 'zzz'), []);
});

test('preparaInvio: Registra spento con un suggerimento finché manca qualcosa', () => {
  assert.deepEqual(preparaInvio(modulo(), null).errori, ['Aspetto le categorie dal foglio…']);
  assert.deepEqual(preparaInvio(modulo(), stato).errori, ['Scrivi l\'importo']);
  assert.deepEqual(preparaInvio(modulo({ testoImporto: '12' }), stato).errori, ['Scegli la categoria']);
  const m = impostaCategoria(modulo({ testoImporto: '12' }), 'Famiglia', categorie);
  assert.deepEqual(preparaInvio(m, stato).errori, ['Scegli la sottocategoria']);
  assert.ok(preparaInvio({ ...impostaSottocategoria(m, 'Animali'), data: '2026-02-30' }, stato).errori[0].startsWith('Data'));
});

test('preparaInvio: spesa semplice', () => {
  const m = impostaSottocategoria(impostaCategoria(modulo({ testoImporto: '42,3', descrizione: ' Coop ', conto: 'Secondario' }), 'Famiglia', categorie), 'Spesa alimentare');
  const p = preparaInvio(m, stato);
  assert.deepEqual(p.errori, []);
  assert.equal(p.azione, 'aggiungi');
  assert.deepEqual(p.dati, { movimento: {
    data: '2026-12-20', tipo: 'Uscita', conto: 'Secondario', contoDestinazione: '', categoria: 'Famiglia',
    sottocategoria: 'Spesa alimentare', descrizione: 'Coop', importo: 42.3, statoRimborso: '', note: '',
  } });
});

test('preparaInvio: giroconto', () => {
  const m = impostaTipo(modulo({ testoImporto: '160' }), 'Giroconto', categorie);
  const p = preparaInvio(m, stato);
  assert.deepEqual(p.errori, []);
  assert.equal(p.dati.movimento.contoDestinazione, 'Secondario');
  assert.equal(p.dati.movimento.categoria, 'Giroconto');
});

test('preparaInvio: divisa, ho pagato io → due righe con {altro}', () => {
  const m = { ...impostaSottocategoria(impostaCategoria(modulo({ testoImporto: '117,59', descrizione: 'Culletta' }), 'Famiglia', categorie), 'Animali'), dividi: 'io' };
  const p = preparaInvio(m, stato);
  assert.deepEqual(p.errori, []);
  assert.equal(p.dati.movimenti.length, 2);
  const [mia, sua] = p.dati.movimenti;
  assert.equal(mia.importo, 58.8);
  assert.equal(sua.importo, 58.79);
  assert.equal(sua.categoria, 'Conti famiglia');
  assert.equal(sua.sottocategoria, 'Moglie');
  assert.equal(mia.note, 'metà mia di 117,59 € (vedi {altro})');
  assert.equal(mia.data, '2026-12-20');
  assert.match(p.riepilogo, /58,80 €.*58,79 €/);
});

test('preparaInvio: divisa, ha pagato lei → due righe su Contanti', () => {
  const m = { ...impostaSottocategoria(impostaCategoria(modulo({ testoImporto: '30' }), 'Famiglia', categorie), 'Animali'), dividi: 'lei' };
  const p = preparaInvio(m, stato);
  assert.deepEqual(p.errori, []);
  assert.deepEqual(p.dati.movimenti.map((x) => [x.tipo, x.conto, x.categoria, x.importo]),
    [['Uscita', 'Contanti', 'Famiglia', 15], ['Entrata', 'Contanti', 'Conti famiglia', 15]]);
  assert.equal(p.dati.movimento, undefined);
  assert.match(p.riepilogo, /Tricount/);
  const piccolo = { ...m, testoImporto: '0,01' };
  assert.deepEqual(preparaInvio(piccolo, stato).errori, ['Importo troppo piccolo da dividere']);
});

test('preparaInvio: Rimborsabili porta lo stato rimborso', () => {
  const m = impostaSottocategoria(impostaCategoria(modulo({ testoImporto: '23' }), 'Rimborsabili', categorie), 'Credem');
  const p = preparaInvio(m, stato);
  assert.equal(p.dati.movimento.statoRimborso, 'Da chiedere');
});

test('rimborso: anticipi dell\'ente, esclusi quelli già in chiusura; eccedenza spiegata', () => {
  assert.deepEqual(anticipiDellEnte(stato, 'Fondo pensione').map((a) => a.id), ['M-0001', 'M-0002']);
  const coda = [{ dati: { idsDaChiudere: ['M-0001'] } }];
  assert.deepEqual(anticipiDellEnte(stato, 'Fondo pensione', coda).map((a) => a.id), ['M-0002']);
  const aperti = anticipiDellEnte(stato, 'Fondo pensione');
  assert.match(riepilogoRimborso(aperti, ['M-0001', 'M-0002'], 219.15), /50,50 €.*168,65 €.*chilometrico/);
  assert.match(riepilogoRimborso(aperti, ['M-0001', 'M-0002'], 40), /inferiore di 10,50 €/);
  assert.equal(riepilogoRimborso(aperti, [], 40), '');

  let m = impostaTipo(modulo({ testoImporto: '219,15' }), 'Entrata', categorie);
  m = impostaSottocategoria(impostaCategoria(m, 'Rimborsi', categorie), 'Fondo pensione');
  m.idsDaChiudere = ['M-0001', 'M-0002', 'M-0001'];
  const p = preparaInvio(m, stato);
  assert.deepEqual(p.dati.idsDaChiudere, ['M-0001', 'M-0002']);
  assert.match(p.riepilogo, /chilometrico/);
  // cambiando ente gli anticipi spuntati si azzerano
  assert.deepEqual(impostaSottocategoria(m, 'Credem').idsDaChiudere, []);
});

test('Casa vac. dal conto della casa vacanze: solo Angoletto', () => {
  let m = impostaTipo(modulo({ testoImporto: '80', descrizione: 'Pulizie agosto' }), 'CasaVacanze', categorie);
  assert.deepEqual(preparaInvio(m, stato).errori, ['Scegli la categoria di Angoletto']);
  m = { ...m, angoletto: { registra: true, categoria: 'Utenze' } };
  const p = preparaInvio(m, stato);
  assert.deepEqual(p.dati, { soloAngoletto: { data: '2026-12-20', importo: 80, descrizione: 'Pulizie agosto', note: '', categoria: 'Utenze', tipoCosto: 'Fisso' } });
  // anche senza categorie di BudJet (prima lettura non arrivata) si può registrare
  assert.deepEqual(preparaInvio(m, { angoletto: stato.angoletto }).errori, []);
});

test('Casa vac. dal mio conto: Anticipo spese in BudJet e anche in Angoletto', () => {
  const m = { ...impostaTipo(modulo({ testoImporto: '80', conto: 'Secondario' }), 'CasaVacanze', categorie), pagataDa: 'mio', angoletto: { registra: false, categoria: 'Pulizie' } };
  const p = preparaInvio(m, stato);
  assert.deepEqual(p.errori, []);
  assert.equal(p.dati.movimento.categoria, 'Casa vacanze');
  assert.equal(p.dati.movimento.sottocategoria, 'Anticipo spese');
  assert.equal(p.dati.movimento.conto, 'Secondario');
  assert.deepEqual(p.dati.angoletto, { registra: true, categoria: 'Pulizie', tipoCosto: 'Variabile' });
});

test('Uscita Casa vacanze › Anticipo spese: Angoletto a scelta', () => {
  const base = impostaSottocategoria(impostaCategoria(modulo({ testoImporto: '50' }), 'Casa vacanze', categorie), 'Anticipo spese');
  assert.deepEqual(preparaInvio(base, stato).errori, ['Scegli la categoria di Angoletto']);
  const no = preparaInvio({ ...base, angoletto: { registra: false, categoria: '' } }, stato);
  assert.deepEqual(no.dati.angoletto, { registra: false, categoria: '', tipoCosto: 'Variabile' });
  const mutuo = preparaInvio(impostaSottocategoria(base, 'Mutuo Roma'), stato);
  assert.equal(mutuo.dati.angoletto, undefined);
});

test('modifica: tutti i campi, per ID, senza divisione né anticipi', () => {
  const orig = { id: 'M-0413', data: '2026-12-14', tipo: 'Uscita', conto: 'Principale', contoDestinazione: '', categoria: 'Famiglia', sottocategoria: 'Animali', descrizione: 'Pappa', importo: 29.5, statoRimborso: '', note: 'metà mia di 59,00 € (vedi M-0414)' };
  const m = moduloDaMovimento(orig);
  assert.equal(m.testoImporto, '29,50');
  assert.ok(!divisibile(m));
  const p = preparaInvio({ ...m, testoImporto: '30', dividi: 'io' }, stato);
  assert.equal(p.azione, 'modifica');
  const { id, ...campi } = orig;
  assert.deepEqual(p.dati, { id, movimento: { ...campi, importo: 30 } });
});

test('avvisi prima di eliminare: metà divisa, rimborso con anticipi e km, casa vacanze', () => {
  assert.match(avvisiCollegati({ note: 'metà mia di 59,00 € (vedi M-0414)' })[0], /M-0414/);
  const ultimi = [{ id: 'M-0403', note: 'Parte eccedente del rimborso M-0402' }];
  const r = avvisiCollegati({ id: 'M-0402', tipo: 'Entrata', categoria: 'Rimborsi', note: '' }, ultimi);
  assert.match(r[0], /Incassato.*M-0403/);
  assert.match(avvisiCollegati(ultimi[0])[0], /M-0402/);
  assert.match(avvisiCollegati({ categoria: 'Casa vacanze', note: '' })[0], /Angoletto/);
  assert.deepEqual(avvisiCollegati({ categoria: 'Famiglia', note: '' }), []);
});

test('revisione: stessa categoria ritoccata, anticipi chiusi nel frattempo, note troppo lunghe, {altro}', () => {
  const m = impostaSottocategoria(impostaCategoria(modulo(), 'Famiglia', categorie), 'Animali');
  assert.equal(impostaCategoria(m, 'Famiglia', categorie).sottocategoria, 'Animali');

  let r = conRimborso(['M-0001', 'M-0099']);
  assert.deepEqual(preparaInvio(r, stato).dati.idsDaChiudere, ['M-0001']);
  r = conRimborso(['M-0001']);
  assert.equal(preparaInvio(r, stato, [{ dati: { idsDaChiudere: ['M-0001'] } }]).dati.idsDaChiudere, undefined);

  const lunga = { ...m, testoImporto: '10', dividi: 'io', note: 'x'.repeat(450) };
  assert.deepEqual(preparaInvio(lunga, stato).errori, ['Descrizione o note troppo lunghe']);
  assert.match(avvisiCollegati({ note: 'metà mia di 10,00 € (vedi {altro})' })[0], /spesa divisa/);
});

function conRimborso(ids) {
  let m = impostaTipo(modulo({ testoImporto: '50' }), 'Entrata', categorie);
  m = impostaSottocategoria(impostaCategoria(m, 'Rimborsi', categorie), 'Fondo pensione');
  return { ...m, idsDaChiudere: ids };
}

test('carte: spesa, giroconto di addebito e spesa divisa dal pannello', () => {
  const conCarte = { ...stato, conti: ['Principale', 'Secondario', 'Contanti', 'Amex', 'Ego C', 'Ego B'] };
  assert.equal(nuovoModulo({ oggi, conti: conCarte.conti }).conto, 'Principale');
  const spesaCarta = impostaSottocategoria(impostaCategoria(modulo({ testoImporto: '30,01', conto: 'Amex' }), 'Famiglia', categorie), 'Spesa alimentare');
  assert.equal(preparaInvio(spesaCarta, conCarte).dati.movimento.conto, 'Amex');
  assert.deepEqual(preparaInvio({ ...spesaCarta, dividi: 'io' }, conCarte).dati.movimenti.map((m) => m.conto), ['Amex', 'Amex']);
  assert.deepEqual(preparaInvio({ ...spesaCarta, dividi: 'lei' }, conCarte).dati.movimenti.map((m) => m.conto), ['Contanti', 'Contanti']);
  const g = { ...impostaTipo(modulo({ testoImporto: '80' }), 'Giroconto', categorie, conCarte.conti), contoDestinazione: 'Ego C' };
  const p = preparaInvio(g, conCarte);
  assert.deepEqual([p.dati.movimento.conto, p.dati.movimento.contoDestinazione], ['Principale', 'Ego C']);
});
