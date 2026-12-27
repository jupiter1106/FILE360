import { DAY, MOD_PAG, categoria, contanti, eur, filtra, km, meseNome, nomeCat, pct, r2, territorio, umUguale, ym } from '../vendite.js';
/* Vendite: acquisti (fornitori, voci di spesa, rincari, scadenze da pagare), vendite e acquisti insieme, prodotti comprati e rivenduti */
/* ---------- acquisti: fornitori, voci di spesa, rincari, scadenze da pagare ---------- */
export function filtraAcq(D, f = {}) {
  return (D.acquisti || []).filter(x => (!f.da || x.t >= f.da) && (!f.a || x.t <= f.a) && (!f.fornitore || x.forn === f.fornitore));
}

export function analizzaAcquisti(D, filtro = {}, oggi = Date.now()) {
  const F = filtraAcq(D, filtro),
    B = {},
    pos = F.filter(f => f.segno > 0),
    neg = F.filter(f => f.segno < 0);
  B.spesa = r2(F.reduce((s, f) => s + f.imp, 0));
  B.iva = r2(F.reduce((s, f) => s + f.iva, 0));
  B.note = r2(-neg.reduce((s, f) => s + f.imp, 0));
  B.nFatture = pos.length;
  B.nNote = neg.length;
  B.media = pos.length ? r2(pos.reduce((s, f) => s + f.imp, 0) / pos.length) : 0;
  B.da = F[0]?.t || null;
  B.a = F[F.length - 1]?.t || null;
  const mesi = new Map();
  for (const f of F) {
    const k = ym(f.t),
      m = mesi.get(k) || { k, spesa: 0, iva: 0, n: 0 };
    m.spesa += f.imp;
    m.iva += f.iva;
    if (f.segno > 0) m.n++;
    mesi.set(k, m);
  }
  B.mesi = [...mesi.values()].sort((a, b) => (a.k < b.k ? -1 : 1)).map(m => ({ ...m, nome: meseNome(m.k), spesa: r2(m.spesa), iva: r2(m.iva) }));
  // fornitori
  const G = new Map();
  for (const f of F) {
    let g = G.get(f.forn);
    if (!g) {
      g = { ...D.fornitori.get(f.forn), spesa: 0, n: 0, note: 0, date: [], voci: new Map(), termini: [], modalita: new Map() };
      G.set(f.forn, g);
    }
    g.spesa += f.imp;
    if (f.segno > 0) {
      g.n++;
      g.date.push(f.t);
    } else g.note -= f.imp;
    for (const r of f.righe) {
      const v = g.voci.get(r.k) || { k: r.k, desc: r.desc, spesa: 0, qta: 0 };
      v.spesa += r.tot;
      v.qta += r.qta;
      g.voci.set(r.k, v);
    }
    for (const sc of f.scadenze) if (f.segno > 0 && sc.t && f.t) g.termini.push(Math.round((sc.t - f.t) / DAY));
    if (f.modalita && f.segno > 0) g.modalita.set(f.modalita, (g.modalita.get(f.modalita) || 0) + f.imp);
  }
  const tot = Math.max(
    1,
    [...G.values()].reduce((s, g) => s + Math.max(0, g.spesa), 0),
  );
  let acc = 0;
  B.fornitori = [...G.values()]
    .map(g => {
      const d = [...new Set(g.date)].sort((a, b) => a - b),
        gaps = d
          .slice(1)
          .map((t, i) => (t - d[i]) / DAY)
          .sort((a, b) => a - b);
      return {
        key: g.key,
        nome: g.nome,
        piva: g.piva,
        luogo: g.luogo,
        sede: g.sede,
        via: g.via,
        spesa: r2(g.spesa),
        n: g.n,
        note: r2(g.note),
        primo: d[0] || null,
        ultimo: d[d.length - 1] || null,
        ritmo: gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)]) : null,
        voci: [...g.voci.values()].sort((a, b) => b.spesa - a.spesa).map(v => ({ ...v, spesa: r2(v.spesa) })),
        termini: g.termini.length ? Math.round(g.termini.reduce((a, b) => a + b, 0) / g.termini.length) : null,
        modalita: [...g.modalita.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
        cliente: D.clienti.has(g.key),
      };
    })
    .sort((a, b) => b.spesa - a.spesa);
  for (const g of B.fornitori) {
    acc += Math.max(0, g.spesa);
    g.quota = Math.max(0, g.spesa) / tot;
    g.abc = acc / tot <= 0.8 + 1e-9 || g === B.fornitori[0] ? 'A' : acc / tot <= 0.95 ? 'B' : 'C';
  }
  B.nFornitori = B.fornitori.filter(g => g.n > 0).length;
  B.top = B.fornitori[0] || null;
  // voci di spesa (righe raggruppate come i prodotti venduti), con l'andamento del prezzo d'acquisto
  const V = new Map();
  // la voce è la descrizione (fornitori diversi hanno codici diversi per la stessa cosa); il prezzo è quello pagato davvero (importo / quantità)
  for (const f of F)
    for (const r of f.righe) {
      let v = V.get(r.kd);
      if (!v) {
        v = { k: r.kd, desc: r.desc, um: r.um, cat: categoria(r), spesa: 0, qta: 0, fornitori: new Set(), prezzi: [], date: [] };
        V.set(r.kd, v);
      }
      v.spesa += r.tot;
      v.qta += r.qta;
      v.fornitori.add(f.forn);
      if (f.segno > 0) {
        v.date.push(f.t);
        if (r.prezzo) v.prezzi.push([f.t, r.qta > 0 && r.tot > 0 ? r.tot / r.qta : r.prezzo, f.forn]);
      }
    }
  B.voci = [...V.values()]
    .map(v => {
      const pr = v.prezzi.sort((a, b) => a[0] - b[0]),
        q = Math.max(1, Math.floor(pr.length / 4)),
        m0 = pr.slice(0, q).reduce((s, x) => s + x[1], 0) / q,
        m1 = pr.slice(-q).reduce((s, x) => s + x[1], 0) / q;
      const dd = [...new Set(v.date)].sort((a, b) => a - b),
        gg = dd
          .slice(1)
          .map((t, i) => (t - dd[i]) / DAY)
          .sort((a, b) => a - b),
        ritmo = gg.length >= 2 ? Math.round(gg[Math.floor(gg.length / 2)]) : null;
      return {
        k: v.k,
        desc: v.desc,
        um: v.um,
        cat: v.cat,
        catNome: nomeCat[v.cat],
        spesa: r2(v.spesa),
        qta: r2(v.qta),
        volte: dd.length,
        ritmo,
        ultimo: dd[dd.length - 1] || null,
        prossimo: ritmo && dd.length ? dd[dd.length - 1] + ritmo * DAY : null,
        fornitori: v.fornitori.size,
        chiaviFornitori: [...v.fornitori],
        nomiFornitori: [...v.fornitori].map(k => D.fornitori.get(k)?.nome || k),
        prezzi: pr.map(x => [x[0], x[1]]),
        prezzoMedio: pr.length ? r2(pr.reduce((s, x) => s + x[1], 0) / pr.length) : null,
        variazione: pr.length >= 6 && m0 ? (m1 - m0) / m0 : null,
        primo: pr.length ? r2(m0) : null,
        ultimo: pr.length ? r2(m1) : null,
      };
    })
    .sort((a, b) => b.spesa - a.spesa);
  // dove sono i fornitori
  const reg = new Map(),
    est = new Map();
  let vicini = 0;
  const sede = D.me?.luogo;
  for (const g of B.fornitori) {
    const l = g.luogo || {};
    if (l.estero) {
      const e = est.get(l.naz) || { naz: l.naz, paese: l.paese, spesa: 0, n: 0 };
      e.spesa += g.spesa;
      e.n++;
      est.set(l.naz, e);
      continue;
    }
    if (l.regione) reg.set(l.regione, (reg.get(l.regione) || 0) + g.spesa);
    if (sede?.x != null && l.x != null) {
      g.km = Math.round(km(sede, l));
      if (g.km <= 50) vicini += Math.max(0, g.spesa);
    }
  }
  B.regioni = [...reg.entries()].map(([n, v]) => ({ n, spesa: r2(v) })).sort((a, b) => b.spesa - a.spesa);
  B.estero = [...est.values()].map(e => ({ ...e, spesa: r2(e.spesa) })).sort((a, b) => b.spesa - a.spesa);
  B.vicini = sede?.x != null ? vicini / tot : null;
  // pagamenti ai fornitori: termini medi e scadenze dei prossimi mesi (dalle fatture: non sappiamo se sono state pagate)
  let tg = 0,
    tw = 0;
  const fut = [30, 60, 90].map(d => ({ d, imp: 0, n: 0 }));
  for (const f of pos)
    for (const sc of f.scadenze) {
      if (sc.t && f.t) {
        tg += ((sc.t - f.t) / DAY) * f.imp;
        tw += f.imp;
      }
      const dd = (sc.t - oggi) / DAY;
      if (dd >= 0) {
        const b = fut.find(x => dd <= x.d);
        if (b) {
          b.imp += sc.imp;
          b.n++;
        }
      }
    }
  B.termini = tw ? Math.round(tg / tw) : null;
  B.futuro = fut.map(x => ({ ...x, imp: r2(x.imp) }));
  const md = new Map();
  for (const f of pos) md.set(f.modalita || '—', (md.get(f.modalita || '—') || 0) + f.imp);
  B.modalita = [...md.entries()].map(([k, v]) => ({ k, nome: MOD_PAG[k] || (k === '—' ? 'Non indicata' : k), spesa: r2(v) })).sort((a, b) => b.spesa - a.spesa);
  if (B.da && B.a && !filtro.da) B.crescita = crescita(F, B.a);
  // quante voci fanno l'80% della spesa; le voci importanti comprate da un solo fornitore
  {
    let a2 = 0,
      n = 0;
    const tv = B.voci.reduce((x, v) => x + Math.max(0, v.spesa), 0) || 1;
    for (const v of B.voci) {
      if (a2 / tv >= 0.8) break;
      a2 += Math.max(0, v.spesa);
      n++;
    }
    B.paretoVoci = { n80: n, su: B.voci.length };
  }
  B.unici = B.voci.filter(v => v.fornitori === 1 && v.volte >= 2 && v.spesa / tot >= 0.02).slice(0, 10);
  // territorio dei fornitori: la mappa usa lo stesso disegno dei clienti
  B.terr = territorio(B.fornitori, g => g.spesa, D.me?.luogo);
  // categorie di spesa, con gli ultimi 6 mesi confrontati con i 6 prima
  const fine = B.a || oggi,
    sei = 183 * DAY,
    CT = new Map();
  for (const f of F)
    for (const r of f.righe) {
      const k = categoria(r);
      let c = CT.get(k);
      if (!c) {
        c = { k, spesa: 0, ult: 0, prec: 0, voci: new Map(), fornitori: new Set(), mesi: new Map() };
        CT.set(k, c);
      }
      c.spesa += r.tot;
      c.fornitori.add(f.forn);
      const v = c.voci.get(r.kd) || { desc: r.desc, spesa: 0 };
      v.spesa += r.tot;
      c.voci.set(r.kd, v);
      if (f.t > fine - sei) c.ult += r.tot;
      else if (f.t > fine - 2 * sei) c.prec += r.tot;
      c.mesi.set(ym(f.t), (c.mesi.get(ym(f.t)) || 0) + r.tot);
    }
  const lungo = F.length > 0 && fine - F[0].t >= 2 * sei - 15 * DAY;
  B.categorie = [...CT.values()]
    .map(c => ({
      k: c.k,
      nome: nomeCat[c.k],
      spesa: r2(c.spesa),
      quota: Math.max(0, c.spesa) / tot,
      fornitori: c.fornitori.size,
      nomiFornitori: [...c.fornitori].map(k => D.fornitori.get(k)?.nome || k),
      voci: [...c.voci.values()]
        .sort((a, b) => b.spesa - a.spesa)
        .slice(0, 4)
        .map(v => ({ desc: v.desc, spesa: r2(v.spesa) })),
      var6: lungo && c.prec > 0 ? (c.ult - c.prec) / c.prec : null,
      ult6: r2(c.ult),
      prec6: r2(c.prec),
      mesi: B.mesi.map(m => [Date.parse(m.k + '-01'), r2(c.mesi.get(m.k) || 0)]),
    }))
    .filter(c => c.spesa > 0)
    .sort((a, b) => b.spesa - a.spesa);
  // stessa voce da più fornitori a prezzi diversi: quanto si sarebbe speso comprando tutto al prezzo medio del più conveniente
  const CP = new Map();
  for (const f of pos)
    for (const r of f.righe) {
      if (!(r.qta > 0) || !(r.tot > 0)) continue;
      let g = CP.get(r.kd);
      if (!g) {
        g = { desc: r.desc, um: r.um, per: new Map() };
        CP.set(r.kd, g);
      }
      if (!umUguale(g.um, r.um)) continue;
      const x = g.per.get(f.forn) || { forn: f.forn, qta: 0, spesa: 0, t: 0, ultimo: 0, n: 0 };
      x.qta += r.qta;
      x.spesa += r.tot;
      x.n++;
      if (f.t >= x.t) {
        x.t = f.t;
        x.ultimo = r.tot / r.qta;
      }
      g.per.set(f.forn, x);
    }
  B.confronti = [...CP.values()]
    .filter(g => g.per.size >= 2)
    .map(g => {
      const l = [...g.per.values()]
        .map(x => ({
          forn: x.forn,
          nome: D.fornitori.get(x.forn)?.nome || x.forn,
          qta: r2(x.qta),
          n: x.n,
          prezzo: r2(x.spesa / x.qta),
          ultimo: r2(x.ultimo),
          quando: x.t,
        }))
        .sort((a, b) => a.prezzo - b.prezzo);
      const best = l[0];
      return {
        desc: g.desc,
        um: g.um,
        fornitori: l,
        best,
        risparmio: r2(l.slice(1).reduce((a2, x) => a2 + x.qta * (x.prezzo - best.prezzo), 0)),
        scarto: best.prezzo ? (l[l.length - 1].prezzo - best.prezzo) / best.prezzo : 0,
      };
    })
    .filter(g => g.risparmio >= 1 && g.scarto >= 0.02)
    .sort((a, b) => b.risparmio - a.risparmio);
  B.risparmio = r2(B.confronti.reduce((a2, g) => a2 + g.risparmio, 0));
  // ritenute d'acconto trattenute ai professionisti e agli agenti: le versa l'azienda con l'F24
  const RT = new Map(),
    RF = new Map();
  let rtTot = 0,
    rtN = 0;
  for (const f of F)
    if (f.rit) {
      rtTot += f.rit;
      if (f.segno > 0) rtN++;
      RT.set(ym(f.t), (RT.get(ym(f.t)) || 0) + f.rit);
      RF.set(f.forn, (RF.get(f.forn) || 0) + f.rit);
    }
  B.ritenute =
    rtTot > 0
      ? {
          tot: r2(rtTot),
          n: rtN,
          mesi: [...RT.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => ({ k, nome: meseNome(k), imp: r2(v) })),
          fornitori: [...RF.entries()].map(([k, v]) => ({ key: k, nome: D.fornitori.get(k)?.nome || k, imp: r2(v) })).sort((a, b) => b.imp - a.imp),
        }
      : null;
  B.contanti = contanti(pos, f => f.fornNome);
  return B;
}

