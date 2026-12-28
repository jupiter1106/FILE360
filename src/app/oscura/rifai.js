/* Oscura: rifare il passaggio su un documento che nel frattempo è cambiato (passaggi/rifatti.js), senza interfaccia. Le aree e le
   scelte sono le stesse. Nelle pagine cambiate il testo può essersi spostato: ciò che era coperto si cerca di nuovo e, se
   adesso sta altrove, l'area lo segue. Nel dubbio si copre di più, mai di meno; le pagine cambiate poi si fanno ricontrollare. */
const sopra = (q, r) => Math.max(0, Math.min(q.x + q.w, r.x + r.w) - Math.max(q.x, r.x)) * Math.max(0, Math.min(q.y + q.h, r.y + r.h) - Math.max(q.y, r.y));
const coperto = (q, aree) => aree.some(r => sopra(q, r) > q.w * q.h * 0.6);
const lettera = /[\p{L}\p{N}]/u;

export function oscuraRifai(os) {
  // dove compare una frase nella pagina: un elenco di riquadri per ogni volta (parole intere)
  function dove(idx, frase) {
    const re = os.RK.queryRegex(frase),
      out = [];
    let m;
    while ((m = re.exec(idx.norm))) {
      if (!m[0].length) re.lastIndex++;
      const fine = m.index + m[0].length;
      if ((lettera.test(m[0][0]) && lettera.test(idx.norm[m.index - 1] || '')) || (lettera.test(m[0].at(-1)) && lettera.test(idx.norm[fine] || ''))) continue;
      const l = os.RK.boxesOf(idx, m.index, fine);
      if (l.length) out.push(l);
    }
    return out;
  }
  // le parole che un'area copriva, riga per riga
  function frasiSotto(parole, area) {
    const righe = [];
    let prec = -2;
    parole.forEach((w, i) => {
      if (!w.boxes.every(q => coperto(q, [area]))) return;
      if (prec === i - 1 && parole[prec].line === w.line) righe.at(-1).push(w.t);
      else righe.push([w.t]);
      prec = i;
    });
    return righe.map(l => l.join(' '));
  }
  // la pagina i (da 0) è cambiata: allora: il testo di prima (null se non si sa)
  async function segui(i, allora) {
    const ora = await os.indexOf(i + 1),
      aree = os.boxes[i].slice(),
      parole = allora ? os.RK.wordsOf(allora) : [],
      frasi = new Map(); // frase → le aree che la coprivano
    for (const b of aree)
      for (const f of b.t ? [b.t] : frasiSotto(parole, b)) {
        const pulita = f.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
        if (os.keyOf(pulita).length >= 3) frasi.set(pulita, [...(frasi.get(pulita) || []), b]);
      }
    const mosse = new Map(aree.map(b => [b, 0])); // area → 1: ciò che copriva adesso è altrove, -1: è (anche) ancora lì
    for (const [f, di] of frasi) {
      const volte = dove(ora, f),
        scoperte = volte.filter(l => !l.every(q => coperto(q, os.boxes[i]))),
        prima = allora ? dove(allora, f).filter(l => l.every(q => coperto(q, aree))).length : di.length;
      if (scoperte.length && volte.length - scoperte.length < Math.max(1, prima))
        for (const l of scoperte)
          await os.addBoxes(
            i + 1,
            os.joinBoxes(l).map((q, j) => ({ ...q, color: di[0].color, cat: di[0].cat, t: j ? undefined : f })),
          );
      for (const b of di) {
        const qui = !volte.length || volte.some(l => l.some(q => sopra(q, b) > 0));
        mosse.set(b, qui ? -1 : mosse.get(b) || 1);
      }
    }
    // un'area disegnata a mano resta comunque: poteva coprire anche un'immagine
    os.boxes[i] = os.boxes[i].filter(b => b.manual || mosse.get(b) !== 1);
  }
  /* auto.rifai: { aree, fatto: il PDF che il passaggio aveva dato, tenute: pagina → la stessa in «fatto», allora(i): il testo
     di prima di quella pagina } → come redactAuto, più { com: aree e scelte, per la matita } */
  async function rifai() {
    const { aree, tenute, allora } = os.auto.rifai;
    os.metti(aree);
    os.tenute = tenute;
    for (let i = 0; i < os.N; i++) if (os.boxes[i].length && !tenute.has(i)) await segui(i, await allora(i));
    const com = os.com();
    os.st.report = false; // il rapporto c'era già, e qui non si vedrebbe
    return { ...(await os.run()), com };
  }
  os.rifai = rifai;
}
