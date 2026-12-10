import { canvasToBytes, loadImage } from './00-avvio.js';
import { h } from './fondamenta.js';
import { PDFDocument, UTIF, degrees, heic2any, librerie } from './librerie.js';
/* Immagini: lettura (anche HEIC e TIFF), orientamento, impaginazione in PDF */
export function sniffImage(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a)) return 'tiff';
  const s = String.fromCharCode(...b.subarray(0, 16));
  if (s.slice(4, 8) === 'ftyp') {
    const brand = s.slice(8, 12);
    if (/^avi[fs]/.test(brand)) return 'avif';
    if (/^(hei[cxms]|hev[cxms]|mif1|msf1)/.test(brand)) return 'heic';
  }
  if (s.startsWith('GIF8')) return 'gif';
  if (s.startsWith('BM')) return 'bmp';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'webp';
  return 'other';
}

/* EXIF orientation of a JPEG (1 = normal) */
function exifOrientation(b) {
  try {
    let i = 2;
    while (i + 4 < b.length) {
      if (b[i] !== 0xff) return 1;
      const marker = b[i + 1],
        len = (b[i + 2] << 8) | b[i + 3];
      if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
        const t = i + 10,
          le = b[t] === 0x49;
        const u16 = o => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
        const u32 = o =>
          le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
        const ifd = t + u32(t + 4),
          n = u16(ifd);
        for (let k = 0; k < n; k++) {
          const e = ifd + 2 + k * 12;
          if (u16(e) === 0x0112) return u16(e + 8) || 1;
        }
        return 1;
      }
      if (marker === 0xda) return 1;
      i += 2 + len;
    }
  } catch {}
  return 1;
}

