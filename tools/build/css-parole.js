#!/usr/bin/env node
// Le parole che il programma può scrivere nella pagina come classi, id o attributi, per css-morte.py: quelle dentro i
// testi (stringhe e modelli `a ${b}`), i nomi delle proprietà ({ ok: … }: una classe può nascere da una chiave) e il
// contenuto dei file HTML, JSON e SVG. Un nome che compare solo in un commento, in una variabile o dopo un punto
// (this.pill) non è una classe che qualcuno scrive.
// Uso: node tools/build/css-parole.js   (una parola per riga; legge src/, tools/, api/ e test/misure/)
const fs = require('fs'), path = require('path');
const espree = require('espree');
const ROOT = path.join(__dirname, '..', '..');
const parole = new Set();
const metti = t => { for (const m of String(t).matchAll(/[\w-]+/g)) parole.add(m[0]); };
function visita(n) {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) return n.forEach(visita);
  if (n.type === 'Literal') { if (typeof n.value === 'string') metti(n.value); return; }
  if (n.type === 'TemplateElement') return metti(n.value.cooked ?? n.value.raw);
  if (n.type === 'Property' && !n.computed && n.key.type === 'Identifier') parole.add(n.key.name);
  if (n.type === 'MemberExpression' && !n.computed && n.object.property?.name === 'dataset') parole.add(n.property.name);   // el.dataset.stato = …
  for (const k in n) if (k !== 'type' && k !== 'loc' && k !== 'range') visita(n[k]);
}
function leggi(d, est) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') leggi(f, est); continue; }
    if (!est.test(e.name) || /^css-/.test(e.name)) continue;
    const t = fs.readFileSync(f, 'utf8');
    if (!/\.m?js$/.test(e.name)) { metti(t); continue; }
    let a = null;
    for (const sourceType of ['module', 'commonjs']) try { a = espree.parse(t, { ecmaVersion: 'latest', sourceType }); break; } catch { }
    if (a) visita(a.body); else metti(t);   // un file che non si legge come JavaScript: valgono tutte le sue parole
  }
}
leggi(path.join(ROOT, 'src'), /\.(m?js|html|json|svg)$/);
leggi(path.join(ROOT, 'tools'), /\.(js|py)$/);
leggi(path.join(ROOT, 'api'), /\.m?js$/);
leggi(path.join(ROOT, 'test', 'misure'), /\.js$/);
process.stdout.write([...parole].join('\n'));
