#!/usr/bin/env node
// Moduli ES (fase 2 della roadmap, passo 2.5): scrive e tiene aggiornati gli import e gli export dei file di src/ a partire
// dai nomi che ogni file usa e definisce, e controlla che l'ordine in cui i moduli si eseguono vada bene.
//
//   node tools/build/moduli-es.js             controlla: import mancanti o in più, export mancanti, ordine; esce con 1 se qualcosa non va
//   node tools/build/moduli-es.js --scrivi    riscrive in ogni file le righe di import verso altri file di src/ e aggiunge gli «export» che servono
//
// Regole che il controllo fa rispettare:
// - nucleo e moduli rimandati: il nucleo è ciò che src/main.js importa (e ciò che quei file importano). Un file del nucleo che
//   importasse un modulo rimandato lo porterebbe nell'avvio: per quei nomi si usa carica('X') o Moduli.X (vedi src/app/avvio.js).
// - nomi usati mentre il file si carica (fuori da ogni funzione, o in una funzione chiamata subito): il file che li definisce deve
//   essersi già eseguito. Per il nucleo si simula l'ordine reale dei moduli ES (in profondità, nell'ordine degli import); per i moduli
//   rimandati il file che definisce il nome non deve dipendere, nemmeno indirettamente, da chi lo usa.
// - ogni nome preso da un altro file ha un solo candidato: prima la famiglia del file (un modulo diviso e le sue parti,
//   passo 2.9), poi i moduli che non sono parti. Così i nomi privati di moduli diversi possono coincidere (latin1, hex…)
//   ma un uso ambiguo ferma il controllo. I nomi chiesti per nome (carica('X'), Moduli.X, file360.X) sono unici.
'use strict';
const fs = require('fs'), path = require('path');
const NM = path.join(__dirname, '..', '..', 'node_modules');
const espree = require(path.join(NM, 'espree')), escope = require(path.join(NM, 'eslint-scope'));

const ROOT = path.join(__dirname, '..', '..'), SRC = path.join(ROOT, 'src'), MAIN = 'main.js';
const SCRIVI = process.argv.includes('--scrivi');
const { formattaTesto } = require('./formatta.js');
const OPZ = { ecmaVersion: 2024, range: true, loc: true };

// i file del programma (tools/build/elenco.js: src e le sue cartelle, tranne vendor, dati, cartella e windows)
const elenco = () => require('./elenco.js').fileDelProgramma();
const relativo = (da, a) => { let r = path.relative(path.dirname(path.join(SRC, da)), path.join(SRC, a)).split(path.sep).join('/'); return r.startsWith('.') ? r : './' + r; };
const risolvi = (da, spec) => path.relative(SRC, path.resolve(path.dirname(path.join(SRC, da)), spec)).split(path.sep).join('/');

function parse(testo) {
  const sourceType = /^\s*(import|export)\s/m.test(testo) ? 'module' : 'script';
  const ast = espree.parse(testo, { ...OPZ, sourceType });
  return { ast, sourceType, sm: escope.analyze(ast, { ecmaVersion: 2024, sourceType }) };
}
// genitori dei nodi (per riconoscere le funzioni chiamate subito)
function genitori(ast) {
  const P = new Map();
  (function giu(n, p) {
    if (!n || typeof n.type !== 'string') return; P.set(n, p);
    for (const k in n) { if (k === 'range' || k === 'loc') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(x => giu(x, n)); else if (v && typeof v.type === 'string') giu(v, n); }
  })(ast, null);
  return P;
}

