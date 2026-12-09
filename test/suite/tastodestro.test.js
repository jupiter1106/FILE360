// «file360 ›» nel tasto destro sugli ZIP di Windows: lo script src/windows/file360-tasto-destro.cmd provato con un registro
// simulato (test/windows/tasto_destro.ps1) in PowerShell 7 (pwsh, anche su Linux). Scenari: comando di Chrome con "%1",
// senza virgolette, con chrome_proxy.exe e nome dell'app nella chiave Application, file360 non in «Apri con» (ricerca in
// tutte le classi), file360 non installata, aggiornamento e rimozione.
// pwsh si cerca nel PATH o in $PWSH; se manca la prova lo dice e non passa.
const path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync, spawnSync } = require('child_process');
const ok = (c, m) => { if (!c) throw new Error(m); };
const RADICE = path.join(__dirname, '..', '..');
const CMD = path.join(RADICE, 'dist', 'netlify', 'windows', 'file360-tasto-destro.cmd');
const PS = path.join(RADICE, 'test', 'windows', 'tasto_destro.ps1');
const pwsh = process.env.PWSH || ['pwsh', path.join(os.homedir(), '.cache', 'pwsh', 'pwsh'), '/opt/microsoft/powershell/7/pwsh'].find(p => spawnSync(p, ['-v']).status === 0);
if (!pwsh) { console.log('tasto destro: PowerShell (pwsh) non trovato: imposta PWSH'); process.exit(1); }

const giro = scenario => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'td-'));
  const out = execFileSync(pwsh, ['-NoProfile', '-File', PS, CMD, scenario, d], { encoding: 'utf8' });
  const js = out.split('\n').filter(l => l.startsWith('##JSON##')).map(l => JSON.parse(l.slice(8)));
  fs.rmSync(d, { recursive: true, force: true });
  return { out, js, d };
};
const comandi = st => Object.fromEntries(Object.entries(st.chiavi).filter(([k]) => /\\command$/.test(k)).map(([k, v]) => [k.split('\\').at(-2), v['']]));
let fallito = 0;
const prova = (nome, f) => { try { f(); console.log('  ✓ ' + nome); } catch (e) { fallito++; console.log('  ✗ ' + nome + '\n     ' + e.message); } };

