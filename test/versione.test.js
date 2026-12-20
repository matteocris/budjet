import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Tutti i file dell'app devono essere richiamati con lo stesso ?v=… (vedi strumenti/versione.mjs):
// un file senza numero o con un numero diverso potrebbe arrivare vecchio dalla memoria di Safari.
test('stessa versione su tutti i file richiamati', () => {
  const file = ['index.html', ...fs.readdirSync('app').filter((f) => f.endsWith('.js')).map((f) => `app/${f}`)];
  const versioni = new Set();
  const senza = [];
  for (const f of file) {
    const testo = fs.readFileSync(f, 'utf8');
    for (const m of testo.matchAll(/((?:\.\.?\/|app\/)[\w./-]+\.js|style\.css)(\?v=(\w+))?(?=["'])/g)) {
      if (m[3]) versioni.add(m[3]); else senza.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual(senza, []);
  assert.equal(versioni.size, 1, `versioni diverse: ${[...versioni].join(', ')}`);
});
