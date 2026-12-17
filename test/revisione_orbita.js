// Revisione di «Orbita» prima della pubblicazione (vedi docs/revisioni/REVISIONE-ORBITA.md): cancelli automatici G1–G8 e
// schermate di ogni vista su PC, iPhone 13 e iPhone SE.   Uso: node test/revisione_orbita.js [cartella delle schermate]
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs');
const OUT = process.argv[2] || path.join(__dirname, '..', 'shots', 'revisione');
const PORTA = 8800 + Math.floor(Math.random() * 100), BASE = `http://127.0.0.1:${PORTA}`;
const AXE = fs.readFileSync(path.join(__dirname, '..', 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
const VISTE = { pc: { viewport: { width: 1440, height: 900 } }, iphone: { ...devices['iPhone 13'] }, iphonese: { ...devices['iPhone SE'] } };
const esiti = []; let falliti = 0;
const segna = (vista, schermata, cancello, ok, dettaglio = '') => { esiti.push({ vista, schermata, cancello, ok, dettaglio }); if (!ok) { falliti++; console.log(`  ✗ ${vista} · ${schermata} · ${cancello} ${dettaglio}`); } };

// --- misure dentro la pagina ---
const misure = () => {
  const main = document.querySelector('#main');
  const larghezza = document.documentElement.scrollWidth > innerWidth + 1 || (main && main.scrollWidth > main.clientWidth + 1);
  const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const d = el.closest('details:not([open])'); if (d && !el.closest('summary')) return false; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < .1) return false; } return true; };
  const dentroOrbita = el => !!el.closest('.orb-il, .orb-stage, .orb-blob');
  const SEL = '.orb-bt,.orb-bd,.orb-tg,.orb-cat b,.orb-cat small,.orb-act,.orb-pick,.orb-guide span,.orb-mode button,.orb-net-t b,.orb-net-t span,.orb-net-h h2,.orb-net-h p,.orb-sec-h h2,.orb-sec-h p,.orb-sel-h h3,.orb-sel-h span,.nv-pop b,.nv-pop li,.nv-v li,.nv-testa b,.rt-card b,.rt-card p,.pa-diretto-b,.pa-torna-b,.hero.orb-hero h1,.orb-sub,.wb-f-t b,.wb-f-tab,.wb-fun-h h3,.wb-docinfo h2,.wb-ins-t';
  const tagliati = [...document.querySelectorAll(SEL)].filter(e => vis(e) && !dentroOrbita(e) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map(e => e.className + ': ' + e.textContent.slice(0, 30));
  // testi foglia dell'interfaccia (fuori da illustrazioni e orbita), visibili nello schermo
  const foglie = [...document.querySelectorAll('#main *')].filter(e => !dentroOrbita(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && vis(e)).map(e => ({ e, r: e.getBoundingClientRect() })).filter(x => x.r.bottom > 0 && x.r.top < innerHeight);
  const sovr = [];
  for (let i = 0; i < foglie.length; i++) for (let j = i + 1; j < foglie.length; j++) {
    const a = foglie[i], b = foglie[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 3 && h > 3) sovr.push(`«${a.e.textContent.trim().slice(0, 20)}» / «${b.e.textContent.trim().slice(0, 20)}»`);
  }
  return { larghezza, tagliati, sovr: sovr.slice(0, 6) };
};
const tocco = () => [...document.querySelectorAll('#main .orb-hero button, #main .orb-hero a.orb-guide, #main .orb-jump a, #main .orb-bx, #main .orb-cat, #main .orb-act, #main .orb-mode button, #main .orb-net-c, #main .pa-diretto-b, #main .pa-torna-b, #main .rt-card .btn, #main .wb-f, #main .wb-f-tab, #main .orb-hero .wb-docacts .btn')]
  .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).pointerEvents !== 'none'; })
  .map(e => ({ t: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) }))
  .filter(x => x.w < 44 || x.h < 44);
