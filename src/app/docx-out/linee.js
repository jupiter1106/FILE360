/* DocxOut: le linee disegnate fuori dalle tabelle (sotto testate e titoli, sopra le note, fra le colonne, da compilare a penna).
   Accanto a un paragrafo largo uguale diventano il suo bordo e lo seguono; quelle di ogni pagina stanno nell'intestazione; le altre
   sono linee di Word al loro posto nella pagina. */

/* linee sottili (fino a 4 pt) della pagina, in punti: il tono cambia nettamente subito sopra e subito sotto ed è lo stesso per tutta la
   lunghezza, quindi una riga di testo non passa. { x0, x1, y0, y1, spessa, colore, ritta } */
export function trovaLinee(g, rgba, W, H, s) {
  const corto = Math.round(12 * s),
    minima = 24 * s,
    out = [];
  const cerca = (A, B, passoA, passoB, ritta, d, [fina, grossa]) => {
    // (A = direzione della linea, B = quella che la attraversa)
    let aperte = [];
    const chiuse = [];
    const su = d * passoB,
      stacca = (i, v) => Math.abs(v - g[i - su]) > 18 && Math.abs(v - g[i + su]) > 18;
    for (let b = d; b < B - d; b++) {
      const o = b * passoB;
      // un tratto lungo almeno `corto` passa di sicuro da uno di questi punti: da lì si va avanti e indietro
      for (let k = corto - 1, a = 0; k < A; k = Math.max(k + corto, Math.ceil((a + 1) / corto) * corto - 1)) {
        const i = o + k * passoA;
        if (!stacca(i, g[i])) continue;
        const segui = verso => {
          let x = k,
            j = i;
          for (let y = k + verso; y >= 0 && y < A; y += verso) {
            const n = j + verso * passoA;
            if (Math.abs(g[n] - g[j]) > 26 || !stacca(n, g[n])) break;
            j = n;
            x = y;
          }
          return x;
        };
        const da = segui(-1);
        a = segui(1) + 1;
        if (a - da < corto) continue;
        const q = aperte.find(q => q.b1 >= b - 1 && Math.min(q.a1, a) - Math.max(q.a0, da) > 0.6 * Math.min(q.a1 - q.a0, a - da));
        if (q) Object.assign(q, { a0: Math.min(q.a0, da), a1: Math.max(q.a1, a), b1: b });
        else aperte.push({ a0: da, a1: a, b0: b, b1: b });
      }
      if (aperte.some(q => q.b1 < b - 1)) {
        chiuse.push(...aperte.filter(q => q.b1 < b - 1));
        aperte = aperte.filter(q => q.b1 >= b - 1);
      }
    }
    // tratti della stessa linea: celle vicine, tratteggi larghi
    const unite = [];
    for (const q of [...chiuse, ...aperte].sort((p, q) => Math.round((p.b0 - q.b0) / 3) || p.a0 - q.a0)) {
      const u = unite.find(u => Math.abs(u.b0 - q.b0) <= 3 && q.a0 - u.a1 < 4 * s && q.a0 - u.a1 > -3);
      if (u) u.a1 = Math.max(u.a1, q.a1);
      else unite.push({ ...q });
    }
    for (const q of unite) {
      if (q.a1 - q.a0 < minima) continue;
      // spessore e colore: la riga di pixel più lontana dal fondo, e quanto pesano le altre
      const px = (a, b) => (b * passoB + a * passoA) * 4,
        mezzo = [0.2, 0.35, 0.5, 0.65, 0.8].map(k => Math.round(q.a0 + (q.a1 - q.a0) * k)),
        tono = (b, k) => mezzo.map(a => rgba[px(a, b) + k]).sort((x, y) => x - y)[2],
        fondo = [0, 1, 2].map(k => tono(Math.max(0, q.b0 - d), k)),
        scarti = [];
      let cima = null;
      for (let b = q.b0 - 1; b <= q.b1 + 1; b++) {
        const c = [0, 1, 2].map(k => tono(b, k)),
          forte = Math.max(...c.map((v, k) => Math.abs(v - fondo[k])));
        scarti.push(forte);
        if (!cima || forte > cima.forte) cima = { forte, c };
      }
      const spessa = scarti.reduce((x, y) => x + y, 0) / (cima.forte || 1) / s;
      // (il filo bianco fra due fasce colorate lo lasciano già le fasce)
      if (spessa < fina || spessa >= grossa || Math.min(...cima.c) > 246) continue;
      const [a0, a1, b0, b1] = [q.a0, q.a1, q.b0, q.b1 + 1].map(v => v / s);
      out.push({
        ...(ritta ? { x0: b0, x1: b1, y0: a0, y1: a1, ritta } : { x0: a0, x1: a1, y0: b0, y1: b1 }),
        spessa: Math.max(0.25, Math.round(spessa * 4) / 4),
        colore: cima.c
          .map(v => v.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase(),
      });
    }
  };
  const vicino = Math.round(3 * s);
  cerca(W, H, 1, W, false, vicino, [0, 2.6]);
  cerca(W, H, 1, W, false, Math.round(5 * s), [2.6, 4.2]);
  cerca(H, W, W, 1, true, vicino, [0, 2.6]);
  return out;
}

const simili = (a, b) => [0, 2, 4].every(k => Math.abs(parseInt(a.slice(k, k + 2), 16) - parseInt(b.slice(k, k + 2), 16)) < 16);

/* le linee che non hanno già un posto: non il bordo di una tabella, non un tratto di un'immagine, non la sottolineatura di una parola.
   Una linea più lunga della scritta che ha sopra non è la sua sottolineatura: la parola non si sottolinea due volte */
export function lineeLibere(tutte, righe, occupate) {
  const dentro = (l, z) => Math.min(l.x1, z.x1 + 3) - Math.max(l.x0, z.x0 - 3) > 0.5 * (l.x1 - l.x0) && l.y0 < z.y1 + 3 && l.y1 > z.y0 - 3;
  return tutte.filter(l => {
    // (una linea su una fascia colorata c'è; una linea che è la fascia stessa no)
    const presa = occupate.some(
      z => !(z.tinta && !simili(z.tinta, l.colore)) && dentro(l, z) && Math.min(l.y1, z.y1 + 3) - Math.max(l.y0, z.y0 - 3) >= 0.5 * (l.y1 - l.y0),
    );
    if (l.ritta)
      return !presa && !righe.some(r => r.words.some(w => w.x0 < l.x0 && w.x1 > l.x1 && r.base > l.y0 && r.base - w.size * 0.7 < l.y1 && w.size > 20));
    const y = (l.y0 + l.y1) / 2;
    for (const r of righe) {
      if (y < r.base - r.size * 0.8 || y > r.base + r.size * 0.6) continue;
      const sue = r.words.filter(w => w.x1 > l.x0 + 1 && w.x0 < l.x1 - 1);
      if (!sue.length) continue;
      // trattini bassi scritti con la tastiera: sono già testo, e non vanno anche sottolineati
      if (sue.some(w => /_{3}/.test(w.t))) {
        for (const w of sue) w.u = false;
        return false;
      }
      // dentro le lettere: la barra di una T enorme, una parola cancellata
      if (y < r.base - r.size * 0.12) return false;
      const a = Math.min(...sue.map(w => w.x0)),
        b = Math.max(...sue.map(w => w.x1));
      if (sue.some(w => w.u || w.link) && l.x0 > a - 4 && l.x1 < b + 4) return false;
      for (const w of sue) w.u = false;
    }
    return !presa;
  });
}

/* linee e fasce alla stessa altezza in tutte le pagine (o in tutte meno la copertina): vanno nell'intestazione, una volta sola */
export function lineeCorrenti(pages, senzaPrima) {
  const via = senzaPrima ? pages.slice(1) : pages;
  if (pages.length < 2 || !via.length) return [];
  const pari = (a, b) =>
    !a.ritta === !b.ritta && a.tinta === b.tinta && ['x0', 'x1', 'y0', 'y1'].every(k => Math.abs(a[k] - b[k]) < 2.5) && !(Math.abs(a.spessa - b.spessa) > 0.8);
  return ['fondi', 'linee'].flatMap(che => {
    const primo = via[0],
      // una riga verticale solo se sta sul bordo: quella fra due colonne passerebbe in mezzo al testo, e la si valuta pagina per pagina
      bordo = l => l.ritta && (l.x1 < primo.w * 0.15 || l.x0 > primo.w * 0.85),
      fisse = (primo[che] || []).filter(l => (l.y1 < primo.h * 0.16 || l.y0 > primo.h * 0.84 || bordo(l)) && via.every(pg => pg[che]?.some(q => pari(l, q))));
    for (const pg of via) pg[che] = pg[che]?.filter(q => !fisse.some(l => pari(l, q)));
    return fisse;
  });
}

/* la linea diventa il bordo del paragrafo che ha subito sopra (o sotto), se è larga come lui: se il testo si sposta lo segue.
   Un paragrafo di una riga può prendere la larghezza della linea. Restituisce le linee rimaste senza paragrafo */
export function bordiDaLinee(linee, paras, { mL, mR, pw }) {
  const righe = paras.flatMap(p => p.rows || []),
    testi = paras.filter(p => p.kind === 'text' && !p.seguito),
    resto = [];
  for (const l of [...linee].sort((a, b) => a.y0 - b.y0)) {
    const y = (l.y0 + l.y1) / 2,
      candidati = [];
    for (const p of l.ritta ? [] : testi) {
      const r0 = p.rows[0],
        r1 = p.rows.at(-1);
      for (const [lato, r, d] of [
        ['sotto', r1, y - r1.base - r1.size * 0.2],
        ['sopra', r0, r0.base - r0.size * 0.85 - y],
      ]) {
        if (d < -r.size * 0.1 || d > 28 || p[lato]) continue;
        // niente in mezzo, e nessuna riga attraversata
        const [da, a] = lato === 'sotto' ? [r.base + 0.5, y] : [y, r.base - 0.5];
        if (righe.some(q => q !== r && q.base - q.size * 0.3 > da - 1 && q.base - q.size * 0.3 < a + 1)) continue;
        if (lato === 'sotto' && p.rows.length > 1 && p.righeMax > p.rows.length) continue;
        const qui = { x0: mL + (p.ind || 0) + Math.min(0, p.first || 0), x1: pw - mR - (p.destra || 0) },
          mio = { ind: p.ind || 0, destra: p.destra || 0 };
        if (Math.abs(l.x0 - qui.x0) > 3 || Math.abs(l.x1 - qui.x1) > 3) {
          if (p.rows.length > 1 || p.tabs?.length || p.first) continue;
          if (p.align === 'center' && Math.abs(l.x0 + l.x1 - r.x0 - r.x1) < 6 && l.x0 < r.x0 && l.x1 > r.x1) Object.assign(mio, { ind: l.x0 - mL });
          else if (p.align !== 'left' || Math.abs(l.x0 - r.x0) > 3 || l.x1 < r.x1 + 3) continue;
          mio.destra = pw - mR - l.x1;
        }
        candidati.push({ p, lato, d, mio });
      }
    }
    const c = candidati.sort((a, b) => a.d - b.d)[0];
    if (!c || (c.p.sotto && c.lato === 'sopra' && c.p.destra !== c.mio.destra)) {
      resto.push(l);
      continue;
    }
    c.p[c.lato] = l;
    Object.assign(c.p, c.mio);
  }
  return resto;
}

/* il filetto corto sopra le note: un paragrafo vuoto col suo bordo, subito prima della nota, così scende con lei se il testo sopra si allunga */
export function filettiDelleNote(linee, paras, tutti, body) {
  const righe = tutti.flatMap(p => p.rows || []).filter(r => r.base - r.size < Math.max(...paras.flatMap(p => p.rows || []).map(q => q.base)));
  return linee.filter(l => {
    if (l.ritta || l.tinta) return true;
    const y = (l.y0 + l.y1) / 2,
      p = paras.find(p => p.kind === 'text' && !p.seguito && !p.sopra && !p.filetto && p.rows[0].base > y && p.rows[0].x0 < l.x1 && p.rows[0].x1 > l.x0 - 30);
    if (!p || p.rows[0].size > body * 0.93 || p.rows[0].base - y > 30) return true;
    const sopra = righe.filter(r => r.base < p.rows[0].base - 2);
    if (!sopra.length || sopra.some(r => r.base > y + 1 && r.x0 < l.x1 && r.x1 > l.x0)) return true;
    p.filetto = l;
    return false;
  });
}
export const filettoXml = (p, { mL, mR, pw }, ctx) =>
  `<w:p><w:pPr>${bordiXml({ sotto: p.filetto }, ctx)}<w:spacing w:before="${Math.round(p.filetto.prima * 20)}" w:after="0" w:line="20" w:lineRule="exact"/>` +
  `<w:ind w:left="${Math.round((p.filetto.x0 - mL) * 20)}" w:right="${Math.round((pw - mR - p.filetto.x1) * 20)}"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr></w:p>`;

/* spazio fra il testo e la linea, in punti (Word accetta da 0 a 31), e quanto posto prendono insieme */
export function spazioBordo(p, lato, f) {
  const l = p[lato];
  if (!l) return 0;
  const y = (l.y0 + l.y1) / 2,
    vuoto = lato === 'sotto' ? (y - p.rows.at(-1).base) * f - 0.2 * p.lineH : (p.rows[0].base - y) * f - 0.8 * p.lineH;
  l.spazio = Math.max(0, Math.min(31, Math.round(vuoto - l.spessa / 2)));
  return l.spazio + l.spessa;
}

/* <w:pBdr> del paragrafo. Due paragrafi vicini con bordi identici per Word sono un riquadro solo: il colore cambia di un soffio */
export function bordiXml(p, ctx) {
  const b = (lato, l) => {
    if (!l) return '';
    const n = parseInt(l.colore, 16),
      colore = ((ctx.bordi = (ctx.bordi || 0) + 1) % 2 ? n ^ 1 : n).toString(16).padStart(6, '0').toUpperCase();
    return `<w:${lato} w:val="single" w:sz="${Math.max(2, Math.min(96, Math.round(l.spessa * 8)))}" w:space="${l.spazio || 0}" w:color="${colore}"/>`;
  };
  return p.sopra || p.sotto ? `<w:pBdr>${b('top', p.sopra)}${b('bottom', p.sotto)}</w:pBdr>` : '';
}

/* una linea (o un rettangolo pieno, con `tinta`) di Word ancorata alla pagina, dietro al testo */
export function segnoXml(ctx, l, dy = 0) {
  const id = ++ctx.imgN,
    E = v => Math.round(v * 12700),
    v2 = v => +v.toFixed(2),
    x = l.ritta ? (l.x0 + l.x1 - l.spessa) / 2 : l.x0,
    y = (l.ritta || l.tinta ? l.y0 : (l.y0 + l.y1) / 2) + dy,
    w = l.ritta ? l.spessa : l.x1 - l.x0,
    h = l.ritta || l.tinta ? l.y1 - l.y0 : 0,
    colore = v => `<a:solidFill><a:srgbClr val="${v}"/></a:solidFill>`,
    pieno = l.tinta || (l.ritta && l.colore), // (una linea verticale larga zero qualche programma la corica)
    che = l.tinta ? 'Fondo colorato' : 'Linea',
    dove = `position:absolute;z-index:-${id};mso-position-horizontal-relative:page;mso-position-vertical-relative:page`;
  return (
    `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" ` +
    `relativeHeight="${(l.tinta ? 251500000 : 251600000) + id}" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>` +
    `<wp:positionH relativeFrom="page"><wp:posOffset>${E(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${E(y)}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${E(w)}" cy="${E(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="${che} ${id}"/><wp:cNvGraphicFramePr/>` +
    `<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp>${pieno ? '<wps:cNvSpPr/>' : '<wps:cNvCnPr/>'}` +
    `<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm><a:prstGeom prst="${pieno ? 'rect' : 'line'}"><a:avLst/></a:prstGeom>` +
    `${pieno ? `${colore(pieno)}<a:ln><a:noFill/></a:ln>` : `<a:ln w="${E(l.spessa)}">${colore(l.colore)}</a:ln>`}</wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice>` +
    `<mc:Fallback><w:pict>${
      pieno
        ? `<v:rect id="ln${id}" style="${dove};margin-left:${v2(x)}pt;margin-top:${v2(y)}pt;width:${v2(w)}pt;height:${v2(h)}pt" fillcolor="#${pieno}" stroked="f"/>`
        : `<v:line id="ln${id}" style="${dove}" from="${v2(x)}pt,${v2(y)}pt" to="${v2(x + w)}pt,${v2(y + h)}pt" strokecolor="#${l.colore}" strokeweight="${l.spessa}pt"/>`
    }</w:pict></mc:Fallback></mc:AlternateContent></w:r>`
  );
}