// vendite e acquisti insieme: mese per mese, cassa prevista, IVA stimata per trimestre. Si confrontano TUTTE le vendite
// del periodo con tutti gli acquisti (i filtri su clienti, territorio e prodotti valgono solo per le schede delle vendite)
export function unisci(A, D, filtro = {}, oggi = Date.now()) {
  const B = A.acq,
    per = { da: filtro.da, a: filtro.a },
    Vp = filtra(D, per),
    Ap = filtraAcq(D, per),
    M = new Map();
  const mese = k => M.get(k) || (M.set(k, { k, vendite: 0, acquisti: 0 }), M.get(k));
  for (const f of Vp) mese(ym(f.t)).vendite += f.imp;
  for (const f of Ap) mese(ym(f.t)).acquisti += f.imp;
  A.confronto = [...M.values()]
    .sort((a, b) => (a.k < b.k ? -1 : 1))
    .map(x => ({ k: x.k, nome: meseNome(x.k), vendite: r2(x.vendite), acquisti: r2(x.acquisti), saldo: r2(x.vendite - x.acquisti) }));
  A.vendite = r2(Vp.reduce((s, f) => s + f.imp, 0));
  A.saldo = r2(A.vendite - B.spesa);
  // cassa dei prossimi 30, 60 e 90 giorni: incassi attesi dai clienti e pagamenti attesi ai fornitori
  const fasce = lista => {
    const o = [30, 60, 90].map(d => ({ d, imp: 0 }));
    for (const f of lista)
      if (f.segno > 0)
        for (const sc of f.scadenze) {
          const dd = (sc.t - oggi) / DAY;
          if (dd >= 0) {
            const b = o.find(x => dd <= x.d);
            if (b) b.imp += sc.imp;
          }
        }
    return o;
  };
  const E = fasce(Vp),
    U = fasce(Ap);
  A.cassa = E.map((e, i) => ({ d: e.d, entrate: r2(e.imp), uscite: r2(U[i].imp), saldo: r2(e.imp - U[i].imp) }));
  // IVA per trimestre: delle vendite (a debito) meno quella degli acquisti (a credito). È una stima: non conosce la
  // detraibilità, la scissione dei pagamenti, l'inversione contabile, gli acconti né i crediti precedenti
  const T = new Map(),
    tri = t => {
      const d = new Date(t);
      return `${d.getFullYear()}-T${Math.floor(d.getMonth() / 3) + 1}`;
    };
  const q = k => T.get(k) || (T.set(k, { k, debito: 0, credito: 0 }), T.get(k));
  for (const f of Vp) q(tri(f.t)).debito += f.iva;
  for (const f of Ap) q(tri(f.t)).credito += f.iva;
  A.margini = margini(Vp, Ap, D);
  A.ivaTrim = [...T.values()]
    .sort((a, b) => (a.k < b.k ? -1 : 1))
    .map(x => ({
      k: x.k,
      nome: `${x.k.slice(6)}° trimestre ${x.k.slice(0, 4)}`,
      debito: r2(x.debito),
      credito: r2(x.credito),
      saldo: r2(x.debito - x.credito),
    }));
}

