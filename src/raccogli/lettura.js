import { carica } from '../app/avvio.js';
import { librerie, pdfjsLib } from '../app/librerie.js';
import { scritteDi } from './scritte.js';
/* Evidenzia e raccogli · la pagina come parole che si possono prendere
   La pagina la legge la stessa conversione di «PDF in Word» (docx-out): righe ricomposte in capoversi, elenchi, titoli, colonne in
   ordine di lettura, tabelle con le loro celle, figure. Qui ogni parola tiene il riquadro che ha sulla pagina (q, in punti).
   Modello: { p, w, h, scansione, parole: [{ t, q, bl, sp, b, i, u, ap, segno, cella, dubbio, v }],
              blocchi: [{ tipo: 'par' | 'tit' | 'voce' | 'tabella' | 'figura', a, z, q, … }] }
   sp dice come la parola si lega a quella prima: ' ' spazio, '' attaccata, '-' era divisa in fondo alla riga, '\n' a capo voluto.
   v: scritta in verticale, -1 verso l'alto, 1 verso il basso.
   note: le note a piè di pagina, [{ da, di, a, z }]: le parole del richiamo nel testo e quelle della nota. */
const unione = qs => [Math.min(...qs.map(q => q[0])), Math.min(...qs.map(q => q[1])), Math.max(...qs.map(q => q[2])), Math.max(...qs.map(q => q[3]))];
export const compatta = s =>
  String(s || '')
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();
// il riquadro di una parola: dalla linea di base, così tutte le parole di una riga hanno la stessa altezza
const riquadro = (w, base, size) => [w.x0, base - size * 0.86, w.x1, base + size * 0.26];
const segna = (righe, misura) => {
  for (const r of righe) for (const w of r.words) if (w.x0 != null) w.q ||= riquadro(w, r.base, w.size || r.size || misura || 10);
};
// una riga scritta in verticale → parole con il loro riquadro: lo spazio si divide secondo le lettere
function inVerticale(box, l) {
  const su = box.vert === 'vert270',
    alta = box.size || (l.inkB - l.inkA) * 1.2,
    [x0, x1] = l.base == null ? [l.inkA, l.inkB] : su ? [l.base - alta * 0.86, l.base + alta * 0.26] : [l.base - alta * 0.26, l.base + alta * 0.86],
    lunga = l.len || box.y1 - box.y0,
    passo = lunga / Math.max(1, l.t.length);
  return [...l.t.matchAll(/\S+/g)].map(({ 0: t, index }) => {
    const a = l.start + (su ? -1 : 1) * index * passo,
      z = a + (su ? -1 : 1) * t.length * passo;
    return { t, size: alta, q: [x0, Math.min(a, z), x1, Math.max(a, z)] };
  });
}
const PUNTO_VOCE = /^[•▪■●○◦‣➢]$/;
const NUMERO_VOCE = /^\(?(\d{1,3}|[a-z]|[ivx]{1,5})[.)]$/i;

/* tabelle senza righe disegnate (fogli Excel, estratti conto, prospetti): le colonne sono gli spazi bianchi che restano vuoti quasi
   in ogni riga. righe: liste di riquadri [x0, y0, x1, y1] → dove tagliare, da sinistra a destra */
