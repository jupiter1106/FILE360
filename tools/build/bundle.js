#!/usr/bin/env node
// Il codice di file360 dai moduli ES di src/ (fase 2, passo 2.5), con esbuild. Due uscite dagli stessi moduli:
//
// - sito (dist/moduli/sito): moduli ES nativi compattati, un file per modulo rimandato (più le parti in comune), con
//   l'impronta nel nome. La pagina carica il nucleo con <script type="module">; carica('X') li chiede con import().
// - file unico (dist/moduli/unico): gli stessi pezzi, leggibili, in una forma che gira anche da file:// (dove import()
//   non può leggere altri file): ognuno è una funzione registrata presso un caricatore minimo (__f360). Il nucleo è
//   scritto nella pagina; i moduli rimandati sono blocchi compressi, decompressi ed eseguiti la prima volta che servono.
//
// La mappa nome → modulo per carica() è un modulo generato qui («file360:moduli»): gli export dei moduli rimandati che
// qualcuno chiede per nome (citati fra virgolette in src, test o tools).
// Uso: node tools/build/bundle.js   (lo chiama build.py; scrive dist/moduli/{sito,unico} e dist/moduli/manifesto.json)
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const NM = path.join(__dirname, '..', '..', 'node_modules');
const esbuild = require(path.join(NM, 'esbuild')), espree = require(path.join(NM, 'espree'));
const ROOT = path.join(__dirname, '..', '..'), SRC = path.join(ROOT, 'src'), OUT = path.join(ROOT, 'dist', 'moduli');

// i moduli rimandati che si preparano da soli nei momenti liberi dopo l'avvio (gli altri solo quando uno strumento li chiede):
// gli strumenti PDF di src/app, i servizi per professione (src/pro), Office (src/office) e l'elenco dei Comuni
const SOTTOFONDO = f => /^(app|pro|office)\//.test(f) || f === 'comuni-it.js';
// le librerie esterne si chiedono con librerie('nome'): i nomi validi sono le chiavi di GLOBALE in app/librerie.js
const LIBRERIE = new Set(Object.keys(Function('return ' + /const GLOBALE = (\{[^}]*\})/.exec(fs.readFileSync(path.join(SRC, 'app/librerie.js'), 'utf8'))[1])()));

const rel = p => path.relative(SRC, p).split(path.sep).join('/');
const parse = f => espree.parse(fs.readFileSync(path.join(SRC, f), 'utf8'), { ecmaVersion: 2024, sourceType: 'module' });
const importStatici = f => parse(f).body.filter(n => n.type === 'ImportDeclaration' && n.source.value.startsWith('.')).map(n => rel(path.resolve(path.dirname(path.join(SRC, f)), n.source.value)));
function esporta(f) {
  const nomi = [];
  for (const n of parse(f).body) if (n.type === 'ExportNamedDeclaration') {
    const d = n.declaration;
    if (d && d.id) nomi.push(d.id.name); else if (d) for (const x of d.declarations) if (x.id.type === 'Identifier') nomi.push(x.id.name);
    for (const s of n.specifiers) nomi.push(s.exported.name);
  }
  return nomi;
}

