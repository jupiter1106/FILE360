// testo visibile «sporco» (null, undefined, NaN, [object Object]) o errori non gestiti dopo il caricamento di file ostili negli
// strumenti arrivati dopo il 18 novembre 2026. Uso: node test/stress/testo_sporco.js [strumenti,separati,da,virgola]
const { chromium, open, openTool } = require('../lib'); const path = require('path'), fs = require('fs');
const FIXD = path.join(__dirname, '..', 'fixtures'), C2 = path.join(__dirname, 'corpus2'), C1 = path.join(__dirname, 'corpus');
const files = [...fs.readdirSync(C2).map(f => path.join(C2, f)), ...['struttura.pdf', 'scan-fax.pdf', 'lingue.pdf'].map(f => path.join(C1, f)), path.join(FIXD, 'vendite.zip'), path.join(FIXD, 'contratto-ricevuto-rischioso.pdf')];
const tools = (process.argv[2] || 'vendite,incassi,leggicontratto,rilevaai,autentica,contratto,annota,filigrana,pdftesto,pdfppt').split(',');
const RE = /\b(null|undefined|NaN|Infinity)\b|\[object Object\]/;
(async () => {
  // PARTE=k/n (batteria in parallelo): solo le prove con indice ≡ k (mod n); insieme le n parti le fanno tutte
  const [pk, pn] = (process.env.PARTE || '0/1').split('/').map(Number), tot = tools.length * files.length; let i = -1;
  const b = await chromium.launch(); let bad = 0, n = 0;
  for (const t of tools) for (const f of files) {
    if (++i % pn !== pk) continue;
    const { page } = await open(b, 'desk1440'); n++;
    try { await openTool(page, t, [path.relative(FIXD, f)]); } catch (e) { console.log('!', t, path.basename(f), e.message.slice(0, 80)); await page.context().close(); continue; }
    await page.waitForTimeout(2500);
    const txt = await page.evaluate(() => document.body.innerText);
    const m = txt.match(RE);
    const errs = page.errs.filter(e => !/^console: Error: «/.test(e)); if (m || errs.length) { bad++; const i = m ? m.index : 0; console.log('✗', t, path.basename(f), m ? '«…' + txt.slice(Math.max(0, i - 80), i + 40).replace(/\s+/g, ' ') + '…»' : '', errs.join(' | ').slice(0, 200)); }
    await page.context().close();
  }
  console.log(`${n} prove su ${tot}${pn > 1 ? ` (parte ${pk + 1} di ${pn})` : ''}, ${bad} con testo sporco o errori`); await b.close(); process.exit(bad ? 1 : 0);
})();