/* prodotti comprati e rivenduti: la stessa descrizione (o lo stesso codice articolo) nelle vendite e negli acquisti, con la
     stessa unità di misura. Prezzo medio pagato e incassato (importo / quantità), margine e andamento dei due prezzi. */
function margini(Vp, Ap, D) {
  const agg = lista => {
    const M = new Map();
    for (const f of lista)
      if (f.segno > 0)
        for (const r of f.righe) {
          if (!(r.qta > 0) || !(r.tot > 0)) continue;
          const x = M.get(r.kd) || { kd: r.kd, k: r.k, desc: r.desc, um: r.um, qta: 0, tot: 0, pr: [], chi: new Set() };
          x.qta += r.qta;
          x.tot += r.tot;
          x.pr.push([f.t, r.tot / r.qta]);
          x.chi.add(f.forn || f.cli);
          M.set(r.kd, x);
        }
    return M;
  };
  const tend = pr => {
    pr.sort((a, b) => a[0] - b[0]);
    if (pr.length < 6) return null;
    const q = Math.max(1, Math.floor(pr.length / 4)),
      m0 = pr.slice(0, q).reduce((s, x) => s + x[1], 0) / q,
      m1 = pr.slice(-q).reduce((s, x) => s + x[1], 0) / q;
    return m0 ? (m1 - m0) / m0 : null;
  };
  const Vm = agg(Vp),
    Am = agg(Ap),
    perCod = new Map([...Am.values()].filter(x => x.k.startsWith('c:')).map(x => [x.k, x])),
    out = [];
  for (const v of Vm.values()) {
    const a = Am.get(v.kd) || (v.k.startsWith('c:') ? perCod.get(v.k) : null);
    if (!a || !umUguale(v.um, a.um)) continue;
    const pv = v.tot / v.qta,
      pa = a.tot / a.qta;
    out.push({
      desc: v.desc,
      um: v.um || a.um,
      pv: r2(pv),
      pa: r2(pa),
      margine: (pv - pa) / pv,
      ricarico: pa ? (pv - pa) / pa : null,
      qtaV: r2(v.qta),
      qtaA: r2(a.qta),
      vendite: r2(v.tot),
      acquisti: r2(a.tot),
      utile: r2(v.qta * (pv - pa)),
      varV: tend(v.pr),
      varA: tend(a.pr),
      fornitori: [...a.chi].map(k => D.fornitori.get(k)?.nome || k),
      clienti: v.chi.size,
    });
  }
  return out.sort((a, b) => b.vendite - a.vendite);
}

