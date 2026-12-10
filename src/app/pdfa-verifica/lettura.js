import { pako } from '../librerie.js';
import { Dict, Name, Ref, Str, latin1 } from '../pdfa-verifica.js';
/* Verifica PDF/A: lettura del file byte per byte (lexer) e filtri degli stream */
/* ---------- lettura (lexer) ---------- */
export const WS = new Uint8Array(256);

for (const c of [0, 9, 10, 12, 13, 32]) WS[c] = 1;

const DL = new Uint8Array(256);

for (const c of '()<>[]{}/%') DL[c.charCodeAt(0)] = 1;

export const HEXV = new Int8Array(256).fill(-1);

for (let i = 0; i < 16; i++) {
  HEXV['0123456789abcdef'.charCodeAt(i)] = i;
  HEXV['0123456789ABCDEF'.charCodeAt(i)] = i;
}

export const EOFT = { eof: true };

export class Lexer {
  constructor(b, p = 0, lim = null) {
    this.b = b;
    this.p = p;
    this.lim = lim;
    this.n = b.length;
  }
  ws() {
    const b = this.b,
      n = this.n;
    for (;;) {
      while (this.p < n && WS[b[this.p]]) this.p++;
      if (this.p < n && b[this.p] === 37) {
        while (this.p < n && b[this.p] !== 10 && b[this.p] !== 13) this.p++;
        continue;
      }
      return;
    }
  }
  // un token: numero, nome, stringa, parola chiave o delimitatore
  tok() {
    this.ws();
    const b = this.b,
      n = this.n;
    if (this.p >= n) return EOFT;
    const c = b[this.p];
    if (c === 47) return this.name();
    if (c === 40) return this.lit();
    if (c === 60) {
      if (b[this.p + 1] === 60) {
        this.p += 2;
        return '<<';
      }
      return this.hex();
    }
    if (c === 62) {
      if (b[this.p + 1] === 62) {
        this.p += 2;
        return '>>';
      }
      this.p++;
      return '>';
    }
    if (c === 91 || c === 93 || c === 123 || c === 125) {
      this.p++;
      return String.fromCharCode(c);
    }
    if (c === 41) {
      this.p++;
      return ')';
    }
    const s = this.p;
    while (this.p < n && !WS[b[this.p]] && !DL[b[this.p]]) this.p++;
    if (this.p === s) {
      this.p++;
      return String.fromCharCode(c);
    }
    const t = latin1(b, s, this.p);
    if (/^[+-]?\d+$/.test(t)) {
      const v = parseInt(t, 10);
      this.lim?.int(v);
      return { num: v, int: true };
    }
    if (/^[+-]?(\d+\.\d*|\.\d+)$/.test(t)) {
      const v = parseFloat(t);
      this.lim?.real(v);
      return { num: v, int: false };
    }
    if (/^[+-]?[\d.]+$/.test(t) || /^[+-]+[\d.]*$/.test(t)) return { num: 0, int: false, bad: true };
    return { kw: t };
  }
  name() {
    const b = this.b,
      n = this.n;
    this.p++;
    const out = [];
    while (this.p < n && !WS[b[this.p]] && !DL[b[this.p]]) {
      const c = b[this.p];
      if (c === 35 && HEXV[b[this.p + 1]] >= 0 && HEXV[b[this.p + 2]] >= 0) {
        out.push(HEXV[b[this.p + 1]] * 16 + HEXV[b[this.p + 2]]);
        this.p += 3;
      } else {
        out.push(c);
        this.p++;
      }
    }
    const u = Uint8Array.from(out);
    this.lim?.name(u.length);
    const nm = new Name(latin1(u), u.length);
    nm.bytes = u;
    return nm;
  }
  lit() {
    const b = this.b,
      n = this.n;
    this.p++;
    let depth = 1;
    const out = [];
    while (this.p < n) {
      let c = b[this.p++];
      if (c === 92) {
        c = b[this.p++];
        if (c === 110) out.push(10);
        else if (c === 114) out.push(13);
        else if (c === 116) out.push(9);
        else if (c === 98) out.push(8);
        else if (c === 102) out.push(12);
        else if (c >= 48 && c <= 55) {
          let v = c - 48;
          for (let k = 0; k < 2 && b[this.p] >= 48 && b[this.p] <= 55; k++) v = v * 8 + b[this.p++] - 48;
          out.push(v & 255);
        } else if (c === 13) {
          if (b[this.p] === 10) this.p++;
        } else if (c === 10) {
        } else out.push(c);
      } else if (c === 40) {
        depth++;
        out.push(c);
      } else if (c === 41) {
        if (--depth === 0) break;
        out.push(c);
      } else out.push(c);
    }
    const s = new Str(Uint8Array.from(out), false);
    this.lim?.str(s.b.length, false);
    return s;
  }
  hex() {
    const b = this.b,
      n = this.n;
    this.p++;
    const out = [];
    let cnt = 0,
      bad = false,
      hi = -1;
    while (this.p < n && b[this.p] !== 62) {
      const c = b[this.p++];
      if (WS[c]) continue;
      cnt++;
      const v = HEXV[c];
      if (v < 0) {
        bad = true;
        continue;
      }
      if (hi < 0) hi = v;
      else {
        out.push(hi * 16 + v);
        hi = -1;
      }
    }
    this.p++;
    if (hi >= 0) out.push(hi * 16);
    const s = new Str(Uint8Array.from(out), true);
    s.hexCount = cnt;
    s.hexBad = bad;
    this.lim?.str(s.b.length, true, cnt, bad);
    return s;
  }
  // un oggetto intero (con array, dizionari e riferimenti)
  obj(t = this.tok(), depth = 0) {
    if (t === EOFT) return undefined;
    if (depth > 200) throw new Error('annidamento eccessivo');
    if (t === '[') {
      const a = [];
      for (;;) {
        const x = this.tok();
        if (x === ']' || x === EOFT) break;
        if (x && x.kw && (x.kw === 'endobj' || x.kw === 'stream')) {
          this.p -= x.kw.length;
          break;
        }
        a.push(this.obj(x, depth + 1));
      }
      this.lim?.arr(a.length);
      return this.refs(a);
    }
    if (t === '<<') {
      const d = new Dict();
      for (;;) {
        const k = this.tok();
        if (k === '>>' || k === EOFT) break;
        if (!(k instanceof Name)) {
          if (k && k.kw && (k.kw === 'endobj' || k.kw === 'stream')) {
            this.p -= k.kw.length;
            break;
          }
          continue;
        }
        const v = this.tok();
        if (v === '>>') {
          d.m.set(k.v, null);
          break;
        }
        d.m.set(k.v, this.obj(v, depth + 1));
        if (d.m.get(k.v) && d.m.get(k.v).pendingRef) {
        }
      }
      this.lim?.dict(d.size);
      // riferimenti «n g R» scritti come numeri consecutivi
      for (const [k, v] of d.m) if (v && v.__ref) d.m.set(k, v.__ref);
      return d;
    }
    if (t && t.num !== undefined) {
      if (t.int && t.num >= 0) {
        const save = this.p,
          t2 = this.tok();
        if (t2 && t2.int && t2.num >= 0) {
          const save2 = this.p,
            t3 = this.tok();
          if (t3 && t3.kw === 'R') return new Ref(t.num, t2.num);
          this.p = save2;
        }
        this.p = save;
      }
      return t.num;
    }
    if (t instanceof Name || t instanceof Str) return t;
    if (t && t.kw) {
      if (t.kw === 'true') return true;
      if (t.kw === 'false') return false;
      if (t.kw === 'null') return null;
      return t;
    }
    return null;
  }
  refs(a) {
    return a;
  }
}

