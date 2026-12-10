import { canvasToBytes } from '../avvio.js';
import { PDFDocument, PDFLib, pdfjsLib } from '../librerie.js';
import { N, dictOf, isStream, look, nm, num } from '../pdfa-conversione.js';
import { PT } from '../testo-pdf.js';
/* Conversione PDF/A: livelli (contenuti opzionali) e immagini JPEG 2000 */
/* ---------- livelli per PDF/A-1 (che non li ammette): resta quello che si vede ----------
     Il contenuto dei livelli visibili resta (senza il segno di livello); quello dei livelli nascosti si toglie dal file
     (non diventa visibile e non resta nascosto dentro). Così la pagina non diventa un'immagine. */
export async function flattenOC(bytes) {
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    return { bytes, n: 0 };
  }
  const ctx = doc.context,
    ocp = look(ctx, doc.catalog.get(N('OCProperties')));
  if (!(ocp instanceof PDFLib.PDFDict)) return { bytes, n: 0 };
  const D = dictOf(look(ctx, ocp.get(N('D')))),
    refs = k => {
      const a = D && look(ctx, D.get(N(k)));
      return new Set(a instanceof PDFLib.PDFArray ? a.asArray().map(x => x.toString()) : []);
    };
  const base = D ? nm(D.get(N('BaseState'))) || 'ON' : 'ON',
    ON = refs('ON'),
    OFF = refs('OFF');
  const ocgOn = r => (base === 'OFF' ? ON.has(r.toString()) : !OFF.has(r.toString()));
  const visible = (v, depth = 0) => {
    if (!v || depth > 8) return true;
    const d = dictOf(look(ctx, v));
    if (!d) return true;
    if (nm(d.get(N('Type'))) === 'OCMD') {
      const og = look(ctx, d.get(N('OCGs'))),
        list = og instanceof PDFLib.PDFArray ? og.asArray() : og ? [d.get(N('OCGs'))] : [];
      if (!list.length) return true;
      const st = list.map(r => (r instanceof PDFLib.PDFRef ? ocgOn(r) : true)),
        P = nm(d.get(N('P'))) || 'AnyOn';
      return P === 'AllOn' ? st.every(Boolean) : P === 'AnyOff' ? st.some(x => !x) : P === 'AllOff' ? st.every(x => !x) : st.some(Boolean);
    }
    return v instanceof PDFLib.PDFRef ? ocgOn(v) : true;
  };
  const enc = new TextEncoder();
  let n = 0;
  const done = new Set();
  const xoVisible = xo => {
    const d = dictOf(look(ctx, xo));
    return !d || !d.has(N('OC')) || visible(d.get(N('OC')));
  };
  // un flusso: via i tratti dei livelli nascosti e i disegni nascosti, il segno di livello sostituito da un marcatore neutro
  const rewrite = (b, res) => {
    const ops = PT.parseContent(b),
      props = dictOf(look(ctx, res && dictOf(look(ctx, res))?.get(N('Properties')))),
      xos = dictOf(look(ctx, res && dictOf(look(ctx, res))?.get(N('XObject'))));
    const cuts = [];
    let depth = 0,
      hideFrom = -1,
      hideDepth = 0,
      qBal = 0,
      changed = false;
    for (const o of ops) {
      if (o.op === 'BDC' || o.op === 'BMC') {
        depth++;
        if (hideFrom < 0 && o.op === 'BDC' && o.args[0]?.v === 'OC') {
          const pn = o.args[1]?.t === 'n' ? o.args[1].v : null,
            pv = pn && props ? props.get(N(pn)) : null;
          if (pv && !visible(pv)) {
            hideFrom = o.start;
            hideDepth = depth;
            qBal = 0;
          } else cuts.push({ a: o.start, b: o.end, t: '/Span BMC' });
          changed = true;
        }
      } else if (o.op === 'EMC') {
        if (hideFrom >= 0 && depth === hideDepth) {
          if (qBal !== 0) return null;
          cuts.push({ a: hideFrom, b: o.end, t: '' });
          hideFrom = -1;
        }
        depth--;
      } else if (hideFrom >= 0) {
        if (o.op === 'q') qBal++;
        else if (o.op === 'Q') qBal--;
      } else if (o.op === 'Do' && xos) {
        const nmx = o.args[0]?.v,
          x = nmx && xos.get(N(nmx));
        if (x && !xoVisible(x)) {
          cuts.push({ a: o.start, b: o.end, t: '' });
          changed = true;
        }
      }
    }
    if (hideFrom >= 0) return null;
    if (!changed) return b;
    const parts = [];
    let at = 0;
    for (const c of cuts.sort((x, y) => x.a - y.a)) {
      parts.push(b.subarray(at, c.a), enc.encode(' ' + c.t + ' '));
      at = c.b;
    }
    parts.push(b.subarray(at));
    const out = new Uint8Array(parts.reduce((t, p2) => t + p2.length, 0));
    let k = 0;
    for (const p2 of parts) {
      out.set(p2, k);
      k += p2.length;
    }
    return out;
  };
  const forms = (res, depth) => {
    res = dictOf(look(ctx, res));
    if (!res || depth > 12) return true;
    const xd = dictOf(look(ctx, res.get(N('XObject'))));
    if (!xd) return true;
    for (const [, v] of xd.entries()) {
      const xo = look(ctx, v);
      if (!isStream(xo) || done.has(xo)) continue;
      done.add(xo);
      xo.dict.delete(N('OC'));
      if (nm(xo.dict.get(N('Subtype'))) !== 'Form') continue;
      const ob = PT.streamBytes(xo),
        nb = rewrite(ob, xo.dict.get(N('Resources')) || res);
      if (!nb) return false;
      if (nb !== ob && v instanceof PDFLib.PDFRef) {
        const d2 = xo.dict.clone(ctx);
        d2.delete(N('Filter'));
        d2.delete(N('DecodeParms'));
        d2.delete(N('Length'));
        const ns = ctx.flateStream(nb);
        for (const [k2, v2] of d2.entries()) ns.dict.set(k2, v2);
        ctx.assign(v, ns);
      }
      if (!forms(xo.dict.get(N('Resources')), depth + 1)) return false;
    }
    return true;
  };
  for (const page of doc.getPages()) {
    const node = page.node,
      res = node.Resources();
    const ob = PT.pageContent(page),
      nb = rewrite(ob, res);
    if (!nb) return { bytes, n: 0 }; // livelli intrecciati in modo strano: si lascia com'è (la pagina si rifà)
    if (nb !== ob) {
      node.set(N('Contents'), ctx.register(ctx.flateStream(nb)));
      n++;
    }
    if (!forms(res, 0)) return { bytes, n: 0 };
    const annots = look(ctx, node.get(N('Annots')));
    if (annots instanceof PDFLib.PDFArray) {
      const keep = annots.asArray().filter(a => {
        const d = dictOf(look(ctx, a));
        if (!d || !d.has(N('OC'))) return true;
        const v = visible(d.get(N('OC')));
        d.delete(N('OC'));
        return v;
      });
      node.set(N('Annots'), ctx.obj(keep));
    }
  }
  doc.catalog.delete(N('OCProperties'));
  n++;
  return { bytes: await doc.save({ useObjectStreams: false, updateFieldAppearances: false }), n };
}

