#!/usr/bin/env node
// Mappa delle dipendenze del codice (fase 2 della roadmap): per ogni file di src/, i nomi che definisce al primo livello
// e quelli che prende da altri file. È la lista degli import/export da scrivere, e misura ciò che impedisce di farne
// moduli ES: assegnazioni a variabili di un altro file, usi di nomi altrui mentre il file si esegue (l'ordine conta),
// ricerche dinamiche dei nomi (globalThis[...], «x in globalThis»).
//
// Uso:  node tools/build/dipendenze.js [--json uscita.json] [--file nome]
//   senza opzioni: il riassunto e gli ostacoli; --file: i nomi che un file prende e da chi; --json: la mappa intera.
'use strict';
const fs = require('fs'), path = require('path');
const NM = path.join(__dirname, '..', 'node', 'node_modules');
const espree = require(path.join(NM, 'espree')), scope = require(path.join(NM, 'eslint-scope'));

const SRC = path.join(__dirname, '..', '..', 'src');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };

// gli stessi file del programma: il nucleo (src/app, nell'ordine della build) e i moduli degli strumenti (src/*.js);
// restano fuori i file di soli dati (una riga lunghissima: comuni, coordinate, modello statistico)
function elencoFile() {
  const app = fs.readdirSync(path.join(SRC, 'app')).filter(n => n.endsWith('.js')).sort().map(n => 'app/' + n);
  const altri = fs.readdirSync(SRC).filter(n => n.endsWith('.js')).sort();
  return [...app, ...altri].filter(f => fs.readFileSync(path.join(SRC, f), 'utf8').split('\n').length > 5);
}

function analizza(f) {
  const testo = fs.readFileSync(path.join(SRC, f), 'utf8');
  const sourceType = /^\s*(import|export)\s/m.test(testo) ? 'module' : 'script';
  const ast = espree.parse(testo, { ecmaVersion: 2024, sourceType, range: true, loc: true });
  const sm = scope.analyze(ast, { ecmaVersion: 2024, sourceType });
  const g = sourceType === 'module' ? sm.globalScope.childScopes[0] : sm.globalScope;
  const definiti = g.variables.filter(v => v.defs.length).map(v => v.name);
  const liberi = new Map();   // nome → { usi, scritture, alPrimoLivello, righe }
  for (const r of sm.globalScope.through) {
    const n = r.identifier.name, x = liberi.get(n) || { usi: 0, scritture: 0, alPrimoLivello: 0, righe: [] };
    x.usi++; if (r.isWrite()) x.scritture++;
    // eseguito mentre il file si carica (fuori da ogni funzione): il nome deve esistere già in quel momento
    if (r.from.variableScope === sm.globalScope || r.from.variableScope === g) { x.alPrimoLivello++; x.righe.push(r.identifier.loc.start.line); }
    liberi.set(n, x);
  }
  const dinamiche = [...testo.matchAll(/\bin globalThis\b|globalThis\[|window\[/g)].map(m => testo.slice(0, m.index).split('\n').length);
  return { f, sourceType, definiti, liberi, dinamiche, righe: testo.split('\n').length };
}

const analisi = elencoFile().map(analizza);
const chi = new Map();
for (const a of analisi) for (const d of a.definiti) if (!chi.has(d)) chi.set(d, a.f);
const mappa = analisi.map(a => {
  const prende = {};
  for (const [n, x] of a.liberi) { const da = chi.get(n); if (da && da !== a.f) (prende[da] ||= []).push(n); }
  for (const k in prende) prende[k].sort();
  return { file: a.f, tipo: a.sourceType, righe: a.righe, definisce: a.definiti.sort(), prende };
});

if (arg('--json')) { fs.writeFileSync(arg('--json'), JSON.stringify(mappa, null, 1)); console.log('mappa scritta in', arg('--json')); }
if (arg('--file')) {
  const m = mappa.find(x => x.file.endsWith(arg('--file'))); if (!m) { console.error('file non trovato'); process.exit(2); }
  console.log(`${m.file}: ${m.righe} righe, ${m.definisce.length} nomi definiti`);
  for (const [da, nomi] of Object.entries(m.prende)) console.log(`  da ${da}: ${nomi.join(', ')}`);
  process.exit(0);
}

// gli ostacoli ai moduli ES
const scritture = [], primoLivello = [];
for (const a of analisi) for (const [n, x] of a.liberi) {
  const da = chi.get(n); if (!da || da === a.f) continue;
  if (x.scritture) scritture.push(`${a.f}: ${n} (di ${da}) ×${x.scritture}`);
  if (x.alPrimoLivello) primoLivello.push(`${a.f}:${x.righe.join(',')} usa ${n} (di ${da})`);
}
const archi = mappa.reduce((s, m) => s + Object.keys(m.prende).length, 0);
console.log(`file ${mappa.length} (moduli ES ${mappa.filter(m => m.tipo === 'module').length}), nomi di primo livello ${chi.size}, legami tra file ${archi}`);
console.log(`\nassegnazioni a variabili di un altro file: ${scritture.length}`); scritture.forEach(s => console.log('  ' + s));
console.log(`\nnomi di altri file usati mentre il file si carica: ${primoLivello.length}`); primoLivello.forEach(s => console.log('  ' + s));
const din = analisi.filter(a => a.dinamiche.length);
console.log(`\nricerche dinamiche dei nomi: ${din.reduce((s, a) => s + a.dinamiche.length, 0)}`); din.forEach(a => console.log(`  ${a.f}: righe ${a.dinamiche.join(', ')}`));
