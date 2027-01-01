import { clamp } from '../avvio.js';
import { BULLET, capOf, esc, median, pct, textW } from '../docx-out.js';
import { bordiXml } from './linee.js';
import { OCRFix } from '../ocr-regioni.js';
/* DocxOut: da righe a paragrafi, colori di Word, caselle di testo, dimensioni */
/* ---------- da righe a paragrafi ---------- */
// line: { x0, x1, top, bottom, base, size, words: [{ t, x0, x1, b, i, u, st, color, hl, font, size, glue }] }   (pt)
/* la riga di una colonna ha il suo corpo e la sua linea di base: nella riga intera contavano anche quelli dell'altra colonna */
function altezze(ws, l) {
  const base = median(ws.map(w => w.base).filter(v => v != null)),
    size = median(ws.map(w => w.size).filter(Boolean));
  return base == null || !size ? {} : { base, size, top: l.top + base - l.base, bottom: l.bottom + base - l.base };
}

/* note a piè di colonna: le ultime righe, più piccole del testo e staccate da quello che sta sopra */
function noteInFondo(col) {
  const corpo = median(col.map(p => p.size)),
    ps = [...col].sort((a, b) => a.top - b.top);
  let k = ps.length;
  while (k > 0 && ps[k - 1].size < corpo * 0.97) k--;
  while (k < ps.length && k > 0 && ps[k].top - ps[k - 1].bottom < ps[k].size * 0.5) k++;
  return k > ps.length / 2 && ps.length - k <= 14 ? ps.slice(k) : [];
}

/* due colonne con le righe ad altezze diverse (titoli in mezzo al testo, come negli articoli e nelle dispense): nessuna riga
   attraversa le due colonne e lo spazio fra loro non si vede guardando una riga alla volta. Vale solo per testo vero da
   tutte e due le parti: righe lunghe quasi quanto la colonna, una accanto all'altra */
function righeSfalsate(lines, a, z, step) {
  const prosa = ls => {
    if (ls.length < 8) return false;
    const w = Math.max(...ls.map(l => l.x1)) - Math.min(...ls.map(l => l.x0));
    return median(ls.map(l => l.x1 - l.x0)) > w * 0.7 && median(ls.map(l => l.words.length)) >= 4;
  };
  let best = null;
  for (let x = a; x <= z; x += step) {
    const L = lines.filter(l => l.x1 <= x),
      R = lines.filter(l => l.x0 >= x),
      cross = lines.filter(l => l.words.some(w => w.x0 < x && w.x1 > x)).length;
    if (L.length < 8 || R.length < 8 || cross > lines.length * 0.2) continue;
    const accanto = L.filter(l => R.some(r => r.top < l.bottom && r.bottom > l.top)).length,
      sc = accanto - cross * 2;
    if (accanto >= Math.min(L.length, R.length) * 0.6 && (!best || sc > best.sc)) best = { x, sc, L, R };
  }
  return best && prosa(best.L) && prosa(best.R) ? best : null;
}
/* testo su due colonne: si trova lo spazio verticale vuoto fra le colonne, ogni riga si divide in parte sinistra e destra
     e, in ogni fascia a due colonne, si legge prima tutta la colonna di sinistra e poi quella di destra (prima le righe
     delle due colonne finivano alternate nello stesso paragrafo). Ogni colonna si riporta sulla larghezza della pagina:
     in Word il testo scorre su una colonna, con i paragrafi ricomposti. */
function splitColumns(lines) {
  if (lines.length < 8) return lines;
  const xs0 = Math.min(...lines.map(l => l.x0)),
    xs1 = Math.max(...lines.map(l => l.x1)),
    Wt = xs1 - xs0;
  if (Wt < 200) return lines;
  // per ogni posizione nella fascia centrale: quante righe hanno lì uno spazio largo fra due parole, quante una parola sopra
  const step = 2,
    a = xs0 + Wt * 0.28,
    z = xs0 + Wt * 0.72;
  let best = null;
  for (let x = a; x <= z; x += step) {
    let gap = 0,
      cross = 0;
    const stretti = [];
    for (const l of lines) {
      if (l.words.some(w => w.x0 < x && w.x1 > x)) {
        cross++;
        continue;
      }
      const L = l.words.filter(w => w.x1 <= x),
        R = l.words.filter(w => w.x0 >= x);
      // (il numero di un elenco davanti alla sua riga non è una colonna)
      if (!L.length || !R.length || (L.length === 1 && NUMERO.test(L[0].t || ''))) continue;
      const da = Math.min(...R.map(w => w.x0)),
        largo = da - Math.max(...L.map(w => w.x1));
      if (largo > l.size * 1.2) gap++;
      else if (largo > l.size * 0.6) stretti.push(da);
    }
    // colonne vicine (la Gazzetta Ufficiale): lo spazio è stretto, ma le righe di destra cominciano tutte dallo stesso punto
    const uguali = stretti.length >= 6 ? stretti.filter(v => Math.abs(v - median(stretti)) < 1.5).length : 0;
    if (uguali > stretti.length * 0.7) gap += uguali;
    const sc = gap - cross * 2;
    if (!best || sc > best.sc) best = { x, sc, gap, cross };
  }
  if (!best || best.gap < 6 || best.gap < lines.length * 0.3) best = righeSfalsate(lines, a, z, step);
  if (!best) return lines;
  const gx = best.x;
  // righe divise (le parole a cavallo dello spazio fanno la riga «piena»: titoli e testo su tutta la larghezza; piena anche se in quel
  // punto c'è solo il normale spazio fra due parole)
  const piena = l => {
    if (l.words.some(w => w.x0 < gx && w.x1 > gx)) return true;
    const a = Math.max(...l.words.filter(w => w.x1 <= gx).map(w => w.x1)),
      b = Math.min(...l.words.filter(w => w.x0 >= gx).map(w => w.x0));
    return b - a < l.size * 0.7;
  };
  const parts = [];
  for (const l of lines) {
    if (piena(l)) {
      parts.push({ ...l, col: null });
      continue;
    }
    const L = l.words.filter(w => w.x1 <= gx),
      R = l.words.filter(w => w.x0 >= gx);
    for (const [ws, c] of [
      [L, 0],
      [R, 1],
    ])
      if (ws.length) parts.push({ ...l, ...altezze(ws, l), words: ws, x0: Math.min(...ws.map(w => w.x0)), x1: Math.max(...ws.map(w => w.x1)), col: c });
  }
  parts.sort((p, q) => p.top - q.top || p.x0 - q.x0);
  // testo vero su due colonne (righe lunghe quasi quanto la colonna): uno spazio bianco alla stessa altezza a sinistra e a destra non
  // è una fascia nuova, si continua a leggere la colonna. Nei moduli e nelle firme invece ogni gruppo di righe si legge da sé
  const scritta = c => {
    const ps = parts.filter(p => p.col === c),
      w = ps.length && Math.max(...ps.map(p => p.x1)) - Math.min(...ps.map(p => p.x0));
    return ps.length >= 8 && median(ps.map(p => p.x1 - p.x0)) > w * 0.7 && median(ps.map(p => p.words.length)) >= 4;
  };
  const prosa = scritta(0) && scritta(1);
  // fasce: righe di colonna consecutive (una riga piena chiude la fascia)
  const out = [];
  let band = [];
  const flush = () => {
    if (!band.length) return;
    const left = band.filter(p => p.col === 0),
      right = band.filter(p => p.col === 1);
    if (left.length >= 2 && right.length >= 2) {
      const bTop = Math.min(...band.map(p => p.top)),
        bBot = Math.max(...band.map(p => p.bottom));
      const cL0 = Math.min(...left.map(p => p.x0)),
        cL1 = Math.max(...left.map(p => p.x1)),
        cR0 = Math.min(...right.map(p => p.x0)),
        cR1 = Math.max(...right.map(p => p.x1));
      const full0 = cL0,
        full1 = Math.max(cR1, cL1);
      const remap = (p, c0, c1) => {
        const k = (full1 - full0) / Math.max(20, c1 - c0),
          f = x => full0 + (x - c0) * k;
        return { ...p, x0: f(p.x0), x1: f(p.x1), words: p.words.map(w => ({ ...w, x0: f(w.x0), x1: f(w.x1) })), colRemap: true, colK: k };
      };
      // le note in fondo a una colonna vanno dopo tutto il testo: la frase che passa all'altra colonna resta intera
      const noteS = prosa ? noteInFondo(left) : [],
        noteD = noteS.length ? noteInFondo(right) : [];
      const metti = (ps, c0, c1, giro) => {
        for (const p of ps) out.push({ ...remap(p, c0, c1), ord: giro ? bBot + 0.2 * giro + 1e-4 * (p.top - bTop) : p.top });
      };
      metti(
        left.filter(p => !noteS.includes(p)),
        cL0,
        cL1,
        0,
      );
      metti(
        right.filter(p => !noteD.includes(p)),
        cR0,
        cR1,
        1,
      );
      metti(noteS, cL0, cL1, 2);
      metti(noteD, cR0, cR1, 3);
    } else for (const p of band) out.push(p.col == null ? p : { ...p, col: null });
    band = [];
  };
  for (const p of parts) {
    if (p.col == null) {
      flush();
      out.push(p);
      continue;
    }
    const last = band[band.length - 1];
    if (last && !prosa && p.top - Math.max(...band.map(q => q.bottom)) > Math.min(p.size, last.size) * 1.8) flush();
    band.push(p);
  }
  flush();
  return out;
}

