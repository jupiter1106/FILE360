// Ricette sul documento aperto (src/app/altri-file/qui.js), la parola chiesta a ogni uso (parole.js) e la cartella tenuta
// d'occhio (veglia.js): i passaggi entrano uno per uno e si tolgono insieme, la risposta arriva in tutti i punti, i PDF nuovi si
// lavorano da soli senza toccare gli originali. Nessun errore in console.
const { chromium, open, fx, closeAll, quando } = require('../lib');
const fs = require('fs'),
  path = require('path'),
  { spawn } = require('child_process');
const ok = (c, m) => {
  if (!c) throw new Error(m);
};

(async () => {
  const b = await chromium.launch();
  let fallito = 0,
    ultima = null;
  const solo = process.argv[2]; // una parola del nome: solo quelle prove
  const prova = async (nome, f) => {
    if (solo && !nome.includes(solo)) return;
    await closeAll();
    const t0 = Date.now();
    try {
      await f();
      console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    } catch (e) {
      fallito++;
      if (ultima?.errs.length) console.log('     ' + ultima.errs.join('\n     ').slice(0, 900));
      if (ultima) await foto(ultima, 'caduta-' + nome.split(':')[0])?.catch(() => {});
      console.log(`  ✗ ${nome}\n     ${(e.message || e).split('\n').slice(0, 12).join('\n     ')}`);
    }
  };
  const foto = (p, n) => process.env.FOTO && p.screenshot({ path: `${process.env.FOTO}/${n}.png` });
  const aiuti = p =>
    p.evaluate(() => {
      const F = file360.Flow,
        W = window;
      W.testo = async bytes => {
        const d = await file360.pdfDocument({ data: new Uint8Array(bytes).slice() }).promise,
          t = [];
        for (let i = 1; i <= d.numPages; i++) t.push((await (await d.getPage(i)).getTextContent()).items.map(x => x.str).join(' '));
        d.destroy();
        return t;
      };
      W.fai = async l => {
        const { Comandi } = await file360.carica('Comandi');
        for (const s of l) {
          const n = F.state().n,
            c = Comandi.capisci(s);
          if (!c || c.ko) throw new Error('non capito: ' + s);
          await Comandi.esegui(c);
          for (let i = 0; i < 300 && F.state().n === n; i++) await new Promise(r => setTimeout(r, 100));
          await F.current().letta;
        }
      };
      W.pila = () => F.pila().map(v => v.label);
    });
  const apri = async (f = 'contratto.pdf', dove = 'desk1440') => {
    const { page: p } = await open(b, dove);
    p.setDefaultTimeout(20000);
    ultima = p;
    await metti(p, f);
    await aiuti(p);
    return p;
  };
  const metti = async (p, f) => {
    await p.locator('.wb-input').setInputFiles(typeof f === 'string' ? fx(f) : f);
    await p.waitForSelector('#main .tool[data-spazio].sl-vedi .viewer .v-canvas', { timeout: 30000 });
  };
  // un altro documento al posto di quello aperto
  const altro = async (p, f) => {
    await p.evaluate(() => {
      file360.Flow.close();
      file360.nav('');
    });
    await p.locator('.wb-input').waitFor({ state: 'attached' });
    await metti(p, f);
  };
  // salva i passaggi del documento come ricetta; parole: [[parola, come chiederla]]
  const salva = async (p, nome, { nomi, parole = [], scatto } = {}) => {
    await p.evaluate(async () => (await file360.carica('altriFile')).altriFile({ ricetta: true }));
    const M = p.locator('.modal', { hasText: 'Salva come ricetta' });
    await M.getByLabel('Nome della ricetta').fill(nome);
    if (nomi) await M.getByLabel('Nome dei PDF').fill(nomi);
    for (const [k, [parola, come]] of parole.entries()) {
      await M.locator('.rc-chiedi-piu').click();
      await M.locator('.rc-chiedi-p').nth(k).fill(parola);
      await M.locator('.rc-chiedi-n').nth(k).fill(come);
    }
    if (scatto) {
      await foto(p, scatto);
      await axe(p, 'salva');
    }
    const dove = await M.locator('.rc-chiedi-d').allInnerTexts();
    await M.getByRole('button', { name: 'Salva la ricetta' }).click();
    await M.waitFor({ state: 'detached' });
    return dove;
  };
  const nota = p => p.locator('.sl-pila-nota').innerText();
  // nessuna segnalazione di accessibilità
  const axe = async (p, dove) => {
    await p.evaluate(fs.readFileSync(path.join(__dirname, '..', '..', 'node_modules', 'axe-core', 'axe.min.js'), 'utf8'));
    await p.waitForTimeout(400);
    const l = await p.evaluate(() => axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(x => `${x.id} ${x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')}`)));
    ok(!l.length, `accessibilità, ${dove}: ${l.join(' · ')}`);
  };
  const pila = p => p.evaluate(() => pila());
  const finito = p => p.locator('.sl-pila-nota, #toasts', { hasText: /passaggio? fatt/ }).first().waitFor({ timeout: 30000 });
  const adesso = p => p.evaluate(() => testo(file360.Flow.current().bytes));

  await prova('qui: la ricetta entra nella riga uno per uno, si toglie tutta insieme, e ogni passaggio si ritocca', async () => {
    const p = await apri();
    await p.evaluate(() => fai(['ruota le pagine pari a destra', 'numera in alto a destra', 'filigrana RISERVATO']));
    await salva(p, 'Bozze', { nomi: '{nome} bozza' });
    await altro(p, 'tesi.pdf');
    const S = p.locator('.sl-lato .sl-ricetta');
    ok((await S.count()) === 1 && /Bozze/.test(await S.innerText()), 'manca nel pannello');
    await foto(p, 'qui-vedi');
    await S.click();
    await finito(p);
    await foto(p, 'qui-fatta');
    const fatti = await pila(p);
    ok(fatti.join('|') === 'Originale|Ruota le pagine pari a destra|Numerazione aggiunta|Filigrana aggiunta', fatti.join('|'));
    const t = await adesso(p);
    ok(t.every(x => /RISER/.test(x)), 'filigrana su tutte: ' + JSON.stringify(t.map(x => x.slice(-80))));
    ok(/si chiama «tesi bozza\.pdf»/.test(await nota(p)), await nota(p));
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.sl-pila-nota').getByRole('button', { name: 'Scarica' }).click()]);
    ok(d.suggestedFilename() === 'tesi bozza.pdf', d.suggestedFilename());
    // la matita riapre la filigrana con le scelte della ricetta
    await p.evaluate(async () => (await file360.carica('Passaggi')).Passaggi.cambia(file360.Flow.current()));
    await p.waitForFunction(() => file360.Stato.strumento === 'filigrana');
    await p.waitForFunction(() => [...document.querySelectorAll('.stage input, .stage textarea')].some(x => x.value === 'RISERVATO'));
    await p.evaluate(() => file360.nav('documento'));
    // di nuovo, e si tolgono tutti
    await altro(p, 'tesi.pdf');
    await p.locator('.sl-lato .sl-ricetta').click();
    await finito(p);
    await p.locator('.sl-pila-nota').getByRole('button', { name: 'Toglili tutti' }).click();
    await p.waitForFunction(() => file360.Flow.current() === file360.docAttivo.S.versions[0]);
    ok(!p.errs.length, p.errs.join('\n'));
  });

  await prova('qui classica: una ricetta fatta nell’editor si applica al documento aperto, dicendo che cosa resta fuori', async () => {
    const p = await apri('tesi.pdf');
    await p.evaluate(async () => {
      const { RicetteCorpo: R } = await file360.carica('RicetteCorpo');
      R.save({ name: 'Ufficio', chiedi: [{ parola: 'Rossi', nome: 'Cliente' }], steps: [
        { id: 'watermark', p: { ...R.STEPS.watermark?.def, text: 'COPIA PER ROSSI' } },
        { id: 'numbers', p: { ...R.STEPS.numbers?.def } },
        { id: 'name', p: { pattern: 'Pratica Rossi {nome}' } },
        { id: 'protect', p: { ...R.STEPS.protect?.def } },
      ].filter(s => R.STEPS[s.id]) });
      file360.nav('ricette');
    });
    const B = p.locator('.rc-card .rc-qui');
    await B.waitFor();
    await foto(p, 'qui-ricette');
    await B.click();
    const M = p.locator('.modal', { hasText: 'Ricetta «Ufficio»' });
    await M.getByLabel('Cliente').fill('Bianchi');
    await foto(p, 'qui-domanda');
    await M.getByRole('button', { name: 'Applica al documento' }).click();
    await finito(p);
    await foto(p, 'qui-classica');
    const t = await adesso(p), l = await pila(p), T = await nota(p);
    ok(t.every(x => /COPIA PER BIANCHI/.test(x) && !/ROSSI/i.test(x)), t[0].slice(0, 300));
    ok(l.length === 3, l.join('|'));
    ok(/protegg|password/i.test(T) && /Pratica Bianchi tesi/.test(T), T);
    ok(!p.errs.length, p.errs.join('\n'));
  });

  const pdfCon = async righe => {
    const { PDFDocument, StandardFonts } = require('pdf-lib'),
      d = await PDFDocument.create(),
      f = await d.embedFont(StandardFonts.Helvetica);
    for (const l of righe) {
      const g = d.addPage([595, 842]);
      l.forEach((t, i) => g.drawText(t, { x: 60, y: 760 - i * 30, size: 12, font: f }));
    }
    return { name: 'pratica.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) };
  };

  await prova('qui Oscura: ci si ferma a guardare; lasciando perdere il documento torna com’era, col via libera si va avanti', async () => {
    const p = await apri('tesi.pdf');
    await p.evaluate(() => fai(['filigrana RISERVATO']));
    await p.evaluate(async () => {
      const F = file360.Flow,
        st = { color: 'auto', dpi: 150, meta: true, clean: true, verify: false, report: false, model: 'gdpr', trovati: { si: [], no: [], solo: false } };
      F.push(F.current().bytes, 'x', 'oscura', 'Dati oscurati', { stato: { state: JSON.stringify({ aree: [[{ id: 1, x: 60, y: 100, w: 80, h: 14, t: 'laurea' }]], st }), vivo: null } });
      await F.current().letta;
    });
    await p.evaluate(() => fai(['numera']));
    await salva(p, 'Oscurata');
    await altro(p, await pdfCon([['Domanda di laurea del 2026', 'Seconda riga'], ['Ancora una laurea qui']]));
    await p.locator('.sl-lato .sl-ricetta').click();
    const M = p.locator('.modal', { has: p.locator('.rc-foglio') });
    await M.locator('.rc-area').first().waitFor({ timeout: 60000 });
    ok((await pila(p)).length === 2, 'prima del controllo c’è solo la filigrana: ' + (await pila(p)));
    await foto(p, 'qui-oscura');
    await p.keyboard.press('Escape');
    await p.getByRole('button', { name: /Lascia perdere|Lascia/ }).click();
    await p.waitForFunction(() => pila().length === 1);
    await p.locator('.sl-lato .sl-ricetta').click();
    await M.locator('.rc-area').first().waitFor({ timeout: 60000 });
    for (let i = 0; i < 9 && (await M.count()); i++) {
      const x = M.locator('.btn.primary');
      if (!(await x.count())) break;
      await x.click();
      await p.waitForTimeout(300);
    }
    await finito(p);
    const t = await adesso(p);
    ok((await pila(p)).length === 4 && !/laurea/.test(t.join()) && /Seconda riga/.test(t[0]), JSON.stringify([await pila(p), t]));
    ok(!p.errs.length, p.errs.join('\n'));
  });

  await prova('parola: chiesta a ogni uso, arriva in filigrana, intestazione, testo di Modifica e nome del file', async () => {
    const p = await apri('tesi.pdf');
    await p.evaluate(() => fai(['filigrana COPIA PER ROSSI S.R.L.']));
    // una scritta messa con Modifica, in mezzo alla pagina
    await p.evaluate(() => file360.Flow.go('modifica'));
    await p.waitForSelector('#main .tool[data-spazio] .stage .ws .btn-run');
    await p.waitForTimeout(1200);
    await p.evaluate(async () => {
      const r = { f: 'std:helv', sz: 12, c: '#1F4E9E' };
      await file360.docAttivo.track.restore(
        JSON.stringify([[{ id: 'e1', type: 'text', kind: 'box', x: 200, y: 600, w: 195, wrap: false, lh: 14.4, align: 'left', indent: 0, runs: [{ ...r, t: 'Pratica del cliente ' }, { ...r, b: true, t: 'Rossi S.r.l.' }, { ...r, t: ' numero 12' }], def: r }]]),
      );
    });
    await p.waitForTimeout(500);
    await p.locator('.stage .btn-run').click();
    await p.waitForFunction(() => pila().length === 3, null, { timeout: 60000 });
    const dove = await salva(p, 'Cliente', { nomi: 'Pratica Rossi S.r.l.', parole: [['rossi s.r.l.', 'Nome del cliente']], scatto: 'parola-salva' });
    ok(/Filigrana/i.test(dove[0]) && /Modifica/i.test(dove[0]) && /Nome dei PDF/i.test(dove[0]), dove[0]);
    await altro(p, 'contratto.pdf');
    await p.locator('.sl-lato .sl-ricetta').click();
    const M = p.locator('.modal', { hasText: 'Ricetta «Cliente»' });
    await M.getByLabel('Nome del cliente').fill('Bianchi e Figli S.p.A. di Torino');
    await M.getByRole('button', { name: 'Applica al documento' }).click();
    await finito(p);
    await foto(p, 'parola-fatta');
    const t = (await adesso(p)).join(' ');
    ok(/COPIA PER BIANCHI E FIGLI/.test(t) && /Pratica del cliente Bianchi e Figli S\.p\.A\. di Torino numero 12/.test(t.replace(/\s+/g, ' ')) && !/Rossi S/i.test(t), t.slice(-500));
    ok(/Pratica Bianchi e Figli S\.p\.A\. di Torino\.pdf/.test(await nota(p)), await nota(p));
    // su altri file, e l'ultima risposta è a portata di mano
    await p.evaluate(() => file360.nav('ricette'));
    await p.locator('.rc-card .rc-files').waitFor();
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.rc-card .rc-files').click()]);
    await fc.setFiles([fx('tesi.pdf'), fx('contratto.pdf')]);
    await M.getByRole('button', { name: /Come l’ultima volta/ }).click();
    await foto(p, 'parola-ultima');
    await M.getByRole('button', { name: 'Continua' }).click();
    await p.locator('.modal.res').waitFor({ timeout: 60000 });
    const nomi = await p.locator('.modal.res .rn b').allInnerTexts();
    ok(nomi.length === 2 && nomi.every(n => /^Pratica Bianchi e Figli/.test(n)) && new Set(nomi).size === 2, nomi.join());
    ok(!p.errs.length, p.errs.join('\n'));
  });

  await prova('file: una ricetta che chiede una parola, portata su un altro computer, la chiede anche lì; dalla ricerca e dal menu si applica', async () => {
    const p = await apri('tesi.pdf', 'iphone13');
    await p.evaluate(() => fai(['filigrana COPIA PER ROSSI']));
    await salva(p, 'Copie', { parole: [['Rossi', 'Cliente']] });
    await p.evaluate(async () => {
      const { RicetteCorpo: R } = await file360.carica('RicetteCorpo');
      R.segna(R.list()[0].id, r => (r.chiedi[0].ultima = 'Persona Privata'));
      (await file360.carica('inFile')).inFile(R.list()[0]);
    });
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.modal').getByRole('button', { name: 'Salva il file' }).click()]),
      t = fs.readFileSync(await d.path(), 'utf8');
    ok(/"chiedi":\[\{"parola":"Rossi","nome":"Cliente"\}\]/.test(t) && !/Persona Privata/.test(t), 'l’ultima risposta non deve uscire');
    const q = await apri('contratto.pdf');
    await q.evaluate(async t => {
      (await file360.carica('apriRicetta')).apriRicetta(new File([t], 'Copie.ricetta'));
    }, t);
    await q.waitForFunction(async () => (await file360.carica('RicetteCorpo')).RicetteCorpo.list()[0]?.chiedi?.length === 1);
    await q.keyboard.press('Control+k');
    await q.keyboard.type('applica copie');
    await q.getByText('Applica la ricetta «Copie»').first().click();
    const M = q.locator('.modal', { hasText: 'Ricetta «Copie»' });
    await axe(q, 'domanda');
    await M.getByRole('button', { name: 'Applica al documento' }).click();
    ok(/Manca «Cliente»/.test(await M.innerText()), 'senza risposta non si parte');
    await M.getByLabel('Cliente').fill('Verdi');
    await q.keyboard.press('Enter');
    await finito(q);
    ok(/COPIA PER VERDI/.test((await adesso(q)).join(' ')), (await adesso(q))[0].slice(-200));
    // sul telefono, dal menu «⋯»
    await p.locator('.db-more').last().click();
    await p.getByRole('button', { name: 'Applica una ricetta' }).click();
    await axe(p, 'elenco');
    await p.locator('.modal .pm-a', { hasText: 'Copie' }).click();
    await p.locator('.modal').getByRole('button', { name: 'Annulla' }).click();
    ok((await pila(p)).length === 2, 'annullata, il documento è com’era');
    ok(![...p.errs, ...q.errs].length, [...p.errs, ...q.errs].join('\n'));
  });

  // dal sito vero (servito qui), con una cartella vera del browser al posto di quella scelta con la finestra
  let sito = null;
  const apriSito = async () => {
    const PORTA = 9130 + Math.floor(Math.random() * 60);
    if (!sito) {
      const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
      await new Promise((r, j) => {
        srv.stdout.on('data', d => /pronto/.test(d) && r());
        setTimeout(() => j(new Error('server non partito')), 20000);
      });
      sito = { srv, url: `http://127.0.0.1:${PORTA}/` };
    }
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'it-IT', timezoneId: 'Europe/Rome' });
    await ctx.addInitScript(() => {
      window.cart = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Fatture', { create: true });
      window.showDirectoryPicker = window.cart;
    });
    const p = await ctx.newPage();
    p.errs = [];
    p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
    p.on('pageerror', e => p.errs.push(e.message));
    p.setDefaultTimeout(20000);
    ultima = p;
    await p.goto(sito.url);
    await p.locator('.wb-input').waitFor({ state: 'attached' });
    await aiuti(p);
    return p;
  };
  const deposita = (p, nome, f) =>
    p.evaluate(
      async ([nome, a]) => {
        const w = await (await (await cart()).getFileHandle(nome, { create: true })).createWritable();
        await w.write(new Uint8Array(a));
        await w.close();
      },
      [nome, [...(Buffer.isBuffer(f) ? f : fs.readFileSync(fx(f)))]],
    );
  const dentro = p =>
    p.evaluate(async () => {
      const o = {};
      for await (const [n, x] of (await cart()).entries()) o[n] = (await x.getFile()).size;
      return o;
    });
  const leggi = (p, nome) => p.evaluate(async n => (await testo(await (await (await (await cart()).getFileHandle(n)).getFile()).arrayBuffer())).join(' '), nome);
  // (waitForFunction non aspetta le funzioni asincrone: si legge da qui)
  const elenco = p => p.evaluate(async () => {
    const l = [];
    for await (const [k, x] of (await cart()).entries()) if ((await x.getFile().catch(() => null))?.size) l.push(k);
    return l;
  });
  const arriva = (p, nome, ms = 30000) => quando(() => elenco(p), l => l.includes(nome), ms);

  await prova('cartella: ogni PDF nuovo si lavora da solo e si salva accanto, gli originali restano, e riaprendo si riprende', async () => {
    const p = await apriSito();
    await p.evaluate(async () => {
      const { RicetteCorpo: R } = await file360.carica('RicetteCorpo');
      R.save({ name: 'Archivio', chiedi: [{ parola: 'Rossi', nome: 'Cliente' }], steps: [
        { id: 'watermark', p: { ...R.STEPS.watermark.def, text: 'Copia per Rossi' } },
        { id: 'name', p: { pattern: '{nome} - Rossi {n}' } },
      ] });
      R.save({ name: 'Con password', steps: [{ id: 'protect', p: {} }] });
      file360.nav('ricette');
    });
    await deposita(p, 'vecchia.pdf', 'contratto.pdf');
    await p.locator('.rc-card', { hasText: 'Con password' }).locator('.rc-occhio').click();
    await p.locator('#toasts', { hasText: 'non può lavorare da sola' }).waitFor();
    const C = p.locator('.rc-card', { hasText: 'Archivio' });
    await C.locator('.rc-occhio').click();
    const M = p.locator('.modal', { hasText: 'Tengo d’occhio «Fatture»' });
    await M.waitFor();
    await foto(p, 'cartella-finestra');
    await axe(p, 'finestra della cartella');
    ok(/il file che c’è già/.test(await M.innerText()) && !(await M.getByLabel(/il file che c’è già/).isChecked()), await M.innerText());
    await M.getByRole('button', { name: 'Comincia' }).click();
    await p.locator('.modal').getByLabel('Cliente').fill('Bianchi');
    await p.locator('.modal').getByRole('button', { name: 'Comincia' }).click();
    await C.locator('.rc-veglia').waitFor();
    await foto(p, 'cartella-attesa');
    // due nuovi, uno con una password, uno rotto e uno che non è un PDF
    await deposita(p, 'luce.pdf', 'tesi.pdf');
    const prima = await dentro(p);
    await deposita(p, 'guasto.pdf', Buffer.from('non è un pdf'));
    await deposita(p, 'nota.txt', Buffer.from('ciao'));
    await arriva(p, 'luce - Bianchi 1.pdf');
    await deposita(p, 'gas.pdf', 'contratto.pdf');
    await arriva(p, 'gas - Bianchi 2.pdf');
    await p.waitForTimeout(9000); // due giri in più: i risultati non si rilavorano
    const d = await dentro(p);
    ok(Object.keys(d).sort().join('|') === 'gas - Bianchi 2.pdf|gas.pdf|guasto.pdf|luce - Bianchi 1.pdf|luce.pdf|nota.txt|vecchia.pdf', Object.keys(d).sort().join('|'));
    ok(d['luce.pdf'] === prima['luce.pdf'] && d['vecchia.pdf'] === prima['vecchia.pdf'], 'originali toccati');
    ok(/Copia per Bianchi/.test(await leggi(p, 'luce - Bianchi 1.pdf')) && !/Copia per/.test(await leggi(p, 'luce.pdf')), 'filigrana');
    const T = await C.locator('.rc-veglia').innerText();
    ok(/2 PDF fatti · «Bianchi»/.test(T) && /«guasto\.pdf» non riuscito: non si riesce ad aprire/.test(T), T);
    await foto(p, 'cartella-fatti');
    await axe(p, 'ricette');
    // riaprendo la pagina si riprende, con quelli arrivati intanto
    await p.reload();
    await aiuti(p);
    await p.evaluate(() => file360.nav('ricette'));
    await deposita(p, 'acqua.pdf', 'tesi.pdf');
    await arriva(p, 'acqua - Bianchi 3.pdf');
    // ferma: non si tocca più niente
    await C.getByRole('button', { name: 'Ferma' }).click();
    await C.locator('.rc-occhio').waitFor();
    await deposita(p, 'dopo.pdf', 'tesi.pdf');
    await p.waitForTimeout(9000);
    ok(!Object.keys(await dentro(p)).some(n => /^dopo -/.test(n)), 'dopo «Ferma» lavora ancora');
    ok(!p.errs.filter(e => !/guasto|InvalidPDF|Invalid PDF|cartella tenuta/.test(e)).length, p.errs.join('\n'));
  });

  await prova('cartella Oscura: i PDF nuovi aspettano, e si oscurano solo dopo averli guardati', async () => {
    const p = await apriSito();
    await metti(p, 'tesi.pdf');
    await p.evaluate(async () => {
      const F = file360.Flow,
        st = { color: 'auto', dpi: 150, meta: true, clean: true, verify: false, report: false, model: 'gdpr', trovati: { si: [], no: [], solo: false } };
      F.push(F.current().bytes, 'x', 'oscura', 'Dati oscurati', { stato: { state: JSON.stringify({ aree: [[{ id: 1, x: 60, y: 100, w: 80, h: 14, t: 'laurea' }]], st }), vivo: null } });
      await F.current().letta;
    });
    await salva(p, 'Oscurata');
    await p.evaluate(() => file360.nav('ricette'));
    await p.locator('.rc-card .rc-occhio').click();
    await p.locator('.modal').getByRole('button', { name: 'Comincia' }).click();
    const C = p.locator('.rc-card .rc-veglia');
    await C.waitFor();
    await deposita(p, 'domanda.pdf', (await pdfCon([['Domanda di laurea del 2026']])).buffer);
    const B = C.getByRole('button', { name: 'Controlla 1 file' });
    await B.waitFor({ timeout: 30000 });
    await foto(p, 'cartella-oscura');
    ok(Object.keys(await dentro(p)).join() === 'domanda.pdf', 'scritto senza il via libera');
    await B.click();
    const M = p.locator('.modal', { has: p.locator('.rc-foglio') });
    await M.locator('.rc-area').first().waitFor({ timeout: 30000 });
    await M.locator('.btn.primary').click();
    await p.locator('.modal.res').waitFor({ timeout: 30000 });
    await foto(p, 'cartella-oscura-fatta');
    ok(/accanto agli originali/.test(await p.locator('.modal.res').innerText()), await p.locator('.modal.res').innerText());
    const t = await leggi(p, 'domanda-modificato.pdf');
    ok(/Domanda/.test(t) && !/laurea/.test(t) && /laurea/.test(await leggi(p, 'domanda.pdf')), t);
    ok(!p.errs.length, p.errs.join('\n'));
  });

  // due ricette: una per le fatture, una per i contratti
  const dueRicette = p =>
    p.evaluate(async () => {
      const { RicetteCorpo: R } = await file360.carica('RicetteCorpo'),
        con = (name, text, pattern) => R.save({ name, steps: [{ id: 'watermark', p: { ...R.STEPS.watermark.def, text } }, { id: 'name', p: { pattern } }] });
      con('Registra contratti', 'DA FIRMARE', 'Contratto {cliente} {data documento}');
      con('Registra fatture', 'REGISTRATA', '{cliente} {numero} {importo}');
      file360.nav('ricette');
    });
  await prova('cartella per tipo: fatture e contratti prendono la loro ricetta, gli altri aspettano che si scelga', async () => {
    const p = await apriSito();
    await dueRicette(p);
    const C = p.locator('.rc-card', { hasText: 'Registra fatture' });
    await C.locator('.rc-occhio').click();
    const M = p.locator('.modal', { hasText: 'Tengo d’occhio «Fatture»' });
    await M.getByRole('button', { name: 'Secondo il tipo' }).click();
    ok(await M.getByLabel('Gli altri documenti').inputValue() === '', 'gli altri devono aspettare');
    const r = await M.getByLabel(/^Ricetta per/).evaluateAll(l => l.map(s => s.getAttribute('aria-label') + ' → ' + s.selectedOptions[0].text));
    ok(r.join('|') === 'Ricetta per Fatture e bollette → Registra fatture|Ricetta per Contratti → Registra contratti', r.join('|'));
    await foto(p, 'cartella-tipo-finestra');
    await axe(p, 'finestra della cartella per tipo');
    // un tipo in più e via, con la tastiera
    await M.getByRole('button', { name: 'Un altro tipo' }).press('Enter');
    ok((await M.locator('.rc-regola').count()) === 4 && (await p.evaluate(() => document.activeElement.getAttribute('aria-label'))) === 'Tipo di documento 3', 'riga in più');
    await M.getByRole('button', { name: /^Togli/ }).last().press('Enter');
    ok((await M.locator('.rc-regola').count()) === 3, 'riga tolta');
    await M.getByRole('button', { name: 'Comincia' }).click();
    await C.locator('.rc-veglia').waitFor();
    await deposita(p, 'a.pdf', 'fattura-studio.pdf');
    await deposita(p, 'b.pdf', 'contratto-fornitura.pdf');
    await deposita(p, 'c.pdf', 'tesi.pdf');
    await deposita(p, 'd.pdf', (await pdfCon([['Ricetta della torta di mele', 'Tre uova e un etto di burro']])).buffer);
    await arriva(p, 'Edil Nord S.r.l. 12-2026 1.522,56 €.pdf');
    await arriva(p, 'Contratto Ristoranti Uniti S.p.A. 2026-02-02.pdf');
    await C.getByRole('button', { name: 'Scegli per 2 file' }).waitFor({ timeout: 30000 });
    const d = await dentro(p);
    ok(Object.keys(d).length === 6, Object.keys(d).join('|'));
    ok(/REGISTRATA/.test(await leggi(p, 'Edil Nord S.r.l. 12-2026 1.522,56 €.pdf')) && /DA FIRMARE/.test(await leggi(p, 'Contratto Ristoranti Uniti S.p.A. 2026-02-02.pdf')), 'ricetta sbagliata');
    const T = await C.locator('.rc-veglia').innerText();
    ok(/Contratti: «Registra contratti» · Altri documenti: aspettano te/.test(T) && /«a\.pdf» \(fatture e bollette\)/.test(T), T);
    await foto(p, 'cartella-tipo-attesa');
    await axe(p, 'riga della cartella per tipo');
    await C.getByRole('button', { name: 'Scegli per 2 file' }).click();
    const Q = p.locator('.modal', { hasText: 'Con quale ricetta?' });
    await Q.getByLabel('Ricetta per c.pdf').selectOption({ label: 'Registra contratti' });
    await Q.getByLabel('Ricetta per d.pdf').selectOption({ label: 'Lascialo stare' });
    await foto(p, 'cartella-tipo-scelta');
    await axe(p, 'finestra della scelta');
    await Q.getByRole('button', { name: 'Vai' }).click();
    await quando(() => elenco(p), l => l.length === 7, 30000);
    await C.getByRole('button', { name: /^Scegli per/ }).waitFor({ state: 'detached' });
    const nuovo = Object.keys(await dentro(p)).find(n => !(n in d));
    // della tesi non si legge nessun cliente: nel nome resta quello che si sa, e lo si dice
    ok(/^Contratto/.test(nuovo) && /DA FIRMARE/.test(await leggi(p, nuovo)), nuovo);
    ok(/non ho messo il cliente/.test(await C.locator('.rc-veglia').innerText()), await C.locator('.rc-veglia').innerText());
    // le regole si cambiano: adesso anche gli altri hanno la loro
    await C.getByRole('button', { name: 'Cambia' }).click();
    await M.getByLabel('Gli altri documenti').selectOption({ label: 'Registra fatture' });
    await M.getByRole('button', { name: 'Salva' }).click();
    await C.getByText('Altri documenti: «Registra fatture»').waitFor();
    await deposita(p, 'e.pdf', (await pdfCon([['Appunti della riunione', 'Niente da segnalare']])).buffer);
    await C.getByText(/«e\.pdf».* → /).waitFor({ timeout: 30000 });
    // una ricetta usata dalle regole non c'è più: ci si ferma e lo si dice
    await p.evaluate(async () => {
      const { RicetteCorpo: R } = await file360.carica('RicetteCorpo');
      R.remove(R.list().find(r => r.name === 'Registra contratti').id);
    });
    await C.getByText('In pausa: una delle sue ricette non c’è più').waitFor({ timeout: 20000 });
    ok(!p.errs.length, p.errs.join('\n'));
  });

  await prova('cartella foto: una foto JPG o HEIC diventa un PDF diritto e cercabile e prende la sua ricetta', async () => {
    const p = await apriSito();
    await dueRicette(p);
    await deposita(p, 'vecchia.jpg', 'fattura-foto.jpg');
    const C = p.locator('.rc-card', { hasText: 'Registra fatture' });
    await C.locator('.rc-occhio').click();
    const M = p.locator('.modal', { hasText: 'Tengo d’occhio «Fatture»' });
    ok(await M.getByLabel(/Anche foto e scansioni/).isChecked(), 'le foto si prendono');
    await M.getByRole('button', { name: 'Secondo il tipo' }).click();
    await M.getByRole('button', { name: 'Comincia' }).click();
    await C.locator('.rc-veglia').waitFor();
    await deposita(p, 'IMG_1.jpg', 'fattura-foto.jpg');
    await deposita(p, 'IMG_2.HEIC', 'contratto-foto.heic');
    await quando(() => elenco(p), l => l.filter(n => /\.pdf$/.test(n)).length === 2, 100000);
    await p.waitForTimeout(1500);
    const d = await dentro(p), T = await C.locator('.rc-veglia').innerText();
    if (process.env.FOTO) for (const n of Object.keys(d).filter(n => /\.pdf$/.test(n))) {
      const a = await p.evaluate(async n => [...new Uint8Array(await (await (await (await cart()).getFileHandle(n)).getFile()).arrayBuffer())], n);
      fs.writeFileSync(`${process.env.FOTO}/${n.slice(0, 8)}.pdf`, Buffer.from(a));
    }
    ok('Edil Nord S.r.l. 12-2026 1.522,56 €.pdf' in d && 'Contratto Ristoranti Uniti S.p.A. 2026-02-02.pdf' in d, Object.keys(d).join('|') + '\n' + T);
    const t = await leggi(p, 'Edil Nord S.r.l. 12-2026 1.522,56 €.pdf');
    ok(/REGISTRATA/.test(t) && /Rilievo topografico/.test(t), t);
    ok(/DA FIRMARE/.test(await leggi(p, 'Contratto Ristoranti Uniti S.p.A. 2026-02-02.pdf')), 'filigrana sulla foto girata');
    ok(d['IMG_1.jpg'] === fs.statSync(fx('fattura-foto.jpg')).size && 'vecchia.jpg' in d, 'le foto restano');
    await foto(p, 'cartella-foto');
    ok(!p.errs.length, p.errs.join('\n'));
  });

  await prova('Rinomina: eseguendo una ricetta sui file il nome si riempie con i dati letti, anche dopo la password', async () => {
    const { page: p } = await open(b, 'desk1440');
    ultima = p;
    const nomi = await p.evaluate(async l => {
      const { RicetteCorpo: R } = await file360.carica('RicetteCorpo'),
        file = l.map(([n, a]) => new File([new Uint8Array(a)], n, { type: 'application/pdf' })),
        fa = (steps, pw) => R.run({ id: 'x', name: 'Prova', steps }, file, { pw });
      const nome = { id: 'name', p: { pattern: '{tipo} {numero} del {data documento}' } };
      return [await fa([nome]), await fa([{ id: 'protect', p: {} }, nome], 'segreta')].map(o => o.map(x => x.name).join('|'));
    }, ['fattura-studio.pdf', 'contratto-fornitura.pdf', 'tesi.pdf'].map(n => [n, [...fs.readFileSync(fx(n))]]));
    for (const n of nomi) ok(/^Fattura 12-2026 del 2026-03-04\.pdf\|Contratto 2026-0077 del 2026-02-02\.pdf\|.*tesi\.pdf$/.test(n), nomi.join('\n'));
    ok(!p.errs.length, p.errs.join('\n'));
  });

  sito?.srv.kill();
  await closeAll();
  await b.close();
  process.exit(fallito ? 1 : 0);
})();
