import { median, pct } from '../docx-out.js';
import { apici, bordiTesto, layoutPage, tw } from './paragrafi.js';
/* DocxOut: le pagine a più colonne restano a più colonne. Si cercano le corsie bianche fra una colonna e l'altra, la pagina si divide
   in fasce (titolo a tutta larghezza, testo a colonne, tabella, ancora colonne…) e in Word ogni fascia è una sezione continua con le
   sue colonne vere, separate da un'interruzione di colonna: il testo resta dove sta nel PDF e si legge una colonna dopo l'altra. */

const parole = l => l.words.filter(w => w.t);

/* la riga (o la tabella) passa sopra la corsia? Anche quando lì c'è solo lo spazio fra due parole */
function attraversa(o, x) {
  if (o.muro) return o.x0 < x - 1 && o.x1 > x + 1;
  let a = -Infinity,
    b = Infinity;
  for (const w of o.parole) {
    if (w.x0 < x && w.x1 > x) return true;
    if (w.x1 <= x) a = Math.max(a, w.x1);
    else b = Math.min(b, w.x0);
  }
  return b - a < o.size * 0.55;
}

/* la parte di una riga che sta in una colonna, col suo corpo e la sua linea di base */
function pezzo(l, x0, x1) {
  const words = l.words.filter(w => (w.x0 + w.x1) / 2 > x0 && (w.x0 + w.x1) / 2 < x1);
  const base = median(words.map(w => w.base).filter(v => v != null)) ?? l.base,
    size = median(words.map(w => w.size).filter(Boolean)) || l.size;
  return {
    ...l,
    ...{ words, base, size, top: l.top + base - l.base, bottom: l.bottom + base - l.base },
    ...{ x0: Math.min(...words.map(w => w.x0)), x1: Math.max(...words.map(w => w.x1)) },
  };
}
/* quante righe isolate ci sono in cima (o, con verso -1, in fondo): una testata, un piè di pagina. Almeno una riga vuota le stacca da
   tutte le colonne */
function isolate(cose, verso) {
  const v = verso > 0 ? cose : [...cose].sort((a, b) => b.bottom - a.bottom);
  let limite = verso > 0 ? -Infinity : Infinity;
  for (let k = 1; k < Math.min(v.length, 5); k++) {
    limite = verso > 0 ? Math.max(limite, v[k - 1].bottom) : Math.min(limite, v[k - 1].top);
    const vuoto = verso > 0 ? v[k].top - limite : limite - v[k].bottom;
    if (v[k - 1].muro || Math.abs(v[k - 1].top - v[0].top) > v[0].size * 3) return [];
    if (vuoto > v[k - 1].size * (v[k - 1].size < v[k].size * 0.85 ? 0.6 : 1.5)) return v.slice(0, k);
  }
  return [];
}
const inColonna = (lines, x0, x1) => lines.map(l => pezzo(l, x0, x1)).filter(l => l.words.length);

/* testo che scorre: righe di più parole, lunghe quasi quanto la colonna. Non un elenco di valori, né le caselle di un modulo */
function scorre(ls) {
  const ps = ls.filter(l => parole(l).length);
  if (ps.length < 3) return false;
  const x0 = Math.min(...ps.map(l => l.x0)),
    largo = Math.max(...ps.map(l => l.x1)) - x0,
    tutte = ps.flatMap(parole);
  return (
    largo > 80 &&
    median(ps.map(l => parole(l).length)) >= 3 &&
    median(ps.map(l => l.x1 - l.x0)) > largo * 0.5 &&
    tutte.filter(w => /\p{L}{2}/u.test(w.t)).length > tutte.length * 0.55
  );
}

/* i tratti di pagina che una corsia bianca divide in due, dal più alto: { da, a } sono le posizioni nell'elenco ordinato delle cose.
   Un piè di pagina può attraversare una corsia e la testata un'altra: contano anche le parti in comune */
function tratti(cose) {
  const righe = cose.filter(o => !o.muro);
  if (righe.length < 8) return [];
  const X0 = Math.min(...righe.map(o => o.x0)),
    X1 = Math.max(...righe.map(o => o.x1)),
    W = X1 - X0,
    trovati = new Map();
  if (W < 200) return [];
  const prova = (da, a, x) => {
    const qui = cose.slice(da, a).filter(o => !o.muro),
      S = qui.filter(o => o.parole.some(w => w.x1 <= x)),
      D = qui.filter(o => o.parole.some(w => w.x0 >= x));
    if (S.length < 3 || D.length < 3) return;
    const alta = Math.min(Math.max(...S.map(o => o.bottom)), Math.max(...D.map(o => o.bottom))) - Math.max(S[0].top, D[0].top);
    if (alta > 40 && !(trovati.get(`${da}|${a}`)?.alta >= alta)) trovati.set(`${da}|${a}`, { alta, da, a, x });
  };
  for (let x = X0 + W * 0.15; x <= X1 - W * 0.15; x += 1.5) {
    let da = 0;
    for (let k = 0; k <= cose.length; k++) {
      if (k < cose.length && !attraversa(cose[k], x)) continue;
      if (k - da > 5) prova(da, k, x);
      da = k + 1;
    }
  }
  const primi = [...trovati.values()].sort((a, b) => b.alta - a.alta).slice(0, 8);
  for (const p of primi) for (const q of primi) if (p.da > q.da && p.a > q.a && p.da < q.a) prova(p.da, q.a, p.x);
  return [...trovati.values()].sort((a, b) => b.alta - a.alta).slice(0, 16);
}

