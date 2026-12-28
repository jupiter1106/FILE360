import { Stato, toast } from './avvio.js';
import { docAttivo } from './documento-attivo.js';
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
const scritta = v => (v instanceof Set ? [...v].sort() : v);
const uguali = (a, b) => JSON.stringify(scritta(a)) === JSON.stringify(scritta(b));
const copia = (st, chiavi) => Object.fromEntries(chiavi.map(k => [k, scritta(st[k])]));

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
   salta(k): questa per ora non si ricorda; rimetti(iniziali): rimette le scelte iniziali senza riaprire lo strumento
   (dove riaprirlo farebbe perdere del lavoro); fermo: si sta cambiando un passaggio, le sue scelte non si azzerano */
export function ricorda(id, st, chiavi, { salta = () => false, rimetti = null, fermo = false } = {}) {
  portaVecchie(id, st, chiavi);
  viva = { id, st, chiavi, iniziali: copia(st, chiavi), salta, rimetti, fermo, gen: Stato.gen };
  for (const [k, v] of Object.entries(tutte()[id] || {})) {
    if (!chiavi.includes(k)) continue;
    if (st[k] instanceof Set) {
      if (Array.isArray(v) && v.length) st[k] = new Set(v);
    } else if (typeof v === typeof st[k]) st[k] = v;
  }
  return st;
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

function azzera(v) {
  scrivi(v.id, {});
  if (v.rimetti) v.rimetti(v.iniziali);
  else openTool(v.id, docAttivo.fromSession ? null : Object.assign([...Stato.input], { _aperti: true }));
  toast('Rimesse le scelte iniziali');
}

// in fondo alle opzioni, solo quando c'è qualcosa da rimettere a posto
export function scelteIniziali(foglio) {
  const v = viva;
  if (v?.gen !== Stato.gen || v.fermo) return;
  const b = h('button', { type: 'button', class: 'btn sm ghost sl-iniziali', onclick: () => azzera(v) }, ic('undo', 16), 'Torna alle scelte iniziali');
  v.mostra = () => (b.hidden = v.chiavi.every(k => uguali(v.st[k], v.iniziali[k])));
  v.mostra();
  foglio.append(b);
}
