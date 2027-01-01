import { Apri } from './apri.js';
import { openPdf } from './attrezzi-pdf.js';
import { Stato, carica, download, fmtSize, modal, osservaDoc, plural, siApre, stripExt, toast, toastActions } from './avvio.js';
import { Flow, KIND_LABEL, QUICK, contaParole, docAttivo, listeners } from './documento-attivo.js';
import { $, h, ic } from './fondamenta.js';
import { markRail } from './home.js';
import { Busy, Jobs } from './lavori.js';
import { handoff, nav, onLeave, runCleanups } from './navigazione.js';
import { Cmd, Favs } from './preferiti-comandi.js';
import { Ricette } from './ricette-cloud-attivita.js';
import { canShareFiles } from './risultato.js';
import { opzioni } from './spazio-lavoro/opzioni.js';
import { apriPannello, pannello, pannelloPerOra } from './spazio-lavoro/pannello.js';
import { annuncia, passaggi, pila } from './spazio-lavoro/pila.js';
import { avvisaVersione, lavoroPronto, prontoPer, ridisegna, segnaLavori, tornaA, usa, usaLavoro } from './spazio-lavoro/sottofondo.js';
import { ultimoLavoro } from './spazio-lavoro/ultimo.js';
import { mettiInMain } from './stati.js';
import { GROUPS, SHORT_DESC, TOOLS } from './strumenti-elenco.js';
import { TABLET, Viewer, conFrecce } from './visore.js';
/* =====================================================================
   Spazio di lavoro: il documento aperto resta a schermo e gli strumenti stanno a lato.
   Carichi un PDF nella home e si apre in visualizzazione; lo carichi nella pagina di uno strumento e resti lì, con il menu.
   Gli altri file (immagini, fatture, ZIP, Office…, o più file insieme) caricati in uno strumento hanno lo stesso menu, con
   gli strumenti adatti a loro: si passano così come sono allo strumento scelto (senza versioni, che sono dei PDF). A sinistra (sul telefono nel menu «Strumenti») ci sono tutti gli
   strumenti che lavorano su quel file, raggruppati; in alto la barra del documento con le azioni che restano sempre lì
   (Applica, Scarica, Stampa, Condividi, Rinomina, Annulla, Versioni). Scegli uno strumento e cambia solo la parte centrale: menu e
   barra restano dove sono. Passando a un altro strumento le modifiche in corso si applicano da sole e diventano una nuova
   versione, quindi ogni strumento lavora su ciò che ha fatto il precedente. Dopo «Applica» niente finestra che ferma il
   lavoro: un avviso con Anteprima, Scarica e Annulla, e si continua dal menu.
   Il nucleo (navigazione.js) chiede a questo modulo solo dentro(id), menu(id), barra(id), monta(…) e vedi().
   ===================================================================== */
// dal documento attivo (la facciata Flow): versioni, applicazione delle modifiche, passaggio a un altro strumento
const cur = () => Flow.current();
const many = () => !!docAttivo.S && docAttivo.S.versions.length > 1;
const { applyPending, closeDoc, dirty, go, reloader, pageMenu } = Flow;
const compatibili = files => Flow.compatibili(files);
const resume = i => Flow.resumeVersion(i);
const showHistory = () => Flow.showHistory();
export const VEDI = 'documento';
// Organizza, Ruota, Unisci e Dividi sono una sola vista, «Pagine» (pagine.js): nel menu una voce sola, che si trova anche
// cercando gli altri nomi. Gli indirizzi restano: aprono la stessa vista con la loro parte del pannello in cima
const PAGINE = 'ordina',
  FUSI = new Set(['ruota', 'unisci', 'dividi']);
export const voceDi = id => (FUSI.has(id) ? PAGINE : id);
const CHIAVE_STRETTO = 'file360-sl-stretto';

// i file caricati nello strumento che non sono il documento aperto (altri tipi, o più file insieme): stanno in Stato.input
const aperti = () => (Stato.strumento && !docAttivo.fromSession && Stato.input?.length ? Stato.input : null);

// gli strumenti del menu: quelli che accettano il file su cui si lavora, calcolati una volta per file
let cacheIds = null,
  cacheNome = '';
function idsMenu() {
  const F = aperti(),
    v = F ? null : cur();
  if (!F && !v) return [];
  const chiave = F ? F.map(f => `${f.name}:${f.size}`).join('|') + '>' + Stato.strumento : v.name;
  if (!cacheIds || cacheNome !== chiave) {
    cacheNome = chiave;
    cacheIds = compatibili(F || [{ name: v.name, type: 'application/pdf' }]);
  }
  return cacheIds;
}

// lo strumento (o la visualizzazione) si apre nello spazio di lavoro? Sempre, quando c'è un file su cui lavorare
function dentro(id) {
  // file di un altro tipo: solo se lo strumento in uso li accetta (un file sbagliato resta nella pagina di sempre, con l'avviso)
  if (aperti()) return idsMenu().includes(Stato.strumento) && idsMenu().includes(id);
  if (!docAttivo.S) return false;
  return id === VEDI || idsMenu().includes(id);
}

export const nomeVersione = v => Flow.nomeFile(v);
export const corrente = () => (Stato.strumento && TOOLS[Stato.strumento] ? Stato.strumento : VEDI);
const titoloDi = id => (id === VEDI ? 'Visualizza' : voceDi(id) === PAGINE ? 'Pagine' : TOOLS[id]?.short || '');
const norm = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/* ---------- il menu laterale degli strumenti ----------
   Un solo elemento per documento: passa da una vista all'altra così com'è (posizione dello scorrimento e ricerca comprese). */
let menuEl = null,
  menuChiave = '';

const chiudiMenu = () => apriMenu(false);
function apriMenu(on) {
  if (!menuEl) return;
  const view = menuEl.closest('.tool');
  menuEl.toggleAttribute('data-aperto', on);
  document.querySelectorAll('.sl-apri-menu').forEach(b => b.setAttribute('aria-expanded', String(on)));
  view?.querySelector('.sl-velo')?.remove();
  if (on && view) {
    view.append(h('div', { class: 'sl-velo', 'aria-hidden': 'true', onclick: chiudiMenu }));
    siApre(chiudiMenu, () => menuEl.hasAttribute('data-aperto') && menuEl.isConnected);
    requestAnimationFrame(() => (menuEl.querySelector('.sl-voce[aria-current]') || menuEl.querySelector('.sl-voce'))?.focus({ preventScroll: false }));
  }
}

