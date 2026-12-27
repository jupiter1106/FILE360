import { PDFDocument, PDFLib, inlineText } from '../librerie.js';
import { CATS, N, R, checkFilters, dictOf, isStream, look, nm, num, walk } from '../pdfa-conversione.js';
import { PT } from '../testo-pdf.js';
/* Conversione PDF/A: analisi della pagina, correzioni sulle pagine copiate, caratteri standard incorporati, TrueType simbolici */
/* ---------- page analysis ---------- */
function analyzePage(src, page, part) {
  const ctx = src.context,
    reasons = new Set();
  const st = { seen: new Set(), fontsSeen: new Set(), fixes: [], images: [], usedFonts: [], depth: 0, res: null, part };
  try {
    const bytes = PT.pageContent(page);
    const res = page.node.Resources();
    walk(ctx, bytes, res, reasons, part, st, 0);
    const annots = look(ctx, page.node.get(N('Annots')));
    if (annots instanceof PDFLib.PDFArray)
      for (const a of annots.asArray()) {
        const ad = look(ctx, a);
        if (!(ad instanceof PDFLib.PDFDict)) continue;
        const sub = nm(ad.get(N('Subtype')));
        if (sub !== 'Link' && sub !== 'Popup') {
          reasons.add(R.annot);
          break;
        }
      }
    const c = page.node.get(N('Contents'));
    const cc = look(ctx, c);
    const list = cc instanceof PDFLib.PDFArray ? cc.asArray().map(x => look(ctx, x)) : [cc];
    for (const s of list) if (isStream(s)) checkFilters(ctx, s, reasons, part);
  } catch (e) {
    console.warn('analisi pagina', e);
    reasons.add(R.broken);
  }
  return { reasons: [...reasons], st };
}

export async function analyze(srcBytes, part) {
  let src;
  try {
    src = await PDFDocument.load(srcBytes, { ignoreEncryption: true, updateMetadata: false });
  } catch (e) {
    return { src: null, pages: null, encrypted: true };
  }
  const encrypted = src.isEncrypted;
  const pages = src.getPages().map(p => (encrypted ? { reasons: [R.enc], st: null } : analyzePage(src, p, part)));
  return { src, pages, encrypted };
}

/* ---------- fixes on copied pages ---------- */
export function buildCIDSet(ctx, fix) {
  const tt = PT.parseTT(PT.streamBytes(fix.prog));
  if (!tt) return false;
  const c2g = look(ctx, fix.desc.get(N('CIDToGIDMap')));
  const mb = isStream(c2g) ? PT.streamBytes(c2g) : null;
  let maxCid = mb ? mb.length / 2 - 1 : tt.numGlyphs - 1;
  const bits = new Uint8Array(Math.floor(maxCid / 8) + 1);
  for (let cid = 0; cid <= maxCid; cid++) {
    const g = mb ? (mb[cid * 2] << 8) | mb[cid * 2 + 1] : cid;
    if (g < tt.numGlyphs && (cid === 0 || g > 0)) bits[cid >> 3] |= 0x80 >> (cid & 7);
  }
  fix.fd.set(N('CIDSet'), ctx.register(ctx.flateStream(bits)));
  return true;
}

/* clean the source page BEFORE copying, so that nothing non-conforming is dragged into the new file */
// segnalibri: solo azioni ammesse da PDF/A (andare a una pagina, a un indirizzo, pagina seguente/precedente)
export function cleanOutline(ctx, root) {
  const seen = new Set();
  let item = root instanceof PDFLib.PDFDict ? look(ctx, root.get(N('First'))) : null;
  const visit = it => {
    while (it instanceof PDFLib.PDFDict && !seen.has(it)) {
      seen.add(it);
      const act = dictOf(look(ctx, it.get(N('A'))));
      if (act && !['GoTo', 'URI', 'Named', 'GoToR'].includes(nm(act.get(N('S'))))) it.delete(N('A'));
      const kid = look(ctx, it.get(N('First')));
      if (kid) visit(kid);
      it = look(ctx, it.get(N('Next')));
    }
  };
  visit(item);
}

