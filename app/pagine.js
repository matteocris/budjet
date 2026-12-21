// BudJet – pagine Situazione e Anno (Compito 6).
// I numeri sono quelli della Dashboard (letti dall'API): qui si scelgono solo ordine e forma.
// Le funzioni pure (datiSituazione, datiAnno) si provano con node --test; disegnaSituazione e
// disegnaAnno scrivono nella pagina.

import { formatEuro } from './logic.js?v=202612211238';
import { el } from './dom.js?v=202612211238';

const PRIME = 5;
let altreAperte = false; // "Altre" resta aperta anche quando arrivano dati nuovi
// Righe "di arrivo" di un conto a scalare: in evidenza.
const TOTALI = /^(Disponibile per le spese variabili|Residuo del ciclo|Liquidità libera|Contanti residui)$/;
const VOCI_ANNO = [
  { k: 'entrate', nome: 'Entrate', segno: '+' },
  { k: 'fisse', nome: 'Rate fisse', segno: '−' },
  { k: 'variabili', nome: 'Spese variabili', segno: '−' },
  { k: 'accantonate', nome: 'Pagato dagli accantonamenti', segno: '−' },
  { k: 'straordinarie', nome: 'Spese straordinarie', segno: '−' },
  { k: 'casaVacanze', nome: 'Casa vacanze (netto)', segno: '−' },
];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const euro = (x) => (num(x) === null ? '—' : formatEuro(x));
// Confronto tra cicli: euro interi, i centesimi non servono e affollano le colonne.
const euroTondo = (x) => {
  if (num(x) === null) return '—';
  const r = Math.round(x);
  return `${r < 0 ? '−' : ''}${String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`;
};
// Rimborsi: centesimi esatti; uno zero diventa un trattino, così si vedono subito gli importi veri.
const euroOZero = (x) => (num(x) === null || Math.abs(x) < 0.005 ? '—' : formatEuro(x).replace(/^-/, '−'));

// "CASA VACANZE (da Angoletto)" → "Casa vacanze (da Angoletto)"
export function titoloLeggibile(t) {
  const s = String(t || '');
  const i = s.indexOf(' (');
  const testa = i >= 0 ? s.slice(0, i) : s;
  const piano = testa.charAt(0) + testa.slice(1).toLowerCase();
  return piano + (i >= 0 ? s.slice(i) : '');
}

// "dicembre 2026" → "dic 2026" (come le righe dell'andamento)
export function cicloBreve(nome) {
  const [mese, anno] = String(nome || '').split(' ');
  return MESI.includes(mese) ? `${mese.slice(0, 3)} ${anno}` : String(nome || '');
}

// ---------- Situazione ----------

