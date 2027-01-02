/* Evidenzia e raccogli · le scritte dentro una figura
   In un disegno, in un grafico o in un riquadro il testo non scorre per righe: le parole vicine si riuniscono in blocchi (stessa riga
   senza grandi vuoti, righe una sotto l'altra), così due colonne affiancate o le etichette di un disegno non si mescolano. */
const CORTO = 11; // fino a queste parole un blocco è un'etichetta: più etichette stanno insieme, divise da un punto

// parole: [{ t, q, v }] già scelte → ['capoverso', 'etichetta · etichetta', …] nell'ordine in cui si leggono
export function scritteDi(parole) {
  const pezzi = [];
  const alta = q => q[3] - q[1];
  for (const w of [...parole].sort((a, b) => a.q[1] - b.q[1] || a.q[0] - b.q[0])) {
    const c = (w.q[1] + w.q[3]) / 2;
    const p = pezzi.find(
      p =>
        p.v === w.v &&
        (w.v
          ? Math.abs(p.q[0] - w.q[0]) < 2
          : Math.abs((p.q[1] + p.q[3]) / 2 - c) < alta(w.q) * 0.35 && Math.max(w.q[0] - p.q[2], p.q[0] - w.q[2]) < alta(w.q) * 0.85),
    );
    if (!p) pezzi.push({ q: [...w.q], v: w.v, w: [w] });
    else {
      p.w.push(w);
      p.q = [Math.min(p.q[0], w.q[0]), Math.min(p.q[1], w.q[1]), Math.max(p.q[2], w.q[2]), Math.max(p.q[3], w.q[3])];
    }
  }
  const blocchi = [];
  for (const p of pezzi.sort((a, b) => a.q[1] - b.q[1] || a.q[0] - b.q[0])) {
    // su una riga da sinistra a destra; una scritta verticale dal basso in alto (o al contrario)
    p.w.sort((a, b) => (p.v ? p.v * (a.q[1] - b.q[1]) : a.q[0] - b.q[0]));
    const t = p.w.map(w => w.t).join(' '),
      b =
        !p.v &&
        blocchi.find(b => {
          const u = b.ultima;
          return (
            !b.v &&
            p.q[1] - u[3] < alta(p.q) * 0.35 &&
            p.q[1] > u[1] &&
            Math.abs(alta(u) - alta(p.q)) < alta(p.q) * 0.2 &&
            Math.min(u[2], p.q[2]) - Math.max(u[0], p.q[0]) > Math.min(u[2] - u[0], p.q[2] - p.q[0]) * 0.5 &&
            /\p{L}{3}/u.test(t) &&
            /\p{L}{3}/u.test(b.t)
          );
        });
    if (!b) blocchi.push({ t, v: p.v, ultima: p.q });
    else {
      b.t = /\p{L}[-\u00AD]$/u.test(b.t) && /^\p{Ll}/u.test(t) ? b.t.slice(0, -1) + t : b.t + ' ' + t;
      b.ultima = p.q;
    }
  }
  const out = [];
  let corte = null;
  for (const { t } of blocchi) {
    if (t.split(' ').length > CORTO) {
      out.push(t);
      corte = null;
    } else if (corte != null) out[corte] += ' · ' + t;
    else corte = out.push(t) - 1;
  }
  return out;
}
