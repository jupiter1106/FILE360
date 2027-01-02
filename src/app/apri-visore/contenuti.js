import { ZOOMS, fileDi, mostra, stato, visore } from '../apri-visore.js';
import { chiudiVista, consigli, scheda } from './lavora.js';
import { aggiornaBarra, barra, percento } from './pagina.js';
import { fmtSize, toast } from '../avvio.js';
import { h } from '../fondamenta.js';
import { librerie, pdfDocument, pdfjsLib } from '../librerie.js';
/* Apri con file360: PDF disegnato quando serve, immagini, ZIP */
/* —— PDF: pagine disegnate quando servono, testo selezionabile, zoom —— */
export async function vistaPdf(it, pw) {
  chiudiVista();
  const g = visore.gen,
    box = visore.V.box;
  visore.V.pdfDi = it;
  box.replaceChildren(h('div', { class: 'av-stato', role: 'status' }, h('span', { class: 'av-spin', 'aria-hidden': 'true' }), h('p', {}, 'Apro il PDF…')));
  let doc;
  try {
    doc = await pdfDocument({ data: it.pdf.slice(), isEvalSupported: false, password: pw ?? it.pw }).promise;
  } catch (e) {
    if (g !== visore.gen) return;
    if (e && e.name === 'PasswordException') {
      password(it, e.code === 2);
      return;
    }
    it.err = new Error(`Il PDF non si apre: ${e && e.name === 'InvalidPDFException' ? 'il file è danneggiato o non è un PDF valido' : (e && e.message) || e}.`);
    stato(it, 'errore');
    return;
  }
  if (g !== visore.gen || visore.V?.it !== it) {
    try {
      doc.destroy();
    } catch {}
    return;
  }
  if (pw != null) it.pw = pw;
  visore.V.doc = doc;
  it.pagine = doc.numPages;
  // (se intanto si è passati ad altro il documento è già chiuso e la lettura si ferma: non è un errore)
  const p1 = await doc.getPage(1).catch(e => {
    if (g === visore.gen) throw e;
  });
  if (g !== visore.gen) return;
  const v1 = p1.getViewport({ scale: 1 });
  visore.V.base = { w: v1.width, h: v1.height };
  const wrap = h('div', { class: 'av-pages' });
  visore.V.pg = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const el = h('div', { class: 'av-pg', role: 'region', 'aria-label': `Pagina ${n} di ${doc.numPages}`, dataset: { n } });
    visore.V.pg.push({ el, n, w: v1.width, h: v1.height, st: 0, txt: 0, cv: null });
    wrap.append(el);
  }
  box.replaceChildren(wrap);
  visore.V.wrap = wrap;
  visore.V.cor = 0;
  visore.V.coda = [];
  visore.V.attivi = 0;
  visore.V.vis = new Set();
  if (it.pos?.zoom) visore.zoom = it.pos.zoom;
  adatta();
  aggiornaBarra();
  visore.V.io = new IntersectionObserver(
    es => {
      for (const e of es) {
        const P = visore.V.pg[+e.target.dataset.n - 1];
        if (!P) continue;
        if (e.isIntersecting) {
          visore.V.vis.add(P);
          if (P.st !== 2) metti(P);
        } else {
          visore.V.vis.delete(P);
          if (P.cv && doc.numPages > 24 && Math.abs(P.n - 1 - visore.V.cor) > 6) {
            P.cv.remove();
            P.cv = null;
            P.st = 0;
          }
        }
      }
    },
    { root: radice(box), rootMargin: '1200px 0px' },
  );
  visore.V.pg.forEach(P => visore.V.io.observe(P.el));
  // la pagina che stai leggendo (al centro dello schermo): indicatore e posizione da ritrovare tornando qui
  let rq = 0;
  visore.V.sc = () => {
    if (rq) return;
    rq = requestAnimationFrame(() => {
      rq = 0;
      segui();
    });
  };
  addEventListener('scroll', visore.V.sc, true);
  visore.V.ro = new ResizeObserver(() => {
    if (visore.zoom === 1 && visore.V?.pg && Math.abs(visore.V.box.clientWidth - (visore.V.bw || 0)) > 8) rifai();
  });
  visore.V.ro.observe(box);
  if (it.pos)
    requestAnimationFrame(() => {
      const P = visore.V?.pg?.[it.pos.n - 1];
      if (!P) return;
      P.el.scrollIntoView({ block: 'start' });
      scrollaDi(P.el, it.pos.f * P.el.offsetHeight - 8);
    });
  segui();
  consigli(it);
  testoTutto(g);
}

