// «ZIP: crea, dividi, estrai». Si prova ciò che la persona fa e riceve, e si controlla il risultato con programmi
// indipendenti (7-Zip, unzip, Python): una cartella in un solo ZIP (file di sistema esclusi, cartelle e accenti
// conservati), in più ZIP sotto un peso, con password AES-256 e compatibile; uno ZIP da 100 MB diviso sotto i 30 MB
// (ognuno si apre da solo, stessi file e stessi CRC dell'originale); ZIP protetti da altri programmi divisi senza
// perdere la protezione; estrazione con password (giusta e sbagliata), in una cartella e file per file, ricerca,
// selezione, «Apri con…» verso un altro strumento. Nessun errore nella console.
const path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const { chromium, open } = require('../lib');
const ok = (c, m) => { if (!c) throw new Error(m); };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const sh = (cmd, args, env) => { try { return execFileSync(cmd, args, { stdio: 'pipe', maxBuffer: 1 << 26, env: env ? { ...process.env, ...env } : process.env }).toString(); } catch (e) { return 'ERR ' + (e.stdout || '') + (e.stderr || ''); } };
// i file di un archivio secondo 7-Zip: percorso → CRC e dimensione
const elenco = (f, pw = '') => Object.fromEntries(sh('7z', ['l', '-slt', '-p' + (pw || 'x'), f]).split(/\n\s*\n/)
  .map(b => Object.fromEntries(b.split('\n').map(l => l.split(' = ')).filter(x => x.length === 2))).filter(o => o.Path && o.Folder === '-').map(o => [o.Path, (o.CRC || '') + ':' + o.Size]));
const prova7z = (f, pw = '') => /Everything is Ok/.test(sh('7z', ['t', '-p' + (pw || 'x'), f]));

