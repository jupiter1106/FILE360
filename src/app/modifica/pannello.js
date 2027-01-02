import { ensurePdf, fontCache, hexToRgb, pageTransform, parseRanges, pdfWithPages, rangesText, showExtracted, tick } from '../attrezzi-pdf.js';
import { canvasToBytes, checkbox, clamp, loadLib, modal, pdfSafe, plural, renderPageCanvas, saveDoc, showResult, toast } from '../avvio.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { Busy, withBusy } from '../lavori.js';
import {
  BlendMode,
  LineCapStyle,
  PDFDocument,
  StandardFonts,
  TextRenderingMode,
  beginText,
  degrees,
  endText,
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
import { embedImageFile } from '../risultato.js';
import { PT } from '../testo-pdf.js';
// l'elemento copiato con Ctrl+C in Modifica: resta anche aprendo un altro documento, fino alla prossima copia
const APPUNTI_EL = { it: null, img: null },
  SEGNO_EL = 'file360-elemento';
/* Modifica PDF: trova e sostituisci, pannello laterale, tastiera, estrai pagine, scrittura nel PDF */
export function modificaPannello(md) {
  /* ---------- trova e sostituisci ---------- */
  function findReplace() {
    const wasText = md.editing
      ? (() => {
          const o = md.selOffsets(md.editing.el);
          const t = md
            .textNodes(md.editing.el)
            .map(n => n.nodeValue)
            .join('');
          return o && o[1] > o[0] ? t.slice(o[0], o[1]) : '';
        })()
      : '';
    md.finishEdit();
    const fIn = h('input', { class: 'input', value: wasText, placeholder: 'Cerca…' }),
      rIn = h('input', { class: 'input', placeholder: 'Sostituisci con…' });
    const caseCb = h('input', { type: 'checkbox' }),
      wordCb = h('input', { type: 'checkbox' });
    const info = h('div', { class: 'muted small', style: { minHeight: '18px' } });
    let hits = [],
      cur = -1;
    const reOf = () => {
      const s = fIn.value;
      if (!s) return null;
      let src = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      if (wordCb.checked) src = `(?<![\\p{L}\\p{N}])${src}(?![\\p{L}\\p{N}])`;
      return new RegExp(src, 'gu' + (caseCb.checked ? '' : 'i'));
    };
    const blockText = b => md.textOf(b.runs).replace(/­/g, '');
    async function scan() {
      const re = reOf();
      hits = [];
      cur = -1;
      if (!re) {
        info.textContent = '';
        return;
      }
      // le scansioni si cercano dopo averle lette (la lettura parte da sola all'apertura)
      if (md.readAll.running && md.readAll.pr) await withBusy('Attendo la lettura della scansione…', () => md.readAll.pr);
      await withBusy('Ricerca nel documento…', async () => {
        for (let pi = 0; pi < md.N; pi++) {
          Busy.set(pi / md.N, `Pagina ${pi + 1} di ${md.N}`);
          const pd = await md.ensurePage(pi);
          const conv = new Set(md.items[pi].filter(i => i.blockKey).map(i => i.blockKey));
          for (const it of md.items[pi].filter(i => i.type === 'text')) {
            re.lastIndex = 0;
            const n = [...md.textOf(it.runs).matchAll(re)].length;
            for (let k = 0; k < n; k++) hits.push({ pi, id: it.id });
          }
          for (const b of pd.blocks) {
            if (conv.has(b.key)) continue;
            re.lastIndex = 0;
            const n = [...blockText(b).matchAll(re)].length;
            for (let k = 0; k < n; k++) hits.push({ pi, key: b.key });
          }
        }
      });
      info.textContent = hits.length ? plural(hits.length, 'risultato', 'risultati') : 'Nessun risultato';
    }
    function show(hh) {
      md.viewer.go(hh.pi + 1);
      setTimeout(() => {
        const sel = hh.key ? md.ov.querySelector(`.ln[data-key="${hh.key}"]`) : md.ov.querySelector(`[data-id="${hh.id}"]`);
        if (sel) {
          sel.classList.add('flash');
          sel.scrollIntoView({ block: 'center', behavior: 'smooth' });
          setTimeout(() => sel.classList.remove('flash'), 1600);
        }
      }, 350);
    }
    function replaceIn(it, re, rep) {
      const before = md.textOf(it.runs);
      re.lastIndex = 0;
      const after = before.replace(/­/g, '').replace(re, rep);
      if (after === before.replace(/­/g, '')) return 0;
      const n = [...before.replace(/­/g, '').matchAll(new RegExp(re.source, re.flags))].length;
      it.runs = md.respliceRuns(
        it.runs.map(r => ({ ...r, t: r.t.replace(/­/g, '') })),
        before.replace(/­/g, ''),
        after,
      );
      md.relayout(it);
      return n;
    }
    async function replaceAll() {
      const re = reOf();
      if (!re) return;
      let n = 0;
      await withBusy('Sostituzione nel documento…', async () => {
        for (let pi = 0; pi < md.N; pi++) {
          Busy.set(pi / md.N, `Pagina ${pi + 1} di ${md.N}`);
          const pd = await md.ensurePage(pi);
          if (md.viewer.page - 1 !== pi) {
            const pg = await md.doc.pdfjs.getPage(pi + 1);
            await md.renderForDetect(pg, 0.5);
          } // i font della pagina devono essere caricati per impaginare
          for (const it of md.items[pi].filter(i => i.type === 'text')) n += replaceIn(it, re, rIn.value);
          const conv = new Set(md.items[pi].filter(i => i.blockKey).map(i => i.blockKey));
          for (const b of pd.blocks) {
            if (conv.has(b.key)) continue;
            re.lastIndex = 0;
            if (!re.test(blockText(b))) continue;
            const it = md.convertBlock(pi, b.key);
            if (!it) continue;
            const k = replaceIn(it, re, rIn.value);
            if (!k) md.removeItem(it.id);
            else n += k;
          }
        }
      });
      md.commit();
      md.render();
      drawProps();
      info.textContent = n ? `${plural(n, 'sostituzione fatta', 'sostituzioni fatte')}` : 'Nessun risultato';
      hits = [];
    }
    const m = modal(
      [
        h('h3', {}, 'Trova e sostituisci'),
        h('label', { class: 'field' }, 'Trova', fIn),
        h('label', { class: 'field' }, 'Sostituisci con', rIn),
        h(
          'div',
          { class: 'row', style: { gap: '14px', margin: '4px 0 8px' } },
          h('label', { class: 'check' }, caseCb, h('span', {}, 'Maiuscole/minuscole')),
          h('label', { class: 'check' }, wordCb, h('span', {}, 'Parola intera')),
        ),
        info,
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
          h(
            'button',
            {
              class: 'btn',
              onclick: async () => {
                if (!hits.length) await scan();
                if (!hits.length) return;
                cur = (cur + 1) % hits.length;
                info.textContent = `${cur + 1} di ${hits.length}`;
                show(hits[cur]);
              },
            },
            ic('search', 16),
            'Trova successivo',
          ),
          h('button', { class: 'btn primary', onclick: replaceAll }, ic('replace', 16), 'Sostituisci tutto'),
          h('button', { class: 'btn', onclick: () => m.close() }, 'Chiudi'),
        ),
      ],
      { width: 480 },
    );
    fIn.addEventListener('input', () => {
      hits = [];
      info.textContent = '';
    });
    setTimeout(() => fIn.focus(), 50);
  }

  const selected = () => (md.selId ? md.find(md.selId)?.it : null);
  function applyProp(fn) {
    const it = selected();
    if (it) {
      fn(it);
      md.commit();
      md.render();
    }
  }
  function drawProps() {
    const it = selected();
    if (it?.type === 'text') md.rbText();
    const pi = md.viewer.page - 1,
      pd = md.pageData.get(pi);
    const help = {
      edittext: matchMedia('(pointer:coarse)').matches
        ? 'Tocca il testo e scrivi. Tieni premuta una parola per sceglierla. Sposti un paragrafo con la maniglia viola.'
        : 'Clicca nel testo e scrivi come in Word; tasto destro: la parola, poi il paragrafo. Le frecce passano tra i ' +
          'paragrafi. Sposti un paragrafo con la maniglia viola, più elementi con un rettangolo o Ctrl+clic. Esc conferma.',
      select: 'Clicca su un elemento per selezionarlo, trascinalo per spostarlo, usa il pallino per ridimensionarlo. Canc per eliminarlo.',
      text: 'Clicca dove vuoi scrivere, oppure trascina per creare una casella larga quanto vuoi (il testo va a capo da solo).',
      hl: 'Trascina sopra l’area da evidenziare.',
      rect: 'Trascina per disegnare un rettangolo.',
      ellipse: 'Trascina per disegnare un’ellisse.',
      line: 'Trascina per tracciare una linea (Maiuscolo: orizzontale o verticale).',
      arrow: 'Trascina per tracciare una freccia.',
      pen: 'Tieni premuto e disegna a mano libera.',
      white: 'Trascina sopra ciò che vuoi far sparire: verrà coperto con il bianco. Per eliminare dati sensibili in modo definitivo usa lo strumento Oscura.',
      crop: md.cropOf(pi)
        ? 'Sposta il riquadro o tira le maniglie per aggiustarlo; trascina fuori per tracciarne uno nuovo. Canc lo toglie.'
        : 'Trascina sulla parte del foglio da tenere: tutto il resto viene eliminato dal PDF.',
    }[md.mode];
    const kids = [h('div', { class: 'hint' }, help)];
    if (md.mode === 'crop') {
      kids.push(...md.cropPanel(pi));
      md.propsEl.replaceChildren(...kids);
      return;
    }
    if (md.mRefs().length > 1) {
      kids.unshift(
        h(
          'div',
          { class: 'ed-multi' },
          h('b', {}, `${md.mRefs().length} elementi scelti`),
          h(
            'div',
            { class: 'small muted' },
            'Trascinane uno (o la maniglia del gruppo) per spostarli insieme; frecce per spostarli di poco (Maiusc: di più); Esc per lasciarli.',
          ),
          h(
            'div',
            { class: 'row', style: { gap: '8px', marginTop: '8px', flexWrap: 'wrap' } },
            h('button', { class: 'btn sm', onclick: () => md.mDelete() }, ic('trash', 15), 'Togli dalla pagina'),
            h(
              'button',
              {
                class: 'btn sm ghost',
                onclick: () => {
                  md.mSet([]);
                  md.render();
                  drawProps();
                },
              },
              'Lascia la selezione',
            ),
          ),
        ),
      );
    }
    // pagina scansionata: il testo si riconosce da solo, mentre si lavora; il pulsante resta se il riconoscimento non parte
    if (pd?.scan && !pd.ocr && (pd.mixed || !(pd.blocks || []).length)) {
      md.autoOcr(pi);
      const run = md.ocrRun.has(pi) || md.readAll.running,
        pr = md.ocrProg?.pi === pi ? md.ocrProg : null;
      kids.push(
        h(
          'div',
          { class: 'hint' + (run ? '' : ' warn') },
          pd.mixed ? 'Scansione con del testo aggiunto dopo: il testo aggiunto si modifica già.' : 'Questa pagina è una scansione.',
          run
            ? h(
                'div',
                { class: 'ed-ocr-prog' },
                h('span', {}, pr?.m || 'Riconoscimento del testo della scansione…'),
                h('b', {}, h('i', { style: { width: Math.round((pr?.f || 0) * 100) + '%' } })),
                h('small', {}, 'Puoi continuare a lavorare: le righe diventano modificabili appena è pronto.'),
              )
            : h(
                'button',
                { class: 'btn sm', style: { marginTop: '8px' }, onclick: () => md.ocrPage(pi).catch(e => Errors.show(e)) },
                ic('ocr', 15),
                'Riconosci il testo (OCR)',
              ),
        ),
      );
    }
    if (it && it.type === 'text') {
      kids.push(
        h(
          'div',
          { class: 'sec-t' },
          it.kind === 'para' ? 'Paragrafo' : it.kind === 'cell' ? 'Cella di tabella' : it.srcs?.length ? 'Riga di testo' : 'Casella di testo',
        ),
      );
      const pv = md.previews.get(pi);
      const r = pv && pv.sig === md.textSig(pi) ? pv.res?.get(it.id) : null;
      // testo di una scansione: com'è stato riscritto (con le lettere della pagina, o qualcuna ricostruita col carattere)
      if (it.scan) {
        const el2 = md.scanStatEl((md.live?.it === it ? md.live.stats : md.compOf(it)?.stats) || null, md.scanOk(it));
        kids.push(el2);
      }
      if (it.scan && md.pageData.get(pi)?.blocks.some(b => b.key === it.scan.bk) && md.textOf(it.runs) === it.scan.text0)
        kids.push(
          h(
            'button',
            {
              class: 'btn sm ghost fr-open',
              style: { marginTop: '6px' },
              title: 'Sistema le parole lette male: la pagina resta identica, cambia il testo che si cerca e si copia',
              onclick: () => md.fixReading(pi, it.scan.bk),
            },
            ic('ocr', 15),
            'Correggi la lettura (l’immagine non cambia)',
          ),
        );
      else if (r && it.srcs?.length) {
        if (!r.failed.length && !r.missing.length)
          kids.push(
            h(
              'div',
              { class: 'hint ok' },
              'Riscritto direttamente nel PDF, nel font originale' + (r.local ? ' (completato con lo stesso font installato sul computer)' : '') + '.',
            ),
          );
        if (r.missing.length)
          kids.push(
            h(
              'div',
              { class: 'hint warn' },
              `${[...new Set(r.missing)].join(' ')} non ${new Set(r.missing).size === 1 ? 'è presente' : 'sono presenti'} ` +
                `nel font incorporato nel PDF: per ${new Set(r.missing).size === 1 ? 'questo carattere' : 'questi caratteri'} è stato ` +
                `usato un carattere molto simile.`,
              md.LF.state === 'unsupported'
                ? null
                : md.LF.state !== 'granted'
                  ? h(
                      'button',
                      { class: 'btn sm', style: { marginTop: '8px' }, onclick: md.enableLocalFonts },
                      ic('type', 15),
                      'Usa i font installati sul computer',
                    )
                  : null,
            ),
          );
        if (r.failed.length)
          kids.push(
            h(
              'div',
              { class: 'hint warn' },
              'Il testo originale di questo blocco non si può togliere dal PDF (es. testo di una scansione): viene coperto con il colore dello sfondo e il nuovo testo è scritto sopra.',
            ),
          );
      }
      if (it.srcs?.length)
        kids.push(
          h(
            'div',
            { class: 'row' },
            h(
              'button',
              {
                class: 'btn sm',
                onclick: () => {
                  it.runs = [];
                  md.relayout(it);
                  md.commit();
                  md.render();
                  drawProps();
                },
              },
              ic('trash', 15),
              'Cancella testo',
            ),
            h(
              'button',
              {
                class: 'btn sm',
                onclick: () => {
                  md.removeItem(it.id);
                  md.selId = null;
                  md.commit();
                  md.render();
                  drawProps();
                },
              },
              ic('reset', 15),
              'Ripristina originale',
            ),
          ),
        );
      else {
        // tutto quello che serve a una casella di testo, qui a portata di mano (vale per tutta la casella, o per il testo selezionato mentre scrivi)
        const rp = md.selRunsProps()[0] || md.defaultRun();
        const fs = md.fontSel.cloneNode(true);
        fs.value = rp.f || md.fontSel.value;
        fs.onchange = () => md.withSel(() => md.setRunProp({ f: fs.value }, true));
        fs.classList.add('input');
        fs.setAttribute('aria-label', 'Carattere');
        const sz = h('input', {
          class: 'input',
          type: 'number',
          min: 3,
          max: 300,
          step: 0.5,
          value: Math.round((rp.sz || 12) * 10) / 10,
          'aria-label': 'Dimensione',
          onchange: () => {
            const v = clamp(parseFloat(sz.value) || 12, 3, 300);
            md.withSel(() => md.setRunProp({ sz: v }));
          },
        });
        const col = h('input', {
          type: 'color',
          class: 'ed-col',
          value: /^#[0-9a-f]{6}$/i.test(rp.c || '') ? rp.c : '#111111',
          'aria-label': 'Colore del testo',
          oninput: () => md.withSel(() => md.setRunProp({ c: col.value })),
        });
        const tg = (k, label, icn) =>
          h(
            'button',
            {
              class: 'btn sm' + (rp[k] ? ' on' : ''),
              'aria-pressed': String(!!rp[k]),
              title: label,
              'aria-label': label,
              onclick: () => {
                md.withSel(() => md.toggleProp(k));
                drawProps();
              },
            },
            ic(icn, 16),
          );
        const al = (v, icn, label) =>
          h(
            'button',
            {
              class: 'btn sm' + ((it.align || 'left') === v ? ' on' : ''),
              title: label,
              'aria-label': label,
              onclick: () => {
                md.setPara(x => {
                  x.align = v;
                  if (!x.wrap) {
                    x.wrap = true;
                    x.w = Math.max(x.w || 0, 40);
                  }
                });
                drawProps();
              },
            },
            ic(icn, 16),
          );
        kids.push(
          h(
            'div',
            { class: 'ed-box' },
            h('label', { class: 'field' }, 'Carattere', fs),
            h('div', { class: 'row' }, h('label', { class: 'field grow' }, 'Dimensione', sz), h('label', { class: 'field' }, 'Colore', col)),
            h(
              'div',
              { class: 'row ed-tg' },
              tg('b', 'Grassetto', 'bold'),
              tg('i', 'Corsivo', 'italic'),
              tg('u', 'Sottolineato', 'underline'),
              h('span', { class: 'grow' }),
              al('left', 'aleft', 'Allinea a sinistra'),
              al('center', 'acenter', 'Centra'),
              al('right', 'aright', 'Allinea a destra'),
            ),
            h(
              'div',
              { class: 'muted small' },
              md.editing
                ? 'Seleziona una parte del testo per cambiare solo quella; senza selezione cambia tutta la casella.'
                : 'Valgono per tutta la casella. Per spostarla trascinala (o la maniglia a sinistra) oppure usa le frecce; Maiusc + frecce per passi più lunghi.',
            ),
          ),
          h(
            'div',
            { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } },
            md.editing ? null : h('button', { class: 'btn sm primary', onclick: () => md.startTextEdit(it) }, ic('textedit', 15), 'Modifica il testo'),
            h(
              'button',
              {
                class: 'btn sm',
                onclick: () => {
                  if (md.editing) md.finishEdit();
                  const c = JSON.parse(JSON.stringify(it));
                  c.id = md.nid();
                  c.x += 12;
                  c.y += 12;
                  delete c._fresh;
                  md.items[md.viewer.page - 1].push(c);
                  md.selId = c.id;
                  md.commit();
                  md.render();
                  drawProps();
                },
              },
              ic('copy', 15),
              'Duplica',
            ),
            h(
              'button',
              {
                class: 'btn sm',
                onclick: () => {
                  if (md.editing) md.finishEdit();
                  md.removeItem(it.id);
                  md.selId = null;
                  md.commit();
                  md.render();
                  drawProps();
                },
              },
              ic('trash', 15),
              'Elimina',
            ),
          ),
        );
      }
    } else {
      const kind = it ? it.type : md.mode;
      if (['rect', 'ellipse', 'line', 'arrow', 'pen', 'hl', 'grid'].includes(kind)) {
        const ck = kind === 'hl' ? 'hl' : kind === 'pen' ? 'pen' : 'rect';
        const cur = it ? it.color : md.colors[ck];
        const palette =
          kind === 'hl'
            ? ['#FFD43B', '#8CE99A', '#74C0FC', '#FFA8A8', '#E599F7']
            : ['#111111', '#E0453A', '#1D4ED8', '#1E9A69', '#F2711C', '#7C5CFC', '#FFFFFF'];
        const setColor = c => {
          md.colors[ck] = c;
          applyProp(x => {
            x.color = c;
          });
          drawProps();
        };
        kids.push(
          h('div', { class: 'sec-t' }, 'Colore'),
          h(
            'div',
            { class: 'swatches' },
            palette.map(c =>
              h('button', {
                class: 'sw' + (cur?.toLowerCase() === c.toLowerCase() ? ' on' : ''),
                style: { background: c },
                title: c,
                onclick: () => setColor(c),
              }),
            ),
            h('input', { type: 'color', value: cur, oninput: e => setColor(e.target.value) }),
          ),
        );
        if (kind !== 'hl') {
          const t = it || md.st;
          kids.push(
            h('div', { class: 'sec-t' }, 'Spessore tratto'),
            h('input', {
              type: 'range',
              min: 0.3,
              max: 12,
              step: 0.1,
              value: t.stroke,
              oninput: e => {
                md.st.stroke = +e.target.value;
                applyProp(x => (x.stroke = md.st.stroke));
              },
            }),
          );
          if (kind === 'rect' || kind === 'ellipse')
            kids.push(
              checkbox('Riempi la forma', t.fill, v => {
                md.st.fill = v;
                applyProp(x => (x.fill = v));
              }),
            );
        }
      }
      if (it?.type === 'scanobj')
        kids.push(
          h('div', { class: 'sec-t' }, 'Timbro, firma o logo'),
          h(
            'div',
            { class: 'hint' },
            it.del
              ? 'Tolto dalla pagina: al suo posto resta la carta, ricostruita.'
              : 'Trascinalo dove vuoi: si sposta con il suo inchiostro vero. Al suo posto resta la carta, ricostruita.',
          ),
          h(
            'div',
            { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
            it.del
              ? null
              : h(
                  'button',
                  {
                    class: 'btn sm',
                    onclick: () => {
                      it.del = true;
                      md.commit();
                      md.render();
                      drawProps();
                    },
                  },
                  ic('trash', 15),
                  'Togli dalla pagina',
                ),
            h(
              'button',
              {
                class: 'btn sm ghost',
                onclick: () => {
                  md.removeItem(it.id);
                  md.selId = null;
                  md.commit();
                  md.render();
                  drawProps();
                },
              },
              'Rimetti com’era',
            ),
          ),
        );
      else if (it?.type === 'pdfobj') {
        const cosa = it.tab ? 'Tabella' : 'Immagine';
        kids.push(
          h('div', { class: 'sec-t' }, cosa + ' del documento'),
          h(
            'div',
            { class: 'hint' },
            it.del
              ? 'Tolta dalla pagina: il testo sotto è salito al suo posto.'
              : it.tab
                ? 'Scende e sale con il testo, e se non ci sta passa intera alla pagina dopo. Le celle si scrivono come il testo. Trascinala fra due paragrafi per spostarla.'
                : 'Scende e sale con il testo, e se non ci sta passa intera alla pagina dopo. Trascinala fra due paragrafi per spostarla, o dall’angolo per ingrandirla.',
          ),
          it.del
            ? null
            : h(
                'button',
                {
                  class: 'btn sm',
                  onclick: () => {
                    md.togliOggetto(it);
                    md.commit();
                    md.render();
                    drawProps();
                  },
                },
                ic('trash', 15),
                'Togli dalla pagina',
              ),
        );
      } else if (it && it.type !== 'cover') {
        // un'immagine si ritaglia (sempre dall'originale) e torna intera
        if (it.type === 'img')
          kids.push(
            h('button', { class: 'btn sm ed-crop', onclick: () => md.ritagliaImmagine(it) }, ic('crop', 15), 'Ritaglia l’immagine'),
            md.imgStore.get(it.img)?.crop
              ? h('button', { class: 'btn sm ghost ed-uncrop', onclick: () => md.ritagliaImmagine(it, true) }, ic('expand', 15), 'Immagine intera')
              : null,
          );
        kids.push(
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                md.removeItem(it.id);
                if (it.type === 'grid') for (let i = 0; i < md.N; i++) md.items[i] = md.items[i].filter(x => x.inGrid !== it.id);
                md.selId = null;
                md.commit();
                md.render();
                drawProps();
              },
            },
            ic('trash', 15),
            'Elimina elemento',
          ),
        );
      }
    }
    md.propsEl.replaceChildren(...kids);
  }

  /* ---------- tastiera ---------- */
  const deleteSelected = () => {
    const it = selected();
    if (!it) return;
    if (it.type === 'text' && (it.srcs?.length || it.flusso)) {
      // (il testo sotto risale e quello passato alla pagina dopo torna su)
      md.svuota(it);
      if (!it.srcs?.length) md.selId = null;
    } else if (it.type === 'scanobj') {
      it.del = true;
    } else if (it.type === 'pdfobj') {
      // (il testo sotto sale al suo posto)
      md.togliOggetto(it);
    } else {
      md.removeItem(it.id);
      md.selId = null;
    }
    md.commit();
    md.render();
    drawProps();
  };
  const copiabile = it => !!it && !['scanobj', 'pdfobj', 'crop', 'mask', 'cover'].includes(it.type) && !(it.type === 'text' && it.srcs?.length);
  function incollaElemento(src, img) {
    const pi = md.viewer.page - 1,
      it = JSON.parse(JSON.stringify(src));
    it.id = md.nid();
    delete it.coverOf;
    if (it.type === 'img' && img) {
      const id = 'img' + ++md.uid;
      md.imgStore.set(id, img);
      it.img = id;
    }
    md.items[pi].push(it);
    // un po' più in basso a destra, se sulla pagina c'è già l'originale: si vede che è una copia
    if (md.items[pi].some(x => x !== it && x.type === it.type && Math.abs((x.x ?? 0) - (it.x ?? 0)) < 2 && Math.abs((x.y ?? 0) - (it.y ?? 0)) < 2))
      md.moveBy(it, 14, 14);
    md.setMode('select');
    md.selId = it.id;
    md.commit();
    md.render();
    drawProps();
  }
  // Ctrl+V con l'elemento copiato qui sopra (i file e le immagini dal computer li mette sulla pagina modifica.js, con Incolla)
  md.incollaElemento = ev => {
    if (!APPUNTI_EL.it || md.editing || ev.clipboardData?.getData('text/plain') !== SEGNO_EL) return;
    ev.preventDefault();
    incollaElemento(APPUNTI_EL.it, APPUNTI_EL.img);
  };
  const keyh = e => {
    const k = e.key.toLowerCase(),
      z = (e.ctrlKey || e.metaKey) && k === 'z' && !e.shiftKey;
    if (md.editing) {
      if (z && md.editing.el.innerText === md.editing.t0) {
        e.preventDefault();
        md.undo();
      }
      return;
    }
    const a = document.activeElement,
      tag = a?.tagName;
    if (document.querySelector('.scrim')) return;
    // un comando della barra ha il fuoco (carattere, dimensione, colore…): Ctrl+Z annulla l'ultima modifica del documento
    const comando = a && (tag === 'SELECT' || (tag === 'INPUT' && !/^(text|search|email|url|tel|password)$/.test(a.type || 'text'))) && a.closest('.tool');
    if (comando && (e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      a.blur();
      e.preventDefault();
      k === 'y' || e.shiftKey ? md.redo() : md.undo();
      return;
    }
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if ((e.ctrlKey || e.metaKey) && k === 'z') {
      e.preventDefault();
      e.shiftKey ? md.redo() : md.undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && k === 'y') {
      e.preventDefault();
      md.redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && k === 'f') {
      e.preventDefault();
      findReplace();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(k) && selected()?.type === 'text') {
      e.preventDefault();
      md.toggleProp(k);
      md.updateRibbon();
      return;
    }
    if ((selected()?.type === 'text' || (md.pennello && e.key === 'Escape')) && md.scorciatoia(e)) return;
    if ((e.ctrlKey || e.metaKey) && k === 'a' && (md.mode === 'edittext' || md.mode === 'select')) {
      e.preventDefault();
      md.selId = null;
      md.mSet(md.multiEls().map(md.refOfEl));
      md.render();
      drawProps();
      return;
    }
    // Ctrl+C / Ctrl+X / Ctrl+D sull'elemento selezionato (testo aggiunto, immagine, forma, disegno): Ctrl+V lo rimette
    // sulla pagina che stai guardando, anche in un altro documento
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      !e.altKey &&
      ['c', 'x', 'd'].includes(k) &&
      copiabile(selected()) &&
      !String(getSelection?.() || '').trim()
    ) {
      e.preventDefault();
      const it = selected();
      if (k === 'd') return incollaElemento(it, it.type === 'img' ? md.imgStore.get(it.img) : null);
      APPUNTI_EL.it = JSON.parse(JSON.stringify(it));
      APPUNTI_EL.img = it.type === 'img' ? md.imgStore.get(it.img) : null;
      navigator.clipboard?.writeText(SEGNO_EL).catch(() => {});
      if (k === 'x') deleteSelected();
      toast(k === 'x' ? 'Elemento tagliato: Ctrl+V per rimetterlo' : 'Elemento copiato: Ctrl+V per incollarlo, anche su un’altra pagina');
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (md.mRefs().length > 1) {
      if (k === 'escape') {
        e.preventDefault();
        md.mSet([]);
        md.render();
        drawProps();
        return;
      }
      if (k === 'delete' || k === 'backspace') {
        e.preventDefault();
        md.mDelete();
        return;
      }
      if (k.startsWith('arrow')) {
        e.preventDefault();
        const pi = md.viewer.page - 1,
          its = md.mTake(pi),
          d = e.shiftKey ? 10 : 1;
        for (const it of its) md.moveBy(it, k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0);
        md.compSoon(pi, its);
        md.commit();
        md.render();
        return;
      }
    }
    if (md.mode === 'crop' && (k === 'delete' || k === 'backspace') && md.cropOf(md.viewer.page - 1)) {
      e.preventDefault();
      md.setCrop(md.viewer.page - 1, null);
      md.commit();
      md.render();
      drawProps();
      return;
    }
    if (md.mode === 'crop' && k === 'escape') {
      e.preventDefault();
      md.setMode('edittext');
      return;
    }
    if ((k === 'delete' || k === 'backspace') && md.selId) {
      e.preventDefault();
      deleteSelected();
      return;
    }
    if (k.startsWith('arrow') && md.selId) {
      e.preventDefault();
      const it = selected();
      const d = e.shiftKey ? 10 : 1;
      md.moveBy(it, k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0);
      md.compSoon(md.viewer.page - 1, [it]);
      md.commit();
      md.render();
      return;
    }
    if (k === 'pageup') {
      e.preventDefault();
      md.viewer.go(md.viewer.page - 1);
      return;
    }
    if (k === 'pagedown') {
      e.preventDefault();
      md.viewer.go(md.viewer.page + 1);
      return;
    }
    const map = { v: 'select', t: 'text', h: 'hl', r: 'rect', p: 'pen', e: 'white', m: 'edittext', k: 'crop' };
    if (map[k]) md.setMode(map[k]);
  };

  const unload = e => {
    if (md.storia.passi) {
      e.preventDefault();
      e.returnValue = '';
    }
  };

  function syncX() {
    md.viewer.thumbBtns.forEach((b, i) => b.classList.toggle('xsel', md.xsel.has(i + 1)));
    if (md.xsel.size) md.xIn.value = rangesText([...md.xsel]);
    let lab;
    try {
      const l = md.xsel.size ? [...md.xsel] : md.xIn.value.trim() ? [...new Set(parseRanges(md.xIn.value, md.N).flat())] : [md.viewer.page];
      lab = l.length === 1 ? `Estrai la pagina ${l[0]}` : `Estrai le pagine ${rangesText(l)}`;
      md.xBtn.disabled = false;
    } catch {
      lab = 'Estrai le pagine';
      md.xBtn.disabled = true;
    }
    md.xBtn.lastChild.textContent = lab;
  }

  /* ---------- scrittura nel PDF ---------- */
  function piecesOf(it) {
    return (it.layout?.pieces || []).map(p => {
      const r = p.p,
        F = md.FONTS.get(r.f) || md.FONTS.get('std:helv');
      const user = r.c || (r.fill == null ? r.oc || '#111111' : null);
      return {
        x: it.x + p.x,
        base: it.y + p.base,
        w: p.w,
        uw: p.uw,
        hlw: p.hlw,
        t: p.t,
        size: (r.sz || 12) * (r.va ? 0.66 : 1),
        fontName: F.kind === 'doc' ? F.name : null,
        bold: !!r.b,
        italic: !!r.i,
        fam: F.fam,
        color: user,
        fill: r.c ? null : (r.fill ?? null),
        u: !!r.u,
        s: !!r.s,
        hl: r.hl || null,
        ls: r.ls || 0,
      };
    });
  }
  // its: solo questi elementi della pagina; vt: come si vede la pagina ti, se non è quella del documento (aggiunte.js)
  async function applyTextItems(pdfDoc, ti, pi, { onlyBaked = false, its = md.items[pi], vt = null } = {}) {
    const list = md.ordineDisegno(its.filter(x => x.type === 'text' && (!onlyBaked || md.baked(x))));
    for (const it of list) if (!it.layout) md.relayout(it);
    // testo di una scansione: al posto dei rettangoli, il ritaglio con le lettere tolte (uno per blocco)
    const blocks = list.map(it => {
      const C = md.compOf(it);
      if (C)
        return {
          id: it.id,
          // un paragrafo nato da Invio in una scansione non ha righe sue nel PDF: una riga finta fuori dalla pagina porta il ritaglio
          srcs: (it.srcs?.length ? it.srcs : [{ x: 0, w: 0, base: -1e4, size: 1, text: '' }]).map((q, k) => ({
            ...q,
            cover: k || C.none ? null : { x: C.x, y: C.y, w: C.w, h: C.h, color: q.cover?.color, img: C.bytes },
          })),
          pieces: piecesOf(it).map(p => ({ ...p, inv: true })),
        };
      const P = it.blockKey && md.patches.get(it.blockKey),
        B = it.blockKey && md.pageData.get(pi)?.blocks.find(x => x.key === it.blockKey);
      const moved =
        !!B && (it.o ? Math.abs(it.x - it.o[0]) > 0.4 || Math.abs(it.y - it.o[1]) > 0.4 : Math.abs(it.x - B.box.x) > 1.5 || Math.abs(it.y - B.y) > 1.5);
      return {
        id: it.id,
        moved,
        srcs: (it.srcs || []).map((q, k) => (P ? { ...q, cover: k ? null : { x: P.x, y: P.y, w: P.w, h: P.h, color: q.cover?.color, img: P.bytes } } : q)),
        pieces: piecesOf(it),
      };
    });
    let res = new Map(),
      fallbacks = 0;
    const under = md.underOf(its, list);
    for (const b of blocks) if (under.over.has(b.id)) b.moved = true;
    try {
      res = await PT.applyBlocks(
        pdfDoc,
        ti,
        blocks,
        vt || (await md.pageVT(pi)),
        await md.getUsage(),
        md.LF.list ? md.localFontBytes : null,
        md.underOps(under),
      );
      res.under = new Set(under.map(x => x.id));
    } catch (e) {
      console.error('scrittura nel PDF non riuscita, uso il metodo semplice', e);
      res = new Map();
      // in alternativa: copertura delle righe e testo con i caratteri standard
      const page = pdfDoc.getPage(ti),
        T = pageTransform(page),
        rot = degrees(T.rot);
      const getFont = fontCache(pdfDoc);
      for (const b of blocks) {
        for (const s of b.srcs) {
          const c = s.cover;
          if (c) {
            const p = T(c.x, c.y + c.h);
            if (c.img) page.drawImage(await pdfDoc.embedPng(c.img), { x: p.x, y: p.y, width: c.w, height: c.h, rotate: rot });
            else page.drawRectangle({ x: p.x, y: p.y, width: c.w, height: c.h, color: hexToRgb(c.color), rotate: rot });
          }
        }
        for (const p of b.pieces) {
          const f = await getFont(p.fam || 'helv', p.bold, p.italic);
          const s = pdfSafe(f, p.t);
          if (!s.trim()) continue;
          const q = T(p.x, p.base);
          page.drawText(s, { x: q.x, y: q.y, size: p.size, font: f, color: hexToRgb(p.color || md.parseFill(p.fill) || '#111111'), rotate: rot });
        }
        res.set(b.id, { removed: [], failed: b.srcs.map((_, i) => i), missing: [] });
        fallbacks += b.srcs.length;
      }
    }
    for (const [, r] of res) fallbacks += r.failed?.length && !r._counted ? 0 : 0;
    return { res, under: res.under || new Set(), fallbacks: [...res.values()].reduce((n, r) => n + (r.failed?.length || 0), 0) };
  }
  // la pagina i pronta da scrivere: le riscritture delle scansioni (con le lettere vere) e i ritagli degli oggetti
  async function pronta(i) {
    for (const it of md.items[i]) {
      if (it.type === 'text' && it.scan) {
        md.ensureComp(i, it);
        try {
          await md.comps.get(it.id)?.pr;
        } catch {}
      }
      if (it.type === 'scanobj') {
        md.objCut(i, it);
        try {
          await md.objCuts.get(it.key)?.pr;
        } catch {}
      }
    }
  }
  // il testo della pagina i scritto nella pagina ti di out (prima si tolgono le linee della tabella spostate)
  async function testoPagina(out, i, ti) {
    const M = md.items[i].filter(x => x.type === 'mask' && x.orig);
    if (M.length)
      try {
        PT.removeLines(
          out,
          ti,
          await md.pageVT(i),
          M.map(x => x.orig),
        );
      } catch (e) {
        console.warn('linee della tabella', e);
      }
    await md.togliDalPosto(out, ti, i);
    // (le tabelle e le immagini spostate con il testo, prima del testo: il testo delle celle resta sopra)
    // (e gli sfondi delle celle delle tabelle diventate di file360: celle.js)
    md.fondiSotto(out, ti, i);
    const sotto = await md.oggettiSotto(out, ti, i, cacheOggetti(out)),
      r = await applyTextItems(out, ti, i);
    sotto.forEach(id => r.under.add(id));
    return r;
  }
  const oggettiPer = new WeakMap(),
    cacheOggetti = out => (oggettiPer.has(out) || oggettiPer.set(out, new Map()), oggettiPer.get(out));
  // gli elementi che non sono testo (forme, immagini, evidenziature, firme…) della pagina i, ancora da disegnare
  const altriDi = (i, under, its = md.items[i]) => its.filter(x => x.type !== 'text' && x.type !== 'cover' && !under?.has(x.id));
  // …disegnati nella pagina ti di out
  async function altriPagina(out, i, ti, under, embeddedImgs = new Map(), its = undefined) {
    const others = altriDi(i, under, its);
    const page = out.getPage(ti),
      T = pageTransform(page),
      rot = degrees(T.rot);
    const o = T(0, 0);
    for (const it of others) {
      if (it.type === 'white') {
        const p = T(it.x, it.y + it.h);
        page.drawRectangle({ x: p.x, y: p.y, width: it.w, height: it.h, color: rgb(1, 1, 1), rotate: rot });
      } else if (it.type === 'mask') {
        /* le linee vecchie sono già tolte dal contenuto (prima del testo) */
      } else if (it.type === 'hl') {
        const p = T(it.x, it.y + it.h);
        page.drawRectangle({
          x: p.x,
          y: p.y,
          width: it.w,
          height: it.h,
          color: hexToRgb(it.color),
          opacity: 0.45,
          blendMode: BlendMode.Multiply,
          rotate: rot,
        });
      } else if (it.type === 'rect') {
        const p = T(it.x, it.y + it.h);
        page.drawRectangle({
          x: p.x,
          y: p.y,
          width: it.w,
          height: it.h,
          rotate: rot,
          borderColor: hexToRgb(it.color),
          borderWidth: it.stroke,
          color: it.fill ? hexToRgb(it.color) : undefined,
        });
      } else if (it.type === 'ellipse') {
        const rx = it.w / 2,
          ry = it.h / 2,
          cx = it.x + rx,
          cy = it.y + ry,
          k = 0.5523;
        const d = `M${cx - rx} ${cy} C${cx - rx} ${cy - ry * k} ${cx - rx * k} ${cy - ry} ${cx} ${cy - ry} C${cx + rx * k} ${cy - ry} ${cx + rx} ${cy - ry * k} ${cx + rx} ${cy} C${cx + rx} ${cy + ry * k} ${cx + rx * k} ${cy + ry} ${cx} ${cy + ry} C${cx - rx * k} ${cy + ry} ${cx - rx} ${cy + ry * k} ${cx - rx} ${cy} Z`;
        page.drawSvgPath(d, {
          x: o.x,
          y: o.y,
          rotate: rot,
          borderColor: hexToRgb(it.color),
          borderWidth: it.stroke,
          color: it.fill ? hexToRgb(it.color) : undefined,
        });
      } else if (it.type === 'pdfobj') await md.disegnaOggetto(out, page, T, rot, it, cacheOggetti(out));
      else if (it.type === 'scanobj') {
        const C = md.objCuts.get(it.key)?.P;
        if (!C) continue;
        if (C.erase && it.pi0 == null) {
          const p = T(C.erase.x, C.erase.y + C.erase.h);
          page.drawImage(await out.embedPng(C.erase.bytes), { x: p.x, y: p.y, width: C.erase.w, height: C.erase.h, rotate: rot });
        }
        if (!it.del && C.sprite) {
          const sx = C.sprite.x - it.x0 + it.x,
            sy = C.sprite.y - it.y0 + it.y,
            p = T(sx, sy + C.sprite.h);
          page.drawImage(await out.embedPng(C.sprite.bytes), { x: p.x, y: p.y, width: C.sprite.w, height: C.sprite.h, rotate: rot });
        }
      } else if (it.type === 'img') {
        let emb = embeddedImgs.get(it.img);
        if (!emb) {
          const f = md.imgStore.get(it.img).file;
          emb = /png/i.test(f.type) ? await out.embedPng(new Uint8Array(await f.arrayBuffer())) : await embedImageFile(out, f);
          embeddedImgs.set(it.img, emb);
        }
        const p = T(it.x, it.y + it.h);
        page.drawImage(emb, { x: p.x, y: p.y, width: it.w, height: it.h, rotate: rot });
      } else if (it.type === 'pen' || it.type === 'line' || it.type === 'arrow') {
        const pts =
          it.type === 'pen'
            ? it.points
            : [
                [it.x1, it.y1],
                [it.x2, it.y2],
              ];
        const d = pts.map((q, k) => (k ? 'L' : 'M') + q[0].toFixed(2) + ' ' + q[1].toFixed(2)).join(' ') + (it.type === 'arrow' ? md.arrowHead(it) : '');
        page.drawSvgPath(d, { x: o.x, y: o.y, rotate: rot, borderColor: hexToRgb(it.color), borderWidth: it.stroke, borderLineCap: LineCapStyle.Round });
      } else if (it.type === 'grid') {
        const d = md
          .gridSegs(it)
          .map(([x1, y1, x2, y2]) => `M${x1} ${y1} L${x2} ${y2}`)
          .join(' ');
        page.drawSvgPath(d, { x: o.x, y: o.y, rotate: rot, borderColor: hexToRgb(it.color), borderWidth: it.stroke });
      }
    }
  }
  // ritaglio: per ultimo, quando sulla pagina c'è già tutto. Utente → vista, dalla pagina com'è adesso (vale anche per una
  // pagina ricostruita)
  function taglioPagina(out, ti, c) {
    const T = pageTransform(out.getPage(ti)),
      o = T(0, 0),
      ex = T(1, 0),
      ey = T(0, 1);
    const vt = PT.inv([ex.x - o.x, ex.y - o.y, ey.x - o.x, ey.y - o.y, o.x, o.y]);
    return PT.cropPage(out, ti, vt, c);
  }
  /* una pagina sola com'è con le modifiche, scritta nella pagina ti di out (copia della pagina i del documento): per le
     miniature. Come nel salvataggio, senza il testo invisibile delle scansioni (non si vede) */
  async function paginaModificata(out, i, ti) {
    await pronta(i);
    const r = md.items[i].some(x => x.type === 'text') ? await testoPagina(out, i, ti) : null;
    await altriPagina(out, i, ti, r?.under);
    const c = md.items[i].find(x => x.type === 'crop');
    if (c) taglioPagina(out, ti, c);
  }
  async function run() {
    md.finishEdit();
    if (!md.items.some(a => a.length) && !md.readFixed.size) return toast('Non hai ancora fatto modifiche', 'error');
    await withBusy(
      'Salvataggio delle modifiche…',
      async () => {
        const { bytes, note } = await buildEdited();
        // per ripeterle su altri PDF; se non riesce, il documento salvato è buono lo stesso
        const aggiunte = await md.aggiunteFatte().catch(e => (console.warn('aggiunte da ripetere', e), null));
        showResult([{ name: ensurePdf(md.nameIn.value), bytes, aggiunte }], note ? { note } : {});
      },
      { job: true },
    );
  }
  // il documento con le modifiche applicate (senza modifiche: quello di partenza)
  async function buildEdited() {
    if (!md.items.some(a => a.length) && !md.readFixed.size && !md.aggiunte) return { bytes: md.doc.bytes, note: null };
    // le riscritture delle scansioni (con le lettere vere) devono essere pronte, anche nelle pagine non aperte
    for (let i = 0; i < md.N; i++) await pronta(i);
    {
      const out = await loadLib(md.doc.bytes);
      let natives = 0,
        covered = 0,
        rebuilt = 0;
      const underDone = new Map(); // elementi già disegnati sotto il testo, pagina per pagina
      for (let i = 0; i < md.N; i++) {
        if (!md.items[i].some(x => x.type === 'text')) continue;
        Busy.set((i / md.N) * 0.6, `Testo pagina ${i + 1}`);
        const r = await testoPagina(out, i, i);
        underDone.set(i, r.under);
        for (const [id, v] of r.res) {
          const it = md.items[i].find(x => x.id === id);
          if (!it?.srcs?.length) continue;
          if (v.failed?.length) covered++;
          else natives++;
        }
        if (md.st.realRemove && r.fallbacks && !md.pageData.get(i)?.ocr) {
          const tmp = await PDFDocument.create();
          const [cp] = await tmp.copyPages(out, [i]);
          tmp.addPage(cp);
          const pd = await pdfDocument({ data: await tmp.save(), isEvalSupported: false }).promise;
          const rr = await renderPageCanvas(pd, 1, 220);
          const img = await out.embedJpg(await canvasToBytes(rr.canvas, 'image/jpeg', 0.92));
          out.removePage(i);
          const np = out.insertPage(i, [rr.w, rr.h]);
          np.drawImage(img, { x: 0, y: 0, width: rr.w, height: rr.h });
          pd.destroy();
          rebuilt++;
        }
      }
      // scansioni lette: tutto il testo letto e non modificato entra nel PDF come testo invisibile, parola per parola al suo
      // posto e della sua larghezza (si cerca, si seleziona e si copia; l'evidenziazione della ricerca cade sulle parole vere).
      // Non nelle pagine che hanno già uno strato invisibile (OCR fatto altrove) né per il testo vero del PDF.
      try {
        let font = null;
        const pagesT = out.getPages();
        for (let i = 0; i < md.N; i++) {
          const pd = md.pageData.get(i);
          if (!pd?.ocr || pd.layer) continue;
          const used = new Set(md.items[i].filter(x => x.blockKey).map(x => x.blockKey));
          const words = pd.blocks.filter(b => b.scan && !used.has(b.key)).flatMap(b => b.lines.flatMap(l => l.words || []));
          if (!words.length) continue;
          font ||= await out.embedFont(StandardFonts.Helvetica);
          const page = pagesT[i],
            T = pageTransform(page),
            key = page.node.newFontDictionary(font.name, font.ref);
          const ops = [pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
          for (const w of words) {
            const txt = pdfSafe(font, String(w.t || '').trim());
            if (!txt) continue;
            const size = clamp(w.size || 10, 2, 200),
              u0 = T(w.x0, w.base),
              u1 = T(w.x1, w.base),
              len = Math.hypot(u1.x - u0.x, u1.y - u0.y),
              nat = font.widthOfTextAtSize(txt, size);
            if (nat <= 0 || len <= 0) continue;
            ops.push(
              setFontAndSize(key, size),
              setCharacterSqueeze(clamp((100 * len) / nat, 10, 500)),
              rotateAndSkewTextDegreesAndTranslate((Math.atan2(u1.y - u0.y, u1.x - u0.x) * 180) / Math.PI, 0, 0, u0.x, u0.y),
              showText(font.encodeText(txt + ' ')),
            );
          }
          ops.push(endText(), popGraphicsState());
          page.pushOperators(...ops);
        }
      } catch (e) {
        console.warn('testo ricercabile della scansione', e);
      }
      const embeddedImgs = new Map();
      for (let i = 0; i < md.N; i++) {
        if (!altriDi(i, underDone.get(i)).length) continue;
        Busy.set(0.6 + (i / md.N) * 0.35, `Pagina ${i + 1}`);
        await altriPagina(out, i, i, underDone.get(i), embeddedImgs);
        await tick();
      }
      // ritaglio: per ultimo, quando sulla pagina c'è già tutto (anche ciò che è stato aggiunto)
      const tagli = { pagine: 0, lettere: 0, disegni: 0, immagini: 0, commenti: 0, aCavallo: 0 };
      for (let i = 0; i < md.N; i++) {
        const c = md.items[i].find(x => x.type === 'crop');
        if (!c) continue;
        Busy.set(0.96, `Ritaglio della pagina ${i + 1}`);
        const r = taglioPagina(out, i, c);
        tagli.pagine++;
        for (const k of ['lettere', 'disegni', 'immagini', 'commenti', 'aCavallo']) tagli[k] += r[k];
      }
      // le pagine aggiunte in fondo per il testo che scorreva, rimaste vuote (solo intestazione e piè di pagina), non si salvano
      for (let i = out.getPageCount() - 1; i >= md.N - (md.aggiunte || 0) && md.paginaVuota(i); i--) out.removePage(i);
      Busy.set(1, 'Salvataggio…');
      const bytes = await saveDoc(out);
      const blocksN = natives + covered;
      let note = null;
      if (blocksN)
        note = covered
          ? `${natives} blocchi di testo riscritti direttamente nel PDF, ${covered} coperti e riscritti sopra${rebuilt ? ` (${plural(rebuilt, 'pagina ricostruita', 'pagine ricostruite')})` : ''}.`
          : `${plural(blocksN, 'blocco di testo riscritto', 'blocchi di testo riscritti')} direttamente nel PDF, nel font del documento.`;
      if (tagli.pagine) {
        const tolti = [
          tagli.lettere && plural(tagli.lettere, 'carattere', 'caratteri'),
          tagli.disegni && plural(tagli.disegni, 'disegno', 'disegni'),
          tagli.immagini && plural(tagli.immagini, 'immagine', 'immagini'),
          tagli.commenti && plural(tagli.commenti, 'commento o collegamento', 'commenti o collegamenti'),
        ].filter(Boolean);
        note = [
          note,
          `${plural(tagli.pagine, 'pagina ritagliata', 'pagine ritagliate')}${tolti.length ? `: fuori dal riquadro eliminati dal file ${tolti.join(', ')}` : ''}.${tagli.aCavallo ? ` ${plural(tagli.aCavallo, 'immagine a cavallo del bordo resta', 'immagini a cavallo del bordo restano')} nel file intera, ma si vede solo la parte dentro.` : ''}`,
        ]
          .filter(Boolean)
          .join(' ');
      }
      return { bytes, note };
    }
  }

  /* ---------- estrai pagine: un PDF in più con le pagine scelte (con le modifiche fatte) ---------- */
  async function extractPages() {
    md.finishEdit();
    let list;
    try {
      list = md.xsel.size ? [...md.xsel] : md.xIn.value.trim() ? [...new Set(parseRanges(md.xIn.value, md.N).flat())] : [md.viewer.page];
    } catch (e) {
      return Errors.show(e);
    }
    list.sort((a, b) => a - b);
    if (md.xs.remove && list.length >= md.N)
      return toast('Non puoi togliere tutte le pagine: il documento resterebbe vuoto. Scegli «Tienile anche nel documento».', 'error');
    let res = null;
    await withBusy(list.length === 1 ? 'Estrazione della pagina…' : 'Estrazione delle pagine…', async () => {
      const { bytes } = await buildEdited();
      const extracted = await pdfWithPages(
        bytes,
        list.map(p => p - 1),
      );
      const rest = md.xs.remove
        ? await pdfWithPages(
            bytes,
            Array.from({ length: md.N }, (_, i) => i).filter(i => !list.includes(i + 1)),
          )
        : null;
      res = { base: md.doc.base, positions: list, extracted, rest };
    });
    if (!res) return;
    md.xsel.clear();
    md.xIn.value = '';
    syncX();
    showExtracted(res);
  }

  Object.assign(md, {
    findReplace,
    selected,
    deleteSelected,
    drawProps,
    keyh,
    unload,
    syncX,
    piecesOf,
    applyTextItems,
    altriPagina,
    paginaModificata,
    run,
    extractPages,
  });
}
