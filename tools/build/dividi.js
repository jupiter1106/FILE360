#!/usr/bin/env node
/* Passo 2.9 della roadmap: le grandi dichiarazioni diventano codice di primo livello che si può dividere in file.

     node tools/build/dividi.js sciogli <file> [vecchio=nuovo …]
         Un modulo scritto come funzione eseguita subito (export const X = (() => { …; return { … }; })();, oppure
         pigro(() => { … }) quando aspettava pdf-lib) diventa codice di primo livello del file:
         export const X = { … }; in fondo. Poi le sue funzioni si spostano in altri file con tools/build/sposta.js.
         I nomi interni diventano nomi del modulo: se uno coincide con un nome che il file importa o con un nome globale
         del browser usato altrove (che moduli-es.js trasformerebbe in un import), lo strumento si ferma e chiede un nome
         nuovo (vecchio=nuovo). Un nome uguale a quello di un altro modulo va bene: moduli-es.js ferma gli usi ambigui. In pigro(), la destrutturazione iniziale di una libreria
         (const { PDFName, … } = PDFLib) diventa PDFLib.PDFName nei punti d'uso: la libreria si legge quando serve.

     node tools/build/dividi.js prova <file> [rev]
         La prova, indipendente dalla trasformazione: rifà al contrario sul file nuovo (nomi rinominati riportati,
         PDFLib.X → X) e confronta l'albero sintattico con quello della revisione (HEAD se non indicata), istruzione per
         istruzione; import ed export sono solo collegamenti e non contano.

     node tools/build/dividi.js parti <file> <piano.json>
         Divide il file per sezioni. Il piano è [{file, titolo, righe: [[da, a], …]}, …]: le istruzioni di primo livello
         che cominciano negli intervalli vanno nel file indicato (una cartella col nome del modulo: app/x.js → app/x/*.js),
         con i commenti che le precedono. Un estremo può essere un testo: la riga in cui compare la prima volta (come
         fine, la riga prima). Le parti non sono punti d'ingresso: la build le mette nel pezzo del loro modulo. Gli import
         li scrive poi moduli-es.js --scrivi; la prova è ast-uguale.js --spostamenti (stesse istruzioni, file diversi).

     node tools/build/dividi.js stato <file> <nome> variabile …
         Le let di primo livello che parti diverse riassegnerebbero (un import non si riassegna) diventano campi di un
         oggetto del modulo: const nome = { x: valore iniziale, … }; e ogni x diventa nome.x. Solo valori iniziali inerti;
         la prova rifà al contrario e confronta l'albero sintattico con quello di prima.

   Condizioni controllate prima di sciogliere: un solo return, l'ultimo; nessun this o arguments della funzione;
   nessun uso della libreria destrutturata mentre il modulo si carica. */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), SRC = path.join(ROOT, 'src'), NM = path.join(ROOT, 'node_modules');
const espree = require(path.join(NM, 'espree')), escope = require(path.join(NM, 'eslint-scope'));
const { formattaTesto } = require('./formatta.js');
const OPZ = { ecmaVersion: 2024, sourceType: 'module', range: true, loc: true, comment: true };
const parse = t => espree.parse(t, OPZ);
const analizza = ast => escope.analyze(ast, { ecmaVersion: 2024, sourceType: 'module' });
const esci = m => { console.error('ERRORE: ' + m); process.exit(1); };

function figli(n, f) {
  for (const k in n) { if (k === 'range' || k === 'loc' || k === 'parent') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(x => x && typeof x.type === 'string' && f(x)); else if (v && typeof v.type === 'string') f(v); }
}
function genitori(ast) { const P = new Map(); (function g(n, p) { P.set(n, p); figli(n, x => g(x, n)); })(ast, null); return P; }
const nomiDi = n => {
  const d = n.type === 'ExportNamedDeclaration' ? n.declaration : n; if (!d) return [];
  if (d.id) return [d.id.name];
  const ids = p => !p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? p.properties.flatMap(x => ids(x.value || x.argument)) : p.type === 'ArrayPattern' ? p.elements.flatMap(ids) : p.type === 'AssignmentPattern' ? ids(p.left) : p.type === 'RestElement' ? ids(p.argument) : [];
  return d.declarations ? d.declarations.flatMap(x => ids(x.id)) : [];
};

