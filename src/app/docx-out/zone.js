import { median } from '../docx-out.js';
import { pdfjsLib } from '../librerie.js';
/* DocxOut: grafici e riquadri colorati di una pagina con testo. Un grafico (assi, barre, linee con le loro etichette) diventa una
   sola immagine con le scritte dentro; un riquadro colorato accanto ad altro testo diventa una casella col suo testo. Misure in pixel. */

const NUMERICA = /^[-+−(]?[€$£]?\d[\d.,/]*%?\)?$/;

/* pezzi di riga separati da uno spazio largo: le etichette di un grafico stanno alla stessa altezza ma sono scritte diverse */
function pezzi(righe) {
  const out = [];
  for (const l of righe) {
    let cur = null;
    for (const w of [...l.words].filter(w => w.t && w.x0 != null).sort((a, b) => a.x0 - b.x0)) {
      const y0 = l.top,
        y1 = l.bottom;
      if (cur && w.x0 - cur.x1 < (y1 - y0) * 0.75) {
        cur.words.push(w);
        cur.x1 = Math.max(cur.x1, w.x1);
      } else out.push((cur = { x0: w.x0, x1: w.x1, y0, y1, words: [w], riga: l }));
    }
  }
  return out;
}

const dentro = (z, p, m = 0) => {
  const x = (p.x0 + p.x1) / 2,
    y = (p.y0 + p.y1) / 2;
  return x > z.x0 - m && x < z.x1 + m && y > z.y0 - m && y < z.y1 + m;
};
const allarga = (z, p) => {
  z.x0 = Math.min(z.x0, p.x0);
  z.x1 = Math.max(z.x1, p.x1);
  z.y0 = Math.min(z.y0, p.y0);
  z.y1 = Math.max(z.y1, p.y1);
};

/* segni pieni che non sono linee né fondi: barre, punti, curve. Per ogni pixel forte la lunghezza del tratto orizzontale e verticale */
function tratti(g, senza, rgba, W, H) {
  const forte = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < W * H; i++, j += 4) {
    if (senza[i] < 170) forte[i] = 1;
    else if (senza[i] === g[i] && senza[i] < 244) {
      const a = rgba[j],
        b = rgba[j + 1],
        c = rgba[j + 2];
      if (Math.max(a, b, c) - Math.min(a, b, c) > 70) forte[i] = 1;
    }
  }
  const oriz = new Uint16Array(W * H),
    vert = new Uint16Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0, o = y * W; x < W;) {
      if (!forte[o + x]) {
        x++;
        continue;
      }
      let b = x;
      while (b < W && forte[o + b]) b++;
      oriz.fill(b - x, o + x, o + b);
      x = b;
    }
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H;) {
      if (!forte[y * W + x]) {
        y++;
        continue;
      }
      let b = y;
      while (b < H && forte[b * W + x]) b++;
      for (let k = y; k < b; k++) vert[k * W + x] = b - y;
      y = b;
    }
  return { oriz, vert };
}

/* zone di disegno: celle di 3 pt con qualcosa che non è carta né testo, unite se vicine */
function macchie(senza, W, H, cella) {
  const gw = Math.ceil(W / cella),
    gh = Math.ceil(H / cella),
    on = new Uint8Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0, o = y * W, r = ((y / cella) | 0) * gw; x < W; x++) if (senza[o + x] < 244) on[r + ((x / cella) | 0)] = 1;
  const visto = new Uint8Array(gw * gh),
    out = [];
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || visto[i]) continue;
    const st = [i],
      z = { x0: gw, y0: gh, x1: 0, y1: 0 };
    visto[i] = 1;
    while (st.length) {
      const p = st.pop(),
        x = p % gw,
        y = (p - x) / gw;
      allarga(z, { x0: x, x1: x + 1, y0: y, y1: y + 1 });
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const X = x + dx,
            Y = y + dy,
            q = Y * gw + X;
          if (X < 0 || Y < 0 || X >= gw || Y >= gh || !on[q] || visto[q]) continue;
          visto[q] = 1;
          st.push(q);
        }
    }
    out.push({ x0: z.x0 * cella, y0: z.y0 * cella, x1: Math.min(W, z.x1 * cella), y1: Math.min(H, z.y1 * cella) });
  }
  return out;
}

