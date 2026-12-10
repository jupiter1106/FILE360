import { OCRPrep } from './ocr-preparazione.js';
import { scanKitBordi } from './scan-kit/bordi.js';
import { scanKitFoglio } from './scan-kit/foglio.js';
import { scanKitPagina } from './scan-kit/pagina.js';
import { scanKitRaddrizza } from './scan-kit/raddrizza.js';
import { statoScanKit } from './scan-kit/stato.js';
/* =====================================================================
   Migliora scansioni e foto: ritaglio e prospettiva delle foto dei documenti, ombre e colore della
   carta tolti, testo raddrizzato, grigi o bianco e nero nitido, PDF leggero. Anteprima prima/dopo
   con il cursore. Le pagine si elaborano in parallelo (worker), con la stessa resa dell'anteprima.
   ===================================================================== */
export function makeScanKit(OCRPrep) {
  // lo stato del motore, condiviso con le parti della cartella scan-kit/ (stato.js e le fabbriche)
  const sk = statoScanKit();
  sk.OCRPrep = OCRPrep;
  sk.boxBlur = boxBlur;
  sk.otsu = otsu;
  sk.hull = hull;
  scanKitFoglio(sk);
  scanKitBordi(sk);
  scanKitRaddrizza(sk);
  scanKitPagina(sk);

  const newCanvas = (w, hh) => {
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = hh;
      return c;
    }
    return new OffscreenCanvas(w, hh);
  };
  sk.newCanvas = newCanvas;
  const lum = (d, n) => {
    const g = new Uint8ClampedArray(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    return g;
  };
  sk.lum = lum;
  function boxBlur(g, w, hh, r) {
    const t = new Float32Array(g.length),
      o = new Uint8ClampedArray(g.length);
    for (let y = 0; y < hh; y++) {
      let s = 0,
        n = 0;
      for (let x = -r; x < w + r; x++) {
        if (x + r < w) {
          s += g[y * w + x + r];
          n++;
        }
        if (x - r - 1 >= 0) {
          s -= g[y * w + x - r - 1];
          n--;
        }
        if (x >= 0 && x < w) t[y * w + x] = s / n;
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0,
        n = 0;
      for (let y = -r; y < hh + r; y++) {
        if (y + r < hh) {
          s += t[(y + r) * w + x];
          n++;
        }
        if (y - r - 1 >= 0) {
          s -= t[(y - r - 1) * w + x];
          n--;
        }
        if (y >= 0 && y < hh) o[y * w + x] = s / n;
      }
    }
    return o;
  }
  function otsu(g) {
    const hist = new Float64Array(256);
    for (const v of g) hist[v]++;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0,
      sB = 0,
      best = 0,
      t = 128;
    const N = g.length;
    for (let i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = N - wB;
      if (!wF) break;
      sB += i * hist[i];
      const mB = sB / wB,
        mF = (sum - sB) / wF,
        v = wB * wF * (mB - mF) ** 2;
      if (v > best) {
        best = v;
        t = i;
      }
    }
    return t;
  }
  const area = q =>
    Math.abs(
      q.reduce((s, p, i) => {
        const n = q[(i + 1) % q.length];
        return s + p[0] * n[1] - n[0] * p[1];
      }, 0),
    ) / 2;
  sk.area = area;
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [],
      up = [];
    for (const p of pts) {
      while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
      lo.push(p);
    }
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
      up.push(p);
    }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  // bianco e nero a 1 bit per pixel (0 = nero), righe allineate al byte
  function pack1(canvas) {
    const w = canvas.width,
      hh = canvas.height,
      d = canvas.getContext('2d').getImageData(0, 0, w, hh).data,
      rb = Math.ceil(w / 8),
      o = new Uint8Array(rb * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] > 127) o[y * rb + (x >> 3)] |= 0x80 >> (x & 7);
    return o;
  }
  async function encode(canvas, type, q) {
    if (canvas.convertToBlob) return new Uint8Array(await (await canvas.convertToBlob({ type, quality: q })).arrayBuffer());
    return new Promise((res, rej) =>
      canvas.toBlob(b => (b ? b.arrayBuffer().then(a => res(new Uint8Array(a))) : rej(new Error('immagine non creata'))), type, q),
    );
  }
  return {
    findQuad: sk.findQuad,
    quadSize: sk.quadSize,
    warp: sk.warp,
    enhance: sk.enhance,
    process: sk.process,
    pack1,
    encode,
    _t: { edgeMap: sk.edgeMap, scoreQuad: sk.scoreQuad, houghLines: sk.houghLines, sideSupport: sk.sideSupport, edgeRun: sk.edgeRun },
  };
}
export const ScanKit = makeScanKit(OCRPrep);
// il motore come testo, per i worker (dove i nomi del programma non esistono): lo stato e le parti con i nomi con cui
// makeScanKit le chiama (dopo la build sono gli stessi: le parti stanno nello stesso pezzo di codice, perché le importa
// solo questo modulo), poi la chiusura. OCRPrep deve già esistere nel worker
export const sorgenteScanKit = () =>
  [statoScanKit, scanKitFoglio, scanKitBordi, scanKitRaddrizza, scanKitPagina].map(f => `const ${f.name} = ${f};\n`).join('') +
  `const ScanKit = (${makeScanKit})(OCRPrep);\n`;
