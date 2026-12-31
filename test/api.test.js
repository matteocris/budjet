import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FintoFoglio, FintoSS, caricaApi } from './finto-foglio.js';
import { CONTI, dividiConMoglie } from '../app/logic.js';

const TOKEN = 'token-di-prova-lungo-almeno-32-caratteri';
const ANG = 'ID-ANGOLETTO';
const d = (s) => { const [a, m, g] = s.split('-').map(Number); return new Date(a, m - 1, g); };

function categorie() {
  const righe = [
    ['Entrata', 'Entrate', 'Stipendio', 'Entrata'],
    ['Entrata', 'Entrate', 'Rimborsi chilometrici', 'Entrata'],
    ['Entrata', 'Rimborsi', 'Credem', 'Rientro'],
    ['Entrata', 'Conti famiglia', 'Moglie', 'Partita aperta'],
    ['Uscita', 'Famiglia', 'Spesa alimentare', 'Variabile'],
    ['Uscita', 'Famiglia', 'Salute', 'Variabile'],
    ['Uscita', 'Veicoli', 'Carburante', 'Variabile'],
    ['Uscita', 'Rimborsabili', 'Credem', 'Credito'],
    ['Uscita', 'Conti famiglia', 'Suocera', 'Partita aperta'],
    ['Uscita', 'Conti famiglia', 'Moglie', 'Partita aperta'],
    ['Uscita', 'Conti famiglia', 'Michele', 'Partita aperta'],
    ['Uscita', 'Casa vacanze', 'Anticipo spese', 'Casa vacanze'],
    ['Giroconto', 'Giroconto', 'Tra conti', 'Giroconto'],
  ];
  return new FintoFoglio('Categorie', [
    ['Chiave', 'Tipo', 'Categoria', 'Sottocategoria', 'Gruppo'],
    ...righe.map((r) => [`${r[1]}|${r[2]}`, ...r]),
  ]);
}

function movimenti() {
  const intest = ['ID', 'Data', 'Ciclo', 'Tipo', 'Conto', 'Conto destinazione', 'Categoria', 'Sottocategoria',
    'Descrizione', 'Importo', 'Stato rimborso', 'Note', 'Gruppo', 'Netto'];
  const r = (id, data, tipo, cat, sub, imp, extra = {}) => [id, d(data), '', tipo, extra.conto || 'Principale', '',
    cat, sub, extra.desc || '', imp, extra.stato || '', extra.note || ''];
  return new FintoFoglio('Movimenti', [
    intest,
    r('M-0010', '2026-12-18', 'Uscita', 'Famiglia', 'Salute', 20.5, { desc: 'Farmacia' }),
    r('M-0009', '2026-12-10', 'Uscita', 'Rimborsabili', 'Credem', 100, { stato: 'Richiesto', desc: 'Treno' }),
    r('M-0008', '2026-12-05', 'Uscita', 'Rimborsabili', 'Credem', 50, { stato: 'Da chiedere', desc: 'Hotel' }),
    r('M-0007', '2026-12-01', 'Uscita', 'Veicoli', 'Carburante', 60, { desc: 'Benzina' }),
  ], { maxRighe: 8, formule: [3, 13, 14] });
}

function dashboard() {
  const v = (x) => x;
  return new FintoFoglio('Dashboard', [
    [],
    ['', 'BUDJET · DASHBOARD', '', '', '', '', '', '', '', 'dicembre 2026'],
    ['', '', '', '', '', '', '', '', '', 'Elenco cicli'],
    ['', 'Ciclo da mostrare', '', "← scegli dall'elenco"],
    ['', 'Ciclo mostrato', 'dicembre 2026', 'dal', '26/11/2026', 'al', '25/12/2026'],
    [],
    ['', 'QUANTO POSSO SPENDERE', '', '', 'MI DEVONO ANCORA'],
    ['', '', '', '', 'Ente', 'Da chiedere', 'Richiesto', 'Da verificare'],
    ['', 'Entrate del ciclo', v(3704.6), 'stipendi', 'First Credem', 0, 305.19, 0],
    ['', 'Residuo del ciclo', 508.07, '', 'Totale', 0, 305.19, 0],
    ['', 'Giorni rimanenti nel ciclo', 7],
    ['', 'Puoi spendere al giorno', 72.58, '', 'Casa vacanze: messi dal tuo conto', 1850.73, 'netto da sempre'],
    [],
    ['', 'FUORI BUDGET NEL CICLO', '', '', 'CASA VACANZE (da Angoletto)'],
    ['', 'Spese straordinarie', 0, 'una tantum', 'Risultato del mese', -961.32, 'mese del check-in'],
    [],
    ['', 'LIQUIDITÀ', '', '', 'SPESE VARIABILI DEL CICLO'],
    ['', 'Liquidità libera', 4615.75, 'quello di cui puoi disporre', 'Personale', 'Abbigliamento', 128.2],
    ['', 'CONTI DI FAMIGLIA', '', '', 'Veicoli', 'Carburante', 100],
    ['', 'Suocera: ti deve ancora', 514.74, 'anticipato meno ricevuto'],
    ['', 'Moglie: saldo dall\'ultimo conguaglio', 1266.41, 'Tricount'],
    ['', 'Michele: da versare sull\'investimento', 0, ''],
    ['', 'Contanti: saldo secondo il foglio', 150.77, ''],
    [],
    ['', 'ANDAMENTO ULTIMI 12 CICLI'],
    ['', 'Ciclo', 'Entrata', 'Fissa', 'Variabile', 'Accantonata', 'Straordinaria', 'Saldo del ciclo', 'Casa vacanze'],
    ['', 'nov 2026', 3559, 1318, 1879, 0, 0, -558, 921],
    ['', 'dic 2026', 3705, 1317, 580, 1538, 0, -580, 850],
  ]);
}

