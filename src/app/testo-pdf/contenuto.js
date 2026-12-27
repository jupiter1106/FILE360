import { STD, guessFont } from '../attrezzi-pdf.js';
import { PDFLib, StandardFonts } from '../librerie.js';
import { N, arr, asciiBytes, latin1, look, nfkc, nm, num, streamBytes } from '../testo-pdf.js';
/* Motore del testo PDF: lettura del contenuto (tokenizer, codifiche, ToUnicode, TrueType, font, glifi disponibili) */
/* ---------- content stream tokenizer ---------- */
const WS = new Uint8Array(256);

[0, 9, 10, 12, 13, 32].forEach(c => (WS[c] = 1));

const DL = new Uint8Array(256);

'()<>[]{}/%'.split('').forEach(c => (DL[c.charCodeAt(0)] = 1));

const NUMRE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

function findInlineImageEnd(b, i) {
  // after BI: find "ID" token, then data until whitespace + "EI" + whitespace/EOF
  const n = b.length;
  let j = i;
  while (j < n - 1) {
    if (b[j] === 73 && b[j + 1] === 68 && (j === 0 || WS[b[j - 1]]) && (j + 2 >= n || WS[b[j + 2]])) break;
    j++;
  }
  j += 3;
  while (j < n - 1) {
    if (b[j] === 69 && b[j + 1] === 73 && WS[b[j - 1]] && (j + 2 >= n || WS[b[j + 2]] || DL[b[j + 2]])) return j + 2;
    j++;
  }
  return n;
}

