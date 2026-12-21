// Pagina "Angoletto" (Compito 8): il cruscotto della casa vacanze, gli stessi numeri dell'app
// dell'Angoletto, calcolati dal suo script (azione 'angoletto' dell'API). Sola lettura: le spese
// della casa vacanze si registrano dal pannello (Casa vacanze).
// datiAngoletto è pura (si prova con node --test); disegnaAngoletto scrive nella pagina.

import { formatEuro } from './logic.js?v=202612211536';
import { el } from './dom.js?v=202612211536';
import { scheda, riga } from './pagine.js?v=202612211536';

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

// ---------- calendario del mese ----------

const NOMI_MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
// Il foglio scrive i canali come li manda Lodgify ("Booking.com", "Airbnb"…): conta l'inizio del nome.
const CANALI_NOTI = ['airbnb', 'booking', 'diretto'];
export const chiaveCanale = (c) => {
  const n = String(c || '').trim().toLowerCase();
  return CANALI_NOTI.find((k) => n.startsWith(k)) || 'altro';
};
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daIso = (s) => { const [a, m, g] = String(s).split('-').map(Number); return new Date(a, m - 1, g); };
const breve = (s) => { const d = daIso(s); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };

// mese: 'AAAA-MM'. Ogni giorno ha una "mattina" (la notte prima: soggiorno che parte o continua)
// e una "sera" (la notte di quel giorno). Arrivo = solo sera colorata, partenza = solo mattina.
export function datiCalendario(soggiorni, mese, oggi = new Date()) {
  const [anno, m] = mese.split('-').map(Number);
  const giorni = new Date(anno, m, 0).getDate();
  const notte = new Map(); // 'AAAA-MM-GG' → indice del soggiorno che dorme quella notte
  (soggiorni || []).forEach((s, i) => {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s.dal) || !/^\d{4}-\d{2}-\d{2}$/.test(s.al)) return;
    // Al massimo 400 notti per soggiorno: una data sbagliata non blocca il telefono.
    // Due soggiorni sulla stessa notte (non dovrebbe capitare): vale l'ultimo dell'elenco.
    let n = 0;
    for (let d = daIso(s.dal); iso(d) < s.al && n < 400; d.setDate(d.getDate() + 1), n++) notte.set(iso(d), i);
  });
  const perCanale = new Map();
  let prenotate = 0;
  const celle = [];
  for (let g = 1; g <= giorni; g++) {
    const d = new Date(anno, m - 1, g);
    const ieri = new Date(anno, m - 1, g - 1);
    const sera = notte.has(iso(d)) ? notte.get(iso(d)) : null;
    const mattina = notte.has(iso(ieri)) ? notte.get(iso(ieri)) : null;
    if (sera !== null) {
      prenotate++;
      const c = soggiorni[sera].canale;
      perCanale.set(c, (perCanale.get(c) || 0) + 1);
    }
    celle.push({
      giorno: g,
      data: iso(d),
      mattina: mattina === null ? null : chiaveCanale(soggiorni[mattina].canale),
      sera: sera === null ? null : chiaveCanale(soggiorni[sera].canale),
      nomeMattina: mattina === null ? '' : soggiorni[mattina].canale,
      nomeSera: sera === null ? '' : soggiorni[sera].canale,
      soggiorno: sera !== null ? sera : mattina, // tocco: il soggiorno della sera, altrimenti quello che parte
      oggi: iso(d) === iso(oggi),
    });
  }
  const vuoteIniziali = (new Date(anno, m - 1, 1).getDay() + 6) % 7; // lunedì = 0
  return {
    mese,
    titolo: `${NOMI_MESI[m - 1]} ${anno}`,
    vuoteIniziali,
    celle,
    prenotate,
    libere: giorni - prenotate,
    perCanale: [...perCanale.entries()].sort((a, b) => b[1] - a[1]).map(([canale, notti]) => ({ canale, notti, chiave: chiaveCanale(canale) })),
  };
}

