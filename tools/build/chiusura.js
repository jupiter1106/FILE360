#!/usr/bin/env node
/* Passo 2.9 (c) della roadmap: le grandi chiusure chiamate a ogni apertura di uno strumento (startEdit, startForms …)
   si dividono in file senza cambiare come si comportano.

     node tools/build/chiusura.js dividi <file> <funzione> <stato> <piano.json>
         Le funzioni dichiarate al primo livello della chiusura (function f(){…} e const g = () => {…}) che cominciano
         nelle righe di una parte vanno in quel file, dentro una «fabbrica» export function fab(stato) { …; Object.assign(
         stato, { f, g }); } che la chiusura chiama all'inizio di ogni apertura: ogni apertura ha di nuovo le sue funzioni,
         come prima. Tutto il resto (le istruzioni eseguite, le variabili) resta nella chiusura, nello stesso ordine.
         I nomi usati da un file diverso da quello in cui sono dichiarati passano per l'oggetto «stato» (ed.x):
           - le funzioni di una parte: Object.assign alla fine della fabbrica;
           - le costanti, i parametri e le funzioni della chiusura: ed.x = x subito dopo la dichiarazione (in cima per
             parametri e funzioni, che esistono da subito);
           - le variabili riassegnate: diventano ed.x ovunque, e let x = v diventa ed.x = v nello stesso punto.
         L'oggetto nasce da un letterale con tutti i campi (file <stato>.js della cartella): così V8 lo tiene in modalità
         veloce (aggiunti uno alla volta, centinaia di campi lo porterebbero in modalità dizionario, 8 volte più lenta).
         Piano: { "stato": { "file": "app/modifica/stato.js", "nome": "statoModifica", "titolo": "…" },
                  "parti": [{ "file": "app/modifica/lettura.js", "nome": "modificaLettura", "titolo": "…", "righe": [[a, b], …] }] }
         (un estremo può essere un testo: la riga in cui compare la prima volta; come fine, la riga prima).
         Si ferma se: una funzione spostata usa this, arguments, new.target o super della chiusura (frecce) o il proprio
         this (chiamata come ed.f); un nome condiviso è dichiarato più volte, dentro un blocco o con un'altra forma;
         una variabile riassegnata condivisa è un parametro o una destrutturazione.

     node tools/build/chiusura.js prova <file> <funzione> <stato> [rev]
         La prova, indipendente dalla trasformazione: nel codice nuovo si tolgono le righe di collegamento (lo stato, le
         chiamate alle fabbriche, ed.x = x, Object.assign), ed.x torna x, ed.x = v torna let x = v; poi le istruzioni della
         chiusura (in ordine) e le funzioni spostate (in qualunque ordine: si dichiarano prima di tutto) devono avere lo
         stesso albero sintattico della revisione (HEAD se non indicata), con in più, per ogni nome usato, dove si
         risolve: nella chiusura (o nella fabbrica), in un ambito interno, o fuori (modulo, import, globale). */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { parse, analizza, esci, figli, genitori, nomiDi, pulisci, SRC, ROOT } = require('./dividi.js');
const { formattaTesto } = require('./formatta.js');

