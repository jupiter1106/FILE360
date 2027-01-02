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
export const insieme = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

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

// per ognuna delle M pagine, i gruppi che ci vanno (k: il loro numero)
function pianoDi({ N, gruppi }, M) {
  const con = new Set(gruppi.map(g => g.i));
  return Array.from({ length: M }, (_, j) => {
    const l = [];
    for (const i of daQuali(j, N, M, con)) {
      const nuovi = gruppi.flatMap((g, k) => (g.i === i ? [{ ...g, k }] : []));
      // due pagine di allora sulla stessa: lo stesso logo una volta sola
      l.push(...nuovi.filter(g => !l.some(x => insieme(x, g))));
    }
    return l;
  });
}
// quanto si sposta un gruppo su una pagina larga W e alta H
const sposta = (g, W, H) => [vicino(g.x0, g.x1, g.W, W), vicino(g.y0, g.y1, g.H, H)];

export const aggiunte = ({ pdf, N, gruppi }) => ({
  async fai(f) {
    const doc = await loadLib(f.bytes),
      pagine = doc.getPages(),
      piano = pianoDi({ N, gruppi }, pagine.length);
    if (!piano.some(l => l.length)) return { niente: 'non ha le pagine con le aggiunte' };
    const fogli = await doc.embedPdf(
      pdf,
      gruppi.map((_, k) => k),
    );
    piano.forEach((l, j) => {
      const page = pagine[j],
        T = pageTransform(page);
      for (const g of l) {
        const [dx, dy] = sposta(g, T.dw, T.dh),
          p = T(dx, dy + g.H);
        page.drawPage(fogli[g.k], { x: p.x, y: p.y, rotate: degrees(T.rot) });
      }
    });
    return { bytes: await saveDoc(doc) };
  },
});

/* gli stessi elementi come li tiene Modifica, sulle pagine di un altro documento: con la matita si riaprono e si spostano.
   null: la ricetta è di prima della 2.77, che teneva solo il disegno */
export async function elementiSu({ its, img, N, gruppi }, bytes) {
  if (!its) return null;
  const pagine = (await loadLib(bytes)).getPages().map(p => pageTransform(p)),
    l = JSON.parse(its),
    vivo = new Map();
  for (const [id, { bytes: b, type, name }] of Object.entries(img)) {
    const file = new File([b], name, { type });
    vivo.set(id, { file, url: await urlDi(file) });
  }
  let n = Math.max(0, ...l.flat().map(it => +/\d+$/.exec(it.id)?.[0] || 0));
  const stato = pianoDi({ N, gruppi }, pagine.length).map((gg, j) =>
    gg.flatMap(g => {
      const [dx, dy] = sposta(g, pagine[j].dw, pagine[j].dh),
        ids = new Map(l[g.k].map(it => [it.id, `${it.id.replace(/\d+$/, '')}${++n}`]));
      return l[g.k].map(it => {
        const x = { ...it, id: ids.get(it.id) };
        for (const k of ['inGrid', 'coverOf']) if (ids.has(it[k])) x[k] = ids.get(it[k]);
        if (it.points) x.points = it.points.map(([a, b]) => [a + dx, b + dy]);
        for (const [k, d] of [
          ['x', dx],
          ['x1', dx],
          ['x2', dx],
          ['y', dy],
          ['y1', dy],
          ['y2', dy],
        ])
          if (typeof it[k] === 'number') x[k] = it[k] + d;
        return x;
      });
    }),
  );
  return { state: JSON.stringify(stato), vivo: vivo.size ? vivo : null };
}
const urlDi = file =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.readAsDataURL(file);
  });