// la dichiarazione da sciogliere: [export] const X = (() => {…})() | (function(){…})() | pigro(() => {…})
function trova(ast) {
  for (const s of ast.body) {
    const d = s.type === 'ExportNamedDeclaration' ? s.declaration : s;
    if (!d || d.type !== 'VariableDeclaration' || d.declarations.length !== 1) continue;
    const x = d.declarations[0], i = x.init; if (!i || i.type !== 'CallExpression') continue;
    let fn = null, pigro = false;
    if (/^(Arrow)?FunctionExpression$/.test(i.callee.type) && !i.arguments.length && !i.callee.params.length) fn = i.callee;
    else if (i.callee.type === 'Identifier' && i.callee.name === 'pigro' && i.arguments.length === 1 && /^(Arrow)?FunctionExpression$/.test(i.arguments[0].type)) { fn = i.arguments[0]; pigro = true; }
    if (!fn || fn.body.type !== 'BlockStatement' || fn.async || fn.generator) continue;
    if (s.loc.end.line - s.loc.start.line < 300) continue;
    return { s, d, nome: x.id.name, fn, pigro, esportato: s.type === 'ExportNamedDeclaration' };
  }
  return null;
}

// nomi di primo livello di tutti gli altri file e nomi liberi (globali) che usano
function nomiAltrove(escluso) {
  const definiti = new Map(), liberi = new Map();
  for (const f of require('./elenco.js').fileDelProgramma()) {
    if (f === escluso) continue;
    const ast = parse(fs.readFileSync(path.join(SRC, f), 'utf8')), sm = analizza(ast);
    for (const n of ast.body) for (const x of nomiDi(n)) definiti.set(x, f);
    for (const r of sm.globalScope.childScopes[0].through) if (!liberi.has(r.identifier.name)) liberi.set(r.identifier.name, f);
  }
  return { definiti, liberi };
}