// nucleo: ciò che main.js raggiunge con import statici; rimandati: tutti gli altri moduli del programma
const tutti = require('./elenco.js').fileDelProgramma().sort();
const nucleo = new Set(); (function giu(f) { if (nucleo.has(f)) return; nucleo.add(f); for (const d of importStatici(f)) if (d.endsWith('.js') && !d.startsWith('vendor/')) giu(d); })('main.js');
nucleo.delete('main.js');
// parti di un modulo diviso (passo 2.9): i file di una cartella col nome di un modulo (app/modifica/*.js accanto ad
// app/modifica.js) non sono punti d'ingresso; esbuild le mette nello stesso pezzo del modulo, come prima della divisione
const parteDi = f => { const m = /^(.+)\/[^/]+\.js$/.exec(f); return m && tutti.includes(m[1] + '.js') ? m[1] + '.js' : null; };
const rimandati = tutti.filter(f => !nucleo.has(f) && !parteDi(f));
// i nomi che qualcuno chiede per nome: ogni identificatore scritto fra virgolette in src, test e tools (carica('X'),
// «avvio: 'startX'», CON_LO_STRUMENTO, le prove). Solo questi entrano nella mappa scritta nel nucleo: gli altri export
// (quelli che i moduli rimandati si passano fra loro) non si chiedono mai con carica() e peserebbero sull'avvio
const citati = new Set();
function cita(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!['vendor', 'dati', 'fixtures', 'node_modules'].includes(e.name)) cita(path.join(d, e.name)); continue; }
    if (/\.(js|py|ps1|sh|html)$/.test(e.name)) for (const m of fs.readFileSync(path.join(d, e.name), 'utf8').matchAll(/['"`]([A-Za-z_$][\w$]*)['"`]/g)) citati.add(m[1]);
  }
}
[SRC, path.join(ROOT, 'test'), path.join(ROOT, 'tools')].forEach(cita);
// i nomi che un modulo diviso esporta solo per le sue parti (le parti li importano, nessun altro file sì) restano privati
const daParti = {}, daFuori = {};
for (const g of tutti) for (const n of parse(g).body) {
  if (n.type !== 'ImportDeclaration' || !n.source.value.startsWith('.')) continue;
  const f = rel(path.resolve(path.dirname(path.join(SRC, g)), n.source.value)), dove = parteDi(g) === f ? daParti : daFuori;
  for (const s of n.specifiers) if (s.imported) (dove[f] = dove[f] || new Set()).add(s.imported.name);
}
const soloPerLeParti = (f, n) => daParti[f] && daParti[f].has(n) && !(daFuori[f] && daFuori[f].has(n));
const MODULI = {}, doppi = [];
// i nomi privati di moduli diversi possono coincidere (passo 2.9: moduli-es.js ferma gli usi ambigui); quelli chiesti per
// nome no: carica('X') deve sapere quale modulo eseguire
rimandati.forEach((f, i) => { for (const n of esporta(f)) { if (!citati.has(n) || soloPerLeParti(f, n)) continue; if (n in MODULI) doppi.push(n); MODULI[n] = i; } });
// per ogni rimandato, i rimandati che importa (anche indirettamente): eseguiti con lui, entrano in Moduli con lui
const DIPENDE = rimandati.map(f => { const v = new Set(); (function giu(g) { for (const d of importStatici(g)) if (!nucleo.has(d) && rimandati.includes(d) && d !== f && !v.has(d)) { v.add(d); giu(d); } })(f); return [...v].map(d => rimandati.indexOf(d)).sort((a, b) => a - b); });
const delNucleo = new Set([...nucleo].flatMap(esporta));
if (doppi.length) { console.error('ERRORE: nomi esportati da più moduli rimandati: ' + doppi.join(', ')); process.exit(1); }

// i nomi chiesti per nome (carica('X'), «avvio» degli strumenti) devono esistere: altrimenti lo strumento non si aprirebbe
const chiesti = new Set(), libChieste = new Set();
(function leggi(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (e.name !== 'vendor') leggi(path.join(d, e.name)); continue; }
    if (!e.name.endsWith('.js')) continue;
    const t = fs.readFileSync(path.join(d, e.name), 'utf8');
    for (const m of t.matchAll(/\bavvio: '(\w+)'/g)) chiesti.add(m[1]);
    for (const m of t.matchAll(/\bcarica(?:\.pronto|\.subito)?\(([^()]*)\)/g)) for (const q of m[1].matchAll(/'(\w+)'/g)) chiesti.add(q[1]);
    for (const m of t.matchAll(/\b(?:librerie|pronte|disponibile)\(([^()]*)\)/g)) for (const q of m[1].matchAll(/^\s*'(\w+)'|,\s*'(\w+)'/g)) libChieste.add(q[1] || q[2]);
  }
})(SRC);
const mancano = [...chiesti].filter(n => !(n in MODULI) && !delNucleo.has(n));
const libSconosciute = [...libChieste].filter(n => !LIBRERIE.has(n));
if (libSconosciute.length) { console.error('ERRORE: librerie() chiede nomi sconosciuti: ' + libSconosciute.join(', ')); process.exit(1); }
if (mancano.length) { console.error('ERRORE: carica chiede nomi che nessun modulo esporta: ' + mancano.join(', ')); process.exit(1); }

