import { openPdf, sec, storiaModifiche, workspace } from '../app/attrezzi-pdf.js';
import { download, plural, showResult } from '../app/avvio.js';
import { Flow, docAttivo } from '../app/documento-attivo.js';
import { aggiungiStile, h, ic, pigro } from '../app/fondamenta.js';
import { withBusy } from '../app/lavori.js';
import { PDFLib, pdfjsLib } from '../app/librerie.js';
import { onLeave } from '../app/navigazione.js';
import { inParagrafi, ordineDiLettura, paragrafiConTasti } from '../app/paragrafi.js';
import { Viewer } from '../app/visore.js';
import { NOTA, alto, carattere, esadecimale, modulo, nomeNuovo, pdfDate, righe, testoPdf, testoSuPagina } from './commenti/disegno.js';
import { STATI, chiuso, eCommento, leggi, riscrivi } from './commenti/esistenti.js';
import { colFoglio, foglio } from './commenti/foglio.js';
import STILE_DEL_MODULO from '../stile/moduli/office-commenti.css';
aggiungiStile(STILE_DEL_MODULO, 'office-commenti');
/* Commenti sul PDF */
/* ---------- Commenti e note: annotazioni PDF vere (le leggono Acrobat, Anteprima, i browser) ----------
   Nota (icona con il commento), Evidenzia / Sottolinea / Barra (sul testo vero: il segno segue le righe del testo;
   sulle scansioni segue il riquadro tracciato), Testo (un commento scritto sulla pagina). Ogni annotazione ha autore,
   data, colore e il suo aspetto disegnato (/AP), così appare uguale in ogni programma. Si può scaricare anche il
   riepilogo dei commenti, con il testo evidenziato accanto. I commenti che il file ha già stanno nello stesso elenco: si
   cambiano, si tolgono e ricevono risposta (commenti/esistenti.js). */
