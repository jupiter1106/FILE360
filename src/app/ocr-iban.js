/* file360 · Gli IBAN di una pagina scansionata (solo testo). Un IBAN italiano ha due controlli indipendenti, il resto della divisione
   per 97 e la lettera dopo le prime quattro cifre: insieme lasciano passare un errore su 2.500. Quindi:
   - uno letto a pezzi, o con una «O» al posto di uno zero, torna intero da solo se i controlli lo confermano (ibanDaUnire);
   - gli altri si segnalano per intero, con la proposta se c'è una sola correzione di un carattere che fa tornare tutto (ibanDubbi).
   Gli IBAN esteri si controllano solo dopo la parola «IBAN». */
const LUNGO = 27; // IT + 2 cifre + lettera + 22 cifre
const DISPARI = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
const IN_CIFRA = { R: 8, O: 0, D: 0, Q: 0, I: 1, L: 1, T: 1, '!': 1, '|': 1, Z: 2, A: 4, S: 5, G: 6, B: 8, '&': 8 };
const IN_LETTERA = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 6: 'G', 8: 'B', '€': 'C' };
// come si scrive: tutto unito, a gruppi di quattro, o a campi (paese, controllo, CIN, ABI, CAB, conto)
const GRUPPI = [
  [4, 8, 12, 16, 20, 24],
  [2, 4, 5, 10, 15],
  [4, 5, 10, 15],
];
const grataDi = tagli => [0, 1].flatMap(n => GRUPPI.filter(g => g.filter(t => tagli.includes(t)).length === g.length - n))[0] || [];
const cod = c => (c >= 'A' ? c.charCodeAt(0) - 55 : +c);
const stretto = t =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9&€!|]/g, '');

export function resto97(s) {
  let r = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(cod(c))) r = (r * 10 + +d) % 97;
  return r === 1;
}
const cin = b => {
  let t = 0;
  for (let i = 0; i < b.length; i++) t += i % 2 ? cod(b[i]) % 10 : DISPARI[+b[i]];
  return String.fromCharCode(65 + (t % 26));
};
// ne è caduta la testa, «I» o «IT»: i due controlli, che la comprendono, dicono che era quella
const conTesta = s => ['I', 'IT'].map(t => t + s).find(t => italiano(t)) || s;
// basta il primo controllo quando i caratteri sono quelli letti; con qualcosa di cambiato servono tutti e due
const inRegola = s => /^IT\d{2}[A-Z]\d{22}$/.test(s) && resto97(s);
const italiano = s => /^IT\d{2}[A-Z]\d{22}$/.test(s) && resto97(s) && cin(s.slice(5)) === s[4];

// ogni carattere al suo posto: lettere dove ci vogliono lettere e cifre dove ci vogliono cifre
function forma(s) {
  if (s.length !== LUNGO) return s;
  return [...s]
    .map((c, i) => (i === 0 ? (/[I1LT|!]/.test(c) ? 'I' : c) : i === 1 ? (/[T17IF]/.test(c) ? 'T' : c) : i === 4 ? (IN_LETTERA[c] ?? c) : (IN_CIFRA[c] ?? c)))
    .join('');
}

