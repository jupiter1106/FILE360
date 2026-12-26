import { carica, loadLib, renderPageCanvas, saveDoc, stampabile, toast } from './avvio.js';
import { Errors } from './errori.js';
import { IS_TOUCH, aggiungiStile, h } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, PDFLib, librerie, pdfDocument } from './librerie.js';
import STILE_DEL_MODULO from '../stile/moduli/app-stampa.css';
aggiungiStile(STILE_DEL_MODULO, 'app-stampa');
/* ---------- Stampa: il visore e il risultato di ogni strumento ----------
     Il PDF va al browser così com'è: la stampa resta vettoriale, nitida come l'originale.
     Sul telefono e sul tablet, e se il browser non riesce, si stampano le pagine come immagini ad alta risoluzione
     (200 dpi; 150 sul touch), che funziona ovunque. Le foto si stampano una per foglio. Il file non esce dal dispositivo. */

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

// più file prodotti insieme: un solo documento, un solo invio. Le immagini occupano una pagina ciascuna; i PDF con password
// non si possono accodare agli altri e si dice quali restano fuori
async function stampaInsieme(files) {
  const fuori = [];
  const pdf = await withBusy('Preparo la stampa…', async () => {
    await librerie('pdflib');
    const out = await PDFDocument.create();
    for (const [i, o] of files.entries()) {
      Busy.check();
      Busy.set(i / files.length, `File ${i + 1} di ${files.length}`);
      try {
        const bytes = stampabile(o) === 'pdf' ? o.bytes : await fotoInPdf(o);
        const src = await loadLib(bytes);
        if (src.isEncrypted) throw new Error('protetto');
        // i campi compilati stanno in un indice del documento che non segue le pagine: diventano parte della pagina
        if (src.catalog.has(PDFLib.PDFName.of('AcroForm')))
          try {
            src.getForm().flatten({ updateFieldAppearances: false });
          } catch (e) {
            console.warn('moduli in stampa', e);
          }
        (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
      } catch (e) {
        if (e?.name === 'AbortError' || /annull/i.test(e?.message || '')) throw e;
        fuori.push(o.name);
      }
    }
    return out.getPageCount() ? saveDoc(out) : null;
  });
  if (fuori.length)
    toast(
      `Non stampat${fuori.length === 1 ? 'o' : 'i'}: ${fuori.slice(0, 3).join(', ')}${fuori.length > 3 ? '…' : ''}. Prova da solo, con il suo tasto Stampa`,
      'error',
    );
  if (pdf) await stampaSorgente({ pdf });
}
async function fotoInPdf(o) {
  const { imagesToPdfFile } = await carica('imagesToPdfFile');
  return new Uint8Array(await (await imagesToPdfFile([new File([o.bytes], o.name, { type: o.type || '' })], o.name)).arrayBuffer());
}

// un file prodotto da uno strumento ({ bytes, name, type }), o più file insieme (un elenco): senza scaricarli
export async function stampaFile(o) {
  if (Array.isArray(o)) {
    const ok = o.filter(stampabile);
    if (ok.length > 1)
      return stampaInsieme(ok).catch(e => {
        if (!(e?.name === 'AbortError' || /annull/i.test(e?.message || ''))) Errors.show(e);
      });
    o = ok[0];
  }
  const tipo = stampabile(o);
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