export function tagliDi(righe) {
  const qs = righe.flat();
  if (righe.length < 2 || !qs.length) return [];
  const x0 = Math.min(...qs.map(q => q[0])),
    x1 = Math.max(...qs.map(q => q[2])),
    alta = qs.map(q => q[3] - q[1]).sort((a, b) => a - b)[qs.length >> 1],
    largo = Math.max(6, alta * 0.8),
    out = [];
  let da = null;
  for (let x = x0; x <= x1; x++) {
    const piene = righe.filter(r => r.some(q => q[0] < x + 1 && q[2] > x)).length;
    if (piene <= righe.length * 0.12) da ??= x;
    else {
      if (da != null && x - da >= largo) out.push((da + x) / 2);
      da = null;
    }
  }
  return out;
}
const colonnaDi = (tagli, q) => tagli.filter(x => (q[0] + q[2]) / 2 > x).length;
// le parole dentro un riquadro della pagina, messe in righe e colonne: [['Mese', 'Importo'], …] o null se non è una tabella
export function griglia(m, [x0, y0, x1, y1]) {
  const dentro = m.parole.filter(w => (w.q[0] + w.q[2]) / 2 > x0 && (w.q[0] + w.q[2]) / 2 < x1 && (w.q[1] + w.q[3]) / 2 > y0 && (w.q[1] + w.q[3]) / 2 < y1),
    righe = [];
  for (const w of dentro.sort((a, b) => a.q[1] + a.q[3] - b.q[1] - b.q[3])) {
    const c = (w.q[1] + w.q[3]) / 2,
      r = righe.at(-1);
    if (r && c - r.c < (w.q[3] - w.q[1]) * 0.5) r.w.push(w);
    else righe.push({ c, w: [w] });
  }
  const tagli = tagliDi(righe.map(r => r.w.map(w => w.q)));
  if (!tagli.length) return null;
  return righe.map(r => {
    const celle = Array.from({ length: tagli.length + 1 }, () => '');
    for (const w of r.w.sort((a, b) => a.q[0] - b.q[0])) {
      const k = colonnaDi(tagli, w.q);
      celle[k] += (celle[k] ? ' ' : '') + w.t;
    }
    return celle;
  });
}
// righe di fila con le stesse colonne → un blocco tabella solo
function senzaBordi(parole, blocchi) {
  const pezzi = b => {
    if (b.tipo !== 'par' && b.tipo !== 'tit') return 0;
    let n = 1;
    for (let i = b.a + 1; i <= b.z; i++) {
      const p = parole[i - 1].q,
        q = parole[i].q;
      if (Math.abs(p[1] + p[3] - q[1] - q[3]) > q[3] - q[1]) return 0; // più righe di testo: non è una riga di tabella
      if (q[0] - p[2] > (q[3] - q[1]) * 0.9) n++;
    }
    return n;
  };
  for (let k = 0; k < blocchi.length; k++) {
    let f = k;
    const alta = b => b.q[3] - b.q[1];
    while (
      f < blocchi.length &&
      blocchi[f].a != null &&
      pezzi(blocchi[f]) >= 2 &&
      (f === k || (blocchi[f].q[1] - blocchi[f - 1].q[3] < alta(blocchi[f]) * 1.6 && blocchi[f].q[1] > blocchi[f - 1].q[1]))
    )
      f++;
    if (f - k < 3) continue;
    // l'intestazione, spesso con spazi più stretti o un po' staccata: una riga sola che cade in almeno due colonne
    let da = k;
    const testa = blocchi[k - 1];
    if (testa?.a != null && /par|tit/.test(testa.tipo) && pezzi(testa) && blocchi[k].q[1] - testa.q[3] < alta(testa) * 2.2) {
      const tg = tagliDi(blocchi.slice(k, f).map(b => parole.slice(b.a, b.z + 1).map(w => w.q))),
        sue = parole.slice(testa.a, testa.z + 1);
      if (new Set(sue.map(w => colonnaDi(tg, w.q))).size === tg.length + 1 && !sue.some(w => tg.some(x => w.q[0] < x - 1 && w.q[2] > x + 1))) da--;
    }
    const gruppo = blocchi.slice(da, f),
      righe = gruppo.map(b => parole.slice(b.a, b.z + 1)),
      tagli = tagliDi(righe.map(r => r.map(w => w.q)));
    // le colonne devono reggere davvero: quasi ogni riga ne riempie almeno due
    if (!tagli.length || righe.filter(r => new Set(r.map(w => colonnaDi(tagli, w.q))).size >= 2).length < righe.length * 0.8) continue;
    // numeri o pallini di un elenco davanti al testo: non è una tabella
    if (tagli.length === 1 && righe.every(r => NUMERO_VOCE.test(r[0].t) || PUNTO_VOCE.test(r[0].t))) continue;
    const C = tagli.length + 1,
      q = unione(gruppo.map(b => b.q)),
      bordi = [q[0], ...tagli, q[2]],
      celle = [];
    righe.forEach((r, i) => {
      for (let c = 0; c < C; c++) celle.push({ r0: i, r1: i, c0: c, c1: c, q: [bordi[c], gruppo[i].q[1], bordi[c + 1], gruppo[i].q[3]], fondo: null });
      r.sort((a, b) => a.q[0] - b.q[0]).forEach((w, j) => {
        w.cella = i * C + colonnaDi(tagli, w.q);
        w.sp = j && r[j - 1].cella === w.cella ? w.sp || ' ' : '';
        parole[gruppo[i].a + j] = w;
      });
    });
    blocchi.splice(da, f - da, { tipo: 'tabella', a: gruppo[0].a, z: gruppo.at(-1).z, q, R: righe.length, C, celle });
    k = da;
  }
}

/* le note a piè di pagina: un richiamo nel testo (un numero o un asterisco in alto, o «(1)») e, più sotto e scritto più in piccolo, un
   testo che comincia con lo stesso segno. Una nota finisce dove comincia la successiva, o dove torna il testo grande */
