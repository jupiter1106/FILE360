import { Moduli, Stato } from '../avvio.js';
import { pulisci, uno, vuoto } from '../comandi.js';
import { LINGUE, nomeLavoro } from './ultimi.js';
import { LIVELLI } from '../comprimi.js';
import { Flow, docAttivo } from '../documento-attivo.js';
import { routeId } from '../navigazione.js';
import { pulsanteRifai } from '../pulsante-rifai.js';
import { scelteDi } from '../scelte-ricordate.js';
import { TOOLS } from '../strumenti-elenco.js';
import { giaFatto, ultimiLavori } from '../ultimi-lavori.js';
/* «Scrivi cosa fare» e «Rifai» su ciò che non è il documento aperto: la foto, la fattura o il file che si guarda nel visore,
   oppure più file insieme («Con questi file puoi», la galleria del visore). E la frase che dice uno strumento con le sue
   scelte («word in inglese», «excel solo le tabelle», «in PDF senza margini»): vale anche con un documento aperto. */

/* ---------- su che cosa si lavora ----------
   { n, adatto(id): lo strumento lavora su tutti, suo(id): proprio su questo tipo di file (non sul PDF che se ne vede),
     files(id): i file da dargli }; null con un documento aperto o con uno strumento davanti */
export function suFile() {
  if (Stato.strumento) return null;
  const dove = routeId();
  const su = dove === 'apri' ? Moduli.ApriVisore?.suFile() : dove ? null : docAttivo.WB;
  return Array.isArray(su) ? (su.length ? insieme(su) : null) : su;
}
function insieme(l) {
  const ok = l.map(f => Flow.compatibili([f]));
  const adatto = id => (l.length === 1 || TOOLS[id].multiple) && ok.every(x => x.includes(id));
  return { n: l.length, adatto, suo: adatto, files: () => [...l] };
}
// a parole, nei titoli della ricerca
export function suCosa() {
  const su = suFile();
  return su?.n > 1 ? `questi ${su.n} file` : `«${su ? su.files()[0].name : Flow.current().name}»`;
}
// i lavori già fatti che vanno bene qui: prima quelli fissati, poi quelli per questo tipo di file
export function lavoriSu({ adatto, suo }) {
  const posto = l => (l.fissato ? 0 : suo(l.id) ? 1 : 2);
  return ultimiLavori(adatto).sort((a, b) => posto(a) - posto(b));
}
/* «Rifai su tutti: Word, in inglese», sopra le funzioni per più file insieme */
export function rifaiSuTutti(posto, margin) {
  const su = suFile();
  if (!su || !lavoriSu(su).length || su.files().every(giaFatto)) return;
  const b = pulsanteRifai({ primo: () => lavoriSu(su)[0], adatto: su.adatto, files: su.files, tutti: su.n > 1 });
  Object.assign(b.style, { maxWidth: '420px', margin });
  posto.replaceChildren(b);
}

/* ---------- lo strumento detto con le sue scelte ----------
   Una scelta undefined torna a quella iniziale; quelle non dette restano come l'ultima volta (si leggono nel titolo) */
const VERBO = /^(?:(?:ri)?fai|converti|trasforma|esporta|salva|porta|metti|leggi|riconosci)(?:l[oaie])?\b/;
const COSA =
  /^ ?(?:(?:il|lo|la|i|gli|le|quest[oaie]|tutt[oaie]|mi) )*(?:(?:documento|documenti|file|foto|immagin[ei]|scansion[ei]|pdf|fattur[ae]) )?(?=(?:in|come|a) )/;