/* grafici della pagina: { x0, y0, x1, y1 } con etichette, assi e legenda compresi.
   tabelle = griglie trovate dalle linee: una griglia vera (testo nelle celle, al più celle colorate per intero) non è un grafico */
export function trovaGrafici(img, senza, rgba, s, righe, tabelle, verticali = []) {
  const { w: W, h: H, g } = img,
    P = pezzi(righe),
    M = macchie(senza, W, H, Math.max(2, Math.round(3 * s)));
  const grandi = M.filter(z => z.x1 - z.x0 > 90 * s && z.y1 - z.y0 > 55 * s && (z.x1 - z.x0) * (z.y1 - z.y0) < W * H * 0.8);
  if (!grandi.length || P.length < 4) return [];
  const { oriz, vert } = tratti(g, senza, rgba, W, H),
    lunga = 40 * s,
    fine = 2.6 * s;
  const segni = (z, celle = []) => {
    let n = 0;
    const largo = (z.x1 - z.x0) * 0.85;
    for (let y = z.y0; y < z.y1; y += 2)
      for (let x = z.x0; x < z.x1; x += 2) {
        const i = y * W + x,
          h = oriz[i],
          v = vert[i];
        if (!h || (h <= fine && v <= fine) || (h >= lunga && v <= fine) || (v >= lunga && h <= fine) || h > largo) continue;
        if (celle.some(c => x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1)) continue;
        n++;
      }
    return (4 * n) / ((z.x1 - z.x0) * (z.y1 - z.y0));
  };
  // celle colorate per intero: fondo di una cella, non una barra
  const piene = t =>
    t.cells.filter(c => {
      let n = 0,
        k = 0;
      for (let y = Math.ceil(c.y0) + 4; y < c.y1 - 4; y += 3)
        for (let x = Math.ceil(c.x0) + 4; x < c.x1 - 4; x += 3) {
          n++;
          if (oriz[y * W + x]) k++;
        }
      return n && k > n * 0.8;
    });
  const out = [];
  for (const z0 of grandi) {
    const z = { ...z0 };
    const T = tabelle.filter(t => t.x0 < z.x1 && t.x1 > z.x0 && t.y0 < z.y1 && t.y1 > z.y0);
    const quanti = segni(z, T.flatMap(piene));
    if (quanti < 0.012) continue;
    // figura senza testo vero (un grafico già immagine, una foto): intera, non a pezzi. Vale se non risulta un grafico con le sue etichette
    const scritte = P.filter(p => dentro(z0, p)),
      alto = (z0.y1 - z0.y0) * 0.15,
      sopra = scritte.filter(p => p.y0 < z0.y0 + alto),
      sotto = scritte.filter(p => p.y1 > z0.y1 - alto),
      // il titolo appoggiato al bordo resta fuori
      f = { ...z0, y0: sopra.length ? Math.max(...sopra.map(p => p.y1)) + s : z0.y0, y1: sotto.length ? Math.min(...sotto.map(p => p.y0)) - s : z0.y1 };
    // (resti di lettere sotto righe più larghe della zona: testo, non figura)
    const attraversa = p => Math.min(p.x1, f.x1) - Math.max(p.x0, f.x0) > 12 * s && Math.min(p.y1, f.y1) - Math.max(p.y0, f.y0) > (p.y1 - p.y0) * 0.4,
      figura = quanti > 0.04 && scritte.length <= 3 && sopra.length + sotto.length === scritte.length && f.y1 - f.y0 > 50 * s && !P.some(attraversa);
    // legenda: quadratini colorati poco sotto o poco sopra (pieni: le code delle lettere no)
    const quadratino = m => {
      const i = ((m.y0 + m.y1) >> 1) * W + ((m.x0 + m.x1) >> 1);
      return m.x1 - m.x0 < 30 * s && m.y1 - m.y0 < 16 * s && Math.min(oriz[i], vert[i]) > 3 * s;
    };
    for (const m of M)
      if (m !== z0 && m.x0 > z0.x0 - 5 * s && m.x1 < z0.x1 + 5 * s && m.y0 < z0.y1 + 30 * s && m.y1 > z0.y0 - 20 * s && quadratino(m)) allarga(z, m);
    // etichette: scritte brevi dentro o attaccate alla zona (numeri degli assi, anni, nomi delle barre)
    for (let cambia = true; cambia;) {
      cambia = false;
      for (const p of P) {
        if (p.preso === z || p.words.length > 7) continue;
        const dx = Math.max(z.x0 - p.x1, p.x0 - z.x1, 0),
          dy = Math.max(z.y0 - p.y1, p.y0 - z.y1, 0),
          interno = !dx && !dy;
        if (!interno && (p.words.length > 3 || p.y1 < z.y0 || dx > 14 * s || dy > 9 * s || (dx && dy))) continue;
        p.preso = z;
        allarga(z, p);
        cambia = true;
      }
    }
    const qui = P.filter(p => dentro(z, p)),
      parole = qui.flatMap(p => p.words);
    const prosa = qui.filter(p => p.words.length >= 8).length,
      numeri = parole.filter(w => NUMERICA.test(w.t)).length;
    if (qui.length < 4 || prosa > 1 || (numeri < parole.length * 0.25 && qui.length < 8) || median(qui.map(p => p.words.length)) > 4) {
      if (figura) out.push(f);
      continue;
    }
    // il nome dell'asse, scritto in verticale accanto al grafico: può stare un po' più in là dei numeri
    for (const v of verticali) if (dentro(z, v, 16 * s) || (v.y0 >= z.y0 && v.y1 <= z.y1 && dentro(z, v, 28 * s))) allarga(z, v);
    if (z.x1 - z.x0 > W * 0.97 && z.y1 - z.y0 > H * 0.7) continue; // tutta la pagina: un modulo, non un grafico
    const m = 2 * s;
    out.push({
      x0: Math.max(0, Math.floor(z.x0 - m)),
      y0: Math.max(0, Math.floor(z.y0 - m)),
      x1: Math.min(W, Math.ceil(z.x1 + m)),
      y1: Math.min(H, Math.ceil(z.y1 + m)),
    });
  }
  return out;
}

