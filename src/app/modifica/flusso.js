import { toast, toastActions } from '../avvio.js';
/* ---------- Modifica PDF: il testo sotto scende (come in Word) ----------
   Quando un paragrafo diventa più alto (si scrive, si divide con Invio, si uniscono due paragrafi) i paragrafi della stessa
   colonna sotto di lui scendono quanto serve perché non si sovrappongano, tenendo gli spazi che c'erano tra loro. Ci si
   ferma al primo che ha già posto (gli altri sotto non si toccano). I blocchi del PDF ancora intatti diventano elementi
   modificabili solo se devono muoversi; celle di tabella, testi vuoti e coperture non si spostano mai.
   Quando invece il paragrafo si accorcia, quelli scesi per fargli posto risalgono dov'erano nel PDF (yDoc); se diventa più
   corto di com'era (o si cancella) il testo sotto sale a chiudere il buco, come in Word. Le immagini, le tabelle e i disegni
   fra i paragrafi scendono e salgono con il testo, e passano interi alla pagina dopo (oggetti.js). Se sotto non c'è posto, l'avviso offre «Stringi per farlo stare» (interlinea più stretta, al massimo del 15%) e
   «Porta il resto nella pagina dopo»: come in Word passano le righe in fondo alla pagina, in cima a quella dopo (sotto
   l'intestazione che si ripete), e se anche lì non c'è posto si continua da soli (vedi porta). L'intestazione e il piè di
   pagina che si ripetono in ogni pagina non scorrono mai. I paragrafi spostati si illuminano per un attimo.
   Le pagine aggiunte in fondo sono in flusso-pagine.js; il testo che torna su e quello che scorre mentre scrivi in
   flusso-indietro.js. */

