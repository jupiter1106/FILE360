import { saveDoc, toast } from '../app/avvio.js';
import { PDFDocument, degrees, librerie } from '../app/librerie.js';
import { ScanWork } from '../app/migliora.js';
import { attesa } from '../telefono.js';
/* Dal telefono, sul computer: la richiesta, le pagine che arrivano, il PDF, le scansioni senza richiesta */
/* =====================================================================
     COMPUTER: la richiesta, le pagine che arrivano, il PDF
     ===================================================================== */
export const RICHIESTE = new Map();

const LIBERE = new WeakMap();

export const liberaDi = can => {
  let r = LIBERE.get(can);
  if (!r) {
    r = raccoltaLibera(can);
    LIBERE.set(can, r);
  }
  return r;
};

export function paginaArrivata(can, x) {
  const m = x.meta || {};
  if (x._preso) return;
  x._preso = true;
  const r = (m.rid && RICHIESTE.get(m.rid)) || liberaDi(can);
  if (x.stato !== 'arrivato') {
    r.errore?.(`la pagina ${m.n || ''} è arrivata diversa: rifai lo scatto`);
    return;
  }
  r.raccolta.aggiungi(x.file, m);
}

/* ---------- le pagine: ritaglio e pulizia sul computer, a piena risoluzione ---------- */
export class Raccolta {
  constructor({ colore = 'color', quando = () => {} } = {}) {
    this.pag = [];
    this.colore = colore;
    this.quando = quando;
    this.seq = 0;
  }
  aggiungi(file, meta = {}) {
    const p = { id: ++this.seq, file, meta, stato: 'lavoro', parti: [], rot: 0 };
    this.pag.push(p);
    this.quando();
    this._lavora(p);
    return p;
  }
  togli(p) {
    this.pag = this.pag.filter(x => x !== p);
    p.parti.forEach(x => x.url && URL.revokeObjectURL(x.url));
    this.quando();
  }
  togliN(n) {
    const p = this.pag.find(x => x.meta.n === n);
    if (p) this.togli(p);
  }
  gira(p) {
    p.rot = (p.rot + 90) % 360;
    this.quando();
  }
  get pronte() {
    return this.pag.every(p => p.stato !== 'lavoro');
  }
  imposta(colore) {
    if (colore === this.colore) return;
    this.colore = colore;
    for (const p of this.pag)
      if (p.meta.modo !== 'foto') {
        p.stato = 'lavoro';
        this._lavora(p);
      }
    this.quando();
  }
  async _lavora(p) {
    const giro = (p.giro = (p.giro || 0) + 1),
      colore = this.colore;
    try {
      const parti = await elabora(p.file, p.meta, colore);
      if (giro !== p.giro || !this.pag.includes(p)) {
        parti.forEach(x => x.url && URL.revokeObjectURL(x.url));
        return;
      }
      p.parti.forEach(x => x.url && URL.revokeObjectURL(x.url));
      p.parti = parti;
      p.stato = 'pronta';
    } catch (e) {
      console.warn(e);
      if (giro === p.giro) {
        p.stato = 'errore';
        p.errore = e.message;
      }
    }
    this.quando();
  }
  // le parti in ordine (Libro: due per scatto; Documento: fronte e retro insieme)
  elenco() {
    const out = [];
    for (const p of this.pag) for (const x of p.parti) out.push({ ...x, rot: p.rot, modo: p.meta.modo, lato: p.meta.lato });
    return out;
  }
  chiudi() {
    for (const p of this.pag) p.parti.forEach(x => x.url && URL.revokeObjectURL(x.url));
    this.pag = [];
  }
}

export async function elabora(file, meta, colore) {
  const bmp = await createImageBitmap(file);
  if (meta.modo === 'foto') {
    const w = bmp.width,
      hh = bmp.height;
    const url = await anteprima(bmp);
    bmp.close?.();
    return [{ blob: file, tipo: 'image/jpeg', w, hh, url }];
  }
  const opts = { mode: colore, crop: 'auto', deskew: true, maxSide: meta.modo === 'scontrino' ? 3200 : 2480, minSide: colore === 'bw' ? 2339 : 0 };
  let r = await ScanWork.run(bmp, opts, 'bitmap');
  // il motore preciso non trova il bordo (foglio bianco su piano chiaro): vale quello visto dal telefono
  if (!r.quad && Array.isArray(meta.quad) && meta.quad.length === 4) {
    r.bmp.close?.();
    r = await ScanWork.run(await createImageBitmap(file), { ...opts, crop: meta.quad }, 'bitmap');
  }
  const src = r.bmp,
    pezzi = [];
  if (meta.modo === 'libro' && src.width > src.height * 1.08) {
    const m = Math.round(src.width / 2);
    pezzi.push([0, 0, m, src.height], [m, 0, src.width - m, src.height]);
  } else pezzi.push([0, 0, src.width, src.height]);
  const out = [];
  for (const [x, y, w, hh] of pezzi) {
    const c = new OffscreenCanvas(w, hh);
    c.getContext('2d').drawImage(src, x, y, w, hh, 0, 0, w, hh);
    const tipo = colore === 'bw' ? 'image/png' : 'image/jpeg',
      blob = await c.convertToBlob({ type: tipo, quality: 0.86 });
    out.push({ blob, tipo, w, hh, url: await anteprima(c) });
  }
  src.close?.();
  return out;
}

async function anteprima(src) {
  const k = 260 / Math.max(src.width, src.height),
    c = new OffscreenCanvas(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }));
}

