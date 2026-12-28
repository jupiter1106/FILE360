import { fmtSize, segnala, siApre } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { IS_SITE, PAGES, aggiungiStile, h, ic } from './fondamenta.js';
import { Prefs } from './home.js';
import { Installa } from './installa.js';
import { Brand } from './marchio.js';
import { nav, routeId } from './navigazione.js';
import { Novita } from './novita.js';
import { Cmd, Favs } from './preferiti-comandi.js';
import { Onboard } from './professione.js';
import { Projects } from './progetti.js';
import { Activity, Ricette } from './ricette-cloud-attivita.js';
import { Scoperta } from './scoperta.js';
import { urlFor } from './sito-pagine.js';
import { TOOLS } from './strumenti-elenco.js';
import { UX } from '../ux.js';
import STILE_DEL_MODULO from '../stile/moduli/app-menu.css';
aggiungiStile(STILE_DEL_MODULO, 'app-menu');
/* file360 · il menu laterale (arriva quando lo si apre; nel nucleo resta la facciata Drawer) */
/* ---------- il menu a comparsa (pulsante ☰ in alto a sinistra) ----------
   Una colonna scura con il marchio grande e il motto, e quello che completa la home: dove andare, azioni rapide,
   i preferiti, un suggerimento alla volta (con il pulsante per provarlo) e cosa succede ai tuoi file.
   Si apre sopra la pagina, si chiude con Esc, con un clic fuori o scegliendo una voce. */
