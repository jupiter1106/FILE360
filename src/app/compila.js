import { openPdf, pageTransform, storiaModifiche, tick, toolBtn, workspace } from './attrezzi-pdf.js';
import { loadLib, plural, toast, toastActions } from './avvio.js';
import { compilaCampi } from './compila/campi.js';
import { compilaPagina } from './compila/pagina.js';
import { compilaPannello } from './compila/pannello.js';
import { statoCompila } from './compila/stato.js';
import { Flow } from './documento-attivo.js';
import { FillKit, FormMemory } from './fillkit.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { FormDetect } from './form-detect.js';
import { withBusy } from './lavori.js';
import { PDFLib, degrees } from './librerie.js';
import { onLeave } from './navigazione.js';
import { Privacy } from './privacy.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-compila.css';
aggiungiStile(STILE_DEL_MODULO, 'app-compila');
/* ---------- campi già presenti nel PDF ---------- */
function displayRectFromPdf(page, r) {
  const cb = page.getCropBox(),
    rot = ((page.getRotation().angle % 360) + 360) % 360;
  const { x: x0, y: y0, width: W, height: H } = cb;
  const conv = (x, y) => {
    switch (rot) {
      case 90:
        return [y - y0, x - x0];
      case 180:
        return [x0 + W - x, y - y0];
      case 270:
        return [y0 + H - y, x0 + W - x];
      default:
        return [x - x0, y0 + H - y];
    }
  };
  const a = conv(r.x, r.y),
    b = conv(r.x + r.width, r.y + r.height);
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}
export function pdfRectFromDisplay(page, f) {
  const tf = pageTransform(page);
  const a = tf(f.x, f.y),
    b = tf(f.x + f.w, f.y + f.h);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y), rot: tf.rot };
}
/* opzioni per addToPage che, dopo la rotazione di pdf-lib, producono esattamente il rettangolo R */
export function widgetPlacement(R) {
  switch (R.rot) {
    case 90:
      return { x: R.x + R.width, y: R.y, width: R.height, height: R.width, rotate: degrees(90) };
    case 180:
      return { x: R.x + R.width, y: R.y + R.height, width: R.width, height: R.height, rotate: degrees(180) };
    case 270:
      return { x: R.x, y: R.y + R.height, width: R.height, height: R.width, rotate: degrees(270) };
    default:
      return { x: R.x, y: R.y, width: R.width, height: R.height, rotate: degrees(0) };
  }
}
/* testo di un'azione JavaScript (stringa o stream) */
function jsText(action) {
  try {
    const js = action?.lookup?.(PDFLib.PDFName.of('JS'));
    if (!js) return '';
    if (js.decodeText) return js.decodeText();
    if (js instanceof PDFLib.PDFRawStream) return new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream(js).decode());
    if (js.getContents) return new TextDecoder('latin1').decode(js.getContents());
  } catch (e) {
    console.warn(e);
  }
  return '';
}
export const DA_RE = /\/([^\s/]+)\s+([\d.]+)\s+Tf/;
function parseDA(s) {
  s = s || '';
  const m = DA_RE.exec(s),
    c = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/.exec(s),
    g = /(^|\s)([\d.]+)\s+g(\s|$)/.exec(s),
    k = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+k/.exec(s);
  const color = c ? [+c[1], +c[2], +c[3]] : k ? [(1 - k[1]) * (1 - k[4]), (1 - k[2]) * (1 - k[4]), (1 - k[3]) * (1 - k[4])] : g ? [+g[2], +g[2], +g[2]] : null;
  return { fname: m?.[1], size: m ? +m[2] : 0, color };
}
const mkColor = c =>
  !c || !c.length
    ? null
    : c.length === 1
      ? [c[0], c[0], c[0]]
      : c.length === 3
        ? c
        : [(1 - c[0]) * (1 - c[3]), (1 - c[1]) * (1 - c[3]), (1 - c[2]) * (1 - c[3])];
