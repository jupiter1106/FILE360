import { Brand } from './00-avvio.js';
import { ExcelKit } from './excel.js';
/* BilancioKit e analisi dei dati del bilancio */
/* =====================================================================
   BilancioKit — il bilancio (da XBRL o da PDF, anche scansionato) in un foglio Excel
   pensato per lavorarci: una colonna con le voci (con la loro gerarchia), una con
   l'esercizio del bilancio, una con l'esercizio precedente; importi come numeri,
   totali in grassetto, variazione assoluta e percentuale calcolate con formule.
   ===================================================================== */
export const BilancioKit = (() => {
  const SECTIONS = [
    [/^stato\s+patrimoniale\b/i, 'Stato patrimoniale'],
    [/^conto\s+economico\b/i, 'Conto economico'],
    [/^rendiconto\s+finanziario\b/i, 'Rendiconto finanziario'],
  ];
  // dove finiscono i prospetti numerici
  const STOP =
    /^(nota\s+integrativa|relazione\s+(sulla|della|del)|parte\s+iniziale|criteri\s+di\s+(valutazione|formazione)|dichiarazione\s+di\s+conformit|il\s+presente\s+bilancio)/i;
  const NOISE =
    /^(pag(\.|ina)?\s*\d+(\s*(di|\/)\s*\d+)?|generato\s+automaticamente|v\.\s*\d+(\.\d+)+|bilancio\s+(di\s+esercizio|abbreviato|ordinario|micro|consolidato)?\s*al\s+\d|importi\s+(in|espressi)|valori\s+(in|espressi)|\(?euro\)?|\(?importi\s+in\s+euro\)?)$/i;
  const YEAR = /^(19|20)\d{2}$/,
    DATEY = /^\d{1,2}[\/.\-]\d{1,2}[\/.\-]((19|20)\d{2})$/;
  const DASH = /^[-–—]+$/;
  const PAGENO = /\bpag(\.|ina)\s*\d+(\s*(di|\/)\s*\d+)?\s*$/i;
  const median = a => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s[s.length >> 1];
  };
  const numOf = f => (f && !f.nil && /^\s*[+-]?\d*\.?\d+\s*$/.test(f.v || '') ? Number(f.v) : null);
  const yearOf = s => {
    const m = String(s || '').match(/((19|20)\d{2})/g);
    return m ? m[m.length - 1] : '';
  };

  /* —— dal file XBRL: i prospetti già ordinati con la loro gerarchia —— */
  function fromXbrl(D) {
    const st = D.blocks.filter(b => b.type === 'stmt');
    if (!st.length) return null;
    const cols = st[0].cols || ['', ''];
    let decimals = 0;
    const sections = st.map(b => ({
      title: b.title,
      rows: b.rows.map(r => {
        if (r.heading) return { label: r.label, depth: r.depth || 0, heading: true, c: r.c };
        const cur = numOf(r.vals[0]),
          prev = numOf(r.vals[1]);
        for (const v of [cur, prev]) if (v != null && !Number.isInteger(v)) decimals = 2;
        return { label: r.label, depth: r.depth || 0, total: !!r.total, cur, prev, c: r.c };
      }),
    }));
    const per = D.P?.cur ? `dal ${D.itDate(D.P.cur.start)} al ${D.itDate(D.P.cur.end)}` : '';
    return {
      company: D.info?.DatiAnagraficiDenominazione || '',
      subtitle: [D.title, D.info?.DatiAnagraficiCodiceFiscale ? 'C.F. ' + D.info.DatiAnagraficiCodiceFiscale : '', per ? 'esercizio ' + per : '']
        .filter(Boolean)
        .join(' · '),
      cols: cols.map(c => (yearOf(c) ? `Esercizio ${yearOf(c)}` : c)),
      dates: cols,
      decimals,
      sections,
    };
  }

  /* —— dal PDF: righe visive della pagina (testo libero + celle delle tabelle sulla stessa riga) —— */
  function visualLines(L) {
    const frag = [];
    for (const l of L.lines || []) {
      const ws = (l.words || []).filter(w => w.t && !w.tab);
      if (ws.length) frag.push({ words: ws, top: l.top, bottom: l.bottom, size: l.size || 10 });
    }
    for (const t of L.tables || [])
      for (const c of t.cells || []) {
        if (c.lines)
          for (const l of c.lines) {
            const ws = (l.words || []).filter(w => w.t);
            if (ws.length) frag.push({ words: ws, top: Math.min(...ws.map(w => w.y0)), bottom: Math.max(...ws.map(w => w.y1)), size: l.size || 10 });
          }
        else
          for (const r of c.rows || []) {
            const ws = (r.words || []).filter(w => w.t);
            if (!ws.length) continue;
            const sz = median(ws.map(w => w.size || 10)) || 10;
            frag.push({ words: ws, top: r.base - sz * 0.85, bottom: r.base + sz * 0.25, size: sz });
          }
      }
    frag.sort((a, b) => a.top + a.bottom - (b.top + b.bottom));
    const out = [];
    for (const f of frag) {
      const l = out.find(
        o =>
          Math.min(o.bottom, f.bottom) - Math.max(o.top, f.top) > Math.min(o.bottom - o.top, f.bottom - f.top) * 0.55 &&
          !o.words.some(q => f.words.some(w => Math.min(q.x1, w.x1) - Math.max(q.x0, w.x0) > 1)),
      );
      if (l) {
        l.words.push(...f.words);
        l.top = Math.min(l.top, f.top);
        l.bottom = Math.max(l.bottom, f.bottom);
      } else out.push({ ...f, words: [...f.words] });
    }
    for (const l of out) {
      l.words.sort((a, b) => a.x0 - b.x0);
      l.text = l.words.reduce((s, w, i) => s + (i && !w.glue ? ' ' : '') + w.t, '').trim();
      l.bold = l.words.filter(w => w.b).length > l.words.length / 2;
    }
    return out.sort((a, b) => a.top - b.top);
  }
  const isAmount = (t, loc) => DASH.test(t) || (ExcelKit.isNumLike(t) && ExcelKit.parseValue(t, loc).t === 'n');
  /* importi in fondo alla riga (a destra), etichetta prima */
  function split(l, W, loc) {
    const ws = l.words;
    let k = ws.length;
    while (k > 0 && ws[k - 1].x0 > W * 0.4 && isAmount(ws[k - 1].t, loc)) k--;
    // «1)» «2.» all'inizio dell'etichetta non sono importi: almeno una parola resta all'etichetta se l'etichetta è solo numeri
    const label = ws.slice(0, k),
      am = ws.slice(k);
    return { label, am };
  }
  function clusters(xs, tol) {
    const s = [...xs].sort((a, b) => a - b),
      out = [];
    for (const x of s) {
      const c = out[out.length - 1];
      if (c && x - c.max <= tol) {
        c.xs.push(x);
        c.max = x;
      } else out.push({ xs: [x], max: x });
    }
    return out.map(c => ({ x: median(c.xs), n: c.xs.length }));
  }
  function depthOf(label) {
    if (/^[A-H]\s*[).]\s|^[A-H]\s*[-–]\s/.test(label)) return 0;
    if (/^(I{1,3}|IV|VI{0,3}|IX|X)\s*[).\-–]\s/.test(label)) return 1;
    if (/^\d{1,2}(\s?(bis|ter|quater))?\s*[).]\s/i.test(label)) return 2;
    if (/^[a-z]\s*\)[\s,]/.test(label)) return 3;
    return null;
  }
  function fromLayouts(Ls, { loc = 'it' } = {}) {
    if (typeof ExcelKit === 'undefined') return null;
    const pages = Ls.map((L, pi) => ({ L, pi, lines: L ? visualLines(L) : [], W: L?.w || 595 }));
    const allText = pages.flatMap(p => p.lines.map(l => l.text)).join('\n');
    if (!/stato\s+patrimoniale|conto\s+economico/i.test(allText)) return null;
    // righe ripetute su più pagine (intestazioni e piè di pagina)
    const rep = new Map();
    for (const p of pages) for (const t of new Set(p.lines.map(l => l.text.replace(/\d+/g, '#')))) rep.set(t, (rep.get(t) || 0) + 1);
    const repeated = t => pages.length >= 3 && (rep.get(t.replace(/\d+/g, '#')) || 0) >= Math.max(2, pages.length * 0.5);
    const secOf = (l, am) => {
      if (am.length || l.text.split(/\s+/).length > 9) return null;
      const t = l.text.replace(/^[\d.\s]+/, '');
      for (const [re, name] of SECTIONS) if (re.test(t)) return name;
      return null;
    };
    // posizioni delle colonne degli importi: per pagina (le pagine possono avere impaginazioni diverse)
    let company = '',
      title = '';
    const sections = [];
    let sec = null,
      cols = null,
      labels = null,
      decimals = 0,
      stopped = false;
    const firstLines = pages[0]?.lines.slice(0, 8) || [];
    for (const l of firstLines) {
      if (!title && /bilancio/i.test(l.text) && /\d{4}/.test(l.text)) title = l.text;
    }
    company =
      (firstLines.find(l => /[A-Za-z]{3}/.test(l.text) && !/bilancio|^pag|stato patrimoniale|conto economico|^\(?euro|^v\.\s*\d/i.test(l.text)) || {}).text ||
      '';
    let lastRow = null;
    for (const p of pages) {
      const parsed = p.lines.map(l => ({ l, ...split(l, p.W, loc) }));
      const amXs = parsed.flatMap(x => x.am.map(w => w.x1));
      let cl = clusters(amXs, 9)
        .filter(c => c.n >= 3)
        .sort((a, b) => b.n - a.n)
        .slice(0, 2)
        .sort((a, b) => a.x - b.x);
      if (cl.length) cols = cl; // altrimenti si tengono quelle della pagina prima
      // fin dove arrivano le etichette: una riga che arriva fin lì è andata a capo
      const lx = parsed
        .filter(x => x.label.length && x.am.length)
        .map(x => x.label[x.label.length - 1].x1)
        .sort((a, b) => a - b);
      const labRight = lx.length ? lx[Math.floor(lx.length * 0.95)] : p.W * 0.6;
      // distanza tipica tra due voci con importi: le righe più vicine sono la stessa voce che va a capo
      const pv = parsed.map((x, i) => (i && x.am.length && parsed[i - 1].am.length ? x.l.top - parsed[i - 1].l.top : 0)).filter(d => d > 3);
      const rowPitch = pv.length >= 3 ? median(pv) : 0;
      for (const x of parsed) {
        const { l, label, am } = x;
        const text = l.text;
        if (!text || NOISE.test(text)) continue;
        // intestazione delle colonne: due anni o due date
        const yw = l.words.map(w => ({ w, y: (w.t.match(DATEY) || [])[1] || (YEAR.test(w.t) ? w.t : null) })).filter(o => o.y);
        if (
          yw.length >= 2 &&
          l.words.length <= 10 &&
          l.words.every(w => yw.some(o => o.w === w) || /^(esercizio|anno|al|euro|corrente|precedente|importi|in|valori|\(?euro\)?|[-–])$/i.test(w.t))
        ) {
          labels = yw.slice(-2).map(o => ({ y: o.y, x: o.w.x1 }));
          continue;
        }
        const sname = secOf(l, am);
        if (!sname && repeated(text) && am.length <= 1) continue; // intestazioni e piè di pagina
        if (PAGENO.test(text) && am.length <= 1) continue;
        if (sname) {
          if (sec && sec.title === sname) continue; // «Stato patrimoniale (segue)» sulla pagina dopo
          if (stopped && sections.some(s => s.title === sname)) continue; // nella nota integrativa: non è il prospetto
          sec = sections.find(s => s.title === sname);
          if (!sec) {
            sec = { title: sname, rows: [], minX: Infinity };
            sections.push(sec);
          }
          lastRow = null;
          continue;
        }
        if (STOP.test(text) && !am.length && text.split(/\s+/).length <= 12) {
          sec = null;
          lastRow = null;
          stopped = true;
          continue;
        }
        if (!sec) continue;
        const lab = label.reduce((s, w, i) => s + (i && !w.glue ? ' ' : '') + w.t, '').trim();
        // importi nelle colonne
        let vals = null;
        if (am.length && cols?.length) {
          vals = [null, null];
          const used = new Set();
          for (const w of am) {
            let best = -1,
              bd = 30;
            cols.forEach((c, i) => {
              const d = Math.abs(c.x - w.x1);
              if (d < bd && !used.has(i)) {
                bd = d;
                best = i;
              }
            });
            if (best < 0) continue;
            used.add(best);
            const v = DASH.test(w.t) ? null : ExcelKit.parseValue(w.t, loc);
            if (v && v.t === 'n') {
              vals[best] = v.v;
              if (!Number.isInteger(v.v)) decimals = 2;
            } else vals[best] = vals[best] ?? null;
          }
          if (cols.length === 1) vals = [vals[0], null];
        } else if (am.length) vals = [ExcelKit.parseValue(am[0].t, loc).v ?? null, am[1] ? (ExcelKit.parseValue(am[1].t, loc).v ?? null) : null];
        const hasVals = !!am.length;
        const x0 = label[0]?.x0 ?? l.words[0].x0;
        const cont =
          /^[a-zàèéìòù(]/.test(lab) &&
          depthOf(lab) == null &&
          lastRow &&
          !/[:.]$/.test(lastRow.label) &&
          lastRow.x1 > labRight - Math.max(60, (labRight - (lastRow.x0 || 0)) * 0.22) &&
          x0 >= lastRow.x0 - 2 &&
          (!rowPitch || lastRow.page !== p.pi || l.top - lastRow.top < rowPitch * 0.92);
        if (!lab && hasVals) {
          // importi su una riga a sé: vanno alla voce sopra
          if (lastRow && lastRow.cur == null && lastRow.prev == null) {
            lastRow.cur = vals[0];
            lastRow.prev = vals[1];
            lastRow.heading = false;
          }
          continue;
        }
        if (cont && (!hasVals || (lastRow.heading && lastRow.cur == null && lastRow.prev == null))) {
          lastRow.label += ' ' + lab;
          lastRow.x1 = label[label.length - 1].x1;
          lastRow.top = l.top;
          if (hasVals) {
            lastRow.cur = vals[0];
            lastRow.prev = vals[1];
            lastRow.heading = false;
          }
          continue;
        }
        const row = {
          label: lab,
          x0,
          top: l.top,
          page: p.pi,
          x1: label.length ? label[label.length - 1].x1 : x0,
          bold: l.bold,
          heading: !hasVals,
          cur: hasVals ? vals[0] : null,
          prev: hasVals ? vals[1] : null,
          pre: depthOf(lab),
        };
        row.total =
          /^totale\b/i.test(lab) || (l.bold && hasVals) || (/utile|perdita|risultato/i.test(lab) && /esercizio/i.test(lab) && hasVals && row.pre == null);
        sec.rows.push(row);
        sec.minX = Math.min(sec.minX, x0);
        lastRow = row;
      }
    }
    // gerarchia: dalle sigle (A), I, 1), a)) e, se mancano, dal rientro del testo
    for (const s of sections) {
      // livelli di rientro: le posizioni distinte d'inizio delle voci (a meno di 3 punti sono la stessa)
      // (se il testo non ha rientri, valgono le sigle: A) I 1) a))
      const lv = [];
      for (const x of s.rows.map(r => r.x0).sort((a, b) => a - b)) if (!lv.length || x - lv[lv.length - 1] > 4) lv.push(x);
      const flat = lv.length < 2;
      for (const r of s.rows) {
        const ind = Math.max(
          0,
          lv.findIndex((x, i) => i === lv.length - 1 || r.x0 < (x + lv[i + 1]) / 2),
        );
        r.depth = Math.min(6, flat ? (r.pre ?? (r.total ? 0 : 1)) : ind);
        delete r.x0;
        delete r.x1;
        delete r.pre;
        delete r.top;
        delete r.page;
      }
      s.rows = s.rows.filter(r => r.label || r.cur != null || r.prev != null);
    }
    const good = sections.filter(s => s.rows.filter(r => r.cur != null || r.prev != null).length >= 4);
    if (!good.length) return null;
    // quale colonna è l'esercizio corrente: quella con l'anno più recente (di solito la prima)
    let names = ['Esercizio corrente', 'Esercizio precedente'];
    if (labels && labels.length === 2) {
      const [a, b] = labels;
      if (+a.y < +b.y) {
        for (const s of good) for (const r of s.rows) [r.cur, r.prev] = [r.prev, r.cur];
        names = [`Esercizio ${b.y}`, `Esercizio ${a.y}`];
      } else names = [`Esercizio ${a.y}`, `Esercizio ${b.y}`];
    }
    const sub = company && title.startsWith(company) ? title.slice(company.length).replace(/^[\s·\-–]+/, '') : title;
    return { company, subtitle: sub, cols: names, decimals, sections: good, fromPdf: true };
  }

  /* —— il foglio Excel (colori e carattere di file360) —— */
  function sheet(model, { name = 'Bilancio' } = {}) {
    const B = Brand.C,
      FONT = 'Instrument Sans';
    const rows = [];
    const S = (v, o = {}) => ({ t: 's', v: v ?? '', font: FONT, ...o });
    const NF = model.decimals ? '#,##0.00;-#,##0.00' : '#,##0;-#,##0';
    const NFV = model.decimals ? '#,##0.00;[Red]-#,##0.00' : '#,##0;[Red]-#,##0';
    rows.push([S(model.company || 'Bilancio', { bold: true, size: 16, color: B.ink })]);
    rows.push([S(model.subtitle || '', { size: 10, color: B.muted })]);
    rows.push([
      S('Importi in euro · variazione e variazione % sono formule: puoi modificarle o aggiungerne altre · creato con file360', {
        size: 8.5,
        italic: true,
        color: B.muted,
      }),
    ]);
    const HB = { b: 'medium' };
    const H = (v, o = {}) => S(v, { bold: true, fill: B.ink, color: '#FFFFFF', border: HB, valign: 'center', size: 10.5, ...o });
    rows.push([
      H('Voce'),
      H(model.cols[0], { align: 'right' }),
      H(model.cols[1], { align: 'right' }),
      H('Variazione', { align: 'right', fill: B.ink2 }),
      H('Var. %', { align: 'right', fill: B.ink2 }),
    ]);
    const heights = [26, 16, 14, 24];
    let longest = 20;
    for (const s of model.sections) {
      rows.push([]);
      heights.push(10);
      const band = o => S('', { fill: B.soft, ...o });
      rows.push([S(s.title.toUpperCase(), { bold: true, fill: B.soft, color: B.accent2, size: 11, valign: 'center' }), band(), band(), band(), band()]);
      heights.push(21);
      for (const r of s.rows) {
        const ri = rows.length + 1; // riga di Excel (da 1)
        const d = Math.max(0, Math.min(6, r.depth || 0));
        longest = Math.max(longest, r.label.length + d * 2);
        const bold = r.total || (r.heading && d === 0);
        const lab = S(r.label, { bold, italic: r.heading && d > 0, indent: d, color: r.heading && d > 0 ? B.ink2 : B.ink });
        if (r.heading && r.cur == null && r.prev == null) {
          rows.push([lab]);
          heights.push(null);
          continue;
        }
        const bt = r.total ? { t: 'thin' } : undefined;
        const n = v => (v == null ? S('', { border: bt }) : { t: 'n', v, fmt: NF, bold, border: bt, font: FONT, color: B.ink });
        const both = r.cur != null && r.prev != null;
        const dv = both ? Math.round((r.cur - r.prev) * 100) / 100 : null;
        const pv = both && r.prev !== 0 ? (r.cur - r.prev) / Math.abs(r.prev) : null;
        rows.push([
          lab,
          n(r.cur),
          n(r.prev),
          both ? { t: 'n', f: `B${ri}-C${ri}`, v: dv, fmt: NFV, bold, color: B.muted, border: bt, font: FONT } : S('', { border: bt }),
          both
            ? pv == null
              ? { t: 's', f: `IF(C${ri}=0,"",(B${ri}-C${ri})/ABS(C${ri}))`, v: '', border: bt, font: FONT }
              : {
                  t: 'n',
                  f: `IF(C${ri}=0,"",(B${ri}-C${ri})/ABS(C${ri}))`,
                  v: Math.round(pv * 1e6) / 1e6,
                  fmt: '0.0%;[Red]-0.0%',
                  color: B.muted,
                  bold,
                  border: bt,
                  font: FONT,
                }
            : S('', { border: bt }),
        ]);
        heights.push(null);
      }
    }
    return {
      name,
      rows,
      heights,
      widths: [Math.max(46, Math.min(95, longest * 1.02 + 3)), 18, 18, 16, 10],
      freeze: 4,
      fit: true,
      paper: 9,
      margins: 0.4,
      bilancio: true,
      tabColor: B.accent,
      noGrid: true,
    };
  }
  /* è un bilancio? (testo delle prime pagine) */
  const looksLike = text => /stato\s+patrimoniale/i.test(text) && /(conto\s+economico|totale\s+(attivo|passivo))/i.test(text);
  return { fromXbrl, fromLayouts, sheet, looksLike, visualLines };
})();

