import { loadLib } from '../../app/avvio.js';
import { PDFLib } from '../../app/librerie.js';
/* Togliere la filigrana da un PDF, anche dopo altri passaggi e anche se l'ha messa Acrobat.
   Chi mette una filigrana la racchiude fra «/Artifact << /Subtype /Watermark >> BDC» e «EMC» (la norma dei PDF accessibili):
   si toglie esattamente quel pezzo di disegno, il resto della pagina resta byte per byte. Una filigrana senza quel segno,
   o dentro una scansione, non si distingue dal documento e non si tocca. */

const BIANCO = /[\0\t\n\f\r ]/,
  FINE = /[\0\t\n\f\r ()<>[\]{}/%]/;
// le parole di un flusso di disegno, con la posizione: { t, da, a }. Stringhe, commenti e immagini in linea non ingannano
export function* parole(s) {
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (BIANCO.test(c)) {
      i++;
      continue;
    }
    const da = i;
    if (c === '%') {
      while (i < n && s[i] !== '\n' && s[i] !== '\r') i++;
      continue;
    }
    if (c === '(') {
      let liv = 0;
      do {
        if (s[i] === '\\') i++;
        else if (s[i] === '(') liv++;
        else if (s[i] === ')') liv--;
        i++;
      } while (i < n && liv);
    } else if (s.startsWith('<<', i) || s.startsWith('>>', i)) i += 2;
    else if (c === '<') {
      while (i < n && s[i] !== '>') i++;
      i++;
    } else if ('[]{}>)'.includes(c)) i++;
    else {
      i++;
      while (i < n && !FINE.test(s[i])) i++;
    }
    const t = s.slice(da, i);
    if (t === 'ID') {
      // immagine in linea: i suoi byte arrivano fino a «EI» fra due spazi
      const m = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
      m.lastIndex = i;
      const x = m.exec(s);
      i = x ? x.index + 3 : n;
    }
    yield { t, da, a: i };
  }
}
/* il flusso senza i pezzi segnati come filigrana, o null se non ce ne sono (o se non si chiudono dove devono).
   nominati: i nomi delle proprietà della pagina (/MC0) che indicano una filigrana */
export function senzaFiligrana(s, nominati = new Set()) {
  if (!/Watermark/.test(s) && !nominati.size) return null;
  const tagli = [],
    aperti = [];
  let ultime = [], // le parole prima dell'operatore
    dict = 0;
  for (const p of parole(s)) {
    if (p.t === '<<') dict++;
    else if (p.t === '>>') dict--;
    if (dict === 0 && (p.t === 'BDC' || p.t === 'BMC')) {
      // «/Artifact << … >> BDC» oppure «/Artifact /MC0 BDC»: il pezzo parte dall'etichetta
      let k = ultime.length - (p.t === 'BMC' ? 1 : 2);
      if (p.t === 'BDC' && ultime.at(-1)?.t === '>>') {
        let liv = 0;
        for (k = ultime.length - 1; k >= 0; k--) {
          if (ultime[k].t === '>>') liv++;
          if (ultime[k].t === '<<' && !--liv) break;
        }
        k--;
      }
      const segno = ultime[k],
        prop = p.t === 'BDC' && segno ? s.slice(segno.a, p.da) : '';
      const sua = segno?.t === '/Artifact' && (/\/Subtype\s*\/Watermark\b/.test(prop) || nominati.has(prop.trim()));
      aperti.push(sua && !aperti.some(x => x != null) ? segno.da : null);
      ultime = [];
    } else if (dict === 0 && p.t === 'EMC') {
      const da = aperti.pop();
      if (da != null) tagli.push([da, p.a]);
      ultime = [];
    } else ultime.push(p);
    if (ultime.length > 400) ultime = ultime.slice(-200);
  }
  if (!tagli.length || aperti.some(x => x != null)) return null;
  let out = '',
    i = 0;
  for (const [da, a] of tagli) {
    out += s.slice(i, da) + '\n';
    i = a;
  }
  return out + s.slice(i);
}

// → { bytes, n: da quante pagine è stata tolta }
export async function togliFiligrana(bytes) {
  const { PDFName, PDFArray, PDFDict, PDFRawStream, decodePDFRawStream } = PDFLib,
    N = x => PDFName.of(x);
  const pdf = await loadLib(bytes),
    ctx = pdf.context,
    fatti = new Map(); // flusso → cambiato (lo stesso flusso può servire più pagine)
  let n = 0;
  for (const pg of pdf.getPages()) {
    const c = pg.node.get(N('Contents')),
      l = ctx.lookup(c) instanceof PDFArray ? ctx.lookup(c).asArray() : c ? [c] : [];
    const props = pg.node.Resources()?.lookup(N('Properties')),
      nominati = new Set();
    if (props instanceof PDFDict)
      for (const [k, v] of props.entries()) {
        const d = ctx.lookup(v);
        if (d instanceof PDFDict && d.lookup(N('Subtype'))?.toString() === '/Watermark') nominati.add(k.toString());
      }
    let tolta = false;
    for (const ref of l) {
      if (!fatti.has(ref)) {
        let nuovo = null;
        const st = ctx.lookup(ref);
        if (st instanceof PDFRawStream)
          try {
            const u = decodePDFRawStream(st).decode();
            let s = '';
            for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
            nuovo = senzaFiligrana(s, nominati);
          } catch (e) {
            console.warn('flusso della pagina non letto', e);
          }
        if (nuovo != null) {
          const b = new Uint8Array(nuovo.length);
          for (let i = 0; i < b.length; i++) b[i] = nuovo.charCodeAt(i);
          ctx.assign(ref, ctx.flateStream(b));
        }
        fatti.set(ref, nuovo != null);
      }
      tolta ||= fatti.get(ref);
    }
    if (tolta) n++;
  }
  return n ? { bytes: await pdf.save({ useObjectStreams: true, updateFieldAppearances: false }), n } : { bytes, n };
}
