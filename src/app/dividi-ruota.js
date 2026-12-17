import { openPdf, parseRanges, sec, tick, workspace } from './attrezzi-pdf.js';
import { carica, checkbox, clamp, iconBtn, loadLib, plural, saveDoc, seg, setText, showResult, toast } from './avvio.js';
import { DocStruct } from './docstruct.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, degrees } from './librerie.js';
import { onLeave } from './navigazione.js';
import { pageCard } from './strumenti-pagine.js';
import STILE_DEL_MODULO from '../stile/moduli/app-dividi-ruota.css';
aggiungiStile(STILE_DEL_MODULO, 'app-dividi-ruota');
/* Strumenti di pagina: Dividi e Ruota */
/* ----------------------------- DIVIDI ------------------------------ */
export async function startSplit(stage, files, tool, opt = {}) {
  const { SplitAuto } = await carica('SplitAuto'); // «per documento»: tagli e nomi trovati leggendo le pagine
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  const st = {
    mode: opt.auto && N > 1 ? 'auto' : 'ranges',
    every: 1,
    ranges:
      N > 1
        ? [
            [1, Math.ceil(N / 2)],
            [Math.ceil(N / 2) + 1, N],
          ]
            .map(([a, b]) => (a === b ? String(a) : `${a}-${b}`))
            .join(', ')
        : '1',
    sel: new Set(),
    selMode: 'one',
    by: 'auto',
    byText: '',
    dropBlank: true,
    files: 2,
    counts: null,
  };
  if (N <= 1) st.mode = 'select';
  // «in N file»: quante pagine in ciascun file (parti uguali di base; l'ultimo prende il resto)
  const evenCounts = n => {
    n = clamp(n | 0, 1, N);
    const b = Math.floor(N / n),
      r = N % n;
    return Array.from({ length: n }, (_, k) => b + (k < r ? 1 : 0));
  };
  st.counts = evenCounts(st.files);
  // «per documento»: lettura delle pagine (una volta), tagli trovati da soli e corretti a mano, nomi dal contenuto
  const auto = { info: null, busy: false, prog: '', add: new Set(), del: new Set(), names: [] };
  async function readAuto() {
    if (auto.info || auto.busy) return;
    auto.busy = true;
    update();
    // il motore OCR arriva solo quando si leggono davvero le pagine (non all'apertura dello strumento)
    let makeOcrWorker;
    try {
      ({ makeOcrWorker } = await carica('makeOcrWorker'));
    } catch (e) {
      auto.busy = false;
      update();
      Errors.show(e);
      return;
    }
    let w = null;
    const getWorker = () => (w ||= makeOcrWorker(new Set(['ita']), 300));
    let alive = true;
    onLeave(() => {
      alive = false;
      w?.then(x => x.terminate()).catch(() => {});
    });
    try {
      auto.info = await SplitAuto.analyze(doc, {
        getWorker,
        alive: () => alive,
        onProg: (f, m) => {
          auto.prog = m;
          summary.textContent = m;
        },
      });
    } catch (e) {
      console.error(e);
      toast('Lettura delle pagine non riuscita: ' + e.message, 'error');
    } finally {
      auto.busy = false;
      w?.then(x => x.terminate()).catch(() => {});
      w = null;
    }
    if (alive) {
      drawOpts();
      update();
    }
  }
  function autoGroups() {
    const S = SplitAuto.starts(auto.info, { by: st.by, text: st.byText });
    for (let p = 2; p <= N; p++) {
      if (auto.add.has(p)) S[p - 1] = true;
      if (auto.del.has(p)) S[p - 1] = false;
    }
    const g = [];
    S.forEach((s, i) => {
      if (st.dropBlank && auto.info[i].blank) return;
      if (s || !g.length) g.push([]);
      g[g.length - 1].push(i + 1);
    });
    return g.filter(x => x.length);
  }
  const COLORS = ['#7C5CFC', '#1E88E5', '#0FA38F', '#F2711C', '#E5484D', '#A855F7', '#22A06B', '#D4A017', '#3E63DD', '#DB2777'];
  const cards = [];
  const grid = h('div', { class: 'cards' });
  for (let p = 1; p <= N; p++) {
    const c = pageCard(doc, p);
    c.tag = h('div', { class: 'group-tag' });
    c.el.append(c.tag);
    c.el.addEventListener('click', () => {
      if (st.mode === 'auto' && auto.info && p > 1) {
        const on = c.el.classList.contains('cut');
        if (on) {
          auto.add.delete(p);
          auto.del.add(p);
        } else {
          auto.del.delete(p);
          auto.add.add(p);
        }
        auto.names = [];
        update();
        drawNames();
        return;
      }
      if (st.mode !== 'select') return;
      st.sel.has(p) ? st.sel.delete(p) : st.sel.add(p);
      update();
    });
    cards.push(c);
    grid.append(c.el);
  }
  const err = h('div', { class: 'err-text' });
  const summary = h('div', { class: 'hint' });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: run }, ic('split', 18), 'Dividi PDF');
  const opts = h('div', { class: 'sec' });

  function groups() {
    if (st.mode === 'auto') {
      if (!auto.info) throw new Error(auto.busy ? auto.prog || 'Lettura delle pagine…' : 'Lettura delle pagine…');
      return autoGroups();
    }
    if (st.mode === 'each') return Array.from({ length: N }, (_, i) => [i + 1]);
    if (st.mode === 'every') {
      const n = Math.max(1, st.every | 0),
        g = [];
      for (let i = 1; i <= N; i += n) g.push(Array.from({ length: Math.min(n, N - i + 1) }, (_, k) => i + k));
      return g;
    }
    if (st.mode === 'ranges') return parseRanges(st.ranges, N);
    if (st.mode === 'files') {
      if (st.counts.some(c => !(c >= 1))) throw new Error('Ogni file deve avere almeno una pagina');
      const tot = st.counts.reduce((a, b) => a + b, 0);
      if (tot !== N)
        throw new Error(
          tot < N
            ? `Mancano ${plural(N - tot, 'pagina', 'pagine')}: il documento ne ha ${N}, i file ne contengono ${tot}.`
            : `Ci sono ${plural(tot - N, 'pagina', 'pagine')} in più: il documento ne ha ${N}, i file ne contengono ${tot}.`,
        );
      let at = 1;
      return st.counts.map(c => {
        const g = Array.from({ length: c }, (_, k) => at + k);
        at += c;
        return g;
      });
    }
    const s = [...st.sel].sort((a, b) => a - b);
    if (!s.length) throw new Error('Clicca sulle pagine da estrarre');
    return st.selMode === 'one' ? [s] : s.map(p => [p]);
  }
  function drawOpts() {
    const kids = [
      seg(
        [
          ...(N > 1
            ? [
                ['auto', 'Per documento'],
                ['files', 'In N file'],
              ]
            : []),
          ['ranges', 'Intervalli'],
          ['every', 'Ogni N'],
          ['each', 'Singole'],
          ['select', 'Scegli'],
        ],
        st.mode,
        v => {
          st.mode = v;
          drawOpts();
          update();
          if (v === 'auto') readAuto();
        },
      ),
    ];
    kids[0].classList.add('seg-wrap'); // (sei modalità: su due righe)
    if (st.mode === 'auto') {
      const txt = h('input', {
        class: 'input',
        value: st.byText,
        placeholder: 'es. FATTURA, Spett.le, CEDOLINO',
        oninput: () => {
          st.byText = txt.value;
          auto.names = [];
          update();
          drawNames();
        },
      });
      kids.push(
        h(
          'div',
          { class: 'muted small' },
          'Un PDF con tante fatture, cedolini o documenti diventa un file per ciascuno. Clicca tra due pagine (sulla miniatura) per aggiungere o togliere un taglio.',
        ),
        h(
          'label',
          { class: 'field' },
          'Dove comincia ogni documento',
          seg(
            [
              ['auto', 'Da solo'],
              ['num', 'Cambia il numero'],
              ['cf', 'Cambia il codice fiscale'],
              ['blank', 'Dopo una pagina bianca'],
              ['text', 'Dove c’è un testo'],
            ],
            st.by,
            v => {
              st.by = v;
              auto.add.clear();
              auto.del.clear();
              auto.names = [];
              drawOpts();
              update();
            },
          ),
        ),
        st.by === 'auto'
          ? h(
              'div',
              { class: 'muted small' },
              'Uso «Pagina 1 di N», il numero del documento, il codice fiscale di chi lo riceve e le pagine bianche di separazione.',
            )
          : null,
        st.by === 'text' ? h('label', { class: 'field' }, 'Testo in cima alla prima pagina di ogni documento', txt) : null,
        checkbox('Togli le pagine bianche di separazione', st.dropBlank, v => {
          st.dropBlank = v;
          auto.names = [];
          update();
          drawNames();
        }),
        namesBox,
      );
    } else if (st.mode === 'ranges') {
      const inp = h('input', {
        class: 'input split-ranges',
        value: st.ranges,
        placeholder: 'es. 1-3, 4-8, 9',
        oninput: () => {
          st.ranges = inp.value;
          update();
        },
      });
      kids.push(
        h('label', { class: 'field' }, 'Un file per ogni intervallo', inp),
        h('div', { class: 'muted small' }, 'Separa con la virgola. “8-” significa dalla pagina 8 alla fine.'),
      );
    } else if (st.mode === 'files') {
      const nIn = h('input', {
        class: 'input split-nfiles',
        type: 'number',
        min: 2,
        max: N,
        value: st.files,
        'aria-label': 'Numero di file',
        oninput: () => {
          const v = clamp(+nIn.value || 2, 1, N);
          if (v === st.files) return;
          st.files = v;
          st.counts = evenCounts(v);
          drawRows();
          update();
        },
      });
      const step = d => {
        st.files = clamp(st.files + d, 1, N);
        nIn.value = st.files;
        st.counts = evenCounts(st.files);
        drawRows();
        update();
      };
      const rows = h('div', { class: 'split-files' }),
        tot = h('div', { class: 'muted small split-tot' });
      const drawTot = () => {
        const t = st.counts.reduce((a, b) => a + b, 0);
        tot.textContent =
          t === N
            ? `Totale: ${N} pagine su ${N} ✓`
            : t < N
              ? `Totale: ${t} su ${N} — mancano ${plural(N - t, 'pagina', 'pagine')}`
              : `Totale: ${t} su ${N} — ${plural(t - N, 'pagina', 'pagine')} in più`;
        tot.classList.toggle('bad', t !== N);
      };
      const drawRows = () => {
        let at = 1;
        rows.replaceChildren(
          ...st.counts.map((c, k) => {
            const from = at,
              to = at + c - 1;
            at += Math.max(0, c);
            const inp = h('input', {
              class: 'input split-count',
              type: 'number',
              min: 1,
              max: N,
              value: c,
              'aria-label': `Pagine del file ${k + 1}`,
              onchange: () => {
                st.counts[k] = Math.max(1, Math.round(+inp.value || 1));
                // l'ultimo file prende il resto (se il resto è almeno una pagina)
                if (k < st.counts.length - 1) {
                  const rest = N - st.counts.slice(0, -1).reduce((a, b) => a + b, 0);
                  if (rest >= 1) st.counts[st.counts.length - 1] = rest;
                }
                drawRows();
                update();
              },
            });
            return h(
              'label',
              { class: 'split-file' },
              h('span', { class: 'sn-tag', style: { background: COLORS[k % COLORS.length] } }),
              h('span', { class: 'sf-n' }, `File ${k + 1}`),
              inp,
              h('span', { class: 'muted small sf-r' }, c >= 1 && to <= N ? (c === 1 ? `p. ${from}` : `p. ${from}–${to}`) : '—'),
            );
          }),
        );
        drawTot();
      };
      drawRows();
      kids.push(
        h(
          'label',
          { class: 'field' },
          'Quanti file',
          h(
            'div',
            { class: 'row', style: { gap: '6px', alignItems: 'center' } },
            h('button', { class: 'btn sm', 'aria-label': 'Un file in meno', onclick: () => step(-1) }, '−'),
            nIn,
            h('button', { class: 'btn sm', 'aria-label': 'Un file in più', onclick: () => step(1) }, '+'),
          ),
        ),
        h('div', { class: 'muted small' }, 'Quante pagine in ciascun file, nell’ordine. Cambiando un file, l’ultimo prende le pagine che restano.'),
        rows,
        tot,
        h(
          'button',
          {
            class: 'btn sm ghost',
            onclick: () => {
              st.counts = evenCounts(st.files);
              drawRows();
              update();
            },
          },
          'Parti uguali',
        ),
      );
    } else if (st.mode === 'every') {
      const inp = h('input', {
        class: 'input',
        type: 'number',
        min: 1,
        max: N,
        value: st.every,
        oninput: () => {
          st.every = clamp(+inp.value || 1, 1, N);
          update();
        },
      });
      kids.push(h('label', { class: 'field' }, 'Numero di pagine per file', inp));
    } else if (st.mode === 'each') {
      kids.push(h('div', { class: 'muted small' }, `Verranno creati ${N} file, uno per pagina.`));
    } else {
      kids.push(
        h('div', { class: 'muted small' }, 'Clicca sulle miniature per scegliere le pagine.'),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                for (let p = 1; p <= N; p++) st.sel.add(p);
                update();
              },
            },
            'Tutte',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                st.sel.clear();
                update();
              },
            },
            'Nessuna',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                for (let p = 1; p <= N; p++) st.sel.has(p) ? st.sel.delete(p) : st.sel.add(p);
                update();
              },
            },
            'Inverti',
          ),
        ),
        seg(
          [
            ['one', 'Un unico PDF'],
            ['many', 'Un PDF per pagina'],
          ],
          st.selMode,
          v => {
            st.selMode = v;
            update();
          },
        ),
      );
    }
    opts.replaceChildren(h('div', { class: 'sec-t' }, 'Modalità'), ...kids);
  }
  const namesBox = h('div', { class: 'split-names' });
  function drawNames() {
    if (st.mode !== 'auto' || !auto.info) {
      namesBox.replaceChildren();
      return;
    }
    let g;
    try {
      g = groups();
    } catch {
      return;
    }
    if (auto.names.length !== g.length) auto.names = g.map((grp, k) => SplitAuto.nameOf(auto.info, grp, doc.base, k));
    namesBox.replaceChildren(
      h('div', { class: 'sec-t' }, `Nomi dei file (${g.length})`),
      ...g.slice(0, 60).map((grp, k) =>
        h(
          'label',
          { class: 'split-name' },
          h('span', { class: 'sn-tag', style: { background: COLORS[k % COLORS.length] } }),
          h('span', { class: 'muted small sn-p' }, grp.length === 1 ? `p. ${grp[0]}` : `p. ${grp[0]}–${grp[grp.length - 1]}`),
          h('input', {
            class: 'input',
            value: auto.names[k],
            'aria-label': `Nome del file ${k + 1}`,
            oninput: e => {
              auto.names[k] = e.target.value;
            },
          }),
        ),
      ),
      g.length > 60 ? h('div', { class: 'muted small' }, `… e altri ${g.length - 60} file con il nome dal contenuto.`) : null,
    );
  }
  function update() {
    let g = null;
    try {
      g = groups();
      err.textContent = '';
    } catch (e) {
      err.textContent = e.message;
    }
    const owner = new Map();
    (g || []).forEach((grp, gi) => grp.forEach(p => owner.has(p) || owner.set(p, gi)));
    cards.forEach((c, i) => {
      const p = i + 1,
        gi = owner.get(p);
      c.el.classList.toggle('selectable', st.mode === 'select');
      c.el.classList.toggle('sel', st.mode === 'select' && st.sel.has(p));
      c.el.classList.toggle('dim', g != null && gi == null && st.mode !== 'select');
      c.tag.style.background = gi != null && st.mode !== 'select' ? COLORS[gi % COLORS.length] : 'transparent';
      c.tag.title = gi != null ? `File ${gi + 1}` : '';
      c.el.classList.toggle('cut', st.mode === 'auto' && !!g && i > 0 && gi != null && owner.get(p - 1) !== gi);
      c.el.classList.toggle('auto-pick', st.mode === 'auto' && !!auto.info && p > 1);
    });
    if (st.mode === 'auto' && auto.info && !namesBox.childElementCount) drawNames();
    runBtn.disabled = !g;
    summary.textContent = g
      ? g.length === 1
        ? `Verrà creato 1 file con ${plural(g[0].length, 'pagina', 'pagine')}.`
        : `Verranno creati ${g.length} file, scaricabili insieme in un archivio ZIP.`
      : 'Correggi le impostazioni per continuare.';
  }
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h(
        'div',
        { class: 'toolbar' },
        h('div', { class: 'tb-title' }, `${doc.name} · ${plural(N, 'pagina', 'pagine')}`),
        h('span', { class: 'muted small' }, 'Il colore sotto ogni pagina indica il file in cui finirà'),
      ),
      grid,
    ),
    [opts, err, summary],
    [runBtn],
  );
  drawOpts();
  update();
  if (st.mode === 'auto') readAuto();

  async function run() {
    let g;
    try {
      g = groups();
    } catch (e) {
      return toast(e.message, 'error');
    }
    if (st.mode === 'auto') {
      const seen = new Map();
      auto.names = auto.names.map(n => {
        const k = n.toLowerCase();
        const c = seen.get(k) || 0;
        seen.set(k, c + 1);
        return c ? `${n} (${c + 1})` : n;
      });
    }
    await withBusy(
      'Divisione in corso…',
      async () => {
        const src = await loadLib(doc.bytes);
        const outs = [];
        for (const [i, grp] of g.entries()) {
          Busy.set(i / g.length, `File ${i + 1} di ${g.length}`);
          const out = await PDFDocument.create();
          (
            await out.copyPages(
              src,
              grp.map(p => p - 1),
            )
          ).forEach(p => out.addPage(p));
          DocStruct.carry(out, [
            {
              src,
              map: k => {
                const j = grp.indexOf(k + 1);
                return j >= 0 ? j : undefined;
              },
            },
          ]); // segnalibri delle sue pagine e allegati
          const label =
            grp.length === 1
              ? `pagina-${grp[0]}`
              : grp.every((p, k) => k === 0 || p === grp[k - 1] + 1)
                ? `pagine-${grp[0]}-${grp[grp.length - 1]}`
                : `pagine-estratte`;
          const nm = st.mode === 'auto' && auto.names[i] ? auto.names[i].replace(/[\\/:*?"<>|]+/g, '-').trim() : `${doc.base}-${label}`;
          outs.push({ name: `${nm || doc.base + '-' + (i + 1)}.pdf`, bytes: await saveDoc(out), info: plural(grp.length, 'pagina', 'pagine') });
          await tick();
        }
        showResult(outs, {
          zipName: `${doc.base}-diviso.zip`,
          ...(st.mode === 'auto' ? { note: `${plural(outs.length, 'documento separato', 'documenti separati')}, con il nome preso dal contenuto.` } : {}),
        });
      },
      { job: true },
    );
  }
}

/* ----------------------------- RUOTA ------------------------------- */
export async function startRotate(stage, files) {
  const doc = await withBusy('Apertura del documento…', () => openPdf(files[0]));
  if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
  const N = doc.numPages;
  const rot = new Array(N).fill(0),
    sel = new Set();
  const cards = [];
  const grid = h('div', { class: 'cards' });
  const info = h('div', { class: 'muted small' });
  function applyCss(i) {
    const c = cards[i],
      d = rot[i];
    let k = 1;
    if (d % 180 && c.canvas.width) {
      const cw = parseFloat(c.canvas.style.width) || 1,
        ch = parseFloat(c.canvas.style.height) || 1;
      const bw = c.thumb.clientWidth - 16,
        bh = c.thumb.clientHeight - 16;
      k = Math.min(1, bw / ch, bh / cw) / Math.min(1, bw / cw, bh / ch);
    }
    c.canvas.style.transform = `rotate(${d}deg) scale(${k})`;
    c.badge.hidden = !(((d % 360) + 360) % 360);
    c.badge.textContent = (((d % 360) + 360) % 360) + '°';
  }
  const turn = (i, delta) => {
    rot[i] += delta;
    applyCss(i);
    refresh();
  };
  for (let i = 0; i < N; i++) {
    const c = pageCard(doc, i + 1);
    Object.defineProperty(c.el, '_rot', { get: () => rot[i] }); // l'anteprima grande la mostra girata come la miniatura
    c.badge = h('span', { class: 'badge', hidden: true });
    c.el.prepend(c.badge);
    c.el.classList.add('selectable');
    c.el.append(
      h(
        'div',
        { class: 'card-acts' },
        iconBtn('rotl', 'Ruota a sinistra', e => {
          e.stopPropagation();
          turn(i, -90);
        }),
        iconBtn('rotate', 'Ruota a destra', e => {
          e.stopPropagation();
          turn(i, 90);
        }),
      ),
    );
    c.el.addEventListener('click', () => {
      sel.has(i) ? sel.delete(i) : sel.add(i);
      c.el.classList.toggle('sel', sel.has(i));
      refresh();
    });
    new MutationObserver(() => applyCss(i)).observe(c.canvas, { attributes: true, attributeFilter: ['width'] });
    cards.push(c);
    grid.append(c.el);
  }
  const targets = () => (sel.size ? [...sel] : rot.map((_, i) => i));
  function refresh() {
    const changed = rot.filter(r => ((r % 360) + 360) % 360).length;
    info.textContent =
      (sel.size ? `${plural(sel.size, 'pagina selezionata', 'pagine selezionate')}. ` : 'Nessuna selezione: i pulsanti agiscono su tutte le pagine. ') +
      (changed ? `${plural(changed, 'pagina ruotata', 'pagine ruotate')}.` : '');
    allL.lastChild.textContent = sel.size ? 'Selezionate a sinistra' : 'Tutte a sinistra';
    allR.lastChild.textContent = sel.size ? 'Selezionate a destra' : 'Tutte a destra';
  }
  /* verso automatico: pagine capovolte o di lato, trovate da sole e raddrizzate con un clic */
  const det = new Array(N).fill(null);
  const autoMsg = h('div', {}, 'Controllo del verso di ogni pagina…');
  const autoBar = h('i'),
    autoProg = h('div', { class: 'bar', style: { marginTop: '8px', height: '6px' } }, autoBar);
  const fixBtn = h(
    'button',
    { class: 'btn primary', hidden: true, style: { marginTop: '10px', width: '100%' }, onclick: () => fixAll() },
    ic('rotate', 18),
    h('span', {}, ''),
  );
  const autoBox = h('div', { class: 'hint auto-rot' }, autoMsg, autoProg, fixBtn);
  const found = () => det.map((d, i) => (d?.sure && d.rot ? i : -1)).filter(i => i >= 0);
  const kindOf = d => (d.rot === 180 ? 'capovolta' : 'di lato');
  function markCard(i) {
    const d = det[i],
      c = cards[i];
    c.flag?.remove();
    c.flag = null;
    if (d?.sure && d.rot) {
      c.flag = h('span', { class: 'rot-flag' }, ic('rotate', 12), kindOf(d));
      c.el.append(c.flag);
    }
  }
  function fixAll() {
    const f = found();
    if (!f.length) return;
    f.forEach(i => {
      rot[i] = det[i].rot;
      applyCss(i);
      if (cards[i].flag) {
        cards[i].flag.replaceChildren(ic('check', 12), 'raddrizzata');
        cards[i].flag.classList.add('done');
      }
    });
    refresh();
    run();
  }
  let alive = true;
  const orientWorkers = [];
  onLeave(() => {
    alive = false;
    orientWorkers.forEach(w => w.then(x => x.terminate()).catch(() => {}));
  });
  (async () => {
    // il riconoscimento del verso (motore OCR) arriva con il controllo, non con l'apertura dello strumento
    let PageOrient, makeOcrWorker, batchSlots;
    try {
      ({ PageOrient, makeOcrWorker, batchSlots } = await carica('PageOrient', 'makeOcrWorker', 'batchSlots'));
    } catch (e) {
      console.warn('verso delle pagine', e);
      autoBox.remove();
      return;
    }
    let next = 0,
      done = 0;
    const slot = async () => {
      let wp = null;
      const getW = () => {
        if (!wp) {
          wp = makeOcrWorker(new Set(['ita']), PageOrient.DPI);
          orientWorkers.push(wp);
        }
        return wp;
      };
      for (;;) {
        if (!alive) return;
        const i = next++;
        if (i >= N) return;
        try {
          det[i] = await PageOrient.detect(doc.pdfjs, i + 1, getW);
        } catch (e) {
          console.warn('verso pagina', i + 1, e);
          det[i] = { rot: 0, sure: false, how: 'errore' };
        }
        done++;
        if (!alive) return;
        autoBar.style.width = Math.round((done / N) * 100) + '%';
        setText(autoMsg, `Controllo del verso di ogni pagina… ${done} di ${N}`);
        markCard(i);
      }
    };
    await Promise.all(Array.from({ length: batchSlots(N) }, slot));
    for (const w of orientWorkers.splice(0)) w.then(x => x.terminate()).catch(() => {});
    if (!alive) return;
    autoProg.remove();
    const f = found(),
      unsure = det.map((d, i) => (d && !d.sure ? i + 1 : 0)).filter(Boolean);
    const list = (arr, max = 8) => arr.slice(0, max).join(', ') + (arr.length > max ? '…' : '');
    if (f.length) {
      const cap = f.filter(i => det[i].rot === 180),
        side = f.filter(i => det[i].rot !== 180);
      autoBox.classList.add('warn');
      autoMsg.replaceChildren(
        h(
          'b',
          {},
          [
            cap.length ? plural(cap.length, 'pagina capovolta', 'pagine capovolte') : '',
            side.length ? plural(side.length, 'pagina di lato', 'pagine di lato') : '',
          ]
            .filter(Boolean)
            .join(' e '),
        ),
        ` (${f.length === 1 ? 'pagina' : 'pagine'} ${list(f.map(i => i + 1))}).`,
      );
      fixBtn.lastChild.textContent = f.length === N ? 'Raddrizza tutte le pagine' : `Raddrizza ${f.length === 1 ? 'la pagina' : 'le ' + f.length + ' pagine'}`;
      fixBtn.hidden = false;
    } else {
      autoBox.classList.add('ok');
      autoMsg.textContent = N === 1 ? 'La pagina è già nel verso giusto.' : 'Tutte le pagine sono già nel verso giusto.';
    }
    const noEngine = unsure.length && unsure.every(n => /errore|nessuno/.test(det[n - 1].how));
    if (unsure.length)
      autoBox.append(
        h(
          'div',
          { class: 'muted small', style: { marginTop: '6px' } },
          `${unsure.length === 1 ? 'Pagina' : 'Pagine'} ${list(unsure)}: ${noEngine ? 'scansioni da leggere con il motore OCR, che non si è avviato (la prima volta serve internet)' : 'poco testo leggibile, verso non verificabile'}. ${unsure.length === 1 ? 'Controllala' : 'Controllale'} a occhio.`,
        ),
      );
    stage.dataset.orient = 'done';
  })();
  const allL = h(
    'button',
    {
      class: 'btn',
      onclick: () => {
        targets().forEach(i => {
          rot[i] -= 90;
          applyCss(i);
        });
        refresh();
      },
    },
    ic('rotl', 18),
    h('span', {}, ''),
  );
  const allR = h(
    'button',
    {
      class: 'btn',
      onclick: () => {
        targets().forEach(i => {
          rot[i] += 90;
          applyCss(i);
        });
        refresh();
      },
    },
    ic('rotate', 18),
    h('span', {}, ''),
  );
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h('div', { class: 'toolbar' }, h('div', { class: 'tb-title' }, 'Clicca le pagine per selezionarle, oppure usa le frecce su ciascuna')),
      grid,
    ),
    [
      sec('Raddrizza in automatico', autoBox),
      sec('Ruota', allL, allR, info),
      sec(
        'Selezione',
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                for (let i = 0; i < N; i++) sel.add(i);
                syncSel();
              },
            },
            'Tutte',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                for (let i = 0; i < N; i += 2) sel.add(i);
                syncSel();
              },
            },
            'Dispari',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                for (let i = 1; i < N; i += 2) sel.add(i);
                syncSel();
              },
            },
            'Pari',
          ),
          h(
            'button',
            {
              class: 'btn sm',
              onclick: () => {
                sel.clear();
                syncSel();
              },
            },
            'Nessuna',
          ),
        ),
      ),
      h(
        'button',
        {
          class: 'btn',
          onclick: () => {
            rot.fill(0);
            cards.forEach((_, i) => applyCss(i));
            refresh();
          },
        },
        ic('reset', 16),
        'Ripristina rotazioni',
      ),
    ],
    [h('button', { class: 'btn primary big btn-run', onclick: run }, ic('check', 18), 'Applica la rotazione')],
  );
  function syncSel() {
    cards.forEach((c, i) => c.el.classList.toggle('sel', sel.has(i)));
    refresh();
  }
  refresh();
  Flow.trackTool(() => rot.map(r => ((r % 360) + 360) % 360).join(','), {
    restore: s => {
      s.split(',').forEach((v, i) => {
        if (i < N) rot[i] = +v || 0;
      });
      cards.forEach((_, i) => applyCss(i));
      refresh();
    },
  });

  async function run() {
    if (!rot.some(r => r % 360)) return toast('Non hai ancora ruotato nessuna pagina', 'error');
    await withBusy(
      'Rotazione in corso…',
      async () => {
        const pdf = await loadLib(doc.bytes);
        pdf.getPages().forEach((p, i) => {
          if (rot[i] % 360) p.setRotation(degrees((((p.getRotation().angle + rot[i]) % 360) + 360) % 360));
        });
        showResult([{ name: `${doc.base}-ruotato.pdf`, bytes: await saveDoc(pdf) }]);
      },
      { job: true },
    );
  }
}