/* ---------- immagini JPEG 2000 (non ammesse da PDF/A-1, a regole strette da PDF/A-2): pdf.js le decodifica, si
     ricodificano in JPEG alla stessa risoluzione. Solo l'immagine cambia formato: la pagina resta testo vero. */
export async function jpxToJpeg(bytes, pdfjs) {
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    return { bytes, n: 0 };
  }
  const ctx = doc.context,
    isJpx = s => {
      const f = look(ctx, s.dict.get(N('Filter')));
      return (f instanceof PDFLib.PDFArray ? f.asArray().map(x => nm(look(ctx, x))) : [nm(f)]).includes('JPXDecode');
    };
  const jpx = [];
  for (const [ref, o] of ctx.enumerateIndirectObjects())
    if (isStream(o) && nm(o.dict.get(N('Subtype'))) === 'Image' && isJpx(o))
      jpx.push({ ref, o, w: num(look(ctx, o.dict.get(N('Width')))), h: num(look(ctx, o.dict.get(N('Height')))) });
  if (!jpx.length || !pdfjs) return { bytes, n: 0 };
  const pages = doc.getPages(),
    todo = new Set(jpx.map(j => j.ref.toString()));
  let n = 0;
  const usesJpx = (res, depth = 0) => {
    res = dictOf(look(ctx, res));
    if (!res || depth > 8) return false;
    const xd = dictOf(look(ctx, res.get(N('XObject'))));
    if (!xd) return false;
    for (const [, v] of xd.entries()) {
      if (v instanceof PDFLib.PDFRef && todo.has(v.toString())) return true;
      const xo = look(ctx, v);
      if (isStream(xo) && usesJpx(xo.dict.get(N('Resources')), depth + 1)) return true;
    }
    return false;
  };
  for (let i = 0; i < pages.length && todo.size; i++) {
    if (!usesJpx(pages[i].node.Resources())) continue;
    let pg;
    try {
      pg = await pdfjs.getPage(i + 1);
    } catch {
      continue;
    }
    const ops = await pg.getOperatorList(),
      O = pdfjsLib.OPS;
    for (let k = 0; k < ops.fnArray.length; k++) {
      if (ops.fnArray[k] !== O.paintImageXObject) continue;
      const [id, w, h] = ops.argsArray[k],
        j = jpx.find(x => todo.has(x.ref.toString()) && x.w === w && x.h === h);
      if (!j) continue;
      let img = null;
      try {
        img = id.startsWith('g_') ? pg.commonObjs.get(id) : pg.objs.get(id);
      } catch {}
      if (!img) continue;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const cx = c.getContext('2d');
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, w, h);
      if (img.bitmap) cx.drawImage(img.bitmap, 0, 0);
      else if (img.data) {
        const id2 = cx.createImageData(w, h),
          d = id2.data,
          src = img.data;
        if (img.kind === 3) {
          for (let p2 = 0; p2 < w * h * 4; p2 += 4) {
            if (src[p2 + 3] < 255) {
              c.width = 0;
              img = null;
              break;
            }
            d[p2] = src[p2];
            d[p2 + 1] = src[p2 + 1];
            d[p2 + 2] = src[p2 + 2];
            d[p2 + 3] = 255;
          }
        } else if (img.kind === 2) {
          for (let p2 = 0, q = 0; q < w * h * 3; p2 += 4, q += 3) {
            d[p2] = src[q];
            d[p2 + 1] = src[q + 1];
            d[p2 + 2] = src[q + 2];
            d[p2 + 3] = 255;
          }
        } else {
          c.width = 0;
          continue;
        }
        if (!img) continue;
        cx.putImageData(id2, 0, 0);
      } else {
        c.width = 0;
        continue;
      }
      const jpg = await canvasToBytes(c, 'image/jpeg', 0.92);
      c.width = c.height = 0;
      const ns = ctx.stream(jpg, {
        Type: 'XObject',
        Subtype: 'Image',
        Width: w,
        Height: h,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
        Filter: 'DCTDecode',
      });
      const sm = j.o.dict.get(N('SMask'));
      if (sm) ns.dict.set(N('SMask'), sm);
      ctx.assign(j.ref, ns);
      todo.delete(j.ref.toString());
      n++;
    }
    pg.cleanup();
  }
  if (!n) return { bytes, n: 0 };
  return { bytes: await doc.save({ useObjectStreams: false, updateFieldAppearances: false }), n };
}
