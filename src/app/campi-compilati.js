import { loadLib, pdfSafe, saveDoc } from './avvio.js';
import { PDFLib, StandardFonts, rgb } from './librerie.js';

/* =====================================================================
   Campi del modulo già compilati → testo della pagina.
   Compila scrive nei campi del modulo (anche in quelli che trova da sé negli spazi vuoti). Quel testo sta sopra la pagina,
   nel campo, e Modifica (che lavora sul testo della pagina) non lo vedeva: dopo Compila non si poteva correggere.
   All'apertura in Modifica ogni campo di testo con qualcosa scritto diventa testo della pagina, nello stesso punto e della
   stessa dimensione, e si modifica come tutto il resto. I campi vuoti, le caselle e le firme restano come sono.
   ===================================================================== */

// ci sono campi di testo compilati? (pdf.js li conosce già: niente pdf-lib se non servono)
export async function campiPieni(pdfjs) {
  let tutti = null;
  try {
    tutti = await pdfjs.getFieldObjects();
  } catch {
    return false;
  }
  if (!tutti) return false;
  return Object.values(tutti).some(L => (L || []).some(f => f.type === 'text' && String(f.value ?? '').trim() !== ''));
}

const fontDa = da => {
  const n = (/\/([^\s/]+)\s+[\d.]+\s+Tf/.exec(da) || [])[1] || '';
  const b = /bold|bo\b|hebo|tibo|cobo|-b/i.test(n),
    i = /ital|obl|\bit\b|-i/i.test(n);
  if (/^(tiro|times|tibo|tiit|tibi)|times|serif/i.test(n))
    return b && i ? 'TimesRomanBoldItalic' : b ? 'TimesRomanBold' : i ? 'TimesRomanItalic' : 'TimesRoman';
  if (/^co|cour/i.test(n)) return b && i ? 'CourierBoldOblique' : b ? 'CourierBold' : i ? 'CourierOblique' : 'Courier';
  return b && i ? 'HelveticaBoldOblique' : b ? 'HelveticaBold' : i ? 'HelveticaOblique' : 'Helvetica';
};
const coloreDa = da => {
  let m = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/.exec(da);
  if (m) return rgb(+m[1], +m[2], +m[3]);
  m = /([\d.]+)\s+g(\s|$)/.exec(da);
  return m ? rgb(+m[1], +m[1], +m[1]) : rgb(0, 0, 0);
};

// righe che entrano nella larghezza (a capo tra le parole, come il campo)
function righe(testo, font, size, w, multi) {
  const out = [];
  for (const par of String(testo).split(/\r\n|\r|\n/)) {
    if (!multi) {
      out.push(par);
      continue;
    }
    let r = '';
    for (const p of par.split(/(\s+)/)) {
      const prova = r + p;
      if (r && font.widthOfTextAtSize(prova.trimEnd(), size) > w) {
        out.push(r.trimEnd());
        r = p.trimStart();
      } else r = prova;
    }
    out.push(r);
  }
  return multi ? out : [out.join(' ')];
}

// i byte del PDF con i campi di testo compilati scritti nella pagina; null se non c'era niente da fare
export async function campiInTesto(bytes) {
  const lib = await loadLib(bytes);
  let form;
  try {
    form = lib.getForm();
  } catch {
    return null;
  }
  const pagine = lib.getPages(),
    fonts = new Map();
  const font = async n => {
    if (!fonts.has(n)) fonts.set(n, await lib.embedFont(StandardFonts[n]));
    return fonts.get(n);
  };
  const NM = PDFLib.PDFName.of;
  let fatti = 0;
  for (const f of form.getFields()) {
    if (!(f instanceof PDFLib.PDFTextField)) continue;
    let val = '';
    try {
      val = f.getText() || '';
    } catch {}
    if (!val.trim()) continue;
    const da0 = (() => {
      try {
        return f.acroField.dict.lookup(NM('DA'))?.decodeText?.() || '';
      } catch {
        return '';
      }
    })();
    const multi = f.isMultiline(),
      q = f.getAlignment?.() ?? 0;
    let ok = true;
    for (const w of f.acroField.getWidgets()) {
      const pr = w.P?.(),
        page = pagine.find(p => p.ref === pr) || pagine.find(p => (p.node.Annots()?.asArray() || []).includes(lib.context.getObjectRef(w.dict)));
      if (!page) {
        ok = false;
        continue;
      }
      const r = w.getRectangle(),
        da = (() => {
          try {
            return w.dict.lookup(NM('DA'))?.decodeText?.() || da0;
          } catch {
            return da0;
          }
        })();
      const fn = await font(fontDa(da)),
        pad = 2,
        larg = Math.max(4, r.width - 2 * pad);
      let size = +(/([\d.]+)\s+Tf/.exec(da) || [])[1] || 0;
      if (!size) size = Math.max(6, Math.min(12, multi ? 11 : r.height * 0.68));
      let L = righe(pdfSafe(fn, val), fn, size, larg, multi);
      // a dimensione automatica il testo si stringe finché entra (come fa il campo)
      if (!/([\d.]+)\s+Tf/.test(da) || +(/([\d.]+)\s+Tf/.exec(da) || [])[1] === 0)
        while (size > 4 && Math.max(...L.map(t => fn.widthOfTextAtSize(t, size))) > larg) {
          size -= 0.5;
          L = righe(pdfSafe(fn, val), fn, size, larg, multi);
        }
      const asc = fn.heightAtSize(size, { descender: false }),
        lh = size * 1.15,
        col = coloreDa(da);
      L.forEach((t, i) => {
        if (!t) return;
        const tw = fn.widthOfTextAtSize(t, size),
          x = q === 2 ? r.x + r.width - pad - tw : q === 1 ? r.x + (r.width - tw) / 2 : r.x + pad,
          y = multi ? r.y + r.height - pad - asc - i * lh : r.y + (r.height - asc) / 2 + size * 0.12;
        page.drawText(t, { x, y, size, font: fn, color: col });
      });
    }
    if (!ok) continue;
    try {
      form.removeField(f);
      fatti++;
    } catch (e) {
      console.warn('campo', e);
    }
  }
  if (!fatti) return null;
  return { bytes: await saveDoc(lib), n: fatti };
}
