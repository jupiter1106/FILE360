/* Stati espliciti al posto di :has() (fase 3.4 della roadmap).
   Un selettore come `.tool:has(.docbar)` obbliga il browser a riguardare gli antenati a ogni cambiamento della pagina.
   Qui lo stesso fatto diventa un attributo: ogni elemento `.tool` che contiene `.docbar` porta `data-ha~="docbar"`, e il CSS
   scrive `.tool[data-ha~="docbar"]` (tools/build/css-has.py riscrive il CSS e questa tabella).
   Gli attributi si aggiornano in un MutationObserver: gira prima che la pagina si ridisegni, quindi nessun fotogramma
   mostra lo stato vecchio. Si guardano solo gli elementi aggiunti o tolti e le classi e `hidden` (i soli attributi da cui
   dipendono gli argomenti della tabella). */
// [nome dello stato, contenitori (selettore), argomento del :has]
// tabella:inizio
const TABELLA = [
  ['ad-rect', '.dz-wrap.with-pv', '.ad.rect'],
  ['ch', '.pa-wrap, .stage', '.ch'],
  ['cp-fatto-on', '.cp-card', '.cp-fatto.on'],
  ['docbar', '.tool', '.docbar'],
  ['ff-v', '.ff', '.ff-v'],
  ['figlio-ch', '.pa-main', '> .ch'],
  ['figlio-foot-mark-solo', '.site-foot', '> .foot-mark:only-child'],
  ['figlio-non-todo', '.ct-status', '> :not(.todo)'],
  ['figlio-pii-jump-non-hidden', '.ws-main.vw', '> .pii-jump:not([hidden])'],
  ['figlio-res-row-solo', '.res-list', '> .res-row:only-child'],
  ['figlio-seo', '.stage', '> .seo'],
  ['figlio-v-tools-in', '.v-tools-in', '> .v-tools-in'],
  ['help-btn', '.sec-t', '.help-btn'],
  ['home-left-wb-doc', '.home', '.home-left .wb-doc'],
  ['main-figlio-av', 'body', '#main > .av'],
  ['main-tool-ws', 'body', '#main .tool .ws'],
  ['main-tool-ws-v-float', 'body', '#main .tool .ws .v-float'],
  ['main-toolhead', 'body', '#main .toolhead'],
  ['mode-seg', '.v-bar, .v-tools', '.mode-seg'],
  ['orb-open', '.home', '.orb-open'],
  ['orb-work-wb-doc-orb-work-wb-head', '.home', '.orb-work .wb-doc,.orb-work .wb-head'],
  ['side-foot', 'body', '.side-foot'],
  ['sigc', '.ws', '.sigc'],
  ['tool-docbar', 'body', '.tool .docbar'],
  ['spazio-docbar', 'body', '.tool[data-spazio] .docbar'],
  ['tool-v-float', 'body', '.tool .v-float'],
  ['v-tools-in', '.v-tools', '.v-tools-in'],
  ['wb-doc', '.wb', '.wb-doc'],
  ['wb-head', '.wb', '.wb-head'],
  ['ws-ct-ws', '.tool', '.ws.ct-ws'],
];
// tabella:fine

// l'argomento di :has è relativo all'elemento (`> .seo`, `.orb-work .wb-doc` tutto dentro l'elemento): per querySelector
// si scrive da :scope, altrimenti `.orb-work` potrebbe stare anche fuori
const relativo = arg =>
  arg
    .split(/,(?![^()]*\))/)
    .map(p => ':scope ' + p.trim())
    .join(',');
const VOCI = TABELLA.map(([nome, dove, arg]) => ({ nome, dove, arg: relativo(arg) }));

// su <body> data-hb (tools/build/css-has.py): un cambio di data-ha fa riguardare ogni elemento nominato da regole [data-ha~=…]
function metti(el, nome, si) {
  const at = el === document.body ? 'data-hb' : 'data-ha',
    v = el.getAttribute(at) || '',
    ha = (' ' + v + ' ').includes(' ' + nome + ' ');
  if (ha === si) return;
  const nuovo = si
    ? v
      ? v + ' ' + nome
      : nome
    : v
        .split(' ')
        .filter(x => x && x !== nome)
        .join(' ');
  if (nuovo) el.setAttribute(at, nuovo);
  else el.removeAttribute(at);
}

export function aggiornaStati() {
  for (const v of VOCI) {
    for (const el of document.querySelectorAll(v.dove)) metti(el, v.nome, !!el.querySelector(v.arg));
    // chi porta lo stato ma non è più un contenitore (classe tolta): lo stato si toglie
    for (const el of document.querySelectorAll(`[data-ha~="${v.nome}"]`)) if (!el.matches(v.dove)) metti(el, v.nome, false);
  }
}