/* le colonne di un tratto: tutte le corsie libere da cima a fondo, purché da ogni parte ci sia testo che scorre */
function colonneDi(cose) {
  const righe = cose.filter(o => !o.muro),
    lines = righe.map(o => o.l),
    X0 = Math.min(...righe.map(o => o.x0)),
    X1 = Math.max(...righe.map(o => o.x1)),
    corsie = [];
  for (let x = X0 + 30; x <= X1 - 30; x += 1.5) {
    if (cose.some(o => attraversa(o, x))) continue;
    const c = corsie.at(-1);
    if (c && x - c.x1 < 2) c.x1 = x;
    else corsie.push({ x0: x, x1: x });
  }
  for (;;) {
    if (!corsie.length) return null;
    const limiti = [-Infinity, ...corsie.map(c => (c.x0 + c.x1) / 2), Infinity],
      cols = limiti.slice(1).map((x1, i) => ({ da: limiti[i], a: x1, lines: inColonna(lines, limiti[i], x1) })),
      male = cols.findIndex(c => !scorre(c.lines));
    if (male < 0) {
      // colonne quasi attaccate: a destra le righe cominciano tutte dallo stesso punto, altrimenti è il caso di un testo giustificato
      const k = corsie.findIndex((c, i) => {
        const D = cols[i + 1].lines,
          xs = D.map(l => l.x0),
          stretta =
            pct(xs, 0.1) -
              pct(
                cols[i].lines.map(l => l.x1),
                0.9,
              ) <
            median(D.map(l => l.size));
        return stretta && (D.length < 8 || xs.filter(x => Math.abs(x - median(xs)) < 1.5).length < D.length * 0.5);
      });
      if (k >= 0) {
        corsie.splice(k, 1);
        continue;
      }
      const n = cols.map(c => c.lines.length);
      return Math.max(...n) >= 7 && n.reduce((a, b) => a + b) >= 12 ? cols : null;
    }
    // la colonna che non regge si unisce a quella più vicina
    const largo = c => (c ? c.x1 - c.x0 : Infinity);
    corsie.splice(largo(corsie[male - 1]) < largo(corsie[male]) ? male - 1 : male, 1);
  }
}

/* le fasce della pagina, dall'alto: { cose, colonne } (colonne null = a tutta larghezza) */
function fasceDi(cose) {
  if (!cose.length) return [];
  // vince il tratto più alto e con più colonne
  const [t] = tratti(cose)
    .map(t => ({ ...t, colonne: colonneDi(cose.slice(t.da, t.a)) }))
    .filter(t => t.colonne)
    .sort((a, b) => b.alta * (b.colonne.length - 1) - a.alta * (a.colonne.length - 1));
  if (!t) return [{ cose, colonne: null }];
  const { colonne } = t;
  return [...fasceDi(cose.slice(0, t.da)), { cose: cose.slice(t.da, t.a), colonne }, ...fasceDi(cose.slice(t.a))];
}

/* la pagina (righe, tabelle e riquadri) divisa in fasce; testata e piè di pagina isolati stanno per conto loro */
function dividi(pg, tables) {
  const lines = apici(pg.lines.filter(l => l.words.length)),
    accanto = im => lines.some(l => l.base > im.top && l.base < im.bottom);
  const muri = [
    ...tables.map(t => ({ muro: true, t, x0: t.x0, x1: t.x1, top: t.y0, bottom: t.y1 })),
    ...(pg.images || [])
      .filter(im => im.riquadro || (im.libera && !accanto(im) && im.x1 - im.x0 > pg.w * 0.3))
      .map(im => ({ muro: true, im, x0: im.x0, x1: im.x1, top: im.top, bottom: im.bottom })),
  ];
  const cose = [...lines.map(l => ({ l, parole: l.words, x0: l.x0, x1: l.x1, top: l.top, bottom: l.bottom, size: l.size })), ...muri].sort(
    (a, b) => a.top - b.top || a.x0 - b.x0,
  );
  const su = isolate(cose, 1),
    giu = isolate(cose, -1).filter(o => !su.includes(o));
  return [su, cose.filter(o => !su.includes(o) && !giu.includes(o)), cose.filter(o => giu.includes(o))].flatMap(fasceDi);
}

/* le corsie bianche fra le colonne di una pagina: [{ x, y0, y1 }] */
export const corsieDi = pg =>
  dividi(pg, pg.tables || [])
    .filter(f => f.colonne)
    .flatMap(f => f.colonne.slice(1).map(c => ({ x: c.da, y0: f.cose[0].top, y1: Math.max(...f.cose.map(o => o.bottom)) })));

