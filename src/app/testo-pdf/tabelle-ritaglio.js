import { PDFLib } from '../librerie.js';
import { N, apply, arr, asciiBytes, fmt, hex2, inv, look, mul, nm, num } from '../testo-pdf.js';
import { parseContent } from './contenuto.js';
import { interpret, pageContent, pageFonts } from './righe.js';
/* Motore del testo PDF: linee delle tabelle tolte dalla pagina e ritaglio della pagina */
/* ---------- linee di una tabella tolte dal contenuto della pagina ----------
     Quando una tabella del PDF diventa modificabile (Modifica › Tabella) la sua griglia si ridisegna: le linee vecchie
     (tratti sottili e contorni dentro il riquadro della tabella) si tolgono dal contenuto, il resto della pagina —
     testo, riempimenti colorati, immagini — resta com'è. rects: riquadri delle tabelle nelle coordinate dell'editor. */
export function removeLines(pdfDoc, pageIndex, vt, rects) {
  if (!rects?.length) return 0;
  const page = pdfDoc.getPage(pageIndex),
    ctx = pdfDoc.context,
    bytes = pageContent(page),
    ops = parseContent(bytes);
  const PATH = new Set(['m', 'l', 'c', 'v', 'y', 'h', 're']),
    PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n']);
  let ctm = [1, 0, 0, 1, 0, 0],
    lw = 1;
  const st = [],
    drop = new Set();
  let path = [],
    pts = [],
    hasRe = false;
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i],
      v = o.args.map(x => (x && x.t === '#' ? x.v : NaN));
    if (o.op === 'q') st.push([ctm, lw]);
    else if (o.op === 'Q') {
      if (st.length) [ctm, lw] = st.pop();
    } else if (o.op === 'cm' && v.length === 6 && v.every(isFinite)) ctm = mul(v, ctm);
    else if (o.op === 'w' && isFinite(v[0])) lw = v[0];
    else if (PATH.has(o.op)) {
      path.push(i);
      const M = mul(ctm, vt);
      if (o.op === 're' && v.length === 4) {
        hasRe = true;
        for (const [x, y] of [
          [v[0], v[1]],
          [v[0] + v[2], v[1] + v[3]],
        ])
          pts.push(apply(M, x, y));
      } else for (let k = 0; k + 1 < v.length; k += 2) if (isFinite(v[k]) && isFinite(v[k + 1])) pts.push(apply(M, v[k], v[k + 1]));
    } else if (PAINT.has(o.op)) {
      if (pts.length) {
        const xs = pts.map(p => p[0]),
          ys = pts.map(p => p[1]),
          b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
        const dentro = rects.some(r => b.x0 >= r.x0 - 3 && b.x1 <= r.x1 + 3 && b.y0 >= r.y0 - 3 && b.y1 <= r.y1 + 3);
        const sottile = b.x1 - b.x0 <= 3.2 || b.y1 - b.y0 <= 3.2,
          contorno = /^[Ss]$/.test(o.op),
          // (gli sfondi delle celle che la nuova griglia ridisegna: r.fondi, i loro riquadri com'erano)
          fondo =
            !contorno &&
            o.op !== 'n' &&
            rects.some(r =>
              r.fondi?.some(f => Math.abs(f.x0 - b.x0) < 1.5 && Math.abs(f.x1 - b.x1) < 1.5 && Math.abs(f.y0 - b.y0) < 1.5 && Math.abs(f.y1 - b.y1) < 1.5),
            );
        if (dentro && (sottile || contorno || fondo || (hasRe && o.op === 'n'))) {
          for (const k of path) drop.add(k);
          drop.add(i);
        }
      }
      path = [];
      pts = [];
      hasRe = false;
    } else if (o.op === 'W' || o.op === 'W*') {
      /* ritaglio: il percorso resta */
    }
  }
  if (!drop.size) return 0;
  const pieces = [];
  let pos = 0;
  ops.forEach((o, idx) => {
    if (drop.has(idx)) {
      pieces.push(bytes.subarray(pos, o.start));
      pos = o.end;
    }
  });
  pieces.push(bytes.subarray(pos));
  let len = 0;
  pieces.forEach(x => (len += x.length + 1));
  const out = new Uint8Array(len);
  let o = 0;
  pieces.forEach(x => {
    out.set(x, o);
    o += x.length;
    out[o++] = 10;
  });
  page.node.set(N('Contents'), ctx.obj([ctx.register(ctx.flateStream(out))]));
  return drop.size;
}

