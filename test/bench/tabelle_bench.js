// Banco delle tabelle: per ogni documento di test/bench/tabelle (make_tabelle.py) converte in Word e in Excel dall'interfaccia,
// come una persona, e misura contro la verità:
//   completezza   le parole di tutte le celle che si ritrovano nel file prodotto
//   celle         celle con il testo giusto al posto giusto (riga e colonna) in una tabella vera
//   corpo         (Word) testo delle celle al corpo giusto (±0,6 pt)
//   carattere     (Word) famiglia giusta: con grazie, senza grazie, a spaziatura fissa
//   colonne       (Word) proporzioni delle colonne rispetto all'originale
// Uso: node tabelle_bench.js [parte del nome]   → scrive RISULTATI-tabelle.md
const { chromium, open } = require('../lib');
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, 'tabelle'), GT = JSON.parse(fs.readFileSync(path.join(D, 'gt.json'), 'utf8'));
const only = process.argv[2];
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const toks = s => norm(s).split(/[^a-z0-9,.'\/-]+/).filter(Boolean);
const toolWith = async (page, id, files) => { await page.evaluate(i => { try { file360.Flow.close(); } catch { } location.hash = ''; setTimeout(() => { location.hash = i; }, 40); }, id); await page.waitForSelector('.tool .dz-input', { state: 'attached', timeout: 30000 }); await page.locator('.tool .dz-input').first().setInputFiles(files); };
const run = async (page, ms = 300000) => { await page.locator('.tool .btn-run').last().click(); await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: ms }); await page.waitForTimeout(300); };
const scarica = async page => { const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .res-main, .modal.res .btn.primary').first().click()]); return fs.readFileSync(await dl.path()).toString('base64'); };

async function leggiDocx(page, b64) {
  return page.evaluate(async a => {
    const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(a), c => c.charCodeAt(0))), x = await z.file('word/document.xml').async('string');
    const dom = new DOMParser().parseFromString(x, 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const q = (el, n) => [...el.getElementsByTagNameNS(W, n)], at = (el, n) => el?.getAttributeNS(W, n) ?? el?.getAttribute('w:' + n);
    const run = r => { const rp = q(r, 'rPr')[0]; const sz = rp && q(rp, 'sz')[0]; const f = rp && q(rp, 'rFonts')[0]; return { t: q(r, 't').map(t => t.textContent).join(''), sz: sz ? +at(sz, 'val') / 2 : null, f: f ? at(f, 'ascii') || at(f, 'hAnsi') : null, b: !!(rp && q(rp, 'b')[0] && at(q(rp, 'b')[0], 'val') !== '0') }; };
    const tabelle = q(dom, 'tbl').filter(t => !t.parentNode.closest?.('tbl')).map(t => ({
      grid: q(q(t, 'tblGrid')[0] || t, 'gridCol').map(g => +at(g, 'w')),
      righe: q(t, 'tr').filter(tr => tr.parentNode === t).map(tr => q(tr, 'tc').filter(tc => tc.parentNode === tr).map(tc => { const span = +at(q(tc, 'gridSpan')[0], 'val') || 1; const rs = q(tc, 'r').map(run); return { t: q(tc, 'p').map(p => q(p, 't').map(t => t.textContent).join('')).join(' ').replace(/\s+/g, ' ').trim(), span, runs: rs.filter(r => r.t.trim()) }; })),
    }));
    // stili predefiniti (corpo e carattere ereditati)
    let def = { sz: null, f: null };
    try { const st = new DOMParser().parseFromString(await z.file('word/styles.xml').async('string'), 'application/xml'); const rd = q(st, 'rPrDefault')[0]; if (rd) { const sz = q(rd, 'sz')[0], f = q(rd, 'rFonts')[0]; def = { sz: sz ? +at(sz, 'val') / 2 : null, f: f ? at(f, 'ascii') : null }; } } catch { }
    return { tabelle, testo: q(dom, 't').map(t => t.textContent).join(' '), def };
  }, b64);
}
async function leggiXlsx(page, b64) {
  return page.evaluate(async a => {
    const z = await (await file360.librerie('jszip')).loadAsync(Uint8Array.from(atob(a), c => c.charCodeAt(0)));
    const ss = z.file('xl/sharedStrings.xml') ? [...new DOMParser().parseFromString(await z.file('xl/sharedStrings.xml').async('string'), 'application/xml').getElementsByTagName('si')].map(s => [...s.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
    const fogli = Object.keys(z.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((p, q) => +p.match(/\d+/)[0] - +q.match(/\d+/)[0]);
    const out = [];
    for (const n of fogli) {
      const d = new DOMParser().parseFromString(await z.file(n).async('string'), 'application/xml'), righe = [];
      for (const r of d.getElementsByTagName('row')) { const riga = []; for (const c of r.getElementsByTagName('c')) { const ref = c.getAttribute('r'), col = ref.replace(/\d+/g, '').split('').reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0) - 1, v = c.getElementsByTagName('v')[0]?.textContent ?? c.getElementsByTagName('t')[0]?.textContent ?? ''; riga[col] = c.getAttribute('t') === 's' ? ss[+v] : v; } righe.push([...riga].map(x => x ?? '')); }
      out.push(righe);
    }
    return out;
  }, b64);
}
const famiglia = f => !f ? null : /times|georgia|garamond|cambria|serif|book antiqua|palatino/i.test(f) && !/sans/i.test(f) ? 'serif' : /courier|mono|consolas/i.test(f) ? 'mono' : 'sans';
// valori: 12,34 (testo) e 12.34 (numero di Excel) sono lo stesso valore
const numIt = s => { const t = String(s).replace(/\s/g, ''); if (/^-?\d+(\.\d+)?$/.test(t) && !/^-?\d{1,3}(\.\d{3})+$/.test(t)) return +t; const u = t.replace(/\./g, '').replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(u) ? +u : null; };
// date: in Excel una data è il numero dei giorni dal 30/12/1899 (26/02/2026 → 46079)
const dataSeriale = s => { const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? Math.round((Date.UTC(+m[3], +m[2] - 1, +m[1]) - Date.UTC(1899, 11, 30)) / 864e5) : null; };
const uguali = (a, b) => { const A = norm(a), B = norm(b); if (A === B) return true; const da = dataSeriale(A); if (da != null && +B === da) return true; const x = numIt(A), y = numIt(B); return x != null && y != null && Math.abs(x - y) < 0.005; };
// parole per la completezza: i numeri si confrontano come valore (12.345,67 e 12345.67 sono lo stesso)
const chiaveTok = t => { const d = dataSeriale(t); if (d != null) return 'n' + d.toFixed(2); const v = numIt(t); return v != null ? 'n' + v.toFixed(2) : t; };
// la tabella prodotta che corrisponde meglio a una tabella vera: migliore allineamento di righe e colonne
function celle(vera, prodotte) {
  let best = { ok: 0, tot: 0, t: null, dr: 0, dc: 0 };
  const tot = vera.righe.flat().filter(x => x.trim()).length;
  for (const t of prodotte) {
    const R = t.righe || t;
    // celle con gridSpan → si espandono sulle colonne
    const grid = R.map(r => { const o = []; for (const c of r) { o.push(typeof c === 'string' ? c : c.t); for (let k = 1; k < (c.span || 1); k++) o.push(''); } return o; });
    for (let dr = -2; dr <= Math.max(0, grid.length - 1); dr++) for (let dc = -1; dc <= 2; dc++) {
      let ok = 0;
      vera.righe.forEach((r, i) => r.forEach((v, j) => { if (!v.trim()) return; const g = grid[i + dr]?.[j + dc]; if (g != null && uguali(g, v)) ok++; }));
      if (ok > best.ok) best = { ok, tot, t, dr, dc };
    }
  }
  return { ...best, tot };
}
const CASI = [];
for (const d of GT.documenti) if (!only || d.file.includes(only)) CASI.push(d);

(async () => {
  const b = await chromium.launch(), righe = [], t0 = Date.now();
  for (const d of CASI) {
    const { page } = await open(b, 'desk1440');
    const verita = d.tabelle, parole = verita.flatMap(t => t.righe.flat()).flatMap(toks).map(chiaveTok);
    const misura = { file: d.file, descr: d.descrizione };
    // —— Word ——
    try {
      await toolWith(page, 'word', [path.join(D, d.file)]); await page.waitForSelector('.tool .btn-run', { timeout: 60000 }); await run(page);
      const W = await leggiDocx(page, await scarica(page));
      const resto = toks(W.testo).map(chiaveTok); const conta = new Map(); resto.forEach(t => conta.set(t, (conta.get(t) || 0) + 1));
      let trovate = 0; for (const p of parole) if (conta.get(p) > 0) { trovate++; conta.set(p, conta.get(p) - 1); }
      let ok = 0, tot = 0, cz = 0, cn = 0, fz = 0, fn = 0, col = 0, ncol = 0;
      for (const v of verita) {
        const m = celle(v, W.tabelle); ok += m.ok; tot += m.tot;
        if (m.t) {
          for (const r of m.t.righe) for (const c of r) for (const rr of c.runs) { const sz = rr.sz ?? W.def.sz; cn++; if (sz != null && Math.abs(sz - v.corpo) <= 0.6) cz++; const fm = famiglia(rr.f || W.def.f); fn++; if (fm === v.famiglia || (v.famiglia === 'mono' && fm === 'mono')) fz++; }
          const g = m.t.grid, s1 = g.reduce((a, x) => a + x, 0), s2 = v.colonne.reduce((a, x) => a + x, 0);
          ncol++; if (g.length === v.colonne.length && s1 > 0) col += 1 - g.reduce((a, x, i) => a + Math.abs(x / s1 - v.colonne[i] / s2), 0) / 2;
        } else ncol++;
      }
      Object.assign(misura, { w_compl: trovate / parole.length, w_celle: ok / Math.max(1, tot), w_corpo: cn ? cz / cn : 0, w_car: fn ? fz / fn : 0, w_col: ncol ? col / ncol : 0, w_tab: W.tabelle.length });
    } catch (e) { misura.w_err = e.message.split('\n')[0]; }
    // —— Excel ——
    try {
      await toolWith(page, 'excel', [path.join(D, d.file)]); await page.waitForSelector('.tool .btn-run', { timeout: 60000 }); await run(page);
      const X = await leggiXlsx(page, await scarica(page));
      const tutto = X.flat(2).join(' '), conta = new Map(); toks(tutto).map(chiaveTok).forEach(t => conta.set(t, (conta.get(t) || 0) + 1));
      let trovate = 0; for (const p of parole) if (conta.get(p) > 0) { trovate++; conta.set(p, conta.get(p) - 1); }
      let ok = 0, tot = 0; for (const v of verita) { const m = celle(v, X); ok += m.ok; tot += m.tot; }
      Object.assign(misura, { x_compl: trovate / parole.length, x_celle: ok / Math.max(1, tot) });
    } catch (e) { misura.x_err = e.message.split('\n')[0]; }
    if (page.errs?.length) misura.errori = page.errs.slice(0, 3);
    console.log(JSON.stringify(misura)); righe.push(misura);
    await page.context().close();
  }
  await b.close();
  const pc = v => v == null ? '—' : (v * 100).toFixed(0) + '%';
  const media = k => { const L = righe.filter(r => r[k] != null); return L.length ? L.reduce((a, r) => a + r[k], 0) / L.length : null; };
  const md = ['# Banco delle tabelle', '', `${righe.length} documenti (${Math.round((Date.now() - t0) / 1000)} s). Word: completezza, celle al posto giusto, corpo, carattere, proporzioni delle colonne. Excel: completezza, celle.`, '',
    '| documento | W compl. | W celle | W corpo | W carattere | W colonne | X compl. | X celle | note |', '|---|---|---|---|---|---|---|---|---|',
    ...righe.map(r => `| ${r.file} — ${r.descr} | ${pc(r.w_compl)} | ${pc(r.w_celle)} | ${pc(r.w_corpo)} | ${pc(r.w_car)} | ${pc(r.w_col)} | ${pc(r.x_compl)} | ${pc(r.x_celle)} | ${[r.w_err && 'Word: ' + r.w_err, r.x_err && 'Excel: ' + r.x_err, r.w_tab != null ? r.w_tab + ' tabelle in Word' : ''].filter(Boolean).join(' · ')} |`),
    `| **media** | **${pc(media('w_compl'))}** | **${pc(media('w_celle'))}** | **${pc(media('w_corpo'))}** | **${pc(media('w_car'))}** | **${pc(media('w_col'))}** | **${pc(media('x_compl'))}** | **${pc(media('x_celle'))}** | |`];
  if (!only) fs.writeFileSync(path.join(__dirname, 'RISULTATI-tabelle.md'), md.join('\n') + '\n');
  console.log(md.slice(-1)[0]);
})();
