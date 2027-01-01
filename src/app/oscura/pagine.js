import { inParallel, parallelSlots, toHex } from '../attrezzi-pdf.js';
import { carica, clamp, plural, toast } from '../avvio.js';
import { IS_TOUCH, h, ic } from '../fondamenta.js';
import { Busy } from '../lavori.js';
import { librerie, pronte } from '../librerie.js';
import { OCR_STATUS, TESS_OUT, canvasToTess, makeOcrWorker, pageHasImage } from '../ocr-motore.js';
import { pageMixed } from '../ocr-revisione.js';
import { inParagrafi, ordineDiLettura, paragrafiConTasti } from '../paragrafi.js';
import { PiiKit } from '../pii.js';
/* Oscura: modelli, pagine-immagine, riquadri sulle scansioni, vista, lettura delle pagine, annulla */
export function oscuraPagine(os) {
  const pickOn = cat => {
    if (os.soloCat) return os.soloCat.includes(cat); // «oscura codici fiscali» da Ctrl+K
    if (os.auto?.simili) {
      // su un altro file: i tipi scelti e lasciati la prima volta; per quelli che là non c'erano decide il modello
      const { si, no, solo } = os.st.trovati;
      if (solo || si.includes(cat) || no.includes(cat)) return si.includes(cat);
    }
    const m = os.MODELS[os.st.model]?.cats;
    return m ? m.includes(cat) : !PiiKit.SOFT.has(cat);
  };

  const save = () => os.storia.prima();

  const getWorker = k => {
    if (!os.workers[k]) {
      Busy.set(null, 'Pagina scansionata: avvio del riconoscimento del testo…');
      os.workers[k] = makeOcrWorker(new Set(['ita']), 300).then(w => {
        w._box.log = m => {
          if (OCR_STATUS[m.status]) Busy.set(null, OCR_STATUS[m.status]);
        };
        return w;
      });
      os.workers[k].catch(() => {
        os.workers[k] = null;
      });
    }
    return os.workers[k];
  };

  /* —— testo delle pagine (OCR per le scansioni) —— */
  function indexOf(p, label, slot = 0) {
    if (!os.idxCache.has(p)) {
      const job = (async () => {
        let idx = await os.RK.nativeIndex(os.doc.pdfjs, p);
        // si legge l'immagine anche quando c'è già del testo: pagina mista (scansione + testo scritto dopo) o
        // strato invisibile di un altro OCR (le sue posizioni sono approssimate: si rilegge per coprire le lettere vere)
        if (await pageHasImage(os.doc.pdfjs, p)) {
          const few = idx.text.replace(/\s/g, '').length < 20,
            inv = !few && (await os.RK.invisibleText(os.doc.pdfjs, p));
          const mixed = !few && !inv && (await pageMixed(os.doc, p).catch(() => false));
          if (few || inv || mixed) await librerie('tesseract').catch(() => {});
          // foto (non un foglio): una lettura rapida a 108 dpi dice se c'è testo in quantità; in ogni caso si cercano le scritte
          // piccole (targhe, cartelli, didascalie) e si leggono solo quelle, ad alta risoluzione
          const look = few && !inv && !mixed && pronte('tesseract') ? await photoCheck(p, slot).catch(() => null) : null;
          if (look && look.photo) {
            const w = await getWorker(slot);
            if (!look.words) {
              const z = os.RK.textZones(await pageImg(p));
              if (z.length) idx = os.RK.mergeIdx(idx, await os.RK.ocrZones(w, os.doc.pdfjs, p, z));
              idx.scan = true;
              idx.photo = true;
              return idx;
            }
            idx = await os.RK.ocrIndex(w, os.doc.pdfjs, p);
            const z = os.RK.textZones(await pageImg(p));
            if (z.length) idx = os.RK.mergeIdx(idx, await os.RK.ocrZones(w, os.doc.pdfjs, p, z, { skip: os.RK.boxesOfIdx(idx) }));
            idx.scan = true;
            return idx;
          }
          if ((few || inv || mixed) && pronte('tesseract')) {
            const w = { then: (res, rej) => getWorker(slot).then(res, rej) }; // avviato solo se la pagina non è già stata letta
            Busy.set(null, `${label || 'Pagina'} ${p} di ${os.N}: lettura della scansione (OCR)…`);
            if (mixed) {
              const { PageText } = await carica('PageText'),
                pg = await os.doc.pdfjs.getPage(p),
                had = PageText.boxes(await pg.getTextContent(), pg.getViewport({ scale: 1 }));
              idx = os.RK.mergeIdx(idx, await os.RK.ocrIndex(w, os.doc.pdfjs, p, { skip: had }));
            } else idx = await os.RK.ocrIndex(w, os.doc.pdfjs, p);
          }
        }
        idx.scan = await pageHasImage(os.doc.pdfjs, p).catch(() => false);
        return idx;
      })();
      os.idxCache.set(p, job);
      job.catch(() => os.idxCache.delete(p));
    }
    return os.idxCache.get(p);
  }
  /* pagina-immagine che non ha l'aspetto di un foglio (poca carta chiara): se a 108 dpi non si legge nemmeno una parola
     (tre lettere o cifre, sicurezza almeno 50) non c'è testo da cercare. Sulle scansioni di documenti, anche sbiadite o
     con il fondino, a 108 dpi si leggono decine di parole sicure: quelle si leggono sempre per intero. */
  async function photoCheck(p, slot) {
    const im = await pageImg(p),
      a = im.a;
    let bright = 0,
      n = 0;
    for (let i = 0; i < a.length; i += 28) {
      n++;
      if ((a[i] * 77 + a[i + 1] * 150 + a[i + 2] * 29) >> 8 > 170) bright++;
    }
    if (bright / n > 0.5) return { photo: false };
    const w = await getWorker(slot),
      c = h('canvas', { width: im.w, height: im.h });
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(a), im.w, im.h), 0, 0);
    try {
      const { data } = await Busy.until(w.recognize(canvasToTess(c), {}, TESS_OUT));
      return { photo: true, words: (data.words || []).filter(x => /[\p{L}\p{N}]{3,}/u.test(x.text || '') && (x.confidence ?? 0) >= 50).length >= 3 };
    } finally {
      c.width = c.height = 0;
    }
  }
  // tutte le pagine, più d'una alla volta (le scansioni si leggono in parallelo)
  async function indexAll(label = 'Pagina') {
    let done = 0;
    return inParallel(
      Array.from({ length: os.N }, (_, i) => i + 1),
      parallelSlots(os.N),
      async (p, i, slot) => {
        const idx = await indexOf(p, label, slot);
        done++;
        Busy.set(done / os.N, `${done} di ${plural(os.N, 'pagina', 'pagine')} lette`);
        return idx;
      },
    );
  }

  async function pageImg(p) {
    if (os.imgCache.has(p)) return os.imgCache.get(p);
    const s = 1.5,
      page = await os.doc.pdfjs.getPage(p),
      v = page.getViewport({ scale: s });
    const c = h('canvas', { width: Math.ceil(v.width), height: Math.ceil(v.height) });
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: v }).promise;
    const img = { s, w: c.width, h: c.height, a: ctx.getImageData(0, 0, c.width, c.height).data };
    c.width = c.height = 0;
    if (os.imgCache.size >= Math.max(5, parallelSlots() * 2)) os.imgCache.delete(os.imgCache.keys().next().value);
    os.imgCache.set(p, img);
    return img;
  }
  async function sampleBg(p, b) {
    try {
      const img = await pageImg(p),
        { s, w: W, h: H, a } = img;
      const X0 = clamp(Math.floor(b.x * s), 0, W - 1),
        Y0 = clamp(Math.floor(b.y * s), 0, H - 1),
        X1 = clamp(Math.ceil((b.x + b.w) * s), X0 + 1, W),
        Y1 = clamp(Math.ceil((b.y + b.h) * s), Y0 + 1, H);
      // il colore più frequente dell'area (lo sfondo: il testo occupa meno spazio), a gruppi di tinte simili
      const hist = new Map();
      const step = Math.max(1, Math.floor(Math.sqrt(((X1 - X0) * (Y1 - Y0)) / 1500)));
      for (let y = Y0; y < Y1; y += step)
        for (let x = X0; x < X1; x += step) {
          const i = (y * W + x) * 4;
          const k = ((a[i] >> 4) << 8) | ((a[i + 1] >> 4) << 4) | (a[i + 2] >> 4);
          const e = hist.get(k) || [0, 0, 0, 0];
          e[0]++;
          e[1] += a[i];
          e[2] += a[i + 1];
          e[3] += a[i + 2];
          hist.set(k, e);
        }
      let best = null;
      for (const e of hist.values()) if (!best || e[0] > best[0]) best = e;
      return toHex(best[1] / best[0], best[2] / best[0], best[3] / best[0]);
    } catch (e) {
      console.warn(e);
      return '#FFFFFF';
    }
  }
  // nelle scansioni il riquadro si allarga fino a coprire per intero le lettere che tocca (nessun pezzo di lettera
  // resta fuori: l'OCR dà riquadri approssimati); le righe lunghe (sottolineature, tabelle) non lo trascinano
  async function snapInk(p, b) {
    try {
      const { s, w: W, h: H, a } = await pageImg(p),
        bgv = (() => {
          const c = parseInt((b.bg || '#ffffff').slice(1), 16);
          return 0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
        })();
      const dark = (x, y) => {
        const i = (y * W + x) * 4;
        return 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2] < bgv - 70;
      };
      let X0 = Math.max(0, Math.floor(b.x * s)),
        Y0 = Math.max(0, Math.floor(b.y * s)),
        X1 = Math.min(W - 1, Math.ceil((b.x + b.w) * s)),
        Y1 = Math.min(H - 1, Math.ceil((b.y + b.h) * s));
      const hh = Y1 - Y0,
        mx = Math.round(hh * 0.6),
        my = Math.round(hh * 0.45);
      const col = x => {
          let n = 0;
          for (let y = Y0; y <= Y1; y++) if (dark(x, y)) n++;
          return n;
        },
        row = y => {
          let n = 0;
          for (let x = X0; x <= X1; x++) if (dark(x, y)) n++;
          return n;
        };
      const line = (n, len) => n > len * 0.6; // riga o colonna quasi tutta piena: una linea, non una lettera
      for (let k = 0; k < mx && X0 > 0; k++) {
        const n = col(X0);
        if (!n || line(n, Y1 - Y0 + 1)) break;
        X0--;
      }
      for (let k = 0; k < mx && X1 < W - 1; k++) {
        const n = col(X1);
        if (!n || line(n, Y1 - Y0 + 1)) break;
        X1++;
      }
      for (let k = 0; k < my && Y0 > 0; k++) {
        const n = row(Y0);
        if (!n || line(n, X1 - X0 + 1)) break;
        Y0--;
      }
      for (let k = 0; k < my && Y1 < H - 1; k++) {
        const n = row(Y1);
        if (!n || line(n, X1 - X0 + 1)) break;
        Y1++;
      }
      const pad = 1.2 / s;
      return { ...b, x: X0 / s - pad, y: Y0 / s - pad, w: (X1 - X0) / s + 2 * pad, h: (Y1 - Y0) / s + 2 * pad };
    } catch (e) {
      console.warn('bordi delle lettere', e);
      return b;
    }
  }
  async function addBoxes(p, list) {
    // list: [{x,y,w,h,cat?,t?}]
    const arr = os.boxes[p - 1];
    let n = 0;
    const scan = await pageHasImage(os.doc.pdfjs, p).catch(() => false);
    for (let b of list) {
      if (scan && !b.manual) b = await snapInk(p, { ...b, bg: await sampleBg(p, b) });
      if (arr.some(x => Math.abs(x.x - b.x) < 0.5 && Math.abs(x.y - b.y) < 0.5 && Math.abs(x.w - b.w) < 0.5)) continue;
      arr.push({ id: ++os.bid, color: 'auto', ...b, bg: b.bg || (await sampleBg(p, b)) });
      n++;
    }
    return n;
  }

  function wordsFor(p) {
    if (os.wordsBy.has(p)) return os.wordsBy.get(p);
    os.wordsBy.set(p, null);
    indexOf(p)
      .then(idx => {
        os.wordsBy.set(p, { idx, words: os.RK.wordsOf(idx) });
        if (os.viewer.page === p) os.viewer.refresh();
      })
      .catch(e => {
        os.wordsBy.delete(p);
        console.warn('parole', e);
      });
    return null;
  }
  function draw(pi, ov, z) {
    // anteprima dei risultati da confermare (tratteggiati)
    const cand = [...(os.pii ? os.pii.items : []), ...os.results].filter(r => r.on && r.page === pi + 1).flatMap(r => r.boxes);
    const W = os.st.pick === 'words' && !os.st.pan && !os.st.preview ? wordsFor(pi + 1) : null;
    // al tocco si disegna con «Area libera» o dove non ci sono parole; sennò il dito in verticale scorre (a pagina ingrandita
    // in ogni direzione) e di lato sceglie più parole
    const parole = IS_TOUCH && !os.st.pan && (os.st.preview || (os.st.pick === 'words' && (!W || !!W.words.length)));
    ov.dataset.tool = parole ? 'words' : 'draw';
    ov.style.touchAction = parole && os.viewer.vw * z <= os.viewer.scroll.clientWidth ? 'pan-y' : '';
    os.panBtn.hidden = parole;
    ov.classList.toggle('rwords', !!W);
    ov.replaceChildren(
      ...(W
        ? W.words.flatMap((w, wi) =>
            w.boxes.map(b =>
              h('div', {
                class: 'rword',
                dataset: { w: wi },
                style: { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px' },
              }),
            ),
          )
        : []),
      ...cand.map(b => h('div', { class: 'rcand', style: { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px' } })),
      ...os.boxes[pi].map(b => {
        const fill = os.RK.fillOf(b, os.st.color);
        return h(
          'div',
          {
            class: 'rbox' + (os.st.preview ? ' final' : '') + (fill === '#FFFFFF' ? ' light' : ''),
            dataset: { id: b.id },
            style: { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px', '--rc': fill },
          },
          h('button', { class: 'rx', title: 'Rimuovi', 'data-rm': b.id }, ic('x', 12, 3)),
          h('button', {
            class: 'rcol',
            title: `Colore: ${os.COLOR_LBL[b.color] || 'automatico'} (tocca per cambiare)`,
            'aria-label': 'Cambia il colore di quest’area',
            'data-col': b.id,
            style: { '--rc': fill },
          }),
        );
      }),
    );
    os.tasti?.disegna();
  }

  /* —— la pagina senza mouse: le frecce scelgono il paragrafo, Invio lo oscura (o toglie le aree che lo coprono) —— */
  const paragrafiDi = new WeakMap(); // parole della pagina → i suoi paragrafi
  const copre = (r, w) =>
    w.boxes.some(q => {
      const ix = Math.min(q.x + q.w, r.x + r.w) - Math.max(q.x, r.x),
        iy = Math.min(q.y + q.h, r.y + r.h) - Math.max(q.y, r.y);
      return ix > 0 && iy > 0 && ix * iy > q.w * q.h * 0.6;
    });
  function leggiParagrafi() {
    const W = os.st.preview ? null : os.wordsBy.get(os.viewer.page);
    if (!W) return null;
    if (!paragrafiDi.has(W)) {
      const righe = new Map();
      for (const w of W.words) righe.has(w.line) ? righe.get(w.line).push(w) : righe.set(w.line, [w]);
      const unione = (ws, k, d) => Math[k](...ws.flatMap(w => w.boxes.map(d)));
      paragrafiDi.set(
        W,
        ordineDiLettura(
          inParagrafi(
            [...righe.values()].map(ws => ({
              q: [unione(ws, 'min', b => b.x), unione(ws, 'min', b => b.y), unione(ws, 'max', b => b.x + b.w), unione(ws, 'max', b => b.y + b.h)],
              t: ws.map(w => w.t).join(' '),
              celle: ws.some((w, i) => i && w.boxes[0].x - ws[i - 1].boxes.at(-1).x - ws[i - 1].boxes.at(-1).w > w.boxes[0].h * 1.5),
              ws,
            })),
          ),
          os.viewer.vw,
        ).map((p, i) => ({ id: os.viewer.page + '.' + i, q: p.q, t: p.t, ws: p.righe.flatMap(r => r.ws) })),
      );
    }
    const aree = os.boxes[os.viewer.page - 1];
    return paragrafiDi.get(W).map(p => ({ ...p, scelto: aree.length > 0 && p.ws.every(w => aree.some(r => copre(r, w))) }));
  }
  async function oscuraParagrafo(p) {
    const pi = os.viewer.page - 1;
    os.save();
    os.boxes[pi] = os.boxes[pi].filter(r => !p.ws.some(w => copre(r, w)));
    if (!p.scelto) await addBoxes(pi + 1, os.joinBoxes(p.ws.flatMap(w => w.boxes.map((q, j) => ({ ...q, t: j ? '' : w.t })))));
    changed();
  }
  const creaTasti = () =>
    (os.tasti = paragrafiConTasti(os.viewer, {
      leggi: leggiParagrafi,
      fa: 'oscura, o togli l’area',
      invio: oscuraParagrafo,
      canc: p => p.scelto && oscuraParagrafo(p),
    }));

  // il pulsante principale vale anche per i dati trovati e non ancora aggiunti: li oscura e salva in un passo
  const pendingN = () => (os.pii ? os.pii.items.filter(i => i.on).length : 0) + os.results.filter(r => r.on).length;
  function updRun(tot = os.boxes.reduce((s, b) => s + b.length, 0)) {
    const pend = pendingN();
    os.runBtn.disabled = false;
    // finché non c'è nulla da oscurare, il pulsante principale cerca i dati sensibili (sul telefono il pannello è sotto)
    const cleanOnly = !tot && !pend && os.pii && os.st.clean && os.outside.hits.length;
    os.runBtn.replaceChildren(
      ic(tot || pend || cleanOnly ? 'redact' : 'search', 18),
      pend
        ? `Oscura ${plural(pend, 'dato selezionato', 'dati selezionati')}${tot ? ' e le aree' : ''}`
        : tot
          ? 'Applica l’oscuramento'
          : cleanOnly
            ? 'Togli i dati da commenti e collegamenti'
            : 'Trova i dati sensibili',
    );
    // la stessa azione non compare due volte: finché il pulsante principale cerca, quello del pannello resta nascosto
    const fb = os.runBtn.closest('.ws')?.querySelector('.find-pii');
    if (fb) {
      fb.hidden = !(tot || pend) && !os.pii;
      fb.replaceChildren(ic('search', 16), os.pii ? 'Cerca di nuovo i dati sensibili' : 'Trova i dati sensibili');
    }
  }
  function changed() {
    os.viewer.refresh();
    const all = os.boxes.flat(),
      tot = all.length,
      pg = os.boxes.filter(b => b.length).length;
    const light = all.filter(b => os.RK.fillOf(b, os.st.color) !== '#000000').length;
    os.countEl.textContent = tot
      ? `${plural(tot, 'area da oscurare', 'aree da oscurare')} su ${plural(pg, 'pagina', 'pagine')}${light && light < tot ? ` (${light} in chiaro su fondo scuro)` : ''}.`
      : 'Nessuna area ancora: trova i dati sensibili, ' +
        (IS_TOUCH
          ? 'tocca le parole sulla pagina o, con «Area libera», disegna un’area.'
          : 'clicca le parole sulla pagina (trascina per sceglierne di più, doppio clic per la riga) o disegna un’area.');
    updRun(tot);
    os.storia.agg();
    os.viewer.thumbBtns.forEach((b, i) => (b.style.boxShadow = os.boxes[i].length ? 'inset 0 -3px 0 var(--accent)' : ''));
  }

  async function findPii() {
    const per = [];
    const ok = await os.busy('Ricerca dei dati sensibili…', async () => {
      await os.fuori;
      const idxs = await indexAll();
      Busy.set(1, 'Riconoscimento dei dati…');
      const all = idxs.map(i => i.text).join('\n');
      const cfs = PiiKit.cfsOf(all);
      // primo giro: i nomi certi; secondo giro: gli stessi cognomi in tutto il documento
      const first = idxs.flatMap(i => PiiKit.detect(i.text, { cfs }));
      const names = PiiKit.surnamesOf(first);
      idxs.forEach((idx, k) => {
        for (const f of PiiKit.detect(idx.text, { cfs, names })) {
          const bx = os.RK.boxesOf(idx, f.start, f.end);
          if (bx.length)
            per.push({ page: k + 1, cat: f.cat, text: f.text.replace(/\s+/g, ' ').trim(), sure: f.sure, boxes: bx, on: pickOn(f.cat), at: [f.start, f.end] });
        }
      });
      // ogni dato trovato si cerca anche altrove nel documento: un'altra copia dello stesso dato, dove il contesto non c'era
      // (l'IBAN senza la parola «IBAN», il comune senza «in», il nome senza «Sig.»), si copre lo stesso
      {
        const seen = new Map();
        for (const it of per) {
          const v = it.text;
          if (v.replace(/[^\p{L}\p{N}]/gu, '').length >= 5 && !['importo', 'data', 'segno'].includes(it.cat) && !seen.has(v.toLowerCase()))
            seen.set(v.toLowerCase(), it);
        }
        const esc = v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
        for (const [, it] of seen) {
          const re = new RegExp('(?<![\\p{L}\\p{N}])' + esc(it.text) + '(?![\\p{L}\\p{N}])', 'giu');
          idxs.forEach((idx, k) => {
            let m;
            re.lastIndex = 0;
            while ((m = re.exec(idx.text))) {
              const s0 = m.index,
                e0 = s0 + m[0].length;
              if (per.some(q => q.page === k + 1 && q.at && q.at[0] < e0 && s0 < q.at[1])) continue;
              const bx = os.RK.boxesOf(idx, s0, e0);
              if (bx.length) per.push({ page: k + 1, cat: it.cat, text: it.text, sure: it.sure, boxes: bx, on: pickOn(it.cat), at: [s0, e0] });
            }
          });
        }
      }
      // firme e timbri (nelle scansioni) e codici QR o a barre (ovunque): si vedono, non sono testo
      Busy.set(1, 'Firme, timbri e codici…');
      const bd =
        typeof BarcodeDetector !== 'undefined'
          ? await BarcodeDetector.getSupportedFormats()
              .then(f => (f.length ? new BarcodeDetector({ formats: f.filter(x => /qr|data_matrix|pdf417|aztec/.test(x)) }) : null))
              .catch(() => null)
          : null;
      const signs = await inParallel(
        idxs.map((_, k) => k),
        parallelSlots(idxs.length),
        async k => {
          const per = [];
          const idx = idxs[k];
          if (!idx.scan && !bd) return per;
          try {
            const pim = await pageImg(k + 1);
            // (firme e timbri si cercano sui fogli scansionati, non nelle foto; un foglio con poche righe e le firme, quasi tutto
            // bianco, è un foglio anche se la lettura rapida l'ha preso per una foto)
            const paper = () => {
              let w = 0,
                n = 0;
              for (let j = 0; j < pim.a.length; j += 4 * 7) {
                n++;
                if (pim.a[j] > 200 && pim.a[j + 1] > 200 && pim.a[j + 2] > 200) w++;
              }
              return w / Math.max(1, n) > 0.85;
            };
            if (idx.scan && (!idx.photo || paper())) {
              const { ScanEdit } = await carica('ScanEdit');
              const g = new Uint8Array(pim.w * pim.h);
              for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (pim.a[j] * 77 + pim.a[j + 1] * 150 + pim.a[j + 2] * 29) >> 8;
              // le «parole» lette con poca sicurezza o senza senso (i tratti di una firma letti come lettere) non sono testo:
              // se restassero, la firma che coprono non si troverebbe
              const W0 = os.RK.wordsOf(idx),
                hs = W0.map(w => Math.max(...w.boxes.map(q => q.h))).sort((x, y) => x - y),
                mh = hs.length ? hs[hs.length >> 1] : 12;
              // (e quelle molto più alte del testo della pagina: la scrittura a mano)
              const real = w =>
                w.conf >= 72 &&
                /[\p{L}\p{N}]{2,}/u.test(w.t) &&
                !(w.t.length >= 4 && !/[aeiouàèéìòù0-9]/i.test(w.t)) &&
                Math.max(...w.boxes.map(q => q.h)) <= mh * 1.6;
              const wb = W0.filter(real)
                .flatMap(w => w.boxes)
                .map(q => ({ x0: q.x, x1: q.x + q.w, y0: q.y, y1: q.y + q.h }));
              for (const o of ScanEdit.objects({ w: pim.w, h: pim.h, rgba: pim.a, g }, pim.s, wb, [], { firme: true }).filter(
                o => Math.max(o.w, o.h) >= 40 && o.w * o.h >= 700,
              ))
                per.push({
                  page: k + 1,
                  cat: 'segno',
                  text: o.w / o.h > 1.8 ? 'Firma' : 'Timbro o firma',
                  sure: false,
                  boxes: [{ x: o.x - 2, y: o.y - 2, w: o.w + 4, h: o.h + 4 }],
                  on: pickOn('segno'),
                });
            }
            if (bd) {
              const id = new ImageData(new Uint8ClampedArray(pim.a), pim.w, pim.h);
              for (const c of await bd.detect(id)) {
                const r = c.boundingBox;
                per.push({
                  page: k + 1,
                  cat: 'segno',
                  text: 'Codice ' + (c.format === 'qr_code' ? 'QR' : c.format),
                  sure: true,
                  boxes: [{ x: r.x / pim.s - 3, y: r.y / pim.s - 3, w: r.width / pim.s + 6, h: r.height / pim.s + 6 }],
                  on: pickOn('segno'),
                });
              }
            }
          } catch (e) {
            console.warn('firme e codici', e);
          }
          return per;
        },
      );
      signs.forEach(x => per.push(...x));
      return true;
    });
    if (!ok) return;
    os.pii = { items: per, open: new Set() };
    drawPii();
    os.viewer.refresh();
    if (os.auto) return;
    if (!per.length) toast('Nessun dato sensibile riconosciuto: puoi cercare le parole o disegnare le aree', 'error');
    // si porta in vista il primo dato trovato (spesso è in fondo alla pagina o in un'altra pagina)
    else {
      const first = os.pii.items.filter(i => i.on).sort((x, y) => x.page - y.page || (x.boxes[0]?.y || 0) - (y.boxes[0]?.y || 0))[0];
      if (first) {
        os.viewer.vedi(first.page, first.boxes[0]?.y || 0);
        os.elenco(os.piiBox);
      }
    }
  }
  function drawPii() {
    os.ferma?.();
    os.piiJump.hidden = !os.pii?.items.length;
    if (os.pii?.items.length) {
      const n = os.pii.items.filter(i => i.on).length;
      os.piiJump.replaceChildren(
        ic('list', 16),
        h('span', { class: 'grow' }, `${plural(os.pii.items.length, 'dato trovato', 'dati trovati')}${n < os.pii.items.length ? ` · ${n} da oscurare` : ''}`),
        h('span', { class: 'pj-go' }, 'Vedi l’elenco'),
        ic('chevron', 16),
      );
    }
    if (!os.pii) {
      os.piiBox.replaceChildren();
      return;
    }
    const by = new Map();
    for (const it of os.pii.items) {
      if (!by.has(it.cat)) by.set(it.cat, []);
      by.get(it.cat).push(it);
    }
    const on = os.pii.items.filter(i => i.on).length;
    os.piiBox.replaceChildren(
      os.pii.items.length
        ? h(
            'div',
            { class: 'row pii-head' },
            h(
              'div',
              { class: 'grow small pii-title', tabindex: -1, style: { fontWeight: 750 } },
              `${plural(os.pii.items.length, 'dato trovato', 'dati trovati')} in ${plural(by.size, 'categoria', 'categorie')}`,
            ),
            h(
              'button',
              {
                class: 'btn sm ghost',
                onclick: () => {
                  os.pii = null;
                  drawPii();
                  os.viewer.refresh();
                },
              },
              'Annulla',
            ),
          )
        : null,
      ...PiiKit.ORDER.filter(c => by.has(c)).map(cat => {
        const list = by.get(cat),
          n = list.filter(i => i.on).length;
        const cb = h('input', {
          type: 'checkbox',
          'aria-label': PiiKit.CATS[cat],
          checked: n > 0,
          onchange: () => {
            list.forEach(i => (i.on = cb.checked));
            drawPii();
            os.viewer.refresh();
          },
        });
        cb.indeterminate = n > 0 && n < list.length;
        // stesse parole raggruppate, con le pagine
        const uniq = new Map();
        for (const it of list) {
          const k = it.text.toUpperCase();
          if (!uniq.has(k)) uniq.set(k, []);
          uniq.get(k).push(it);
        }
        const open = os.pii.open.has(cat);
        return h(
          'div',
          { class: 'pii-cat' + (open ? ' open' : '') },
          h(
            'div',
            { class: 'pii-ch' },
            cb,
            h(
              'button',
              {
                class: 'pii-ct',
                onclick: () => {
                  open ? os.pii.open.delete(cat) : os.pii.open.add(cat);
                  drawPii();
                },
              },
              h('b', {}, PiiKit.CATS[cat]),
              h('span', { class: 'pii-n' }, `${n}/${list.length}`),
              ic('right', 14),
            ),
          ),
          open
            ? h(
                'div',
                { class: 'pii-items' },
                [...uniq.values()].map(occ => {
                  const c2 = h('input', {
                    type: 'checkbox',
                    checked: occ.some(i => i.on),
                    onchange: () => {
                      occ.forEach(i => (i.on = c2.checked));
                      drawPii();
                      os.viewer.refresh();
                    },
                    onclick: e => e.stopPropagation(),
                  });
                  const pages = [...new Set(occ.map(i => i.page))];
                  return h(
                    'label',
                    { class: 'result', onclick: () => os.viewer.vedi(occ[0].page, occ[0].boxes[0]?.y || 0) },
                    c2,
                    h(
                      'div',
                      {},
                      h('code', { title: occ[0].text }, occ[0].text.length > 42 ? occ[0].text.slice(0, 42) + '…' : occ[0].text),
                      !occ[0].sure ? h('span', { class: 'pii-q', title: 'Riconosciuto con meno sicurezza: controllalo' }, '?') : null,
                      h(
                        'div',
                        { class: 'muted small' },
                        `${occ.length > 1 ? occ.length + ' volte · ' : ''}p. ${pages.slice(0, 6).join(', ')}${pages.length > 6 ? '…' : ''}`,
                      ),
                    ),
                  );
                }),
              )
            : null,
        );
      }),
      os.pii.items.length
        ? h(
            'button',
            { class: 'btn add-pii', style: { width: '100%', marginTop: '6px' }, disabled: !on, onclick: addPii },
            ic('plus', 16),
            `Aggiungi alla pagina per controllarli (${on})`,
          )
        : null,
    );
    updRun();
  }
  async function addPii() {
    save();
    // che cosa si è scelto e che cosa no: su un altro file si fa lo stesso (oscura/rifai.js)
    if (!os.auto) {
      const si = new Set(os.pii.items.filter(i => i.on).map(i => i.cat)),
        { si: s = [], no: q = [] } = os.st.trovati || {};
      os.st.trovati = {
        si: [...new Set([...s, ...si])],
        no: [...new Set([...q, ...os.pii.items.map(i => i.cat)])].filter(c => !si.has(c) && !s.includes(c)),
        solo: !!os.soloCat,
      };
    }
    let n = 0;
    let k = 0;
    for (const it of os.pii.items)
      if (it.on) {
        k++;
        n += await addBoxes(
          it.page,
          it.boxes.map((b, j) => ({ ...b, cat: it.cat, t: j || it.cat === 'segno' ? undefined : it.text })),
        ); /* (firme e timbri: «Firma» è un'etichetta, non un dato da rileggere) */
      }
    os.pii = null;
    drawPii();
    changed();
    if (!os.quietAdd) toast(`${plural(k, 'dato aggiunto', 'dati aggiunti')} (${plural(n, 'riquadro', 'riquadri')}): controllali sulla pagina`);
    const first = os.boxes.findIndex(b => b.length);
    if (first >= 0 && !os.boxes[os.viewer.page - 1].length) os.viewer.go(first + 1);
  }

  Object.assign(os, {
    pickOn,
    save,
    getWorker,
    indexOf,
    indexAll,
    addBoxes,
    joinBoxes: l => os.RK.joinBoxes(l),
    draw,
    copre,
    creaTasti,
    pendingN,
    updRun,
    changed,
    findPii,
    drawPii,
    addPii,
  });
}
