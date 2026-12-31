/* PDF in Excel: tabelle disegnate con poche linee. Nei bilanci dei comuni e nei fogli delle banche la griglia ha le linee tra le
   colonne ma non tra le righe: una sola cella disegnata contiene trenta voci e trenta importi. Qui la riga della griglia si divide
   in una riga per voce, guidata dagli importi incolonnati; un riquadro con dentro un elenco non è una cella e torna testo. */
const mediana = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
const unite = ws => ws.reduce((s, w, i) => s + (i && !ws[i - 1].glue ? ' ' : '') + w.t, '');

/* righe di testo di una cella, dall'alto, nelle due forme usate dalle letture (PDF: rows con la base; OCR: lines con le parole) */
function righeDi(c) {
  const L = (c.lines || c.rows || []).filter(l => l.words?.length);
  return L.map(src => ({
    src,
    t: unite(src.words).trim(),
    size: src.size || mediana(src.words.map(w => w.size || 10)) || 10,
    base: src.base ?? mediana(src.words.map(w => w.y1)),
  })).sort((a, b) => a.base - b.base);
}

/* importo spezzato dalla cella stretta («33.341.318,5» e sotto «5»): torna un numero solo */
function cifreACapo(ls, numero) {
  const out = [];
  for (const l of ls) {
    const p = out[out.length - 1];
    if (p && /^\d{1,2}\)?$/.test(l.t) && /,\d?$/.test(p.t) && numero(p.t.replace(/,$/, '')) && l.base - p.base < p.size * 1.7) {
      const u = p.src.words[p.src.words.length - 1];
      const words = [...p.src.words.slice(0, -1), { ...u, t: u.t + l.t }];
      p.src = { ...p.src, words, ...(p.src.text != null ? { text: unite(words) } : {}) };
      p.t += l.t;
    } else out.push({ ...l });
  }
  return out;
}

const NUOVA = /^\(?(?:[A-Z]{1,2}\d{0,2}|\d{1,2}|[a-z])\)(?:\s|$)|^[-–•]\s*\p{L}|^di cui\b/u;

/* righe di una cella di testo → voci (una voce può andare a capo) con l'importo che le corrisponde */
function voci(ls, ancore) {
  const passi = ls.slice(1).map((l, i) => l.base - ls[i].base),
    passo = Math.max(Math.min(...passi, Infinity), mediana(ls.map(l => l.size)) * 0.95);
  const V = [];
  ls.forEach((l, i) => {
    const k = ancore.findIndex(a => Math.abs(a - l.base) < l.size * 0.45),
      v = V[V.length - 1];
    const minuscola = /^\p{Ll}/u.test(l.t) && !NUOVA.test(l.t);
    const nuova = !v || passi[i - 1] > passo * 1.35 || NUOVA.test(l.t) || (!minuscola && v.k >= 0) || (k >= 0 && v.k >= 0);
    if (nuova) V.push({ righe: [l], k });
    else {
      v.righe.push(l);
      if (v.k < 0) v.k = k;
    }
  });
  // importo scritto a metà altezza di una voce su due righe
  const prese = new Set(V.map(v => v.k));
  for (const v of V) {
    if (v.k >= 0) continue;
    const s = v.righe[0].size,
      a = v.righe[0].base - s * 0.7,
      b = v.righe[v.righe.length - 1].base + s * 0.7;
    let d = Infinity;
    ancore.forEach((y, k) => {
      const q = Math.abs(y - (a + b) / 2);
      if (y > a && y < b && !prese.has(k) && q < d) {
        d = q;
        v.k = k;
      }
    });
    if (v.k >= 0) prese.add(v.k);
  }
  return V;
}

/* una riga della griglia → le righe vere [{ y, celle: Map(cella → righe di testo) }], oppure null se è già una riga sola */
function dividiRiga(cs, numero) {
  const L = new Map(cs.map(c => [c, cifreACapo(righeDi(c), numero)]));
  const importi = cs.filter(c => {
    const ls = L.get(c),
      n = ls.filter(l => numero(l.t)).length;
    return n >= 2 && n >= ls.length * 0.6;
  });
  if (!importi.length) return null;
  const ancore = [];
  for (const l of importi.flatMap(c => L.get(c).filter(q => numero(q.t))).sort((a, b) => a.base - b.base)) {
    const u = ancore[ancore.length - 1];
    if (u && l.base - u.base < l.size * 0.45) u.n++;
    else ancore.push({ base: l.base, n: 1 });
  }
  // due importi soltanto possono essere una cella con due numeri: servono tre righe, o due colonne d'accordo
  if (ancore.length < 2 || (ancore.length < 3 && ancore.filter(a => a.n >= 2).length < 2)) return null;
  const Y = ancore.map(a => a.base),
    righe = Y.map(y => ({ y, celle: new Map() }));
  const metti = (r, c, ls) => r.celle.set(c, [...(r.celle.get(c) || []), ...ls]);
  const vicina = y => righe.reduce((m, r) => (Math.abs(r.y - y) < Math.abs(m.y - y) ? r : m));
  for (const c of cs) {
    const V = voci(L.get(c), Y);
    for (const v of V) {
      if (v.k >= 0) metti(righe[v.k], c, v.righe);
      else if (V.length < 3) metti(vicina(v.righe[0].base), c, v.righe);
      else {
        // voce senza importo («di cui:», un titoletto): riga propria, insieme alle altre colonne alla stessa altezza
        const y = v.righe[0].base,
          r = righe.slice(Y.length).find(q => Math.abs(q.y - y) < v.righe[0].size * 0.45);
        if (r) metti(r, c, v.righe);
        else righe.push({ y, celle: new Map([[c, v.righe]]) });
      }
    }
  }
  return righe.sort((a, b) => a.y - b.y);
}

