import { clamp } from '../avvio.js';
import { esc, inkW, isVertLine, median, textW } from '../docx-out.js';
import { boxXml, hs, layoutPage, paraXml, picXml, sideBoxXml, snapSizes, tw } from './paragrafi.js';
import { JSZip, librerie } from '../librerie.js';
import { TextStyle } from '../text-style.js';
/* DocxOut: scrittura del .docx (pagine, elenchi, tabelle, regioni speciali, testo verticale) */
/* pages: [{ w, h, lines, images, tables }]  →  Uint8Array (.docx) */
/* ---------- tabelle senza linee ----------
     Righe di testo con le parole in colonne allineate (senza riquadri, con le sole righe orizzontali, a righe colorate):
     diventano una tabella vera di Word, senza bordi, con le colonne della stessa larghezza dell'originale. Prima finivano
     come righe con spazi e tabulazioni, e cambiando carattere o finestra le colonne si disallineavano. Stesse regole del
     foglio Excel (pezzi di riga separati da uno spazio largo, colonne = fasce occupate in quasi tutte le righe). */
const NUMLIKE = t => /^[-+(]?[€$£]?\s?\d[\d.,%'’]*\)?%?$|^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(String(t || '').trim());

function pezziRiga(l) {
  // un puntino di sporco letto come «:» o «i»: segno o lettera minuscola da sola, lontana dalle parole vicine.
  // Non apre una colonna e non finisce in tabella (le parole vere di una lettera, «e», «a», stanno tra altre parole)
  const em = l.size || 10,
    tutte = l.words.filter(w => w.t && !w.tab).sort((a, b) => a.x0 - b.x0);
  const sporco = (w, k) => {
    if (!(/^[^\p{L}\p{N}]{1,2}$/u.test(w.t) || /^\p{Ll}$/u.test(w.t))) return false;
    const p = tutte[k - 1],
      q = tutte[k + 1];
    return (!p || w.x0 - p.x1 > 1.2 * em) && (!q || q.x0 - w.x1 > 1.2 * em);
  };
  const ws = tutte.filter((w, k) => !sporco(w, k)),
    out = [];
  let cur = null;
  for (const w of ws) {
    if (cur) {
      const gap = w.x0 - cur.x1,
        last = cur.words[cur.words.length - 1],
        nb = NUMLIKE(w.t),
        pb = NUMLIKE(last.t);
      let split = gap > 0.9 * em;
      if (!split && gap > 0.42 * em && nb && pb) split = true;
      if (!split && gap > 0.6 * em && nb !== pb && !/[.:]$/.test(last.t)) split = true;
      if (!split) {
        cur.words.push(w);
        cur.x1 = Math.max(cur.x1, w.x1);
        continue;
      }
    }
    cur = { words: [w], x0: w.x0, x1: w.x1 };
    out.push(cur);
  }
  return out;
}

function tabelleLibere(pg) {
  const ls = (pg.lines || []).filter(l => l.words.length).sort((a, b) => a.top - b.top || a.x0 - b.x0);
  if (ls.length < 3) return;
  const P = new Map(ls.map(l => [l, pezziRiga(l)]));
  // gruppi di righe vicine «a colonne» (almeno due pezzi)
  const gruppi = [];
  let g = [];
  for (const l of ls) {
    const last = g[g.length - 1],
      multi = P.get(l).length >= 2;
    if (!multi || (last && (l.top - last.bottom > Math.max(last.size, l.size) * 1.9 || Math.abs(l.size - last.size) > Math.max(l.size, last.size) * 0.35))) {
      if (g.length) gruppi.push(g);
      g = [];
    }
    if (multi) g.push(l);
  }
  if (g.length) gruppi.push(g);
  const nuove = [],
    usate = new Set();
  for (const G of gruppi) {
    if (G.length < 3) continue;
    const X0 = Math.min(...G.map(l => l.x0)),
      X1 = Math.max(...G.map(l => l.x1)),
      Wd = Math.ceil(X1 - X0) + 2,
      cov = new Uint16Array(Wd);
    for (const l of G) for (const s of P.get(l)) for (let x = Math.max(0, Math.floor(s.x0 - X0)); x < Math.min(Wd, Math.ceil(s.x1 - X0)); x++) cov[x]++;
    const thr = Math.max(1, Math.floor(G.length * 0.2)),
      hulls = [];
    for (let x = 0, a = -1; x <= Wd; x++) {
      const on = x < Wd && cov[x] > thr;
      if (on && a < 0) a = x;
      if (!on && a >= 0) {
        hulls.push({ x0: a + X0, x1: x + X0 });
        a = -1;
      }
    }
    // pezzi fuori da tutte le fasce (valori in poche righe): la fascia più vicina, se è vicina; altrimenti una propria
    for (const l of G) for (const s of P.get(l)) if (!hulls.some(h => Math.min(h.x1, s.x1) - Math.max(h.x0, s.x0) > 0)) hulls.push({ x0: s.x0, x1: s.x1 });
    hulls.sort((p, q) => p.x0 - q.x0);
    const cols = [];
    for (const h of hulls) {
      const l = cols[cols.length - 1];
      if (l && h.x0 < l.x1 + 1) l.x1 = Math.max(l.x1, h.x1);
      else cols.push({ ...h });
    }
    const C = cols.length;
    if (C < 2 || C > 30) continue;
    const colDi = s => {
      let best = 0,
        bo = -Infinity;
      cols.forEach((h, i) => {
        const o = Math.min(h.x1, s.x1) - Math.max(h.x0, s.x0);
        if (o > bo) {
          bo = o;
          best = i;
        }
      });
      return best;
    };
    // righe → celle (una riga di testo che continua solo nelle colonne dopo la prima, attaccata a quella sopra, è la stessa riga)
    const righe = [];
    for (const l of G) {
      const celle = Array.from({ length: C }, () => []);
      for (const s of P.get(l)) celle[colDi(s)].push(...s.words);
      const prev = righe[righe.length - 1];
      if (prev && !celle[0].length && prev.celle[0].length && l.top - prev.bottom < l.size * 0.45 && celle.every((c, i) => !c.length || prev.celle[i].length)) {
        celle.forEach((c, i) => prev.celle[i].push(...c.map(w => ({ ...w, _riga: l }))));
        prev.bottom = l.bottom;
        prev.lines.push(l);
        continue;
      }
      righe.push({ top: l.top, bottom: l.bottom, base: l.base, size: l.size, celle, lines: [l] });
    }
    if (righe.length < 3) continue;
    // è davvero una tabella? celle brevi (non due colonne di prosa), quasi tutte le righe con almeno due colonne piene
    const piene = righe.filter(r => r.celle.filter(c => c.length).length >= Math.min(2, C)).length;
    const parolePerCella = median(righe.flatMap(r => r.celle.filter(c => c.length).map(c => c.length)));
    const numCol = cols.map((_, j) => {
      const v = righe.map(r => r.celle[j]).filter(c => c.length);
      return v.length && v.filter(c => NUMLIKE(c.map(w => w.t).join(''))).length / v.length;
    });
    if (piene < righe.length * 0.7 || parolePerCella > 5) continue;
    if (C === 2 && !(numCol.some(x => x >= 0.6) && righe.length >= 3)) continue; // due colonne senza numeri: etichetta e valore, resta testo
    const xs = [Math.min(X0, ...cols.map(c => c.x0)) - 2];
    for (let j = 1; j < C; j++) xs.push((cols[j - 1].x1 + cols[j].x0) / 2);
    xs.push(Math.max(X1, ...cols.map(c => c.x1)) + 2);
    const ys = [righe[0].top - 1.5];
    for (let i = 1; i < righe.length; i++) ys.push((righe[i - 1].bottom + righe[i].top) / 2);
    ys.push(righe[righe.length - 1].bottom + 1.5);
    const cells = [];
    righe.forEach((r, i) =>
      r.celle.forEach((ws, j) => {
        const rows = [];
        for (const w of ws.sort((a, b) => (a._riga?.base ?? r.base) - (b._riga?.base ?? r.base) || a.x0 - b.x0)) {
          const base = w._riga?.base ?? r.base,
            rr = rows.find(q => Math.abs(q.base - base) < 0.5);
          if (rr) rr.words.push(w);
          else rows.push({ base, words: [w] });
        }
        rows.forEach(q => (q.words = q.words.map(({ _riga, ...w }) => w)));
        cells.push({
          r0: i,
          r1: i + 1,
          c0: j,
          c1: j + 1,
          x0: xs[j],
          x1: xs[j + 1],
          y0: ys[i],
          y1: ys[i + 1],
          rows,
          fill: null,
          bt: false,
          bb: false,
          bl: false,
          br: false,
        });
      }),
    );
    nuove.push({ xs, ys, R: righe.length, C, cells, x0: xs[0], x1: xs[C], y0: ys[0], y1: ys[righe.length], border: 4, senza: true });
    for (const r of righe) for (const l of r.lines) usate.add(l);
  }
  if (!nuove.length) return;
  pg.lines = pg.lines.filter(l => !usate.has(l));
  pg.tables = [...(pg.tables || []), ...nuove];
}

export async function build(pages, { font = 'auto', title = '', overlap = 'behind' } = {}) {
  await librerie('lexicon').catch(() => {}); // riunisce le parole spezzate a fine riga; senza, restano come sono
  for (const pg of pages)
    try {
      tabelleLibere(pg);
    } catch (e) {
      console.warn('tabelle senza linee', e);
    }
  // carattere e dimensione misurati sulle scansioni: decisione unica su tutto il documento
  const lms = new Set(),
    allWords = [];
  for (const pg of pages) {
    for (const l of pg.lines)
      for (const w of l.words) {
        allWords.push(w);
        if (w.lm) lms.add(w.lm);
      }
    for (const t of pg.tables || [])
      for (const c of t.cells)
        for (const r of c.rows || [])
          for (const w of r.words) {
            allWords.push(w);
            if (w.lm) lms.add(w.lm);
          }
  }
  if (lms.size) {
    TextStyle.decide([...lms]);
    for (const w of allWords)
      if (w.lm) {
        w.font = w.lm.fam;
        if (w.lm.size) w.size = clamp(w.lm.size, 5, 72);
      }
    for (const pg of pages) {
      const ls = [...pg.lines].sort((a, b) => a.base - b.base);
      ls.forEach((l, k) => {
        const lm = l.words[0]?.lm;
        if (!lm || lm.nC >= 2) return;
        const prev = ls[k - 1],
          pl = prev?.words.find(w => w.lm && w.lm.nC >= 2)?.lm;
        if (pl && l.base - prev.base < (prev.size || 12) * 2 && Math.abs(l.x0 - prev.x0) < 30 && (!lm.xh || !pl.xh || Math.abs(lm.xh / pl.xh - 1) < 0.12))
          for (const w of l.words)
            if (w.lm === lm) {
              w.font = pl.fam;
              if (pl.size) w.size = clamp(pl.size, 5, 72);
            }
      });
      for (const l of pg.lines) {
        const ss = l.words.filter(w => w.size).map(w => w.size);
        if (ss.length) l.size = median(ss);
      }
    }
  }
  // corpo dalla larghezza delle parole: con il carattere giusto, una parola di 5-6 lettere misura il corpo meglio dell'altezza
  // delle lettere (pochi pixel). Vale solo se le due misure concordano (entro il 12%): con un carattere sbagliato resta l'altezza.
  for (const pg of pages)
    for (const l of pg.lines) {
      const est = [];
      for (const w of l.words) {
        if (!w.font || !w.size || w.x1 == null || !/^\p{L}{4,}$/u.test(w.t || '')) continue;
        const nat = inkW(w.t, w.font, 1, w.b, w.i);
        if (nat > 0) est.push((w.x1 - w.x0) / nat);
      }
      if (est.length < 2) continue;
      const e = median(est),
        cur = median(l.words.filter(w => w.size).map(w => w.size));
      if (cur && Math.abs(e / cur - 1) < 0.12) {
        for (const w of l.words) if (w.size) w.size = clamp((w.size * e) / cur, 5, 72);
        l.size = e;
      }
    }
  snapSizes(pages);
  // carattere prevalente del documento
  const famN = {};
  for (const pg of pages) for (const l of pg.lines) for (const w of l.words) if (w.font) famN[w.font] = (famN[w.font] || 0) + (w.t || '').length;
  const docFont = font !== 'auto' ? font : Object.entries(famN).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Times New Roman';
  // intestazione e piè ripetuti su più pagine: nel Word diventano l'intestazione e il piè di pagina (una volta sola, con il
  // numero di pagina come campo che si aggiorna), non righe ripetute nel testo di ogni pagina
  const running = { top: null, bottom: null };
  const docBodyR = median(pages.flatMap(pg => pg.lines.map(l => l.size)).filter(Boolean)) || 11;
  if (pages.length >= 2) {
    const NP = pages.length,
      key = l =>
        l.words
          .map(w => w.t || '')
          .join(' ')
          .toLowerCase()
          .replace(/\d+/g, '#')
          .trim();
    for (const side of ['top', 'bottom']) {
      const cand = pages.map(pg => {
        const ls = pg.lines.filter(l => l.words.some(w => w.t)).sort((a, b) => a.top - b.top);
        const l = side === 'top' ? ls[0] : ls[ls.length - 1];
        return l && (side === 'top' ? l.top < pg.h * 0.12 : l.bottom > pg.h * 0.88) ? l : null;
      });
      const counts = new Map();
      cand.forEach(l => {
        if (l) {
          const k = key(l);
          counts.set(k, (counts.get(k) || 0) + 1);
        }
      });
      const [bk, bn] = [...counts].sort((a, b) => b[1] - a[1])[0] || [];
      if (!bk || bn < Math.max(2, Math.ceil(NP * 0.5)) || bk.replace(/[#\s]/g, '').length < 3) continue;
      const occ = cand.map((l, i) => (l && key(l) === bk ? { l, i } : null)).filter(Boolean);
      // (un titolo in cima a ogni pagina, più grande del testo, non è un'intestazione)
      if (occ[0].l.size > docBodyR * 1.05 || (occ[0].l.words.every(w => !w.t || w.b) && occ[0].l.size >= docBodyR)) continue;
      const first = occ[0].l,
        words = first.words
          .filter(w => w.t)
          .map((w, k) => {
            const nums = occ.map(o => {
              const ws = o.l.words.filter(x => x.t);
              return ws[k] && /^\D*\d+\D*$/.test(ws[k].t) ? +ws[k].t.replace(/\D/g, '') : null;
            });
            let field = null;
            if (/^\d+$/.test(w.t) && nums.every(v => v != null)) {
              if (occ.length > 1 && occ.every((o, j) => nums[j] === o.i + 1)) field = 'PAGE';
              else if (nums.every(v => v === NP)) field = 'NUMPAGES';
            }
            return { ...w, field };
          });
      running[side] = { words, size: first.size, x0: first.x0, x1: first.x1, w: pages[occ[0].i].w };
      for (const o of occ) pages[o.i].lines = pages[o.i].lines.filter(l => l !== o.l);
    }
  }
  const lays = pages.map(pg => ({ pg, lay: layoutPage(pg.lines, pg.images || [], (pg.tables || []).map(tablePara), { overlap }) }));
  const numbering = listsOf(
    lays.flatMap(x => x.lay.paras),
    docFont,
  );
  const withText = lays.filter(x => x.lay.paras.length);
  const ref = withText[0]?.lay || lays[0].lay;
  const pw = median(pages.map(p => p.w)) || 595,
    ph = median(pages.map(p => p.h)) || 842;
  // margini dalle pagine di testo, pesate per quanto testo hanno: una pagina con due righe (la copia di un documento,
  // un allegato) non sposta i margini delle pagine vere
  const chars = x => x.lay.paras.reduce((t, p) => t + (p.rows || []).reduce((u, r) => u + r.words.reduce((v, w) => v + (w.t ? w.t.length : 0), 0), 0), 0) + 1;
  const wmed = f => {
    const a = withText
      .map(x => [f(x), chars(x)])
      .filter(v => Number.isFinite(v[0]))
      .sort((p, q) => p[0] - q[0]);
    const tot = a.reduce((t, v) => t + v[1], 0);
    let c = 0;
    for (const [v, w] of a) {
      c += w;
      if (c >= tot / 2) return v;
    }
    return null;
  };
  const mL = clamp(wmed(x => x.lay.L) || 56, 28, pw / 3),
    mR = clamp(pw - (wmed(x => x.lay.R) || pw - 56), 28, pw / 3);
  // margini: in alto il testo più alto delle pagine, in basso una riserva (al più 36 pt) perché il flusso non trabocchi
  const mT = clamp(Math.min(...withText.map(x => x.lay.top)) - 4 || 56, 14, ph / 4);
  const mB = clamp(Math.min(ph - (wmed(x => x.lay.bottom) ?? median(withText.map(x => x.lay.bottom))) - 6, 36) || 36, 10, ph / 4);
  const bodies = withText.map(x => x.lay.body),
    body = Math.round((median(bodies) || 12) * 2) / 2;
  const lineFactor = /times|georgia|garamond|cambria|book/i.test(docFont) ? 1.15 : /calibri/i.test(docFont) ? 1.22 : /courier/i.test(docFont) ? 1.13 : 1.15;
  const ctx = { media: [], imgN: 0, font: docFont, forceFont: font !== 'auto' ? font : null, lineFactor, kinds: {}, overlap, body, links: [] };
  const textW_ = W => textW(W.t, ctx.forceFont || W.font || docFont, W.size, W.b, W.i);
  const xml = [];
  lays.forEach(({ lay }, pi) => {
    const shift = lay.L - mL; // allinea i rientri al margine del documento
    ctx.dx = -shift;
    ctx.shiftAbs = shift;
    const avail = pw - mL - mR;
    // una pagina sorgente = una pagina Word: ogni pagina parte con un paragrafo di 1 pt che porta il salto pagina
    // e tiene ancorate (alla pagina, posizione originale) immagini e caselle di testo
    let y0 = mT;
    if (pi > 0 || lay.floats.length || !lay.paras.length) {
      const fl = lay.floats
        .map(im => (im.box ? boxXml(im, ctx) : im.side ? sideBoxXml(im, ctx) : picXml(im, { x: im.x0 + (ctx.dx || 0), y: im.top }, ctx)))
        .join('');
      xml.push(
        `<w:p><w:pPr>${pi > 0 ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr>${fl}</w:p>`,
      );
      y0 += 1;
    }
    lay.paras.forEach(p => {
      if (p.kind === 'text' || p.kind === 'img') {
        p.ind = Math.max(0, (p.ind || 0) + (p.align === 'left' || p.align === 'both' ? shift : 0));
        if (p.ind < 2) p.ind = 0;
      }
      if (p.kind === 'text') {
        // interlinea esatta: il passo misurato (paragrafi di più righe) o quello della pagina; la riga di base cade a 0,8 dell'interlinea
        const sz = p.size || body;
        p.lineH0 =
          p.rows.length > 1 && p.pitch
            ? clamp(p.pitch, sz * 1.0, sz * 3)
            : Math.abs(sz / (lay.body || sz) - 1) <= 0.15
              ? clamp(lay.pitch || sz * 1.15, sz * 1.0, sz * 1.6)
              : sz * 1.17;
        // righe più larghe nel carattere del Word che nell'originale: caratteri leggermente stretti, così gli a capo restano quelli
        let worst = 1;
        p.rows.forEach((r, k) => {
          const ws = r.words.filter(w => w.t);
          if (ws.length < 2 || r.words.some(w => w.tab || w.img)) return;
          const nat = ws.reduce((t, w) => t + textW_(w), 0) + (ws.length - 1) * textW(' ', ctx.forceFont || ws[0].font || docFont, ws[0].size || sz);
          const room = k < p.rows.length - 1 ? r.x1 - r.x0 : Math.max(r.x1 - r.x0, avail - p.ind - (k === 0 ? p.first || 0 : 0));
          if (nat > 0) worst = Math.min(worst, room / nat);
        });
        if (worst < 0.995) {
          const n = Math.max(1, median(p.rows.map(r => r.words.reduce((t, w) => t + (w.t ? w.t.length + 1 : 0), 0))));
          const lack = (1 - worst) * median(p.rows.map(r => r.x1 - r.x0)); // pt da recuperare sulla riga
          if (worst >= 0.97) p.condense = Math.min(20, Math.ceil((lack / n) * 20 + 0.5));
          else p.scale = Math.max(75, Math.floor(worst * 99));
        }
      } else if (p.kind === 'table') {
        // altezza prevista: righe della griglia, o il testo delle celle se è più alto
        // (le righe di ogni paragrafo della cella si rimettono a capo nella larghezza della cella, col carattere del Word)
        const t = p.t;
        p.tHof = k => {
          const rh = t.ys.slice(1).map((v, i) => v - t.ys[i]);
          for (const c of t.cells)
            if (c.r1 - c.r0 === 1) {
              const inner = Math.max(10, c.x1 - c.x0 - 5.7);
              const need = (c.paras || []).reduce((h, cp) => {
                const sz = cp.size * k,
                  nat = cp.rows.reduce(
                    (a, r) =>
                      a +
                      r.words.reduce(
                        (b, w) =>
                          b +
                          (w.img
                            ? w.img.x1 - w.img.x0 + 3
                            : textW(w.t || '', ctx.forceFont || w.font || docFont, (w.size || cp.size) * k, w.b, w.i) + sz * 0.28),
                        0,
                      ),
                    0,
                  );
                const imgH = Math.max(0, ...cp.rows.flatMap(r => r.words.filter(w => w.img).map(w => w.img.bottom - w.img.top + 2)));
                return h + Math.max(1, Math.ceil(nat / inner)) * sz * 1.15 + Math.max(0, imgH - sz * 1.15);
              }, 0);
              rh[c.r0] = Math.max(rh[c.r0], need + 1);
            }
          return rh.reduce((a, b) => a + b, 0);
        };
        p.tScale = 1;
        p.tH = p.tHof(1);
      }
    });
    // posizioni verticali: ogni paragrafo riparte dalla sua posizione originale (lo spazio prima recupera gli scarti);
    // se la pagina non ci starebbe, si stringono un poco posizioni e interlinee (una pagina sorgente = una pagina Word)
    const limit = ph - mB - 2;
    const plan = f => {
      let y = y0;
      const at = v => mT + (v - mT) * f;
      for (const p of lay.paras) {
        if (p.kind === 'text') {
          const sz = p.size || body;
          p.lineH = Math.max(sz * 0.98, p.lineH0 * Math.max(f, 0.85));
          p.before = Math.max(0, at(p.rows[0].base) - 0.8 * p.lineH - y);
          y += p.before + p.rows.length * p.lineH;
        } else if (p.kind === 'table') {
          p.before = Math.max(0, at(p.t.y0) - y);
          y += p.before + p.tH + 6;
        } else if (p.kind === 'img') {
          const im = p.images[0];
          p.before = Math.max(0, at(im.top) - y);
          y += p.before + (im.bottom - im.top);
        }
      }
      return y;
    };
    let f = 1;
    while (plan(f) > limit && f > 0.7) f -= 0.02;
    // ancora troppo lunga: il testo delle tabelle si rimpicciolisce un poco (fino all'80%)
    const tabs = lay.paras.filter(p => p.kind === 'table');
    while (tabs.length && plan(f) > limit && tabs[0].tScale > 0.8)
      for (const p of tabs) {
        p.tScale = +(p.tScale - 0.05).toFixed(2);
        p.tH = p.tHof(p.tScale);
      }
    for (const p of lay.paras) {
      if (p.kind === 'table' && p.before > 1)
        xml.push(`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${tw(p.before)}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`);
      xml.push(paraXml(p, ctx));
    }
  });
  const hdrRef =
    (running.top ? '<w:headerReference w:type="default" r:id="rIdH1"/>' : '') + (running.bottom ? '<w:footerReference w:type="default" r:id="rIdF1"/>' : '');
  const sect =
    `<w:sectPr>${hdrRef}<w:pgSz w:w="${tw(pw)}" w:h="${tw(ph)}"${pw > ph ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(mT)}" w:right="${tw(mR)}" w:bottom="${tw(mB)}" w:left="${tw(mL)}" ` +
    `w:header="454" w:footer="454" w:gutter="0"/></w:sectPr>`;
  const NS =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ' +
    'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
    'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml" ' +
    'xmlns:o="urn:schemas-microsoft-com:office:office" mc:Ignorable="wps"';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const doc = `${head}<w:document ${NS}><w:body>${xml.join('')}${sect}</w:body></w:document>`;
  const fontXml = esc(docFont),
    sz = Math.round(body * 2);
  const styles =
    `${head}<w:styles ` +
    `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${fontXml}" w:hAnsi="${fontXml}" w:eastAsia="${fontXml}" w:cs="${fontXml}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang ` +
    `w:val="it-IT" w:eastAsia="it-IT" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${clamp(Math.round((240 * ((ref.pitch || body * 1.15) / (ref.body || body))) / lineFactor), 240, 600)}" ` +
    `w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" ` +
    `w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" ` +
    `w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority ` +
    `w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr></w:style><w:style w:type="paragraph" ` +
    `w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority ` +
    `w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr></w:style><w:style w:type="paragraph" ` +
    `w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority ` +
    `w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="2"/></w:pPr></w:style><w:style w:type="character" ` +
    `w:default="1" w:styleId="Carpredefinitoparagrafo"><w:name w:val="Default Paragraph Font"/><w:uiPriority ` +
    `w:val="1"/><w:semiHidden/></w:style><w:style w:type="table" w:default="1" w:styleId="Tabellanormale"><w:name ` +
    `w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left ` +
    `w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" ` +
    `w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const settings =
    `${head}<w:settings ` +
    `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="708"/><w:hyphenationZone ` +
    `w:val="283"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" ` +
    `w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const rels =
    `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship ` +
    `Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" ` +
    `Target="styles.xml"/><Relationship Id="rId2" ` +
    `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${ctx.media.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}</Relationships>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const core =
    `${head}<cp:coreProperties ` +
    `xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
    `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>file360</dc:creator><dcterms:created ` +
    `xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  const app = `${head}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>file360</Application></Properties>`;
  const types =
    `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default ` +
    `Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ` +
    `ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ` +
    `ContentType="image/jpeg"/><Override PartName="/word/document.xml" ` +
    `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override ` +
    `PartName="/word/styles.xml" ` +
    `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override ` +
    `PartName="/word/settings.xml" ` +
    `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override ` +
    `PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override ` +
    `PartName="/docProps/app.xml" ` +
    `ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const rootRels =
    `${head}<Relationships ` +
    `xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" ` +
    `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ` +
    `Target="word/document.xml"/><Relationship Id="rId2" ` +
    `Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" ` +
    `Target="docProps/core.xml"/><Relationship Id="rId3" ` +
    `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" ` +
    `Target="docProps/app.xml"/></Relationships>`;
  const zip = new JSZip();

  zip.file('_rels/.rels', rootRels);
  zip.file('word/document.xml', doc);
  zip.file('word/styles.xml', styles);
  zip.file('word/settings.xml', settings);
  // intestazione, piè di pagina e collegamenti
  const hf = (r, tag) => {
    const rp = `<w:rPr><w:sz w:val="${hs(r.size)}"/><w:szCs w:val="${hs(r.size)}"/>${r.words.length && r.words.every(w => w.b) ? '<w:b/>' : ''}</w:rPr>`;
    let runs = '',
      prev = null,
      tabbed = false;
    r.words.forEach((w, k) => {
      if (k) {
        if (w.x0 - prev.x1 > r.size * 2.6) {
          runs += `<w:r>${rp}<w:tab/></w:r>`;
          tabbed = true;
        } else runs += `<w:r>${rp}<w:t xml:space="preserve"> </w:t></w:r>`;
      }
      runs += w.field
        ? `<w:fldSimple w:instr=" ${w.field} "><w:r>${rp}<w:t>${esc(w.t)}</w:t></w:r></w:fldSimple>`
        : `<w:r>${rp}<w:t xml:space="preserve">${esc(w.t)}</w:t></w:r>`;
      prev = w;
    });
    const mid = (r.x0 + r.x1) / 2,
      jc = tabbed ? '' : Math.abs(mid - r.w / 2) < r.w * 0.06 ? '<w:jc w:val="center"/>' : r.x0 > r.w * 0.55 ? '<w:jc w:val="right"/>' : '';
    return `${head}<w:${tag} ${NS}><w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="${tw(pw - mL - mR)}"/></w:tabs>${jc}</w:pPr>${runs}</w:p></w:${tag}>`;
  };
  let relsX = rels,
    typesX = types;
  const addRel = x => {
    relsX = relsX.replace('</Relationships>', x + '</Relationships>');
  };
  if (numbering) {
    zip.file('word/numbering.xml', numbering);
    addRel('<Relationship Id="rIdN1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>');
    typesX = typesX.replace(
      '</Types>',
      '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>',
    );
  }
  if (running.top) {
    zip.file('word/header1.xml', hf(running.top, 'hdr'));
    addRel('<Relationship Id="rIdH1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>');
    typesX = typesX.replace(
      '</Types>',
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>',
    );
  }
  if (running.bottom) {
    zip.file('word/footer1.xml', hf(running.bottom, 'ftr'));
    addRel('<Relationship Id="rIdF1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>');
    typesX = typesX.replace(
      '</Types>',
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>',
    );
  }
  ctx.links.forEach((u, k) =>
    addRel(
      `<Relationship Id="rIdL${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(u)}" TargetMode="External"/>`,
    ),
  );
  zip.file('[Content_Types].xml', typesX);
  zip.file('word/_rels/document.xml.rels', relsX);
  zip.file('docProps/core.xml', core);
  zip.file('docProps/app.xml', app);
  for (const m of ctx.media) zip.file('word/media/' + m.name, m.bytes);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  bytes.stats = {
    lists: ctx.lists || 0,
    font: docFont,
    tables: pages.reduce((n, p) => n + (p.tables || []).length, 0),
    images: ctx.media.length,
    boxes: ctx.boxN || 0,
    kinds: ctx.kinds,
  };
  return bytes;
}

/* elenchi: i paragrafi che iniziano con un segno (•, –, ✓…) o con un numero/lettera (1. 2) a) A.) diventano elenchi di Word.
     Livello dal rientro del segno; un elenco numerato continua solo se il numero è proprio il successivo (altrimenti ne parte
     uno nuovo da quel numero), così i numeri mostrati da Word sono sempre quelli dell'originale. → numbering.xml o null */
function listsOf(paras, font) {
  if (window.__noLists) return null; // (solo per il banco: confronto senza elenchi)
  const abs = new Map(),
    nums = [],
    seq = new Map();
  let stack = [];
  const absOf = (fmt, txt) => {
    const k = fmt + '|' + txt;
    if (abs.has(k)) return abs.get(k);
    const id = abs.size;
    abs.set(k, id);
    return id;
  };
  for (const p of paras) {
    if (p.kind !== 'text') continue;
    const m = p.marker,
      r0 = p.rows[0];
    if (!m || r0.words[0] !== m) {
      if (stack.length && r0.x0 <= stack[0] + 2) stack = [];
      continue;
    }
    const t = (m.t || '').trim();
    let fmt,
      n = 1,
      suf = '',
      ch = '';
    let mm;
    if ((mm = t.match(/^(\d{1,2})([.)])$/))) {
      fmt = 'decimal';
      n = +mm[1];
      suf = mm[2];
    } else if ((mm = t.match(/^([a-z])([.)])$/))) {
      fmt = 'lowerLetter';
      n = mm[1].charCodeAt(0) - 96;
      suf = mm[2];
    } else if ((mm = t.match(/^([A-Z])([.)])$/))) {
      fmt = 'upperLetter';
      n = mm[1].charCodeAt(0) - 64;
      suf = mm[2];
    } else if (t.length === 1) {
      fmt = 'bullet';
      ch = t === '·' ? '•' : t === '*' ? '•' : t;
    } else continue;
    if (fmt !== 'bullet' && n < 1) continue;
    // livello: posizione del segno rispetto ai segni degli elenchi aperti
    const x = m.x0;
    let lvl = stack.findIndex(v => Math.abs(v - x) <= 4);
    if (lvl < 0) {
      if (stack.length && x > stack[stack.length - 1]) {
        stack.push(x);
        lvl = stack.length - 1;
      } else {
        stack = [x];
        lvl = 0;
      }
    } else stack = stack.slice(0, lvl + 1);
    lvl = Math.min(lvl, 8);
    const a = absOf(fmt, fmt === 'bullet' ? ch : suf);
    const key = `${lvl}|${a}`,
      cur = seq.get(key);
    let numId;
    if (fmt === 'bullet') {
      if (cur) numId = cur.numId;
      else {
        nums.push({ a, start: 0 });
        numId = nums.length;
        seq.set(key, { numId });
      }
    } else if (cur && cur.next === n) {
      numId = cur.numId;
      cur.next++;
    } else {
      nums.push({ a, start: n, lvl });
      numId = nums.length;
      seq.set(key, { numId, next: n + 1 });
    }
    p.list = { lvl, numId };
  }
  if (!nums.length) return null;
  const fx = esc(font);
  const absXml = [...abs]
    .map(([k, id]) => {
      const [fmt, txt] = k.split('|');
      const lv = Array.from(
        { length: 9 },
        (_, l) =>
          `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${esc(fmt === 'bullet' ? txt : `%${l + 1}${txt}`)}"/><w:lvlJc ` +
          `w:val="left"/><w:pPr><w:ind w:left="${360 * (l + 1)}" w:hanging="360"/></w:pPr>${fmt === 'bullet' ? `<w:rPr><w:rFonts w:ascii="${fx}" w:hAnsi="${fx}" w:cs="${fx}" w:hint="default"/></w:rPr>` : ''}</w:lvl>`,
      ).join('');
      return `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="multilevel"/>${lv}</w:abstractNum>`;
    })
    .join('');
  const numXml = nums
    .map(
      (o, i) =>
        `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${o.a}"/>${o.start ? `<w:lvlOverride w:ilvl="${o.lvl}"><w:startOverride w:val="${o.start}"/></w:lvlOverride>` : ''}</w:num>`,
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    absXml +
    numXml +
    '</w:numbering>'
  );
}

/* tabella (pt) → paragrafi delle celle */
function tablePara(t) {
  // nelle tabelle il testo ha (quasi) sempre un solo corpo: le misure sballate (righe rilette a cavallo delle celle) tornano a quello tipico
  const tsz = median(t.cells.flatMap(c => (c.rows || []).flatMap(r => r.words.filter(w => w.t && w.size).map(w => w.size))));
  if (tsz) for (const c of t.cells) for (const r of c.rows || []) for (const w of r.words) if (w.t && w.size && Math.abs(w.size / tsz - 1) > 0.12) w.size = tsz;
  for (const c of t.cells) {
    // segni a mano: piccola immagine in linea nella riga della cella che le sta accanto (o in una riga propria), al suo posto in orizzontale
    for (const im of c.marks || []) {
      if (!im.bytes) continue;
      const my = (im.top + im.bottom) / 2,
        rs = (c.rows ||= []);
      const r = rs.find(r => {
        const sz = median(r.words.map(w => w.size || 10)) || 10;
        return my > r.base - sz * 1.2 && my < r.base + sz * 0.6;
      });
      // non più alto di 1,3 righe di testo: la riga della tabella non cresce (la proporzione resta)
      const sz = r ? median(r.words.map(w => w.size || 10)) || 10 : 10;
      const w = { img: im, t: '', x0: im.x0, x1: im.x1, size: sz };
      if (r) {
        r.words.push(w);
        r.words.sort((a, b) => a.x0 - b.x0);
      } else {
        rs.push({ base: im.bottom, words: [w] });
        rs.sort((a, b) => a.base - b.base);
      }
    }
    c.marks = [];
    const rows = (c.rows || []).filter(r => r.words.length);
    c.paras = [];
    let cur = null,
      prev = null;
    for (const r of rows) {
      const size = median(r.words.map(w => w.size || 10)) || 10;
      if (cur && prev && r.base - prev.base < size * 1.8) cur.rows.push(r);
      else {
        cur = { rows: [r], size };
        c.paras.push(cur);
      }
      prev = r;
    }
    const cw = c.x1 - c.x0;
    for (const p of c.paras) {
      const x0 = Math.min(...p.rows.map(r => r.words[0].x0)),
        x1 = Math.max(...p.rows.map(r => r.words[r.words.length - 1].x1));
      const left = x0 - c.x0,
        right = c.x1 - x1;
      p.align = Math.abs(left - right) < cw * 0.08 && left > cw * 0.1 ? 'center' : right < cw * 0.08 && left > cw * 0.3 ? 'right' : 'left';
    }
    if (rows.length) {
      const top = Math.min(...rows.map(r => r.base)) - (c.paras[0]?.size || 10),
        bot = Math.max(...rows.map(r => r.base));
      const mid = (top + bot) / 2,
        cmid = (c.y0 + c.y1) / 2;
      c.valign = Math.abs(mid - cmid) < (c.y1 - c.y0) * 0.15 && c.y1 - c.y0 > (bot - top) * 1.6 ? 'center' : null;
    }
  }
  return t;
}

/* ---------- regioni speciali della pagina (contratto con l'analisi della pagina: data.regions) ----------
     { type: 'rotated'|'hand'|'signature'|'stamp'|'figure', bbox: {x0,y0,x1,y1} px, angle?: 90|270, lines?: [string], conf? }
     Ripiego (se l'analisi non le dà): righe verticali di Tesseract raggruppate in riquadri, con la cornice accanto */
function vertRegions(data, s, inTable) {
  const vl = (data.lines || []).filter(l => isVertLine(l) && !inTable(l.bbox) && (l.words || []).some(w => (w.text || '').trim()));
  const groups = [];
  for (const l of [...vl].sort((a, b) => a.bbox.x0 - b.bbox.x0)) {
    const b = l.bbox,
      up = l.baseline ? l.baseline.y1 < l.baseline.y0 : true,
      th = b.x1 - b.x0;
    const g = groups.find(o => o.up === up && b.x0 - o.x1 < Math.max(th, o.th) * 2.2 && Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0) > 0);
    if (g) {
      g.x0 = Math.min(g.x0, b.x0);
      g.x1 = Math.max(g.x1, b.x1);
      g.y0 = Math.min(g.y0, b.y0);
      g.y1 = Math.max(g.y1, b.y1);
      g.lines.push(l);
      g.th = Math.max(g.th, th);
    } else groups.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, th, up, lines: [l] });
  }
  return groups.map(o => {
    // cornice: filetti di Tesseract che toccano il riquadro (non le righe dello scanner lunghe quanto la pagina)
    const bb = { x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1 };
    for (const bk of data.blocks || []) {
      const q = bk.bbox;
      if (!q || (bk.blocktype !== 'VERT_LINE' && bk.blocktype !== 'HORZ_LINE')) continue;
      if (
        q.x0 < o.x1 + 12 * s &&
        q.x1 > o.x0 - 12 * s &&
        q.y0 < o.y1 + 12 * s &&
        q.y1 > o.y0 - 12 * s &&
        q.y1 - q.y0 < (o.y1 - o.y0) * 1.6 &&
        q.x1 - q.x0 < Math.max(60 * s, (o.x1 - o.x0) * 3)
      ) {
        bb.x0 = Math.min(bb.x0, q.x0);
        bb.x1 = Math.max(bb.x1, q.x1);
        bb.y0 = Math.min(bb.y0, q.y0);
        bb.y1 = Math.max(bb.y1, q.y1);
      }
    }
    const ls = [...o.lines].sort((a, b) => (o.up ? a.bbox.x0 - b.bbox.x0 : b.bbox.x0 - a.bbox.x0));
    const ws = ls.flatMap(l => l.words.filter(w => (w.text || '').trim()));
    const conf =
      ws.reduce((t, w) => t + (w.confidence ?? 0) * w.text.length, 0) /
      Math.max(
        1,
        ws.reduce((t, w) => t + w.text.length, 0),
      );
    return {
      type: 'rotated',
      bbox: bb,
      angle: o.up ? 270 : 90,
      lines: ls.map(l =>
        l.words
          .map(w => (w.text || '').trim())
          .filter(Boolean)
          .join(' '),
      ),
      conf,
      auto: true,
    };
  });
}