// in sottofondo prima ciò che serve a ogni strumento che si apre (openTool aspetta CON_LO_STRUMENTO): chi clicca subito
// dopo l'avvio trova già pronta la parte comune e aspetta solo il modulo dello strumento; poi gli altri, in ordine
const PRIMA = ['app/promo.js', 'app/loader.js', 'app/seo-testi.js', 'app/risultato.js',
  // poi la base degli strumenti più usati (Pagine, Comprimi…), prima dei motori grandi (OCR, analisi)
  'app/attrezzi-pdf.js', 'app/visore.js', 'app/docstruct.js', 'app/immagini.js', 'app/strumenti-pagine.js', 'app/pagine.js', 'app/organizza-numera.js'];
const ordineSottofondo = () => {
  const L = rimandati.map((f, i) => SOTTOFONDO(f) ? i : -1).filter(i => i >= 0);
  const pos = i => { const k = PRIMA.indexOf(rimandati[i]); return k < 0 ? PRIMA.length : k; };
  for (const f of PRIMA) if (!rimandati.includes(f)) { console.error('ERRORE: modulo da preparare per primo inesistente: ' + f); process.exit(1); }
  return L.sort((a, b) => pos(a) - pos(b) || a - b);
};

// l'indice delle versioni per il nucleo («file360:versioni»): di ogni versione (src/note/ e src/app/versioni.js, messe
// insieme e numerate da note.js) solo numero, data, strumenti nuovi e strumenti citati nei punti (bollini «Nuovo» e
// «Aggiornato»); il nome solo della più recente (menu, piè di pagina). Le note complete restano in versioni.js, modulo rimandato che arriva con la scheda delle novità (NovitaCorpo).
// Un bollino dura GIORNI_BOLLINO giorni: le versioni che alla data dell'ultimo rilascio sono già più vecchie non possono più darne e
// restano fuori, così l'indice non cresce a ogni rilascio
const GIORNI_BOLLINO = 30;
let NOTE_DI_VERSIONE;
try { NOTE_DI_VERSIONE = require('./note.js').versioni(); } catch (e) { console.error('ERRORE: ' + e.message); process.exit(1); }
function indiceVersioni() {
  const V = NOTE_DI_VERSIONE;
  const dal = new Date(Date.parse(V[0].data) - GIORNI_BOLLINO * 864e5).toISOString().slice(0, 10);
  // in forma corta, un testo solo: «numero/data/strumenti nuovi/strumenti citati;…», la data solo quando cambia
  let data;
  const L = V.filter(x => x.data && x.data >= dal).map(x => {
    const d = x.data === data ? '' : (data = x.data);
    return [x.v, d, (x.strumenti || []).join(), [...new Set(x.punti.flatMap(p => p[2] || []))].join()].join('/');
  }).join(';');
  return { nome: V[0].nome, L };
}
const virtuale = {
  name: 'file360-moduli',
  setup(b) {
    b.onResolve({ filter: /^file360:(moduli|versioni)$/ }, a => ({ path: a.path, namespace: 'file360' }));
    b.onLoad({ filter: /^file360:versioni$/, namespace: 'file360' }, () => {
      const { nome, L } = indiceVersioni();
      return {
        resolveDir: SRC, loader: 'js',
        contents: '// generato da tools/build/bundle.js dalle note di versione: l\'indice delle versioni recenti, senza le note\n' +
          `export const GIORNI_BOLLINO = ${GIORNI_BOLLINO};\nconst lista = s => (s ? s.split(',') : []);\n` +
          `let giorno;\nexport const VERSIONI = ${JSON.stringify(L)}.split(';').map(r => {\n` +
          "  const [v, d, nuovi, cita] = r.split('/');\n  return { v, data: (giorno = d || giorno), strumenti: lista(nuovi), cita: lista(cita) };\n});\n" +
          `VERSIONI[0].nome = ${JSON.stringify(nome)};\n`,
      };
    });
    // la storia scritta a mano con davanti le note dei lavori (src/note/), già numerate
    b.onLoad({ filter: /[\\/]app[\\/]versioni\.js$/ }, () => ({ loader: 'js', contents: 'export const VERSIONI = ' + JSON.stringify(NOTE_DI_VERSIONE) + ';\n' }));
    b.onLoad({ filter: /^file360:moduli$/, namespace: 'file360' }, () => ({
      resolveDir: SRC, loader: 'js',
      // (un pezzo a parte, fuori dal codice d'avvio: avvio.js lo chiede con import() appena la pagina è partita)
      contents: '// generato da tools/build/bundle.js: nome → modulo rimandato\n' +
        `export const MODULI = ${JSON.stringify(MODULI)};\n` +
        `export const CARICA = [\n${rimandati.map(f => `  () => import(${JSON.stringify('./' + f)}),`).join('\n')}\n];\n` +
        `export const DIPENDE = ${JSON.stringify(DIPENDE)};\n` +
        `export const SOTTOFONDO = ${JSON.stringify(ordineSottofondo())};\n`,
    }));
  },
};
// lo stile dei moduli rimandati (src/stile/*.css importati da un modulo, fasi 3.3 e 3.7): arriva con il modulo come testo,
// senza commenti né spazi (esbuild solo per gli spazi: nessuna regola cambia, si unisce o si riscrive)
const stileComeTesto = {
  name: 'file360-stile',
  setup(b) {
    b.onLoad({ filter: /\.css$/ }, async a => {
      const css = (await esbuild.transform(fs.readFileSync(a.path, 'utf8'), { loader: 'css', minifyWhitespace: true, target: 'esnext', charset: 'utf8', logLevel: 'error' })).code;
      return { contents: 'export default ' + JSON.stringify(css.trim()) + ';', loader: 'js' };
    });
  },
};
// mai «<!--» né «</script» nel codice (si scrive anche dentro la pagina): stesse stringhe e regex, scritte con un escape
const pulisci = t => t.replace(/<!--/g, '<!\\x2d-').replace(/<\/script/gi, '<\\/script');

