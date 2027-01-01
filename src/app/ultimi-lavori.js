import { Stato } from './avvio.js';
import { Flow, docAttivo, takesPdf } from './documento-attivo.js';

/* ---------- gli ultimi lavori ----------
   Strumento e scelte (mai nomi o testo del documento) dei lavori arrivati in fondo, per rifarli con un tocco da «Scrivi cosa
   fare» (comandi/ultimi.js) e da «Rifai» (pulsante-rifai.js). Le scelte sono quelle di quando si è premuto il pulsante
   (scelte-ricordate.js): un lavoro può finire molto dopo. Chi li usa può fissarne (restano davanti agli altri) e toglierne
   (tornano solo se rifatti): [{ id, scelte, fissato? }], prima i fissati, poi dal più recente. */
const LAVORI = 'file360.lavori',
  MASSIMO = 8,
  ALMENO = 3; // quanti non fissati restano comunque
// gli strumenti che ripartono da soli: non chiedono altro (niente password, aree, altri file)
const RIPARTONO = new Set(
  'word ocr excel immaginipdf comprimi pdfa pdfppt pdftesto estrai estrattoconto visure f24 laboratorio numeri impagina migliora immagini fatture'.split(' '),
);
const partiti = new Map();
let fattoSu = []; // il documento (o il file) su cui è appena stato fatto l'ultimo lavoro

// le chiavi in ordine: le stesse scelte fatte in un altro ordine sono lo stesso lavoro
const impronta = ({ id, scelte }) => id + JSON.stringify(Object.entries(scelte).sort(([a], [b]) => (a < b ? -1 : 1)));
const uguali = (a, b) => impronta(a) === impronta(b);
export function lavoriSalvati() {
  try {
    const l = JSON.parse(localStorage.getItem(LAVORI));
    return Array.isArray(l) ? l.filter(x => RIPARTONO.has(x?.id) && x.scelte && typeof x.scelte === 'object') : [];
  } catch {
    return [];
  }
}
function salva(l) {
  const fissi = l.filter(x => x.fissato),
    altri = l.filter(x => !x.fissato);
  try {
    localStorage.setItem(LAVORI, JSON.stringify([...fissi, ...altri.slice(0, Math.max(ALMENO, MASSIMO - fissi.length))]));
  } catch {}
}

export const partito = (id, scelte) => partiti.set(id, { scelte, su: [docAttivo.fromSession ? docAttivo.S : null, Stato.input[0]].filter(Boolean) });
export function lavoroFatto(id) {
  const { scelte, su } = partiti.get(id) || {};
  partiti.delete(id);
  if (!scelte || !RIPARTONO.has(id)) return;
  fattoSu = su;
  const l = lavoriSalvati(),
    fatto = { id, scelte };
  if (!l.some(x => x.fissato && uguali(x, fatto))) salva([fatto, ...l.filter(x => !uguali(x, fatto))]);
}

// quelli che si possono rifare sul documento aperto; adatto(id): sul file che si sta guardando
export const sulDocumento = id => takesPdf(id) && !(id === 'numeri' && Flow.fatto('numeri'));
export const ultimiLavori = (adatto = sulDocumento) => lavoriSalvati().filter(x => adatto(x.id));
// quello da proporre accanto al documento appena aperto: non se è già stato cambiato, o se è già stato fatto proprio qui
export const daRifare = () => {
  const { S } = docAttivo;
  return !S || S.versions.length > 1 || giaFatto(S) ? null : ultimiLavori()[0];
};
export const giaFatto = doc => fattoSu.includes(doc);

/* fissato: davanti a tutti, anche dopo averne fatti altri; liberato: il primo degli altri */
export function fissaLavoro(l, si) {
  const altri = lavoriSalvati().filter(x => !uguali(x, l));
  salva([{ id: l.id, scelte: l.scelte, ...(si && { fissato: true }) }, ...altri]);
}
export const togliLavoro = l => salva(lavoriSalvati().filter(x => !uguali(x, l)));
/* rimette un lavoro tolto nel posto che aveva */
export function rimettiLavoro(l, posto) {
  const altri = lavoriSalvati().filter(x => !uguali(x, l));
  altri.splice(posto, 0, l);
  salva(altri);
}
