import { clamp } from '../avvio.js';
import { disegnaPagina } from './disegno.js';
import { h_canvas, median, textW } from '../docx-out.js';
/* DocxOut: moduli fitti di caselle (il 730, l'F24). Rifatti con decine di tabelle crescono, finiscono su due pagine e perdono le
   caselle; qui la pagina resta com'è: caselle, linee e colori fanno da sfondo e ogni scritta è testo vero, al suo posto. */

/* tante tabelle diverse nella stessa pagina e molte celle da riempire: è un modulo, non un documento con delle tabelle */
export function eModulo(T) {
  const celle = T.flatMap(t => t.cells);
  return T.length >= 4 && celle.length >= 80 && celle.filter(c => !(c.rows || []).some(r => r.words.length)).length > celle.length * 0.25;
}

/* la pagina disegnata di nuovo senza le scritte orizzontali e verticali (quelle inclinate restano nel disegno).
   null se le scritte sono disegnate come figure e non si possono togliere: si vedrebbero due volte */
export async function fondoSenzaScritte(pg, v, c, righe) {
  const f = h_canvas(c.width, c.height),
    ctx = f.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, f.width, f.height);
  await disegnaPagina(pg, ctx, v, k => {
    for (const nome of ['fillText', 'strokeText']) {
      const vero = k[nome];
      k[nome] = function (...a) {
        const m = this.getTransform(),
          dritta = Math.min(Math.abs(m.a), Math.abs(m.b)) < Math.max(Math.abs(m.a), Math.abs(m.b)) * 0.05;
        if (!dritta) vero.apply(this, a);
      };
    }
  });
  const A = c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
    B = ctx.getImageData(0, 0, c.width, c.height).data;
  let uguali = 0,
    n = 0;
  for (const l of righe)
    for (const w of l.words) {
      if ((w.t || '').length < 3) continue;
      n++;
      let diversi = 0;
      for (let y = Math.round(w.y0); y < w.y1; y += 2)
        for (let x = Math.round(w.x0); x < w.x1; x += 2) {
          const i = (y * c.width + x) * 4;
          if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 90) diversi++;
        }
      if (diversi < 3) uguali++;
    }
  if (n && uguali <= n * 0.05) return f;
  f.width = f.height = 0;
  return null;
}

/* le scritte del modulo in blocchi: pezzi di riga vicini, poi le righe una sotto l'altra della stessa etichetta. In ordine di lettura.
   In un opuscolo («prosa») un blocco è un capoverso: una parola in grassetto non lo divide e il testo va a capo da sé */
export function scritteModulo(righe, { prosa = false } = {}) {
  const pezzi = [];
  for (const l of righe) {
    let cur = null;
    for (const w of [...l.words].sort((a, b) => a.x0 - b.x0)) {
      const u = cur?.words.at(-1);
      if (
        u &&
        w.x0 - u.x1 < Math.min(w.size, u.size) * (Math.abs(w.size - u.size) > 0.8 ? 0.5 : 0.9) &&
        Math.abs(w.size - u.size) < 2.5 &&
        Math.abs((w.base ?? l.base) - cur.base) < 1.5
      )
        cur.words.push(w);
      else pezzi.push((cur = { base: w.base ?? l.base, words: [w] }));
    }
  }
  for (const p of pezzi) {
    p.size = median(p.words.map(w => w.size));
    p.x0 = p.words[0].x0;
    p.x1 = p.words.at(-1).x1;
    p.b = p.words.every(w => w.b);
  }
  pezzi.sort((a, b) => a.base - b.base || a.x0 - b.x0);
  const blocchi = [];
  for (const p of pezzi) {
    const b = blocchi.find(b => {
      const u = b.side.at(-1),
        salto = p.base - u.base;
      return (
        salto > p.size * 0.7 &&
        salto < p.size * 1.45 &&
        Math.abs(u.size - p.size) < 0.6 &&
        (prosa || u.b === p.b) &&
        (Math.abs(u.x0 - p.x0) < 2.5 || Math.abs(u.x0 + u.x1 - p.x0 - p.x1) < 5)
      );
    });
    if (b) b.side.push(p);
    else blocchi.push({ side: [p] });
  }
  for (const b of blocchi) {
    b.x0 = Math.min(...b.side.map(p => p.x0));
    b.x1 = Math.max(...b.side.map(p => p.x1));
    b.top = b.side[0].base - b.side[0].size;
    b.bottom = b.side.at(-1).base + b.side[0].size * 0.25;
  }
  // fasce: i blocchi alla stessa altezza si leggono da sinistra a destra
  const out = [];
  let fascia = [];
  for (const b of blocchi.sort((p, q) => p.top - q.top)) {
    if (fascia.length && b.top > fascia[0].top + fascia[0].side[0].size * 0.9) {
      out.push(...fascia.sort((p, q) => p.x0 - q.x0));
      fascia = [];
    }
    fascia.push(b);
  }
  out.push(...fascia.sort((p, q) => p.x0 - q.x0));
  return out.map(b => ({ ...b, prosa, fisso: true, kind: 'Scritta del modulo' }));
}

/* ogni scritta larga come nel PDF anche se qui il suo carattere non c'è */
export function stringiScritte(b, font, forceFont) {
  for (const r of b.side) {
    const nat =
      r.words.reduce((t, w) => t + textW(w.t, forceFont || w.font || font, w.size, w.b, w.i), 0) + (r.words.length - 1) * textW(' ', forceFont || font, r.size);
    if (nat > (r.x1 - r.x0) * 1.02) r.scale = clamp(Math.floor((100 * (r.x1 - r.x0)) / nat), 60, 100);
  }
  return b;
}
