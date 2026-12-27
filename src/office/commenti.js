import { openPdf, sec, storiaModifiche, workspace } from '../app/attrezzi-pdf.js';
import { download, pdfSafe, plural, showResult } from '../app/avvio.js';
import { Flow, docAttivo } from '../app/documento-attivo.js';
import { aggiungiStile, h, ic, pigro } from '../app/fondamenta.js';
import { withBusy } from '../app/lavori.js';
import { PDFLib, pdfjsLib } from '../app/librerie.js';
import { Viewer } from '../app/visore.js';
import STILE_DEL_MODULO from '../stile/moduli/office-commenti.css';
aggiungiStile(STILE_DEL_MODULO, 'office-commenti');
/* Commenti sul PDF */
/* ---------- Commenti e note: annotazioni PDF vere (le leggono Acrobat, Anteprima, i browser) ----------
   Nota (icona con il commento), Evidenzia / Sottolinea / Barra (sul testo vero: il segno segue le righe del testo;
   sulle scansioni segue il riquadro tracciato), Testo (un commento scritto sulla pagina). Ogni annotazione ha autore,
   data, colore e il suo aspetto disegnato (/AP), così appare uguale in ogni programma. Si può scaricare anche il
   riepilogo dei commenti, con il testo evidenziato accanto. */
