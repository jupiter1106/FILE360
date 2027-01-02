import { Scelte, advanced, charOffsets, openPdf, parallelSlots, parseRanges, sec, tick, workspace } from './attrezzi-pdf.js';
import { Stato, carica, checkbox, closeAllModals, copyText, fmtSize, isImage, lazyThumb, plural, saltato, seg, showResult, stripExt, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { imagesToPdfFile } from './immagini.js';
import { Busy, withBusy } from './lavori.js';
import { OcrCheck } from './lavoro-anticipato.js';
import { disponibile } from './librerie.js';
import { suSchede } from './menu-pagina.js';
import { handoff, onLeave } from './navigazione.js';
import { OCR_QUALITY, makeOcrWorker, pageHasText } from './ocr-motore.js';
import { avvisoPagine, pagineDaRifare } from './ocr-pagina.js';
import { createOcrCache, createOcrSpec, ocrDocument, ocrTodo, ocrUncertain, openOcrReview, pageMixed, richiamoRevisione } from './ocr-revisione.js';
import { ricorda } from './scelte-ricordate.js';
import { pageCard } from './strumenti-pagine.js';
import { anteprimaWord } from './word-anteprima.js';
import STILE_DEL_MODULO from '../stile/moduli/app-ocr-strumento.css';
aggiungiStile(STILE_DEL_MODULO, 'app-ocr-strumento');
/* Strumento OCR: un file e più file insieme */
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const OCR_LANGS = [
  ['ita', 'Italiano'],
  ['eng', 'Inglese'],
  ['fra', 'Francese'],
  ['deu', 'Tedesco'],
  ['spa', 'Spagnolo'],
];

// (non «improve»: migliorare le pagine dipende da come sono quelle del documento)
const DA_RICORDARE = ['langs', 'quality', 'skipText', 'auto', 'clean', 'word', 'wordImages', 'wordFont', 'fix', 'overlap'];
export async function startOcr(stage, files, t, { wordMode = false } = {}) {
  if (files.length > 1) return startOcrMany(stage, files, { wordMode });
  let file = files[0];
  if (isImage(file)) file = await withBusy('Preparazione dell’immagine…', () => imagesToPdfFile([file], stripExt(file.name) + '.pdf'));
  if (!file) throw new Error('Immagine non leggibile');
  const doc = await withBusy('Apertura del documento…', () => openPdf(file));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages,
    LANGS = OCR_LANGS;
  const st = {
    langs: new Set(['ita']),
    quality: 'acc',
    // le pagine selezionate in «Pagine», se ce ne sono per questo documento
    range: Scelte.prendi(N) ? 'range' : 'all',
    rangeText: Scelte.testo(N) || `1-${N}`,
    skipText: true,
    auto: true,
    clean: false,
    word: true,
    wordImages: true,
    wordFont: 'auto',
    fix: true,
    overlap: 'behind',
    improve: true,
  };
  // le scelte del passaggio che si sta cambiando: { ...st, langs, migliora: pagine, corrette: [[posto, parola]] }
  const { langs, migliora = [], corrette = [], ...scelte } = (!wordMode && Flow.ripresa('ocr')) || {};
  ricorda(wordMode ? 'word' : 'ocr', st, DA_RICORDARE, { fermo: Object.keys(scelte).length > 0 });
  Object.assign(st, scelte, langs?.length ? { langs: new Set(langs) } : {});
  const QUALITY = OCR_QUALITY;
  const hasText = new Array(N).fill(null);
  const cards = [];
  const grid = h('div', { class: 'cards' });
  // in «PDF in Word» al posto delle schede c'è la pagina con accanto il documento Word (word-anteprima.js)
  if (!wordMode) {
    for (let p = 1; p <= N; p++) {
      const c = pageCard(doc, p);
      c.lbl = c.el.querySelector('.page-label');
      cards.push(c);
      grid.append(c.el);
    }
    // tasto destro (o pressione lunga) su una pagina: le sue azioni (menu-pagina.js)
    suSchede(grid, doc);
  }
  const textInfo = h('div', { class: 'hint' }, 'Analisi delle pagine in corso…'),
    mixed = [];
  (async () => {
    const gen = Stato.gen;
    for (let p = 1; p <= N; p++) {
      if (gen !== Stato.gen) return;
      try {
        hasText[p - 1] = await pageHasText(doc.pdfjs, p);
      } catch {
        hasText[p - 1] = false;
      }
      if (hasText[p - 1] && (await pageMixed(doc, p).catch(() => false))) mixed.push(p);
      cards[p - 1]?.lbl.replaceChildren(
        `Pagina ${p}`,
        h(
          'div',
          { class: 'muted small', style: { fontWeight: 600 } },
          mixed.includes(p) ? 'scansione + testo aggiunto' : hasText[p - 1] ? 'contiene già testo' : 'immagine / scansione',
        ),
      );
    }
    const t = hasText.filter(Boolean).length - mixed.length,
      mx = mixed.length
        ? ` ${plural(mixed.length, 'pagina è una scansione', 'pagine sono scansioni')} con del testo aggiunto dopo: ${mixed.length === 1 ? 'si legge' : 'si leggono'} ` +
          `comunque, senza ripetere il testo che c’è già.`
        : '';
    textInfo.textContent =
      (t === 0 && !mixed.length
        ? 'Nessuna pagina contiene testo: è una scansione, l’OCR la renderà ricercabile.'
        : t === N
          ? 'Tutte le pagine contengono già testo selezionabile. Puoi comunque forzare l’OCR togliendo la spunta qui sotto.'
          : t
            ? `${plural(t, 'pagina contiene', 'pagine contengono')} già testo e ${t === 1 ? 'verrà saltata' : 'verranno saltate'} (se lasci la spunta).`
            : '') + mx;
  })();
  /* pre-trattamento: le foto di documenti (sfondo, prospettiva, ombre) passano prima da «Migliora scansioni e foto», le
     scansioni di libri perdono bande nere e pagina accanto. Se il guadagno è chiaro si fa da sé (si può togliere), se è
     dubbio solo un consiglio. L'OCR legge «src»: l'originale o la copia con le pagine migliorate. */
  let src = doc;
  const gen0 = Stato.gen;
  const imp = {
    check: OcrCheck.analyze(doc, { file: files[0] }).catch(e => {
      console.warn('controllo delle pagine', e);
      return null;
    }),
    pages: new Set(),
    held: new Set(),
    job: null,
    a: null,
  };
  const improveEl = h('div', { class: 'stack', hidden: true });
  // il documento con le pagine scelte migliorate (una volta per ogni scelta)
  const improvedDoc = () => {
    if (!st.improve || !imp.pages.size) return Promise.resolve(doc);
    const list = [...imp.pages].sort((a, b) => a - b),
      key = list.join(',');
    if (!imp.job || imp.job.key !== key) imp.job = { key, pr: OcrCheck.improve(doc, list, { plan: OcrCheck.planOf(imp.a) }) };
    return imp.job.pr;
  };
  // cambia il documento letto: le letture anticipate delle pagine che cambiano non valgono più
  function setSource(d) {
    if (d === src) return;
    const was = new Set(src.improved || []),
      now = new Set(d.improved || []),
      changed = [...new Set([...was, ...now])].filter(p => was.has(p) !== now.has(p));
    src = d;
    word?.dimentica();
    if (!changed.every(p => imp.held.has(p))) cache.clear();
    imp.held.clear();
    spec?.stop();
    spec = makeSpec();
    specUpdate({ delay: 300 });
  }
  async function ensureSource() {
    await imp.check;
    try {
      setSource(await improvedDoc());
    } catch (e) {
      console.warn('miglioramento non riuscito', e);
      toast('Miglioramento delle pagine non riuscito: l’OCR legge le pagine originali.', 'error');
      imp.pages.clear();
      setSource(doc);
    }
    return src;
  }
  // lettura anticipata: le pagine si leggono mentre si scelgono le opzioni
  const cache = createOcrCache(doc);
  const specEl = h('div', { class: 'spec-note', hidden: true });
  const allPages = Array.from({ length: N }, (_, i) => i + 1);
  const canSpec = disponibile('tesseract') && (!IS_TOUCH || (navigator.deviceMemory || 0) >= 6);
  const makeSpec = () =>
    canSpec
      ? createOcrSpec(src, cache, {
          // le pagine che aspettano il miglioramento non si leggono in anticipo dall'originale
          pages: async s2 => {
            await imp.check;
            return (await ocrTodo(src, s2, allPages, hasText, wordMode)).todo.filter(p => !imp.held.has(p));
          },
          onUpdate: () => {
            const { ready, target, active, key } = spec.status();
            // sulle miniature: le pagine già lette
            cards.forEach((c, i) => c.el.classList.toggle('pre-read', !!key && cache.isDone(i + 1, key)));
            specEl.hidden = !target;
            word?.aggiorna();
            if (!target) return;
            const all = ready >= target;
            specEl.className = 'spec-note' + (all ? ' ok' : '');
            specEl.dataset.breve = all ? 'già lette' : `lette ${ready}/${target}`;
            specEl.replaceChildren(
              all ? ic('check', 14, 2.6) : h('span', { class: 'jp-spin' }),
              h(
                'span',
                {},
                all
                  ? `Pagine già lette in anticipo (${target}): «${wordMode ? 'Converti' : 'Avvia'}» sarà quasi immediato.`
                  : `Lettura anticipata: ${ready} di ${plural(target, 'pagina', 'pagine')} già pronte${active ? '' : ' (in pausa)'}`,
              ),
            );
          },
        })
      : null;
  let spec = makeSpec();
  onLeave(() => {
    spec?.stop();
    cache.clear();
  });
  const word = wordMode ? anteprimaWord({ doc, st, hasText, cache, sorgente: ensureSource }) : null;
  const specUpdate = (o = {}) => {
    spec?.update(st, o);
    word?.aggiorna();
  };
  const chips = h('div', { class: 'chips' });
  const drawChips = () =>
    chips.replaceChildren(
      ...LANGS.map(([k, l]) =>
        h(
          'button',
          {
            class: 'chip' + (st.langs.has(k) ? ' on' : ''),
            onclick: () => {
              st.langs.has(k) ? st.langs.size > 1 && st.langs.delete(k) : st.langs.add(k);
              drawChips();
              specUpdate();
            },
          },
          l,
        ),
      ),
    );
  drawChips();
  const rangeIn = h('input', { class: 'input', value: st.rangeText, hidden: st.range !== 'range', oninput: () => (st.rangeText = rangeIn.value) });
  const qHint = h('div', { class: 'muted small' });
  const drawQ = () =>
    (qHint.textContent = {
      fast: 'Per documenti stampati e puliti.',
      acc: 'Consigliata: corregge ombre, contrasto e pagine storte.',
      max: 'Per scansioni difficili e foto: se la lettura è incerta prova più versioni dell’immagine e tiene la migliore. Più lenta.',
    }[st.quality]);
  drawQ();
  const fontSel = h(
    'select',
    { class: 'input', onchange: () => ((st.wordFont = fontSel.value), word?.aggiorna()) },
    [['auto', 'Come nell’originale (rilevato)'], ...['Times New Roman', 'Arial', 'Calibri', 'Garamond', 'Verdana', 'Courier New'].map(f => [f, f])].map(
      ([v, l]) => h('option', { value: v, selected: v === st.wordFont }, l),
    ),
  );
  const ovSel = h(
    'select',
    { class: 'input', onchange: () => ((st.overlap = ovSel.value), word?.aggiorna()) },
    [
      ['behind', 'Dietro al testo (consigliato)'],
      ['front', 'Davanti al testo'],
      ['inline', 'Tra un paragrafo e l’altro (mai sovrapposte)'],
    ].map(([v, l]) => h('option', { value: v, selected: v === st.overlap }, l)),
  );
  const wordOpts = h(
    'div',
    { class: 'stack', hidden: !wordMode && !st.word },
    h('label', { class: 'field' }, 'Carattere', fontSel),
    checkbox('Includi immagini, loghi, firme e timbri', st.wordImages, v => {
      st.wordImages = v;
      ovField.hidden = !v;
      word?.aggiorna();
    }),
    h('label', { class: 'field' }, 'Firme e timbri sopra al testo', ovSel),
  );
  const ovField = wordOpts.lastChild;
  ovField.hidden = !st.wordImages;
  workspace(
    stage,
    word
      ? word.main
      : h('div', { class: 'ws-main' }, h('div', { class: 'toolbar' }, h('div', { class: 'tb-title' }, `${doc.name} · ${plural(N, 'pagina', 'pagine')}`)), grid),
    [
      improveEl,
      sec('Lingua del documento', chips, h('div', { class: 'muted small' }, 'Puoi sceglierne più di una se il testo è misto.')),
      sec(
        'Precisione',
        seg(
          Object.entries(QUALITY).map(([k, v]) => [k, v.label]),
          st.quality,
          v => {
            st.quality = v;
            drawQ();
            specUpdate();
          },
        ),
        qHint,
      ),
      advanced(
        wordMode ? 'word' : 'ocr',
        () =>
          [
            st.fix ? 'testo corretto' : 'senza correzioni',
            st.auto ? 'pagine raddrizzate' : null,
            st.range === 'range' ? 'solo un intervallo' : 'tutte le pagine',
            !wordMode && st.word ? 'anche Word' : null,
          ]
            .filter(Boolean)
            .join(' · '),
        sec(
          'Correzioni automatiche',
          checkbox(
            'Correggi il testo letto (italiano)',
            st.fix,
            v => {
              st.fix = v;
              specUpdate();
            },
            'Parole spezzate o attaccate, lettere scambiate o mancanti, accenti e apostrofi sbagliati: con dizionario completo e regole della lingua. Trovi l’elenco delle correzioni alla fine.',
          ),
          checkbox('Raddrizza le pagine storte, ruotate o capovolte', st.auto, v => {
            st.auto = v;
            specUpdate();
          }),
          checkbox(
            'Salva nel PDF le pagine pulite e raddrizzate',
            st.clean,
            v => (st.clean = v),
            'Utile per foto e scansioni storte: le pagine diventano dritte, con sfondo bianco uniforme.',
          ),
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
            },
          ),
          rangeIn,
          checkbox(
            'Salta le pagine che contengono già testo',
            st.skipText,
            v => {
              st.skipText = v;
              specUpdate({ force: true, delay: 600 });
            },
            'Nel documento Word vengono comunque incluse, con il loro testo.',
          ),
        ),
        sec(
          'Documento Word',
          wordMode
            ? null
            : checkbox(
                'Crea anche il file Word (.docx) modificabile',
                st.word,
                v => {
                  st.word = v;
                  wordOpts.hidden = !v;
                },
                'Paragrafi, titoli centrati, grassetto, sottolineato e rientri ricostruiti come nell’originale.',
              ),
          wordOpts,
        ),
      ),
      textInfo,
      h(
        'div',
        { class: 'hint' },
        wordMode
          ? 'Le pagine con testo vengono convertite direttamente; quelle scansionate vengono prima riconosciute con ' +
              'l’OCR. Intestazioni, loghi, firme e timbri diventano immagini separate che puoi spostare, ridimensionare o eliminare in Word.'
          : 'Al PDF viene aggiunto uno strato di testo invisibile perfettamente allineato: potrai cercare, selezionare e ' +
              'copiare. Ottieni anche il testo (.txt) e, se vuoi, il documento Word (.docx) da modificare.',
      ),
    ],
    [
      specEl,
      h(
        'button',
        { class: 'btn primary big btn-run', onclick: () => run() },
        ic(wordMode ? 'textedit' : 'ocr', 18),
        wordMode ? 'Converti in Word' : 'Avvia OCR',
      ),
    ],
  );
  specUpdate({ delay: 700 });
  word?.parti();
  // l'esito del controllo: pre-trattamento automatico (con l'opzione per toglierlo) o consiglio
  imp.check.then(a => {
    if (!a || Stato.gen !== gen0) return;
    imp.a = a;
    const pp = list => (list.length === N ? (N > 1 ? 'tutte le pagine' : 'la pagina') : `${list.length > 1 ? 'pagine' : 'pagina'} ${list.join(', ')}`);
    const whyOf = list => [...new Set(list.flatMap(p => a.pages[p - 1]?.why || []))].join(', ');
    const autoPhoto = a.pages.filter(x => x.level === 'auto' && x.kind === 'photo').map(x => x.p),
      autoTrim = a.pages.filter(x => x.level === 'auto' && x.kind === 'trim').map(x => x.p);
    a.auto.forEach(p => {
      imp.pages.add(p);
      imp.held.add(p);
    });
    // quelle migliorate a richiesta la volta prima
    const chieste = migliora.filter(p => p <= N && !imp.pages.has(p));
    chieste.forEach(p => imp.pages.add(p));
    const status = h('div', { class: 'muted small' });
    const go = () => {
      status.textContent = st.improve && imp.pages.size ? 'Preparazione delle pagine migliorate…' : '';
      ensureSource().then(() => {
        status.textContent = st.improve && src.improved?.length ? `Pronto: ${pp(src.improved)} ${src.improved.length > 1 ? 'migliorate' : 'migliorata'}.` : '';
        drawCmp();
      });
    };
    const cmpBtn = h(
      'button',
      {
        class: 'btn sm',
        hidden: true,
        onclick: () =>
          carica('compareModal').then(
            ({ compareModal }) => compareModal(doc.bytes, src.bytes, { title: 'Prima e dopo il miglioramento', labels: ['Originale', 'Migliorata'] }),
            e => Errors.show(e),
          ),
      },
      ic('eye', 15),
      'Prima e dopo',
    );
    const drawCmp = () => {
      cmpBtn.hidden = !(st.improve && src.improved?.length);
    };
    const toMigliora = () => handoff('migliora', [files[0]]);
    const kids = [];
    if (a.auto.length) {
      const label = autoPhoto.length
        ? 'Migliora la foto prima dell’OCR (ritaglio e luce) — consigliato'
        : 'Ripulisci i bordi prima dell’OCR (bande nere, pagina accanto) — consigliato';
      const sub = [
        autoPhoto.length
          ? `${pp(autoPhoto)[0].toUpperCase() + pp(autoPhoto).slice(1)}: ${whyOf(autoPhoto)}. Si ritaglia il foglio, si raddrizza la prospettiva e si tolgono ombre e colore della carta.`
          : '',
        autoTrim.length
          ? `${pp(autoTrim)[0].toUpperCase() + pp(autoTrim).slice(1)}: ${whyOf(autoTrim)}. Si coprono di bianco i bordi scuri e il pezzo di pagina accanto, così il testo tagliato non viene letto.`
          : '',
      ]
        .filter(Boolean)
        .join(' ');
      kids.push(
        checkbox(
          label,
          st.improve,
          v => {
            st.improve = v;
            go();
          },
          sub,
        ),
      );
    }
    if (a.advise.length) {
      const adv = h(
        'div',
        { class: 'hint' },
        `${pp(a.advise)[0].toUpperCase() + pp(a.advise).slice(1)}: ${whyOf(a.advise)}. Sembra una foto: migliorare la foto prima (ritaglio e luce) può aiutare l’OCR.`,
        h(
          'div',
          { class: 'row', style: { marginTop: '8px', gap: '6px', flexWrap: 'wrap' } },
          h(
            'button',
            {
              class: 'btn sm',
              onclick: e => {
                e.currentTarget.disabled = true;
                st.improve = true;
                a.advise.forEach(p => imp.pages.add(p));
                go();
              },
            },
            ic('wand', 15),
            'Migliora qui',
          ),
          h('button', { class: 'btn sm ghost', onclick: toMigliora }, 'Apri in «Migliora scansioni e foto»'),
        ),
      );
      kids.push(adv);
    }
    if (a.pages.some(x => x.m?.curve >= 1.2 && x.m?.book?.any))
      kids.push(h('div', { class: 'muted small' }, 'Righe incurvate verso la rilegatura: durante la lettura si prova a raddrizzarle.'));
    if (!kids.length) return;
    kids.push(
      h(
        'div',
        { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        cmpBtn,
        a.auto.length ? h('button', { class: 'btn sm ghost', onclick: toMigliora }, 'Regola in «Migliora»') : null,
      ),
      status,
    );
    improveEl.replaceChildren(sec('Prima dell’OCR', ...kids));
    improveEl.hidden = false;
    if (a.auto.length || chieste.length) go();
  });

  // correzioni della revisione rapida (si sommano se si rivede più volte)
  const allFixes = new Map(corrette);
  // cambiare una scelta non è una modifica al documento (l'OCR parte solo con il suo pulsante): si ricorda e basta
  if (!wordMode)
    Flow.trackTool(() => '', {
      save: () => JSON.stringify({ ...st, langs: [...st.langs], migliora: st.improve ? [...imp.pages] : [], corrette: [...allFixes] }),
    });
  async function run(fixes = null) {
    if (fixes) for (const [k, v] of fixes) allFixes.set(k, v);
    let pages;
    try {
      pages = st.range === 'all' ? Array.from({ length: N }, (_, i) => i + 1) : [...new Set(parseRanges(st.rangeText, N).flat())].sort((a, b) => a - b);
    } catch (e) {
      return Errors.show(e);
    }
    const workers = [];
    const stopAll = async () => {
      const ws = workers.splice(0);
      for (const w of ws) {
        try {
          await w.terminate();
        } catch {}
      }
    };
    await withBusy(
      'Riconoscimento del testo…',
      async () => {
        if (imp.pages.size && st.improve && !src.improved) Busy.set(null, 'Miglioramento delle pagine prima dell’OCR…');
        const source = await ensureSource();
        const res = await ocrDocument(source, st, {
          wordMode,
          word: st.word,
          pages,
          hasText,
          parallel: batchSlots(pages.length),
          cache,
          fixes: allFixes.size ? allFixes : null,
          checked: true,
          getWorker: async () => {
            Busy.set(null, 'Caricamento del motore OCR…');
            const w = await makeOcrWorker(st.langs, OCR_QUALITY[st.quality].dpi);
            workers.push(w);
            return w;
          },
          progress: (f, label) => Busy.set(f, label ? label.charAt(0).toUpperCase() + label.slice(1) : null),
        });
        if (res.nothing) throw new Error('Tutte le pagine scelte contengono già testo: togli la spunta “Salta le pagine…” per forzare l’OCR.');
        if (res.onlyWord) {
          showResult(
            [{ name: `${doc.base}.docx`, bytes: res.docx, type: DOCX_TYPE, info: `Documento Word modificabile · ${plural(pages.length, 'pagina', 'pagine')}` }],
            { title: 'Conversione in Word completata', primary: 0, note: 'Il PDF conteneva già il testo: è stato convertito direttamente in Word, senza OCR.' },
          );
          return;
        }
        await stopAll();
        const { bytes, docx, text: fullText, words, fixed, fixLog, todo } = res;
        const ta = h('textarea', { class: 'input ocr-text', readonly: true, 'aria-label': 'Testo riconosciuto' }, fullText || '(nessun testo riconosciuto)');
        // revisione rapida: le parole incerte (escluse quelle già corrette a mano)
        const unc = (await ocrUncertain(cache, st, todo)).filter(x => !allFixes.has(x.key));
        const manual = fixLog.filter(x => x.manual).length,
          learnedN = fixLog.filter(x => x.learned).length;
        const reviewEl = unc.length
          ? richiamoRevisione(unc, () =>
              openOcrReview({
                doc: source,
                st,
                cache,
                items: unc,
                onApply: fx => {
                  closeAllModals();
                  run(fx);
                },
              }),
            )
          : null;
        showResult(
          [
            {
              name: `${doc.base}-ocr.pdf`,
              bytes,
              info: `${plural(todo.length, 'pagina riconosciuta', 'pagine riconosciute')}, ${words.toLocaleString('it-IT')} parole`,
            },
            ...(docx ? [{ name: `${doc.base}.docx`, bytes: docx, type: DOCX_TYPE, info: 'Documento Word modificabile' }] : []),
            { name: `${doc.base}-testo.txt`, bytes: new TextEncoder().encode(fullText), type: 'text/plain;charset=utf-8' },
          ],
          {
            title: wordMode ? 'Conversione in Word completata' : 'OCR completato',
            primary: wordMode && docx ? 1 : 0,
            zipName: `${doc.base}-ocr.zip`,
            note:
              [
                source.photos?.length
                  ? `Ho migliorato la foto prima del riconoscimento (ritaglio del foglio, prospettiva e luce): ${plural(source.photos.length, 'pagina', 'pagine')}.`
                  : '',
                source.trimmed?.length
                  ? `Bordi ripuliti prima del riconoscimento (bande nere, pagina accanto): ${plural(source.trimmed.length, 'pagina', 'pagine')}.`
                  : '',
                fixed ? `${plural(fixed, 'pagina raddrizzata', 'pagine raddrizzate')} automaticamente prima del riconoscimento.` : '',
                fixLog.length - manual - learnedN
                  ? `${plural(fixLog.length - manual - learnedN, 'correzione automatica', 'correzioni automatiche')} del testo.`
                  : '',
                manual ? `${plural(manual, 'correzione tua applicata', 'correzioni tue applicate')}.` : '',
                learnedN ? `${plural(learnedN, 'errore di lettura già corretto', 'errori di lettura già corretti')} con le correzioni ricordate.` : '',
                docx?.stats?.tables ? `${plural(docx.stats.tables, 'tabella ricostruita', 'tabelle ricostruite')} nel Word.` : '',
                docx?.stats?.kinds?.Tabella
                  ? `${plural(docx.stats.kinds.Tabella, 'tabella troppo fitta per essere letta bene è rimasta', 'tabelle troppo fitte per essere lette bene sono rimaste')} un’immagine nel Word.`
                  : '',
              ]
                .filter(Boolean)
                .join(' ') || null,
            extra: h(
              'div',
              {},
              avvisoPagine(res.illeggibili, doc.numPages),
              reviewEl,
              fixLog.length
                ? h(
                    'details',
                    { class: 'sec fixlog' },
                    h('summary', { class: 'sec-t' }, `Correzioni automatiche (${fixLog.length})`),
                    h(
                      'div',
                      { class: 'fixlist' },
                      fixLog
                        .slice(0, 400)
                        .map(c =>
                          h(
                            'div',
                            { class: 'fixrow' },
                            h('span', { class: 'muted small' }, `p. ${c.page}`),
                            h('s', {}, c.from),
                            ic('arrow', 12),
                            h('b', {}, c.to),
                          ),
                        ),
                    ),
                  )
                : null,
              h(
                'div',
                { class: 'sec', style: { marginBottom: '14px' } },
                h(
                  'div',
                  { class: 'row' },
                  h('div', { class: 'sec-t grow' }, 'Testo riconosciuto'),
                  h('button', { class: 'btn sm', onclick: () => copyText(fullText, ta) }, ic('copy', 15), 'Copia'),
                ),
                ta,
              ),
            ),
          },
        );
      },
      {
        cancellable: true,
        onCancel: () => {
          workers.forEach(w => {
            try {
              w.terminate();
            } catch {}
          });
        },
      },
    );
    await stopAll();
  }
}

