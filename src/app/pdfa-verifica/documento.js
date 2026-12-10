import { Dict, Ref, Stream, latin1, nv } from '../pdfa-verifica.js';
import { Lexer, WS, a85, ahx, inflate, lzw, predict, rl } from './lettura.js';
/* Verifica PDF/A: il documento (xref, oggetti, pagine), i limiti della norma, i profili ICC */
/* ---------- il documento ---------- */
export function parse(b, issue) {
  const D = { b, xref: new Map(), cache: new Map(), trailers: [], objStms: new Map(), lexical: [], issue };
  const lim = (D.lim = makeLimits(D));
  const rawLex = p => new Lexer(b, p, lim);
  // fine del file e startxref
  const tail = latin1(b, Math.max(0, b.length - 2048));
  const sx = tail.lastIndexOf('startxref');
  let start = -1;
  if (sx >= 0) {
    const m = /startxref\s+(\d+)/.exec(tail.slice(sx));
    if (m) start = +m[1];
  }
  const seen = new Set();
  const readXref = (off, depth = 0) => {
    if (off < 0 || off >= b.length || seen.has(off) || depth > 50) return false;
    seen.add(off);
    let p = off;
    while (p < b.length && WS[b[p]]) p++;
    if (b[p] === 120 && latin1(b, p, p + 4) === 'xref') return readTable(p, depth);
    return readXrefStream(p, depth);
  };
  function readTable(p, depth) {
    const sec = { off: p, kind: 'table' };
    p += 4;
    // dopo «xref» un solo fine riga
    let q = p,
      eol = 0;
    if (b[q] === 13) {
      q++;
      eol++;
    }
    if (b[q] === 10) {
      q++;
      eol++;
    }
    if (!eol || (eol === 2 && b[p] !== 13)) sec.badEol = true;
    if (WS[b[q]]) sec.badEol = true;
    p = q;
    for (;;) {
      // intestazione della sottosezione: «primo numero»
      let e = p;
      while (e < b.length && b[e] !== 10 && b[e] !== 13) e++;
      const line = latin1(b, p, e);
      if (/^\s*trailer/.test(line) || !line.trim()) {
        if (!line.trim()) {
          p = e + 1;
          if (p >= b.length) break;
          continue;
        }
        break;
      }
      const m = /^(\d+)(\s+)(\d+)(\s*)$/.exec(line);
      if (!m) {
        if (/^\s*\d+\s+\d+/.test(line)) sec.badHeader = true;
        else break;
      }
      if (m && m[2] !== ' ') sec.badHeader = true;
      const first = m ? +m[1] : +line.trim().split(/\s+/)[0],
        count = m ? +m[3] : +line.trim().split(/\s+/)[1];
      p = e;
      if (b[p] === 13) p++;
      if (b[p] === 10) p++;
      for (let k = 0; k < count; k++) {
        let le = p;
        while (le < b.length && b[le] !== 10 && b[le] !== 13) le++;
        const ent = latin1(b, p, le).trim();
        p = le;
        if (b[p] === 13) p++;
        if (b[p] === 10) p++;
        if (!ent) {
          k--;
          if (p >= b.length) break;
          continue;
        }
        const mm = /^(\d+)\s+(\d+)\s+([nf])/.exec(ent);
        if (!mm) continue;
        const num = first + k;
        if (!D.xref.has(num)) D.xref.set(num, mm[3] === 'n' ? { t: 1, off: +mm[1], g: +mm[2] } : { t: 0 });
      }
    }
    // il trailer
    const ti = latin1(b, p, Math.min(b.length, p + 200)).indexOf('trailer');
    if (ti < 0) {
      D.sections.push(sec);
      return true;
    }
    const L = rawLex(p + ti + 7),
      tr = L.obj();
    sec.trailer = tr instanceof Dict ? tr : new Dict();
    D.sections.push(sec);
    D.trailers.push(sec.trailer);
    if (sec.trailer.has('XRefStm')) readXref(sec.trailer.get('XRefStm'), depth + 1);
    if (sec.trailer.has('Prev')) readXref(sec.trailer.get('Prev'), depth + 1);
    return true;
  }
  function readXrefStream(p, depth) {
    const o = readIndirect(p, null);
    if (!o || !(o.v instanceof Stream) || nv(o.v.get('Type')) !== 'XRef') return false;
    const s = o.v,
      d = s.dict,
      sec = { off: p, kind: 'stream', trailer: d };
    D.sections.push(sec);
    D.trailers.push(d);
    D.hasXrefStream = true;
    const W = d.get('W'),
      size = d.get('Size') || 0;
    const idx = Array.isArray(d.get('Index')) ? d.get('Index') : [0, size];
    const data = decode(s);
    if (Array.isArray(W) && W.length >= 3) {
      const [w0, w1, w2] = W,
        rec = w0 + w1 + w2;
      let pos = 0;
      const rd = w => {
        let v = 0;
        for (let i = 0; i < w; i++) v = v * 256 + (data[pos++] || 0);
        return v;
      };
      for (let i = 0; i + 1 < idx.length; i += 2)
        for (let k = 0; k < idx[i + 1]; k++) {
          if (pos + rec > data.length) break;
          const t = w0 ? rd(w0) : 1,
            f2 = rd(w1),
            f3 = rd(w2),
            num = idx[i] + k;
          if (D.xref.has(num)) continue;
          if (t === 1) D.xref.set(num, { t: 1, off: f2, g: f3 });
          else if (t === 2) D.xref.set(num, { t: 2, stm: f2, i: f3 });
          else D.xref.set(num, { t: 0 });
        }
    }
    if (d.has('Prev')) readXref(d.get('Prev'), depth + 1);
    return true;
  }
  // ricostruzione: tutti gli «n g obj» del file
  function rebuild() {
    const s = latin1(b),
      re = /(\d+)[ \t\r\n\f\0]+(\d+)[ \t\r\n\f\0]+obj\b/g;
    let m;
    while ((m = re.exec(s))) D.xref.set(+m[1], { t: 1, off: m.index, g: +m[2] });
    let t = s.lastIndexOf('trailer');
    while (t >= 0) {
      const tr = rawLex(t + 7).obj();
      if (tr instanceof Dict && tr.has('Root')) {
        D.trailers.unshift(tr);
        break;
      }
      t = s.lastIndexOf('trailer', t - 1);
    }
    if (!D.trailers.length)
      for (const [n] of D.xref) {
        const o = D.get(n);
        if (o instanceof Dict && nv(o.get('Type')) === 'Catalog') {
          const tr = new Dict();
          tr.m.set('Root', new Ref(n, 0));
          D.trailers.unshift(tr);
          break;
        }
      }
  }
  // un oggetto indiretto all'inizio di p: «n g obj … endobj»; controlla anche gli spazi
  function readIndirect(p, num) {
    let s0 = p;
    while (s0 < b.length && WS[b[s0]]) s0++;
    const L = rawLex(s0);
    const t1 = L.tok();
    if (!t1 || !t1.int) return null;
    const a = L.p;
    const t2 = L.tok();
    if (!t2 || !t2.int) return null;
    const bpos = L.p;
    const t3 = L.tok();
    if (!t3 || t3.kw !== 'obj') return null;
    const sp = { ok: true };
    // «n g obj»: un solo spazio tra i numeri e prima di obj; fine riga prima del numero e dopo obj
    if (!(b[a] === 32 || WS[b[a]]) || WS[b[a + 1]]) sp.ok = false;
    if (WS[b[bpos + 1]] && !(bpos + 1 < L.p - 3)) {
    }
    const objKw = L.p - 3;
    if (objKw - bpos !== 1) sp.ok = false;
    if (s0 > 0 && b[s0 - 1] !== 10 && b[s0 - 1] !== 13) sp.ok = false;
    if (!(b[L.p] === 10 || b[L.p] === 13)) sp.ok = false;
    let v = L.obj();
    const save = L.p;
    const t = L.tok();
    if (t && t.kw === 'stream') {
      const d = v instanceof Dict ? v : new Dict();
      let q = L.p;
      const st = { crlf: true, eolEnd: true };
      if (b[q] === 13 && b[q + 1] === 10) q += 2;
      else if (b[q] === 10) q += 1;
      else {
        st.crlf = false;
        if (b[q] === 13) q++;
      }
      const start = q;
      let len = d.get('Length');
      if (len instanceof Ref) {
        const lo = D.get(len.n);
        len = typeof lo === 'number' ? lo : null;
      }
      let end = -1,
        real = null;
      const endKw = i => b[i] === 101 && latin1(b, i, i + 9) === 'endstream';
      if (typeof len === 'number' && len >= 0 && start + len <= b.length) {
        let i = start + len,
          eol = 0;
        if (b[i] === 13) {
          i++;
          eol++;
        }
        if (b[i] === 10) {
          i++;
          eol++;
        }
        if (endKw(i)) {
          end = start + len;
          real = len;
          if (!eol) st.eolEnd = false;
        }
      }
      if (end < 0) {
        // cerca «endstream»
        let i = start;
        const lim2 = b.length - 9;
        while (i < lim2 && !endKw(i)) i++;
        let e = i;
        if (b[e - 1] === 10) e--;
        if (b[e - 1] === 13) e--;
        if (e === i) st.eolEnd = false;
        end = e;
        real = e - start;
        L.p = i;
      } else L.p = end;
      const s = new Stream(d, b.subarray(start, end), num != null ? new Ref(num, t2.num) : null);
      s._doc = D;
      s.lenOk = typeof len === 'number' && len === real;
      s.real = real;
      s.lenDecl = len;
      s.kw = st;
      s.at = start;
      v = s;
      const t4 = L.tok(); // endstream
      if (t4 && t4.kw === 'endstream') {
      }
    } else L.p = save;
    // «endobj» preceduto e seguito da un fine riga
    const before = L.p;
    const te = L.tok();
    if (te && te.kw === 'endobj') {
      const kwPos = L.p - 6;
      let j = kwPos - 1;
      if (!(b[j] === 10 || b[j] === 13)) sp.ok = false;
      if (L.p < b.length && !(b[L.p] === 10 || b[L.p] === 13)) sp.ok = false;
    } else {
      L.p = before;
      sp.ok = false;
      sp.noEnd = true;
    }
    return { v, num: t1.num, gen: t2.num, sp };
  }
  D.readIndirect = readIndirect;
  D.get = num => {
    if (D.cache.has(num)) return D.cache.get(num);
    D.cache.set(num, null);
    const e = D.xref.get(num);
    let v = null;
    try {
      if (e && e.t === 1) {
        const r = readIndirect(e.off, num);
        if (r && r.num === num) {
          v = r.v;
          D.lexical.push({ num, sp: r.sp });
        } else {
          // offset sbagliato: si cerca l'oggetto nel file
          const s = latin1(b);
          const m = new RegExp(`(^|[^0-9])${num}\\s+\\d+\\s+obj\\b`).exec(s);
          if (m) {
            const r2 = readIndirect(m.index + m[1].length, num);
            if (r2) {
              v = r2.v;
              D.lexical.push({ num, sp: r2.sp });
            }
          }
          D.badOffsets = true;
        }
      } else if (e && e.t === 2) v = fromObjStm(e.stm, e.i, num);
    } catch (err) {
      v = null;
    }
    D.cache.set(num, v);
    return v;
  };
  function fromObjStm(sn, idx, num) {
    let os = D.objStms.get(sn);
    if (!os) {
      const s = D.get(sn);
      if (!(s instanceof Stream)) return null;
      const data = decode(s),
        n = s.get('N') || 0,
        first = s.get('First') || 0;
      const L = new Lexer(data, 0, lim),
        offs = [];
      for (let i = 0; i < n; i++) {
        const a = L.tok(),
          c = L.tok();
        offs.push([a.num, c.num]);
      }
      os = { data, first, offs };
      D.objStms.set(sn, os);
    }
    const o = os.offs[idx];
    if (!o || o[0] !== num) {
      const k = os.offs.findIndex(x => x[0] === num);
      if (k < 0) return null;
      return new Lexer(os.data, os.first + os.offs[k][1], lim).obj();
    }
    return new Lexer(os.data, os.first + o[1], lim).obj();
  }
  D.R = o => {
    let k = 0;
    while (o instanceof Ref && k++ < 20) o = D.get(o.n);
    return o;
  };
  D.sections = [];
  let ok = start >= 0 && readXref(start);
  if (!ok || !D.trailers.length || !D.trailers.some(t => t.has('Root'))) {
    D.rebuilt = true;
    rebuild();
  }
  D.trailer = D.trailers[0] || new Dict();
  return D;
}

