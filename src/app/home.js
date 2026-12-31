import { Moduli, Stato, carica, iconBtn, toastActions } from './avvio.js';
import { Ads, Counter, Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { $, IS_ARTIFACT, IS_IOS, IS_TOUCH, PAGES, h, ic } from './fondamenta.js';
import { Installa } from './installa.js';
import { Brand } from './marchio.js';
import { acceptFiles, filesFromDrop, handoff, nav, onLeave, runCleanups } from './navigazione.js';
import { Orbita } from './orbita.js';
import { Cmd, Favs, Recents } from './preferiti-comandi.js';
import { Projects } from './progetti.js';
import { Activity, Ricette } from './ricette-cloud-attivita.js';
import { Scoperta } from './scoperta.js';
import { seoHome, setMeta, siteFoot } from './sito-pagine.js';
import { aggiornaStati, montaConStati } from './stati.js';
import { FISCAL_GROUP, GROUPS, TOOLS } from './strumenti-elenco.js';
import { BgFlow } from '../ux.js';
/* La home e il menu: colonna laterale, preferiti, ricerca, profili, pagine */
export function buildRail() {
  const rail = $('#rail');
  const btn = (id, t) => {
    const fav = typeof Favs !== 'undefined' && Favs.has(id);
    const b = h(
      'button',
      { class: 'rail-btn', dataset: { id }, title: t.title + (fav ? ' ★' : ''), style: { '--hue': t.hue }, onclick: () => Flow.go(id) },
      ic(t.icon, 20),
      h('span', {}, t.short),
    );
    if (fav) b.append(h('i', { class: 'fav-dot', 'aria-hidden': 'true' }));
    const nu = typeof Scoperta !== 'undefined' && Scoperta.bollino(id, 'rail-nuovo');
    if (nu) {
      b.append(nu);
      b.title += ' · Nuovo';
    }
    return b;
  };
  const homeBtn = h(
    'button',
    { class: 'rail-btn', dataset: { id: '' }, title: 'Tutti gli strumenti · Ctrl+K per cercare', style: { '--hue': 'var(--accent)' }, onclick: () => nav('') },
    ic('grid', 20),
    h('span', {}, 'Home'),
  );
  const nodes = [homeBtn];
  // il tuo lavoro (progetti, ricette, attività): subito sotto Home, sempre a portata di mano
  if (Object.keys(PAGES).length)
    Object.entries(PAGES).forEach(([id, P]) =>
      nodes.push(
        h(
          'button',
          { class: 'rail-btn rail-page', dataset: { id }, title: P.title, style: { '--hue': P.hue }, onclick: () => nav(id) },
          ic(P.icon, 20),
          h('span', {}, P.short),
        ),
      ),
    );
  // preferiti in cima agli strumenti, se ce ne sono
  const favIds = (typeof Favs !== 'undefined' ? Favs.list() : []).filter(id => TOOLS[id]);
  if (favIds.length) {
    nodes.push(h('div', { class: 'rail-sep fav', title: 'Preferiti' }, ic('star', 10)));
    favIds.forEach(id => nodes.push(btn(id, TOOLS[id])));
  }
  GROUPS.forEach(([label, ids]) => {
    const rest = ids.filter(id => !favIds.includes(id));
    if (!rest.length) return;
    nodes.push(
      h('div', { class: 'rail-sep' + (label === FISCAL_GROUP ? ' fiscal' : ''), title: label }, label === FISCAL_GROUP ? h('span', {}, 'Fisco') : null),
    );
    rest.forEach(id => nodes.push(btn(id, TOOLS[id])));
  });
  rail.replaceChildren(...nodes);
  railTab();
  if (typeof Drawer !== 'undefined') Drawer.refresh();
  if (!rail._keys) {
    rail._keys = true;
    rail.addEventListener('keydown', e => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const bs = [...rail.querySelectorAll('.rail-btn')],
        i = bs.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : Math.max(0, Math.min(bs.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      bs.forEach((b, k) => (b.tabIndex = k === n ? 0 : -1));
      bs[n].focus();
    });
  }
  buildTopWork();
}

/* in alto: Progetti, Ricette e Attività sempre visibili (anche sul telefono, dove la barra laterale non c'è) */
function buildTopWork() {
  const el = document.getElementById('top-work');
  if (!el) return;
  el.replaceChildren(
    ...Object.entries(PAGES).map(([id, P]) =>
      h(
        'button',
        {
          class: 'tw-btn',
          dataset: { id },
          style: { '--hue': P.hue },
          'data-tip': P.title + ': ' + P.desc.split(/[.:]/)[0].toLowerCase(),
          'aria-label': P.title,
          onclick: () => nav(id),
        },
        ic(P.icon, 17),
        h('span', {}, P.title),
      ),
    ),
  );
  el.hidden = !el.children.length;
  Moduli.Compiti?.badge();
}

/* il menu a comparsa (☰): la colonna vera (DrawerCorpo, in menu.js) arriva quando lo si apre */
export const Drawer = {
  open: () =>
    carica('DrawerCorpo').then(
      m => m.DrawerCorpo.open(),
      e => Errors.show(e),
    ),
  close: () => Moduli.DrawerCorpo?.close(),
  toggle: () => (Moduli.DrawerCorpo ? Moduli.DrawerCorpo.toggle() : Drawer.open()),
  isOpen: () => !!Moduli.DrawerCorpo?.isOpen(),
  refresh: () => Moduli.DrawerCorpo?.refresh(),
};

// con la tastiera la barra è un solo punto di sosta (la voce attiva); dentro ci si muove con le frecce
function railTab() {
  const bs = [...document.querySelectorAll('#rail .rail-btn')];
  if (!bs.length) return;
  const on = bs.find(b => b.classList.contains('on')) || bs[0];
  bs.forEach(b => (b.tabIndex = b === on ? 0 : -1));
}

export let RAIL_ON = '';

export function markRail(id) {
  RAIL_ON = id || '';
  document.querySelectorAll('.rail-btn, .tw-btn').forEach(b => {
    const on = b.dataset.id === (id || '');
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
    if (on && id && b.classList.contains('rail-btn')) b.scrollIntoView({ block: 'nearest' });
  });
  railTab();
}

/* stellina dei preferiti nell'angolo di ogni scheda: un clic e lo strumento va in cima (home, barra, ricerca) */
export function favStar(id) {
  const t = TOOLS[id],
    on = Favs.has(id);
  const tip = on ? `Togli «${t.short}» dai preferiti` : `Metti «${t.short}» tra i preferiti: lo trovi sempre in cima`;
  return h(
    'button',
    {
      type: 'button',
      class: 'fav-star' + (on ? ' on' : ''),
      'aria-pressed': String(on),
      'aria-label': tip,
      'data-tip': on ? 'Togli dai preferiti' : 'Aggiungi ai preferiti',
      onclick: e => {
        e.preventDefault();
        e.stopPropagation();
        const messo = Favs.toggle(id);
        toastActions(messo ? `«${t.short}» aggiunto ai preferiti` : `«${t.short}» tolto dai preferiti`, [['Annulla', () => Favs.toggle(id)]], 5000);
      },
    },
    ic(on ? 'star' : 'star-o', 17),
  );
}

/* suggerimento immediato per i pulsanti con la sola icona (data-tip): compare subito, anche con la tastiera */
const Tip = (() => {
  let el = null,
    timer = 0,
    cur = null;
  const hide = () => {
    clearTimeout(timer);
    cur = null;
    el?.classList.remove('on');
  };
  function show(t) {
    const text = t.getAttribute('data-tip');
    if (!text || !t.isConnected) return;
    el ||= document.body.appendChild(h('div', { class: 'tip', role: 'tooltip', 'aria-hidden': 'true' }));
    el.textContent = text;
    el.style.left = '0px';
    el.style.top = '0px';
    el.classList.add('on');
    const r = t.getBoundingClientRect(),
      w = el.offsetWidth,
      ht = el.offsetHeight;
    let x = Math.round(r.left + r.width / 2 - w / 2),
      y = Math.round(r.bottom + 8);
    if (y + ht > innerHeight - 6) y = Math.round(r.top - ht - 8);
    x = Math.max(6, Math.min(innerWidth - w - 6, x));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
  }
  document.addEventListener('pointerover', e => {
    const t = e.target.closest?.('[data-tip]');
    if (t === cur) return;
    hide();
    if (!t || e.pointerType === 'touch') return;
    cur = t;
    timer = setTimeout(() => show(t), 260);
  });
  document.addEventListener('focusin', e => {
    const t = e.target.closest?.('[data-tip]');
    hide();
    if (t && t.matches(':focus-visible')) {
      cur = t;
      show(t);
    }
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide, true);
  addEventListener('scroll', hide, true);
  return { hide };
})();

// un file trascinato sopra una scheda (o un compito): diventa il riquadro di caricamento di quello strumento
export function dropOpens(card, id) {
  const t = TOOLS[id],
    hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  card.addEventListener('dragenter', e => {
    if (hasFiles(e)) {
      e.preventDefault();
      card.classList.add('dropping');
    }
  });
  card.addEventListener('dragover', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = 'copy';
    } catch (_) {
      /* niente */
    }
    card.classList.add('dropping');
  });
  card.addEventListener('dragleave', e => {
    if (!card.contains(e.relatedTarget)) card.classList.remove('dropping');
  });
  card.addEventListener('drop', async e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    card.classList.remove('dropping');
    const raw = t.folder ? await filesFromDrop(e.dataTransfer) : [...e.dataTransfer.files];
    const files = acceptFiles(t, raw);
    if (!files.length) return;
    if (Flow.active() && !(await Flow.closeDoc())) return;
    handoff(id, files);
  });
}