// una schermata intera che entra (home, strumento, pagina): gli stati si mettono subito, nello stesso momento in cui entra il
// suo contenuto. Il codice che la costruisce può chiedere misure prima che l'osservatore arrivi: lo stile calcolato in quel
// momento deve già essere quello giusto (le animazioni partite su uno stato provvisorio restavano sul processore principale)
export function montaConStati(el, ...figli) {
  mettiInMain(el, ...figli);
  // la home con l'orbita: classe b-orb su body al posto di «body:has(.orb-hero)» (valutazione del 17/12/2026, gruppo 3); un nome
  // diverso da .orb-home della pagina: cambiare su body una classe che c'è anche nella home ne ricalcolava tutto lo stile
  if (el.id === 'main') document.body.classList.toggle('b-orb', !!el.querySelector(':scope > .home.orb-home:not(.riposo)'));
  aggiornaStati();
}
// la home con l'orbita lasciata per un'altra schermata resta in #main, dopo di essa e nascosta (.riposo:
// content-visibility:hidden ne conserva stile e impaginazione): tornarci non la ricostruisce (showHome). Il riquadro del
// file si toglie (si rifà al ritorno), così le ricerche di .wb nella pagina non trovano quello nascosto
export function mettiInMain(el, ...figli) {
  const casa = el.id === 'main' && !figli.some(f => f?.classList?.contains('orb-home')) && el.querySelector(':scope > .home.orb-home');
  if (!casa) return el.replaceChildren(...figli);
  // le animazioni della home nascosta si fermano (non disegnate, il browser le farebbe girare sul processore principale)
  // (dal documento: getAnimations della home costringeva il browser a calcolare anche le scene che non si vedono)
  // Le transizioni si chiudono subito (il riquadro premuto, .apre, torna com'era): una transizione che gira nella home
  // nascosta non finisce mai e il browser rifaceva lo stile di tutte le animazioni a ogni fotogramma
  if (!casa.classList.contains('riposo')) {
    // la selezione lasciata dal tocco sul riquadro: quando il fuoco passava al titolo dello strumento il browser la
    // toglieva e ricalcolava tutta la home nascosta (circa 120 ms sul telefono lento)
    const sel = getSelection?.();
    if (sel?.rangeCount && casa.contains(sel.anchorNode)) sel.removeAllRanges();
    casa.querySelectorAll('.apre').forEach(x => x.classList.remove('apre'));
    // il riquadro toccato perde il passaggio del dito quando la home è già nascosta: la transizione che ne partiva non
    // finiva mai e il browser rifaceva lo stile di tutte le animazioni a ogni fotogramma (una regola su .riposo *
    // ricalcolerebbe invece tutta la home, all'andata e al ritorno)
    const tocco = casa.querySelector('.orb-bx:hover, .intent:hover, .wb-f:hover');
    casa.senza = tocco ? [tocco, ...tocco.querySelectorAll('*')] : [];
    casa.senza.forEach(x => (x.style.transition = 'none'));
    casa.ferme = document.getAnimations?.().filter(a => a.playState === 'running' && casa.contains(a.effect?.target));
  }
  // currentTime riscritto chiude subito la pausa (in attesa del fotogramma dopo, nella home che non si disegna, restava a metà)
  casa.ferme = casa.ferme?.filter(a => {
    if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) return (a.finish(), false);
    a.pause();
    a.currentTime = a.currentTime;
    return true;
  });
  casa.riposa?.();
  for (const c of [...el.childNodes]) if (c !== casa) c.remove();
  casa.before(...figli);
  if (casa.classList.contains('riposo')) return;
  casa.classList.add('riposo');
  casa.setAttribute('aria-hidden', 'true');
  casa.querySelector('.orb-work')?.replaceChildren();
}

// dopo un cambiamento si riguardano solo gli elementi toccati: gli antenati del punto cambiato (il loro :has può cambiare)
// e i contenitori dentro ciò che è entrato; non tutto il documento a ogni cambiamento
const CONTENITORI = [...new Set(VOCI.flatMap(v => v.dove.split(/\s*,\s*/)))].join(',');
function valuta(el) {
  for (const v of VOCI)
    if (el.matches(v.dove)) metti(el, v.nome, !!el.querySelector(v.arg));
    else metti(el, v.nome, false);
}
function cambiati(lista) {
  const da = new Set(),
    saliti = new Set();
  for (const m of lista) {
    for (let e = m.target.nodeType === 1 ? m.target : m.target.parentElement; e && !saliti.has(e); e = e.parentElement) {
      saliti.add(e);
      da.add(e);
    }
    for (const n of m.addedNodes) if (n.nodeType === 1) for (const c of [n, ...n.querySelectorAll(CONTENITORI)]) da.add(c);
  }
  for (const el of da) if (el.isConnected && (el.hasAttribute('data-ha') || el.matches(CONTENITORI))) valuta(el);
}

export function avviaStati() {
  aggiornaStati();
  new MutationObserver(cambiati).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'hidden'],
  });
}

// parte subito, quando il nucleo si carica: prima che la home e gli strumenti si disegnino
avviaStati();
