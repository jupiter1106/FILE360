import {
  BASELINE,
  FONT_CSS,
  FONT_LABEL,
  Scelte,
  fontCache,
  hexToRgb,
  measureBaselines,
  openPdf,
  pageTransform,
  parseRanges,
  sec,
  workspace,
} from './attrezzi-pdf.js';
import { checkbox, clamp, loadLib, pdfSafe, saveDoc, seg, showResult, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { withBusy } from './lavori.js';
import { degrees } from './librerie.js';
import { onLeave } from './navigazione.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-organizza-numera.css';
aggiungiStile(STILE_DEL_MODULO, 'app-organizza-numera');
/* Strumenti di pagina: Numerazione (Organizza, Ruota, Unisci e Dividi sono la vista Pagine, in pagine.js) */
/* ----------------------------- NUMERAZIONE ------------------------- */
export async function startNumbers(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  const today = new Date().toLocaleDateString('it-IT');
  const st = {
    num: true,
    pos: 'bc',
    format: 'Pagina {n} di {N}',
    custom: '{n}',
    start: 1,
    header: false,
    hText: doc.base,
    hAlign: 'c',
    footer: false,
    fText: 'Documento riservato · {data}',
    fAlign: 'l',
    font: 'helv',
    size: 10,
    color: '#333333',
    bold: false,
    margin: 12,
    // le pagine selezionate in «Pagine», se ce ne sono per questo documento
    range: Scelte.prendi(N) ? 'range' : 'all',
    rangeText: Scelte.testo(N) || `1-${N}`,
    skipFirst: false,
  };
  const FORMATS = [
    ['{n}', '1'],
    ['Pagina {n}', 'Pagina 1'],
    ['Pagina {n} di {N}', 'Pagina 1 di 12'],
    ['{n} / {N}', '1 / 12'],
    ['- {n} -', '- 1 -'],
    ['Pag. {n}', 'Pag. 1'],
    ['custom', 'Personalizzato…'],
  ];
  const err = h('div', { class: 'err-text' });
  const viewer = new Viewer(doc, { onOverlay: drawPreview });

  function pagesSet() {
    let list;
    if (st.range === 'all') list = Array.from({ length: N }, (_, i) => i + 1);
    else list = [...new Set(parseRanges(st.rangeText, N).flat())].sort((a, b) => a - b);
    if (st.skipFirst) list = list.filter(p => p !== 1);
    return list;
  }
  function slotsFor(pageNo, list) {
    const idx = list.indexOf(pageNo);
    if (idx < 0) return null;
    const n = st.start + idx,
      total = st.start + list.length - 1;
    const fill = s =>
      s
        .replace(/\{n\}/g, n)
        .replace(/\{N\}/g, total)
        .replace(/\{data\}/g, today)
        .replace(/\{file\}/g, doc.base);
    const slots = {};
    const add = (k, s) => {
      s = fill(s).trim();
      if (!s) return;
      slots[k] = slots[k] ? slots[k] + '    ' + s : s;
    };
    if (st.header) add('t' + st.hAlign, st.hText);
    if (st.num) add(st.pos, st.format === 'custom' ? st.custom : st.format);
    if (st.footer) add('b' + st.fAlign, st.fText);
    return slots;
  }
  const mm = v => (v * 72) / 25.4;
  function drawPreview(pi, ov, z) {
    ov.replaceChildren();
    let list;
    try {
      list = pagesSet();
      err.textContent = '';
    } catch (e) {
      err.textContent = e.message;
      return;
    }
    const slots = slotsFor(pi + 1, list);
    if (!slots) return;
    const W = viewer.vw,
      H = viewer.vh,
      m = mm(st.margin),
      S = st.size;
    measureBaselines();
    const kb = BASELINE[st.font + '1'] ?? 0.85;
    for (const [k, text] of Object.entries(slots)) {
      const baseline = k[0] === 't' ? m + S * 0.72 : H - m;
      const el = h(
        'div',
        {
          class: 'num-prev' + (k[1] === 'c' ? ' c' : ''),
          style: {
            top: (baseline - kb * S) * z + 'px',
            fontSize: S * z + 'px',
            fontFamily: FONT_CSS[st.font],
            fontWeight: st.bold ? 700 : 400,
            color: st.color,
          },
        },
        text,
      );
      if (k[1] === 'l') el.style.left = m * z + 'px';
      else if (k[1] === 'c') el.style.left = (W / 2) * z + 'px';
      else el.style.right = m * z + 'px';
      ov.append(el);
    }
  }
  const upd = () => {
    viewer.refresh();
  };
  const posGrid = () => {
    const g = h('div', { class: 'pos-grid' });
    const b = k =>
      h(
        'button',
        {
          class: st.pos === k ? 'on' : '',
          title: {
            tl: 'In alto a sinistra',
            tc: 'In alto al centro',
            tr: 'In alto a destra',
            bl: 'In basso a sinistra',
            bc: 'In basso al centro',
            br: 'In basso a destra',
          }[k],
          style: { justifyItems: k[1] === 'l' ? 'start' : k[1] === 'r' ? 'end' : 'center', padding: '0 8px' },
          onclick: () => {
            st.pos = k;
            g.replaceWith(posGrid());
            upd();
          },
        },
        h('i'),
      );
    g.append(b('tl'), b('tc'), b('tr'), h('div', { class: 'mid' }), b('bl'), b('bc'), b('br'));
    return g;
  };
  const alignSeg = key =>
    seg(
      [
        ['l', 'Sinistra'],
        ['c', 'Centro'],
        ['r', 'Destra'],
      ],
      st[key],
      v => {
        st[key] = v;
        upd();
      },
    );
  const customIn = h('input', {
    class: 'input',
    value: st.custom,
    hidden: true,
    placeholder: 'es. {n} di {N} – {file}',
    oninput: () => {
      st.custom = customIn.value;
      upd();
    },
  });
  const fmtSel = h(
    'select',
    {
      class: 'select',
      onchange: () => {
        st.format = fmtSel.value;
        customIn.hidden = st.format !== 'custom';
        upd();
      },
    },
    FORMATS.map(([v, l]) => h('option', { value: v }, l)),
  );
  fmtSel.value = st.format;
  const numBox = h(
    'div',
    { class: 'sec' },
    posGrid(),
    h('label', { class: 'field' }, 'Formato', fmtSel),
    customIn,
    h(
      'label',
      { class: 'field' },
      'Inizia a contare da',
      h('input', {
        class: 'input',
        type: 'number',
        value: st.start,
        min: 0,
        oninput: e => {
          st.start = parseInt(e.target.value) || 0;
          upd();
        },
      }),
    ),
  );
  const hBox = h(
    'div',
    { class: 'sec', hidden: !st.header },
    h('input', {
      class: 'input',
      value: st.hText,
      oninput: e => {
        st.hText = e.target.value;
        upd();
      },
    }),
    alignSeg('hAlign'),
  );
  const fBox = h(
    'div',
    { class: 'sec', hidden: !st.footer },
    h('input', {
      class: 'input',
      value: st.fText,
      oninput: e => {
        st.fText = e.target.value;
        upd();
      },
    }),
    alignSeg('fAlign'),
  );
  const rangeIn = h('input', {
    class: 'input',
    value: st.rangeText,
    hidden: st.range !== 'range',
    oninput: () => {
      st.rangeText = rangeIn.value;
      upd();
    },
  });
  const fontSel = h(
    'select',
    {
      class: 'select',
      onchange: e => {
        st.font = e.target.value;
        upd();
      },
    },
    Object.entries(FONT_LABEL).map(([v, l]) => h('option', { value: v }, l)),
  );
  const colorIn = h('input', {
    type: 'color',
    value: st.color,
    oninput: e => {
      st.color = e.target.value;
      upd();
    },
  });

  workspace(
    stage,
    h('div', { class: 'ws-main vw' }, viewer.el),
    [
      sec(
        'Numeri di pagina',
        checkbox('Aggiungi la numerazione', st.num, v => {
          st.num = v;
          numBox.hidden = !v;
          upd();
        }),
        numBox,
      ),
      sec(
        'Intestazione',
        checkbox('Aggiungi un’intestazione in alto', st.header, v => {
          st.header = v;
          hBox.hidden = !v;
          upd();
        }),
        hBox,
      ),
      sec(
        'Piè di pagina',
        checkbox('Aggiungi un testo in calce', st.footer, v => {
          st.footer = v;
          fBox.hidden = !v;
          upd();
        }),
        fBox,
      ),
      h(
        'div',
        { class: 'muted small' },
        'Segnaposto: ',
        h('span', { class: 'kbd' }, '{n}'),
        ' pagina, ',
        h('span', { class: 'kbd' }, '{N}'),
        ' totale, ',
        h('span', { class: 'kbd' }, '{data}'),
        ' oggi, ',
        h('span', { class: 'kbd' }, '{file}'),
        ' nome file.',
      ),
      sec(
        'Aspetto',
        h('label', { class: 'field' }, 'Carattere', fontSel),
        h(
          'div',
          { class: 'row' },
          h(
            'label',
            { class: 'field grow' },
            'Dimensione',
            h('input', {
              class: 'input',
              type: 'number',
              min: 5,
              max: 48,
              value: st.size,
              oninput: e => {
                st.size = clamp(+e.target.value || 10, 4, 72);
                upd();
              },
            }),
          ),
          h(
            'label',
            { class: 'field grow' },
            'Margine (mm)',
            h('input', {
              class: 'input',
              type: 'number',
              min: 2,
              max: 60,
              value: st.margin,
              oninput: e => {
                st.margin = clamp(+e.target.value || 12, 0, 100);
                upd();
              },
            }),
          ),
          h('label', { class: 'field' }, 'Colore', colorIn),
        ),
        checkbox('Grassetto', st.bold, v => {
          st.bold = v;
          upd();
        }),
      ),
      sec(
        'Pagine',
        seg(
          [
            ['all', 'Tutte'],
            ['range', 'Intervallo'],
          ],
          st.range,
          v => {
            st.range = v;
            rangeIn.hidden = v !== 'range';
            upd();
          },
        ),
        rangeIn,
        checkbox('Escludi la prima pagina (copertina)', st.skipFirst, v => {
          st.skipFirst = v;
          upd();
        }),
        err,
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('check', 18), 'Applica la numerazione')],
  );
  onLeave(() => viewer.destroy());
  Flow.trackTool(() => JSON.stringify(st));
  requestAnimationFrame(() => viewer.render());

  async function run() {
    let list;
    try {
      list = pagesSet();
    } catch (e) {
      return toast(e.message, 'error');
    }
    if (!st.num && !st.header && !st.footer) return toast('Attiva almeno numerazione, intestazione o piè di pagina', 'error');
    await withBusy(
      'Applicazione in corso…',
      async () => {
        const pdf = await loadLib(doc.bytes);
        const font = await fontCache(pdf)(st.font, st.bold, false);
        const color = hexToRgb(st.color),
          m = mm(st.margin),
          S = st.size;
        pdf.getPages().forEach((page, i) => {
          const slots = slotsFor(i + 1, list);
          if (!slots) return;
          const T = pageTransform(page);
          for (const [k, raw] of Object.entries(slots)) {
            const text = pdfSafe(font, raw);
            const w = font.widthOfTextAtSize(text, S);
            const dx = k[1] === 'l' ? m : k[1] === 'c' ? (T.dw - w) / 2 : T.dw - m - w;
            const dy = k[0] === 't' ? m + S * 0.72 : T.dh - m;
            const p = T(dx, dy);
            page.drawText(text, { x: p.x, y: p.y, size: S, font, color, rotate: degrees(T.rot) });
          }
        });
        showResult([{ name: `${doc.base}-numerato.pdf`, bytes: await saveDoc(pdf) }]);
      },
      { job: true },
    );
  }
}
