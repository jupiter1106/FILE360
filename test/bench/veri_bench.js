// Documenti veri e pubblici (test/bench/veri/elenco.json, li scarica veri/prepara.py): OCR, PDF in Word e PDF in Excel
// dall'interfaccia, sul sito servito con le sue intestazioni. I file prodotti si misurano con veri/misura.py.
// Uso: node test/bench/veri_bench.js [--solo parte-del-nome[,altra]] [--in cartella] [--esce cartella] [--insieme 3]
// Con --controlla (batteria, a ogni versione) prepara i documenti, converte e confronta con veri/riferimento.json: rosso se peggiora.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = 8400 + Math.floor(Math.random() * 90); process.env.OFFICINA = `http://127.0.0.1:${PORT}/`;
const { chromium, open } = require('../lib');
const DOVE = arg('in', path.join(os.homedir(), '.cache/file360-veri')), ESCE = arg('esce', path.join(DOVE, 'esiti')), SOLO = (arg('solo', '') || '').split(',').filter(Boolean), INSIEME = +arg('insieme', 3);
const { prove } = JSON.parse(fs.readFileSync(path.join(__dirname, 'veri/elenco.json'), 'utf8'));
const nome = p => `${p.strumento}-${p.documento}-${p.pagine.replace(/,/g, '_')}`;

async function converti(page, id, file) {
  await page.evaluate(i => { location.hash = i; }, id);
  await page.waitForSelector('.tool .dz-input', { state: 'attached', timeout: 30000 });
  await page.locator('.tool .dz-input').first().setInputFiles([file]);
  await page.waitForSelector('.tool .btn-run', { timeout: 60000 });
  await page.locator('.tool .btn-run').last().click();
  await page.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 240000 });
  await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.modal.res .res-main, .modal.res .btn.primary').first().click()]);
  return fs.readFileSync(await dl.path());
}
const leggi = (page, b64) => page.evaluate(async b64 => {
  const { openPdf } = await file360.carica('openPdf'), { makeOcrWorker } = await file360.carica('makeOcrWorker'), { ocrRecognizePage } = await file360.carica('ocrRecognizePage'), langs = new Set(['ita']);
  const doc = await openPdf(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'prova.pdf', { type: 'application/pdf' })), w = await makeOcrWorker(langs, 300);
  const r = await ocrRecognizePage(w, doc.pdfjs, 1, { dpi: 300, langs, auto: true, fix: true, seconda: true, shared: false }); w.terminate();
  return { testo: r.data.text, male: !!r.data.illeggibile };
}, b64);

const CONTROLLA = process.argv.includes('--controlla'), py = (f, ...a) => spawnSync('python3', [path.join(__dirname, 'veri', f), ...a], { stdio: 'inherit' }).status;

(async () => {
  if (CONTROLLA) {
    if (py('prepara.py', DOVE)) process.exit(1);
    fs.rmSync(ESCE, { recursive: true, force: true });
  }
  fs.mkdirSync(ESCE, { recursive: true });
  const srv = spawn('python3', [path.join(__dirname, '..', 'csp_server.py'), String(PORT)], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch(), coda = prove.filter(p => fs.existsSync(path.join(DOVE, 'prove', nome(p) + '.pdf'))).filter(p => !SOLO.length || SOLO.some(s => nome(p).includes(s))), esiti = {};
  // prima l'OCR, che è il più lento
  coda.sort((x, y) => (y.strumento === 'ocr') - (x.strumento === 'ocr'));
  const lavora = async () => {
    for (let p; (p = coda.shift());) {
      const k = nome(p), file = path.join(DOVE, 'prove', k + '.pdf'), t = Date.now(), e = (esiti[k] = {});
      const { ctx, page } = await open(b, 'desk1440');
      try {
        if (p.strumento === 'ocr') {
          const r = await leggi(page, fs.readFileSync(file).toString('base64'));
          fs.writeFileSync(path.join(ESCE, k + '.txt'), r.testo); if (r.male) e.illeggibile = true;
        } else fs.writeFileSync(path.join(ESCE, k + (p.strumento === 'word' ? '.docx' : '.xlsx')), await converti(page, p.strumento, file));
      } catch (x) { e.errore = x.message.split('\n')[0]; }
      if (page.errs.length) e.console = page.errs.slice(0, 3);
      e.s = (Date.now() - t) / 1000;
      console.log(`${k}  ${e.s.toFixed(1)} s${e.errore ? '  ERRORE ' + e.errore : ''}${e.console ? '  ' + e.console[0] : ''}${e.illeggibile ? '  avviso: quasi illeggibile' : ''}`);
      await ctx.close();
    }
  };
  await Promise.all(Array.from({ length: INSIEME }, lavora));
  fs.writeFileSync(path.join(ESCE, 'esiti.json'), JSON.stringify(esiti, null, 1));
  await b.close(); srv.kill(); const errori = Object.values(esiti).some(e => e.errore), n = Object.keys(esiti).length;
  // un documento tolto dal suo sito non ferma la pubblicazione; se ne mancano più di un terzo la prova non dice più niente
  if (CONTROLLA && n < prove.length * 2 / 3) { console.error(`solo ${n} documenti su ${prove.length} raggiungibili: aggiornare veri/elenco.json`); process.exit(1); }
  process.exit((CONTROLLA && py('misura.py', ESCE, '--dati', DOVE, '--controlla')) || errori ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
