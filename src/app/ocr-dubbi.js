/* file360 · Numeri dubbi dell'OCR: quali importi, date e codici letti conviene ricontrollare a occhio (solo testo, nessun
   motore). Un numero sbagliato non si vede, a differenza di una parola che non esiste. Tre segnali, scelti misurando pagine
   rovinate dal testo noto (test/bench/seconda_bench.js); la sola sicurezza del motore non basta, segnalerebbe metà delle cifre:
   - le due letture non sono d'accordo (parola.altra, da ocr-seconda.js);
   - la forma non torna: importo con il punto al posto della virgola, data o importo spezzato in due o rimasto a metà;
   - la cifra di controllo di partita IVA, codice fiscale o IBAN non torna. */
const nudo = s => s.replace(/^["'«(\[{|]+|["'»)\]};:%€|]+$/g, '');
const cifre = s => /\d/.test(s);
const debole = w => (w.confidence ?? 0) < 91 || !!w.altra;
const DATA = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/;
const GIORNO2 = /^\d{2}\/\d{2}\/\d{4}$/;
const GIUSTA = (g, m, a) => +g > 0 && +g < 32 && +m > 0 && +m < 13 && /^(19|20)\d{2}$/.test(a);
const PUNTO = /^[+-]?\d{1,3}(\.\d{3})*\.\d{2}$/; // «425.64»: in un documento italiano è quasi sempre «425,64»
const IN_FORMA = /^[+-]?(\d{1,3}(\.\d{3})*|\d+)(,\d{1,2})?$|^\d{1,2}\/\d{1,2}\/\d{4}$/;
const ILLEGGIBILE = 50;
const VICINI = 0.8; // spazio (in altezze di riga) entro il quale due pezzi possono essere lo stesso numero

/* due pezzi vicini che insieme fanno una data: la data intera, sennò null */
function dataUnita(a, b) {
  const x = nudo(a),
    y = nudo(b),
    s = x + y;
  if (DATA.test(s) && !DATA.test(y) && !DATA.test(x)) return s;
  if (DATA.test(s) && /^\d$/.test(x) && /^\d\//.test(y)) return s;
  // manca solo la barra: «19/03 2026»
  if (/^\d{1,2}\/\d{1,2}$/.test(x) && /^(19|20)\d{2}$/.test(y)) return `${x}/${y}`;
  if (/^\d{1,5}\/(19|20)\d{2}$/.test(s) && (x.endsWith('/') || y.startsWith('/'))) return s;
  return null;
}
/* due o più pezzi vicini che insieme fanno un importo («2 481,40», «6.008. 70», «4,500 00», «2 346 47»), sennò null.
   soli = nella cella non c'è altro: basta un pezzo intero e due cifre («986 42») */
export function importoUnito(T, soli = false) {
  const N = T.map(nudo);
  if (!N.every(t => /^[+-]?\d[\d.,]*$/.test(t))) return null;
  const g = N.join(' ')
      .split(/[.,\s]+/)
      .filter(Boolean),
    fine = g.pop();
  if (!g.length || !/^\d{2}$/.test(fine) || !/^[+-]?\d{1,3}$/.test(g[0]) || !g.slice(1).every(x => /^\d{3}$/.test(x))) return null;
  // «6 70»: due numeri qualunque, se niente li lega
  if (g.length === 1 && !soli && !/[.,]$/.test(N[0])) return null;
  return `${g.join('.')},${fine}`;
}
// un pezzo di data o d'importo rimasto senza il resto
const monco = t => /^\d{1,2}\/$|^\/\d|^\d{1,2}\/\d{1,2}\/\d{0,3}$|^[.,]\d|^\d{8}$/.test(t);

/* righe = [[pezzo (cella o colonna) = [parola…]]…]. controlli = {piva, cf, iban}: true se la cifra di controllo torna.
   Restituisce [{ws: parole coinvolte, proposta: come potrebbe essere giusto, o null, perche}] */
export function numeriDubbi(pezzi, { piva = () => true, cf = () => true, iban = () => true } = {}) {
  const tutte = pezzi.flat().map(w => nudo(w.text.trim()));
  const virgole = tutte.filter(t => /^[+-]?[\d.]+,\d{2}$/.test(t)).length,
    date = tutte.filter(t => GIORNO2.test(t)).length;
  const out = [];
  for (const ws of pezzi) {
    const T = ws.map(w => w.text.trim()),
      N = T.map(nudo),
      preso = new Set();
    const metti = (da, a, proposta, perche) => {
      for (let i = da; i <= a; i++) if (preso.has(i)) return;
      for (let i = da; i <= a; i++) preso.add(i);
      out.push({ ws: ws.slice(da, a + 1), proposta, perche });
    };
    const spazio = i => (ws[i + 1].bbox.x0 - ws[i].bbox.x1) / Math.max(ws[i].bbox.y1 - ws[i].bbox.y0, ws[i + 1].bbox.y1 - ws[i + 1].bbox.y0, 1);
    const prima = i =>
      T.slice(Math.max(0, i - 3), i)
        .join(' ')
        .normalize('NFD')
        .replace(/\p{M}/gu, '');
    // cifre di controllo
    T.forEach((t, i) => {
      if (/^IBAN\b/i.test(t) || /^[I1l]T\d\d/.test(N[i])) {
        let j = /^IBAN\b/i.test(t) ? i + 1 : i,
          s = '';
        const da = j;
        while (j < T.length && s.length < 27 && /^[A-Z0-9]+$/i.test(N[j])) s += N[j++];
        if (j > da && s.length > 14 && s.length < 32 && !preso.has(da) && !iban(s.toUpperCase())) metti(da, j - 1, null, 'controllo');
        else if (j > da && s.length > 14) for (let k = da; k < j; k++) preso.add(k); // torna: niente altri dubbi
      } else if (/^\d{11}$/.test(N[i]) && /IVA|fiscale|C\.?F/i.test(prima(i)) && !preso.has(i)) {
        if (piva(N[i])) preso.add(i);
        else metti(i, i, ws[i].altra && piva(nudo(ws[i].altra)) ? ws[i].altra : null, 'controllo');
      } else if (/^[A-Z0-9]{16}$/.test(N[i]) && /^[A-Z]{4}/.test(N[i]) && cifre(N[i]) && !preso.has(i)) {
        if (cf(N[i])) preso.add(i);
        else metti(i, i, ws[i].altra && cf(nudo(ws[i].altra)) ? ws[i].altra : null, 'controllo');
      }
    });
    N.forEach((t, i) => {
      if (!cifre(t) || preso.has(i)) return;
      const w = ws[i],
        letta = debole(w) || (i + 1 < N.length && debole(ws[i + 1])); // la forma si guarda solo dove la lettura non era piena
      // un importo spezzato: il pezzo più lungo che torna
      for (let j = Math.min(N.length - 1, i + 3); j > i; j--) {
        const k = ws.slice(i, j + 1).map((_, x) => i + x);
        // «10.313, 60» non è mai giusto; «2, 10» può essere un elenco: vale solo se la lettura non era piena
        const certo = j === i + 1 && (ws.length === 2 ? /^[+-]?([\d.]+,|\d{1,3}(\.\d{3})+)$/ : /^[+-]?(\d{1,3}(\.\d{3})+|\d{3}),$/).test(N[i]);
        if ((!certo && !k.some(x => debole(ws[x]))) || k.some(x => preso.has(x)) || k.slice(1).some(x => spazio(x - 1) >= VICINI)) continue;
        const u = importoUnito(T.slice(i, j + 1), ws.length === j - i + 1);
        if (u) return metti(i, j, u, 'forma');
      }
      // una data in tre o quattro pezzi, in cima alla riga: «27 02 2026», «27 /0 7/2026»
      if (i === 0 && date > 2)
        for (const j of [3, 2]) {
          const d = N.slice(0, j + 1)
            .join('')
            .replace(/\//g, '');
          if (j < N.length && /^\d{4}(19|20)\d{2}$/.test(d) && !DATA.test(N[j]) && GIUSTA(d.slice(0, 2), d.slice(2, 4), d.slice(4)))
            return metti(0, j, `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`, 'forma');
        }
      if (i + 1 < N.length && letta && cifre(N[i + 1]) && !preso.has(i + 1)) {
        const y = N[i + 1],
          u = dataUnita(T[i], T[i + 1]),
          barra = t.endsWith('/') || y.startsWith('/');
        // una data spezzata dal fax può avere un buco in mezzo; due numeri lontani sono due numeri
        if (u && (spazio(i) < VICINI || (u.includes('/') && (barra || date > 2)))) return metti(i, i + 1, u, 'forma');
        // «27 2026», «05/ 26», «2 03/2026», «01/0 2026»: manca un pezzo della data
        if (
          (date > 2 || barra) &&
          !DATA.test(t) &&
          /^\d{1,3}\/?$|^\d{1,2}\/\d?$/.test(t) &&
          /^\/?(19|20)\d{2}$|^\d{1,2}\/(19|20)\d{2}$|^\d{2,3}$/.test(y) &&
          (barra || i === 0) &&
          (barra || y.length > 3)
        )
          return metti(i, i + 1, null, 'forma');
        if (
          spazio(i) < VICINI &&
          ((/^\d{1,2}\/\d{1,2}\/?$/.test(t) && /^(19|20)\d{2}$/.test(y)) || (/^\d+[.,]$/.test(T[i]) && /^\d$/.test(y)) || (/^\d$/.test(t) && /^[.,]\d/.test(y)))
        )
          return metti(i, i + 1, null, 'forma');
      }
      // date impossibili («97/05/2026», «08/02/202G») e importi con due virgole («4,463,36»)
      const d = t.match(/^(\d{1,2})[/:](\d{1,2})[/:]([\dA-Z]{4})$/);
      if (d && !(GIUSTA(d[1], d[2], d[3]) && !t.includes(':'))) return metti(i, i, w.altra || null, 'forma');
      if (/^[+-]?\d{1,3}(,\d{3})+,(\d{2})?$/.test(t)) return metti(i, i, /\d$/.test(t) ? t.replace(/,(?=\d{3},)/g, '.') : null, 'forma');
      if (debole(w) && /^[A-Z]\.?\d{2,3},\d{2}$/.test(t)) return metti(i, i, null, 'forma');
      // «.224, 20», «:035,»: è caduta la prima cifra
      if (/^[.,:]\d{2}/.test(t)) return metti(i, i + 1 < N.length && /^\d{2}$/.test(N[i + 1]) && spazio(i) < VICINI ? i + 1 : i, null, 'forma');
      // «3.825,» in fondo a una cella: mancano i centesimi
      if (virgole > 2 && i === N.length - 1 && /^[+-]?\d{1,3}(\.\d{3})+,$/.test(t)) return metti(i, i, null, 'forma');
      // «12026» accanto a una data: la barra letta come un 1
      if (debole(w) && /^\d(19|20)\d{2}$/.test(t) && (date > 2 || (i && cifre(N[i - 1]))))
        return metti(i && cifre(N[i - 1]) && !preso.has(i - 1) ? i - 1 : i, i, null, 'forma');
      if (w.altra) return metti(i, i, w.altra, 'letture');
      if (PUNTO.test(t) && virgole > 2 && !/\b(ore|alle|dalle|h|ATECO|codice|art\.?|n\.?)\s*$/i.test(prima(i)))
        return metti(i, i, T[i].replace(/\.(\d{2})(?=\D*$)/, ',$1'), 'forma');
      // quasi illeggibile, e non ha la forma di un importo o di una data (quelli, di solito, sono giusti)
      if ((w.confidence ?? 0) < ILLEGGIBILE && !IN_FORMA.test(t)) return metti(i, i, null, 'forma');
      if (letta && (monco(t) || (date > 2 && /^\d\/\d{2}\/\d{4}$/.test(t)))) return metti(i, i, null, 'forma');
    });
  }
  return out;
}
