import { pageTransform, rangesText } from '../attrezzi-pdf.js';
import { loadLib, plural, saveDoc } from '../avvio.js';
import { degrees } from '../librerie.js';
/* Stessi passaggi su altri file › ciò che si è aggiunto con Modifica (modifica/aggiunte.js), nello stesso punto delle stesse
   pagine. L'ultima pagina è l'ultima di ogni file; se c'è qualcosa su tutte, anche le pagine in più ce l'hanno. Su un foglio di
   un'altra misura ogni gruppo resta alla stessa distanza dal bordo a cui è vicino. */

// da quale pagina di allora prende la pagina j di un file di M pagine
export function daQuali(j, N, M, con) {
  if (N > 1 && j === M - 1) return j < N - 1 && con.has(j) ? [N - 1, j] : [N - 1];
  if (j < N - 1 || N === 1) return [j];
  return con.size === N ? [N > 2 ? N - 2 : 0] : [];
}
const vicino = (a0, a1, L, M) => {
  const c = (a0 + a1) / 2,
    d = c < L * 0.4 ? 0 : c > L * 0.6 ? M - L : (M - L) / 2;
  // tutto dentro il foglio, se ci sta
  return Math.max(-a0, Math.min(M - a1, d));
};
const insieme = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

export function conAggiunte(v) {
  const { conta, gruppi, N, resta } = v.aggiunte,
    pagine = [...new Set(gruppi.map(g => g.i))],
    altre = pagine.filter(i => N === 1 || i < N - 1).map(i => i + 1),
    dove =
      N > 1 && pagine.length === N
        ? 'su tutte le pagine'
        : [altre.length ? `a pagina ${rangesText(altre)}` : '', N > 1 && pagine.includes(N - 1) ? 'sull’ultima pagina' : ''].filter(Boolean).join(' e '),
    cose = [
      conta.immagini && plural(conta.immagini, 'immagine', 'immagini'),
      conta.testi && plural(conta.testi, 'testo', 'testi'),
      conta.tabelle && plural(conta.tabelle, 'tabella', 'tabelle'),
      conta.disegni && plural(conta.disegni, 'disegno', 'disegni'),
    ].filter(Boolean);
  return {
    tipo: 'aggiunte',
    label: `Aggiunte con Modifica: ${cose.join(', ')}`,
    che: `nello stesso punto, ${dove}${resta ? '; i testi cambiati e le evidenziazioni restano fuori' : ''}`,
    dati: v.aggiunte,
  };
}

export const aggiunte = ({ pdf, N, gruppi }) => ({
  async fai(f) {
    const doc = await loadLib(f.bytes),
      pagine = doc.getPages(),
      con = new Set(gruppi.map(g => g.i)),
      piano = pagine.map((_, j) => {
        const l = [];
        for (const i of daQuali(j, N, pagine.length, con)) {
          const nuovi = gruppi.flatMap((g, k) => (g.i === i ? [{ ...g, k }] : []));
          // due pagine di allora sulla stessa: lo stesso logo una volta sola
          l.push(...nuovi.filter(g => !l.some(x => insieme(x, g))));
        }
        return l;
      });
    if (!piano.some(l => l.length)) return { niente: 'non ha le pagine con le aggiunte' };
    const fogli = await doc.embedPdf(
      pdf,
      gruppi.map((_, k) => k),
    );
    piano.forEach((l, j) => {
      const page = pagine[j],
        T = pageTransform(page);
      for (const g of l) {
        const p = T(vicino(g.x0, g.x1, g.W, T.dw), vicino(g.y0, g.y1, g.H, T.dh) + g.H);
        page.drawPage(fogli[g.k], { x: p.x, y: p.y, rotate: degrees(T.rot) });
      }
    });
    return { bytes: await saveDoc(doc) };
  },
});
