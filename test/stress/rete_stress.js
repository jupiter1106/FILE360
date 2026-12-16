// Stress della Rete dello studio, della chat e dei Compiti: quattro computer veri (quattro profili separati) sul sito
// servito con la funzione /api/rete. Misura e controlla:
//  - raffica: 300 messaggi a tutto lo studio in pochi secondi → tutti arrivano a tutti, una volta sola, in ordine;
//  - messaggi ostili da un collega (forme sbagliate, testo enorme, codice HTML, nomi di file pericolosi): niente si rompe;
//  - compiti ostili (campi del tipo sbagliato, prototipo, date assurde, 50.000 voci di cronologia): l'elenco resta sano;
//  - 3000 compiti: tempo per disegnare la pagina e per l'aggiunta rapida;
//  - aggiunta rapida su 400 frasi strane: mai un errore, mai una data impossibile;
//  - file da 150 MB e tre file contemporanei verso lo stesso computer: impronte identiche;
//  - un computer che perde la rete mentre gli scrivono: al ritorno riceve tutto.
// Uso: node test/stress/rete_stress.js   (SITO=… per una build diversa da dist/netlify)
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), crypto = require('crypto'), fs = require('fs');
const PORTA = 9100 + Math.floor(Math.random() * 200), BASE = `http://127.0.0.1:${PORTA}`;
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const LOG = path.join(OUT, 'log-rete.jsonl'); try { fs.unlinkSync(LOG); } catch { }
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const aspetta = async (p, f, ms = 60000, arg) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await p.evaluate(f, arg); if (v) return v; } catch { } await new Promise(r => setTimeout(r, 400)); } return null; };
let fail = 0;
const ok = (c, m, extra) => { console.log(c ? '  ✓' : '  ✗', m); if (!c) fail++; fs.appendFileSync(LOG, JSON.stringify({ ok: !!c, m, ...(extra || {}) }) + '\n'); };
(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'rete_server.mjs'), String(PORTA)], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
  await new Promise((r, j) => { srv.stdout.on('data', d => { if (/pronto/.test(d)) r(); }); setTimeout(() => j(new Error('server non partito')), 20000); });
  const br = await chromium.launch({ args: ['--js-flags=--expose-gc'] });
  const P = {};
  for (const n of ['A', 'B', 'C', 'D']) {
    const ctx = await br.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
    const p = await ctx.newPage(); p.errs = []; p.ctx = ctx;
    p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.errs.push('finestra del browser: ' + d.message()); d.dismiss(); });
    await p.goto(BASE + '/passa-file/#rete'); await p.waitForSelector('.pa-wrap', { timeout: 30000 });
    await p.evaluate(() => { window.__xss = 0; window.__lt = 0; try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.duration > window.__lt) window.__lt = e.duration; })).observe({ entryTypes: ['longtask'] }); } catch { } });
    P[n] = p;
  }
  const { A, B, C, D } = P, ALL = [A, B, C, D];
  // lo studio: A crea, gli altri entrano
  const codice = await A.evaluate(async () => { await file360.carica('Rete'); await file360.Rete.crea(); return file360.Rete.codice; });
  for (const p of [B, C, D]) await p.evaluate(async c => { await file360.carica('Rete'); await file360.Rete.entra(c); }, codice);
  const visti = await aspetta(A, () => file360.Rete.altri().length === 3 && file360.Rete.altri().every(m => m.stato !== 'spento'), 60000);
  const ID = {}; for (const [n, p] of Object.entries(P)) ID[n] = await p.evaluate(() => file360.Rete.io);
  ok(!!visti, 'quattro computer nello stesso studio, tutti si vedono');
  for (const p of [B, C, D]) await aspetta(p, () => file360.Rete.altri().length === 3, 30000);

  // 1. raffica: 300 messaggi a tutto lo studio, 20 alla volta
  {
    const t0 = Date.now();
    await A.evaluate(async () => {
      const d = file360.Rete.altri().map(m => m.d);
      for (let k = 0; k < 300; k += 20) await Promise.all(Array.from({ length: 20 }, (_, j) => file360.Rete.scrivi(d, { testo: `raffica ${String(k + j).padStart(3, '0')}` }, true).catch(e => 'ERR ' + e.message)));
    });
    const tInvio = Date.now() - t0;
    const ordineA = await A.evaluate(async () => (await file360.Rete.storia()).filter(x => x.g === '*' && /^raffica /.test(x.testo || '')).map(x => x.testo));
    for (const [n, p] of [['B', B], ['C', C], ['D', D]]) {
      const r = await aspetta(p, async () => { const L = (await file360.Rete.storia()).filter(x => x.g === '*' && /^raffica /.test(x.testo || '')); return L.length >= 300 ? L.length : null; }, 180000);
      const L = await p.evaluate(async () => (await file360.Rete.storia()).filter(x => x.g === '*' && /^raffica /.test(x.testo || '')).map(x => x.testo));
      const uniq = new Set(L).size, ordine = L.join('|') === ordineA.join('|');   // lo stesso ordine della conversazione di chi scrive
      ok(L.length === 300 && uniq === 300, `${n} riceve i 300 messaggi della raffica una volta sola (${L.length} arrivati, ${uniq} diversi, ${((Date.now() - t0) / 1000).toFixed(1)} s)`, { n, arrivati: L.length, uniq, ms: Date.now() - t0 });
      ok(ordine, `${n}: i messaggi della raffica sono nello stesso ordine della conversazione di chi li ha scritti`);
    }
    const stati = await A.evaluate(async () => { const L = (await file360.Rete.storia()).filter(x => x.dir === 'out' && /^raffica /.test(x.testo || '')); return { n: L.length, consegnati: L.filter(x => Object.values(x.stati || {}).every(s => s === 'consegnato' || s === 'letto')).length }; });
    ok(stati.n === 300, `A ha 300 messaggi inviati nella conversazione (${stati.n}); consegnati a tutti: ${stati.consegnati} (invio in ${(tInvio / 1000).toFixed(1)} s)`, stati);
    // la chat con 300+ messaggi si apre e scorre senza blocchi lunghi
    await B.evaluate(() => { location.hash = 'rete'; }); await B.waitForTimeout(500);
    const lt0 = await B.evaluate(() => { window.__lt = 0; const c = document.querySelector('.ch-c[data-g="*"]'); const t = performance.now(); c && c.click(); return new Promise(r => requestAnimationFrame(() => setTimeout(() => r(Math.round(performance.now() - t)), 0))); });
    await B.waitForTimeout(800);
    const lt = await B.evaluate(() => Math.round(window.__lt)), nm = await B.locator('.ch-m').count();
    ok(nm > 0 && lt < 400, `B apre la conversazione con 300 messaggi: ${nm} messaggi disegnati, ${lt0} ms, blocco più lungo ${lt} ms (limite 400)`, { nm, lt, lt0 });
  }

  // 2. messaggi ostili consegnati da un collega (forme sbagliate, testo enorme, HTML, nomi pericolosi)
  {
    const da = ID.B;
    const r = await A.evaluate(async da => {
      const out = []; const prima = (await file360.Rete.storia()).length;
      const casi = [
        { k: 'testo', id: 'x1', testo: { a: 1 } }, { k: 'testo', id: 'x2', testo: ['a', 'b'] }, { k: 'testo', id: 'x3', testo: '<img src=x onerror=window.__xss=11>' },
        { k: 'testo', id: 'x4', testo: 'z'.repeat(5e6) }, { k: 'testo', id: 'x5', testo: '‮gnp.exe‬ ​​ ok' }, { k: 'testo', id: { toString: 1 }, testo: 'id oggetto' },
        { k: 'testo', id: 'x6', testo: 'data futura', t: 9e15 }, { k: 'testo', id: 'x7', testo: 'gruppo strano', g: { a: 1 } }, { k: 'testo', id: 'x8', testo: 'gruppo html', g: '<b>x</b>,' + da, gn: '<img src=x onerror=window.__xss=12>' },
        { k: 'offerta', s: 'o1', id: 'o1', files: 'non un elenco' }, { k: 'offerta', s: 'o2', id: 'o2', files: [null] }, { k: 'offerta', s: 'o3', id: 'o3', files: [{ n: '<img src=x onerror=window.__xss=13>.pdf', size: 'tanto' }] },
        { k: 'offerta', s: 'o4', id: 'o4', files: [{ n: '../../../.bashrc', size: 10 }], testo: { x: 1 } }, { k: 'offerta', s: 'o5', id: 'o5', files: Array.from({ length: 5000 }, (_, i) => ({ n: 'f' + i, size: 1 })) },
        { k: 'compito', id: 'c1', cp: 'stringa' }, { k: 'compito', id: 'c2', cp: { compito: { id: { a: 1 } } } }, { k: 'compito', id: 'c3' },
        { k: 'schermo', s: { a: 1 } }, { k: 'schermo-segno', s: 'nessuna' }, { k: 'ok', id: 'nessuno' }, { k: 'sconosciuto' }, { k: null }, {},
      ];
      for (const m of casi) { try { await file360.Rete._test.posta(m, da, Date.now()); out.push('ok'); } catch (e) { out.push('ERR ' + String(e.message).slice(0, 80)); } }
      await new Promise(r => setTimeout(r, 800));
      const L = await file360.Rete.storia();
      return { out, nuovi: L.length - prima, enorme: Math.max(...L.map(x => String(x.testo || '').length)), tipi: [...new Set(L.map(x => typeof x.testo))], futuro: L.filter(x => x.t > Date.now() + 60e3).length, xss: window.__xss };
    }, da);
    const errs = r.out.filter(x => /^ERR/.test(x));
    ok(!errs.length, `23 messaggi ostili di un collega: nessuna eccezione sfuggita (${errs.length ? errs.join(' | ') : 'tutti gestiti'})`, r);
    ok(r.tipi.every(t => t === 'string' || t === 'undefined'), `nella conversazione restano solo testi (tipi: ${r.tipi.join(', ')})`);
    ok(r.enorme <= 20000, `testo enorme tagliato: il più lungo nella conversazione è di ${r.enorme} caratteri`);
    ok(r.futuro === 0, `nessun messaggio con una data nel futuro (${r.futuro})`);
    await A.evaluate(() => { location.hash = 'rete'; }); await A.waitForTimeout(600);
    await A.evaluate(() => [...document.querySelectorAll('.ch-c')].forEach(c => c.click())); await A.waitForTimeout(800);
    const xss = await A.evaluate(() => window.__xss);
    ok(!xss, `nessun codice eseguito dai messaggi ostili, nemmeno aprendo tutte le conversazioni (__xss=${xss})`);
  }

  // 3. compiti ostili ricevuti da un partecipante, e 3000 compiti
  {
    const r = await A.evaluate(async ({ io, b }) => {
      await file360.carica('Compiti'); const out = [];
      const base = (x = {}) => ({ id: 'cpx' + Math.random().toString(36).slice(2), titolo: 'Ostile', da: b, a: [io], stato: 'da fare', creato: Date.now(), aggiornato: Date.now(), storia: [], commenti: [], allegati: [], passi: [], tag: [], ...x });
      const casi = [
        base({ titolo: { a: 1 } }), base({ titolo: '<img src=x onerror=window.__xss=21>' }), base({ titolo: 'x'.repeat(1e6), descr: 'y'.repeat(2e6) }),
        base({ storia: 'non un elenco', commenti: { a: 1 }, allegati: 5, passi: 'abc', tag: 'urgente' }), base({ a: 'non un elenco' }), base({ scadenza: '2026-02-31', ora: '99:99' }),
        base({ scadenza: { y: 1 }, ora: [] }), base({ stato: 'inventato', priorita: '<b>alta</b>' }), base({ ricorrenza: { ogni: 'secolo' } }), base({ ricorrenza: 'ogni giorno' }),
        JSON.parse('{"id":"cpproto","titolo":"proto","da":"' + b + '","a":["' + io + '"],"__proto__":{"inquinato":1},"constructor":{"prototype":{"inquinato2":1}}}'),
        base({ storia: Array.from({ length: 50000 }, (_, i) => ({ id: 's' + i, t: i, chi: b, cosa: 'commento' })) }), base({ commenti: [{ id: 'k', testo: { a: 1 }, chi: b, t: 1 }, null, 7] }),
        base({ passi: [{ id: 'p', t: { x: 1 }, fatto: 'sì' }, null] }), base({ tag: [{ a: 1 }, '<script>', 'x'.repeat(5000)] }), base({ aggiornato: 'domani', creato: -5 }),
        base({ id: '__proto__' }), base({ id: 'x'.repeat(5000) }), base({ eliminato: true, id: 'nonce' }), base({ allegati: [{ nome: '../../x', size: -1 }, { nome: { a: 1 } }] }),
      ];
      for (const n of casi) { try { await file360.Compiti.ricevi({ cp: { compito: n }, da: b, nome: 'B' }); out.push('ok'); } catch (e) { out.push('ERR ' + String(e.message).slice(0, 80)); } }
      // aggiornamento ostile di un compito esistente
      const vero = await file360.Compiti.crea({ titolo: 'compito vero', a: [b] });
      for (const cambio of [{ storia: 'x' }, { titolo: 5 }, { stato: { a: 1 } }, { commenti: null }]) { try { await file360.Compiti.ricevi({ cp: { compito: { ...vero, ...cambio, aggiornato: Date.now() + 1000 } }, da: b, nome: 'B' }); out.push('ok'); } catch (e) { out.push('ERR agg ' + String(e.message).slice(0, 80)); } }
      await new Promise(r => setTimeout(r, 400));
      const L = await file360.Compiti.lista();
      const vista = document.createElement('div'); document.body.append(vista); let vErr = '';
      try { await file360.Compiti.vista(vista); } catch (e) { vErr = e.message; }
      await new Promise(r => setTimeout(r, 400));
      const tipiTit = [...new Set(L.map(c => typeof c.titolo))], lungo = Math.max(...L.map(c => String(c.titolo).length)), storiaMax = Math.max(...L.map(c => Array.isArray(c.storia) ? c.storia.length : -1));
      const nonArr = L.filter(c => !Array.isArray(c.storia) || !Array.isArray(c.commenti) || !Array.isArray(c.allegati) || !Array.isArray(c.passi) || !Array.isArray(c.tag) || !Array.isArray(c.a)).length;
      const proto = ({}).inquinato || ({}).inquinato2 || L.some(c => Object.getPrototypeOf(c) !== Object.prototype);
      const r = { out, n: L.length, tipiTit, lungo, storiaMax, nonArr, proto: !!proto, vErr, carte: vista.querySelectorAll('.cp-card').length, xss: window.__xss };
      vista.remove(); return r;
    }, { io: ID.A, b: ID.B });
    const errs = r.out.filter(x => /^ERR/.test(x));
    ok(!errs.length, `24 compiti ostili ricevuti: nessuna eccezione sfuggita (${errs.length ? errs.join(' | ') : 'tutti gestiti'})`, r);
    ok(r.tipiTit.length === 1 && r.tipiTit[0] === 'string' && r.lungo <= 200, `titoli sempre testo e al massimo 200 caratteri (tipi: ${r.tipiTit.join(', ')}, più lungo ${r.lungo})`);
    ok(r.nonArr === 0, `elenchi interni sempre elenchi (compiti con campi rotti: ${r.nonArr})`);
    ok(r.storiaMax <= 500, `cronologia di un compito limitata (la più lunga ha ${r.storiaMax} voci)`);
    ok(!r.proto, 'nessun inquinamento del prototipo');
    ok(!r.vErr && r.carte > 0, `la pagina Compiti si disegna lo stesso (${r.carte} schede${r.vErr ? ', errore: ' + r.vErr : ''})`);
    ok(!r.xss, 'nessun codice eseguito dai compiti ostili');
  }
  {
    const r = await C.evaluate(async () => {
      await file360.carica('Compiti'); await file360.Compiti.lista();
      const t0 = performance.now();
      for (let k = 0; k < 3000; k++) await file360.Compiti.crea({ titolo: `Compito di prova ${k} #tag${k % 7}`, scadenza: k % 3 ? null : `2026-${String(1 + k % 12).padStart(2, '0')}-${String(1 + k % 28).padStart(2, '0')}`, priorita: ['bassa', 'media', 'alta'][k % 3] });
      const tCrea = performance.now() - t0;
      location.hash = 'compiti'; await new Promise(r => setTimeout(r, 200));
      window.__lt = 0; const t1 = performance.now();
      await new Promise(r => { const f = () => document.querySelector('.cp-card') ? r() : setTimeout(f, 20); f(); });
      const tVista = performance.now() - t1; await new Promise(r => setTimeout(r, 600));
      const nodi = document.querySelectorAll('.cp-card').length, lt = window.__lt;
      return { tCrea: Math.round(tCrea), tVista: Math.round(tVista), nodi, lt: Math.round(lt) };
    });
    ok(r.tVista < 1500 && r.lt < 500, `3000 compiti: pagina pronta in ${r.tVista} ms, blocco più lungo ${r.lt} ms (limiti 1500/500), ${r.nodi} schede disegnate; creati in ${r.tCrea} ms`, r);
    // aggiunta rapida con 3000 compiti: la casella risponde
    const q = await C.evaluate(async () => {
      const i = document.querySelector('.cp-q-in'); if (!i) return { manca: true };
      window.__lt = 0; i.focus(); const t = performance.now();
      for (const ch of 'Chiamare il cliente venerdì alle 10 !alta #clienti') { i.value += ch; i.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 0)); }   // un tasto alla volta, come chi scrive
      await new Promise(r => setTimeout(r, 300)); return { ms: Math.round(performance.now() - t), lt: Math.round(window.__lt) };
    });
    ok(!q.manca && q.lt < 200, `aggiunta rapida con 3000 compiti: blocco più lungo ${q.lt} ms mentre si scrive (limite 200)`, q);
  }
  // aggiunta rapida su frasi strane
  {
    const r = await D.evaluate(async () => {
      await file360.carica('Compiti'); const Q = file360.Compiti._quando; if (!Q) return { manca: true };
      const pezzi = ['domani', 'dopodomani', 'oggi', 'lunedì', 'venerdì prossimo', 'il 31/02', 'il 29 febbraio', 'entro fine mese', 'alle 25:70', 'alle 9', 'alle 9.30', 'tra 3 giorni', 'tra 10000 giorni', 'il 1/1/1900', 'il 12 dicembre 2099', '!alta', '!!!', '#', '##x', '@', 'ogni lunedì', 'ogni 31', 'ogni giorno', '<img src=x onerror=window.__xss=31>', '😀', '‮', 'a'.repeat(3000), '', ' ', 'mezzogiorno', 'stasera', 'il 0/0', 'alle -1', '12/13/2026', '2026-13-40'];
      const R = (n => () => (n = (n * 16807) % 2147483647) / 2147483647)(7);
      const out = { err: [], nan: 0, n: 0 };
      for (let k = 0; k < 400; k++) {
        const s = Array.from({ length: 1 + Math.floor(R() * 4) }, () => pezzi[Math.floor(R() * pezzi.length)]).join(' ');
        try { const v = Q(s); out.n++; const j = JSON.stringify(v); if (/NaN|Invalid/.test(j) || (v && v.scadenza && !/^\d{4}-\d{2}-\d{2}$/.test(v.scadenza)) || (v && v.ora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.ora))) { out.nan++; if (out.nan < 4) out.err.push('valore strano: ' + s.slice(0, 50) + ' → ' + j.slice(0, 120)); } }
        catch (e) { out.err.push(s.slice(0, 50) + ': ' + e.message); }
      }
      return out;
    });
    ok(!r.manca && r.n === 400 && !r.nan, `aggiunta rapida su 400 frasi strane: ${r.n} lette, ${r.nan || 0} con date o ore impossibili${r.err && r.err.length ? ' · ' + r.err.slice(0, 3).join(' | ') : ''}`, r);
  }

  // 4. file grandi: 150 MB da A a B, poi B, C e D mandano ciascuno 25 MB ad A nello stesso momento
  {
    for (const p of ALL) await p.evaluate(() => file360.Rete.imposta({ auto: true, salva: false }));
    const t0 = Date.now();
    const atteso = await A.evaluate(async b => {
      const n = 150 * 1048576, u = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(u.subarray(i, Math.min(n, i + 65536)));
      const f = new File([u], 'grande-150.bin'); const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', u))].map(x => x.toString(16).padStart(2, '0')).join('');
      file360.Rete.scrivi([b], { testo: 'file grande', files: [f] }).catch(e => console.warn(e)); return h;
    }, ID.B);
    const got = await aspetta(B, async () => { const L = (await file360.Rete.storia()).filter(x => x.dir === 'in' && (x.files || []).some(f => f.nome === 'grande-150.bin')); const m = L[0]; if (!m) return null; const f = file360.Rete.file(m.id, 'grande-150.bin'); return f && f.file ? m.id : null; }, 300000);
    const h = got && await B.evaluate(async id => { const f = file360.Rete.file(id, 'grande-150.bin').file; const u = new Uint8Array(await f.arrayBuffer()); return [...new Uint8Array(await crypto.subtle.digest('SHA-256', u))].map(x => x.toString(16).padStart(2, '0')).join(''); }, got);
    const s = (Date.now() - t0) / 1000;
    ok(h === atteso, `150 MB da A a B: impronta identica (${got ? (150 / s).toFixed(1) + ' MB/s, ' + s.toFixed(0) + ' s' : 'NON ARRIVATO'})`, { s });
    const hs = {};
    const t1 = Date.now();
    await Promise.all([['B', B], ['C', C], ['D', D]].map(async ([n, p]) => {
      hs[n] = await p.evaluate(async ({ a, n }) => {
        const u = new Uint8Array(25 * 1048576); for (let i = 0; i < u.length; i += 65536) crypto.getRandomValues(u.subarray(i, Math.min(u.length, i + 65536)));
        const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', u))].map(x => x.toString(16).padStart(2, '0')).join('');
        file360.Rete.scrivi([a], { files: [new File([u], 'insieme-' + n + '.bin')] }).catch(e => console.warn(e)); return h;
      }, { a: ID.A, n });
    }));
    const arrivati = await aspetta(A, async () => { const L = (await file360.Rete.storia()).filter(x => x.dir === 'in' && (x.files || []).some(f => /^insieme-/.test(f.nome))); const ok = L.filter(m => (m.files || []).every(f => file360.Rete.file(m.id, f.nome)?.file)); return ok.length >= 3 ? ok.map(m => [m.id, m.files[0].nome]) : null; }, 240000);
    let giusti = 0;
    if (arrivati) for (const [id, nome] of arrivati) { const h = await A.evaluate(async ([id, nome]) => { const u = new Uint8Array(await file360.Rete.file(id, nome).file.arrayBuffer()); return [...new Uint8Array(await crypto.subtle.digest('SHA-256', u))].map(x => x.toString(16).padStart(2, '0')).join(''); }, [id, nome]); if (h === hs[nome.slice(8, 9)]) giusti++; }
    ok(giusti === 3, `tre file da 25 MB verso A nello stesso momento: ${giusti}/3 identici in ${((Date.now() - t1) / 1000).toFixed(0)} s`);
    const heap = await A.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
    fs.appendFileSync(LOG, JSON.stringify({ m: 'memoria di A dopo i file', heap }) + '\n'); console.log('    memoria di A:', heap, 'MB');
  }

  // 5. un computer perde la rete mentre gli scrivono
  {
    await D.ctx.setOffline(true); await D.waitForTimeout(1500);
    await A.evaluate(async d => { for (let k = 0; k < 20; k++) await file360.Rete.scrivi([d], { testo: `mentre eri via ${k}` }).catch(() => { }); }, ID.D);
    await A.waitForTimeout(3000); await D.ctx.setOffline(false);
    const n = await aspetta(D, async () => { const L = (await file360.Rete.storia()).filter(x => /^mentre eri via /.test(x.testo || '')); return L.length >= 20 ? L.length : null; }, 120000);
    const tot = await D.evaluate(async () => (await file360.Rete.storia()).filter(x => /^mentre eri via /.test(x.testo || '')).length);
    ok(tot === 20, `D senza rete per qualche secondo: al ritorno ha i 20 messaggi (${tot}, una volta sola)`, { tot, n });
  }

  for (const [n, p] of Object.entries(P)) {
    const e = p.errs.filter(x => !/ResizeObserver/.test(x));
    ok(!e.length, `${n}: nessun errore sfuggito nella pagina${e.length ? ': ' + e.slice(0, 3).join(' | ').slice(0, 300) : ''}`);
    const lt = await p.evaluate(() => Math.round(window.__lt)).catch(() => null); fs.appendFileSync(LOG, JSON.stringify({ m: 'blocco più lungo ' + n, lt }) + '\n');
  }
  await br.close(); srv.kill();
  console.log(fail ? `\n${fail} FALLITI` : '\ntutti verdi'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