function angoletto() {
  const f = new FintoFoglio('Altri costi', [
    ['ALTRI COSTI'],
    ['Data', 'Categoria', 'Descrizione / fornitore', 'Importo', 'Tipo', 'Note'],
    [d('2026-12-14'), 'Utenze', 'Luce', 74.61, 'Fisso', 'Da BudJet'],
    [d('2026-12-10'), 'Pulizie', 'Pulizie', 300, 'Variabile', 'Da BudJet'],
  ], { maxRighe: 10, formule: [5] });
  return { getSheetByName: (n) => (n === 'Altri costi' ? f : null), foglio: f };
}

function ambiente(opzioni = {}) {
  const mov = movimenti();
  const ang = angoletto();
  const ss = new FintoSS([mov, categorie(), dashboard()]);
  const api = caricaApi({ ss, angoletto: { [ANG]: ang }, proprieta: { TOKEN, ANGOLETTO_ID: ANG }, ...opzioni });
  const righe = () => mov.dati.slice(1).filter((r) => r[0]);
  const riga = (id) => righe().find((r) => r[0] === id);
  // Nessuna riga vuota o senza ID tra i movimenti, nessun ID doppio, ordine data/ID decrescente
  const controllaFoglio = () => {
    const tutte = mov.dati.slice(1, mov.getLastRow());
    assert.ok(tutte.every((r) => r[0] && r[1] instanceof Date && r[3]), 'riga vuota o incompleta in Movimenti');
    assert.equal(new Set(tutte.map((r) => r[0])).size, tutte.length, 'ID duplicato');
    for (let i = 1; i < tutte.length; i++) {
      const [a, b] = [tutte[i - 1], tutte[i]];
      assert.ok(a[1] > b[1] || (a[1].getTime() === b[1].getTime() && a[0] > b[0]), `ordine sbagliato: ${a[0]} prima di ${b[0]}`);
    }
  };
  return { api, mov, ang: ang.foglio, righe, riga, controllaFoglio };
}

let n = 0;
const ic = () => `cliente-${Date.now()}-${n++}`;
const spesa = (extra = {}) => ({
  data: '2026-12-19', tipo: 'Uscita', conto: 'Principale', categoria: 'Famiglia',
  sottocategoria: 'Spesa alimentare', descrizione: 'Coop', importo: 42.3, note: '', ...extra,
});

// ---------- token ----------

test('token sbagliato o assente: errore e nessuna scrittura', () => {
  const { api, righe } = ambiente();
  const prima = righe().length;
  for (const token of [undefined, '', 'sbagliato', TOKEN + 'x', TOKEN.slice(0, -1) + 'X']) {
    assert.deepEqual(api.post({ token, azione: 'aggiungi', idCliente: ic(), movimento: spesa() }),
      { ok: false, errore: 'non autorizzato' });
    assert.deepEqual(api.get({ token, azione: 'stato' }), { ok: false, errore: 'non autorizzato' });
  }
  assert.equal(righe().length, prima);
});

test('senza TOKEN nelle proprietà dello script nessuno entra', () => {
  const ss = new FintoSS([movimenti(), categorie(), dashboard()]);
  const api = caricaApi({ ss, proprieta: {} });
  assert.equal(api.get({ token: '', azione: 'stato' }).ok, false);
  assert.equal(api.get({ token: 'null', azione: 'stato' }).ok, false);
});

test('corpo della richiesta non JSON: errore pulito', () => {
  const { api } = ambiente();
  assert.deepEqual(api.post('non è json'), { ok: false, errore: 'richiesta non valida' });
});

// ---------- aggiungi ----------