function trovaF(ast, nome) {
  for (const s of ast.body) {
    const d = s.type === 'ExportNamedDeclaration' ? s.declaration : s;
    if (!d) continue;
    if (d.type === 'FunctionDeclaration' && d.id?.name === nome) return d;
    if (d.type === 'VariableDeclaration') for (const x of d.declarations) if (x.id.type === 'Identifier' && x.id.name === nome && /^(Arrow)?FunctionExpression$/.test(x.init?.type || '')) return x.init;
  }
  return null;
}
const movibile = s => s.type === 'FunctionDeclaration' || (s.type === 'VariableDeclaration' && s.kind === 'const' && s.declarations.every(d => d.id.type === 'Identifier' && /^(Arrow)?FunctionExpression$/.test(d.init?.type || '')));
const nomiPattern = p => !p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? p.properties.flatMap(x => nomiPattern(x.value || x.argument)) : p.type === 'ArrayPattern' ? p.elements.flatMap(nomiPattern) : p.type === 'AssignmentPattern' ? nomiPattern(p.left) : p.type === 'RestElement' ? nomiPattern(p.argument) : [];
// this / super / new.target fuori dalle funzioni che ne hanno di propri
function usaThis(n) {
  let t = null;
  (function g(x) {
    if (t) return;
    if (x.type === 'ThisExpression' || x.type === 'Super' || (x.type === 'MetaProperty' && x.meta.name === 'new')) { t = x; return; }
    if (/^(FunctionDeclaration|FunctionExpression|ClassDeclaration|ClassExpression)$/.test(x.type)) return;
    figli(x, g);
  })(n);
  return t;
}
const usaThisProprio = fn => fn.params.map(usaThis).find(Boolean) || usaThis(fn.body);

