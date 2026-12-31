import { Scelte, openPdf, parseRanges, sec, workspace } from '../app/attrezzi-pdf.js';
import { DPR, carica, pdfSafe, plural, seg, showResult, toast } from '../app/avvio.js';
import { Flow, docAttivo } from '../app/documento-attivo.js';
import { h, ic } from '../app/fondamenta.js';
import { withBusy } from '../app/lavori.js';
import { PDFLib } from '../app/librerie.js';
import { onLeave } from '../app/navigazione.js';
import { Viewer } from '../app/visore.js';
import { senzaFiligrana, togliFiligrana } from './filigrana/togli.js';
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
  /* dove va la filigrana su una pagina W×H (coordinate dal basso, come nel PDF): la stessa per il PDF e per l'anteprima.
     largo(s, corpo) → larghezza del testo; img → { width, height } */
  function posti(o, W, H, largo, s, img) {
    if (o.kind === 'image') {
      if (!img) return [];
      const k = ((o.size === 'auto' ? 0.5 : +o.size / 100) * Math.min(W, H)) / Math.max(img.width, img.height);
      const w = img.width * k,
        hh = img.height * k;
      const spots = o.layout === 'tile' ? tiles(W, H, w, hh) : [[(W - w) / 2, o.layout === 'bottom' ? 28 : (H - hh) / 2]];
      return spots.map(([x, y]) => ({ x, y, w, h: hh }));
    }
    const diag = o.layout === 'diag' || o.layout === 'tile',
      ang = diag ? Math.atan2(H, W) : 0;
    const size =
      o.size === 'auto'
        ? diag
          ? (Math.min(W, H) / Math.max(4, s.length * 0.62)) * (o.layout === 'tile' ? 0.5 : 1.1)
          : Math.min(72, (W / Math.max(4, s.length * 0.62)) * 0.7)
        : +o.size;
    const w = largo(s, size);
    const put = (cx, cy) => ({
      x: cx - (Math.cos(ang) * w) / 2 + (Math.sin(ang) * size) / 3,
      y: cy - (Math.sin(ang) * w) / 2 - (Math.cos(ang) * size) / 3,
      w,
      size,
      ang,
    });
    if (o.layout === 'tile') return tiles(W, H, w * 0.75, w * 0.55).map(([x, y]) => put(x + w * 0.375, y + w * 0.275));
    return [put(W / 2, o.layout === 'bottom' ? 28 + size / 2 : H / 2)];
  }
  const opaco = o => Math.max(0.03, Math.min(1, (+o.opacity || 20) / 100));
  // o: { kind: 'text'|'image', text, color, opacity (0-100), size: 'auto'|numero, layout: 'diag'|'center'|'bottom'|'tile', image: {bytes, kind}, pages, range }
  async function apply(bytes, o, only = null) {
    o = { kind: 'text', size: 'auto', layout: 'diag', pages: 'all', ...o };
    const pdf = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const pages = pdf.getPages(),
      idx = only ?? pagesOf(o, pages.length);
    const font = await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    let img = null;
    if (o.kind === 'image' && o.image) img = o.image.kind === 'png' ? await pdf.embedPng(o.image.bytes) : await pdf.embedJpg(o.image.bytes);
    const opacity = opaco(o),
      s = pdfSafe(font, o.text || 'COPIA'),
      color = hex(o.color || '#B42318');
    // racchiusa come «artefatto filigrana» (come fa Acrobat): chi legge ad alta voce la salta e si può togliere anche dopo
    const { PDFOperator: Op, PDFOperatorNames: Nomi } = PDFLib,
      segno = PDFLib.PDFDict.fromMapWithContext(new Map(), pdf.context);
    segno.set(PDFLib.PDFName.of('Type'), PDFLib.PDFName.of('Pagination'));
    segno.set(PDFLib.PDFName.of('Subtype'), PDFLib.PDFName.of('Watermark'));
    for (const i of idx) {
      const pg = pages[i];
      if (!pg) continue;
      const { W, H, at, rot } = frame(pg);
      pg.pushOperators(Op.of(Nomi.BeginMarkedContentSequence, [PDFLib.PDFName.of('Artifact'), segno]));
      for (const p of posti(o, W, H, (t, c) => font.widthOfTextAtSize(t, c), s, img)) {
        const [x, y] = at(p.x, p.y);
        if (img) pg.drawImage(img, { x, y, width: p.w, height: p.h, rotate: PDFLib.degrees(rot), opacity });
        else pg.drawText(s, { x, y, size: p.size, font, rotate: PDFLib.degrees(rot + (p.ang * 180) / Math.PI), color, opacity });
      }
      pg.pushOperators(PDFLib.endMarkedContent());
    }
    return { bytes: await pdf.save({ useObjectStreams: true }), pages: idx.length, total: pages.length };
  }
  /* la stessa filigrana su un canvas, subito: font = HelveticaBold di pdf-lib (per le larghezze), img = immagine già letta */
  function disegna(cv, o, W, H, k, font, img) {
    cv.width = Math.round(W * k);
    cv.height = Math.round(H * k);
    const x = cv.getContext('2d'),
      s = o.kind === 'image' ? '' : pdfSafe(font, o.text || '');
    if (o.kind !== 'image' && !s.trim()) return;
    for (const p of posti(o, W, H, (t, c) => font.widthOfTextAtSize(t, c), s, img)) {
      x.save();
      x.globalAlpha = opaco(o);
      x.scale(k, k);
      x.translate(p.x, H - p.y);
      if (o.kind === 'image') x.drawImage(img, 0, -p.h, p.w, p.h);
      else {
        x.rotate(-p.ang);
        x.font = `700 ${p.size}px Helvetica, Arial, "Liberation Sans", sans-serif`;
        x.fillStyle = o.color || '#B42318';
        x.scale(p.w / (x.measureText(s).width || p.w), 1); // larga quanto nel PDF anche se il carattere del computer è un altro
        x.fillText(s, 0, 0);
      }
      x.restore();
    }
  }
  function tiles(W, H, w, h) {
    const out = [];
    const sx = w * 1.6,
      sy = h * 1.9;
    for (let y = sy * 0.3; y < H; y += sy) for (let x = ((Math.round(y / sy) % 2) * sx) / 2 - sx * 0.2; x < W; x += sx) out.push([x, y]);
    return out;
  }
  return { apply, pagesOf, disegna, togli: togliFiligrana, senza: senzaFiligrana };
})();

