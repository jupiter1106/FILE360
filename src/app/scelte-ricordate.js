import { Stato, toast } from './avvio.js';
import { Flow, docAttivo, takesPdf } from './documento-attivo.js';
import { h, ic } from './fondamenta.js';
import { openTool } from './navigazione.js';

/* ---------- le scelte dell'ultima volta ----------
   Chi legge sempre in inglese o converte sempre in PNG non lo sceglie ogni volta: lo strumento si apre come lo si era
   lasciato, anche dopo aver chiuso file360. Si ricordano solo le scelte fatte a mano e diverse da quelle iniziali, mai
   quelle che dipendono dal documento (pagine, nomi) o che lo strumento prende da solo. Restano in questo browser.
   Se cambia il significato dei valori di una scelta, va cambiato il nome della sua chiave: qui può esserci il valore vecchio. */
const CHIAVE = 'file360.scelte';
let viva = null; // lo strumento aperto: { id, st, chiavi, iniziali, … }

const tutte = () => {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE)) || {};
  } catch {
    return {};
  }
};
const oggetto = v => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Set);
const scritta = v => (v instanceof Set ? [...v].sort() : oggetto(v) ? { ...v } : v);
const uguali = (a, b) => JSON.stringify(scritta(a)) === JSON.stringify(scritta(b));
const copia = (st, chiavi) => Object.fromEntries(chiavi.map(k => [k, scritta(st[k])]));
// un valore letto dalla memoria prende il posto di quello dello strumento solo se è dello stesso tipo
function metti(st, k, v) {
  if (st[k] instanceof Set) {
    if (Array.isArray(v) && v.length) st[k] = new Set(v);
  } else if (oggetto(st[k])) {
    if (oggetto(v)) for (const q of Object.keys(st[k])) if (typeof v[q] === typeof st[k][q]) st[k][q] = v[q];
  } else if (typeof v === typeof st[k]) st[k] = v;
}

function scrivi(id, sue) {
  const t = tutte();
  if (Object.keys(sue).length) t[id] = sue;
  else delete t[id];
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(t));
  } catch {}
}

// estratti conto, F24, visure e referti le tenevano ognuno per conto suo (fino alla 2.57)
function portaVecchie(id, st, chiavi) {
  const k0 = 'file360.dati.' + id,
    v = localStorage.getItem(k0);
  if (!v) return;
  try {
    const o = JSON.parse(v);
    scrivi(id, Object.fromEntries(chiavi.filter(k => k in o && !uguali(o[k], st[k])).map(k => [k, o[k]])));
  } catch {}
  localStorage.removeItem(k0);
}

/* st: le scelte dello strumento con i valori iniziali; chiavi: quali si ricordano.
   salta(k): questa per ora non si ricorda; rimetti(iniziali): st ha di nuovo le scelte iniziali, si ridisegna (dove riaprire
   lo strumento farebbe perdere del lavoro; vedi anche rifacibile); fermo: si sta cambiando un passaggio, le sue scelte non si
   azzerano; quando(): ci sono scelte da rimettere a schermo; dove: l'elemento in cui va il pulsante, se non in fondo a tutto */
export function ricorda(id, st, chiavi, { salta = () => false, rimetti = null, fermo = cambiando(id), quando = () => true, dove = null } = {}) {
  portaVecchie(id, st, chiavi);
  viva = { id, st, chiavi, iniziali: copia(st, chiavi), salta, rimetti, fermo, quando, dove, pezzi: [], gen: Stato.gen };
  for (const [k, v] of Object.entries(tutte()[id] || {})) if (chiavi.includes(k)) metti(st, k, v);
  return st;
}
const cambiando = id => docAttivo.S?.rifare?.di.tool === id;

/* un pezzo delle opzioni che si rifà da capo quando si torna alle scelte iniziali: rifacibile(() => sec(…)) */
export function rifacibile(fai) {
  let el = fai();
  viva?.pezzi.push(() => {
    const nuovo = fai();
    el.replaceWith(nuovo);
    el = nuovo;
  });
  return el;
}

