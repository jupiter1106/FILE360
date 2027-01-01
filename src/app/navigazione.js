import { Apri } from './apri.js';
import { Moduli, OPEN_MODALS, Stato, cameraButton, carica, closeAllModals, iconBtn, isImage, isPdf, plural, segnala, toast, toastActions } from './avvio.js';
import { Ads, Counter, Flow } from './documento-attivo.js';
import { Errors, codedError } from './errori.js';
import { $, CAN_PICK_DIR, IS_SITE, PAGES, SITE_BASE, h, ic } from './fondamenta.js';
import { markRail, showHome, showPage } from './home.js';
import { Busy, Jobs } from './lavori.js';
import { LIBRERIE_DEGLI_STRUMENTI, PdfJs, librerie, pronte, warmLibs } from './librerie.js';
import { Brand } from './marchio.js';
import { Novita } from './novita.js';
import { Favs, Recents } from './preferiti-comandi.js';
import { Resume } from './progetti.js';
import { Cloud } from './ricette-cloud-attivita.js';
import { Scoperta } from './scoperta.js';
import { PATH_MODE, seoTool, setMeta, urlFor } from './sito-pagine.js';
import { montaConStati } from './stati.js';
import { FAM_LABEL, FAM_OF, SEO, TOOLS } from './strumenti-elenco.js';
import { UX } from '../ux.js';

// un file va bene per lo strumento? (stessa regola dell'attributo accept)
function fitsAccept(f, accept) {
  if (!accept) return true;
  const n = (f.name || '').toLowerCase(),
    ty = (f.type || '').toLowerCase();
  return accept
    .split(',')
    .map(x => x.trim().toLowerCase())
    .filter(Boolean)
    .some(a => (a.startsWith('.') ? n.endsWith(a) : a.endsWith('/*') ? ty.startsWith(a.slice(0, -1)) : ty === a));
}
// passa a un'altra funzione della stessa famiglia portandosi dietro i file, se vanno bene anche lì
function famGo(to) {
  const t = TOOLS[to];
  if (!t || to === Stato.strumento) return;
  const f = Stato.input || [];
  if (typeof Flow !== 'undefined' && Flow.active && Flow.active()) return nav(to); // il documento aperto viene ripreso da solo
  if (f.length && f.every(x => fitsAccept(x, t.accept))) return handoff(to, t.multiple ? [...f] : [f[0]]);
  nav(to);
}
function famTabs(id) {
  const fam = FAM_OF[id];
  if (!fam) return null;
  return h(
    'nav',
    { class: 'fam-tabs', 'aria-label': `${fam.name}: le funzioni` },
    fam.ids
      .filter(x => TOOLS[x])
      .map(x =>
        h(
          'button',
          {
            type: 'button',
            class: 'fam-tab' + (x === id ? ' on' : ''),
            'aria-current': x === id ? 'page' : null,
            dataset: { id: x },
            title: TOOLS[x].desc,
            onclick: () => famGo(x),
          },
          ic(TOOLS[x].icon, 15),
          FAM_LABEL[x] || TOOLS[x].short,
        ),
      ),
  );
}
export let pendingHandoff = null;
export let cleanups = [];
export function onLeave(fn) {
  cleanups.push(fn);
}
export function runCleanups() {
  // si lascia la home con l'orbita: la classe su body la toglie montaConStati quando la pagina cambia; per le viste che
  // riempiono #main da sé, al fotogramma dopo (mai prima del cambio: si ricalcolerebbe la home che sta per andare via)
  requestAnimationFrame(() => {
    if (!document.querySelector('#main > .home.orb-home:not(.riposo)')) document.body.classList.remove('b-orb');
  });
  Stato.disegno?.cancel();
  const c = cleanups;
  cleanups = [];
  // un lavoro di questo strumento è ancora in corso o in coda: le sue risorse restano finché non finisce
  if (typeof Jobs !== 'undefined' && Jobs.activeFor(Stato.gen)) {
    Jobs.defer(Stato.gen, c);
    return;
  }
  c.forEach(f => {
    try {
      f();
    } catch (e) {
      console.warn(e);
    }
  });
}

export function handoff(id, file) {
  pendingHandoff = file;
  if (routeId() === id) route();
  else nav(id);
}