ok(fs.existsSync(CMD), 'manca dist/netlify/windows/file360-tasto-destro.cmd: esegui prima build.py --netlify');
const grezzo = fs.readFileSync(CMD);
prova('lo script è ASCII con a capo di Windows (cmd lo richiede)', () => {
  ok(![...grezzo].some(b => b > 127), 'caratteri non ASCII');
  const s = grezzo.toString('latin1'); ok(s.split('\n').length > 50 && !/[^\r]\n/.test(s), 'a capo non CRLF');
});
prova('Chrome con "%1": quattro voci sotto «file360», lo ZIP e il file-segnale passati all’app', () => {
  const { js } = giro('virgolette'); const st = js.at(-1), c = comandi(st);
  const radice = Object.entries(st.chiavi).find(([k]) => /\\shell\\file360$/.test(k))[1];
  ok(radice.MUIVerb === 'file360' && radice.SubCommands === '' && /file360\.exe",0$/.test(radice.Icon), 'voce principale: ' + JSON.stringify(radice));
  ok(Object.keys(c).sort().join() === '1qui,2cartella,3scegli,4vedi', 'voci: ' + Object.keys(c));
  for (const [k, v] of Object.entries(c)) {
    ok(/--app-id=gfjochgkcgahdecbmphomjnlmepmoijl "%1" "[^"]+[\\/]file360[\\/]tasto-destro[\\/]\w+\.f360\.zip"$/.test(v), 'comando ' + k + ': ' + v);
    ok(st.segnali[k.slice(1) + '.f360.zip'] === JSON.stringify({ azione: k.slice(1) }), 'segnale ' + k);
  }
});
const icone = st => Object.fromEntries(Object.entries(st.chiavi).filter(([k]) => /\\DefaultIcon$/i.test(k)).map(([k, v]) => [k.split('\\').at(-2), v['']]));
prova('icone dei formati: ogni tipo di file aperto con file360 ha il foglio col formato in viola; «2» rimette le icone di prima', () => {
  const r = giro('virgolette'), st = r.js.at(-1), i = icone(st);
  ok(/[\\/]icone[\\/]PDF\.ico$/.test(i['FILE360.pdf789']), 'PDF: ' + JSON.stringify(i));
  ok(/[\\/]icone[\\/]ZIP\.ico$/.test(i['FILE360.abc123']), 'ZIP: ' + JSON.stringify(i));
  ok(!i['FILE360.misto'], 'icona di un solo formato su un tipo con più formati');
  ok(/[\\/]icone[\\/]DOC\.ico$/.test(i['FILE360.def456']), 'DOC: ' + JSON.stringify(i));
  ok(!i['Altro.Programma'], 'icona messa a un altro programma');
  const f = Object.fromEntries(st.icone.map(x => x.split(':')));
  ok(+f['PDF.ico'] > 1000 && +f['DOC.ico'] > 1000 && +f['ZIP.ico'] > 1000, 'file .ico: ' + st.icone);
  ok(/icona con il formato in viola/.test(r.out), 'manca il messaggio');
  // di nuovo con «1»: le icone di prima annotate restano quelle di Chrome; poi «2» le rimette
  const a = giro('virgolette+1+2'), fine = icone(a.js.at(-1));
  ok(fine['FILE360.pdf789'] === 'C:\\chrome\\app.ico,0', 'PDF dopo «2»: ' + fine['FILE360.pdf789']);
  ok(!fine['FILE360.abc123'], 'ZIP dopo «2»: ' + fine['FILE360.abc123']);
  ok(!fine['FILE360.def456'], 'DOC dopo «2» (non aveva un’icona): ' + fine['FILE360.def456']);
});
prova('comando senza virgolette su %1', () => {
  const c = comandi(giro('senza').js.at(-1));
  ok(/--app-id=gfjochgkcgahdecbmphomjnlmepmoijl "%1" "[^"]+qui\.f360\.zip"$/.test(c['1qui']), c['1qui']);
});
prova('chrome_proxy.exe senza %1, nome dell’app nella chiave Application', () => {
  const c = comandi(giro('proxy').js.at(-1));
  ok(/chrome_proxy\.exe" --profile-directory=Default --app-id=gfjochgkcgahdecbmphomjnlmepmoijl "%1" "[^"]+vedi\.f360\.zip"$/.test(c['4vedi']), c['4vedi']);
});
prova('file360 non elencata in «Apri con» degli ZIP: la trova tra tutte le app', () => {
  const r = giro('virgolette_nascosto'); ok(Object.keys(comandi(r.js.at(-1))).length === 4, r.out.slice(-400));
  ok(/non compare ancora in "Apri con"/.test(r.out), 'manca l’avviso su «Apri con»');
});
prova('due file360 sul computer (una vecchia, di un altro indirizzo, prima in «Apri con»): usa quella del sito', () => {
  const r = giro('doppia'), c = comandi(r.js.at(-1));
  ok(Object.keys(c).length === 4 && Object.values(c).every(v => /--app-id=gfjochgkcgahdecbmphomjnlmepmoijl "%1" "[^"]+\.f360\.zip"$/.test(v)), 'comandi: ' + JSON.stringify(c));
  ok(/altre 1 installazioni di file360/.test(r.out), 'manca l’avviso sulla vecchia installazione: ' + r.out.slice(-500));
});
prova('solo una file360 di un altro indirizzo: la usa ma avvisa che non è quella del sito', () => {
  const r = giro('vecchia'); ok(Object.keys(comandi(r.js.at(-1))).length === 4, r.out.slice(-400));
  ok(/non e'' quella del sito attuale|non e' quella del sito attuale/.test(r.out), 'manca l’avviso: ' + r.out.slice(-500));
});
prova('file360 non installata: spiega cosa fare e non scrive nulla', () => {
  const r = giro('assente'); ok(/Non trovo file360/.test(r.out), r.out.slice(-300));
  ok(!Object.keys(r.js.at(-1).chiavi).some(k => /file360/.test(k)), 'ha scritto nel registro');
});
prova('avviato di nuovo: «1» aggiorna (stesse quattro voci), «2» toglie tutto', () => {
  const a = giro('virgolette+1'); ok(/gia' nel menu/.test(a.out), 'non riconosce la voce già presente');
  ok(Object.keys(comandi(a.js.at(-1))).length === 4, 'aggiornamento: voci ' + Object.keys(comandi(a.js.at(-1))));
  const t = giro('virgolette+2'), st = t.js.at(-1);
  ok(/non c'e' piu'/.test(t.out), 'manca la conferma');
  ok(!Object.keys(st.chiavi).some(k => /file360/.test(k)) && !Object.keys(st.segnali).length, 'restano chiavi o segnali');
});
if (fallito) { console.log(`tasto destro: ${fallito} prove fallite`); process.exit(1); }
console.log('tasto destro: tutte le prove superate');
