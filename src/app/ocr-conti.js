import { centesimi, colonne, distanza, griglia, largo, leggiNumero, nella, scriviImporto, soloCifre, stessoImporto, valore } from './ocr-griglia.js';
import { ibanDubbi } from './ocr-iban.js';
import { controllaSaldi } from './ocr-saldi.js';
/* file360 · I conti di una pagina scansionata (solo testo): trova i numeri letti male che la rilettura non può vedere, perché i due
   motori sbagliano la stessa cifra. Due controlli:
   - quantità × prezzo = importo, solo nelle colonne in cui la regola torna in almeno tre righe della stessa pagina (anche con lo sconto);
   - la somma degli importi, l'IVA e il totale, solo se il conto giusto somiglia a ciò che si è letto (una o due cifre diverse):
     se è lontano, la pagina fa un altro conto (bolli, spese, acconti) e non si dice niente.
   Gli estratti conto, dove a legare i numeri è il saldo, stanno in ocr-saldi.js.
   Le regole si misurano su fatture inventate dal testo noto (test/bench/seconda_bench.js). */
// il prezzo vero può avere più decimali di quelli scritti: il prodotto si scosta di mezzo centesimo per pezzo
const scarto = (prodotto, letto, pezzi) => !stessoImporto(centesimi(prodotto), letto, 0.005) && Math.abs(prodotto - letto) <= 0.0051 * Math.abs(pezzi) + 0.005;
// come nella(), ma i pezzi lontani che stanno sotto la stessa colonna («1 | 0») tornano una casella sola
export function sotto(r, c, alta) {
  const dentro = n => (n.x0 + n.x1) / 2 > c.da - alta * 0.6 && (n.x0 + n.x1) / 2 < c.a + alta * 1.3,
    k = r.numeri.filter(n => n.col === c || dentro(n));
  if (k.length < 2) return k[0] || null;
  const uno = leggiNumero({ ws: k.flatMap(n => n.ws), x0: k[0].x0, x1: k[k.length - 1].x1, col: c });
  r.numeri = r.numeri.filter(n => !k.includes(n)).concat(uno);
  r.numeri.sort((a, b) => a.x0 - b.x0);
  return uno;
}

// lo sconto scritto fra prezzo e importo («15%»): la parte che resta da pagare
function resta(r, B, C) {
  if (!B || !C) return 1;
  const s = r.ws.filter(w => w.bbox.x0 >= B.x1 && w.bbox.x1 <= C.x0 && /^\d{1,2}([.,]\d{1,2})?%$/.test(w.text.trim()));
  return s.length === 1 ? 1 - parseFloat(s[0].text.replace(',', '.')) / 100 : 1;
}

// le tre colonne di cui la terza è il prodotto delle prime due
function terna(righe, col) {
  let best = null;
  for (let a = 0; a < col.length; a++)
    for (let b = a + 1; b < col.length; b++)
      for (let c = b + 1; c < col.length; c++) {
        let tot = 0,
          giuste = 0,
          vere = 0;
        for (const r of righe) {
          const [A, B, C] = [col[a], col[b], col[c]].map(k => nella(r, k));
          if (!A || !B || !C) continue;
          // anche un numero scritto male («1313.67») conta, se con le sue cifre il prodotto torna
          const [x, y, z] = [largo(A, true), largo(B), largo(C)];
          if (A.v != null && B.v != null && C.importo) tot++;
          if (x > 0 && y > 0 && soloCifre(C.t).length > 2 && stessoImporto(centesimi(x * y * resta(r, B, C)), z)) {
            giuste++;
            if (x !== 1 && y !== 1) vere++; // «1 × 50 = 50» non dimostra niente
          }
        }
        if (vere >= 2 && giuste >= 3 && giuste >= tot * 0.3 && (!best || giuste > best.giuste)) best = { A: col[a], B: col[b], C: col[c], giuste };
      }
  return best;
}

/* una riga in cui il prodotto non torna: quale dei tre numeri, corretto da solo, lo fa tornare cambiando meno cifre;
   a pari merito l'importo, che è il più lungo e si legge male più spesso. manca = quanto manca alla somma degli importi letti per
   fare il totale scritto sotto: se è zero gli importi sono giusti, se è la correzione di questo è lui quello sbagliato */
