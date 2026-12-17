// Revisione della versione 2.4 prima della pubblicazione (vedi docs/revisioni/REVISIONE-2.4.md): cancelli automatici sulle schermate
// nuove (chat dello studio, segnalazioni, documento aperto, «Continua con questo file», Modifica come Word e tabelle)
// su PC 1440×900 e iPhone 13, in tema chiaro e scuro, più le schermate per il voto.
// Uso: node test/revisione_24.js [cartella delle schermate]   (prima: python3 build.py && python3 build.py --sito)
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs');
const { open, openTool } = require('./lib');
const OUT = process.argv[2] || path.join(__dirname, '..', 'shots', 'revisione-2.4');
const PORTA = 8700 + Math.floor(Math.random() * 90), BASE = `http://127.0.0.1:${PORTA}`;
const AXE = fs.readFileSync(path.join(__dirname, '..', 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
const VISTE = { pc: { viewport: { width: 1440, height: 900 } }, iphone: { ...devices['iPhone 13'] } };
let falliti = 0, controlli = 0;
const segna = (vista, schermata, cancello, ok, dettaglio = '') => { controlli++; if (!ok) { falliti++; console.log(`  ✗ ${vista} · ${schermata} · ${cancello} ${dettaglio}`); } };

// --- misure dentro la pagina, limitate al contenitore della schermata ---
const misure = ({ sel, telefono }) => {
  const root = document.querySelector(sel) || document.body;
  const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const d = el.closest('details:not([open])'); if (d && !el.closest('summary')) return false; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < .1) return false; } return true; };
  const main = document.querySelector('#main');
  const larghezza = document.documentElement.scrollWidth > innerWidth + 1 || (main && main.scrollWidth > main.clientWidth + 1);
  const testo = e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  const esclusi = e => e.closest('.page-canvas, .v-overlay, canvas, svg, .orb-il, .orb-stage, textarea, input, select, [contenteditable]');
  // un testo tagliato è un testo che non sta nella sua scatola e non è un'ellissi voluta
  const tagliati = [...root.querySelectorAll('*')].filter(e => testo(e) && vis(e) && !esclusi(e)).filter(e => { const s = getComputedStyle(e); return e.scrollWidth > e.clientWidth + 1 && s.overflow !== 'visible' && s.textOverflow !== 'ellipsis' && !e.closest('[title]'); })
    .map(e => (e.className || e.tagName) + ': ' + e.textContent.trim().slice(0, 30));
  // le ellissi volute devono avere il testo completo a disposizione (title) quando tagliano davvero
  const ellissiMute = [...root.querySelectorAll('*')].filter(e => testo(e) && vis(e) && !esclusi(e) && getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && !e.closest('[title]'))
    .map(e => (e.className || e.tagName) + ': ' + e.textContent.trim().slice(0, 30));
  // la parte davvero visibile: il riquadro tagliato dalle zone che scorrono (overflow) che lo contengono
  const taglio = e => { let r = e.getBoundingClientRect(), R = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (let x = e.parentElement; x; x = x.parentElement) { const st = getComputedStyle(x); if (st.overflow === 'visible' && st.overflowX === 'visible' && st.overflowY === 'visible') continue; const q = x.getBoundingClientRect(); R = { left: Math.max(R.left, q.left), top: Math.max(R.top, q.top), right: Math.min(R.right, q.right), bottom: Math.min(R.bottom, q.bottom) }; }
    return R; };
  const foglie = [...root.querySelectorAll('*')].filter(e => testo(e) && vis(e) && !esclusi(e)).map(e => ({ e, r: taglio(e) })).filter(x => x.r.right - x.r.left > 1 && x.r.bottom - x.r.top > 1 && x.r.bottom > 0 && x.r.top < innerHeight && x.r.right > 0 && x.r.left < innerWidth);
  // una barra fissa (position sticky o fixed) sopra il contenuto che scorre non è una sovrapposizione: il testo le passa sotto
  const fisso = e => { for (let x = e; x && x !== root.parentElement; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === 'sticky' || p === 'fixed') return x; } return null; };
  const sovr = [];
  for (let i = 0; i < foglie.length; i++) for (let j = i + 1; j < foglie.length; j++) {
    const a = foglie[i], b = foglie[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    if (fisso(a.e) !== fisso(b.e)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 3 && h > 3) sovr.push(`«${a.e.textContent.trim().slice(0, 20)}» / «${b.e.textContent.trim().slice(0, 20)}»`);
  }
  // fuori dallo schermo: un controllo della schermata che esce a destra o a sinistra
  // dentro una fila che scorre di lato (schede, categorie) i pezzi fuori schermo si raggiungono scorrendo: non contano
  const scorre = e => { for (let x = e.parentElement; x; x = x.parentElement) { const s = getComputedStyle(x); if (/(auto|scroll)/.test(s.overflowX) && x.scrollWidth > x.clientWidth + 1) return true; } return false; };
  const fuori = [...root.querySelectorAll('button, a, input, textarea, .btn')].filter(vis).filter(e => !scorre(e)).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map(e => (e.textContent || e.getAttribute('aria-label') || e.className).trim().slice(0, 24));
  const piccoli = telefono ? [...root.querySelectorAll('button, a[href], .btn, input[type=checkbox], [role=button], label.ch-grp-p')].filter(e => vis(e) && getComputedStyle(e).pointerEvents !== 'none' && !e.closest('.v-overlay, .page-canvas'))
    .map(e => { const r = e.getBoundingClientRect(); const lab = e.closest('label'); const rl = lab ? lab.getBoundingClientRect() : r; return { t: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24), w: Math.round(Math.max(r.width, rl.width)), h: Math.round(Math.max(r.height, rl.height)) }; })
    .filter(x => x.w < 44 || x.h < 44).map(x => `${x.t} ${x.w}×${x.h}`) : [];
  const senzaNome = [...root.querySelectorAll('button, a[href], input:not([type=hidden]), textarea')].filter(vis).filter(e => !(e.textContent.trim() || e.getAttribute('aria-label') || e.getAttribute('title') || e.getAttribute('placeholder') || e.labels?.length || e.closest('label'))).map(e => e.outerHTML.slice(0, 60));
  return { larghezza, tagliati: tagliati.slice(0, 5), ellissiMute: ellissiMute.slice(0, 5), sovr: sovr.slice(0, 6), fuori: fuori.slice(0, 5), piccoli: piccoli.slice(0, 6), senzaNome: senzaNome.slice(0, 4) };
};