/* ---------- ritaglio della pagina: toglie dal contenuto ciò che resta fuori da un rettangolo ----------
     rect in punti della vista (vt = utente → vista). Lettere (anche quelle invisibili di una scansione letta), disegni,
     immagini e commenti interamente fuori si tolgono davvero dal file, non solo si nascondono: chi cerca o copia il
     testo non li ritrova. Le lettere restano dove sono (al posto di quelle tolte, uno spostamento della stessa misura).
     Quello che sta a cavallo del bordo resta intero, e si vede solo la parte dentro. Poi i riquadri della pagina
     (MediaBox, CropBox, …) diventano il rettangolo. */
export function cropPage(pdfDoc, pageIndex, vt, r) {
  const page = pdfDoc.getPage(pageIndex),
    ctx = pdfDoc.context;
  const R = { x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h };
  const fuori = b => b.x1 < R.x0 - 0.5 || b.x0 > R.x1 + 0.5 || b.y1 < R.y0 - 0.5 || b.y0 > R.y1 + 0.5;
  const dentro = (x, y) => x >= R.x0 - 0.5 && x <= R.x1 + 0.5 && y >= R.y0 - 0.5 && y <= R.y1 + 0.5;
  const bbox = pts => {
    const xs = pts.map(p => p[0]),
      ys = pts.map(p => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const stat = { lettere: 0, disegni: 0, immagini: 0, commenti: 0, aCavallo: 0 };
  const bytes = pageContent(page),
    ops = parseContent(bytes);
  const repl = new Map(),
    drop = new Set();
  // lettere
  let shows = [];
  try {
    shows = interpret(page, bytes, ops, pageFonts(page, null));
  } catch (e) {
    console.warn('ritaglio: testo', e);
  }
  for (const s of shows) {
    if (!s.F || !s.gs.Tfs) continue;
    const S = [s.gs.Tfs * s.gs.Th, 0, 0, s.gs.Tfs, 0, s.gs.Trise];
    const via = new Set();
    for (const g of s.els) {
      if (g.code == null) continue;
      const [ux, uy] = apply(mul(mul(S, g.Tm), s.gs.ctm), g.w / 2000, 0.33),
        [x, y] = apply(vt, ux, uy);
      if (!dentro(x, y)) via.add(g);
    }
    if (!via.size) continue;
    stat.lettere += via.size;
    const gs = s.gs,
      two = s.F.twoByte;
    let out = s.op === "'" ? 'T*\n' : s.op === '"' ? `${fmt(gs.Tw)} Tw ${fmt(gs.Tc)} Tc T*\n` : '';
    const elems = [];
    let run = [];
    const chiudi = () => {
      if (run.length) {
        elems.push('<' + run.map(hex2).join('') + '>');
        run = [];
      }
    };
    for (const el of s.els) {
      if (el.num != null) {
        chiudi();
        elems.push(fmt(el.num));
        continue;
      }
      if (via.has(el)) {
        chiudi();
        elems.push(fmt(-(el.w + ((gs.Tc + (!two && el.code === 32 ? gs.Tw : 0)) * 1000) / gs.Tfs)));
      } else if (two) run.push(el.code >> 8, el.code & 255);
      else run.push(el.code);
    }
    chiudi();
    out += elems.length ? '[' + elems.join(' ') + '] TJ\n' : '';
    repl.set(s.idx, out);
  }
  // disegni e immagini
  const PATH = new Set(['m', 'l', 'c', 'v', 'y', 'h', 're']),
    PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n']);
  let ctm = [1, 0, 0, 1, 0, 0];
  const st = [];
  let path = [],
    pts = [],
    clip = false;
  const quadrato = M =>
    bbox(
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([x, y]) => apply(M, x, y)),
    );
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i],
      v = o.args.map(x => (x && x.t === '#' ? x.v : NaN));
    if (o.op === 'q') st.push(ctm);
    else if (o.op === 'Q') {
      if (st.length) ctm = st.pop();
    } else if (o.op === 'cm' && v.length === 6 && v.every(isFinite)) ctm = mul(v, ctm);
    else if (PATH.has(o.op)) {
      path.push(i);
      const M = mul(ctm, vt);
      if (o.op === 're' && v.length === 4) {
        for (const [x, y] of [
          [v[0], v[1]],
          [v[0] + v[2], v[1] + v[3]],
        ])
          pts.push(apply(M, x, y));
      } else for (let k = 0; k + 1 < v.length; k += 2) if (isFinite(v[k]) && isFinite(v[k + 1])) pts.push(apply(M, v[k], v[k + 1]));
    } else if (o.op === 'W' || o.op === 'W*') clip = true;
    else if (PAINT.has(o.op)) {
      // un percorso che ritaglia resta (toglierlo cambierebbe quello che c'è dopo)
      if (pts.length && !clip && fuori(bbox(pts))) {
        for (const k of path) drop.add(k);
        drop.add(i);
        stat.disegni++;
      }
      path = [];
      pts = [];
      clip = false;
    } else if (o.op === 'Do' || o.op === 'BI') {
      const b = quadrato(mul(ctm, vt));
      if (fuori(b)) {
        drop.add(i);
        stat.immagini++;
      } else if (b.x0 < R.x0 - 0.5 || b.x1 > R.x1 + 0.5 || b.y0 < R.y0 - 0.5 || b.y1 > R.y1 + 0.5) stat.aCavallo++;
    }
  }
  if (repl.size || drop.size) {
    const pieces = [asciiBytes('q\n')];
    let pos = 0;
    ops.forEach((o, idx) => {
      if (drop.has(idx)) {
        pieces.push(bytes.subarray(pos, o.start), asciiBytes('\n'));
        pos = o.end;
      } else if (repl.has(idx)) {
        pieces.push(bytes.subarray(pos, o.start), asciiBytes(repl.get(idx)));
        pos = o.end;
      }
    });
    pieces.push(bytes.subarray(pos), asciiBytes('\nQ\n'));
    let len = 0;
    pieces.forEach(p => (len += p.length));
    const out = new Uint8Array(len);
    let k = 0;
    pieces.forEach(p => {
      out.set(p, k);
      k += p.length;
    });
    page.node.set(N('Contents'), ctx.obj([ctx.register(ctx.flateStream(out))]));
  }
  // commenti e collegamenti fuori (i campi dei moduli restano: sono legati al modulo del documento)
  const an = look(ctx, page.node.get(N('Annots')));
  if (an instanceof PDFLib.PDFArray) {
    const keep = [];
    for (const ref of an.asArray()) {
      const d = look(ctx, ref),
        rc = d instanceof PDFLib.PDFDict ? arr(ctx, d.get(N('Rect')))?.map(num) : null;
      if (!rc || rc.length !== 4 || !rc.every(isFinite) || nm(d.get(N('Subtype'))) === 'Widget') {
        keep.push(ref);
        continue;
      }
      if (
        fuori(
          bbox(
            [
              [rc[0], rc[1]],
              [rc[2], rc[3]],
            ].map(([x, y]) => apply(vt, x, y)),
          ),
        )
      )
        stat.commenti++;
      else keep.push(ref);
    }
    if (stat.commenti) page.node.set(N('Annots'), ctx.obj(keep));
  }
  // i riquadri della pagina: il rettangolo, in coordinate del PDF
  const iv = inv(vt),
    b = bbox(
      [
        [R.x0, R.y0],
        [R.x1, R.y1],
      ].map(([x, y]) => apply(iv, x, y)),
    );
  const w = b.x1 - b.x0,
    hh = b.y1 - b.y0;
  page.setMediaBox(b.x0, b.y0, w, hh);
  page.setCropBox(b.x0, b.y0, w, hh);
  for (const k of ['BleedBox', 'TrimBox', 'ArtBox']) page.node.delete(N(k));
  return stat;
}