export function sanitizeSourcePage(src, page, part, pageIndexOfRef, used, keepStruct = false) {
  const ctx = src.context,
    node = page.node;
  for (const k of ['AA', 'Thumb', 'Metadata', 'PieceInfo', 'B', 'PresSteps', 'SeparationInfo', 'Tabs', 'Dur', 'Trans', 'ID', 'PZ'].concat(
    keepStruct ? [] : ['StructParents'],
    part === 1 ? ['Group'] : [],
  ))
    node.delete(N(k));
  const annots = look(ctx, node.get(N('Annots')));
  if (annots instanceof PDFLib.PDFArray) {
    const keep = [];
    for (const a of annots.asArray()) {
      const ad = look(ctx, a);
      if (!(ad instanceof PDFLib.PDFDict) || nm(ad.get(N('Subtype'))) !== 'Link') continue;
      const link = ctx.obj({ Type: 'Annot', Subtype: 'Link', F: 4, Border: [0, 0, 0] });
      const rect = look(ctx, ad.get(N('Rect')));
      if (!(rect instanceof PDFLib.PDFArray)) continue;
      link.set(N('Rect'), ctx.obj(rect.asArray().map(x => num(look(ctx, x)) || 0)));
      const toLocal = d => {
        d = look(ctx, d);
        if (d instanceof PDFLib.PDFArray && d.size() && d.get(0) instanceof PDFLib.PDFRef && pageIndexOfRef.has(d.get(0).toString()))
          return ctx.obj([
            PDFLib.PDFNumber.of(pageIndexOfRef.get(d.get(0).toString())),
            ...d
              .asArray()
              .slice(1)
              .map(x => look(ctx, x)),
          ]);
        return null;
      };
      const act = dictOf(look(ctx, ad.get(N('A'))));
      const dest = ad.get(N('Dest'));
      if (act) {
        const sname = nm(act.get(N('S')));
        if (sname === 'URI') {
          const u = look(ctx, act.get(N('URI')));
          if (u) link.set(N('A'), ctx.obj({ S: 'URI', URI: u }));
        } else if (sname === 'GoTo') {
          const d = toLocal(act.get(N('D')));
          if (d) link.set(N('A'), ctx.obj({ S: 'GoTo', D: d, __local: true }));
        } else if (sname === 'Named') {
          const nn = nm(act.get(N('N')));
          if (['NextPage', 'PrevPage', 'FirstPage', 'LastPage'].includes(nn)) link.set(N('A'), ctx.obj({ S: 'Named', N: nn }));
        }
      } else if (dest) {
        const d = toLocal(dest);
        if (d) link.set(N('Dest'), d);
      }
      if (!link.has(N('A')) && !link.has(N('Dest'))) continue;
      keep.push(ctx.register(link));
    }
    if (keep.length) node.set(N('Annots'), ctx.obj(keep));
    else node.delete(N('Annots'));
  }
  if (used) {
    const res = node.Resources();
    if (res) {
      const nr = ctx.obj({});
      for (const [k, v] of res.entries()) {
        const key = k.decodeText();
        if (CATS.includes(key)) {
          const d = dictOf(look(ctx, v));
          if (!d) continue;
          const f = ctx.obj({});
          for (const [kk, vv] of d.entries()) if (used[key].has(kk.decodeText())) f.set(kk, vv);
          if (f.keys().length) nr.set(k, f);
        } else if (key !== 'ProcSet') nr.set(k, v);
      }
      nr.set(N('ProcSet'), ctx.obj([N('PDF'), N('Text'), N('ImageB'), N('ImageC'), N('ImageI')]));
      node.set(N('Resources'), nr);
    }
  }
  const fixXObjects = (res, depth) => {
    res = dictOf(look(ctx, res));
    if (!res || depth > 12) return;
    const xd = dictOf(look(ctx, res.get(N('XObject'))));
    if (xd)
      for (const [, v] of xd.entries()) {
        const xo = look(ctx, v);
        if (!isStream(xo)) continue;
        const d = xo.dict;
        if (d.__fixed) continue;
        d.__fixed = true;
        d.delete(N('Metadata'));
        d.delete(N('PieceInfo'));
        d.delete(N('StructParent'));
        d.delete(N('StructParents'));
        const sub = nm(d.get(N('Subtype')));
        if (sub === 'Image') {
          if (d.has(N('Interpolate'))) d.set(N('Interpolate'), ctx.obj(false));
        } else if (sub === 'Form') {
          if (part === 1) d.delete(N('Group'));
          fixXObjects(d.get(N('Resources')), depth + 1);
        }
      }
  };
  fixXObjects(node.Resources(), 0);
}