export function parseContent(b) {
  const ops = [];
  const n = b.length;
  let stack = [],
    opStart = -1,
    i = 0;
  const nest = [];
  const push = (v, st) => {
    if (nest.length) nest[nest.length - 1].items.push(v);
    else {
      if (!stack.length) opStart = st;
      stack.push(v);
    }
  };
  while (i < n) {
    const c = b[i];
    if (WS[c]) {
      i++;
      continue;
    }
    const st = i;
    if (c === 37) {
      while (i < n && b[i] !== 10 && b[i] !== 13) i++;
      continue;
    }
    if (c === 40) {
      const out = [];
      let depth = 1;
      i++;
      while (i < n) {
        const ch = b[i++];
        if (ch === 92) {
          const e = b[i++];
          if (e === 110) out.push(10);
          else if (e === 114) out.push(13);
          else if (e === 116) out.push(9);
          else if (e === 98) out.push(8);
          else if (e === 102) out.push(12);
          else if (e === 13) {
            if (b[i] === 10) i++;
          } else if (e === 10) {
          } else if (e >= 48 && e <= 55) {
            let v = e - 48;
            for (let k = 0; k < 2 && b[i] >= 48 && b[i] <= 55; k++) v = v * 8 + (b[i++] - 48);
            out.push(v & 255);
          } else if (e !== undefined) out.push(e);
        } else if (ch === 40) {
          depth++;
          out.push(ch);
        } else if (ch === 41) {
          if (--depth === 0) break;
          out.push(ch);
        } else out.push(ch);
      }
      push({ t: 's', b: out }, st);
      continue;
    }
    if (c === 60) {
      if (b[i + 1] === 60) {
        i += 2;
        nest.push({ t: 'd', items: [], st });
        continue;
      }
      i++;
      let hx = '';
      while (i < n && b[i] !== 62) {
        const ch = b[i++];
        if (!WS[ch]) hx += String.fromCharCode(ch);
      }
      i++;
      if (hx.length % 2) hx += '0';
      const out = [];
      for (let k = 0; k < hx.length; k += 2) out.push(parseInt(hx.substr(k, 2), 16) || 0);
      push({ t: 's', b: out, hex: true }, st);
      continue;
    }
    if (c === 62) {
      i += b[i + 1] === 62 ? 2 : 1;
      const d = nest.pop();
      if (d) push(d, d.st);
      continue;
    }
    if (c === 91) {
      i++;
      nest.push({ t: 'a', items: [], st });
      continue;
    }
    if (c === 93) {
      i++;
      const a = nest.pop();
      if (a) push(a, a.st);
      continue;
    }
    if (c === 123 || c === 125 || c === 41) {
      i++;
      continue;
    }
    if (c === 47) {
      i++;
      let s = '';
      while (i < n && !WS[b[i]] && !DL[b[i]]) s += String.fromCharCode(b[i++]);
      push({ t: 'n', v: s.replace(/#([0-9a-fA-F]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16))) }, st);
      continue;
    }
    let s = '';
    while (i < n && !WS[b[i]] && !DL[b[i]]) s += String.fromCharCode(b[i++]);
    if (!s) {
      i++;
      continue;
    }
    if (NUMRE.test(s)) {
      push({ t: '#', v: parseFloat(s) }, st);
      continue;
    }
    if (s === 'true' || s === 'false') {
      push({ t: 'b', v: s === 'true' }, st);
      continue;
    }
    if (s === 'null') {
      push({ t: 'z' }, st);
      continue;
    }
    if (nest.length) {
      nest[nest.length - 1].items.push({ t: 'k', v: s });
      continue;
    }
    if (s === 'BI') {
      const end = findInlineImageEnd(b, i);
      ops.push({ op: 'BI', args: [], start: st, end, inline: latin1(b, i, Math.min(end, i + 400)) });
      stack = [];
      i = end;
      continue;
    }
    ops.push({ op: s, args: stack, start: stack.length ? opStart : st, end: i });
    stack = [];
  }
  return ops;
}

/* ---------- encodings & glyph names ---------- */
// (i codici senza carattere oltre lo spazio valgono il pallino «•», come dice la norma PDF per WinAnsiEncoding)
export const WIN = (() => {
  const d = new TextDecoder('windows-1252');
  return Array.from({ length: 256 }, (_, c) => ([127, 0x81, 0x8d, 0x8f, 0x90, 0x9d].includes(c) ? '•' : d.decode(Uint8Array.of(c))));
})();

export const MAC = (() => {
  try {
    const d = new TextDecoder('macintosh');
    return Array.from({ length: 256 }, (_, c) => d.decode(Uint8Array.of(c)));
  } catch {
    return WIN;
  }
})();

export const STDENC = (() => {
  const a = WIN.slice();
  a[0x27] = '’';
  a[0x60] = '‘';
  for (let c = 0x80; c < 256; c++) a[c] = '';
  return a;
})();

let NAME2UNI = null;

export function glyphUni(name) {
  if (!NAME2UNI) {
    NAME2UNI = new Map();
    try {
      const m = PDFLib.StandardFontEmbedder.for(StandardFonts.Helvetica).encoding.unicodeMappings;
      for (const cp of Object.keys(m)) NAME2UNI.set(m[cp][1], String.fromCodePoint(+cp));
    } catch {}
    Object.entries({
      fi: 'ﬁ',
      fl: 'ﬂ',
      ff: 'ﬀ',
      ffi: 'ﬃ',
      ffl: 'ﬄ',
      minus: '−',
      nbspace: ' ',
      nonbreakingspace: ' ',
      Delta: 'Δ',
      Omega: 'Ω',
      mu: 'µ',
      apostrophe: "'",
      sfthyphen: '­',
      afii61664: '‌',
      Euro: '€',
      dotlessi: 'ı',
      fraction: '⁄',
      lozenge: '◊',
    }).forEach(([k, v]) => NAME2UNI.set(k, v));
  }
  if (NAME2UNI.has(name)) return NAME2UNI.get(name);
  let m = /^uni([0-9A-Fa-f]{4})$/.exec(name);
  if (m) return String.fromCharCode(parseInt(m[1], 16));
  m = /^u([0-9A-Fa-f]{4,6})$/.exec(name);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  m = /^([A-Za-z]+)\.\w+$/.exec(name);
  if (m && NAME2UNI.has(m[1])) return NAME2UNI.get(m[1]);
  return '';
}

/* ---------- ToUnicode CMap ---------- */
function hexToStr(h) {
  let s = '';
  for (let k = 0; k < h.length; k += 4) s += String.fromCharCode(parseInt(h.substr(k, 4).padEnd(4, '0'), 16));
  return s;
}

function parseToUnicode(bytes) {
  const s = latin1(bytes);
  const map = new Map();
  let codeLen = 0;
  const cs = /begincodespacerange([\s\S]*?)endcodespacerange/.exec(s);
  if (cs) {
    const m = /<([0-9a-fA-F]+)>/.exec(cs[1]);
    if (m) codeLen = m[1].length / 2;
  }
  for (const blk of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) {
      map.set(parseInt(m[1], 16), hexToStr(m[2]));
      codeLen = codeLen || m[1].length / 2;
    }
  for (const blk of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g;
    let m;
    while ((m = re.exec(blk[1]))) {
      const lo = parseInt(m[1], 16),
        hi = parseInt(m[2], 16);
      codeLen = codeLen || m[1].length / 2;
      if (hi < lo || hi - lo > 65535) continue;
      if (m[3][0] === '[') {
        const items = [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)];
        for (let k = 0; k < items.length && lo + k <= hi; k++) map.set(lo + k, hexToStr(items[k][1]));
      } else {
        const base = hexToStr(m[3].slice(1, -1));
        if (!base) continue;
        const head = base.slice(0, -1),
          last = base.charCodeAt(base.length - 1);
        for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCharCode(last + c - lo));
      }
    }
  }
  return { map, codeLen };
}

function buildToUnicode(map, twoByte) {
  const w = twoByte ? 4 : 2;
  const entries = [...map.entries()].filter(([, v]) => v).sort((a, b) => a[0] - b[0]);
  let body = '';
  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100);
    body +=
      `${chunk.length} beginbfchar\n` +
      chunk
        .map(
          ([c, v]) =>
            `<${c.toString(16).padStart(w, '0').toUpperCase()}> <${[...v]
              .map(ch => {
                const cp = ch.codePointAt(0);
                return cp > 0xffff
                  ? String.fromCharCode(...[0xd800 + ((cp - 0x10000) >> 10), 0xdc00 + ((cp - 0x10000) & 1023)])
                      .split('')
                      .map(x => x.charCodeAt(0).toString(16).padStart(4, '0'))
                      .join('')
                  : cp.toString(16).padStart(4, '0');
              })
              .join('')
              .toUpperCase()}>`,
        )
        .join('\n') +
      '\nendbfchar\n';
  }
  return (
    `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering ` +
    `(UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<${'0'.repeat(w)}> <${'F'.repeat(w)}>\nendcodespacerange\n${body}endcmap\nCMapName ` +
    `currentdict /CMap defineresource pop\nend\nend\n`
  );
}

