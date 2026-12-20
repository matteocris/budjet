// Mette lo stesso numero di versione (?v=…) su tutti i file dell'app richiamati dalla pagina
// e dai moduli. Safari tiene in memoria i file per alcuni minuti: con un numero nuovo a ogni
// pubblicazione li riscarica tutti insieme, e non si mischiano mai file vecchi e nuovi.
// Uso: node strumenti/versione.mjs   (prima di ogni commit che cambia l'app)
import fs from 'node:fs';
import path from 'node:path';

const radice = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const d = new Date();
const versione = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
const file = ['index.html', ...fs.readdirSync(path.join(radice, 'app')).filter((f) => f.endsWith('.js')).map((f) => `app/${f}`)];
// Solo indirizzi relativi (./ ../ app/ style.css) che finiscono in .js o .css
const indirizzo = /((?:\.\.?\/|app\/)[\w./-]+\.js|style\.css)(\?v=\w+)?(?=["'])/g;
for (const f of file) {
  const p = path.join(radice, f);
  const prima = fs.readFileSync(p, 'utf8');
  const dopo = prima.replace(indirizzo, `$1?v=${versione}`);
  if (dopo !== prima) fs.writeFileSync(p, dopo);
}
console.log(`versione ${versione}`);