// il QR dello studio («Invia file») porta il codice dopo «#»: si conserva qui prima che l'indirizzo venga riscritto, e
// non arriva mai al server. I link del vecchio collegamento diretto col telefono (#c=, #abbina=) aprono la chat dello studio
export function routeId() {
  // l'app installata aperta da un file («Apri con file360»): il visore, mentre il file arriva
  if (typeof Apri !== 'undefined' && Apri.inArrivo()) return 'apri';
  if (/^#(c|abbina|studio)=/.test(location.hash) || location.hash === '#rete') {
    Stato.passaIngresso = location.hash;
    return 'passa';
  }
  if (location.hash === '#novita') {
    setTimeout(() => {
      try {
        history.replaceState(null, '', location.pathname + location.search);
      } catch {}
      Novita.cronologia();
    }, 0);
    return '';
  }
  if (location.hash.length > 1) return decodeURIComponent(location.hash.slice(1));
  if (!PATH_MODE) return '';
  const rel = decodeURIComponent(location.pathname)
    .slice(new URL(SITE_BASE).pathname.length)
    .replace(/(index\.html)?$/, '')
    .replace(/\/+$/, '');
  return SEO.idFromSlug(rel);
}
export function nav(id) {
  // «documento» (lo spazio di lavoro in visualizzazione) è una vista dell'app, come le pagine: indirizzo #documento sulla home
  if (!PATH_MODE || PAGES[id] || id === 'documento') {
    if (PATH_MODE && location.pathname !== new URL(SITE_BASE).pathname) {
      history.pushState(null, '', new URL(SITE_BASE).pathname + '#' + id);
      if (Stato.navHandler) Stato.navHandler();
      return;
    }
    location.hash = id || '';
    return;
  }
  const url = urlFor(id);
  if (url === location.pathname && !location.hash) return;
  history.pushState(null, '', url);
  if (Stato.navHandler) Stato.navHandler();
}

