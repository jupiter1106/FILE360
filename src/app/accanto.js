import { affianca, cambiaPagina } from './affiancati.js';
import { iconBtn } from './avvio.js';
import { misuraFoglio } from './foglio-word.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { onLeave } from './navigazione.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-accanto.css';
aggiungiStile(STILE_DEL_MODULO, 'app-accanto');
/* La pagina del PDF e, accanto, la stessa pagina come verrà nel file da scaricare (PDF in Word, PDF in PowerPoint). Qui c'è
   quello che i due hanno in comune: le due pagine grandi uguali che scorrono insieme, le pagine già pronte, le scansioni lette
   solo a richiesta. Chi chiama dice come si converte una pagina:
   - tipo: { icona, nome, dove, errore }, le parole di quello strumento
   - daLeggere(p) → la pagina va letta con l'OCR; giaLetta(p) → è già stata letta, si mostra senza chiedere
   - nome(p, scansione) → le scelte che cambiano il risultato: a parità di nome si riusa il foglio già fatto
   - converti(p, scansione, progress) → { riquadro, chiudi, nota, alta, larga }: larga = quanto è più largo della pagina
   - spegni() → ferma il motore dell'OCR */
const TENUTE = 8; // pagine già pronte da tenere, per tornare indietro o rimettere una scelta senza aspettare