/* «Cosa devi fare?»: tutti gli strumenti, in blocchi per categoria (un colore della palette per categoria).
   In cima l'aiuto per chi non sa quale strumento serve (apre «Prepara il file», che guarda il file e propone i passaggi).
   La ricerca qui sopra filtra l'elenco mentre si scrive; Invio apre la ricerca completa. */
export const INTENTS = [
  ['comprimi', 'Ridurre il peso per PEC e portali'],
  ['unisci', 'Unire più file in uno'],
  ['firme', 'Aprire o verificare un .p7m'],
  ['word', 'Trasformare in Word'],
  ['ocr', 'Rendere ricercabile una scansione'],
  ['migliora', 'Raddrizzare la foto di un foglio'],
  ['oscura', 'Oscurare dati personali'],
  ['moduli', 'Compilare un modulo'],
  ['fatture', 'Leggere una fattura XML'],
  ['dividi', 'Dividere o estrarre pagine'],
  ['ruota', 'Ruotare le pagine'],
];

export const foldText = x =>
  String(x || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export function homeSearch() {
  const input = h('input', {
    class: 'home-search-input',
    type: 'search',
    name: 'q',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: 'Es. riduci il peso, oscura un IBAN…',
    'aria-label': 'Cerca uno strumento o descrivi l’operazione che vuoi fare',
  });
  const form = h(
    'form',
    {
      class: 'home-search',
      role: 'search',
      'aria-label': 'Ricerca strumenti PDF',
      onsubmit: e => {
        e.preventDefault();
        Cmd.show(input.value);
      },
    },
    ic('search', 20),
    input,
    h('kbd', { class: 'home-search-shortcut' }, navigator.platform?.includes('Mac') ? '⌘ K' : 'Ctrl K'),
    h('button', { class: 'home-search-submit', type: 'submit', 'aria-label': 'Cerca tra gli strumenti' }, h('span', {}, 'Cerca'), ic('arrow', 16)),
  );
  const examples = ['Riduci il peso', 'Oscura dati personali', 'PDF in Excel'];
  return h(
    'div',
    { class: 'home-search-wrap' },
    h('div', { class: 'home-search-label' }, 'Che cosa devi fare?'),
    form,
    h(
      'div',
      { class: 'home-search-examples', 'aria-label': 'Esempi di ricerca' },
      h('span', {}, 'Prova:'),
      ...examples.map(q => h('button', { type: 'button', onclick: () => Cmd.show(q) }, q)),
    ),
  );
}

export const PROFILES = [
  [
    'pa',
    'Pubblica amministrazione',
    'building',
    ['firme', 'conforme', 'oscura', 'pdfa', 'numeri', 'unisci'],
    [
      'Per l’albo: «Oscura» toglie i dati personali, poi «PDF/A» prepara il file per la pubblicazione e la conservazione.',
      '«Copia conforme» aggiunge la dicitura con l’impronta del file; poi lo firmi con «Firma».',
    ],
  ],
  [
    'contabile',
    'Contabilità',
    'table',
    ['estrattoconto', 'incassi', 'fatture', 'vendite', 'qrsepa', 'excel', 'f24'],
    [
      '«Estratto conto» porta i movimenti in Excel e verifica che i saldi tornino.',
      'Dalla fattura (XML o PDF) creo il codice QR per pagarla con bonifico dall’app della banca.',
    ],
  ],
  [
    'commercialista',
    'Commercialista',
    'receipt',
    ['f24', 'fatture', 'vendite', 'estrattoconto', 'visure', 'analisi', 'firme', 'xbrl'],
    [
      '«F24 e dichiarazioni» legge tanti F24 insieme e fa il riepilogo per codice tributo.',
      'Dalle visure catastali calcolo anche il valore ai fini IMU di ogni immobile.',
    ],
  ],
  [
    'lavoro',
    'Consulente del lavoro',
    'user',
    ['f24', 'daticontratto', 'proteggi', 'oscura', 'firme', 'moduli'],
    [
      '«Oscura» toglie IBAN, codici fiscali e altri dati personali prima di inoltrare un documento.',
      '«Proteggi» mette una password diversa a ogni cedolino prima dell’invio.',
    ],
  ],
  [
    'notaio',
    'Notaio',
    'seal',
    ['conforme', 'visure', 'firme', 'oscura', 'confronta', 'migliora'],
    [
      '«Copia conforme» con la formula notarile; «Firme» verifica i .p7m che ricevi ed estrae il PDF.',
      '«Confronta» trova ogni parola cambiata tra due bozze dell’atto.',
    ],
  ],
  [
    'avvocato',
    'Avvocato',
    'sign',
    ['conforme', 'leggicontratto', 'daticontratto', 'firme', 'raccogli', 'autentica', 'unisci', 'numeri', 'confronta', 'oscura', 'pdfa'],
    [
      'Attestazione di conformità per il deposito: «Copia conforme»; «Firme» verifica le firme dei .p7m ricevuti.',
      'Allegati numerati con «Numeri di pagina», atti uniti con «Unisci».',
    ],
  ],
  [
    'architetto',
    'Architetto',
    'poster',
    ['misure', 'tavola', 'comprimi', 'confronta', 'firme', 'migliora'],
    [
      '«Misure in scala» si aggancia agli spigoli del disegno: misure esatte su piante e sezioni.',
      '«Stampa una tavola grande» divide un A1 su fogli A4 in scala reale.',
    ],
  ],
  [
    'ingegnere',
    'Ingegnere',
    'ruler',
    ['misure', 'tavola', 'comprimi', 'confronta', 'firme', 'pdfa'],
    ['Tavole troppo pesanti per il portale? «Comprimi» le alleggerisce senza perdere le linee.', '«Confronta» mostra cosa è cambiato tra due revisioni.'],
  ],
  [
    'geometra',
    'Geometra',
    'home',
    ['visure', 'contratto', 'misure', 'tavola', 'migliora', 'comprimi', 'firme'],
    ['Dalle visure catastali: foglio, particella, rendita e valore IMU in Excel.', 'Le planimetrie vecchie scansionate: «Migliora» le raddrizza e le pulisce.'],
  ],
  [
    'sanitario',
    'Medico o sanitario',
    'flask',
    ['laboratorio', 'proteggi', 'oscura', 'moduli', 'unisci', 'migliora'],
    [
      '«Esami di laboratorio» mette i referti in tabella e confronta i valori nel tempo.',
      'Prima di inviare un referto, «Proteggi» lo chiude con una password.',
    ],
  ],
  [
    'insegnante',
    'Insegnante',
    'bulb',
    ['raccogli', 'conta', 'immagini', 'migliora', 'impagina', 'word', 'oscura'],
    ['Le foto delle verifiche diventano un PDF pulito con «Immagini in PDF» e «Migliora».', '«Impagina» stampa 2 o 4 pagine per foglio, o un libretto.'],
  ],
  [
    'studente',
    'Studente',
    'cap',
    ['raccogli', 'tesi', 'conta', 'migliora', 'comprimi', 'pdfa', 'impagina'],
    [
      '«Evidenzia e raccogli» trasforma ciò che evidenzi in un documento da ripassare, con le pagine di origine.',
      '«Tesi» prepara il modello Word con frontespizio e indice, e controlla il PDF finale.',
      '«Conta parole» ti dice battute e cartelle, anche con un limite da rispettare.',
    ],
  ],
  [
    'personale',
    'Uso personale',
    'user',
    ['migliora', 'moduli', 'comprimi', 'unisci', 'firme', 'vettoriale'],
    ['Moduli da compilare? «Compila» trova da solo gli spazi, anche nelle scansioni.', 'Una foto della carta d’identità diventa un PDF pulito con «Migliora».'],
  ],
  ['altro', 'Altro', 'spark', [], []],
];

export const Prefs = (() => {
  const K = 'file360-prefs';
  let p = {};
  try {
    p = JSON.parse(localStorage.getItem(K) || '{}');
  } catch {}
  const apply = () => {
    // due scelte: «Sì» (tutto com'è) o «No»: gli effetti decorativi spariscono dalla pagina (sfondo di documenti, bagliore
    // attorno agli strumenti, caselle che tremano, orbite, apertura animata), non restano fermi. La vecchia «Leggere» vale «No».
    const a = p.anim === 'off' || p.anim === 'light' ? 'off' : 'full';
    document.documentElement.dataset.anim = a;
    try {
      if (typeof BgFlow !== 'undefined') BgFlow.apply();
    } catch (e) {
      console.warn(e);
    }
    // i loghi animati (in alto e in fondo): con «No» diventano fermi, con «Sì» tornano a girare subito, senza ricaricare
    const nuovo = html => {
      const t = document.createElement('template');
      t.innerHTML = html;
      return t.content.firstElementChild;
    };
    if (a === 'off')
      document.querySelectorAll('.logo-live').forEach(s => {
        try {
          s.replaceWith(nuovo(Brand.logoSvg(+s.dataset.liveSize || 32, { title: s.getAttribute('aria-label') || 'file360', live: true })));
        } catch {}
      });
    else
      document.querySelectorAll('svg[data-live-size]').forEach(s => {
        try {
          s.replaceWith(nuovo(Brand.logoSvg(+s.dataset.liveSize || 32, { title: s.getAttribute('aria-label') || 'file360', live: true })));
        } catch {}
      });
  };
  return {
    get prof() {
      return p.prof || null;
    },
    get anim() {
      return p.anim === 'off' || p.anim === 'light' ? 'off' : 'full';
    },
    get asked() {
      return !!p.asked;
    },
    profile() {
      return PROFILES.find(x => x[0] === p.prof) || null;
    },
    set(o) {
      Object.assign(p, o);
      try {
        localStorage.setItem(K, JSON.stringify(p));
      } catch {}
      apply();
    },
    apply,
  };
})();

// in home, sotto il riquadro del file: gli strumenti utili a tutti, e quelli del tuo lavoro
export function showHome() {
  runCleanups();
  Stato.gen++;
  Stato.strumento = null;
  Stato.soggetto = '';
  Stato.input = [];
  markRail('');
  Flow.onOpen(null);
  setMeta('');
  const main = $('#main');
  // chi torna (ha preferiti, strumenti usati o lavori salvati) vuole lavorare: la presentazione si fa piccola
  const back = (typeof Favs !== 'undefined' && Favs.list().length) || (typeof Recents !== 'undefined' && Recents.get().length);
  if (typeof Favs !== 'undefined') {
    const marks = () => segnaPreferiti(main.querySelector(':scope > .home'));
    Favs.on(marks);
    onLeave(() => Favs.off(marks));
  }
  // la home lasciata prima è ancora in #main, nascosta (mettiInMain): si rimostra com'era e si rifà solo ciò che può
  // essere cambiato (riquadro del file, «Il tuo lavoro», «I più usati»). Lo stile e l'impaginazione restano quelli di prima
  const casa = main.querySelector(':scope > .home.orb-home.riposo');
  if (casa) {
    riprendi(main, casa, back);
    main.scrollTop = 0;
    if (typeof Counter !== 'undefined') Counter.show();
    return;
  }
  // la home con l'orbita: una classe sulla pagina (e su body, in montaConStati) al posto di «:has(.orb-hero)», che a ogni
  // nodo inserito nella pagina faceva ricalcolare lo stile di tutta la home (valutazione del 17/12/2026, gruppo 3)
  montaConStati(
    main,
    h(
      'div',
      { class: 'home orb-home' + (back ? ' back' : '') },
      // Orbita: in alto il file e gli strumenti che gli girano intorno; il riquadro del file (documento aperto, preferiti,
      // lavori da riprendere) subito sotto; poi i più usati e tutti i servizi, per categoria o per attività
      ...(() => {
        const [hero, ...resto] = Orbita.home();
        const work = h('div', { class: 'home-left orb-work' }, Flow.homePanel());
        const dentro = Orbita.posa(hero, work);
        Orbita.scura(hero);
        return [hero, ...(dentro ? [] : [work]), ...resto];
      })(),
      workRow(),
      typeof Ads !== 'undefined' ? Ads.slot('home') : null,
      seoHome(),
      siteFoot(),
    ),
  );
  // in cima; la prima volta nel fotogramma successivo, che impagina comunque: qui forzerebbe stile e impaginazione
  // della pagina intera dentro il compito dell'avvio
  if (showHome.seen) main.scrollTop = 0;
  else
    requestAnimationFrame(() => {
      if (main.scrollTop) main.scrollTop = 0;
    });
  const nuova = main.querySelector(':scope > .home');
  // la prima volta le parti della home salgono una dopo l'altra: la classe sta su ciascuna parte e non sulla home, perché
  // togliere dalla home una classe con regole «.home.x > :nth-child(…)» faceva ricalcolare tutta la home (1.181 elementi,
  // circa 110 ms al primo ritorno); ciò che si rifà dopo («Il tuo lavoro», «I più usati») nasce senza e non sale
  if (nuova && !showHome.seen) for (const c of nuova.children) c.classList.add('ds-in');
  if (nuova && typeof Favs !== 'undefined') nuova.dataset.favs = Favs.list().join();
  if (nuova) nuova.riposa = () => Orbita.riposa(nuova);
  showHome.seen = true;
  if (typeof Counter !== 'undefined') Counter.show();
}

// le stelle dei preferiti nella home (anche in quella tenuta da parte: data-favs dice per quali preferiti è aggiornata)
function segnaPreferiti(casa) {
  if (!casa) return;
  casa.dataset.favs = Favs.list().join();
  casa.querySelectorAll('.tl-w').forEach(w => {
    w.classList.toggle('fav', Favs.has(w.dataset.id));
    w.querySelector('.fav-star')?.replaceWith(favStar(w.dataset.id));
  });
}
function riprendi(main, casa, back) {
  for (const c of [...main.childNodes]) if (c !== casa) c.remove();
  casa.classList.remove('riposo');
  // ripartono dal punto in cui erano, con l'ora d'inizio già scritta: play() le lasciava «in attesa» del primo disegno, e
  // quelle delle scene fuori dallo schermo (che non si disegnano) restavano in attesa per sempre, con lo stile di tutte le
  // animazioni rifatto a ogni fotogramma
  const ora = document.timeline?.currentTime;
  casa.ferme?.forEach(a => {
    if (ora == null) a.play();
    else a.startTime = ora - (a.currentTime || 0) / (a.playbackRate || 1);
  });
  // il riquadro toccato riprende le sue transizioni al primo movimento: subito, sotto il dito rimasto lì, ne partiva una
  // di colori (non sulla scheda grafica) e tutte le scene si ricalcolavano a ogni fotogramma
  const senza = casa.senza;
  casa.senza = null;
  if (senza?.length) addEventListener('pointermove', () => senza.forEach(x => x.style.removeProperty('transition')), { once: true, passive: true });
  casa.ferme = null;
  casa.removeAttribute('aria-hidden');
  casa.classList.toggle('back', !!back);
  document.body.classList.add('b-orb');
  const hero = casa.querySelector('.orb-hero'),
    work = casa.querySelector('.orb-work'),
    wr = casa.querySelector('.work-row'),
    nuova = wr && workRow();
  if (nuova) wr.replaceWith(nuova);
  if (work) {
    work.append(Flow.homePanel());
    if (hero) Orbita.posa(hero, work);
  }
  Orbita.ritorna(casa);
  if (typeof Favs !== 'undefined' && casa.dataset.favs !== Favs.list().join()) segnaPreferiti(casa);
  aggiornaStati();
  if (hero) Orbita.scura(hero);
}

/* «Il tuo lavoro» in home: progetti, ricette e attività con quello che contengono, a un clic */
function workRow() {
  if (!Object.keys(PAGES).length) return null;
  const ago = t => {
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'poco fa' : m < 60 ? `${m} min fa` : m < 1440 ? `${Math.round(m / 60)} ore fa` : m < 2880 ? 'ieri' : new Date(t).toLocaleDateString('it-IT');
  };
  const card = (id, empty) => {
    const P = PAGES[id];
    if (!P) return null;
    const stat = h('span', { class: 'wk-n' }),
      sub = h('span', { class: 'wk-s muted small' }, empty);
    const el = h(
      'a',
      {
        class: 'wk',
        href: '#' + id,
        dataset: { id },
        style: { '--hue': P.hue },
        onclick: e => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
          e.preventDefault();
          nav(id);
        },
      },
      h('span', { class: 'wk-ic' }, ic(P.icon, 20)),
      h('span', { class: 'wk-t' }, h('b', {}, P.title, stat), sub),
      h('span', { class: 'wk-go' }, ic('arrow', 16)),
    );
    // il testo completo resta a disposizione anche quando la riga si accorcia (titolo del riquadro)
    new MutationObserver(() => {
      el.title = sub.textContent;
    }).observe(sub, { childList: true, characterData: true, subtree: true });
    el.title = sub.textContent;
    return { el, stat, sub };
  };
  const pj = card('progetti', 'Ogni file che apri diventa un progetto, con versioni e risultati.');
  const rc = card('ricette', 'Salva una sequenza di passaggi e rilanciala con un clic.');
  const at = card('attivita', 'Il registro di ogni operazione, esportabile.');
  (async () => {
    try {
      if (pj && typeof Projects !== 'undefined') {
        const a = await Projects.list();
        if (a.length) {
          pj.stat.textContent = a.length;
          pj.sub.textContent = `Ultimo: «${a[0].name}» · ${ago(a[0].updated)}`;
        }
      }
      if (rc && typeof Ricette !== 'undefined') {
        const a = Ricette.list();
        if (a.length) {
          rc.stat.textContent = a.length;
          rc.sub.textContent =
            a
              .slice(0, 2)
              .map(r => r.name)
              .join(' · ') + (a.length > 2 ? ` e altre ${a.length - 2}` : '');
        } else rc.sub.textContent = 'Parti da un modello: «Pronto per PEC», «Archivio ricercabile»…';
      }
      if (at && typeof Activity !== 'undefined') {
        const a = await Activity.list();
        if (a.length) {
          const today = new Date().toDateString(),
            n = a.filter(e => new Date(e.at).toDateString() === today).length;
          at.stat.textContent = a.length;
          at.sub.textContent = `Ultima: ${a[0].toolName} · ${ago(a[0].at)}${n ? ` · ${n} oggi` : ''}`;
        }
      }
    } catch (e) {
      console.warn(e);
    }
  })();
  return h(
    'section',
    { class: 'work-row', 'aria-label': 'Il tuo lavoro' },
    h('div', { class: 'wr-h' }, h('h2', {}, 'Il tuo lavoro'), h('span', { class: 'muted small' }, 'Salvato solo in questo browser')),
    h(
      'div',
      { class: 'wr-l' },
      [pj, rc, at].filter(Boolean).map(c => c.el),
    ),
  );
}

