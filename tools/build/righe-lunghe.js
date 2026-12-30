#!/usr/bin/env node
/* Accorcia le righe oltre 200 caratteri di src spezzando i testi lunghi (stringhe e modelli `…`) in pezzi uniti con +.
   Prettier va a capo da solo nel codice, ma non può spezzare un testo: le righe lunghe che restano sono quasi tutte testi
   (articoli dei contratti, pagine SEO, avvisi). Qui ogni testo che sta su una riga lunga si taglia agli spazi, in pezzi
   di al più ~120 caratteri, e poi Prettier mette un pezzo per riga.

     node tools/build/righe-lunghe.js              riscrive i file
     node tools/build/righe-lunghe.js --conta      solo il conto: righe lunghe per file e quante se ne possono accorciare

   Il programma resta lo stesso: 'a b' + 'c' vale 'a bc' e un modello si taglia solo nel suo testo fisso, mai dentro ${…},
   quindi ogni valore si converte in testo come prima. Lo prova node tools/build/ast-uguale.js (che considera uguali i
   testi uniti con + e il testo intero) e lo conferma la build: esbuild riunisce i pezzi e i file di dist non cambiano.
   Restano lunghe le righe con regex, chiavi d'oggetto, percorsi di import e testi senza spazi (dati, indirizzi). */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), espree = require(path.join(ROOT, 'node_modules', 'espree'));
const { daFormattare, formattaTesto } = require('./formatta.js');
const LUNGA = 200, PEZZO = 120;
const CONTA = process.argv.includes('--conta');

/** I nodi testo (Literal stringa, TemplateLiteral non «taggato») che si possono spezzare, con il loro genitore. */
function testi(ast) {
  const out = [];
  const visita = (n, padre, chiave) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) visita(x, padre, chiave); return; }
    if (typeof n.type !== 'string') return;
    const intoccabile =
      (padre && (padre.type === 'Property' || padre.type === 'PropertyDefinition' || padre.type === 'MethodDefinition') && chiave === 'key' && !padre.computed) ||
      (padre && /^(Import|Export(Named|All))Declaration$|^ImportExpression$/.test(padre.type) && chiave === 'source') ||
      (padre && padre.type === 'TaggedTemplateExpression') ||
      (padre && padre.type === 'ExpressionStatement' && padre.directive) ||
      (padre && padre.type === 'CallExpression' && padre.callee.type === 'Identifier' && padre.callee.name === 'require');
    if (!intoccabile && ((n.type === 'Literal' && typeof n.value === 'string') || n.type === 'TemplateLiteral')) out.push(n);
    for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'range') visita(n[k], n, k);
  };
  visita(ast, null, null);
  return out;
}

/** Punti di taglio in un pezzo di sorgente grezzo (dentro le virgolette): dopo uno spazio non preceduto da \ dispari,
    e non dentro una sequenza \u{…} o simili (gli spazi non ci stanno). Ritorna gli indici relativi dove si taglia. */
function tagli(raw, primo) {
  const out = [];
  let ultimo = 0, cand = -1;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '\n') { ultimo = i + 1; cand = -1; continue; }
    if (raw[i] === ' ' && raw[i + 1] !== ' ' && i + 1 < raw.length) {
      let b = 0;
      for (let j = i - 1; j >= 0 && raw[j] === '\\'; j--) b++;
      if (b % 2 === 0) cand = i + 1;
    }
    const limite = out.length || ultimo ? PEZZO : PEZZO - primo;
    if (i - ultimo >= limite && cand > ultimo) { out.push(cand); ultimo = cand; cand = -1; }
  }
  // l'ultimo pezzo non deve restare cortissimo
  if (out.length && raw.length - out[out.length - 1] < 20) out.pop();
  return out;
}

