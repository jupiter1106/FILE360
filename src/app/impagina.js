import { inParallel, keepMoveFocus, makeSortable, openPdf, parallelSlots, pdfWithPages, say, sec, tick, workspace } from './attrezzi-pdf.js';
import { checkbox, clamp, iconBtn, pdfSafe, plural, renderPageCanvas, saveDoc, seg, showResult, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { IS_TOUCH, aggiungiStile, h, ic, pigro } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, PDFLib, StandardFonts, degrees, rgb } from './librerie.js';
import { handoff } from './navigazione.js';
import { TOOLS } from './strumenti-elenco.js';
import { pageCard } from './strumenti-pagine.js';
import STILE_DEL_MODULO from '../stile/moduli/app-impagina.css';
aggiungiStile(STILE_DEL_MODULO, 'app-impagina');
/* =====================================================================
   Impaginazione: tutte le pagine nello stesso formato (A4…), più pagine per foglio, libretto da
   stampare fronte/retro, margini (per la rilegatura o rifilati), pagine doppie divise in due.
   Un solo «piano» (fogli con le pagine al loro posto) disegna l'anteprima e produce il PDF:
   quello che si vede è quello che si ottiene.
   ===================================================================== */
const PAPER = {
  a4: [595.28, 841.89, 'A4'],
  a3: [841.89, 1190.55, 'A3'],
  a5: [419.53, 595.28, 'A5'],
  letter: [612, 792, 'Lettera'],
  legal: [612, 1008, 'Legale'],
};
export const MMPT = 72 / 25.4;