export async function startFiligrana(stage, files) {
  const file = files[0];
  const doc = await withBusy('Apertura del documento…', () => openPdf(file), { apre: true });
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
  const cambio = Flow.daCambiare('filigrana');
  if (cambio) Object.assign(o, cambio.opz);
  // le pagine selezionate in «Pagine», se ce ne sono per questo documento
  else if (Scelte.prendi(N)) Object.assign(o, { pages: 'range', range: Scelte.testo(N) });
  const save = () => {
    try {
      const { image, ...rest } = o;
      localStorage.setItem('file360.filigrana', JSON.stringify(rest));
    } catch {}
  };
  // appena messa: dal menu si può togliere e rifare, senza sommarne due
  const gia = !cambio && docAttivo.fromSession && Flow.fatto('filigrana');
  const info = h('div', { class: 'muted small', 'aria-live': 'polite', style: { marginTop: '8px' } });
  // l'anteprima è la filigrana vera disegnata sopra le pagine (quella grande e le miniature), a ogni tasto
  const font = await (await PDFLib.PDFDocument.create()).embedFont(PDFLib.StandardFonts.HelveticaBold);
  let img = o.image ? await createImageBitmap(new Blob([o.image.bytes])).catch(() => null) : null,
    scelte = new Set(),
    viva = !gia; // già messa: la pagina la mostra com'è, l'anteprima torna al primo ritocco
  const v = new Viewer(doc, {
    miniature: true,
    onOverlay: (pi, ov, z, W, H, mini) => {
      const c =
        ov.firstChild ||
        h('canvas', { class: mini ? '' : 'fl-cv', style: { width: '100%', height: '100%', display: 'block', background: 'none', boxShadow: 'none' } });
      if (!c.parentNode) {
        if (!mini) Object.assign(c, { role: 'img', ariaLabel: 'Anteprima della filigrana sulla pagina' });
        ov.append(c);
      }
      c.style.opacity = viva && scelte.has(pi) ? 1 : 0;
      if (scelte.has(pi) || !mini) Filigrana.disegna(c, o, W, H, z * DPR(), font, img);
    },
  });
  const later = ritocco => {
    if (ritocco !== false) viva = true;
    save();
    try {
      const idx = Filigrana.pagesOf(o, N);
      scelte = new Set(idx);
      info.textContent = `Filigrana su ${plural(idx.length, 'pagina', 'pagine')} di ${N}`;
      if (idx.length && !scelte.has(v.page - 1)) v.go(idx[0] + 1);
    } catch (e) {
      info.textContent = e.message;
    }
    v.refresh();
  };
  const punto = () => v.mostra(o.layout === 'bottom' ? 1 : 0.5);
  onLeave(() => v.destroy());
  Flow.trackTool(() => JSON.stringify({ ...o, image: o.image?.name }));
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
      img = await createImageBitmap(f).catch(() => null);
      o.kind = 'image';
      imgName.textContent = f.name;
      drawKind();
      later();
    },
  });
  const imgName = h('span', { class: 'muted small' }, o.image?.name || 'nessuna immagine');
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
  const ws = workspace(
    stage,
    h('div', { class: 'ws-main vw' }, v.el),
    [
      gia
        ? h(
            'div',
            { class: 'hint' },
            'La filigrana è già nel documento. ',
            h('button', { type: 'button', class: 'linkish', onclick: () => carica('Passaggi').then(m => m.Passaggi.cambia(gia)) }, 'Cambiala'),
          )
        : null,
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
            ['center', 'Centro'],
            ['bottom', 'In basso'],
            ['tile', 'Ripetuta'],
          ],
          o.layout,
          v => {
            o.layout = v;
            later();
            punto();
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
        info,
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('type', 18), 'Applica la filigrana')],
  );
  // sul telefono l'anteprima resta ferma in alto, sul punto dove cade la filigrana
  v.ferma(ws);
  punto();
  later(false);
  await v.render();
  async function run() {
    if (o.kind === 'image' && !o.image) return toast('Scegli prima l’immagine da usare come filigrana', 'error');
    if (o.kind === 'text' && !o.text.trim()) return toast('Scrivi il testo della filigrana', 'error');
    await withBusy('Filigrana…', async () => {
      const r = await Filigrana.apply(doc.bytes, o);
      showResult(
        [
          {
            name: doc.base + ' - filigrana.pdf',
            bytes: r.bytes,
            info: `filigrana su ${plural(r.pages, 'pagina', 'pagine')}`,
            passo: { fai: 'filigrana', opz: { ...o } },
          },
        ],
        {
          title: 'Filigrana applicata',
          note: `${o.kind === 'text' ? `«${o.text}»` : 'Immagine'} al ${o.opacity}% su ${plural(r.pages, 'pagina', 'pagine')} di ${r.total}. Il testo del documento resta selezionabile.`,
        },
      );
    });
  }
}
