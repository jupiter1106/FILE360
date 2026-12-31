/* file360 · I conti di una pagina scansionata (solo testo): trova i numeri letti male che la rilettura non può vedere, perché i due
   motori sbagliano la stessa cifra. Due controlli:
   - quantità × prezzo = importo, solo nelle colonne in cui la regola torna in almeno tre righe della stessa pagina (anche con lo sconto);
   - la somma degli importi, l'IVA e il totale, solo se il conto giusto somiglia a ciò che si è letto (una o due cifre diverse):
     se è lontano, la pagina fa un altro conto (bolli, spese, acconti) e non si dice niente.
   Le regole si misurano su fatture inventate dal testo noto (test/bench/seconda_bench.js). */
const nudo = s => s.replace(/^["'«(\[{|]+|["'»)\]};:%€|]+$/g, '').replace(/^[.,;:]+|[.,;:]+$/g, '');
const cifre = s => s.replace(/\D/g, '');
const NUMERO = /^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,5})?$/;
const IMPORTO = /^[+-]?(\d{1,3}(\.\d{3})*|\d+),\d{2}$/;
const valore = t => (NUMERO.test(t) ? +t.replace(/\./g, '').replace(',', '.') : null);
const centesimi = v => Math.round(v * 100 + (v < 0 ? -1e-6 : 1e-6)) / 100;
const uguali = (a, b, tol = 0.011) => Math.abs(a - b) < tol;
const scrivi = (v, dec = 2) => v.toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: 'always' });

// il prezzo vero può avere più decimali di quelli scritti: il prodotto si scosta di mezzo centesimo per pezzo
const scarto = (prodotto, letto, pezzi) => !uguali(centesimi(prodotto), letto, 0.005) && Math.abs(prodotto - letto) <= 0.0051 * Math.abs(pezzi) + 0.005;
// quante cifre cambiano fra due numeri scritti (Levenshtein sulle sole cifre)
function distanza(a, b) {
  a = cifre(a);
  b = cifre(b);
  let r = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    r = n;
  }
  return r[b.length];
}

function leggi(n) {
  n.t = nudo(n.ws.map(w => w.text.trim()).join(' '));
  n.v = n.ws.length === 1 ? valore(n.t) : null;
  n.importo = IMPORTO.test(n.t);
  return n;
}

/* le parole in righe alte quanto il testo; in ogni riga i pezzi con una cifra diventano caselle: due pezzi vicini («12 ,50») sono
   lo stesso numero */
function griglia(parole) {
  const alte = parole.map(w => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b),
    alta = alte[alte.length >> 1] || 20,
    righe = [];
  for (const w of [...parole].sort((a, b) => a.bbox.y0 + a.bbox.y1 - b.bbox.y0 - b.bbox.y1)) {
    const cy = (w.bbox.y0 + w.bbox.y1) / 2,
      r = righe[righe.length - 1];
    if (r && cy - r.cy < alta * 0.8) {
      r.ws.push(w);
      r.cy += (cy - r.cy) / r.ws.length;
    } else righe.push({ cy, ws: [w] });
  }
  for (const r of righe) {
    r.ws.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    r.testo = r.ws.map(w => w.text).join(' ');
    r.numeri = [];
    for (const w of r.ws) {
      const u = r.numeri[r.numeri.length - 1],
        num = /\d/.test(w.text) && !/\p{L}{2}/u.test(w.text) && !/\d\s*%/.test(w.text);
      if (!num) continue;
      if (u && w.bbox.x0 - u.x1 < alta * 0.9) {
        u.ws.push(w);
        u.x1 = w.bbox.x1;
      } else r.numeri.push({ ws: [w], x0: w.bbox.x0, x1: w.bbox.x1 });
    }
    r.numeri.forEach(leggi);
  }
  return { righe, alta };
}

