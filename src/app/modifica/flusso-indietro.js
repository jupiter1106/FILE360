/* ---------- Modifica PDF: il testo che torna su e quello che scorre mentre scrivi (come in Word) ----------
   Quando accorci un paragrafo (o lo cancelli) e in fondo alla pagina si fa posto, il testo che era passato alla pagina dopo
   torna su: prima le parole del paragrafo diviso, che si riuniscono al suo inizio (anche solo in parte, a fine parola, ma
   mai una riga sola in cima alla pagina dopo), poi i paragrafi interi. Nella pagina dopo il resto risale al suo posto, e
   così via nelle pagine dopo; una pagina aggiunta che resta vuota si toglie (flusso-pagine.js). Poi, come in Word, sale
   anche il testo che era già nella pagina dopo, a riempire il posto che si è fatto in fondo (riempi).
   Mentre scrivi, il testo sotto scende (o risale) subito, senza aspettare che lasci il paragrafo. Se il paragrafo non sta
   più nella pagina, le sue ultime righe passano alla pagina dopo e il cursore resta dov'era nel testo: se è finito nella
   pagina dopo, si continua a scrivere lì (i tasti premuti nel frattempo non si perdono). */

export function modificaIndietro(md) {
  const F = () => md.flusso;
  const dentro = (t, x0, x1) => t.x0 < x1 - 1 && t.x1 > x0 + 1;

  /* ---------- il testo torna su ---------- */
  function tornaSu(pi) {
    // (anche senza testo passato di qui, quello della pagina dopo può salire a riempire il fondo: riempi; si guarda prima,
    // senza toccare niente, perché mentre il testo scorre chi scrive aspetta)
    if (pi + 1 >= md.items.length) return;
    if (!md.items[pi + 1].some(x => x.flusso && x.nato <= pi)) {
      if (!md.pageData.has(pi + 1)) {
        // (la pagina dopo non ancora letta: si legge e si riprova, quando hai finito di scrivere)
        md.ensurePage(pi + 1)
          .then(() => !md.editing && md.pageData.has(pi + 1) && tornaSu(pi))
          .catch(() => null);
        return;
      }
      if (!riempi(pi, true)) return;
    }
    // (mentre il testo sta scorrendo si aspetta che finisca)
    if (md.flussoInCorso) return void md.flussoInCorso.then(() => tornaSu(pi));
    const lavoro = (async () => {
      let mossi = 0;
      for (let p = pi; p + 1 < md.items.length; p++) {
        await md.ensurePage(p + 1).catch(() => null);
        const n = richiama(p);
        if (!n) break;
        mossi += n;
      }
      if (mossi) F().fatto(true);
    })()
      .catch(e => console.warn('testo che torna su', e))
      .finally(() => {
        if (md.flussoInCorso === lavoro) md.flussoInCorso = null;
      });
    md.flussoInCorso = lavoro;
    lavoro.then(() => md.pagineVuote());
  }

  /* dalla pagina p+1 alla p, finché c'è posto: quanti pezzi (o parti) sono tornati */
  function richiama(p) {
    const q = p + 1;
    let n = 0;
    for (let giri = 0; giri < 60; giri++) {
      const f = md.items[q].filter(x => x.flusso && x.nato <= p && (x.type !== 'text' || md.textOf(x.runs).trim())).sort((a, b) => a.y - b.y)[0];
      if (!f) {
        // tornato tutto quello passato di qui: sale il testo che era già nella pagina dopo (non mentre scrivi)
        const r = F().vivo ? null : riempi(p);
        if (!r) break;
        n++;
        if (r === 'parte') break;
        continue;
      }
      const x0 = f.x,
        x1 = f.x + f.w;
      // sopra di lui, nella pagina dopo, non c'è altro testo della colonna (sennò l'ordine di lettura cambierebbe)
      if (
        F()
          .testiDellaPagina(q, new Set([f.id]))
          .some(t => dentro(t, x0, x1) && t.top < f.y - 1)
      )
        break;
      const qui = F()
          .testiDellaPagina(p, new Set())
          .filter(t => dentro(t, x0, x1))
          .sort((a, b) => a.bot - b.bot),
        ultimo = qui.at(-1),
        fondo = ultimo?.bot ?? 0,
        { limite } = F().colonnaSotto(p, [{ x: x0, w: x1 - x0, y: fondo, h: 0, lh: f.lh || 12 }], fondo, false),
        prec = f.segue ? md.find(f.segue) : null,
        y0 = f.y,
        h0 = f.h;
      let esito = null;
      // (il paragrafo che stai scrivendo si riunisce al suo seguito solo quando lo confermi: riunisci)
      if (prec && prec.it === md.editing?.it) break;
      if (prec?.pi === p && prec.it.type === 'text') {
        // il seguito di un paragrafo: si riunisce a lui, se è l'ultimo della colonna; se era passato tutto (qui è rimasto
        // vuoto) torna sotto l'ultimo testo, purché nel documento venisse dopo
        const x = prec.it,
          vuoto = !md.textOf(x.runs).trim(),
          ordine = t => (t.it ? doveEra(t.it) : t.top);
        if (vuoto) {
          if (ultimo && ordine(ultimo) > doveEra(x) + 1) break;
          // (dove era nel PDF, spostato quanto il testo sopra di lui)
          const y = x.y,
            sposta = ultimo ? ultimo.top - ordine(ultimo) : 0;
          x.y = ultimo ? Math.max(doveEra(x) + sposta, ultimo.bot + 1) : F().cimaDi(p, x0, x1, x.lh || 12);
          esito = unisci(x, f, limite);
          if (!esito) x.y = y;
        } else if (ultimo?.it === x) esito = unisci(x, f, limite);
        else break;
      } else if (prec?.pi === p && prec.it.type === 'grid' && f.type === 'grid') {
        // il seguito di una tabella: le sue righe tornano in fondo a lei, se è l'ultima della colonna (celle.js)
        if (ultimo?.it !== prec.it) break;
        esito = md.riunisciGriglia(prec.it, f, limite);
      } else if (!prec || prec.pi !== p) {
        // un paragrafo intero: sotto l'ultimo testo, con lo spazio che c'è di solito fra i paragrafi
        const lh = f.lh || 12,
          y = ultimo ? ultimo.bot + (f.spazio ?? F().spazioTra(p, lh)) : F().cimaDi(p, x0, x1, lh);
        if (y + f.h <= limite + 0.5) {
          md.items[q] = md.items[q].filter(i => i !== f);
          f.y = y;
          delete f.yDoc;
          if (f.type === 'text') md.relayout(f);
          md.items[p].push(f);
          F().lampo([f]);
          esito = 'tutto';
        }
      }
      if (!esito) break;
      n++;
      // nella pagina dopo, chi era sotto risale (al massimo fin dove era, o in cima alla colonna i pezzi arrivati)
      const sotto = F()
        .testiDellaPagina(q, new Set([f.id]))
        .filter(t => t.it && dentro(t, x0, x1) && t.top >= y0 - 1)
        .sort((a, b) => a.top - b.top);
      if (esito === 'tutto' && sotto.length) F().faiRisalire(sotto, sotto[0].top - y0);
      else if (esito === 'parte') F().faiRisalire(sotto, h0 - f.h);
      if (esito === 'parte') break;
    }
    return n;
  }

  /* come in Word, il testo della pagina dopo sale a riempire il fondo di questa, dove togliendo o accorciando si è fatto posto:
     un paragrafo intero, o le prime righe di quello che non ci sta tutto (mai una riga sola, né in fondo né in cima alla pagina
     dopo; un titolo sale solo con almeno due righe del suo testo). Solo se la pagina com'era era piena (lì sotto il primo pezzo
     della pagina dopo non ci stava: una pagina corta di proposito, come la fine di un capitolo, resta corta), fino a dove arriva
     di solito il testo nelle pagine del documento (il margine in basso), nella stessa colonna, mai con le
     scansioni, le immagini o le tabelle in cima alla pagina dopo. Quello che sale è un seguito: se il testo sopra torna a
     crescere, ripassa alla pagina dopo. Risultato: 'tutto', 'parte' o null (con `prova`: 'si' se qualcosa salirebbe) */
  function riempi(p, prova = false) {
    const q = p + 1,
      A = md.pageData.get(p),
      B = md.pageData.get(q);
    if (!A || !B || A.scan || B.scan) return null;
    const t = F()
      .testiDellaPagina(q, new Set())
      .sort((a, b) => a.top - b.top)[0];
    if (!t || t.ogg || (t.it && (t.it.type !== 'text' || t.it.scan))) return null;
    const qui = F()
        .testiDellaPagina(p, new Set())
        .filter(u => dentro(u, t.x0, t.x1))
        .sort((a, b) => a.bot - b.bot),
      ultimo = qui.at(-1);
    // (la stessa colonna: il paragrafo in fondo qui e quello in cima là cominciano allo stesso margine)
    if (!ultimo || ultimo.ogg || ultimo.it?.type === 'pdfobj' || Math.abs(ultimo.x0 - t.x0) > 24) return null;
    // dove arriva di solito il testo nelle pagine del documento (il margine in basso) e dove arrivava qui
    const fondoDi = r => {
        const D = md.pageData.get(r),
          fuori = F().ripetuti(r),
          bs = (D?.blocks || []).filter(b => !fuori.has(b.key) && b.kind !== 'cell' && b.srcs?.length);
        return D && !D.scan && bs.length ? Math.max(...bs.map(b => Math.max(...b.srcs.map(q => q.base + q.size * 0.3)))) : -Infinity;
      },
      fondoOrig = fondoDi(p),
      tipico = Math.max(...[...md.pageData.keys()].filter(r => r < md.N - (md.aggiunte || 0)).map(fondoDi));
    if (!isFinite(fondoOrig)) return null;
    const lh0 = ultimo.it?.lh || 12,
      { limite } = F().colonnaSotto(p, [{ x: t.x0, w: t.x1 - t.x0, y: ultimo.bot, h: 0, lh: lh0 }], ultimo.bot, false),
      fino = Math.min(limite, tipico + lh0 * 0.5),
      B0 = t.key != null ? B.blocks.find(b => b.key === t.key) : null,
      cosa = t.it || { type: 'text', runs: B0?.runs || [], lh: B0?.lh || 12, h: t.bot - t.top },
      lhq = cosa.lh || 12,
      spazio = F().spazioTra(p, lhq),
      // (il primo pezzo della pagina dopo: un titolo con due righe del suo testo, o due righe)
      pezzo0 = F().eTitolo(cosa) ? cosa.h + spazio + lhq * 2 : Math.min(cosa.h, lhq * 2);
    // la pagina com'era era piena: lì sotto il primo pezzo della pagina dopo non ci stava (sennò la pagina finiva lì di proposito)
    if (fondoOrig + spazio + pezzo0 <= fino + 0.5 || limite - fondoOrig > (md.viewer.vh || 842) * 0.3) return null;
    const y = ultimo.bot + spazio;
    if (y + pezzo0 > fino + 0.5) return null;
    // (solo per sapere se qualcosa salirebbe: niente si tocca)
    if (prova) return 'si';
    const x = md.prendi(q, t);
    if (!x || x.type !== 'text') return null;
    const lh = x.lh || 12,
      y0 = x.y,
      h0 = x.h,
      alto = runs => md.computeLayout({ ...x, runs }).h;
    // (un titolo resta con il suo testo)
    if (F().eTitolo(x) && y + x.h + spazio + lh * 2 > fino + 0.5) return null;
    let k = 0;
    if (y + x.h > fino + 0.5) {
      k = F().dove(x, fino - y);
      if (k && x.h - alto(F().taglia(x.runs, k)[0]) < lh * 1.5) {
        const k2 = F().dove(x, alto(F().taglia(x.runs, k)[0]) - lh);
        k = k2;
      }
      if (!k || alto(F().taglia(x.runs, k)[0]) < lh * 1.5) return null;
    }
    const [su, giu] = k ? F().taglia(x.runs, k) : [x.runs.map(r => ({ ...r })), []];
    while (giu.length && !giu[0].t.trimStart()) giu.shift();
    if (giu.length) giu[0] = { ...giu[0], t: giu[0].t.trimStart() };
    if (k && !giu.length) return null;
    const pezzo = (runs, extra) => ({
      id: md.nid(),
      type: 'text',
      kind: 'box',
      x: x.x,
      y: 0,
      w: x.w,
      wrap: x.wrap,
      lh: x.lh,
      align: x.align,
      flusso: true,
      nato: p,
      runs,
      def: { ...(x.def || md.propsOf(runs[0] || {})) },
      ...extra,
    });
    // quello che sale: un pezzo nuovo (il paragrafo del PDF resta, vuoto, a togliere il testo di prima)
    const sale = pezzo(su, x.indent ? { indent: x.indent } : {});
    sale.y = y;
    md.relayout(sale);
    md.items[p].push(sale);
    let resto = null;
    if (!k) {
      if (x.srcs?.length) x.runs = [];
      else md.items[q] = md.items[q].filter(i => i !== x);
    } else if (x.srcs?.length) {
      x.runs = [];
      resto = pezzo(giu, { segue: sale.id });
      resto.y = y0;
      md.items[q].push(resto);
    } else {
      resto = x;
      x.runs = giu;
      x.segue = sale.id;
      x.nato = p;
      delete x.indent;
    }
    if (x.srcs?.length) md.relayout(x);
    if (resto) md.relayout(resto);
    F().lampo([sale]);
    // nella pagina dopo il resto sale a chiudere il buco
    const via = resto ? { id: resto.id, x: resto.x, w: resto.w, y: resto.y, h: resto.h, lh } : { id: '-', x: x.x, w: x.w, y: y0, h: h0, lh },
      { colonna, limite: lq } = F().colonnaSotto(q, [via], y0 + h0, false),
      primo = colonna[0];
    if (primo && primo.top < lq) F().faiRisalire(colonna, resto ? h0 - resto.h : primo.top - y0, q, lq);
    return k ? 'parte' : 'tutto';
  }

  /* il seguito `f` torna in fondo a `x`: tutto se ci sta, sennò le parole che stanno (testo; una scansione torna solo intera) */
  function unisci(x, f, limite) {
    const ultimo = x.runs.at(-1),
      sep = md.textOf(x.runs).trim() ? [{ ...md.propsOf(ultimo || {}), t: ' ' }] : [],
      tutto = [...x.runs.map(r => ({ ...r })), ...sep, ...f.runs.map(r => ({ ...r }))],
      alto = runs => md.computeLayout({ ...x, runs }).h,
      lh = x.lh || 12;
    if (x.y + alto(tutto) <= limite + 0.5) {
      if (x.scan && f.scan) unisciRighe(x, f);
      x.runs = tutto;
      comeEra(x);
      md.items.forEach((L, i) => (md.items[i] = L.filter(j => j !== f)));
      md.relayout(x);
      F().lampo([x]);
      return 'tutto';
    }
    if (x.scan || f.scan) return null;
    const L0 = md.textOf(x.runs).length + sep.length;
    let k = F().dove({ ...x, runs: tutto }, limite - x.y);
    const resta = k => md.computeLayout({ ...f, runs: F().taglia(tutto, k)[1] }).h;
    // (mai una riga sola in cima alla pagina dopo: se resterebbe una riga, torna una riga in meno)
    if (k > L0 && resta(k) < lh * 1.5) {
      const k2 = F().dove({ ...x, runs: tutto }, alto(F().taglia(tutto, k)[0]) - lh);
      k = k2 > L0 ? k2 : 0;
    }
    if (!(k > L0)) return null;
    const [a, b] = F().taglia(tutto, k);
    while (b.length && !b[0].t.trimStart()) b.shift();
    if (!b.length) return null;
    b[0] = { ...b[0], t: b[0].t.trimStart() };
    x.runs = a;
    f.runs = b;
    md.relayout(x);
    md.relayout(f);
    F().lampo([x, f]);
    return 'parte';
  }
  /* una scansione: le righe vere del seguito tornano in fondo a quelle del paragrafo (stessa pagina d'origine: le loro
     posizioni sono già una sotto l'altra); il paragrafo intero le ha già tutte */
  function unisciRighe(x, f) {
    const da = x.scan.pi0 ?? md.find(x.id)?.pi,
      w0 = f.scan.lines[0]?.[0];
    if (!w0) return;
    if ((f.scan.pi0 ?? -1) !== da) return void (x.scan = { ...x.scan, reflow: true });
    if (x.scan.lines.some(l => l.some(w => w.x0 === w0.x0 && w.base === w0.base))) return;
    x.scan = {
      ...x.scan,
      lines: [...x.scan.lines, ...f.scan.lines],
      text0: [x.scan.text0, f.scan.text0].filter(Boolean).join(' '),
      reflow: !!(x.scan.reflow || f.scan.reflow),
    };
  }
  // dove stava nel PDF (un paragrafo del documento) o prima di scendere
  function doveEra(x) {
    try {
      const o = JSON.parse(x.orig || 'null');
      if (o && typeof o.y === 'number') return o.y;
    } catch {}
    return x.yDoc ?? x.y;
  }
  // tornato tutto il testo di prima: il paragrafo è di nuovo quello del PDF (una scansione si ridisegna con i suoi pixel)
  function comeEra(x) {
    let o = null;
    try {
      o = JSON.parse(x.orig || 'null');
    } catch {}
    if (o?.runs && md.textOf(o.runs) === md.textOf(x.runs)) x.runs = o.runs.map(r => ({ ...r }));
  }

  /* ---------- il testo scorre mentre scrivi ---------- */
  let attesa = 0;
  function scorriVivo() {
    clearTimeout(attesa);
    attesa = setTimeout(vivo, 120);
  }
  function vivo() {
    const E = md.editing;
    if (!E || E.fermo || md.flussoInCorso || md.tasti || md.live) return;
    const it = E.it,
      loc = md.find(it.id);
    // (una cella di tabella: la sua riga si allunga, celle.js)
    if (loc && !it.scan && (it.kind === 'cell' || it.inGrid || it.in)) return md.cellaCresce(E, true);
    // (le scansioni si riscrivono dal vivo con le loro lettere: il testo sotto si sposta quando hai finito)
    if (!loc || it.scan || it.kind === 'cell' || it.inGrid || !(it.srcs?.length || it.flusso)) return;
    const runs = md.readRuns(E.el, it.def),
      lh = it.lh || 12,
      fondo = it.y + md.computeLayout({ ...it, runs }).h;
    if (Math.abs(fondo - E.fondo0) < lh * 0.5) return;
    it.runs = runs;
    md.relayout(it);
    let pieno = null;
    const prima = new Map(md.items[loc.pi].map(i => [i.id, i.y]));
    F().vivo = true;
    try {
      md.faiScendere(it, E.fondo0, [], false, c => (pieno = c));
    } finally {
      F().vivo = false;
    }
    if (pieno) {
      // con una tabella sotto il testo non passa alla pagina dopo: l'avviso arriva quando hai finito di scrivere
      if (F().colonnaSotto(loc.pi, [it], E.fondo0, false).tabella) E.fermo = true;
      else continua(E);
      return;
    }
    if (fondo > E.fondo0) E.fondo0 = fondo;
    else {
      E.fondo0 -= F().salita;
      // si è fatto posto: torna su subito il testo passato alla pagina dopo
      if (richiamaVivo(E, loc.pi)) return;
    }
    // (i paragrafi spostati si disegnano sopra le coperture del testo di prima, come dopo una modifica)
    const L = md.items[loc.pi],
      mossi = new Set(L.filter(i => i.type !== 'cover' && prima.get(i.id) !== i.y).map(i => i.id));
    if (mossi.size) md.items[loc.pi] = [...L.filter(i => !mossi.has(i.id)), ...L.filter(i => mossi.has(i.id))];
    md.renderVivo();
  }

  /* cancellando, il testo passato alla pagina dopo torna su mentre scrivi: i paragrafi interi (e i seguiti degli altri) subito,
     nelle pagine già lette; il seguito del paragrafo che scrivi quando c'è posto per almeno due righe, confermando quello che
     hai scritto e continuando al cursore (true: la scrittura riparte) */
  function richiamaVivo(E, pi) {
    const it = E.it,
      f = md.items[pi + 1]?.filter(x => x.flusso && x.nato <= pi && (x.type !== 'text' || md.textOf(x.runs).trim())).sort((a, b) => a.y - b.y)[0];
    if (!f) return false;
    if (f.segue === it.id) {
      const { colonna, limite } = F().colonnaSotto(pi, [it], it.y + it.h, false),
        posto = limite - it.y - it.h,
        lh = it.lh || 12,
        P = md.provato;
      // (una volta provato senza riuscirci, si riprova solo con più posto)
      if (colonna.length || posto < lh * 2 || (P?.id === it.id && posto < P.posto + lh)) return false;
      md.provato = { id: it.id, posto };
      riunisci(E, pi);
      return true;
    }
    F().vivo = true;
    try {
      for (let p = pi; p + 1 < md.items.length && md.pageData.has(p + 1); p++) if (!richiama(p)) break;
    } finally {
      F().vivo = false;
    }
    E.richiamati = true;
    return false;
  }
  function riunisci(E, pi) {
    const it = E.it,
      o = md.selOffsets(E.el),
      tot = md.textOf(md.readRuns(E.el, it.def)).length,
      k = o ? Math.min(o[0], o[1]) : tot,
      prima = new Set(md.items.flat().map(x => x.id));
    md.tieniTasti();
    md.finishEdit({ keep: true });
    // (confermando, il testo può essere già partito da solo)
    if (!md.flussoInCorso) tornaSu(pi);
    (md.flussoInCorso || Promise.resolve()).then(() => riprendi(it.id, k, tot, prima)).then(() => md.ridaiTasti());
  }

  /* Canc su un paragrafo scelto: si svuota, il testo sotto risale e quello passato alla pagina dopo torna su (come in Word).
     Un pezzo arrivato dalla pagina prima, svuotato, si toglie */
  function svuota(it) {
    const fondo = it.y + (it.h || 0);
    it.runs = [];
    md.relayout(it);
    md.faiScendere(it, fondo);
    if (!it.srcs?.length) md.removeItem(it.id);
  }

  /* il paragrafo che scrivi non sta più nella pagina: si conferma quello che hai scritto (le ultime righe passano alla pagina
     dopo, un solo Ctrl+Z annulla tutto) e si continua a scrivere dove ora c'è il cursore */
  function continua(E) {
    const it = E.it,
      o = md.selOffsets(E.el),
      tot = md.textOf(md.readRuns(E.el, it.def)).length,
      k = o ? Math.max(o[0], o[1]) : tot,
      prima = new Set(md.items.flat().map(x => x.id));
    md.tieniTasti();
    F().esito = true;
    // (scrivendo in fondo si va con il testo nella pagina dopo: lì non serve «Vai alla pagina»)
    md.seguiFlusso = k >= tot - 2;
    md.finishEdit({ keep: true });
    md.seguiFlusso = false;
    (md.flussoInCorso || Promise.resolve()).then(() => riprendi(it.id, k, tot, prima)).then(() => md.ridaiTasti());
  }
  async function riprendi(id, k, tot, prima) {
    // (un altro giro del testo partito nel frattempo: si aspetta anche quello)
    while (md.flussoInCorso) await md.flussoInCorso.catch(() => null);
    if (md.editing || !md.find(id)) return;
    // il paragrafo e i pezzi nati adesso, nell'ordine in cui si leggono
    const ids = new Set([id]),
      catena = [md.find(id)];
    for (let nuovo = true; nuovo;) {
      nuovo = false;
      md.items.forEach((L, pi) =>
        L.forEach(x => {
          if (x.type === 'text' && x.segue && ids.has(x.segue) && !ids.has(x.id) && !prima.has(x.id)) {
            ids.add(x.id);
            catena.push({ it: x, pi });
            nuovo = true;
          }
        }),
      );
    }
    catena.sort((a, b) => a.pi - b.pi || a.it.y - b.it.y);
    // dove comincia ogni pezzo nel testo che scrivevi (fra un pezzo e l'altro c'era uno spazio)
    let fine = tot,
      dest = catena[0],
      off = k;
    for (let i = catena.length - 1; i >= 0; i--) {
      const n = md.textOf(catena[i].it.runs).length,
        inizio = Math.max(0, fine - n);
      if (k >= inizio && (i === 0 || n)) {
        dest = catena[i];
        off = Math.min(n, k - inizio);
        break;
      }
      fine = inizio - 1;
    }
    if (dest.pi !== md.viewer.page - 1) {
      md.viewer.go(dest.pi + 1);
      for (let i = 0; i < 60 && md.viewer.rendered !== dest.pi + 1; i++) await new Promise(r => requestAnimationFrame(r));
    }
    if (md.editing) return;
    md.selId = dest.it.id;
    md.startTextEdit(dest.it);
    if (md.editing?.it !== dest.it) return;
    md.setOffsets(md.editing.el, off, off);
    md.savedSel = [off, off];
    // (il testo non ha trovato posto nemmeno nelle altre pagine: niente altri tentativi finché scrivi qui)
    if (!F().esito) md.editing.fermo = true;
  }

  Object.assign(md, { tornaSu, scorriVivo, svuota });
}
