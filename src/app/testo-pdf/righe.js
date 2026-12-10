import { PDFLib, fontkit, librerie } from '../librerie.js';
import { N, apply, asciiBytes, escName, fmt, hex2, inv, latin1, look, mat, mul, nfkc, rgOp, streamBytes } from '../testo-pdf.js';
import { encodeText, makeFont, parseContent, patchFont, stdFor, stdGlyph } from './contenuto.js';
/* Motore del testo PDF: interprete del testo della pagina, uso dei codici, scrittura, modifiche alle righe */
/* ---------- page content ---------- */
export function pageContent(page) {
  const ctx = page.doc.context;
  const c = page.node.get(N('Contents'));
  const parts = [];
  const add = r => {
    const s = look(ctx, r);
    if (s && s.dict) parts.push(streamBytes(s));
  };
  const cc = look(ctx, c);
  if (cc instanceof PDFLib.PDFArray) cc.asArray().forEach(add);
  else if (c) add(c);
  let len = 0;
  parts.forEach(p => (len += p.length + 1));
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
    out[o++] = 10;
  }
  return out;
}

export function pageFonts(page, usage, light) {
  const ctx = page.doc.context;
  const res = page.node.Resources();
  const fd = res ? look(ctx, res.get(N('Font'))) : null;
  const cache = new Map();
  const get = key => {
    if (cache.has(key)) return cache.get(key);
    let F = null;
    try {
      const ref = fd instanceof PDFLib.PDFDict ? fd.get(N(key)) : null;
      const dict = look(ctx, ref);
      if (dict instanceof PDFLib.PDFDict) F = makeFont(ctx, key, ref, dict, usage, light);
    } catch (e) {
      console.warn('font', key, e);
    }
    cache.set(key, F);
    return F;
  };
  const keys = fd instanceof PDFLib.PDFDict ? fd.keys().map(k => k.decodeText()) : [];
  return { get, keys, cache };
}

/* ---------- text interpreter ---------- */
export function interpret(page, bytes, ops, fonts) {
  let gs = { ctm: [1, 0, 0, 1, 0, 0], Tc: 0, Tw: 0, Th: 1, TL: 0, font: null, Tfs: 0, Trise: 0, Tr: 0, fill: '', fcs: '' };
  const stack = [];
  let Tm = [1, 0, 0, 1, 0, 0],
    Tlm = Tm;
  const shows = [];
  const raw = o => latin1(bytes, o.start, o.end);
  for (let idx = 0; idx < ops.length; idx++) {
    const o = ops[idx],
      a = o.args,
      v = a.map(x => (x && x.t === '#' ? x.v : NaN));
    switch (o.op) {
      case 'q':
        stack.push({ ...gs });
        break;
      case 'Q':
        if (stack.length) gs = stack.pop();
        break;
      case 'cm':
        if (a.length === 6 && v.every(isFinite)) gs.ctm = mul(v, gs.ctm);
        break;
      case 'BT':
        Tm = Tlm = [1, 0, 0, 1, 0, 0];
        break;
      case 'Tc':
        gs.Tc = v[0] || 0;
        break;
      case 'Tw':
        gs.Tw = v[0] || 0;
        break;
      case 'Tz':
        gs.Th = (isFinite(v[0]) ? v[0] : 100) / 100;
        break;
      case 'TL':
        gs.TL = v[0] || 0;
        break;
      case 'Ts':
        gs.Trise = v[0] || 0;
        break;
      case 'Tr':
        gs.Tr = v[0] || 0;
        break;
      case 'Tf':
        gs.font = a[0] && a[0].t === 'n' ? a[0].v : null;
        gs.Tfs = v[1] || 0;
        break;
      case 'Td':
        Tlm = mul([1, 0, 0, 1, v[0] || 0, v[1] || 0], Tlm);
        Tm = Tlm;
        break;
      case 'TD':
        gs.TL = -(v[1] || 0);
        Tlm = mul([1, 0, 0, 1, v[0] || 0, v[1] || 0], Tlm);
        Tm = Tlm;
        break;
      case 'Tm':
        if (a.length === 6 && v.every(isFinite)) {
          Tlm = v.slice();
          Tm = Tlm;
        }
        break;
      case 'T*':
        Tlm = mul([1, 0, 0, 1, 0, -gs.TL], Tlm);
        Tm = Tlm;
        break;
      case 'g':
      case 'rg':
      case 'k':
        gs.fill = raw(o);
        gs.fcs = '';
        break;
      case 'cs':
        gs.fcs = raw(o);
        gs.fill = raw(o);
        break;
      case 'sc':
      case 'scn':
        gs.fill = (gs.fcs ? gs.fcs + '\n' : '') + raw(o);
        break;
      case "'":
      case '"':
      case 'Tj':
      case 'TJ': {
        if (o.op === '"') {
          gs.Tw = v[0] || 0;
          gs.Tc = v[1] || 0;
        }
        if (o.op === "'" || o.op === '"') {
          Tlm = mul([1, 0, 0, 1, 0, -gs.TL], Tlm);
          Tm = Tlm;
        }
        const F = gs.font != null ? fonts.get(gs.font) : null;
        const list = o.op === 'TJ' ? (a[0] && a[0].items) || [] : [a[a.length - 1]];
        const show = { idx, op: o.op, F, gs: { ...gs }, els: [] };
        const two = !!(F && F.twoByte);
        for (const el of list) {
          if (el && el.t === '#') {
            Tm = mul([1, 0, 0, 1, (-el.v / 1000) * gs.Tfs * gs.Th, 0], Tm);
            show.els.push({ num: el.v });
            continue;
          }
          if (!el || el.t !== 's') continue;
          const bb = el.b;
          for (let k = 0; k < bb.length; k += two ? 2 : 1) {
            const code = two ? (bb[k] << 8) | (bb[k + 1] ?? 0) : bb[k];
            const w = F ? F.widthOf(code) : 0;
            const sp = !two && code === 32 ? gs.Tw : 0;
            const tx = ((w / 1000) * gs.Tfs + gs.Tc + sp) * gs.Th;
            const S = [gs.Tfs * gs.Th, 0, 0, gs.Tfs, 0, gs.Trise];
            const p0 = apply(mul(mul(S, Tm), gs.ctm), 0, 0);
            const next = mul([1, 0, 0, 1, tx, 0], Tm);
            const p1 = apply(mul(mul(S, next), gs.ctm), 0, 0);
            show.els.push({ code, w, Tm, p0, p1, uni: F ? F.uniOf(code) : '', show });
            Tm = next;
          }
        }
        shows.push(show);
        break;
      }
    }
  }
  return shows;
}

