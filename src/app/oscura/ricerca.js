import { tick } from '../attrezzi-pdf.js';
import { canvasToBytes, clamp, loadLib, pdfSafe, plural, renderPageCanvas, showResult, toast } from '../avvio.js';
import { h } from '../fondamenta.js';
import { Busy } from '../lavori.js';
import {
  PDFDocument,
  PDFLib,
  StandardFonts,
  TextRenderingMode,
  beginText,
  endText,
  librerie,
  pdfDocument,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  rotateAndSkewTextDegreesAndTranslate,
  setCharacterSqueeze,
  setFontAndSize,
  setTextRenderingMode,
  showText,
} from '../librerie.js';
import { pageHasImage } from '../ocr-motore.js';
import { PiiKit } from '../pii.js';
/* Oscura: ricerca di parole, lettura anticipata delle scansioni, rapporto, oscuramento e verifica, uso senza interfaccia */
export function oscuraRicerca(os) {
  async function search() {
    const q = os.qIn.value;
    if (!q.trim()) return toast('Scrivi cosa cercare', 'error');
    let re;
    try {
      re = os.RK.queryRegex(q, os.st);
    } catch {
      return toast('Espressione regolare non valida', 'error');
    }
    const found = [];
    const ok = await os.busy('Ricerca nel documento…', async () => {
      const all = await os.indexAll();
      for (let p = 1; p <= os.N; p++) {
        const idx = all[p - 1];
        const hay = os.st.regex ? idx.text : idx.norm;
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(hay))) {
          if (!m[0].length) {
            re.lastIndex++;
            continue;
          }
          const bx = os.RK.boxesOf(idx, m.index, m.index + m[0].length);
          if (bx.length)
            found.push({
              page: p,
              text: idx.text
                .slice(m.index, m.index + m[0].length)
                .replace(/\s+/g, ' ')
                .trim(),
              boxes: bx,
              on: true,
            });
        }
      }
      return true;
    });
    if (!ok) return;
    os.results = found;
    drawResults();
    os.viewer.refresh();
    if (!found.length || os.auto) return;
    os.viewer.vedi(found[0].page, found[0].boxes[0]?.y || 0);
    os.elenco(os.resHead);
  }
  function drawResults() {
    os.ferma?.();
    os.resHead.hidden = false;
    const on = os.results.filter(r => r.on).length;
    os.resHead.replaceChildren(
      h(
        'div',
        { class: 'grow small', tabindex: -1, style: { fontWeight: 700, outline: 'none' } },
        os.results.length ? plural(os.results.length, 'occorrenza trovata', 'occorrenze trovate') : 'Nessuna occorrenza trovata',
      ),
      os.results.length ? h('button', { class: 'btn sm add-results', onclick: addResults, disabled: !on }, `Aggiungi (${on})`) : null,
    );
    os.updRun();
    os.resList.replaceChildren(
      ...os.results.map(r => {
        const cb = h('input', {
          type: 'checkbox',
          checked: r.on,
          onchange: () => {
            r.on = cb.checked;
            drawResults();
            os.viewer.refresh();
          },
          onclick: e => e.stopPropagation(),
        });
        return h(
          'label',
          { class: 'result', onclick: () => os.viewer.vedi(r.page, r.boxes[0]?.y || 0) },
          cb,
          h('div', {}, h('span', { class: 'muted' }, `p. ${r.page}  `), h('code', {}, r.text.length > 40 ? r.text.slice(0, 40) + '…' : r.text)),
        );
      }),
    );
  }
  async function addResults() {
    os.save();
    let n = 0;
    for (const r of os.results)
      if (r.on)
        n += await os.addBoxes(
          r.page,
          r.boxes.map((b, j) => ({ ...b, t: j ? undefined : r.text })),
        );
    os.results = [];
    os.resList.replaceChildren();
    os.resHead.hidden = true;
    os.ferma?.();
    os.changed();
    if (!os.quietAdd) toast(`${plural(n, 'area aggiunta', 'aree aggiunte')}`);
    const first = os.boxes.findIndex(b => b.length);
    if (first >= 0 && !os.boxes[os.viewer.page - 1].length) os.viewer.go(first + 1);
  }

  const drawHint = () =>
    (os.colorHint.textContent = {
      auto: 'Automatico: barra nera sul fondo chiaro e bianca sul fondo scuro, area per area.',
      match: 'Come lo sfondo: ogni area prende il colore che ha intorno (nelle scansioni anche la grana della carta), il testo sparisce senza lasciare segni.',
      '#000000': 'Tutte le aree in nero.',
      '#FFFFFF': 'Tutte le aree in bianco.',
    }[os.st.color]);

  // «come lo sfondo» su una scansione: la carta continua (la grana vera presa sopra e sotto l'area, specchiata), senza
  // portarsi dietro inchiostro; poi un controllo: nessun pixel scuro resta dentro l'area
  function paperFill(ctx, X0, Y0, X1, Y1, hex, W, H) {
    const w = X1 - X0,
      hh = Y1 - Y0;
    if (w <= 0 || hh <= 0) return;
    const c = parseInt(hex.slice(1), 16),
      bg = [(c >> 16) & 255, (c >> 8) & 255, c & 255],
      bgL = 0.3 * bg[0] + 0.59 * bg[1] + 0.11 * bg[2];
    const top = Math.max(0, Y0 - hh),
      bot = Math.min(H, Y1 + hh),
      D = ctx.getImageData(X0, top, w, bot - top),
      d = D.data,
      L = i => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    let seed = (X0 * 73856093) ^ (Y0 * 19349663);
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let y = Y0; y < Y1; y++) {
      const dy = y - Y0,
        up = dy < hh / 2;
      let sy = up ? Y0 - 1 - dy : Y1 + (Y1 - 1 - y);
      if (sy < top || sy >= bot) sy = -1;
      for (let x = 0; x < w; x++) {
        const o = ((y - top) * w + x) * 4;
        let ok = false;
        if (sy >= 0) {
          const si = ((sy - top) * w + x) * 4;
          if (Math.abs(L(si) - bgL) < 22) {
            d[o] = d[si];
            d[o + 1] = d[si + 1];
            d[o + 2] = d[si + 2];
            ok = true;
          }
        }
        if (!ok) {
          const n = (rnd() - 0.5) * 6;
          d[o] = bg[0] + n;
          d[o + 1] = bg[1] + n;
          d[o + 2] = bg[2] + n;
        }
        if (L(o) < bgL - 40) {
          d[o] = bg[0];
          d[o + 1] = bg[1];
          d[o + 2] = bg[2];
        } // (sicurezza: niente inchiostro dentro)
      }
    }
    ctx.putImageData(D, X0, top);
  }
  // rapporto di oscuramento: niente dati, solo che cosa (categorie, pagine, quante aree), le impronte SHA-256 del file prima e
  // dopo e l'esito della verifica. Per la responsabilità richiesta dal GDPR (dimostrare che cosa si è tolto, senza ripeterlo).
  async function redactReport(outBytes, { note, verified }) {
    const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
    const [h0, h1] = [await hex(os.origBytes), await hex(outBytes)];
    const byCat = new Map(),
      byPage = [];
    os.boxes.forEach((arr, i) => {
      if (arr.length) byPage.push(`${i + 1} (${arr.length})`);
      for (const b of arr) {
        const k = b.cat ? PiiKit.CATS[b.cat] || b.cat : 'Aree scelte a mano';
        byCat.set(k, (byCat.get(k) || 0) + 1);
      }
    });
    const pdf = await PDFDocument.create(),
      f = await pdf.embedFont(StandardFonts.Helvetica),
      fb = await pdf.embedFont(StandardFonts.HelveticaBold);
    let page = pdf.addPage([595.28, 841.89]),
      y = 790;
    const line = (t, { size = 10.5, bold = false, gap = 6 } = {}) => {
      const words = pdfSafe(f, String(t)).split(' ');
      let cur = '';
      const flush = () => {
        if (y < 60) {
          page = pdf.addPage([595.28, 841.89]);
          y = 790;
        }
        page.drawText(cur, { x: 56, y, size, font: bold ? fb : f, color: rgb(0.1, 0.1, 0.15) });
        y -= size + 4;
        cur = '';
      };
      for (const w of words) {
        if ((bold ? fb : f).widthOfTextAtSize((cur ? cur + ' ' : '') + w, size) > 483) flush();
        cur = (cur ? cur + ' ' : '') + w;
      }
      if (cur) flush();
      y -= gap;
    };
    const now = new Date();
    line('Rapporto di oscuramento', { size: 18, bold: true, gap: 10 });
    line(
      `Data: ${now.toLocaleDateString('it-IT')} ore ${now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} · eseguito con file360 sul dispositivo (nessun caricamento online)`,
      { size: 9.5 },
    );
    line('Documento', { size: 12, bold: true });
    line(`Originale: ${os.doc.name || os.doc.base + '.pdf'} · ${os.N} ${os.N === 1 ? 'pagina' : 'pagine'}`);
    line(`Impronta SHA-256 dell'originale: ${h0}`, { size: 8.5 });
    line(`Oscurato: ${os.doc.base}-oscurato.pdf`);
    line(`Impronta SHA-256 del file oscurato: ${h1}`, { size: 8.5, gap: 10 });
    line('Che cosa è stato oscurato (senza riportare i dati)', { size: 12, bold: true });
    for (const [k, n] of [...byCat].sort((a, b) => b[1] - a[1])) line(`• ${k}: ${n} ${n === 1 ? 'area' : 'aree'}`, { gap: 2 });
    y -= 6;
    line(`Pagine interessate (aree): ${byPage.join(', ')}`, { gap: 10 });
    line('Come', { size: 12, bold: true });
    line(
      `Le pagine con aree oscurate sono state ricostruite come immagine a ${os.st.dpi} dpi: il contenuto sotto le aree è ` +
        `stato eliminato, non coperto; il resto del loro testo è rimasto ricercabile. ${os.outside.flattened ? 'I campi compilati sono stati resi parte della pagina prima della ricerca. ' : ''}${os.st.clean ? 'Commenti, note e collegamenti a e-mail, telefono o con dati oscurati sono stati tolti. ' : ''}Allegati ` +
        `e segnalibri non sono stati copiati. ${os.st.meta ? 'Metadati del documento rimossi (autore, programmi, date).' : 'Metadati del documento conservati.'}`,
      { gap: 10 },
    );
    line('Verifica', { size: 12, bold: true });
    line(verified ? note : note || 'Verifica per rilettura non eseguita.');
    pdf.setTitle('Rapporto di oscuramento');
    pdf.setProducer('file360');
    pdf.setCreator('file360');
    return pdf.save();
  }
  async function run() {
    await os.fuori;
    if (!os.auto?.rifai && !os.pendingN() && !os.boxes.some(b => b.length) && !(os.pii && os.st.clean && os.outside.hits.length)) return os.findPii();
    if (os.pendingN()) {
      os.quietAdd = true;
      try {
        if (os.pii && os.pii.items.some(i => i.on)) await os.addPii();
        if (os.results.some(r => r.on)) await addResults();
      } finally {
        os.quietAdd = false;
      }
    }
    const tot = os.boxes.reduce((s, b) => s + b.length, 0);
    if (!tot && !os.auto?.rifai && !(os.st.clean && os.outside.hits.length)) return toast('Nessuna area da oscurare', 'error');
    const checks = [];
    return os.busy(
      'Oscuramento in corso…',
      async () => {
        const src = await loadLib(os.doc.bytes);
        const out = await PDFDocument.create();
        const keep = [];
        for (let i = 0; i < os.N; i++) if (!os.boxes[i].length) keep.push(i);
        const copied = await out.copyPages(src, keep);
        // rifacendo il passaggio: le pagine oscurate che non sono cambiate restano quelle già fatte (os.tenute: pagina → pagina di allora)
        const tenute = [...(os.tenute || [])],
          gia = new Map();
        if (tenute.length) {
          const l = await out.copyPages(
            await loadLib(os.auto.rifai.fatto),
            tenute.map(([, t]) => t),
          );
          tenute.forEach(([i], j) => gia.set(i, l[j]));
        }
        // dati oscurati (testo delle aree e dati trovati fuori dal testo): per i collegamenti e per la verifica
        const hidden = [...new Set([...os.boxes.flat().map(b => b.t), ...os.outside.hits.map(x => x.text)].filter(Boolean))]
          .map(t => [t, os.keyOf(t)])
          .filter(([, kk]) => kk.length >= 4);
        const { PDFName } = PDFLib;
        // pagine copiate: niente campi (già parte della pagina) e, con la pulizia, niente commenti né collegamenti con dati personali
        const cleanAnnots = pg => {
          const arr = pg.node.lookup(PDFName.of('Annots'));
          if (!arr || typeof arr.size !== 'function') return;
          const keepRefs = [];
          for (let j = 0; j < arr.size(); j++) {
            const ref = arr.get(j),
              d = out.context.lookup(ref);
            if (!d || typeof d.get !== 'function') continue;
            const sub = String(d.get(PDFName.of('Subtype')) || '');
            if (sub === '/Widget') continue;
            if (sub === '/Link') {
              const A = d.lookup(PDFName.of('A')),
                U = A && typeof A.lookup === 'function' ? A.lookup(PDFName.of('URI')) : null;
              const u = U ? (U.decodeText ? U.decodeText() : String(U)) : '';
              if (u && os.st.clean && (/^(mailto|tel|sms):/i.test(u) || hidden.some(([, kk]) => os.keyOf(u).includes(kk)))) continue;
              keepRefs.push(ref);
              continue;
            }
            if (os.st.clean) continue; // commenti, note, evidenziazioni, timbri, allegati sulla pagina
            keepRefs.push(ref);
          }
          if (keepRefs.length) pg.node.set(PDFName.of('Annots'), out.context.obj(keepRefs));
          else pg.node.delete(PDFName.of('Annots'));
        };
        const helv = await out.embedFont(StandardFonts.Helvetica);
        let k = 0;
        for (let i = 0; i < os.N; i++) {
          Busy.check();
          if (!os.boxes[i].length) {
            const pg = copied[k++];
            cleanAnnots(pg);
            out.addPage(pg);
            continue;
          }
          if (gia.has(i)) {
            out.addPage(gia.get(i));
            continue;
          }
          Busy.set(i / os.N, `Pagina ${i + 1} di ${os.N}`);
          const r = await renderPageCanvas(os.doc.pdfjs, i + 1, os.st.dpi);
          const ctx = r.canvas.getContext('2d', { willReadFrequently: true });
          const scanPg = await pageHasImage(os.doc.pdfjs, i + 1).catch(() => false);
          for (const b of os.boxes[i]) {
            const X0 = Math.max(0, Math.floor(b.x * r.scale)),
              Y0 = Math.max(0, Math.floor(b.y * r.scale)),
              X1 = Math.min(r.canvas.width, Math.ceil((b.x + b.w) * r.scale) + 1),
              Y1 = Math.min(r.canvas.height, Math.ceil((b.y + b.h) * r.scale) + 1);
            const mode = b.color && b.color !== 'auto' ? b.color : os.st.color,
              fill = os.RK.fillOf(b, os.st.color);
            if (mode === 'match' && scanPg) paperFill(ctx, X0, Y0, X1, Y1, fill, r.canvas.width, r.canvas.height);
            else {
              ctx.fillStyle = fill;
              ctx.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
            }
          }
          if (os.st.verify && os.boxes[i].some(b => b.t))
            checks.push({ page: i + 1, texts: os.boxes[i].map(b => b.t).filter(Boolean), img: await canvasToBytes(r.canvas, 'image/png') });
          const img = await out.embedJpg(await canvasToBytes(r.canvas, 'image/jpeg', 0.9));
          const np = out.addPage([r.w, r.h]);
          np.drawImage(img, { x: 0, y: 0, width: r.w, height: r.h });
          r.canvas.width = r.canvas.height = 0;
          // la pagina oscurata resta ricercabile: il testo che non è sotto le aree torna, invisibile, al suo posto
          try {
            const idx = await os.indexOf(i + 1),
              hit = q => os.boxes[i].some(b => q.x < b.x + b.w + 0.5 && q.x + q.w > b.x - 0.5 && q.y < b.y + b.h + 0.5 && q.y + q.h > b.y - 0.5);
            const key = np.node.newFontDictionary(helv.name, helv.ref),
              ops = [pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
            // a tratti di riga: le parole consecutive non oscurate, con gli spazi veri fra loro (le posizioni delle singole
            // parole sono approssimate; un tratto intero ha inizio e fine giusti e chi lo legge trova gli spazi)
            const segs = [];
            let cur = null;
            for (const w of os.RK.wordsOf(idx)) {
              if (w.boxes.some(hit)) {
                cur = null;
                continue;
              }
              const x0 = Math.min(...w.boxes.map(q => q.x)),
                x1 = Math.max(...w.boxes.map(q => q.x + q.w)),
                y0 = Math.min(...w.boxes.map(q => q.y)),
                y1 = Math.max(...w.boxes.map(q => q.y + q.h));
              if (cur && cur.line === w.line && x0 >= cur.x1 - 1 && x0 - cur.x1 < (y1 - y0) * 3) {
                cur.t += ' ' + w.t;
                cur.x1 = Math.max(cur.x1, x1);
                cur.y0 = Math.min(cur.y0, y0);
                cur.y1 = Math.max(cur.y1, y1);
              } else segs.push((cur = { line: w.line, t: w.t, x0, x1, y0, y1 }));
            }
            for (const g of segs) {
              const txt = pdfSafe(helv, g.t);
              if (!txt.trim()) continue;
              const bh = g.y1 - g.y0;
              if (bh <= 0 || bh > 200) continue;
              const size = Math.max(1, bh * 0.82),
                nat = helv.widthOfTextAtSize(txt, size);
              if (nat <= 0) continue;
              ops.push(
                setFontAndSize(key, size),
                setCharacterSqueeze(clamp((100 * (g.x1 - g.x0)) / nat, 10, 500)),
                rotateAndSkewTextDegreesAndTranslate(0, 0, 0, g.x0, r.h - g.y1 + bh * 0.2),
                showText(helv.encodeText(txt)),
              );
            }
            ops.push(endText(), popGraphicsState());
            np.pushOperators(...ops);
          } catch (e) {
            console.warn('testo ricercabile della pagina oscurata', e);
          }
          await tick();
        }
        if (!os.st.meta) {
          const t = src.getTitle(),
            a = src.getAuthor(),
            s = src.getSubject();
          if (t) out.setTitle(t);
          if (a) out.setAuthor(a);
          if (s) out.setSubject(s);
          out.setProducer('file360');
        } else {
          out.setProducer('');
          out.setCreator('');
        }
        const bytes = await out.save({ useObjectStreams: true });
        const pg = os.boxes.filter(b => b.length).length;
        // verifica, in due parti:
        // 1. il file prodotto si rilegge per intero come lo leggerebbe un programma qualsiasi: testo di ogni pagina, commenti,
        //    campi, collegamenti, metadati, allegati. Nessun dato oscurato deve trovarsi in nessuna di queste parti;
        // 2. le pagine oscurate (immagini) si rileggono con l'OCR, come le leggerebbe una persona.
        let note = 'Controlla il risultato prima di inviarlo: i contenuti sotto le aree sono stati eliminati.',
          warn = false;
        const leaks = [],
          short = t => (t.length > 30 ? t.slice(0, 30) + '…' : t);
        let fileChecked = false;
        if (os.st.verify) {
          try {
            const vd = await pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
            const look = (where, txt) => {
              const ks = os.keyOf(txt);
              if (!ks) return;
              for (const [t, kk] of hidden) if (ks.includes(kk) && !leaks.some(l => l.t === t && l.where === where)) leaks.push({ t, where });
            };
            for (let p = 1; p <= vd.numPages; p++) {
              Busy.check();
              if (vd.numPages > 20) Busy.set(p / vd.numPages, `Verifica del file: pagina ${p}…`);
              const pgv = await vd.getPage(p);
              look(`testo di p. ${p}`, (await pgv.getTextContent()).items.map(x => x.str).join(''));
              for (const a of await pgv.getAnnotations())
                look(
                  a.subtype === 'Link' ? `collegamento a p. ${p}` : a.subtype === 'Widget' ? `campo a p. ${p}` : `commento a p. ${p}`,
                  [a.titleObj?.str, a.contentsObj?.str, a.fieldValue, a.url, a.unsafeUrl].filter(x => typeof x === 'string').join(' '),
                );
            }
            try {
              const md = await vd.getMetadata();
              look(
                'metadati',
                [
                  ...Object.values(md?.info || {}).filter(v => typeof v === 'string'),
                  md?.metadata?.getAll ? Object.values(md.metadata.getAll()).flat().join(' ') : '',
                ].join(' '),
              );
            } catch {}
            try {
              const at = await vd.getAttachments();
              if (at)
                look(
                  'allegati',
                  Object.values(at)
                    .map(v => (v.filename || '') + ' ' + new TextDecoder().decode(v.content))
                    .join(' '),
                );
            } catch {}
            try {
              const walk = l => (l || []).flatMap(x => [x.title || '', ...walk(x.items)]);
              look('segnalibri', walk(await vd.getOutline()).join(' '));
            } catch {}
            vd.destroy();
            fileChecked = true;
          } catch (e) {
            if (e?.name === 'AbortError' || /annull/i.test(e?.message || '')) throw e;
            console.warn('verifica del file', e);
          }
        }
        if (os.st.verify && checks.length) {
          try {
            await librerie('tesseract');
            const w = await os.getWorker(0);
            for (const [k, c] of checks.entries()) {
              Busy.check();
              Busy.set(k / checks.length, `Verifica: rilettura della pagina ${c.page}…`);
              const { data } = await w.recognize(new Blob([c.img], { type: 'image/png' })),
                got = os.keyOf(data.text || '');
              for (const t of new Set(c.texts)) {
                const kk = os.keyOf(t);
                if (kk.length >= 4 && got.includes(kk)) leaks.push({ t, where: `immagine di p. ${c.page}` });
              }
            }
          } catch (e) {
            if (e?.name === 'AbortError' || /annull/i.test(e?.message || '')) throw e;
            console.warn('verifica', e);
            fileChecked = false;
          }
        }
        if (leaks.length) {
          warn = true;
          const L = leaks.map(l => `«${short(l.t)}» (${l.where})`);
          note =
            `Attenzione: nel file prodotto si legge ancora ${L.slice(0, 4).join(', ')}${L.length > 4 ? ` e altri ${L.length - 4}` : ''}. ` +
            `Può essere un'altra copia dello stesso dato non coperta${!os.st.clean && leaks.some(l => /commento|collegamento/.test(l.where)) ? ', oppure un commento o un collegamento che hai scelto di tenere' : ''}: ` +
            `controlla prima di inviarlo.`;
        } else if (fileChecked) {
          note =
            `Verificato: il file prodotto è stato riletto per intero (testo, commenti, campi, collegamenti, metadati, allegati${checks.length ? `, e ${checks.length === 1 ? 'la pagina oscurata' : `le ${checks.length} pagine oscurate`} con l'OCR` : ''}) ` +
            `e nessun dato oscurato è più leggibile.`;
        }
        const verified = fileChecked && !leaks.length;
        const outs = [{ name: `${os.doc.base}-oscurato.pdf`, bytes, info: `oscuramento applicato su ${plural(pg, 'pagina', 'pagine')}` }];
        if (os.st.report)
          try {
            outs.push({
              name: `${os.doc.base} - rapporto di oscuramento.pdf`,
              bytes: await redactReport(bytes, { note, verified }),
              info: 'che cosa è stato tolto (senza i dati) e le impronte',
            });
          } catch (e) {
            console.warn('rapporto', e);
          }
        if (os.auto) {
          const cats = {};
          os.boxes.flat().forEach(b => {
            const k = b.cat ? PiiKit.CATS[b.cat] || b.cat : 'Parole scelte';
            cats[k] = (cats[k] || 0) + 1;
          });
          return { outs, note, warn, verified, areas: tot, pages: pg, cats, outside: os.outside.hits.length };
        }
        showResult(outs, { note, primary: 0, ...(warn ? { warn: true } : {}) });
      },
      { cancellable: true },
    );
  }
  /* senza interfaccia: dati sensibili secondo il modello, più le parole indicate, poi oscuramento e verifica come sempre */
  async function redactAuto() {
    try {
      if (os.auto.rifai) return await os.rifai();
      if (os.auto.simili) return await os.simili();
      await os.findPii();
      if (os.pii?.items.some(i => i.on)) {
        os.quietAdd = true;
        await os.addPii();
      }
      for (const w of os.auto.words || []) {
        os.qIn.value = w;
        await search();
        if (os.results.some(r => r.on)) {
          os.quietAdd = true;
          await addResults();
        }
      }
      os.quietAdd = false;
      const tot = os.boxes.reduce((s, b) => s + b.length, 0);
      if (!tot && !(os.st.clean && os.outside.hits.length))
        return { outs: [], none: true, note: 'Nessun dato da oscurare trovato in questo file.', areas: 0, pages: 0, cats: {}, outside: 0 };
      return await run();
    } finally {
      os.workers.forEach(w => w && w.then(x => x.terminate()).catch(() => {}));
      try {
        os.doc.pdfjs.destroy();
      } catch {}
    }
  }

  Object.assign(os, { search, addResults, drawHint, run, redactAuto });
}
