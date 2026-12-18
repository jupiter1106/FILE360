import { carica, segnala } from './avvio.js';
import { Ads, Flow } from './documento-attivo.js';
import { IS_ARTIFACT, IS_SITE, PAGES, SITE_BASE, h, ic } from './fondamenta.js';
import { Brand } from './marchio.js';
import { nav } from './navigazione.js';
import { Novita } from './novita.js';
import { GROUPS, SEO, SHORT_DESC, TOOLS } from './strumenti-elenco.js';
/* Indirizzi e pagine del sito: titoli, descrizioni, domande frequenti, piè di pagina */
/* ---------- indirizzi ----------
   file unico e pagina pubblicata: #strumento · sito: una pagina vera per strumento (/unire-pdf/), indicizzabile */
export const PATH_MODE = IS_SITE;

export const pagePath = id => (id && TOOLS[id] ? SEO.slug(id) + '/' : '');

export function urlFor(id) {
  return PATH_MODE ? new URL(pagePath(id), SITE_BASE).pathname : '#' + (id || '');
}

const canonicalFor = id => (window.OFFICINA_SITE || location.origin + '/') + pagePath(id);

export function setMeta(id) {
  const m = SEO.meta(id);
  document.title = m.title;
  const set = (sel, attr, val) => {
    const el = document.head.querySelector(sel);
    if (el) el.setAttribute(attr, val);
  };
  set('meta[name="description"]', 'content', m.desc);
  if (PATH_MODE) {
    const url = canonicalFor(id);
    set('link[rel="canonical"]', 'href', url);
    set('meta[property="og:url"]', 'content', url);
    set('meta[property="og:title"]', 'content', m.title);
    set('meta[property="og:description"]', 'content', m.desc);
  }
}

/* «come funziona», domande frequenti e altri strumenti: utili a chi arriva da un motore di ricerca */
function faqList(items) {
  return h(
    'div',
    { class: 'faq' },
    items.map(([q, a]) => h('details', {}, h('summary', {}, h('span', {}, q), ic('chevron', 16)), h('p', {}, a))),
  );
}

function toolLink(id, cls = 'seo-link') {
  const t = TOOLS[id];
  return h(
    'a',
    {
      class: cls,
      href: urlFor(id),
      style: { '--hue': t.hue },
      onclick: e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        Flow.go(id);
      },
    },
    ic(t.icon, 16),
    h('span', {}, t.title),
  );
}

const leadOf = p =>
  p.desc.replace(/\s+(Prova ora|Apri il (PDF|modulo)( e ruotalo)?|Trascina (il file|i file e inizia)|Converti ora|Scegli le foto e crea il PDF)\.$/, '');

export function seoTool(id) {
  const p = SEO.P[id];
  if (!p) return null;
  // passi e domande frequenti arrivano con il loro modulo (testi lunghi, fuori dall'avvio): la sezione c'è subito, si riempie dopo
  const passi = h('ol', { class: 'seo-steps' }),
    faq = h('div', { class: 'seo-faq', hidden: true }, h('h2', {}, 'Domande frequenti'));
  carica('SEO_TESTI')
    .then(({ SEO_TESTI }) => {
      const x = SEO_TESTI[id];
      if (!x) return;
      passi.append(...x.steps.map((st, i) => h('li', {}, h('b', {}, String(i + 1)), h('span', {}, st))));
      faq.append(faqList(x.faq));
      faq.hidden = false;
    })
    .catch(() => {});
  return h(
    'section',
    { class: 'seo seo-tool', 'aria-label': 'Come funziona' },
    h('div', { class: 'seo-how' }, h('h2', {}, p.h2 || p.title), h('p', { class: 'seo-lead' }, leadOf(p)), passi),
    faq,
    p.rel && p.rel.length
      ? h(
          'nav',
          { class: 'seo-rel', 'aria-label': 'Spesso usato insieme' },
          h('h2', {}, 'Spesso usato insieme'),
          h(
            'div',
            { class: 'seo-rel-l' },
            p.rel
              .filter(k => TOOLS[k])
              .map(k => {
                const a = toolLink(k, 'seo-rel-a');
                a.append(h('small', {}, SHORT_DESC[k] || ''));
                return a;
              }),
          ),
        )
      : null,
    typeof Ads !== 'undefined' ? Ads.slot('tool-info', id) : null,
    h(
      'nav',
      { class: 'seo-more', 'aria-label': 'Altri strumenti' },
      h('h2', {}, 'Altri strumenti'),
      h(
        'div',
        { class: 'seo-groups' },
        GROUPS.map(([label, ids]) =>
          h(
            'div',
            { class: 'seo-g' },
            h('div', { class: 'seo-g-t' }, label),
            h(
              'div',
              { class: 'seo-links' },
              ids.filter(k => k !== id).map(k => toolLink(k)),
            ),
          ),
        ),
      ),
    ),
    siteFoot(),
  );
}