export function relinkDestinations(out) {
  const ctx = out.context,
    pages = out.getPages();
  for (const p of pages) {
    const annots = look(ctx, p.node.get(N('Annots')));
    if (!(annots instanceof PDFLib.PDFArray)) continue;
    for (const a of annots.asArray()) {
      const ad = look(ctx, a);
      if (!(ad instanceof PDFLib.PDFDict)) continue;
      const fix = d => {
        if (d instanceof PDFLib.PDFArray && d.get(0) instanceof PDFLib.PDFNumber) {
          const idx = d.get(0).asNumber();
          if (pages[idx]) d.set(0, pages[idx].ref);
          else return false;
        }
        return true;
      };
      const act = dictOf(look(ctx, ad.get(N('A'))));
      if (act && nm(act.get(N('S'))) === 'GoTo') {
        act.delete(N('__local'));
        if (!fix(look(ctx, act.get(N('D'))))) ad.delete(N('A'));
      }
      const dest = look(ctx, ad.get(N('Dest')));
      if (dest && !fix(dest)) ad.delete(N('Dest'));
    }
  }
}

/* ---------- caratteri standard non incorporati: si incorporano caratteri liberi con le stesse misure ----------
     Helvetica/Arial, Times e Courier non incorporati (comunissimi) impedivano il PDF/A e la pagina diventava un'immagine.
     Liberation Sans/Serif/Mono hanno la stessa larghezza di ogni lettera: il testo resta identico, vero e leggero
     (src/stdfonts.json, da tools/stdfonts.py). Solo con codifica WinAnsi (gli altri casi restano come prima). */
let STDF = null;

const stdFonts = () =>
  (STDF ||= inlineText('stdfonts')
    .then(t => (t ? JSON.parse(t) : null))
    .catch(() => null));