function readExistingFields(lib) {
  const N = PDFLib.PDFName.of;
  const form = lib.getForm(),
    pages = lib.getPages();
  const af = form.acroForm.dict;
  const out = [];
  let xfa = false;
  try {
    xfa = form.hasXFA();
  } catch {}
  let DRF = null;
  try {
    DRF = af.lookup(N('DR'))?.lookup(N('Font'));
  } catch {}
  let afDA = '';
  try {
    afDA = af.lookup(N('DA'))?.decodeText?.() || '';
  } catch {}
  const baseOf = fname => {
    try {
      const b = DRF?.lookup(N(fname))?.lookup(N('BaseFont'));
      return b ? String(b.asString?.() ?? b) : fname;
    } catch {
      return fname;
    }
  };
  const coRefs = [];
  try {
    const CO = af.lookup(N('CO'));
    if (CO) for (let i = 0; i < CO.size(); i++) coRefs.push(String(CO.get(i)));
  } catch {}
  for (const f of form.getFields()) {
    let type = null,
      extra = {};
    try {
      if (f instanceof PDFLib.PDFTextField) {
        type = f.isMultiline() ? 'multi' : f.isCombed() && f.getMaxLength() ? 'comb' : 'text';
        extra = { value: f.getText() ?? '', maxLen: f.getMaxLength() || 0 };
        try {
          extra.align = f.getAlignment() || 0;
        } catch {}
      } else if (f instanceof PDFLib.PDFCheckBox) {
        type = 'check';
        extra = { value: f.isChecked() };
      } else if (f instanceof PDFLib.PDFRadioGroup) {
        type = 'radio';
        extra = { value: f.getSelected() ?? '', options: f.getOptions() };
      } else if (f instanceof PDFLib.PDFDropdown || f instanceof PDFLib.PDFOptionList) {
        type = 'select';
        extra = { value: f.getSelected()[0] ?? '', options: f.getOptions() };
      }
    } catch (e) {
      console.warn(e);
    }
    if (!type) continue;
    const name = f.getName(),
      d = f.acroField.dict;
    let ro = false,
      req = false;
    try {
      ro = f.isReadOnly();
      req = f.isRequired();
    } catch {}
    let tu = '';
    try {
      tu = d.lookup(N('TU'))?.decodeText?.() || '';
    } catch {}
    const aa = {};
    try {
      const AA = d.lookup(N('AA'));
      if (AA)
        for (const k of ['F', 'K', 'V', 'C']) {
          const a = AA.lookup(N(k));
          if (a) aa[k] = jsText(a);
        }
    } catch {}
    const js = FillKit.parseAA(aa);
    if (js.fmt?.kind === 'num' || js.fmt?.kind === 'pct') {
      const n = FillKit.parseNum(extra.value, /[.]/.test(extra.value) && !/,/.test(extra.value) ? 1 : js.fmt.sep);
      if (extra.value !== '' && isFinite(n)) extra.value = String(n);
    }
    let fieldDA = '';
    try {
      fieldDA = f.acroField.getDefaultAppearance() || '';
    } catch {}
    const co = coRefs.indexOf(String(f.ref));
    const ws = f.acroField.getWidgets();
    ws.forEach((w, wi) => {
      let pi = -1;
      try {
        pi = pages.indexOf(form.findWidgetPage(w));
      } catch {}
      if (pi < 0) return;
      try {
        const fl = w.dict.lookup(N('F'))?.asNumber?.() || 0;
        if (fl & 2) return;
      } catch {} // nascosto
      const r = displayRectFromPdf(pages[pi], w.getRectangle());
      if (r.w < 1 || r.h < 1) return;
      let wDA = '';
      try {
        wDA = w.getDefaultAppearance() || '';
      } catch {}
      const da = parseDA(wDA || fieldDA || afDA);
      let bw = 0;
      try {
        bw = w.getBorderStyle()?.getWidth() ?? 0;
      } catch {}
      let mkB = null,
        mkBg = null;
      try {
        const mk = w.getAppearanceCharacteristics();
        mkB = mkColor(mk?.getBorderColor());
        mkBg = mkColor(mk?.getBackgroundColor());
      } catch {}
      const font = FillKit.FAM_OF(da.fname ? baseOf(da.fname) : 'Helvetica');
      const e = {
        page: pi,
        ...r,
        type,
        name,
        ro,
        req,
        label: tu,
        ex: { name, wi, nw: ws.length },
        ...extra,
        orig: extra.value,
        font,
        daSize: da.size,
        color: da.color,
        bw,
        mkB,
        mkBg,
        fmt: js.fmt,
        calc: js.calc,
        calcCustom: js.calcCustom,
        range: js.range,
        co,
      };
      if (type === 'radio') e.opt = extra.options[wi];
      out.push(e);
    });
  }
  return { fields: out, xfa };
}

