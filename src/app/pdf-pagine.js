import { PDFLib } from './librerie.js';
/* Le pagine dentro un PDF aperto con pdf-lib: cambiarne l'ordine o toglierne senza passare a un documento nuovo (moduli,
   segnalibri e collegamenti restano), e togliere davvero dal file ciò che non serve più. */
const EREDITATE = ['Resources', 'MediaBox', 'CropBox', 'Rotate'];

/* le pagine nell'ordine dato (PDFPage di questo documento; anche nuove, anche meno di prima).
   Ciò che una pagina eredita dal suo ramo (formato, caratteri) resta con lei anche cambiando posto */
export function riordinaPagine(pdf, ordine) {
  const pp = pdf.getPages();
  for (const p of ordine)
    for (const k of EREDITATE) {
      const n = PDFLib.PDFName.of(k),
        v = p.node.has(n) ? null : p.node.getInheritableAttribute(n);
      if (v) p.node.set(n, v);
    }
  for (let i = pp.length - 1; i >= 0; i--) pdf.removePage(i);
  ordine.forEach(p => pdf.addPage(p));
}

/* pdf-lib toglie la pagina dall'elenco ma ne lascia il contenuto nel file: qui si toglie davvero, con i campi dei moduli che
   stavano solo lì e tutto ciò che non è più raggiungibile. via: le pagine (PDFPage) già tolte dall'elenco */
export function spazza(pdf, via) {
  const { PDFName, PDFArray, PDFDict, PDFRef, PDFStream } = PDFLib,
    N = x => PDFName.of(x),
    ctx = pdf.context;
  const persi = new Set();
  for (const p of via) {
    const a = p.node.lookup(N('Annots'));
    if (a instanceof PDFArray) a.asArray().forEach(r => r instanceof PDFRef && persi.add(r));
  }
  // i campi: via i riquadri delle pagine tolte, e il campo intero se non ne ha altri
  const resta = ref => {
    if (persi.has(ref)) return false;
    const d = ctx.lookup(ref),
      kids = d instanceof PDFDict ? d.lookup(N('Kids')) : null;
    if (!(kids instanceof PDFArray) || !kids.size()) return true;
    const l = kids.asArray(),
      buoni = l.filter(resta);
    if (buoni.length < l.length) d.set(N('Kids'), ctx.obj(buoni));
    return buoni.length > 0;
  };
  const form = pdf.catalog.lookup(N('AcroForm')),
    campi = form instanceof PDFDict ? form.lookup(N('Fields')) : null;
  if (persi.size && campi instanceof PDFArray) form.set(N('Fields'), ctx.obj(campi.asArray().filter(resta)));
  via.forEach(p => ctx.delete(p.ref));
  // ciò che resta si raggiunge dalla radice del documento
  const visti = new Set(),
    coda = Object.values(ctx.trailerInfo).filter(Boolean);
  while (coda.length) {
    const o = coda.pop();
    if (o instanceof PDFRef) {
      if (visti.has(o)) continue;
      visti.add(o);
      const v = ctx.lookup(o);
      if (v) coda.push(v);
    } else if (o instanceof PDFStream) coda.push(o.dict);
    else if (o instanceof PDFDict) coda.push(...o.values());
    else if (o instanceof PDFArray) coda.push(...o.asArray());
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!visti.has(ref)) ctx.delete(ref);
}