export function scoperteAcquisti(A, D) {
  const B = A.acq,
    S = [],
    add = (tipo, peso, titolo, testo, azione = null, rif = null) => S.push({ tipo, peso, titolo, testo, azione, rif });
  if (!B?.fornitori.length) return S;
  const g = B.top;
  if (g && B.fornitori.length >= 3 && g.quota >= 0.35)
    add(
      'rischio',
      80 + g.quota * 10,
      `${pct(g.quota)} degli acquisti da ${g.nome}`,
      `Dipendi molto da un solo fornitore: se aumenta i prezzi o ritarda le consegne, l'effetto è diretto. ${B.fornitori[1] ? `Il secondo, ${B.fornitori[1].nome}, vale ${pct(B.fornitori[1].quota)}.` : ''} ` +
        `Valuta un'alternativa per le voci principali.`,
      'Vedi i fornitori',
      { tab: 'fornitori' },
    );
  const rv = B.voci.filter(v => v.variazione != null && v.variazione >= 0.05).sort((a, b) => b.variazione * b.spesa - a.variazione * a.spesa)[0];
  if (rv)
    add(
      'rischio',
      72,
      `${rv.desc}: prezzo d'acquisto +${pct(rv.variazione)}`,
      `Da ${eur(rv.primo)} a ${eur(rv.ultimo)} di media (${rv.nomiFornitori.slice(0, 2).join(', ')}). ${A.prodotti?.length ? 'Controlla che i prezzi di vendita abbiano seguito l’aumento.' : ''}`,
      'Vedi le voci di spesa',
      { tab: 'fornitori' },
    );
  if (A.vendite > 0)
    add(
      A.saldo >= 0 ? 'info' : 'rischio',
      66,
      `Vendite meno acquisti: ${eur(A.saldo)}`,
      `${eur(A.vendite)} di vendite e ${eur(B.spesa)} di acquisti nel periodo (imponibili): gli acquisti valgono ${pct(B.spesa / A.vendite)} ` +
        `delle vendite. Non è l'utile: mancano personale, affitti e le spese senza fattura.`,
      'Vedi l’andamento',
      { tab: 'tempo' },
    );
  if (A.crescita?.var != null && B.crescita?.var != null && B.crescita.var - A.crescita.var > 0.05)
    add(
      'rischio',
      70,
      `Gli acquisti crescono più delle vendite`,
      `Negli ultimi 12 mesi acquisti ${B.crescita.var >= 0 ? '+' : '−'}${pct(Math.abs(B.crescita.var))}, vendite ${A.crescita.var >= 0 ? '+' : '−'}${pct(Math.abs(A.crescita.var))}.`,
      'Vedi l’andamento',
      { tab: 'tempo' },
    );
  const c30 = A.cassa?.[0];
  if (c30 && (c30.entrate || c30.uscite))
    add(
      c30.saldo < 0 ? 'rischio' : 'incassi',
      c30.saldo < 0 ? 78 : 40,
      `Prossimi 30 giorni: ${c30.saldo < 0 ? 'più pagamenti che incassi' : 'incassi sopra i pagamenti'}`,
      `Incassi attesi ${eur(c30.entrate)}, pagamenti attesi ${eur(c30.uscite)} (dalle scadenze in fattura; non sappiamo quali sono già stati saldati).`,
      'Vedi incassi e pagamenti',
      { tab: 'incassi' },
    );
  const anche = B.fornitori.filter(x => x.cliente);
  if (anche.length)
    add(
      'info',
      44,
      `${anche.length} ${anche.length === 1 ? 'fornitore è anche cliente' : 'fornitori sono anche clienti'}`,
      `${anche
        .slice(0, 3)
        .map(x => x.nome)
        .join(
          ', ',
        )}: a ${anche.length === 1 ? 'lui' : 'loro'} vendi e da ${anche.length === 1 ? 'lui' : 'loro'} compri. Un rapporto da guardare nel suo insieme (compensazioni, sconti reciproci).`,
      'Vedi i fornitori',
      { tab: 'fornitori' },
    );
  const cf = B.confronti?.[0];
  if (cf && B.risparmio >= Math.max(100, B.spesa * 0.005))
    add(
      'azione',
      79,
      `Fino a ${eur(B.risparmio)} spendendo come con il fornitore più conveniente`,
      `${cf.desc}: da ${cf.best.nome} ${eur(cf.best.prezzo)}${cf.um ? '/' + cf.um : ''}, da ${cf.fornitori[cf.fornitori.length - 1].nome} ${eur(cf.fornitori[cf.fornitori.length - 1].prezzo)} (+${pct(cf.scarto)}).${B.confronti.length > 1 ? ` Altre ${B.confronti.length - 1} voci comprate da più fornitori a prezzi diversi.` : ''} ` +
        `Confronta anche qualità, consegne e condizioni.`,
      'Vedi cosa compri',
      { tab: 'acquisti' },
    );
  const un = B.unici?.[0];
  if (un && un.spesa / Math.max(1, B.spesa) >= 0.08)
    add(
      'rischio',
      60,
      `${un.desc}: un solo fornitore`,
      `${pct(un.spesa / B.spesa)} degli acquisti (${eur(un.spesa)}) solo da ${un.nomiFornitori[0]}. Se si ferma, si ferma anche questa voce: un'alternativa già provata riduce il rischio.`,
      'Vedi cosa compri',
      { tab: 'acquisti' },
    );
  const sq = (A.margini || [])
    .filter(m => m.varA != null && (m.varV ?? 0) < m.varA - 0.04)
    .sort((a, b) => (b.varA - (b.varV ?? 0)) * b.vendite - (a.varA - (a.varV ?? 0)) * a.vendite)[0];
  if (sq)
    add(
      'rischio',
      77,
      `${sq.desc}: il margine si stringe`,
      `Il prezzo d'acquisto è ${sq.varA >= 0 ? 'salito' : 'sceso'} del ${pct(Math.abs(sq.varA))}, quello di vendita ${sq.varV == null ? 'non è cambiato abbastanza da misurarlo' : `${sq.varV >= 0 ? 'salito' : 'sceso'} del ${pct(Math.abs(sq.varV))}`}. Oggi compri a ${eur(sq.pa)} e vendi a ${eur(sq.pv)} di media (margine ${pct(sq.margine)}).`,
      'Vedi i margini',
      { tab: 'acquisti' },
    );
  else if (A.margini?.length) {
    const m = A.margini[0];
    add(
      'info',
      46,
      `${A.margini.length} ${A.margini.length === 1 ? 'prodotto comprato e rivenduto' : 'prodotti comprati e rivenduti'}`,
      `${m.desc}: compri a ${eur(m.pa)}, vendi a ${eur(m.pv)} (margine ${pct(m.margine)}, ${eur(m.utile)} sul periodo).`,
      'Vedi i margini',
      { tab: 'acquisti' },
    );
  }
  if (B.ritenute)
    add(
      'azione',
      63,
      `Ritenute d'acconto da versare: ${eur(B.ritenute.tot)}`,
      `Trattenute nelle ${B.ritenute.n} fatture di ${B.ritenute.fornitori
        .slice(0, 2)
        .map(x => x.nome)
        .join(', ')}${B.ritenute.fornitori.length > 2 ? ' e altri' : ''}. Le versa l'azienda con l'F24 entro il 16 del mese dopo il pagamento.`,
      'Vedi le ritenute',
      { tab: 'acquisti' },
    );
  const cr = (B.categorie || []).filter(c => c.var6 != null && c.var6 >= 0.15 && c.quota >= 0.05).sort((a, b) => b.var6 * b.spesa - a.var6 * a.spesa)[0];
  if (cr)
    add(
      'rischio',
      61,
      `${cr.nome}: +${pct(cr.var6)} negli ultimi 6 mesi`,
      `${eur(cr.ult6)} contro ${eur(cr.prec6)} dei 6 mesi prima (${cr.nomiFornitori.slice(0, 2).join(', ')}).`,
      'Vedi cosa compri',
      { tab: 'acquisti' },
    );
  if (B.contanti?.soglia.length)
    add(
      'rischio',
      84,
      `${B.contanti.soglia.length} ${B.contanti.soglia.length === 1 ? 'acquisto pagato' : 'acquisti pagati'} in contanti da 5.000 € in su`,
      `${B.contanti.soglia
        .slice(0, 2)
        .map(x => `${x.nome} ${eur(x.imp)}`)
        .join(', ')}. Fra soggetti diversi il contante è ammesso solo sotto 5.000 € (d.lgs. 231/2007): verifica come è stato pagato davvero.`,
      'Vedi i pagamenti',
      { tab: 'incassi' },
    );
  if (B.termini != null && A.pagamenti?.termini != null && A.pagamenti.termini - B.termini >= 15)
    add(
      'incassi',
      62,
      `Paghi in ${B.termini} giorni, incassi in ${A.pagamenti.termini}`,
      `I clienti pagano mediamente ${A.pagamenti.termini - B.termini} giorni dopo di quanto paghi i fornitori: la differenza va finanziata con la cassa.`,
      'Vedi incassi e pagamenti',
      { tab: 'incassi' },
    );
  return S;
}