export const Impose = pigro(() => {
  const { PDFName, PDFArray, PDFDict, PDFNumber, PDFRef, PDFPage, PDFStream } = PDFLib;
  const R = (x, y, w, hh) => ({ x, y, w, h: hh });
  // il rettangolo più grande con le proporzioni sw:sh dentro «box», centrato
  function fitRect(sw, sh, box, grow = true) {
    let s = Math.min(box.w / sw, box.h / sh);
    if (!grow) s = Math.min(1, s);
    const w = sw * s,
      hh = sh * s;
    return R(box.x + (box.w - w) / 2, box.y + (box.h - hh) / 2, w, hh);
  }
  // la parte di una pagina (w×h) con le proporzioni del riquadro, centrata (per «riempi»)
  function coverSrc(w, hh, box) {
    const a = box.w / box.h;
    return w / hh > a ? R((w - hh * a) / 2, 0, hh * a, hh) : R(0, (hh - w / a) / 2, w, w / a);
  }
  const landscape = s => s.w > s.h * 1.02;
  // formato più frequente (per «come la maggior parte delle pagine»)
  function commonSize(sizes) {
    const m = new Map();
    for (const s of sizes) {
      const k = [Math.round(Math.min(s.w, s.h) / 3), Math.round(Math.max(s.w, s.h) / 3)].join('x');
      const e = m.get(k) || { n: 0, s };
      e.n++;
      m.set(k, e);
    }
    const best = [...m.values()].sort((a, b) => b.n - a.n)[0].s;
    return [Math.min(best.w, best.h), Math.max(best.w, best.h)];
  }
  // il formato di una griglia (colonne × righe) che fa le pagine più grandi possibili
  function bestGrid(n, W, H, pw, ph, m, gap) {
    let best = null;
    for (const [pW, pH, land] of [
      [W, H, false],
      [H, W, true],
    ])
      for (let c = 1; c <= n; c++) {
        if (n % c) continue;
        const r = n / c;
        const cw = (pW - 2 * m - gap * (c - 1)) / c,
          ch = (pH - 2 * m - gap * (r - 1)) / r;
        const s = Math.min(cw / pw, ch / ph);
        if (!best || s > best.s + 1e-6) best = { s, c, r, W: pW, H: pH, land };
      }
    return best;
  }

  /* ---------- il piano: fogli, ognuno con le pagine (o parti di pagina) al loro posto ----------
     coordinate «visive» in punti, origine in alto a sinistra, come si vede la pagina (rotazione compresa) */
  function plan(sizes, st, crops) {
    const sheets = [],
      N = sizes.length;
    const one = (i, W, H, src, dst, extra = {}) => sheets.push({ W, H, items: [{ p: i, src, dst }], ...extra });
    if (st.mode === 'uniform') {
      const base = st.paper === 'common' ? commonSize(sizes) : PAPER[st.paper];
      const m = st.margin * MMPT;
      sizes.forEach((s, i) => {
        const land = st.orient === 'auto' ? landscape(s) : st.orient === 'land';
        const W = land ? Math.max(base[0], base[1]) : Math.min(base[0], base[1]),
          H = land ? Math.min(base[0], base[1]) : Math.max(base[0], base[1]);
        if (st.keepSame && Math.abs(W - s.w) < 3 && Math.abs(H - s.h) < 3 && m === 0)
          return one(i, s.w, s.h, R(0, 0, s.w, s.h), R(0, 0, s.w, s.h), { same: true });
        const box = R(m, m, W - 2 * m, H - 2 * m);
        if (st.fit === 'fill') one(i, W, H, coverSrc(s.w, s.h, box), box);
        else one(i, W, H, R(0, 0, s.w, s.h), fitRect(s.w, s.h, box, st.grow));
      });
    } else if (st.mode === 'margins' && st.mType === 'add') {
      const m = st.margin * MMPT,
        b = st.bind * MMPT;
      sizes.forEach((s, i) => {
        const left = !st.duplex || i % 2 === 0;
        const box = R(m + (left ? b : 0), m, s.w - 2 * m - b, s.h - 2 * m);
        one(i, s.w, s.h, R(0, 0, s.w, s.h), fitRect(s.w, s.h, box));
      });
    } else if (st.mode === 'margins') {
      const pad = st.pad * MMPT;
      // «stesso taglio»: l'unione dei contenuti, per pagine dello stesso formato
      const groups = new Map();
      if (st.cropSame)
        sizes.forEach((s, i) => {
          const c = crops[i];
          if (!c) return;
          const k = Math.round(s.w) + 'x' + Math.round(s.h),
            g = groups.get(k);
          groups.set(
            k,
            g
              ? { x: Math.min(g.x, c.x), y: Math.min(g.y, c.y), x2: Math.max(g.x2, c.x + c.w), y2: Math.max(g.y2, c.y + c.h) }
              : { x: c.x, y: c.y, x2: c.x + c.w, y2: c.y + c.h },
          );
        });
      sizes.forEach((s, i) => {
        let c = crops[i];
        if (!c) return one(i, s.w, s.h, R(0, 0, s.w, s.h), R(0, 0, s.w, s.h), { same: true }); // pagina bianca
        if (st.cropSame) {
          const g = groups.get(Math.round(s.w) + 'x' + Math.round(s.h));
          c = R(g.x, g.y, g.x2 - g.x, g.y2 - g.y);
        }
        const x = Math.max(0, c.x - pad),
          y = Math.max(0, c.y - pad),
          x2 = Math.min(s.w, c.x + c.w + pad),
          y2 = Math.min(s.h, c.y + c.h + pad);
        if (x < 2 && y < 2 && x2 > s.w - 2 && y2 > s.h - 2) return one(i, s.w, s.h, R(0, 0, s.w, s.h), R(0, 0, s.w, s.h), { same: true });
        one(i, x2 - x, y2 - y, R(x, y, x2 - x, y2 - y), R(0, 0, x2 - x, y2 - y));
      });
    } else if (st.mode === 'split') {
      sizes.forEach((s, i) => {
        const isDouble = st.splitAll || (landscape(s) && s.w > s.h * 1.1);
        if (!isDouble) return one(i, s.w, s.h, R(0, 0, s.w, s.h), R(0, 0, s.w, s.h), { same: true });
        if (st.splitAll && st.splitDir === 'h') {
          // sopra e sotto
          const c = s.h * st.cut;
          one(i, s.w, c, R(0, 0, s.w, c), R(0, 0, s.w, c), { half: 1 });
          one(i, s.w, s.h - c, R(0, c, s.w, s.h - c), R(0, 0, s.w, s.h - c), { half: 2 });
          return;
        }
        const c = s.w * st.cut;
        const L = () => one(i, c, s.h, R(0, 0, c, s.h), R(0, 0, c, s.h), { half: 1 }),
          Rt = () => one(i, s.w - c, s.h, R(c, 0, s.w - c, s.h), R(0, 0, s.w - c, s.h), { half: 2 });
        if (st.rtl) {
          Rt();
          L();
        } else {
          L();
          Rt();
        }
      });
    } else if (st.mode === 'poster') {
      // tavola grande su più fogli: in scala (100% = misure reali), con le parti sovrapposte per unirli
      const [a0, b0] = PAPER[st.paper === 'a3' ? 'a3' : 'a4'],
        m = st.margin * MMPT,
        ov = st.overlap * MMPT;
      sizes.forEach((s, i) => {
        const k = st.pscale === 'fit1' ? null : (st.pscale === 'custom' ? st.pct : 100) / 100;
        if (k == null) {
          const land = landscape(s),
            W = land ? Math.max(a0, b0) : Math.min(a0, b0),
            H = land ? Math.min(a0, b0) : Math.max(a0, b0);
          return one(i, W, H, R(0, 0, s.w, s.h), fitRect(s.w, s.h, R(m, m, W - 2 * m, H - 2 * m)));
        }
        const count = (W, H) => {
          const pw = W - 2 * m,
            ph = H - 2 * m;
          return { W, H, pw, ph, cols: Math.max(1, Math.ceil((s.w * k - ov) / (pw - ov))), rows: Math.max(1, Math.ceil((s.h * k - ov) / (ph - ov))) };
        };
        const A = count(Math.min(a0, b0), Math.max(a0, b0)),
          B = count(Math.max(a0, b0), Math.min(a0, b0)),
          g = A.cols * A.rows <= B.cols * B.rows ? A : B;
        for (let r = 0; r < g.rows; r++)
          for (let c = 0; c < g.cols; c++) {
            const sx = (c * (g.pw - ov)) / k,
              sy = (r * (g.ph - ov)) / k,
              sw = Math.min(g.pw / k, s.w - sx),
              sh = Math.min(g.ph / k, s.h - sy);
            if (sw <= 0.5 || sh <= 0.5) continue;
            sheets.push({
              W: g.W,
              H: g.H,
              items: [{ p: i, src: R(sx, sy, sw, sh), dst: R(m, m, sw * k, sh * k) }],
              poster: {
                r,
                c,
                rows: g.rows,
                cols: g.cols,
                label: String.fromCharCode(65 + (r % 26)) + (c + 1),
                m,
                ov,
                marks: st.marks,
                page: i + 1,
                pct: Math.round(k * 100),
              },
            });
          }
      });
    } else if (st.mode === 'nup') {
      const [pw0, ph0] = PAPER[st.paper],
        n = st.n,
        m = st.margin * MMPT,
        gap = st.border ? 4 * MMPT : 2 * MMPT;
      const ref = sizes[0] && commonSize(sizes);
      const majorityLand = sizes.filter(landscape).length > N / 2;
      const g = bestGrid(n, pw0, ph0, majorityLand ? ref[1] : ref[0], majorityLand ? ref[0] : ref[1], m, gap);
      const cw = (g.W - 2 * m - gap * (g.c - 1)) / g.c,
        ch = (g.H - 2 * m - gap * (g.r - 1)) / g.r;
      for (let k = 0; k < N; k += n) {
        const items = [];
        for (let j = 0; j < n && k + j < N; j++) {
          const col = st.order === 'cols' ? Math.floor(j / g.r) : j % g.c,
            row = st.order === 'cols' ? j % g.r : Math.floor(j / g.c);
          const cell = R(m + col * (cw + gap), m + row * (ch + gap), cw, ch),
            s = sizes[k + j];
          items.push({ p: k + j, src: R(0, 0, s.w, s.h), dst: fitRect(s.w, s.h, cell), cell });
        }
        sheets.push({ W: g.W, H: g.H, items, border: st.border });
      }
    } else if (st.mode === 'booklet') {
      const [a, b] = PAPER[st.paper],
        W = Math.max(a, b),
        H = Math.min(a, b),
        m = st.margin * MMPT,
        gut = st.gutter * MMPT;
      const half = W / 2;
      const P = Math.ceil(N / 4) * 4,
        sig = st.sig ? st.sig * 4 : P;
      const cell = (side, p) => {
        const box = side === 0 ? R(m, m, half - m - gut / 2, H - 2 * m) : R(half + gut / 2, m, half - m - gut / 2, H - 2 * m);
        if (p >= N) return null;
        const s = sizes[p];
        // la pagina di sinistra verso la piega (a destra), quella di destra verso la piega (a sinistra)
        const d = fitRect(s.w, s.h, box);
        if (st.toFold) d.x = side === 0 ? box.x + box.w - d.w : box.x;
        return { p, src: R(0, 0, s.w, s.h), dst: d };
      };
      let sheetNo = 0;
      for (let a0 = 0; a0 < P; a0 += sig) {
        const c = Math.min(sig, P - a0),
          b0 = a0 + c - 1;
        for (let i = 0; i < c / 4; i++) {
          sheetNo++;
          sheets.push({
            W,
            H,
            items: [cell(0, b0 - 2 * i), cell(1, a0 + 2 * i)].filter(Boolean),
            label: `Foglio ${sheetNo} · fronte`,
            fold: true,
            blanks: [b0 - 2 * i, a0 + 2 * i].filter(x => x >= N).length,
          });
          sheets.push({
            W,
            H,
            items: [cell(0, a0 + 2 * i + 1), cell(1, b0 - 2 * i - 1)].filter(Boolean),
            label: `Foglio ${sheetNo} · retro`,
            fold: true,
            blanks: [a0 + 2 * i + 1, b0 - 2 * i - 1].filter(x => x >= N).length,
          });
        }
      }
    }
    return sheets;
  }

  /* ---------- dal piano al PDF ---------- */
  const rotOf = pg => ((pg.getRotation().angle % 360) + 360) % 360;
  // da coordinate visive (in alto a sinistra) allo spazio della pagina non ruotata
  function visPt(vx, vy, rot, cb) {
    if (rot === 90) return [cb.x + vy, cb.y + vx];
    if (rot === 180) return [cb.x + cb.width - vx, cb.y + vy];
    if (rot === 270) return [cb.x + cb.width - vy, cb.y + cb.height - vx];
    return [cb.x + vx, cb.y + cb.height - vy];
  }
  function visRect(r, rot, cb) {
    const [x1, y1] = visPt(r.x, r.y, rot, cb),
      [x2, y2] = visPt(r.x + r.w, r.y + r.h, rot, cb);
    return R(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  }
  const fmt = n => (Math.round(n * 1e4) / 1e4).toString();
  const num = (ctx, o) => {
    o = o instanceof PDFRef ? ctx.lookup(o) : o;
    return o?.asNumber ? o.asNumber() : 0;
  };
  // trasforma le annotazioni (link, note, evidenziazioni, campi) con la pagina; via quelle tagliate fuori
  function moveAnnots(pdf, page, M, keep) {
    const ctx = pdf.context,
      arr = page.node.lookup(PDFName.of('Annots'));
    if (!(arr instanceof PDFArray)) return;
    const T = (x, y) => [M[0] * x + M[4], M[3] * y + M[5]];
    const out = [];
    for (const ref of arr.asArray()) {
      const a = ref instanceof PDFRef ? ctx.lookup(ref) : ref;
      if (!(a instanceof PDFDict)) continue;
      const r = a.lookup(PDFName.of('Rect'));
      if (!(r instanceof PDFArray)) {
        out.push(ref);
        continue;
      }
      const [x1, y1, x2, y2] = r.asArray().map(v => num(ctx, v));
      // fuori dal pezzo tenuto (pagine divise o rifilate): via
      if (
        keep &&
        (Math.min(x1, x2) >= keep.x + keep.w - 0.5 ||
          Math.max(x1, x2) <= keep.x + 0.5 ||
          Math.min(y1, y2) >= keep.y + keep.h - 0.5 ||
          Math.max(y1, y2) <= keep.y + 0.5)
      )
        continue;
      const [a1, b1] = T(x1, y1),
        [a2, b2] = T(x2, y2);
      a.set(PDFName.of('Rect'), ctx.obj([a1, b1, a2, b2].map(Number)));
      for (const key of ['QuadPoints', 'Vertices', 'L', 'CL']) {
        const q = a.lookup(PDFName.of(key));
        if (q instanceof PDFArray) a.set(PDFName.of(key), ctx.obj(q.asArray().map((v, k) => (k % 2 ? M[3] * num(ctx, v) + M[5] : M[0] * num(ctx, v) + M[4]))));
      }
      const ink = a.lookup(PDFName.of('InkList'));
      if (ink instanceof PDFArray)
        a.set(
          PDFName.of('InkList'),
          ctx.obj(ink.asArray().map(l => (ctx.lookup(l) || l).asArray().map((v, k) => (k % 2 ? M[3] * num(ctx, v) + M[5] : M[0] * num(ctx, v) + M[4])))),
        );
      out.push(ref);
    }
    page.node.set(PDFName.of('Annots'), ctx.obj(out));
  }
  // un foglio con una sola pagina: si sposta e si scala il contenuto della pagina stessa (testo, link,
  // campi e note restano veri, nulla diventa immagine)
  function transformInPlace(pdf, page, sh) {
    const it = sh.items[0],
      rot = rotOf(page),
      cb = page.getCropBox();
    const S = visRect(it.src, rot, cb);
    const Wu = rot % 180 ? sh.H : sh.W,
      Hu = rot % 180 ? sh.W : sh.H;
    const D = visRect(it.dst, rot, { x: 0, y: 0, width: Wu, height: Hu });
    const s = D.w / S.w,
      tx = D.x - s * S.x,
      ty = D.y - s * S.y;
    const ctx = pdf.context;
    const pre = ctx.register(ctx.flateStream(`q ${fmt(s)} 0 0 ${fmt(s)} ${fmt(tx)} ${fmt(ty)} cm ${fmt(S.x)} ${fmt(S.y)} ${fmt(S.w)} ${fmt(S.h)} re W n\n`));
    const post = ctx.register(ctx.flateStream('\nQ\n'));
    const c = page.node.get(PDFName.of('Contents')),
      cl = c instanceof PDFRef ? ctx.lookup(c) : c;
    const list = cl instanceof PDFArray ? cl.asArray() : c ? [c] : [];
    page.node.set(PDFName.of('Contents'), ctx.obj([pre, ...list, post]));
    for (const k of ['CropBox', 'BleedBox', 'TrimBox', 'ArtBox']) page.node.delete(PDFName.of(k));
    page.node.set(PDFName.of('MediaBox'), ctx.obj([0, 0, Wu, Hu].map(v => Math.round(v * 100) / 100)));
    moveAnnots(pdf, page, [s, 0, 0, s, tx, ty], S);
  }
  // le note, i timbri e i campi compilati diventano parte della pagina (servono per metterla in un foglio)
  function flattenAnnots(pdf) {
    try {
      const f = pdf.getForm();
      if (f.getFields().length) f.flatten({ updateFieldAppearances: true });
    } catch (e) {
      console.warn('flatten', e);
    }
    const ctx = pdf.context;
    for (const page of pdf.getPages()) {
      const arr = page.node.lookup(PDFName.of('Annots'));
      if (!(arr instanceof PDFArray)) continue;
      const keep = [];
      for (const ref of arr.asArray()) {
        const a = ref instanceof PDFRef ? ctx.lookup(ref) : ref;
        if (!(a instanceof PDFDict)) continue;
        const st = a.lookup(PDFName.of('Subtype'))?.toString();
        if (st === '/Link' || st === '/Popup') continue;
        const flags = num(ctx, a.get(PDFName.of('F')));
        if (flags & 2) continue;
        // l'aspetto della nota (per i pulsanti e le caselle: quello dello stato attuale)
        const apD = a.lookup(PDFName.of('AP'));
        let apRef = apD instanceof PDFDict ? apD.get(PDFName.of('N')) : null;
        let ap = apRef instanceof PDFRef ? ctx.lookup(apRef) : apRef;
        if (ap instanceof PDFDict) {
          const as = a.lookup(PDFName.of('AS'));
          apRef = as ? ap.get(as) : null;
          ap = apRef instanceof PDFRef ? ctx.lookup(apRef) : apRef;
        }
        if (ap instanceof PDFStream && !(apRef instanceof PDFRef)) apRef = ctx.register(ap);
        if (!(ap instanceof PDFStream) || !apRef) {
          keep.push(ref);
          continue;
        }
        const r = a
          .lookup(PDFName.of('Rect'))
          .asArray()
          .map(v => num(ctx, v));
        const bb = ap.dict
          .lookup(PDFName.of('BBox'))
          ?.asArray()
          .map(v => num(ctx, v)) || [0, 0, 1, 1];
        const mt = ap.dict
          .lookup(PDFName.of('Matrix'))
          ?.asArray()
          .map(v => num(ctx, v)) || [1, 0, 0, 1, 0, 0];
        const pts = [
          [bb[0], bb[1]],
          [bb[2], bb[1]],
          [bb[0], bb[3]],
          [bb[2], bb[3]],
        ].map(([x, y]) => [mt[0] * x + mt[2] * y + mt[4], mt[1] * x + mt[3] * y + mt[5]]);
        const tx0 = Math.min(...pts.map(p => p[0])),
          ty0 = Math.min(...pts.map(p => p[1])),
          tw = Math.max(...pts.map(p => p[0])) - tx0,
          th = Math.max(...pts.map(p => p[1])) - ty0;
        if (tw <= 0 || th <= 0) continue;
        const rx = Math.min(r[0], r[2]),
          ry = Math.min(r[1], r[3]),
          sx = Math.abs(r[2] - r[0]) / tw,
          sy = Math.abs(r[3] - r[1]) / th;
        if (!ap.dict.has(PDFName.of('Subtype'))) {
          ap.dict.set(PDFName.of('Type'), PDFName.of('XObject'));
          ap.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
        }
        const name = page.node.newXObject('Ann', apRef);
        page.pushOperators(
          PDFLib.pushGraphicsState(),
          PDFLib.concatTransformationMatrix(sx, 0, 0, sy, rx - sx * tx0, ry - sy * ty0),
          PDFLib.drawObject(name),
          PDFLib.popGraphicsState(),
        );
      }
      page.node.set(PDFName.of('Annots'), ctx.obj(keep));
    }
  }
  // una copia leggera della pagina (stessi contenuti e risorse, nessun duplicato nel file)
  function twinPage(pdf, page) {
    const ctx = pdf.context,
      leaf = page.node.clone(ctx);
    const ann = page.node.lookup(PDFName.of('Annots'));
    leaf.delete(PDFName.of('Annots'));
    const ref = ctx.register(leaf),
      twin = PDFPage.of(leaf, ref, pdf);
    if (ann instanceof PDFArray) {
      const list = [];
      for (const r of ann.asArray()) {
        const a = ctx.lookup(r);
        if (!(a instanceof PDFDict) || a.lookup(PDFName.of('Subtype'))?.toString() === '/Widget') continue;
        const c = a.clone(ctx);
        c.set(PDFName.of('P'), ref);
        list.push(ctx.register(c));
      }
      leaf.set(PDFName.of('Annots'), ctx.obj(list));
    }
    return twin;
  }
  async function build(bytes, sheets, { onProgress = () => {}, title } = {}) {
    const multi = sheets.some(s => s.items.length !== 1 || s.border || s.fold || s.poster);
    if (!multi) {
      // ogni foglio = una pagina: si lavora sul documento stesso (segnalibri, link, moduli restano)
      const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      const pages = pdf.getPages(),
        uses = new Map();
      const targets = [];
      for (const sh of sheets) {
        const p = sh.items[0].p,
          n = uses.get(p) || 0;
        uses.set(p, n + 1);
        targets.push([sh, n === 0 ? pages[p] : null, p]);
      }
      // le copie (pagine divise) subito dopo l'originale
      let offset = 0;
      for (let k = 0; k < targets.length; k++) {
        const [sh, pg, p] = targets[k];
        if (!pg) {
          const t = twinPage(pdf, pages[p]);
          pdf.insertPage(k, t);
          targets[k][1] = t;
          offset++;
        }
      }
      for (const [k, [sh, pg]] of targets.entries()) {
        if (!sh.same) transformInPlace(pdf, pg, sh);
        if (k % 20 === 0) {
          onProgress(k / targets.length);
          await tick();
        }
      }
      return saveDoc(pdf);
    }
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    flattenAnnots(src);
    const out = await PDFDocument.create();
    try {
      out.setTitle(title || src.getTitle() || '');
    } catch {}
    const sp = src.getPages();
    const used = [...new Set(sheets.flatMap(s => s.items.map(i => i.p)))].sort((a, b) => a - b);
    const embeds = new Map();
    for (let k = 0; k < used.length; k += 50) {
      const chunk = used.slice(k, k + 50);
      const em = await out.embedPages(
        chunk.map(p => sp[p]),
        chunk.map(p => {
          const cb = sp[p].getCropBox();
          return { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height };
        }),
      );
      chunk.forEach((p, i) => embeds.set(p, em[i]));
      onProgress((0.4 * k) / used.length);
      await tick();
    }
    for (const [k, sh] of sheets.entries()) {
      const pg = out.addPage([sh.W, sh.H]);
      for (const it of sh.items) {
        const e = embeds.get(it.p),
          rot = rotOf(sp[it.p]),
          cb = sp[it.p].getCropBox();
        const visW = rot % 180 ? cb.height : cb.width,
          s = it.dst.w / it.src.w;
        const wu = cb.width * s,
          hu = cb.height * s;
        // la pagina intera ridotta, con il punto (src.x, src.y) sul punto (dst.x, dst.y)
        const full = R(it.dst.x - it.src.x * s, it.dst.y - it.src.y * s, visW * s, (rot % 180 ? cb.width : cb.height) * s);
        const bx = full.x,
          by = sh.H - (full.y + full.h);
        let x = bx,
          y = by;
        if (rot === 90) {
          y = by + wu;
        } else if (rot === 180) {
          x = bx + wu;
          y = by + hu;
        } else if (rot === 270) {
          x = bx + hu;
        }
        const clip = it.src.w < visW - 0.5 || it.src.h < (rot % 180 ? cb.width : cb.height) - 0.5;
        if (clip)
          pg.pushOperators(
            PDFLib.pushGraphicsState(),
            PDFLib.rectangle(it.dst.x, sh.H - it.dst.y - it.dst.h, it.dst.w, it.dst.h),
            PDFLib.clip(),
            PDFLib.endPath(),
          );
        pg.drawPage(e, { x, y, xScale: s, yScale: s, rotate: degrees(-rot) });
        if (clip) pg.pushOperators(PDFLib.popGraphicsState());
        if (sh.border)
          pg.drawRectangle({
            x: it.dst.x,
            y: sh.H - it.dst.y - it.dst.h,
            width: it.dst.w,
            height: it.dst.h,
            borderColor: rgb(0.6, 0.6, 0.6),
            borderWidth: 0.5,
          });
      }
      if (sh.poster?.marks) {
        // crocini agli angoli della parte stampata, linee della sovrapposizione, nome del foglio
        const P = sh.poster,
          it = sh.items[0],
          x0 = it.dst.x,
          y0 = sh.H - it.dst.y - it.dst.h,
          x1 = x0 + it.dst.w,
          y1 = y0 + it.dst.h,
          L = 4 * MMPT,
          gray = rgb(0.35, 0.35, 0.4);
        if (!out._pf) out._pf = await out.embedFont(StandardFonts.Helvetica);
        for (const [x, y, dx, dy] of [
          [x0, y0, -1, -1],
          [x1, y0, 1, -1],
          [x0, y1, -1, 1],
          [x1, y1, 1, 1],
        ]) {
          pg.drawLine({ start: { x, y }, end: { x: x + dx * L, y }, thickness: 0.4, color: gray });
          pg.drawLine({ start: { x, y }, end: { x, y: y + dy * L }, thickness: 0.4, color: gray });
        }
        if (P.c < P.cols - 1)
          pg.drawLine({ start: { x: x1 - P.ov, y: y0 }, end: { x: x1 - P.ov, y: y1 }, thickness: 0.4, color: rgb(0.9, 0.2, 0.4), dashArray: [3, 3] });
        if (P.r < P.rows - 1)
          pg.drawLine({ start: { x: x0, y: y0 + P.ov }, end: { x: x1, y: y0 + P.ov }, thickness: 0.4, color: rgb(0.9, 0.2, 0.4), dashArray: [3, 3] });
        const t = `Foglio ${P.label} · riga ${P.r + 1} di ${P.rows}, colonna ${P.c + 1} di ${P.cols} · pagina ${P.page} · scala ${P.pct}% · le linee tratteggiate segnano dove si sovrappone il foglio accanto`;
        pg.drawText(pdfSafe(out._pf, t), { x: x0, y: Math.max(3, y0 - 9), size: 6, font: out._pf, color: gray });
      }
      if (k % 10 === 0) {
        onProgress(0.4 + (0.6 * k) / sheets.length);
        await tick();
      }
    }
    return saveDoc(out);
  }
  // dove c'è qualcosa sulla pagina (per rifilare i margini bianchi), in punti visivi
  async function contentBox(pdfjs, p) {
    const r = await renderPageCanvas(pdfjs, p, 72, { maxPixels: 4e6 });
    const c = r.canvas,
      W = c.width,
      H = c.height,
      d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const rows = new Uint32Array(H),
      cols = new Uint32Array(W);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 225) {
          rows[y]++;
          cols[x]++;
        }
      }
    const first = a => {
        for (let i = 0; i < a.length; i++) if (a[i] > 1) return i;
        return -1;
      },
      last = a => {
        for (let i = a.length - 1; i >= 0; i--) if (a[i] > 1) return i;
        return -1;
      };
    const x0 = first(cols),
      x1 = last(cols),
      y0 = first(rows),
      y1 = last(rows);
    c.width = c.height = 0;
    if (x0 < 0 || y0 < 0) return null;
    const k = 1 / r.scale;
    return R(x0 * k, y0 * k, (x1 - x0 + 1) * k, (y1 - y0 + 1) * k);
  }
  return { plan, build, contentBox, fitRect, commonSize, landscape };
});

