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
- Nota: `dividiConMoglie(m, 'lei')` = una sola riga con la metà di Matteo. Nelle note delle righe divise c'è il segnaposto `{altro}`, che l'API del Compito 2 sostituisce con l'ID dell'altra riga. Verificato sui 4 casi reali del foglio (M-0405…M-0414).

### Compito 2: API Apps Script
**Prima:** clasp configurato. Leggere il codice della web app attuale (`clasp clone` dello script esistente in una cartella fuori dal repository, sola lettura) per riprodurre riordino, generazione degli ID e campo Ciclo.
**File:** `apps-script/Api.gs`, `apps-script/appsscript.json`, `.clasp.json` (nuovo progetto legato al foglio, creato con `clasp create --parentId <ID foglio>`).
**Produce:** `GET ?token=…&azione=stato` → `{ciclo, residuo, giorni, alGiorno, famiglia, rimborsi, ultimi, categorie, conti, situazione, anno}` letti dalla Dashboard; `POST {token, azione: 'aggiungi'|'modifica'|'elimina', idCliente, movimento}` → `{ok, id}`.
- [ ] Scrittura con `LockService`, aggiunta in fondo a Movimenti, poi riordino come oggi; modifica/eliminazione per ID; `{altro}` nelle note sostituito con l'ID dell'altra riga.
- [ ] Doppione di `idCliente` già visto → restituisce l'ID esistente senza scrivere.
- [ ] Token errato → `{ok:false, errore:'non autorizzato'}`, nessuna scrittura. Token nelle Proprietà dello script.
- [ ] Prova su copia del foglio: aggiungi, modifica, elimina, doppione, token errato. Controllo righe vuote e ID duplicati.
- [ ] Commit e push.

### Compito 3: Dati locali e sincronizzazione
**File:** `app/store.js`, `test/store.test.js`.
**Usa:** API del Compito 2. **Produce:** `carica() -> stato` (prima dalla cache, poi aggiorna), `salva(azione, movimento) -> Promise` (aggiorna subito la vista, mette in coda, invia), evento `aggiornato`.
- [ ] Test con fetch finto: cache mostrata prima della rete; senza rete il movimento resta in coda e parte al ritorno; due salvataggi uguali con stesso `idCliente` → una sola chiamata utile.
- [ ] Commit e push.

### Compito 4: Home "Notte"
**File:** `index.html`, `app/home.js`, `style.css`.
- [ ] Anello con residuo dentro, giorni al 25, € al giorno; chip Suocera/Moglie/Michele/Rimborsi; ultimi movimenti; pulsante "＋ Spesa".
- [ ] Verifica su iPhone: nessuna sovrapposizione, apertura con dati in cache sotto 1 secondo.
- [ ] Commit e push.

### Compito 5: Pannello inserimento e modifica
**File:** `app/pannello.js`.
**Usa:** `sottocategorieDi`, `validaMovimento`, `dividiConMoglie`, `salva`.
- [ ] Tipo (Uscita/Entrata/Giroconto/Casa vac.), tastierino, categorie rapide + "Tutte…" con ricerca, sottocategoria vincolata (si azzera se cambia categoria), conto predefinito Principale, dettagli (data oggi, descrizione, note), "Dividi con Moglie" con chi ha pagato.
- [ ] Tocco su un movimento: pannello compilato con Modifica ed Elimina (conferma prima di eliminare).
- [ ] Registra disattivato finché `validaMovimento` restituisce errori.
- [ ] Commit e push.

### Compito 6: Situazione e Anno
**File:** `app/situazione.js`, `app/anno.js`.
- [ ] Situazione: prime 5 categorie a barre + "Altre"; rimborsabili per ente (da chiedere/richiesto/da verificare); accantonamenti; fuori budget; liquidità e contanti; Casa vacanze da Angoletto; confronto con ciclo precedente.
- [ ] Anno: barre ultimi 12 cicli; tocco apre il ciclo.
- [ ] Verifica: ogni numero della Dashboard attuale compare in una delle due pagine.
- [ ] Commit e push.

### Compito 7: Installazione
**File:** `manifest.webmanifest`, `sw.js`, icone.
- [ ] Service worker che tiene in cache l'app; pubblicazione su GitHub Pages.
- [ ] Su iPhone: Safari > Condividi > Aggiungi a Home; si apre a tutto schermo, senza banner, anche senza rete.
- [ ] Una settimana in parallelo con la web app vecchia; poi la vecchia si spegne.
- [ ] Avvisare Matteo di aggiornare in chat la memoria del Progetto Finanza e la Mappa delle aree.