export function modificaFlusso(md) {
  // tutti i testi della pagina che possono scendere: [{ top, bot, x0, x1, it | key }]
  // (anche le righe di una scansione arrivate da un'altra pagina; mai l'intestazione o il piè di pagina che si ripetono)
  function testiDellaPagina(pi, escludi) {
    const items = md.items[pi] || [],
      fuori = ripetuti(pi),
      convertiti = new Set(items.filter(i => i.type === 'text' && i.blockKey).map(i => i.blockKey)),
      { mobili, celle } = oggettiDi(pi),
      out = [];
    for (const i of items) {
      // (le copie dell'intestazione e del piè di pagina nelle pagine aggiunte, e i numeri di pagina aggiornati, non scorrono)
      if (escludi.has(i.id) || i.numera) continue;
      // (le immagini, le tabelle e i disegni del corpo scendono e salgono con il testo: oggetti.js)
      // (e una tabella del PDF diventata di file360, con il testo delle sue celle: celle.js)
      if ((((i.type === 'scanobj' && i.flusso) || i.type === 'pdfobj') && !i.del) || (i.type === 'grid' && i.daPdf))
        out.push({ top: i.y, bot: i.y + i.h, x0: i.x, x1: i.x + i.w, it: i });
      // (il testo delle celle di una tabella spostata segue lei: oggetti.js seguiCelle)
      if (i.type !== 'text' || i.kind === 'cell' || i.inGrid || i.in || fuori.has(i.blockKey)) continue;
      if (!md.textOf(i.runs).trim()) continue;
      if (!i.layout) md.relayout(i);
      out.push({ top: i.y, bot: i.y + i.h, x0: i.x, x1: i.x + i.w, it: i });
    }
    for (const b of md.pageData.get(pi)?.blocks || []) {
      if (convertiti.has(b.key) || fuori.has(b.key) || b.kind === 'cell' || celle.has(b.key) || !b.srcs?.length) continue;
      out.push({ top: b.y, bot: Math.max(...b.srcs.map(q => q.base + q.size * 0.3)), x0: b.box.x, x1: b.box.x + b.box.w, key: b.key });
    }
    for (const o of mobili) out.push({ top: o.y0, bot: o.y1, x0: o.x0, x1: o.x1, ogg: o });
    return out;
  }
  /* gli oggetti del corpo della pagina ancora al loro posto che possono muoversi, il testo delle tabelle (si muove con loro)
     e le tabelle che restano ferme (una già diventata tabella di file360, o legata a un modulo grande): lì il testo si ferma */
  function oggettiDi(pi) {
    const ogg = md.pageData.get(pi)?.ogg || [],
      presi = new Set(md.oggettiDa?.(pi).map(x => x.key)),
      // (dove stava una tabella diventata di file360: la sua maschera resta nella pagina anche se lei passa alla pagina dopo)
      griglie = (md.items[pi] || []).filter(g => g.type === 'mask' && g.tabella && g.orig),
      ferma = o => o.fisso || griglie.some(g => g.orig.x0 < o.x1 && g.orig.x1 > o.x0 && g.orig.y0 < o.y1 && g.orig.y1 > o.y0),
      mobili = ogg.filter(o => !presi.has(o.key) && !ferma(o)),
      mosse = ogg.filter(o => o.tab && !ferma(o));
    return { mobili, celle: new Set(ogg.flatMap(o => (ferma(o) ? [] : o.testi))), mosse };
  }
  // un elemento della colonna, pronto da spostare: il paragrafo del PDF diventa modificabile, l'oggetto un elemento
  const afferra = (pi, t) => t.it || (t.key != null ? md.convertBlock(pi, t.key) : t.ogg ? md.prendiOggetto(pi, t.ogg) : null);

  /* la colonna sotto il gruppo (in ordine) e fin dove può scendere: il fondo della pagina, il piè di pagina o la prima
     tabella sotto, nella stessa colonna */
  function colonnaSotto(pi, gruppo, fondoPrima, inCima) {
    const it = gruppo[0],
      x0 = Math.min(...gruppo.map(g => g.x)),
      x1 = Math.max(...gruppo.map(g => g.x + g.w)),
      cima = Math.min(...gruppo.map(g => g.y)),
      // il fondo calcolato e quello letto nel PDF differiscono di poco: conta anche chi comincia nell'ultima riga
      riga = (it.lh || 12) * 0.8,
      nella = (a, b) => a < x1 - 1 && b > x0 + 1;
    const colonna = testiDellaPagina(pi, new Set(gruppo.map(g => g.id)))
      .filter(t => nella(t.x0, t.x1) && (inCima ? t.top >= cima - riga : t.top >= cima + 1) && t.top > fondoPrima - riga)
      .sort((a, b) => a.top - b.top);
    const fuori = ripetuti(pi),
      piedi = (md.pageData.get(pi)?.blocks || []).filter(b => fuori.has(b.key) && b.y > fondoPrima && nella(b.box.x, b.box.x + b.box.w)),
      { mosse } = oggettiDi(pi),
      // (una tabella diventata di file360 scorre con il testo: non è più un limite)
      griglie = (md.items[pi] || []).filter(g => g.type === 'mask' && g.tabella && g.orig).map(g => g.orig),
      copre = (o, g) => o.x0 <= g.x0 + 1 && o.x1 >= g.x1 - 1 && o.y0 <= g.y0 + 1 && o.y1 >= g.y1 - 1,
      tabelle = (md.pageData.get(pi)?.tables || []).filter(
        g => nella(g.x0, g.x1) && g.y0 > fondoPrima - riga && !mosse.some(o => copre(o, g)) && !griglie.some(o => copre(o, g)),
      ),
      copie = (md.items[pi] || []).filter(i => i.numera && i.y > (md.viewer.vh || 842) / 2 && i.y > fondoPrima && nella(i.x, i.x + i.w)),
      limite = Math.min((md.viewer.vh || Infinity) - 4, ...tabelle.map(g => g.y0 - 1), ...piedi.map(b => b.y - riga), ...copie.map(i => i.y - riga));
    // (tabella: il limite non è il fondo della pagina, il testo sopra di lei non può saltarla)
    return { colonna, limite, riga, tabella: tabelle.some(g => g.y0 - 1 <= limite) };
  }

  /* l'elemento `it` (con gli eventuali `insieme`, es. il pezzo nuovo dopo Invio) finiva a `fondoPrima`: ora finisce più giù.
     Se sotto non c'è posto si chiama `pieno` (di solito l'avviso con le soluzioni); con `tieniSpazi` gli spazi fra i
     paragrafi non si stringono mai (il testo portato da un'altra pagina continua in quella dopo, come in Word) */
  function faiScendere(it, fondoPrima, insieme = [], inCima = false, pieno = trabocca, tieniSpazi = false) {
    const loc = md.find(it.id);
    // solo i paragrafi del documento (e i loro pezzi) spingono: una casella aggiunta sta libera sopra la pagina (e una
    // tabella del PDF che si allunga: celle.js)
    const tabella = it.type === 'grid' && it.daPdf;
    if (!loc || (!tabella && (it.kind === 'cell' || it.inGrid || it.in || !(it.srcs?.length || it.flusso || it.scan)))) return 0;
    const pi = loc.pi,
      gruppo = [it, ...insieme],
      fondoOra = Math.max(...gruppo.map(g => g.y + g.h));
    if (Math.abs(fondoOra - fondoPrima) <= 0.5) return 0;
    const { colonna, limite } = colonnaSotto(pi, gruppo, fondoPrima, inCima);
    if (fondoOra < fondoPrima) {
      // un paragrafo tolto (non mentre scrivi): il testo sotto prende il suo posto, e lo spazio sotto di lui se ne va con lui
      let d = fondoPrima - fondoOra;
      const primo = colonna[0],
        cima = Math.min(...gruppo.map(g => g.y)),
        tra = primo ? primo.top - fondoPrima : 0;
      if (!aiuto.vivo && gruppo.every(g => g.type === 'text' && !md.textOf(g.runs).trim()) && primo && primo.top < limite)
        d = fondoPrima - cima + (tra > 0 && tra < (it.lh || 12) * 3 ? tra : 0);
      const n = faiRisalire(colonna, d, pi, limite);
      // (come in Word il testo passato alla pagina dopo torna su, se ora c'è posto; non mentre scrivi: lo fa quando hai finito)
      if (!aiuto.vivo) md.tornaSu?.(pi);
      return n;
    }
    // prima si prova a tenere gli spazi fra i paragrafi; se sotto non c'è posto, si stringono fino a un filo
    const filo = (it.lh || 12) * 0.2,
      pianifica = stringi => {
        let primaVecchio = fondoPrima,
          primaNuovo = fondoOra;
        const piano = [];
        for (const t of colonna) {
          if (t.top >= limite) break;
          const spazio = Math.max(0, t.top - primaVecchio),
            serve = primaNuovo + (stringi ? Math.min(spazio, filo) : spazio) - t.top;
          if (serve <= 0.5) break;
          piano.push([t, serve]);
          primaVecchio = t.bot;
          primaNuovo = t.bot + serve;
        }
        return { piano, fondo: primaNuovo };
      };
    let { piano, fondo } = pianifica(false);
    if (fondo > limite && !tieniSpazi) ({ piano, fondo } = pianifica(true));
    // o scendono tutti o nessuno: a metà si sovrapporrebbero comunque, e la pagina resta com'era
    // (anche l'ultimo paragrafo della colonna, se allungandosi esce dalla pagina)
    if (fondo > limite + 0.5 && (piano.length || fondoPrima <= limite + 0.5)) {
      pieno({ pi, gruppo, fondoPrima, troppo: fondo - limite, inCima });
      return 0;
    }
    if (!piano.length) return 0;
    const mossi = [];
    for (const [t, serve] of piano) {
      const x = afferra(pi, t);
      if (!x) continue;
      x.yDoc ??= x.y;
      x.y += serve;
      mossi.push(x);
    }
    lampo(mossi);
    return piano.length;
  }

  /* un'immagine, una tabella o un disegno del corpo tolto: come in Word il testo sotto sale al suo posto */
  function togliOggetto(it) {
    const loc = md.find(it.id);
    if (!loc) return;
    const fondo = it.y + it.h,
      { colonna, limite } = colonnaSotto(loc.pi, [it], fondo, false),
      primo = colonna[0];
    it.del = true;
    if (it.tab) md.svuotaCelle(it);
    if (!primo || primo.top >= limite) return;
    faiRisalire(colonna, primo.top - it.y, loc.pi, limite);
    md.tornaSu?.(loc.pi);
  }

  /* un'immagine o una tabella del documento trascinata altrove (come in Word, nel testo): lascia il suo posto (il testo sotto
     sale a chiudere il buco) e va prima del paragrafo della colonna che stava sotto il suo centro dove l'hai lasciata,
     facendo scendere lui e quelli sotto (se non c'è posto, come sempre, passano alla pagina dopo). `da`: dov'era */
  function riposiziona(it, da) {
    const loc = md.find(it.id);
    if (!loc) return;
    const pi = loc.pi,
      x = it.x,
      y = it.y,
      nella = t => t.x0 < x + it.w - 1 && t.x1 > x + 1,
      stessa = (a, b) =>
        (a.it && a.it === b.it) || (a.key != null && (b.key === a.key || b.it?.blockKey === a.key)) || (a.ogg && (b.ogg === a.ogg || b.it?.key === a.ogg.key)),
      colonna = () =>
        testiDellaPagina(pi, new Set([it.id]))
          .filter(nella)
          .sort((a, b) => a.top - b.top);
    // (il paragrafo prima del quale va, nella pagina com'era quando l'hai lasciata)
    const dopo0 = colonna().find(t => (t.top + t.bot) / 2 > y + it.h / 2);
    it.x = da.x;
    it.y = da.y;
    {
      const { colonna: sotto, limite } = colonnaSotto(pi, [it], it.y + it.h, false),
        primo = sotto[0];
      if (primo && primo.top < limite) faiRisalire(sotto, primo.top - it.y, pi, limite);
    }
    it.x = x;
    const ora = colonna(),
      sp = spazioTra(pi, 12),
      dopo = dopo0 && ora.find(t => stessa(dopo0, t));
    if (!dopo) {
      // (in fondo alla colonna, sotto l'ultimo paragrafo; fuori dal testo resta dove l'hai lasciata)
      const u = dopo0 ? null : ora.at(-1);
      it.y = u ? u.bot + sp : y;
      return;
    }
    it.y = dopo.top;
    faiScendere(it, it.y - sp, [], true);
  }

  /* un bordo azzurro che si spegne in 0,7 s sui paragrafi appena spostati (dopo il ridisegno, che li ricrea) */
  function lampo(its) {
    // (mentre scrivi no: il testo sotto si sposta a ogni riga, lampeggerebbe di continuo)
    if (aiuto.vivo || !its.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setTimeout(() => {
      for (const it of its)
        document
          .querySelector(`.v-overlay .it[data-id="${it.id}"]`)
          ?.animate([{ boxShadow: '0 0 0 2px rgba(37,99,235,.5)' }, { boxShadow: '0 0 0 2px rgba(37,99,235,0)' }], { duration: 700, easing: 'ease-out' });
    }, 40);
  }

  /* il paragrafo si è accorciato di `d`: chi era sceso risale, in ordine e mai più degli altri sopra (gli spazi restano).
     Nella pagina `pi` (fino a `limite`) poi, come in Word, quello che resta di `d` chiude il buco: tutto il testo sotto sale
     insieme, anche quello mai spostato del PDF, con le immagini e le tabelle fra i paragrafi */
  function faiRisalire(colonna, d, pi = null, limite = Infinity) {
    let su = d;
    const mossi = new Set();
    aiuto.salita = 0;
    for (const t of colonna) {
      const x = t.it;
      su = Math.min(su, x?.yDoc != null ? x.y - x.yDoc : 0);
      if (su <= 0.5) break;
      x.y -= su;
      if (x.y <= x.yDoc + 0.5) delete x.yDoc;
      if (!mossi.size) aiuto.salita = su;
      mossi.add(x);
    }
    const resto = d - aiuto.salita;
    if (pi != null && resto > 0.5 && colonna.length) {
      // (quelli appena risaliti sono già nella colonna: salgono ancora, tutti della stessa misura)
      for (const t of colonna) {
        if (t.top >= limite) break;
        const x = afferra(pi, t);
        if (!x) break;
        x.y -= resto;
        if (x.yDoc != null && x.y <= x.yDoc + 0.5) delete x.yDoc;
        mossi.add(x);
      }
      if (mossi.size) aiuto.salita += resto;
    }
    lampo([...mossi]);
    return mossi.size;
  }

  /* sotto manca `troppo`: come in Word il testo passa da solo alla pagina dopo (e se serve se ne aggiunge una in fondo).
     L'avviso dice dove è andato e offre «Annulla» (il testo resta dov'era) e, se basta poco, «Stringi per farlo stare»
     (interlinea più stretta, al massimo del 15%) al posto del passaggio */
  function trabocca(ctx) {
    // sotto c'è una tabella: il testo non passa alla pagina dopo (finirebbe dopo la tabella), si avvisa
    if (colonnaSotto(ctx.pi, ctx.gruppo, ctx.fondoPrima, ctx.inCima).tabella) return sopraTabella(ctx);
    // (con Invio si continua a scrivere nella pagina dove è andato il paragrafo nuovo: lì si va da soli)
    ctx = { ...ctx, segui: md.seguiFlusso };
    const prima = JSON.stringify(md.items),
      lavoro = porta(ctx)
        .then(r => {
          aiuto.esito = r;
          if (!r) return;
          fatto(true);
          avvisa(ctx, prima, r);
        })
        .catch(e => console.warn('testo alla pagina dopo', e))
        .finally(() => {
          if (md.flussoInCorso === lavoro) md.flussoInCorso = null;
        });
    md.flussoInCorso = lavoro;
  }
  function sopraTabella({ gruppo, fondoPrima, troppo, inCima }) {
    const ultimo = gruppo.reduce((a, b) => (b.y + b.h > a.y + a.h ? b : a)),
      righe = Math.max(1, Math.round(ultimo.h / (ultimo.lh || ultimo.h))),
      k = ultimo.type === 'text' && righe > 1 ? troppo / ((righe - 1) * ultimo.lh) : Infinity,
      msg = 'Sotto non c’è spazio per far scendere il testo: c’è una tabella';
    if (k > 0.15) return toast(msg + '. Accorcia il paragrafo o spostane una parte.', 'warn');
    toastActions(
      msg + '.',
      [
        [
          'Stringi per farlo stare',
          () => {
            if (!md.find(ultimo.id)) return;
            ultimo.lh = Math.floor(ultimo.lh * (1 - k) * 100 - 1) / 100;
            md.relayout(ultimo);
            if (ultimo.scan) ultimo.scan = { ...ultimo.scan, reflow: true };
            faiScendere(gruppo[0], fondoPrima, gruppo.slice(1), inCima, () => {});
            fatto();
          },
        ],
      ],
      9000,
      'alert',
    );
  }
  function avvisa(ctx, prima, { pagine, nuove }) {
    const { gruppo, fondoPrima, troppo, inCima } = ctx,
      ultimo = gruppo.reduce((a, b) => (b.y + b.h > a.y + a.h ? b : a)),
      righe = Math.max(1, Math.round(ultimo.h / (ultimo.lh || ultimo.h))),
      k = ultimo.type === 'text' && righe > 1 ? troppo / ((righe - 1) * ultimo.lh) : Infinity,
      indietro = () => {
        md.applica(JSON.parse(prima));
        md.viewer.go(ctx.pi + 1);
      },
      fin = pagine.at(-1),
      azioni = [];
    if (!ctx.segui && md.viewer.page !== fin) azioni.push([`Vai alla pagina ${fin}`, () => md.viewer.go(fin)]);
    if (k <= 0.15)
      azioni.push([
        'Stringi per farlo stare',
        () => {
          indietro();
          const x = md.find(ultimo.id)?.it;
          if (!x) return;
          x.lh = Math.floor(x.lh * (1 - k) * 100 - 1) / 100;
          md.relayout(x);
          if (x.scan) x.scan = { ...x.scan, reflow: true };
          const g = gruppo.map(q => md.find(q.id)?.it).filter(Boolean);
          faiScendere(g[0], fondoPrima, g.slice(1), inCima, () => toast('Stringendo non ci sta ancora: accorcia il paragrafo.', 'warn'));
          fatto(true);
        },
      ]);
    // come Ctrl+Z: torna a prima di quello che hai scritto, il testo resta tutto in questa pagina
    azioni.push(['Annulla', () => md.undo()]);
    const dove = pagine.length > 1 ? `Il testo continua da solo fino alla pagina ${fin}` : `Le ultime righe sono passate in cima alla pagina ${fin}`;
    toastActions(dove + (nuove ? (nuove > 1 ? ` (${nuove} pagine nuove in fondo)` : ' (una pagina nuova in fondo)') : '') + '.', azioni, 9000, 'arrow');
  }
  const fatto = (conPrima = false) => {
    md.commit(conPrima);
    md.render();
    md.drawProps?.();
  };

  /* ---------- il testo passa alla pagina dopo ----------
     Come in Word: passano alla pagina dopo le righe che non stanno più in fondo a questa, nell'ordine in cui si leggono
     (l'ultimo paragrafo, o le sue ultime righe; un titolo rimasto solo in fondo va con il suo testo). Lì vanno in cima alla
     colonna, sotto l'intestazione che si ripete in ogni pagina, e fanno scendere il resto; se anche quella pagina si riempie
     si continua nelle pagine dopo, e dopo l'ultima se ne aggiunge una uguale. Le righe di una scansione passano con le
     loro lettere vere. Risultato: { pagine (numeri da 1), nuove } o null (niente spostato, la pagina resta com'era) */
  async function porta(ctx) {
    const prima = JSON.stringify(md.items),
      indietro = msg => {
        md.applica(JSON.parse(prima));
        toast(msg, 'warn');
        return null;
      };
    const pagine = [];
    let cur = ctx,
      nuove = 0;
    while (cur) {
      const p = cur.pi;
      if (p + 1 >= md.items.length) {
        if (nuove >= 20 || !(await md.paginaNuova(p))) return indietro('Il testo non trova posto nemmeno in altre pagine: accorcialo o spostane una parte.');
        nuove++;
      }
      await md.ensurePage(p + 1).catch(() => null);
      if (p + 2 < md.items.length) await md.ensurePage(p + 2).catch(() => null);
      const r = travasa(cur);
      if (r.no) return indietro(r.no);
      pagine.push(p + 2);
      // (sotto le righe arrivate, lo stesso spazio che c'era sopra di loro; gli spazi fra i paragrafi restano quelli)
      let dopo = null;
      faiScendere(r.pezzi[0], r.cima - r.spazio, r.pezzi.slice(1), true, c => (dopo = c), true);
      lampo(r.pezzi);
      cur = dopo;
    }
    // (con una pagina in più, «Pagina 2 di 3» diventa «di 4» in tutte)
    if (nuove) await md.numeraPagine();
    return pagine.length ? { pagine, nuove } : null;
  }

  // il testo comune a più pagine nella stessa posizione (intestazione, «Pagina 2 di 3», piè di pagina) non scorre col testo
  const norma = s => s.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  function ripetuti(pi) {
    const fuori = new Set(),
      vh = md.viewer.vh || 842,
      bs = (md.pageData.get(pi)?.blocks || []).filter(b => (b.y < vh * 0.16 || b.y > vh * 0.84) && b.lines?.length <= 2 && b.runs?.length);
    for (const q of [pi - 1, pi + 1]) {
      const altri = md.pageData.get(q)?.blocks;
      if (!altri) continue;
      for (const b of bs) {
        const t = norma(md.textOf(b.runs));
        if (t && altri.some(a => Math.abs(a.y - b.y) < 4 && a.runs && norma(md.textOf(a.runs)) === t)) fuori.add(b.key);
      }
    }
    return fuori;
  }

  // la cima della colonna x0..x1 della pagina pi: il primo testo che non si ripete (o sotto l'intestazione)
  function cimaDi(pi, x0, x1, lh) {
    const tutti = testiDellaPagina(pi, new Set()),
      inColonna = tutti.filter(t => t.x0 < x1 - 1 && t.x1 > x0 + 1);
    if (inColonna.length) return Math.min(...inColonna.map(t => t.top));
    const fuori = ripetuti(pi),
      testa = (md.pageData.get(pi)?.blocks || []).filter(b => fuori.has(b.key) && b.y < (md.viewer.vh || 842) / 2);
    if (testa.length) return Math.max(...testa.map(b => Math.max(...b.srcs.map(q => q.base + q.size * 0.3)))) + 2 * lh;
    if (tutti.length) return Math.min(...tutti.map(t => t.top));
    // pagina bianca (aggiunta in fondo): dove comincia il testo nella pagina prima, sotto la sua intestazione
    if (pi > 0 && !pd0(pi)) {
      const fuori0 = ripetuti(pi - 1),
        bs = (md.pageData.get(pi - 1)?.blocks || []).filter(b => !fuori0.has(b.key) && b.kind !== 'cell' && b.box.x < x1 - 1 && b.box.x + b.box.w > x0 + 1);
      if (bs.length) return Math.min(...bs.map(b => b.y));
    }
    return 40;
  }
  const pd0 = pi => (md.pageData.get(pi)?.blocks || []).length;

  // un titolo: una riga sola, corta, senza punto finale, in grassetto o più grande del testo che segue
  function eTitolo(x, sotto) {
    if (!x || x.type !== 'text' || x.h > (x.lh || 12) * 1.5) return false;
    const t = md.textOf(x.runs).trim(),
      sz = r => Math.max(1, ...(r || []).filter(q => q.t.trim()).map(q => q.sz || 1));
    if (!t || t.length > 90 || /[.;,]$/.test(t)) return false;
    return x.runs.filter(r => r.t.trim()).every(r => r.b) || (sotto?.type === 'text' && sz(x.runs) >= sz(sotto.runs) * 1.1);
  }

  // una scansione si sposta solo com'è stata letta (le righe si ritagliano dalla pagina); modificata no
  const scanIntatta = x => {
    let o;
    try {
      o = JSON.parse(x.orig || 'null');
    } catch {}
    return !!o && ['runs', 'x', 'w', 'wrap', 'lh', 'align', 'indent'].every(k => JSON.stringify(o[k]) === JSON.stringify(x[k]));
  };
  const righeScan = x => x.scan.lines.map(l => ({ l, bot: Math.max(...l.map(w => w.y1 ?? w.base + w.size * 0.3)) }));

  // lo spazio che c'è di solito fra i paragrafi della pagina (il valore di mezzo)
  function spazioTra(pi, lh) {
    const bs = (md.pageData.get(pi)?.blocks || [])
        .filter(b => b.kind !== 'cell' && b.srcs?.length)
        .map(b => ({ top: b.y, bot: Math.max(...b.srcs.map(q => q.base + q.size * 0.3)) }))
        .sort((a, b) => a.top - b.top),
      tra = bs
        .slice(1)
        .map((e, k) => e.top - bs[k].bot)
        .filter(g => g >= lh * 0.5 && g < lh * 3)
        .sort((a, b) => a - b);
    return tra.length ? tra[tra.length >> 1] : lh * 0.6;
  }

  /* quante parti di `e` restano nella pagina (testo: caratteri; scansione: righe); 0 = passa tutto */
  function quantoResta(e, limite) {
    const x = e.x;
    // (una tabella si divide fra le sue righe, con la riga dei titoli ripetuta: celle.js)
    if (x.type === 'grid') return md.righeCheStanno(x, e.top, limite);
    if (x.type !== 'text') return 0;
    // (una scansione com'era si divide fra le sue righe; una già cambiata, come il testo: a fine parola)
    if (x.scan && scanIntatta(x)) {
      const dy = e.top - x.scan.y0,
        n = righeScan(x).filter(r => r.bot + dy <= limite).length;
      // (come in Word: mai una riga sola in fondo alla pagina, né una sola in cima a quella dopo)
      const m = n === x.scan.lines.length - 1 ? n - 1 : n;
      return m > 1 && m < x.scan.lines.length ? m : 0;
    }
    const lh = x.lh || 12,
      alto = k => md.computeLayout({ ...x, runs: taglia(x.runs, k)[0] }).h;
    let k = dove(x, limite - e.top);
    if (k && x.h - alto(k) < lh * 1.5) {
      const k2 = dove(x, alto(k) - lh);
      k = k2 && alto(k2) >= lh * 1.5 ? k2 : 0;
    }
    return k && alto(k) >= lh * 1.5 ? k : 0;
  }

  /* la colonna sotto il gruppo nella pagina ctx.pi, con gli spazi del documento: cosa resta, cosa passa alla pagina dopo */
  function travasa({ pi, gruppo, fondoPrima, inCima }) {
    const { colonna, limite } = colonnaSotto(pi, gruppo, fondoPrima, inCima);
    const seq = [...gruppo].sort((a, b) => a.y - b.y).map(x => ({ x, top: x.y, bot: x.y + x.h, serve: 0 }));
    let primaVecchio = fondoPrima,
      primaNuovo = Math.max(...gruppo.map(g => g.y + g.h));
    for (const t of colonna) {
      if (t.top >= limite) break;
      const serve = Math.max(0, primaNuovo + Math.max(0, t.top - primaVecchio) - t.top);
      seq.push({ t, top: t.top + serve, bot: t.bot + serve, serve });
      primaVecchio = t.bot;
      primaNuovo = t.bot + serve;
    }
    // dal fondo in su: tutto quello che sfora passa, finché un paragrafo resta (anche solo in parte)
    const via = [];
    const prendi = e => {
      if (e.x) return e.x;
      e.x = afferra(pi, e.t);
      if (e.x) ((e.top = e.x.y + e.serve), (e.bot = e.top + e.x.h));
      return e.x;
    };
    for (let j = seq.length - 1; j >= 0; j--) {
      const e = seq[j];
      if (e.bot <= limite + 0.5 || (!e.serve && !gruppo.includes(e.x))) break;
      if (!prendi(e)) break;
      if (e.bot <= limite + 0.5) break;
      // una tabella del PDF spostata con il testo che non ci sta tutta: diventa di file360, per dividerla fra le sue righe
      if (e.x.type === 'pdfobj' && e.x.tab && e.top + 12 < limite) {
        const g = md.grigliaDaOggetto(e.x);
        if (g) [e.x, e.top, e.bot] = [g, g.y + e.serve, g.y + e.serve + g.h];
      }
      const k = quantoResta(e, limite);
      via.unshift({ e, j, k });
      if (k) break;
    }
    if (!via.length) return { no: 'Qui non c’è niente da portare nella pagina dopo: accorcia il paragrafo o spostane una parte.' };
    // un titolo rimasto solo in fondo alla pagina va con il suo testo
    {
      const { j, k } = via[0],
        su = seq[j - 1];
      if (!k && su && prendi(su) && eTitolo(su.x, via[0].e.x)) via.unshift({ e: su, j: j - 1, k: 0 });
    }
    // chi resta scende quanto serve
    const restano = seq.filter(e => !via.some(v => v.e === e && !v.k)),
      mossi = [];
    for (const e of restano)
      if (e.serve > 0.5 && prendi(e)) {
        e.x.yDoc ??= e.x.y;
        e.x.y = e.top;
        mossi.push(e.x);
      }
    lampo(mossi);
    // nella pagina dopo, in cima alla colonna e con gli stessi spazi fra i paragrafi
    const x0 = Math.min(...via.map(v => v.e.x.x)),
      x1 = Math.max(...via.map(v => v.e.x.x + v.e.x.w)),
      lh = via[0].e.x.lh || 12,
      cima = cimaDi(pi + 1, x0, x1, lh),
      pezzi = [];
    // (se passa la fine di un paragrafo diviso, sotto va lo spazio che c'è di solito fra i paragrafi della colonna)
    const prima = seq[via[0].j - 1],
      sopra = prima ? Math.max(0, via[0].e.top - prima.bot) : -1,
      spazio = sopra >= lh * 0.5 && !via[0].k ? sopra : spazioTra(pi, lh);
    let y = cima,
      gap = spazio;
    for (const { e, j, k } of via) {
      const p = pezzo(pi, e.x, k);
      if (!p) continue;
      p.y = y;
      // (può risalire fino in cima alla colonna, se sopra si fa posto; tornando nella pagina prima, sopra di lui va lo
      // spazio che aveva: vedi tornaSu)
      p.yDoc = cima;
      p.spazio = gap;
      if (p.type === 'text') md.relayout(p);
      if (!md.items[pi + 1].includes(p)) md.items[pi + 1].push(p);
      pezzi.push(p);
      const nx = seq[j + 1];
      gap = nx ? Math.max(0, nx.top - e.bot) : 0;
      y = p.y + p.h + gap;
    }
    return pezzi.length ? { pezzi, cima, spazio } : { no: 'Non sono riuscito a portare il testo nella pagina dopo.' };
  }

  /* la parte di `x` (nella pagina pi) che passa alla pagina dopo: k = quanto resta qui (0 = tutto) */
  function pezzo(pi, x, k) {
    // (una tabella divisa: le righe che non ci stanno passano nel suo seguito; il testo delle celle la segue: celle.js)
    if (x.type === 'grid' && k) return md.dividiGriglia(x, k);
    if (x.type === 'grid') x.flusso = true;
    if (x.type !== 'text' || (!k && !x.srcs?.length && (!x.scan || x.scan.pi0 != null))) {
      // un oggetto, un pezzo nato da Invio o da qui (anche vuoto: ci si sta per scrivere): passa così com'è
      md.items[pi] = md.items[pi].filter(i => i !== x);
      delete x.yDoc;
      x.nato ??= pi;
      return x;
    }
    // una scansione: il pezzo che passa resta testo della scansione, scritto con le sue lettere vere (pixel e lettere della
    // pagina d'origine, pi0); qui le sue parole si cancellano perché tolte dal testo
    let righe = null,
      cut = k;
    if (x.scan && scanIntatta(x)) {
      const n = x.scan.lines.slice(0, k).flat().length,
        testo = md.textOf(x.runs),
        re = /\S+/g;
      cut = k ? testo.length : 0;
      for (let i = 0, m; k && (m = re.exec(testo)); i++)
        if (i === n) {
          cut = m.index;
          break;
        }
      righe = x.scan.lines.slice(k);
    }
    const [prima, resto] = cut ? taglia(x.runs, cut) : [[], x.runs.map(r => ({ ...r }))];
    while (resto.length && !resto[0].t.trimStart()) resto.shift();
    if (resto.length) resto[0] = { ...resto[0], t: resto[0].t.trimStart() };
    if (!resto.length) return null;
    x.runs = prima;
    if (x.scan && x.runs.length) x.runs[x.runs.length - 1] = { ...x.runs.at(-1), t: x.runs.at(-1).t.trimEnd() };
    md.relayout(x);
    const p = {
      id: md.nid(),
      type: 'text',
      kind: 'box',
      x: x.x,
      y: 0,
      w: x.w,
      wrap: x.wrap,
      lh: x.lh,
      align: x.align,
      ...(!cut && x.indent ? { indent: x.indent } : {}),
      flusso: true,
      // in che pagina è nato e di chi è il seguito: se nelle pagine prima si fa posto, ci torna (tornaSu)
      nato: x.nato ?? pi,
      segue: x.id,
      runs: resto,
      def: { ...(x.def || md.propsOf(resto[0] || {})) },
    };
    if (x.scan) {
      // righe intere: l'origine è la prima riga che passa; testo già cambiato: si riscrive da capo nelle righe del blocco
      const w0 = righe?.[0]?.length ? [...righe[0]].sort((a, b) => a.x0 - b.x0)[0] : null;
      p.scan = {
        ...x.scan,
        bk: 'flusso-' + p.id,
        pi0: x.scan.pi0 ?? pi,
        lines: righe || x.scan.lines,
        y0: w0 ? w0.base - w0.size * 0.95 : x.scan.y0,
        text0: md.textOf(resto),
        reflow: !righe || !!x.scan.reflow,
      };
    }
    return p;
  }

  /* dove dividere `it` (a fine parola o a capo) perché la prima parte non superi l'altezza `alta`: 0 = da nessuna parte */
  function dove(it, alta) {
    const testo = md.textOf(it.runs);
    for (let k = testo.length - 1; k > 0; k--) {
      if (!/\s/.test(testo[k]) || /\s/.test(testo[k - 1])) continue;
      if (md.computeLayout({ ...it, runs: taglia(it.runs, k)[0] }).h <= alta + 0.5) return k;
    }
    return 0;
  }

  /* divide i pezzi di testo al carattere k: [prima, dopo] */
  function taglia(runs, k) {
    const a = [],
      b = [];
    let n = 0;
    for (const r of runs) {
      const L = r.t.length;
      if (n + L <= k) a.push({ ...r });
      else if (n >= k) b.push({ ...r });
      else (a.push({ ...r, t: r.t.slice(0, k - n) }), b.push({ ...r, t: r.t.slice(k - n) }));
      n += L;
    }
    return [a, b];
  }

  // per le pagine aggiunte (flusso-pagine.js) e per il testo che torna su o scorre mentre scrivi (flusso-indietro.js)
  const aiuto = {
    testiDellaPagina,
    colonnaSotto,
    ripetuti,
    norma,
    cimaDi,
    eTitolo,
    dove,
    taglia,
    lampo,
    faiRisalire,
    spazioTra,
    scanIntatta,
    fatto,
    vivo: false,
    salita: 0,
    esito: null,
  };
  Object.assign(md, { faiScendere, togliOggetto, riposiziona, prendi: afferra, flusso: aiuto });
}