const files = elenco(), info = new Map();
for (const f of files) {
  const testo = fs.readFileSync(path.join(SRC, f), 'utf8');
  let { ast, sourceType, sm } = parse(testo);
  // gli import verso altri file di src/ si ricalcolano: si analizza il testo senza
  // anche gli import verso un file di src che non c'è più (spostato o diviso): si tolgono e si ricalcolano
  const nostro = r => files.includes(r) || (r.endsWith('.js') && !r.startsWith('vendor/') && !fs.existsSync(path.join(SRC, r)));
  const nostri = ast.body.filter(n => n.type === 'ImportDeclaration' && /^\.\.?\//.test(n.source.value) && nostro(risolvi(f, n.source.value)));
  let senza = testo;
  for (const n of [...nostri].reverse()) senza = senza.slice(0, n.range[0]) + senza.slice(n.range[1]).replace(/^[ \t]*\r?\n/, '');
  if (nostri.length) ({ ast, sourceType, sm } = parse(senza));
  const top = sourceType === 'module' ? sm.globalScope.childScopes[0] : sm.globalScope;
  const definiti = new Map();   // nome → nodo della dichiarazione di primo livello
  for (const v of top.variables) {
    const d = v.defs[0]; if (!d || d.type === 'ImportBinding') continue;
    let decl = d.type === 'Variable' ? d.parent : d.node;
    definiti.set(v.name, decl);
  }
  // funzioni eseguite mentre il file si carica: chiamate subito (IIFE) e funzioni del file chiamate da codice di primo livello
  const P = genitori(ast), subito = new Set();
  // subito anche i callback che i metodi degli array (e new Promise, Array.from) eseguono prima di tornare
  const SINCRONI = /^(filter|map|flatMap|forEach|some|every|find|findIndex|findLast|findLastIndex|reduce|reduceRight|sort|toSorted|from)$/;
  const isIIFE = fn => {
    const p = P.get(fn); if (!p || (p.type !== 'CallExpression' && p.type !== 'NewExpression')) return false;
    if (p.callee === fn) return true;
    if (!p.arguments.includes(fn)) return false;
    if (p.type === 'NewExpression') return p.callee.type === 'Identifier' && p.callee.name === 'Promise';
    return p.callee.type === 'MemberExpression' && !p.callee.computed && SINCRONI.test(p.callee.property.name);
  };
  const alCaricamento = s => { for (; s && s !== top && s.type !== 'global'; s = s.upper) { if (s.type === 'function' && !(isIIFE(s.block) || subito.has(s.block))) return false; if (s.type === 'class-field-initializer') return false; } return true; };
  for (let cambia = true; cambia;) {
    cambia = false;
    for (const s of sm.scopes) for (const r of s.references) {
      if (!alCaricamento(r.from)) continue;
      const p = P.get(r.identifier); if (!p) continue;
      const d = r.resolved && r.resolved.defs[0]; if (!d || r.resolved.scope !== top) continue;
      // f() o new F(): il corpo di f gira subito
      if ((p.type === 'CallExpression' || p.type === 'NewExpression') && p.callee === r.identifier) {
        const fn = d.type === 'FunctionName' ? d.node : d.type === 'Variable' && d.node.init && /Function/.test(d.node.init.type) ? d.node.init : null;
        if (fn && !subito.has(fn)) { subito.add(fn); cambia = true; }
      }
      // X.metodo() come istruzione di primo livello (Intro.start(), Cloud.init()…): per prudenza ogni sua funzione conta come eseguita subito
      const pp = P.get(p);
      if (p.type === 'MemberExpression' && p.object === r.identifier && pp && pp.type === 'CallExpression' && pp.callee === p && P.get(pp)?.type === 'ExpressionStatement' && P.get(P.get(pp)) === ast && d.type === 'Variable' && d.node.init) {
        (function tutte(n) {
          if (!n || typeof n.type !== 'string') return;
          if (/Function/.test(n.type) && !subito.has(n)) { subito.add(n); cambia = true; }
          for (const k in n) { if (k === 'range' || k === 'loc') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(tutte); else if (v && typeof v.type === 'string') tutte(v); }
        })(d.node.init);
      }
    }
  }
  const usati = new Map();   // nome libero → { alCaricamento: [righe] }
  for (const r of (sourceType === 'module' ? top.through : sm.globalScope.through)) {
    const n = r.identifier.name, x = usati.get(n) || { righe: [] };
    if (alCaricamento(r.from)) x.righe.push(r.identifier.loc.start.line);
    usati.set(n, x);
  }
  const esportati = new Set();
  for (const n of ast.body) if (n.type === 'ExportNamedDeclaration' && n.declaration) {
    const d = n.declaration; if (d.id) esportati.add(d.id.name); else for (const x of d.declarations || []) for (const id of idsDi(x.id)) esportati.add(id);
  } else if (n.type === 'ExportNamedDeclaration') for (const s of n.specifiers) esportati.add(s.local.name);
  const altriImport = ast.body.filter(n => n.type === 'ImportDeclaration').map(n => n.source.value);
  // nomi presi da fuori a cui il file assegna un valore: un import non si riassegna (serve un oggetto di stato)
  const scritti = new Set((sourceType === 'module' ? top.through : sm.globalScope.through).filter(r => r.isWrite()).map(r => r.identifier.name));
  info.set(f, { f, testo: senza, ast, sourceType, definiti, usati, esportati, altriImport, scritti, nostriPrima: nostri.length });
}
function idsDi(p) {
  if (!p) return []; if (p.type === 'Identifier') return [p.name];
  if (p.type === 'ObjectPattern') return p.properties.flatMap(x => idsDi(x.value || x.argument));
  if (p.type === 'ArrayPattern') return p.elements.flatMap(idsDi);
  if (p.type === 'AssignmentPattern') return idsDi(p.left); if (p.type === 'RestElement') return idsDi(p.argument); return [];
}

const problemi = [];
// chi definisce ogni nome
// parti di un modulo diviso (app/modifica/*.js accanto ad app/modifica.js, passo 2.9): la build le mette nel pezzo del
// modulo, quindi le importano solo il modulo e le altre parti della stessa cartella
const parteDi = f => { const m = /^(.+)\/[^/]+\.js$/.exec(f); return m && files.includes(m[1] + '.js') ? m[1] : null; };
const famiglia = f => { const p = parteDi(f); return p ? p : f.replace(/\.js$/, ''); };
const inFamiglia = (f, g) => { const r = famiglia(f); return g === r + '.js' || g.startsWith(r + '/'); };
const defs = new Map();   // nome → file che lo definiscono al primo livello
for (const x of info.values()) for (const n of x.definiti.keys()) (defs.get(n) || defs.set(n, []).get(n)).push(x.f);
const ambigui = new Set();
// il file da cui u prende il nome n (null: nome globale del browser o definito da u stesso)
function chi(u, n) {
  const c = defs.get(n); if (!c || info.get(u)?.definiti.has(n)) return null;
  const fam = c.filter(g => inFamiglia(u, g));
  const L = fam.length ? fam : c.filter(g => !parteDi(g));
  if (L.length > 1 && !ambigui.has(u + n)) { ambigui.add(u + n); problemi.push(`${u} usa ${n}, definito in più file (${L.join(', ')}): un nome diverso, o lo si prende dal modulo giusto`); }
  return L[0] || (c.length ? c[0] : null);
}
// un nome chiesto per nome si cerca fra tutti: un solo file che non sia una parte
const unico = n => { const c = (defs.get(n) || []).filter(g => !parteDi(g)); if (c.length > 1) problemi.push(`${n} è chiesto per nome ma lo definiscono ${c.join(', ')}`); return c[0]; };
// nomi chiesti per nome (carica('X'), Moduli.X, «avvio» del registro degli strumenti) e dalle prove (file360.X): devono essere esportati
const chiesti = new Set();
const leggiTutti = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (/node_modules|fixtures|corpus|vendor/.test(e.name) ? [] : leggiTutti(path.join(d, e.name))) : /\.(js|mjs)$/.test(e.name) ? [path.join(d, e.name)] : []) : [];
for (const p of [...leggiTutti(SRC), ...leggiTutti(path.join(ROOT, 'test'))]) {
  const t = fs.readFileSync(p, 'utf8');
  for (const m of t.matchAll(/\bavvio: '(\w+)'|\b(?:Moduli|file360)\.(\w+)/g)) chiesti.add(m[1] || m[2]);
  for (const m of t.matchAll(/\bcarica(?:\.pronto|\.subito)?\(([^()]*)\)/g)) for (const q of m[1].matchAll(/'(\w+)'/g)) chiesti.add(q[1]);
}
for (const n of [...chiesti]) if (!defs.has(n)) chiesti.delete(n);   // librerie (pdflib…), metodi di carica, proprietà d'altro tipo

