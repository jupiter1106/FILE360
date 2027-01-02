import { median } from '../docx-out.js';
/* DocxOut: tabelle senza una griglia disegnata: riconosciute dall'allineamento del testo o dai soli filetti orizzontali. */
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

/* etichetta su due righe con i numeri a metà altezza: le tre righe del PDF sono una riga sola della tabella */
function aMeta(ls) {
  const via = new Set();
  const out = ls.map(l => {
    if (NUMLIKE(l.words[0]?.t) === false) return l;
    const vicina = segno =>
      ls.find(
        a => a !== l && a.x1 < l.x0 && !via.has(a) && (a.base - l.base) * segno > 0 && (a.base - l.base) * segno < l.size * 1.1 && pezziRiga(a).length === 1,
      );
    const a = vicina(-1),
      b = vicina(1);
    if (!a || !b || Math.abs((a.base + b.base) / 2 - l.base) > l.size * 0.35) return l;
    via.add(a).add(b);
    const di = q => q.words.map(w => ({ ...w, _riga: q }));
    return { ...l, words: [...di(a), ...di(b), ...l.words], x0: Math.min(a.x0, b.x0), top: a.top, bottom: b.bottom, _da: [a, b, l] };
  });
  return out.filter(l => !via.has(l));
}

/* corsie = gli spazi fra le colonne della pagina (colonne.js): poche righe che per caso si guardano da una colonna all'altra non sono
   una tabella */
export function tabelleLibere(pg, corsie = []) {
  const ls = aMeta((pg.lines || []).filter(l => l.words.length)).sort((a, b) => a.top - b.top || a.x0 - b.x0);
  if (ls.length < 3) return [];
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
    // righe di prosa giustificata (carattere a passo fisso, spazi larghi): cominciano e finiscono tutte agli stessi margini
    const giuste = G.filter(l => Math.abs(l.x0 - X0) < 2 && Math.abs(l.x1 - X1) < 2 && l.words.length >= 5).length;
    if (giuste >= G.length * 0.8 && !numCol.some(x => x >= 0.6)) continue;
    if (C === 2 && !(numCol.some(x => x >= 0.6) && righe.length >= 3)) continue; // due colonne senza numeri: etichetta e valore, resta testo
    const xs = [Math.min(X0, ...cols.map(c => c.x0)) - 2];
    for (let j = 1; j < C; j++) xs.push((cols[j - 1].x1 + cols[j].x0) / 2);
    xs.push(Math.max(X1, ...cols.map(c => c.x1)) + 2);
    const ys = [righe[0].top - 1.5];
    for (let i = 1; i < righe.length; i++) ys.push((righe[i - 1].bottom + righe[i].top) / 2);
    ys.push(righe[righe.length - 1].bottom + 1.5);
    const su = ys[0],
      giu = ys[righe.length];
    if (corsie.some(c => c.x > xs[0] + 10 && c.x < xs[C] - 10 && c.y0 < su && c.y1 > giu && c.y1 - c.y0 > (giu - su) * 2.5)) continue;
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
    for (const r of righe) for (const l of r.lines) for (const q of l._da || [l]) usate.add(q);
  }
  if (!nuove.length) return nuove;
  pg.lines = pg.lines.filter(l => !usate.has(l));
  pg.tables = [...(pg.tables || []), ...nuove];
  return nuove;
}

/* filetti orizzontali della pagina (pt): tratti scuri lunghi e sottili, senza le lettere. I pezzi della stessa altezza si uniscono */
export function filetti(g, W, H, s) {
  const lungo = Math.round(12 * s),
    grosso = Math.max(3, Math.round(2.2 * s)),
    aperti = [],
    out = [];
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W;) {
      if (g[o + x] >= 170) {
        x++;
        continue;
      }
      let b = x;
      while (b < W && g[o + b] < 170) b++;
      if (b - x >= lungo) {
        const f = aperti.find(q => q.y1 >= y - 1 && Math.min(q.x1, b) - Math.max(q.x0, x) > 0.7 * Math.min(q.x1 - q.x0, b - x));
        if (f) {
          f.y1 = y;
          f.x0 = Math.min(f.x0, x);
          f.x1 = Math.max(f.x1, b);
        } else aperti.push({ x0: x, x1: b, y0: y, y1: y });
      }
      x = b;
    }
    for (let i = aperti.length - 1; i >= 0; i--) if (aperti[i].y1 < y - 1) out.push(...aperti.splice(i, 1));
  }
  out.push(...aperti);
  const su = (f, y, fascia) => ({ x0: f.x0 / s, x1: f.x1 / s, y: y / s, fascia });
  // una fascia scura larga (la riga del totale) non è un filetto, ma i suoi margini dividono le righe come farebbe un filetto
  return out.flatMap(f =>
    f.y1 - f.y0 < grosso ? [su(f, (f.y0 + f.y1 + 1) / 2, false)] : f.x1 - f.x0 > 150 * s ? [su(f, f.y0, true), su(f, f.y1 + 1, true)] : [],
  );
}