/* ---------- usage of codes per font in the whole document ---------- */
export function collectUsage(pdfDoc) {
  const usage = new Map();
  for (const page of pdfDoc.getPages()) {
    try {
      const fonts = pageFonts(page, null, true);
      const bytes = pageContent(page);
      const shows = interpret(page, bytes, parseContent(bytes), fonts);
      for (const s of shows)
        if (s.F) {
          let set = usage.get(s.F.baseName);
          if (!set) usage.set(s.F.baseName, (set = new Set()));
          for (const g of s.els) if (g.code != null) set.add(g.code);
        }
    } catch (e) {
      console.warn('usage', e);
    }
  }
  return usage;
}

/* ---------- line matching ---------- */
export function similar(a, b) {
  a = nfkc(a).replace(/\s+/g, '');
  b = nfkc(b).replace(/\s+/g, '');
  if (!a || !b) return false;
  if (a === b) return true;
  const m = new Map();
  for (const c of a) m.set(c, (m.get(c) || 0) + 1);
  let common = 0;
  for (const c of b) {
    const k = m.get(c);
    if (k) {
      common++;
      m.set(c, k - 1);
    }
  }
  return common / Math.max(a.length, b.length) >= 0.85;
}

export function matchLine(shows, vt, L) {
  const tol = Math.max(1.2, L.size * 0.3),
    pad = L.size * 0.3;
  const out = [];
  for (const s of shows)
    for (const g of s.els) {
      if (g.code == null) continue;
      const [x0, y0] = apply(vt, g.p0[0], g.p0[1]),
        [x1, y1] = apply(vt, g.p1[0], g.p1[1]);
      if (Math.abs(y1 - y0) > Math.max(0.3, Math.abs(x1 - x0) * 0.05)) continue;
      if (x1 < x0 - 0.01) continue;
      if (Math.abs(y0 - L.base) > tol) continue;
      const mid = (x0 + x1) / 2;
      if (mid < L.x - pad || mid > L.x + L.w + pad) continue;
      out.push(g);
    }
  return out;
}

