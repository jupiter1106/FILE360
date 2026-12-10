// Carica in Node un modulo del sorgente (src/) per gli strumenti di misura: esbuild lo impacchetta, e i moduli del sorgente
// che importa (servono solo nella pagina) diventano segnaposto vuoti, tranne quelli indicati in `veri`.
// Uso: const { RilevaAI } = require('./build/sorgente')('rilevaai.js', ['rilevaai-modello.js']);
const fs = require('fs'), path = require('path');
const esbuild = require('esbuild');
const VUOTO = new Proxy({}, { get: (t, k) => k === '__esModule' ? false : function () { } });
module.exports = function sorgente(file, veri = []) {
  const entry = path.join(__dirname, '..', '..', 'src', file);
  const importati = [...fs.readFileSync(entry, 'utf8').matchAll(/^import\s[^'"]*['"](\.[^'"]+)['"]/gm)].map(m => m[1]);
  const fuori = importati.filter(p => !veri.includes(p.replace(/^\.\//, '')));
  const out = esbuild.buildSync({ entryPoints: [entry], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent', external: fuori });
  const m = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, p => fuori.includes(p) ? VUOTO : require(p));
  return m.exports;
};
