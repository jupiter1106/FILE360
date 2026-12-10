import { Busy, carica, clamp, loadImage, modal, renderPageCanvas } from './00-avvio.js';
import { openPdf } from './attrezzi-pdf.js';
import { h, ic } from './fondamenta.js';
import { decodeImageFile } from './immagini.js';
/* =====================================================================
   Una parte di un file: scegliere un riquadro su un'immagine o su una pagina, e aprire un file di qualsiasi formato
   (PDF, immagine, Word, Excel, PowerPoint…) come pagine da cui prendere una parte, come immagine o come testo.
   Serve a Modifica PDF («Da un altro file» e «Ritaglia immagine»). Tutto resta nel browser.
   ===================================================================== */
/* ---------- scegli un riquadro su un'immagine: per ritagliare un'immagine inserita e per prendere una parte da un
   altro file. Si trascina sull'immagine; il riquadro si può rifare. Restituisce { azione, r: {x,y,w,h} in pixel della
   sorgente } oppure null. ---------- */
export function scegliRiquadro(src, { titolo, nota, azioni, tutto = false, sopra = null }) {
  return new Promise(fine => {
    const Wc = src.width, Hc = src.height;
    const z = Math.min(1, 720 / Wc, Math.max(200, innerHeight * 0.58) / Hc);
    const vw = Math.max(1, Math.round(Wc * z)), vh = Math.max(1, Math.round(Hc * z));
    const vista = h('canvas', { class: 'rq-img', width: vw, height: vh }); vista.getContext('2d').drawImage(src, 0, 0, vw, vh);
    let r = tutto ? { x: 0, y: 0, w: vw, h: vh } : null;
    const sel = h('div', { class: 'rq-sel', hidden: !r }), ombra = h('div', { class: 'rq-ombra', hidden: !r });
    const area = h('div', { class: 'rq-area', style: { width: vw + 'px', height: vh + 'px' } }, vista, ombra, sel);
    const disegna = () => { sel.hidden = ombra.hidden = !r; bottoni.forEach(b => { b.disabled = !r || r.w < 4 || r.h < 4; }); if (!r) return; Object.assign(sel.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); ombra.style.clipPath = `polygon(0 0,100% 0,100% 100%,0 100%,0 0,${r.x}px ${r.y}px,${r.x}px ${r.y + r.h}px,${r.x + r.w}px ${r.y + r.h}px,${r.x + r.w}px ${r.y}px,${r.x}px ${r.y}px)`; };
    area.addEventListener('pointerdown', e => {
      e.preventDefault(); const q = area.getBoundingClientRect(), x0 = clamp(e.clientX - q.left, 0, vw), y0 = clamp(e.clientY - q.top, 0, vh);
      try { area.setPointerCapture(e.pointerId); } catch { }
      const muovi = ev => { const x = clamp(ev.clientX - q.left, 0, vw), y = clamp(ev.clientY - q.top, 0, vh); r = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) }; disegna(); };
      const su = () => { area.removeEventListener('pointermove', muovi); area.removeEventListener('pointerup', su); area.removeEventListener('pointercancel', su); if (r && (r.w < 4 || r.h < 4)) { r = null; disegna(); } };
      area.addEventListener('pointermove', muovi); area.addEventListener('pointerup', su); area.addEventListener('pointercancel', su);
    });
    let scelto = null;
    const bottoni = azioni.map(a => h('button', { type: 'button', class: 'btn ' + (a.primo ? 'primary' : ''), 'data-azione': a.id, onclick: () => { if (!r) return; scelto = { azione: a.id, r: { x: Math.round(r.x / z), y: Math.round(r.y / z), w: Math.max(1, Math.round(r.w / z)), h: Math.max(1, Math.round(r.h / z)) } }; m.close(); } }, a.icona ? ic(a.icona, 15) : null, a.testo));
    const m = modal([h('h3', {}, titolo), nota ? h('p', { class: 'small muted' }, nota) : null, sopra, h('div', { class: 'rq-box' }, area),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px', flexWrap: 'wrap' } },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => m.close() }, 'Annulla'), ...bottoni)], { width: Math.max(420, vw + 48), cls: 'rq-modal', onClose: () => fine(scelto) });
    disegna();
  });
}
export const ritaglioCanvas = (src, r) => { const c = h('canvas', { width: r.w, height: r.h }); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, r.w, r.h); x.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); return c; };


