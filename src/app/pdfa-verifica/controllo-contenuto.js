import { Dict, Name, Str, Stream, isName, latin1, nv, textStr } from '../pdfa-verifica.js';
import { decode, iccHeader } from './documento.js';
import { parseCMap, predefRanges } from './font.js';
import { EOFT, Lexer, WS } from './lettura.js';
import { ANN1, ANN2, BMS, OPS, RI } from './regole.js';
/* Verifica PDF/A: colori e profili, uso dei font, il contenuto (operatori, risorse, colori, testo), testi alternativi */
export function verificaContenuto(vr) {
  const where = () => vr.pageNo || null;
  const resGet = (res, cat, key) => {
    res = vr.R(res);
    if (!(res instanceof Dict)) return undefined;
    const c = vr.R(res.get(cat));
    return c instanceof Dict ? c.get(key) : undefined;
  };
  const hasDefault = (res, n) => res && resGet(res, 'ColorSpace', n) !== undefined;
  const devUse = (k, res) => {
    const def = { rgb: 'DefaultRGB', cmyk: 'DefaultCMYK', gray: 'DefaultGray' }[k];
    if (hasDefault(res, def)) {
      checkCS(resGet(res, 'ColorSpace', def), res);
      return;
    }
    vr.used[k].add(where() || 0);
  };
  function checkICC(s) {
    s = vr.R(s);
    if (!(s instanceof Stream)) return;
    if (vr.seenCS.has(s)) return s._icc;
    vr.seenCS.add(s);
    s._doc = vr.D;
    const h = iccHeader(decode(s)),
      N = vr.R(s.get('N'));
    s._icc = h;
    const maxV = vr.P1 ? 3 : 5;
    if (!h || !['prtr', 'mntr', 'scnr', 'spac'].includes(h.cls) || !['RGB ', 'CMYK', 'GRAY', 'Lab '].includes(h.cs) || h.ver >= maxV)
      vr.add('iccIn', h ? `${h.cls.trim()} ${h.cs.trim()} v${h.ver}` : 'profilo illeggibile', where());
    else if (!((N === 1 && h.cs === 'GRAY') || (N === 3 && (h.cs === 'RGB ' || h.cs === 'Lab ')) || (N === 4 && h.cs === 'CMYK')))
      vr.add('iccN', `N=${N}, profilo ${h.cs.trim()}`, where());
    return h;
  }

  function checkCS(cs, res, depth = 0) {
    cs = vr.R(cs);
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
    const k = nv(vr.R(cs[0]));
    if (k === 'ICCBased') {
      const h = checkICC(cs[1]);
      return h && h.cs === 'CMYK' ? 'iccCmyk' : 'icc';
    }
    if (k === 'Indexed' || k === 'I') {
      checkCS(cs[1], res, depth + 1);
      return 'indexed';
    }
    if (k === 'Separation') {
      const nm = vr.R(cs[1]);
      if (vr.P2 && nm instanceof Name) unicodeName(nm);
      checkCS(cs[2], res, depth + 1);
      if (vr.P2 && nm instanceof Name && nm.v !== 'All' && nm.v !== 'None') {
        const sig = sigOf(cs[2]) + '|' + sigOf(cs[3]);
        const prev = vr.sepDefs.get(nm.v);
        if (prev && prev !== sig) vr.add('sepConsist', nm.v);
        else vr.sepDefs.set(nm.v, sig);
      }
      return 'sep';
    }
    if (k === 'DeviceN') {
      const nms = vr.R(cs[1]);
      const cnt = Array.isArray(nms) ? nms.length : 0;
      if (cnt > (vr.P1 ? 8 : 32)) vr.add('devN', cnt);
      if (vr.P2 && Array.isArray(nms)) nms.map(vr.R).forEach(x => x instanceof Name && unicodeName(x));
      checkCS(cs[2], res, depth + 1);
      const attrs = vr.R(cs[4]);
      if (vr.P2 && Array.isArray(nms) && !(attrs instanceof Dict && vr.R(attrs.get('Colorants')) instanceof Dict)) {
        const procN = new Set(['Cyan', 'Magenta', 'Yellow', 'Black', 'None', 'All']);
        const spots = nms.map(vr.R).filter(x => x instanceof Name && !procN.has(x.v));
        if (spots.length) vr.add('colorants', spots.map(x => x.v).join(', '));
      }
      if (attrs instanceof Dict) {
        const col = vr.R(attrs.get('Colorants'));
        if (col instanceof Dict) for (const [, v] of col.m) checkCS(v, res, depth + 1);
        if (vr.P2 && Array.isArray(nms)) {
          const proc = new Set(['Cyan', 'Magenta', 'Yellow', 'Black', 'Red', 'Green', 'Blue', 'Gray', 'None']);
          const pc = vr.R(attrs.get('Process'));
          const pcomp = pc instanceof Dict ? vr.R(pc.get('Components')) : null;
          const pset = new Set(Array.isArray(pcomp) ? pcomp.map(x => nv(vr.R(x))) : []);
          for (const x of nms.map(vr.R))
            if (x instanceof Name && !pset.has(x.v) && !proc.has(x.v) && !(col instanceof Dict && col.has(x.v))) vr.add('colorants', x.v);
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
    o = vr.R(o);
    if (d > 8) return '';
    if (o instanceof Stream) {
      o._doc = vr.D;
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
      vr.add('unicodeName', nm.v);
    }
  }
  function checkRI(n) {
    if (n != null && !RI.has(n)) vr.add('intent', n, where());
  }
  function checkGS(g, res) {
    g = vr.R(g);
    if (!(g instanceof Dict)) return;
    const fresh = !vr.seenGS.has(g);
    vr.seenGS.add(g);
    const sm = vr.R(g.get('SMask'));
    const bm = vr.R(g.get('BM'));
    const bmn = Array.isArray(bm) ? bm.map(vr.R).map(nv) : [nv(bm)];
    const CA = vr.R(g.get('CA')),
      ca = vr.R(g.get('ca'));
    const transp =
      (sm != null && !isName(sm, 'None')) ||
      (typeof CA === 'number' && CA < 1) ||
      (typeof ca === 'number' && ca < 1) ||
      bmn.some(b => b && b !== 'Normal' && b !== 'Compatible');
    if (transp) vr.pageTransp = true;
    if (typeof g.get('OPM') === 'number') vr.gst.opm = g.get('OPM');
    if (g.has('OP')) vr.gst.OP = vr.R(g.get('OP')) === true;
    if (g.has('op')) vr.gst.op = vr.R(g.get('op')) === true;
    else if (g.has('OP')) vr.gst.op = vr.gst.OP;
    if (!fresh) return;
    if (vr.P1) {
      if (sm != null && !isName(sm, 'None')) vr.add('smaskGs', null, where());
      if (bmn.some(b => b && b !== 'Normal' && b !== 'Compatible')) vr.add('bm', bmn.join(','), where());
      if (typeof CA === 'number' && Math.abs(CA - 1) > 1e-6) vr.add('ca', CA, where());
      if (typeof ca === 'number' && Math.abs(ca - 1) > 1e-6) vr.add('caF', ca, where());
    } else {
      bmn.forEach(b => {
        if (b && !BMS.has(b)) vr.add('bm', b, where());
      });
      if (g.has('HTP')) vr.add('htp', null, where());
      const ht = vr.R(g.get('HT'));
      const chkHT = (h, colorant) => {
        h = vr.R(h);
        if (!(h instanceof Dict || h instanceof Stream)) return;
        const t = vr.R(h.get('HalftoneType'));
        if (t !== 1 && t !== 5) vr.add('halftone', t, where());
        if (h.has('HalftoneName')) vr.add('htName', null, where());
        if (t === 5) {
          for (const [k, v] of (h.dict || h).m) if (k !== 'Type' && k !== 'HalftoneType' && k !== 'HalftoneName') chkHT(v, k);
        } else if (colorant !== undefined) {
          const tf = h.has('TransferFunction');
          const proc = colorant === null || ['Cyan', 'Magenta', 'Yellow', 'Black'].includes(colorant);
          if (colorant !== 'Default' && (proc ? tf : !tf)) vr.add('htTransfer', colorant, where());
        }
      };
      if (ht) chkHT(ht, vr.R(ht) instanceof Dict && vr.R(vr.R(ht).get('HalftoneType')) === 5 ? undefined : null);
      if (sm instanceof Dict) {
        const gx = vr.R(sm.get('G'));
        if (gx instanceof Stream) checkXObject(gx, res, 1);
      }
    }
    if (g.has('TR')) vr.add('tr', null, where());
    const tr2 = vr.R(g.get('TR2'));
    if (tr2 != null && !isName(tr2, 'Default')) vr.add('tr2', null, where());
    const ri = vr.R(g.get('RI'));
    if (ri instanceof Name) checkRI(ri.v);
    const font = vr.R(g.get('Font'));
    if (Array.isArray(font)) useFont(font[0], null, 0);
  }
  function checkFilterList(f, inline, w) {
    f = vr.R(f);
    const fl = Array.isArray(f) ? f.map(vr.R) : f ? [f] : [];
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
      if (n === 'LZWDecode' || n === 'LZW' || (vr.P2 && !ok.has(n))) vr.add('lzwInline', n, w);
    }
  }
  function checkImage(s, res, isInline, isSMask) {
    const d = s instanceof Stream ? s.dict : s;
    const g = k =>
      vr.R(d.get(k)) ??
      (isInline
        ? vr.R(d.get({ ColorSpace: 'CS', BitsPerComponent: 'BPC', ImageMask: 'IM', Interpolate: 'I', Filter: 'F', Intent: 'Intent', Decode: 'D' }[k]))
        : undefined);
    if (!isInline) {
      if (d.has('Alternates')) vr.add('alternates', null, where());
      if (d.has('OPI')) vr.add('opi', null, where());
    }
    if (g('Interpolate') === true) vr.add('interpolate', null, where());
    const isMask = g('ImageMask') === true;
    const bpc = g('BitsPerComponent');
    const okB = vr.P1 ? [1, 2, 4, 8] : [1, 2, 4, 8, 16];
    if (isMask) {
      if (bpc != null && bpc !== 1) vr.add('maskBpc', bpc, where());
    } else if (bpc != null && !okB.includes(bpc)) vr.add('bpc', bpc, where());
    const it = g('Intent');
    if (it instanceof Name) checkRI(it.v);
    if (!isInline) {
      const sm = vr.R(d.get('SMask'));
      if (sm) {
        if (vr.P1) vr.add('smaskX', null, where());
        else {
          vr.pageTransp = true;
          if (sm instanceof Stream) checkImage(sm, res, false, true);
        }
      }
      if (typeof vr.R(d.get('SMaskInData')) === 'number' && vr.R(d.get('SMaskInData')) > 0) {
        if (vr.P1) vr.add('smaskX', null, where());
        else vr.pageTransp = true;
      }
      const mk = vr.R(d.get('Mask'));
      if (mk instanceof Stream) checkImage(mk, res, false);
      const f = vr.R(d.get('Filter'));
      const fl = Array.isArray(f) ? f.map(vr.R).map(nv) : [nv(f)];
      if (vr.P2 && fl.includes('JPXDecode') && s instanceof Stream) checkJpx(s.data);
    }
    if (!isMask && !isSMask) {
      const cs = g('ColorSpace');
      if (cs != null) {
        const k = checkCS(cs, res);
        if (k === 'iccCmyk') vr.gst.iccCmyk = true;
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
      if (nc != null && ![1, 3, 4].includes(nc)) vr.add('jpx', `${nc} canali`, where());
      if (colr.length > 1 && colr.filter(c => c.approx === 1).length !== 1) vr.add('jpx', 'più spazi colore', where());
      const c0 = colr.length === 1 ? colr[0] : colr.find(c => c.approx === 1);
      if (c0 && ![1, 2, 3].includes(c0.meth)) vr.add('jpx', 'METH', where());
      if (c0 && c0.enumCS === 19) vr.add('jpx', 'CIEJab', where());
      if (bpcc || (depth != null && (depth < 1 || depth > 38))) vr.add('jpx', 'profondità', where());
    } catch (e) {}
  }
  function checkXObject(x, res, depth, col) {
    x = vr.R(x);
    if (!(x instanceof Stream)) return;
    const st = nv(vr.R(x.get('Subtype')));
    if (st === 'Image') {
      if (!vr.seenX.has(x)) {
        vr.seenX.add(x);
        checkImage(x, res, false);
      } else {
        if (vr.R(x.get('SMask'))) vr.pageTransp = true;
      }
      return;
    }
    if (st === 'PS') {
      vr.add('psX', null, where());
      return;
    }
    if (st !== 'Form') {
      vr.add('psX', st, where());
      return;
    }
    if (x.has('OPI')) vr.add('opi', null, where());
    if (nv(vr.R(x.get('Subtype2'))) === 'PS' || x.has('PS')) vr.add('formPs', null, where());
    if (x.has('Ref')) vr.add('refX', null, where());
    const grp = vr.R(x.get('Group'));
    if (grp instanceof Dict && nv(vr.R(grp.get('S'))) === 'Transparency') {
      if (vr.P1) vr.add('group', 'oggetto grafico', where());
      else {
        vr.pageTransp = true;
        if (grp.has('CS')) checkCS(grp.get('CS'), res);
      }
    }
    if (vr.seenX.has(x) && !x._transp) return;
    if (vr.seenX.has(x)) {
      if (x._transp) vr.pageTransp = true;
      return;
    }
    vr.seenX.add(x);
    const own = vr.R(x.get('Resources'));
    const before = vr.pageTransp;
    vr.pageTransp = false;
    walkContent(decode(x), own instanceof Dict ? own : null, depth + 1, { inheritedFrom: own instanceof Dict ? null : res, kind: 'form', col });
    x._transp = vr.pageTransp;
    vr.pageTransp = before || vr.pageTransp;
  }
  function checkShading(sh, res) {
    sh = vr.R(sh);
    const d = sh instanceof Stream ? sh.dict : sh;
    if (!(d instanceof Dict)) return;
    if (vr.seenSh.has(d)) return;
    vr.seenSh.add(d);
    const k = checkCS(d.get('ColorSpace'), res);
    if (k === 'iccCmyk') vr.gst.iccCmyk = true;
  }
  function checkPattern(pat, res, depth) {
    pat = vr.R(pat);
    const d = pat instanceof Stream ? pat.dict : pat;
    if (!(d instanceof Dict) || vr.seenPat.has(d)) return;
    vr.seenPat.add(d);
    const t = vr.R(d.get('PatternType'));
    if (t === 1 && pat instanceof Stream) {
      const own = vr.R(d.get('Resources'));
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
      const cp = vr.R(f.get('CharProcs')),
        own = vr.R(f.get('Resources'));
      const before = vr.pageTransp;
      vr.pageTransp = false;
      if (cp instanceof Dict)
        for (const [, s] of cp.m) {
          const ss = vr.R(s);
          if (ss instanceof Stream) {
            ss._doc = vr.D;
            walkContent(decode(ss), own instanceof Dict ? own : null, depth + 1, { kind: 'type3', inheritedFrom: own instanceof Dict ? null : res, col });
          }
        }
      f._t3.transp = vr.pageTransp;
      vr.pageTransp = before || vr.pageTransp;
    } else if (f._t3.transp) vr.pageTransp = true;
  }
  // uso di un font: codici mostrati e modo di rendering
  function useFont(f, codesBytes, mode, ctx) {
    f = vr.R(f);
    if (!(f instanceof Dict)) return null;
    let u = vr.fonts.get(f);
    if (!u) {
      u = { dict: f, render: new Set(), invis: new Set(), all: new Set(), pages: new Set(), pua: false };
      vr.fonts.set(f, u);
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

  function fontCMap(f) {
    if (vr.cmapCache.has(f)) return vr.cmapCache.get(f);
    let r = null;
    const enc = vr.R(f.get('Encoding'));
    if (enc instanceof Stream) {
      enc._doc = vr.D;
      r = parseCMap(decode(enc));
    }
    vr.cmapCache.set(f, r);
    return r;
  }
  function splitCodes(f, b) {
    const st = nv(vr.R(f.get('Subtype')));
    if (st !== 'Type0') return [...b];
    const enc = vr.R(f.get('Encoding'));
    const cm = enc instanceof Stream ? fontCMap(f) : null;
    const um = enc instanceof Stream ? vr.R(enc.get('UseCMap')) : null;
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
    res = vr.R(res);
    const resD = res || vr.R(ctx.inheritedFrom) || null;
    const L = new Lexer(bytes, 0, vr.D.lim);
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
      if (vr.P2 && col.fIcc && vr.gst.op && vr.gst.opm === 1) vr.add('opm', null, where());
    };
    const strokeUse = () => {
      if (!col.stroke) {
        devUse('gray', resD);
        col.stroke = true;
      }
      if (vr.P2 && col.sIcc && vr.gst.OP && vr.gst.opm === 1) vr.add('opm', null, where());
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
          if (vr.R(d.get('IM') ?? d.get('ImageMask')) === true) fillUse();
          checkImage(d, resD, true);
          args = [];
          continue;
        }
        if (!OPS.has(op)) {
          if (op !== 'true' && op !== 'false' && op !== 'null') {
            vr.add('undefOp', op, where());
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
            if (q > 28) vr.add('qNest', q, where());
            stack.push({ font, mode, opm: vr.gst.opm, OP: vr.gst.OP, op: vr.gst.op, col: { ...col } });
            break;
          case 'Q':
            if (q > 0) q--;
            {
              const s = stack.pop();
              if (s) {
                font = s.font;
                mode = s.mode;
                vr.gst.opm = s.opm;
                vr.gst.OP = s.OP;
                vr.gst.op = s.op;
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
              const x = vr.R(getRes('XObject', nm0));
              if (x instanceof Stream && nv(vr.R(x.get('Subtype'))) === 'Image' && vr.R(x.get('ImageMask')) === true) fillUse();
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
              const fd = vr.R(font);
              if (fd instanceof Dict && nv(vr.R(fd.get('Subtype'))) === 'Type3') walkType3(fd, resD, depth, col);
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
            pd = vr.R(pd);
            if (op === 'BDC') {
              const mcid = pd instanceof Dict ? vr.R(pd.get('MCID')) : null;
              mc.push({ actual: pd instanceof Dict && (pd.has('ActualText') || (typeof mcid === 'number' && !!vr.mcidActual.get(vr.curPage)?.has(mcid))) });
            }
            if (vr.level === 'A' && pd instanceof Dict) {
              const lg = vr.R(pd.get('Lang'));
              if (lg instanceof Str) vr.checkLang(textStr(lg));
            }
            if (vr.P1 && nm0 === 'OC') vr.add('oc', null, where());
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
    if (inh.length && vr.P2) vr.add('inheritRes', [...new Set(inh)].slice(0, 5).join(', '), where());
  }

  function checkAnnot(a, res) {
    const st = nv(vr.R(a.get('Subtype')));
    if (!(vr.P1 ? ANN1 : ANN2).has(st)) vr.add('annotType', st || '?', where());
    const F = vr.R(a.get('F'));
    if (vr.P1) {
      const CA = vr.R(a.get('CA'));
      if (typeof CA === 'number' && CA !== 1) vr.add('annotCA', CA, where());
      if (typeof F !== 'number' || (F & 4) !== 4 || F & 1 || F & 2 || F & 32) vr.add('annotF', st, where());
      if ((a.has('C') || a.has('IC')) && vr.gOutputCS !== 'RGB ') vr.add('annotC', st, where());
    } else {
      if (st !== 'Popup' && F == null) vr.add('annotF', st, where());
      if (typeof F === 'number' && (F & 1 || F & 2 || (F & 4) !== 4 || F & 32 || F & 256)) vr.add('annotFlags', st, where());
      const rect = vr.R(a.get('Rect'));
      const rr = Array.isArray(rect) ? rect.map(vr.R).map(Number) : null;
      const zero = rr && rr[0] === rr[2] && rr[1] === rr[3];
      if (!zero && st !== 'Popup' && st !== 'Link' && !a.has('AP')) vr.add('annotAP', st, where());
      const CA = vr.R(a.get('CA'));
      if (typeof CA === 'number' && CA < 1) vr.pageTransp = true;
    }
    const ap = vr.R(a.get('AP'));
    if (ap instanceof Dict) {
      if (ap.keys().some(k => k !== 'N')) vr.add('annotAPN', st, where());
      else {
        const N = vr.R(ap.get('N'));
        let ft = nv(vr.R(a.get('FT')));
        let par = vr.R(a.get('Parent'));
        let k = 0;
        while (!ft && par instanceof Dict && k++ < 20) {
          ft = nv(vr.R(par.get('FT')));
          par = vr.R(par.get('Parent'));
        }
        if (st === 'Widget' && ft === 'Btn') {
          if (!(N instanceof Dict) || N instanceof Stream || !N.size) vr.add('annotBtn', null, where());
        } else if (!(N instanceof Stream)) vr.add('annotNStream', st, where());
      }
      // il contenuto degli aspetti
      for (const k of ['N', 'R', 'D']) {
        const v = vr.R(ap.get(k));
        if (v instanceof Stream) checkXObject(v, res, 1);
        else if (v instanceof Dict)
          for (const [, s] of v.m) {
            const ss = vr.R(s);
            if (ss instanceof Stream) checkXObject(ss, res, 1);
          }
      }
    }
    if (a.has('A')) {
      if (st === 'Widget') vr.add('widgetA', null, where());
      else vr.checkAction(a.get('A'), where());
    }
    if (st === 'Widget' && a.has('AA')) vr.add('widgetAA', null, where());
    else {
      const aa = vr.R(a.get('AA'));
      if (aa instanceof Dict) for (const [, v] of aa.m) vr.checkAction(v, where());
    }
    if (st === 'FileAttachment' || a.has('FS')) {
      const fs = vr.R(a.get('FS'));
      if (fs instanceof Dict) vr.checkFileSpec(fs);
    }
  }

  Object.assign(vr, { where, checkCS, unicodeName, walkType3, fontCMap, walkContent, checkAnnot });
}