async function scegli(id) {
  // un lavoro in sottofondo di questo strumento è pronto: il clic lo porta nel documento
  const J = prontoPer(id);
  if (J) return Jobs.open(J);
  apriMenu(false);
  if (id === corrente() || (id === PAGINE && FUSI.has(corrente()))) return;
  const F = aperti();
  if (F) {
    // gli stessi file allo strumento scelto (quelli che non accetta li scarta lui)
    handoff(id, Object.assign([...F], { _aperti: true }));
    return;
  }
  if (id === VEDI) {
    // le modifiche in corso si applicano prima (come cambiando strumento), poi si guarda il documento
    if (Stato.strumento && dirty() && !(await applyPending(null))) return;
    docAttivo.skipGuard = true;
    nav(VEDI);
    return;
  }
  go(id);
}

function voce(id) {
  const t =
    id === VEDI
      ? { icon: 'eye', short: 'Visualizza', title: 'Visualizza il documento', hue: 'var(--accent)' }
      : id === PAGINE
        ? { ...TOOLS[id], short: 'Pagine', title: 'Pagine: organizza, ruota, unisci, dividi ed estrai' }
        : TOOLS[id];
  return h(
    'button',
    {
      type: 'button',
      class: 'sl-voce',
      dataset: { id },
      style: { '--hue': t.hue },
      title: id === VEDI ? 'Sfoglia il documento così com’è ora' : t.title + ' · ' + (SHORT_DESC[id] || t.desc || ''),
      onclick: () => scegli(id),
    },
    h('span', { class: 'sl-v-ic', 'aria-hidden': 'true' }, ic(t.icon, 17)),
    h('span', { class: 'sl-v-n' }, t.short),
  );
}

function costruisciMenu(ids, conVedi) {
  let stretto = false;
  try {
    stretto = localStorage.getItem(CHIAVE_STRETTO) === '1';
  } catch {}
  // le voci di Ruota, Unisci e Dividi stanno dentro «Pagine» (solo se c'è: con le immagini, per esempio, resta Unisci)
  const nascosti = ids.includes(PAGINE) ? FUSI : new Set(),
    quanti = ids.filter(id => !nascosti.has(id)).length;
  const favs = typeof Favs !== 'undefined' ? Favs.list().filter(id => ids.includes(id)) : [];
  const gruppi = [
    favs.length ? ['Preferiti', favs] : null,
    ...GROUPS.map(([label, list]) => [label, list.filter(id => ids.includes(id) && !favs.includes(id))]),
  ].filter(g => g && g[1].length);
  // strumenti compatibili che non stanno in nessun gruppo (nuovi o di una famiglia): in fondo, per non perderli
  const messi = new Set(gruppi.flatMap(g => g[1]));
  const altri = ids.filter(id => !messi.has(id));
  if (altri.length) gruppi.push(['Altro', altri]);
  const lista = h(
    'div',
    { class: 'sl-m-lista' },
    conVedi ? h('div', { class: 'sl-gruppo sl-g-vedi' }, voce(VEDI)) : null,
    gruppi.map(([label, list]) =>
      h(
        'div',
        { class: 'sl-gruppo', role: 'group', 'aria-label': label },
        h('div', { class: 'sl-g-t' }, label),
        list.filter(id => !nascosti.has(id)).map(voce),
      ),
    ),
  );
  const vuoto = h('p', { class: 'sl-m-vuoto muted small', hidden: true }, 'Nessuno strumento con questo nome.');
  const cerca = h('input', {
    type: 'search',
    class: 'input sl-m-input',
    placeholder: 'Cerca uno strumento',
    'aria-label': 'Cerca uno strumento',
    oninput: () => {
      const q = norm(cerca.value.trim());
      let n = 0;
      lista.querySelectorAll('.sl-voce').forEach(b => {
        const id = b.dataset.id;
        const testo = x => `${TOOLS[x].title} ${TOOLS[x].short} ${TOOLS[x].desc} ${SHORT_DESC[x] || ''}`;
        const ok =
          !q ||
          norm(
            id === VEDI ? 'visualizza vedi guarda' : id === PAGINE ? ['pagine', id, ...FUSI].map(x => (x === 'pagine' ? x : testo(x))).join(' ') : testo(id),
          ).includes(q);
        b.hidden = !ok;
        if (ok) n++;
      });
      lista.querySelectorAll('.sl-gruppo').forEach(g => (g.hidden = ![...g.querySelectorAll('.sl-voce')].some(b => !b.hidden)));
      vuoto.hidden = n > 0;
      tappa(nav0);
    },
    onkeydown: e => {
      if (e.key === 'Enter') lista.querySelector('.sl-voce:not([hidden])')?.click();
    },
  });
  const riduci = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn sl-m-riduci',
      title: stretto ? 'Allarga il menu degli strumenti' : 'Riduci il menu alle sole icone',
      'aria-label': stretto ? 'Allarga il menu degli strumenti' : 'Riduci il menu alle sole icone',
      'aria-pressed': String(stretto),
      onclick: () => {
        const on = !nav0.hasAttribute('data-stretto');
        statoRiduci(on);
        // allargato a mano in uno strumento largo vale per quella volta; ridotto a mano si ricorda
        if (on || !LARGHI.has(corrente()))
          try {
            localStorage.setItem(CHIAVE_STRETTO, on ? '1' : '0');
          } catch {}
      },
    },
    ic(stretto ? 'right' : 'left', 16),
  );
  const nav0 = h(
    'nav',
    {
      class: 'sl-menu',
      id: 'sl-menu',
      'aria-label': 'Strumenti per questo documento',
      onkeydown: e => {
        if (e.key === 'Escape' && nav0.hasAttribute('data-aperto')) {
          apriMenu(false);
          document.querySelector('.sl-apri-menu')?.focus();
        }
        conTasti(e, nav0);
      },
    },
    h(
      'div',
      { class: 'sl-m-testa' },
      h('b', {}, 'Strumenti'),
      h('span', { class: 'sl-m-n muted small', title: `${quanti} strumenti adatti a questo file` }, `${quanti} adatti`),
      riduci,
      h(
        'button',
        { type: 'button', class: 'icon-btn sl-m-chiudi', title: 'Chiudi il menu', 'aria-label': 'Chiudi il menu', onclick: () => apriMenu(false) },
        ic('x', 18),
      ),
    ),
    h('div', { class: 'sl-m-cerca' }, cerca),
    vuoto,
    lista,
  );
  if (stretto) nav0.setAttribute('data-stretto', '');
  allargaColMouse(nav0);
  return nav0;
}