(async () => {
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'f360-zip-'));
  execFileSync('python3', [path.join(__dirname, '..', 'make_zip.py'), D]);
  const CARTELLA = path.join(D, 'Pratica-prova');
  const b = await chromium.launch();
  let fallito = 0;
  const prova = async (nome, f) => { const t0 = Date.now(); try { await f(); console.log(`  ✓ ${nome} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { fallito++; console.log(`  ✗ ${nome}\n     ${e.message.split('\n').join('\n     ')}`); } };
  const { page, ctx } = await open(b, 'desk1440');
  const scaricati = []; page.on('download', d => scaricati.push(d));
  const salva = async (d, nome) => { const p = path.join(D, 'dl-' + (nome || d.suggestedFilename())); await d.saveAs(p); return p; };
  const aspettaDl = async (n, ms = 120000) => { const t = Date.now(); while (scaricati.length < n && Date.now() - t < ms) await page.waitForTimeout(100); ok(scaricati.length >= n, `scaricati ${scaricati.length} file invece di ${n}`); return scaricati.splice(0, n); };
  const apri = async () => { await page.evaluate(() => { location.hash = ''; }); await page.waitForTimeout(150); await page.evaluate(() => { location.hash = 'dividizip'; }); await page.waitForSelector('.tool .dropzone'); };
  const pronto = () => page.waitForSelector('.zd-main .toolbar', { timeout: 60000 });
  const fine = () => page.waitForSelector('.zd-ver', { timeout: 300000 });
  // i file della cartella, come li vede chi la riceve: percorso relativo → sha256 (senza i file di sistema)
  const attesi = {}; (function giro(d, pre) { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name), r = pre + x.name; if (x.isDirectory()) giro(p, r + '/'); else if (!/^(\.DS_Store|Thumbs\.db)$/.test(x.name)) attesi[r] = sha(fs.readFileSync(p)); } })(CARTELLA, 'Pratica-prova/');
  const estrai = (zip, pw = '') => { const o = path.join(D, 'x-' + crypto.randomBytes(4).toString('hex')); sh('7z', ['x', '-y', '-p' + (pw || 'x'), '-o' + o, zip]); const r = {}; (function giro(d, pre) { if (!fs.existsSync(d)) return; for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); if (x.isDirectory()) giro(p, pre + x.name + '/'); else r[pre + x.name] = sha(fs.readFileSync(p)); } })(o, ''); return r; };

  await prova('la zona di caricamento propone «Scegli una cartella» per prima, senza «Scatta una foto»', async () => {
    await apri();
    const t = await page.locator('.dropzone .dz-btns .btn').allInnerTexts();
    ok(/Scegli una cartella/.test(t[0]) && /Scegli i file/.test(t[1]), 'pulsanti: ' + JSON.stringify(t));
    ok(await page.locator('.dropzone .dz-btns .btn.primary', { hasText: 'Scegli una cartella' }).count() === 1, 'la cartella non è il pulsante principale');
    ok(!/Scatta|Fotografa/.test(await page.locator('.dropzone').innerText()), 'c’è il pulsante della fotocamera');
  });

  await prova('una cartella diventa un solo ZIP col suo nome: file di sistema esclusi, cartelle e accenti conservati, contenuto identico', async () => {
    await apri(); await page.locator('.dropzone input[webkitdirectory]').setInputFiles(CARTELLA); await pronto();
    ok(/Crea lo ZIP/.test(await page.locator('.btn-run').innerText()), 'pulsante: ' + await page.locator('.btn-run').innerText());
    ok(await page.locator('.zd-lato input[aria-label="Nome dello ZIP"]').inputValue() === 'Pratica-prova', 'nome proposto sbagliato');
    ok(/2 file di sistema lasciati fuori/.test(await page.locator('.zd-lato').innerText()), 'non dice (in vista) dei file di sistema esclusi');
    ok(await page.locator('.zd-lato .seg button.on').first().innerText() === 'Un solo ZIP', 'non parte da «Un solo ZIP»');
    await page.locator('.btn-run').click(); await fine();
    ok(/6 file si aprono e sono identici/.test(await page.locator('.zd-ver').innerText()), 'controllo: ' + await page.locator('.zd-ver').innerText());
    await page.locator('.res-cta .btn.primary').click(); const [d] = await aspettaDl(1);
    ok(d.suggestedFilename() === 'Pratica-prova.zip', 'nome: ' + d.suggestedFilename());
    const f = await salva(d); ok(prova7z(f), '7-Zip non lo apre'); ok(/No errors/.test(sh('unzip', ['-tq', f])), 'unzip non lo apre');
    const x = estrai(f); ok(JSON.stringify(Object.keys(x).sort()) === JSON.stringify(Object.keys(attesi).sort()), 'file diversi:\n' + Object.keys(x).sort().join('\n'));
    for (const k of Object.keys(attesi)) ok(x[k] === attesi[k], 'contenuto diverso: ' + k);
  });

  await prova('la stessa cartella in più ZIP sotto 1,5 MB: ognuno sotto il peso e apribile da solo, insieme tutti i file', async () => {
    await page.locator('.zd-main .btn', { hasText: 'Cambia impostazioni' }).click();
    await page.locator('.zd-lato .seg button', { hasText: 'Peso massimo' }).click();
    await page.fill('.zd-mb', '1.5'); await page.waitForTimeout(200);
    const n = await page.locator('.zd-parte').count(); ok(n >= 2, 'ZIP previsti: ' + n);
    await page.locator('.btn-run').click(); await fine();
    await page.locator('.res-cta .btn.primary').click(); const dl = await aspettaDl(n);
    const tutti = {};
    for (const d of dl) {
      ok(/^Pratica-prova \(parte \d+ di \d+\)\.zip$/.test(d.suggestedFilename()), 'nome: ' + d.suggestedFilename());
      const f = await salva(d); const s = fs.statSync(f).size;
      ok(s <= 1.5e6 || /scatto 1/.test(sh('7z', ['l', f])), `${d.suggestedFilename()} pesa ${s}`);
      ok(prova7z(f), d.suggestedFilename() + ' non si apre'); Object.assign(tutti, estrai(f));
    }
    ok(JSON.stringify(Object.keys(tutti).sort()) === JSON.stringify(Object.keys(attesi).sort()), 'file mancanti o in più');
    for (const k of Object.keys(attesi)) ok(tutti[k] === attesi[k], 'contenuto diverso: ' + k);
  });

  await prova('password AES-256: 7-Zip e Python la aprono con la password giusta, rifiutano quella sbagliata; il risultato la ricorda', async () => {
    await page.locator('.zd-main .btn', { hasText: 'Cambia impostazioni' }).click();
    await page.locator('.zd-lato .seg button', { hasText: 'Un solo ZIP' }).click();
    await page.locator('.zd-prot .check input').check();
    ok(await page.locator('.btn-run').isDisabled(), 'si può creare senza password');
    await page.fill('.zd-pw', 'città'); await page.waitForTimeout(100);
    ok(/accenti/.test(await page.locator('.zd-pwmsg').innerText()) && await page.locator('.btn-run').isDisabled(), 'password con accenti accettata');
    await page.locator('.zd-pwact .btn', { hasText: 'Genera' }).click();
    const pw = await page.locator('.zd-pw').inputValue(); ok(/^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/.test(pw), 'password generata: ' + pw);
    await page.locator('.btn-run').click(); await fine();
    ok(/con la password/.test(await page.locator('.zd-ver').innerText()), 'controllo senza password: ' + await page.locator('.zd-ver').innerText());
    ok(/AES-256/.test(await page.locator('.zd-pwres').innerText()), 'manca il promemoria della password');
    await page.locator('.res-cta .btn.primary').click(); const [d] = await aspettaDl(1); const f = await salva(d, 'aes.zip');
    ok(prova7z(f, pw), '7-Zip non lo apre con la password'); ok(!prova7z(f, 'sbagliata'), '7-Zip lo apre con la password sbagliata');
    ok(/AES-256/.test(sh('7z', ['l', '-slt', '-p' + pw, f])), 'non è AES-256');
    const py = sh('python3', ['-c', 'import pyzipper,sys;z=pyzipper.AESZipFile(sys.argv[1]);z.setpassword(sys.argv[2].encode());print(z.testzip())', f, pw]);
    ok(/^None/.test(py), 'pyzipper: ' + py.slice(0, 300));
    const x = estrai(f, pw); for (const k of Object.keys(attesi)) ok(x[k] === attesi[k], 'contenuto diverso: ' + k);
  });

  await prova('password «compatibile»: si apre con unzip (come Windows e Mac), non senza password', async () => {
    await page.locator('.zd-main .btn', { hasText: 'Cambia impostazioni' }).click();
    await page.locator('.zd-prot .seg button', { hasText: 'Compatibile' }).click();
    await page.fill('.zd-pw', 'Lampone-77'); await page.waitForTimeout(100);
    await page.locator('.btn-run').click(); await fine();
    await page.locator('.res-cta .btn.primary').click(); const [d] = await aspettaDl(1); const f = await salva(d, 'zc.zip');
    ok(/No errors/.test(sh('unzip', ['-tq', '-P', 'Lampone-77', f])), 'unzip con la password: ' + sh('unzip', ['-tq', '-P', 'Lampone-77', f]).slice(0, 200));
    // unzip con la password sbagliata salta i file (e scrive comunque «No errors»): conta il codice d'uscita
    // ZipCrypto controlla la password con un solo byte: una password sbagliata su 256 lo supera e l'errore arriva dal
    // controllo del contenuto (CRC, dati compressi). Conta che il contenuto non esca mai, non quale messaggio si legge.
    ok(/^ERR[\s\S]*(incorrect password|bad CRC|error)/i.test(sh('unzip', ['-tq', '-P', 'sbagliata', f])), 'unzip lo apre con la password sbagliata');
    const pyErr = sh('python3', ['-c', 'import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1]);z.setpassword(b"sbagliata")\ntry: print("APERTO" if z.testzip() is None else "RIFIUTATO")\nexcept Exception as e: print("RIFIUTATO", e)', f]);
    ok(/^RIFIUTATO/.test(pyErr), 'Python lo apre con la password sbagliata: ' + pyErr.slice(0, 120));
    ok(/ZipCrypto/.test(sh('7z', ['l', '-slt', '-pLampone-77', f])), 'non è la cifratura compatibile');
  });

  await prova('accenti e simboli nei nomi di cartelle e file restano uguali (UTF-8) per 7-Zip, unzip e Python', async () => {
    await page.evaluate(() => {
      const f = (rel, testo) => { const x = new File([testo], rel.split('/').pop(), { lastModified: Date.UTC(2026, 0, 2) }); x._rel = rel; return x; };
      file360.openTool('dividizip', [f('Pratica è/Foto è/nota àèìòù €.txt', 'Accenti. '.repeat(500)), f('Pratica è/perché.txt', 'ciao'), f('Pratica è/日本語.txt', 'ok')]);
    });
    await pronto();
    ok(await page.locator('.zd-lato input[aria-label="Nome dello ZIP"]').inputValue() === 'Pratica è', 'nome proposto: ' + await page.locator('.zd-lato input[aria-label="Nome dello ZIP"]').inputValue());
    await page.locator('.btn-run').click(); await fine();
    // il nome che la pagina dà al file (Chromium senza finestra riporta «download» per i nomi accentati)
    await page.evaluate(() => { window.__nomi = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__nomi.push(this.download); return c.call(this); }; });
    await page.locator('.res-cta .btn.primary').click(); const [d] = await aspettaDl(1);
    ok((await page.evaluate(() => window.__nomi)).includes('Pratica è.zip'), 'nome: ' + JSON.stringify(await page.evaluate(() => window.__nomi)));
    const f = await salva(d, 'accenti.zip');
    const py = sh('python3', ['-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print("\\n".join(z.namelist()))', f]);
    for (const n of ['Pratica è/Foto è/nota àèìòù €.txt', 'Pratica è/perché.txt', 'Pratica è/日本語.txt']) ok(py.includes(n), 'Python non legge «' + n + '»: ' + py.slice(0, 300));
    ok(/^None/.test(py), 'Python: ' + py.slice(0, 200));
    // unzip di Debian/Ubuntu converte i nomi secondo la lingua del sistema: si prova in italiano (UTF-8, il caso comune) e senza lingua
    for (const LC_ALL of ['C.UTF-8', 'C']) { const uz = sh('unzip', ['-l', f], { LC_ALL }); ok(uz.includes('Pratica è/Foto è/nota àèìòù €.txt'), `unzip (${LC_ALL}) non legge i nomi: ` + JSON.stringify(uz.slice(0, 400))); }
    ok(Object.keys(elenco(f)).includes('Pratica è/Foto è/nota àèìòù €.txt'), '7-Zip non legge i nomi');
  });

  await prova('un file solo diventa «nome.zip»', async () => {
    await apri(); await page.locator('.tool .dz-input').setInputFiles(path.join(CARTELLA, 'relazione.txt')); await pronto();
    await page.locator('.btn-run').click(); await fine();
    await page.locator('.res-cta .btn.primary').click(); const [d] = await aspettaDl(1);
    ok(d.suggestedFilename() === 'relazione.zip', 'nome: ' + d.suggestedFilename());
    const f = await salva(d); ok(prova7z(f), 'non si apre'); ok(fs.statSync(f).size < fs.statSync(path.join(CARTELLA, 'relazione.txt')).size / 5, 'non compresso');
  });

  await prova('uno ZIP da 100 MB diviso sotto i 30 MB: ognuno ≤ 30 MB e apribile da solo, insieme gli stessi file con gli stessi CRC', async () => {
    const G = path.join(D, 'grande.zip');
    await apri(); await page.locator('.tool .dz-input').setInputFiles(G); await pronto();
    ok(await page.locator('.zd-azione .seg button.on').innerText() === 'Dividi ZIP', 'non propone «Dividi ZIP» per uno ZIP più grande del limite');
    await page.locator('.zd-chips .chip', { hasText: '30 MB' }).click(); await page.waitForTimeout(200);
    const n = await page.locator('.zd-parte').count(); ok(n >= 4 && n <= 6, 'ZIP previsti: ' + n);
    const t0 = Date.now(); await page.locator('.btn-run').click(); await fine(); const sec = (Date.now() - t0) / 1000;
    ok(/si aprono e sono identici/.test(await page.locator('.zd-ver').innerText()), await page.locator('.zd-ver').innerText());
    await page.locator('.res-cta .btn.primary').click(); const dl = await aspettaDl(n);
    const unione = {};
    for (const d of dl) { const f = await salva(d); ok(fs.statSync(f).size <= 30e6, `${d.suggestedFilename()} pesa ${fs.statSync(f).size}`); ok(prova7z(f), d.suggestedFilename() + ': 7-Zip'); ok(/No errors/.test(sh('unzip', ['-tq', f])), d.suggestedFilename() + ': unzip'); Object.assign(unione, elenco(f)); }
    const orig = elenco(G);
    ok(JSON.stringify(Object.entries(unione).sort()) === JSON.stringify(Object.entries(orig).sort()), 'file o CRC diversi dall’originale');
    console.log(`     (${n} ZIP in ${sec.toFixed(1)} s)`);
  });

  await prova('ZIP già protetti (AES di 7-Zip e ZipCrypto) divisi: i file restano protetti con la stessa password', async () => {
    for (const nome of ['protetto-aes.zip', 'protetto-zc.zip']) {
      await apri(); await page.locator('.tool .dz-input').setInputFiles(path.join(D, nome)); await pronto();
      await page.locator('.zd-azione .seg button', { hasText: 'Dividi ZIP' }).click();
      await page.locator('.zd-lato .seg button', { hasText: 'Peso massimo' }).click(); await page.fill('.zd-mb', '0.5'); await page.waitForTimeout(200);
      await page.locator('.btn-run').click(); await fine();
      ok(/con password copiati così com’è|con password copiato/.test(await page.locator('.zd-ver').innerText()), nome + ': ' + await page.locator('.zd-ver').innerText());
      await page.locator('.res-cta .btn.primary').click();
      const n = await page.locator('.zd-res .res-row').count(); const dl = await aspettaDl(n);
      const unione = {}; for (const d of dl) { const f = await salva(d, nome + '-' + d.suggestedFilename()); ok(prova7z(f, 'Prova-2026'), nome + ': parte non apribile con la password'); ok(!prova7z(f, 'altra'), nome + ': si apre senza la password giusta'); Object.assign(unione, elenco(f, 'Prova-2026')); }
      ok(JSON.stringify(Object.entries(unione).sort()) === JSON.stringify(Object.entries(elenco(path.join(D, nome), 'Prova-2026')).sort()), nome + ': file diversi');
    }
  });

  await prova('Estrai: password sbagliata detta subito, quella giusta riconosciuta; un file scaricato è identico; «Apri con…» porta il PDF in un altro strumento', async () => {
    await page.evaluate(() => localStorage.removeItem('file360.zip'));   // peso di partenza: 30 MB
    await apri(); await page.locator('.tool .dz-input').setInputFiles(path.join(D, 'protetto-aes.zip')); await pronto();
    ok(await page.locator('.zd-azione .seg button.on').innerText() === 'Estrai i file', 'non propone «Estrai i file» per uno ZIP più leggero del limite');
    // una sola cartella in cima: l'elenco si apre già dentro, con le briciole fino all'archivio
    ok(/protetto-aes\.zip\s*›\s*riservato/.test(await page.locator('.zd-bric').innerText()), 'briciole: ' + await page.locator('.zd-bric').innerText());
    ok(await page.locator('.zd-riga:not(.dir)').count() === 3, 'file nella cartella: ' + await page.locator('.zd-riga:not(.dir)').count());
    // senza password: lo dice e porta alla casella
    await page.locator('.zd-riga', { hasText: 'appunti.txt' }).locator('.btn', { hasText: 'Scarica' }).click(); await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.activeElement?.classList.contains('zd-pw')), 'senza password non porta alla casella');
    await page.fill('.zd-pw', 'sbagliata'); await page.waitForFunction(() => /non è giusta/.test(document.querySelector('.zd-pwmsg')?.textContent || ''), null, { timeout: 5000 });
    await page.fill('.zd-pw', 'Prova-2026'); await page.waitForFunction(() => /è giusta/.test(document.querySelector('.zd-pwmsg')?.textContent || '') && !/non/.test(document.querySelector('.zd-pwmsg').textContent), null, { timeout: 5000 });
    await page.locator('.zd-riga', { hasText: 'appunti.txt' }).locator('.btn', { hasText: 'Scarica' }).click();
    const [d] = await aspettaDl(1); const f = await salva(d);
    ok(sha(fs.readFileSync(f)) === sha(fs.readFileSync(path.join(D, '_sorgente', 'riservato', 'appunti.txt'))), 'file estratto diverso');
    await page.locator('.zd-riga', { hasText: 'contratto.pdf' }).locator('.btn', { hasText: 'Apri con' }).click();
    await page.waitForSelector('.modal .zd-con .chip'); await page.locator('.modal .zd-con .chip', { hasText: 'Comprimi' }).click();
    await page.waitForFunction(() => location.hash.includes('comprimi') || /comprimere/.test(location.pathname), null, { timeout: 10000 });
    await page.waitForSelector('.tool .ws, .tool .viewer, .tool .pg', { timeout: 30000 });
    ok(!(await page.locator('.tool .dropzone').count()), 'il PDF non è arrivato a Comprimi');
  });

  await prova('Estrai in una cartella: struttura conservata, file di sistema esclusi, ogni file identico; ricerca e selezione', async () => {
    // la cartella scelta: una cartella finta in memoria, con le stesse operazioni di quella vera (la pagina di prova è un
    // file locale, dove il browser non offre cartelle); si rilegge dalla pagina
    await page.evaluate(() => {
      window.__fs = {};
      const err = n => Object.assign(new Error(n), { name: n });
      const cartella = (pre, name) => ({ kind: 'directory', name,
        async getDirectoryHandle(n, o = {}) { const p = pre + n + '/'; if (!(p in __fs)) { if (__fs[pre + n]) throw err('TypeMismatchError'); if (!o.create) throw err('NotFoundError'); __fs[p] = 'dir'; } return cartella(p, n); },
        async getFileHandle(n, o = {}) { const p = pre + n; if (!(p in __fs) && !o.create) throw err('NotFoundError'); return { kind: 'file', name: n, async createWritable() { const pezzi = []; __fs[p] = null; return new WritableStream({ write(c) { pezzi.push(c); }, close() { __fs[p] = new Blob(pezzi); }, abort() { delete __fs[p]; } }); } }; },
        async removeEntry(n) { delete __fs[pre + n]; delete __fs[pre + n + '/']; } });
      window.showDirectoryPicker = async () => cartella('', 'Scelta');
    });
    await apri(); await page.locator('.tool .dz-input').setInputFiles(path.join(D, 'grande.zip')); await pronto();
    await page.locator('.zd-azione .seg button', { hasText: 'Estrai i file' }).click(); await page.waitForSelector('.zd-sfoglia');
    // ricerca e selezione
    await page.fill('.zd-cerca', 'capitolo 0'); await page.waitForTimeout(200);
    ok(await page.locator('.zd-riga').count() === 9, 'ricerca: ' + await page.locator('.zd-riga').count());
    await page.locator('.zd-testa .zd-cb input').check();
    ok(/Estrai i selezionati \(9\)/.test(await page.locator('.btn-run').innerText()), 'pulsante: ' + await page.locator('.btn-run').innerText());
    await page.locator('.zd-testa .zd-cb input').uncheck(); await page.fill('.zd-cerca', ''); await page.waitForTimeout(200);
    ok(/Estrai tutto in una cartella/.test(await page.locator('.btn-run').innerText()), 'pulsante: ' + await page.locator('.btn-run').innerText());
    await page.locator('.btn-run').click();
    await page.waitForSelector('.zd-esito', { timeout: 120000 });
    ok(/36 file estratti nella cartella/.test(await page.locator('.zd-esito').innerText()), await page.locator('.zd-esito').innerText());
    const letti = await page.evaluate(async () => {
      const out = {};
      for (const [k, v] of Object.entries(__fs)) { if (v === 'dir') { out[k] = 'dir'; continue; } if (!v) continue; const x = new Uint8Array(await crypto.subtle.digest('SHA-256', await v.arrayBuffer())); out[k] = [...x].map(c => c.toString(16).padStart(2, '0')).join(''); }
      return out;
    });
    const x = estrai(path.join(D, 'grande.zip'));
    for (const [k, v] of Object.entries(x)) { if (/__MACOSX|\.DS_Store/.test(k)) { ok(!letti['grande/' + k], 'file di sistema estratto: ' + k); continue; } ok(letti['grande/' + k] === v, 'estratto male o mancante: ' + k); }
    ok(letti['grande/Archivio/vuota/'] === 'dir', 'cartella vuota non ricreata');
  });

  await prova('anche gli altri ZIP di file360 (risultati di più file, fatture) hanno i nomi accentati giusti per unzip di Linux', async () => {
    const zips = await page.evaluate(async () => {
      const b = s => new TextEncoder().encode(s);
      await file360.carica('zipOutputs', 'FattureKit');   // con la finestra del risultato: fuori dall'avvio
      const a = await file360.zipOutputs([{ name: 'perché è così.pdf', bytes: b('uno') }, { name: 'Società Più.xml', bytes: b('due') }]);
      const c = file360.FattureKit.zipCreate([{ name: 'Fattura Città di Forlì.xml', data: b('tre') }]);
      return [Array.from(a), Array.from(c)];
    });
    const attesi = [['perché è così.pdf', 'Società Più.xml'], ['Fattura Città di Forlì.xml']];
    zips.forEach((z, i) => {
      const f = path.join(D, `altri-${i}.zip`); fs.writeFileSync(f, Buffer.from(z));
      const uz = sh('unzip', ['-l', f], { LC_ALL: 'C.UTF-8' });
      for (const n of attesi[i]) ok(uz.includes(n), `unzip non legge «${n}»: ` + JSON.stringify(uz.slice(0, 300)));
      const dir = fs.mkdtempSync(path.join(D, 'x-')); sh('unzip', ['-q', f, '-d', dir], { LC_ALL: 'C.UTF-8' });
      ok(JSON.stringify(fs.readdirSync(dir).sort()) === JSON.stringify([...attesi[i]].sort()), 'estratti con nomi diversi: ' + JSON.stringify(fs.readdirSync(dir)));
    });
  });
  await prova('nessun errore nella console', async () => { ok(!page.errs.length, page.errs.join('\n')); });
  await ctx.close(); await b.close();
  fs.rmSync(D, { recursive: true, force: true });
  console.log(fallito ? `\n${fallito} prove fallite` : '\ntutti verdi');
  process.exit(fallito ? 1 : 0);
})().catch(e => { console.log('ERRORE', e); process.exit(1); });