test('aggiungi: ID successivo, riga in fondo poi riordino per data, colonne C/M/N intatte', () => {
  const { api, mov, righe, riga } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa() });
  assert.equal(r.ok, true, r.errore);
  assert.equal(r.id, 'M-0011');
  const nuova = riga('M-0011');
  assert.deepEqual(nuova.slice(3, 12), ['Uscita', 'Principale', '', 'Famiglia', 'Spesa alimentare', 'Coop', 42.3, '', '']);
  assert.equal(nuova[1].getTime(), d('2026-12-19').getTime());
  assert.equal(righe()[0][0], 'M-0011', 'la data più recente va in cima');
  assert.ok(mov.ordinamenti > 0);
  assert.equal(righe().length, 5);
});

test('a parità di data si ordina per ID decrescente', () => {
  const { api, righe } = ambiente();
  api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa({ data: '2026-12-18' }) });
  assert.deepEqual(righe().slice(0, 2).map((r) => r[0]), ['M-0011', 'M-0010']);
});

test('doppione di idCliente: stesso ID, nessuna nuova riga', () => {
  const { api, righe } = ambiente();
  const id = ic();
  const a = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: id, movimento: spesa() });
  const b = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: id, movimento: spesa() });
  assert.equal(b.ok, true);
  assert.equal(b.doppione, true);
  assert.equal(b.id, a.id);
  assert.equal(righe().length, 5);
});

test('una richiesta fallita non viene ricordata: riprovata e corretta, scrive', () => {
  const { api, righe } = ambiente();
  const id = ic();
  assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: id, movimento: spesa({ importo: -1 }) }).ok, false);
  assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: id, movimento: spesa() }).ok, true);
  assert.equal(righe().length, 5);
});

test('idCliente mancante o strano: rifiutato', () => {
  const { api } = ambiente();
  for (const idCliente of [undefined, '', 'corto', 'con spazi dentro', 'x'.repeat(65)]) {
    assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente, movimento: spesa() }).ok, false);
  }
});

test('dati sbagliati: nessuna scrittura', () => {
  const { api, righe } = ambiente();
  const casi = [
    spesa({ sottocategoria: 'Carburante' }),           // sottocategoria di un'altra categoria
    spesa({ categoria: 'Inventata' }),
    spesa({ conto: 'Svizzera' }),
    spesa({ data: '2026-02-30' }),
    spesa({ data: '19/12/2026' }),
    spesa({ importo: 0.1 + 0.2 }),
    spesa({ importo: '42' }),
    spesa({ tipo: 'Giroconto', categoria: 'Giroconto', sottocategoria: 'Tra conti', contoDestinazione: 'Principale' }),
    spesa({ statoRimborso: 'Richiesto' }),
    spesa({ categoria: 'Rimborsabili', sottocategoria: 'Credem' }), // manca lo stato
    spesa({ tipo: 'Entrata' }),                         // Famiglia non è una categoria di Entrata
  ];
  for (const m of casi) {
    const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: m });
    assert.equal(r.ok, false, JSON.stringify(m));
    assert.ok(r.errore);
  }
  assert.equal(righe().length, 4);
});

test('giroconto valido', () => {
  const { api, riga } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa({
    tipo: 'Giroconto', categoria: 'Giroconto', sottocategoria: 'Tra conti', contoDestinazione: 'Contanti', descrizione: 'Prelievo',
  }) });
  assert.equal(r.ok, true, r.errore);
  assert.equal(riga(r.id)[5], 'Contanti');
});

test('testo che inizia con = non diventa una formula', () => {
  const { api, riga } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa({ descrizione: '=1+1', note: '+39 telefono' }) });
  assert.equal(riga(r.id)[8], "'=1+1");
  assert.equal(riga(r.id)[11], "'+39 telefono");
});

test('righe del foglio finite: se ne aggiungono, nessun errore', () => {
  const { api, righe } = ambiente();
  for (let i = 0; i < 6; i++) {
    assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa() }).ok, true);
  }
  assert.equal(righe().length, 10);
  assert.equal(new Set(righe().map((r) => r[0])).size, 10, 'nessun ID duplicato');
});

// ---------- divisione con la moglie ----------

test('spesa divisa (ho pagato io): due righe con {altro} sostituito dagli ID incrociati', () => {
  const { api, riga } = ambiente();
  const [mia, sua] = dividiConMoglie({ ...spesa({ importo: 42.31 }), data: d('2026-12-19') }, 'io');
  const conv = (m) => ({ ...m, data: '2026-12-19' });
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimenti: [conv(mia), conv(sua)] });
  assert.equal(r.ok, true, r.errore);
  assert.deepEqual(r.ids, ['M-0011', 'M-0012']);
  assert.equal(riga('M-0011')[9], 21.16);
  assert.equal(riga('M-0011')[11], 'metà mia di 42,31 € (vedi M-0012)');
  assert.deepEqual(riga('M-0012').slice(6, 8), ['Conti famiglia', 'Moglie']);
  assert.equal(riga('M-0012')[9], 21.15);
  assert.equal(riga('M-0012')[11], 'metà sua di 42,31 € (vedi M-0011)');
});