// menu ridotto alle icone: passandoci sopra col mouse si allarga e mostra i nomi, uscendo torna piccolo. Si allarga sopra
// il documento (nella griglia occupa sempre la larghezza delle icone), così la pagina non si sposta e non si ridisegna.
// L'attesa breve evita che si apra quando il mouse è solo di passaggio; con il dito non succede nulla
// (nemmeno subito dopo aver scelto uno strumento: il documento si vede intero, si riapre uscendo e rientrando)
const ATTESA_MOUSE = 120;
let appenaScelto = false,
  mouseSulMenu = false;
function restaPiccolo(nav) {
  if (!mouseSulMenu || appenaScelto) return;
  appenaScelto = true;
  const uscito = e => {
    if (nav.contains(e.target)) return;
    appenaScelto = mouseSulMenu = false;
    document.removeEventListener('pointermove', uscito);
  };
  document.addEventListener('pointermove', uscito);
}
function allargaColMouse(nav) {
  let timer = 0;
  const fuori = e => {
    if (e.type === 'pointermove' && nav.isConnected && nav.contains(e.target)) return;
    mouseSulMenu = false;
    clearTimeout(timer);
    nav.removeAttribute('data-sopra');
    document.removeEventListener('pointermove', fuori);
  };
  nav.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse') return;
    mouseSulMenu = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (appenaScelto || !nav.isConnected || !nav.hasAttribute('data-stretto')) return;
      // le icone restano sotto il mouse dove erano (il rientro cambia con la barra di scorrimento)
      const v = nav.querySelector('.sl-voce:not([hidden])'),
        icona = v?.querySelector('.sl-v-ic');
      if (icona) nav.style.setProperty('--sl-rientro', icona.offsetLeft - v.offsetLeft + 'px');
      nav.setAttribute('data-sopra', '');
      // cambiando strumento il menu passa da una schermata all'altra e l'uscita può non arrivare: si controlla dove va il mouse
      document.addEventListener('pointermove', fuori);
    }, ATTESA_MOUSE);
  });
  nav.addEventListener('pointerleave', fuori);
}

/* con la tastiera il menu è una tappa sola: Tab ci entra (sullo strumento aperto) e ne esce, dentro si va con le frecce, Inizio
   e Fine. Anche dal campo di ricerca la freccia in giù porta alla prima voce */
const vociIn = nav => [...nav.querySelectorAll('.sl-voce')].filter(b => !b.hidden && !b.closest('[hidden]'));
function tappa(nav, scelta) {
  const L = vociIn(nav),
    si = scelta || L.find(b => b.ariaCurrent) || L[0];
  nav.querySelectorAll('.sl-voce').forEach(b => (b.tabIndex = b === si ? 0 : -1));
}
function conTasti(e, nav) {
  const L = vociIn(nav),
    i = L.indexOf(e.target);
  if (i < 0 && !(e.key === 'ArrowDown' && e.target.matches('.sl-m-input'))) return;
  const v = L[conFrecce(e, i, L.length)];
  if (!v) return;
  tappa(nav, v);
  v.focus();
}

function segna(id) {
  if (!menuEl) return;
  const vid = menuEl.querySelector(`.sl-voce[data-id="${voceDi(id)}"]`) ? voceDi(id) : id;
  menuEl.querySelectorAll('.sl-voce').forEach(b => {
    const on = b.dataset.id === vid;
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  tappa(menuEl);
  const on = menuEl.querySelector('.sl-voce[aria-current]');
  // lo strumento scelto resta visibile nel menu, senza far saltare la pagina
  if (on)
    requestAnimationFrame(() => {
      const l = on.closest('.sl-m-lista');
      if (!l) return;
      const r = on.getBoundingClientRect(),
        lr = l.getBoundingClientRect();
      if (r.top < lr.top || r.bottom > lr.bottom) l.scrollTop += r.top - lr.top - lr.height / 2 + r.height / 2;
    });
}

// gli strumenti che lavorano sulla pagina intera (miniature, documento e pannello): sul computer il menu si riduce alle
// icone finché si sta lì, così il documento ha più spazio (sul tablet sempre). Non cambia la scelta salvata con «Riduci»
const LARGHI = new Set(['modifica', 'annota', 'moduli', 'oscura']);
function stretto(id) {
  let salvato = false;
  try {
    salvato = localStorage.getItem(CHIAVE_STRETTO) === '1';
  } catch {}
  return salvato || LARGHI.has(id) || matchMedia(TABLET).matches;
}

function menu(id) {
  const ids = idsMenu(),
    conVedi = !aperti();
  const chiave = ids.join(',') + '|' + conVedi + '|' + (typeof Favs !== 'undefined' ? Favs.list().join(',') : '');
  if (!menuEl || chiave !== menuChiave) {
    menuEl = costruisciMenu(ids, conVedi);
    menuChiave = chiave;
  }
  menuEl.removeAttribute('data-aperto');
  menuEl.removeAttribute('data-sopra');
  restaPiccolo(menuEl);
  // cambiando strumento la larghezza scatta senza animazione: lo strumento nuovo misura subito lo spazio vero
  if (menuEl.hasAttribute('data-stretto') !== stretto(id)) {
    const m = menuEl;
    m.style.transition = 'none';
    statoRiduci(stretto(id));
    requestAnimationFrame(() => requestAnimationFrame(() => (m.style.transition = '')));
  }
  segna(id);
  segnaLavori(menuEl);
  return menuEl;
}

function statoRiduci(on) {
  if (!menuEl || menuEl.hasAttribute('data-stretto') === on) return;
  menuEl.toggleAttribute('data-stretto', on);
  menuEl.removeAttribute('data-sopra');
  const r = menuEl.querySelector('.sl-m-riduci');
  if (!r) return;
  r.setAttribute('aria-pressed', String(on));
  r.title = on ? 'Allarga il menu degli strumenti' : 'Riduci il menu alle sole icone';
  r.setAttribute('aria-label', r.title);
  r.replaceChildren(ic(on ? 'right' : 'left', 16));
}

/* ---------- la barra del documento: sempre in alto, con le azioni fisse ---------- */
async function primaApplica() {
  if (Stato.strumento && dirty()) return applyPending(null);
  return true;
}

export async function condividi() {
  if (!(await primaApplica())) return;
  const v = cur();
  if (!v) return;
  const name = nomeVersione(v);
  if (canShareFiles()) {
    try {
      await navigator.share({ files: [new File([v.bytes], name, { type: 'application/pdf' })], title: name });
    } catch (e) {
      if (e && e.name !== 'AbortError') toast('Condivisione non riuscita', 'error');
    }
    return;
  }
  toastActions(
    'Questo browser non sa passare un file alle altre app: scaricalo e allegalo dove ti serve (mail, PEC, chat).',
    [['Scarica', () => download(v.bytes, name, 'application/pdf')]],
    9000,
    'share',
  );
}

export function rinomina() {
  const v = cur();
  if (!v) return;
  const inp = h('input', { class: 'input', value: stripExt(docAttivo.S.versions[0].name), 'aria-label': 'Nuovo nome del documento', spellcheck: 'false' });
  const salva = () => {
    const base = inp.value
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\.pdf$/i, '');
    if (!base) {
      inp.focus();
      return;
    }
    const nome = base + '.pdf';
    if (docAttivo.S) {
      cacheNome = nome;
      Flow.rinominaTutte(nome);
    }
    m.close();
    toast(`Il documento ora si chiama «${nome}»`);
  };
  const m = modal(
    [
      h('h3', {}, 'Rinomina il documento'),
      h('p', { class: 'muted small', style: { margin: '4px 0 12px' } }, 'Il nome vale per tutte le versioni e per i file che scarichi.'),
      h('div', { class: 'row sl-rn' }, inp, h('span', { class: 'muted' }, '.pdf')),
      h(
        'div',
        { class: 'row', style: { justifyContent: 'flex-end', marginTop: '16px' } },
        h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
        h('button', { class: 'btn primary', onclick: salva }, ic('check', 15), 'Rinomina'),
      ),
    ],
    { width: 440, label: 'Rinomina il documento' },
  );
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') salva();
  });
  setTimeout(() => inp.select(), 40);
}

