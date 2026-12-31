// Finto Google Sheets in memoria per provare apps-script/Api.gs con node --test.
// Riproduce solo ciò che l'API usa. Le colonne con formule (Ciclo, Gruppo, Netto)
// sono protette: se l'API ci scrive, il test fallisce.
import fs from 'node:fs';
import vm from 'node:vm';

class FintoRange {
  constructor(foglio, riga, col, nr, nc) {
    Object.assign(this, { foglio, riga, col, nr, nc });
  }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nr; r++) {
      const riga = [];
      for (let c = 0; c < this.nc; c++) riga.push(this.foglio.cella(this.riga + r, this.col + c));
      out.push(riga);
    }
    return out;
  }
  getDisplayValues() {
    return this.getValues().map((r) => r.map((x) => (x instanceof Date ? x.toISOString() : String(x))));
  }
  getValue() { return this.foglio.cella(this.riga, this.col); }
  getFormula() { return this.foglio.formule.has(this.col) ? '=FORMULA' : ''; }
  setValues(valori) {
    if (valori.length !== this.nr || valori.some((r) => r.length !== this.nc)) throw new Error('setValues: dimensioni sbagliate');
    for (let c = 0; c < this.nc; c++) this.foglio.controllaScrivibile(this.col + c);
    valori.forEach((r, i) => r.forEach((x, j) => this.foglio.scrivi(this.riga + i, this.col + j, x)));
  }
  setValue(x) { this.setValues([[x]]); }
  sort(spec) {
    const chiavi = (Array.isArray(spec) ? spec : [spec]).map((s) => (typeof s === 'number' ? { column: s, ascending: true } : s));
    const blocco = this.getValues();
    const conf = (a, b) => {
      for (const k of chiavi) {
        let x = a[k.column - this.col], y = b[k.column - this.col];
        if (x instanceof Date) x = x.getTime();
        if (y instanceof Date) y = y.getTime();
        if (x === y) continue;
        const d = x < y ? -1 : 1;
        return k.ascending === false ? -d : d;
      }
      return 0;
    };
    if (this.foglio.guastoOrdinamento) throw new Error('ordinamento guasto (finto)');
    blocco.sort(conf);
    this.foglio.ordinamenti++;
    blocco.forEach((r, i) => r.forEach((x, j) => this.foglio.scrivi(this.riga + i, this.col + j, x, true)));
  }
}

export class FintoFoglio {
  // righe: array di array (riga 1 = intestazione). formule: colonne (1 = A) calcolate dal foglio.
  constructor(nome, righe, { maxRighe = 50, formule = [] } = {}) {
    this.nome = nome;
    this.dati = righe.map((r) => r.slice());
    this.maxRighe = Math.max(maxRighe, righe.length);
    this.formule = new Set(formule);
    this.ordinamenti = 0;
    this.filtro = null;
  }
  getName() { return this.nome; }
  cella(r, c) { const x = this.dati[r - 1]?.[c - 1]; return x === undefined || x === null ? '' : x; }
  controllaScrivibile(c) {
    if (this.formule.has(c)) throw new Error(`scrittura nella colonna ${c} di ${this.nome}, che è una formula`);
  }
  scrivi(r, c, x, daOrdinamento = false) {
    if (r > this.maxRighe) throw new Error(`riga ${r} oltre il limite del foglio`);
    if (!daOrdinamento) this.controllaScrivibile(c);
    while (this.dati.length < r) this.dati.push([]);
    this.dati[r - 1][c - 1] = x;
  }
  getRange(a, b, c, d) {
    if (typeof a === 'string') throw new Error('notazione A1 non supportata dal finto foglio: ' + a);
    return new FintoRange(this, a, b, c ?? 1, d ?? 1);
  }
  getMaxRows() { return this.maxRighe; }
  getLastRow() {
    for (let r = this.dati.length; r >= 1; r--) if ((this.dati[r - 1] || []).some((x) => x !== '' && x != null)) return r;
    return 0;
  }
  getLastColumn() { return Math.max(...this.dati.map((r) => r.length)); }
  insertRowsAfter(_dopo, n) { this.maxRighe += n; }
  deleteRow(r) { this.dati.splice(r - 1, 1); this.maxRighe -= 1; }
  getFilter() { return this.filtro; }
}

export class FintoSS {
  constructor(fogli) { this.fogli = fogli; }
  getSheetByName(n) { return this.fogli.find((f) => f.getName() === n) || null; }
  getSpreadsheetTimeZone() { return 'Europe/Rome'; }
}

// Carica Api.gs in un contesto isolato con i servizi Apps Script finti.
// guastoProprieta(k): se restituisce true, setProperty(k) lancia un errore (quota piena, servizio giù).
// libreria: finta libreria Angoletto (cruscottoPerBudjet) per l'azione 'angoletto'.
export function caricaApi({ ss, angoletto = {}, proprieta = {}, lockLibero = true, guastoProprieta = () => false, libreria = null }) {
  const props = { ...proprieta };
  const pad = (n) => String(n).padStart(2, '0');
  const contesto = {
    SpreadsheetApp: {
      getActive: () => ss,
      openById: (id) => {
        if (!angoletto[id]) throw new Error('foglio ' + id + ' non trovato');
        return angoletto[id];
      },
      flush: () => {},
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => {
          if (guastoProprieta(k)) throw new Error('proprietà guaste (finto)');
          props[k] = String(v);
        },
        deleteProperty: (k) => { delete props[k]; },
        getProperties: () => ({ ...props }),
      }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => lockLibero, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ contenuto: s, setMimeType() { return this; } }),
    },
    Utilities: {
      formatDate: (d, _tz, f) => {
        if (f === 'yyyy-MM-dd') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        throw new Error('formato non supportato: ' + f);
      },
    },
    Logger: { log: () => {} },
    Angoletto: libreria || { cruscottoPerBudjet: () => { throw new Error('libreria Angoletto non caricata'); } },
    Date, // stesse date del test, così "instanceof Date" funziona dentro Api.gs
  };
  vm.createContext(contesto);
  for (const f of ['Api.gs', 'Addebiti.gs']) {
    vm.runInContext(fs.readFileSync(new URL(`../apps-script/${f}`, import.meta.url), 'utf8'), contesto);
  }
  const chiama = (o) => JSON.parse(o.contenuto);
  return {
    props,
    // Funzioni interne dello script (nome con _), per provarle con una data scelta
    esegui: (nome, ...args) => contesto[nome](...args),
    get: (parametri) => chiama(contesto.doGet({ parameter: parametri })),
    post: (corpo) => chiama(contesto.doPost({ postData: { contents: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) } })),
  };
}
