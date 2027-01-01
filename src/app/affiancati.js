import { iconBtn } from './avvio.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { onLeave } from './navigazione.js';
import { inPiedi } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-affiancati.css';
aggiungiStile(STILE_DEL_MODULO, 'app-affiancati');
/* La pagina del PDF e quello che diventerà, una accanto all'altro (PDF in Excel, PDF in Word). Stanno affiancati finché ognuno
   ha almeno 340 px; quando il posto non basta (telefono, o un portatile con il menu e il pannello aperti) si vedono uno alla
   volta, a tutta larghezza, con due linguette; col tablet in piedi sempre, sennò la pagina è un francobollo (insieme: chi
   scrive da una parte guardando l'altra, come Evidenzia e raccogli, le tiene affiancate). esito = [icona, nome] di quello di destra; main.guarda('pagina' | 'foglio') */
export function affianca(viewer, destra, esito, insieme = false) {
  const linguetta = (k, icona, testo) =>
    h('button', { type: 'button', role: 'tab', class: 'xl-ling', dataset: { k }, onclick: () => main.guarda(k) }, ic(icona, 16), testo);
  const linguette = h(
    'div',
    { class: 'xl-ling-r', role: 'tablist', 'aria-label': 'Che cosa guardare' },
    linguetta('pagina', 'file', 'Pagina del PDF'),
    linguetta('foglio', ...esito),
  );
  const main = h(
    'div',
    { class: 'ws-main vw xl-split' },
    linguette,
    h('div', { class: 'xl-left' }, h('div', { class: 'xl-head' }, h('b', {}, 'Pagina del PDF')), viewer.el),
    h('div', { class: 'xl-right' }, destra),
  );
  main.guarda = quale => {
    main.dataset.vista = quale;
    linguette.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.k === quale)));
  };
  main.guarda('pagina');
  const posto = new ResizeObserver(([e]) => main.toggleAttribute('data-stretto', e.contentRect.width < 680 || (!insieme && inPiedi())));
  posto.observe(main);
  onLeave(() => posto.disconnect());
  return main;
}
// guardando quello di destra a tutta larghezza le pagine si cambiano da qui: i comandi del visore sono nell'altra linguetta
export const cambiaPagina = (viewer, p) => {
  const N = viewer.doc.numPages;
  if (N < 2) return '';
  const b = (icona, nome, n) => {
    const x = iconBtn(icona, nome, () => viewer.go(n));
    x.disabled = n < 1 || n > N;
    return x;
  };
  return h('span', { class: 'xl-vai' }, b('left', 'Pagina precedente', p - 1), b('right', 'Pagina successiva', p + 1));
};