const nomeScansione = () => {
  const d = new Date();
  return `Scansione ${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
};

// il PDF: A4 nel verso della pagina; scontrini alla loro misura (200 dpi); documento d'identità fronte e retro su un A4 a grandezza vera
export async function inPdf(raccolta) {
  await librerie('pdflib');
  const pdf = await PDFDocument.create(),
    L = raccolta.elenco();
  const emb = async x =>
    x.tipo === 'image/png' ? pdf.embedPng(new Uint8Array(await x.blob.arrayBuffer())) : pdf.embedJpg(new Uint8Array(await x.blob.arrayBuffer()));
  for (let i = 0; i < L.length; i++) {
    const x = L[i];
    if (x.modo === 'documento') {
      // fronte e retro (quando c'è) sulla stessa pagina, 85,6 mm di larghezza come la tessera vera
      const y = L[i + 1] && L[i + 1].modo === 'documento' && x.lato === 'fronte' && L[i + 1].lato === 'retro' ? L[++i] : null;
      const page = pdf.addPage([595.28, 841.89]),
        mm = 72 / 25.4;
      let top = 841.89 - (70 * mm) / 2.2;
      for (const z of [x, y].filter(Boolean)) {
        const im = await emb(z),
          ruota = z.rot % 180 !== 0,
          ar = ruota ? z.hh / z.w : z.w / z.hh,
          W = (ar >= 1 ? 85.6 : 54) * mm,
          H = W / ar;
        const xx = (595.28 - W) / 2;
        top -= H;
        disegnaRuotata(page, im, xx, top, W, H, z.rot);
        top -= 14 * mm;
      }
      continue;
    }
    const ruota = x.rot % 180 !== 0,
      iw = ruota ? x.hh : x.w,
      ih = ruota ? x.w : x.hh;
    const [PW, PH] = x.modo === 'scontrino' ? [(iw / 200) * 72, (ih / 200) * 72] : iw > ih ? [841.89, 595.28] : [595.28, 841.89];
    const page = pdf.addPage([PW, PH]),
      im = await emb(x);
    const k = Math.min(PW / iw, PH / ih),
      dw = iw * k,
      dh = ih * k;
    disegnaRuotata(page, im, (PW - dw) / 2, (PH - dh) / 2, dw, dh, x.rot);
  }
  return new File([await saveDoc(pdf)], nomeScansione() + '.pdf', { type: 'application/pdf' });
}

// un'immagine nel riquadro (x, y, w, h) della pagina, girata di 0/90/180/270 gradi
function disegnaRuotata(page, im, x, y, w, hh, rot) {
  if (!rot) return page.drawImage(im, { x, y, width: w, height: hh });
  const r = ((rot % 360) + 360) % 360;
  if (r === 90) page.drawImage(im, { x, y: y + hh, width: hh, height: w, rotate: degrees(-90) });
  else if (r === 180) page.drawImage(im, { x: x + w, y: y + hh, width: w, height: hh, rotate: degrees(180) });
  else page.drawImage(im, { x: x + w, y, width: hh, height: w, rotate: degrees(90) });
}

export async function inImmagini(raccolta) {
  const L = raccolta.elenco(),
    base = nomeScansione(),
    out = [];
  for (let i = 0; i < L.length; i++) {
    const x = L[i];
    let blob = x.blob,
      tipo = x.tipo;
    if (x.rot) {
      const bm = await createImageBitmap(x.blob),
        r = x.rot % 180 !== 0,
        c = new OffscreenCanvas(r ? bm.height : bm.width, r ? bm.width : bm.height),
        g = c.getContext('2d');
      g.translate(c.width / 2, c.height / 2);
      g.rotate((x.rot * Math.PI) / 180);
      g.drawImage(bm, -bm.width / 2, -bm.height / 2);
      bm.close?.();
      blob = await c.convertToBlob({ type: tipo, quality: 0.9 });
    }
    out.push(
      new File([blob], `${base}${L.length > 1 ? ' ' + String(i + 1).padStart(String(L.length).length, '0') : ''}.${tipo === 'image/png' ? 'png' : 'jpg'}`, {
        type: tipo,
      }),
    );
  }
  return out;
}

/* ---------- scansioni partite dal telefono senza richiesta: un PDF nell'elenco di Invia file ---------- */
function raccoltaLibera(can) {
  const r = { raccolta: new Raccolta({ quando: () => {} }), attese: 0 };
  r.messaggio = async m => {
    if (m.t === 'pag-via') {
      r.raccolta.togliN(m.n);
      return;
    }
    if (m.t !== 'scan-fine' && !(m.t === 'scan-chiuso' && m.n)) return;
    const rac = r.raccolta;
    r.raccolta = new Raccolta({ quando: () => {} });
    // si aspetta che arrivino tutte (il telefono dice quante) e che siano pronte
    const fino = Date.now() + 120e3;
    while (Date.now() < fino && (rac.pag.length < m.n || !rac.pronte)) await attesa(250);
    if (!rac.pag.length) return;
    try {
      const f = await inPdf(rac);
      const x = {
        id: ++can.nId,
        dir: 'in',
        nome: f.name,
        size: f.size,
        tipo: f.type,
        fatti: f.size,
        t0: performance.now(),
        t1: performance.now(),
        file: f,
        stato: 'arrivato',
        verificato: true,
        scansione: true,
      };
      can.file.push(x);
      can._evento('file', x);
    } catch (e) {
      console.warn(e);
      toast('Non riesco a impaginare la scansione: ' + e.message, 'error');
    } finally {
      rac.chiudi();
    }
  };
  return r;
}