/* quanto un tratto somiglia a un IBAN italiano: i caratteri fuori posto, mancanti o in più (allineamento con «IT99A9999…») */
function lontano(s) {
  const va = (c, j) => (j === 0 ? /[I1L|!T]/ : j === 1 ? /[T17IF]/ : j === 4 ? /[A-Z€]/ : /[\dODIQ&!|SBZGL]/).test(c);
  let r = Array.from({ length: LUNGO + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    const q = [i];
    for (let j = 1; j <= LUNGO; j++) q[j] = Math.min(r[j] + 1, q[j - 1] + 1, r[j - 1] + (va(s[i - 1], j - 1) ? 0 : 1));
    r = q;
  }
  return r[LUNGO];
}
const PAROLA_IBAN = /^[^\p{L}\d]*[1IFTL][B8R]?[BR8]?[AÀRO][NH][^\p{L}\d]*$|^\W*[I1L][B8R][A4À][NM]\W*$/iu;
// una parola vera, una data, un importo: non fanno parte di un IBAN
const estranea = t => /^\p{L}{3,}[^\d]*$/u.test(t.replace(/^\W+/, '')) || /\d[/,]\d|\d\.\d{2,3}([.,]|$)|%/.test(t);

/* i tratti di una riga che sembrano un IBAN: [{ws, s, dopo: c'era scritto «IBAN»}] */
export function trattiIban(ws) {
  const T = ws.map(w => w.text.trim()),
    S = T.map(stretto),
    out = [];
  for (let i = 0; i < ws.length; i++) {
    if (!S[i] || (estranea(T[i]) && !/^[I1L|!]T\w?\W?$/.test(T[i])) || /^\p{Ll}+\W*$/u.test(T[i]) || PAROLA_IBAN.test(T[i])) continue; // non comincia da «su» o «di»
    const dopo = [1, 2].some(k => PAROLA_IBAN.test(T[i - k] || '') && (k === 1 || S[i - 1].length < 2));
    let best = null,
      s = '';
    for (let j = i; j < ws.length && j < i + 14; j++) {
      if (j > i && /N\W*$/.test(T[j]) && PAROLA_IBAN.test(T[j])) break; // «Sr 1BAN IT32…»: comincia dopo
      if (
        j > i &&
        estranea(T[j]) &&
        !(/^\p{L}{3,5}$/u.test(T[j]) && (dopo || s.length > 15 || /^[I1LT|!][T17IF]\d{2}/.test(s)) && /\d/.test((S[j + 1] || '') + (S[j + 2] || '')))
      )
        break;
      s += S[j];
      if (s.length > LUNGO + 5) break;
      if (s.length < 15 || !S[j]) continue;
      const d = lontano(s);
      if (!best || d < best.d) best = { i, j, s, d };
    }
    if (!best) continue;
    const cifre = best.s.replace(/\D/g, '').length,
      testa = (/^[I1LT|!][T17IF]/.test(best.s) && best.s.length > 19) || /^T\d\d[A-Z]\d{20,23}$/.test(best.s),
      // il paese e le cifre di controllo si sono persi: resta il CIN con l'ABI, il CAB e il conto
      L = S.slice(best.i, best.j + 1).filter(Boolean),
      monco = cifre > 19 && L.length < 6 && (/^[A-Z]\d{5}/.test(best.s) || (L[0].length === 1 && L[1].length === 5 && L[2]?.length === 5)),
      // è caduto un pezzo in mezzo: «IT40 000010446009» (una partita IVA con «IT» davanti è più corta)
      corto = /^IT\d{2}[A-Z]?\d{10,}$/.test(best.s),
      // la stampa a campi o a gruppi di quattro si riconosce anche se la testa è illeggibile (non una fila di anni)
      campi = L.some((x, k) => k && x.length === 5 && L[k + 1]?.length === 5 && L[k + 2]?.length > 4 && L[k - 1].length < 3) && cifre > 15,
      quattro = cifre > 18 && L.filter((x, k) => x.length === 4 && !/^(19|20)\d\d$/.test(x) && (L[k + 1] || L[k - 1]).length > 2).length > 3,
      // in frantumi: «20 N0 20087 2 20 100 01»
      frantumi = L.length > 4 && cifre > 13 && L.some(x => x.length === 5) && L.some(x => x.length < 5 && /^[A-Z]\d|\d[A-Z]$/.test(x)),
      // letto malissimo: un codice lungo di lettere e cifre mescolate
      codice =
        L.length < 5 && L.some(x => x.length > 6 && /[A-Z]/.test(x) && /\d{2}/.test(x)) && ws.slice(best.i, best.j + 1).some(w => (w.confidence ?? 100) < 80);
    if (
      cifre < 14 ||
      (best.s.length < 17 && !corto) ||
      best.d > (dopo || codice || frantumi || corto ? 12 : campi || quattro ? 10 : testa ? 7 : monco ? 6 : -1)
    )
      continue;
    out.push({ ...best, ws: ws.slice(best.i, best.j + 1), pezzi: S.slice(best.i, best.j + 1), dopo });
    i = best.j;
  }
  return out;
}

// «IBAN» letto male: «BAN», «1HAN», «I8AN», «IRA»
function quasiIBAN(t) {
  const s = [...stretto(t)].map(c => ({ 1: 'I', '|': 'I', '!': 'I', L: 'I', 8: 'B', H: 'B', R: 'B', '&': 'B', 4: 'A', M: 'N' })[c] ?? c).join('');
  if (s.length < 3 || s.length > 5) return false;
  let r = [0, 1, 2, 3, 4];
  for (let i = 1; i <= s.length; i++) {
    const q = [i];
    for (let j = 1; j < 5; j++) q[j] = Math.min(r[j] + 1, q[j - 1] + 1, r[j - 1] + (s[i - 1] === 'IBAN'[j - 1] ? 0 : 1));
    r = q;
  }
  return r[4] < 2;
}
/* un IBAN in frantumi in fondo alla riga, che non ha più niente della sua forma: «BAN STO 4284 7929 GA», «Anna: 1191 50 34942 ACUTO
   4478». Ci vuole almeno un pezzo letto male, e la parola «IBAN», o due punti prima, o tante cifre. Restituisce le parole o null */
function inFrantumi(ws) {
  const T = ws.map(w => w.text.trim()),
    parola = T.findIndex((t, i) => quasiIBAN(t) || (t.length < 4 && T[i + 1]?.length < 4 && quasiIBAN(t + T[i + 1]))),
    dopo = parola >= 0 ? parola + (quasiIBAN(T[parola]) ? 1 : 2) : -1,
    punti = T.findLastIndex(t => /\p{L}[^\s\d]*[:!]$/u.test(t)) + 1;
  if (dopo >= 0 && dopo < ws.length) {
    const fine = T.findLastIndex(t => /\d/.test(t)) + 1,
      sue = ws.slice(dopo, fine + (/^\p{L}{1,4}$/u.test(T[fine] || '') ? 1 : 0)),
      s = stretto(sue.map(w => w.text).join(''));
    if (sue.some(w => MAI.test(w.text) || /^\p{Ll}{4,}|\p{Ll}{5}/u.test(w.text.trim())) || s.length > 40) return null;
    return s.replace(/\D/g, '').length > 4 && s.length > 9 && sue.length > 1 && sue.some(incerta) ? sue : null;
  }
  let i = ws.length;
  while (i > punti && T[i - 1].length < 16 && !MAI.test(T[i - 1]) && !/^\p{Lu}?\p{Ll}{2,}\W*$/u.test(T[i - 1])) i--;
  const sue = ws.slice(i),
    s = stretto(T.slice(i).join('')),
    cifre = s.replace(/\D/g, '').length,
    gruppi = T.slice(i).filter(t => /\d\d/.test(t)).length;
  // tutta la riga è un numero lunghissimo letto male: «2006528 70000010554348», della testa non è rimasto niente
  if (!i && ws.length > 1 && ws.length < 5 && cifre > 17 && s.length < 32 && T.some(t => /^\d{12,}$/.test(t)) && sue.every(w => (w.confidence ?? 100) < 70))
    return sue;
  if (gruppi < 3 || s.length < 17 || s.length > 38 || !sue.some(incerta)) return null;
  return punti && i === punti ? (cifre > (/[A-Z]/.test(s) ? 10 : 17) ? sue : null) : cifre > 14 && /[A-Z]/.test(s) ? sue : null;
}
const MAI = /\d[/,]\d|\d\.\d{3}|\d\.\d\d\.|%|€/; // date, importi
const incerta = w => (w.confidence ?? 100) < 90; // anche le parole cambiate dalla seconda lettura (ocr-seconda.js)

/* le righe intere: un IBAN a gruppi larghi, o con una lettera caduta, può essere finito in due pezzi della stessa riga */
function righeDi(pezzi) {
  const out = [];
  for (const ws of pezzi) {
    const u = out[out.length - 1],
      ultima = u?.[u.length - 1],
      a = ultima?.bbox,
      b = ws[0]?.bbox;
    if (
      a &&
      b &&
      b.x0 > a.x1 &&
      b.x0 - a.x1 < (a.y1 - a.y0) * (/^IT\d{2}$/.test(ultima.text.trim()) ? 14 : 4) &&
      Math.abs(a.y0 + a.y1 - b.y0 - b.y1) < a.y1 - a.y0
    )
      u.push(...ws);
    else out.push([...ws]);
  }
  return out.filter(ws => ws.some(w => /\d/.test(w.text)));
}

/* gli IBAN giusti ma spezzati o con lettere al posto di cifre: [{ws, testo}], un elemento per ogni gruppo da riscrivere */
export function ibanDaUnire(pezzi) {
  const out = [];
  for (const riga of righeDi(pezzi))
    for (const { ws, s: letto, pezzi: P } of trattiIban(riga)) {
      const s = conTesta(letto),
        giusto = forma(s);
      P[0] = s.slice(0, s.length - letto.length) + P[0];
      if (!(giusto === s ? inRegola : italiano)(giusto)) continue;
      const tagli = [];
      P.reduce((n, p) => (tagli.push(n), n + p.length), 0);
      const grata = grataDi(tagli),
        inizi = [0, ...grata.filter(t => tagli.includes(t))];
      inizi.forEach((da, k) => {
        const a = inizi[k + 1] ?? LUNGO,
          mie = ws.filter((_, i) => tagli[i] >= da && tagli[i] < a && P[i]),
          // due gruppi letti attaccati tornano con lo spazio in mezzo
          testo = [...giusto.slice(da, a)].map((c, i) => (i && grata.includes(da + i) ? ' ' : '') + c).join(''),
          ora = mie[0].text.trim(),
          coda = mie[mie.length - 1].text.trim().match(/[).,;:]*$/)[0]; // la punteggiatura dopo il numero resta
        if (mie.length > 1 || ora !== testo + coda) out.push({ ws: mie, testo: testo + coda });
      });
    }
  return out;
}

