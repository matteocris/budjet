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
 *
 * Imposta di bollo (solo le carte con "bollo"): se le spese dell'estratto, bollo escluso, superano la soglia,
 * prima del giroconto si aggiunge una Uscita sulla carta alla data di chiusura, con "Bollo Amex 2027-01" nelle
 * note e la proprietà "bollo:Amex:2027-01", che ne ricorda ID e importo. Anche il bollo si scrive una volta sola.
 */

const ADDEBITI = {
  DAL: 20270101,        // i movimenti precedenti non contano
  PRIMO_MESE: [2027, 0], // primo mese di addebito (0 = gennaio)
  DA: 'Principale',
  GIORNI_VICINI: 7,     // un giroconto a mano entro 7 giorni dall'addebito vale come addebito di quell'estratto
  GIORNI_AVVISO: 90,    // quanto indietro si guarda per gli avvisi
  // giorno: giorno dell'addebito (31 = ultimo del mese). chiusura: ultimo giorno dell'estratto nel mese
  // dell'addebito; 0 = l'estratto è il mese solare precedente.
  // bollo: si aggiunge solo se le spese superano la soglia (la soglia esatta non basta); null = spento.
  CARTE: [
    { conto: 'Amex', giorno: 27, chiusura: 14, bollo: { soglia: 77.47, importo: 2 } },
    { conto: 'Ego C', giorno: 10, chiusura: 0, bollo: null },
    { conto: 'Ego B', giorno: 31, chiusura: 0, bollo: null }
  ],
  BOLLO_CAT: 'Personale',
  BOLLO_SUB: 'Abbonamenti'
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
    let movimenti = leggiMovimenti_(sh);
    const props = PropertiesService.getScriptProperties();
    const fatti = props.getProperties();
    let prossimo = Math.max(maxId_(movimenti), Number(fatti.ULTIMO_ID) || 0) + 1;
    const creati = [], rimandati = [];
    estrattiScaduti_(oggi).forEach(function (e) {
      if (fatti[e.chiave]) return;
      let id = null;
      const esistenti = addebitiDi_(movimenti, e);
      // Creato da qui ma non ricordato: giro interrotto a metà, l'estratto è già stato elaborato.
      const interrotto = esistenti.length > 0 && String(esistenti[0][MCOL.NOTE - 1]).indexOf(e.codice + ' · spese dal ') >= 0;

      let bollo = bolloRicordato_(fatti, e);
      let compreso = bollo; // il bollo che il giroconto comprende
      if (e.bollo && !bollo) {
        const presente = movimenti.filter(function (r) { return eBollo_(r, e); })[0];
        if (presente) {
          bollo = { id: String(presente[MCOL.ID - 1]), importo: arrotonda_(Number(presente[MCOL.IMPORTO - 1]) || 0) };
          // Dopo un giro interrotto, un bollo senza il codice è stato inserito a mano più tardi.
          if (!interrotto || String(presente[MCOL.NOTE - 1]).indexOf(e.codiceBollo) >= 0) compreso = bollo;
        } else if (!interrotto && speseEstratto_(movimenti, e, null) > e.bollo.soglia) {
          if (!categoriaBollo_(ss)) {
            // Solo questo estratto aspetta: le altre carte vanno avanti, l'errore si dà alla fine.
            rimandati.push(e.codice + ' rimandato: per l\'imposta di bollo manca ' + ADDEBITI.BOLLO_CAT + ' / ' + ADDEBITI.BOLLO_SUB + ' in Categorie');
            return;
          }
          compreso = bollo = { id: formatId_(prossimo), importo: e.bollo.importo };
          scriviBollo_(sh, e, bollo);
          prossimo++;
          props.setProperty('ULTIMO_ID', String(prossimo - 1));
          creati.push(bollo.id);
          movimenti = leggiMovimenti_(sh);
        }
        if (bollo) props.setProperty(e.chiaveBollo, JSON.stringify(bollo));
      }

      const totale = totaleEstratto_(movimenti, e);
      let spese = speseEstratto_(movimenti, e, bollo);
      if (esistenti.length) {
        id = String(esistenti[0][MCOL.ID - 1]);
        // Giro interrotto: valgono le spese di allora, cioè l'importo del giroconto meno il bollo.
        if (interrotto) spese = arrotonda_((Number(esistenti[0][MCOL.IMPORTO - 1]) || 0) - (compreso ? compreso.importo : 0));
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
      // totale: le spese senza bollo, così aggiungerlo, correggerlo o eliminarlo non sembra una spesa cambiata.
      // conBollo: il giroconto è stato creato da qui con il bollo dentro.
      props.setProperty(e.chiave, JSON.stringify({ totale: spese, id: id, conBollo: !!compreso && !(esistenti.length && !interrotto) }));
    });
    if (creati.length) {
      ordinaMovimenti_(sh);
      SpreadsheetApp.flush();
    }
    if (rimandati.length) throw new Error(rimandati.join('; '));
    return creati;
  } finally {
    lock.releaseLock();
  }
}

