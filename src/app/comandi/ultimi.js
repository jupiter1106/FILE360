import { Stato } from '../avvio.js';
import { LIMITI } from '../comprimi.js';
import { Flow, takesPdf } from '../documento-attivo.js';
import { IS_TOUCH, h, ic } from '../fondamenta.js';
import { Busy } from '../lavori.js';
import { handoff } from '../navigazione.js';
import { rimettiScelte, ultimiLavori } from '../scelte-ricordate.js';
import { TOOLS } from '../strumenti-elenco.js';
/* Gli ultimi lavori in «Scrivi cosa fare»: «Word, in inglese», «Comprimi, per PEC». Un tocco apre lo strumento con quelle
   scelte e lo fa partire sul documento aperto. Solo strumenti che non chiedono altro (niente password, aree, altri file). */

const LINGUE = { ita: 'in italiano', eng: 'in inglese', fra: 'in francese', deu: 'in tedesco', spa: 'in spagnolo' };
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
  estrai: () => [],
  estrattoconto: () => [],
  visure: () => [],
  f24: () => [],
  laboratorio: () => [],
  numeri: s => [s.pos && `${POSTI[s.pos[0]]} ${POSTI[s.pos[1]]}`],
  impagina: s => [
    { uniform: 'stesso formato', booklet: 'libretto', margins: 'margini', split: 'pagine doppie', poster: 'su più fogli' }[s.mode],
    !s.mode && s.n && `${s.n} per foglio`,
    s.paper && s.paper !== 'common' && s.paper.toUpperCase(),
  ],
  migliora: s => [{ gray: 'in grigio', bw: 'bianco e nero', orig: 'colori originali' }[s.mode]],
};
function nome({ id, scelte }) {
  const dette = DIRE[id](scelte).filter(Boolean);
  if (!dette.length && Object.keys(scelte).length) dette.push('con le tue scelte');
  return [TOOLS[id].short || TOOLS[id].title, ...dette].join(', ');
}

/* apre uno strumento sul documento e, letto il documento, lo fa partire; daCapo: se è già aperto si riapre (altre scelte) */
export async function apriEParti(id, { daCapo = false } = {}) {
  const aperto = Stato.strumento === id;
  // riaprendo, il pulsante di prima non conta
  const prima = new Set(aperto && !daCapo ? [] : document.querySelectorAll('.stage .btn-run'));
  if (!aperto) await Flow.go(id);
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

const vale = l => DIRE[l.id] && TOOLS[l.id] && takesPdf(l.id) && !(l.id === 'numeri' && Flow.fatto('numeri'));
/* il gruppo da mettere in cima alla ricerca (null se non c'è ancora un lavoro da rifare) */
export function ultimi(chiudi) {
  const l = ultimiLavori()
    .filter(vale)
    .slice(0, IS_TOUCH && innerWidth < 760 ? 3 : 5);
  if (!l.length) return null;
  const rifai = x => {
    chiudi();
    rimettiScelte(x.id, x.scelte);
    return apriEParti(x.id, { daCapo: true });
  };
  return {
    quali: l.map(x => x.id),
    nodi: [
      h('div', { class: 'cmd-group' }, `Rifai su «${Flow.current().name}»`),
      h(
        'div',
        { class: 'cmd-empty-tags cmd-ultimi' },
        l.map(x =>
          h('button', { type: 'button', title: 'Parte subito, con le scelte dell’ultima volta', onclick: () => rifai(x) }, ic(TOOLS[x.id].icon, 14), nome(x)),
        ),
      ),
    ],
  };
}