/* le colonne di numeri: caselle con lo stesso bordo destro, o che si coprono per più di metà */
function colonne(righe, alta) {
  const col = [];
  for (const r of righe)
    for (const n of r.numeri) {
      let c = col.find(k => Math.abs(k.x1 - n.x1) < alta * 1.2);
      if (!c && n.x1 - n.x0 < alta * 3) c = col.find(k => Math.abs((k.x0 + k.x1 - n.x0 - n.x1) / 2) < alta * 0.7);
      if (!c) col.push((c = { x0: n.x0, x1: n.x1, n: 0 }));
      c.x1 += (n.x1 - c.x1) / ++c.n;
      c.x0 += (n.x0 - c.x0) / c.n;
      n.col = c;
    }
  return col.filter(c => c.n > 2).sort((a, b) => a.x1 - b.x1);
}
/* una casella spezzata o scritta male («1 0», «489,1 9», «4,891, 90»): le sue cifre valgono solo se con quelle il prodotto torna */
function largo(n, intero) {
  const c = cifre(n.t);
  if (!intero && /[.,]\s*\d$/.test(n.t)) return n.v; // un decimale solo: manca una cifra
  return n.v == null && c && c.length < 12 ? +c / (intero ? 1 : 100) : n.v;
}
const nella = (r, c) => {
  const n = r.numeri.filter(x => x.col === c);
  return n.length === 1 ? n[0] : null;
};
// come nella(), ma i pezzi lontani che stanno sotto la stessa colonna («1 | 0») tornano una casella sola
function sotto(r, c, alta) {
  const dentro = n => (n.x0 + n.x1) / 2 > c.da - alta * 0.6 && (n.x0 + n.x1) / 2 < c.a + alta * 1.3,
    k = r.numeri.filter(n => n.col === c || dentro(n));
  if (k.length < 2) return k[0] || null;
  const uno = leggi({ ws: k.flatMap(n => n.ws), x0: k[0].x0, x1: k[k.length - 1].x1, col: c });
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
          if (x > 0 && y > 0 && cifre(C.t).length > 2 && uguali(centesimi(x * y * resta(r, B, C)), z)) {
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
      const testo = scrivi(v, dec),
        d = distanza(n.t, testo);
      out.push({ n, testo, d, voto: d - (diverse(n) ? 1.5 : 0) + (n === C ? 0 : cifre(n.t).length < 3 ? 1.2 : 0.5) - (n !== A && !n.importo ? 1 : 0) });
    };
  const giusto = a && b ? centesimi(a * b * f) : 0;
  if (giusto && !(c && manca === 0)) prova(C, giusto, 2);
  if (out.length && manca && uguali(giusto - c, manca)) out[0].voto -= 3;
  if (a && c) {
    const v = centesimi(c / a / f);
    if (uguali(centesimi(v * a * f), c)) prova(B, v, 2);
  }
  if (b && c) {
    const v = centesimi(c / b / f);
    if (uguali(centesimi(v * b * f), c)) (Number.isInteger(v) || !interi) && prova(A, v, Number.isInteger(v) ? 0 : 2);
  }
  return out.sort((x, y) => x.voto - y.voto)[0];
}

/* parole = quelle della pagina ({text, confidence, bbox}); dubbi = quelli di numeriDubbi ([{ws, proposta, perche}]).
   Restituisce i dubbi aggiornati: i numeri confermati da un conto escono, quelli sbagliati entrano con il valore giusto */
