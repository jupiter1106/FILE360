// Chat dello studio: un messaggio non si perde. Entra in coda prima di partire e ne esce solo quando l'altro conferma di averlo
// salvato. Gli stessi guasti dei compiti (compiti.test.js): l'altro non riesce a salvare, la conferma si perde, chi scrive chiude
// subito, due finestre aperte; più i file interrotti a metà. PONTE=1 rifà tutto senza il servizio sul sito, come online senza
// database. Serve dist/sito (python3 build.py --sito); il servizio è quello vero (test/rete_server.mjs).
const { chromium } = require('playwright');
const { finche } = require('../lib');
const { spawn } = require('child_process');
const path = require('path');
const PONTE = process.env.PONTE === '1', PORTA = 9000 + (PONTE ? 60 : 0) + Math.floor(Math.random() * 60), BASE = `http://127.0.0.1:${PORTA}`;
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 30000); });
  process.on('exit', () => srv.kill());
  const br = await chromium.launch(), ctxA = await br.newContext(), ctxB = await br.newContext();
  for (const c of [ctxA, ctxB]) await c.addInitScript(ponti => {
    if (ponti) window.FILE360_RETE_PONTI = ponti;
    // __ferma: quanti messaggi in uscita si perdono (con il servizio e con il ponte)
    window.__ferma = +(localStorage.getItem('prova-ferma') || 0); window.__persi = 0;
    const perdi = () => window.__ferma > 0 && (window.__ferma--, window.__persi++, true);
    const f0 = window.fetch, s0 = WebSocket.prototype.send, put0 = IDBObjectStore.prototype.put;
    window.fetch = function (u, o) { return /\/api\/rete/.test(String(u)) && /"op":"manda"/.test(String(o?.body || '')) && perdi() ? Promise.reject(new Error('rete giù (prova)')) : f0.apply(this, arguments); };
    WebSocket.prototype.send = function (d) { if (d instanceof Uint8Array && d[0] === 0x30 && perdi()) return; return s0.apply(this, arguments); };
    // __pieno: la chat non si riesce a salvare
    IDBObjectStore.prototype.put = function (v, k) { if (k === 'chat' && window.__pieno) { window.__no = (window.__no || 0) + 1; throw new Error('archivio pieno (prova)'); } return put0.apply(this, arguments); };
  }, PONTE ? [`ws://127.0.0.1:${PORTA}/mqtt`] : null);
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n')[0]}`); } };
  const apri = async (ctx, accendi = true) => {
    const p = await ctx.newPage();
    p.on('pageerror', e => console.log('  errore pagina:', e.message));
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.file360?.carica);
    await p.evaluate(async si => { await file360.carica('Rete'); if (si) await file360.Rete.avvia(); }, accendi);
    return p;
  };
  // ciò che è davvero salvato nel browser (non in memoria)
  const kv = k => new Promise(r => { const q = indexedDB.open('file360-rete', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => { q.result.close(); r(g.result || null); }; }; });
  const chat = async (p, testo) => (await p.evaluate(kv, 'chat') || []).filter(x => x.testo === testo);
  const inCoda = async p => (await p.evaluate(kv, 'coda') || []).length;
  const finoA = async (f, ms, msg) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await f()) return; } catch { } await new Promise(r => setTimeout(r, 250)); } throw new Error(msg); };
  const arriva = (p, testo, ms = 60000) => finoA(async () => (await chat(p, testo)).length, ms, `«${testo}» non è arrivato`);
  const scrivi = (p, d, testo, attendi = true) => p.evaluate(([d, t, a]) => { const x = file360.Rete.scrivi([d], { testo: t }); return a ? x.then(() => 1) : 1; }, [d, testo, attendi]);
  const vede = (p, d, ms = 60000) => finche(p, d => file360.Rete.membri.some(m => m.d === d && file360.Rete.statoDi(m) === 'acceso'), d, { timeout: ms });
  const codaVuota = p => finoA(async () => await inCoda(p) === 0, 60000, 'la coda non si è svuotata');
  const statoDi = async (p, testo, d) => (await chat(p, testo))[0]?.stati?.[d];

  let pa = await apri(ctxA, false), pb = await apri(ctxB, false);
  const codice = await pa.evaluate(() => file360.Rete.crea());
  await pb.evaluate(c => file360.Rete.entra(c), codice);
  const dA = await pa.evaluate(() => file360.Rete.io), dB = await pb.evaluate(() => file360.Rete.io);
  await vede(pa, dB); await vede(pb, dA);

  await prova('A scrive a B: B salva, conferma, A vede «consegnato» e la coda si svuota', async () => {
    await scrivi(pa, dB, 'Buongiorno');
    await arriva(pb, 'Buongiorno', 20000); await codaVuota(pa);
    await finoA(async () => await statoDi(pa, 'Buongiorno', dB) === 'consegnato', 5000, 'A non vede «consegnato»');
  });

  await prova('B non riesce a salvare il messaggio: non conferma, e A lo rimanda finché B non lo salva', async () => {
    await pb.evaluate(() => { window.__pieno = true; window.__no = 0; });
    await scrivi(pa, dB, 'Da salvare', false);
    await finche(pb, () => window.__no > 0, null, { timeout: 20000 }); await pb.waitForTimeout(1500);
    ok(await inCoda(pa) === 1, 'A ha tolto dalla coda un messaggio che B non ha salvato');
    await pb.evaluate(() => { window.__pieno = false; });
    await arriva(pb, 'Da salvare', 75000); await codaVuota(pa);
  });

  await prova('la conferma si perde: A rimanda, B riconosce il doppione e conferma di nuovo', async () => {
    await pb.evaluate(() => { window.__ferma = 1; window.__persi = 0; });
    await scrivi(pa, dB, 'Una volta sola', false);
    await arriva(pb, 'Una volta sola', 20000); await finoA(async () => await inCoda(pa) === 0, 75000, 'A non ha mai avuto la conferma');
    ok(await pb.evaluate(() => window.__persi) === 1, 'la prova non ha fermato la conferma');
    ok((await chat(pb, 'Una volta sola')).length === 1, 'messaggio doppio');
  });

  await prova('A chiude file360 appena scritto, prima che il messaggio parta: alla riapertura parte da solo e resta nella sua chat', async () => {
    await pa.evaluate(() => { window.__ferma = 1e9; });
    await scrivi(pa, dB, 'Scritto e chiuso', false);
    await finoA(async () => await inCoda(pa) === 1, 10000, 'il messaggio parte senza passare dalla coda');
    await pa.close(); ok(!(await chat(pb, 'Scritto e chiuso')).length, 'B lo aveva già: la prova non vale');
    pa = await apri(ctxA);
    await arriva(pb, 'Scritto e chiuso'); await codaVuota(pa);
    await finoA(async () => await statoDi(pa, 'Scritto e chiuso', dB) === 'consegnato', 5000, 'nella chat di A il messaggio non c’è o non è «consegnato»');
  });

  await prova('un file: A chiude a metà dell’invio, alla riapertura il file riparte, arriva intero e una volta sola', async () => {
    await pa.evaluate(() => { window.__ferma = 1e9; });
    await pa.evaluate(d => { file360.Rete.scrivi([d], { testo: 'Ecco il file', files: [new File([new Uint8Array(3e6).fill(7)], 'atto.bin')] }); }, dB);
    await finoA(async () => await inCoda(pa) === 1, 10000, 'il file parte senza passare dalla coda');
    await pa.close(); pa = await apri(ctxA);
    await finoA(async () => (await chat(pb, 'Ecco il file'))[0]?.files?.every(f => f.stato === 'arrivato'), 75000, 'il file non è arrivato');
    const n = await pb.evaluate(async () => { const x = (await file360.Rete.storia()).filter(y => y.testo === 'Ecco il file'); const f = await file360.Rete.fileDa(x[0].id, 'atto.bin'); const u = new Uint8Array(await f.file.arrayBuffer()); return { msg: x.length, size: u.length, buono: u.every(v => v === 7) }; });
    ok(n.msg === 1 && n.size === 3e6 && n.buono, JSON.stringify(n));
    await codaVuota(pa);
    ok(!(await pa.evaluate(() => new Promise(r => { const q = indexedDB.open('file360-rete', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').getAllKeys(); g.onsuccess = () => { q.result.close(); r(g.result.some(k => String(k).startsWith('cf|'))); }; }; }))), 'la copia del file resta a occupare spazio dopo la consegna');
  });

  if (process.env.PONTE)
    await prova('un file piccolo arriva subito: nessuna attesa a vuoto per collegare i due computer', async () => {
      const t0 = Date.now();
      await pa.evaluate(d => { file360.Rete.scrivi([d], { testo: 'File piccolo', files: [new File([new Uint8Array(2e5).fill(7)], 'nota.bin')] }); }, dB);
      await finoA(async () => (await chat(pb, 'File piccolo'))[0]?.files?.every(f => f.stato === 'arrivato'), 20000, 'il file non è arrivato');
      const ms = Date.now() - t0; console.log(`  (arrivato in ${ms} ms)`);
      ok(ms < 2500 || process.env.CI, `il file ha richiesto ${ms} ms`); // prima 3,5 s anche senza altro da fare; da solo ne bastano 0,8
    });

  await prova('B ha due finestre: un messaggio arrivato in una resta anche quando l’altra salva la sua chat, e si vede in tutte e due', async () => {
    const pb2 = await apri(ctxB); await pb2.evaluate(() => file360.Rete.storia());
    await scrivi(pa, dB, 'Per due finestre'); await arriva(pb, 'Per due finestre', 45000);
    for (const p of [pb, pb2]) { await scrivi(p, dA, 'Da ' + (p === pb ? 'prima' : 'seconda'), false); await p.waitForTimeout(600); }
    await finoA(async () => (await chat(pb, 'Da prima')).length && (await chat(pb, 'Da seconda')).length, 10000, 'una finestra ha cancellato il messaggio dell’altra');
    ok((await chat(pb, 'Per due finestre')).length === 1, 'il messaggio arrivato è sparito');
    for (const p of [pb, pb2]) await finoA(() => p.evaluate(async () => (await file360.Rete.storia()).filter(x => ['Per due finestre', 'Da prima', 'Da seconda'].includes(x.testo)).length === 3), 10000, 'una finestra non vede tutti i messaggi');
    await arriva(pa, 'Da prima'); await arriva(pa, 'Da seconda');
    await pb2.close();
  });

  await prova('un messaggio rimasto in coda da una versione precedente (con il file dentro) parte lo stesso', async () => {
    await pa.evaluate(d => new Promise(r => { const q = indexedDB.open('file360-rete', 1); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); t.objectStore('kv').put([{ id: 'vecchio1', d, files: [new File(['ciao'], 'vecchio.txt')], t: Date.now(), mid: null, g: null, testo: '' }], 'coda'); t.oncomplete = () => { q.result.close(); r(); }; }; }), dB);
    await finoA(async () => (await pb.evaluate(kv, 'chat')).some(x => (x.files || []).some(f => f.nome === 'vecchio.txt' && f.stato === 'arrivato')), 60000, 'il file in coda da prima non è arrivato');
    await codaVuota(pa);
  });

  await br.close(); srv.kill();
  console.log(fallito ? `\nchat: ${fallito} prove fallite` : '\nchat: tutto verde');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
