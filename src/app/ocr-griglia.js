/* file360 · La pagina scansionata come righe e colonne di numeri (solo testo): serve ai conti delle fatture (ocr-conti.js) e degli
   estratti conto (ocr-saldi.js) */
const nudo = s => s.replace(/^["'«(\[{|]+|["'»)\]};:%€|]+$/g, '').replace(/^[.,;:]+|[.,;:]+$/g, '');
export const soloCifre = s => s.replace(/\D/g, '');
const NUMERO = /^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,5})?$/;
const IMPORTO = /^[+-]?(\d{1,3}(\.\d{3})*|\d+),\d{2}$/;
export const valore = t => (NUMERO.test(t) ? +t.replace(/\./g, '').replace(',', '.') : null);
export const centesimi = v => Math.round(v * 100 + (v < 0 ? -1e-6 : 1e-6)) / 100;
export const stessoImporto = (a, b, tol = 0.011) => Math.abs(a - b) < tol;
export const scriviImporto = (v, dec = 2) => v.toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: 'always' });

// quante cifre cambiano fra due numeri scritti (Levenshtein sulle sole cifre)
export function distanza(a, b) {
  a = soloCifre(a);
  b = soloCifre(b);
  let r = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    r = n;
  }
  return r[b.length];
}

export function leggiNumero(n) {
  n.t = nudo(n.ws.map(w => w.text.trim()).join(' '));
  n.v = n.ws.length === 1 ? valore(n.t) : null;
  n.importo = IMPORTO.test(n.t);
  return n;
}

/* le parole in righe alte quanto il testo; in ogni riga i pezzi con una cifra diventano caselle: due pezzi vicini («12 ,50») sono
   lo stesso numero */
export function griglia(parole) {
  const alte = parole.map(w => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b),
    alta = alte[alte.length >> 1] || 20,
    righe = [];
  for (const w of [...parole].sort((a, b) => a.bbox.y0 + a.bbox.y1 - b.bbox.y0 - b.bbox.y1)) {
    const cy = (w.bbox.y0 + w.bbox.y1) / 2,
      r = righe[righe.length - 1];
    if (r && cy - r.cy < alta * 0.8) {
      r.ws.push(w);
      r.cy += (cy - r.cy) / r.ws.length;
    } else righe.push({ cy, ws: [w] });
  }
  for (const r of righe) {
    r.ws.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    r.testo = r.ws.map(w => w.text).join(' ');
    r.numeri = [];
    for (const w of r.ws) {
      const u = r.numeri[r.numeri.length - 1],
        num = /\d/.test(w.text) && !/\p{L}{2}/u.test(w.text) && !/\d\s*%/.test(w.text);
      if (!num) continue;
      if (u && w.bbox.x0 - u.x1 < alta * 0.9) {
        u.ws.push(w);
        u.x1 = w.bbox.x1;
      } else r.numeri.push({ ws: [w], x0: w.bbox.x0, x1: w.bbox.x1 });
    }
    r.numeri.forEach(leggiNumero);
  }
  return { righe, alta };
}

/* le colonne di numeri: caselle con lo stesso bordo destro, o che si coprono per più di metà */
export function colonne(righe, alta) {
  const col = [];
  for (const r of righe)
    for (const n of r.numeri) {
      let c = col.find(k => Math.abs(k.x1 - n.x1) < alta * 1.2);
      if (!c && n.x1 - n.x0 < alta * 3) c = col.find(k => Math.abs((k.x0 + k.x1 - n.x0 - n.x1) / 2) < alta * 0.7);
      if (!c) col.push((c = { x0: n.x0, x1: n.x1, n: 0 }));
      c.x1 += (n.x1 - c.x1) / ++c.n;
      c.x0 += (n.x0 - c.x0) / c.n;
      n.col = c;
    }
  return col.filter(c => c.n > 2).sort((a, b) => a.x1 - b.x1);
}
/* una casella spezzata o scritta male («1 0», «489,1 9», «4,891, 90»): le sue cifre valgono solo se con quelle il prodotto torna */
export function largo(n, intero) {
  const c = soloCifre(n.t);
  if (!intero && /[.,]\s*\d$/.test(n.t)) return n.v; // un decimale solo: manca una cifra
  return n.v == null && c && c.length < 12 ? +c / (intero ? 1 : 100) : n.v;
}
export const nella = (r, c) => {
  const n = r.numeri.filter(x => x.col === c);
  return n.length === 1 ? n[0] : null;
};
