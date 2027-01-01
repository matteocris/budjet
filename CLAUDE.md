# BudJet – nuova app

Rispondi sempre in italiano, con tono diretto e professionale. Spiega il ragionamento dietro le scelte.

## Dove si lavora
Tutto il lavoro sta dentro `~/claude-locale`: questo progetto è in `~/claude-locale/budjet`. Non creare, clonare o scaricare file fuori da `~/claude-locale` (né in Documents, né in Download, né sulla Scrivania). Gli strumenti si installano con Homebrew e npm come di consueto, ma ogni file di lavoro resta qui.

## Chi è l'utente
Matteo non sa programmare. Ogni passaggio tecnico lo fai tu: scrivi i file, esegui i comandi, fai commit e push. A lui chiedi solo decisioni, prove sull'iPhone e le azioni che deve fare per forza lui (accessi, autorizzazioni, codici segreti). Quando gli chiedi qualcosa, scrivilo in frasi intere e senza gergo.

## Scopo
Sostituire la web app Apps Script di BudJet 2.0 con un'app web installabile (PWA) più veloce e più bella. La web app di oggi è lenta ad aprirsi, mostra il banner di Google, ha i campi Data e Conto sovrapposti e non permette di modificare un movimento già inserito.

Obiettivi: apertura istantanea senza banner, grafica stile "Notte" (sfondo scuro, anello luminoso con il residuo del ciclo dentro), inserimento veloce, modifica ed eliminazione dei movimenti, nessun dato della Dashboard attuale perso.

Non obiettivi: nuove funzioni contabili (regole e calcoli restano quelli del foglio), pubblicazione su store.

Da evitare: dati scritti male nel foglio (sottocategoria incoerente, ID duplicati, righe vuote); registrare una spesa diventa più lento di oggi; il foglio smette di funzionare con la skill nota-spese o con le formule esistenti.

## Architettura (decisa)
- Pagina statica HTML/CSS/JavaScript (ES modules, nessun passaggio di build) pubblicata su GitHub Pages, aggiunta alla Home dell'iPhone e aperta a tutto schermo.
- Il foglio Google "BudJet 2.0" resta l'unica fonte dei dati. Un progetto Apps Script nuovo, legato al foglio, fa da API JSON nascosta (doGet/doPost) protetta da un codice segreto (token).
- L'app tiene in memoria gli ultimi dati: si apre subito e si aggiorna in sottofondo. "Registra" conferma subito; il salvataggio sul foglio avviene dietro le quinte, con avviso se fallisce.
- Test della logica con `node --test` (`npm test`), senza dipendenze esterne.
- Apps Script si gestisce con `clasp` dalla cartella `apps-script/`.