/* la tabella con una riga per ogni voce (le celle unite su più righe si allungano di conseguenza) */
export function dividiVoci(t, numero) {
  const gruppi = Array.from({ length: t.R }, (_, r) =>
    dividiRiga(
      t.cells.filter(c => c.r0 === r && c.r1 === r + 1),
      numero,
    ),
  );
  if (!gruppi.some(Boolean)) return t;
  const inizio = [],
    ys = [];
  for (let r = 0; r < t.R; r++) {
    inizio.push(ys.length);
    ys.push(t.ys[r]);
    const g = gruppi[r];
    for (let k = 1; k < (g ? g.length : 1); k++) {
      const su = [...g[k - 1].celle.values()].flat(),
        giu = [...g[k].celle.values()].flat();
      const y = (Math.max(...su.map(l => l.base + l.size * 0.25)) + Math.min(...giu.map(l => l.base - l.size * 0.8))) / 2;
      ys.push(Math.min(t.ys[r + 1], Math.max(ys[ys.length - 1] + 1, y)));
    }
  }
  inizio.push(ys.length);
  ys.push(t.ys[t.R]);
  const cells = t.cells.flatMap(c => {
    const g = c.r1 === c.r0 + 1 && gruppi[c.r0];
    if (!g) return [{ ...c, r0: inizio[c.r0], r1: inizio[c.r1] }];
    return g.map((riga, k) => {
      const r = inizio[c.r0] + k,
        ls = (riga.celle.get(c) || []).map(l => l.src);
      return {
        ...c,
        voce: true,
        r0: r,
        r1: r + 1,
        y0: ys[r],
        y1: ys[r + 1],
        bt: k ? false : c.bt,
        bb: k < g.length - 1 ? false : c.bb,
        ...(c.lines ? { lines: ls } : { rows: ls }),
      };
    });
  });
  return { ...t, R: ys.length - 1, ys, cells };
}

/* tabelle che non sono tabelle: tornano testo libero, da incolonnare con il resto. Un riquadro (una colonna sola) con dentro un
   elenco «voce … valore»; la riga evidenziata (il totale su fondo scuro) di un elenco scritto senza linee; una griglia con meno
   linee che colonne, dove quasi ogni riga di una cella ha più numeri affiancati; il tratteggio di un disegno, tutto caselle vuote. */
export function sciogliRiquadri(L, pezzi) {
  const colonne = (words, size) => pezzi({ words, size }).length;
  const elenco = (L.lines || []).filter(l => l.words?.length && colonne(l.words, l.size) >= 3);
  const via = (L.tables || []).filter(t => {
    if (t.R <= 2 && t.C > 1 && elenco.filter(l => l.x1 > t.x0 && l.x0 < t.x1 && l.base > t.y0 - 60 && l.base < t.y1 + 60).length >= 4) return true;
    if (t.C !== 1) {
      if (t.C >= 8 && t.cells.length >= 60 && t.cells.filter(c => righeDi(c).length).length < t.cells.length * 0.05) return true;
      const numeri = t.cells
        .flatMap(righeDi)
        .map(l => pezzi({ words: l.src.words, size: l.size }).filter(p => p.num).length)
        .filter(Boolean);
      return numeri.filter(n => n >= 2).length >= Math.max(3, numeri.length * 0.5);
    }
    const ls = t.cells.flatMap(righeDi);
    return ls.length >= 4 && ls.filter(l => colonne(l.src.words, l.size) >= 2).length >= ls.length * 0.5;
  });
  if (!via.length) return L;
  const lines = via.flatMap(t => rigaPerRiga(t.cells.flatMap(righeDi)));
  return { ...L, tables: L.tables.filter(t => !via.includes(t)), lines: [...L.lines, ...lines].sort((a, b) => a.base - b.base) };
}
/* le righe di testo di più celle alla stessa altezza sono una riga sola */
function rigaPerRiga(ls) {
  const out = [];
  for (const l of [...ls].sort((a, b) => a.base - b.base)) {
    const u = out[out.length - 1];
    if (u && l.base - u.base < l.size * 0.45) u.words.push(...l.src.words);
    else out.push({ base: l.base, size: l.size, words: [...l.src.words] });
  }
  return out.map(l => {
    l.words.sort((a, b) => a.x0 - b.x0);
    return {
      ...l,
      x0: l.words[0].x0,
      x1: Math.max(...l.words.map(w => w.x1)),
      top: l.base - l.size * 0.85,
      bottom: l.base + l.size * 0.25,
    };
  });
}
