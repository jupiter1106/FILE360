import { Moduli, OPEN_MODALS, Stato, download, fmtSize, modal, showResult, stampa, toast, toastActions } from '../avvio.js';
import { EDITS, Flow, Preview, docAttivo, takesPdf } from '../documento-attivo.js';
import { h, ic } from '../fondamenta.js';
import { Busy, Jobs } from '../lavori.js';
import { handoff, nav } from '../navigazione.js';
import { VEDI, corrente, nomeVersione, vedi, voceDi } from '../spazio-lavoro.js';
import { annuncia } from './pila.js';
import { TOOLS } from '../strumenti-elenco.js';
/* Spazio di lavoro, i lavori in sottofondo e i comandi (fase 4 della fusione).
   Un lavoro pesante (comprimere, OCR, PDF/A, Word…) gira mentre si continua a usare il documento: nel menu lo strumento
   che lavora ha un pallino che gira, verde quando è pronto. Se quando finisce il documento è ancora quello di partenza il
   risultato diventa da solo la versione nuova; se intanto è cambiato si sceglie se rifarlo sulla versione di ora. */
const cur = () => Flow.current();

/* ---------- il documento a schermo riparte dall'ultima versione ---------- */
export function ridisegna(pagina) {
  const V = Moduli.Viewer?.current;
  Flow.vediPagina(pagina || (V?.el?.isConnected ? V.page : 1));
  if (Stato.strumento && takesPdf(Stato.strumento)) handoff(Stato.strumento, Flow.sessionFiles(Stato.strumento));
  else if (document.querySelector('#main .sl-vedi')) vedi();
  else {
    docAttivo.skipGuard = true;
    nav(VEDI);
  }
}
export async function tornaA(v, come = 'Tornato alla versione') {
  const i = docAttivo.S?.versions.indexOf(v) ?? -1;
  if (i < 0) return toast('Quella versione non è più nella cronologia', 'error');
  await Flow.resumeVersion(i);
  if (come) annuncia(come === 'Ripetuto' ? `Ripetuto: «${v.label}»` : `${come} ${Flow.numero(v)} · ${v.label}`);
}
// «v3 · Compresso · −62%», con Anteprima, Scarica, Stampa e Annulla (che torna a «prima»)
export function avvisaVersione(prima, passi = 1, nota = '') {
  const v = cur(),
    peso = prima?.bytes.length || 0;
  // quanto pesa in meno: solo se si è compresso (togliendo pagine è ovvio)
  const meno =
    peso && docAttivo.S.versions.slice(-passi).some(x => x.tool === 'comprimi') && v.bytes.length < peso * 0.95
      ? ` · −${Math.min(99, Math.round((1 - v.bytes.length / peso) * 100))}%`
      : '';
  const fatti =
    passi > 1
      ? docAttivo.S.versions
          .slice(-passi)
          .map(x => x.label)
          .join(', ')
      : v.label;
  const dati = { bytes: v.bytes, name: nomeVersione(v) };
  annuncia(
    `v${Flow.numero(v)} · ${fatti}${meno}${nota ? '. ' + nota : ''}`,
    [
      { t: 'Anteprima', f: () => Preview.open(dati), sotto: true },
      { t: 'Scarica', f: () => download(dati.bytes, dati.name, 'application/pdf'), icona: 'download' },
      { t: 'Stampa', f: () => stampa(dati), icona: 'print' },
      ...(prima && prima !== v ? [{ t: 'Annulla', f: () => tornaA(prima), icona: 'undo', gia: prima === v.padre }] : []),
    ],
    nota ? 14000 : 8000,
  );
}

/* versioni nuove fatte fuori da uno strumento (un comando, un lavoro in sottofondo): { versioni: [{ bytes, tool, label }], vai, nota } */
export function usa({ versioni, vai, nota }) {
  if (!versioni.length) {
    toast(nota || 'Niente da cambiare');
    return true;
  }
  const prima = cur();
  versioni.forEach(x => Flow.push(x.bytes, prima.name, x.tool, x.label, { passo: x.passo, stato: x.stato, comando: x.comando, aggiunte: x.aggiunte }));
  ridisegna(vai);
  setTimeout(() => docAttivo.S && avvisaVersione(prima, versioni.length, nota), 60);
  return true;
}