/* =====================================================================
   Dati di riferimento per l’analisi di bilancio (dal progetto DeltaFinance):
   settori Damodaran Europa (beta, struttura del debito, aliquota, costo del capitale,
   multipli EV/EBITDA ed EV/EBIT), corrispondenza ATECO 2007 → settore, tasso privo di rischio.
   ===================================================================== */
export const AnalisiDati = {
  'fonte': 'Damodaran, dati settoriali Europa (gennaio 2025); Rendistato Banca d’Italia 2025',
  'campi': ['nome', 'imprese', 'betaUnlevered', 'debitoSuEquity', 'aliquota', 'costoEquity', 'wacc', 'evEbitda', 'evEbit'],
  'settori': {
    'Advertising': ['Pubblicità', 84, 0.613, 0.6035, 0.1543, 0.0732, 0.0572, 15.27, 25.74],
    'Aerospace/Defense': ['Aerospazio e difesa', 49, 1.1148, 0.2196, 0.1488, 0.0976, 0.0855, 11.76, 17.67],
    'Air Transport': ['Trasporto aereo', 39, 0.6116, 0.8417, 0.1786, 0.0799, 0.0574, 30.18, null],
    'Apparel': ['Abbigliamento e tessile', 124, 0.8806, 0.2317, 0.1577, 0.0816, 0.072, 18.87, 22.36],
    'Auto & Truck': ['Autoveicoli', 25, 0.6799, 1.6515, 0.1671, 0.1123, 0.0614, 8.32, 11.33],
    'Auto Parts': ['Componentistica auto', 55, 1.1867, 0.559, 0.2124, 0.1214, 0.0888, 7.6, 12.79],
    'Bank (Money Center)': ['Banche', 122, 0.2555, 5.348, 0.193, 0.0981, 0.0413, null, null],
    'Banks (Regional)': ['Banche regionali', 69, 0.1626, 2.6565, 0.1898, 0.0491, 0.0326, null, null],
    'Beverage (Alcoholic)': ['Bevande alcoliche', 51, 0.4466, 0.4412, 0.1756, 0.0552, 0.0477, 15.1, 19.18],
    'Beverage (Soft)': ['Bevande analcoliche', 16, 0.5013, 0.2814, 0.1567, 0.0559, 0.0503, 15.82, 21.54],
    'Broadcasting': ['Radio e televisione', 23, 0.9887, 0.3116, 0.1856, 0.0929, 0.0781, 6.96, 8.53],
    'Brokerage & Investment Banking': ['Intermediazione finanziaria', 69, 0.5752, 0.3061, 0.127, 0.062, 0.0546, 22.32, 23.46],
    'Building Materials': ['Materiali da costruzione', 86, 0.8259, 0.2942, 0.1621, 0.0801, 0.0689, 14.86, 19.0],
    'Business & Consumer Services': ['Servizi alle imprese e alle persone', 207, 0.8396, 0.3318, 0.17, 0.0826, 0.0697, 18.03, 26.04],
    'Cable TV': ['TV via cavo', 8, 0.4672, 2.0064, 0.2047, 0.0909, 0.0507, 7.41, 12.23],
    'Chemical (Basic)': ['Chimica di base', 53, 0.6732, 0.4761, 0.1348, 0.0746, 0.0604, 9.14, 11.77],
    'Chemical (Diversified)': ['Chimica diversificata', 7, 1.3897, 0.3761, 0.1625, 0.127, 0.0995, 5.54, 7.64],
    'Chemical (Specialty)': ['Chimica specialistica', 95, 1.0383, 0.22, 0.1287, 0.0922, 0.0811, 14.44, 20.99],
    'Coal & Related Energy': ['Carbone ed energia', 16, 0.9365, 0.2198, 0.0817, 0.0851, 0.0758, 4.97, 38.63],
    'Computer Services': ['Servizi informatici', 204, 0.9265, 0.1699, 0.1825, 0.0822, 0.0747, 19.84, 24.53],
    'Computers/Peripherals': ['Computer e periferiche', 38, 1.2258, 0.2244, 0.1064, 0.1057, 0.0925, 11.99, 14.57],
    'Construction Supplies': ['Forniture per l’edilizia', 111, 0.8681, 0.4971, 0.1452, 0.0914, 0.0713, 9.68, 14.46],
    'Diversified': ['Diversificato', 65, 0.8672, 0.6084, 0.1458, 0.0959, 0.0712, 8.77, 9.77],
    'Drugs (Biotechnology)': ['Biotecnologie', 202, 1.3394, 0.115, 0.0155, 0.1069, 0.0993, 22.2, null],
    'Drugs (Pharmaceutical)': ['Farmaceutico', 116, 0.9869, 0.2127, 0.0753, 0.0883, 0.0787, 13.25, 15.61],
    'Education': ['Istruzione', 12, 0.5603, 1.7257, 0.0953, 0.0978, 0.0573, 15.52, 19.42],
    'Electrical Equipment': ['Apparecchiature elettriche', 131, 1.1292, 0.2371, 0.1095, 0.0995, 0.0869, 18.87, 30.03],
    'Electronics (Consumer & Office)': ['Elettronica di consumo', 17, 1.2725, 0.0898, 0.1246, 0.101, 0.0955, 15.27, 19.42],
    'Electronics (General)': ['Elettronica', 160, 1.1491, 0.1593, 0.1195, 0.0968, 0.0881, 20.41, 27.97],
    'Engineering/Construction': ['Costruzioni e ingegneria', 139, 0.7045, 0.7857, 0.1711, 0.0873, 0.0624, 10.33, 18.82],
    'Entertainment': ['Intrattenimento', 152, 0.973, 0.3167, 0.0808, 0.092, 0.078, 23.86, 59.51],
    'Environmental & Waste Services': ['Ambiente e rifiuti', 49, 0.7567, 0.3625, 0.1303, 0.0774, 0.0658, 16.74, 26.56],
    'Farming/Agriculture': ['Agricoltura', 47, 0.4132, 1.1224, 0.1577, 0.0656, 0.0471, 10.3, 13.96],
    'Financial Svcs. (Non-bank & Insurance)': ['Servizi finanziari', 127, 0.1884, 5.7319, 0.1396, 0.0807, 0.0407, 23.04, 29.09],
    'Food Processing': ['Alimentare', 144, 0.6097, 0.2116, 0.1477, 0.0618, 0.0564, 17.35, 23.08],
    'Food Wholesalers': ['Commercio all’ingrosso alimentare', 11, 0.1429, 5.7491, 0.248, 0.066, 0.0359, 8.47, 13.27],
    'Furn/Home Furnishings': ['Mobili e arredamento', 44, 0.8605, 0.4112, 0.1612, 0.0874, 0.0717, 7.9, 10.1],
    'Green & Renewable Energy': ['Energie rinnovabili', 48, 0.5657, 0.8147, 0.1814, 0.0746, 0.0549, 18.79, 38.31],
    'Healthcare Products': ['Prodotti medicali', 183, 1.1189, 0.1331, 0.0639, 0.0934, 0.0864, 22.16, 31.51],
    'Healthcare Support Services': ['Servizi sanitari', 46, 0.6107, 0.7898, 0.1697, 0.0783, 0.0573, 9.98, 13.73],
    'Heathcare Information and Technology': ['Informatica sanitaria', 93, 1.0009, 0.1569, 0.0985, 0.0867, 0.0795, 30.3, 44.41],
    'Homebuilding': ['Costruzione di edifici', 45, 0.9786, 0.0831, 0.1937, 0.0818, 0.0779, 8.24, 8.4],
    'Hospitals/Healthcare Facilities': ['Ospedali e strutture sanitarie', 31, 0.3569, 1.4415, 0.1653, 0.0646, 0.0445, 19.76, 36.8],
    'Hotel/Gaming': ['Alberghi e turismo', 109, 0.6431, 0.6527, 0.1156, 0.0774, 0.0601, 20.0, null],
    'Household Products': ['Prodotti per la casa', 72, 0.7619, 0.1695, 0.1334, 0.071, 0.0651, 18.81, 22.38],
    'Information Services': ['Servizi di informazione', 30, 0.9555, 0.1182, 0.103, 0.0819, 0.0768, 44.61, 70.31],
    'Insurance (General)': ['Assicurazioni', 45, 0.6706, 0.4545, 0.1919, 0.0737, 0.0589, 7.86, 8.72],
    'Insurance (Life)': ['Assicurazioni vita', 20, 0.6278, 1.1776, 0.1823, 0.0913, 0.0585, 14.36, 15.72],
    'Insurance (Prop/Cas.)': ['Assicurazioni danni', 16, 0.6448, 0.2301, 0.1888, 0.0648, 0.0577, 12.15, 12.84],
    'Investments & Asset Management': ['Gestione del risparmio', 337, 0.6818, 0.3011, 0.07, 0.0697, 0.0607, 10.9, 10.99],
    'Machinery': ['Macchinari', 214, 1.1652, 0.1621, 0.167, 0.098, 0.0886, 16.99, 22.19],
    'Metals & Mining': ['Metalli e attività estrattive', 101, 0.9696, 0.4129, 0.0817, 0.0961, 0.0779, 4.34, 5.98],
    'Office Equipment & Services': ['Forniture per ufficio', 26, 0.8731, 0.4735, 0.1301, 0.0909, 0.0715, 5.09, 6.13],
    'Oil/Gas (Integrated)': ['Petrolio e gas (integrato)', 14, 0.8909, 0.5484, 0.3084, 0.0955, 0.0725, 5.52, 21.19],
    'Oil/Gas (Production and Exploration)': ['Estrazione di petrolio e gas', 110, 0.834, 1.1087, 0.0822, 0.1123, 0.071, 4.9, 10.42],
    'Oil/Gas Distribution': ['Distribuzione di gas', 27, 0.7115, 1.0342, 0.0605, 0.0962, 0.0644, 13.52, 43.25],
    'Oilfield Svcs/Equip.': ['Servizi per l’estrazione', 68, 1.0947, 0.522, 0.1064, 0.1116, 0.0849, 6.98, 12.71],
    'Packaging & Container': ['Imballaggi', 51, 0.7869, 0.5347, 0.1464, 0.0861, 0.0668, 10.9, 17.54],
    'Paper/Forest Products': ['Carta e legno', 36, 0.8668, 0.299, 0.1715, 0.0833, 0.0712, 10.74, 15.33],
    'Power': ['Energia elettrica', 71, 0.5406, 0.7689, 0.1827, 0.071, 0.0535, 9.37, 18.14],
    'Precious Metals': ['Metalli preziosi', 59, 0.9184, 0.291, 0.0829, 0.0868, 0.0749, 3.42, 5.31],
    'Publishing & Newspapers': ['Editoria', 89, 0.5813, 0.5066, 0.1335, 0.0678, 0.0553, 15.35, 28.1],
    'R.E.I.T.': ['Fondi immobiliari', 169, 0.3567, 0.7496, 0.0271, 0.0531, 0.0416, 27.7, 27.86],
    'Real Estate (Development)': ['Sviluppo immobiliare', 60, 0.4958, 0.7684, 0.1364, 0.0667, 0.051, 12.48, 13.95],
    'Real Estate (General/Diversified)': ['Immobiliare', 66, 0.4129, 0.9696, 0.1249, 0.0626, 0.0469, 35.79, 40.1],
    'Real Estate (Operations & Services)': ['Servizi immobiliari', 246, 0.2998, 0.8416, 0.1353, 0.0489, 0.0406, 31.93, 33.42],
    'Recreation': ['Sport e tempo libero', 59, 0.6484, 0.3599, 0.188, 0.069, 0.0589, 18.75, 61.46],
    'Reinsurance': ['Riassicurazione', 4, 0.8306, 0.2374, 0.1828, 0.0783, 0.0683, 11.24, 12.11],
    'Restaurant/Dining': ['Ristorazione', 40, 0.642, 0.4331, 0.1363, 0.0707, 0.0586, 25.53, null],
    'Retail (Automotive)': ['Commercio di autoveicoli', 25, 0.4039, 1.3328, 0.1564, 0.0685, 0.0469, 6.69, 9.57],
    'Retail (Building Supply)': ['Commercio di materiali edili', 22, 0.5098, 1.2524, 0.1571, 0.0795, 0.0523, 7.61, 9.11],
    'Retail (Distributors)': ['Commercio all’ingrosso', 112, 0.5866, 0.6852, 0.17, 0.0731, 0.0559, 15.4, 19.09],
    'Retail (General)': ['Commercio al dettaglio', 16, 0.3564, 1.7805, 0.1919, 0.0701, 0.0448, 10.46, 14.78],
    'Retail (Grocery and Food)': ['Commercio alimentare', 27, 0.4162, 1.1792, 0.1885, 0.067, 0.0473, 10.62, 15.05],
    'Retail (Online)': ['Commercio online', 79, 1.1739, 0.0641, 0.0978, 0.0933, 0.0897, 22.27, null],
    'Retail (Special Lines)': ['Commercio specializzato', 72, 0.8524, 0.3413, 0.1553, 0.084, 0.0712, 14.2, 23.4],
    'Rubber& Tires': ['Gomma e pneumatici', 8, 0.8778, 0.5587, 0.13, 0.0948, 0.0703, 7.43, 11.43],
    'Semiconductor': ['Semiconduttori', 34, 1.6638, 0.1609, 0.0822, 0.1316, 0.1181, 16.26, 28.08],
    'Semiconductor Equip': ['Macchine per semiconduttori', 19, 2.0282, 0.0337, 0.0692, 0.1443, 0.1407, 39.31, 43.78],
    'Shipbuilding & Marine': ['Cantieristica navale', 62, 0.8449, 0.8893, 0.0876, 0.1049, 0.0714, 6.54, 8.17],
    'Shoe': ['Calzature', 8, 1.5949, 0.3371, 0.2506, 0.1401, 0.1125, 35.41, 50.07],
    'Software (Entertainment)': ['Videogiochi', 46, 1.2537, 0.0679, 0.079, 0.0985, 0.0944, 37.98, 119.99],
    'Software (Internet)': ['Software e internet', 30, 0.8951, 0.1784, 0.0802, 0.0804, 0.0734, 21.86, 124.86],
    'Software (System & Application)': ['Software', 283, 1.0471, 0.1252, 0.0959, 0.0882, 0.0822, 27.92, 37.47],
    'Steel': ['Siderurgia', 55, 0.8725, 0.7645, 0.1186, 0.1027, 0.0715, 3.12, 3.87],
    'Telecom (Wireless)': ['Telefonia mobile', 13, 0.4457, 1.3229, 0.1307, 0.0734, 0.0491, 8.0, 19.23],
    'Telecom. Equipment': ['Apparati per telecomunicazioni', 56, 1.0921, 0.257, 0.1047, 0.0979, 0.0848, 9.45, 11.9],
    'Telecom. Services': ['Telecomunicazioni', 78, 0.4024, 1.1796, 0.156, 0.0655, 0.0466, 6.99, 15.59],
    'Tobacco': ['Tabacco', 6, 0.3881, 0.6272, 0.2132, 0.0538, 0.0433, 8.35, 9.19],
    'Transportation': ['Trasporti e logistica', 37, 0.5634, 0.9001, 0.2008, 0.0766, 0.0549, 10.65, 14.96],
    'Transportation (Railroads)': ['Trasporto ferroviario', 5, 0.4279, 1.5038, 0.2273, 0.0748, 0.0483, 5.04, 8.99],
    'Trucking': ['Autotrasporto', 26, 0.4201, 2.1215, 0.1717, 0.0859, 0.0483, 15.03, 25.31],
    'Utility (General)': ['Servizi di pubblica utilità', 21, 0.3828, 0.9962, 0.2301, 0.0599, 0.0432, 8.24, 13.16],
    'Utility (Water)': ['Servizio idrico', 10, 0.2764, 1.0015, 0.2238, 0.0487, 0.0375, 15.52, 27.21],
    'Total Market (without financials)': ['Mercato europeo (media)', 5897, 0.7985, 0.4606, 0.1281, 0.0843, 0.0683, 11.86, 18.27],
  },
  'div': {
    '01': 'Farming/Agriculture',
    '02': 'Paper/Forest Products',
    '03': 'Farming/Agriculture',
    '05': 'Coal & Related Energy',
    '06': 'Oil/Gas (Production and Exploration)',
    '07': 'Metals & Mining',
    '08': 'Metals & Mining',
    '09': 'Oilfield Svcs/Equip.',
    '10': 'Food Processing',
    '11': 'Beverage (Alcoholic)',
    '12': 'Tobacco',
    '13': 'Apparel',
    '14': 'Apparel',
    '15': 'Apparel',
    '16': 'Paper/Forest Products',
    '17': 'Paper/Forest Products',
    '18': 'Publishing & Newspapers',
    '19': 'Oil/Gas (Integrated)',
    '20': 'Chemical (Basic)',
    '21': 'Drugs (Pharmaceutical)',
    '22': 'Rubber& Tires',
    '23': 'Building Materials',
    '24': 'Steel',
    '25': 'Metals & Mining',
    '26': 'Electronics (General)',
    '27': 'Electrical Equipment',
    '28': 'Machinery',
    '29': 'Auto Parts',
    '30': 'Aerospace/Defense',
    '31': 'Furn/Home Furnishings',
    '32': 'Healthcare Products',
    '33': 'Machinery',
    '35': 'Power',
    '36': 'Utility (Water)',
    '37': 'Environmental & Waste Services',
    '38': 'Environmental & Waste Services',
    '39': 'Environmental & Waste Services',
    '41': 'Homebuilding',
    '42': 'Engineering/Construction',
    '43': 'Engineering/Construction',
    '45': 'Retail (Automotive)',
    '46': 'Retail (Distributors)',
    '47': 'Retail (General)',
    '49': 'Transportation',
    '50': 'Transportation',
    '51': 'Air Transport',
    '52': 'Transportation',
    '53': 'Transportation',
    '55': 'Hotel/Gaming',
    '56': 'Restaurant/Dining',
    '58': 'Publishing & Newspapers',
    '59': 'Entertainment',
    '60': 'Broadcasting',
    '61': 'Telecom. Services',
    '62': 'Computer Services',
    '63': 'Information Services',
    '64': 'Bank (Money Center)',
    '65': 'Insurance (General)',
    '66': 'Investments & Asset Management',
    '68': 'Real Estate (Development)',
    '69': 'Business & Consumer Services',
    '70': 'Business & Consumer Services',
    '71': 'Engineering/Construction',
    '72': 'Healthcare Products',
    '73': 'Advertising',
    '74': 'Business & Consumer Services',
    '75': 'Healthcare Support Services',
    '77': 'Business & Consumer Services',
    '78': 'Business & Consumer Services',
    '79': 'Hotel/Gaming',
    '80': 'Business & Consumer Services',
    '81': 'Business & Consumer Services',
    '82': 'Business & Consumer Services',
    '85': 'Education',
    '86': 'Hospitals/Healthcare Facilities',
    '87': 'Healthcare Support Services',
    '88': 'Healthcare Support Services',
    '90': 'Entertainment',
    '91': 'Entertainment',
    '92': 'Hotel/Gaming',
    '93': 'Recreation',
    '94': 'Business & Consumer Services',
    '95': 'Business & Consumer Services',
    '96': 'Business & Consumer Services',
  },
  'cat': {
    '1041': 'Food Processing',
    '1051': 'Food Processing',
    '1061': 'Food Processing',
    '1071': 'Food Processing',
    '1102': 'Beverage (Alcoholic)',
    '1105': 'Beverage (Alcoholic)',
    '1107': 'Beverage (Soft)',
    '1320': 'Apparel',
    '1812': 'Publishing & Newspapers',
    '2059': 'Chemical (Specialty)',
    '2110': 'Drugs (Pharmaceutical)',
    '2120': 'Drugs (Pharmaceutical)',
    '2363': 'Building Materials',
    '2511': 'Steel',
    '2562': 'Machinery',
    '2611': 'Semiconductor',
    '2620': 'Computers/Peripherals',
    '2630': 'Telecom. Equipment',
    '2710': 'Electrical Equipment',
    '2899': 'Machinery',
    '2910': 'Auto & Truck',
    '2930': 'Auto Parts',
    '3030': 'Aerospace/Defense',
    '3315': 'Shipbuilding & Marine',
    '4711': 'Retail (Grocery and Food)',
    '4791': 'Retail (Special Lines)',
    '5510': 'Hotel/Gaming',
    '5610': 'Restaurant/Dining',
    '5811': 'Publishing & Newspapers',
    '5813': 'Publishing & Newspapers',
    '5821': 'Software (Entertainment)',
    '5829': 'Software (System & Application)',
    '6010': 'Broadcasting',
    '6020': 'Broadcasting',
    '6110': 'Telecom. Services',
    '6120': 'Telecom (Wireless)',
    '6201': 'Software (System & Application)',
    '6202': 'Computer Services',
    '6311': 'Information Services',
    '6411': 'Bank (Money Center)',
    '6419': 'Banks (Regional)',
    '6491': 'Financial Svcs. (Non-bank & Insurance)',
    '6499': 'Brokerage & Investment Banking',
    '6511': 'Insurance (Life)',
    '6512': 'Insurance (General)',
    '6520': 'Reinsurance',
    '6630': 'Investments & Asset Management',
    '6810': 'Real Estate (Operations & Services)',
    '6820': 'R.E.I.T.',
    '6831': 'Real Estate (Operations & Services)',
    '6832': 'Real Estate (Operations & Services)',
    '7211': 'Drugs (Biotechnology)',
    '7311': 'Advertising',
    '7912': 'Hotel/Gaming',
    '8610': 'Hospitals/Healthcare Facilities',
    '8621': 'Healthcare Support Services',
    '9101': 'Education',
    '9311': 'Recreation',
    '9312': 'Recreation',
    '9319': 'Recreation',
    '9329': 'Recreation',
  },
  'ateco': [
    ['01.11', 'Coltivazione di cereali, legumi'],
    ['01.13', 'Coltivazione di ortaggi e meloni'],
    ['01.21', 'Coltivazione di uva'],
    ['01.41', 'Allevamento di bovini da latte'],
    ['01.50', 'Coltivazioni agricole e allevamento (attività mista)'],
    ['02.10', 'Silvicoltura'],
    ['03.11', 'Pesca marina'],
    ['05.10', 'Estrazione di antracite'],
    ['06.10', 'Estrazione di petrolio greggio'],
    ['06.20', 'Estrazione di gas naturale'],
    ['08.11', 'Estrazione di pietre ornamentali'],
    ['10.11', 'Lavorazione e conservazione di carne'],
    ['10.20', 'Lavorazione di pesce, crostacei'],
    ['10.31', 'Lavorazione e conservazione di patate'],
    ['10.32', 'Produzione di succhi di frutta e di ortaggi'],
    ['10.39', 'Lavorazione e conservazione di frutta e ortaggi'],
    ['10.41', 'Produzione di oli e grassi vegetali e animali'],
    ['10.42', 'Produzione di margarina e di grassi commestibili simili'],
    ['10.51', 'Lattiero-casearia'],
    ['10.52', 'Produzione di gelati'],
    ['10.61', 'Lavorazione delle granaglie'],
    ['10.71', 'Pane, pasticceria fresca'],
    ['10.72', 'Produzione di fette biscottate, biscotti, prodotti pasticceria conservati'],
    ['10.73', 'Produzione di paste alimentari'],
    ['10.81', 'Produzione di zucchero'],
    ['10.82', 'Produzione di cacao, cioccolato, caramelle e confetterie'],
    ['10.83', 'Lavorazione di tè e caffè'],
    ['10.84', 'Produzione di condimenti e spezie'],
    ['10.85', 'Pasti e piatti preparati'],
    ['10.86', 'Produzione di alimenti omogeneizzati e dietetici'],
    ['10.89', 'Produzione di altri prodotti alimentari nca'],
    ['10.91', 'Produzione di mangimi per animali da allevamento'],
    ['10.92', 'Produzione di alimenti per animali domestici'],
    ['11.01', 'Distillazione, rettifica e miscelatura di alcolici'],
    ['11.02', 'Vini da uve'],
    ['11.05', 'Birra'],
    ['11.07', 'Industria delle bibite analcoliche, acque minerali'],
    ['12.00', 'Industria del tabacco'],
    ['13.10', 'Preparazione e filatura fibre tessili'],
    ['13.20', 'Tessitura'],
    ['13.30', 'Finissaggio dei tessili'],
    ['13.91', 'Fabbricazione di tessuti a maglia'],
    ['13.92', 'Confezionamento di articoli tessili (esclusi gli articoli di vestiario)'],
    ['13.99', 'Fabbricazione di altri prodotti tessili nca'],
    ['14.11', 'Confezione di abbigliamento in pelle'],
    ['14.12', 'Confezione di indumenti da lavoro'],
    ['14.13', 'Confezione indumenti esterni'],
    ['14.14', 'Confezione di biancheria intima'],
    ['14.19', 'Confezione altri articoli di abbigliamento'],
    ['14.31', 'Fabbricazione di calze, calzini e simili'],
    ['14.39', 'Fabbricazione di altri articoli di maglieria'],
    ['15.11', 'Preparazione e concia del cuoio e pelliccia'],
    ['15.12', 'Fabbricazione di articoli da viaggio, borse e simili in cuoio e simili'],
    ['15.20', 'Calzature'],
    ['16.10', 'Taglio e piallatura del legno'],
    ['16.23', "Elementi in legno per l'edilizia"],
    ['17.12', 'Carta e cartone'],
    ['18.12', 'Altra stampa'],
    ['20.13', 'Prodotti chimici inorganici'],
    ['20.30', 'Pitture, vernici, smalti'],
    ['20.41', 'Saponi e detergenti'],
    ['20.59', 'Altri prodotti chimici'],
    ['21.10', 'Prodotti farmaceutici di base'],
    ['21.20', 'Medicinali e preparati farmaceutici'],
    ['22.11', "Pneumatici e camere d'aria"],
    ['22.21', 'Lastre, fogli, tubi in plastica'],
    ['22.29', 'Altri articoli in plastica'],
    ['23.11', 'Vetro piano'],
    ['23.51', 'Cemento'],
    ['23.61', 'Prodotti in calcestruzzo per edilizia'],
    ['24.10', 'Siderurgia'],
    ['24.20', 'Tubi, condotti, profilati in acciaio'],
    ['25.11', 'Strutture metalliche e parti'],
    ['25.62', 'Lavori di meccanica generale'],
    ['26.11', 'Componenti elettronici'],
    ['26.20', 'Computer e periferiche'],
    ['26.30', 'Apparecchi per telecomunicazioni'],
    ['26.51', 'Strumenti di misurazione'],
    ['27.11', 'Motori, generatori, trasformatori elettrici'],
    ['27.51', 'Elettrodomestici'],
    ['28.11', 'Motori e turbine'],
    ['28.30', 'Macchine per agricoltura'],
    ['28.41', 'Macchine utensili (formatura metalli)'],
    ['28.99', 'Altre macchine per impieghi speciali'],
    ['29.10', 'Autoveicoli'],
    ['29.32', 'Parti e accessori per autoveicoli'],
    ['30.30', 'Aeromobili e veicoli spaziali'],
    ['31.01', 'Mobili per ufficio e negozi'],
    ['31.09', 'Altri mobili'],
    ['32.50', 'Strumenti e forniture mediche'],
    ['33.12', 'Riparazione di macchinari'],
    ['33.20', 'Installazione macchine industriali'],
    ['35.11', 'Produzione di energia elettrica'],
    ['35.14', 'Commercio di energia elettrica'],
    ['35.21', 'Produzione di gas'],
    ['36.00', 'Raccolta, trattamento e fornitura acqua'],
    ['37.00', 'Gestione reti fognarie'],
    ['38.11', 'Raccolta rifiuti non pericolosi'],
    ['38.32', 'Recupero per riciclaggio materiale metallico'],
    ['41.10', 'Sviluppo progetti immobiliari (senza costruzione)'],
    ['41.20', 'Costruzione edifici'],
    ['42.11', 'Costruzione strade, autostrade'],
    ['42.21', 'Opere per trasporto fluidi'],
    ['43.21', 'Installazione impianti elettrici'],
    ['43.22', 'Impianti idraulici, riscaldamento, condizionamento'],
    ['43.34', 'Tinteggiatura, posa vetri'],
    ['45.11', 'Commercio autovetture'],
    ['45.20', 'Manutenzione e riparazione autoveicoli'],
    ['45.32', 'Commercio al dettaglio parti auto'],
    ['46.18', 'Intermediari del commercio specializzati'],
    ['46.31', "Commercio all'ingrosso frutta e ortaggi"],
    ['46.46', "Commercio all'ingrosso prodotti farmaceutici"],
    ['46.49', "Commercio all'ingrosso altri beni di consumo"],
    ['46.51', "Commercio all'ingrosso computer e software"],
    ['46.69', "Commercio all'ingrosso altre macchine"],
    ['46.90', "Commercio all'ingrosso non specializzato"],
    ['47.11', 'Commercio al dettaglio non specializzato (alimentari, supermercati)'],
    ['47.19', 'Commercio al dettaglio non specializzato'],
    ['47.30', 'Commercio al dettaglio carburanti'],
    ['47.42', 'Commercio al dettaglio telecomunicazioni'],
    ['47.71', 'Commercio al dettaglio abbigliamento'],
    ['47.91', 'Commercio al dettaglio online (e-commerce)'],
    ['49.20', 'Trasporto ferroviario merci'],
    ['49.41', 'Trasporto merci su strada'],
    ['50.10', 'Trasporto marittimo passeggeri'],
    ['51.10', 'Trasporto aereo passeggeri'],
    ['52.10', 'Magazzinaggio e custodia'],
    ['52.29', 'Altre attività di supporto ai trasporti'],
    ['53.10', 'Poste nazionali'],
    ['53.20', 'Altre attività postali e di corriere'],
    ['55.10', 'Alberghi'],
    ['55.20', 'Alloggi per vacanze e brevi soggiorni (B&B, case vacanze, residence)'],
    ['55.30', 'Aree di campeggio e aree attrezzate per camper e roulotte'],
    ['55.90', 'Altri alloggi (foresterie, alloggi universitari)'],
    ['56.10', 'Ristoranti, attività di ristorazione mobile'],
    ['56.21', 'Catering per eventi, banqueting'],
    ['56.29', 'Mense, catering continuativo su base contrattuale'],
    ['56.30', 'Bar e altri esercizi simili senza cucina'],
    ['58.11', 'Edizione di libri'],
    ['58.13', 'Edizione di quotidiani'],
    ['58.21', 'Edizione di giochi per computer'],
    ['58.29', 'Edizione di altro software'],
    ['59.11', 'Produzione cinematografica, video, TV'],
    ['60.20', 'Programmazione e trasmissione TV'],
    ['61.10', 'Telecomunicazioni fisse'],
    ['61.20', 'Telecomunicazioni mobili'],
    ['62.01', 'Produzione software'],
    ['62.02', 'Consulenza IT'],
    ['62.03', 'Gestione strutture informatizzate'],
    ['62.09', 'Altre attività IT'],
    ['63.11', 'Elaborazione dati, hosting'],
    ['63.12', 'Portali web'],
    ['64.11', 'Banca Centrale'],
    ['64.19', 'Banche commerciali'],
    ['64.20', 'Holding'],
    ['64.30', 'Società fiduciarie, fondi'],
    ['64.91', 'Leasing finanziario'],
    ['65.11', 'Assicurazioni vita'],
    ['65.12', 'Assicurazioni non vita'],
    ['66.12', 'Negoziazione titoli e merci'],
    ['66.19', 'Altre attività ausiliarie finanziarie'],
    ['66.30', 'Gestione di fondi (asset management)'],
    ['68.10', 'Compravendita immobili'],
    ['68.20', 'Affitto e gestione immobili propri'],
    ['68.31', 'Mediazione immobiliare'],
    ['68.32', 'Gestione immobili per conto terzi'],
    ['69.10', 'Studi legali'],
    ['69.20', 'Contabilità, revisione, consulenza fiscale'],
    ['70.10', 'Holding (gestione imprese)'],
    ['70.22', 'Consulenza imprenditoriale, gestionale'],
    ['71.11', 'Studi di architettura'],
    ['71.12', 'Studi di ingegneria'],
    ['71.20', 'Collaudi e analisi tecniche'],
    ['72.11', 'R&D biotecnologie'],
    ['72.19', 'R&D scienze naturali'],
    ['73.11', 'Agenzie pubblicitarie'],
    ['73.12', 'Concessionarie pubblicitarie'],
    ['73.20', 'Ricerche di mercato'],
    ['74.10', 'Attività di design'],
    ['74.20', 'Attività fotografiche'],
    ['74.30', 'Traduzione e interpretariato'],
    ['74.90', 'Altre attività professionali'],
    ['77.11', 'Noleggio autovetture'],
    ['77.39', 'Noleggio macchine, attrezzature'],
    ['78.10', 'Agenzie di collocamento'],
    ['78.20', 'Agenzie di lavoro interinale'],
    ['79.11', 'Agenzie di viaggio'],
    ['79.12', 'Tour operator'],
    ['80.10', 'Servizi di vigilanza privata'],
    ['81.21', 'Pulizia generale edifici'],
    ['82.11', 'Servizi integrati di supporto uffici'],
    ['82.99', 'Altri servizi di sostegno imprese'],
    ['85.10', 'Istruzione prescolastica'],
    ['85.32', 'Istruzione secondaria tecnica'],
    ['85.42', 'Istruzione universitaria'],
    ['86.10', 'Servizi ospedalieri'],
    ['86.21', 'Studi medici di medicina generale'],
    ['86.22', 'Studi medici specialistici'],
    ['86.23', 'Studi odontoiatrici'],
    ['87.10', 'Assistenza infermieristica residenziale'],
    ['87.30', 'Assistenza residenziale anziani e disabili'],
    ['90.01', 'Rappresentazioni artistiche'],
    ['90.04', 'Teatri e sale da concerto'],
    ['91.02', 'Musei'],
    ['92.00', 'Lotterie, scommesse, case da gioco'],
    ['93.11', 'Impianti sportivi'],
    ['93.12', 'Club sportivi (società sportive professionistiche)'],
    ['93.13', 'Palestre'],
    ['93.21', 'Parchi di divertimento'],
    ['93.29', 'Altre attività ricreative'],
    ['94.11', 'Organizzazioni economiche, datori di lavoro'],
    ['95.11', 'Riparazione computer e periferiche'],
    ['95.22', 'Riparazione elettrodomestici'],
    ['96.01', 'Lavaggio articoli tessili'],
    ['96.02', 'Parrucchieri, trattamenti estetici'],
  ],
  'rf': {
    'btp10': 0.03505,
    'btp5': 0.02883,
    'btp20': 0.03932,
    'fonte': 'Rendistato Banca d’Italia, dicembre 2025 (titoli da 8 anni e 7 mesi a 12 anni e 6 mesi)',
  },
};
