/* DocxOut: le fasce e i riquadri di un solo colore. Dietro a un paragrafo diventano la sua ombreggiatura, affiancati in righe e colonne
   sono una tabella senza bordi, gli altri restano rettangoli di Word dietro al testo. */

const esa = c =>
  c
    .map(v => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();

/* dove ci sono parole: lì il colore del fondo non si vede e non si guarda. Righe in pixel */
export function doveParole(righe, W, H) {
  const m = new Uint8Array(W * H);
  for (const l of righe)
    for (const w of l.words) {
      const a = Math.max(0, Math.floor(w.x0) - 3),
        b = Math.min(W, Math.ceil(w.x1) + 3);
      for (let y = Math.max(0, Math.floor(l.top)); y < Math.min(H, l.bottom + 2); y++) m.fill(1, y * W + a, y * W + b);
    }
  return m;
}

/* rettangoli di tinta piatta (pixel): righe di pixel dello stesso tono con gli stessi capi. { x0, x1, y0, y1, tinta } */
export function trovaFondi(g, parole, rgba, W, H, s) {
  const largo = 24 * s,
    salto = 7 * s,
    lettera = 8 * s,
    chiusi = [];
  let aperti = [];
  const chiudi = o => {
    if (o.y1 - o.y0 > 4.5 * s && o.n > (o.y1 - o.y0) * 0.45) chiusi.push(o);
  };
  for (let y = 0; y < H; y++) {
    const o = y * W,
      nuovi = [];
    for (let x = 0; x < W;) {
      const v = g[o + x];
      if (v >= 248 || parole[o + x]) {
        x++;
        continue;
      }
      let b = x + 1;
      for (let k = b, fuori = 0; k < W; k++) {
        if (parole[o + k]) continue;
        if (Math.abs(g[o + k] - v) <= 3) {
          b = k + 1;
          fuori = 0;
          continue;
        }
        // su una fascia chiara una lettera può uscire dal riquadro della sua parola: è più scura, e dopo torna lo stesso colore
        if (v < 140 || g[o + k] > v || ++fuori > lettera) break;
      }
      // il testo può cominciare (o finire) a filo della fascia
      let a = x;
      for (let k = x - 1; k >= 0 && parole[o + k]; k--) if (Math.abs(g[o + k] - v) <= 3) a = k;
      for (let k = b; k < W && parole[o + k]; k++) if (Math.abs(g[o + k] - v) <= 3) b = k + 1;
      if (b - a >= largo) {
        const q = aperti.find(q => Math.abs(q.x0 - a) <= 2 && Math.abs(q.x1 - b) <= 2 && Math.abs(q.v - v) <= 3);
        if (q) {
          q.y1 = y + 1;
          q.n++;
        } else nuovi.push({ x0: a, x1: b, y0: y, y1: y + 1, n: 1, v });
      }
      x = b;
    }
    aperti = aperti.filter(q => {
      // (i capi della riga sono ancora di quel colore: in mezzo c'è una lettera)
      const vivo = q.y1 > y - salto && [q.x0 + 3, q.x1 - 4].every(x => parole[o + x] || Math.abs(g[o + x] - q.v) <= 4);
      if (!vivo) chiudi(q);
      return vivo;
    });
    aperti.push(...nuovi);
  }
  aperti.forEach(chiudi);
  const area = q => (q.x1 - q.x0) * (q.y1 - q.y0);
  chiusi.sort((a, b) => area(b) - area(a));
  const out = [];
  for (const q of chiusi) {
    if (out.some(z => Math.abs(z.v - q.v) <= 3 && q.x0 >= z.x0 - 2 && q.x1 <= z.x1 + 2 && q.y0 >= z.y0 - 2 && q.y1 <= z.y1 + 2)) continue;
    // il colore: quello di mezzo fra i punti del rettangolo con il tono giusto
    const C = [[], [], []];
    for (let j = 1; j < 12; j++)
      for (let i = 1; i < 24; i++) {
        const k = Math.round(q.y0 + ((q.y1 - q.y0) * j) / 12) * W + Math.round(q.x0 + ((q.x1 - q.x0) * i) / 24);
        if (!parole[k] && Math.abs(g[k] - q.v) <= 3) C.forEach((c, n) => c.push(rgba[k * 4 + n]));
      }
    if (C[0].length < 20) continue;
    const c = C.map(v => v.sort((a, b) => a - b)[v.length >> 1]);
    if (Math.min(...c) >= 250) continue;
    out.push({ ...q, tinta: esa(c) });
  }
  return out;
}

/* tabelle fatte di soli colori: rettangoli accostati (al più un filo bianco fra l'uno e l'altro) con i lati sugli stessi confini, in almeno
   due righe e due colonne, e parole nella maggior parte. Nella forma delle tabelle trovate dalle linee, in pixel */
export function tabelleColorate(fondi, linee, T, piena, s) {
  const filo = 4 * s,
    nuove = [],
    // una fascia attraversata da linee verticali sono più celle
    tagliati = fondi.flatMap(f => {
      const X = linee
        .filter(l => l.ritta && Math.min(l.y1 * s, f.y1) - Math.max(l.y0 * s, f.y0) > 0.85 * (f.y1 - f.y0))
        .map(l => ((l.x0 + l.x1) / 2) * s)
        .filter(x => x > f.x0 + filo && x < f.x1 - filo)
        .sort((a, b) => a - b);
      return [f.x0, ...X].map((x0, i) => ({ ...f, x0, x1: X[i] ?? f.x1 }));
    }),
    resto = tagliati.filter(f => !T.some(t => f.x0 < t.x1 && f.x1 > t.x0 && f.y0 < t.y1 && f.y1 > t.y0));
  const tocca = (a, b) => {
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0),
      oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    // righe colorate una sì e una no: la stessa colonna ricomincia dopo una riga bianca
    if (Math.abs(a.x0 - b.x0) <= 3 && Math.abs(a.x1 - b.x1) <= 3 && -oy < 1.6 * Math.max(a.y1 - a.y0, b.y1 - b.y0)) return true;
    return (ox > -filo && oy > 0.5 * Math.min(a.y1 - a.y0, b.y1 - b.y0)) || (oy > -filo && ox > 0.5 * Math.min(a.x1 - a.x0, b.x1 - b.x0));
  };
  while (resto.length) {
    const G = [resto.shift()];
    for (let i = 0; i < G.length; i++) for (const q of resto.filter(q => tocca(G[i], q))) G.push(...resto.splice(resto.indexOf(q), 1));
    if (G.length < 4) continue;
    const confini = (a, b) => {
      const v = G.flatMap(q => [q[a], q[b]]).sort((x, y) => x - y),
        out = [[v[0]]];
      for (const x of v.slice(1)) (x - out.at(-1).at(-1) <= filo ? out.at(-1) : out[out.push([]) - 1]).push(x);
      return out.map(g => (g[0] + g.at(-1)) / 2);
    };
    const xs = confini('x0', 'x1'),
      ys = confini('y0', 'y1'),
      C = xs.length - 1,
      R = ys.length - 1;
    if (C < 2 || R < 2 || C > 20 || R > 60) continue;
    const k = (v, x) => v.reduce((m, y, i) => (Math.abs(y - x) < Math.abs(v[m] - x) ? i : m), 0),
      cells = [],
      presa = new Set();
    let buona = true;
    for (const q of G) {
      const c = { r0: k(ys, q.y0), r1: k(ys, q.y1), c0: k(xs, q.x0), c1: k(xs, q.x1) };
      for (let r = c.r0; r < c.r1; r++)
        for (let j = c.c0; j < c.c1; j++) {
          if (presa.has(r * 100 + j)) buona = false;
          presa.add(r * 100 + j);
        }
      if (c.r1 <= c.r0 || c.c1 <= c.c0) buona = false;
      cells.push(c);
    }
    // ogni colonna comincia in almeno metà dell'altezza: un'icona accanto al titolo di un riquadro non ne fa una tabella
    const diviso = j => cells.filter(c => c.c0 === j).reduce((t, c) => t + ys[c.r1] - ys[c.r0], 0);
    if (xs.slice(1, -1).some((_, j) => diviso(j + 1) < (ys[R] - ys[0]) * 0.5)) continue;
    // i posti senza colore sono celle bianche, se non sono troppi
    if (!buona || presa.size < R * C * 0.5) continue;
    for (let r = 0; r < R; r++) for (let j = 0; j < C; j++) if (!presa.has(r * 100 + j)) cells.push({ r0: r, r1: r + 1, c0: j, c1: j + 1 });
    for (const c of cells) Object.assign(c, { x0: xs[c.c0], x1: xs[c.c1], y0: ys[c.r0], y1: ys[c.r1], fill: null, bt: false, bb: false, bl: false, br: false });
    if (cells.filter(piena).length < cells.length * 0.6) continue;
    nuove.push({ xs, ys, R, C, cells, x0: xs[0], x1: xs[C], y0: ys[0], y1: ys[R], border: 4, senza: true, colorata: true });
  }
  return nuove;
}

