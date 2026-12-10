/* Archivio sul dispositivo (IndexedDB) e impronta SHA-256 */
/* =====================================================================
   Archivio locale (IndexedDB) condiviso: progetti, versioni, risultati, registro delle attività.
   Tutto resta in questo browser; niente viene inviato altrove.
   ===================================================================== */
export const Store = (() => {
  const NAME = 'officina',
    VER = 2;
  const STORES = { ripresa: null, attivita: { keyPath: 'id', autoIncrement: true }, progetti: { keyPath: 'id' }, blobs: null };
  let dbp = null;
  const db = () =>
    (dbp ||= new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB non disponibile'));
      let r;
      try {
        r = indexedDB.open(NAME, VER);
      } catch (e) {
        return rej(e);
      }
      r.onupgradeneeded = () => {
        for (const [n, o] of Object.entries(STORES)) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, o || undefined);
      };
      r.onsuccess = () => {
        const d = r.result;
        d.onversionchange = () => {
          d.close();
          dbp = null;
        };
        res(d);
      };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('Archivio locale bloccato da un’altra scheda di file360'));
    }));
  db().catch(() => {
    dbp = null;
  });
  // una richiesta in una transazione; si risolve a transazione conclusa (dati davvero scritti)
  async function op(store, mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const r = fn(t.objectStore(store));
      t.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
      t.onerror = t.onabort = () => rej(t.error || new Error('Archivio locale: operazione non riuscita'));
    });
  }
  const get = (s, k) => op(s, 'readonly', o => o.get(k));
  const put = (s, v, k) => op(s, 'readwrite', o => (k === undefined ? o.put(v) : o.put(v, k)));
  const del = (s, k) => op(s, 'readwrite', o => o.delete(k));
  const all = s => op(s, 'readonly', o => o.getAll());
  const keys = s => op(s, 'readonly', o => o.getAllKeys());
  const clear = s => op(s, 'readwrite', o => o.clear());
  // più scritture in una sola transazione (tutte o nessuna)
  async function batch(store, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(store, 'readwrite');
      fn(t.objectStore(store));
      t.oncomplete = () => res();
      t.onerror = t.onabort = () => rej(t.error);
    });
  }
  // spazio: chiede al browser di non cancellare l'archivio quando il disco è pieno, e stima quanto ne resta
  let asked = false;
  async function persist() {
    if (asked) return;
    asked = true;
    try {
      if (navigator.storage?.persisted && !(await navigator.storage.persisted())) await navigator.storage.persist?.();
    } catch {}
  }
  async function estimate() {
    try {
      return await navigator.storage.estimate();
    } catch {
      return null;
    }
  }
  const isQuota = e => e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''));
  return { db, get, put, del, all, keys, clear, batch, persist, estimate, isQuota };
})();

/* ---------- impronta SHA-256 (per il registro: dimostra quale file è stato prodotto) ----------
   crypto.subtle dove c'è (pagine sicure); altrimenti un'implementazione in JS */
export const Sha256 = (() => {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74,
    0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
    0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e,
    0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
    0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  function js(bytes) {
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const n = bytes.length,
      total = ((n + 9 + 63) >> 6) << 6,
      W = new Uint32Array(64);
    const tail = new Uint8Array(total - (n & ~63));
    tail.set(bytes.subarray(n & ~63));
    tail[n & 63] = 0x80;
    const bits = n * 8,
      tv = new DataView(tail.buffer);
    tv.setUint32(tail.length - 4, bits >>> 0);
    tv.setUint32(tail.length - 8, Math.floor(bits / 4294967296));
    const block = (src, off) => {
      for (let i = 0; i < 16; i++) W[i] = (src[off + i * 4] << 24) | (src[off + i * 4 + 1] << 16) | (src[off + i * 4 + 2] << 8) | src[off + i * 4 + 3];
      for (let i = 16; i < 64; i++) {
        const a = W[i - 15],
          b = W[i - 2];
        W[i] =
          ((((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) +
            W[i - 7] +
            (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)) +
            W[i - 16]) |
          0;
      }
      let a = H[0],
        b = H[1],
        c = H[2],
        d = H[3],
        e = H[4],
        f = H[5],
        g = H[6],
        h2 = H[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (h2 + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h2 = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      H[0] += a;
      H[1] += b;
      H[2] += c;
      H[3] += d;
      H[4] += e;
      H[5] += f;
      H[6] += g;
      H[7] += h2;
    };
    for (let off = 0; off + 64 <= n; off += 64) block(bytes, off);
    for (let off = 0; off < tail.length; off += 64) block(tail, off);
    return [...H].map(x => x.toString(16).padStart(8, '0')).join('');
  }
  async function of(data) {
    const bytes = data instanceof Uint8Array ? data : data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : new Uint8Array(data);
    try {
      if (crypto?.subtle?.digest) return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch {}
    return js(bytes);
  }
  return { of, js };
})();
