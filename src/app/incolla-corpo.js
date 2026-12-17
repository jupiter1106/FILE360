import { isImage, isPdf, toastActions } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { Incolla } from './incolla.js';
import { nav } from './navigazione.js';
/* Dove va un file incollato o lasciato fuori da un riquadro (la facciata e l'ordine delle scelte sono in incolla.js) */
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
  files = conNome(files);
  if (!files.length) return false;
  const g = Incolla.stato.gestore;
  if (g) {
    try {
      if ((await g(files, ev)) !== false) return true;
    } catch (e) {
      console.warn('incolla', e);
    }
  }
  const dz = [...document.querySelectorAll('#main .dropzone, .home .wb')].find(visibile);
  if (dz) {
    lascia(dz, files);
    return true;
  }
  if (!Flow.active()) return false;
  const pagine = files.filter(f => isPdf(f) || isImage(f));
  const azioni = [['Apri come nuovo', () => apriNuovo(files)]];
  if (pagine.length)
    azioni.unshift([
      'Aggiungi al documento',
      () => {
        Incolla.stato.inAttesa = pagine;
        Flow.go('ordina');
      },
    ]);
  toastActions(`${files.length === 1 ? `«${files[0].name}»` : `${files.length} file`}: cosa ne faccio?`, azioni, 10000, 'plus');
  return true;
}

export const IncollaCorpo = { consegna };