/* ---------- emission ---------- */
function hexCodes(items, two) {
  let s = '';
  for (const it of items) s += two ? hex2(it.code >> 8) + hex2(it.code & 255) : hex2(it.code);
  return s;
}

export function missingChars(text, F, forceStd) {
  if (forceStd || !F || !F.ok) return [...text].filter(c => c.trim());
  return encodeText(F, text)
    .filter(p => p.code == null && p.ch.trim())
    .map(p => p.ch);
}

export function buildRuns(text, F, std, forceStd, local) {
  const parts = !forceStd && F && F.ok ? encodeText(F, text) : [...text].map(ch => ({ code: null, ch }));
  const runs = [];
  for (const p of parts) {
    let kind = p.code != null ? 'doc' : 'std',
      item = p;
    if (kind === 'std' && local && !forceStd) {
      const cp = p.ch.codePointAt(0);
      try {
        if (local.embedder.font.hasGlyphForCodePoint(cp) || p.ch === ' ') {
          const hx = local.encodeText(p.ch).asString();
          item = { code: parseInt(hx.slice(0, 4), 16), w: local.widthOfTextAtSize(p.ch, 1000), ch: p.ch };
          kind = 'local';
        }
      } catch {}
    }
    let last = runs[runs.length - 1];
    if (!last || last.kind !== kind) runs.push((last = { kind, items: [] }));
    if (kind === 'std') {
      const g = stdGlyph(std, p.ch);
      last.items.push({ code: g.code, w: g.w, ch: p.ch, missing: g.missing });
    } else last.items.push(item);
  }
  return runs;
}

export function emitRuns(runs, F, gs, size, keys, initial) {
  let out = '',
    cur = initial ? { key: gs.font, size: gs.Tfs } : { key: null, size: 0 },
    D = 0;
  for (const r of runs) {
    const key = r.kind === 'doc' ? gs.font : r.kind === 'local' ? keys.local : keys.std;
    if (key !== cur.key || size !== cur.size) {
      out += `/${escName(key)} ${fmt(size)} Tf\n`;
      cur = { key, size };
    }
    const two = r.kind === 'local' || (r.kind === 'doc' && F && F.twoByte);
    out += `[<${hexCodes(r.items, two)}>] TJ\n`;
    for (const it of r.items) D += ((it.w / 1000) * size + gs.Tc + (!two && it.code === 32 ? gs.Tw : 0)) * gs.Th;
  }
  return { out, D, cur };
}

/* ---------- apply line edits to a page ----------
     edits: [{ id, src:{x,w,base,size,text}, text, sizeK, color, std:{fam,bold,italic}|null, move:{dx,dy}|null }]
     adds:  [{ id, fontName, text, x, base, size, color, std:{fam,bold,italic} }]  (new text with a document font)
     vt: pdf.js viewport transform (user space -> display) for this page */
