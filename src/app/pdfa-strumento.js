import { openPdf, sec, workspace } from './attrezzi-pdf.js';
import { checkbox, fmtSize, lazyThumb, plural, seg, showResult, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { pdfDocument } from './librerie.js';
import { handoff } from './navigazione.js';
import { PDFA, pdfaYield } from './pdfa-conversione.js';
import { PDFACheck } from './pdfa-verifica.js';
import { ricorda } from './scelte-ricordate.js';
import { Report } from './tipo-documento.js';
import STILE_DEL_MODULO from '../stile/moduli/app-pdfa-strumento.css';
aggiungiStile(STILE_DEL_MODULO, 'app-pdfa-strumento');
/* PDF/A: profili, esito e strumento di conversione */
const PDFA_PROFILES = [
  ['1b', 'PDF/A-1b'],
  ['1a', 'PDF/A-1a'],
  ['2b', 'PDF/A-2b'],
  ['2u', 'PDF/A-2u'],
  ['2a', 'PDF/A-2a'],
  ['3b', 'PDF/A-3b'],
  ['3u', 'PDF/A-3u'],
  ['3a', 'PDF/A-3a'],
];

const pdfaProfileLabel = r => `${r.profile} (ISO 19005-${r.part}, livello ${r.level})`;

/* conversione verificata: un file già conforme non si tocca; dopo la conversione il risultato si verifica con le regole
   della norma e le pagine ancora segnalate si ricostruiscono (poi, se serve, tutto il documento) */
export async function pdfaMake(bytes, pdfjs, opts = {}) {
  const part = opts.part || 1;
  if (opts.keepValid !== false && opts.mode !== 'rebuild') {
    const pre = opts.pre || (await PDFACheck.check(bytes, { part, level: 'B', yield: pdfaYield }));
    if (pre.valid) return { bytes, already: true, check: pre, report: { native: [], rebuilt: [] }, rounds: 0 };
  }
  // caratteri standard non incorporati: si incorporano quelli con le stesse misure (la pagina resta testo, non immagine)
  // (livelli in PDF/A-1 e immagini JPEG 2000: sistemati prima, la pagina resta testo vero)
  if (opts.mode !== 'rebuild') {
    try {
      const e = await PDFA.prepare(bytes, pdfjs, part);
      if (e.n) {
        bytes = e.bytes;
        pdfjs = await pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
      }
    } catch (e) {
      console.warn('preparazione PDF/A', e);
    }
  }
  const force = new Set();
  let mode = opts.mode || 'auto',
    out = null,
    chk = null,
    rounds = 0;
  for (; rounds < 4; rounds++) {
    opts.onRound?.(rounds);
    const an = await PDFA.analyze(bytes, part);
    out = await PDFA.convert(bytes, pdfjs, an, { ...opts, part, mode, force });
    chk = await PDFACheck.check(out.bytes, { part, level: 'B', yield: pdfaYield });
    if (chk.valid || mode === 'rebuild') break;
    const done = new Set(out.report.rebuilt.map(r => r.page - 1));
    const more = [...new Set(chk.issues.flatMap(i => i.pages || []))].map(p => p - 1).filter(p => p >= 0 && !done.has(p));
    if (more.length) more.forEach(p => force.add(p));
    else mode = 'rebuild'; // problemi del documento nel suo insieme: ogni pagina diventa immagine con testo ricercabile
  }
  return { bytes: out.bytes, report: out.report, check: chk, rounds: rounds + 1, fullRebuild: mode === 'rebuild' };
}

// l'esito della verifica di un file, con i problemi raggruppati per area
function pdfaVerdict(r, { open = false, compact = false } = {}) {
  if (!r) return h('div', { class: 'muted small' }, 'verifica…');
  if (r.fatal) return h('div', { class: 'pa-v bad' }, h('div', { class: 'pa-v-h' }, ic('x', 16), h('b', {}, 'Non verificabile: '), r.fatal));
  const n = r.issues.length;
  const head = h(
    'div',
    { class: 'pa-v-h' },
    ic(r.valid ? 'check' : 'x', 16),
    h('b', {}, r.valid ? `Conforme a ${r.profile}` : `Non conforme a ${r.profile}`),
    r.valid ? null : h('span', {}, ` · ${plural(n, 'problema', 'problemi')}`),
  );
  const decl = h(
    'div',
    { class: 'muted small' },
    r.declared
      ? `Il file dichiara di essere ${r.declared}` + (r.declared === r.profile ? '' : `; verificato come ${r.profile}`)
      : 'Il file non dichiara di essere un PDF/A',
  );
  if (r.valid || (compact && !n)) return h('div', { class: 'pa-v ' + (r.valid ? 'ok' : 'bad') }, head, decl);
  const groups = new Map();
  r.issues.forEach(i => {
    if (!groups.has(i.catLabel)) groups.set(i.catLabel, []);
    groups.get(i.catLabel).push(i);
  });
  const pagesTxt = ps => (!ps.length ? '' : ps.length > 8 ? `p. ${ps.slice(0, 8).join(', ')} e altre ${ps.length - 8}` : `p. ${ps.join(', ')}`);
  const list = h(
    'div',
    { class: 'pa-issues' },
    [...groups].map(([cat, items]) =>
      h(
        'div',
        { class: 'pa-grp' },
        h('div', { class: 'pa-grp-t' }, cat),
        h(
          'ul',
          {},
          items.map(i =>
            h(
              'li',
              {},
              h('span', {}, i.text),
              h(
                'span',
                { class: 'muted small' },
                [pagesTxt(i.pages), i.details.length ? i.details.slice(0, 2).join(' · ') : '', `ISO 19005-${r.part} § ${i.clause}`].filter(Boolean).join(' — '),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  const det = h('details', { class: 'pa-det', open: open || undefined }, h('summary', {}, 'Cosa non va'), list);
  return h('div', { class: 'pa-v bad' }, head, decl, det);
}

function pdfaReportBlocks(items) {
  const blocks = [];
  for (const { name, pages, r } of items) {
    blocks.push({ h: name });
    if (r.fatal) {
      blocks.push({ box: r.fatal, tone: 'bad' });
      continue;
    }
    blocks.push({
      kv: [
        ['Profilo verificato', pdfaProfileLabel(r)],
        ['Dichiarato nel file', r.declared || 'nessuna dichiarazione PDF/A'],
        ['Pagine', String(pages ?? r.pages)],
        ['Esito', r.valid ? 'Conforme' : `Non conforme: ${plural(r.issues.length, 'problema', 'problemi')}`],
      ],
    });
    if (r.valid) blocks.push({ box: `Il file rispetta le regole di ${r.profile}.`, tone: 'ok' });
    else
      blocks.push({
        table: {
          head: ['Area', 'Problema', 'Dove', 'Clausola'],
          widths: [0.17, 0.5, 0.18, 0.15],
          rows: r.issues.map(i => [
            i.catLabel,
            i.text + (i.details.length ? ` (${i.details.slice(0, 2).join('; ')})` : ''),
            i.pages.length ? 'p. ' + (i.pages.length > 12 ? i.pages.slice(0, 12).join(', ') + '…' : i.pages.join(', ')) : 'documento',
            i.clause,
          ]),
          marks: r.issues.map(() => 'del'),
        },
      });
  }
  blocks.push({
    p: 'Controlli secondo la norma ISO 19005 (PDF/A), con le regole dei profili di validazione di veraPDF, verificati sulla sua suite di prova.',
    muted: true,
  });
  return blocks;
}

export async function startPdfa(stage, files, tool, { verify = false } = {}) {
  const docs = [];
  await withBusy(
    'Apertura dei file…',
    async () => {
      for (const [i, f] of files.entries()) {
        Busy.set(i / files.length, f.name);
        try {
          docs.push(await openPdf(f));
        } catch (e) {
          Errors.show(e, { file: f, skipped: files.length > 1 });
        }
      }
    },
    { apre: true },
  );
  if (!docs.length) throw new Error('Nessun PDF valido');
  const cambio = verify ? null : Flow.daCambiare('pdfa');
  const st = { part: 1, mode: 'auto', dpi: 200, keepValid: true, as: 'auto', out: { pdf: true, docx: false } };
  if (!verify) ricorda('pdfa', st, ['part', 'mode', 'dpi', 'keepValid'], { fermo: !!cambio });
  if (cambio) Object.assign(st, { part: cambio.parte || 1 }, cambio.opz);
  const analyses = new Map(),
    checks = new Map();
  const list = h('div', { class: 'filelist' });
  const keyOf = (part, level) => part + level;
  let gen = 0;
  // verifica (asincrona, un file alla volta, senza bloccare la pagina)
  async function verifyDoc(d, part, level) {
    const k = keyOf(part || 'auto', level || ''),
      m = checks.get(d) || new Map();
    checks.set(d, m);
    if (m.has(k)) return m.get(k);
    const r = await PDFACheck.check(d.bytes, { part, level, yield: pdfaYield });
    m.set(k, r);
    return r;
  }
  const asOpts = () => {
    if (st.as === 'auto') return {};
    return { part: +st.as[0], level: st.as[1].toUpperCase() };
  };
  async function analyzeAll() {
    const g = ++gen;
    draw();
    for (const d of docs) {
      if (g !== gen) return;
      try {
        if (verify) {
          const o = asOpts();
          await verifyDoc(d, o.part, o.level);
        } else {
          // l'analisi si fa sul file come lo prepara la conversione (caratteri standard incorporati, campi nella pagina)
          d._prep ||= {};
          const prepOf = part =>
            (d._prep[part] ||= PDFA.prepare(d.bytes, d.pdfjs, part)
              .then(e => e.bytes)
              .catch(() => d.bytes));
          analyses.set(d, await PDFA.analyze(await prepOf(st.part), st.part));
          // con PDF/A-1b: quante pagine resterebbero testo vero con PDF/A-2b (trasparenze ammesse)
          if (st.part === 1) {
            const a2 = await PDFA.analyze(await prepOf(2), 2);
            d._bad2 = a2.pages ? a2.pages.filter(p => p.reasons.length).length : null;
          }
          await verifyDoc(d, st.part, 'B');
          const c = d._claim === undefined ? (d._claim = PDFACheck.claim(d.bytes)) : d._claim;
          if (c && !(c.part === st.part)) await verifyDoc(d, null, null);
        }
      } catch (e) {
        console.warn(e);
      }
      if (g === gen) draw();
      await pdfaYield();
    }
  }
  const resOf = (d, part, level) => checks.get(d)?.get(keyOf(part || 'auto', level || ''));
  function draw() {
    const pending = docs.some(d => (verify ? !resOf(d, asOpts().part, asOpts().level) : !analyses.get(d)));
    list.replaceChildren(
      ...(pending && !docs.some(d => checks.get(d)?.size)
        ? [h('div', { class: 'hint' }, verify ? 'Verifica della conformità in corso…' : 'Analisi della conformità in corso…')]
        : []),
      ...docs.map(d => (verify ? rowVerify(d) : rowConvert(d))),
    );
  }
  const thumb = d => h('div', { class: 'fr-thumb' }, lazyThumb(d.pdfjs, 1, h('canvas'), 40, 52));
  function rowVerify(d) {
    const o = asOpts(),
      r = resOf(d, o.part, o.level);
    const conv = r && !r.valid ? h('button', { class: 'btn sm', onclick: () => handoff('pdfa', [d.file]) }, ic('pdfa', 16), 'Converti in PDF/A') : null;
    return h(
      'div',
      { class: 'filerow pa-row' },
      thumb(d),
      h(
        'div',
        { class: 'fr-info' },
        h('div', { class: 'fr-name' }, d.name),
        h('div', { class: 'muted small' }, `${plural(d.numPages, 'pagina', 'pagine')} · ${fmtSize(d.size)}`),
        pdfaVerdict(r, { open: docs.length === 1 }),
      ),
      conv,
    );
  }
  function rowConvert(d) {
    const a = analyses.get(d),
      target = resOf(d, st.part, 'B'),
      c = d._claim === undefined ? (d._claim = PDFACheck.claim(d.bytes)) : d._claim,
      own = c && c.part !== st.part ? resOf(d, null, null) : null;
    const bad = a && a.pages ? a.pages.map((p, i) => ({ i: i + 1, r: p.reasons })).filter(x => x.r.length) : null;
    const reasons = bad ? [...new Set(bad.flatMap(x => x.r))] : [];
    const W = (txt, tone) => h('span', { class: 'small', style: { color: `var(--${tone})`, fontWeight: 650 } }, txt);
    let status;
    if (!a) status = h('span', { class: 'muted small' }, 'analisi…');
    else if (target?.valid && st.keepValid && st.mode !== 'rebuild')
      status = h(
        'div',
        { class: 'pa-v ok' },
        h('div', { class: 'pa-v-h' }, ic('check', 16), h('b', {}, `Già PDF/A-${st.part}b valido`), h('span', {}, ': resta com’è')),
      );
    else {
      const parts = [];
      if (c) {
        const v = own || target;
        parts.push(
          h(
            'div',
            { class: 'small pa-claim' },
            v && !v.valid
              ? W(
                  `Dichiara di essere PDF/A-${c.part}${c.level.toLowerCase()} ma non è conforme (${plural(v.issues.length, 'problema', 'problemi')}): lo sistemo`,
                  'warn',
                )
              : W(`Già PDF/A-${c.part}${c.level.toLowerCase()} valido: lo converto in PDF/A-${st.part}b`, 'ok'),
          ),
        );
      }
      if (st.mode === 'rebuild') parts.push(W(`Tutte le ${d.numPages} pagine verranno ricostruite`, 'warn'));
      else if (!a.pages) parts.push(W('Documento protetto o danneggiato: tutte le pagine verranno ricostruite', 'warn'));
      else if (!bad.length) parts.push(W('Tutte le pagine sono convertibili mantenendo testo e grafica originali', 'ok'));
      else {
        parts.push(
          h(
            'div',
            { class: 'small' },
            W(`${plural(bad.length, 'pagina', 'pagine')} su ${d.numPages} da ricostruire come immagine`, 'warn'),
            h('span', { class: 'muted' }, ` (${bad.length <= 12 ? 'p. ' + bad.map(x => x.i).join(', ') + ' — ' : ''}${reasons.join('; ')})`),
          ),
        );
        // PDF/A-2b eviterebbe di trasformarle in immagini: lo si propone (non si cambia da soli: certi portali vogliono l'1b)
        const saved = st.part === 1 && d._bad2 != null ? bad.length - d._bad2 : 0;
        if (saved > 0)
          parts.push(
            h(
              'div',
              { class: 'small pa-alt' },
              h(
                'span',
                {},
                `Con PDF/A-2b ${saved === bad.length ? (bad.length === 1 ? 'questa pagina resta' : 'queste pagine restano') : `${plural(saved, 'pagina resta', 'pagine restano')}`} ` +
                  `testo vero, non immagine. `,
              ),
              h('button', { class: 'linkbtn', onclick: () => partSeg.querySelectorAll('button')[1]?.click() }, 'Usa PDF/A-2b'),
            ),
          );
      }
      if (c && own && !own.valid) parts.push(pdfaVerdict(own));
      status = h('div', {}, ...parts);
    }
    return h(
      'div',
      { class: 'pa-doc' },
      h(
        'div',
        { class: 'filerow' },
        thumb(d),
        h(
          'div',
          { class: 'fr-info' },
          h('div', { class: 'fr-name' }, d.name),
          h('div', { class: 'muted small' }, `${plural(d.numPages, 'pagina', 'pagine')} · ${fmtSize(d.size)}`),
          status,
        ),
      ),
      pageGrid(d, a),
    );
  }
  // pagina per pagina: cosa succede a ciascuna (resta con testo e grafica originali o diventa un'immagine con testo ricercabile) e perché
  function pageGrid(d, a) {
    if (!a || docs.length > 3) return null;
    const keep = !(target => target?.valid && st.keepValid && st.mode !== 'rebuild')(resOf(d, st.part, 'B'));
    if (!keep) return null;
    const MAX = 60,
      n = Math.min(d.numPages, MAX);
    const cells = [];
    for (let i = 1; i <= n; i++) {
      const r = st.mode === 'rebuild' || !a.pages ? ['ricostruzione richiesta'] : a.pages[i - 1]?.reasons || [];
      const ok = !r.length;
      cells.push(
        h(
          'div',
          {
            class: 'pa-pg ' + (ok ? 'ok' : 'warn'),
            title: ok ? `Pagina ${i}: testo e grafica originali` : `Pagina ${i}: ricostruita come immagine con testo ricercabile — ${r.join('; ')}`,
          },
          h('div', { class: 'pa-pg-im' }, lazyThumb(d.pdfjs, i, h('canvas'), 96, 124)),
          h('div', { class: 'pa-pg-n' }, h('b', {}, String(i)), h('span', {}, ok ? 'originale' : 'ricostruita')),
        ),
      );
    }
    return h(
      'div',
      { class: 'pa-pages', role: 'list', 'aria-label': `Pagine di ${d.name}` },
      ...cells.map(c => (c.setAttribute('role', 'listitem'), c)),
      d.numPages > MAX ? h('div', { class: 'pa-more muted small' }, `e altre ${d.numPages - MAX} pagine`) : null,
    );
  }

  if (verify) {
    const sel = h(
      'select',
      {
        class: 'input',
        onchange: () => {
          st.as = sel.value;
          analyzeAll();
        },
      },
      h('option', { value: 'auto' }, 'Quello dichiarato nel file'),
      ...PDFA_PROFILES.map(([v, l]) => h('option', { value: v }, l)),
    );
    workspace(
      stage,
      h(
        'div',
        { class: 'ws-main' },
        h(
          'div',
          { class: 'toolbar', style: { maxWidth: '820px', margin: '0 auto 16px' } },
          h('div', { class: 'tb-title' }, docs.length > 1 ? `Verifica di ${docs.length} file` : 'Verifica PDF/A'),
        ),
        list,
      ),
      [
        sec(
          'Verifica come',
          sel,
          h(
            'div',
            { class: 'muted small' },
            'Di solito si verifica il profilo che il file dichiara nei suoi metadati. Se il file non dichiara nulla si ' +
              'verifica PDF/A-1b, il più richiesto da PEC, Agenzia delle Entrate e processo telematico.',
          ),
        ),
        sec(
          'Cosa ottenere',
          checkbox('Rapporto in PDF', st.out.pdf, v => (st.out.pdf = v)),
          checkbox('Rapporto in Word', st.out.docx, v => (st.out.docx = v)),
        ),
        h(
          'div',
          { class: 'hint' },
          'Si controllano struttura del file, font incorporati, colori, trasparenze, metadati, annotazioni, azioni e allegati con le regole della norma ISO 19005, parte per parte.',
        ),
      ],
      [h('button', { class: 'btn primary big btn-run', onclick: report }, ic('check', 18), 'Scarica il rapporto')],
    );
    analyzeAll();
    async function report() {
      if (!st.out.pdf && !st.out.docx) return toast('Scegli almeno un formato del rapporto', 'error');
      await withBusy('Verifica…', async () => {
        const items = [];
        for (const [k, d] of docs.entries()) {
          Busy.set(k / docs.length, d.name);
          const o = asOpts();
          items.push({ name: d.name, pages: d.numPages, r: await verifyDoc(d, o.part, o.level) });
        }
        const ok = items.filter(x => x.r.valid).length;
        const title = docs.length === 1 ? `Verifica PDF/A: ${docs[0].name}` : `Verifica PDF/A di ${docs.length} file`;
        const sub = `${new Date().toLocaleDateString('it-IT')} · ${docs.length === 1 ? (ok ? 'conforme' : 'non conforme') : `${ok} conformi su ${docs.length}`}`;
        const blocks = pdfaReportBlocks(items),
          base = docs.length === 1 ? `${docs[0].base} - verifica PDF-A` : 'Verifica PDF-A';
        const outs = [];
        if (st.out.pdf)
          outs.push({ name: base + '.pdf', bytes: await Report.pdf({ title, subtitle: sub, blocks, label: 'Verifica PDF/A' }), info: 'Rapporto' });
        if (st.out.docx) outs.push({ name: base + '.docx', bytes: await Report.docx({ title, subtitle: sub, blocks }), type: Report.DOCX, info: 'Rapporto' });
        showResult(outs, {
          title: 'Rapporto di verifica pronto',
          zipName: base + '.zip',
          note:
            docs.length === 1
              ? ok
                ? `Il file è conforme a ${items[0].r.profile}.`
                : `Il file non è conforme a ${items[0].r.profile}: ${plural(items[0].r.issues.length, 'problema', 'problemi')}.`
              : `${ok} conformi su ${docs.length}.`,
        });
      });
    }
    return;
  }

  const partSeg = seg(
    [
      [1, 'PDF/A-1b'],
      [2, 'PDF/A-2b'],
    ],
    st.part,
    v => {
      st.part = v;
      analyzeAll();
    },
  );
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h('div', { class: 'toolbar', style: { maxWidth: '820px', margin: '0 auto 16px' } }, h('div', { class: 'tb-title' }, 'Verifica di conformità per pagina')),
      list,
    ),
    [
      sec(
        'Standard',
        partSeg,
        h(
          'div',
          { class: 'muted small' },
          'PDF/A-1b è il formato più accettato dai portali della PA (Agenzia delle Entrate, ComUnica, PCT). PDF/A-2b è più recente e ammesso per la conservazione.',
        ),
      ),
      sec(
        'Modalità',
        seg(
          [
            ['auto', 'Automatica'],
            ['rebuild', 'Ricostruisci tutto'],
          ],
          st.mode,
          v => {
            st.mode = v;
            draw();
          },
        ),
        h(
          'div',
          { class: 'muted small' },
          'Automatica conserva testo e grafica originali delle pagine conformi e ricostruisce solo le altre. ' +
            '«Ricostruisci tutto» trasforma ogni pagina in immagine con testo ricercabile: massima compatibilità, file più pesanti.',
        ),
      ),
      sec(
        'Qualità delle pagine ricostruite',
        seg(
          [
            [150, '150 dpi'],
            [200, '200 dpi'],
            [300, '300 dpi'],
          ],
          st.dpi,
          v => (st.dpi = v),
        ),
      ),
      sec(
        'File già PDF/A',
        checkbox(
          'Lascia com’è chi è già conforme',
          st.keepValid,
          v => {
            st.keepValid = v;
            draw();
          },
          'Un file che rispetta già lo standard scelto non viene toccato: resta identico all’originale.',
        ),
      ),
      h(
        'div',
        { class: 'hint' },
        'Ogni file prodotto viene verificato con le regole della norma ISO 19005: se qualcosa non torna, le pagine coinvolte vengono ricostruite e il file si verifica di nuovo.',
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('pdfa', 18), 'Converti in PDF/A')],
  );
  analyzeAll();

  async function run() {
    await withBusy(
      'Conversione in PDF/A…',
      async () => {
        const outs = [];
        const notes = [];
        let kept = 0;
        for (const [k, d] of docs.entries()) {
          const pre = st.keepValid && st.mode !== 'rebuild' ? resOf(d, st.part, 'B') || (await verifyDoc(d, st.part, 'B')) : null;
          const r = await pdfaMake(d.bytes, d.pdfjs, {
            part: st.part,
            mode: st.mode,
            dpi: st.dpi,
            quality: st.dpi >= 300 ? 0.88 : 0.85,
            keepValid: st.keepValid,
            pre,
            check: () => Busy.check(),
            onProgress: (f, m) => Busy.set((k + f) / docs.length, `${d.name} — ${m}`),
            onRound: n => {
              if (n) Busy.set(null, `${d.name} — verifica e correzione`);
            },
          });
          if (r.already) {
            kept++;
            outs.push({ name: d.name, bytes: d.bytes, info: `già PDF/A-${st.part}b valido: non modificato` });
            continue;
          }
          const rb = r.report.rebuilt.length;
          const ver = r.check.valid
            ? `verificato: conforme a PDF/A-${st.part}b`
            : `verifica: ${plural(r.check.issues.length, 'problema residuo', 'problemi residui')}`;
          outs.push({
            name: `${d.base}-PDFA-${st.part}b.pdf`,
            bytes: r.bytes,
            info: `${rb ? `${plural(rb, 'pagina ricostruita', 'pagine ricostruite')} su ${d.numPages}` : 'testo e grafica originali conservati'} · ${ver}`,
          });
          if (rb && st.mode === 'auto') notes.push(`${d.name}: ricostruite p. ${r.report.rebuilt.map(x => x.page).join(', ')}`);
          if (!r.check.valid) notes.push(`${d.name}: ${r.check.issues.map(i => i.text.toLowerCase()).join('; ')}`);
        }
        const allOk = outs.every(o => !/residu/.test(o.info));
        outs[0].passo = { fai: 'pdfa', parte: st.part, opz: { mode: st.mode, dpi: st.dpi, keepValid: st.keepValid } };
        showResult(outs, {
          title: outs.length > 1 ? 'PDF/A pronti' : 'PDF/A pronto',
          zipName: 'pdfa.zip',
          note:
            (allOk
              ? `Conforme a PDF/A-${st.part}b (ISO 19005-${st.part}): ogni file è stato verificato.`
              : `Alcuni file non superano la verifica di PDF/A-${st.part}b.`) +
            (kept
              ? ` ${plural(kept, 'file era', 'file erano')} già conform${kept > 1 ? 'i' : 'e'} e ${kept > 1 ? 'sono rimasti' : 'è rimasto'} com’era.`
              : '') +
            (notes.length ? ' ' + notes.join(' · ') : ''),
        });
      },
      { cancellable: true },
    );
  }
}
