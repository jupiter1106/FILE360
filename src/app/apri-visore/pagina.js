import { TIPI, ext, items, mostra, prepara, togli, visore } from '../apri-visore.js';
import { passoZoom, setZoom } from './contenuti.js';
import { apriLato, chiudiVista, compatibili, disegnaLato, disegnaVista, salvaPos, usa } from './lavora.js';
import { OPEN_MODALS, Stato, download, fmtSize, iconBtn, plural, renderPageCanvas, stripExt } from '../avvio.js';
import { Flow } from '../documento-attivo.js';
import { Errors } from '../errori.js';
import { $, IS_TOUCH, h, ic } from '../fondamenta.js';
import { markRail } from '../home.js';
import { Busy, withBusy } from '../lavori.js';
import { pdfDocument } from '../librerie.js';
import { nav, onLeave, runCleanups } from '../navigazione.js';
import { TOOLS } from '../strumenti-elenco.js';
/* Apri con file360: la pagina del visore, la barra, la galleria e la stampa */
/* ---------- la pagina del visore ---------- */
export let barra = null,
  corpo = null,
  latoEl = null,
  scegli = null;

export function pagina() {
  runCleanups();
  Stato.gen++;
  Stato.strumento = null;
  Stato.soggetto = '';
  Stato.input = [];
  markRail('');
  Flow.onOpen(null);
  const main = $('#main');
  visore.gen++;
  scegli = h('input', {
    type: 'file',
    multiple: true,
    hidden: true,
    onchange: () => {
      const f = [...scegli.files];
      scegli.value = '';
      if (f.length) mostra(f, { aggiungi: true });
    },
  });
  barra = h('header', { class: 'av-bar', 'aria-label': 'Il file aperto' });
  const box = h('div', { class: 'av-vista', tabIndex: -1 });
  latoEl = h('aside', { class: 'av-lato', 'aria-label': 'Lavora sul file', hidden: !visore.lato });
  corpo = h('div', { class: 'av-corpo' }, box, latoEl);
  const root = h('div', { class: 'av' + (visore.lato ? ' lato' : '') }, barra, corpo, scegli);
  main.replaceChildren(root);
  main.scrollTop = 0;
  root.addEventListener('dragover', e => {
    if ([...(e.dataTransfer?.types || [])].includes('Files')) {
      e.preventDefault();
      root.classList.add('over');
    }
  });
  root.addEventListener('dragleave', e => {
    if (!root.contains(e.relatedTarget)) root.classList.remove('over');
  });
  root.addEventListener('drop', e => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    root.classList.remove('over');
    mostra([...e.dataTransfer.files], { aggiungi: true });
  });
  const tasti = e => {
    if (e.key === 'Escape' && visore.lato && !OPEN_MODALS.size) {
      apriLato(false);
      return;
    }
    // Ctrl+P stampa il file, non la pagina di file360 che lo mostra
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p' && visore.V && stampabile(visore.V.it) && !OPEN_MODALS.size) {
      e.preventDefault();
      stampa(visore.V.it);
      return;
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey || !visore.V || !(visore.V.it.pdf || visore.V.it.foto)) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      passoZoom(1);
    } else if (e.key === '-') {
      e.preventDefault();
      passoZoom(-1);
    } else if (e.key === '0') {
      e.preventDefault();
      setZoom(1);
    }
  };
  const rotella = e => {
    if (!(e.ctrlKey || e.metaKey) || !visore.V || !(visore.V.it.pdf || visore.V.it.foto) || !box.contains(e.target)) return;
    e.preventDefault();
    passoZoom(e.deltaY < 0 ? 1 : -1);
  };
  document.addEventListener('keydown', tasti);
  document.addEventListener('wheel', rotella, { passive: false });
  const mia = barra;
  onLeave(() => {
    document.removeEventListener('keydown', tasti);
    document.removeEventListener('wheel', rotella);
    if (barra !== mia) return;
    salvaPos();
    chiudiVista();
    visore.insOff?.();
    visore.insOff = null;
    visore.gen++;
    barra = corpo = latoEl = null;
  });
  if (!items.length) {
    visore.V = null;
    box.replaceChildren(h('div', { class: 'av-stato' }, h('span', { class: 'av-spin', 'aria-hidden': 'true' }), h('p', {}, 'Apro il file…')));
    aggiornaBarra();
    return;
  }
  if (visore.tutti && items.length > 1) {
    visore.V = null;
    document.title = plural(items.length, 'file', 'file') + ' · file360';
    aggiornaBarra();
    galleria(box);
    return;
  }
  const it = items[visore.cur];
  document.title = it.file.name + ' · file360';
  visore.V = { it, box, root };
  aggiornaBarra();
  disegnaVista();
  if (visore.lato) disegnaLato();
  prepara(it);
}

