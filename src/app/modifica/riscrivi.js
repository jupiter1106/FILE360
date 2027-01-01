import { openPdf } from '../attrezzi-pdf.js';
import { loadLib, saveDoc } from '../avvio.js';
import { h } from '../fondamenta.js';
import { modificaAggiunte, senzaCaratteriInPiu, svuota } from './aggiunte.js';
import { modificaDisegno } from './disegno.js';
import { modificaLettura } from './lettura.js';
import { modificaPannello } from './pannello.js';
import { modificaScansioni } from './scansioni.js';
import { caratteri, statoModifica } from './stato.js';
/* Modifica PDF senza la sua schermata: le scritte aggiunte (aggiunte.js) con un altro testo, per una ricetta che chiede una parola
   ogni volta (altri-file/parole.js). Il documento è quello delle aggiunte: ogni gruppo ha la sua pagina, con i suoi caratteri. */
// la scritta com'era rispetto alla pagina: in mezzo, a destra o a sinistra. Con un testo più lungo resta lì, dentro il foglio
function alPosto(it, prima, W) {
  const c = prima.x + prima.w / 2,
    largo = W - 12;
  if (it.w > largo) return Object.assign(it, { x: 6, w: largo, wrap: true });
  if (!it.wrap) {
    if (Math.abs(c - W / 2) < W * 0.012) it.x = (W - it.w) / 2;
    else if (prima.x > W * 0.5 && prima.x + prima.w > W * 0.8) it.x = prima.x + prima.w - it.w;
  }
  it.x = Math.max(Math.min(6, prima.x), Math.min(it.x, W - it.w - Math.min(6, Math.max(0, W - prima.x - prima.w))));
  return it;
}

/* dati: le aggiunte come le tiene un passaggio, con «its» già cambiato; quali: i gruppi da riscrivere
   → ciò che cambia: { its, pdf, gruppi } */
export async function riscrivi(dati, quali) {
  const md = statoModifica();
  for (const parte of [modificaLettura, modificaScansioni, modificaDisegno, modificaPannello, modificaAggiunte]) parte(md);
  const doc = await openPdf(new File([dati.pdf], 'aggiunte.pdf', { type: 'application/pdf' })),
    host = h('div', { class: 'ed-measure', style: { position: 'absolute', left: '-30000px', top: '0', visibility: 'hidden', pointerEvents: 'none' } }),
    l = JSON.parse(dati.its),
    gruppi = dati.gruppi.map(g => ({ ...g }));
  Object.assign(md, caratteri(), {
    doc,
    N: doc.numPages,
    items: l,
    host,
    // (le misure si prendono a grandezza naturale)
    viewer: { cur: 1, page: 1 },
    st: { f: 'std:helv', sz: 12, b: false, i: false, u: false, s: false },
    colors: { text: '#111111' },
    imgStore: new Map(Object.entries(dati.img || {}).map(([id, { bytes, name, type }]) => [id, { file: new File([bytes], name, { type }) }])),
    LF: { list: null, state: 'unsupported' },
    uid: 0,
    readFixed: new Set(),
    readAll: { running: false },
  });
  for (const k of ['pages', 'pageData', 'lfCache', 'vtCache', 'detectImgs', 'patches', 'patchJobs', 'libs', 'comps', 'sprites', 'cross', 'objCuts', 'previews'])
    md[k] = new Map();
  document.body.append(host);
  try {
    const base = await loadLib(dati.pdf),
      immagini = new Map();
    for (const k of quali) {
      const its = l[k],
        g = gruppi[k];
      // i caratteri del documento arrivano leggendo la pagina
      if (its.some(it => it.runs?.some(r => String(r.f).startsWith('doc:')))) await md.ensurePage(k).catch(e => console.warn('caratteri delle aggiunte', e));
      for (const it of its)
        if (it.type === 'text' && !it.layout) {
          const prima = { x: it.x, w: it.w };
          md.relayout(it);
          alPosto(it, prima, g.W);
          md.relayout(it);
        }
      const vuota = svuota(base, k),
        testi = its.some(x => x.type === 'text'),
        r = testi ? await md.applyTextItems(base, k, k, { its, vt: [1, 0, 0, -1, 0, vuota.H] }) : null;
      await md.altriPagina(base, k, k, r?.under, immagini, its);
      senzaCaratteriInPiu(vuota);
      const b = its.map(it => md.boxOfItem(it)).filter(Boolean);
      Object.assign(g, {
        x0: Math.min(...b.map(x => x.x0)),
        y0: Math.min(...b.map(x => x.y0)),
        x1: Math.max(...b.map(x => x.x1)),
        y1: Math.max(...b.map(x => x.y1)),
      });
    }
    return { its: JSON.stringify(l), pdf: await saveDoc(base), gruppi };
  } finally {
    host.remove();
    doc.pdfjs.destroy?.();
  }
}
