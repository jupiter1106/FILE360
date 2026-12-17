#!/usr/bin/env node
// Dati della mappa stradale fuori da git (roadmap, fase 4.3).
//
// Le tessere di strade ed edifici per provincia (1,8 GB) e gli indirizzi per provincia (41 MB) non stanno nel
// repository: sono i file di una release di GitHub (gratuita, nessun limite di spazio o di traffico, file < 2 GiB).
// Nel repository resta solo l'elenco, dati/mappa/mappa.json: per ogni file il nome nella release, i byte e l'impronta
// SHA-256, e la configurazione delle province che la build scrive nel sito (window.OFFICINA_MAPPA).
//
//   node tools/mappa.mjs scarica [cartella]    scarica ciò che manca (predefinita: dati/mappa; Vercel: dist/sito/mappa)
//                                              e controlla l'impronta di ogni file scaricato. FILE360_MAPPA=no salta.
//   node tools/mappa.mjs controlla [cartella]  tutti i file ci sono e hanno l'impronta dell'elenco?
//   node tools/mappa.mjs elenco TAG [cartella]  dopo aver rifatto le tessere (tools/mappa_dati.py, build.py): scrive
//                                              dati/mappa/mappa.json per la release TAG dai file della cartella
//                                              (predefinita: dist/sito/mappa). Nessuna rete.
//   node tools/mappa.mjs carica [cartella]     crea la release dell'elenco e vi carica i file che mancano, dopo aver
//                                              controllato che siano quelli dell'elenco. Serve GITHUB_TOKEN con il
//                                              permesso di scrivere i contenuti; lo usa .github/workflows/mappa.yml.
//
// Vercel esegue `scarica dist/sito/mappa` alla fine della build (tools/vercel-build.sh): se un file non arriva o non ha
// l'impronta giusta la build fallisce e resta pubblicata la versione precedente, mai un sito senza mappa.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ELENCO = path.join(ROOT, 'dati', 'mappa', 'mappa.json');
const REPO = 'jupiter1106/file360';
const PARALLELI = 8;

const impronta = file =>
  new Promise((ok, ko) => {
    const h = createHash('sha256');
    fs.createReadStream(file)
      .on('data', d => h.update(d))
      .on('end', () => ok(h.digest('hex')))
      .on('error', ko);
  });
const attendi = ms => new Promise(r => setTimeout(r, ms));
const mb = n => (n / 1048576).toFixed(0) + ' MB';

async function aGruppi(voci, fn) {
  let i = 0;
  const errori = [];
  await Promise.all(
    Array.from({ length: PARALLELI }, async () => {
      while (i < voci.length) {
        const v = voci[i++];
        try {
          await fn(v);
        } catch (e) {
          errori.push(`${v[0]}: ${e.message}`);
        }
      }
    }),
  );
  return errori;
}

function leggiElenco() {
  return JSON.parse(fs.readFileSync(ELENCO, 'utf8'));
}