async function costruisci(dir, opz) {
  fs.rmSync(dir, { recursive: true, force: true });
  const r = await esbuild.build({
    entryPoints: [path.join(SRC, 'main.js')], bundle: true, splitting: true, format: 'esm', outdir: dir, metafile: true, write: false,
    target: 'esnext', charset: 'utf8', legalComments: 'eof', logLevel: 'silent', plugins: [virtuale, stileComeTesto], ...opz,
  });
  // un import che non esiste diventerebbe «undefined» senza errori: si ferma la build
  const male = r.warnings.filter(w => /import-is-undefined|commonjs-variable-in-esm|empty-import-meta/.test(w.id || '') || /will always be undefined|is not exported/.test(w.text));
  if (male.length) throw new Error(male.map(w => `${w.location ? w.location.file + ':' + w.location.line + ' ' : ''}${w.text}`).join('\n'));
  const file = {};
  for (const o of r.outputFiles) { const t = pulisci(o.text); fs.mkdirSync(path.dirname(o.path), { recursive: true }); fs.writeFileSync(o.path, t); file[path.basename(o.path)] = t; }
  // per ogni file: i file che importa subito, e il modulo di src da cui nasce (se è un punto d'ingresso)
  const info = {};
  for (const [p, o] of Object.entries(r.metafile.outputs)) {
    if (!p.endsWith('.js')) continue;
    info[path.basename(p)] = { importa: o.imports.filter(i => i.kind === 'import-statement').map(i => path.basename(i.path)), da: o.entryPoint ? rel(path.resolve(ROOT, o.entryPoint)) : null };
  }
  return { file, info };
}
const chiusura = (info, radici) => { const s = new Set(); const giu = n => { if (s.has(n)) return; s.add(n); info[n].importa.forEach(giu); }; radici.forEach(giu); return [...s]; };

