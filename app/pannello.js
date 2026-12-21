// BudJet – pannello per registrare, modificare ed eliminare un movimento (Compito 5).
// Le funzioni pure (premiTasto, preparaInvio, categorieRapide…) si provano con node --test;
// apriPannello() disegna il pannello dal basso e passa allo store ciò che preparaInvio restituisce.

import { CONTI, STATI_RIMBORSO, dividiConMoglie, formatEuro, sottocategorieDi, validaMovimento } from './logic.js?v=202612211214';
import { el } from './dom.js?v=202612211214';
import { nuovoIdCliente } from './store.js?v=202612211214';

export const TIPI_PANNELLO = [
  { v: 'Uscita', nome: 'Uscita' },
  { v: 'Entrata', nome: 'Entrata' },
  { v: 'Giroconto', nome: 'Giroconto' },
  { v: 'CasaVacanze', nome: 'Casa vac.' },
];
// Come la web app di oggi: queste categorie non si dividono con la moglie.
export const NON_DIVISIBILI = ['Conti famiglia', 'Rimborsabili', 'Casa vacanze'];
const CASA_CAT = 'Casa vacanze';
const CASA_SOTTO = 'Anticipo spese';
const MAX_CIFRE_INTERE = 7;
const QUANTE_RAPIDE = 6;
const CHIAVE_USO = 'budjet.uso';
const MAX_TESTO = 500; // come MAX_TESTO in Api.gs

// ---------- importo dal tastierino ----------

// Testo dell'importo dopo un tasto: cifre, una virgola, al massimo due decimali.
export function premiTasto(testo, tasto) {
  const t = String(testo || '');
  if (tasto === 'canc') return t.slice(0, -1);
  if (tasto === ',') return t.includes(',') ? t : `${t || '0'},`;
  if (!/^\d$/.test(tasto)) return t;
  const [intera, decimali] = t.split(',');
  if (decimali !== undefined) return decimali.length >= 2 ? t : t + tasto;
  if (intera === '0') return tasto; // niente zeri davanti
  if (intera.length >= MAX_CIFRE_INTERE) return t;
  return t + tasto;
}

// "12,5" → 12.5; null se vuoto o zero.
export function importoDaTesto(testo) {
  const t = String(testo || '');
  if (!/^\d+(,\d{0,2})?$/.test(t)) return null;
  const n = Math.round(Number(t.replace(',', '.')) * 100) / 100;
  return n > 0 ? n : null;
}

export function testoDaImporto(n) {
  if (typeof n !== 'number' || !(n > 0)) return '';
  return n.toFixed(2).replace('.', ',').replace(/,00$/, '');
}

