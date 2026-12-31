import { parallelSlots, sec, workspace } from './attrezzi-pdf.js';
import { checkbox, iconBtn, plural, renderPageCanvas, saveDoc, seg, showResult, toast } from './avvio.js';
import { Errors } from './errori.js';
import { XlsxOut } from './excel.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, PDFLib, disponibile } from './librerie.js';
import { acceptFiles, onLeave } from './navigazione.js';
import { makeOcrWorker, ocrRecognizePage } from './ocr-motore.js';
import { OCRPrep } from './ocr-preparazione.js';
import { batchOpenPdfs, batchRow, batchThumb } from './ocr-strumento.js';
import { ricorda, rifacibile } from './scelte-ricordate.js';
import { TOOLS } from './strumenti-elenco.js';
import { Report } from './tipo-documento.js';
import STILE_DEL_MODULO from '../stile/moduli/app-confronta.css';
aggiungiStile(STILE_DEL_MODULO, 'app-confronta');
/* =====================================================================
   Confronta PDF: due o più versioni dello stesso documento. Le parole (anche dalle scansioni, con l'OCR)
   si allineano e restano le differenze vere: aggiunte, eliminazioni, modifiche, in evidenza gli importi
   e le date cambiati. In uscita il PDF nuovo con le modifiche evidenziate (note con il testo di prima),
   il rapporto in PDF o Word e l'elenco in Excel.
   ===================================================================== */