export async function embedStdFonts(bytes) {
  const F = await stdFonts();
  if (!F) return { bytes, n: 0 };
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    return { bytes, n: 0 };
  }
  const ctx = doc.context,
    made = new Map();
  let n = 0;
  // campi compilati e annotazioni stampabili: il loro aspetto diventa parte della pagina (PDF/A-1 non li ammette così
  // come sono, e prima la pagina intera diventava un'immagine); i commenti che non si stampano si tolgono
  for (const page of doc.getPages()) {
    const node = page.node,
      annots = look(ctx, node.get(N('Annots')));
    if (!(annots instanceof PDFLib.PDFArray)) continue;
    const keep = [];
    let changed = false,
      ops = '';
    for (const a of annots.asArray()) {
      const ad = look(ctx, a);
      if (!(ad instanceof PDFLib.PDFDict)) continue;
      const sub = nm(ad.get(N('Subtype')));
      if (sub === 'Link' || sub === 'Popup') {
        keep.push(a);
        continue;
      }
      changed = true;
      const F = num(look(ctx, ad.get(N('F')))) || 0;
      if (F & 2 || F & 32 || (!(F & 4) && sub !== 'Widget')) continue; // nascosta, o che non si stampa
      const ap = dictOf(look(ctx, ad.get(N('AP'))));
      let nRef = ap ? ap.get(N('N')) : null,
        nS = look(ctx, nRef);
      if (nS instanceof PDFLib.PDFDict && !isStream(nS)) {
        const as = ad.get(N('AS'));
        nRef = as ? nS.get(as) : null;
        nS = look(ctx, nRef);
      }
      if (!isStream(nS)) continue;
      const rect = look(ctx, ad.get(N('Rect')));
      if (!(rect instanceof PDFLib.PDFArray)) continue;
      const [ra, rb, rc, rd] = rect.asArray().map(x => num(look(ctx, x)) || 0),
        rx0 = Math.min(ra, rc),
        rx1 = Math.max(ra, rc),
        ry0 = Math.min(rb, rd),
        ry1 = Math.max(rb, rd);
      const bb = look(ctx, nS.dict.get(N('BBox'))),
        B = bb instanceof PDFLib.PDFArray ? bb.asArray().map(x => num(look(ctx, x)) || 0) : [0, 0, rx1 - rx0, ry1 - ry0];
      const mm = look(ctx, nS.dict.get(N('Matrix'))),
        M = mm instanceof PDFLib.PDFArray ? mm.asArray().map(x => num(look(ctx, x)) || 0) : [1, 0, 0, 1, 0, 0];
      const pts = [
        [B[0], B[1]],
        [B[2], B[1]],
        [B[0], B[3]],
        [B[2], B[3]],
      ].map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]);
      const x0 = Math.min(...pts.map(q => q[0])),
        x1 = Math.max(...pts.map(q => q[0])),
        y0 = Math.min(...pts.map(q => q[1])),
        y1 = Math.max(...pts.map(q => q[1]));
      if (x1 - x0 <= 0 || y1 - y0 <= 0) continue;
      const sx = (rx1 - rx0) / (x1 - x0),
        sy = (ry1 - ry0) / (y1 - y0),
        tx = rx0 - x0 * sx,
        ty = ry0 - y0 * sy;
      nS.dict.set(N('Type'), N('XObject'));
      nS.dict.set(N('Subtype'), N('Form'));
      if (!nS.dict.has(N('BBox'))) nS.dict.set(N('BBox'), ctx.obj(B));
      if (!(nRef instanceof PDFLib.PDFRef)) nRef = ctx.register(nS);
      node.normalize();
      const key = node.newXObject('Flat', nRef);
      ops += `q ${PT.fmt(sx)} 0 0 ${PT.fmt(sy)} ${PT.fmt(tx)} ${PT.fmt(ty)} cm /${key.decodeText()} Do Q\n`;
    }
    if (changed) {
      if (keep.length) node.set(N('Annots'), ctx.obj(keep));
      else node.delete(N('Annots'));
      n++;
    }
    if (ops) {
      node.normalize();
      node.wrapContentStreams(ctx.register(ctx.flateStream(PT.asciiBytes('q\n'))), ctx.register(ctx.flateStream(PT.asciiBytes('Q\n' + ops))));
    }
  }
  // i caratteri: oggetti a sé o scritti direttamente nelle risorse (pagine, disegni dei campi, moduli)
  const fontDicts = new Set();
  for (const [, o] of ctx.enumerateIndirectObjects()) {
    const d = o instanceof PDFLib.PDFDict ? o : isStream(o) ? o.dict : null;
    if (!d) continue;
    if (nm(d.get(N('Type'))) === 'Font') fontDicts.add(d);
    const res = dictOf(look(ctx, d.get(N('Resources')))) || (nm(d.get(N('Type'))) === 'Catalog' ? null : null),
      fd = res && dictOf(look(ctx, res.get(N('Font'))));
    if (fd)
      for (const [, v] of fd.entries()) {
        const f = look(ctx, v);
        if (f instanceof PDFLib.PDFDict) fontDicts.add(f);
      }
    const dr = dictOf(look(ctx, d.get(N('DR')))),
      drf = dr && dictOf(look(ctx, dr.get(N('Font'))));
    if (drf)
      for (const [, v] of drf.entries()) {
        const f = look(ctx, v);
        if (f instanceof PDFLib.PDFDict) fontDicts.add(f);
      }
  }
  for (const obj of fontDicts) {
    if (!(obj instanceof PDFLib.PDFDict)) continue;
    const sub = nm(obj.get(N('Subtype')));
    if (sub !== 'Type1' && sub !== 'TrueType') continue;
    const fd = look(ctx, obj.get(N('FontDescriptor')));
    if (fd instanceof PDFLib.PDFDict && (fd.has(N('FontFile')) || fd.has(N('FontFile2')) || fd.has(N('FontFile3')))) continue;
    const base = (nm(obj.get(N('BaseFont'))) || '').replace(/^[A-Z]{6}\+/, '');
    const fam = /^Courier/i.test(base)
      ? 'mono'
      : /^Times/i.test(base)
        ? 'serif'
        : /^(Helvetica|Arial)(?!.*(Narrow|Black|Rounded|Unicode))/i.test(base)
          ? 'sans'
          : null;
    if (!fam) continue;
    const enc = look(ctx, obj.get(N('Encoding'))),
      encName = enc instanceof PDFLib.PDFName ? enc.decodeText() : enc == null ? null : 'altra';
    const plain = encName === 'WinAnsiEncoding' || (encName == null && sub === 'TrueType');
    // codifica propria (tipica dei campi dei moduli: /Helv con «Differences»), MacRoman o quella standard dei Type1:
    // carattere «simbolico» con la tabella dei codici di questo font e la tabella Unicode (il testo resta ricercabile)
    const names = plain ? null : codeNames(enc, sub);
    if (!plain && !names) continue;
    const fw = fd instanceof PDFLib.PDFDict ? num(look(ctx, fd.get(N('FontWeight')))) || 0 : 0,
      ff = fd instanceof PDFLib.PDFDict ? num(look(ctx, fd.get(N('Flags')))) || 0 : 0;
    const b = /bold|black|heavy|semibold|demi/i.test(base) || fw >= 600 || !!(ff & 0x40000),
      it = /italic|oblique/i.test(base) || !!(ff & 64);
    const key = fam + (b ? 'b' : '') + (it ? 'i' : ''),
      m = F[key];
    if (!m) continue;
    if (names) {
      if (symbolicFont(ctx, obj, m, names)) n++;
      continue;
    }
    let file = made.get(key);
    if (!file) {
      const raw = Uint8Array.from(atob(m.ttf), c => c.charCodeAt(0));
      file = ctx.register(ctx.flateStream(raw, { Length1: raw.length }));
      made.set(key, file);
    }
    const desc = ctx.obj({
      Type: 'FontDescriptor',
      FontName: N(m.name),
      Flags: m.flags,
      FontBBox: m.bbox,
      ItalicAngle: m.italic,
      Ascent: m.ascent,
      Descent: m.descent,
      CapHeight: m.cap,
      StemV: m.stemv,
      FontFile2: file,
    });
    obj.set(N('Subtype'), N('TrueType'));
    obj.set(N('BaseFont'), N(m.name));
    obj.set(N('FontDescriptor'), ctx.register(desc));
    obj.set(N('Encoding'), N('WinAnsiEncoding'));
    obj.set(N('FirstChar'), PDFLib.PDFNumber.of(32));
    obj.set(N('LastChar'), PDFLib.PDFNumber.of(255));
    obj.set(N('Widths'), ctx.obj(m.widths));
    n++;
  }
  if (!n) return { bytes, n: 0 };
  return { bytes: await doc.save({ useObjectStreams: false, updateFieldAppearances: false }), n };
}