async function scaricaUno(url, dest, atteso) {
  for (let tentativo = 1; ; tentativo++) {
    try {
      const r = await fetch(url, { redirect: 'follow' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      const h = createHash('sha256').update(buf).digest('hex');
      if (buf.length !== atteso.byte || h !== atteso.sha256) throw new Error(`file diverso dall'elenco (${buf.length} byte, ${h.slice(0, 12)}…)`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest + '.parziale', buf);
      fs.renameSync(dest + '.parziale', dest);
      return buf.length;
    } catch (e) {
      if (tentativo >= 4) throw e;
      await attendi(1000 * 2 ** tentativo);
    }
  }
}

async function scarica(cartella) {
  if (/^(no|0|false)$/i.test(process.env.FILE360_MAPPA || '')) {
    console.log('mappa: FILE360_MAPPA=no, non scarico nulla');
    return 0;
  }
  const el = leggiElenco();
  const voci = Object.entries(el.file);
  const manca = voci.filter(([rel, f]) => {
    try {
      return fs.statSync(path.join(cartella, rel)).size !== f.byte;
    } catch {
      return true;
    }
  });
  // in locale i file possono essere già in sito/mappa (pubblicazioni di prima della fase 4.3): si collegano, se identici
  const altrove = path.join(ROOT, 'sito', 'mappa');
  let collegati = 0;
  if (path.resolve(cartella) !== altrove)
    for (let i = manca.length - 1; i >= 0; i--) {
      const [rel, f] = manca[i],
        src = path.join(altrove, rel),
        dst = path.join(cartella, rel);
      try {
        if (fs.statSync(src).size !== f.byte || (await impronta(src)) !== f.sha256) continue;
      } catch {
        continue;
      }
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.rmSync(dst, { force: true });
      try {
        fs.linkSync(src, dst);
      } catch {
        fs.copyFileSync(src, dst);
      }
      manca.splice(i, 1);
      collegati++;
    }
  if (collegati) console.log(`mappa: ${collegati} file presi da sito/mappa`);
  const tot = manca.reduce((a, [, f]) => a + f.byte, 0);
  console.log(`mappa: ${voci.length - manca.length} file già presenti, ne scarico ${manca.length} (${mb(tot)}) dalla release ${el.rilascio}`);
  const t0 = Date.now();
  let fatti = 0;
  const errori = await aGruppi(manca, async ([rel, f]) => {
    await scaricaUno((process.env.FILE360_MAPPA_BASE || el.base) + f.nome, path.join(cartella, rel), f);
    if (++fatti % 100 === 0) console.log(`mappa: ${fatti}/${manca.length}`);
  });
  if (errori.length) {
    console.error(`mappa: ${errori.length} file non scaricati, per esempio:\n  ${errori.slice(0, 5).join('\n  ')}`);
    return 1;
  }
  console.log(`mappa: pronta in ${cartella} (${voci.length} file, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return 0;
}

async function controlla(cartella) {
  const el = leggiElenco();
  const voci = Object.entries(el.file);
  const sbagli = await aGruppi(voci, async ([rel, f]) => {
    const p = path.join(cartella, rel);
    if (!fs.existsSync(p)) throw new Error('manca');
    if ((await impronta(p)) !== f.sha256) throw new Error('impronta diversa');
  });
  if (sbagli.length) {
    console.error(`mappa: ${sbagli.length} file su ${voci.length} mancanti o diversi, per esempio:\n  ${sbagli.slice(0, 5).join('\n  ')}`);
    return 1;
  }
  console.log(`mappa: ${voci.length} file identici all'elenco in ${cartella}`);
  return 0;
}

function token() {
  if (!process.env.GITHUB_TOKEN) throw new Error('serve GITHUB_TOKEN con il permesso di scrivere i contenuti del repository');
  return process.env.GITHUB_TOKEN;
}

async function gh(metodo, url, corpo, tipo = 'application/json') {
  const r = await fetch(url.startsWith('http') ? url : `https://api.github.com${url}`, {
    method: metodo,
    headers: { authorization: `Bearer ${token()}`, accept: 'application/vnd.github+json', 'content-type': tipo, 'x-github-api-version': '2022-11-28' },
    body: corpo === undefined ? undefined : tipo === 'application/json' ? JSON.stringify(corpo) : corpo,
  });
  if (!r.ok && r.status !== 404) throw new Error(`${metodo} ${url}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.status === 404 ? null : r.json();
}

async function elenca(tag, cartella) {
  if (!tag || !/^[\w.-]+$/.test(tag)) throw new Error('serve il nome della release, per esempio mappa-2026-12');
  const file = [];
  for (const sotto of ['civici', 'province']) {
    const radice = path.join(cartella, sotto);
    if (!fs.existsSync(radice)) throw new Error(`manca ${radice}: compila prima il sito con la mappa (python3 build.py --sito)`);
    for (const d of fs.readdirSync(radice, { recursive: true }).sort()) {
      const p = path.join(radice, d);
      if (fs.statSync(p).isFile()) file.push(`${sotto}/${d.split(path.sep).join('/')}`);
    }
  }
  if (file.length > 1000) throw new Error(`${file.length} file: una release ne tiene al massimo 1000`);
  // configurazione delle province per il sito: dai manifest.json scritti da tools/mappa_dati.py
  const province = {};
  for (const rel of file.filter(f => /^province\/[^/]+\/manifest\.json$/.test(f)).sort()) {
    const m = JSON.parse(fs.readFileSync(path.join(cartella, rel), 'utf8'));
    province[rel.split('/')[1]] = { n: m.n, pezzo: m.pezzo };
  }
  const voci = {};
  await aGruppi(
    file.map(f => [f]),
    async ([rel]) => {
      const p = path.join(cartella, rel);
      voci[rel] = { nome: rel.replace(/\//g, '-'), byte: fs.statSync(p).size, sha256: await impronta(p) };
    },
  );
  const elenco = {
    rilascio: tag,
    base: `https://github.com/${REPO}/releases/download/${tag}/`,
    province,
    file: Object.fromEntries(file.map(f => [f, voci[f]])),
  };
  // una riga per provincia e una per file: le differenze tra due release si leggono in git
  const righe = o =>
    Object.entries(o)
      .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
      .join(',\n');
  fs.writeFileSync(
    ELENCO,
    `{\n "rilascio": ${JSON.stringify(tag)},\n "base": ${JSON.stringify(elenco.base)},\n "province": {\n${righe(province)}\n },\n "file": {\n${righe(elenco.file)}\n }\n}\n`,
  );
  console.log(
    `mappa: elenco di ${file.length} file (${mb(file.reduce((a, f) => a + voci[f].byte, 0))}) scritto in ${path.relative(ROOT, ELENCO)}; ora \`carica\``,
  );
  return 0;
}

async function carica(cartella) {
  const el = leggiElenco();
  const tag = el.rilascio;
  const voci = Object.entries(el.file);
  // prima di caricare: ogni file della cartella è quello dell'elenco
  if ((await controlla(cartella)) !== 0) return 1;
  let rel = await gh('GET', `/repos/${REPO}/releases/tags/${tag}`);
  if (!rel)
    rel = await gh('POST', `/repos/${REPO}/releases`, {
      tag_name: tag,
      name: `Dati della mappa stradale (${tag})`,
      body: 'Tessere di strade ed edifici per provincia e indirizzi per provincia, scaricati da Vercel a ogni pubblicazione (`node tools/mappa.mjs scarica dist/sito/mappa`). Elenco con le impronte: `dati/mappa/mappa.json`. Dati © OpenStreetMap contributors, ODbL 1.0.',
      make_latest: 'false',
    });
  const presenti = new Map();
  for (let pagina = 1; ; pagina++) {
    const a = await gh('GET', `/repos/${REPO}/releases/${rel.id}/assets?per_page=100&page=${pagina}`);
    for (const x of a) presenti.set(x.name, x);
    if (a.length < 100) break;
  }
  const daCaricare = voci.filter(([, f]) => presenti.get(f.nome)?.size !== f.byte || presenti.get(f.nome)?.state !== 'uploaded');
  console.log(`mappa: release ${tag}, ${voci.length - daCaricare.length} file già caricati, ne carico ${daCaricare.length}`);
  let fatti = 0;
  const errori = await aGruppi(daCaricare, async ([relp, f]) => {
    for (let tentativo = 1; ; tentativo++) {
      try {
        const vecchio = presenti.get(f.nome);
        if (vecchio) {
          await gh('DELETE', `/repos/${REPO}/releases/assets/${vecchio.id}`);
          presenti.delete(f.nome);
        }
        const nuovo = await gh(
          'POST',
          `https://uploads.github.com/repos/${REPO}/releases/${rel.id}/assets?name=${encodeURIComponent(f.nome)}`,
          fs.readFileSync(path.join(cartella, relp)),
          'application/octet-stream',
        );
        if (nuovo?.name !== f.nome) throw new Error(`GitHub ha chiamato il file ${nuovo?.name}`);
        break;
      } catch (e) {
        if (tentativo >= 4) throw e;
        await attendi(2000 * 2 ** tentativo);
      }
    }
    if (++fatti % 50 === 0) console.log(`mappa: caricati ${fatti}/${daCaricare.length}`);
  });
  if (errori.length) {
    console.error(`mappa: ${errori.length} file non caricati:\n  ${errori.slice(0, 5).join('\n  ')}\nRiprova: i file già caricati non si ricaricano.`);
    return 1;
  }
  console.log(`mappa: release ${tag} completa (${voci.length} file)`);
  return 0;
}

const [cmd, a, b] = process.argv.slice(2);
const cart = (x, pred) => path.resolve(ROOT, x || pred);
const azioni = {
  scarica: () => scarica(cart(a, 'dati/mappa')),
  controlla: () => controlla(cart(a, 'dati/mappa')),
  elenco: () => elenca(a, cart(b, 'dist/sito/mappa')),
  carica: () => carica(cart(a, 'dist/sito/mappa')),
};
if (!azioni[cmd]) {
  console.error('uso: node tools/mappa.mjs scarica|controlla|carica [cartella] · elenco TAG [cartella]');
  process.exit(2);
}
azioni[cmd]().then(
  c => process.exit(c),
  e => {
    console.error('mappa: ' + e.message);
    process.exit(1);
  },
);
