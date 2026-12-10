import { T_PAG, eur } from './codici.js';
/* FattureKit: lettura dei PDF stampati col foglio di stile (testo, filetti, tabelle, riquadri, controlli) */
/* =========================================================================
     LETTURA PDF — 1. estrazione di testo e filetti con pdf.js
     Restituisce, per ogni pagina, i frammenti di testo con coordinate
     (origine in alto a sinistra, punti tipografici) e i filetti orizzontali
     e verticali disegnati: servono a ricostruire le celle delle tabelle.
     ========================================================================= */
const PDF_PAINT = new Set();

function pdfOps(lib) {
  const O = lib.OPS;
  if (!PDF_PAINT.size)
    [O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke].forEach(x => PDF_PAINT.add(x));
  return O;
}

function molt(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function punto(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

async function estraiPagina(lib, page) {
  const O = pdfOps(lib);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent({ disableCombineTextItems: false });
  const items = [];
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;
    const t = lib.Util.transform(vp.transform, it.transform);
    const h = Math.hypot(t[2], t[3]) || Math.abs(t[3]) || 8;
    /* solo testo orizzontale: le scritte ruotate non fanno parte delle tabelle */
    if (Math.abs(t[1]) > 0.01 * h || Math.abs(t[2]) > 0.01 * h) continue;
    const w = it.width * vp.scale;
    const font = (tc.styles[it.fontName] && tc.styles[it.fontName].fontFamily) || '';
    items.push({ s: it.str, x0: t[4], x1: t[4] + w, y: t[5], h, f: it.fontName + ' ' + font });
  }
  /* filetti: percorsi dipinti, con la matrice corrente tracciata a mano */
  const ol = await page.getOperatorList();
  const hr = [],
    vr = [];
  let ctm = vp.transform.slice();
  const pila = [];
  const fn = ol.fnArray,
    ar = ol.argsArray;
  for (let i = 0; i < fn.length; i++) {
    const op = fn[i],
      a = ar[i];
    if (op === O.save) pila.push(ctm.slice());
    else if (op === O.restore) {
      if (pila.length) ctm = pila.pop();
    } else if (op === O.transform) ctm = molt(ctm, a);
    else if (op === O.paintFormXObjectBegin) {
      pila.push(ctm.slice());
      if (a && a[0]) ctm = molt(ctm, a[0]);
    } else if (op === O.paintFormXObjectEnd) {
      if (pila.length) ctm = pila.pop();
    } else if (op === O.constructPath) {
      /* il percorso conta solo se viene dipinto, non se è un ritaglio */
      let j = i + 1;
      while (j < fn.length && fn[j] === O.constructPath) j++;
      if (j >= fn.length || !PDF_PAINT.has(fn[j])) continue;
      /* il riquadro del percorso arriva come [minX, maxX, minY, maxY] */
      const mm = a[2];
      if (!mm) continue;
      const c = [punto(ctm, mm[0], mm[2]), punto(ctm, mm[1], mm[2]), punto(ctm, mm[0], mm[3]), punto(ctm, mm[1], mm[3])];
      const x0 = Math.min(c[0][0], c[1][0], c[2][0], c[3][0]),
        x1 = Math.max(c[0][0], c[1][0], c[2][0], c[3][0]);
      const y0 = Math.min(c[0][1], c[1][1], c[2][1], c[3][1]),
        y1 = Math.max(c[0][1], c[1][1], c[2][1], c[3][1]);
      const w = x1 - x0,
        h = y1 - y0;
      if (h <= 2.2 && w > 3) hr.push({ x0, x1, y: (y0 + y1) / 2 });
      else if (w <= 2.2 && h > 3) vr.push({ y0, y1, x: (x0 + x1) / 2 });
      else if (w > 3 && h > 3 && fn[j] !== O.fill && fn[j] !== O.eoFill) {
        /* rettangolo tracciato: i suoi quattro lati sono filetti */
        hr.push({ x0, x1, y: y0 }, { x0, x1, y: y1 });
        vr.push({ y0, y1, x: x0 }, { y0, y1, x: x1 });
      }
    }
  }
  return { w: vp.width, h: vp.height, items, hr, vr };
}

export async function estraiDocumento(lib, bytes, worker) {
  const opz = { data: bytes, isEvalSupported: false, disableFontFace: true, verbosity: 0, useSystemFonts: false };
  if (worker) opz.worker = worker;
  const doc = await lib.getDocument(opz).promise;
  const pagine = [];
  for (let p = 1; p <= doc.numPages; p++) pagine.push(await estraiPagina(lib, await doc.getPage(p)));
  let allegati = null;
  try {
    allegati = await doc.getAttachments();
  } catch (e) {
    allegati = null;
  }
  await doc.destroy();
  return { pagine, allegati };
}

/* =========================================================================
     LETTURA PDF — 2. interpretazione del layout "foglio di stile"
     Formato riconosciuto: la rappresentazione grafica della fattura
     elettronica con i riquadri "Cedente/prestatore (fornitore)" e
     "Cessionario/committente (cliente)", la tabella "Tipologia documento",
     le linee di dettaglio e il blocco "RIEPILOGHI IVA E TOTALI".
     Qualunque altro formato viene rifiutato con un motivo esplicito:
     meglio un PDF scartato che un dato inventato.
     ========================================================================= */

/* ---------- numeri, date, testo ---------- */
function pdfNumero(s) {
  if (s == null) return null;
  let t = String(s).replace(/−/g, '-').replace(/[€\s]/g, '').replace(/EUR$/i, '');
  const m = /^\(?([-+]?)(\d[\d.,']*)\)?$/.exec(t);
  if (!m) return null;
  let n = m[2].replace(/'/g, '');
  const neg = m[1] === '-' || /^\(.*\)$/.test(t);
  const uv = n.lastIndexOf(','),
    up = n.lastIndexOf('.');
  if (uv >= 0 && up >= 0) {
    n = uv > up ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '');
  } else if (uv >= 0) {
    n = n.replace(',', '.');
  } else if (up >= 0 && /^\d{1,3}(\.\d{3})+$/.test(n)) {
    n = n.replace(/\./g, '');
  }
  const v = parseFloat(n);
  return isNaN(v) ? null : neg ? -v : v;
}

/* il primo numero contenuto in un testo, escluse le percentuali */
function pdfPrimoNumero(s) {
  const t = String(s || '');
  const re = /\(?[-−+]?\d[\d.,]*\)?/g;
  let m;
  while ((m = re.exec(t)) !== null) {
    if (/^\s*%/.test(t.slice(m.index + m[0].length))) continue;
    const v = pdfNumero(m[0].replace(/[.,]$/, ''));
    if (v != null) return v;
  }
  return null;
}

function pdfData(s) {
  const m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(String(s || ''));
  if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  const n = /(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return n ? n[0] : '';
}

const pdfNorm = s =>
  String(s || '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/* ---------- 1. righe di testo ricostruite ---------- */
function pdfUnici(v, tol) {
  v.sort((a, b) => a - b);
  const out = [];
  for (const x of v) if (!out.length || x - out[out.length - 1] > tol) out.push(x);
  return out;
}

/* larghezza relativa stimata di un carattere, per localizzare uno spazio dentro un frammento */
const pdfPesoCar = ch => (/\s/.test(ch) ? 0.5 : /[.,:;'il|!1]/.test(ch) ? 0.45 : /[mwMW]/.test(ch) ? 1.4 : 1);

/* pdf.js a volte fonde in un solo frammento testi di celle adiacenti:
     si spezza sullo spazio più vicino a ciascun filetto verticale che lo attraversa */
function pdfSpezza(i, pg) {
  const yc = i.y - 0.32 * i.h;
  const tagli = pg.vr
    .filter(v => v.y0 - 1 <= yc && yc <= v.y1 + 1 && v.x > i.x0 + 1 && v.x < i.x1 - 1)
    .map(v => v.x)
    .sort((a, b) => a - b);
  if (!tagli.length || !/\s/.test(i.s.trim())) return [i];
  const pesi = Array.from(i.s).map(pdfPesoCar);
  const tot = pesi.reduce((a, b) => a + b, 0);
  const xDi = k => i.x0 + ((i.x1 - i.x0) * pesi.slice(0, k).reduce((a, b) => a + b, 0)) / tot;
  const tagliIdx = [];
  tagli.forEach(x => {
    let best = -1,
      bd = Infinity;
    Array.from(i.s).forEach((ch, k) => {
      if (!/\s/.test(ch)) return;
      const d = Math.abs(xDi(k) + (xDi(k + 1) - xDi(k)) / 2 - x);
      if (d < bd) {
        bd = d;
        best = k;
      }
    });
    if (best > 0 && tagliIdx.indexOf(best) < 0) tagliIdx.push(best);
  });
  tagliIdx.sort((a, b) => a - b);
  const out = [];
  let da = 0;
  tagliIdx.concat([i.s.length]).forEach(k => {
    const s = i.s.slice(da, k);
    if (s.trim()) out.push(Object.assign({}, i, { s, x0: xDi(da), x1: xDi(k) }));
    da = k + 1;
  });
  return out.length ? out : [i];
}

export function pdfRighe(pagine) {
  const out = [];
  pagine.forEach((pg, p) => {
    const it = [].concat
      .apply(
        [],
        pg.items.map(i => pdfSpezza(i, pg)),
      )
      .sort((a, b) => a.y - b.y || a.x0 - b.x0);
    const gruppi = [];
    for (const i of it) {
      const g = gruppi.length ? gruppi[gruppi.length - 1] : null;
      if (g && Math.abs(i.y - g.y) <= 0.45 * Math.min(i.h, g.h)) g.items.push(i);
      else gruppi.push({ y: i.y, h: i.h, items: [i] });
    }
    for (const g of gruppi) {
      g.items.sort((a, b) => a.x0 - b.x0);
      const yc = g.y - 0.32 * g.h;
      /* un filetto verticale fra due frammenti li separa sempre: sono celle diverse */
      const tagli = pdfUnici(
        pg.vr.filter(v => v.y0 - 1 <= yc && yc <= v.y1 + 1).map(v => v.x),
        1.6,
      );
      const pezzi = [];
      for (const i of g.items) {
        const u = pezzi.length ? pezzi[pezzi.length - 1] : null;
        const gap = u ? i.x0 - u.x1 : Infinity;
        const lo = u ? Math.min(u.x1, i.x0) - 0.8 : 0,
          hi = u ? Math.max(u.x1, i.x0) + 0.8 : 0;
        const taglio = u && tagli.some(x => x >= lo && x <= hi);
        if (u && gap < 0.3 * i.h && !taglio) {
          u.s += (gap > 0.12 * i.h && !/\s$/.test(u.s) && !/^\s/.test(i.s) ? ' ' : '') + i.s;
          u.x1 = Math.max(u.x1, i.x1);
        } else pezzi.push({ s: i.s, x0: i.x0, x1: i.x1, h: i.h });
      }
      pezzi.forEach(z => {
        z.s = z.s.replace(/\s+/g, ' ').trim();
        z.cx = (z.x0 + z.x1) / 2;
      });
      const h = Math.max.apply(
        null,
        g.items.map(i => i.h),
      );
      const pz = pezzi.filter(z => z.s);
      out.push({
        p,
        y: g.y,
        h,
        yc: g.y - 0.32 * h,
        pezzi: pz,
        x0: Math.min.apply(
          null,
          pz.map(z => z.x0),
        ),
        x1: Math.max.apply(
          null,
          pz.map(z => z.x1),
        ),
        testo: pz.map(z => z.s).join(' '),
      });
    }
  });
  /* numeri di pagina e diciture a piè di pagina non fanno parte del documento */
  return out.filter(r => r.testo && !/^(pag\.?|pagina)\s*\d+\s*(di|\/)\s*\d+$/i.test(r.testo) && !/^rappresentazione grafica di /i.test(r.testo));
}

/* ---------- 2. bande: righe di testo comprese fra gli stessi filetti ---------- */
function pdfOrizzontali(pg, cx) {
  return pdfUnici(
    pg.hr.filter(r => r.x0 - 1 <= cx && cx <= r.x1 + 1).map(r => r.y),
    1.6,
  );
}

function pdfIndiceBanda(ys, yc) {
  let k = 0;
  while (k < ys.length && ys[k] < yc) k++;
  return k;
}

function pdfBanda(pagine, r, cx) {
  return r.p * 1000 + pdfIndiceBanda(pdfOrizzontali(pagine[r.p], cx), r.yc);
}

/* etichette: frammenti impilati in verticale (intestazioni andate a capo) */
function pdfEtichette(righe) {
  const cl = [];
  righe.forEach(r =>
    r.pezzi.forEach(z => {
      const c = cl.find(
        c2 =>
          c2.righe.indexOf(r) < 0 &&
          z.x0 < c2.x1 + 0.3 * z.h &&
          z.x1 > c2.x0 - 0.3 * z.h &&
          Math.abs(z.cx - c2.cx) < Math.max(z.x1 - z.x0, c2.x1 - c2.x0) * 0.75 + 2,
      );
      if (c) {
        c.parti.push(z.s);
        c.righe.push(r);
        c.x0 = Math.min(c.x0, z.x0);
        c.x1 = Math.max(c.x1, z.x1);
      } else cl.push({ parti: [z.s], righe: [r], x0: z.x0, x1: z.x1, cx: z.cx });
    }),
  );
  return cl.sort((a, b) => a.x0 - b.x0).map(c => pdfNorm(c.parti.join(' ')));
}

const PDF_PAROLE_TESTA =
  /^(magg\.?|accessorie|emittente|unitario|totale|imponibile|imposta|documento|articolo|normativi|pagamento|destinatario|invio|trasmittente|ritenuta|cassa|acconto|d'acconto)$/i;

/* gruppi: righe consecutive nella stessa banda. Senza filetti, una riga di
     sole parole d'intestazione si unisce all'intestazione che la precede. */
export function pdfGruppi(pagine, righe) {
  const out = [];
  righe.forEach((r, i) => {
    const g = out.length ? out[out.length - 1] : null;
    if (g && g.p === r.p) {
      const ys = pdfOrizzontali(pagine[r.p], g.cx);
      const ultima = g.righe[g.righe.length - 1];
      if (ys.length && pdfIndiceBanda(ys, g.righe[0].yc) === pdfIndiceBanda(ys, r.yc) && r.y - ultima.y < 3 * Math.max(r.h, ultima.h)) {
        g.righe.push(r);
        g.i1 = i + 1;
        return;
      }
      if (!ys.length && g.righe.length < 3 && r.y - ultima.y < 1.6 * ultima.h && r.pezzi.every(z => PDF_PAROLE_TESTA.test(z.s))) {
        g.righe.push(r);
        g.i1 = i + 1;
        return;
      }
    }
    out.push({ p: r.p, cx: (r.x0 + r.x1) / 2, righe: [r], i0: i, i1: i + 1 });
  });
  out.forEach(g => {
    g.etichette = pdfEtichette(g.righe);
    g.tipo = pdfTipoGruppo(g);
  });
  return out;
}

/* ---------- 3. riconoscimento delle intestazioni di tabella ---------- */
const PDF_TABELLE = [
  { k: 'doc', t: n => n.indexOf('tipologia documento') >= 0 && n.indexOf('numero documento') >= 0 },
  { k: 'righe', t: n => n.indexOf('descrizione') >= 0 && (n.indexOf('prezzo totale') >= 0 || n.indexOf('quantita') >= 0) },
  { k: 'titriep', t: n => /^riepiloghi iva( e totali)?$/.test(n) },
  { k: 'riep', t: n => n.indexOf('totale imponibile') >= 0 || (n.indexOf('esigibilita') >= 0 && n.indexOf('imposta') >= 0) },
  { k: 'tot', t: n => n.indexOf('totale documento') >= 0 },
  { k: 'cassarit', t: n => n.indexOf('contributo cassa') >= 0 && /ritenuta d'? ?acconto/.test(n) },
  /* titoli di sezione su una riga a sé (foglio di stile dell'Agenzia) */
  { k: 'titolo', t: n => /^dati (ritenuta d'? ?acconto|cassa previdenziale)$|^allegati:?$/.test(n) },
  { k: 'ritenuta', t: n => /tipo ritenuta|aliquota ritenuta/.test(n) && n.indexOf('importo') >= 0 },
  { k: 'cassa', t: n => n.indexOf('tipo cassa') >= 0 || (/% ?contr/.test(n) && n.indexOf('imponibile') >= 0) },
  { k: 'causale', t: n => n === 'causale' },
  {
    k: 'altro',
    t: n =>
      /identificativo trasmittente|documenti correlati|modalita pagamento|causale trasporto|peso lordo|indirizzo di resa|data immatricolazione|fattura rettificata|^allegato .*formato/.test(
        n,
      ),
  },
];

function pdfTipoGruppo(g) {
  /* un'intestazione è corta e non contiene importi */
  if (g.righe.length > 4) return null;
  if (g.etichette.some(e => /^[-+]?[\d.,]+%?$/.test(e) || e.split(' ').length > 8)) return null;
  const n = g.etichette.join(' ');
  for (const t of PDF_TABELLE) if (t.t(n)) return t.k;
  return null;
}

/* ---------- 4. colonne e celle ---------- */
function pdfColonne(pagine, testa, regole) {
  const pg = pagine[testa.p];
  const yc = testa.righe[0].yc;
  const xs = pdfUnici(
    pg.vr.filter(v => v.y0 - 1 <= yc && yc <= v.y1 + 1).map(v => v.x),
    1.6,
  );
  const pezzi = [];
  testa.righe.forEach(r => r.pezzi.forEach(z => pezzi.push(z)));
  let col = [];
  if (xs.length >= 2) {
    for (let i = 0; i < xs.length - 1; i++) {
      const dentro = pezzi.filter(z => z.cx > xs[i] && z.cx < xs[i + 1]);
      if (!dentro.length) continue;
      col.push({
        x0: xs[i],
        x1: xs[i + 1],
        label: pdfNorm(pdfEtichette(testa.righe.map(r => Object.assign({}, r, { pezzi: r.pezzi.filter(z => dentro.indexOf(z) >= 0) }))).join(' ')),
      });
    }
  }
  if (col.length < 2) {
    /* senza filetti verticali: confini a metà fra le etichette */
    const cl = [];
    const et = pdfEtichette(testa.righe);
    testa.righe.forEach(r => r.pezzi.forEach(z => cl.push(z)));
    const centri = [];
    et.forEach(e => {
      const zs = cl.filter(z => e.indexOf(pdfNorm(z.s)) >= 0);
      const cx = zs.length ? zs.reduce((s, z) => s + z.cx, 0) / zs.length : 0;
      centri.push({ e, cx });
    });
    centri.sort((a, b) => a.cx - b.cx);
    col = centri.map((c, i) => ({
      x0: i ? (centri[i - 1].cx + c.cx) / 2 : -1e9,
      x1: i < centri.length - 1 ? (c.cx + centri[i + 1].cx) / 2 : 1e9,
      label: c.e,
    }));
  }
  col.forEach(c => {
    const r = regole.find(x => x[1].test(c.label));
    c.k = r ? r[0] : null;
  });
  return col;
}

/* un frammento va nella colonna con cui si sovrappone di più */
function pdfCelle(r, col) {
  const c = {};
  r.pezzi.forEach(z => {
    let best = null,
      bv = 0;
    col.forEach(k => {
      const ov = Math.min(z.x1, k.x1) - Math.max(z.x0, k.x0);
      if (ov > bv) {
        bv = ov;
        best = k;
      }
    });
    if (!best) best = col.find(k => z.cx >= k.x0 && z.cx <= k.x1);
    if (!best || !best.k) return;
    c[best.k] = c[best.k] ? c[best.k] + ' ' + z.s : z.s;
  });
  return c;
}

/* righe di una tabella: una banda fra due filetti è una riga; dentro una
     banda con più importi (tabelle senza filetti fra le righe) ogni riga di
     testo va all'ultimo importo che la precede, come nelle celle allineate in alto */
function pdfRaggruppa(pagine, dati, col, chiaveAncora, colRif) {
  const cx = (colRif.x0 + colRif.x1) / 2;
  const bande = [];
  for (const r of dati) {
    const b = pdfBanda(pagine, r, isFinite(cx) ? cx : r.x0);
    if (!bande.length || bande[bande.length - 1].b !== b) bande.push({ b, righe: [] });
    bande[bande.length - 1].righe.push(r);
  }
  const out = [];
  for (const banda of bande) {
    const celle = banda.righe.map(r => ({ r, c: pdfCelle(r, col) }));
    const ancore = celle.filter(x => pdfNumero(x.c[chiaveAncora]) != null);
    if (!ancore.length) {
      if (out.length) out[out.length - 1].linee.push(...celle);
      continue;
    }
    if (ancore.length === 1) {
      out.push({ ancora: ancore[0], linee: celle });
      continue;
    }
    const gruppi = ancore.map(a => ({ ancora: a, linee: [] }));
    celle.forEach(x => {
      let g = gruppi[0];
      for (const c of gruppi) if (c.ancora.r.y <= x.r.y + 0.3 * x.r.h) g = c;
      g.linee.push(x);
    });
    out.push(...gruppi);
  }
  out.forEach(g => g.linee.sort((a, b) => a.r.p - b.r.p || a.r.y - b.r.y));
  return out;
}

/* ---------- 5. riquadri anagrafici ---------- */
const PDF_ETICHETTE = [
  'Identificativo fiscale ai fini IVA',
  'Codice fiscale',
  'Denominazione',
  'Cognome nome',
  'Codice EORI',
  'Regime fiscale',
  'Albo professionale',
  'Indirizzo',
  'Comune',
  'Provincia',
  'Cap',
  'Nazione',
  'Stabile organizzazione',
  'Iscrizione REA',
  'Rappresentante fiscale',
  'Telefono',
  'Fax',
  'E-mail',
  'Email',
  'Riferimento amministrazione',
  'Partita IVA',
  'Cognome',
  'Nome',
  'Titolo',
];

const PDF_RE_ETICH = new RegExp('(^|\\s)(' + PDF_ETICHETTE.map(e => e.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')).join('|') + ')\\s*:', 'gi');

function pdfCampi(linee) {
  const sezioni = { principale: {} };
  let sez = 'principale',
    ultimo = null;
  for (const t of linee) {
    if (/^(terzo intermediario|rappresentante fiscale|soggetto emittente)( o soggetto emittente)?\s*$/i.test(t)) {
      sez = 'altro';
      sezioni[sez] = sezioni[sez] || {};
      ultimo = null;
      continue;
    }
    const pos = [];
    PDF_RE_ETICH.lastIndex = 0;
    let m;
    while ((m = PDF_RE_ETICH.exec(t)) !== null) pos.push({ i: m.index + m[1].length, l: m[2], fine: m.index + m[0].length });
    if (!pos.length) {
      if (ultimo) sezioni[sez][ultimo] += ' ' + t;
      continue;
    }
    pos.forEach((x, j) => {
      const v = t.slice(x.fine, j < pos.length - 1 ? pos[j + 1].i : t.length).trim();
      const k = pdfNorm(x.l);
      sezioni[sez][k] = sezioni[sez][k] ? sezioni[sez][k] + ' ' + v : v;
      ultimo = k;
    });
  }
  return sezioni.principale;
}

function pdfAnagrafica(c) {
  const piva = (c['identificativo fiscale ai fini iva'] || c['partita iva'] || '').replace(/\s+/g, '');
  const persona = !c.denominazione && !!(c['cognome nome'] || c.cognome || c.nome);
  const nome = (c.denominazione || c['cognome nome'] || [c.titolo, c.nome, c.cognome].filter(Boolean).join(' ') || '').trim();
  const prov = (c.provincia || '').trim(),
    cap = (c.cap || '').trim(),
    naz = (c.nazione || '').trim();
  return {
    nome: nome || '(anagrafica assente)',
    persona,
    piva,
    pivaRaw: piva.replace(/^[A-Z]{2}(?=\d)/, ''),
    cf: (c['codice fiscale'] || '').replace(/\s+/g, ''),
    eori: c['codice eori'] || '',
    regime: ((c['regime fiscale'] || '').match(/RF\d{2}/) || [''])[0],
    albo: c['albo professionale'] || '',
    via: c.indirizzo || '',
    comune: c.comune || '',
    prov,
    cap,
    nazAll: naz,
    naz: naz && naz !== 'IT' ? naz : '',
    citta: [cap, c.comune || '', prov ? '(' + prov + ')' : ''].filter(Boolean).join(' '),
    indirizzo: [c.indirizzo, [cap, c.comune, prov ? '(' + prov + ')' : ''].filter(Boolean).join(' '), naz].filter(Boolean).join(' — '),
    stabile: c['stabile organizzazione'] || '',
    rappr: c['rappresentante fiscale'] || '',
    rea: c['iscrizione rea'] || '',
    reaCap: '',
    reaSocio: '',
    reaLiq: '',
    tel: c.telefono || '',
    fax: c.fax || '',
    mail: c.email || c['e-mail'] || '',
    rifAmm: c['riferimento amministrazione'] || '',
  };
}

/* righe da..a escluse le intestazioni: i due riquadri affiancati (o impilati) */
function pdfRiquadri(righe, da, a) {
  const i = righe.findIndex((r, j) => j >= da && j < a && /cedente\s*\/\s*prestatore/i.test(r.testo));
  if (i < 0) return null;
  const rCed = righe[i];
  let xSplit = null,
    jCess = -1;
  for (let j = i; j < a; j++) {
    const z = righe[j].pezzi.find(x => /cessionario\s*\/\s*committente/i.test(x.s));
    if (z) {
      jCess = j;
      if (Math.abs(righe[j].y - rCed.y) < rCed.h) xSplit = z.x0 - 2;
      break;
    }
  }
  const sx = [],
    dx = [];
  for (let j = i + 1; j < a; j++) {
    const r = righe[j];
    if (xSplit != null) {
      const s = r.pezzi
        .filter(z => z.cx < xSplit)
        .map(z => z.s)
        .join(' ');
      const d = r.pezzi
        .filter(z => z.cx >= xSplit)
        .map(z => z.s)
        .join(' ');
      if (s) sx.push(s);
      if (d) dx.push(d);
    } else if (j === jCess) continue;
    else (jCess > 0 && j > jCess ? dx : sx).push(r.testo);
  }
  return { cedente: pdfAnagrafica(pdfCampi(sx)), cessionario: pdfAnagrafica(pdfCampi(dx)) };
}

/* ---------- 6. tabelle: regole delle colonne ---------- */
const PDF_REG = {
  doc: [
    ['tipo', /tipologia/],
    ['art73', /art\.? ?73/],
    ['numero', /numero/],
    ['data', /^data/],
    ['divisa', /divisa/],
    ['dest', /destinatario/],
  ],
  righe: [
    ['cod', /cod/],
    ['desc', /descrizione/],
    ['qta', /quantit|q\.?t/],
    ['prezzo', /prezzo unit/],
    ['um', /^u\.? ?m\.?$/],
    ['sconto', /sconto|magg/],
    ['iva', /iva|aliquota/],
    ['tot', /prezzo totale|importo|totale/],
  ],
  riep: [
    ['esig', /esigibil|riferiment/],
    ['iva', /%? ?iva|aliquota/],
    ['spese', /spese/],
    ['arr', /^arr/],
    ['imp', /imponibile/],
    ['imposta', /imposta/],
  ],
  tot: [
    ['bollo', /bollo/],
    ['sconto', /sconto|magg/],
    ['arr', /^arr/],
    ['totale', /totale documento/],
  ],
  cassarit: [
    ['cassa', /cassa/],
    ['rit', /ritenuta/],
  ],
  ritenuta: [
    ['tipo', /tipo ritenuta|dati ritenuta/],
    ['aliq', /aliquota/],
    ['importo', /importo/],
    ['causale', /causale/],
  ],
  cassa: [
    ['tipo', /tipo cassa|dati cassa/],
    ['aliq', /^aliq|^%? ?contr\.?$/],
    ['imponibile', /imponibile/],
    ['importo', /^importo$|contributo cassa/],
    ['iva', /iva/],
    ['rit', /ritenuta/],
  ],
  causale: [['testo', /causale/]],
};

/* una tabella = gruppo d'intestazione + gruppi di dati fino alla prossima intestazione */
function pdfTabella(pagine, gruppi, gi, fine) {
  const testa = gruppi[gi];
  const k = testa.tipo;
  const col = pdfColonne(pagine, testa, PDF_REG[k]);
  const dati = [];
  let j = gi + 1;
  while (j < fine) {
    const t = gruppi[j].tipo;
    if (t) {
      /* intestazione ripetuta su una nuova pagina: la tabella prosegue */
      if (t === k && gruppi[j].p !== testa.p && k === 'righe') {
        j++;
        continue;
      }
      break;
    }
    dati.push(...gruppi[j].righe);
    j++;
  }
  return { k, col, dati, fine: j };
}

function pdfUnisci(dati, col) {
  const c = {};
  dati.forEach(r => {
    const x = pdfCelle(r, col);
    for (const z in x) c[z] = c[z] ? c[z] + ' ' + x[z] : x[z];
  });
  return c;
}

/* ---------- 7. dalle tabelle al modello dati ---------- */
function pdfIva(s) {
  const t = String(s || '').trim();
  const n = /\bN\d(\.\d)?\b/.exec(t);
  if (n) return { natura: n[0], iva: 0 };
  return { natura: '', iva: pdfNumero(t.replace('%', '')) };
}

/* la cella può andare a capo: si ricompone il testo e lo si divide su ogni SC/MG */
function pdfSconti(linee) {
  const t = linee.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (!t) return [];
  const parti = /\b(SC|MG)\b/.test(t)
    ? t
        .split(/(?=\b(?:SC|MG)\b)/)
        .map(x => x.trim())
        .filter(Boolean)
    : [t];
  return parti
    .map(p => {
      const tipo = (/\b(SC|MG)\b/.exec(p) || [])[1] || (/magg|\+/i.test(p) ? 'MG' : 'SC');
      const perc = /([\d.,]+)\s*%/.exec(p);
      const resto = p.replace(/([\d.,]+)\s*%/, '').replace(/\b(SC|MG)\b/g, '');
      const imp = /(\d[\d.,]*)/.exec(resto);
      return { tipo, perc: perc ? pdfNumero(perc[1]) : null, importo: imp ? pdfNumero(imp[1]) : null };
    })
    .filter(x => x.perc != null || x.importo != null);
}

const PDF_EXTRA = /^(Tipo cessione\/prestazione:|Soggetta a ritenuta|Periodo:|Rif\. amministrazione:|Dati gestionali:)/;

function pdfRigaDettaglio(g, n) {
  const c = g.ancora.c;
  const desc = [],
    extra = [];
  let inExtra = false;
  g.linee.forEach(x => {
    const t = (x.c.desc || '').trim();
    if (!t) return;
    if (PDF_EXTRA.test(t)) inExtra = true;
    (inExtra ? extra : desc).push(t);
  });
  const l = {
    n: String(n),
    tipo: '',
    codici: [],
    desc: desc.join(' '),
    qta: null,
    um: '',
    dal: '',
    al: '',
    prezzo: null,
    sconti: [],
    totale: pdfNumero(c.tot),
    iva: null,
    ritenuta: '',
    natura: '',
    rifAmm: '',
    gestionali: [],
  };
  /* un codice andato a capo si ricompone: le parti di sole cifre si uniscono senza spazio */
  const cod = g.linee.map(x => (x.c.cod || '').trim()).filter(Boolean);
  if (cod.length) l.codici.push({ t: '', v: cod.reduce((a, b) => a + (/\d$/.test(a) && /^\d+$/.test(b) ? '' : ' ') + b) });
  const prima = k => {
    const v = g.linee.map(x => x.c[k]).find(Boolean);
    return v == null ? null : v;
  };
  l.qta = prima('qta') != null ? pdfNumero(prima('qta')) : null;
  l.prezzo = prima('prezzo') != null ? pdfNumero(prima('prezzo')) : null;
  l.um = (prima('um') || '').trim();
  l.sconti = pdfSconti(g.linee.map(x => x.c.sconto).filter(Boolean));
  const iv = pdfIva(prima('iva'));
  l.iva = iv.iva;
  l.natura = iv.natura;
  extra.forEach(t => {
    let m;
    if ((m = /^Tipo cessione\/prestazione:\s*(\S+)/.exec(t))) l.tipo = m[1];
    else if (/^Soggetta a ritenuta/.test(t)) l.ritenuta = 'SI';
    else if ((m = /^Periodo:\s*(\S+)(?:\s*[–-]\s*(\S+))?/.exec(t))) {
      l.dal = pdfData(m[1]);
      l.al = pdfData(m[2]);
    } else if ((m = /^Rif\. amministrazione:\s*(.+)$/.exec(t))) l.rifAmm = m[1];
    else if ((m = /^Dati gestionali:\s*(.+)$/.exec(t))) l.gestionali.push({ t: m[1], rt: '', rn: '', rd: '' });
  });
  return l;
}

/* esigibilità in testa alla cella, il resto è il riferimento normativo */
const PDF_ESIG =
  /^(esigib\.?\s*non\s*dich\.?\s*\(\s*si\s*presume\s*immediata\s*\)|[IDS]\s*\(\s*(esigibilit[aà]\s*(immediata|differita)|scissione\s*dei\s*pagamenti)\s*\)|immediata|differita|scissione\s*dei\s*pagamenti)\s*/i;

function pdfEsigibilita(t) {
  const m = PDF_ESIG.exec(t);
  if (!m) return { esig: '', norma: t.trim() };
  const n = pdfNorm(m[1]);
  const esig = /non dich|presume/.test(n) ? '' : /scission/.test(n) ? 'S' : /differit/.test(n) ? 'D' : 'I';
  return { esig, norma: t.slice(m[0].length).trim() };
}

function pdfDocumento(pagine, gruppi, da, a, base) {
  const inv = Object.assign(
    {
      semplificata: false,
      trasm: { destinatario: '', pec: '', idPaese: '', idCodice: '', progressivo: '', formato: '', tel: '', mail: '' },
      rappr: null,
      terzo: null,
      emittente: '',
      tipo: '',
      divisa: 'EUR',
      data: '',
      numero: '',
      totale: null,
      arrotondamento: null,
      art73: '',
      causali: [],
      ritenute: [],
      bollo: null,
      casse: [],
      scontiDoc: [],
      ordini: [],
      contratti: [],
      convenzioni: [],
      ricezioni: [],
      collegate: [],
      ddt: [],
      sal: [],
      principale: null,
      veicoli: null,
      rettifica: null,
      trasporto: null,
      righe: [],
      riepiloghi: [],
      pagamenti: [],
      allegati: [],
    },
    base,
  );
  let ritTot = null;
  let gi = da;
  while (gi < a) {
    const k = gruppi[gi].tipo;
    if (!k || k === 'titriep' || k === 'altro' || !PDF_REG[k]) {
      gi++;
      continue;
    }
    const tb = pdfTabella(pagine, gruppi, gi, a);
    const col = tb.col;
    if (k === 'doc') {
      const c = pdfUnisci(tb.dati, col);
      inv.tipo = ((c.tipo || '').match(/TD\d{2}/) || [''])[0];
      inv.numero = (c.numero || '').trim();
      inv.data = pdfData(c.data);
      inv.art73 = (c.art73 || '').trim();
      if (c.divisa) inv.divisa = c.divisa.trim();
      inv.trasm.destinatario = (c.dest || '').trim();
    } else if (k === 'righe') {
      const rif = col.find(c => c.k === 'desc') || col[0];
      if (rif) pdfRaggruppa(pagine, tb.dati, col, 'tot', rif).forEach(g => inv.righe.push(pdfRigaDettaglio(g, inv.righe.length + 1)));
    } else if (k === 'riep') {
      const rif = col.find(c => c.k === 'esig') || col[0];
      if (rif)
        pdfRaggruppa(pagine, tb.dati, col, 'imp', rif).forEach(g => {
          const c = g.ancora.c;
          const e = pdfEsigibilita(
            g.linee
              .map(x => (x.c.esig || '').trim())
              .filter(Boolean)
              .join(' '),
          );
          const iv = pdfIva(g.linee.map(x => x.c.iva).find(Boolean));
          inv.riepiloghi.push({
            iva: iv.iva,
            natura: iv.natura,
            spese: c.spese ? pdfNumero(c.spese) : null,
            arrot: c.arr ? pdfNumero(c.arr) : null,
            imponibile: pdfNumero(c.imp),
            imposta: pdfPrimoNumero(c.imposta) || 0,
            esigibilita: e.esig,
            norma: e.norma,
          });
        });
    } else if (k === 'tot') {
      const c = pdfUnisci(tb.dati, col);
      inv.totale = pdfPrimoNumero(c.totale);
      const b = pdfPrimoNumero(c.bollo),
        virt = /virtuale\s*(SI|NO)/i.exec(c.bollo || '');
      if (b != null || virt) inv.bollo = { importo: b, virtuale: virt ? virt[1].toUpperCase() : '' };
      if (c.arr) inv.arrotondamento = pdfNumero(c.arr);
    } else if (k === 'cassarit') {
      const v = pdfPrimoNumero(pdfUnisci(tb.dati, col).rit);
      if (v != null) ritTot = v;
    } else if (k === 'ritenuta') {
      const rif = col.find(c => c.k === 'importo') || col[0];
      if (rif)
        pdfRaggruppa(pagine, tb.dati, col, 'importo', rif).forEach(g => {
          const c = g.ancora.c;
          const testo = g.linee.map(x => x.r.testo).join(' ');
          inv.ritenute.push({
            tipo: (testo.match(/RT\d{2}/) || [''])[0],
            aliquota: pdfPrimoNumero(c.aliq),
            importo: pdfNumero(c.importo),
            causale: ((c.causale || '').trim().match(/^[A-Z0-9]{1,2}\b/) || [(c.causale || '').trim()])[0],
          });
        });
    } else if (k === 'cassa') {
      const rif = col.find(c => c.k === 'importo') || col[0];
      if (rif)
        pdfRaggruppa(pagine, tb.dati, col, 'importo', rif).forEach(g => {
          const c = g.ancora.c;
          const testo = g.linee.map(x => x.r.testo).join(' ');
          inv.casse.push({
            tipo: (testo.match(/TC\d{2}/) || [''])[0],
            aliquota: pdfPrimoNumero(c.aliq),
            imponibile: pdfPrimoNumero(c.imponibile),
            importo: pdfNumero(c.importo),
            iva: pdfPrimoNumero(c.iva),
            ritenuta: /\bSI\b/i.test(c.rit || '') ? 'SI' : '',
            natura: '',
            rifAmm: '',
          });
        });
    } else if (k === 'causale') {
      const t = tb.dati
        .map(r => r.testo)
        .join(' ')
        .trim();
      if (t) inv.causali.push(t);
    }
    gi = Math.max(tb.fine, gi + 1);
  }
  if (!inv.ritenute.length && ritTot) inv.ritenute.push({ tipo: '', aliquota: null, importo: ritTot, causale: '' });
  /* metodo di pagamento: il codice MPxx seguito dal suo nome («MP05 Bonifico»), come lo stampa ogni foglio di stile;
       un codice da solo non basta (potrebbe essere un codice articolo) */
  const mp = [];
  for (let j = da; j < a; j++)
    (gruppi[j].righe || []).forEach(r => {
      const t = String(r.testo || ''),
        re = /\bMP(0[1-9]|1\d|2[0-3])\b\s*[\u2014\u2013:\-]?\s*([A-Za-zÀ-ÿ]+)/g;
      let m;
      while ((m = re.exec(t))) {
        const k = 'MP' + m[1],
          nome = T_PAG[k];
        if (nome && nome.split(' ')[0].toLowerCase() === m[2].toLowerCase() && !mp.includes(k)) mp.push(k);
      }
    });
  if (mp.length) inv.pagamenti = [{ condizioni: '', dettagli: mp.map(k => ({ modalita: k, importo: null, daPdf: true })) }];
  return inv;
}

/* ---------- 8. controlli di coerenza sul risultato ---------- */
export function pdfVerifica(inv) {
  const avvisi = [];
  const tol = 0.02;
  if (!inv.numero) avvisi.push('numero documento non trovato');
  if (!inv.data) avvisi.push('data non trovata');
  if (!inv.cedente || inv.cedente.nome === '(anagrafica assente)') avvisi.push('cedente non trovato');
  if (!inv.cessionario || inv.cessionario.nome === '(anagrafica assente)') avvisi.push('cessionario non trovato');
  if (!inv.righe.length) avvisi.push('nessuna riga di dettaglio letta');
  if (inv.totale == null) avvisi.push('totale documento non trovato');
  inv.righe.forEach(l => {
    if (l.totale == null) {
      avvisi.push('riga ' + l.n + ': importo non leggibile');
      return;
    }
    if (l.qta != null && l.prezzo != null && !l.sconti.length && Math.abs(l.qta * l.prezzo - l.totale) > Math.max(0.011, Math.abs(l.totale) * 0.0005))
      avvisi.push('riga ' + l.n + ": quantità × prezzo non corrisponde all'importo");
  });
  const sRighe = inv.righe.reduce((s, l) => s + (l.totale || 0), 0);
  const imp = inv.riepiloghi.reduce((s, r) => s + (r.imponibile || 0), 0);
  const tax = inv.riepiloghi.reduce((s, r) => s + (r.imposta || 0), 0);
  const rit = inv.ritenute.reduce((s, r) => s + (r.importo || 0), 0);
  const bollo = (inv.bollo && inv.bollo.importo) || 0;
  const spese = inv.riepiloghi.reduce((s, r) => s + (r.spese || 0) + (r.arrot || 0), 0);
  const cassa = inv.casse.reduce((s, c) => s + (c.importo || 0), 0);
  if (!inv.riepiloghi.length) avvisi.push('riepilogo IVA non trovato');
  else if (
    inv.righe.length &&
    ![0, bollo, spese, -spese, bollo + spese, cassa, cassa + bollo, cassa + spese].some(d => Math.abs(sRighe + d - imp) <= tol) &&
    Math.abs(sRighe + tax - (inv.totale || 0)) > tol
  )
    avvisi.push('la somma delle righe (' + eur(sRighe) + ") non corrisponde all'imponibile del riepilogo (" + eur(imp) + ')');
  if (inv.totale != null && inv.riepiloghi.length) {
    const lordo = imp + tax,
      arr = inv.arrotondamento || 0;
    const ok = [lordo, lordo - rit, lordo + bollo, lordo - rit + bollo, sRighe + tax, sRighe + tax - rit].some(
      v => Math.abs(v + arr - inv.totale) <= tol || Math.abs(v - inv.totale) <= tol,
    );
    if (!ok) avvisi.push('imponibile più imposta non corrisponde al totale documento' + (rit ? '' : ': se la fattura ha una ritenuta, nel PDF non è stampata'));
  }
  return avvisi;
}

/* ---------- 9. punto d'ingresso ---------- */
export function leggiPdfLayout(pagine, nomeFile) {
  if (!pagine.some(p => p.items.length)) throw new Error('PDF senza testo: probabilmente una scansione, non leggibile senza riconoscimento ottico');
  const righe = pdfRighe(pagine);
  const gruppi = pdfGruppi(pagine, righe);
  const haCed = righe.some(r => /cedente\s*\/\s*prestatore/i.test(r.testo));
  const inizi = [];
  gruppi.forEach((g, i) => {
    if (g.tipo === 'doc') inizi.push(i);
  });
  if (!haCed || !inizi.length) {
    if (righe.some(r => /dati del cedente \/ prestatore/i.test(r.testo)))
      throw new Error('PDF in layout esteso: si leggono solo i PDF nel layout standard del foglio di stile');
    throw new Error('formato non riconosciuto: si leggono i PDF nel layout del foglio di stile della fattura elettronica');
  }
  const out = [];
  inizi.forEach((da, n) => {
    const a = n < inizi.length - 1 ? inizi[n + 1] : gruppi.length;
    /* i riquadri anagrafici sono gli ultimi che precedono il documento */
    const iDoc = gruppi[da].i0;
    let k = -1;
    for (let j = iDoc - 1; j >= 0; j--)
      if (/cedente\s*\/\s*prestatore/i.test(righe[j].testo)) {
        k = j;
        break;
      }
    const ana = k >= 0 ? pdfRiquadri(righe, k, iDoc) : null;
    if (!ana) throw new Error('riquadri del cedente e del cessionario non leggibili');
    /* il documento termina dove iniziano i riquadri del successivo */
    let fine = a;
    for (let j = da + 1; j < a; j++)
      if (gruppi[j].righe.some(r => /cedente\s*\/\s*prestatore/i.test(r.testo))) {
        fine = j;
        break;
      }
    out.push(
      pdfDocumento(pagine, gruppi, da, fine, {
        srcName: nomeFile,
        idx: n,
        tot: inizi.length,
        cedente: ana.cedente,
        cessionario: ana.cessionario,
      }),
    );
  });
  return out;
}
