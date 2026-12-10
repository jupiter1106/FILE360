import { Blocchi, librerie, pako, testoAPezzi } from '../app/librerie.js';
import { GEO_IT } from '../geo-it.js';
import { cartella, haDettaglio, sito } from '../mappa.js';
/* Mappa: tessere, fonti, stile, confini delle province, collegamenti dalla sede e colori */
// ---- tessere: sul sito in pezzi (nessun file oltre i limiti dell'hosting), sul dispositivo dal file ----
export class APezzi {
  constructor(t) {
    this.t = t;
    this.cache = new Map();
  }
  getKey() {
    return this.t.nome;
  }
  async pezzo(i, a, b, signal) {
    const url = this.t.base + String(i).padStart(4, '0') + '.bin';
    const hit = this.cache.get(i);
    if (hit) return hit.slice(a, b + 1);
    const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` }, signal });
    if (r.status === 206) return r.arrayBuffer();
    if (!r.ok) throw new Error('mappa non raggiungibile');
    const all = await r.arrayBuffer();
    this.cache.set(i, all);
    if (this.cache.size > 6) this.cache.delete(this.cache.keys().next().value);
    return all.slice(a, b + 1);
  }
  async getBytes(off, len, signal) {
    const P = this.t.pezzo,
      out = new Uint8Array(len);
    let k = 0;
    while (k < len) {
      const o = off + k,
        i = Math.floor(o / P),
        a = o - i * P,
        b = Math.min(P - 1, a + (len - k) - 1);
      const part = new Uint8Array(await this.pezzo(i, a, b, signal));
      out.set(part, k);
      k += part.length;
      if (!part.length) break;
    }
    return { data: out.buffer };
  }
}

// scritte anche dal resto della mappa (cartella scelta, disegno): per questo in un oggetto
export const sorgenti = {
  fontiP: null, // le fonti della mappa, preparate una volta (si rifanno se cambia la cartella)
  attive: [], // province con clienti (in ordine di importanza)
};

let lib = null,
  protocollo = null;

export const archivi = new Map(); // provincia → Promise<{p: PMTiles, bbox}|null>

let intero = null; // l'Italia intera, se c'è

export function archivio(pr) {
  if (archivi.has(pr)) return archivi.get(pr);
  const pm = (async () => {
    let src = null;
    const f = cartella.province.get(pr),
      m = sito()?.province?.[pr];
    if (f) src = new pmtiles.FileSource(f);
    else if (m) src = new APezzi({ base: sito().base + pr + '/', nome: 'provincia-' + pr, pezzo: m.pezzo });
    if (!src) return null;
    try {
      const p = new pmtiles.PMTiles(src),
        h = await p.getHeader();
      return { p, bbox: [h.minLon, h.minLat, h.maxLon, h.maxLat] };
    } catch {
      return null;
    }
  })();
  archivi.set(pr, pm);
  return pm;
}

// riquadro di una tessera (lon/lat)
const tbox = (z, x, y) => {
  const n = 2 ** z,
    lon = v => (v / n) * 360 - 180,
    lat = v => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / n))) * 180) / Math.PI;
  return [lon(x), lat(y + 1), lon(x + 1), lat(y)];
};

const incrocia = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export async function libreria() {
  if (lib) return lib;
  await Blocchi.esegui(Blocchi.el('mappa'));
  if (!window.maplibregl || !window.MAPPA_RISORSE) throw new Error('Mappa non disponibile in questa versione.');
  const R = window.MAPPA_RISORSE;
  if (!document.getElementById('mappa-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'mappa-css', textContent: R.css }));
  // caratteri: un blocco compresso con l'indice (build.py); il corsivo e i caratteri mancanti diventano il normale
  let glifiP = null;
  const glifiBin = () =>
    (glifiP ||= (async () => {
      const bin = atob(R.glifi.gz),
        u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return typeof DecompressionStream !== 'undefined'
        ? new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
        : (await librerie('pako'), pako.ungzip(u));
    })());
  maplibregl.addProtocol('glifi', async p => {
    const m = p.url.match(/^glifi:\/\/([^/]+)\/(\d+-\d+)/);
    if (!m) return { data: new ArrayBuffer(0) };
    let k = decodeURIComponent(m[1]).split(',')[0].trim().toLowerCase().replace(/\s+/g, '-') + '-' + m[2];
    if (!R.glifi.idx[k]) k = 'noto-sans-regular-' + m[2];
    const e = R.glifi.idx[k];
    if (!e) return { data: new ArrayBuffer(0) };
    const all = await glifiBin();
    return { data: all.slice(e[0], e[0] + e[1]).buffer };
  });
  protocollo = new pmtiles.Protocol();
  maplibregl.addProtocol('pmtiles', protocollo.tile);
  // il dettaglio: ogni tessera dall'archivio della provincia che la contiene, solo tra le province con clienti
  maplibregl.addProtocol('dettaglio', async (params, ctl) => {
    const m = params.url.match(/^dettaglio:\/\/(\d+)\/(\d+)\/(\d+)/),
      z = +m[1],
      x = +m[2],
      y = +m[3];
    try {
      if (intero) {
        const r = await intero.getZxy(z, x, y, ctl?.signal);
        return { data: r?.data || new ArrayBuffer(0) };
      }
      const bb = tbox(z, x, y);
      for (const pr of sorgenti.attive) {
        const a = await archivio(pr);
        if (!a || !incrocia(a.bbox, bb)) continue;
        const r = await a.p.getZxy(z, x, y, ctl?.signal);
        if (r?.data?.byteLength) return { data: r.data };
      }
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
    }
    return { data: new ArrayBuffer(0) };
  });
  return (lib = maplibregl);
}

async function inlineBytes(name) {
  const el = document.getElementById('lazy-' + name);
  if (!el) {
    const u = window.OFFICINA_DATA?.[name];
    if (!u) return null;
    const r = await fetch(u);
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  }
  const bin = atob(testoAPezzi(el).trim()),
    u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u;
  await librerie('pako');
  return pako.ungzip(u);
}

// le fonti: l'Italia d'insieme (cartella, sito o incorporata) e, se c'è, il dettaglio
export function fonti(conInsieme = true) {
  if (!conInsieme)
    return (async () => {
      intero = null;
      if (cartella.tessere) {
        try {
          const p = new pmtiles.PMTiles(new pmtiles.FileSource(cartella.tessere));
          await p.getHeader();
          intero = p;
        } catch {}
      }
      return { insieme: null };
    })();
  return (sorgenti.fontiP ||= (async () => {
    intero = null;
    if (cartella.tessere) {
      try {
        const p = new pmtiles.PMTiles(new pmtiles.FileSource(cartella.tessere));
        await p.getHeader();
        intero = p;
      } catch {}
    }
    let p = null;
    if (cartella.insieme) {
      try {
        p = new pmtiles.PMTiles(new pmtiles.FileSource(cartella.insieme));
        await p.getHeader();
      } catch {
        p = null;
      }
    }
    if (!p) {
      const u = await inlineBytes('mappaitalia');
      if (!u) return null;
      p = new pmtiles.PMTiles(new pmtiles.FileSource(new File([u], 'italia-insieme.pmtiles')));
    }
    protocollo.add(p);
    const hd = await p.getHeader();
    return { insieme: 'pmtiles://' + p.source.getKey(), maxIns: hd.maxZoom };
  })());
}

export const scuro = () => {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
};

const ATTR =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · <a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a>';

const EDIFICI = { chiaro: '#d9cffb', scuro: '#352d66' };

// lo stile: gli strati dell'Italia d'insieme e, sopra, gli stessi strati del dettaglio (dove c'è, copre l'insieme);
// gli edifici del dettaglio si alzano in 3D ingrandendo
export function stile(F, tema, bounds, minDett = 8) {
  const L = window.MAPPA_RISORSE.stile.layers[tema],
    dett = haDettaglio();
  const copia = (l, src, pre) => {
    const o = { ...l, id: pre + l.id };
    if (l.source) o.source = src;
    return o;
  };
  const layers = F.insieme ? L.map(l => copia(l, 'insieme', 'i_')) : L.filter(l => l.type === 'background').map(l => copia(l, null, 'i_'));
  if (dett)
    for (const l of L) {
      if (l.type === 'background') continue;
      layers.push(copia(l, 'dettaglio', 'd_'));
      if (l.id === 'buildings')
        layers.push({
          id: 'd_edifici3d',
          type: 'fill-extrusion',
          source: 'dettaglio',
          'source-layer': l['source-layer'],
          minzoom: 15,
          filter: l.filter || ['all'],
          paint: {
            'fill-extrusion-color': EDIFICI[tema],
            'fill-extrusion-opacity': 0.92,
            'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
            'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 16.2, ['coalesce', ['get', 'height'], 9]],
          },
        });
    }
  const sources = F.insieme ? { insieme: { type: 'vector', url: F.insieme, attribution: ATTR } } : {};
  if (dett)
    sources.dettaglio = {
      type: 'vector',
      tiles: ['dettaglio://{z}/{x}/{y}'],
      minzoom: intero ? 0 : minDett,
      maxzoom: 14,
      ...(bounds && !intero ? { bounds } : {}),
      ...(F.insieme ? {} : { attribution: ATTR }),
    };
  // l'orizzonte, quando la vista è inclinata: una foschia nei colori del prodotto
  const sky =
    tema === 'scuro'
      ? {
          'sky-color': '#0f0c22',
          'horizon-color': '#221c47',
          'fog-color': '#141127',
          'fog-ground-blend': 0.55,
          'horizon-fog-blend': 0.7,
          'sky-horizon-blend': 0.6,
          'atmosphere-blend': 0,
        }
      : {
          'sky-color': '#ece6ff',
          'horizon-color': '#f7f5ff',
          'fog-color': '#f3f0fe',
          'fog-ground-blend': 0.55,
          'horizon-fog-blend': 0.7,
          'sky-horizon-blend': 0.6,
          'atmosphere-blend': 0,
        };
  return {
    version: 8,
    glyphs: 'glifi://{fontstack}/{range}',
    sources,
    layers,
    sky,
    light: { anchor: 'viewport', color: '#ffffff', intensity: tema === 'scuro' ? 0.25 : 0.35, position: [1.2, 200, 35] },
  };
}

// confini delle province (GEO_IT, gli stessi della vista per province) in lon/lat: per illuminare le zone con clienti
let confiniC = null;

const anello = f => {
  const r = [];
  let x = 0,
    y = 0;
  for (let i = 0; i < f.length; i += 2) {
    x += f[i];
    y += f[i + 1];
    r.push([x / 1e4, y / 1e4]);
  }
  return r;
};

export const regioneDi = pr => window.MAPPA_RISORSE?.confini?.reg?.[pr] || null;

export const sagoma = rn => (window.MAPPA_RISORSE?.confini?.regioni?.[rn] || []).map(anello);

export function confini() {
  if (confiniC) return confiniC;
  // confini precisi (80 m) dalla libreria della mappa: anelli in decimillesimi di grado, a differenze
  const RC = window.MAPPA_RISORSE?.confini?.province;
  if (RC) {
    confiniC = {};
    for (const [sig, rings] of Object.entries(RC)) confiniC[sig] = rings.map(anello);
    return confiniC;
  }
  const G = typeof GEO_IT !== 'undefined' ? GEO_IT : null;
  if (!G) return (confiniC = {});
  const P = G.proj,
    Y0 = Math.log(Math.tan(Math.PI / 4 + (P.lat1 * Math.PI) / 360));
  const ll = (x, y) => [
    +(P.lon0 + ((x / P.k) * 180) / Math.PI).toFixed(5),
    +(((2 * Math.atan(Math.exp(Y0 - y / P.k)) - Math.PI / 2) * 180) / Math.PI).toFixed(5),
  ];
  const out = {};
  for (const [sig, p] of Object.entries(G.province)) {
    // percorsi «M x y l dx dy … z» (tools/geo_it.py): un anello per sottopercorso
    const anelli = [];
    let ring = null,
      x = 0,
      y = 0,
      cmd = 'M',
      num = [];
    const chiudi = () => {
      if (ring && ring.length > 2) anelli.push([...ring, ring[0]]);
      ring = null;
    };
    for (const t of p.d.match(/[MmLlZz]|-?\d*\.?\d+/g) || []) {
      if (/[A-Za-z]/.test(t)) {
        if (/[Zz]/.test(t)) chiudi();
        else cmd = t;
        continue;
      }
      num.push(+t);
      if (num.length < 2) continue;
      const [a, b] = num;
      num = [];
      if (cmd === 'M' || cmd === 'm') {
        chiudi();
        x = cmd === 'M' ? a : x + a;
        y = cmd === 'M' ? b : y + b;
        ring = [ll(x, y)];
        cmd = cmd === 'M' ? 'L' : 'l';
      } else {
        if (cmd === 'L') {
          x = a;
          y = b;
        } else {
          x += a;
          y += b;
        }
        (ring ||= []).push(ll(x, y));
      }
    }
    chiudi();
    out[sig] = anelli;
  }
  return (confiniC = out);
}

export const zoneFC = sigle => ({
  type: 'FeatureCollection',
  features: sigle
    .filter(s => confini()[s]?.length)
    .map(s => ({ type: 'Feature', properties: { s }, geometry: { type: 'MultiPolygon', coordinates: confini()[s].map(r => [r]) } })),
});

export const bbox = sigle => {
  let b = null;
  for (const s of sigle)
    for (const r of confini()[s] || [])
      for (const [x, y] of r) b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y];
  return b && [b[0] - 0.05, b[1] - 0.05, b[2] + 0.05, b[3] + 0.05];
};

// collegamenti dalla sede: un arco leggero verso ogni cliente o fornitore (curvo, perché le linee dritte si sovrappongono)
export function arco(a, b, n = 28) {
  const [x0, y0] = a,
    [x1, y1] = b,
    dx = x1 - x0,
    dy = y1 - y0,
    d = Math.hypot(dx, dy) || 1,
    k = Math.min(0.22, 0.6 / Math.sqrt(d + 0.2)) * d;
  const cx = (x0 + x1) / 2 - (dy / d) * k,
    cy = (y0 + y1) / 2 + (dx / d) * k,
    out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    out.push([u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1]);
  }
  return out;
}

// simbolo della sede: un rombo
export function rombo(col, bordo) {
  const s = 44,
    c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.beginPath();
  g.moveTo(s / 2, 3);
  g.lineTo(s - 3, s / 2);
  g.lineTo(s / 2, s - 3);
  g.lineTo(3, s / 2);
  g.closePath();
  g.fillStyle = col;
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = bordo;
  g.stroke();
  return g.getImageData(0, 0, s, s);
}

// clienti viola (il colore del prodotto), fornitori arancio (lo stesso dei grafici degli acquisti)
export const COL = {
  chiaro: {
    p: '#4a1fe0',
    f: '#c85f0e',
    pb: '#ffffff',
    cl: '#2c1888',
    clf: '#a24a08',
    clt: '#ffffff',
    app: '#ffffff',
    sede: '#15122e',
    lab: '#241a52',
    halo: '#ffffff',
    spento: '#f1eefb',
    zona: '#5b2eff',
    vuoto: '#faf9ff',
  },
  scuro: {
    p: '#b9a6ff',
    f: '#f0954a',
    pb: '#141127',
    cl: '#8f74ff',
    clf: '#e07b2c',
    clt: '#0f0c22',
    app: '#141127',
    sede: '#f1edff',
    lab: '#f1edff',
    halo: '#141127',
    spento: '#0d0b1c',
    zona: '#a78bfa',
    vuoto: '#100d22',
  },
};