const QUANTI = { quattro: 4, sei: 6, nove: 9 };
// [strumento, come si dice, { scelte }, solo per questo tipo di file]: il primo che va bene qui
const NOMI = [
  ['immagini', /^(?:un )?(?:solo )?pdf\b/, {}, 'img'],
  ['fatture', /^(?:un )?pdf\b/, { modo: undefined }, 'fattura'],
  ['fatture', /^(?:excel|xlsx?)\b/, { modo: 'prestazioni' }, 'fattura'],
  ['fatture', /^prestazioni\b(?: in excel)?/, { modo: 'prestazioni' }],
  ['word', /^(?:word|docx?)\b/],
  ['excel', /^(?:excel|xlsx?|foglio di calcolo)\b/],
  ['ocr', /^(?:ocr|ricercabil[ei]|(?:il )?testo ricercabile)\b/],
  ['pdfppt', /^(?:power ?point|pptx?)\b/],
  ['immaginipdf', /^(?:jpe?g|png)\b/],
  ['immaginipdf', /^(?:immagin[ei]|foto)\b/],
  ['pdftesto', /^(?:txt|testo)\b/, { txt: undefined, html: false }],
  ['pdftesto', /^html\b/, { html: undefined, txt: false }],
  ['impagina', /^(?:(2|4|6|9|due|quattro|sei|nove) (?:pagine )?(?:per|a) foglio|libretto)\b/],
  ['migliora', /^migliora(?:re)?\b(?: (?:il |la |le )?(?:foto|scansion[ei]|immagin[ei]|qualita))?/],
  ['estrattoconto', /^(?:estratt[oi] conto|movimenti)\b/],
  ['visure', /^visur[ae]\b/],
  ['laboratorio', /^(?:refert[oi]|analisi (?:del sangue|di laboratorio))\b/],
  ['f24', /^f24\b/],
  ['estrai', /^(?:estrai )?(?:i )?dati\b/],
];
const GRIGIO = [/\b(?:in )?(?:scala di )?grigi[oa]?\b/, { gray: true }];
const ACCURATEZZA = [
  [/\b(?:lettura )?veloce\b/, { quality: 'fast' }],
  [/\b(?:alla |con (?:la )?)?massima (?:precisione|qualita)\b/, { quality: 'max' }],
];
const SCELTE = {
  word: ACCURATEZZA,
  ocr: ACCURATEZZA,
  excel: [
    [/\b(?:in )?un (?:solo foglio|foglio solo|foglio)\b/, { sheets: 'one' }],
    [/\b(?:solo )?(?:le )?tabelle\b/, { content: 'tables' }],
  ],
  immaginipdf: [GRIGIO, [/\b(72|100|150|200|300|600) ?dpi\b/, m => ({ dpi: +m[1] })]],
  pdfppt: [[/\bpagine identiche\b/, { mode: 'image' }]],
  immagini: [
    [/\b(?:formato )?a4\b/, { size: undefined }],
    [/\b(?:formato )?a3\b/, { size: 'a3' }],
    [/\b(?:formato )?lettera\b/, { size: 'letter' }],
    [/\b(?:in )?verticale\b/, { orient: 'portrait' }],
    [/\b(?:in )?orizzontale\b/, { orient: 'landscape' }],
    [/\bsenza margini\b/, { margin: 'none' }],
    [/\b(?:con )?margini ampi\b/, { margin: 'large' }],
    [/\bcompatt[oa]\b/, { quality: 'small' }],
  ],
  fatture: [[/\b(?:layout )?esteso\b/, { layout: 'min' }]],
  migliora: [
    [/\b(?:in )?bianco e nero\b/, { mode: 'bw' }],
    [/\b(?:in )?(?:scala di )?grigi[oa]?\b/, { mode: 'gray' }],
    [/\b(?:con i )?colori originali\b/, { mode: 'orig' }],
  ],
};
/* t: la frase già ripulita; { adatto, tipo }: su che cosa → { id, scelte, certo: non è solo il nome dello strumento } */
export function lavoroDetto(t, { adatto, tipo }) {
  const verbo = t.match(VERBO)?.[0] || '';
  let r0 = t.slice(verbo.length).trim();
  if (verbo) r0 = r0.replace(COSA, '');
  const nuda = r0.replace(/^(?:in|come|a) /, ''),
    conIn = nuda !== r0;
  for (const [id, nome, sue, solo] of NOMI) {
    const m = (!solo || solo === tipo) && adatto(id) && nuda.match(nome);
    if (!m) continue;
    let r = nuda.slice(m[0].length),
      certo = !!verbo || conIn || /^\d| in /.test(m[0]);
    const dette = { ...sue };
    for (const [re, s] of SCELTE[id] || []) {
      const x = r.match(re);
      if (!x) continue;
      Object.assign(dette, typeof s === 'function' ? s(x) : s);
      r = r.replace(re, ' ');
      certo = true;
    }
    if (id === 'word' || id === 'ocr') {
      const lingue = Object.keys(LINGUE).filter(l => {
        const re = new RegExp(`\\b(?:(?:in|dal|dall')\\s*)?(?:lingua )?${LINGUE[l].slice(3)}\\b`);
        return re.test(r) && (r = r.replace(re, ' '));
      });
      if (lingue.length) ((dette.langs = lingue.join() === 'ita' ? undefined : lingue), (certo = true));
    }
    if (id === 'impagina') Object.assign(dette, /libretto/.test(m[0]) ? { mode: 'booklet' } : { mode: undefined, n: quanteDette(m[1]) });
    if (id === 'immaginipdf' && /^(?:jpe?g|png)/.test(m[0])) Object.assign(dette, { mode: undefined, fmt: m[0] === 'png' ? 'png' : undefined });
    if (!vuoto(r)) continue;
    return { ...conLeScelte(id, dette, tipo), certo };
  }
  return null;
}
const quanteDette = s => (/^(?:2|due)$/.test(s) ? undefined : QUANTI[s] || +s);
// (Migliora ricorda a parte le scelte per le foto)
const conLeScelte = (id, dette, tipo) => {
  const sue = scelteDi(id === 'migliora' && tipo === 'img' ? 'migliora-foto' : id);
  return { id, scelte: Object.fromEntries(Object.entries({ ...sue, ...dette }).filter(([, v]) => v !== undefined)) };
};