async function cancelli(p, vista, nome, sel, { telefono = vista === 'iphone', foto = true, temi = ['light', 'dark'], escludi = [] } = {}) {
  for (const tema of temi) {
    await p.evaluate(t => { document.documentElement.dataset.theme = t; }, tema); await p.waitForTimeout(350);
    const m = await p.evaluate(misure, { sel, telefono });
    const s = `${nome} (${tema === 'dark' ? 'scuro' : 'chiaro'})`;
    segna(vista, s, 'G1 larghezza', !m.larghezza);
    segna(vista, s, 'G2 testo intero', !m.tagliati.length && !m.ellissiMute.length, [...m.tagliati, ...m.ellissiMute].join(' | '));
    segna(vista, s, 'G3 sovrapposizioni', !m.sovr.length, m.sovr.join(' | '));
    segna(vista, s, 'G3b dentro lo schermo', !m.fuori.length, m.fuori.join(' | '));
    if (telefono) segna(vista, s, 'G5 tocco ≥ 44 px', !m.piccoli.length, m.piccoli.join(' | '));
    segna(vista, s, 'G7 nomi dei controlli', !m.senzaNome.length, m.senzaNome.join(' | '));
    if (!await p.evaluate(() => !!window.axe)) await p.addScriptTag({ content: AXE });
    const v = await p.evaluate(async ([sel, escl]) => (await axe.run({ include: [[sel]], exclude: [['.page-canvas'], ['.v-overlay'], ['.orb-il'], ['.orb-stage'], ...escl.map(e => [e])] }, { runOnly: ['color-contrast'] })).violations.flatMap(v => v.nodes.map(n => n.target.join(' ') + ' ' + (n.any[0]?.data?.contrastRatio || ''))), [sel, escludi]);
    segna(vista, s, 'G4 contrasto', !v.length, v.slice(0, 4).join(' | '));
    if (foto) await p.screenshot({ path: path.join(OUT, `${vista}-${nome.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${tema === 'dark' ? 'scuro' : 'chiaro'}.png`) });
  }
  await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
}
const traccia = p => { const e = []; p.on('pageerror', x => e.push(x.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND|net::ERR|Failed to load resource/.test(m.text())) e.push(m.text().slice(0, 160)); }); return e; };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn('node', [path.join(__dirname, 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server')), 20000); });
  const b = await chromium.launch();
  try {
    // ---------- chat dello studio: due computer, uno al PC e uno sul telefono ----------
    const cA = await b.newContext({ ...VISTE.pc, bypassCSP: true }), cB = await b.newContext({ ...VISTE.iphone, bypassCSP: true });
    const pa = await cA.newPage(), pb = await cB.newPage(); const eA = traccia(pa), eB = traccia(pb);
    await pa.goto(BASE + '/passa-file/#rete'); await pa.waitForSelector('.rt-crea', { timeout: 30000 });
    await cancelli(pa, 'pc', 'rete prima volta', '#main');
    await pa.click('.rt-crea'); await pa.waitForSelector('.rt-codice .rt-cod'); const codice = (await pa.locator('.rt-codice .rt-cod').innerText()).trim();
    await cancelli(pa, 'pc', 'codice dello studio', '.modal', { temi: ['light'] });
    await pa.locator('.rt-codice button', { hasText: 'Fatto' }).click();
    await pb.goto(BASE + '/passa-file/'); await pb.waitForSelector('.rt-in-cod');
    await cancelli(pb, 'iphone', 'rete prima volta', '#main');
    await pb.fill('.rt-in-cod', codice); await pb.locator('.rt-card button', { hasText: 'Entra' }).click();
    await pa.waitForSelector('.ch-c .ch-dot.acceso', { timeout: 20000 });
    await cancelli(pa, 'pc', 'chat vuota', '#main');
    // nuovo messaggio a una persona, poi un gruppo
    await pa.locator('.ch-nuovo').click(); await pa.waitForSelector('.ch-grp');
    await cancelli(pa, 'pc', 'nuovo messaggio', '.ch-grp', { temi: ['light'] });
    await pa.locator('.ch-grp-p').first().locator('input').check();
    await pa.locator('.ch-grp button:has-text("Scrivi a ")').first().click(); await pa.waitForSelector('.ch-h h3');
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rv-')); fs.writeFileSync(path.join(dir, 'relazione trimestrale.pdf'), fs.readFileSync(path.join(__dirname, 'fixtures', 'contratto.pdf')));
    await pa.fill('.ch-in', 'Ciao, ti mando la relazione: guarda la pagina 3 quando puoi.'); await pa.press('.ch-in', 'Enter');
    await pa.waitForSelector('.ch-m.out .ch-st.ok', { timeout: 30000 });
    await pa.locator('.ch-comp input[type=file]').setInputFiles([path.join(dir, 'relazione trimestrale.pdf')]); await pa.fill('.ch-in', 'Eccola'); await pa.click('.ch-send');
    await pa.waitForSelector('.ch-m.out .ch-f', { timeout: 30000 }); await pa.waitForTimeout(2500);
    await cancelli(pa, 'pc', 'conversazione', '#main');
    // sul telefono: lista e conversazione
    await pb.waitForSelector('.ch-c .ch-badge, .ch-c', { timeout: 20000 }); await pb.waitForTimeout(1500);
    await cancelli(pb, 'iphone', 'chat lista', '#main');
    await pb.locator('.ch-c', { has: pb.locator('.ch-badge') }).first().click().catch(() => pb.locator('.ch-c').nth(1).click());
    await pb.waitForSelector('.ch-m.in', { timeout: 20000 }); await pb.waitForTimeout(800);
    await cancelli(pb, 'iphone', 'conversazione', '#main');
    await pb.locator('.ch-in').fill('Ricevuta, grazie!'); await pb.waitForTimeout(200);
    await cancelli(pb, 'iphone', 'conversazione mentre scrivo', '#main', { temi: ['light'] });
    // gruppo con nome
    // «Crea un gruppo» compare con almeno due colleghi: qui c'è un solo collega, si usa «Nuovo messaggio»
    await pa.locator((await pa.locator('.ch-gruppo').count()) ? '.ch-gruppo' : '.ch-nuovo').first().click(); await pa.waitForSelector('.ch-grp'); await pa.locator('.ch-grp-p').first().locator('input').check();
    await cancelli(pa, 'pc', 'crea un gruppo', '.ch-grp', { temi: ['light', 'dark'] });
    await pa.keyboard.press('Escape');
    // impostazioni
    const imp = pa.locator('[aria-label="Impostazioni della rete"]').first(); if (await imp.count()) { await imp.click(); await pa.waitForSelector('.modal'); await pa.waitForTimeout(4500); segna('pc', 'impostazioni della rete', 'resta aperta dopo 4 s', await pa.locator('.modal').count() > 0); await cancelli(pa, 'pc', 'impostazioni della rete', '.modal', { temi: ['light'] }); await pa.keyboard.press('Escape'); }
    segna('pc', 'chat', 'G6 errori', !eA.length, eA.slice(0, 3).join(' | ')); segna('iphone', 'chat', 'G6 errori', !eB.length, eB.slice(0, 3).join(' | '));
    await cA.close(); await cB.close();

    // ---------- segnalazioni, documento aperto, continua (sito) ----------
    for (const [vista, opt] of Object.entries(VISTE)) {
      const ctx = await b.newContext({ ...opt, bypassCSP: true, acceptDownloads: true }); const p = await ctx.newPage(); const err = traccia(p);
      await p.goto(BASE + '/'); await p.waitForSelector('.foot-sg', { timeout: 30000 });
      await p.click('.foot-sg'); await p.waitForSelector('.sg-t'); await p.waitForTimeout(1200);
      await p.fill('.sg-t', 'Le colonne della tabella a pagina 2 escono sfasate.');
      await cancelli(p, vista, 'segnala un problema', '.modal');
      await p.keyboard.press('Escape');
      // documento aperto: «Cosa ho notato» e ricerca dei servizi
      const pdf = fs.readFileSync(path.join(__dirname, 'fixtures', 'contratto.pdf')).toString('base64');
      await p.evaluate(async d => { const u = Uint8Array.from(atob(d), c => c.charCodeAt(0)); await file360.Flow.homeAdd([new File([u], 'contratto.pdf', { type: 'application/pdf' })]); }, pdf);
      // il PDF si apre nello spazio di lavoro (menu degli strumenti, barra del documento); poi la home con il documento aperto
      await p.waitForSelector('.tool[data-spazio].sl-vedi .v-canvas', { timeout: 20000 }); await p.waitForTimeout(1200);
      await cancelli(p, vista, 'spazio di lavoro', '#main');
      await p.evaluate(() => { location.hash = ''; });
      await p.waitForSelector('.wb-doc', { timeout: 20000 }); await p.waitForSelector('.wb-ins-t, .insight', { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(1800);
      segna(vista, 'documento aperto', '«Cosa ho notato» presente', await p.locator('.wb-ins-t, .ins-box .insight, .insight').count() > 0);
      await cancelli(p, vista, 'documento aperto', '#main');
      const q = p.locator('.wb-f-qw input, .wb-f-q').first(); if (await q.count()) { await q.fill('ruota'); await p.waitForTimeout(500); await cancelli(p, vista, 'ricerca dei servizi', '#main', { temi: ['light'] }); await q.fill(''); }
      // fine strumento: Ruota, poi «Continua con questo file»
      await p.goto(BASE + '/ruotare-pdf/'); await p.waitForSelector('input[type=file]', { state: 'attached', timeout: 30000 });
      await p.locator('input[type=file]').first().setInputFiles(path.join(__dirname, 'fixtures', 'contratto.pdf'));
      await p.waitForSelector('.tool .btn-run', { timeout: 30000 }); await p.waitForTimeout(800); await p.locator('.tool button', { hasText: /^\s*A destra\s*$/ }).first().click(); await p.locator('.tool .btn-run').last().click();
      await p.waitForSelector('.scrim:not(.busy) .modal.res', { timeout: 60000 }); await p.waitForTimeout(2500);
      await cancelli(p, vista, 'fine strumento e continua', '.modal.res');
      await p.keyboard.press('Escape');
      if (vista === 'pc') { // pagina di chi sviluppa
        await p.goto(BASE + '/#segnalazioni'); await p.waitForSelector('.sg-casella .rt-card', { timeout: 30000 }); await cancelli(p, vista, 'segnalazioni ricevute, prima volta', '#main');
      }
      segna(vista, 'sito', 'G6 errori', !err.length, err.slice(0, 3).join(' | '));
      await ctx.close();
    }

    // ---------- Modifica come Word e tabelle (app in un file) ----------
    for (const vista of ['desk1440', 'iphone13']) {
      const v = vista === 'desk1440' ? 'pc' : 'iphone';
      const { page } = await open(b, vista); const err = traccia(page);
      await openTool(page, 'modifica', ['../bench/tabelle/intestazione-unita.pdf']); await page.waitForSelector('.v-overlay .ln-cell', { timeout: 30000 }); await page.waitForTimeout(800);
      await cancelli(page, v, 'modifica con la barra di Word', '.tool', { temi: ['light', 'dark'] });
      await page.locator('.v-overlay .ln-cell').nth(6).click(); await page.waitForSelector('.tb-bar'); await page.waitForTimeout(400);
      await cancelli(page, v, 'modifica, barra della tabella', '.tool', { temi: ['light', 'dark'] });
      const sb = page.locator('.tb-bar'); const r = await sb.boundingBox(); const vw = page.viewportSize().width;
      segna(v, 'barra della tabella', 'dentro lo schermo', r && r.x >= 0 && r.x + r.width <= vw + 1, JSON.stringify(r));
      segna(v, 'modifica', 'G6 errori', !err.length, err.slice(0, 3).join(' | '));
      await page.context().close();
    }
  } finally { await b.close(); srv.kill(); }
  console.log(`\n${controlli} controlli · ${falliti ? falliti + ' FALLITI' : 'tutti superati'} · schermate in ${OUT}`);
  process.exit(falliti ? 1 : 0);
})();
