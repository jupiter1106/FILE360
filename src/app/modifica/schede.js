import { siApre, toast } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
import { onLeave } from '../navigazione.js';
import { TABLET } from '../visore.js';
/* Modifica PDF: i gruppi di comandi della barra, a schede.
   Sul computer: una riga con annulla, strumenti e schede, una riga con i comandi della scheda scelta (come in Word).
   Su telefono e tablet (anche di traverso): una riga sola, tutta in vista, senza niente da scorrere di lato. Ogni scheda apre i suoi comandi
   sotto la riga: al massimo due tocchi per ognuno. Mentre si scrive con la tastiera aperta la riga le sta sopra. */
const NOME = {
  edittext: 'Modifica',
  select: 'Seleziona',
  text: 'Casella',
  crop: 'Ritaglia',
  rect: 'Forma',
  ellipse: 'Forma',
  line: 'Linea',
  arrow: 'Freccia',
  pen: 'Penna',
  hl: 'Evidenzia',
  white: 'Bianchetto',
};
const TIENI = 'file360.ribbonTab';

export function modificaSchede(md) {
  // la barra finita: gruppi «annulla», «strumenti» e poi Testo, Paragrafo, Inserisci, Trova
  function montaSchede() {
    const { rib } = md,
      [annulla, strumenti, ...altri] = [...rib.children],
      gruppi = [strumenti, ...altri],
      stretto = matchMedia('(max-width:980px),' + TABLET),
      minimo = matchMedia('(max-width:359px)');
    let cur = 1, // la scheda scelta sul computer
      su = -1; // quella aperta sul telefono
    try {
      cur += Math.min(altri.length - 1, +(localStorage.getItem(TIENI) || 0) || 0);
    } catch {}
    const nome = h('span', {}, NOME.edittext),
      icona = h('i', {}, ic('textedit', 20));
    const scheda = (i, icn, ...dentro) =>
      h('button', { type: 'button', class: 'rbtab', onmousedown: md.keep, onclick: () => pick(i) }, icn && ic(icn, 20), ...dentro);
    const schede = [
      scheda(0, null, icona, nome),
      scheda(1, 'aacase', h('span', {}, 'Testo')),
      scheda(2, 'aleft', h('span', {}, 'Paragrafo')),
      scheda(3, 'plus', h('span', {}, 'Inserisci')),
      scheda(4, 'more', h('span', {})),
    ];
    schede[0].classList.add('rb-uso');
    const tabs = h('div', { class: 'rbtabs', 'aria-label': 'Gruppi di comandi' }, schede);

    function mostra() {
      const tel = stretto.matches,
        qui = tel ? su : cur;
      tabs.setAttribute('role', tel ? 'group' : 'tablist');
      schede[4].lastChild.textContent = tel ? 'Altro' : 'Trova';
      schede.forEach((b, i) => {
        b.classList.toggle('on', i === qui);
        if (tel) {
          b.removeAttribute('role');
          b.removeAttribute('aria-selected');
          b.setAttribute('aria-expanded', String(i === qui));
          b.tabIndex = 0;
        } else {
          b.setAttribute('role', 'tab');
          b.removeAttribute('aria-expanded');
          b.setAttribute('aria-selected', String(i === qui));
          b.tabIndex = i === qui ? 0 : -1;
        }
      });
      gruppi.forEach((g, i) => {
        g.classList.toggle('on', i === qui);
        if (i) tel ? g.removeAttribute('role') : g.setAttribute('role', 'tabpanel');
      });
      sopraTastiera();
    }
    function pick(i) {
      if (stretto.matches) {
        su = su === i ? -1 : i;
        if (su >= 0) siApre(chiudi, () => su >= 0 && rib.isConnected);
      } else {
        cur = i;
        try {
          localStorage.setItem(TIENI, String(i - 1));
        } catch {}
      }
      mostra();
    }
    const chiudi = () => {
      if (su < 0) return;
      su = -1;
      mostra();
    };
    tabs.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      if (stretto.matches) return schede[(schede.indexOf(document.activeElement) + d + schede.length) % schede.length].focus();
      pick(((cur - 1 + d + altri.length) % altri.length) + 1);
      schede[cur].focus();
    });
    // scelto uno strumento o una cosa da inserire serve la pagina; con Testo e Paragrafo si continua a dare comandi
    // (le istruzioni stanno fra le opzioni, più in basso: qui si vedono un momento, quando si prende uno strumento)
    for (const i of [0, 3, 4])
      gruppi[i].addEventListener('click', e => {
        if (!stretto.matches || !e.target.closest('.rb')) return;
        chiudi();
        if (e.target.closest('[data-mode]') && md.mode !== 'edittext') toast(md.propsEl.querySelector('.hint').textContent.replace(/^Clicca/, 'Tocca'));
      });
    altri.forEach(g => g.classList.add('rg-tab'));
    strumenti.classList.add('rg-uso');
    annulla.after(tabs);
    rib.classList.add('tabbed');

    // «Ripristina tutto» si usa poco: sul telefono sta in «Altro», e sui più stretti anche «Ripeti»
    const inAltro = altri[altri.length - 1].firstElementChild,
      riga = annulla.firstElementChild;
    function posto() {
      (stretto.matches ? inAltro : riga).append(md.resetAllBtn);
      if (minimo.matches) inAltro.prepend(md.redoBtn);
      else md.undoBtn.after(md.redoBtn);
      (stretto.matches ? tabs : annulla).after(strumenti); // sul telefono si apre sotto le schede, come gli altri gruppi
      mostra();
    }

    /* ---------- con la tastiera del telefono aperta ---------- */
    const vv = window.visualViewport;
    let sopra = false,
      scorsa = 0; // quanto si è spostata tutta la schermata per far vedere il testo: si rimette a posto chiudendo la tastiera
    function sopraTastiera() {
      const barra = md.viewer?.bar;
      if (!barra) return;
      const ora = !!(vv && md.editing && stretto.matches && vv.scale === 1 && innerHeight - vv.height > 120);
      if (ora !== sopra) {
        const s = md.viewer.scroll,
          su0 = s.getBoundingClientRect().top;
        sopra = ora;
        barra.toggleAttribute('data-tasti', ora);
        s.scrollTop += s.getBoundingClientRect().top - su0; // la riga ha lasciato (o ripreso) il suo posto: la pagina sta ferma
        if (!ora) {
          barra.style.bottom = '';
          scrollBy(0, -scorsa);
          scorsa = 0;
        }
      }
      if (!ora) return;
      barra.style.bottom = Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px';
      inVista(barra.getBoundingClientRect().top - 10);
    }
    // il testo che si scrive resta fra l'alto dello schermo e la barra: tutto se ci sta, sennò la riga del cursore
    function inVista(fondo) {
      const { el } = md.editing,
        sel = getSelection(),
        cima = vv.offsetTop + 10;
      let r = el.getBoundingClientRect();
      if (r.height > fondo - cima && sel.rangeCount && el.contains(sel.anchorNode)) {
        const c = sel.getRangeAt(0).getBoundingClientRect();
        if (c.height) r = c;
      }
      const giu = r.bottom > fondo ? Math.min(r.bottom - fondo, r.top - cima) : r.top < cima ? r.top - cima : 0;
      if (Math.abs(giu) < 2) return;
      const s = md.viewer.scroll,
        s0 = s.scrollTop,
        y0 = scrollY;
      s.scrollTop += giu;
      scrollBy(0, giu - (s.scrollTop - s0));
      scorsa += scrollY - y0;
    }

    // lo strumento in uso, sempre scritto sulla prima scheda (lo chiama updateRibbon, anche mentre si scrive)
    let uso = '';
    md.schedaInUso = () => {
      if (uso !== md.mode) {
        uso = md.mode;
        nome.textContent = NOME[uso];
        icona.replaceChildren(md.toolBtns[uso].querySelector('svg').cloneNode(true));
        schede[0].setAttribute('aria-label', `${NOME[uso]}: strumento in uso, tocca per cambiarlo`);
      }
      sopraTastiera();
    };
    // con una casella di testo in mano servono i comandi del carattere: se la barra è su Inserisci o Trova, torna su Testo
    md.rbText = () => {
      if (!stretto.matches && cur > 2) pick(1);
    };
    const alCambio = [
      [stretto, 'change', posto],
      [minimo, 'change', posto],
      [vv, 'resize', sopraTastiera],
      [vv, 'scroll', sopraTastiera],
    ];
    alCambio.forEach(([t, ev, f]) => t?.addEventListener(ev, f));
    onLeave(() => alCambio.forEach(([t, ev, f]) => t?.removeEventListener(ev, f)));
    posto();
  }
  Object.assign(md, { montaSchede });
}
