import { Dict, Name, Str, Stream, claim, isName, latin1, nv, textStr } from '../pdfa-verifica.js';
import { decode, kidsEl, qn, textOf } from './documento.js';
import { ENC, PREDEF_CMAPS, STD14, cmapOrdering, parseCFF, parseCMap, parseT1, parseTT, uniOfName } from './font.js';
import { EOFT, Lexer } from './lettura.js';
import { NS, PREDEF, SIMPLE } from './xmp.js';
/* Verifica PDF/A: moduli, font (semplici e Type0), allegati, metadati e schemi di estensione */
export function verificaCaratteri(vr) {
  function checkFont(f, u) {
    const fw = [...u.pages][0] || null;
    const type = nv(vr.R(f.get('Type'))),
      st = nv(vr.R(f.get('Subtype'))),
      base = nv(vr.R(f.get('BaseFont')));
    if (type !== 'Font') vr.add('fontType', base, fw);
    if (!['Type1', 'MMType1', 'TrueType', 'Type3', 'Type0', 'CIDFontType0', 'CIDFontType2'].includes(st)) {
      vr.add('fontSub', st, fw);
      return;
    }
    if (st !== 'Type3' && !base) vr.add('fontBase', null, fw);
    if (vr.P2 && base && vr.R(f.get('BaseFont')) instanceof Name) vr.unicodeName(vr.R(f.get('BaseFont')));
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
    const fd = vr.R(f.get('FontDescriptor'));
    const prog = fd instanceof Dict ? vr.R(fd.get('FontFile')) || vr.R(fd.get('FontFile2')) || vr.R(fd.get('FontFile3')) : null;
    const embedded = prog instanceof Stream;
    const isStd = STD14.has(base) && !embedded;
    if (!isStd) {
      if (!f.has('FirstChar')) vr.add('fontFirst', base, fw);
      if (!f.has('LastChar')) vr.add('fontLast', base, fw);
      const W = vr.R(f.get('Widths')),
        fc = vr.R(f.get('FirstChar')),
        lc = vr.R(f.get('LastChar'));
      if (!Array.isArray(W) || W.length !== lc - fc + 1) vr.add('fontWidths', base, fw);
    }
    if (!embedded) {
      if (rendered) vr.add('fontEmb', base, fw);
      return;
    }
    prog._doc = vr.D;
    const ff3 = fd.get('FontFile3') ? vr.R(fd.get('FontFile3')) : null;
    const sub3 = ff3 instanceof Stream ? nv(vr.R(ff3.get('Subtype'))) : null;
    if (sub3 != null && !(sub3 === 'Type1C' || sub3 === 'CIDFontType0C' || (vr.P2 && sub3 === 'OpenType'))) vr.add('fontFileSub', sub3, fw);
    const subset = /^[A-Z]{6}\+/.test(base || '');
    const flags = vr.R(fd.get('Flags')) || 0,
      symbolic = !!(flags & 4);
    const data = decode(prog);
    let prg = null;
    if (fd.get('FontFile2')) prg = parseTT(data);
    else if (fd.get('FontFile')) prg = parseT1(data, vr.R(prog.get('Length1')), vr.R(prog.get('Length2')));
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
      const enc = vr.R(f.get('Encoding'));
      if (!symbolic) {
        const en = enc instanceof Name ? enc.v : enc instanceof Dict ? nv(vr.R(enc.get('BaseEncoding'))) : null;
        const diffs = enc instanceof Dict && enc.has('Differences');
        const diffOk = () => {
          const df = vr.R(enc.get('Differences'));
          return Array.isArray(df) && df.map(vr.R).every(x => !(x instanceof Name) || uniOfName(x.v) != null || x.v === '.notdef');
        };
        if (!(en === 'MacRomanEncoding' || en === 'WinAnsiEncoding') || (diffs && (vr.P1 || !diffOk()))) vr.add('ttEnc', base, fw);
        if (vr.P2 && prg && prg.kind !== 'cff') {
          const n = prg.nCmaps || 0;
          const has30 = !!prg.cmaps?.['3,0'];
          if (has30 ? n <= 1 : n <= 0) vr.add('ttCmapNS', base, fw);
        }
      } else {
        if (enc != null) vr.add('ttSymEnc', base, fw);
        if (prg && prg.cmaps) {
          const n = prg.nCmaps || 0;
          if (vr.P1 ? n !== 1 : !(n === 1 || prg.cmaps['3,0'])) vr.add('ttCmap', base, fw);
        }
      }
    }
    // glifi e larghezze
    if (!prg) return;
    const W = vr.R(f.get('Widths')),
      fc = vr.R(f.get('FirstChar')) ?? 0;
    const mw = vr.R(fd.get('MissingWidth')) ?? 0;
    const enc = vr.R(f.get('Encoding'));
    const diff = new Map();
    if (enc instanceof Dict) {
      const df = vr.R(enc.get('Differences'));
      let c = 0;
      if (Array.isArray(df))
        for (const x of df.map(vr.R)) {
          if (typeof x === 'number') c = x;
          else if (x instanceof Name) diff.set(c++, x.v);
        }
    }
    const baseEnc = enc instanceof Name ? enc.v : enc instanceof Dict ? nv(vr.R(enc.get('BaseEncoding'))) : null;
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
      if (isR && present === false) vr.add('glyph', `${base}: codice ${c}`, fw);
      if (vr.P2 && gname === '.notdef') vr.add('notdef', `${base}: codice ${c}`, fw);
      if (isR && present && progW != null) {
        const dw = Array.isArray(W) && c - fc >= 0 && c - fc < W.length ? vr.R(W[c - fc]) : mw;
        if (typeof dw === 'number' && Math.abs(dw - progW) > 1) vr.add('width', `${base}: codice ${c} (${Math.round(dw)} invece di ${Math.round(progW)})`, fw);
      }
      if (vr.unicodeLevel)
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
      const cs = vr.R(fd.get('CharSet'));
      const progNames = prg.kind === 't1' ? [...prg.names] : prg.glyphNames.filter(Boolean);
      if (cs == null) {
        if (vr.P1) vr.add('charset', base, fw);
      } else {
        const list = new Set(
          (cs instanceof Str ? latin1(cs.b) : '')
            .split('/')
            .map(s => s.trim())
            .filter(Boolean),
        );
        const need = vr.P1 ? [...usedNames] : progNames;
        if (!need.filter(n => n && n !== '.notdef').every(n => list.has(n))) vr.add('charset', base, fw);
      }
    }
  }
  function toUnicodeOf(f) {
    const t = vr.R(f.get('ToUnicode'));
    if (t instanceof Stream) {
      t._doc = vr.D;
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
        vr.add('toUni', `${base}: codice ${c}`, fw);
        return;
      }
      s = fb;
    }
    if (/[\u0000﻿￾]/.test(s)) vr.add('toUniBad', `${base}: codice ${c}`, fw);
    if (vr.level === 'A' && vr.P2 && /[-]/.test(s) && !(u.withActual && u.withActual.has(c))) vr.add('pua', `${base}: codice ${c}`, fw);
  }
  function checkType3(f, u, fw) {
    const cp = vr.R(f.get('CharProcs'));
    const res = vr.R(f.get('Resources'));
    const enc = vr.R(f.get('Encoding'));
    const diff = new Map();
    if (enc instanceof Dict) {
      const df = vr.R(enc.get('Differences'));
      let c = 0;
      if (Array.isArray(df))
        for (const x of df.map(vr.R)) {
          if (typeof x === 'number') c = x;
          else if (x instanceof Name) diff.set(c++, x.v);
        }
    }
    if (!f.has('FirstChar')) vr.add('fontFirst', 'Type3', fw);
    if (!f.has('LastChar')) vr.add('fontLast', 'Type3', fw);
    const W = vr.R(f.get('Widths')),
      fc = vr.R(f.get('FirstChar')),
      lc = vr.R(f.get('LastChar'));
    if (!Array.isArray(W) || W.length !== lc - fc + 1) vr.add('fontWidths', 'Type3', fw);
    if (f._t3 === undefined) vr.walkType3(f, null, 1, null);
    const toU = vr.unicodeLevel ? toUnicodeOf(f) : null;
    for (const c of u.all) {
      const gn = diff.get(c);
      const present = gn != null && cp instanceof Dict && cp.has(gn);
      if (u.render.has(c) && !present) vr.add('glyph', `Type3: codice ${c}`, fw);
      if (u.render.has(c) && present && Array.isArray(W) && c - fc >= 0 && c - fc < W.length) {
        const ps = vr.R(cp.get(gn));
        if (ps instanceof Stream) {
          ps._doc = vr.D;
          const L = new Lexer(decode(ps));
          const nums = [];
          for (let k = 0; k < 12; k++) {
            const t = L.tok();
            if (t === EOFT) break;
            if (t && t.num !== undefined) nums.push(t.num);
            else {
              if (t && (t.kw === 'd0' || t.kw === 'd1')) {
                const wx = nums[t.kw === 'd0' ? nums.length - 2 : nums.length - 6];
                const dw = vr.R(W[c - fc]);
                if (typeof wx === 'number' && typeof dw === 'number' && Math.abs(wx - dw) > 1)
                  vr.add('width', `Type3: codice ${c} (${dw} invece di ${wx})`, fw);
              }
              break;
            }
          }
        }
      }
      if (vr.P2 && (gn == null || gn === '.notdef')) vr.add('notdef', `Type3: codice ${c}`, fw);
      if (vr.unicodeLevel)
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
    const base = nv(vr.R(f.get('BaseFont')));
    const encO = vr.R(f.get('Encoding'));
    const cmapName = encO instanceof Name ? encO.v : encO instanceof Stream ? nv(vr.R(encO.get('CMapName'))) || vr.fontCMap(f)?.name : null;
    const df = vr.R(f.get('DescendantFonts'));
    const cf = Array.isArray(df) ? vr.R(df[0]) : null;
    if (!(cf instanceof Dict)) return;
    const cst = nv(vr.R(cf.get('Subtype')));
    if (nv(vr.R(cf.get('Type'))) !== 'Font') vr.add('fontType', base, fw);
    if (!['CIDFontType0', 'CIDFontType2'].includes(cst)) vr.add('fontSub', cst, fw);
    // CMap
    if (encO instanceof Name) {
      if (!(vr.P1 ? ['Identity-H', 'Identity-V'].includes(encO.v) : PREDEF_CMAPS.has(encO.v))) vr.add('cmapEmb', encO.v, fw);
    } else if (encO instanceof Stream) {
      const cm = vr.fontCMap(f);
      const dw = vr.R(encO.get('WMode'));
      if (cm && (dw ?? 0) !== (cm.wmode ?? 0) && (dw != null || cm.wmode != null)) vr.add('cmapWMode', null, fw);
      const um = vr.R(encO.get('UseCMap'));
      const refName =
        um instanceof Name ? um.v : um instanceof Stream ? nv(vr.R(um.get('CMapName'))) || ((um._doc = vr.D), parseCMap(decode(um)).name) : cm?.usecmap || null;
      if (vr.P2 && refName && !PREDEF_CMAPS.has(refName)) vr.add('cmapRef', refName, fw);
      if (cm)
        for (const r of cm.cid)
          if (r[2] + (r[1] - r[0]) > 65535) {
            vr.add('cidMax', r[2] + (r[1] - r[0]), fw);
            break;
          }
    }
    // CIDSystemInfo
    if (cmapName !== 'Identity-H' && cmapName !== 'Identity-V') {
      const si = vr.R(cf.get('CIDSystemInfo'));
      const reg = si instanceof Dict ? textStr(vr.R(si.get('Registry'))) : null,
        ord = si instanceof Dict ? textStr(vr.R(si.get('Ordering'))) : null,
        sup = si instanceof Dict ? vr.R(si.get('Supplement')) : null;
      let cReg = null,
        cOrd = null,
        cSup = null;
      if (encO instanceof Stream) {
        const s2 = vr.R(encO.get('CIDSystemInfo'));
        if (s2 instanceof Dict) {
          cReg = textStr(vr.R(s2.get('Registry')));
          cOrd = textStr(vr.R(s2.get('Ordering')));
          cSup = vr.R(s2.get('Supplement'));
        } else {
          const cm = vr.fontCMap(f);
          cReg = cm?.reg;
          cOrd = cm?.ord;
          cSup = cm?.sup;
        }
      } else if (encO instanceof Name) {
        cReg = 'Adobe';
        cOrd = cmapOrdering(encO.v);
        cSup = sup;
      }
      if (!(ord != null && ord === cOrd && reg != null && reg === cReg && (vr.P1 || (sup != null && cSup != null && sup <= cSup))))
        vr.add('cidSysInfo', base, fw);
    }
    const fd = vr.R(cf.get('FontDescriptor'));
    const prog = fd instanceof Dict ? vr.R(fd.get('FontFile2')) || vr.R(fd.get('FontFile3')) || vr.R(fd.get('FontFile')) : null;
    const embedded = prog instanceof Stream;
    if (vr.P2 && cf.get('BaseFont') && vr.R(cf.get('BaseFont')) instanceof Name) vr.unicodeName(vr.R(cf.get('BaseFont')));
    {
      const c2 = vr.R(cf.get('CIDToGIDMap'));
      if (cst === 'CIDFontType2' && (vr.P1 ? u.render.size > 0 : embedded) && !(c2 instanceof Stream || isName(c2, 'Identity'))) vr.add('cidToGid', base, fw);
    }
    if (!embedded) {
      if (u.render.size) vr.add('fontEmb', base, fw);
      return;
    }
    prog._doc = vr.D;
    const ff3 = vr.R(fd.get('FontFile3'));
    const sub3 = ff3 instanceof Stream ? nv(vr.R(ff3.get('Subtype'))) : null;
    if (sub3 != null && !(sub3 === 'Type1C' || sub3 === 'CIDFontType0C' || (vr.P2 && sub3 === 'OpenType'))) vr.add('fontFileSub', sub3, fw);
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
    const cm = encO instanceof Stream ? vr.fontCMap(f) : null;
    const toCid = code => {
      if (!cm) return cmapName === 'Identity-H' || cmapName === 'Identity-V' ? code : null;
      for (const r of cm.cid) if (code >= r[0] && code <= r[1]) return r[2] + code - r[0];
      return 0;
    };
    const c2g = vr.R(cf.get('CIDToGIDMap'));
    const mapB = c2g instanceof Stream ? ((c2g._doc = vr.D), decode(c2g)) : null;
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
    const subset = /^[A-Z]{6}\+/.test(base || '') || /^[A-Z]{6}\+/.test(nv(vr.R(cf.get('BaseFont'))) || '');
    if (subset && prg) {
      const cs = vr.R(fd.get('CIDSet'));
      if (!(cs instanceof Stream)) {
        if (vr.P1) vr.add('cidset', base, fw);
      } else {
        cs._doc = vr.D;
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
        if (!ok) vr.add('cidset', base, fw);
      }
    }
    // glifi e larghezze
    const dwv = vr.R(cf.get('DW')) ?? 1000;
    const Wm = new Map();
    const warr = vr.R(cf.get('W'));
    if (Array.isArray(warr)) {
      const a = warr.map(vr.R);
      for (let k = 0; k < a.length;) {
        const c0 = a[k];
        if (Array.isArray(vr.R(a[k + 1]))) {
          vr.R(a[k + 1])
            .map(vr.R)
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
    const toU = vr.unicodeLevel ? toUnicodeOf(f) : null;
    const ordering = (() => {
      const si = vr.R(cf.get('CIDSystemInfo'));
      return si instanceof Dict ? textStr(vr.R(si.get('Ordering'))) : null;
    })();
    for (const code of u.all) {
      if (code < 0) {
        if (u.render.has(code)) vr.add('glyph', `${base}: codice incompleto`, fw);
        if (vr.P2) vr.add('notdef', `${base}: codice incompleto`, fw);
        continue;
      }
      const cid = toCid(code);
      if (cid != null && cid > 65535) vr.add('cidMax', cid, fw);
      const g = cid == null ? null : gidOf(cid);
      const present = presentGid(g);
      if (u.render.has(code) && present === false) vr.add('glyph', `${base}: CID ${cid}`, fw);
      if (vr.P2 && present === false) vr.add('notdef', `${base}: CID ${cid}`, fw);
      if (u.render.has(code) && present && prg) {
        const pw = prg.kind === 'cff' ? prg.width(g) : prg.adv(g);
        const dw = Wm.has(cid) ? Wm.get(cid) : dwv;
        if (pw != null && typeof dw === 'number' && Math.abs(pw - dw) > 1)
          vr.add('width', `${base}: CID ${cid} (${Math.round(dw)} invece di ${Math.round(pw)})`, fw);
      }
      if (vr.unicodeLevel)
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
    if (vr.efSeen.has(fs)) return;
    vr.efSeen.add(fs);
    if (!fs.has('EF')) return;
    if (vr.P1) {
      vr.add('ef');
      return;
    }
    if (!(fs.has('F') && fs.has('UF'))) vr.add('efFUF');
    const ef = vr.R(fs.get('EF'));
    const s = ef instanceof Dict ? vr.R(ef.get('F')) || vr.R(ef.get('UF')) : null;
    if (vr.part === 2) {
      if (s instanceof Stream) {
        s._doc = vr.D;
        const eb = decode(s);
        const c = claim(eb);
        if (!c || (c.part !== 1 && c.part !== 2)) vr.add('efPdfa', vr.nameOfFs(fs));
      }
    } else {
      const sub = s instanceof Stream ? vr.R(s.get('Subtype')) : null;
      if (!(sub instanceof Name) || !/^[-\w+.]+\/[-\w+.]+$/.test(sub.v)) vr.add('efMime', vr.nameOfFs(fs));
      if (!fs.has('AFRelationship')) vr.add('efAFRel', vr.nameOfFs(fs));
      if (!vr.afSet.has(fs)) vr.add('efAssoc', vr.nameOfFs(fs));
    }
  }

  function checkXmpProps(X) {
    // schemi di estensione presenti
    const defined = new Map();
    vr.customTypes.clear();
    const extP = X.props.filter(p => p.ns === NS.pdfaExtension);
    for (const p of extP) {
      if (p.local !== 'schemas' || p.pfx !== 'pdfaExtension') {
        vr.add('extSchema', 'contenitore');
        continue;
      }
      const bag = p.el && kidsEl(p.el)[0];
      if (!bag || qn(bag).ns !== NS.rdf || qn(bag).local !== 'Bag') {
        vr.add('extSchema', 'contenitore non è un Bag');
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
        const vtDefined = vr.customTypes,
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
        if (bad) vr.add('extSchema', nsU || '');
        if (nsU) {
          const m = defined.get(nsU) || new Map();
          props.forEach((v, k) => m.set(k, v));
          defined.set(nsU, m);
        }
      }
    }
    const pre = PREDEF[vr.P1 ? 1 : 2];
    for (const p of X.props) {
      if (p.ns === NS.pdfaExtension) continue;
      const m = pre.get(p.ns),
        ext = defined.get(p.ns);
      const ty = m && m.has(p.local) ? m.get(p.local) : ext && ext.has(p.local) ? normType(ext.get(p.local)) : undefined;
      if (ty === undefined) {
        vr.add('xmpProp', `${p.pfx ? p.pfx + ':' : ''}${p.local}`);
        continue;
      }
      if (ty && !typeOk(p, ty)) vr.add('xmpType', `${p.pfx}:${p.local}`);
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
    if (vr.customTypes.has(t)) return 'Custom:' + t;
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
      const ct = vr.customTypes.get(ty.slice(7));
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
    const info = vr.R(vr.D.trailers[0]?.get('Info'));
    if (!(info instanceof Dict)) return;
    const iv = k => {
      if (!info.has(k)) return null;
      const v = vr.R(info.get(k));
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
    if (t != null && t !== xv(NS.dc, 'title', 'lang')) vr.add('infoTitle');
    const a = iv('Author');
    if (a != null) {
      const cr = xv(NS.dc, 'creator', 'seq');
      if (!Array.isArray(cr) || cr.length !== 1 || cr[0] !== a) vr.add('infoAuthor');
    }
    const s = iv('Subject');
    if (s != null && s !== xv(NS.dc, 'description', 'lang')) vr.add('infoSubject');
    const kw = iv('Keywords');
    if (kw != null && kw !== xv(NS.pdf, 'Keywords')) vr.add('infoKeywords');
    const c = iv('Creator');
    if (c != null && c !== xv(NS.xmp, 'CreatorTool')) vr.add('infoCreator');
    const pr = iv('Producer');
    if (pr != null && pr !== xv(NS.pdf, 'Producer')) vr.add('infoProducer');
    const cd = iv('CreationDate');
    if (cd != null && !sameDate(cd, xv(NS.xmp, 'CreateDate'))) vr.add('infoDate');
    const md = iv('ModDate');
    if (md != null && !sameDate(md, xv(NS.xmp, 'ModifyDate'))) vr.add('infoModDate');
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

  Object.assign(vr, { checkFont, checkFileSpec, checkXmpProps, checkInfo });
}