/* riquadri di un solo colore con del testo dentro e altro testo accanto, alla stessa altezza */
export function trovaRiquadri(img, senza, rgba, s, righe) {
  const { w: W, h: H } = img,
    c = Math.max(2, Math.round(3 * s)),
    gw = Math.floor(W / c),
    gh = Math.floor(H / c),
    col = new Int32Array(gw * gh).fill(-1);
  const D = c >> 1;
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      const i = (y * c + D) * W + x * c + D;
      if (senza[i] < 244) col[y * gw + x] = senza[i];
    }
  const visto = new Uint8Array(gw * gh),
    P = pezzi(righe),
    out = [];
  for (let i = 0; i < col.length; i++) {
    if (col[i] < 0 || visto[i]) continue;
    const st = [i],
      z = { x0: gw, y0: gh, x1: 0, y1: 0 };
    let n = 0;
    visto[i] = 1;
    while (st.length) {
      const p = st.pop(),
        x = p % gw,
        y = (p - x) / gw;
      n++;
      allarga(z, { x0: x, x1: x + 1, y0: y, y1: y + 1 });
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const X = x + dx,
          Y = y + dy,
          q = Y * gw + X;
        if (X < 0 || Y < 0 || X >= gw || Y >= gh || visto[q] || Math.abs(col[q] - col[i]) > 6) continue;
        visto[q] = 1;
        st.push(q);
      }
    }
    const w = (z.x1 - z.x0) * c,
      h = (z.y1 - z.y0) * c;
    if (w < 60 * s || h < 25 * s || n < (z.x1 - z.x0) * (z.y1 - z.y0) * 0.7 || w * h > W * H * 0.6) continue;
    const q = { x0: z.x0 * c, y0: z.y0 * c, x1: z.x1 * c, y1: z.y1 * c };
    // parole tutte dentro (con un poco di margine) e altro testo accanto
    const mie = P.filter(p => dentro(q, p));
    if (!mie.length || mie.some(p => p.x0 < q.x0 - 4 * s || p.x1 > q.x1 + 4 * s)) continue;
    // la colonna ombreggiata di una tabella non è un riquadro: numeri, o righe alla stessa altezza di quelle accanto
    const fuori = P.filter(p => !dentro(q, p)),
      pari = mie.filter(p => fuori.some(o => Math.abs(o.riga.base - p.riga.base) < 1.5 * s)).length,
      parole = mie.flatMap(p => p.words);
    if (pari > mie.length * 0.5 || parole.filter(w => NUMERICA.test(w.t)).length > parole.length * 0.4) continue;
    if (P.some(p => !dentro(q, p) && Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) > (p.y1 - p.y0) * 0.6)) out.push(q);
  }
  return out;
}