export function datiSituazione(stato) {
  if (!stato) return null;
  const variabili = (stato.variabili || []).filter((v) => num(v.importo) !== null)
    .slice().sort((a, b) => b.importo - a.importo);
  const massimo = variabili.length ? variabili[0].importo : 0;
  const barra = (v) => ({
    nome: v.sottocategoria || v.categoria,
    categoria: v.categoria,
    importo: euro(v.importo),
    frazione: massimo > 0 ? Math.max(0, v.importo / massimo) : 0,
  });
  const totaleVariabili = variabili.reduce((s, v) => s + v.importo, 0);
  const altre = variabili.slice(PRIME);

  // Confronto con il ciclo precedente, dalle righe dell'andamento.
  const anno = stato.anno || [];
  const breve = cicloBreve(stato.ciclo);
  const i = anno.findIndex((c) => c.ciclo === breve);
  let confronto = null;
  if (i > 0) {
    const ora = anno[i], prima = anno[i - 1];
    confronto = {
      ora: ora.ciclo,
      prima: prima.ciclo,
      inCorso: !stato.cicloScelto,
      righe: [...VOCI_ANNO, { k: 'saldo', nome: 'Saldo del ciclo', segno: '=' }]
        .filter((v) => num(ora[v.k]) !== null || num(prima[v.k]) !== null)
        .map((v) => {
          const d = Math.round(num(ora[v.k]) ?? 0) - Math.round(num(prima[v.k]) ?? 0);
          // Per le spese salire è un peggioramento; per entrate e saldo un miglioramento.
          const meglio = v.segno === '−' ? d < 0 : d > 0;
          return {
            nome: v.nome, ora: euroTondo(ora[v.k]), prima: euroTondo(prima[v.k]),
            differenza: d === 0 ? '=' : `${d > 0 ? '+' : '−'}${euroTondo(Math.abs(d))}`,
            // Ciclo in corso: i numeri sono parziali, quindi nessun giudizio di colore.
            tono: stato.cicloScelto && d !== 0 ? (meglio ? 'bene' : 'male') : '',
          };
        }),
    };
  }

  const r = stato.rimborsi || {};
  const conImporti = (e) => [e.daChiedere, e.richiesto, e.daVerificare].some((x) => num(x));
  const rimborsi = {
    enti: (r.enti || []).filter(conImporti).map((e) => ({
      ente: e.ente, daChiedere: euroOZero(e.daChiedere), richiesto: euroOZero(e.richiesto), daVerificare: euroOZero(e.daVerificare),
    })),
    totale: r.totale ? { daChiedere: euroOZero(r.totale.daChiedere), richiesto: euroOZero(r.totale.richiesto), daVerificare: euroOZero(r.totale.daVerificare) } : null,
    altre: (r.altre || []).map((x) => ({ voce: x.voce, valore: x.testo || euro(x.valore), nota: x.nota || '' })),
  };

  const sezioni = (stato.situazione || []).map((s) => ({
    titolo: titoloLeggibile(s.titolo),
    voci: s.voci.map((v) => ({
      voce: v.voce,
      valore: v.testo || euro(v.valore),
      nota: v.nota || '',
      totale: TOTALI.test(v.voce),
      negativo: num(v.valore) !== null && v.valore < 0,
    })),
  }));

  return {
    ciclo: stato.ciclo ? `Ciclo ${stato.ciclo}` : '',
    periodo: stato.dal && stato.al ? `dal ${stato.dal} al ${stato.al}` : '',
    barre: { prime: variabili.slice(0, PRIME).map(barra), altre: altre.map(barra), totale: euro(totaleVariabili), quante: variabili.length },
    confronto,
    rimborsi,
    sezioni,
  };
}

// ---------- Anno ----------

export function datiAnno(stato, scelto = null) {
  if (!stato) return null;
  const cicli = (stato.anno || []).filter((c) => c.ciclo);
  const massimo = Math.max(0, ...cicli.map((c) => Math.abs(num(c.saldo) ?? 0)));
  const somma = (k) => cicli.reduce((s, c) => s + (num(c[k]) ?? 0), 0);
  const indice = Math.max(0, cicli.findIndex((c) => c.ciclo === scelto));
  const sel = cicli.length ? cicli[scelto && cicli.some((c) => c.ciclo === scelto) ? indice : cicli.length - 1] : null;
  const saldoTot = somma('saldo');
  // Saldo medio solo sui cicli chiusi: quello in corso è ancora parziale.
  const inCorso = stato.cicloScelto ? null : cicloBreve(stato.ciclo);
  const chiusi = cicli.filter((c) => c.ciclo !== inCorso && num(c.saldo) !== null);
  return {
    barre: cicli.map((c) => {
      const saldo = num(c.saldo) ?? 0;
      return {
        ciclo: c.ciclo,
        mese: c.ciclo.split(' ')[0],
        saldo: euro(c.saldo),
        verso: saldo < 0 ? 'giu' : 'su',
        frazione: massimo > 0 ? Math.abs(saldo) / massimo : 0,
        scelto: sel && c.ciclo === sel.ciclo,
      };
    }),
    dettaglio: sel ? {
      ciclo: sel.ciclo,
      righe: VOCI_ANNO.filter((v) => num(sel[v.k]) !== null).map((v) => ({ nome: v.nome, segno: v.segno, valore: euro(sel[v.k]) })),
      saldo: euro(sel.saldo),
      negativo: (num(sel.saldo) ?? 0) < 0,
    } : null,
    totali: cicli.length ? {
      quanti: cicli.length,
      righe: [...VOCI_ANNO.map((v) => ({ nome: v.nome, segno: v.segno, valore: euro(somma(v.k)) })),
        { nome: 'Saldo', segno: '=', valore: euro(saldoTot) }],
      media: chiusi.length ? euro(chiusi.reduce((s, c) => s + c.saldo, 0) / chiusi.length) : '—',
      conInCorso: cicli.some((c) => c.ciclo === inCorso),
    } : null,
  };
}

