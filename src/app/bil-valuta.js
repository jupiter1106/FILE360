import { BilAnalisi } from './bil-analisi.js';
import { AnalisiDati } from './bilancio-kit.js';
/* Analisi di bilancio: valutazione e informazioni sugli indici */
/* =====================================================================
   Analisi di bilancio — la valutazione (DeltaFinance: dcf_resilient, dcf_sensitivity, dcf_montecarlo,
   multi_valuation, asset_based_valuation, valuation_precision, apv_rim, value_creation_bridge, reverse_dcf).
   Dati di mercato: settori Damodaran Europa e tasso BTP (analisi-dati.js); tutto il resto dal bilancio.
   ===================================================================== */
export const BilValuta = (() => {
  const { fin, div, clamp, median } = BilAnalisi.util;

  /* ---------- settore: dal codice ATECO al settore Damodaran (DeltaFinance ateco_mapping) ---------- */
  const SEZ = {
    A: 'Farming/Agriculture',
    B: 'Metals & Mining',
    C: 'Machinery',
    D: 'Power',
    E: 'Utility (Water)',
    F: 'Engineering/Construction',
    G: 'Retail (General)',
    H: 'Transportation',
    I: 'Restaurant/Dining',
    J: 'Information Services',
    K: 'Bank (Money Center)',
    L: 'Real Estate (Operations & Services)',
    M: 'Business & Consumer Services',
    N: 'Business & Consumer Services',
    O: 'Business & Consumer Services',
    P: 'Education',
    Q: 'Hospitals/Healthcare Facilities',
    R: 'Recreation',
    S: 'Business & Consumer Services',
  };
  const MARKET = 'Total Market (without financials)';
  function settoreDa(ateco) {
    if (!ateco) return null;
    const s = String(ateco).trim().toUpperCase();
    if (/^[A-S]$/.test(s)) return SEZ[s] || null;
    const d = s.replace(/\D/g, '');
    if (d.length < 2) return 'Diversified';
    return AnalisiDati.cat[d.slice(0, 4)] || AnalisiDati.div[d.slice(0, 2)] || 'Diversified';
  }
  function settore(name) {
    const r = AnalisiDati.settori[name] || AnalisiDati.settori[MARKET];
    const key = AnalisiDati.settori[name] ? name : MARKET;
    return { key, nome: r[0], imprese: r[1], beta: r[2], de: r[3], aliquota: r[4], ke: r[5], wacc: r[6], evEbitda: r[7], evEbit: r[8] };
  }
  const settori = () =>
    Object.keys(AnalisiDati.settori)
      .map(settore)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'it'));

  /* ---------- società patrimoniali (asset-heavy) e sconti di mercato ---------- */
  const HEAVY = {
    '55': 1.3,
    '68': 1.4,
    '35': 1.1,
    '36': 1.1,
    '37': 1.1,
    '41': 1.1,
    '42': 1.1,
    '43': 1.1,
    '49': 1.05,
    '50': 1.05,
    '51': 1.05,
    '52': 1.05,
    '53': 1.05,
    '77': 1.15,
    '24': 1.05,
    '23': 1.1,
    '20': 1.05,
    '19': 1.05,
  };
  const div2 = ateco =>
    String(ateco || '')
      .replace(/\D/g, '')
      .slice(0, 2);
  const isHeavy = ateco => div2(ateco) in HEAVY;
  const dlom = rev => {
    const r = rev || 0;
    return r < 2e6 ? 0.35 : r < 10e6 ? 0.3 : r < 50e6 ? 0.25 : 0.2;
  };
  const dloc = stake => {
    const s = stake ?? 0;
    return s >= 50 ? 0 : s >= 33.4 ? 0.15 : s >= 10 ? 0.22 : 0.28;
  };

  /* ---------- parametri della valutazione (tutti modificabili) ---------- */
  function parametri(Rs, ateco, over = {}) {
    const last = Rs[Rs.length - 1],
      prev = Rs[Rs.length - 2];
    const sKey = over.settore || settoreDa(ateco) || MARKET;
    const S = settore(sKey);
    // costo del debito: quello effettivo dell'azienda (oneri finanziari su debito medio), entro limiti ragionevoli
    const debtAvg = prev ? (last.debFin + last.debSoci + prev.debFin + prev.debSoci) / 2 : last.debFin + last.debSoci;
    const kdImpl = debtAvg > 10000 && last.oneriFin > 0 ? last.oneriFin / debtAvg : null;
    const kdOk = kdImpl != null && kdImpl >= 0.015 && kdImpl <= 0.15;
    const gross = last.debFin + last.debSoci,
      eq = last.pn;
    const dr = gross + eq > 0 && gross >= 0 ? clamp(gross / (gross + Math.max(eq, 0)), 0.05, 0.8) : 0.3;
    const p = {
      settore: S.key,
      beta: S.beta,
      rf: AnalisiDati.rf.btp10,
      erp: 0.0669,
      kd: kdOk ? clamp(kdImpl, 0.025, 0.12) : 0.05,
      tax: 0.2781,
      debtRatio: dr,
      g: 0.015,
      sectorMargin: 0.12,
      sectorGrowth: 0.03,
      sizePremium: null,
      alpha: null,
      stake: 100,
      prezzo: null,
      normalizza: false,
      iva: true,
    };
    const fonti = {
      rf: AnalisiDati.rf.fonte,
      erp: 'Premio per il rischio azionario per l’Italia (Damodaran): 6,69%',
      beta: `Beta senza debito del settore «${S.nome}» (${S.imprese} imprese europee, Damodaran)`,
      kd: kdOk ? 'Costo effettivo del debito dell’azienda (oneri finanziari su debito medio)' : 'Costo del debito standard per le PMI: 5%',
      tax: 'IRES più IRAP: 27,81%',
      debtRatio: 'Struttura del debito dal bilancio (debito / debito + patrimonio)',
      sectorMargin: 'Margine EBITDA di settore: 12% se non lo imposti (dato di riferimento generico)',
      sectorGrowth: 'Crescita di settore: 3% se non la imposti',
      g: 'Crescita perpetua 1,5%',
    };
    for (const [k, v] of Object.entries(over))
      if (v != null && v !== '' && k in p && k !== 'settore') {
        p[k] = v;
        if (fonti[k]) fonti[k] = 'Impostato da te';
      }
    return { p, fonti, S };
  }

  /* ---------- DCF «resiliente» (DeltaFinance dcf_resilient_service) ---------- */
  function qualita(H) {
    if (H.length < 2) return { q: 'not_available', score: 0, reasons: ['Storico insufficiente: servono almeno due esercizi.'] };
    const reasons = [];
    let score = 100;
    const eb = H.map(h => h.ebitda),
      rv = H.map(h => h.rev);
    const neg = eb.filter(e => e < 0).length;
    if (neg >= eb.length / 2)
      return { q: 'turnaround', score: Math.max(20, 50 - 10 * neg), reasons: [`EBITDA negativo in ${neg} esercizi su ${eb.length} (fase di risanamento).`] };
    if (neg) {
      reasons.push(`EBITDA negativo in ${neg} esercizi su ${eb.length}.`);
      score -= 20 * neg;
    }
    const gr = [];
    for (let i = 1; i < rv.length; i++) if (rv[i - 1]) gr.push((rv[i] - rv[i - 1]) / Math.abs(rv[i - 1]));
    if (gr.some(g => g < -0.1)) {
      reasons.push('Ricavi in calo significativo in almeno un esercizio.');
      score -= 15;
    }
    if (gr.length && Math.max(...gr) - Math.min(...gr) > 0.5) {
      reasons.push('Ricavi molto variabili: la crescita storica è poco affidabile.');
      score -= 10;
    }
    if (rv.every(r => r > 0)) {
      const m = eb.map((e, i) => e / rv[i]);
      if (Math.max(...m) - Math.min(...m) > 0.1) {
        reasons.push('Margine EBITDA variabile (oltre 10 punti): redditività futura incerta.');
        score -= 10;
      }
    }
    score = clamp(score, 0, 100);
    return score >= 75
      ? { q: 'high', score, reasons: reasons.length ? reasons : ['Storico stabile, EBITDA positivo, crescita prevedibile.'] }
      : { q: 'medium', score, reasons };
  }
  const sigmoid = (a, b, n) => {
    if (n <= 1) return [b];
    const f = t => 1 / (1 + Math.exp(-4 * (t - 0.5)));
    const lo = f(1 / n),
      hi = f(1);
    return Array.from({ length: n }, (_, i) => a + (b - a) * ((f((i + 1) / n) - lo) / (hi - lo || 1)));
  };

  function dcf(Rs, P, pfnAdj, opts = {}) {
    if (Rs.length < 2)
      return {
        error: 'Per il DCF servono almeno due esercizi: carica anche il bilancio dell’anno precedente (o uno che lo riporti).',
        quality: 'not_available',
      };
    // ammortamenti (costo non monetario, si risommano) e altri costi sotto il MOL (svalutazione crediti, accantonamenti: costi ricorrenti)
    const H = Rs.map(R => ({
      year: R.year,
      rev: R.ricavi,
      ebitda: opts.ebitdaAdj?.[R.year] ?? R.ebitda,
      ebit: R.ebit,
      dep: R.amm + R.svalImm,
      other: R.svalCrediti + R.accantonamenti,
      nwc: R.crClienti + R.rimanenze - R.debFornitori,
      fixed: R.immImm + R.immMat,
      gross: R.amm + R.svalImm,
    }));
    let { q, score, reasons } = qualita(H);
    reasons = [...reasons];
    const depR = median(H.filter(h => h.rev > 0 && h.dep > 0).map(h => h.dep / h.rev));
    const dep = depR != null ? clamp(depR, 0.005, 0.2) : 0.04;
    const other = clamp(median(H.filter(h => h.rev > 0).map(h => h.other / h.rev)) ?? 0, 0, 0.1);
    const nwcR = median(H.filter(h => h.rev > 0).map(h => h.nwc / h.rev));
    const nwc = nwcR != null ? clamp(nwcR, -0.3, 0.6) : 0.1;
    const cx = [];
    for (let i = 1; i < H.length; i++) {
      const rv = H[i].rev;
      if (rv > 0 && H[i - 1].fixed && H[i].fixed) {
        const c = H[i].fixed - H[i - 1].fixed + H[i].gross;
        if (c >= 0) cx.push(c / rv);
      }
    }
    const capR = median(cx);
    const capex = capR != null ? clamp(capR, 0.005, 0.25) : Math.max(dep, 0.04);
    if (depR != null || capR != null || nwcR != null)
      reasons.push(
        `Flussi tarati sui dati: ammortamenti ${pctS(dep)} dei ricavi, investimenti ${pctS(capex)}, circolante ${pctS(nwc)} (dallo storico, non da costanti generiche).`,
      );
    const { rf, erp, kd, tax, debtRatio: dr, g, beta } = P;
    const lastRev = H[H.length - 1].rev;
    const size = P.sizePremium ?? (lastRev < 10e6 ? 0.03 : lastRev < 50e6 ? 0.02 : lastRev < 250e6 ? 0.01 : 0.005);
    let alpha = P.alpha ?? (q === 'medium' ? 0.015 : q === 'turnaround' ? 0.025 : 0);
    if (P.alpha == null && alpha)
      reasons.push(`Rischio specifico +${pctS(alpha)} per ${q === 'medium' ? 'l’incertezza dello storico' : 'il risanamento in corso'}.`);
    const sectM = P.sectorMargin,
      sectG = P.sectorGrowth;
    let scenario = 'DCF classico (crescita storica)',
      target = null,
      forecast = [];
    if (q === 'high' || q === 'medium') {
      const n = H.length - 1;
      let cagr = H[0].rev > 0 && lastRev > 0 ? Math.pow(lastRev / H[0].rev, 1 / n) - 1 : sectG;
      const cap = Math.min(sectG * 2 + 0.05, 0.25);
      if (cagr > cap) {
        reasons.push(`Crescita storica ${pctS(cagr)} limitata a ${pctS(cap)} per realismo (il doppio di quella di settore più 5 punti).`);
        cagr = cap;
      }
      if (cagr < -0.05) {
        reasons.push(`Crescita storica ${pctS(cagr)} (in calo): considerata −5%.`);
        cagr = -0.05;
      }
      const pos = H.filter(h => h.ebitda > 0 && h.rev > 0);
      let m;
      if (pos.length && q === 'high') m = pos.reduce((s, h) => s + h.ebitda / h.rev, 0) / pos.length;
      else if (pos.length) {
        m = (0.5 * pos.reduce((s, h) => s + h.ebitda / h.rev, 0)) / pos.length + 0.5 * sectM;
        scenario = 'DCF misto (storico e settore)';
      } else m = sectM;
      const mCap = sectM + 0.1;
      if (m > mCap) {
        reasons.push(`Margine EBITDA medio ${pctS(m)} limitato a ${pctS(mCap)} (settore più 10 punti): i margini eccezionali tendono a normalizzarsi.`);
        m = mCap;
      }
      let rev = lastRev;
      for (let i = 0; i < 5; i++) {
        const w = 1 - (i / 4) * 0.5;
        const gr = w * cagr + (1 - w) * sectG,
          mg = w * m + (1 - w) * sectM;
        rev *= 1 + gr;
        forecast.push({ rev, margin: mg, ebitda: rev * mg, growth: gr });
      }
      if (cagr !== sectG || Math.abs(m - sectM) > 0.02)
        reasons.push(
          `Ritorno verso la media: le previsioni passano gradualmente dallo storico (crescita ${pctS(cagr)}, margine ${pctS(m)}) ` +
            `al settore (crescita ${pctS(sectG)}, margine ${pctS(sectM)}) in cinque anni.`,
        );
    } else if (q === 'turnaround') {
      scenario = 'DCF di risanamento (margine che converge al settore)';
      target = sectM;
      const base = lastRev > 0 ? lastRev : H.reduce((s, h) => s + Math.abs(h.rev), 0) / H.length;
      const m0 = Math.max(base > 0 ? H[H.length - 1].ebitda / base : -0.3, -0.3);
      const path = sigmoid(m0, sectM, 5);
      let rev = base;
      for (let i = 0; i < 5; i++) {
        rev *= 1 + sectG;
        forecast.push({ rev, margin: path[i], ebitda: rev * path[i], growth: sectG });
      }
    } else return { error: 'Storico insufficiente per il DCF.', quality: q };
    const de = dr < 1 ? dr / (1 - dr) : 1;
    const betaL = beta * (1 + (1 - tax) * de);
    const ke = rf + betaL * erp + size + alpha;
    const kdPost = kd * (1 - tax);
    const wacc = ke * (1 - dr) + kdPost * dr;
    let sumPv = 0,
      prevRev = lastRev;
    const rows = [];
    const y0 = Rs[Rs.length - 1].year;
    forecast.forEach((f, i) => {
      const d = f.rev * dep,
        o = f.rev * other,
        ebit = f.ebitda - d - o,
        nopat = ebit * (1 - tax),
        dNwc = nwc * (f.rev - prevRev),
        cap = f.rev * capex;
      const fcff = nopat + d - dNwc - cap,
        pvf = 1 / Math.pow(1 + wacc, i + 1);
      sumPv += fcff * pvf;
      prevRev = f.rev;
      rows.push({
        year: y0 + i + 1,
        rev: f.rev,
        margin: f.margin,
        ebitda: f.ebitda,
        dep: d,
        other: o,
        ebit,
        nopat,
        dNwc,
        capex: cap,
        fcff,
        pvf,
        pv: fcff * pvf,
      });
    });
    const floors = [];
    const lr = rows[rows.length - 1];
    const tvRaw = lr.ebit * (1 - tax) - Math.max(nwc, 0) * lr.rev * g;
    const tvF = Math.max(tvRaw, 0);
    if (tvRaw < 0) floors.push('Flusso terminale negativo: considerato nullo.');
    const tv = wacc > g ? (tvF * (1 + g)) / (wacc - g) : 0;
    const pvTv = tv / Math.pow(1 + wacc, rows.length);
    if (sumPv < 0) floors.push('Flussi del piano negativi: valore attuale considerato nullo.');
    const ev = Math.max(sumPv, 0) + pvTv;
    let eq = ev - pfnAdj;
    if (eq < 0) {
      eq = 0;
      floors.push('Debito netto superiore al valore operativo: valore del capitale considerato nullo (responsabilità limitata).');
      q = 'low';
      reasons.push('DCF con valore del capitale nullo: alta intensità di investimenti o margini compressi → meglio affidarsi ai multipli.');
    }
    return {
      ev,
      equity: eq,
      wacc,
      ke,
      kd,
      kdPost,
      beta,
      betaL,
      size,
      alpha,
      tax,
      g,
      rf,
      erp,
      debtRatio: dr,
      tv,
      pvTv,
      sumPv,
      rows,
      terminalFcff: tvF,
      pvTvShare: ev > 0 ? pvTv / ev : null,
      quality: q,
      qualityScore: score,
      reasons,
      scenario,
      target,
      floors,
      ratios: { dep, other, capex, nwc },
      pfnAdj,
    };
  }
  const pctS = v => (v * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%';

  /* ---------- sensibilità WACC × crescita (DeltaFinance dcf_sensitivity) ---------- */
  const evStream = (cf, w, g, term) => {
    const n = cf.length;
    if (!n || w <= g || w <= 0) return null;
    let pv = 0;
    cf.forEach((c, t) => {
      pv += c / Math.pow(1 + w, t + 1);
    });
    const tb = term ?? cf[n - 1];
    return pv + (tb * (1 + g)) / (w - g) / Math.pow(1 + w, n);
  };
  function sensibilita(D) {
    if (!D || D.error) return null;
    const cf = D.rows.map(r => r.fcff),
      base = evStream(cf, D.wacc, D.g, D.terminalFcff);
    const f = base > 0 ? D.ev / base : 1,
      nd = D.ev - D.equity;
    const W = [D.wacc - 0.01, D.wacc, D.wacc + 0.01],
      G = [D.g - 0.005, D.g, D.g + 0.005];
    const cell = (w, g) => {
      const e = evStream(cf, w, g, D.terminalFcff);
      const ev = e != null ? e * f : null;
      return { w, g, ev, eq: ev != null ? Math.max(0, ev - nd) : null };
    };
    const grid = W.map(w => G.map(g => cell(w, g)));
    const sc = [
      ['Prudente', W[2], G[0]],
      ['Base', W[1], G[1]],
      ['Ottimistico', W[0], G[2]],
    ].map(([label, w, g]) => ({ label, w, g, ...cell(w, g) }));
    return { W, G, grid, scenari: sc };
  }

  /* ---------- Monte Carlo (DeltaFinance dcf_montecarlo): 4.000 scenari, seme fisso ---------- */
  function montecarlo(D, { runs = 4000, seed = 42 } = {}) {
    if (!D || D.error) return null;
    let s = seed >>> 0;
    const rnd = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let spare = null;
    const gauss = (m, sd) => {
      if (spare != null) {
        const v = spare;
        spare = null;
        return m + sd * v;
      }
      let u, v, q;
      do {
        u = rnd() * 2 - 1;
        v = rnd() * 2 - 1;
        q = u * u + v * v;
      } while (q >= 1 || q === 0);
      const k = Math.sqrt((-2 * Math.log(q)) / q);
      spare = v * k;
      return m + sd * u * k;
    };
    let sw = 0.015,
      sg = 0.0075,
      sc = 0.12;
    if (D.qualityScore < 60) {
      sc *= 1.4;
      sw *= 1.3;
    }
    const cf = D.rows.map(r => r.fcff),
      base = evStream(cf, D.wacc, D.g, D.terminalFcff),
      f = base > 0 ? D.ev / base : 1,
      nd = D.ev - D.equity;
    const eqs = [],
      evs = [];
    for (let i = 0; i < runs; i++) {
      let w = null,
        g = null;
      for (let k = 0; k < 64; k++) {
        const cw = gauss(D.wacc, sw),
          cg = gauss(D.g, sg);
        if (cw >= 0.01 && cg <= cw - 0.005) {
          w = cw;
          g = cg;
          break;
        }
      }
      if (w == null) {
        w = Math.max(gauss(D.wacc, sw), 0.01);
        g = Math.min(gauss(D.g, sg), w - 0.005);
      }
      const m = Math.max(gauss(1, sc), 0.2);
      const e = evStream(
        cf.map(c => c * m),
        w,
        g,
        D.terminalFcff * m,
      );
      if (e == null) continue;
      evs.push(e * f);
      eqs.push(Math.max(0, e * f - nd));
    }
    const stats = a => {
      const s2 = [...a].sort((x, y) => x - y),
        n = s2.length;
      const p = q => {
        const r = (q / 100) * (n - 1),
          lo = Math.floor(r),
          fr = r - lo;
        return lo + 1 >= n ? s2[n - 1] : s2[lo] + fr * (s2[lo + 1] - s2[lo]);
      };
      return { p10: p(10), p25: p(25), p50: p(50), p75: p(75), p90: p(90), mean: a.reduce((x, y) => x + y, 0) / n };
    };
    const eq = stats(eqs),
      ev = stats(evs);
    // istogramma (25 classi tra P1 e P99)
    const sorted = [...eqs].sort((a, b) => a - b),
      lo = sorted[Math.floor(sorted.length * 0.01)],
      hi = sorted[Math.floor(sorted.length * 0.99)];
    const bins = Array(25).fill(0);
    const w = (hi - lo) / 25 || 1;
    for (const v of eqs) {
      if (v < lo || v > hi) continue;
      bins[Math.min(24, Math.floor((v - lo) / w))]++;
    }
    return {
      runs: eqs.length,
      equity: eq,
      ev,
      bins,
      lo,
      hi,
      spread: eq.p50 > 0.05 * D.ev ? (eq.p90 - eq.p10) / eq.p50 : null,
      sigma: { wacc: sw, g: sg, cf: sc },
    };
  }

  /* ---------- multipli di settore (DeltaFinance multi_valuation, con i dati Damodaran Europa) ---------- */
  function multipli(R, S, pfnAdj, ebitdaAdj) {
    const band = m => [m * 0.82, m, m * 1.18]; // dato di settore in un solo punto: incertezza dichiarata ±18%
    const block = (label, aggLabel, agg, m) => {
      if (!fin(m) || !(m > 0)) return { label, aggLabel, agg, applicabile: false, motivo: 'Multiplo non disponibile per il settore.' };
      if (!(agg > 0))
        return {
          label,
          aggLabel,
          agg,
          m,
          applicabile: false,
          motivo: 'Grandezza negativa o nulla: il multiplo non è significativo per un’azienda in perdita. Fai riferimento al DCF.',
        };
      const ms = band(m),
        ev = ms.map(x => x * agg);
      const eq = ev.map(x => x - pfnAdj),
        floored = eq.some(x => x < 0);
      return { label, aggLabel, agg, m, ms, ev, eq: eq.map(x => Math.max(0, x)), floored, applicabile: true };
    };
    const blocks = [
      block('EV/EBITDA', ebitdaAdj !== R.ebitda ? 'EBITDA normalizzato' : 'EBITDA', ebitdaAdj, S.evEbitda),
      block('EV/EBIT', 'EBIT', R.ebit, S.evEbit),
      { label: 'EV/Ricavi', aggLabel: 'Ricavi', agg: R.ricavi, applicabile: false, motivo: 'Multiplo non presente nei dati di settore disponibili offline.' },
      { label: 'P/E', aggLabel: 'Utile netto', agg: R.utile, applicabile: false, motivo: 'Multiplo non presente nei dati di settore disponibili offline.' },
    ];
    const mids = blocks
      .filter(b => b.applicabile && b.ev[1] > 0)
      .map(b => b.ev[1])
      .sort((a, b) => a - b);
    const med = mids.length ? (mids.length % 2 ? mids[mids.length >> 1] : (mids[mids.length / 2 - 1] + mids[mids.length / 2]) / 2) : null;
    return { blocks, medianaEv: med, settore: S, pfnAdj };
  }

  /* ---------- metodo patrimoniale (NAV) ---------- */
  function patrimoniale(R, ateco) {
    const heavy = isHeavy(ateco),
      mult = heavy ? HEAVY[div2(ateco)] : 1;
    const tangible = Math.max(0, R.pn - R.immImm);
    const uplift = heavy && R.immMat > 0 && mult > 1 ? R.immMat * (mult - 1) : 0;
    const adj = R.pn + uplift;
    return {
      book: R.pn,
      tangible,
      adjusted: adj,
      nav: Math.max(adj, tangible),
      heavy,
      mult,
      uplift,
      immateriali: R.immImm,
      nota: heavy
        ? `Settore ad alta intensità di capitale (ATECO ${div2(ateco)}): immobilizzazioni materiali rivalutate in via orientativa del ${Math.round((mult - 1) * 100)}%. ` +
          `È un valore di liquidazione indicativo: per un numero preciso serve una perizia.`
        : 'Patrimonio netto contabile: per le aziende non patrimoniali il valore sta soprattutto nei flussi (DCF e multipli).',
    };
  }

  /* ---------- valore di sintesi (DCF + multipli + patrimonio, pesati) ---------- */
  function pesi(heavy, q) {
    if (heavy)
      return q === 'high'
        ? { dcf: 0.4, mult: 0.35, nav: 0.25 }
        : q === 'medium' || q === 'low'
          ? { dcf: 0.3, mult: 0.3, nav: 0.4 }
          : { dcf: 0.15, mult: 0.25, nav: 0.6 };
    return q === 'high'
      ? { dcf: 0.5, mult: 0.4, nav: 0.1 }
      : q === 'medium' || q === 'low'
        ? { dcf: 0.4, mult: 0.45, nav: 0.15 }
        : { dcf: 0.25, mult: 0.5, nav: 0.25 };
  }
  function sintesi({ dcfEq, multEq, nav, heavy, q, dlomR, stake }) {
    const w = pesi(heavy, q || 'not_available');
    const comps = [];
    let sumW = 0,
      tot = 0;
    if (dcfEq > 0) {
      comps.push({ metodo: 'DCF', valore: dcfEq, peso: w.dcf });
      sumW += w.dcf;
      tot += dcfEq * w.dcf;
    }
    if (multEq > 0) {
      const v = multEq * (1 - dlomR);
      comps.push({ metodo: 'Multipli', valore: v, peso: w.mult, lordo: multEq, dlom: dlomR });
      sumW += w.mult;
      tot += v * w.mult;
    }
    if (nav > 0) {
      comps.push({ metodo: 'Patrimoniale', valore: nav, peso: w.nav });
      sumW += w.nav;
      tot += nav * w.nav;
    }
    if (!sumW) return { valore: null, comps, w };
    let val = tot / sumW,
      floor = false;
    if (heavy && nav > 0 && val < nav) {
      val = nav;
      floor = true;
    }
    comps.forEach(c => {
      c.pesoEff = c.peso / sumW;
    });
    const d = dloc(stake);
    const parts = [
      heavy
        ? `Azienda patrimoniale: il valore degli attivi pesa per il ${Math.round(w.nav * 100)}%.`
        : `Il valore sta soprattutto nei flussi attesi (DCF e multipli pesano il ${Math.round((w.dcf + w.mult) * 100)}%).`,
    ];
    if (q === 'turnaround') parts.push('DCF di risanamento: pesa meno, contano di più multipli e patrimonio.');
    if (floor) parts.push('Il valore pesato era sotto il patrimonio rivalutato: si è preso il patrimonio (logica di liquidazione).');
    return {
      valore: val,
      comps,
      w,
      floor,
      dlom: dlomR,
      dloc: d,
      stake,
      quota: stake < 100 ? ((val * stake) / 100) * (1 - d) : null,
      motivazione: parts.join(' '),
    };
  }

  /* ---------- metodo misto patrimoniale-reddituale con stima autonoma dell'avviamento (UEC) ---------- */
  const rendita = (i, n) => (n <= 0 ? 0 : Math.abs(i) < 1e-9 ? n : (1 - Math.pow(1 + i, -n)) / i);
  function misto(K, Rm, i, n = 5) {
    if (!(K > 0) || !fin(Rm) || !(i > 0)) return null;
    const normale = i * K,
      sovra = Rm - normale,
      af = rendita(i, n),
      gw = sovra * af,
      raw = K + gw;
    return { K, R: Rm, i, n, normale, sovra, af, avviamento: gw, valore: Math.max(0, raw), raw, badwill: sovra < 0 };
  }
  const avviamentoImplicito = (val, K) => (val != null && K != null ? { avviamento: val - K, quota: val ? (val - K) / val : null, K, val } : null);

  /* ---------- APV e RIM (controprove) ---------- */
  function apv(D, tax = 0.24) {
    if (!D || D.error || !(D.ev > 0)) return null;
    const nd = D.ev - D.equity,
      debt = Math.max(nd, 0),
      eq = Math.max(D.equity, 1);
    const kdPre = D.kdPost / (1 - D.tax);
    const ku = debt > 0 ? (eq * D.ke + debt * kdPre) / (eq + debt) : D.ke;
    const shield = tax * debt;
    return { ku, vu: D.ev - shield, shield, quota: D.ev ? shield / D.ev : 0, ev: D.ev, nd };
  }
  function rim(pn, utile, ke, g = 0.015) {
    if (!(pn > 0) || !fin(utile) || !fin(ke) || ke <= g) return null;
    const ri = utile - ke * pn,
      v = pn + ri / (ke - g);
    return { pn, utile, ke, g, roe: utile / pn, ri, valore: v, crea: ri > 0 };
  }

  /* ---------- ponte della creazione di valore (multiplo costante) ---------- */
  function ponte(I0, I1, m) {
    const a0 = I0.aggregati,
      a1 = I1.aggregati;
    if (!(a0.ricavi > 0 && a1.ricavi > 0)) return { applicabile: false, motivo: 'Servono ricavi positivi in entrambi gli esercizi.' };
    const m0 = a0.ebitda / a0.ricavi,
      m1 = a1.ebitda / a1.ricavi;
    const effR = m0 * (a1.ricavi - a0.ricavi),
      effM = a1.ricavi * (m1 - m0);
    const n = I1.year - I0.year;
    const out = {
      applicabile: true,
      y0: I0.year,
      y1: I1.year,
      m,
      ebitda0: a0.ebitda,
      ebitda1: a1.ebitda,
      effR,
      effM,
      cagr: n > 0 ? Math.pow(a1.ricavi / a0.ricavi, 1 / n) - 1 : null,
      m0,
      m1,
      nd0: a0.pfn,
      nd1: a1.pfn,
    };
    if (!(m > 0)) return out;
    const e0 = m * a0.ebitda - a0.pfn,
      e1 = m * a1.ebitda - a1.pfn;
    Object.assign(out, { e0, e1, ricavi: m * effR, margini: m * effM, debito: -(a1.pfn - a0.pfn), totale: e1 - e0 });
    const drivers = [
      ['Crescita dei ricavi', out.ricavi],
      ['Margini', out.margini],
      ['Riduzione del debito', out.debito],
    ].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    out.drivers = drivers;
    return out;
  }

  /* ---------- DCF inverso: quale crescita giustifica un prezzo ---------- */
  function inverso(Rs, D, valori, adj) {
    if (!D || D.error) return { applicabile: false, motivo: 'DCF non disponibile.' };
    const rev = Rs.map(R => R.ricavi),
      eb = Rs.map(R => adj?.[R.year] ?? R.ebitda);
    const okR = rev.filter(r => r > 0);
    const margin = okR.length ? Rs.reduce((s, R, i) => s + (R.ricavi > 0 ? eb[i] / R.ricavi : 0), 0) / okR.length : 0;
    if (!(margin > 0))
      return {
        applicabile: false,
        motivo: 'Margine EBITDA medio non positivo: con un’attività in perdita la crescita distrugge valore e il DCF inverso non è significativo.',
      };
    const da = okR.length ? Rs.reduce((s, R) => s + (R.ricavi > 0 ? (R.amm + R.svalImm) / R.ricavi : 0), 0) / okR.length : 0.04;
    const oth = okR.length ? Rs.reduce((s, R) => s + (R.ricavi > 0 ? (R.svalCrediti + R.accantonamenti) / R.ricavi : 0), 0) / okR.length : 0;
    const nwcP = okR.length ? Rs.reduce((s, R) => s + (R.ricavi > 0 ? (R.crClienti + R.rimanenze - R.debFornitori) / R.ricavi : 0), 0) / okR.length : 0.1;
    const last = Rs[Rs.length - 1],
      baseNwc = last.crClienti + last.rimanenze - last.debFornitori;
    const n = Rs.length - 1,
      cagr = rev[0] > 0 && rev[n] > 0 && n > 0 ? Math.pow(rev[n] / rev[0], 1 / n) - 1 : null;
    const evFor = gr => {
      let pr = last.ricavi,
        pn = baseNwc,
        s = 0,
        r = pr,
        nw = pn;
      // investimenti pari agli ammortamenti (come nel DCF di DeltaFinance quando non sono espliciti)
      for (let t = 1; t <= 5; t++) {
        r = pr * (1 + gr);
        const e = r * margin,
          d = r * da;
        nw = r * nwcP;
        const f = (e - d - r * oth) * (1 - D.tax) - (nw - pn);
        s += f / Math.pow(1 + D.wacc, t);
        pr = r;
        pn = nw;
      }
      const nopT = (r * margin - r * da - r * oth) * (1 - D.tax);
      let ft = nopT - nw * D.g;
      if (ft <= 0) ft = Math.max(nopT, 0);
      const tv = (ft * (1 + D.g)) / (D.wacc - D.g) / Math.pow(1 + D.wacc, 5);
      return (s < 0 ? 0 : s) + tv;
    };
    const solve = (target, on) => {
      const f = gr => (on === 'ev' ? evFor(gr) : evFor(gr) - D.pfnAdj);
      const lo = -0.5,
        hi = 1,
        vlo = f(lo),
        vhi = f(hi);
      if (target <= vlo)
        return {
          stato: 'sotto',
          g: null,
          nota: 'Il valore è inferiore anche allo scenario di forte calo (−50% l’anno): non serve alcuna crescita per giustificarlo (prezzo prudente).',
        };
      if (target >= vhi)
        return {
          stato: 'sopra',
          g: null,
          nota: 'Il valore supera anche lo scenario di crescita del 100% l’anno: non giustificabile con la sola crescita (ipotesi eroica).',
        };
      let a = lo,
        b = hi,
        mid = 0;
      for (let i = 0; i < 80; i++) {
        mid = (a + b) / 2;
        const v = f(mid);
        if (Math.abs(v - target) < 0.01 || b - a < 1e-4) break;
        if (v < target) a = mid;
        else b = mid;
      }
      return { stato: 'ok', g: mid };
    };
    const giudizio = gr => {
      if (gr == null) return { label: '—', tono: 'neutral', testo: 'Fuori dall’intervallo del modello.' };
      let label, tono, testo;
      if (gr <= 0.06) {
        label = 'Plausibile';
        tono = 'ok';
        testo = `Crescita implicita ${pctS(gr)} l’anno: in linea con un’azienda matura.`;
      } else if (gr <= 0.12) {
        label = 'Ambiziosa';
        tono = 'warn';
        testo = `Crescita implicita ${pctS(gr)} l’anno: raggiungibile, ma richiede un’esecuzione solida.`;
      } else {
        label = 'Eroica';
        tono = 'bad';
        testo = `Crescita implicita ${pctS(gr)} l’anno: ipotesi aggressiva, prezzo fragile.`;
      }
      if (cagr != null && gr - cagr > 0.05) testo += ` Supera la crescita storica (${pctS(cagr)}) di ${pctS(gr - cagr)}.`;
      else if (cagr != null && gr - cagr < -0.02) testo += ` Sotto la crescita storica (${pctS(cagr)}): margine di sicurezza.`;
      return { label, tono, testo };
    };
    const scen = valori
      .filter(v => v.valore > 0)
      .map(v => {
        const s = solve(v.valore, v.su);
        return { ...v, ...s, ...giudizio(s.g) };
      });
    return { applicabile: true, cagr, margin, scen };
  }

  return {
    settoreDa,
    settore,
    settori,
    isHeavy,
    dlom,
    dloc,
    parametri,
    dcf,
    sensibilita,
    montecarlo,
    multipli,
    patrimoniale,
    sintesi,
    pesi,
    misto,
    avviamentoImplicito,
    apv,
    rim,
    ponte,
    inverso,
    MARKET,
  };
})();