test('spesa divisa (ha pagato lei): uscita e entrata su Contanti con ID incrociati', () => {
  const { api, riga } = ambiente();
  const [mia, sua] = dividiConMoglie({ ...spesa({ importo: 30.01 }), data: d('2026-12-19') }, 'lei');
  const conv = (m) => ({ ...m, data: '2026-12-19' });
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimenti: [conv(mia), conv(sua)] });
  assert.equal(r.ok, true, r.errore);
  assert.deepEqual(riga(r.ids[0]).slice(3, 5), ['Uscita', 'Contanti']);
  assert.deepEqual(riga(r.ids[1]).slice(3, 8), ['Entrata', 'Contanti', '', 'Conti famiglia', 'Moglie']);
  assert.equal(riga(r.ids[0])[9], 15.01);
  assert.equal(riga(r.ids[1])[9], 15.01);
  assert.match(riga(r.ids[0])[11], new RegExp(`vedi ${r.ids[1]}`));
  assert.match(riga(r.ids[1])[11], new RegExp(`vedi ${r.ids[0]}`));
  // entrata Moglie su un conto diverso da Contanti: non è una divisa valida
  const r2 = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimenti: [conv(mia), { ...conv(sua), conto: 'Principale' }] });
  assert.equal(r2.ok, false);
});

test('due righe che non sono una spesa divisa: rifiutate', () => {
  const { api, righe } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimenti: [spesa(), spesa()] });
  assert.equal(r.ok, false);
  const r2 = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimenti: [spesa(), spesa(), spesa()] });
  assert.equal(r2.ok, false);
  assert.equal(righe().length, 4);
});

// ---------- rimborsi con anticipi ----------

test('rimborso che supera gli anticipi: anticipi Incassati e riga km per la differenza', () => {
  const { api, riga } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), idsDaChiudere: ['M-0008', 'M-0009'],
    movimento: { data: '2026-12-21', tipo: 'Entrata', conto: 'Principale', categoria: 'Rimborsi', sottocategoria: 'Credem', importo: 261.94 } });
  assert.equal(r.ok, true, r.errore);
  assert.equal(r.chiusi, 2);
  assert.equal(r.idKm, 'M-0012');
  assert.equal(riga('M-0011')[9], 150);
  assert.deepEqual(riga('M-0012').slice(6, 12), ['Entrate', 'Rimborsi chilometrici', 'Rimborso km Credem', 111.94, '', 'Parte eccedente del rimborso M-0011']);
  assert.equal(riga('M-0008')[10], 'Incassato');
  assert.equal(riga('M-0009')[10], 'Incassato');
});

test('rimborso inferiore agli anticipi: una riga con la nota della differenza', () => {
  const { api, riga } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), idsDaChiudere: ['M-0008'],
    movimento: { data: '2026-12-21', tipo: 'Entrata', conto: 'Principale', categoria: 'Rimborsi', sottocategoria: 'Credem', importo: 45 } });
  assert.equal(r.ok, true, r.errore);
  assert.equal(r.idKm, undefined);
  assert.equal(riga('M-0011')[11], 'Rimborso inferiore agli anticipi di 5.00 €');
});

test('anticipo inesistente o già incassato: nessuna scrittura', () => {
  const { api, righe } = ambiente();
  const m = { data: '2026-12-21', tipo: 'Entrata', conto: 'Principale', categoria: 'Rimborsi', sottocategoria: 'Credem', importo: 10 };
  assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), idsDaChiudere: ['M-9999'], movimento: m }).ok, false);
  assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), idsDaChiudere: ['M-0007'], movimento: m }).ok, false);
  assert.equal(righe().length, 4);
});

// ---------- Angoletto ----------

test('Casa vacanze / Anticipo spese con registra: anche in Angoletto, Tipo lasciato alla formula', () => {
  const { api, ang } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(),
    angoletto: { registra: true, categoria: 'Pulizie', tipoCosto: 'Variabile' },
    movimento: spesa({ categoria: 'Casa vacanze', sottocategoria: 'Anticipo spese', descrizione: 'Detersivi', importo: 30 }) });
  assert.equal(r.ok, true, r.errore);
  assert.deepEqual(r.angoletto, { ok: true });
  const prima = ang.dati[2];
  assert.equal(prima[1], 'Pulizie');
  assert.equal(prima[5], 'Da BudJet M-0011 (pagato da conto personale)');
  assert.ok(!prima[4], 'la colonna Tipo è una formula: non si scrive');
});

test('solo Angoletto: nessuna riga in Movimenti', () => {
  const { api, ang, righe } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(),
    soloAngoletto: { data: '2026-12-19', categoria: 'Lavanderia', tipoCosto: 'Variabile', descrizione: 'Lenzuola', importo: 80 } });
  assert.equal(r.ok, true, r.errore);
  assert.equal(r.id, null);
  assert.equal(righe().length, 4);
  assert.equal(ang.dati[2][1], 'Lavanderia');
});