export function anteprimaAccanto({ doc, tipo, daLeggere, giaLetta, nome, converti, spegni }) {
  const testa = h('div', { class: 'xl-head' }),
    vista = h('div', { class: 'v-scroll', tabindex: '0', role: 'region', 'aria-label': 'Anteprima: ' + tipo.nome });
  const pronte = new Map(), // pagina e scelte → { riquadro, chiudi, nota }
    inCorso = new Map(); // la stessa pagina chiesta due volte si converte una volta sola
  let mostrata = 0, // la pagina che si guarda
    chiave = '', // quello che c'è a schermo
    turno = 0,
    larga = 1,
    chiuso = false;
  const viewer = new Viewer(doc, {
    fit: 'width',
    onChange: p => {
      // anche a ogni cambio di misura: il foglio resta grande come la pagina
      misura();
      if (p !== mostrata) mostra(p);
    },
  });
  const main = affianca(viewer, [testa, vista], [tipo.icona, tipo.nome]);
  onLeave(() => {
    chiuso = true;
    viewer.destroy();
    pronte.forEach(x => x.chiudi());
    ferma();
  });
  function ferma() {
    spegni();
    inCorso.clear(); // le conversioni a metà si fermano con il loro motore: chi richiede la pagina la rifà da capo
  }
  const foglio = () => vista.querySelector('.fw-foglio');
  function misura() {
    const f = foglio();
    if (f && viewer.vw) misuraFoglio(f, viewer.vw * viewer.cur * larga);
  }
  // le due pagine scorrono insieme
  const insieme = (a, b) =>
    a.addEventListener(
      'scroll',
      () => {
        if (a !== guida) return;
        const corsa = x => x.scrollHeight - x.clientHeight;
        b.scrollTop = (a.scrollTop / Math.max(1, corsa(a))) * corsa(b);
        b.scrollLeft = a.scrollLeft;
      },
      { passive: true },
    );
  let guida = viewer.scroll;
  for (const [a, b] of [
    [viewer.scroll, vista],
    [vista, viewer.scroll],
  ]) {
    for (const ev of ['pointerenter', 'pointerdown', 'focusin']) a.addEventListener(ev, () => (guida = a), { passive: true });
    insieme(a, b);
  }
  function intesta(p, nota) {
    testa.replaceChildren(
      h('b', {}, `Pagina ${p}`, h('span', { class: 'xl-dove' }, ' ' + tipo.dove)),
      h('span', { class: 'muted small xl-dove' }, ' · ' + nota),
      h(
        'span',
        { class: 'wa-zoom' },
        iconBtn('zoomout', 'Riduci', () => viewer.setZoom(viewer.cur / 1.25)),
        iconBtn('zoomin', 'Ingrandisci', () => viewer.setZoom(viewer.cur * 1.25)),
      ),
      cambiaPagina(viewer, p),
    );
  }
  const avviso = (...x) => vista.replaceChildren(h('div', { class: 'xl-empty wa-avviso' }, x));
  function chiedi(p) {
    if (chiave === 'chiedi' + p) return;
    chiave = 'chiedi' + p;
    intesta(p, 'scansione');
    avviso(
      h('p', {}, 'Questa pagina è una scansione: il testo si legge con l’OCR quando converti. Se vuoi vedere prima come viene, leggila adesso.'),
      h('button', { class: 'btn', onclick: () => leggi(p) }, ic('ocr', 16), 'Leggi questa pagina'),
    );
  }
  const leggi = async p => {
    await withBusy(`Lettura della pagina ${p}…`, () => prepara(p, true, (f, t) => Busy.set(f, t && t[0].toUpperCase() + t.slice(1))), {
      cancellable: true,
      onCancel: ferma,
    });
    mostra(p);
  };
  function prepara(p, scansione, progress = () => {}) {
    const k = nome(p, scansione);
    if (pronte.has(k)) return pronte.get(k);
    if (!inCorso.has(k)) {
      const lavoro = converti(p, scansione, progress)
        .then(x => tieni(k, x))
        .finally(() => inCorso.get(k) === lavoro && inCorso.delete(k));
      inCorso.set(k, lavoro);
    }
    return inCorso.get(k);
  }
  function tieni(k, x) {
    if (chiuso) return x.chiudi();
    pronte.set(k, x);
    for (const [vecchia, y] of pronte) {
      if (pronte.size <= TENUTE) break;
      if (vecchia === chiave) continue;
      y.chiudi();
      pronte.delete(vecchia);
    }
    return x;
  }
  async function mostra(p) {
    const io = ++turno,
      nuova = p !== mostrata;
    mostrata = p;
    try {
      const scansione = await daLeggere(p),
        k = nome(p, scansione);
      if (io !== turno || chiuso || k === chiave) return;
      if (scansione && !pronte.has(k) && !giaLetta(p)) return chiedi(p);
      // cambiando una scelta resta a schermo il foglio di prima finché non c'è quello nuovo
      if (nuova && !pronte.has(k)) {
        chiave = '';
        intesta(p, 'un momento…');
        avviso(`Preparo la pagina ${tipo.dove}…`);
      }
      vista.setAttribute('aria-busy', 'true');
      const x = await prepara(p, scansione);
      if (io !== turno || chiuso) return;
      chiave = k;
      larga = x.larga || 1;
      vista.replaceChildren(x.riquadro);
      intesta(p, x.nota + (x.riquadro.firstChild.offsetHeight > x.alta + 4 ? ' · va oltre la pagina' : ''));
      if (nuova) vista.scrollTop = 0;
      misura();
    } catch (e) {
      if (io !== turno || chiuso) return;
      console.warn('anteprima ' + tipo.dove, e);
      chiave = '';
      intesta(p, 'anteprima non disponibile');
      avviso('Non riesco a mostrare questa pagina prima di convertire. ' + tipo.errore);
    } finally {
      if (io === turno) vista.removeAttribute('aria-busy');
    }
  }
  let attesa = 0;
  return {
    main,
    ferma,
    parti: () => requestAnimationFrame(() => viewer.render()),
    // il documento di partenza è cambiato: i fogli fatti prima non valgono più
    dimentica() {
      pronte.forEach(x => x.chiudi());
      pronte.clear();
      chiave = '';
    },
    // una scelta è cambiata, o la lettura anticipata è andata avanti
    aggiorna() {
      clearTimeout(attesa);
      attesa = setTimeout(() => mostrata && !chiuso && mostra(mostrata), 120);
    },
  };
}