const SEGNO_NOTA = /^\(?(\d{1,3}|\*{1,3}|[a-z])[.)]?$/;
function noteDi(parole, blocchi) {
  const alta = w => w.q[3] - w.q[1],
    // il segno che sta alla parola i, anche spezzato in «(» «1» «)» → [segno, la sua ultima parola]
    segno = i => {
      const [x, y, z] = parole.slice(i, i + 3).map(w => w.t.replace(/[,;:]+$|(?<=\))[.,;:»”]+$/, ''));
      const k = x.match(SEGNO_NOTA)?.[1];
      if (k) return [k, i];
      return x === '(' && /^\)/.test(z || '') && /^(\d{1,3}|\*{1,3})$/.test(y) ? [y, i + 2] : null;
    },
    diTesto = b => b.a != null && !b.v && /^(par|voce)$/.test(b.tipo),
    inizi = new Map(), // segno → le righe che cominciano così
    note = [];
  for (const b of blocchi) {
    if (!diTesto(b)) continue;
    for (let i = b.a; i < b.z; i++) {
      const [k, f] = ((i === b.a || parole[i].q[1] > parole[i - 1].q[3] - alta(parole[i - 1]) * 0.4) && segno(i)) || [];
      if (k && f < b.z) inizi.set(k, [...(inizi.get(k) || []), { i, testo: f + 1 }]);
    }
  }
  if (!inizi.size) return note;
  const presi = new Set();
  parole.forEach((w, di) => {
    const prima = parole[di - 1],
      [k, f] = (prima && !w.v && prima.bl === w.bl && segno(di)) || [];
    if (!k || presi.has(k) || !(w.t.startsWith('(') || w.ap)) return;
    if (w.ap && /^(\d.*)?[kcdm]?m$/.test(prima.t)) return; // m², km²
    const x = (inizi.get(k) || []).find(x => x.i > di && parole[x.i].q[1] > w.q[3] && alta(parole[x.testo]) < alta(prima) * 0.95);
    if (!x) return;
    presi.add(k);
    note.push({ da: di, di: f, a: x.i, z: x.testo, k });
  });
  const primi = new Set(note.map(n => n.a));
  for (const n of note) {
    const piccola = alta(parole[n.z]),
      altra = i => {
        const [k] = segno(i) || [];
        return primi.has(i) || (+k === +n.k + 1 && inizi.get(k)?.some(x => x.i === i));
      };
    for (let i = n.z; i < parole.length; i++) {
      const w = parole[i],
        p = parole[i - 1];
      if (altra(i) || (!w.ap && alta(w) > piccola * 1.06)) break;
      if (w.bl !== p.bl) {
        const b = blocchi[w.bl],
          qui = blocchi[p.bl].q;
        if (!diTesto(b) || w.q[1] - p.q[3] > piccola * 0.9 || w.q[1] < p.q[1] || b.q[0] > qui[2] || b.q[2] < qui[0]) break;
      }
      n.z = i;
    }
    delete n.k;
  }
  return note;
}

/* nelle pagine con testo sopra una foto ogni scritta è una casella a sé, e i pallini di un elenco finiscono in caselle loro:
   ognuno torna davanti alla riga che introduce */
function conPallini(caselle) {
  const soli = caselle.filter(c => c.side.every(l => l.words.length === 1 && PUNTO_VOCE.test((l.words[0].t || '').trim()))),
    righe = caselle.filter(c => !soli.includes(c)).flatMap(c => c.side),
    vuote = new Set();
  for (const c of soli) {
    c.side = c.side.filter(l => {
      const r = righe.find(r => Math.abs(r.base - l.base) < 3 && r.words[0].x0 > l.words[0].x0 && r.words[0].x0 - l.words[0].x1 < 40);
      if (r) r.words.unshift({ ...l.words[0], bullet: true });
      if (r) r.x0 = l.x0;
      return !r;
    });
    if (!c.side.length) vuote.add(c);
  }
  return caselle.filter(c => !vuote.has(c));
}

