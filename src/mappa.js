import { aggiungiStile } from './app/fondamenta.js';
import { librerie, pako } from './app/librerie.js';
import {
  APezzi,
  COL,
  archivi,
  archivio,
  arco,
  bbox,
  confini,
  fonti,
  libreria,
  regioneDi,
  rombo,
  sagoma,
  scuro,
  sorgenti,
  stile,
  zoneFC,
} from './mappa/fonti-stile.js';
import STILE_DEL_MODULO from './stile/moduli/mappa.css';
aggiungiStile(STILE_DEL_MODULO, 'mappa');
/* ---------- Mappa stradale: dall'Italia intera fino al numero civico ----------
   La mappa si disegna nel browser (MapLibre GL) con lo stile del prodotto, dalle tessere vettoriali di OpenStreetMap
   (formato PMTiles, Protomaps). L'Italia d'insieme è dentro il programma; strade ed edifici vengono dalla «mappa
   dettagliata» (una cartella sul dispositivo o, sul sito, i file della mappa accanto alle pagine).
   Gli indirizzi dei clienti si cercano nell'indice dei civici di OpenStreetMap, una provincia per file, sempre sul
   dispositivo: nessun indirizzo viene mai inviato a un servizio. */
// ---- indirizzi: stesse regole di tools/indirizzi_it.py ----
const ABBR = {
  v: 'via',
  vle: 'viale',
  pza: 'piazza',
  pzza: 'piazza',
  ple: 'piazzale',
  cso: 'corso',
  str: 'strada',
  loc: 'localita',
  fraz: 'frazione',
  vic: 'vicolo',
  lgo: 'largo',
  sp: 'strada provinciale',
  ss: 'strada statale',
};
const PUNT = { 'v.le': 'viale', 'p.zza': 'piazza', 'p.za': 'piazza', 'p.le': 'piazzale', 'c.so': 'corso', 'l.go': 'largo', 'p.tta': 'piazzetta' };
const TIPI = new Set([
  'via',
  'viale',
  'piazza',
  'piazzale',
  'piazzetta',
  'corso',
  'largo',
  'vicolo',
  'strada',
  'localita',
  'frazione',
  'contrada',
  'borgo',
  'salita',
  'lungomare',
  'lungotevere',
  'galleria',
  'viottolo',
  'traversa',
  'rione',
  'calle',
  'campo',
  'fondamenta',
  'stradone',
  'circonvallazione',
  'vico',
  'parco',
  'passaggio',
  'rampa',
  'regione',
  'provinciale',
  'statale',
]);
const norm = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
function viaNorm(s) {
  s = String(s || '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\b(v\.le|p\.zza|p\.za|p\.le|c\.so|l\.go|p\.tta)(?![a-z])/g, m => PUNT[m]);
  return norm(s)
    .flatMap(t => (ABBR[t] || t).split(' '))
    .join(' ');
}
const civNorm = s =>
  String(s || '')
    .toLowerCase()
    .replace(/bis/g, 'b')
    .replace(/ter/g, 't')
    .replace(/[^0-9a-z]/g, '');
// «Via Roma, 10/A», «V.le Mazzini n. 5 int. 3», «Via XX Settembre 5», «Località Pieve snc» → via e civico
function separa(s) {
  let t = String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
  // interno, scala, piano… solo dopo un numero civico: «Piazza della Scala 5» e «Via Lorenzo Lotto 12» restano interi
  t = t
    .replace(/(\d[0-9a-z/]*)[,\s-]+(?:int(?:erno)?|scala|sc|piano|p|pal(?:azzina)?|edificio|ed|lotto)\.?\s*[a-z0-9]{1,4}\s*$/i, '$1')
    .replace(/[,\s-]+(c\/o|presso)\b.*$/i, '');
  t = t.replace(/[,\s]+(snc|s\.n\.c\.?|s\.n\.?|senza numero)\s*$/i, '');
  if (/\bkm\.?\s*\d/i.test(t)) return { via: t.replace(/[,\s]+km\.?\s*[\d.,]+\s*$/i, '').trim(), civ: '' };
  const m = t.match(/^(.*?\D)[,\s]+(?:n\.?|n°|nr\.?|num\.?|civ\.?|numero)?\s*(\d{1,4}(?:\s*\/\s*[a-z0-9]{1,3}|\s*[a-z](?![a-z])|\s*(?:bis|ter)\b)?)\s*$/i);
  return m ? { via: m[1].replace(/[,\s]+$/, '').trim(), civ: m[2] } : { via: t, civ: '' };
}
const STOP = new Set(['di', 'del', 'della', 'dei', 'delle', 'degli', 'da', 'e', 'd', 'dell', 'l', 'lo', 'la', 'il', 'al', 'alla', 'ai']);
const sig = toks => toks.filter(t => !TIPI.has(t) && !STOP.has(t));
// somiglianza tra due nomi per gli errori di battitura (distanza di Damerau: due lettere scambiate sono un solo errore)
function simil(a, b) {
  if (a === b) return 1;
  const m = a.length,
    n = b.length;
  if (!m || !n) return 0;
  const d = Array.from({ length: m + 1 }, (_, i) => {
    const r = new Array(n + 1).fill(0);
    r[0] = i;
    return r;
  });
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return 1 - d[m][n] / Math.max(m, n);
}

// ---- indice dei civici: una provincia per file ({comuni:{"Nome|PR":[[via, lon, lat, "civ:dlon,dlat;…"],…]}}) ----
const indici = new Map(); // sigla → Promise<indice|null>
function comuneIdx(I, chiave) {
  const rows = I.comuni[chiave];
  if (!rows) return null;
  return (I._c[chiave] ||= { rows, per: new Map(rows.map(r => [r[0], r])), tok: rows.map(r => [r, r[0].split(' ')]) });
}
function trovaVia(C, q) {
  if (C.per.has(q)) return C.per.get(q);
  const qt = q.split(' '),
    qs = sig(qt),
    tipoQ = TIPI.has(qt[0]) ? qt[0] : '';
  if (!qs.length) return null;
  let best = null,
    bs = 0,
    pari = false;
  const qj = qs.join(' ');
  for (const [r, ct] of C.tok) {
    const tipoC = TIPI.has(ct[0]) ? ct[0] : '',
      cs = sig(ct);
    if ((tipoQ && tipoC && tipoQ !== tipoC) || !cs.length) continue;
    // parole della fattura tutte nel nome della via (anche le iniziali: «G. Garibaldi» → «Giuseppe Garibaldi») o viceversa;
    // mai i pezzi di parola: «Via Roma» non è «Via Romagnosi»
    const dentro = (A, B) => A.every(w => B.some(x => x === w || (w.length === 1 && /[a-z]/.test(w) && x[0] === w)));
    // il cognome o il nome principale (l'ultima parola) deve coincidere: «Via dei Ciclamini Turchesi» non è «Via dei Ciclamini»
    const ultima = qs[qs.length - 1] === cs[cs.length - 1];
    let s = 0;
    if (ultima && dentro(qs, cs)) s = 0.7 + (0.3 * qs.length) / cs.length;
    else if (ultima && dentro(cs, qs) && qs.length - cs.length <= 2) s = 0.6 + (0.3 * cs.length) / qs.length;
    else if (qj.length >= 6) {
      const v = simil(qj, cs.join(' '));
      if (v >= 0.84) s = v * 0.8;
    }
    if (!s) continue;
    if (s > bs + 1e-9) {
      best = r;
      bs = s;
      pari = false;
    } else if (Math.abs(s - bs) < 1e-9 && r[0] !== best[0]) pari = true;
  }
  // due vie diverse ugualmente probabili: meglio il centro del Comune che la via sbagliata
  return bs && !pari ? best : null;
}
function civici(r) {
  if (r._civ) return r._civ;
  const m = new Map();
  if (r[3])
    for (const p of r[3].split(';')) {
      const [n, d] = p.split(':'),
        [dx, dy] = d.split(',');
      m.set(n, [r[1] + +dx, r[2] + +dy]);
    }
  return (r._civ = m);
}
// un indirizzo → posizione. prec: 'civico' (trovato), 'stimato' (tra i civici vicini della stessa via), 'via' (sulla via), null
function cerca(I, comune, prov, indirizzo) {
  if (!I || !comune) return null;
  const C = comuneIdx(I, `${comune}|${prov}`);
  if (!C) return null;
  const { via, civ } = separa(indirizzo),
    r = trovaVia(C, viaNorm(via));
  if (!r) return null;
  const mid = { lon: r[1] / 1e6, lat: r[2] / 1e6, prec: 'via', via: r[0] };
  if (!civ) return mid;
  const M = civici(r),
    cn = civNorm(civ),
    n = parseInt(cn, 10);
  const ok = p => ({ lon: p[0] / 1e6, lat: p[1] / 1e6, via: r[0] });
  if (M.has(cn)) return { ...ok(M.get(cn)), prec: 'civico' };
  if (M.has(String(n))) return { ...ok(M.get(String(n))), prec: 'civico' };
  if (!Number.isFinite(n) || !M.size) return mid;
  // civico mancante: tra i due più vicini con la stessa parità (lo stesso lato della strada), altrimenti il più vicino
  const nums = [...M.entries()].map(([k, p]) => [parseInt(k, 10), p]).filter(x => Number.isFinite(x[0]));
  const pari = nums.filter(x => x[0] % 2 === n % 2),
    L = pari.length >= 2 ? pari : nums;
  let lo = null,
    hi = null;
  for (const x of L) {
    if (x[0] < n && (!lo || x[0] > lo[0])) lo = x;
    if (x[0] > n && (!hi || x[0] < hi[0])) hi = x;
  }
  if (lo && hi && hi[0] - lo[0] <= 60) {
    const f = (n - lo[0]) / (hi[0] - lo[0]);
    return { lon: (lo[1][0] + (hi[1][0] - lo[1][0]) * f) / 1e6, lat: (lo[1][1] + (hi[1][1] - lo[1][1]) * f) / 1e6, prec: 'stimato', via: r[0] };
  }
  const v = lo && hi ? (n - lo[0] < hi[0] - n ? lo : hi) : lo || hi;
  return v && Math.abs(v[0] - n) <= 30 ? { ...ok(v[1]), prec: 'stimato' } : mid;
}

// ---- fonti dei dati della mappa ----
// L'Italia intera si vede sempre (mappa d'insieme); strade ed edifici si leggono solo per le province dove ci sono
// clienti, un archivio per provincia, e di ogni archivio solo i pezzi delle zone guardate.
// sito: window.OFFICINA_MAPPA = {civici: '/mappa/civici/', base: '/mappa/province/', province: {PR: {n, pezzo}}} (tools/sitegen.py)
// dispositivo: la cartella «mappa-italia» (insieme.pmtiles, province/PR.pmtiles, civici/PR.json.gz); va bene anche un
// unico italia.pmtiles con tutta l'Italia
export const cartella = { tessere: null, insieme: null, province: new Map(), civici: new Map(), nome: '' };
export const sito = () => window.OFFICINA_MAPPA || null;
export const haDettaglio = () => !!(cartella.tessere || cartella.province.size || (sito()?.province && Object.keys(sito().province).length));
const dettaglioDi = pr => !!(cartella.tessere || cartella.province.has(pr) || sito()?.province?.[pr]);
const haCivici = () => cartella.civici.size > 0 || !!sito()?.civici;
async function gunzipJson(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(u));
  if (typeof DecompressionStream !== 'undefined')
    return JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  await librerie('pako');
  return JSON.parse(new TextDecoder().decode(pako.ungzip(u)));
}
function indice(prov) {
  if (!prov) return Promise.resolve(null);
  if (indici.has(prov)) return indici.get(prov);
  const p = (async () => {
    try {
      const f = cartella.civici.get(prov);
      let buf = null;
      if (f) buf = await f.arrayBuffer();
      else if (sito()?.civici) {
        const r = await fetch(sito().civici + prov + '.json.gz');
        if (r.ok) buf = await r.arrayBuffer();
      }
      if (!buf) return null;
      const I = await gunzipJson(buf);
      I._c = {};
      return I;
    } catch {
      return null;
    }
  })();
  indici.set(prov, p);
  return p;
}
// cartella scelta: i file per nome (funziona con la scelta di una cartella intera o di più file)
function usaFile(files) {
  let n = 0;
  for (const f of files) {
    const nome = (f.webkitRelativePath || f.name).toLowerCase();
    const pv = nome.match(/(?:^|\/)([a-z]{2})\.pmtiles$/);
    if (pv) {
      cartella.province.set(pv[1].toUpperCase(), f);
      archivi.delete(pv[1].toUpperCase());
      n++;
    } else if (/(?:^|\/)insieme\.pmtiles$/.test(nome)) {
      cartella.insieme = f;
      n++;
    } else if (nome.endsWith('.pmtiles') && (!cartella.tessere || f.size > cartella.tessere.size)) {
      cartella.tessere = f;
      n++;
    }
    const m = nome.match(/(?:^|\/)([a-z]{2})\.json(\.gz)?$/);
    if (m) {
      cartella.civici.set(m[1].toUpperCase(), f);
      indici.delete(m[1].toUpperCase());
      n++;
    }
  }
  if (files[0]?.webkitRelativePath) cartella.nome = files[0].webkitRelativePath.split('/')[0];
  sorgenti.fontiP = null;
  return n;
}
// Chrome ed Edge: la cartella si ricorda (il browser chiede il permesso alla volta successiva)
const IDB = () =>
  new Promise((ok, ko) => {
    const r = indexedDB.open('file360-mappa', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
async function salvaCartella(hd) {
  try {
    const db = await IDB();
    await new Promise(ok => {
      const t = db.transaction('h', 'readwrite');
      t.objectStore('h').put(hd, 'cartella');
      t.oncomplete = ok;
      t.onerror = ok;
    });
  } catch {}
}
async function cartellaRicordata() {
  try {
    const db = await IDB();
    return await new Promise(ok => {
      const r = db.transaction('h').objectStore('h').get('cartella');
      r.onsuccess = () => ok(r.result || null);
      r.onerror = () => ok(null);
    });
  } catch {
    return null;
  }
}
async function leggiHandle(hd) {
  const files = [];
  async function giro(d, pre) {
    for await (const [nome, x] of d.entries()) {
      if (x.kind === 'file' && /\.(pmtiles|json\.gz)$/i.test(nome)) {
        const f = await x.getFile();
        Object.defineProperty(f, 'webkitRelativePath', { value: pre + nome });
        files.push(f);
      } else if (x.kind === 'directory' && pre.split('/').length < 4) await giro(x, pre + nome + '/');
    }
  }
  await giro(hd, hd.name + '/');
  return usaFile(files);
}
async function riprendi(chiedi = false) {
  if (cartella.tessere || cartella.province.size || cartella.civici.size) return true;
  const hd = await cartellaRicordata();
  if (!hd) return false;
  try {
    let p = await hd.queryPermission({ mode: 'read' });
    if (p !== 'granted' && chiedi) p = await hd.requestPermission({ mode: 'read' });
    if (p !== 'granted') return false;
    return (await leggiHandle(hd)) > 0;
  } catch {
    return false;
  }
}
async function scegliCartella() {
  if (window.showDirectoryPicker) {
    try {
      const hd = await window.showDirectoryPicker({ id: 'file360-mappa', mode: 'read' });
      const n = await leggiHandle(hd);
      if (n) salvaCartella(hd);
      return n;
    } catch (e) {
      if (e?.name === 'AbortError') return 0;
    }
  }
  return new Promise(ok => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', multiple: true });
    inp.setAttribute('webkitdirectory', '');
    inp.addEventListener('change', () => ok(usaFile([...inp.files])));
    inp.addEventListener('cancel', () => ok(0));
    inp.click();
  });
}
const ricordata = async () => !!(await cartellaRicordata());

/* disegna la mappa in «box». punti: [{id, tipo: 'c' cliente | 'f' fornitore, nome, lon, lat, f (valore), prec, prov, tip()}];
     sede: {lon, lat, nome}|null; province: le sigle delle province con clienti o fornitori (il dettaglio si legge solo lì);
     provVal: {sigla: {nome, c, nc, f, nf}} per la provincia sotto il puntatore. Restituisce i comandi della mappa
     oppure lancia un errore (niente WebGL, libreria mancante). */
async function disegna(box, { punti, sede, province = [], provSede = null, provVal = {}, onPunto, onZona, onProv, vista, tipi = 'tutti', raggi = true }) {
  const ml = await libreria();
  // tutto in una regione: si vede solo la regione, con il dettaglio di tutte le sue province e senza la mappa
  // d'insieme (se il dettaglio c'è); in due o più regioni, tutta l'Italia
  const regs = new Set(province.map(regioneDi).filter(Boolean)),
    regione = regs.size === 1 ? [...regs][0] : null;
  const provReg = regione ? Object.keys(window.MAPPA_RISORSE.confini.reg).filter(p => regioneDi(p) === regione) : [];
  const soloDett = !!regione && !cartella.tessere && provReg.every(dettaglioDi);
  const F = await fonti(!soloDett);
  if (!F) throw new Error('Mappa non disponibile.');
  sorgenti.attive = regione
    ? [...province, ...provReg.filter(p => !province.includes(p))]
    : [...province, ...(provSede && !province.includes(provSede) ? [provSede] : [])];
  sorgenti.attive.forEach(pr => {
    if (dettaglioDi(pr)) archivio(pr);
  }); // intestazioni in anticipo: il primo ingrandimento è subito pronto
  const tema = scuro() ? 'scuro' : 'chiaro',
    C = COL[tema],
    quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tutti = punti,
    mostra = tipi,
    k = 1; // k: crescita dei punti all'apertura (0 → 1)
  const visibili = () => tutti.filter(p => mostra === 'tutti' || (mostra === 'fornitori' ? p.tipo === 'f' : p.tipo !== 'f'));
  const fcDi = P => ({
    type: 'FeatureCollection',
    features: P.map(p => ({
      type: 'Feature',
      properties: {
        id: p.id,
        nome: p.nome,
        t: p.tipo === 'f' ? 'f' : 'c',
        f: Math.max(0, p.f),
        fc: p.tipo === 'f' ? 0 : Math.max(0, p.f),
        ff: p.tipo === 'f' ? Math.max(0, p.f) : 0,
        a: p.prec === 'comune' || p.prec === 'cap' || p.prec === 'provincia' ? 1 : 0,
      },
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
    })),
  });
  const smDi = P => Math.sqrt(Math.max(1, ...P.map(p => p.f)));
  const raggioG = (sm, k) => ['*', k, ['interpolate', ['linear'], ['sqrt', ['get', 'f']], 0, 13, sm * 2, 34]];
  const raggioP = (sm, k) => [
    'interpolate',
    ['linear'],
    ['zoom'],
    5,
    ['*', k, ['interpolate', ['linear'], ['sqrt', ['get', 'f']], 0, 4, sm, 12]],
    15,
    ['*', k, ['interpolate', ['linear'], ['sqrt', ['get', 'f']], 0, 7, sm, 16]],
  ];
  const colP = ['case', ['==', ['get', 't'], 'f'], C.f, C.p];
  let sm = smDi(visibili());
  const conClienti = [...new Set(province)],
    senza = Object.keys(confini()).filter(s => !conClienti.includes(s) && (!regione || provReg.includes(s)));
  const anelliReg = regione ? sagoma(regione) : [],
    bbReg = regione
      ? anelliReg.flat().reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90])
      : null;
  const inizio =
    vista ||
    (bbReg
      ? [
          [bbReg[0], bbReg[1]],
          [bbReg[2], bbReg[3]],
        ]
      : [
          [6.6, 36.6],
          [18.5, 47.1],
        ]);
  const map = new ml.Map({
    container: box,
    style: stile(F, tema, bbox(sorgenti.attive.filter(dettaglioDi)), soloDett ? 6 : 8),
    bounds: inizio,
    fitBoundsOptions: { padding: 28 },
    maxZoom: 19,
    minZoom: 4,
    maxPitch: 60,
    attributionControl: { compact: false },
    dragRotate: false,
    pitchWithRotate: false,
    cooperativeGestures: false,
    renderWorldCopies: false,
    fadeDuration: 180,
    antialias: true,
    locale: {
      'NavigationControl.ZoomIn': 'Ingrandisci',
      'NavigationControl.ZoomOut': 'Rimpicciolisci',
      'NavigationControl.ResetBearing': 'Orienta a nord',
      'FullscreenControl.Enter': 'Schermo intero',
      'FullscreenControl.Exit': 'Esci dallo schermo intero',
      'ScaleControl.Meters': 'm',
      'ScaleControl.Kilometers': 'km',
      'Map.Title': 'Mappa',
      'Marker.Title': 'Segnaposto',
      'Popup.Close': 'Chiudi',
      'AttributionControl.ToggleAttribution': 'Fonti della mappa',
      'GlobeControl.Enable': 'Globo',
      'GlobeControl.Disable': 'Piano',
    },
  });
  map.touchZoomRotate.disableRotation();
  // rotella del mouse: zoom morbido e reattivo, centrato sul puntatore; tastiera: frecce, + e −
  map.scrollZoom.enable({ around: 'pointer' });
  map.scrollZoom.setWheelZoomRate(1 / 300);
  map.scrollZoom.setZoomRate(1 / 80);
  if (bbReg) {
    const w = bbReg[2] - bbReg[0],
      hh = bbReg[3] - bbReg[1];
    map.setMaxBounds([
      [bbReg[0] - w * 0.35, bbReg[1] - hh * 0.35],
      [bbReg[2] + w * 0.35, bbReg[3] + hh * 0.35],
    ]);
    map.setMinZoom(Math.max(4, map.getZoom() - 0.9));
  }
  map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new ml.FullscreenControl(), 'top-right');
  map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-left');
  map.getCanvas().setAttribute('aria-label', 'Mappa di clienti e fornitori: ingrandisci con la rotella o con + e −, trascina per spostarti');
  await new Promise((ok, ko) => {
    map.once('load', ok);
    map.once('error', e => {
      if (!map.loaded()) ko(e.error || new Error('Mappa non disponibile.'));
    });
    setTimeout(ok, 15000);
  });
  map.addImage('sede', rombo(C.sede, C.pb), { pixelRatio: 2 });
  // le zone: province senza nessuno velate ingrandendo, province con clienti o fornitori con un contorno luminoso;
  // al passaggio del puntatore la provincia s'illumina e dice quanto vale
  // confini semplificati per il disegno (tolerance): a schermo identici, con molti meno vertici da riempire a ogni fotogramma
  map.addSource('zone-spente', { type: 'geojson', data: zoneFC(senza), tolerance: 1.6 });
  map.addSource('zone-vendita', { type: 'geojson', data: zoneFC(conClienti), promoteId: 's', tolerance: 1.6 });
  if (regione && anelliReg.length) {
    map.addSource('fuori', {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-179, -85],
              [179, -85],
              [179, 85],
              [-179, 85],
              [-179, -85],
            ],
            ...anelliReg.map(r => [...r].reverse()),
          ],
        },
      },
    });
    map.addSource('regione', {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: anelliReg.map(r => [r]) } },
    });
    map.addLayer({
      id: 'regione-ombra',
      type: 'line',
      source: 'regione',
      paint: { 'line-color': C.zona, 'line-blur': 14, 'line-width': 18, 'line-opacity': 0.22, 'line-translate': [0, 6] },
    });
    map.addLayer({ id: 'regione-fuori', type: 'fill', source: 'fuori', paint: { 'fill-color': C.vuoto, 'fill-opacity': 1 } });
    map.addLayer({
      id: 'regione-bordo',
      type: 'line',
      source: 'regione',
      paint: { 'line-color': C.zona, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.4, 12, 2.4], 'line-opacity': 0.85 },
    });
  }
  map.addLayer({
    id: 'zone-velo',
    type: 'fill',
    source: 'zone-spente',
    paint: { 'fill-color': C.spento, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0, 7, 0.5, 11, 0.6, 12.5, 0] },
  });
  map.addLayer({
    id: 'zone-luce',
    type: 'fill',
    source: 'zone-vendita',
    maxzoom: 12,
    paint: {
      'fill-color': C.zona,
      'fill-opacity': [
        'interpolate',
        ['linear'],
        ['zoom'],
        4,
        ['case', ['boolean', ['feature-state', 'su'], false], 0.13, 0],
        10,
        ['case', ['boolean', ['feature-state', 'su'], false], 0.08, 0],
        12,
        0,
      ],
    },
  });
  map.addLayer({
    id: 'zone-alone',
    type: 'line',
    source: 'zone-vendita',
    paint: {
      'line-color': C.zona,
      'line-blur': 5,
      'line-width': ['interpolate', ['linear'], ['zoom'], 4, 4, 10, 10],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.18, 9, 0.22, 12.5, 0],
    },
  });
  map.addLayer({
    id: 'zone-bordo',
    type: 'line',
    source: 'zone-vendita',
    paint: {
      'line-color': C.zona,
      'line-width': [
        'interpolate',
        ['linear'],
        ['zoom'],
        4,
        ['case', ['boolean', ['feature-state', 'su'], false], 2.4, 0.6],
        10,
        ['case', ['boolean', ['feature-state', 'su'], false], 2.8, 1.4],
      ],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.4, 9, 0.7, 12.5, 0],
    },
  });
  // collegamenti con la sede: archi che partono dalla sede all'apertura, poi restano leggeri; spariscono ingrandendo
  // (linee semplici: la crescita iniziale si fa accorciando gli archi nei dati, poi restano ferme e leggere da disegnare)
  const archiDi = (P, prog = 1) => ({
    type: 'FeatureCollection',
    features: sede
      ? P.filter(p => Math.abs(p.lon - sede.lon) + Math.abs(p.lat - sede.lat) > 0.02).map(p => {
          const a = arco([sede.lon, sede.lat], [p.lon, p.lat]),
            n = Math.max(2, Math.ceil(a.length * prog));
          return {
            type: 'Feature',
            properties: { t: p.tipo === 'f' ? 'f' : 'c', w: Math.sqrt(Math.max(0, p.f)) },
            geometry: { type: 'LineString', coordinates: a.slice(0, n) },
          };
        })
      : [],
  });
  let conRaggi = raggi && !!sede,
    animA = 0;
  map.addSource('raggi', { type: 'geojson', data: archiDi([]) });
  for (const [t, col] of [
    ['c', C.p],
    ['f', C.f],
  ])
    map.addLayer({
      id: 'raggi-' + t,
      type: 'line',
      source: 'raggi',
      maxzoom: 10.5,
      filter: ['==', ['get', 't'], t],
      layout: { 'line-cap': 'round' },
      paint: {
        'line-color': col,
        'line-width': ['interpolate', ['linear'], ['get', 'w'], 0, 0.7, sm, 2.6],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.42, 8, 0.32, 10.5, 0],
      },
    });
  const lancia = () => {
    cancelAnimationFrame(animA);
    const src = map.getSource('raggi'),
      V = conRaggi ? visibili() : [];
    if (!V.length || quieto()) {
      src.setData(archiDi(V));
      return;
    }
    const t0 = performance.now(),
      ms = 1100;
    const passo = t => {
      const x = Math.max(0, Math.min(1, (t - t0) / ms));
      try {
        src.setData(archiDi(V, 1 - Math.pow(1 - x, 3)));
      } catch {
        return;
      }
      if (x < 1) animA = requestAnimationFrame(passo);
    };
    animA = requestAnimationFrame(passo);
  };
  // punti e gruppi: i gruppi hanno il colore di chi vale di più dentro, con un anello dell'altro colore se ci sono entrambi
  map.addSource('clienti', {
    type: 'geojson',
    data: fcDi(visibili()),
    generateId: true,
    cluster: true,
    clusterMaxZoom: 14,
    clusterRadius: 44,
    clusterProperties: { f: ['+', ['get', 'f']], fc: ['+', ['get', 'fc']], ff: ['+', ['get', 'ff']] },
  });
  const magF = ['>', ['get', 'ff'], ['get', 'fc']];
  map.addLayer({
    id: 'gruppi-anello',
    type: 'circle',
    source: 'clienti',
    filter: ['all', ['has', 'point_count'], ['>', ['get', 'fc'], 0], ['>', ['get', 'ff'], 0]],
    paint: {
      'circle-color': 'rgba(0,0,0,0)',
      'circle-stroke-color': ['case', magF, C.p, C.f],
      'circle-stroke-width': 3.5,
      'circle-radius': ['+', raggioG(sm, 1), 3],
    },
  });
  map.addLayer({
    id: 'gruppi',
    type: 'circle',
    source: 'clienti',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': ['case', magF, C.clf, C.cl],
      'circle-opacity': 0.92,
      'circle-stroke-color': C.pb,
      'circle-stroke-width': ['case', ['boolean', ['feature-state', 'su'], false], 3.5, 2],
      'circle-radius': raggioG(sm, 1),
    },
  });
  map.addLayer({
    id: 'gruppi-n',
    type: 'symbol',
    source: 'clienti',
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Medium'], 'text-size': 13, 'text-allow-overlap': true },
    paint: { 'text-color': C.clt },
  });
  map.addLayer({
    id: 'punti',
    type: 'circle',
    source: 'clienti',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': ['case', ['==', ['get', 'a'], 1], C.app, colP],
      'circle-stroke-color': ['case', ['==', ['get', 'a'], 1], colP, C.pb],
      'circle-stroke-width': ['case', ['boolean', ['feature-state', 'su'], false], 4, ['==', ['get', 'a'], 1], 3, 2],
      'circle-radius': raggioP(sm, 1),
      'circle-pitch-alignment': 'map',
    },
  });
  map.addLayer({
    id: 'punti-sel',
    type: 'circle',
    source: 'clienti',
    filter: ['==', ['get', 'id'], ''],
    paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': C.sede, 'circle-stroke-width': 3, 'circle-radius': 20, 'circle-pitch-alignment': 'map' },
  });
  map.addLayer({
    id: 'punti-nome',
    type: 'symbol',
    source: 'clienti',
    minzoom: 12.5,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'text-field': ['get', 'nome'],
      'text-font': ['Noto Sans Medium'],
      'text-size': 12.5,
      'text-offset': [0, 1.5],
      'text-anchor': 'top',
      'text-max-width': 12,
      'text-optional': true,
    },
    paint: { 'text-color': C.lab, 'text-halo-color': C.halo, 'text-halo-width': 1.6 },
  });
  if (sede) {
    map.addSource('sede', {
      type: 'geojson',
      data: { type: 'Feature', properties: { nome: sede.nome }, geometry: { type: 'Point', coordinates: [sede.lon, sede.lat] } },
    });
    map.addLayer({
      id: 'sede',
      type: 'symbol',
      source: 'sede',
      layout: {
        'icon-image': 'sede',
        'icon-allow-overlap': true,
        'icon-size': 1,
        'text-field': 'Sede',
        'text-font': ['Noto Sans Medium'],
        'text-size': 12,
        'text-offset': [0, 1.4],
        'text-anchor': 'top',
        'text-optional': true,
      },
      paint: { 'text-color': C.lab, 'text-halo-color': C.halo, 'text-halo-width': 1.6 },
    });
  }
  // all'apertura i punti crescono (gli archi partono insieme), poi la mappa resta ferma: nessun ridisegno continuo
  let animK = 0;
  const raggiPunti = () => {
    try {
      map.setPaintProperty('punti', 'circle-radius', raggioP(sm, k));
      map.setPaintProperty('gruppi', 'circle-radius', raggioG(sm, k));
      map.setPaintProperty('gruppi-anello', 'circle-radius', ['+', raggioG(sm, k), 3]);
    } catch {}
  };
  const cresci = () => {
    cancelAnimationFrame(animK);
    if (quieto()) {
      k = 1;
      raggiPunti();
      return;
    }
    const t0 = performance.now(),
      ms = 650;
    const passo = t => {
      const x = Math.max(0, Math.min(1, (t - t0) / ms));
      k = x < 1 ? 0.15 + 0.85 * (1 - Math.pow(1 - x, 3)) * (1 + 0.12 * Math.sin(x * Math.PI)) : 1;
      raggiPunti();
      if (x < 1) animK = requestAnimationFrame(passo);
    };
    animK = requestAnimationFrame(passo);
  };
  const pop = new ml.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'vd-pop', maxWidth: '280px' });
  const riquadro = (P = visibili()) => {
    if (bbReg) return new ml.LngLatBounds([bbReg[0], bbReg[1]], [bbReg[2], bbReg[3]]);
    const b = P.reduce((b, p) => b.extend([p.lon, p.lat]), new ml.LngLatBounds());
    if (sede) b.extend([sede.lon, sede.lat]);
    return b;
  };
  const testo = (cls, t) => {
    const e = document.createElement(cls === 'b' ? 'b' : 'div');
    if (cls && cls !== 'b') e.className = cls;
    e.textContent = t;
    return e;
  };
  const eu = v => Math.round(v).toLocaleString('it-IT') + ' €';

  // passaggio del puntatore: il punto si ingrandisce, il gruppo dice chi c'è dentro, la provincia s'illumina
  let suP = null,
    suG = null,
    suZ = null;
  const stato = (src, id, on) => {
    if (id != null)
      try {
        map.setFeatureState({ source: src, id }, { su: on });
      } catch {}
  };
  map.on('mousemove', 'punti', e => {
    if (occupata(e)) return;
    map.getCanvas().style.cursor = 'pointer';
    const f = e.features[0];
    if (suP !== f.id) {
      stato('clienti', suP, false);
      suP = f.id;
      stato('clienti', suP, true);
    }
    const p = tutti.find(x => x.id === f.properties.id);
    if (p) pop.setLngLat(f.geometry.coordinates).setDOMContent(p.tip()).addTo(map);
  });
  map.on('mouseleave', 'punti', () => {
    map.getCanvas().style.cursor = '';
    stato('clienti', suP, false);
    suP = null;
    pop.remove();
  });
  map.on('mousemove', 'gruppi', async e => {
    if (occupata(e)) return;
    map.getCanvas().style.cursor = 'pointer';
    const f = e.features[0],
      cid = f.properties.cluster_id;
    if (suG === f.id) return;
    stato('clienti', suG, false);
    suG = f.id;
    stato('clienti', suG, true);
    let foglie = [];
    try {
      foglie = await map.getSource('clienti').getClusterLeaves(cid, 400, 0);
    } catch {}
    if (suG !== f.id) return;
    const c = foglie.filter(x => x.properties.t !== 'f'),
      g = foglie.filter(x => x.properties.t === 'f'),
      top = [...foglie]
        .sort((a, b) => b.properties.f - a.properties.f)
        .slice(0, 4)
        .map(x => x.properties.nome);
    const d = testo('vd-popt', '');
    d.append(
      testo(
        'b',
        [c.length ? `${c.length} ${c.length === 1 ? 'cliente' : 'clienti'}` : '', g.length ? `${g.length} ${g.length === 1 ? 'fornitore' : 'fornitori'}` : '']
          .filter(Boolean)
          .join(' · '),
      ),
    );
    if (c.length) d.append(testo('', `Vendite ${eu(f.properties.fc)}`));
    if (g.length) d.append(testo('', `Acquisti ${eu(f.properties.ff)}`));
    d.append(testo('muted', top.join(' · ') + (foglie.length > 4 ? '…' : '')), testo('muted small', 'Tocca per ingrandire'));
    pop.setLngLat(f.geometry.coordinates).setDOMContent(d).addTo(map);
  });
  map.on('mouseleave', 'gruppi', () => {
    map.getCanvas().style.cursor = '';
    stato('clienti', suG, false);
    suG = null;
    pop.remove();
  });
  map.on('click', 'gruppi', async e => {
    const f = e.features[0];
    const z = await map.getSource('clienti').getClusterExpansionZoom(f.properties.cluster_id);
    map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.3, 18), duration: quieto() ? 0 : 650 });
  });
  map.on('click', 'punti', e => {
    const id = e.features[0].properties.id;
    onPunto?.(id);
  });
  const sopraPunto = pt => map.queryRenderedFeatures(pt, { layers: ['punti', 'gruppi'] }).length > 0;
  const occupata = e => e.originalEvent?.buttons || map.isMoving(); // mentre si trascina o si ingrandisce, niente lavoro in più
  map.on('mousemove', 'zone-luce', e => {
    if (occupata(e)) return;
    if (map.getZoom() > 11.5 || sopraPunto(e.point)) {
      if (suZ) {
        stato('zone-vendita', suZ, false);
        suZ = null;
        if (!suP && !suG) pop.remove();
      }
      return;
    }
    const s = e.features[0].properties.s;
    if (suZ !== s) {
      stato('zone-vendita', suZ, false);
      suZ = s;
      stato('zone-vendita', s, true);
    }
    const v = provVal[s] || {},
      d = testo('vd-popt', '');
    d.append(testo('b', `${v.nome || s} (${s})`));
    if (v.nc) d.append(testo('', `${v.nc} ${v.nc === 1 ? 'cliente' : 'clienti'} · ${eu(v.c)}`));
    if (v.nf) d.append(testo('', `${v.nf} ${v.nf === 1 ? 'fornitore' : 'fornitori'} · ${eu(v.f)}`));
    d.append(testo('muted small', 'Tocca per inquadrarla'));
    pop.setLngLat(e.lngLat).setDOMContent(d).addTo(map);
  });
  map.on('mouseleave', 'zone-luce', () => {
    stato('zone-vendita', suZ, false);
    suZ = null;
    if (!suP && !suG) pop.remove();
  });
  const inquadraProv = s => {
    const b = bbox([s]);
    if (b)
      map.fitBounds(
        [
          [b[0], b[1]],
          [b[2], b[3]],
        ],
        { padding: 36, duration: quieto() ? 0 : 900, maxZoom: 11 },
      );
  };
  map.on('click', 'zone-luce', e => {
    if (sopraPunto(e.point) || map.getZoom() > 11.5) return;
    const s = e.features[0].properties.s;
    pop.remove();
    inquadraProv(s);
    onProv?.(s);
  });
  // l'elenco «nella zona che vedi» si aggiorna appena la mappa si ferma, fuori dal fotogramma del movimento
  let zonaT = 0;
  const zonaPresto = () => {
    clearTimeout(zonaT);
    zonaT = setTimeout(zona, 140);
  };
  const zona = () => {
    const b = map.getBounds();
    onZona?.(
      visibili().filter(p => b.contains([p.lon, p.lat])),
      map.getZoom(),
      [
        [b.getWest(), b.getSouth()],
        [b.getEast(), b.getNorth()],
      ],
    );
  };
  map.on('moveend', zonaPresto);
  zona();
  // durante zoom e trascinamenti l'alone sfocato delle province e gli archi (i livelli più cari da disegnare) si tolgono;
  // tornano appena la mappa si ferma: il movimento resta fluido anche sui computer senza scheda grafica
  const LEGGERI = ['zone-alone', 'raggi-c', 'raggi-f'];
  let leggero = false;
  const vis = v => {
    for (const l of LEGGERI)
      try {
        map.setLayoutProperty(l, 'visibility', v);
      } catch {}
  };
  map.on('movestart', e => {
    if (!e.originalEvent && !map.isZooming() && !map.dragPan.isActive()) return;
    if (!leggero) {
      leggero = true;
      vis('none');
    }
  });
  map.on('moveend', () => {
    if (leggero) {
      leggero = false;
      vis('visible');
    }
  });
  // allontanandosi, la vista torna dritta
  map.on('zoomend', () => {
    if (map.getZoom() < 13.5 && (map.getPitch() > 1 || Math.abs(map.getBearing()) > 1)) map.easeTo({ pitch: 0, bearing: 0, duration: 700 });
  });
  // il punto scelto pulsa tre volte, poi l'anello resta fermo (la mappa non si ridisegna di continuo)
  let selId = '',
    anim = 0,
    t0 = 0;
  const fermo = () => {
    anim = 0;
    try {
      map.setPaintProperty('punti-sel', 'circle-radius', 20);
      map.setPaintProperty('punti-sel', 'circle-stroke-opacity', 1);
    } catch {}
  };
  const pulsa = t => {
    if (!selId) return fermo();
    t0 ||= t;
    const e = t - t0;
    if (e > 2400) return fermo();
    const q = (1 - Math.cos((e / 800) * 2 * Math.PI)) / 2;
    try {
      map.setPaintProperty('punti-sel', 'circle-radius', 20 + 9 * q);
      map.setPaintProperty('punti-sel', 'circle-stroke-opacity', 1 - 0.65 * q);
    } catch {
      anim = 0;
      return;
    }
    anim = requestAnimationFrame(pulsa);
  };
  const seleziona = id => {
    selId = id || '';
    map.setFilter('punti-sel', ['==', ['get', 'id'], selId]);
    cancelAnimationFrame(anim);
    t0 = 0;
    anim = 0;
    if (selId && !quieto()) anim = requestAnimationFrame(pulsa);
  };
  // il giro dei principali: la mappa vola da uno all'altro mostrando la scheda; si ferma al primo gesto
  let giroT = 0,
    giroOn = false,
    giroFine = null;
  const fermaGiro = () => {
    if (!giroOn) return;
    giroOn = false;
    clearTimeout(giroT);
    map.off('mousedown', fermaGiro);
    map.off('wheel', fermaGiro);
    map.off('touchstart', fermaGiro);
    giroFine?.();
  };
  const vola = (id, { scheda = false, zoom = null } = {}) => {
    const p = tutti.find(x => x.id === id);
    if (!p) return;
    seleziona(id);
    const vicino = p.prec === 'civico' || p.prec === 'stimato',
      z = zoom ?? (vicino ? 17.2 : p.prec === 'via' ? 15.5 : 12.5),
      d3 = zoom == null && vicino && haDettaglio() && dettaglioDi(p.prov) && !quieto();
    map.flyTo({
      center: [p.lon, p.lat],
      zoom: zoom ?? Math.max(map.getZoom(), z),
      pitch: d3 ? 52 : 0,
      bearing: d3 ? -18 : 0,
      speed: 1.4,
      curve: 1.5,
      essential: true,
      ...(quieto() ? { duration: 0 } : {}),
    });
    if (scheda)
      map.once('moveend', () => {
        if (selId === id) pop.setLngLat([p.lon, p.lat]).setDOMContent(p.tip()).addTo(map);
      });
  };
  cresci();
  lancia();
  return {
    map,
    dettaglio: haDettaglio(),
    province: (regione ? provReg : conClienti).filter(dettaglioDi),
    regione,
    soloRegione: soloDett,
    vola: id => vola(id),
    tutta(anim = false) {
      const b = riquadro();
      if (b.isEmpty()) return;
      map.fitBounds(b, { padding: bbReg ? 28 : 40, maxZoom: 15, duration: anim && !quieto() ? 900 : 0, pitch: 0, bearing: 0 });
    },
    sede() {
      if (sede)
        map.flyTo({
          center: [sede.lon, sede.lat],
          zoom: Math.max(map.getZoom(), 12.5),
          pitch: 0,
          bearing: 0,
          speed: 1.4,
          ...(quieto() ? { duration: 0 } : {}),
        });
    },
    provincia: inquadraProv,
    // quali punti mostrare: tutti, solo i clienti o solo i fornitori
    mostra(t) {
      mostra = t;
      const V = visibili();
      sm = smDi(V);
      map.getSource('clienti').setData(fcDi(V));
      for (const l of ['raggi-c', 'raggi-f']) map.setPaintProperty(l, 'line-width', ['interpolate', ['linear'], ['get', 'w'], 0, 0.7, sm, 2.6]);
      pop.remove();
      cresci();
      lancia();
      zona();
    },
    raggi(on) {
      conRaggi = on && !!sede;
      lancia();
    },
    get conRaggi() {
      return conRaggi;
    },
    giro(ids, { pausa = 3200, onPasso = null, onFine = null } = {}) {
      fermaGiro();
      const lista = ids.filter(id => tutti.some(p => p.id === id));
      if (!lista.length) return;
      giroOn = true;
      giroFine = onFine;
      let i = 0;
      map.on('mousedown', fermaGiro);
      map.on('wheel', fermaGiro);
      map.on('touchstart', fermaGiro);
      const passo = () => {
        if (!giroOn) return;
        if (i >= lista.length) {
          fermaGiro();
          this.tutta(true);
          return;
        }
        const id = lista[i++];
        onPasso?.(id, i, lista.length);
        vola(id, { scheda: true, zoom: 11.2 });
        map.once('moveend', () => {
          if (giroOn) giroT = setTimeout(passo, pausa);
        });
      };
      passo();
    },
    fermaGiro,
    get inGiro() {
      return giroOn;
    },
    aggiorna(P) {
      tutti = P;
      const V = visibili();
      sm = smDi(V);
      map.getSource('clienti').setData(fcDi(V));
      cancelAnimationFrame(animA);
      map.getSource('raggi').setData(archiDi(conRaggi ? V : []));
      raggiPunti();
      zona();
    },
    seleziona,
    chiudi() {
      selId = '';
      fermaGiro();
      clearTimeout(zonaT);
      cancelAnimationFrame(anim);
      cancelAnimationFrame(animK);
      cancelAnimationFrame(animA);
      pop.remove();
      map.remove();
    },
  };
}
const webgl = () => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
};

export const Mappa = {
  APezzi,
  libreria,
  separa,
  viaNorm,
  civNorm,
  cerca,
  indice,
  haDettaglio,
  dettaglioDi,
  haCivici,
  usaFile,
  scegliCartella,
  riprendi,
  ricordata,
  disegna,
  webgl,
  cartella,
  confini,
  _reset() {
    indici.clear();
    archivi.clear();
    sorgenti.fontiP = null;
  },
};