/* ---------- immagini, disegni e tabelle tolti dal loro posto ----------
     Quando un'immagine (o una tabella, o un disegno) del corpo della pagina scende con il testo, al suo posto di prima si
     tolgono dal contenuto i disegni e le immagini che stanno tutti dentro il suo riquadro (rects, nelle coordinate
     dell'editor); il resto della pagina resta com'è. La copia al posto nuovo la disegna Modifica (embedPage). */
export function removeInside(pdfDoc, pageIndex, vt, rects) {
  if (!rects?.length) return 0;
  const page = pdfDoc.getPage(pageIndex),
    ctx = pdfDoc.context,
    bytes = pageContent(page),
    ops = parseContent(bytes),
    xo = look(ctx, look(ctx, page.node.Resources?.())?.get?.(N('XObject')));
  const PATH = new Set(['m', 'l', 'c', 'v', 'y', 'h', 're']),
    PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n']),
    dentro = b => rects.some(r => b.x0 >= r.x0 - 3 && b.x1 <= r.x1 + 3 && b.y0 >= r.y0 - 3 && b.y1 <= r.y1 + 3),
    bbox = pts => ({
      x0: Math.min(...pts.map(p => p[0])),
      x1: Math.max(...pts.map(p => p[0])),
      y0: Math.min(...pts.map(p => p[1])),
      y1: Math.max(...pts.map(p => p[1])),
    });
  // il riquadro di un XObject: un'immagine è il quadrato unitario, un modulo il suo BBox (con la sua Matrix)
  const riquadro = (nome, M) => {
    let q = [0, 0, 1, 1],
      m = [1, 0, 0, 1, 0, 0];
    const x = nome && xo instanceof PDFLib.PDFDict ? look(ctx, xo.get(N(nome))) : null;
    if (x && nm(x.dict?.get(N('Subtype'))) === 'Form') {
      q = arr(ctx, x.dict.get(N('BBox')))?.map(num) || q;
      m = arr(ctx, x.dict.get(N('Matrix')))?.map(num) || m;
    }
    const T = mul(m, M);
    return bbox(
      [
        [q[0], q[1]],
        [q[2], q[1]],
        [q[0], q[3]],
        [q[2], q[3]],
      ].map(([a, b]) => apply(T, a, b)),
    );
  };
  let ctm = [1, 0, 0, 1, 0, 0],
    path = [],
    pts = [],
    clip = false;
  const st = [],
    drop = new Set();
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i],
      v = o.args.map(x => (x && x.t === '#' ? x.v : NaN));
    if (o.op === 'q') st.push(ctm);
    else if (o.op === 'Q') {
      if (st.length) ctm = st.pop();
    } else if (o.op === 'cm' && v.length === 6 && v.every(isFinite)) ctm = mul(v, ctm);
    else if (PATH.has(o.op)) {
      path.push(i);
      const M = mul(ctm, vt);
      if (o.op === 're' && v.length === 4)
        for (const [x, y] of [
          [v[0], v[1]],
          [v[0] + v[2], v[1] + v[3]],
        ])
          pts.push(apply(M, x, y));
      else for (let k = 0; k + 1 < v.length; k += 2) if (isFinite(v[k]) && isFinite(v[k + 1])) pts.push(apply(M, v[k], v[k + 1]));
    } else if (o.op === 'W' || o.op === 'W*') clip = true;
    else if (PAINT.has(o.op)) {
      // (un percorso che ritaglia resta: toglierlo cambierebbe quello che c'è dopo)
      if (pts.length && !clip && dentro(bbox(pts))) {
        for (const k of path) drop.add(k);
        drop.add(i);
      }
      path = [];
      pts = [];
      clip = false;
    } else if ((o.op === 'Do' || o.op === 'BI') && dentro(riquadro(o.op === 'Do' ? o.args[0]?.v : null, mul(ctm, vt)))) drop.add(i);
  }
  if (!drop.size) return 0;
  const pieces = [];
  let pos = 0;
  ops.forEach((o, idx) => {
    if (drop.has(idx)) {
      pieces.push(bytes.subarray(pos, o.start), asciiBytes('\n'));
      pos = o.end;
    }
  });
  pieces.push(bytes.subarray(pos));
  let len = 0;
  pieces.forEach(p => (len += p.length));
  const out = new Uint8Array(len);
  let k = 0;
  pieces.forEach(p => {
    out.set(p, k);
    k += p.length;
  });
  page.node.set(N('Contents'), ctx.obj([ctx.register(ctx.flateStream(out))]));
  return drop.size;
}