// arrivano con ogni strumento (fuori dall'avvio): l'animazione accanto al riquadro del file, quella dell'attesa, i testi della pagina
const CON_LO_STRUMENTO = ['Promo', 'Loader', 'SEO_TESTI', 'showResultNow'];
// e, con un documento aperto o i file passati da un altro strumento, lo spazio di lavoro (menu degli strumenti e barra)
const conLoStrumento = pre => (Flow.inSpazio() || pre?._aperti ? [...CON_LO_STRUMENTO, 'SpazioLavoro'] : CON_LO_STRUMENTO);
// la pagina dello strumento aperta da un link è già disegnata (tools/prerender.js): finché animazione e testi non arrivano la
// schermata viva tiene i suoi (titolo, cornice dell'animazione, sezione «Come funziona»), così nulla si muove
const giaDisegnata = id => {
  const p = PATH_MODE && !route.started && location.pathname === urlFor(id) ? document.querySelector('#main > .tool') : null;
  return p?.querySelector('.dz-wrap > .dropzone') ? p : null;
};
const titoloDi = id => (IS_SITE && SEO.P[id]?.h1) || TOOLS[id].title;
const nonArrivato = (e, riprova) => [
  h('span', {}, e.message || 'Impossibile scaricare lo strumento.'),
  h('button', { type: 'button', class: 'btn primary', onclick: riprova }, 'Riprova'),
];
export function openTool(id, preload, { fresh = false, atteso = false } = {}) {
  const fn = TOOLS[id]?.avvio,
    codice = [fn, ...conLoStrumento(preload)],
    inArrivo = !carica.pronto(...codice),
    disegnata = inArrivo ? giaDisegnata(id) : null;
  // il codice dello strumento non è ancora arrivato (sito, prima visita, rete lenta) e la pagina non si ferma mai ad aspettare
  // la rete. Senza un file da aprire si mostra prima il riquadro per sceglierlo, che non ha bisogno di quel codice: lo
  // aspetta il lavoro (begin). Da un link subito; toccando una scheda dopo 200 ms (atteso): di solito il codice arriva prima, e
  // la cornice, più leggera, risponde al tocco 90 ms prima. Altrimenti la cornice, e lo strumento appena il codice c'è. Le
  // librerie di base (LIBRERIE_DEGLI_STRUMENTI) non ritardano il disegno: si preparano mentre lo strumento è a schermo
  const colRiquadro = () => !preload && !TOOLS[id].resume && !Flow.active() && (disegnata || carica.pronto(...CON_LO_STRUMENTO));
  if (inArrivo && !((disegnata || atteso) && colRiquadro())) {
    const g = ++Stato.gen,
      t = TOOLS[id];
    runCleanups();
    markRail(id);
    setMeta(id);
    const attesa = h(
      'div',
      { class: 'tool', style: { '--hue': t.hue }, 'aria-busy': 'true' },
      h(
        'div',
        { class: 'toolhead' },
        iconBtn('back', 'Home', () => nav('')),
        h('div', { class: 't-ic' }, ic(t.icon, 22)),
        h('div', { class: 'th-text' }, h('h1', {}, t.title), h('p', { title: t.desc }, t.desc)),
      ),
      h(
        'div',
        { class: 'stage' },
        h(
          'div',
          { class: 'tool-attesa', role: 'status', hidden: true },
          h('div', { class: 'spinner-brand', html: Brand.spinnerSvg(40) }),
          h('span', { class: 'muted' }, 'Preparo lo strumento…'),
        ),
      ),
    );
    // con un documento aperto la cornice è già lo spazio di lavoro: menu e barra restano fermi mentre lo strumento arriva
    const SL = Moduli.SpazioLavoro;
    if (SL && SL.dentro(id)) {
      const slot = h('div', { class: 'docbar-slot' });
      attesa.firstChild.after(slot);
      SL.monta(attesa, id, slot);
    }
    montaConStati($('#main'), attesa);
    // l'attesa si vede solo se dura: di solito il modulo è pronto in poche decine di millisecondi e lo spinner sarebbe un lampo
    setTimeout(() => {
      if (Stato.gen !== g) return;
      $('#main .tool-attesa')?.removeAttribute('hidden');
      // (se manca la rete lo dice già l'attesa del codice, qui sotto)
      carica(...CON_LO_STRUMENTO).then(
        () => Stato.gen === g && colRiquadro() && openTool(id, preload, { fresh, atteso: true }),
        () => {},
      );
    }, 200);
    // senza rete il codice non arriva: al posto dell'attesa infinita, il motivo e «Riprova» (la Home resta in alto a sinistra)
    carica(...codice).then(
      () => {
        if (Stato.gen === g) openTool(id, preload, { fresh });
      },
      e => {
        if (Stato.gen !== g) return;
        $('#main .tool')?.removeAttribute('aria-busy');
        const a = $('#main .tool-attesa');
        a?.removeAttribute('hidden');
        a?.replaceChildren(...nonArrivato(e, () => openTool(id, preload, { fresh })));
      },
    );
    return;
  }
  if (!inArrivo) warmLibs(id);
  runCleanups();
  const aperto = ++Stato.gen;
  document.querySelectorAll('#toasts .toast.act').forEach(t => t.remove());
  const t = TOOLS[id];
  Stato.strumento = id;
  Stato.soggetto = '';
  // i file passati dal menu dello spazio di lavoro: il menu resta al suo posto mentre lo strumento li apre
  Stato.input = preload?._aperti ? preload : [];
  markRail(id);
  if (typeof Recents !== 'undefined') Recents.push(id);
  if (typeof Scoperta !== 'undefined') Scoperta.apri(id);
  Flow.onOpen(id);
  if (!preload && !fresh) preload = Flow.preloadFor(id);
  if (!disegnata) setMeta(id);
  const main = $('#main');
  const stage = h('div', { class: 'stage' });
  const changeBtn = h(
    'button',
    {
      class: 'btn sm ghost',
      hidden: true,
      title: 'Lavora su un altro file',
      onclick: async () => {
        if (Flow.active() && !(await Flow.closeDoc())) return;
        openTool(id, null, { fresh: true });
      },
    },
    ic('upload', 16),
    h('span', { class: 'th-l' }, 'Altro file'),
  );
  const barSlot = h('div', { class: 'docbar-slot' });
  // con un documento aperto lo strumento sta nello spazio di lavoro (src/app/spazio-lavoro.js): menu degli strumenti a lato
  // e barra del documento con le azioni fisse; altrimenti la barra di sempre
  const fillBar = () => {
    const SL = Moduli.SpazioLavoro;
    if (SL && SL.dentro(id)) SL.monta(view, id, barSlot);
    else {
      // documento chiuso (o file che non si è potuto aprire): la pagina torna quella di sempre
      if (view.hasAttribute('data-spazio')) {
        view.removeAttribute('data-spazio');
        view.querySelector(':scope > .sl-menu, :scope > .sl-velo')?.remove();
      }
      barSlot.replaceChildren(...[Flow.bar(id)].filter(Boolean));
    }
  };
  const view = h(
    'div',
    { class: 'tool', style: { '--hue': t.hue } },
    h(
      'div',
      { class: 'toolhead' },
      iconBtn('back', 'Home', () => nav('')),
      // arrivati qui dal visore (un file aperto da Esplora file o con «Apri»): si torna con un clic al file, come lo si era lasciato
      id !== 'apri' && typeof Apri !== 'undefined' && Apri.ha()
        ? h(
            'button',
            { class: 'btn sm th-visore', title: 'Torna al file che stavi guardando', onclick: () => Apri.torna() },
            ic('eye', 16),
            h('span', { class: 'th-l' }, 'Torna alla visualizzazione'),
          )
        : null,
      h('div', { class: 't-ic' }, ic(t.icon, 22)),
      h('div', { class: 'th-text' }, h('h1', {}, disegnata?.querySelector('h1')?.textContent || titoloDi(id)), h('p', { title: t.desc }, t.desc)),
      famTabs(id),
      typeof Favs !== 'undefined'
        ? (() => {
            const b = h(
              'button',
              {
                class: 'icon-btn th-fav' + (Favs.has(id) ? ' on' : ''),
                'aria-pressed': String(Favs.has(id)),
                title: Favs.has(id) ? 'Togli dai preferiti' : 'Aggiungi ai preferiti (in cima alla barra e nella ricerca)',
                onclick: () => {
                  const on = Favs.toggle(id);
                  b.classList.toggle('on', on);
                  b.setAttribute('aria-pressed', String(on));
                  b.title = on ? 'Togli dai preferiti' : 'Aggiungi ai preferiti (in cima alla barra e nella ricerca)';
                  b.replaceChildren(ic(on ? 'star' : 'star-o', 18));
                  toast(on ? `«${t.short}» tra i preferiti` : `«${t.short}» tolto dai preferiti`);
                },
              },
              ic(Favs.has(id) ? 'star' : 'star-o', 18),
            );
            return b;
          })()
        : null,
      // un problema mentre si usa lo strumento: si segnala da qui, con lo strumento e (se lo vuoi) il file in uso
      h(
        'button',
        {
          class: 'btn sm ghost th-sg',
          title: 'Segnala un problema con questo strumento',
          'aria-label': 'Segnala un problema con questo strumento',
          onclick: () => segnala({ tipo: 'problema', extra: { segnalato: 'durante l’uso' } }),
        },
        ic('comment', 16),
        h('span', { class: 'th-l' }, 'Segnala'),
      ),
      changeBtn,
    ),
    typeof Scoperta !== 'undefined' ? Scoperta.riga(id) : null,
    barSlot,
    stage,
  );
  fillBar();
  montaConStati(main, view);
  main.scrollTop = 0;
  // gli avvisi (in alto a destra sul computer) si mettono sotto intestazione e barra del documento. La misura va sulla
  // loro casella, non sulla radice: una variabile sulla radice fa ricalcolare lo stile di tutta la pagina (75 ms
  // all'apertura di ogni strumento su un telefono medio)
  if (typeof ResizeObserver !== 'undefined') {
    const th = view.firstChild,
      setH = () => document.getElementById('toasts')?.style.setProperty('--toolhead-h', th.offsetHeight + barSlot.offsetHeight + 'px');
    const ro = new ResizeObserver(setH);
    ro.observe(th);
    ro.observe(barSlot);
    onLeave(() => ro.disconnect());
  }
  let seoBox = (disegnata && disegnata.querySelector('.seo-tool')) || seoTool(id);
  const withDz = () => [dropzone(t, begin, disegnata), seoBox].filter(Boolean);
  let iniziato = false;
  if (disegnata)
    carica('Promo', 'SEO_TESTI').then(
      ({ Promo }) => {
        if (Stato.gen !== aperto) return;
        setMeta(id);
        const seo = seoTool(id),
          pv = stage.querySelector('.dz-wrap .pv'),
          viva = pv && Promo.card(id, t);
        if (seo && seoBox?.isConnected) seoBox.replaceWith(seo);
        seoBox = seo;
        if (!viva) return;
        viva.style.animation = 'none'; // la cornice c'è già: non rientra
        pv.replaceWith(viva);
      },
      () => {},
    );
  if (inArrivo) {
    // (data-arriva: i moduli del sottofondo lasciano la rete al codice dello strumento, carica.inSottofondo)
    view.dataset.arriva = '';
    carica(...codice)
      .then(
        () => Stato.gen === aperto && warmLibs(id),
        // senza rete il codice non arriva: lo si dice subito, senza far scegliere un file che non si potrebbe lavorare
        e => {
          if (Stato.gen === aperto && !iniziato)
            stage.replaceChildren(h('div', { class: 'tool-attesa', role: 'status' }, ...nonArrivato(e, () => openTool(id, preload, { fresh }))));
        },
      )
      .finally(() => delete view.dataset.arriva);
  }
  const begin = async files => {
    const gen = Stato.gen;
    iniziato = true;
    Stato.soggetto = files.length === 1 ? files[0]?.name || '' : files.length > 1 ? `${files.length} file` : '';
    Stato.input = [...files];
    if (!files._fromSession && typeof Counter !== 'undefined') Counter.files(files);
    if (files.length && typeof Scoperta !== 'undefined') Scoperta.file(id);
    if (seoBox) seoBox.remove();
    // il file scelto passa davanti a ciò che si prepara in sottofondo, e il motore PDF si chiede subito
    let pronto;
    carica.precedenza(new Promise(r => (pronto = r)));
    if (files.some(f => isPdf(f))) PdfJs.prepara().catch(() => {});
    try {
      // ogni strumento lavora con le librerie di base pronte (scrivere PDF, ZIP e Office, decomprimere): il suo codice può
      // usarle anche in funzioni sincrone. Di solito sono già pronte (warmLibs le prepara appena lo strumento è a schermo)
      if (!pronte(...LIBRERIE_DEGLI_STRUMENTI) || !carica.pronto(...codice)) {
        // l'attesa si vede (senza prendere il posto di un lavoro in secondo piano) solo se dura
        let vista = false;
        const vedi = setTimeout(() => {
          if (gen === Stato.gen && !Busy.job && !Busy.el) {
            Busy.show('Preparo lo strumento…');
            vista = true;
          }
        }, 150);
        try {
          await Promise.all([carica(...codice), librerie(...LIBRERIE_DEGLI_STRUMENTI)]);
        } finally {
          clearTimeout(vedi);
          if (vista && !Busy.job) Busy.hide();
        }
        if (gen !== Stato.gen) return;
      }
      const had = Flow.active();
      await Flow.loaded(id, files);
      // file caricati qui (un PDF diventa il documento aperto; altri tipi o più file restano dello strumento): il menu degli
      // strumenti adatti e la barra si mettono prima che lo strumento disegni, così nulla si sposta sotto le mani
      if (!Moduli.SpazioLavoro && (Flow.inSpazio() || Stato.input.length)) {
        await carica('SpazioLavoro').catch(() => {});
        if (gen !== Stato.gen) return;
      }
      if ((!had || !files._fromSession) && !files._aperti) fillBar();
      // file del tipo sbagliato per questo strumento (un PDF in «Immagini in PDF», in «XBRL»…): lo si dice subito, con lo
      // strumento adatto, invece di un errore generico a metà lavoro. Anche negli strumenti che leggono file non PDF: un ZIP
      // in «Rileva AI» o un DOCX in «Contratto» si fermano qui; passa solo un file senza estensione (decide lo strumento)
      if (
        files.length &&
        t.accept &&
        !files.some(
          f =>
            matchAccept(t.accept, f) ||
            (/pdf/.test(t.accept) && isPdf(f)) ||
            (/image/.test(t.accept) && isImage(f)) ||
            (t.anyFile && !/\.[a-z0-9]{1,6}$/i.test(f.name || '')),
        )
      ) {
        const f = files[0],
          kind = typeof Flow !== 'undefined' ? Flow.kindOf(f) : 'other',
          ext = (f.name.match(/\.([^.]+)$/)?.[1] || '').toUpperCase();
        const sugg =
          ({ pdf: { immagini: ['immaginipdf', 'unisci'], xbrl: ['analisi'], vettoriale: ['immaginipdf'] }, img: { xbrl: ['immagini'], fatture: ['immagini'] } }[
            kind
          ] || {})[id] || [];
        const what = kind === 'pdf' ? 'un PDF' : kind === 'img' ? 'un’immagine' : ext ? `un file ${ext}` : 'un file di un altro tipo';
        const e = codedError(
          `«${f.name}» è ${what}: «${t.title}» lavora con ${acceptLabel(t.accept)}.${
            sugg.length
              ? ' Per questo file prova ' +
                sugg
                  .filter(k => TOOLS[k])
                  .map(k => '«' + TOOLS[k].title + '»')
                  .join(' o ') +
                '.'
              : ''
          }`,
          'FORMAT',
        );
        e.file = f;
        if (sugg.length && typeof toastActions === 'function')
          setTimeout(
            () =>
              toastActions(
                `Apri «${f.name}» con:`,
                sugg.filter(k => TOOLS[k]).map(k => [TOOLS[k].short || TOOLS[k].title, () => handoff(k, f)]),
                12000,
              ),
            50,
          );
        throw e;
      }
      await carica.subito(fn)[fn](stage, files, t, t.opz);
      if (gen === Stato.gen && stage.querySelector('.ws') && !t.resume) changeBtn.hidden = false; // chi riprende il lavoro (Fatture) ha già «Aggiungi» e «Svuota»
    } catch (e) {
      Busy.hide();
      if (gen !== Stato.gen) return;
      const info = Errors.show(e, {
        tool: id,
        file: e?.file || (files.length === 1 ? files[0] : null),
        retry: files.length ? () => openTool(id, files) : null,
        inline: true,
      });
      // un file che non si è potuto aprire (rotto, non un PDF, sparito) non resta come «documento aperto»
      if (!files._fromSession && info && ['invalid', 'format', 'missing'].includes(info.kind) && Flow.active() && Flow.state()?.n === 1) {
        Flow.close();
        fillBar();
      }
      // file di un altro tipo che non si sono potuti aprire: niente menu per loro, si torna al riquadro del file
      if (!files._fromSession && info && info.kind !== 'abort' && !Flow.active() && Stato.input.length) {
        Stato.input = [];
        fillBar();
      }
      stage.replaceChildren(...withDz());
      const dzEl = stage.querySelector('.dropzone');
      // gli avvisi d'errore usciti durante l'apertura (file per file) dicono la stessa cosa del riquadro: via
      if (dzEl && info && info.kind !== 'abort') document.querySelectorAll('#toasts .toast.error').forEach(x => x.remove());
      if (dzEl && info && info.kind !== 'abort') {
        // riquadro d'errore: cosa è successo (titolo), perché (testo, con il nome del file se non c'è già), cosa fare (pulsanti)
        const fname = files.length === 1 || e?.file ? (e?.file || files[0])?.name : '';
        const text = fname && !info.text.includes(fname) ? `«${fname}»: ${info.text}` : info.text;
        const acts = info.actions.slice(0, 2);
        // un solo pulsante principale: con un'azione proposta dall'errore, «Scegli i file» diventa secondario
        if (acts.length) dzEl.querySelectorAll('.dz-pick.primary').forEach(b => b.classList.remove('primary'));
        dzEl.prepend(
          h(
            'div',
            { class: 'dz-err', role: 'alert', onclick: ev => ev.stopPropagation() },
            ic('alert', 18, 2.2),
            h(
              'div',
              { class: 'dz-err-b' },
              h('b', {}, files.length > 1 && !e?.file ? 'I file non si sono potuti aprire' : info.title),
              h('span', {}, text + (acts.length ? '' : ' Scegli un altro file.')),
              acts.length
                ? h(
                    'div',
                    { class: 'dz-err-a' },
                    acts.map(([l, fn], i) =>
                      h(
                        'button',
                        {
                          class: 'btn sm' + (i ? '' : ' primary'),
                          onclick: ev => {
                            ev.stopPropagation();
                            fn();
                          },
                        },
                        l,
                      ),
                    ),
                  )
                : null,
            ),
          ),
        );
      }
    } finally {
      pronto();
    }
  };
  if (preload) {
    const list = Array.isArray(preload) ? acceptFiles(t, preload) : [preload];
    if (preload._fromSession) list._fromSession = true;
    if (preload._aperti) list._aperti = true;
    if (list.length) begin(list);
    else stage.append(...withDz());
  } else if (!fresh && t.resume && t.resume())
    begin([]); // il lavoro lasciato a metà (es. il registro delle fatture)
  else {
    stage.append(...withDz());
    // pagina ricaricata dentro uno strumento: se c'è un lavoro lasciato a metà lo si propone qui, sopra il riquadro del file
    if (!fresh && typeof Resume !== 'undefined' && t.pdfIn !== false) {
      try {
        const rc = Resume.card(() => openTool(id));
        if (rc) stage.prepend(h('div', { class: 'tool-resume' }, rc));
      } catch (e) {
        console.warn(e);
      }
    }
  }
}

