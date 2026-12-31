import { sec, workspace } from '../app/attrezzi-pdf.js';
import { fmtSize, plural, seg, showResult, stripExt } from '../app/avvio.js';
import { DocStruct } from '../app/docstruct.js';
import { Errors, codedError } from '../app/errori.js';
import { h, ic } from '../app/fondamenta.js';
import { Busy, withBusy } from '../app/lavori.js';
import { JSZip, PDFLib, librerie } from '../app/librerie.js';
import { DocxIn, TextIn, XlsxIn } from './leggi.js';
import { FlowPdf, TagPdf } from './tag-pdf.js';
/* Office in PDF: PowerPoint e strumento di conversione */
/* ---------- PowerPoint (.pptx) → pagine (una per diapositiva) ----------
   Ogni forma va al suo posto: caselle di testo (anche quelle che ereditano posizione e stile dal layout e dallo schema),
   elenchi puntati, colori del tema, sfondi, rettangoli colorati, immagini e tabelle. Il titolo della diapositiva è un H1. */
const PptxIn = (() => {
  const parse = s => new DOMParser().parseFromString(s, 'application/xml');
  const desc = (n, tag) => (n ? [...n.getElementsByTagNameNS('*', tag)] : []);
  const kids = (n, tag) => (n ? [...n.childNodes].filter(c => c.nodeType === 1 && (!tag || c.localName === tag)) : []);
  const kid = (n, tag) => kids(n, tag)[0] || null;
  const path = (base, t) => {
    if (t.startsWith('/')) return t.slice(1);
    const parts = base.split('/').slice(0, -1);
    for (const x of t.split('/')) {
      if (x === '..') parts.pop();
      else if (x !== '.') parts.push(x);
    }
    return parts.join('/');
  };
  const EMU = 12700;
  async function read(bytes, notes) {
    const z = await JSZip.loadAsync(bytes);
    const txt = async p => (await z.file(p)?.async('string')) || null;
    const pres = await txt('ppt/presentation.xml');
    if (!pres) throw codedError('Il file non contiene una presentazione PowerPoint leggibile.', 'FORMAT');
    const pd = parse(pres);
    const sz = desc(pd, 'sldSz')[0];
    const W = sz ? +sz.getAttribute('cx') / EMU : 720,
      H = sz ? +sz.getAttribute('cy') / EMU : 405;
    const relsOf = async p => {
      const r = await txt(p.replace(/([^/]+)$/, '_rels/$1.rels'));
      const o = {};
      if (r)
        for (const e of desc(parse(r), 'Relationship'))
          o[e.getAttribute('Id')] = {
            t: path(p, e.getAttribute('Target')),
            type: e.getAttribute('Type') || '',
            ext: e.getAttribute('TargetMode') === 'External',
          };
      return o;
    };
    const presRels = await relsOf('ppt/presentation.xml');
    // tema: colori e caratteri
    const theme = { colors: {}, minor: 'sans', major: 'sans' };
    const themeRel = Object.values(presRels).find(r => /theme/.test(r.type));
    let masterTheme = null;
    const loadTheme = async p => {
      const t = await txt(p);
      if (!t) return;
      const td = parse(t);
      for (const n of ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink']) {
        const e = desc(td, n)[0];
        const v = e && (desc(e, 'srgbClr')[0]?.getAttribute('val') || desc(e, 'sysClr')[0]?.getAttribute('lastClr'));
        if (v) theme.colors[n] = v;
      }
      const lat = tag => desc(desc(td, tag)[0], 'latin')[0]?.getAttribute('typeface');
      theme.minor = FlowPdf.famOf(lat('minorFont'));
      theme.major = FlowPdf.famOf(lat('majorFont'));
    };
    if (themeRel) await loadTheme(themeRel.t);
    const MAP = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
    const clr = n => {
      if (!n) return null;
      const s = kid(n, 'srgbClr'),
        sc = kid(n, 'schemeClr'),
        sy = kid(n, 'sysClr');
      let hex = s ? s.getAttribute('val') : sc ? theme.colors[MAP[sc.getAttribute('val')] || sc.getAttribute('val')] : sy ? sy.getAttribute('lastClr') : null;
      if (!hex) return null;
      const node = s || sc || sy;
      const lm = kid(node, 'lumMod'),
        lo = kid(node, 'lumOff'),
        sh = kid(node, 'shade'),
        ti = kid(node, 'tint');
      if (lm || lo || sh || ti) {
        let [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
        const f = lm ? +lm.getAttribute('val') / 1e5 : 1,
          o = lo ? +lo.getAttribute('val') / 1e5 : 0;
        if (lm || lo) [r, g, b] = [r, g, b].map(v => Math.min(255, v * f + 255 * o));
        if (sh) [r, g, b] = [r, g, b].map(v => (v * +sh.getAttribute('val')) / 1e5);
        if (ti) [r, g, b] = [r, g, b].map(v => 255 - ((255 - v) * +ti.getAttribute('val')) / 1e5);
        hex = [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
      }
      return '#' + hex;
    };
    const fillOf = sp => {
      if (!sp) return undefined;
      if (kid(sp, 'noFill')) return null;
      const f = kid(sp, 'solidFill');
      return f ? clr(f) : undefined;
    };
    // segnaposto: posizione e testo predefinito dal layout e dallo schema
    const phKey = sp => {
      const ph = desc(kid(kid(sp, 'nvSpPr'), 'nvPr'), 'ph')[0];
      return ph ? { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') || '' } : null;
    };
    const phIndex = doc => {
      const o = [];
      for (const sp of desc(doc, 'sp')) {
        const k = phKey(sp);
        if (k) o.push({ k, sp });
      }
      return o;
    };
    const findPh = (list, k) =>
      list.find(x => k.idx && x.k.idx === k.idx) ||
      list.find(x => x.k.type === k.type) ||
      list.find(x => (k.type === 'ctrTitle' && x.k.type === 'title') || (k.type === 'subTitle' && x.k.type === 'body'));
    const xfrmOf = sp => {
      const x = desc(kid(sp, 'spPr') || (kid(sp, 'xfrm') && sp), 'xfrm')[0] || kid(sp, 'xfrm');
      if (!x) return null;
      const off = kid(x, 'off'),
        ext = kid(x, 'ext');
      return off && ext
        ? { x: +off.getAttribute('x') / EMU, y: +off.getAttribute('y') / EMU, w: +ext.getAttribute('cx') / EMU, h: +ext.getAttribute('cy') / EMU }
        : null;
    };
    const lvlSize = (st, lvl) => {
      const l = st && desc(st, `lvl${lvl}pPr`)[0];
      const d = l && kid(l, 'defRPr');
      return d && d.getAttribute('sz') ? +d.getAttribute('sz') / 100 : null;
    };
    // proprietà di un livello lungo la catena forma → layout → schema → stili del testo dello schema
    const lvlOf = (chain, lvl) => chain.map(st => st && desc(st, `lvl${lvl}pPr`)[0]).filter(Boolean);
    const firstAttr = (els, a) => {
      for (const e of els) if (e.getAttribute(a) != null) return e.getAttribute(a);
      return null;
    };
    const firstKid = (els, tag) => {
      for (const e of els) {
        const k = kid(e, tag);
        if (k) return k;
      }
      return null;
    };
    const firstDef = (els, f) => {
      for (const e of els) {
        const d = kid(e, 'defRPr');
        if (d) {
          const v = f(d);
          if (v != null) return v;
        }
      }
      return null;
    };
    const slides = [];
    let skipped = 0,
      images = 0,
      charts = 0;
    const ids = desc(pd, 'sldId');
    for (const [si, sid] of ids.entries()) {
      const rid = sid.getAttribute('r:id') || sid.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const sp = presRels[rid]?.t;
      if (!sp) continue;
      const sx = await txt(sp);
      if (!sx) continue;
      const sd = parse(sx);
      if (sd.documentElement.getAttribute('show') === '0') continue;
      const rels = await relsOf(sp);
      const layP = Object.values(rels).find(r => /slideLayout/.test(r.type))?.t;
      const layD = layP ? parse(await txt(layP)) : null,
        layRels = layP ? await relsOf(layP) : {};
      const masP = Object.values(layRels).find(r => /slideMaster/.test(r.type))?.t;
      const masD = masP ? parse(await txt(masP)) : null,
        masRels = masP ? await relsOf(masP) : {};
      const layPh = layD ? phIndex(layD) : [],
        masPh = masD ? phIndex(masD) : [];
      const tStyles = masD ? desc(masD, 'txStyles')[0] : null;
      // sfondo: della diapositiva, del layout o dello schema
      const bgOf = d => {
        const bg = d && desc(d, 'bg')[0];
        if (!bg) return undefined;
        const pr = kid(bg, 'bgPr');
        if (pr) return fillOf(pr) || undefined;
        const ref = kid(bg, 'bgRef');
        return ref ? clr(ref) : undefined;
      };
      const bg = bgOf(sd) ?? bgOf(layD) ?? bgOf(masD) ?? '#FFFFFF';
      const out = [{ type: 'newpage' }, { type: 'abs', kind: 'rect', x: 0, y: 0, w: W, h: H, fill: bg }];
      const img = async (blip, relMap, base) => {
        const r = blip && (blip.getAttribute('r:embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed'));
        const t = relMap[r];
        if (!t || t.ext) {
          skipped++;
          return null;
        }
        const b = await z.file(t.t)?.async('uint8array');
        if (!b) {
          skipped++;
          return null;
        }
        if (b[0] === 0x89 && b[1] === 0x50) return { kind: 'png', bytes: b };
        if (b[0] === 0xff && b[1] === 0xd8) return { kind: 'jpg', bytes: b };
        try {
          const bmp = await createImageBitmap(new Blob([b]));
          const c = document.createElement('canvas');
          c.width = bmp.width;
          c.height = bmp.height;
          c.getContext('2d').drawImage(bmp, 0, 0);
          const bl = await new Promise(r => c.toBlob(r, 'image/png'));
          return { kind: 'png', bytes: new Uint8Array(await bl.arrayBuffer()) };
        } catch {
          skipped++;
          return null;
        }
      };
      // testo di una forma → paragrafi
      const textBlocks = (spEl, inh, isTitle, phType) => {
        const tb = kid(spEl, 'txBody');
        if (!tb) return [];
        const bp = kid(tb, 'bodyPr'),
          na = desc(bp, 'normAutofit')[0];
        const scale = na && na.getAttribute('fontScale') ? +na.getAttribute('fontScale') / 1e5 : 1;
        const lst = kid(tb, 'lstStyle');
        const master = isTitle ? kid(tStyles, 'titleStyle') : phType ? kid(tStyles, 'bodyStyle') : kid(tStyles, 'otherStyle');
        const out = [];
        for (const p of kids(tb, 'p')) {
          const pPr = kid(p, 'pPr'),
            lvl = +(pPr?.getAttribute('lvl') || 0) + 1;
          const base = (lvlSize(lst, lvl) || lvlSize(inh?.lst, lvl) || lvlSize(inh?.lst2, lvl) || lvlSize(master, lvl) || (isTitle ? 32 : 18)) * scale;
          const L = [pPr, ...lvlOf([lst, inh?.lst, inh?.lst2, master], lvl)].filter(Boolean);
          const inhColor = firstDef(L, d => clr(kid(d, 'solidFill'))),
            inhBold = firstDef(L, d => (d.getAttribute('b') != null ? d.getAttribute('b') === '1' : null));
          const runs = [];
          for (const r of kids(p)) {
            if (r.localName !== 'r' && r.localName !== 'fld' && r.localName !== 'br') continue;
            if (r.localName === 'br') {
              runs.push({ t: '\n', size: base });
              continue;
            }
            const rp = kid(r, 'rPr');
            const t = kid(r, 't')?.textContent ?? '';
            const f = desc(rp, 'latin')[0]?.getAttribute('typeface');
            runs.push({
              t,
              size: rp?.getAttribute('sz') ? (+rp.getAttribute('sz') / 100) * scale : base,
              b: rp?.getAttribute('b') != null ? rp.getAttribute('b') === '1' : !!inhBold,
              i: rp?.getAttribute('i') === '1',
              u: !!rp?.getAttribute('u') && rp.getAttribute('u') !== 'none',
              s: rp?.getAttribute('strike') && rp.getAttribute('strike') !== 'noStrike',
              color: clr(kid(rp, 'solidFill')) || inh?.color || inhColor || (theme.colors.dk1 ? '#' + theme.colors.dk1 : null),
              fam: f ? (/^\+mj/.test(f) ? theme.major : /^\+mn/.test(f) ? theme.minor : FlowPdf.famOf(f)) : isTitle ? theme.major : theme.minor,
            });
          }
          const algn = firstAttr(L, 'algn') || (phType === 'ctrTitle' || phType === 'subTitle' ? 'ctr' : 'l');
          // segno dell'elenco: il primo indicato lungo la catena (un «nessun segno» più vicino vince)
          let buNone = false,
            buChar = null,
            buAuto = null;
          for (const e of L) {
            if (kid(e, 'buNone')) {
              buNone = true;
              break;
            }
            const c = kid(e, 'buChar');
            if (c) {
              buChar = c.getAttribute('char');
              break;
            }
            const a = kid(e, 'buAutoNum');
            if (a) {
              buAuto = a;
              break;
            }
          }
          const bullet = !buNone && runs.some(r => String(r.t).trim()) && !!(buChar || buAuto);
          const blk = {
            type: 'p',
            role: isTitle ? 'H1' : 'P',
            runs: runs.length ? runs : [{ t: '', size: base }],
            size: base,
            fam: isTitle ? theme.major : theme.minor,
            align: { ctr: 'center', r: 'right', just: 'justify' }[algn] || 'left',
            after: base * 0.25,
            lh: 1.08,
            color: inh?.color,
          };
          if (bullet) {
            blk.marker = buAuto ? `${out.filter(b => b.marker).length + 1}.` : buChar && !/[-]/.test(buChar) ? buChar : '•';
            blk.left = base * 0.9 * lvl;
            blk.hang = base * 0.8;
            blk.markerColor = blk.runs[0]?.color || '#000000';
          }
          out.push(blk);
        }
        return out;
      };
      // grafici (DrawingML Chart): si disegnano dai valori memorizzati nel file (colonne, barre, linee, aree, torte)
      const chartBlocks = async (cx, relMap, box, off) => {
        const cr = cx.getAttribute('r:id') || cx.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        const t = relMap[cr];
        if (!t) return null;
        const xml = await txt(t.t);
        if (!xml) return null;
        const cd = parse(xml),
          plot = desc(cd, 'plotArea')[0];
        if (!plot) return null;
        const kinds = ['barChart', 'bar3DChart', 'lineChart', 'line3DChart', 'areaChart', 'pieChart', 'pie3DChart', 'doughnutChart'];
        const ch = kids(plot).find(k => kinds.includes(k.localName));
        if (!ch) return null;
        const kind = ch.localName.replace('3D', '').replace('Chart', ''),
          dir = kid(ch, 'barDir')?.getAttribute('val') || 'col',
          grp = kid(ch, 'grouping')?.getAttribute('val') || 'clustered';
        const ptsOf = n => {
          const c = n && (desc(n, 'numCache')[0] || desc(n, 'strCache')[0] || desc(n, 'strLit')[0] || desc(n, 'numLit')[0]);
          return c ? desc(c, 'pt').map(p => ({ i: +p.getAttribute('idx'), v: kid(p, 'v')?.textContent ?? '' })) : [];
        };
        const ACC = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].map(a => '#' + (theme.colors[a] || '4472C4'));
        const series = kids(ch, 'ser').map((s, k) => {
          const name =
            ptsOf(kid(s, 'tx'))
              .map(p => p.v)
              .join(' ') || `Serie ${k + 1}`;
          const cats = ptsOf(kid(s, 'cat')),
            vals = ptsOf(kid(s, 'val'));
          const n = Math.max(cats.length, vals.length, ...vals.map(v => v.i + 1));
          const v = Array.from({ length: n }, (_, i) => {
            const p = vals.find(x => x.i === i);
            return p ? +p.v || 0 : 0;
          });
          const c = Array.from({ length: n }, (_, i) => cats.find(x => x.i === i)?.v ?? String(i + 1));
          const col = fillOf(kid(s, 'spPr')) || clr(desc(kid(kid(s, 'spPr'), 'ln'), 'solidFill')[0]) || ACC[k % 6];
          const pc = kids(s, 'dPt').map(d => ({ i: +kid(d, 'idx')?.getAttribute('val'), c: fillOf(kid(d, 'spPr')) }));
          return { name, v, c, col, pc };
        });
        if (!series.length) return null;
        const title =
          desc(desc(cd, 'title')[0], 't')
            .map(x => x.textContent)
            .join('') || '';
        const fmt = x =>
          Math.abs(x) >= 1e6
            ? (x / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' mln'
            : x.toLocaleString('it-IT', { maximumFractionDigits: 2 });
        const out = [],
          label = (x, y, w, h, t, size, al = 'center', color = '#404040', b = false) =>
            out.push({
              type: 'abs',
              kind: 'frame',
              x,
              y,
              w,
              h,
              l: 0,
              r: 0,
              t: 0,
              b: 0,
              anchor: 'ctr',
              blocks: [{ type: 'p', role: 'Artifact', runs: [{ t, size, color, b }], size, align: al, after: 0, lh: 1, fit: true }],
            });
        const pad = Math.min(box.w, box.h) * 0.06,
          FS = Math.max(9, Math.min(14, box.h / 22)); // scritte proporzionate al grafico
        let x0 = box.x + pad,
          y0 = box.y + pad,
          w = box.w - 2 * pad,
          h = box.h - 2 * pad;
        if (title) {
          label(x0, y0, w, FS * 1.6, title, FS * 1.25, 'center', '#262626', true);
          y0 += FS * 2;
          h -= FS * 2;
        }
        const legend = series.length > 1 || kind === 'pie' || kind === 'doughnut';
        const items =
          kind === 'pie' || kind === 'doughnut'
            ? series[0].c.map((c, i) => ({ t: c, col: series[0].pc.find(p => p.i === i)?.c || ACC[i % 6] }))
            : series.map(s => ({ t: s.name, col: s.col }));
        if (legend) {
          h -= FS * 2.2;
          const iw = FS * 8;
          let lx = x0 + w / 2 - (Math.min(8, items.length) * iw) / 2;
          for (const it of items.slice(0, 8)) {
            out.push({ type: 'abs', kind: 'rect', x: lx, y: y0 + h + FS * 0.9, w: FS * 0.75, h: FS * 0.75, fill: it.col });
            label(lx + FS, y0 + h + FS * 0.6, iw - FS * 1.2, FS * 1.4, it.t, FS, 'left');
            lx += iw;
          }
        }
        if (kind === 'pie' || kind === 'doughnut') {
          const s = series[0],
            tot = s.v.reduce((a, b) => a + Math.max(0, b), 0) || 1,
            R = (Math.min(w, h) / 2) * 0.92,
            cx0 = x0 + w / 2,
            cy0 = y0 + h / 2;
          let a0 = -Math.PI / 2;
          s.v.forEach((v, i) => {
            const a1 = a0 + (2 * Math.PI * Math.max(0, v)) / tot,
              large = a1 - a0 > Math.PI ? 1 : 0;
            const d = `M 0 0 L ${R * Math.cos(a0)} ${R * Math.sin(a0)} A ${R} ${R} 0 ${large} 1 ${R * Math.cos(a1)} ${R * Math.sin(a1)} Z`;
            out.push({ type: 'abs', kind: 'svg', x: cx0, y: cy0, d, fill: s.pc.find(p => p.i === i)?.c || ACC[i % 6], line: '#FFFFFF', lw: 1 });
            const am = (a0 + a1) / 2;
            if (v / tot > 0.04)
              label(
                cx0 + R * 0.62 * Math.cos(am) - FS * 2.5,
                cy0 + R * 0.62 * Math.sin(am) - FS * 0.7,
                FS * 5,
                FS * 1.4,
                Math.round((100 * v) / tot) + '%',
                FS,
                'center',
                '#FFFFFF',
                true,
              );
            a0 = a1;
          });
          if (kind === 'doughnut')
            out.push({
              type: 'abs',
              kind: 'svg',
              x: cx0,
              y: cy0,
              d: `M ${-R * 0.5} 0 A ${R * 0.5} ${R * 0.5} 0 1 0 ${R * 0.5} 0 A ${R * 0.5} ${R * 0.5} 0 1 0 ${-R * 0.5} 0 Z`,
              fill: '#FFFFFF',
            });
        } else {
          const stacked = /stacked/i.test(grp),
            n = series[0].v.length;
          const sums = Array.from({ length: n }, (_, i) => series.reduce((a, s) => a + (s.v[i] || 0), 0));
          let max = Math.max(0, ...(stacked ? sums : series.flatMap(s => s.v))),
            min = Math.min(0, ...series.flatMap(s => s.v));
          const step = (() => {
            const r = (max - min) / 5 || 1,
              p = 10 ** Math.floor(Math.log10(r));
            return [1, 2, 2.5, 5, 10].map(m => m * p).find(m => m >= r) || r;
          })();
          max = Math.ceil(max / step) * step;
          min = Math.floor(min / step) * step;
          const span = max - min || 1;
          const ax = FS * 3.6,
            ay = FS * 1.8,
            px = x0 + ax,
            pw = w - ax - 4,
            py = y0 + 4,
            ph = h - ay - 4;
          const horiz = kind === 'bar' && dir === 'bar';
          // griglia e scala
          for (let v = min; v <= max + step / 2; v += step) {
            if (horiz) {
              const xx = px + ((v - min) / span) * pw;
              out.push({ type: 'abs', kind: 'line', x1: xx, y1: py, x2: xx, y2: py + ph, c: '#D9D9D9', w: 0.5 });
              label(xx - FS * 2.5, py + ph + 2, FS * 5, FS * 1.3, fmt(v), FS * 0.9);
            } else {
              const yy = py + ph - ((v - min) / span) * ph;
              out.push({ type: 'abs', kind: 'line', x1: px, y1: yy, x2: px + pw, y2: yy, c: '#D9D9D9', w: 0.5 });
              label(x0, yy - FS * 0.65, ax - 4, FS * 1.3, fmt(v), FS * 0.9, 'right');
            }
          }
          const slot = (horiz ? ph : pw) / n;
          series[0].c.forEach((c, i) =>
            horiz ? label(x0, py + slot * i, ax - 4, slot, c, FS * 0.9, 'right') : label(px + slot * i, py + ph + 3, slot, FS * 1.3, c, FS * 0.9),
          );
          if (kind === 'bar') {
            const gw = slot * 0.7,
              bw = stacked ? gw : gw / series.length;
            const acc = new Array(n).fill(0);
            series.forEach((s, k) =>
              s.v.forEach((v, i) => {
                const base = stacked ? acc[i] : 0,
                  a = (Math.min(base, base + v) - min) / span,
                  b2 = (Math.max(base, base + v) - min) / span;
                if (stacked) acc[i] += v;
                const o = slot * i + (slot - gw) / 2 + (stacked ? 0 : k * bw);
                out.push(
                  horiz
                    ? { type: 'abs', kind: 'rect', x: px + a * pw, y: py + o, w: (b2 - a) * pw, h: bw * 0.92, fill: s.col }
                    : { type: 'abs', kind: 'rect', x: px + o, y: py + ph - b2 * ph, w: bw * 0.92, h: (b2 - a) * ph, fill: s.col },
                );
              }),
            );
          } else {
            series.forEach(s => {
              const P = s.v.map((v, i) => [px + slot * (i + 0.5), py + ph - ((v - min) / span) * ph]);
              if (kind === 'area')
                out.push({
                  type: 'abs',
                  kind: 'svg',
                  x: 0,
                  y: 0,
                  d: `M ${P[0][0]} ${py + ph} ` + P.map(p => `L ${p[0]} ${p[1]}`).join(' ') + ` L ${P[P.length - 1][0]} ${py + ph} Z`,
                  fill: s.col,
                });
              else {
                for (let i = 1; i < P.length; i++)
                  out.push({ type: 'abs', kind: 'line', x1: P[i - 1][0], y1: P[i - 1][1], x2: P[i][0], y2: P[i][1], c: s.col, w: 2 });
                for (const p of P) out.push({ type: 'abs', kind: 'rect', x: p[0] - 2.5, y: p[1] - 2.5, w: 5, h: 5, fill: s.col });
              }
            });
          }
          out.push({ type: 'abs', kind: 'line', x1: px, y1: py + ph, x2: px + pw, y2: py + ph, c: '#8C8C8C', w: 0.75 });
        }
        // testo alternativo: tipo, titolo e dati (chi non vede il grafico ne ha i numeri)
        const KN = { bar: dir === 'bar' ? 'a barre' : 'a colonne', line: 'a linee', area: 'ad aree', pie: 'a torta', doughnut: 'ad anello' };
        const alt =
          `Grafico ${KN[kind] || ''}${title ? ' «' + title + '»' : ''}: ` +
          series.map(s => `${series.length > 1 ? s.name + ': ' : ''}${s.c.map((c, i) => `${c} ${fmt(s.v[i])}`).join(', ')}`).join('; ') +
          '.';
        return { blocks: out, alt };
      };
      const draw = async (tree, relMap, base, off = { dx: 0, dy: 0, sx: 1, sy: 1 }) => {
        for (const el of kids(tree)) {
          const t = el.localName;
          if (t === 'grpSp') {
            const gx = desc(kid(el, 'grpSpPr'), 'xfrm')[0];
            let o = off;
            if (gx) {
              const off2 = kid(gx, 'off'),
                ext = kid(gx, 'ext'),
                co = kid(gx, 'chOff'),
                ce = kid(gx, 'chExt');
              if (off2 && ext && co && ce) {
                const sx = (+ext.getAttribute('cx') || 1) / (+ce.getAttribute('cx') || 1),
                  sy = (+ext.getAttribute('cy') || 1) / (+ce.getAttribute('cy') || 1);
                o = {
                  sx: off.sx * sx,
                  sy: off.sy * sy,
                  dx: off.dx + off.sx * (+off2.getAttribute('x') / EMU - (+co.getAttribute('x') / EMU) * sx),
                  dy: off.dy + off.sy * (+off2.getAttribute('y') / EMU - (+co.getAttribute('y') / EMU) * sy),
                };
              }
            }
            await draw(el, relMap, base, o);
            continue;
          }
          const tr = r => r && { x: off.dx + r.x * off.sx, y: off.dy + r.y * off.sy, w: r.w * off.sx, h: r.h * off.sy };
          if (t === 'sp') {
            const k = phKey(el);
            const lay = k ? findPh(layPh, k) : null,
              mas = k ? findPh(masPh, k) : null;
            const box = tr(xfrmOf(el) || (lay && xfrmOf(lay.sp)) || (mas && xfrmOf(mas.sp)));
            if (!box) continue;
            const spPr = kid(el, 'spPr');
            const fill = fillOf(spPr);
            const ln = kid(spPr, 'ln');
            const lineC = ln && !kid(ln, 'noFill') ? clr(kid(ln, 'solidFill')) : null;
            if (fill || lineC)
              out.push({ type: 'abs', kind: 'rect', ...box, fill, line: lineC, lw: ln?.getAttribute('w') ? +ln.getAttribute('w') / EMU : 0.75 });
            const isTitle = !!k && /title/i.test(k.type) && !/sub/i.test(k.type);
            const inh = { lst: lay && kid(kid(lay.sp, 'txBody'), 'lstStyle'), lst2: mas && kid(kid(mas.sp, 'txBody'), 'lstStyle') };
            const blocks = textBlocks(el, inh, isTitle, k?.type);
            if (blocks.some(b => b.runs.some(r => String(r.t).trim()))) {
              const bp = desc(kid(el, 'txBody'), 'bodyPr')[0] || (lay && desc(kid(lay.sp, 'txBody'), 'bodyPr')[0]);
              const ins = a => (bp?.getAttribute(a) ? +bp.getAttribute(a) / EMU : null);
              out.push({
                type: 'abs',
                kind: 'frame',
                ...box,
                l: ins('lIns') ?? 7.2,
                r: ins('rIns') ?? 7.2,
                t: ins('tIns') ?? 3.6,
                b: ins('bIns') ?? 3.6,
                anchor: bp?.getAttribute('anchor') || (isTitle ? 'ctr' : 't'),
                shrink: true,
                blocks,
              });
            }
          } else if (t === 'pic') {
            const box = tr(xfrmOf(el));
            const im = await img(desc(el, 'blip')[0], relMap, base);
            if (box && im) {
              images++;
              const dp = desc(el, 'cNvPr')[0];
              out.push({ type: 'abs', kind: 'img', ...box, img: im, alt: (dp?.getAttribute('descr') || dp?.getAttribute('title') || '').trim() || 'Immagine' });
            }
          } else if (t === 'graphicFrame') {
            const tbl = desc(el, 'tbl')[0],
              gx = kid(el, 'xfrm');
            if (!gx) continue;
            const box = tr({
              x: +kid(gx, 'off').getAttribute('x') / EMU,
              y: +kid(gx, 'off').getAttribute('y') / EMU,
              w: +kid(gx, 'ext').getAttribute('cx') / EMU,
              h: +kid(gx, 'ext').getAttribute('cy') / EMU,
            });
            if (!tbl) {
              const cx = desc(el, 'chart')[0];
              const g = cx ? await chartBlocks(cx, relMap, box, off).catch(() => null) : null;
              if (g) {
                charts++;
                out.push({ type: 'abs', kind: 'group', ...box, blocks: g.blocks, alt: g.alt });
              } else skipped++; // SmartArt e grafici di tipo non gestito
              continue;
            }
            const cols = desc(tbl, 'gridCol').map(g => (+g.getAttribute('w') / EMU) * off.sx);
            let yy = box.y;
            for (const [ri, rowEl] of kids(tbl, 'tr').entries()) {
              const rh = (+rowEl.getAttribute('h') / EMU) * off.sy;
              let xx = box.x,
                ci = 0;
              for (const tc of kids(rowEl, 'tc')) {
                if (tc.getAttribute('hMerge') === '1' || tc.getAttribute('vMerge') === '1') {
                  xx += cols[ci++] || 0;
                  continue;
                }
                const span = +(tc.getAttribute('gridSpan') || 1),
                  w = cols.slice(ci, ci + span).reduce((a, b) => a + b, 0);
                ci += span;
                const tcPr = kid(tc, 'tcPr'),
                  cf = fillOf(tcPr) ?? (ri === 0 ? clr(desc(kid(tcPr, 'solidFill'), 'schemeClr')[0] && kid(tcPr, 'solidFill')) : null);
                out.push({
                  type: 'abs',
                  kind: 'rect',
                  x: xx,
                  y: yy,
                  w,
                  h: rh,
                  fill: cf || (ri === 0 ? (theme.colors.accent1 ? '#' + theme.colors.accent1 : null) : ri % 2 ? '#CFD5EA' : '#E9EBF5'),
                  line: '#FFFFFF',
                  lw: 1,
                });
                const blocks = textBlocks(tc, null, false, null).map(b => ({
                  ...b,
                  runs: b.runs.map(r => ({
                    ...r,
                    color: ri === 0 && !desc(tc, 'solidFill').some(f => f.parentNode.localName === 'rPr') ? '#FFFFFF' : r.color,
                    b: r.b || ri === 0,
                  })),
                }));
                out.push({ type: 'abs', kind: 'frame', x: xx, y: yy, w, h: rh, l: 7.2, r: 7.2, t: 3.6, b: 3.6, anchor: 't', shrink: true, blocks });
                xx += w;
              }
              yy += rh;
            }
          }
        }
      };
      // forme dello schema e del layout che compaiono su ogni diapositiva (loghi, bande colorate), poi la diapositiva
      const spTree = d => desc(d, 'spTree')[0];
      const nonPh = async (d, relMap, base) => {
        const t = spTree(d);
        if (!t) return;
        const clone = t.cloneNode(true);
        for (const sp of [...clone.childNodes]) if (sp.nodeType === 1 && desc(sp, 'ph').length) clone.removeChild(sp);
        await draw(clone, relMap, base);
      };
      if (masD && sd.documentElement.getAttribute('showMasterSp') !== '0' && layD?.documentElement.getAttribute('showMasterSp') !== '0')
        await nonPh(masD, masRels, masP);
      if (layD && sd.documentElement.getAttribute('showMasterSp') !== '0') await nonPh(layD, layRels, layP);
      await draw(spTree(sd), rels, sp);
      slides.push(out);
    }
    if (!slides.length) throw codedError('La presentazione non contiene diapositive visibili.', 'CONTENT');
    if (skipped)
      notes.push(
        `${plural(skipped, 'elemento', 'elementi')} (SmartArt, grafici di tipo raro, video o immagini in formati non leggibili dal browser) non ${skipped === 1 ? 'è incluso' : 'sono inclusi'}`,
      );
    return { size: [W, H], blocks: slides.flat(), count: slides.length };
  }
  return { read };
})();

/* ---------- conversione: un file → PDF ---------- */
export const OfficePdf = (() => {
  const KIND = n =>
    /\.docx$/i.test(n)
      ? 'docx'
      : /\.pptx$/i.test(n)
        ? 'pptx'
        : /\.(xlsx|xlsm)$/i.test(n)
          ? 'xlsx'
          : /\.(md|markdown)$/i.test(n)
            ? 'md'
            : /\.csv$/i.test(n)
              ? 'csv'
              : /\.html?$/i.test(n)
                ? 'html'
                : /\.(txt|text|log)$/i.test(n)
                  ? 'txt'
                  : /\.(doc|xls|ppt|odt|ods|odp|rtf|pages|numbers|key)$/i.test(n)
                    ? 'old'
                    : null;
  const LABEL = { docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel', md: 'Markdown', csv: 'CSV', html: 'Pagina web', txt: 'Testo' };
  const A4 = FlowPdf.SIZES.a4,
    CM2 = (2 / 2.54) * 72;
  async function merge(parts, title = 'Documenti') {
    if (parts.length === 1) return parts[0];
    const out = await PDFLib.PDFDocument.create(),
      list = [];
    for (const b of parts) {
      const src = await PDFLib.PDFDocument.load(b);
      const at = out.getPageCount();
      (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
      list.push({ src, map: k => at + k, title: '', first: at });
    }
    // la struttura di ogni file resta (rimappata sulle pagine unite), come in «Unisci»
    try {
      DocStruct.tags(out, list);
      const N = PDFLib.PDFName.of;
      out.catalog.set(N('Lang'), PDFLib.PDFString.of('it-IT'));
      out.catalog.set(N('ViewerPreferences'), out.context.obj({ DisplayDocTitle: true }));
      out.getPages().forEach(p => p.node.set(N('Tabs'), N('S')));
      TagPdf.meta(out, { title });
    } catch (e) {
      console.warn('tag', e);
    }
    return out.save({ useObjectStreams: true });
  }
  // opzioni: page = 'doc' | 'a4'; orient = 'auto' | 'portrait' | 'landscape' (fogli di calcolo)
  async function convert(file, opt = {}, onProg = () => {}) {
    const kind = KIND(file.name),
      notes = [];
    if (kind === 'old')
      throw codedError(
        `«${file.name}» è in un formato che il browser non sa leggere: salvalo come .docx, .xlsx, .pptx o PDF dal programma che lo apre (File › Salva con nome).`,
        'FORMAT',
      );
    if (!kind)
      throw codedError(
        `«${file.name}»: formato non supportato. Si convertono Word (.docx), Excel (.xlsx), PowerPoint (.pptx), testo, Markdown, CSV e pagine HTML.`,
        'FORMAT',
      );
    // chi apre una presentazione appena entrato arriva qui prima che le librerie siano scese da sole
    await librerie('pdflib', 'jszip');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const title = stripExt(file.name);
    let pages = 0,
      missing = 0;
    const done = r => {
      pages += r.pages;
      missing += r.missing;
      return r.bytes;
    };
    let out;
    if (kind === 'docx') {
      const d = await DocxIn.read(bytes, notes);
      if (opt.page === 'a4') {
        d.size = A4;
      }
      out = done(await FlowPdf.make({ ...d, title: d.title || title }, { onPage: n => onProg(`pagina ${n}`) }));
    } else if (kind === 'pptx') {
      const d = await PptxIn.read(bytes, notes);
      out = done(
        await FlowPdf.make({ size: d.size, margins: { t: 0, r: 0, b: 0, l: 0 }, blocks: d.blocks, title }, { onPage: n => onProg(`diapositiva ${n}`) }),
      );
    } else if (kind === 'xlsx' || kind === 'csv') {
      let sheets;
      if (kind === 'xlsx') sheets = await XlsxIn.read(bytes, notes);
      else {
        const rows = TextIn.csv(TextIn.decode(bytes));
        const cells = new Map();
        let maxC = 0;
        rows.forEach((r, i) =>
          r.forEach((v, c) => {
            if (!v.trim()) return;
            const n = /^-?[\d.]+(,\d+)?$|^-?\d+(\.\d+)?$/.test(v.trim());
            cells.set(i * 20000 + c, { text: v.trim(), num: n, st: { font: { b: i === 0 }, border: { t: 1, b: 1, l: 1, r: 1 } } });
            maxC = Math.max(maxC, c);
          }),
        );
        const widths = {};
        for (let c = 0; c <= maxC; c++) widths[c] = Math.min(40, Math.max(6, ...rows.map(r => (r[c] || '').trim().length))) + 1;
        sheets = [{ name: title, cells, startC: 0, startR: 0, maxC, maxR: rows.length - 1, widths, defW: 8.43, rowH: {}, merges: [] }];
      }
      const sections = [];
      for (const [i, sh] of sheets.entries()) {
        onProg(`foglio ${i + 1} di ${sheets.length}`);
        const M = { t: 42, r: 36, b: 48, l: 36 };
        const wantL = opt.orient === 'landscape' || (opt.orient !== 'portrait' && XlsxIn.blocks(sh, A4[0] - M.l - M.r).scale < 0.95);
        const size = wantL ? [A4[1], A4[0]] : A4;
        const lay = XlsxIn.blocks(sh, size[0] - M.l - M.r);
        if (lay.bands > 1) notes.push(`«${sh.name}»: il foglio è molto largo, le colonne sono divise in ${lay.bands} gruppi uno dopo l'altro`);
        const blocks = [];
        lay.tables.forEach((t, k) => {
          if (k) blocks.push({ type: 'break' });
          if (t.band) blocks.push({ type: 'p', runs: [{ t: t.band, b: true, size: 9, color: '#555555' }], size: 9, after: 4 });
          blocks.push(t);
        });
        const foot = [
          {
            type: 'p',
            runs: [{ t: `${sheets.length > 1 || kind === 'xlsx' ? sh.name + ' · ' : ''}pagina {PAGE} di {PAGES}`, size: 8, color: '#666666' }],
            size: 8,
            align: 'center',
            after: 0,
          },
        ];
        sections.push({ size, margins: M, blocks, footer: foot, footerY: 22, part: sheets.length > 1 ? { alt: sh.name } : null });
      }
      out = done(await FlowPdf.make({ sections, title }, {}));
    } else {
      const s = TextIn.decode(bytes);
      let blocks,
        t2 = '',
        lang = '';
      if (kind === 'txt') blocks = TextIn.txt(s);
      else if (kind === 'md') blocks = TextIn.md(s);
      else {
        const r = TextIn.html(s, notes);
        blocks = r.blocks;
        t2 = r.title;
        lang = r.lang;
      }
      if (!blocks.some(b => b.type !== 'p' || b.runs.some(r => String(r.t || '').trim())))
        throw codedError(`«${file.name}» non contiene testo da convertire.`, 'CONTENT');
      out = done(
        await FlowPdf.make(
          {
            size: A4,
            margins: { t: CM2, r: CM2, b: CM2, l: CM2 },
            blocks,
            title: t2 || title,
            lang: lang || 'it-IT',
            footer: [{ type: 'p', runs: [{ t: '{PAGE}', size: 9, color: '#777777' }], size: 9, align: 'center', after: 0 }],
            footerY: 28,
          },
          {},
        ),
      );
    }
    if (missing)
      notes.push(
        `${plural(missing, 'carattere', 'caratteri')} senza corrispondenza nei caratteri del PDF (simboli o alfabeti non latini) ${missing === 1 ? 'è sostituito' : 'sono sostituiti'} da «?»`,
      );
    return { name: title + '.pdf', bytes: out, pages, notes, kind };
  }
  return { convert, KIND, LABEL, merge };
})();

/* ---------- lo strumento ---------- */
export async function startOffice(stage, files) {
  const st = { page: 'doc', orient: 'auto', one: false };
  const items = files.map(f => ({ f, kind: OfficePdf.KIND(f.name), res: null, err: null }));
  const list = h('div', { class: 'filelist' });
  const ICON = { docx: 'textedit', pptx: 'layout', xlsx: 'table', md: 'type', txt: 'type', csv: 'table', html: 'globe', old: 'alert' };
  const draw = () =>
    list.replaceChildren(
      ...items.map(it =>
        h(
          'div',
          { class: 'filerow' + (it.err || !it.kind || it.kind === 'old' ? ' warn' : '') },
          h('div', { class: 'fr-thumb' }, ic(ICON[it.kind] || 'file', 22)),
          h(
            'div',
            { class: 'fr-info' },
            h('div', { class: 'fr-name' }, it.f.name),
            h(
              'div',
              { class: 'muted small' },
              `${OfficePdf.LABEL[it.kind] || 'Formato non supportato'} · ${fmtSize(it.f.size)}${it.res ? ` · PDF di ${plural(it.res.pages, 'pagina', 'pagine')}` : ''}`,
            ),
            it.err ? h('div', { class: 'small', style: { color: 'var(--danger)' } }, it.err) : null,
            it.kind === 'old'
              ? h(
                  'div',
                  { class: 'small', style: { color: 'var(--warn)' } },
                  'Formato vecchio: salvalo come .docx, .xlsx o .pptx dal programma che lo apre, poi riprova.',
                )
              : null,
            ...(it.res?.notes || []).map(n => h('div', { class: 'small', style: { color: 'var(--warn)' } }, n)),
          ),
        ),
      ),
    );
  draw();
  const ok = items.filter(it => it.kind && it.kind !== 'old');
  const hasX = ok.some(it => it.kind === 'xlsx' || it.kind === 'csv'),
    hasD = ok.some(it => it.kind === 'docx');
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar', style: { maxWidth: '820px', margin: '0 auto 16px' } },
        h('div', { class: 'tb-title' }, files.length > 1 ? `${files.length} file da convertire` : 'Da convertire'),
      ),
      list,
    ),
    [
      hasD
        ? sec(
            'Pagina',
            seg(
              [
                ['doc', 'Come nel documento'],
                ['a4', 'Sempre A4'],
              ],
              st.page,
              v => (st.page = v),
            ),
            h('div', { class: 'muted small' }, 'Formato e margini sono quelli del documento Word; «Sempre A4» cambia solo il formato del foglio.'),
          )
        : null,
      hasX
        ? sec(
            'Fogli di calcolo',
            seg(
              [
                ['auto', 'Automatico'],
                ['portrait', 'Verticale'],
                ['landscape', 'Orizzontale'],
              ],
              st.orient,
              v => (st.orient = v),
            ),
            h(
              'div',
              { class: 'muted small' },
              'Ogni foglio si adatta alla larghezza della pagina; «Automatico» gira il foglio in orizzontale quando le colonne non entrano.',
            ),
          )
        : null,
      ok.length > 1
        ? sec(
            'Risultato',
            seg(
              [
                [false, 'Un PDF per file'],
                [true, 'Un solo PDF'],
              ],
              st.one,
              v => (st.one = v),
            ),
          )
        : null,
      h(
        'div',
        { class: 'hint' },
        'La conversione avviene sul tuo dispositivo, con caratteri dalle stesse misure di Arial, Times New Roman e Courier: il testo occupa lo stesso spazio che nell’originale.',
      ),
    ],
    [
      h(
        'button',
        { class: 'btn primary big btn-run', disabled: !ok.length, onclick: run },
        ic('pdf', 18),
        ok.length > 1 ? `Converti ${ok.length} file in PDF` : 'Converti in PDF',
      ),
    ],
  );
  async function run() {
    await withBusy('Conversione in PDF…', async () => {
      const outs = [];
      for (const [k, it] of ok.entries()) {
        Busy.set(k / ok.length, it.f.name);
        try {
          it.res = await OfficePdf.convert(it.f, st, m => Busy.set(k / ok.length, `${it.f.name}: ${m}`));
          it.err = null;
          outs.push({ name: it.res.name, bytes: it.res.bytes, info: `${plural(it.res.pages, 'pagina', 'pagine')}` });
        } catch (e) {
          it.err = Errors.explain(e).text;
        }
        draw();
      }
      if (!outs.length) throw codedError(items.map(x => x.err).filter(Boolean)[0] || 'Nessun file convertito.', 'FORMAT');
      const notes = ok.flatMap(it => (it.res?.notes || []).map(n => (ok.length > 1 ? it.f.name + ': ' : '') + n));
      const failed = ok.filter(it => it.err).length;
      const note =
        [failed ? `${plural(failed, 'file non convertito', 'file non convertiti')} (vedi l’elenco)` : '', ...notes.slice(0, 3)].filter(Boolean).join(' · ') ||
        'Testo, tabelle e immagini al loro posto; il PDF si apre ovunque.';
      if (st.one && outs.length > 1)
        showResult([{ name: 'Documenti.pdf', bytes: await OfficePdf.merge(outs.map(o => o.bytes)), info: `${outs.length} file uniti` }], {
          title: 'PDF pronto',
          note,
        });
      else showResult(outs, { title: outs.length > 1 ? `${outs.length} PDF pronti` : 'PDF pronto', zipName: 'PDF.zip', note });
    });
  }
}
