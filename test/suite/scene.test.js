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
  for (const v of ['desk1440', 'desk1280', 'iphone13', 'iphoneSE']) await prova(`animazioni spente (${v}): orbita ferma, funzioni dritte, tutte visibili, con il nome e senza sovrapposizioni`, async () => {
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
      // sul telefono il nome sta sotto l'icona (::after): conta nell'ingombro, e deve esserci
      const tel = innerWidth <= 720, senzaNome = tel ? P.filter(p => !p.dataset.n || getComputedStyle(p, '::after').content === 'none').map(p => p.dataset.id) : [];
      // e il nome sta tutto dentro lo schermo (su iPhone SE, allargata, l'orbita portava «Comprimi» oltre il bordo)
      const fuori = tel ? P.filter(p => { const b = p.getBoundingClientRect(), w = p.dataset.n.length * 6.5 / 2, x = b.left + b.width / 2; return x - w < 0 || x + w > innerWidth; }).map(p => p.dataset.id) : [];
      const R = P.map(p => { const b = p.getBoundingClientRect(); return [p.dataset.id, tel ? { left: b.left, right: b.right, top: b.top, bottom: b.bottom + 12 } : b]; }), sovr = [];
      for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const A = R[i][1], B = R[j][1], w = Math.min(A.right, B.right) - Math.max(A.left, B.left), h = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top); if (w > 2 && h > 2) sovr.push(R[i][0] + '/' + R[j][0]); }
      return { n: P.length, tel, fermo, nascoste, coricate, sovr, senzaNome, fuori };
    });
    ok(r.n >= (r.tel ? 6 : 9) && r.fermo && !r.nascoste.length && !r.coricate.length && !r.sovr.length && !r.senzaNome.length && !r.fuori.length, JSON.stringify(r)); await ctx.close();
  });
  // sul telefono le schede sono tutte uguali: stesso spazio fra descrizione e scena, e nessuna scritta delle scene sotto i 7 px
  for (const v of ['iphone13', 'iphoneSE']) await prova(`telefono (${v}): stesso spazio fra testo e scena in ogni scheda, scritte delle scene di almeno 7 px`, async () => {
    const { page, ctx } = await L.open(b, v);
    await page.addStyleTag({ content: '*{content-visibility:visible!important}.orb-il *{animation:none!important}' });
    const r = await page.evaluate(async () => {
      await file360.carica('ORBITA_ILL'); document.querySelector('.nv-pop')?.remove();
      document.querySelector('#orb-tutti').dispatchEvent(new Event('completa')); await new Promise(r => setTimeout(r, 300));
      document.querySelectorAll('.home [hidden]').forEach(e => { if (e.querySelector('.orb-il')) e.hidden = false; });
      const scene = [...document.querySelectorAll('.orb-bx .orb-il')].filter(e => e.offsetWidth); scene.forEach(file360.Orbita.riempi);
      for (let i = 0; i < 600 && !scene.every(e => e.style.getPropertyValue('--s')); i++) await new Promise(r => requestAnimationFrame(r));
      const spazi = new Set(), piccole = new Set();
      for (const il of scene) {
        const R = document.createRange(); R.selectNodeContents(il.closest('.orb-bx').querySelector('.orb-bd'));
        spazi.add(Math.round(il.getBoundingClientRect().top - R.getBoundingClientRect().bottom));
        for (const e of il.querySelectorAll('*')) if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) { const f = parseFloat(getComputedStyle(e).fontSize) * il.style.getPropertyValue('--s'); if (f < 7) piccole.add(`${il.dataset.id} ${f.toFixed(2)} px «${e.textContent.trim().slice(0, 16)}»`); }
      }
      return { n: scene.length, spazi: [...spazi], piccole: [...piccole] };
    });
    ok(r.n >= 51 && r.spazi.length === 1 && r.spazi[0] >= 4 && !r.piccole.length, JSON.stringify(r)); await ctx.close();
  });
  await prova('telefono: sotto «I più usati» un puntino per scheda, quello allungato segue lo scorrimento fino all’ultima; sul computer non c’è', async () => {
    const { page, ctx } = await L.open(b, 'iphoneSE');
    const leggi = () => page.evaluate(() => { const r = e => e.getBoundingClientRect(), p = r(document.querySelector('.orb-punti')), q = r(document.querySelector('.orb-qui')), f = r(document.querySelector('#orb-top .orb-bento')), n = document.querySelectorAll('#orb-top .orb-bento > *').length; return { n, passo: Math.round((q.left - p.left - 2) / 12), posti: Math.round((p.width - 6) / 12), sotto: p.top >= f.bottom && r(document.querySelector('#orb-tutti h2')).top - p.bottom >= 12 }; });
    const vai = async (k, passo) => { await page.evaluate(k => { const f = document.querySelector('#orb-top .orb-bento'); f.scrollLeft = (f.scrollWidth - f.clientWidth) * k; }, k); await page.waitForFunction(x => Math.abs(document.querySelector('.orb-qui').getBoundingClientRect().left - document.querySelector('.orb-punti').getBoundingClientRect().left - 2 - x * 12) < .5, passo, { timeout: 5000 }); };
    let r; for (let i = 0; i < 40 && !(r = await leggi()).sotto; i++) await page.waitForTimeout(100); // il titolo sotto entra con un movimento
    ok(r.n === 8 && r.posti === 8 && r.passo === 0 && r.sotto, JSON.stringify(r));
    await vai(1, 7); await vai(0, 0); await ctx.close();
    const { page: d, ctx: c2 } = await L.open(b, 'desk1440'); ok(await d.evaluate(() => document.querySelector('.orb-punti').offsetHeight) === 0, 'puntini sul computer'); await c2.close();
  });
  await prova('telefono: «Tutti i servizi» ha un puntino per colonna in ogni categoria e segue lo scorrimento; il primo pulsante è in linea col titolo', async () => {
    const { page, ctx } = await L.open(b, 'iphoneSE');
    const leggi = () => page.evaluate(() => { const r = e => e.getBoundingClientRect(), g = document.querySelector('.orb-grp:not([hidden])'), f = g.querySelector('.orb-bento'), p = g.querySelector('.orb-punti'); return { k: g.dataset.k, colonne: new Set([...f.children].map(c => Math.round(r(c).left))).size, posti: Math.round((r(p).width - 6) / 12), scorre: f.scrollWidth > f.clientWidth + 4, rientro: Math.round(r(document.querySelector('.orb-cat')).left - r(document.querySelector('#intents-h')).left) }; });
    const cat = await page.$$eval('.orb-cat', x => x.map(y => y.dataset.k)); ok(cat.length === 7, 'categorie: ' + cat.length);
    for (const k of cat.reverse()) { // l'ultima è «Converti», la prima della fila
      await page.evaluate(k => document.querySelector(`.orb-cat[data-k="${k}"]`).click(), k);
      const r = await leggi(); ok(r.k === k.replace('c:', 'cat:') && r.posti === r.colonne && r.scorre && r.rientro === 0, JSON.stringify(r));
    }
    await page.evaluate(() => { const f = document.querySelector('.orb-grp:not([hidden]) .orb-bento'); f.scrollLeft = f.scrollWidth; });
    await page.waitForFunction(() => document.querySelector('.orb-grp:not([hidden]) .orb-qui').style.transform === 'translateX(60px)', null, { timeout: 5000 });
    await ctx.close();
  });
  // ogni scena sta intera nel suo riquadro, in tutto il ciclo, ed è centrata (28/12: sul telefono erano tagliate ai lati);
  // il data-b di una scena cambiata si corregge con i numeri che questa prova stampa
  for (const v of ['iphone13', 'iphoneSE', 'ipad', 'desk1440']) await prova(`scene intere e centrate nei riquadri di «Tutti i servizi» (${v})`, async () => {
    const { page, ctx } = await L.open(b, v);
    await page.addStyleTag({ content: '*{content-visibility:visible!important}.orb-il .o-ping{display:none!important}' });
    const r = await page.evaluate(async () => {
      await file360.carica('ORBITA_ILL'); document.querySelector('.nv-pop')?.remove();
      document.querySelector('#orb-tutti').dispatchEvent(new Event('completa')); await new Promise(r => setTimeout(r, 300));
      document.querySelectorAll('.home [hidden]').forEach(e => { if (e.querySelector('.orb-il')) e.hidden = false; });
      const scene = [...document.querySelectorAll('.orb-il')]; scene.forEach(file360.Orbita.riempi);
      const pronta = e => !e.offsetWidth || e.style.getPropertyValue('--s');
      for (let i = 0; i < 600 && !scene.every(pronta); i++) await new Promise(r => requestAnimationFrame(r));
      const male = new Set(), viste = new Set(), moti = new Map(scene.map(e => [e, e.getAnimations({ subtree: true })]));
      moti.forEach(l => l.forEach(a => a.pause()));
      const dove = new Map();
      for (let t = 0; t < 4400; t += 400) {
        moti.forEach(l => l.forEach(a => { a.currentTime = 8800 + t; }));
        for (const il of scene) {
          const R = il.getBoundingClientRect(); if (!R.width) continue; viste.add(il.dataset.id);
          const q = dove.get(il) || [1e9, 1e9, -1e9, -1e9]; dove.set(il, q);
          const su = new Map([[il, [1, -1e9, -1e9, 1e9, 1e9]]]);
          for (const x of il.querySelectorAll('*')) {
            const [o, l, a, d, g] = su.get(x.parentElement), s = getComputedStyle(x), c = x.getBoundingClientRect(), op = o * s.opacity;
            const n = [Math.max(l, c.left), Math.max(a, c.top), Math.min(d, c.right), Math.min(g, c.bottom)];
            su.set(x, [op, ...(s.overflow === 'visible' ? [l, a, d, g] : n)]);
            if (op < .1 || x.classList.contains('o-ic') || n[2] - n[0] < .5 || n[3] - n[1] < .5) continue;
            q[0] = Math.min(q[0], n[0] - R.left); q[1] = Math.min(q[1], n[1] - R.top); q[2] = Math.max(q[2], n[2] - R.left); q[3] = Math.max(q[3], n[3] - R.top);
          }
        }
      }
      for (const [il, q] of dove) {
        const s = +il.style.getPropertyValue('--s'), { width: w, height: h } = il.getBoundingClientRect();
        const storta = Math.abs(q[0] + q[2] - w) / 2 > Math.max(6, w * .04), fuori = q[0] < 0 || q[1] < 0 || q[2] > w || q[3] > h;
        if (!s || fuori || storta) male.add(`${il.dataset.id} ${q.map(Math.round)} in ${Math.round(w)}×${Math.round(h)}, scala ${s}`);
      }
      return { male: [...male], viste: viste.size };
    });
    ok(r.viste >= 51 && !r.male.length, r.viste + ' scene, ' + r.male.length + ' fuori posto: ' + r.male.slice(0, 5).join(' | ')); await ctx.close();
  });
  await b.close(); console.log(fallito ? `\n${fallito} FALLITI` : '\ntutti verdi'); process.exit(fallito ? 1 : 0);
})();
