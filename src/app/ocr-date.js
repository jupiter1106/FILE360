/* file360 · Le date di un estratto conto scansionato, rimesse a posto con le righe vicine (solo testo). In un fax una data su tre si
   legge male, ma in quelle colonne le date vanno in ordine e la valuta sta a pochi giorni dal movimento: fra tutte le date possibili si
   cerca la fila che somiglia di più a ciò che si è letto. Ogni casella è una colonna di date riletta in più modi (ocr-importi.js):
   - se una sola data va bene, e di parecchio, è quella;
   - se va meglio delle altre ma non basta, si propone a chi rivede;
   - sennò resta segnalata senza proposta. Una data letta bene due volte non si cambia mai: al massimo si segnala. */
const DATA = /^(\d{2})([/.-])(\d{2})\2(\d{4}|\d{2})$/;
const SIMILI = { A: 4, O: 0, o: 0, D: 0, Q: 0, U: 0, I: 1, l: 1, i: 1, '|': 1, '!': 1, L: 1, Z: 2, z: 2, S: 5, s: 5, G: 6, b: 6, T: 7, B: 8, H: 8, g: 9, q: 9 };
// cifre che un fax scambia facilmente
const PARENTI = ['68', '80', '60', '38', '17', '56', '35', '89', '14', '90', '27'];
const scambio = (a, b) => (a === b ? 0 : a in SIMILI ? (SIMILI[a] === +b ? 0.15 : 0.6) : PARENTI.some(p => p.includes(a) && p.includes(b)) ? 0.7 : 1);
const GIORNO = 864e5;

export function giornoDi(t) {
  const m = t.match(DATA);
  if (!m) return null;
  const a = +m[4] < 100 ? 2000 + +m[4] : +m[4],
    g = Date.UTC(a, m[3] - 1, m[1]) / GIORNO;
  return new Date(g * GIORNO).getUTCDate() === +m[1] && +m[3] < 13 && +m[3] ? g : null;
}
const due = n => String(n).padStart(2, '0');
function scritta(g, { fra, anno }) {
  const d = new Date(g * GIORNO),
    a = String(d.getUTCFullYear());
  return due(d.getUTCDate()) + fra + due(d.getUTCMonth() + 1) + fra + (anno.length === 2 ? a.slice(2) : a);
}

/* quanto costa credere che «letto» sia quella data: cifre diverse, mancanti o in più. L'anno si sa già, pesa meno; le barre possono
   essersi lette come un 1 */
function costo(letto, vera, quanteAnno) {
  const A = [...letto],
    n = vera.length,
    peso = j => (j < n - quanteAnno ? 1 : 0.35);
  let r = [0];
  for (let j = 1; j <= n; j++) r[j] = r[j - 1] + peso(j - 1) * 0.9;
  for (const c of A) {
    const q = [r[0] + (c === '1' || c === '7' ? 0.35 : 0.6)];
    for (let j = 1; j <= n; j++)
      q[j] = Math.min(r[j - 1] + scambio(c, vera[j - 1]) * peso(j - 1), r[j] + (c === '1' || c === '7' ? 0.35 : 0.6), q[j - 1] + peso(j - 1) * 0.9);
    r = q;
  }
  return r[n];
}
// le cifre, e le lettere che possono esserlo
export const cifreLette = t => [...t].filter(c => /\d/.test(c) || c in SIMILI).join('');

const stessaData = (a, b) => a.replace(/\D/g, '') === b.replace(/\D/g, '');
const mediana = v => [...v].sort((a, b) => a - b)[v.length >> 1];
// la fila più lunga già in ordine, in un verso o nell'altro
function inFila(v, verso) {
  const L = v.map(() => 1);
  for (let i = 1; i < v.length; i++) for (let j = 0; j < i; j++) if ((v[i] - v[j]) * verso >= 0) L[i] = Math.max(L[i], L[j] + 1);
  return Math.max(0, ...L);
}
// l'ordine di una colonna: {verso: 1 o -1, severo: nessuna data può tornare indietro, forza: quanto costa farlo}
function ordine(giorni) {
  const su = inFila(giorni, 1),
    giu = inFila(giorni, -1),
    n = giorni.length,
    q = Math.max(su, giu) / (n || 1),
    verso = giu > su ? -1 : 1,
    // la valuta torna spesso indietro di qualche giorno: non è un errore
    passi = giorni.slice(1).map((g, i) => (g - giorni[i]) * verso),
    ballo = passi.filter(d => d < 0 && d > -7).length;
  return { verso, severo: n > 3 && q > 0.78 && ballo < Math.max(2, n * 0.08), forza: n < 4 || q < 0.55 ? 0 : q > 0.78 ? 2.5 : 1 };
}

