import { Apri } from '../apri.js';
import { Moduli, Stato, clamp, download, fmtSize, loadLib, modal, plural, saveDoc, stampa, stripExt, toast, toastActions } from '../avvio.js';
import { BAR, Preview, attivo, changed, contaParole, listeners, takesPdf } from '../documento-attivo.js';
import { applyPending, closeDoc, cur, dirty, go, many, markClean, push, sessionFiles } from './versioni.js';
import { h, ic } from '../fondamenta.js';
import { withBusy } from '../lavori.js';
import { degrees, librerie } from '../librerie.js';
import { handoff, nav, onLeave } from '../navigazione.js';
import { Ricette } from '../ricette-cloud-attivita.js';
import { TOOLS } from '../strumenti-elenco.js';
/* Flow: download, barra del documento, passaggi ripetibili, avviso dopo un ritocco */
/* —— download —— */
export async function downloadCurrent() {
  if (Stato.strumento && dirty()) {
    const ok = await applyPending(null);
    if (!ok) return;
  }
  const v = cur();
  if (!v) return;
  download(v.bytes, versionName(v), 'application/pdf');
}
// «Stampa»: come «Scarica» (le modifiche in sospeso si applicano prima), ma la versione attuale va alla stampante
export async function printCurrent() {
  if (Stato.strumento && dirty() && !(await applyPending(null))) return;
  const v = cur();
  if (v) return stampa({ bytes: v.bytes, name: versionName(v) });
}

const versionName = v => (attivo.S.versions[0] === v ? v.name : `${stripExt(v.name)}-v${attivo.S.versions.indexOf(v) + 1}.pdf`);

/* —— azioni rapide sulla pagina, da qualunque strumento —— */
const curPage = () => {
  const V = Moduli.Viewer?.current;
  return V && V.el?.isConnected ? V.page : 1;
};

export async function pageAction(kind, n) {
  if (!attivo.S) return;
  if (Stato.strumento) {
    const ok = await applyPending(null);
    if (!ok) return;
  }
  const res = await withBusy('Aggiornamento del documento…', async () => {
    await librerie('pdflib');
    const src = await loadLib(cur().bytes);
    const N = src.getPageCount();
    const i = clamp(n, 1, N) - 1;
    let label,
      show = i + 1;
    if (kind === 'rotr' || kind === 'rotl') {
      const p = src.getPage(i);
      p.setRotation(degrees((((p.getRotation().angle + (kind === 'rotr' ? 90 : -90)) % 360) + 360) % 360));
      label = `Pagina ${i + 1} ruotata`;
    } else if (kind === 'blank') {
      const p = src.getPage(i);
      const { width, height } = p.getSize();
      const r = p.getRotation().angle % 180 ? [height, width] : [width, height];
      src.insertPage(i + 1, r);
      label = `Pagina bianca dopo la ${i + 1}`;
      show = i + 2;
    } else if (kind === 'dup') {
      const [cp] = await src.copyPages(src, [i]);
      src.insertPage(i + 1, cp);
      label = `Pagina ${i + 1} duplicata`;
      show = i + 2;
    } else if (kind === 'del') {
      if (N <= 1) throw new Error('Il documento non può restare senza pagine');
      src.removePage(i);
      label = `Pagina ${i + 1} eliminata`;
      show = Math.min(i + 1, N - 1);
    }
    return { bytes: await saveDoc(src), label, show };
  });
  if (!res) return;
  push(res.bytes, cur().name, 'ordina', res.label);
  toast(`v${attivo.S.versions.length} · ${res.label}`);
  vediPagina(res.show);
  if (Stato.strumento && takesPdf(Stato.strumento)) handoff(Stato.strumento, sessionFiles(Stato.strumento));
  // in Visualizza: si ridisegna sulla versione nuova
  else if (!Stato.strumento && document.querySelector('.sl-vedi')) Moduli.SpazioLavoro?.vedi();
}

