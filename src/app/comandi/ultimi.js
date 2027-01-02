import { Stato } from '../avvio.js';
import { lavoriSu, suFile } from './su-file.js';
import { LIMITI } from '../comprimi.js';
import { Flow } from '../documento-attivo.js';
import { IS_TOUCH, ic } from '../fondamenta.js';
import { Busy } from '../lavori.js';
import { handoff } from '../navigazione.js';
import { scegliLavori } from '../pulsante-rifai.js';
import { scriviScelte } from '../scelte-ricordate.js';
import { TOOLS } from '../strumenti-elenco.js';
import { sulDocumento, ultimiLavori } from '../ultimi-lavori.js';

/* Gli ultimi lavori in «Scrivi cosa fare»: «Word, in inglese», «Comprimi, per PEC». Un tocco apre lo strumento con quelle
   scelte e lo fa partire sul documento aperto. Quali strumenti: RIPARTONO, in ultimi-lavori.js. */

export const LINGUE = { ita: 'in italiano', eng: 'in inglese', fra: 'in francese', deu: 'in tedesco', spa: 'in spagnolo' };
const lingue = l => {
  const dette = Object.keys(LINGUE).filter(x => l?.includes(x));
  return dette.length > 2 ? `in ${dette.length} lingue` : dette.map((x, i) => (i ? LINGUE[x].slice(3) : LINGUE[x])).join(' e ');
};
const lettura = s => [lingue(s.langs), { fast: 'lettura veloce', max: 'massima precisione' }[s.quality]];
const POSTI = { t: 'in alto', b: 'in basso', l: 'a sinistra', c: 'al centro', r: 'a destra' };
const peso = n =>
  n
    ? { pec: 'per PEC', email: 'per email', portale: 'per portale' }[Object.keys(LIMITI).find(k => LIMITI[k] === n)] ||
      `sotto ${Math.round((n / 1048576) * 10) / 10} MB`
    : '';
// le scelte in due parole, solo quelle diverse dalle iniziali (s: ciò che scelte-ricordate.js ha salvato)
const DIRE = {
  word: lettura,
  ocr: lettura,
  excel: s => [s.sheets === 'one' && 'in un foglio solo', s.content === 'tables' && 'solo le tabelle'],
  immaginipdf: s => [{ images: 'solo le immagini', text: 'solo il testo', attach: 'solo gli allegati' }[s.mode], s.fmt?.toUpperCase(), s.dpi && `${s.dpi} dpi`],
  comprimi: s => [peso(s.limite), !s.limite && { lossless: 'senza perdita', strong: 'forte', extreme: 'massima' }[s.level], s.gray && 'in grigio'],
  pdfa: s => [s.part && `${s.part}b`],
  pdfppt: s => [s.mode === 'image' && 'pagine identiche'],
  pdftesto: s => [s.txt === false && 'solo HTML', s.html === false && 'solo TXT'],
  numeri: s => [s.pos && `${POSTI[s.pos[0]]} ${POSTI[s.pos[1]]}`],
  impagina: s => [
    { uniform: 'stesso formato', booklet: 'libretto', margins: 'margini', split: 'pagine doppie', poster: 'su più fogli' }[s.mode],
    !s.mode && s.n && `${s.n} per foglio`,
    s.paper && s.paper !== 'common' && s.paper.toUpperCase(),
  ],
  migliora: s => [{ gray: 'in grigio', bw: 'bianco e nero', orig: 'colori originali' }[s.mode]],
  immagini: s => [
    { letter: 'Lettera', a3: 'A3', fit: 'grandi come la foto' }[s.size],
    { portrait: 'in verticale', landscape: 'in orizzontale' }[s.orient],
    { none: 'senza margini', large: 'margini ampi' }[s.margin],
    s.quality === 'small' && 'compatta',
  ],
  fatture: s => [s.modo === 'prestazioni' ? 'prestazioni in Excel' : s.layout === 'min' && 'layout esteso'],
};
export function nomeLavoro({ id, scelte }) {
  const dette = (DIRE[id]?.(scelte) || []).filter(Boolean);
  if (!dette.length && Object.keys(scelte).length) dette.push('con le tue scelte');
  return [TOOLS[id].short || TOOLS[id].title, ...dette].join(', ');
}

/* apre uno strumento sul documento e, letto il documento, lo fa partire; daCapo: se è già aperto si riapre (altre scelte);
   files: su questi file invece che sul documento aperto */
export async function apriEParti(id, { daCapo = false, files = null } = {}) {
  const aperto = Stato.strumento === id;
  // riaprendo, il pulsante di prima non conta
  const prima = new Set(aperto && !daCapo ? [] : document.querySelectorAll('.stage .btn-run'));
  if (files) handoff(id, files);
  else if (!aperto) await Flow.go(id);
  else if (daCapo) {
    if (Flow.dirty() && !(await Flow.applyPending(null))) return;
    handoff(id, Flow.sessionFiles(id));
  }
  // (i primi istanti lo strumento può non essere ancora aperto: il suo codice arriva adesso)
  for (let i = 0; i < 100 && (Stato.strumento === id || i < 30); i += Busy.el ? 0 : 1) {
    const b = [...document.querySelectorAll('.stage .btn-run')].find(x => !prima.has(x));
    if (b && Stato.strumento === id && !b.disabled && !Busy.el) return b.click();
    await new Promise(r => setTimeout(r, 100));
  }
}

/* rifà un lavoro con le sue scelte sul documento aperto (dalla ricerca o da «Rifai») o su file che non sono un documento */
export function rifaiLavoro({ id, scelte }, files = null) {
  scriviScelte(id === 'migliora' && files?.some(f => !/\.pdf$/i.test(f.name)) ? 'migliora-foto' : id, scelte);
  if (id === 'fatture') files?.forEach(f => (f._sola = true)); // le altre fatture già in elenco restano fuori
  return apriEParti(id, { daCapo: true, files });
}
/* le voci da mettere in cima alla ricerca (nessuna se non c'è ancora un lavoro da rifare); l'ultima apre l'elenco */
export const ultimi = chiudi => {
  const su = suFile(),
    rifai = l => rifaiLavoro(l, su?.files(l.id));
  const voci = (su ? lavoriSu(su) : Flow.active() ? ultimiLavori() : []).slice(0, IS_TOUCH && innerWidth < 760 ? 3 : 5).map(x => ({
    id: x.id,
    testo: nomeLavoro(x),
    icona: ic(x.fissato ? 'fissa' : TOOLS[x.id].icon, 14),
    title: 'Parte subito, con le scelte dell’ultima volta',
    fai: () => (chiudi(), rifai(x)),
  }));
  const scegli = {
    testo: 'Fissa o togli…',
    title: 'Scegli quali lavori vedere qui e in «Rifai»',
    fai: () => (chiudi(), scegliLavori({ adatto: su?.adatto || sulDocumento, rifai })),
  };
  return voci.length ? [...voci, scegli] : [];
};
