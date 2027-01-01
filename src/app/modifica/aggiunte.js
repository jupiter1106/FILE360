import { pageTransform } from '../attrezzi-pdf.js';
import { loadLib, saveDoc } from '../avvio.js';
import { PDFDocument, PDFLib, degrees } from '../librerie.js';
import { PT } from '../testo-pdf.js';
/* Modifica PDF: ciò che si è aggiunto alle pagine (logo, timbro, firma, scritte, forme, tabelle nuove), da ripetere nello stesso
   punto su altri PDF (altri-file/aggiunte.js). Ogni gruppo di cose vicine diventa una pagina trasparente, scritta come
   si scrive nel documento e senza niente del documento. Ciò che si è cambiato nel suo testo resta fuori. */
const FORME = new Set(['rect', 'ellipse', 'line', 'arrow', 'pen']),
  VICINE = 18; // punti: una firma e la scritta che le sta sopra

// la pagina i del documento, vuota e dritta: restano le misure e i caratteri, che servono a scriverci
export function svuota(pdf, i) {
  const page = pdf.getPage(i),
    N = PDFLib.PDFName.of,
    ctx = pdf.context,
    { dw: W, dh: H } = pageTransform(page),
    caratteri = page.node.Resources()?.lookup(N('Font')),
    font = ctx.obj({});
  if (caratteri instanceof PDFLib.PDFDict) for (const [k, v] of caratteri.entries()) font.set(k, v);
  for (const k of page.node.keys()) if (!['/Type', '/Parent'].includes(String(k))) page.node.delete(k);
  page.node.set(N('MediaBox'), ctx.obj([0, 0, W, H]));
  page.node.set(N('CropBox'), ctx.obj([0, 0, W, H]));
  page.node.set(N('Resources'), ctx.obj({ Font: font, XObject: {}, ExtGState: {} })); // (pdf-lib vuole trovarli)
  page.node.set(N('Contents'), ctx.obj([]));
  page.node.set(N('Annots'), ctx.obj([]));
  page.setRotation(degrees(0));
  return { page, W, H, font };
}
// i caratteri che non si sono usati non partono
export function senzaCaratteriInPiu({ page, font }) {
  const scritto = PT.latin1(PT.pageContent(page));
  for (const k of font.keys()) if (!scritto.includes(`${k} `)) font.delete(k);
}

export function modificaAggiunte(md) {
  // del documento: le sue righe cambiate o spostate, i pezzi di un paragrafo che scorre, le intestazioni copiate in fondo
  const mia = (it, tabelle) =>
    it.type === 'text'
      ? !it.srcs?.length &&
        !it.blockKey &&
        !it.scan &&
        !it.flusso &&
        it.nato == null &&
        !it.numera &&
        (!it.inGrid || tabelle.has(it.inGrid)) &&
        !!md.textOf(it.runs).trim()
      : it.type === 'img' || FORME.has(it.type) || (it.type === 'white' && !it.coverOf) || (it.type === 'grid' && !it.daPdf);
  // le cose vicine restano insieme, nell'ordine in cui stanno sulla pagina
  function gruppi(l) {
    const out = [];
    for (const it of l) {
      const b = md.boxOfItem(it);
      if (!b) continue;
      let g = { its: [it], ...b };
      for (const x of [...out])
        if (x.x0 < g.x1 + VICINE && x.x1 > g.x0 - VICINE && x.y0 < g.y1 + VICINE && x.y1 > g.y0 - VICINE) {
          out.splice(out.indexOf(x), 1);
          g = { its: [...x.its, ...g.its], x0: Math.min(x.x0, g.x0), y0: Math.min(x.y0, g.y0), x1: Math.max(x.x1, g.x1), y1: Math.max(x.y1, g.y1) };
        }
      g.its.sort((a, c) => l.indexOf(a) - l.indexOf(c));
      out.push(g);
    }
    return out;
  }
  /* → null: non si è aggiunto niente; { pdf, N, gruppi: [{ i: pagina (da 0), W, H, x0, y0, x1, y1 }] nell'ordine delle pagine di
     pdf, conta, resta: si è fatto anche altro, che non si ripete } */
  async function aggiunte() {
    const N = md.N - (md.aggiunte || 0),
      trovati = [],
      conta = { immagini: 0, testi: 0, tabelle: 0, disegni: 0 };
    let resta = md.readFixed.size > 0;
    md.items.forEach((l, i) => {
      const tabelle = new Set(l.filter(x => x.type === 'grid' && !x.daPdf).map(x => x.id)),
        mie = i < N ? l.filter(it => mia(it, tabelle)) : [];
      resta ||= l.some(it => !mie.includes(it) && !(it.type === 'text' && !it.srcs?.length && !md.textOf(it.runs).trim()));
      for (const it of mie) if (it.type !== 'white' && !it.inGrid) conta[{ img: 'immagini', text: 'testi', grid: 'tabelle' }[it.type] || 'disegni']++;
      gruppi(mie).forEach((g, giro) => trovati.push({ i, giro, ...g }));
    });
    if (!Object.values(conta).some(Boolean)) return null;
    const base = await loadLib(md.doc.bytes),
      misure = base.getPages().map(p => pageTransform(p)),
      out = await PDFDocument.create(),
      immagini = new Map();
    // un gruppo per pagina alla volta: lo stesso logo su tutte le pagine si copia una volta sola
    trovati.sort((a, b) => a.giro - b.giro || a.i - b.i);
    for (const [k, { i, its, giro }] of trovati.entries()) {
      const vuota = svuota(base, i),
        { H } = vuota,
        testi = its.filter(x => x.type === 'text'),
        r = testi.length ? await md.applyTextItems(base, i, i, { its, vt: [1, 0, 0, -1, 0, H] }) : null;
      await md.altriPagina(base, i, i, r?.under, immagini, its);
      senzaCaratteriInPiu(vuota);
      if (trovati[k + 1]?.giro !== giro)
        for (const cp of await out.copyPages(
          base,
          trovati.filter(g => g.giro === giro).map(g => g.i),
        ))
          out.addPage(cp);
    }
    const img = {};
    for (const it of trovati.flatMap(g => g.its))
      if (it.type === 'img') {
        const { file } = md.imgStore.get(it.img);
        img[it.img] ||= { type: file.type, name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
      }
    return {
      its: JSON.stringify(trovati.map(g => g.its)),
      img,
      pdf: await saveDoc(out),
      N,
      gruppi: trovati.map(({ i, x0, y0, x1, y1 }) => ({ i, W: misure[i].dw, H: misure[i].dh, x0, y0, x1, y1 })),
      conta,
      resta,
    };
  }
  Object.assign(md, { aggiunteFatte: aggiunte });
}
