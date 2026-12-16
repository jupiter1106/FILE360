import { canvasToBytes, carica, clamp, loadImage, modal, renderPageCanvas, stripExt, toast } from '../avvio.js';
import { IMG_ACCEPT, h, ic } from '../fondamenta.js';
import { decodeImageFile } from '../immagini.js';
import { Busy, withBusy } from '../lavori.js';
import { pdfDocument } from '../librerie.js';
import { makeOcrWorker } from '../ocr-motore.js';
/* ---------- Modifica › Inserisci › «Da un altro file» e «Ritaglia l'immagine» ----------
     Da un PDF, da un'immagine o da un documento di Office (convertito in PDF sul dispositivo) si sceglie una parte
     trascinando un riquadro e la si mette nella pagina:
     - come immagine: la parte ritagliata ad alta risoluzione (200 dpi), alla stessa misura che aveva sul foglio;
     - come testo: il testo vero del PDF dentro il riquadro (le lettere tagliate a metà restano fuori), oppure, se la
       pagina è una scansione, letto con l'OCR. Il testo si può correggere prima di inserirlo e diventa una casella
       di testo normale (si modifica, si sposta, va a capo da sola).
     Le immagini già inserite si ritagliano quando si vuole, sempre partendo dall'originale: «Immagine intera» la
     riporta com'era. Tutto resta sul dispositivo. */

export const DA_FILE_ACCEPT = 'application/pdf,.pdf,' + IMG_ACCEPT + ',.docx,.xlsx,.xlsm,.pptx,.txt,.md,.csv';
const TUTTA = { x: 0, y: 0, w: 1, h: 1 };
const VISTA_DPI = 110,
  IMG_DPI = 200,
  OCR_DPI = 300;

/* ---------- la sorgente: pagine da mostrare e da cui prendere ---------- */
async function sorgente(file) {
  const n = file.name || '';
  if (/\.pdf$/i.test(n) || file.type === 'application/pdf') return daPdf(new Uint8Array(await file.arrayBuffer()), n);
  if (/^image\//.test(file.type) || /\.(jpe?g|jfif|png|heic|heif|tiff?|webp|gif|bmp|avif)$/i.test(n)) {
    const fr = (await decodeImageFile(file))[0];
    const im = await loadImage(fr.url);
    return {
      nome: n,
      pagine: 1,
      immagine: true,
      async tela(_, dpi) {
        // l'immagine vale per sé: la vista è ridotta, il ritaglio prende i pixel veri
        const k = dpi === VISTA_DPI ? Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight)) : 1;
        const c = h('canvas', { width: Math.round(im.naturalWidth * k), height: Math.round(im.naturalHeight * k) });
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        return c;
      },
      // larghezza in punti come se fosse stampata a 150 dpi (le foto del telefono non diventano enormi)
      larghezzaPt: () => (im.naturalWidth * 72) / 150,
      testo: async () => null,
      chiudi: () => URL.revokeObjectURL(fr.url),
    };
  }
  if (/\.(docx|xlsx|xlsm|pptx|txt|md|csv)$/i.test(n)) {
    const { OfficePdf } = await carica('OfficePdf');
    const r = await OfficePdf.convert(file, {}, m => Busy.set(null, 'Converto in PDF: ' + m + '…'));
    return daPdf(new Uint8Array(r.bytes), n);
  }
  if (/\.(doc|xls|ppt)$/i.test(n)) throw new Error(`«${n}» è nel vecchio formato di Office: salvalo come .docx, .xlsx o .pptx e riprova.`);
  throw new Error(`«${n}»: da qui si prende una parte di un PDF, di un’immagine, di un Word, di un Excel o di un PowerPoint.`);
}

async function daPdf(bytes, nome) {
  const pd = await pdfDocument({ data: bytes, isEvalSupported: false }).promise;
  return {
    nome,
    pagine: pd.numPages,
    async tela(i, dpi) {
      return (await renderPageCanvas(pd, i + 1, dpi)).canvas;
    },
    async larghezzaPt(i) {
      return (await pd.getPage(i + 1)).getViewport({ scale: 1 }).width;
    },
    testo: (i, r) => testoDelPdf(pd, i, r),
    chiudi: () => pd.destroy(),
  };
}