export function previsione(mesi) {
  if (mesi.length < 12) return null;
  const v = mesi.map(m => m.fatt),
    n = v.length,
    xs = v.map((_, i) => i),
    mx = (n - 1) / 2,
    my = v.reduce((a, b) => a + b, 0) / n;
  const b = xs.reduce((s, x, i) => s + (x - mx) * (v[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0),
    a = my - b * mx;
  const idx = Array(12)
    .fill(0)
    .map(() => []);
  mesi.forEach((m, i) => idx[+m.k.slice(5) - 1].push(v[i] / Math.max(1, a + b * i)));
  const si = idx.map(l => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : 1));
  const res = v.map((y, i) => y - (a + b * i) * si[+mesi[i].k.slice(5) - 1]),
    sd = Math.sqrt(res.reduce((s, x) => s + x * x, 0) / Math.max(1, n - 2));
  const last = mesi[n - 1].k;
  let [Y, M] = last.split('-').map(Number);
  const out = [];
  for (let h = 1; h <= 3; h++) {
    M++;
    if (M > 12) {
      M = 1;
      Y++;
    }
    const k = `${Y}-${String(M).padStart(2, '0')}`,
      val = Math.max(0, (a + b * (n - 1 + h)) * si[M - 1]);
    out.push({ k, nome: meseNome(k), val: r2(val), lo: r2(Math.max(0, val - 1.28 * sd)), hi: r2(val + 1.28 * sd) });
  }
  return { mesi: out, tendenza: b, base: my };
}

export function crescita(F, fine) {
  const anno = 365 * DAY,
    a1 = F.filter(f => f.t > fine - anno),
    a0 = F.filter(f => f.t <= fine - anno && f.t > fine - 2 * anno);
  if (!a0.length || (F[0]?.t || fine) > fine - 2 * anno + 30 * DAY) return null;
  const s1 = a1.reduce((s, f) => s + f.imp, 0),
    s0 = a0.reduce((s, f) => s + f.imp, 0);
  return { ultimi12: r2(s1), precedenti12: r2(s0), var: s0 ? (s1 - s0) / s0 : null };
}