/* ---------- TrueType font program ---------- */
function readCmap(dv, o) {
  const fmt0 = dv.getUint16(o);
  const m = new Map();
  if (fmt0 === 0) {
    for (let c = 0; c < 256; c++) {
      const g = dv.getUint8(o + 6 + c);
      if (g) m.set(c, g);
    }
  } else if (fmt0 === 4) {
    const segX2 = dv.getUint16(o + 6),
      seg = segX2 / 2,
      ends = o + 14,
      starts = ends + segX2 + 2,
      deltas = starts + segX2,
      ranges = deltas + segX2;
    for (let s = 0; s < seg; s++) {
      const end = dv.getUint16(ends + s * 2),
        start = dv.getUint16(starts + s * 2),
        delta = dv.getInt16(deltas + s * 2),
        ro = dv.getUint16(ranges + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g;
        if (ro === 0) g = (c + delta) & 0xffff;
        else {
          const gi = ranges + s * 2 + ro + (c - start) * 2;
          if (gi + 1 >= dv.byteLength) continue;
          g = dv.getUint16(gi);
          if (g) g = (g + delta) & 0xffff;
        }
        if (g) m.set(c, g);
      }
    }
  } else if (fmt0 === 6) {
    const first = dv.getUint16(o + 6),
      cnt = dv.getUint16(o + 8);
    for (let k = 0; k < cnt; k++) {
      const g = dv.getUint16(o + 10 + k * 2);
      if (g) m.set(first + k, g);
    }
  } else if (fmt0 === 12) {
    const ng = dv.getUint32(o + 12);
    for (let k = 0; k < ng; k++) {
      const p = o + 16 + k * 12,
        sc = dv.getUint32(p),
        ec = dv.getUint32(p + 4),
        sg = dv.getUint32(p + 8);
      for (let c = sc; c <= ec && c - sc < 70000; c++) m.set(c, sg + c - sc);
    }
  }
  return m;
}

