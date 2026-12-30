/* file360 · Seconda lettura dell'OCR: il lavoratore (PP-OCRv6 small ridotto alle lettere latine, con ONNX Runtime Web).
   Sul sito sta in /tess/seconda-1/ accanto al motore e al modello (tools/sitegen.py); la pagina lo avvia solo quando una
   scansione ha parole incerte (src/app/ocr-seconda.js). Riceve ritagli in grigi, restituisce caratteri e sicurezza:
   niente rete a parte i suoi file, tutti su questo stesso sito. */
import * as ort from './ort.wasm.bundle.min.mjs';

const ALTA = 48; // altezza delle righe con cui il modello è stato addestrato
let pronto = null,
  lettere = null;

const avvia = () =>
  (pronto ||= (async () => {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { wasm: new URL('ort-wasm-simd-threaded.wasm', import.meta.url).href };
    const file = async (nome, come) => {
      const r = await fetch(new URL(nome, import.meta.url));
      if (!r.ok) throw new Error(`${nome}: ${r.status}`);
      return r[come]();
    };
    const [modello, elenco] = await Promise.all([file('modello.onnx', 'arrayBuffer'), file('lettere.json', 'json')]);
    lettere = elenco;
    return ort.InferenceSession.create(new Uint8Array(modello), { executionProviders: ['wasm'] });
  })());

// ritaglio in grigi {w, h, g} → [[carattere, sicurezza]…]
async function leggi(s, { w, h, g }) {
  const larga = Math.max(16, Math.round((w * ALTA) / h));
  const da = new OffscreenCanvas(w, h),
    px = new ImageData(w, h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    px.data[j] = px.data[j + 1] = px.data[j + 2] = g[i];
    px.data[j + 3] = 255;
  }
  da.getContext('2d').putImageData(px, 0, 0);
  const x = new OffscreenCanvas(larga, ALTA).getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(da, 0, 0, larga, ALTA);
  const d = x.getImageData(0, 0, larga, ALTA).data,
    n = ALTA * larga,
    t = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) t[i] = t[i + n] = t[i + 2 * n] = d[i * 4] / 127.5 - 1;
  const uscita = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, ALTA, larga]) }))[s.outputNames[0]];
  const [, passi, classi] = uscita.dims,
    p = uscita.data,
    cs = [];
  let prima = 0;
  for (let i = 0; i < passi; i++) {
    let meglio = 0,
      quale = 0;
    for (let j = 0, o = i * classi; j < classi; j++)
      if (p[o + j] > meglio) {
        meglio = p[o + j];
        quale = j;
      }
    if (quale && quale !== prima) cs.push([lettere[quale], meglio]);
    prima = quale;
  }
  return cs;
}

let coda = Promise.resolve();
self.onmessage = ({ data: { id, ritaglio } }) => {
  coda = coda.then(async () => {
    try {
      const s = await avvia();
      self.postMessage({ id, ok: true, res: ritaglio ? await leggi(s, ritaglio) : true });
    } catch (e) {
      self.postMessage({ id, ok: false, err: String(e?.message || e) });
    }
  });
};
