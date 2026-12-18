import { carica, plural, setText } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
import { onLeave } from '../navigazione.js';
/* Pagine › Ruota: trova da solo le pagine capovolte o di lato e le raddrizza (parte di pagine.js).
   C: lo stato della vista (C.entries è sempre l'elenco attuale delle pagine). */
export function versoPagine(C) {
  const { det, elFor, docs, stage, ruota } = C;
  /* ---------- Ruota: raddrizza da solo le pagine capovolte o di lato ---------- */
  const autoMsg = h('div', {}, 'Trova le pagine capovolte o di lato.');
  const autoBar = h('i'),
    autoProg = h('div', { class: 'bar', hidden: true, style: { marginTop: '8px', height: '6px' } }, autoBar);
  const cercaVerso = h(
    'button',
    { class: 'btn', style: { width: '100%', marginTop: '10px' }, onclick: () => controllaVerso() },
    ic('wand', 18),
    'Controlla il verso',
  );
  const fixBtn = h(
    'button',
    { class: 'btn primary pg-fix', style: { width: '100%', marginTop: '10px' }, hidden: true, onclick: () => raddrizza() },
    ic('rotate', 18),
    h('span', {}, ''),
  );
  const autoBox = h('div', { class: 'hint auto-rot' }, autoMsg, autoProg, cercaVerso, fixBtn);
  const trovate = () => C.entries.filter(e => det.get(e.key)?.sure && det.get(e.key).rot && det.get(e.key).rot !== (e.rot || 0));
  const segnaVerso = e => {
    const el = elFor.get(e.key),
      d = det.get(e.key);
    if (!el) return;
    el._verso?.remove();
    el._verso = null;
    if (d?.sure && d.rot) {
      const fatto = (e.rot || 0) === d.rot;
      el._verso = h(
        'span',
        { class: 'pg-verso', style: fatto ? { background: 'var(--ok)' } : null },
        ic(fatto ? 'check' : 'rotate', 12),
        fatto ? 'raddrizzata' : d.rot === 180 ? 'capovolta' : 'di lato',
      );
      el.querySelector('.thumb')?.append(el._verso);
    }
  };
  function raddrizza() {
    const f = trovate();
    if (!f.length) return;
    ruota(f, 0, new Map(f.map(e => [e.key, det.get(e.key).rot])));
    f.forEach(segnaVerso);
    fixBtn.hidden = true;
    autoMsg.textContent = `${plural(f.length, 'pagina raddrizzata', 'pagine raddrizzate')}. Applica per salvarle.`;
  }
  let versoVivo = true;
  const orientWorkers = [];
  onLeave(() => {
    versoVivo = false;
    orientWorkers.forEach(w => w.then(x => x.terminate()).catch(() => {}));
  });
  async function controllaVerso() {
    cercaVerso.hidden = true;
    autoProg.hidden = false;
    autoBox.classList.remove('warn', 'ok');
    // il riconoscimento del verso (motore OCR) arriva con il controllo, non con l'apertura della vista
    let PageOrient, makeOcrWorker, batchSlots;
    try {
      ({ PageOrient, makeOcrWorker, batchSlots } = await carica('PageOrient', 'makeOcrWorker', 'batchSlots'));
    } catch (e) {
      console.warn('verso delle pagine', e);
      autoBox.remove();
      return;
    }
    const lista = C.entries.filter(e => e.src !== 'blank' && !det.has(e.key));
    const tot = lista.length;
    let next = 0,
      done = 0;
    setText(autoMsg, `Controllo del verso di ogni pagina… 0 di ${tot}`);
    const slot = async () => {
      let wp = null;
      const getW = () => {
        if (!wp) {
          wp = makeOcrWorker(new Set(['ita']), PageOrient.DPI);
          orientWorkers.push(wp);
        }
        return wp;
      };
      for (;;) {
        if (!versoVivo) return;
        const e = lista[next++];
        if (!e) return;
        try {
          det.set(e.key, await PageOrient.detect(docs[e.d || 0].pdfjs, e.src + 1, getW));
        } catch (err) {
          console.warn('verso pagina', e.src + 1, err);
          det.set(e.key, { rot: 0, sure: false, how: 'errore' });
        }
        done++;
        if (!versoVivo) return;
        autoBar.style.width = Math.round((done / Math.max(1, tot)) * 100) + '%';
        setText(autoMsg, `Controllo del verso di ogni pagina… ${done} di ${tot}`);
        segnaVerso(e);
      }
    };
    await Promise.all(Array.from({ length: batchSlots(Math.max(1, tot)) }, slot));
    for (const w of orientWorkers.splice(0)) w.then(x => x.terminate()).catch(() => {});
    if (!versoVivo) return;
    autoProg.hidden = true;
    cercaVerso.hidden = false;
    cercaVerso.lastChild.textContent = 'Controlla di nuovo';
    const f = trovate(),
      pos = e => C.entries.indexOf(e) + 1,
      dubbie = C.entries.filter(e => det.get(e.key) && !det.get(e.key).sure).map(pos);
    const elenco = (arr, max = 8) => arr.slice(0, max).join(', ') + (arr.length > max ? '…' : '');
    if (f.length) {
      const cap = f.filter(e => det.get(e.key).rot === 180),
        side = f.filter(e => det.get(e.key).rot !== 180);
      autoBox.classList.add('warn');
      autoMsg.replaceChildren(
        h(
          'b',
          {},
          [
            cap.length ? plural(cap.length, 'pagina capovolta', 'pagine capovolte') : '',
            side.length ? plural(side.length, 'pagina di lato', 'pagine di lato') : '',
          ]
            .filter(Boolean)
            .join(' e '),
        ),
        ` (${f.length === 1 ? 'pagina' : 'pagine'} ${elenco(f.map(pos))}).`,
      );
      fixBtn.lastChild.textContent =
        f.length === C.entries.length ? 'Raddrizza tutte le pagine' : `Raddrizza ${f.length === 1 ? 'la pagina' : 'le ' + f.length + ' pagine'}`;
      fixBtn.hidden = false;
    } else {
      autoBox.classList.add('ok');
      autoMsg.textContent = C.entries.length === 1 ? 'La pagina è nel verso giusto.' : 'Tutte le pagine sono nel verso giusto.';
    }
    const noEngine = dubbie.length && dubbie.every(n => /errore|nessuno/.test(det.get(C.entries[n - 1].key).how));
    if (dubbie.length)
      autoMsg.append(
        h(
          'div',
          { class: 'muted small', style: { marginTop: '6px' } },
          `${dubbie.length === 1 ? 'Pagina' : 'Pagine'} ${elenco(dubbie)}: ${noEngine ? 'scansioni da leggere con il motore OCR, che non si è avviato (la prima volta serve internet)' : 'poco testo leggibile, verso non verificabile'}. ${dubbie.length === 1 ? 'Controllala' : 'Controllale'} a occhio.`,
        ),
      );
    stage.dataset.orient = 'done';
  }

  return { autoBox, controllaVerso };
}