/* toglie dalle righe le parole dentro la zona e le restituisce riga per riga */
export function staccaZona(righe, z) {
  const prese = [];
  for (const l of righe) {
    const si = l.words.filter(w => w.x0 != null && dentro(z, { x0: w.x0, x1: w.x1, y0: l.top, y1: l.bottom }));
    if (!si.length) continue;
    l.words = l.words.filter(w => !si.includes(w));
    prese.push({ ...l, words: si, x0: Math.min(...si.map(w => w.x0)), x1: Math.max(...si.map(w => w.x1)) });
    if (l.words.length) Object.assign(l, { x0: Math.min(...l.words.map(w => w.x0)), x1: Math.max(...l.words.map(w => w.x1)) });
  }
  return prese;
}

/* parole chiare su un fondo scuro o colorato: il colore è quello delle lettere, non del fondo; il fondo diventa l'evidenziazione se
   dietro non resta un'immagine. Senza, il testo bianco usciva rosso su rosso, sottolineato e barrato */
/* le celle con un fondo di mezzo tono (l'intestazione arancione di una tabella) coprono le linee che hanno attorno: qui il fondo
   diventa bianco e restano le linee, più scure. null se nella pagina non ce n'è */
export function senzaTinte(g, W, H, s) {
  const R = Math.max(4, Math.round(2.2 * s)),
    P = W + 1,
    somma = new Uint32Array(P * (H + 1));
  for (let y = 0; y < H; y++)
    for (let x = 0, riga = 0; x < W; x++) {
      riga += g[y * W + x] < 200 ? 1 : 0;
      somma[(y + 1) * P + x + 1] = somma[y * P + x + 1] + riga;
    }
  const scuri = (x0, y0, x1, y1) => somma[y1 * P + x1] - somma[y0 * P + x1] - somma[y1 * P + x0] + somma[y0 * P + x0];
  // toni pieni: dove tutto attorno è scuro allo stesso modo
  const toni = new Uint32Array(256);
  let n = 0;
  for (let y = R; y < H - R; y += 3)
    for (let x = R; x < W - R; x += 3) {
      const v = g[y * W + x];
      if (v < 200 && v > 90 && scuri(x - R, y - R, x + R + 1, y + R + 1) === (2 * R + 1) ** 2) {
        toni[v]++;
        n++;
      }
    }
  if (n < 150) return null;
  const pieni = [...toni.keys()].filter(v => toni[v] > n * 0.04);
  if (!pieni.length) return null;
  const via = new Uint8Array(256);
  for (const t of pieni) for (let v = t - 14; v < 256; v++) via[v] = 1;
  const out = g.slice();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (g[i] < 200 && via[g[i]] && scuri(Math.max(0, x - R), Math.max(0, y - R), Math.min(W, x + R + 1), Math.min(H, y + R + 1)) > (2 * R + 1) ** 2 * 0.3)
        out[i] = 255;
    }
  return out;
}

/* il colore vero delle scritte: si annota mentre la pagina si disegna (posizione e colore di ogni lettera) */
export function annotaColori() {
  const visti = new Map(); // riga di pixel → [x, colore]
  const prepara = (ctx, posto) => {
    const vero = ctx.fillText;
    ctx.fillText = function (t, x, y, ...a) {
      if (typeof this.fillStyle === 'string' && /^#[0-9a-f]{6}$/.test(this.fillStyle)) {
        const m = this.getTransform(),
          [dx, dy] = posto(),
          yy = Math.round(m.b * x + m.d * y + m.f + dy);
        if (!visti.has(yy)) visti.set(yy, []);
        visti.get(yy).push([m.a * x + m.c * y + m.e + dx, this.fillStyle.slice(1).toUpperCase()]);
      }
      return vero.call(this, t, x, y, ...a);
    };
  };
  return { visti, prepara };
}
/* il colore annotato vale più di quello misurato sui pixel: niente nero preso per chiaro né fondi inventati */
export function coloreScritto(w, l, visti) {
  const b = Math.round(l.base);
  for (const y of [b, b - 1, b + 1, b - 2, b + 2]) {
    const c = visti.get(y)?.find(([x]) => x > w.x0 - 2 && x < w.x1 - 1)?.[1];
    if (c) return c;
  }
  return null;
}
export function coloreVero(w, c) {
  if (!c) return;
  const [r, g, z] = [0, 2, 4].map(k => parseInt(c.slice(k, k + 2), 16)),
    lum = (r * 77 + g * 150 + z * 29) >> 8;
  if (lum > 215) return; // chiaro: decide suScuro, che conosce il fondo
  w.fondo = undefined;
  w.color = Math.max(r, g, z) - Math.min(r, g, z) > 45 || lum > 90 ? c : null;
  w.esatto = true;
  if (lum > 120) w.hl = null; // lettere chiare quasi quanto il fondo: i pixel «di fondo» erano loro
}