function workersUsable() {
  return (
    _workerProbe ||
    (_workerProbe = new Promise(res => {
      try {
        if (window.__heic2any__worker && window.__heic2any__worker.__broken) return res(false);
        const w = new Worker(URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' })));
        const t = setTimeout(() => {
          try {
            w.terminate();
          } catch {}
          res(false);
        }, 2500);
        w.onmessage = () => {
          clearTimeout(t);
          w.terminate();
          res(true);
        };
        w.onerror = () => {
          clearTimeout(t);
          res(false);
        };
      } catch {
        res(false);
      }
    }))
  );
}

async function heicInPage() {
  if (window.__heicFake) return;
  const err = new Error('la conversione HEIC è bloccata da questo ambiente: apri file360 direttamente in Chrome, Edge o Firefox.');
  err.inPage = true;
  if (!window.__heicWorkerBlob) throw err;
  const code = await window.__heicWorkerBlob.text();
  const listeners = [];
  window.__heicPost = d =>
    listeners.slice().forEach(fn => {
      try {
        fn({ data: d });
      } catch (e) {
        console.error(e);
      }
    });
  const s = document.createElement('script');
  s.textContent =
    'window.__heicInit=function(){var onmessage;var postMessage=function(d){window.__heicPost(d)};var importScripts;\n' + code + '\n;return onmessage};';
  document.head.append(s);
  s.remove();
  if (typeof window.__heicInit !== 'function') throw err;
  let handler;
  try {
    handler = window.__heicInit();
  } catch (e) {
    console.error(e);
    throw err;
  }
  if (typeof handler !== 'function') throw err;
  window.__heicFake = true;
  window.__heic2any__worker = {
    postMessage(data) {
      setTimeout(() => {
        try {
          handler({ data });
        } catch (e) {
          window.__heicPost({ id: data.id, imageDataArr: [], error: String(e) });
        }
      }, 30);
    },
    addEventListener(t, fn) {
      if (t === 'message') listeners.push(fn);
    },
    removeEventListener() {},
    terminate() {},
  };
  console.info('file360: HEIC convertito nella pagina (worker bloccato)');
}

async function frameFromBlob(blob, type, exif = 1) {
  const url = URL.createObjectURL(blob);
  try {
    const im = await loadImage(url);
    return { blob, type, exif, url, w: im.naturalWidth, h: im.naturalHeight };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/* returns an array of frames (multi-page TIFF / HEIC sequences give more than one) */
export async function decodeImageFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length) throw new Error(`«${file.name}» è vuoto.`);
  const kind = sniffImage(bytes);
  const fail = what => new Error(`«${file.name}»: ${what}`);
  if (kind === 'heic') {
    try {
      return [await frameFromBlob(new Blob([bytes], { type: 'image/heic' }), 'other')];
    } catch {
      /* browser senza HEIC nativo */
    }
    try {
      await librerie('heic');
    } catch (e) {
      throw fail(e.message);
    }
    const conv = () => heic2any({ blob: new Blob([bytes], { type: 'image/heic' }), toType: 'image/jpeg', quality: 0.92, multiple: true });
    let out;
    try {
      if (!(await workersUsable())) await heicInPage();
      try {
        out = await withTimeout(conv(), 60000);
      } catch (e) {
        if (e !== TIMEOUT || window.__heicFake) throw e;
        await heicInPage();
        out = await conv();
      }
    } catch (e) {
      console.error(e);
      throw fail(e && e.inPage ? e.message : 'impossibile leggere la foto HEIC (file danneggiato o variante non supportata).');
    }
    const list = Array.isArray(out) ? out : [out];
    const frames = [];
    for (const b of list) frames.push(await frameFromBlob(b, 'jpg', 1));
    return frames;
  }
  if (kind === 'tiff') {
    try {
      await librerie('utif');
    } catch (e) {
      throw fail(e.message);
    }
    let ifds;
    try {
      ifds = UTIF.decode(bytes.buffer);
    } catch (e) {
      console.error(e);
      throw fail('TIFF non leggibile.');
    }
    const frames = [];
    for (const ifd of ifds) {
      try {
        UTIF.decodeImage(bytes.buffer, ifd, ifds);
        if (!ifd.width || !ifd.height) continue;
        const rgba = UTIF.toRGBA8(ifd);
        const c = h('canvas', { width: ifd.width, height: ifd.height });
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        const tmp = h('canvas', { width: ifd.width, height: ifd.height });
        tmp
          .getContext('2d')
          .putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, ifd.width * ifd.height * 4), ifd.width, ifd.height), 0, 0);
        ctx.drawImage(tmp, 0, 0);
        const bw = ifd.t258 && ifd.t258[0] === 1;
        const out = await canvasToBytes(c, bw ? 'image/png' : 'image/jpeg', 0.92);
        frames.push(await frameFromBlob(new Blob([out], { type: bw ? 'image/png' : 'image/jpeg' }), bw ? 'png' : 'jpg', 1));
        c.width = c.height = tmp.width = tmp.height = 0;
      } catch (e) {
        console.warn('pagina TIFF saltata', e);
      }
    }
    if (!frames.length) throw fail('TIFF senza immagini leggibili.');
    return frames;
  }
  const mime =
    { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', avif: 'image/avif' }[kind] ||
    file.type ||
    'application/octet-stream';
  const blob = new Blob([bytes], { type: mime });
  try {
    return [await frameFromBlob(blob, kind === 'jpg' || kind === 'png' ? kind : 'other', kind === 'jpg' ? exifOrientation(bytes) : 1)];
  } catch {
    throw fail('formato immagine non riconosciuto o non supportato da questo browser.');
  }
}

/* Embeds a frame. rot = extra clockwise rotation chosen by the user.
   Returns { img, vw, vh, theta }: visual (upright) size and the pdf-lib rotation to apply. */