export function parseTT(b) {
  try {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const ver = dv.getUint32(0);
    if (ver !== 0x00010000 && ver !== 0x74727565) return null;
    const numTables = dv.getUint16(4);
    const t = {};
    for (let k = 0; k < numTables; k++) {
      const o = 12 + k * 16;
      const tag = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
      t[tag] = { off: dv.getUint32(o + 8), len: dv.getUint32(o + 12) };
    }
    if (!t.head || !t.maxp) return null;
    const upem = dv.getUint16(t.head.off + 18) || 1000,
      locFmt = dv.getInt16(t.head.off + 50),
      numGlyphs = dv.getUint16(t.maxp.off + 4);
    let hasGlyph = gid => gid > 0 && gid < numGlyphs;
    if (t.loca && t.glyf) {
      const L = gid => (locFmt ? dv.getUint32(t.loca.off + gid * 4) : dv.getUint16(t.loca.off + gid * 2) * 2);
      hasGlyph = gid => gid > 0 && gid < numGlyphs && L(gid + 1) > L(gid);
    }
    let adv = () => 0;
    if (t.hhea && t.hmtx) {
      const nhm = dv.getUint16(t.hhea.off + 34) || 1;
      adv = gid => (dv.getUint16(t.hmtx.off + 4 * Math.min(gid, nhm - 1)) * 1000) / upem;
    }
    const cmaps = {};
    if (t.cmap) {
      const co = t.cmap.off,
        nt = dv.getUint16(co + 2);
      for (let k = 0; k < nt; k++) {
        const pid = dv.getUint16(co + 4 + k * 8),
          eid = dv.getUint16(co + 6 + k * 8),
          so = co + dv.getUint32(co + 8 + k * 8);
        const key = pid + ',' + eid;
        if (cmaps[key]) continue;
        try {
          cmaps[key] = readCmap(dv, so);
        } catch {}
      }
    }
    return { hasGlyph, adv, cmaps, numGlyphs, upem, tables: t };
  } catch (e) {
    console.warn('TrueType non leggibile', e);
    return null;
  }
}

/* ---------- fonts ---------- */
const STD14 = /^(Helvetica|Times|Courier|Symbol|ZapfDingbats|Arial|TimesNewRoman|CourierNew)/i;

export function stdFor(fam, bold, italic) {
  return STD[fam || 'helv'][(bold ? 1 : 0) + (italic ? 2 : 0)];
}

const _stdEmb = new Map();

function stdEmbedder(name) {
  if (!_stdEmb.has(name)) _stdEmb.set(name, PDFLib.StandardFontEmbedder.for(name));
  return _stdEmb.get(name);
}

export function stdGlyph(name, ch) {
  const e = stdEmbedder(name),
    cp = ch.codePointAt(0);
  if (e.encoding.canEncodeUnicodeCodePoint(cp)) {
    const r = e.encoding.encodeUnicodeCodePoint(cp);
    return { code: r.code, w: e.font.getWidthOfGlyph(r.name) || 0 };
  }
  const q = e.encoding.encodeUnicodeCodePoint(63);
  return { code: q.code, w: e.font.getWidthOfGlyph(q.name) || 0, missing: true };
}