/* il testo vero del PDF dentro il riquadro r (frazioni della pagina); null se la pagina non ha testo (scansione) */
async function testoDelPdf(pd, i, r) {
  const pg = await pd.getPage(i + 1);
  const vp = pg.getViewport({ scale: 1 });
  const tc = await pg.getTextContent();
  if (!tc.items.some(t => t.str && t.str.trim())) return null;
  const X0 = r.x * vp.width,
    X1 = (r.x + r.w) * vp.width,
    Y0 = r.y * vp.height,
    Y1 = (r.y + r.h) * vp.height;
  const pezzi = [];
  for (const t of tc.items) {
    if (!t.str) continue;
    const [bx, by] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
    const fs = Math.hypot(t.transform[2], t.transform[3]) || 10;
    const cy = by - fs * 0.35;
    if (cy < Y0 || cy > Y1) continue;
    const w = t.width || fs * 0.5 * t.str.length;
    if (bx + w < X0 || bx > X1) continue;
    // le lettere a metà fuori dal riquadro restano fuori (taglio in proporzione alla larghezza)
    const cw = w / Math.max(1, t.str.length);
    let a = 0,
      b = t.str.length;
    while (a < b && bx + cw * (a + 0.5) < X0) a++;
    while (b > a && bx + cw * (b - 0.5) > X1) b--;
    const s = t.str.slice(a, b);
    if (s) pezzi.push({ s, x: bx + cw * a, x1: bx + cw * b, y: by, fs });
  }
  return componi(pezzi);
}

// righe (stessa linea di base), spazi tra i pezzi lontani, paragrafi dove le righe si allontanano, «parola-» a capo unita
function componi(pezzi) {
  pezzi.sort((a, b) => a.y - b.y || a.x - b.x);
  const righe = [];
  for (const p of pezzi) {
    const r = righe[righe.length - 1];
    if (r && Math.abs(p.y - r.y) < p.fs * 0.5) r.p.push(p);
    else righe.push({ y: p.y, fs: p.fs, p: [p] });
  }
  let out = '',
    prima = null;
  for (const r of righe) {
    r.p.sort((a, b) => a.x - b.x);
    let s = '';
    for (let k = 0; k < r.p.length; k++) {
      const p = r.p[k],
        q = r.p[k - 1];
      if (q && p.x - q.x1 > p.fs * 0.15 && !/\s$/.test(s) && !/^\s/.test(p.s)) s += ' ';
      s += p.s;
    }
    s = s.replace(/\s+/g, ' ').trim();
    if (!s) continue;
    if (prima) {
      const salto = r.y - prima.y > Math.max(r.fs, prima.fs) * 1.7;
      if (salto) out += '\n\n';
      else if (/[a-zà-ÿ]-$/i.test(out) && /^[a-zà-ÿ]/.test(s)) out = out.slice(0, -1);
      else out += ' ';
    }
    out += s;
    prima = r;
  }
  return out.trim();
}

async function leggiConOcr(tela) {
  const w = await makeOcrWorker(new Set(['ita']), OCR_DPI);
  try {
    const blob = await new Promise(ok => tela.toBlob(ok, 'image/png'));
    const { data } = await Busy.until(w.recognize(blob));
    return (data.text || '')
      .split(/\n{2,}/)
      .map(p =>
        p
          .replace(/-\n(?=[a-zà-ÿ])/g, '')
          .replace(/\s*\n\s*/g, ' ')
          .trim(),
      )
      .filter(Boolean)
      .join('\n\n');
  } finally {
    try {
      await w.terminate();
    } catch {}
  }
}

// la parte r (frazioni) di una tela o di un'immagine, ai suoi pixel veri
function ritaglio(tela, r) {
  const W = tela.naturalWidth || tela.width,
    H = tela.naturalHeight || tela.height;
  const sx = Math.round(r.x * W),
    sy = Math.round(r.y * H),
    sw = Math.max(1, Math.round(r.w * W)),
    sh = Math.max(1, Math.round(r.h * H));
  const c = h('canvas', { width: sw, height: sh });
  c.getContext('2d').drawImage(tela, sx, sy, sw, sh, 0, 0, sw, sh);
  return c;
}