const copre = (F, y, x0, x1, tol) =>
  F.filter(f => Math.abs(f.y - y) <= tol).reduce((t, f) => t + Math.max(0, Math.min(f.x1, x1) - Math.max(f.x0, x0)), 0) / Math.max(1, x1 - x0);

/* la linea sotto una parola (o la barra di una frazione) è larga quanto la scritta che ha sopra */
const sottolinea = (f, pezzi) =>
  pezzi.some(p => f.y > p.y && f.y - p.y < (p.l.bottom - p.l.top) * 0.9 && Math.abs(f.x0 - p.x0) < 3 && Math.abs(f.x1 - p.x1) < 3);

/* tabelle con i soli filetti orizzontali: ogni fascia fra due filetti larghi è una riga, anche con più righe di testo per cella;
   un filetto parziale divide l'intestazione («Variazioni» sopra «nov-26 | ott-26») e un titolo sopra più colonne le unisce */
export function tabelleRigate(pg, F, cambi) {
  const nuove = [],
    alti = [];
  for (const f of [...F].sort((a, b) => a.y - b.y)) {
    const l = alti.find(q => Math.abs(q.y - f.y) < 1.2);
    if (l) l.F.push(f);
    else alti.push({ y: f.y, F: [f] });
  }
  for (const l of alti) {
    l.x0 = Math.min(...l.F.map(f => f.x0));
    l.x1 = Math.max(...l.F.map(f => f.x1));
    l.pieno = l.F.reduce((t, f) => t + f.x1 - f.x0, 0) / (l.x1 - l.x0);
  }
  const larghi = alti.filter(l => l.x1 - l.x0 > 150 && l.pieno > 0.8),
    usati = new Set();
  for (const primo of larghi) {
    if (usati.has(primo)) continue;
    const Y = [primo];
    for (const l of larghi) {
      const u = Y[Y.length - 1];
      if (l.y > u.y && l.y - u.y < 90 && Math.abs(l.x0 - primo.x0) < 8 && Math.abs(l.x1 - primo.x1) < 8) Y.push(l);
    }
    // due tabelle una sotto l'altra con gli stessi margini: la fascia fra le due è più alta delle righe e ha solo un titolo
    const alte = Y.slice(1).map((l, i) => l.y - Y[i].y),
      stacco = alte.findIndex((h, i) => {
        const qui = pg.lines.filter(l => (l.top + l.bottom) / 2 > Y[i].y && (l.top + l.bottom) / 2 < Y[i + 1].y);
        return i > 0 && h > median(alte) * 1.9 && qui.length <= 1 && qui.every(l => pezziRiga(l).length <= 2 && l.x0 > primo.x0 + 25);
      });
    if (stacco > 0) Y.length = stacco + 1;
    if (Y.length < 3) continue;
    Y.forEach(l => usati.add(l));
    const X0 = primo.x0,
      X1 = primo.x1,
      y0 = Y[0].y,
      y1 = Y[Y.length - 1].y;
    if ((pg.tables || []).some(t => t.x0 < X1 && t.x1 > X0 && t.y0 < y1 && t.y1 > y0)) continue;
    const mie = pg.lines.filter(l => (l.top + l.bottom) / 2 > y0 && (l.top + l.bottom) / 2 < y1 && l.x1 > X0 && l.x0 < X1);
    if (mie.length < 2 || mie.some(l => l.x0 < X0 - 8 || l.x1 > X1 + 8)) continue;
    const pezzi = mie.flatMap(l => pezziRiga(l).map(p => ({ ...p, l, y: (l.top + l.bottom) / 2 })));
    const fascia = p => Y.findIndex((l, i) => i < Y.length - 1 && p.y > l.y && p.y < Y[i + 1].y);
    // colonne dalle fasce con più pezzi: i titoli larghi sopra più colonne non le uniscono
    const perFascia = Y.slice(1).map((_, i) => pezzi.filter(p => fascia(p) === i)),
      unisci = ps => {
        const h = [];
        for (const p of [...ps].sort((a, b) => a.x0 - b.x0)) {
          const u = h[h.length - 1];
          if (u && p.x0 < u.x1 + 2) u.x1 = Math.max(u.x1, p.x1);
          else h.push({ x0: p.x0, x1: p.x1 });
        }
        return h;
      },
      quante = perFascia.map(ps => unisci(ps).length),
      C = Math.max(...quante);
    if (C < (Y.length > 3 ? 2 : 3) || C > 30) continue;
    const corpo = perFascia.filter((_, i) => quante[i] >= C - 1 && i > 0),
      cols = unisci((corpo.length ? corpo : perFascia.filter((_, i) => quante[i] === C)).flat());
    if (cols.length < 2 || cols.length < C - 1) continue;
    const n = cols.length;
    if (quante.filter(q => q >= Math.min(2, n)).length < quante.length * 0.7) continue;
    const xs = [X0];
    // confine fra due colonne: dove cambia il fondo o comincia un filetto parziale; altrimenti a metà dello spazio che nessuna scritta attraversa
    const sotto = F.filter(f => f.y > y0 - 1 && f.y < y1 + 1 && !sottolinea(f, pezzi)),
      capi = [...sotto.flatMap(f => [f.x0, f.x1]), ...cambi(X0, X1, y0, y1)];
    for (let j = 1; j < n; j++) {
      const a = cols[j - 1].x1,
        b = cols[j].x0,
        qui = capi.filter(x => x > a - 1 && x < b + 1),
        vuoti = [];
      let da = a;
      for (const p of pezzi.filter(p => p.x1 > a && p.x0 < b && !(p.x0 < cols[j - 1].x0 + 1 && p.x1 > cols[j].x1 - 1)).sort((p, q) => p.x0 - q.x0)) {
        if (p.x0 > da) vuoti.push([da, p.x0]);
        da = Math.max(da, p.x1);
      }
      if (da < b) vuoti.push([da, b]);
      const v = vuoti.sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] || [a, b];
      xs.push(qui.length ? median(qui) : (v[0] + v[1]) / 2);
    }
    xs.push(X1);
    const colonneDi = p => {
      const v = [];
      for (let j = 0; j < n; j++) if (Math.min(xs[j + 1], p.x1) - Math.max(xs[j], p.x0) > Math.min(2, 0.5 * (p.x1 - p.x0))) v.push(j);
      if (v.length) return [v[0], v[v.length - 1]];
      const c = (p.x0 + p.x1) / 2,
        j = xs.findIndex((x, i) => i < n && c >= x && c < xs[i + 1]);
      return [Math.max(0, j), Math.max(0, j)];
    };
    const ys = [],
      cells = [];
    let buona = true;
    perFascia.forEach((ps, i) => {
      const a = Y[i].y,
        b = Y[i + 1].y,
        meta = alti.filter(l => l.y > a + 4 && l.y < b - 4 && !Y.includes(l) && l.F.some(f => sotto.includes(f))),
        tagli = [a, ...meta.filter(l => xs.slice(1).some((x, j) => copre(l.F, l.y, xs[j], x, 1.2) > 0.75)).map(l => l.y), b],
        R0 = ys.length;
      ys.push(...tagli.slice(0, -1));
      const presi = Array.from({ length: n }, () => 0); // prima riga ancora libera di ogni colonna
      for (let r = 0; r < tagli.length - 1; r++) {
        for (let j = 0; j < n;) {
          if (presi[j] > r) {
            j++;
            continue;
          }
          let r1 = r + 1;
          while (r1 < tagli.length - 1 && copre(sotto, tagli[r1], xs[j], xs[j + 1], 1.2) < 0.5) r1++;
          let c1 = j + 1;
          const qui = () => ps.filter(p => p.y > tagli[r] && p.y < tagli[r1] && colonneDi(p)[0] >= j && colonneDi(p)[0] < c1);
          for (let k = 0; k < 3; k++) c1 = Math.min(n, Math.max(c1, ...qui().map(p => colonneDi(p)[1] + 1)));
          // le colonne unite devono essere libere per tutta l'altezza
          while (c1 > j + 1 && presi.slice(j, c1).some(v => v > r)) c1--;
          const suoi = qui(),
            rows = [];
          for (const p of suoi.sort((x, y) => x.l.base - y.l.base || x.x0 - y.x0)) {
            const u = rows.find(q => Math.abs(q.base - p.l.base) < 0.5);
            if (u) u.words.push(...p.words);
            else rows.push({ base: p.l.base, words: [...p.words] });
          }
          for (const p of suoi) {
            if (p.messo) buona = false;
            p.messo = true;
          }
          cells.push({
            r0: R0 + r,
            r1: R0 + r1,
            c0: j,
            c1,
            x0: xs[j],
            x1: xs[c1],
            y0: tagli[r],
            y1: tagli[r1],
            rows,
            fill: null,
            bt: false,
            bb: false,
            bl: false,
            br: false,
          });
          for (let k = j; k < c1; k++) presi[k] = r1;
          j = c1;
        }
      }
    });
    ys.push(y1);
    if (!buona || pezzi.some(p => !p.messo)) continue;
    if (median(cells.filter(c => c.rows.length).map(c => c.rows.reduce((t, r) => t + r.words.length, 0))) > 6) continue;
    nuove.push({ xs, ys, R: ys.length - 1, C: n, cells, x0: X0, x1: X1, y0, y1, border: 4, senza: true, rigata: true });
    pg.lines = pg.lines.filter(l => !mie.includes(l));
  }
  if (nuove.length) pg.tables = [...(pg.tables || []), ...nuove];
  return nuove;
}