export function decode(s) {
  if (!(s instanceof Stream)) return new Uint8Array(0);
  if (s._dec !== undefined) return s._dec;
  let data = s.data;
  const D = s._doc;
  let f = s.get('Filter'),
    p = s.get('DecodeParms');
  const R = D ? D.R : x => x;
  f = R(f);
  p = R(p);
  const fl = Array.isArray(f) ? f.map(R) : f ? [f] : [],
    pl = Array.isArray(p) ? p.map(R) : [p];
  try {
    fl.forEach((x, i) => {
      const n = nv(x),
        parms = pl[i];
      if (n === 'FlateDecode' || n === 'Fl') data = predict(inflate(data), parms);
      else if (n === 'ASCIIHexDecode' || n === 'AHx') data = ahx(data);
      else if (n === 'ASCII85Decode' || n === 'A85') data = a85(data);
      else if (n === 'RunLengthDecode' || n === 'RL') data = rl(data);
      else if (n === 'LZWDecode' || n === 'LZW') data = predict(lzw(data, parms instanceof Dict && parms.get('EarlyChange') === 0 ? 0 : 1), parms);
      else throw { stop: true };
    });
  } catch (e) {
    if (!e.stop) data = new Uint8Array(0);
  }
  s._dec = data;
  return data;
}