// codice → nome del glifo, dalla codifica di base (o quella standard dei Type1) più le «Differences»
function codeNames(enc, sub) {
  const ctxless = x => x;
  let base = 'StandardEncoding',
    diffs = null;
  if (enc instanceof PDFLib.PDFName) base = enc.decodeText();
  else if (enc instanceof PDFLib.PDFDict) {
    const b = enc.get(N('BaseEncoding'));
    if (b instanceof PDFLib.PDFName) base = b.decodeText();
    else if (sub === 'TrueType') base = 'WinAnsiEncoding';
    const d = enc.get(N('Differences'));
    diffs = d instanceof PDFLib.PDFArray ? d.asArray().map(ctxless) : null;
  }
  const table = PT.ENCODINGS[base];
  if (!table) return null;
  const uni = table.slice(),
    names = new Array(256).fill(null);
  if (diffs) {
    let c = 0;
    for (const d of diffs) {
      if (d instanceof PDFLib.PDFNumber) c = d.asNumber();
      else if (d instanceof PDFLib.PDFName && c < 256) {
        names[c] = d.decodeText();
        uni[c] = PT.glyphUni(names[c]) || '';
        c++;
      }
    }
  }
  return uni.map((u, c) => ((u && c >= 32 && u !== '\u007f') || names[c] ? u : ''));
}