/* più file insieme: ognuno resta un documento a sé (un PDF leggibile per file), elaborati in parallelo */
export function uniqueNames(list) {
  const seen = new Map();
  return list.map(n => {
    const k = n.toLowerCase();
    const c = seen.get(k) || 0;
    seen.set(k, c + 1);
    return c ? n.replace(/(\.[^.]+)$/, ` (${c + 1})$1`) : n;
  });
}

/* ----------------------------- PIÙ FILE INSIEME: ognuno resta separato ------------------------------ */
// una riga dell'elenco, con la sua barra di avanzamento e il suo stato
export function batchRow(name, sub, thumb) {
  const stEl = h('span', { class: 'muted small fr-st' }, 'In attesa'),
    bar = h('i');
  const subEl = h('div', { class: 'muted small fr-sub' }, sub || '');
  const el = h(
    'div',
    { class: 'filerow' },
    h('div', { class: 'fr-thumb' }, thumb || ic('file', 22)),
    h('div', { class: 'fr-info' }, h('div', { class: 'fr-name' }, name), subEl, h('div', { class: 'fr-prog' }, bar)),
    stEl,
  );
  const r = {
    name,
    el,
    stEl,
    subEl,
    bar,
    f: 0,
    reset() {
      r.f = 0;
      bar.style.width = '0%';
      stEl.textContent = 'In attesa';
      el.classList.remove('done', 'err', 'busy');
    },
    start(label = 'In corso…') {
      r.f = 0;
      bar.style.width = '0%';
      el.classList.remove('done', 'err');
      el.classList.add('busy');
      stEl.textContent = label;
    },
    prog(f, label) {
      if (f != null) {
        r.f = Math.min(0.99, Math.max(r.f, f));
        bar.style.width = Math.round(r.f * 100) + '%';
      }
      if (label) stEl.textContent = label.charAt(0).toUpperCase() + label.slice(1);
    },
    done(label = 'Fatto') {
      r.f = 1;
      bar.style.width = '100%';
      el.classList.remove('busy');
      el.classList.add('done');
      stEl.textContent = label;
    },
    fail(label = 'Errore') {
      r.f = 1;
      el.classList.remove('busy');
      el.classList.add('err');
      stEl.textContent = label;
    },
  };
  return r;
}