/* richiami di nota e apici («(3)», «m²») letti come righe a sé: tornano nella riga in cui stanno, scritti come apici */
export function apici(lines) {
  const corpo = median(lines.map(l => l.size)) || 10;
  const piccola = l => l.words.every(w => !w.img && (w.t || '').length <= 5) && (l.words.length === 1 || l.size < corpo * 0.8);
  const out = lines.filter(l => !piccola(l));
  for (const l of lines.filter(piccola)) {
    const resto = [];
    for (const w of l.words) {
      const o = out.find(
        o =>
          w.x1 > o.x0 - o.size &&
          w.x0 < o.x1 + o.size &&
          l.base < o.base + o.size * 0.3 &&
          l.base > o.base - o.size * 0.7 &&
          !o.words.some(q => Math.min(q.x1, w.x1) - Math.max(q.x0, w.x0) > 1.5),
      );
      if (!o) {
        resto.push(w);
        continue;
      }
      const words = [...o.words, w].sort((a, b) => a.x0 - b.x0),
        k = words.indexOf(w),
        prima = words[k - 1],
        dopo = words[k + 1],
        stretto = o.size * 0.16;
      if ((w.size || l.size) < o.size * 0.8 && l.base < o.base - o.size * 0.15) Object.assign(w, { apice: true, size: prima?.size || dopo?.size || o.size });
      if (prima && w.x0 - prima.x1 < stretto) prima.glue = true;
      if (dopo && dopo.x0 - w.x1 < stretto) w.glue = true;
      out[out.indexOf(o)] = { ...o, words, x0: Math.min(o.x0, w.x0), x1: Math.max(o.x1, w.x1) };
    }
    if (resto.length) out.push(resto.length === l.words.length ? l : { ...l, words: resto, x0: resto[0].x0, x1: resto.at(-1).x1 });
  }
  return out;
}

/* numero o lettera di un elenco: «1.» «2)» «a)» «(12)» */
const NUMERO = /^\(?(?:\d{1,2}|[a-z])[.)]$|^\(\d{1,3}\)$/i;
/* la riga r continua la frase di quella prima? Comincia con una minuscola, la precedente non chiude la frase e la sua prima parola
   non ci sarebbe stata: chi ha scritto è andato a capo perché la riga era finita (testo non giustificato, rientri, numeri a margine) */
function continua(prima, r, bordo, largo) {
  const w = r.words[0],
    fine = prima.words[prima.words.length - 1];
  if (!w?.t || !fine?.t || !/^\p{Ll}/u.test(w.t) || NUMERO.test(w.t) || /[.:;!?]$/.test(fine.t)) return false;
  // righe mandate a capo prima del bordo (testi salvati con gli «a capo»): vale una riga già lunga, allo stesso rientro
  if (prima.words.length >= 6 && prima.x1 - prima.x0 > largo * 0.7 && Math.abs(prima.x0 - r.x0) < largo * 0.03) return true;
  return prima.x1 + r.size * 0.25 + (w.x1 - w.x0) > bordo - largo * 0.02;
}

/* pezzi di una riga separati da uno spazio da colonna («Cassa      1.250,00»): sono le tabulazioni che scrive runsXml.
   Uno spazio così largo in una riga di parole tutte larghe allo stesso modo (testo giustificato) non è una colonna */
export function pezziColonna(r) {
  const ws = r.words.filter(w => w.tab || w.t || w.img),
    spazi = [];
  for (let k = 1; k < ws.length; k++) if (ws[k].x0 != null && ws[k - 1].x1 != null && !ws[k - 1].bullet) spazi.push(ws[k].x0 - ws[k - 1].x1);
  const normale = median(spazi.filter(v => v > 0)) || 0,
    out = [];
  let cur = null,
    prec = null;
  for (const w of ws) {
    if (w.tab) {
      cur = null;
      continue;
    }
    const salto = prec && prec.x1 != null && w.x0 != null ? w.x0 - prec.x1 : 0;
    if (cur && !prec.bullet && !prec.glue && salto > (w.size || r.size) * 2.6 * (r.colK || 1) && (spazi.length < 4 || salto > normale * 2.5)) cur = null;
    if (!cur) out.push((cur = { words: [], x0: w.x0, x1: w.x1 }));
    cur.words.push(w);
    cur.x1 = Math.max(cur.x1 ?? w.x1, w.x1 ?? 0);
    prec = w;
  }
  return out;
}

/* fermate di tabulazione dei pezzi di una riga (pt dal margine sinistro `da`): i numeri si appoggiano a destra, come nelle colonne
   degli importi; il resto comincia dove comincia nel PDF. Senza, Word usava le sue fermate ogni 1,25 cm e le colonne si attaccavano */
const IMPORTO = /^[-+−(€]*\s*\d[\d.,]*\s*[-+−=)%€]*$/;
export function fermate(r, da) {
  const out = [];
  for (const z of pezziColonna(r).slice(1)) {
    if (z.x0 == null) continue;
    const num = IMPORTO.test(z.words.map(w => w.t || '').join(' '));
    const v = num ? ['right', z.x1 - da] : ['left', z.x0 - da];
    if (v[1] > 1) out.push(v);
  }
  return out;
}
export const tabsXml = st => (st?.length ? `<w:tabs>${st.map(([v, x]) => `<w:tab w:val="${v}" w:pos="${tw(x)}"/>`).join('')}</w:tabs>` : '');

/* bordo sinistro e destro del testo: quelli di quasi tutte le righe piene */
export function bordiTesto(rows) {
  const full = rows.filter(r => r.words.length > 3),
    lato = (k, q, ls = rows) =>
      pct(
        ls.map(r => r[k]),
        q,
      );
  const L = full.length ? lato('x0', 0.12, full) : lato('x0', 0.1) || 56;
  return { L, R: full.length ? lato('x1', 0.9, full) : Math.max(L + 100, lato('x1', 0.9)) };
}

