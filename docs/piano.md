# BudJet app nuova – Piano di lavoro

**Obiettivo:** sostituire la web app Apps Script con una PWA veloce, stile "Notte", che legge e scrive il foglio BudJet 2.0.

**Architettura:** pagina statica (HTML/CSS/JS senza build) su GitHub Pages, installata sulla Home dell'iPhone. Un nuovo progetto Apps Script legato al foglio fa da API JSON nascosta (doGet/doPost) protetta da token, gestito con `clasp` dalla cartella `apps-script/`. L'app tiene una copia locale dei dati per aprirsi subito.

**Tecnologie:** HTML, CSS, JavaScript ES modules; Node `node --test` per i test della logica; Google Apps Script con clasp; GitHub Pages.

**Progetto:** `docs/progetto.md`

**Modo di esecuzione (deciso 18/12/2026):** un compito alla volta con revisore separato. Dopo ogni compito ci si ferma: si passa al successivo solo con l'ok esplicito di Matteo, che decide in base alla quota consumata. Dal 19/12/2026 lo sviluppo si fa con Claude Code dal terminale, direttamente su file e GitHub.

## Vincoli globali
- Foglio: ID `19Xqks9Heq9_kB_rbd45J7JMqzRauJM5yZj8xwAmbcrA`; Movimenti colonne A–L scritte, M–N formule da non toccare.
- Ciclo dal 26 al 25 del mese successivo; il ciclo prende il nome del mese in cui finisce.
- Sottocategoria sempre appartenente alla categoria (scheda Categorie).
- Divisione spese solo con Moglie.
- Movimenti identificati per ID (M-xxxx), mai per numero di riga (il foglio viene riordinato).
- Nessuna modifica alla logica della skill nota-spese.
- Repository pubblico: mai token o dati personali nei file.

## Punti di attenzione (non coperti dai test di un solo compito)
1. Registra premuto due volte o rete lenta: un solo movimento nel foglio (ID cliente univoco, il server ignora i doppioni).
2. Nessuna rete: il movimento resta in coda e parte da solo al ritorno della rete; l'utente vede "in attesa".
3. Modifica di un movimento dopo il riordino del foglio: si trova per ID, non per riga.
4. Categoria rinominata o tolta nel foglio: l'app la toglie dai bottoni rapidi al successivo aggiornamento, nessun crash.
5. Token sbagliato o assente: l'API risponde errore e non scrive nulla.

---

### Compito 0: Correzione "Liquidità libera" nel foglio – FATTO 18/12/2026
Dashboard C28: `=IF(ISNUMBER(C26);C26-ABS(C27);"inserisci i saldi in Impostazioni")`. C27 era negativo (fondo in rosso) e veniva sommato; Matteo ha deciso che il buco pesa sulla liquidità.

### Compito 1: Repository e logica pura – FATTO 18/12/2026
`app/logic.js`, `test/logic.test.js`, `package.json`.
- [x] `cicloDi`, `giorniAlFine`, `sottocategorieDi`, `validaMovimento`, `dividiConMoglie`, `formatEuro`, `importoValido`.
- [x] 33 test verdi (anche con TZ=Europe/Rome). Revisione separata fatta, correzioni applicate.
- Nota: `dividiConMoglie(m, 'lei')` = una sola riga con la metà di Matteo (cambiato il 20/12/2026: vedi Compito 5). Nelle note delle righe divise c'è il segnaposto `{altro}`, che l'API del Compito 2 sostituisce con l'ID dell'altra riga. Verificato sui 4 casi reali del foglio (M-0405…M-0414).