function colpevole(A, B, C, f, { manca, interi }, diverse) {
  const [a, b, c] = [largo(A, true), largo(B), largo(C)],
    out = [],
    prova = (n, v, dec) => {
      if (!(v > 0) || !isFinite(v)) return;
      const testo = scriviImporto(v, dec),
        d = distanza(n.t, testo);
      out.push({ n, testo, d, voto: d - (diverse(n) ? 1.5 : 0) + (n === C ? 0 : soloCifre(n.t).length < 3 ? 1.2 : 0.5) - (n !== A && !n.importo ? 1 : 0) });
    };
  const giusto = a && b ? centesimi(a * b * f) : 0;
  if (giusto && !(c && manca === 0)) prova(C, giusto, 2);
  if (out.length && manca && stessoImporto(giusto - c, manca)) out[0].voto -= 3;
  if (a && c) {
    const v = centesimi(c / a / f);
    if (stessoImporto(centesimi(v * a * f), c)) prova(B, v, 2);
  }
  if (b && c) {
    const v = centesimi(c / b / f);
    if (stessoImporto(centesimi(v * b * f), c)) (Number.isInteger(v) || !interi) && prova(A, v, Number.isInteger(v) ? 0 : 2);
  }
  return out.sort((x, y) => x.voto - y.voto)[0];
}

/* parole = quelle della pagina ({text, confidence, bbox}); dubbi = quelli di numeriDubbi ([{ws, proposta, perche}]).
   Restituisce i dubbi aggiornati: i numeri confermati da un conto escono, quelli sbagliati entrano con il valore giusto */
