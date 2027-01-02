/* OCR: l'ordine delle righe lette. Il motore legge una tabella a blocchi e la stessa riga torna spezzata: «1961» su una riga, i suoi
   numeri su quelle dopo, in disordine. Qui i pezzi alla stessa altezza tornano in fila, da sinistra a destra. */
const mediana = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
const alta = l => l.bbox.y1 - l.bbox.y0;
const centro = l => (l.bbox.y0 + l.bbox.y1) / 2;

const piena = w => w.bbox && /[\p{L}\p{N}]/u.test(w.text || '');
/* le due letture occupano lo stesso posto? Contano le parole: i puntini di guida («Corsa . . . . mm.») passano sotto a tutto */
const coperte = (a, b) =>
  a.words.some(
    v =>
      piena(v) &&
      b.words.some(
        w => piena(w) && Math.min(v.bbox.x1, w.bbox.x1) - Math.max(v.bbox.x0, w.bbox.x0) > 0.4 * Math.min(v.bbox.x1 - v.bbox.x0, w.bbox.x1 - w.bbox.x0),
      ),
  );

/* le righe della pagina com'è stampata: ogni riga è l'insieme dei pezzi alla stessa altezza che non si coprono */
export function righeVisive(lines) {
  const tipica = mediana(lines.map(alta)),
    righe = [];
  for (const l of [...lines].sort((a, b) => centro(a) - centro(b))) {
    let migliore = null;
    for (const r of righe) {
      const d = Math.abs(r.cy - centro(l));
      if (d > Math.min(tipica, Math.max(alta(l), r.alta)) * 0.5 || (migliore && d >= migliore.d) || r.pezzi.some(p => coperte(p, l))) continue;
      migliore = { r, d };
    }
    if (!migliore) righe.push({ cy: centro(l), alta: alta(l), pezzi: [l] });
    else {
      const r = migliore.r;
      r.pezzi.push(l);
      r.cy += (centro(l) - r.cy) / r.pezzi.length;
    }
  }
  return righe.sort((a, b) => a.cy - b.cy);
}

/* da sinistra a destra; due pezzi infilati uno nell'altro («Potenza a … =» e «5000») diventano una riga sola */
function inFila(pezzi) {
  const out = [];
  for (const l of pezzi.sort((a, b) => a.bbox.x0 - b.bbox.x0)) {
    const p = out[out.length - 1];
    if (p && l.bbox.x0 < p.bbox.x1 - alta(l) / 2) {
      p.words = [...p.words, ...l.words].sort((a, b) => (a.bbox?.x0 ?? 0) - (b.bbox?.x0 ?? 0));
      p.text = p.words.map(w => w.text).join(' ');
      p.bbox = { x0: p.bbox.x0, y0: Math.min(p.bbox.y0, l.bbox.y0), x1: Math.max(p.bbox.x1, l.bbox.x1), y1: Math.max(p.bbox.y1, l.bbox.y1) };
    } else out.push(l);
  }
  out.forEach((l, i) => (l.accanto = i > 0));
  return out;
}

/* dall'alto in basso, e dove il testo è a colonne una colonna alla volta. posto(riga) dice [inizio della zona, colonna] o null */
export function righeInOrdine(data, posto = () => null) {
  const con = (data.lines || []).filter(l => l.bbox && l.words?.length),
    senza = (data.lines || []).filter(l => !con.includes(l)),
    gruppi = new Map();
  for (const l of con) {
    const p = posto(l),
      k = p ? p.join('|') : '';
    if (!gruppi.has(k)) gruppi.set(k, { p, lines: [] });
    gruppi.get(k).lines.push(l);
  }
  const righe = [...gruppi.values()].flatMap(({ p, lines }) => righeVisive(lines).map(r => ({ ...r, chiave: p ? [...p, r.cy] : [r.cy, 0, 0] })));
  righe.sort(({ chiave: a }, { chiave: b }) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  data.lines = [...righe.flatMap(r => inFila(r.pezzi)), ...senza];
}