async function scarica() {
  if (!(await primaApplica())) return;
  const v = cur();
  if (v) download(v.bytes, nomeVersione(v), 'application/pdf');
}

async function chiudi() {
  if (await closeDoc()) {
    docAttivo.skipGuard = true;
    nav('');
  }
}

// «Applica»: lo stesso pulsante principale dello strumento (Applica le modifiche, Comprimi, Converti…), da qui sempre a portata
function pulsanteStrumento() {
  const b = [...document.querySelectorAll('#main .tool[data-spazio] .stage .btn-run')];
  // con il pannello di destra chiuso il pulsante c'è ma non si vede: lo preme «Applica» della barra
  return b.filter(siVede).pop() || b.filter(x => !x.hidden && x.closest('.ws[data-solo] > .side')).pop() || null;
}
const siVede = x => !!(x.offsetParent || x.getClientRects().length);
function altroPrimario() {
  return [...document.querySelectorAll('#main .tool[data-spazio] .stage .btn.primary')].some(x => x.getClientRects().length);
}
async function applica() {
  if (Busy.job) return toast('Il lavoro è già in corso');
  if (Stato.strumento && dirty()) {
    await applyPending(null);
    return;
  }
  const b = pulsanteStrumento();
  if (b && !b.disabled) b.click();
  else if (b && !siVede(b)) apriPannello();
  else toast(Stato.strumento ? 'Non ci sono modifiche da applicare' : 'Scegli uno strumento a sinistra: qui stai solo guardando il documento');
}

function menuAltro() {
  let m;
  const item = (icn, t, fn, cls = '') =>
    h(
      'button',
      {
        class: 'pm-a ' + cls,
        onclick: () => {
          m.close();
          fn();
        },
      },
      ic(icn, 17),
      t,
    );
  const v = cur(),
    prima = Flow.vicino(-1),
    dopo = Flow.vicino(1),
    scrivi = document.querySelector('.sl-barra .sl-comandi'),
    // la stella e «Segnala» dell'intestazione, dove questa è nascosta (telefono) o ha solo il nome (tablet di traverso)
    testa = [...document.querySelectorAll('#main .toolhead > :is(.th-fav,.th-sg)')].filter(b => !b.getClientRects().length);
  m = modal(
    [
      h('h3', { class: 'db-m-name' }, v.name),
      h(
        'p',
        { class: 'muted small', style: { margin: '2px 0 12px' } },
        `${many() ? `Versione ${Flow.numero(v)} di ${Flow.pila().length} · ${v.label}` : 'Originale'}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''} · ${fmtSize(v.bytes.length)}`,
      ),
      h(
        'div',
        { class: 'pm-list' },
        // sui telefoni piccoli, con «Applica» nella barra, «Scrivi» non ci sta: è la prima voce qui (sul computer c'è la ricerca in alto)
        innerWidth <= 640 && scrivi && !scrivi.offsetWidth ? item('spark', 'Scrivi cosa fare', () => Cmd.show()) : null,
        prima ? item('undo', `Annulla: torna a «${prima.label}»`, annulla) : null,
        dopo ? item('redo', `Ripeti: «${dopo.label}»`, ripeti) : null,
        many() ? item('layers', 'Passaggi del documento: cambia, togli, riprendi', () => showHistory()) : null,
        item('print', 'Stampa', Flow.printCurrent),
        item('share', 'Condividi', condividi),
        item('edit', 'Rinomina', rinomina),
        Ricette.list().length && !docAttivo.S.ricetta
          ? item('recipe', 'Applica una ricetta', () => carica('scegliRicetta').then(x => x.scegliRicetta()))
          : null,
        item('blank', 'Azioni sulla pagina (ruota, aggiungi, duplica, elimina)', () => pageMenu()),
        item('count', 'Conta parole e caratteri', () => contaParole(cur())),
        // telefono di traverso: la barra del sito lascia il posto alla pagina, il suo menu si apre da qui
        $('.topbar').offsetHeight ? null : item('menu', 'Menu di file360: home, ricerca, tema', () => $('#menu-btn').click()),
        ...testa.map(b => item(b.matches('.th-fav') ? 'star' : 'comment', b.title.split(' (')[0], () => b.click())),
        item('x', 'Chiudi il documento', chiudi, 'danger'),
      ),
    ],
    { width: 440 },
  );
}