function categoriaBollo_(ss) {
  return leggiCategorie_(ss).righe.some(function (c) {
    return c.tipo === 'Uscita' && c.categoria === ADDEBITI.BOLLO_CAT && c.sottocategoria === ADDEBITI.BOLLO_SUB;
  });
}

function scriviBollo_(sh, e, bollo) {
  scriviInFondo_(sh, [{
    data: e.al, tipo: 'Uscita', conto: e.conto, dest: '', categoria: ADDEBITI.BOLLO_CAT, sotto: ADDEBITI.BOLLO_SUB,
    desc: 'Imposta di bollo ' + e.conto, importo: bollo.importo, stato: '', note: e.codiceBollo
  }], [bollo.id]);
  SpreadsheetApp.flush();
}

/** Per lo stato dell'app: un guasto qui non deve impedire di leggere il resto. */
function avvisiCarteSicuri_(movimenti, oggi) {
  try { return avvisiCarte_(movimenti, oggi); } catch (err) {
    return ['Controllo degli addebiti delle carte non riuscito: ' + (err && err.message || err)];
  }
}

/** Avvisi per l'app: storni oltre le spese, spese cambiate dopo l'addebito, addebito non ancora registrato, bollo fuori dal giroconto. */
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
    const spese = speseEstratto_(movimenti, e, bolloRicordato_(fatti, e));
    const bollo = arrotonda_(totale - spese);
    const importo = giroconto ? arrotonda_(Number(giroconto[MCOL.IMPORTO - 1]) || 0) : null;
    const resta = giroconto ? ' Il giroconto ' + giroconto[MCOL.ID - 1] + ' resta di ' + euro_(importo) + '.'
      : prima.id ? ' Il giroconto ' + prima.id + ' non c\'è più e non viene ricreato.' : ' Nessun giroconto creato.';
    if (totale < 0) {
      avvisi.push(nome + 'gli storni superano le spese di ' + euro_(-totale) + '.' + resta);
    } else if (spese !== prima.totale && totale !== importo) {
      avvisi.push(nome + 'le spese dell\'estratto' + (bollo ? ' (senza il bollo)' : '') + ' sono cambiate da ' + euro_(prima.totale) + ' a ' + euro_(spese) + '.' + resta);
    } else if (!prima.conBollo && giroconto && bollo > 0 && importo < totale) {
      avvisi.push(nome + 'il giroconto ' + giroconto[MCOL.ID - 1] + ' di ' + euro_(importo) + ' non comprende l\'imposta di bollo di ' + euro_(bollo) +
        '. Con il bollo l\'estratto è di ' + euro_(totale) + ': se è stato addebitato così, correggi l\'importo del giroconto.');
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
  const primo = new Date(anno, mese, 1);
  anno = primo.getFullYear(); mese = primo.getMonth(); // accetta anche il mese -1 o 12
  const ultimo = new Date(anno, mese + 1, 0).getDate();
  const sigla = anno + '-' + String(mese + 1).padStart(2, '0');
  return {
    conto: carta.conto,
    dal: new Date(anno, mese - 1, carta.chiusura + 1),
    al: new Date(anno, mese, carta.chiusura),
    addebito: new Date(anno, mese, Math.min(carta.giorno, ultimo)),
    codice: 'Addebito ' + carta.conto + ' ' + sigla,
    chiave: 'addebito:' + carta.conto + ':' + sigla,
    bollo: carta.bollo,
    codiceBollo: 'Bollo ' + carta.conto + ' ' + sigla,
    chiaveBollo: 'bollo:' + carta.conto + ':' + sigla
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

/** Totale dell'estratto senza i bolli, riconosciuti dal testo o dall'ID ricordato. */
function speseEstratto_(movimenti, e, bollo) {
  return totaleEstratto_(movimenti.filter(function (r) {
    return !(bollo && String(r[MCOL.ID - 1]) === bollo.id) && !testoBollo_(r, e);
  }), e);
}

/** { id, importo } del bollo già messo (o trovato) per quell'estratto, anche se poi è stato eliminato; altrimenti null. */
function bolloRicordato_(fatti, e) {
  return fatti[e.chiaveBollo] ? JSON.parse(fatti[e.chiaveBollo]) : null;
}

/** Il bollo di quell'estratto: con il suo codice nelle note, oppure scritto a mano, senza codice, nel periodo. */
function eBollo_(r, e) {
  if (!testoBollo_(r, e)) return false;
  const codice = String(r[MCOL.NOTE - 1]).match(new RegExp('Bollo ' + e.conto + ' \\d{4}-\\d{2}(?!\\d)'));
  if (codice) return codice[0] === e.codiceBollo;
  const data = r[MCOL.DATA - 1];
  return data instanceof Date && numeroData_(data) >= numeroData_(e.dal) && numeroData_(data) <= numeroData_(e.al);
}

/**
 * Uscita della carta che è l'imposta di bollo dell'estratto: "bollo Amex" con qualsiasi importo, oppure l'importo del
 * bollo con "imposta di bollo", "bollo carta", "bollo estratto conto" o solo "bollo". Nel dubbio non lo è: il bollo su
 * una fattura, per esempio, ha lo stesso importo.
 */
function testoBollo_(r, e) {
  if (!e.bollo || r[MCOL.TIPO - 1] !== 'Uscita' || r[MCOL.CONTO - 1] !== e.conto) return false;
  const campi = [String(r[MCOL.DESC - 1]).trim(), String(r[MCOL.NOTE - 1]).trim()];
  const testo = campi.join(' · ');
  if (new RegExp('(^|[^a-zà-ù])bollo ' + e.conto, 'i').test(testo)) return true;
  if (Number(r[MCOL.IMPORTO - 1]) !== e.bollo.importo || /fattur|ricevut|marc(a|he)|c\/c/i.test(testo)) return false;
  return /imposta di bollo|(^|[^a-zà-ù])bollo (della |dell'|di )?(carta|estratto)/i.test(testo) ||
    campi.some(function (x) { return /^bollo$/i.test(x); });
}

/**
 * Giroconti già presenti per quell'estratto: quelli con il codice nelle note; se mancano, quelli scritti a mano
 * nel foglio senza alcun codice, dal Principale alla carta e vicini alla data di addebito.
 */
function addebitiDi_(movimenti, e) {
  const dellaCarta = movimenti.filter(function (r) { return r[MCOL.TIPO - 1] === 'Giroconto' && r[MCOL.DEST - 1] === e.conto; });
  const conCodice = dellaCarta.filter(function (r) { return codiceNelleNote_(r[MCOL.NOTE - 1], e.conto) === e.codice; });
  if (conCodice.length) return conCodice;
  return dellaCarta.filter(function (r) {
    return r[MCOL.CONTO - 1] === ADDEBITI.DA && !pagamentoExtra_(r[MCOL.NOTE - 1]) && !codiceNelleNote_(r[MCOL.NOTE - 1], e.conto) &&
      r[MCOL.DATA - 1] instanceof Date && distanzaGiorni_(r[MCOL.DATA - 1], e.addebito) <= ADDEBITI.GIORNI_VICINI;
  });
}

/** La parola "extra" nelle note: pagamento in più alla carta, che non sostituisce l'addebito dell'estratto. */
function pagamentoExtra_(note) {
  return /(^|[^a-zà-ù])extra([^a-zà-ù]|$)/i.test(String(note));
}

/** "Addebito Amex 2027-01" se le note contengono il codice di un estratto di quella carta, altrimenti ''. */
function codiceNelleNote_(note, conto) {
  const m = String(note).match(new RegExp('Addebito ' + conto + ' \\d{4}-\\d{2}(?!\\d)'));
  return m ? m[0] : '';
}

/**
 * Giroconto Principale → carta registrato a mano dall'app: aggiunge da solo codice e descrizione dell'estratto
 * più vicino. Restituisce l'avviso per l'app: abbinato a quell'estratto (che non avrà il giroconto automatico),
 * oppure estratto già addebitato (il nuovo resta un pagamento in più). Con "extra" nelle note non fa nulla.
 */
function completaAddebito_(v, movimenti) {
  if (v.tipo !== 'Giroconto' || v.conto !== ADDEBITI.DA || codiceNelleNote_(v.note, v.dest) || pagamentoExtra_(v.note)) return '';
  const carta = ADDEBITI.CARTE.filter(function (c) { return c.conto === v.dest; })[0];
  if (!carta) return '';
  const inizio = new Date(ADDEBITI.PRIMO_MESE[0], ADDEBITI.PRIMO_MESE[1], 1);
  const vicini = [-1, 0, 1]
    .map(function (k) { return estratto_(carta, v.data.getFullYear(), v.data.getMonth() + k); })
    .filter(function (e) { return e.addebito >= inizio && distanzaGiorni_(v.data, e.addebito) <= ADDEBITI.GIORNI_VICINI; });
  if (!vicini.length) return '';
  const e = vicini[0];
  const gia = addebitiDi_(movimenti, e);
  if (gia.length) return e.codice + ' è già registrato (' + gia[0][MCOL.ID - 1] + '): ora i giroconti sono due';
  v.note = [e.codice, v.note].filter(String).join(' · ');
  if (!v.desc) v.desc = 'Addebito ' + v.dest;
  return 'vale come ' + e.codice + ', quello automatico non verrà creato. Se è un pagamento in più, scrivi "extra" nelle note';
}

/**
 * Modifica di un giroconto di addebito: il codice non si perde se dalle note viene cancellato. Si toglie invece
 * se il movimento passa a un'altra carta o diventa un pagamento "extra".
 */
function conservaCodice_(v, notePrima) {
  const extra = pagamentoExtra_(v.note);
  ADDEBITI.CARTE.forEach(function (c) {
    const codice = codiceNelleNote_(v.note, c.conto);
    if (codice && (extra || v.tipo !== 'Giroconto' || v.dest !== c.conto)) {
      v.note = v.note.replace(codice, '').replace(/^\s*·\s*/, '').trim();
    }
  });
  if (extra || v.tipo !== 'Giroconto' || codiceNelleNote_(v.note, v.dest)) return;
  const codice = codiceNelleNote_(notePrima, v.dest);
  if (codice) v.note = [codice, v.note].filter(String).join(' · ');
}

function distanzaGiorni_(a, b) {
  return Math.abs(Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000));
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