/* ---------- limiti della norma (contati mentre si legge) ---------- */
function makeLimits(D) {
  const L = { part: 1, hits: {}, where: null };
  // per ogni regola: i primi valori trovati e le pagine dove compaiono
  const hit = (k, d) => {
    const a = (L.hits[k] ||= []);
    if (a.length < 3 || (L.where && !a.some(x => x.w === L.where) && a.length < 50)) a.push({ v: d, w: L.where });
  };
  L.int = v => {
    if (v > 2147483647 || v < -2147483648) hit('int', v);
  };
  L.real = v => {
    if (L.part === 1 ? Math.abs(v) > 32767 : Math.abs(v) > 3.403e38) hit('real', v);
    if (L.part > 1 && v !== 0 && Math.abs(v) < 1.175e-38) hit('realSmall', v);
  };
  L.str = (len, hex, cnt, bad) => {
    if (L.part === 1 ? len > 65535 : len > 32767) hit('str', len);
    if (hex && cnt % 2) hit('hexOdd', cnt);
    if (hex && bad) hit('hexBad', 1);
  };
  L.name = len => {
    if (len > 127) hit('name', len);
  };
  L.arr = n => {
    if (L.part === 1 && n > 8191) hit('arr', n);
  };
  L.dict = n => {
    if (L.part === 1 && n > 4095) hit('dict', n);
  };
  return L;
}