function sciogli(file, rinomine) {
  const p = path.join(SRC, file), testo = fs.readFileSync(p, 'utf8'), ast = parse(testo), sm = analizza(ast), P = genitori(ast);
  const T = trova(ast); if (!T) esci(`in ${file} non c'è un modulo scritto come funzione eseguita subito`);
  const { s, nome, fn, pigro, esportato } = T, corpo = fn.body.body, ultimo = corpo[corpo.length - 1];
  if (!ultimo || ultimo.type !== 'ReturnStatement' || !ultimo.argument) esci('l\'ultima istruzione non è return { … }');
  // un solo return al livello della funzione; niente this/arguments suoi
  (function g(n) {
    if (n !== fn && /Function/.test(n.type) && n.type !== 'ArrowFunctionExpression') return;   // hanno this/arguments propri
    if (n !== fn && /Function/.test(n.type)) { g(n.body); return; }
    if (n.type === 'ReturnStatement' && n !== ultimo && !dentroFunzione(n)) esci(`return in mezzo al modulo (riga ${n.loc.start.line})`);
    if (fn.type === 'FunctionExpression' && (n.type === 'ThisExpression' || (n.type === 'Identifier' && n.name === 'arguments'))) esci(`${n.type === 'ThisExpression' ? 'this' : 'arguments'} della funzione (riga ${n.loc.start.line})`);
    figli(n, g);
  })(fn.body);
  function dentroFunzione(n) { for (let q = P.get(n); q && q !== fn; q = P.get(q)) if (/Function/.test(q.type)) return true; return false; }

  const sc = sm.acquire(fn), vars = sc.variables.filter(v => v.name !== 'arguments' && v.defs.length);
  // collisioni
  const { definiti, liberi } = nomiAltrove(file);
  const delFile = new Set(ast.body.filter(n => n !== s).flatMap(n => n.type === 'ImportDeclaration' ? n.specifiers.map(x => x.local.name) : nomiDi(n)));
  const mappa = new Map(rinomine.map(r => r.split('=')));
  const male = [];
  for (const v of vars) {
    const n = mappa.get(v.name) || v.name;
    // un nome uguale a quello di un altro modulo va bene (moduli-es.js ferma gli usi ambigui); non vanno bene un nome
    // globale del browser usato altrove (diventerebbe un import) e un nome che il file usa già fuori dal modulo
    const dove = liberi.has(n) && !definiti.has(n) ? `nome globale usato in ${liberi.get(n)}` : delFile.has(n) ? `già usato da ${file} fuori dal modulo` : null;
    if (dove) male.push(`${v.name}${n !== v.name ? ' → ' + n : ''} (${dove})`);
  }
  for (const [a] of mappa) if (!vars.some(v => v.name === a)) male.push(`${a}: non è un nome del modulo`);
  if (male.length) esci(`nomi da cambiare (vecchio=nuovo):\n  ${male.join('\n  ')}`);

  const modifiche = [];   // [inizio, fine, testo]
  const sost = (id, nuovo) => {
    const q = P.get(id);
    if (q && q.type === 'Property' && q.shorthand && q.value === id) modifiche.push([id.range[0], id.range[1], `${id.name}: ${nuovo}`]);
    else if (q && q.type === 'Property' && q.shorthand && q.value.type === 'AssignmentPattern' && q.value.left === id) modifiche.push([id.range[0], id.range[1], `${id.name}: ${nuovo}`]);
    else modifiche.push([id.range[0], id.range[1], nuovo]);
  };
  for (const v of vars) { const n = mappa.get(v.name); if (!n) continue; const ids = new Set([...v.defs.map(d => d.name), ...v.references.map(r => r.identifier)]); for (const id of ids) sost(id, n); }

  // pigro: la destrutturazione della libreria all'inizio diventa PDFLib.X nei punti d'uso
  let tolta = null;
  if (pigro) {
    const d0 = corpo[0];
    if (d0 && d0.type === 'VariableDeclaration' && d0.declarations.length === 1 && d0.declarations[0].init?.type === 'Identifier' && d0.declarations[0].id.type === 'ObjectPattern') {
      const lib = d0.declarations[0].init.name;
      for (const pr of d0.declarations[0].id.properties) {
        if (pr.type !== 'Property' || pr.computed || pr.value.type !== 'Identifier') esci('destrutturazione iniziale non semplice');
        const v = vars.find(x => x.name === pr.value.name);
        for (const r of v.references) {
          if (r.init) continue;
          if (r.isWrite()) esci(`${v.name} riassegnato`);
          // usata mentre il modulo si carica? (fuori da ogni funzione del corpo)
          let q = r.from; while (q && q !== sc && q.type !== 'function') q = q.upper;
          if (q === sc) esci(`${v.name} (${lib}) usato mentre il modulo si carica, riga ${r.identifier.loc.start.line}`);
          sost(r.identifier, `${lib}.${pr.key.name}`);
        }
      }
      tolta = d0;
    }
  }
  // il testo: il corpo senza l'ultimo return, poi export const X = …;
  const applica = (a, b) => { let t = testo.slice(a, b); for (const [i, f, x] of [...modifiche].filter(m => m[0] >= a && m[1] <= b).sort((m, n) => n[0] - m[0])) t = t.slice(0, i - a) + x + t.slice(f - a); return t; };
  const inizioCorpo = tolta ? tolta.range[1] : fn.body.range[0] + 1;
  const dentro = applica(inizioCorpo, ultimo.range[0]).replace(/^[ \t]*;?\n/, '');
  const api = applica(ultimo.argument.range[0], ultimo.argument.range[1]);
  // commento subito dopo il return finale (raro) si perde: si ferma
  if (/\S/.test(testo.slice(ultimo.range[1], fn.body.range[1] - 1).replace(/^\s*;/, ''))) esci('testo dopo il return finale');
  const nuovo = testo.slice(0, s.range[0]) + dentro.replace(/\s*$/, '\n\n') + `${esportato ? 'export ' : ''}const ${nome} = ${api};` + testo.slice(s.range[1]).replace(/^;/, '');
  return { nuovo, nome, mappa, lib: tolta ? { nome: tolta.declarations[0].init.name, chiavi: tolta.declarations[0].id.properties.map(x => [x.key.name, x.value.name]) } : null };
}