export function makeFont(ctx, key, ref, dict, usage, light) {
  const F = {
    key,
    ref,
    dict,
    ok: true,
    readable: true,
    twoByte: false,
    type3: false,
    subset: false,
    embedded: false,
    kind: '',
    baseName: '',
    name: '',
    fam: 'helv',
    bold: false,
    italic: false,
    toUni: new Map(),
    hasToUnicode: false,
    encUni: null,
    addW: new Map(),
    addUni: new Map(),
    used: null,
    tt: null,
  };
  const sub = nm(dict.get(N('Subtype'))) || '';
  F.kind = sub;
  F.baseName = nm(dict.get(N('BaseFont'))) || '';
  F.subset = /^[A-Z]{6}\+/.test(F.baseName);
  F.name = F.baseName.replace(/^[A-Z]{6}\+/, '') || key;
  F.used = usage?.get(F.baseName) || null;
  let fd = look(ctx, dict.get(N('FontDescriptor')));
  let desc = null;
  if (sub === 'Type0') {
    F.twoByte = true;
    const enc = nm(dict.get(N('Encoding')));
    const df = arr(ctx, dict.get(N('DescendantFonts')));
    desc = df && df[0] instanceof PDFLib.PDFDict ? df[0] : null;
    if (!desc || enc !== 'Identity-H') {
      F.ok = false;
      if (enc !== 'Identity-H' && enc !== 'Identity-V') F.readable = false;
    }
    if (enc === 'Identity-V') F.ok = false;
    fd = desc ? look(ctx, desc.get(N('FontDescriptor'))) : null;
    F.cidKind = desc ? nm(desc.get(N('Subtype'))) : '';
    F.desc = desc;
    F.dw = (desc && num(look(ctx, desc.get(N('DW'))))) ?? 1000;
    F.W = new Map();
    const W = desc ? arr(ctx, desc.get(N('W'))) : null;
    if (W)
      for (let k = 0; k < W.length;) {
        const a = num(W[k]);
        if (W[k + 1] instanceof PDFLib.PDFArray) {
          const list = W[k + 1].asArray();
          list.forEach((x, j) => F.W.set(a + j, num(look(ctx, x)) || 0));
          k += 2;
        } else {
          const b = num(W[k + 1]),
            w = num(look(ctx, W[k + 2])) || 0;
          if (b - a < 70000) for (let c = a; c <= b; c++) F.W.set(c, w);
          k += 3;
        }
      }
    const c2g = desc ? look(ctx, desc.get(N('CIDToGIDMap'))) : null;
    if (c2g && c2g.dict) {
      const mb = streamBytes(c2g);
      F.cid2gid = cid => (cid * 2 + 1 < mb.length ? (mb[cid * 2] << 8) | mb[cid * 2 + 1] : 0);
      F._c2gBytes = mb;
    } else F.cid2gid = cid => cid;
  } else if (sub === 'Type3') {
    F.type3 = true;
    F.ok = false;
    const fm = arr(ctx, dict.get(N('FontMatrix')))?.map(num) || [0.001, 0, 0, 0.001, 0, 0];
    F.t3scale = (fm[0] || 0.001) * 1000;
  }
  if (!F.twoByte) {
    F.first = num(look(ctx, dict.get(N('FirstChar')))) ?? 0;
    F.widths = (arr(ctx, dict.get(N('Widths'))) || []).map(x => num(x) || 0);
    F.missingW = fd instanceof PDFLib.PDFDict ? num(look(ctx, fd.get(N('MissingWidth')))) || 0 : 0;
  }
  if (fd instanceof PDFLib.PDFDict) {
    F.fd = fd;
    const flags = num(look(ctx, fd.get(N('Flags')))) || 0;
    F.flags = flags;
    F.symbolic = !!(flags & 4);
    const ff2 = look(ctx, fd.get(N('FontFile2'))),
      ff = look(ctx, fd.get(N('FontFile'))),
      ff3 = look(ctx, fd.get(N('FontFile3')));
    F.embedded = !!(ff2 || ff || ff3);
    F.programKind = ff2 ? 'TrueType' : ff ? 'Type1' : ff3 ? nm(ff3.dict?.get(N('Subtype'))) || 'Type1C' : '';
    if (ff2 && !light) {
      try {
        F.tt = parseTT(streamBytes(ff2));
      } catch (e) {
        console.warn(e);
      }
    }
    const weight = num(look(ctx, fd.get(N('FontWeight')))) || 0;
    const ia = num(look(ctx, fd.get(N('ItalicAngle')))) || 0;
    F.bold = weight >= 600 || !!(flags & (1 << 18));
    F.italic = ia !== 0 || !!(flags & 64);
    F.fam = flags & 1 ? 'cour' : flags & 2 ? 'times' : 'helv';
  }
  if (/bold|black|heavy|semibold|demi/i.test(F.name)) F.bold = true;
  if (/italic|oblique/i.test(F.name)) F.italic = true;
  const g = guessFont(F.name, '');
  if (g !== 'helv') F.fam = g;
  // ToUnicode
  const tu = look(ctx, dict.get(N('ToUnicode')));
  if (tu && tu.dict && !light) {
    try {
      F.toUni = parseToUnicode(streamBytes(tu)).map;
      F.hasToUnicode = true;
    } catch (e) {
      console.warn(e);
    }
  }
  // simple font encoding
  if (!F.twoByte) {
    const encObj = look(ctx, dict.get(N('Encoding')));
    let base = null,
      diffs = null;
    if (encObj instanceof PDFLib.PDFName) base = nm(encObj);
    else if (encObj instanceof PDFLib.PDFDict) {
      base = nm(encObj.get(N('BaseEncoding')));
      diffs = arr(ctx, encObj.get(N('Differences')));
    }
    let table = base === 'WinAnsiEncoding' ? WIN : base === 'MacRomanEncoding' ? MAC : base === 'StandardEncoding' ? STDENC : null;
    if (!table) table = F.symbolic && F.embedded && !STD14.test(F.name) ? new Array(256).fill('') : STD14.test(F.name) && !F.embedded ? WIN : STDENC;
    if (/^(Symbol|ZapfDingbats)/.test(F.name)) table = new Array(256).fill('');
    F.encUni = table.slice();
    F.encNames = new Array(256).fill(null);
    if (diffs) {
      let code = 0;
      for (const d of diffs) {
        if (d instanceof PDFLib.PDFNumber) code = d.asNumber();
        else if (d instanceof PDFLib.PDFName) {
          const name = d.decodeText();
          F.encNames[code] = name;
          F.encUni[code] = glyphUni(name);
          code++;
        }
      }
    }
    F.hasDiffs = !!diffs;
  }
  if (!F.embedded && !F.twoByte && !F.type3) F.stdName = stdFor(F.fam, F.bold, F.italic);
  F.uniOf = code => F.toUni.get(code) ?? (F.encUni ? F.encUni[code] : '') ?? '';
  F.widthOf = code => {
    if (F.twoByte) return F.W.has(code) ? F.W.get(code) : F.dw;
    if (F.type3) {
      const w = F.widths[code - F.first];
      return (w || 0) * F.t3scale;
    }
    const w = F.widths[code - F.first];
    if (w != null && (w > 0 || F.widths.length)) return w;
    if (F.missingW) return F.missingW;
    if (F.stdName) {
      const u = F.uniOf(code);
      return u ? stdGlyph(F.stdName, u).w : 0;
    }
    return 0;
  };
  return F;
}