/* carattere TrueType «simbolico»: tabella (3,0) costruita per i codici di questo font (0xF000 + codice → glifo), larghezze
     prese dal carattere incorporato, ToUnicode per la ricerca e la copia. Ammesso da PDF/A-1 e PDF/A-2. */
function symbolicFont(ctx, obj, m, uni) {
  const raw = Uint8Array.from(atob(m.ttf), c => c.charCodeAt(0)),
    tt = PT.parseTT(raw);
  if (!tt || !tt.cmaps['3,1']) return false;
  const gid = new Array(256).fill(0);
  for (let c = 0; c < 256; c++) {
    const u = uni[c];
    if (u) gid[c] = tt.cmaps['3,1'].get(u.codePointAt(0)) || 0;
  }
  const codes = gid.map((g, c) => (g ? c : -1)).filter(c => c >= 0);
  if (!codes.length) return false;
  const first = codes[0],
    last = codes[codes.length - 1];
  const ttf = withCmap30(raw, gid);
  if (!ttf) return false;
  const file = ctx.register(ctx.flateStream(ttf, { Length1: ttf.length }));
  const desc = ctx.obj({
    Type: 'FontDescriptor',
    FontName: N(m.name),
    Flags: (m.flags & ~32) | 4,
    FontBBox: m.bbox,
    ItalicAngle: m.italic,
    Ascent: m.ascent,
    Descent: m.descent,
    CapHeight: m.cap,
    StemV: m.stemv,
    FontFile2: file,
  });
  const widths = [];
  for (let c = first; c <= last; c++) widths.push(gid[c] ? Math.round(tt.adv(gid[c])) : 0);
  const hex4 = s =>
    [...s]
      .map(ch => {
        const cp = ch.codePointAt(0);
        if (cp > 0xffff) {
          const v = cp - 0x10000;
          return ((0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 1023)).toString(16)).toUpperCase();
        }
        return cp.toString(16).padStart(4, '0').toUpperCase();
      })
      .join('');
  const ent = codes.map(c => `<${c.toString(16).padStart(2, '0').toUpperCase()}> <${hex4(uni[c])}>`);
  let body = '';
  for (let i = 0; i < ent.length; i += 100) {
    const ch = ent.slice(i, i + 100);
    body += `${ch.length} beginbfchar\n${ch.join('\n')}\nendbfchar\n`;
  }
  const cmap =
    `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) ` +
    `/Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> ` +
    `<FF>\nendcodespacerange\n${body}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n`;
  obj.set(N('Subtype'), N('TrueType'));
  obj.set(N('BaseFont'), N(m.name));
  obj.set(N('FontDescriptor'), ctx.register(desc));
  obj.delete(N('Encoding'));
  obj.set(N('FirstChar'), PDFLib.PDFNumber.of(first));
  obj.set(N('LastChar'), PDFLib.PDFNumber.of(last));
  obj.set(N('Widths'), ctx.obj(widths));
  obj.set(N('ToUnicode'), ctx.register(ctx.flateStream(PT.asciiBytes(cmap))));
  return true;
}

