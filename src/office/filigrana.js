import { Scelte, openPdf, parseRanges, sec, workspace } from '../app/attrezzi-pdf.js';
import { pdfSafe, plural, seg, showResult, toast } from '../app/avvio.js';
import { Errors } from '../app/errori.js';
import { aggiungiStile, h, ic } from '../app/fondamenta.js';
import { withBusy } from '../app/lavori.js';
import { PDFLib, pdfDocument } from '../app/librerie.js';
import STILE_DEL_MODULO from '../stile/moduli/office-filigrana.css';
aggiungiStile(STILE_DEL_MODULO, 'office-filigrana');
/* Filigrana */
/* ---------- Filigrana: testo o immagine su tutte le pagine (o solo alcune) ---------- */
export const Filigrana = (() => {
  // in coordinate della pagina come si vede (anche se è ruotata)
  function frame(pg) {
    const rot = ((pg.getRotation().angle % 360) + 360) % 360,
      { width, height } = pg.getSize();
    const W = rot % 180 ? height : width,
      H = rot % 180 ? width : height;
    const at = (x, y) => (rot === 90 ? [y, width - x] : rot === 180 ? [width - x, height - y] : rot === 270 ? [height - y, x] : [x, y]);
    return { W, H, at, rot };
  }
  const hex = c => {
    const n = parseInt(String(c).replace('#', ''), 16);
    return PDFLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  };
  function pagesOf(o, N) {
    if (o.pages === 'odd') return [...Array(N).keys()].filter(i => i % 2 === 0);
    if (o.pages === 'even') return [...Array(N).keys()].filter(i => i % 2 === 1);
    if (o.pages === 'range') return [...new Set(parseRanges(o.range || '1', N).flat())].map(n => n - 1);
    return [...Array(N).keys()];
  }
  // o: { kind: 'text'|'image', text, color, opacity (0-100), size: 'auto'|numero, layout: 'diag'|'center'|'bottom'|'tile', image: {bytes, kind}, pages, range }
  async function apply(bytes, o, only = null) {
    const pdf = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const pages = pdf.getPages(),
      idx = only ?? pagesOf(o, pages.length);
    const font = await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    let img = null;
    if (o.kind === 'image' && o.image) img = o.image.kind === 'png' ? await pdf.embedPng(o.image.bytes) : await pdf.embedJpg(o.image.bytes);
    const op = Math.max(0.03, Math.min(1, (+o.opacity || 20) / 100));
    for (const i of idx) {
      const pg = pages[i];
      if (!pg) continue;
      const { W, H, at, rot } = frame(pg);
      if (img) {
        const k = ((o.size === 'auto' ? 0.5 : +o.size / 100) * Math.min(W, H)) / Math.max(img.width, img.height);
        const w = img.width * k,
          hh = img.height * k;
        const spots = o.layout === 'tile' ? tiles(W, H, w, hh) : [[(W - w) / 2, o.layout === 'bottom' ? 28 : (H - hh) / 2]];
        for (const [x, y] of spots) {
          const [px, py] = at(x, y);
          pg.drawImage(img, { x: px, y: py, width: w, height: hh, rotate: PDFLib.degrees(rot), opacity: op });
        }
        continue;
      }
      const s = pdfSafe(font, o.text || 'COPIA');
      const diag = o.layout === 'diag' || o.layout === 'tile',
        ang = diag ? Math.atan2(H, W) : 0;
      const size =
        o.size === 'auto' ? (diag ? (Math.min(W, H) / Math.max(4, s.length * 0.62)) * 1.1 : Math.min(72, (W / Math.max(4, s.length * 0.62)) * 0.7)) : +o.size;
      const w = font.widthOfTextAtSize(s, size);
      const put = (cx, cy) => {
        const x = cx - (Math.cos(ang) * w) / 2 + (Math.sin(ang) * size) / 3,
          y = cy - (Math.sin(ang) * w) / 2 - (Math.cos(ang) * size) / 3;
        const [px, py] = at(x, y);
        pg.drawText(s, { x: px, y: py, size, font, rotate: PDFLib.degrees(rot + (ang * 180) / Math.PI), color: hex(o.color || '#B42318'), opacity: op });
      };
      if (o.layout === 'tile') for (const [x, y] of tiles(W, H, w * 0.75, w * 0.55)) put(x + w * 0.375, y + w * 0.275);
      else put(W / 2, o.layout === 'bottom' ? 28 + size / 2 : H / 2);
    }
    return { bytes: await pdf.save({ useObjectStreams: true }), pages: idx.length, total: pages.length };
  }
  function tiles(W, H, w, h) {
    const out = [];
    const sx = w * 1.6,
      sy = h * 1.9;
    for (let y = sy * 0.3; y < H; y += sy) for (let x = ((Math.round(y / sy) % 2) * sx) / 2 - sx * 0.2; x < W; x += sx) out.push([x, y]);
    return out;
  }
  return { apply, pagesOf };
})();