/* glyph availability for writing new text with a font */
function ttGidSimple(F, code) {
  const t = F.tt;
  if (!t) return 0;
  const c31 = t.cmaps['3,1'],
    c10 = t.cmaps['1,0'],
    c30 = t.cmaps['3,0'];
  const u = F.uniOf(code);
  if (!F.symbolic && c31 && u) {
    const g = c31.get(u.codePointAt(0));
    if (g) return g;
  }
  if (c10) {
    const mc = u ? MAC.indexOf(u) : -1;
    const g = c10.get(mc >= 0 && !F.symbolic ? mc : code);
    if (g) return g;
  }
  if (c30) return c30.get(0xf000 + code) || c30.get(code) || c30.get(0xf100 + code) || c30.get(0xf200 + code) || 0;
  if (c31 && u) return c31.get(u.codePointAt(0)) || 0;
  return 0;
}

function available(F, code, ch) {
  if (F.used && F.used.has(code)) return true;
  if (F.twoByte) {
    if (F.tt) {
      const g = F.cid2gid(code);
      return F.tt.hasGlyph(g) || (/\s/.test(ch) && g > 0);
    }
    return F.toUni.has(code) && (!F.subset || !F.used);
  }
  if (!F.embedded) return !!F.uniOf(code);
  if (F.tt) {
    const g = ttGidSimple(F, code);
    return F.tt.hasGlyph(g) || (ch === ' ' && g > 0);
  }
  return !F.subset && !!F.uniOf(code);
}

function revMap(F) {
  if (F._rev) return F._rev;
  const r = new Map();
  for (const [code, s] of F.toUni) {
    const k = nfkc(s);
    if (s && !r.has(s)) r.set(s, code);
    if (k && !r.has(k)) r.set(k, code);
  }
  if (F.encUni)
    F.encUni.forEach((s, code) => {
      if (s && !r.has(s)) r.set(s, code);
    });
  return (F._rev = r);
}

