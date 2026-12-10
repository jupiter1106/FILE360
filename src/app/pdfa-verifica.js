import { librerie } from './librerie.js';
import { verificaContenuto } from './pdfa-verifica/controllo-contenuto.js';
import { verificaCaratteri } from './pdfa-verifica/controllo-font-allegati.js';
import { statoVerifica } from './pdfa-verifica/controllo-stato.js';
import { decode, iccHeader, parse } from './pdfa-verifica/documento.js';
import { FILTERS } from './pdfa-verifica/lettura.js';
import { ACT1, ACT2, CAT, NAMED, RULES, STD_STRUCT } from './pdfa-verifica/regole.js';
import { readXmp } from './pdfa-verifica/xmp.js';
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
export const isName = (o, v) => o instanceof Name && (v === undefined || o.v === v);
export const nv = o => (o instanceof Name ? o.v : null);

// legge la dichiarazione PDF/A senza verificare (per riconoscere subito i file)
export function claim(bytes) {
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
  // lo stato di questa apertura, condiviso con le parti della cartella pdfa-verifica/ (controllo-stato.js e le fabbriche)
  const vr = statoVerifica();
  vr.checkLang = checkLang;
  verificaContenuto(vr);
  verificaCaratteri(vr);

  await librerie('pako'); // per i flussi compressi
  const issues = new Map();
  vr.part = opts.part || null;
  vr.level = opts.level || null;
  let declared = null,
    pages = [];
  const efSeen = new Set();
  vr.efSeen = efSeen;
  const afSet = new Set();
  vr.afSet = afSet;
  const nameOfFs = fs => {
    const v = R(fs.get('UF')) || R(fs.get('F'));
    return v instanceof Str ? textStr(v) : null;
  };
  vr.nameOfFs = nameOfFs;
  const customTypes = new Map();
  vr.customTypes = customTypes;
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
  vr.add = add;
  const yieldNow = typeof opts.yield === 'function' ? opts.yield : () => null;
  vr.D = undefined;
  try {
    vr.D = parse(bytes, add);
  } catch (e) {
    return finish({ fatal: 'Il file non è un PDF leggibile.' });
  }
  const R = vr.D.R;
  vr.R = R;
  for (const o of vr.D.cache.values()) if (o instanceof Stream) o._doc = vr.D;
  const root = R(vr.D.trailer.get('Root'));
  if (!(root instanceof Dict)) return finish({ fatal: 'Il file non ha un catalogo leggibile.' });
  // la dichiarazione nei metadati
  const metaS = R(root.get('Metadata'));
  let X = null;
  if (metaS instanceof Stream) {
    metaS._doc = vr.D;
    X = readXmp(decode(metaS));
  }
  declared = X && X.ok && X.part ? { part: X.part, level: (X.conf || '').toUpperCase() } : null;
  if (!vr.part) vr.part = declared && [1, 2, 3].includes(declared.part) ? declared.part : 1;
  if (!vr.level) vr.level = declared && ['A', 'B', 'U'].includes(declared.level) && !(vr.part === 1 && declared.level === 'U') ? declared.level : 'B';
  vr.D.lim.part = vr.part;
  const P1 = vr.part === 1;
  vr.P1 = P1;
  const P2 = !P1;
  vr.P2 = P2;
  const unicodeLevel = vr.level === 'U' || vr.level === 'A';
  vr.unicodeLevel = unicodeLevel;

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
    const first = vr.D.xref.size ? null : null;
    const lin = (() => {
      const m = /^\s*(\d+)\s+\d+\s+obj/.exec(latin1(bytes, p, Math.min(bytes.length, p + 200)).replace(/^%[^\r\n]*[\r\n]+/, ''));
      if (!m) return null;
      const o = vr.D.get(+m[1]);
      return o instanceof Dict && o.has('Linearized') ? o : null;
    })();
    const sorted = vr.D.sections.slice().sort((a, b) => a.off - b.off);
    const firstTr = sorted.length ? sorted[0].trailer : null;
    const lastTr = sorted.length ? sorted[sorted.length - 1].trailer : vr.D.trailers[0];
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
    if (vr.D.trailers.some(t => t.has('Encrypt'))) add('encrypt');
    for (const s of vr.D.sections) {
      if (s.kind === 'table') {
        if (s.badEol) add('xrefEol');
        if (P1 && s.badHeader) add('xrefHead');
      }
    }
    if (P1 && vr.D.hasXrefStream) add('xrefStream');
  }
  // tutti gli oggetti: limiti, stringhe, stream, spazi
  let nObj = 0;
  for (const [num, e] of vr.D.xref) {
    if (e.t === 0) continue;
    nObj++;
    const o = vr.D.get(num);
    if (o instanceof Stream) o._doc = vr.D;
    if (nObj % 2000 === 0) await yieldNow();
  }
  if (nObj > 8388607) add('nObj', nObj);
  for (const l of vr.D.lexical) if (!l.sp.ok) add('objSpacing', `oggetto ${l.num}`);
  for (const [num] of vr.D.xref) {
    const o = vr.D.cache.get(num);
    if (!(o instanceof Stream)) continue;
    if (vr.D.xref.get(num).t === 1) {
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
  for (const [k, list] of Object.entries(vr.D.lim.hits)) if (RULES[k]) list.forEach(x => add(k, x.v, x.w));
  const resetLim = () => {
    vr.D.lim.hits = {};
  };
  resetLim();
  await yieldNow();

  /* --- OutputIntent --- */
  vr.gOutputCS = null;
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
      ps._doc = vr.D;
      const h = iccHeader(decode(ps));
      const maxV = P1 ? 3 : 5;
      if (!h || !['prtr', 'mntr'].includes(h.cls) || !['RGB ', 'CMYK', 'GRAY'].includes(h.cs) || h.ver >= maxV)
        add('oiProfile', h ? `${h.cls.trim()} ${h.cs.trim()} v${h.ver}` : 'profilo illeggibile');
      else if (!vr.gOutputCS) vr.gOutputCS = h.cs;
      if (h && !vr.gOutputCS && ['RGB ', 'CMYK', 'GRAY'].includes(h.cs)) vr.gOutputCS = null;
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
  vr.checkAction = checkAction;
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
  vr.used = used;
  const fonts = new Map(); // dizionario del font → uso
  vr.fonts = fonts;
  const seenX = new Set();
  vr.seenX = seenX;
  const seenGS = new Set();
  vr.seenGS = seenGS;
  const seenCS = new Set();
  vr.seenCS = seenCS;
  const seenPat = new Set();
  vr.seenPat = seenPat;
  const seenSh = new Set();
  vr.seenSh = seenSh;
  const sepDefs = new Map();
  vr.sepDefs = sepDefs;
  vr.pageTransp = false;
  vr.pageNo = 0;
  const gst = { op: false, OP: false, opm: 0, iccCmyk: false };
  vr.gst = gst;
  const cmapCache = new Map();
  vr.cmapCache = cmapCache;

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
    for (const [n] of vr.D.xref) {
      const o = vr.D.cache.get(n);
      if (o instanceof Dict && o.has('AF')) collectAF(o);
      if (o instanceof Stream && o.has('AF')) collectAF(o.dict);
    }
  }
  // livello A: contenuti marcati che nella struttura hanno un testo alternativo (ActualText)
  const mcidActual = new Map();
  vr.mcidActual = mcidActual;
  vr.curPage = null;
  if (vr.level === 'A') {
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
    vr.pageNo = i + 1;
    vr.pageTransp = false;
    vr.D.lim.where = vr.where();
    const pd = pg.dict;
    vr.curPage = pd;
    if (P2) {
      for (const k of ['MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox']) {
        const v = R(k === 'MediaBox' ? pg.MediaBox : k === 'CropBox' ? pg.CropBox : pd.get(k));
        if (!Array.isArray(v) || v.length < 4) continue;
        const [a, b, c, d] = v.map(R).map(Number);
        const w = Math.abs(c - a),
          h = Math.abs(d - b);
        if (w < 3 || h < 3 || w > 14400 || h > 14400) add('pageBox', `${k} ${Math.round(w)}×${Math.round(h)}`, vr.where());
      }
      if (pd.has('AA')) add('pageAA', null, vr.where());
    }
    {
      const aa = R(pd.get('AA'));
      if (aa instanceof Dict) for (const [, v] of aa.m) checkAction(v, vr.where());
      if (pd.has('PresSteps')) add('presSteps', null, vr.where());
    }
    const res = R(pg.Resources);
    const grp = R(pd.get('Group'));
    if (grp instanceof Dict && nv(R(grp.get('S'))) === 'Transparency') {
      if (P1) add('group', 'pagina', vr.where());
      else if (grp.has('CS')) vr.checkCS(grp.get('CS'), res);
    }
    const cont = R(pd.get('Contents'));
    const parts = Array.isArray(cont) ? cont.map(R) : [cont];
    const chunks = parts
      .filter(s => s instanceof Stream)
      .map(s => {
        s._doc = vr.D;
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
    vr.walkContent(all, pd.has('Resources') ? res : null, 0, { kind: 'page', inheritedFrom: pd.has('Resources') ? null : res });
    // annotazioni
    const annots = R(pd.get('Annots'));
    for (const ar of Array.isArray(annots) ? annots : []) {
      const a = R(ar);
      if (!(a instanceof Dict) || annotSeen.has(a)) continue;
      annotSeen.add(a);
      vr.checkAnnot(a, res);
    }
    if (P2 && vr.pageTransp && !vr.gOutputCS && !(grp instanceof Dict && grp.has('CS'))) add('transpCS', null, vr.where());
    if (i % 20 === 19) await yieldNow();
  }
  vr.pageNo = 0;
  vr.D.lim.where = null;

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
      vr.checkFont(f, u);
    } catch (e) {}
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
          if (v instanceof Dict) vr.checkFileSpec(v);
        }
      const kids = R(n.get('Kids'));
      if (Array.isArray(kids)) kids.forEach(k => walkN(k, d + 1));
    };
    if (ef) walkN(ef);
  }
  for (const [n] of vr.D.xref) {
    const o = vr.D.cache.get(n);
    if (o instanceof Dict && (nv(R(o.get('Type'))) === 'Filespec' || o.has('EF'))) vr.checkFileSpec(o);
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
        if (X.part !== vr.part) add('pdfaidPart', `dichiarata ${X.partRaw}, verificata ${vr.part}`);
        const confs = P1 ? ['A', 'B'] : ['A', 'B', 'U'];
        if (!confs.includes(X.conf) || (vr.level === 'A' && X.conf !== 'A') || (vr.level === 'U' && !['U', 'A'].includes(X.conf)))
          add('pdfaidConf', X.conf || 'assente');
        for (const k of ['partPfx', 'confPfx', 'amdPfx', 'corrPfx']) if (X[k] != null && X[k] !== 'pdfaid') add('pdfaidPfx', X[k]);
      }
      vr.checkXmpProps(X);
      // proprietà del documento ↔ XMP (PDF/A-1)
      if (P1) vr.checkInfo(X);
    }
  }
  // altri metadati (immagini, pagine…)
  if (P2)
    for (const [n] of vr.D.xref) {
      const o = vr.D.cache.get(n);
      if (o instanceof Stream && o !== metaS && nv(R(o.get('Type'))) === 'Metadata') {
        o._doc = vr.D;
        const x = readXmp(decode(o));
        if (!x.ok) add('xmpSyntax', 'metadati di un oggetto');
        else {
          if (x.bytesAttr) add('xmpBytes');
          if (x.encAttr) add('xmpEncAttr');
          if (x.enc !== 'UTF-8') add('xmpUtf8', x.enc);
        }
      }
    }

  /* --- livello A: struttura logica --- */
  if (vr.level === 'A') {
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
          if (P2) vr.unicodeName(s);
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
  for (const [k, list] of Object.entries(vr.D.lim.hits)) if (RULES[k]) list.forEach(x => add(k, x.v, x.w));
  // colori del dispositivo senza OutputIntent adatto
  const devIssue = (k, set) => set.forEach(p => add(k, null, p || null));
  if (used.rgb.size && vr.gOutputCS !== 'RGB ') devIssue('rgb', used.rgb);
  if (used.cmyk.size && vr.gOutputCS !== 'CMYK') devIssue('cmyk', used.cmyk);
  if (used.gray.size && !vr.gOutputCS) devIssue('gray', used.gray);

  return finish({});

  function finish(extra) {
    const list = [...issues.values()]
      .filter(it => RULES[it.key] && RULES[it.key][vr.part === 1 ? 0 : 1] !== null)
      .map(it => {
        const r = RULES[it.key];
        return {
          key: it.key,
          clause: r[vr.part === 1 ? 0 : 1],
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
      part: vr.part,
      level: vr.level,
      profile: `PDF/A-${vr.part}${vr.level.toLowerCase()}`,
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
export function textStr(s) {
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