// ---------- parti ----------
// piano: [{ file: 'app/modifica/testo.js', titolo: '…', righe: [[120, 480], …] }, …]: le istruzioni di primo livello
// che cominciano dentro uno degli intervalli (estremi compresi) vanno nella parte, con i commenti che le precedono
// (anche il titolo della sezione), nello stesso ordine.
// Gli import li scrive poi moduli-es.js --scrivi; la prova è ast-uguale.js --spostamenti.
function parti(file, piano) {
  const p = path.join(SRC, file), testo = fs.readFileSync(p, 'utf8'), ast = parse(testo);
  const base = file.replace(/\.js$/, '') + '/';
  // un estremo può essere un testo: la riga in cui compare la prima volta (come fine: la riga prima)
  const righe = testo.split('\n');
  const riga = (v, fine) => { if (typeof v === 'number') return v; const i = righe.findIndex(r => r.includes(v)); if (i < 0) esci(`«${v}» non è in ${file}`); return fine ? i : i + 1; };
  for (const x of piano) x.righe = x.righe.map(([a, b]) => [riga(a, false), riga(b, true)]);
  const pezzi = new Map(piano.map(x => [x, []]));
  // fine della riga dopo la posizione i, compresi i commenti che cominciano su quella riga (anche se ne occupano altre)
  const fineRiga = i => {
    for (;;) {
      const ac = testo.indexOf('\n', i); const f = ac < 0 ? testo.length : ac + 1;
      const c = ast.comments.find(c => c.range[0] >= i && c.range[0] < f && c.range[1] > f - 1);
      if (!c) return f; i = c.range[1];
    }
  };
  for (const n of ast.body) {
    if (n.type === 'ImportDeclaration') continue;
    const l = n.loc.start.line, x = piano.find(q => q.righe.some(([a, b]) => l >= a && l <= b)); if (!x) continue;
    const da = x.righe.find(([a, b]) => l >= a && l <= b)[0];
    if (!x.file.startsWith(base)) esci(`${x.file} non è nella cartella ${base}`);
    // i commenti fra l'istruzione precedente e questa vanno con lei (anche il titolo della sezione, righe vuote comprese),
    // purché comincino dentro l'intervallo della parte; quelli in coda alla precedente (sulla sua ultima riga) restano suoi
    const k = ast.body.indexOf(n);
    const prima = k > 0 ? fineRiga(ast.body[k - 1].range[1]) : 0;
    let inizio = n.range[0];
    for (const c of ast.comments) if (c.range[0] >= prima && c.range[1] <= n.range[0] && c.loc.start.line >= da) inizio = Math.min(inizio, c.range[0]);
    inizio = Math.max(prima, testo.lastIndexOf('\n', inizio - 1) + 1);
    pezzi.get(x).push([inizio, fineRiga(n.range[1])]);
  }
  let resto = testo;
  const tutti = [...pezzi.values()].flat().sort((a, b) => b[0] - a[0]);
  for (let i = 1; i < tutti.length; i++) if (tutti[i][1] > tutti[i - 1][0]) esci(`pezzi sovrapposti alla riga ${testo.slice(0, tutti[i - 1][0]).split('\n').length}`);
  for (const [i, f] of tutti) resto = resto.slice(0, i) + resto.slice(f);
  const scrivere = [[p, resto.replace(/\n{3,}/g, '\n\n')]];
  for (const [x, L] of pezzi) {
    if (!L.length) esci(`${x.file}: nessuna istruzione nelle righe ${JSON.stringify(x.righe)}`);
    const dest = path.join(SRC, x.file);
    if (fs.existsSync(dest)) esci(`${x.file} esiste già`);
    scrivere.push([dest, `/* ${x.titolo} */\n` + L.map(([i, f]) => testo.slice(i, f)).join('\n')]);
    console.log(`  ${x.file}: ${L.length} istruzioni, ${L.reduce((s, [i, f]) => s + testo.slice(i, f).split('\n').length - 1, 0)} righe`);
  }
  // ogni file dev'essere leggibile prima di scrivere qualcosa
  for (const [d, tt] of scrivere) try { parse(tt); } catch (e) { esci(`${path.relative(SRC, d)} non sarebbe leggibile (${e.message})`); }
  for (const [d, tt] of scrivere) { fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, tt); }
}