// si guarda che cosa ha cambiato proprio questo tocco: quello che lo strumento cambia da solo non è una scelta
function guarda() {
  const v = viva;
  if (v?.gen !== Stato.gen) return;
  const prima = copia(v.st, v.chiavi);
  setTimeout(() => {
    const cambiate = v.chiavi.filter(k => !uguali(prima[k], v.st[k]) && !v.salta(k));
    if (cambiate.length) {
      const sue = tutte()[v.id] || {};
      for (const k of cambiate) {
        if (uguali(v.st[k], v.iniziali[k])) delete sue[k];
        else sue[k] = scritta(v.st[k]);
      }
      scrivi(v.id, sue);
    }
    v.mostra?.();
  }, 0);
}
for (const ev of ['click', 'input', 'change']) document.addEventListener(ev, guarda, true);

/* ---------- gli ultimi lavori ----------
   Strumento e scelte (mai nomi o testo del documento) dei lavori arrivati in fondo, per rifarli con un tocco da «Scrivi cosa
   fare» (comandi/ultimi.js). Le scelte sono quelle di quando si è premuto il pulsante: un lavoro può finire molto dopo */
const LAVORI = 'file360.lavori',
  MASSIMO = 8;
// gli strumenti che ripartono da soli: non chiedono altro (niente password, aree, altri file)
const RIPARTONO = new Set(
  'word ocr excel immaginipdf comprimi pdfa pdfppt pdftesto estrai estrattoconto visure f24 laboratorio numeri impagina migliora'.split(' '),
);
const partiti = new Map();
let fattoSu = null; // il documento su cui è appena stato fatto l'ultimo lavoro
document.addEventListener(
  'click',
  e => {
    const v = viva;
    if (v?.gen !== Stato.gen || v.fermo || v.id !== Stato.strumento || !e.target.closest?.('.btn-run')) return;
    partiti.set(v.id, { scelte: tutte()[v.id] || {}, doc: docAttivo.S });
  },
  true,
);
const salvati = () => {
  try {
    const l = JSON.parse(localStorage.getItem(LAVORI));
    return Array.isArray(l) ? l.filter(x => RIPARTONO.has(x?.id) && oggetto(x.scelte)) : [];
  } catch {
    return [];
  }
};
// i lavori che si possono rifare sul documento aperto, dal più recente
export const ultimiLavori = () => salvati().filter(x => takesPdf(x.id) && !(x.id === 'numeri' && Flow.fatto('numeri')));
export function lavoroFatto(id) {
  const { scelte, doc } = partiti.get(id) || {};
  partiti.delete(id);
  if (!scelte || !RIPARTONO.has(id)) return;
  fattoSu = doc;
  try {
    const altri = salvati().filter(x => x.id !== id || !uguali(x.scelte, scelte));
    localStorage.setItem(LAVORI, JSON.stringify([{ id, scelte }, ...altri].slice(0, MASSIMO)));
  } catch {}
}
// quello da proporre accanto al documento appena aperto: non se è già stato cambiato, o se è già stato fatto proprio qui
export const daRifare = () => {
  const { S } = docAttivo;
  return !S || S.versions.length > 1 || fattoSu === S ? null : ultimiLavori()[0];
};
export const rimettiScelte = scrivi;

function azzera(v) {
  scrivi(v.id, {});
  if (v.rimetti) {
    for (const k of v.chiavi) metti(v.st, k, v.iniziali[k]);
    v.pezzi.forEach(f => f());
    v.rimetti(v.iniziali);
  } else openTool(v.id, docAttivo.fromSession ? null : Object.assign([...Stato.input], { _aperti: true }));
  toast('Rimesse le scelte iniziali');
}

// in fondo alle opzioni, solo quando c'è qualcosa da rimettere a posto
export function scelteIniziali(foglio) {
  const v = viva;
  if (v?.gen !== Stato.gen || v.fermo) return;
  const b = h('button', { type: 'button', class: 'btn sm ghost sl-iniziali', onclick: () => azzera(v) }, ic('undo', 16), 'Torna alle scelte iniziali');
  v.mostra = () => (b.hidden = !v.quando() || v.chiavi.every(k => uguali(v.st[k], v.iniziali[k])));
  v.mostra();
  (v.dove || foglio).append(b);
}
