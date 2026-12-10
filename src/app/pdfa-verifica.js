import { librerie } from './librerie.js';
import { decode, iccHeader, kidsEl, parse, qn, textOf } from './pdfa-verifica/documento.js';
import { ENC, PREDEF_CMAPS, STD14, cmapOrdering, parseCFF, parseCMap, parseT1, parseTT, predefRanges, uniOfName } from './pdfa-verifica/font.js';
import { EOFT, FILTERS, Lexer, WS } from './pdfa-verifica/lettura.js';
import { ACT1, ACT2, ANN1, ANN2, BMS, CAT, NAMED, OPS, RI, RULES, STD_STRUCT } from './pdfa-verifica/regole.js';
import { NS, PREDEF, SIMPLE, readXmp } from './pdfa-verifica/xmp.js';
/* =====================================================================
   Verifica PDF/A (ISO 19005-1, -2, -3; livelli A, B, U)
   Un lettore PDF proprio, byte per byte: le regole della norma riguardano anche come è scritto il file
   (intestazione, xref, spazi, lunghezze degli stream), cose che le librerie normali correggono senza dirlo.
   Le regole seguono i profili di validazione di veraPDF (il validatore di riferimento della PDF Association)
   e sono state tarate sul suo corpus di prova.
   ===================================================================== */
/* ---------- oggetti ---------- */
export class Name {
  constructor(v, len) {
    this.v = v;
    this.len = len;
  }
  toString() {
    return '/' + this.v;
  }
}
export class Ref {
  constructor(n, g) {
    this.n = n;
    this.g = g;
  }
  toString() {
    return `${this.n} ${this.g} R`;
  }
}
export class Str {
  constructor(b, hex) {
    this.b = b;
    this.hex = hex;
  }
  get s() {
    return latin1(this.b);
  }
}
export class Dict {
  constructor() {
    this.m = new Map();
  }
  get(k) {
    return this.m.get(k);
  }
  has(k) {
    return this.m.has(k);
  }
  get size() {
    return this.m.size;
  }
  keys() {
    return [...this.m.keys()];
  }
}
export class Stream {
  constructor(dict, data, ref) {
    this.dict = dict;
    this.data = data;
    this.ref = ref;
    this._dec = undefined;
  }
  get(k) {
    return this.dict.get(k);
  }
  has(k) {
    return this.dict.has(k);
  }
}
class Op {
  constructor(op, args) {
    this.op = op;
    this.args = args;
  }
}
export const latin1 = (b, s = 0, e = b.length) => {
  let out = '';
  for (let i = s; i < e; i += 8192) out += String.fromCharCode.apply(null, b.subarray(i, Math.min(e, i + 8192)));
  return out;
};
const isName = (o, v) => o instanceof Name && (v === undefined || o.v === v);
export const nv = o => (o instanceof Name ? o.v : null);

// legge la dichiarazione PDF/A senza verificare (per riconoscere subito i file)
function claim(bytes) {
  try {
    const D = parse(bytes, () => {});
    const root = D.R(D.trailer.get('Root'));
    const ms = root instanceof Dict ? D.R(root.get('Metadata')) : null;
    if (!(ms instanceof Stream)) return null;
    ms._doc = D;
    const x = readXmp(decode(ms));
    return x.ok && x.part ? { part: x.part, level: (x.conf || 'B').toUpperCase() } : null;
  } catch (e) {
    return null;
  }
}

