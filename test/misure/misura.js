// Banco di misura di file360: un solo comando che misura peso, codice, stile, repository, avvio, reattività, memoria,
// primo tocco su rete mobile, copertura e riposo, e li confronta con il riferimento (riferimento.json) e con gli
// obiettivi della roadmap (metriche.js, docs/ROADMAP-STRUTTURA.md).
//
// Uso:  node test/misure/misura.js [opzioni]
//   --sito DIR        sito compilato da misurare (predefinito: dist/sito, se manca sito/)
//   --giri N          ripetizioni delle misure nel browser; si tiene la mediana (predefinito 3)
//   --solo statiche   solo le misure senza browser (pochi secondi)
//   --dubbi N         con --base: dopo i giri, N giri in più solo per gli scenari con una misura a metà strada dal limite (o oltre):
//                     le altre sono già lontane dal peggiorare, e il banco dura meno della metà (gli scenari brevi: 4 × N giri)
//   --gruppi a,b      solo questi scenari nel browser: avvio, reattivita, memoria, tocco, copertura, riposo
//   --controlla       esce con 1 se una misura che blocca è peggiorata oltre la tolleranza
//   --aggiorna        scrive i valori di questo giro come nuovo riferimento (con --motivo "…")
//   --json FILE       salva tutti i valori misurati
//   --base DIR        sito compilato di main (tools/base-main.sh): le misure nel browser si fanno su ramo e main alternati,
//                     sulla stessa macchina, e i tempi si confrontano con main misurato ora invece che col riferimento
//                     (su una macchina lenta i tempi fissi sono rossi anche su main: così il rosso è solo un peggioramento vero)
// Su GitHub (variabile CI) le misure di tempo nel browser sono solo informative: bloccano le deterministiche.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const M = require('./metriche'), statiche = require('./statiche');
const ROOT = path.resolve(__dirname, '..', '..'), RIF = path.join(__dirname, 'riferimento.json');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const flag = k => process.argv.includes(k);
const SITO = path.resolve(arg('--sito', fs.existsSync(path.join(ROOT, 'dist', 'sito', 'index.html')) ? path.join(ROOT, 'dist', 'sito') : path.join(ROOT, 'sito')));
const GIRI = Math.max(1, +arg('--giri', 3)), SOLO = arg('--solo', ''), CI = !!process.env.CI;
const BASE = arg('--base', '') ? path.resolve(arg('--base', '')) : null;   // sito di main da misurare alternato al ramo
const DUBBI = +arg('--dubbi', 0);
const GRUPPI = arg('--gruppi', '') ? arg('--gruppi', '').split(',') : null;   // solo alcuni scenari nel browser (durante il lavoro)
const mediana = a => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const arrot = v => Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
const log = (...a) => process.stderr.write(a.join(' ') + '\n');