/* piè di pagina: nel sito con le pagine legali e i contatti */
export function siteFoot() {
  const mark = h(
    'div',
    { class: 'foot-mark' },
    h('span', { class: 'foot-logo', html: Brand.logoSvg(40, { live: true }) }),
    h('span', { class: 'wordmark' }, 'file', h('b', {}, '360')),
  );
  const sg = h('button', { type: 'button', class: 'foot-sg', onclick: () => segnala() }, ic('send', 14), 'Segnala un problema o un’idea');
  if (!IS_SITE)
    return h(
      'footer',
      { class: 'site-foot' },
      mark,
      h('div', { class: 'foot' }, h('button', { type: 'button', class: 'foot-nv', onclick: () => Novita.cronologia() }, Novita.etichetta()), sg),
    );
  const line = h(
    'div',
    { class: 'foot' },
    h('span', { class: 'foot-logo', html: Brand.logoSvg(18) }),
    IS_SITE ? 'file360 · i file vengono elaborati nel browser, senza caricarli su un server' : 'file360 · tutto avviene sul tuo dispositivo',
    IS_ARTIFACT ? null : ' · l’OCR scarica il modello della lingua una sola volta, al primo uso',
    h('button', { type: 'button', class: 'foot-nv', onclick: () => Novita.cronologia() }, Novita.etichetta()),
  );
  const work = Object.keys(PAGES).length
    ? h(
        'nav',
        { class: 'work-links', 'aria-label': 'Il tuo lavoro, a piè di pagina' },
        Object.entries(PAGES).map(([id, P]) =>
          h(
            'a',
            {
              href: '#' + id,
              onclick: e => {
                e.preventDefault();
                nav(id);
              },
            },
            ic(P.icon, 14),
            P.title,
          ),
        ),
      )
    : null;
  if (!IS_SITE) return work ? h('footer', { class: 'site-foot' }, line, work) : line;
  const a = (href, t) => h('a', { href: new URL(href, SITE_BASE).pathname }, t);
  return h(
    'footer',
    { class: 'site-foot' },
    line,
    work,
    h(
      'nav',
      { class: 'site-links', 'aria-label': 'Informazioni' },
      a('informazioni/', 'Informazioni'),
      a('privacy/', 'Privacy'),
      a('termini/', 'Condizioni d’uso'),
      a('informazioni/#contatti', 'Contatti e segnalazioni'),
      sg,
      window.OFFICINA_ADS && window.OFFICINA_ADS.mode !== 'off' ? a('informazioni/#pubblicita', 'Pubblicità e sponsor') : null,
      typeof Ads !== 'undefined' && Ads.consentLink ? Ads.consentLink() : null,
    ),
  );
}

export function seoHome() {
  return h(
    'section',
    { class: 'seo seo-home' },
    h('h2', { class: 'seo-why-t', id: 'seo-why-t' }, 'Perché usare file360'),
    h(
      'div',
      // sul telefono scorre di lato: si raggiunge anche con la tastiera
      { class: 'seo-why', role: 'region', tabindex: '0', 'aria-labelledby': 'seo-why-t' },
      SEO.HOME.why.map(([icon, t, d]) => h('div', { class: 'why' }, h('span', { class: 'why-ic' }, ic(icon, 20)), h('h3', {}, t), h('p', {}, d))),
    ),
    h(
      'div',
      { class: 'seo-faq' },
      h('h2', {}, 'Domande frequenti'),
      faqList(SEO.HOME.faq.filter(q => q[2] !== 'site' || (IS_SITE && window.OFFICINA_COUNTER))),
    ),
  );
}