(async () => {
  const t0 = Date.now();
  // sito: compatto, un file per modulo con l'impronta nel nome
  const sito = await costruisci(path.join(OUT, 'sito'), { minify: true, entryNames: 'm-[name].[hash]', chunkNames: 'm-parte.[hash]' });
  const ingresso = Object.keys(sito.info).find(n => sito.info[n].da === 'main.js');
  const subito = chiusura(sito.info, [ingresso]);
  const mappa = Object.keys(sito.info).find(n => /file360:moduli$/.test(sito.info[n].da));   // il pezzo con la mappa dei moduli
  const fileDi = f => Object.keys(sito.info).find(n => sito.info[n].da === f);
  const sottofondo = chiusura(sito.info, rimandati.filter(SOTTOFONDO).map(fileDi)).filter(n => !subito.includes(n));
  const strumenti = chiusura(sito.info, rimandati.filter(f => !SOTTOFONDO(f)).map(fileDi)).filter(n => !subito.includes(n) && !sottofondo.includes(n));

  // file unico: gli stessi pezzi, leggibili, come funzioni registrate presso __f360 (vedi CARICATORE)
  const unico = await costruisci(path.join(OUT, 'unico'), { minify: false, entryNames: '[name]', chunkNames: 'parte-[hash]' });
  const avvio = Object.keys(unico.info).find(n => unico.info[n].da === 'main.js');
  const subitoU = chiusura(unico.info, [avvio]);
  const pezzi = {};
  for (const [n, t] of Object.entries(unico.file)) {
    let c = (await esbuild.transform(t, { format: 'cjs', loader: 'js', target: 'esnext', charset: 'utf8', logLevel: 'error' })).code;
    const prima = (c.match(/\bimport\(/g) || []).length;
    c = c.replace(/\bimport\("\.\/([^"]+)"\)/g, '__f360.importa("$1")');
    if ((c.match(/\bimport\(/g) || []).length) { console.error(`ERRORE: in ${n} resta un import() che il caricatore non conosce (${prima})`); process.exit(1); }
    pezzi[n] = `__f360.def(${JSON.stringify(n)}, function (module, exports, require) {\n"use strict";\n${pulisci(c)}\n});\n`;
  }
  const dipendenze = Object.fromEntries(Object.entries(unico.info).map(([n, x]) => [n, x.importa]));
  const nucleoUnico = CARICATORE.replace('__DIP__', JSON.stringify(dipendenze)) + subitoU.map(n => pezzi[n]).join('') + `__f360.richiedi(${JSON.stringify(avvio)});\n`;
  const blocchi = Object.keys(pezzi).filter(n => !subitoU.includes(n)).map(n => ({ nome: n, gz: zlib.gzipSync(pezzi[n], { level: 9 }).toString('base64') }));
  for (const t of [nucleoUnico, ...Object.values(pezzi)]) if (/<!--|<\/script/i.test(t)) { console.error('ERRORE: «<!--» o «</script» nel codice del file unico'); process.exit(1); }

  const kb = n => Math.round(n / 1024);
  const peso = (F, L) => kb(L.reduce((s, n) => s + Buffer.byteLength(F[n]), 0));
  const manifesto = {
    sito: { ingresso, mappa, subito, sottofondo, strumenti, file: Object.keys(sito.file) },
    unico: { nucleo: 'nucleo.js', blocchi: blocchi.map(b => b.nome) },
    misure: { moduli_rimandati: rimandati.length, nucleo_sito_kb: peso(sito.file, subito), file_sito: Object.keys(sito.file).length, nucleo_unico_kb: kb(Buffer.byteLength(nucleoUnico)) },
  };
  fs.writeFileSync(path.join(OUT, 'unico', 'nucleo.js'), nucleoUnico);
  fs.writeFileSync(path.join(OUT, 'unico', 'blocchi.json'), JSON.stringify(blocchi));
  fs.writeFileSync(path.join(OUT, 'manifesto.json'), JSON.stringify(manifesto, null, 1));
  console.log(`  moduli: nucleo ${nucleo.size} file, ${rimandati.length} rimandati; sito ${Object.keys(sito.file).length} file (avvio ${manifesto.misure.nucleo_sito_kb} KB); file unico: nucleo ${manifesto.misure.nucleo_unico_kb} KB + ${blocchi.length} blocchi compressi (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
})().catch(e => { console.error('ERRORE: ' + (e.message || e)); process.exit(1); });

// il caricatore del file unico: pezzi registrati con def(nome, funzione); richiedi(nome) li esegue una volta sola (come
// require); importa(nome) prima decomprime ed esegue i blocchi che mancano (il pezzo e quelli che importa), poi lo richiede
const CARICATORE = `var __f360 = (function () {
  var defs = {}, fatti = {}, dip = __DIP__, attese = {}, via = [], tv;
  // i blocchi eseguiti si tolgono tutti insieme, dopo una pausa: togliere un nodo dalla pagina fa ricalcolare lo stile (regole con :has())
  function togli(L) { via.push.apply(via, L); clearTimeout(tv); tv = setTimeout(function () { var x = via; via = []; x.forEach(function (e) { e.remove(); }); }, 1500); }
  function nome(n) { return String(n).replace(/^\\.\\//, ''); }
  function richiedi(n) {
    n = nome(n); var m = fatti[n]; if (m) return m.exports;
    if (!defs[n]) throw new Error('Componente mancante: ' + n);
    m = fatti[n] = { exports: {} }; defs[n].call(m.exports, m, m.exports, richiedi); return m.exports;
  }
  function pezzi(el) { return el.dataset.parts ? [].slice.call(document.querySelectorAll('script[type="text/x-officina-part"][data-of="' + el.dataset.pname + '"]')) : []; }
  function testo(el) {
    var t = el.textContent;   // i blocchi grandi sono in pezzi (build.py, a_pezzi): il primo e i successivi, nell'ordine
    pezzi(el).forEach(function (x) { t += x.textContent; });
    var bin = atob(t.trim()), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    if (typeof DecompressionStream !== 'undefined') return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    return Promise.resolve(new TextDecoder().decode(pako.ungzip(u)));
  }
  function prepara(n) {
    n = nome(n); if (defs[n]) return Promise.resolve();
    return attese[n] || (attese[n] = Promise.all((dip[n] || []).map(prepara)).then(function () {
      if (defs[n]) return;
      var el = document.querySelector('script[type="text/x-file360-mod"][data-mod="' + n + '"]');
      if (!el) throw new Error('Componente mancante: ' + n);
      return testo(el).then(function (t) { var s = document.createElement('script'); s.textContent = t; document.head.append(s); s.remove(); togli([el].concat(pezzi(el))); });
    }).catch(function (e) { delete attese[n]; throw e; }));
  }
  return { def: function (n, f) { defs[n] = f; }, richiedi: richiedi, importa: function (n) { return prepara(n).then(function () { return richiedi(n); }); } };
})();
`;