// parole lette con l'OCR → frasi sulla stessa riga (le etichette sono fatte di più parole: «Legale rappresentante della società/ente»)
export function ocrPhrases(data, k) {
  const out = [];
  for (const l of data.lines || []) {
    const ws = (l.words || [])
      .filter(w => (w.text || '').trim() && w.bbox && (w.confidence ?? 100) >= 25 && !/^[_\-—–.…|]+$/.test(w.text))
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);
    let cur = null;
    for (const w of ws) {
      const b = { x: w.bbox.x0 * k, y: w.bbox.y0 * k, w: (w.bbox.x1 - w.bbox.x0) * k, h: (w.bbox.y1 - w.bbox.y0) * k };
      // una riga di trattini bassi in mezzo (lo spazio da compilare) separa le frasi
      if (cur && b.x - (cur.b.x + cur.b.w) < Math.max(cur.b.h, b.h) * 1.2) {
        const x1 = Math.max(cur.b.x + cur.b.w, b.x + b.w),
          y0 = Math.min(cur.b.y, b.y),
          y1 = Math.max(cur.b.y + cur.b.h, b.y + b.h);
        cur.str += ' ' + w.text;
        cur.b = { x: cur.b.x, y: y0, w: x1 - cur.b.x, h: y1 - y0 };
      } else {
        if (cur) out.push(cur);
        cur = { str: w.text, b, ocr: true };
      }
    }
    if (cur) out.push(cur);
  }
  // pezzi isolati di una lettera (macchie, l'inizio di una riga di trattini letto come «o»): non sono etichette
  return out.filter(t => t.str.replace(/[^\p{L}\p{N}]/gu, '').length >= 2);
}
export async function startForms(stage, files) {
  // lo stato di questa apertura, condiviso con le parti della cartella compila/ (stato.js e le fabbriche)
  const cm = statoCompila();
  compilaPagina(cm);
  compilaCampi(cm);
  compilaPannello(cm);

  if (typeof Privacy !== 'undefined' && Privacy.isLocked())
    setTimeout(
      () => toastActions('Il tuo profilo e i valori ricordati sono protetti: sbloccali per compilare più in fretta', [['Sblocca', () => Privacy.open()]], 9000),
      600,
    );
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  cm.doc = doc;
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  await FillKit.ready();
  const N = doc.numPages;
  cm.N = N;
  const st = {
    mode: 'fill',
    tool: null,
    flatChosen: false,
    newType: 'text',
    sel: null,
    osel: null,
    pan: false,
    flatten: false,
    highlight: false,
    color: 'black',
    opt: { ...FormDetect.DEFAULTS },
  };
  cm.st = st;
  cm.fields = [];
  cm.fid = 0;
  cm.removed = []; // campi esistenti eliminati
  cm.objs = [];
  cm.oid = 0; // testo libero, spunte, firme
  const detected = new Set();
  cm.detected = detected;
  cm.scanned = 0;
  // annulla, ripeti e ripristina tutto: il meccanismo comune (Ctrl+Z, Ctrl+Y). Lo stato «dell'apertura» è quello prima
  // della prima modifica (dopo la lettura dei campi del documento e la loro ricerca)
  cm.fissato = false;
  const storia = storiaModifiche({
    get: () => ({ fields: cm.fields, removed: cm.removed, objs: cm.objs }),
    set: v => {
      cm.fields = v.fields;
      cm.removed = v.removed;
      cm.objs = v.objs || [];
      st.sel = null;
      st.osel = null;
      cm.changed();
      cm.recalc();
    },
    cosa: 'modulo',
  });
  cm.storia = storia;

  const ex = await withBusy('Lettura del documento…', async () => readExistingFields(await loadLib(doc.bytes)));
  cm.ex = ex;
  ex.fields.forEach(f => {
    f.id = ++cm.fid;
    cm.fields.push(f);
  });
  const hasExisting = ex.fields.length > 0;
  cm.hasExisting = hasExisting;
  // memoria: questo modulo è già stato compilato qui?
  const fp = await FormMemory.fingerprint(doc).catch(() => null);
  cm.fp = fp;
  cm.mem = fp ? FormMemory.match(fp) : null;
  let memLayout = false;
  if (cm.mem?.sameLayout && (cm.mem.entry.layout.length || cm.mem.entry.removed?.length)) {
    const names = new Set(ex.fields.map(f => f.name));
    cm.removed = (cm.mem.entry.removed || []).filter(n => names.has(n));
    for (const l of cm.mem.entry.layout) if (l.page < N) cm.fields.push({ ...l, id: ++cm.fid, src: 'mem', value: l.type === 'check' ? false : '' });
    memLayout = cm.mem.entry.layout.length > 0;
  }

  /* ---------- etichette e significato dei campi ---------- */
  const GENERIC = /^(text|testo|campo|field|fill|untitled|casella|check ?box|combo ?box|dropdown|t|f|tf|txt)[\s_.-]*\d*$/i;
  cm.GENERIC = GENERIC;

  /* ---------- toolbar ---------- */
  const typeBtns = {};
  cm.typeBtns = typeBtns;
  const panBtn = toolBtn('hand', 'Scorri', 'Tocca per scorrere la pagina invece di disegnare', () => {
    st.pan = !st.pan;
    panBtn.classList.toggle('on', st.pan);
    viewer.overlay.dataset.pan = st.pan ? '1' : '';
  });
  const editTools = h(
    'span',
    { class: 'v-tools-in' },
    h('span', { class: 'tb-lab' }, 'Nuovo campo:'),
    cm.mkType('text', 'field', 'Testo', 'Disegna un campo di testo'),
    cm.mkType('check', 'checkbox', 'Casella', 'Disegna una casella di spunta'),
    cm.mkType('comb', 'comb', 'Quadretti', 'Disegna un campo a quadretti (codice fiscale, date…)'),
    h('span', { class: 'vsep' }),
    IS_TOUCH ? panBtn : null,
    toolBtn('wand', 'Rileva pagina', 'Cerca di nuovo i campi in questa pagina', () => cm.detect([viewer.page - 1], true)),
    ...(IS_TOUCH ? storia.bottoni({ ripeti: false }).slice(0, 1) : storia.bottoni()),
  );
  cm.editTools = editTools;
  typeBtns.text.classList.add('on');
  const fillBtns = {};
  cm.fillBtns = fillBtns;
  const fillTools = h(
    'span',
    { class: 'v-tools-in' },
    cm.mkTool(
      'text',
      'type',
      'Testo libero',
      IS_TOUCH ? 'Poi tocca il punto della pagina dove vuoi scrivere' : 'Poi clicca il punto della pagina dove vuoi scrivere (fuori dai campi)',
    ),
    cm.mkTool('check', 'check', 'Spunta', 'Metti una spunta ✓'),
    cm.mkTool('cross', 'x', 'Croce', 'Metti una croce ✗'),
    cm.mkTool('dot', 'dot', 'Punto', 'Metti un pallino ●'),
    cm.mkTool('date', 'cal', 'Data', 'Scrivi la data di oggi'),
    toolBtn('sign', 'Firma', 'Inserisci la tua firma', cm.addSignature),
    h('span', { class: 'vsep' }),
    ...(IS_TOUCH ? storia.bottoni({ ripeti: false }).slice(0, 1) : storia.bottoni()),
  );
  cm.fillTools = fillTools;
  const modeSeg = h('div', { class: 'seg mode-seg' });
  cm.modeSeg = modeSeg;
  cm.drawMode();
  const toolsBox = h('span', { class: 'v-tools-in' });
  cm.toolsBox = toolsBox;
  const viewer = new Viewer(doc, {
    tools: [modeSeg, toolsBox],
    onOverlay: cm.draw,
    fit: 'width',
    noForms: true,
    beforeChange: () => {
      if (document.activeElement?.closest?.('.v-overlay')) document.activeElement.blur();
    },
  });
  cm.viewer = viewer;

  /* ---------- oggetti liberi: testo, spunte, firme ---------- */
  const MARK = {
    check: {
      svg: '<path d="M3.5 12.5 9 18 20.5 5.5"/>',
      lines: [
        [3.5, 12.5, 9, 18],
        [9, 18, 20.5, 5.5],
      ],
    },
    cross: {
      svg: '<path d="M5 5l14 14M19 5 5 19"/>',
      lines: [
        [5, 5, 19, 19],
        [19, 5, 5, 19],
      ],
    },
    dot: { svg: '<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>' },
  };
  cm.MARK = MARK;
  const COLORS = { black: '#111111', blue: '#0B2A8C' };
  cm.COLORS = COLORS;
  st.textSize = 11;
  // il testo libero nasce come l'ultimo scritto (dimensione e colore), anche alla prossima apertura
  try {
    const m = JSON.parse(localStorage.getItem('file360.forms.textStyle') || 'null');
    if (m) {
      if (m.size) st.textSize = m.size;
      if (m.color) st.color = m.color;
    }
  } catch {}

  /* interazione con il mouse / il dito */
  const ov = viewer.overlay;
  cm.ov = ov;
  ov.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (st.mode === 'fill') return cm.fillPointer(e);
    cm.editPointer(e);
  });
  ov.addEventListener('click', e => {
    if (st.mode !== 'fill' || e.target !== ov) return;
    if (ov._dragged) {
      ov._dragged = false;
      return;
    }
    if (st.osel) {
      const had = cm.objs.find(o => o.id === st.osel);
      st.osel = null;
      ov.querySelector('.fo-bar')?.remove();
      ov.querySelectorAll('.fo.sel').forEach(x => x.classList.remove('sel'));
      if (had && !st.tool) return;
    }
    const p = viewer.toPt(e);
    if (!st.tool) {
      // nessuno strumento scelto: un clic accanto a un campo lo apre, altrove non scrive nulla
      const tol = 12 / viewer.cur,
        pi = viewer.page - 1;
      const near = cm
        .pageFields(pi)
        .filter(f => !f.ro && p.x >= f.x - tol && p.x <= f.x + f.w + tol && p.y >= f.y - tol && p.y <= f.y + f.h + tol)
        .sort((a, b) => cm.dist(a, p) - cm.dist(b, p))[0];
      if (near) {
        if (near.type === 'check' || near.type === 'radio') cm.elOf(near)?.click();
        else cm.goToField(near, true);
        return;
      }
      const now = Date.now();
      if (now - (st.hintAt || 0) > 6000) {
        st.hintAt = now;
        toast(
          IS_TOUCH
            ? 'Per scrivere fuori dai campi scegli prima «Testo libero»'
            : 'Per scrivere fuori dai campi scegli prima «Testo libero» nella barra in alto',
        );
      }
      return;
    }
    cm.placeAt(p);
  });

  const labelsCache = new Map();
  cm.labelsCache = labelsCache;
  // scansioni: le parole lette con l'OCR (una volta per pagina), per dare un nome ai campi
  const ocrCache = new Map();
  cm.ocrCache = ocrCache;
  cm.ocrW = null;
  onLeave(() => {
    cm.ocrW?.then(w => w.terminate()).catch(() => {});
  });

  document.addEventListener('keydown', cm.keyh);
  onLeave(() => {
    document.removeEventListener('keydown', cm.keyh);
    viewer.destroy();
    cm.closeSheet();
  });

  /* ---------- compilazione guidata sul telefono ---------- */
  cm.sheet = null;

  /* ---------- pannello laterale ---------- */
  const sideBox = h('div');
  cm.sideBox = sideBox;
  // al telefono la barra non ha spazio: «Ripristina tutto» sta nel pannello
  const ripristinaTel = IS_TOUCH
    ? h('button', { class: 'btn sm ghost', style: { width: '100%', marginTop: '8px' }, onclick: () => storia.tutto() }, ic('reset', 15), 'Ripristina tutto')
    : null;
  cm.ripristinaTel = ripristinaTel;
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: cm.run });
  cm.runBtn = runBtn;
  const countEl = h('div', { class: 'hint' });
  cm.countEl = countEl;
  /* elenco dei campi da compilare */
  const listBox = h('div', { class: 'flist' });
  cm.listBox = listBox;

  const TYPE_LABEL = {
    text: 'Testo',
    multi: 'Testo su più righe',
    comb: 'Quadretti',
    check: 'Casella di spunta',
    radio: 'Scelta (pulsante di opzione)',
    select: 'Elenco a discesa',
  };
  cm.TYPE_LABEL = TYPE_LABEL;

  workspace(stage, h('div', { class: 'ws-main vw' }, viewer.el), [sideBox], [runBtn]);
  cm.setMode('fill');
  let typed = 0,
    ripreso = false;
  stage.addEventListener('input', e => {
    if (!e.target.closest('.ws-side')) typed++;
  });
  Flow.trackTool(() => storia.passi + '|' + typed, {
    // il modulo com'è adesso: campi aggiunti o tolti, valori, testo libero, spunte e firme
    save: () =>
      JSON.stringify({
        removed: cm.removed,
        layout: cm.fields
          .filter(f => !f.ex)
          .map(f => ({
            page: f.page,
            x: f.x,
            y: f.y,
            w: f.w,
            h: f.h,
            type: f.type,
            kind: f.kind,
            name: f.name,
            maxLen: f.maxLen || 0,
            req: !!f.req,
            align: f.align || 0,
            value: f.value,
          })),
        exv: Object.fromEntries(
          cm.fields
            .filter(f => f.ex && !f.ro && f.value !== f.orig)
            .map(f => [f.ex.name + '#' + f.ex.wi, f.value]),
        ),
        objs: cm.objs,
        mode: st.mode,
        viste: [...detected],
      }),
    restore: s => {
      const r = JSON.parse(s);
      cm.snap();
      cm.removed = r.removed || [];
      cm.fields = cm.fields.filter(f => f.ex).concat((r.layout || []).filter(l => l.page < N).map(l => ({ ...l, id: ++cm.fid, src: 'mem' })));
      for (const f of cm.fields) if (f.ex && r.exv && f.ex.name + '#' + f.ex.wi in r.exv) f.value = r.exv[f.ex.name + '#' + f.ex.wi];
      cm.objs = r.objs || [];
      cm.oid = Math.max(cm.oid, ...cm.objs.map(o => +/\d+$/.exec(o.id)?.[0] || 0));
      // le pagine dove i campi si erano già cercati (e magari corretti) non si cercano di nuovo
      ripreso = true;
      (r.viste || []).forEach(p => p < N && detected.add(p));
      cm.setMode(r.mode === 'edit' ? 'edit' : 'fill');
      cm.recalc();
      cm.changed();
    },
  });
  requestAnimationFrame(() => viewer.render());
  if (memLayout) {
    cm.recalc();
    cm.setMode('fill');
    toast(`Modulo già compilato il ${new Date(cm.mem.entry.at).toLocaleDateString('it-IT')}: i campi sono come li avevi sistemati.`);
  } else if (hasExisting) {
    cm.recalc();
    cm.labelExisting();
    // alcuni modelli (dell'Agenzia delle Entrate, per esempio) hanno uno o due campi veri e il resto solo disegnato:
    // se in tutto il modulo i campi sono pochi (al più 3 per pagina), sulle pagine con al più 2 campi si cercano anche
    // gli spazi disegnati, fuori dai campi che ci sono; i moduli compilabili per intero restano come sono
    const nWid = cm.fields.filter(f => f.ex).length;
    const poche = nWid > 3 * N ? [] : Array.from({ length: N }, (_, i) => i).filter(i => cm.fields.filter(f => f.ex && f.page === i).length <= 2);
    await tick();
    const cerca = poche.filter(i => !detected.has(i)),
      piu = cerca.length ? await cm.detect(cerca, false) : 0;
    const nEx = plural(new Set(ex.fields.map(f => f.name)).size, 'campo', 'campi');
    if (!ripreso) toast(
      piu
        ? `Modulo compilabile: ${nEx}, più ${plural(piu, 'spazio trovato', 'spazi trovati')} sulla pagina. Puoi compilarlo subito.`
        : `Modulo compilabile: ${nEx}. Puoi compilarlo subito.`,
    );
  } else {
    await tick();
    const cerca = Array.from({ length: N }, (_, i) => i).filter(i => !detected.has(i)),
      n = cerca.length ? await cm.detect(cerca, false) : 0;
    // prima si controllano gli spazi trovati (passo 1), poi si compila
    // si compila subito: i campi sono pronti; chi vuole aggiungere o togliere uno spazio usa «Correggi i campi»
    if (ripreso) cm.changed();
    else if (n) {
      cm.setMode('fill');
      toast(`${plural(n, 'campo pronto', 'campi pronti')}: clicca e scrivi. Manca qualcosa? «Correggi i campi».`);
    } else
      toast(
        IS_TOUCH
          ? 'Nessun campo trovato: scegli «Testo libero» e tocca dove vuoi scrivere'
          : 'Nessun campo trovato: scegli «Testo libero» e clicca dove vuoi scrivere',
      );
  }
  stage.dataset.ready = '1'; // riconoscimento finito (lo usano anche le prove automatiche)
}