export const Annota = pigro(() => {
  const { PDFName, PDFString } = PDFLib;
  const N = s => PDFName.of(s);
  const COL = { note: '#F7C843', highlight: '#FFE14D', underline: '#2E90FA', strike: '#E0453A', box: '#E0453A' };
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
  // i paragrafi della pagina: i pezzi di fila sulla stessa riga, poi le righe in paragrafi
  function paragrafi(items) {
    const righe = [];
    let r = null;
    for (const it of items) {
      if (!it.str.trim()) continue;
      const alta = it.y1 - it.y0;
      if (r && Math.abs(it.y1 - r.q[3]) < alta * 0.4 && it.x0 >= r.q[2] - alta && it.x0 - r.q[2] < alta * 40) {
        r.celle ||= it.x0 - r.q[2] > alta * 1.5;
        r.t += (it.x0 - r.q[2] > alta * 0.12 && !/\s$/.test(r.t) ? ' ' : '') + it.str;
        r.q = [Math.min(r.q[0], it.x0), Math.min(r.q[1], it.y0), Math.max(r.q[2], it.x1), Math.max(r.q[3], it.y1)];
      } else righe.push((r = { q: [it.x0, it.y0, it.x1, it.y1], t: it.str, corpo: alta / 1.05 }));
    }
    for (const r of righe) r.t = r.t.replace(/\s+/g, ' ').trim();
    return inParagrafi(righe);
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
  // salvataggio: le annotazioni nel PDF, con l'aspetto disegnato; mod: i cambiamenti a quelle che c'erano già (esistenti.js)
  async function save(bytes, anns, author, mod = {}) {
    const pdf = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const ctx = pdf.context,
      now = pdfDate(new Date());
    const measure = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    if (Object.keys(mod).length) await riscrivi(pdf, mod, author, measure);
    let helv = null;
    for (const a of anns) {
      const page = pdf.getPage(a.page - 1);
      const vp = a.vp, // vp: da schermo a coordinate PDF (tiene conto della rotazione)
        rot = ((vp.rotation % 360) + 360) % 360;
      const rectOf = q => {
        const [ax, ay] = vp.convertToPdfPoint(q[0], q[1]),
          [bx, by] = vp.convertToPdfPoint(q[2], q[3]);
        return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
      };
      const [r, g, b] = esadecimale(a.color || COL[a.kind]);
      const base = {
        Type: 'Annot',
        F: 4,
        P: page.ref,
        C: [r, g, b],
        T: testoPdf(author || 'file360'),
        M: PDFString.of(now),
        CreationDate: PDFString.of(now),
        NM: PDFString.of(a.nm || nomeNuovo()),
        Contents: testoPdf(a.text || ''),
      };
      let d;
      if (a.kind === 'note') {
        d = {
          Subtype: 'Text',
          Rect: rectOf([a.x, a.y, a.x + 20, a.y + 20]),
          Name: 'Comment',
          Open: false,
          AP: modulo(ctx, 20, 20, rot, `${r} ${g} ${b} rg ${NOTA[1]} ${NOTA[0]}`),
        };
      } else if (a.kind === 'box') {
        const w = a.x1 - a.x0,
          size = 11,
          scuro = [r * 0.55, g * 0.55, b * 0.55],
          l = righe(measure, a.text, w - 8, size),
          hh = Math.max(a.y1 - a.y0, alto(l.length, size)); // un testo più lungo del riquadro lo allunga
        helv ||= carattere(ctx);
        d = {
          Subtype: 'FreeText',
          Rect: rectOf([a.x0, a.y0, a.x1, a.y0 + hh]),
          C: [1, 1, 1], // per un testo sulla pagina è il colore del fondo
          ...(rot ? { Rotate: rot } : {}),
          DA: PDFString.of(`/Helv ${size} Tf ${scuro.join(' ')} rg`),
          AP: testoSuPagina(ctx, helv, { w, h: hh, rot, righe: l, size, colore: scuro, fondo: [1, 1, 1], bordo: [r, g, b] }),
        };
      } else {
        const X0 = Math.min(...a.quads.map(q => q[0])),
          Y0 = Math.min(...a.quads.map(q => q[1])),
          X1 = Math.max(...a.quads.map(q => q[2])),
          Y1 = Math.max(...a.quads.map(q => q[3]));
        // ogni riga: gli angoli come si legge (in alto a sinistra e a destra, in basso a sinistra e a destra)
        const qp = a.quads.flatMap(([x0, y0, x1, y1]) =>
          [
            [x0, y0],
            [x1, y0],
            [x0, y1],
            [x1, y1],
          ].flatMap(([x, y]) => vp.convertToPdfPoint(x, y)),
        );
        const n = v => v.toFixed(2),
          rel = q => [q[0] - X0, Y1 - q[3], q[2] - q[0], q[3] - q[1]];
        let ops,
          res = {};
        if (a.kind === 'highlight') {
          ops = `/G0 gs ${r} ${g} ${b} rg ` + a.quads.map(q => rel(q).map(n).join(' ') + ' re f').join(' ');
          res = { ExtGState: ctx.obj({ G0: ctx.obj({ BM: 'Multiply', CA: 1, ca: 1 }) }) };
        } else {
          ops =
            `${r} ${g} ${b} RG 1.2 w ` +
            a.quads
              .map(q => {
                const [x, y, w, hh] = rel(q),
                  yy = y + hh * (a.kind === 'underline' ? 0.08 : 0.45);
                return `${n(x)} ${n(yy)} m ${n(x + w)} ${n(yy)} l S`;
              })
              .join(' ');
        }
        d = {
          Subtype: { highlight: 'Highlight', underline: 'Underline', strike: 'StrikeOut' }[a.kind],
          Rect: rectOf([X0, Y0, X1, Y1]),
          QuadPoints: qp,
          AP: modulo(ctx, X1 - X0, Y1 - Y0, rot, ops, res),
        };
      }
      const ref = ctx.register(ctx.obj({ ...base, ...d, AP: ctx.obj({ N: d.AP }) }));
      const annots = page.node.Annots();
      if (annots) annots.push(ref);
      else page.node.set(N('Annots'), ctx.obj([ref]));
    }
    return pdf.save({ useObjectStreams: true });
  }
  // voci: [{ page, nome, quote, testo, autore, risposte: [{ autore, testo }] }], già in ordine
  function summary(voci, name) {
    const dentro = (s, m) => s.split('\n').join('\n' + m);
    return (
      `Commenti a «${name}» · ${new Date().toLocaleDateString('it-IT')}\n\n` +
      voci
        .map(
          (v, k) =>
            `${k + 1}. Pagina ${v.page} · ${v.nome}${v.autore ? ' · ' + v.autore : ''}${v.stato ? ' · ' + v.stato : ''}${v.quote ? `\n   «${v.quote}»` : ''}${v.testo ? `\n   ${dentro(v.testo, '   ')}` : ''}` +
            v.risposte.map(r => `\n   ↳ ${r.autore ? r.autore + ': ' : ''}${dentro(r.testo, '     ')}`).join(''),
        )
        .join('\n\n') +
      '\n'
    );
  }
  return { quadsFor, paragrafi, textItems, save, summary, COL };
});

const K = { note: 'Nota', highlight: 'Evidenziato', underline: 'Sottolineato', strike: 'Barrato', box: 'Testo sulla pagina' };
const QUANTI = 60; // commenti già nel file che si vedono subito nell'elenco

export async function startAnnota(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  let author = '';
  try {
    author = localStorage.getItem('file360.annota.autore') || '';
  } catch {}
  // mod: che cosa cambia nei commenti che il file ha già, per chiave → { testo, via, stato, risposte: [{ id, testo }] }
  const st = { mode: 'highlight', anns: [], mod: {}, sel: null, scrive: null, tutti: false, aperti: false };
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

  /* ---------- commenti già nel file ---------- */
  let vecchi = [];
  const per = new Map(), // chiave → commento
    vivo = () => !viewer.morto;
  const letti = Promise.resolve().then(async () => {
    let ce = false;
    for (let p = 1; p <= doc.numPages && !ce && vivo(); p++) ce = (await (await doc.pdfjs.getPage(p)).getAnnotations()).some(eCommento);
    if (!ce || !vivo()) return;
    const l = await leggi(doc.bytes);
    for (const p of new Set(l.map(x => x.page))) {
      const vp = await vpOf(p);
      const suSchermo = r => {
        const [a, b, c, d] = vp.convertToViewportRectangle(r);
        return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
      };
      for (const x of l)
        if (x.page === p) {
          x.box = suSchermo(x.rect);
          x.righe = [];
          for (let i = 0; i + 7 < x.quads.length; i += 8) {
            const q = x.quads.slice(i, i + 8),
              xs = q.filter((_, j) => !(j % 2)),
              ys = q.filter((_, j) => j % 2);
            x.righe.push(suSchermo([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]));
          }
        }
    }
    if (!vivo()) return;
    vecchi = l.sort((a, b) => a.page - b.page || a.box[1] - b.box[1]);
    for (const x of vecchi) per.set(x.k, x);
    nascondi();
    drawList();
  });
  letti.catch(e => console.warn('commenti del file', e));
  const mod = k => (st.mod[k] ||= {}),
    tolto = x => !!(st.mod[x.k]?.via || (x.su && st.mod[x.su]?.via)),
    testoDi = x => st.mod[x.k]?.testo ?? x.testo,
    cambiato = x => testoDi(x) !== x.testo,
    statoDi = x => st.mod[x.k]?.stato ?? x.stato?.s ?? 'None';
  // il testo segnato da un'evidenziatura: le parole sotto le sue righe
  const citazione = async x => {
    if (x.quote == null) {
      const it = await itemsOf(x.page);
      x.quote = x.righe
        .map(([x0, y0, x1, y1]) => Annota.quadsFor(it, { x0: x0 + 1, y0: y0 + (y1 - y0) * 0.35, x1: x1 - 1, y1: y0 + (y1 - y0) * 0.65 }).text)
        .join(' ')
        .trim();
    }
    return x.quote;
  };
  // i commenti tolti, e i testi cambiati (che si ridisegnano qui sopra), non si vedono più sulla pagina
  let nascosti = '';
  function nascondi() {
    const via = vecchi.filter(x => x.id && (tolto(x) || (x.sub === 'FreeText' && cambiato(x)))).map(x => x.id),
      ora = via.join(' ');
    if (ora === nascosti) return;
    const s = doc.pdfjs.annotationStorage;
    for (const id of nascosti.split(' ')) if (id && !via.includes(id)) s.remove(id);
    for (const id of via) s.setValue(id, { noView: true });
    nascosti = ora;
    viewer.note = 'ENABLE_STORAGE';
    viewer.render();
  }
  onLeave(() => {
    for (const id of nascosti.split(' ')) if (id) doc.pdfjs.annotationStorage.remove(id);
  });
  // il commento già nel file sotto un punto della pagina: il più piccolo
  const sotto = p =>
    vecchi
      .filter(x => x.page === viewer.page && !x.su && !tolto(x))
      .filter(x => (x.righe.length ? x.righe : [x.box]).some(b => p.x >= b[0] - 2 && p.x <= b[2] + 2 && p.y >= b[1] - 2 && p.y <= b[3] + 2))
      .sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0];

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
              tasti.disegna();
            },
          },
          ic(icn, 16),
          l,
        ),
      ),
    );
  drawModes();
  const viewer = new Viewer(doc, { tools: [modeBar], onOverlay: draw, fit: 'width' });
  /* la pagina senza mouse: le frecce scelgono il paragrafo, Invio ci mette il commento scelto sopra (lo stesso non due volte) */
  const paragrafi = new Map(); // pagina → i suoi paragrafi
  const tasti = paragrafiConTasti(viewer, {
    leggi() {
      const p = viewer.page;
      if (!paragrafi.has(p)) {
        paragrafi.set(p, null);
        itemsOf(p).then(
          it => (
            paragrafi.set(
              p,
              ordineDiLettura(Annota.paragrafi(it), viewer.vw).map((x, i) => ({ ...x, id: p + '.' + i })),
            ),
            tasti.disegna()
          ),
          e => console.warn('paragrafi', e),
        );
      }
      return paragrafi.get(p);
    },
    fa: () => ({ note: 'metti una nota', box: 'scrivi un testo' })[st.mode] || MODES.find(m => m[0] === st.mode)[2].toLowerCase() + ' e commenta',
    invio(p) {
      const gia = st.anns.find(a => a.page === viewer.page && a.da === p.id && a.kind === st.mode);
      tornaA = p.id;
      if (gia) {
        st.sel = st.scrive = gia.id;
        viewer.refresh();
        return drawList();
      }
      const [x0, y0, x1, y1] = p.q,
        x = Math.min(x0, viewer.vw - 184),
        y = Math.min(y1 + 2, viewer.vh - 50);
      add(
        st.mode === 'note'
          ? { kind: 'note', x: Math.max(2, x0 - 24), y: y0, text: '', da: p.id }
          : st.mode === 'box'
            ? { kind: 'box', x0: x, y0: y, x1: x + 180, y1: y + 48, text: '', da: p.id }
            : { kind: st.mode, quads: p.righe.map(r => [r.q[0] - 0.5, r.q[1], r.q[2] + 0.5, r.q[3]]), quote: p.t, text: '', da: p.id },
      );
    },
  });
  let tornaA = null; // il paragrafo da cui si è partiti con la tastiera: Esc nel commento ci riporta
  const scegli = sel => {
    st.sel = sel;
    st.scrive = null;
    viewer.refresh();
    drawList();
    const r = list.querySelector('.an-row.sel');
    if (r && !colFoglio()) requestAnimationFrame(() => r.scrollIntoView({ block: 'nearest' }));
  };
  function draw(i, ov, k) {
    ov.replaceChildren();
    const box = ([x0, y0, x1, y1], piu = 0) => ({
      left: x0 * k - piu + 'px',
      top: y0 * k - piu + 'px',
      width: (x1 - x0) * k + piu * 2 + 'px',
      height: (y1 - y0) * k + piu * 2 + 'px',
    });
    for (const x of vecchi) {
      if (x.page !== i + 1 || x.su || tolto(x)) continue;
      const sel = st.sel === x.k;
      if (x.sub === 'FreeText' && cambiato(x)) {
        // scritto com'era girato: su una pagina girata dopo, il testo resta di traverso come nel file
        const giro = (((vps.get(x.page).rotation - x.rot) % 360) + 360) % 360,
          [x0, y0, x1, y1] = x.box,
          [ox, oy] = [
            [x0, y0],
            [x1, y0],
            [x1, y1],
            [x0, y1],
          ][giro / 90],
          [w, hh] = giro % 180 ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0],
          { height, ...b } = box([ox, oy, ox + w, oy + hh]);
        ov.append(
          h(
            'div',
            {
              class: 'an-box' + (sel ? ' sel' : ''),
              style: {
                ...b,
                minHeight: height,
                transform: giro ? `rotate(${giro}deg)` : '',
                transformOrigin: '0 0',
                borderColor: x.colorePunto,
                color: x.colorePunto,
                fontSize: x.size * k + 'px',
              },
              onclick: () => scegli(x.k),
            },
            testoDi(x),
          ),
        );
      } else if (sel)
        ov.append(
          h('div', {
            class: 'an-scelto',
            style: { position: 'absolute', ...box(x.box, 3), outline: '2px solid var(--focus)', borderRadius: '3px', pointerEvents: 'none' },
          }),
        );
    }
    for (const a of st.anns.filter(a => a.page === i + 1)) {
      const col = Annota.COL[a.kind],
        sel = st.sel === a.id;
      const pick = e => {
        e.stopPropagation();
        st.sel = st.scrive = a.id;
        drawList();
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
      else if (a.kind === 'box') {
        const { height, ...b } = box([a.x0, a.y0, a.x1, a.y1]);
        ov.append(
          h(
            'div',
            { class: 'an-box' + (sel ? ' sel' : ''), style: { ...b, minHeight: height, borderColor: col, fontSize: 11 * k + 'px' }, onclick: pick },
            a.text || '',
          ),
        );
      } else for (const q of a.quads) ov.append(h('div', { class: 'an-mk ' + a.kind + (sel ? ' sel' : ''), style: { ...box(q), '--c': col }, onclick: pick }));
    }
    if (drag)
      ov.append(
        h('div', {
          class: 'an-drag',
          style: box([Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)]),
        }),
      );
    tasti.disegna();
  }
  let drag = null;
  viewer.overlay.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.an-note, .an-box, .an-mk')) return;
    const p = viewer.toPt(e);
    if (st.mode === 'note') {
      // su una nota che c'è già non se ne mette un'altra: si apre quella
      const x = sotto(p);
      if (x?.sub === 'Text') scegli(x.k);
      else add({ kind: 'note', x: p.x, y: p.y, text: '' });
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
    // un clic senza trascinare, su un commento che c'è già: si sceglie quello
    const fermo = r.x1 - r.x0 < 3 && r.y1 - r.y0 < 3,
      x = fermo && sotto({ x: d.x0, y: d.y0 });
    if (x) return scegli(x.k);
    if (st.mode === 'box') {
      if (r.x1 - r.x0 < 12 || r.y1 - r.y0 < 10) {
        r.x1 = r.x0 + 180;
        r.y1 = r.y0 + 48;
      }
      add({ kind: 'box', ...r, text: '' });
      return;
    }
    if (fermo) return;
    const { quads, text } = Annota.quadsFor(await itemsOf(viewer.page), r);
    add({ kind: st.mode, quads, quote: text, text: '' });
  });
  // annulla, ripeti, ripristina tutto (commenti aggiunti, tolti, testo dei commenti, risposte)
  const daSalvare = () => {
    const m = {};
    for (const [k, { testo, via, stato, risposte }] of Object.entries(st.mod)) {
      const v = {
        ...(via ? { via } : {}),
        ...(testo != null && testo !== per.get(k)?.testo ? { testo } : {}),
        ...(stato && stato !== (per.get(k)?.stato?.s || 'None') ? { stato } : {}),
        ...(risposte?.length ? { risposte } : {}),
      };
      if (Object.keys(v).length) m[k] = v;
    }
    return { anns: st.anns.map(({ vp, ...x }) => x), mod: m };
  };
  const storia = storiaModifiche({
    get: () => ({ ...daSalvare(), seq }),
    set: v => {
      st.anns = v.anns.map(x => ({ ...x, vp: vps.get(x.page) }));
      st.mod = v.mod;
      seq = v.seq;
      st.sel = st.scrive = null;
      nascondi();
      viewer.refresh();
      drawList();
    },
    cosa: 'documento',
  });
  async function add(a) {
    const vp = await vpOf(viewer.page);
    storia.prima();
    a.id = ++seq;
    a.nm = nomeNuovo();
    a.page = viewer.page;
    a.vp = vp;
    st.anns.push(a);
    st.sel = st.scrive = a.id;
    viewer.refresh();
    drawList();
  }

  /* ---------- l'elenco ---------- */
  const list = h('div', { class: 'an-list' });
  let dentro = null; // il campo appena aperto, dove va il cursore
  // un campo per scrivere; si apre con il cursore dentro se è quello appena scelto
  const campo = (id, valore, etichetta, segnaposto, scrivi) => {
    const ta = h('textarea', {
      class: 'input',
      rows: 2,
      placeholder: segnaposto,
      'aria-label': etichetta,
      onfocus: () => storia.prima(),
      onkeydown: e => {
        if (e.key !== 'Escape' || tornaA == null) return;
        e.preventDefault();
        e.stopPropagation();
        tasti.vai(tornaA);
      },
      oninput: () => {
        scrivi(ta.value);
        viewer.refresh();
        pulsanti();
      },
    });
    ta.value = valore;
    if (st.scrive === id) {
      dentro = ta;
      setTimeout(() => {
        ta.focus({ preventScroll: colFoglio() });
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }, 30);
    }
    return ta;
  };
  const fai = f => () => {
    storia.prima();
    f();
    nascondi();
    viewer.refresh();
    drawList();
  };
  const tasto = (icona, t, onclick, disabled = false) =>
    h('button', { type: 'button', class: 'icon-btn', title: t, 'aria-label': t, onclick, disabled }, ic(icona, 15));
  const testata = (colore, nome, page, scelto, ...tasti) =>
    h(
      'div',
      { class: 'an-head', style: { marginBottom: 0, flexWrap: 'nowrap' } },
      h('i', { class: 'an-dot', style: { background: colore } }),
      h(
        'button',
        {
          type: 'button',
          class: 'linkbtn',
          style: { textAlign: 'left', minHeight: '40px' },
          onclick: () => {
            viewer.go(page);
            scegli(scelto);
          },
        },
        `${nome} · p. ${page}`,
      ),
      h('span', { style: { display: 'flex', marginLeft: 'auto' } }, tasti),
    );
  const virgolette = t => '«' + t.slice(0, 160) + (t.length > 160 ? '…' : '') + '»';
  const chi = x => [x.autore, x.quando?.toLocaleDateString('it-IT')].filter(Boolean).join(' · ');
  // il testo di un commento già nel file (o di una sua risposta): si legge, e con la matita si cambia
  const scritto = (x, cosa) =>
    st.scrive === x.k
      ? campo(x.k, testoDi(x), `Testo: ${cosa}`, 'Commento', v => (mod(x.k).testo = v))
      : testoDi(x)
        ? h('div', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, testoDi(x))
        : null;
  const tastiDi = (x, cosa) => [
    tasto(
      'edit',
      x.fermo ? 'Bloccato da chi l’ha scritto: puoi solo rispondere' : `Modifica: ${cosa}`,
      () => ((st.sel = x.su || x.k), (st.scrive = x.k), viewer.refresh(), drawList()),
      x.fermo,
    ),
    tasto(
      'trash',
      x.fermo ? 'Bloccato da chi l’ha scritto' : `Elimina: ${cosa}`,
      fai(() => (mod(x.k).via = true)),
      x.fermo,
    ),
  ];
  // «Risolto» e il contrario; con solo gli aperti in vista si passa a quello dopo, uno via l'altro
  const segna = x =>
    fai(() => {
      const apre = chiuso(statoDi(x));
      if (st.aperti && !apre && st.sel === x.k) {
        const l = inOrdine().filter(inVista),
          i = l.findIndex(r => r.x === x),
          poi = l[i + 1] || l[i - 1];
        st.sel = colFoglio() && poi ? (poi.x?.k ?? poi.a.id) : null;
        if (st.sel != null) viewer.go(poi.page);
      }
      mod(x.k).stato = apre ? 'None' : 'Completed';
      st.scrive = null;
    });
  const inVista = r => !st.aperti || !r.x || !chiuso(statoDi(r.x)) || st.sel === r.x.k;
  // com'è messo un commento: «Accettato · Luca Neri · 1/12/2026»
  const comeSta = x => {
    const s = statoDi(x),
      [nome] = STATI[s] || [];
    if (!nome) return null;
    const nuovo = st.mod[x.k]?.stato === s;
    return h(
      'div',
      {
        class: 'small',
        style: { display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 600, color: chiuso(s) ? 'var(--ok-ink, var(--accent))' : 'var(--ink-2)' },
      },
      ic(chiuso(s) ? 'check' : 'seal', 14, 2.4),
      [nome, ...(nuovo ? [] : [chi(x.stato)])].filter(Boolean).join(' · '),
    );
  };
  const conRispostaDi = (k, a, el) =>
    h('div', { class: 'an-risposta', style: { display: 'grid', gap: '4px', paddingLeft: '10px', borderLeft: '2px solid var(--line)' } }, a, el);
  function vecchio(x) {
    const cosa = `${x.nome}, pagina ${x.page}`,
      cit = x.righe.length ? h('div', { class: 'an-quote small', hidden: !x.quote }, x.quote ? virgolette(x.quote) : '') : null;
    if (cit && x.quote == null)
      citazione(x).then(
        t => {
          cit.hidden = !t;
          cit.textContent = t ? virgolette(t) : '';
        },
        () => {},
      );
    const nuove = st.mod[x.k]?.risposte || [];
    return h(
      'div',
      { class: 'an-row an-gia' + (st.sel === x.k ? ' sel' : ''), role: 'listitem' },
      testata(x.colorePunto || 'var(--muted)', x.nome, x.page, x.k, ...tastiDi(x, cosa)),
      h('div', { class: 'muted small' }, [chi(x), cambiato(x) ? 'cambiato' : ''].filter(Boolean).join(' · ')),
      comeSta(x),
      cit,
      scritto(x, cosa),
      vecchi
        .filter(r => r.su === x.k && !tolto(r))
        .map(r =>
          conRispostaDi(
            r.k,
            h(
              'div',
              { style: { display: 'flex', alignItems: 'center' } },
              h('span', { class: 'muted small' }, [chi(r) || 'Risposta', cambiato(r) ? 'cambiato' : ''].filter(Boolean).join(' · ')),
              h('span', { style: { display: 'flex', marginLeft: 'auto' } }, tastiDi(r, `risposta${r.autore ? ' di ' + r.autore : ''}, ${cosa}`)),
            ),
            scritto(r, `risposta, ${cosa}`),
          ),
        ),
      nuove.map(r =>
        conRispostaDi(
          r.id,
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center' } },
            h('span', { class: 'muted small' }, 'La tua risposta'),
            h(
              'span',
              { style: { marginLeft: 'auto' } },
              tasto(
                'trash',
                `Elimina la tua risposta: ${cosa}`,
                fai(() => (mod(x.k).risposte = nuove.filter(y => y !== r))),
              ),
            ),
          ),
          campo(r.id, r.testo, `La tua risposta: ${cosa}`, 'Scrivi la risposta', v => (r.testo = v)),
        ),
      ),
      h(
        'div',
        { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            'aria-label': `Rispondi: ${cosa}`,
            onclick: fai(() => {
              // una risposta ancora vuota si riprende, non se ne apre una seconda
              let r = nuove.find(y => !y.testo.trim());
              if (!r) (mod(x.k).risposte ||= []).push((r = { id: nomeNuovo(), testo: '' }));
              st.sel = x.k;
              st.scrive = r.id;
            }),
          },
          'Rispondi',
        ),
        h(
          'button',
          { type: 'button', class: 'btn sm', 'aria-label': `${chiuso(statoDi(x)) ? 'Riapri' : 'Segna come risolto'}: ${cosa}`, onclick: segna(x) },
          ic(chiuso(statoDi(x)) ? 'undo' : 'check', 15),
          chiuso(statoDi(x)) ? 'Riapri' : 'Risolto',
        ),
      ),
    );
  }
  const nuovo = a => {
    const cosa = `${K[a.kind]}, pagina ${a.page}`;
    return h(
      'div',
      { class: 'an-row' + (st.sel === a.id ? ' sel' : ''), role: 'listitem' },
      testata(
        Annota.COL[a.kind],
        K[a.kind],
        a.page,
        a.id,
        tasto(
          'trash',
          `Elimina: ${cosa}`,
          fai(() => (st.anns = st.anns.filter(x => x !== a))),
        ),
      ),
      a.quote ? h('div', { class: 'an-quote small' }, virgolette(a.quote)) : null,
      campo(a.id, a.text || '', `Commento: ${cosa}`, a.kind === 'box' ? 'Testo da scrivere sulla pagina' : 'Commento (facoltativo)', v => (a.text = v)),
    );
  };
  // tutti insieme, dall'alto in basso: quelli che c'erano e quelli nuovi
  const inOrdine = () =>
    [
      ...vecchi.filter(x => !x.su && !tolto(x)).map(x => ({ x, page: x.page, y: x.box[1] })),
      ...st.anns.map(a => ({ a, page: a.page, y: a.y ?? a.y0 ?? a.quads[0][1] })),
    ].sort((p, q) => p.page - q.page || p.y - q.y);
  function drawList() {
    const tutte = inOrdine(),
      righe = tutte.filter(inVista),
      restano = tutte.filter(r => !r.x || !chiuso(statoDi(r.x))).length;
    filtro(tutte.length, restano);
    const gia = righe.filter(r => r.x),
      fuori = new Set(st.tutti ? [] : gia.slice(QUANTI).filter(r => r.x.k !== st.sel));
    // una lista senza voci si annuncerebbe male
    if (righe.length) list.setAttribute('role', 'list');
    else list.removeAttribute('role');
    list.replaceChildren(
      ...(righe.length
        ? righe.filter(r => !fuori.has(r)).map(r => (r.x ? vecchio(r.x) : nuovo(r.a)))
        : [
            h(
              'div',
              { class: 'muted small' },
              tutte.length
                ? 'Nessun commento aperto: sono tutti risolti.'
                : 'Nessun commento ancora: scegli il tipo qui sopra il documento, poi trascina sul testo o tocca la pagina.',
            ),
          ]),
      ...(fuori.size
        ? [
            h(
              'button',
              { type: 'button', class: 'btn sm', onclick: () => ((st.tutti = true), drawList()) },
              `Mostra ${plural(fuori.size, 'altro commento', 'altri commenti')}`,
            ),
          ]
        : []),
    );
    riepB.hidden = !tutte.length;
    pulsanti();
    // sul telefono il commento scelto sale accanto alla pagina
    const chi = r => r.x?.k ?? r.a?.id,
      i = righe.findIndex(r => chi(r) === st.sel);
    suFoglio(i < 0 ? null : list.querySelector('.an-row.sel'), {
      punto: righe[i] && { page: righe[i].page, box: riquadro(righe[i]) },
      io: `${st.sel}|${st.scrive}`,
      scrive: st.scrive != null,
      i,
      n: righe.length,
      vai: verso => {
        viewer.go(righe[i + verso].page);
        scegli(chi(righe[i + verso]));
      },
    });
    // sul telefono subito, dentro il tocco: dopo, l'iPhone non aprirebbe la tastiera
    if (colFoglio()) dentro?.focus({ preventScroll: true });
    dentro = null;
  }
  // tutti, o solo quelli ancora aperti: c'è quando nel file ci sono già dei commenti
  const vista = h('div', { class: 'seg', role: 'group', 'aria-label': 'Quali commenti vedere', style: { marginBottom: '8px' }, hidden: true });
  function filtro(n, restano) {
    vista.hidden = !vecchi.length;
    const suo = vista.contains(document.activeElement);
    vista.replaceChildren(
      ...[
        [false, `Tutti (${n})`],
        [true, `Aperti (${restano})`],
      ].map(([v, t]) =>
        h(
          'button',
          {
            type: 'button',
            class: st.aperti === v ? 'on' : '',
            'aria-pressed': String(st.aperti === v),
            onclick: () => {
              st.aperti = v;
              st.sel = st.scrive = null;
              viewer.refresh();
              drawList();
            },
          },
          t,
        ),
      ),
    );
    if (suo) vista.querySelector('.on').focus({ preventScroll: true });
  }
  // dov'è un commento sulla pagina, in punti
  const riquadro = ({ x, a }) =>
    x
      ? x.box
      : a.quads
        ? [0, 1, 2, 3].map(j => Math[j < 2 ? 'min' : 'max'](...a.quads.map(q => q[j])))
        : a.kind === 'note'
          ? [a.x, a.y, a.x + 20, a.y + 20]
          : [a.x0, a.y0, a.x1, a.y1];
  const suFoglio = foglio({
    viewer,
    ridisegna: () => drawList(),
    chiudi: () => {
      const nome = list.querySelector('.an-row.sel .an-head .linkbtn')?.textContent;
      st.sel = st.scrive = null;
      viewer.refresh();
      drawList();
      // si torna sulla stessa voce dell'elenco, senza spostare la pagina
      [...list.querySelectorAll('.an-head .linkbtn')].find(b => b.textContent === nome)?.focus({ preventScroll: true });
    },
  });
  // quante cose cambiano: { aggiunti, risposte, cambiati, risolti, riaperti, tolti }
  function conta() {
    const { mod: m } = daSalvare(),
      vv = Object.entries(m).filter(([k]) => per.has(k)),
      vive = vv.filter(([k, v]) => !v.via && !st.mod[per.get(k).su]?.via);
    return {
      aggiunti: st.anns.length,
      risposte: vive.reduce((n, [, v]) => n + (v.risposte || []).filter(r => r.testo.trim()).length, 0),
      cambiati: vive.filter(([, v]) => v.testo != null).length,
      risolti: vive.filter(([, v]) => v.stato === 'Completed').length,
      riaperti: vive.filter(([, v]) => v.stato === 'None').length,
      tolti: vv.filter(([, v]) => v.via).length,
    };
  }
  const NOMI = {
    aggiunti: ['commento aggiunto', 'commenti aggiunti'],
    risposte: ['risposta', 'risposte'],
    cambiati: ['commento cambiato', 'commenti cambiati'],
    risolti: ['commento risolto', 'commenti risolti'],
    riaperti: ['commento riaperto', 'commenti riaperti'],
    tolti: ['commento tolto', 'commenti tolti'],
  };
  const fatte = () =>
    Object.entries(conta())
      .filter(([, n]) => n)
      .map(([k, n]) => plural(n, ...NOMI[k]));
  function pulsanti() {
    runBtn.disabled = !fatte().length;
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
  // il riepilogo: tutti i commenti del documento come sono adesso, con le risposte
  async function riepilogo() {
    await letti;
    const io = author.trim(),
      voci = [];
    for (const { x, a } of inOrdine())
      if (a) voci.push({ page: a.page, nome: K[a.kind], quote: a.quote, testo: a.text, autore: io, risposte: [] });
      else
        voci.push({
          page: x.page,
          nome: x.nome,
          quote: x.righe.length ? await citazione(x) : '',
          testo: testoDi(x),
          autore: x.autore,
          stato: STATI[statoDi(x)]?.[0],
          risposte: [
            ...vecchi.filter(r => r.su === x.k && !tolto(r)).map(r => ({ autore: r.autore, testo: testoDi(r) })),
            ...(st.mod[x.k]?.risposte || []).filter(r => r.testo.trim()).map(r => ({ autore: io, testo: r.testo })),
          ],
        });
    return new TextEncoder().encode(Annota.summary(voci, doc.name));
  }
  const riepB = h(
    'button',
    {
      type: 'button',
      class: 'btn sm',
      style: { marginTop: '10px' },
      onclick: async () => download(await riepilogo(), doc.base + ' - riepilogo commenti.txt', 'text/plain'),
    },
    ic('download', 15),
    'Scarica il riepilogo (.txt)',
  );
  const runBtn = h(
    'button',
    { class: 'btn primary big btn-run', onclick: run },
    ic('comment', 18),
    docAttivo.S && !docAttivo.finestra ? 'Applica i commenti' : 'Salva i commenti',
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
      sec('Commenti', h('div', { class: 'row', style: { gap: '4px', flexWrap: 'wrap', marginBottom: '8px' } }, ...storia.bottoni()), vista, list, riepB),
      h(
        'div',
        { class: 'hint' },
        'Evidenzia, Sottolinea e Barra seguono le righe del testo che trascini; Nota mette un commento dove tocchi. I ' +
          'commenti già nel file si modificano, si tolgono, ricevono risposta e si segnano come risolti da qui.',
      ),
    ],
    [runBtn],
  );
  drawList();
  viewer.render();
  // nel documento aperto i commenti sono un passaggio: si applica cambiando strumento, si annulla, si riapre per cambiarlo
  const save = () => JSON.stringify(daSalvare());
  Flow.trackTool(save, {
    save,
    restore: async s => {
      const o = JSON.parse(s),
        l = (Array.isArray(o) ? o : o.anns).filter(a => a.page <= doc.numPages);
      for (const a of l) a.vp = await vpOf(a.page);
      await letti;
      st.anns = l;
      st.mod = Object.fromEntries(Object.entries(o.mod || {}).filter(([k]) => per.has(k)));
      seq = Math.max(0, ...l.map(a => a.id));
      const dove = l[0]?.page || per.get(Object.keys(st.mod)[0])?.page;
      if (dove) viewer.go(dove);
      nascondi();
      viewer.refresh();
      drawList();
    },
  });
  async function run() {
    await withBusy('Salvataggio dei commenti…', async () => {
      await letti;
      const cose = fatte();
      const bytes = await Annota.save(doc.bytes, st.anns, author.trim(), daSalvare().mod);
      showResult(
        [
          { name: doc.base + ' - commenti.pdf', bytes, info: cose.join(', '), label: cose.length === 1 ? cose[0] : 'Commenti aggiornati' },
          // nello spazio di lavoro il documento va avanti e basta: il riepilogo si scarica dal pannello
          ...(!docAttivo.S || docAttivo.finestra
            ? [{ name: doc.base + ' - riepilogo commenti.txt', bytes: await riepilogo(), type: 'text/plain', info: 'Riepilogo' }]
            : []),
        ],
        {
          version: 0,
          title: 'Commenti salvati',
          zipName: doc.base + ' - commenti.zip',
          note: `${cose.join(', ')}: si vedono e si rispondono in Acrobat, Anteprima di macOS, Chrome ed Edge.`,
        },
      );
    });
  }
}