/* ---------- la pagina senza il suo testo ----------
     Per copiare nelle pagine aggiunte le linee e le cornici dell'intestazione e del piè di pagina senza il testo che c'è
     dentro (quello si copia a parte, con i numeri di pagina aggiornati): si tolgono i blocchi BT … ET del contenuto. */
export function removeText(pdfDoc, pageIndex) {
  const page = pdfDoc.getPage(pageIndex),
    ctx = pdfDoc.context,
    bytes = pageContent(page),
    ops = parseContent(bytes),
    pieces = [];
  let pos = 0,
    da = -1;
  for (const o of ops) {
    if (o.op === 'BT' && da < 0) da = o.start;
    else if (o.op === 'ET' && da >= 0) {
      pieces.push(bytes.subarray(pos, da), asciiBytes('\n'));
      pos = o.end;
      da = -1;
    }
  }
  if (!pieces.length) return 0;
  pieces.push(bytes.subarray(pos));
  let len = 0;
  pieces.forEach(p => (len += p.length));
  const out = new Uint8Array(len);
  let k = 0;
  pieces.forEach(p => {
    out.set(p, k);
    k += p.length;
  });
  page.node.set(N('Contents'), ctx.obj([ctx.register(ctx.flateStream(out))]));
  return pieces.length;
}
