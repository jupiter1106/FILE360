import { openPdf, parseRanges, sec, testoDaByte, workspace } from '../app/attrezzi-pdf.js';
import { checkbox, closeAllModals, copyText, isImage, modal, plural, seg, showResult, stripExt, toast } from '../app/avvio.js';
import { Errors } from '../app/errori.js';
import { XlsxOut } from '../app/excel.js';
import { aggiungiStile, h, ic } from '../app/fondamenta.js';
import { imagesToPdfFile } from '../app/immagini.js';
import { withBusy } from '../app/lavori.js';
import { JSZip } from '../app/librerie.js';
import { handoff, onLeave } from '../app/navigazione.js';
import { makeOcrWorker } from '../app/ocr-motore.js';
import { batchRow } from '../app/ocr-strumento.js';
import { XC } from './dati.js';
import { DocRead } from './letture.js';
import STILE_DEL_MODULO from '../stile/moduli/pro-conta-parole.css';
aggiungiStile(STILE_DEL_MODULO, 'pro-conta-parole');
/* Conteggio parole e caratteri */
/* ---------- parole e caratteri (anche per le altre funzioni: Modifica, Word, Tesi) ---------- */
export const WordStats = (() => {
  const STOP = new Set(
    (
      'il lo la i gli le un uno una di a da in con su per tra fra e ed o od ma che non si ci ne è del della dello dei degli ' +
      'delle al allo alla ai agli alle dal dalla dai dalle nel nella nei nelle sul sulla sui sulle col come anche più se sono ' +
      'essere ha hanno questo questa questi queste quello quella era the of and to in is for on that with as by be at an are or this'
    ).split(' '),
  );
  const WORD = /[\p{L}\p{N}]+(?:[’'.\-][\p{L}\p{N}]+)*/gu;
  function of(text, { top = 15 } = {}) {
    text = String(text || '')
      .replace(/­/g, '')
      .replace(/\r\n?/g, '\n');
    const words = text.match(WORD) || [];
    const chars = [...text.replace(/\n/g, '')].length,
      noSpace = [...text.replace(/\s/g, '')].length;
    const sentences = (text.match(/[^.!?…]+[.!?…]+(\s|$)/g) || []).length || (words.length ? 1 : 0);
    const paragraphs = text.split(/\n\s*\n|\n(?=\s*[A-ZÀ-Ý•\-–\d])/).filter(p => p.trim()).length;
    const freq = new Map();
    for (const w of words) {
      const k = w.toLowerCase();
      if (k.length < 3 || STOP.has(k) || /^\d+$/.test(k)) continue;
      freq.set(k, (freq.get(k) || 0) + 1);
    }
    const unique = new Set(words.map(w => w.toLowerCase())).size;
    return {
      words: words.length,
      chars,
      noSpace,
      sentences,
      paragraphs,
      unique,
      cartelle: chars / 1800, // cartella editoriale: 1.800 battute spazi inclusi
      readMin: words.length / 200,
      speakMin: words.length / 130,
      avgWord: words.length ? noSpace / words.length : 0,
      avgSentence: sentences ? words.length / sentences : 0,
      top: [...freq].sort((a, b) => b[1] - a[1]).slice(0, top),
    };
  }
  const n = v => Math.round(v).toLocaleString('it-IT', { useGrouping: 'always' });
  const mins = m => (m < 1 ? 'meno di 1 minuto' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`);
  // riga breve per barre e risultati: «1.234 parole · 7.890 caratteri»
  const short = s => `${n(s.words)} ${s.words === 1 ? 'parola' : 'parole'} · ${n(s.chars)} caratteri`;
  return { of, n, mins, short };
})();

/* ---------- conta parole e caratteri: PDF (anche scansioni), Word, ODT, testo, foto; o un testo incollato ---------- */
export const TextOf = (() => {
  const xmlText = (xml, para, run) => {
    const d = new DOMParser().parseFromString(xml, 'application/xml');
    return [...d.getElementsByTagName(para)].map(p => [...p.getElementsByTagName(run)].map(t => t.textContent).join('')).join('\n');
  };
  // intestazioni e piè di pagina ripetuti (stessa riga in cima o in fondo a metà delle pagine o più) e numeri di pagina
  function stripRepeated(pages) {
    if (pages.length < 3) return pages.map(p => ({ ...p, body: p.text }));
    const norm = s => s.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase(),
      cnt = new Map();
    const edge = p => {
      const L = p.text.split('\n').filter(x => x.trim());
      return [...L.slice(0, 2), ...L.slice(-2)];
    };
    pages.forEach(p => new Set(edge(p).map(norm)).forEach(k => cnt.set(k, (cnt.get(k) || 0) + 1)));
    const rep = new Set([...cnt].filter(([k, n]) => n >= pages.length / 2 && k.length < 120).map(([k]) => k));
    return pages.map(p => {
      const L = p.text.split('\n');
      const e = new Set(edge(p).map(norm));
      return {
        ...p,
        body: L.filter(x => !(e.has(norm(x)) && rep.has(norm(x))) && !/^\s*(pag(ina|\.)?\s*)?\d{1,4}(\s*(di|\/)\s*\d{1,4})?\s*$/i.test(x)).join('\n'),
      };
    });
  }
  async function fromFile(f, { getWorker = null, onProg = () => {}, alive = () => true } = {}) {
    const name = f.name || 'testo';
    const zip = async () => {
      try {
        return await JSZip.loadAsync(await f.arrayBuffer());
      } catch {
        throw new Error(
          `«${name}» non si apre come documento ${(name.split('.').pop() || '').toUpperCase()}: il file è danneggiato o non è davvero di quel tipo.`,
        );
      }
    };
    if (/\.docx$/i.test(name)) {
      const z = await zip();
      const doc = await z.file('word/document.xml')?.async('string');
      const fn = await z.file('word/footnotes.xml')?.async('string');
      return { name, kind: 'Word', pages: [{ p: 1, text: doc ? xmlText(doc, 'w:p', 'w:t') : '' }], notes: fn ? xmlText(fn, 'w:p', 'w:t') : '' };
    }
    if (/\.odt$/i.test(name)) {
      const z = await zip();
      const c = await z.file('content.xml')?.async('string');
      const d = c ? new DOMParser().parseFromString(c, 'application/xml') : null;
      return {
        name,
        kind: 'ODT',
        pages: [{ p: 1, text: d ? [...d.getElementsByTagName('text:p'), ...d.getElementsByTagName('text:h')].map(x => x.textContent).join('\n') : '' }],
      };
    }
    if (/\.(txt|md|csv|rtf)$/i.test(name) || /^text\//.test(f.type))
      return { name, kind: 'Testo', pages: [{ p: 1, text: testoDaByte(new Uint8Array(await f.arrayBuffer()), name) }] };
    const pdfFile = isImage(f) ? await imagesToPdfFile([f], stripExt(name) + '.pdf') : f;
    const doc = await openPdf(pdfFile);
    if (!doc) throw new Error('File non leggibile');
    const pg = await DocRead.pages(doc, { getWorker, alive, onPage: (p, ocr) => onProg(p / doc.numPages, ocr ? `Pagina ${p}: lettura della scansione…` : '') });
    return {
      name,
      kind: isImage(f) ? 'Foto' : 'PDF',
      pages: pg.map(x => ({ p: x.p, text: x.lines.map(L => L.cells.map(c => c.text).join(' ')).join('\n'), ocr: x.ocr })),
    };
  }
  return { fromFile, stripRepeated };
})();

export function statsCards(s, { pages = null } = {}) {
  const n = WordStats.n,
    c = (v, l, sub) => h('div', { class: 'wc-card' }, h('b', {}, v), h('span', {}, l), sub ? h('small', {}, sub) : null);
  return h(
    'div',
    { class: 'wc-cards' },
    c(n(s.words), s.words === 1 ? 'parola' : 'parole', s.unique ? `${n(s.unique)} diverse` : ''),
    c(n(s.chars), 'caratteri', 'spazi inclusi (battute)'),
    c(n(s.noSpace), 'caratteri', 'senza spazi'),
    c(s.cartelle.toLocaleString('it-IT', { maximumFractionDigits: 1 }), 'cartelle', 'editoriali da 1.800 battute'),
    c(
      n(s.sentences),
      s.sentences === 1 ? 'frase' : 'frasi',
      s.avgSentence ? `${s.avgSentence.toLocaleString('it-IT', { maximumFractionDigits: 1 })} parole per frase` : '',
    ),
    c(n(s.paragraphs), s.paragraphs === 1 ? 'paragrafo' : 'paragrafi', pages ? plural(pages, 'pagina', 'pagine') : ''),
    c(WordStats.mins(s.readMin), 'lettura', 'a 200 parole al minuto'),
    c(WordStats.mins(s.speakMin), 'a voce', 'a 130 parole al minuto'),
  );
}

// dalla barra del documento: le parole della versione attuale, in un attimo
export async function quickCount(bytes, name) {
  const r = await withBusy('Conteggio delle parole…', () => TextOf.fromFile(new File([bytes], name, { type: 'application/pdf' })));
  if (!r) return;
  const pages = TextOf.stripRepeated(r.pages),
    s = WordStats.of(pages.map(p => p.body).join('\n\n'));
  const scans = r.pages.filter(p => !p.text.trim()).length;
  modal(
    [
      h('h3', {}, 'Parole e caratteri'),
      h('p', { class: 'muted small' }, `${name} · ${plural(r.pages.length, 'pagina', 'pagine')} · senza intestazioni e numeri di pagina ripetuti`),
      statsCards(s, { pages: r.pages.length }),
      scans
        ? h(
            'div',
            { class: 'dr-check info' },
            ic('info', 16),
            h('span', {}, `${plural(scans, 'pagina è una scansione', 'pagine sono scansioni')}: per contarle apri «Conta parole», che le legge con l’OCR.`),
          )
        : null,
      h(
        'div',
        { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px', gap: '8px' } },
        h(
          'button',
          {
            class: 'btn',
            onclick: () =>
              copyText(
                `${WordStats.n(s.words)} parole · ${WordStats.n(s.chars)} caratteri spazi inclusi · ${WordStats.n(s.noSpace)} senza spazi · ${s.cartelle.toLocaleString('it-IT', { maximumFractionDigits: 1 })} cartelle`,
              ),
          },
          ic('copy', 16),
          'Copia',
        ),
        h(
          'button',
          {
            class: 'btn primary',
            onclick: () => {
              closeAllModals();
              handoff('conta', [new File([bytes], name, { type: 'application/pdf' })]);
            },
          },
          ic('count', 16),
          'Dettagli pagina per pagina',
        ),
      ),
    ],
    { width: 640 },
  );
}

export async function startConta(stage, files) {
  const st = { strip: true, from: '', limit: '', unit: 'chars' };
  try {
    Object.assign(st, JSON.parse(localStorage.getItem('file360.conta') || '{}'), { from: '' });
  } catch {}
  const save = () => {
    try {
      localStorage.setItem('file360.conta', JSON.stringify({ strip: st.strip, limit: st.limit, unit: st.unit }));
    } catch {}
  };
  const main = h('div', { class: 'ws-main wc-main', tabindex: '0', role: 'region', 'aria-label': 'Conteggio delle parole' }),
    side = h('div', { class: 'stack' });
  const docs = [];
  const limitBox = () => {
    const inp = h('input', {
      class: 'input',
      inputmode: 'numeric',
      placeholder: 'es. 2000',
      value: st.limit,
      oninput: () => {
        st.limit = inp.value.replace(/\D/g, '');
        save();
        draw();
      },
    });
    return sec(
      'Limite da rispettare',
      h(
        'div',
        { class: 'row wc-lim' },
        inp,
        seg(
          [
            ['chars', 'caratteri'],
            ['words', 'parole'],
          ],
          st.unit,
          v => {
            st.unit = v;
            save();
            draw();
          },
        ),
      ),
      h('div', { class: 'muted small' }, 'Per articoli, abstract, domande e compiti con un massimo di battute o di parole.'),
    );
  };
  const limitBar = s => {
    const L = +st.limit;
    if (!L) return null;
    const v = st.unit === 'words' ? s.words : s.chars,
      f = v / L,
      over = v - L;
    return h(
      'div',
      { class: 'wc-limit' + (f > 1 ? ' over' : '') },
      h('div', { class: 'wc-bar' }, h('i', { style: { width: Math.min(100, f * 100) + '%' } })),
      h(
        'span',
        {},
        over > 0
          ? `${WordStats.n(over)} ${st.unit === 'words' ? 'parole' : 'caratteri'} oltre il limite di ${WordStats.n(L)}`
          : `${WordStats.n(-over)} ${st.unit === 'words' ? 'parole' : 'caratteri'} ancora disponibili su ${WordStats.n(L)}`,
      ),
    );
  };
  let draw = () => {};
  if (!files.length) {
    // testo incollato o scritto: conto dal vivo
    const ta = h('textarea', {
      class: 'input wc-ta',
      placeholder: 'Incolla o scrivi qui il testo: il conteggio si aggiorna mentre scrivi.',
      oninput: () => draw(),
    });
    const out = h('div', {});
    draw = () => {
      const s = WordStats.of(ta.value);
      out.replaceChildren(
        ...[
          limitBar(s),
          statsCards(s),
          s.top.length
            ? h(
                'div',
                { class: 'wc-top' },
                h('div', { class: 'sec-t' }, 'Parole più usate'),
                h(
                  'div',
                  { class: 'chips' },
                  s.top.map(([w, n]) => h('span', { class: 'chip' }, w, h('b', {}, String(n)))),
                ),
              )
            : null,
        ].filter(Boolean),
      );
    };
    main.append(ta, out);
    workspace(stage, main, [limitBox(), h('div', { class: 'hint' }, 'Il testo resta su questo dispositivo: non viene salvato né inviato.')], []);
    draw();
    ta.focus();
    return;
  }
  const rows = files.map(f => batchRow(f.name, '', ic('file', 22)));
  if (files.length > 1)
    main.append(
      h(
        'div',
        { class: 'filelist kd-files' },
        rows.map(r => r.el),
      ),
    );
  const box = h('div', { class: 'wc-box' });
  main.append(box);
  const failed = []; // (errori di lettura, per file)
  let open = 0;
  rows.forEach((r, i) =>
    r.el.addEventListener('click', () => {
      open = i;
      draw();
    }),
  );
  draw = () => {
    rows.forEach((r, i) => r.el.classList.toggle('sel', i === open && files.length > 1));
    const ready = docs.filter(Boolean);
    // nessun file leggibile: il perché (file vuoto, rotto, non PDF…), non una rotellina che gira per sempre
    if (!ready.length && failed.filter(Boolean).length === files.length) {
      const e = failed.find(Boolean),
        info = typeof Errors !== 'undefined' ? Errors.explain(e, { file: files[0] }) : { title: 'File non leggibile', text: String(e?.message || e) };
      box.replaceChildren(h('div', { class: 'hint warn wc-err', role: 'alert' }, h('b', {}, info.title), h('div', {}, info.text)));
      return;
    }
    if (!ready.length) {
      box.replaceChildren(h('div', { class: 'dr-wait muted small' }, h('span', { class: 'spinner' }), 'Lettura dei file…'));
      return;
    }
    const d = docs[open] || ready[0];
    const pages = st.strip ? TextOf.stripRepeated(d.pages) : d.pages.map(p => ({ ...p, body: p.text }));
    const range = st.from ? new Set(parseRanges(st.from, pages.length).flat()) : null;
    const use = range ? pages.filter(p => range.has(p.p)) : pages,
      s = WordStats.of(use.map(p => p.body).join('\n\n'));
    const tot =
      ready.length > 1
        ? WordStats.of(
            ready.map(x => (st.strip ? TextOf.stripRepeated(x.pages) : x.pages.map(p => ({ body: p.text }))).map(p => p.body).join('\n\n')).join('\n\n'),
          )
        : null;
    const per = use.length > 1 ? use.map(p => ({ p: p.p, s: WordStats.of(p.body) })) : [];
    const maxW = Math.max(1, ...per.map(x => x.s.words));
    box.replaceChildren(
      ...[
        h(
          'div',
          { class: 'dr-h' },
          h('b', {}, d.name),
          h('span', { class: 'chip-s' }, d.kind),
          range ? h('span', { class: 'muted small' }, `pagine ${st.from}`) : null,
          d.pages.some(p => p.ocr) ? h('span', { class: 'muted small' }, 'scansioni lette con l’OCR') : null,
        ),
        limitBar(s),
        statsCards(s, { pages: use.length > 1 || d.kind === 'PDF' ? use.length : null }),
        d.notes ? h('div', { class: 'muted small' }, `Note a piè di pagina (non comprese): ${WordStats.short(WordStats.of(d.notes))}.`) : null,
        tot
          ? h(
              'div',
              { class: 'dr-check ok' },
              ic('layers', 16),
              h(
                'span',
                {},
                `Tutti i ${ready.length} file insieme: ${WordStats.short(tot)} · ${tot.cartelle.toLocaleString('it-IT', { maximumFractionDigits: 1 })} cartelle.`,
              ),
            )
          : null,
        per.length
          ? h(
              'div',
              { class: 'wc-pages' },
              h('div', { class: 'sec-t' }, 'Pagina per pagina'),
              h(
                'div',
                { class: 'wc-bars' },
                per.map(x =>
                  h(
                    'div',
                    { class: 'wc-pb', title: `Pagina ${x.p}: ${WordStats.short(x.s)}` },
                    h('i', { style: { height: Math.max(2, (x.s.words / maxW) * 100) + '%' } }),
                    h('span', {}, String(x.p)),
                  ),
                ),
              ),
            )
          : null,
        s.top.length
          ? h(
              'div',
              { class: 'wc-top' },
              h('div', { class: 'sec-t' }, 'Parole più usate'),
              h(
                'div',
                { class: 'chips' },
                s.top.map(([w, n]) => h('span', { class: 'chip' }, w, h('b', {}, String(n)))),
              ),
            )
          : null,
      ].filter(Boolean),
    );
    btns.forEach(b => (b.disabled = false));
    lastStats = { d, s, per, tot };
  };
  let lastStats = null;
  const rangeIn = h('input', {
    class: 'input',
    placeholder: 'tutte (es. 3-12)',
    oninput: () => {
      st.from = rangeIn.value;
      draw();
    },
  });
  const btns = [
    h(
      'button',
      {
        class: 'btn',
        disabled: true,
        onclick: () => {
          const s = lastStats?.s;
          if (s)
            copyText(
              `${WordStats.n(s.words)} parole · ${WordStats.n(s.chars)} caratteri spazi inclusi · ${WordStats.n(s.noSpace)} senza spazi · ${s.cartelle.toLocaleString('it-IT', { maximumFractionDigits: 1 })} cartelle`,
            );
        },
      },
      ic('copy', 16),
      'Copia il riepilogo',
    ),
  ];
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('table', 18), 'Scarica il resoconto in Excel');
  workspace(
    stage,
    main,
    [
      sec('Pagine da contare', rangeIn, h('div', { class: 'muted small' }, 'Per esempio solo i capitoli, senza frontespizio, indice e bibliografia.')),
      sec(
        '',
        checkbox('Escludi intestazioni, piè di pagina e numeri di pagina ripetuti', st.strip, v => {
          st.strip = v;
          save();
          draw();
        }),
      ),
      limitBox(),
      ...btns,
    ],
    [runBtn],
  );
  draw();
  let w = null;
  const getWorker = () => (w ||= makeOcrWorker(new Set(['ita']), 300));
  let alive = true;
  onLeave(() => {
    alive = false;
    w?.then(x => x.terminate()).catch(() => {});
  });
  let readDone;
  const reading = new Promise(res => {
    readDone = res;
  }); // (chi avvia prima della fine aspetta la lettura)
  for (const [i, f] of files.entries()) {
    const r = rows[i];
    r.start('Lettura…');
    try {
      docs[i] = await TextOf.fromFile(f, { getWorker, alive: () => alive, onProg: (x, m) => r.prog(x, m) });
      const s = WordStats.of(docs[i].pages.map(p => p.text).join('\n'));
      r.subEl.textContent = WordStats.short(s);
      r.done();
    } catch (e) {
      console.error(e);
      failed[i] = e;
      r.fail('Non leggibile');
    }
    if (!alive) return;
    draw();
  }
  readDone();
  async function run() {
    if (files.some((f, i) => !docs[i] && !failed[i])) {
      const ok = await withBusy('Lettura dei file in corso: il conteggio parte appena è finita…', () => reading.then(() => true));
      if (!ok) return;
    }
    const ready = docs.map((d, i) => d && { d, f: files[i] }).filter(Boolean);
    if (!ready.length) return toast(failed.some(Boolean) ? 'Nessun file leggibile da contare' : 'Attendi: sto ancora leggendo i file', 'error');
    await withBusy(
      'Preparazione del resoconto…',
      async () => {
        const { H, S, N } = XC,
          row = (label, s) => [
            S(label),
            N(s.words, '#,##0'),
            N(s.chars, '#,##0'),
            N(s.noSpace, '#,##0'),
            N(s.cartelle, '0.0'),
            N(s.sentences, '#,##0'),
            N(s.paragraphs, '#,##0'),
            N(Math.round(s.readMin), '0'),
          ];
        const head = ['File', 'Parole', 'Caratteri (spazi inclusi)', 'Caratteri senza spazi', 'Cartelle', 'Frasi', 'Paragrafi', 'Minuti di lettura'].map(H);
        const sum = [
          head,
          ...ready.map(({ d }) =>
            row(d.name, WordStats.of((st.strip ? TextOf.stripRepeated(d.pages) : d.pages.map(p => ({ body: p.text }))).map(p => p.body).join('\n\n'))),
          ),
        ];
        const pg = [
          ['File', 'Pagina', 'Parole', 'Caratteri (spazi inclusi)', 'Caratteri senza spazi'].map(H),
          ...ready.flatMap(({ d }) =>
            (st.strip ? TextOf.stripRepeated(d.pages) : d.pages.map(p => ({ ...p, body: p.text }))).map(p => {
              const s = WordStats.of(p.body);
              return [S(d.name), N(p.p, '0'), N(s.words, '#,##0'), N(s.chars, '#,##0'), N(s.noSpace, '#,##0')];
            }),
          ),
        ];
        const top = lastStats?.s.top || [];
        const bytes = await XlsxOut.build(
          [
            { name: 'Riepilogo', rows: sum, widths: [34, 10, 14, 14, 9, 9, 10, 10], freeze: 1 },
            { name: 'Per pagina', rows: pg, widths: [34, 8, 10, 14, 14], freeze: 1 },
            { name: 'Parole più usate', rows: [[H('Parola'), H('Volte')], ...top.map(([w, n]) => [S(w), N(n, '0')])], widths: [24, 8] },
          ],
          { title: 'Conteggio parole' },
        );
        showResult(
          [
            {
              name: (ready.length > 1 ? 'Conteggio parole' : stripExt(ready[0].d.name) + ' - conteggio parole') + '.xlsx',
              bytes,
              type: XlsxOut.MIME,
              info: 'Riepilogo, pagina per pagina, parole più usate',
            },
          ],
          { title: 'Resoconto pronto', primary: 0 },
        );
      },
      { job: true },
    );
  }
}