/** Riscrive un file; ritorna { testo, spezzati }. */
function riscrivi(testo) {
  let ast;
  try { ast = espree.parse(testo, { ecmaVersion: 2024, sourceType: 'module', range: true, loc: true }); }
  catch { ast = espree.parse(testo, { ecmaVersion: 2024, sourceType: 'script', range: true, loc: true }); }
  const righe = testo.split('\n');
  const lunghe = new Set(righe.map((l, i) => (l.length > LUNGA ? i + 1 : 0)).filter(Boolean));
  // i testi che toccano una riga lunga e sono lunghi abbastanza da contare; i più esterni (un modello che ne contiene
  // un altro nelle ${…} si spezza prima, quello dentro al giro dopo)
  let scelti = testi(ast).filter(n => {
    const [a, b] = n.range;
    if (b - a <= PEZZO) return false;
    for (let r = n.loc.start.line; r <= n.loc.end.line; r++) if (lunghe.has(r)) return true;
    return false;
  });
  scelti = scelti.filter(n => !scelti.some(m => m !== n && m.range[0] <= n.range[0] && m.range[1] >= n.range[1]));
  scelti.sort((x, y) => y.range[0] - x.range[0]);
  let spezzati = 0;
  for (const n of scelti) {
    const col = n.loc.start.column;
    let nuovo;
    if (n.type === 'Literal') {
      const q = testo[n.range[0]], raw = testo.slice(n.range[0] + 1, n.range[1] - 1);
      const t = tagli(raw, col);
      if (!t.length) continue;
      const pezzi = [0, ...t].map((s, i) => q + raw.slice(s, t[i] ?? raw.length) + q);
      nuovo = '(' + pezzi.join(' + ') + ')';
    } else {
      // un modello: si taglia solo nel testo fisso (quasis); ogni pezzo resta un modello `…`
      const parti = [];
      let pezzo = '`';
      for (let i = 0; i < n.quasis.length; i++) {
        const raw = n.quasis[i].value.raw;
        // la lunghezza già accumulata nel pezzo conta come colonna di partenza
        const t = tagli(raw, pezzo.length + (parti.length ? 0 : col));
        let da = 0;
        for (const c of t) { parti.push(pezzo + raw.slice(da, c) + '`'); pezzo = '`'; da = c; }
        pezzo += raw.slice(da);
        if (i < n.expressions.length) pezzo += '${' + testo.slice(...n.expressions[i].range) + '}';
      }
      if (!parti.length) continue;
      parti.push(pezzo + '`');
      nuovo = '(' + parti.join(' + ') + ')';
    }
    testo = testo.slice(0, n.range[0]) + nuovo + testo.slice(n.range[1]);
    spezzati++;
  }
  return { testo, spezzati };
}

async function main() {
  let tot = 0, prima = 0, dopo = 0;
  const conti = [];
  for (const f of daFormattare()) {
    const p = path.join(ROOT, f), t = fs.readFileSync(p, 'utf8');
    const n0 = t.split('\n').filter(l => l.length > LUNGA).length;
    prima += n0;
    if (!n0) continue;
    let nuovo = t, s = 0;
    for (let giro = 0; giro < 4; giro++) {
      const r = riscrivi(nuovo);
      if (!r.spezzati) break;
      s += r.spezzati;
      nuovo = await formattaTesto(r.testo, p);
    }
    const n1 = nuovo.split('\n').filter(l => l.length > LUNGA).length;
    dopo += n1; tot += s;
    conti.push([f, n0, n1]);
    if (!CONTA && nuovo !== t) fs.writeFileSync(p, nuovo);
  }
  conti.sort((a, b) => b[2] - a[2]);
  for (const [f, a, b] of conti.slice(0, 15)) console.log(`${String(a).padStart(4)} → ${String(b).padStart(4)}  ${f}`);
  console.log(`righe oltre ${LUNGA} caratteri: ${prima} → ${dopo}; testi spezzati ${tot}${CONTA ? ' (solo conto)' : ''}`);
}
if (require.main === module) main().catch(e => { console.error(e.stack || e); process.exit(1); });
