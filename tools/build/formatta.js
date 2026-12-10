#!/usr/bin/env node
/* Formattazione del codice di src con Prettier (regole nella chiave "prettier" di package.json).

     node tools/build/formatta.js              formatta i file che non lo sono
     node tools/build/formatta.js --controlla  elenca i file non formattati ed esce con 1 (CI e batteria)

   Si formatta solo il codice scritto a mano: i file di dati generati (dizionari, confini, modelli, caratteri) restano
   come sono, perché lì contano peso e diff piccoli, non la lettura. Prima di accettare una formattazione nuova si
   prova che il programma è lo stesso: node tools/build/ast-uguale.js.
   Anche moduli-es.js e sposta.js passano da qui i file che riscrivono, così il codice resta sempre formattato. */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');

/** File di dati: generati o tabelle, non si formattano. */
const DATI = [/^src\/dati\//, /^src\/vendor\//, /^src\/(geo-it|comuni-it|rilevaai-modello)\.js$/];

const daFormattare = () =>
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src'], { cwd: ROOT })
    .toString()
    .split('\n')
    .filter(f => f.endsWith('.js') && !DATI.some(r => r.test(f)) && fs.existsSync(path.join(ROOT, f)));

let prettier;
const regole = async file => {
  prettier ??= require(path.join(ROOT, 'node_modules', 'prettier'));
  return { ...(await prettier.resolveConfig(file)), filepath: file };
};

/** Il testo formattato del file (per chi riscrive file di src). */
async function formattaTesto(testo, file) {
  const rel = path.relative(ROOT, path.resolve(file)).split(path.sep).join('/');
  if (DATI.some(r => r.test(rel))) return testo;
  const opzioni = await regole(path.resolve(file));
  return prettier.format(testo, opzioni);
}

async function main() {
  const controlla = process.argv.includes('--controlla');
  const file = daFormattare();
  const storti = [];
  for (const f of file) {
    const p = path.join(ROOT, f), t = fs.readFileSync(p, 'utf8');
    const nuovo = await formattaTesto(t, p);
    if (nuovo === t) continue;
    storti.push(f);
    if (!controlla) fs.writeFileSync(p, nuovo);
  }
  if (controlla) {
    if (storti.length) {
      console.error(`non formattati (${storti.length}): ${storti.join(', ')}\n  → node tools/build/formatta.js`);
      process.exit(1);
    }
    console.log(`formattazione in ordine (${file.length} file)`);
  } else console.log(`formattati ${storti.length} di ${file.length} file`);
}

module.exports = { formattaTesto, daFormattare, DATI };
if (require.main === module) main().catch(e => { console.error(e.message || e); process.exit(1); });