export async function startImpagina(stage, files, tool, opt = {}) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  // formati delle pagine come si vedono (rotazione e ritaglio compresi)
  const sizes = await withBusy('Lettura delle pagine…', async () => {
    const lib = await PDFDocument.load(doc.bytes, { ignoreEncryption: true, updateMetadata: false });
    return lib.getPages().map(pg => {
      const cb = pg.getCropBox(),
        r = ((pg.getRotation().angle % 360) + 360) % 360;
      return r % 180 ? { w: cb.height, h: cb.width } : { w: cb.width, h: cb.height };
    });
  });
  const mixed = new Set(sizes.map(s => Math.round(Math.min(s.w, s.h) / 6) + 'x' + Math.round(Math.max(s.w, s.h) / 6))).size > 1;
  const doubles = sizes.filter(s => s.w > s.h * 1.1).length;
  // il modo più probabile, dal documento: formati misti → uniforma; scansioni a doppia pagina → dividi
  const st = {
    mode: mixed ? 'uniform' : doubles > N / 2 && N > 1 ? 'split' : 'nup',
    paper: 'a4',
    orient: 'auto',
    fit: 'fit',
    grow: true,
    keepSame: true,
    margin: 0,
    n: 2,
    order: 'rows',
    border: false,
    sig: 0,
    gutter: 0,
    toFold: false,
    mType: 'add',
    bind: 15,
    duplex: false,
    pad: 5,
    cropSame: true,
    splitAll: false,
    splitDir: 'v',
    cut: 0.5,
    rtl: false,
    pscale: '100',
    pct: 100,
    overlap: 10,
    marks: true,
  };
  // tavole più grandi di un A3: si propone la stampa su più fogli
  if (opt.mode === 'poster' || sizes.some(s => Math.max(s.w, s.h) > 1191 * 1.05)) {
    st.mode = 'poster';
    st.margin = 6;
  }
  const MARGIN_DEF = { uniform: 0, nup: 5, booklet: 5, margins: 0, poster: 6 };
  st.margin = MARGIN_DEF[st.mode] ?? 0;
  let crops = null,
    cropsBusy = false;
  const MODES = [
    ['uniform', 'Stesso formato', 'Tutte le pagine in A4 (o in un altro formato), anche scansioni e ricevute di misure diverse.'],
    ['nup', 'Più pagine per foglio', '2, 4, 6 o 9 pagine in un foglio: per stampare risparmiando carta.'],
    ['booklet', 'Libretto', 'Le pagine in ordine per stampare fronte/retro, piegare a metà e pinzare.'],
    ['margins', 'Margini', 'Aggiungi spazio per la rilegatura, o togli i margini bianchi.'],
    ['split', 'Dividi le pagine doppie', 'Scansioni di libri o registri aperti: ogni foglio diventa due pagine.'],
    [
      'poster',
      'Tavola su più fogli',
      'Una tavola grande (A0, A1, A2) stampata in scala reale su fogli A4 o A3, da unire: parti sovrapposte, crocini e nome di ogni foglio.',
    ],
  ];
  const modesEl = h('div', { class: 'levels' });
  const drawModes = () =>
    modesEl.replaceChildren(
      ...MODES.map(([id, name, desc]) =>
        h(
          'button',
          {
            class: 'level' + (st.mode === id ? ' on' : ''),
            dataset: { mode: id },
            onclick: () => {
              if (st.mode === id) return;
              st.mode = id;
              st.margin = MARGIN_DEF[id] ?? 0;
              drawModes();
              drawOpts();
              refresh();
            },
          },
          h('span', { class: 'dot' }),
          h('div', {}, h('b', {}, name), st.mode === id ? h('span', {}, desc) : null),
        ),
      ),
    );
  const opts = h('div', { class: 'opt-stack' });
  const summary = h('div', { class: 'hint' });
  const numIn = (key, min, max, step = 1, unit = 'mm') =>
    h(
      'label',
      { class: 'field grow' },
      unit === 'mm'
        ? { margin: 'Margine (mm)', bind: 'Rilegatura (mm)', pad: 'Bordo lasciato (mm)', gutter: 'Spazio alla piega (mm)', overlap: 'Sovrapposizione (mm)' }[
            key
          ]
        : key === 'pct'
          ? 'Scala (%)'
          : key,
      h('input', {
        class: 'input',
        type: 'number',
        min,
        max,
        step,
        value: st[key],
        oninput: e => {
          const v = parseFloat(e.target.value);
          if (!isNaN(v)) {
            st[key] = clamp(v, min, max);
            refresh();
          }
        },
      }),
    );
  const paperSeg = list =>
    seg(
      list.map(k => [k, k === 'common' ? 'Il più usato' : PAPER[k][2]]),
      st.paper,
      v => {
        st.paper = v;
        refresh();
      },
    );
  function drawOpts() {
    const o = [];
    if (st.mode === 'uniform') {
      o.push(
        sec('Formato', paperSeg(['a4', 'a3', 'a5', 'letter', 'common'])),
        sec(
          'Orientamento',
          seg(
            [
              ['auto', 'Come la pagina'],
              ['port', 'Verticale'],
              ['land', 'Orizzontale'],
            ],
            st.orient,
            v => {
              st.orient = v;
              refresh();
            },
          ),
        ),
        sec(
          'Adattamento',
          seg(
            [
              ['fit', 'Adatta intera'],
              ['fill', 'Riempi il foglio'],
            ],
            st.fit,
            v => {
              st.fit = v;
              drawOpts();
              refresh();
            },
          ),
          h(
            'div',
            { class: 'muted small', style: { marginTop: '6px' } },
            st.fit === 'fit'
              ? 'La pagina entra tutta, centrata: nulla viene tagliato.'
              : 'La pagina copre tutto il foglio: i bordi in eccesso vengono tagliati.',
          ),
        ),
        sec(
          '',
          st.fit === 'fit'
            ? checkbox(
                'Ingrandisci le pagine più piccole',
                st.grow,
                v => {
                  st.grow = v;
                  refresh();
                },
                'Spento: ricevute e foglietti restano a grandezza reale, al centro del foglio.',
              )
            : null,
          checkbox('Lascia com’è chi ha già il formato giusto', st.keepSame, v => {
            st.keepSame = v;
            refresh();
          }),
        ),
        h('div', { class: 'row' }, numIn('margin', 0, 50)),
      );
    } else if (st.mode === 'nup') {
      o.push(
        sec(
          'Pagine per foglio',
          seg(
            [
              [2, '2'],
              [4, '4'],
              [6, '6'],
              [9, '9'],
            ],
            st.n,
            v => {
              st.n = +v;
              refresh();
            },
          ),
        ),
        sec('Foglio', paperSeg(['a4', 'a3', 'letter'])),
        sec(
          'Ordine',
          seg(
            [
              ['rows', 'Per righe'],
              ['cols', 'Per colonne'],
            ],
            st.order,
            v => {
              st.order = v;
              refresh();
            },
          ),
        ),
        sec(
          '',
          checkbox('Bordo intorno a ogni pagina', st.border, v => {
            st.border = v;
            refresh();
          }),
        ),
        h('div', { class: 'row' }, numIn('margin', 0, 30)),
      );
    } else if (st.mode === 'booklet') {
      o.push(
        sec(
          'Foglio di stampa',
          seg(
            [
              ['a4', 'A4 → libretto A5'],
              ['a3', 'A3 → libretto A4'],
            ],
            st.paper,
            v => {
              st.paper = v;
              refresh();
            },
          ),
        ),
        sec(
          'Rilegatura',
          seg(
            [
              [0, 'Libretto unico'],
              [5, 'Fascicoli da 5'],
              [10, 'Fascicoli da 10'],
            ],
            st.sig,
            v => {
              st.sig = +v;
              refresh();
            },
          ),
          h(
            'div',
            { class: 'muted small', style: { marginTop: '6px' } },
            'Con molte pagine un libretto unico non si piega bene: meglio fascicoli da 5 o 10 fogli (20 o 40 pagine), da pinzare e unire uno dopo l’altro.',
          ),
        ),
        sec(
          '',
          checkbox('Pagine accostate alla piega', st.toFold, v => {
            st.toFold = v;
            refresh();
          }),
        ),
        h('div', { class: 'row' }, numIn('margin', 0, 30), numIn('gutter', 0, 30)),
        h('div', { class: 'hint' }, 'Stampa fronte/retro capovolgendo sul ', h('b', {}, 'lato corto'), ', piega a metà e pinza al centro.'),
      );
    } else if (st.mode === 'margins') {
      o.push(
        sec(
          'Cosa fare',
          seg(
            [
              ['add', 'Aggiungi per rilegare'],
              ['crop', 'Togli i margini bianchi'],
            ],
            st.mType,
            v => {
              st.mType = v;
              drawOpts();
              refresh();
            },
          ),
        ),
      );
      if (st.mType === 'add')
        o.push(
          h('div', { class: 'row' }, numIn('bind', 0, 60), numIn('margin', 0, 40)),
          sec(
            '',
            checkbox(
              'Stampa fronte/retro',
              st.duplex,
              v => {
                st.duplex = v;
                refresh();
              },
              'Lo spazio va a sinistra sulle pagine dispari e a destra sulle pari.',
            ),
          ),
          h(
            'div',
            { class: 'muted small' },
            'Il formato delle pagine non cambia: il contenuto si riduce quanto basta per lasciare lo spazio, senza tagliare nulla.',
          ),
        );
      else
        o.push(
          sec(
            'Taglio',
            seg(
              [
                [true, 'Uguale per tutte'],
                [false, 'Pagina per pagina'],
              ],
              st.cropSame,
              v => {
                st.cropSame = v;
                refresh();
              },
            ),
            h(
              'div',
              { class: 'muted small', style: { marginTop: '6px' } },
              st.cropSame ? 'Stesso taglio su tutte le pagine dello stesso formato: restano tutte uguali.' : 'Ogni pagina tagliata attorno al suo contenuto.',
            ),
          ),
          h('div', { class: 'row' }, numIn('pad', 0, 30)),
        );
    } else if (st.mode === 'poster') {
      o.push(
        sec(
          'Fogli della stampante',
          seg(
            [
              ['a4', 'A4'],
              ['a3', 'A3'],
            ],
            st.paper === 'a3' ? 'a3' : 'a4',
            v => {
              st.paper = v;
              refresh();
            },
          ),
        ),
        sec(
          'Scala',
          seg(
            [
              ['100', 'Reale (100%)'],
              ['custom', 'Altra scala'],
              ['fit1', 'Ridotta su un foglio'],
            ],
            st.pscale,
            v => {
              st.pscale = v;
              drawOpts();
              refresh();
            },
          ),
          st.pscale === 'custom' ? h('div', { class: 'row' }, numIn('pct', 5, 400, 1, '%')) : null,
          h(
            'div',
            { class: 'muted small', style: { marginTop: '6px' } },
            st.pscale === '100'
              ? 'Le misure sulla carta sono quelle della tavola: un righello sul foglio stampato dà la scala del disegno. Stampa «a grandezza reale» (100%, senza «adatta alla pagina»).'
              : st.pscale === 'fit1'
                ? 'Tutta la tavola su un solo foglio, ridotta: comoda da leggere, ma non più in scala.'
                : 'Per esempio 50%: una tavola A0 diventa un A2, su meno fogli.',
          ),
        ),
        st.pscale !== 'fit1' ? h('div', { class: 'row' }, numIn('overlap', 0, 30), numIn('margin', 0, 20)) : null,
        st.pscale !== 'fit1'
          ? sec(
              '',
              checkbox(
                'Crocini, linee di unione e nome di ogni foglio',
                st.marks,
                v => {
                  st.marks = v;
                  refresh();
                },
                'Ogni foglio ha il suo nome (A1, A2, B1…): righe con le lettere, colonne con i numeri.',
              ),
            )
          : null,
      );
    } else if (st.mode === 'split') {
      const cutIn = h('input', {
          type: 'range',
          min: 35,
          max: 65,
          value: Math.round(st.cut * 100),
          oninput: () => {
            st.cut = cutIn.value / 100;
            cv.textContent = cutIn.value + '%';
            refresh();
          },
        }),
        cv = h('b', {}, Math.round(st.cut * 100) + '%');
      o.push(
        sec(
          'Pagine da dividere',
          seg(
            [
              [false, `Solo le doppie (${doubles})`],
              [true, 'Tutte'],
            ],
            st.splitAll,
            v => {
              st.splitAll = v;
              drawOpts();
              refresh();
            },
          ),
        ),
        st.splitAll
          ? sec(
              'Taglio',
              seg(
                [
                  ['v', 'Sinistra | destra'],
                  ['h', 'Sopra / sotto'],
                ],
                st.splitDir,
                v => {
                  st.splitDir = v;
                  refresh();
                },
              ),
            )
          : null,
        sec('Posizione del taglio', h('div', { class: 'row' }, cutIn, cv)),
        st.splitDir === 'v' || !st.splitAll
          ? sec(
              '',
              checkbox('Da destra a sinistra (prima la metà destra)', st.rtl, v => {
                st.rtl = v;
                refresh();
              }),
            )
          : null,
      );
    }
    opts.replaceChildren(...o);
  }

  /* ---------- anteprima: i fogli come verranno, con le miniature delle pagine ---------- */
  const thumbs = new Map();
  const thumbOf = p => {
    if (!thumbs.has(p))
      thumbs.set(
        p,
        (async () => {
          const s = sizes[p];
          const r = await renderPageCanvas(doc.pdfjs, p + 1, Math.min(150, (260 / Math.max(s.w, s.h)) * 72));
          return r.canvas;
        })(),
      );
    return thumbs.get(p);
  };
  const grid = h('div', { class: 'imp-grid' });
  const LIMIT = 24;
  let drawGen = 0,
    current = [];
  async function drawSheets(sheets) {
    const gen = ++drawGen;
    grid.replaceChildren();
    const cards = sheets.slice(0, LIMIT).map((sh, i) => {
      const k = 190 / Math.max(sh.W, sh.H),
        dpr = Math.min(2, devicePixelRatio || 1);
      const c = h('canvas', {
        width: Math.round(sh.W * k * dpr),
        height: Math.round(sh.H * k * dpr),
        style: { width: Math.round(sh.W * k) + 'px', height: Math.round(sh.H * k) + 'px' },
      });
      const fmtName = (() => {
        for (const [, [a, b, n]] of Object.entries(PAPER))
          if ((Math.abs(sh.W - a) < 3 && Math.abs(sh.H - b) < 3) || (Math.abs(sh.W - b) < 3 && Math.abs(sh.H - a) < 3))
            return n + (sh.W > sh.H ? ' orizzontale' : '');
        return `${Math.round(sh.W / MMPT)}×${Math.round(sh.H / MMPT)} mm`;
      })();
      const label = sh.label || (sh.items.length > 1 ? `Foglio ${i + 1}` : `Pagina ${i + 1}`);
      const sub = sh.same
        ? 'invariata'
        : sh.fold
          ? (sh.items.length ? `pagine ${sh.items.map(x => x.p + 1).join(', ')}` : '') +
            (sh.blanks ? (sh.items.length ? ' + ' : '') + (sh.blanks > 1 ? `${sh.blanks} bianche` : 'bianca') : '')
          : sh.items.length > 1
            ? `pagine ${sh.items.map(x => x.p + 1).join(', ')}`
            : sh.half
              ? `pagina ${sh.items[0].p + 1}, ${sh.half === 1 ? 'prima' : 'seconda'} metà`
              : sh.items.length
                ? `da pagina ${sh.items[0].p + 1}`
                : 'bianca';
      grid.append(
        h(
          'figure',
          { class: 'imp-sheet' + (sh.same ? ' same' : '') },
          h('div', { class: 'imp-paper' }, c),
          h('figcaption', {}, h('b', {}, label), h('span', {}, `${fmtName} · ${sub}`)),
        ),
      );
      return [c, sh, k * dpr];
    });
    if (sheets.length > LIMIT) grid.append(h('div', { class: 'imp-more muted' }, `… e ${plural(sheets.length - LIMIT, 'altro foglio', 'altri fogli')}`));
    for (const [c, sh, k] of cards) {
      const cx = c.getContext('2d');
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, c.width, c.height);
      if (sh.fold) {
        cx.strokeStyle = '#c9ccd3';
        cx.setLineDash([4, 4]);
        cx.beginPath();
        cx.moveTo(c.width / 2, 0);
        cx.lineTo(c.width / 2, c.height);
        cx.stroke();
        cx.setLineDash([]);
      }
      for (const it of sh.items) {
        const t = await thumbOf(it.p);
        if (gen !== drawGen) return;
        const s = sizes[it.p],
          q = t.width / s.w;
        cx.save();
        cx.beginPath();
        cx.rect(it.dst.x * k, it.dst.y * k, it.dst.w * k, it.dst.h * k);
        cx.clip();
        cx.drawImage(t, it.src.x * q, it.src.y * q, it.src.w * q, it.src.h * q, it.dst.x * k, it.dst.y * k, it.dst.w * k, it.dst.h * k);
        cx.restore();
        if (sh.border) {
          cx.strokeStyle = '#999';
          cx.lineWidth = 1;
          cx.strokeRect(it.dst.x * k, it.dst.y * k, it.dst.w * k, it.dst.h * k);
        } else if (sh.items.length > 1 || !sh.same) {
          cx.strokeStyle = 'rgba(0,0,0,.08)';
          cx.lineWidth = 1;
          cx.strokeRect(it.dst.x * k + 0.5, it.dst.y * k + 0.5, it.dst.w * k - 1, it.dst.h * k - 1);
        }
      }
    }
  }
  async function ensureCrops() {
    if (crops || cropsBusy) return;
    cropsBusy = true;
    summary.textContent = 'Ricerca dei margini bianchi…';
    const res = new Array(N);
    let done = 0;
    await inParallel(
      Array.from({ length: N }, (_, i) => i),
      parallelSlots(N),
      async i => {
        res[i] = await Impose.contentBox(doc.pdfjs, i + 1).catch(() => null);
        if (++done % 5 === 0) summary.textContent = `Ricerca dei margini bianchi… ${done} di ${N}`;
      },
    );
    crops = res;
    cropsBusy = false;
    refresh();
  }
  /* ---------- le pagine da impaginare: si scelgono, si tolgono e si riordinano qui (come in Organizza) ---------- */
  let seq = Array.from({ length: N }, (_, i) => i);
  const selP = new Set(),
    cardOf = new Map();
  const isIdentity = () => seq.length === N && seq.every((p, i) => p === i);
  const pgrid = h('div', { class: 'cards imp-pages' });
  const pinfo = h('span', { class: 'muted small imp-pinfo' });
  const delBtn = h('button', { class: 'btn sm', onclick: () => delSel() }, ic('trash', 15), 'Togli le selezionate');
  const allBtn = h(
    'button',
    {
      class: 'btn sm ghost',
      onclick: () => {
        if (selP.size === seq.length) selP.clear();
        else seq.forEach(p => selP.add(p));
        drawPages();
      },
    },
    'Seleziona tutte',
  );
  const resetBtn = h(
    'button',
    {
      class: 'btn sm ghost',
      onclick: () => {
        seq = Array.from({ length: N }, (_, i) => i);
        selP.clear();
        drawPages();
        refresh();
        say('Pagine ripristinate');
      },
    },
    ic('reset', 15),
    'Ripristina',
  );
  const pagesBox = h(
    'details',
    { class: 'imp-pbox', open: (N > 1 && N <= 40) || null },
    h('summary', {}, h('b', {}, 'Pagine da impaginare'), pinfo),
    h(
      'div',
      { class: 'imp-pbar' },
      h(
        'span',
        { class: 'muted small' },
        IS_TOUCH ? 'Tocca per selezionare, tieni premuto per spostare' : 'Clic per selezionare, trascina per cambiare l’ordine',
      ),
      h('span', { class: 'grow' }),
      allBtn,
      delBtn,
      resetBtn,
    ),
    pgrid,
    TOOLS.ordina
      ? h(
          'div',
          { class: 'muted small imp-more' },
          'Ti servono pagine bianche, duplicati o estrazioni? ',
          h(
            'button',
            {
              class: 'linkish',
              onclick: async () => {
                const f = await withBusy(
                  'Preparazione delle pagine…',
                  async () => new File([await pdfWithPages(doc.bytes, seq)], doc.base + '.pdf', { type: 'application/pdf' }),
                );
                if (f) handoff('ordina', f);
              },
            },
            'Apri queste pagine in Organizza',
          ),
        )
      : null,
  );
  function card(p) {
    if (cardOf.has(p)) return cardOf.get(p);
    const c = pageCard(doc, p + 1, { sortKey: 'p' + p, label: `Pagina ${p + 1}` });
    c.el.classList.add('selectable');
    c.el.addEventListener('click', e => {
      if (e.target.closest('button')) return;
      selP.has(p) ? selP.delete(p) : selP.add(p);
      drawPages();
    });
    c.el.append(
      h(
        'div',
        { class: 'card-acts' },
        iconBtn('left', 'Sposta indietro', () => move(p, -1)),
        iconBtn('trash', 'Togli questa pagina', () => {
          if (seq.length < 2) return toast('Resta almeno una pagina', 'error');
          seq = seq.filter(x => x !== p);
          selP.delete(p);
          drawPages();
          refresh();
          say(`Pagina ${p + 1} tolta`);
        }),
        iconBtn('right', 'Sposta avanti', () => move(p, 1)),
      ),
    );
    cardOf.set(p, c.el);
    return c.el;
  }
  function move(p, d) {
    const i = seq.indexOf(p),
      j = i + d;
    if (i < 0 || j < 0 || j >= seq.length) return;
    seq.splice(i, 1);
    seq.splice(j, 0, p);
    drawPages();
    refresh();
    keepMoveFocus(
      card(p),
      d < 0 ? 'Sposta indietro' : 'Sposta avanti',
      d < 0 ? 'Sposta avanti' : 'Sposta indietro',
      `Pagina ${p + 1}: posizione ${j + 1} di ${seq.length}`,
    );
  }
  function delSel() {
    if (!selP.size) return;
    if (selP.size >= seq.length) return toast('Resta almeno una pagina: deselezionane qualcuna', 'error');
    const n = selP.size;
    seq = seq.filter(p => !selP.has(p));
    selP.clear();
    drawPages();
    refresh();
    say(plural(n, 'pagina tolta', 'pagine tolte'));
  }
  function drawPages() {
    pgrid.replaceChildren(...seq.map(card));
    seq.forEach((p, i) => {
      const el = card(p);
      el.classList.toggle('sel', selP.has(p));
      const [l, , r] = el.querySelectorAll('.card-acts .icon-btn');
      if (l) l.disabled = i === 0;
      if (r) r.disabled = i === seq.length - 1;
    });
    const gone = N - seq.length;
    pinfo.textContent = ` · ${plural(seq.length, 'pagina', 'pagine')}${gone ? `, ${plural(gone, 'tolta', 'tolte')}` : ''}${!gone && !isIdentity() ? ', in un ordine nuovo' : ''}${selP.size ? ` · ${selP.size} selezionate` : ''}`;
    delBtn.disabled = !selP.size;
    resetBtn.disabled = isIdentity();
    allBtn.textContent = selP.size === seq.length ? 'Deseleziona' : 'Seleziona tutte';
  }
  makeSortable(pgrid, keys => {
    seq = keys.map(k => +k.slice(1));
    drawPages();
    refresh();
  });
  drawPages();

  function refresh() {
    if (st.mode === 'margins' && st.mType === 'crop' && !crops) {
      ensureCrops();
      grid.replaceChildren(h('div', { class: 'muted', style: { padding: '24px' } }, 'Ricerca dei margini bianchi…'));
      return;
    }
    // si impagina la sequenza scelta: indici della sequenza → pagine originali
    let sheets;
    try {
      sheets = Impose.plan(
        seq.map(i => sizes[i]),
        st,
        crops ? seq.map(i => crops[i]) : null,
      );
      sheets.forEach(sh =>
        sh.items.forEach(it => {
          it.p = seq[it.p];
        }),
      );
    } catch (e) {
      console.error(e);
      summary.textContent = e.message;
      return;
    }
    current = sheets;
    const changed = sheets.filter(s => !s.same).length;
    const blanks = sheets.reduce((t, s) => t + (s.blanks || 0), 0);
    const NS = seq.length;
    summary.textContent =
      st.mode === 'nup'
        ? `${plural(NS, 'pagina', 'pagine')} su ${plural(sheets.length, 'foglio', 'fogli')}.`
        : st.mode === 'booklet'
          ? `${plural(sheets.length / 2, 'foglio', 'fogli')} da stampare fronte/retro${blanks ? `, con ${plural(blanks, 'pagina bianca aggiunta', 'pagine bianche aggiunte')} in fondo` : ''}.`
          : st.mode === 'split'
            ? sheets.length === NS
              ? 'Nessuna pagina da dividere: scegli «Tutte» per dividerle comunque.'
              : `${plural(NS, 'pagina', 'pagine')} diventano ${sheets.length}.`
            : st.mode === 'poster'
              ? st.pscale === 'fit1'
                ? `${plural(NS, 'pagina', 'pagine')} ridott${NS === 1 ? 'a' : 'e'} su ${plural(sheets.length, 'foglio', 'fogli')} ${st.paper === 'a3' ? 'A3' : 'A4'}.`
                : (() => {
                    const P = sheets[0]?.poster;
                    return `${plural(sheets.length, 'foglio', 'fogli')} ${st.paper === 'a3' ? 'A3' : 'A4'} da stampare${P && NS === 1 ? ` (${P.cols} × ${P.rows})` : ''}, in scala ${st.pscale === '100' ? 'reale' : st.pct + '%'}: unisci i fogli sovrapponendoli fino alle linee tratteggiate.`;
                  })()
              : !changed
                ? isIdentity()
                  ? 'Le pagine sono già a posto: non cambia nulla.'
                  : 'Il formato resta lo stesso; cambiano le pagine scelte e il loro ordine.'
                : `${plural(changed, 'pagina cambia', 'pagine cambiano')} su ${NS}.`;
    drawSheets(sheets);
  }
  drawModes();
  drawOpts();
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar' },
        h('div', { class: 'tb-title' }, `${doc.name} · ${plural(N, 'pagina', 'pagine')}`),
        h('div', { class: 'muted small' }, 'Anteprima del risultato'),
      ),
      pagesBox,
      grid,
    ),
    [sec('Cosa vuoi fare', modesEl), opts, summary],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('layout', 18), 'Impagina')],
  );
  Flow.trackTool(() => JSON.stringify(isIdentity() ? st : { ...st, seq }), {
    restore: s => {
      const { seq: ordine, ...scelte } = JSON.parse(s);
      Object.assign(st, scelte);
      // le pagine tolte o spostate qui
      if (ordine?.length) seq = ordine.filter(p => p < N);
      drawPages();
      drawModes();
      drawOpts();
      refresh();
    },
  });
  refresh();

  async function run() {
    const sheets = current;
    if (!sheets.length) return toast('Niente da impaginare', 'error');
    if (sheets.every(s => s.same) && isIdentity()) return toast('Le pagine sono già a posto: non c’è nulla da cambiare.');
    await withBusy(
      'Impaginazione…',
      async () => {
        // pagine tolte o riordinate: prima un PDF con le pagine scelte, nell'ordine scelto (segnalibri e moduli restano)
        let src = doc.bytes,
          plan = sheets;
        if (!isIdentity()) {
          src = await pdfWithPages(doc.bytes, seq);
          const at = new Map(seq.map((p, i) => [p, i]));
          plan = sheets.map(sh => ({ ...sh, items: sh.items.map(it => ({ ...it, p: at.get(it.p) })) }));
        }
        const bytes = await Impose.build(src, plan, { onProgress: f => Busy.set(f, `${Math.round(f * 100)}%`) });
        const suffix = {
          uniform: st.paper === 'common' ? 'uniforme' : PAPER[st.paper][2].toLowerCase(),
          nup: `${st.n}-per-foglio`,
          booklet: 'libretto',
          margins: st.mType === 'add' ? 'margini' : 'rifilato',
          split: 'pagine-singole',
        }[st.mode];
        const note =
          st.mode === 'booklet'
            ? 'Stampa fronte/retro capovolgendo sul lato corto, in scala 100% (senza «adatta alla pagina»), poi piega a metà e pinza.'
            : st.mode === 'nup'
              ? 'Le note e i campi compilati sono stampati nelle pagine; i link non sono più cliccabili.'
              : undefined;
        showResult([{ name: `${doc.base}-${suffix}.pdf`, bytes }], { note });
      },
      { job: true },
    );
  }
}