export function suScuro(w, l, rgba, W, H, scritto = null) {
  const x0 = Math.max(1, Math.floor(w.x0)),
    x1 = Math.min(W - 2, Math.ceil(w.x1)),
    alto = l.bottom - l.top,
    y0 = Math.max(0, Math.round(l.base - alto * 0.62)),
    y1 = Math.min(H - 1, Math.round(l.base));
  if (x1 - x0 < 3 || y1 - y0 < 3) return;
  const px = (x, y) => {
    const i = (y * W + x) * 4;
    return [rgba[i], rgba[i + 1], rgba[i + 2]];
  };
  const lum = p => (p[0] * 77 + p[1] * 150 + p[2] * 29) >> 8,
    tutti = [];
  // le lettere coprono meno di metà della parola: il punto di luminosità mediana è fondo
  for (let y = y0; y <= y1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) tutti.push(px(x, y));
  tutti.sort((a, b) => lum(a) - lum(b));
  // lettere chiare e nere di corpo (neretti larghi) coprono anche più di metà: se il loro colore si conosce, si tolgono
  const chiare = scritto ? lum([0, 2, 4].map(k => parseInt(scritto.slice(k, k + 2), 16))) : 0,
    resto = chiare > 215 ? tutti.filter(p => lum(p) < chiare - 40) : tutti;
  if (resto.length < tutti.length * 0.25) return;
  const fondo = resto[resto.length >> 1];
  // scritte chiare su una foto chiara: se il PDF dice che sono bianche, lo sono anche quando il fondo è appena più scuro
  if (lum(fondo) > (chiare > 215 ? 238 : 165)) return;
  let chiaro = null,
    d = 0;
  if (chiare > 215) [chiaro, d] = [[0, 2, 4].map(k => parseInt(scritto.slice(k, k + 2), 16)), 255];
  else
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const p = px(x, y);
        if (lum(p) - lum(fondo) > d) {
          d = lum(p) - lum(fondo);
          chiaro = p;
        }
      }
  if (d < 60) return;
  const hex = p =>
    p
      .map(v => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  Object.assign(w, { color: lum(chiaro) > 235 ? 'FFFFFF' : hex(chiaro), u: false, st: false, hl: null, fondo: hex(fondo) });
}

/* dove la pagina ha delle immagini (pt), dall'elenco dei disegni; i filetti e i fregi sottili fatti con un'immagine no */
export function zoneFoto(ops, vp) {
  const O = pdfjsLib.OPS,
    mul = pdfjsLib.Util.transform,
    IMG = new Set([O.paintImageXObject, O.paintJpegXObject, O.paintInlineImageXObject].filter(v => v !== undefined)),
    pila = [],
    out = [];
  let m = vp.transform;
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i];
    if (fn === O.save) pila.push(m);
    else if (fn === O.restore || fn === O.paintFormXObjectEnd) m = pila.pop() || m;
    else if (fn === O.transform) m = mul(m, a);
    else if (fn === O.paintFormXObjectBegin) {
      pila.push(m);
      if (a?.[0]) m = mul(m, a[0]);
    } else if (IMG.has(fn)) {
      const [x0, y0, x1, y1] = pdfjsLib.Util.getAxialAlignedBoundingBox([0, 0, 1, 1], m);
      if (x1 - x0 > 30 && y1 - y0 > 30) out.push({ x0, x1, y0, y1 });
    }
  });
  return out;
}