function modello(pag, impagina, { p, su = null, spezzata = () => false }) {
  const parole = [],
    blocchi = [];
  segna(pag.lines);
  const lati = conPallini(pag.images.filter(x => x.side));
  for (const im of lati) segna(im.side);
  for (const t of pag.tables) for (const c of t.cells) segna(c.rows || []);
  // più pezzi di riga in una lista di parole, con il legame fra l'una e l'altra
  const metti = (righe, bl, piu = null) => {
    let prec = null;
    righe.forEach((r, ri) => {
      r.words.forEach((w, wi) => {
        const t = (w.t || '').trim();
        if (!t || !w.q) return;
        let sp = ' ';
        if (!prec) sp = '';
        else if (wi > 0) sp = prec.glue ? '' : ' ';
        else if (righe[ri - 1]?.acapo) sp = '\n';
        else if (/\p{L}[-\u00AD]$/u.test(prec.t) && /^\p{Ll}/u.test(t)) sp = '-';
        else if (prec.glue || spezzata(prec.t, t)) sp = '';
        parole.push({ t, q: w.q, bl, sp, b: !!w.b, i: !!w.i, u: !!w.u, ap: !!w.apice, dubbio: w.conf != null && w.conf < 60, ...piu });
        prec = { t, glue: w.glue };
      });
    });
  };
  // più voci di elenco finite nello stesso capoverso: ognuna è un blocco
  const voci = x => {
    const tagli = x.kind === 'text' ? x.rows.map((r, i) => i).filter(i => i && PUNTO_VOCE.test((x.rows[i].words[0]?.t || '').trim())) : [];
    return tagli.length ? [0, ...tagli].map((da, i) => ({ ...x, rows: x.rows.slice(da, tagli[i]), marker: i ? null : x.marker })) : [x];
  };
  const capoversi = (paras, corpo) => {
    for (const x of paras.flatMap(voci)) {
      const a = parole.length,
        bl = blocchi.length;
      if (x.kind === 'table') {
        const celle = [...x.t.cells].sort((m, n) => m.r0 - n.r0 || m.c0 - n.c0);
        celle.forEach((c, k) => metti(c.rows || [], bl, { cella: k }));
        if (parole.length > a)
          blocchi.push({
            tipo: 'tabella',
            a,
            z: parole.length - 1,
            q: [x.t.x0, x.t.y0, x.t.x1, x.t.y1],
            R: x.t.R,
            C: x.t.C,
            celle: celle.map(c => ({ r0: c.r0, r1: c.r1 - 1, c0: c.c0, c1: c.c1 - 1, q: [c.x0, c.y0, c.x1, c.y1], fondo: c.fill || null })),
          });
        continue;
      }
      if (x.kind !== 'text') continue;
      metti(x.rows, bl);
      if (parole.length === a) continue;
      const z = parole.length - 1,
        mie = parole.slice(a),
        blocco = { tipo: 'par', a, z, q: unione(mie.map(w => w.q)), centro: x.align === 'center' };
      const testo = mie.map(w => w.t).join(' '),
        ultima = mie.at(-1).t;
      if (mie.length > 1 && ((x.marker && compatta(mie[0].t) === compatta(x.marker.t)) || PUNTO_VOCE.test(mie[0].t))) {
        blocco.tipo = 'voce';
        mie[0].segno = true;
        mie[1].sp = '';
        const n = mie[0].t.match(NUMERO_VOCE);
        blocco.numero = n ? mie[0].t : '';
      }
      // titolo: più grande del testo, o tutto in grassetto e corto (la stessa regola del documento Word)
      const grande = x.size >= corpo * 1.15,
        grassetto = mie.every(w => w.b);
      if (
        x.rows.length <= 3 &&
        testo.length <= 160 &&
        !/[.;,:]$/.test(ultima) &&
        /\p{L}{2}/u.test(testo) &&
        (grande || (grassetto && testo.length <= 100 && x.align !== 'right'))
      ) {
        blocco.tipo = 'tit';
        blocco.livello = x.size >= corpo * 1.45 ? 1 : grande ? 2 : 3;
        mie[0].segno = false;
        if (blocco.numero != null) mie[1].sp = ' ';
      }
      blocchi.push(blocco);
    }
  };
  const lay = impagina(pag.lines, [], pag.tables, { overlap: 'behind', h: pag.h });
  capoversi(lay.paras, lay.body);
  // riquadri e figure stanno fuori dal flusso: si mettono prima del primo blocco che comincia sotto di loro, nella loro colonna
  const dove = q => {
    const vicino = b => Math.min(b.q[2], q[2]) - Math.max(b.q[0], q[0]) > Math.min(b.q[2] - b.q[0], q[2] - q[0]) * 0.3,
      sotto = blocchi.findIndex(b => vicino(b) && b.q[1] >= q[1] + 2);
    if (sotto >= 0) return sotto;
    let k = blocchi.length;
    while (k > 0 && !vicino(blocchi[k - 1])) k--;
    return k || blocchi.length;
  };
  const inserisci = (k, nuovi, n) => {
    // le parole dei blocchi nuovi sono in fondo: si spostano davanti a quelle del blocco k
    const fine = parole.length - n,
      da = blocchi.slice(k).find(b => b.a != null)?.a ?? fine;
    blocchi.splice(k, 0, ...nuovi);
    if (n && da < fine) {
      parole.splice(da, 0, ...parole.splice(fine, n));
      for (const b of blocchi) {
        if (b.a == null) continue;
        const sposta = nuovi.includes(b) ? da - fine : b.a >= da ? n : 0;
        b.a += sposta;
        b.z += sposta;
      }
    }
  };
  for (const im of lati.sort((a, b) => a.top - b.top)) {
    const n0 = parole.length,
      b0 = blocchi.length,
      l = impagina(im.side, [], [], { h: pag.h });
    capoversi(l.paras, lay.body || l.body);
    const nuovi = blocchi.splice(b0);
    if (nuovi.length) inserisci(dove([im.x0, im.top, im.x1, im.bottom]), nuovi, parole.length - n0);
  }
  // scritte verticali (protocolli a margine, intestazioni girate): una riga per volta, parola per parola lungo la riga
  for (const im of pag.images.filter(x => x.box?.lines?.length)) {
    const n0 = parole.length,
      b0 = blocchi.length;
    metti(
      im.box.lines.map(l => ({ words: inVerticale(im.box, l) })),
      b0,
      { v: im.box.vert === 'vert270' ? -1 : 1 },
    );
    const n = parole.length - n0;
    if (!n) continue;
    const q = unione(parole.slice(n0).map(w => w.q));
    inserisci(dove(q), [{ tipo: 'par', a: n0, z: n0 + n - 1, q, v: true }], n);
  }
  for (const im of pag.images.filter(x => !x.side && !x.box && !x.fisso && !x.fondo && !x.cell)) {
    const q = [im.x0, im.top, im.x1, im.bottom],
      w = q[2] - q[0],
      hh = q[3] - q[1];
    if (w < 24 || hh < 24 || w * hh > pag.w * pag.h * 0.9) continue;
    inserisci(dove(q), [{ tipo: 'figura', q, nome: im.kind || 'Immagine' }], 0);
  }
  senzaBordi(parole, blocchi);
  blocchi.forEach((b, k) => {
    if (b.a != null) for (let i = b.a; i <= b.z; i++) parole[i].bl = k;
  });
  const note = noteDi(parole, blocchi);
  // dalle coordinate della lettura con l'OCR (pagina raddrizzata) a quelle della pagina che si vede
  if (su) {
    const gira = q => unione([su(q[0], q[1]), su(q[2], q[1]), su(q[0], q[3]), su(q[2], q[3])].map(([x, y]) => [x, y, x, y]));
    for (const w of parole) w.q = gira(w.q);
    for (const b of blocchi) {
      b.q = gira(b.q);
      b.celle?.forEach(c => (c.q = gira(c.q)));
    }
  }
  return { p, w: pag.w, h: pag.h, scansione: !!su, parole, blocchi, note };
}