const Annota = pigro(() => {
  const { PDFName, PDFString, PDFHexString, PDFNumber, PDFArray } = PDFLib;
  const N = s => PDFName.of(s);
  const COL = { note: '#F7C843', highlight: '#FFE14D', underline: '#2E90FA', strike: '#E0453A', box: '#E0453A' };
  const rgbOf = c => {
    const n = parseInt(String(c).replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  const pdfDate = d => {
    const p = n => String(n).padStart(2, '0');
    return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  };
  // righe di testo della pagina toccate dal riquadro: un rettangolo per riga, ristretto alla parte coperta
  function quadsFor(items, r) {
    // parole con la loro posizione (larghezza proporzionale ai caratteri del pezzo di testo)
    const words = [];
    for (const it of items) {
      const n = it.str.length || 1,
        cw = (it.x1 - it.x0) / n;
      let m;
      const re = /\S+/g;
      while ((m = re.exec(it.str))) words.push({ t: m[0], x0: it.x0 + m.index * cw, x1: it.x0 + (m.index + m[0].length) * cw, y0: it.y0, y1: it.y1 });
    }
    const hit = words.filter(w => w.x1 > r.x0 && w.x0 < r.x1 && w.y1 > r.y0 && w.y0 < r.y1);
    if (!hit.length) return { quads: [[r.x0, r.y0, r.x1, r.y1]], text: '' };
    // una riga per ogni linea di testo toccata; il segno va da inizio della prima a fine dell'ultima parola toccata
    const lines = [];
    for (const w of hit.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
      const l = lines.find(L => Math.abs((L.y0 + L.y1) / 2 - (w.y0 + w.y1) / 2) < (w.y1 - w.y0) * 0.5);
      if (l) {
        l.x0 = Math.min(l.x0, w.x0);
        l.x1 = Math.max(l.x1, w.x1);
        l.y0 = Math.min(l.y0, w.y0);
        l.y1 = Math.max(l.y1, w.y1);
        l.w.push(w);
      } else lines.push({ x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, w: [w] });
    }
    return {
      quads: lines.map(l => [l.x0 - 0.5, l.y0, l.x1 + 0.5, l.y1]),
      text: lines
        .map(l =>
          l.w
            .sort((a, b) => a.x0 - b.x0)
            .map(w => w.t)
            .join(' '),
        )
        .join(' ')
        .trim(),
    };
  }
  // pezzi di testo della pagina, in punti (origine in alto a sinistra, come lo schermo)
  async function textItems(pdfjs, p) {
    const pg = await pdfjs.getPage(p),
      vp = pg.getViewport({ scale: 1 }),
      tc = await pg.getTextContent();
    return tc.items
      .filter(i => i.str)
      .map(i => {
        const t = pdfjsLib.Util.transform(vp.transform, i.transform);
        const h = Math.hypot(t[2], t[3]) || 10;
        return { str: i.str, x0: t[4], x1: t[4] + i.width * vp.scale, y0: t[5] - h * 0.85, y1: t[5] + h * 0.2 };
      });
  }
  // salvataggio: le annotazioni nel PDF, con l'aspetto disegnato
  async function save(bytes, anns, author) {
    const pdf = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const ctx = pdf.context,
      now = pdfDate(new Date());
    const helv = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));
    const measure = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    const form = (bbox, ops, res = {}) => ctx.register(ctx.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: bbox, Resources: ctx.obj(res) }));
    for (const a of anns) {
      const page = pdf.getPage(a.page - 1);
      const vp = a.vp; // vp: da schermo a coordinate PDF (tiene conto della rotazione)
      const P = (x, y) => vp.convertToPdfPoint(x, y);
      const rectOf = q => {
        const [ax, ay] = P(q[0], q[1]),
          [bx, by] = P(q[2], q[3]);
        return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
      };
      const [r, g, b] = rgbOf(a.color || COL[a.kind]);
      const base = {
        Type: 'Annot',
        F: 4,
        P: page.ref,
        C: [r, g, b],
        T: PDFHexString.fromText(author || 'file360'),
        M: PDFString.of(now),
        CreationDate: PDFString.of(now),
        NM: PDFString.of('file360-' + a.id),
        Contents: PDFHexString.fromText(a.text || ''),
      };
      let d;
      if (a.kind === 'note') {
        const [x, y] = P(a.x, a.y),
          R = [x, y - 20, x + 20, y];
        const ap = form(
          [0, 0, 20, 20],
          `${r} ${g} ${b} rg 0.25 0.2 0.1 RG 0.8 w 1 4 18 15 re B 0.25 0.2 0.1 rg 4 13 12 1.2 re f 4 10 12 1.2 re f 4 7 8 1.2 re f 5 4 m 5 0.5 l 9 4 l f`,
        );
        d = ctx.obj({ ...base, Subtype: 'Text', Rect: R, Name: 'Comment', Open: false, AP: ctx.obj({ N: ap }) });
      } else if (a.kind === 'box') {
        const R = rectOf([a.x0, a.y0, a.x1, a.y1]),
          w = R[2] - R[0],
          hh = R[3] - R[1],
          size = 11,
          lead = 13.5;
        // il testo va a capo dentro il riquadro (misurato con Helvetica)
        const words = pdfSafe(measure, a.text || '').split(/\s+/);
        const lines = [];
        let cur = '';
        for (const wd of words) {
          const t = cur ? cur + ' ' + wd : wd;
          if (measure.widthOfTextAtSize(t, size) > w - 8 && cur) {
            lines.push(cur);
            cur = wd;
          } else cur = t;
        }
        if (cur) lines.push(cur);
        const esc = s => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
        const txt = lines
          .map((l, k) => `BT /Helv ${size} Tf ${r * 0.55} ${g * 0.55} ${b * 0.55} rg 4 ${hh - 4 - size - k * lead} Td (${esc(l)}) Tj ET`)
          .join(' ');
        const ap = form([0, 0, w, hh], `1 1 1 rg ${r} ${g} ${b} RG 1 w 0.5 0.5 ${w - 1} ${hh - 1} re B ${txt}`, { Font: ctx.obj({ Helv: helv }) });
        d = ctx.obj({
          ...base,
          Subtype: 'FreeText',
          Rect: R,
          DA: PDFString.of(`/Helv ${size} Tf ${r * 0.55} ${g * 0.55} ${b * 0.55} rg`),
          AP: ctx.obj({ N: ap }),
        });
      } else {
        const rects = a.quads.map(rectOf);
        const R = [Math.min(...rects.map(q => q[0])), Math.min(...rects.map(q => q[1])), Math.max(...rects.map(q => q[2])), Math.max(...rects.map(q => q[3]))];
        const qp = rects.flatMap(q => [q[0], q[3], q[2], q[3], q[0], q[1], q[2], q[1]]);
        const rel = q => [q[0] - R[0], q[1] - R[1], q[2] - q[0], q[3] - q[1]];
        let ops,
          res = {};
        if (a.kind === 'highlight') {
          ops =
            `/G0 gs ${r} ${g} ${b} rg ` +
            rects
              .map(
                q =>
                  rel(q)
                    .map(v => v.toFixed(2))
                    .join(' ') + ' re f',
              )
              .join(' ');
          res = { ExtGState: ctx.obj({ G0: ctx.obj({ BM: 'Multiply', CA: 1, ca: 1 }) }) };
        } else {
          ops =
            `${r} ${g} ${b} RG 1.2 w ` +
            rects
              .map(q => {
                const [x, y, w, hh] = rel(q);
                const yy = a.kind === 'underline' ? y + hh * 0.08 : y + hh * 0.45;
                return `${x.toFixed(2)} ${yy.toFixed(2)} m ${(x + w).toFixed(2)} ${yy.toFixed(2)} l S`;
              })
              .join(' ');
        }
        const ap = form([0, 0, R[2] - R[0], R[3] - R[1]], ops, res);
        d = ctx.obj({
          ...base,
          Subtype: { highlight: 'Highlight', underline: 'Underline', strike: 'StrikeOut' }[a.kind],
          Rect: R,
          QuadPoints: qp,
          AP: ctx.obj({ N: ap }),
        });
      }
      const ref = ctx.register(d);
      const annots = page.node.Annots();
      if (annots) annots.push(ref);
      else page.node.set(N('Annots'), ctx.obj([ref]));
    }
    return pdf.save({ useObjectStreams: true });
  }
  function summary(anns, author, name) {
    const K = { note: 'Nota', highlight: 'Evidenziato', underline: 'Sottolineato', strike: 'Barrato', box: 'Commento sulla pagina' };
    return (
      `Commenti a «${name}»${author ? ' · ' + author : ''} · ${new Date().toLocaleDateString('it-IT')}\n\n` +
      [...anns]
        .sort((a, b) => a.page - b.page || (a.y ?? a.y0 ?? 0) - (b.y ?? b.y0 ?? 0))
        .map((a, k) => `${k + 1}. Pagina ${a.page} · ${K[a.kind]}${a.quote ? `\n   «${a.quote}»` : ''}${a.text ? `\n   ${a.text}` : ''}`)
        .join('\n\n') +
      '\n'
    );
  }
  return { quadsFor, textItems, save, summary, COL };
});