// il programma TrueType con una sola tabella dei codici (3,0): formato 4, un segmento per codice
function withCmap30(src, gid) {
  try {
    const dv = new DataView(src.buffer, src.byteOffset, src.byteLength),
      nt = dv.getUint16(4),
      tabs = [];
    for (let k = 0; k < nt; k++) {
      const o = 12 + k * 16;
      tabs.push({ tag: String.fromCharCode(src[o], src[o + 1], src[o + 2], src[o + 3]), off: dv.getUint32(o + 8), len: dv.getUint32(o + 12) });
    }
    const segs = [];
    gid.forEach((g, c) => {
      if (g) segs.push([0xf000 + c, g]);
    });
    segs.push([0xffff, 0]);
    const sc = segs.length,
      sub = new DataView(new ArrayBuffer(16 + sc * 8));
    let sr = 1,
      es = 0;
    while (sr * 2 <= sc) {
      sr *= 2;
      es++;
    }
    sr *= 2;
    sub.setUint16(0, 4);
    sub.setUint16(2, 16 + sc * 8);
    sub.setUint16(4, 0);
    sub.setUint16(6, sc * 2);
    sub.setUint16(8, sr);
    sub.setUint16(10, es);
    sub.setUint16(12, sc * 2 - sr);
    segs.forEach(([code, g], i) => {
      sub.setUint16(14 + i * 2, code);
      sub.setUint16(16 + sc * 2 + i * 2, code);
      sub.setUint16(16 + sc * 4 + i * 2, code === 0xffff ? 1 : (g - code) & 0xffff);
      sub.setUint16(16 + sc * 6 + i * 2, 0);
    });
    const cm = new Uint8Array(12 + sub.byteLength),
      cdv = new DataView(cm.buffer);
    cdv.setUint16(0, 0);
    cdv.setUint16(2, 1);
    cdv.setUint16(4, 3);
    cdv.setUint16(6, 0);
    cdv.setUint32(8, 12);
    cm.set(new Uint8Array(sub.buffer), 12);
    const data = tabs.map(t => ({ tag: t.tag, b: t.tag === 'cmap' ? cm : src.subarray(t.off, t.off + t.len) }));
    if (!data.some(t => t.tag === 'cmap')) {
      data.push({ tag: 'cmap', b: cm });
      data.sort((a, b) => (a.tag < b.tag ? -1 : 1));
    }
    const n = data.length,
      hdr = 12 + n * 16;
    let size = hdr;
    for (const t of data) size += (t.b.length + 3) & ~3;
    const out = new Uint8Array(size),
      odv = new DataView(out.buffer);
    out.set(src.subarray(0, 4));
    odv.setUint16(4, n);
    let p2 = 1,
      e2 = 0;
    while (p2 * 2 <= n) {
      p2 *= 2;
      e2++;
    }
    odv.setUint16(6, p2 * 16);
    odv.setUint16(8, e2);
    odv.setUint16(10, n * 16 - p2 * 16);
    const sum = (b, o, l) => {
      let s = 0;
      for (let i = 0; i < l; i += 4) s = (s + ((b[o + i] << 24) | ((b[o + i + 1] || 0) << 16) | ((b[o + i + 2] || 0) << 8) | (b[o + i + 3] || 0))) >>> 0;
      return s;
    };
    let off = hdr,
      headOff = -1;
    data.forEach((t, k) => {
      out.set(t.b, off);
      if (t.tag === 'head') {
        headOff = off;
        odv.setUint32(off + 8, 0);
      }
      const r = 12 + k * 16;
      for (let i = 0; i < 4; i++) out[r + i] = t.tag.charCodeAt(i);
      odv.setUint32(r + 4, sum(out, off, (t.b.length + 3) & ~3));
      odv.setUint32(r + 8, off);
      odv.setUint32(r + 12, t.b.length);
      off += (t.b.length + 3) & ~3;
    });
    if (headOff >= 0) odv.setUint32(headOff + 8, (0xb1b0afba - sum(out, 0, out.length)) >>> 0);
    return PT.parseTT(out) ? out : null;
  } catch (e) {
    console.warn('cmap', e);
    return null;
  }
}
