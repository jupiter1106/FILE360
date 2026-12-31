/* Parole che non ci sono: in una fotocopia il motore legge anche filetti, puntini, macchie, timbri e bordi («iii», «aaa», «1»
   lungo una riga verticale). Si tolgono a lettura finita, guardando l'altezza della parola rispetto al testo della pagina, la
   sicurezza e l'inchiostro attorno. Nel dubbio la parola resta: una parola vera persa è peggio di una finta in più. */
const LETTERE = /[\p{L}\p{N}]/gu;
const mediana = L => L.sort((a, b) => a - b)[L.length >> 1];
const solo = t => (t || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// quota del riquadro a coperta dal riquadro b
const dentro = (a, b) =>
  (Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))) /
  Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));

/* quanta parte del tratto sopra e di quello sotto il riquadro b è inchiostro: dice se il segno è un pezzo di una linea più lunga */
function lineaVerticale(img, b, lungo) {
  const { g, w: W, h: H } = img,
    x0 = Math.max(0, b.x0 - 3),
    x1 = Math.min(W - 1, b.x1 + 3);
  const tratto = (da, a) => {
    let pieni = 0,
      n = 0;
    for (let y = Math.max(0, da); y < Math.min(H, a); y++, n++) for (let x = x0; x <= x1; x++) if (g[y * W + x] < 140 && ++pieni) break;
    return n ? pieni / n : 0;
  };
  return [tratto(b.y0 - lungo, b.y0), tratto(b.y1, b.y1 + lungo)];
}

export function paroleFinte(img, data, { isWord = () => false } = {}) {
  const righe = data.lines || [],
    tutte = righe.flatMap(l => l.words || []).filter(w => w.bbox && (w.text || '').trim()),
    alta = w => w.bbox.y1 - w.bbox.y0,
    larga = w => w.bbox.x1 - w.bbox.x0;
  const buone = tutte.filter(w => (w.confidence ?? 0) >= 75 && solo(w.text).length >= 3 && larga(w) > alta(w));
  const via = new Set();
  if (buone.length < 8) return via;
  const tipica = mediana(buone.map(alta));
  // sopra e sotto una lettera vera c'è bianco, o al più il testo delle righe vicine (meno di metà altezza)
  const continua = (w, c) => {
    const [su, giu] = lineaVerticale(img, w.bbox, Math.round(tipica * 1.6));
    return Math.min(su, giu) > 0.55 || (c < 85 && Math.max(su, giu) > 0.85);
  };
  /* «3 .986,56», «0 3.07.2026»: la prima cifra di un numero, staccata dal resto. Nelle pagine fitte con i caratteri tutti larghi uguali le
     cifre stanno in colonna una sotto l'altra e sembrano una linea; un filetto si legge «1», di rado altro */
  const testa = w =>
    /^-?\d$/.test(w.text.trim()) &&
    alta(w) < tipica * 1.35 &&
    alta(w) > tipica * 0.65 &&
    tutte.some(d => {
      const t = d.text.trim(),
        gap = d.bbox.x0 - w.bbox.x1;
      return (
        gap > -tipica * 0.3 &&
        gap < tipica * 0.9 &&
        Math.abs(d.bbox.y1 - w.bbox.y1) < tipica * 0.4 &&
        (/^[.,]\d/.test(t) || (!/[17]/.test(w.text) && /^\d/.test(t)))
      );
    });
  for (const w of tutte) {
    if (testa(w)) continue;
    const c = w.confidence ?? 0,
      t = solo(w.text),
      n = (w.text.match(LETTERE) || []).length,
      h = alta(w),
      // una parola del dizionario, alta come il testo della pagina
      vera = t.length >= 2 && h > tipica * 0.65 && h < tipica * 1.45 && t.split(/['’]/).every(x => !x || isWord(x) || isWord(x + 'o') || isWord(x + 'a'));
    if (!n) continue;
    // puntini e filetti orizzontali: più bassi di qualunque lettera leggibile
    if (h < tipica * 0.3) via.add(w);
    // una o due lettere «larghe» mezza riga: è un filetto, o una casella vuota
    else if (n <= 3 && larga(w) / n > 2.2 * Math.max(h, tipica)) via.add(w);
    // pezzi di linee verticali: un segno solo e stretto, più alto di una riga o che continua sopra o sotto
    else if (n <= 2 && !(n === 2 && vera) && larga(w) < tipica * 0.5 && h > larga(w) * 1.5 && (h > tipica * 1.6 || continua(w, c))) via.add(w);
    // pezzi di una parola già letta (barrata, sottolineata): bassi e dentro il suo riquadro
    else if (h < tipica * 0.8 && tutte.some(o => o !== w && alta(o) > h * 1.3 && dentro(w.bbox, o.bbox) > 0.5)) via.add(w);
    // segni minuscoli letti senza sicurezza
    else if (h < tipica * 0.62 && c < 60 && !vera) via.add(w);
    // letture senza alcuna sicurezza che non sono parole, e che il secondo motore non ha visto
    else if (c < 20 && !w.altra && !vera && !/\d/.test(t)) via.add(w);
  }
  return via;
}

/* toglie dalla lettura le parole finte; torna quante ne ha tolte */
export function togliRumore(img, data, opz) {
  const via = paroleFinte(img, data, opz);
  if (!via.size) return 0;
  for (const l of data.lines || []) if (l.words) l.words = l.words.filter(w => !via.has(w));
  data.lines = (data.lines || []).filter(l => !l.words || l.words.length);
  data.words = (data.words || []).filter(w => !via.has(w));
  return via.size;
}