function scegliFile(i) {
  if (visore.tutti && items[i]) {
    salvaPos();
    visore.tutti = false;
    visore.cur = i;
    pagina();
    return;
  }
  if (i === visore.cur || !items[i]) return;
  salvaPos();
  visore.cur = i;
  visore.lato && latoEl && (latoEl.hidden = false);
  pagina();
}

/* ---------- la barra: che cos'è, zoom, suggerimenti, «Lavora sul file» ---------- */
export function aggiornaBarra() {
  if (!barra || !barra.isConnected) return;
  const it = items[visore.cur];
  if (!it) {
    barra.replaceChildren(
      h(
        'div',
        { class: 'av-r1' },
        iconBtn('back', 'Home', () => nav('')),
        h('div', { class: 'av-tt' }, h('h1', {}, 'Apri con file360')),
      ),
    );
    return;
  }
  const schede = () =>
    items.length > 1
      ? h(
          'nav',
          { class: 'av-tabs', 'aria-label': 'File aperti' },
          h(
            'div',
            { class: 'av-tab av-tab-tutti' + (visore.tutti ? ' on' : '') },
            h(
              'button',
              {
                type: 'button',
                class: 'av-tb',
                'aria-current': visore.tutti ? 'true' : null,
                title: 'Le anteprime di tutti i file',
                onclick: () => {
                  if (!visore.tutti) {
                    salvaPos();
                    visore.tutti = true;
                    pagina();
                  }
                },
              },
              ic('grid', 14),
              `Tutti (${items.length})`,
            ),
          ),
          items.map((x, i) =>
            h(
              'div',
              { class: 'av-tab' + (!visore.tutti && i === visore.cur ? ' on' : '') },
              h(
                'button',
                {
                  type: 'button',
                  class: 'av-tb',
                  'aria-current': !visore.tutti && i === visore.cur ? 'true' : null,
                  title: x.file.name,
                  onclick: () => scegliFile(i),
                },
                h('i', { class: 'av-dot', style: { background: (TIPI[x.tipo || 'altro'] || TIPI.altro)[1] }, 'aria-hidden': 'true' }),
                x.file.name,
              ),
              iconBtn('x', 'Chiudi ' + x.file.name, () => togli(i), 'icon-btn av-tx'),
            ),
          ),
        )
      : null;
  if (visore.tutti && items.length > 1) {
    // la galleria: quanti file e di che tipo, e le funzioni che lavorano con tutti insieme
    const conta = new Map();
    for (const x of items) {
      const l = x.stato === 'attesa' ? null : (TIPI[x.tipo || 'altro'] || TIPI.altro)[0];
      if (l) conta.set(l, (conta.get(l) || 0) + 1);
    }
    const pag = items.reduce((n, x) => n + (x.pagine || 0), 0);
    const meta = [
      [...conta].map(([l, n]) => `${n} ${l}`).join(', '),
      pag ? plural(pag, 'pagina', 'pagine') + ' in tutto' : null,
      fmtSize(items.reduce((n, x) => n + x.file.size, 0)),
    ]
      .filter(Boolean)
      .join(' · ');
    const sugT = (() => {
      try {
        return Flow.suggest(items.map(x => x.file))
          .filter(id => TOOLS[id]?.multiple)
          .slice(0, 3);
      } catch {
        return [];
      }
    })();
    barra.replaceChildren(
      h(
        'div',
        { class: 'av-r1' },
        iconBtn('back', 'Home', () => nav('')),
        h('i', { class: 'wb-ext', style: { background: 'var(--accent)' }, 'aria-hidden': 'true' }, items.length),
        h('div', { class: 'av-tt' }, h('h1', {}, plural(items.length, 'file aperto', 'file aperti')), h('span', { class: 'av-meta' }, meta)),
        sugT.length
          ? h(
              'div',
              { class: 'av-sug av-sug-tutti' },
              sugT.map(id =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn sm ' + (id === sugT[0] ? 'primary' : 'ghost av-sg'),
                    style: { '--hue': TOOLS[id].hue },
                    title: TOOLS[id].desc,
                    onclick: () => usa(id, true),
                  },
                  ic(TOOLS[id].icon, 15),
                  (TOOLS[id].short || TOOLS[id].title) + ' tutti',
                ),
              ),
            )
          : null,
      ),
      schede(),
    );
    const b0 = barra;
    requestAnimationFrame(() => {
      if (b0.isConnected) b0.parentElement.style.setProperty('--av-bar', b0.offsetHeight + 'px');
    });
    return;
  }
  const [lab, col] = TIPI[it.tipo || 'altro'] || TIPI.altro;
  const f = it.file,
    e = (ext(f) || '?').toUpperCase().slice(0, 4);
  const meta = [
    it.dentro ? 'File firmato · ' + (TIPI[it.tipo]?.[0] || 'File') : lab,
    it.pagine ? plural(it.pagine, 'pagina', 'pagine') : null,
    it.voci ? plural(it.voci.length, 'file', 'file') : null,
    fmtSize(f.size),
    it.conv || null,
  ]
    .filter(Boolean)
    .join(' · ');
  const vedi = !!(visore.V && visore.V.it === it && (it.pdf || it.foto) && it.stato === 'pronto');
  const zoomEl = vedi
    ? h(
        'div',
        { class: 'av-zoom', role: 'group', 'aria-label': 'Ingrandimento' },
        iconBtn('minus', 'Riduci (Ctrl −)', () => passoZoom(-1)),
        h('button', { type: 'button', class: 'av-zl', title: 'Adatta alla larghezza (Ctrl 0)', onclick: () => setZoom(1) }, percento()),
        iconBtn('plus', 'Ingrandisci (Ctrl +)', () => passoZoom(1)),
      )
    : null;
  // un file che non è un PDF (Word, XML, bilancio XBRL, fattura, testo…) si vede già convertito: si salva come PDF con un clic
  const scarica =
    it.pdf && (it.conv || it.dentro)
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn sm ghost av-dl',
            title: 'Salva sul dispositivo il PDF che vedi',
            onclick: () => download(it.pdf, it.pdfNome || stripExt((it.dentro || f).name) + '.pdf'),
          },
          ic('download', 15),
          h('span', { class: 'av-l' }, 'Salva come PDF'),
        )
      : null;
  const stampaB = stampabile(it)
    ? h(
        'button',
        { type: 'button', class: 'btn sm ghost av-dl av-pr', title: 'Stampa (Ctrl+P)', onclick: () => stampa(it) },
        ic('print', 15),
        h('span', { class: 'av-l' }, 'Stampa'),
      )
    : null;
  const sug = suggeriti(it)
    .slice(0, 3)
    .map(id =>
      h(
        'button',
        { type: 'button', class: 'btn sm ghost av-sg', style: { '--hue': TOOLS[id].hue }, title: TOOLS[id].desc, onclick: () => usa(id) },
        ic(TOOLS[id].icon, 15),
        TOOLS[id].short || TOOLS[id].title,
      ),
    );
  const lav = h(
    'button',
    { type: 'button', class: 'btn sm primary av-lav', 'aria-expanded': String(visore.lato), 'aria-controls': 'av-lato', onclick: () => apriLato(!visore.lato) },
    ic('wand', 15),
    h('span', { class: 'av-l' }, 'Lavora sul file'),
  );
  barra.replaceChildren(
    h(
      'div',
      { class: 'av-r1' },
      iconBtn('back', 'Home', () => nav('')),
      h('i', { class: 'wb-ext', style: { background: col }, 'aria-hidden': 'true' }, e),
      h(
        'div',
        { class: 'av-tt' },
        h('h1', { title: f.name }, f.name),
        h('span', { class: 'av-meta' }, meta, h('span', { class: 'av-pn' }, visore.V?.pn || '')),
      ),
      zoomEl,
      stampaB,
      scarica,
      sug.length ? h('div', { class: 'av-sug' }, sug) : null,
      lav,
    ),
    schede(),
  );
  // l'altezza della barra: le pagine raggiunte con un salto e il pannello laterale si fermano sotto di lei
  const b = barra;
  requestAnimationFrame(() => {
    if (b.isConnected) b.parentElement.style.setProperty('--av-bar', b.offsetHeight + 'px');
  });
}