function scrollaDi(el, dy) {
  const sc = scroller(el);
  if (sc) sc.scrollTop += dy;
}

// il contenitore che scorre davvero (sul computer il riquadro principale, sul telefono la pagina): l'anticipo del disegno
// (rootMargin) vale solo rispetto a lui
function radice(el) {
  const s = scroller(el);
  return s && s !== document.scrollingElement && s !== document.body ? s : null;
}

function scroller(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}

function segui() {
  if (!visore.V?.pg) return;
  const mid = innerHeight / 2;
  let best = visore.V.cor || 0;
  for (const P of visore.V.vis) {
    const r = P.el.getBoundingClientRect();
    if (r.top <= mid && r.bottom >= mid) {
      best = P.n - 1;
      break;
    }
  }
  if (!visore.V.vis.size) best = 0;
  visore.V.cor = best;
  const t = `Pagina ${best + 1} di ${visore.V.pg.length}`;
  const vis = visore.V.pg.length > 1 ? ' · ' + t : '';
  if (vis !== visore.V.pn) {
    visore.V.pn = vis;
    const el = barra?.querySelector('.av-pn');
    if (el) el.textContent = vis;
  }
}

function adatta() {
  if (!visore.V?.pg) return;
  const w = Math.max(200, visore.V.box.clientWidth - (innerWidth < 640 ? 16 : 48));
  visore.V.bw = visore.V.box.clientWidth;
  const fit = Math.min(w / visore.V.base.w, 1.5);
  visore.V.scala = Math.max(0.2, Math.min(6, fit * visore.zoom));
  const s = visore.V.scala;
  for (const P of visore.V.pg) {
    P.el.style.width = Math.round(P.w * s) + 'px';
    P.el.style.height = Math.round(P.h * s) + 'px';
    P.el.style.setProperty('--scale-factor', s);
    if (P.st === 2) P.st = 3;
  }
  const zl = barra?.querySelector('.av-zl');
  if (zl) zl.textContent = percento();
}

// nuovo ingrandimento: le pagine cambiano misura subito (il disegno di prima si allarga), poi si ridisegnano nitide
let rifT = 0;

function rifai() {
  if (!visore.V?.pg) return;
  const P0 = visore.V.pg[visore.V.cor || 0],
    r0 = P0?.el.getBoundingClientRect(),
    f0 = r0 && r0.height ? -r0.top / r0.height : 0;
  adatta();
  if (P0) {
    const r1 = P0.el.getBoundingClientRect();
    scrollaDi(P0.el, r1.top + f0 * r1.height - (r0.top + f0 * r0.height));
  }
  clearTimeout(rifT);
  rifT = setTimeout(() => {
    if (!visore.V?.pg) return;
    visore.V.coda = [];
    [...visore.V.vis].sort((a, b) => Math.abs(a.n - 1 - visore.V.cor) - Math.abs(b.n - 1 - visore.V.cor)).forEach(metti);
  }, 140);
}

export function setZoom(z) {
  visore.zoom = z;
  if (visore.V?.it?.foto) {
    vistaFoto(visore.V.it);
    aggiornaBarra();
    return;
  }
  rifai();
}

export function passoZoom(d) {
  const i = ZOOMS.findIndex(z => z >= visore.zoom - 1e-6);
  const k = Math.max(0, Math.min(ZOOMS.length - 1, (ZOOMS[i] === visore.zoom ? i : d > 0 ? i - 1 : i) + d));
  setZoom(ZOOMS[k]);
}

function metti(P) {
  if (P.st === 1 || visore.V.coda.includes(P)) return;
  visore.V.coda.push(P);
  pompa();
}

