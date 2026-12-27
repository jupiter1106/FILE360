import { Moduli, Stato, carica, clamp, loadLib, modal, saveDoc } from './avvio.js';
import { Flow, takesPdf } from './documento-attivo.js';
import { h, ic } from './fondamenta.js';
import { withBusy } from './lavori.js';
import { degrees, librerie } from './librerie.js';
import { handoff } from './navigazione.js';
/* —— azioni rapide sulla pagina, da qualunque strumento —— */
const curPage = () => {
  const V = Moduli.Viewer?.current;
  return V && V.el?.isConnected ? V.page : 1;
};

async function pageAction(kind, n) {
  if (!Flow.active()) return;
  if (Stato.strumento) {
    const ok = await Flow.applyPending(null);
    if (!ok) return;
  }
  const res = await withBusy('Aggiornamento del documento…', async () => {
    await librerie('pdflib');
    const src = await loadLib(Flow.current().bytes);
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
      const p = src.getPage(i);
      src.removePage(i);
      (await carica('spazza')).spazza(src, [p]);
      label = `Pagina ${i + 1} eliminata`;
      show = Math.min(i + 1, N - 1);
    }
    return { bytes: await saveDoc(src), label, show };
  });
  if (!res) return;
  Flow.push(res.bytes, Flow.current().name, 'ordina', res.label);
  const v = Flow.current();
  setTimeout(() => (Flow.active() && Flow.current() === v ? Moduli.SpazioLavoro?.avvisaVersione(v.padre) : null), 60);
  Flow.vediPagina(res.show);
  if (Stato.strumento && takesPdf(Stato.strumento)) handoff(Stato.strumento, Flow.sessionFiles(Stato.strumento));
  // in Visualizza: si ridisegna sulla versione nuova
  else if (!Stato.strumento && document.querySelector('.sl-vedi')) Moduli.SpazioLavoro?.vedi();
}

function pageMenu() {
  const N = Flow.current().pages || 1;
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

export const AzioniPagina = { pageAction, pageMenu };