/* il lettore di un documento: pagina(n) dà il modello, una lettura sola per pagina; le scansioni passano da leggiScansione */
export function creaLettura(doc, { leggiScansione, cresciuta = () => {} }) {
  const pagine = new Map(),
    pronte = new Map(),
    misure = new Map();
  let vivo = true;
  const daOcr = async n => (await carica('PageText')).PageText.daLeggere(doc.pdfjs, n).catch(() => '');
  /* la pagina intera può farsi aspettare (foto pesanti da decodificare): dopo un secondo e mezzo si dà il solo testo, e quando la
     lettura vera è pronta prende il suo posto (chi usa il modello riallinea le parti già raccolte) */
  const testi = new Map();
  const contenuto = n =>
    testi.get(n) ||
    testi
      .set(
        n,
        doc.pdfjs.getPage(n).then(pg => pg.getTextContent()),
      )
      .get(n);
  contenuto(1).catch(() => {}); // prima delle immagini: la lettura del PDF fa una cosa alla volta
  async function leggi(n) {
    const tc = await contenuto(n);
    testi.delete(n);
    const piena = leggiTutta(n);
    if (!tc.items.some(i => i.str?.trim())) return piena;
    const presto = await Promise.race([piena, new Promise(r => setTimeout(r, 1500))]);
    if (presto) return presto;
    const bozza = await soloTesto(n, tc);
    if (!bozza.parole.length) return piena;
    return cresce(n, bozza, piena);
  }
  // la pagina dal solo testo del PDF, anche quello che sta dentro le figure
  async function soloTesto(n, tc) {
    const { DocxOut } = await carica('DocxOut');
    return modello(await DocxOut.fromPdfPage(doc.pdfjs, n, { testo: tc }), DocxOut.layoutPage, { p: n, spezzata: DocxOut.spezzata });
  }
  /* le scritte dentro un riquadro della pagina: capoversi interi e, insieme, le etichette corte di un disegno o di un grafico;
     tavola: righe e colonne, se dentro c'è una tabella */
  async function scritteIn(n, q) {
    const tc = await contenuto(n).finally(() => testi.delete(n));
    let m = await soloTesto(n, tc);
    const dentro = w => (w.q[0] + w.q[2]) / 2 > q[0] && (w.q[0] + w.q[2]) / 2 < q[2] && (w.q[1] + w.q[3]) / 2 > q[1] && (w.q[1] + w.q[3]) / 2 < q[3];
    if (!m.parole.some(dentro)) m = pronte.get(n) || m; // una scansione: valgono le parole lette con l'OCR
    const righe = griglia(m, q);
    return {
      testi: scritteDi(m.parole.filter(dentro)),
      tavola: righe?.length >= 3 && righe.filter(r => r.filter(Boolean).length >= 2).length >= righe.length * 0.6 ? righe : null,
    };
  }
  // un modello parziale, che lascia il posto a quello intero appena è pronto
  function cresce(n, m, intera) {
    m.cresce = intera.then(
      async v => {
        if (v) {
          m.nuova = v;
          pagine.set(n, Promise.resolve(v));
          pronte.set(n, v);
        } else m.cresce = null;
        if (vivo) cresciuta(n);
        await v?.cresce;
      },
      e => {
        console.warn('raccogli: pagina ' + n, e);
        m.cresce = null;
        if (vivo) cresciuta(n);
      },
    );
    return m;
  }
  async function leggiTutta(n) {
    const [{ DocxOut }] = await Promise.all([carica('DocxOut'), librerie('pdfjs', 'lexicon').catch(() => librerie('pdfjs'))]);
    const { layoutPage: impagina, spezzata } = DocxOut;
    const manca = await daOcr(n),
      conOcr = async () => {
        const r = await leggiScansione(n);
        return r && { ...modello(r, impagina, { p: n, su: r.su, spezzata }), ...(await misura(n)) };
      };
    if (manca === 'mista') {
      // testo e foto: il testo del PDF è subito pronto, le scritte della foto arrivano appena lette
      const m = modello(await DocxOut.fromPdfPage(doc.pdfjs, n), impagina, { p: n });
      if (m.parole.length) return cresce(n, m, conOcr());
    }
    if (manca) {
      const m = await conOcr();
      if (m) return m;
      if (manca === 'tutta') return { p: n, ...(await misura(n)), scansione: true, muta: true, parole: [], blocchi: [], note: [] };
    }
    return modello(await DocxOut.fromPdfPage(doc.pdfjs, n), impagina, { p: n });
  }
  const pagina = n => {
    if (!pagine.has(n))
      pagine.set(
        n,
        leggi(n).then(
          m => (m.muta ? pagine.delete(n) : pronte.set(n, m.nuova || m), m),
          e => {
            pagine.delete(n);
            throw e;
          },
        ),
      );
    return pagine.get(n);
  };
  const misura = async n => {
    if (!misure.has(n)) {
      const vp = (await doc.pdfjs.getPage(n)).getViewport({ scale: 1 });
      misure.set(n, { w: vp.width, h: vp.height, vp });
    }
    return misure.get(n);
  };

  /* ---------- il testo di tutto il documento, leggero: per la ricerca, i titoli ripetuti e «quanto ho raccolto» ----------
     Solo le parole del PDF, senza impaginare: anche con centinaia di pagine finisce in pochi secondi, nei momenti liberi */
  const indice = { pagine: [], ripetute: new Set(), lettere: 0, pronto: false };
  indice.attesa = (async () => {
    await librerie('pdfjs');
    const bordi = [];
    for (let n = 1; n <= doc.numPages && vivo; n++) {
      const pg = await doc.pdfjs.getPage(n),
        vp = pg.getViewport({ scale: 1 }),
        tc = await pg.getTextContent(),
        righe = [];
      let r = null;
      for (const it of tc.items) {
        if (it.str) {
          const y = pdfjsLib.Util.transform(vp.transform, it.transform)[5];
          if (!r || Math.abs(r.y - y) > 3) righe.push((r = { y, t: '' }));
          r.t += it.str;
        }
        if (it.hasEOL) r = null;
      }
      indice.pagine[n] = righe.map(x => x.t).join('\n');
      const orlo = righe.filter(x => x.t.trim() && (x.y < vp.height * 0.11 || x.y > vp.height * 0.92)).map(x => compatta(x.t.replace(/\d+/g, '')));
      bordi.push(new Set(orlo.filter(Boolean)));
      if (n % 6 === 0) await new Promise(r => ('requestIdleCallback' in window ? requestIdleCallback(r, { timeout: 200 }) : setTimeout(r, 12)));
    }
    const conta = new Map();
    for (const s of bordi) for (const t of s) conta.set(t, (conta.get(t) || 0) + 1);
    for (const [t, k] of conta) if (k >= 3 || (k === 2 && doc.numPages <= 3)) indice.ripetute.add(t);
    indice.lettere = indice.pagine.reduce(
      (s, t) =>
        s +
        (t || '')
          .split('\n')
          .filter(x => !indice.ripetute.has(compatta(x.replace(/\d+/g, ''))))
          .reduce((k, x) => k + x.replace(/\s/g, '').length, 0),
      0,
    );
    indice.pronto = true;
  })().catch(e => vivo && console.warn('raccogli: testo del documento', e));

  /* ---------- i titoli: i segnalibri del PDF se ci sono, altrimenti i titoli che si leggono nelle pagine ---------- */
  const segnalibri = (async () => {
    const out = [];
    const giu = async (voci, liv) => {
      for (const v of voci || []) {
        try {
          const d = typeof v.dest === 'string' ? await doc.pdfjs.getDestination(v.dest) : v.dest;
          if (d?.[0] != null) {
            const p = typeof d[0] === 'object' ? (await doc.pdfjs.getPageIndex(d[0])) + 1 : d[0] + 1,
              { vp } = await misura(p),
              tipo = d[1]?.name,
              alto = tipo === 'XYZ' ? d[3] : tipo === 'FitH' || tipo === 'FitBH' ? d[2] : null;
            const t = String(v.title || '')
              .replace(/\s+/g, ' ')
              .trim();
            if (/\p{L}{2}/u.test(t)) out.push({ p, y: alto == null ? 0 : vp.convertToViewportPoint(d[2] || 0, alto)[1], t, liv });
          }
        } catch {}
        if (liv < 3) await giu(v.items, liv + 1);
      }
    };
    await giu(await doc.pdfjs.getOutline().catch(() => null), 1);
    return out.length > 1 ? out.sort((a, b) => a.p - b.p || a.y - b.y) : [];
  })().catch(() => []);
  const testoDi = (m, b) => testo(m, b.a, b.z).slice(0, 140);
  const veri = m =>
    m.blocchi
      .map((b, k) => ({ b, k }))
      .filter(
        ({ b }) => b.tipo === 'tit' && !(indice.ripetute.has(compatta(testoDi(m, b).replace(/\d+/g, ''))) && (b.q[1] < m.h * 0.11 || b.q[1] > m.h * 0.9)),
      );
  // il titolo sopra al blocco k della pagina n → { t, chiave } o null
  async function titolo(n, k) {
    const m = pronte.get(n) || (await pagina(n)),
      sl = await segnalibri;
    if (sl.length) {
      const y = m.blocchi[k]?.q[1] ?? 0,
        s = sl.findLast(x => x.p < n || (x.p === n && x.y <= y + 14));
      return s ? { t: s.t, chiave: `${s.p}:${compatta(s.t).slice(0, 40)}` } : null;
    }
    for (let p = n; p >= Math.max(1, n - 12); p--) {
      const mp = p === n ? m : await pagina(p).catch(() => null),
        v = mp && veri(mp).findLast(x => p < n || x.k <= k);
      if (v) return { t: testoDi(mp, v.b), chiave: `${p}:${compatta(testoDi(mp, v.b)).slice(0, 40)}` };
    }
    return null;
  }
  return {
    pagina,
    scritteIn,
    // con anche le scritte delle foto: per le ricerche e per le pagine preparate in anticipo
    async completa(n) {
      const m = await pagina(n);
      await m.cresce;
      return pronte.get(n) || m;
    },
    pronta: n => pronte.get(n) || null,
    misura,
    titolo,
    indice,
    chiudi() {
      vivo = false;
    },
  };
}

