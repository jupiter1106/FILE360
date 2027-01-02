/* OCR: pagine scritte su due o tre colonne (atti parlamentari, riviste, listini). Le righe delle colonne vicine stanno alla stessa
   altezza e finivano unite o alternate: qui si trova lo spazio vuoto fra le colonne e si legge una colonna alla volta.
   Vale solo per il testo a colonne: in una tabella le righe vanno lette per intero. */
import { righeInOrdine } from './ocr-ordine.js';

const mediana = a => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
const eNumero = t => /^[^\p{L}]*\d[^\p{L}]*$/u.test(t);

/* parole raccolte in righe alte quanto il testo, da un lato all'altro della pagina */
function righePagina(parole, alta) {
  const righe = [];
  for (const w of [...parole].sort((a, b) => a.cy - b.cy)) {
    const r = righe[righe.length - 1];
    if (r && w.cy - r.cy < alta * 0.55) {
      r.ws.push(w);
      r.cy += (w.cy - r.cy) / r.ws.length;
    } else righe.push({ cy: w.cy, ws: [w] });
  }
  return righe;
}

/* il tratto più lungo di righe che lasciano vuota la posizione x (una riga che la attraversa ogni quindici si perdona) */
function tratto(righe, x, mezzo) {
  let best = null,
    a = 0,
    due = 0,
    forate = [];
  const chiudi = b => {
    if (!best || due > best.due) best = { a, b, due, x };
  };
  for (let i = 0; i < righe.length; i++) {
    const ws = righe[i].ws,
      fora = ws.some(w => w.x0 < x + mezzo && w.x1 > x - mezzo);
    if (fora) {
      forate = forate.filter(k => i - k < 15);
      if (forate.length || i === a) {
        chiudi(i);
        a = i + 1;
        due = 0;
        forate = [];
      } else forate.push(i);
      continue;
    }
    if (ws.some(w => w.x1 <= x) && ws.some(w => w.x0 >= x)) due++;
  }
  chiudi(righe.length);
  return best;
}

/* testo vero nella colonna: righe di più parole che la riempiono, non numeri incolonnati */
function prosa(righe, x0, x1) {
  const R = righe.map(r => r.ws.filter(w => w.x0 >= x0 && w.x1 <= x1)).filter(ws => ws.length);
  if (R.length < 6) return false;
  const a = Math.min(...R.map(ws => Math.min(...ws.map(w => w.x0)))),
    b = Math.max(...R.map(ws => Math.max(...ws.map(w => w.x1))));
  const tutte = R.flat();
  return (
    mediana(R.map(ws => ws.length)) >= 4 &&
    mediana(R.map(ws => Math.max(...ws.map(w => w.x1)) - Math.min(...ws.map(w => w.x0)))) >= (b - a) * 0.7 &&
    tutte.filter(w => eNumero(w.t)).length < tutte.length * 0.3
  );
}

/* il filetto stampato fra due colonne: una linea verticale lunga e isolata nella parte centrale (in una griglia le orizzontali la toccano) */
function filetto({ g, w: W, h: H }, alta) {
  let best = null;
  const nero = (x, y) => g[y * W + x] < 170;
  // la linea si segue passo passo dai due lati (nella scansione può essere un po' storta o interrotta)
  const segui = (x, y, passo) => {
    let fine = y,
      vuoti = 0;
    for (let yy = y; yy >= 0 && yy < H && vuoti <= 8; yy += passo) {
      const d = [0, -1, 1, -2, 2].find(d => nero(x + d, yy));
      if (d == null) vuoti++;
      else {
        x += d;
        fine = yy;
        vuoti = 0;
      }
    }
    return { x, y: fine };
  };
  for (const q of [0.3, 0.4, 0.5, 0.6, 0.7])
    for (let x = Math.round(W * 0.22), y = Math.round(H * q); x < W * 0.78; x++) {
      if (!nero(x, y)) continue;
      const a = segui(x, y, -3),
        b = segui(x, y, 3);
      if (b.y - a.y > H * 0.35 && (!best || b.y - a.y > best.y1 - best.y0)) best = { x: (a.x + b.x) / 2, y0: a.y, y1: b.y, k: (b.x - a.x) / (b.y - a.y) };
    }
  if (!best) return null;
  // quanto è grossa: può essere una fascia colorata larga come una riga di testo (quella seguita fin qui è il suo bordo)
  const lati = [];
  for (let y = best.y0; y < best.y1; y += 7) {
    const x = Math.round(best.x + best.k * (y - (best.y0 + best.y1) / 2));
    let a = x,
      b = x;
    while (x - a < alta * 2 && nero(a - 1, y)) a--;
    while (b - x < alta * 2 && nero(b + 1, y)) b++;
    lati.push([a - x, b - x]);
  }
  const sx = mediana(lati.map(l => l[0])),
    dx = mediana(lati.map(l => l[1])),
    meta = Math.ceil((dx - sx) / 2);
  if (meta > alta * 0.6) return null;
  best.x += (sx + dx) / 2;
  best.meta = meta;
  const R = Math.round(alta * 1.5);
  // gli incroci con una griglia sono sottili e distanziati; una foto appoggiata sulla linea la copre per un tratto lungo
  const incroci = [];
  for (let y = best.y0; y < best.y1; y++) {
    const x = Math.round(best.x + best.k * (y - (best.y0 + best.y1) / 2));
    let n = 0;
    for (let d = 6; d < R; d += 2) n += nero(x + meta + d, y) + nero(x - meta - d, y);
    if (n < R - 8) continue;
    const u = incroci[incroci.length - 1];
    if (u && y - u[1] < alta) u[1] = y;
    else incroci.push([y, y]);
  }
  return incroci.filter(([a, b]) => b - a < alta).length < 3 ? best : null;
}