test('Angoletto non raggiungibile: il movimento resta scritto, l\'errore torna all\'app', () => {
  const ss = new FintoSS([movimenti(), categorie(), dashboard()]);
  const api = caricaApi({ ss, proprieta: { TOKEN, ANGOLETTO_ID: 'sbagliato' } });
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(),
    angoletto: { registra: true, categoria: 'Pulizie' },
    movimento: spesa({ categoria: 'Casa vacanze', sottocategoria: 'Anticipo spese', importo: 30 }) });
  assert.equal(r.ok, true);
  assert.equal(r.angoletto.ok, false);
});

// ---------- modifica ed elimina ----------

test('modifica per ID anche dopo il riordino; ID e colonne con formule intatti', () => {
  const { api, riga, righe } = ambiente();
  // M-0007 è in fondo: dopo un inserimento il foglio si riordina e le righe cambiano posto
  api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa() });
  const r = api.post({ token: TOKEN, azione: 'modifica', idCliente: ic(), id: 'M-0007',
    movimento: spesa({ data: '2026-12-20', categoria: 'Veicoli', sottocategoria: 'Carburante', descrizione: 'Gasolio', importo: 61.5 }) });
  assert.equal(r.ok, true, r.errore);
  assert.deepEqual(riga('M-0007').slice(3, 12), ['Uscita', 'Principale', '', 'Veicoli', 'Carburante', 'Gasolio', 61.5, '', '']);
  assert.equal(righe()[0][0], 'M-0007', 'con la nuova data va in cima');
  assert.equal(righe().length, 5);
});

test('modifica con dati non validi o ID inesistente: nessuna scrittura', () => {
  const { api, riga } = ambiente();
  assert.equal(api.post({ token: TOKEN, azione: 'modifica', idCliente: ic(), id: 'M-0007', movimento: spesa({ sottocategoria: 'Salute', categoria: 'Veicoli' }) }).ok, false);
  assert.equal(api.post({ token: TOKEN, azione: 'modifica', idCliente: ic(), id: 'M-0999', movimento: spesa() }).ok, false);
  assert.equal(api.post({ token: TOKEN, azione: 'modifica', idCliente: ic(), id: 'M-0007', movimento: spesa({ note: 'vedi {altro}' }) }).ok, false);
  assert.equal(riga('M-0007')[8], 'Benzina');
});

test('elimina per ID; il doppione non cancella una seconda riga', () => {
  const { api, righe, riga } = ambiente();
  const id = ic();
  assert.equal(api.post({ token: TOKEN, azione: 'elimina', idCliente: id, id: 'M-0009' }).ok, true);
  const b = api.post({ token: TOKEN, azione: 'elimina', idCliente: id, id: 'M-0009' });
  assert.equal(b.ok, true);
  assert.equal(b.doppione, true);
  assert.equal(riga('M-0009'), undefined);
  assert.deepEqual(righe().map((r) => r[0]), ['M-0010', 'M-0008', 'M-0007']);
  assert.equal(api.post({ token: TOKEN, azione: 'elimina', idCliente: ic(), id: 'M-0009' }).ok, false);
});

test('ID presente due volte nel foglio: modifica ed elimina si rifiutano', () => {
  const { api, mov, righe } = ambiente();
  mov.dati[2][0] = 'M-0010';
  assert.match(api.post({ token: TOKEN, azione: 'elimina', idCliente: ic(), id: 'M-0010' }).errore, /2 volte/);
  assert.equal(righe().length, 4);
});

test('foglio occupato: errore, nessuna scrittura', () => {
  const ss = new FintoSS([movimenti(), categorie(), dashboard()]);
  const api = caricaApi({ ss, proprieta: { TOKEN }, lockLibero: false });
  assert.deepEqual(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa() }),
    { ok: false, errore: 'foglio occupato, riprova' });
});

test('si ricordano al massimo 300 idCliente', () => {
  const { api } = ambiente();
  for (let i = 0; i < 305; i++) api.post({ token: TOKEN, azione: 'elimina', idCliente: ic(), id: 'M-0010' });
  // solo la prima eliminazione riesce; le altre falliscono e non si ricordano
  for (let i = 0; i < 302; i++) api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), soloAngoletto: { data: '2026-12-19', categoria: 'X', importo: 1 } });
  assert.equal(Object.keys(api.props).filter((k) => k.startsWith('ic:')).length, 300);
});

// ---------- stato ----------

