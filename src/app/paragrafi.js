import { aggiungiStile, h } from './fondamenta.js';
import STILE_DEL_MODULO from '../stile/moduli/app-paragrafi.css';
aggiungiStile(STILE_DEL_MODULO, 'app-paragrafi');
/* I paragrafi della pagina scelti con la tastiera (Modifica, Commenti, Oscura, Evidenzia e raccogli)
   Sopra la pagina c'è un pulsante invisibile per ogni paragrafo, che si vede solo quando ha il fuoco e non prende mai i clic.
   Per il tasto Tab la pagina è una tappa sola: dentro si va con le frecce (dall'ultimo paragrafo alla pagina dopo), con Inizio
   e Fine, con PagSu e PagGiù; Invio fa quello che fa lo strumento. I lettori di schermo li leggono tutti, con il loro testo. */

/* righe di testo in ordine di lettura ({ q: [x0, y0, x1, y1], t, corpo?, celle?: con spazi da tabella, … }) → paragrafi { q, t, righe }. Si va a capo di paragrafo dove
   lo spazio si allarga, cambia la grandezza o la colonna, comincia un punto elenco o la riga prima finisce molto corta */
const INIZIO = /^([•·▪●○◦‣–—-]|\(?\d{1,3}(\.\d+)*[.)]|\(?[a-z][.)]|art(icolo|\.)\s*\d)/i;
const corpo = r => r.corpo || (r.q[3] - r.q[1]) / 1.25;
export function inParagrafi(righe) {
  const out = [];
  let p = null,
    prima = null;
  for (const r of righe) {
    if (!r.t.trim()) continue;
    const em = corpo(r),
      passo = p && r.q[3] - prima.q[3], // da una riga all'altra
      stessaRiga = p && Math.abs(passo) < em * 0.5,
      larga = p && Math.max(p.q[2], r.q[2]),
      corta = n => prima.q[2] < larga - em * n;
    const segue =
      p &&
      (stessaRiga
        ? r.q[0] - prima.q[2] < em * 5 && r.q[0] >= prima.q[2] - 2
        : passo > 0 &&
          passo < (p.passo ? p.passo + em * 0.2 : em * 1.6) &&
          Math.abs(em - corpo(prima)) < em * 0.16 &&
          r.q[0] < p.q[2] &&
          r.q[2] > p.q[0] &&
          !r.celle && // una riga di tabella sta da sola (la sua seconda riga, senza celle, va con lei)
          !INIZIO.test(r.t) &&
          !(/[.:;!?»]$/.test(prima.t) && corta(4)) &&
          !(/^[\p{Lu}\d«"“]/u.test(r.t) && !prima.celle && corta(6)) &&
          !(p.righe.length > 1 && !prima.celle && prima.q[2] < p.q[2] - (p.q[2] - p.q[0]) * 0.3));
    if (segue) {
      p.q = [Math.min(p.q[0], r.q[0]), Math.min(p.q[1], r.q[1]), Math.max(p.q[2], r.q[2]), Math.max(p.q[3], r.q[3])];
      if (!stessaRiga) p.passo ||= passo;
      p.t += ' ' + r.t;
      p.righe.push(r);
    } else out.push((p = { q: [...r.q], t: r.t, righe: [r] }));
    prima = r;
  }
  return out;
}

/* riquadri { q, gruppo? } nell'ordine in cui si leggono: dall'alto in basso, ma una colonna di testo intera prima di quella alla sua
   destra (due colonne: larghe almeno un quarto della pagina, senza un titolo in mezzo che le copra tutte e due). Le celle di
   una tabella (stesso gruppo) restano insieme, riga per riga */
export function ordineDiLettura(lista, larga) {
  const unita = [],
    gruppi = new Map();
  for (const x of [...lista].sort((a, b) => (Math.abs(a.q[1] - b.q[1]) < 3 ? a.q[0] - b.q[0] : a.q[1] - b.q[1]))) {
    const g = x.gruppo != null && gruppi.get(x.gruppo);
    if (g) {
      g.v.push(x);
      g.q = [Math.min(g.q[0], x.q[0]), Math.min(g.q[1], x.q[1]), Math.max(g.q[2], x.q[2]), Math.max(g.q[3], x.q[3])];
      continue;
    }
    const u = { q: x.q, v: [x] };
    if (x.gruppo != null) gruppi.set(x.gruppo, u);
    unita.push(u);
  }
  const colonna = u => u.q[2] - u.q[0] > larga * 0.25,
    sopra = (a, b) => a.q[0] < b.q[2] - 2 && a.q[2] > b.q[0] + 2 && a.q[1] < b.q[1],
    aSinistra = (a, b) =>
      a.q[2] <= b.q[0] + 2 &&
      colonna(a) &&
      colonna(b) &&
      !unita.some(c => c.q[0] < a.q[2] - 2 && c.q[2] > b.q[0] + 2 && c.q[1] > Math.min(a.q[1], b.q[1]) && c.q[1] < Math.max(a.q[1], b.q[1]));
  if (!unita.some(a => unita.some(b => aSinistra(a, b)))) return unita.flatMap(u => u.v);
  const resta = [...unita],
    out = [];
  while (resta.length) {
    const i = resta.findIndex(b => !resta.some(a => a !== b && (sopra(a, b) || aSinistra(a, b))));
    out.push(...resta.splice(Math.max(0, i), 1)[0].v);
  }
  return out;
}

/* leggi(): i paragrafi della pagina che si guarda [{ id, q, t, nome?, scelto? }] in punti, o null se non sono ancora pronti
   fa: che cosa fa Invio («modifica») · invio(paragrafo, tasto) · canc(paragrafo) se Canc fa qualcosa · su(paragrafo) quando ci si arriva
   Rende { disegna(), vai(id) }: da chiamare a ogni ridisegno, e per tornare su un paragrafo dopo averci lavorato */
export function paragrafiConTasti(viewer, { leggi, fa, invio, canc = null, su = null, classe = '' }) {
  const strato = h('div', { class: 'pg-strato', role: 'group' }),
    tasti = new Map(); // id → pulsante
  let lista = [],
    qui = 0,
    pagina = 0,
    attesa = 0,
    arriva = null; // girando pagina con le frecce: dove andare appena la pagina nuova è pronta (0 o -1)
  viewer.pageEl.append(strato);
  const metti = (b, k, v) => v !== b.getAttribute(k) && (v == null ? b.removeAttribute(k) : b.setAttribute(k, v));
  function ora() {
    clearTimeout(attesa);
    attesa = 0;
    if (viewer.morto || !viewer.vw) return;
    const dentro = strato.contains(document.activeElement);
    if (pagina !== viewer.page) {
      pagina = viewer.page;
      qui = 0;
    }
    const nuovi = leggi();
    lista = nuovi || [];
    const verbo = typeof fa === 'function' ? fa() : fa;
    metti(strato, 'aria-label', `Paragrafi della pagina ${pagina}: frecce per scegliere, Invio per: ${verbo}`);
    strato.style.setProperty('--fa', `"↑ ↓ scegli · Invio: ${verbo}"`);
    qui = Math.max(0, Math.min(qui, lista.length - 1));
    const bb = lista.map((x, i) => {
      let b = tasti.get(x.id);
      if (!b) tasti.set(x.id, (b = h('button', { type: 'button', class: ('pg-par ' + classe).trim() })));
      const [x0, y0, x1, y1] = x.q,
        pc = (v, n) => ((v / n) * 100).toFixed(3) + '%';
      metti(b, 'style', `left:${pc(x0 - 2, viewer.vw)};top:${pc(y0 - 1, viewer.vh)};width:${pc(x1 - x0 + 4, viewer.vw)};height:${pc(y1 - y0 + 2, viewer.vh)}`);
      metti(b, 'aria-label', `${x.nome || 'Paragrafo'}: ${x.t.length > 120 ? x.t.slice(0, 120).replace(/\s+\S*$/, '') + '…' : x.t}`);
      metti(b, 'aria-pressed', x.scelto == null ? null : String(x.scelto));
      metti(b, 'tabindex', i === qui ? '0' : '-1');
      return b;
    });
    const vive = new Set(lista.map(x => x.id));
    for (const k of tasti.keys()) if (!vive.has(k)) tasti.delete(k);
    if (bb.length !== strato.children.length || bb.some((b, i) => b !== strato.children[i])) strato.replaceChildren(...bb);
    if (arriva != null && nuovi) {
      // (il fuoco, intanto, aspettava sulla pagina: se è andato altrove non si riprende)
      const torna = [viewer.scroll, document.body].includes(document.activeElement);
      qui = arriva < 0 ? Math.max(0, lista.length - 1) : 0;
      arriva = null;
      if (torna) fuoco(qui);
    } else if (dentro && !strato.contains(document.activeElement)) lista.length ? fuoco(qui) : viewer.scroll.focus({ preventScroll: true });
  }
  // il disegno della pagina non aspetta: i pulsanti si aggiornano subito dopo
  const disegna = () => (attesa ||= setTimeout(ora, 60));
  function fuoco(i) {
    const b = strato.children[i];
    if (!b) return;
    strato.children[qui]?.setAttribute('tabindex', '-1');
    qui = i;
    b.setAttribute('tabindex', '0');
    b.focus({ preventScroll: true });
    b.scrollIntoView({ block: 'nearest' });
    su?.(lista[i]);
  }
  function gira(n, dove) {
    if (n < 1 || n > viewer.doc.numPages) return;
    arriva = dove;
    viewer.scroll.focus({ preventScroll: true });
    viewer.go(n);
    disegna();
  }
  strato.addEventListener('keydown', e => {
    const k = e.key,
      n = lista.length;
    if (e.ctrlKey || e.metaKey || e.altKey || !n) return;
    const a = { ArrowDown: qui + 1, ArrowRight: qui + 1, ArrowUp: qui - 1, ArrowLeft: qui - 1, Home: 0, End: n - 1 }[k];
    if (a != null && !e.shiftKey) {
      if (a < 0) gira(viewer.page - 1, -1);
      else if (a >= n) gira(viewer.page + 1, 0);
      else fuoco(a);
    } else if (k === 'PageDown' || k === 'PageUp') gira(viewer.page + (k === 'PageDown' ? 1 : -1), 0);
    else if ((k === 'Delete' || k === 'Backspace') && canc) canc(lista[qui]);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  // Invio e Spazio, o il comando «clic» di un lettore di schermo
  strato.addEventListener('click', e => {
    const i = [...strato.children].indexOf(e.target);
    if (i < 0) return;
    qui = i;
    strato.dataset.usato = '';
    invio(lista[i], e);
  });
  strato.addEventListener('focusin', e => {
    const i = [...strato.children].indexOf(e.target);
    if (i >= 0 && i !== qui) fuoco(i);
  });
  return {
    disegna,
    vai(id) {
      ora();
      const i = lista.findIndex(x => x.id === id);
      if (lista.length) fuoco(i < 0 ? qui : i);
    },
  };
}
