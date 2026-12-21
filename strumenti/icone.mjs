// Disegna le icone dell'app (anello luminoso su fondo notte) e le salva in PNG in icone/.
// Nessuna dipendenza: i pixel si calcolano qui e il PNG si scrive con zlib di Node.
// Uso: node strumenti/icone.mjs   (solo se si vuole cambiare il disegno delle icone)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const radice = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cartella = path.join(radice, 'icone');
fs.mkdirSync(cartella, { recursive: true });

const SFONDO = [7, 9, 15];      // --sfondo
const ALONE = [30, 42, 85];     // --alone
const MENTA = [78, 240, 180];   // --menta
const TRACCIA = [40, 46, 60];

const misto = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const chiaro = (a, b, t) => a.map((x, i) => Math.min(255, x + b[i] * t)); // somma di luce

function disegna(lato) {
  const px = Buffer.alloc(lato * lato * 3);
  const c = lato / 2;
  const r = lato * 0.30;          // raggio dell'anello (margine ampio: va bene anche come icona "maskable")
  const spessore = lato * 0.075;
  const inizio = -Math.PI / 2;    // l'arco parte in alto e gira in senso orario
  const arco = 0.75 * 2 * Math.PI;
  for (let y = 0; y < lato; y++) {
    for (let x = 0; x < lato; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      // Fondo: notte con un alone blu al centro
      let col = misto(SFONDO, ALONE, Math.max(0, 1 - d / (lato * 0.62)) ** 2 * 0.8);
      // Angolo dal punto di partenza, in senso orario
      let a = Math.atan2(dy, dx) - inizio;
      if (a < 0) a += 2 * Math.PI;
      const sulArco = a <= arco;
      // Distanza dal tratto (con le estremità arrotondate)
      let dt = Math.abs(d - r);
      if (!sulArco) {
        const e1 = [c + r * Math.cos(inizio), c + r * Math.sin(inizio)];
        const e2 = [c + r * Math.cos(inizio + arco), c + r * Math.sin(inizio + arco)];
        dt = Math.min(Math.hypot(x + 0.5 - e1[0], y + 0.5 - e1[1]), Math.hypot(x + 0.5 - e2[0], y + 0.5 - e2[1]));
      }
      const copertura = (dist) => Math.max(0, Math.min(1, spessore / 2 - dist + 0.5));
      // Traccia grigia sotto, arco luminoso sopra, bagliore intorno
      col = misto(col, TRACCIA, copertura(Math.abs(d - r)) * 0.9);
      col = chiaro(col, MENTA, Math.exp(-((dt / (lato * 0.06)) ** 2)) * 0.45);
      col = misto(col, MENTA, copertura(dt));
      const i = (y * lato + x) * 3;
      px[i] = Math.round(col[0]);
      px[i + 1] = Math.round(col[1]);
      px[i + 2] = Math.round(col[2]);
    }
  }
  return px;
}

// PNG RGB a 8 bit, senza trasparenza (iOS mette lo sfondo nero dove è trasparente)
const tabella = Array.from({ length: 256 }, (_, n) => {
  let k = n;
  for (let i = 0; i < 8; i++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1;
  return k >>> 0;
});
const crc = (buf) => {
  let k = 0xffffffff;
  for (const b of buf) k = tabella[(k ^ b) & 0xff] ^ (k >>> 8);
  return (k ^ 0xffffffff) >>> 0;
};
const blocco = (tipo, dati) => {
  const lung = Buffer.alloc(4);
  lung.writeUInt32BE(dati.length);
  const td = Buffer.concat([Buffer.from(tipo), dati]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([lung, td, c]);
};
function png(lato, px) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lato, 0);
  ihdr.writeUInt32BE(lato, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bit, RGB
  const righe = Buffer.alloc(lato * (lato * 3 + 1));
  for (let y = 0; y < lato; y++) px.copy(righe, y * (lato * 3 + 1) + 1, y * lato * 3, (y + 1) * lato * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    blocco('IHDR', ihdr),
    blocco('IDAT', zlib.deflateSync(righe, { level: 9 })),
    blocco('IEND', Buffer.alloc(0)),
  ]);
}

for (const lato of [180, 192, 512]) {
  fs.writeFileSync(path.join(cartella, `icona-${lato}.png`), png(lato, disegna(lato)));
  console.log(`icone/icona-${lato}.png`);
}
