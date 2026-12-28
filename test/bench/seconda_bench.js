// Seconda lettura dell'OCR (src/app/ocr-seconda.js) sul sito servito con le sue intestazioni: su due fax sgranati e una
// scansione pulita (pagine inventate, testo noto: tools/seconda-attese.json) si confronta la prima lettura da sola con le due
// insieme. Soglie: sui fax le parole giuste salgono di almeno 2 punti e i numeri di almeno 5; la scansione pulita non peggiora.
// I numeri rimasti sbagliati si devono trovare in «Rivedi» (almeno 8 su 10), senza avvisi sulla scansione pulita (ocr-dubbi.js).
// Poi: senza il secondo motore (rete assente) si legge come prima, senza errori. Uso: node test/bench/seconda_bench.js
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const PORT = 8300 + Math.floor(Math.random() * 50); process.env.OFFICINA = `http://127.0.0.1:${PORT}/`;
const { chromium, open } = require('../lib');
const T = f => path.join(__dirname, 'tools', f), E = JSON.parse(fs.readFileSync(T('seconda-attese.json'), 'utf8'));
const norm = s => s.normalize('NFC').replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().split(' ');
const num = L => L.filter(w => /\d/.test(w)).map(w => w.replace(/^[.,;:()"]+|[.,;:()"]+$/g, ''));
const quota = (veri, letti) => { const m = new Map(); for (const x of letti) m.set(x, (m.get(x) || 0) + 1); let n = 0; for (const x of veri) if (m.get(x) > 0) { n++; m.set(x, m.get(x) - 1); } return (n / veri.length) * 100; };
const leggi = (page, k, seconda) => page.evaluate(async ([b64, k, seconda]) => {
  const { openPdf } = await file360.carica('openPdf'), { makeOcrWorker } = await file360.carica('makeOcrWorker'), { ocrRecognizePage } = await file360.carica('ocrRecognizePage'), langs = new Set(['ita']);
  const doc = await openPdf(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], k + '.pdf', { type: 'application/pdf' })), w = await makeOcrWorker(langs, 300), log = [], t = performance.now();
  const r = await ocrRecognizePage(w, doc.pdfjs, 1, { dpi: 300, langs, fixLog: log, seconda, shared: false }), ms = performance.now() - t; w.terminate();
  const { ocrUncertain } = await file360.carica('ocrUncertain'), dubbi = (await ocrUncertain({ take: async () => r }, { langs }, [1])).filter(x => x.numero);
  return { testo: r.data.text, ms, cambi: log.length, dubbi: dubbi.map(x => x.text) };
}, [fs.readFileSync(T(`seconda-${k}.pdf`)).toString('base64'), k, seconda]);
(async () => {
  const srv = spawn('python3', [path.join(__dirname, '..', 'csp_server.py'), String(PORT)], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch(); let rosso = 0; const ok = (c, m) => { if (!c) rosso++; console.log(`  ${c ? '✓' : '✗'} ${m}`); };
  try {
    const { ctx, page } = await open(b, 'desk1280');
    for (const k of Object.keys(E)) {
      const vero = norm(E[k]), una = await leggi(page, k, false), due = await leggi(page, k, true);
      const p = [una, due].map(r => quota(vero, norm(r.testo))), n = [una, due].map(r => quota(num(vero), num(norm(r.testo))));
      const v = x => x.toFixed(1).replace('.', ','), fax = k.startsWith('fax');
      ok(fax ? p[1] >= p[0] + 2 && n[1] >= n[0] + 5 : p[1] >= p[0] && n[1] >= n[0], `${k}: parole ${v(p[0])} → ${v(p[1])}%, numeri ${v(n[0])} → ${v(n[1])}% (${v(una.ms / 1000)} → ${v(due.ms / 1000)} s)`);
      // «Rivedi»: i numeri sbagliati che trova, e quelli giusti che segnala per niente
      const resto = new Map(); for (const x of num(vero)) resto.set(x, (resto.get(x) || 0) + 1);
      const giusto = x => resto.get(x) > 0 && !!resto.set(x, resto.get(x) - 1), L = num(norm(due.testo)).map(x => [x, giusto(x)]), segnati = num(norm(due.dubbi.join(' ')));
      const sbagliati = L.filter(x => !x[1]).map(x => x[0]), presi = sbagliati.filter(x => segnati.includes(x)).length, inutili = due.dubbi.filter(d => num(norm(d)).every(x => !sbagliati.includes(x))).length;
      ok(fax ? presi >= sbagliati.length * 0.8 && inutili <= 2 : !due.dubbi.length, `${k}: numeri sbagliati segnalati ${presi} su ${sbagliati.length}, avvisi inutili ${inutili}`);
    }
    await ctx.close();
    const altro = await open(b, 'desk1280'); await altro.ctx.route('**/tess/seconda-1/**', r => r.abort());
    const senza = await leggi(altro.page, 'fax-contratto', true), prima = await leggi(altro.page, 'fax-contratto', false);
    ok(senza.testo === prima.testo && senza.testo.length > 500, `senza il secondo motore si legge come prima (${senza.testo.length} caratteri)`);
  } finally { await b.close(); srv.kill(); }
  console.log(rosso ? '\nFALLITI' : '\ntutti verdi'); process.exit(rosso ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