// il file corrisponde ai formati dichiarati dallo strumento (estensioni o tipi, come nell'attributo accept)
function matchAccept(accept, f) {
  const name = (f.name || '').toLowerCase(),
    type = (f.type || '').toLowerCase();
  return String(accept)
    .split(',')
    .map(x => x.trim().toLowerCase())
    .filter(Boolean)
    .some(tk => (tk.startsWith('.') ? name.endsWith(tk) : tk.endsWith('/*') ? type.startsWith(tk.slice(0, -1)) : type === tk));
}
function acceptLabel(accept) {
  const ex = [
    ...new Set(
      String(accept)
        .split(',')
        .map(x => x.trim())
        .filter(x => x.startsWith('.'))
        .map(x => x.slice(1).toUpperCase()),
    ),
  ];
  const img = /image\//.test(accept);
  return img
    ? 'immagini' +
        (ex.length
          ? ' (' +
            ex
              .filter(x => !/^(JPEG|JFIF|TIF|HEIF)$/.test(x))
              .slice(0, 8)
              .join(', ') +
            ')'
          : '')
    : ex.length
      ? 'file ' + ex.join(', ')
      : 'altri tipi di file';
}
export function acceptFiles(t, list) {
  const okImg = /image/.test(t.accept);
  const files = [...list].filter(f => t.anyFile || isPdf(f) || (okImg && isImage(f)));
  const skipped = list.length - files.length;
  if (skipped) {
    // file giusto, strumento sbagliato: si propone quello adatto (un .p7m in OCR → Firme, una fattura XML → Fatture…)
    const other = [...list].filter(f => !files.includes(f));
    const kinds = other.map(f => (typeof Flow !== 'undefined' ? Flow.kindOf(f) : 'other'));
    const dest = { fattura: 'fatture', xbrl: 'xbrl', p7m: 'firme', img: 'immagini', pdf: null, zip: 'fatture', office: 'officepdf' }[kinds[0]];
    const same = kinds.every(k => k === kinds[0]);
    if (dest && same && TOOLS[dest] && dest !== Stato.strumento && typeof toastActions === 'function')
      toastActions(
        `${plural(skipped, 'file non adatto', 'file non adatti')} a ${t.short}: ${kinds[0] === 'img' ? 'sono immagini' : 'si apr' + (skipped > 1 ? 'ono' : 'e') + ' con ' + TOOLS[dest].short}.`,
        [[`Apri in ${TOOLS[dest].short}`, () => handoff(dest, other)]],
        9000,
      );
    else toast(`${plural(skipped, 'file ignorato', 'file ignorati')}: formato non supportato`, 'error');
  }
  return t.multiple ? files : files.slice(0, 1);
}
/* mentre si sceglie il file (finestra di sistema) o lo si trascina: si preparano il motore PDF e le librerie dello strumento */
function prewarm(t) {
  const id = Object.keys(TOOLS).find(k => TOOLS[k] === t) || '';
  setTimeout(() => {
    try {
      if (!t || t.pdfIn !== false) carica.precedenza(PdfJs.prepara());
      warmLibs(id, true);
    } catch (e) {
      console.warn(e);
    }
  }, 30);
}
addEventListener(
  'dragenter',
  e => {
    if ([...(e.dataTransfer?.types || [])].includes('Files')) {
      const t = TOOLS[Stato.strumento];
      prewarm(t || null);
    }
  },
  { once: false, passive: true },
);
/* —— file da una cartella trascinata (anche sottocartelle) —— */
export async function filesFromDrop(dt) {
  const direct = dt.files ? [...dt.files] : [];
  const entries = [];
  if (dt.items && dt.items.length && dt.items[0].webkitGetAsEntry)
    for (const it of [...dt.items]) {
      if (it.kind && it.kind !== 'file') continue;
      const en = it.webkitGetAsEntry();
      if (en) entries.push(en);
    }
  if (!entries.some(e => e.isDirectory)) return direct;
  const out = [];
  const walk = async en => {
    // il percorso dentro la cartella resta sul file (_rel): serve a chi ricrea le cartelle, come Dividi ZIP
    if (en.isFile)
      await new Promise(res =>
        en.file(f => {
          try {
            f._rel = String(en.fullPath || '').replace(/^\/+/, '');
          } catch {}
          out.push(f);
          res();
        }, res),
      );
    else if (en.isDirectory) {
      const r = en.createReader();
      let batch;
      do {
        batch = await new Promise(res => r.readEntries(res, () => res([])));
        for (const e of batch) await walk(e);
      } while (batch.length);
    }
  };
  for (const en of entries) {
    try {
      await walk(en);
    } catch (e) {
      /* voce saltata */
    }
  }
  return out.length ? out : direct;
}