/* gli stessi comandi che si danno a un documento, quando sono un lavoro intero («comprimi per PEC», «rendi ricercabile») */
function daComando(c) {
  const { opz = {} } = c;
  if (c.fai === 'comprimi')
    return conLeScelte('comprimi', c.limite ? { limite: c.limite, level: undefined } : { limite: undefined, level: c.da === 1 ? undefined : LIVELLI[c.da].id });
  if (c.fai === 'ocr') return conLeScelte('ocr', {});
  if (c.fai === 'pdfa') return conLeScelte('pdfa', { part: c.parte === 1 ? undefined : c.parte });
  // «da 5» e «senza copertina» non sono fra le scelte che lo strumento ricorda: si dicono con il documento aperto
  if (c.fai === 'numeri' && !('start' in opz) && !opz.skipFirst) return conLeScelte('numeri', { pos: opz.pos === 'bc' ? undefined : opz.pos });
  return null;
}

/* la frase capita su un file del visore o su più file → un comando come quelli di capisci(), oppure null */
export function capisciSuFile(frase, su) {
  const t = pulisci(frase),
    generi = new Set(su.files().map(Flow.kindOf));
  let l = lavoroDetto(t, { adatto: su.adatto, tipo: generi.size === 1 ? [...generi][0] : null });
  if (!l) {
    const c = uno(frase);
    l = c && daComando(c);
    if (!l || !su.adatto(l.id)) return null;
    l.certo = c.sicuro;
  }
  return comandoDi(l, su.n > 1 ? `parte subito, su tutti e ${su.n} i file` : 'parte subito, sul file che stai guardando', () => su.files(l.id));
}
export const comandoDi = ({ id, scelte, certo }, desc, files = null) => {
  const c = { titolo: nomeLavoro({ id, scelte }), desc, icona: TOOLS[id].icon, tool: id, sicuro: certo };
  return { ...c, fai: 'converti', fuori: true, lavoro: { id, scelte }, files, ko: '', passi: [{ ...c, fai: 'converti', fuori: true }], toccate: [''] };
};

/* qualche frase da provare: quelle che qui si possono fare, per lo più proprio su questo tipo di file */
const FRASI = [
  'in PDF senza margini',
  'in PDF',
  'prestazioni in Excel',
  'word in inglese',
  'migliora in bianco e nero',
  'comprimi per PEC',
  'rendi ricercabile',
  'excel in un foglio solo',
  'estrai i dati',
  'in PNG',
];
export function esempiSuFile(su, gia, quante) {
  const visti = new Set();
  const l = FRASI.filter(f => {
    const { tool, lavoro } = capisciSuFile(f, su) || {},
      chi = tool + (lavoro?.scelte.modo ?? '');
    return tool && (su.suo(tool) || ['comprimi', 'immaginipdf'].includes(tool)) && !gia.includes(tool) && !visti.has(chi) && visti.add(chi);
  });
  // venti fatture: l'unico strumento adatto è già fra i lavori, ma si può dire in due modi
  return l.length || !gia.length ? l.slice(0, Math.max(2, quante)) : esempiSuFile(su, [], quante);
}