// Come appare sopra il tastierino: "1.234,5 €"
export function importoInVista(testo) {
  const t = String(testo || '');
  if (!t) return '0 €';
  const [intera, decimali] = t.split(',');
  const conPunti = intera.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${conPunti}${decimali !== undefined ? ',' + decimali : ''} €`;
}

// ---------- date ----------

export function isoDi(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// "2026-12-20" → data locale; null se non è un giorno vero.
export function dataDaIso(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

// ---------- modulo (ciò che il pannello sta compilando) ----------

export function nuovoModulo({ oggi = new Date(), conti = CONTI } = {}) {
  return {
    modo: 'nuovo',
    id: null,
    tipo: 'Uscita',
    testoImporto: '',
    conto: conti.includes('Principale') ? 'Principale' : conti[0],
    contoDestinazione: '',
    categoria: '',
    sottocategoria: '',
    data: isoDi(oggi),
    descrizione: '',
    note: '',
    statoRimborso: '',
    dividi: '', // '' | 'io' (ho pagato io) | 'lei' (ha pagato lei)
    idsDaChiudere: [],
    angoletto: { registra: true, categoria: '' },
    pagataDa: 'casa', // Casa vac.: 'casa' = dal conto della casa vacanze (solo Angoletto), 'mio' = dal mio conto
  };
}

export function moduloDaMovimento(m) {
  return {
    ...nuovoModulo(),
    modo: 'modifica',
    id: m.id,
    tipo: m.tipo,
    testoImporto: testoDaImporto(Number(m.importo)),
    conto: m.conto || 'Principale',
    contoDestinazione: m.contoDestinazione || '',
    categoria: m.categoria || '',
    sottocategoria: m.sottocategoria || '',
    data: m.data || '',
    descrizione: m.descrizione || '',
    note: m.note || '',
    statoRimborso: m.statoRimborso || '',
  };
}

function categorieDelTipo(categorie, tipo) {
  const viste = [];
  for (const r of categorie) if (r.tipo === tipo && !viste.includes(r.categoria)) viste.push(r.categoria);
  return viste;
}

// Cambiando tipo si azzera tutto ciò che dipende dal tipo. Se il tipo ha una sola categoria
// (es. Giroconto → Tra conti) la si sceglie da sola.
export function impostaTipo(mod, tipo, categorie = [], conti = CONTI) {
  const n = { ...mod, tipo, categoria: '', sottocategoria: '', statoRimborso: '', dividi: '', idsDaChiudere: [] };
  n.contoDestinazione = tipo === 'Giroconto' ? conti.find((c) => c !== n.conto) || '' : '';
  if (tipo === 'CasaVacanze') return n;
  const cats = categorieDelTipo(categorie, tipo);
  return cats.length === 1 ? impostaCategoria(n, cats[0], categorie) : n;
}

export function impostaCategoria(mod, categoria, categorie = []) {
  if (categoria === mod.categoria) return mod; // ritoccare la stessa categoria non azzera la sottocategoria
  const sotto = sottocategorieDi(categoria, categorie, mod.tipo);
  const n = { ...mod, categoria, sottocategoria: sotto.length === 1 ? sotto[0] : '', idsDaChiudere: [] };
  n.statoRimborso = categoria === 'Rimborsabili' ? (STATI_RIMBORSO.includes(mod.statoRimborso) ? mod.statoRimborso : 'Da chiedere') : '';
  if (!divisibile(n)) n.dividi = '';
  return n;
}

export function impostaSottocategoria(mod, sottocategoria) {
  return { ...mod, sottocategoria, idsDaChiudere: [] };
}

// Il conto di partenza di un giroconto non può essere anche quello di arrivo.
export function impostaConto(mod, conto, conti = CONTI) {
  const n = { ...mod, conto };
  if (n.tipo === 'Giroconto' && n.contoDestinazione === conto) n.contoDestinazione = conti.find((c) => c !== conto) || '';
  return n;
}

export function divisibile(mod) {
  return mod.modo === 'nuovo' && mod.tipo === 'Uscita' && !!mod.categoria && !NON_DIVISIBILI.includes(mod.categoria);
}

export function eRimborso(mod) {
  return mod.modo === 'nuovo' && mod.tipo === 'Entrata' && mod.categoria === 'Rimborsi' && !!mod.sottocategoria;
}

// Spesa per la casa vacanze pagata dal mio conto: si registra in BudJet e, se voglio, anche in Angoletto.
export function eAnticipoCasa(mod) {
  if (mod.modo !== 'nuovo') return false;
  if (mod.tipo === 'CasaVacanze') return mod.pagataDa === 'mio';
  return mod.tipo === 'Uscita' && mod.categoria === CASA_CAT && mod.sottocategoria === CASA_SOTTO;
}

export function soloAngoletto(mod) {
  return mod.modo === 'nuovo' && mod.tipo === 'CasaVacanze' && mod.pagataDa === 'casa';
}

// ---------- categorie rapide e ricerca ----------

// Le categorie più usate di quel tipo: prima quelle registrate da questo telefono, poi quelle
// degli ultimi movimenti del foglio, poi l'ordine della scheda Categorie.
export function categorieRapide(stato, tipo, uso = {}, quante = QUANTE_RAPIDE) {
  const tutte = categorieDelTipo((stato && stato.categorie) || [], tipo);
  const punti = new Map(tutte.map((c) => [c, 0]));
  for (const m of (stato && stato.ultimi) || []) {
    if (m.tipo === tipo && punti.has(m.categoria)) punti.set(m.categoria, punti.get(m.categoria) + 1);
  }
  for (const [chiave, n] of Object.entries(uso || {})) {
    const [t, c] = chiave.split('|');
    if (t === tipo && punti.has(c)) punti.set(c, punti.get(c) + 3 * (Number(n) || 0));
  }
  return [...tutte].sort((a, b) => punti.get(b) - punti.get(a) || tutte.indexOf(a) - tutte.indexOf(b)).slice(0, quante);
}

export function aggiornaUso(uso, tipo, categoria) {
  const k = `${tipo}|${categoria}`;
  return { ...(uso || {}), [k]: (Number((uso || {})[k]) || 0) + 1 };
}

function semplice(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// "Tutte…": tutte le coppie categoria › sottocategoria del tipo, raggruppate per categoria,
// filtrate dal testo cercato (senza badare a maiuscole e accenti).
export function cercaVoci(categorie, tipo, testo = '') {
  const parole = semplice(testo).split(/\s+/).filter(Boolean);
  const gruppi = [];
  for (const categoria of categorieDelTipo(categorie, tipo)) {
    const voci = sottocategorieDi(categoria, categorie, tipo)
      .filter((s) => parole.every((p) => semplice(`${categoria} ${s}`).includes(p)));
    if (voci.length) gruppi.push({ categoria, voci });
  }
  return gruppi;
}

// ---------- rimborsi ----------

// Anticipi ancora aperti dell'ente (stessa sottocategoria), esclusi quelli che un rimborso
// ancora in coda sta già chiudendo.
export function anticipiDellEnte(stato, ente, coda = []) {
  const inChiusura = new Set(coda.flatMap((op) => (op.dati && op.dati.idsDaChiudere) || []));
  return ((stato && stato.anticipiAperti) || [])
    .filter((a) => a.sottocategoria === ente && !inChiusura.has(a.id));
}

export function riepilogoRimborso(anticipi, ids, ricevuto) {
  const tot = Math.round(anticipi.filter((a) => ids.includes(a.id)).reduce((s, a) => s + (Number(a.importo) || 0), 0) * 100) / 100;
  if (!tot) return '';
  let t = `Anticipi spuntati: ${formatEuro(tot)}`;
  if (ricevuto > tot + 0.004) t += ` · la differenza di ${formatEuro(ricevuto - tot)} va come rimborso chilometrico`;
  else if (ricevuto > 0 && ricevuto < tot - 0.004) t += ` · attenzione: il rimborso è inferiore di ${formatEuro(tot - ricevuto)}`;
  return t;
}

// ---------- invio ----------

function movimentoJson(m) {
  return { ...m, data: isoDi(m.data) };
}

// Da ciò che è nel pannello a ciò che va allo store.
// Restituisce {errori, azione, dati, riepilogo}: Registra resta spento finché errori non è vuoto.
export function preparaInvio(mod, stato, coda = []) {
  const categorie = (stato && stato.categorie) || [];
  const conti = (stato && stato.conti) || CONTI;
  const importo = importoDaTesto(mod.testoImporto);
  const data = dataDaIso(mod.data);
  const descrizione = String(mod.descrizione || '').trim();
  const note = String(mod.note || '').trim();
  const esito = (errori, azione = null, dati = null, riepilogo = '') => ({ errori, azione, dati, riepilogo });

  if (!categorie.length && !soloAngoletto(mod)) return esito(['Aspetto le categorie dal foglio…']);
  if (!importo) return esito(['Scrivi l\'importo']);

  // Costo pagato dal conto della casa vacanze: va solo in Angoletto.
  if (soloAngoletto(mod)) {
    const tipi = (stato && stato.angoletto && stato.angoletto.tipi) || {};
    if (!data) return esito(['Scegli la data']);
    if (!mod.angoletto.categoria) return esito(['Scegli la categoria di Angoletto']);
    return esito([], 'aggiungi', {
      soloAngoletto: {
        data: isoDi(data), importo, descrizione, note,
        categoria: mod.angoletto.categoria, tipoCosto: tipi[mod.angoletto.categoria] || 'Variabile',
      },
    }, 'Va solo in Angoletto: non tocca i conti di BudJet.');
  }

  const tipo = mod.tipo === 'CasaVacanze' ? 'Uscita' : mod.tipo;
  const categoria = mod.tipo === 'CasaVacanze' ? CASA_CAT : mod.categoria;
  const sottocategoria = mod.tipo === 'CasaVacanze' ? CASA_SOTTO : mod.sottocategoria;
  if (tipo !== 'Giroconto' && !categoria) return esito(['Scegli la categoria']);
  if (categoria && !sottocategoria) return esito(['Scegli la sottocategoria']);

  const m = {
    data, tipo, conto: mod.conto,
    contoDestinazione: tipo === 'Giroconto' ? mod.contoDestinazione : '',
    categoria, sottocategoria, descrizione, importo,
    statoRimborso: categoria === 'Rimborsabili' ? mod.statoRimborso : '',
    note,
  };
  const errori = validaMovimento(m, categorie, { conti });
  if (errori.length) return esito(errori);
  // Il foglio accetta al massimo 500 caratteri; la divisione aggiunge "metà mia di … (vedi M-…)".
  if (descrizione.length > MAX_TESTO || note.length + (mod.dividi ? 60 : 0) > MAX_TESTO) return esito(['Descrizione o note troppo lunghe']);

  if (mod.modo === 'modifica') return esito([], 'modifica', { id: mod.id, movimento: movimentoJson(m) });

  const dati = {};
  let riepilogo = '';
  if (mod.dividi && divisibile({ ...mod, tipo, categoria })) {
    if (importo < 0.02) return esito(['Importo troppo piccolo da dividere']);
    const righe = dividiConMoglie(m, mod.dividi);
    const mia = formatEuro(righe[0].importo);
    if (mod.dividi === 'io') {
      dati.movimenti = righe.map(movimentoJson);
      riepilogo = `Tua metà ${mia} in ${categoria}, sua metà ${formatEuro(righe[1].importo)} in Conti famiglia · Moglie, tutte e due dal conto ${m.conto}.`;
    } else {
      dati.movimenti = righe.map(movimentoJson);
      riepilogo = `Su Contanti: tua metà ${mia} come spesa in ${categoria} e la stessa cifra come entrata da Conti famiglia · Moglie. I contanti non cambiano; la compensi con Tricount.`;
    }
  } else {
    dati.movimento = movimentoJson(m);
  }

  if (eRimborso(mod) && mod.idsDaChiudere.length) {
    // Solo gli anticipi ancora aperti: uno chiuso nel frattempo farebbe rifiutare tutto il rimborso.
    const aperti = anticipiDellEnte(stato, sottocategoria, coda);
    const ids = [...new Set(mod.idsDaChiudere)].filter((id) => aperti.some((a) => a.id === id));
    if (ids.length) {
      dati.idsDaChiudere = ids;
      riepilogo = riepilogoRimborso(aperti, ids, importo);
    }
  }

  if (eAnticipoCasa({ ...mod, tipo: mod.tipo, categoria, sottocategoria })) {
    const registra = mod.tipo === 'CasaVacanze' || mod.angoletto.registra;
    if (registra && !mod.angoletto.categoria) return esito(['Scegli la categoria di Angoletto']);
    const tipi = (stato && stato.angoletto && stato.angoletto.tipi) || {};
    dati.angoletto = { registra, categoria: mod.angoletto.categoria, tipoCosto: tipi[mod.angoletto.categoria] || 'Variabile' };
  }

  return esito([], 'aggiungi', dati, riepilogo);
}

// ---------- righe collegate ----------

// Cosa l'utente deve sapere prima di eliminare (o modificare) un movimento: il foglio non
// aggiorna da solo le righe collegate né Angoletto.
export function avvisiCollegati(m, ultimi = []) {
  const avvisi = [];
  const note = String(m.note || '');
  const altra = note.match(/\(vedi (M-\d+|\{altro\})\)/);
  if (altra) avvisi.push(`È metà di una spesa divisa: l'altra metà${altra[1].startsWith('M-') ? ` (${altra[1]})` : ''} non cambia. Se serve, modificala a parte.`);
  const parte = note.match(/Parte eccedente del rimborso (M-\d+)/);
  if (parte) avvisi.push(`È la parte chilometrica del rimborso ${parte[1]}, che non cambia.`);
  if (m.tipo === 'Entrata' && m.categoria === 'Rimborsi') {
    const km = ultimi.filter((x) => String(x.note || '').includes(`Parte eccedente del rimborso ${m.id}`)).map((x) => x.id);
    avvisi.push(`Gli anticipi chiusi da questo rimborso restano "Incassato"${km.length ? ` e il rimborso chilometrico ${km.join(', ')} resta` : ''}.`);
  }
  if (m.categoria === CASA_CAT) avvisi.push('Se è registrata anche in Angoletto, va cambiata anche lì.');
  return avvisi;
}

