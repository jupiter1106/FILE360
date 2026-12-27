// Scene dei servizi e orbita, nei casi che non si vedono a colpo d'occhio:
// - tema scuro e chiaro: ogni testo di ogni scena si legge (contrasto WCAG AA contro lo sfondo che ha davvero sotto);
// - «Animazioni: No»: l'orbita è ferma, con le funzioni dritte, tutte visibili (nessuna dietro al disco) e senza
//   sovrapposizioni; ogni scena è ferma sul suo fotogramma, con il risultato leggibile.
const L = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await L.chromium.launch(); let fallito = 0;
  const prova = async (nome, f) => { try { await f(); console.log('  ✓ ' + nome); } catch (e) { fallito++; console.log('  ✗ ' + nome + '\n     ' + e.message.split('\n')[0]); } };
  const contrasto = tema => async () => {
    const { page, ctx } = await L.open(b, 'desk1440', tema); await page.waitForTimeout(800);
    const r = await page.evaluate(async tema => {
      await file360.carica('ORBITA_ILL');
      document.documentElement.dataset.theme = tema; document.querySelector('.nv-pop')?.remove(); file360.Prefs.set({ anim: 'off', asked: true });
      const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0;width:1300px;z-index:9999;display:grid;grid-template-columns:repeat(4,300px);gap:6px;background:var(--bg)';
      document.querySelector('.home').append(box);
      for (const id of Object.keys(file360.ORBITA_ILL)) { const w = document.createElement('div'); w.className = 'orb-bx'; w.style.cssText = 'height:150px;position:relative;overflow:hidden;--c:oklch(.56 .25 285)'; const il = document.createElement('span'); il.className = 'orb-il in-vista'; il.dataset.id = id; il.style.cssText = 'position:absolute;inset:0;display:block;height:auto'; w.append(il); box.append(w); file360.Orbita.riempi(il); il.style.setProperty('--s', '1'); }
      await new Promise(r => setTimeout(r, 300));
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return cv.getImageData(0, 0, 1, 1).data; };
      const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }, Lu = d => .2126 * lin(d[0]) + .7152 * lin(d[1]) + .0722 * lin(d[2]);
      const male = [];
      for (const il of box.querySelectorAll('.orb-il')) {
        const tile = il.closest('.orb-bx');
        for (const e of il.querySelectorAll('*')) {
          if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
          let o = 1; for (let x = e; x && x !== il; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden') { o = 0; break; } o *= +s.opacity; }
          if (o < .5) continue;
          let bg = null; for (let x = e; x && x !== tile.parentElement; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c[3] >= 128) { bg = c; break; } }
          const fg = rgb(getComputedStyle(e).color), a = Lu(fg), z = Lu(bg), cr = (Math.max(a, z) + .05) / (Math.min(a, z) + .05);
          if (cr < (parseFloat(getComputedStyle(e).fontSize) >= 18 ? 3 : 4.5)) male.push(`${il.dataset.id}: «${e.textContent.trim().slice(0, 20)}» ${cr.toFixed(1)}`);
        }
      }
      return male;
    }, tema);
    ok(!r.length, r.length + ' testi poco leggibili: ' + r.slice(0, 4).join(' | ')); await ctx.close();
  };
  await prova('tema scuro: tutti i testi delle 51 scene si leggono (contrasto AA)', contrasto('dark'));
  await prova('tema chiaro: tutti i testi delle 51 scene si leggono (contrasto AA)', contrasto('light'));
  for (const v of ['desk1440', 'desk1280', 'iphone13']) await prova(`animazioni spente (${v}): orbita ferma, funzioni dritte, tutte visibili e senza sovrapposizioni`, async () => {
    const { page, ctx } = await L.open(b, v); await page.waitForTimeout(800);
    await page.evaluate(() => { file360.Prefs.set({ anim: 'off', asked: true }); document.querySelector('.nv-pop')?.remove(); document.querySelector('.orb-hero').scrollIntoView(); });
    // (sul telefono le icone in orbita non si toccano per scelta: per vedere se qualcosa le copre, qui si rendono «toccabili»)
    await page.addStyleTag({ content: '.orb-pill{pointer-events:auto!important}' });
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const P = [...document.querySelectorAll('.orb-ring:not([hidden]) .orb-pill')].filter(p => p.getClientRects().length && getComputedStyle(p.closest('.orb-ring')).display !== 'none');
      const t0 = document.querySelector('.orb-ring').getBoundingClientRect(); const fermo = !document.querySelector('.orb-ring').getAnimations().some(a => a.playState === 'running');
      const nascoste = P.filter(p => { const r = p.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.orb-pill') !== p; }).map(p => p.dataset.id);
      // dritte: la pillola non è schiacciata in altezza dalla prospettiva (rapporto altezza vera / altezza disegnata)
      const coricate = P.filter(p => p.getBoundingClientRect().height < p.offsetHeight * .8).map(p => p.dataset.id);
      const R = P.map(p => [p.dataset.id, p.getBoundingClientRect()]), sovr = [];
      for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const A = R[i][1], B = R[j][1], w = Math.min(A.right, B.right) - Math.max(A.left, B.left), h = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top); if (w > 2 && h > 2) sovr.push(R[i][0] + '/' + R[j][0]); }
      return { n: P.length, fermo, nascoste, coricate, sovr };
    });
    ok(r.n >= 9 && r.fermo && !r.nascoste.length && !r.coricate.length && !r.sovr.length, JSON.stringify(r)); await ctx.close();
  });
  await b.close(); console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})();