async function nelBrowser() {
  const { avvia } = require('./server'), B = require('./browser');
  const srv = await avvia(SITO), sb = BASE ? await avvia(BASE) : null, browser = await B.apri(), giri = [], giriBase = [];
  const scenari = [
    ['avvio', 'avvio telefono, prima visita', (b, u) => B.avvio(b, u, 'telefono', 'prima')],
    ['avvio', 'avvio telefono, ritorno', (b, u) => B.avvio(b, u, 'telefono', 'ritorno')],
    ['avvio', 'avvio computer', (b, u) => B.avvio(b, u, 'computer', 'prima')],
    ['reattivita', 'reattività sul telefono', (b, u) => B.interazioni(b, u)],
    ['memoria', 'memoria', (b, u) => B.memoria(b, u)],
    ['tocco', 'primo tocco su rete mobile', (b, u) => B.primoTocco(b, u)],
    ['copertura', 'copertura', (b, u) => B.copertura(b, u)],
    ['riposo', 'riposo e DOM', (b, u) => B.riposo(b, u)],
  ].filter(([g]) => !GRUPPI || GRUPPI.includes(g));
  const prova = async (r, nome, f, u, chi) => {
    const t = Date.now();
    try { Object.assign(r, await f(browser, u)); log(`  ${nome}${chi} (${((Date.now() - t) / 1000).toFixed(0)} s)`); }
    catch (e) { log(`  ${nome}${chi}: NON MISURATO (${e.message.split('\n')[0]})`); }
  };
  const mediane = gg => {
    const chiavi = new Set(gg.flatMap(Object.keys)), out = {};
    for (const k of chiavi) { const v = gg.map(x => x[k]).filter(x => typeof x === 'number' && isFinite(x)); if (v.length) out[k] = arrot(mediana(v)); }
    return out;
  };
  const da = new Map(); // misura → lo scenario che la dà
  const durata = new Map(); // scenario → quanto dura (ms)
  try {
    const giro = async (g, di, scen) => {
      const r = {}, rb = {};
      // con la base: ogni scenario sul ramo e su main uno dopo l'altro, chi va per primo si alterna a ogni giro
      for (const [, nome, f] of scen) {
        const pre = `giro ${g + 1}/${di} · ${nome}`, prima = Object.keys(r), t = Date.now();
        if (!sb) await prova(r, pre, f, srv.base, '');
        else {
          const coppia = [[r, srv.base, ' · ramo'], [rb, sb.base, ' · main']];
          for (const [x, u, chi] of g % 2 ? coppia.reverse() : coppia) await prova(x, pre, f, u, chi);
        }
        for (const k of Object.keys(r)) if (!prima.includes(k)) da.set(k, nome);
        durata.set(nome, Date.now() - t);
      }
      giri.push(r); giriBase.push(rb);
    };
    for (let g = 0; g < GIRI; g++) await giro(g, GIRI, scenari);
    if (DUBBI && sb) {
      const r = mediane(giri), rb = mediane(giriBase);
      // da rifare: gli scenari non misurati e quelli con una misura che blocca oltre metà della sua tolleranza
      const incerti = new Set(Object.keys(r).filter(k => M[k]?.blocca === 'locale' && k in rb && margine(k, r[k], rb[k]) > 0.5).map(k => da.get(k)));
      const scen = scenari.filter(([, nome]) => incerti.has(nome) || ![...da.values()].includes(nome));
      if (scen.length) log(`  da ricontrollare: ${scen.map(s => s[1]).join(', ')}`);
      // gli scenari brevi si rifanno quattro volte tanto: «computer: home usabile» salta fra 150 e 330 ms anche a codice uguale
      // (due tempi possibili) e tre giri non bastano a dire chi è più lento
      const brevi = scen.filter(([, nome]) => durata.get(nome) < 12000), quanti = brevi.length ? DUBBI * 4 : DUBBI;
      for (let g = 0; g < quanti && scen.length; g++) await giro(GIRI + g, GIRI + quanti, g < DUBBI ? scen : brevi);
    }
  } finally { await browser.close(); await srv.chiudi(); if (sb) await sb.chiudi(); }
  return { ramo: mediane(giri), base: sb ? mediane(giriBase) : null };
}