async function dividi(file, nomeF, ed, piano) {
  const p = path.join(SRC, file), testo = fs.readFileSync(p, 'utf8'), ast = parse(testo), sm = analizza(ast), P = genitori(ast);
  const F = trovaF(ast, nomeF);
  if (!F || F.body.type !== 'BlockStatement') esci(`${nomeF} non è una funzione di primo livello di ${file}`);
  const fsc = sm.acquire(F), corpo = F.body.body, base = file.replace(/\.js$/, '') + '/';
  for (const x of [piano.stato, ...piano.parti]) if (!x.file.startsWith(base) || fs.existsSync(path.join(SRC, x.file))) esci(`${x.file}: deve stare in ${base} e non esistere`);
  // nomi nuovi liberi
  if (sm.scopes.some(s => s.set.has(ed)) || sm.globalScope.through.some(r => r.identifier.name === ed)) esci(`il nome ${ed} è già usato in ${file}`);
  const cartella = path.join(SRC, base.slice(0, -1));
  const famiglia = [file, ...(fs.existsSync(cartella) ? fs.readdirSync(cartella).filter(f => f.endsWith('.js')).map(f => base + f) : [])];
  const giaUsati = new Set(famiglia.flatMap(f => parse(fs.readFileSync(path.join(SRC, f), 'utf8')).body.flatMap(n => n.type === 'ImportDeclaration' ? n.specifiers.map(x => x.local.name) : nomiDi(n))));
  for (const n of [piano.stato.nome, ...piano.parti.map(x => x.nome)]) if (giaUsati.has(n) || sm.globalScope.through.some(r => r.identifier.name === n)) esci(`il nome ${n} è già usato`);

  // righe del piano
  const righe = testo.split('\n');
  const riga = (v, fine) => { if (typeof v === 'number') return v; const i = righe.findIndex(r => r.includes(v)); if (i < 0) esci(`«${v}» non è in ${file}`); return fine ? i : i + 1; };
  for (const x of piano.parti) x.righe = x.righe.map(([a, b]) => [riga(a, false), riga(b, true)]);
  const parteDi = new Map(), fermi = [];
  for (const s of corpo) {
    const l = s.loc.start.line, x = piano.parti.find(q => q.righe.some(([a, b]) => l >= a && l <= b));
    if (!x) continue;
    if (movibile(s)) parteDi.set(s, x); else fermi.push(s);
  }
  const spostate = [...parteDi.keys()];
  const dove = n => { for (const s of spostate) if (s.range[0] <= n.range[0] && n.range[1] <= s.range[1]) return parteDi.get(s); return null; };

  // nomi condivisi
  const mods = [];   // [inizio, fine, testo] sugli identificatori
  const sost = (id, nuovo) => {
    const q = P.get(id);
    if (q && q.type === 'Property' && q.shorthand && (q.value === id || (q.value.type === 'AssignmentPattern' && q.value.left === id))) mods.push([id.range[0], id.range[1], `${id.name}: ${nuovo}`]);
    else mods.push([id.range[0], id.range[1], nuovo]);
  };
  const esporta = new Map(piano.parti.map(x => [x, []])), inCima = [], dopo = new Map(), riass = new Set(), campi = [];
  const riga1 = n => n.loc.start.line;
  for (const v of fsc.variables) {
    const refs = v.references;
    if (!v.defs.length) {   // arguments della chiusura
      const r = refs.find(r => dove(r.identifier));
      if (r) esci(`arguments di ${nomeF} usato in una funzione spostata (riga ${riga1(r.identifier)})`);
      continue;
    }
    const def = v.defs[0], casa = dove(def.name);
    const fuori = refs.filter(r => dove(r.identifier) !== casa);
    if (!fuori.length) continue;
    if (v.defs.length !== 1) esci(`${v.name}: dichiarato più volte`);
    const riassegnata = refs.some(r => r.isWrite() && !r.init);
    campi.push([v.name, def.name.range[0]]);
    if (casa) {
      if (riassegnata) esci(`${v.name} (funzione spostata) è riassegnata`);
      const fn = def.type === 'FunctionName' ? def.node : def.node.init;
      if (def.type === 'FunctionName') { const t = usaThisProprio(fn); if (t) esci(`${v.name} usa il proprio this (riga ${riga1(t)}) e sarebbe chiamata come ${ed}.${v.name}()`); }
      esporta.get(casa).push(v.name);
      for (const r of fuori) sost(r.identifier, `${ed}.${v.name}`);
    } else if (def.type === 'FunctionName' || def.type === 'Parameter') {
      if (riassegnata) esci(`${v.name} (${def.type === 'Parameter' ? 'parametro' : 'funzione'} della chiusura) è riassegnato e usato dalle parti`);
      if (def.type === 'FunctionName') {
        if (!corpo.includes(def.node)) esci(`${v.name}: funzione dentro un blocco`);
        const t = usaThisProprio(def.node); if (t) esci(`${v.name} usa il proprio this (riga ${riga1(t)})`);
      }
      inCima.push(v.name);
      for (const r of fuori) sost(r.identifier, `${ed}.${v.name}`);
    } else if (def.type === 'Variable') {
      const decl = def.parent;
      if (!corpo.includes(decl)) esci(`${v.name}: dichiarato dentro un blocco (riga ${riga1(def.name)}) e usato dalle parti`);
      if (!riassegnata) {
        (dopo.get(decl) || dopo.set(decl, []).get(decl)).push(v.name);
        for (const r of fuori) sost(r.identifier, `${ed}.${v.name}`);
      } else {
        if (def.node.id.type !== 'Identifier') esci(`${v.name}: variabile riassegnata dichiarata con una destrutturazione`);
        riass.add(v.name);
        for (const r of refs) if (!(r.init && r.identifier === def.node.id)) sost(r.identifier, `${ed}.${v.name}`);
      }
    } else esci(`${v.name}: dichiarazione ${def.type} usata da più parti`);
  }
  // le frecce spostate non devono usare this/arguments/new.target/super della chiusura (nella fabbrica sarebbero altri)
  for (const s of spostate) if (s.type === 'VariableDeclaration') for (const d of s.declarations) if (d.init.type === 'ArrowFunctionExpression') { const t = usaThis(d.init); if (t) esci(`${d.id.name} usa ${t.type === 'ThisExpression' ? 'this' : t.type} della chiusura (riga ${riga1(t)})`); }
  mods.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < mods.length; i++) if (mods[i][0] < mods[i - 1][1]) esci('sostituzioni sovrapposte');
  const applica = (a, b) => { let t = testo.slice(a, b); for (const [i, f, x] of mods.filter(m => m[0] >= a && m[1] <= b).sort((m, n) => n[0] - m[0])) t = t.slice(0, i - a) + x + t.slice(f - a); return t; };

  // fine della riga dopo la posizione i, compresi i commenti che cominciano su quella riga
  const fineRiga = i => {
    for (;;) {
      const ac = testo.indexOf('\n', i); const f = ac < 0 ? testo.length : ac + 1;
      const c = ast.comments.find(c => c.range[0] >= i && c.range[0] < f && c.range[1] > f - 1);
      if (!c) return f; i = c.range[1];
    }
  };
  // dichiarazioni della chiusura con nomi condivisi. Una sola variabile: la dichiarazione resta com'è e ed.x = x va
  // subito dopo (dopo il commento in coda, se sulla riga non c'è altro). Più variabili o una riassegnata: una
  // dichiarazione per variabile, ed.x = x subito dopo la sua (le successive possono già chiamare le parti), ed.x = v al
  // posto di let x = v; i commenti fra le variabili restano in coda alla loro
  const sDecl = [], aggiunte = [];
  for (const s of corpo) {
    if (s.type !== 'VariableDeclaration' || parteDi.has(s)) continue;
    const esp = dopo.get(s) || [];
    const conRiass = s.declarations.some(d => d.id.type === 'Identifier' && riass.has(d.id.name));
    if (!esp.length && !conRiass) continue;
    if (s.declarations.length === 1 && !conRiass) {
      const k = corpo.indexOf(s), dopoS = corpo[k + 1], fr = fineRiga(s.range[1]);
      const qui = fr <= F.body.range[1] - 1 && (!dopoS || dopoS.range[0] >= fr) ? fr : s.range[1];
      aggiunte.push([qui, qui, (qui === s.range[1] ? '\n' : '') + esp.map(n => `${ed}.${n} = ${n};\n`).join('')]);
      continue;
    }
    const coms = ast.comments.filter(c => c.range[0] > s.range[0] && c.range[1] < s.range[1] && !s.declarations.some(d => c.range[0] >= d.range[0] && c.range[1] <= d.range[1]));
    const pz = []; let presi = 0;
    s.declarations.forEach((d, i) => {
      const lim = i + 1 < s.declarations.length ? s.declarations[i + 1].range[0] : s.range[1];
      const suoi = coms.filter(c => c.range[0] >= d.range[1] && c.range[1] <= lim); presi += suoi.length;
      const coda = suoi.map(c => (c.type === 'Line' ? ` //${c.value}` : ` /*${c.value}*/`)).join('');
      if (d.id.type === 'Identifier' && riass.has(d.id.name)) { pz.push(`${ed}.${d.id.name} = ${d.init ? applica(d.init.range[0], d.init.range[1]) : 'undefined'};${coda}`); return; }
      pz.push(`${s.kind} ${applica(d.range[0], d.range[1])};${coda}`);
      for (const n of nomiPattern(d.id)) if (esp.includes(n)) pz.push(`${ed}.${n} = ${n};`);
    });
    if (presi !== coms.length) esci(`riga ${riga1(s)}: un commento dentro la dichiarazione non saprei dove metterlo`);
    sDecl.push([s.range[0], s.range[1], pz.join('\n')]);
  }

  // pezzi spostati, con i commenti che li precedono (dentro l'intervallo della parte)
  const pezzi = new Map(piano.parti.map(x => [x, []])), via = [];
  for (const s of spostate) {
    const x = parteDi.get(s), l = riga1(s), da = x.righe.find(([a, b]) => l >= a && l <= b)[0], k = corpo.indexOf(s);
    const prima = k > 0 ? fineRiga(corpo[k - 1].range[1]) : F.body.range[0] + 1;
    let inizio = s.range[0];
    for (const c of ast.comments) if (c.range[0] >= prima && c.range[1] <= s.range[0] && c.loc.start.line >= da) inizio = Math.min(inizio, c.range[0]);
    inizio = Math.max(prima, testo.lastIndexOf('\n', inizio - 1) + 1);
    const fine = Math.min(fineRiga(s.range[1]), F.body.range[1] - 1);
    // una riga vuota fra due funzioni solo se nell'originale non erano una dopo l'altra
    const L = pezzi.get(x), prec = via.at(-1);
    L.push((L.length && !(prec && prec[1] === inizio && parteDi.get(spostate[spostate.indexOf(s) - 1]) === x) ? '\n' : '') + applica(inizio, fine));
    via.push([inizio, fine]);
  }
  // il file principale
  campi.sort((a, b) => a[1] - b[1]);
  const statoNomi = campi.map(c => c[0]);
  const cima = `\n// lo stato di questa apertura, condiviso con le parti della cartella ${path.basename(base)}/ (${piano.stato.file.slice(base.length)} e le fabbriche)\n` +
    `const ${ed} = ${piano.stato.nome}();\n` + inCima.map(n => `${ed}.${n} = ${n};\n`).join('') + piano.parti.map(x => `${x.nome}(${ed});\n`).join('');
  const dentro = (a, b, r) => r.some(([i, f]) => a >= i && b <= f);
  const modifiche = [...via.map(([i, f]) => [i, f, '']), ...sDecl, ...aggiunte, ...mods.filter(([i, f]) => !dentro(i, f, via) && !dentro(i, f, sDecl)), [F.body.range[0] + 1, F.body.range[0] + 1, cima]];
  modifiche.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  for (let i = 1; i < modifiche.length; i++) if (modifiche[i][1] > modifiche[i - 1][0]) esci(`modifiche sovrapposte (riga ${testo.slice(0, modifiche[i][0]).split('\n').length})`);
  let principale = testo; for (const [i, f, x] of modifiche) principale = principale.slice(0, i) + x + principale.slice(f);
  principale = principale.replace(/\n{3,}/g, '\n\n');

  const scrivere = [[p, principale]];
  for (const x of piano.parti) {
    if (!pezzi.get(x).length) esci(`${x.file}: nessuna funzione nelle righe ${JSON.stringify(x.righe)}`);
    const e = esporta.get(x).sort((a, b) => campi.find(c => c[0] === a)[1] - campi.find(c => c[0] === b)[1]);
    scrivere.push([path.join(SRC, x.file), `/* ${x.titolo} */\nexport function ${x.nome}(${ed}) {\n${pezzi.get(x).join('')}\n${e.length ? `Object.assign(${ed}, { ${e.join(', ')} });\n` : ''}}\n`]);
  }
  scrivere.push([path.join(SRC, piano.stato.file), `/* ${piano.stato.titolo} */\n// tutti i campi fin dall'inizio: così V8 tiene l'oggetto in modalità veloce (aggiunti uno alla volta, tanti campi lo\n// renderebbero un dizionario, molto più lento da leggere)\nexport const ${piano.stato.nome} = () => ({\n${statoNomi.map(n => `  ${n}: undefined,`).join('\n')}\n});\n`]);
  for (const w of scrivere) {
    try { parse(w[1]); } catch (e) { esci(`${path.relative(SRC, w[0])} non sarebbe leggibile (${e.message})`); }
    w[1] = await formattaTesto(w[1], w[0]);
  }
  // prova prima di scrivere
  const esito = provaTesti(testo, scrivere[0][1], scrivere.slice(1, -1).map(w => w[1]), scrivere.at(-1)[1], nomeF, ed);
  for (const [d, t] of scrivere) { fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, t); }
  console.log(`${file}: ${nomeF} diviso in ${piano.parti.length} parti; ${statoNomi.length} nomi nello stato ${ed} (${riass.size} riassegnati); prova superata (${esito})`);
  for (const x of piano.parti) console.log(`  ${x.file}: ${pezzi.get(x).length} funzioni, ${scrivere.find(w => w[0] === path.join(SRC, x.file))[1].split('\n').length} righe`);
  console.log(`  ${file}: ${scrivere[0][1].split('\n').length} righe; restano nella chiusura ${fermi.length} istruzioni delle righe del piano (non sono dichiarazioni di funzioni)`);
}