## Il foglio
- ID: `19Xqks9Heq9_kB_rbd45J7JMqzRauJM5yZj8xwAmbcrA`.
- Scheda Movimenti, colonne A–N: ID, Data, Ciclo, Tipo, Conto, Conto destinazione, Categoria, Sottocategoria, Descrizione, Importo, Stato rimborso, Note, Gruppo, Netto. App e script scrivono solo A, B e D–L. C (Ciclo), M (Gruppo) e N (Netto) sono formule ARRAYFORMULA scritte nella riga 1: non toccarle mai, scriverci sopra le rompe per tutto il foglio.
- La web app vecchia (script legato al foglio, codice in `~/claude-locale/budjet-vecchia`, sola lettura) fa anche: menu del foglio, ID automatico con onEdit, spese ricorrenti ogni mattina. Non spegnere quello script senza aver spostato queste funzioni.
- I movimenti si identificano per ID (`M-xxxx`), mai per numero di riga: il foglio si riordina per data dopo ogni inserimento. Le righe nuove si aggiungono in fondo.
- Scheda Categorie: Tipo, Categoria, Sottocategoria, Gruppo. La sottocategoria appartiene sempre alla sua categoria. Conti famiglia (Suocera, Moglie, Michele) esiste sia come Uscita sia come Entrata.
- Conti, in questo ordine: Principale, Secondario, Contanti, Amex, Ego C, Ego B (le ultime tre sono carte di credito). Predefinito: Principale. L'elenco è in `CONTI` di `app/logic.js` e di `apps-script/Api.gs`, e nel foglio in Impostazioni (tabella saldi ed elenco Conti) e nei menu a tendina di Movimenti E e F e di Spese_Ricorrenti C. Tipi: Uscita, Entrata, Giroconto. Stato rimborso (solo categoria Rimborsabili): Da chiedere, Richiesto, Incassato, Da verificare.
- Carte di credito: la spesa è un'Uscita sul conto della carta alla data dell'acquisto; l'addebito dell'estratto conto è un Giroconto dal Principale alla carta, non una spesa. Lo crea da solo `apps-script/Addebiti.gs` (progetto API, attivatore giornaliero su `addebitiCarte`), una volta per carta e per estratto, con il codice nelle note ("Addebito Amex 2027-01"); periodi e giorni sono in `ADDEBITI.CARTE`. Non sovrascrive importi corretti a mano; se le spese di un estratto già addebitato cambiano, l'app avvisa. Un giroconto Principale → carta registrato a mano entro 7 giorni dalla data di addebito vale come addebito di quell'estratto: dall'app, codice e descrizione si aggiungono da soli e restano anche dopo una modifica. Più lontano, o con la parola "extra" nelle note, è un pagamento in più. Il saldo di una carta è zero o negativo (debito) ed entra nella liquidità totale.
- Imposta di bollo: se le spese di un estratto Amex (bollo escluso) superano 77,47 €, prima del giroconto lo stesso script aggiunge una Uscita di 2,00 € sulla carta (Personale / Abbonamenti, data di chiusura, note "Bollo Amex 2027-01"), una volta per estratto. Non ricrea né corregge un bollo toccato a mano e non ne aggiunge uno se c'è già. Soglia e importo sono nella voce `bollo` di `ADDEBITI.CARTE`; `null` = spento (Ego C, Ego B).
- Ciclo: dal 26 al 25 del mese successivo; prende il nome del mese in cui finisce.
- Le spese si dividono solo con la moglie. Ha pagato Matteo: due righe sullo stesso conto (sua metà nella categoria scelta, metà della moglie in Conti famiglia/Moglie, note "metà mia/sua di X € (vedi M-…)", centesimo dispari a Matteo). Ha pagato lei (deciso il 20/12/2026, come la web app vecchia): due righe su Contanti, la metà di Matteo come uscita nella categoria scelta ed entrata di pari importo in Conti famiglia/Moglie (i contanti non cambiano; il saldo Moglie si compensa con Tricount).
- La skill nota-spese di Claude scrive anch'essa nel foglio (spese rimborsabili): non cambiare nulla che la riguardi.

## Angoletto (casa vacanze)
- Foglio Google "Angoletto" con il suo script Apps Script (prenotazioni da Lodgify, spese, pulizie e lavanderia, cruscotto). Codice e istruzioni in `~/claude-locale/angoletto` (repository privato `matteocris/angoletto`, aggiornamento con `aggiorna.sh`); lì ci sono anche gli ID dei fogli. La chiave Lodgify sta solo nelle Proprietà di quello script.
- BudJet scrive già nel foglio Angoletto (scheda "Altri costi") e lo legge per "Casa vacanze da Angoletto".
- Deciso il 20/12/2026: l'app dell'Angoletto per il telefono diventa una sezione di questa app (Compito 8 del piano), per non pubblicare un secondo sito GitHub Pages sull'account. Le modifiche allo script dell'Angoletto si fanno nella sua cartella e si inviano con il suo `aggiorna.sh`.

## Regole di lavoro
- Lavora sul piano in `docs/piano.md`, un compito alla volta. Alla fine di ogni compito: test verdi, revisione separata (un sottoagente che non ha scritto il codice), commit e push, spunte aggiornate nel piano. Poi fermati e aspetta l'ok esplicito di Matteo prima del compito successivo: decide lui in base alla quota consumata.
- Per i sottoagenti usa il modello più economico che basta (Haiku per letture e controlli semplici, Sonnet per lavori medi, Opus solo per analisi complesse).
- Prima di scrivere nel foglio vero, prova su una copia. Ogni modifica al foglio vero solo con l'ok di Matteo, e dopo verifica che tutto funzioni.
- Mai il token, password o dati personali nel repository: il repository è pubblico. Il token sta nelle Proprietà dello script Apps Script e, sull'iPhone, nella memoria locale dell'app.
- Prima di lavori ripetitivi o in blocco, proponi come automatizzarli invece di far autorizzare a Matteo tante operazioni una per una.
- Messaggi di commit in italiano, brevi e descrittivi.
- Prima di ogni commit che cambia l'app (`index.html`, `style.css`, `app/`), lancia `node strumenti/versione.mjs`: aggiorna il numero di versione dei file, così Safari non mischia file vecchi e nuovi.

## Documenti
- `docs/progetto.md`: progetto approvato il 18/12/2026.
- `docs/piano.md`: piano di lavoro con lo stato dei compiti. È lui che dice a che punto siamo.