const illustrazioni = () => {
  const st = document.createElement('style'); st.textContent = '.orb-il *{animation-play-state:paused!important;animation-delay:-2.7s!important}'; document.head.append(st);
  document.querySelectorAll('.orb-il').forEach(el => Orbita.riempi(el));
  return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
    const out = [];
    const vis = el => { for (let e = el; e && !e.classList.contains('orb-il'); e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || +s.opacity < .1) return false; } return true; };
    for (const il of document.querySelectorAll('.orb-il')) {
      const ic = il.querySelector('.o-ic'); if (!ic || !il.getClientRects().length) continue;
      const box = il.getBoundingClientRect();
      const t = [...ic.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && vis(e)).map(e => ({ e, r: e.getBoundingClientRect() })).filter(x => x.r.width > 0);
      for (const x of t) if (x.r.left < box.left - 2 || x.r.right > box.right + 2 || x.r.bottom > box.bottom + 2) out.push(`${il.dataset.id}: «${x.e.textContent.trim().slice(0, 18)}» esce dal riquadro`);
      for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
        const a = t[i], b = t[j]; if (a.e.contains(b.e) || b.e.contains(a.e) || a.e.closest('.o-gone') || b.e.closest('.o-gone')) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 2 && h > 2) out.push(`${il.dataset.id}: «${a.e.textContent.trim().slice(0, 14)}» copre «${b.e.textContent.trim().slice(0, 14)}»`);
      }
    }
    st.remove(); r(out);
  })));
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn('node', [path.join(__dirname, 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server')), 20000); });
  const b = await chromium.launch();
  for (const [vista, opt] of Object.entries(VISTE)) {
    console.log('— ' + vista);
    const ctx = await b.newContext({ ...opt, acceptDownloads: true, bypassCSP: true }); const p = await ctx.newPage(); const errori = [];
    p.on('pageerror', e => errori.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND|net::ERR/.test(m.text())) errori.push(m.text().slice(0, 160)); });
    const foto = async (nome, sel) => { await p.waitForTimeout(500); if (sel) { const el = p.locator(sel).first(); await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(1200); await el.screenshot({ path: path.join(OUT, `${vista}-${nome}.png`) }); } else await p.screenshot({ path: path.join(OUT, `${vista}-${nome}.png`) }); };
    const controlla = async nome => {
      const m = await p.evaluate(misure);
      segna(vista, nome, 'G1 larghezza', !m.larghezza);
      segna(vista, nome, 'G2 testo intero', !m.tagliati.length, m.tagliati.join(' | '));
      segna(vista, nome, 'G3 sovrapposizioni', !m.sovr.length, m.sovr.join(' | '));
      if (vista !== 'pc') { const t = await p.evaluate(tocco); segna(vista, nome, 'G5 tocco ≥ 44 px', !t.length, JSON.stringify(t.slice(0, 5))); }
    };
    const axe = async (nome) => {
      await p.addScriptTag({ content: AXE });
      const r = await p.evaluate(async () => (await axe.run({ include: [['#main']], exclude: [['.orb-il'], ['.orb-stage'], ['.orb-blob']] }, { runOnly: ['color-contrast'] })).violations.flatMap(v => v.nodes.map(n => n.target.join(' ') + ' ' + (n.any[0]?.data?.contrastRatio || ''))));
      segna(vista, nome, 'G4 contrasto', !r.length, r.slice(0, 5).join(' | '));
    };
    // home
    await p.goto(BASE + '/'); await p.waitForSelector('.orb-hero'); await p.waitForTimeout(1500);
    await foto('01-home'); await controlla('home: primo schermo'); await axe('home chiara');
    const pick = await p.evaluate(() => { const r = document.querySelector('.orb-pick').getBoundingClientRect(); return { b: r.bottom, vh: innerHeight, c: (r.top + r.bottom) / 2 }; });
    segna(vista, 'home', 'disco nel primo schermo', pick.b <= pick.vh, JSON.stringify(pick));
    await foto('02-rete', '.orb-net'); await controlla('home: rete');
    await foto('03-piu-usati', '#orb-top'); await controlla('home: più usati');
    const cats = await p.locator('.orb-cat').count();
    for (let i = 0; i < cats; i++) { await p.locator('.orb-cat').nth(i).click(); await p.waitForTimeout(900); await foto(`04-categoria-${i + 1}`, '#orb-tutti'); await controlla('categoria ' + (i + 1)); }
    await p.locator('.orb-mode button', { hasText: 'Per attività' }).click();
    const atts = await p.locator('.orb-act').count();
    for (let i = 0; i < atts; i++) { await p.locator('.orb-act').nth(i).click(); await p.waitForTimeout(900); if (i < 3 || vista === 'pc') await foto(`05-attivita-${i + 1}`, '#orb-tutti'); await controlla('attività ' + (i + 1)); }
    const ill = await p.evaluate(illustrazioni); segna(vista, '51 illustrazioni', 'G7 illustrazioni', !ill.length, ill.slice(0, 8).join(' | '));
    // movimento fermo con «Animazioni: No» e con «riduci movimento»
    const fermo = await p.evaluate(() => { document.documentElement.dataset.anim = 'off'; return document.querySelector('.orb-ring').getAnimations().every(a => a.playState === 'paused'); });
    segna(vista, 'orbita', 'G8 animazioni No', fermo);
    await p.evaluate(() => { delete document.documentElement.dataset.anim; });
    await p.emulateMedia({ reducedMotion: 'reduce' }); const rid = await p.evaluate(() => document.querySelector('.orb-ring').getAnimations().every(a => a.playState === 'paused')); await p.emulateMedia({ reducedMotion: 'no-preference' });
    segna(vista, 'orbita', 'G8 riduci movimento', rid);
    // tema scuro
    await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await p.evaluate(() => document.querySelector('#main').scrollTo(0, 0));
    await foto('06-scuro'); await foto('07-scuro-piu-usati', '#orb-top'); await axe('home scura'); await controlla('home scura');
    await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    // documento aperto: l'orbita si fa da parte
    await p.evaluate(async () => { const r = await fetch('/'); void r; });
    const pdf = fs.readFileSync(path.join(__dirname, 'fixtures', 'contratto.pdf')).toString('base64');
    await p.evaluate(async d => { const u = Uint8Array.from(atob(d), c => c.charCodeAt(0)); await file360.Flow.homeAdd([new File([u], 'contratto.pdf', { type: 'application/pdf' })]); }, pdf);
    // il PDF si apre nello spazio di lavoro (menu degli strumenti, barra del documento); poi la home con il documento aperto
    await p.waitForSelector('.tool[data-spazio].sl-vedi .v-canvas', { timeout: 20000 }); await p.waitForTimeout(1200);
    await foto('08a-spazio-di-lavoro'); await axe('spazio di lavoro'); await controlla('spazio di lavoro');
    await p.evaluate(() => { location.hash = ''; });
    await p.waitForSelector('.wb-doc', { timeout: 20000 }); await p.evaluate(() => document.querySelector('#main').scrollTo(0, 0)); await p.waitForTimeout(1800); await foto('08-documento'); await axe('home con documento'); await controlla('home con documento');
    await foto('08b-funzioni', '.wb-fun');
    // novità e cronologia
    await p.evaluate(() => { file360.Novita.mostra(); }); await p.waitForSelector('.nv-pop'); await foto('09-novita'); await controlla('novità');
    await p.locator('.nv-pop button', { hasText: 'Tutte le versioni' }).click(); await p.waitForSelector('.nv-lista'); await foto('10-cronologia', '.nv-modal'); await controlla('cronologia');
    await p.keyboard.press('Escape');
    // passa file e rete dello studio
    await p.goto(BASE + '/passa-file/'); await p.waitForSelector('.pa-diretto-b'); await p.click('.pa-diretto-b'); await p.waitForSelector('.pa-torna-b'); await p.waitForTimeout(1500); await foto('11-passa'); await controlla('passa: telefono e computer');
    await p.click('.pa-torna-b'); await p.waitForSelector('.rt-crea, .rt-grid, .rt-vuoto', { timeout: 15000 }); await foto('12-rete-prima-volta'); await controlla('rete: prima volta'); await axe('rete');
    segna(vista, 'tutte', 'G6 errori', !errori.length, errori.slice(0, 4).join(' | '));
    await ctx.close();
  }
  // strumenti: nessuna regressione di impaginazione (G1, G2, G6) su PC e iPhone
  for (const [vista, opt] of [['pc', VISTE.pc], ['iphone', VISTE.iphone], ['iphonese', VISTE.iphonese]]) {
    const ctx = await b.newContext(opt); const p = await ctx.newPage(); const errori = []; p.on('pageerror', e => errori.push(e.message));
    await p.goto(BASE + '/'); await p.waitForSelector('.orb-hero');
    const ids = await p.evaluate(() => Object.keys(file360.TOOLS));
    const male = [];
    for (const id of ids) { await p.evaluate(i => { location.hash = i; }, id); await p.waitForTimeout(700); const m = await p.evaluate(misure); if (m.larghezza || m.tagliati.length) male.push(id); }
    segna(vista, `${ids.length} strumenti`, 'G1/G2 strumenti', !male.length, male.join(','));
    segna(vista, 'strumenti', 'G6 errori', !errori.length, errori.slice(0, 3).join(' | '));
    await ctx.close();
  }
  await b.close(); srv.kill();
  fs.writeFileSync(path.join(OUT, 'cancelli.json'), JSON.stringify(esiti, null, 1));
  const n = esiti.length;
  console.log(falliti ? `\n${falliti} cancelli non superati su ${n}` : `\ntutti i ${n} cancelli superati`);
  process.exit(falliti ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