/* sul telefono: invito (una volta, chiudibile) ad aggiungere file360 alla schermata Home, così si apre come un'app */
export const InstallTip = {
  K: 'officina.installTip',
  standalone: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  el() {
    if (!IS_TOUCH || IS_ARTIFACT || this.standalone() || !/^https:$/.test(location.protocol)) return null;
    if (typeof Installa !== 'undefined' && !Installa.proponibile()) return null;
    try {
      if (localStorage.getItem(this.K)) return null;
    } catch {
      return null;
    }
    const ios = IS_IOS,
      box = h(
        'div',
        { class: 'inst-tip' },
        h('span', { class: 'inst-ic' }, ic('phone', 20)),
        h(
          'div',
          { class: 'inst-t' },
          h('b', {}, 'Usala come un’app'),
          h('span', { class: 'muted small' }, 'Si apre a tutto schermo, apre i tuoi file e funziona anche senza internet.'),
        ),
        typeof Installa !== 'undefined'
          ? h('button', { type: 'button', class: 'btn primary sm', onclick: () => Installa.installa() }, ios ? 'Come si fa' : 'Installa')
          : null,
        h(
          'button',
          {
            class: 'icon-btn',
            title: 'Chiudi',
            'aria-label': 'Chiudi',
            onclick: () => {
              try {
                localStorage.setItem(this.K, '1');
              } catch {}
              box.remove();
            },
          },
          ic('x', 16),
        ),
      );
    return box;
  },
};

export function showPage(id) {
  runCleanups();
  Stato.gen++;
  Stato.strumento = null;
  Stato.soggetto = '';
  Stato.input = [];
  markRail(id);
  Flow.onOpen(null);
  const P = PAGES[id];
  document.title = P.title + ' · file360';
  const main = $('#main');
  const body = h('div', { class: 'page-body' });
  montaConStati(
    main,
    h(
      'div',
      { class: 'tool page', style: { '--hue': P.hue } },
      h(
        'div',
        { class: 'toolhead' },
        iconBtn('back', 'Home', () => nav('')),
        h('div', { class: 't-ic' }, ic(P.icon, 22)),
        h('div', { class: 'th-text' }, h('h1', {}, P.title), h('p', { title: P.desc }, P.desc)),
      ),
      body,
    ),
    siteFoot(),
  );
  main.scrollTop = 0;
  try {
    P.render(body);
  } catch (e) {
    Errors.show(e);
  }
}
