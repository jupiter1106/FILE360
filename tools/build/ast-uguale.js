#!/usr/bin/env node
/* Prova che un cambiamento meccanico (formattazione, spostamenti di testo) non cambia il programma:
   confronta l'albero sintattico di ogni file JS di src con quello di una revisione git.

     node tools/build/ast-uguale.js            confronta con HEAD
     node tools/build/ast-uguale.js <rev>      confronta con una revisione qualsiasi

   Si ignorano posizioni, commenti, parentesi e la forma dei letterali (apici, 0.2 / .2); due sole equivalenze in più:
   le catene a || (b || c) = a || b || c (stesso valore, stesso corto circuito) e l'ordine dei flag delle regex.
   Esce con 1 se un file cambia davvero (e mostra il primo punto diverso). */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), espree = require(path.join(ROOT, 'node_modules', 'espree'));
const rev = process.argv[2] || 'HEAD';

const pulisci = n => {
  if (Array.isArray(n)) return n.map(pulisci);
  if (typeof n === 'bigint') return n.toString() + 'n';
  if (!n || typeof n !== 'object') return n;
  if (n.type === 'LogicalExpression') {
    const it = [], g = x => { if (x.type === 'LogicalExpression' && x.operator === n.operator) { g(x.left); g(x.right); } else it.push(pulisci(x)); };
    g(n); return { catena: n.operator, it };
  }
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
const albero = t => JSON.stringify(pulisci(espree.parse(t, { ecmaVersion: 2024, sourceType: 'module' })));

const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 }).toString();
const prima = git('ls-tree', '-r', '--name-only', rev, 'src').split('\n').filter(f => f.endsWith('.js'));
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