function dropzone(t, onFiles, disegnata) {
  const input = h('input', {
    type: 'file',
    class: 'dz-input',
    accept: /\.pdf/.test(t.accept) ? t.accept + ',.p7m,.tsd,.m7m' : t.accept || undefined,
    multiple: t.multiple,
    hidden: true,
    onchange: () => {
      const f = acceptFiles(t, input.files);
      input.value = '';
      if (f.length) onFiles(f);
    },
  });
  const dirInput = t.folder
    ? h('input', {
        type: 'file',
        multiple: true,
        hidden: true,
        webkitdirectory: '',
        directory: '',
        onchange: () => {
          const f = acceptFiles(t, dirInput.files);
          dirInput.value = '';
          if (f.length) onFiles(f);
        },
      })
    : null;
  const dz = h(
    'div',
    {
      class: 'dropzone',
      onclick: () => {
        prewarm(t);
        input.click();
      },
      onkeydown: e => {
        if (e.target !== dz) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          input.click();
        }
      },
      ondragover: e => {
        e.preventDefault();
        dz.classList.add('over');
      },
      ondragleave: () => dz.classList.remove('over'),
      ondrop: async e => {
        e.preventDefault();
        dz.classList.remove('over');
        const f = acceptFiles(t, t.folder ? await filesFromDrop(e.dataTransfer) : e.dataTransfer.files);
        if (f.length) onFiles(f);
      },
    },
    h('div', { class: 'dz-ic' }, ic('upload', 34)),
    t.dzTitle
      ? h('h2', { class: 'dz-t' }, t.dzTitle)
      : h(
          'h2',
          { class: 'dz-t' },
          h(
            'span',
            { class: 'dz-mouse' },
            t.pdfIn === false ? 'Trascina qui le tue foto' : t.multiple ? 'Trascina qui i tuoi file' : 'Trascina qui il tuo file',
          ),
          h(
            'span',
            { class: 'dz-touch' },
            t.pdfIn === false ? 'Scegli o scatta le foto' : t.multiple ? 'Scegli i file dal telefono' : 'Scegli il file dal telefono',
          ),
        ),
    h(
      'p',
      {},
      t.dzText
        ? t.dzText
        : t.anyFile
          ? 'File firmato (.p7m, .tsd, .m7m) o PDF con firma digitale'
          : t.pdfIn === false
            ? 'JPG, PNG, HEIC, TIFF, WebP, GIF, BMP'
            : /image/.test(t.accept)
              ? 'PDF o immagini (JPG, PNG, HEIC…)'
              : 'Documento PDF',
    ),
    t.folder && CAN_PICK_DIR
      ? t.folderFirst
        ? // chi lavora con le cartelle (ZIP): la cartella è la strada principale, i file subito accanto
          h(
            'div',
            { class: 'row dz-btns' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn primary dz-dir',
                onclick: e => {
                  e.stopPropagation();
                  dirInput.click();
                },
              },
              ic('folder', 18),
              'Scegli una cartella',
            ),
            h('button', { type: 'button', class: 'btn dz-pick' }, ic('file', 18), 'Scegli i file'),
          )
        : h(
            'div',
            { class: 'row dz-btns' },
            h('button', { type: 'button', class: 'btn primary dz-pick' }, ic('file', 18), 'Scegli i file'),
            h(
              'button',
              {
                class: 'btn',
                onclick: e => {
                  e.stopPropagation();
                  dirInput.click();
                },
              },
              ic('layers', 18),
              'Cartella',
            ),
          )
      : // senza file è la strada principale (es. il contratto da compilare): quel pulsante viene prima ed è il principale
        t.noFileFirst
        ? h(
            'div',
            { class: 'row dz-btns' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn primary dz-nofile',
                onclick: e => {
                  e.stopPropagation();
                  onFiles([]);
                },
              },
              ic(t.noFileIcon || 'type', 18),
              t.noFile,
            ),
            h('button', { type: 'button', class: 'btn dz-pick' }, ic('file', 18), t.pickLabel || 'Scegli il file'),
          )
        : h('button', { type: 'button', class: 'btn primary dz-pick' }, ic('file', 18), t.multiple ? 'Scegli i file' : 'Scegli il file'),
    // al telefono: foto del documento direttamente dalla fotocamera (poi raddrizzata e pulita dallo strumento)
    !t.noCamera && (t.pdfIn === false || /image/.test(t.accept || ''))
      ? cameraButton(
          f => {
            const ok = acceptFiles(t, f);
            if (ok.length) onFiles(ok);
          },
          { label: t.pdfIn === false ? 'Scatta una foto' : 'Fotografa il documento' },
        )
      : null,
    typeof Cloud !== 'undefined'
      ? h(
          'button',
          {
            class: 'btn sm ghost dz-cloud cloud-btn',
            title: 'Apri dal cloud',
            onclick: async e => {
              e.stopPropagation();
              const f = await Cloud.pick({ multiple: !!t.multiple });
              if (f?.length) {
                const ok = acceptFiles(t, f);
                if (ok.length) onFiles(ok);
              }
            },
          },
          ic('cloud', 15),
          'Apri dal cloud',
        )
      : null,
    t.noFile && !t.noFileFirst
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn dz-nofile',
            onclick: e => {
              e.stopPropagation();
              onFiles([]);
            },
          },
          ic(t.noFileIcon || 'type', 18),
          t.noFile,
        )
      : null,
    h(
      'div',
      { class: 'dz-note' },
      ic('shield', 15),
      IS_SITE
        ? t.multiple
          ? 'I file vengono elaborati nel browser, senza caricarli su un server'
          : 'Il file viene elaborato nel browser, senza caricarlo su un server'
        : 'Il file viene elaborato solo sul tuo dispositivo, senza caricamenti online',
    ),
    input,
    dirInput,
  );
  const wrap = h('div', { class: 'dz-wrap' }, dz);
  // accanto: la breve animazione che mostra come funziona (in loop, parte da sola)
  try {
    const id = Object.keys(TOOLS).find(k => TOOLS[k] === t);
    const pv = Moduli.Promo?.card(id, t) || disegnata?.querySelector('.dz-wrap .pv');
    // accanto: l'animazione e, sugli schermi larghi, lo spazio sponsor
    const ad = pv && typeof Ads !== 'undefined' ? Ads.slot('tool-side', id) : null;
    if (pv) {
      wrap.classList.add('with-pv');
      wrap.append(ad ? h('div', { class: 'dz-col' }, pv, ad) : pv);
    }
  } catch (e) {
    console.warn(e);
  }
  return wrap;
}

