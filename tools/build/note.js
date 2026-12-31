#!/usr/bin/env node
/* Note di versione: un file per lavoro in src/note/, il numero lo dà la build.
   Prima ogni lavoro aggiungeva la sua voce in cima a src/app/versioni.js e sceglieva il numero: due lavori paralleli si
   scontravano sempre lì, e chi pubblicava per secondo rinumerava e rifaceva la build. Ora ognuno scrive un file suo (nessun
   conflitto) e i numeri vengono dall'ordine di «quando»: la prima nota dopo l'ultima versione scritta a mano (CHIUSA) è la
   minore dopo, e così via; con "piccola": true sale solo il terzo numero (2.77 → 2.77.1).
     node tools/build/note.js                    l'elenco delle note con il numero che avranno
     node tools/build/note.js nuova <nome-file>  una nota da riempire
     node tools/build/note.js pronta <nome-file> la data di adesso: subito prima di unire
     node tools/build/note.js --controlla        le note sono scritte bene e nessun numero già pubblicato su origin/main cambia
   Le regole per scrivere i punti: src/note/LEGGIMI.md. */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const RADICE = path.resolve(__dirname, '..', '..'), NOTE = path.join(RADICE, 'src/note'), STORIA = path.join(RADICE, 'src/app/versioni.js');
const CHIUSA = '2.76'; // l'ultima versione scritta in src/app/versioni.js: da qui in poi le note stanno in src/note/
const TIPI = ['nuovo', 'meglio', 'corretto'], QUANDO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/, NOME = /^[a-z0-9-]+\.json$/;

// adesso, con l'ora italiana scritta per intero («2026-12-31T22:10:05+01:00»)
function adesso(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'medium' }).formatToParts(d).map(x => [x.type, x.value]));
  const locale = `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
  const ore = Math.round((Date.parse(locale + 'Z') - Math.floor(d / 1000) * 1000) / 36e5);
  return `${locale}+0${ore}:00`;
}

function storia() {
  const t = fs.readFileSync(STORIA, 'utf8');
  if (!/^export const VERSIONI = \[/m.test(t) || /^(import|export(?! const VERSIONI ))/m.test(t)) throw new Error('app/versioni.js deve contenere solo «export const VERSIONI = [...]»');
  const V = Function(t.replace(/^export const VERSIONI =/m, 'return'))();
  if (V[0].v !== CHIUSA) throw new Error(`app/versioni.js è chiuso alla ${CHIUSA}: sposta la nota «${V[0].nome}» in un file tuo con «node tools/build/note.js nuova <nome-file>»`);
  return V;
}

function leggi(file, testo) {
  let n;
  try { n = JSON.parse(testo); } catch (e) { throw new Error(`src/note/${file}: ${e.message}`); }
  const no = m => { throw new Error(`src/note/${file}: ${m}`); };
  if (!NOME.test(file)) no('il nome del file ha solo lettere minuscole, numeri e trattini');
  if (!QUANDO.test(n.quando || '') || isNaN(Date.parse(n.quando))) no('«quando» va scritto come ' + adesso());
  if (!n.nome) no('manca «nome»');
  if (!Array.isArray(n.punti) || !n.punti.length) no('mancano i «punti»');
  for (const p of n.punti) if (!TIPI.includes(p[0]) || typeof p[1] !== 'string') no('ogni punto è [tipo, testo, strumento], con tipo ' + TIPI.join(', '));
  for (const k of Object.keys(n)) if (!['nome', 'quando', 'piccola', 'punti', 'strumenti', 'prova'].includes(k)) no(`«${k}» non esiste (il numero lo dà la build)`);
  return { file, ...n };
}
const file = () => (fs.existsSync(NOTE) ? fs.readdirSync(NOTE).filter(f => f.endsWith('.json')).map(f => leggi(f, fs.readFileSync(path.join(NOTE, f), 'utf8'))) : []);

// le note in ordine di tempo, ognuna con il suo numero e la sua data (dalla più vecchia)
function numera(note, dopo = CHIUSA) {
  let [M, m, p = 0] = dopo.split('.').map(Number);
  return [...note].sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando) || (a.file < b.file ? -1 : 1)).map(n => {
    if (n.piccola) p++; else { m++; p = 0; }
    return { ...n, v: [M, m, ...(p ? [p] : [])].join('.') };
  });
}

// tutte le versioni, dalla più nuova, nella forma di app/versioni.js: { v, nome, data, punti, strumenti?, prova? }
const versioni = () => [...numera(file()).reverse().map(({ v, nome, quando, punti, strumenti, prova }) => ({
  v, nome, data: quando.slice(0, 10), ...(strumenti && { strumenti }), ...(prova && { prova }), punti })), ...storia()];

// le note già su main, senza toccare i file
function suMain(ramo = 'origin/main') {
  const git = (...a) => execFileSync('git', a, { cwd: RADICE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return git('ls-tree', '--name-only', ramo, 'src/note/').split('\n').filter(f => f.endsWith('.json')).map(f => leggi(path.basename(f), git('show', `${ramo}:${f}`)));
}
// i numeri già pubblicati che cambierebbero unendo queste note (una nota non ancora su main con una data più vecchia)
function spostate(mie, pubblicate) {
  const nuovi = new Map(numera([...pubblicate, ...mie.filter(n => !pubblicate.some(p => p.file === n.file))]).map(n => [n.file, n.v]));
  return numera(pubblicate).filter(n => nuovi.get(n.file) !== n.v).map(n => `«${n.nome}» da ${n.v} a ${nuovi.get(n.file)}`);
}

module.exports = { versioni, numera, spostate, leggi, adesso, CHIUSA };
if (require.main === module) {
  const [cosa, nome] = process.argv.slice(2), mio = nome && path.join(NOTE, nome.replace(/\.json$/, '') + '.json');
  try {
    if (cosa === 'nuova') {
      if (!mio || !NOME.test(path.basename(mio))) throw new Error('scrivi il nome del file: lettere minuscole, numeri e trattini');
      if (fs.existsSync(mio)) throw new Error('esiste già: ' + path.relative(RADICE, mio));
      fs.writeFileSync(mio, JSON.stringify({ nome: '', quando: adesso(), punti: [['nuovo', '', '']] }, null, 2) + '\n');
      console.log('da riempire:', path.relative(RADICE, mio));
    } else if (cosa === 'pronta') {
      const t = fs.readFileSync(mio, 'utf8');
      fs.writeFileSync(mio, t.replace(/("quando":\s*")[^"]*"/, `$1${adesso()}"`));
      console.log(`${numera(file()).find(n => n.file === path.basename(mio)).v}: ${path.relative(RADICE, mio)}`);
    } else if (cosa === '--controlla') {
      const V = versioni(), S = spostate(file(), suMain());
      const domani = file().find(n => Date.parse(n.quando) > Date.now() + 6e4);
      if (domani) throw new Error(`src/note/${domani.file} ha una data futura: node tools/build/note.js pronta ${domani.file}`);
      if (S.length) throw new Error(`una nota è più vecchia di quelle già pubblicate e ne cambia il numero (${S.join('; ')}): node tools/build/note.js pronta <nome-file>`);
      console.log(`note di versione in ordine: l'ultima è la ${V[0].v} «${V[0].nome}»`);
    } else for (const n of numera(file()).reverse()) console.log(n.v.padEnd(8), n.quando.slice(0, 16).replace('T', ' '), n.file, `«${n.nome}»`);
  } catch (e) { console.error('ERRORE: ' + e.message); process.exit(1); }
}