export const batchThumb = d => lazyThumb(d.pdfjs, 1, h('canvas'), 40, 52);

// quanti file insieme: dipende dai processori (sul telefono uno alla volta, per la memoria)
export const batchSlots = (n, heavy = true) => {
  if (heavy) return parallelSlots(n);
  const cores = navigator.hardwareConcurrency || 4;
  return Math.max(1, Math.min(n, IS_TOUCH ? 1 : Math.min(4, Math.max(2, cores >> 1))));
};

// elabora i file in K gruppi paralleli; un errore su un file non ferma gli altri
export async function batchPool(rows, K, job) {
  const results = new Array(rows.length).fill(null),
    errors = [];
  const update = () => {
    const done = rows.filter(r => r.el.classList.contains('done') || r.el.classList.contains('err')).length;
    const doing = rows.filter(r => r.el.classList.contains('busy'));
    Busy.set(
      rows.reduce((t, r) => t + r.f, 0) / rows.length,
      `${done} di ${rows.length} completati${doing.length ? ' · in corso: ' + doing.map(r => r.name).join(', ') : ''}`,
    );
  };
  let next = 0;
  const slot = async () => {
    const ctx = {};
    try {
      for (;;) {
        Busy.check();
        const i = next++;
        if (i >= rows.length) break;
        const r = rows[i];
        r.start();
        update();
        try {
          results[i] = await job(i, r, ctx, (f, label) => {
            r.prog(f, label);
            update();
          });
          if (r.el.classList.contains('busy')) r.done();
        } catch (e) {
          if (e?.cancel || Busy.cancelled) throw e;
          console.error(e);
          errors.push(`${r.name}: ${e.message || e}`);
          r.fail();
        }
        update();
        await tick();
      }
    } finally {
      try {
        await ctx.cleanup?.();
      } catch {}
    }
  };
  await Promise.all(Array.from({ length: K }, slot));
  return { results, errors };
}