// ---------- stato ----------
// variabili di primo livello riassegnate da sezioni diverse → campi di un oggetto di stato del modulo, prima di dividerlo
// (una parte non può riassegnare un nome importato). let x = 0, y = null; → const stato = { x: 0, y: null }; e ogni uso
// x → stato.x. Valori iniziali solo «inerti» (letterali, funzioni, new Map() …): l'oggetto nasce dove stava la prima
// variabile. Si ferma se un nome è esportato o se in qualche punto d'uso «stato» indica altro.
function inerte(n) {
  if (!n) return true;
  switch (n.type) {
    case 'Literal': return true;
    case 'Identifier': return n.name === 'undefined';
    case 'TemplateLiteral': return !n.expressions.length;
    case 'UnaryExpression': return inerte(n.argument);
    case 'ArrayExpression': return n.elements.every(inerte);
    case 'ObjectExpression': return n.properties.every(p => p.type === 'Property' && !p.computed && inerte(p.value));
    case 'ArrowFunctionExpression': case 'FunctionExpression': return true;
    case 'NewExpression': return n.callee.type === 'Identifier' && /^(Map|Set|WeakMap|WeakSet)$/.test(n.callee.name) && !n.arguments.length;
  }
  return false;
}
async function stato(file, nome, nomi) {
  const p = path.join(SRC, file), testo = fs.readFileSync(p, 'utf8'), ast = parse(testo), sm = analizza(ast), P = genitori(ast);
  const mod = sm.globalScope.childScopes[0];
  if (mod.set.has(nome)) esci(`${nome} esiste già in ${file}`);
  const modifiche = [], campi = [];
  const esportati = new Set(ast.body.filter(n => n.type === 'ExportNamedDeclaration').flatMap(n => n.declaration ? nomiDi(n) : n.specifiers.map(s => s.local.name)));
  const togli = new Map();   // dichiarazione → declarator da togliere
  for (const x of nomi) {
    const v = mod.set.get(x); if (!v) esci(`${x} non è un nome di primo livello di ${file}`);
    const d = v.defs[0];
    if (v.defs.length !== 1 || d.type !== 'Variable' || d.parent.kind !== 'let' || d.node.id.type !== 'Identifier') esci(`${x} non è dichiarato con let x = …`);
    if (esportati.has(x)) esci(`${x} è esportato: lo usano altri file`);
    // anche una costante del modulo dichiarata prima della prima variabile (let P = P_GRAY)
    const costantePrima = i => i?.type === 'Identifier' && mod.set.get(i.name)?.defs[0]?.parent?.kind === 'const' && mod.set.get(i.name).defs[0].node.range[1] < Math.min(...nomi.map(n => mod.set.get(n)?.defs[0]?.parent.range[0] ?? Infinity));
    if (!inerte(d.node.init) && !costantePrima(d.node.init)) esci(`${x}: valore iniziale non inerte (${testo.slice(d.node.init.range[0], d.node.init.range[0] + 60)})`);
    if (!ast.body.includes(d.parent) && !(P.get(d.parent)?.type === 'ExportNamedDeclaration')) esci(`${x} non è di primo livello`);
    // commento sulla stessa riga, dopo il declarator
    const riga = d.node.loc.end.line;
    const com = ast.comments.find(c => c.loc.start.line === riga && c.range[0] >= d.node.range[1] && c.type === 'Line');
    campi.push({ x, init: d.node.init ? testo.slice(d.node.init.range[0], d.node.init.range[1]) : 'undefined', com: com ? com.value.trim() : null, d });
    (togli.get(d.parent) || togli.set(d.parent, []).get(d.parent)).push(d.node);
    for (const r of v.references) {
      if (r.init) continue;
      // «stato» deve arrivare al primo livello da ogni punto d'uso
      for (let s = r.from; s && s !== mod; s = s.upper) if (s.set.has(nome)) esci(`riga ${r.identifier.loc.start.line}: ${nome} è un nome locale`);
      const id = r.identifier, q = P.get(id);
      if (q && q.type === 'Property' && q.shorthand && q.value === id) modifiche.push([id.range[0], id.range[1], `${x}: ${nome}.${x}`]);
      else modifiche.push([id.range[0], id.range[1], `${nome}.${x}`]);
    }
  }
  // le dichiarazioni: si tolgono i declarator (con il commento sulla loro riga); l'oggetto nasce al posto della prima
  const prime = [...togli.keys()].sort((a, b) => a.range[0] - b.range[0]);
  const obj = `const ${nome} = {\n${campi.map(c => `  ${c.x}: ${c.init},${c.com ? ' // ' + c.com : ''}`).join('\n')}\n};\n`;
  for (const decl of prime) {
    const via = togli.get(decl), resta = decl.declarations.filter(x => !via.includes(x));
    const stmt = P.get(decl)?.type === 'ExportNamedDeclaration' ? P.get(decl) : decl;
    const inizio = stmt.range[0];
    let fine = stmt.range[1];
    // il commento in coda all'ultima riga dell'istruzione va via con lei se tutte le variabili sono tolte
    const coda = ast.comments.find(c => c.loc.start.line === stmt.loc.end.line && c.range[0] >= fine);
    let nuovo = resta.length ? (stmt !== decl ? 'export ' : '') + `let ${resta.map(x => testo.slice(x.range[0], x.range[1])).join(', ')};` : '';
    // il commento in coda è di una variabile spostata: va via con lei (resta solo se l'istruzione non perde variabili sue)
    if (coda && campi.some(c => c.com === coda.value.trim())) fine = coda.range[1];
    if (decl === prime[0]) nuovo = obj + nuovo;
    modifiche.push([inizio, fine, nuovo]);
  }
  modifiche.sort((a, b) => b[0] - a[0]);
  for (let i = 1; i < modifiche.length; i++) if (modifiche[i][1] > modifiche[i - 1][0]) esci('modifiche sovrapposte');
  let t = testo; for (const [i, f, x] of modifiche) t = t.slice(0, i) + x + t.slice(f);
  t = await formattaTesto(t, p);
  // prova: nel testo nuovo stato.x → x e senza l'oggetto; nel vecchio senza i declarator tolti: stessi alberi
  const na = parse(t);
  const norm = (a, vecchio) => {
    const out = [];
    for (let n of a.body) {
      const d = n.type === 'ExportNamedDeclaration' && n.declaration ? n.declaration : n;
      if (!vecchio && d.type === 'VariableDeclaration' && d.declarations[0]?.id.name === nome) continue;
      if (vecchio && d.type === 'VariableDeclaration') { const ds = d.declarations.filter(x => !(x.id.type === 'Identifier' && nomi.includes(x.id.name))); if (!ds.length) continue; n = JSON.parse(JSON.stringify(n)); (n.declaration || n).declarations = ds; }
      out.push(n);
    }
    return out;
  };
  const sostituisci = n => {
    if (Array.isArray(n)) return n.map(sostituisci);
    if (!n || typeof n !== 'object') return n;
    if (n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === nome && nomi.includes(n.property.name)) return { type: 'Identifier', name: n.property.name };
    const o = {}; for (const k in n) o[k] = ['range', 'loc'].includes(k) ? undefined : sostituisci(n[k]); return o;
  };
  const A = norm(ast, true).map(x => JSON.stringify(pulisci(x))), B = norm(na, false).map(x => JSON.stringify(pulisci(sostituisci(x))));
  if (A.length !== B.length || A.some((x, i) => x !== B[i])) { const i = A.findIndex((x, i) => x !== B[i]); esci(`prova dello stato non superata (istruzione ${i + 1})`); }
  const ini = parse(t).body.find(n => n.type === 'VariableDeclaration' && n.declarations[0].id.name === nome).declarations[0].init.properties;
  for (const c of campi) { const pr = ini.find(q => q.key.name === c.x); if (JSON.stringify(pulisci(pr.value)) !== JSON.stringify(pulisci(c.d.node.init || { type: 'Identifier', name: 'undefined' }))) esci(`prova: valore iniziale di ${c.x} diverso`); }
  fs.writeFileSync(p, t);
  console.log(`${file}: ${nomi.length} variabili nello stato ${nome} (prova superata)`);
}

