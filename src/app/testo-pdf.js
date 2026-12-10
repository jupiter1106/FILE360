import { Favs } from './02-preferiti-recenti-e-command.js';
import { Flow } from './15-anteprima-documento-attivo-progetti.js';
import { STD, guessFont } from './attrezzi-pdf.js';
import { h, ic, pigro } from './fondamenta.js';
import { dropOpens, starWrap } from './home.js';
import { PDFLib, StandardFonts, fontkit, librerie } from './librerie.js';
import { urlFor } from './sito-pagine.js';
import { FAM_OF, FISCAL_GROUP, GROUPS, SHORT_DESC, TOOLS } from './strumenti-elenco.js';
/* file360 · motore del testo PDF (PT) e schede degli strumenti fuori dalla home: arrivano con gli strumenti */
/* =====================================================================
   Motore testo PDF
   - lettura degli stream di contenuto (tokenizer + interprete testo)
   - font della pagina: larghezze, codifiche, ToUnicode, programma TrueType
   - riscrittura nativa di righe di testo con lo stesso font e stato grafico
   ===================================================================== */
export const PT = pigro(() => {
  const { PDFName, PDFDict, PDFArray, PDFRef, PDFNumber, PDFRawStream, decodePDFRawStream, PDFString, PDFHexString } = PDFLib;
  const N = s => PDFName.of(s);

  /* ---------- small helpers ---------- */
  const mul = (m, n) => [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const inv = m => {
    const d = m[0] * m[3] - m[1] * m[2] || 1e-12;
    return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
  };
  const fmt = v => {
    if (!isFinite(v)) v = 0;
    const r = Math.round(v * 10000) / 10000;
    let s = String(r);
    if (/e/i.test(s)) s = r.toFixed(6).replace(/\.?0+$/, '');
    return s === '-0' ? '0' : s;
  };
  const mat = m => m.map(fmt).join(' ');
  const latin1 = (b, s = 0, e = b.length) => {
    let out = '';
    for (let i = s; i < e; i += 8192) out += String.fromCharCode.apply(null, b.subarray(i, Math.min(e, i + 8192)));
    return out;
  };
  const asciiBytes = s => {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
    return b;
  };
  const hex2 = n => n.toString(16).padStart(2, '0').toUpperCase();
  const escName = s => s.replace(/[^!-~]|[()<>\[\]{}\/%#]/g, c => '#' + hex2(c.charCodeAt(0) & 255));
  const rgOp = hex => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') || [0, '000000'];
    const n = parseInt(m[1], 16);
    return `${fmt(((n >> 16) & 255) / 255)} ${fmt(((n >> 8) & 255) / 255)} ${fmt((n & 255) / 255)} rg`;
  };
  const nfkc = s => {
    try {
      return s.normalize('NFKC');
    } catch {
      return s;
    }
  };

  function look(ctx, o) {
    return o instanceof PDFRef ? ctx.lookup(o) : o;
  }
  function num(o) {
    return o instanceof PDFNumber ? o.asNumber() : o && typeof o.asNumber === 'function' ? o.asNumber() : undefined;
  }
  function nm(o) {
    return o instanceof PDFName ? o.decodeText() : undefined;
  }
  function arr(ctx, o) {
    o = look(ctx, o);
    return o instanceof PDFArray ? o.asArray().map(x => look(ctx, x)) : null;
  }
  function streamBytes(s) {
    if (!s) return new Uint8Array(0);
    if (s instanceof PDFRawStream) return decodePDFRawStream(s).decode();
    if (typeof s.getUnencodedContents === 'function') return s.getUnencodedContents();
    return s.getContents();
  }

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
  function parseContent(b) {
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
  const WIN = (() => {
    const d = new TextDecoder('windows-1252');
    return Array.from({ length: 256 }, (_, c) => ([127, 0x81, 0x8d, 0x8f, 0x90, 0x9d].includes(c) ? '•' : d.decode(Uint8Array.of(c))));
  })();
  const MAC = (() => {
    try {
      const d = new TextDecoder('macintosh');
      return Array.from({ length: 256 }, (_, c) => d.decode(Uint8Array.of(c)));
    } catch {
      return WIN;
    }
  })();
  const STDENC = (() => {
    const a = WIN.slice();
    a[0x27] = '’';
    a[0x60] = '‘';
    for (let c = 0x80; c < 256; c++) a[c] = '';
    return a;
  })();
  let NAME2UNI = null;
  function glyphUni(name) {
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
    return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<${'0'.repeat(w)}> <${'F'.repeat(w)}>\nendcodespacerange\n${body}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n`;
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
  function parseTT(b) {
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
  function stdFor(fam, bold, italic) {
    return STD[fam || 'helv'][(bold ? 1 : 0) + (italic ? 2 : 0)];
  }
  const _stdEmb = new Map();
  function stdEmbedder(name) {
    if (!_stdEmb.has(name)) _stdEmb.set(name, PDFLib.StandardFontEmbedder.for(name));
    return _stdEmb.get(name);
  }
  function stdGlyph(name, ch) {
    const e = stdEmbedder(name),
      cp = ch.codePointAt(0);
    if (e.encoding.canEncodeUnicodeCodePoint(cp)) {
      const r = e.encoding.encodeUnicodeCodePoint(cp);
      return { code: r.code, w: e.font.getWidthOfGlyph(r.name) || 0 };
    }
    const q = e.encoding.encodeUnicodeCodePoint(63);
    return { code: q.code, w: e.font.getWidthOfGlyph(q.name) || 0, missing: true };
  }

  function makeFont(ctx, key, ref, dict, usage, light) {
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
      desc = df && df[0] instanceof PDFDict ? df[0] : null;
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
          if (W[k + 1] instanceof PDFArray) {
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
      F.missingW = fd instanceof PDFDict ? num(look(ctx, fd.get(N('MissingWidth')))) || 0 : 0;
    }
    if (fd instanceof PDFDict) {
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
      if (encObj instanceof PDFName) base = nm(encObj);
      else if (encObj instanceof PDFDict) {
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
          if (d instanceof PDFNumber) code = d.asNumber();
          else if (d instanceof PDFName) {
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
  function encodeText(F, text) {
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
  function patchFont(ctx, F) {
    if (F.addW.size) {
      if (F.twoByte && F.desc) {
        const W = arr(ctx, F.desc.get(N('W'))) || [];
        const items = W.slice();
        for (const [cid, w] of F.addW) {
          items.push(PDFNumber.of(cid));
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
        F.dict.set(N('FirstChar'), PDFNumber.of(lo));
        F.dict.set(N('LastChar'), PDFNumber.of(hi));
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

  /* ---------- page content ---------- */
  function pageContent(page) {
    const ctx = page.doc.context;
    const c = page.node.get(N('Contents'));
    const parts = [];
    const add = r => {
      const s = look(ctx, r);
      if (s && s.dict) parts.push(streamBytes(s));
    };
    const cc = look(ctx, c);
    if (cc instanceof PDFArray) cc.asArray().forEach(add);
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
  function pageFonts(page, usage, light) {
    const ctx = page.doc.context;
    const res = page.node.Resources();
    const fd = res ? look(ctx, res.get(N('Font'))) : null;
    const cache = new Map();
    const get = key => {
      if (cache.has(key)) return cache.get(key);
      let F = null;
      try {
        const ref = fd instanceof PDFDict ? fd.get(N(key)) : null;
        const dict = look(ctx, ref);
        if (dict instanceof PDFDict) F = makeFont(ctx, key, ref, dict, usage, light);
      } catch (e) {
        console.warn('font', key, e);
      }
      cache.set(key, F);
      return F;
    };
    const keys = fd instanceof PDFDict ? fd.keys().map(k => k.decodeText()) : [];
    return { get, keys, cache };
  }

  /* ---------- text interpreter ---------- */
  function interpret(page, bytes, ops, fonts) {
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
  function collectUsage(pdfDoc) {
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
  function similar(a, b) {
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
  function matchLine(shows, vt, L) {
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
  function missingChars(text, F, forceStd) {
    if (forceStd || !F || !F.ok) return [...text].filter(c => c.trim());
    return encodeText(F, text)
      .filter(p => p.code == null && p.ch.trim())
      .map(p => p.ch);
  }
  function buildRuns(text, F, std, forceStd, local) {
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
  function emitRuns(runs, F, gs, size, keys, initial) {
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
  async function applyEdits(pdfDoc, pageIndex, edits, adds, vt, usage, localFont) {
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

  /* ---------- blocchi di testo «come in Word» ----------
     Ogni blocco toglie dal contenuto della pagina i glifi delle sue righe originali (srcs) e scrive il nuovo testo
     a pezzi già impaginati (pieces: una parola o un frammento con il suo stile e la sua posizione).
     Coordinate: punti della vista pdf.js a scala 1 (origine in alto a sinistra); vt = utente → vista.
     blocks: [{ id, srcs: [{ x, w, base, size, text, cover: { x, y, w, h, color } }],
                pieces: [{ x, base, w, t, size, fontName, bold, italic, fam, color, fill, u, s, hl }] }]
     Le righe che non si possono togliere dal contenuto (testo invisibile di una scansione, font illeggibile)
     vengono coperte con il loro colore di fondo, sotto al testo nuovo. */
  const famStem = n =>
    String(n || '')
      .replace(/^[A-Z]{6}\+/, '')
      .replace(/[-,_ ]?(Bold|Italic|Oblique|Black|Heavy|Semibold|SemiBold|Demi|Medium|Regular|Roman|Book|Light|It|MT|PS|PSMT)+$/gi, '')
      .replace(/[-,_ ]+$/, '')
      .toLowerCase();
  async function applyBlocks(pdfDoc, pageIndex, blocks, vt, usage, localFont, under = '') {
    const page = pdfDoc.getPage(pageIndex),
      ctx = pdfDoc.context;
    const result = new Map();
    if (!blocks.length) return result;
    const bytes = pageContent(page);
    const ops = parseContent(bytes);
    const fonts = pageFonts(page, usage);
    const shows = interpret(page, bytes, ops, fonts);
    const claimed = new Set(),
      mods = new Map(),
      firstFill = new Map();
    const ivt = inv(vt);
    /* ---------- modifica fedele: si tocca solo ciò che è cambiato ----------
       Se il blocco ha ancora le stesse righe e lo stesso stile, non si riscrive: le righe uguali restano com'erano e, in una
       riga cambiata, resta al suo posto tutto il testo prima e dopo il punto modificato. Il tratto nuovo entra nella stessa
       istruzione di testo dell'originale, quindi con lo stesso carattere, corpo, colore, spaziatura tra le lettere e tra le
       parole e proporzione orizzontale; ciò che segue sulla riga scorre della differenza di larghezza, il resto della pagina
       non si muove di un punto. Se le righe sono cambiate di numero o lo stile è stato cambiato, vale il metodo di sempre. */
    const fontList = fonts.keys.map(k => fonts.get(k)).filter(F => F && F.ok);
    const fontByName = name => {
      const want = String(name || '').replace(/^[A-Z]{6}\+/, '');
      return fontList.find(F => F.baseName === name) || fontList.find(F => F.name === want) || null;
    };
    const pieceFont = pc => {
      let F = pc.fontName ? fontByName(pc.fontName) : null;
      if (F && (F.bold !== !!pc.bold || F.italic !== !!pc.italic)) {
        const stem = famStem(F.name);
        F = fontList.find(G => G.bold === !!pc.bold && G.italic === !!pc.italic && famStem(G.name) === stem) || null;
      }
      return F;
    };
    const viewSize = g => {
      const s2 = g.show.gs,
        M = mul(mul([s2.Tfs * s2.Th, 0, 0, s2.Tfs, 0, 0], g.Tm), mul(s2.ctm, vt));
      return Math.hypot(M[2], M[3]);
    };
    const POS = new Set(['Td', 'TD', 'Tm', 'T*', 'BT', 'ET', "'", '"']);
    const showPos = new Map(shows.map((s2, i) => [s2, i]));
    const continuous = (a, b2) => {
      if (!a || !b2 || b2.op === "'" || b2.op === '"') return false;
      for (let i = a.idx + 1; i < b2.idx; i++) if (POS.has(ops[i].op)) return false;
      return true;
    };
    function faithful(b) {
      // un blocco spostato (trascinato, o la sua riga di tabella è scesa) non resta dov'era: si riscrive al posto nuovo
      if (b.moved) return null;
      const srcs = b.srcs || [];
      if (!srcs.length || !(b.pieces || []).length) return null;
      // le righe nuove (dall'impaginazione): pezzi con la stessa linea di base, da sinistra a destra
      const ps = b.pieces
          .filter(q => String(q.t || '').replace(/­/g, ''))
          .slice()
          .sort((x, y) => x.base - y.base || x.x - y.x),
        lines = [];
      for (const q of ps) {
        const L = lines[lines.length - 1];
        if (L && Math.abs(L.base - q.base) < Math.max(1.5, q.size * 0.45)) L.ps.push(q);
        else lines.push({ base: q.base, ps: [q] });
      }
      if (lines.length !== srcs.length) return null;
      const order = srcs.map((s2, i) => i).sort((x, y) => srcs[x].base - srcs[y].base),
        out = [];
      for (let k = 0; k < lines.length; k++) {
        const si = order[k],
          src = srcs[si],
          L = lines[k];
        L.ps.sort((x, y) => x.x - y.x);
        if (L.ps.some(q => q.color || q.u || q.s || q.hl)) return null;
        const glyphs = matchLine(shows, vt, src).filter(g => !claimed.has(g));
        if (!glyphs.length || glyphs.some(g => !g.show.F || !g.show.F.readable || !g.show.gs.Tfs || !g.show.gs.Th || (g.show.gs.Tr & 3) === 3)) return null;
        if (!similar(glyphs.map(g => g.uni).join(''), src.text)) return null;
        // ordine nel contenuto = ordine sulla riga
        let px = -1e9;
        for (const g of glyphs) {
          const x = apply(vt, g.p0[0], g.p0[1])[0];
          if (x < px - src.size * 0.5) return null;
          px = Math.max(px, x);
        }
        // testo nuovo della riga, con il pezzo (stile) di ogni carattere
        let text = '';
        const own = [];
        L.ps.forEach((q, i) => {
          const t = String(q.t).replace(/­/g, '');
          if (i) {
            const pv = L.ps[i - 1];
            if (q.x - (pv.x + pv.w) > Math.max(0.6, q.size * 0.1)) {
              text += ' ';
              own.push(pv);
            }
          }
          for (const ch of t) {
            text += ch;
            for (let z = 0; z < ch.length; z++) own.push(q);
          }
        });
        // tratto iniziale e finale in comune (gli spazi non contano: in molti PDF non sono caratteri ma distanze)
        const N2 = glyphs.length,
          isSp = c => c === ' ' || c === ' ';
        let gi = 0,
          j = 0;
        const keptAt = new Map();
        for (;;) {
          while (j < text.length && isSp(text[j]) && !(gi < N2 && isSp(glyphs[gi].uni))) j++;
          while (gi < N2 && glyphs[gi].uni === '') break;
          if (gi >= N2 || j > text.length) break;
          const u = nfkc(glyphs[gi].uni);
          if (!u) break;
          if (isSp(u) && !(j < text.length && isSp(text[j]))) {
            keptAt.set(glyphs[gi], Math.min(j, text.length - 1));
            gi++;
            continue;
          }
          if (nfkc(text.substr(j, u.length)) !== u) break;
          keptAt.set(glyphs[gi], j);
          gi++;
          j += u.length;
        }
        const gp = gi,
          jp = j;
        let ge = N2,
          je = text.length;
        for (;;) {
          while (je > jp && isSp(text[je - 1]) && !(ge > gp && isSp(glyphs[ge - 1].uni))) je--;
          if (ge <= gp) break;
          const u = nfkc(glyphs[ge - 1].uni);
          if (!u) break;
          if (isSp(u) && !(je > jp && isSp(text[je - 1]))) {
            keptAt.set(glyphs[ge - 1], Math.max(0, je - 1));
            ge--;
            continue;
          }
          if (je - u.length < jp || nfkc(text.substr(je - u.length, u.length)) !== u) break;
          je -= u.length;
          ge--;
          keptAt.set(glyphs[ge], je);
        }
        // stile invariato: ogni carattere rimasto ha ancora il suo carattere e il suo corpo
        for (const [g, at] of keptAt) {
          const q = own[Math.max(0, Math.min(own.length - 1, at))];
          if (!q) continue;
          const vs = viewSize(g);
          if (pieceFont(q) !== g.show.F || Math.abs(q.size - vs) > vs * 0.05 + 0.2) return null;
        }
        const mid = text.slice(jp, je),
          removed = glyphs.slice(gp, ge),
          suffix = glyphs.slice(ge),
          prefix = glyphs.slice(0, gp);
        if (!removed.length && !mid.trim()) {
          out.push({ si, keep: true, glyphs });
          continue;
        }
        // il tratto nuovo: un solo carattere/corpo, lo stesso del punto in cui entra
        const mq = [...new Set(own.slice(jp, Math.max(jp, je)))];
        let Fm = null;
        if (mid.trim()) {
          const fs = [...new Set(mq.map(pieceFont))];
          if (fs.length !== 1 || !fs[0]) return null;
          Fm = fs[0];
        }
        let anchor = null,
          where = 'before';
        if (removed.length) {
          anchor = removed[0];
          if (Fm && anchor.show.F !== Fm) return null;
        } else if (suffix.length && (!Fm || suffix[0].show.F === Fm)) anchor = suffix[0];
        else if (prefix.length && (!Fm || prefix[prefix.length - 1].show.F === Fm)) {
          anchor = prefix[prefix.length - 1];
          where = 'after';
        }
        if (!anchor) return null;
        if (Fm && mq.length) {
          const vs = viewSize(anchor);
          if (mq.some(q => Math.abs(q.size - vs) > vs * 0.05 + 0.2)) return null;
        }
        out.push({
          si,
          glyphs,
          prefix,
          removed,
          suffix,
          mid: where === 'after' && mid && !isSp(mid[0]) && prefix.length && text[jp - 1] === ' ' ? mid : mid,
          anchor,
          where,
          F: anchor.show.F,
        });
      }
      return out;
    }
    const natPlans = [];
    for (const b of blocks) {
      let fp = null;
      try {
        fp = faithful(b);
      } catch (e) {
        console.warn('modifica fedele', e);
        fp = null;
      }
      if (!fp) continue;
      const r = { removed: fp.map(x => x.si), failed: [], missing: [], local: false, native: true, faithful: true };
      result.set(b.id, r);
      b._faithful = true;
      for (const pl of fp) {
        pl.glyphs.forEach(g => claimed.add(g));
        if (!pl.keep) {
          pl.b = b;
          natPlans.push(pl);
        }
      }
    }
    for (const b of blocks) {
      if (b._faithful) continue;
      const r = { removed: [], failed: [], missing: [], local: false };
      result.set(b.id, r);
      (b.srcs || []).forEach((src, si) => {
        try {
          const glyphs = matchLine(shows, vt, src).filter(g => !claimed.has(g));
          let why = '';
          if (!glyphs.length) why = 'nessun glifo';
          else if (glyphs.some(g => !g.show.F || !g.show.F.readable || !g.show.gs.Tfs || !g.show.gs.Th)) why = 'font';
          else if (!similar(glyphs.map(g => g.uni).join(''), src.text) && glyphs.some(g => (g.show.gs.Tr & 3) !== 3)) why = 'testo diverso';
          if (why) {
            r.failed.push(si);
            return;
          }
          glyphs.forEach(g => {
            claimed.add(g);
            let m = mods.get(g.show);
            if (!m) mods.set(g.show, (m = { remove: new Set() }));
            m.remove.add(g);
          });
          const visible = glyphs.some(g => (g.show.gs.Tr & 3) !== 3);
          if (!visible) {
            r.failed.push(si);
            return;
          } // testo invisibile (OCR): si toglie, ma l'immagine sotto va coperta
          if (!firstFill.has(b.id)) firstFill.set(b.id, glyphs.find(g => (g.show.gs.Tr & 3) !== 3).show.gs.fill);
          r.removed.push(si);
        } catch (e) {
          console.warn(e);
          r.failed.push(si);
        }
      });
    }
    // font per ciascun pezzo: quello del documento (anche nella variante grassetto/corsivo, se la pagina la usa), altrimenti uno standard
    const list = fonts.keys.map(k => fonts.get(k)).filter(F => F && F.ok);
    const byName = name => {
      const want = String(name || '').replace(/^[A-Z]{6}\+/, '');
      return list.find(F => F.baseName === name) || list.find(F => F.name === want) || null;
    };
    const locals = new Map();
    const localFor = async F => {
      if (!localFont || !F) return null;
      if (locals.has(F)) return locals.get(F);
      let f = null;
      try {
        const lb = await localFont(F.name, F.fam, F.bold, F.italic);
        if (lb) {
          await librerie('fontkit');
          if (!pdfDoc.__fk) {
            pdfDoc.registerFontkit(fontkit);
            pdfDoc.__fk = true;
          }
          f = await pdfDoc.embedFont(lb, { subset: true });
        }
      } catch (err) {
        console.warn('font locale non utilizzabile', F.name, err);
      }
      locals.set(F, f);
      return f;
    };
    const stdNeeded = new Set();
    const plans = [];
    for (const pl of natPlans) {
      const F = pl.F,
        std = stdFor(F.fam, F.bold, F.italic),
        text = pl.mid;
      pl.std = std;
      pl.local = text && missingChars(text, F, false).length ? await localFor(F) : null;
      pl.runs = text ? buildRuns(text, F, std, false, pl.local) : [];
      if (pl.runs.some(r => r.kind === 'std')) stdNeeded.add(std);
      const miss = pl.runs
          .filter(r => r.kind === 'std')
          .flatMap(r => r.items.map(i => i.ch))
          .filter(c => c.trim()),
        R = result.get(pl.b.id);
      if (miss.length) R.missing.push(...miss);
      if (pl.runs.some(r => r.kind === 'local')) R.local = true;
    }
    for (const b of blocks)
      for (const p of b.pieces || []) {
        if (b._faithful) continue;
        const text = String(p.t || '').replace(/­/g, '');
        if (!text) continue;
        let F = p.fontName ? byName(p.fontName) : null;
        const bold = !!p.bold,
          italic = !!p.italic;
        if (F && (F.bold !== bold || F.italic !== italic)) {
          const stem = famStem(F.name);
          F = list.find(G => G.bold === bold && G.italic === italic && famStem(G.name) === stem) || null;
        }
        const fam = (F && F.fam) || p.fam || (p.fontName ? guessFont(p.fontName, '') : 'helv');
        const std = stdFor(fam, bold, italic);
        const local = F && missingChars(text, F, false).length ? await localFor(F) : null;
        const runs = buildRuns(text, F, std, !F, local);
        if (runs.some(r => r.kind === 'std')) stdNeeded.add(std);
        const miss = runs
          .filter(r => r.kind === 'std' && F)
          .flatMap(r => r.items.map(i => i.ch))
          .filter(c => c.trim());
        const R = result.get(b.id);
        if (miss.length) R.missing.push(...miss);
        if (runs.some(r => r.kind === 'local')) R.local = true;
        plans.push({ b, p, F, std, runs, local });
      }
    const stdKeys = new Map();
    for (const name of stdNeeded) {
      const f = await pdfDoc.embedFont(name);
      stdKeys.set(name, page.node.newFontDictionary('OfStd', f.ref).decodeText());
    }
    const localKeys = new Map();
    for (const f of locals.values()) if (f) localKeys.set(f, page.node.newFontDictionary('OfLoc', f.ref).decodeText());
    // via i glifi delle righe originali (le posizioni dei glifi che restano nella stessa istruzione non cambiano)
    const repl = new Map();
    // ruoli dei glifi nelle righe modificate in modo fedele
    const role = new Map(); // glifo → { drop } | { shift } ; ancora: { before: piano } | { after: piano }
    for (const pl of natPlans) {
      const a0 = pl.removed.length ? pl.removed[0] : null,
        a1 = pl.removed.length ? pl.removed[pl.removed.length - 1] : null;
      const dir = (() => {
        const g = pl.glyphs.find(x => Math.hypot(x.p1[0] - x.p0[0], x.p1[1] - x.p0[1]) > 1e-6) || pl.anchor;
        const l = Math.hypot(g.p1[0] - g.p0[0], g.p1[1] - g.p0[1]) || 1;
        return [(g.p1[0] - g.p0[0]) / l, (g.p1[1] - g.p0[1]) / l];
      })();
      pl.oldSpan = a0 ? (a1.p1[0] - a0.p0[0]) * dir[0] + (a1.p1[1] - a0.p0[1]) * dir[1] : 0;
      for (const g of pl.removed) role.set(g, { drop: true, pl });
      for (const g of pl.suffix) role.set(g, { shift: pl });
      const ar = role.get(pl.anchor) || {};
      ar[pl.where] = pl;
      role.set(pl.anchor, ar);
      for (const g of pl.glyphs) {
        if (!mods.has(g.show)) mods.set(g.show, { remove: new Set() });
      }
    }
    const unitOf = s2 => {
      const g = s2.els.find(e => e.code != null);
      if (!g) return 0;
      const M = mul(g.Tm, s2.gs.ctm);
      return Math.hypot(M[0], M[1]);
    };
    let carry = 0,
      prevShow = null;
    for (const s of shows) {
      const m = mods.get(s),
        cont = continuous(prevShow, s),
        startCur = cont ? carry : 0;
      prevShow = s;
      if (!m && Math.abs(startCur) < 1e-4) {
        carry = 0;
        continue;
      }
      const gs = s.gs,
        two = s.F ? s.F.twoByte : false,
        sc = unitOf(s) || 1,
        k1000 = 1000 / (gs.Tfs * gs.Th || 1);
      if (!s.F || !gs.Tfs) {
        carry = 0;
        continue;
      }
      let out = '',
        cur = startCur;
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
      const insert = pl => {
        if (!pl.runs.length) return;
        flushTJ();
        const r = emitRuns(pl.runs, s.F, gs, gs.Tfs, { std: stdKeys.get(pl.std), local: localKeys.get(pl.local) }, true);
        out += r.out;
        if (r.cur.key !== gs.font || r.cur.size !== gs.Tfs) out += `/${escName(gs.font)} ${fmt(gs.Tfs)} Tf\n`;
        cur += r.D * sc;
        pl.newSpan = r.D * sc;
      };
      const els = s.els;
      for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (el.num != null) {
          // aggiustamento tra due glifi tolti del tratto cambiato: se ne va con loro
          let a2 = i - 1,
            b2 = i + 1;
          while (a2 >= 0 && els[a2].num != null) a2--;
          while (b2 < els.length && els[b2].num != null) b2++;
          if (a2 >= 0 && b2 < els.length && role.get(els[a2])?.drop && role.get(els[b2])?.drop) {
            cur += (el.num / 1000) * gs.Tfs * gs.Th * sc;
            continue;
          }
          flushStr();
          elems.push(fmt(el.num));
          continue;
        }
        const ro = role.get(el);
        if (ro && ro.before) insert(ro.before);
        if (ro && ro.drop) {
          cur -= Math.hypot(el.p1[0] - el.p0[0], el.p1[1] - el.p0[1]);
          continue;
        }
        if (m && m.remove.has(el)) {
          flushStr();
          elems.push(fmt(-(el.w + ((gs.Tc + (!two && el.code === 32 ? gs.Tw : 0)) * 1000) / gs.Tfs)));
          continue;
        }
        // glifo che resta: dopo il tratto cambiato scorre della differenza di larghezza, altrove non si muove
        const want = ro && ro.shift ? (ro.shift.newSpan || 0) - ro.shift.oldSpan : 0;
        if (Math.abs(want - cur) > 1e-4) {
          flushStr();
          elems.push(fmt((-(want - cur) / sc) * k1000));
          cur = want;
        }
        if (two) bytesRun.push(el.code >> 8, el.code & 255);
        else bytesRun.push(el.code);
        if (ro && ro.after) insert(ro.after);
      }
      flushTJ();
      repl.set(s.idx, out);
      carry = cur;
    }
    // contenuto aggiunto: si lavora nelle coordinate della vista (y verso il basso)
    let tail = `q\n${mat(ivt)} cm\n`;
    const rect = (x, y, w, h) => `${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re f\n`;
    // coperture delle righe che non si sono potute togliere
    for (const b of blocks) {
      const R = result.get(b.id);
      for (const si of R.failed) {
        const c = b.srcs[si].cover;
        if (!c) continue;
        // ritaglio della scansione con le lettere tolte (disegnato com'è, dall'alto) oppure rettangolo del colore di fondo
        if (c.img) {
          try {
            const im = await pdfDoc.embedPng(c.img),
              nm = page.node.newXObject('OfPatch', im.ref);
            tail += `q ${fmt(c.w)} 0 0 ${fmt(-c.h)} ${fmt(c.x)} ${fmt(c.y + c.h)} cm ${nm} Do Q\n`;
            continue;
          } catch (e) {
            console.warn('ritaglio', e);
          }
        }
        tail += `${rgOp(c.color || '#FFFFFF')}\n` + rect(c.x, c.y, c.w, c.h);
      }
    }
    // bianchetto e forme messi prima del testo nuovo (in ordine di cronologia): sotto di lui
    if (under) tail += 'q\n' + under + 'Q\n';
    // evidenziatore (moltiplica, così sotto si legge quello che c'è)
    const hls = plans.filter(q => q.p.hl);
    if (hls.length) {
      let gsName = null;
      try {
        const egs = ctx.obj({ Type: 'ExtGState', BM: 'Multiply', ca: 1, CA: 1 });
        const res = page.node.Resources();
        let eg = look(ctx, res.get(N('ExtGState')));
        if (!(eg instanceof PDFDict)) {
          eg = ctx.obj({});
          res.set(N('ExtGState'), eg);
        }
        gsName = 'OfHl' + Math.random().toString(36).slice(2, 7);
        eg.set(N(gsName), ctx.register(egs));
      } catch (e) {
        console.warn(e);
      }
      tail += 'q\n' + (gsName ? `/${gsName} gs\n` : '');
      for (const q of hls) {
        const p = q.p;
        tail += `${rgOp(p.hl)}\n` + rect(p.x - 0.4, p.base - p.size * 0.86, (p.hlw ?? p.w) + 0.8, p.size * 1.12);
      }
      tail += 'Q\n';
    }
    tail += 'BT\n';
    // le parole di una stessa riga con lo stesso stile vanno in un'unica istruzione, con lo spazio vero tra l'una e l'altra
    // (così il testo si copia e si cerca normalmente) e la distanza esatta dell'impaginazione
    const colorOf = q => (q.p.color ? rgOp(q.p.color) : q.p.fill != null ? q.p.fill || '0 g' : firstFill.get(q.b.id) || '0 g');
    let prev = null,
      x = 0,
      curColor = null,
      curTc = 0,
      curTr = 0;
    for (const q of plans) {
      const { b, p, F, std, runs, local } = q;
      const color = colorOf(q);
      const gs = { font: F ? F.key : null, Tfs: p.size, Tc: p.ls || 0, Tw: 0, Th: 1 };
      const keys = { std: stdKeys.get(std), local: localKeys.get(local) };
      const same =
        prev &&
        prev.b === b &&
        Math.abs(prev.p.base - p.base) < 0.01 &&
        prev.F === F &&
        prev.std === std &&
        prev.local === local &&
        Math.abs(prev.p.size - p.size) < 0.001 &&
        colorOf(prev) === color &&
        (prev.p.ls || 0) === (p.ls || 0) &&
        !!prev.p.inv === !!p.inv &&
        p.x > x - 0.5;
      if (!same && (p.ls || 0) !== curTc) {
        tail += `${fmt(p.ls || 0)} Tc\n`;
        curTc = p.ls || 0;
      }
      if (!same && (p.inv ? 3 : 0) !== curTr) {
        tail += `${p.inv ? 3 : 0} Tr\n`;
        curTr = p.inv ? 3 : 0;
      } // testo invisibile: sopra il ritaglio della scansione, per cercare e copiare
      if (same) {
        const sp = emitRuns(buildRuns(' ', F, std, !F, local), F, gs, p.size, keys, false);
        let o = sp.out;
        x += sp.D;
        const adj = p.x - x;
        if (Math.abs(adj) > 0.001) o += `[${fmt((-adj * 1000) / p.size)}] TJ\n`;
        tail += o;
        x = p.x;
      } else {
        // cambia lo stile a metà riga: lo spazio tra le due parole resta un carattere vero
        if (prev && prev.b === b && Math.abs(prev.p.base - p.base) < 0.01 && p.x - x > p.size * 0.12) {
          const pgs = { font: prev.F ? prev.F.key : null, Tfs: prev.p.size, Tc: curTc, Tw: 0, Th: 1 };
          tail += emitRuns(
            buildRuns(' ', prev.F, prev.std, !prev.F, prev.local),
            prev.F,
            pgs,
            prev.p.size,
            { std: stdKeys.get(prev.std), local: localKeys.get(prev.local) },
            false,
          ).out;
        }
        if (color !== curColor) {
          tail += color + '\n';
          curColor = color;
        }
        tail += `${mat([1, 0, 0, -1, p.x, p.base])} Tm\n`;
        x = p.x;
      }
      const r = emitRuns(runs, F, gs, p.size, keys, false);
      tail += r.out;
      x += r.D;
      result.get(b.id).native = true;
      prev = q;
    }
    tail += 'ET\n';
    // sottolineato e barrato
    for (const q of plans) {
      const p = q.p;
      if (!p.u && !p.s) continue;
      const color = p.color ? rgOp(p.color) : p.fill != null ? p.fill || '0 g' : firstFill.get(q.b.id) || '0 g';
      const th = Math.max(0.4, p.size * 0.055),
        w = p.uw ?? p.w;
      tail += color + '\n';
      if (p.u) tail += rect(p.x, p.base + p.size * 0.11, w, th);
      if (p.s) tail += rect(p.x, p.base - p.size * 0.28, w, th);
    }
    tail += 'Q\n';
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
    pieces.forEach(x => (len += x.length));
    const out = new Uint8Array(len);
    let o = 0;
    pieces.forEach(x => {
      out.set(x, o);
      o += x.length;
    });
    page.node.set(N('Contents'), ctx.obj([ctx.register(ctx.flateStream(out))]));
    for (const F of fonts.cache.values()) if (F) patchFont(ctx, F);
    return result;
  }

  /* ---------- linee di una tabella tolte dal contenuto della pagina ----------
     Quando una tabella del PDF diventa modificabile (Modifica › Tabella) la sua griglia si ridisegna: le linee vecchie
     (tratti sottili e contorni dentro il riquadro della tabella) si tolgono dal contenuto, il resto della pagina —
     testo, riempimenti colorati, immagini — resta com'è. rects: riquadri delle tabelle nelle coordinate dell'editor. */
  function removeLines(pdfDoc, pageIndex, vt, rects) {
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
            contorno = /^[Ss]$/.test(o.op);
          if (dentro && (sottile || contorno || (hasRe && o.op === 'n'))) {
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
  function cropPage(pdfDoc, pageIndex, vt, r) {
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
    if (an instanceof PDFArray) {
      const keep = [];
      for (const ref of an.asArray()) {
        const d = look(ctx, ref),
          rc = d instanceof PDFDict ? arr(ctx, d.get(N('Rect')))?.map(num) : null;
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

  return {
    cropPage,
    removeLines,
    glyphUni,
    ENCODINGS: { WinAnsiEncoding: WIN, MacRomanEncoding: MAC, StandardEncoding: STDENC },
    parseContent,
    pageContent,
    pageFonts,
    interpret,
    makeFont,
    parseTT,
    streamBytes,
    collectUsage,
    applyEdits,
    applyBlocks,
    matchLine,
    latin1,
    asciiBytes,
    look,
    num,
    nm,
    arr,
    mul,
    apply,
    inv,
    fmt,
  };
});

const famHidden = id => FAM_OF[id] && FAM_OF[id].head !== id;

function toolCard(id) {
  const t = TOOLS[id];
  const card = h(
    'a',
    {
      class: 'tool-card',
      href: urlFor(id),
      draggable: 'false',
      style: { '--hue': t.hue },
      onclick: e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        Flow.go(id);
      },
    },
    h('span', { class: 'led', 'aria-hidden': 'true' }),
    h('div', { class: 't-ic' }, ic(t.icon, 24)),
    h('div', { class: 't-text' }, h('h3', {}, t.title), h('p', { title: t.desc }, SHORT_DESC[id] || t.desc)),
    h('span', { class: 't-go' }, ic('arrow', 18)),
    h('span', { class: 't-drop', 'aria-hidden': 'true' }, ic('upload', 26), h('b', {}, 'Rilascia qui'), h('span', {}, 'per aprirlo con ' + t.title)),
  );
  dropOpens(card, id);
  return card;
}

/* ---------- professione e animazioni: chiesti solo al primo avvio, si cambiano dal menu ☰ ----------
   La professione mette in cima gli strumenti di quel lavoro e riordina le categorie; nessuno strumento sparisce. */
const UNIVERSAL = ['comprimi', 'unisci', 'dividi', 'modifica', 'immagini', 'word', 'ocr', 'conta'];

/* le schede degli strumenti in home: prima i preferiti, poi gli altri gruppi (senza ripetere i preferiti) */
function homeTools() {
  const favs = typeof Favs !== 'undefined' ? Favs.list() : [];
  const grid = ids =>
    h(
      'div',
      { class: 'tools' + (ids.length === 6 ? ' c3' : '') + (ids.length === 1 ? ' solo' : '') },
      ids.map(id => starWrap(toolCard(id), id)),
    );
  const out = [h('div', { class: 'home-sub' }, h('span', {}, favs.length ? 'I tuoi strumenti' : 'Oppure parti da uno strumento'))];
  if (favs.length)
    out.push(
      h(
        'section',
        { class: 'tool-group favs' },
        h(
          'div',
          { class: 'group-t' },
          h('h2', { class: 'group-h' }, ic('star', 15), 'Preferiti'),
          h('span', { class: 'group-sub' }, 'Tocca la stellina per toglierli'),
        ),
        grid(favs),
      ),
    );
  else
    out.push(
      h(
        'p',
        { class: 'fav-hint' },
        ic('star-o', 15),
        h(
          'span',
          {},
          'Tocca la ',
          h('b', {}, 'stellina'),
          ' in alto su una scheda: quello strumento va tra i preferiti, sempre in cima qui, nella barra e nella ricerca.',
        ),
      ),
    );
  GROUPS.forEach(([label, ids, sub]) => {
    const rest = ids.filter(id => !favs.includes(id));
    if (!rest.length) return;
    out.push(
      h(
        'section',
        { class: 'tool-group' + (label === FISCAL_GROUP ? ' fiscal' : '') },
        h(
          'div',
          { class: 'group-t' },
          h('h2', { class: 'group-h' }, label === FISCAL_GROUP ? ic('seal', 15) : null, label),
          sub ? h('span', { class: 'group-sub' }, sub) : null,
        ),
        grid(rest),
      ),
    );
  });
  return out;
}
