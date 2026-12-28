import { canvasToBytes, renderPageCanvas, toast } from '../avvio.js';
import { PDFDocument, pdfDocument, pdfjsLib, rgb } from '../librerie.js';
/* ---------- Modifica PDF: le pagine aggiunte in fondo per il testo che scorre (come in Word) ----------
   Quando l'ultima pagina è piena se ne aggiunge una uguale, con la stessa intestazione e lo stesso piè di pagina dell'ultima
   pagina del documento; «Pagina 3 di 3» diventa «Pagina 4 di 4» e nelle altre pagine «di 3» diventa «di 4». Se il testo torna
   su e una pagina aggiunta resta vuota, sparisce (e i numeri tornano com'erano). Le copie e i numeri cambiati portano
   `numera` (il testo di partenza, la pagina e il totale di allora) e non scorrono mai col testo. */

export function modificaPagine(md) {
  const F = () => md.flusso;
  // pagine del documento di partenza (quelle aggiunte sono in fondo)
  const originali = () => md.N - (md.aggiunte || 0);
  // una pagina aggiunta senza testo scritto: solo le copie dell'intestazione e del piè di pagina
  const vuota = pi => (md.items[pi] || []).every(x => x.numera || (x.type === 'text' && !x.srcs?.length && !md.textOf(x.runs).trim()));

  // il documento riletto dopo aver aggiunto o tolto pagine in fondo (le modifiche restano, le pagine prima non cambiano)
  async function rileggi(lib) {
    const bytes = await lib.save(),
      pdfjs = await pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    return { bytes, pdfjs };
  }
  function usa({ bytes, pdfjs }, nostro) {
    const vecchio = nostro ? md.doc.pdfjs : null;
    md.doc = { ...md.doc, bytes, pdfjs, numPages: pdfjs.numPages, size: bytes.length };
    md.srcLibP = md.usageP = null;
    md.viewer.cambia(md.doc);
    if (vecchio) setTimeout(() => vecchio.destroy?.(), 3000);
  }

  /* una pagina bianca in fondo, grande come l'ultima, con l'intestazione e il piè di pagina dell'ultima pagina del documento
     (`copie` false: le rimette chi richiama un passo vecchio, con i suoi elementi) */
  async function paginaNuova(p, copie = true) {
    try {
      const lib = await PDFDocument.load(md.doc.bytes, { ignoreEncryption: true }),
        ultima = lib.getPage(lib.getPageCount() - 1),
        { width, height } = ultima.getSize();
      const nuova = lib.addPage([width, height]);
      nuova.setRotation(ultima.getRotation());
      await arreda(lib, nuova);
      const letto = await rileggi(lib),
        nostro = !!md.aggiunte;
      md.items.push([]);
      md.N = md.items.length;
      md.aggiunte = (md.aggiunte || 0) + 1;
      usa(letto, nostro);
      if (copie) await copiaTesta(md.N - 1);
      return p + 1 < md.items.length;
    } catch (e) {
      console.warn('pagina nuova', e);
      return false;
    }
  }

  /* quello che non è testo: le immagini dell'intestazione e del piè di pagina dell'ultima pagina del documento (loghi, timbri),
     o in una scansione la sua carta. Fanno parte della pagina (non si spostano né si cancellano), come nel PDF */
  async function arreda(lib, nuova) {
    const src = originali() - 1;
    if (src < 0) return;
    try {
      const orig = lib.getPage(src),
        mb = orig.getMediaBox();
      // (stesse coordinate della pagina d'origine: quello che si copia cade al suo posto)
      nuova.setMediaBox(mb.x, mb.y, mb.width, mb.height);
      if (md.pageData.get(src)?.scan) await carta(lib, nuova, src);
      else await immagini(lib, nuova, orig, src);
    } catch (e) {
      console.warn('immagini della pagina nuova', e);
    }
  }
  // dove sono le immagini di una pagina (in punti, dall'alto) e la sua vista
  async function riquadri(pi) {
    const page = await md.doc.pdfjs.getPage(pi + 1),
      vp = page.getViewport({ scale: 1 }),
      ops = await page.getOperatorList(),
      O = pdfjsLib.OPS,
      mul = pdfjsLib.Util.transform,
      stack = [],
      out = [];
    let m = vp.transform;
    ops.fnArray.forEach((fn, i) => {
      const a = ops.argsArray[i];
      if (fn === O.save) stack.push(m);
      else if (fn === O.restore || fn === O.paintFormXObjectEnd) m = stack.pop() || m;
      else if (fn === O.transform) m = mul(m, a);
      else if (fn === O.paintFormXObjectBegin) {
        stack.push(m);
        if (a?.[0]) m = mul(m, a[0]);
      } else if (fn === O.paintImageXObject || fn === O.paintJpegXObject || fn === O.paintInlineImageXObject || fn === O.paintImageMaskXObject) {
        const [x0, y0, x1, y1] = pdfjsLib.Util.getAxialAlignedBoundingBox([0, 0, 1, 1], m);
        if (x1 - x0 > 2 && y1 - y0 > 2) out.push({ x0, y0, x1, y1 });
      }
    });
    return { vp, out };
  }
  // le immagini in alto o in basso, che si ripetono uguali nella pagina prima (se c'è) e non stanno sotto il testo
  async function immagini(lib, nuova, orig, src) {
    const { vp, out } = await riquadri(src);
    if (!out.length) return;
    const prima = src > 0 ? (await riquadri(src - 1)).out : null,
      H = vp.height,
      vicino = (a, b) => Math.abs(a.x0 - b.x0) + Math.abs(a.y0 - b.y0) + Math.abs(a.x1 - b.x1) + Math.abs(a.y1 - b.y1) < 4,
      testi = (md.pageData.get(src)?.blocks || []).map(b => b.box).filter(Boolean),
      sotto = a => testi.some(t => Math.min(a.x1, t.x + t.w) - Math.max(a.x0, t.x) > 1 && Math.min(a.y1, t.y + t.h) - Math.max(a.y0, t.y) > 1);
    for (const a of out) {
      if (!(a.y1 <= H * 0.22 || a.y0 >= H * 0.82) || (prima && !prima.some(b => vicino(a, b))) || sotto(a)) continue;
      const [l, b] = vp.convertToPdfPoint(a.x0, a.y1),
        [r, t] = vp.convertToPdfPoint(a.x1, a.y0),
        box = { left: Math.min(l, r), bottom: Math.min(b, t), right: Math.max(l, r), top: Math.max(b, t) },
        e = await lib.embedPage(orig, box);
      nuova.drawPage(e, { x: box.left, y: box.bottom, width: box.right - box.left, height: box.top - box.bottom });
    }
  }
  /* la carta di una scansione: la striscia più alta senza inchiostro dell'ultima pagina (con la sua grana e le ombre dei
     bordi), ripetuta dall'alto in basso; se non c'è, il suo colore */
  async function carta(lib, nuova, src) {
    const { canvas: c } = await renderPageCanvas(md.doc.pdfjs, src + 1, 72),
      W = c.width,
      H = c.height,
      d = c.getContext('2d').getImageData(0, 0, W, H).data,
      hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) hist[(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0]++;
    let bg = 255;
    for (let v = 0, acc = 0; v < 256; v++)
      if ((acc += hist[v]) >= W * H * 0.5) {
        bg = v;
        break;
      }
    const soglia = bg - 55;
    let run = 0,
      meglio = [0, 0];
    for (let y = 0; y < H; y++) {
      let n = 0;
      for (let x = 0, i = y * W * 4; x < W; x++, i += 4) if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < soglia) n++;
      run = n <= W * 0.002 ? run + 1 : 0;
      if (run > meglio[1]) meglio = [y - run + 1, run];
    }
    const { width: PW, height: PH, x: X, y: Y } = nuova.getMediaBox();
    // (pagina ruotata: la striscia andrebbe girata; basta il colore)
    if (meglio[1] < 10 || nuova.getRotation().angle % 360) {
      const k = bg / 255;
      return nuova.drawRectangle({ x: X, y: Y, width: PW, height: PH, color: rgb(k, k, k) });
    }
    const h0 = Math.min(meglio[1], 120),
      s = document.createElement('canvas');
    s.width = W;
    s.height = h0;
    s.getContext('2d').drawImage(c, 0, meglio[0], W, h0, 0, 0, W, h0);
    const img = await lib.embedJpg(await canvasToBytes(s, 'image/jpeg', 0.85)),
      hh = (h0 / H) * PH;
    for (let y = Y + PH; y > Y; y -= hh) nuova.drawImage(img, { x: X, y: y - hh, width: PW, height: hh });
  }

  // l'intestazione e il piè di pagina (il testo che si ripete) dell'ultima pagina del documento, copiati nella pagina q
  async function copiaTesta(q) {
    const src = originali() - 1;
    if (src < 0) return;
    await md.ensurePage(src).catch(() => null);
    if (src > 0) await md.ensurePage(src - 1).catch(() => null);
    const pd = md.pageData.get(src),
      rip = F().ripetuti(src);
    if (!pd || !rip.size) return;
    for (const b of pd.blocks) {
      if (!rip.has(b.key) || !b.runs?.length) continue;
      const c = copia(src, b);
      if (!c) continue;
      c.runs = numeri(c.numera, q, md.N);
      md.relayout(c);
      md.items[q].push(c);
    }
  }
  function copia(src, b) {
    const gia = md.items[src].find(i => i.blockKey === b.key && i.type === 'text'),
      x = gia || md.convertBlock(src, b.key);
    if (!x) return null;
    const c = JSON.parse(JSON.stringify(x));
    // (convertito solo per copiarlo: nella sua pagina resta il blocco del PDF)
    if (!gia) md.items[src] = md.items[src].filter(i => i !== x && i.coverOf !== x.id);
    const id = md.nid();
    for (const k of ['blockKey', 'orig', 'o', 'yDoc', 'flusso', 'nato', 'segue', 'spazio']) delete c[k];
    Object.assign(c, { id, kind: 'box', srcs: [], numera: { runs0: x.numera?.runs0 || c.runs, n0: x.numera?.n0 || src + 1, m0: x.numera?.m0 || originali() } });
    // una scansione: scritta con le lettere vere della pagina d'origine
    if (c.scan) c.scan = { ...c.scan, bk: 'copia-' + id, pi0: c.scan.pi0 ?? src };
    return c;
  }

  // «Pagina 2 di 5», «2 / 5», «Page 2 of 5»: dove sono il numero della pagina e il totale nel testo
  const DI = /(\d+)(\s*(?:di|of|su|de|von|sur|\/)\s*)(\d+)/gi;
  function doveNumeri(T, n, m) {
    for (const x of T.matchAll(DI))
      if (+x[1] === n && +x[3] === m) return { pag: [x.index, x[1].length], tot: [x.index + x[1].length + x[2].length, x[3].length] };
    const soli = [...T.matchAll(/\d+/g)].filter(x => +x[0] === n);
    return soli.length === 1 ? { pag: [soli[0].index, soli[0][0].length] } : null;
  }
  // il testo di partenza con i numeri della pagina q (da 0) e del totale M
  function numeri({ runs0, n0, m0 }, q, M) {
    const d = doveNumeri(md.textOf(runs0), n0, m0);
    let runs = runs0.map(r => ({ ...r }));
    if (!d) return runs;
    const cambi = [[...d.pag, String(q + 1)], ...(d.tot ? [[...d.tot, String(M)]] : [])].sort((a, b) => b[0] - a[0]);
    for (const [s, n, t] of cambi) runs = sostituisci(runs, s, s + n, t);
    return runs;
  }
  function sostituisci(runs, s, e, t) {
    let o = 0;
    const out = [];
    for (const r of runs) {
      const a = o,
        b = o + r.t.length;
      o = b;
      if (b <= s || a >= e) out.push(r);
      else out.push({ ...r, t: r.t.slice(0, Math.max(0, s - a)) + (a <= s ? t : '') + r.t.slice(Math.max(0, e - a)) });
    }
    return out.filter(r => r.t.length);
  }

  /* il totale delle pagine nell'intestazione o nel piè di pagina di ogni pagina («di 3» → «di 4»), e i numeri delle copie
     nelle pagine aggiunte. Quelli cambiati a mano restano come sono; tornando al totale di partenza il blocco torna quello
     del PDF. Una scansione si aggiorna solo nelle pagine già lette (leggerle tutte vorrebbe dire riconoscerle tutte) */
  async function numeraPagine() {
    const M = md.N,
      n0 = originali();
    for (let q = n0; q < M; q++)
      for (const c of md.items[q] || [])
        if (c.numera && !c.blockKey) {
          c.runs = numeri(c.numera, q, M);
          md.relayout(c);
        }
    const src = n0 - 1;
    await md.ensurePage(src).catch(() => null);
    if (src > 0) await md.ensurePage(src - 1).catch(() => null);
    const pd = md.pageData.get(src);
    if (!pd) return;
    const rip = F().ripetuti(src),
      modelli = pd.blocks.filter(b => rip.has(b.key) && b.runs?.length && doveNumeri(md.textOf(b.runs), src + 1, n0)?.tot);
    if (!modelli.length || n0 > 400) return;
    const norma = F().norma;
    for (let pi = 0; pi < n0; pi++) {
      if (!pd.scan) await md.ensurePage(pi).catch(() => null);
      const p = md.pageData.get(pi);
      if (!p) continue;
      for (const mb of modelli) {
        const t0 = norma(md.textOf(mb.runs)),
          b = p.blocks.find(b => Math.abs(b.y - mb.y) < 4 && b.runs?.length && norma(md.textOf(b.runs)) === t0);
        if (!b || !doveNumeri(md.textOf(b.runs), pi + 1, n0)?.tot) continue;
        let x = md.items[pi].find(i => i.blockKey === b.key && i.type === 'text');
        if (x && !x.numera) continue;
        if (M === n0) {
          if (x) md.items[pi] = md.items[pi].filter(i => i !== x && i.coverOf !== x.id);
          continue;
        }
        if (!x) {
          x = md.convertBlock(pi, b.key);
          if (!x) continue;
          x.numera = { runs0: x.runs.map(r => ({ ...r })), n0: pi + 1, m0: n0 };
        }
        x.runs = numeri(x.numera, pi, M);
        md.relayout(x);
      }
    }
  }

  /* le pagine aggiunte in fondo rimaste vuote (il testo è tornato su, Annulla, Ctrl+Z) si tolgono, come in Word */
  let pulendo = null;
  function pagineVuote() {
    if (pulendo) return pulendo;
    pulendo = (async () => {
      while (md.flussoInCorso) await md.flussoInCorso.catch(() => null);
      let n = 0;
      const scrivendoQui = pi => md.editing && md.find(md.editing.it.id)?.pi === pi;
      while (n < (md.aggiunte || 0) && vuota(md.N - 1 - n) && !scrivendoQui(md.N - 1 - n)) n++;
      if (!n) return 0;
      const lib = await PDFDocument.load(md.doc.bytes, { ignoreEncryption: true });
      for (let k = 0; k < n; k++) lib.removePage(lib.getPageCount() - 1);
      const letto = await rileggi(lib);
      // (nel frattempo si è scritto in una di quelle pagine: restano)
      if (md.items.slice(md.N - n).some((L, k) => !vuota(md.N - n + k))) return 0;
      for (let k = md.N - n; k < md.N; k++) md.pageData.delete(k);
      md.items.length = md.N - n;
      md.N = md.items.length;
      md.aggiunte -= n;
      usa(letto, true);
      if (md.viewer.page > md.N) md.viewer.go(md.N);
      await numeraPagine();
      md.render();
      md.drawProps?.();
      toast(n > 1 ? `Tolte le ${n} pagine aggiunte in fondo: erano rimaste vuote.` : 'Tolta la pagina aggiunta in fondo: era rimasta vuota.');
      return n;
    })()
      .catch(e => (console.warn('pagine vuote', e), 0))
      .finally(() => (pulendo = null));
    return pulendo;
  }

  /* un passo richiamato (Ripeti) ha testo in pagine aggiunte che ora non ci sono più: si rimettono, poi il passo si riapplica */
  async function pagineMancanti(arr, riapplica) {
    const serve = arr.findLastIndex(L => L?.some(x => !x.numera)) + 1;
    if (serve <= md.items.length) return;
    while (md.items.length < serve) if (!(await paginaNuova(md.items.length - 1, false))) return;
    riapplica(arr);
  }

  // le pagine aggiunte in fondo rimaste vuote (non si salvano)
  const pagineSenzaTesto = () => {
    let n = 0;
    while (n < (md.aggiunte || 0) && vuota(md.N - 1 - n)) n++;
    return n;
  };
  Object.assign(md, { paginaNuova, numeraPagine, pagineVuote, pagineMancanti, paginaVuota: vuota, pagineSenzaTesto });
}
