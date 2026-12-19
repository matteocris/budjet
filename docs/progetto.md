# BudJet – nuova app (progetto)

Stato: approvato · 18/12/2026

## Perché
La web app Apps Script è lenta ad aprirsi, mostra sempre il banner di Google, è graficamente poco gradevole, ha i campi Data e Conto sovrapposti e non permette di modificare un movimento già inserito. Obiettivo: un'app che a ogni apertura dia un effetto "wow" e resti rapida per registrare una spesa al giorno.

## Obiettivi
- Apertura istantanea, senza banner.
- Grafica stile "Notte" (sfondo scuro, anello luminoso del residuo) – bozza approvata.
- Inserimento veloce e modifica/eliminazione dei movimenti.
- Nessun dato dell'attuale Dashboard perso.

## Non obiettivi
- Nessuna nuova funzione contabile: le regole e i calcoli restano quelli del foglio.
- Nessuna pubblicazione su store.

## Cosa non deve succedere (anti-obiettivi)
- Dati scritti male nel foglio (sottocategoria incoerente, ID duplicati, righe vuote).
- Registrare una spesa diventa più lento di oggi.
- Il foglio smette di funzionare con la skill nota-spese o con le formule esistenti.

## Strade considerate
- A. Rifare la web app dentro Apps Script: scartata, banner e lentezza restano.
- B. Web app installabile (PWA) su GitHub Pages, foglio come database: **scelta**.
- C. App nativa iPhone: scartata, account sviluppatore a pagamento e reinstallazioni, nessun vantaggio pratico.

## Come funziona (deciso)
- PWA su GitHub Pages, aggiunta alla schermata Home dell'iPhone; si apre a tutto schermo.
- Il foglio BudJet 2.0 resta l'unica fonte dei dati. Apps Script resta solo come canale nascosto di lettura/scrittura (JSON), protetto da un codice segreto noto solo all'app.
- L'app tiene in memoria gli ultimi dati: si apre subito e si aggiorna in sottofondo. "Registra" conferma subito; il salvataggio sul foglio avviene dietro le quinte, con avviso se fallisce.

## Schermate (deciso)
**Livello 1 – Home:** anello con residuo dentro e giorni al 25; saldi Conti famiglia (Suocera, Moglie, Michele) e rimborsi da incassare; ultimi movimenti; pulsante "＋ Spesa".

**Inserimento (pannello dal basso):**
- selettore Uscita / Entrata / Giroconto / Casa vacanze;
- tastierino grande per l'importo;
- bottoni delle categorie più usate + "Tutte…" con ricerca e gruppi;
- sottocategorie vincolate alla categoria scelta (lette dalla scheda Categorie); cambiando categoria la sottocategoria si azzera;
- conto predefinito Principale, cambiabile con un tocco;
- data (oggi), descrizione, note in "dettagli";
- interruttore "Dividi con Moglie" con scelta di chi ha pagato (solo con la moglie).
- Toccare un movimento in lista apre lo stesso pannello compilato, con Modifica ed Elimina.

**Livello 2 – Situazione del ciclo:** categorie del ciclo (prime 5 a barre, "Altre" espandibile); rimborsabili per ente (da chiedere / richiesto / da verificare); accantonamenti; fuori budget; liquidità e contanti; Casa vacanze da Angoletto; confronto col ciclo precedente.

**Livello 3 – Anno:** barre per ciclo degli ultimi 12 cicli (entrate, fisse, variabili, accantonate, straordinarie, saldo); tocco su una barra apre quel ciclo.

## Fatto prima dell'app
Dashboard, "Liquidità libera" (C28) corretta il 18/12/2026: il fondo accantonamenti in rosso veniva sommato invece che sottratto. Nuova formula `=IF(ISNUMBER(C26);C26-ABS(C27);"inserisci i saldi in Impostazioni")`.

## Lasciato a chi costruisce
Librerie e struttura del codice, animazioni, gestione offline, icona dell'app.