/* ---------- filtri ---------- */
export function inflate(data) {
  try {
    return pako.inflate(data);
  } catch (e) {}
  try {
    const inf = new pako.Inflate();
    inf.push(data, false);
    if (inf.result && inf.result.length) return inf.result;
    if (inf.chunks && inf.chunks.length) {
      let n = 0;
      inf.chunks.forEach(c => (n += c.length));
      const o = new Uint8Array(n);
      let k = 0;
      inf.chunks.forEach(c => {
        o.set(c, k);
        k += c.length;
      });
      return o;
    }
  } catch (e) {}
  try {
    return pako.inflateRaw(data.subarray(2));
  } catch (e) {}
  return new Uint8Array(0);
}

export function predict(data, parms) {
  if (!(parms instanceof Dict)) return data;
  const pred = parms.get('Predictor') || 1;
  if (pred < 2) return data;
  const colors = parms.get('Colors') || 1,
    bpc = parms.get('BitsPerComponent') || 8,
    cols = parms.get('Columns') || 1;
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8)),
    row = Math.ceil((colors * bpc * cols) / 8);
  if (pred === 2) {
    const out = data.slice();
    for (let r = 0; r + row <= out.length; r += row) for (let i = bpp; i < row; i++) out[r + i] = (out[r + i] + out[r + i - bpp]) & 255;
    return out;
  }
  const rows = Math.floor(data.length / (row + 1)),
    out = new Uint8Array(rows * row);
  let prev = new Uint8Array(row);
  for (let r = 0; r < rows; r++) {
    const t = data[r * (row + 1)],
      cur = data.subarray(r * (row + 1) + 1, (r + 1) * (row + 1)),
      o = out.subarray(r * row, (r + 1) * row);
    for (let i = 0; i < row; i++) {
      const a = i >= bpp ? o[i - bpp] : 0,
        b = prev[i],
        c = i >= bpp ? prev[i - bpp] : 0;
      let v = cur[i];
      if (t === 1) v += a;
      else if (t === 2) v += b;
      else if (t === 3) v += (a + b) >> 1;
      else if (t === 4) {
        const p = a + b - c,
          pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      o[i] = v & 255;
    }
    prev = o;
  }
  return out;
}

