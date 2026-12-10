import { guessFont } from '../attrezzi-pdf.js';
import { PDFLib, fontkit, librerie } from '../librerie.js';
import { N, apply, asciiBytes, escName, fmt, hex2, inv, look, mat, mul, nfkc, rgOp } from '../testo-pdf.js';
import { parseContent, patchFont, stdFor } from './contenuto.js';
import { buildRuns, emitRuns, interpret, matchLine, missingChars, pageContent, pageFonts, similar } from './righe.js';
/* Motore del testo PDF: blocchi di testo «come in Word» */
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

export async function applyBlocks(pdfDoc, pageIndex, blocks, vt, usage, localFont, under = '') {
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
      if (!(eg instanceof PDFLib.PDFDict)) {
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
