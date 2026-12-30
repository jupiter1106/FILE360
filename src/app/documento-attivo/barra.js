import { Apri } from '../apri.js';
import { Moduli, Stato, carica, download, fmtSize, modal, plural, stampa, stripExt, toastActions } from '../avvio.js';
import { BAR, Preview, attivo, changed, contaParole, listeners, takesPdf } from '../documento-attivo.js';
import { applyPending, closeDoc, cur, dirty, go, many, markClean, mettiSu, numero, pila, sessionFiles } from './versioni.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { handoff, nav, onLeave } from '../navigazione.js';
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

const versionName = v => (attivo.S.versions[0] === v ? v.name : `${stripExt(v.name)}-v${numero(v)}.pdf`);

// azioni rapide sulla pagina, da qualunque strumento (azioni-pagina.js): arrivano al primo uso
export const pageAction = (kind, n) => carica('AzioniPagina').then(m => m.AzioniPagina.pageAction(kind, n));
export const pageMenu = () => carica('AzioniPagina').then(m => m.AzioniPagina.pageMenu());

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
        `${many() ? `Versione ${numero(v)} di ${pila().length} · ${v.label}` : 'Originale'}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''} · ${fmtSize(v.bytes.length)}`,
      ),
      h(
        'div',
        { class: 'pm-list' },
        typeof Apri !== 'undefined' && Apri.ha() ? item('eye', 'Torna alla visualizzazione del file', () => Apri.torna()) : null,
        item('blank', 'Azioni sulla pagina (ruota, aggiungi, duplica, elimina)', () => pageMenu()),
        many() ? item('clock', 'Passaggi del documento', () => showHistory()) : null,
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
          h('span', {}, `${many() ? `v${numero(v)} · ${v.label}` : 'Originale'}${v.pages ? ' · ' + plural(v.pages, 'pagina', 'pagine') : ''}`),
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
  const v = attivo.S.versions[i];
  if (Stato.strumento && dirty()) {
    const ok = await applyPending(null);
    if (!ok) return;
  }
  if (!attivo.S?.versions.includes(v)) return;
  mettiSu(v);
  markClean();
  changed();
  if (Stato.strumento && takesPdf(Stato.strumento)) handoff(Stato.strumento, sessionFiles(Stato.strumento));
  else if (!Stato.strumento && document.querySelector('.sl-vedi')) Moduli.SpazioLavoro?.vedi();
}

// l'elenco dei passaggi (passaggi.js): torna, cambia, togli, scarica
export const showHistory = () =>
  carica('Passaggi').then(
    m => m.Passaggi.elenco(),
    e => Errors.show(e),
  );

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
  const v = cur();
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
        `v${numero(v)} · ${v.label}`,
        [
          ['Anteprima', () => Preview.open({ bytes: v.bytes, name: versionName(v) })],
          ['Scarica', () => download(v.bytes, versionName(v), 'application/pdf')],
          ['Stampa', () => stampa({ bytes: v.bytes, name: versionName(v) })],
          v.padre ? ['Annulla', () => resume(attivo.S.versions.indexOf(v.padre))] : null,
        ].filter(Boolean),
      ),
    30,
  );
}