/* ---------- il riquadro: si traccia trascinando, si sposta da dentro, si allarga dagli angoli ---------- */
export function selettore(fig, { iniziale = null, onCambio = () => {} } = {}) {
  let r = iniziale;
  const sel = h('div', { class: 'df-sel', hidden: !r });
  const maniglie = ['nw', 'ne', 'sw', 'se'].map(k => h('span', { class: 'df-h df-' + k, 'data-k': k }));
  sel.append(...maniglie);
  const el = h('div', { class: 'df-fig' }, fig, sel);
  const disegna = () => {
    sel.hidden = !r;
    if (r) Object.assign(sel.style, { left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' });
    onCambio(r);
  };
  const punto = e => {
    const b = fig.getBoundingClientRect();
    return { x: clamp((e.clientX - b.left) / b.width, 0, 1), y: clamp((e.clientY - b.top) / b.height, 0, 1) };
  };
  el.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    const p0 = punto(e),
      r0 = r && { ...r },
      k = e.target.dataset?.k;
    // dentro il riquadro lo si sposta; se il riquadro prende tutto (non si sposterebbe) se ne traccia uno nuovo
    const tutto = r0 && r0.w >= 0.98 && r0.h >= 0.98;
    const dentro = r0 && !k && !tutto && p0.x > r0.x && p0.x < r0.x + r0.w && p0.y > r0.y && p0.y < r0.y + r0.h;
    let mosso = false;
    el.setPointerCapture(e.pointerId);
    const muovi = ev => {
      const p = punto(ev);
      if (!mosso && Math.hypot(p.x - p0.x, p.y - p0.y) < 0.006) return;
      mosso = true;
      if (k) {
        // l'angolo opposto resta fermo
        const fx = k.includes('w') ? r0.x + r0.w : r0.x,
          fy = k.includes('n') ? r0.y + r0.h : r0.y;
        r = { x: Math.min(fx, p.x), y: Math.min(fy, p.y), w: Math.abs(p.x - fx), h: Math.abs(p.y - fy) };
      } else if (dentro) r = { ...r0, x: clamp(r0.x + p.x - p0.x, 0, 1 - r0.w), y: clamp(r0.y + p.y - p0.y, 0, 1 - r0.h) };
      else r = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
      disegna();
    };
    const fine = () => {
      el.removeEventListener('pointermove', muovi);
      el.removeEventListener('pointerup', fine);
      el.removeEventListener('pointercancel', fine);
      // un clic senza trascinare lascia il riquadro com'era; uno troppo piccolo non vale
      if (!mosso) r = r0;
      else if (r && (r.w < 0.01 || r.h < 0.01)) r = r0;
      disegna();
    };
    el.addEventListener('pointermove', muovi);
    el.addEventListener('pointerup', fine);
    el.addEventListener('pointercancel', fine);
  });
  disegna();
  return {
    el,
    get: () => r,
    set: v => {
      r = v ? { ...v } : null;
      disegna();
    },
  };
}

