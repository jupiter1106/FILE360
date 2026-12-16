// Stile uguale: per ogni strumento (con il suo file di prova) e per la home, su computer, telefono e tema scuro,
// lo stile calcolato di ogni elemento della pagina (anche ::before e ::after). Due giri (prima e dopo un cambiamento
// del CSS) devono dare lo stesso risultato: è la prova che togliere regole non ha cambiato nulla di visibile.
// Uso: node test/stile_uguale.js <file.json> [viste] [strumenti]     poi: node test/stile_uguale.js --confronta a.json b.json
const { chromium, VIEW, APP, openTool, idle, routeOcr, FILE_FOR } = require('./lib');
const fs = require('fs');
const crypto = require('crypto');

if (process.argv[2] === '--confronta') {
  const ja = JSON.parse(fs.readFileSync(process.argv[3])), jb = JSON.parse(fs.readFileSync(process.argv[4]));
  const a = ja.res, b = jb.res;
  let diff = 0, n = 0;
  for (const k of Object.keys(a)) {
    if (!b[k]) { console.log('manca nel secondo giro:', k); diff++; continue; }
    const A = a[k], B = b[k];
    if (A.n !== B.n) { console.log(`${k}: elementi ${A.n} → ${B.n}`); diff++; continue; }
    if (A.base !== B.base) { console.log(`${k}: lo stile di base è cambiato`); diff++; }
    for (let i = 0; i < A.el.length; i++) {
      n++;
      if (A.el[i].h === B.el[i].h) continue;
      diff++;
      const pa = ja.stili[A.el[i].h] || {}, pb = jb.stili[B.el[i].h] || {}, cambi = Object.keys({ ...pa, ...pb }).filter(p => pa[p] !== pb[p]);
      if (diff <= 40) console.log(`${k} · ${A.el[i].q}: ${cambi.slice(0, 6).map(p => `${p}: ${pa[p]} → ${pb[p]}`).join('; ')}`);
    }
  }
  console.log(diff ? `\n${diff} differenze su ${n} elementi` : `\nstile identico su ${n} elementi`);
  process.exit(diff ? 1 : 0);
}

(async () => {
  const out = process.argv[2], views = (process.argv[3] || 'desk1440,iphone13').split(','), only = process.argv[4] ? process.argv[4].split(',') : ['', ...Object.keys(FILE_FOR)];
  const browser = await chromium.launch(), res = {}, stili = {};
  const raccogli = () => {
    const el = [];
    // stile di base (un div qualunque): per ogni elemento si tengono solo le proprietà diverse, l'impronta è su tutte
    const d0 = document.body.appendChild(document.createElement('div')),
      c0 = getComputedStyle(d0),
      base = {};
    for (let i = 0; i < c0.length; i++) base[c0[i]] = c0.getPropertyValue(c0[i]);
    d0.remove();
    const nome = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
    for (const e of document.querySelectorAll('body *')) {
      for (const ps of [null, '::before', '::after']) {
        const cs = getComputedStyle(e, ps);
        if (ps && (cs.content === 'none' || cs.content === 'normal')) continue;
        const s = {};
        let tutto = '';
        const anim = e.getAnimations && e.getAnimations().length;
        for (let i = 0; i < cs.length; i++) {
          const p = cs[i];
          // le animazioni in corso cambiano da un istante all'altro: conta la loro definizione, non il fotogramma
          if (anim && /^(transform|opacity|translate|scale|rotate)$/.test(p)) continue;
          const v = cs.getPropertyValue(p);
          // si confrontano le proprietà diverse dal div di base (le variabili messe dal codice a ogni apertura, uguali per
          // tutti gli elementi, non contano); il div di base si confronta a parte
          if (v !== base[p]) {
            s[p] = v;
            tutto += p + ':' + v + ';';
          }
        }
        el.push({ q: nome(e) + (ps || ''), s, t: tutto });
      }
    }
    const b0 = Object.entries(base)
      .filter(([p]) => !p.startsWith('--'))
      .map(([p, v]) => p + ':' + v)
      .join(';');
    return { el, base: b0 };
  };
  for (const scuro of [false, true])
    for (const view of views)
      for (const id of only) {
        if (scuro && view !== views[0]) continue;
        // tema e animazioni fissati prima di aprire la pagina: niente transizioni a metà durante la raccolta
        const { defaultBrowserType, ...opts } = VIEW[view];
        const ctx = await browser.newContext({ ...opts, colorScheme: scuro ? 'dark' : 'light', reducedMotion: 'reduce' });
        await ctx.addInitScript(() => {
          window.FILE360_RETE_PONTI = [];
          try {
            localStorage.setItem('file360-prefs', JSON.stringify({ anim: 'off' }));
            localStorage.setItem('file360.onboarded', '1');
          } catch {}
        });
        await routeOcr(ctx);
        const page = await ctx.newPage();
        try {
          await page.goto(typeof APP === 'function' ? APP() : APP);
          await page.waitForSelector('.intent, .hm-tool, .tool-card, .orb-slot', { state: 'attached', timeout: 30000 }).catch(() => {});
          // la home completa «Tutti i servizi» nei momenti liberi: si raccoglie a home completa (come in test/lib.js)
          await page.waitForSelector('#orb-tutti[data-pieno]', { state: 'attached', timeout: 20000 }).catch(() => {});
          if (id) await openTool(page, id);
          await page.waitForTimeout(600);
          await idle(page, 45000).catch(() => {});
          // si raccoglie a pagina ferma: lo stesso numero di elementi per 1,5 s (le tabelle e le anteprime arrivano dopo)
          for (let k = 0, prima = -1, uguali = 0; k < 40 && uguali < 3; k++) {
            await page.waitForTimeout(500);
            const n = await page.evaluate(() => document.querySelectorAll('body *').length);
            uguali = n === prima ? uguali + 1 : 0;
            prima = n;
          }
          // il fuoco (messo dal codice sul titolo all'apertura) cambia lo stile del contorno: non è il CSS che si confronta
          await page.evaluate(() => document.activeElement && document.activeElement !== document.body && document.activeElement.blur());
          await page.waitForTimeout(200);
          const { el, base } = await page.evaluate(raccogli);
          res[`${id || 'home'}·${view}${scuro ? '·scuro' : ''}`] = {
            n: el.length,
            base: crypto.createHash('sha1').update(base).digest('hex').slice(0, 16),
            el: el.map(x => {
              const h = crypto.createHash('sha1').update(x.t).digest('hex').slice(0, 16);
              stili[h] ||= x.s;
              return { q: x.q, h };
            }),
          };
        } catch (e) {
          res[`${id || 'home'}·${view}${scuro ? '·scuro' : ''}`] = { n: -1, el: [], errore: String(e.message).slice(0, 200) };
        }
        await ctx.close();
      }
  fs.writeFileSync(out, JSON.stringify({ res, stili }));
  console.log(Object.keys(res).length, 'schermate in', out);
  await browser.close();
})();
