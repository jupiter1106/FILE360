import { loadLib } from '../../app/avvio.js';
import { PDFLib } from '../../app/librerie.js';
import { alto, carattere, inEsadecimale, inRgb, modulo, nomeNuovo, pdfDate, righe, testoPdf, testoSuPagina } from './disegno.js';
/* Commenti che sono già nel file (scritti qui, in Acrobat, in Anteprima…): si leggono, e quando si salva si cambiano, si tolgono
   o ricevono una risposta. Ogni commento si riconosce dal suo nome (/NM) o, se non l'ha, da com'è fatto: così lo si ritrova
   anche in una versione del documento in cui le pagine si sono spostate. */
const N = s => PDFLib.PDFName.of(s);
export const TIPI = {
  Text: ['note', 'Nota'],
  Highlight: ['highlight', 'Evidenziato'],
  Underline: ['underline', 'Sottolineato'],
  Squiggly: ['underline', 'Sottolineato'],
  StrikeOut: ['strike', 'Barrato'],
  FreeText: ['box', 'Testo sulla pagina'],
  Caret: ['note', 'Aggiunta'],
  Square: ['forma', 'Riquadro'],
  Circle: ['forma', 'Cerchio'],
  Line: ['forma', 'Linea'],
  Polygon: ['forma', 'Poligono'],
  PolyLine: ['forma', 'Linea'],
  Ink: ['forma', 'Disegno a mano'],
  Stamp: ['forma', 'Timbro'],
};
// lo stato di un commento, come lo scrive Acrobat (modello «Review»); chiuso: non c'è più niente da fare
export const STATI = { Accepted: ['Accettato'], Rejected: ['Rifiutato', true], Cancelled: ['Annullato', true], Completed: ['Risolto', true] };
export const chiuso = s => !!STATI[s]?.[1];
// i tipi che pdf.js chiama con il loro nome: se non ce n'è nessuno il file non si apre nemmeno con pdf-lib
export const eCommento = a => a.subtype in TIPI;