function moreMenu() {
  const v = cur();
  let m;
  const item = (icn, t, fn, cls = '') =>
    h(
      'button',
      {
        class: 'pm-a ' + cls,
        onclick: () => {
          m.close();
          fn();
        },
      },
      ic(icn, 17),
      t,
    );
  m = modal(
    [
      h('h3', { class: 'db-m-name' }, v.name),
      h(
        'p',
        { class: 'muted small', style: { margin: '2px 0 12px' } },
        `${many() ? `Versione ${attivo.S.cur + 1} di ${attivo.S.versions.length} · ${v.label}` : 'Originale'}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''} · ${fmtSize(v.bytes.length)}`,
      ),
      h(
        'div',
        { class: 'pm-list' },
        typeof Apri !== 'undefined' && Apri.ha() ? item('eye', 'Torna alla visualizzazione del file', () => Apri.torna()) : null,
        item('blank', 'Azioni sulla pagina (ruota, aggiungi, duplica, elimina)', () => pageMenu()),
        many() ? item('clock', 'Versioni del documento', () => showHistory()) : null,
        item('count', 'Conta parole e caratteri', () => contaParole(cur())),
        item('download', 'Scarica la versione attuale', downloadCurrent),
        item('print', 'Stampa la versione attuale', printCurrent),
        item(
          'x',
          'Chiudi il documento',
          async () => {
            if (await closeDoc()) {
              attivo.skipGuard = true;
              nav('');
            }
          },
          'danger',
        ),
      ),
    ],
    { width: 440 },
  );
}

export function pageMenu(anchor) {
  const N = cur().pages || 1;
  const inp = h('input', { class: 'input', type: 'number', min: 1, max: N, value: Math.min(curPage(), N), style: { width: '76px' } });
  const go2 = k => {
    const n = parseInt(inp.value) || 1;
    m.close();
    pageAction(k, n);
  };
  const act = (k, icn, t, cls = '') => h('button', { class: 'pm-a ' + cls, onclick: () => go2(k) }, ic(icn, 17), t);
  const m = modal(
    [
      h('h3', {}, 'Azioni sulla pagina'),
      h(
        'div',
        { class: 'row', style: { margin: '12px 0 14px' } },
        h('span', { class: 'small', style: { fontWeight: 650 } }, 'Pagina'),
        inp,
        h('span', { class: 'muted small' }, `di ${N}`),
      ),
      h(
        'div',
        { class: 'pm-grid' },
        act('rotr', 'rotate', 'Ruota a destra'),
        act('rotl', 'rotl', 'Ruota a sinistra'),
        act('blank', 'blank', 'Pagina bianca dopo'),
        act('dup', 'copy', 'Duplica'),
        act('del', 'trash', 'Elimina pagina', 'danger'),
      ),
      h(
        'p',
        { class: 'muted small', style: { margin: '12px 0 0' } },
        'Le modifiche in corso vengono applicate prima; ogni azione crea una versione che puoi annullare.',
      ),
    ],
    { width: 440 },
  );
  setTimeout(() => inp.select(), 50);
}

let wantGen = -1;
// la pagina da mostrare nello strumento che si apre adesso (dopo un'azione rapida, o «Oscura qui» dal tasto destro)
export const vediPagina = n => {
  attivo.wantPage = n;
  wantGen = Stato.gen + 1;
};

export const takeWantPage = () => {
  if (Stato.gen !== wantGen) return null;
  const p = attivo.wantPage;
  attivo.wantPage = null;
  return p;
};