/* le ascisse dove cambia il colore del fondo in una zona (colonne ombreggiate), in almeno un quarto dell'altezza */
export function cambiFondo(rgba, W, H, s) {
  return (x0, x1, y0, y1) => {
    const a = Math.max(8, Math.round(x0 * s)),
      b = Math.min(W - 8, Math.round(x1 * s)),
      n = new Uint16Array(Math.max(1, b - a + 1));
    let righe = 0;
    for (let y = Math.max(0, Math.round(y0 * s)); y < Math.min(H, y1 * s); y += 3, righe++)
      for (let x = a; x < b; x++) {
        // un gradino netto fra due tinte piatte: le lettere hanno i bordi sfumati e lo stesso fondo dai due lati
        const o = (y * W + x) * 4;
        let d = 0,
          mosso = 0;
        for (let k = 0; k < 3; k++) {
          d = Math.max(d, Math.abs(rgba[o + 8 + k] - rgba[o - 8 + k]));
          mosso = Math.max(mosso, Math.abs(rgba[o - 8 + k] - rgba[o - 24 + k]), Math.abs(rgba[o + 8 + k] - rgba[o + 24 + k]));
        }
        if (d > 12 && mosso < 4) n[x - a]++;
      }
    const out = [];
    for (let i = 0; i < n.length; i++)
      if (n[i] > righe * 0.25) {
        let k = i;
        while (n[k + 1] > righe * 0.25) k++;
        out.push((a + (i + k + 1) / 2) / s);
        i = k;
      }
    return out;
  };
}