/* il colore dei bordi, quando non sono neri: la linea che passa su quel lato della cella. Misure in punti, `linee` = tutte quelle della pagina */
export function coloraBordi(tabelle, linee) {
  const vicina = (c, ritta, v) => {
    const [a, b, da, a1] = ritta ? [c.y0, c.y1, 'y0', 'y1'] : [c.x0, c.x1, 'x0', 'x1'],
      [p, q] = ritta ? ['x0', 'x1'] : ['y0', 'y1'];
    return linee.find(l => !!l.ritta === ritta && Math.abs((l[p] + l[q]) / 2 - v) < 2.5 && Math.min(l[a1], b) - Math.max(l[da], a) > 0.5 * (b - a));
  };
  for (const t of tabelle)
    for (const c of t.cells)
      for (const [lato, ritta, v] of [
        ['bt', false, c.y0],
        ['bb', false, c.y1],
        ['bl', true, c.x0],
        ['br', true, c.x1],
      ]) {
        const l = (c[lato] || t.colorata) && vicina(c, ritta, v);
        if (l && Math.max(...[0, 2, 4].map(k => parseInt(l.colore.slice(k, k + 2), 16))) > 90) c[lato] = l.colore;
        else if (l) c[lato] = true;
      }
}

/* un ritaglio che mostra solo fondi e linee già riconosciuti (il resto sono le parole, che il Word ha come testo) non serve */
export const giaDisegnato = (r, fondi, linee, { g, parole, chiare, W, s }) => {
  if (r.x1 - r.x0 < W * 0.2 && chiare.some(q => q.x > r.x0 && q.x < r.x1 && q.y > r.y0 && q.y < r.y1)) return false;
  const Z = [...fondi, ...linee.map(l => ({ x0: l.x0 * s - 2, x1: l.x1 * s + 2, y0: l.y0 * s - 2, y1: l.y1 * s + 2, v: null }))].filter(
    z => z.x0 < r.x1 && z.x1 > r.x0 && z.y0 < r.y1 && z.y1 > r.y0,
  );
  if (!Z.length) return false;
  let n = 0,
    noti = 0;
  for (let y = Math.max(0, r.y0); y < r.y1; y += 2) {
    const qui = Z.filter(z => y >= z.y0 && y < z.y1);
    for (let x = Math.max(0, r.x0); x < r.x1; x += 2) {
      const v = g[y * W + x];
      if (v >= 248 || parole[y * W + x]) continue;
      n++;
      if (qui.some(z => x >= z.x0 && x < z.x1 && (z.v == null || Math.abs(v - z.v) <= 6))) noti++;
    }
  }
  return n > 0 && noti > n * 0.97;
};