/* —— barra del documento (in ogni strumento PDF) —— */
export function bar(id) {
  if (!attivo.S || !takesPdf(id)) return null;
  const el = h('div', { class: 'docbar' });
  const draw = () => {
    if (!attivo.S) {
      el.remove();
      return;
    }
    const v = cur();
    const tools = h(
      'div',
      { class: 'db-tools', role: 'toolbar', 'aria-label': 'Passa a un altro strumento' },
      BAR.flatMap(([g, ids], gi) => [
        gi ? h('span', { class: 'db-sep' }) : null,
        ...ids.map(t =>
          h(
            'button',
            {
              class: 'db-t' + (t === id ? ' on' : ''),
              style: { '--hue': TOOLS[t].hue },
              'data-tip': TOOLS[t].title,
              'aria-label': TOOLS[t].title,
              'aria-current': t === id ? 'page' : null,
              onclick: () => go(t),
            },
            ic(TOOLS[t].icon, 15),
            h('span', { class: 'db-tl' }, TOOLS[t].short),
          ),
        ),
      ]).filter(Boolean),
    );
    // telefono: la fascia dello strumento è nascosta, quindi il ritorno al file aperto con file360 sta qui, per primo
    const vis =
      typeof Apri !== 'undefined' && Apri.ha()
        ? h(
            'button',
            { class: 'btn sm db-vis', title: 'Torna al file che stavi guardando', 'aria-label': 'Torna alla visualizzazione', onclick: () => Apri.torna() },
            ic('eye', 16),
            h('span', {}, 'Torna'),
          )
        : null;
    el.replaceChildren(
      vis,
      h(
        'div',
        { class: 'db-doc' },
        h('span', { class: 'db-ic' }, ic('file', 16)),
        h(
          'div',
          { class: 'db-name' },
          h('b', { title: v.name }, v.name),
          h('span', {}, `${many() ? `v${attivo.S.cur + 1} · ${v.label}` : 'Originale'}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''}`),
        ),
      ),
      tools,
      h(
        'div',
        { class: 'db-acts' },
        h(
          'button',
          {
            class: 'btn sm ghost',
            title: 'Azioni sulla pagina: ruota, pagina bianca, duplica, elimina',
            'aria-label': 'Azioni sulla pagina',
            onclick: e => pageMenu(e.currentTarget),
          },
          ic('blank', 15),
          h('span', { class: 'db-l' }, 'Pagina'),
        ),
        many()
          ? h(
              'button',
              { class: 'btn sm ghost', title: 'Cronologia delle versioni', 'aria-label': 'Versioni', onclick: () => showHistory() },
              ic('clock', 15),
              h('span', { class: 'db-l' }, 'Versioni'),
            )
          : null,
        h(
          'button',
          { class: 'btn sm ghost', title: 'Parole e caratteri del documento', 'aria-label': 'Conta parole e caratteri', onclick: () => contaParole(cur()) },
          ic('count', 15),
          h('span', { class: 'db-l' }, 'Parole'),
        ),
        h(
          'button',
          { class: 'btn sm db-dl', title: 'Scarica la versione attuale', 'aria-label': 'Scarica', onclick: downloadCurrent },
          ic('download', 15),
          h('span', { class: 'db-l' }, 'Scarica'),
        ),
        h(
          'button',
          { class: 'btn sm ghost db-st', title: 'Stampa la versione attuale (Ctrl+P)', 'aria-label': 'Stampa', onclick: printCurrent },
          ic('print', 15),
          h('span', { class: 'db-l' }, 'Stampa'),
        ),
        h(
          'button',
          {
            class: 'icon-btn db-x',
            title: 'Chiudi il documento',
            'aria-label': 'Chiudi il documento',
            onclick: async () => {
              if (await closeDoc()) {
                attivo.skipGuard = true;
                nav('');
              }
            },
          },
          ic('x', 16),
        ),
        // telefono: nome del file e azioni meno frequenti in un menu, così la barra sta su una riga e il documento ha più spazio
        h(
          'button',
          {
            class: 'icon-btn db-more',
            title: 'Documento: nome, pagine, versioni, chiudi',
            'aria-label': 'Altre azioni sul documento',
            'aria-haspopup': 'dialog',
            onclick: () => moreMenu(),
          },
          ic('more', 18),
        ),
      ),
    );
    requestAnimationFrame(() => {
      const on = tools.querySelector('.db-t.on');
      if (on && tools.scrollWidth > tools.clientWidth) {
        const r = on.getBoundingClientRect(),
          t = tools.getBoundingClientRect();
        tools.scrollLeft += r.left - t.left - (t.width - r.width) / 2;
      }
    });
  };
  draw();
  listeners.add(draw);
  onLeave(() => listeners.delete(draw));
  return el;
}

export async function resume(i) {
  if (Stato.strumento && dirty()) {
    const ok = await applyPending(null);
    if (!ok) return;
  }
  attivo.S.cur = i;
  markClean();
  changed();
  if (Stato.strumento && takesPdf(Stato.strumento)) handoff(Stato.strumento, sessionFiles(Stato.strumento));
}

// i passaggi fatti sul documento che una ricetta sa ripetere
const RECIPE_OF = {
  comprimi: ['compress', { mode: 'media' }],
  ocr: ['ocr', {}],
  pdfa: ['pdfa', { part: 1 }],
  numeri: ['numbers', {}],
  impagina: ['a4', {}],
  migliora: null,
};