async function annulla() {
  if (!Flow.vicino(-1) || !(await primaApplica())) return;
  await tornaA(Flow.vicino(-1));
}
async function ripeti() {
  const v = Flow.vicino(1);
  if (v) await tornaA(v, 'Ripetuto');
}

// i file caricati nello strumento (non il documento aperto): il pulsante del menu, il nome e la chiusura
function barraFile(id, F) {
  const tipi = [...new Set(F.map(f => KIND_LABEL[Flow.kindOf(f)] || (Flow.kindOf(f) === 'office' ? 'Documento' : 'File')))];
  return h(
    'div',
    { class: 'docbar sl-barra sl-barra-file', role: 'region', 'aria-label': 'File aperti' },
    Apri.ha()
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn sm db-vis',
            title: 'Torna al file che stavi guardando',
            'aria-label': 'Torna alla visualizzazione',
            onclick: () => Apri.torna(),
          },
          ic('eye', 16),
          h('span', {}, 'Torna'),
        )
      : null,
    pulsanteMenu(id),
    h(
      'div',
      { class: 'db-doc' },
      h('span', { class: 'db-ic' }, ic('file', 16)),
      h(
        'div',
        { class: 'db-name' },
        h('b', { title: F.map(f => f.name).join(', ') }, F.length === 1 ? F[0].name : plural(F.length, 'file', 'file')),
        h('span', {}, `${tipi.join(', ')} · ${fmtSize(F.reduce((a, f) => a + (f.size || 0), 0))}`),
      ),
    ),
    h(
      'div',
      { class: 'db-acts' },
      h(
        'button',
        { type: 'button', class: 'icon-btn db-x', title: 'Chiudi: torna alla home', 'aria-label': 'Chiudi i file', onclick: () => nav('') },
        ic('x', 16),
      ),
    ),
  );
}

const pulsanteMenu = id =>
  h(
    'button',
    {
      type: 'button',
      class: 'btn sm sl-apri-menu',
      'aria-controls': 'sl-menu',
      'aria-expanded': 'false',
      title: 'Scegli uno strumento',
      onclick: () => apriMenu(!menuEl?.hasAttribute('data-aperto')),
    },
    ic('menu', 16),
    h('span', { class: 'sl-am-l' }, titoloDi(id)),
  );

