import { iconBtn, modal, plural } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { PAGES, aggiungiStile, h, ic } from './fondamenta.js';
import { nav } from './navigazione.js';
import { PRIMA } from './novita-corpo/prima.js';
import { TOOLS } from './strumenti-elenco.js';
import { VERSIONI } from './versioni.js';
import STILE_DEL_MODULO from '../stile/moduli/app-novita-corpo.css';
aggiungiStile(STILE_DEL_MODULO, 'app-novita-corpo');
/* file360 · Novità: la scheda delle novità e la cronologia delle versioni (nel nucleo restano VERSIONI e la facciata Novita) */
const TUTTE = [...VERSIONI, ...PRIMA];
export const NovitaCorpo = (() => {
  const quando = x => (x.data ? new Date(x.data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : x.quando);
  // i punti di una versione divisi per tipo: prima ciò che è nuovo, poi ciò che è migliorato, poi ciò che è corretto
  const TIPI = [
    ['nuovo', 'Nuovo'],
    ['meglio', 'Migliorato'],
    ['corretto', 'Corretto'],
  ];
  const gruppi = (punti, max = Infinity) => {
    let resto = max;
    return TIPI.map(([k, t]) => {
      const L = punti.filter(p => p[0] === k).slice(0, Math.max(0, resto));
      resto -= L.length;
      return L.length
        ? h(
            'div',
            { class: 'nv-g nv-' + k },
            h('span', { class: 'nv-tipo' }, t),
            h(
              'ul',
              {},
              L.map(p => h('li', {}, p[1])),
            ),
          )
        : null;
    }).filter(Boolean);
  };
  const voce = (x, ultima) =>
    h(
      'section',
      { class: 'nv-v' + (ultima ? ' nv-ultima' : '') },
      h('div', { class: 'nv-testa' }, h('span', { class: 'nv-num' }, x.v), h('b', {}, x.nome), h('span', { class: 'nv-data' }, quando(x))),
      ...gruppi(x.punti),
    );
  function cronologia() {
    let mref = null;
    mref = modal(
      h(
        'div',
        { class: 'nv' },
        h('h3', {}, 'Cronologia delle versioni'),
        h('p', { class: 'muted small' }, `Da Officina PDF alla ${TUTTE[0].v}, «${TUTTE[0].nome}».`),
        h(
          'div',
          { class: 'nv-lista', tabindex: '0', role: 'region', 'aria-label': 'Versioni, dalla più recente' },
          TUTTE.map((x, i) => voce(x, i === 0)),
        ),
        h('div', { class: 'row nv-az' }, h('button', { type: 'button', class: 'btn primary', 'data-autofocus': '', onclick: () => mref.close() }, 'Chiudi')),
      ),
      { width: 640, label: 'Cronologia delle versioni', cls: 'nv-modal' },
    );
  }
  // i pulsanti per aprire ciò che è nuovo (strumenti) o dove si provano le funzioni nuove
  const apriVoce = (x, chiudi) => {
    const ids = [...new Set([...(x.strumenti || []), ...(x.prova || [])])].filter(id => TOOLS[id] || PAGES[id]).slice(0, 3);
    if (!ids.length) return null;
    return h(
      'div',
      { class: 'nv-apri' },
      ids.map(id => {
        const t = TOOLS[id] || PAGES[id];
        return h(
          'button',
          {
            type: 'button',
            class: 'btn sm nv-vai',
            style: { '--hue': t.hue },
            onclick: () => {
              chiudi();
              if (TOOLS[id]) Flow.go(id);
              else nav(id);
            },
          },
          ic(t.icon, 14),
          (x.strumenti || []).includes(id) ? 'Apri ' + (t.short || t.title) : 'Prova in ' + (t.short || t.title),
        );
      }),
    );
  };
  // la scheda delle novità: in un angolo, non blocca nulla; si chiude da sola quando si apre uno strumento.
  // Recupera tutti gli aggiornamenti persi dall'ultima visita, non solo l'ultimo
  // (vista: il numero dell'ultima versione vista; senza, o se non è nelle note, si mostra solo la più recente)
  function mostra(vista) {
    const i = TUTTE.findIndex(y => y.v === vista),
      lista = TUTTE.slice(0, Math.max(1, i)),
      x = lista[0];
    document.querySelector('.nv-pop')?.remove();
    const chiudi = () => {
      el.classList.add('via');
      setTimeout(() => el.remove(), 260);
    };
    const tante = lista.length > 1,
      max = 6;
    const corpo = tante
      ? [
          h('b', { class: 'nv-pop-h' }, `${lista.length} aggiornamenti dalla tua ultima visita`),
          h(
            'ol',
            { class: 'nv-perse' },
            lista
              .slice(0, max)
              .map(v => h('li', {}, h('span', { class: 'nv-num' }, v.v), h('div', {}, h('b', {}, v.nome), h('span', {}, v.punti[0][1]), apriVoce(v, chiudi)))),
          ),
          lista.length > max
            ? h('p', { class: 'muted small' }, `E ${plural(lista.length - max, 'versione', 'versioni')} prima: in «Tutte le versioni».`)
            : null,
          // gli strumenti nuovi arrivati in quelle versioni non si perdono: «Apri» anche per loro
          lista.length > max ? apriVoce({ strumenti: [...new Set(lista.slice(max).flatMap(v => v.strumenti || []))] }, chiudi) : null,
        ]
      : [h('b', { class: 'nv-pop-h' }, `file360 ${x.v} · ${x.nome}`), ...gruppi(x.punti, 4), apriVoce(x, chiudi)];
    const el = h(
      'aside',
      { class: 'nv-pop' + (tante ? ' nv-tante' : ''), role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Novità di file360' },
      h('div', { class: 'nv-pop-t' }, h('span', { class: 'nv-kick' }, ic('spark', 14), ' Novità · ' + quando(x)), iconBtn('x', 'Chiudi le novità', chiudi)),
      h('div', { class: 'nv-pop-c' }, ...corpo),
      h(
        'div',
        { class: 'row nv-az' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: () => {
              chiudi();
              cronologia();
            },
          },
          'Tutte le versioni',
        ),
        h('button', { type: 'button', class: 'btn sm primary', onclick: chiudi }, 'Ho capito'),
      ),
    );
    document.body.append(el);
    // aprendo uno strumento o un file la scheda si toglie, così non copre mai il lavoro (il visore cambia indirizzo senza «hashchange»)
    const guarda = new MutationObserver(() => via(true));
    const via = visore => {
      if (visore && el.isConnected && !document.querySelector('#main .tool, #main .av')) return;
      guarda.disconnect();
      removeEventListener('hashchange', cambia);
      if (el.isConnected && !el.classList.contains('via')) chiudi();
    };
    const cambia = () => via();
    addEventListener('hashchange', cambia);
    guarda.observe(document.getElementById('main'), { childList: true, subtree: true });
  }
  // i punti che citano uno strumento nelle versioni date, come [tipo, testo]: per la riga «Aggiornato» sotto il suo titolo
  const punti = (id, versioni) => TUTTE.filter(y => versioni.includes(y.v)).flatMap(y => y.punti.filter(p => [].concat(p[2] || []).includes(id)));
  // le note complete (le prove le controllano; il nucleo ha solo l'indice)
  return { mostra, cronologia, punti, versioni: TUTTE };
})();
