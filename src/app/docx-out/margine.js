import { median } from '../docx-out.js';
/* DocxOut: riviste e articoli. La colonnina stretta accanto al testo (come citare, licenza, note dell'editore) e il capolettera hanno righe
   alla stessa altezza di quelle del testo: lasciati lì, le loro parole finivano dentro le frasi. */

const centro = w => (w.x0 + w.x1) / 2;
const rifai = l => {
  l.x0 = Math.min(...l.words.map(w => w.x0));
  l.x1 = Math.max(...l.words.map(w => w.x1));
};
/* la riga rimasta senza le parole tolte prende la linea di base di quelle che restano */
function assesta(l) {
  if (!l.words.length) return;
  rifai(l);
  const base = median(l.words.map(w => w.base).filter(v => v != null)),
    size = median(l.words.map(w => w.size).filter(Boolean));
  if (base == null || !size) return;
  Object.assign(l, { top: l.top + base - l.base, bottom: l.bottom + base - l.base, base, size });
}

/* toglie dalle righe la colonnina a margine e la restituisce come righe a sé ([] se non c'è): caratteri più piccoli del testo, almeno
   otto righe, uno spazio bianco che nessuna parola attraversa, e accanto altrettante righe di testo */
export function colonnina(lines) {
  const parole = lines.flatMap(l => l.words.map(w => ({ w, l }))).filter(q => q.w.t?.trim());
  if (parole.length < 80) return [];
  const corpo = median(parole.map(q => q.w.size || q.l.size)),
    X0 = Math.min(...parole.map(q => q.w.x0)),
    X1 = Math.max(...parole.map(q => q.w.x1)),
    piccola = q => (q.w.size || q.l.size) < corpo * 0.9;
  let best = null;
  for (const sinistra of [true, false])
    for (let k = 0.12; k <= 0.3; k += 0.01) {
      const x = sinistra ? X0 + (X1 - X0) * k : X1 - (X1 - X0) * k,
        qui = q => (sinistra ? centro(q.w) < x : centro(q.w) > x),
        lato = parole.filter(q => qui(q) && piccola(q));
      if (lato.length < 16 || (best && lato.length <= best.lato.length)) continue;
      // le righe della colonnina, senza quelle lontane (il numero in fondo alla pagina)
      const alte = [...new Set(lato.map(q => q.l))].sort((a, b) => a.base - b.base),
        passo = median(alte.slice(1).map((l, i) => l.base - alte[i].base));
      while (alte.length > 1 && alte.at(-1).base - alte.at(-2).base > passo * 2.5) alte.pop();
      if (alte.length < 8) continue;
      const sue = lato.filter(q => alte.includes(q.l)),
        su = alte[0].top - 1,
        giu = alte.at(-1).bottom + 1,
        fascia = parole.filter(q => q.l.base > su && q.l.base < giu && !sue.includes(q));
      if (fascia.some(qui)) continue;
      const bordo = sinistra ? Math.max(...sue.map(q => q.w.x1)) : Math.min(...sue.map(q => q.w.x0)),
        testo = fascia.length ? (sinistra ? Math.min(...fascia.map(q => q.w.x0)) : Math.max(...fascia.map(q => q.w.x1))) : null;
      if (testo == null || (sinistra ? testo - bordo : bordo - testo) < corpo * 0.8) continue;
      if (new Set(fascia.filter(q => !piccola(q)).map(q => q.l)).size < 8) continue;
      best = { lato: sue, alte };
    }
  if (!best) return [];
  const via = new Set(best.lato.map(q => q.w)),
    out = best.alte.map(l => ({ ...l, words: l.words.filter(w => via.has(w)) }));
  out.forEach(assesta);
  for (const l of best.alte) {
    l.words = l.words.filter(w => !via.has(w));
    assesta(l);
  }
  for (const l of best.alte) if (!l.words.length) lines.splice(lines.indexOf(l), 1);
  return out;
}

/* il capolettera (una maiuscola alta due o tre righe) torna in testa alla prima parola del capoverso */
export function capolettera(lines) {
  for (const l of [...lines])
    for (const w of l.words) {
      if (!/^\p{Lu}$/u.test(w.t || '') || !w.size) continue;
      const corpo = median(lines.flatMap(q => q.words).map(q => q.size || 10));
      if (w.size < corpo * 1.9) continue;
      const base = w.base ?? l.base,
        accanto = q => q.words.find(p => p !== w && p.x0 > w.x1 - 2 && p.x0 < w.x1 + corpo * 1.5 && p.size < w.size * 0.6),
        rientrate = lines.filter(q => q.base > base - w.size && q.base < base + 2 && accanto(q)).sort((a, b) => a.base - b.base),
        prima = rientrate[0],
        p = prima && accanto(prima);
      if (!p || !/^\p{Ll}/u.test(p.t) || (prima === l && l.words.length < 3)) continue;
      l.words = l.words.filter(q => q !== w);
      p.t = w.t + p.t;
      // le righe accanto al capolettera cominciavano più a destra: tornano al margine
      for (const q of rientrate) accanto(q).x0 = w.x0;
      if (l.words.length) {
        // la riga era alta quanto il capolettera
        assesta(l);
        Object.assign(l, { top: l.base - l.size * 0.85, bottom: l.base + l.size * 0.25 });
      } else lines.splice(lines.indexOf(l), 1);
      rientrate.filter(q => q.words.length).forEach(rifai);
    }
}