const testo = v => {
  try {
    return v?.decodeText?.() || '';
  } catch {
    return '';
  }
};
const numeri = a => (a instanceof PDFLib.PDFArray ? a.asArray().map(x => x?.asNumber?.() ?? 0) : []);
const data = s => {
  const m = /^D:(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?/.exec(s);
  return m ? new Date(+m[1], (m[2] || 1) - 1, +(m[3] || 1), +(m[4] || 0), +(m[5] || 0)) : null;
};
// «0.1 0.2 0.8 rg /Helv 12 Tf» → { size, colore }
const aspetto = s => {
  const c = /((?:[\d.]+\s+){1,4})(rg|g|k)\b/.exec(s),
    t = /([\d.]+)\s+Tf/.exec(s);
  return { size: +t?.[1] || 11, colore: inRgb(c?.[1].trim().split(/\s+/).map(Number)) || [0, 0, 0] };
};

// di quanto è girata la scritta di un testo sulla pagina: dal suo aspetto, sennò da quel che dichiara
const girato = d => {
  const M = numeri(d.lookup(N('AP'))?.lookup?.(N('N'))?.dict?.lookup(N('Matrix')));
  return M.length ? ((Math.round(Math.atan2(M[1], M[0]) / (Math.PI / 2)) + 4) % 4) * 90 : (((d.lookup(N('Rotate'))?.asNumber?.() || 0) % 360) + 360) % 360;
};

/* tutti i commenti del documento, con le risposte: [{ k, id, page, sub, tipo, nome, testo, autore, quando, colore, rect, quads,
   su (la chiave del commento a cui risponde), fermo, stato: { s, autore, quando } o null }]; rect e quads nelle coordinate del PDF. Tiene il dizionario in «d» */
function raccogli(pdf) {
  const { PDFDict, PDFRef } = PDFLib,
    ctx = pdf.context,
    out = [],
    perRif = new Map(),
    stati = new Map(), // riferimento → { d, s, autore, quando, r }
    nomi = new Map();
  pdf.getPages().forEach((pagina, i) => {
    const A = pagina.node.Annots();
    if (!A) return;
    for (const r of A.asArray()) {
      const d = ctx.lookup(r);
      if (!(d instanceof PDFDict)) continue;
      const sub = d.lookup(N('Subtype'))?.toString().slice(1),
        v = k => d.lookup(N(k));
      // gli stati («Accettato», «Completato») e i pezzi di un commento composto non sono commenti a sé
      if (v('State') && r instanceof PDFRef) {
        const s = testo(v('State')) || v('State').toString().slice(1);
        stati.set(String(r), { d, r, s, revisione: testo(v('StateModel')) !== 'Marked', autore: testo(v('T')), quando: data(testo(v('M'))) });
      }
      if (!TIPI[sub] || v('State') || (v('IRT') && v('RT')?.toString() === '/Group')) continue;
      const scritto = testo(v('Contents')),
        rect = numeri(v('Rect')),
        f = v('F')?.asNumber?.() || 0,
        c = inRgb(numeri(v('C')));
      let k = testo(v('NM')) || [sub, testo(v('CreationDate')) || testo(v('M')), rect.map(Math.round), scritto.slice(0, 60)].join('|');
      nomi.set(k, (nomi.get(k) || 0) + 1);
      if (nomi.get(k) > 1) k += '#' + nomi.get(k);
      const x = {
        k,
        id: r instanceof PDFRef ? `${r.objectNumber}R${r.generationNumber || ''}` : null,
        page: i + 1,
        sub,
        tipo: TIPI[sub][0],
        nome: TIPI[sub][1],
        testo: scritto.replace(/\r\n?/g, '\n'),
        autore: testo(v('T')),
        quando: data(testo(v('M')) || testo(v('CreationDate'))),
        rect: [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])],
        quads: numeri(v('QuadPoints')),
        // chi l'ha scritto l'ha bloccato (solo lettura, bloccato, testo bloccato)
        fermo: !!(f & (64 | 128 | 512)),
        su: null,
        stato: null,
        suoi: new Map(), // l'ultimo stato di ognuno: autore → riferimento
        r,
        d,
        pagina,
      };
      if (sub === 'FreeText') {
        const a = aspetto(testo(v('DA')));
        Object.assign(x, a, { fondo: c, colorePunto: inEsadecimale(a.colore), rot: girato(d) });
      } else x.colorePunto = c ? inEsadecimale(c) : null;
      out.push(x);
      if (x.id) perRif.set(x.id, x);
    }
  });
  // a quale commento risponde: le risposte alle risposte stanno tutte sotto il primo
  const padre = x => {
    const r = x.d.get(N('IRT'));
    return r instanceof PDFRef ? perRif.get(`${r.objectNumber}R${r.generationNumber || ''}`) : null;
  };
  for (const x of out) {
    let p = padre(x);
    for (let i = 0; p && i < 50; i++) {
      const su = padre(p);
      if (!su || su === x) break;
      p = su;
    }
    if (p && p !== x) x.su = p.k;
  }
  // lo stato: l'ultimo messo. Chi lo cambia risponde al suo stato di prima, e in cima c'è il commento
  for (const q of stati.values()) {
    let r = q.d.get(N('IRT'));
    for (let i = 0; stati.has(String(r)) && i < 50; i++) r = stati.get(String(r)).d.get(N('IRT'));
    const x = r instanceof PDFRef && q.revisione ? perRif.get(`${r.objectNumber}R${r.generationNumber || ''}`) : null;
    if (!x) continue;
    x.suoi.set(q.autore, q.r);
    if (!x.stato || (q.quando || 0) >= (x.stato.quando || 0)) x.stato = { s: q.s, autore: q.autore, quando: q.quando };
  }
  return out;
}
export const leggi = async bytes => raccogli(await loadLib(bytes)).map(({ r, d, pagina, suoi, ...x }) => x);