/* la fila migliore: u[i] = Map(giorno → costo). Restituisce per ogni riga i costi totali della fila intera che passa da quel giorno */
function file(u, { verso, severo, forza }) {
  const passo = (a, b) => {
      const d = (b - a) * verso;
      return d < 0 ? forza * (severo ? Math.min(1, 0.6 - d * 0.1) : Math.min(2.5, Math.max(0.05, (-d - 4) * 0.1))) : Math.min(0.5, d * 0.03);
    },
    avanti = (L, p) => {
      const out = [new Map([...L[0].keys()].map(k => [k, 0]))];
      for (let i = 1; i < L.length; i++) {
        const m = new Map();
        for (const k of L[i].keys()) {
          let t = Infinity;
          for (const [h, c] of L[i - 1]) t = Math.min(t, c + out[i - 1].get(h) + p(h, k));
          m.set(k, t);
        }
        out.push(m);
      }
      return out;
    },
    da = avanti(u, passo),
    a = avanti([...u].reverse(), (x, y) => passo(y, x)).reverse();
  return u.map((m, i) => new Map([...m].map(([k, c]) => [k, c + da[i].get(k) + a[i].get(k)])));
}

// la casella ha l'aspetto di una data? Quasi tutte cifre, e lunga abbastanza
function sembra({ k, lette, scelta }) {
  if (scelta) return true;
  const t = lette.map(l => l.t.replace(/[^\p{L}\d]/gu, '')),
    cifre = t.map(s => s.replace(/\D/g, '').length);
  // sopra e sotto la colonna ci vuole proprio una data, anche con una cifra impossibile («28.01.2926»)
  if (k.fuori && !lette.every(l => /^\d\d\D?\d\d\D?(\d\d|\d{4})$/.test(l.t))) return false;
  return t.filter((s, i) => cifre[i] >= k.c.anno.length + 1 && cifre[i] >= s.length * 0.6 && s.length < k.c.anno.length + 7).length > t.length * 0.5;
}

/* caselle = [{k: casella ({b, c, ws}), lette: [{t, p}], scelta: ciò che si leggeva da sola (ocr-importi.js) o null, certa}] di tutte le
   colonne di date. Restituisce [{k, scelta: {testo, altre, conf, dubbia}}] per quelle da scrivere */
