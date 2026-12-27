#!/usr/bin/env node
/* Prova che un cambiamento meccanico (formattazione, spostamenti di testo) non cambia il programma:
   confronta l'albero sintattico di ogni file JS di src con quello di una revisione git.

     node tools/build/ast-uguale.js            confronta con HEAD
     node tools/build/ast-uguale.js <rev>      confronta con una revisione qualsiasi
     node tools/build/ast-uguale.js --spostamenti [rev]
                                               per gli spostamenti tra file (tools/build/sposta.js): le istruzioni di
                                               primo livello di tutto src, prese insieme, sono le stesse (contate una per
                                               una, ovunque stiano); import ed export sono solo collegamenti e non contano

   Si ignorano posizioni, commenti, parentesi e la forma dei letterali (apici, 0.2 / .2); due sole equivalenze in più:
   le catene a || (b || c) = a || b || c (stesso valore, stesso corto circuito) e l'ordine dei flag delle regex.
   Esce con 1 se un file cambia davvero (e mostra il primo punto diverso). */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), espree = require(path.join(ROOT, 'node_modules', 'espree'));
const SPOST = process.argv.includes('--spostamenti');
const rev = process.argv.slice(2).find(a => !a.startsWith('--')) || 'HEAD';

const pulisci = n => {
  if (Array.isArray(n)) return n.map(pulisci);
  if (typeof n === 'bigint') return n.toString() + 'n';
  if (!n || typeof n !== 'object') return n;
  if (n.type === 'LogicalExpression') {
    const it = [], g = x => { if (x.type === 'LogicalExpression' && x.operator === n.operator) { g(x.left); g(x.right); } else it.push(pulisci(x)); };
    g(n); return { catena: n.operator, it };
  }
  const t = testoUnito(n);
  if (t) return { testo: t.fissi, valori: t.valori.map(pulisci) };
  const o = {};
  for (const k of Object.keys(n).sort()) {
    if (['start', 'end', 'range', 'loc', 'raw', 'comments', 'tokens'].includes(k)) continue;
    if (k === 'regex') { o.regex = { pattern: n.regex.pattern, flags: [...n.regex.flags].sort().join('') }; continue; }
    if (k === 'value' && n.type === 'Literal' && n.regex) continue;
    if (k === 'value' && n.type === 'TemplateElement') { o.value = n.value.cooked; continue; }
    o[k] = pulisci(n[k]);
  }
  return o;
};
/* Un testo fatto solo di stringhe e modelli `…` uniti con + (tools/build/righe-lunghe.js) è lo stesso testo intero:
   'a b' + 'c' = 'a bc', `x ${v} ` + `y` = `x ${v} y` (v si converte nel modello come prima). Ritorna i pezzi fissi e i
   valori, o null se il nodo non è un testo così. */
function testoUnito(n) {
  if (n.type === 'Literal' && typeof n.value === 'string') return { fissi: [n.value], valori: [] };
  if (n.type === 'TemplateLiteral') return { fissi: n.quasis.map(q => q.value.cooked), valori: n.expressions };
  if (n.type !== 'BinaryExpression' || n.operator !== '+') return null;
  const a = testoUnito(n.left), b = a && testoUnito(n.right);
  if (!b) return null;
  const fissi = [...a.fissi];
  fissi[fissi.length - 1] += b.fissi[0];
  return { fissi: [...fissi, ...b.fissi.slice(1)], valori: [...a.valori, ...b.valori] };
}
const albero = t => JSON.stringify(pulisci(espree.parse(t, { ecmaVersion: 2024, sourceType: 'module' })));

const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 }).toString();
const prima = git('ls-tree', '-r', '--name-only', rev, 'src').split('\n').filter(f => f.endsWith('.js'));
if (SPOST) spostamenti();
let diversi = 0, mancanti = 0;
for (const f of prima) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) { mancanti++; console.log('manca ora:', f); continue; }
  let a, b;
  try { a = albero(git('show', `${rev}:${f}`)); b = albero(fs.readFileSync(p, 'utf8')); }
  catch (e) { diversi++; console.log('ERRORE', f, e.message); continue; }
  if (a !== b) { diversi++; let i = 0; while (a[i] === b[i]) i++; console.log(`DIVERSO ${f}\n  prima: …${a.slice(i - 100, i + 80)}\n  dopo:  …${b.slice(i - 100, i + 80)}`); }
}
console.log(`file ${prima.length}: alberi identici ${prima.length - diversi - mancanti}, diversi ${diversi}, non più presenti ${mancanti} (rispetto a ${rev})`);
process.exit(diversi || mancanti ? 1 : 0);

function spostamenti() {
  const ora = git('ls-files', '--cached', '--others', '--exclude-standard', 'src').split('\n').filter(f => f.endsWith('.js') && fs.existsSync(path.join(ROOT, f)));
  // ogni istruzione di primo livello, senza «export» davanti; via import, «export { … }» e 'use strict'
  const istruzioni = (testo, f, m) => {
    for (const n of espree.parse(testo, { ecmaVersion: 2024, sourceType: 'module' }).body) {
      if (n.type === 'ImportDeclaration' || (n.type === 'ExportNamedDeclaration' && !n.declaration) || n.directive) continue;
      const x = n.type === 'ExportNamedDeclaration' ? n.declaration : n;
      const k = JSON.stringify(pulisci(x));
      const nome = x.id?.name || x.declarations?.map(d => d.id.name).join(',') || x.type;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(`${f.replace('src/', '')}:${nome}`);
    }
  };
  const A = new Map(), B = new Map();
  for (const f of prima) istruzioni(git('show', `${rev}:${f}`), f, A);
  for (const f of ora) istruzioni(fs.readFileSync(path.join(ROOT, f), 'utf8'), f, B);
  const solo = (X, Y) => [...X].flatMap(([k, v]) => (Y.get(k) || []).length < v.length ? v.slice((Y.get(k) || []).length) : []);
  const via = solo(A, B), nuove = solo(B, A);
  let spostate = 0;
  for (const [k, v] of A) if (B.has(k) && v.join() !== B.get(k).join()) spostate++;
  console.log(`istruzioni di primo livello: ${[...A.values()].reduce((s, v) => s + v.length, 0)} prima, ${[...B.values()].reduce((s, v) => s + v.length, 0)} dopo; cambiate di file ${spostate}; file ${prima.length} → ${ora.length} (rispetto a ${rev})`);
  if (via.length || nuove.length) {
    console.log(`DIVERSE: solo prima ${via.length} (${via.slice(0, process.env.TUTTE ? 1e9 : 8).join(', ')}), solo dopo ${nuove.length} (${nuove.slice(0, process.env.TUTTE ? 1e9 : 8).join(', ')})`);
    process.exit(1);
  }
  console.log('stesse istruzioni: il programma è lo stesso, cambiano solo i file in cui stanno');
  process.exit(0);
}