/* mod: chiave → { testo (nuovo), via, stato: 'Completed' | 'None', risposte: [{ id, testo }] } */
export async function riscrivi(pdf, mod, autore, measure) {
  const { PDFRef, PDFDict, PDFString } = PDFLib,
    ctx = pdf.context,
    tutti = raccogli(pdf),
    ora = pdfDate(new Date());
  let helv = null;
  // via anche dal file, non solo dall'elenco della pagina: con la finestrella (Popup), le risposte e gli stati
  const via = new Set(tutti.filter(x => mod[x.k]?.via || (x.su && mod[x.su]?.via)).map(x => x.r));
  if (via.size) {
    const chiavi = new Set([...via].filter(r => r instanceof PDFRef).map(String));
    for (const p of pdf.getPages()) {
      const A = p.node.Annots();
      if (!A) continue;
      const lista = A.asArray();
      // le risposte agli stati e le finestrelle si trovano da chi le indica
      for (let prima = -1; prima !== chiavi.size;) {
        prima = chiavi.size;
        for (const r of lista) {
          const d = ctx.lookup(r);
          if (!(d instanceof PDFDict)) continue;
          const su = [d.get(N('IRT')), d.lookup(N('Subtype'))?.toString() === '/Popup' ? d.get(N('Parent')) : null];
          if (su.some(x => x instanceof PDFRef && chiavi.has(String(x)))) r instanceof PDFRef ? chiavi.add(String(r)) : via.add(r);
        }
      }
      const resta = lista.filter(r => !via.has(r) && !(r instanceof PDFRef && chiavi.has(String(r))));
      if (resta.length !== lista.length) resta.length ? p.node.set(N('Annots'), ctx.obj(resta)) : p.node.delete(N('Annots'));
      for (const r of lista) if (r instanceof PDFRef && !resta.includes(r)) ctx.delete(r);
    }
  }
  for (const x of tutti) {
    const m = mod[x.k];
    if (!m || m.via || (x.su && mod[x.su]?.via)) continue;
    if (m.testo != null && m.testo !== x.testo) {
      x.d.set(N('Contents'), testoPdf(m.testo));
      x.d.set(N('M'), PDFString.of(ora));
      // il testo con gli stili (RC) è quello di prima, e Acrobat mostrerebbe lui
      x.d.delete(N('RC'));
      if (x.sub === 'FreeText') {
        helv ||= carattere(ctx);
        x.d.delete(N('DS'));
        ridisegna(ctx, x, m.testo, helv, measure);
      }
    }
    for (const r of m.risposte || []) if (r.testo.trim()) rispondi(ctx, x, r, autore, ora);
    if (m.stato && m.stato !== (x.stato?.s || 'None')) segnaStato(ctx, x, m.stato, autore || 'file360', ora);
  }
}
// il testo sulla pagina cambia anche nell'aspetto: stesso carattere e colori, il riquadro si allunga se non ci sta
function ridisegna(ctx, x, scritto, helv, measure) {
  const { d } = x,
    { size, colore, fondo, rot } = x;
  // il riquadro del testo dentro quello dell'annotazione (con una freccia, CL, l'annotazione è più grande)
  const [x0, y0, x1, y1] = x.rect,
    rd = numeri(d.lookup(N('RD'))),
    [a, b, c, e] = rd.length === 4 ? rd : [0, 0, 0, 0],
    dentro = [x0 + a, y0 + b, x1 - c, y1 - e],
    w = rot % 180 ? dentro[3] - dentro[1] : dentro[2] - dentro[0];
  let h = rot % 180 ? dentro[2] - dentro[0] : dentro[3] - dentro[1];
  const l = righe(measure, scritto, w - 8, size),
    piu = Math.max(0, alto(l.length, size) - h),
    bs = d.lookup(N('BS'))?.lookup?.(N('W'))?.asNumber?.(),
    freccia = numeri(d.lookup(N('CL'))),
    spesso = bs ?? numeri(d.lookup(N('Border')))[2] ?? 1;
  h += piu;
  // in giù sullo schermo: da quale lato del foglio dipende da com'è girato
  const R = [...x.rect];
  if (rot === 0) R[1] -= piu;
  else if (rot === 90) R[2] += piu;
  else if (rot === 180) R[3] += piu;
  else R[0] -= piu;
  const box = testoSuPagina(ctx, helv, { w, h, rot, righe: l, size, colore, fondo, bordo: colore, spesso });
  let ap = box;
  if (rd.length === 4 || freccia.length >= 4) {
    const pt = freccia.map((v, i) => (v - R[i % 2]).toFixed(2)),
      linea =
        pt.length >= 4
          ? `${colore.join(' ')} RG ${spesso || 1} w ${pt[0]} ${pt[1]} m ` + pt.slice(2).reduce((s, v, i) => s + v + (i % 2 ? ' l ' : ' '), '') + 'S '
          : '',
      ox = rot === 90 ? x1 - c + piu - R[0] : rot === 180 ? x1 - c - R[0] : (rot === 270 ? dentro[0] - piu : dentro[0]) - R[0],
      oy = rot === 180 ? y1 - e + piu - R[1] : rot === 270 ? y1 - e - R[1] : (rot === 0 ? dentro[1] - piu : dentro[1]) - R[1];
    ap = modulo(ctx, R[2] - R[0], R[3] - R[1], 0, `${linea}q 1 0 0 1 ${ox.toFixed(2)} ${oy.toFixed(2)} cm /Tx Do Q`, { XObject: ctx.obj({ Tx: box }) });
  }
  d.set(N('Rect'), ctx.obj(R));
  d.set(N('AP'), ctx.obj({ N: ap }));
}
// chi risponde a un commento lo indica: se era scritto dentro l'elenco della pagina, gli serve un posto suo
function conRiferimento(ctx, x) {
  if (x.r instanceof PDFLib.PDFRef) return;
  const nuovo = ctx.register(x.d),
    A = x.pagina.node.Annots(),
    i = A.asArray().indexOf(x.r);
  A.set(i, (x.r = nuovo));
}
/* lo stato è una nota nascosta che risponde al commento, o allo stato che la stessa persona gli aveva dato prima (Acrobat) */
function segnaStato(ctx, x, s, autore, ora) {
  const { PDFString } = PDFLib;
  conRiferimento(ctx, x);
  x.pagina.node.Annots().push(
    ctx.register(
      ctx.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: x.rect,
        F: 30,
        P: x.pagina.ref,
        T: testoPdf(autore),
        Contents: testoPdf(`${s === 'None' ? 'Nessuno' : 'Completato'} impostato da ${autore}`),
        NM: PDFString.of(nomeNuovo()),
        M: PDFString.of(ora),
        CreationDate: PDFString.of(ora),
        IRT: x.suoi.get(autore) || x.r,
        State: testoPdf(s),
        StateModel: testoPdf('Review'),
        AP: ctx.obj({ N: modulo(ctx, 20, 20, 0, '') }),
      }),
    ),
  );
}
/* una risposta è una nota legata al commento (IRT): Acrobat la mostra sotto, nella stessa conversazione. Ha un aspetto vuoto,
   perché chi non conosce le risposte non disegni una seconda nota sopra la prima */