function barra(id) {
  const F = aperti();
  if (F) return barraFile(id, F);
  if (!docAttivo.S) return null;
  const el = h('div', { class: 'docbar sl-barra', role: 'region', 'aria-label': 'Documento aperto' });
  // un solo pulsante per applicare: quando lo strumento ha il suo (Comprimi PDF, Applica le modifiche…) quello in alto si
  // nasconde; resta per Visualizza e per gli strumenti che non ne hanno uno. Nasce nascosto negli strumenti, così non
  // compare per un attimo prima del primo controllo
  const applicaBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn sm primary sl-applica',
      title: 'Applica: le modifiche diventano una nuova versione',
      onclick: applica,
      hidden: id !== VEDI,
      disabled: true,
    },
    ic('check', 15, 2.4),
    h('span', { class: 'db-l' }, 'Applica'),
  );
  // la riga sotto il nome: versione e pagine (con quelle che avrà applicando le modifiche aperte nello strumento)
  let info = null,
    riga = null;
  const pagineDopo = n0 => {
    const n = Flow.pagineOra();
    return n && n0 && n !== n0 ? `, ${n} con le modifiche` : '';
  };
  const draw = () => {
    if (!docAttivo.S) {
      el.remove();
      return;
    }
    const v = cur(),
      n = docAttivo.S.versions.length,
      prima = Flow.vicino(-1),
      dopo = Flow.vicino(1),
      passi = Flow.pila().length - 1;
    el.replaceChildren(
      ...[
        // arrivati dal visore dei file (Apri con file360, o un file non PDF della home): si torna lì con un clic
        Apri.ha()
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn sm db-vis',
                title: 'Torna al file che stavi guardando',
                'aria-label': 'Torna alla visualizzazione',
                onclick: () => Apri.torna(),
              },
              ic('eye', 16),
              h('span', {}, 'Torna'),
            )
          : null,
        pulsanteMenu(id),
        h(
          'div',
          { class: 'db-doc' },
          h('span', { class: 'db-ic' }, ic('file', 16)),
          h(
            'div',
            { class: 'db-name' },
            h('button', { type: 'button', class: 'sl-nome', title: `${v.name} · clic per rinominare`, onclick: rinomina }, v.name),
            (info = h('span', {}, '')),
          ),
        ),
        h(
          'div',
          { class: 'sl-storia', dataset: prima ? { si: '' } : {} },
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm ghost sl-annulla',
              disabled: !prima,
              title: prima ? `Annulla l’ultimo passaggio: torna a «${prima.label}»` : 'Nessun passaggio da annullare',
              onclick: annulla,
            },
            ic('undo', 15),
            h('span', { class: 'db-l' }, 'Annulla'),
          ),
          dopo
            ? h(
                'button',
                { type: 'button', class: 'btn sm ghost sl-ripeti', title: `Ripeti: «${dopo.label}» (Ctrl+Maiusc+Z)`, 'aria-label': 'Ripeti', onclick: ripeti },
                ic('redo', 15),
                h('span', { class: 'db-l' }, 'Ripeti'),
              )
            : null,
          n > 1
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm ghost sl-versioni',
                  title: 'I passaggi del documento: riprendine uno, cambialo, toglilo o scaricalo',
                  'aria-label': 'Passaggi del documento',
                  onclick: () => showHistory(),
                },
                ic('layers', 15),
                h('span', { class: 'db-l' }, `Passaggi (${passi})`),
              )
            : null,
        ),
        h(
          'div',
          { class: 'db-acts' },
          applicaBtn,
          // sul telefono Ctrl+K non c'è: i comandi scritti si aprono da qui (sul computer dalla ricerca in alto)
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm sl-comandi',
              title: 'Scrivi cosa fare: «comprimi per PEC», «firma l’ultima pagina»',
              'aria-label': 'Scrivi cosa fare',
              onclick: () => Cmd.show(),
            },
            ic('spark', 15),
            h('span', {}, 'Scrivi'),
          ),
          h(
            'button',
            { type: 'button', class: 'btn sm db-dl', title: 'Scarica la versione attuale', 'aria-label': 'Scarica', onclick: scarica },
            ic('download', 15),
            h('span', { class: 'db-l' }, 'Scarica'),
          ),
          h(
            'button',
            { type: 'button', class: 'btn sm ghost db-st', title: 'Stampa la versione attuale (Ctrl+P)', 'aria-label': 'Stampa', onclick: Flow.printCurrent },
            ic('print', 15),
            h('span', { class: 'db-l' }, 'Stampa'),
          ),
          h(
            'button',
            { type: 'button', class: 'btn sm ghost sl-condividi', title: 'Condividi la versione attuale', 'aria-label': 'Condividi', onclick: condividi },
            ic('share', 15),
            h('span', { class: 'db-l' }, 'Condividi'),
          ),
          h(
            'button',
            { type: 'button', class: 'btn sm ghost sl-rinomina', title: 'Rinomina il documento', 'aria-label': 'Rinomina', onclick: rinomina },
            ic('edit', 15),
            h('span', { class: 'db-l' }, 'Rinomina'),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'icon-btn db-more',
              title: 'Altre azioni: pagina, parole, versioni, chiudi',
              'aria-label': 'Altre azioni sul documento',
              'aria-haspopup': 'dialog',
              onclick: menuAltro,
            },
            ic('more', 18),
          ),
          h(
            'button',
            { type: 'button', class: 'icon-btn db-x', title: 'Chiudi il documento', 'aria-label': 'Chiudi il documento', onclick: chiudi },
            ic('x', 16),
          ),
        ),
      ].filter(Boolean),
    );
    riga = () =>
      `${n > 1 ? `v${Flow.numero(v)} di ${passi + 1} · ${v.label}` : 'Originale'}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''}${pagineDopo(v.pages)}`;
    info.textContent = riga();
    statoApplica();
  };
  // «Applica» si accende quando nello strumento c'è qualcosa da applicare (controllato a riposo, mai durante il clic);
  // le pagine che avrà il documento con le modifiche ancora da applicare (Modifica: il testo che scorre aggiunge pagine)
  let t = 0;
  const statoApplica = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (!el.isConnected) return;
      const r = riga?.();
      if (r && info?.textContent !== r) info.textContent = r;
      const b = pulsanteStrumento(),
        d = !!Stato.strumento && dirty();
      // un solo pulsante principale: «Applica» si nasconde anche quando lo strumento ne mostra già uno (errore, scelta del file)
      applicaBtn.hidden = (!!b && siVede(b)) || altroPrimario();
      applicaBtn.disabled = !d && !(b && !b.disabled);
      applicaBtn.toggleAttribute('data-pronto', d);
      const testo = b ? b.textContent.trim() : '';
      applicaBtn.title = d
        ? 'Applica le modifiche: diventano una nuova versione'
        : b
          ? `Applica: ${testo || 'esegui lo strumento'}`
          : Stato.strumento
            ? 'Niente da applicare'
            : 'Scegli uno strumento a sinistra';
    }, 180);
  };
  draw();
  listeners.add(draw);
  const ev = () => statoApplica();
  const main = $('#main');
  ['pointerup', 'keyup', 'change', 'input'].forEach(k => main.addEventListener(k, ev, { passive: true }));
  // e ogni secondo a riposo: lo strumento può comparire o cambiare stato da solo (file letto, analisi finita)
  const prime = [setTimeout(ev, 400), setTimeout(ev, 1500)],
    giro = setInterval(() => {
      if (!document.hidden) ev();
    }, 1000);
  onLeave(() => {
    listeners.delete(draw);
    ['pointerup', 'keyup', 'change', 'input'].forEach(k => main.removeEventListener(k, ev));
    prime.forEach(clearTimeout);
    clearInterval(giro);
    clearTimeout(t);
  });
  return el;
}

/* ---------- passaggio da uno strumento all'altro senza «pagina bianca» ----------
   Il nuovo strumento arriva in poche decine di millisecondi, ma nel frattempo la parte centrale restava vuota e il
   documento si ridisegnava da capo: sembrava che la pagina si ricaricasse. Ora ciò che si vedeva resta al suo posto
   (immobile, non cliccabile) finché il nuovo strumento non è a schermo, poi sfuma via. Menu e barra non si muovono. */
const pronto = st => !!st.querySelector('.ws, .dropzone, .dz-err, .hint.warn');
function fantasma(view) {
  const prima = document.querySelector('#main > .tool[data-spazio]');
  if (!prima || prima === view || view.querySelector(':scope > .sl-fantasma')) return;
  const stage = view.querySelector(':scope > .stage');
  if (!stage || pronto(stage)) return;
  const vecchio = prima.querySelector(':scope > .stage');
  let f = prima.querySelector(':scope > .sl-fantasma');
  if (vecchio && pronto(vecchio)) {
    // ciò che si vede ora è lo strumento di prima, già pronto: diventa il velo
    f?.remove();
    f = h('div', { class: 'sl-fantasma', 'aria-hidden': 'true', inert: '' });
    f.style.setProperty('--fh', vecchio.offsetHeight + 'px');
    f.append(...vecchio.childNodes);
  } else if (!f) return; // se lo strumento di prima non era ancora arrivato si passa lo stesso velo
  const mio = {};
  f._di = mio;
  view.append(f);
  let fatto = false;
  const via = () => {
    if (fatto) return;
    fatto = true;
    mo.disconnect();
    clearTimeout(limite);
    // due fotogrammi: il nuovo strumento è disegnato (pagine comprese, di solito), poi il velo sfuma
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!f.isConnected || f._di !== mio) return;
        f.setAttribute('data-via', '');
        setTimeout(() => f.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
      }),
    );
  };
  const mo = new MutationObserver(() => {
    if (pronto(stage)) via();
  });
  mo.observe(stage, { childList: true, subtree: true });
  // in ogni caso non resta più di così (uno strumento che si apre senza «.ws»)
  const limite = setTimeout(via, 1500);
  onLeave(via);
}