/* ---------- le funzioni di Modifica ---------- */
export function modificaDaFile(md) {
  // la scelta «come immagine / come testo»: si ricorda nella sessione
  let come = 'img';

  async function prendiDaFile(file) {
    let src;
    try {
      src = await withBusy('Apro «' + file.name + '»…', () => sorgente(file));
    } catch (e) {
      Busy.hide();
      toast(e.message || 'File non leggibile', 'error');
      return;
    }
    if (!src) return;
    let pagina = 0,
      tela = null,
      area = null,
      lettoPer = '',
      gen = 0;
    const vista = h('div', { class: 'df-vista' });
    const testo = h('textarea', {
      class: 'input df-testo',
      rows: 5,
      'aria-label': 'Il testo che verrà inserito (puoi correggerlo)',
      placeholder: 'Scegli una parte della pagina: il testo compare qui e puoi correggerlo prima di inserirlo.',
    });
    const nota = h('p', { class: 'small muted df-nota' });
    const bOk = h('button', { type: 'button', class: 'btn primary', disabled: true, onclick: () => inserisci() }, ic('plus', 16), 'Inserisci');
    const scelta = h(
      'div',
      { class: 'seg df-come', role: 'group', 'aria-label': 'Come inserirlo' },
      [
        ['img', 'Come immagine'],
        ['txt', 'Come testo'],
      ].map(([v, l]) =>
        h(
          'button',
          {
            type: 'button',
            'data-v': v,
            onclick: () => {
              come = v;
              aggiorna();
            },
          },
          l,
        ),
      ),
    );
    const bPrec = h('button', { type: 'button', class: 'btn sm ghost', 'aria-label': 'Pagina precedente', onclick: () => vai(pagina - 1) }, ic('left', 16));
    const bSucc = h('button', { type: 'button', class: 'btn sm ghost', 'aria-label': 'Pagina successiva', onclick: () => vai(pagina + 1) }, ic('right', 16));
    const numero = h('span', { class: 'small muted' });
    const pag = h('div', { class: 'row df-pag', hidden: src.pagine < 2 }, bPrec, numero, bSucc);

    function aggiorna() {
      scelta.querySelectorAll('button').forEach(b => {
        b.classList.toggle('on', b.dataset.v === come);
        b.setAttribute('aria-pressed', b.dataset.v === come);
      });
      const r = area?.get();
      testo.hidden = come !== 'txt';
      bOk.disabled = !r || (come === 'txt' && !testo.value.trim());
      nota.textContent = !r
        ? 'Trascina sulla pagina per scegliere la parte da prendere.'
        : come === 'img'
          ? 'La parte scelta entra come immagine, alla stessa misura che ha sul foglio.'
          : '';
      if (come === 'txt' && r) leggi(r);
    }
    async function leggi(r) {
      const chiave = pagina + ':' + [r.x, r.y, r.w, r.h].map(v => v.toFixed(4)).join(',');
      if (chiave === lettoPer) return;
      lettoPer = chiave;
      const g = ++gen;
      let t = await src.testo(pagina, r);
      if (t == null) {
        // pagina senza testo (scansione o immagine): si legge la parte scelta con l'OCR
        nota.textContent = 'Leggo il testo della parte scelta…';
        try {
          const alta = await src.tela(pagina, OCR_DPI);
          t = await leggiConOcr(ritaglio(alta, r));
          nota.textContent = t ? 'Letto dalla scansione: controlla e correggi se serve.' : 'In questa parte non ho trovato testo.';
        } catch (e) {
          console.warn(e);
          t = '';
          nota.textContent = e.message || 'Non riesco a leggere questa parte.';
        }
      } else nota.textContent = t ? 'Il testo del documento: puoi correggerlo prima di inserirlo.' : 'In questa parte non c’è testo.';
      if (g !== gen) return;
      testo.value = t || '';
      bOk.disabled = !testo.value.trim();
    }
    async function vai(i) {
      if (i < 0 || i >= src.pagine) return;
      pagina = i;
      lettoPer = '';
      numero.textContent = `Pagina ${i + 1} di ${src.pagine}`;
      bPrec.disabled = i === 0;
      bSucc.disabled = i === src.pagine - 1;
      tela = await src.tela(i, VISTA_DPI);
      tela.classList.add('df-tela');
      tela.setAttribute('aria-label', 'Pagina ' + (i + 1) + ': trascina per scegliere una parte');
      area = selettore(tela, { onCambio: () => aggiorna() });
      vista.replaceChildren(area.el);
      aggiorna();
    }
    testo.addEventListener('input', () => (bOk.disabled = !area?.get() || !testo.value.trim()));

    async function inserisci() {
      const r = area?.get();
      if (!r) return;
      try {
        const largaPt = (await src.larghezzaPt(pagina)) * r.w;
        if (come === 'txt') {
          const t = testo.value.trim();
          if (!t) return;
          mref.close();
          inserisciTesto(t, largaPt);
          return;
        }
        const png = await withBusy('Preparo la parte scelta…', async () => {
          const alta = src.immagine ? await src.tela(pagina, 0) : await src.tela(pagina, IMG_DPI);
          const c = ritaglio(alta, r);
          return new File([await canvasToBytes(c, 'image/png')], stripExt(src.nome) + '-parte.png', { type: 'image/png' });
        });
        mref.close();
        // stessa misura del foglio di partenza; una foto non supera metà pagina
        const W = md.viewer.vw;
        await md.addImage(png, { width: Math.min(largaPt, src.immagine ? W * 0.5 : W - 48) });
      } catch (e) {
        Busy.hide();
        toast(e.message || 'Non riesco a prendere questa parte', 'error');
      }
    }

    const mref = modal(
      h(
        'div',
        { class: 'df' },
        h('h3', {}, 'Prendi da «' + src.nome + '»'),
        h(
          'div',
          { class: 'row df-barra' },
          scelta,
          h('span', { class: 'grow' }),
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm',
              onclick: () => area?.set({ ...TUTTA }),
            },
            ic('expand', 15),
            'Tutta la pagina',
          ),
        ),
        vista,
        pag,
        testo,
        nota,
        h(
          'div',
          { class: 'row df-azioni' },
          h('span', { class: 'grow' }),
          h('button', { type: 'button', class: 'btn', onclick: () => mref.close() }, 'Annulla'),
          bOk,
        ),
      ),
      { width: 760, cls: 'df-modal', label: 'Prendi una parte da un altro file', onClose: () => src.chiudi?.() },
    );
    await vai(0);
  }

  // il testo preso diventa una casella che va a capo da sola, larga quanto la parte scelta (entro la pagina)
  function inserisciTesto(testo, largaPt) {
    const pi = md.viewer.page - 1,
      W = md.viewer.vw,
      H = md.viewer.vh;
    const d = md.defaultRun();
    const w = clamp(largaPt || W * 0.6, 80, W - 48);
    const t = {
      id: md.nid(),
      type: 'text',
      kind: 'box',
      x: (W - w) / 2,
      y: H * 0.3,
      w,
      wrap: true,
      lh: Math.round(d.sz * 1.2 * 100) / 100,
      align: 'left',
      indent: 0,
      runs: [{ t: testo, ...md.propsOf(d) }],
      def: md.propsOf(d),
    };
    md.items[pi].push(t);
    md.relayout(t);
    md.selId = t.id;
    md.commit();
    md.setMode('select');
    toast('Testo inserito: trascinalo dove vuoi, cliccalo per modificarlo');
  }

  async function ritagliaImmagine(it, subitoIntera = false) {
    const voce = md.imgStore.get(it.img);
    if (!voce) return;
    const orig = voce.orig || { url: voce.url, file: voce.file },
      prima = voce.crop || { ...TUTTA };
    const im = await loadImage(orig.url);
    const k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight));
    const fig = h('canvas', {
      class: 'df-tela',
      width: Math.round(im.naturalWidth * k),
      height: Math.round(im.naturalHeight * k),
      'aria-label': 'Immagine da ritagliare',
    });
    fig.getContext('2d').drawImage(im, 0, 0, fig.width, fig.height);
    const bOk = h('button', { type: 'button', class: 'btn primary', onclick: () => applica(area.get()) }, ic('crop', 16), 'Ritaglia');
    const area = selettore(fig, {
      iniziale: { ...prima },
      onCambio: r => {
        bOk.disabled = !r;
      },
    });
    let mref = null;
    async function applica(r) {
      if (!r) return;
      mref?.close();
      const intera = r.x <= 0.001 && r.y <= 0.001 && r.w >= 0.999 && r.h >= 0.999;
      let nuova;
      if (intera) nuova = { url: orig.url, file: orig.file };
      else {
        const c = ritaglio(im, r);
        const jpg = /jpe?g/i.test(orig.file.type);
        const tipo = jpg ? 'image/jpeg' : 'image/png';
        const file = new File([await canvasToBytes(c, tipo, 0.95)], stripExt(orig.file.name) + '-ritagliata' + (jpg ? '.jpg' : '.png'), { type: tipo });
        const url = await new Promise(ok => {
          const fr = new FileReader();
          fr.onload = () => ok(fr.result);
          fr.readAsDataURL(file);
        });
        nuova = { url, file };
      }
      const id = 'img' + ++md.uid;
      md.imgStore.set(id, { ...nuova, orig, crop: intera ? null : r });
      // la parte che resta non si sposta sulla pagina: stessa scala, angolo in alto a sinistra dove era quella parte
      const sxPt = it.w / prima.w,
        syPt = it.h / prima.h;
      it.x += (r.x - prima.x) * sxPt;
      it.y += (r.y - prima.y) * syPt;
      it.w = r.w * sxPt;
      it.h = r.h * syPt;
      it.img = id;
      md.selId = it.id;
      md.commit();
      md.render();
      md.drawProps();
      toast(intera ? 'Immagine di nuovo intera' : 'Immagine ritagliata: puoi rifarlo quando vuoi, anche tornando all’immagine intera');
    }
    if (subitoIntera) return applica({ ...TUTTA });
    mref = modal(
      h(
        'div',
        { class: 'df' },
        h('h3', {}, 'Ritaglia l’immagine'),
        h('p', { class: 'small muted' }, 'Trascina per scegliere la parte da tenere; sposta il riquadro o allargalo dagli angoli. Il resto non entra nel PDF.'),
        h('div', { class: 'df-vista' }, area.el),
        h(
          'div',
          { class: 'row df-azioni' },
          h('button', { type: 'button', class: 'btn sm', onclick: () => area.set({ ...TUTTA }) }, ic('expand', 15), 'Immagine intera'),
          h('span', { class: 'grow' }),
          h('button', { type: 'button', class: 'btn', onclick: () => mref.close() }, 'Annulla'),
          bOk,
        ),
      ),
      { width: 760, cls: 'df-modal', label: 'Ritaglia l’immagine' },
    );
  }

  Object.assign(md, { prendiDaFile, ritagliaImmagine, inserisciTesto });
}