export function regionsOf(data, s, inTable) {
  const given = Array.isArray(data.regions) ? data.regions.filter(r => r && r.bbox && r.type) : [];
  const rot = given.filter(r => r.type === 'rotated');
  // righe verticali che l'analisi non ha già messo in un riquadro: mai nel corpo orizzontale
  const own = vertRegions(data, s, inTable).filter(
    v => !rot.some(r => Math.min(r.bbox.x1, v.bbox.x1) > Math.max(r.bbox.x0, v.bbox.x0) && Math.min(r.bbox.y1, v.bbox.y1) > Math.max(r.bbox.y0, v.bbox.y0)),
  );
  return [...given, ...own];
}

/* riquadro col testo verticale misurato sul disegno: righe (tratti d'inchiostro paralleli), spessore, inizio e lunghezza di ciascuna, cornice */
export function vertInk(r, g, W, H, s) {
  const b = r.bbox,
    x0 = clamp(Math.floor(b.x0), 0, W - 1),
    x1 = clamp(Math.ceil(b.x1), x0 + 1, W),
    y0 = clamp(Math.floor(b.y0), 0, H - 1),
    y1 = clamp(Math.ceil(b.y1), y0 + 1, H);
  const w = x1 - x0,
    hh = y1 - y0,
    dark = (x, y) => g[y * W + x] < 140;
  const col = new Int32Array(w),
    row = new Int32Array(hh);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++)
      if (dark(x, y)) {
        col[x - x0]++;
        row[y - y0]++;
      }
  // filetti (colonne o righe quasi tutte scure), allargati di 2 px
  const ruleC = new Uint8Array(w),
    ruleR = new Uint8Array(hh);
  for (let i = 0; i < w; i++) if (col[i] > hh * 0.6) for (let k = Math.max(0, i - 2); k <= Math.min(w - 1, i + 2); k++) ruleC[k] = 1;
  for (let j = 0; j < hh; j++) if (row[j] > w * 0.6) for (let k = Math.max(0, j - 2); k <= Math.min(hh - 1, j + 2); k++) ruleR[k] = 1;
  const prof = new Int32Array(w);
  for (let y = 0; y < hh; y++) {
    if (ruleR[y]) continue;
    for (let i = 0; i < w; i++) if (!ruleC[i] && dark(x0 + i, y0 + y)) prof[i]++;
  }
  const runs = [];
  let cur = null;
  const gapMax = Math.max(2, Math.round(0.8 * s));
  for (let i = 0; i < w; i++)
    if (prof[i] > Math.max(1, hh * 0.002)) {
      if (cur && i - cur.b <= gapMax) {
        cur.b = i;
        cur.ink += prof[i];
      } else {
        cur = { a: i, b: i, ink: prof[i] };
        runs.push(cur);
      }
    }
  let ls = runs.filter(u => u.b - u.a >= 2 && u.ink >= 25);
  const n = r.lines?.length || ls.length;
  while (ls.length > n) {
    // tratti in più (accenti, apici, sporco): si uniscono i più vicini
    let k = 1,
      best = 1e9;
    for (let i = 1; i < ls.length; i++) {
      const d = ls[i].a - ls[i - 1].b;
      if (d < best) {
        best = d;
        k = i;
      }
    }
    ls[k - 1] = { a: ls[k - 1].a, b: ls[k].b, ink: ls[k - 1].ink + ls[k].ink };
    ls.splice(k, 1);
  }
  if (!ls.length) return null;
  for (const u of ls) {
    let ya = hh,
      yb = -1;
    for (let y = 0; y < hh; y++) {
      if (ruleR[y]) continue;
      for (let i = u.a; i <= u.b; i++)
        if (!ruleC[i] && dark(x0 + i, y0 + y)) {
          if (y < ya) ya = y;
          yb = y;
          break;
        }
    }
    Object.assign(u, { a: (x0 + u.a) / s, b: (x0 + u.b + 1) / s, ya: (y0 + ya) / s, yb: (y0 + yb + 1) / s });
  }
  const e = Math.max(3, Math.round(3 * s)),
    near = (arr, from, to) => {
      for (let i = Math.max(0, from); i < Math.min(arr.length, to); i++) if (arr[i]) return true;
      return false;
    };
  const frame = [near(ruleC, 0, e), near(ruleC, w - e, w), near(ruleR, 0, e), near(ruleR, hh - e, hh)].filter(Boolean).length >= 3;
  return { lines: ls, frame, x0: x0 / s, y0: y0 / s, x1: x1 / s, y1: y1 / s };
}

