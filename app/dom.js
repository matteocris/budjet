// BudJet – piccolo aiuto per creare elementi della pagina.
// Il testo entra sempre come testo, mai come HTML: nessun dato del foglio può diventare codice.

export function el(tag, attributi = {}, ...figli) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attributi)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of figli.flat()) if (f !== null && f !== undefined && f !== false) e.append(f);
  return e;
}