/* ---------- galleria: le anteprime di tutti i file aperti ----------
     Una griglia che si scorre: per ogni file la prima pagina (o la foto), il nome, il tipo e le pagine; un clic lo apre.
     Le anteprime si disegnano solo quando entrano nello schermo, due alla volta, così anche cento PDF scorrono fluidi. */
export let G = null;

function galleria(box) {
  G?.chiudi();
  const carte = new Map(),
    coda = [],
    io = new IntersectionObserver(
      es => {
        for (const e of es)
          if (e.isIntersecting) {
            const it = e.target._it;
            io.unobserve(e.target);
            metti(it);
          }
      },
      { rootMargin: '400px 0px' },
    );
  let attivi = 0,
    chiuso = false;
  const metti = it => {
    if (!coda.includes(it)) coda.push(it);
    avanti();
  };
  const avanti = () => {
    while (attivi < 2 && coda.length) {
      const it = coda.shift();
      attivi++;
      disegnaMini(it).finally(() => {
        attivi--;
        avanti();
      });
    }
  };
  async function disegnaMini(it) {
    const c = carte.get(it);
    if (!c || chiuso) return;
    if (it.stato === 'attesa' || it.stato === 'lavoro') {
      await prepara(it);
    }
    if (chiuso || !c.isConnected) return;
    const t = c.querySelector('.av-gt');
    if (t.dataset.ok) return;
    if (it.foto?.length) {
      t.replaceChildren(h('img', { src: it.foto[0].url, alt: '', loading: 'lazy', decoding: 'async' }));
      t.dataset.ok = '1';
      return;
    }
    if (it.pdf) {
      let pd = null;
      try {
        pd = await pdfDocument({ data: it.pdf.slice(), isEvalSupported: false }).promise;
        if (!it.pagine) it.pagine = pd.numPages;
        const pg = await pd.getPage(1),
          v1 = pg.getViewport({ scale: 1 }),
          w = Math.min(560, Math.round(t.clientWidth * (devicePixelRatio || 1)) || 320),
          vp = pg.getViewport({ scale: w / v1.width });
        const cv = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) }),
          x = cv.getContext('2d');
        x.fillStyle = '#fff';
        x.fillRect(0, 0, cv.width, cv.height);
        await pg.render({ canvasContext: x, viewport: vp }).promise;
        if (chiuso) return;
        t.replaceChildren(cv);
        t.dataset.ok = '1';
        aggiornaCarta(it);
      } catch (e) {
        console.warn('anteprima', e);
      } finally {
        try {
          pd?.destroy();
        } catch {}
      }
    }
  }
  const metaDi = it =>
    [
      it.stato === 'attesa' || it.stato === 'lavoro' ? 'apro…' : (TIPI[it.tipo || 'altro'] || TIPI.altro)[0],
      it.pagine ? plural(it.pagine, 'pagina', 'pagine') : null,
      fmtSize(it.file.size),
    ]
      .filter(Boolean)
      .join(' · ');
  function aggiornaCarta(it) {
    const c = carte.get(it);
    if (c) c.querySelector('.av-gm').textContent = metaDi(it);
  }
  const griglia = h(
    'div',
    { class: 'av-gal', role: 'list' },
    items.map((it, i) => {
      const e = (ext(it.file) || '?').toUpperCase().slice(0, 4),
        col = (TIPI[it.tipo || 'altro'] || TIPI.altro)[1];
      const c = h(
        'button',
        { type: 'button', class: 'av-gc', role: 'listitem', title: it.file.name, onclick: () => scegliFile(i) },
        h('span', { class: 'av-gt' }, h('i', { class: 'wb-ext', style: { background: col }, 'aria-hidden': 'true' }, e)),
        h('span', { class: 'av-gn' }, it.file.name),
        h('span', { class: 'av-gm' }, metaDi(it)),
      );
      c._it = it;
      carte.set(it, c);
      io.observe(c);
      return c;
    }),
  );
  box.replaceChildren(griglia);
  G = {
    carta: it => {
      const c = carte.get(it);
      if (!c) return;
      aggiornaCarta(it);
      const t = c.querySelector('.av-gt');
      if (!t.dataset.ok && (it.pdf || it.foto) && it.stato === 'pronto') {
        const r = c.getBoundingClientRect();
        if (r.bottom > -400 && r.top < innerHeight + 400) metti(it);
      }
    },
    chiudi: () => {
      chiuso = true;
      io.disconnect();
      coda.length = 0;
      G = null;
    },
  };
  onLeave(() => G?.chiudi());
}