export function dateInOrdine(caselle) {
  const tutte = [...new Set(caselle.map(x => x.k.c))].map(c => caselle.filter(x => x.k.c === c)),
    daSole = L => L.filter(x => x.scelta && !x.certa && !(x.k.fuori && x.scelta.dubbia)),
    // «Rif. 442 del 12/03/2026»: date in mezzo alle descrizioni, non una colonna
    colonne = tutte.map(col => col.filter(sembra)).filter((col, i) => col.length > 4 && col.length > tutte[i].length * 0.5),
    altre = daSole(caselle.filter(x => !colonne.some(col => col.includes(x))));
  caselle = colonne.flat();
  for (const col of colonne) col.sort((a, b) => a.k.b.y0 - b.k.b.y0);
  const sicure = caselle.filter(x => x.scelta && !x.scelta.dubbia),
    basi = (sicure.length > 3 ? sicure : caselle.filter(x => x.scelta)).map(x => giornoDi(x.scelta.testo)).filter(Boolean);
  if (basi.length < 3) return [...daSole(caselle), ...altre];
  // i giorni possibili: i mesi interi delle date lette, senza quelle lontane da tutte
  const M = mediana(basi),
    vicine = basi.filter(g => Math.abs(g - M) < 70),
    buone = vicine.length > basi.length * 0.7 ? vicine : basi,
    primo = new Date(Math.min(...buone) * GIORNO),
    ultimo = new Date(Math.max(...buone) * GIORNO),
    da = Date.UTC(primo.getUTCFullYear(), primo.getUTCMonth(), 1) / GIORNO,
    a = Date.UTC(ultimo.getUTCFullYear(), ultimo.getUTCMonth() + 1, 0) / GIORNO;
  if (a - da > 800) return [...daSole(caselle), ...altre];
  const giorni = Array.from({ length: a - da + 1 }, (_, i) => da + i);
  for (const col of colonne) {
    const { c } = col[0].k;
    for (const x of col) {
      const lette = [...x.lette.map(l => l.t), ...(x.k.ws.length ? [x.k.ws.map(w => w.text).join('')] : [])].map(cifreLette).filter(t => t.length > 2);
      x.u = new Map(
        giorni.map(g => {
          if (!lette.length) return [g, 2];
          const v = scritta(g, c).replace(/\D/g, ''),
            q = lette.map(t => Math.min(3, costo(t, v, c.anno.length)));
          return [g, 0.5 * Math.min(...q) + (0.5 * q.reduce((s, y) => s + y, 0)) / q.length];
        }),
      );
      x.solo = x.u;
    }
    col.ordine = ordine(col.filter(x => x.scelta && !x.scelta.dubbia).map(x => giornoDi(x.scelta.testo)));
  }
  // movimento e valuta sulla stessa riga: pochi giorni di distanza
  const accanto = x => caselle.filter(y => y !== x && y.k.c !== x.k.c && y.k.b.y0 < x.k.b.y1 && y.k.b.y1 > x.k.b.y0);
  // quasi sempre una delle due viene dopo l'altra (o lo stesso giorno)
  const coppie = caselle.flatMap(x =>
      (x.certa || (x.scelta && !x.scelta.dubbia) ? accanto(x).filter(y => y.k.b.x0 > x.k.b.x0 && y.scelta && !y.scelta.dubbia) : []).map(
        y => giornoDi(y.scelta.testo) - giornoDi(x.scelta.testo),
      ),
    ),
    dopo = [1, -1].find(v => coppie.length > 4 && coppie.filter(d => d * v >= 0).length > coppie.length * 0.9) || 0;
  for (const x of caselle)
    for (const y of accanto(x)) {
      const verso = x.k.b.x0 < y.k.b.x0 ? dopo : -dopo,
        m = new Map();
      for (const [g, c] of x.u) {
        let t = Infinity;
        for (const [h, d] of y.solo) t = Math.min(t, d + Math.min(1.2, Math.abs(g - h) * 0.12) + ((h - g) * verso < 0 ? 0.5 : 0));
        m.set(g, c + 0.8 * t);
      }
      x.u = m;
    }
  const out = altre;
  for (const col of colonne) {
    const { c } = col[0].k,
      tot = file(
        col.map(x => x.u),
        col.ordine,
      );
    col.forEach((x, i) => {
      const fila = [...tot[i]].sort((p, q) => p[1] - q[1]),
        [g, k0] = fila[0],
        meglio = scritta(g, c),
        margine = (fila[1]?.[1] ?? 9) - k0,
        somiglia = x.solo.get(g),
        prima = x.scelta?.testo;
      // quanto costerebbe alla fila la data che si è letta; infinito se è di un mese che non c'entra
      const lontana = (tot[i].get(giornoDi(prima || '')) ?? Infinity) - k0;
      if (x.certa) {
        // letta bene, ma fuori posto di molto: si segnala soltanto
        if (meglio !== prima && lontana > 1) out.push({ k: x.k, scelta: { testo: prima, altre: margine > 0.25 ? [meglio] : [], conf: 80, dubbia: true } });
        return;
      }
      const ferma = x.scelta && !x.scelta.dubbia,
        prima0 = x.k.ws.map(w => w.text.trim()).join(''),
        // la stessa data scritta con un altro segno («01/01/2026» sopra una colonna di «04.01.2026») resta com'è
        scrivi = s =>
          void out.push({
            k: x.k,
            scelta: x.k.ws.length === 1 && x.k.ws[0].confidence > 90 && giornoDi(prima0) === giornoDi(s.testo) ? { ...s, testo: prima0 } : s,
          });
      if (meglio === prima) return scrivi({ ...x.scelta, dubbia: !ferma && margine < 0.1 });
      if (ferma) {
        // p = quanto ne era sicura la seconda lettura uguale. Due letture uguali, ma in un punto della fila dove quella data non può stare
        const p = x.lette.map(l => (stessaData(l.t, prima) ? l.p : 0)).sort((a, b) => b - a)[1] ?? 0;
        return scrivi(lontana > 0.1 + Math.max(0, p - 0.7) * 2.7 ? { ...x.scelta, altre: margine > 0.25 ? [meglio] : [], dubbia: true } : x.scelta);
      }
      if (margine > 0.45 && somiglia < 2.2) return scrivi({ testo: meglio, altre: [], conf: 89, dubbia: false, daVicine: true });
      const testo = prima || x.lette[0].t;
      if (testo) scrivi({ testo, altre: margine > 0.2 ? [meglio] : [], conf: 60, dubbia: true });
    });
  }
  return out;
}