async function check(bytes, opts = {}) {
  await librerie('pako'); // per i flussi compressi
  const issues = new Map();
  let part = opts.part || null,
    level = opts.level || null;
  let declared = null,
    pages = [];
  const efSeen = new Set(),
    afSet = new Set();
  const nameOfFs = fs => {
    const v = R(fs.get('UF')) || R(fs.get('F'));
    return v instanceof Str ? textStr(v) : null;
  };
  const customTypes = new Map();
  const add = (key, detail, where) => {
    let it = issues.get(key);
    if (!it) {
      it = { key, n: 0, details: [], pages: new Set() };
      issues.set(key, it);
    }
    it.n++;
    if (detail != null && it.details.length < 5 && !it.details.includes(String(detail))) it.details.push(String(detail));
    if (where) it.pages.add(where);
  };
  const yieldNow = typeof opts.yield === 'function' ? opts.yield : () => null;
  let D;
  try {
    D = parse(bytes, add);
  } catch (e) {
    return finish({ fatal: 'Il file non è un PDF leggibile.' });
  }
  const R = D.R;
  for (const o of D.cache.values()) if (o instanceof Stream) o._doc = D;
  const root = R(D.trailer.get('Root'));
  if (!(root instanceof Dict)) return finish({ fatal: 'Il file non ha un catalogo leggibile.' });
  // la dichiarazione nei metadati
  const metaS = R(root.get('Metadata'));
  let X = null;
  if (metaS instanceof Stream) {
    metaS._doc = D;
    X = readXmp(decode(metaS));
  }
  declared = X && X.ok && X.part ? { part: X.part, level: (X.conf || '').toUpperCase() } : null;
  if (!part) part = declared && [1, 2, 3].includes(declared.part) ? declared.part : 1;
  if (!level) level = declared && ['A', 'B', 'U'].includes(declared.level) && !(part === 1 && declared.level === 'U') ? declared.level : 'B';
  D.lim.part = part;
  const P1 = part === 1,
    P2 = !P1;
  const unicodeLevel = level === 'U' || level === 'A';

  /* --- struttura del file --- */
  {
    const head = latin1(bytes, 0, Math.min(bytes.length, 64));
    const eol = head.search(/[\r\n]/);
    const line = eol >= 0 ? head.slice(0, eol) : head;
    if (P1 ? !/^%PDF-\d\.\d/.test(line) : !/^%PDF-1\.[0-7]$/.test(line)) add('header', line.slice(0, 12));
    let p = eol;
    if (bytes[p] === 13) p++;
    if (bytes[p] === 10) p++;
    if (!(bytes[p] === 37 && bytes[p + 1] > 127 && bytes[p + 2] > 127 && bytes[p + 3] > 127 && bytes[p + 4] > 127)) add('headerBin');
    // dopo l'ultimo %%EOF al massimo un fine riga
    const tail = latin1(bytes, Math.max(0, bytes.length - 1100));
    const k = tail.lastIndexOf('%%EOF');
    if (k < 0) add('postEof', 'manca %%EOF');
    else {
      const after = tail.slice(k + 5);
      if (!(after === '' || after === '\n' || after === '\r' || after === '\r\n')) add('postEof', `${after.length} byte`);
    }
    // ID nell'ultimo trailer (o nel primo, se il file è linearizzato)
    const first = D.xref.size ? null : null;
    const lin = (() => {
      const m = /^\s*(\d+)\s+\d+\s+obj/.exec(latin1(bytes, p, Math.min(bytes.length, p + 200)).replace(/^%[^\r\n]*[\r\n]+/, ''));
      if (!m) return null;
      const o = D.get(+m[1]);
      return o instanceof Dict && o.has('Linearized') ? o : null;
    })();
    const sorted = D.sections.slice().sort((a, b) => a.off - b.off);
    const firstTr = sorted.length ? sorted[0].trailer : null;
    const lastTr = sorted.length ? sorted[sorted.length - 1].trailer : D.trailers[0];
    const idOf = t => {
      const v = t && R(t.get('ID'));
      return Array.isArray(v) && v.length === 2 && v.map(R).every(x => x instanceof Str && x.b.length > 0) ? v : null;
    };
    if (lin) {
      const a = idOf(firstTr),
        b2 = idOf(lastTr);
      if (!a) add('noId');
      else if (P1 && b2 && a.map(x => latin1(R(x).b)).join('|') !== b2.map(x => latin1(R(x).b)).join('|')) add('linId');
    } else if (!idOf(lastTr)) add('noId');
    if (D.trailers.some(t => t.has('Encrypt'))) add('encrypt');
    for (const s of D.sections) {
      if (s.kind === 'table') {
        if (s.badEol) add('xrefEol');
        if (P1 && s.badHeader) add('xrefHead');
      }
    }
    if (P1 && D.hasXrefStream) add('xrefStream');
  }
  // tutti gli oggetti: limiti, stringhe, stream, spazi
  let nObj = 0;
  for (const [num, e] of D.xref) {
    if (e.t === 0) continue;
    nObj++;
    const o = D.get(num);
    if (o instanceof Stream) o._doc = D;
    if (nObj % 2000 === 0) await yieldNow();
  }
  if (nObj > 8388607) add('nObj', nObj);
  for (const l of D.lexical) if (!l.sp.ok) add('objSpacing', `oggetto ${l.num}`);
  for (const [num] of D.xref) {
    const o = D.cache.get(num);
    if (!(o instanceof Stream)) continue;
    if (D.xref.get(num).t === 1) {
      if (!o.lenOk) add('streamLen', `oggetto ${num}: dichiarati ${o.lenDecl ?? '—'} byte, reali ${o.real}`);
      if (!o.kw.crlf || !o.kw.eolEnd) add('streamKw', `oggetto ${num}`);
    }
    if (o.has('F') || o.has('FFilter') || o.has('FDecodeParms')) add('streamF', `oggetto ${num}`);
    const f = R(o.get('Filter'));
    const fl = Array.isArray(f) ? f.map(R) : f ? [f] : [];
    const dp = R(o.get('DecodeParms'));
    const dpl = Array.isArray(dp) ? dp.map(R) : [dp];
    fl.forEach((x, i) => {
      const n = nv(x);
      if (n === 'LZWDecode') add('lzw', `oggetto ${num}`);
      else if (P2 && (!FILTERS.has(n) || (n === 'Crypt' && !(dpl[i] instanceof Dict && nv(dpl[i].get('Name')) === 'Identity'))))
        add('lzw', `oggetto ${num}: ${n}`);
    });
  }
  for (const [k, list] of Object.entries(D.lim.hits)) if (RULES[k]) list.forEach(x => add(k, x.v, x.w));
  const resetLim = () => {
    D.lim.hits = {};
  };
  resetLim();
  await yieldNow();

  /* --- OutputIntent --- */
  let gOutputCS = null;
  {
    const ois = R(root.get('OutputIntents'));
    const list = Array.isArray(ois) ? ois.map(R).filter(x => x instanceof Dict) : [];
    const profRefs = new Set();
    for (const oi of list) {
      const s = nv(R(oi.get('S')));
      const dop = oi.get('DestOutputProfile');
      if (dop) profRefs.add(dop instanceof Ref ? dop.n + ' ' + dop.g : 'direct');
      if (P2 && s === 'GTS_PDFX' && oi.has('DestOutputProfileRef')) add('oiRef');
      if (s !== 'GTS_PDFA1') continue;
      const ps = R(dop);
      if (!(ps instanceof Stream)) {
        add('oiProfile', 'profilo mancante');
        continue;
      }
      ps._doc = D;
      const h = iccHeader(decode(ps));
      const maxV = P1 ? 3 : 5;
      if (!h || !['prtr', 'mntr'].includes(h.cls) || !['RGB ', 'CMYK', 'GRAY'].includes(h.cs) || h.ver >= maxV)
        add('oiProfile', h ? `${h.cls.trim()} ${h.cs.trim()} v${h.ver}` : 'profilo illeggibile');
      else if (!gOutputCS) gOutputCS = h.cs;
      if (h && !gOutputCS && ['RGB ', 'CMYK', 'GRAY'].includes(h.cs)) gOutputCS = null;
    }
    const withProf = list.filter(oi => oi.has('DestOutputProfile'));
    if (withProf.length > 1 && profRefs.size > 1) add('oiSame');
  }

  /* --- catalogo --- */
  if (P1 && root.has('OCProperties')) add('oc');
  if (root.has('AA')) add('catAA');
  if (P2 && root.has('NeedsRendering') && R(root.get('NeedsRendering')) !== false) add('needsRend');
  if (P2 && root.has('Requirements')) add('requirements');
  const names = R(root.get('Names'));
  if (names instanceof Dict) {
    if (P1 && names.has('EmbeddedFiles')) add('embeddedFiles');
    if (P2 && names.has('AlternatePresentations')) add('altPres');
  }
  const perms = R(root.get('Perms'));
  if (P2 && perms instanceof Dict) {
    const extra = perms.keys().filter(k => k !== 'UR3' && k !== 'DocMDP');
    if (extra.length) add('perms', extra.join(', '));
    if (perms.has('DocMDP')) {
      const sig = R(perms.get('DocMDP'));
      const refs = sig instanceof Dict ? R(sig.get('Reference')) : null;
      (Array.isArray(refs) ? refs.map(R) : []).forEach(r => {
        if (r instanceof Dict && ['DigestLocation', 'DigestMethod', 'DigestValue'].some(k => r.has(k))) add('sigRef');
      });
    }
  }
  // livelli (PDF/A-2)
  if (P2) {
    const ocp = R(root.get('OCProperties'));
    if (ocp instanceof Dict) {
      const cfgArr = R(ocp.get('Configs'));
      const cfgs = [R(ocp.get('D')), ...(Array.isArray(cfgArr) ? cfgArr.map(R) : [])].filter(x => x instanceof Dict);
      const seenN = new Set();
      const ocgs = R(ocp.get('OCGs')) || [];
      const ocgSet = new Set((Array.isArray(ocgs) ? ocgs : []).map(x => (x instanceof Ref ? x.n : x)));
      for (const c of cfgs) {
        const nmv = R(c.get('Name'));
        const nmS = nmv instanceof Str ? textStr(nmv) : null;
        if (!nmS) add('ocName');
        else {
          if (seenN.has(nmS)) add('ocDup', nmS);
          seenN.add(nmS);
        }
        if (c.has('AS')) add('ocAS');
        const ord = R(c.get('Order'));
        if (Array.isArray(ord)) {
          const inOrd = new Set();
          const walkO = a =>
            a.forEach(x => {
              const v = R(x);
              if (Array.isArray(v)) walkO(v);
              else if (x instanceof Ref) inOrd.add(x.n);
            });
          walkO(ord);
          if ([...ocgSet].some(n => !inOrd.has(n))) add('ocOrder');
        }
      }
    }
  }
  // azioni del documento
  const actionSeen = new Set();
  const checkAction = (a, where, depth = 0) => {
    a = R(a);
    if (!(a instanceof Dict) || actionSeen.has(a) || depth > 30) return;
    actionSeen.add(a);
    const s = nv(R(a.get('S')));
    if (!(P1 ? ACT1 : ACT2).has(s)) add('action', s || 'sconosciuta', where);
    if (s === 'Named' && !NAMED.has(nv(R(a.get('N'))))) add('namedAction', nv(R(a.get('N'))), where);
    const nx = R(a.get('Next'));
    if (Array.isArray(nx)) nx.forEach(x => checkAction(x, where, depth + 1));
    else if (nx) checkAction(nx, where, depth + 1);
  };
  const oa = R(root.get('OpenAction'));
  if (oa instanceof Dict) checkAction(oa);
  // segnalibri
  {
    const ol = R(root.get('Outlines'));
    const seenO = new Set();
    const walkOl = (it, d = 0) => {
      let n = 0;
      while (it instanceof Dict && !seenO.has(it) && d < 50 && n++ < 100000) {
        seenO.add(it);
        if (it.has('A')) checkAction(it.get('A'));
        walkOl(R(it.get('First')), d + 1);
        it = R(it.get('Next'));
      }
    };
    if (ol instanceof Dict) walkOl(R(ol.get('First')));
  }

  /* --- pagine --- */
  {
    const seenP = new Set();
    const walkP = (n, inh, d = 0) => {
      n = R(n);
      if (!(n instanceof Dict) || seenP.has(n) || d > 64) return;
      seenP.add(n);
      const I = { Resources: n.get('Resources') ?? inh.Resources, MediaBox: n.get('MediaBox') ?? inh.MediaBox, CropBox: n.get('CropBox') ?? inh.CropBox };
      const kids = R(n.get('Kids'));
      if (nv(R(n.get('Type'))) === 'Pages' || (Array.isArray(kids) && !n.has('Contents') && nv(R(n.get('Type'))) !== 'Page')) {
        (Array.isArray(kids) ? kids : []).forEach(k => walkP(k, I, d + 1));
      } else pages.push({ dict: n, ...I });
    };
    walkP(root.get('Pages'), {});
  }

  // stato condiviso per la verifica del contenuto
  const used = { rgb: new Set(), cmyk: new Set(), gray: new Set() };
  const fonts = new Map(); // dizionario del font → uso
  const seenX = new Set(),
    seenGS = new Set(),
    seenCS = new Set(),
    seenPat = new Set(),
    seenSh = new Set();
  const sepDefs = new Map();
  let pageTransp = false,
    pageNo = 0;
  const where = () => pageNo || null;
  const resGet = (res, cat, key) => {
    res = R(res);
    if (!(res instanceof Dict)) return undefined;
    const c = R(res.get(cat));
    return c instanceof Dict ? c.get(key) : undefined;
  };
  const hasDefault = (res, n) => res && resGet(res, 'ColorSpace', n) !== undefined;
  const devUse = (k, res) => {
    const def = { rgb: 'DefaultRGB', cmyk: 'DefaultCMYK', gray: 'DefaultGray' }[k];
    if (hasDefault(res, def)) {
      checkCS(resGet(res, 'ColorSpace', def), res);
      return;
    }
    used[k].add(where() || 0);
  };
  function checkICC(s) {
    s = R(s);
    if (!(s instanceof Stream)) return;
    if (seenCS.has(s)) return s._icc;
    seenCS.add(s);
    s._doc = D;
    const h = iccHeader(decode(s)),
      N = R(s.get('N'));
    s._icc = h;
    const maxV = P1 ? 3 : 5;
    if (!h || !['prtr', 'mntr', 'scnr', 'spac'].includes(h.cls) || !['RGB ', 'CMYK', 'GRAY', 'Lab '].includes(h.cs) || h.ver >= maxV)
      add('iccIn', h ? `${h.cls.trim()} ${h.cs.trim()} v${h.ver}` : 'profilo illeggibile', where());
    else if (!((N === 1 && h.cs === 'GRAY') || (N === 3 && (h.cs === 'RGB ' || h.cs === 'Lab ')) || (N === 4 && h.cs === 'CMYK')))
      add('iccN', `N=${N}, profilo ${h.cs.trim()}`, where());
    return h;
  }
  const gst = { op: false, OP: false, opm: 0, iccCmyk: false };
  function checkCS(cs, res, depth = 0) {
    cs = R(cs);
    if (depth > 10 || cs == null) return null;
    if (cs instanceof Name) {
      const n = cs.v;
      if (n === 'DeviceRGB' || n === 'RGB') return (devUse('rgb', res), 'rgb');
      if (n === 'DeviceCMYK' || n === 'CMYK') return (devUse('cmyk', res), 'cmyk');
      if (n === 'DeviceGray' || n === 'G') return (devUse('gray', res), 'gray');
      if (n === 'Pattern') return 'pattern';
      const r = resGet(res, 'ColorSpace', n);
      if (r !== undefined) return checkCS(r, res, depth + 1);
      return null;
    }
    if (!Array.isArray(cs) || !cs.length) return null;
    const k = nv(R(cs[0]));
    if (k === 'ICCBased') {
      const h = checkICC(cs[1]);
      return h && h.cs === 'CMYK' ? 'iccCmyk' : 'icc';
    }
    if (k === 'Indexed' || k === 'I') {
      checkCS(cs[1], res, depth + 1);
      return 'indexed';
    }
    if (k === 'Separation') {
      const nm = R(cs[1]);
      if (P2 && nm instanceof Name) unicodeName(nm);
      checkCS(cs[2], res, depth + 1);
      if (P2 && nm instanceof Name && nm.v !== 'All' && nm.v !== 'None') {
        const sig = sigOf(cs[2]) + '|' + sigOf(cs[3]);
        const prev = sepDefs.get(nm.v);
        if (prev && prev !== sig) add('sepConsist', nm.v);
        else sepDefs.set(nm.v, sig);
      }
      return 'sep';
    }
    if (k === 'DeviceN') {
      const nms = R(cs[1]);
      const cnt = Array.isArray(nms) ? nms.length : 0;
      if (cnt > (P1 ? 8 : 32)) add('devN', cnt);
      if (P2 && Array.isArray(nms)) nms.map(R).forEach(x => x instanceof Name && unicodeName(x));
      checkCS(cs[2], res, depth + 1);
      const attrs = R(cs[4]);
      if (P2 && Array.isArray(nms) && !(attrs instanceof Dict && R(attrs.get('Colorants')) instanceof Dict)) {
        const procN = new Set(['Cyan', 'Magenta', 'Yellow', 'Black', 'None', 'All']);
        const spots = nms.map(R).filter(x => x instanceof Name && !procN.has(x.v));
        if (spots.length) add('colorants', spots.map(x => x.v).join(', '));
      }
      if (attrs instanceof Dict) {
        const col = R(attrs.get('Colorants'));
        if (col instanceof Dict) for (const [, v] of col.m) checkCS(v, res, depth + 1);
        if (P2 && Array.isArray(nms)) {
          const proc = new Set(['Cyan', 'Magenta', 'Yellow', 'Black', 'Red', 'Green', 'Blue', 'Gray', 'None']);
          const pc = R(attrs.get('Process'));
          const pcomp = pc instanceof Dict ? R(pc.get('Components')) : null;
          const pset = new Set(Array.isArray(pcomp) ? pcomp.map(x => nv(R(x))) : []);
          for (const x of nms.map(R))
            if (x instanceof Name && !pset.has(x.v) && !proc.has(x.v) && !(col instanceof Dict && col.has(x.v))) add('colorants', x.v);
        }
      }
      return 'devn';
    }
    if (k === 'Pattern') {
      if (cs[1]) checkCS(cs[1], res, depth + 1);
      return 'pattern';
    }
    if (k === 'CalRGB' || k === 'CalGray' || k === 'Lab' || k === 'CalCMYK') return 'cal';
    if (k === 'DeviceRGB' || k === 'DeviceCMYK' || k === 'DeviceGray') return checkCS(cs[0], res, depth + 1);
    return null;
  }
  const sigOf = (o, d = 0) => {
    o = R(o);
    if (d > 8) return '';
    if (o instanceof Stream) {
      o._doc = D;
      return 'S{' + sigOf(o.dict, d + 1) + latin1(decode(o)) + '}';
    }
    if (o instanceof Dict)
      return (
        '{' +
        o
          .keys()
          .filter(k => k !== 'Length' && k !== 'Filter' && k !== 'DecodeParms')
          .sort()
          .map(k => k + ':' + sigOf(o.get(k), d + 1))
          .join(',') +
        '}'
      );
    if (Array.isArray(o)) return '[' + o.map(x => sigOf(x, d + 1)).join(',') + ']';
    if (o instanceof Name) return '/' + o.v;
    if (o instanceof Str) return '(' + latin1(o.b) + ')';
    return String(o);
  };
  function unicodeName(nm) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(nm.bytes || new Uint8Array(0));
    } catch (e) {
      add('unicodeName', nm.v);
    }
  }
  function checkRI(n) {
    if (n != null && !RI.has(n)) add('intent', n, where());
  }
  function checkGS(g, res) {
    g = R(g);
    if (!(g instanceof Dict)) return;
    const fresh = !seenGS.has(g);
    seenGS.add(g);
    const sm = R(g.get('SMask'));
    const bm = R(g.get('BM'));
    const bmn = Array.isArray(bm) ? bm.map(R).map(nv) : [nv(bm)];
    const CA = R(g.get('CA')),
      ca = R(g.get('ca'));
    const transp =
      (sm != null && !isName(sm, 'None')) ||
      (typeof CA === 'number' && CA < 1) ||
      (typeof ca === 'number' && ca < 1) ||
      bmn.some(b => b && b !== 'Normal' && b !== 'Compatible');
    if (transp) pageTransp = true;
    if (typeof g.get('OPM') === 'number') gst.opm = g.get('OPM');
    if (g.has('OP')) gst.OP = R(g.get('OP')) === true;
    if (g.has('op')) gst.op = R(g.get('op')) === true;
    else if (g.has('OP')) gst.op = gst.OP;
    if (!fresh) return;
    if (P1) {
      if (sm != null && !isName(sm, 'None')) add('smaskGs', null, where());
      if (bmn.some(b => b && b !== 'Normal' && b !== 'Compatible')) add('bm', bmn.join(','), where());
      if (typeof CA === 'number' && Math.abs(CA - 1) > 1e-6) add('ca', CA, where());
      if (typeof ca === 'number' && Math.abs(ca - 1) > 1e-6) add('caF', ca, where());
    } else {
      bmn.forEach(b => {
        if (b && !BMS.has(b)) add('bm', b, where());
      });
      if (g.has('HTP')) add('htp', null, where());
      const ht = R(g.get('HT'));
      const chkHT = (h, colorant) => {
        h = R(h);
        if (!(h instanceof Dict || h instanceof Stream)) return;
        const t = R(h.get('HalftoneType'));
        if (t !== 1 && t !== 5) add('halftone', t, where());
        if (h.has('HalftoneName')) add('htName', null, where());
        if (t === 5) {
          for (const [k, v] of (h.dict || h).m) if (k !== 'Type' && k !== 'HalftoneType' && k !== 'HalftoneName') chkHT(v, k);
        } else if (colorant !== undefined) {
          const tf = h.has('TransferFunction');
          const proc = colorant === null || ['Cyan', 'Magenta', 'Yellow', 'Black'].includes(colorant);
          if (colorant !== 'Default' && (proc ? tf : !tf)) add('htTransfer', colorant, where());
        }
      };
      if (ht) chkHT(ht, R(ht) instanceof Dict && R(R(ht).get('HalftoneType')) === 5 ? undefined : null);
      if (sm instanceof Dict) {
        const gx = R(sm.get('G'));
        if (gx instanceof Stream) checkXObject(gx, res, 1);
      }
    }
    if (g.has('TR')) add('tr', null, where());
    const tr2 = R(g.get('TR2'));
    if (tr2 != null && !isName(tr2, 'Default')) add('tr2', null, where());
    const ri = R(g.get('RI'));
    if (ri instanceof Name) checkRI(ri.v);
    const font = R(g.get('Font'));
    if (Array.isArray(font)) useFont(font[0], null, 0);
  }
  function checkFilterList(f, inline, w) {
    f = R(f);
    const fl = Array.isArray(f) ? f.map(R) : f ? [f] : [];
    const ok = new Set([
      'ASCIIHexDecode',
      'ASCII85Decode',
      'FlateDecode',
      'RunLengthDecode',
      'CCITTFaxDecode',
      'DCTDecode',
      'AHx',
      'A85',
      'Fl',
      'RL',
      'CCF',
      'DCT',
    ]);
    for (const x of fl) {
      const n = nv(x);
      if (n === 'LZWDecode' || n === 'LZW' || (P2 && !ok.has(n))) add('lzwInline', n, w);
    }
  }
  function checkImage(s, res, isInline, isSMask) {
    const d = s instanceof Stream ? s.dict : s;
    const g = k =>
      R(d.get(k)) ??
      (isInline
        ? R(d.get({ ColorSpace: 'CS', BitsPerComponent: 'BPC', ImageMask: 'IM', Interpolate: 'I', Filter: 'F', Intent: 'Intent', Decode: 'D' }[k]))
        : undefined);
    if (!isInline) {
      if (d.has('Alternates')) add('alternates', null, where());
      if (d.has('OPI')) add('opi', null, where());
    }
    if (g('Interpolate') === true) add('interpolate', null, where());
    const isMask = g('ImageMask') === true;
    const bpc = g('BitsPerComponent');
    const okB = P1 ? [1, 2, 4, 8] : [1, 2, 4, 8, 16];
    if (isMask) {
      if (bpc != null && bpc !== 1) add('maskBpc', bpc, where());
    } else if (bpc != null && !okB.includes(bpc)) add('bpc', bpc, where());
    const it = g('Intent');
    if (it instanceof Name) checkRI(it.v);
    if (!isInline) {
      const sm = R(d.get('SMask'));
      if (sm) {
        if (P1) add('smaskX', null, where());
        else {
          pageTransp = true;
          if (sm instanceof Stream) checkImage(sm, res, false, true);
        }
      }
      if (typeof R(d.get('SMaskInData')) === 'number' && R(d.get('SMaskInData')) > 0) {
        if (P1) add('smaskX', null, where());
        else pageTransp = true;
      }
      const mk = R(d.get('Mask'));
      if (mk instanceof Stream) checkImage(mk, res, false);
      const f = R(d.get('Filter'));
      const fl = Array.isArray(f) ? f.map(R).map(nv) : [nv(f)];
      if (P2 && fl.includes('JPXDecode') && s instanceof Stream) checkJpx(s.data);
    }
    if (!isMask && !isSMask) {
      const cs = g('ColorSpace');
      if (cs != null) {
        const k = checkCS(cs, res);
        if (k === 'iccCmyk') gst.iccCmyk = true;
      }
    }
  }
  function checkJpx(b) {
    try {
      let p = 0,
        nc = null,
        colr = [],
        bpcc = false,
        depth = null;
      const box = (s, e) => {
        const out = [];
        let q = s;
        while (q + 8 <= e) {
          let len = ((b[q] << 24) | (b[q + 1] << 16) | (b[q + 2] << 8) | b[q + 3]) >>> 0;
          const t = latin1(b, q + 4, q + 8);
          let h = 8;
          if (len === 1) {
            len = Number((BigInt(b[q + 12]) << 24n) | BigInt((b[q + 13] << 16) | (b[q + 14] << 8) | b[q + 15]));
            h = 16;
          } else if (len === 0) len = e - q;
          out.push({ t, s: q + h, e: q + len });
          q += len;
          if (len < 8) break;
        }
        return out;
      };
      const top = box(0, b.length);
      const jp2h = top.find(x => x.t === 'jp2h');
      if (!jp2h) return;
      for (const x of box(jp2h.s, jp2h.e)) {
        if (x.t === 'ihdr') {
          nc = (b[x.s + 8] << 8) | b[x.s + 9];
          depth = (b[x.s + 10] & 0x7f) + 1;
          if (b[x.s + 10] === 255) depth = null;
        }
        if (x.t === 'bpcc') bpcc = true;
        if (x.t === 'colr')
          colr.push({
            meth: b[x.s],
            approx: b[x.s + 2],
            enumCS: b[x.s] === 1 ? (b[x.s + 3] << 24) | (b[x.s + 4] << 16) | (b[x.s + 5] << 8) | b[x.s + 6] : null,
          });
      }
      if (nc != null && ![1, 3, 4].includes(nc)) add('jpx', `${nc} canali`, where());
      if (colr.length > 1 && colr.filter(c => c.approx === 1).length !== 1) add('jpx', 'più spazi colore', where());
      const c0 = colr.length === 1 ? colr[0] : colr.find(c => c.approx === 1);
      if (c0 && ![1, 2, 3].includes(c0.meth)) add('jpx', 'METH', where());
      if (c0 && c0.enumCS === 19) add('jpx', 'CIEJab', where());
      if (bpcc || (depth != null && (depth < 1 || depth > 38))) add('jpx', 'profondità', where());
    } catch (e) {}
  }
  function checkXObject(x, res, depth, col) {
    x = R(x);
    if (!(x instanceof Stream)) return;
    const st = nv(R(x.get('Subtype')));
    if (st === 'Image') {
      if (!seenX.has(x)) {
        seenX.add(x);
        checkImage(x, res, false);
      } else {
        if (R(x.get('SMask'))) pageTransp = true;
      }
      return;
    }
    if (st === 'PS') {
      add('psX', null, where());
      return;
    }
    if (st !== 'Form') {
      add('psX', st, where());
      return;
    }
    if (x.has('OPI')) add('opi', null, where());
    if (nv(R(x.get('Subtype2'))) === 'PS' || x.has('PS')) add('formPs', null, where());
    if (x.has('Ref')) add('refX', null, where());
    const grp = R(x.get('Group'));
    if (grp instanceof Dict && nv(R(grp.get('S'))) === 'Transparency') {
      if (P1) add('group', 'oggetto grafico', where());
      else {
        pageTransp = true;
        if (grp.has('CS')) checkCS(grp.get('CS'), res);
      }
    }
    if (seenX.has(x) && !x._transp) return;
    if (seenX.has(x)) {
      if (x._transp) pageTransp = true;
      return;
    }
    seenX.add(x);
    const own = R(x.get('Resources'));
    const before = pageTransp;
    pageTransp = false;
    walkContent(decode(x), own instanceof Dict ? own : null, depth + 1, { inheritedFrom: own instanceof Dict ? null : res, kind: 'form', col });
    x._transp = pageTransp;
    pageTransp = before || pageTransp;
  }
  function checkShading(sh, res) {
    sh = R(sh);
    const d = sh instanceof Stream ? sh.dict : sh;
    if (!(d instanceof Dict)) return;
    if (seenSh.has(d)) return;
    seenSh.add(d);
    const k = checkCS(d.get('ColorSpace'), res);
    if (k === 'iccCmyk') gst.iccCmyk = true;
  }
  function checkPattern(pat, res, depth) {
    pat = R(pat);
    const d = pat instanceof Stream ? pat.dict : pat;
    if (!(d instanceof Dict) || seenPat.has(d)) return;
    seenPat.add(d);
    const t = R(d.get('PatternType'));
    if (t === 1 && pat instanceof Stream) {
      const own = R(d.get('Resources'));
      walkContent(decode(pat), own instanceof Dict ? own : null, depth + 1, { inheritedFrom: own instanceof Dict ? null : res, kind: 'pattern' });
    } else if (t === 2) {
      checkShading(d.get('Shading'), res);
      const eg = d.get('ExtGState');
      if (eg) checkGS(eg, res);
    }
  }
  function walkType3(f, res, depth, col) {
    if (f._t3 === undefined) {
      f._t3 = { transp: false };
      const cp = R(f.get('CharProcs')),
        own = R(f.get('Resources'));
      const before = pageTransp;
      pageTransp = false;
      if (cp instanceof Dict)
        for (const [, s] of cp.m) {
          const ss = R(s);
          if (ss instanceof Stream) {
            ss._doc = D;
            walkContent(decode(ss), own instanceof Dict ? own : null, depth + 1, { kind: 'type3', inheritedFrom: own instanceof Dict ? null : res, col });
          }
        }
      f._t3.transp = pageTransp;
      pageTransp = before || pageTransp;
    } else if (f._t3.transp) pageTransp = true;
  }
  // uso di un font: codici mostrati e modo di rendering
  function useFont(f, codesBytes, mode, ctx) {
    f = R(f);
    if (!(f instanceof Dict)) return null;
    let u = fonts.get(f);
    if (!u) {
      u = { dict: f, render: new Set(), invis: new Set(), all: new Set(), pages: new Set(), pua: false };
      fonts.set(f, u);
    }
    if (where()) u.pages.add(where());
    if (codesBytes) {
      const codes = splitCodes(f, codesBytes);
      for (const c of codes) {
        u.all.add(c);
        if (mode === 3) u.invis.add(c);
        else u.render.add(c);
        if (ctx && ctx.actual) {
          (u.withActual ||= new Set()).add(c);
        }
      }
    }
    return u;
  }
  const cmapCache = new Map();
  function fontCMap(f) {
    if (cmapCache.has(f)) return cmapCache.get(f);
    let r = null;
    const enc = R(f.get('Encoding'));
    if (enc instanceof Stream) {
      enc._doc = D;
      r = parseCMap(decode(enc));
    }
    cmapCache.set(f, r);
    return r;
  }
  function splitCodes(f, b) {
    const st = nv(R(f.get('Subtype')));
    if (st !== 'Type0') return [...b];
    const enc = R(f.get('Encoding'));
    const cm = enc instanceof Stream ? fontCMap(f) : null;
    const um = enc instanceof Stream ? R(enc.get('UseCMap')) : null;
    const ranges = cm && cm.ranges.length ? cm.ranges : predefRanges(enc instanceof Name ? enc.v : (um instanceof Name ? um.v : null) || cm?.usecmap);
    if (ranges) {
      const out = [];
      for (let i = 0; i < b.length;) {
        let done = false;
        for (let len = 1; len <= 4 && !done; len++) {
          if (i + len > b.length) break;
          let v = 0;
          for (let k = 0; k < len; k++) v = v * 256 + b[i + k];
          if (ranges.some(r => r.len === len && v >= r.lo && v <= r.hi)) {
            out.push(v);
            i += len;
            done = true;
          }
        }
        if (!done) {
          out.push(b[i]);
          i++;
        }
      }
      return out;
    }
    const out = [];
    for (let i = 0; i + 1 < b.length; i += 2) out.push((b[i] << 8) | b[i + 1]);
    if (b.length % 2) out.push(-1 - b[b.length - 1]);
    return out;
  }
  // il contenuto: operatori, risorse usate, colori, testo
  function walkContent(bytes, res, depth, ctx = {}) {
    if (depth > 30) return;
    res = R(res);
    const resD = res || R(ctx.inheritedFrom) || null;
    const L = new Lexer(bytes, 0, D.lim);
    let args = [],
      q = 0,
      font = null,
      mode = 0;
    const stack = [];
    // colore corrente: impostato o no (se no, si dipinge con il grigio del dispositivo), ICC CMYK, sovrastampa
    let col = Object.assign({ fill: false, stroke: false, fIcc: false, sIcc: false }, ctx.col || {});
    const fillUse = () => {
      if (!col.fill) {
        devUse('gray', resD);
        col.fill = true;
      }
      if (P2 && col.fIcc && gst.op && gst.opm === 1) add('opm', null, where());
    };
    const strokeUse = () => {
      if (!col.stroke) {
        devUse('gray', resD);
        col.stroke = true;
      }
      if (P2 && col.sIcc && gst.OP && gst.opm === 1) add('opm', null, where());
    };
    const mc = [];
    const inh = [];
    const getRes = (cat, n) => {
      const v = resGet(res, cat, n);
      if (v === undefined && ctx.inheritedFrom) {
        const v2 = resGet(ctx.inheritedFrom, cat, n);
        if (v2 !== undefined) inh.push(n);
        return v2;
      }
      return v;
    };
    let guard = 0;
    for (;;) {
      if (++guard > 5e6) break;
      let t;
      try {
        t = L.tok();
      } catch (e) {
        break;
      }
      if (t === EOFT) break;
      if (t && t.kw !== undefined) {
        const op = t.kw;
        if (op === 'BI') {
          // immagine in linea: dizionario fino a ID, poi i dati fino a EI
          const d = new Dict();
          for (;;) {
            const k = L.tok();
            if (k === EOFT || (k && k.kw === 'ID')) break;
            if (k instanceof Name) d.m.set(k.v, L.obj());
          }
          let j = L.p + 1;
          const b = bytes;
          while (j < b.length - 1) {
            if (b[j] === 69 && b[j + 1] === 73 && WS[b[j - 1]] && (j + 2 >= b.length || WS[b[j + 2]])) break;
            j++;
          }
          L.p = j + 2;
          checkFilterList(d.get('F') ?? d.get('Filter'), true, where());
          const csv = d.get('CS') ?? d.get('ColorSpace');
          if (csv instanceof Name && !['G', 'RGB', 'CMYK', 'I', 'DeviceGray', 'DeviceRGB', 'DeviceCMYK', 'Indexed'].includes(csv.v))
            d.m.set('CS', getRes('ColorSpace', csv.v) ?? csv);
          if (R(d.get('IM') ?? d.get('ImageMask')) === true) fillUse();
          checkImage(d, resD, true);
          args = [];
          continue;
        }
        if (!OPS.has(op)) {
          if (op !== 'true' && op !== 'false' && op !== 'null') {
            add('undefOp', op, where());
            args = [];
            continue;
          }
          args.push(op === 'true');
          continue;
        }
        const a0 = args[0],
          nm0 = a0 instanceof Name ? a0.v : null;
        switch (op) {
          case 'q':
            q++;
            if (q > 28) add('qNest', q, where());
            stack.push({ font, mode, opm: gst.opm, OP: gst.OP, op: gst.op, col: { ...col } });
            break;
          case 'Q':
            if (q > 0) q--;
            {
              const s = stack.pop();
              if (s) {
                font = s.font;
                mode = s.mode;
                gst.opm = s.opm;
                gst.OP = s.OP;
                gst.op = s.op;
                col = s.col;
              }
            }
            break;
          case 'rg':
            devUse('rgb', resD);
            col.fill = true;
            col.fIcc = false;
            break;
          case 'RG':
            devUse('rgb', resD);
            col.stroke = true;
            col.sIcc = false;
            break;
          case 'g':
            devUse('gray', resD);
            col.fill = true;
            col.fIcc = false;
            break;
          case 'G':
            devUse('gray', resD);
            col.stroke = true;
            col.sIcc = false;
            break;
          case 'k':
            devUse('cmyk', resD);
            col.fill = true;
            col.fIcc = false;
            break;
          case 'K':
            devUse('cmyk', resD);
            col.stroke = true;
            col.sIcc = false;
            break;
          case 'cs':
          case 'CS':
            if (nm0) {
              const v = ['DeviceRGB', 'DeviceCMYK', 'DeviceGray', 'Pattern'].includes(nm0) ? a0 : getRes('ColorSpace', nm0);
              const k = checkCS(v ?? a0, resD);
              if (op === 'cs') {
                col.fill = true;
                col.fIcc = k === 'iccCmyk';
              } else {
                col.stroke = true;
                col.sIcc = k === 'iccCmyk';
              }
            }
            break;
          case 'sc':
          case 'scn':
          case 'SC':
          case 'SCN': {
            const fill = op === 'sc' || op === 'scn';
            if (fill ? !col.fill : !col.stroke) {
              devUse('gray', resD);
              if (fill) col.fill = true;
              else col.stroke = true;
            }
            const last = args[args.length - 1];
            if (last instanceof Name) {
              const p = getRes('Pattern', last.v);
              if (p) checkPattern(p, resD, depth);
            }
            break;
          }
          case 'f':
          case 'F':
          case 'f*':
            fillUse();
            break;
          case 'S':
          case 's':
            strokeUse();
            break;
          case 'B':
          case 'B*':
          case 'b':
          case 'b*':
            fillUse();
            strokeUse();
            break;
          case 'gs':
            if (nm0) {
              const g = getRes('ExtGState', nm0);
              if (g !== undefined) checkGS(g, resD);
            }
            break;
          case 'ri':
            if (nm0) checkRI(nm0);
            break;
          case 'sh':
            if (nm0) {
              const s = getRes('Shading', nm0);
              if (s) checkShading(s, resD);
            }
            break;
          case 'Do':
            if (nm0) {
              const x = R(getRes('XObject', nm0));
              if (x instanceof Stream && nv(R(x.get('Subtype'))) === 'Image' && R(x.get('ImageMask')) === true) fillUse();
              if (x) checkXObject(x, resD, depth, col);
            }
            break;
          case 'Tf':
            if (nm0) {
              font = getRes('Font', nm0) ?? null;
              useFont(font, null, mode);
            }
            break;
          case 'Tr':
            if (typeof a0 === 'number') mode = a0;
            break;
          case 'Tj':
          case "'":
          case '"':
          case 'TJ': {
            if (!font) break;
            if ([0, 2, 4, 6].includes(mode)) fillUse();
            if ([1, 2, 5, 6].includes(mode)) strokeUse();
            {
              const fd = R(font);
              if (fd instanceof Dict && nv(R(fd.get('Subtype'))) === 'Type3') walkType3(fd, resD, depth, col);
            }
            const items = op === 'TJ' ? (Array.isArray(a0) ? a0 : []) : [args[args.length - 1]];
            const actual = mc.some(m => m.actual);
            for (const it of items) if (it instanceof Str) useFont(font, it.b, mode, { actual });
            break;
          }
          case 'BDC':
          case 'DP': {
            const pr = args[1];
            let pd = pr instanceof Name ? getRes('Properties', pr.v) : pr;
            pd = R(pd);
            if (op === 'BDC') {
              const mcid = pd instanceof Dict ? R(pd.get('MCID')) : null;
              mc.push({ actual: pd instanceof Dict && (pd.has('ActualText') || (typeof mcid === 'number' && !!mcidActual.get(curPage)?.has(mcid))) });
            }
            if (level === 'A' && pd instanceof Dict) {
              const lg = R(pd.get('Lang'));
              if (lg instanceof Str) checkLang(textStr(lg));
            }
            if (P1 && nm0 === 'OC') add('oc', null, where());
            break;
          }
          case 'BMC':
            mc.push({ actual: false });
            break;
          case 'EMC':
            mc.pop();
            break;
        }
        args = [];
        continue;
      }
      // operando
      L.p = L.p;
      let v;
      if (t === '[' || t === '<<') {
        try {
          v = L.obj(t);
        } catch (e) {
          v = null;
        }
      } else if (t && t.num !== undefined) v = t.num;
      else if (t instanceof Name || t instanceof Str) v = t;
      else v = null;
      args.push(v);
      if (args.length > 64) args.shift();
    }
    if (inh.length && P2) add('inheritRes', [...new Set(inh)].slice(0, 5).join(', '), where());
  }

  {
    const collectAF = d => {
      const af = R(d && d.get && d.get('AF'));
      if (Array.isArray(af))
        af.forEach(x => {
          const v = R(x);
          if (v instanceof Dict) afSet.add(v);
        });
    };
    collectAF(root);
    pages.forEach(p => collectAF(p.dict));
    for (const [n] of D.xref) {
      const o = D.cache.get(n);
      if (o instanceof Dict && o.has('AF')) collectAF(o);
      if (o instanceof Stream && o.has('AF')) collectAF(o.dict);
    }
  }
  // livello A: contenuti marcati che nella struttura hanno un testo alternativo (ActualText)
  const mcidActual = new Map();
  let curPage = null;
  if (level === 'A') {
    const str = R(root.get('StructTreeRoot'));
    const seenSE = new Set();
    const mark = (pg, mcid) => {
      if (!(pg instanceof Dict) || typeof mcid !== 'number') return;
      let st = mcidActual.get(pg);
      if (!st) mcidActual.set(pg, (st = new Set()));
      st.add(mcid);
    };
    const walkSE = (k, pg, act, d = 0) => {
      if (d > 300) return;
      const kr = R(k);
      if (typeof kr === 'number') {
        if (act) mark(pg, kr);
        return;
      }
      if (Array.isArray(kr)) {
        kr.forEach(x => walkSE(x, pg, act, d + 1));
        return;
      }
      if (!(kr instanceof Dict) || seenSE.has(kr)) return;
      seenSE.add(kr);
      const t = nv(R(kr.get('Type')));
      if (t === 'MCR') {
        if (act) mark(R(kr.get('Pg')) || pg, R(kr.get('MCID')));
        return;
      }
      if (t === 'OBJR') return;
      walkSE(kr.get('K'), R(kr.get('Pg')) || pg, act || kr.has('ActualText'), d + 1);
    };
    if (str instanceof Dict) walkSE(str.get('K'), null, false);
  }
  const pageList = pages.slice(0, 5000);
  let annotSeen = new Set();
  for (const [i, pg] of pageList.entries()) {
    pageNo = i + 1;
    pageTransp = false;
    D.lim.where = where();
    const pd = pg.dict;
    curPage = pd;
    if (P2) {
      for (const k of ['MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox']) {
        const v = R(k === 'MediaBox' ? pg.MediaBox : k === 'CropBox' ? pg.CropBox : pd.get(k));
        if (!Array.isArray(v) || v.length < 4) continue;
        const [a, b, c, d] = v.map(R).map(Number);
        const w = Math.abs(c - a),
          h = Math.abs(d - b);
        if (w < 3 || h < 3 || w > 14400 || h > 14400) add('pageBox', `${k} ${Math.round(w)}×${Math.round(h)}`, where());
      }
      if (pd.has('AA')) add('pageAA', null, where());
    }
    {
      const aa = R(pd.get('AA'));
      if (aa instanceof Dict) for (const [, v] of aa.m) checkAction(v, where());
      if (pd.has('PresSteps')) add('presSteps', null, where());
    }
    const res = R(pg.Resources);
    const grp = R(pd.get('Group'));
    if (grp instanceof Dict && nv(R(grp.get('S'))) === 'Transparency') {
      if (P1) add('group', 'pagina', where());
      else if (grp.has('CS')) checkCS(grp.get('CS'), res);
    }
    const cont = R(pd.get('Contents'));
    const parts = Array.isArray(cont) ? cont.map(R) : [cont];
    const chunks = parts
      .filter(s => s instanceof Stream)
      .map(s => {
        s._doc = D;
        return decode(s);
      });
    let tot = 0;
    chunks.forEach(c => (tot += c.length + 1));
    const all = new Uint8Array(tot);
    let o = 0;
    chunks.forEach(c => {
      all.set(c, o);
      o += c.length;
      all[o++] = 10;
    });
    walkContent(all, pd.has('Resources') ? res : null, 0, { kind: 'page', inheritedFrom: pd.has('Resources') ? null : res });
    // annotazioni
    const annots = R(pd.get('Annots'));
    for (const ar of Array.isArray(annots) ? annots : []) {
      const a = R(ar);
      if (!(a instanceof Dict) || annotSeen.has(a)) continue;
      annotSeen.add(a);
      checkAnnot(a, res);
    }
    if (P2 && pageTransp && !gOutputCS && !(grp instanceof Dict && grp.has('CS'))) add('transpCS', null, where());
    if (i % 20 === 19) await yieldNow();
  }
  pageNo = 0;
  D.lim.where = null;

  function checkAnnot(a, res) {
    const st = nv(R(a.get('Subtype')));
    if (!(P1 ? ANN1 : ANN2).has(st)) add('annotType', st || '?', where());
    const F = R(a.get('F'));
    if (P1) {
      const CA = R(a.get('CA'));
      if (typeof CA === 'number' && CA !== 1) add('annotCA', CA, where());
      if (typeof F !== 'number' || (F & 4) !== 4 || F & 1 || F & 2 || F & 32) add('annotF', st, where());
      if ((a.has('C') || a.has('IC')) && gOutputCS !== 'RGB ') add('annotC', st, where());
    } else {
      if (st !== 'Popup' && F == null) add('annotF', st, where());
      if (typeof F === 'number' && (F & 1 || F & 2 || (F & 4) !== 4 || F & 32 || F & 256)) add('annotFlags', st, where());
      const rect = R(a.get('Rect'));
      const rr = Array.isArray(rect) ? rect.map(R).map(Number) : null;
      const zero = rr && rr[0] === rr[2] && rr[1] === rr[3];
      if (!zero && st !== 'Popup' && st !== 'Link' && !a.has('AP')) add('annotAP', st, where());
      const CA = R(a.get('CA'));
      if (typeof CA === 'number' && CA < 1) pageTransp = true;
    }
    const ap = R(a.get('AP'));
    if (ap instanceof Dict) {
      if (ap.keys().some(k => k !== 'N')) add('annotAPN', st, where());
      else {
        const N = R(ap.get('N'));
        let ft = nv(R(a.get('FT')));
        let par = R(a.get('Parent'));
        let k = 0;
        while (!ft && par instanceof Dict && k++ < 20) {
          ft = nv(R(par.get('FT')));
          par = R(par.get('Parent'));
        }
        if (st === 'Widget' && ft === 'Btn') {
          if (!(N instanceof Dict) || N instanceof Stream || !N.size) add('annotBtn', null, where());
        } else if (!(N instanceof Stream)) add('annotNStream', st, where());
      }
      // il contenuto degli aspetti
      for (const k of ['N', 'R', 'D']) {
        const v = R(ap.get(k));
        if (v instanceof Stream) checkXObject(v, res, 1);
        else if (v instanceof Dict)
          for (const [, s] of v.m) {
            const ss = R(s);
            if (ss instanceof Stream) checkXObject(ss, res, 1);
          }
      }
    }
    if (a.has('A')) {
      if (st === 'Widget') add('widgetA', null, where());
      else checkAction(a.get('A'), where());
    }
    if (st === 'Widget' && a.has('AA')) add('widgetAA', null, where());
    else {
      const aa = R(a.get('AA'));
      if (aa instanceof Dict) for (const [, v] of aa.m) checkAction(v, where());
    }
    if (st === 'FileAttachment' || a.has('FS')) {
      const fs = R(a.get('FS'));
      if (fs instanceof Dict) checkFileSpec(fs);
    }
  }

  /* --- moduli --- */
  const acro = R(root.get('AcroForm'));
  if (acro instanceof Dict) {
    if (R(acro.get('NeedAppearances')) === true) add('needApp');
    if (P2 && acro.has('XFA')) add('xfa');
    const seenF = new Set();
    const walkF = (f, d = 0) => {
      f = R(f);
      if (!(f instanceof Dict) || seenF.has(f) || d > 40) return;
      seenF.add(f);
      if (f.has('AA')) add('fieldAA');
      if (P1 && f.has('A') && (nv(R(f.get('Subtype'))) === 'Widget' || !f.has('Kids'))) {
      }
      const kids = R(f.get('Kids'));
      if (Array.isArray(kids) && kids.length) kids.forEach(k => walkF(k, d + 1));
      else if (P1 && !f.has('AP')) add('fieldAP');
      // firme digitali
      if (P2 && nv(R(f.get('FT'))) === 'Sig') {
        const v = R(f.get('V'));
        if (v instanceof Dict) {
          const br = R(v.get('ByteRange'));
          if (Array.isArray(br) && br.length === 4) {
            const [a0, a1, a2, a3] = br.map(R);
            const cont = v.get('Contents');
            if (a0 !== 0 || (a2 + a3 !== bytes.length && a2 + a3 !== bytes.length - 1 && a2 + a3 !== bytes.length - 2)) add('sigRange');
          }
        }
      }
    };
    const fl = R(acro.get('Fields'));
    if (Array.isArray(fl)) fl.forEach(f => walkF(f));
  }

  /* --- font --- */
  for (const [f, u] of fonts) {
    try {
      checkFont(f, u);
    } catch (e) {}
  }
  function checkFont(f, u) {
    const fw = [...u.pages][0] || null;
    const type = nv(R(f.get('Type'))),
      st = nv(R(f.get('Subtype'))),
      base = nv(R(f.get('BaseFont')));
    if (type !== 'Font') add('fontType', base, fw);
    if (!['Type1', 'MMType1', 'TrueType', 'Type3', 'Type0', 'CIDFontType0', 'CIDFontType2'].includes(st)) {
      add('fontSub', st, fw);
      return;
    }
    if (st !== 'Type3' && !base) add('fontBase', null, fw);
    if (P2 && base && R(f.get('BaseFont')) instanceof Name) unicodeName(R(f.get('BaseFont')));
    const rendered = u.render.size > 0;
    if (st === 'Type3') {
      checkType3(f, u, fw);
      return;
    }
    if (st === 'Type0') {
      checkType0(f, u, fw);
      return;
    }
    // font semplice
    const fd = R(f.get('FontDescriptor'));
    const prog = fd instanceof Dict ? R(fd.get('FontFile')) || R(fd.get('FontFile2')) || R(fd.get('FontFile3')) : null;
    const embedded = prog instanceof Stream;
    const isStd = STD14.has(base) && !embedded;
    if (!isStd) {
      if (!f.has('FirstChar')) add('fontFirst', base, fw);
      if (!f.has('LastChar')) add('fontLast', base, fw);
      const W = R(f.get('Widths')),
        fc = R(f.get('FirstChar')),
        lc = R(f.get('LastChar'));
      if (!Array.isArray(W) || W.length !== lc - fc + 1) add('fontWidths', base, fw);
    }
    if (!embedded) {
      if (rendered) add('fontEmb', base, fw);
      return;
    }
    prog._doc = D;
    const ff3 = fd.get('FontFile3') ? R(fd.get('FontFile3')) : null;
    const sub3 = ff3 instanceof Stream ? nv(R(ff3.get('Subtype'))) : null;
    if (sub3 != null && !(sub3 === 'Type1C' || sub3 === 'CIDFontType0C' || (P2 && sub3 === 'OpenType'))) add('fontFileSub', sub3, fw);
    const subset = /^[A-Z]{6}\+/.test(base || '');
    const flags = R(fd.get('Flags')) || 0,
      symbolic = !!(flags & 4);
    const data = decode(prog);
    let prg = null;
    if (fd.get('FontFile2')) prg = parseTT(data);
    else if (fd.get('FontFile')) prg = parseT1(data, R(prog.get('Length1')), R(prog.get('Length2')));
    else if (ff3)
      prg =
        sub3 === 'OpenType'
          ? (() => {
              const tt = parseTT(data);
              if (tt && tt.t['CFF ']) {
                const c = parseCFF(data.subarray(tt.t['CFF '].o, tt.t['CFF '].o + tt.t['CFF '].l));
                return c;
              }
              return tt;
            })()
          : parseCFF(data);
    // TrueType: codifica e cmap
    if (st === 'TrueType') {
      const enc = R(f.get('Encoding'));
      if (!symbolic) {
        const en = enc instanceof Name ? enc.v : enc instanceof Dict ? nv(R(enc.get('BaseEncoding'))) : null;
        const diffs = enc instanceof Dict && enc.has('Differences');
        const diffOk = () => {
          const df = R(enc.get('Differences'));
          return Array.isArray(df) && df.map(R).every(x => !(x instanceof Name) || uniOfName(x.v) != null || x.v === '.notdef');
        };
        if (!(en === 'MacRomanEncoding' || en === 'WinAnsiEncoding') || (diffs && (P1 || !diffOk()))) add('ttEnc', base, fw);
        if (P2 && prg && prg.kind !== 'cff') {
          const n = prg.nCmaps || 0;
          const has30 = !!prg.cmaps?.['3,0'];
          if (has30 ? n <= 1 : n <= 0) add('ttCmapNS', base, fw);
        }
      } else {
        if (enc != null) add('ttSymEnc', base, fw);
        if (prg && prg.cmaps) {
          const n = prg.nCmaps || 0;
          if (P1 ? n !== 1 : !(n === 1 || prg.cmaps['3,0'])) add('ttCmap', base, fw);
        }
      }
    }
    // glifi e larghezze
    if (!prg) return;
    const W = R(f.get('Widths')),
      fc = R(f.get('FirstChar')) ?? 0;
    const mw = R(fd.get('MissingWidth')) ?? 0;
    const enc = R(f.get('Encoding'));
    const diff = new Map();
    if (enc instanceof Dict) {
      const df = R(enc.get('Differences'));
      let c = 0;
      if (Array.isArray(df))
        for (const x of df.map(R)) {
          if (typeof x === 'number') c = x;
          else if (x instanceof Name) diff.set(c++, x.v);
        }
    }
    const baseEnc = enc instanceof Name ? enc.v : enc instanceof Dict ? nv(R(enc.get('BaseEncoding'))) : null;
    const encTable = baseEnc === 'WinAnsiEncoding' ? ENC.win : baseEnc === 'MacRomanEncoding' ? ENC.mac : baseEnc === 'StandardEncoding' ? ENC.std : null;
    const nameOf = c => {
      if (diff.has(c)) return diff.get(c);
      if (encTable) return encTable[c] || null;
      if (prg.kind === 't1') {
        if (prg.enc === 'std') return ENC.std[c] || null;
        if (prg.enc instanceof Map) return prg.enc.get(c) || null;
        return symbolic ? null : ENC.std[c] || null;
      }
      return symbolic ? null : ENC.std[c] || null;
    };
    const toU = toUnicodeOf(f);
    const usedNames = new Set();
    for (const c of u.all) {
      const isR = u.render.has(c);
      let present = null,
        progW = null,
        gname = null;
      if (prg.kind === 't1') {
        gname = nameOf(c);
        present = gname != null && prg.names.has(gname);
        if (present) progW = prg.widths.get(gname) ?? null;
        if (gname == null) gname = '.notdef';
      } else if (prg.kind === 'cff') {
        let g = null;
        gname = nameOf(c);
        if (gname != null && prg.nameToGid.has(gname)) g = prg.nameToGid.get(gname);
        else if ((gname == null || !diff.has(c)) && prg.enc && prg.enc.has(c) && (symbolic || !encTable)) {
          g = prg.enc.get(c);
          gname = prg.glyphNames[g];
        }
        present = g != null && g > 0;
        if (present) progW = prg.width(g);
        if (gname == null) gname = '.notdef';
      } else if (prg.cmaps) {
        let g = 0;
        const cm = prg.cmaps;
        if (symbolic || (!cm['3,1'] && !cm['1,0'])) {
          const c30 = cm['3,0'];
          if (c30) g = c30.get(c) || c30.get(0xf000 + c) || c30.get(0xf100 + c) || c30.get(0xf200 + c) || 0;
          if (!g && cm['1,0']) g = cm['1,0'].get(c) || 0;
          if (!g && cm['3,1']) g = cm['3,1'].get(c) || 0;
        } else {
          const gn = nameOf(c);
          if (cm['3,1']) {
            const uv = uniOfName(gn);
            if (uv != null) g = cm['3,1'].get(uv) || 0;
          }
          if (!g && cm['1,0']) {
            const mc = gn ? ENC.mac.indexOf(gn) : -1;
            if (mc >= 0) g = cm['1,0'].get(mc) || 0;
          }
          if (!g && gn && prg.names?.has(gn)) g = prg.names.get(gn);
          if (!g && !cm['3,1'] && !cm['1,0'] && cm['3,0']) g = cm['3,0'].get(c) || cm['3,0'].get(0xf000 + c) || 0;
        }
        present = g > 0 && g < prg.numGlyphs;
        if (present) progW = prg.adv(g);
        gname = present ? 'g' + g : '.notdef';
      }
      if (isR && present === false) add('glyph', `${base}: codice ${c}`, fw);
      if (P2 && gname === '.notdef') add('notdef', `${base}: codice ${c}`, fw);
      if (isR && present && progW != null) {
        const dw = Array.isArray(W) && c - fc >= 0 && c - fc < W.length ? R(W[c - fc]) : mw;
        if (typeof dw === 'number' && Math.abs(dw - progW) > 1) add('width', `${base}: codice ${c} (${Math.round(dw)} invece di ${Math.round(progW)})`, fw);
      }
      if (unicodeLevel)
        checkUni(
          f,
          u,
          c,
          toU,
          () => {
            const gn = gname && gname !== '.notdef' && !/^g\d+$/.test(gname) ? gname : nameOf(c);
            const uv = uniOfName(gn);
            return uv != null ? String.fromCodePoint(uv) : null;
          },
          base,
          fw,
        );
      if (present && gname && !/^g\d+$/.test(gname)) usedNames.add(gname);
    }
    // CharSet dei Type1 ridotti: in PDF/A-1 deve elencare almeno i glifi usati, in PDF/A-2 tutti quelli del font
    if ((st === 'Type1' || st === 'MMType1') && subset && prg && (prg.kind === 't1' || prg.kind === 'cff')) {
      const cs = R(fd.get('CharSet'));
      const progNames = prg.kind === 't1' ? [...prg.names] : prg.glyphNames.filter(Boolean);
      if (cs == null) {
        if (P1) add('charset', base, fw);
      } else {
        const list = new Set(
          (cs instanceof Str ? latin1(cs.b) : '')
            .split('/')
            .map(s => s.trim())
            .filter(Boolean),
        );
        const need = P1 ? [...usedNames] : progNames;
        if (!need.filter(n => n && n !== '.notdef').every(n => list.has(n))) add('charset', base, fw);
      }
    }
  }
  function toUnicodeOf(f) {
    const t = R(f.get('ToUnicode'));
    if (t instanceof Stream) {
      t._doc = D;
      try {
        return parseCMap(decode(t));
      } catch (e) {}
    }
    return null;
  }
  function checkUni(f, u, c, toU, fallback, base, fw) {
    let s = toU ? toU.uni.get(c) : undefined;
    if (s === undefined || s === '') {
      const fb = fallback();
      if (fb == null) {
        add('toUni', `${base}: codice ${c}`, fw);
        return;
      }
      s = fb;
    }
    if (/[\u0000﻿￾]/.test(s)) add('toUniBad', `${base}: codice ${c}`, fw);
    if (level === 'A' && P2 && /[-]/.test(s) && !(u.withActual && u.withActual.has(c))) add('pua', `${base}: codice ${c}`, fw);
  }
  function checkType3(f, u, fw) {
    const cp = R(f.get('CharProcs'));
    const res = R(f.get('Resources'));
    const enc = R(f.get('Encoding'));
    const diff = new Map();
    if (enc instanceof Dict) {
      const df = R(enc.get('Differences'));
      let c = 0;
      if (Array.isArray(df))
        for (const x of df.map(R)) {
          if (typeof x === 'number') c = x;
          else if (x instanceof Name) diff.set(c++, x.v);
        }
    }
    if (!f.has('FirstChar')) add('fontFirst', 'Type3', fw);
    if (!f.has('LastChar')) add('fontLast', 'Type3', fw);
    const W = R(f.get('Widths')),
      fc = R(f.get('FirstChar')),
      lc = R(f.get('LastChar'));
    if (!Array.isArray(W) || W.length !== lc - fc + 1) add('fontWidths', 'Type3', fw);
    if (f._t3 === undefined) walkType3(f, null, 1, null);
    const toU = unicodeLevel ? toUnicodeOf(f) : null;
    for (const c of u.all) {
      const gn = diff.get(c);
      const present = gn != null && cp instanceof Dict && cp.has(gn);
      if (u.render.has(c) && !present) add('glyph', `Type3: codice ${c}`, fw);
      if (u.render.has(c) && present && Array.isArray(W) && c - fc >= 0 && c - fc < W.length) {
        const ps = R(cp.get(gn));
        if (ps instanceof Stream) {
          ps._doc = D;
          const L = new Lexer(decode(ps));
          const nums = [];
          for (let k = 0; k < 12; k++) {
            const t = L.tok();
            if (t === EOFT) break;
            if (t && t.num !== undefined) nums.push(t.num);
            else {
              if (t && (t.kw === 'd0' || t.kw === 'd1')) {
                const wx = nums[t.kw === 'd0' ? nums.length - 2 : nums.length - 6];
                const dw = R(W[c - fc]);
                if (typeof wx === 'number' && typeof dw === 'number' && Math.abs(wx - dw) > 1) add('width', `Type3: codice ${c} (${dw} invece di ${wx})`, fw);
              }
              break;
            }
          }
        }
      }
      if (P2 && (gn == null || gn === '.notdef')) add('notdef', `Type3: codice ${c}`, fw);
      if (unicodeLevel)
        checkUni(
          f,
          u,
          c,
          toU,
          () => {
            const uv = uniOfName(gn);
            return uv != null ? String.fromCodePoint(uv) : null;
          },
          'Type3',
          fw,
        );
    }
  }
  function checkType0(f, u, fw) {
    const base = nv(R(f.get('BaseFont')));
    const encO = R(f.get('Encoding'));
    const cmapName = encO instanceof Name ? encO.v : encO instanceof Stream ? nv(R(encO.get('CMapName'))) || fontCMap(f)?.name : null;
    const df = R(f.get('DescendantFonts'));
    const cf = Array.isArray(df) ? R(df[0]) : null;
    if (!(cf instanceof Dict)) return;
    const cst = nv(R(cf.get('Subtype')));
    if (nv(R(cf.get('Type'))) !== 'Font') add('fontType', base, fw);
    if (!['CIDFontType0', 'CIDFontType2'].includes(cst)) add('fontSub', cst, fw);
    // CMap
    if (encO instanceof Name) {
      if (!(P1 ? ['Identity-H', 'Identity-V'].includes(encO.v) : PREDEF_CMAPS.has(encO.v))) add('cmapEmb', encO.v, fw);
    } else if (encO instanceof Stream) {
      const cm = fontCMap(f);
      const dw = R(encO.get('WMode'));
      if (cm && (dw ?? 0) !== (cm.wmode ?? 0) && (dw != null || cm.wmode != null)) add('cmapWMode', null, fw);
      const um = R(encO.get('UseCMap'));
      const refName =
        um instanceof Name ? um.v : um instanceof Stream ? nv(R(um.get('CMapName'))) || ((um._doc = D), parseCMap(decode(um)).name) : cm?.usecmap || null;
      if (P2 && refName && !PREDEF_CMAPS.has(refName)) add('cmapRef', refName, fw);
      if (cm)
        for (const r of cm.cid)
          if (r[2] + (r[1] - r[0]) > 65535) {
            add('cidMax', r[2] + (r[1] - r[0]), fw);
            break;
          }
    }
    // CIDSystemInfo
    if (cmapName !== 'Identity-H' && cmapName !== 'Identity-V') {
      const si = R(cf.get('CIDSystemInfo'));
      const reg = si instanceof Dict ? textStr(R(si.get('Registry'))) : null,
        ord = si instanceof Dict ? textStr(R(si.get('Ordering'))) : null,
        sup = si instanceof Dict ? R(si.get('Supplement')) : null;
      let cReg = null,
        cOrd = null,
        cSup = null;
      if (encO instanceof Stream) {
        const s2 = R(encO.get('CIDSystemInfo'));
        if (s2 instanceof Dict) {
          cReg = textStr(R(s2.get('Registry')));
          cOrd = textStr(R(s2.get('Ordering')));
          cSup = R(s2.get('Supplement'));
        } else {
          const cm = fontCMap(f);
          cReg = cm?.reg;
          cOrd = cm?.ord;
          cSup = cm?.sup;
        }
      } else if (encO instanceof Name) {
        cReg = 'Adobe';
        cOrd = cmapOrdering(encO.v);
        cSup = sup;
      }
      if (!(ord != null && ord === cOrd && reg != null && reg === cReg && (P1 || (sup != null && cSup != null && sup <= cSup)))) add('cidSysInfo', base, fw);
    }
    const fd = R(cf.get('FontDescriptor'));
    const prog = fd instanceof Dict ? R(fd.get('FontFile2')) || R(fd.get('FontFile3')) || R(fd.get('FontFile')) : null;
    const embedded = prog instanceof Stream;
    if (P2 && cf.get('BaseFont') && R(cf.get('BaseFont')) instanceof Name) unicodeName(R(cf.get('BaseFont')));
    {
      const c2 = R(cf.get('CIDToGIDMap'));
      if (cst === 'CIDFontType2' && (P1 ? u.render.size > 0 : embedded) && !(c2 instanceof Stream || isName(c2, 'Identity'))) add('cidToGid', base, fw);
    }
    if (!embedded) {
      if (u.render.size) add('fontEmb', base, fw);
      return;
    }
    prog._doc = D;
    const ff3 = R(fd.get('FontFile3'));
    const sub3 = ff3 instanceof Stream ? nv(R(ff3.get('Subtype'))) : null;
    if (sub3 != null && !(sub3 === 'Type1C' || sub3 === 'CIDFontType0C' || (P2 && sub3 === 'OpenType'))) add('fontFileSub', sub3, fw);
    const data = decode(prog);
    let prg = null;
    if (fd.get('FontFile2')) prg = parseTT(data);
    else if (ff3 instanceof Stream) {
      if (sub3 === 'OpenType') {
        const tt = parseTT(data);
        prg = tt && tt.t['CFF '] ? parseCFF(data.subarray(tt.t['CFF '].o, tt.t['CFF '].o + tt.t['CFF '].l)) : tt;
      } else prg = parseCFF(data);
    }
    // codice → CID
    const cm = encO instanceof Stream ? fontCMap(f) : null;
    const toCid = code => {
      if (!cm) return cmapName === 'Identity-H' || cmapName === 'Identity-V' ? code : null;
      for (const r of cm.cid) if (code >= r[0] && code <= r[1]) return r[2] + code - r[0];
      return 0;
    };
    const c2g = R(cf.get('CIDToGIDMap'));
    const mapB = c2g instanceof Stream ? ((c2g._doc = D), decode(c2g)) : null;
    const gidOf = cid => {
      if (!prg) return null;
      if (prg.kind === 'cff') {
        if (prg.cid) return prg.cidToGid.has(cid) ? prg.cidToGid.get(cid) : 0;
        return cid < prg.n ? cid : 0;
      }
      if (mapB) return cid * 2 + 1 < mapB.length ? (mapB[cid * 2] << 8) | mapB[cid * 2 + 1] : 0;
      return cid;
    };
    const presentGid = g => {
      if (g == null) return null;
      if (!prg) return null;
      if (prg.kind === 'cff') return g > 0 && g < prg.n;
      return g > 0 && g < prg.numGlyphs;
    };
    // CIDSet
    const subset = /^[A-Z]{6}\+/.test(base || '') || /^[A-Z]{6}\+/.test(nv(R(cf.get('BaseFont'))) || '');
    if (subset && prg) {
      const cs = R(fd.get('CIDSet'));
      if (!(cs instanceof Stream)) {
        if (P1) add('cidset', base, fw);
      } else {
        cs._doc = D;
        const bits = decode(cs);
        const inSet = cid => (bits[cid >> 3] >> (7 - (cid & 7))) & 1;
        let ok = true;
        if (prg.kind === 'cff' && prg.cid) {
          for (const cid of prg.cidToGid.keys())
            if (cid && !inSet(cid)) {
              ok = false;
              break;
            }
        } else if (prg.kind === 'cff') {
          for (let g = 1; g < prg.n; g++)
            if (!inSet(g)) {
              ok = false;
              break;
            }
        } else if (mapB) {
          for (let cid = 1; cid * 2 + 1 < mapB.length; cid++) {
            const g = (mapB[cid * 2] << 8) | mapB[cid * 2 + 1];
            if (g && g < prg.numGlyphs && !inSet(cid)) {
              ok = false;
              break;
            }
          }
        } else {
          for (let g = 1; g < prg.numGlyphs; g++)
            if (!inSet(g) && (!prg.glyphLen || prg.glyphLen(g) > 0)) {
              ok = false;
              break;
            }
        }
        // e nessun CID dichiarato che il font non ha
        if (ok)
          for (let cid = 1; cid < bits.length * 8; cid++)
            if (inSet(cid)) {
              const g = gidOf(cid);
              if (!presentGid(g)) {
                ok = false;
                break;
              }
            }
        if (!ok) add('cidset', base, fw);
      }
    }
    // glifi e larghezze
    const dwv = R(cf.get('DW')) ?? 1000;
    const Wm = new Map();
    const warr = R(cf.get('W'));
    if (Array.isArray(warr)) {
      const a = warr.map(R);
      for (let k = 0; k < a.length;) {
        const c0 = a[k];
        if (Array.isArray(R(a[k + 1]))) {
          R(a[k + 1])
            .map(R)
            .forEach((x, j) => Wm.set(c0 + j, x));
          k += 2;
        } else {
          const c1 = a[k + 1],
            w = a[k + 2];
          for (let c = c0; c <= c1 && c - c0 < 70000; c++) Wm.set(c, w);
          k += 3;
        }
      }
    }
    const toU = unicodeLevel ? toUnicodeOf(f) : null;
    const ordering = (() => {
      const si = R(cf.get('CIDSystemInfo'));
      return si instanceof Dict ? textStr(R(si.get('Ordering'))) : null;
    })();
    for (const code of u.all) {
      if (code < 0) {
        if (u.render.has(code)) add('glyph', `${base}: codice incompleto`, fw);
        if (P2) add('notdef', `${base}: codice incompleto`, fw);
        continue;
      }
      const cid = toCid(code);
      if (cid != null && cid > 65535) add('cidMax', cid, fw);
      const g = cid == null ? null : gidOf(cid);
      const present = presentGid(g);
      if (u.render.has(code) && present === false) add('glyph', `${base}: CID ${cid}`, fw);
      if (P2 && present === false) add('notdef', `${base}: CID ${cid}`, fw);
      if (u.render.has(code) && present && prg) {
        const pw = prg.kind === 'cff' ? prg.width(g) : prg.adv(g);
        const dw = Wm.has(cid) ? Wm.get(cid) : dwv;
        if (pw != null && typeof dw === 'number' && Math.abs(pw - dw) > 1)
          add('width', `${base}: CID ${cid} (${Math.round(dw)} invece di ${Math.round(pw)})`, fw);
      }
      if (unicodeLevel)
        checkUni(
          f,
          u,
          code,
          toU,
          () => (['GB1', 'CNS1', 'Japan1', 'Korea1'].includes(ordering) && cmapName && cmapName !== 'Identity-H' && cmapName !== 'Identity-V' ? 'x' : null),
          base,
          fw,
        );
    }
  }

  /* --- allegati --- */
  function checkFileSpec(fs) {
    if (efSeen.has(fs)) return;
    efSeen.add(fs);
    if (!fs.has('EF')) return;
    if (P1) {
      add('ef');
      return;
    }
    if (!(fs.has('F') && fs.has('UF'))) add('efFUF');
    const ef = R(fs.get('EF'));
    const s = ef instanceof Dict ? R(ef.get('F')) || R(ef.get('UF')) : null;
    if (part === 2) {
      if (s instanceof Stream) {
        s._doc = D;
        const eb = decode(s);
        const c = claim(eb);
        if (!c || (c.part !== 1 && c.part !== 2)) add('efPdfa', nameOfFs(fs));
      }
    } else {
      const sub = s instanceof Stream ? R(s.get('Subtype')) : null;
      if (!(sub instanceof Name) || !/^[-\w+.]+\/[-\w+.]+$/.test(sub.v)) add('efMime', nameOfFs(fs));
      if (!fs.has('AFRelationship')) add('efAFRel', nameOfFs(fs));
      if (!afSet.has(fs)) add('efAssoc', nameOfFs(fs));
    }
  }
  if (names instanceof Dict) {
    const ef = R(names.get('EmbeddedFiles'));
    const walkN = (n, d = 0) => {
      n = R(n);
      if (!(n instanceof Dict) || d > 30) return;
      const arr = R(n.get('Names'));
      if (Array.isArray(arr))
        for (let i = 1; i < arr.length; i += 2) {
          const v = R(arr[i]);
          if (v instanceof Dict) checkFileSpec(v);
        }
      const kids = R(n.get('Kids'));
      if (Array.isArray(kids)) kids.forEach(k => walkN(k, d + 1));
    };
    if (ef) walkN(ef);
  }
  for (const [n] of D.xref) {
    const o = D.cache.get(n);
    if (o instanceof Dict && (nv(R(o.get('Type'))) === 'Filespec' || o.has('EF'))) checkFileSpec(o);
  }

  /* --- metadati --- */
  if (!(metaS instanceof Stream)) add('metaMissing');
  else {
    if (P1 && metaS.has('Filter')) add('metaFilter');
    if (!X.ok) add('xmpSyntax', X.err);
    else {
      if (X.bytesAttr) add('xmpBytes');
      if (X.encAttr) add('xmpEncAttr');
      if (P2 && X.enc !== 'UTF-8') add('xmpUtf8', X.enc);
      // identificazione PDF/A
      if (!X.part) add('pdfaid');
      else {
        if (X.part !== part) add('pdfaidPart', `dichiarata ${X.partRaw}, verificata ${part}`);
        const confs = P1 ? ['A', 'B'] : ['A', 'B', 'U'];
        if (!confs.includes(X.conf) || (level === 'A' && X.conf !== 'A') || (level === 'U' && !['U', 'A'].includes(X.conf)))
          add('pdfaidConf', X.conf || 'assente');
        for (const k of ['partPfx', 'confPfx', 'amdPfx', 'corrPfx']) if (X[k] != null && X[k] !== 'pdfaid') add('pdfaidPfx', X[k]);
      }
      checkXmpProps(X);
      // proprietà del documento ↔ XMP (PDF/A-1)
      if (P1) checkInfo(X);
    }
  }
  // altri metadati (immagini, pagine…)
  if (P2)
    for (const [n] of D.xref) {
      const o = D.cache.get(n);
      if (o instanceof Stream && o !== metaS && nv(R(o.get('Type'))) === 'Metadata') {
        o._doc = D;
        const x = readXmp(decode(o));
        if (!x.ok) add('xmpSyntax', 'metadati di un oggetto');
        else {
          if (x.bytesAttr) add('xmpBytes');
          if (x.encAttr) add('xmpEncAttr');
          if (x.enc !== 'UTF-8') add('xmpUtf8', x.enc);
        }
      }
    }

  function checkXmpProps(X) {
    // schemi di estensione presenti
    const defined = new Map();
    customTypes.clear();
    const extP = X.props.filter(p => p.ns === NS.pdfaExtension);
    for (const p of extP) {
      if (p.local !== 'schemas' || p.pfx !== 'pdfaExtension') {
        add('extSchema', 'contenitore');
        continue;
      }
      const bag = p.el && kidsEl(p.el)[0];
      if (!bag || qn(bag).ns !== NS.rdf || qn(bag).local !== 'Bag') {
        add('extSchema', 'contenitore non è un Bag');
        continue;
      }
      for (const li of kidsEl(bag)) {
        const fieldsOf = el => {
          const out = {};
          const ks =
            el.attrs['rdf:parseType'] === 'Resource'
              ? kidsEl(el)
              : (() => {
                  const d = kidsEl(el).find(k => qn(k).local === 'Description');
                  return d
                    ? [
                        ...kidsEl(d),
                        ...Object.entries(d.attrs)
                          .filter(([k]) => !k.startsWith('xmlns') && !k.startsWith('rdf:'))
                          .map(([k, v]) => ({ name: k, attrs: {}, kids: [{ text: v }], ns: d.ns })),
                      ]
                    : [];
                })();
          for (const k of ks) {
            const q = qn(k);
            (out[q.local] ||= []).push({ q, el: k });
          }
          return out;
        };
        const fs = fieldsOf(li);
        const need = { schema: 'pdfaSchema', namespaceURI: 'pdfaSchema', prefix: 'pdfaSchema' };
        let bad = false;
        for (const [k, pf] of Object.entries(need)) {
          const f = fs[k]?.[0];
          if (!f || f.q.ns !== NS[pf] || f.q.pfx !== pf || kidsEl(f.el).length) bad = true;
        }
        for (const [k, arr] of Object.entries(fs)) {
          if (!['schema', 'namespaceURI', 'prefix', 'property', 'valueType'].includes(k) || arr.some(f => f.q.ns !== NS.pdfaSchema || f.q.pfx !== 'pdfaSchema'))
            bad = true;
        }
        const nsU = fs.namespaceURI?.[0] ? textOf(fs.namespaceURI[0].el).trim() : null;
        const props = new Map();
        const vtDefined = customTypes,
          fieldTypes = [];
        const seqItems = f => {
          if (!f) return [];
          const sq = kidsEl(f.el)[0];
          if (!sq || qn(sq).local !== 'Seq' || qn(sq).ns !== NS.rdf) {
            bad = true;
            return [];
          }
          return kidsEl(sq);
        };
        for (const vt of seqItems(fs.valueType?.[0])) {
          const vf = fieldsOf(vt);
          for (const [k, arr] of Object.entries(vf))
            if (!['type', 'namespaceURI', 'prefix', 'description', 'field'].includes(k) || arr.some(x => x.q.ns !== NS.pdfaType || x.q.pfx !== 'pdfaType'))
              bad = true;
          for (const k of ['type', 'namespaceURI', 'prefix', 'description']) if (!vf[k]) bad = true;
          const fields = new Set();
          for (const fl of seqItems(vf.field?.[0])) {
            const ff = fieldsOf(fl);
            for (const [k, arr] of Object.entries(ff))
              if (!['name', 'valueType', 'description'].includes(k) || arr.some(x => x.q.ns !== NS.pdfaField || x.q.pfx !== 'pdfaField')) bad = true;
            for (const k of ['name', 'valueType', 'description']) if (!ff[k]) bad = true;
            if (ff.valueType) fieldTypes.push(textOf(ff.valueType[0].el).trim());
            if (ff.name) fields.add(textOf(ff.name[0].el).trim());
          }
          if (vf.type) vtDefined.set(textOf(vf.type[0].el).trim(), { ns: vf.namespaceURI ? textOf(vf.namespaceURI[0].el).trim() : null, fields });
        }
        for (const pr of seqItems(fs.property?.[0])) {
          const pf = fieldsOf(pr);
          for (const [k, arr] of Object.entries(pf))
            if (!['name', 'valueType', 'category', 'description'].includes(k) || arr.some(x => x.q.ns !== NS.pdfaProperty || x.q.pfx !== 'pdfaProperty'))
              bad = true;
          for (const k of ['name', 'valueType', 'category', 'description']) if (!pf[k]) bad = true;
          const cat = pf.category ? textOf(pf.category[0].el).trim() : null;
          if (cat && cat !== 'internal' && cat !== 'external') bad = true;
          const vtN = pf.valueType ? textOf(pf.valueType[0].el).trim() : null;
          if (vtN && !knownType(vtN) && !vtDefined.has(vtN) && !vtDefined.has(vtN.replace(/^(seq|bag|alt|Seq|Bag|Alt|Lang Alt)\s+/, ''))) bad = true;
          if (pf.name) props.set(textOf(pf.name[0].el).trim(), vtN);
        }
        if (fieldTypes.some(t => !knownType(t) && !vtDefined.has(t) && !vtDefined.has(t.replace(/^(seq|bag|alt)\s+/i, '')))) bad = true;
        if (bad) add('extSchema', nsU || '');
        if (nsU) {
          const m = defined.get(nsU) || new Map();
          props.forEach((v, k) => m.set(k, v));
          defined.set(nsU, m);
        }
      }
    }
    const pre = PREDEF[P1 ? 1 : 2];
    for (const p of X.props) {
      if (p.ns === NS.pdfaExtension) continue;
      const m = pre.get(p.ns),
        ext = defined.get(p.ns);
      const ty = m && m.has(p.local) ? m.get(p.local) : ext && ext.has(p.local) ? normType(ext.get(p.local)) : undefined;
      if (ty === undefined) {
        add('xmpProp', `${p.pfx ? p.pfx + ':' : ''}${p.local}`);
        continue;
      }
      if (ty && !typeOk(p, ty)) add('xmpType', `${p.pfx}:${p.local}`);
    }
  }
  function knownType(t) {
    return (
      !!normType(t) ||
      /^(ProperName|AgentName|Locale|MIMEType|URI|URL|RenditionClass|XPath|GUID|ResourceEvent|ResourceRef|Version|Thumbnail|Dimensions|Font|Colorant|Job|Flash|OECF\/SFR|CFAPattern|DeviceSettings|GPSCoordinate|Rational|Lang Alt|Choice|Open Choice|Closed Choice|open choice|closed choice)$/i.test(
        t,
      ) ||
      /^(seq|bag|alt)\s+/i.test(t) ||
      /choice of/i.test(t)
    );
  }
  // tipo dichiarato in uno schema di estensione → tipo verificabile (null = non si controlla)
  function normType(t) {
    if (!t) return null;
    t = t.trim();
    if (customTypes.has(t)) return 'Custom:' + t;
    const c = /^(seq|bag|alt)\s+(.+)$/i.exec(t);
    if (c) {
      const inner = normType(c[2]);
      return inner ? c[1][0].toUpperCase() + c[1].slice(1).toLowerCase() + ' ' + inner : null;
    }
    if (/^lang ?alt$/i.test(t)) return 'LangAlt';
    if (/^(text|propername|agentname|locale|mimetype|uri|url|renditionclass|xpath|guid)$/i.test(t)) return 'Text';
    if (/^integer$/i.test(t)) return 'Integer';
    if (/^real$/i.test(t)) return 'Real';
    if (/^boolean$/i.test(t)) return 'Boolean';
    if (/^date$/i.test(t)) return 'Date';
    if (/^rational$/i.test(t)) return 'Rational';
    return null;
  }
  // il valore di una proprietà: testo, contenitore (Bag/Seq/Alt) o struttura; i qualificatori (rdf:value) contano come valore
  function shape(el) {
    if (el.attrs['rdf:resource'] != null) return { k: 'text', v: el.attrs['rdf:resource'] };
    const ks = kidsEl(el);
    if (el.attrs['rdf:parseType'] === 'Resource') {
      const v = ks.find(k => qn(k).ns === NS.rdf && qn(k).local === 'value');
      return v ? shape(v) : { k: 'struct' };
    }
    const otherAttrs = Object.keys(el.attrs).filter(a => !a.startsWith('xmlns') && a !== 'xml:lang' && !a.startsWith('rdf:'));
    if (!ks.length) return otherAttrs.length ? { k: 'struct' } : { k: 'text', v: textOf(el).trim() };
    if (ks.length === 1) {
      const q = qn(ks[0]);
      if (q.ns === NS.rdf && ['Bag', 'Seq', 'Alt'].includes(q.local)) return { k: q.local, items: kidsEl(ks[0]) };
      if (q.ns === NS.rdf && q.local === 'Description') {
        const v = kidsEl(ks[0]).find(k => qn(k).ns === NS.rdf && qn(k).local === 'value');
        return v ? shape(v) : { k: 'struct' };
      }
    }
    return { k: 'struct' };
  }
  function typeOkEl(el, ty) {
    const sh = shape(el);
    const c = /^(Bag|Seq|Alt) (.+)$/.exec(ty);
    if (c) return sh.k === c[1] && sh.items.every(li => typeOkEl(li, c[2]));
    if (ty === 'LangAlt') return sh.k === 'Alt' && sh.items.every(li => li.attrs['xml:lang'] != null && shape(li).k === 'text');
    if (ty === 'Struct') return sh.k === 'struct';
    if (ty.startsWith('Custom:')) {
      const ct = customTypes.get(ty.slice(7));
      if (!ct) return true;
      if (sh.k === 'text') return ct.fields.size === 0;
      if (sh.k !== 'struct') return false;
      const d = el.attrs['rdf:parseType'] === 'Resource' ? el : kidsEl(el).find(k => qn(k).ns === NS.rdf && qn(k).local === 'Description') || el;
      const fl = kidsEl(d)
        .map(k => qn(k))
        .concat(
          Object.keys(d.attrs)
            .filter(a => !a.startsWith('xmlns') && !a.startsWith('rdf:') && a !== 'xml:lang')
            .map(a => qn(d, a)),
        );
      return fl.every(q => q.ns === ct.ns && ct.fields.has(q.local));
    }
    return sh.k === 'text' && (SIMPLE[ty] ? SIMPLE[ty](sh.v) : true);
  }
  function typeOk(p, ty) {
    if (p.attr) return /^(Text|Integer|Real|Boolean|Date|Rational|GPS)$/.test(ty) && (SIMPLE[ty] ? SIMPLE[ty](p.value) : true);
    return typeOkEl(p.el, ty);
  }
  function checkInfo(X) {
    const info = R(D.trailers[0]?.get('Info'));
    if (!(info instanceof Dict)) return;
    const iv = k => {
      if (!info.has(k)) return null;
      const v = R(info.get(k));
      return v instanceof Str ? textStr(v) : v == null ? null : '\u0000' + String(v);
    };
    const xv = (ns, l, mode) => {
      const p = X.get(ns, l);
      if (!p) return null;
      if (p.attr) return p.value;
      const ks = kidsEl(p.el);
      if (!ks.length) return textOf(p.el);
      const c = ks[0];
      const lis = kidsEl(c);
      if (mode === 'lang') {
        const d = lis.find(li => li.attrs['xml:lang'] === 'x-default') || null;
        return d ? textOf(d) : null;
      }
      if (mode === 'seq') return lis.map(textOf);
      return lis.length ? textOf(lis[0]) : textOf(p.el);
    };
    const t = iv('Title');
    if (t != null && t !== xv(NS.dc, 'title', 'lang')) add('infoTitle');
    const a = iv('Author');
    if (a != null) {
      const cr = xv(NS.dc, 'creator', 'seq');
      if (!Array.isArray(cr) || cr.length !== 1 || cr[0] !== a) add('infoAuthor');
    }
    const s = iv('Subject');
    if (s != null && s !== xv(NS.dc, 'description', 'lang')) add('infoSubject');
    const kw = iv('Keywords');
    if (kw != null && kw !== xv(NS.pdf, 'Keywords')) add('infoKeywords');
    const c = iv('Creator');
    if (c != null && c !== xv(NS.xmp, 'CreatorTool')) add('infoCreator');
    const pr = iv('Producer');
    if (pr != null && pr !== xv(NS.pdf, 'Producer')) add('infoProducer');
    const cd = iv('CreationDate');
    if (cd != null && !sameDate(cd, xv(NS.xmp, 'CreateDate'))) add('infoDate');
    const md = iv('ModDate');
    if (md != null && !sameDate(md, xv(NS.xmp, 'ModifyDate'))) add('infoModDate');
  }
  function sameDate(pdfD, xmpD) {
    if (xmpD == null) return false;
    const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+\-])?(\d{2})?'?(\d{2})?'?/.exec(pdfD.trim());
    if (!m) return false;
    const x = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?)?)?$/.exec(xmpD.trim());
    if (!x) return false;
    const tz1 = m[7] ? (m[7] === 'Z' || m[7] === 'z' ? 0 : (m[7] === '-' ? -1 : 1) * ((+m[8] || 0) * 60 + (+m[9] || 0))) : null;
    const tz2 = x[7] ? (x[7] === 'Z' ? 0 : (x[7][0] === '-' ? -1 : 1) * (+x[7].slice(1, 3) * 60 + +x[7].slice(4, 6))) : null;
    if ((tz1 == null) !== (tz2 == null)) return false;
    const t1 = Date.UTC(+m[1], (+m[2] || 1) - 1, +m[3] || 1, +m[4] || 0, +m[5] || 0, +m[6] || 0) - (tz1 || 0) * 60000;
    const t2 = Date.UTC(+x[1], (+x[2] || 1) - 1, +x[3] || 1, +x[4] || 0, +x[5] || 0, +x[6] || 0) - (tz2 || 0) * 60000;
    return t1 === t2;
  }

  /* --- livello A: struttura logica --- */
  if (level === 'A') {
    const mi = R(root.get('MarkInfo'));
    if (!(mi instanceof Dict) || R(mi.get('Marked')) !== true) add('marked');
    const str = R(root.get('StructTreeRoot'));
    if (!(str instanceof Dict)) add('structRoot');
    else {
      const rm = R(str.get('RoleMap'));
      const role = rm instanceof Dict ? rm : new Dict();
      const types = new Set();
      const seenS = new Set();
      const walkS = (e, d = 0) => {
        e = R(e);
        if (d > 200 || seenS.has(e)) return;
        if (Array.isArray(e)) {
          e.forEach(x => walkS(x, d + 1));
          return;
        }
        if (!(e instanceof Dict)) return;
        seenS.add(e);
        const s = R(e.get('S'));
        if (s instanceof Name) {
          types.add(s.v);
          if (P2) unicodeName(s);
        }
        const lg = R(e.get('Lang'));
        if (lg instanceof Str) checkLang(textStr(lg));
        walkS(e.get('K'), d + 1);
      };
      walkS(str.get('K'));
      for (const t of types) {
        if (STD_STRUCT.has(t)) {
          if (P2 && role.has(t)) add('roleStd', t);
          continue;
        }
        let cur = t,
          k = 0;
        const path = new Set([t]);
        let ok = false,
          circ = false;
        while (k++ < 50) {
          const nx = R(role.get(cur));
          if (!(nx instanceof Name)) break;
          if (path.has(nx.v)) {
            circ = true;
            break;
          }
          path.add(nx.v);
          if (STD_STRUCT.has(nx.v)) {
            ok = true;
            break;
          }
          cur = nx.v;
        }
        if (circ) add('roleCirc', t);
        else if (!ok) add('roleMap', t);
      }
    }
    const lg = R(root.get('Lang'));
    if (lg instanceof Str) checkLang(textStr(lg));
  }
  function checkLang(s) {
    if (s !== '' && !(P1 ? /^[a-zA-Z]{1,8}(-[a-zA-Z]{1,8})*$/ : /^[a-zA-Z]{1,8}(-[a-zA-Z0-9]{1,8})*$/).test(s)) add('lang', s);
  }

  // limiti incontrati leggendo il contenuto
  for (const [k, list] of Object.entries(D.lim.hits)) if (RULES[k]) list.forEach(x => add(k, x.v, x.w));
  // colori del dispositivo senza OutputIntent adatto
  const devIssue = (k, set) => set.forEach(p => add(k, null, p || null));
  if (used.rgb.size && gOutputCS !== 'RGB ') devIssue('rgb', used.rgb);
  if (used.cmyk.size && gOutputCS !== 'CMYK') devIssue('cmyk', used.cmyk);
  if (used.gray.size && !gOutputCS) devIssue('gray', used.gray);

  return finish({});

  function finish(extra) {
    const list = [...issues.values()]
      .filter(it => RULES[it.key] && RULES[it.key][part === 1 ? 0 : 1] !== null)
      .map(it => {
        const r = RULES[it.key];
        return {
          key: it.key,
          clause: r[part === 1 ? 0 : 1],
          cat: r[2],
          catLabel: CAT[r[2]],
          text: r[3],
          n: it.n,
          details: it.details,
          pages: [...it.pages].sort((a, b) => a - b),
        };
      });
    const order = Object.keys(CAT);
    list.sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat) || a.clause.localeCompare(b.clause, 'en', { numeric: true }));
    return {
      part,
      level,
      profile: `PDF/A-${part}${level.toLowerCase()}`,
      declared: declared ? `PDF/A-${declared.part}${(declared.level || '').toLowerCase()}` : null,
      declaredPart: declared?.part ?? null,
      declaredLevel: declared?.level ?? null,
      valid: !extra.fatal && list.length === 0,
      fatal: extra.fatal || null,
      issues: list,
      pages: pages ? pages.length : 0,
    };
  }
}
function textStr(s) {
  if (!(s instanceof Str)) return s == null ? null : String(s);
  const b = s.b;
  if (b[0] === 0xfe && b[1] === 0xff) {
    let o = '';
    for (let i = 2; i + 1 < b.length; i += 2) o += String.fromCharCode((b[i] << 8) | b[i + 1]);
    return o;
  }
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
    try {
      return new TextDecoder('utf-8').decode(b.subarray(3));
    } catch (e) {}
  }
  let o = '';
  for (const c of b) o += PDFDOC[c] ?? String.fromCharCode(c);
  return o;
}
const PDFDOC = {
  0x18: '˘',
  0x19: 'ˇ',
  0x1a: 'ˆ',
  0x1b: '˙',
  0x1c: '˝',
  0x1d: '˛',
  0x1e: '˚',
  0x1f: '˜',
  0x80: '•',
  0x81: '†',
  0x82: '‡',
  0x83: '…',
  0x84: '—',
  0x85: '–',
  0x86: 'ƒ',
  0x87: '⁄',
  0x88: '‹',
  0x89: '›',
  0x8a: '−',
  0x8b: '‰',
  0x8c: '„',
  0x8d: '“',
  0x8e: '”',
  0x8f: '‘',
  0x90: '’',
  0x91: '‚',
  0x92: '™',
  0x93: 'ﬁ',
  0x94: 'ﬂ',
  0x95: 'Ł',
  0x96: 'Œ',
  0x97: 'Š',
  0x98: 'Ÿ',
  0x99: 'Ž',
  0x9a: 'ı',
  0x9b: 'ł',
  0x9c: 'œ',
  0x9d: 'š',
  0x9e: 'ž',
  0xa0: '€',
};

export const PDFACheck = { check, claim, RULES, CAT };