/* la colonna comincia dove cominciano almeno due righe: i numeri dei capoversi, sporgenti, sono pochi ma ne fanno parte */
function bordiColonna(lines) {
  const b = bordiTesto(lines),
    xs = lines.map(l => l.x0).sort((p, q) => p - q),
    k = xs.findIndex((x, i) => xs[i + 1] - x < 2);
  return k >= 0 && xs[k] < b.L ? { ...b, L: xs[k] } : b;
}

/* la pagina a colonne, già in paragrafi: come layoutPage, ma ogni paragrafo sa in che colonna sta (p.zona). null se non ha colonne */
export function layoutColonne(pg, tables, opts) {
  const images = pg.images || [],
    fasce = dividi(pg, tables);
  if (!fasce.some(f => f.colonne)) return null;
  const zone = [],
    sparse = images.filter(im => !(im.libera && !im.riquadro));
  for (const f of fasce) {
    const figure = f.cose.filter(o => o.im && !o.im.riquadro).map(o => o.im),
      tab = f.cose.filter(o => o.t).map(o => o.t),
      sta = c => o => (o.x0 + o.x1) / 2 > c.da && (o.x0 + o.x1) / 2 < c.a,
      cols = f.colonne || [{ da: -Infinity, a: Infinity, lines: f.cose.filter(o => o.l).map(o => o.l) }];
    f.zone = cols.map((c, i) => ({ fascia: f, i, lines: c.lines, figure: figure.filter(sta(c)), tables: tab.filter(sta(c)), bordi: bordiColonna(c.lines) }));
    zone.push(...f.zone);
  }
  for (const im of images) if (im.libera && !im.riquadro && !zone.some(z => z.figure.includes(im))) sparse.push(im);
  const aColonne = zone.filter(z => z.fascia.colonne),
    campo = { L: Math.min(...aColonne.map(z => z.bordi.L)), R: Math.max(...aColonne.map(z => z.bordi.R)) },
    sciolte = layoutPage([], sparse, [], { ...opts, campo });
  for (const z of zone) {
    z.lay = layoutPage(z.lines, z.figure, z.tables, { ...opts, colonna: !!z.fascia.colonne, campo: z.fascia.colonne ? z.bordi : campo });
    z.dx = z.lay.L - campo.L;
    for (const p of z.lay.paras) p.zona = z;
  }
  const pieni = zone.map(z => z.lay).filter(l => l.paras.length);
  return {
    paras: zone.flatMap(z => z.lay.paras),
    floats: [...sciolte.floats, ...zone.flatMap(z => z.lay.floats)],
    ...campo,
    body: median(aColonne.flatMap(z => z.lines.map(() => z.lay.body))),
    pitch: median(aColonne.flatMap(z => z.lines.map(() => z.lay.pitch))),
    top: Math.min(...pieni.map(l => l.top)),
    bottom: Math.max(...pieni.map(l => l.bottom)),
    fasce: fasce.filter(f => f.zone.some(z => z.lay.paras.length)),
  };
}

/* le colonne di una fascia come le vuole Word: cominciano al margine sinistro e finiscono al destro (se il testo sta più in dentro hanno
   i loro rientri). Le pagine con le stesse colonne usano le stesse misure, e quindi la stessa sezione */
export function misureColonne(f, { mL, mR, w }, note) {
  const b = f.zone.map(z => z.lay),
    m = f.zone.map((_, i) => ({
      x0: i ? b[i].L : mL,
      x1: i < b.length - 1 ? Math.max(b[i].L + 40, Math.min(b[i].R + 2, b[i + 1].L - 3)) : w - mR,
    }));
  const uguale = note.find(q => q.length === m.length && q.every((c, i) => Math.abs(c.x0 - m[i].x0) < 3 && Math.abs(c.x1 - m[i].x1) < 3));
  if (!uguale) note.push(m);
  return uguale || m;
}

/* due colonne hanno il testo allo stesso rientro dal loro bordo? Solo allora un paragrafo può passare dall'una all'altra */
export const pariRientro = (a, b) => {
  const r = z => {
    const c = z.fascia.misure[z.i];
    return [z.lay.L - c.x0, Math.max(0, c.x1 - z.lay.R - 4)];
  };
  const [p, q] = [r(a), r(b)];
  return Math.abs(p[0] - q[0]) < 6 && Math.abs(p[1] - q[1]) < 12;
};

export const colsXml = m =>
  m
    ? `<w:cols w:num="${m.length}" w:equalWidth="0">${m.map((c, i) => `<w:col w:w="${tw(c.x1 - c.x0)}"${m[i + 1] ? ` w:space="${tw(m[i + 1].x0 - c.x1)}"` : ''}/>`).join('')}</w:cols>`
    : '';

/* paragrafo alto `alto` punti, senza testo: porta un'interruzione o la fine di una sezione */
export const segnaposto = (alto, dentro = '', pr = '') =>
  `<w:p><w:pPr>${pr}<w:spacing w:before="0" w:after="0" w:line="${tw(Math.max(1, alto))}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr>${dentro}</w:p>`;