/* ---------- stampa ----------
     Il PDF (originale o convertito) va al browser così com'è: la stampa resta vettoriale, nitida come l'originale.
     Sul telefono e sul tablet, e se il browser non riesce, si stampano le pagine come immagini ad alta risoluzione
     (200 dpi), che funziona ovunque. Le foto si stampano una per foglio. Il file non esce dal dispositivo. */
const stampabile = it => it.stato === 'pronto' && !!(it.pdf || it.foto?.length);

let stampaInCorso = false;

export async function stampa(it) {
  if (stampaInCorso || !stampabile(it)) return;
  stampaInCorso = true;
  try {
    if (it.pdf && !IS_TOUCH && !window.__f360StampaImmagini && (await stampaVettoriale(it.pdf))) return;
    if (it.pdf) {
      const urls = [];
      await withBusy('Preparo la stampa…', async () => {
        const pd = await pdfDocument({ data: it.pdf.slice(), isEvalSupported: false }).promise;
        try {
          for (let p = 1; p <= pd.numPages; p++) {
            Busy.check();
            if (pd.numPages > 3) Busy.set((p - 1) / pd.numPages, `Pagina ${p} di ${pd.numPages}`);
            const r = await renderPageCanvas(pd, p, IS_TOUCH ? 150 : 200);
            urls.push(URL.createObjectURL(await new Promise(ok => r.canvas.toBlob(ok, 'image/jpeg', 0.92))));
            r.canvas.width = r.canvas.height = 0;
          }
        } finally {
          pd.destroy();
        }
      });
      if (urls.length) await stampaImmagini(urls, true);
    } else
      await stampaImmagini(
        it.foto.map(x => x.url),
        false,
      );
  } catch (e) {
    if (!(e?.name === 'AbortError' || /annull/i.test(e?.message || ''))) Errors.show(e);
  } finally {
    stampaInCorso = false;
  }
}

