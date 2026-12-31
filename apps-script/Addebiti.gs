/**
 * Addebito automatico delle carte di credito.
 *
 * addebitiCarte() gira ogni mattina (attivatore a tempo di questo progetto, tra le 5 e le 6: lontano dalle
 * spese ricorrenti dello script vecchio). Per ogni estratto conto già scaduto crea UN giroconto
 * Principale → carta, con la data dell'addebito:
 *   importo = uscite della carta nel periodo dell'estratto − entrate (storni) dello stesso periodo.
 *
 * Un estratto si elabora una volta sola. Lo si riconosce dal codice nelle note ("Addebito Amex 2027-01",
 * con il mese dell'addebito) e dalla proprietà "addebito:Amex:2027-01", che ricorda anche il totale di allora:
 * così un importo corretto a mano resta com'è e una spesa cambiata dopo viene solo segnalata.
 */

const ADDEBITI = {
  DAL: 20270101,        // i movimenti precedenti non contano
  PRIMO_MESE: [2027, 0], // primo mese di addebito (0 = gennaio)
  DA: 'Principale',
  GIORNI_AVVISO: 90,    // quanto indietro si guarda per gli avvisi
  // giorno: giorno dell'addebito (31 = ultimo del mese). chiusura: ultimo giorno dell'estratto nel mese
  // dell'addebito; 0 = l'estratto è il mese solare precedente.
  CARTE: [
    { conto: 'Amex', giorno: 27, chiusura: 14 },
    { conto: 'Ego C', giorno: 10, chiusura: 0 },
    { conto: 'Ego B', giorno: 31, chiusura: 0 }
  ]
};

/** Funzione dell'attivatore giornaliero. Se fallisce, Google avvisa per email e il giorno dopo si recupera. */
function addebitiCarte() {
  registraAddebiti_(SpreadsheetApp.getActive(), new Date());
}

function registraAddebiti_(ss, oggi) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('foglio occupato: addebiti rimandati al prossimo giro');
  try {
    const sh = ss.getSheetByName(API.MOV);
    const movimenti = leggiMovimenti_(sh);
    const props = PropertiesService.getScriptProperties();
    const fatti = props.getProperties();
    let prossimo = Math.max(maxId_(movimenti), Number(fatti.ULTIMO_ID) || 0) + 1;
    const creati = [];
    estrattiScaduti_(oggi).forEach(function (e) {
      if (fatti[e.chiave]) return;
      let totale = totaleEstratto_(movimenti, e);
      let id = null;
      const esistenti = addebitiDi_(movimenti, e);
      if (esistenti.length) {
        id = String(esistenti[0][MCOL.ID - 1]);
        // Creato da qui ma non ricordato (giro interrotto a metà): vale il totale di allora, cioè il suo importo.
        if (String(esistenti[0][MCOL.NOTE - 1]).indexOf(e.codice + ' · spese dal ') >= 0) totale = arrotonda_(Number(esistenti[0][MCOL.IMPORTO - 1]) || 0);
      } else if (totale > 0) {
        id = formatId_(prossimo++);
        scriviInFondo_(sh, [{
          data: e.addebito, tipo: 'Giroconto', conto: ADDEBITI.DA, dest: e.conto, categoria: 'Giroconto', sotto: 'Tra conti',
          desc: 'Addebito ' + e.conto, importo: totale, stato: '',
          note: e.codice + ' · spese dal ' + giornoMese_(numeroData_(e.dal) < ADDEBITI.DAL ? new Date(2027, 0, 1) : e.dal) + ' al ' + giornoMese_(e.al)
        }], [id]);
        SpreadsheetApp.flush(); // prima il foglio, poi la memoria: se la scrittura fallisce si riprova domani
        props.setProperty('ULTIMO_ID', String(prossimo - 1));
        creati.push(id);
      }
      props.setProperty(e.chiave, JSON.stringify({ totale: totale, id: id }));
    });
    if (creati.length) {
      ordinaMovimenti_(sh);
      SpreadsheetApp.flush();
    }
    return creati;
  } finally {
    lock.releaseLock();
  }
}

/** Per lo stato dell'app: un guasto qui non deve impedire di leggere il resto. */
function avvisiCarteSicuri_(movimenti, oggi) {
  try { return avvisiCarte_(movimenti, oggi); } catch (err) {
    return ['Controllo degli addebiti delle carte non riuscito: ' + (err && err.message || err)];
  }
}

