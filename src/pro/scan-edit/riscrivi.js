import { FONT_CSS } from '../../app/attrezzi-pdf.js';
import { pick, wkey } from './lettere.js';
import { accentOf, compose, fontLike, lookAlike, morph, opaqueWhereChanged, shear, softOf, strokeOf } from './maschere.js';
import { encode, erase, grayOf } from './pulizia.js';
/* ScanEdit: il blocco riscritto con le lettere della pagina */
/* il blocco riscritto: lines = righe originali [[parola]], text = testo nuovo, box = { x, w } (pt), st = stile del blocco
     { fam, b, i, size, f }, dx/dy = spostamento del blocco, sty = stile di ogni carattere rispetto all'originale
     ({ c, bold, ital, u, s, hl, k } o null). Risultato: ritaglio da mettere sopra la pagina (con le statistiche: lettere
     ricostruite col carattere, accenti composti), o null se non serve; raw: i pixel e la mappa dei caratteri (dal vivo). */
// scala di una lettera presa da un'altra pagina: dall'altezza delle lettere che la sua riga ha in comune con quella da
// modificare (le dimensioni stimate su pagine diverse possono differire di qualche punto percentuale, a vista si nota)
function refScale(L, info, lg) {
  const def = info.size / lg.size,
    R = L.ref?.get(lg.ln);
  if (!R || !info.own) return def;
  const key = info.own.id + '>' + lg.ln;
  L.rs ||= new Map();
  if (L.rs.has(key)) return L.rs.get(key);
  const ks = [];
  for (const [ch, A] of info.own.glyphs) {
    const B = R.get(ch);
    if (B && A.h > 6 && B.h > 6 && /[A-Za-z0-9]/.test(ch)) ks.push(A.h / B.h);
  }
  ks.sort((a, b) => a - b);
  const k = ks.length >= 3 ? ks[ks.length >> 1] : def,
    v = Math.abs(k / def - 1) < 0.25 ? k : def;
  L.rs.set(key, v);
  return v;
}

