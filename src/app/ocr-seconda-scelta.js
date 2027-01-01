/* file360 · Seconda lettura dell'OCR: come si sceglie fra le due letture (solo testo, nessun motore: ocr-seconda.js).
   La prima lettura è quella di Tesseract, già corretta con il lessico; la seconda (PP-OCRv6) rilegge soltanto i pezzi di
   riga con parole incerte. Le regole vengono dal banco test/bench/seconda_bench.js: la seconda lettura distingue molto
   meglio le cifre e le lettere rovinate dal fax, ma confonde punto e virgola e scambia «l» con «I». */

const INCERTA = 85; // sotto questa sicurezza della prima lettura una parola si rilegge
const SICURA = 0.8; // la lettera meno sicura della seconda lettura deve arrivare almeno qui
const CORPO = 1.8; // spazio (in altezze di riga) oltre il quale una riga si divide: colonne, celle di tabella

const pari = s =>
  s
    .normalize('NFC')
    .replace(/[’‘]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—]/g, '-');
const nudo = s => pari(s).replace(/[.,;:'"()\-]/g, '');
const senzaAccenti = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const lettere = s => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
// numero, importo, data o ora scritti per bene
const IN_FORMA = /^[("]*(\d{1,3}(\.\d{3})+(,\d+)?|\d+(,\d+)?|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}:\d{2})%?[)".,;:]*$/;

/* la riga divisa in pezzi (celle, colonne): [[parola…]…] */
export function pezziRiga(words) {
  const ws = words.filter(w => (w.text || '').trim() && w.bbox).sort((a, b) => a.bbox.x0 - b.bbox.x0);
  if (!ws.length) return [];
  const alte = ws.map(w => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)[ws.length >> 1];
  const out = [[ws[0]]];
  for (const w of ws.slice(1)) {
    const u = out[out.length - 1];
    if (w.bbox.x0 - Math.max(...u.map(x => x.bbox.x1)) > alte * CORPO) out.push([w]);
    else u.push(w);
  }
  return out;
}
// quelle già rilette una per una (ocr-importi.js) non si rileggono ancora
export const incerta = w => !w.letture && (w.confidence ?? 0) < INCERTA;

/* i tratti da rileggere: le parole incerte con una vicina per parte (la rilettura costa in base alla larghezza) */
export function tratti(words) {
  const out = [];
  for (const ws of pezziRiga(words)) {
    let fino = -1;
    ws.forEach((w, i) => {
      if (!incerta(w)) return;
      const da = Math.max(0, i - 1),
        a = Math.min(ws.length - 1, i + 1);
      if (da <= fino + 1 && fino >= 0) out[out.length - 1].push(...ws.slice(fino + 1, a + 1));
      else out.push(ws.slice(da, a + 1));
      fino = Math.max(fino, a);
    });
  }
  return out;
}

/* per ogni parola della prima lettura, il tratto della seconda che le corrisponde. Allineamento di Needleman-Wunsch sui
   caratteri: gli spazi si allineano solo con gli spazi, così le parole non si mescolano. cs = [[carattere, sicurezza]…] */
export function allinea(parole, cs) {
  const A = [...parole.join(' ')],
    B = cs.map(c => c[0]),
    n = A.length,
    m = B.length,
    L = m + 1;
  const costo = new Uint16Array((n + 1) * L);
  for (let j = 0; j <= m; j++) costo[j] = j * 2;
  const cambio = (a, b) => (a === b ? 0 : a === ' ' || b === ' ' ? 6 : a.toLowerCase() === b.toLowerCase() ? 1 : 3);
  for (let i = 1; i <= n; i++) {
    costo[i * L] = i * 2;
    for (let j = 1; j <= m; j++)
      costo[i * L + j] = Math.min(costo[(i - 1) * L + j - 1] + cambio(A[i - 1], B[j - 1]), costo[(i - 1) * L + j] + 2, costo[i * L + j - 1] + 2);
  }
  // da dove a dove arriva, in B, ogni posizione di A
  const da = new Int32Array(n + 1);
  let i = n,
    j = m;
  da[n] = m;
  while (i > 0) {
    const c = costo[i * L + j];
    if (j > 0 && c === costo[(i - 1) * L + j - 1] + cambio(A[i - 1], B[j - 1])) (i--, j--);
    else if (j > 0 && c === costo[i * L + j - 1] + 2) {
      j--;
      continue;
    } else i--;
    da[i] = j;
  }
  da[0] = 0;
  const out = [];
  let p = 0;
  for (const w of parole) {
    const lung = [...w].length;
    let s = da[p],
      e = p + lung >= n ? m : da[p + lung];
    // fino al confine della parola nella seconda lettura
    if (p > 0 && s > 0 && B[s] === ' ') s++;
    while (s < e && B[s] === ' ') s++;
    while (e > s && B[e - 1] === ' ') e--;
    const pr = cs.slice(s, e).filter(c => c[0] !== ' ');
    out.push({ t: B.slice(s, e).join(''), p: pr.length ? Math.min(...pr.map(c => c[1])) : 0 });
    p += lung + 1;
  }
  return out;
}

/* le due letture dicono lettere o cifre diverse? (punteggiatura, maiuscole ed esponenti non contano: «m2» e «m²» sono lo stesso) */
export function diverse(a, b) {
  const soli = s =>
    pari(s)
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  return soli(a) !== soli(b);
}

/* la parola da tenere: null = resta la prima. isWord = lessico (minuscole) */
export function scegliLettura(prima, conf, seconda, p, isWord = () => false) {
  if (!seconda || p < SICURA) return null;
  let b = seconda;
  const a0 = pari(prima);
  // in un documento italiano «935.88» è un importo: la seconda lettura scambia la virgola per un punto
  if (!IN_FORMA.test(a0)) b = b.replace(/^(["(]?-?\d{1,3}(?:\.\d{3})*)\.(\d{2})(?=$|[).;:]$)/, '$1,$2');
  else if (/,\d{2}\D*$/.test(a0)) b = b.replace(/\.(\d{2})(?=\D*$)/, ',$1');
  // una «I» maiuscola dopo una minuscola è una «l» («deI», «S.r.I.»)
  b = b.replace(/(\p{Ll}\.?)I(?!\p{Lu})/gu, '$1l');
  const b0 = pari(b);
  if (a0 === b0) return null;
  const formaA = IN_FORMA.test(a0),
    formaB = IN_FORMA.test(b0);
  // cambia solo la punteggiatura: vale soltanto se rimette in forma un numero
  if (/^\d+\.\d+$/.test(a0) && nudo(a0) === nudo(b0)) return null; // «62.01» può essere un codice
  if (nudo(a0) === nudo(b0)) return /\d/.test(a0) && !formaA && formaB ? b : null;
  if (formaA && !formaB) return null;
  const a1 = lettere(a0),
    b1 = lettere(b0);
  if (!b1) return null;
  // accenti e maiuscole: restano quelli della prima lettura
  if (a1 && senzaAccenti(a1) === senzaAccenti(b1)) return null;
  // cambiano solo segni che si somigliano (I, l, 1, |): la prima lettura ha già scelto con il lessico («Il», non «II»)
  const simili = x => x.replace(/[Il1|]/g, 'l');
  if (simili(a1) === simili(b1) && (formaA || !formaB)) return /^1T\d\d/.test(a1) && /^IT\d\d/.test(b1) ? b : null; // salvo un IBAN
  // un segno solo, senza contesto: cambia soltanto se la prima lettura non ci credeva
  if (a1.length < 2 && b1.length < 2 && conf >= 50 && !/^[|&£]$/.test(a0)) return null;
  const parola = x => /^[\p{L}']+$/u.test(x),
    vera = x => parola(x) && x.split("'").every(y => y.length < 2 || isWord(y.toLowerCase()) || isWord(y.toLowerCase() + "'"));
  if (parola(a1) && a1.length > 1 && !(b1.length > 1 && vera(b1))) {
    // una parola vera (anche «dell'immobile») non diventa inesistente, un numero solo se era incerta; fra due sconosciute (nomi propri) vale la prima, se era convinta
    if (vera(a1) ? parola(b1) || conf >= 50 : parola(b1) && conf >= 60) return null;
  } else if (vera(a1) && a1.length > 1 && conf >= INCERTA) return null;
  // una parola lunga non si riduce a un moncone
  if (b1.length < 3 && a1.length >= b1.length + 3) return null;
  return b;
}
