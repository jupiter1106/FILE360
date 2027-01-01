// Uso: node tools/build/stile-uguale.js dist/sito prima.json  (poi dopo la modifica: … dopo.json)
//      node tools/build/stile-uguale.js --confronta prima.json dopo.json
// stile calcolato di ogni elemento (e ::before/::after) di home, Comprimi e Modifica, telefono e computer, chiaro e scuro,
// con le animazioni spente. node stile-uguale.js dist uscita.json ; confronto: node stile-uguale.js --confronta a.json b.json
const fs = require('fs');
if (process.argv[2] === '--confronta') {
  const A = JSON.parse(fs.readFileSync(process.argv[3])), B = JSON.parse(fs.readFileSync(process.argv[4]));
  let diff = 0;
  for (const k of Object.keys(A)) {
    const a = A[k], b = B[k] || {};
    const chiavi = new Set([...Object.keys(a), ...Object.keys(b)]);
    let n = 0;
    for (const el of chiavi) {
      if (!a[el] || !b[el]) { if (n++ < 5) console.log(k, 'elemento solo in uno:', el.slice(0, 120)); diff++; continue; }
      for (const p of Object.keys(a[el])) if (a[el][p] !== b[el][p]) { if (n++ < 12) console.log(k, el.slice(-90), p, a[el][p].slice(0, 60), '→', String(b[el][p]).slice(0, 60)); diff++; }
    }
    console.log(k, 'elementi', Object.keys(a).length, 'differenze', n);
  }
  console.log('TOTALE differenze', diff);
  process.exit(0);
}
const { avvia } = require('../../test/misure/server.js');
const { chromium, devices } = require('playwright');
(async () => {
  const srv = await avvia(process.argv[2]); const browser = await chromium.launch(); const out = {};
  const viste = { tel: { ...devices['iPhone 13'] }, desk: { viewport: { width: 1440, height: 900 } } };
  for (const [vn, v] of Object.entries(viste)) for (const tema of ['light', 'dark']) for (const pag of ['/', '/comprimere-pdf/', '/modificare-pdf/']) {
    const ctx = await browser.newContext({ ...v, colorScheme: tema, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('file360-prefs', JSON.stringify({ anim: 'off', asked: true })); } catch { } });
    const page = await ctx.newPage();
    await page.goto(srv.base + pag, { waitUntil: 'load' }); await page.waitForTimeout(2500);
    await page.addStyleTag({ content: '*,*::before,*::after{animation-play-state:paused!important;caret-color:transparent!important}' });
    await page.evaluate(() => { document.querySelector('.nv-pop')?.remove(); document.querySelectorAll('[data-moduli]').forEach(() => { }); });
    await page.waitForTimeout(300);
    out[`${vn}-${tema}${pag}`] = await page.evaluate(() => {
      const res = {}, conta = {};
      const nome = e => { let s = []; for (let x = e; x && x !== document.documentElement; x = x.parentElement) s.unshift(x.tagName.toLowerCase() + (x.id ? '#' + x.id : '') + (x.classList.length ? '.' + [...x.classList].filter(c => !/^(orb-viva|in-vista|o-fuori|l-ferma|orb-via|ds-in)$/.test(c)).sort().join('.') : '')); return s.join('>'); };
      for (const e of document.querySelectorAll('body *')) {
        if (e.closest('script,style,template,svg defs')) continue;
        let k = nome(e); conta[k] = (conta[k] || 0) + 1; k += '#' + conta[k];
        for (const ps of [null, '::before', '::after']) {
          const cs = getComputedStyle(e, ps);
          if (ps && (cs.content === 'none' || cs.content === 'normal')) continue;
          const o = {};
          for (let i = 0; i < cs.length; i++) { const p = cs[i]; if (p === 'animation-play-state') continue; o[p] = cs.getPropertyValue(p); }
          res[k + (ps || '')] = o;
        }
      }
      return res;
    });
    await ctx.close();
  }
  fs.writeFileSync(process.argv[3], JSON.stringify(out));
  await browser.close(); await srv.chiudi();
})();