// ---------- pagina ----------

function leggiUso() {
  try { return JSON.parse(localStorage.getItem(CHIAVE_USO) || '{}') || {}; } catch { return {}; }
}

function scriviUso(uso) {
  try { localStorage.setItem(CHIAVE_USO, JSON.stringify(uso)); } catch { /* solo una comodità: si può perdere */ }
}

// Pannello dal basso. movimento: quello da modificare (dalla lista), o null per uno nuovo.
// leggiVista: funzione che dà la vista attuale dello store (categorie, anticipi…).
export function apriPannello({ store, leggiVista, movimento = null, avviso, quandoChiuso = () => {} }) {
  const vista = () => leggiVista() || {};
  document.querySelectorAll('.pannello, .velo').forEach((x) => x.remove()); // resti di un pannello appena chiuso
  const primaDiAprire = document.activeElement;
  const conti = () => vista().conti || CONTI;
  const idCliente = nuovoIdCliente(); // uno per apertura: un doppio tocco su Registra non crea doppioni
  let mod = movimento ? moduloDaMovimento(movimento) : nuovoModulo({ conti: conti() });
  let cercando = null; // testo della ricerca "Tutte…", null se chiusa
  let confermaElimina = false;
  let inviato = false;

  const fuori = [...document.querySelectorAll('main, .dock')];
  fuori.forEach((x) => x && x.setAttribute('inert', ''));
  document.body.classList.add('bloccato');

  // Campi di testo: creati una volta sola, così scrivendo non perdono il fuoco.
  const campoDesc = el('input', { id: 'p-desc', class: 'campo', list: 'p-desc-lista', autocomplete: 'off', enterkeyhint: 'done', placeholder: 'Descrizione (es. Coop, Gasolio)', 'aria-label': 'Descrizione', maxlength: 500 });
  const listaDesc = el('datalist', { id: 'p-desc-lista' }, (vista().descrizioni || []).map((d) => el('option', { value: d })));
  const campoData = el('input', { id: 'p-data', class: 'campo', type: 'date', 'aria-label': 'Data' });
  const campoNote = el('input', { id: 'p-note', class: 'campo', autocomplete: 'off', enterkeyhint: 'done', placeholder: 'Note', 'aria-label': 'Note', maxlength: 440 });
  campoDesc.value = mod.descrizione;
  campoData.value = mod.data;
  campoNote.value = mod.note;
  campoDesc.addEventListener('input', () => { mod.descrizione = campoDesc.value; aggiornaPiede(); });
  campoNote.addEventListener('input', () => { mod.note = campoNote.value; aggiornaPiede(); });
  campoData.addEventListener('change', () => { mod.data = campoData.value; disegna(); });

  const zone = {
    tipo: el('div', { class: 'seg', role: 'group', 'aria-label': 'Tipo di movimento' }),
    importo: el('output', { class: 'p-importo', 'aria-live': 'polite' }),
    sopra: el('div', { class: 'p-zona' }),
    categorie: el('div', { class: 'p-zona' }),
    conti: el('div', { class: 'p-zona' }),
    descrizione: el('div', { class: 'p-zona' }, campoDesc, listaDesc),
    extra: el('div', { class: 'p-zona' }),
    dettagli: el('details', { class: 'p-dettagli' }, el('summary', {}), el('div', { class: 'p-dettagli-corpo' },
      el('label', { class: 'p-etichetta', for: 'p-data' }, 'Data'), campoData,
      el('label', { class: 'p-etichetta', for: 'p-note' }, 'Note'), campoNote)),
  };
  if (mod.note) zone.dettagli.open = true;

  const titolo = el('h2', { id: 'p-titolo' }, mod.modo === 'modifica' ? `Modifica ${String(mod.id).startsWith('tmp-') ? 'movimento' : mod.id}` : 'Nuovo movimento');
  const errore = el('p', { class: 'p-errore', 'aria-live': 'polite' });
  const riepilogo = el('p', { class: 'p-riepilogo', 'aria-live': 'polite' });
  const registra = el('button', { class: 'pulsante p-registra', type: 'button', onclick: invia }, mod.modo === 'modifica' ? 'Salva modifiche' : 'Registra');
  const tastierino = el('div', { class: 'tastierino', role: 'group', 'aria-label': 'Tastierino importo' },
    ['1', '2', '3', 'canc', '4', '5', '6', ',', '7', '8', '9', '0'].map((k) => el('button', {
      type: 'button', class: 'tasto', 'aria-label': k === 'canc' ? 'Cancella' : k === ',' ? 'Virgola' : k,
      onclick: () => { mod.testoImporto = premiTasto(mod.testoImporto, k); disegnaImporto(); disegnaExtra(); aggiornaPiede(); },
    }, k === 'canc' ? '⌫' : k)));
  const corpo = el('div', { class: 'p-corpo' }, zone.tipo, zone.importo, zone.sopra, zone.categorie, zone.conti, zone.descrizione, zone.extra, zone.dettagli, riepilogo);
  const elimina = mod.modo === 'modifica'
    ? el('button', { class: 'p-link rosso', type: 'button', onclick: () => { confermaElimina = true; disegnaConferma(); } }, 'Elimina')
    : el('span');
  const conferma = el('div', { class: 'p-conferma', hidden: true });
  const ricerca = el('div', { class: 'p-ricerca', hidden: true });
  const pannello = el('section', { class: 'pannello', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'p-titolo' },
    el('header', { class: 'p-testa' },
      el('button', { class: 'p-link', type: 'button', onclick: chiudi }, 'Annulla'), titolo, elimina),
    corpo,
    el('footer', { class: 'p-piede' }, errore, tastierino, registra),
    ricerca, conferma);
  // Un tocco fuori chiude solo se non c'è niente da perdere; altrimenti serve "Annulla".
  const velo = el('div', { class: 'velo', onclick: () => { if (!mod.testoImporto && mod.modo === 'nuovo') chiudi(); } });
  const tasti = (e) => {
    if (e.key !== 'Escape') return;
    if (confermaElimina) { confermaElimina = false; disegnaConferma(); } else if (cercando !== null) { cercando = null; disegnaRicerca(); } else chiudi();
  };
  document.addEventListener('keydown', tasti);
  document.body.append(velo, pannello);

  // Scrivendo descrizione o note compare la tastiera dell'iPhone: il tastierino si nasconde
  // e il pannello si appoggia sopra la tastiera (visualViewport), così il campo resta visibile.
  pannello.addEventListener('focusin', (e) => { if (e.target.matches('input:not([type=checkbox]):not([type=date]), textarea')) pannello.classList.add('scrive'); });
  pannello.addEventListener('focusout', () => setTimeout(() => {
    if (!pannello.contains(document.activeElement) || !document.activeElement.matches('input:not([type=checkbox]):not([type=date]), textarea')) pannello.classList.remove('scrive');
  }, 0));
  function segui() {
    const vv = window.visualViewport;
    if (vv && vv.height < window.innerHeight - 100) {
      pannello.style.height = `${Math.round(vv.height - 8)}px`;
      pannello.style.bottom = `${Math.round(window.innerHeight - vv.height - vv.offsetTop)}px`;
    } else {
      pannello.style.height = '';
      pannello.style.bottom = '';
    }
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', segui); visualViewport.addEventListener('scroll', segui); }
  requestAnimationFrame(() => { velo.classList.add('aperto'); pannello.classList.add('aperto'); });

  let chiuso = false;
  function chiudi() {
    if (chiuso) return;
    chiuso = true;
    quandoChiuso();
    document.removeEventListener('keydown', tasti);
    fuori.forEach((x) => x && x.removeAttribute('inert'));
    document.body.classList.remove('bloccato');
    pannello.classList.remove('aperto');
    velo.classList.remove('aperto');
    if (window.visualViewport) { visualViewport.removeEventListener('resize', segui); visualViewport.removeEventListener('scroll', segui); }
    setTimeout(() => { pannello.remove(); velo.remove(); }, 260);
    if (primaDiAprire && primaDiAprire.focus) primaDiAprire.focus({ preventScroll: true });
  }

  function scelta(testo, attivo, onclick, extra = {}) {
    return el('button', { type: 'button', class: `chip-scelta${attivo ? ' on' : ''}`, 'aria-pressed': attivo ? 'true' : 'false', onclick, ...extra }, testo);
  }

  function disegnaImporto() {
    zone.importo.textContent = importoInVista(mod.testoImporto);
    zone.importo.classList.toggle('vuoto', !mod.testoImporto);
  }

  function disegna() {
    const v = vista();
    const categorie = v.categorie || [];
    // Categorie arrivate dopo la scelta del tipo (es. Giroconto → Tra conti): si sceglie ora da sola.
    if (!mod.categoria && mod.tipo !== 'CasaVacanze' && categorieDelTipo(categorie, mod.tipo).length === 1) {
      mod = impostaCategoria(mod, categorieDelTipo(categorie, mod.tipo)[0], categorie);
    }
    const tipi = mod.modo === 'modifica' ? TIPI_PANNELLO.filter((t) => t.v !== 'CasaVacanze') : TIPI_PANNELLO;
    zone.tipo.replaceChildren(...tipi.map((t) => el('button', {
      type: 'button', class: mod.tipo === t.v ? 'on' : '', 'aria-pressed': mod.tipo === t.v ? 'true' : 'false',
      onclick: () => { if (mod.tipo !== t.v) { mod = impostaTipo(mod, t.v, categorie, conti()); disegna(); } },
    }, t.nome)));
    disegnaImporto();

    // Casa vac.: da quale conto è partita la spesa
    zone.sopra.replaceChildren(...(mod.tipo === 'CasaVacanze' ? [
      el('p', { class: 'p-etichetta' }, 'Pagata dal conto'),
      el('div', { class: 'chips-scelta' },
        scelta('della casa vacanze', mod.pagataDa === 'casa', () => { mod.pagataDa = 'casa'; disegna(); }),
        scelta('mio', mod.pagataDa === 'mio', () => { mod.pagataDa = 'mio'; disegna(); })),
      el('p', { class: 'p-nota' }, mod.pagataDa === 'casa'
        ? 'Va solo in Angoletto: non tocca i conti di BudJet.'
        : 'Registro un Anticipo spese per la casa vacanze sul tuo conto e la stessa spesa in Angoletto.'),
    ] : []));

    // Categorie (non per Casa vac.)
    const parti = [];
    if (mod.tipo !== 'CasaVacanze') {
      const tutte = categorieDelTipo(categorie, mod.tipo);
      if (!categorie.length) parti.push(el('p', { class: 'p-nota' }, 'Carico le categorie dal foglio…'));
      // Giroconto con una sola voce possibile (Giroconto › Tra conti): già scelta, non serve mostrarla.
      else if (!(mod.tipo === 'Giroconto' && tutte.length === 1 && sottocategorieDi(tutte[0], categorie, mod.tipo).length === 1)) {
        const rapide = categorieRapide(v, mod.tipo, leggiUso());
        if (mod.categoria && !rapide.includes(mod.categoria)) rapide.unshift(mod.categoria);
        parti.push(el('p', { class: 'p-etichetta' }, 'Categoria'),
          el('div', { class: 'chips-scelta' },
            rapide.map((c) => scelta(c, mod.categoria === c, () => { mod = impostaCategoria(mod, c, categorie); disegna(); })),
            el('button', { type: 'button', class: 'chip-scelta tutte', onclick: () => { cercando = ''; disegnaRicerca(); } }, 'Tutte…')));
        if (mod.categoria) {
          const sotto = sottocategorieDi(mod.categoria, categorie, mod.tipo);
          parti.push(el('p', { class: 'p-etichetta' }, `Sottocategoria di ${mod.categoria}`),
            el('div', { class: 'chips-scelta' }, sotto.map((s) => scelta(s, mod.sottocategoria === s, () => { mod = impostaSottocategoria(mod, s); disegna(); }))));
        }
      }
    }
    zone.categorie.replaceChildren(...parti);

    // Conti
    const cs = conti();
    // Ha pagato lei: le due righe vanno su Contanti, il conto non si sceglie (come la web app di oggi).
    const contoVisibile = !soloAngoletto(mod) && !(mod.dividi === 'lei' && divisibile(mod));
    zone.conti.replaceChildren(...(contoVisibile ? [
      el('p', { class: 'p-etichetta' }, mod.tipo === 'Giroconto' ? 'Dal conto' : 'Conto'),
      el('div', { class: 'chips-scelta' }, cs.map((c) => scelta(c, mod.conto === c, () => { mod = impostaConto(mod, c, cs); disegna(); }))),
      ...(mod.tipo === 'Giroconto' ? [
        el('p', { class: 'p-etichetta' }, 'Verso il conto'),
        el('div', { class: 'chips-scelta' }, cs.filter((c) => c !== mod.conto).map((c) => scelta(c, mod.contoDestinazione === c, () => { mod.contoDestinazione = c; disegna(); }))),
      ] : []),
    ] : []));

    const oggi = isoDi(new Date());
    zone.dettagli.querySelector('summary').textContent = `Data e note · ${mod.data === oggi ? 'oggi' : (dataDaIso(mod.data) || new Date(NaN)).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}${mod.note ? ' · con nota' : ''}`;
    disegnaExtra();
    aggiornaPiede();
  }

  // Parti che dipendono anche dall'importo: stato rimborso, divisione, anticipi, Angoletto, avvisi.
  function disegnaExtra() {
    const v = vista();
    const parti = [];
    if (mod.categoria === 'Rimborsabili' && mod.tipo === 'Uscita') {
      const stati = mod.modo === 'modifica' ? STATI_RIMBORSO : STATI_RIMBORSO.filter((s) => s === 'Da chiedere' || s === 'Richiesto');
      parti.push(el('p', { class: 'p-etichetta' }, 'Stato rimborso'),
        el('div', { class: 'chips-scelta' }, stati.map((s) => scelta(s, mod.statoRimborso === s, () => { mod.statoRimborso = s; disegnaExtra(); aggiornaPiede(); }))));
    }

    if (divisibile(mod)) {
      const attivo = !!mod.dividi;
      parti.push(el('div', { class: 'p-box' },
        el('label', { class: 'interruttore' },
          el('input', { type: 'checkbox', role: 'switch', checked: attivo, onchange: (e) => { mod.dividi = e.target.checked ? 'io' : ''; disegna(); } }),
          el('span', {}, 'Dividi con Moglie')),
        attivo ? el('div', { class: 'chips-scelta' },
          scelta('Ho pagato io', mod.dividi === 'io', () => { mod.dividi = 'io'; disegna(); }),
          scelta('Ha pagato lei', mod.dividi === 'lei', () => { mod.dividi = 'lei'; disegna(); })) : null,
        attivo ? el('p', { class: 'p-nota' }, 'Scrivi il totale pagato: le metà le calcolo io.') : null));
    }

    if (eRimborso(mod)) {
      const anticipi = anticipiDellEnte(v, mod.sottocategoria, store.coda());
      parti.push(el('div', { class: 'p-box' },
        el('p', { class: 'p-etichetta' }, `Anticipi aperti di ${mod.sottocategoria}`),
        anticipi.length
          ? el('p', { class: 'p-nota' }, 'Spunta quelli coperti da questo rimborso: diventano "Incassato".')
          : el('p', { class: 'p-nota' }, 'Nessun anticipo aperto.'),
        anticipi.map((a) => el('label', { class: 'spunta' },
          el('input', { type: 'checkbox', checked: mod.idsDaChiudere.includes(a.id), onchange: (e) => {
            mod.idsDaChiudere = e.target.checked ? [...mod.idsDaChiudere, a.id] : mod.idsDaChiudere.filter((x) => x !== a.id);
            aggiornaPiede();
          } }),
          el('span', {}, `${a.data.split('-').reverse().join('/')} · ${a.descrizione || '—'}${a.statoRimborso === 'Da verificare' ? ' (da verificare)' : ''}`),
          el('b', {}, formatEuro(a.importo))))));
    }

    if (eAnticipoCasa(mod) || soloAngoletto(mod)) {
      const ang = v.angoletto || {};
      const cats = ang.categorie || [];
      const obbligatorio = mod.tipo === 'CasaVacanze';
      parti.push(el('div', { class: 'p-box' },
        obbligatorio ? null : el('label', { class: 'interruttore' },
          el('input', { type: 'checkbox', role: 'switch', checked: mod.angoletto.registra, onchange: (e) => { mod.angoletto = { ...mod.angoletto, registra: e.target.checked }; disegnaExtra(); aggiornaPiede(); } }),
          el('span', {}, 'Registra anche in Angoletto')),
        (obbligatorio || mod.angoletto.registra) ? [
          el('p', { class: 'p-etichetta' }, 'Categoria Angoletto'),
          cats.length
            ? el('div', { class: 'chips-scelta' }, cats.map((c) => scelta(c, mod.angoletto.categoria === c, () => { mod.angoletto = { ...mod.angoletto, categoria: c }; disegnaExtra(); aggiornaPiede(); })))
            : el('p', { class: 'p-nota' }, `Angoletto non raggiungibile${ang.errore ? `: ${ang.errore}` : ''}.`),
          mod.angoletto.categoria ? el('p', { class: 'p-nota' }, `Costo ${((ang.tipi || {})[mod.angoletto.categoria] || 'Variabile').toLowerCase()}: lo decide Angoletto in base alla categoria.`) : null,
        ] : null));
    }

    if (mod.modo === 'modifica') {
      const avvisi = avvisiCollegati(movimento, v.ultimi || []);
      if (avvisi.length) parti.push(el('div', { class: 'p-box tenue' }, avvisi.map((a) => el('p', { class: 'p-nota' }, a))));
    }
    zone.extra.replaceChildren(...parti);
  }

  function aggiornaPiede() {
    const p = preparaInvio(mod, vista(), store.coda());
    registra.disabled = p.errori.length > 0 || inviato;
    errore.textContent = p.errori[0] || '';
    riepilogo.textContent = p.errori.length ? '' : p.riepilogo;
    return p;
  }

  function invia() {
    const p = aggiornaPiede();
    if (p.errori.length || inviato) return;
    inviato = true; // il pannello si chiude: un secondo tocco non riparte
    registra.disabled = true;
    if (mod.modo === 'nuovo' && mod.categoria && mod.tipo !== 'CasaVacanze') scriviUso(aggiornaUso(leggiUso(), mod.tipo, mod.categoria));
    const promessa = store.salva(p.azione, p.dati, { idCliente });
    chiudi();
    avviso(mod.modo === 'modifica' ? 'Modifica registrata.' : soloAngoletto(mod) ? 'Registrato: lo scrivo in Angoletto.' : 'Registrato.');
    // Lo store segnala da sé i rifiuti del foglio; qui si aggiunge ciò che solo la risposta racconta.
    promessa.then((r) => {
      if (!r || !r.ok) return;
      const extra = [];
      if (r.chiusi) extra.push(`${r.chiusi} anticipi segnati come incassati`);
      if (r.eccedenza) extra.push(`${formatEuro(r.eccedenza)} come rimborso chilometrico (${r.idKm})`);
      if (extra.length) avviso(`${r.id}: ${extra.join(' · ')}.`);
      if (r.angoletto && r.angoletto.ok === false) {
        avviso(`${r.id ? `${r.id} è nel foglio, ma ` : ''}Angoletto non è stato aggiornato: ${r.angoletto.errore || 'errore sconosciuto'}. Aggiungilo a mano.`, 'errore');
      }
    }).catch(() => {});
  }

  function disegnaRicerca() {
    if (cercando === null) { ricerca.hidden = true; ricerca.replaceChildren(); return; }
    const categorie = vista().categorie || [];
    const campo = el('input', { class: 'campo', type: 'search', placeholder: 'Cerca categoria o sottocategoria', 'aria-label': 'Cerca categoria', autocomplete: 'off', value: cercando });
    const lista = el('div', { class: 'p-ricerca-lista' });
    const riempi = () => {
      const gruppi = cercaVoci(categorie, mod.tipo, cercando);
      lista.replaceChildren(...(gruppi.length ? gruppi.map((g) => el('div', { class: 'p-gruppo' },
        el('p', { class: 'p-etichetta' }, g.categoria),
        el('div', { class: 'chips-scelta' }, g.voci.map((s) => scelta(s, mod.categoria === g.categoria && mod.sottocategoria === s, () => {
          mod = impostaSottocategoria(impostaCategoria(mod, g.categoria, categorie), s);
          cercando = null; disegnaRicerca(); disegna();
        }))))) : [el('p', { class: 'p-nota' }, 'Nessuna voce trovata.')]));
    };
    campo.addEventListener('input', () => { cercando = campo.value; riempi(); });
    riempi();
    ricerca.replaceChildren(
      el('header', { class: 'p-testa' },
        el('button', { class: 'p-link', type: 'button', onclick: () => { cercando = null; disegnaRicerca(); } }, 'Indietro'),
        el('h2', {}, 'Tutte le categorie'), el('span')),
      el('div', { class: 'p-ricerca-campo' }, campo), lista);
    ricerca.hidden = false;
  }

  function disegnaConferma() {
    if (!confermaElimina) { conferma.hidden = true; conferma.replaceChildren(); return; }
    const avvisi = avvisiCollegati(movimento, vista().ultimi || []);
    conferma.replaceChildren(el('div', { class: 'p-conferma-box', role: 'alertdialog', 'aria-label': 'Conferma eliminazione' },
      el('h3', {}, `Eliminare ${String(mod.id).startsWith('tmp-') ? 'questo movimento' : mod.id}?`),
      el('p', {}, `${movimento.descrizione || movimento.sottocategoria || ''} · ${formatEuro(Number(movimento.importo) || 0)}`),
      avvisi.map((a) => el('p', { class: 'p-nota' }, a)),
      el('div', { class: 'p-conferma-tasti' },
        el('button', { class: 'pulsante secondario', type: 'button', onclick: () => { confermaElimina = false; disegnaConferma(); } }, 'No, tienilo'),
        el('button', { class: 'pulsante pericolo', type: 'button', onclick: () => {
          if (inviato) return;
          inviato = true;
          store.salva('elimina', { id: mod.id }, { idCliente });
          chiudi();
          avviso('Eliminato.');
        } }, 'Elimina'))));
    conferma.hidden = false;
  }

  disegna();
  // Dati nuovi dal foglio mentre il pannello è aperto (es. le categorie alla prima apertura).
  const aggiorna = () => { if (!chiuso && !inviato) disegna(); };
  return { chiudi, aggiorna };
}