export async function startFiligrana(stage, files) {
  const file = files[0];
  const doc = await withBusy('Apertura del documento…', () => openPdf(file));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('file360.filigrana') || '{}');
  } catch {}
  const o = {
    kind: 'text',
    text: 'COPIA',
    color: '#B42318',
    opacity: 20,
    size: 'auto',
    layout: 'diag',
    pages: 'all',
    range: '',
    image: null,
    ...saved,
    image: null,
  };
  // le pagine selezionate in «Pagine», se ce ne sono per questo documento
  if (Scelte.prendi(N)) Object.assign(o, { pages: 'range', range: Scelte.testo(N) });
  const save = () => {
    try {
      const { image, ...rest } = o;
      localStorage.setItem('file360.filigrana', JSON.stringify(rest));
    } catch {}
  };
  const cv = h('canvas', { class: 'fl-cv', role: 'img', 'aria-label': 'Anteprima della prima pagina con la filigrana' });
  const info = h('div', { class: 'muted small', style: { textAlign: 'center', marginTop: '10px' } });
  let tok = 0;
  async function preview() {
    const my = ++tok;
    try {
      let idx;
      try {
        idx = Filigrana.pagesOf(o, N);
      } catch (e) {
        info.textContent = e.message;
        return;
      }
      const first = idx[0] ?? 0;
      const one = await PDFLib.PDFDocument.create();
      const src = await PDFLib.PDFDocument.load(doc.bytes, { ignoreEncryption: true });
      const [pg] = await one.copyPages(src, [first]);
      one.addPage(pg);
      const r = await Filigrana.apply(await one.save(), o, [0]);
      if (my !== tok) return;
      const d = await pdfDocument({ data: r.bytes, isEvalSupported: false }).promise,
        page = await d.getPage(1);
      const v0 = page.getViewport({ scale: 1 }),
        k = Math.min(560 / v0.width, 680 / v0.height) * (window.devicePixelRatio || 1),
        vp = page.getViewport({ scale: k });
      cv.width = vp.width;
      cv.height = vp.height;
      cv.style.width = vp.width / (window.devicePixelRatio || 1) + 'px';
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      d.destroy?.();
      info.textContent = `Anteprima della pagina ${first + 1} · filigrana su ${plural(idx.length, 'pagina', 'pagine')} di ${N}`;
    } catch (e) {
      info.textContent = Errors.explain(e).text;
    }
  }
  let t = 0;
  const later = () => {
    save();
    clearTimeout(t);
    t = setTimeout(preview, 180);
  };
  const txt = h('input', {
    class: 'input',
    value: o.text,
    maxlength: 60,
    oninput: () => {
      o.text = txt.value;
      later();
    },
  });
  const col = h('input', {
    type: 'color',
    class: 'ed-col',
    value: o.color,
    'aria-label': 'Colore',
    oninput: () => {
      o.color = col.value;
      later();
    },
  });
  const op = h('input', {
      type: 'range',
      min: 5,
      max: 80,
      value: o.opacity,
      'aria-label': 'Intensità',
      oninput: () => {
        o.opacity = +op.value;
        opv.textContent = op.value + '%';
        later();
      },
    }),
    opv = h('span', { class: 'muted small' }, o.opacity + '%');
  const imgIn = h('input', {
    type: 'file',
    accept: 'image/png,image/jpeg',
    hidden: true,
    onchange: async () => {
      const f = imgIn.files[0];
      if (!f) return;
      const b = new Uint8Array(await f.arrayBuffer());
      o.image = { bytes: b, kind: b[0] === 0x89 ? 'png' : 'jpg', name: f.name };
      o.kind = 'image';
      imgName.textContent = f.name;
      drawKind();
      later();
    },
  });
  const imgName = h('span', { class: 'muted small' }, 'nessuna immagine');
  const textBox = h(
    'div',
    {},
    h('label', { class: 'field' }, 'Testo', txt),
    h('div', { class: 'row', style: { gap: '10px', alignItems: 'center', marginTop: '8px' } }, h('span', { class: 'small' }, 'Colore'), col),
  );
  const imgBox = h(
    'div',
    {},
    h(
      'div',
      { class: 'row', style: { gap: '10px', alignItems: 'center' } },
      h('button', { class: 'btn sm', onclick: () => imgIn.click() }, ic('image', 16), 'Scegli un’immagine'),
      imgName,
      imgIn,
    ),
    h('div', { class: 'muted small', style: { marginTop: '6px' } }, 'Un logo o un timbro in PNG (meglio con lo sfondo trasparente) o JPG.'),
  );
  const drawKind = () => {
    textBox.hidden = o.kind !== 'text';
    imgBox.hidden = o.kind !== 'image';
  };
  const rng = h('input', {
    class: 'input',
    placeholder: 'es. 1-3, 5',
    value: o.range,
    oninput: () => {
      o.range = rng.value;
      later();
    },
  });
  const rngBox = h('div', { style: { marginTop: '8px' }, hidden: o.pages !== 'range' }, rng);
  drawKind();
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 16px' } },
      h('div', { class: 'fl-page' }, cv),
      info,
    ),
    [
      sec(
        'Filigrana',
        seg(
          [
            ['text', 'Testo'],
            ['image', 'Immagine'],
          ],
          o.kind,
          v => {
            o.kind = v;
            drawKind();
            later();
          },
        ),
        textBox,
        imgBox,
      ),
      sec(
        'Disposizione',
        seg(
          [
            ['diag', 'Diagonale'],
            ['center', 'Al centro'],
            ['bottom', 'In basso'],
            ['tile', 'Ripetuta'],
          ],
          o.layout,
          v => {
            o.layout = v;
            later();
          },
        ),
      ),
      sec(
        'Intensità',
        h('div', { class: 'row', style: { gap: '10px', alignItems: 'center' } }, op, opv),
        h('div', { class: 'muted small' }, 'Più è leggera, meno disturba la lettura; intorno al 20% resta visibile anche in stampa.'),
      ),
      sec(
        'Pagine',
        seg(
          [
            ['all', 'Tutte'],
            ['odd', 'Dispari'],
            ['even', 'Pari'],
            ['range', 'Scegli'],
          ],
          o.pages,
          v => {
            o.pages = v;
            rngBox.hidden = v !== 'range';
            later();
          },
        ),
        rngBox,
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('type', 18), 'Applica la filigrana')],
  );
  preview();
  async function run() {
    if (o.kind === 'image' && !o.image) return toast('Scegli prima l’immagine da usare come filigrana', 'error');
    if (o.kind === 'text' && !o.text.trim()) return toast('Scrivi il testo della filigrana', 'error');
    await withBusy('Filigrana…', async () => {
      const r = await Filigrana.apply(doc.bytes, o);
      showResult([{ name: doc.base + ' - filigrana.pdf', bytes: r.bytes, info: `filigrana su ${plural(r.pages, 'pagina', 'pagine')}` }], {
        title: 'Filigrana applicata',
        note: `${o.kind === 'text' ? `«${o.text}»` : 'Immagine'} al ${o.opacity}% su ${plural(r.pages, 'pagina', 'pagine')} di ${r.total}. Il testo del documento resta selezionabile.`,
      });
    });
  }
}