/** Avvisi per l'app: storni oltre le spese, spese cambiate dopo l'addebito, addebito non ancora registrato. */
function avvisiCarte_(movimenti, oggi) {
  const fatti = PropertiesService.getScriptProperties().getProperties();
  const limite = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - ADDEBITI.GIORNI_AVVISO);
  const avvisi = [];
  estrattiScaduti_(oggi).forEach(function (e) {
    if (e.addebito < limite) return;
    const totale = totaleEstratto_(movimenti, e);
    const giroconto = addebitiDi_(movimenti, e)[0];
    const nome = 'Addebito ' + e.conto + ' del ' + giornoMese_(e.addebito) + ': ';
    if (!fatti[e.chiave]) {
      if (!giroconto && totale > 0 && numeroData_(e.addebito) < numeroData_(oggi)) {
        avvisi.push(nome + 'non è ancora stato registrato (' + euro_(totale) + ').');
      }
      return;
    }
    const prima = JSON.parse(fatti[e.chiave]);
    const importo = giroconto ? arrotonda_(Number(giroconto[MCOL.IMPORTO - 1]) || 0) : null;
    const resta = giroconto ? ' Il giroconto ' + giroconto[MCOL.ID - 1] + ' resta di ' + euro_(importo) + '.'
      : prima.id ? ' Il giroconto ' + prima.id + ' non c\'è più e non viene ricreato.' : ' Nessun giroconto creato.';
    if (totale < 0) {
      avvisi.push(nome + 'gli storni superano le spese di ' + euro_(-totale) + '.' + resta);
    } else if (totale !== prima.totale && totale !== importo) {
      avvisi.push(nome + 'le spese dell\'estratto sono cambiate da ' + euro_(prima.totale) + ' a ' + euro_(totale) + '.' + resta);
    }
  });
  return avvisi;
}

/** Estratti con data di addebito già arrivata, dal più vecchio, dal primo mese a oggi. */
function estrattiScaduti_(oggi) {
  const out = [];
  const fine = new Date(oggi.getFullYear(), oggi.getMonth(), 1);
  for (let m = new Date(ADDEBITI.PRIMO_MESE[0], ADDEBITI.PRIMO_MESE[1], 1); m <= fine; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    ADDEBITI.CARTE.forEach(function (c) {
      const e = estratto_(c, m.getFullYear(), m.getMonth());
      if (numeroData_(e.addebito) <= numeroData_(oggi)) out.push(e);
    });
  }
  return out.sort(function (a, b) { return a.addebito - b.addebito; });
}

/** Estratto che si addebita nel mese dato (0 = gennaio). Il giorno 0 di un mese è l'ultimo del mese prima. */
function estratto_(carta, anno, mese) {
  const ultimo = new Date(anno, mese + 1, 0).getDate();
  const sigla = anno + '-' + String(mese + 1).padStart(2, '0');
  return {
    conto: carta.conto,
    dal: new Date(anno, mese - 1, carta.chiusura + 1),
    al: new Date(anno, mese, carta.chiusura),
    addebito: new Date(anno, mese, Math.min(carta.giorno, ultimo)),
    codice: 'Addebito ' + carta.conto + ' ' + sigla,
    chiave: 'addebito:' + carta.conto + ':' + sigla
  };
}

function totaleEstratto_(movimenti, e) {
  const dal = Math.max(numeroData_(e.dal), ADDEBITI.DAL), al = numeroData_(e.al);
  return arrotonda_(movimenti.reduce(function (tot, r) {
    const data = r[MCOL.DATA - 1], tipo = r[MCOL.TIPO - 1];
    if (r[MCOL.CONTO - 1] !== e.conto || !(data instanceof Date)) return tot;
    const n = numeroData_(data);
    if (n < dal || n > al) return tot;
    const importo = Number(r[MCOL.IMPORTO - 1]) || 0;
    return tot + (tipo === 'Uscita' ? importo : tipo === 'Entrata' ? -importo : 0);
  }, 0));
}

/** Giroconti già presenti per quell'estratto, riconosciuti dal codice nelle note. */
function addebitiDi_(movimenti, e) {
  return movimenti.filter(function (r) {
    if (r[MCOL.TIPO - 1] !== 'Giroconto') return false;
    const note = String(r[MCOL.NOTE - 1]), i = note.indexOf(e.codice);
    return i >= 0 && !/\d/.test(note.charAt(i + e.codice.length));
  });
}

function numeroData_(d) {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function giornoMese_(d) {
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
}

function euro_(n) {
  return n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €';
}