/* ---------- parole ---------- */
// il testo semplice dalla parola a alla parola z
export function testo(m, a, z) {
  let s = '';
  z = Math.min(z, m.parole.length - 1); // le scritte di una foto possono non essere ancora lette
  for (let i = a; i <= z; i++) {
    const w = m.parole[i];
    if (i > a && w.bl !== m.parole[i - 1].bl) s += '\n';
    else if (i > a && w.cella !== m.parole[i - 1].cella) s += ' ';
    else if (i > a) {
      if (w.sp === '-') s = s.slice(0, -1);
      else s += w.sp;
    }
    s += w.t;
  }
  return s;
}
// i riquadri di un pezzo di testo: uno per riga
export function strisce(m, a, z) {
  const out = [];
  let r = null,
    prima = null;
  for (let i = a; i <= z; i++) {
    const w = m.parole[i],
      q = w.q,
      alta = q[3] - q[1];
    if (r && w.v && prima.v === w.v && Math.abs(r[0] - q[0]) < 1) {
      r[1] = Math.min(r[1], q[1]);
      r[3] = Math.max(r[3], q[3]);
    } else if (r && !w.v && prima.bl === w.bl && prima.cella === w.cella && Math.abs((r[1] + r[3]) / 2 - (q[1] + q[3]) / 2) < alta * 0.6 && q[0] > r[0] - 1) {
      r[2] = Math.max(r[2], q[2]);
      r[1] = Math.min(r[1], q[1]);
      r[3] = Math.max(r[3], q[3]);
    } else out.push((r = [...q]));
    prima = w;
  }
  return out;
}
const lontano = (q, x, y) => Math.max(q[0] - x, 0, x - q[2]) + 3 * Math.max(q[1] - y, 0, y - q[3]);
// la parola sotto un punto; con «vicina» quella più vicina (mentre si trascina fra una riga e l'altra)
export function parolaA(m, x, y, vicina = false) {
  let best = -1,
    bd = vicina ? 1e9 : 0.01;
  for (let i = 0; i < m.parole.length; i++) {
    const q = m.parole[i].q,
      d = lontano(vicina ? q : [q[0] - 1.5, q[1], q[2] + 1.5, q[3]], x, y);
    if (d < bd) {
      bd = d;
      best = i;
      if (!d) break;
    }
  }
  return best;
}
export const bloccoA = (m, x, y) => {
  const i = parolaA(m, x, y);
  if (i >= 0) return m.parole[i].bl;
  const k = m.blocchi.findIndex(b => b.tipo !== 'figura' && x >= b.q[0] - 3 && x <= b.q[2] + 3 && y >= b.q[1] - 2 && y <= b.q[3] + 2);
  if (k >= 0) return k;
  return m.blocchi.findIndex(b => b.tipo === 'figura' && x >= b.q[0] && x <= b.q[2] && y >= b.q[1] && y <= b.q[3]);
};
/* le frasi della pagina: [prima parola, ultima parola]. Il punto di «art.», «n.», «pag.», delle iniziali e dei numeri non chiude */
const ABBREV =
  /(^|[('’])((?:\p{L}\.)*\p{L}|art|artt|n|nn|pag|pagg|p|pp|cfr|es|ecc|sig|sigg|dott|avv|ing|prof|fig|tab|cap|vol|ed|sez|par|co|cod|lett|d|l|lgs|s|ss|succ|cit|op|ibid|vs|ca|tel|min|max)\.$/iu;
const FINE = /[.!?…][)»”"’']*$/;
export function frasi(m) {
  const out = [],
    rif = i => (m.parole[i].ap && m.parole[i].sp === '') || m.note.some(n => i >= n.da && i <= n.di);
  m.blocchi.forEach(b => {
    if (b.a == null || b.tipo === 'tit') return;
    let a = b.a;
    for (let i = b.a; i <= b.z; i++) {
      const w = m.parole[i],
        dopo = i < b.z ? m.parole[i + 1] : null;
      if (w.segno && i === a) {
        a = i;
        continue;
      }
      const cambia = b.tipo === 'tabella' ? dopo && b.celle[dopo.cella].r0 !== b.celle[w.cella].r0 : false;
      // il richiamo di una nota dopo il punto («anni.¹») sta con la frase che finisce
      let t = i;
      while (t > a && rif(t)) t--;
      const f = m.parole[t],
        richiamo = dopo && rif(i + 1);
      const punto = b.tipo !== 'tabella' && !richiamo && FINE.test(f.t) && (!dopo || (/^[«“"('‘]*[\p{Lu}\d]/u.test(dopo.t) && !ABBREV.test(f.t)));
      if (!dopo || cambia || punto) {
        out.push([a, i]);
        a = i + 1;
      }
    }
  });
  return out;
}