/* ---------- profili ICC ---------- */
export function iccHeader(bytes) {
  if (!bytes || bytes.length < 128) return null;
  const s4 = o => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  return {
    size: ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0,
    ver: bytes[8] + (bytes[9] >> 4) / 10,
    cls: s4(12),
    cs: s4(16),
    sig: s4(36),
  };
}

/* ---------- XML minimo (per XMP) ---------- */
export function parseXML(text) {
  let i = 0;
  const n = text.length;
  const root = { name: '#doc', kids: [], attrs: {}, ns: {} };
  const stack = [root];
  const ent = s =>
    s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) =>
      e[0] === '#'
        ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
        : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()],
    );
  while (i < n) {
    const lt = text.indexOf('<', i);
    if (lt < 0) {
      const t = text.slice(i);
      if (t.trim()) stack[stack.length - 1].kids.push({ text: ent(t) });
      break;
    }
    if (lt > i) {
      const t = text.slice(i, lt);
      if (/&(?!(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);)/i.test(t)) throw new Error('entità non valida');
      stack[stack.length - 1].kids.push({ text: ent(t) });
    }
    if (text.startsWith('<?', lt)) {
      const e = text.indexOf('?>', lt);
      if (e < 0) throw new Error('PI');
      stack[stack.length - 1].kids.push({ pi: text.slice(lt + 2, e) });
      i = e + 2;
      continue;
    }
    if (text.startsWith('<!' + '--', lt)) {
      const e = text.indexOf('-->', lt);
      if (e < 0) throw new Error('commento');
      i = e + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const e = text.indexOf(']]>', lt);
      if (e < 0) throw new Error('CDATA');
      stack[stack.length - 1].kids.push({ text: text.slice(lt + 9, e) });
      i = e + 3;
      continue;
    }
    if (text.startsWith('<!', lt)) {
      const e = text.indexOf('>', lt);
      i = e + 1;
      continue;
    }
    if (text[lt + 1] === '/') {
      const e = text.indexOf('>', lt);
      const nm = text.slice(lt + 2, e).trim();
      const top = stack.pop();
      if (!top || top.name !== nm) throw new Error('chiusura non corrispondente: ' + nm);
      i = e + 1;
      continue;
    }
    // apertura
    const m = /^<([A-Za-z_][\w.:-]*)/.exec(text.slice(lt, lt + 200));
    if (!m) throw new Error('tag');
    let j = lt + m[0].length;
    const attrs = {};
    for (;;) {
      while (/\s/.test(text[j])) j++;
      if (text[j] === '>' || text.startsWith('/>', j)) break;
      const am = /^([A-Za-z_][\w.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/.exec(text.slice(j, j + 4000));
      if (!am) throw new Error('attributo');
      if (attrs[am[1]] !== undefined) throw new Error('attributo doppio');
      attrs[am[1]] = ent(am[3] ?? am[4]);
      j += am[0].length;
    }
    const self = text.startsWith('/>', j);
    const parent = stack[stack.length - 1];
    const el = { name: m[1], attrs, kids: [], ns: Object.assign({}, parent.ns), parent };
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'xmlns') el.ns[''] = v;
      else if (k.startsWith('xmlns:')) el.ns[k.slice(6)] = v;
    }
    parent.kids.push(el);
    if (!self) stack.push(el);
    i = j + (self ? 2 : 1);
  }
  if (stack.length !== 1) throw new Error('elementi non chiusi');
  return root;
}

export const qn = (el, name = el.name) => {
  const k = name.indexOf(':');
  const pfx = k >= 0 ? name.slice(0, k) : '';
  return { ns: k >= 0 || el.ns[''] ? el.ns[pfx] : '', local: k >= 0 ? name.slice(k + 1) : name, pfx };
};

export const kidsEl = el => el.kids.filter(k => k.name);

export const textOf = el =>
  el.kids
    .filter(k => k.text != null)
    .map(k => k.text)
    .join('');
