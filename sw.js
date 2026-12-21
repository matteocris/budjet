// Service worker: tiene in memoria sul telefono tutti i file dell'app, così si apre subito
// e anche senza rete. I dati del foglio non passano di qui (stanno in localStorage, vedi store.js).
// VERSIONE e FILE li aggiorna `node strumenti/versione.mjs`: un sw.js diverso fa scaricare
// al telefono la versione nuova, che sostituisce la vecchia tutta insieme.
const VERSIONE = '202612211230';
const FILE = [
  './',
  'style.css?v=202612211230',
  'app/angoletto.js?v=202612211230',
  'app/dom.js?v=202612211230',
  'app/home.js?v=202612211230',
  'app/logic.js?v=202612211230',
  'app/pagine.js?v=202612211230',
  'app/pannello.js?v=202612211230',
  'app/store.js?v=202612211230',
  'manifest.webmanifest',
  'icone/icona-180.png',
  'icone/icona-192.png',
  'icone/icona-512.png',
];
const CACHE = `budjet-${VERSIONE}`;

self.addEventListener('install', (e) => {
  // cache: 'reload' salta la memoria del browser: si prendono i file appena pubblicati
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(FILE.map((f) => new Request(f, { cache: 'reload' })));
    // Subito dopo una pubblicazione GitHub Pages può dare ancora la pagina vecchia per qualche minuto:
    // se la pagina scaricata non è di questa versione l'installazione fallisce e si riprova più tardi.
    const pagina = await (await c.match('./')).text();
    if (!pagina.includes(`?v=${VERSIONE}`)) {
      await caches.delete(CACHE);
      throw new Error('pagina non ancora aggiornata');
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((nomi) => Promise.all(nomi.filter((n) => n.startsWith('budjet-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Solo i file dell'app: le chiamate al foglio (Apps Script) vanno sempre in rete
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // La pagina dalla memoria: apertura immediata. La versione nuova arriva con un sw.js nuovo.
    e.respondWith(caches.open(CACHE).then((c) => c.match('./')).then((r) => r || fetch(req)));
    return;
  }
  // Un file con un numero di versione diverso (pagina vecchia ancora aperta durante l'aggiornamento):
  // si dà quello in memoria, che è della stessa versione dei file già caricati dalla pagina nuova.
  e.respondWith(caches.open(CACHE).then((c) => c.match(req)
    .then((r) => r || c.match(req, { ignoreSearch: true }))
    .then((r) => r || fetch(req))));
});