export function batchMain(rows, title) {
  return h(
    'div',
    { class: 'ws-main' },
    h('div', { class: 'toolbar', style: { maxWidth: '820px', margin: '0 auto 16px' } }, h('div', { class: 'tb-title' }, title)),
    h(
      'div',
      { class: 'filelist' },
      rows.map(r => r.el),
    ),
  );
}

// apre i PDF (e le foto, ognuna come PDF a sé); i file illeggibili vengono segnalati e saltati
export async function batchOpenPdfs(files) {
  const docs = [];
  await withBusy('Apertura dei file…', async () => {
    for (const [i, f0] of files.entries()) {
      Busy.set(i / files.length, f0.name);
      try {
        const f = isImage(f0) ? await imagesToPdfFile([f0], stripExt(f0.name) + '.pdf') : f0;
        const d = await openPdf(f);
        if (d) docs.push(d);
        else {
          saltato(f0.name);
          toast(`${f0.name}: impossibile aprire il file`, 'error');
        }
      } catch (e) {
        saltato(f0.name);
        toast(`${f0.name}: ${e.message}`, 'error');
      }
    }
  });
  if (!docs.length) throw new Error('Nessun file leggibile');
  return docs;
}

export const batchNote = (n, errors, extra = []) =>
  [
    `${plural(n, 'file pronto', 'file pronti')}, ognuno separato: scaricali uno per uno o tutti insieme.`,
    ...extra,
    errors.length ? `Non elaborati: ${errors.join('; ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

async function startOcrMany(stage, files, { wordMode = false } = {}) {
  const docs = await batchOpenPdfs(files);
  if (docs.length === 1) return startOcr(stage, [docs[0].file], null, { wordMode });
  const st = {
    langs: new Set(['ita']),
    quality: 'acc',
    skipText: true,
    auto: true,
    clean: false,
    word: wordMode,
    wordImages: true,
    wordFont: 'auto',
    fix: true,
    overlap: 'behind',
    improve: true,
  };
  ricorda(wordMode ? 'word' : 'ocr', st, DA_RICORDARE);
  const rows = docs.map(d => batchRow(d.name, `${plural(d.numPages, 'pagina', 'pagine')} · ${fmtSize(d.size)}`, batchThumb(d)));
  const chips = h('div', { class: 'chips' });
  const drawChips = () =>
    chips.replaceChildren(
      ...OCR_LANGS.map(([k, l]) =>
        h(
          'button',
          {
            class: 'chip' + (st.langs.has(k) ? ' on' : ''),
            onclick: () => {
              st.langs.has(k) ? st.langs.size > 1 && st.langs.delete(k) : st.langs.add(k);
              drawChips();
            },
          },
          l,
        ),
      ),
    );
  drawChips();
  const totalPages = docs.reduce((t, d) => t + d.numPages, 0);
  workspace(
    stage,
    batchMain(rows, `${plural(docs.length, 'file', 'file')} · ${plural(totalPages, 'pagina', 'pagine')} in totale`),
    [
      h(
        'div',
        { class: 'hint ok' },
        wordMode
          ? 'Ogni file diventa un documento Word separato: li scarichi uno per uno o tutti insieme in uno ZIP.'
          : 'Ogni file resta separato: ottieni un PDF ricercabile per ciascuno, da scaricare uno per uno o tutti insieme in uno ZIP. Per farne un unico documento usa «Unisci PDF».',
      ),
      sec('Lingua dei documenti', chips),
      sec(
        'Precisione',
        seg(
          Object.entries(OCR_QUALITY).map(([k, v]) => [k, v.label]),
          st.quality,
          v => {
            st.quality = v;
          },
        ),
      ),
      advanced(
        wordMode ? 'word-n' : 'ocr-n',
        () =>
          [st.fix ? 'testo corretto' : 'senza correzioni', st.improve ? 'foto migliorate' : null, !wordMode && st.word ? 'anche Word' : null]
            .filter(Boolean)
            .join(' · '),
        sec(
          'Correzioni automatiche',
          checkbox('Correggi il testo letto (italiano)', st.fix, v => (st.fix = v)),
          checkbox('Raddrizza le pagine storte, ruotate o capovolte', st.auto, v => (st.auto = v)),
          checkbox(
            'Migliora foto e scansioni prima dell’OCR, se serve',
            st.improve,
            v => (st.improve = v),
            'Foto ritagliate e schiarite, bande nere e pagina accanto coperte di bianco: nei file ottenuti ci sono le pagine migliorate.',
          ),
          checkbox('Salva nel PDF le pagine pulite e raddrizzate', st.clean, v => (st.clean = v)),
        ),
        sec(
          'Pagine',
          checkbox('Salta le pagine che contengono già testo', st.skipText, v => (st.skipText = v)),
        ),
        wordMode
          ? null
          : sec(
              'Documento Word',
              checkbox('Crea anche un file Word (.docx) per ogni documento', st.word, v => (st.word = v)),
            ),
      ),
    ].filter(Boolean),
    [
      h(
        'button',
        { class: 'btn primary big btn-run', onclick: run },
        ic(wordMode ? 'textedit' : 'ocr', 18),
        wordMode ? `Converti ${docs.length} file in Word` : `Avvia OCR su ${docs.length} file`,
      ),
    ],
  );

  async function run() {
    const workers = [];
    rows.forEach(r => r.reset());
    await withBusy(
      'Riconoscimento del testo…',
      async () => {
        // ogni gruppo parallelo ha il suo motore OCR
        // i processori si dividono tra i file aperti insieme; dentro ogni file più pagine alla volta
        const S = parallelSlots(),
          K = batchSlots(docs.length),
          perDoc = Math.max(1, Math.floor(S / K));
        const { results, errors } = await batchPool(rows, K, async (i, r, ctx, prog) => {
          const res = await ocrDocument(docs[i], st, {
            wordMode,
            word: st.word,
            parallel: perDoc,
            getWorker: k => {
              ctx.w ||= [];
              if (!ctx.w[k]) {
                prog(null, 'Avvio del motore OCR…');
                ctx.w[k] = makeOcrWorker(st.langs, OCR_QUALITY[st.quality].dpi).then(w => {
                  workers.push(w);
                  return w;
                });
                ctx.cleanup = async () => {
                  for (const wp of ctx.w) {
                    try {
                      (await wp).terminate();
                    } catch {}
                  }
                };
              }
              return ctx.w[k];
            },
            progress: prog,
          });
          r.done(res.nothing ? 'Aveva già il testo' : 'Fatto');
          return res;
        });
        const outs = [];
        results.forEach((res, i) => {
          if (!res) return;
          const d = docs[i];
          if (res.nothing) {
            outs.push({ name: `${d.base}.pdf`, bytes: d.bytes, info: 'conteneva già il testo: lasciato invariato' });
            return;
          }
          if (!wordMode && res.bytes)
            outs.push({
              name: `${d.base}-ocr.pdf`,
              bytes: res.bytes,
              info: res.onlyWord ? '' : `${plural(res.todo.length, 'pagina riconosciuta', 'pagine riconosciute')}, ${res.words.toLocaleString('it-IT')} parole`,
            });
          if (res.docx) outs.push({ name: `${d.base}.docx`, bytes: res.docx, type: DOCX_TYPE, info: 'Documento Word modificabile' });
        });
        if (!outs.length) throw new Error(errors[0] || 'Nessun file elaborato');
        uniqueNames(outs.map(o => o.name)).forEach((n, i) => (outs[i].name = n));
        const fixedTot = results.reduce((t, r) => t + (r?.fixed || 0), 0),
          impTot = results.reduce((t, r) => t + (r?.improved?.length || 0), 0);
        showResult(outs, {
          title: wordMode ? 'Conversione in Word completata' : 'OCR completato',
          zipName: wordMode ? 'documenti-word.zip' : 'pdf-ricercabili.zip',
          // le pagine sostituite dal pre-trattamento (foto ritagliate e schiarite, bordi scuri coperti di bianco): va detto
          note: batchNote(outs.length, errors, [
            impTot
              ? `${plural(impTot, 'pagina migliorata', 'pagine migliorate')} prima del riconoscimento (foto ritagliate e ` +
                `schiarite, bordi scuri e pagina accanto coperti di bianco): nei file ottenuti ci sono le pagine migliorate.`
              : '',
            fixedTot ? `${plural(fixedTot, 'pagina raddrizzata', 'pagine raddrizzate')} automaticamente.` : '',
            pagineDaRifare(results, docs),
          ]),
        });
      },
      {
        cancellable: true,
        onCancel: () => {
          workers.forEach(w => {
            try {
              w.terminate();
            } catch {}
          });
        },
      },
    );
  }
}

/* ----------------------------- OSCURA (rettangoli dei caratteri, usati anche da Moduli) ------------------------------ */
export function itemCharBox(it, k0, k1, vp) {
  const [a, b, c, d, e, f] = it.transform;
  const len = it.str.length || 1;
  const n = Math.hypot(a, b) || 1;
  const ux = a / n,
    uy = b / n,
    vx = -uy,
    vy = ux;
  const fh = Math.hypot(c, d) || it.height || 10;
  const offs = charOffsets(it, it._fam);
  const s0 = it.width * (offs[k0] ?? k0 / len),
    s1 = it.width * (offs[k1] ?? k1 / len);
  const pts = [];
  for (const s of [s0, s1])
    for (const t of [-0.28 * fh, 0.95 * fh]) {
      const [x, y] = vp.convertToViewportPoint(e + ux * s + vx * t, f + uy * s + vy * t);
      pts.push([x, y]);
    }
  const xs = pts.map(p => p[0]),
    ys = pts.map(p => p[1]);
  const pad = 1.5;
  return { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + 2 * pad, h: Math.max(...ys) - Math.min(...ys) + 2 * pad };
}
