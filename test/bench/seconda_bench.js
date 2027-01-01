// Seconda lettura dell'OCR (src/app/ocr-seconda.js) sul sito servito con le sue intestazioni: su due fax sgranati e una
// scansione pulita (pagine inventate, testo noto: tools/seconda-attese.json) si confronta la prima lettura da sola con le due
// insieme. Soglie: sui fax le parole giuste salgono di almeno 2 punti e i numeri di almeno 5; la scansione pulita non peggiora.
// I numeri rimasti sbagliati si devono trovare in «Rivedi» (almeno 8 su 10 sui due fax, contando quelli riuniti da soli), senza avvisi sulla scansione pulita (ocr-dubbi.js).
// I numeri spezzati si riuniscono da soli, quelli letti con il punto («777.36») prendono la virgola e in Excel (excel-dubbi.js) i numeri dubbi sono gli stessi, con la correzione nella cella.
// Un estratto conto per fax: almeno 9 importi su 10 giusti; l'avviso «quasi illeggibile» solo dove serve.
// Poi: senza il secondo motore (rete assente) si legge come prima, senza errori. Uso: node test/bench/seconda_bench.js
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const PORT = 8300 + Math.floor(Math.random() * 50); process.env.OFFICINA = `http://127.0.0.1:${PORT}/`;
const { chromium, open } = require('../lib');
const T = f => path.join(__dirname, 'tools', f), E = JSON.parse(fs.readFileSync(T('seconda-attese.json'), 'utf8'));
const norm = s => s.normalize('NFC').replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().split(' ');
const num = L => L.filter(w => /\d/.test(w)).map(w => w.replace(/^[.,;:()"]+|[.,;:()"]+$/g, ''));
const quota = (veri, letti) => { const m = new Map(); for (const x of letti) m.set(x, (m.get(x) || 0) + 1); let n = 0; for (const x of veri) if (m.get(x) > 0) { n++; m.set(x, m.get(x) - 1); } return (n / veri.length) * 100; };
const leggi = (page, k, seconda, pre = 'seconda-') => page.evaluate(async ([b64, k, seconda]) => {
  const { openPdf } = await file360.carica('openPdf'), { makeOcrWorker } = await file360.carica('makeOcrWorker'), { ocrRecognizePage } = await file360.carica('ocrRecognizePage'), langs = new Set(['ita']);
  const doc = await openPdf(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], k + '.pdf', { type: 'application/pdf' })), w = await makeOcrWorker(langs, 300), log = [], t = performance.now();
  const r = await ocrRecognizePage(w, doc.pdfjs, 1, { dpi: 300, langs, fixLog: log, seconda, shared: false }), ms = performance.now() - t; w.terminate();
  const { ocrUncertain } = await file360.carica('ocrUncertain'), dubbi = (await ocrUncertain({ take: async () => r }, { langs }, [1])).filter(x => x.numero);
  return { testo: r.data.text, illeggibile: r.data.illeggibile, ms, cambi: log.length, uniti: log.filter(x => /\d \d|\d[.,/] \d|\d [.,/]\d/.test(x.from) && x.from.replace(/\D/g, '') === x.to.replace(/\D/g, '')).map(x => [x.from, x.to]), virgole: log.filter(x => /\.\d\d$/.test(x.from) && !/\s/.test(x.from) && x.to === x.from.replace(/\.(\d\d)$/, ',$1')).map(x => x.to), dubbi: dubbi.map(x => x.text) };
}, [fs.readFileSync(T(`${pre}${k}.pdf`)).toString('base64'), k, seconda]);
// la stessa pagina in Excel: valori delle celle, numeri da rivedere e, dopo una correzione, le celle cambiate
const inExcel = (page, k) => page.evaluate(async ([b64, k]) => {
  const { openPdf } = await file360.carica('openPdf'), { makeOcrWorker } = await file360.carica('makeOcrWorker'), { excelEngine } = await file360.carica('excelEngine'), { correggiFoglio } = await file360.carica('correggiFoglio');
  await file360.librerie('jszip');
  const doc = await openPdf(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], k + '.pdf', { type: 'application/pdf' })), w = await makeOcrWorker(new Set(['ita']), 300);
  const eng = excelEngine(doc, { getWorker: async () => w }), st = { sheets: 'page', content: 'all', merge: true, types: true, geo: true, oneLine: false, bilancio: false };
  const valori = R => R.sheets.at(-1).rows.map(r => Array.from(r || [], c => (c ? String(c.v) : '')));
  const R = await eng.build([1], st), prima = valori(R), it = R.dubbi.find(x => !/[A-Z]/i.test(x.text));
  let dopo = null, resto = null;
  if (it) { correggiFoglio(eng.layouts.get(1), new Map([[it.key, '7.654,32']])); const R2 = await eng.build([1], st); dopo = valori(R2); resto = R2.dubbi.length; }
  w.terminate(); return { prima, dopo, resto, dubbi: R.dubbi.map(x => x.text) };
}, [fs.readFileSync(T(`seconda-${k}.pdf`)).toString('base64'), k]);
(async () => {
  const srv = spawn('python3', [path.join(__dirname, '..', 'csp_server.py'), String(PORT)], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch(); let rosso = 0; const ok = (c, m) => { if (!c) rosso++; console.log(`  ${c ? '✓' : '✗'} ${m}`); };
  try {
    const { ctx, page } = await open(b, 'desk1280');
    const tot = { sbagliati: 0, presi: 0, virgole: [] };
    for (const k of Object.keys(E)) {
      const vero = norm(E[k]), una = await leggi(page, k, false), due = await leggi(page, k, true);
      const p = [una, due].map(r => quota(vero, norm(r.testo))), n = [una, due].map(r => quota(num(vero), num(norm(r.testo))));
      const v = x => x.toFixed(1).replace('.', ','), fax = k.startsWith('fax');
      ok(fax ? p[1] >= p[0] + 2 && n[1] >= n[0] + 5 : p[1] >= p[0] && n[1] >= n[0], `${k}: parole ${v(p[0])} → ${v(p[1])}%, numeri ${v(n[0])} → ${v(n[1])}% (${v(una.ms / 1000)} → ${v(due.ms / 1000)} s)`);
      // «Rivedi»: i numeri sbagliati che trova, e quelli giusti che segnala per niente
      const resto = new Map(); for (const x of num(vero)) resto.set(x, (resto.get(x) || 0) + 1);
      const giusto = x => resto.get(x) > 0 && !!resto.set(x, resto.get(x) - 1), L = num(norm(due.testo)).map(x => [x, giusto(x)]), segnati = num(norm(due.dubbi.join(' ')));
      const sbagliati = L.filter(x => !x[1]).map(x => x[0]), presi = sbagliati.filter(x => segnati.includes(x)).length, inutili = due.dubbi.filter(d => num(norm(d)).every(x => !sbagliati.includes(x))).length;
      if (fax) { tot.sbagliati += sbagliati.length + due.uniti.length + due.virgole.length; tot.presi += presi + due.uniti.length + due.virgole.length; tot.virgole.push(...due.virgole.map(v => [v, num(vero).includes(v)])); }
      ok(fax ? inutili <= 2 : !due.dubbi.length, `${k}: numeri sbagliati segnalati ${presi} su ${sbagliati.length}, avvisi inutili ${inutili}`);
      // i numeri spezzati riuniti da soli: giusti, e nessuno che era già giusto
      const buoni = due.uniti.filter(([, a]) => num(vero).includes(num([a])[0])).length;
      ok(due.uniti.length - buoni <= due.uniti.length * 0.1 && !/\d \d{3} \d\d\b|\d\.\d{3}, \d\d\b/.test(due.testo), `${k}: numeri spezzati riuniti ${buoni} giusti su ${due.uniti.length}`);
      // in Excel: gli stessi dubbi e la correzione in una cella sola
      const x = await inExcel(page, k), cambiate = x.dopo ? x.dopo.flatMap((r, i) => r.map((v, j) => [x.prima[i]?.[j], v])).filter(([a, d]) => a !== d) : [];
      ok(fax && due.dubbi.length ? x.dubbi.length >= due.dubbi.length * 0.8 && cambiate.length === 1 && cambiate[0][1] === '7654.32' && x.resto === x.dubbi.length - 1 : x.dubbi.length <= 1, `${k} in Excel: ${x.dubbi.length} numeri da controllare (OCR ${due.dubbi.length}), celle cambiate dalla correzione ${cambiate.length} ${JSON.stringify(cambiate.slice(0, 3))}`);
    }
    ok(tot.presi >= tot.sbagliati * 0.8, `numeri letti male sui fax: ${tot.presi} su ${tot.sbagliati} riuniti da soli o segnalati`);
    ok(tot.virgole.length >= 6 && tot.virgole.filter(v => v[1]).length >= tot.virgole.length * 0.9, `virgola al posto del punto: ${tot.virgole.filter(v => v[1]).length} giuste su ${tot.virgole.length}`);
    // un estratto conto per fax: importi e IBAN riletti uno per uno (ocr-importi.js, ocr-iban.js); e una pagina che va solo rifatta (ocr-pagina.js)
    const C = JSON.parse(fs.readFileSync(T('fax-estratto.json'), 'utf8')), unito = s => s.replace(/\s/g, '');
    const [solo, conto, brutta] = [await leggi(page, 'fax-estratto', false, ''), await leggi(page, 'fax-estratto', true, ''), await leggi(page, 'fax-illeggibile', true, '')];
    const q = [solo, conto].map(r => quota(C.importi, norm(r.testo))), ib = C.iban.filter(x => unito(conto.testo).includes(x)).length;
    ok(q[1] >= 90 && q[1] >= q[0] + 15 && ib >= C.iban.length - 1, `fax-estratto: importi ${q[0].toFixed(0)} → ${q[1].toFixed(0)}%, IBAN interi ${ib} su ${C.iban.length} (${(solo.ms / 1000).toFixed(1)} → ${(conto.ms / 1000).toFixed(1)} s)`);
    ok(brutta.illeggibile && !conto.illeggibile, `avviso «quasi illeggibile»: sì su una pagina rovinata, no sul fax che si legge`);
    await ctx.close();
    const altro = await open(b, 'desk1280'); await altro.ctx.route('**/tess/seconda-1/**', r => r.abort());
    const senza = await leggi(altro.page, 'fax-contratto', true), prima = await leggi(altro.page, 'fax-contratto', false);
    ok(senza.testo === prima.testo && senza.testo.length > 500, `senza il secondo motore si legge come prima (${senza.testo.length} caratteri)`);
  } finally { await b.close(); srv.kill(); }
  console.log(rosso ? '\nFALLITI' : '\ntutti verdi'); process.exit(rosso ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