export async function rewrite(
  hi,
  L,
  lines,
  text,
  { box, wrap, st, dx = 0, dy = 0, align = 'left', raw = false, sty = null, maxR = null, reflow = false, also = [], sprite = false },
) {
  const s = hi.s,
    TEXT = String(text);
  const stats = { fallback: [], accents: [], styled: 0 };
  const old = [];
  lines.forEach((ln, li) => [...ln].sort((a, b) => a.x0 - b.x0).forEach(w => old.push({ ...w, li, src: w })));
  // parole del testo nuovo, con la loro posizione nel testo (per il cursore); il trattino morbido non conta
  const toks = [];
  {
    const re = /\n|[^ \t \n]+/g;
    let mm;
    while ((mm = re.exec(TEXT))) {
      if (mm[0] === '\n') toks.push({ br: true, at: mm.index });
      else {
        const t = mm[0].replace(/­/g, '');
        if (!t) continue;
        const tk = { t, raw: mm[0], at: mm.index };
        if (sty) {
          const cs = [];
          let off = mm.index;
          for (const ch of mm[0]) {
            if (ch !== '­') cs.push(sty[off] || null);
            off += ch.length;
          }
          if (cs.some(Boolean)) {
            tk.sty = cs;
            tk.styled = true;
          }
        }
        toks.push(tk);
      }
    }
  }
  // parole uguali (sequenza comune più lunga); una parola con uno stile nuovo si ridisegna
  const A = old.map(o => o.t),
    B = toks.map(o => (o.br ? '\n' : o.t)),
    n = A.length,
    m = B.length;
  const T = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  const eq = (i, j) => A[i] === B[j] && !toks[j].styled;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = eq(i, j) ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  const pairs = [];
  {
    let i = 0,
      j = 0;
    while (i < n && j < m) {
      if (eq(i, j)) {
        pairs.push([i, j]);
        i++;
        j++;
      } else if (T[i + 1][j] >= T[i][j + 1]) i++;
      else j++;
    }
  }
  for (const [i, j] of pairs) {
    toks[j].o = old[i];
    old[i].kept = true;
  }
  // parole cambiate: si abbinano, in ordine, alle parole tolte nello stesso tratto (per riusarne le lettere)
  let pi = 0,
    pj = 0;
  for (const [i, j] of [...pairs, [n, m]]) {
    const gone = old.slice(pi, i).filter(o => !o.kept),
      born = toks.slice(pj, j).filter(t => !t.br);
    born.forEach((t, k) => {
      t.like = gone[k] || null;
    });
    if (born.length) born[0].li0 = (gone[0] || old[pi - 1] || old[0])?.li ?? 0;
    pi = i + 1;
    pj = j + 1;
  }
  const segOf = w => L.seg.get(wkey(w));
  const med = a => {
    const v = a.filter(x => x != null && isFinite(x)).sort((p, q) => p - q);
    return v.length ? v[v.length >> 1] : null;
  };
  // ogni riga: spazi, linea di base (anche inclinata), aspetto delle lettere (spessore, morbidezza), lettere proprie
  const lineInfo = lines.map((ln, li) => {
    const ws = old.filter(o => o.li === li),
      gaps = ws
        .slice(1)
        .map((w, k) => w.x0 - ws[k].x1)
        .filter(x => x > 0);
    const cg = [],
      pts = [],
      sws = [],
      sfs = [];
    for (const w of ws) {
      const r = segOf(w.src);
      if (!r?.glyphs) continue;
      for (let k = 0; k < r.glyphs.length; k++) {
        const gl = r.glyphs[k];
        if (k) cg.push((gl.m.x - (r.glyphs[k - 1].m.x + r.glyphs[k - 1].m.w)) / s);
        if (/[A-Za-z0-9]/.test(gl.ch) && !/[gjpqyQ]/.test(gl.ch)) pts.push([gl.m.x + gl.m.w / 2, gl.m.y + gl.m.h - 2]);
        if (/[\p{L}\p{N}]/u.test(gl.ch) && sws.length < 40) {
          sws.push(strokeOf(gl.m));
          sfs.push(softOf(gl.m));
        }
      }
    }
    // per le lettere disegnate col carattere: quanto sono alte davvero quelle della riga (maiuscole e cifre), rispetto al carattere
    const cal = [];
    {
      const cx = document.createElement('canvas').getContext('2d');
      cx.font = `${st.i ? 'italic ' : ''}${st.b ? 'bold ' : ''}100px ${FONT_CSS[st.fam] || FONT_CSS.helv}`;
      for (const w of ws) {
        const r = segOf(w);
        if (r?.glyphs)
          for (const gl of r.glyphs)
            if (/[A-Z0-9]/.test(gl.ch)) {
              const mm = cx.measureText(gl.ch),
                fh = (mm.actualBoundingBoxAscent || 0) + (mm.actualBoundingBoxDescent || 0);
              if (fh > 20) cal.push((gl.m.h - 2) / s / ((fh / 100) * (w.size || st.size)));
            }
      }
    }
    // linea di base: retta per il fondo delle lettere (le scansioni storte hanno righe inclinate)
    let slope = 0,
      b0 = null;
    if (pts.length >= 2) {
      const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length,
        my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
      let sxy = 0,
        sxx = 0;
      for (const [x, y] of pts) {
        sxy += (x - mx) * (y - my);
        sxx += (x - mx) ** 2;
      }
      slope = sxx > 1 ? Math.max(-0.05, Math.min(0.05, sxy / sxx)) : 0;
      const res = pts.map(([x, y]) => y - (my + slope * (x - mx)));
      b0 = my - slope * mx + (med(res) || 0);
    }
    const tbMed = med(ws.map(w => (segOf(w)?.glyphs ? segOf(w).base : null)));
    if (b0 == null) b0 = tbMed ?? (ws[0]?.base ?? 0) * s;
    const og = new Map();
    for (const w of ws) {
      const r = segOf(w);
      if (r?.glyphs) for (const gl of r.glyphs) if (!gl.bad && !og.has(gl.ch) && /[\p{L}\p{N}]/u.test(gl.ch)) og.set(gl.ch, gl.m);
    }
    return {
      own: og.size ? { id: 'L' + li + ':' + (ws[0] ? wkey(ws[0]) : ''), glyphs: og } : null,
      b0,
      slope,
      ws,
      base: ws[0]?.base,
      left: ws[0]?.x0,
      right: ws[ws.length - 1]?.x1,
      size: ws[0]?.size || st.size,
      fk: cal.length ? Math.max(0.8, Math.min(1.2, med(cal))) : 1,
      gap: med(gaps) ?? (ws[0]?.size || st.size) * 0.3,
      cgap: med(cg) ?? 0.4,
      sameLine: new Set(ws.map(w => wkey(w))),
      look: sws.length ? { sw: med(sws), soft: med(sfs) } : null,
    };
  });
  if (!lineInfo.length || lineInfo.some(l => l.base == null)) return null;
  const pitch = lineInfo.length > 1 ? (lineInfo[lineInfo.length - 1].base - lineInfo[0].base) / (lineInfo.length - 1) : lineInfo[0].size * 1.2;
  const boxR = wrap ? (reflow ? box.x + box.w : Math.max(box.x + box.w, ...lineInfo.map(l => l.right))) : Infinity;
  const lastLine = lineInfo.length - 1;
  const justified = lineInfo.map((l, k) => wrap && align !== 'center' && align !== 'right' && k < lastLine && boxR - l.right < l.size * 0.6);
  // lettere delle parole nuove: parti uguali dalla parola vecchia, le altre dalla pagina (anche accenti composti) o dal carattere reso come la scansione
  const want = { f: st.f, b: st.b, i: st.i, size: st.size },
    used = new Map();
  for (const t of toks) {
    if (t.br || t.o) continue;
    const li = t.like?.li ?? t.li0 ?? 0,
      info = lineInfo[Math.min(li, lastLine)],
      N = [...t.t],
      r = t.like ? segOf(t.like.src) : null;
    const O = r?.glyphs ? r.glyphs.map(q => q.ch) : [];
    let p = 0;
    while (p < N.length && p < O.length && N[p] === O[p] && !r.glyphs[p].bad) p++;
    let q = 0;
    while (q < N.length - p && q < O.length - p && N[N.length - 1 - q] === O[O.length - 1 - q] && !r.glyphs[O.length - 1 - q].bad) q++;
    const seq = [];
    let cur = null;
    const put = (gm, base, scale, gapBefore, ci, top) => {
      const x = cur == null ? 0 : cur + gapBefore;
      seq.push({ m: gm, x, base, scale, ci, top });
      cur = x + gm.w * scale;
    };
    const ownBase = r?.base ?? info.b0;
    // la linea di base di una lettera vera: il suo fondo, se è una lettera che non scende sotto la riga (così, anche su una
    // pagina storta, ogni lettera presa altrove si appoggia esattamente sulla riga)
    const BOT = /^[A-Za-z0-9àèéìòùÀÈÉÌÒÙáíóú]$/u,
      DESC = /[gjpqyQ]/;
    const baseOf = (ch, gm, fb) => (BOT.test(ch) && !DESC.test(ch) ? gm.y + gm.h - 2 : fb);
    if (p) {
      const x0 = r.glyphs[0].m.x;
      for (let k = 0; k < p; k++) {
        const gm = r.glyphs[k].m;
        seq.push({ m: gm, x: gm.x - x0, base: ownBase, scale: 1, ci: k, keep: true });
        cur = gm.x - x0 + gm.w;
      }
    }
    const fontSt = () => (info.like ||= fontLike(info.own, s, { fam: st.fam, b: st.b, i: st.i }));
    for (let k = p; k < N.length - q; k++) {
      const ch = N[k],
        lg = pick(L, ch, { ...want, size: info.size }, info.sameLine, info.own, used);
      if (lg) {
        put(lg.m, baseOf(ch, lg.m, lg.base), refScale(L, info, lg), info.cgap * s, k);
        continue;
      }
      // lettera accentata: quella vera senza accento + l'accento
      const d = ch.normalize('NFD');
      if (d.length === 2 && /[̀-ͯ]/.test(d[1])) {
        const bg = pick(L, d[0], { ...want, size: info.size }, info.sameLine, info.own, used);
        if (bg) {
          const F = fontSt(),
            ac = accentOf(L, d[1], ch, { fam: F.fam, b: F.b, i: F.i, size: info.size * info.fk }, s);
          if (ac) {
            const sc = info.size / bg.size,
              cmp = compose({ m: bg.m }, ac, (ac.font ? 1 : info.size / (ac.size || info.size)) / sc);
            put(cmp.m, baseOf(d[0], bg.m, bg.base), sc, info.cgap * s, k);
            stats.accents.push(ch);
            continue;
          }
        }
      }
      const F = fontSt(),
        fg = lookAlike(ch, { fam: F.fam, b: F.b, i: F.i, size: info.size * info.fk }, s, info.look);
      put(fg.m, null, 1, info.cgap * s, k, fg.top);
      stats.fallback.push(ch);
    }
    if (q) {
      const first = r.glyphs[O.length - q].m,
        x0 = cur == null ? 0 : cur + info.cgap * s;
      for (let k = O.length - q; k < O.length; k++) {
        const gm = r.glyphs[k].m;
        seq.push({ m: gm, x: x0 + gm.x - first.x, base: ownBase, scale: 1, ci: N.length - (O.length - k), keep: true });
        cur = x0 + gm.x - first.x + gm.w;
      }
    }
    // dimensione cambiata: la parola si ingrandisce o rimpicciolisce tutta insieme (lettere e spazi tra le lettere)
    const kz = t.sty?.find(x => x?.k)?.k || 1;
    if (kz !== 1) {
      for (const e of seq) {
        e.x *= kz;
        e.scale *= kz;
        if (e.top != null) e.top *= kz;
      }
      cur = (cur || 0) * kz;
    }
    t.seq = seq;
    t.w = (cur || 0) / s;
    if (t.styled) stats.styled++;
  }
  // impaginazione: righe originali; le parole uguali restano dove sono finché la riga non cambia
  const place = [];
  let li = 0,
    x = null,
    prev = null;
  const L2 = lineInfo.map(l => ({ ...l }));
  const lineAt = k => {
    while (L2.length <= k) {
      const l = L2[L2.length - 1];
      L2.push({ ...l, base: l.base + pitch, b0: l.b0 + pitch * s, left: lineInfo[0].left, ws: [], extra: true });
    }
    return L2[k];
  };
  const baseAt = (ln, X) => ln.b0 + ln.slope * X; // pixel, alla colonna X
  // ogni parola nuova prende il posto (e gli spazi) di quella che sostituisce; uno sforamento piccolo si assorbe
  // stringendo un poco gli spazi della riga, senza andare a capo (così una modifica non sposta tutto il paragrafo)
  const anchor = t => t.o || t.like || null,
    idx = o => (o ? old.indexOf(o) : -1);
  const lineGaps = new Map();
  for (const t of toks) {
    if (t.br) {
      li++;
      x = null;
      prev = null;
      continue;
    }
    const w = t.o ? t.o.x1 - t.o.x0 : t.w,
      an = anchor(t),
      pa = prev ? anchor(prev) : null;
    if (!reflow && an && an.li > li) {
      li = an.li;
      x = null;
      prev = null;
    }
    let ln = lineAt(li);
    let gx,
      gap = 0;
    if (x == null) gx = !reflow && an && an.li === li ? an.x0 : ln.left;
    else {
      gap = pa && an && an.li === pa.li && idx(an) === idx(pa) + 1 ? an.x0 - pa.x1 : ln.gap;
      gx = x + gap;
    }
    if (x != null && gx + w > boxR + 0.5) {
      // riga non giustificata: si allunga fino al margine destro del testo della pagina prima di andare a capo
      // (così una parola più lunga non sposta tutte le righe che seguono); giustificata: piccolo margine di tolleranza
      const gs = lineGaps.get(li) || [],
        room = reflow ? 0 : justified[li] || maxR == null ? gs.reduce((a, g) => a + g, 0) * 0.35 + gap * 0.35 : Math.max(0, maxR - boxR);
      if (gx + w - boxR > room) {
        li++;
        ln = lineAt(li);
        gx = ln.left;
        gap = 0;
      }
    }
    if (gap > 0) {
      if (!lineGaps.has(li)) lineGaps.set(li, []);
      lineGaps.get(li).push(gap);
    }
    place.push({ t, li, x: gx, w });
    x = gx + w;
    prev = t;
  }

  // righe giustificate e cambiate: le parole si allargano fino al margine di prima
  const byLine = new Map();
  for (const q of place) {
    if (!byLine.has(q.li)) byLine.set(q.li, []);
    byLine.get(q.li).push(q);
  }
  const lastNew = Math.max(...place.map(q => q.li));
  for (const [k, qs] of byLine) {
    const changed = qs.some(q => !q.t.o || q.t.o.li !== k || Math.abs(q.x - q.t.o.x0) > 0.05);
    if (!changed || !justified[k] || k === lastNew || qs.length < 2) continue;
    const right = reflow ? boxR : lineInfo[k].right,
      end = qs[qs.length - 1].x + qs[qs.length - 1].w,
      slack = right - end;
    if (slack > 0 && slack < lineInfo[k].gap * 3 * qs.length)
      qs.forEach((q, j) => {
        q.x += (slack * j) / (qs.length - 1);
      });
  }
  // dove sta ogni carattere (punti della pagina): per il cursore e la selezione mentre si scrive
  const map = new Array(TEXT.length).fill(null);
  for (const q of place) {
    const ln = lineAt(q.li),
      X = q.x + dx,
      t = q.t,
      base = baseAt(ln, X * s) / s + dy,
      top = base - ln.size * 0.92,
      bot = base + ln.size * 0.25;
    let boxes = null;
    if (t.o) {
      const r = segOf(t.o.src);
      if (r?.glyphs?.length === [...t.t].length) boxes = r.glyphs.map(gl => [gl.m.x / s - t.o.x0 + X, (gl.m.x + gl.m.w) / s - t.o.x0 + X]);
    } else if (t.seq?.length === [...t.t].length) boxes = t.seq.map(gq => [X + gq.x / s, X + (gq.x + gq.m.w * (gq.scale || 1)) / s]);
    const chars = [...t.t];
    if (!boxes) boxes = chars.map((_, k) => [X + (q.w * k) / chars.length, X + (q.w * (k + 1)) / chars.length]);
    let k = 0,
      off = t.at;
    for (const ch of t.raw) {
      const b = boxes[Math.min(k, boxes.length - 1)];
      map[off] = ch === '­' ? { x0: b[0], x1: b[0], top, bot, li: q.li } : { x0: b[0], x1: b[1], top, bot, li: q.li };
      if (ch !== '­') k++;
      off += ch.length;
    }
  }
  for (let i = 0; i < map.length; i++) {
    if (map[i]) continue;
    let p = null;
    for (let j = i - 1; j >= 0; j--)
      if (map[j]) {
        p = map[j];
        break;
      }
    let nx = null;
    for (let j = i + 1; j < map.length; j++)
      if (map[j]) {
        nx = map[j];
        break;
      }
    if (p && nx && nx.li === p.li) map[i] = { x0: p.x1, x1: nx.x0, top: p.top, bot: p.bot, li: p.li };
    else if (p) map[i] = { x0: p.x1, x1: p.x1 + (p.bot - p.top) * 0.3, top: p.top, bot: p.bot, li: p.li, nl: TEXT[i] === '\n' };
    else if (nx) map[i] = { x0: nx.x0 - (nx.bot - nx.top) * 0.3, x1: nx.x0, top: nx.top, bot: nx.bot, li: nx.li };
  }
  // il testo nuovo non entra più nelle righe del blocco (es. una cella di tabella): si avvisa
  stats.overflow = lastNew > lastLine;
  const done = async E => {
    if (raw) return { E, map, s, stats };
    if (!E) return null;
    const P = await encode(E, s);
    P.stats = stats;
    return P;
  };
  const moved = q => sprite || !q.t.o || q.t.o.li !== q.li || Math.abs(q.x - q.t.o.x0) > 0.05 || dx || dy;
  const draw = place.filter(moved);
  const gone = old.filter(o => !o.kept || draw.some(q => q.t.o === o));
  if (!draw.length && !gone.length) return done(null);
  // (il riquadro dell'OCR spesso esclude la punteggiatura finale e i bordi sfumati: la zona si allarga un poco)
  const zones = gone.map(o => ({
    x0: o.x0 - o.size * 0.2,
    x1: o.x1 + o.size * 0.3,
    y0: Math.min(o.y0 ?? Infinity, o.base - o.size * 0.86),
    y1: Math.max(o.y1 ?? -Infinity, o.base + o.size * 0.3),
    size: o.size,
  }));
  const sz = Math.max(...lineInfo.map(l => l.size)) * Math.max(1, ...toks.map(t => t.sty?.find(x => x?.k)?.k || 1));
  const boxes = draw.map(q => {
    const ln = lineAt(q.li),
      b1 = baseAt(ln, (q.x + dx) * s) / s + dy,
      b2 = baseAt(ln, (q.x + dx + q.w) * s) / s + dy;
    return { x0: q.x + dx - 0.5, x1: q.x + dx + q.w + 0.5 + (q.t.styled ? sz * 0.3 : 0), y0: Math.min(b1, b2) - sz * 0.95, y1: Math.max(b1, b2) + sz * 0.32 };
  });
  // sprite: le righe vanno su un'altra pagina (il testo passato alla pagina dopo): solo le lettere, su fondo trasparente;
  // qui non c'è niente da cancellare (lo fa il pezzo rimasto nella pagina d'origine)
  const all = sprite ? boxes : [...zones, ...boxes];
  // ritaglio stretto attorno a ciò che cambia: fuori resta la pagina com'è (niente ricampionamento delle righe vicine)
  const R = {
    x: Math.min(...all.map(z => z.x0)) - sz * 0.2,
    y: Math.min(...all.map(z => z.y0)) - sz * 0.06,
    x1: Math.max(...all.map(z => z.x1)) + sz * 0.2,
    y1: Math.max(...all.map(z => z.y1)) + sz * 0.06,
  };
  // (nel ritaglio anche le parole degli altri blocchi che si spostano: lì sotto sono già state tolte, non devono ricomparire)
  const E = sprite
    ? carta(
        hi,
        old.map(o => ({ x0: o.x0, x1: o.x1, y0: o.base - o.size, y1: o.base + o.size * 0.3 })),
        R,
      )
    : erase(hi, [...zones, ...also.filter(z => z.x0 < R.x1 && z.x1 > R.x && z.y0 < R.y1 && z.y1 > R.y)], R);
  if (!E) return done(null);
  // inchiostro: quello delle parole originali
  const inkPx = [];
  for (const o of old.slice(0, 40)) {
    const r = segOf(o.src);
    if (!r) continue;
    const M = r.all;
    for (let k = 0; k < M.a.length; k += 3) if (M.a[k] > 230) inkPx.push(((M.y + Math.floor(k / M.w)) * hi.w + M.x + (k % M.w)) * 4);
  }
  const ink = inkPx.length ? [0, 1, 2].map(c => inkPx.reduce((t, i) => t + hi.rgba[i + c], 0) / inkPx.length) : [40, 40, 45];
  const rgbOf = hex => {
    const m2 = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m2) return null;
    const v = parseInt(m2[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  };
  const stamp = (M, X, Y, sc = 1, col = ink) => {
    const mw = Math.round(M.w * sc),
      mh = Math.round(M.h * sc);
    for (let y = 0; y < mh; y++) {
      const Yy = Math.round(Y) + y - E.Y0;
      if (Yy < 0 || Yy >= E.H) continue;
      const sy = Math.min(M.h - 1, Math.floor(y / sc));
      for (let x = 0; x < mw; x++) {
        const Xx = Math.round(X) + x - E.X0;
        if (Xx < 0 || Xx >= E.W) continue;
        const a = M.a[sy * M.w + Math.min(M.w - 1, Math.floor(x / sc))] / 255;
        if (!a) continue;
        const i = (Yy * E.W + Xx) * 4;
        for (let c = 0; c < 3; c++) E.px[i + c] = E.px[i + c] * (1 - a) + col[c] * a;
      }
    }
  };
  const bar = (X0, X1, Yc, th, col) => {
    for (let y = Math.round(Yc - th / 2); y < Math.round(Yc + th / 2); y++) {
      const Yy = y - E.Y0;
      if (Yy < 0 || Yy >= E.H) continue;
      for (let x = Math.round(X0); x < Math.round(X1); x++) {
        const Xx = x - E.X0;
        if (Xx < 0 || Xx >= E.W) continue;
        const i = (Yy * E.W + Xx) * 4;
        for (let c = 0; c < 3; c++) E.px[i + c] = col[c];
      }
    }
  };
  const tint = (X0, X1, Y0, Y1, col) => {
    for (let y = Math.round(Y0); y < Math.round(Y1); y++) {
      const Yy = y - E.Y0;
      if (Yy < 0 || Yy >= E.H) continue;
      for (let x = Math.round(X0); x < Math.round(X1); x++) {
        const Xx = x - E.X0;
        if (Xx < 0 || Xx >= E.W) continue;
        const i = (Yy * E.W + Xx) * 4;
        for (let c = 0; c < 3; c++) E.px[i + c] = (E.px[i + c] * col[c]) / 255;
      }
    }
  };
  for (let qi = 0; qi < draw.length; qi++) {
    const q = draw[qi],
      ln = lineAt(q.li),
      X = (q.x + dx) * s,
      base = baseAt(ln, X) + dy * s;
    // parole uguali spostate: copiate pixel per pixel (bordi sfumati e grana della carta compresi), non ridisegnate;
    // quelle che scorrono insieme sulla stessa riga come un'unica striscia, con i bordi sfumati (nessuna cucitura)
    if (q.t.o) {
      const o = q.t.o,
        li0 = lineInfo[o.li],
        srcBase = li0.b0 + li0.slope * o.x0 * s,
        ddx = Math.round(X - o.x0 * s),
        ddy = Math.round(base - srcBase);
      const run = [q];
      while (qi + 1 < draw.length) {
        const n2 = draw[qi + 1];
        if (!n2.t.o || n2.li !== q.li || n2.t.o.li !== o.li || Math.round((n2.x + dx) * s - n2.t.o.x0 * s) !== ddx) break;
        run.push(n2);
        qi++;
      }
      const pad = Math.max(2, Math.round(s * 0.8)),
        F = Math.max(2, Math.round(s * 0.7)),
        last = run[run.length - 1].t.o;
      const sx0 = Math.max(0, Math.floor(o.x0 * s) - pad),
        sx1 = Math.min(hi.w, Math.ceil(last.x1 * s) + pad);
      const ys = run.map(r2 => r2.t.o),
        sy0 = Math.max(0, Math.floor(Math.min(...ys.map(w => Math.min(w.y0 ?? Infinity, w.base - w.size * 0.86))) * s) - pad),
        sy1 = Math.min(hi.h, Math.ceil(Math.max(...ys.map(w => Math.max(w.y1 ?? -Infinity, w.base + w.size * 0.28))) * s) + pad);
      // carta con trama (retro trasparente, grana forte): si sposta solo l'inchiostro, con i bordi sfumati veri, sopra la
      // carta ricostruita; carta pulita: si copia la striscia così com'è
      // l'inchiostro che è di queste parole (le loro lettere, con i bordi sfumati): nella striscia cadono anche le gambe e le
      // cime delle lettere delle righe vicine, che non si devono spostare (resterebbero come un alone intorno al testo)
      const SW = sx1 - sx0,
        SH = sy1 - sy0;
      let own = new Uint8Array(SW * SH);
      for (const r2 of run) {
        const sg = segOf(r2.t.o.src);
        if (!sg?.all) {
          own = null;
          break;
        }
        const M = sg.all;
        for (let y = 0; y < M.h; y++)
          for (let x = 0; x < M.w; x++) {
            if (!M.a[y * M.w + x]) continue;
            for (let dy = -1; dy <= 1; dy++)
              for (let dx2 = -1; dx2 <= 1; dx2++) {
                const X = M.x + x + dx2 - sx0,
                  Y = M.y + y + dy - sy0;
                if (X >= 0 && Y >= 0 && X < SW && Y < SH) own[Y * SW + X] = 1;
              }
          }
      }
      const G0 = grayOf(hi);
      const gs = [];
      let lo = 255;
      for (let y = sy0; y < sy1; y += 2)
        for (let x = sx0; x < sx1; x += 2) {
          const v = grayOf(hi)[y * hi.w + x];
          if (v < lo) lo = v;
          gs.push(v);
        }
      gs.sort((a2, b2) => a2 - b2);
      const bg = gs[Math.floor(gs.length * 0.75)] || 245,
        paperPx = gs.filter(v => v >= bg - 30),
        mean = paperPx.reduce((t, v) => t + v, 0) / Math.max(1, paperPx.length),
        sd = Math.sqrt(paperPx.reduce((t, v) => t + (v - mean) ** 2, 0) / Math.max(1, paperPx.length));
      // le lettere intere: la sagoma letta può prenderne solo un pezzo (una «e» tagliata a metà); si aggiunge tutto
      // l'inchiostro attaccato (le righe vicine, staccate dalla carta, restano fuori)
      if (own) {
        const G = grayOf(hi),
          st = [];
        for (let i = 0; i < own.length; i++) if (own[i] === 1 && G[(sy0 + Math.floor(i / SW)) * hi.w + sx0 + (i % SW)] < bg - 14) st.push(i);
        while (st.length) {
          const i = st.pop(),
            x = i % SW,
            y = (i - x) / SW;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx2 = -1; dx2 <= 1; dx2++) {
              const X = x + dx2,
                Y = y + dy;
              if (X < 0 || Y < 0 || X >= SW || Y >= SH) continue;
              const j = Y * SW + X;
              if (own[j] || G[(sy0 + Y) * hi.w + sx0 + X] >= bg - 14) continue;
              own[j] = 2;
              st.push(j);
            }
        }
        // (e il bordo sfumato attorno a quello aggiunto)
        for (let i = 0; i < own.length; i++)
          if (own[i] === 2)
            for (let dy = -1; dy <= 1; dy++)
              for (let dx2 = -1; dx2 <= 1; dx2++) {
                const X = (i % SW) + dx2,
                  Y = Math.floor(i / SW) + dy;
                if (X >= 0 && Y >= 0 && X < SW && Y < SH && !own[Y * SW + X]) own[Y * SW + X] = 3;
              }
      }
      if (sd > 3.2 && bg - lo > 40) {
        const G = grayOf(hi);
        for (let y = sy0; y < sy1; y++) {
          const Yy = y + ddy - E.Y0;
          if (Yy < 0 || Yy >= E.H) continue;
          for (let x = sx0; x < sx1; x++) {
            const Xx = x + ddx - E.X0;
            if (Xx < 0 || Xx >= E.W) continue;
            if (own && !own[(y - sy0) * SW + x - sx0]) continue;
            const j = (y * hi.w + x) * 4,
              a = Math.max(0, Math.min(1, ((bg - G[y * hi.w + x] - sd) / Math.max(1, bg - lo - sd)) * 1.08));
            if (a < 0.06) continue;
            const i = (Yy * E.W + Xx) * 4;
            for (let c = 0; c < 3; c++) {
              const ink = Math.max(0, Math.min(255, (hi.rgba[j + c] - (1 - a) * bg) / a));
              E.px[i + c] = E.px[i + c] * (1 - a) + ink * a;
            }
            E.px[i + 3] = 255;
          }
        }
        continue;
      }
      // fusione invisibile: la differenza di luminosità tra la striscia e la carta dove arriva (misurata sui bordi
      // sinistro e destro) si compensa sfumandola lungo la striscia, così non resta nessun gradino ai bordi
      const edgeMean = (xs, dst) => {
        let t = 0,
          k = 0;
        for (const xx of xs)
          for (let y = sy0; y < sy1; y++) {
            const X = dst ? xx + ddx - E.X0 : xx,
              Y = dst ? y + ddy - E.Y0 : y;
            let v;
            if (dst) {
              if (X < 0 || Y < 0 || X >= E.W || Y >= E.H) continue;
              const i = (Y * E.W + X) * 4;
              v = (E.px[i] * 77 + E.px[i + 1] * 150 + E.px[i + 2] * 29) >> 8;
            } else v = grayOf(hi)[Y * hi.w + X];
            if (v >= bg - 30) {
              t += v;
              k++;
            }
          }
        return k ? t / k : null;
      };
      const L0 = [sx0, sx0 + 1, sx0 + 2],
        R0 = [sx1 - 1, sx1 - 2, sx1 - 3],
        dL = (edgeMean(L0, true) ?? 0) - (edgeMean(L0, false) ?? 0),
        dR = (edgeMean(R0, true) ?? 0) - (edgeMean(R0, false) ?? 0);
      const offL = Math.abs(dL) < 12 ? dL : 0,
        offR = Math.abs(dR) < 12 ? dR : 0;
      for (let y = sy0; y < sy1; y++) {
        const Yy = y + ddy - E.Y0;
        if (Yy < 0 || Yy >= E.H) continue;
        const ey = Math.min(y - sy0, sy1 - 1 - y);
        for (let x = sx0; x < sx1; x++) {
          const Xx = x + ddx - E.X0;
          if (Xx < 0 || Xx >= E.W) continue;
          const i = (Yy * E.W + Xx) * 4,
            gsrc = G0[y * hi.w + x];
          // inchiostro di un'altra riga: resta la carta (o ciò che c'è) dove arriva; carta che arriverebbe sopra dell'inchiostro
          // già presente (testo spostato sopra altro testo): l'inchiostro sotto resta visibile
          if (own && gsrc < bg - 14 && !own[(y - sy0) * SW + x - sx0]) continue;
          if (gsrc >= bg - 22 && (E.px[i] * 77 + E.px[i + 1] * 150 + E.px[i + 2] * 29) / 256 < bg - 40) continue;
          const e2 = Math.min(ey, x - sx0, sx1 - 1 - x),
            a = e2 >= F ? 1 : (e2 + 1) / (F + 1),
            j = (y * hi.w + x) * 4,
            off = offL + ((offR - offL) * (x - sx0)) / Math.max(1, sx1 - sx0 - 1);
          for (let c = 0; c < 3; c++) E.px[i + c] = E.px[i + c] * (1 - a) + (hi.rgba[j + c] + off) * a;
          E.px[i + 3] = 255;
        }
      }
      continue;
    }
    const look = ln.look || lineInfo[0].look,
      sw = Math.max(1, Math.round(look?.sw || s * 0.5)),
      stOf = gq => q.t.sty?.[gq.ci] || null;
    const st0 = q.t.sty?.find(Boolean) || null,
      size = ln.size * (st0?.k || 1);
    // evidenziatore: sotto le lettere, come un pennarello (moltiplica)
    if (st0?.hl) {
      const c = rgbOf(st0.hl);
      if (c) tint(X - s * 0.4, X + q.w * s + s * 0.4, base - size * 0.9 * s, base + size * 0.25 * s, c);
    }
    for (const gq of q.t.seq) {
      const cs = stOf(gq);
      let M = gq.m;
      if (cs?.bold > 0) M = morph(M, Math.max(1, Math.round(sw * 0.35)));
      else if (cs?.bold < 0) M = morph(M, -1);
      if (cs?.ital > 0) M = shear(M, gq.base != null ? gq.base - M.y : -(gq.top ?? 0) - (M.y - gq.m.y));
      const col = (cs?.c && rgbOf(cs.c)) || ink,
        gx = X + gq.x + (M.x - gq.m.x) * gq.scale,
        gb = baseAt(ln, X + gq.x) + dy * s;
      if (gq.base == null) stamp(M, gx, gb + (gq.top ?? 0) + (M.y - gq.m.y) * gq.scale, gq.scale, col);
      else stamp(M, gx, gb + (M.y - gq.base) * gq.scale, gq.scale, col);
    }
    // sottolineato e barrato: con lo spessore del tratto della scansione; fino alla parola dopo, se continua
    const nx = draw[qi + 1],
      cont = st => nx && nx.li === q.li && !nx.t.o && (nx.t.sty?.find(Boolean) || {})[st];
    const col0 = (st0?.c && rgbOf(st0.c)) || ink,
      x1 = cont('u') || cont('s') ? (nx.x + dx) * s : X + q.w * s;
    if (st0?.u) bar(X, cont('u') ? x1 : X + q.w * s, base + size * 0.13 * s, sw, col0);
    if (st0?.s) bar(X, cont('s') ? x1 : X + q.w * s, base - size * 0.3 * s, sw, col0);
  }
  if (sprite) trasparente(E);
  else opaqueWhereChanged(E, hi);
  return done(E);
}

