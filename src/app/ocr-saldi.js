import { scriviImporto, soloCifre } from './ocr-griglia.js';
/* file360 · I conti di un estratto conto scansionato (solo testo). Il saldo di ogni riga è quello di prima più o meno il movimento:
   una catena in cui ogni numero è legato ai vicini, quindi si vede quale non torna e quanto dovrebbe fare. Fra tutte le spiegazioni
   si prende quella che cambia meno cifre; se due si equivalgono il numero si segnala senza proporre niente.
   Senza la colonna del saldo si guardano le somme: i movimenti con il totale, il saldo iniziale e i totali con quello finale.
   Le colonne si riconoscono dai conti che tornano, non dalle intestazioni. I valori sono in centesimi. */
const PULITO = /^[+-]?\d{1,3}(\.\d{3})*,\d{2}-?$/;
const netto = w =>
  w.text
    .trim()
    .replace(/^[–—−]/, '-')
    .replace(/[^\p{L}\d]+$/u, '');
const SIMILI = { O: 0, o: 0, D: 0, Q: 0, I: 1, l: 1, i: 1, t: 1, '!': 1, Z: 2, z: 2, A: 4, S: 5, s: 5, G: 6, T: 7, B: 8, R: 8, g: 9, q: 9 };
const euro = v => scriviImporto(v / 100);
const ILLEGGIBILE = 2.6; // la cella non somiglia al valore
const MANCA = 2.2; // il movimento non si è letto
const LARGO = 60; // quanti saldi possibili si tengono per riga