// ---------- pagina ----------

export function scheda(titolo, ...figli) {
  return el('section', { class: 'scheda' }, el('h2', {}, titolo), ...figli);
}

export function riga(voce, valore, { nota = "", classe = "" } = {}) {
  return el('div', { class: `voce ${classe}`.trim() },
    el('span', { class: 'voce-nome' }, voce, nota ? el('small', {}, nota) : null),
    el('b', { class: 'voce-valore' }, valore));
}

function barra(b) {
  return el('div', { class: 'barra', role: 'listitem', 'aria-label': `${b.categoria} · ${b.nome}: ${b.importo}` },
    el('div', { class: 'barra-testa' },
      el('span', {}, b.nome, el('small', {}, ` · ${b.categoria}`)),
      el('b', {}, b.importo)),
    el('div', { class: 'barra-traccia', 'aria-hidden': 'true' },
      el('div', { class: 'barra-piena', style: `width:${Math.max(2, b.frazione * 100).toFixed(1)}%` })));
}

export function disegnaSituazione(radice, d) {
  if (!d) { radice.replaceChildren(el('p', { class: 'vuoto-pagina' }, 'Carico i dati…')); return; }
  const parti = [el('header', { class: 'testa' }, el('span', {}, d.ciclo), el('span', {}, d.periodo))];

  parti.push(scheda('Spese variabili del ciclo',
    d.barre.quante
      ? [el('div', { role: 'list', class: 'barre' }, d.barre.prime.map(barra)),
        d.barre.altre.length ? el('details', { class: 'altre', open: altreAperte, ontoggle: (e) => { altreAperte = e.target.open; } },
          el('summary', {}, `Altre ${d.barre.altre.length}`),
          el('div', { role: 'list', class: 'barre' }, d.barre.altre.map(barra))) : null,
        riga('Totale', d.barre.totale, { classe: 'totale' })]
      : el('p', { class: 'p-nota' }, 'Nessuna spesa variabile nel ciclo.')));

  if (d.confronto) {
    const c = d.confronto;
    parti.push(scheda(`Confronto con ${c.prima}`,
      el('div', { class: 'tabella confronto', role: 'table' },
        el('div', { class: 'riga-t intesta', role: 'row' },
          el('span', { role: 'columnheader' }, ''), el('span', { role: 'columnheader' }, c.ora, c.inCorso ? el('small', {}, 'finora') : null),
          el('span', { role: 'columnheader' }, c.prima), el('span', { role: 'columnheader' }, 'Differenza')),
        c.righe.map((r) => el('div', { class: 'riga-t', role: 'row' },
          el('span', { role: 'rowheader' }, r.nome), el('span', { role: 'cell' }, r.ora),
          el('span', { role: 'cell' }, r.prima), el('span', { role: 'cell', class: r.tono }, r.differenza))))));
  }

  const rimb = d.rimborsi;
  const schedaRimborsi = scheda('Mi devono ancora',
    rimb.enti.length
      ? el('div', { class: 'tabella rimborsi', role: 'table' },
        el('div', { class: 'riga-t intesta', role: 'row' },
          el('span', { role: 'columnheader' }, 'Ente'), el('span', { role: 'columnheader' }, 'Da chiedere'),
          el('span', { role: 'columnheader' }, 'Richiesto'), el('span', { role: 'columnheader' }, 'Da verificare')),
        rimb.enti.map((e) => el('div', { class: 'riga-t', role: 'row' },
          el('span', { role: 'rowheader' }, e.ente), el('span', { role: 'cell' }, e.daChiedere),
          el('span', { role: 'cell' }, e.richiesto), el('span', { role: 'cell' }, e.daVerificare))),
        rimb.totale ? el('div', { class: 'riga-t totale', role: 'row' },
          el('span', { role: 'rowheader' }, 'Totale'), el('span', { role: 'cell' }, rimb.totale.daChiedere),
          el('span', { role: 'cell' }, rimb.totale.richiesto), el('span', { role: 'cell' }, rimb.totale.daVerificare)) : null)
      : el('p', { class: 'p-nota' }, 'Nessun rimborso da incassare.'),
    rimb.altre.map((x) => riga(x.voce, x.valore, { nota: x.nota })));

  d.sezioni.forEach((s, i) => {
    parti.push(scheda(s.titolo, s.voci.map((v) => riga(v.voce, v.valore, { nota: v.nota, classe: `${v.totale ? 'totale' : ''} ${v.negativo ? 'negativo' : ''}` }))));
    if (i === 0) parti.push(schedaRimborsi); // subito dopo "Quanto posso spendere"
  });
  if (!d.sezioni.length) parti.push(schedaRimborsi);
  radice.replaceChildren(...parti);
}

