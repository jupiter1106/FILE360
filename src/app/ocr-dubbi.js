import { ibanDaUnire, ibanDubbi } from './ocr-iban.js';
import { pezziRiga } from './ocr-seconda-scelta.js';
/* file360 · Numeri dubbi dell'OCR: quali importi, date e codici letti conviene ricontrollare a occhio (solo testo, nessun
   motore). Un numero sbagliato non si vede, a differenza di una parola che non esiste. Tre segnali, scelti misurando pagine
   rovinate dal testo noto (test/bench/seconda_bench.js); la sola sicurezza del motore non basta, segnalerebbe metà delle cifre:
   - le due letture non sono d'accordo (parola.altra, da ocr-seconda.js);
   - la forma non torna: importo con il punto al posto della virgola, data o importo spezzato in due o rimasto a metà;
   - la cifra di controllo di partita IVA, codice fiscale o IBAN (ocr-iban.js) non torna. */
const nudo = s => s.replace(/^["'«(\[{|]+|["'»)\]};:%€|]+$/g, '');
export const cifre = s => /\d/.test(s);
const debole = w => (w.confidence ?? 0) < 91 || !!w.altra;
const DATA = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/;
const GIORNO2 = /^\d{2}\/\d{2}\/\d{4}$/;
const GIUSTA = (g, m, a) => +g > 0 && +g < 32 && +m > 0 && +m < 13 && /^(19|20)\d{2}$/.test(a);
const PUNTO = /^[+-]?\d{1,3}(\.\d{3})*\.\d{2}$/; // «425.64»: in un documento italiano è quasi sempre «425,64»
const IN_FORMA = /^[+-]?(\d{1,3}(\.\d{3})*|\d+)(,\d{1,2})?$|^\d{1,2}\/\d{1,2}\/\d{4}$|^\d{2}([.-])\d{2}\4(\d{2}|\d{4})$/;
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
  if (/^\d{1,2}\/\d{1,2}[.,]?$/.test(x) && /^(19|20)\d{2}$/.test(y)) return `${x.replace(/[.,]$/, '')}/${y}`;
  if (/^\d{1,5}\/(19|20)\d{2}$/.test(s) && (x.endsWith('/') || y.startsWith('/'))) return s;
  return null;
}
/* due o più pezzi vicini che insieme fanno un importo («2 481,40», «6.008. 70», «4,500 00», «2 346 47»), sennò null.
   soli = nella cella non c'è altro: basta un pezzo intero e due cifre («986 42») */
export function importoUnito(T, soli = false) {
  const N = T.map(nudo),
    // «526, 14-»: certe banche scrivono il segno in fondo
    coda = /\d-$/.test(N[N.length - 1]) && !/^[+-]/.test(N[0]) ? '-' : '';
  if (coda) N.push(N.pop().slice(0, -1));
  if (!N.every(t => /^[+-]?\d[\d.,]*$/.test(t))) return null;
  const g = N.join(' ')
      .split(/[.,\s]+/)
      .filter(Boolean),
    fine = g.pop();
  if (!g.length || !/^\d{2}$/.test(fine) || !/^[+-]?\d{1,3}$/.test(g[0]) || !g.slice(1).every(x => /^\d{3}$/.test(x))) return null;
  // «6 70»: due numeri qualunque, se niente li lega
  if (g.length === 1 && !soli && !/[.,]$/.test(N[0])) return null;
  return `${g.join('.')},${fine}${coda}${/%\W*$/.test(T[T.length - 1]) ? '%' : ''}`; // «7, 26%»
}
// al posto di una data si propone solo una data vera («04.0 .2026» → «04.0.2026» no)
const dataVera = (p, letto) => {
  if (!/\d[/.]\d/.test(p) || !(/\//.test(p + letto) || /[./](19|20)\d\d\D*$/.test(letto))) return true;
  const d = nudo(p).match(/^(\d{2})([/.-])(\d{2})\2(\d{4})$/);
  return !!d && GIUSTA(d[1], d[3], d[4]);
};
/* l'altra lettura come proposta: un importo ha la virgola come gli altri della pagina, e una lettera fra le cifre non si propone */
function altraForma(altra, letto, virgole) {
  const a = nudo(altra.trim());
  if (/^[+-]?[\d.,]+[.,]\d+$/.test(letto) && !/^[+-]?[\d.,]+$/.test(a)) return null;
  // «921» → «92U», «500» → «SoD»: o un numero, o una sigla («F24», «SDD»)
  if (/^[\d.,/-]+$/.test(letto) && /\p{L}/u.test(a) && !/^F24$|^\p{Lu}{2,}$/u.test(a)) return null;
  return virgole && PUNTO.test(a) && /[.,]\d{2}$/.test(letto) ? a.replace(/\.(\d{2})$/, ',$1') : altra;
}
// un pezzo di data o d'importo rimasto senza il resto
const monco = t => /^\d{1,2}\/$|^\/\d|^\d{1,2}\/\d{1,2}\/\d{0,3}$|^[.,]\d|^\d{8}$/.test(t);

/* righe = [[pezzo (cella o colonna) = [parola…]]…]. controlli = {piva, cf}: true se la cifra di controllo torna.
   Restituisce [{ws: parole coinvolte, proposta: come potrebbe essere giusto, o null, perche}] */
export function numeriDubbi(pezzi, { piva = () => true, cf = () => true } = {}) {
  const tutte = pezzi.flat().map(w => nudo(w.text.trim()));
  const virgole = tutte.filter(t => /^[+-]?[\d.]+,\d{2}$/.test(t)).length,
    date = tutte.filter(t => GIORNO2.test(t)).length,
    // «22. 04 26», «08.26» fra date come «20.04.26» o «20.04.2026»: un pezzo di data, non un importo
    anni = new Set(tutte.map(t => t.match(/^\d\d[.,]\d\d[.,](?:20)?(\d\d)$/)?.[1]).filter(Boolean)),
    diData = u => {
      const m = anni.size && u.match(/^(\d{1,2}),(\d\d)$/);
      return !!m && +m[1] < 32 && (+m[2] < 13 || anni.has(m[2]));
    };
  const out = [];
  const { giusti, dubbi } = ibanDubbi(pezzi),
    diIban = new Set([...giusti, ...dubbi.flatMap(d => d.ws)]);
  out.push(...dubbi.map(d => ({ ...d, perche: 'controllo' })));
  for (const ws of pezzi) {
    const T = ws.map(w => w.text.trim()),
      N = T.map(nudo),
      preso = new Set(ws.flatMap((w, i) => (diIban.has(w) ? [i] : [])));
    const metti = (da, a, proposta, perche) => {
      for (let i = da; i <= a; i++) if (preso.has(i)) return;
      for (let i = da; i <= a; i++) preso.add(i);
      out.push({ ws: ws.slice(da, a + 1), proposta: proposta && dataVera(proposta, T.slice(da, a + 1).join('')) ? proposta : null, perche });
    };
    const spazio = i => (ws[i + 1].bbox.x0 - ws[i].bbox.x1) / Math.max(ws[i].bbox.y1 - ws[i].bbox.y0, ws[i + 1].bbox.y1 - ws[i + 1].bbox.y0, 1);
    const prima = i =>
      T.slice(Math.max(0, i - 3), i)
        .join(' ')
        .normalize('NFD')
        .replace(/\p{M}/gu, '');
    // cifre di controllo
    T.forEach((t, i) => {
      if (/^\d{11}$/.test(N[i]) && /IVA|fiscale|C\.?F/i.test(prima(i)) && !preso.has(i)) {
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
        if (u && diData(u)) return metti(i, j, null, 'forma');
        // «gli art. 2, 10 e 14», «i punti 3, 21 e 40»: un elenco, non un importo
        if (
          u &&
          !u.includes('.') &&
          /^\d{1,2},$/.test(T[i]) &&
          (/^(ed?|od?)$/i.test(T[j + 1] || '') || /\b(artt?|punt[oi]|commi|nn?|pagg?)\.?$/i.test(prima(i)))
        )
          continue;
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
      // «12: 2026», «03.0 1 2026», «dal 28 2026», «06 026»: pezzi di una data
      if (date > 2)
        for (const j of [i + 2, i + 1]) {
          if (j >= N.length || N.slice(i, j + 1).some((x, k) => !x || preso.has(i + k) || DATA.test(x)) || !ws.slice(i, j + 1).some(debole)) continue;
          const unita = N.slice(i, j + 1)
              .join('')
              .replace(/\W/g, ''),
            vicini = N.slice(i, j).every((_, k) => spazio(i + k) < (j === i + 1 ? 3.5 : 1.5)), // se manca il mese il vuoto è largo
            segni = /\d[/.:-]\d?[/.:-]?$/.test(T[i]) || /^[/.:-]?\d?[/.:-]\d/.test(T[j]);
          if (
            vicini &&
            /^\d{1,4}(20\d\d|0\d\d)$/.test(unita) &&
            /^\d/.test(t) &&
            t.length < 6 &&
            /(^|\D)(20\d\d|0\d\d)$/.test(N[j]) &&
            (segni || /\b(d?al|del|il)$/i.test(prima(i)))
          )
            return metti(i, j, null, 'forma');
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
      // «tasso 7,279»: il segno di percento letto come una cifra o due
      const perc = debole(w) && /\b(tass[oi]|aliquota|interess[ei]|sconto)\W*$/i.test(prima(i)) && t.match(/^(\d{1,2})[.,](\d\d)\d{1,2}$/);
      if (perc) return metti(i, i, `${perc[1]},${perc[2]}%`, 'forma');
      // «17062026»: le barre perse
      const unita = debole(w) && !w.dubbia && date > 2 && t.match(/^(\d\d)(\d\d)(20\d\d)$/);
      if (unita && GIUSTA(unita[1], unita[2], unita[3])) return metti(i, i, `${unita[1]}/${unita[2]}/${unita[3]}`, 'forma');
      if (w.altra) return metti(i, i, altraForma(w.altra, t, virgole > 2), 'letture');
      if (w.dubbia) return metti(i, i, null, 'letture'); // riletto più volte, mai allo stesso modo (ocr-importi.js)
      if (PUNTO.test(t) && virgole > 2 && daImporto(ws, i))
        return metti(i, i, diData(t.replace('.', ',')) ? null : T[i].replace(/\.(\d{2})(?=\D*$)/, ',$1'), 'forma');
      // quasi illeggibile, e non ha la forma di un importo o di una data (quelli, di solito, sono giusti)
      if ((w.confidence ?? 0) < ILLEGGIBILE && !IN_FORMA.test(t)) return metti(i, i, null, 'forma');
      if (letta && (monco(t) || (date > 2 && /^\d\/\d{2}\/\d{4}$/.test(t)))) return metti(i, i, null, 'forma');
    });
  }
  return out;
}

/* «777.36» ha il posto di un importo? In mezzo a una frase no: sono ore, capitoli e versioni («dalle 8.30 alle 17.45», «1.10
   Oggetto», «versione 2.45»). Sì accanto a «euro», dopo «Totale», o da solo in una cella o in una colonna */
const NOME_IMPORTO = /\b(total[ei]|imponibile|importo|prezzo|costo|saldo|iva|\d%)\s*:?\s*$/i;
function daImporto(ws, i) {
  const vicino = (da, a) =>
      ws
        .slice(Math.max(0, da), a)
        .map(w => w.text)
        .join(' '),
    prima = vicino(i - 2, i),
    dopo = vicino(i + 1, i + 2);
  if (/(€|\beuro|\bEUR)\s*$/i.test(prima) || /^(€|euro\b|EUR\b)/i.test(dopo) || /€/.test(ws[i].text)) return true;
  return NOME_IMPORTO.test(prima) || !ws.some((w, j) => j !== i && /\p{L}{2}/u.test(w.text));
}

/* I numeri che la lettura ha spezzato e che si possono riunire da soli: importi interi con i centesimi («2 346 47» →
   «2.346,47») e date vere («19/03 2026» → «19/03/2026»), solo se le cifre restano le stesse e nessuna delle due letture
   dice altro. Gli altri (una cifra diversa, un pezzo che manca) restano a chi rivede. Restituisce [{ws, testo}] */
export function numeriDaUnire(pezzi) {
  const dove = new Map(pezzi.flatMap(ws => ws.map((w, i) => [w, { ws, i }])));
  return numeriDubbi(pezzi)
    .filter(({ ws, proposta, perche }) => {
      if (perche !== 'forma' || !proposta || ws.length < 2 || ws.some(w => w.altra || (w.confidence ?? 0) < ILLEGGIBILE)) return false;
      const T = ws.map(w => nudo(w.text.trim())),
        { ws: riga, i } = dove.get(ws[0]);
      // un segno staccato appena prima («. 982, 60») di solito è una cifra persa: decide chi rivede
      if (i && !/[\p{L}\d]/u.test(riga[i - 1].text)) return false;
      if (T.join('').replace(/\D/g, '') !== proposta.replace(/\D/g, '')) return false;
      const d = proposta.split('/');
      if (d.length === 3) return GIORNO2.test(proposta) && GIUSTA(...d);
      if (!/^[+-]?\d{1,3}(\.\d{3})*,\d{2}-?$/.test(proposta)) return false;
      // «art. 2, 10»: in mezzo a una frase servono le migliaia o tre cifre prima della virgola
      return /\.\d{3},/.test(proposta) || /^[+-]?\d{3},$/.test(T[0]) || riga.length === ws.length;
    })
    .map(({ ws, proposta }) => {
      // i segni attorno al numero restano: «(2.346, 47)» → «(2.346,47)», «2 346 47 €» non arriva qui intero
      const a = ws[0].text.trim(),
        b = ws[ws.length - 1].text.trim();
      return { ws, testo: a.slice(0, a.indexOf(nudo(a))) + proposta + b.slice(b.lastIndexOf(nudo(b)) + nudo(b).length) };
    });
}

/* «12.03/2026», «16:01:2026», «02:02/2026», e in una pagina di date corte anche «23. 04. 26»: i segni fra giorno, mese e anno tornano
   quelli delle altre date della pagina. Le cifre non cambiano. Restituisce [{ws, testo}] */
export function dateConSegni(pezzi, contesto = []) {
  const tutte = [...pezzi.flat(), ...contesto]
      .map(w => nudo(w.text.trim()).match(/^(\d\d)([/.-])(\d\d)\2((?:19|20)?\d\d)$/))
      .filter(m => m && GIUSTA(m[1], m[3], '2000')),
    conta = f => tutte.filter(f).length,
    fra = ['/', '.', '-'].sort((a, b) => conta(m => m[2] === b) - conta(m => m[2] === a))[0],
    corte = conta(m => m[2] === fra && m[4].length === 2) > 2;
  const out = [];
  for (const ws of pezzi)
    for (let i = 0; i < ws.length; i++) {
      const t = ws[i].text.trim(),
        m = t.match(/^(\W*)(\d\d)([/.:,-])(\d\d)([/.:,-])((?:19|20)\d\d)(\W*)$/);
      if (m) {
        if (!GIUSTA(m[2], m[4], m[6]) || (m[3] === m[5] && !/[:,]/.test(m[3])) || (!tutte.length && m[3] === ',')) continue;
        // «01/04:2026»: il segno buono è quello che si è letto
        const suo = [m[3], m[5]].filter(x => /[/.]/.test(x)),
          f = suo.length === 1 ? suo[0] : fra;
        out.push({ ws: [ws[i]], testo: m[1] + m[2] + f + m[4] + f + m[6] + m[7] });
      } else if (corte && /^\d\d[/.]$/.test(t) && ws[i + 2]) {
        const g = ws.slice(i, i + 3),
          d = g
            .map(w => w.text.trim())
            .join('')
            .match(/^(\d\d)([/.])(\d\d)\2(\d\d)$/),
          stretti = g.slice(1).every((w, j) => w.bbox.x0 - g[j].bbox.x1 < (w.bbox.y1 - w.bbox.y0) * VICINI);
        if (!d || !stretti || d[2] !== fra || !GIUSTA(d[1], d[3], '2000') || g.some(w => w.altra)) continue;
        out.push({ ws: g, testo: d[0] });
        i += 2;
      }
    }
  return out;
}

/* Il punto letto al posto della virgola: «777.36» in una pagina dove gli altri importi hanno la virgola. Vale solo dove è un
   importo e non un'ora o un capitolo (daImporto): accanto a «euro» o a «Totale», o da solo, se è lungo o in colonna con altri
   importi. contesto = altre parole della stessa pagina. Restituisce [{ws, testo}] */
const IMPORTO = /^[+-]?\d{1,3}(\.\d{3})*,\d{2}$/;
export function numeriConVirgola(pezzi, contesto = []) {
  const altri = [...pezzi.flat(), ...contesto],
    con = altri.filter(w => IMPORTO.test(nudo(w.text.trim()))),
    senza = pezzi.flat().filter(w => PUNTO.test(nudo(w.text.trim())));
  if (con.length < 3 || con.length < senza.length) return [];
  const out = [];
  for (const ws of pezzi)
    ws.forEach((w, i) => {
      const t = w.text.trim(),
        n = nudo(t);
      if (!PUNTO.test(n) || (w.altra && w.altra.replace(/\D/g, '') !== n.replace(/\D/g, ''))) return;
      const alta = w.bbox.y1 - w.bbox.y0,
        // in colonna: lo stesso bordo destro di almeno due importi con la virgola
        incolonnato = con.filter(x => Math.abs(x.bbox.x1 - w.bbox.x1) < alta * 0.8).length > 1,
        lungo = /\.\d{3}\.|^[+-]?\d{3}\./.test(n);
      if (!daImporto(ws, i) || !(incolonnato || lungo || ws.length > 1)) return;
      out.push({ ws: [w], testo: t.replace(/\.(\d{2})(?=\D*$)/, ',$1') });
    });
  return out;
}

/* Pagine con importi interi (bilanci in lire): «6. 680.024», «504, 859,545», «80.000, 000» → «6.680.024», «504.859.545»,
   «80.000.000». Vale solo se nella pagina gli importi con le migliaia sono tanti e quasi nessuno ha i centesimi: altrove «1,250» può
   essere un decimale. Restituisce [{ws, testo}] */
const MIGLIAIA = /^[+-]?\d{1,3}(\.\d{3})+$/;
export function migliaiaIntere(pezzi, contesto = []) {
  const tutte = [...pezzi.flat(), ...contesto].map(w => nudo(w.text.trim())),
    interi = tutte.filter(t => MIGLIAIA.test(t)).length,
    centesimi = tutte.filter(t => /,\d{1,2}$/.test(t)).length;
  if (interi < 8 || centesimi > interi * 0.1) return [];
  const out = [];
  for (const ws of pezzi)
    for (let i = 0; i < ws.length; i++) {
      const presi = [ws[i]];
      // il pezzo prima finisce con il punto (o la virgola), quello dopo comincia con tre cifre
      while (i + 1 < ws.length) {
        const a = ws[i],
          b = ws[i + 1],
          alta = Math.max(a.bbox.y1 - a.bbox.y0, b.bbox.y1 - b.bbox.y0, 1);
        if (b.bbox.x0 - a.bbox.x1 > alta * VICINI) break;
        if (!/^[(+-]?\d{1,3}([.,]\d{3})*[.,]$/.test(a.text.trim()) || !/^\d{3}([.,]\d{3})*[.,]?\D?$/.test(b.text.trim())) break;
        presi.push(b);
        i++;
      }
      const unito = presi.map(w => w.text.trim()).join(''),
        n = nudo(unito).replace(/[.,]$/, '');
      if (!/^[+-]?\d{1,3}([.,]\d{3})+$/.test(n) || (presi.length === 1 && !n.includes(','))) continue;
      // «5. 186 abitanti» a inizio riga: è il numero di un elenco
      if (presi.length > 1 && presi[0] === ws[0] && ws.length > presi.length && /^\d{1,2}\.$/.test(presi[0].text.trim())) continue;
      if (presi.some(w => w.altra && !unito.replace(/\D/g, '').includes(w.altra.replace(/\D/g, '')))) continue;
      out.push({ ws: presi, testo: unito.replace(/[.,](?=\d{3})/g, '.') });
    }
  return out;
}

/* sistema sul posto i numeri delle righe lette ([{text, words}]): riunisce quelli spezzati (il primo pezzo diventa il numero
   intero, gli altri escono dalla riga) e mette la virgola dei centesimi. log = elenco delle correzioni automatiche.
   Restituisce {tolte: le parole uscite, cambiati: quanti numeri} */
export function sistemaNumeri(righe, { log = [], page = 0, virgole = true } = {}) {
  const tolte = new Set(),
    pezzi = () => righe.flatMap(l => pezziRiga((l.words || []).filter(w => !tolte.has(w))));
  let cambiati = 0;
  const applica = trovati => {
    for (const { ws, testo } of trovati) {
      const b = ws.map(w => w.bbox);
      log.push({ page, from: ws.map(w => w.text.trim()).join(' '), to: testo });
      Object.assign(ws[0], {
        text: testo,
        confidence: Math.min(...ws.map(w => w.confidence)),
        bbox: { x0: ws[0].bbox.x0, y0: Math.min(...b.map(x => x.y0)), x1: ws[ws.length - 1].bbox.x1, y1: Math.max(...b.map(x => x.y1)) },
      });
      ws.slice(1).forEach(w => tolte.add(w));
      cambiati++;
    }
  };
  applica(ibanDaUnire(pezzi()));
  applica(dateConSegni(pezzi()));
  applica(numeriDaUnire(pezzi()));
  if (virgole) applica(migliaiaIntere(pezzi()));
  if (virgole) applica(numeriConVirgola(pezzi()));
  if (cambiati)
    for (const l of righe) {
      l.words = (l.words || []).filter(w => !tolte.has(w));
      l.text = l.words.map(w => w.text).join(' ');
    }
  return { tolte, cambiati };
}

/* la virgola dei centesimi nelle celle rilette (c.lines), con il resto della pagina come termine di confronto */
export function virgoleNelleCelle(tabelle, parolePagina) {
  const di = new Map(),
    pezzi = tabelle.flatMap(t =>
      t.cells.flatMap(c =>
        (c.lines || []).map(l =>
          l.words
            .filter(w => !w.mark)
            .map(w => {
              const x = { text: w.t, confidence: w.conf, altra: w.altra, bbox: w };
              di.set(x, { w, l });
              return x;
            }),
        ),
      ),
    );
  for (const { ws, testo } of numeriConVirgola(
    pezzi,
    parolePagina.filter(w => w.bbox),
  )) {
    const { w, l } = di.get(ws[0]);
    w.t = testo;
    l.text = l.words.map(x => x.t).join(' ');
  }
}

/* i numeri di una cella letti in un altro modo nella pagina intera: si ricorda l'altra lettura, per «Rivedi» in Excel.
   righe = c.lines ([{words: [{t, x0, x1…}]}]), pw = le parole della pagina dentro la cella */
export function altreLetture(righe, pw) {
  const sole = s => s.replace(/\D/g, ''),
    dentro = (a, b) => (a.x0 + a.x1) / 2 > b.x0 && (a.x0 + a.x1) / 2 < b.x1 && (a.y0 + a.y1) / 2 > b.y0 && (a.y0 + a.y1) / 2 < b.y1;
  const celle = righe.flatMap(l => l.words);
  for (const w of pw) {
    const t = w.text.trim(),
      miei = celle.filter(c => dentro(c, w.bbox) || dentro(w.bbox, c));
    if (miei.length !== 1 || !/\d/.test(t + miei[0].t)) continue; // spezzata in modo diverso: non si confronta
    if (pw.filter(x => x !== w && (dentro(miei[0], x.bbox) || dentro(x.bbox, miei[0]))).length) continue;
    const altra = [t, w.altra].find(x => x && sole(x) !== sole(miei[0].t));
    if (altra) miei[0].altra = altra;
  }
}
