import { renderPageCanvas } from './avvio.js';
import { Errors } from './errori.js';
import { IS_TOUCH, aggiungiStile, h } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { pdfDocument } from './librerie.js';
import STILE_DEL_MODULO from '../stile/moduli/app-stampa.css';
aggiungiStile(STILE_DEL_MODULO, 'app-stampa');
/* ---------- Stampa: il visore e il risultato di ogni strumento ----------
     Il PDF va al browser così com'è: la stampa resta vettoriale, nitida come l'originale.
     Sul telefono e sul tablet, e se il browser non riesce, si stampano le pagine come immagini ad alta risoluzione
     (200 dpi; 150 sul touch), che funziona ovunque. Le foto si stampano una per foglio. Il file non esce dal dispositivo. */

// che cosa si può mandare alla stampante di un file prodotto: 'pdf', 'img' oppure null (Word, Excel, ZIP…)
export function stampabileFile(o) {
  if (!o?.bytes?.length) return null;
  const n = o.name || '',
    t = o.type || '';
  if (/\.pdf$/i.test(n) || t === 'application/pdf') return 'pdf';
  if (/\.(png|jpe?g|webp|gif|svg)$/i.test(n) || /^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(t)) return 'img';
  return null;
}

let inCorso = false;

// { pdf: bytes } oppure { foto: [url…] }
export async function stampaSorgente({ pdf = null, foto = null } = {}) {
  if (inCorso || !(pdf || foto?.length)) return;
  inCorso = true;
  try {
    if (pdf && !IS_TOUCH && !window.__f360StampaImmagini && (await stampaVettoriale(pdf))) return;
    if (pdf) {
      const urls = [];
      await withBusy('Preparo la stampa…', async () => {
        const pd = await pdfDocument({ data: pdf.slice(), isEvalSupported: false }).promise;
        try {
          for (let p = 1; p <= pd.numPages; p++) {
            Busy.check();
            if (pd.numPages > 3) Busy.set((p - 1) / pd.numPages, `Pagina ${p} di ${pd.numPages}`);
            const r = await renderPageCanvas(pd, p, IS_TOUCH ? 150 : 200);
            urls.push(URL.createObjectURL(await new Promise(ok => r.canvas.toBlob(ok, 'image/jpeg', 0.92))));
            r.canvas.width = r.canvas.height = 0;
          }
        } finally {
          pd.destroy();
        }
      });
      if (urls.length) await stampaImmagini(urls, true);
    } else await stampaImmagini(foto, false);
  } catch (e) {
    if (!(e?.name === 'AbortError' || /annull/i.test(e?.message || ''))) Errors.show(e);
  } finally {
    inCorso = false;
  }
}

// un file prodotto da uno strumento ({ bytes, name, type }): senza scaricarlo
export async function stampaFile(o) {
  const tipo = stampabileFile(o);
  if (tipo === 'pdf') return stampaSorgente({ pdf: o.bytes });
  if (tipo !== 'img') return;
  const url = URL.createObjectURL(new Blob([o.bytes], { type: o.type || (/\.svg$/i.test(o.name) ? 'image/svg+xml' : 'image/png') }));
  const via = () => {
    removeEventListener('afterprint', via);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  addEventListener('afterprint', via);
  return stampaSorgente({ foto: [url] });
}

// il PDF in una cornice invisibile (della stessa origine: blob), stampato dal visore PDF del browser
function stampaVettoriale(bytes) {
  return new Promise(fatto => {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const fr = h('iframe', { class: 'av-print-fr', src: url, title: 'Stampa', 'aria-hidden': 'true', tabIndex: -1 });
    let finito = false;
    const via = () =>
      setTimeout(() => {
        fr.remove();
        URL.revokeObjectURL(url);
      }, 60000);
    const t = setTimeout(() => {
      if (finito) return;
      finito = true;
      fr.remove();
      URL.revokeObjectURL(url);
      fatto(false);
    }, 8000);
    fr.onload = () =>
      setTimeout(() => {
        if (finito) return;
        finito = true;
        clearTimeout(t);
        try {
          fr.contentWindow.focus();
          fr.contentWindow.print();
          via();
          fatto(true);
        } catch (e) {
          console.warn('stampa del PDF', e);
          fr.remove();
          URL.revokeObjectURL(url);
          fatto(false);
        }
      }, 250);
    document.body.append(fr);
  });
}

// immagini una per foglio, in un contenitore che in stampa è l'unica cosa visibile
async function stampaImmagini(urls, proprie) {
  document.querySelector('.av-stampa')?.remove();
  const box = h(
    'div',
    { class: 'av-stampa', 'aria-hidden': 'true' },
    urls.map(u => h('img', { src: u, alt: '' })),
  );
  document.body.append(box);
  await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  document.body.classList.add('av-stampando');
  const fine = () => {
    removeEventListener('afterprint', fine);
    document.body.classList.remove('av-stampando');
    box.remove();
    if (proprie) urls.forEach(u => URL.revokeObjectURL(u));
  };
  addEventListener('afterprint', fine);
  window.print();
}
