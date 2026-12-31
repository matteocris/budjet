// BudJet – logica pura (nessun accesso a rete, foglio o pagina).
// Le stesse regole del foglio BudJet 2.0: ciclo dal 26 al 25, sottocategorie
// vincolate alla categoria, divisione delle spese solo con la moglie.

export const GIORNO_INIZIO_CICLO = 26;
export const TIPI = ['Uscita', 'Entrata', 'Giroconto'];
// Le ultime tre sono carte di credito: saldo zero o negativo. L'addebito dell'estratto conto è un
// giroconto dal Principale alla carta. Stesso elenco e ordine in apps-script/Api.gs.
export const CONTI = ['Principale', 'Secondario', 'Contanti', 'Amex', 'Ego C', 'Ego B'];
export const STATI_RIMBORSO = ['Da chiedere', 'Richiesto', 'Incassato', 'Da verificare'];

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNO_MS = 24 * 60 * 60 * 1000;

function dataValida(x) {
  return x instanceof Date && !Number.isNaN(x.getTime());
}

// Mezzanotte UTC dello stesso giorno di calendario: serve a contare i giorni
// senza errori quando cambia l'ora legale.
function giornoUtc(x) {
  return Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
}

// Il ciclo prende il nome del mese in cui finisce:
// dal 26 di un mese al 25 del mese successivo.
export function cicloDi(data, giornoInizio = GIORNO_INIZIO_CICLO) {
  if (!dataValida(data)) throw new Error('cicloDi: data non valida');
  let anno = data.getFullYear();
  let mese = data.getMonth(); // mese in cui finisce il ciclo (0-11)
  if (data.getDate() >= giornoInizio) {
    mese += 1;
    if (mese === 12) { mese = 0; anno += 1; }
  }
  const dal = new Date(anno, mese - 1, giornoInizio);
  const al = new Date(anno, mese, giornoInizio - 1);
  return {
    nome: `${MESI[mese]} ${anno}`,
    breve: `${MESI[mese].slice(0, 3)} ${anno}`,
    mese: mese + 1,
    anno,
    dal,
    al,
  };
}

// Giorni che mancano alla fine del ciclo (il 25 vale 0).
export function giorniAlFine(data, giornoInizio = GIORNO_INIZIO_CICLO) {
  const { al } = cicloDi(data, giornoInizio);
  return Math.round((giornoUtc(al) - giornoUtc(data)) / GIORNO_MS);
}

// Sottocategorie di una categoria, nell'ordine della scheda Categorie.
// Se si passa il tipo, tiene solo le righe di quel tipo.
export function sottocategorieDi(categoria, categorie, tipo) {
  const viste = new Set();
  const risultato = [];
  for (const r of categorie) {
    if (r.categoria !== categoria) continue;
    if (tipo && r.tipo !== tipo) continue;
    if (viste.has(r.sottocategoria)) continue;
    viste.add(r.sottocategoria);
    risultato.push(r.sottocategoria);
  }
  return risultato;
}

// Importi come li scrive il foglio: 1.538,16 €
export function formatEuro(n) {
  const c = Math.round(Math.abs(n) * 100);
  const segno = n < 0 && c > 0 ? '-' : '';
  const [intero, decimali] = (c / 100).toFixed(2).split('.');
  return `${segno}${intero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${decimali} €`;
}

function centesimi(n) {
  return Math.round(n * 100);
}

// Importo positivo, finito, con al massimo due decimali esatti
// (0.1 + 0.2 = 0.30000000000000004 non passa: l'app deve arrotondare prima).
export function importoValido(n) {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 1e9
    && centesimi(n) / 100 === n;
}