### Compito 2: API Apps Script
**Prima:** clasp configurato. Leggere il codice della web app attuale (`clasp clone` dello script esistente in una cartella fuori dal repository, sola lettura) per riprodurre riordino, generazione degli ID e campo Ciclo.
**File:** `apps-script/Api.gs`, `apps-script/appsscript.json`, `.clasp.json` (nuovo progetto legato al foglio, creato con `clasp create --parentId <ID foglio>`).
**Produce:** `GET ?token=…&azione=stato` → `{ciclo, residuo, giorni, alGiorno, famiglia, rimborsi, ultimi, categorie, conti, situazione, anno}` letti dalla Dashboard; `POST {token, azione: 'aggiungi'|'modifica'|'elimina', idCliente, movimento}` → `{ok, id}`.
- [x] Scrittura con `LockService`, aggiunta in fondo a Movimenti, poi riordino come oggi; modifica/eliminazione per ID; `{altro}` nelle note sostituito con l'ID dell'altra riga.
- [x] Doppione di `idCliente` già visto → restituisce l'ID esistente senza scrivere.
- [x] Token errato → `{ok:false, errore:'non autorizzato'}`, nessuna scrittura. Token nelle Proprietà dello script.
- [x] Prova su copia del foglio: aggiungi, modifica, elimina, doppione, token errato. Controllo righe vuote e ID duplicati.
- [x] Commit e push.

