// Banco di misura di file360: un solo comando che misura peso, codice, stile, repository, avvio, reattività, memoria,
// primo tocco su rete mobile, copertura e riposo, e li confronta con il riferimento (riferimento.json) e con gli
// obiettivi della roadmap (metriche.js, docs/ROADMAP-STRUTTURA.md).
//
// Uso:  node test/misure/misura.js [opzioni]
//   --sito DIR        sito compilato da misurare (predefinito: dist/netlify, se manca sito/)
//   --giri N          ripetizioni delle misure nel browser; si tiene la mediana (predefinito 3)
//   --solo statiche   solo le misure senza browser (pochi secondi)
//   --gruppi a,b      solo questi scenari nel browser: avvio, reattivita, memoria, tocco, copertura, riposo
//   --controlla       esce con 1 se una misura che blocca è peggiorata oltre la tolleranza
//   --aggiorna        scrive i valori di questo giro come nuovo riferimento (con --motivo "…")
//   --json FILE       salva tutti i valori misurati
// Su GitHub (variabile CI) le misure di tempo nel browser sono solo informative: bloccano le deterministiche.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const M = require('./metriche'), statiche = require('./statiche');
const ROOT = path.resolve(__dirname, '..', '..'), RIF = path.join(__dirname, 'riferimento.json');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const flag = k => process.argv.includes(k);
const SITO = path.resolve(arg('--sito', fs.existsSync(path.join(ROOT, 'dist', 'netlify', 'index.html')) ? path.join(ROOT, 'dist', 'netlify') : path.join(ROOT, 'sito')));
const GIRI = Math.max(1, +arg('--giri', 3)), SOLO = arg('--solo', ''), CI = !!process.env.CI;
const GRUPPI = arg('--gruppi', '') ? arg('--gruppi', '').split(',') : null;   // solo alcuni scenari nel browser (durante il lavoro)
const mediana = a => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const arrot = v => Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
const log = (...a) => process.stderr.write(a.join(' ') + '\n');

async function nelBrowser() {
  const { avvia } = require('./server'), B = require('./browser');
  const srv = await avvia(SITO), browser = await B.apri(), giri = [];
  const scenari = [
    ['avvio', 'avvio telefono, prima visita', b => B.avvio(b, srv.base, 'telefono', 'prima')],
    ['avvio', 'avvio telefono, ritorno', b => B.avvio(b, srv.base, 'telefono', 'ritorno')],
    ['avvio', 'avvio computer', b => B.avvio(b, srv.base, 'computer', 'prima')],
    ['reattivita', 'reattività sul telefono', b => B.interazioni(b, srv.base)],
    ['memoria', 'memoria', b => B.memoria(b, srv.base)],
    ['tocco', 'primo tocco su rete mobile', b => B.primoTocco(b, srv.base)],
    ['copertura', 'copertura', b => B.copertura(b, srv.base)],
    ['riposo', 'riposo e DOM', b => B.riposo(b, srv.base)],
  ].filter(([g]) => !GRUPPI || GRUPPI.includes(g));
  try {
    for (let g = 0; g < GIRI; g++) {
      const r = {};
      for (const [, nome, f] of scenari) {
        const t = Date.now();
        try { Object.assign(r, await f(browser)); log(`  giro ${g + 1}/${GIRI} · ${nome} (${((Date.now() - t) / 1000).toFixed(0)} s)`); }
        catch (e) { log(`  giro ${g + 1}/${GIRI} · ${nome}: NON MISURATO (${e.message.split('\n')[0]})`); }
      }
      giri.push(r);
    }
  } finally { await browser.close(); await srv.chiudi(); }
  const chiavi = new Set(giri.flatMap(Object.keys)), out = {};
  for (const k of chiavi) { const v = giri.map(x => x[k]).filter(x => typeof x === 'number' && isFinite(x)); if (v.length) out[k] = arrot(mediana(v)); }
  return out;
}

function esito(id, v, rif) {
  const d = M[id]; if (!d || rif == null || d.meglio === 'mai') return { s: '·', peggio: false };
  const delta = d.meglio === 'piu' ? rif - v : v - rif;                     // > 0 = peggiorato
  const amm = Math.max(Math.abs(rif) * (d.tolleranza.rel || 0), d.tolleranza.abs || 0);
  if (delta > amm) { const blocca = d.blocca === 'sempre' || (d.blocca === 'locale' && !CI); return { s: blocca ? '✗' : '!', peggio: blocca }; }
  if (delta < -Math.max(amm, Math.abs(rif) * 0.05, 1e-9)) return { s: '★', peggio: false };   // migliorato in modo netto
  return { s: '✓', peggio: false };
}
const fmt = (v, u) => v == null ? '—' : (typeof v === 'number' ? v.toLocaleString('it-IT') : String(v)) + (u && u !== 'sì=1' ? ' ' + u : '');
const raggiunto = (d, v) => d.obiettivo == null || v == null ? null : d.obiettivo === 'tutti' ? false : d.meglio === 'piu' ? v >= d.obiettivo : v <= d.obiettivo;