/* zone a colonne della pagina: [{ y0, y1, xs: [posizioni degli spazi fra le colonne] }] */
/* linee: i tracciati delle linee tolte come righe dello scanner durante la preparazione (un filetto lungo e isolato ci finisce spesso) */
export function trovaColonne(data, img, linee = []) {
  const W = img.w;
  const parole = (data.words || [])
    .filter(w => w.bbox && (w.confidence ?? 0) >= 30 && /[\p{L}\p{N}]/u.test(w.text || ''))
    .map(w => ({ x0: w.bbox.x0, x1: w.bbox.x1, cy: (w.bbox.y0 + w.bbox.y1) / 2, y0: w.bbox.y0, y1: w.bbox.y1, t: w.text }));
  if (parole.length < 80) return [];
  const alta = mediana(parole.map(w => w.y1 - w.y0)),
    righe = righePagina(
      parole.filter(w => w.y1 - w.y0 < alta * 2.5),
      alta,
    );
  const cerca = (rr, da, a, livello) => {
    let best = null;
    for (let x = da + (a - da) * 0.22; x < da + (a - da) * 0.78; x += Math.max(2, alta * 0.15)) {
      const t = tratto(rr, x, alta * 0.3);
      if (!best || t.due > best.due) best = { ...t, xs: [x] };
      else if (t.due === best.due && x - best.xs[best.xs.length - 1] < alta) best.xs.push(x);
    }
    if (!best || best.due < 8) return null;
    const x = best.xs[best.xs.length >> 1],
      zona = rr.slice(best.a, best.b);
    if (best.due < zona.length * 0.4) return null;
    const sx = zona.map(r => ({ ws: r.ws.filter(w => w.x1 <= x) })),
      dx = zona.map(r => ({ ws: r.ws.filter(w => w.x0 >= x) }));
    if (!prosa(sx, da, x) || !prosa(dx, x, a)) return null;
    // tre colonne: ogni metà si guarda ancora una volta
    const altre = livello ? [] : [cerca(sx, da, x, 1), cerca(dx, x, a, 1)].filter(Boolean).flatMap(z => z.xs);
    const ws = zona.flatMap(r => r.ws);
    return { y0: Math.min(...ws.map(w => w.y0)), y1: Math.max(...ws.map(w => w.y1)), xs: [x, ...altre].sort((p, q) => p - q) };
  };
  const zone = [];
  let resto = righe;
  // elenchi affiancati (voce e prezzo a sinistra, voce e prezzo a destra) divisi da un filetto
  const tolto = linee
    .filter(l => l.vert && l.pts?.length >= 4)
    .map(({ pts }) => {
      const ys = pts.filter((_, i) => i % 2),
        xs = pts.filter((_, i) => !(i % 2));
      return { x: mediana(xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    })
    .find(l => l.y1 - l.y0 > img.h * 0.35 && l.x > W * 0.22 && l.x < W * 0.78);
  const f = tolto || filetto(img, alta);
  if (f) {
    const zona = righe.filter(r => r.cy > f.y0 && r.cy < f.y1),
      voce = ws => ws.some(w => /\p{L}{3}/u.test(w.t));
    const sx = zona.filter(r => voce(r.ws.filter(w => w.x1 < f.x + alta / 2))).length,
      dx = zona.filter(r => voce(r.ws.filter(w => w.x0 > f.x - alta / 2))).length,
      fora = zona.filter(r => r.ws.some(w => w.x0 < f.x - alta && w.x1 > f.x + alta)).length;
    if (sx >= 8 && dx >= 8 && fora <= zona.length * 0.1) {
      zone.push({ y0: f.y0, y1: f.y1, xs: [f.x], filetto: true });
      resto = righe.filter(r => !zona.includes(r));
    }
  }
  for (let k = 0; k < 4 && resto.length > 8; k++) {
    const z = cerca(resto, Math.min(...parole.map(w => w.x0), W), Math.max(...parole.map(w => w.x1)), 0);
    if (!z) break;
    zone.push(z);
    resto = resto.filter(r => r.cy < z.y0 || r.cy > z.y1);
  }
  return zone;
}

const zonaDi = (zone, b) => zone.find(z => (b.y0 + b.y1) / 2 > z.y0 && (b.y0 + b.y1) / 2 < z.y1);
const colonnaDi = (z, b) => z.xs.filter(x => (b.x0 + b.x1) / 2 > x).length;
/* a quale colonna appartiene una riga (null: fuori dalle zone a colonne) */
export const colonnaRiga = (zone, l) => {
  const z = l.bbox && zonaDi(zone, l.bbox);
  return z ? `${zone.indexOf(z)}|${colonnaDi(z, l.bbox)}` : null;
};

/* le righe lette attraverso lo spazio fra le colonne si dividono */
export function separaColonne(data, zone) {
  if (!zone.length) return;
  data.lines = (data.lines || []).flatMap(l => {
    const z = l.bbox && zonaDi(zone, l.bbox),
      ws = (l.words || []).filter(w => w.bbox);
    if (!z || !ws.length || z.xs.some(x => ws.some(w => w.bbox.x0 < x - 2 && w.bbox.x1 > x + 2 && /[\p{L}\p{N}]{2}/u.test(w.text || '')))) return [l];
    const parti = new Map();
    for (const w of ws) {
      const c = colonnaDi(z, w.bbox);
      parti.set(c, [...(parti.get(c) || []), w]);
    }
    if (parti.size < 2) return [l];
    return [...parti.values()].map(words => ({
      ...l,
      words,
      text: words.map(w => w.text).join(' '),
      bbox: {
        x0: Math.min(...words.map(w => w.bbox.x0)),
        y0: Math.min(...words.map(w => w.bbox.y0)),
        x1: Math.max(...words.map(w => w.bbox.x1)),
        y1: Math.max(...words.map(w => w.bbox.y1)),
      },
    }));
  });
  data.words = data.lines.flatMap(l => l.words || []);
}

/* dove c'è il filetto la prima lettura mescola le due metà e ne salta dei pezzi: ogni metà si rilegge da sola.
   leggi(rettangolo) → dati del motore; resta la lettura nuova se riconosce almeno tanto testo quanto quella di prima */
export async function rileggiMeta(data, zone, img, leggi) {
  const sicuro = ls => ls.flatMap(l => l.words || []).reduce((t, w) => t + ((w.confidence ?? 0) >= 60 ? (w.text || '').trim().length : 0), 0);
  for (const z of zone.filter(z => z.filetto)) {
    const top = Math.max(0, Math.round(z.y0)),
      height = Math.min(img.h, Math.round(z.y1)) - top,
      x = Math.round(z.xs[0]),
      nuove = [];
    for (const [left, right] of [
      [0, x - 8],
      [x + 8, img.w],
    ])
      nuove.push(...((await leggi({ left, top, width: right - left, height })).lines || []).filter(l => l.bbox && l.words?.length));
    const vecchie = (data.lines || []).filter(l => l.bbox && zonaDi([z], l.bbox));
    if (sicuro(nuove) < sicuro(vecchie)) continue;
    data.lines = [...data.lines.filter(l => !vecchie.includes(l)), ...nuove].sort((a, b) => a.bbox.y0 - b.bbox.y0);
    data.words = data.lines.flatMap(l => l.words || []);
  }
}

/* ordine di lettura: dall'alto in basso, e in ogni zona una colonna alla volta */
export function ordinaColonne(data, zone) {
  separaColonne(data, zone);
  righeInOrdine(data, l => {
    const z = zonaDi(zone, l.bbox);
    return z ? [z.y0, colonnaDi(z, l.bbox)] : null;
  });
  // stesse parole, nell'ordine nuovo; in coda quelle che non stanno in nessuna riga
  const inRiga = new Set(data.lines.flatMap(l => l.words || []));
  data.words = [...inRiga, ...(data.words || []).filter(w => !inRiga.has(w))];
}