/* =====================================================================
   «Analisi di bilancio»: la spiegazione di ogni dato (la «i» accanto alla voce).
   Per ognuna: come si calcola e che cosa ci dice, in due righe, per esperti e non.
   ===================================================================== */
export const AnInfo = (() => {
  // [come si calcola, che cosa dice]
  const T = {
    // —— sintesi ——
    'ricavi': [
      'Ricavi delle vendite e delle prestazioni (voce A1 del conto economico), con la variazione sull’anno prima.',
      'Misura quanto l’azienda vende: è la base di quasi tutti gli altri indicatori.',
    ],
    'ebitda': [
      'Ricavi e altri proventi meno costi di materie, servizi, godimento di beni, personale e oneri diversi (prima di ammortamenti, accantonamenti, interessi e imposte).',
      'È il margine prodotto dall’attività caratteristica: dice se il «mestiere» dell’azienda guadagna, a prescindere da investimenti, debiti e tasse.',
    ],
    'utile netto': [
      'Il risultato dell’esercizio, l’ultima riga del conto economico (dopo interessi e imposte).',
      'È ciò che resta ai soci: può essere distribuito o lasciato in azienda per rafforzarla.',
    ],
    'posizione finanziaria netta': [
      'Debiti verso banche, altri finanziatori e soci per finanziamenti, meno la liquidità. Sotto è espressa in volte l’EBITDA.',
      'Dice quanto debito finanziario resta se si usasse tutta la cassa. Negativa vuol dire più cassa che debiti; in anni di EBITDA indica quanto ci vorrebbe a ripagarla.',
    ],
    'patrimonio netto': [
      'Capitale, riserve e utili non distribuiti (voce A del passivo). Sotto, la quota sul totale dell’attivo.',
      'Sono i mezzi dei soci: più è alto rispetto all’attivo, più l’azienda regge da sola, senza dipendere dai debiti.',
    ],
    'flusso di cassa operativo': [
      'Utile più ammortamenti e accantonamenti, corretto per le variazioni di crediti, magazzino e debiti verso fornitori (o preso dal rendiconto finanziario, se c’è).',
      'È la cassa che l’attività ha davvero generato nell’anno: un utile senza cassa può nascondere crediti che non si incassano o magazzino che cresce.',
    ],
    'punteggio dell’azienda': [
      'Media pesata di nove aree (redditività e solidità pesano di più), ognuna da 0 a 100 con curve continue; un tetto quando si sommano segnali di crisi.',
      'Un colpo d’occhio sullo stato di salute complessivo: utile per confrontare anni o aziende, non sostituisce la lettura delle singole voci.',
    ],
    'crescita dei ricavi': [
      'Crescita media annua dei ricavi negli esercizi caricati, più quanto spesso sono cresciuti da un anno all’altro.',
      'Premia una crescita costante; con un solo anno il dato è meno informativo.',
    ],
    'crescita dell’ebitda': [
      'Crescita media annua dell’EBITDA negli esercizi caricati (se negativo in qualche anno, il punteggio scende).',
      'Dice se, oltre a vendere di più, l’azienda guadagna di più.',
    ],
    'redditività': [
      'Margine EBITDA, ROS (EBIT su ricavi) e ROI (EBIT sul capitale investito), pesati insieme.',
      'Quanto rende ogni euro venduto e ogni euro investito nell’attività.',
    ],
    'efficienza operativa': [
      'Peso del personale sui ricavi e rotazione dell’attivo (ricavi diviso totale attivo).',
      'Dice quanto bene l’azienda usa persone e beni per produrre ricavi.',
    ],
    'capitale circolante': ['Giorni medi di incasso, di pagamento e ciclo di cassa.', 'Più il ciclo è corto, meno cassa resta ferma in crediti e magazzino.'],
    'generazione di cassa': [
      'Flusso di cassa libero (cassa operativa meno investimenti) in rapporto ai ricavi.',
      'La capacità di produrre cassa vera, quella che serve per pagare debiti e soci.',
    ],
    'solidità finanziaria': [
      'Debito netto su EBITDA, copertura degli interessi, patrimonio sull’attivo e un indicatore di stabilità (Altman), pesati insieme.',
      'Dice se l’azienda regge i suoi debiti e quanto è esposta a un anno difficile.',
    ],
    'dimensione e storia': [
      'Dimensione dei ricavi, numero di esercizi disponibili e numero di dipendenti.',
      'Le aziende più grandi e con più storia sono in genere più stabili e più facili da valutare.',
    ],
    'qualità dei dati': [
      'Esito dei controlli di coerenza, anni disponibili e quadratura tra attivo e passivo.',
      'Quanto ci si può fidare dei numeri da cui parte tutta l’analisi.',
    ],
    'quanto vale': [
      'Combina più metodi di stima ricavati dal bilancio (flussi di cassa attesi, confronto con aziende simili, patrimonio) in un unico valore del 100% del capitale.',
      'Un ordine di grandezza del valore dell’azienda per chi la possiede: non è una perizia e non tiene conto di ciò che il bilancio non dice.',
    ],
    'ricavi, ebitda e margine': [
      'Barre: ricavi ed EBITDA di ogni esercizio. Linea: margine EBITDA (EBITDA diviso ricavi).',
      'Si vede a colpo d’occhio se crescono le vendite, i guadagni o entrambi.',
    ],
    'cosa emerge dai numeri': [
      'Combinazioni di variazioni tra un anno e l’altro e controlli di coerenza tra le voci.',
      'Segnala ciò che merita un approfondimento, in positivo o in negativo.',
    ],
    'che cosa ha pesato di più': [
      'Le voci che hanno fatto cambiare di più l’utile rispetto all’anno prima (o, con un solo anno, la cassa o i costi), dalla più importante.',
      'Il riassunto della diagnosi: dove guardare per primo.',
    ],
    'liquidità': [
      'Rapporti tra le attività che diventano cassa entro l’anno e i debiti da pagare entro l’anno.',
      'Dicono se l’azienda riesce a pagare i conti dei prossimi mesi.',
    ],
    'solidità': ['Rapporti tra debiti, patrimonio, margini e interessi.', 'Dicono quanto l’azienda dipende dal debito e se riesce a sostenerlo.'],
    'circolante': [
      'Giorni di incasso, di pagamento e di magazzino, calcolati dai saldi di fine anno.',
      'Dicono quanta cassa resta ferma nel ciclo di acquisti e vendite.',
    ],
    'rendiconto finanziario': [
      'Ricostruito con il metodo indiretto (principio OIC 10) confrontando due stati patrimoniali consecutivi e il conto economico.',
      'Spiega perché la cassa è aumentata o diminuita: gestione, investimenti, finanziamenti.',
    ],
    'confronto con il rendiconto depositato': [
      'I flussi del rendiconto finanziario depositato accanto a quelli ricostruiti qui.',
      'Se sono vicini, la ricostruzione è affidabile; differenze grandi indicano voci particolari (fusioni, rivalutazioni).',
    ],
    'mezzi propri': ['Variazione del patrimonio netto non spiegata dall’utile dell’anno.', 'Versamenti dei soci (entrate) o utili distribuiti (uscite).'],
    // —— stato patrimoniale finanziario ——
    'liquidità immediate': ['Cassa e depositi bancari, più titoli che si vendono subito.', 'Il denaro disponibile da subito.'],
    'liquidità differite': ['Crediti incassabili entro l’anno e ratei e risconti attivi.', 'Il denaro che dovrebbe entrare nei prossimi mesi.'],
    'disponibilità (magazzino)': ['Rimanenze di materie, semilavorati, prodotti e merci.', 'Valore fermo in magazzino: diventa cassa solo quando si vende.'],
    'attivo corrente': ['Liquidità immediate, liquidità differite e magazzino.', 'Tutto ciò che torna in cassa entro un anno.'],
    'attivo immobilizzato': [
      'Immobilizzazioni immateriali, materiali e finanziarie, più i crediti oltre l’anno.',
      'Gli investimenti durevoli: tornano in cassa lentamente, con l’uso negli anni.',
    ],
    'totale impieghi': ['Somma di attivo corrente e immobilizzato (uguale al totale attivo).', 'Tutto ciò in cui l’azienda ha investito.'],
    'passività correnti': ['Debiti da pagare entro l’anno.', 'Gli impegni a breve: vanno confrontati con l’attivo corrente.'],
    'passività consolidate': ['Debiti oltre l’anno, TFR e fondi per rischi e oneri.', 'Fonti a lungo termine: possono finanziare gli investimenti durevoli.'],
    'totale fonti': [
      'Passività correnti, passività consolidate e patrimonio netto (uguale al totale passivo).',
      'Da dove vengono i soldi con cui sono finanziati gli impieghi.',
    ],
    'margine di tesoreria': [
      'Liquidità immediate e differite meno passività correnti.',
      'Positivo: i debiti a breve si pagano senza dover vendere il magazzino.',
    ],
    'capitale circolante netto': [
      'Attivo corrente meno passività correnti.',
      'Positivo: le attività a breve coprono i debiti a breve, c’è un margine di sicurezza.',
    ],
    'margine di struttura primario': ['Patrimonio netto meno attivo immobilizzato.', 'Positivo: i soci finanziano da soli tutti gli investimenti durevoli.'],
    'margine di struttura secondario': [
      'Patrimonio netto e passività consolidate meno attivo immobilizzato.',
      'Positivo: gli investimenti durevoli sono coperti da fonti durevoli, come dovrebbe essere.',
    ],
    // —— funzionale ——
    'crediti verso clienti': ['Crediti commerciali verso i clienti (voce C.II.1).', 'Vendite già fatte ma non ancora incassate.'],
    'altri crediti': ['Crediti tributari, verso altri e imposte anticipate.', 'Somme da ricevere che non vengono dalle vendite.'],
    'rimanenze': ['Magazzino di materie, prodotti e merci (voce C.I).', 'Valore fermo in attesa di essere venduto o usato.'],
    'ratei e risconti attivi': ['Costi pagati in anticipo e ricavi maturati ma non ancora fatturati.', 'Aggiustamenti di competenza: di solito piccoli.'],
    'debiti verso fornitori': [
      'Debiti commerciali verso i fornitori (voce D.7), sottratti nel capitale operativo.',
      'Acquisti non ancora pagati: finanziano l’attività senza interessi.',
    ],
    'altri debiti operativi': [
      'Debiti tributari, previdenziali, verso dipendenti e altri, non finanziari.',
      'Impegni dell’attività che riducono il capitale da finanziare.',
    ],
    'ratei e risconti passivi': ['Ricavi incassati in anticipo e costi maturati non ancora pagati.', 'Aggiustamenti di competenza dal lato dei debiti.'],
    'capitale circolante netto operativo (ccno)': [
      'Crediti verso clienti, altri crediti, rimanenze e ratei attivi meno debiti verso fornitori, altri debiti operativi e ratei passivi.',
      'La cassa assorbita dal ciclo di acquisti, produzione e vendite: se cresce più delle vendite, l’attività «mangia» cassa.',
    ],
    'immobilizzazioni immateriali e materiali': [
      'Brevetti, software, avviamento, impianti, macchinari, immobili, al netto degli ammortamenti.',
      'I beni durevoli con cui l’azienda lavora.',
    ],
    'tfr e fondi': ['Trattamento di fine rapporto e fondi per rischi e oneri, sottratti nell’attivo fisso.', 'Impegni a lungo termine legati all’attività.'],
    'attivo fisso netto operativo (afno)': [
      'Immobilizzazioni immateriali e materiali meno TFR e fondi.',
      'Il capitale durevole investito nell’attività caratteristica.',
    ],
    'capitale investito netto operativo (cino)': [
      'Capitale circolante netto operativo più attivo fisso netto operativo.',
      'Quanto capitale serve per far girare l’attività: è la base del ROI.',
    ],
    'attività non operative (finanziarie, in eccesso)': [
      'Partecipazioni, titoli e attività finanziarie non legate all’attività caratteristica.',
      'Valore che non serve al lavoro di tutti i giorni.',
    ],
    'posizione finanziaria netta (debiti finanziari e soci − liquidità)': [
      'Debiti verso banche, altri finanziatori e soci, meno la liquidità.',
      'La parte del capitale investito finanziata con debito.',
    ],
    // —— conto economico a valore aggiunto ——
    'ricavi delle vendite e delle prestazioni': ['Voce A1 del conto economico.', 'Le vendite dell’anno.'],
    'variazione delle rimanenze di prodotti e lavori': [
      'Differenza tra magazzino prodotti di fine e di inizio anno (voci A2 e A3).',
      'Produzione fatta ma non ancora venduta (se positiva) o vendite di produzione degli anni prima (se negativa).',
    ],
    'incrementi di immobilizzazioni per lavori interni': [
      'Voce A4: costi di lavori fatti in casa per costruire beni durevoli.',
      'Costi spostati tra gli investimenti: non sono vendite.',
    ],
    'altri ricavi e proventi': [
      'Voce A5: contributi, affitti attivi, rimborsi, plusvalenze ordinarie.',
      'Entrate fuori dalle vendite: utile sapere se sono ricorrenti.',
    ],
    'valore della produzione': ['Somma delle voci A1–A5.', 'Tutto ciò che l’azienda ha prodotto nell’anno, venduto o no.'],
    'consumi di materie (acquisti e variazione delle scorte)': [
      'Acquisti di materie e merci (B6) corretti per la variazione del loro magazzino (B11).',
      'Il costo di ciò che è stato effettivamente usato o rivenduto.',
    ],
    'servizi e godimento di beni di terzi': ['Voci B7 e B8: consulenze, utenze, trasporti, affitti, noleggi, leasing.', 'I costi esterni oltre alle materie.'],
    'oneri diversi di gestione': [
      'Voce B14: imposte non sul reddito, quote associative, perdite su crediti e altri costi minori.',
      'Costi residui, di solito piccoli.',
    ],
    'valore aggiunto': [
      'Valore della produzione meno consumi, servizi, godimento di beni e oneri diversi.',
      'La ricchezza creata dall’azienda con le sue risorse: serve a pagare personale, investimenti, finanziatori, Stato e soci.',
    ],
    'costo del personale': [
      'Voce B9: stipendi, contributi, TFR e altri costi del personale.',
      'Il costo delle persone: va letto rispetto al valore aggiunto che producono.',
    ],
    'margine operativo lordo (ebitda)': [
      'Valore aggiunto meno costo del personale.',
      'Il guadagno della gestione prima di ammortamenti, accantonamenti, interessi e imposte.',
    ],
    'ammortamenti e svalutazioni': [
      'Voce B10: quota annua del costo dei beni durevoli e svalutazioni di crediti e beni.',
      'Il «consumo» degli investimenti fatti negli anni: un costo vero, anche se non esce cassa nell’anno.',
    ],
    'accantonamenti': ['Voci B12 e B13: somme messe da parte per rischi e oneri futuri.', 'Prudenza per spese probabili ma non ancora certe.'],
    'risultato operativo (ebit)': [
      'EBITDA meno ammortamenti, svalutazioni e accantonamenti (differenza A − B).',
      'Il guadagno dell’attività caratteristica dopo il consumo dei beni.',
    ],
    'gestione finanziaria': [
      'Proventi finanziari meno interessi e oneri finanziari, più utili e perdite su cambi (voce C).',
      'Il costo del debito al netto dei rendimenti finanziari.',
    ],
    'rettifiche di attività finanziarie': [
      'Rivalutazioni meno svalutazioni di partecipazioni e titoli (voce D).',
      'Variazioni di valore di investimenti finanziari, spesso non ricorrenti.',
    ],
    'risultato prima delle imposte': ['EBIT più gestione finanziaria e rettifiche.', 'Il guadagno prima delle tasse sul reddito.'],
    'imposte': ['Voce 20: imposte sul reddito dell’esercizio (correnti, differite e anticipate).', 'La quota del risultato che va allo Stato.'],
    'utile (perdita) dell’esercizio': ['Risultato prima delle imposte meno imposte.', 'Ciò che resta ai soci.'],
    // —— indici ——
    'roe (utile / patrimonio netto)': [
      'Utile netto diviso patrimonio netto.',
      'Quanto rende il capitale dei soci: va confrontato con quanto renderebbe un investimento alternativo con rischio simile.',
    ],
    'roi (ebit / capitale investito operativo)': [
      'EBIT diviso capitale investito netto operativo.',
      'Quanto rende l’attività caratteristica, a prescindere da come è finanziata.',
    ],
    'ros (ebit / ricavi)': ['EBIT diviso ricavi.', 'Quanto resta di reddito operativo per ogni euro venduto.'],
    'margine ebitda (ebitda / ricavi)': ['EBITDA diviso ricavi.', 'La redditività lorda delle vendite: dipende molto dal settore.'],
    'roa (ebit / totale attivo)': ['EBIT diviso totale attivo.', 'Quanto rendono tutte le attività, operative e non.'],
    'rotazione dell’attivo (ricavi / attivo)': [
      'Ricavi diviso totale attivo.',
      'Quante volte l’attivo si trasforma in vendite in un anno: più è alto, meno capitale serve per vendere.',
    ],
    'valore aggiunto su valore della produzione': [
      'Valore aggiunto diviso valore della produzione.',
      'Quanta parte della produzione è lavoro dell’azienda e non acquisti da fuori.',
    ],
    'costo del debito (oneri / debiti finanziari medi)': [
      'Interessi e oneri finanziari divisi per la media dei debiti finanziari di inizio e fine anno.',
      'Il tasso medio pagato: se il ROI è più alto, il debito fa crescere il rendimento dei soci (leva positiva).',
    ],
    'indice di liquidità corrente (current ratio)': [
      'Attivo corrente diviso passività correnti.',
      'Le risorse a breve per ogni euro di debiti a breve: sopra 1 coprono i debiti.',
    ],
    'indice di liquidità secca (quick ratio)': [
      'Liquidità immediate e differite divise per le passività correnti (senza il magazzino).',
      'Come il precedente ma più prudente: il magazzino non sempre si vende in fretta.',
    ],
    'liquidità immediata (cash ratio)': ['Liquidità immediate divise per le passività correnti.', 'Quanti debiti a breve si pagherebbero con la sola cassa.'],
    'debiti finanziari / patrimonio netto': [
      'Debiti finanziari divisi per patrimonio netto.',
      'Quanto debito per ogni euro dei soci: più è alto, più l’azienda dipende dai finanziatori.',
    ],
    'patrimonio netto / totale attivo': ['Patrimonio netto diviso totale attivo.', 'Autonomia finanziaria: la parte degli investimenti pagata dai soci.'],
    'leva (totale attivo / patrimonio netto)': ['Totale attivo diviso patrimonio netto.', 'Quante volte gli investimenti superano i mezzi propri.'],
    'copertura degli interessi (ebit / oneri finanziari)': [
      'EBIT diviso interessi e oneri finanziari.',
      'Quante volte il reddito operativo paga gli interessi: sotto 1 il reddito non basta.',
    ],
    'pfn / ebitda': ['Posizione finanziaria netta divisa per EBITDA.', 'In quanti anni di margine lordo si ripagherebbe il debito netto.'],
    'pfn / patrimonio netto': ['Posizione finanziaria netta divisa per patrimonio netto.', 'Il debito netto rispetto ai mezzi dei soci.'],
    'copertura delle immobilizzazioni con fonti durevoli': [
      'Patrimonio netto e passività consolidate divisi per attivo immobilizzato.',
      'Sopra 1 gli investimenti durevoli sono pagati con fonti durevoli: equilibrio sano.',
    ],
    'oneri finanziari / ricavi': ['Interessi e oneri finanziari divisi per ricavi.', 'Quanto del fatturato se ne va in interessi.'],
    'giorni medi di incasso dai clienti (dso)': [
      'Crediti verso clienti divisi per ricavi (con l’IVA, se la casella è attiva) per 365.',
      'In quanti giorni, in media, i clienti pagano.',
    ],
    'giorni medi di pagamento ai fornitori (dpo)': [
      'Debiti verso fornitori divisi per acquisti, servizi e godimento di beni (con l’IVA) per 365.',
      'In quanti giorni, in media, l’azienda paga i fornitori.',
    ],
    'giorni di scorta (dio)': ['Rimanenze divise per consumi di materie per 365.', 'Quanti giorni di lavoro sono fermi in magazzino.'],
    'ciclo di cassa (dso + dio − dpo)': [
      'Giorni di incasso più giorni di scorta meno giorni di pagamento.',
      'Per quanti giorni l’azienda deve anticipare la cassa del proprio ciclo: più è lungo, più serve capitale o debito.',
    ],
    // —— flussi ——
    'utile (perdita) dell’esercizio_cf': [
      'Il risultato dell’esercizio, punto di partenza del metodo indiretto.',
      'Il guadagno contabile, che poi si trasforma in cassa.',
    ],
    '+ ammortamenti e svalutazioni delle immobilizzazioni': ['Si sommano perché sono costi che non escono di cassa.', 'Riportano l’utile verso la cassa vera.'],
    '+ variazione di tfr e fondi': ['Aumento (o diminuzione) di TFR e fondi rispetto all’anno prima.', 'Costi registrati ma non ancora pagati (o pagati ora).'],
    'flusso prima delle variazioni del circolante': [
      'Utile più ammortamenti e variazione di TFR e fondi.',
      'La cassa prodotta dalla gestione se crediti, magazzino e debiti non fossero cambiati.',
    ],
    '− aumento (+ diminuzione) dei crediti verso clienti': [
      'Differenza dei crediti verso clienti rispetto all’anno prima, con il segno invertito.',
      'Se i crediti crescono, una parte delle vendite non è ancora entrata in cassa.',
    ],
    '− aumento degli altri crediti': ['Differenza degli altri crediti, con il segno invertito.', 'Somme da ricevere che trattengono cassa.'],
    '− aumento (+ diminuzione) delle rimanenze': ['Differenza del magazzino, con il segno invertito.', 'Comprare o produrre per il magazzino assorbe cassa.'],
    '+ aumento (− diminuzione) dei debiti verso fornitori': [
      'Differenza dei debiti verso fornitori rispetto all’anno prima.',
      'Pagare più tardi i fornitori lascia cassa in azienda (e viceversa).',
    ],
    '+ variazione degli altri debiti operativi': [
      'Differenza di debiti tributari, previdenziali e diversi.',
      'Impegni non ancora pagati che lasciano cassa in azienda.',
    ],
    '+ variazione dei ratei e risconti': ['Differenza netta di ratei e risconti attivi e passivi.', 'Aggiustamenti di competenza, di solito piccoli.'],
    'a) flusso della gestione operativa': [
      'Flusso prima del circolante più tutte le variazioni del circolante.',
      'La cassa generata (o consumata) dall’attività dell’anno.',
    ],
    'investimenti in immobilizzazioni immateriali': [
      'Variazione delle immobilizzazioni immateriali più gli ammortamenti dell’anno.',
      'Quanto è stato speso in software, brevetti, marchi e simili.',
    ],
    'investimenti in immobilizzazioni materiali': [
      'Variazione delle immobilizzazioni materiali più gli ammortamenti dell’anno.',
      'Quanto è stato speso in impianti, macchinari, immobili.',
    ],
    'investimenti in immobilizzazioni finanziarie': [
      'Variazione di partecipazioni e crediti finanziari durevoli.',
      'Investimenti in altre società o prestiti a lungo.',
    ],
    'attività finanziarie a breve e altre': ['Variazione di titoli e attività finanziarie non durevoli.', 'Movimenti di investimenti di liquidità.'],
    'b) flusso degli investimenti': ['Somma di tutti gli investimenti (negativa se si è investito).', 'La cassa usata per prepararsi al futuro.'],
    'variazione dei debiti finanziari (anche verso soci)': [
      'Differenza di debiti verso banche, altri finanziatori e soci.',
      'Positiva: nuovi prestiti; negativa: rimborsi.',
    ],
    'mezzi propri: apporti (+) e dividendi (−)': [
      'Variazione del patrimonio netto non spiegata dall’utile dell’anno.',
      'Versamenti dei soci (entrate) o utili distribuiti (uscite).',
    ],
    'c) flusso dei finanziamenti': [
      'Variazione dei debiti finanziari più apporti e dividendi.',
      'La cassa arrivata da finanziatori e soci, o restituita a loro.',
    ],
    'variazione delle disponibilità liquide (a + b + c)': ['Somma dei tre flussi.', 'Di quanto è cambiata la cassa nell’anno secondo il rendiconto.'],
    'variazione da stato patrimoniale': ['Liquidità di fine anno meno liquidità di inizio anno.', 'Controllo: deve coincidere con la riga sopra.'],
    'flusso di cassa libero operativo (a − investimenti)': [
      'Flusso operativo meno investimenti in immobilizzazioni.',
      'La cassa davvero libera per pagare debiti e soci dopo aver mantenuto l’attività.',
    ],
    // —— diagnosi ——
    'in breve': ['Riassunto delle tre letture sotto.', 'Il quadro in due frasi.'],
    'che cosa ha cambiato il risultato': [
      'La variazione dell’utile scomposta voce per voce: le vendite valgono la differenza di produzione per il margine ' +
        'dell’anno prima; ogni costo vale la differenza tra quanto è costato e quanto sarebbe costato crescendo come le vendite.',
      'Le voci sommate danno la variazione dell’utile: la barra più lunga è ciò che ha pesato di più. Si confronta l’azienda con sé stessa, non con valori ideali.',
    ],
    'da dove arriva e dove va la cassa': [
      'Le voci del rendiconto finanziario dell’ultimo anno, ordinate per importo.',
      'Le voci sommate danno la variazione della liquidità: a destra ciò che ha portato cassa, a sinistra ciò che l’ha assorbita.',
    ],
    'su cosa si spendono i ricavi': [
      'Ogni voce di costo dell’ultimo anno, ordinata per importo; la barra è proporzionale alla voce più grande.',
      'Mostra dove va il denaro incassato: ogni attività ha la sua struttura di costi.',
    ],
    // —— dati ——
    'affidabilità del risultato': [
      'Media pesata di: come è stato letto il dato (XBRL, PDF, scansione), accordo tra due letture, quadrature, completezza e convergenza tra i metodi di stima.',
      'Quanto ci si può fidare dell’analisi: con un PDF scansionato o un solo anno è più bassa.',
    ],
    'controlli di coerenza': [
      'Verifiche contabili: attivo uguale a passivo, totali uguali alla somma delle voci, utile coerente tra stato patrimoniale e conto economico.',
      'Se un controllo non torna, probabilmente un numero è stato letto male: si corregge in questa scheda.',
    ],
    'lettura del dato': [
      '100 se il bilancio è in XBRL, 85 se è un PDF con il testo, 70 se è una scansione letta con l’OCR.',
      'Il formato XBRL è il dato ufficiale; da un PDF o da una scansione un numero può essere letto male.',
    ],
    'doppia lettura in accordo': [
      'Quanto concordano due letture indipendenti dello stesso bilancio (per esempio esercizio corrente in un file e precedente in un altro).',
      'Se due fonti danno lo stesso numero, il numero è quasi certamente giusto.',
    ],
    'quadrature contabili': ['Il punteggio dei controlli di coerenza (totali, attivo e passivo, utile).', 'Se i conti non quadrano, qualche voce va corretta.'],
    'completezza del dato': ['Più alta con più esercizi e con ricavi ed EBITDA leggibili.', 'Con un solo anno non si vedono trend né flussi di cassa.'],
    'convergenza tra i metodi': ['Quanto sono vicini tra loro i valori stimati con metodi diversi.', 'Metodi d’accordo danno una stima più solida.'],
    'bilancio letto': ['Verifica che siano stati trovati stato patrimoniale e conto economico con gli importi.', 'Senza i prospetti non c’è analisi.'],
    'differenza a − b coerente con le voci': [
      'Valore della produzione meno costi della produzione confrontato con la differenza A − B scritta in bilancio.',
      'Se non torna, una voce di costo o di ricavo è stata letta male.',
    ],
    'ebitda non superiore al valore della produzione': [
      'Controlla che il margine lordo non superi ciò che si è prodotto.',
      'Un EBITDA più alto della produzione indica un errore di lettura.',
    ],
    'le voci del passivo sommano al totale': [
      'Somma di patrimonio netto, fondi, TFR, debiti e ratei confrontata con il totale passivo.',
      'Se non torna, manca o è sbagliata una voce del passivo.',
    ],
    'le voci dell’attivo sommano al totale': [
      'Somma di immobilizzazioni, circolante e ratei confrontata con il totale attivo.',
      'Se non torna, manca o è sbagliata una voce dell’attivo.',
    ],
    'margine ebitda plausibile': [
      'Controlla che il margine EBITDA sia in un intervallo realistico.',
      'Valori estremi possono essere veri, ma spesso indicano un numero letto male.',
    ],
    'ponte del patrimonio netto (pn iniziale + utile)': [
      'Patrimonio dell’anno prima più utile dell’anno, confrontato con il patrimonio di fine anno.',
      'Differenze sono normali se ci sono dividendi o versamenti dei soci; altrimenti vanno capite.',
    ],
    'ricavi presenti': ['Verifica che i ricavi delle vendite siano stati letti.', 'Quasi tutti gli indici partono dai ricavi.'],
    'totale attivo = totale passivo': [
      'Confronto tra i due totali dello stato patrimoniale.',
      'Devono essere uguali: se non lo sono, qualcosa è stato letto male.',
    ],
    'utile del conto economico = utile nel patrimonio netto': [
      'L’utile dell’ultima riga del conto economico confrontato con quello scritto nel patrimonio netto.',
      'Devono coincidere: è un controllo di coerenza tra i due prospetti.',
    ],
    'variazione dei ricavi plausibile': [
      'Controlla che i ricavi non cambino in modo estremo tra un anno e l’altro.',
      'Un salto enorme può essere vero (acquisizioni, crisi) ma va verificato.',
    ],
    'i dati dell’analisi (modificabili)': [
      'Le voci lette dal bilancio, con le correzioni fatte qui.',
      'Tutta l’analisi parte da questi numeri: correggerli la ricalcola subito.',
    ],
  };
  const FX = {
    ricavi: 'Variazione del valore della produzione per il margine (valore aggiunto su produzione) dell’anno prima.',
    consumi: 'Costo di quest’anno meno quello che si sarebbe speso se fosse cresciuto come le vendite.',
    servizi: 'Costo di quest’anno meno quello che si sarebbe speso se fosse cresciuto come le vendite.',
    oneriDiversi: 'Costo di quest’anno meno quello che si sarebbe speso se fosse cresciuto come le vendite.',
    personale: 'Differenza del costo del personale rispetto all’anno prima.',
    ammortamenti: 'Differenza di ammortamenti, svalutazioni e accantonamenti rispetto all’anno prima.',
    finanza: 'Differenza della gestione finanziaria (interessi, proventi, rettifiche) rispetto all’anno prima.',
    imposte: 'Differenza delle imposte rispetto all’anno prima.',
    gestione: 'Utile più ammortamenti, svalutazioni e variazione di TFR e fondi.',
    crediti: 'Diminuzione (cassa in entrata) o aumento (cassa assorbita) dei crediti verso clienti.',
    rimanenze: 'Diminuzione o aumento del magazzino rispetto all’anno prima.',
    fornitori: 'Aumento (cassa trattenuta) o diminuzione (cassa pagata) dei debiti verso fornitori.',
    altro: 'Variazione di altri crediti, altri debiti di gestione e ratei e risconti.',
    investimenti: 'Spese per immobilizzazioni (al netto delle cessioni).',
    debiti: 'Nuovi finanziamenti meno rimborsi.',
    soci: 'Versamenti dei soci meno utili o riserve distribuiti.',
  };
  const norm = s =>
    String(s || '')
      .toLowerCase()
      .replace(/['’]/g, '’')
      .replace(/\s+/g, ' ')
      .replace(/\s+\d{4}$/, '')
      .replace(/\s*\(\d{4}.*\)$/, '')
      .replace(/:\s.*$/, '')
      .replace(/\s*\((?:metodo|principio)[^)]*\)$/, '')
      .trim();
  function get(label, ctx) {
    const k = norm(label);
    if (ctx && T[k + '_' + ctx]) return T[k + '_' + ctx];
    if (T[k]) return T[k];
    const k2 = k.replace(/^[−+–-]\s*/, '');
    if (T[k2]) return T[k2];
    for (const key of Object.keys(T)) if (k.startsWith(key + ' ') || k.startsWith(key + ' (')) return T[key];
    return null;
  }
  // voce letta dal bilancio (schema civilistico, dati): spiegazione comune
  const READ = [
    'Importo letto dal bilancio depositato (schema degli articoli 2424 e 2425 del Codice civile), con le eventuali correzioni fatte nella scheda «Dati e controlli».',
    'È il dato di partenza: tutte le riclassificazioni e gli indici si calcolano da qui.',
  ];
  return { get, FX, READ };
})();