// l'unico IBAN giusto che si ottiene cambiando, togliendo o aggiungendo un carattere (o prendendo l'altra lettura)
function corretto(s, altre) {
  const trovati = new Set(),
    prova = x => {
      const f = forma(x);
      // troppe lettere cambiate in cifre: a forza di tentare un IBAN giusto si trova sempre
      if (f.length === LUNGO && [...f].filter((c, i) => c !== x[i]).length < 3 && italiano(f)) trovati.add(f);
    };
  altre.forEach(prova);
  if (trovati.size === 1) return [...trovati][0];
  for (let i = 0; i <= s.length; i++) {
    if (s.length === LUNGO + 1) prova(s.slice(0, i) + s.slice(i + 1));
    for (const c of i === 4 ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : i < 2 ? 'IT' : '0123456789')
      if (s.length === LUNGO && i < LUNGO) prova(s.slice(0, i) + c + s.slice(i + 1));
      else if (s.length === LUNGO - 1) prova(s.slice(0, i) + c + s.slice(i));
  }
  return trovati.size === 1 ? [...trovati][0] : null;
}
function tagliDi(P) {
  const tagli = [];
  P.reduce((n, p) => (tagli.push(n), n + p.length), 0);
  return tagli;
}
const conGrata = (s, g) => (g.length ? [0, ...g].map((da, i) => s.slice(da, g[i] ?? LUNGO)).join(' ') : s);
const aGruppi = (s, P) => conGrata(s, grataDi(tagliDi(P)));

