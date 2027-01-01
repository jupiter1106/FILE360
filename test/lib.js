// Utilità comuni ai test: apertura dell'app, caricamento file, attese.
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
// SENZA_SOTTOFONDO=1: il codice degli altri strumenti non si prepara mai da solo; le prove verdi dicono che ogni strumento chiede da sé tutto
// ciò che usa (le operazioni non aspettano più i moduli del sottofondo, withBusy in src/app/lavori.js)
// Le animazioni senza fine (orbita della home, logo, scene) qui le disegna il processore: una home aperta ne occupa da sola più di uno, e con più
// prove insieme la macchina non fa altro. Si fermano in tutte le prove, salvo in quelle che le guardano, dove sta fermo solo il logo
// ({ logo: true } lo lascia girare). Le animazioni che finiscono restano: il programma ne aspetta la fine.
const GUARDANO = new Set(['ui.test.js', 'pro.test.js', 'scene.test.js', 'scoperta.test.js']);
const calma = () => setInterval(() => {
  for (const a of document.getAnimations()) if (a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity) a.pause();
}, 500);
const logoFermo = () => {
  const s = new CSSStyleSheet(); s.replaceSync('.logo-live *{animation-play-state:paused!important}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s];
};
const lancia = chromium.launch.bind(chromium);
chromium.launch = async o => {
  const b = await lancia(o), nuovo = b.newContext.bind(b), tutto = GUARDANO.has(path.basename(process.argv[1] || ''));
  b.newContext = async ({ logo, ...x } = {}) => {
    const c = await nuovo(x);
    if (process.env.SENZA_SOTTOFONDO) await c.addInitScript(() => { window.FILE360_SENZA_SOTTOFONDO = true; });
    if (!tutto) await c.addInitScript(calma); else if (!logo) await c.addInitScript(logoFermo);
    return c;
  };
  return b;
};
const FIX = path.join(__dirname, 'fixtures');
// la build da provare si legge al momento dell'uso (OFFICINA può essere impostata dopo il caricamento di questo file)
// OFFICINA può essere anche l'indirizzo del sito (http://…): le stesse prove sul sito servito con le sue intestazioni
const appUrl = () => /^https?:/.test(process.env.OFFICINA || '') ? process.env.OFFICINA : 'file://' + path.resolve(process.env.OFFICINA || path.join(__dirname, '..', 'dist', 'file360.html'));
const APP = appUrl();
const VIEW = {
  desk1440: { viewport: { width: 1440, height: 900 } },
  desk1280: { viewport: { width: 1280, height: 720 } },
  ipad: { ...devices['iPad (gen 7)'] },
  iphoneSE: { ...devices['iPhone SE'] },
  iphone13: { ...devices['iPhone 13'] },
  android: { ...devices['Pixel 5'] },
  w320: { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
// file adatto a ogni strumento
const FILE_FOR = {
  unisci: ['contratto.pdf', 'appunti-2.pdf'], immagini: ['foto-documento.jpg'], dividi: ['contratto.pdf'], assistente: ['contratto.pdf'],
  immaginipdf: ['contratto.pdf'], impagina: ['contratto.pdf'], proteggi: ['contratto.pdf'], migliora: ['foto-documento.jpg'], comprimi: ['pesante.pdf'],
  modifica: ['contratto.pdf'], ruota: ['contratto.pdf'], ordina: ['contratto.pdf'], numeri: ['contratto.pdf'], ocr: ['scansione.pdf'], word: ['contratto.pdf'],
  pdfa: ['contratto.pdf'], verificapdfa: ['contratto.pdf'], moduli: ['modulo.pdf'], firme: ['delibera.pdf.p7m'], excel: ['contratto.pdf'],
  raccogli: ['studio.pdf'], fatture: ['IT01234567890_FPR01.xml'], estrai: ['contratto.pdf'], confronta: ['contratto.pdf', 'appunti-2.pdf'], oscura: ['contratto.pdf'],
};
const fx = n => path.join(FIX, n);
// Il motore OCR (Tesseract) e i modelli di lingua l'app li prende dalla rete al primo uso: nei test arrivano dai
// pacchetti npm del progetto (package.json), così l'OCR gira anche senza rete e sempre con la stessa versione.
const NM = path.join(__dirname, '..', 'node_modules');
async function routeOcr(ctx) {
  const fs = require('fs');
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/|tessdata\.projectnaptha\.com/, route => {
    const u = route.request().url(); let f = null, m;
    if ((m = u.match(/tesseract\.js@[\d.]+\/dist\/(.+)$/))) f = path.join(NM, 'tesseract.js', 'dist', m[1]);
    else if ((m = u.match(/tesseract\.js-core@[\d.]+\/(.+)$/))) f = path.join(NM, 'tesseract.js-core', m[1]);
    else if ((m = u.match(/@tesseract\.js-data\/(\w+)\/([\w.]+)\/(.+)$/))) f = path.join(NM, '@tesseract.js-data', m[1], m[2], m[3]);
    else if ((m = u.match(/projectnaptha\.com\/[\w.]+\/(\w+)\.traineddata\.gz$/))) f = path.join(NM, '@tesseract.js-data', m[1], '4.0.0_best_int', m[1] + '.traineddata.gz');
    if (f && fs.existsSync(f)) return route.fulfill({ path: f, headers: { 'access-control-allow-origin': '*' }, contentType: /\.wasm$/.test(f) ? 'application/wasm' : /\.js$/.test(f) ? 'text/javascript' : 'application/octet-stream' });
    console.log('OCR: file non trovato per', u); return route.abort();
  });
}
// COPERTURA_CSS=cartella: durante le prove la pagina segna quali selettori dello stile trovano almeno un elemento (senza gli
// stati del mouse e gli pseudo-elementi); all'uscita l'elenco va in cartella/<pid>.json (tools/build/css-gemelle.py)
const USATI = new Set();
async function copertura(ctx) {
  if (!copertura.pronta) {
    copertura.pronta = true;
    process.on('exit', () => { try { fs.mkdirSync(process.env.COPERTURA_CSS, { recursive: true }); fs.writeFileSync(path.join(process.env.COPERTURA_CSS, process.pid + '.json'), JSON.stringify([...USATI])); } catch { } });
  }
  await ctx.exposeBinding('__cssUsati', (_, l) => { for (const x of l) USATI.add(x); });
  // COPERTURA_COPPIE=elenco.json (css-gemelle.py --coppie): per ogni coppia di selettori, se trovano mai lo stesso elemento
  const coppie = process.env.COPERTURA_COPPIE ? JSON.parse(fs.readFileSync(process.env.COPERTURA_COPPIE, 'utf8')) : [];
  await ctx.addInitScript(coppie => {
    const visti = new Set(), dinamici = /::?(hover|focus-visible|focus-within|focus|active|visited|before|after|placeholder|marker|selection|backdrop|first-line|first-letter|-webkit-[\w-]+|-moz-[\w-]+)(?![\w-])/g;
    const giro = () => {
      const nuovi = [];
      const scorri = rr => { for (const r of rr) { if (r.cssRules && !(r instanceof CSSStyleRule)) { scorri(r.cssRules); continue; } if (!(r instanceof CSSStyleRule)) continue;
        for (const sel of r.selectorText.split(/,(?![^()]*\))/)) { const k = sel.trim(); if (visti.has(k)) continue; let ok; try { ok = !!document.querySelector(k.replace(dinamici, '') || '*'); } catch { ok = true; } if (ok) { visti.add(k); nuovi.push(k); } }
        if (r.cssRules && r.cssRules.length) scorri(r.cssRules); } };
      try { for (const f of [...document.styleSheets, ...(document.adoptedStyleSheets || [])]) { try { scorri(f.cssRules); } catch { } } } catch { }
      // e le classi che stanno insieme sullo stesso elemento (css-gemelle.py: due regole possono toccare lo stesso elemento?)
      for (const e of document.querySelectorAll('[class]')) { const c = e.tagName.toLowerCase() + ' ' + [...e.classList].sort().join(' '); if (!visti.has(c)) { visti.add(c); nuovi.push('@el ' + c); } }
      const qsa = new Map(), tutti = k => { if (!qsa.has(k)) { let l = []; try { l = [...document.querySelectorAll(k.replace(dinamici, '') || '*')]; } catch { } qsa.set(k, l); } return qsa.get(k); };
      coppie.forEach(([a, b], i) => { const k = '@coppia ' + i; if (visti.has(k)) return; const B = new Set(tutti(b)); if (B.size && tutti(a).some(e => B.has(e))) { visti.add(k); nuovi.push(k); } });
      if (nuovi.length) window.__cssUsati(nuovi).catch(() => { });
    };
    setInterval(giro, coppie.length ? 1500 : 700);
  }, coppie);
}
// contesti aperti: chi esegue i test li chiude tra un test e l'altro (ogni pagina aperta anima lo sfondo)
const OPEN = [];
async function closeAll() { const l = OPEN.splice(0); await Promise.all(l.map(c => c.close().catch(() => { }))); }
async function open(browser, view = 'desk1440', scheme = 'light', extra = {}) {
  const { defaultBrowserType, ...opts } = VIEW[view];
  const { ocr, ...ex2 } = extra; const ctx = await browser.newContext({ ...opts, colorScheme: scheme, acceptDownloads: true, ...ex2 });
  OPEN.push(ctx);
  // i servizi MQTT pubblici (presentazione dei telefoni, ponte della rete) non si raggiungono dalle prove: nessuno, salvo
  // chi ne imposta uno locale (le prove di «Dal telefono» e della rete in modalità ponte)
  await ctx.addInitScript(() => { if (!('FILE360_RETE_PONTI' in window)) window.FILE360_RETE_PONTI = []; });
  if (extra.ocr !== false) await routeOcr(ctx);
  if (process.env.COPERTURA_CSS) await copertura(ctx);
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', e => page.errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') page.errs.push('console: ' + m.text().slice(0, 300)); });
  await page.goto(appUrl());
  await page.waitForSelector('.tool-card, .hm-tool, .intent');
  // «Tutti i servizi» arriva subito dopo l'apertura: le prove partono a home completa
  await page.waitForSelector('#orb-tutti[data-pieno]', { state: 'attached', timeout: 20000 }).catch(() => { });
  return { ctx, page };
}
// apre uno strumento e gli dà i file (dal riquadro di caricamento)
async function openTool(page, id, files = FILE_FOR[id]) {
  await page.evaluate(i => { location.hash = i; }, id);
  await page.waitForSelector('.tool .dropzone, .tool .ws, .tool .stage > *');
  if (files && files.length) {
    // la prima volta il codice dello strumento arriva dopo la sua cornice: si aspetta il riquadro dei file (o il lavoro già aperto)
    await page.waitForSelector('.tool .dz-input, .tool .ws', { state: 'attached', timeout: 15000 }).catch(() => {});
    const inp = page.locator('.tool .dz-input').first();
    if (await inp.count()) await inp.setInputFiles(files.map(fx));
  }
}
// a riposo: nessun «sto lavorando» per 250 ms di fila (con la macchina carica il riquadro compare un attimo dopo il gesto: guardando
// una volta sola si passava prima che il lavoro cominciasse)
const idle = async (page, ms = 20000) => {
  const fine = Date.now() + ms;
  for (let libero = 0; Date.now() < fine; ) {
    const occupato = await page.evaluate(() => !!document.querySelector('.scrim.busy')).catch(() => true);
    if (occupato) libero = 0; else if (!libero) libero = Date.now(); else if (Date.now() - libero >= 250) return;
    await new Promise(r => setTimeout(r, 60));
  }
};
// aspetta che diventi vero ciò che si controlla (funzione della prova, anche asincrona) → l'ultimo valore. Al posto di «aspetta N ms e
// guarda»: finisce appena è vero e, se la macchina è carica, dà il tempo che serve; chi chiama controlla il valore con ok()
async function diventa(f, ms = 30000) {
  const fine = Date.now() + ms;
  for (; ;) {
    const v = await Promise.resolve().then(f).catch(() => false);
    if (v || Date.now() > fine) return v;
    await new Promise(r => setTimeout(r, 100));
  }
}
// lo stesso per un valore da controllare dopo: rilegge finché è quello giusto → l'ultima lettura, giusta o no
async function quando(leggi, giusto, ms) {
  let v; await diventa(async () => giusto(v = await leggi()), ms); return v;
}
// attende che una condizione asincrona nella pagina sia vera (waitForFunction non aspetta le promesse: una promessa è sempre «vera»)
async function finche(page, fn, arg, { timeout = 15000, ogni = 300 } = {}) {
  const fine = Date.now() + timeout;
  for (; ;) {
    if (await page.evaluate(fn, arg).catch(() => false)) return;
    if (Date.now() > fine) throw new Error('condizione non raggiunta in ' + timeout + ' ms');
    await new Promise(r => setTimeout(r, ogni));
  }
}
module.exports = { diventa, quando, finche, closeAll, chromium, devices, VIEW, FILE_FOR, FIX, fx, APP, open, openTool, idle, routeOcr };
