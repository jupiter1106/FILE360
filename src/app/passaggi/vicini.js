import { openPdf } from '../attrezzi-pdf.js';
import { DPR } from '../avvio.js';
import { Flow } from '../documento-attivo.js';
import { IS_TOUCH } from '../fondamenta.js';
import { PER_DUE, cosaCambia } from './confronto.js';
/* Passaggi › i vicini già pronti. Mentre si guarda un passaggio, quelli accanto si aprono e si disegna la pagina che si
   vedrà, uno alla volta e solo da fermi: cliccandoci (o con «Annulla» e «Ripeti») il cambio è immediato anche con centinaia
   di pagine. I disegni fatti si tengono: tornando su un passaggio già visto la pagina c'è già. */
const QUANTI = IS_TOUCH ? 2 : 4, // passaggi tenuti aperti
  PUNTI = IS_TOUCH ? 8e6 : 32e6, // punti di tutte le pagine disegnate da tenere (4 byte l'uno)
  PESO = IS_TOUCH ? 15e6 : 40e6; // byte, tutti insieme
const aperti = new Map(); // passaggio → documento
let tele = [], // [{ bytes, n, k, c }], la più vecchia prima
  giro = 0,
  disegno = null;

// il disegno della pagina n di un passaggio, alla misura k se c'è (sennò a un'altra: si vede subito e poi si rifà nitida)
const uguale = (a, b) => Math.abs(a / b - 1) < 0.002;
export function disegnata(v, n, k) {
  const l = tele.filter(t => t.bytes === v.bytes && t.n === n),
    t = l.find(t => uguale(t.k, k)) || l.at(-1);
  if (!t) return null;
  tele = [...tele.filter(x => x !== t), t];
  return { c: t.c, giusta: uguale(t.k, k) };
}
export function tieni(v, n, k, c) {
  tele = [...tele.filter(t => !(t.bytes === v.bytes && t.n === n && uguale(t.k, k))), { bytes: v.bytes, n, k, c }];
  let punti = 0;
  const da = tele.findLastIndex(t => (punti += t.c.width * t.c.height) > PUNTI);
  tele = tele.slice(da + 1);
}
// quel che serve al visore: i disegni del passaggio che sta mostrando
export const teleDi = v => ({ di: (n, k) => disegnata(v, n, k), tieni: (n, k, c) => tieni(v, n, k, c) });
// si cambia passaggio (o si esce): quel che si stava preparando aspetta
export function fermaVicini() {
  giro++;
  disegno?.cancel();
  disegno = null;
}
export function lasciaVicini() {
  fermaVicini();
  tele = [];
  for (const d of aperti.values()) d.pdfjs.destroy();
  aperti.clear();
  visti.clear();
}

/* il riquadro che avrà la pagina di un altro passaggio: col confronto il pannello di destra si chiude per ora e in cima c'è
   la riga delle pagine cambiate; sull'originale è il contrario (spazio-lavoro/pannello.js). Si ricorda com'era l'ultima
   volta; la prima si stima con i bordi del pannello e della riga (se la stima è sbagliata la pagina si rifà nitida) */
const visti = new Map(),
  BORDI = 34,
  RIGA = 56;
function riquadro(viewer, conRiga) {
  const ws = viewer.el.closest('.ws'),
    ora = !!viewer.el.querySelector('.sl-cambi'),
    chiave = si => `${si} ${innerWidth}×${innerHeight}`,
    { clientWidth, clientHeight } = viewer.scroll,
    qui = { clientWidth, clientHeight, solo: viewer.solo() };
  visti.set(chiave(ora), qui);
  if (ora === conRiga) return qui;
  const lato = ws?.querySelector(':scope > .side')?.offsetWidth || 0; // 0: è già chiuso
  return (
    visti.get(chiave(conRiga)) || {
      clientWidth: clientWidth + (conRiga && lato && innerWidth > 980 ? lato + BORDI : 0),
      clientHeight: clientHeight + (conRiga ? -RIGA : RIGA),
      solo: conRiga && innerWidth > 980,
    }
  );
}
const calma = ms => new Promise(r => setTimeout(() => (window.requestIdleCallback || (f => f()))(r, { timeout: 400 }), ms));
/* viewer: il visore di Visualizza; v: il passaggio che si guarda */
export async function preparaVicini(viewer, v) {
  fermaVicini();
  const g = giro,
    basta = () => g !== giro || viewer.morto,
    l = Flow.pila(),
    io = l.indexOf(v);
  let peso = v.bytes.length;
  const scelti = l
    .filter(x => x !== v)
    .sort((a, b) => Math.abs(l.indexOf(a) - io) - Math.abs(l.indexOf(b) - io))
    .slice(0, QUANTI)
    .filter(x => (peso += x.bytes.length) < PESO);
  for (const [x, d] of aperti) if (!scelti.includes(x) && x !== v) (d.pdfjs.destroy(), aperti.delete(x));
  tele = tele.filter(t => l.some(x => x.bytes === t.bytes));
  const apri = async x => {
    if (!aperti.has(x)) {
      const d = await openPdf(Flow.fileAperto(x.bytes, x.name));
      if (basta() || aperti.has(x)) d.pdfjs.destroy();
      else aperti.set(x, d);
    }
    return aperti.get(x);
  };
  const disegna = async (x, n, affiancate, dove) => {
    const d = !basta() && (await apri(x));
    if (!d || basta() || n > d.numPages) return;
    const p = await d.pdfjs.getPage(n),
      { width, height } = p.getViewport({ scale: 1 }),
      k = viewer.scala(width, height, affiancate, dove) * DPR();
    if (basta() || disegnata(x, n, k)?.giusta) return;
    const vp = p.getViewport({ scale: k }),
      c = document.createElement('canvas');
    c.width = Math.ceil(vp.width);
    c.height = Math.ceil(vp.height);
    const cx = c.getContext('2d');
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, c.width, c.height);
    disegno = p.render({ canvasContext: cx, viewport: vp });
    await disegno.promise;
    if (!basta()) tieni(x, n, k, c);
  };
  try {
    await calma(200);
    for (const x of scelti) {
      if (basta()) return;
      // la pagina che si vedrà: questa, o la prima cambiata se il passaggio non ha toccato questa
      const n = Math.min(viewer.page, x.pages || viewer.page),
        c = x.padre && x.bytes.length < 3e6 ? await cosaCambia(x).catch(() => null) : null,
        dove = riquadro(viewer, !!x.padre),
        affiancate = !!x.padre && dove.clientWidth >= PER_DUE;
      if (basta()) return;
      const qui = c && !c.tolte.length && c.dove.length && !c.dove.some(y => y.n === n) ? c.dove[0].n : n;
      await disegna(x, qui, affiancate, dove);
      if (affiancate && c?.era[qui - 1]) await disegna(x.padre, c.era[qui - 1], true, dove);
      if (basta()) return;
      await calma(30);
    }
  } catch (e) {
    if (!basta() && e?.name !== 'RenderingCancelledException') console.warn('passaggi vicini', e);
  }
}