/* la fascia alta quanto un paragrafo e larga come lui diventa la sua ombreggiatura. Restituisce i fondi rimasti */
export function ombreDaFondi(fondi, paras, { mL, mR, pw }) {
  const testi = paras.filter(p => p.kind === 'text' && !p.seguito);
  return fondi.filter(f => {
    const dentro = r => r.base > f.y0 && r.base < f.y1 + 1 && r.x0 < f.x1 && r.x1 > f.x0,
      sui = testi.filter(p => p.rows.some(dentro)),
      p = sui[0];
    if (sui.length !== 1 || !p.rows.every(dentro) || p.tabs?.length || p.rows[0].colRemap) return true;
    const una = p.rows.length === 1,
      riga = (p.lineH0 || p.size * 1.17) * p.rows.length,
      x0 = mL + (p.ind || 0) + Math.min(0, p.first || 0),
      x1 = pw - mR - (p.destra || 0);
    if (Math.abs(f.y1 - f.y0 - riga) > Math.max(4, p.size * 0.5) || p.righeMax > p.rows.length) return true;
    if (Math.abs(f.x0 - x0) > 3 || Math.abs(f.x1 - x1) > 3) {
      if (!una || p.first) return true;
      const r = p.rows[0];
      if (p.align === 'center' && Math.abs(f.x0 + f.x1 - r.x0 - r.x1) < 6) p.ind = f.x0 - mL;
      else if (p.align !== 'left' || Math.abs(f.x0 - r.x0) > 3 || f.x1 < r.x1 + 3) return true;
      p.destra = pw - mR - f.x1;
    }
    p.ombra = f.tinta;
    for (const w of p.rows.flatMap(r => r.words)) w.hl = null;
    return false;
  });
}