export async function applyEdits(pdfDoc, pageIndex, edits, adds, vt, usage, localFont) {
  const page = pdfDoc.getPage(pageIndex),
    ctx = pdfDoc.context;
  const result = new Map();
  if (!edits.length && !adds.length) return result;
  const bytes = pageContent(page);
  const ops = parseContent(bytes);
  const fonts = pageFonts(page, usage);
  const shows = interpret(page, bytes, ops, fonts);
  const claimed = new Set();
  const mods = new Map(); // show -> { remove:Set, insert:Map(glyph -> plan) }
  const appendPlans = [];
  const stdNeeded = new Set();
  const ivt = inv(vt);
  const plans = [];
  for (const e of edits) {
    try {
      const glyphs = matchLine(shows, vt, e.src).filter(g => !claimed.has(g));
      if (!glyphs.length) {
        result.set(e.id, 'fail:nessun glifo');
        continue;
      }
      if (glyphs.some(g => !g.show.F || !g.show.F.readable || !g.show.gs.Tfs || !g.show.gs.Th)) {
        result.set(e.id, 'fail:font');
        continue;
      }
      if (glyphs.every(g => (g.show.gs.Tr & 3) === 3)) {
        result.set(e.id, 'fail:invisibile');
        continue;
      }
      const got = glyphs.map(g => g.uni).join('');
      if (!similar(got, e.src.text)) {
        result.set(e.id, 'fail:testo diverso (' + got.slice(0, 30) + ')');
        continue;
      }
      glyphs.forEach(g => claimed.add(g));
      const first = glyphs[0],
        F = first.show.F;
      const fam = e.std ? e.std.fam : F.fam,
        bold = e.std ? e.std.bold : F.bold,
        italic = e.std ? e.std.italic : F.italic;
      plans.push({ e, glyphs, first, F, std: stdFor(fam, bold, italic) });
    } catch (err) {
      console.warn(err);
      result.set(e.id, 'fail:' + err.message);
    }
  }
  // fonts installed on the computer for characters missing from embedded subsets
  const locals = new Map();
  const localFor = async F => {
    if (!localFont || !F) return null;
    if (locals.has(F)) return locals.get(F);
    let f = null;
    try {
      const bytes = await localFont(F.name, F.fam, F.bold, F.italic);
      if (bytes) {
        await librerie('fontkit');
        if (!pdfDoc.__fk) {
          pdfDoc.registerFontkit(fontkit);
          pdfDoc.__fk = true;
        }
        f = await pdfDoc.embedFont(bytes, { subset: true });
      }
    } catch (err) {
      console.warn('font locale non utilizzabile', F.name, err);
      f = null;
    }
    locals.set(F, f);
    return f;
  };
  for (const p of plans) {
    const local = p.e.text && !p.e.std && missingChars(p.e.text, p.F, false).length ? await localFor(p.F) : null;
    p.local = local;
    p.runs = p.e.text ? buildRuns(p.e.text, p.F, p.std, !!p.e.std, local) : [];
    if (p.runs.some(r => r.kind === 'std')) stdNeeded.add(p.std);
    const miss = p.runs
      .filter(r => r.kind === 'std')
      .flatMap(r => r.items.map(i => i.ch))
      .filter(c => c.trim());
    if (miss.length) (result.missing || (result.missing = new Map())).set(p.e.id, miss);
    if (p.runs.some(r => r.kind === 'local')) (result.local || (result.local = new Set())).add(p.e.id);
  }
  const addPlans = [];
  for (const a of adds) {
    let F = null;
    const want = String(a.fontName || '').replace(/^[A-Z]{6}\+/, '');
    for (const key of fonts.keys) {
      const f = fonts.get(key);
      if (f && f.ok && (f.baseName === a.fontName || f.name === want)) {
        F = f;
        break;
      }
    }
    if (!F || !F.ok) {
      result.set(a.id, 'fail:font assente');
      continue;
    }
    const std = stdFor(a.std?.fam || F.fam, a.std ? a.std.bold : F.bold, a.std ? a.std.italic : F.italic);
    const local = !a.std && missingChars(a.text.replace(/\n/g, ''), F, false).length ? await localFor(F) : null;
    const lines = a.text.split('\n').map(t => buildRuns(t, F, std, !!a.std, local));
    if (lines.some(rs => rs.some(r => r.kind === 'std'))) stdNeeded.add(std);
    addPlans.push({ a, F, std, lines, local });
  }
  // embed needed standard fonts
  const stdKeys = new Map();
  for (const name of stdNeeded) {
    const f = await pdfDoc.embedFont(name);
    stdKeys.set(name, page.node.newFontDictionary('OfStd', f.ref).decodeText());
  }
  const localKeys = new Map();
  for (const f of locals.values()) if (f) localKeys.set(f, page.node.newFontDictionary('OfLoc', f.ref).decodeText());
  // plan modifications
  for (const p of plans) {
    const { e, glyphs, first, runs } = p;
    for (const g of glyphs) {
      let m = mods.get(g.show);
      if (!m) mods.set(g.show, (m = { remove: new Set(), insert: new Map() }));
      m.remove.add(g);
    }
    if (!runs.length) {
      result.set(e.id, 'native');
      continue;
    }
    if (e.move && (Math.abs(e.move.dx) > 0.01 || Math.abs(e.move.dy) > 0.01)) appendPlans.push(p);
    else mods.get(first.show).insert.set(first, p);
    result.set(e.id, 'native');
  }
  // regenerate modified show operators
  const repl = new Map();
  for (const [s, m] of mods) {
    const gs = s.gs,
      two = s.F.twoByte;
    let out = '';
    if (s.op === "'") out += 'T*\n';
    else if (s.op === '"') out += `${fmt(gs.Tw)} Tw ${fmt(gs.Tc)} Tc T*\n`;
    let elems = [],
      bytesRun = [];
    const flushStr = () => {
      if (bytesRun.length) {
        elems.push('<' + bytesRun.map(hex2).join('') + '>');
        bytesRun = [];
      }
    };
    const flushTJ = () => {
      flushStr();
      if (elems.length) out += '[' + elems.join(' ') + '] TJ\n';
      elems = [];
    };
    for (const el of s.els) {
      if (el.num != null) {
        flushStr();
        elems.push(fmt(el.num));
        continue;
      }
      const p = m.insert.get(el);
      if (p) {
        flushTJ();
        const size = gs.Tfs * (p.e.sizeK || 1);
        if (p.e.color) out += rgOp(p.e.color) + '\n';
        const r = emitRuns(p.runs, s.F, gs, size, { std: stdKeys.get(p.std), local: localKeys.get(p.local) }, true);
        out += r.out;
        if (r.cur.key !== gs.font || r.cur.size !== gs.Tfs) out += `/${escName(gs.font)} ${fmt(gs.Tfs)} Tf\n`;
        if (p.e.color) out += (gs.fill || '0 g') + '\n';
        if (r.D) out += `[${fmt((r.D * 1000) / (gs.Tfs * gs.Th))}] TJ\n`;
      }
      if (m.remove.has(el)) {
        flushStr();
        elems.push(fmt(-(el.w + ((gs.Tc + (!two && el.code === 32 ? gs.Tw : 0)) * 1000) / gs.Tfs)));
      } else if (two) bytesRun.push(el.code >> 8, el.code & 255);
      else bytesRun.push(el.code);
    }
    flushTJ();
    repl.set(s.idx, out);
  }
  // appended blocks (moved lines, new text in document fonts)
  let tail = '';
  for (const p of appendPlans) {
    const s = p.first.show,
      gs = s.gs;
    const d = p.e.move,
      lin = [ivt[0], ivt[1], ivt[2], ivt[3], 0, 0];
    const [du, dv] = apply(lin, d.dx, d.dy);
    const cm = mul(gs.ctm, [1, 0, 0, 1, du, dv]);
    const size = gs.Tfs * (p.e.sizeK || 1);
    tail += `q\n${mat(cm)} cm\nBT\n${p.e.color ? rgOp(p.e.color) : gs.fill || '0 g'}\n${fmt(gs.Tc)} Tc ${fmt(gs.Tw)} Tw ${fmt(gs.Th * 100)} Tz ${fmt(gs.Trise)} Ts ${gs.Tr} Tr\n${mat(p.first.Tm)} Tm\n`;
    tail += emitRuns(p.runs, s.F, gs, size, { std: stdKeys.get(p.std), local: localKeys.get(p.local) }, false).out + 'ET\nQ\n';
  }
  for (const p of addPlans) {
    const { a, F } = p;
    const lin = [ivt[0], ivt[1], ivt[2], ivt[3], 0, 0];
    const norm = v => {
      const l = Math.hypot(v[0], v[1]) || 1;
      return [v[0] / l, v[1] / l];
    };
    const u = norm(apply(lin, 1, 0)),
      up = norm(apply(lin, 0, -1));
    const gs = { font: F.key, Tfs: a.size, Tc: 0, Tw: 0, Th: 1 };
    tail += `q\nBT\n${rgOp(a.color)}\n`;
    p.lines.forEach((runs, li) => {
      if (!runs.length) return;
      const [px, py] = apply(ivt, a.x, a.base + li * a.size * 1.2);
      tail +=
        `${mat([u[0], u[1], up[0], up[1], px, py])} Tm\n` +
        emitRuns(runs, F, gs, a.size, { std: stdKeys.get(p.std), local: localKeys.get(p.local) }, false).out;
    });
    tail += 'ET\nQ\n';
    result.set(a.id, 'native');
  }
  // splice content
  const pieces = [asciiBytes('q\n')];
  let pos = 0;
  ops.forEach((o, idx) => {
    if (repl.has(idx)) {
      pieces.push(bytes.subarray(pos, o.start), asciiBytes(repl.get(idx)));
      pos = o.end;
    }
  });
  pieces.push(bytes.subarray(pos), asciiBytes('\nQ\n' + tail));
  let len = 0;
  pieces.forEach(p => (len += p.length));
  const out = new Uint8Array(len);
  let o = 0;
  pieces.forEach(p => {
    out.set(p, o);
    o += p.length;
  });
  const stream = ctx.flateStream(out);
  page.node.set(N('Contents'), ctx.obj([ctx.register(stream)]));
  for (const F of fonts.cache.values()) if (F) patchFont(ctx, F);
  return result;
}
