import { affianca, cambiaPagina } from './affiancati.js';
import { iconBtn, plural } from './avvio.js';
import { apriFoglioWord, misuraFoglio, riquadroFoglio } from './foglio-word.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { onLeave } from './navigazione.js';
import { OCR_QUALITY, makeOcrWorker } from './ocr-motore.js';
import { ocrDocument, ocrTodo } from './ocr-revisione.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-word-anteprima.css';
aggiungiStile(STILE_DEL_MODULO, 'app-word-anteprima');
/* «PDF in Word» prima di convertire: la pagina del PDF e, accanto, la stessa pagina nel documento Word. Non è un'imitazione:
   è il .docx di quella pagina (con le vicine), fatto dalla stessa conversione con le stesse scelte (ocrDocument) e disegnato da
   foglio-word.js. Le scansioni si leggono solo a richiesta, o da sole se la lettura anticipata le ha già lette. */
const TENUTE = 8; // pagine già pronte da tenere, per tornare indietro o rimettere una scelta senza aspettare

export function anteprimaWord({ doc, st, hasText, cache, sorgente }) {
  const testa = h('div', { class: 'xl-head' }),
    vista = h('div', { class: 'v-scroll', tabindex: '0', role: 'region', 'aria-label': 'Anteprima del documento Word' });
  const pronte = new Map(), // pagina e scelte → { riquadro, chiudi, nota }
    inCorso = new Map(); // la stessa pagina chiesta due volte si converte una volta sola
  let mostrata = 0, // la pagina che si guarda
    chiave = '', // quello che c'è a schermo
    turno = 0,
    motore = null,
    chiuso = false;
  const viewer = new Viewer(doc, {
    fit: 'width',
    onChange: p => {
      // anche a ogni cambio di misura: il foglio di Word resta grande come la pagina
      misura();
      if (p !== mostrata) mostra(p);
    },
  });
  const main = affianca(viewer, [testa, vista], ['textedit', 'Documento Word']);
  onLeave(() => {
    chiuso = true;
    viewer.destroy();
    pronte.forEach(x => x.chiudi());
    spegni();
  });
  const spegni = () => {
    motore?.w.then(w => w.terminate()).catch(() => {});
    motore = null;
    inCorso.clear(); // le conversioni a metà si fermano con il loro motore: chi richiede la pagina la rifà da capo
  };
  const foglio = () => vista.querySelector('.fw-foglio');
  function misura() {
    const f = foglio();
    if (f && viewer.vw) misuraFoglio(f, viewer.vw * viewer.cur);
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
      h('b', {}, `Pagina ${p}`, h('span', { class: 'xl-dove' }, ' in Word')),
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
  const motoreOcr = () => {
    const k = [...st.langs].sort().join() + st.quality;
    if (motore?.k !== k) {
      spegni();
      motore = { k, w: makeOcrWorker(st.langs, OCR_QUALITY[st.quality].dpi) };
      motore.w.catch(() => (motore = null));
    }
    return motore.w;
  };
  const daLeggere = async p => (await ocrTodo(doc, st, [p], hasText, true)).todo.length > 0;
  /* le pagine con il testo si convertono a tre a tre: intestazioni, piè di pagina, numeri e margini Word li ricava dalle
     pagine vicine. Una scansione da sola, per non leggerne altre */
  const vicine = async p => {
    const da = Math.max(1, Math.min(p, doc.numPages - 2)),
      altre = [];
    for (let i = da; i <= Math.min(doc.numPages, da + 2); i++) if (i === p || !(await daLeggere(i))) altre.push(i);
    return altre;
  };
  // il .docx della pagina p, con le scelte di adesso
  const converti = async (p, scansione, progress) => {
    const pages = scansione ? [p] : await vicine(p);
    const { docx } = await ocrDocument(scansione ? await sorgente() : doc, st, {
      wordMode: true,
      word: true,
      soloWord: true,
      checked: true,
      pages,
      hasText,
      cache,
      progress,
      getWorker: motoreOcr,
    });
    const f = await apriFoglioWord(docx),
      pagina = f.pagine[pages.indexOf(p)],
      n = q => pagina.querySelectorAll(q).length;
    return {
      riquadro: riquadroFoglio(pagina),
      chiudi: f.chiudi,
      alta: f.H,
      nota: [
        n('table') && plural(n('table'), 'tabella', 'tabelle'),
        n('img') && plural(n('img'), 'immagine', 'immagini'),
        scansione ? 'letta con l’OCR' : `carattere ${f.font}`,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  };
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
      onCancel: spegni,
    });
    mostra(p);
  };
  const nome = (p, scansione) =>
    JSON.stringify([p, st.wordFont, st.wordImages, st.wordImages && st.overlap, scansione && [st.quality, st.fix, st.auto, st.improve, [...st.langs]]]);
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
      if (scansione && !pronte.has(k) && !cache.letta(p, st)) return chiedi(p);
      // cambiando una scelta resta a schermo il foglio di prima finché non c'è quello nuovo
      if (nuova && !pronte.has(k)) {
        chiave = '';
        intesta(p, 'un momento…');
        avviso('Preparo la pagina in Word…');
      }
      vista.setAttribute('aria-busy', 'true');
      const x = await prepara(p, scansione);
      if (io !== turno || chiuso) return;
      chiave = k;
      vista.replaceChildren(x.riquadro);
      intesta(p, x.nota + (x.riquadro.firstChild.offsetHeight > x.alta + 4 ? ' · va oltre la pagina' : ''));
      if (nuova) vista.scrollTop = 0;
      misura();
    } catch (e) {
      if (io !== turno || chiuso) return;
      console.warn('anteprima di Word', e);
      chiave = '';
      intesta(p, 'anteprima non disponibile');
      avviso('Non riesco a mostrare questa pagina prima di convertire. Il documento Word si crea lo stesso.');
    } finally {
      if (io === turno) vista.removeAttribute('aria-busy');
    }
  }
  let attesa = 0;
  return {
    main,
    parti: () => requestAnimationFrame(() => viewer.render()),
    // le pagine migliorate sono cambiate: i fogli fatti prima non valgono più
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
