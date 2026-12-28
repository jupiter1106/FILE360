import { parseRanges } from '../attrezzi-pdf.js';
import { loadLib, saveDoc } from '../avvio.js';
import { PDFLib, degrees } from '../librerie.js';
import { misure } from './unione.js';
/* Passaggi › com'era lo strumento, quando il documento sotto è cambiato.
   Ogni passaggio tiene lo stato con cui è stato fatto (v.stato), per riaprirlo con la matita. Se si toglie o si cambia un
   passaggio che stava prima, le pagine possono essere altre, in un altro ordine o girate: qui lo stato si porta sulle pagine
   di adesso. Le posizioni sono in punti della pagina come si vedeva allora: se una pagina adesso è girata (o ritagliata) in
   un altro modo, lo stato si porta dietro com'era (vista), lo strumento si riapre con la pagina messa così e, applicando,
   la pagina torna com'è adesso. */

// numeri di pagina scritti a mano («1-3, 5»), sulle stesse pagine dove sono adesso; '' se non ce n'è più nessuna
export function paginePortate(testo, corr) {
  let l;
  try {
    l = parseRanges(testo, Math.max(...corr.map(b => (b ?? -1) + 1))).flat();
  } catch {
    return testo;
  }
  l = [...new Set(l.map(n => corr.indexOf(n - 1) + 1).filter(Boolean))].sort((a, b) => a - b);
  // di nuovo come intervalli: 1,2,3,5 → 1-3, 5
  const g = [];
  for (const n of l) g.at(-1)?.[1] === n - 1 ? (g.at(-1)[1] = n) : g.push([n, n]);
  return g.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(', ');
}

/* corr: per ogni pagina di adesso, quale pagina di prima è (null: non c'era). Una pagina di prima che adesso c'è due volte
   porta il suo lavoro sulla prima delle due, come fa unisci() */
const daQui = corr => {
  const m = new Map();
  corr.forEach((b, i) => b != null && !m.has(b) && m.set(b, i));
  return m;
};
const perPagina = (arr, corr, dove) => corr.map((b, i) => (b != null && dove.get(b) === i ? arr[b] : null) || []);
const conPagina = (l, dove, da) => (l || []).flatMap(x => (dove.has(x.page - da) ? [{ ...x, page: dove.get(x.page - da) + da }] : []));
const PORTA = {
  // pi0: la pagina da cui si ritagliano le righe di una scansione portate in un'altra
  modifica: (s, corr, dove) =>
    perPagina(s, corr, dove).map(l => l.flatMap(x => (x.pi0 == null ? [x] : dove.has(x.pi0) ? [{ ...x, pi0: dove.get(x.pi0) }] : []))),
  oscura: (s, corr, dove) => (Array.isArray(s) ? perPagina(s, corr, dove) : { ...s, aree: perPagina(s.aree, corr, dove) }),
  moduli: (s, corr, dove) => ({ ...s, layout: conPagina(s.layout, dove, 0), objs: conPagina(s.objs, dove, 0) }),
  annota: (s, corr, dove) => (Array.isArray(s) ? conPagina(s, dove, 1) : { ...s, anns: conPagina(s.anns, dove, 1) }),
  // le pagine tolte o spostate dentro «Impagina»; quelle che non c'erano vanno in fondo
  impagina: ({ seq, ...s }, corr, dove) => {
    if (!seq) return s;
    const l = seq.flatMap(b => (dove.has(b) ? [dove.get(b)] : []));
    corr.forEach((b, i) => b == null && l.push(i));
    return { ...s, seq: l };
  },
  ocr: (s, corr, dove) => ({
    ...s,
    ...(s.rangeText ? { rangeText: paginePortate(s.rangeText, corr) || `1-${corr.length}` } : {}),
    migliora: (s.migliora || []).flatMap(p => (dove.has(p - 1) ? [dove.get(p - 1) + 1] : [])),
    corrette: (s.corrette || []).flatMap(([k, v]) => {
      const [p, posto] = k.split('|');
      return dove.has(p - 1) ? [[`${dove.get(p - 1) + 1}|${posto}`, v]] : [];
    }),
  }),
  migliora: (s, corr, dove) => ({ ...s, pagine: corr.map((b, i) => (b != null && dove.get(b) === i && s.pagine?.[b]) || null) }),
};
// gli strumenti che ricordano dei punti della pagina
const CON_POSTI = new Set(['modifica', 'moduli', 'oscura', 'annota']);
const stessa = (a, b) => a.rot === b.rot && [...a.media, ...a.crop].every((x, i) => Math.abs(x - [...b.media, ...b.crop][i]) < 0.01);

/* prima, adesso: byte del documento su cui il passaggio è stato fatto e di quello su cui sta ora */
export async function portaStato(v, corr, { prima, adesso, letti }) {
  if (!v.stato || !PORTA[v.tool]) return null;
  const { vista: era, ...stato } = v.stato,
    dove = daQui(corr);
  if (!corr.every((b, i) => b === i)) stato.state = JSON.stringify(PORTA[v.tool](JSON.parse(stato.state), corr, dove));
  if (CON_POSTI.has(v.tool)) {
    const [B, O] = await Promise.all([misure(prima, letti), misure(adesso, letti)]),
      vista = corr.map((b, i) => {
        const x = b == null ? null : (era?.[b] ?? B[b]);
        return x && !stessa(x, O[i]) ? x : null;
      });
    if (vista.some(Boolean)) stato.vista = vista;
  }
  return stato;
}

// le pagine messe come dice «come» (una per pagina; null: resta com'è) → byte
export async function metti(bytes, come) {
  const pdf = await loadLib(bytes),
    N = PDFLib.PDFName.of;
  pdf.getPages().forEach((p, i) => {
    const c = come[i];
    if (!c) return;
    p.setRotation(degrees(c.rot));
    p.node.set(N('MediaBox'), pdf.context.obj(c.media));
    p.node.set(N('CropBox'), pdf.context.obj(c.crop));
  });
  return saveDoc(pdf);
}
/* un passaggio fatto con le pagine messe come allora (vista): il risultato torna com'è il documento adesso. Se lo strumento
   ha ritagliato la pagina, il ritaglio resta */
export async function rimetti(bytes, vista, base) {
  const letti = new Map(),
    [R, O] = await Promise.all([misure(bytes, letti), misure(base, letti)]);
  if (R.length !== O.length) return bytes;
  return metti(
    bytes,
    R.map((r, i) => (vista[i] ? (stessa(r, vista[i]) ? O[i] : { ...r, rot: (r.rot - vista[i].rot + O[i].rot + 360) % 360 }) : null)),
  );
}