/* ---------- una vista dello strumento diventa spazio di lavoro (anche dopo, quando il file è arrivato) ---------- */
function monta(view, id, barSlot) {
  if (!docAttivo.S && !aperti()) return;
  view.setAttribute('data-spazio', '');
  fantasma(view);
  const m = menu(id);
  if (m.parentNode !== view) {
    // spostato nella vista nuova il menu perderebbe lo scorrimento: si rimette com'era appena la vista è nella pagina,
    // prima che il browser la disegni (il menu sembra non essersi mai mosso)
    const lista = m.querySelector('.sl-m-lista'),
      st = lista ? lista.scrollTop : 0;
    view.prepend(m);
    if (st && lista)
      queueMicrotask(() => {
        if (lista.isConnected) lista.scrollTop = st;
      });
  }
  if (barSlot) barSlot.replaceChildren(...[barra(id)].filter(Boolean));
  view.querySelector(':scope > .sl-pila')?.remove();
  if (!aperti()) view.append(pila(v => (Stato.strumento || v === Flow.pila()[0] ? tornaA(v) : guarda(v, () => tornaA(v, null))), guarda, { annulla, ripeti }));
}

/* ---------- che cosa ha cambiato un passaggio (passaggi/confronto.js), sulle pagine di Visualizza ---------- */
let vista = null; // Visualizza aperta: { v, viewer, via, passa }
function guarda(v, come) {
  docAttivo.S.guarda = v;
  if (come) return come();
  if (vista?.v === v) return confrontaQui();
  if (document.querySelector('#main .sl-vedi')) return vedi();
  return scegli(VEDI);
}
function confrontaQui() {
  const x = vista,
    S = docAttivo.S;
  if (!x || x.via || !S?.guarda) return;
  // si è andati su un altro passaggio
  if (S.guarda !== x.v || !x.v.padre) return void (S.guarda = null);
  x.via = () => {};
  const mostra = P => {
    if (vista !== x) return;
    const ws = x.viewer.el.closest('.ws');
    pannelloPerOra(ws, true);
    x.via = P.confronta({
      ...x,
      chiuso: () => {
        x.via = null;
        S.guarda = null;
        pannelloPerOra(ws, false);
      },
    });
  };
  if (conPassaggi) mostra(conPassaggi);
  else passaggi().then(mostra);
}
// il modulo dei passaggi, quando ce n'è più d'uno: prepara i vicini mentre si guarda (passaggi/vicini.js)
let conPassaggi = null;
async function prontiVicini() {
  const x = vista;
  if (!x || !docAttivo.S || Flow.pila().length < 2) return;
  conPassaggi ||= await passaggi();
  if (vista !== x || !x.viewer.rendered) return;
  x.viewer.tele ||= conPassaggi.teleDi(x.v);
  conPassaggi.preparaVicini(x.viewer, x.v);
}

// le ultime ricette usate, da applicare a questo documento (qui.js)
function leRicette() {
  const l = docAttivo.S.ricetta ? [] : Ricette.list().sort((a, b) => (b.last || b.upd || 0) - (a.last || a.upd || 0));
  if (!l.length) return null;
  const btn = (t, cosa, fn) =>
    h(
      'button',
      { type: 'button', class: 'btn sm sl-ricetta', title: cosa, style: { justifyContent: 'flex-start', width: '100%', minWidth: 0 }, onclick: fn },
      ic('recipe', 15),
      h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, t),
    );
  return h(
    'div',
    { class: 'sec' },
    h('div', { class: 'sec-t' }, 'Applica una ricetta'),
    h(
      'div',
      { style: { display: 'grid', gap: '6px' } },
      l.slice(0, 3).map(r => btn(r.name, `Applica «${r.name}» a questo documento`, () => carica('ricettaQui').then(x => x.ricettaQui(r)))),
      l.length > 3 ? btn(`Tutte le ricette (${l.length})`, 'Scegli fra tutte le ricette', () => carica('scegliRicetta').then(x => x.scegliRicetta())) : null,
    ),
  );
}