export function controllaConti(parole, dubbi) {
  const { righe, alta } = griglia(parole.filter(w => w.bbox && (w.text || '').trim())),
    col = colonne(righe, alta),
    T = terna(righe, col);
  const di = new Map(dubbi.flatMap(d => d.ws.map(w => [w, d]))),
    tolti = new Set(),
    nuovi = [],
    segnate = new Set(),
    dubbia = n => n.ws.some(w => di.has(w) || segnate.has(w));
  const conferma = n => n.ws.forEach(w => di.has(w) && di.get(w).ws.every(x => n.ws.includes(x)) && tolti.add(di.get(w)));
  const segna = (n, giusta, conto) => {
    const letto = n.ws.map(w => w.text).join(''),
      [a, b] = [letto, giusta || ''].map(soloCifre);
    // un meno che c'è non l'ha inventato il motore: se il conto torna solo togliendolo, è il conto a essere un altro
    const senzaMeno = giusta && /-/.test(letto) && !giusta.includes('-');
    if (senzaMeno && a === b) return;
    // mezzo numero diverso: il conto torna per caso, o con una riga che non si è letta
    const proposta = giusta && !senzaMeno && distanza(a, b) <= Math.max(2, b.length / 2) ? giusta : null;
    n.ws.forEach(w => di.has(w) && tolti.add(di.get(w)));
    for (let i = nuovi.length - 1; i >= 0; i--) if (nuovi[i].ws.some(w => n.ws.includes(w))) nuovi.splice(i, 1); // vale l'ultima parola
    n.ws.forEach(w => segnate.add(w));
    nuovi.push({ ws: n.ws, proposta, perche: conto ? 'conto' : 'forma', conto });
  };
  if (!T) {
    // le cifre di un IBAN non sono importi
    const { giusti, dubbi: rotti } = ibanDubbi(righe.map(r => r.ws)),
      iban = new Set([...giusti, ...rotti.flatMap(d => d.ws)]);
    controllaSaldi(
      righe.map(r => ({ ...r, ws: r.ws.filter(w => !iban.has(w)) })),
      alta,
      { conferma, segna, dubbia },
    );
    return [...dubbi.filter(d => !tolti.has(d)), ...nuovi];
  }
  const monco = n => n && T.importi && !n.importo && !dubbia(n) && segna(n, null);
  for (const c of [T.A, T.B, T.C]) {
    const puliti = righe.map(r => nella(r, c)).filter(n => n && n.v != null);
    c.da = Math.min(...puliti.map(n => n.x0));
    c.a = Math.max(...puliti.map(n => n.x1));
  }
  // i prezzi hanno tutti due decimali? allora uno che ne ha di meno è monco
  T.importi = righe.filter(r => nella(r, T.B)?.importo).length > righe.filter(r => nella(r, T.B)?.v != null).length * 0.7;
  T.interi = righe.every(r => !(nella(r, T.A)?.v % 1));
  // «3 × 146,51 = 439,52»: un centesimo in meno è un arrotondamento se capita in più righe, sennò è una cifra letta male
  const vicine = righe
    .map(r => [T.A, T.B, T.C].map(c => nella(r, c)))
    .filter(([A, B, C]) => A?.v != null && B?.importo && C?.importo && scarto(A.v * B.v, C.v, A.v));
  T.tonda = vicine.length > 1 || T.giuste < 5;
  const inizio = righe.findIndex(r => nella(r, T.B)?.importo);
  const fine = righe.findLastIndex(r => [T.A, T.B, T.C].every(c => nella(r, c)?.v != null));
  const piede = righe.slice(fine + 1, fine + 9).find(r => TOTALE.test(r.testo) && r.numeri.length),
    letti = righe.slice(Math.max(0, inizio), fine + 1).reduce((t, r) => t + (r.numeri.filter(n => n.col === T.C).map(n => largo(n))[0] || 0), 0),
    manca = piede ? centesimi((largo(piede.numeri[piede.numeri.length - 1]) || 0) - letti) : null;
  let somma = 0,
    certa = true, // la somma è fatta solo di righe in cui il conto torna
    ultima = -1;
  righe.forEach((r, i) => {
    let [A, B, C] = [T.A, T.B, T.C].map(k => nella(r, k));
    const torna = () => {
      const g = resta(r, B, C);
      return A?.v != null && B?.v != null && C?.v != null && stessoImporto(centesimi(A.v * B.v * g), C.v, g < 1 || T.tonda ? 0.011 : 0.005);
    };
    if (!torna()) [A, B, C] = [T.A, T.B, T.C].map(k => sotto(r, k, alta));
    const f = resta(r, B, C),
      scritto = (x, y, z, segno = '=') => `${x} × ${y}${f < 1 ? ` − ${String(centesimi((1 - f) * 100)).replace('.', ',')}%` : ''} ${segno} ${z}`;
    if (ultima >= 0 && TOTALE.test(r.testo)) return;
    if (torna()) {
      // il conto torna ma c'è uno sgorbio attaccato («5]») o manca lo zero in fondo («12.293,4»): si propone il numero pulito
      [A, B, C].forEach((n, j) => {
        const zero = j && !n.importo && T.importi && soloCifre(scriviImporto(n.v)).length > soloCifre(n.t).length;
        if (zero || SPORCO.test(n.ws[0].text.trim()))
          segna(n, zero ? scriviImporto(n.v) : n.t, scritto(A.t, T.importi ? scriviImporto(B.v) : B.t, T.importi ? scriviImporto(C.v) : C.t));
        else conferma(n);
      });
      somma += C.v;
      ultima = i;
      return;
    }
    if (!A || !B || !C) {
      if (i < inizio || !(B || C)) return;
      // manca una casella: qui si può dire solo se un prezzo o un importo è monco; un importo da solo («Trasporto 20,00») si somma
      if ((A || B) && i < fine) [B, C].forEach(monco);
      // senza la quantità si vede ancora se l'importo non è un multiplo del prezzo
      if (
        !A &&
        B?.importo &&
        C?.importo &&
        T.interi &&
        i < fine &&
        f === 1 &&
        B.v &&
        !stessoImporto(C.v / B.v, Math.round(C.v / B.v), 0.0051) &&
        !dubbia(B) &&
        !dubbia(C) &&
        r.testo.match(/\p{L}/u)
      )
        segna(C, null, `${C.t} non è un multiplo di ${B.t}`);
      certa = false;
      if (C) r.sola = C;
      return;
    }
    ultima = i;
    const pulito = (n, j) => (n.v == null ? scriviImporto(largo(n, !j) || 0, j ? 2 : 0) : n.t),
      [a, b, c] = [largo(A, true), largo(B), largo(C)];
    if (a > 0 && b > 0 && stessoImporto(centesimi(a * b * f), c)) {
      const giusti = [A, B, C].map(pulito);
      [A, B, C].forEach((n, j) => (n.v == null ? segna(n, giusti[j], scritto(...giusti)) : conferma(n)));
      somma += c;
      return;
    }
    // una colonna in mezzo (sconto) o un prezzo arrotondato: il prodotto può non tornare per un buon motivo
    const inMezzo = r.numeri.some(n => ![A, B, C].includes(n) && n.x0 > A.x1 && n.x1 < C.x0) || (f === 1 && /\d\s*%/.test(r.testo));
    const quasi = B.importo && C.importo && T.interi && scarto(a * B.v * f, C.v, a) && (T.tonda || f < 1);
    // uno sconto che non si è letto: l'importo è una percentuale tonda del prodotto, o le altre righe della tabella ce l'hanno
    const parte = Math.round((c / a / b) * 100),
      sconto =
        f === 1 &&
        ((parte > 39 && parte < 100 && stessoImporto((a * b * parte) / 100, c)) || righe.filter(x => resta(x, nella(x, T.B), nella(x, T.C)) < 1).length > 1);
    if (inMezzo || quasi || sconto) {
      certa = false;
      somma += c || 0;
      return;
    }
    const k = colpevole(A, B, C, f, { manca, interi: T.interi }, n => n.ws.some(w => di.get(w)?.perche === 'letture'));
    if (!k || k.d > 2) {
      certa = false;
      somma += c || 0;
      const rotti = [A, B, C].filter(n => n.v == null);
      // «2a × 837,83 = 15.432,26»: qualunque sia la quantità, uno degli altri due è sbagliato
      if (A.v == null && T.interi && b && c && !stessoImporto(c / b / f, Math.round(c / b / f), 0.0051) && !dubbia(B)) rotti.push(C);
      [B, C].forEach(monco);
      if (rotti.length) rotti.forEach(n => dubbia(n) || segna(n, null, scritto(A.t, B.t, C.t, 'non fa')));
      else if (![B, C].some(dubbia)) [B, C].forEach(n => segna(n, null, scritto(A.t, B.t, C.t, 'non fa')));
      return;
    }
    if (k.n === C) certa = false;
    const giusti = [A, B, C].map((n, j) => (n === k.n ? k.testo : pulito(n, j))),
      conto = scritto(...giusti);
    [A, B, C].forEach((n, j) => (n === k.n || n.v == null ? segna(n, giusti[j], conto) : conferma(n)));
    somma += valore(giusti[2]);
  });
  if (ultima >= 0) totali(righe, ultima, centesimi(somma), certa, { conferma, segna, monco });
  return [...dubbi.filter(d => !tolti.has(d)), ...nuovi];
}