export function route() {
  closeAllModals();
  Jobs.onNavigate();
  const id = routeId();
  const pre = pendingHandoff;
  pendingHandoff = null;
  const visore = id === 'apri' && typeof Apri !== 'undefined' && Apri.ha();
  const show = () => {
    if (id === 'documento') {
      // lo spazio di lavoro in visualizzazione: solo con un documento aperto, altrimenti la home
      if (!Flow.active()) {
        try {
          history.replaceState(null, '', PATH_MODE ? new URL(SITE_BASE).pathname : location.pathname + location.search);
        } catch {}
        showHome();
      } else if (Moduli.SpazioLavoro) Moduli.SpazioLavoro.vedi();
      else
        carica('SpazioLavoro').then(
          m => routeId() === 'documento' && m.SpazioLavoro.vedi(),
          e => Errors.show(e),
        );
    } else if (TOOLS[id]) openTool(id, pre);
    else if (PAGES[id]) showPage(id);
    else if (visore) Apri.pagina();
    else showHome();
  };
  // il primo disegno è immediato; poi il cambio di schermata è un passaggio (se il browser lo sa fare e il movimento non è ridotto)
  const kb =
    route.started &&
    (!document.activeElement ||
      document.activeElement === document.body ||
      !document.activeElement.isConnected ||
      document.activeElement.closest('.cmd-overlay, .rail, .top-work, .intents, .wb-fun, .sl-menu'));
  const diPrima = document.querySelector('#main h1');
  if (typeof UX !== 'undefined' && route.started) UX.transition(show, id);
  else show();
  if (kb && !OPEN_MODALS.size) {
    let giri = 0;
    const alTitolo = () => {
      const t = document.querySelector('#main h1');
      // il passaggio animato può cambiare la schermata qualche fotogramma dopo: il titolo di prima sta per sparire col fuoco
      if ((!t || t === diPrima) && giri++ < 60) return requestAnimationFrame(alTitolo);
      const ae = document.activeElement;
      if (t && (!ae || ae === document.body || !ae.isConnected || ae.closest('.cmd-overlay'))) {
        t.tabIndex = -1;
        // aprendo uno strumento per la prima volta la schermata si ridisegna quando arriva il suo codice: il fuoco segue il
        // titolo nuovo, sennò finirebbe su niente
        t.addEventListener('blur', () => requestAnimationFrame(() => t.isConnected || alTitolo()), { once: true });
        try {
          t.focus({ preventScroll: true });
        } catch {}
      }
    };
    requestAnimationFrame(alTitolo);
  }
  route.started = true;
  // nel sito l'indirizzo è sempre quello della pagina dello strumento (anche arrivando da un vecchio link con #)
  if (PATH_MODE && !PAGES[id] && !visore && id !== 'documento') {
    const want = urlFor(TOOLS[id] ? id : '');
    if (location.pathname !== want || location.hash) history.replaceState(null, '', want + location.search);
  }
  // messaggi dello studio da leggere: il pulsante in basso segue la pagina (sparisce nella chat)
  if (Moduli.Rete?.pillola) setTimeout(() => Moduli.Rete.pillola(), 400);
  // «Lo sapevi?»: si chiude entrando in uno strumento; nelle altre sezioni (home, Progetti, Attività…) può arrivare
  if (typeof Scoperta !== 'undefined') Scoperta.pagina(id);
}

/* =====================================================================
   Preferiti e Command Palette — accesso rapido agli strumenti
   ===================================================================== */
