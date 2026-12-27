// La matita ricorda sempre (src/app/passaggi/stati.js, Flow.ripresa, modifica/ripresa.js): ogni passaggio fatto da uno strumento
// si riapre com'era, anche dopo aver tolto un passaggio che stava prima, quando le pagine sono altre, in un altro ordine o
// girate in un altro modo. Per testo, campi, aree da oscurare e commenti: si fa un passaggio prima (pagina girata, pagina
// tolta, testo aggiunto), si lavora, si toglie quello prima, si riapre con la matita: c'è tutto, e riapplicando senza
// toccare niente il documento resta uguale. Per OCR, «Migliora», «Impagina», PDF/A, «Comprimi»: le scelte sono quelle.
const { chromium, open, fx, closeAll } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const b = await chromium.launch();
  let fallito = 0;
  const solo = process.argv[2]; // una parola del nome: solo quelle prove
  const prova = async (nome, f) => { if (solo && !nome.includes(solo)) return; await closeAll(); const t0 = Date.now(); try { const r = await f(); console.log(`  ✓ ${nome}${r ? ' ' + r : ''} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${(e.message || e).split('\n').slice(0, 5).join('\n     ')}`); } };
  const apri = async f => {
    const { page: p } = await open(b, 'desk1440');
    p.setDefaultTimeout(30000);
    await p.locator('.wb-input').setInputFiles(fx(f)); await p.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
    await p.evaluate(() => {
      const F = file360.Flow, W = window;
      W.fai = async t => { const { Comandi } = await file360.carica('Comandi'); if (t[0] !== '!') { await Comandi.esegui(Comandi.capisci(t)); await F.current().letta; return; } const pdf = await file360.loadLib(F.current().bytes), f = await pdf.embedFont('Helvetica'); pdf.getPages().forEach((p, i) => p.drawText(t.slice(1) + i, { x: 60, y: 40, size: 11, font: f })); F.push(await pdf.save(), 'x.pdf', 'modifica', 'Scritto'); await F.current().letta; };
      W.disegni = async (v = F.current()) => { const d = await file360.pdfDocument({ data: v.bytes.slice() }).promise, r = []; for (let i = 1; i <= Math.min(3, d.numPages); i++) { const p = await d.getPage(i), vp = p.getViewport({ scale: 0.8 }), c = new OffscreenCanvas(Math.round(vp.width), Math.round(vp.height)), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await p.render({ canvasContext: x, viewport: vp }).promise; r.push({ w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data }); } r.n = d.numPages; d.destroy(); return r; };
      W.diversi = (a, b) => { if (a.n !== b.n) return 1e9; return Math.max(...a.map((p, i) => { const q = b[i]; if (p.w !== q.w || p.h !== q.h) return 1e9; let k = 0; for (let j = 0; j < p.d.length; j += 4) if (Math.abs(p.d[j] - q.d[j]) > 60) k++; return k; })); };
    });
    return p;
  };
  const scegli = async (p, id) => {
    await p.click(`.sl-voce[data-id="${id}"]`);
    await p.waitForFunction(i => document.querySelector(`.sl-voce[data-id="${i}"]`)?.getAttribute('aria-current') === 'page' && document.querySelector('#main .tool[data-spazio] .stage .ws') && !document.querySelector('.sl-fantasma'), id, { timeout: 30000 });
    await p.waitForTimeout(600);
  };
  const quanti = (p, n) => p.waitForFunction(n => file360.Flow.pila().length === n, n, { timeout: 60000 });
  const applica = async (p, n) => { const s = await p.evaluate(() => file360.Flow.state().n); await p.click('.stage .btn-run'); await p.waitForFunction(s => file360.Flow.state().n > s && !file360.Busy?.el, s, { timeout: 40000 }); const X = p.locator('.modal.res'); await p.waitForTimeout(500); if (await X.count()) { await X.getByRole('button', { name: 'Torna al documento' }).click(); await p.waitForTimeout(600); } if (n) await quanti(p, n); await p.evaluate(() => file360.Flow.current().letta); };
  const togliPrimo = async (p, n) => { await p.evaluate(async () => { const { Passaggi } = await file360.carica('Passaggi'); await Passaggi.togli(file360.Flow.pila()[1]); await file360.Flow.current().letta; }); await quanti(p, n); await p.waitForTimeout(400); };
  // apre con la matita l'ultimo passaggio (o quello dato) e controlla che non dica «si rifà da capo»
  const matita = async (p, n = 0) => {
    await p.evaluate(async n => { const { Passaggi } = await file360.carica('Passaggi'), l = file360.Flow.pila(); Passaggi.cambia(n ? l[n] : l.at(-1)); }, n);
    await p.locator('.sl-pila-nota', { hasText: /ritocca e applica|si rifà da capo/ }).waitFor({ timeout: 20000 });
    ok(!/da capo/.test(await p.locator('.sl-pila-nota').innerText()), 'dice che si rifà da capo'); await p.waitForTimeout(900);
  };
  const PRIMA = ['ruota la 1 a destra', 'elimina la 1', '!UNO'];

  // strumenti che lavorano in un punto della pagina: come si fa il passaggio, che cosa si deve ritrovare
  const POSTI = {
    'modifica|contratto.pdf': {
      async fa(p) {
        // su una pagina messa di traverso le righe non si riscrivono: si aggiunge una casella
        const righe = await p.waitForSelector('.v-overlay .ln', { timeout: 4000 }).catch(() => null);
        if (!righe) { await p.evaluate(() => window.__ed.md.setMode('text')); const r = await p.locator('.tool .v-overlay').boundingBox(); await p.mouse.click(r.x + 200, r.y + 150); await p.waitForTimeout(300); await p.keyboard.type('casella ZORRO'); await p.keyboard.press('Escape'); await p.waitForTimeout(300); return; }
        await p.waitForTimeout(400); await p.locator('.v-overlay .ln').nth(2).dblclick(); await p.waitForTimeout(300); await p.keyboard.press('End'); await p.keyboard.type(' ZORRO'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        await p.locator('.v-overlay .ln').nth(6).dblclick(); await p.waitForTimeout(300); await p.keyboard.press('Home'); await p.keyboard.type('ALFA '); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      },
      com: p => p.evaluate(() => window.__ed.items.map(l => l.filter(i => i.type === 'text').map(i => [i.runs.map(r => r.t).join('').replace(/\s+/g, ' '), i.runs[0].f, !!i.blockKey && window.__ed.pageData.get(window.__ed.items.indexOf(l)).blocks.some(b => b.key === i.blockKey && b.srcs[0].text.slice(0, 20) === i.srcs[0].text.slice(0, 20))])).filter(l => l.length)),
      sa: (c, prima) => c.length === 1 && JSON.stringify(c) === JSON.stringify(prima) && /ZORRO/.test(c[0].map(x => x[0]).join()) && (c[0].length === 1 || (/ALFA/.test(c[0].map(x => x[0]).join()) && c[0].every(x => /^doc:/.test(x[1]) && x[2]))),
    },
    'moduli|modulo.pdf': {
      salta: /elimina/, // ha una pagina sola
      async fa(p) { await p.waitForSelector('.stage[data-ready]'); await p.locator('.v-overlay input[type="text"], .v-overlay textarea').first().fill('mario@esempio.it'); await p.locator('.v-tools-in button', { hasText: 'Testo libero' }).click(); const r = await p.locator('.tool .v-overlay').boundingBox(); await p.mouse.click(r.x + r.width * 0.4, r.y + r.height * 0.9 > 800 ? 700 : r.y + r.height * 0.9); await p.waitForTimeout(200); await p.keyboard.type('libero qui'); await p.keyboard.press('Escape'); await p.waitForTimeout(200); },
      async com(p) { await p.waitForSelector('.stage[data-ready]'); return p.evaluate(() => { const s = JSON.parse(file360.docAttivo.track.save()); return [Object.values(s.exv).concat(s.layout.map(l => l.value)).filter(Boolean), s.objs.map(o => [o.text ?? o.value ?? o.t, o.page]), s.layout.length]; }); },
      sa: (c, prima) => c[0].join() === 'mario@esempio.it' && c[1].length === 1 && c[2] === prima[2],
    },
    'oscura|contratto.pdf': {
      salta: /!/, // la pagina oscurata è un'immagine con dentro anche quel testo: togliendolo si chiede (vedi passaggi.test.js)
      async fa(p) { const r = await p.locator('.tool .v-overlay').boundingBox(); await p.mouse.move(r.x + 80, r.y + 60); await p.mouse.down(); await p.mouse.move(r.x + 260, r.y + 90, { steps: 4 }); await p.mouse.up(); await p.waitForFunction(() => JSON.parse(file360.docAttivo.track.save()).flat().length); },
      com: p => p.evaluate(() => JSON.parse(file360.docAttivo.track.save()).map(l => l.map(x => [x.x, x.y, x.w, x.h].map(Math.round))).filter(l => l.length)),
      sa: (c, prima) => JSON.stringify(c) === JSON.stringify(prima) && c.length === 1,
    },
    'annota|contratto.pdf': {
      async fa(p) {
        const r = await p.locator('.tool .v-overlay').boundingBox();
        await p.locator('.an-modes button', { hasText: 'Testo' }).click(); await p.mouse.move(r.x + 150, r.y + 100); await p.mouse.down(); await p.mouse.move(r.x + 330, r.y + 140, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200); await p.keyboard.type('Da rivedere');
        await p.locator('.an-modes button', { hasText: 'Evidenzia' }).click(); await p.mouse.move(r.x + 90, r.y + 200); await p.mouse.down(); await p.mouse.move(r.x + 300, r.y + 206, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(400);
      },
      com: p => p.evaluate(() => JSON.parse(file360.docAttivo.track.save()).anns.map(a => [a.kind, a.text, a.quote, Math.round(a.x0 ?? a.quads[0][0])])),
      sa: (c, prima) => JSON.stringify(c) === JSON.stringify(prima) && c.length === 2,
    },
  };
  for (const [k, T] of Object.entries(POSTI)) {
    const [id, f] = k.split('|');
    await prova(`${id}: si riapre com’era dopo aver tolto quello che stava prima, e riapplicando non cambia niente`, async () => {
      const tutti = {},
        esiti = await Promise.all(PRIMA.filter(x => !(T.salta || /$^/).test(x)).map(async cmd => {
        try {
          const p = (tutti[cmd] = await apri(f));
          await p.evaluate(c => fai(c), cmd); await quanti(p, 2); await p.waitForTimeout(500);
          await scegli(p, id); await T.fa(p); const prima = await T.com(p); await applica(p, 3); await p.waitForTimeout(600);
          await togliPrimo(p, 2); await p.evaluate(async () => { window.uno = await disegni(); });
          await matita(p); await p.waitForTimeout(500);
          const c = await T.com(p); if (!T.sa(c, prima)) throw new Error('riaperto: ' + JSON.stringify(c) + ' · era ' + JSON.stringify(prima));
          await applica(p); await p.waitForFunction(() => !document.querySelector('.stage .btn-run') || !file360.docAttivo.S.riportare); await p.waitForTimeout(700);
          const x = await p.evaluate(async () => { await file360.Flow.current().letta; return [diversi(await disegni(), window.uno), file360.Flow.pila().length]; });
          if (x[0] > 60 || x[1] !== 2) throw new Error(`riapplicato: ${x[0]} punti diversi, ${x[1]} passaggi`);
          // di nuovo con la matita: anche la versione rifatta si ricorda
          await matita(p); await p.waitForTimeout(400); const d = await T.com(p); if (!T.sa(d, prima)) throw new Error('la seconda volta: ' + JSON.stringify(d));
          if (p.errs.length) throw new Error(p.errs.join('\n'));
          return null;
        } catch (e) { if (process.env.SCATTO) await tutti[cmd]?.screenshot({ path: `/tmp/prove/mt-${id}-${PRIMA.indexOf(cmd)}.png` }).catch(() => {}); return `${cmd}: ${String(e.message || e).slice(0, 900)}`; }
      }));
      const ko = esiti.filter(Boolean); ok(!ko.length, ko.join('\n'));
      return `${esiti.length} casi`;
    });
  }

  // strumenti con delle scelte: [strumento, file, come si sceglie, che cosa si rilegge]
  const spunta = (p, t, v) => p.locator('.stage label', { hasText: t }).first().locator('input').setChecked(v, { force: true });
  const SCELTE = {
    ocr: ['scansione.pdf', async p => { await p.locator('.chip', { hasText: 'Inglese' }).click(); await p.locator('.stage .seg button', { hasText: 'Veloce' }).click(); await p.locator('.stage details summary').first().click().catch(() => {}); await spunta(p, 'Crea anche il file Word', false); },
      p => p.evaluate(() => { const s = JSON.parse(file360.docAttivo.track.save()); return [s.langs.join(), s.quality, s.word, [...document.querySelectorAll('.chip.on')].map(e => e.innerText).join(), document.querySelector('.stage .seg .on')?.innerText].join('|'); })],
    migliora: ['scansione.pdf', async p => { await p.locator('.level[data-mode="gray"]').click(); await p.locator('.stage .toolbar button[aria-label="Ruota la pagina"]').click(); await p.locator('.stage .seg button', { hasText: 'Alta qualità' }).click(); await p.waitForTimeout(800); },
      p => p.evaluate(() => { const s = JSON.parse(file360.docAttivo.track.save()); return [s.mode, s.quality, s.pagine[0]?.rot, document.querySelector('.level.on').dataset.mode].join('|'); })],
    impagina: ['contratto.pdf', async p => { await p.locator('.stage button', { hasText: /^4$/ }).first().click(); await p.locator('.imp-pages .card').first().click(); await p.locator('.imp-pbox button', { hasText: 'Togli le selezionate' }).click(); await p.waitForTimeout(400); },
      p => p.evaluate(() => { const s = JSON.parse(file360.docAttivo.track.save()); return [s.mode, s.n, s.seq?.join(), document.querySelectorAll('.imp-pages .card').length].join('|'); })],
    pdfa: ['contratto.pdf', async p => { await p.locator('.stage .seg button', { hasText: 'PDF/A-2b' }).click(); await p.locator('.stage .seg button', { hasText: '300 dpi' }).click().catch(() => {}); await p.waitForTimeout(500); },
      p => p.evaluate(() => [...document.querySelectorAll('.stage .seg .on')].map(e => e.innerText).join('|'))],
    comprimi: ['pesante.pdf', async p => { await p.waitForSelector('.lv-peso', { timeout: 30000 }); await p.locator('.stage .seg button', { hasText: 'PEC' }).click(); await p.waitForTimeout(1500); },
      p => p.evaluate(() => [...document.querySelectorAll('.stage .seg .on')].map(e => e.innerText).join('|'))],
    numeri: ['contratto.pdf', async p => { await p.locator('.stage select').first().selectOption('{n} / {N}'); }, p => p.evaluate(() => document.querySelector('.stage select').value)],
    filigrana: ['contratto.pdf', async p => { await p.locator('.stage .seg button', { hasText: 'Ripetuta' }).click(); }, p => p.evaluate(() => [...document.querySelectorAll('.stage .seg .on')].map(e => e.innerText).join('|'))],
  };
  await Promise.resolve();
  for (const gruppo of [['ocr', 'impagina', 'pdfa'], ['migliora', 'comprimi', 'numeri', 'filigrana']])
    await prova(`scelte: ${gruppo.join(', ')} ripartono da quelle fatte, anche dopo aver tolto quello che stava prima`, async () => {
      const esiti = await Promise.all(gruppo.map(async id => {
        const [f, scelgo, leggo] = SCELTE[id];
        let p;
        try {
          p = await apri(f);
          // dove le pagine si rifanno da capo (impagina, migliora) un cambio prima fa chiedere che cosa tenere: qui si riapre e basta
          const prima0 = !['impagina', 'migliora'].includes(id);
          if (prima0) { await p.evaluate(() => fai('!UNO')); await quanti(p, 2); await p.waitForTimeout(400); }
          await scegli(p, id); await scelgo(p); const prima = await leggo(p);
          await applica(p, prima0 ? 3 : 2); await p.waitForTimeout(700);
          if (prima0) await togliPrimo(p, 2);
          await matita(p); await p.waitForTimeout(800);
          let c = await leggo(p); if (c !== prima) throw new Error(`riaperto «${c}», era «${prima}»`);
          if (p.errs.length) throw new Error(p.errs.join('\n'));
          return null;
        } catch (e) { if (process.env.SCATTO) await p?.screenshot({ path: `/tmp/prove/ms-${id}.png` }).catch(() => {}); return `${id}: ${String(e.message || e).slice(0, 500)}`; }
      }));
      const ko = esiti.filter(Boolean); ok(!ko.length, ko.join('\n'));
      return `${esiti.length} strumenti`;
    });

  await prova('cambiando: chi dà più file (OCR) rifà quelli dopo e la finestra mostra il documento finito; una pagina duplicata cambiando «Pagine» non si perde', async () => {
    const testi = p => p.evaluate(async () => { const d = await file360.pdfDocument({ data: file360.Flow.current().bytes.slice() }).promise, r = []; for (let i = 1; i <= d.numPages; i++) r.push((await (await d.getPage(i)).getTextContent()).items.map(x => x.str).join(' ')); return r; });
    await Promise.all([
      (async () => {
        const p = await apri('scansione.pdf');
        await scegli(p, 'ocr'); await applica(p, 2); await p.waitForTimeout(500); await p.evaluate(() => fai('aggiungi numeri in basso')); await quanti(p, 3); await p.waitForTimeout(500);
        await matita(p, 1); await p.locator('.stage .seg button', { hasText: 'Veloce' }).click(); await p.click('.stage .btn-run');
        await p.waitForSelector('.modal.res', { timeout: 60000 }); await quanti(p, 3);
        ok((await p.evaluate(() => file360.Flow.pila().map(v => v.tool).join())) === ',ocr,numeri', 'passaggi: ' + await p.evaluate(() => file360.Flow.pila().map(v => v.tool).join()));
        ok(await p.evaluate(() => JSON.parse(file360.Flow.pila()[1].stato.state).quality === 'fast'), 'la scelta nuova non resta'); const t = await testi(p); ok(/\b1\b/.test(t[0].slice(-12)) && t[0].length > 100, 'numeri o testo persi: ' + t[0].slice(-60));
        ok(!p.errs.length, p.errs.join('\n'));
      })(),
      (async () => {
        const p = await apri('contratto.pdf');
        await p.evaluate(() => fai('ruota la 3 a destra')); await quanti(p, 2); await p.evaluate(() => fai('!UNO')); await p.waitForTimeout(400);
        await p.evaluate(() => { file360.Flow.vediPagina(1); }); await matita(p, 1); await p.waitForSelector('.ord-zona .card'); await p.locator('.ord-zona .card').nth(1).click({ button: 'right' }); await p.getByRole('menuitem', { name: /Duplica/ }).first().click().catch(async () => { await p.getByText('Duplica', { exact: false }).first().click(); }); await p.waitForFunction(() => document.querySelectorAll('.ord-zona .card').length === 4);
        await p.click('.stage .btn-run'); await p.waitForFunction(() => file360.Flow.pila().length === 3 && file360.Flow.state().n >= 5); const t = await testi(p);
        ok(t.length === 4 && /Pagina 2/.test(t[1]) && /Pagina 2/.test(t[2]) && /UNO1/.test(t[1]) && /Pagina 3/.test(t[3]) && /UNO2/.test(t[3]), t.map(x => x.slice(0, 50) + '…' + x.slice(-8)).join(' | '));
        ok(!p.errs.length, p.errs.join('\n'));
      })(),
    ]);
  });

  await closeAll(); await b.close();
  console.log(fallito ? `\n${fallito} prove fallite` : '\nla matita ricorda: tutte le prove superate');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