/* le parole di una riga che stanno in una colonna: il numero come si è letto, in centesimi */
function cella(r, c) {
  const ws = r.ws.filter(w => {
    const m = (w.bbox.x0 + w.bbox.x1) / 2,
      t = w.text.trim();
    return m > c.da && m < c.a && !/^[|¦_[\]'‘’"«».,]+$/.test(t) && !(/\p{L}{3}/u.test(t) && !/\d/.test(t)) && !/\d\/\d|%/.test(t);
  });
  // «4.000,86 :», «212,77 -», «300,79 i»: un numero intero con uno sgorbio dopo
  const intero = ws.findIndex(w => PULITO.test(netto(w)));
  if (intero >= 0 && ws.slice(intero + 1).every(w => w.text.trim().length < 2 && !/\d/.test(w.text))) ws.splice(intero + 1);
  if (ws.length > 1 && /^[^-–—\d\p{L}]$/u.test(ws[0].text.trim())) ws.shift();
  if (!ws.length) return null;
  const testo = ws
      .map(w => w.text.trim())
      .join('')
      .replace(/[–—−]/g, '-')
      .replace(/^[|[\]]+|[|'‘’"«»[\]]+$/g, ''),
    corpo = [...testo.replace(/[^\p{L}\d!]/gu, '')].map(x => SIMILI[x] ?? x).join('');
  if (!/\d/.test(testo)) return null;
  const n = { ws, testo, corpo, meno: /^-|[\d,]-$/.test(testo) };
  n.forse = !n.meno && /^[^\p{L}\d+]/u.test(testo); // «.516,07», «‘4.786,11»: il segno meno letto come una macchia
  n.pulito = PULITO.test(ws.map(netto).join('')) && (ws.length === 1 || (ws.length === 2 && /^[-–—]$/.test(ws[0].text.trim())));
  n.senza = /^-?[.,'‘’"«»*~]+\d{3}[.,]/.test(testo); // «.516,07»: davanti è caduta una cifra, o il segno
  n.v = /^[+\-.,'‘’«»~_*]*\d[\d.,]*-?$/.test(testo) && corpo.length > 2 && corpo.length < 12 ? +corpo : null;
  // le altre letture della stessa casella: quella del secondo motore, o tutte quelle di ocr-importi.js
  n.altre =
    ws.length > 1
      ? []
      : [...new Set([ws[0].altra, ...(ws[0].letture || [])].filter(Boolean).map(soloCifre))].filter(x => x.length > 2 && x.length < 12).map(Number);
  n.piena = ws.every(w => (w.confidence ?? 0) > 90 && !w.altra);
  n.costi = new Map();
  return n;
}

/* quanto costa credere che nella cella ci sia scritto v (senza segno): 0 se è proprio quello, sennò le cifre che cambiano */
function costo(n, v) {
  if (n.v === v) return n.senza ? 0.5 : 0;
  if (n.senza && v > n.v && v < n.v * 100 && String(v).endsWith(n.corpo)) return 0.4;
  if (n.altre.includes(v)) return 0.35;
  if (n.costi.has(v)) return n.costi.get(v);
  const a = n.corpo,
    b = String(v).padStart(3, '0');
  let r = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++) q[j] = Math.min(r[j] + 1, q[j - 1] + 1, r[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    r = q;
  }
  const d = r[b.length],
    k = d > Math.max(1, Math.min(3, b.length * 0.5)) ? ILLEGGIBILE : Math.min(ILLEGGIBILE, 0.2 + d * (n.piena ? 1 : 0.8));
  n.costi.set(v, k);
  return k;
}
const segnoNo = (n, v) => (n.meno === v < 0 ? 0 : n.forse ? 0.1 : 0.5);
const costoSaldo = (n, v) => (n ? costo(n, Math.abs(v)) + segnoNo(n, v) : 0);
/* p.mov = le celle del movimento, con il segno della loro colonna (segno 0: è scritto nel numero). diff = quanto cambia il saldo */
function costoMov(p, diff) {
  if (p.buco) return MANCA;
  if (!p.mov.length) return diff ? MANCA : p.fermo ? 0 : 1;
  let best = null;
  for (const m of p.mov) {
    let k = diff ? costo(m.n, Math.abs(diff)) : ILLEGGIBILE;
    if (diff && m.segno) k += m.segno === Math.sign(diff) ? 0 : 2;
    else if (diff) k += segnoNo(m.n, diff);
    for (const x of p.mov) if (x !== m) k += x.n.pulito ? 1.6 : 0.8;
    if (!best || k < best.k) best = { k, m };
  }
  return best.k;
}
const valori = p => {
  if (p.buco) return [];
  if (!p.mov.length) return [[0, p.fermo ? 0 : 1]];
  return p.mov.flatMap(m => {
    const s = m.segno || (m.n.meno ? -1 : 1);
    return [m.n.v, ...m.n.altre].filter(v => v != null).flatMap((v, i) => (!m.segno && m.n.forse ? [1, -1] : [s]).map(g => [v * g, i * 0.35]));
  });
};
const saldi = n => (n ? [n.v, ...n.altre].filter(v => v != null).flatMap(v => [n.meno ? -v : v, n.meno ? v : -v]) : []);

/* dove non si legge né il saldo né il movimento la catena si interrompe: fino al saldo dopo, può essere successo di tutto */
function senzaBuchi(passi) {
  const out = [];
  let rotto = false;
  for (const p of passi) {
    const s = p.saldo && saldi(p.saldo).length;
    if (!s && (rotto || (p.mov.length && !valori(p).length))) rotto = true;
    else {
      out.push(rotto ? { ...p, buco: true } : p);
      rotto = false;
    }
  }
  return out;
}

/* passi = [{saldo: cella o null, mov, fermo}] nell'ordine del conto; inizio = il saldo di partenza, se si sa.
   Restituisce per ogni passo il saldo e il movimento della spiegazione meno costosa, e quanto costa in più la seconda */
function catena(passi, inizio = null) {
  if (passi.length < 2 - (inizio != null)) return null;
  const giro = (ordine, avanti) => {
    const out = [];
    let vivi = avanti && inizio != null ? new Map([[inizio, 0]]) : new Map();
    ordine.forEach((p, i) => {
      const nuovi = new Map(),
        metti = (v, k) => k < (nuovi.get(v) ?? 99) && nuovi.set(v, k),
        fonte = avanti ? p : ordine[i - 1];
      if (fonte)
        for (const [c, k] of vivi) for (const [m, x] of valori(fonte)) metti(avanti ? c + m : c - m, k + x + costoSaldo(p.saldo, avanti ? c + m : c - m));
      for (const v of saldi(p.saldo)) metti(v, costoSaldo(p.saldo, v) + 2);
      vivi = new Map([...nuovi].sort((a, b) => a[1] - b[1]).slice(0, LARGO));
      out.push([...vivi.keys()]);
    });
    return out;
  };
  const su = giro(passi, true),
    giu = giro([...passi].reverse(), false).reverse(),
    C = passi.map((p, i) => [...new Set([...su[i], ...giu[i]])]);
  if (C.some(c => !c.length)) return null;
  // il costo migliore per arrivare a ogni saldo (A) e per finire da lì (B)
  const nodo = passi.map((p, i) => C[i].map(v => costoSaldo(p.saldo, v))),
    lato = passi.map((p, i) => {
      const prima = i ? C[i - 1] : inizio != null ? [inizio] : null,
        visti = new Map();
      return prima?.map(a =>
        C[i].map(b => {
          if (!visti.has(b - a)) visti.set(b - a, costoMov(p, b - a));
          return visti.get(b - a);
        }),
      );
    });
  const A = [],
    B = [];
  passi.forEach((_, i) => {
    A[i] = C[i].map((_v, j) => nodo[i][j] + (lato[i] ? Math.min(...lato[i].map((l, h) => l[j] + (i ? A[i - 1][h] : 0))) : 0));
  });
  for (let i = passi.length - 1; i >= 0; i--)
    B[i] = C[i].map((_v, j) => (i === passi.length - 1 ? 0 : Math.min(...C[i + 1].map((_w, h) => lato[i + 1][j][h] + nodo[i + 1][h] + B[i + 1][h]))));
  // si torna indietro dal saldo finale migliore
  const scelti = [];
  for (let i = passi.length - 1, j = null; i >= 0; i--) {
    if (j == null) j = A[i].indexOf(Math.min(...A[i]));
    scelti[i] = j;
    if (i) {
      const l = lato[i].map((x, h) => x[j] + A[i - 1][h]);
      j = l.indexOf(Math.min(...l));
    }
  }
  const tot = A[A.length - 1][scelti[scelti.length - 1]];
  return {
    costo: tot,
    passi: passi.map((p, i) => {
      const v = C[i][scelti[i]],
        a = i ? C[i - 1][scelti[i - 1]] : inizio,
        diff = a == null ? null : v - a;
      let altroMov = 99;
      lato[i]?.forEach((l, h) =>
        l.forEach((k, j) => {
          if (C[i][j] - (i ? C[i - 1][h] : inizio) !== diff) altroMov = Math.min(altroMov, (i ? A[i - 1][h] : 0) + k + nodo[i][j] + B[i][j]);
        }),
      );
      return {
        p,
        prima: a,
        dopo: v,
        diff,
        costoSaldo: nodo[i][scelti[i]],
        costoMov: lato[i] ? lato[i][i ? scelti[i - 1] : 0][scelti[i]] : 0,
        certoSaldo: Math.min(...C[i].map((_w, j) => (j === scelti[i] ? 99 : A[i][j] + B[i][j]))) - tot,
        certoMov: altroMov - tot,
      };
    }),
  };
}

/* le colonne di importi: numeri ben scritti con lo stesso bordo destro */
function colonneImporti(righe, alta) {
  const col = [];
  for (const r of righe)
    for (const w of r.ws) {
      if (!PULITO.test(w.text.trim())) continue;
      const c = col.find(k => Math.abs(k.x1 - w.bbox.x1) < alta * 0.9);
      if (c) {
        c.x1 += (w.bbox.x1 - c.x1) / ++c.n;
        c.x0 = Math.min(c.x0, w.bbox.x0);
      } else col.push({ x0: w.bbox.x0, x1: w.bbox.x1, n: 1 });
    }
  const buone = col.filter(c => c.n > 1).sort((a, b) => a.x1 - b.x1);
  buone.forEach((c, i) => {
    c.da = Math.max(c.x0 - alta * 1.6, i ? buone[i - 1].x1 + alta * 0.5 : 0);
    c.a = c.x1 + alta * 0.8;
  });
  return buone;
}

const SALDO = /\bsaldo\b|\briporto\b/i;
const USCITE = /\b(dare|uscite|addebiti)\b/i;
const ENTRATE = /\b(avere|entrate|accrediti|estratto conto|movimenti)\b/i;
const INIZIO = /\bsaldo\s+(iniziale|precedente|contabile|al\s+\d)|\briporto\b/i;
const TOTALI = /\btotal[ei]\b/i;
const FINALE = /\bsaldo\b.*\b(final|chiusura|credito|debito|attuale|disponibile)|\bsaldo\s+al\b/i;

/* quante volte il saldo torna con i movimenti in mezzo, per una scelta di colonne */
function tornano(celle, u, e, s, verso) {
  let n = 0,
    prima = null,
    somma = 0,
    buono = true;
  const giro = verso > 0 ? celle : [...celle].reverse();
  for (const { c, totale } of giro) {
    if (totale) continue;
    const S = c[s],
      mov = u === e ? [[c[u], 0]] : [[c[u], -1], [c[e], 1]], // prettier-ignore
      suo = mov.filter(x => x[0]);
    // dal più vecchio il movimento viene prima del suo saldo; dal più recente dopo quello della riga
    const aggiungi = () => {
      for (const [k, segno] of suo) {
        if (k.v == null) buono = false;
        else somma += k.v * (segno || (k.meno ? -1 : 1));
      }
    };
    aggiungi();
    if (S) {
      const v = S.v == null ? null : S.meno ? -S.v : S.v;
      if (v && prima && buono && somma && v === prima + somma) n++; // con uno zero torna sempre
      prima = v;
      somma = 0;
      buono = true;
    }
  }
  return n;
}

/* righe e alta = quelle di griglia(); con conferma(n), segna(n, proposta, conto) e dubbia(n) si aggiornano i dubbi della pagina */
export function controllaSaldi(righe, alta, { conferma, segna, dubbia }) {
  const col = colonneImporti(righe, alta);
  if (!col.length || col.length > 9) return;
  const celle = righe.map(r => ({ r, c: col.map(k => cella(r, k)), totale: TOTALI.test(r.testo) })).filter(x => x.c.some(Boolean));
  // sopra e sotto la tabella ci sono codici e numeri di telefono
  const decimali = x => x.c.some(n => n && (n.pulito || /\d[.,]\d{2}$/.test(n.testo)));
  celle.splice(celle.findLastIndex(decimali) + 1);
  celle.splice(0, Math.max(0, celle.findIndex(decimali)));
  if (celle.length < 4) return;
  // «526,14-»: certe banche scrivono il segno in fondo, e così va proposto
  col.forEach((_, k) => {
    const suoi = celle.flatMap(x => x.c[k] || []);
    if (suoi.filter(n => /\d-$/.test(n.testo)).length > suoi.length * 0.2) suoi.forEach(n => (n.coda = true));
  });
  // «Dare, Avere», «Saldo iniziale»: con le parole basta un conto che torna
  const testi = righe.map(r => r.testo).join('\n'),
    parole = SALDO.test(testi) && (USCITE.test(testi) || ENTRATE.test(testi) || INIZIO.test(testi));
  let best = null;
  for (let s = 0; s < col.length; s++)
    for (let u = 0; u < col.length; u++)
      for (let e = 0; e < col.length; e++)
        if (u !== s && e !== s)
          for (const verso of [1, -1]) {
            const n = tornano(celle, u, e, s, verso);
            if (n > (best?.n || (parole ? 0 : 1))) best = { n, s, u, e, verso };
          }
  const S = { conferma, segna, dubbia };
  // letto troppo male perché un conto torni intero: si provano le colonne nell'ordine solito, se in tutto cambia poco
  if (!best && parole) {
    const n = col.length;
    for (const [u, e, s] of n > 2
      ? [
          [n - 3, n - 2, n - 1],
          [n - 2, n - 3, n - 1],
        ]
      : n > 1
        ? [[0, 0, 1]]
        : []) {
      // prettier-ignore
      const passi = passiDi(celle, { u, e, s }).passi,
        K = catena(senzaBuchi(passi)),
        k = K ? K.costo / passi.length : 9;
      if (k < (best?.k ?? 0.9)) best = { u, e, s, verso: 1, k };
    }
  }
  if (best) return conSaldo(celle, best, S);
  senzaSaldo(celle, col, S, parole);
}

const mostra = (a, diff, b, segno = '=') => `${euro(a)} ${diff < 0 ? '−' : '+'} ${euro(Math.abs(diff))} ${segno} ${euro(b)}`;
const scritto = (n, v, segno = false) => {
  const meno = segno && v < 0;
  return (meno && !n.coda ? '-' : segno && n.testo.startsWith('+') ? '+' : '') + euro(Math.abs(v)) + (meno && n.coda ? '-' : '');
};

/* un passo della catena risolta: si conferma ciò che torna, si segnala ciò che non torna */
function giudica(x, { conferma, segna, dubbia }, conto) {
  const { p, prima, dopo, diff } = x,
    giusto = conto || (diff == null ? null : diff ? mostra(prima, diff, dopo) : `il saldo resta ${euro(dopo)}`),
    esatto = !x.costoSaldo && !x.costoMov;
  const uno = (n, v, k, certo, firmato) => {
    if (!k && n.pulito) return esatto ? conferma(n) : certo < 0.3 && k + x.costoSaldo + x.costoMov > 0 && !dubbia(n) && segna(n, null, null);
    segna(n, certo >= 0.5 ? scritto(n, v, firmato) : null, certo >= 0.5 ? giusto : null);
  };
  if (p.buco) return p.saldo && uno(p.saldo, dopo, x.costoSaldo, x.certoSaldo, true);
  if (p.saldo) uno(p.saldo, dopo, x.costoSaldo, x.certoSaldo, true);
  if (!diff) return p.mov.forEach(m => m.n.pulito || segna(m.n, null, null));
  const quale = [...p.mov].sort((a, b) => costo(a.n, Math.abs(diff)) - costo(b.n, Math.abs(diff)) || Math.sign(diff) * (b.segno - a.segno))[0];
  for (const m of p.mov)
    if (m === quale) uno(m.n, m.segno ? Math.abs(diff) : diff, x.costoMov, x.certoMov, !m.segno);
    else if (!m.n.pulito) segna(m.n, null, null);
}

/* in una colonna di importi, ciò che non ha la forma di un importo è letto male di sicuro */
function sporche(celle, col, { segna, dubbia }, provate = true) {
  for (const { c } of celle)
    for (const k of new Set(col)) {
      const n = c[k];
      // senza conti che tornano ci si fida meno della colonna: sotto può esserci del testo («i punti 21 e 40»)
      if (!n || n.pulito || (!provate && !/\d[.,]|[.,]\d/.test(n.testo))) continue;
      // un dubbio che c'è già resta com'è, con la sua proposta; ma di un numero in più pezzi può mancare la testa («605, 35»)
      const coperto = provate ? n.ws.length === 1 && dubbia(n) : n.ws.every(w => !/\d/.test(w.text) || dubbia({ ws: [w] }));
      if (!coperto) segna(n, null, null);
    }
}

function passiDi(celle, { s, u, e }) {
  const mov = c => (u === e ? [{ n: c[u], segno: 0 }] : [{ n: c[u], segno: -1 }, { n: c[e], segno: 1 }]).filter(m => m.n), // prettier-ignore
    inizio = celle.findIndex(x => x.c[s] && x.c[s].v != null),
    // la riga dei totali: lo dice la parola, o tutte e due le colonne piene
    dopoTotale = celle.findIndex((x, i) => i > inizio + 2 && (x.totale || (u !== e && x.c[u]?.v > 99 && x.c[e]?.v > 99))),
    corpo = celle.slice(inizio, dopoTotale < 0 ? undefined : dopoTotale);
  // dopo i totali vale solo il saldo finale
  const coda = dopoTotale < 0 ? null : celle.slice(dopoTotale).find(x => !x.totale && x.c[s] && FINALE.test(x.r.testo));
  const passi = [...corpo, ...(coda ? [coda] : [])]
    .map(x => ({ saldo: x.c[s], mov: x === coda || (SALDO.test(x.r.testo) && x.c[s]) ? [] : mov(x.c), fermo: SALDO.test(x.r.testo) }))
    .filter(p => p.saldo || p.mov.length);
  return { passi, tot: celle[dopoTotale] };
}

function conSaldo(celle, { s, u, e, verso }, S) {
  let { passi, tot } = passiDi(celle, { s, u, e });
  if (verso < 0) passi = passi.reverse();
  sporche(celle, [s, u, e], S);
  const K = catena(senzaBuchi(passi));
  if (!K) return;
  K.passi.forEach(x => giudica(x, S));
  // i totali delle uscite e delle entrate, se la catena è tutta chiara
  if (!tot || u === e || K.passi.some(x => x.certoMov < 0.5 || (x.costoMov >= MANCA && !x.p.mov.length))) return;
  for (const [k, segno] of [
    [u, -1],
    [e, 1],
  ]) {
    // prettier-ignore
    const n = tot.c[k],
      v = K.passi.reduce((t, x) => t + (Math.sign(x.diff || 0) === segno ? Math.abs(x.diff) : 0), 0);
    if (!n) continue;
    if (n.v === v && n.pulito) S.conferma(n);
    else if (costo(n, v) < ILLEGGIBILE) S.segna(n, euro(v), `la somma dei movimenti è ${euro(v)}`);
    else if (!n.pulito) S.segna(n, null, null);
  }
}

/* senza il saldo riga per riga: la somma di ogni colonna con il suo totale, poi saldo iniziale, totali e saldo finale */
function senzaSaldo(celle, col, S, parole) {
  const T = celle.findIndex((x, i) => i > 2 && x.totale);
  if (T < 0) return parole && sporche(celle, [...col.keys()], S, false);
  const tot = celle[T],
    primo = celle.slice(0, T).find(x => SALDO.test(x.r.testo)),
    righe = celle.slice(0, T).filter(x => x !== primo);
  const usate = col.map((_, k) => k).filter(k => tot.c[k] && righe.filter(x => x.c[k]).length > 1);
  let provate = 0;
  const totali = usate.map(k => {
    const passi = righe.filter(x => x.c[k]).map(x => ({ saldo: null, mov: [{ n: x.c[k], segno: 1 }], fermo: false })),
      K = catena(senzaBuchi([...passi, { saldo: tot.c[k], mov: [], fermo: true }]), 0);
    if (!K) return null;
    if (!K.costo) provate++;
    return { k, K, n: tot.c[k] };
  });
  // una somma al centesimo di tre o più numeri non capita per caso; sennò serve che almeno una colonna torni, o le parole
  if (!provate && !parole) return;
  sporche(celle, usate, S);
  const chiari = new Map();
  for (const t of totali) {
    if (!t) continue;
    const { K, n } = t,
      cambi = K.passi.filter(x => x.costoMov || x.costoSaldo),
      fine = K.passi[K.passi.length - 1].dopo;
    if (!K.costo) {
      K.passi.forEach(x => giudica(x, S, `la somma dei movimenti è ${euro(fine)}`));
      chiari.set(t.k, fine);
    } else if (
      cambi.length <= 2 &&
      cambi.every(x => (x.costoMov ? x.certoMov : x.certoSaldo) >= 0.5 && x.costoMov < ILLEGGIBILE && x.costoSaldo < ILLEGGIBILE)
    ) {
      K.passi.forEach(x => giudica(x, S, `la somma dei movimenti è ${euro(fine)}`));
      chiari.set(t.k, fine);
    } else {
      // un numero solo è sbagliato, ma più d'uno può esserlo: se sono pochi si segnalano tutti, sennò il totale
      const letti = righe.reduce((t0, x) => t0 + (x.c[t.k]?.v || 0), 0),
        perche = `la somma degli importi letti è ${euro(letti)}, il totale scritto è ${n.pulito ? euro(n.v) : n.testo}`,
        forse = K.passi.filter(x => x.p.mov.length && x.certoMov < 0.3).map(x => x.p.mov[0].n);
      if (K.costo > 3 || [...righe, tot].some(x => x.c[t.k] && !x.c[t.k].pulito)) continue;
      (forse.length < 3 ? [...forse, n] : [n]).forEach(c => S.dubbia(c) || S.segna(c, null, perche));
    }
  }
  const ultimo = celle.slice(T + 1).find(x => FINALE.test(x.r.testo) || SALDO.test(x.r.testo)),
    cel = x => x?.c.filter(Boolean).pop();
  if (!cel(primo) || !cel(ultimo) || usate.length !== 2) return;
  // quale colonna è l'uscita lo dice il conto che torna meglio
  const prova = [[-1, 1], [1, -1]] // prettier-ignore
    .map(g => {
      const mov = usate.map((k, i) => {
        const v = chiari.get(k);
        return {
          saldo: null,
          mov: [{ n: v == null ? tot.c[k] : { ...tot.c[k], v, altre: [], corpo: String(v), costi: new Map(), noto: true }, segno: g[i] }],
        };
      });
      return catena([{ saldo: cel(primo), mov: [], fermo: true }, ...mov, { saldo: cel(ultimo), mov: [], fermo: true }]);
    })
    .filter(Boolean)
    .sort((a, b) => a.costo - b.costo)[0];
  if (!prova || prova.costo > 2.5) return;
  const [a, x, y, b] = prova.passi,
    conto = `${mostra(a.dopo, x.diff, y.dopo, y.diff < 0 ? '−' : '+').replace(/ [−+] [^ ]+$/, '')} ${y.diff < 0 ? '−' : '+'} ${euro(Math.abs(y.diff))} = ${euro(b.dopo)}`;
  giudica(a, S, conto);
  giudica(b, S, conto);
  for (const t of [x, y]) if (!t.p.mov[0].n.noto) giudica(t, S, conto);
}