export const DocDiff = (() => {
  /* ---------- parole con la loro posizione sulla pagina (riquadri in coordinate PDF) ---------- */
  // quadrilatero di una parola: dall'inizio del primo carattere alla fine dell'ultimo, sulla linea di base
  const quadOf = (s, e) => {
    const up = s.H * 0.9,
      dn = s.H * 0.22;
    return [s.x0 + s.nx * up, s.y0 + s.ny * up, e.x1 + s.nx * up, e.y1 + s.ny * up, s.x0 - s.nx * dn, s.y0 - s.ny * dn, e.x1 - s.nx * dn, e.y1 - s.ny * dn];
  };
  const MEAS = document.createElement('canvas').getContext('2d');
  async function textTokens(page, p) {
    const tc = await page.getTextContent();
    const chars = [];
    let last = null;
    const push = c => chars.push(c);
    for (const it of tc.items) {
      const s = it.str || '';
      if (!s) {
        if (it.hasEOL) push({ ch: '\n' });
        continue;
      }
      const [a, b, c, d, e, f] = it.transform;
      const L = Math.hypot(a, b) || 1,
        ux = a / L,
        uy = b / L,
        fs = Math.hypot(c, d) || L;
      const W = it.width || s.length * fs * 0.5,
        H = it.height || fs;
      // spazio tra due pezzi di testo: se c'è un vuoto, o se si va a capo
      if (last) {
        const gap = (e - last.ex) * ux + (f - last.ey) * uy,
          off = Math.abs((f - last.ey) * ux - (e - last.ex) * uy);
        if (gap > fs * 0.18 || gap < -fs * 0.5 || off > fs * 0.6) push({ ch: ' ' });
      }
      // posizione di ogni carattere: larghezze misurate con un carattere simile, riportate alla larghezza vera del pezzo
      const cs = [...s],
        fam = tc.styles?.[it.fontName]?.fontFamily || 'sans-serif';
      MEAS.font = `100px ${fam}`;
      const cum = [0];
      let acc = 0;
      for (const ch of cs) {
        acc += MEAS.measureText(ch).width || 50;
        cum.push(acc);
      }
      const kf = acc > 0 ? W / acc : 0;
      cs.forEach((ch, k) => {
        const s0 = cum[k] * kf,
          s1 = cum[k + 1] * kf;
        push({ ch, x0: e + ux * s0, y0: f + uy * s0, x1: e + ux * s1, y1: f + uy * s1, nx: -uy, ny: ux, H });
      });
      last = { ex: e + ux * W, ey: f + uy * W };
      if (it.hasEOL) {
        push({ ch: '\n' });
        last = null;
      }
    }
    const toks = [];
    let cur = null;
    const flush = () => {
      if (cur) {
        toks.push({ t: cur.t, p, q: [quadOf(cur.s, cur.e)] });
        cur = null;
      }
    };
    for (const c of chars) {
      if (/\s/.test(c.ch)) {
        flush();
        if (c.ch === '\n' && toks.length) toks[toks.length - 1].eol = true;
        continue;
      }
      if (!cur) cur = { t: c.ch, s: c, e: c };
      else {
        cur.t += c.ch;
        cur.e = c;
      }
    }
    flush();
    return toks;
  }
  // parole lette con l'OCR, riportate sulla pagina PDF
  function ocrTokens(rec, page, p) {
    const [x0, y0, x1, y1] = page.view,
      W = x1 - x0,
      H = y1 - y0,
      r = ((page.rotate % 360) + 360) % 360;
    const T = (dx, dy) =>
      r === 90 ? [x0 + dy, y0 + dx] : r === 180 ? [x0 + W - dx, y0 + dy] : r === 270 ? [x0 + W - dy, y0 + H - dx] : [x0 + dx, y0 + H - dy];
    const Mi = OCRPrep.inv(rec.prep.M),
      sc = rec.r.scale;
    const P = (x, y) => {
      const [ox, oy] = OCRPrep.apply(Mi, x, y);
      return T(ox / sc, oy / sc);
    };
    const toks = [];
    for (const line of rec.data.lines || []) {
      // via i segni sparsi letti per sbaglio (bordi, firme, sporco): solo parole con lettere o cifre
      const ws = (line.words || []).filter(w => {
        const t = (w.text || '').trim(),
          c = w.confidence ?? 100;
        return t && c >= 20 && /[\p{L}\p{N}]/u.test(t) && !(t.length <= 2 && c < 45);
      });
      ws.forEach((w, i) => {
        const b = w.bbox;
        toks.push({ t: w.text.trim(), p, q: [[...P(b.x0, b.y0), ...P(b.x1, b.y0), ...P(b.x0, b.y1), ...P(b.x1, b.y1)]], eol: i === ws.length - 1, ocr: true });
      });
    }
    return toks;
  }
  // parole spezzate a fine riga («contrat- / to») tornano intere
  function dehyphen(toks) {
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i],
        n = toks[i + 1];
      if (n && t.eol && /\p{L}-$/u.test(t.t) && /^\p{Ll}/u.test(n.t)) {
        out.push({ ...n, t: t.t.slice(0, -1) + n.t, q: [...t.q, ...n.q], p: t.p });
        i++;
      } else out.push(t);
    }
    return out;
  }
  const norm = (t, o) => {
    let s = t
      .normalize('NFKC')
      .replace(/[’‘`´]/g, "'")
      .replace(/[“”«»]/g, '"')
      .replace(/[–—−]/g, '-');
    if (o.ignoreCase) s = s.toLowerCase();
    if (o.ignorePunct) s = s.replace(/[^\p{L}\p{N}]+/gu, '');
    return s;
  };

  /* ---------- allineamento: ancore uniche (patience) e, nei tratti brevi, la sottosequenza comune più lunga ---------- */
  function diffSeq(A, B) {
    const ops = [];
    const add = (type, a0, a1, b0, b1) => {
      if (a1 - a0 === 0 && b1 - b0 === 0) return;
      const l = ops[ops.length - 1];
      if (l && l.type === type && l.a1 === a0 && l.b1 === b0) {
        l.a1 = a1;
        l.b1 = b1;
      } else ops.push({ type, a0, a1, b0, b1 });
    };
    const gap = (a0, a1, b0, b1) => {
      if (a1 > a0) add('del', a0, a1, b0, b0);
      if (b1 > b0) add('ins', a1, a1, b0, b1);
    };
    function lcs(a0, a1, b0, b1) {
      const n = a1 - a0,
        m = b1 - b0,
        T = new Uint32Array((n + 1) * (m + 1));
      for (let i = n - 1; i >= 0; i--)
        for (let j = m - 1; j >= 0; j--)
          T[i * (m + 1) + j] = A[a0 + i] === B[b0 + j] ? T[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(T[(i + 1) * (m + 1) + j], T[i * (m + 1) + j + 1]);
      let i = 0,
        j = 0,
        ga = 0,
        gb = 0;
      while (i < n && j < m) {
        if (A[a0 + i] === B[b0 + j]) {
          gap(a0 + ga, a0 + i, b0 + gb, b0 + j);
          add('eq', a0 + i, a0 + i + 1, b0 + j, b0 + j + 1);
          i++;
          j++;
          ga = i;
          gb = j;
        } else if (T[(i + 1) * (m + 1) + j] >= T[i * (m + 1) + j + 1]) i++;
        else j++;
      }
      gap(a0 + ga, a1, b0 + gb, b1);
    }
    function rec(a0, a1, b0, b1, depth = 0) {
      let s = 0;
      while (a0 + s < a1 && b0 + s < b1 && A[a0 + s] === B[b0 + s]) s++;
      if (s) add('eq', a0, a0 + s, b0, b0 + s);
      a0 += s;
      b0 += s;
      let e = 0;
      while (a1 - e > a0 && b1 - e > b0 && A[a1 - 1 - e] === B[b1 - 1 - e]) e++;
      const tail = e ? [a1 - e, a1, b1 - e, b1] : null;
      a1 -= e;
      b1 -= e;
      if (a0 === a1 || b0 === b1) gap(a0, a1, b0, b1);
      else if ((a1 - a0) * (b1 - b0) <= 250000) lcs(a0, a1, b0, b1);
      else {
        // parole che compaiono una volta sola in entrambi i tratti: punti fermi
        const ca = new Map(),
          cb = new Map();
        for (let i = a0; i < a1; i++) ca.set(A[i], (ca.get(A[i]) || 0) + 1);
        for (let j = b0; j < b1; j++) cb.set(B[j], (cb.get(B[j]) || 0) + 1);
        const posB = new Map();
        for (let j = b0; j < b1; j++) if (cb.get(B[j]) === 1 && ca.get(B[j]) === 1) posB.set(B[j], j);
        const pairs = [];
        for (let i = a0; i < a1; i++) if (posB.has(A[i])) pairs.push([i, posB.get(A[i])]);
        // la sequenza crescente più lunga (in B) tra le ancore
        const tails = [],
          prev = new Int32Array(pairs.length).fill(-1),
          idx = [];
        pairs.forEach(([, j], k) => {
          let lo = 0,
            hi = tails.length;
          while (lo < hi) {
            const md = (lo + hi) >> 1;
            if (pairs[tails[md]][1] < j) lo = md + 1;
            else hi = md;
          }
          if (lo) prev[k] = tails[lo - 1];
          tails[lo] = k;
        });
        for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prev[k]) idx.push(pairs[k]);
        idx.reverse();
        if (!idx.length || depth > 40) {
          gap(a0, a1, b0, b1);
        } else {
          let pa = a0,
            pb = b0;
          for (const [i, j] of idx) {
            rec(pa, i, pb, j, depth + 1);
            add('eq', i, i + 1, j, j + 1);
            pa = i + 1;
            pb = j + 1;
          }
          rec(pa, a1, pb, b1, depth + 1);
        }
      }
      if (tail) add('eq', ...tail);
    }
    rec(0, A.length, 0, B.length);
    return ops;
  }
  /* ---------- dalle operazioni alle modifiche leggibili ---------- */
  const NUM = /\d/;
  function changes(ta, tb, ops) {
    const out = [];
    for (let k = 0; k < ops.length; k++) {
      const o = ops[k];
      if (o.type === 'eq') continue;
      // eliminazione + aggiunta vicine (anche separate da una o due parole uguali) = una modifica sola
      let a0 = o.a0,
        a1 = o.a1,
        b0 = o.b0,
        b1 = o.b1,
        j = k;
      while (j + 2 < ops.length && ops[j + 1].type === 'eq' && ops[j + 1].a1 - ops[j + 1].a0 <= 2 && ops[j + 2].type !== 'eq') {
        j += 2;
        a1 = ops[j].a1;
        b1 = ops[j].b1;
      }
      if (j + 1 < ops.length && ops[j + 1].type !== 'eq') {
        j++;
        a1 = ops[j].a1;
        b1 = ops[j].b1;
      }
      k = j;
      const oldT = ta
          .slice(a0, a1)
          .map(t => t.t)
          .join(' '),
        newT = tb
          .slice(b0, b1)
          .map(t => t.t)
          .join(' ');
      const type = a1 > a0 && b1 > b0 ? 'mod' : a1 > a0 ? 'del' : 'add';
      const ctxB = tb
          .slice(Math.max(0, b0 - 6), b0)
          .map(t => t.t)
          .join(' '),
        ctxA = ta
          .slice(Math.max(0, a0 - 6), a0)
          .map(t => t.t)
          .join(' ');
      // dove si trova nel documento nuovo (per le eliminazioni: subito dopo la parola che precede)
      const at = b1 > b0 ? tb[b0] : tb[Math.max(0, b0 - 1)] || tb[0];
      out.push({
        type,
        oldT,
        newT,
        a0,
        a1,
        b0,
        b1,
        pageA: ta[a0]?.p ?? ta[Math.max(0, a0 - 1)]?.p ?? 1,
        pageB: at?.p ?? 1,
        anchor: at,
        after: b1 === b0 && b0 > 0,
        ctx: ctxB || ctxA,
        numbers: NUM.test(oldT + newT),
      });
    }
    return out;
  }
  // a quale pagina del documento vecchio corrisponde ogni pagina del nuovo (la più frequente tra le parole uguali)
  function pageMap(ta, tb, ops, nB) {
    const votes = Array.from({ length: nB + 1 }, () => new Map());
    for (const o of ops)
      if (o.type === 'eq')
        for (let i = 0; i < o.a1 - o.a0; i++) {
          const pb = tb[o.b0 + i].p,
            pa = ta[o.a0 + i].p;
          votes[pb].set(pa, (votes[pb].get(pa) || 0) + 1);
        }
    return votes.map(m => {
      let best = null,
        bn = 0;
      for (const [k, v] of m)
        if (v > bn) {
          bn = v;
          best = k;
        }
      return best;
    });
  }
  async function compare(ta0, tb0, opts = {}) {
    const ta = dehyphen(ta0),
      tb = dehyphen(tb0);
    const A = ta.map(t => norm(t.t, opts)),
      B = tb.map(t => norm(t.t, opts));
    // con «ignora la punteggiatura» le parole fatte solo di segni spariscono
    // trattini e segni isolati non sono parole (e le scansioni non sempre li leggono): non contano
    const word = s => s && !/^\p{P}+$/u.test(s);
    const ka = [],
      kb = [];
    A.forEach((s, i) => word(s) && ka.push(i));
    B.forEach((s, i) => word(s) && kb.push(i));
    const TA = ka.map(i => ta[i]),
      TB = kb.map(i => tb[i]);
    const ops = diffSeq(
      ka.map(i => A[i]),
      kb.map(i => B[i]),
    );
    const list = changes(TA, TB, ops);
    const same = ops.filter(o => o.type === 'eq').reduce((s, o) => s + o.a1 - o.a0, 0);
    return { ta: TA, tb: TB, ops, list, similarity: (2 * same) / Math.max(1, TA.length + TB.length) };
  }
  return { textTokens, ocrTokens, compare, pageMap, diffSeq, norm };
})();

/* PDF nuovo con le modifiche evidenziate: evidenziatore (verde = aggiunto, arancio = modificato) con il testo di
   prima nella nota, e una nota rossa dove è stato tolto qualcosa */
export async function annotateDiff(bytes, res, { label }) {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const ctx = pdf.context,
    pages = pdf.getPages();
  const { PDFName, PDFString, PDFHexString } = PDFLib;
  const txt = s => PDFHexString.fromText(s);
  const COL = { add: [0.62, 0.9, 0.66], mod: [1, 0.8, 0.5], del: [0.93, 0.27, 0.27] };
  const short = s => (s.length > 400 ? s.slice(0, 400) + '…' : s);
  let n = 0;
  for (const c of res.list) {
    if (c.type === 'visual') {
      const page = pages[c.pageB - 1];
      if (!page) continue;
      const [x0, y0, x1, y1] = c.rect;
      const ap = ctx.register(
        ctx.stream(`0.86 0.15 0.15 RG 1.5 w ${x0 + 1} ${y0 + 1} ${x1 - x0 - 2} ${y1 - y0 - 2} re S`, {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [x0, y0, x1, y1],
        }),
      );
      const a = ctx.obj({
        Type: 'Annot',
        Subtype: 'Square',
        Rect: [x0, y0, x1, y1],
        C: COL.del,
        F: 4,
        T: txt('file360'),
        Contents: txt('Differenza grafica: immagini, firme, timbri o tabelle diversi dalla versione precedente.'),
        AP: { N: ap },
      });
      page.node.addAnnot(ctx.register(a));
      n++;
      continue;
    }
    const isDel = c.type === 'del';
    const qs = isDel ? [] : res.tb.slice(c.b0, c.b1).flatMap(t => t.q);
    const byPage = new Map();
    if (isDel) {
      const t = c.anchor;
      if (!t) continue;
      byPage.set(t.p, [t.q[t.q.length - 1]]);
    } else
      res.tb.slice(c.b0, c.b1).forEach(t => {
        const arr = byPage.get(t.p) || [];
        arr.push(...t.q);
        byPage.set(t.p, arr);
      });
    const note =
      c.type === 'add'
        ? `Aggiunto: «${short(c.newT)}»`
        : c.type === 'del'
          ? `Eliminato: «${short(c.oldT)}»`
          : `Prima: «${short(c.oldT)}»\nOra: «${short(c.newT)}»`;
    for (const [p, quads] of byPage) {
      const page = pages[p - 1];
      if (!page) continue;
      const xs = quads.flatMap(q => [q[0], q[2], q[4], q[6]]),
        ys = quads.flatMap(q => [q[1], q[3], q[5], q[7]]);
      const R = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(v => Math.round(v * 100) / 100);
      if (isDel) {
        // nota rossa subito dopo la parola che precede il testo tolto
        const q = quads[0],
          x = c.after ? Math.max(q[2], q[6]) : Math.min(q[0], q[4]),
          y = Math.max(q[1], q[3]);
        const a = ctx.obj({
          Type: 'Annot',
          Subtype: 'Text',
          Rect: [x - 2, y - 14, x + 12, y],
          Name: 'Comment',
          C: COL.del,
          F: 4,
          Open: false,
          T: txt('file360'),
          Contents: txt(note),
          Subj: txt('Eliminato'),
        });
        page.node.addAnnot(ctx.register(a));
        n++;
        continue;
      }
      const qp = quads.flat().map(v => Math.round(v * 100) / 100);
      const col = COL[c.type];
      let path = '';
      for (const q of quads)
        path += `${q[0].toFixed(2)} ${q[1].toFixed(2)} m ${q[2].toFixed(2)} ${q[3].toFixed(2)} l ${q[6].toFixed(2)} ${q[7].toFixed(2)} l ${q[4].toFixed(2)} ${q[5].toFixed(2)} l h `;
      const gs = ctx.obj({ Type: 'ExtGState', BM: 'Multiply', CA: 1, ca: 1 });
      const ap = ctx.register(
        ctx.stream(`/GS0 gs ${col.join(' ')} rg ${path}f`, { Type: 'XObject', Subtype: 'Form', BBox: R, Resources: { ExtGState: { GS0: gs } } }),
      );
      const a = ctx.obj({
        Type: 'Annot',
        Subtype: 'Highlight',
        Rect: R,
        QuadPoints: qp,
        C: col,
        F: 4,
        T: txt('file360'),
        Contents: txt(note),
        Subj: txt(c.type === 'add' ? 'Aggiunto' : 'Modificato'),
        AP: { N: ap },
      });
      page.node.addAnnot(ctx.register(a));
      n++;
    }
  }
  try {
    pdf.setSubject(label);
  } catch {}
  return { bytes: await saveDoc(pdf), n };
}

export async function startConfronta(stage, files, tool) {
  tool ||= TOOLS.confronta;
  // si può partire anche da un solo file: le altre versioni si aggiungono quando sono pronte
  const docs = files.length ? await batchOpenPdfs(files) : [];
  // in ordine di data di modifica del file: prima la versione più vecchia (finché non le riordini tu)
  const byDate = () => docs.sort((a, b) => (a.file.lastModified || 0) - (b.file.lastModified || 0));
  byDate();
  let moved = false;
  const st = { pairs: 'prev', ignoreCase: false, ignorePunct: false, out: { annot: true, pdf: true, docx: false, xlsx: false }, filter: 'all' };
  ricorda('confronta', st, ['pairs', 'ignoreCase', 'ignorePunct', 'out'], {
    rimetti() {
      curPair = 0;
      curChange = -1;
      refresh();
    },
  });
  const rows = h('div', { class: 'filelist cf-files' });
  const titleEl = h('div', { class: 'tb-title' });
  const picker = h('input', {
    type: 'file',
    accept: tool.accept,
    multiple: true,
    hidden: true,
    onchange: () => {
      const f = acceptFiles(tool, picker.files);
      picker.value = '';
      if (f.length) addFiles(f);
    },
  });
  const addLbl = h('b'),
    addSub = h('span', { class: 'small muted' });
  const addSlot = h(
    'button',
    { class: 'cf-add', type: 'button', onclick: () => picker.click() },
    ic('plus', 22),
    h('span', { class: 'cf-add-t' }, addLbl, addSub),
  );
  // trascinare i file nell'area di lavoro li aggiunge
  const dropTarget = el => {
    el.addEventListener('dragover', e => {
      e.preventDefault();
      addSlot.classList.add('over');
    });
    el.addEventListener('dragleave', e => {
      if (!el.contains(e.relatedTarget)) addSlot.classList.remove('over');
    });
    el.addEventListener('drop', e => {
      e.preventDefault();
      e.stopPropagation();
      addSlot.classList.remove('over');
      const f = acceptFiles(tool, e.dataTransfer.files);
      if (f.length) addFiles(f);
    });
  };
  async function addFiles(list) {
    let add;
    try {
      add = await batchOpenPdfs(list);
    } catch (e) {
      return Errors.show(e);
    }
    const key = d => `${d.name}|${d.size}`,
      known = new Set(docs.map(key));
    const dup = add.filter(d => known.has(key(d)));
    if (dup.length) toast(`${dup.map(d => d.name).join(', ')}: ${dup.length > 1 ? 'sono già' : 'è già'} nell’elenco`, 'error');
    docs.push(...add.filter(d => !dup.includes(d)));
    if (!moved) byDate();
    curPair = 0;
    curChange = -1;
    drawRows();
    refresh();
    pump();
  }
  function removeDoc(d) {
    const i = docs.indexOf(d);
    if (i < 0) return;
    docs.splice(i, 1);
    curPair = 0;
    curChange = -1;
    drawRows();
    refresh();
  }
  const drawRows = () => {
    const els = docs.map((d, i) => {
      const r = (d._row ||= batchRow(d.name, '', batchThumb(d)));
      r.subEl.textContent = `${i === 0 ? 'Versione di partenza' : 'Versione ' + (i + 1)} · ${plural(d.numPages, 'pagina', 'pagine')}`;
      r.el.querySelector('.cf-move')?.remove();
      r.el.querySelector('.fr-info').after(
        h(
          'div',
          { class: 'cf-move' },
          iconBtn('left', 'Prima', () => move(i, -1)),
          iconBtn('right', 'Dopo', () => move(i, 1)),
          iconBtn('x', 'Togli dal confronto', () => removeDoc(d)),
        ),
      );
      const [bl, br] = r.el.querySelectorAll('.cf-move button');
      bl.disabled = i === 0;
      br.disabled = i === docs.length - 1;
      bl.hidden = br.hidden = docs.length < 2; // un file solo non ha un prima e un dopo: il posto va al suo nome
      r.el.toggleAttribute('data-letto', !!d._tok && !d._tok.error);
      if (d._tok)
        r.done(
          d._tok.error
            ? 'Non leggibile'
            : d._tok.ocr
              ? `Letto (${plural(d._tok.ocr, 'pagina', 'pagine')} con l’OCR)`
              : `${d._tok.list.length.toLocaleString('it-IT')} parole`,
        );
      return r.el;
    });
    addLbl.textContent = docs.length === 0 ? 'Carica la prima versione' : docs.length === 1 ? 'Aggiungi la seconda versione' : 'Aggiungi un’altra versione';
    addSub.textContent = docs.length === 1 ? 'Clicca o trascina qui il PDF da confrontare con questo' : 'Clicca o trascina qui il PDF';
    rows.replaceChildren(...els, addSlot, picker);
    titleEl.textContent = docs.length < 2 ? 'In attesa della seconda versione' : `${plural(docs.length, 'versione', 'versioni')} a confronto`;
    pairsSec.hidden = docs.length <= 2;
    runBtn.disabled = creaQui.disabled = docs.length < 2;
    runBtn.title = docs.length < 2 ? 'Carica almeno due versioni da confrontare' : '';
  };
  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= docs.length) return;
    [docs[i], docs[j]] = [docs[j], docs[i]];
    moved = true;
    curPair = 0;
    curChange = -1;
    drawRows();
    refresh();
  }

  /* ---------- lettura delle parole (le scansioni con l'OCR), man mano che i file arrivano ---------- */
  const workers = [];
  onLeave(() => workers.forEach(w => w && w.then(x => x.terminate()).catch(() => {})));
  const getW = k => (workers[k] ||= makeOcrWorker(new Set(['ita']), 300));
  let alive = true;
  onLeave(() => {
    alive = false;
  });
  async function readDoc(d, k, r) {
    const list = [];
    let ocr = 0;
    for (let p = 1; p <= d.numPages && alive; p++) {
      const page = await d.pdfjs.getPage(p);
      let t = await DocDiff.textTokens(page, p);
      if (t.map(x => x.t).join('').length < 20 && disponibile('tesseract')) {
        r?.prog(null, `Pagina ${p}: lettura della scansione (OCR)…`);
        try {
          const rec = await ocrRecognizePage(await getW(k), d.pdfjs, p, { dpi: 300, auto: true, fix: true, langs: new Set(['ita']) });
          t = DocDiff.ocrTokens(rec, page, p);
          rec.r.canvas.width = 0;
          rec.prep.release?.();
          ocr++;
        } catch (e) {
          console.warn(e);
        }
      }
      list.push(...t);
      r?.prog(p / d.numPages);
    }
    return { list, ocr };
  }
  const active = new Set(),
    waiters = [];
  const pending = () => docs.filter(d => !d._tok && !d._reading);
  async function slot(k) {
    for (;;) {
      const d = pending()[0];
      if (!d || !alive) return;
      d._reading = true;
      d._row?.start('Lettura…');
      try {
        d._tok = await readDoc(d, k, d._row);
      } catch (e) {
        console.error(e);
        d._tok = { list: [], ocr: 0, error: e.message };
      }
      d._reading = false;
      if (docs.includes(d)) {
        drawRows();
        refresh();
      }
    }
  }
  function pump() {
    const K = Math.max(1, Math.min(parallelSlots(), docs.length));
    for (let k = 0; k < K; k++)
      if (!active.has(k) && pending().length) {
        active.add(k);
        slot(k).finally(() => {
          active.delete(k);
          if (!active.size) waiters.splice(0).forEach(f => f());
        });
      }
  }
  const allRead = () =>
    new Promise(res => {
      if (!active.size && !pending().length) res();
      else waiters.push(res);
    });

  /* ---------- coppie e risultati ---------- */
  const results = new Map();
  const pairs = () => docs.slice(1).map((d, i) => [st.pairs === 'first' ? 0 : i, i + 1]);
  const sig = () => JSON.stringify([st.ignoreCase, st.ignorePunct]);
  async function resultFor(ai, bi) {
    const key = `${docs[ai].id}>${docs[bi].id}>${sig()}`;
    if (results.has(key)) return results.get(key);
    const r = await DocDiff.compare(docs[ai]._tok.list, docs[bi]._tok.list, st);
    r.map = DocDiff.pageMap(r.ta, r.tb, r.ops, docs[bi].numPages);
    // pagine senza differenze nel testo ma diverse nell'aspetto (firme, timbri, immagini)
    const changedB = new Set(r.list.map(c => c.pageB));
    for (let pb = 1; pb <= docs[bi].numPages; pb++) {
      const pa = r.map[pb];
      if (!pa || changedB.has(pb)) continue;
      const v = await visualDiff(docs[ai], pa, docs[bi], pb).catch(() => null);
      if (v) r.list.push({ type: 'visual', pageA: pa, pageB: pb, rect: v, oldT: '', newT: '', ctx: '' });
    }
    r.list.sort((x, y) => x.pageB - y.pageB || (x.b0 ?? 1e9) - (y.b0 ?? 1e9));
    results.set(key, r);
    return r;
  }
  // differenza d'aspetto tra due pagine dello stesso formato (bassa risoluzione); restituisce il riquadro in coordinate PDF
  async function visualDiff(da, pa, db, pb) {
    const [A, B] = await Promise.all([da.pdfjs.getPage(pa), db.pdfjs.getPage(pb)]);
    const va = A.getViewport({ scale: 1 }),
      vb = B.getViewport({ scale: 1 });
    if (Math.abs(va.width - vb.width) > 2 || Math.abs(va.height - vb.height) > 2) return null;
    const [ra, rb] = await Promise.all([renderPageCanvas(da.pdfjs, pa, 50), renderPageCanvas(db.pdfjs, pb, 50)]);
    const w = Math.min(ra.canvas.width, rb.canvas.width),
      hh = Math.min(ra.canvas.height, rb.canvas.height);
    const a = ra.canvas.getContext('2d').getImageData(0, 0, w, hh).data,
      b = rb.canvas.getContext('2d').getImageData(0, 0, w, hh).data;
    // anche un cambio di colore (firma blu invece che nera) conta; i bordi sfumati no
    let n = 0,
      x0 = w,
      y0 = hh,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < hh; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 60) {
          n++;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    ra.canvas.width = rb.canvas.width = 0;
    if (n < Math.max(12, w * hh * 0.0002)) return null;
    const k = 1 / rb.scale;
    const [vx0, vy0] = vb.convertToPdfPoint(x0 * k - 3, y0 * k - 3),
      [vx1, vy1] = vb.convertToPdfPoint((x1 + 1) * k + 3, (y1 + 1) * k + 3);
    return [Math.min(vx0, vx1), Math.min(vy0, vy1), Math.max(vx0, vx1), Math.max(vy0, vy1)];
  }

  /* ---------- interfaccia ---------- */
  const view = h('div', { class: 'cf-view' });
  let curPair = 0,
    curChange = -1;
  const pairTabs = h('div', { class: 'cf-tabs' });
  async function refresh() {
    if (docs.length < 2) {
      pairTabs.replaceChildren();
      view.replaceChildren(
        h(
          'div',
          { class: 'hint cf-need' },
          ic('swap', 18),
          h(
            'span',
            {},
            docs.length ? `Carica la seconda versione: la confronto con «${docs[0].name}».` : 'Carica le versioni da confrontare, anche una alla volta.',
          ),
        ),
      );
      return;
    }
    const P = pairs();
    curPair = Math.max(0, Math.min(curPair, P.length - 1));
    pairTabs.replaceChildren(
      ...(P.length > 1
        ? P.map(([a, b], i) =>
            h(
              'button',
              {
                class: 'chip' + (i === curPair ? ' on' : ''),
                onclick: () => {
                  curPair = i;
                  curChange = -1;
                  refresh();
                },
              },
              `${a + 1} → ${b + 1}`,
            ),
          )
        : []),
    );
    const [ai, bi] = P[curPair];
    if (!docs[ai]?._tok || !docs[bi]?._tok) {
      view.replaceChildren(h('div', { class: 'muted cf-wait' }, 'Lettura dei documenti…'));
      return;
    }
    const d0 = docs[ai],
      d1 = docs[bi],
      r = await resultFor(ai, bi);
    if (docs[ai] !== d0 || docs[bi] !== d1) return; // nel frattempo l'elenco è cambiato
    drawResult(r, ai, bi);
  }
  const typeLabel = { add: 'Aggiunto', del: 'Eliminato', mod: 'Modificato', visual: 'Grafica' };
  function drawResult(r, ai, bi) {
    const L = r.list,
      cnt = t => L.filter(c => c.type === t).length;
    const nums = L.filter(c => c.numbers);
    const pagesB = new Set(L.map(c => c.pageB));
    const FILTERS = [
      ['all', `Tutte (${L.length})`, 1],
      ['numbers', `Importi, date e numeri (${nums.length})`, nums.length],
      ['mod', `Modifiche (${cnt('mod')})`, cnt('mod')],
      ['add', `Aggiunte (${cnt('add')})`, cnt('add')],
      ['del', `Eliminazioni (${cnt('del')})`, cnt('del')],
      ['visual', `Grafiche (${cnt('visual')})`, cnt('visual')],
    ];
    // i filtri che non trovano niente non servono (quello scelto resta, così si può togliere)
    const filtri = FILTERS.filter(([id, , n]) => n || id === st.filter);
    const shown = L.map((c, i) => [c, i]).filter(([c]) => st.filter === 'all' || (st.filter === 'numbers' ? c.numbers : c.type === st.filter));
    const head = h(
      'div',
      { class: 'cf-sum' },
      h(
        'div',
        { class: 'cf-stat' },
        h('b', {}, L.length ? L.length.toLocaleString('it-IT') : '0'),
        h('span', {}, L.length === 1 ? 'differenza' : 'differenze'),
      ),
      h('div', { class: 'cf-stat add' }, h('b', {}, cnt('add')), h('span', {}, 'aggiunte')),
      h('div', { class: 'cf-stat del' }, h('b', {}, cnt('del')), h('span', {}, 'eliminazioni')),
      h('div', { class: 'cf-stat mod' }, h('b', {}, cnt('mod')), h('span', {}, 'modifiche')),
      h('div', { class: 'cf-stat' }, h('b', {}, Math.round(r.similarity * 100) + '%'), h('span', {}, 'testo uguale')),
    );
    const verdict = !L.length
      ? h('div', { class: 'hint ok' }, 'I due documenti hanno lo stesso testo' + (r.similarity === 1 ? ' e lo stesso aspetto.' : '.'))
      : r.similarity < 0.35
        ? h('div', { class: 'hint warn' }, 'I documenti sono molto diversi: forse non sono due versioni dello stesso testo.')
        : nums.length
          ? h('div', { class: 'hint warn' }, `Attenzione: ${plural(nums.length, 'differenza riguarda', 'differenze riguardano')} importi, date o numeri.`)
          : null;
    const chips = h(
      'div',
      { class: 'chips cf-filters' },
      filtri.map(([id, l]) =>
        h(
          'button',
          {
            class: 'chip' + (st.filter === id ? ' on' : ''),
            onclick: () => {
              st.filter = id;
              drawResult(r, ai, bi);
            },
          },
          l,
        ),
      ),
    );
    const list = h(
      'div',
      { class: 'cf-list' },
      shown.slice(0, 400).map(([c, i]) =>
        h(
          'button',
          {
            class: 'cf-item ' + c.type + (i === curChange ? ' on' : ''),
            onclick: () => {
              curChange = i;
              drawResult(r, ai, bi);
            },
          },
          h('span', { class: 'cf-tag' }, typeLabel[c.type]),
          h('span', { class: 'cf-pg muted small' }, `pag. ${c.pageB}`),
          c.type === 'visual'
            ? h('span', { class: 'cf-txt' }, 'Immagini, firme, timbri o tabelle diversi')
            : h(
                'span',
                { class: 'cf-txt' },
                c.ctx ? h('span', { class: 'muted' }, '…' + c.ctx.split(' ').slice(-4).join(' ') + ' ') : null,
                c.oldT ? h('del', {}, c.oldT.length > 160 ? c.oldT.slice(0, 160) + '…' : c.oldT) : null,
                c.oldT && c.newT ? ' → ' : null,
                c.newT ? h('ins', {}, c.newT.length > 160 ? c.newT.slice(0, 160) + '…' : c.newT) : null,
              ),
        ),
      ),
      shown.length > 400 ? h('div', { class: 'muted small', style: { padding: '8px' } }, `… e altre ${shown.length - 400}`) : null,
    );
    const pv = h('div', { class: 'cf-pages' });
    view.replaceChildren(...[head, verdict, L.length ? chips : null, L.length ? h('div', { class: 'cf-body' }, list, pv) : null].filter(Boolean));
    const c = L[curChange] || L[shown[0]?.[1]];
    if (!c) return;
    showPages(r, ai, bi, c, pv);
    // le pagine sono disegnate sulla larghezza che hanno: se il posto cambia (pannello di destra chiuso, finestra allargata)
    // si ridisegnano, sennò resterebbero piccole o sfocate
    let largo = 0,
      attesa = 0;
    misura?.disconnect();
    misura = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      if (largo && Math.abs(w - largo) > 24) {
        clearTimeout(attesa);
        attesa = setTimeout(() => pv.isConnected && showPages(r, ai, bi, c, pv), 160);
      }
      largo = w;
    });
    misura.observe(pv);
  }
  let pageGen = 0,
    misura = null;
  onLeave(() => misura?.disconnect());
  async function showPages(r, ai, bi, c, box) {
    const g = ++pageGen;
    box.replaceChildren(h('div', { class: 'muted cf-wait' }, 'Pagine…'));
    const pb = c.pageB,
      pa = c.type === 'visual' ? c.pageA : (r.ta[c.a0]?.p ?? r.map[pb] ?? c.pageA);
    const draw = async (d, p, toks, col, focus) => {
      const page = await d.pdfjs.getPage(p),
        v0 = page.getViewport({ scale: 1 }),
        W = Math.max(300, Math.floor((box.clientWidth - 14) / 2)),
        dpr = Math.min(2, devicePixelRatio || 1);
      const vp = page.getViewport({ scale: (W / v0.width) * dpr });
      const cv = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height), style: { width: W + 'px' } }),
        cx = cv.getContext('2d');
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: cx, viewport: vp }).promise;
      cx.globalCompositeOperation = 'multiply';
      const rectOf = q => {
        const pts = [
          [q[0], q[1]],
          [q[2], q[3]],
          [q[4], q[5]],
          [q[6], q[7]],
        ].map(([x, y]) => vp.convertToViewportPoint(x, y));
        const xs = pts.map(p2 => p2[0]),
          ys = pts.map(p2 => p2[1]);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      };
      let fy = null;
      for (const [q, color, isF] of toks) {
        const [x, y, w, hh] = rectOf(q);
        cx.fillStyle = color;
        cx.fillRect(x, y, w, hh);
        if (isF) {
          cx.globalCompositeOperation = 'source-over';
          cx.strokeStyle = '#B42318';
          cx.lineWidth = 2 * dpr;
          cx.strokeRect(x - 2, y - 2, w + 4, hh + 4);
          cx.globalCompositeOperation = 'multiply';
          fy ??= y;
        }
      }
      if (focus) {
        cx.globalCompositeOperation = 'source-over';
        const [x0, y0, x1, y1] = focus;
        const a = vp.convertToViewportPoint(x0, y0),
          b = vp.convertToViewportPoint(x1, y1);
        cx.strokeStyle = '#D92D20';
        cx.lineWidth = 2.5 * dpr;
        cx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        fy = Math.min(a[1], b[1]);
      }
      return { cv, fy: fy == null ? null : fy / dpr };
    };
    // tutte le differenze della pagina, quella scelta con il bordo
    const onB = [],
      onA = [];
    r.list.forEach(x => {
      const isF = x === c;
      if (x.type === 'visual') return;
      r.tb.slice(x.b0, x.b1).forEach(t => {
        if (t.p === pb) t.q.forEach(q => onB.push([q, x.type === 'add' ? '#A6E9B4' : '#FFD199', isF]));
      });
      r.ta.slice(x.a0, x.a1).forEach(t => {
        if (t.p === pa) t.q.forEach(q => onA.push([q, x.type === 'del' ? '#FFB4AB' : '#FFD199', isF]));
      });
    });
    const [A, B] = await Promise.all([
      draw(docs[ai], pa, onA, null, c.type === 'visual' ? null : null),
      draw(docs[bi], pb, onB, null, c.type === 'visual' ? c.rect : null),
    ]);
    if (g !== pageGen) return;
    const colA = h(
      'div',
      { class: 'cf-col' },
      h('div', { class: 'cf-colh' }, h('b', {}, `Versione ${ai + 1}`), h('span', { class: 'muted small' }, ` · pag. ${pa}`)),
      h('div', { class: 'cf-scroll' }, A.cv),
    );
    const colB = h(
      'div',
      { class: 'cf-col' },
      h('div', { class: 'cf-colh' }, h('b', {}, `Versione ${bi + 1}`), h('span', { class: 'muted small' }, ` · pag. ${pb}`)),
      h('div', { class: 'cf-scroll' }, B.cv),
    );
    box.replaceChildren(colA, colB);
    // la differenza in vista
    requestAnimationFrame(() => {
      [
        [colA, A.fy],
        [colB, B.fy],
      ].forEach(([col, y]) => {
        if (y != null) col.querySelector('.cf-scroll').scrollTop = Math.max(0, y - 120);
      });
    });
  }

  const pairsSec = sec(
    'Confronta',
    rifacibile(() =>
      seg(
        [
          ['prev', 'Ognuna con la precedente'],
          ['first', 'Tutte con la prima'],
        ],
        st.pairs,
        v => {
          st.pairs = v;
          curPair = 0;
          curChange = -1;
          refresh();
        },
      ),
    ),
  );
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('swap', 18), 'Crea il confronto');
  // con il pannello di destra chiuso il pulsante principale è qui: la barra del documento, che lo accoglie negli altri
  // strumenti, con più file aperti non c'è
  const creaQui = h('button', { class: 'btn primary sm cf-crea', onclick: run }, ic('swap', 15), 'Crea il confronto');
  const main = h('div', { class: 'ws-main cf-ws' }, h('div', { class: 'toolbar' }, titleEl, pairTabs, creaQui), rows, view);
  dropTarget(main);
  workspace(
    stage,
    main,
    [
      pairsSec,
      rifacibile(() =>
        sec(
          'Cosa ignorare',
          checkbox('Maiuscole e minuscole', st.ignoreCase, v => {
            st.ignoreCase = v;
            curChange = -1;
            refresh();
          }),
          checkbox('Punteggiatura', st.ignorePunct, v => {
            st.ignorePunct = v;
            curChange = -1;
            refresh();
          }),
        ),
      ),
      rifacibile(() =>
        sec(
          'Cosa ottenere',
          checkbox(
            'PDF con le modifiche evidenziate',
            st.out.annot,
            v => (st.out.annot = v),
            'La versione nuova con evidenziatore e note: in verde le aggiunte, in arancio le modifiche (con il testo di prima), in rosso dove è stato tolto qualcosa.',
          ),
          checkbox('Rapporto in PDF', st.out.pdf, v => (st.out.pdf = v)),
          checkbox('Rapporto in Word', st.out.docx, v => (st.out.docx = v)),
          checkbox('Elenco in Excel', st.out.xlsx, v => (st.out.xlsx = v)),
        ),
      ),
    ],
    [runBtn],
  );
  drawRows();
  refresh();
  pump();

  async function run() {
    if (docs.length < 2) return toast('Carica almeno due versioni da confrontare', 'error');
    if (!Object.values(st.out).some(Boolean)) return toast('Scegli almeno un risultato', 'error');
    await withBusy(
      'Confronto…',
      async () => {
        Busy.set(null, 'Lettura dei documenti…');
        await Busy.until(allRead());
        const outs = [],
          blocks = [],
          xrows = [];
        const P = pairs();
        for (const [k, [ai, bi]] of P.entries()) {
          Busy.set(k / P.length, `${docs[ai].name} → ${docs[bi].name}`);
          const r = await resultFor(ai, bi),
            A = docs[ai],
            B = docs[bi],
            L = r.list;
          const label = `Confronto con «${A.name}»`;
          if (st.out.annot) {
            const an = await annotateDiff(B.bytes, r, { label });
            outs.push({ name: `${B.base} - modifiche evidenziate.pdf`, bytes: an.bytes, info: `${plural(L.length, 'differenza', 'differenze')} evidenziate` });
          }
          const cnt = t => L.filter(c => c.type === t).length,
            nums = L.filter(c => c.numbers);
          if (P.length > 1) blocks.push({ h: `${A.name} → ${B.name}` });
          blocks.push({
            kv: [
              ['Versione precedente', `${A.name} (${plural(A.numPages, 'pagina', 'pagine')})`],
              ['Versione nuova', `${B.name} (${plural(B.numPages, 'pagina', 'pagine')})`],
              [
                'Differenze',
                `${L.length}: ${cnt('mod')} modifiche, ${cnt('add')} aggiunte, ${cnt('del')} eliminazioni${cnt('visual') ? `, ${cnt('visual')} grafiche` : ''}`,
              ],
              ['Testo uguale', Math.round(r.similarity * 100) + '%'],
              [
                'Opzioni',
                [st.ignoreCase ? 'maiuscole ignorate' : '', st.ignorePunct ? 'punteggiatura ignorata' : ''].filter(Boolean).join(', ') || 'confronto esatto',
              ],
            ],
          });
          if (!L.length) blocks.push({ box: 'Nessuna differenza nel testo.', tone: 'ok' });
          if (nums.length) {
            blocks.push({
              box: `${plural(nums.length, 'differenza riguarda', 'differenze riguardano')} importi, date o numeri: controllale per prime.`,
              tone: 'warn',
            });
            blocks.push(
              { h2: 'Importi, date e numeri' },
              {
                table: {
                  head: ['Pag.', 'Prima', 'Ora'],
                  widths: [0.08, 0.46, 0.46],
                  rows: nums.map(c => [String(c.pageB), c.oldT || '—', c.newT || '—']),
                  marks: nums.map(c => c.type),
                },
              },
            );
          }
          if (L.length)
            blocks.push(
              { h2: 'Tutte le differenze' },
              {
                table: {
                  head: ['N.', 'Pag.', 'Tipo', 'Prima', 'Ora'],
                  widths: [0.06, 0.07, 0.13, 0.37, 0.37],
                  rows: L.map((c, i) => [
                    String(i + 1),
                    String(c.pageB),
                    typeLabel[c.type],
                    c.type === 'visual' ? '' : c.oldT || '—',
                    c.type === 'visual' ? 'immagini, firme, timbri o tabelle diversi' : c.newT || '—',
                  ]),
                  marks: L.map(c => (c.type === 'visual' ? 'mod' : c.type)),
                },
              },
            );
          L.forEach((c, i) =>
            xrows.push([
              P.length > 1 ? `${A.name} → ${B.name}` : null,
              i + 1,
              c.pageA,
              c.pageB,
              typeLabel[c.type],
              c.oldT,
              c.newT,
              c.ctx,
              c.numbers ? 'sì' : '',
            ]),
          );
        }
        const title = P.length === 1 ? `Confronto: ${docs[P[0][0]].name} → ${docs[P[0][1]].name}` : `Confronto di ${docs.length} versioni`;
        const sub = `Creato il ${new Date().toLocaleDateString('it-IT')} con file360`;
        const base = P.length === 1 ? `${docs[P[0][1]].base} - confronto` : 'Confronto versioni';
        if (st.out.pdf) outs.push({ name: base + '.pdf', bytes: await Report.pdf({ title, subtitle: sub, blocks, label: 'Confronto' }), info: 'Rapporto' });
        if (st.out.docx) outs.push({ name: base + '.docx', bytes: await Report.docx({ title, subtitle: sub, blocks }), type: Report.DOCX, info: 'Rapporto' });
        if (st.out.xlsx) {
          const H = v => ({ t: 's', v, bold: true, fill: '#17181C', color: '#FFFFFF' }),
            S = v => (v == null || v === '' ? null : { t: 's', v: String(v), wrap: String(v).length > 50 }),
            N = v => (v == null ? null : { t: 'n', v });
          const rowsX = [
            ['Confronto', 'N.', 'Pag. prima', 'Pag. ora', 'Tipo', 'Prima', 'Ora', 'Contesto', 'Numeri'].map(H),
            ...xrows.map(r => [S(r[0]), N(r[1]), N(r[2]), N(r[3]), S(r[4]), S(r[5]), S(r[6]), S(r[7]), S(r[8])]),
          ];
          outs.push({
            name: base + '.xlsx',
            bytes: await XlsxOut.build([{ name: 'Differenze', rows: rowsX, widths: [30, 6, 10, 9, 12, 50, 50, 40, 8], freeze: 1 }], { title, font: 'Calibri' }),
            type: XlsxOut.MIME,
            info: plural(xrows.length, 'riga', 'righe'),
          });
        }
        showResult(outs, { title: 'Confronto pronto', zipName: base + '.zip' });
      },
      { job: true },
    );
  }
}