/* ---------- Visualizza: il documento così com'è ora, con cosa ho notato e i passi consigliati ---------- */
export function vedi() {
  if (!docAttivo.S) {
    nav('');
    return;
  }
  // il documento è già qui: cambia solo quello che si vede, senza ricominciare la schermata
  if (vista?.S === docAttivo.S && !Stato.strumento && vista.viewer.el.isConnected) return vista.passa(cur());
  runCleanups();
  Stato.gen++;
  const g = Stato.gen;
  Stato.strumento = null;
  Stato.soggetto = '';
  Stato.input = [];
  Flow.onOpen(null);
  markRail('');
  let v = cur();
  document.title = `${v.name} · file360`;
  const stage = h('div', { class: 'stage' });
  const barSlot = h('div', { class: 'docbar-slot' });
  const view = h(
    'div',
    { class: 'tool sl-vedi', style: { '--hue': 'var(--accent)' } },
    h(
      'div',
      { class: 'toolhead' },
      h('button', { type: 'button', class: 'icon-btn', title: 'Home', 'aria-label': 'Home', onclick: () => nav('') }, ic('back', 20)),
      h('div', { class: 't-ic' }, ic('eye', 22)),
      h(
        'div',
        { class: 'th-text' },
        h('h1', {}, 'Il tuo documento'),
        h('p', {}, 'Sfoglia le pagine, poi scegli a lato cosa farci: ogni strumento parte dall’ultima versione.'),
      ),
    ),
    barSlot,
    stage,
  );
  monta(view, VEDI, barSlot);
  ultimoLavoro(view);
  mettiInMain($('#main'), view);
  $('#main').scrollTop = 0;
  // il visore delle pagine e, accanto, cosa ho notato nel documento
  const corpo = h(
    'div',
    { class: 'ws-main sl-pagine', 'aria-busy': 'true' },
    h('div', { class: 'sl-attesa muted' }, h('span', { class: 'jp-spin' }), 'Apro il documento…'),
  );
  const noto = h('div', { class: 'sl-noto', 'aria-live': 'polite' });
  const riga = pagine =>
    [pagine ? plural(pagine, 'pagina', 'pagine') : null, fmtSize(v.bytes.length), many() ? `versione ${Flow.numero(v)} · ${v.label}` : 'originale']
      .filter(Boolean)
      .join(' · ');
  const infoP = h('p', { class: 'small sl-info' }, riga(v.pages));
  const info = h('div', { class: 'sec' }, h('div', { class: 'sec-t' }, 'Documento'), infoP);
  const side = h(
    'aside',
    { class: 'side sl-lato' },
    h(
      'div',
      { class: 'side-scroll' },
      info,
      leRicette(),
      h('div', { class: 'sec' }, h('div', { class: 'sec-t' }, 'Cosa ho notato'), noto),
      h(
        'p',
        { class: 'muted small sl-consiglio' },
        'Passando da uno strumento all’altro le modifiche si applicano da sole e si sommano. «Annulla» in alto torna al passaggio precedente.',
      ),
    ),
  );
  const ws = h('div', { class: 'ws' }, corpo, side);
  stage.replaceChildren(ws);
  pannello(ws, VEDI);
  if (docAttivo.S.guarda === v) pannelloPerOra(ws, true);
  let viewer = null,
    doc = null;
  openPdf(Flow.fileAperto(v.bytes, v.name))
    .then(d => {
      if (g !== Stato.gen) {
        d.pdfjs.destroy?.();
        return;
      }
      doc = d;
      infoP.textContent = riga(d.numPages);
      viewer = new Viewer(d, { fit: innerWidth <= 980 ? 'width' : 'page' });
      corpo.removeAttribute('aria-busy');
      corpo.replaceChildren(viewer.el);
      viewer.render();
      viewer.onChange = prontiVicini;
      vista = { S: docAttivo.S, v, viewer, via: null, passa };
      confrontaQui();
    })
    .catch(e => {
      if (g !== Stato.gen) return;
      corpo.removeAttribute('aria-busy');
      corpo.replaceChildren(h('div', { class: 'hint warn' }, e?.message || 'Il documento non si è potuto aprire.'));
    });
  const osserva = () =>
    osservaDoc(v.bytes, (f, DocInsight) => {
      if (!noto.isConnected) return;
      const adv = f.done ? DocInsight.advise(f).filter(a => TOOLS[a.tool] && dentro(a.tool)) : [];
      noto.replaceChildren(
        ...(!f.done
          ? [h('div', { class: 'muted small' }, h('span', { class: 'jp-spin' }), ' Analisi del documento…')]
          : adv.length
            ? adv
                .slice(0, 5)
                .map(a =>
                  h(
                    'div',
                    { class: 'sl-noto-r', style: { '--hue': TOOLS[a.tool].hue } },
                    h('span', { class: 'small' }, a.text),
                    h('button', { type: 'button', class: 'btn sm', onclick: () => scegli(a.tool) }, a.cta, ic('arrow', 14)),
                  ),
                )
            : [h('p', { class: 'muted small' }, 'Nessun intervento necessario: scegli tu cosa fare.')]),
      );
    });
  let sub = osserva();
  // un altro passaggio dello stesso documento: finché non è aperto si vede quello di prima
  function passa(nuova) {
    const g = ++Stato.gen;
    v = nuova;
    conPassaggi?.fermaVicini();
    document.title = `${v.name} · file360`;
    infoP.textContent = riga(v.pages);
    sub.off();
    openPdf(Flow.fileAperto(v.bytes, v.name)).then(
      d => {
        if (g !== Stato.gen || !vista) return d.pdfjs.destroy?.();
        const prima = doc;
        vista.via?.(false);
        doc = d;
        infoP.textContent = riga(d.numPages);
        vista = { ...vista, v, via: null };
        viewer.tele = conPassaggi?.teleDi(v);
        if (docAttivo.S.guarda !== v) pannelloPerOra(ws, false);
        // l'analisi del documento aspetta che la pagina sia a schermo
        viewer.cambia(d, confrontaQui).then(() => g === Stato.gen && vista && (sub = osserva()));
        prima.pdfjs.destroy?.();
      },
      e => g === Stato.gen && corpo.replaceChildren(h('div', { class: 'hint warn' }, e?.message || 'Il documento non si è potuto aprire.')),
    );
  }
  onLeave(() => {
    sub.off();
    vista?.via?.();
    vista = null;
    conPassaggi?.lasciaVicini();
    try {
      viewer?.destroy();
    } catch {}
    try {
      doc?.pdfjs?.destroy?.();
    } catch {}
  });
}

/* ---------- dopo «Applica»: nessuna finestra, si resta nello spazio di lavoro ---------- */
function nuovaVersione() {
  if (!docAttivo.S) return;
  // era un passaggio in mezzo da cambiare: si rifanno quelli dopo, poi si guarda il risultato
  if (docAttivo.S.riportare) return passaggi().then(async P => (await P.riporta(), ridisegna()));
  const tool = Stato.strumento,
    prima = cur().padre;
  // i ritocchi ripartono nello stesso strumento sulla nuova versione; le trasformazioni mostrano il risultato
  if (QUICK.has(tool)) reloader(true)?.();
  else
    setTimeout(() => {
      if (Stato.strumento === tool && docAttivo.S) {
        docAttivo.skipGuard = true;
        nav(VEDI);
      }
    }, 0);
  setTimeout(() => docAttivo.S && avvisaVersione(prima), 60);
}

export const SpazioLavoro = {
  dentro,
  menu,
  barra,
  monta,
  vedi,
  nuovaVersione,
  // al telefono il pannello di destra sta sotto il documento: «Opzioni» lo porta su
  pannello: ws => {
    pannello(ws, voceDi(corrente()));
    opzioni(ws, voceDi(corrente()));
  },
  // chiuso finché serve il posto (due documenti affiancati), senza che diventi una scelta
  pannelloPerOra,
  apriMenu,
  VEDI,
  _ids: idsMenu,
  // lavori in sottofondo e comandi (spazio-lavoro/sottofondo.js)
  condividi,
  usa,
  ridisegna,
  tornaA,
  annuncia,
  avvisaVersione,
  lavoroPronto,
  usaLavoro,
  segnaLavori: () => segnaLavori(menuEl),
};
