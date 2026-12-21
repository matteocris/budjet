import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installaAggiornamenti } from '../app/home.js';

// sw.js deve tenere in memoria tutti i file dell'app, con la stessa versione della pagina:
// un file dimenticato mancherebbe senza rete, una versione diversa mischierebbe file vecchi e nuovi.
test('sw.js: stessa versione della pagina e tutti i file dell\'app', () => {
  const sw = fs.readFileSync('sw.js', 'utf8');
  const versione = sw.match(/const VERSIONE = '(\w+)';/)[1];
  const pagina = fs.readFileSync('index.html', 'utf8').match(/style\.css\?v=(\w+)/)[1];
  assert.equal(versione, pagina);
  const elenco = [...sw.match(/const FILE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const attesi = ['./', `style.css?v=${versione}`, 'manifest.webmanifest',
    ...fs.readdirSync('app').filter((f) => f.endsWith('.js')).map((f) => `app/${f}?v=${versione}`),
    ...fs.readdirSync('icone').filter((f) => f.endsWith('.png')).map((f) => `icone/${f}`)];
  assert.deepEqual([...elenco].sort(), attesi.sort());
  for (const f of elenco) assert.ok(fs.existsSync(f === './' ? 'index.html' : f.split('?')[0]), `manca ${f}`);
});

test('manifest e icone collegati alla pagina', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="icone\/icona-180\.png">/);
  const m = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));
  assert.equal(m.display, 'standalone');
  for (const i of m.icons) assert.ok(fs.existsSync(i.src), `manca ${i.src}`);
  // PNG veri e della misura dichiarata
  for (const lato of [180, 192, 512]) {
    const b = fs.readFileSync(`icone/icona-${lato}.png`);
    assert.equal(b.toString('latin1', 1, 4), 'PNG');
    assert.equal(b.readUInt32BE(16), lato);
    assert.equal(b.readUInt32BE(20), lato);
  }
});

function finti({ controller = true, modale = false, visibile = 'visible' } = {}) {
  const ascolta = {};
  const docAscolta = {};
  const nav = { serviceWorker: {
    controller: controller ? {} : null,
    registrato: null,
    addEventListener: (n, f) => { ascolta[n] = f; },
    register(u) { this.registrato = u; return Promise.resolve(); },
  } };
  const doc = {
    visibilityState: visibile,
    querySelector: () => (doc.modale ? {} : null),
    modale,
    addEventListener: (n, f) => { docAscolta[n] = f; },
  };
  let ricariche = 0;
  installaAggiornamenti(nav, doc, () => { ricariche++; });
  return { nav, doc, ascolta, docAscolta, ricariche: () => ricariche };
}

test('versione nuova: ricarica subito se nessun pannello è aperto', () => {
  const f = finti();
  assert.equal(f.nav.serviceWorker.registrato, 'sw.js');
  f.ascolta.controllerchange();
  assert.equal(f.ricariche(), 1);
});

test('versione nuova con pannello aperto: ricarica solo quando l\'app va in sottofondo', () => {
  const f = finti({ modale: true });
  f.ascolta.controllerchange();
  assert.equal(f.ricariche(), 0);
  f.doc.visibilityState = 'hidden';
  f.docAscolta.visibilitychange();
  assert.equal(f.ricariche(), 1);
  f.docAscolta.visibilitychange();
  assert.equal(f.ricariche(), 1);
});

test('prima installazione: nessuna ricarica', () => {
  const f = finti({ controller: false });
  f.ascolta.controllerchange();
  assert.equal(f.ricariche(), 0);
});

test('browser senza service worker: nessun errore', () => {
  assert.doesNotThrow(() => installaAggiornamenti({}, {}, () => {}));
});