/* un IBAN dubbio riletto intero in più modi: letture = [testo della riga attorno]. Se una lettura, così com'è, passa i due controlli e
   nessun'altra ne dà uno diverso, è quello: {testo}. Sennò null */
export function ibanRiletto(letture, ws) {
  const trovati = new Set();
  let grata = grataDi(tagliDi(ws.map(w => stretto(w.text))));
  for (const t of letture) {
    const pezzi = t.split(/\s+/).map(stretto),
      s = pezzi.join(''),
      tagli = tagliDi(pezzi);
    for (let i = 0; i + LUNGO <= s.length; i++) {
      const x = s.slice(i, i + LUNGO),
        f = /^[I1LT|!][T17IF]/.test(x) ? forma(x) : x;
      if (!italiano(f) || [...f].filter((c, k) => c !== x[k]).length > 3) continue;
      trovati.add(f);
      // gli spazi come sono stampati: nella rilettura si vedono meglio che nei pezzi di prima
      const g = grataDi(tagli.map(k => k - i));
      if (g.length > grata.length) grata = g;
    }
  }
  return trovati.size === 1 ? conGrata([...trovati][0], grata) : null;
}

/* nessuna lettura torna: quella che più ha la forma di un IBAN, se ce l'ha più di ciò che si era letto prima. Resta da rivedere, ma
   intero e leggibile. dubbia: meno di tre letture uguali, e allora non si propone niente */