function findCode(F, ch) {
  const r = revMap(F);
  let code = r.get(ch);
  if (code != null && available(F, code, ch)) return code;
  if (ch === ' ') {
    code = r.get(' ');
    if (code != null && available(F, code, ' ')) return code;
  }
  // other codes with the same unicode
  for (const [c, s] of F.toUni) if ((s === ch || nfkc(s) === ch) && available(F, c, ch)) return c;
  if (F.twoByte && F.tt) {
    const cm = F.tt.cmaps['3,1'] || F.tt.cmaps['3,10'] || F.tt.cmaps['0,3'] || F.tt.cmaps['0,4'];
    const gid = cm ? cm.get(ch.codePointAt(0)) : 0;
    if (gid && F.tt.hasGlyph(gid)) {
      let cid = gid;
      if (F._c2gBytes) {
        cid = -1;
        for (let c = 0; c * 2 + 1 < F._c2gBytes.length; c++)
          if (F.cid2gid(c) === gid) {
            cid = c;
            break;
          }
      }
      if (cid >= 0) {
        F.addUni.set(cid, ch);
        if (!F.W.has(cid)) F.addW.set(cid, Math.round(F.tt.adv(gid)));
        return cid;
      }
    }
  }
  if (!F.twoByte && F.encUni) {
    const c = F.encUni.indexOf(ch);
    if (c >= 0 && available(F, c, ch)) {
      if (F.hasToUnicode) F.addUni.set(c, ch);
      const w = F.widths[c - F.first];
      if (!(w > 0) && F.embedded && F.tt) F.addW.set(c, Math.round(F.tt.adv(ttGidSimple(F, c))));
      return c;
    }
  }
  return null;
}

export function encodeText(F, text) {
  const parts = [];
  const chars = [...text];
  for (let i = 0; i < chars.length;) {
    let done = false;
    for (const len of [3, 2]) {
      if (i + len > chars.length) continue;
      const s = chars.slice(i, i + len).join('');
      const code = revMap(F).get(s);
      if (code != null && F.toUni.get(code)?.length > 1 && available(F, code, s)) {
        parts.push({ code, ch: s, w: wOf(F, code) });
        i += len;
        done = true;
        break;
      }
    }
    if (done) continue;
    const ch = chars[i++];
    const code = F.ok ? findCode(F, ch) : null;
    parts.push(code != null ? { code, ch, w: wOf(F, code) } : { code: null, ch });
  }
  return parts;
}

const wOf = (F, code) => (F.addW.has(code) ? F.addW.get(code) : F.widthOf(code));

export function patchFont(ctx, F) {
  if (F.addW.size) {
    if (F.twoByte && F.desc) {
      const W = arr(ctx, F.desc.get(N('W'))) || [];
      const items = W.slice();
      for (const [cid, w] of F.addW) {
        items.push(PDFLib.PDFNumber.of(cid));
        items.push(ctx.obj([w]));
        F.W.set(cid, w);
      }
      F.desc.set(N('W'), ctx.obj(items));
    } else if (!F.twoByte) {
      const cur = new Map();
      F.widths.forEach((w, k) => cur.set(F.first + k, w));
      for (const [c, w] of F.addW) cur.set(c, w);
      const codes = [...cur.keys()];
      const lo = Math.min(...codes),
        hi = Math.max(...codes);
      const list = [];
      for (let c = lo; c <= hi; c++) list.push(cur.get(c) ?? 0);
      F.dict.set(N('FirstChar'), PDFLib.PDFNumber.of(lo));
      F.dict.set(N('LastChar'), PDFLib.PDFNumber.of(hi));
      F.dict.set(N('Widths'), ctx.obj(list));
      F.first = lo;
      F.widths = list;
    }
    F.addW.clear();
  }
  if (F.addUni.size && (F.hasToUnicode || F.twoByte)) {
    for (const [c, s] of F.addUni) F.toUni.set(c, s);
    const st = ctx.flateStream(asciiBytes(buildToUnicode(F.toUni, F.twoByte)));
    F.dict.set(N('ToUnicode'), ctx.register(st));
    F.hasToUnicode = true;
    F.addUni.clear();
  }
}