test('stato: numeri della Dashboard, famiglia, rimborsi, anno, categorie, ultimi, anticipi', () => {
  const { api } = ambiente();
  const s = api.get({ token: TOKEN, azione: 'stato' });
  assert.equal(s.ok, true, s.errore);
  assert.equal(s.ciclo, 'dicembre 2026');
  assert.equal(s.dal, '26/11/2026');
  assert.equal(s.cicloScelto, false);
  assert.equal(s.residuo, 508.07);
  assert.equal(s.giorni, 7);
  assert.equal(s.alGiorno, 72.58);
  assert.deepEqual(s.famiglia.map((f) => [f.nome, f.saldo]), [['Suocera', 514.74], ['Moglie', 1266.41], ['Michele', 0]]);
  assert.deepEqual(s.rimborsi.enti, [{ ente: 'First Credem', daChiedere: 0, richiesto: 305.19, daVerificare: 0 }]);
  assert.equal(s.rimborsi.totale.richiesto, 305.19);
  assert.equal(s.rimborsi.altre[0].valore, 1850.73);
  assert.deepEqual(s.situazione.map((x) => x.titolo),
    ['QUANTO POSSO SPENDERE', 'FUORI BUDGET NEL CICLO', 'LIQUIDITÀ', 'CONTI DI FAMIGLIA', 'CASA VACANZE (da Angoletto)']);
  assert.equal(s.situazione[4].voci[0].valore, -961.32);
  assert.deepEqual(s.variabili[1], { categoria: 'Veicoli', sottocategoria: 'Carburante', importo: 100 });
  assert.deepEqual(s.anno[1], { ciclo: 'dic 2026', entrate: 3705, fisse: 1317, variabili: 580, accantonate: 1538, straordinarie: 0, saldo: -580, casaVacanze: 850 });
  assert.equal(s.categorie.length, 13);
  assert.deepEqual(s.ultimi.map((m) => m.id), ['M-0010', 'M-0009', 'M-0008', 'M-0007']);
  assert.equal(s.ultimi[0].data, '2026-12-18');
  assert.deepEqual(s.anticipiAperti.map((m) => m.id), ['M-0009', 'M-0008']);
  assert.deepEqual(s.angoletto.categorie, ['Pulizie', 'Utenze']);
  assert.ok(s.descrizioni.includes('Farmacia'));
});

test('stato: azione sconosciuta', () => {
  const { api } = ambiente();
  assert.deepEqual(api.get({ token: TOKEN, azione: 'boh' }), { ok: false, errore: 'azione sconosciuta' });
});

// ---------- dopo la revisione ----------

test('errore dopo la scrittura: ok con avviso, e il nuovo tentativo non scrive di nuovo', () => {
  const { api, mov, righe } = ambiente();
  mov.guastoOrdinamento = true;
  const id = ic();
  const a = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: id, movimento: spesa() });
  assert.equal(a.ok, true);
  assert.match(a.avvisi.join(), /riordino/);
  mov.guastoOrdinamento = false;
  const b = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: id, movimento: spesa() });
  assert.equal(b.doppione, true);
  assert.equal(b.id, a.id);
  assert.equal(righe().length, 5);
});

test('proprietà dello script guaste: il movimento è scritto, l\'avviso torna all\'app', () => {
  const ss = new FintoSS([movimenti(), categorie(), dashboard()]);
  const api = caricaApi({ ss, proprieta: { TOKEN }, guastoProprieta: () => true });
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa() });
  assert.equal(r.ok, true);
  assert.equal(r.id, 'M-0011');
  assert.match(r.avvisi.join(), /idCliente non ricordato/);
});

test('stesso idCliente per un\'altra azione: rifiutato', () => {
  const { api } = ambiente();
  const id = ic();
  assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: id, movimento: spesa() }).ok, true);
  const r = api.post({ token: TOKEN, azione: 'elimina', idCliente: id, id: 'M-0010' });
  assert.equal(r.ok, false);
  assert.match(r.errore, /altra azione/);
});

test('doppione di un rimborso: stessa risposta, eccedenza compresa', () => {
  const { api } = ambiente();
  const id = ic();
  const corpo = { token: TOKEN, azione: 'aggiungi', idCliente: id, idsDaChiudere: ['M-0008'],
    movimento: { data: '2026-12-21', tipo: 'Entrata', conto: 'Principale', categoria: 'Rimborsi', sottocategoria: 'Credem', importo: 60 } };
  const a = api.post(corpo);
  const b = api.post(corpo);
  assert.equal(b.doppione, true);
  assert.deepEqual([b.id, b.idKm, b.eccedenza], [a.id, a.idKm, a.eccedenza]);
});

test('anticipi ripetuti nella richiesta contano una volta sola', () => {
  const { api, riga } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), idsDaChiudere: ['M-0008', 'M-0008'],
    movimento: { data: '2026-12-21', tipo: 'Entrata', conto: 'Principale', categoria: 'Rimborsi', sottocategoria: 'Credem', importo: 60 } });
  assert.equal(r.ok, true, r.errore);
  assert.equal(riga(r.id)[9], 50);
  assert.equal(r.eccedenza, 10);
  assert.equal(r.chiusi, 1);
});