// Restituisce l'elenco degli errori; vuoto se il movimento si può scrivere.
export function validaMovimento(m, categorie, opzioni = {}) {
  const conti = opzioni.conti || CONTI;
  const errori = [];

  if (!dataValida(m.data)) errori.push('Data mancante o non valida');

  if (!TIPI.includes(m.tipo)) {
    errori.push(`Tipo non valido: ${m.tipo || '(vuoto)'}`);
  }

  if (typeof m.importo !== 'number' || !Number.isFinite(m.importo) || m.importo <= 0) {
    errori.push('Importo mancante o non positivo');
  } else if (!importoValido(m.importo)) {
    errori.push('Importo con più di due decimali o troppo grande');
  }

  if (!m.conto) errori.push('Conto mancante');
  else if (!conti.includes(m.conto)) errori.push(`Conto sconosciuto: ${m.conto}`);

  if (m.tipo === 'Giroconto') {
    if (!m.contoDestinazione) errori.push('Conto di destinazione mancante');
    else if (!conti.includes(m.contoDestinazione)) errori.push(`Conto di destinazione sconosciuto: ${m.contoDestinazione}`);
    else if (m.contoDestinazione === m.conto) errori.push('Conto di destinazione uguale al conto di partenza');
  } else if (m.contoDestinazione) {
    errori.push('Il conto di destinazione vale solo per i giroconti');
  }

  if (TIPI.includes(m.tipo)) {
    const delTipo = categorie.filter((r) => r.tipo === m.tipo);
    if (!delTipo.some((r) => r.categoria === m.categoria)) {
      errori.push(`Categoria non valida per ${m.tipo}: ${m.categoria || '(vuota)'}`);
    } else if (!sottocategorieDi(m.categoria, delTipo).includes(m.sottocategoria)) {
      errori.push(`La sottocategoria "${m.sottocategoria || ''}" non appartiene a ${m.categoria}`);
    }
  }

  if (m.categoria === 'Rimborsabili') {
    if (!STATI_RIMBORSO.includes(m.statoRimborso)) errori.push('Stato rimborso mancante o non valido');
  } else if (m.statoRimborso) {
    errori.push('Lo stato rimborso vale solo per i Rimborsabili');
  }

  return errori;
}

// Divide una spesa con la moglie.
// pagato 'io': due righe sullo stesso conto, come la web app di oggi
//   (es. M-0413/M-0414): la mia metà nella categoria scelta, la sua in
//   Conti famiglia/Moglie. Il centesimo dispari va alla mia metà.
//   Nelle note "{altro}" va sostituito con l'ID dell'altra riga da chi
//   scrive nel foglio (l'ID si conosce solo lì).
// pagato 'lei': come la web app di oggi (deciso il 20/12/2026, rivedendo il 18/12): due righe su
//   Contanti, la mia metà come uscita nella categoria scelta ed entrata di pari importo in
//   Conti famiglia/Moglie. I contanti non cambiano; il saldo Moglie segna che le devo la mia metà
//   (si compensa con Tricount).
export function dividiConMoglie(m, pagato) {
  if (pagato !== 'io' && pagato !== 'lei') throw new Error(`dividiConMoglie: chi ha pagato? ${pagato}`);
  if (m.tipo !== 'Uscita') throw new Error('dividiConMoglie: si dividono solo le uscite');
  if (m.categoria === 'Conti famiglia') throw new Error('dividiConMoglie: la spesa è già in Conti famiglia');
  if (!importoValido(m.importo) || m.importo < 0.02) throw new Error('dividiConMoglie: importo non valido');

  const totale = centesimi(m.importo);
  const mia = Math.ceil(totale / 2);
  const sua = totale - mia;
  const coda = m.note ? `. ${m.note}` : '';
  const tot = formatEuro(totale / 100);

  if (pagato === 'lei') {
    return [
      { ...m, data: new Date(m.data), conto: 'Contanti', contoDestinazione: '', importo: mia / 100,
        note: `pagata da mia moglie, metà mia di ${tot} (vedi {altro})${coda}` },
      {
        ...m,
        data: new Date(m.data),
        tipo: 'Entrata',
        conto: 'Contanti',
        contoDestinazione: '',
        categoria: 'Conti famiglia',
        sottocategoria: 'Moglie',
        statoRimborso: '',
        importo: mia / 100,
        note: `pagata da lei: la mia metà di ${tot}, non passata dal portafoglio (vedi {altro})${coda}`,
      },
    ];
  }
  return [
    { ...m, data: new Date(m.data), importo: mia / 100, note: `metà mia di ${tot} (vedi {altro})${coda}` },
    {
      ...m,
      data: new Date(m.data),
      categoria: 'Conti famiglia',
      sottocategoria: 'Moglie',
      statoRimborso: '',
      importo: sua / 100,
      note: `metà sua di ${tot} (vedi {altro})${coda}`,
    },
  ];
}