export function controllaConti(parole, dubbi) {
  const { righe, alta } = griglia(parole.filter(w => w.bbox && (w.text || '').trim())),
    col = colonne(righe, alta),
    T = terna(righe, col);
  if (!T) return dubbi;
  const di = new Map(dubbi.flatMap(d => d.ws.map(w => [w, d]))),
    tolti = new Set(),
    nuovi = [],
    segnate = new Set(),
    dubbia = n => n.ws.some(w => di.has(w) || segnate.has(w));
  const conferma = n => n.ws.forEach(w => di.has(w) && di.get(w).ws.every(x => n.ws.includes(x)) && tolti.add(di.get(w)));
  const segna = (n, proposta, conto) => {
    n.ws.forEach(w => di.has(w) && tolti.add(di.get(w)));
    for (let i = nuovi.length - 1; i >= 0; i--) if (nuovi[i].ws.some(w => n.ws.includes(w))) nuovi.splice(i, 1); // vale l'ultima parola
    n.ws.forEach(w => segnate.add(w));
    nuovi.push({ ws: n.ws, proposta, perche: conto ? 'conto' : 'forma', conto });
  };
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
      return A?.v != null && B?.v != null && C?.v != null && uguali(centesimi(A.v * B.v * g), C.v, g < 1 || T.tonda ? 0.011 : 0.005);
    };
    if (!torna()) [A, B, C] = [T.A, T.B, T.C].map(k => sotto(r, k, alta));
    const f = resta(r, B, C),
      scritto = (x, y, z, segno = '=') => `${x} × ${y}${f < 1 ? ` − ${String(centesimi((1 - f) * 100)).replace('.', ',')}%` : ''} ${segno} ${z}`;
    if (ultima >= 0 && TOTALE.test(r.testo)) return;
    if (torna()) {
      // il conto torna ma c'è uno sgorbio attaccato («5]») o manca lo zero in fondo («12.293,4»): si propone il numero pulito
      [A, B, C].forEach((n, j) => {
        const zero = j && !n.importo && T.importi && cifre(scrivi(n.v)).length > cifre(n.t).length;
        if (zero || SPORCO.test(n.ws[0].text.trim()))
          segna(n, zero ? scrivi(n.v) : n.t, scritto(A.t, T.importi ? scrivi(B.v) : B.t, T.importi ? scrivi(C.v) : C.t));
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
        !uguali(C.v / B.v, Math.round(C.v / B.v), 0.0051) &&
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
    const pulito = (n, j) => (n.v == null ? scrivi(largo(n, !j) || 0, j ? 2 : 0) : n.t),
      [a, b, c] = [largo(A, true), largo(B), largo(C)];
    if (a > 0 && b > 0 && uguali(centesimi(a * b * f), c)) {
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
        ((parte > 39 && parte < 100 && uguali((a * b * parte) / 100, c)) || righe.filter(x => resta(x, nella(x, T.B), nella(x, T.C)) < 1).length > 1);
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
      if (A.v == null && T.interi && b && c && !uguali(c / b / f, Math.round(c / b / f), 0.0051) && !dubbia(B)) rotti.push(C);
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
    if (cifre(n.t).length < 3) continue;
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
      (uguali(b, somma) ? (certa ? 2 : 1) : 0) +
      (uguali(b, val(base)) ? 1 : 0) +
      (iva && aliquota && uguali(ivaDi(b), val(iva), 0.021) ? 1 : 0) +
      (tot && uguali(b + ivaDi(b), val(tot), 0.021) ? 1 : 0),
    b = [val(base), somma, ...(tot && iva ? [centesimi(val(tot) - val(iva))] : [])].sort((x, y) => voto(y) - voto(x))[0];
  if (voto(b) < 2) return;
  const confronta = (n, v, conto) => {
    if (!n) return;
    if (n.v != null && uguali(n.v, v, 0.021)) return conferma(n);
    const giusto = scrivi(v);
    if (distanza(n.t, giusto) <= 2) segna(n, giusto, conto(giusto));
  };
  confronta(base, b, v => (uguali(b, somma) ? `la somma degli importi è ${v}` : `${scrivi(val(tot))} − ${scrivi(val(iva))} = ${v}`));
  if (aliquota) confronta(iva, ivaDi(b), v => `${aliquota}% di ${scrivi(b)} = ${v}`);
  if (iva) confronta(tot, centesimi(b + ivaDi(b)), v => `${scrivi(b)} + ${scrivi(ivaDi(b))} = ${v}`);
}