**Fatto il 19/12/2026:**
- `apps-script/Api.gs`: oltre al piano, su decisione di Matteo del 19/12 riprende dalla web app di oggi il rimborso che chiude gli anticipi (`idsDaChiudere`: anticipi → Incassato, eccedenza → Entrate/Rimborsi chilometrici) e la scrittura in Angoletto "Altri costi" (`angoletto: {registra, categoria, tipoCosto}` per Casa vacanze/Anticipo spese; `soloAngoletto` per i costi pagati dal conto della casa vacanze). Lo stato include anche `anticipiAperti`, `descrizioni`, `variabili`, `angoletto` (categorie e tipo abituale).
- `aggiungi` accetta `movimento` oppure `movimenti: [mia, sua]` (uscita divisa da `dividiConMoglie`, stesso conto e data). L'API ricontrolla le stesse regole di `validaMovimento`; i testi che iniziano con = + - @ si scrivono come testo.
- `stato` legge la Dashboard cercando le voci per nome, non per cella. `cicloScelto: true` se in Dashboard C4 è scelto un ciclo diverso da quello in corso.
- Proprietà dello script: `TOKEN` e `ANGOLETTO_ID`. Dopo la prima installazione si esegue `provaApi` dall'editor per autorizzare.
- Test: `test/api.test.js` con un finto foglio (`test/finto-foglio.js`) che fallisce se si scrive nelle colonne con formule.
- Prova su copia: "BudJet 2.0 – COPIA DI PROVA (app nuova)" e "Angoletto – COPIA DI PROVA (app BudJet)" in Drive; progetto "BudJet API (prova)" legato alla copia (`.clasp.json`). Tutti i casi passati; lettura dello stato circa 3 s a freddo (l'app usa la cache).
- Revisione separata fatta, correzioni applicate: un errore dopo la scrittura (riordino, proprietà, anticipi) non fa più rispondere `ok:false` (l'app riproverebbe e scriverebbe due volte), ma `ok:true` con `avvisi`; l'`idCliente` si ricorda subito dopo la scrittura e solo per la stessa azione; l'ID si scrive per ultimo; anticipi ripetuti contano una volta; contatore `ULTIMO_ID` per non riusare l'ID di un movimento eliminato; testi che il foglio trasformerebbe (=…, 10/12, 0012, vero) scritti come testo; `stato` anche via POST (token nel corpo, da preferire nell'app); token di almeno 32 caratteri; `avvisi` nello stato se la Dashboard non dà una voce. 75 test verdi, prova sulla copia ripetuta.
- **Per il Compito 5:** eliminare una metà di una spesa divisa, un rimborso che ha chiuso anticipi o una spesa Casa vacanze non tocca le righe collegate né Angoletto (come oggi): il pannello deve avvisare prima di eliminare.
- **Da fare prima di usare il foglio vero (con l'ok di Matteo):** creare il progetto API legato al foglio vero, nuovo token, `ANGOLETTO_ID` dell'Angoletto vero, `provaApi`, deployment.
- **Foglio vero, fatto il 21/12/2026 con l'ok di Matteo:** progetto "BudJet API" legato al foglio vero (`.clasp-vero.json`; si invia con `clasp -P .clasp-vero.json push` e poi `update-deployment` sullo stesso deployment, così il link non cambia). Token nuovo e `ANGOLETTO_ID` dell'Angoletto vero nelle Proprietà, impostati con un file temporaneo poi tolto; `provaApi` eseguito da Matteo (autorizzazione). Prova di lettura: ciclo dicembre 2026, ultimo movimento M-0423, token errato rifiutato. `.clasp.json` resta sulla copia di prova.
- **Attenzione:** lo script vecchio e l'API sono due progetti diversi, ognuno con il proprio lock. Se le spese ricorrenti (ogni mattina tra le 7 e le 8) e un salvataggio dall'app scrivono nello stesso istante, potrebbero nascere due ID uguali. Il rischio è basso; si toglie spostando le ricorrenti nell'API quando si spegne la web app vecchia (Compito 7). L'API rifiuta di modificare o eliminare un ID presente due volte.

### Compito 3: Dati locali e sincronizzazione
**File:** `app/store.js`, `test/store.test.js`.
**Usa:** API del Compito 2. **Produce:** `carica() -> stato` (prima dalla cache, poi aggiorna), `salva(azione, movimento) -> Promise` (aggiorna subito la vista, mette in coda, invia), evento `aggiornato`.
- [x] Test con fetch finto: cache mostrata prima della rete; senza rete il movimento resta in coda e parte al ritorno; due salvataggi uguali con stesso `idCliente` → una sola chiamata utile.
- [x] Commit e push.

**Fatto il 20/12/2026:**
- `creaStore({url, token, fetch, storage, ascolta, inLinea, …})` → `carica()`, `aggiorna()`, `salva(azione, dati, {idCliente})`, `riprova()`, `on(evento, f)`, `stato()`, `coda()`, `scartati()`. Eventi: `aggiornato` (vista), `errore` (`rete`, `server`, `scartato`, `memoria`), `avviso`, `coda` (in attesa, prossimo tentativo).
- `salva` accetta gli stessi dati dell'API: `{movimento}` o `{movimenti}` (+ `idsDaChiudere`, `angoletto`, `soloAngoletto`) per aggiungi, `{id, movimento}` per modifica, `{id}` per elimina. Tutto passa via POST con il token nel corpo.
- La vista = dati del foglio + operazioni in coda: i movimenti nuovi compaiono subito con `id: 'tmp-…'` e `inAttesa: true`. Una modifica o eliminazione di un `tmp-…` mai partito cambia l'operazione in coda; se era già partita, aspetta l'ID vero e parte dopo.
- Errori temporanei (rete, foglio occupato, codice segreto sbagliato, guasti passeggeri di Google) → resta in coda, tentativi dopo 5 s, 15 s, 1 min, poi ogni 5 min. Errori dei dati → tolto dalla coda, conservato in `scartati` (ultimi 20), evento `errore`. Risposte illeggibili per 8 volte di fila → scartato.
- Revisione separata fatta, correzioni applicate (risposta persa + modifica/eliminazione, tempo massimo anche sulla lettura della risposta, letture fuori ordine, doppioni nella lista, coda non salvabile o illeggibile, errori imprevisti, iOS senza `crypto.randomUUID`). 113 test verdi; prova con la rete vera sulla copia del foglio riuscita.
- **Per il Compito 4:** creare lo store con `ascolta: window`, `inLinea: () => navigator.onLine`, `storage: localStorage`; chiamare `riprova()` anche su `visibilitychange` e `pageshow` (iOS congela i timer in secondo piano); mostrare "in attesa" per `inAttesa`, gli avvisi e gli scartati. Il pannello (Compito 5) genera un `idCliente` nuovo con `nuovoIdCliente()` a ogni apertura.

### Compito 4: Home "Notte"
**File:** `index.html`, `app/home.js`, `style.css`.
- [x] Anello con residuo dentro, giorni al 25, € al giorno; chip Suocera/Moglie/Michele/Rimborsi; ultimi movimenti; pulsante "＋ Spesa".

**Fatto il 20/12/2026 (in attesa della prova su iPhone):**
- Grafica dalla bozza "Notte" approvata (artifact "BudJet – tre bozze grafiche", direzione 1). Carattere di sistema, niente font esterni. L'anello misura residuo / "Disponibile per le spese variabili" (sezione QUANTO POSSO SPENDERE della Dashboard): menta, ambra sotto il 15%, rosso sotto zero (arco nascosto a 0). Residuo lungo → carattere più piccolo; "al giorno" nascosto se il residuo non è positivo.
- Collegamento: al primo avvio l'app chiede un "codice di collegamento" (`budjet1:` + base64url di `{u: indirizzo API, t: token}`), salvato in `localStorage` (`budjet.config`). Lo genera Claude sul Mac e lo copia negli appunti; non va mai nel repository. Su iPhone, Safari e l'app aggiunta alla Home hanno memorie separate: dopo "Aggiungi a Home" (Compito 7) il codice va incollato di nuovo nell'app. Se il foglio rifiuta il codice compare "Ricollega".
- Errori che riguardano dati (movimento rifiutato, coda non salvabile) restano a schermo finché non si toccano. Riga di stato: aggiornato alle…, in attesa, senza rete, lettura non riuscita (tocco = rileggi).
- Verifica visiva a 375 e 320 px (iPhone e iPhone SE) con Chrome: nessuna sovrapposizione, anche con residuo "-1.234,56 €". Revisione separata fatta, correzioni applicate. 130 test verdi.
- **Sicurezza:** il token sta in `localStorage` dell'origine `matteocris.github.io`, condivisa da tutti i siti GitHub Pages dell'account. Oggi è l'unico; non pubblicare altri siti Pages con script di terzi su questo account (o usare un dominio proprio).
- [x] Verifica su iPhone: nessuna sovrapposizione, apertura con dati in cache sotto 1 secondo. (20/12/2026: Matteo conferma collegamento, apertura immediata e avviso "senza rete"; app collegata alla copia di prova.)
- [x] Commit e push.

### Compito 5: Pannello inserimento e modifica
**File:** `app/pannello.js`.
**Usa:** `sottocategorieDi`, `validaMovimento`, `dividiConMoglie`, `salva`.
- [x] Tipo (Uscita/Entrata/Giroconto/Casa vac.), tastierino, categorie rapide + "Tutte…" con ricerca, sottocategoria vincolata (si azzera se cambia categoria), conto predefinito Principale, dettagli (data oggi, descrizione, note), "Dividi con Moglie" con chi ha pagato.
- [x] Tocco su un movimento: pannello compilato con Modifica ed Elimina (conferma prima di eliminare).
- [x] Registra disattivato finché `validaMovimento` restituisce errori.
- [x] Come oggi (deciso 19/12/2026): con Rimborsi si spuntano gli anticipi aperti dell'ente (`idsDaChiudere`); con Casa vacanze si sceglie la categoria di Angoletto (tipo proposto da `angoletto.tipi`) e se la spesa è dal conto personale o da quello della casa vacanze (`soloAngoletto`).
- [x] Commit e push.

**Fatto il 20/12/2026:**
- `app/pannello.js`: logica pura (tastierino, `preparaInvio`, categorie rapide, ricerca "Tutte…", anticipi dell'ente, avvisi sulle righe collegate) e pannello dal basso; `app/dom.js` (aiuto `el` condiviso); la Home apre il pannello da "＋ Spesa" e dal tocco su un movimento.
- Categorie rapide: le 6 più usate del tipo (conteggio sul telefono in `budjet.uso` + ultimi movimenti del foglio). Descrizione sempre visibile con i suggerimenti delle descrizioni recenti; data e note in "Data e note".
- "Ha pagato lei" (deciso da Matteo il 20/12/2026, come la web app vecchia, al posto della riga unica del 18/12): due righe su Contanti, la sua metà come uscita nella categoria scelta ed entrata di pari importo in Conti famiglia/Moglie; il conto non si sceglie. I contanti non cambiano, il saldo Moglie si compensa con Tricount. `dividiConMoglie` e l'API (`aggiungi_` accetta anche questa coppia) aggiornati; API ridistribuita sulla copia.
- Casa vac.: "Pagata dal conto della casa vacanze" → solo Angoletto (`soloAngoletto`); "mio" → Uscita Casa vacanze/Anticipo spese sul conto scelto + Angoletto. Uscita Casa vacanze/Anticipo spese scelta a mano: "Registra anche in Angoletto" a scelta.
- Modifica: tutti i campi per ID, senza divisione/anticipi/Angoletto; avvisi se la riga è metà di una divisa, parte km o rimborso, Casa vacanze. Una metà divisa ancora in invio non si apre finché non è sul foglio.
- Prova sulla copia con la rete vera: semplice, divisa io/lei, giroconto, anticipo + rimborso con chiusura e parte km, casa solo Angoletto e dal mio conto, modifica, eliminazione: tutto ok (M-0438…M-0446).
- Revisione separata fatta, correzioni applicate (anticipi chiusi nel frattempo, Giroconto scelto prima delle categorie, note troppo lunghe con divisione, tastiera dell'iPhone sopra il pannello, chiusura accidentale, ritocco della stessa categoria, fuoco e resti alla chiusura). 154 test verdi; divisa "ha pagato lei" provata sulla copia (M-0447, M-0448).
- Verifica su iPhone fatta da Matteo il 20/12/2026: tutto ok. Corretto lo zoom involontario col doppio tocco (`touch-action: manipulation`).

### Compito 6: Situazione e Anno
**File:** `app/situazione.js`, `app/anno.js`.
- [x] Situazione: prime 5 categorie a barre + "Altre"; rimborsabili per ente (da chiedere/richiesto/da verificare); accantonamenti; fuori budget; liquidità e contanti; Casa vacanze da Angoletto; confronto con ciclo precedente.
- [x] Anno: barre ultimi 12 cicli; tocco apre il ciclo.
- [x] Verifica: ogni numero della Dashboard attuale compare in una delle due pagine.
- [x] Commit e push.

**Fatto il 20/12/2026:**
- `app/pagine.js` (logica pura `datiSituazione`, `datiAnno` + disegno), `test/pagine.test.js`. Schede in alto "Oggi · Situazione · Anno" con indirizzi `#situazione` e `#anno` (il gesto indietro funziona). Nessuna modifica all'API: i numeri sono quelli che `leggiDashboard_` già legge.
- Situazione: spese variabili del ciclo (prime 5 a barre, "Altre" apribile, totale); confronto con il ciclo precedente (colori meglio/peggio solo per un ciclo chiuso, quello in corso è parziale); poi tutte le sezioni della Dashboard nel loro ordine, con le note, e "Mi devono ancora" per ente (solo gli enti con importi, più il totale) subito dopo "Quanto posso spendere".
- Anno: saldo per ciclo a barre (verde sopra lo zero, rosso sotto); il tocco su un ciclo ne mostra entrate e spese fino al saldo; somma dei cicli e saldo medio dei cicli chiusi.
- Verifica: test automatico che ogni numero della Dashboard compaia in una delle due pagine; ripetuto sui dati della copia di prova (127 voci, nessuna mancante; nascosti solo gli enti dei rimborsi tutti a zero).
- Revisione separata fatta, correzioni applicate (colori del confronto sul ciclo parziale, tabelle larghe a 320 px, gesto indietro col pannello aperto, "Altre" e fuoco che si perdevano all'aggiornamento, media sui soli cicli chiusi). 161 test verdi.
- Prima prova su iPhone (20/12): schede in alto scomode e senza raccordo grafico, e al tocco non cambiava niente. Causa: Safari teneva in memoria per alcuni minuti i file vecchi del programma insieme alla pagina nuova. Corretto: barra unica in basso, in vetro, con Oggi · Situazione · Anno e il "+" verde per registrare; numero di versione `?v=…` su tutti i file (`node strumenti/versione.mjs` prima di ogni commit che cambia l'app; un test controlla che sia uguale ovunque).
- Verifica su iPhone fatta da Matteo il 20/12/2026: barra in basso e pagine ok.

### Compito 7: Installazione
**File:** `manifest.webmanifest`, `sw.js`, icone.
- [x] Service worker che tiene in cache l'app; pubblicazione su GitHub Pages. (21/12/2026: `sw.js` tiene sul telefono pagina, stile, moduli, manifest e icone; le chiamate al foglio non passano dal service worker. `node strumenti/versione.mjs` aggiorna anche versione ed elenco file di `sw.js`; icone disegnate da `node strumenti/icone.mjs`. Versione nuova: installata solo se GitHub dà già la pagina nuova, poi la pagina si ricarica da sola, ma mai con un pannello aperto; controllo anche al ritorno dallo sfondo, al massimo una volta all'ora. Provato in Chrome: installazione, apertura senza rete, cambio di versione. Revisione separata fatta, correzioni applicate. 168 test verdi.)
- [x] Su iPhone: Safari > Condividi > Aggiungi a Home; si apre a tutto schermo, senza banner, anche senza rete. (21/12/2026: Matteo conferma installazione, modalità aereo e nuove tabelle; app collegata al foglio vero. Prova di scrittura sul foglio vero: eliminato M-0423 e reinserito come M-0424, riga corretta con Ciclo/Gruppo/Netto calcolati, nessuna riga vuota né ID doppio.)
- Fatto il 21/12/2026 dopo la prova su iPhone: tabella del confronto in euro interi, colonne allineate (una griglia per tabella), zeri dei rimborsi come trattino, simbolo € anche nei chip e negli ultimi movimenti della Home.
- [ ] Una settimana in parallelo con la web app vecchia; poi la vecchia si spegne.
- [ ] Avvisare Matteo di aggiornare in chat la memoria del Progetto Finanza e la Mappa delle aree.

### Compito 8: Sezione Angoletto (deciso 20/12/2026, da progettare)
**Decisione:** la web app di sola lettura dell'Angoletto (casa vacanze, script del foglio "Angoletto", codice in `~/claude-locale/angoletto`) diventa una sezione dentro questa app, non un sito a parte. Motivo: un secondo sito GitHub Pages sull'account `matteocris` condividerebbe la memoria del browser dove sta il token di BudJet (vedi Compito 4, Sicurezza); così resta una sola app da installare.
- [x] Brainstorming con Matteo (21/12/2026).
- [x] Progetto e piano del compito (sotto).
- [x] Script Angoletto: `foglio_()` accetta un foglio scelto; nuova funzione pubblica `cruscottoPerBudjet(idFoglio, anno)` = `app_cruscotto(anno)` letto da quel foglio. Invio con `aggiorna.sh`, versione fissa della libreria (`clasp create-version`), commit nel repository angoletto.
- [x] API BudJet: libreria `Angoletto` (versione fissa, non HEAD) nel manifest; azione `angoletto` (GET/POST con token, `anno` facoltativo) che chiama `Angoletto.cruscottoPerBudjet(ANGOLETTO_ID, anno)`. Test con libreria finta. Prova sulla copia (progetto di prova, Angoletto di prova).
- [x] App: `store.angoletto(anno)` con copia locale per anno (si apre subito, anche senza rete, poi si aggiorna); pagina `#angoletto` (`app/angoletto.js`: dati puri + disegno) aperta toccando l'anello; test.
- [x] Revisione separata fatta (21/12/2026). Il dubbio principale (proprietà lette dalla libreria) è smentito dalla prova vera: la libreria legge le proprie proprietà (ultimo aggiornamento Lodgify e esito corretti). Correzioni applicate: selettore dell'anno non ridisegnato mentre è aperto; anno mai letto e lettura fallita → si torna all'anno in corso; anno accettato solo tra 2000 e 2100; residuo nell'etichetta dell'anello per VoiceOver; anello inattivo prima del collegamento. 175 test verdi. Prova sulla copia: dati uguali all'app dell'Angoletto, lettura circa 8 s.
- [x] Foglio vero (con l'ok di Matteo): `clasp -P .clasp-vero.json push`, `update-deployment` sullo stesso link; pubblicazione dell'app; verifica su iPhone. (21/12/2026: Matteo conferma che funziona tutto. Richieste: cambio d'anno più veloce, vista calendario del mese.)
- [x] Richieste di Matteo dopo la prova (21/12/2026): cambio d'anno immediato (la libreria calcola tutti gli anni insieme, `perAnno`) e calendario del mese subito sotto "Questo mese" (arrivi e partenze colorati a metà, cambio ospiti a due colori, notti prenotate e libere, notti per canale, tocco su un giorno = soggiorno). Script Angoletto inviato con l'ok di Matteo, libreria versione 15; prova sulla copia: numeri identici a prima, 2025 uguale alla lettura separata, 122 soggiorni. Revisione separata fatta, correzioni applicate (etichette VoiceOver con il nome del canale, soggiorno scelto ricordato per date, limite di 400 notti, pulsanti senza aspetto nativo iOS). 179 test verdi.
- [x] Foglio vero (con l'ok di Matteo) e verifica su iPhone del calendario. (21/12/2026: API vera con libreria versione 15, 122 soggiorni, app pubblicata. Dopo la prova di Matteo corretti: "Booking.com" non riconosciuto e quindi giallo, ora blu; cambio d'anno fermo finché il selettore restava attivo su iPhone, ora il selettore si chiude subito. 180 test verdi. Matteo conferma: ok.)
- **Per aggiornare la libreria:** dopo una modifica allo script dell'Angoletto che serve all'app, `clasp --user angoletto create-version` nella sua cartella, nuovo numero in `apps-script/appsscript.json`, push su entrambi i progetti API (prova e vero) e `update-deployment`.

**Progetto (deciso con Matteo il 21/12/2026):**
- Contenuto: lo stesso dell'app vecchia, solo lettura. Questo mese; Anno (con scelta dell'anno); Mese per mese (incassato, speso, risultato; mesi futuri attenuati); Da sempre; Pulizie e lavanderia (pagate fino a, da pagare, righe di lavanderia aperte); In arrivo (non ancora contati) con totale; ora dell'ultimo aggiornamento da Lodgify, con avviso se non riuscito; la nota su cosa vogliono dire Incassato e Speso. Grafica "Notte".
- Si apre toccando l'anello della Home; si torna con il gesto indietro o con "Oggi". Le spese della casa vacanze si registrano già dal pannello (Casa vacanze): nessuna scrittura da questa pagina.
- Dati: i calcoli restano nello script dell'Angoletto (nessun doppione di logica). BudJet lo usa come libreria a versione fissa: un solo codice di collegamento sull'iPhone; un errore nello script dell'Angoletto non può rompere BudJet finché non si aggiorna la versione. La Home non rallenta: i dati dell'Angoletto si chiedono solo aprendo la pagina.
- Perché non una web app dell'Angoletto chiamata da BudJet: l'app vecchia è pubblicata "solo io"; aprirla a tutti renderebbe pubblico anche il suo cruscotto, e chiamarla da BudJet richiederebbe a BudJet l'accesso a tutto Drive.
- [ ] Dopo una settimana di uso: spegnere il deployment della web app vecchia dell'Angoletto (`src/App.js` + `src/Mobile.html` nel progetto angoletto), solo con l'ok di Matteo.

### Compito 9: Carte di credito e ripartenza 2027 (deciso e chiuso il 31/12/2026)
**Obiettivo:** i saldi del foglio tornano con quelli veri. Le carte (Amex, Ego C, Ego B) diventano conti: spesa = Uscita sulla carta alla data dell'acquisto; addebito dell'estratto conto = Giroconto dal Principale alla carta. Si riparte dai saldi reali al 31/12/2026; i movimenti del 2026 non si toccano.
- [x] Controlli: elenco dei conti in `app/logic.js`, `apps-script/Api.gs`, Impostazioni (tabella saldi, elenco Conti), menu a tendina di Movimenti E e F e di Spese_Ricorrenti C2:C100.
- [x] App e API con sei conti; test su spesa, giroconto di addebito, spesa divisa, conto sconosciuto.
- [x] Copia di prova: tre righe inserite in Impostazioni prima del Totale, somme estese a sei conti, elenco e menu aggiornati. Le formule della Dashboard si spostano da sole; il testo che citava la cella B15 ora cita la riga "Conto casa vacanze". Provati dalla API spesa, giroconto, divisa, modifica, eliminazione.
- [x] Revisione separata: nessun problema bloccante, aggiunto un test su "Ha pagato lei" con una carta selezionata. Pubblicare prima l'API e poi l'app.
- [x] Foglio vero (31/12/2026, con l'ok di Matteo): copia di sicurezza in Drive, stesse modifiche, saldi di partenza, righe di allineamento, API sullo stesso deployment, app pubblicata. Verificati saldi, movimenti di prima invariati, nessun ID doppio né riga vuota.
- [x] Prova su iPhone: spesa con Amex registrata ed eliminata da Matteo (31/12/2026).
- [x] Addebiti automatici delle carte (richiesta del 31/12/2026): `apps-script/Addebiti.gs`, `test/addebiti.test.js`. Un giroconto per carta e per estratto, recupero dei giorni saltati, avvisi nell'app che restano finché non si toccano. Provati sulla copia con date simulate; revisione separata fatta, correzioni applicate.
- [x] Addebiti sul foglio vero, con l'ok di Matteo (31/12/2026): API pubblicata e attivatore giornaliero su `addebitiCarte` tra le 5 e le 6, creato dall'editor (menu Attivatori). Chiusura Amex confermata.
- [x] Giroconti registrati a mano: codice e descrizione automatici entro 7 giorni dall'addebito, "extra" nelle note per un pagamento in più. Provati sulla copia, revisione separata fatta.
- [x] Controllo dopo la chiusura: primo giro dell'attivatore il 01/01/2027 alle 05:56, completato senza errori (editor, menu Esecuzioni).
- [x] Imposta di bollo Amex (richiesta del 01/01/2027): in `apps-script/Addebiti.gs`, prima del giroconto, una Uscita di 2,00 € se le spese dell'estratto superano 77,47 €. Provata sulla copia con date simulate; revisione separata fatta, correzioni applicate (testi riconosciuti come bollo più stretti, le altre carte non si fermano se manca la categoria, avviso anche per un bollo inserito a mano dopo).
- [x] Imposta di bollo sul foglio vero, con l'ok di Matteo (01/01/2027): codice inviato e API aggiornata sullo stesso deployment (versione 7), lettura di prova riuscita. L'attivatore esegue la versione "Head", l'app quella del deployment: dopo `update-deployment` controllare con `list-deployments` che il numero sia cambiato; se non lo è, ripetere con `-V <numero>`.
- [ ] Controllo dal 27/01/2027: primo addebito Amex vero, con il bollo se le spese superano la soglia.
- **Script vecchio:** ID automatici e spese ricorrenti non leggono Impostazioni, quindi le righe nuove non li toccano. Ma: la pagina Situazione della web app vecchia legge celle fisse di Impostazioni (A10:F13, B15, D15) e avrebbe mostrato saldi sbagliati; le spese ricorrenti accettavano solo i tre conti di prima. Corretto e pubblicato il 31/12/2026 con l'ok di Matteo: sei conti, saldi cercati per nome.
- **Skill nota-spese:** conosce solo Principale, Secondario e Contanti; non è stata toccata.