/* un foglio della carta della scansione (quella attorno alle righe d'origine), grande come R: ci si scrivono le lettere */
function carta(hi, zones, R) {
  const s = hi.s,
    X0 = Math.max(0, Math.floor(R.x * s)),
    Y0 = Math.max(0, Math.floor(R.y * s)),
    W = Math.min(hi.w, Math.ceil(R.x1 * s)) - X0,
    H = Math.min(hi.h, Math.ceil(R.y1 * s)) - Y0;
  if (W < 2 || H < 2) return null;
  const G = grayOf(hi),
    sx0 = Math.max(0, Math.floor(Math.min(...zones.map(z => z.x0)) * s)),
    sx1 = Math.min(hi.w, Math.ceil(Math.max(...zones.map(z => z.x1)) * s)),
    sy0 = Math.max(0, Math.floor(Math.min(...zones.map(z => z.y0)) * s)),
    sy1 = Math.min(hi.h, Math.ceil(Math.max(...zones.map(z => z.y1)) * s)),
    conta = new Uint32Array(256);
  let n = 0;
  for (let y = sy0; y < sy1; y += 2)
    for (let x = sx0; x < sx1; x += 2) {
      conta[G[y * hi.w + x]]++;
      n++;
    }
  let pap = 245;
  for (let v = 0, k = 0; v < 256; v++)
    if ((k += conta[v]) >= n * 0.7) {
      pap = v;
      break;
    }
  const rgb = [0, 0, 0];
  let m = 0;
  for (let y = sy0; y < sy1; y += 2)
    for (let x = sx0; x < sx1; x += 2) {
      if (Math.abs(G[y * hi.w + x] - pap) > 3) continue;
      const j = (y * hi.w + x) * 4;
      for (let c = 0; c < 3; c++) rgb[c] += hi.rgba[j + c];
      m++;
    }
  for (let c = 0; c < 3; c++) rgb[c] = m ? rgb[c] / m : pap;
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    px[i * 4] = rgb[0];
    px[i * 4 + 1] = rgb[1];
    px[i * 4 + 2] = rgb[2];
    px[i * 4 + 3] = 255;
  }
  return { px, W, H, X0, Y0, n: 1, pap, rgb };
}
// la carta diventa trasparente e l'inchiostro resta, con i bordi sfumati (come ScanEdit.inchiostro)
function trasparente(E) {
  const { px, W, H, pap, rgb } = E,
    g = new Uint8Array(W * H),
    conta = new Uint32Array(256);
  for (let i = 0; i < W * H; i++) conta[(g[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8)]++;
  let q = 0;
  for (let v = 0, k = 0; v < 256; v++)
    if ((k += conta[v]) >= W * H * 0.002) {
      q = v;
      break;
    }
  const lo = Math.min(pap - 40, q);
  for (let i = 0; i < W * H; i++) {
    const al = Math.max(0, Math.min(1, ((pap - g[i]) / Math.max(1, pap - lo)) * 1.15));
    if (al < 0.12) {
      for (let c = 0; c < 3; c++) px[i * 4 + c] = rgb[c];
      px[i * 4 + 3] = 0;
      continue;
    }
    for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.max(0, Math.min(255, Math.round((px[i * 4 + c] - (1 - al) * rgb[c]) / al)));
    px[i * 4 + 3] = Math.round(al * 255);
  }
}