// ---------- prova ----------
const pulisci = n => {
  if (Array.isArray(n)) return n.map(pulisci);
  if (typeof n === 'bigint') return n.toString() + 'n';
  if (!n || typeof n !== 'object') return n;
  if (n.type === 'Property' && n.shorthand) n = { ...n, shorthand: false };
  const o = {};
  for (const k of Object.keys(n).sort()) {
    if (['start', 'end', 'range', 'loc', 'raw', 'comments', 'tokens', 'parent'].includes(k)) continue;
    if (k === 'regex') { o.regex = { pattern: n.regex.pattern, flags: [...n.regex.flags].sort().join('') }; continue; }
    if (k === 'value' && n.type === 'Literal' && n.regex) continue;
    if (k === 'value' && n.type === 'TemplateElement') { o.value = n.value.cooked; continue; }
    o[k] = pulisci(n[k]);
  }
  return o;
};
// le istruzioni che contano (senza import; export X → X)
const istruzioni = ast => ast.body.filter(n => n.type !== 'ImportDeclaration').map(n => n.type === 'ExportNamedDeclaration' && n.declaration ? n.declaration : n).filter(n => n.type !== 'ExportNamedDeclaration');

function prova(file, rev, info) {
  const vecchio = execFileSync('git', ['show', `${rev}:src/${file}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
  const va = parse(vecchio), T = trova(va); if (!T) esci(`prova: in ${rev}:${file} non c'è il modulo`);
  // atteso: le istruzioni del corpo al posto della dichiarazione, poi const X = <ciò che il return restituiva>
  const corpo = T.fn.body.body.slice(0, -1), ret = T.fn.body.body.at(-1).argument;
  let lib = info?.lib;
  if (T.pigro && !lib && corpo[0]?.type === 'VariableDeclaration' && corpo[0].declarations[0].init?.type === 'Identifier' && corpo[0].declarations[0].id.type === 'ObjectPattern')
    lib = { nome: corpo[0].declarations[0].init.name, chiavi: corpo[0].declarations[0].id.properties.map(x => [x.key.name, x.value.name]) };
  const atteso = [];
  for (const n of istruzioni(va)) {
    if (n !== T.d) { atteso.push(n); continue; }
    atteso.push(...(lib ? corpo.slice(1) : corpo), { type: 'VariableDeclaration', kind: 'const', declarations: [{ type: 'VariableDeclarator', id: T.d.declarations[0].id, init: ret }] });
  }
  // trovato: il file nuovo con le trasformazioni al contrario
  const nuovo = fs.readFileSync(path.join(SRC, file), 'utf8'), na = parse(nuovo);
  const indietro = new Map([...(info?.mappa || new Map())].map(([a, b]) => [b, a]));
  const chiavi = new Map((lib?.chiavi || []).map(([k, v]) => [k, v]));
  (function g(n) {
    figli(n, x => {
      g(x);
      for (const k in n) {
        const v = n[k];
        const sostituisci = y => {
          if (y && y.type === 'MemberExpression' && lib && !y.computed && y.object.type === 'Identifier' && y.object.name === lib.nome && chiavi.has(y.property.name)) return { type: 'Identifier', name: chiavi.get(y.property.name) };
          return y;
        };
        if (Array.isArray(v)) v.forEach((y, i) => { v[i] = sostituisci(y); }); else if (v && typeof v.type === 'string') n[k] = sostituisci(v);
      }
    });
    if (n.type === 'Identifier' && indietro.has(n.name)) n.name = indietro.get(n.name);
  })(na);
  const trovato = istruzioni(na);
  const A = atteso.map(x => JSON.stringify(pulisci(x))), B = trovato.map(x => JSON.stringify(pulisci(x)));
  if (A.length !== B.length) esci(`prova: ${A.length} istruzioni attese, ${B.length} trovate`);
  for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) {
    let k = 0; while (A[i][k] === B[i][k]) k++;
    esci(`prova: istruzione ${i + 1} (riga ${trovato[i].loc?.start.line}) diversa:\n  attesa ${A[i].slice(Math.max(0, k - 80), k + 80)}\n  trovata ${B[i].slice(Math.max(0, k - 80), k + 80)}`);
  }
  console.log(`prova superata: ${file} = ${rev} con il modulo ${T.nome} sciolto (${A.length} istruzioni identiche${indietro.size ? `, ${indietro.size} nomi cambiati` : ''}${lib ? `, ${chiavi.size} nomi di ${lib.nome} letti quando servono` : ''})`);
}

module.exports = { parse, analizza, esci, figli, genitori, nomiDi, pulisci, SRC, ROOT };
if (require.main === module) (async () => {
  const [cmd, file, ...resto] = process.argv.slice(2);
  if (cmd === 'sciogli' && file) {
    const r = sciogli(file, resto);
    const t = await formattaTesto(r.nuovo, path.join(SRC, file));
    fs.writeFileSync(path.join(SRC, file), t);
    console.log(`${file}: modulo ${r.nome} sciolto (${t.split('\n').length} righe)`);
    prova(file, 'HEAD', r);
  } else if (cmd === 'stato' && file) {
    await stato(file, resto[0], resto.slice(1));
  } else if (cmd === 'parti' && file) {
    parti(file, JSON.parse(fs.readFileSync(resto[0], 'utf8')));
  } else if (cmd === 'prova' && file) {
    const rin = resto.filter(x => x.includes('=')), rev = resto.find(x => !x.includes('=')) || 'HEAD';
    prova(file, rev, { mappa: new Map(rin.map(x => x.split('='))) });
  } else { console.error('uso: node tools/build/dividi.js sciogli <file> [vecchio=nuovo …] | prova <file> [rev] [vecchio=nuovo …] | parti <file> <piano.json> | stato <file> <nome> variabile …  (chiusure: tools/build/chiusura.js)'); process.exit(2); }
})().catch(e => { console.error(e); process.exit(1); });