export function disegnaAnno(radice, d, scegli) {
  if (!d) { radice.replaceChildren(el('p', { class: 'vuoto-pagina' }, 'Carico i dati…')); return; }
  if (!d.barre.length) { radice.replaceChildren(el('p', { class: 'vuoto-pagina' }, 'Andamento non disponibile nella Dashboard.')); return; }
  const grafico = el('div', { class: 'grafico-anno', role: 'group', 'aria-label': 'Saldo degli ultimi cicli: tocca un ciclo per i dettagli' },
    d.barre.map((b) => el('button', {
      type: 'button', class: `colonna ${b.verso}${b.scelto ? ' scelta' : ''}`, 'aria-pressed': b.scelto ? 'true' : 'false',
      'aria-label': `${b.ciclo}: saldo ${b.saldo}`, onclick: () => scegli(b.ciclo),
    },
    el('span', { class: 'meta su' }, b.verso === 'su' ? el('span', { class: 'asta', style: `height:${(b.frazione * 100).toFixed(1)}%` }) : null),
    el('span', { class: 'meta giu' }, b.verso === 'giu' ? el('span', { class: 'asta', style: `height:${(b.frazione * 100).toFixed(1)}%` }) : null),
    el('span', { class: 'mese' }, b.mese))));

  const det = d.dettaglio;
  const t = d.totali;
  radice.replaceChildren(
    el('header', { class: 'testa' }, el('span', {}, 'Andamento'), el('span', {}, `ultimi ${t.quanti} cicli`)),
    scheda('Saldo per ciclo', grafico, el('p', { class: 'p-nota' }, 'Sopra la linea risparmio, sotto la linea più spese che entrate. Tocca un ciclo per i dettagli.')),
    scheda(`Ciclo ${det.ciclo}`,
      det.righe.map((r) => riga(`${r.segno} ${r.nome}`, r.valore)),
      riga('= Saldo del ciclo', det.saldo, { classe: `totale ${det.negativo ? 'negativo' : ''}` })),
    scheda(`Somma degli ultimi ${t.quanti} cicli`,
      t.conInCorso ? el('p', { class: 'p-nota' }, 'Compreso il ciclo in corso, ancora parziale.') : null,
      t.righe.map((r) => riga(`${r.segno} ${r.nome}`, r.valore, { classe: r.segno === '=' ? 'totale' : '' })),
      riga('Saldo medio per ciclo chiuso', t.media)));
}
