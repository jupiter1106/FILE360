import { carica } from './avvio.js';
import { Flow } from './documento-attivo.js';
/* =====================================================================
   File e immagini incollati (Ctrl+V) o trascinati dove non c'è un riquadro di caricamento: finiscono dove ha senso.
   Nel nucleo solo gli ascoltatori e lo stato (pochi byte all'avvio); cosa farne lo decide IncollaCorpo (incolla-corpo.js),
   che arriva al primo file incollato:
   1. lo strumento aperto sa cosa farne (Organizza aggiunge le pagine, Modifica mette l'immagine sulla pagina): si registra
      con Incolla.gestisci(fn) e smette con la funzione che riceve (da passare a onLeave); fn(files) che risponde false
      lascia passare i file ai punti seguenti;
   2. c'è un riquadro di caricamento a schermo (pagina di uno strumento, riquadro della home): come se li avessi trascinati lì;
   3. c'è un documento aperto: «Aggiungi al documento» (le pagine vanno in Organizza, in fondo) o «Apri come nuovo».
   Il testo incollato resta com'è: qui si guardano solo i file, e mai dentro un campo in cui si sta scrivendo.
   ===================================================================== */
const stato = { gestore: null, inAttesa: null };
const scrivendo = t => !!t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
const haFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
const accoglie = () => !!(stato.gestore || Flow.active());
const consegna = (files, ev) => carica('IncollaCorpo').then(m => m.IncollaCorpo.consegna(files, ev));

document.addEventListener('paste', e => {
  if (e.defaultPrevented || scrivendo(e.target) || document.querySelector('.scrim')) return;
  const files = [...(e.clipboardData?.files || [])];
  // una pagina copiata da Organizza porta con sé anche la sua immagine: la incolla Organizza, come pagina
  if (!files.length || /^file360-pagine:/.test(e.clipboardData.getData('text/plain'))) return;
  e.preventDefault();
  consegna(files, null);
});
// un file lasciato fuori da un riquadro con un documento aperto (o uno strumento che lo accoglie): niente pagina persa
// perché il browser apre il file al posto di file360
document.addEventListener('dragover', e => {
  if (e.defaultPrevented || !haFile(e) || !accoglie()) return;
  e.preventDefault();
  try {
    e.dataTransfer.dropEffect = 'copy';
  } catch {}
});
document.addEventListener('drop', e => {
  if (e.defaultPrevented || !haFile(e) || !accoglie()) return;
  e.preventDefault();
  consegna([...e.dataTransfer.files], { clientX: e.clientX, clientY: e.clientY });
});

export const Incolla = {
  stato,
  scrivendo,
  gestisci(fn) {
    stato.gestore = fn;
    return () => {
      if (stato.gestore === fn) stato.gestore = null;
    };
  },
  // i file da aggiungere arrivati con «Aggiungi al documento»: li prende Organizza appena si apre
  prendi() {
    const f = stato.inAttesa;
    stato.inAttesa = null;
    return f;
  },
};
