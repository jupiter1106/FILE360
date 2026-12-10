// Sposta dichiarazioni di primo livello da un file di src/ a un altro (nuovo o esistente), con i commenti che le precedono.
// Gli import/export li riscrive poi tools/build/moduli-es.js --scrivi, che formatta anche i due file con Prettier.
//   node tools/build/sposta.js app/preferiti-comandi.js app/strumenti-pagine.js startSplit startMerge …
//   node tools/build/sposta.js --titolo "Strumenti di pagina: …" da a nomi…   (intestazione del file nuovo)
// Si ferma se un nome non è dichiarato nel file d'origine o se la dichiarazione ne contiene altri non elencati
// (const a = 1, b = 2): lo spostamento non lascia mai metà di un'istruzione.
'use strict';
const fs = require('fs'), path = require('path');
const espree = require('../../node_modules/espree');
const SRC = path.join(__dirname, '..', '..', 'src');

const argv = process.argv.slice(2);
let titolo = null;
if (argv[0] === '--titolo') { titolo = argv[1]; argv.splice(0, 2); }
const [da, a, ...nomi] = argv;
if (!da || !a || !nomi.length) { console.error('uso: node tools/build/sposta.js [--titolo "…"] <da> <a> nome…'); process.exit(2); }

const testo = fs.readFileSync(path.join(SRC, da), 'utf8');
const ast = espree.parse(testo, { ecmaVersion: 'latest', sourceType: 'module', range: true, comment: true });
const dichiarati = n => {
  const d = n.type === 'ExportNamedDeclaration' ? n.declaration : n;
  if (!d) return [];
  if (d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') return [d.id.name];
  if (d.type === 'VariableDeclaration') return d.declarations.flatMap(x => x.id.type === 'Identifier' ? [x.id.name] : []);
  return [];
};
const voluti = new Set(nomi), pezzi = [], trovati = new Set();
for (const n of ast.body) {
  const ds = dichiarati(n); if (!ds.some(x => voluti.has(x))) continue;
  const altri = ds.filter(x => !voluti.has(x));
  if (altri.length) { console.error(`ERRORE: ${ds.join(', ')} sono dichiarati insieme: elenca anche ${altri.join(', ')}`); process.exit(1); }
  ds.forEach(x => trovati.add(x));
  // commenti attaccati sopra (senza righe vuote in mezzo)
  let inizio = n.range[0];
  for (const c of [...ast.comments].reverse()) {
    if (c.range[1] > inizio) continue;
    if (!/^[ \t]*\r?\n?[ \t]*$/.test(testo.slice(c.range[1], inizio))) break;
    inizio = c.range[0];
  }
  inizio = testo.lastIndexOf('\n', inizio - 1) + 1;
  let fine = n.range[1]; const a_capo = testo.indexOf('\n', fine); fine = a_capo < 0 ? testo.length : a_capo + 1;
  pezzi.push([inizio, fine]);
}
const mancano = nomi.filter(x => !trovati.has(x));
if (mancano.length) { console.error(`ERRORE: in ${da} non c'è ${mancano.join(', ')}`); process.exit(1); }

const spostato = pezzi.map(([i, f]) => testo.slice(i, f)).join('\n');
let resto = testo; for (const [i, f] of [...pezzi].reverse()) resto = resto.slice(0, i) + resto.slice(f);
fs.writeFileSync(path.join(SRC, da), resto.replace(/\n{3,}/g, '\n\n'));
const dest = path.join(SRC, a);
// nel file di destinazione i nomi spostati non si importano più (ora sono suoi)
const togliImport = t => t.replace(/^import \{([^}]*)\} from '([^']+)';\n/gm, (riga, lista, da) => {
  const resta = lista.split(',').map(x => x.trim()).filter(x => x && !trovati.has(x));
  return resta.length ? `import { ${resta.join(', ')} } from '${da}';\n` : '';
});
const prima = fs.existsSync(dest) ? togliImport(fs.readFileSync(dest, 'utf8')).replace(/\s*$/, '\n\n') : (titolo ? `/* ${titolo} */\n` : '');
fs.writeFileSync(dest, prima + spostato);
console.log(`spostati ${trovati.size} nomi (${(spostato.length / 1024).toFixed(1)} KB) da ${da} a ${a}`);