// apre il file come pagine: { pagine, pagina(n) → { canvas, s (pixel per punto), testo(riquadro) } }
export async function apriFonte(file) {
  const DPI = 200;
  let fonte;   // { pagine, pagina(n) → { canvas, s (pixel per punto), testo(r) } }
  Busy.show('Apertura di «' + file.name + '»…');
  try {
    const pdfDa = async bytes => {
      const d = await openPdf(new File([bytes], file.name.replace(/\.[^.]+$/, '') + '.pdf', { type: 'application/pdf' }));
      return { pagine: d.numPages, pagina: async n => {
        const g = await renderPageCanvas(d.pdfjs, n, DPI, { maxPixels: 16e6 }), s = g.scale;
        const p = await d.pdfjs.getPage(n), vp = p.getViewport({ scale: s }), tc = await p.getTextContent();
        // le parole del PDF dentro il riquadro, nell'ordine di lettura (righe dall'alto, parole da sinistra)
        const testo = r => {
          const ws = [];
          for (const t of tc.items) {
            if (!t.str || !t.str.trim()) continue;
            const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
            const hh = Math.hypot(t.transform[2], t.transform[3]) * s || 10, ww = (t.width || 0) * s;
            const cx = x + ww / 2, cy = y - hh / 2;
            if (cx < r.x || cx > r.x + r.w || cy < r.y || cy > r.y + r.h) continue;
            ws.push({ x, x1: x + ww, y, hh, t: t.str });
          }
          ws.sort((a, b) => a.y - b.y || a.x - b.x);
          const righe = [];
          for (const w of ws) { const l = righe[righe.length - 1]; if (l && Math.abs(l.y - w.y) < Math.min(l.hh, w.hh) * 0.5) l.w.push(w); else righe.push({ y: w.y, hh: w.hh, w: [w] }); }
          return righe.map(l => { l.w.sort((a, b) => a.x - b.x); let o = ''; let fine = null; for (const w of l.w) { if (fine != null && !/\s$/.test(o) && !/^\s/.test(w.t) && w.x - fine > w.hh * 0.15) o += ' '; o += w.t; fine = w.x1; } return o.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join('\n');
        };
        return { canvas: g.canvas, s, testo };
      } };
    };
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') fonte = await pdfDa(new Uint8Array(await file.arrayBuffer()));
    else if (/^image\//.test(file.type) || /\.(jpe?g|jfif|png|heic|heif|tiff?|webp|gif|bmp|avif)$/i.test(file.name)) {
      const fr = (await decodeImageFile(file))[0], im = await loadImage(fr.url);
      const c = h('canvas', { width: im.naturalWidth, height: im.naturalHeight }); c.getContext('2d').drawImage(im, 0, 0); URL.revokeObjectURL(fr.url);
      fonte = { pagine: 1, pagina: async () => ({ canvas: c, s: 96 / 72, testo: () => '' }) };
    } else {
      const { OfficePdf } = await carica('OfficePdf');
      if (!OfficePdf.LABEL[OfficePdf.KIND(file.name)]) throw new Error(`«${file.name}»: formato non supportato. Usa un PDF, un’immagine o un file Word, Excel o PowerPoint.`);
      fonte = await pdfDa((await OfficePdf.convert(file, {}, m => Busy.set(null, 'Preparo «' + file.name + '»: ' + m + '…'))).bytes);
    }
  } finally { Busy.hide(); }
  return fonte;
}
