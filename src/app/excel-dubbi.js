import { numeriDaRivedere } from './ocr-revisione.js';
/* PDF in Excel · i numeri dubbi di una pagina scansionata e le correzioni di chi rivede. Si guarda ciò che finisce davvero nel
   foglio: le celle rilette una per una e, fuori dalle tabelle, le righe della pagina (test/bench/seconda_bench.js) */

const centro = b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
const dentro = (b, q) => {
  const [x, y] = centro(b);
  return x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1;
};

/* tabelle = quelle di ocrTableCells, righe = data.lines, in pixel della pagina preparata: i numeri da ricontrollare */
export function dubbiDellaPagina(tabelle, righe, p) {
  const celle = tabelle.flatMap(t => t.cells.flatMap(c => c.lines || []));
  return numeriDaRivedere(
    [
      ...celle.map(l => ({
        bbox: l.bbox,
        words: l.words
          .filter(w => !w.mark)
          .map(({ t, conf, altra, letture, dubbia, x0, y0, x1, y1 }) => ({ text: t, confidence: conf, altra, letture, dubbia, bbox: { x0, y0, x1, y1 } })),
      })),
      ...righe.map(l => ({ ...l, words: (l.words || []).filter(w => w.bbox && !tabelle.some(t => dentro(w.bbox, t))) })),
    ].filter(l => l.words.length && l.bbox),
    p,
  );
}

/* le parole della pagina preparata per Excel, con la riga che le contiene. In una tabella storta la parola è stata raddrizzata:
   vale la posizione di partenza (px) */
export const paroleDelFoglio = (L, soloTabelle) => {
  const righe = L.tables.flatMap(t => t.cells.flatMap(c => c.lines || c.rows || []));
  if (!soloTabelle) righe.push(...L.lines);
  return righe.flatMap(riga =>
    riga.words.map(w => {
      const k = L.scale,
        su = riga.top ?? riga.base - (w.size || 10),
        giu = riga.bottom ?? riga.base;
      return { w, riga, px: w.px || { x0: w.x0 * k, x1: w.x1 * k, y0: (w.y0 ?? su) * k, y1: (w.y1 ?? giu) * k } };
    }),
  );
};
const pezziDi = (tutte, it) => tutte.filter(x => dentro(x.px, it.bbox)).sort((a, b) => a.px.x0 - b.px.x0);

// i numeri ancora da rivedere che stanno davvero nel foglio
export function dubbiNelFoglio(L, soloTabelle = false) {
  if (!L?.dubbi?.length) return [];
  const tutte = paroleDelFoglio(L, soloTabelle);
  return L.dubbi.filter(it => pezziDi(tutte, it).length);
}

/* mette le correzioni (chiave del numero → testo giusto, '' = togli) al loro posto; restituisce quante */
export function correggiFoglio(L, correzioni) {
  const mie = (L?.dubbi || []).filter(it => correzioni.has(it.key));
  if (!mie.length) return 0;
  const tutte = paroleDelFoglio(L);
  for (const it of mie) {
    const [primo, ...altri] = pezziDi(tutte, it),
      testo = correzioni.get(it.key);
    if (!primo) continue;
    if (testo) {
      primo.w.t = testo;
      primo.w.x1 = Math.max(primo.w.x1, ...altri.map(x => x.w.x1));
    } else altri.push(primo);
    for (const { w, riga } of altri) riga.words = riga.words.filter(x => x !== w);
    if (primo.riga.text != null) primo.riga.text = primo.riga.words.map(w => w.t).join(' ');
  }
  // una riga rimasta senza parole non deve lasciare celle vuote con una misura
  L.lines = L.lines.filter(l => l.words.length);
  for (const c of L.tables.flatMap(t => t.cells)) for (const k of ['lines', 'rows']) if (c[k]) c[k] = c[k].filter(l => l.words.length);
  L.dubbi = L.dubbi.filter(it => !mie.includes(it));
  return mie.length;
}