export function showHistory() {
  // i passaggi che una ricetta sa ripetere vengono dal modulo delle ricette: arriva in un attimo, poi si apre
  if (!Moduli.RicetteCorpo && !showHistory.prova) {
    showHistory.prova = true;
    Ricette.corpo()
      .catch(() => {})
      .finally(showHistory);
    return;
  }
  const R = Moduli.RicetteCorpo;
  const rows = attivo.S.versions.map((v, i) => ({ v, i })).reverse();
  const rsteps = attivo.S.versions
    .map(v => RECIPE_OF[v.tool])
    .filter(Boolean)
    .map(([id, p]) => ({ id, p: { ...(R ? R.STEPS[id]?.def : {}), ...p } }));
  const m = modal(
    [
      h('h3', {}, 'Versioni del documento'),
      h(
        'p',
        { class: 'muted small', style: { marginTop: '4px' } },
        'Ogni modifica applicata crea una versione. Puoi riprenderne una precedente, scaricarla o stamparla.',
      ),
      h(
        'div',
        { class: 'ver-list' },
        rows.map(({ v, i }) =>
          h(
            'div',
            { class: 'ver' + (i === attivo.S.cur ? ' on' : '') },
            h('span', { class: 'ver-n' }, String(i + 1)),
            h(
              'div',
              { class: 'ver-t' },
              h('b', {}, v.label),
              h(
                'span',
                { class: 'small muted' },
                `${v.at.toLocaleTimeString('it-IT')}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''} · ${fmtSize(v.bytes.length)}`,
              ),
            ),
            i === attivo.S.cur
              ? h('span', { class: 'ver-cur' }, 'In uso')
              : h(
                  'button',
                  {
                    class: 'btn sm',
                    onclick: () => {
                      m.close();
                      resume(i);
                    },
                  },
                  'Riprendi',
                ),
            h(
              'button',
              {
                class: 'icon-btn',
                title: 'Anteprima di questa versione',
                'aria-label': 'Anteprima di questa versione',
                onclick: () => Preview.open({ bytes: v.bytes, name: versionName(v) }),
              },
              ic('eye', 16),
            ),
            h(
              'button',
              {
                class: 'icon-btn',
                title: 'Scarica questa versione',
                'aria-label': 'Scarica questa versione',
                onclick: () => download(v.bytes, versionName(v), 'application/pdf'),
              },
              ic('download', 16),
            ),
            h(
              'button',
              {
                class: 'icon-btn',
                title: 'Stampa questa versione',
                'aria-label': 'Stampa questa versione',
                onclick: () => stampa({ bytes: v.bytes, name: versionName(v) }),
              },
              ic('print', 16),
            ),
          ),
        ),
      ),
      rsteps.length && R
        ? h(
            'div',
            { class: 'ver-rec' },
            h('span', { class: 'muted small' }, `Rifai spesso questi passaggi (${rsteps.map(x => R.STEPS[x.id].label.toLowerCase()).join(', ')})?`),
            h(
              'button',
              {
                class: 'btn sm',
                onclick: () => {
                  m.close();
                  Ricette.editor({ name: '', steps: rsteps }, () => toast('La trovi in «Ricette»'));
                },
              },
              ic('recipe', 15),
              'Salvali come ricetta',
            ),
          )
        : null,
    ],
    { width: 560 },
  );
}

/* avviso dopo un ritocco (al posto della finestra): scarica o annulla */
// strumenti che ripartono dalla nuova versione dopo l'applicazione (così non restano modifiche «in sospeso»)
const RELOAD = new Set(['ruota', 'ordina', 'numeri', 'oscura']);

/* dopo un ritocco che ha creato una nuova versione: alla chiusura della finestra lo strumento riparte da quella versione */
export function reloader(force = false) {
  if (!force && !RELOAD.has(Stato.strumento)) return null;
  const tool = Stato.strumento,
    gen = Stato.gen,
    V = Moduli.Viewer?.current,
    page = V && V.el?.isConnected ? V.page : null;
  return () =>
    setTimeout(() => {
      if (Stato.strumento !== tool || Stato.gen !== gen || !attivo.S) return;
      if (page) {
        attivo.wantPage = page;
        wantGen = Stato.gen + 1;
      }
      handoff(tool, sessionFiles(tool));
    }, 0);
}

export function quickToast() {
  const v = cur(),
    n = attivo.S.versions.length;
  if (RELOAD.has(Stato.strumento)) {
    const V = Moduli.Viewer?.current;
    if (V && V.el?.isConnected) {
      attivo.wantPage = V.page;
      wantGen = Stato.gen + 1;
    }
    setTimeout(() => handoff(Stato.strumento, sessionFiles(Stato.strumento)), 0);
  }
  setTimeout(
    () =>
      toastActions(
        `v${n} · ${v.label}`,
        [
          ['Anteprima', () => Preview.open({ bytes: v.bytes, name: versionName(v) })],
          ['Scarica', () => download(v.bytes, versionName(v), 'application/pdf')],
          ['Stampa', () => stampa({ bytes: v.bytes, name: versionName(v) })],
          n > 1 ? ['Annulla', () => resume(n - 2)] : null,
        ].filter(Boolean),
      ),
    30,
  );
}
