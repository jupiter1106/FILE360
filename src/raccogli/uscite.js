import { canvasToBytes, carica, stampa } from '../app/avvio.js';
import { h } from '../app/fondamenta.js';
import { withBusy } from '../app/lavori.js';
import { Activity } from '../app/ricette-cloud-attivita.js';
import { showResultNow } from '../app/risultato.js';
import { docxDi } from './docx.js';
import { COLORI } from './parti.js';
/* Evidenzia e raccogli · ciò che si porta via: Word, PDF, l'originale evidenziato, schede; e i ritagli della pagina */
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const sicuro = n => n.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'documento';

// un pezzo della pagina come immagine nitida: { bytes, tipo, w, h } (misure in punti)
export async function ritaglio(pdfjs, p, [x0, y0, x1, y1]) {
  const pg = await pdfjs.getPage(p),
    w = x1 - x0,
    hh = y1 - y0,
    k = Math.min(220 / 72, Math.sqrt(9e6 / (w * hh))),
    vp = pg.getViewport({ scale: k, offsetX: -x0 * k, offsetY: -y0 * k }),
    c = h('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(hh * k)) }),
    g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: g, viewport: vp }).promise;
  let bytes = await canvasToBytes(c, 'image/png'),
    tipo = 'image/png';
  if (bytes.length > 350e3) {
    const j = await canvasToBytes(c, 'image/jpeg', 0.9);
    if (j.length < bytes.length * 0.7) [bytes, tipo] = [j, 'image/jpeg'];
  }
  c.width = c.height = 0;
  return { bytes, tipo, w, h: hh };
}
// un'immagine incollata o scelta: sempre PNG o JPEG, alla misura con cui sta nel foglio
export async function daImmagine(file) {
  const bmp = await createImageBitmap(file),
    k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)),
    c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }),
    foto = file.type === 'image/jpeg';
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const larga = Math.min(420, bmp.width * 0.75);
  return {
    bytes: await canvasToBytes(c, foto ? 'image/jpeg' : 'image/png', 0.9),
    tipo: foto ? 'image/jpeg' : 'image/png',
    w: larga,
    h: (larga * bmp.height) / bmp.width,
  };
}

export function creaUscite({ S, foglio, figure, nome, aggiorna }) {
  const word = () => {
    aggiorna();
    return docxDi(foglio.el, { figure, titolo: nome(), fonti: S.opz.fonti, bordi: S.opz.bordi });
  };
  const pdf = async () => {
    const { OfficePdf } = await carica('OfficePdf'),
      r = await OfficePdf.convert(new File([await word()], 'raccolta.docx', { type: DOCX }));
    return r.bytes;
  };
  // la finestra di sempre, ma il risultato non diventa una versione del documento aperto
  const mostra = (o, opz) => {
    try {
      Activity.result([o], opz);
    } catch (e) {
      console.warn(e);
    }
    showResultNow([o], { ...opz, noNext: true, _fromJob: true });
  };
  const quante = () => {
    const n = S.it.filter(x => !x.nota).length;
    return n === 1 ? '1 parte raccolta' : n + ' parti raccolte';
  };
  return {
    async word() {
      const bytes = await withBusy('Preparo il documento Word…', word);
      if (bytes) mostra({ name: sicuro(nome()) + '.docx', bytes, type: DOCX, info: quante() }, { title: 'Il tuo documento è pronto' });
    },
    async pdf() {
      const bytes = await withBusy('Preparo il PDF…', pdf);
      if (bytes) mostra({ name: sicuro(nome()) + '.pdf', bytes, type: 'application/pdf', info: quante() }, { title: 'Il tuo documento è pronto' });
    },
    async stampa() {
      const bytes = await withBusy('Preparo la stampa…', pdf);
      if (bytes) stampa({ name: sicuro(nome()) + '.pdf', bytes, type: 'application/pdf' });
    },
    // le evidenziature nel PDF di partenza, vere: si vedono e si cambiano anche in Acrobat e in Anteprima
    async originale(d) {
      const bytes = await withBusy('Evidenzio l’originale…', async () => {
        const { Annota } = await carica('Annota'),
          segni = [];
        for (const x of S.it)
          if (x.d === d.id)
            for (const z of x.pz) {
              const { vp } = await d.L.misura(z.p);
              segni.push({ kind: 'highlight', page: z.p, vp, quads: z.qs || [z.q], color: COLORI[x.c].tinta, text: S.nomi[x.c] });
            }
        return Annota.save(d.doc.bytes, segni, '');
      });
      if (bytes)
        mostra(
          { name: sicuro(d.nome) + '-evidenziato.pdf', bytes, type: 'application/pdf', info: 'originale con le evidenziature' },
          { title: 'Originale evidenziato' },
        );
    },
  };
}

/* le evidenziature che il PDF ha già (Acrobat, Anteprima, un altro programma): [{ p, a, z, c, nota }], in ordine */
export async function giaEvidenziate(d, { avanza = () => {}, vivo = () => true, conta = false } = {}) {
  const out = [];
  let n = 0;
  for (let p = 1; p <= d.doc.numPages && vivo(); p++) {
    avanza(p / d.doc.numPages);
    const pg = await d.doc.pdfjs.getPage(p),
      an = (await pg.getAnnotations()).filter(a => /^(Highlight|Underline|Squiggly)$/.test(a.subtype) && a.quadPoints?.length);
    n += an.length;
    if (conta || !an.length) continue;
    const m = await d.L.pagina(p),
      { vp } = await d.L.misura(p);
    for (const a of an) {
      const quads = a.quadPoints.map(q => {
        const pt = q.map(v => vp.convertToViewportPoint(v.x, v.y));
        return [Math.min(...pt.map(v => v[0])), Math.min(...pt.map(v => v[1])), Math.max(...pt.map(v => v[0])), Math.max(...pt.map(v => v[1]))];
      });
      const prese = [];
      m.parole.forEach((w, i) => {
        const x = (w.q[0] + w.q[2]) / 2,
          y = (w.q[1] + w.q[3]) / 2;
        if (quads.some(q => x > q[0] && x < q[2] && y > q[1] && y < q[3])) prese.push(i);
      });
      if (!prese.length) {
        // sopra una figura non ci sono parole: la figura diventa un ritaglio
        const q = [Math.min(...quads.map(q => q[0])), Math.min(...quads.map(q => q[1])), Math.max(...quads.map(q => q[2])), Math.max(...quads.map(q => q[3]))];
        if (q[2] - q[0] > 20 && q[3] - q[1] > 20) out.push({ p, q, c: piuVicino(a.color) });
        continue;
      }
      const tratti = [];
      for (const i of prese) {
        const t = tratti.at(-1);
        if (t && i - t[1] <= 2) t[1] = i;
        else tratti.push([i, i]);
      }
      const nota = String(a.contentsObj?.str || a.contents || '').trim();
      tratti.forEach(([i, j], k) => out.push({ p, a: i, z: j, c: piuVicino(a.color), nota: k ? '' : nota }));
    }
  }
  return conta ? n : out;
}
function piuVicino(rgb) {
  if (!rgb) return 0;
  const tinta = ([r, g, b]) => {
    const M = Math.max(r, g, b),
      d = M - Math.min(r, g, b) || 1;
    return ((M === r ? (g - b) / d + 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6) * 60;
  };
  const t = tinta(rgb),
    delle = COLORI.map(c => tinta([1, 3, 5].map(i => parseInt(c.tinta.slice(i, i + 2), 16))));
  const dist = delle.map(x => Math.min(Math.abs(x - t), 360 - Math.abs(x - t)));
  return dist.indexOf(Math.min(...dist));
}