// ---------- prova ----------
// per ogni identificatore che è un riferimento: F (nome della chiusura o della fabbrica), L (ambito interno), O (fuori)
function annota(sm, fsc) {
  for (const sc of sm.scopes) for (const r of sc.references) {
    const v = r.resolved; let c = 'O';
    if (v) { if (v.scope === fsc) c = 'F'; else for (let s = v.scope.upper; s; s = s.upper) if (s === fsc) { c = 'L'; break; } }
    r.identifier._r = c;
  }
}
const copia = (n, f) => {
  if (Array.isArray(n)) return n.map(x => copia(x, f));
  if (!n || typeof n !== 'object') return n;
  const y = f(n); if (y !== n) return y;
  const o = {}; for (const k in n) o[k] = k === 'range' || k === 'loc' ? undefined : copia(n[k], f); return o;
};
function provaTesti(vecchio, nuovo, parti, statoTesto, nomeF, ed) {
  const va = parse(vecchio), vsm = analizza(va), VF = trovaF(va, nomeF); if (!VF) esci(`prova: ${nomeF} non c'è nel testo di prima`);
  const vsc = vsm.acquire(VF); annota(vsm, vsc);
  const na = parse(nuovo), nsm = analizza(na), NF = trovaF(na, nomeF); if (!NF) esci(`prova: ${nomeF} non c'è nel testo nuovo`);
  annota(nsm, nsm.acquire(NF));
  // fabbriche: export function fab(ed) { …; Object.assign(ed, {…}); }
  const fabbriche = parti.map(t => {
    const a = parse(t), sm = analizza(a), e = a.body.filter(n => n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'FunctionDeclaration');
    if (e.length !== 1) esci('prova: una parte deve esportare una sola fabbrica');
    const fn = e[0].declaration; if (fn.params.length !== 1 || fn.params[0].name !== ed) esci(`prova: la fabbrica ${fn.id.name} deve avere il solo parametro ${ed}`);
    annota(sm, sm.acquire(fn));
    let b = fn.body.body; const u = b.at(-1);
    if (u?.type === 'ExpressionStatement' && u.expression.type === 'CallExpression' && u.expression.callee.type === 'MemberExpression' && u.expression.callee.object.name === 'Object' && u.expression.callee.property.name === 'assign' && u.expression.arguments[0]?.name === ed) b = b.slice(0, -1);
    return { nome: fn.id.name, corpo: b };
  });
  const fab = new Set(fabbriche.map(f => f.nome));
  const campiStato = new Set(parse(statoTesto).body[0].declaration.declarations[0].init.body.properties.map(p => p.key.name));
  // via le righe di collegamento; ed.x → x
  const isEd = n => n?.type === 'Identifier' && n.name === ed;
  const edCampo = n => n?.type === 'MemberExpression' && !n.computed && isEd(n.object);
  const collegamento = s => (s.type === 'VariableDeclaration' && s.declarations.length === 1 && isEd(s.declarations[0].id)) ||
    (s.type === 'ExpressionStatement' && s.expression.type === 'CallExpression' && s.expression.callee.type === 'Identifier' && fab.has(s.expression.callee.name) && s.expression.arguments.length === 1 && isEd(s.expression.arguments[0])) ||
    (s.type === 'ExpressionStatement' && s.expression.type === 'AssignmentExpression' && s.expression.operator === '=' && edCampo(s.expression.left) && s.expression.right.type === 'Identifier' && s.expression.right.name === s.expression.left.property.name);
  const usati = new Set();
  const togliEd = n => copia(n, x => {
    if (edCampo(x)) { usati.add(x.property.name); return { type: 'Identifier', name: x.property.name, _r: 'F' }; }
    if (isEd(x)) esci(`prova: ${ed} usato fuori da ${ed}.campo (riga ${x.loc?.start.line})`);
    return x;
  });
  const nuoviMain = NF.body.body.filter(s => !collegamento(s)).map(togliEd);
  const nuoviSpostati = fabbriche.flatMap(f => f.corpo.map(togliEd));
  for (const u of usati) if (!campiStato.has(u)) esci(`prova: ${ed}.${u} non è un campo dello stato`);
  // prima: le funzioni spostate sono quelle dichiarate nelle fabbriche
  const spostati = new Set(nuoviSpostati.flatMap(s => s.type === 'FunctionDeclaration' ? [s.id.name] : s.declarations.map(d => d.id.name)));
  const vecchiSpostati = [], vecchiMain = [];
  for (const s of VF.body.body) {
    const n = movibile(s) ? (s.type === 'FunctionDeclaration' ? [s.id.name] : s.declarations.map(d => d.id.name)) : [];
    if (n.length && n.every(x => spostati.has(x))) vecchiSpostati.push(s); else vecchiMain.push(s);
  }
  // riassegnate: dichiarate al primo livello prima e non più dichiarate nella chiusura
  const dichiarati = b => new Set(b.filter(s => s.type === 'VariableDeclaration').flatMap(s => s.declarations.flatMap(d => nomiPattern(d.id))));
  const ora = dichiarati(nuoviMain), riass = new Set([...dichiarati(vecchiMain)].filter(n => !ora.has(n)));
  const canon = b => b.flatMap(s => s.type !== 'VariableDeclaration' ? [s] : s.declarations.map(d =>
    d.id.type === 'Identifier' && riass.has(d.id.name)
      ? { type: 'ExpressionStatement', expression: { type: 'AssignmentExpression', operator: '=', left: { type: 'Identifier', name: d.id.name, _r: 'F' }, right: d.init || { type: 'Identifier', name: 'undefined', _r: 'O' } } }
      : { type: 'VariableDeclaration', kind: s.kind, declarations: [d] }));
  const J = x => JSON.stringify(pulisci(x));
  const A = canon(vecchiMain).map(J), B = canon(nuoviMain).map(J);
  const confronta = (A, B, cosa) => {
    if (A.length !== B.length) esci(`prova (${cosa}): ${A.length} istruzioni prima, ${B.length} dopo`);
    for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { let k = 0; while (A[i][k] === B[i][k]) k++; esci(`prova (${cosa}): istruzione ${i + 1} diversa:\n  prima ${A[i].slice(Math.max(0, k - 120), k + 120)}\n  dopo  ${B[i].slice(Math.max(0, k - 120), k + 120)}`); }
  };
  confronta(A, B, 'chiusura');
  confronta(vecchiSpostati.map(J).sort(), nuoviSpostati.map(J).sort(), 'funzioni spostate');
  return `${A.length} istruzioni della chiusura e ${vecchiSpostati.length} funzioni spostate identiche, ${usati.size} campi di ${ed}`;
}