export const DrawerCorpo = (() => {
  let el = null,
    scrim = null,
    back = null,
    tipI = Math.floor(Math.random() * 7);
  const btn = () => document.getElementById('menu-btn');
  const TIPS = [
    ['Trascina un file direttamente sopra uno strumento: si apre già caricato, senza passare dal riquadro.', null],
    ['Premi Ctrl+Invio per eseguire lo strumento aperto, senza cercare il pulsante.', ['Tutte le scorciatoie', () => typeof UX !== 'undefined' && UX.help()]],
    ['Hai sbagliato? Ctrl+Z torna alla versione precedente del documento, anche dopo aver applicato uno strumento.', null],
    ['Una ricetta ripete gli stessi passaggi su tanti file: trascina i file sopra la ricetta e fa tutto da sola.', ['Apri le ricette', () => nav('ricette')]],
    ['Fai una foto a un foglio: file360 lo trova, lo ritaglia, lo raddrizza e lo schiarisce.', ['Apri Migliora', () => Flow.go('migliora')]],
    ['Metti la stellina agli strumenti che usi di più: compaiono sopra il riquadro della home.', null],
    [
      'Non sai quale strumento ti serve? Descrivi cosa devi fare: «Prepara il file» guarda il file e sceglie i passaggi.',
      ['Prova «Prepara il file»', () => Flow.go('assistente')],
    ],
  ];
  const fileIn = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    onchange: () => {
      const f = [...fileIn.files];
      fileIn.value = '';
      if (f.length) openFiles(f);
    },
  });
  // i file scelti dal menu arrivano al riquadro della home come se li avessi trascinati lì
  function openFiles(files) {
    const deliver = () => {
      const box = document.querySelector('.home .wb');
      if (!box) return false;
      const dt = new DataTransfer();
      files.forEach(f => dt.items.add(f));
      box.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      return true;
    };
    if (routeId && routeId()) nav('');
    let n = 0;
    const tryIt = () => {
      if (!deliver() && ++n < 40) setTimeout(tryIt, 50);
    };
    setTimeout(tryIt, 0);
  }
  const row = (icon, label, sub, fn, extra = {}) =>
    h(
      'button',
      {
        type: 'button',
        class: 'dr-row' + (extra.cls ? ' ' + extra.cls : ''),
        onclick: () => {
          close();
          fn();
        },
      },
      h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic(icon, 18)),
      h('span', { class: 'dr-tx' }, h('b', {}, label), sub ? h('span', {}, sub) : null),
      extra.kbd ? h('kbd', {}, extra.kbd) : null,
    );
  const MOD = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || '') ? '⌘' : 'Ctrl';
  function tipBox() {
    const box = h('div', { class: 'dr-tip', 'aria-live': 'polite' });
    const draw = () => {
      const TIPS_ALL = [...(Prefs.profile()?.[4] || []).map(t => [t, null]), ...TIPS],
        TIPS_N = TIPS_ALL.length;
      const [text, act] = TIPS_ALL[tipI % TIPS_N];
      box.replaceChildren(
        ...[
          h(
            'div',
            { class: 'dr-tip-h' },
            ic('bulb', 16),
            h('span', {}, 'Lo sapevi?'),
            h('span', { class: 'grow' }),
            h(
              'button',
              {
                type: 'button',
                class: 'dr-mini',
                'aria-label': 'Suggerimento precedente',
                onclick: () => {
                  tipI = (tipI + TIPS_N - 1) % TIPS_N;
                  draw();
                },
              },
              ic('left', 15),
            ),
            h('span', { class: 'dr-tip-n' }, `${(tipI % TIPS_N) + 1}/${TIPS_N}`),
            h(
              'button',
              {
                type: 'button',
                class: 'dr-mini',
                'aria-label': 'Suggerimento successivo',
                onclick: () => {
                  tipI = (tipI + 1) % TIPS_N;
                  draw();
                },
              },
              ic('right', 15),
            ),
          ),
          h('p', {}, text),
          act
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'dr-tip-go',
                  onclick: () => {
                    close();
                    act[1]();
                  },
                },
                act[0],
                ic('arrow', 15),
              )
            : null,
        ].filter(Boolean),
      );
    };
    draw();
    return box;
  }
  function build() {
    const pages = Object.entries(typeof PAGES !== 'undefined' ? PAGES : {});
    const favs = (typeof Favs !== 'undefined' ? Favs.list() : []).filter(id => TOOLS[id]);
    const counts = {};
    const work = h(
      'div',
      { class: 'dr-work' },
      pages.map(([id, P]) => {
        const n = h('span', { class: 'dr-count' });
        counts[id] = n;
        return h(
          'a',
          {
            class: 'dr-page',
            href: '#' + id,
            dataset: { id },
            style: { '--hue': P.hue },
            onclick: e => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
              e.preventDefault();
              close();
              nav(id);
            },
          },
          h('span', { class: 'dr-ic', 'aria-hidden': 'true' }, ic(P.icon, 18)),
          h('b', {}, P.title),
          n,
        );
      }),
    );
    (async () => {
      try {
        if (counts.progetti && typeof Projects !== 'undefined') {
          const a = await Projects.list();
          counts.progetti.textContent = a.length || '';
        }
        if (counts.ricette && typeof Ricette !== 'undefined') counts.ricette.textContent = Ricette.list().length || '';
        if (counts.attivita && typeof Activity !== 'undefined') {
          const a = await Activity.list();
          const d = new Date().toDateString();
          const k = a.filter(e => new Date(e.at).toDateString() === d).length;
          counts.attivita.textContent = k ? k + ' oggi' : '';
        }
      } catch {}
    })();
    const space = h('span', {}, 'Spazio usato: …');
    (async () => {
      try {
        const e = await navigator.storage?.estimate?.();
        space.textContent = e ? `Spazio usato da progetti e versioni: ${fmtSize(e.usage || 0)}` : 'Progetti e versioni restano in questo browser';
      } catch {
        space.textContent = 'Progetti e versioni restano in questo browser';
      }
    })();
    const dark =
      document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    const themeBtn = document.getElementById('theme-btn');
    el.replaceChildren(
      ...[
        h(
          'div',
          { class: 'dr-top' },
          h(
            'div',
            { class: 'dr-brand' },
            h('span', { class: 'dr-logo', html: Brand.logoSvg(64, { live: true }) }),
            h('div', {}, h('div', { class: 'dr-wm' }, 'file', h('b', {}, '360')), h('p', { class: 'dr-motto' }, 'Ogni lavoro sui tuoi file, in un giro solo.')),
          ),
          h('button', { type: 'button', class: 'dr-x', 'aria-label': 'Chiudi il menu', onclick: () => close() }, ic('x', 20)),
        ),
        (() => {
          const r = typeof Installa !== 'undefined' ? Installa.riga() : null;
          return r ? h('section', { class: 'dr-sec', 'aria-label': 'App' }, h('h3', {}, 'App'), r) : null;
        })(),
        h(
          'nav',
          { class: 'dr-sec', 'aria-label': 'Inizia' },
          h('h3', {}, 'Inizia'),
          row('upload', 'Apri un file', 'PDF, foto, .p7m, fatture XML, bilanci', () => fileIn.click(), { cls: 'main' }),
          row('search', 'Cerca uno strumento', 'Scrivi cosa devi fare, anche a parole tue', () => Cmd.show(), { kbd: MOD + ' K' }),
          TOOLS.assistente ? row('spark', 'Prepara il file', 'PEC, portali, stampa, archivio: i passaggi li scelgo io', () => Flow.go('assistente')) : null,
          typeof Ricette !== 'undefined'
            ? row('recipe', 'Nuova ricetta', 'Una sequenza di passaggi da rilanciare con un clic', () => {
                nav('ricette');
                setTimeout(() => Ricette.editor(null, () => {}), 120);
              })
            : null,
          fileIn,
        ),
        pages.length ? h('nav', { class: 'dr-sec', 'aria-label': 'Il tuo lavoro' }, h('h3', {}, 'Il tuo lavoro'), work) : null,
        favs.length
          ? h(
              'nav',
              { class: 'dr-sec', 'aria-label': 'Preferiti' },
              h('h3', {}, 'Preferiti'),
              h(
                'div',
                { class: 'dr-favs' },
                favs.map(id => {
                  const t = TOOLS[id];
                  return h(
                    'a',
                    {
                      class: 'dr-fav',
                      href: urlFor(id),
                      style: { '--hue': t.hue },
                      onclick: e => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
                        e.preventDefault();
                        close();
                        Flow.go(id);
                      },
                    },
                    ic(t.icon, 15),
                    t.short,
                  );
                }),
              ),
            )
          : null,
        tipBox(),
        h(
          'section',
          { class: 'dr-sec dr-info', 'aria-label': 'I tuoi file' },
          h('h3', {}, 'I tuoi file'),
          h(
            'p',
            {},
            ic('shield', 16),
            h(
              'span',
              {},
              IS_SITE
                ? 'Nessun file viene caricato: tutto avviene nel tuo browser.'
                : 'Nessun file lascia il dispositivo: tutto avviene qui, anche senza internet.',
            ),
          ),
          h('p', {}, ic('disk', 16), space),
          h('p', {}, ic('keyboard', 16), h('span', {}, 'Premi ', h('kbd', {}, '?'), ' per tutte le scorciatoie da tastiera')),
        ),
        typeof Novita !== 'undefined'
          ? h(
              'nav',
              { class: 'dr-sec', 'aria-label': 'Versioni' },
              h('h3', {}, 'Versioni'),
              row(
                'layers',
                `Versioni e novità · ${Novita.ultima.v} ${Novita.ultima.nome}`,
                'Tutte le implementazioni, da Officina PDF a oggi, con le date',
                () => {
                  close();
                  Novita.cronologia();
                },
              ),
            )
          : null,
        h(
          'nav',
          { class: 'dr-sec', 'aria-label': 'Aiutaci a migliorare' },
          h('h3', {}, 'Aiutaci a migliorare'),
          row(
            'send',
            'Segnala un problema o un’idea',
            'Anche con il file che non viene bene: diventa un caso di prova',
            () => {
              close();
              segnala();
            },
            { cls: 'dr-sg' },
          ),
          (() => {
            try {
              return localStorage.getItem('file360-segnala-casella')
                ? row('comment', 'Segnalazioni ricevute', 'Solo per chi sviluppa file360', () => {
                    close();
                    nav('segnalazioni');
                  })
                : null;
            } catch {
              return null;
            }
          })(),
        ),
        h(
          'section',
          { class: 'dr-sec dr-set', 'aria-label': 'Impostazioni' },
          h('h3', {}, 'Impostazioni'),
          row(
            Prefs.profile()?.[2] || 'user',
            'Il tuo lavoro',
            Prefs.profile() ? Prefs.profile()[1] + ' · cambia' : 'Facoltativo: metto in cima i tuoi strumenti',
            () => {
              close();
              Onboard.show();
            },
          ),
          h(
            'div',
            { class: 'dr-theme dr-anim', role: 'radiogroup', 'aria-label': 'Animazioni' },
            h('span', { class: 'dr-lab' }, 'Animazioni'),
            [
              ['full', 'Sì'],
              ['off', 'No'],
            ].map(([v, l]) =>
              h(
                'button',
                {
                  type: 'button',
                  role: 'radio',
                  'aria-checked': String(Prefs.anim === v),
                  class: 'dr-chip' + (Prefs.anim === v ? ' on' : ''),
                  onclick: () => {
                    Prefs.set({ anim: v, asked: true });
                    build();
                  },
                },
                l,
              ),
            ),
          ),
          typeof Scoperta !== 'undefined'
            ? h(
                'div',
                {
                  class: 'dr-theme dr-sugg',
                  role: 'radiogroup',
                  'aria-label': 'Suggerimenti «Lo sapevi?»',
                  title: 'In home, ogni tanto, su uno strumento che non hai ancora usato fino in fondo',
                },
                h('span', { class: 'dr-lab' }, 'Suggerimenti'),
                [
                  [true, 'Sì'],
                  [false, 'No'],
                ].map(([v, l]) =>
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'radio',
                      'aria-checked': String(Scoperta.attivi() === v),
                      class: 'dr-chip' + (Scoperta.attivi() === v ? ' on' : ''),
                      onclick: () => {
                        Scoperta.attiva(v);
                        build();
                      },
                    },
                    l,
                  ),
                ),
              )
            : null,
        ),
        h(
          'div',
          { class: 'dr-foot' },
          themeBtn && !themeBtn.hidden && window.Theme
            ? h(
                'div',
                { class: 'dr-theme', role: 'radiogroup', 'aria-label': 'Tema' },
                [
                  ['auto', 'Automatico'],
                  ['light', 'Chiaro'],
                  ['dark', 'Scuro'],
                ].map(([v, l]) =>
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'radio',
                      'aria-checked': String(Theme.choice() === v),
                      class: 'dr-chip' + (Theme.choice() === v ? ' on' : ''),
                      title: v === 'auto' ? 'Come il dispositivo; se non ne ha uno, scuro dalle 15 alle 7' : null,
                      onclick: () => Theme.set(v),
                    },
                    l,
                  ),
                ),
              )
            : null,
          typeof UX !== 'undefined'
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'dr-chip',
                  onclick: () => {
                    close();
                    UX.help();
                  },
                },
                ic('keyboard', 15),
                'Scorciatoie',
              )
            : null,
          typeof Novita !== 'undefined'
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'dr-chip dr-ver',
                  onclick: () => {
                    close();
                    Novita.cronologia();
                  },
                },
                'file360 ' + Novita.ultima.v,
              )
            : h('span', { class: 'dr-ver' }, 'file360'),
        ),
      ].filter(Boolean),
    );
  }
  function trap(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...el.querySelectorAll('button, a[href], input:not([hidden])')].filter(x => x.offsetParent);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && i === f.length - 1) {
      e.preventDefault();
      f[0].focus();
    }
  }
  function open() {
    if (!el) {
      el = h('aside', { class: 'drawer', id: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu di file360', tabindex: '-1' });
      scrim = h('div', { class: 'drawer-scrim', onclick: () => close() });
      document.body.append(scrim, el);
      el.addEventListener('keydown', trap);
    }
    if (el.classList.contains('open')) return;
    back = document.activeElement;
    build();
    siApre(close, () => !!document.querySelector('.app[inert]'));
    el.hidden = scrim.hidden = false;
    requestAnimationFrame(() => {
      el.classList.add('open');
      scrim.classList.add('open');
      (el.querySelector('.dr-row.main') || el).focus();
    });
    btn()?.setAttribute('aria-expanded', 'true');
    document.querySelector('.app')?.setAttribute('inert', '');
  }
  function close() {
    if (!el || !el.classList.contains('open')) return;
    el.classList.remove('open');
    scrim.classList.remove('open');
    btn()?.setAttribute('aria-expanded', 'false');
    document.querySelector('.app')?.removeAttribute('inert');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(
      () => {
        if (!el.classList.contains('open')) {
          el.hidden = scrim.hidden = true;
        }
      },
      reduce ? 0 : 300,
    );
    const b = back && back.isConnected && back !== document.body ? back : btn();
    b?.focus?.({ preventScroll: true });
  }
  return {
    open,
    close,
    toggle: () => (el && el.classList.contains('open') ? close() : open()),
    isOpen: () => !!el && el.classList.contains('open'),
    refresh: () => {
      if (el && el.classList.contains('open')) build();
    },
  };
})();