function pompa() {
  while (visore.V && visore.V.attivi < 2 && visore.V.coda.length) {
    visore.V.coda.sort((a, b) => Math.abs(a.n - 1 - visore.V.cor) - Math.abs(b.n - 1 - visore.V.cor));
    const P = visore.V.coda.shift();
    if (!visore.V.vis.has(P)) continue;
    visore.V.attivi++;
    const v = visore.V;
    disegna(P)
      .catch(e => {
        if (e?.name !== 'RenderingCancelledException') console.warn(e);
      })
      .finally(() => {
        v.attivi--;
        if (visore.V === v) pompa();
      });
  }
}

async function disegna(P) {
  const g = visore.gen,
    doc = visore.V.doc,
    s = visore.V.scala;
  if (!doc) return;
  P.st = 1;
  const page = await doc.getPage(P.n);
  if (g !== visore.gen || visore.V.doc !== doc) return;
  const v1 = page.getViewport({ scale: 1 });
  // pagina di misura diversa dalla prima: si corregge; se sta sopra quella che leggi, il testo sotto gli occhi non si sposta
  if (Math.abs(v1.width - P.w) > 0.5 || Math.abs(v1.height - P.h) > 0.5) {
    const sopra = P.el.getBoundingClientRect().bottom < 80,
      h0 = P.el.offsetHeight;
    P.w = v1.width;
    P.h = v1.height;
    P.el.style.width = Math.round(P.w * visore.V.scala) + 'px';
    P.el.style.height = Math.round(P.h * visore.V.scala) + 'px';
    if (sopra) scrollaDi(P.el, P.el.offsetHeight - h0);
  }
  // nitida anche con l'ingrandimento dell'interfaccia (la pagina sullo schermo è più grande della sua misura CSS)
  const ui = P.el.offsetWidth ? P.el.getBoundingClientRect().width / P.el.offsetWidth : 1;
  let k = s * ui * Math.min(devicePixelRatio || 1, 2);
  if (v1.width * v1.height * k * k > 14e6) k = Math.sqrt(14e6 / (v1.width * v1.height));
  const vp = page.getViewport({ scale: k });
  const cv = h('canvas', { class: 'av-cv', width: Math.ceil(vp.width), height: Math.ceil(vp.height), 'aria-hidden': 'true' });
  await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  if (g !== visore.gen || visore.V.doc !== doc) return;
  if (P.cv) P.cv.replaceWith(cv);
  else P.el.prepend(cv);
  P.cv = cv;
  P.st = s === visore.V.scala ? 2 : 3;
  if (P.st === 3 && visore.V.vis.has(P)) metti(P);
  if (!P.txt) testo(P, page).catch(() => {});
}

async function testo(P, page) {
  await librerie('pdfjs');
  if (P.txt) return;
  P.txt = 1;
  const doc = visore.V.doc;
  page ||= await doc.getPage(P.n);
  const tc = await page.getTextContent();
  if (!visore.V || visore.V.doc !== doc) return;
  if (!tc.items.length) return;
  const div = h('div', { class: 'textLayer' });
  P.el.append(div);
  await pdfjsLib.renderTextLayer({ textContentSource: tc, container: div, viewport: page.getViewport({ scale: visore.V.scala }), textDivs: [] }).promise;
  div.append(h('div', { class: 'endOfContent' }));
}

// il testo di tutte le pagine (anche quelle non ancora disegnate): Ctrl F del browser trova le parole in tutto il documento
async function testoTutto(g) {
  await new Promise(r => setTimeout(r, 600));
  for (let i = 0; visore.V?.pg && g === visore.gen && i < visore.V.pg.length && i < 800; i++) {
    const P = visore.V.pg[i];
    if (P.txt) continue;
    try {
      await testo(P);
    } catch {}
    if (i % 4 === 3) await new Promise(r => (window.requestIdleCallback || setTimeout)(r, { timeout: 200 }));
  }
}

