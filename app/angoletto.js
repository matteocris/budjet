// Pagina "Angoletto" (Compito 8): il cruscotto della casa vacanze, gli stessi numeri dell'app
// dell'Angoletto, calcolati dal suo script (azione 'angoletto' dell'API). Sola lettura: le spese
// della casa vacanze si registrano dal pannello (Casa vacanze).
// datiAngoletto è pura (si prova con node --test); disegnaAngoletto scrive nella pagina.

import { formatEuro } from './logic.js?v=202612211214';
import { el } from './dom.js?v=202612211214';
import { scheda, riga } from './pagine.js?v=202612211214';

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const euro = (x) => (num(x) === null ? '—' : formatEuro(x).replace(/^-/, '−'));
// Tabella mese per mese: euro interi, come nel confronto tra cicli.
const euroTondo = (x) => {
  if (num(x) === null) return '—';
  const r = Math.round(x);
  return `${r < 0 ? '−' : ''}${String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`;
};
const tono = (x) => (num(x) === null || Math.abs(x) < 0.005 ? '' : x > 0 ? 'bene' : 'male');
const MESI_BREVI = { gennaio: 'gen', febbraio: 'feb', marzo: 'mar', aprile: 'apr', maggio: 'mag', giugno: 'giu', luglio: 'lug', agosto: 'ago', settembre: 'set', ottobre: 'ott', novembre: 'nov', dicembre: 'dic' };

function tre(t) {
  t = t || {};
  return [
    { nome: 'Incassato', valore: euro(t.inc), tono: '' },
    { nome: 'Speso', valore: euro(t.spe), tono: '' },
    { nome: 'Risultato', valore: euro(t.ris), tono: tono(t.ris) },
  ];
}

export function datiAngoletto(d) {
  if (!d) return null;
  const p = (d.conti && d.conti.pulizie) || {};
  const l = (d.conti && d.conti.lavanderia) || {};
  const prossimi = (d.prossimi || []).map((x) => ({
    periodo: `${x.dal} → ${x.al}`,
    nota: [x.canale, num(x.notti) !== null ? `${x.notti} ${x.notti === 1 ? 'notte' : 'notti'}` : ''].filter(Boolean).join(' · '),
    netto: euro(x.netto),
  }));
  return {
    sync: `Prenotazioni aggiornate da Lodgify: ${d.ultimaSync || 'mai'}`,
    avviso: d.esitoSync && d.esitoSync !== 'OK' ? `Ultimo aggiornamento da Lodgify non riuscito: ${d.esitoSync}` : '',
    mese: { titolo: `Questo mese · ${(d.meseCorrente && d.meseCorrente.nome) || ''}`, tre: tre(d.meseCorrente && d.meseCorrente.t) },
    anno: d.anno,
    anni: [...(d.anni || [])].sort((a, b) => b - a),
    annoTot: tre(d.annoTot),
    tabella: (d.tabella || []).map((t) => ({
      mese: MESI_BREVI[t.mese] || t.mese,
      inc: euroTondo(t.inc), spe: euroTondo(t.spe), ris: euroTondo(t.ris),
      futuro: !!t.futuro,
      tono: t.futuro ? '' : tono(t.ris),
    })),
    sempre: { titolo: d.dal ? `Da ${d.dal} a oggi` : 'Da sempre', tre: tre(d.sempre) },
    pulizie: {
      testo: `Pagate fino al check-out del ${p.pagateFino || '—'}`,
      stato: num(p.daPagare) > 0 ? `da pagare ${p.daPagare} (${euro(p.importoDaPagare)})` : `${num(p.anticipate) || 0} in anticipo`,
      daPagare: num(p.daPagare) > 0,
    },
    lavanderia: {
      testo: `Saldata fino al ${l.pagataFino || '—'}`,
      stato: num(l.daPagare) > 0.005 ? `da pagare ${euro(l.daPagare)}` : 'niente da pagare',
      daPagare: num(l.daPagare) > 0.005,
      righe: (l.righe || []).map((x) => ({ voce: `Check-out ${x.data} · ${x.ospiti} ospiti`, valore: euro(x.importo) })),
    },
    prossimi,
    prossimiTot: prossimi.length ? euro(d.prossimiTot) : '',
  };
}

