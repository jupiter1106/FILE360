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
  ['figlio-wb-figlio-wb-doc', '.home', '> .wb > .wb-doc'],
  ['help-btn', '.sec-t', '.help-btn'],
  ['home-left-wb-doc', '.home', '.home-left .wb-doc'],
  ['main-figlio-av', 'body', '#main > .av'],
  ['main-tool-ws', 'body', '#main .tool .ws'],
  ['main-tool-ws-v-float', 'body', '#main .tool .ws .v-float'],
  ['main-toolhead', 'body', '#main .toolhead'],
  ['mode-seg', '.v-bar, .v-tools', '.mode-seg'],
  ['orb-open', '.home', '.orb-open'],
  ['orb-work-wb-doc-orb-work-wb-head', '.home', '.orb-work .wb-doc,.orb-work .wb-head'],
  ['res-cmp', '.res-main-row', '.res-cmp'],
  ['side-foot', 'body', '.side-foot'],
  ['sigc', '.ws', '.sigc'],
  ['tool-docbar', 'body', '.tool .docbar'],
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

function metti(el, nome, si) {
  const v = el.getAttribute('data-ha') || '',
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
  if (nuovo) el.setAttribute('data-ha', nuovo);
  else el.removeAttribute('data-ha');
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
  el.replaceChildren(...figli);
  // la home con l'orbita: classe su body al posto di «body:has(.orb-hero)» (valutazione del 17/12/2026, gruppo 3)
  if (el.id === 'main') document.body.classList.toggle('orb-home', !!el.querySelector(':scope > .home.orb-home'));
  aggiornaStati();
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