const SPORCO = /^[^\d€+()|-].*\d|\d[^\d.,;:€%()|]+$/;
const TOTALE = /\b(totale?|imponibile|sub-?totale|I\.?V\.?A\.?|imposta)\b/i;

/* sotto la tabella: imponibile, IVA (con la percentuale scritta accanto) e totale. L'imponibile giusto è quello che va d'accordo con
   più numeri fra la somma delle righe, l'IVA e il totale; chi resta fuori si segnala solo se somiglia al valore giusto */
function totali(righe, ultima, somma, certa, { conferma, segna, monco }) {
  for (const r of righe.slice(0, ultima)) if (r.sola) somma = centesimi(somma + (r.sola.v || 0));
  let base, iva, tot, aliquota, altro;
  for (const r of righe.slice(ultima + 1, ultima + 9)) {
    const n = r.numeri[r.numeri.length - 1];
    // un altro importo in mezzo («Bollo 2,00», «Spese 5,00»): il totale non è più imponibile e IVA
    if (n?.importo && !TOTALE.test(r.testo) && base) altro = true;
    if (!n || !TOTALE.test(r.testo) || r.ws.some(w => /^\p{L}{3}/u.test(w.text) && w.bbox.x0 > n.x1)) continue;
    monco(n);
    if (soloCifre(n.t).length < 3) continue;
    if (/\b(I\.?V\.?A\.?|imposta)\b/i.test(r.testo) && base) {
      if (/bollo/i.test(r.testo)) altro = true;
      else if (iva) return; // più aliquote: è un altro conto
      if (altro) continue;
      iva = n;
      aliquota = +(r.testo.match(/(\d ?\d?)\s*%/)?.[1] || '').replace(' ', '') || null;
    } else if (!base) base = n;
    else {
      tot = altro ? null : n;
      break;
    }
  }
  if (!base) return;
  const val = n => (n ? largo(n) : null),
    ivaDi = b => (iva ? (aliquota ? centesimi((b * aliquota) / 100) : val(iva)) : 0),
    voto = b =>
      (stessoImporto(b, somma) ? (certa ? 2 : 1) : 0) +
      (stessoImporto(b, val(base)) ? 1 : 0) +
      (iva && aliquota && stessoImporto(ivaDi(b), val(iva), 0.021) ? 1 : 0) +
      (tot && stessoImporto(b + ivaDi(b), val(tot), 0.021) ? 1 : 0),
    b = [val(base), somma, ...(tot && iva ? [centesimi(val(tot) - val(iva))] : [])].sort((x, y) => voto(y) - voto(x))[0];
  if (voto(b) < 2) return;
  const confronta = (n, v, conto) => {
    if (!n) return;
    if (n.v != null && stessoImporto(n.v, v, 0.021)) return conferma(n);
    const giusto = scriviImporto(v);
    if (distanza(n.t, giusto) <= 2) segna(n, giusto, conto(giusto));
  };
  confronta(base, b, v =>
    stessoImporto(b, somma) ? `la somma degli importi è ${v}` : tot && iva ? `${scriviImporto(val(tot))} − ${scriviImporto(val(iva))} = ${v}` : null,
  );
  if (aliquota) confronta(iva, ivaDi(b), v => `${aliquota}% di ${scriviImporto(b)} = ${v}`);
  if (iva) confronta(tot, centesimi(b + ivaDi(b)), v => `${scriviImporto(b)} + ${scriviImporto(ivaDi(b))} = ${v}`);
}