test('token non stringa e corpi strani: rifiutati', () => {
  const { api } = ambiente();
  for (const token of [['x'], 12345, { a: 1 }, null]) {
    assert.equal(api.post({ token, azione: 'stato' }).errore, 'non autorizzato');
  }
  assert.equal(api.post('5').errore, 'richiesta non valida');
  assert.equal(api.post('[]').errore, 'richiesta non valida');
  assert.equal(api.post('null').errore, 'richiesta non valida');
});

test('stato anche via POST, con il token nel corpo', () => {
  const { api } = ambiente();
  const s = api.post({ token: TOKEN, azione: 'stato' });
  assert.equal(s.ok, true);
  assert.equal(s.residuo, 508.07);
  assert.deepEqual(s.avvisi, []);
});

test('solo Angoletto con dati non validi: nessuna scrittura', () => {
  const { api, ang } = ambiente();
  const prima = ang.getLastRow();
  for (const a of [{ data: 'ieri', importo: 5 }, { data: '2026-12-19', importo: 0 }, { data: '2026-12-19', importo: 1.234 },
    { data: '2026-12-19', importo: 5, descrizione: 'x'.repeat(501) }]) {
    assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), soloAngoletto: { categoria: 'Pulizie', ...a } }).ok, false);
  }
  assert.equal(ang.getLastRow(), prima);
});

test('testi che il foglio trasformerebbe (formula, data, numero, vero/falso) restano testo', () => {
  const { api, riga } = ambiente();
  const casi = { '=SOMMA(1)': "'=SOMMA(1)", '10/12': "'10/12", '0012': "'0012", '1,5': "'1,5", 'vero': "'vero", 'Coop 10/12': 'Coop 10/12' };
  for (const [testo, atteso] of Object.entries(casi)) {
    const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa({ descrizione: testo }) });
    assert.equal(riga(r.id)[8], atteso);
  }
});

test('apostrofo solo all\'inizio della cella, mai in mezzo (riga km, Angoletto)', () => {
  const { api, riga, ang } = ambiente();
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), idsDaChiudere: ['M-0008'],
    movimento: { data: '2026-12-21', tipo: 'Entrata', conto: 'Principale', categoria: 'Rimborsi', sottocategoria: 'Credem', importo: 60, descrizione: '=x' } });
  assert.equal(riga(r.id)[8], "'=x");
  assert.equal(riga(r.idKm)[8], 'Rimborso km Credem · =x');
  api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), angoletto: { registra: true, categoria: 'Pulizie' },
    movimento: spesa({ categoria: 'Casa vacanze', sottocategoria: 'Anticipo spese', importo: 3, note: '-sconto' }) });
  assert.match(ang.dati[2][5], /^Da BudJet M-\d+ \(pagato da conto personale\) · -sconto$/);
});

test('{altro} in un movimento singolo: rifiutato', () => {
  const { api, righe } = ambiente();
  assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa({ note: 'vedi {altro}' }) }).ok, false);
  assert.equal(righe().length, 4);
});

test('l\'ID di un movimento eliminato non si riusa', () => {
  const { api, controllaFoglio } = ambiente();
  const a = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa() });
  assert.equal(a.id, 'M-0011');
  assert.equal(api.post({ token: TOKEN, azione: 'elimina', idCliente: ic(), id: 'M-0011' }).ok, true);
  assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa() }).id, 'M-0012');
  // anche se l'ultimo era stato scritto da altri (script vecchio) e poi eliminato
  assert.equal(api.post({ token: TOKEN, azione: 'elimina', idCliente: ic(), id: 'M-0012' }).ok, true);
  assert.equal(api.post({ token: TOKEN, azione: 'elimina', idCliente: ic(), id: 'M-0010' }).ok, true);
  assert.equal(api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa() }).id, 'M-0013');
  controllaFoglio();
});

test('dopo una serie di operazioni il foglio è pulito', () => {
  const { api, controllaFoglio } = ambiente();
  const [mia, sua] = dividiConMoglie({ ...spesa({ importo: 9.99 }), data: d('2026-12-02') }, 'io');
  api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimenti: [{ ...mia, data: '2026-12-02' }, { ...sua, data: '2026-12-02' }] });
  api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa({ data: '2026-11-30' }) });
  api.post({ token: TOKEN, azione: 'modifica', idCliente: ic(), id: 'M-0010', movimento: spesa({ data: '2026-11-01' }) });
  api.post({ token: TOKEN, azione: 'elimina', idCliente: ic(), id: 'M-0008' });
  api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), idsDaChiudere: ['M-0009'],
    movimento: { data: '2026-12-21', tipo: 'Entrata', conto: 'Principale', categoria: 'Rimborsi', sottocategoria: 'Credem', importo: 120 } });
  controllaFoglio();
});

// ---------- Pagina Angoletto (azione 'angoletto', libreria dello script dell'Angoletto) ----------

