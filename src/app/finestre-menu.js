import { modal } from './avvio.js';
import { Finestre } from './finestre.js';
import { IS_SITE, SITE_BASE, aggiungiStile, h, ic } from './fondamenta.js';
import STILE_DEL_MODULO from '../stile/moduli/app-finestre-menu.css';
aggiungiStile(STILE_DEL_MODULO, 'app-finestre-menu');
/* file360 · Finestre: l'elenco dei file aperti nelle finestre dell'app e il passaggio dall'una all'altra (il resto,
   cioè chi c'è e che cosa ha aperto, sta nel nucleo: finestre.js). Arriva solo quando le finestre sono almeno due. */
const TIPO = {
  pdf: ['PDF', '#E0453A'],
  img: ['IMG', '#DB2777'],
  fattura: ['FE', '#0B7285'],
  xbrl: ['XBRL', '#4F46E5'],
  xml: ['XML', '#5A2BFF'],
  json: ['JSON', '#5A2BFF'],
  office: ['DOC', '#2F6FE0'],
  vecchio: ['DOC', '#2F6FE0'],
  testo: ['TXT', '#475467'],
  zip: ['ZIP', '#475467'],
  audio: ['AUD', '#9B30D9'],
  video: ['VID', '#9B30D9'],
  firmato: ['P7M', '#0F766E'],
  p7m: ['P7M', '#0F766E'],
  piu: ['+', '#6F727C'],
};
const I = Finestre._int;
// porta davanti un'altra finestra: possibile solo fra finestre della stessa famiglia (aperte da file360 stessa)
function vai(w) {
  if (w.fam !== Finestre._io().fam) {
    I.manda({ t: 'guarda', id: w.id });
    return 'altrove';
  }
  let x = null;
  try {
    x = window.open('', I.nome(w.fam, w.id));
  } catch {}
  if (!x) return false;
  try {
    // la finestra non c'era più: il browser ne ha aperta una vuota, si chiude subito
    if (x.location.href === 'about:blank') {
      x.close();
      I.altre.delete(w.id);
      I.mostra();
      return false;
    }
  } catch {}
  x.focus();
  return true;
}
// Ctrl+Alt+→ / ← : la finestra successiva o precedente della famiglia (nell'ordine in cui si sono aperte); se non ce
// n'è una da portare davanti, l'elenco delle finestre
function passa(d) {
  const io = Finestre._io(),
    btn = I.btn();
  const fam = [I.scheda(), ...[...I.altre.values()].filter(w => w.fam === io.fam)].sort((a, b) => a.t0 - b.t0);
  if (fam.length > 1) {
    const i = fam.findIndex(w => w.id === io.id);
    if (vai(fam[(i + d + fam.length) % fam.length]) === true) return;
  }
  if (btn && !btn.hidden && !FinestreMenu._aperto()) FinestreMenu.apri(btn);
}
const radice = () => (IS_SITE ? new URL('/', SITE_BASE).href : new URL('./', location.href).href.split('#')[0]);
// una finestra nuova della stessa famiglia (vuota, o con dei file passati come dalla finestra ZIP: ?consegna=)
function nuova(files) {
  const id = I.rnd();
  const apri = url => {
    const x = window.open(url, I.nome(Finestre._io().fam, id));
    if (x) x.focus();
    return !!x;
  };
  if (!files || !files.length) return Promise.resolve(apri(radice()));
  return consegna(files).then(cid => apri(radice() + '?apri&consegna=' + cid));
}
async function consegna(files) {
  const d = await new Promise((ok, ko) => {
    const r = indexedDB.open('file360-consegne', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  const cid = I.rnd() + I.rnd();
  await new Promise((ok, ko) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put({ files: [...files] }, cid);
    t.oncomplete = ok;
    t.onerror = () => ko(t.error);
  });
  d.close();
  return cid;
}

export const FinestreMenu = (() => {
  let pop = null,
    anchor = null,
    nota = '';
  function chiudi(rifocus = true) {
    if (!pop) return;
    pop.remove();
    pop = null;
    nota = '';
    removeEventListener('pointerdown', fuori, true);
    removeEventListener('keydown', tasti, true);
    if (anchor) {
      anchor.setAttribute('aria-expanded', 'false');
      if (rifocus) anchor.focus();
    }
  }
  const fuori = e => {
    if (pop && !pop.contains(e.target) && !anchor.contains(e.target)) chiudi(false);
  };
  function tasti(e) {
    if (!pop) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      chiudi();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const voci = [...pop.querySelectorAll('.fn-v:not([disabled]), .fn-nuova')];
    if (!voci.length) return;
    e.preventDefault();
    const i = voci.indexOf(document.activeElement);
    voci[(i + (e.key === 'ArrowDown' ? 1 : voci.length - 1)) % voci.length].focus();
  }
  function voce(w) {
    const [sig, col] = TIPO[w.tipo] || (w.nome ? ['FILE', '#6F727C'] : ['', '']);
    const sotto = w.io ? 'Questa finestra' + (w.dove ? ' · ' + w.dove : '') : w.dove ? 'In ' + w.dove : w.nome ? 'Aperto' : 'Pagina iniziale';
    return h(
      'button',
      {
        type: 'button',
        class: 'fn-v' + (w.io ? ' fn-io' : '') + (w.vicina ? '' : ' fn-lontana'),
        role: 'menuitem',
        disabled: w.io ? true : null,
        'aria-current': w.io ? 'true' : null,
        title: w.vicina || w.io ? '' : 'Aperta da Esplora file: il browser non lascia portarla davanti da qui',
        onclick: () => {
          const r = vai(w);
          if (r === true) chiudi(false);
          else {
            nota =
              r === 'altrove'
                ? `«${w.nome || 'file360'}» è in una finestra aperta da Esplora file: il browser non lascia portarla ` +
                  `davanti da qui. Ora il suo titolo lampeggia con ●: la trovi con Alt+Tab o nella barra delle applicazioni.`
                : 'Quella finestra non è più aperta.';
            disegna();
          }
        },
      },
      sig ? h('span', { class: 'fn-sig', style: { '--c': col } }, sig) : h('span', { class: 'fn-sig fn-casa' }, ic('home', 15)),
      h('span', { class: 'fn-t' }, h('b', {}, w.nome || 'file360'), h('small', {}, sotto)),
      w.io ? ic('check', 16, 2.4) : w.vicina ? ic('right', 16) : ic('freccia', 15),
    );
  }
  function disegna() {
    if (!pop) return;
    const l = Finestre.elenco();
    const lista = h('div', { class: 'fn-lista' }, ...l.map(voce));
    pop.replaceChildren(
      h('div', { class: 'fn-testa' }, h('b', {}, 'Finestre aperte'), h('span', {}, String(l.length))),
      l.some(w => !w.io && w.vicina)
        ? h('p', { class: 'fn-tasti' }, h('kbd', {}, 'Ctrl'), '+', h('kbd', {}, 'Alt'), '+', h('kbd', {}, '→'), ' passa alla finestra successiva')
        : '',
      lista,
      nota ? h('p', { class: 'fn-nota', role: 'status' }, nota) : '',
      h(
        'button',
        {
          type: 'button',
          class: 'fn-nuova',
          role: 'menuitem',
          onclick: () => {
            nuova();
            chiudi(false);
          },
        },
        ic('plus', 16),
        'Nuova finestra',
      ),
    );
  }
  async function apri(btn) {
    if (pop) {
      chiudi();
      return;
    }
    anchor = btn;
    pop = h('div', { class: 'fn-pop', role: 'menu', 'aria-label': 'Finestre aperte' });
    document.body.append(pop);
    const r = btn.getBoundingClientRect();
    pop.style.top = Math.round(r.bottom + 8) + 'px';
    pop.style.right = Math.max(8, Math.round(innerWidth - r.right)) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    disegna();
    addEventListener('pointerdown', fuori, true);
    addEventListener('keydown', tasti, true);
    (pop.querySelector('.fn-v:not([disabled])') || pop.querySelector('.fn-nuova'))?.focus();
    await Finestre.rileggi();
    const f = document.activeElement?.textContent;
    disegna();
    // il fuoco resta sulla stessa voce dopo l'elenco aggiornato
    const voci = pop ? [...pop.querySelectorAll('.fn-v:not([disabled]), .fn-nuova')] : [];
    (voci.find(v => v.textContent === f) || voci[0])?.focus();
  }
  // con un documento già aperto e un file nuovo dalla home: dove aprirlo (la finestra nuova tiene distinti i due lavori)
  function dove(nuovo, aperto, versioni) {
    return new Promise(res => {
      let fatto = false;
      const fin = v => {
        if (fatto) return;
        fatto = true;
        res(v);
        m.close();
      };
      const m = modal(
        [
          h('h3', {}, 'Dove apro il file?'),
          h(
            'p',
            {},
            `In questa finestra c'è «${aperto}»${versioni > 1 ? ` con ${versioni} versioni` : ''}. «${nuovo}» può ` +
              `aprirsi in una finestra sua: i due lavori restano distinti e passi dall'uno all'altro da «Finestre», in alto.`,
          ),
          h(
            'div',
            { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap' } },
            h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'),
            h('button', { class: 'btn', onclick: () => fin('qui') }, versioni > 1 ? 'Chiudi l’altro e apri qui' : 'Apri qui'),
            h('button', { class: 'btn primary fn-dove-nuova', onclick: () => fin('finestra') }, ic('finestre', 16), 'Nuova finestra'),
          ),
        ],
        { width: 520, onClose: () => fin(null) },
      );
      setTimeout(() => m.box?.querySelector?.('.fn-dove-nuova')?.focus(), 0);
    });
  }
  return { apri, chiudi, ridisegna: disegna, dove, passa, nuova, _aperto: () => !!pop };
})();
