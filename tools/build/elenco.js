// I file del programma in src/: un solo elenco per la build (bundle.js), i collegamenti fra moduli (moduli-es.js), la
// formattazione e le misure. Tutti i .js di src e delle sue cartelle, tranne main.js (il punto d'ingresso) e le cartelle
// che non sono moduli del programma: vendor (librerie e dati della mappa), dati (blocchi che build.py mette nella pagina),
// cartella (pagina a parte), lavoratori (worker serviti accanto alle pagine) e windows. Ordine: prima src/app, poi il resto, ciascuno in ordine alfabetico.
'use strict';
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', '..', 'src');
const FUORI = new Set(['vendor', 'dati', 'cartella', 'lavoratori', 'windows']);

function fileDelProgramma() {
  const out = [];
  (function giu(d, rel) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (!(rel === '' && FUORI.has(e.name))) giu(path.join(d, e.name), r); }
      else if (e.name.endsWith('.js') && r !== 'main.js') out.push(r);
    }
  })(SRC, '');
  const app = out.filter(f => f.startsWith('app/')).sort(), resto = out.filter(f => !f.startsWith('app/')).sort();
  return [...app, ...resto];
}
module.exports = { fileDelProgramma, SRC };
