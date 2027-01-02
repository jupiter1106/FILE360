import { Stato, toast } from './avvio.js';
import { docAttivo } from './documento-attivo.js';
import { h, ic } from './fondamenta.js';
import { openTool } from './navigazione.js';
import { partito } from './ultimi-lavori.js';

/* ---------- le scelte dell'ultima volta ----------
   Chi legge sempre in inglese o converte sempre in PNG non lo sceglie ogni volta: lo strumento si apre come lo si era
   lasciato, anche dopo aver chiuso file360. Si ricordano solo le scelte fatte a mano e diverse da quelle iniziali, mai
   quelle che dipendono dal documento (pagine, nomi) o che lo strumento prende da solo. Restano in questo browser.
   Se cambia il significato dei valori di una scelta, va cambiato il nome della sua chiave: qui può esserci il valore vecchio. */
const CHIAVE = 'file360.scelte',
  PER_LE_FOTO = /-foto$/;
let viva = null; // lo strumento aperto: { id, st, chiavi, iniziali, … }

const tutte = () => {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE)) || {};
  } catch {
    return {};
  }
};
export const scelteDi = id => tutte()[id] || {};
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

export function scriviScelte(id, sue) {
  const t = tutte();
  if (Object.keys(sue).length) t[id] = sue;
  else delete t[id];
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(t));
  } catch {}
}

// estratti conto, F24, visure e referti le tenevano ognuno per conto suo (fino alla 2.57), le fatture fino alla 2.83
function portaVecchie(id, st, chiavi) {
  const k0 = id === 'fatture' ? 'officina.fatture.cfg' : 'file360.dati.' + id,
    v = localStorage.getItem(k0);
  if (!v) return;
  try {
    const o = JSON.parse(v);
    scriviScelte(id, Object.fromEntries(chiavi.filter(k => k in o && !uguali(o[k], st[k])).map(k => [k, o[k]])));
  } catch {}
  localStorage.removeItem(k0);
}

/* mette in st (con i valori iniziali) le scelte dell'ultima volta, senza seguirne i cambiamenti */
export function mettiScelte(id, st, chiavi = Object.keys(st)) {
  portaVecchie(id, st, chiavi);
  for (const [k, v] of Object.entries(tutte()[id] || {})) if (chiavi.includes(k)) metti(st, k, v);
  return st;
}

/* st: le scelte dello strumento con i valori iniziali; chiavi: quali si ricordano.
   salta(k): questa per ora non si ricorda; rimetti(iniziali): st ha di nuovo le scelte iniziali, si ridisegna (dove riaprire
   lo strumento farebbe perdere del lavoro; vedi anche rifacibile); fermo: si sta cambiando un passaggio, le sue scelte non si
   azzerano; quando(): ci sono scelte da rimettere a schermo; dove: l'elemento in cui va il pulsante, se non in fondo a tutto */
export function ricorda(id, st, chiavi, { salta = () => false, rimetti = null, fermo = cambiando(id), quando = () => true, dove = null } = {}) {
  const iniziali = copia(st, chiavi);
  mettiScelte(id, st, chiavi);
  viva = { id, st, chiavi, iniziali, salta, rimetti, fermo, quando, dove, pezzi: [], gen: Stato.gen };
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
      scriviScelte(v.id, sue);
    }
    v.mostra?.();
  }, 0);
}
for (const ev of ['click', 'input', 'change']) document.addEventListener(ev, guarda, true);

// le scelte di quando si è premuto il pulsante sono quelle del lavoro da rifare (le foto in Migliora hanno le loro)
document.addEventListener(
  'click',
  e => {
    const v = viva;
    if (v?.gen !== Stato.gen || v.fermo || v.id.replace(PER_LE_FOTO, '') !== Stato.strumento || !e.target.closest?.('.btn-run')) return;
    partito(Stato.strumento, tutte()[v.id] || {});
  },
  true,
);

function azzera(v) {
  scriviScelte(v.id, {});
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