/* ---------- un lavoro in sottofondo è finito ---------- */
// le versioni che produce per il documento aperto; null se il risultato è un file a parte (Word, immagini, più file)
function versioniDi(J) {
  const r = J.result;
  if (!r || !J.doc || J.doc.S !== docAttivo.S) return null;
  if (r.versioni) return r.versioni;
  const k = r.opts?.version ?? r.opts?.primary,
    o = k != null ? r.outputs[k] : r.outputs.length === 1 ? r.outputs[0] : null;
  return o && /\.pdf$/i.test(o.name) && EDITS.has(J.tool)
    ? [{ bytes: o.bytes, tool: J.tool, label: o.label, passo: o.passo, stato: o.stato === undefined ? J.doc.stato : o.stato, aggiunte: o.aggiunte }]
    : null;
}
const nome = J => TOOLS[J.tool]?.short || J.title.replace(/…$/, '');
const via = J => {
  Jobs.list = Jobs.list.filter(x => x !== J);
  Jobs.render();
};
// true se ci ha pensato lo spazio di lavoro (altrimenti il lavoro segue la strada di sempre: finestra o pannello «Lavori»)
export function lavoroPronto(J) {
  const vv = versioniDi(J);
  if (!vv || (J.gen === Stato.gen && !J.result.versioni)) return false;
  // nessuno ha toccato il documento: il risultato entra da solo. Dentro uno strumento lo si propone, per non portarlo via
  // da sotto le mani (tranne i comandi: li ha chiesti da lì)
  if (cur() === J.doc.v && !Flow.dirty() && !OPEN_MODALS.size && !Busy.el && (corrente() === VEDI || (J.opts.comando && J.gen === Stato.gen))) {
    via(J);
    usa({ vai: 0, nota: J.result.opts?.nota || '', ...J.result, versioni: vv });
    return true;
  }
  toastActions(`${nome(J)}: pronto · ${fmtSize(vv.at(-1).bytes.length)}`, [['Usa nel documento', () => usaLavoro(J)]], 12000);
  return true;
}
// dal pannello, dal menu o dall'avviso; false se non riguarda il documento aperto
export function usaLavoro(J) {
  const vv = versioniDi(J);
  if (!vv) return false;
  const metti = () => (via(J), usa({ vai: 0, nota: '', ...J.result, versioni: vv }));
  if (cur() === J.doc.v && !Flow.dirty()) return metti();
  const riga = (icona, t, d, f, cls = '') =>
    h(
      'button',
      {
        type: 'button',
        class: 'pm-a ' + cls,
        style: { height: 'auto', padding: '10px 12px', textAlign: 'left' },
        onclick: () => {
          m.close();
          f();
        },
      },
      ic(icona, 18),
      h('span', { style: { display: 'grid', whiteSpace: 'normal' } }, h('b', {}, t), h('span', { class: 'muted small' }, d)),
    );
  const m = modal(
    [
      h('h3', {}, 'Intanto il documento è cambiato'),
      h(
        'p',
        { class: 'muted small', style: { margin: '4px 0 14px' } },
        `«${nome(J)}» è partito dalla versione ${Flow.numero(J.doc.v) || 'di prima'}: le modifiche fatte dopo non ci sono.`,
      ),
      h(
        'div',
        { class: 'pm-list' },
        riga('rotate', 'Rifallo sulla versione di ora', 'Tiene tutto: le modifiche fatte dopo e questo passaggio.', () => {
          via(J);
          if (J.opts.comando) J.opts.comando();
          else Flow.go(J.tool);
        }),
        riga('check', 'Usa questo risultato', 'Diventa la versione attuale; quelle fatte nel frattempo restano in «Versioni».', metti),
        riga('file', 'Aprilo a parte', 'Un file separato: il documento aperto non cambia.', () => {
          via(J);
          showResult(J.result.outputs, { ...J.result.opts, _fromJob: true });
        }),
      ),
    ],
    { width: 460 },
  );
  return true;
}

/* ---------- il pallino nel menu ---------- */
export function segnaLavori(menu) {
  if (!menu) return;
  const per = new Map();
  for (const j of Jobs.list) {
    if (!j.tool || !(j.bg || Busy.job === j) || !['running', 'queued', 'ready'].includes(j.state)) continue;
    const id = voceDi(j.tool);
    if (per.get(id)?.state !== 'running') per.set(id, j);
  }
  menu.querySelectorAll('.sl-voce').forEach(b => {
    const j = per.get(b.dataset.id),
      stato = !j ? '' : j.state === 'ready' ? 'pronto' : 'lavora';
    let p = b.querySelector('.sl-v-lav');
    if ((b.dataset.lavoro || '') !== stato) {
      p?.remove();
      p = null;
      if (stato) b.dataset.lavoro = stato;
      else delete b.dataset.lavoro;
    }
    if (!stato) return;
    if (!p) {
      const pronto = stato === 'pronto',
        ico = b.querySelector('.sl-v-ic');
      ico.style.position = 'relative';
      p = h('span', {
        class: 'sl-v-lav',
        style: {
          position: 'absolute',
          top: '-4px',
          right: '-4px',
          width: '12px',
          height: '12px',
          borderRadius: '50%',
          boxSizing: 'border-box',
          boxShadow: '0 0 0 2px var(--surface)',
          background: pronto ? 'var(--ok, #16A34A)' : 'var(--surface)',
          border: pronto ? '0' : '2px solid var(--line)',
          borderTopColor: 'var(--hue)',
          animation: pronto ? 'none' : 'spin .8s linear infinite',
        },
      });
      ico.append(p);
    }
    p.title = stato === 'pronto' ? 'Pronto: clicca per usarlo' : `Al lavoro${j.f != null ? ' · ' + Math.round(j.f * 100) + '%' : ''}: intanto continua pure`;
  });
}
// il lavoro pronto di questa voce del menu, se c'è: cliccandola si usa il risultato
export const prontoPer = id => Jobs.list.find(j => j.state === 'ready' && voceDi(j.tool) === id);
