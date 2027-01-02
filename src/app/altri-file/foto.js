import { pronto } from './passi.js';
import { carica, stripExt } from '../avvio.js';
/* Ricette › una foto o una scansione (JPG, PNG, HEIC, TIFF, WebP) arrivata nella cartella: si trova il foglio, si raddrizza, si gira nel
   verso giusto e si rende cercabile, come con «Migliora» e «Rendi ricercabile». La foto resta dov'è. → il PDF, come File */
export const FOTO = /\.(?:jpe?g|png|heic|heif|tiff?|webp)$/i;
const SCELTE = { mode: 'color', crop: true, deskew: true, orient: true, size: 'a4', quality: 'light', output: 'one' };
export async function fotoInPdf(file, motori) {
  const { ScanWork, decodeImageFile, miglioraPagine } = await carica('ScanWork', 'decodeImageFile', 'miglioraPagine'),
    base = stripExt(file.name),
    pagine = (await decodeImageFile(file)).map(fr => ({ kind: 'img', fr, file: base, rot: 0, crop: null })),
    f = { nome: base + '.pdf', base, bytes: null };
  try {
    f.bytes = (await miglioraPagine(pagine, { ...SCELTE })).outs[0].bytes;
  } finally {
    ScanWork.close();
  }
  // senza testo (un paesaggio, un disegno) resta un PDF con la foto
  const r = await pronto({ tipo: 'scelte', label: '', tool: 'ocr', che: '', dati: { passo: { fai: 'ocr' }, N: 1 } }).fai(f, motori);
  return new File([r.bytes || f.bytes], f.nome, { type: 'application/pdf', lastModified: file.lastModified });
}