// il PDF in una cornice invisibile (della stessa origine: blob), stampato dal visore PDF del browser
function stampaVettoriale(bytes) {
  return new Promise(fatto => {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const fr = h('iframe', { class: 'av-print-fr', src: url, title: 'Stampa', 'aria-hidden': 'true', tabIndex: -1 });
    let finito = false;
    const via = () =>
      setTimeout(() => {
        fr.remove();
        URL.revokeObjectURL(url);
      }, 60000);
    const t = setTimeout(() => {
      if (finito) return;
      finito = true;
      fr.remove();
      URL.revokeObjectURL(url);
      fatto(false);
    }, 8000);
    fr.onload = () =>
      setTimeout(() => {
        if (finito) return;
        finito = true;
        clearTimeout(t);
        try {
          fr.contentWindow.focus();
          fr.contentWindow.print();
          via();
          fatto(true);
        } catch (e) {
          console.warn('stampa del PDF', e);
          fr.remove();
          URL.revokeObjectURL(url);
          fatto(false);
        }
      }, 250);
    document.body.append(fr);
  });
}

// immagini una per foglio, in un contenitore che in stampa è l'unica cosa visibile
async function stampaImmagini(urls, proprie) {
  document.querySelector('.av-stampa')?.remove();
  const box = h(
    'div',
    { class: 'av-stampa', 'aria-hidden': 'true' },
    urls.map(u => h('img', { src: u, alt: '' })),
  );
  document.body.append(box);
  await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  document.body.classList.add('av-stampando');
  const fine = () => {
    removeEventListener('afterprint', fine);
    document.body.classList.remove('av-stampando');
    box.remove();
    if (proprie) urls.forEach(u => URL.revokeObjectURL(u));
  };
  addEventListener('afterprint', fine);
  window.print();
}

export const percento = () => (visore.V && visore.V.scala ? Math.round((visore.V.scala / (96 / 72)) * 100) + '%' : 'Adatta');

// i tre suggerimenti: ciò che il documento chiede (scansione senza testo, pagine storte…), poi i più utili per il tipo
export function suggeriti(it) {
  const out = [],
    add = id => {
      if (TOOLS[id] && !out.includes(id) && compatibili(it).includes(id)) out.push(id);
    };
  (it.consigli || []).forEach(a => add(a.tool));
  if (it.firma) add('firme');
  const tipo = it.tipo;
  const base =
    {
      pdf: ['modifica', 'unisci', 'comprimi'],
      img: ['immagini', 'ocr', 'migliora'],
      fattura: ['fatture', 'vendite'],
      xbrl: ['analisi', 'xbrl'],
      zip: ['dividizip'],
      office: ['modifica', 'comprimi'],
      xml: ['modifica'],
      json: [],
      testo: ['modifica'],
    }[tipo] || [];
  base.forEach(add);
  try {
    Flow.suggest([it.file]).forEach(add);
  } catch {}
  return out;
}