function prova(file, nomeF, ed, rev) {
  const vecchio = execFileSync('git', ['show', `${rev}:src/${file}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
  const base = path.join(SRC, file.replace(/\.js$/, ''));
  const qui = fs.readdirSync(base).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(base, f), 'utf8'));
  const re = new RegExp(`export function \\w+\\(${ed}\\)`), reS = new RegExp(`export const \\w+ = \\(\\) => \\(\\{`);
  const parti = qui.filter(t => re.test(t)), stato = qui.find(t => reS.test(t) && parse(t).body.length === 1);
  if (!stato) esci('prova: non trovo il file dello stato');
  console.log(`prova superata: ${provaTesti(vecchio, fs.readFileSync(path.join(SRC, file), 'utf8'), parti, stato, nomeF, ed)}`);
}

if (require.main === module) (async () => {
  const [cmd, file, nomeF, ed, x] = process.argv.slice(2);
  if (cmd === 'dividi' && x) await dividi(file, nomeF, ed, JSON.parse(fs.readFileSync(x, 'utf8')));
  else if (cmd === 'prova' && ed) prova(file, nomeF, ed, x || 'HEAD');
  else { console.error('uso: node tools/build/chiusura.js dividi <file> <funzione> <stato> <piano.json> | prova <file> <funzione> <stato> [rev]'); process.exit(2); }
})().catch(e => { console.error(e); process.exit(1); });