export function a85(d) {
  const out = [];
  let t = [];
  for (let i = 0; i < d.length; i++) {
    const c = d[i];
    if (WS[c]) continue;
    if (c === 126) break;
    if (c === 122 && !t.length) {
      out.push(0, 0, 0, 0);
      continue;
    }
    t.push(c - 33);
    if (t.length === 5) {
      let v = 0;
      for (const x of t) v = v * 85 + x;
      out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
      t = [];
    }
  }
  if (t.length > 1) {
    const k = t.length;
    while (t.length < 5) t.push(84);
    let v = 0;
    for (const x of t) v = v * 85 + x;
    const bs = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    out.push(...bs.slice(0, k - 1));
  }
  return Uint8Array.from(out);
}

export function ahx(d) {
  const out = [];
  let hi = -1;
  for (const c of d) {
    if (c === 62) break;
    const v = HEXV[c];
    if (v < 0) continue;
    if (hi < 0) hi = v;
    else {
      out.push(hi * 16 + v);
      hi = -1;
    }
  }
  if (hi >= 0) out.push(hi * 16);
  return Uint8Array.from(out);
}

export function rl(d) {
  const out = [];
  for (let i = 0; i < d.length;) {
    const l = d[i++];
    if (l === 128) break;
    if (l < 128) {
      for (let k = 0; k <= l && i < d.length; k++) out.push(d[i++]);
    } else {
      const v = d[i++];
      for (let k = 0; k < 257 - l; k++) out.push(v);
    }
  }
  return Uint8Array.from(out);
}

export function lzw(d, early = 1) {
  const out = [];
  let dict = [],
    bits = 9,
    bitbuf = 0,
    nb = 0,
    prev = null;
  const reset = () => {
    dict = [];
    for (let i = 0; i < 256; i++) dict.push([i]);
    dict.push(null, null);
    bits = 9;
  };
  reset();
  for (let i = 0; i < d.length; i++) {
    bitbuf = (bitbuf << 8) | d[i];
    nb += 8;
    while (nb >= bits) {
      const code = (bitbuf >> (nb - bits)) & ((1 << bits) - 1);
      nb -= bits;
      if (code === 256) {
        reset();
        prev = null;
        continue;
      }
      if (code === 257) return Uint8Array.from(out);
      let e = dict[code];
      if (!e) {
        if (!prev) return Uint8Array.from(out);
        e = prev.concat(prev[0]);
      }
      out.push(...e);
      if (prev) dict.push(prev.concat(e[0]));
      prev = e;
      if (dict.length + early >= 1 << bits && bits < 12) bits++;
    }
  }
  return Uint8Array.from(out);
}

export const FILTERS = new Set([
  'ASCIIHexDecode',
  'ASCII85Decode',
  'FlateDecode',
  'RunLengthDecode',
  'CCITTFaxDecode',
  'JBIG2Decode',
  'DCTDecode',
  'JPXDecode',
  'LZWDecode',
  'Crypt',
]);