function password(it, sbagliata) {
  const inp = h('input', { type: 'password', class: 'input', autocomplete: 'off', 'aria-label': 'Password del PDF' });
  const vai = () => {
    if (!inp.value) {
      inp.focus();
      return;
    }
    vistaPdf(it, inp.value);
  };
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') vai();
  });
  visore.V.box.replaceChildren(
    scheda(
      'key',
      'PDF protetto da password',
      sbagliata ? 'La password non è corretta: riprova.' : 'Scrivi la password per vederlo. Resta su questo dispositivo.',
      [inp, h('button', { type: 'button', class: 'btn sm primary', onclick: vai }, 'Apri')],
    ),
  );
  requestAnimationFrame(() => inp.focus());
}

/* —— immagini —— */
export function vistaFoto(it) {
  const box = visore.V.box,
    w = Math.max(200, box.clientWidth - (innerWidth < 640 ? 16 : 48));
  const imgs = it.foto.map((x, i) => {
    const im = h('img', { src: x.url, alt: it.foto.length > 1 ? `${it.file.name}, pagina ${i + 1}` : it.file.name, decoding: 'async', draggable: 'false' });
    const fit = () => {
      const nw = im.naturalWidth || 800;
      im.style.width = Math.round(Math.min(nw, w) * visore.zoom) + 'px';
      if (!visore.V.scala || i === 0) {
        visore.V.scala = ((Math.min(nw, w) * visore.zoom) / nw) * (96 / 72);
        const zl = barra?.querySelector('.av-zl');
        if (zl) zl.textContent = percento();
      }
    };
    if (im.complete && im.naturalWidth) fit();
    else im.addEventListener('load', fit, { once: true });
    im.addEventListener(
      'error',
      () => {
        im.replaceWith(scheda('alert', 'Immagine non leggibile', 'Il file è danneggiato o in un formato che questo browser non sa mostrare.'));
      },
      { once: true },
    );
    return im;
  });
  box.replaceChildren(h('div', { class: 'av-foto' }, imgs));
}

/* —— ZIP: l'elenco, e ogni file si apre qui accanto —— */
export function vistaZip(it) {
  const voci = it.voci,
    max = 2000;
  const apriVoce = async v => {
    if (!it.jz) {
      toast('Questo archivio si apre con «ZIP: crea, dividi, estrai».');
      return;
    }
    try {
      const data = await it.jz.files[v.nome].async('uint8array');
      mostra([fileDi(data, v.nome.split('/').pop(), '')], { aggiungi: true });
    } catch (e) {
      toast(
        /encrypt/i.test(e.message)
          ? 'Il file nell’archivio è protetto da password: aprilo con «ZIP: crea, dividi, estrai».'
          : 'Non riesco a estrarre il file: ' + e.message,
        'error',
      );
    }
  };
  visore.V.box.replaceChildren(
    h(
      'div',
      { class: 'av-zip' },
      voci.length
        ? h(
            'ul',
            { class: 'av-zl-l' },
            voci
              .slice(0, max)
              .map(v =>
                h(
                  'li',
                  {},
                  h(
                    'button',
                    { type: 'button', class: 'av-zv', onclick: () => apriVoce(v), title: 'Apri ' + v.nome },
                    h(
                      'i',
                      { class: 'wb-ext', style: { background: '#6F727C' }, 'aria-hidden': 'true' },
                      (v.nome.match(/\.([a-z0-9]{1,4})$/i)?.[1] || '·').toUpperCase(),
                    ),
                    h(
                      'span',
                      { class: 'av-zn' },
                      h('b', {}, v.nome.split('/').pop()),
                      v.nome.includes('/') ? h('span', { class: 'muted small' }, v.nome.slice(0, v.nome.lastIndexOf('/'))) : null,
                    ),
                    v.size != null ? h('span', { class: 'muted small' }, fmtSize(v.size)) : null,
                  ),
                ),
              ),
          )
        : h('p', { class: 'muted' }, 'L’archivio è vuoto o non si riesce a leggere.'),
      voci.length > max
        ? h('p', { class: 'muted small' }, `E altri ${(voci.length - max).toLocaleString('it-IT')} file: li trovi tutti in «ZIP: crea, dividi, estrai».`)
        : null,
    ),
  );
}
