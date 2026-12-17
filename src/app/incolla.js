import { isImage, isPdf, toastActions } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { nav } from './navigazione.js';
/* =====================================================================
   File e immagini incollati (Ctrl+V) o trascinati dove non c'è un riquadro di caricamento: finiscono dove ha senso.
   1. Lo strumento aperto sa cosa farne (Organizza aggiunge le pagine, Modifica mette l'immagine sulla pagina): si registra
      con Incolla.gestisci(fn) e smette con la funzione che riceve (da passare a onLeave). fn(files) che risponde false
      lascia passare i file ai punti seguenti.
   2. C'è un riquadro di caricamento a schermo (pagina di uno strumento, riquadro della home): come se li avessi trascinati lì.
   3. C'è un documento aperto: «Aggiungi al documento» (le pagine vanno in Organizza, in fondo) o «Apri come nuovo».
   Il testo incollato resta com'è: qui si guardano solo i file, e mai dentro un campo in cui si sta scrivendo.
   ===================================================================== */
let gestore = null,
  inAttesa = null;

const scrivendo = t => !!t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
const haFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
const visibile = el => !!el && el.getClientRects().length > 0;

// le immagini copiate da una pagina web o da uno screenshot si chiamano tutte «image.png»: un nome che dica cosa sono
const conNome = files =>
  files.map(f =>
    /^image\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name) || !f.name
      ? new File([f], `immagine-incollata.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type || 'image/png', lastModified: Date.now() })
      : f,
  );

function lascia(box, files) {
  const dt = new DataTransfer();
  files.forEach(f => dt.items.add(f));
  box.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}

async function apriNuovo(files) {
  if (Flow.active() && !(await Flow.closeDoc())) return;
  if (Flow.homeAdd(files) !== null) return;
  nav('');
  let n = 0;
  const prova = () => {
    const box = document.querySelector('.home .wb');
    if (box) lascia(box, files);
    else if (++n < 40) setTimeout(prova, 50);
  };
  setTimeout(prova, 0);
}

async function consegna(files, ev = null) {
  if (!files.length) return false;
  if (gestore) {
    try {
      if ((await gestore(files, ev)) !== false) return true;
    } catch (e) {
      console.warn('incolla', e);
    }
  }
  const dz = [...document.querySelectorAll('#main .dropzone, .home .wb')].find(visibile);
  if (dz) {
    lascia(dz, files);
    return true;
  }
  if (Flow.active()) {
    const pagine = files.filter(f => isPdf(f) || isImage(f));
    const cosa = files.length === 1 ? `«${files[0].name}»` : `${files.length} file`;
    const azioni = [['Apri come nuovo', () => apriNuovo(files)]];
    if (pagine.length)
      azioni.unshift([
        'Aggiungi al documento',
        () => {
          inAttesa = pagine;
          Flow.go('ordina');
        },
      ]);
    toastActions(`${cosa}: cosa ne faccio?`, azioni, 10000, 'plus');
    return true;
  }
  return false;
}

document.addEventListener('paste', e => {
  if (e.defaultPrevented || scrivendo(e.target) || document.querySelector('.scrim')) return;
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length) return;
  e.preventDefault();
  consegna(conNome(files));
});
// un file lasciato fuori da un riquadro con un documento aperto (o uno strumento che lo accoglie): niente pagina persa
// perché il browser apre il file al posto di file360
document.addEventListener('dragover', e => {
  if (e.defaultPrevented || !haFile(e) || !(gestore || Flow.active())) return;
  e.preventDefault();
  try {
    e.dataTransfer.dropEffect = 'copy';
  } catch {}
});
document.addEventListener('drop', e => {
  if (e.defaultPrevented || !haFile(e) || !(gestore || Flow.active())) return;
  e.preventDefault();
  consegna([...e.dataTransfer.files], e);
});

export const Incolla = {
  gestisci(fn) {
    gestore = fn;
    return () => {
      if (gestore === fn) gestore = null;
    };
  },
  // i file da aggiungere arrivati con «Aggiungi al documento»: li prende Organizza appena si apre
  prendi() {
    const f = inAttesa;
    inAttesa = null;
    return f;
  },
  consegna,
  conNome,
  scrivendo,
};