/* il colore più presente in un rettangolo (pixel), se ne copre quasi metà: il fondo di una cella, anche scuro */
export function tintaPiena(rgba, W, H, x0, y0, x1, y1) {
  const n = new Map();
  let tot = 0;
  for (let y = Math.max(0, Math.ceil(y0)); y < Math.min(H, y1); y += 2)
    for (let x = Math.max(0, Math.ceil(x0)); x < Math.min(W, x1); x += 3) {
      const o = (y * W + x) * 4,
        k = ((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3),
        v = n.get(k) || { n: 0, o };
      v.n++;
      n.set(k, v);
      tot++;
    }
  const top = [...n.values()].sort((a, b) => b.n - a.n)[0];
  return top && top.n >= tot * 0.45 ? [rgba[top.o], rgba[top.o + 1], rgba[top.o + 2]] : null;
}

/* bordi e fondi delle celle come nel disegno: il filetto più vicino al confine, il colore più comune dentro la cella */
export function vestiCelle(tavole, tutti, g, rgba, W, H, s) {
  // linea verticale su un lato della cella: una colonna di pixel scura per quasi tutta l'altezza
  const lato = (x, c) => {
    const a = Math.round((c.y0 + 2) * s),
      b = Math.min(H, Math.round((c.y1 - 2) * s));
    for (let u = Math.max(0, Math.round((x - 2) * s)); u < Math.min(W, (x + 2) * s); u++) {
      let n = 0;
      for (let y = a; y < b; y++) if (g[y * W + u] < 170) n++;
      if (b - a > 6 && n > (b - a) * 0.85) return true;
    }
    return false;
  };
  const F = tutti.filter(f => !f.fascia);
  // il filetto della riga non è una sottolineatura delle parole che gli stanno sopra
  const daRiga = (w, base, largo) => F.some(f => f.y > base - 1 && f.y < base + w.size * 0.5 && f.x0 < w.x0 + 1 && f.x1 > w.x1 - 1 && f.x1 - f.x0 > largo - 4);
  for (const t of tavole)
    for (const c of t.cells) {
      for (const r of c.rows) for (const w of r.words) if (w.u && daRiga(w, r.base, c.x1 - c.x0)) w.u = false;
      const tol = t.rigata ? 1.2 : Math.max(2, (c.y1 - c.y0) * 0.3);
      c.bl = lato(c.x0, c);
      c.br = lato(c.x1, c);
      c.bt = copre(F, c.y0, c.x0, c.x1, tol) > 0.6;
      c.bb = copre(F, c.y1, c.x0, c.x1, tol) > 0.6;
      const col = tintaPiena(rgba, W, H, (c.x0 + 1.5) * s, (c.y0 + 1.5) * s, (c.x1 - 1.5) * s, (c.y1 - 1.5) * s);
      if (!col) continue;
      // su un fondo scuro i lati non si distinguono dal fondo
      if (Math.max(...col) < 190) c.bl = c.br = false;
      if (Math.min(...col) < 246)
        c.fill = col
          .map(v => v.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase();
    }
}