export function layoutPage(lines, images, tables, opts = {}) {
  lines = apici(lines.filter(l => l.words.length));
  if (!opts.colonna) lines = splitColumns(lines);
  lines.sort((a, b) => (a.ord ?? a.base) - (b.ord ?? b.base));
  const rows = [];
  for (const l of lines) {
    const vOver = o => Math.min(o.bottom, l.bottom) - Math.max(o.top, l.top) > Math.min(o.bottom - o.top, l.bottom - l.top) * 0.55;
    const r =
      !l.colRemap &&
      rows.find(
        o =>
          !o.colRemap &&
          (Math.abs(o.base - l.base) < Math.min(o.size, l.size) * 0.45 || (vOver(o) && Math.abs(o.base - l.base) < Math.max(o.size, l.size) * 1.2)) &&
          (l.x0 >= o.x1 - 2 || l.x1 <= o.x0 + 2),
      );
    if (r) {
      const parts = [r, l].sort((a, b) => a.x0 - b.x0);
      const n0 = parts[0].words.length,
        n1 = parts[1].words.length;
      const far = parts[1].x0 - parts[0].x1 > Math.min(r.size, l.size) * 2.5;
      rows[rows.indexOf(r)] = {
        ...parts[0],
        base: (n0 >= n1 ? parts[0] : parts[1]).base,
        x1: parts[1].x1,
        words: [...parts[0].words, ...(far ? [{ tab: true }] : []), ...parts[1].words],
        size: n0 >= n1 ? parts[0].size : parts[1].size,
        top: Math.min(r.top, l.top),
        bottom: Math.max(r.bottom, l.bottom),
      };
    } else rows.push(l);
  }
  rows.sort((a, b) => (a.ord ?? a.base) - (b.ord ?? b.base));
  // righe accanto a una tabella (alla sua altezza, fuori dalla griglia): nel flusso finirebbero sotto la tabella e spingerebbero giù il resto
  const side = [];
  for (const t of tables)
    for (const r of [...rows])
      if (r.base > t.y0 + 2 && r.top < t.y1 - 2 && (r.x1 < t.x0 + 2 || r.x0 > t.x1 - 2)) {
        rows.splice(rows.indexOf(r), 1);
        side.push(r);
      }
  let { L, R } = opts.campo || bordiTesto(rows);
  // una tabella con appena un titolo: il foglio è largo quanto la tabella, non quanto il titolo
  if (!opts.campo && tables.length && rows.reduce((n, r) => n + r.words.length, 0) < 40)
    [L, R] = [Math.min(L, ...tables.map(t => t.x0)), Math.max(R, ...tables.map(t => t.x1))];
  const BW = Math.max(50, R - L);
  // immagini e caselle di testo: ancorate alla pagina nella posizione originale (il testo che scorre è rimesso al suo posto
  // dagli spazi prima dei paragrafi, così nessuna delle due cose sposta l'altra); con «in linea» le immagini entrano nel flusso
  const floats = [],
    inline = [];
  for (const im of images) {
    if (im.cell) continue; // segni dentro le celle: li scrive la tabella
    im.margin = im.x1 < L + 4 || im.x0 > R - 4;
    if (!im.box && !im.side && im.margin && (!im.kind || im.kind === 'Immagine')) im.kind = 'Sigla a margine';
    // un grafico (o una figura) senza testo accanto scorre con il testo: se sopra si scrive o una tabella cresce, scende anche lui
    const sola =
      im.libera &&
      rows.some(r => r.bottom <= im.top + 2) &&
      (im.top < (opts.h || 842) * 0.85 || [...rows, ...tables.map(t => ({ top: t.y0 }))].some(r => r.top >= im.bottom - 2)) &&
      ![...rows, ...tables.map(t => ({ top: t.y0, bottom: t.y1 }))].some(r => Math.min(r.bottom, im.bottom) - Math.max(r.top, im.top) > 2);
    if (im.box || im.side || (opts.overlap !== 'inline' && !sola)) floats.push(im);
    else inline.push(im);
  }
  const sideG = [];
  for (const r of side.sort((a, b) => a.base - b.base)) {
    const g = sideG.find(g => r.base - g.rows[g.rows.length - 1].base < Math.max(r.size, 8) * 2.5 && Math.min(g.x1, r.x1) > Math.max(g.x0, r.x0) - 4);
    if (g) {
      g.rows.push(r);
      g.x0 = Math.min(g.x0, r.x0);
      g.x1 = Math.max(g.x1, r.x1);
      g.bottom = Math.max(g.bottom, r.bottom);
    } else sideG.push({ rows: [r], x0: r.x0, x1: r.x1, top: r.top, bottom: r.bottom });
  }
  for (const g of sideG) floats.push({ x0: g.x0, x1: g.x1, top: g.top, bottom: g.bottom, side: g.rows, kind: 'Testo accanto alla tabella' });
  const items = [
    ...rows.map(r => ({ kind: 'line', y: r.ord ?? r.top, r })),
    ...inline.map(im => ({ kind: 'img', y: im.top, im })),
    ...tables.map(t => ({ kind: 'table', y: t.y0, t })),
  ].sort((a, b) => a.y - b.y);
  const sizes = [];
  rows.forEach(r => {
    const n = r.words.reduce((t, w) => t + (w.t ? w.t.length : 0), 0);
    for (let k = 0; k < Math.min(n, 200); k += 4) sizes.push(r.size);
  });
  const body = median(sizes) || 11;
  // segni di elenco letti male dall'OCR (✓ → "v", "vv", "Y", "/"…) a inizio riga e seguiti da uno spazio
  for (const r of rows) {
    const w0 = r.words[0],
      w1 = r.words[1];
    if (!w0 || !w1 || w0.tab || w1.tab || w0.img || w1.img) continue;
    const t = (w0.t || '').trim(),
      gapW = w1.x0 - w0.x1,
      atL = r.x0 <= L + BW * 0.04;
    if (t.length > 3) continue;
    const nextLower = /^\p{Ll}/u.test(w1.t || '');
    if (
      /^[✓✔√©®]$|^[vVyY]{1,2}_$/.test(t) ||
      (/^[vVyYwW\/\\]{1,2}[.,]?$/.test(t) && (gapW > r.size * 0.5 || nextLower)) ||
      (atL && /^(vi|Vi|J|¥)$/.test(t) && gapW > r.size * 1.2)
    ) {
      w0.t = '✓';
      w0.bullet = true;
      w0.b = false;
    } else if (gapW > r.size * 1.2 && (BULLET.test(t) || NUMERO.test(t))) w0.bullet = true;
    else if (gapW > r.size * 0.6 && NUMERO.test(t)) {
      // numero di elenco con un rientro più stretto: lo spazio dopo il numero è molto più largo degli altri spazi della riga
      // (una riga giustificata che comincia per «2.» ha tutti gli spazi larghi allo stesso modo)
      const gaps = [];
      for (let k = 2; k < r.words.length; k++) {
        const a = r.words[k - 1],
          b = r.words[k];
        if (a.x1 != null && b.x0 != null && !a.tab && !b.tab) gaps.push(b.x0 - a.x1);
      }
      if (!gaps.length || gapW > (median(gaps) || 0) * 2.2) w0.bullet = true;
    }
  }
  const pitches = [];
  for (let i = 1; i < rows.length; i++) {
    const d = rows[i].base - rows[i - 1].base;
    if (d > body * 0.9 && d < body * 2.4) pitches.push(d);
  }
  const pitch = median(pitches) || body * 1.3;
  // una figura subito a sinistra, sulla stessa riga («[casella] per i campi digitabili»): il testo comincia lì, non è centrato
  const accanto = r => floats.some(im => !im.side && im.x1 <= r.x0 + 2 && r.x0 - im.x1 < body * 3 && im.top < r.base && im.bottom > r.top);
  const alignOf = r => {
    if (accanto(r)) return 'left';
    const cx = (r.x0 + r.x1) / 2,
      mid = (L + R) / 2;
    if (r.x0 > L + BW * 0.06 && r.x1 < R - BW * 0.06 && Math.abs(cx - mid) < BW * 0.05) return 'center';
    // (un blocco di testo sul lato destro della pagina ha le righe che partono dallo stesso punto: è allineato a sinistra)
    if (r.x1 > R - BW * 0.04 && r.x0 > L + BW * 0.35)
      return rows.some(q => q !== r && Math.abs(q.x0 - r.x0) < 1.5 && Math.abs(q.base - r.base) < pitch * 1.6) ? 'left' : 'right';
    return 'left';
  };
  const paras = [];
  let cur = null,
    prevBottom = null,
    prevBase = null;
  const startsBullet = r =>
    r.words[0] && (r.words[0].bullet || (BULLET.test((r.words[0].t || '').trim()) && r.words[1] && r.words[1].x0 - r.words[0].x1 > r.size * 0.6));
  for (const it of items) {
    if (it.kind === 'img') {
      const im = it.im;
      const cx = (im.x0 + im.x1) / 2;
      if (im.libera && opts.overlap !== 'inline') {
        paras.push({ kind: 'img', images: [im], align: 'left', fermo: im.x0, size: 1, before: 0 });
        prevBottom = im.bottom;
        prevBase = null;
        cur = null;
        continue;
      }
      const align = Math.abs(cx - (L + R) / 2) < BW * 0.08 && im.x0 > L + BW * 0.05 ? 'center' : im.x0 > L + BW * 0.45 ? 'right' : 'left';
      paras.push({
        kind: 'img',
        images: [im],
        align,
        ind: align === 'left' ? Math.max(0, im.x0 - L) : 0,
        before: prevBottom == null ? 0 : Math.max(0, im.top - prevBottom - 2),
      });
      prevBottom = im.bottom;
      prevBase = null;
      cur = null;
      continue;
    }
    if (it.kind === 'table') {
      const t = it.t;
      paras.push({ kind: 'table', t, ind: t.x0 - L, before: prevBottom == null ? 0 : Math.max(0, t.y0 - prevBottom - 3) });
      prevBottom = t.y1;
      prevBase = t.y1 + body * 0.25;
      cur = null;
      continue;
    }
    const r = it.r;
    const gap = prevBase == null ? null : r.base - prevBase;
    const last = cur && cur.rows[cur.rows.length - 1];
    const cambio = !!last?.colRemap && last.col === 0 && r.col === 1; // la frase passa in cima alla colonna di destra
    // il corpo rientrato di un elenco («(4) …») può sembrare centrato: conta il rientro del paragrafo in corso
    const rientro = cur?.align === 'left' && (cur.textStart ?? cur.rows[1]?.x0);
    const al = rientro && Math.abs(r.x0 - rientro) < BW * 0.015 && (cambio || gap <= pitch * 1.3) ? 'left' : alignOf(r);
    // bordo destro della colonna in quel punto: la riga più lunga lì intorno
    const seguito =
      last &&
      pezziColonna(r).length < 2 &&
      (cambio || Math.abs(gap - pitch) < pitch * 0.35) &&
      continua(last, r, Math.max(...rows.filter(q => Math.abs(q.base - r.base) < pitch * 6 && !!q.colRemap === !!r.colRemap).map(q => Math.min(q.x1, R))), BW);
    const join =
      cur &&
      cur.align !== 'center' &&
      cur.align !== 'right' &&
      al === 'left' &&
      gap != null &&
      (cambio ? seguito : gap <= pitch * 1.3 && gap > 0) &&
      (seguito || last.x1 >= R - BW * 0.14 * (last.colK || 1)) &&
      Math.abs(r.size - last.size) <= Math.max(1.2, last.size * 0.15) &&
      !startsBullet(r) &&
      // sotto una voce di elenco finita, una riga che torna al margine è un paragrafo nuovo
      !(cur.textStart != null && r.x0 < cur.textStart - r.size * 0.5 && /[.:;]$/.test(last.words.at(-1)?.t || '')) &&
      // frase finita al margine e maiuscola rientrata: comincia un altro capoverso, anche se la riga di sopra era piena
      !(
        cur.rows.length > 1 &&
        r.x0 - last.x0 > r.size * 0.8 &&
        r.x0 - last.x0 < BW * 0.15 &&
        /[.:;!?][»”")]*$/.test(last.words.at(-1)?.t || '') &&
        /^[«“"(]*\p{Lu}/u.test(r.words[0]?.t || '')
      ) &&
      pezziColonna(r).length < 2 &&
      (r.x0 <= cur.rows[0].x0 + BW * 0.04 ||
        (cur.textStart != null && Math.abs(r.x0 - cur.textStart) < BW * 0.03) ||
        (cur.rows.length > 1 && Math.abs(r.x0 - cur.rows[1].x0) < BW * 0.03) ||
        (seguito && cur.rows.length === 1 && r.x0 - last.x0 < BW * 0.12));
    if (join) cur.rows.push(r);
    else {
      cur = {
        kind: 'text',
        rows: [r],
        align: al,
        before: prevBase == null ? (prevBottom == null ? 0 : Math.max(0, r.top - prevBottom - 2)) : Math.max(0, gap - pitch),
      };
      if (startsBullet(r) && r.words[1] && r.words[1].t) {
        cur.textStart = r.words[1].x0;
        cur.marker = r.words[0];
      }
      paras.push(cur);
    }
    prevBase = r.base;
    prevBottom = r.bottom;
  }
  for (const p of paras) {
    if (p.kind !== 'text') continue;
    const rs = p.rows;
    if (rs.length >= 2) {
      const inner = rs.slice(0, -1),
        fullN = inner.filter(r => r.x1 >= R - BW * 0.035).length;
      if (p.align === 'left' && fullN >= Math.max(1, inner.length * 0.6)) p.align = 'both';
      const second = rs[1].x0;
      p.ind = Math.max(0, second - L);
      p.first = rs[0].x0 - L - p.ind;
      const ds = [];
      for (let i = 1; i < rs.length; i++) if (rs[i].base > rs[i - 1].base) ds.push(rs[i].base - rs[i - 1].base);
      p.pitch = median(ds);
    } else {
      p.ind = p.align === 'left' ? Math.max(0, rs[0].x0 - L) : 0;
      p.first = 0;
      if (p.textStart != null) {
        p.ind = Math.max(0, p.textStart - L);
        p.first = rs[0].x0 - p.textStart;
      }
    }
    if (Math.abs(p.ind) < BW * 0.012) p.ind = 0;
    if (Math.abs(p.first) < BW * 0.012) p.first = 0;
    // dentro un paragrafo il testo ha una sola dimensione: le piccole differenze di misura si uniformano
    const ws = rs.flatMap(r => r.words).filter(w => w.size && w.t);
    const sz = [];
    for (const w of ws) for (let k = 0; k < Math.min(30, w.t.length); k++) sz.push(w.size);
    const pm = median(sz);
    if (pm) for (const w of ws) if (Math.abs(w.size / pm - 1) < 0.18) w.size = pm;
    p.size = pm || median(rs.map(r => r.size));
  }
  return {
    paras,
    floats,
    L,
    R,
    body,
    pitch,
    top: rows.length || tables.length ? Math.min(...rows.map(r => r.top), ...tables.map(t => t.y0)) : 56,
    bottom: Math.max(rows.length ? Math.max(...rows.map(r => r.bottom)) : 56, ...tables.map(t => t.y1)),
  };
}

/* colori: misure vicine ai colori standard di Word diventano esattamente quelli (e le evidenziazioni usano i colori di Word) */
const TEXT_COLORS = [
  'C00000',
  'FF0000',
  'FFC000',
  'FFFF00',
  '92D050',
  '00B050',
  '00B0F0',
  '0070C0',
  '002060',
  '7030A0',
  '0000FF',
  '008000',
  '800080',
  '808080',
  '1F4E79',
  'ED7D31',
  '843C0C',
];

const HL = {
  yellow: 'FFFF00',
  green: '00FF00',
  cyan: '00FFFF',
  magenta: 'FF00FF',
  blue: '0000FF',
  red: 'FF0000',
  darkBlue: '000080',
  darkCyan: '008080',
  darkGreen: '008000',
  darkMagenta: '800080',
  darkRed: '800000',
  darkYellow: '808000',
  darkGray: '808080',
  lightGray: 'C0C0C0',
};

const rgbOf = h => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];

const dist = (a, b) => {
  const x = rgbOf(a),
    y = rgbOf(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

export function snapColor(h) {
  if (!h) return null;
  let best = h,
    bd = 70;
  for (const c of TEXT_COLORS) {
    const d = dist(h, c);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

function snapHL(h, esatto) {
  if (!h) return null;
  // colore letto dal file: un evidenziatore di Word solo se è proprio quello
  if (esatto) {
    const pari = Object.entries(HL).find(([, c]) => dist(h, c) < 40);
    return pari ? { name: pari[0] } : { fill: h };
  }
  // la carta stampata o scansionata schiarisce: si confronta la tinta, non la luminosità
  const [r, g, b] = rgbOf(h),
    mx = Math.max(r, g, b) || 1,
    n = [(r / mx) * 255, (g / mx) * 255, (b / mx) * 255]
      .map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  let best = null,
    bd = 110;
  for (const [name, c] of Object.entries(HL)) {
    const d = dist(n, c);
    if (d < bd) {
      bd = d;
      best = name;
    }
  }
  return best ? { name: best } : { fill: h };
}

/* ---------- XML ---------- */
export const tw = pt => Math.round(pt * 20);

export const hs = sz => Math.round(sz * 2);

export function rPr(f, ctx) {
  const fnt = ctx.forceFont || f.font;
  return (
    '<w:rPr>' +
    (fnt && fnt !== ctx.font ? `<w:rFonts w:ascii="${esc(fnt)}" w:hAnsi="${esc(fnt)}" w:cs="${esc(fnt)}"/>` : '') +
    (f.b ? '<w:b/><w:bCs/>' : '') +
    (f.i ? '<w:i/><w:iCs/>' : '') +
    (f.st ? '<w:strike/>' : '') +
    (f.color ? `<w:color w:val="${f.color}"/>` : '') +
    (ctx.condense ? `<w:spacing w:val="${-ctx.condense}"/>` : '') +
    (ctx.scale && ctx.scale < 100 ? `<w:w w:val="${ctx.scale}"/>` : '') +
    `<w:sz w:val="${hs(f.size * (ctx.fscale || 1))}"/><w:szCs w:val="${hs(f.size * (ctx.fscale || 1))}"/>` +
    (f.hl?.name ? `<w:highlight w:val="${f.hl.name}"/>` : '') +
    (f.u ? '<w:u w:val="single"/>' : '') +
    (f.hl && !f.hl.name ? `<w:shd w:val="clear" w:color="auto" w:fill="${f.hl.fill}"/>` : '') +
    (f.apice ? '<w:vertAlign w:val="superscript"/>' : '') +
    '</w:rPr>'
  );
}

const keyOf = f => [f.b, f.i, f.u, f.st, f.color, f.hl?.name || f.hl?.fill, f.font, f.size, f.link || '', !!f.apice].join('|');

function runsXml(rows, size, ctx) {
  const out = [];
  let buf = '',
    fmt = null;
  const flush = () => {
    if (!buf) return;
    const pr = rPr(fmt, ctx);
    const rx = buf
      .split(/([\t\n])/)
      .map(t =>
        t === '\t' ? `<w:r>${pr}<w:tab/></w:r>` : t === '\n' ? `<w:r>${pr}<w:br/></w:r>` : t ? `<w:r>${pr}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>` : '',
      )
      .join('');
    // collegamento del PDF: resta un collegamento (cliccabile) nel documento Word
    if (fmt.link && ctx.links) {
      let k = ctx.links.indexOf(fmt.link);
      if (k < 0) {
        ctx.links.push(fmt.link);
        k = ctx.links.length - 1;
      }
      out.push(`<w:hyperlink r:id="rIdL${k + 1}" w:history="1">${rx}</w:hyperlink>`);
    } else out.push(rx);
    buf = '';
  };
  const styleOf = w => ({
    b: !!w.b,
    i: !!w.i,
    u: !!w.u,
    st: !!w.st,
    color: w.esatto ? w.color : snapColor(w.color),
    hl: snapHL(w.hl, w.esatto),
    font: w.font || null,
    size: w.size || size,
    link: w.link || null,
    apice: !!w.apice,
  });
  const sameHL = (a, b) => a && b && (a.name || a.fill) === (b.name || b.fill);
  const between = (a, b) => ({
    link: a.link && a.link === b.link ? a.link : null,
    b: !!(a.b && b.b),
    i: !!(a.i && b.i),
    u: !!(a.u && b.u),
    st: !!(a.st && b.st),
    color: a.color === b.color ? a.color : null,
    hl: sameHL(a.hl, b.hl) ? a.hl : null,
    font: a.font || b.font,
    size: Math.min(a.size, b.size),
  });
  const put = (txt, f) => {
    if (!fmt || keyOf(fmt) !== keyOf(f)) {
      flush();
      fmt = f;
    }
    buf += txt;
  };
  let prevW = null;
  rows.forEach((r, ri) => {
    const inizi = new Set(
      pezziColonna(r)
        .slice(1)
        .map(z => z.words[0]),
    );
    r.words.forEach((w, wi) => {
      if (w.tab) {
        put('\t', fmt || styleOf({ size }));
        return;
      }
      if (w.img) {
        put(inizi.has(w) ? '\t' : ' ', fmt || styleOf({ size }));
        flush();
        out.push(picXml(w.img, null, ctx));
        prevW = null;
        return;
      }
      const t = w.t;
      if (!t) return;
      const sw = styleOf(w);
      if (prevW && wi > 0 && !r.words[wi - 1].tab) {
        if (prevW.bullet) put('\t', styleOf({ size: sw.size }));
        else if (!prevW.glue) put(inizi.has(w) ? '\t' : ' ', between(styleOf(prevW), sw));
      } else if (wi === 0 && ri > 0 && prevW) {
        // a capo voluto (la parola dopo ci sarebbe stata): resta; altrimenti la riga continua, unendo le parole spezzate col trattino
        if (rows[ri - 1].acapo) put('\n', between(styleOf(prevW), sw));
        else if (/\p{L}[-\u00AD]$/u.test(buf) && /^\p{Ll}/u.test(t)) buf = buf.slice(0, -1);
        else if (spezzata(buf, t)) {
          /* parola andata a capo senza trattino (celle strette lette dall'OCR: «RESPONSABI» ↵ «LITÀ»): si riunisce */
        } else if (!prevW.glue) put(' ', between(styleOf(prevW), sw));
      }
      put(t, sw);
      prevW = w;
    });
  });
  flush();
  return out.join('');
}

// fine riga + inizio della riga dopo formano una parola comune del lessico, e uno dei due pezzi da solo non è una parola (o è rarissima)
export const spezzata = (buf, t) => {
  if (typeof OCRFix === 'undefined' || !OCRFix.costo) return false;
  const a = (buf.match(/(\p{L}{2,})$/u) || [])[1],
    b = (String(t).match(/^(\p{L}{1,})/u) || [])[1];
  if (!a || !b || a.length + b.length < 6) return false;
  // stessa scrittura: tutto maiuscolo o tutto minuscolo (non «fine.» ↵ «Inizio»)
  const up = x => x === x.toUpperCase();
  const low = x => x === x.toLowerCase();
  if (up(b) ? !up(a) : !low(b) || !low(a.slice(1))) return false;
  // costo nel lessico: più basso = parola più comune; ≥ 700 = forma rara (solo dalle regole del dizionario) o frammento
  try {
    const c = x => OCRFix.costo(x),
      cw = c(a + b);
    return cw != null && cw < 700 && [c(a), c(b)].some(v => v == null || v >= 700);
  } catch {
    return false; // lessico non caricato (PDF con il testo, senza OCR): le righe restano come sono
  }
};
export function paraXml(p, ctx) {
  if (p.kind === 'table') return tableXml(p, ctx);
  const ppr = [];
  if (p.pageBreak) ppr.push('<w:pageBreakBefore/>');
  // elenco vero: il segno (• o il numero) lo scrive Word, il rientro resta quello misurato
  if (p.list) ctx.lists = (ctx.lists || 0) + 1;
  if (p.list) ppr.push(`<w:numPr><w:ilvl w:val="${p.list.lvl}"/><w:numId w:val="${p.list.numId}"/></w:numPr>`);
  ppr.push(bordiXml(p, ctx));
  if (p.ombra) ppr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${p.ombra}"/>`);
  if (p.tabs?.length) ppr.push(tabsXml(p.tabs));
  // interlinea esatta = passo misurato (la posizione delle righe non dipende dal carattere); immagini in linea: interlinea singola
  const sp = p.kind === 'img' ? ' w:line="240" w:lineRule="auto"' : p.lineH ? ` w:line="${tw(p.lineH)}" w:lineRule="exact"` : '';
  ppr.push(`<w:spacing w:before="${tw(clamp(p.before || 0, 0, 800))}" w:after="0"${sp}/>`);
  if (p.ind || p.first || p.list || p.destra)
    ppr.push(
      `<w:ind w:left="${tw(p.ind || 0)}"${p.destra ? ` w:right="${tw(p.destra)}"` : ''}${p.first > 0 ? ` w:firstLine="${tw(p.first)}"` : p.first < 0 ? ` w:hanging="${tw(-p.first)}"` : p.list ? ' w:hanging="0"' : ''}/>`,
    );
  if (p.align && p.align !== 'left') ppr.push(`<w:jc w:val="${p.align}"/>`);
  const segno = p.list && p.marker?.color ? `<w:color w:val="${p.marker.color}"/>` : ''; // il segno dell'elenco prende il colore da qui
  if (p.size) ppr.push(`<w:rPr>${segno}<w:sz w:val="${hs(p.size)}"/><w:szCs w:val="${hs(p.size)}"/></w:rPr>`);
  if (p.kind === 'img') return `<w:p><w:pPr>${ppr.join('')}</w:pPr>${p.images.map(im => picXml(im, null, ctx)).join('')}</w:p>`;
  {
    const ws = p.rows.flatMap(r => r.words.filter(w => w.t)),
      len = ws.reduce((t, w) => t + w.t.length + 1, 0),
      sz = median(ws.map(w => w.size || p.size || ctx.body)) || ctx.body;
    const big = sz >= ctx.body * 1.45 ? 1 : sz >= ctx.body * 1.15 ? 2 : 0,
      bold = ws.length && ws.every(w => w.b),
      last = ws[ws.length - 1]?.t || '';
    const lvl =
      ws.length &&
      p.rows.length <= 3 &&
      len <= 160 &&
      !/[.;,:]$/.test(last) &&
      /[\p{L}\p{N}]/u.test(last) &&
      ws.some(w => /\p{L}{2}/u.test(w.t)) &&
      (big || (bold && len <= 100 && p.align !== 'right'))
        ? big || 3
        : 0;
    if (lvl) {
      ppr.unshift(`<w:pStyle w:val="Heading${lvl}"/>`, '<w:keepNext/>');
      ctx.headings = (ctx.headings || 0) + 1;
    }
  }
  return `<w:p><w:pPr>${ppr.join('')}</w:pPr>${scritteXml(p, ctx)}</w:p>`;
}
/* il testo di un paragrafo, con i suoi caratteri stretti */
export function scritteXml(p, ctx) {
  ctx.scale = p.scale;
  ctx.condense = p.condense;
  const runs = runsXml(p.list ? [{ ...p.rows[0], words: p.rows[0].words.slice(1) }, ...p.rows.slice(1)] : p.rows, p.size, ctx);
  ctx.scale = ctx.condense = 0;
  return runs;
}

/* il primo paragrafo di una pagina (lay) è il seguito dell'ultimo della pagina prima? Stesso corpo, riga prima piena fino al bordo e
   frase non chiusa */
export function seguitoDiPagina(prima, lay) {
  const a = prima.paras.at(-1),
    b = lay.paras[0];
  if (a?.kind !== 'text' || b?.kind !== 'text' || b.marker || !['left', 'both'].includes(a.align) || !['left', 'both'].includes(b.align)) return false;
  const u = a.rows.at(-1),
    r = { ...b.rows[0], x0: b.rows[0].x0 - lay.L + prima.L },
    BW = prima.R - prima.L,
    fine = u.words.at(-1),
    neretto = p => p.rows.every(q => q.words.every(w => !w.t || w.b));
  if (Math.abs(a.size - b.size) > Math.max(1, a.size * 0.1) || pezziColonna(u).length > 1 || pezziColonna(r).length > 1 || neretto(a) !== neretto(b))
    return false;
  // la pagina dopo comincia subito col testo (non sotto un titolo o una figura)
  if (b.rows[0].top - lay.top > a.size) return false;
  const piena = a.rows.length > 1 && u.x1 > prima.R - BW * 0.02 && fine?.t && !/[.:;!?]$/.test(fine.t) && r.x0 < prima.L + BW * 0.25 && b.first <= 0;
  return piena || continua(u, r, prima.R, BW);
}

/* cella senza testo: il paragrafo vuoto non è più alto della sua riga (quello predefinito la farebbe crescere) */
const vuota = alta => {
  const h = clamp(alta - 0.5, 1, 13);
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${tw(h)}" w:lineRule="exact"/><w:rPr><w:sz w:val="${Math.max(2, hs(Math.floor(h * 0.85)))}"/></w:rPr></w:pPr></w:p>`;
};
function cellaXml(cp, ctx) {
  const jc = cp.align !== 'left' ? `<w:jc w:val="${cp.align}"/>` : '',
    passo = cp.passo ? `w:line="${tw(cp.passo)}" w:lineRule="exact"` : 'w:line="240" w:lineRule="auto"';
  // voce di elenco nella cella: il segno sporge, il testo resta incolonnato
  const sporge = cp.marker ? clamp(cp.rows[0].words[1].x0 - cp.rows[0].words[0].x0, 6, 30) : 0;
  const rientri = sporge
    ? `<w:ind w:left="${tw((cp.inizio || 0) + sporge)}" w:hanging="${tw(sporge)}"/>`
    : cp.bordo > 0.5 || cp.inizio > 0.5
      ? `<w:ind w:left="${tw(cp.inizio || 0)}" w:right="${tw(cp.bordo || 0)}"/>`
      : '';
  ctx.scale = cp.scale;
  const runs = runsXml(cp.rows, cp.size, ctx);
  ctx.scale = 0;
  return `<w:p><w:pPr><w:spacing w:before="${tw(cp.prima || 0)}" w:after="0" ${passo}/>${rientri}${jc}<w:rPr><w:sz w:val="${hs(cp.size * (ctx.fscale || 1))}"/></w:rPr></w:pPr>${runs}</w:p>`;
}

function tableXml(p, ctx) {
  const t = p.t;
  ctx.fscale = p.tScale || 1;
  const widths = t.xs.slice(1).map((x, j) => x - t.xs[j]);
  const bsz = t.border || 4;
  const edge = (on, side) =>
    `<w:${side} w:val="${on ? 'single' : 'nil'}"${on ? ` w:sz="${bsz}" w:space="0" w:color="${typeof on === 'string' ? on : '000000'}"` : ''}/>`;
  const rowsXml = [];
  const body = ctx.body;
  for (let i = 0; i < t.R; i++) {
    const tcs = [];
    for (let j = 0; j < t.C;) {
      const c = t.cells.find(c => c.r0 <= i && i < c.r1 && c.c0 === j);
      if (!c) {
        tcs.push(`<w:tc><w:tcPr><w:tcW w:w="${tw(widths[j])}" w:type="dxa"/></w:tcPr>${vuota(t.ys[i + 1] - t.ys[i])}</w:tc>`);
        j++;
        continue;
      }
      const span = c.c1 - c.c0,
        wdt = widths.slice(c.c0, c.c1).reduce((a, b) => a + b, 0);
      const vm = c.r1 - c.r0 > 1 ? (i === c.r0 ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>') : '';
      const pr = `<w:tcPr><w:tcW w:w="${tw(wdt)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${vm}<w:tcBorders>${edge(c.bt, 'top')}${edge(c.bl, 'left')}${edge(c.bb, 'bottom')}${edge(c.br, 'right')}</w:tcBorders>${c.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/>` : ''}${c.valign ? `<w:vAlign w:val="${c.valign}"/>` : ''}</w:tcPr>`;
      let content = vuota(t.ys[i + 1] - t.ys[i]);
      if (i === c.r0 && (c.paras?.length || c.marks?.length)) {
        const items = (c.paras || []).map(cp => ({
          y: cp.rows[0].base,
          xml: cellaXml(cp, ctx),
        }));
        // segni a mano nella cella (crocette, spunte): piccola immagine, nella parte della cella dove stanno
        for (const im of c.marks || []) {
          if (!im.bytes) continue;
          const cx = (im.x0 + im.x1) / 2,
            cw = c.x1 - c.x0,
            al = Math.abs(cx - (c.x0 + c.x1) / 2) < cw * 0.18 ? 'center' : cx > c.x0 + cw * 0.6 ? 'right' : 'left';
          items.push({
            y: im.bottom,
            xml:
              `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>${al !== 'left' ? `<w:jc w:val="${al}"/>` : ''}${al === 'left' ? `<w:ind w:left="${tw(Math.max(0, im.x0 - c.x0 - 3))}"/>` : ''}<w:rPr><w:sz ` +
              `w:val="4"/></w:rPr></w:pPr>${picXml(im, null, ctx)}</w:p>`,
          });
        }
        content =
          items
            .sort((a, b) => a.y - b.y)
            .map(x => x.xml)
            .join('') || content;
      }
      tcs.push(`<w:tc>${pr}${content}</w:tc>`);
      j += span;
    }
    const rh = t.ys[i + 1] - t.ys[i];
    // il bordo si aggiunge all'altezza della riga: dieci filetti non devono allungare la tabella di dieci spessori
    const filo = t.cells.some(c => (c.r0 === i && c.bt) || (c.r1 === i + 1 && c.bb)) ? bsz / 8 : 0;
    rowsXml.push(`<w:tr><w:trPr><w:trHeight w:val="${tw(rh - filo)}" w:hRule="atLeast"/></w:trPr>${tcs.join('')}</w:tr>`);
  }
  const ind = Math.round(p.ind + (ctx.shiftAbs || 0));
  ctx.fscale = 1;
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${tw(t.x1 - t.x0)}" w:type="dxa"/><w:tblInd w:w="${tw(ind)}" ` +
    `w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="57" ` +
    `w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar><w:tblLook ` +
    `w:val="0000"/></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${tw(w)}"/>`).join('')}</w:tblGrid>${rowsXml.join('')}</w:tbl>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${p.ultima ? 20 : 120}" w:lineRule="exact"/><w:rPr><w:sz w:val="${p.ultima ? 2 : 4}"/></w:rPr></w:pPr></w:p>`
  );
}

export function picXml(im, floatAt, ctx) {
  const id = ++ctx.imgN,
    rid = 'rIdImg' + id;
  ctx.media.push({ name: `image${id}.${im.ext}`, bytes: im.bytes, rid });
  const kind = im.kind || 'Immagine';
  ctx.kinds[kind] = (ctx.kinds[kind] || 0) + 1;
  const name = `${kind} ${ctx.kinds[kind]}`;
  const cx = Math.round((im.x1 - im.x0) * 12700),
    cy = Math.round((im.bottom - im.top) * 12700);
  const graphic =
    `<wp:docPr id="${id}" name="${esc(name)}" descr="${esc(im.testo || kind + ' ritagliata dal documento originale')}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks ` +
    `noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData ` +
    `uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${esc(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off ` +
    `x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom ` +
    `prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
  if (!floatAt)
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>${graphic}</wp:inline></w:drawing></w:r>`;
  const behind = im.fondo || ctx.overlap !== 'front' ? 1 : 0;
  return (
    `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + id}" behindDoc="${behind}" ` +
    (`locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH ` +
      `relativeFrom="page"><wp:posOffset>${Math.round(floatAt.x * 12700)}</wp:posOffset></wp:positionH><wp:positionV `) +
    `relativeFrom="page"><wp:posOffset>${Math.round(floatAt.y * 12700)}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent ` +
    `l="0" t="0" r="0" b="0"/><wp:wrapNone/>${graphic}</wp:anchor></w:drawing></w:r>`
  );
}

/* casella di testo verticale ancorata alla pagina (DrawingML wps con ripiego VML): il testo ruotato resta modificabile.
     Geometria in pt; riga di testo con interlinea esatta h: linea di base a 0,8·h dal lato da cui la riga parte */
export function boxXml(im, ctx) {
  const B = im.box,
    font = ctx.forceFont || B.stile?.font || ctx.font,
    cap = capOf(font),
    v270 = B.vert === 'vert270';
  const L = B.lines,
    n = L.length,
    nat = L.map(l => Math.max(1e-3, textW(l.t, font, 1, B.stile?.b, B.stile?.i)));
  // corpo: la lunghezza dell'inchiostro di ogni riga diviso la sua larghezza naturale; mai più dello spessore delle righe permette
  let size = B.size || median(L.map((l, k) => (l.len ? l.len / nat[k] : 0)).filter(v => v > 0)) || (B.thick || 8) / 0.95;
  if (B.thick) size = Math.min(size, B.thick / 0.62);
  size = clamp(size, 4, 40);
  const bases = L.map(l => (l.base != null ? l.base : l.inkA != null ? (v270 ? l.inkA + cap * size : l.inkB - cap * size) : null));
  const ds = [];
  for (let k = 1; k < n; k++) if (bases[k] != null && bases[k - 1] != null) ds.push(Math.abs(bases[k] - bases[k - 1]));
  const h = Math.max(size * 1.02, median(ds) || size * 1.2);
  let x0 = B.x0,
    x1 = B.x1,
    y0 = B.y0,
    y1 = B.y1;
  // lato dove partono le righe (vert270: sinistra, vert: destra) e inizio lungo la riga (vert270: in basso, vert: in alto)
  let lI = 0,
    rI = 0,
    tI = 0,
    bI = 0;
  if (bases[0] != null) {
    if (v270) {
      lI = bases[0] - x0 - 0.8 * h;
      if (lI < 0) {
        x0 += lI;
        lI = 0;
      }
    } else {
      rI = x1 - bases[0] - 0.8 * h;
      if (rI < 0) {
        x1 -= rI;
        rI = 0;
      }
    }
  }
  if (v270) x1 = Math.max(x1, x0 + lI + n * h + 1);
  else x0 = Math.min(x0, x1 - rI - n * h - 1);
  const st = L.map(l => (l.start != null ? l.start : v270 ? y1 : y0));
  const s0 = v270 ? Math.max(...st) : Math.min(...st);
  if (v270) {
    bI = Math.max(0, y1 - s0);
  } else {
    tI = Math.max(0, s0 - y0);
  }
  const ind = st.map(v => Math.max(0, v270 ? s0 - v : v - s0));
  // le righe devono stare nella lunghezza del riquadro (niente a capo): se serve si riduce il corpo
  const room = y1 - y0 - tI - bI;
  let fit = 1;
  L.forEach((l, k) => {
    const need = ind[k] + nat[k] * size;
    if (need > room * 0.98) fit = Math.min(fit, (room * 0.98 - ind[k]) / (nat[k] * size));
  });
  if (fit < 1) size = Math.max(3, size * Math.max(0.5, fit));
  const body = L.map(
    (l, k) =>
      `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${tw(h)}" w:lineRule="exact"/>${ind[k] > 0.5 ? `<w:ind w:left="${tw(ind[k])}"/>` : ''}<w:rPr><w:sz w:val="${hs(size)}"/><w:szCs w:val="${hs(size)}"/></w:rPr></w:pPr><w:r>${rPr({ ...B.stile, size }, { font: ctx.font, forceFont: ctx.forceFont })}<w:t ` +
      `xml:space="preserve">${esc(l.t)}</w:t></w:r></w:p>`,
  ).join('');
  return shapeXml(ctx, {
    x0: x0 + (ctx.dx || 0),
    y0,
    w: x1 - x0,
    h: y1 - y0,
    vert: B.vert,
    ins: [lI, tI, rI, bI],
    frame: B.frame,
    body,
    name: 'Testo verticale',
    descr: 'Testo ruotato del documento originale',
  });
}

/* casella di testo ancorata alla pagina (wps, con ripiego VML), senza adattamento automatico; vert: horz | vert | vert270 */
export function shapeXml(ctx, { x0, y0, w, h, vert = 'horz', ins = [0, 0, 0, 0], frame = false, aCapo = false, fondo = null, body, name, descr }) {
  const id = ++ctx.imgN;
  ctx.boxN = (ctx.boxN || 0) + 1;
  const E = v => Math.round(v * 12700),
    pt2 = v => +v.toFixed(2),
    [lI, tI, rI, bI] = ins;
  const ln = frame ? '<a:ln w="9525"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>' : '<a:ln><a:noFill/></a:ln>';
  const flow = vert === 'horz' ? '' : `layout-flow:vertical;mso-layout-flow-alt:${vert === 'vert270' ? 'bottom-to-top' : 'top-to-bottom'}`;
  return (
    `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" ` +
    `simplePos="0" relativeHeight="${251659240 + id}" behindDoc="0" locked="0" layoutInCell="1" ` +
    `allowOverlap="1"><wp:simplePos x="0" y="0"/>` +
    (`<wp:positionH relativeFrom="page"><wp:posOffset>${E(x0)}</wp:posOffset></wp:positionH><wp:positionV ` +
      `relativeFrom="page"><wp:posOffset>${E(y0)}</wp:posOffset></wp:positionV><wp:extent cx="${E(w)}" cy="${E(h)}"/><wp:effectExtent ` +
      `l="0" t="0" r="0" b="0"/><wp:wrapNone/>`) +
    (`<wp:docPr id="${id}" name="${esc(name + ' ' + ctx.boxN)}" descr="${esc(descr)}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData ` +
      `uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/>`) +
    (`<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm><a:prstGeom ` +
      `prst="rect"><a:avLst/></a:prstGeom>${fondo ? `<a:solidFill><a:srgbClr val="${fondo}"/></a:solidFill>` : '<a:noFill/>'}${ln}</wps:spPr><wps:txbx><w:txbxContent>${body}</w:txbxContent></wps:txbx>`) +
    (`<wps:bodyPr rot="0" vert="${vert}" wrap="${vert === 'horz' && !aCapo ? 'none' : 'square'}" lIns="${E(lI)}" tIns="${E(tI)}" rIns="${E(rI)}" bIns="${E(bI)}" ` +
      `anchor="t" ` +
      `anchorCtr="0"><a:noAutofit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice>`) +
    `<mc:Fallback><w:pict><v:shape id="tb${id}" type="#_x0000_t202" style="position:absolute;margin-left:${pt2(x0)}pt;margin-top:${pt2(y0)}pt;width:${pt2(w)}pt;height:${pt2(h)}pt;z-index:${id};mso-position-horizontal-relative:page;mso-position-vertical-relative:page${flow ? ';' + flow : ''}" ${frame ? 'strokeweight=".75pt"' : 'stroked="f"'} ${fondo ? `fillcolor="#${fondo}"` : 'filled="f"'}>` +
    `<v:textbox inset="${pt2(lI)}pt,${pt2(tI)}pt,${pt2(rI)}pt,${pt2(bI)}pt"${flow ? ` style="${flow}"` : ''}><w:txbxContent>${body}</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`
  );
}

/* righe di testo accanto a una tabella (stessa altezza, fuori dalla griglia): casella di testo al loro posto, fuori dal flusso */
export function sideBoxXml(im, ctx) {
  const rows = im.side,
    size = median(rows.map(r => r.size)) || 10;
  const ds = [];
  for (let k = 1; k < rows.length; k++) ds.push(rows[k].base - rows[k - 1].base);
  const h = Math.max(size * 1.0, median(ds.filter(d => d > 0)) || size * 1.17);
  const largo = (im.x1 - im.x0) * 1.25 + 8;
  // un capoverso di un opuscolo va a capo da sé: la riga sotto continua quella sopra se lì la sua prima parola non ci stava
  const gruppi = [];
  for (const [k, r] of rows.entries()) {
    const p = rows[k - 1];
    if (im.prosa && p && Math.abs(r.x0 - p.x0) < 2.5 && p.x1 + (r.words[0].x1 - r.words[0].x0) + size * 0.25 > im.x1 - 1) gruppi.at(-1).push(r);
    else gruppi.push([r]);
  }
  const body = gruppi
    .map(g => {
      const r = g[0],
        k = rows.indexOf(r),
        gap = k ? Math.max(0, rows[k].base - rows[k - 1].base - h) : 0,
        sx = r.x0 - im.x0 > 1 ? ` w:left="${tw(r.x0 - im.x0)}"` : '',
        dx = g.length > 1 ? ` w:right="${tw(largo - (im.x1 - im.x0) - size * 0.4)}"` : '';
      ctx.scale = g.length > 1 ? Math.min(...g.map(q => q.scale || 100)) % 100 : r.scale;
      const testo = runsXml(g, r.size || size, ctx);
      ctx.scale = 0;
      return `<w:p><w:pPr>${g.length > 1 ? '' : tabsXml(fermate(r, im.x0))}<w:spacing w:before="${tw(gap)}" w:after="0" w:line="${tw(h)}" w:lineRule="exact"/>${sx || dx ? `<w:ind${sx}${dx}/>` : ''}</w:pPr>${testo}</w:p>`;
    })
    .join('');
  const tI = Math.max(0, rows[0].base - 0.8 * h - (im.rows0 ?? im.top));
  return shapeXml(ctx, {
    x0: im.x0 + (ctx.dx || 0),
    y0: im.top,
    w: largo,
    h: Math.max(im.bottom - im.top, tI + rows.length * h + 2),
    ins: [0, tI, 0, 0],
    body,
    name: 'Testo accanto alla tabella',
    descr: 'Righe di testo accanto a una tabella',
  });
}

/* dimensioni: le misure vicine si raccolgono attorno ai valori davvero usati nel documento */
export function snapSizes(tutte) {
  const pages = tutte.filter(pg => !pg.esatto); // nei PDF digitali il corpo è quello scritto nel file
  const all = [];
  for (const pg of pages) for (const l of pg.lines) for (const w of l.words) if (w.size && w.t) all.push([w.size, w.t.length]);
  for (const t of pages.flatMap(p => p.tables || []))
    for (const c of t.cells) for (const r of c.rows || []) for (const w of r.words) if (w.size) all.push([w.size, w.t.length]);
  if (!all.length) return;
  // istogramma a mezzi punti, picchi = dimensioni reali
  // le dimensioni intere sono di gran lunga le più usate: il mezzo punto solo se la misura è proprio lì
  const half = v => (Math.abs(v - Math.round(v)) < 0.35 ? Math.round(v) : Math.round(v * 2) / 2);
  const hist = new Map();
  for (const [s, n] of all) {
    const k = half(s);
    hist.set(k, (hist.get(k) || 0) + n);
  }
  const keys = [...hist.keys()].sort((a, b) => hist.get(b) - hist.get(a));
  const peaks = [];
  // un picco è una dimensione usata davvero: almeno 8 lettere (o il 3% del testo), non una parola misurata da sola
  const tot = all.reduce((t, [, n]) => t + n, 0),
    minimo = Math.min(8, Math.max(1, tot * 0.03));
  for (const k of keys) if (hist.get(k) >= minimo && !peaks.some(p => Math.abs(p - k) <= 0.75)) peaks.push(k);
  const snap = v => {
    let best = half(v),
      bd = 0.8;
    for (const p of peaks) {
      const d = Math.abs(p - v);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  };
  const apply = w => {
    if (w.size) w.size = snap(w.size);
  };
  for (const pg of pages) {
    for (const l of pg.lines) {
      for (const w of l.words) apply(w);
      l.size = median(l.words.filter(w => w.size).map(w => w.size)) || l.size;
    }
  }
  for (const t of pages.flatMap(p => p.tables || [])) for (const c of t.cells) for (const r of c.rows || []) for (const w of r.words) apply(w);
}