export function ibanSomiglia(letture, ws) {
  const P = ws.map(w => stretto(w.text)),
    conta = new Map();
  for (const t of letture) {
    const pezzi = t.split(/\s+/).map(stretto),
      s = pezzi.join(''),
      tagli = tagliDi(pezzi);
    let best = null;
    for (let i = 0; i + 25 < s.length; i++)
      for (const n of [LUNGO, 26, 28]) {
        const x = s.slice(i, i + n);
        if (x.length < n || !/^[I1LT|!][T17IF]\d\d/.test(x)) continue;
        // due cifre di controllo, poi la lettera: conta la testa, e la fine della riga
        const d = lontano(x) + (i + n < s.length ? 0.5 : 0);
        if (!best || d < best.d) best = { d, x: forma(x), g: grataDi(tagli.map(k => k - i)) };
      }
    if (!best || best.d > 2) continue;
    const c = conta.get(best.x);
    if (c) c.voti++;
    else conta.set(best.x, { ...best, voti: 1 });
  }
  const m = [...conta.values()].sort((a, b) => b.voti - a.voti || a.d - b.d)[0];
  return m && m.d < lontano(P.join('')) ? { testo: m.x.length === LUNGO ? conGrata(m.x, m.g) : m.x, dubbia: m.voti < 3 } : null;
}

/* {giusti: le parole degli IBAN che tornano, dubbi: [{ws, proposta}]} */
export function ibanDubbi(pezzi) {
  const giusti = new Set(),
    dubbi = [];
  for (const riga of righeDi(pezzi)) {
    const visti = new Set();
    for (const { ws, s, pezzi: P } of trattiIban(riga)) {
      ws.forEach(w => visti.add(w));
      if (inRegola(s) || (!/^IT/.test(s) && /^[A-Z]{2}\d{2}/.test(s) && resto97(s.replace(/[^A-Z0-9]/g, '')))) {
        ws.forEach(w => giusti.add(w));
        continue;
      }
      // le combinazioni delle due letture, parola per parola
      let altre = [''];
      ws.forEach((w, i) => {
        const v = w.altra ? [P[i], stretto(w.altra)] : [P[i]];
        altre = altre.flatMap(a => v.map(x => a + x)).slice(0, 64);
      });
      const v = corretto(s, altre);
      dubbi.push({ ws, proposta: v && !ws.some(w => w.dubbia) ? aGruppi(v, P) : null });
    }
    if (!visti.size) {
      const ws = inFrantumi(riga);
      if (ws) {
        ws.forEach(w => visti.add(w));
        dubbi.push({ ws, proposta: null });
      }
    }
    // «IBAN DE89 3704…»: gli altri paesi, solo se c'è scritto
    riga.forEach((w, i) => {
      if (!/^\W*IBAN\b/i.test(w.text) || visti.has(riga[i + 1]) || /^\p{Ll}/u.test(riga[i + 1]?.text || '')) return; // «l’IBAN del conto 4512»
      let j = i + 1,
        s = '';
      while (j < riga.length && s.length < 32 && /^[A-Z0-9]+[).,;:]*$/i.test(riga[j].text.trim())) s += stretto(riga[j++].text);
      if (s.length < 12 || !/\d{4}/.test(s)) return;
      const suoi = riga.slice(i + 1, j);
      if (/^[A-Z]{2}\d{2}/.test(s) && resto97(s)) suoi.forEach(x => giusti.add(x));
      else dubbi.push({ ws: suoi, proposta: null });
    });
  }
  return { giusti, dubbi };
}
