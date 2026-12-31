// Misure statiche (senza browser): peso di ciò che si scarica, struttura del codice, stile, repository.
// Deterministiche: stesso commit, stessi numeri. Ogni misura restituisce un numero (vedi metriche.js per nomi e unità).
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const br = b => zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length;
const KB = n => Math.round(n / 1024);
const leggi = f => fs.readFileSync(f, 'utf8');

/* ---------- peso del sito compilato ---------- */
function peso(sito) {
  const A = path.join(sito, 'assets'), assets = fs.readdirSync(A);
  const file = re => assets.filter(n => re.test(n)).map(n => fs.readFileSync(path.join(A, n)));
  const somma = (bs, f = b => b.length) => bs.reduce((s, b) => s + f(b), 0);
  const html = fs.readFileSync(path.join(sito, 'index.html'));
  // codice d'avvio: i moduli che la pagina chiede in partenza (script type=module e modulepreload); gli altri file m-*.js
  // sono i moduli rimandati (strumenti, servizi), scaricati dopo o quando servono
  const avvio = new Set([...html.toString().matchAll(/<(?:script type="module" src|link rel="modulepreload" href)="\/assets\/([^"]+)"/g)].map(m => m[1]));
  const core = [...avvio].map(n => fs.readFileSync(path.join(A, n))), css = file(/^style\.[0-9a-f]+\.css$/);
  const later = assets.filter(n => /^m-.*\.js$/.test(n) && !avvio.has(n));
  // ciò che la prima visita scarica per forza: pagina, codice d'avvio, stile, caratteri precaricati
  const pre = [...html.toString().matchAll(/<link rel="preload" href="\/assets\/([^"]+)"/g)].map(m => fs.readFileSync(path.join(A, m[1])));
  const sw = leggi(path.join(sito, 'sw.js')), lista = JSON.parse((sw.match(/PRE = (\[.*?\])[,;]/) || [, '[]'])[1]);
  const precache = lista.map(u => path.join(sito, u.endsWith('/') ? u + 'index.html' : u)).filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f));
  const csp = (leggi(path.join(sito, '_headers')).match(/Content-Security-Policy: (.*)/) || [, ''])[1];
  return {
    'peso.html_kb': KB(html.length),
    'peso.core_js_kb': KB(somma(core)), 'peso.core_js_br_kb': KB(somma(core, br)),
    'peso.css_kb': KB(somma(css)), 'peso.css_br_kb': KB(somma(css, br)),
    'peso.avvio_br_kb': KB(br(html) + somma(core, br) + somma(css, br) + somma(pre)),
    'peso.blocchi_rimandati': later.length,
    'peso.precache_kb': KB(somma(precache)), 'peso.precache_br_kb': KB(somma(precache, br)),
    'peso.csp_impronte': (csp.match(/'sha256-/g) || []).length,
  };
}

/* ---------- struttura del codice (src/) ---------- */
function codice() {
  const S = path.join(ROOT, 'src');
  // i file del programma (tools/build/elenco.js), più main.js e la pagina a parte della cartella
  const app = [...require('../../tools/build/elenco.js').fileDelProgramma(), 'main.js'].map(f => path.join(S, f)), altri = [];
  const cartella = path.join(S, 'cartella'); const zip = fs.existsSync(cartella) ? fs.readdirSync(cartella).filter(n => n.endsWith('.js')).map(n => path.join(cartella, n)) : [];
  // i file di soli dati (dizionari, comuni, coordinate, modello statistico, caratteri) non sono codice da leggere:
  // sono gli stessi che la formattazione lascia stare (tools/build/formatta.js); le righe contate sono quelle formattate
  const { DATI } = require('../../tools/build/formatta.js');
  const rel = f => path.relative(ROOT, f).split(path.sep).join('/');
  const tutti = [...app, ...altri, ...zip].filter(f => !DATI.some(r => r.test(rel(f)))).map(f => ({ f, t: leggi(f) }));
  const righe = tutti.map(x => x.t.split('\n'));
  const top = /^(?:async\s+)?(?:function\*?\s+([A-Za-z_$][\w$]*)|(?:const|let|var|class)\s+([A-Za-z_$][\w$]*))/gm;
  // un file è un modulo ES se importa o esporta: i suoi nomi di primo livello restano suoi (non sono globali)
  const eModulo = t => /^\s*(import|export)\s/m.test(t);
  const defs = new Map();
  for (const { f, t } of tutti) if (!eModulo(t)) for (const m of t.matchAll(top)) { const n = m[1] || m[2]; if (!defs.has(n)) defs.set(n, f); }
  // accoppiamento: per ogni file, quanti altri file usano almeno uno dei suoi nomi globali (somma su tutti i file)
  const parole = new Map(tutti.map(({ f, t }) => [f, new Set(t.match(/[A-Za-z_$][\w$]*/g))]));
  const usatoDa = new Map();
  for (const [n, f] of defs) { if (n.length < 3) continue; for (const [g, ps] of parole) if (g !== f && ps.has(n)) { if (!usatoDa.has(f)) usatoDa.set(f, new Set()); usatoDa.get(f).add(g); } }
  const conta = re => tutti.reduce((s, { t }) => s + (t.match(re) || []).length, 0);
  const moduli = tutti.filter(({ t }) => eModulo(t)).length;
  return {
    'codice.file': tutti.length,
    'codice.righe': righe.reduce((s, r) => s + r.length, 0),
    'codice.file_oltre_1500_righe': righe.filter(r => r.length > 1500).length,
    'codice.righe_max_file': Math.max(...righe.map(r => r.length)),
    'codice.righe_oltre_200_car': righe.reduce((s, r) => s + r.filter(l => l.length > 200).length, 0),
    'codice.globali': defs.size,
    'codice.accoppiamenti': [...usatoDa.values()].reduce((s, x) => s + x.size, 0),
    'codice.moduli_es_pct': Math.round(100 * moduli / tutti.length),
    'codice.xhr_sincrone': conta(/\.open\([^)]*,\s*false\s*\)/g),
    'codice.patch_prototipi': conta(/Object\.defineProperty\(\s*(?:P|[A-Z]\w*\.prototype)\s*,|\b[A-Z]\w*\.prototype\.\w+\s*=(?!=)/g),
    'codice.getter_su_window': conta(/Object\.defineProperty\(\s*window\s*,/g),
    'codice.innerhtml': conta(/\.innerHTML\s*=(?!=)/g),
    'codice.animate_infinite': conta(/\.animate\([^;]*iterations:\s*Infinity/g),
    'codice.css_nel_js_kb': KB(tutti.reduce((s, { t }) => s + [...t.matchAll(/(?:const\s+(?:CSS|BASE|STYLE|STILE)\w*\s*=\s*`)([\s\S]*?)`/g)].reduce((a, m) => a + m[1].length, 0), 0)),
  };
}

/* ---------- stile (src/*.css) ---------- */
function stile() {
  // tutto lo stile scritto a mano: i fogli della pagina e quelli che arrivano con i moduli (src/stile, fasi 3.3 e 3.7)
  const S = path.join(ROOT, 'src'), giu = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? giu(path.join(d, e.name)) : e.name.endsWith('.css') ? [path.join(d, e.name)] : []) : [];
  const file = [...['caratteri.css', 'style.css', 'ds-hue.css', 'ds.css'].map(n => path.join(S, n)).filter(f => fs.existsSync(f)), ...giu(path.join(S, 'stile')).sort()];
  // i commenti non contano: spiegano lo stile e non si scaricano (la build li toglie); senza, spiegare una regola costava
  // margine. I caratteri scritti nello stile (url(data:…)) contano nel peso, non nelle regole
  const righe = file.map(f => leggi(f).replace(/\/\*[\s\S]*?\*\//g, ''));
  const testi = righe.map(t => t.replace(/url\(data:[^)]*\)/g, 'url()'));
  // le regole di stile, non i blocchi @media/@supports/@layer (prima si contavano anche quelli: «media (…)» dopo la @)
  const selettori = t => [...t.matchAll(/([^{}@;]+)\{/g)].filter(m => t[m.index - 1] !== '@').map(m => m[1].trim()).filter(s => s && !/^(from|to|\d+%)/.test(s));
  const insiemi = testi.map(t => new Set(selettori(t)));
  let doppi = 0; if (insiemi.length >= 2) for (const s of insiemi[0]) if (insiemi.slice(1).some(x => x.has(s))) doppi++;
  const tutto = testi.join('\n');
  return {
    'stile.kb_sorgente': KB(righe.reduce((s, t) => s + Buffer.byteLength(t), 0)),
    'stile.regole': testi.reduce((s, t) => s + selettori(t).length, 0),
    'stile.has': (tutto.match(/:has\(/g) || []).length,
    'stile.important': (tutto.match(/!important/g) || []).length,
    'stile.selettori_doppi': doppi,
    'stile.sistemi': file.filter(f => /style\.css$|ds\.css$/.test(f)).length,
  };
}

/* ---------- repository ---------- */
function repository() {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 }).toString();
  const tracciati = git('ls-files', '-z').split('\0').filter(Boolean);
  let tot = 0, sito = 0, mappa = 0, mancanti = 0; const radice = new Map();
  for (const f of tracciati) {
    let n = 0; try { n = fs.lstatSync(path.join(ROOT, f)).size; } catch { mancanti++; continue; }
    tot += n; if (f.startsWith('sito/')) sito += n; if (/^(sito|dati)\/mappa\//.test(f)) mappa += n;
    const top = f.includes('/') ? f.split('/')[0] + '/' : f; radice.set(top, (radice.get(top) || 0) + n);
  }
  const allaRadice = tracciati.filter(f => !f.includes('/'));
  const esiste = f => fs.existsSync(path.join(ROOT, f));
  // checkout parziale (su GitHub la mappa non si scarica): i pesi non sono misurabili e non si riportano
  const pesi = mancanti ? {} : { 'repo.tracciato_mb': Math.round(tot / 1048576), 'repo.build_in_git_mb': Math.round(sito / 1048576), 'repo.mappa_in_git_mb': Math.round(mappa / 1048576) };
  return {
    ...pesi,
    'repo.file_tracciati': tracciati.length,
    'repo.file_alla_radice': allaRadice.length,
    'repo.documenti_alla_radice': allaRadice.filter(f => /\.md$/i.test(f)).length,
    'repo.readme': esiste('README.md') ? 1 : 0,
    'repo.ci': fs.existsSync(path.join(ROOT, '.github', 'workflows')) && fs.readdirSync(path.join(ROOT, '.github', 'workflows')).some(n => /\.ya?ml$/.test(n)) ? 1 : 0,
    'repo.resti_netlify': tracciati.filter(f => /netlify/i.test(f) && !f.startsWith('sito/')).length,
    _cartelle: mancanti ? {} : Object.fromEntries([...radice].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v / 1048576 * 10) / 10])),
  };
}

function tutte(sito) { return { ...peso(sito), ...codice(), ...stile(), ...repository() }; }
module.exports = { tutte, peso, codice, stile, repository };
if (require.main === module) console.log(JSON.stringify(tutte(path.resolve(process.argv[2] || path.join(ROOT, 'dist', 'sito'))), null, 1));