// quanto è peggiorata (> 0) e quanto può peggiorare
const scarto = (d, v, rif) => [d.meglio === 'piu' ? rif - v : v - rif, Math.max(Math.abs(rif) * (d.tolleranza.rel || 0), d.tolleranza.abs || 0)];
// 0 = come prima, 1 = al limite
const margine = (id, v, rif) => { const [delta, amm] = scarto(M[id], v, rif); return delta <= 0 ? 0 : amm ? delta / amm : Infinity; };
function esito(id, v, rif) {
  const d = M[id]; if (!d || rif == null || d.meglio === 'mai') return { s: '·', peggio: false };
  const [delta, amm] = scarto(d, v, rif);
  if (delta > amm) { const blocca = d.blocca === 'sempre' || (d.blocca === 'locale' && !CI); return { s: blocca ? '✗' : '!', peggio: blocca }; }
  if (delta < -Math.max(amm, Math.abs(rif) * 0.05, 1e-9)) return { s: '★', peggio: false };   // migliorato in modo netto
  return { s: '✓', peggio: false };
}
const fmt = (v, u) => v == null ? '—' : (typeof v === 'number' ? v.toLocaleString('it-IT') : String(v)) + (u && u !== 'sì=1' ? ' ' + u : '');
const raggiunto = (d, v) => d.obiettivo == null || v == null ? null : d.obiettivo === 'tutti' ? false : d.meglio === 'piu' ? v >= d.obiettivo : v <= d.obiettivo;

(async () => {
  if (!fs.existsSync(path.join(SITO, 'index.html'))) { console.error(`manca il sito compilato in ${SITO} (python3 build.py --sito)`); process.exit(2); }
  if (BASE && !fs.existsSync(path.join(BASE, 'index.html'))) { console.error(`manca il sito di main in ${BASE} (tools/base-main.sh)`); process.exit(2); }
  log(`banco di misura · sito ${path.relative(ROOT, SITO) || SITO} · ${SOLO === 'statiche' ? 'solo statiche' : GIRI + ' giri nel browser'}${BASE && SOLO !== 'statiche' ? ', alternati con main' : ''}${CI ? ' · su GitHub' : ''}`);
  const t0 = Date.now();
  const valori = { ...statiche.tutte(SITO) };
  const cartelle = valori._cartelle; delete valori._cartelle;
  let diMain = null;   // misure nel browser di main, fatte ora sulla stessa macchina (con --base)
  if (SOLO !== 'statiche') { const b = await nelBrowser(); Object.assign(valori, b.ramo); diMain = b.base; }
  const rif = fs.existsSync(RIF) ? JSON.parse(fs.readFileSync(RIF, 'utf8')) : { valori: {} };
  // con la base, le misure nel browser si confrontano con main misurato ora; quelle statiche restano sul riferimento
  const confronto = id => (diMain && id in diMain ? [diMain[id], 'main'] : [rif.valori[id], 'rif.']);

  // tabella per gruppi
  const gruppi = {}; for (const id of Object.keys(M)) (gruppi[id.split('.')[0]] ||= []).push(id);
  const TIT = { peso: 'Peso', codice: 'Codice', stile: 'Stile', repo: 'Repository', avvio: 'Avvio', reattivita: 'Reattività (telefono)', memoria: 'Memoria', tocco: 'Primo tocco su rete mobile', copertura: 'Copertura', riposo: 'Riposo', dom: 'DOM della home' };
  const peggiorate = [], righe = []; let ok = 0, tot = 0;
  for (const [g, ids] of Object.entries(gruppi)) {
    const presenti = ids.filter(id => id in valori); if (!presenti.length) continue;
    righe.push(`\n${TIT[g] || g}`);
    for (const id of presenti) {
      const d = M[id], v = valori[id], [r, chi] = confronto(id), e = esito(id, v, r), ra = raggiunto(d, v);
      if (e.peggio) peggiorate.push(`${d.nome}: ${fmt(v, d.unita)} (${chi === 'main' ? 'main misurato ora' : 'riferimento'} ${fmt(r, d.unita)})`);
      if (ra !== null) { tot++; if (ra) ok++; }
      righe.push(`  ${e.s} ${d.nome.padEnd(52)} ${fmt(v, d.unita).padStart(13)}   ${chi.padEnd(4)} ${fmt(r, d.unita).padStart(13)}   obiettivo ${(d.obiettivo == null ? '—' : fmt(d.obiettivo, d.unita) + (d.fase != null ? ' (fase ' + d.fase + ')' : '')).padEnd(20)}${ra ? ' ✔' : ''}`);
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