// stato: testo sotto il titolo ('aggiorno…', 'senza rete: dati delle 11:20', …)
export function disegnaAngoletto(radice, d, { stato = '', scegliAnno = () => {} } = {}) {
  const testa = el('header', { class: 'testa' }, el('span', {}, "L'Angoletto di Mirtilla"), el('span', {}, stato));
  if (!d) {
    radice.replaceChildren(testa, el('p', { class: 'vuoto-pagina' }, stato.startsWith('aggiorno') ? 'Carico i dati della casa vacanze…' : 'Dati della casa vacanze non disponibili.'));
    return;
  }
  const treBlocchi = (t) => el('div', { class: 'tre' }, t.map((x) =>
    el('div', {}, el('small', {}, x.nome), el('b', { class: x.tono }, x.valore))));

  const scelta = el('select', { class: 'scegli-anno', 'aria-label': 'Anno', onchange: (e) => scegliAnno(Number(e.target.value)) },
    d.anni.map((a) => el('option', { value: String(a), ...(a === d.anno ? { selected: true } : {}) }, String(a))));

  const parti = [
    testa,
    d.avviso ? el('p', { class: 'ang-avviso', role: 'status' }, d.avviso) : null,
    scheda(d.mese.titolo, treBlocchi(d.mese.tre)),
    el('section', { class: 'scheda' },
      el('div', { class: 'scheda-testa' }, el('h2', {}, 'Anno'), d.anni.length > 1 ? scelta : el('span', {}, String(d.anno))),
      treBlocchi(d.annoTot)),
    scheda('Mese per mese',
      el('div', { class: 'tabella mesi', role: 'table' },
        el('div', { class: 'riga-t intesta', role: 'row' },
          el('span', { role: 'columnheader' }, 'Mese'), el('span', { role: 'columnheader' }, 'Incassato'),
          el('span', { role: 'columnheader' }, 'Speso'), el('span', { role: 'columnheader' }, 'Risultato')),
        d.tabella.map((t) => el('div', { class: `riga-t${t.futuro ? ' futuro' : ''}`, role: 'row' },
          el('span', { role: 'rowheader' }, t.mese), el('span', { role: 'cell' }, t.inc),
          el('span', { role: 'cell' }, t.spe), el('span', { role: 'cell', class: t.tono }, t.ris))))),
    scheda(d.sempre.titolo, treBlocchi(d.sempre.tre)),
    scheda('Pulizie e lavanderia',
      riga('Pulizie', d.pulizie.stato, { nota: d.pulizie.testo, classe: d.pulizie.daPagare ? 'da-pagare' : '' }),
      riga('Lavanderia', d.lavanderia.stato, { nota: d.lavanderia.testo, classe: d.lavanderia.daPagare ? 'da-pagare' : '' }),
      d.lavanderia.righe.map((x) => riga(x.voce, x.valore, { classe: 'secondaria' }))),
    scheda('In arrivo (non ancora contati)',
      d.prossimi.length
        ? [...d.prossimi.map((x) => riga(x.periodo, x.netto, { nota: x.nota })), riga('Totale', d.prossimiTot, { classe: 'totale' })]
        : el('p', { class: 'p-nota' }, 'Nessun soggiorno in arrivo.')),
    el('p', { class: 'p-nota ang-nota' }, d.sync, el('br'),
      'Incassato = quello che ti resta dopo commissioni e imposta del 21%, nel mese del check-in. ',
      'Speso = quello che registri in "Altri costi" (anche da BudJet).'),
  ];
  radice.replaceChildren(...parti.filter(Boolean));
}