test('angoletto: dati della libreria dal foglio ANGOLETTO_ID, anno passato solo se valido', () => {
  const chiamate = [];
  const libreria = { cruscottoPerBudjet: (id, anno) => { chiamate.push([id, anno]); return { anno: anno || 2026, anni: [2025, 2026], meseCorrente: { nome: 'dicembre 2026', t: { inc: 1, spe: 2, ris: -1 } } }; } };
  const { api } = ambiente({ libreria });
  const r = api.post({ token: TOKEN, azione: 'angoletto' });
  assert.equal(r.ok, true);
  assert.equal(r.meseCorrente.nome, 'dicembre 2026');
  assert.equal(api.post({ token: TOKEN, azione: 'angoletto', anno: 2025 }).anno, 2025);
  api.get({ token: TOKEN, azione: 'angoletto', anno: '2025; x' });
  assert.deepEqual(chiamate, [[ANG, null], [ANG, 2025], [ANG, null]]);
});

test('angoletto: token errato, nessuna chiamata; errore della libreria restituito all\'app', () => {
  let chiamata = false;
  const { api } = ambiente({ libreria: { cruscottoPerBudjet: () => { chiamata = true; throw new Error('foglio non trovato'); } } });
  assert.deepEqual(api.post({ token: 'sbagliato', azione: 'angoletto' }), { ok: false, errore: 'non autorizzato' });
  assert.equal(chiamata, false);
  assert.deepEqual(api.post({ token: TOKEN, azione: 'angoletto' }), { ok: false, errore: 'foglio non trovato' });
});

test('angoletto: ANGOLETTO_ID mancante o anno fuori misura', () => {
  const chiamate = [];
  const libreria = { cruscottoPerBudjet: (id, anno) => { chiamate.push(anno); return {}; } };
  const senza = caricaApi({ ss: new FintoSS([movimenti(), categorie(), dashboard()]), proprieta: { TOKEN }, libreria });
  assert.deepEqual(senza.post({ token: TOKEN, azione: 'angoletto' }), { ok: false, errore: 'ANGOLETTO_ID mancante nelle proprietà dello script' });
  const { api } = ambiente({ libreria });
  api.post({ token: TOKEN, azione: 'angoletto', anno: '0000' });
  api.post({ token: TOKEN, azione: 'angoletto', anno: 2027 });
  assert.deepEqual(chiamate, [null, 2027]);
});

// ---------- carte di credito ----------

test('carte: spesa, addebito, modifica ed eliminazione', () => {
  const { api, riga, controllaFoglio } = ambiente();
  const invia = (azione, dati) => api.post({ token: TOKEN, azione, idCliente: ic(), ...dati });
  for (const carta of ['Amex', 'Ego C', 'Ego B']) {
    const s = invia('aggiungi', { movimento: spesa({ conto: carta }) });
    assert.equal(s.ok, true, s.errore);
    assert.deepEqual(riga(s.id).slice(3, 6), ['Uscita', carta, '']);
    const g = invia('aggiungi', { movimento: spesa({ tipo: 'Giroconto', categoria: 'Giroconto', sottocategoria: 'Tra conti', contoDestinazione: carta }) });
    assert.equal(g.ok, true, g.errore);
    assert.deepEqual(riga(g.id).slice(3, 6), ['Giroconto', 'Principale', carta]);
    assert.equal(invia('modifica', { id: s.id, movimento: spesa({ conto: carta, importo: 5 }) }).ok, true);
    assert.equal(riga(s.id)[9], 5);
    assert.equal(invia('elimina', { id: s.id }).ok, true);
    assert.equal(riga(s.id), undefined);
  }
  controllaFoglio();
});

test('carte: spesa divisa, entrambe le metà sulla carta', () => {
  const { api, riga } = ambiente();
  const righe = dividiConMoglie({ ...spesa({ importo: 42.31, conto: 'Amex' }), data: d('2026-12-19') }, 'io');
  const r = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimenti: righe.map((m) => ({ ...m, data: '2026-12-19' })) });
  assert.equal(r.ok, true, r.errore);
  assert.deepEqual(r.ids.map((id) => riga(id)[4]), ['Amex', 'Amex']);
  assert.deepEqual(r.ids.map((id) => riga(id)[9]), [21.16, 21.15]);
});

test('conto sconosciuto rifiutato, di partenza o di arrivo; elenco dei conti uguale nell\'app e nell\'API', () => {
  const { api, righe } = ambiente();
  const a = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa({ conto: 'Visa' }) });
  assert.match(a.errore, /Conto sconosciuto: Visa/);
  const b = api.post({ token: TOKEN, azione: 'aggiungi', idCliente: ic(), movimento: spesa({
    tipo: 'Giroconto', categoria: 'Giroconto', sottocategoria: 'Tra conti', contoDestinazione: 'Visa' }) });
  assert.match(b.errore, /destinazione sconosciuto: Visa/);
  assert.equal(righe().length, 4);
  assert.deepEqual(JSON.parse(JSON.stringify(api.get({ token: TOKEN, azione: 'stato' }).conti)), CONTI);
});
