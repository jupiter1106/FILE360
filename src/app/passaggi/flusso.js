import { parole } from '../pdf-parole.js';
/* Passaggi › unire due serie di cambiamenti allo stesso disegno di pagina.
   Il disegno di una pagina PDF è una lista di istruzioni: confrontando «prima», «nostro» e «loro» istruzione per istruzione
   si tengono i cambiamenti di tutti e due, come si fa col codice. Se toccano la stessa istruzione è un conflitto (null). */

// le istruzioni, senza gli spazi intorno: ogni gruppo di operandi con il suo operatore
export function istruzioni(s) {
  const out = [];
  let da = -1,
    liv = 0;
  for (const p of parole(s)) {
    if (da < 0) da = p.da;
    if (p.t === '<<' || p.t === '[') liv++;
    else if (p.t === '>>' || p.t === ']') liv--;
    else if (liv <= 0 && /^[A-Za-z'"]/.test(p.t) && !/^(true|false|null)$/.test(p.t)) {
      out.push(s.slice(da, p.a));
      da = -1;
      liv = 0;
    }
  }
  if (da >= 0) out.push(s.slice(da).trimEnd());
  return out;
}

const TROPPI = 2500;
/* da a verso b (liste di valori confrontabili): [{ da, a, metti }] = al posto di a[da..a) va «metti» (Myers) */
export function differenze(a, b) {
  let i0 = 0,
    na = a.length,
    nb = b.length;
  while (i0 < na && i0 < nb && a[i0] === b[i0]) i0++;
  while (na > i0 && nb > i0 && a[na - 1] === b[nb - 1]) (na--, nb--);
  const N = na - i0,
    M = nb - i0;
  if (!N && !M) return [];
  if (!N || !M) return [{ da: i0, a: na, metti: b.slice(i0, nb) }];
  const max = Math.min(N + M, TROPPI),
    traccia = [];
  let V = new Int32Array(2 * max + 3),
    fine = -1;
  const O = max + 1;
  giri: for (let D = 0; D <= max; D++) {
    traccia.push(V.slice(O - D - 1, O + D + 2));
    for (let k = -D; k <= D; k += 2) {
      let x = k === -D || (k !== D && V[O + k - 1] < V[O + k + 1]) ? V[O + k + 1] : V[O + k - 1] + 1,
        y = x - k;
      while (x < N && y < M && a[i0 + x] === b[i0 + y]) (x++, y++);
      V[O + k] = x;
      if (x >= N && y >= M) {
        fine = D;
        break giri;
      }
    }
  }
  // troppo diversi: tutto il pezzo è un cambiamento solo
  if (fine < 0) return [{ da: i0, a: na, metti: b.slice(i0, nb) }];
  const passi = [];
  let x = N,
    y = M;
  for (let D = fine; D > 0; D--) {
    const v = traccia[D],
      at = k => v[k + D + 1],
      k = x - y,
      giu = k === -D || (k !== D && at(k - 1) < at(k + 1)),
      k1 = giu ? k + 1 : k - 1,
      x1 = at(k1),
      y1 = x1 - k1;
    passi.push(giu ? { x: x1, y: y1, metti: true } : { x: x1, y: y1 });
    x = x1;
    y = y1;
  }
  const out = [];
  for (const p of passi.reverse()) {
    let u = out.at(-1);
    if (!u || u.a !== i0 + p.x) out.push((u = { da: i0 + p.x, a: i0 + p.x, metti: [] }));
    if (p.metti) u.metti.push(b[i0 + p.y]);
    else u.a++;
  }
  return out;
}

/* prima, nostro, loro: liste di valori; torna la lista con i cambiamenti di tutti e due, o null se si toccano */
export function fondi(prima, nostro, loro) {
  const A = differenze(prima, nostro),
    B = differenze(prima, loro),
    out = [];
  let i = 0,
    a = 0,
    b = 0;
  while (a < A.length || b < B.length) {
    const p = A[a],
      q = B[b];
    if (p && q && p.da < q.a && q.da < p.a) {
      // lo stesso cambiamento da tutte e due le parti non è un conflitto
      if (p.da !== q.da || p.a !== q.a || p.metti.length !== q.metti.length || p.metti.some((x, k) => x !== q.metti[k])) return null;
      b++;
      continue;
    }
    // un'aggiunta in mezzo a un pezzo che l'altro ha tolto o riscritto: non si sa dove andrebbe
    if (p && q && ((p.da === p.a && q.da < p.da && p.da < q.a) || (q.da === q.a && p.da < q.da && q.da < p.a))) return null;
    const nostra = !q || (p && (p.da < q.da || (p.da === q.da && p.a <= q.a))),
      u = nostra ? p : q;
    nostra ? a++ : b++;
    out.push(...prima.slice(i, u.da), ...u.metti);
    i = u.a;
  }
  return out.concat(prima.slice(i));
}

// un disegno valido: gli stati salvati si riprendono, i testi e i pezzi segnati si chiudono
function sano(l) {
  let q = 0,
    t = 0,
    m = 0;
  for (const x of l) {
    if (x === 'q') q++;
    else if (x === 'Q') q--;
    else if (x === 'BT') t++;
    else if (x === 'ET') t--;
    else if (/B(D|M)C$/.test(x)) m++;
    else if (x === 'EMC') m--;
    if (q < 0 || t < 0 || t > 1 || m < 0) return false;
  }
  return !q && !t && !m;
}
/* i pezzi del disegno: ciò che sta fra q e Q è un pezzo solo. Un q…Q che contiene solo altri q…Q non cambia niente (se ne
   aggiunge uno ogni volta che si scrive sulla pagina) e si toglie, sennò sembrerebbe cambiato tutto */
function pezzi(l) {
  const cima = [],
    aperti = [cima];
  for (const x of l) {
    if (x === 'q') aperti.push([]);
    else if (x === 'Q' && aperti.length > 1) {
      const g = aperti.pop();
      if (g.length && g.every(y => y.startsWith('q\n'))) aperti.at(-1).push(...g);
      else aperti.at(-1).push(['q', ...g, 'Q'].join('\n'));
    } else aperti.at(-1).push(x);
  }
  return cima;
}
/* il testo invisibile (quello che si cerca e si copia, sotto una pagina diventata immagine) non è lo stesso testo di prima: se
   sembrasse uguale, un cambiamento entrerebbe lì sotto e sulla pagina si leggerebbe ancora quello vecchio. Si segna con un
   carattere che in un disegno (byte) non c'è mai */
const INVISIBILE = '\u2400',
  pulito = x => x.replaceAll(INVISIBILE, '');
function segna(l) {
  const salvati = [];
  let modo = '0';
  return l.map(x => {
    if (x === 'q') salvati.push(modo);
    else if (x === 'Q') modo = salvati.pop() ?? '0';
    else if (/\sTr$/.test(x)) modo = x.split(/\s/)[0];
    else if (modo === '3' && /(Tj|TJ|'|")$/.test(x)) return x + INVISIBILE;
    return x;
  });
}
export function fondiFlussi(prima, nostro, loro) {
  let L = [prima, nostro, loro].map(x => segna(istruzioni(x)));
  const sani = L.every(sano),
    G = sani ? L.map(pezzi) : L;
  // prima a pezzi interi; se due cambiamenti cadono nello stesso pezzo, istruzione per istruzione
  let r = fondi(...G);
  if (!r && sani) {
    L = G.map(l => segna(l.flatMap(x => (x.startsWith('q\n') ? istruzioni(pulito(x)) : pulito(x)))));
    r = fondi(...L);
    if (r && !sano(r)) return null;
  }
  return r && pulito(r.join('\n')) + '\n';
}