(async () => {
  if (!fs.existsSync(path.join(SITO, 'index.html'))) { console.error(`manca il sito compilato in ${SITO} (python3 build.py --netlify)`); process.exit(2); }
  log(`banco di misura · sito ${path.relative(ROOT, SITO) || SITO} · ${SOLO === 'statiche' ? 'solo statiche' : GIRI + ' giri nel browser'}${CI ? ' · su GitHub' : ''}`);
  const t0 = Date.now();
  const valori = { ...statiche.tutte(SITO) };
  const cartelle = valori._cartelle; delete valori._cartelle;
  if (SOLO !== 'statiche') Object.assign(valori, await nelBrowser());
  const rif = fs.existsSync(RIF) ? JSON.parse(fs.readFileSync(RIF, 'utf8')) : { valori: {} };

  // tabella per gruppi
  const gruppi = {}; for (const id of Object.keys(M)) (gruppi[id.split('.')[0]] ||= []).push(id);
  const TIT = { peso: 'Peso', codice: 'Codice', stile: 'Stile', repo: 'Repository', avvio: 'Avvio', reattivita: 'Reattività (telefono)', memoria: 'Memoria', tocco: 'Primo tocco su rete mobile', copertura: 'Copertura', riposo: 'Riposo', dom: 'DOM della home' };
  const peggiorate = [], righe = []; let ok = 0, tot = 0;
  for (const [g, ids] of Object.entries(gruppi)) {
    const presenti = ids.filter(id => id in valori); if (!presenti.length) continue;
    righe.push(`\n${TIT[g] || g}`);
    for (const id of presenti) {
      const d = M[id], v = valori[id], r = rif.valori[id], e = esito(id, v, r), ra = raggiunto(d, v);
      if (e.peggio) peggiorate.push(`${d.nome}: ${fmt(v, d.unita)} (riferimento ${fmt(r, d.unita)})`);
      if (ra !== null) { tot++; if (ra) ok++; }
      righe.push(`  ${e.s} ${d.nome.padEnd(52)} ${fmt(v, d.unita).padStart(13)}   rif. ${fmt(r, d.unita).padStart(13)}   obiettivo ${(d.obiettivo == null ? '—' : fmt(d.obiettivo, d.unita) + (d.fase != null ? ' (fase ' + d.fase + ')' : '')).padEnd(20)}${ra ? ' ✔' : ''}`);
    }
  }
  const nonDefinite = Object.keys(valori).filter(k => !M[k]);
  console.log(righe.join('\n'));
  if (nonDefinite.length) console.log('\nmisure senza definizione in metriche.js: ' + nonDefinite.join(', '));
  console.log(`\nobiettivi raggiunti: ${ok} su ${tot}   ·   legenda: ✓ entro la tolleranza  ★ migliorato  ✗ peggiorato (blocca)  ! peggiorato (solo informativo)  ✔ obiettivo raggiunto`);
  console.log(`tempo del banco: ${Math.round((Date.now() - t0) / 1000)} s`);

  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify({ valori, cartelle }, null, 1));
  if (flag('--aggiorna')) {
    const motivo = arg('--motivo', ''); if (!motivo) { console.error('--aggiorna vuole --motivo "perché il riferimento cambia"'); process.exit(2); }
    let commit = ''; try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT }).toString().trim(); } catch { }
    const nuovo = { data: new Date().toISOString().slice(0, 10), commit, motivo, macchina: `${os.cpus().length} processori, ${os.platform()}`, giri: SOLO === 'statiche' ? 0 : GIRI,
      valori: { ...rif.valori, ...valori }, storia: [...(rif.storia || []), ...(rif.data ? [{ data: rif.data, commit: rif.commit, motivo: rif.motivo }] : [])] };
    fs.writeFileSync(RIF, JSON.stringify(nuovo, null, 1) + '\n');
    console.log(`riferimento aggiornato (${path.relative(ROOT, RIF)})`);
  }
  if (flag('--controlla')) {
    if (peggiorate.length) { console.log(`\nMISURE PEGGIORATE (${peggiorate.length}):\n  - ` + peggiorate.join('\n  - ')); process.exit(1); }
    console.log('\nMISURE IN REGOLA: nessun peggioramento oltre la tolleranza');
  }
})().catch(e => { console.error(e); process.exit(2); });