/* casella di testo verticale (pt) dalle misure del disegno: le righe nell'ordine di lettura */
export function vertBoxOf(r, ink) {
  const vert = r.angle === 90 ? 'vert' : 'vert270';
  const texts = (r.lines || []).map(t => String(t).trim()).filter(Boolean);
  if (!texts.length) return null;
  const ord = vert === 'vert270' ? [...ink.lines].sort((a, b) => a.a - b.a) : [...ink.lines].sort((a, b) => b.a - a.a);
  const one = ord.length === texts.length;
  const lines = texts.map((t, k) => {
    const u = one ? ord[k] : null;
    return u ? { t, inkA: u.a, inkB: u.b, start: vert === 'vert270' ? u.yb : u.ya, len: u.yb - u.ya } : { t };
  });
  if (!one) {
    // righe non separabili sul disegno: passo uniforme nella larghezza del riquadro
    const lo = Math.min(...ink.lines.map(u => u.a)),
      hi = Math.max(...ink.lines.map(u => u.b)),
      p = (hi - lo) / texts.length;
    lines.forEach((l, k) => {
      const a = vert === 'vert270' ? lo + k * p : hi - (k + 1) * p;
      Object.assign(l, { inkA: a + p * 0.1, inkB: a + p * 0.9, start: vert === 'vert270' ? ink.y1 : ink.y0 });
    });
  }
  const thick = median(ord.map(u => u.b - u.a));
  return { vert, lines, thick, frame: ink.frame, x0: ink.x0, y0: ink.y0, x1: ink.x1, y1: ink.y1 };
}