export async function embedFrame(pdf, fr, { rot = 0, quality = 'orig' } = {}) {
  const cwExif = EXIF_ROT[fr.exif];
  if (quality === 'orig' && (fr.type === 'png' || (fr.type === 'jpg' && cwExif != null))) {
    try {
      const raw = new Uint8Array(await fr.blob.arrayBuffer());
      const img = fr.type === 'jpg' ? await pdf.embedJpg(raw) : await pdf.embedPng(raw);
      const cw = ((fr.type === 'jpg' ? cwExif : 0) + rot) % 360;
      return { img, vw: cw % 180 ? img.height : img.width, vh: cw % 180 ? img.width : img.height, theta: (360 - cw) % 360 };
    } catch (e) {
      console.warn('incorporamento diretto non riuscito, uso la conversione', e);
    }
  }
  // canvas path: the browser applies EXIF orientation when drawing
  const im = await loadImage(fr.url);
  let nw = im.naturalWidth,
    nh = im.naturalHeight;
  let k = 1;
  if (quality === 'small') k = Math.min(1, 2000 / Math.max(nw, nh));
  if (nw * nh * k * k > 40e6) k = Math.sqrt(40e6 / (nw * nh));
  const w = Math.max(1, Math.round(nw * k)),
    hh = Math.max(1, Math.round(nh * k));
  const c = h('canvas', { width: rot % 180 ? hh : w, height: rot % 180 ? w : hh });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(im, -w / 2, -hh / 2, w, hh);
  const lossless = quality === 'orig' && (fr.type === 'png' || /gif|bmp/.test(fr.blob.type));
  const out = await canvasToBytes(c, lossless ? 'image/png' : 'image/jpeg', quality === 'small' ? 0.8 : 0.92);
  const img = lossless ? await pdf.embedPng(out) : await pdf.embedJpg(out);
  const res = { img, vw: c.width, vh: c.height, theta: 0 };
  c.width = c.height = 0;
  return res;
}

/* page geometry for a visual image size; returns page size + image box (PDF coords, origin bottom-left) */
export function layoutImage(vw, vh, { size = 'a4', orient = 'auto', margin = 'small' } = {}) {
  const m = typeof margin === 'number' ? margin : (MARGINS[margin] ?? 0);
  let pw, ph;
  if (size === 'fit') {
    const L = Math.min(842, Math.max(vw, vh) * 0.75),
      s = L / Math.max(vw, vh);
    pw = vw * s + 2 * m;
    ph = vh * s + 2 * m;
  } else {
    [pw, ph] = PAGE_SIZES[size] || PAGE_SIZES.a4;
    const land = orient === 'landscape' || (orient === 'auto' && vw > vh);
    if (land) [pw, ph] = [ph, pw];
  }
  const s = Math.min((pw - 2 * m) / vw, (ph - 2 * m) / vh);
  const dw = vw * s,
    dh = vh * s;
  return { pw, ph, bx: (pw - dw) / 2, by: (ph - dh) / 2, dw, dh };
}

export async function imagesToPdfFile(files, name) {
  const pdf = await PDFDocument.create();
  for (const f of files) for (const fr of await decodeImageFile(f)) await addFramePage(pdf, fr, { size: 'fit', margin: 'none' });
  return new File([await pdf.save()], name, { type: 'application/pdf' });
}

export const EXIF_ROT = { 1: 0, 3: 180, 6: 90, 8: 270 };

/* --- HEIC: heic2any decodes in a background worker; when the browser blocks it we run the same decoder in the page --- */
export const TIMEOUT = Symbol('timeout');

export const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(TIMEOUT), ms))]);

export let _workerProbe = null;

export const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55] };

export const MARGINS = { none: 0, small: 20, large: 50 };

function drawEmbedded(page, e, L) {
  const W = e.theta % 180 ? L.dh : L.dw,
    H = e.theta % 180 ? L.dw : L.dh;
  const pos = { 0: [L.bx, L.by], 90: [L.bx + H, L.by], 180: [L.bx + W, L.by + H], 270: [L.bx, L.by + W] }[e.theta];
  page.drawImage(e.img, { x: pos[0], y: pos[1], width: W, height: H, rotate: degrees(e.theta) });
}

export async function addFramePage(pdf, fr, opts = {}) {
  const e = await embedFrame(pdf, fr, opts);
  const L = layoutImage(e.vw, e.vh, opts);
  const page = pdf.addPage([L.pw, L.ph]);
  drawEmbedded(page, e, L);
  return page;
}