export async function startAnnota(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  let author = '';
  try {
    author = localStorage.getItem('file360.annota.autore') || '';
  } catch {}
  const st = { mode: 'highlight', anns: [], sel: null };
  let seq = 0;
  const items = new Map(),
    vps = new Map();
  const itemsOf = async p => {
    if (!items.has(p)) items.set(p, await Annota.textItems(doc.pdfjs, p));
    return items.get(p);
  };
  const vpOf = async p => {
    if (!vps.has(p)) vps.set(p, (await doc.pdfjs.getPage(p)).getViewport({ scale: 1 }));
    return vps.get(p);
  };
  // commenti già nel file: si mostrano nell'elenco (restano nel PDF)
  const existing = [];
  (async () => {
    for (let p = 1; p <= Math.min(doc.numPages, 200); p++) {
      const an = await (await doc.pdfjs.getPage(p)).getAnnotations();
      for (const a of an)
        if (/^(Text|Highlight|Underline|StrikeOut|FreeText|Squiggly)$/.test(a.subtype) && (a.contentsObj?.str || a.contents))
          existing.push({ page: p, kind: a.subtype, text: a.contentsObj?.str || a.contents, author: a.titleObj?.str || '' });
    }
    drawList();
  })().catch(() => {});
  const MODES = [
    ['highlight', 'highlight', 'Evidenzia'],
    ['underline', 'type', 'Sottolinea'],
    ['strike', 'x', 'Barra'],
    ['note', 'comment', 'Nota'],
    ['box', 'textbox', 'Testo'],
  ];
  const modeBar = h('div', { class: 'seg an-modes', role: 'toolbar', 'aria-label': 'Tipo di commento' });
  const drawModes = () =>
    modeBar.replaceChildren(
      ...MODES.map(([k, icn, l]) =>
        h(
          'button',
          {
            class: st.mode === k ? 'on' : '',
            'aria-pressed': String(st.mode === k),
            onclick: () => {
              st.mode = k;
              drawModes();
            },
          },
          ic(icn, 16),
          l,
        ),
      ),
    );
  drawModes();
  const viewer = new Viewer(doc, { tools: [modeBar], onOverlay: draw, fit: 'width' });
  function draw(i, ov, k) {
    ov.replaceChildren();
    for (const a of st.anns.filter(a => a.page === i + 1)) {
      const col = Annota.COL[a.kind],
        sel = st.sel === a.id;
      const pick = e => {
        e.stopPropagation();
        st.sel = a.id;
        drawList(true);
        draw(i, ov, k);
      };
      if (a.kind === 'note')
        ov.append(
          h(
            'button',
            {
              class: 'an-note' + (sel ? ' sel' : ''),
              title: a.text || 'Nota',
              'aria-label': `Nota: ${a.text || 'senza testo'}`,
              style: { left: a.x * k + 'px', top: a.y * k + 'px', background: col },
              onclick: pick,
            },
            ic('comment', 14),
          ),
        );
      else if (a.kind === 'box')
        ov.append(
          h(
            'div',
            {
              class: 'an-box' + (sel ? ' sel' : ''),
              style: {
                left: a.x0 * k + 'px',
                top: a.y0 * k + 'px',
                width: (a.x1 - a.x0) * k + 'px',
                height: (a.y1 - a.y0) * k + 'px',
                borderColor: col,
                fontSize: 11 * k + 'px',
              },
              onclick: pick,
            },
            a.text || '',
          ),
        );
      else
        for (const q of a.quads)
          ov.append(
            h('div', {
              class: 'an-mk ' + a.kind + (sel ? ' sel' : ''),
              style: { left: q[0] * k + 'px', top: q[1] * k + 'px', width: (q[2] - q[0]) * k + 'px', height: (q[3] - q[1]) * k + 'px', '--c': col },
              onclick: pick,
            }),
          );
    }
    if (drag)
      ov.append(
        h('div', {
          class: 'an-drag',
          style: {
            left: Math.min(drag.x0, drag.x1) * k + 'px',
            top: Math.min(drag.y0, drag.y1) * k + 'px',
            width: Math.abs(drag.x1 - drag.x0) * k + 'px',
            height: Math.abs(drag.y1 - drag.y0) * k + 'px',
          },
        }),
      );
  }
  let drag = null;
  viewer.overlay.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.an-note, .an-box, .an-mk')) return;
    const p = viewer.toPt(e);
    if (st.mode === 'note') {
      add({ kind: 'note', x: p.x, y: p.y, text: '' });
      return;
    }
    drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    viewer.overlay.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  viewer.overlay.addEventListener('pointermove', e => {
    if (!drag) return;
    const p = viewer.toPt(e);
    drag.x1 = p.x;
    drag.y1 = p.y;
    viewer.refresh();
  });
  viewer.overlay.addEventListener('pointerup', async e => {
    if (!drag) return;
    const d = drag;
    drag = null;
    viewer.refresh();
    const r = { x0: Math.min(d.x0, d.x1), y0: Math.min(d.y0, d.y1), x1: Math.max(d.x0, d.x1), y1: Math.max(d.y0, d.y1) };
    if (st.mode === 'box') {
      if (r.x1 - r.x0 < 12 || r.y1 - r.y0 < 10) {
        r.x1 = r.x0 + 180;
        r.y1 = r.y0 + 48;
      }
      add({ kind: 'box', ...r, text: '' });
      return;
    }
    if (r.x1 - r.x0 < 3 && r.y1 - r.y0 < 3) return;
    const { quads, text } = Annota.quadsFor(await itemsOf(viewer.page), r);
    add({ kind: st.mode, quads, quote: text, text: '' });
  });
  // annulla, ripeti, ripristina tutto (commenti aggiunti, tolti, testo dei commenti)
  const storia = storiaModifiche({
    get: () => ({ anns: st.anns.map(({ vp, ...x }) => x), seq }),
    set: v => {
      st.anns = v.anns.map(x => ({ ...x, vp: vps.get(x.page) }));
      seq = v.seq;
      st.sel = null;
      viewer.refresh();
      drawList();
    },
    cosa: 'documento',
  });
  async function add(a) {
    const vp = await vpOf(viewer.page);
    storia.prima();
    a.id = ++seq;
    a.page = viewer.page;
    a.vp = vp;
    st.anns.push(a);
    st.sel = a.id;
    viewer.refresh();
    drawList(true);
  }
  const list = h('div', { class: 'an-list' });
  const K = { note: 'Nota', highlight: 'Evidenziato', underline: 'Sottolineato', strike: 'Barrato', box: 'Testo sulla pagina' };
  function drawList(focus = false) {
    const rows = [...st.anns]
      .sort((a, b) => a.page - b.page || a.id - b.id)
      .map(a => {
        const ta = h('textarea', {
          class: 'input',
          rows: 2,
          placeholder: a.kind === 'box' ? 'Testo da scrivere sulla pagina' : 'Commento (facoltativo)',
          'aria-label': `Commento: ${K[a.kind]}, pagina ${a.page}`,
          onfocus: () => storia.prima(),
          oninput: () => {
            a.text = ta.value;
            if (a.kind === 'box' || a.kind === 'note') viewer.refresh();
          },
        });
        ta.value = a.text || '';
        if (focus && st.sel === a.id) setTimeout(() => ta.focus(), 30);
        return h(
          'div',
          { class: 'an-row' + (st.sel === a.id ? ' sel' : ''), role: 'listitem' },
          h(
            'div',
            { class: 'an-head' },
            h('i', { class: 'an-dot', style: { background: Annota.COL[a.kind] } }),
            h(
              'button',
              {
                class: 'linkbtn',
                onclick: () => {
                  viewer.go(a.page);
                  st.sel = a.id;
                  viewer.refresh();
                  drawList();
                },
              },
              `${K[a.kind]} · p. ${a.page}`,
            ),
            h(
              'button',
              {
                class: 'icon-btn',
                title: 'Elimina',
                'aria-label': `Elimina: ${K[a.kind]}, pagina ${a.page}`,
                onclick: () => {
                  storia.prima();
                  st.anns = st.anns.filter(x => x !== a);
                  viewer.refresh();
                  drawList();
                },
              },
              ic('trash', 15),
            ),
          ),
          a.quote ? h('div', { class: 'an-quote small' }, '«' + a.quote.slice(0, 160) + (a.quote.length > 160 ? '…' : '') + '»') : null,
          ta,
        );
      });
    // una lista senza voci si annuncerebbe male
    if (rows.length) list.setAttribute('role', 'list');
    else list.removeAttribute('role');
    list.replaceChildren(
      ...(rows.length
        ? rows
        : [h('div', { class: 'muted small' }, 'Nessun commento ancora: scegli il tipo qui sopra il documento, poi trascina sul testo o tocca la pagina.')]),
      existing.length
        ? h(
            'details',
            { class: 'an-old' },
            h('summary', {}, `${plural(existing.length, 'commento', 'commenti')} già nel file`),
            ...existing.slice(0, 80).map(x => h('div', { class: 'small' }, h('b', {}, `p. ${x.page}`), ` ${x.author ? x.author + ': ' : ''}${x.text}`)),
          )
        : null,
    );
    runBtn.disabled = !st.anns.length;
    riepB.hidden = !st.anns.length;
  }
  const who = h('input', {
    class: 'input',
    value: author,
    placeholder: 'Il tuo nome',
    autocomplete: 'name',
    oninput: () => {
      author = who.value;
      try {
        localStorage.setItem('file360.annota.autore', author);
      } catch {}
    },
  });
  const riepilogo = () => new TextEncoder().encode(Annota.summary(st.anns, author.trim(), doc.name));
  const riepB = h(
    'button',
    {
      type: 'button',
      class: 'btn sm',
      style: { marginTop: '10px' },
      onclick: () => download(riepilogo(), doc.base + ' - riepilogo commenti.txt', 'text/plain'),
    },
    ic('download', 15),
    'Scarica il riepilogo (.txt)',
  );
  const runBtn = h(
    'button',
    { class: 'btn primary big btn-run', onclick: run },
    ic('comment', 18),
    docAttivo.S && !docAttivo.finestra ? 'Applica i commenti' : 'Salva il PDF con i commenti',
  );
  workspace(
    stage,
    h('div', { class: 'ws-main vw' }, viewer.el),
    [
      sec(
        'Autore dei commenti',
        who,
        h('div', { class: 'muted small' }, 'Compare accanto a ogni commento in Acrobat, Anteprima e nei browser; si ricorda su questo dispositivo.'),
      ),
      sec('Commenti', h('div', { class: 'row', style: { gap: '4px', flexWrap: 'wrap', marginBottom: '8px' } }, ...storia.bottoni()), list, riepB),
      h('div', { class: 'hint' }, 'Evidenzia, Sottolinea e Barra seguono le righe del testo che trascini; Nota mette un commento dove tocchi.'),
    ],
    [runBtn],
  );
  drawList();
  viewer.render();
  // nel documento aperto i commenti sono un passaggio: si applica cambiando strumento, si annulla, si riapre per cambiarlo
  const save = () => JSON.stringify(st.anns.map(({ vp, ...x }) => x));
  Flow.trackTool(save, {
    save,
    restore: async s => {
      const l = JSON.parse(s).filter(a => a.page <= doc.numPages);
      for (const a of l) a.vp = await vpOf(a.page);
      st.anns = l;
      seq = Math.max(0, ...l.map(a => a.id));
      if (l.length) viewer.go(l[0].page);
      viewer.refresh();
      drawList();
    },
  });
  async function run() {
    await withBusy('Salvataggio dei commenti…', async () => {
      const bytes = await Annota.save(doc.bytes, st.anns, author.trim());
      showResult(
        [
          {
            name: doc.base + ' - commenti.pdf',
            bytes,
            info: plural(st.anns.length, 'commento', 'commenti'),
            label: plural(st.anns.length, 'commento aggiunto', 'commenti aggiunti'),
          },
          // nello spazio di lavoro il documento va avanti e basta: il riepilogo si scarica dal pannello
          ...(!docAttivo.S || docAttivo.finestra
            ? [{ name: doc.base + ' - riepilogo commenti.txt', bytes: riepilogo(), type: 'text/plain', info: 'Riepilogo' }]
            : []),
        ],
        {
          version: 0,
          title: 'Commenti salvati',
          zipName: doc.base + ' - commenti.zip',
          note: `${plural(st.anns.length, 'commento', 'commenti')}: si vedono e si rispondono in Acrobat, Anteprima di macOS, Chrome ed Edge.`,
        },
      );
    });
  }
}
