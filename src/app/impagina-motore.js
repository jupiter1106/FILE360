import { inParallel, openPdf, parallelSlots, pdfWithPages } from './attrezzi-pdf.js';
import { Impose, PAPER } from './impose.js';
import { PDFDocument } from './librerie.js';
/* Impagina senza interfaccia: le misure delle pagine, i fogli e il PDF. Lo usano lo strumento e i passaggi del documento, che
   rifanno l'impaginazione con le stesse scelte quando cambia ciò che c'era prima (passaggi/rifatti.js). */

// formati delle pagine come si vedono (rotazione e ritaglio compresi)
export async function misurePagine(bytes) {
  const lib = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  return lib.getPages().map(pg => {
    const cb = pg.getCropBox(),
      r = ((pg.getRotation().angle % 360) + 360) % 360;
    return r % 180 ? { w: cb.height, h: cb.width } : { w: cb.width, h: cb.height };
  });
}
// per rifilare serve sapere dov'è il contenuto di ogni pagina
export const servonoMargini = st => st.mode === 'margins' && st.mType === 'crop';
export function marginiBianchi(pdfjs, N, avanza = () => {}) {
  let fatte = 0;
  return inParallel(
    Array.from({ length: N }, (_, i) => i),
    parallelSlots(N),
    async i => {
      const r = await Impose.contentBox(pdfjs, i + 1).catch(() => null);
      avanza(++fatte);
      return r;
    },
  );
}
// si impagina la sequenza scelta (seq: indici delle pagine): nei fogli i numeri sono quelli delle pagine del documento
export function fogli(sizes, st, seq, crops) {
  const sheets = Impose.plan(
    seq.map(i => sizes[i]),
    st,
    crops ? seq.map(i => crops[i]) : null,
  );
  sheets.forEach(sh => sh.items.forEach(it => (it.p = seq[it.p])));
  return sheets;
}
export const tuttePagine = (seq, N) => seq.length === N && seq.every((p, i) => p === i);
export async function impaginaPdf(bytes, sheets, seq, N, onProgress) {
  if (tuttePagine(seq, N)) return Impose.build(bytes, sheets, { onProgress });
  // pagine tolte o riordinate: prima un PDF con le pagine scelte, nell'ordine scelto (segnalibri e moduli restano)
  const at = new Map(seq.map((p, i) => [p, i]));
  return Impose.build(
    await pdfWithPages(bytes, seq),
    sheets.map(sh => ({ ...sh, items: sh.items.map(it => ({ ...it, p: at.get(it.p) })) })),
    { onProgress },
  );
}
export const suffisso = st =>
  ({
    uniform: st.paper === 'common' ? 'uniforme' : PAPER[st.paper][2].toLowerCase(),
    nup: `${st.n}-per-foglio`,
    booklet: 'libretto',
    margins: st.mType === 'add' ? 'margini' : 'rifilato',
    split: 'pagine-singole',
    poster: 'su-più-fogli',
  })[st.mode];

/* le stesse scelte su un altro documento → { sheets, bytes } (bytes null: le pagine sono già a posto) */
export async function rifaiImpagina(bytes, { seq, ...st }, { solo = false, avanza } = {}) {
  const sizes = await misurePagine(bytes),
    N = sizes.length,
    ordine = seq?.filter(p => p < N) || Array.from({ length: N }, (_, i) => i);
  let crops = null;
  if (servonoMargini(st)) {
    const d = await openPdf(new File([bytes], 'documento.pdf', { type: 'application/pdf' }));
    try {
      crops = await marginiBianchi(d.pdfjs, N);
    } finally {
      d.pdfjs.destroy?.();
    }
  }
  const sheets = fogli(sizes, st, ordine, crops);
  if (solo) return { sheets };
  const uguale = sheets.every(s => s.same) && tuttePagine(ordine, N);
  return { sheets, bytes: uguale || !sheets.length ? null : await impaginaPdf(bytes, sheets, ordine, N, avanza) };
}