function rispondi(ctx, x, r, autore, ora) {
  const { PDFName, PDFString } = PDFLib;
  conRiferimento(ctx, x);
  const ref = ctx.nextRef(),
    fin = ctx.nextRef(),
    [x0, , , y1] = x.rect,
    R = x.sub === 'Text' ? x.rect : [x0, y1 - 20, x0 + 20, y1];
  ctx.assign(
    ref,
    ctx.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Name: 'Comment',
      Rect: R,
      F: 28,
      P: x.pagina.ref,
      C: [1, 0.82, 0],
      T: testoPdf(autore || 'file360'),
      Contents: testoPdf(r.testo),
      Subj: testoPdf('Risposta'),
      NM: PDFString.of(r.id || nomeNuovo()),
      M: PDFString.of(ora),
      CreationDate: PDFString.of(ora),
      IRT: x.r,
      RT: PDFName.of('R'),
      Popup: fin,
      Open: false,
      AP: ctx.obj({ N: modulo(ctx, 20, 20, 0, '') }),
    }),
  );
  ctx.assign(fin, ctx.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [x0 + 24, y1 - 100, x0 + 204, y1], F: 28, Parent: ref, Open: false }));
  x.pagina.node.Annots().push(ref);
  x.pagina.node.Annots().push(fin);
}