export function spostaMese(mese, passi) {
  const [a, m] = mese.split('-').map(Number);
  const d = new Date(a, m - 1 + passi, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function dettaglioSoggiorno(s) {
  if (!s) return null;
  const notti = num(s.notti) !== null ? `${s.notti} ${s.notti === 1 ? 'notte' : 'notti'}` : '';
  return { periodo: `${breve(s.dal)} → ${breve(s.al)}`, nota: [s.canale, notti].filter(Boolean).join(' · '), netto: euro(s.netto) };
}

// Il soggiorno toccato si ricorda con arrivo e partenza, non con la posizione nell'elenco:
// un aggiornamento in sottofondo può cambiare l'ordine.
export const chiaveSoggiorno = (s) => (s ? `${s.dal}|${s.al}` : null);

// scelta: { anno, mese ('AAAA-MM'), soggiorno (chiave 'dal|al' del soggiorno toccato) }
export function datiAngoletto(d, scelta = {}, oggi = new Date()) {
  if (!d) return null;
  const anno = scelta.anno && d.perAnno && d.perAnno[scelta.anno] ? scelta.anno : d.anno;
  const perAnno = (d.perAnno && d.perAnno[anno]) || { annoTot: d.annoTot, tabella: d.tabella };
  const mese = scelta.mese || iso(oggi).slice(0, 7);
  const soggiorni = Array.isArray(d.soggiorni) ? d.soggiorni : null;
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
    anno,
    // Calendario: solo se lo script dell'Angoletto manda i soggiorni (versione della libreria recente)
    calendario: soggiorni ? datiCalendario(soggiorni, mese, oggi) : null,
    soggiorni: soggiorni || [],
    sceltoChiave: scelta.soggiorno || null,
    soggiornoScelto: soggiorni && scelta.soggiorno ? dettaglioSoggiorno(soggiorni.find((s) => chiaveSoggiorno(s) === scelta.soggiorno)) : null,
    anni: [...(d.anni || [])].sort((a, b) => b - a),
    annoTot: tre(perAnno.annoTot),
    tabella: (perAnno.tabella || []).map((t) => ({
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
export function disegnaAngoletto(radice, d, { stato = '', scegliAnno = () => {}, scegliMese = () => {}, scegliSoggiorno = () => {} } = {}) {
  const testa = el('header', { class: 'testa' }, el('span', {}, "L'Angoletto di Mirtilla"), el('span', {}, stato));
  if (!d) {
    radice.replaceChildren(testa, el('p', { class: 'vuoto-pagina' }, stato.startsWith('aggiorno') ? 'Carico i dati della casa vacanze…' : 'Dati della casa vacanze non disponibili.'));
    return;
  }
  const treBlocchi = (t) => el('div', { class: 'tre' }, t.map((x) =>
    el('div', {}, el('small', {}, x.nome), el('b', { class: x.tono }, x.valore))));

  const scelta = el('select', { class: 'scegli-anno', 'aria-label': 'Anno', onchange: (e) => {
    // Su iPhone il selettore resta attivo dopo la scelta e la pagina non si ridisegna finché lo si lascia: lo si lascia subito.
    e.target.blur();
    scegliAnno(Number(e.target.value));
  } },
    d.anni.map((a) => el('option', { value: String(a), ...(a === d.anno ? { selected: true } : {}) }, String(a))));

  const parti = [
    testa,
    d.avviso ? el('p', { class: 'ang-avviso', role: 'status' }, d.avviso) : null,
    scheda(d.mese.titolo, treBlocchi(d.mese.tre)),
    d.calendario ? schedaCalendario(d.calendario, d.soggiornoScelto, scegliMese, scegliSoggiorno, d.soggiorni, d.sceltoChiave) : null,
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

const GIORNI_SETTIMANA = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

function schedaCalendario(c, scelto, scegliMese, scegliSoggiorno, soggiorni, sceltoChiave) {
  const freccia = (testo, etichetta, passi) => el('button', { type: 'button', class: 'cal-freccia', 'aria-label': etichetta, onclick: () => scegliMese(passi) }, testo);
  const cella = (x) => {
    const classi = ['cal-giorno'];
    if (x.oggi) classi.push('oggi');
    if (x.mattina && x.sera) classi.push('pieno'); // notte in mezzo a un soggiorno o cambio ospiti
    else if (x.mattina || x.sera) classi.push('mezzo'); // solo arrivo o solo partenza
    // Mezza cella colorata: a sinistra la mattina (partenza), a destra la sera (arrivo)
    const stile = `--mattina: var(--canale-${x.mattina || 'libero'}); --sera: var(--canale-${x.sera || 'libero'})`;
    const partenza = x.nomeMattina && (x.mattina !== x.sera || !x.sera) ? `, partenza ${x.nomeMattina}` : '';
    const etichetta = `${x.giorno}${x.oggi ? ' (oggi)' : ''}${x.sera ? `, notte ${x.nomeSera}` : ', notte libera'}${partenza}`;
    const chiave = chiaveSoggiorno(soggiorni[x.soggiorno]);
    return x.soggiorno !== null
      ? el('button', { type: 'button', class: classi.join(' '), style: stile, 'aria-label': etichetta, 'data-data': x.data,
        'aria-pressed': chiave === sceltoChiave ? 'true' : 'false', onclick: () => scegliSoggiorno(chiave, x.data) }, String(x.giorno))
      : el('span', { class: classi.join(' '), style: stile, role: 'img', 'aria-label': etichetta }, String(x.giorno));
  };
  return el('section', { class: 'scheda calendario' },
    el('div', { class: 'scheda-testa' },
      freccia('‹', 'Mese precedente', -1),
      el('h2', { 'aria-live': 'polite' }, c.titolo),
      freccia('›', 'Mese successivo', 1)),
    el('div', { class: 'cal-griglia' },
      GIORNI_SETTIMANA.map((g) => el('span', { class: 'cal-intesta', 'aria-hidden': 'true' }, g)),
      Array.from({ length: c.vuoteIniziali }, () => el('span', { class: 'cal-vuota', 'aria-hidden': 'true' })),
      c.celle.map(cella)),
    el('p', { class: 'cal-riepilogo' },
      el('b', {}, `${c.prenotate} ${c.prenotate === 1 ? 'notte prenotata' : 'notti prenotate'}`), ` · ${c.libere} ${c.libere === 1 ? 'libera' : 'libere'}`),
    c.perCanale.length ? el('p', { class: 'cal-canali' }, c.perCanale.map((x) =>
      el('span', {}, el('i', { class: `pallino canale-${x.chiave}`, 'aria-hidden': 'true' }), `${x.canale} ${x.notti}`))) : null,
    scelto ? riga(scelto.periodo, scelto.netto, { nota: scelto.nota, classe: 'cal-scelto' }) : null);
}