// import da scrivere: per ogni file, i nomi presi da altri file
const imp = new Map(), servono = new Map(files.map(f => [f, new Set()]));
for (const x of info.values()) {
  const per = new Map();
  for (const n of x.usati.keys()) { const da = chi(x.f, n); if (!da || da === x.f) continue; (per.get(da) || per.set(da, []).get(da)).push(n); servono.get(da).add(n); }
  imp.set(x.f, per);
}
for (const n of chiesti) { const da = unico(n); if (da) servono.get(da).add(n); }
for (const x of info.values()) for (const n of x.scritti) { const da = chi(x.f, n); if (da) problemi.push(`${x.f} assegna un valore a ${n}, definito in ${da}: un import non si riassegna`); }
for (const [f, per] of imp) for (const da of per.keys()) {
  const p = parteDi(da); if (!p) continue;
  if (f !== p + '.js' && !f.startsWith(p + '/')) problemi.push(`${f} importa ${per.get(da).join(', ')} da ${da}, che è una parte di ${p}.js: si passa dal modulo`);
}

// nucleo: ciò che main.js importa, e ciò che quei file importano
const mainTesto = fs.readFileSync(path.join(SRC, MAIN), 'utf8');
const mainAst = espree.parse(mainTesto, { ...OPZ, sourceType: 'module' });
const mainImport = mainAst.body.filter(n => n.type === 'ImportDeclaration' && /^\.\.?\//.test(n.source.value)).map(n => risolvi(MAIN, n.source.value)).filter(f => info.has(f));
// main.js usa i moduli del nucleo per nome (import * as x; x.registraNucleo(…)): quei nomi vanno esportati
for (const n of mainAst.body) if (n.type === 'ImportDeclaration' && n.specifiers[0]?.type === 'ImportNamespaceSpecifier') {
  const f = risolvi(MAIN, n.source.value), ns = n.specifiers[0].local.name;
  for (const m of mainTesto.replace(/^import .*$/gm, '').replace(/^\s*\/\/.*$/gm, '').matchAll(new RegExp('\\b' + ns + '\\.(\\w+)', 'g'))) if (info.get(f)?.definiti.has(m[1])) servono.get(f).add(m[1]); else problemi.push(`main.js usa ${ns}.${m[1]}, che ${f} non definisce`);
}
const ordineImport = f => [...new Set([...imp.get(f).keys()].sort((a, b) => files.indexOf(a) - files.indexOf(b)))];
const nucleo = new Set(), ordine = [], stato = new Map();
const visita = f => { if (stato.has(f)) return; stato.set(f, 1); nucleo.add(f); for (const d of ordineImport(f)) visita(d); stato.set(f, 2); ordine.push(f); };
for (const f of mainImport) visita(f);
const dichiarato = new Set(mainImport);
for (const f of nucleo) if (!dichiarato.has(f) && !(parteDi(f) && dichiarato.has(parteDi(f) + '.js'))) {
  const chiPrende = [...nucleo].filter(g => imp.get(g).has(f)).map(g => `${g} (${imp.get(g).get(f).join(', ')})`);
  problemi.push(`${f} non è nel nucleo ma lo importa ${chiPrende.join('; ')}: usare carica() o Moduli`);
}
// ordine: nomi usati al caricamento
const raggiunge = (da, a, visti = new Set()) => { if (da === a) return true; if (visti.has(da)) return false; visti.add(da); return [...imp.get(da).keys()].some(d => raggiunge(d, a, visti)); };
const usiAlCaricamento = [];
for (const x of info.values()) for (const [n, u] of x.usati) {
  const da = chi(x.f, n); if (!da || da === x.f || !u.righe.length) continue;
  usiAlCaricamento.push(`${x.f}:${u.righe.slice(0, 4).join(',')} usa ${n} (di ${da})`);
  if (nucleo.has(x.f) && nucleo.has(da)) { if (ordine.indexOf(da) > ordine.indexOf(x.f)) problemi.push(`ordine: ${x.f} usa ${n} mentre si carica, ma ${da} si esegue dopo`); }
  else if (!nucleo.has(da) && !nucleo.has(x.f)) {
    // moduli rimandati: l'ordine reale dei moduli ES a partire da ogni ingresso possibile (un modulo che carica() chiede;
    // le parti si entrano solo dal loro modulo). Chi definisce il nome deve eseguirsi prima di chi lo usa
    for (const [e, pos] of ordiniRimandati()) if (pos.has(x.f) && pos.has(da) && pos.get(da) > pos.get(x.f)) { problemi.push(`ordine: ${x.f} usa ${n} mentre si carica, ma entrando da ${e} ${da} si esegue dopo`); break; }
  } else if (!nucleo.has(da) && raggiunge(da, x.f)) problemi.push(`ordine: ${x.f} usa ${n} mentre si carica, ma ${da} dipende da ${x.f}`);
}
function ordiniRimandati() {
  if (ordiniRimandati.m) return ordiniRimandati.m;
  const m = new Map();
  for (const e of files) {
    if (nucleo.has(e) || parteDi(e)) continue;
    const pos = new Map(), visti = new Set();
    const visita = f => { if (visti.has(f)) return; visti.add(f); for (const d of ordineImport(f)) if (!nucleo.has(d)) visita(d); pos.set(f, pos.size); };
    visita(e); m.set(e, pos);
  }
  return (ordiniRimandati.m = m);
}

// scrittura (async: i file riscritti passano da Prettier, come tutto src; vedi tools/build/formatta.js)
(async () => {
let scritti = 0;
const daScrivere = [];
for (const x of info.values()) {
  const per = imp.get(x.f);
  const righe = ordineImport(x.f).map(da => `import { ${per.get(da).sort().join(', ')} } from '${relativo(x.f, da)}';`);
  let t = x.testo;
  // export che mancano: davanti alla dichiarazione
  const mancano = [...servono.get(x.f)].filter(n => !x.esportati.has(n));
  const nodi = [...new Set(mancano.map(n => x.definiti.get(n)))].filter(Boolean).sort((a, b) => b.range[0] - a.range[0]);
  for (const d of nodi) {
    if (!/^(VariableDeclaration|FunctionDeclaration|ClassDeclaration)$/.test(d.type)) { problemi.push(`${x.f}: non so esportare ${d.type}`); continue; }
    t = t.slice(0, d.range[0]) + 'export ' + t.slice(d.range[0]);
  }
  t = t.replace(/^'use strict';\r?\n/, '');
  // le righe di import in cima, prima di tutto il resto
  let nuovo = (righe.length ? righe.join('\n') + '\n' : '') + t;
  try { nuovo = await formattaTesto(nuovo, path.join(SRC, x.f)); } catch (e) { problemi.push(`${x.f}: Prettier non lo legge (${e.message.split('\n')[0]})`); continue; }
  const vecchio = fs.readFileSync(path.join(SRC, x.f), 'utf8');
  if (nuovo !== vecchio) daScrivere.push([x.f, nuovo]);
}
if (SCRIVI) for (const [f, t] of daScrivere) {
  try { espree.parse(t, { ...OPZ, sourceType: 'module' }); } catch (e) { problemi.push(`${f}: dopo la riscrittura non è un modulo valido (${e.message} alla riga ${e.lineNumber})`); continue; }
  fs.writeFileSync(path.join(SRC, f), t); scritti++;
}

const nNucleo = nucleo.size, legami = [...imp.values()].reduce((s, m) => s + m.size, 0);
console.log(`file ${files.length}: nucleo ${nNucleo}, rimandati ${files.length - nNucleo}; legami tra file ${legami}; nomi esportati ${[...servono.values()].reduce((s, x) => s + x.size, 0)}`);
console.log(`ordine del nucleo: ${ordine.map(f => path.basename(f, '.js').slice(0, 14)).join(' → ')}`);
if (process.argv.includes('--usi')) console.log('usi al caricamento:\n  ' + usiAlCaricamento.join('\n  '));
if (SCRIVI) console.log(`riscritti ${scritti} file`); else if (daScrivere.length) problemi.push(`${daScrivere.length} file con import o export da aggiornare (node tools/build/moduli-es.js --scrivi): ${daScrivere.slice(0, 6).map(x => x[0]).join(', ')}${daScrivere.length > 6 ? '…' : ''}`);
if (problemi.length) { console.log(`\n${problemi.length} problemi:\n  ` + problemi.join('\n  ')); process.exit(1); }
console.log('moduli in ordine');
})().catch(e => { console.error(e); process.exit(1); });
