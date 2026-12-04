'use strict';
/* =====================================================================
   Password negli ZIP, tutto sul dispositivo.
   - AES (WinZip AE-1/AE-2, lo standard di 7-Zip, WinRAR, WinZip, Keka): AES-256 in modalità CTR con contatore
     little-endian, chiavi da PBKDF2-HMAC-SHA1 (1000 giri), controllo d'integrità HMAC-SHA1 (10 byte).
     Lettura anche di AES-128 e AES-192.
   - «compatibile» (ZipCrypto, PKWARE): si apre con Esplora file di Windows e con Utility Archivio del Mac, ma è debole.
   AES e SHA-1 sono scritti qui perché il WebCrypto del browser non ha il contatore little-endian né un HMAC a pezzi
   (i file possono essere di centinaia di MB e si cifrano mentre si leggono).
   ===================================================================== */
const ZipCifra = (() => {
  /* ---------- AES (solo cifratura: al CTR basta quella) ---------- */
  const SBOX = new Uint8Array(256), M0 = new Uint32Array(256), M1 = new Uint32Array(256), M2 = new Uint32Array(256), M3 = new Uint32Array(256);
  (() => {
    const d = new Uint8Array(256); for (let i = 0; i < 256; i++) d[i] = i < 128 ? i << 1 : (i << 1) ^ 0x11b;
    let x = 0, xi = 0;
    for (let i = 0; i < 256; i++) {
      let sx = xi ^ (xi << 1) ^ (xi << 2) ^ (xi << 3) ^ (xi << 4); sx = (sx >>> 8) ^ (sx & 0xff) ^ 0x63;
      SBOX[x] = sx;
      const x2 = d[x], x4 = d[x2], x8 = d[x4], t = (d[sx] * 0x101) ^ (sx * 0x1010100);
      M0[x] = (t << 24) | (t >>> 8); M1[x] = (t << 16) | (t >>> 16); M2[x] = (t << 8) | (t >>> 24); M3[x] = t;
      if (!x) x = xi = 1; else { x = x2 ^ d[d[d[x8 ^ x2]]]; xi ^= d[d[xi]]; }
    }
  })();
  const RCON = [0, 1, 2, 4, 8, 16, 32, 64, 128, 27, 54];
  function chiaveAes(k) {
    const nk = k.length >> 2, nr = nk + 6, ks = new Uint32Array((nr + 1) * 4);
    for (let i = 0; i < ks.length; i++) {
      if (i < nk) { ks[i] = (k[4 * i] << 24 | k[4 * i + 1] << 16 | k[4 * i + 2] << 8 | k[4 * i + 3]) >>> 0; continue; }
      let t = ks[i - 1];
      if (i % nk === 0) { t = (t << 8) | (t >>> 24); t = (SBOX[t >>> 24] << 24 | SBOX[t >>> 16 & 255] << 16 | SBOX[t >>> 8 & 255] << 8 | SBOX[t & 255]) ^ (RCON[i / nk | 0] << 24); }
      else if (nk > 6 && i % nk === 4) t = SBOX[t >>> 24] << 24 | SBOX[t >>> 16 & 255] << 16 | SBOX[t >>> 8 & 255] << 8 | SBOX[t & 255];
      ks[i] = (ks[i - nk] ^ t) >>> 0;
    }
    return { ks, nr };
  }
  // cifra il blocco (4 parole big-endian) e scrive i 16 byte in out[o..]
  function blocco({ ks, nr }, a, b, c, e, out, o) {
    let s0 = a ^ ks[0], s1 = b ^ ks[1], s2 = c ^ ks[2], s3 = e ^ ks[3], r = 4;
    for (let k = 1; k < nr; k++) {
      const t0 = M0[s0 >>> 24] ^ M1[s1 >>> 16 & 255] ^ M2[s2 >>> 8 & 255] ^ M3[s3 & 255] ^ ks[r++];
      const t1 = M0[s1 >>> 24] ^ M1[s2 >>> 16 & 255] ^ M2[s3 >>> 8 & 255] ^ M3[s0 & 255] ^ ks[r++];
      const t2 = M0[s2 >>> 24] ^ M1[s3 >>> 16 & 255] ^ M2[s0 >>> 8 & 255] ^ M3[s1 & 255] ^ ks[r++];
      const t3 = M0[s3 >>> 24] ^ M1[s0 >>> 16 & 255] ^ M2[s1 >>> 8 & 255] ^ M3[s2 & 255] ^ ks[r++];
      s0 = t0; s1 = t1; s2 = t2; s3 = t3;
    }
    const w = (p, q, x, y) => (SBOX[p >>> 24] << 24 | SBOX[q >>> 16 & 255] << 16 | SBOX[x >>> 8 & 255] << 8 | SBOX[y & 255]) ^ ks[r++];
    const o0 = w(s0, s1, s2, s3), o1 = w(s1, s2, s3, s0), o2 = w(s2, s3, s0, s1), o3 = w(s3, s0, s1, s2);
    out[o] = o0 >>> 24; out[o + 1] = o0 >>> 16; out[o + 2] = o0 >>> 8; out[o + 3] = o0;
    out[o + 4] = o1 >>> 24; out[o + 5] = o1 >>> 16; out[o + 6] = o1 >>> 8; out[o + 7] = o1;
    out[o + 8] = o2 >>> 24; out[o + 9] = o2 >>> 16; out[o + 10] = o2 >>> 8; out[o + 11] = o2;
    out[o + 12] = o3 >>> 24; out[o + 13] = o3 >>> 16; out[o + 14] = o3 >>> 8; out[o + 15] = o3;
  }
  const bswap = x => (x << 24 | (x & 0xff00) << 8 | (x >>> 8) & 0xff00 | x >>> 24) >>> 0;
  // CTR alla WinZip: contatore a 128 bit little-endian che parte da 1; lo stesso giro cifra e decifra
  function ctr(chiave) {
    const K = chiaveAes(chiave), ksBuf = new Uint8Array(16 * 64);
    let n = 0, pos = ksBuf.length, len = ksBuf.length;
    const ricarica = () => { for (let j = 0; j < 64; j++) { n++; blocco(K, bswap(n >>> 0), bswap(Math.floor(n / 4294967296) >>> 0), 0, 0, ksBuf, j * 16); } pos = 0; };
    return d => {
      const out = new Uint8Array(d.length);
      for (let i = 0; i < d.length;) {
        if (pos >= len) ricarica();
        const k = Math.min(len - pos, d.length - i);
        for (let j = 0; j < k; j++) out[i + j] = d[i + j] ^ ksBuf[pos + j];
        i += k; pos += k;
      }
      return out;
    };
  }

  /* ---------- SHA-1 a pezzi, HMAC, PBKDF2 ---------- */
  function sha1() {
    const H = new Int32Array([0x67452301, 0xEFCDAB89 | 0, 0x98BADCFE | 0, 0x10325476, 0xC3D2E1F0 | 0]), W = new Int32Array(80), buf = new Uint8Array(64);
    let bl = 0, tot = 0;
    const giro = (d, o) => {
      for (let i = 0; i < 16; i++) W[i] = d[o + 4 * i] << 24 | d[o + 4 * i + 1] << 16 | d[o + 4 * i + 2] << 8 | d[o + 4 * i + 3];
      for (let i = 16; i < 80; i++) { const x = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16]; W[i] = x << 1 | x >>> 31; }
      let a = H[0], b = H[1], c = H[2], e = H[3], f = H[4], i = 0, t = 0;
      for (; i < 20; i++) { t = ((a << 5 | a >>> 27) + ((b & c) | (~b & e)) + 0x5A827999 + f + W[i]) | 0; f = e; e = c; c = b << 30 | b >>> 2; b = a; a = t; }
      for (; i < 40; i++) { t = ((a << 5 | a >>> 27) + (b ^ c ^ e) + 0x6ED9EBA1 + f + W[i]) | 0; f = e; e = c; c = b << 30 | b >>> 2; b = a; a = t; }
      for (; i < 60; i++) { t = ((a << 5 | a >>> 27) + ((b & c) | (b & e) | (c & e)) - 0x70E44324 + f + W[i]) | 0; f = e; e = c; c = b << 30 | b >>> 2; b = a; a = t; }
      for (; i < 80; i++) { t = ((a << 5 | a >>> 27) + (b ^ c ^ e) - 0x359D3E2A + f + W[i]) | 0; f = e; e = c; c = b << 30 | b >>> 2; b = a; a = t; }
      H[0] += a; H[1] += b; H[2] += c; H[3] += e; H[4] += f;
    };
    const S = {
      agg(d) {
        let i = 0; tot += d.length;
        if (bl) { const k = Math.min(64 - bl, d.length); buf.set(d.subarray(0, k), bl); bl += k; i = k; if (bl === 64) { giro(buf, 0); bl = 0; } }
        for (; i + 64 <= d.length; i += 64) giro(d, i);
        if (i < d.length) { buf.set(d.subarray(i), 0); bl = d.length - i; }
        return S;
      },
      fine() {
        const bits = tot * 8, pad = new Uint8Array((bl < 56 ? 56 : 120) - bl + 8); pad[0] = 0x80;
        const dv = new DataView(pad.buffer); dv.setUint32(pad.length - 8, Math.floor(bits / 4294967296)); dv.setUint32(pad.length - 4, bits >>> 0);
        S.agg(pad);
        const out = new Uint8Array(20), o = new DataView(out.buffer); for (let i = 0; i < 5; i++) o.setInt32(4 * i, H[i]); return out;
      },
      copia() { const c = sha1(); c._set(H, buf, bl, tot); return c; },
      _set(h, b, l, t) { H.set(h); buf.set(b); bl = l; tot = t; },
    };
    return S;
  }
  // HMAC-SHA1 con gli stati interno ed esterno pronti (per PBKDF2 servono migliaia di giri)
  function hmacBase(chiave) {
    let k = chiave.length > 64 ? sha1().agg(chiave).fine() : chiave;
    const ip = new Uint8Array(64).fill(0x36), op = new Uint8Array(64).fill(0x5c);
    for (let i = 0; i < k.length; i++) { ip[i] ^= k[i]; op[i] ^= k[i]; }
    const I = sha1().agg(ip), O = sha1().agg(op);
    return () => { const s = I.copia(); return { agg(d) { s.agg(d); return this; }, fine() { return O.copia().agg(s.fine()).fine(); } }; };
  }
  function pbkdf2(pw, sale, giri, len) {
    const H = hmacBase(pw), out = new Uint8Array(len);
    for (let b = 1, o = 0; o < len; b++, o += 20) {
      const bi = new Uint8Array(sale.length + 4); bi.set(sale); bi[sale.length] = b >>> 24; bi[sale.length + 1] = b >>> 16; bi[sale.length + 2] = b >>> 8; bi[sale.length + 3] = b;
      let u = H().agg(bi).fine(); const t = u.slice();
      for (let i = 1; i < giri; i++) { u = H().agg(u).fine(); for (let j = 0; j < 20; j++) t[j] ^= u[j]; }
      out.set(t.subarray(0, Math.min(20, len - o)), o);
    }
    return out;
  }
  const casuali = n => crypto.getRandomValues(new Uint8Array(n));
  const te = new TextEncoder();
  // la password: solo caratteri che ogni programma legge allo stesso modo (lettere senza accenti, cifre, simboli comuni)
  const passwordValida = s => typeof s === 'string' && s.length > 0 && /^[\x20-\x7e]+$/.test(s);

  /* ---------- AES nello ZIP ---------- */
  const LUN = { 1: 16, 2: 24, 3: 32 };
  // chiavi derivate: cifratura, autenticazione, 2 byte di verifica della password
  function chiaviAes(pw, sale, forza) {
    const n = LUN[forza], d = pbkdf2(te.encode(pw), sale, 1000, 2 * n + 2);
    return { enc: d.subarray(0, n), auth: d.subarray(n, 2 * n), verifica: d.subarray(2 * n, 2 * n + 2) };
  }
  // cifratore: restituisce l'intestazione (sale + verifica), una funzione per i pezzi e la coda (10 byte di HMAC)
  function aesCifra(pw, forza = 3) {
    const sale = casuali(LUN[forza] / 2), K = chiaviAes(pw, sale, forza), x = ctr(K.enc), mac = hmacBase(K.auth)();
    const testa = new Uint8Array(sale.length + 2); testa.set(sale); testa.set(K.verifica, sale.length);
    return { testa, pezzo: d => { const c = x(d); mac.agg(c); return c; }, coda: () => mac.fine().subarray(0, 10) };
  }
  function aesDecifra(pw, forza, testa) {
    const sl = LUN[forza] / 2, K = chiaviAes(pw, testa.subarray(0, sl), forza);
    if (K.verifica[0] !== testa[sl] || K.verifica[1] !== testa[sl + 1]) return null;   // password sbagliata
    const x = ctr(K.enc), mac = hmacBase(K.auth)();
    return { pezzo: d => { mac.agg(d); return x(d); }, controlla: coda => { const m = mac.fine(); for (let i = 0; i < 10; i++) if (m[i] !== coda[i]) return false; return true; } };
  }
  // il campo extra 0x9901: versione (1 = con CRC, 2 = senza), «AE», forza, metodo vero
  function extraAes(versione, forza, metodo) {
    const b = new Uint8Array(11), d = new DataView(b.buffer);
    d.setUint16(0, 0x9901, true); d.setUint16(2, 7, true); d.setUint16(4, versione, true); b[6] = 0x41; b[7] = 0x45; b[8] = forza; d.setUint16(9, metodo, true);
    return b;
  }
  function leggiExtraAes(x) {
    for (let p = 0; p + 4 <= x.length;) {
      const id = x[p] | x[p + 1] << 8, n = x[p + 2] | x[p + 3] << 8;
      if (id === 0x9901 && n >= 7) return { versione: x[p + 4] | x[p + 5] << 8, forza: x[p + 8], metodo: x[p + 9] | x[p + 10] << 8 };
      p += 4 + n;
    }
    return null;
  }

  /* ---------- ZipCrypto («compatibile») ---------- */
  const TC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TC[n] = c >>> 0; }
  function zc(pw) {
    const k = new Uint32Array([0x12345678, 0x23456789, 0x34567890]);
    const agg = c => { k[0] = TC[(k[0] ^ c) & 255] ^ (k[0] >>> 8); k[1] = (Math.imul((k[1] + (k[0] & 255)) >>> 0, 134775813) + 1) >>> 0; k[2] = TC[(k[2] ^ (k[1] >>> 24)) & 255] ^ (k[2] >>> 8); };
    const byte = () => { const t = (k[2] | 2) & 0xffff; return (Math.imul(t, t ^ 1) >>> 8) & 255; };
    for (const c of te.encode(pw)) agg(c);
    return {
      cifra: d => { const o = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) { const p = d[i]; o[i] = p ^ byte(); agg(p); } return o; },
      decifra: d => { const o = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) { const p = d[i] ^ byte(); o[i] = p; agg(p); } return o; },
    };
  }
  // 12 byte d'intestazione: casuali, l'ultimo è il byte alto del CRC (serve a riconoscere la password)
  function zcCifra(pw, crc) {
    const z = zc(pw), h = casuali(12); h[11] = crc >>> 24;
    return { testa: z.cifra(h), pezzo: z.cifra, coda: () => new Uint8Array(0) };
  }
  function zcDecifra(pw, testa, controllo) {
    const z = zc(pw), h = z.decifra(testa);
    return h[11] === controllo ? { pezzo: z.decifra } : null;
  }

  // per la verifica dell'AES nei test: un blocco cifrato con la chiave data
  const _bloccoAes = (k, b) => { const out = new Uint8Array(16), w = i => (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0; blocco(chiaveAes(k), w(0), w(4), w(8), w(12), out, 0); return out; };
  return { aesCifra, aesDecifra, extraAes, leggiExtraAes, zcCifra, zcDecifra, passwordValida, LUN, _t: { sha1: d => sha1().agg(d).fine(), hmac: (k, d) => hmacBase(k)().agg(d).fine(), pbkdf2, bloccoAes: _bloccoAes, ctr } };
})();

/* =====================================================================
   ZIP: crea, dividi, estrai. Il motore.
   - Crea: file sciolti o cartelle diventano uno ZIP (o più ZIP sotto un peso, o in N parti); si comprime qui
     (deflate, in streaming), i file già compressi (foto, video, Office…) si salvano come sono.
   - Dividi: un archivio (anche di centinaia di MB o di più GB) diventa più ZIP, ognuno sotto un peso massimo (o in
     un numero di parti), e ognuno si apre da solo: non sono «volumi» da ricongiungere.
   - Estrai: si sfoglia l'archivio e si estraggono i file (anche con password), con percorsi resi sicuri.
   Come lavora:
   - legge solo la directory centrale (in fondo al file) e le intestazioni dei singoli file, con File.slice: il file
     intero non entra mai in memoria;
   - nella divisione i dati compressi si copiano così come sono (niente ricompressione): stessi byte, stesso CRC;
     i file già cifrati restano cifrati e apribili con la stessa password;
   - password: AES-256 o «compatibile» (vedi zipcifra.js), applicata ai dati compressi mentre si scrive la parte;
   - alla fine ogni parte si rilegge come ZIP e ogni file si decomprime (e si decifra) e si confronta con il suo CRC.
   Un file che da solo supera il peso massimo: se è salvato senza compressione si comprime; se è un PDF si divide
   in più PDF (pagine consecutive); altrimenti va da solo in una parte, e lo si dice.
   ===================================================================== */
const ZipDivisa = (() => {
  const u16 = (d, o) => d[o] | d[o + 1] << 8;
  const u32 = (d, o) => (d[o] | d[o + 1] << 8 | d[o + 2] << 16 | d[o + 3] << 24) >>> 0;
  const u64 = (d, o) => u32(d, o) + u32(d, o + 4) * 4294967296;
  const pezzo = async (blob, a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());
  const MAX32 = 0xFFFFFFFF, MAX16 = 0xFFFF;
  // «creato da» Unix (3) con i permessi soliti, come Info-ZIP, Python e macOS: con «MS-DOS» unzip di Debian/Ubuntu in
  // italiano (UTF-8) converte i nomi da CP437 anche col segno UTF-8 e scrive «Pratica ├и» al posto di «Pratica è»
  const VMADE = 3 << 8 | 20, EATTR_FILE = 0o100644 * 65536 + 0x20, EATTR_CARTELLA = 0o40755 * 65536 + 0x10;
  const errore = (msg, codice) => Object.assign(new Error(msg), { codice });

  /* ---------- CRC-32 (lo stesso dello ZIP), a otto byte per giro ---------- */
  const T = (() => {
    const t = new Uint32Array(256 * 8);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    for (let n = 0; n < 256; n++) for (let k = 1; k < 8; k++) t[k * 256 + n] = (t[(k - 1) * 256 + n] >>> 8) ^ t[t[(k - 1) * 256 + n] & 255];
    return t;
  })();
  function crcAgg(c, d) {
    c = ~c >>> 0; let i = 0; const n = d.length, n8 = n - (n & 7);
    for (; i < n8; i += 8) {
      const a = (c ^ (d[i] | d[i + 1] << 8 | d[i + 2] << 16 | d[i + 3] << 24)) >>> 0;
      c = T[1792 + (a & 255)] ^ T[1536 + (a >>> 8 & 255)] ^ T[1280 + (a >>> 16 & 255)] ^ T[1024 + (a >>> 24)] ^ T[768 + d[i + 4]] ^ T[512 + d[i + 5]] ^ T[256 + d[i + 6]] ^ T[d[i + 7]];
    }
    for (; i < n; i++) c = T[(c ^ d[i]) & 255] ^ (c >>> 8);
    return ~c >>> 0;
  }

  /* ---------- nomi: UTF-8 se lo dice il bit 11, altrimenti la codepage dei vecchi programmi (CP437) ---------- */
  const CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
  const td = new TextDecoder('utf-8', { fatal: true }), te = new TextEncoder();
  function nomeDi(b, utf8) {
    if (utf8) try { return td.decode(b); } catch { }
    let ascii = true; for (const x of b) if (x > 127) { ascii = false; break; }
    if (ascii) return String.fromCharCode(...b);
    if (!utf8) try { return td.decode(b); } catch { }   // molti programmi scrivono UTF-8 senza dirlo
    let s = ''; for (const x of b) s += x < 128 ? String.fromCharCode(x) : CP437[x - 128]; return s;
  }
  // campi «extra»: si tolgono quelli ZIP64 (0x0001), che si riscrivono secondo la parte nuova
  function senzaZip64(x) {
    if (!x.length) return x;
    const out = []; let o = 0;
    while (o + 4 <= x.length) { const id = u16(x, o), n = u16(x, o + 2); if (o + 4 + n > x.length) break; if (id !== 1) out.push(x.subarray(o, o + 4 + n)); o += 4 + n; }
    if (o !== x.length) return x.subarray(0, 0);   // campi malformati: meglio nessuno che uno rotto
    const r = new Uint8Array(out.reduce((a, p) => a + p.length, 0)); let k = 0; for (const p of out) { r.set(p, k); k += p.length; } return r;
  }

  /* ---------- lettura di uno ZIP ---------- */
  async function leggi(file, { onProg = null } = {}) {
    const N = file.size;
    if (N < 22) throw errore('non è un archivio ZIP (è troppo piccolo)', 'nonzip');
    const ini = await pezzo(file, 0, 4);
    const coda = await pezzo(file, Math.max(0, N - 65557), N), base = Math.max(0, N - 65557);
    let e = -1;
    for (let i = coda.length - 22; i >= 0; i--) if (coda[i] === 0x50 && coda[i + 1] === 0x4b && coda[i + 2] === 5 && coda[i + 3] === 6 && i + 22 + u16(coda, i + 20) <= coda.length) { e = i; break; }
    if (e < 0) {
      if (u32(ini, 0) === 0x08074b50 || u32(ini, 0) === 0x30304b50) throw errore('è il primo pezzo di un archivio diviso in volumi (.z01, .z02…): ricomponilo prima con il programma che l’ha creato', 'volumi');
      throw errore(u32(ini, 0) === 0x04034b50 ? 'l’archivio ZIP è incompleto o danneggiato (manca l’indice finale): forse il download non è finito' : 'non è un archivio ZIP', u32(ini, 0) === 0x04034b50 ? 'rotto' : 'nonzip');
    }
    const eocd = base + e;
    let disco = u16(coda, e + 4), discoCd = u16(coda, e + 6), nVoci = u16(coda, e + 10), cdSize = u32(coda, e + 12), cdOff = u32(coda, e + 16);
    const commento = coda.slice(e + 22, e + 22 + u16(coda, e + 20));
    let fineCd = eocd;
    if ((nVoci === MAX16 || cdSize === MAX32 || cdOff === MAX32) && e >= 20 && u32(coda, e - 20) === 0x07064b50) {
      const z = u64(coda, e - 12), zz = await pezzo(file, z, z + 56);
      if (u32(zz, 0) !== 0x06064b50) throw errore('l’indice ZIP64 dell’archivio è danneggiato', 'rotto');
      disco = u32(zz, 16); discoCd = u32(zz, 20); nVoci = u64(zz, 32); cdSize = u64(zz, 40); cdOff = u64(zz, 48); fineCd = z;
    }
    if (disco || discoCd) throw errore('è un archivio diviso in volumi (.z01, .z02…): ricomponilo prima con il programma che l’ha creato', 'volumi');
    // dati prima dell'archivio (autoestraenti .exe): gli offset si spostano di quanto serve
    const inizioCd = fineCd - cdSize, sposta = inizioCd - cdOff;
    if (inizioCd < 0 || sposta < 0) throw errore('l’indice dell’archivio ZIP è danneggiato', 'rotto');
    const cd = await pezzo(file, inizioCd, fineCd);
    const voci = [];
    let o = 0;
    for (let i = 0; i < nVoci; i++) {
      if (o + 46 > cd.length || u32(cd, o) !== 0x02014b50) throw errore('l’indice dell’archivio ZIP è danneggiato', 'rotto');
      const nl = u16(cd, o + 28), xl = u16(cd, o + 30), cl = u16(cd, o + 32);
      const v = { vMade: u16(cd, o + 4), vNeed: u16(cd, o + 6), flags: u16(cd, o + 8), method: u16(cd, o + 10), time: u16(cd, o + 12), date: u16(cd, o + 14),
        crc: u32(cd, o + 16), csize: u32(cd, o + 20), usize: u32(cd, o + 24), iattr: u16(cd, o + 36), eattr: u32(cd, o + 38), off: u32(cd, o + 42) };
      const nomeB = cd.slice(o + 46, o + 46 + nl), x = cd.subarray(o + 46 + nl, o + 46 + nl + xl);
      // ZIP64: i valori «pieni» stanno nel campo 0x0001, nell'ordine dimensione, compresso, posizione
      for (let p = 0; p + 4 <= x.length;) {
        const id = u16(x, p), n = u16(x, p + 2);
        if (id === 1) { let q = p + 4; if (v.usize === MAX32 && q + 8 <= p + 4 + n) { v.usize = u64(x, q); q += 8; } if (v.csize === MAX32 && q + 8 <= p + 4 + n) { v.csize = u64(x, q); q += 8; } if (v.off === MAX32 && q + 8 <= p + 4 + n) { v.off = u64(x, q); q += 8; } }
        p += 4 + n;
      }
      v.off += sposta;
      v.nomeB = nomeB; v.nome = nomeDi(nomeB, v.flags & 0x800); v.xC = senzaZip64(x.slice()); v.comm = cd.slice(o + 46 + nl + xl, o + 46 + nl + xl + cl);
      v.dir = /[\\/]$/.test(v.nome) && v.csize === 0; v.cifrato = !!(v.flags & 1); v.ord = i; v.fonte = file;
      voci.push(v); o += 46 + nl + xl + cl;
    }
    // le intestazioni locali: dove cominciano i dati e quali campi extra hanno (pochi byte per file, a gruppi)
    const G = 64;
    for (let i = 0; i < voci.length; i += G) {
      await Promise.all(voci.slice(i, i + G).map(async v => {
        const lh = await pezzo(file, v.off, v.off + 30);
        if (lh.length < 30 || u32(lh, 0) !== 0x04034b50) throw errore(`l’archivio è danneggiato vicino a «${v.nome}»`, 'rotto');
        const n = u16(lh, 26), m = u16(lh, 28);
        v.xL = senzaZip64(m ? await pezzo(file, v.off + 30 + n, v.off + 30 + n + m) : new Uint8Array(0));
        v.inizio = v.off + 30 + n + m;
        if (v.inizio + v.csize > N) throw errore(`l’archivio è incompleto: «${v.nome}» finisce oltre la fine del file`, 'rotto');
      }));
      onProg?.(Math.min(1, (i + G) / voci.length));
    }
    for (const v of voci) v.dati = () => v.fonte.slice(v.inizio, v.inizio + v.csize);
    return { voci, commento, nome: file.name, size: N };
  }

  /* ---------- file sciolti: compressione in streaming, con il CRC calcolato mentre si legge ---------- */
  const GIA_COMPRESSI = /\.(jpe?g|png|gif|webp|heic|heif|avif|mp4|m4v|mov|avi|mkv|webm|mp3|m4a|aac|ogg|opus|flac|zip|7z|rar|gz|tgz|bz2|xz|zst|docx|xlsx|pptx|docm|xlsm|pptm|odt|ods|odp|epub|jar|apk|p7m|p7s|dwfx)$/i;
  function dosTempo(ms) {
    const d = new Date(ms || Date.now()), y = Math.max(1980, Math.min(2107, d.getFullYear()));
    return { time: d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date: (y - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate() };
  }
  // comprime un Blob (deflate senza intestazioni, come nello ZIP); restituisce i dati compressi e il CRC dei dati in chiaro
  async function comprimi(blob, { comprimere = true, alto = null } = {}) {
    let crc = 0, letti = 0;
    const r = blob.stream().getReader();
    if (!comprimere) { for (;;) { const { done, value } = await r.read(); if (done) break; crc = crcAgg(crc, value); letti += value.length; alto?.(letti); } return { crc, dati: blob, method: 0, letti }; }
    const cs = new CompressionStream('deflate-raw'), w = cs.writable.getWriter(), fuori = new Response(cs.readable).blob();
    for (;;) { const { done, value } = await r.read(); if (done) break; crc = crcAgg(crc, value); letti += value.length; await w.write(value); alto?.(letti); }
    await w.close();
    return { crc, dati: await fuori, method: 8, letti };
  }
  function voceSciolta(nome, { mtime, cartella = false } = {}) {
    const { time, date } = dosTempo(mtime);
    const nomeB = te.encode(nome);
    return { nome, nomeB, vMade: VMADE, vNeed: 20, flags: 0x800, method: 0, time, date, crc: 0, csize: 0, usize: 0, iattr: 0, eattr: cartella ? EATTR_CARTELLA : EATTR_FILE, xC: new Uint8Array(0), xL: new Uint8Array(0), comm: new Uint8Array(0), dir: cartella, cifrato: false };
  }
  // file che i sistemi creano da soli e che nessuno vuole ricevere: anteprime di Windows, indici del Mac
  const diSistema = nome => { const p = String(nome).replace(/\\/g, '/'); const b = p.split('/').filter(Boolean).pop() || ''; return /(^|\/)__MACOSX\//.test(p) || /^(\.DS_Store|Thumbs\.db|ehthumbs\.db|desktop\.ini|\.localized)$/i.test(b) || /^\._/.test(b) || /^~\$/.test(b); };
  // prepara i file sciolti: { voci } come per uno ZIP. percorso(f): il percorso dentro l'archivio (cartelle comprese).
  // Comprime più file insieme (i core del dispositivo lavorano in parallelo); l'ordine resta quello dato.
  async function daFile(files, { percorso = f => f.name, onProg = null, annullato = () => false, escludiSistema = true } = {}) {
    const visti = new Map(), cartelle = new Set(), esclusi = [], lista = [];
    for (const f of files) {
      let p = String(percorso(f) || f.name).replace(/\\/g, '/').split('/').filter(s => s && s !== '.' && s !== '..').join('/') || 'file';
      if (escludiSistema && diSistema(p)) { esclusi.push(p); continue; }
      // nomi uguali: «nome (2).ext»
      const k = p.toLowerCase(); if (visti.has(k)) { const n = visti.get(k) + 1; visti.set(k, n); p = p.replace(/(\.[^./]+)?$/, m => ` (${n})${m}`); } else visti.set(k, 1);
      const parti = p.split('/'); for (let i = 1; i < parti.length; i++) cartelle.add(parti.slice(0, i).join('/') + '/');
      lista.push({ f, p });
    }
    const tot = lista.reduce((a, x) => a + x.f.size, 0) || 1, inCorso = new Map(); let fatto = 0, prossimo = 0;
    const voci = new Array(lista.length);
    const avanza = p => onProg?.(Math.min(1, (fatto + [...inCorso.values()].reduce((a, n) => a + n, 0)) / tot), p);
    const K = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    await Promise.all(Array.from({ length: Math.min(K, lista.length || 1) }, async () => {
      for (;;) {
        if (annullato()) throw errore('annullato', 'annullato');
        const i = prossimo++; if (i >= lista.length) return;
        const { f, p } = lista[i], v = voceSciolta(p, { mtime: f.lastModified });
        const compr = !GIA_COMPRESSI.test(p) && f.size > 64;
        inCorso.set(i, 0);
        const r = await comprimi(f, { comprimere: compr, alto: n => { inCorso.set(i, n); avanza(p); } });
        if (r.letti !== undefined && r.letti !== f.size) throw errore(`«${f.name}» non si è potuto leggere per intero: forse è stato spostato o modificato mentre lo leggevo`, 'lettura');
        // se la compressione non serve (meno del 3%), il file si salva com'è
        if (r.method === 8 && r.dati.size >= f.size * 0.97) { r.dati = f; r.method = 0; }
        Object.assign(v, { crc: r.crc, method: r.method, csize: r.dati.size, usize: f.size, vNeed: r.method === 8 ? 20 : 10, dati: (b => () => b)(r.dati) });
        voci[i] = v; inCorso.delete(i); fatto += f.size; avanza(p);
      }
    }));
    const dirs = [...cartelle].sort().map(c => Object.assign(voceSciolta(c, { cartella: true }), { vNeed: 10, dati: () => new Blob([]) }));
    const tutte = [...dirs, ...voci]; tutte.forEach((v, i) => { v.ord = i; });
    return { voci: tutte, commento: new Uint8Array(0), esclusi };
  }

  /* ---------- quanto pesa una voce dentro una parte (byte esatti) ---------- */
  const conDescr = v => !!(v.flags & 8) && v.cifrato;   // i file cifrati con descrittore lo tengono (la password si controlla sull'ora)
  const grande = v => v.csize >= MAX32 || v.usize >= MAX32;
  function costo(v, z64) {
    const big = z64 || grande(v);
    const loc = 30 + v.nomeB.length + v.xL.length + (big ? 20 : 0) + v.csize + (conDescr(v) ? (big ? 24 : 16) : 0);
    const cen = 46 + v.nomeB.length + v.xC.length + v.comm.length + (big ? 28 : 0);
    return loc + cen;
  }
  const fisso = (commento, z64) => 22 + commento.length + (z64 ? 76 : 0);

  /* ---------- il piano: quali file in quale parte ----------
     modo 'peso': ogni parte entro «limite» byte; i file si mettono nella prima parte dove stanno, nell'ordine
     dell'archivio (così le cartelle restano vicine e le parti sono poche). modo 'parti': N parti di peso simile.
     Le voci «cartella» vanno nella parte dei loro file; le cartelle vuote nella prima. */
  // le voci «cartella» che contengono v (quelle che esistono nell'archivio)
  function antenatiDi(voci) {
    const dirs = new Map(voci.filter(v => v.dir).map(v => [v.nome.replace(/\\/g, '/'), v]));
    return { dirs, di: v => { const p = v.nome.replace(/\\/g, '/').split('/'), r = []; for (let i = 1; i < p.length; i++) { const d = dirs.get(p.slice(0, i).join('/') + '/'); if (d) r.push(d); } return r; } };
  }
  // una voce che da sola (con le sue cartelle) supera il peso massimo di una parte
  const daSola = (arch, z64, A) => v => fisso(arch.commento, z64) + costo(v, z64) + A.di(v).reduce((a, d) => a + costo(d, z64), 0) > arch._L;
  function piano(arch, { modo = 'peso', limite = 30e6, parti: nParti = 2 } = {}) {
    const tutte = arch.voci, files = tutte.filter(v => !v.dir), { dirs, di: antenati } = antenatiDi(tutte);
    const totale = tutte.reduce((a, v) => a + v.csize, 0);
    const z64 = (modo === 'peso' ? limite : totale) >= 4e9 || tutte.length >= MAX16;
    const base = fisso(arch.commento, z64), L = modo === 'peso' ? limite - 76 : Infinity;   // 76: l'indice ZIP64 se una parte avesse più di 65.535 file
    const nuova = () => ({ voci: new Set(), size: base, oltre: false });
    const aggiunta = (P, v) => costo(v, z64) + antenati(v).reduce((a, d) => a + (P.voci.has(d) ? 0 : costo(d, z64)), 0);
    const metti = (P, v) => { for (const d of antenati(v)) if (!P.voci.has(d)) { P.voci.add(d); P.size += costo(d, z64); } P.voci.add(v); P.size += costo(v, z64); };
    const P = [], fuori = [];
    if (modo === 'parti') {
      const n = Math.max(1, Math.min(nParti | 0, files.length || 1));
      for (let i = 0; i < n; i++) P.push(nuova());
      // dal più grande al più piccolo, ognuno nella parte più leggera
      for (const v of [...files].sort((a, b) => costo(b, z64) - costo(a, z64) || a.ord - b.ord)) { let m = P[0]; for (const q of P) if (q.size + aggiunta(q, v) < m.size + aggiunta(m, v)) m = q; metti(m, v); }
    } else {
      for (const v of files) {
        const inc0 = aggiunta(nuova(), v);
        if (base + inc0 > L) { const q = nuova(); metti(q, v); q.oltre = true; P.push(q); fuori.push(v); continue; }
        let messo = false;
        for (const q of P) if (!q.oltre && q.size + aggiunta(q, v) <= L) { metti(q, v); messo = true; break; }
        if (!messo) { const q = nuova(); metti(q, v); P.push(q); }
      }
    }
    // cartelle vuote (o senza file in nessuna parte): nella prima
    const usate = new Set(); for (const q of P) for (const v of q.voci) usate.add(v);
    if (!P.length) P.push(nuova());
    const prima = P.find(q => !q.oltre) || P[0];
    for (const d of dirs.values()) if (!usate.has(d)) { prima.voci.add(d); prima.size += costo(d, z64); }
    const parti = P.filter(q => q.voci.size).map(q => ({ voci: [...q.voci].sort((a, b) => a.ord - b.ord), size: q.size, oltre: q.oltre, nFile: [...q.voci].filter(v => !v.dir).length }));
    return { parti, fuori, z64, limite, modo, totale };
  }

  /* ---------- password: ogni file (non già cifrato) diventa la sua versione protetta ----------
     Qui si calcola solo com'è fatta (peso esatto, campi): i dati si cifrano quando si scrive la parte.
     AES: metodo 99 + campo 0x9901, 28 byte in più (sale 16, verifica 2, controllo 10); AE-1 (con CRC) tranne i file
     sotto i 20 byte (AE-2, come prescrive WinZip: il CRC di un file minuscolo direbbe troppo sul contenuto).
     Compatibile: 12 byte d'intestazione in più. */
  const OLTRE = { aes: 28 + 22, compatibile: 12 };   // byte in più per file (dati + campi extra locale e centrale)
  function senzaAes(x) { const out = []; for (let p = 0; p + 4 <= x.length;) { const id = u16(x, p), n = u16(x, p + 2); if (id !== 0x9901) out.push(x.subarray(p, p + 4 + n)); p += 4 + n; } const r = new Uint8Array(out.reduce((a, q) => a + q.length, 0)); let k = 0; for (const q of out) { r.set(q, k); k += q.length; } return r; }
  const unisci = (a, b) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
  function proteggi(arch, cif) {
    if (!cif?.password) return arch;
    const voci = arch.voci.map(v => {
      if (v.dir || v.cifrato) return v;
      if (cif.tipo === 'compatibile') return Object.assign({}, v, { flags: (v.flags | 1) & ~8, csize: v.csize + 12, vNeed: Math.max(v.vNeed & 0xff, 20) | (v.vNeed & 0xff00), cifrato: true, _cif: { cif, orig: v } });
      const ver = v.usize < 20 ? 2 : 1, ex = ZipCifra.extraAes(ver, 3, v.method);
      return Object.assign({}, v, { method: 99, flags: (v.flags | 1) & ~8, csize: v.csize + 28, crc: ver === 2 ? 0 : v.crc, vNeed: 51 | (v.vNeed & 0xff00),
        xL: unisci(senzaAes(v.xL), ex), xC: unisci(senzaAes(v.xC), ex), cifrato: true, _cif: { cif, orig: v, ver } });
    });
    return Object.assign({}, arch, { voci });
  }
  // i dati cifrati di una voce protetta (esattamente csize byte)
  async function cifrati(v, annullato) {
    const { cif, orig } = v._cif;
    const c = cif.tipo === 'compatibile' ? ZipCifra.zcCifra(cif.password, orig.crc) : ZipCifra.aesCifra(cif.password, 3);
    const pezzi = [c.testa], r = orig.dati().stream().getReader();
    for (;;) { if (annullato?.()) { r.cancel().catch(() => { }); throw errore('annullato', 'annullato'); } const { done, value } = await r.read(); if (done) break; pezzi.push(c.pezzo(value)); }
    pezzi.push(c.coda());
    const b = new Blob(pezzi);
    if (b.size !== v.csize) throw errore(`«${v.nome}»: errore interno nella cifratura`, 'interno');
    return b;
  }

  /* ---------- la parte: intestazioni nuove + fette dei dati originali ---------- */
  async function scrivi(voci, commento, z64, { annullato = null, onProg = null } = {}) {
    const pezzi = []; let pos = 0; const cen = [];
    const B = n => { const b = new Uint8Array(n), dv = new DataView(b.buffer); return { b, dv }; };
    const daCifrare = voci.filter(v => v._cif), totC = daCifrare.reduce((a, v) => a + v.csize, 0) || 1; let fattoC = 0;
    for (const v of voci) {
      const dati = v._cif ? await cifrati(v, annullato) : v.dati();
      if (v._cif) { fattoC += v.csize; onProg?.(fattoC / totC); }
      const big = z64 || grande(v), descr = conDescr(v), off = pos;
      const flags = descr ? v.flags : v.flags & ~8, vNeed = Math.max(v.vNeed & 0xff, big ? 45 : 10) | (v.vNeed & 0xff00);
      const x64L = big ? 20 : 0, { b: lh, dv: l } = B(30 + v.nomeB.length + x64L + v.xL.length);
      l.setUint32(0, 0x04034b50, true); l.setUint16(4, vNeed, true); l.setUint16(6, flags, true); l.setUint16(8, v.method, true); l.setUint16(10, v.time, true); l.setUint16(12, v.date, true);
      l.setUint32(14, descr ? 0 : v.crc, true); l.setUint32(18, big ? MAX32 : descr ? 0 : v.csize, true); l.setUint32(22, big ? MAX32 : descr ? 0 : v.usize, true);
      l.setUint16(26, v.nomeB.length, true); l.setUint16(28, x64L + v.xL.length, true); lh.set(v.nomeB, 30);
      if (big) { const q = 30 + v.nomeB.length; l.setUint16(q, 1, true); l.setUint16(q + 2, 16, true); l.setBigUint64(q + 4, BigInt(descr ? 0 : v.usize), true); l.setBigUint64(q + 12, BigInt(descr ? 0 : v.csize), true); }
      lh.set(v.xL, 30 + v.nomeB.length + x64L);
      pezzi.push(lh, dati); pos += lh.length + v.csize;
      if (descr) { const { b: dd, dv: d } = B(big ? 24 : 16); d.setUint32(0, 0x08074b50, true); d.setUint32(4, v.crc, true); if (big) { d.setBigUint64(8, BigInt(v.csize), true); d.setBigUint64(16, BigInt(v.usize), true); } else { d.setUint32(8, v.csize, true); d.setUint32(12, v.usize, true); } pezzi.push(dd); pos += dd.length; }
      const x64C = big ? 28 : 0, { b: ch, dv: c } = B(46 + v.nomeB.length + x64C + v.xC.length + v.comm.length);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, v.vMade, true); c.setUint16(6, vNeed, true); c.setUint16(8, flags, true); c.setUint16(10, v.method, true); c.setUint16(12, v.time, true); c.setUint16(14, v.date, true);
      c.setUint32(16, v.crc, true); c.setUint32(20, big ? MAX32 : v.csize, true); c.setUint32(24, big ? MAX32 : v.usize, true);
      c.setUint16(28, v.nomeB.length, true); c.setUint16(30, x64C + v.xC.length, true); c.setUint16(32, v.comm.length, true); c.setUint16(34, 0, true); c.setUint16(36, v.iattr, true); c.setUint32(38, v.eattr, true); c.setUint32(42, big ? MAX32 : off, true);
      ch.set(v.nomeB, 46);
      if (big) { const q = 46 + v.nomeB.length; c.setUint16(q, 1, true); c.setUint16(q + 2, 24, true); c.setBigUint64(q + 4, BigInt(v.usize), true); c.setBigUint64(q + 12, BigInt(v.csize), true); c.setBigUint64(q + 20, BigInt(off), true); }
      ch.set(v.xC, 46 + v.nomeB.length + x64C); ch.set(v.comm, 46 + v.nomeB.length + x64C + v.xC.length);
      cen.push(ch);
    }
    const cdOff = pos, cdSize = cen.reduce((a, x) => a + x.length, 0);
    pezzi.push(...cen); pos += cdSize;
    const servono64 = z64 || voci.length >= MAX16 || cdOff >= MAX32 || cdSize >= MAX32 || voci.some(grande);
    if (servono64) {
      const { b: z, dv: d } = B(76);
      d.setUint32(0, 0x06064b50, true); d.setBigUint64(4, 44n, true); d.setUint16(12, 45, true); d.setUint16(14, 45, true); d.setUint32(16, 0, true); d.setUint32(20, 0, true);
      d.setBigUint64(24, BigInt(voci.length), true); d.setBigUint64(32, BigInt(voci.length), true); d.setBigUint64(40, BigInt(cdSize), true); d.setBigUint64(48, BigInt(cdOff), true);
      d.setUint32(56, 0x07064b50, true); d.setUint32(60, 0, true); d.setBigUint64(64, BigInt(pos), true); d.setUint32(72, 1, true);
      pezzi.push(z); pos += 76;
    }
    const { b: e, dv: d } = B(22 + commento.length);
    d.setUint32(0, 0x06054b50, true); d.setUint16(8, Math.min(voci.length, MAX16), true); d.setUint16(10, Math.min(voci.length, MAX16), true);
    d.setUint32(12, servono64 ? MAX32 : cdSize, true); d.setUint32(16, servono64 ? MAX32 : cdOff, true); d.setUint16(20, commento.length, true); e.set(commento, 22);
    pezzi.push(e);
    return new Blob(pezzi, { type: 'application/zip' });
  }

  /* ---------- file che da soli non stanno nel peso massimo ---------- */
  async function inChiaro(v) {
    if (v.method === 0) return new Uint8Array(await v.dati().arrayBuffer());
    if (v.method !== 8) throw errore('metodo di compressione non supportato', 'metodo');
    return new Uint8Array(await new Response(v.dati().stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  // ricomprime un file salvato senza compressione; null se non è possibile
  async function ricomprimi(v) {
    if (v.method !== 0 || v.cifrato || v.usize < 1024) return null;
    const r = await comprimi(v.dati()); if (r.crc !== v.crc) throw errore(`«${v.nome}» è danneggiato nell’archivio (il controllo CRC non torna)`, 'crc');
    if (r.dati.size >= v.csize * 0.97) return null;
    return Object.assign({}, v, { method: 8, csize: r.dati.size, vNeed: Math.max(v.vNeed & 0xff, 20) | (v.vNeed & 0xff00), flags: v.flags & ~8, dati: () => r.dati, ricompresso: true });
  }
  // divide un PDF in più PDF di pagine consecutive, ognuno entro «max» byte. null se non è un PDF che si può dividere
  async function dividiPdf(v, max, { annullato = () => false, onProg = null } = {}) {
    if (v.cifrato || typeof PDFLib === 'undefined') return null;
    const bytes = await inChiaro(v);
    if (crcAgg(0, bytes) !== v.crc) throw errore(`«${v.nome}» è danneggiato nell’archivio (il controllo CRC non torna)`, 'crc');
    let src; try { src = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false }); } catch { return null; }
    const N = src.getPageCount(); if (N < 2) return null;
    const salva = async (a, b) => { const d = await PDFLib.PDFDocument.create(); const pp = await d.copyPages(src, Array.from({ length: b - a }, (_, i) => a + i)); pp.forEach(p => d.addPage(p)); try { d.setTitle(src.getTitle() || ''); } catch { } return d.save({ useObjectStreams: true }); };
    const pezzi = []; let a = 0, stima = Math.max(1, Math.floor(N * max / bytes.length * 0.9));
    while (a < N) {
      if (annullato()) throw errore('annullato', 'annullato');
      let k = Math.min(stima, N - a), out = await salva(a, a + k), giri = 0;
      while (out.length > max && k > 1 && giri++ < 12) { k = Math.max(1, Math.min(k - 1, Math.floor(k * max / out.length * 0.95))); out = await salva(a, a + k); }
      // se c'è margine, prova ad allungare (un passo)
      if (out.length < max * 0.8 && a + k < N) { const k2 = Math.min(N - a, Math.max(k + 1, Math.floor(k * max / out.length * 0.95))); const o2 = await salva(a, a + k2); if (o2.length <= max) { k = k2; out = o2; } }
      pezzi.push({ da: a + 1, a: a + k, bytes: out }); a += k; stima = k;
      onProg?.(a / N);
    }
    if (pezzi.length < 2) return null;
    const stem = v.nome.replace(/\.pdf$/i, ''), m = pezzi.length;
    const out = [];
    for (const [i, p] of pezzi.entries()) {
      const nome = `${stem} (parte ${i + 1} di ${m}).pdf`, blob = new Blob([p.bytes], { type: 'application/pdf' });
      const r = await comprimi(blob), usa = r.dati.size < blob.size * 0.97 ? r : { crc: r.crc, dati: blob, method: 0 };
      out.push(Object.assign(voceSciolta(nome), { time: v.time, date: v.date, crc: usa.crc, method: usa.method, csize: usa.dati.size, usize: blob.size, vNeed: usa.method === 8 ? 20 : 10, dati: (b => () => b)(usa.dati), daPdf: { nome: v.nome, da: p.da, a: p.a, pagine: N } }));
    }
    return out;
  }
  // sistema i file troppo grandi prima del piano; restituisce l'archivio aggiornato e cosa è successo a ciascuno
  async function sistemaGrandi(arch, { limite, dividiPdf: siPdf = true, annullato = () => false, onProg = null, oltre = 0 } = {}) {
    // oltre: i byte che la password aggiungerà a ogni file (il file deve stare nel limite anche dopo)
    limite -= oltre;
    const z64 = limite >= 4e9 || arch.voci.length >= MAX16, base = fisso(arch.commento, z64) + 76;
    const A = antenatiDi(arch.voci), sola = daSola(Object.assign({}, arch, { _L: limite - 76 }), z64, A);
    const troppo = v => !v.dir && sola(v);
    const grandi = arch.voci.filter(troppo); if (!grandi.length) return { arch, esiti: [] };
    const esiti = [], nuove = [];
    for (const [i, v] of grandi.entries()) {
      onProg?.(i / grandi.length, v.nome);
      let sost = null, come = 'solo';
      const rc = await ricomprimi(v);
      if (rc && !troppo(rc)) { sost = [rc]; come = 'ricompresso'; }
      else if (siPdf && /\.pdf$/i.test(v.nome)) {
        const pp = await dividiPdf(rc || v, limite - base - 2 * (30 + 46 + 48 + v.nomeB.length + 24) - A.di(v).reduce((a, d) => a + costo(d, z64), 0), { annullato, onProg: f => onProg?.((i + f) / grandi.length, v.nome) });
        if (pp) { sost = pp; come = 'pdf'; }
      }
      esiti.push({ voce: v, come, nuove: sost });
      if (sost) nuove.push([v, sost]);
    }
    if (!nuove.length) return { arch, esiti };
    const mappa = new Map(nuove), voci = [];
    for (const v of arch.voci) { if (mappa.has(v)) voci.push(...mappa.get(v)); else voci.push(v); }
    voci.forEach((v, i) => { v.ord = i; });
    return { arch: Object.assign({}, arch, { voci }), esiti };
  }

  /* ---------- aprire un file dell'archivio: decifra (se serve), decomprime, controlla CRC e lunghezza ----------
     Restituisce un ReadableStream dei dati in chiaro; se qualcosa non torna, lo stream finisce con un errore
     (codice 'password' se manca o è sbagliata, 'metodo' se la compressione non è supportata, 'crc' se il file non
     torna uguale all'originale). */
  const METODI = { 1: 'Shrink', 6: 'Implode', 9: 'Deflate64', 12: 'BZip2', 14: 'LZMA', 93: 'Zstandard', 95: 'XZ', 96: 'JPEG', 97: 'WavPack', 98: 'PPMd' };
  const nonSupportato = m => errore(`è compresso con un metodo che il browser non sa aprire (${METODI[m] || 'metodo ' + m}): aprilo con 7-Zip`, 'metodo');
  const trasforma = (f, fine) => new TransformStream({ transform(c, ctl) { ctl.enqueue(f(c)); }, async flush(ctl) { if (fine) { const e = await fine(); if (e) ctl.error(e); } } });
  // la voce richiede una password?
  const serveP = v => !v.dir && v.cifrato;
  async function apri(v, { password = '' } = {}) {
    const dati = v.dati();
    let metodo = v.method, controllaCrc = true, s;
    if (v.cifrato) {
      if (v.flags & 0x40) throw errore('usa la cifratura «forte» di PKWARE, che si apre solo con PKZIP', 'metodo');
      if (!password) throw errore('serve la password', 'password');
      if (v.method === 99) {
        const ae = ZipCifra.leggiExtraAes(v.xL) || ZipCifra.leggiExtraAes(v.xC);
        if (!ae || !ZipCifra.LUN[ae.forza]) throw errore('usa una cifratura che non conosco', 'metodo');
        const sl = ZipCifra.LUN[ae.forza] / 2, n = v.csize;
        if (n < sl + 12) throw errore('è danneggiato nell’archivio', 'crc');
        const testa = await pezzo(dati, 0, sl + 2), dec = ZipCifra.aesDecifra(password, ae.forza, testa);
        if (!dec) throw errore('la password non è giusta', 'password');
        metodo = ae.metodo; controllaCrc = ae.versione !== 2;
        if (metodo !== 0 && metodo !== 8) throw nonSupportato(metodo);
        s = dati.slice(sl + 2, n - 10).stream().pipeThrough(trasforma(dec.pezzo, async () => dec.controlla(await pezzo(dati, n - 10, n)) ? null : errore('non torna uguale all’originale (password sbagliata o file danneggiato)', 'crc')));
      } else {
        if (v.csize < 12) throw errore('è danneggiato nell’archivio', 'crc');
        const dec = ZipCifra.zcDecifra(password, await pezzo(dati, 0, 12), v.flags & 8 ? (v.time >>> 8) & 255 : v.crc >>> 24);
        if (!dec) throw errore('la password non è giusta', 'password');
        s = dati.slice(12).stream().pipeThrough(trasforma(dec.pezzo));
      }
    } else s = dati.stream();
    if (metodo === 8) s = s.pipeThrough(new DecompressionStream('deflate-raw'));
    else if (metodo !== 0) throw nonSupportato(metodo);
    let crc = 0, n = 0;
    return s.pipeThrough(new TransformStream({
      transform(c, ctl) { crc = crcAgg(crc, c); n += c.length; ctl.enqueue(c); },
      flush(ctl) { if (n !== v.usize || (controllaCrc && crc !== v.crc)) ctl.error(errore(v.cifrato ? 'non torna uguale all’originale (password sbagliata o file danneggiato)' : 'non torna uguale all’originale: l’archivio è danneggiato', 'crc')); },
    }));
  }
  // prova la password su un file cifrato senza leggerlo tutto (AES: 2 byte di verifica; compatibile: 1 byte, 1 su 256 passa per caso)
  async function provaPassword(v, password) {
    if (!serveP(v)) return true;
    try {
      if (v.method === 99) { const ae = ZipCifra.leggiExtraAes(v.xL) || ZipCifra.leggiExtraAes(v.xC); if (!ae || !ZipCifra.LUN[ae.forza]) return true; return !!ZipCifra.aesDecifra(password, ae.forza, await pezzo(v.dati(), 0, ZipCifra.LUN[ae.forza] / 2 + 2)); }
      return !!ZipCifra.zcDecifra(password, await pezzo(v.dati(), 0, 12), v.flags & 8 ? (v.time >>> 8) & 255 : v.crc >>> 24);
    } catch { return false; }
  }
  // legge tutto lo stream (il controllo è nella coda); restituisce il numero di byte
  async function consuma(stream, onByte) { const r = stream.getReader(); let n = 0; for (;;) { const { done, value } = await r.read(); if (done) return n; n += value.length; onByte?.(value.length); } }

  /* ---------- controllo: ogni parte si rilegge come ZIP e ogni file torna con il suo CRC ----------
     nostri[i]: il file i-esimo l'abbiamo cifrato noi con «password» (si controlla anche quello); gli altri file cifrati
     (già protetti nell'originale) si contano come copiati così come sono. */
  async function verifica(blob, { onProg = null, annullato = () => false, password = '', nostri = [] } = {}) {
    const a = await leggi(blob);
    const tot = a.voci.reduce((s, v) => s + v.csize, 0) || 1; let fatto = 0;
    const esito = { voci: a.voci.length, file: a.voci.filter(v => !v.dir).length, controllati: 0, cifrati: 0, altri: 0, errori: [] };
    for (const [i, v] of a.voci.entries()) {
      if (annullato()) throw errore('annullato', 'annullato');
      if (v.dir) continue;
      if (v.cifrato && !(password && nostri[i])) { esito.cifrati++; fatto += v.csize; continue; }
      try { await consuma(await apri(v, { password })); esito.controllati++; }
      catch (e) { if (e?.codice === 'metodo' && !nostri[i]) esito.altri++; else esito.errori.push(v.nome); }
      fatto += v.csize; onProg?.(fatto / tot);
    }
    return esito;
  }

  /* ---------- estrarre: percorsi sicuri (niente «..», niente percorsi assoluti, nomi validi su Windows) ---------- */
  const RISERVATI = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
  function percorsoSicuro(nome) {
    const parti = String(nome).replace(/\\/g, '/').replace(/^[a-z]:/i, '').split('/')
      .filter(x => x && x !== '.' && x !== '..')
      .map(x => { let y = x.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, ''); if (!y) y = '_'; if (RISERVATI.test(y)) y = '_' + y; return y.slice(0, 200); });
    return parti.join('/');
  }

  const nomeParte = (base, i, n) => `${base} (parte ${i} di ${n}).zip`;
  return { leggi, daFile, piano, scrivi, proteggi, OLTRE, sistemaGrandi, verifica, apri, provaPassword, consuma, serveP, percorsoSicuro, diSistema, costo, nomeParte, crc32: d => crcAgg(0, d), _t: { comprimi, ricomprimi, dividiPdf, nomeDi } };
})();


/* =====================================================================
   Lo strumento «ZIP: crea, dividi, estrai»
   - file sciolti o una cartella → un solo ZIP, o più ZIP sotto un peso, o in N parti («Crea ZIP»);
   - uno ZIP → più ZIP, ognuno apribile da solo («Dividi ZIP»), oppure si sfoglia e si estraggono i file
     («Estrai i file»), anche quelli con password che Windows e Mac non aprono (AES);
   - password facoltativa sugli ZIP creati o divisi: AES-256 o «compatibile».
   La password non si salva da nessuna parte: resta in memoria finché la pagina è aperta.
   ===================================================================== */
async function startDividiZip(stage, files = []) {
  const Z = ZipDivisa, KEY = 'file360.zip', MB = 1e6;
  let pref = {}; try { pref = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { }
  const isZip = f => /\.zip$/i.test(f.name || '') || /^application\/(x-)?zip(-compressed)?$/i.test(f.type || '');
  const soloZip = files.length > 0 && files.every(isZip);
  const st = {
    azione: 'crea',
    modoC: ['uno', 'peso', 'parti'].includes(pref.modoC) ? pref.modoC : 'uno',
    modoD: pref.modoD === 'parti' ? 'parti' : 'peso',
    mb: pref.mb > 0 ? pref.mb : 30, partiC: 2, partiD: 3,
    dividiPdf: pref.dividiPdf !== false,
    prot: false, pw: '', vedi: false, tipoP: pref.tipoP === 'compatibile' ? 'compatibile' : 'aes',
    sistema: pref.sistema !== false,
    nome: '', pwE: '', pwOk: null,
  };
  const salvaPref = () => { try { localStorage.setItem(KEY, JSON.stringify({ modoC: st.modoC, modoD: st.modoD, mb: st.mb, dividiPdf: st.dividiPdf, tipoP: st.tipoP, sistema: st.sistema })); } catch { } };
  const mb = b => (b / MB).toLocaleString('it-IT', { maximumFractionDigits: b < 10 * MB ? 1 : 0 }) + ' MB';
  const peso = b => b < MB ? fmtSize(b) : mb(b);
  const num = n => n.toLocaleString('it-IT');
  const stem = n => String(n || '').replace(/\.zip$/i, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Archivio';
  const nomeFile = n => String(n || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\.zip$/i, '').trim();
  const annullato = () => !!Busy.cancelled;
  const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv', xml: 'application/xml', json: 'application/json', html: 'text/html', zip: 'application/zip',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', p7m: 'application/pkcs7-mime' };
  const mimeDi = n => MIME[(String(n).match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase()] || 'application/octet-stream';

  /* ---------- lettura: gli ZIP si leggono (solo l'indice), i file sciolti si comprimono ---------- */
  const lavori = [];
  Busy.show(soloZip ? (files.length > 1 ? 'Lettura degli archivi…' : 'Lettura dell’archivio…') : 'Preparo i file…', { cancellable: true });
  try {
    if (soloZip) {
      for (const [i, f] of files.entries()) {
        Busy.set(i / files.length, f.name);
        let arch;
        try { arch = await Z.leggi(f, { onProg: p => Busy.set((i + p) / files.length, f.name) }); }
        catch (e) { throw Object.assign(codedError(`«${f.name}»: ${e.message}.`, 'INVALID'), { file: f }); }
        lavori.push({ tipo: 'zip', file: f, base: stem(f.name), arch });
      }
    } else {
      const rel = f => f._rel || f.webkitRelativePath || f.name;
      const radici = new Set(files.map(f => rel(f).split('/')[0]));
      const cartella = radici.size === 1 && files.some(f => /\//.test(rel(f)));
      const base = cartella ? stem([...radici][0]) : files.length === 1 ? stem(files[0].name.replace(/\.[^.]+$/, '')) : 'Archivio';
      const arch = await Z.daFile(files, { percorso: rel, annullato, escludiSistema: st.sistema, onProg: (p, n) => Busy.set(p, n.split('/').pop()) });
      lavori.push({ tipo: 'file', base, cartella, arch, nFile: files.length - arch.esclusi.length, peso: files.reduce((a, f) => a + f.size, 0) });
      st.nome = base;
    }
  } catch (e) {
    if (annullato() || e?.codice === 'annullato') throw Object.assign(new Error('annullato'), { name: 'AbortError' });
    throw e;
  } finally { Busy.hide(); }

  // con soli ZIP: dividere quelli più pesanti del limite, altrimenti sfogliarli
  if (soloZip) st.azione = lavori.some(L => L.arch.size > st.mb * MB) ? 'dividi' : 'estrai';
  const cifratiIn = L => L.arch.voci.filter(Z.serveP);
  const conPassword = () => lavori.some(L => cifratiIn(L).length);

  /* ---------- schermata ---------- */
  const main = h('div', { class: 'ws-main zd-main' });
  const lato = h('div', { class: 'zd-lato' }), riass = h('div', { class: 'hint zd-riass', 'aria-live': 'polite' });
  const runBtn = h('button', { class: 'btn primary big btn-run', onclick: () => avvia() });
  const limite = () => Math.round(st.mb * MB);
  const modo = () => st.azione === 'crea' ? st.modoC : st.modoD;
  const opzioni = () => modo() === 'peso' ? { modo: 'peso', limite: limite() } : { modo: 'parti', parti: modo() === 'uno' ? 1 : st.azione === 'crea' ? st.partiC : st.partiD };
  // la password scelta, se è valida (altrimenti il motivo)
  const problemaPw = () => !st.prot ? '' : !st.pw ? 'Scrivi la password, o togli «Proteggi con una password».' : !ZipCifra.passwordValida(st.pw) ? 'Nella password usa lettere senza accenti, numeri e simboli comuni: le lettere accentate non si leggono allo stesso modo in tutti i programmi.' : '';
  const cif = () => st.prot && !problemaPw() ? { tipo: st.tipoP, password: st.pw } : null;

  function disegna() {
    runBtn.hidden = false;
    if (st.azione === 'estrai') { disegnaLatoEstrai(); Estrai.disegna(); return; }
    disegnaLatoDividi(); aggiorna();
  }

  /* ---------- colonna laterale: Crea / Dividi ---------- */
  function disegnaLatoDividi() {
    const crea = st.azione === 'crea';
    const sezAzione = soloZip ? sezioneAzione() : null;
    const nomeIn = crea ? h('input', { class: 'input', value: st.nome, maxlength: '120', 'aria-label': 'Nome dello ZIP', oninput: () => { st.nome = nomeFile(nomeIn.value); aggiorna(); } }) : null;
    const inMb = h('input', { class: 'input zd-mb', type: 'number', min: '1', step: '1', inputmode: 'decimal', value: String(st.mb), 'aria-label': 'Peso massimo di ogni ZIP, in MB',
      oninput: () => { const v = parseFloat(String(inMb.value).replace(',', '.')); if (v > 0) { st.mb = v; salvaPref(); aggiorna(); chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', +c.dataset.v === st.mb)); } } });
    const chips = h('div', { class: 'chips zd-chips', role: 'group', 'aria-label': 'Pesi frequenti' }, ...[10, 20, 25, 30, 50, 100].map(v => h('button', { type: 'button', class: 'chip' + (v === st.mb ? ' on' : ''), 'data-v': String(v), onclick: () => { st.mb = v; salvaPref(); disegnaLatoDividi(); aggiorna(); } }, v + ' MB')));
    const nParti = crea ? st.partiC : st.partiD;
    const inN = h('input', { class: 'input zd-n', type: 'number', min: '2', step: '1', inputmode: 'numeric', value: String(nParti), 'aria-label': 'Numero di ZIP', oninput: () => { const v = parseInt(inN.value, 10); if (v >= 2) { if (crea) st.partiC = v; else st.partiD = v; aggiorna(); } } });
    const modi = crea ? [['uno', 'Un solo ZIP'], ['peso', 'Peso massimo'], ['parti', 'Numero di ZIP']] : [['peso', 'Peso massimo'], ['parti', 'Numero di ZIP']];
    const pdfGrandi = modo() === 'peso' && lavori.some(L => grandi(L).some(v => /\.pdf$/i.test(v.nome) && !v.cifrato));
    const sezDiv = h('div', { class: 'sec zd-opts' }, h('div', { class: 'sec-t' }, crea ? 'Quanti ZIP' : 'Come dividere'),
      seg(modi, modo(), v => { if (crea) st.modoC = v; else st.modoD = v; salvaPref(); disegnaLatoDividi(); aggiorna(); }),
      modo() === 'uno' ? h('div', { class: 'muted small' }, 'Tutti i file in un unico ZIP, con le cartelle così come sono.')
        : modo() === 'peso' ? h('div', { class: 'zd-campo' }, h('label', { class: 'field' }, 'Ogni ZIP al massimo', h('div', { class: 'zd-mbrow' }, inMb, h('span', { class: 'zd-unit' }, 'MB'))), chips,
          h('div', { class: 'muted small' }, 'Ogni ZIP resta sotto questo peso, comunque lo conti il programma di posta (1 MB = 1.000.000 byte). Ognuno si apre da solo: chi lo riceve non deve ricomporre niente.'))
        : h('div', { class: 'zd-campo' }, h('label', { class: 'field' }, 'In quanti ZIP', inN), h('div', { class: 'muted small' }, 'ZIP di peso simile. Ogni file resta intero.')),
      pdfGrandi ? checkbox('Dividi in più PDF quelli troppo grandi', st.dividiPdf, v => { st.dividiPdf = v; salvaPref(); aggiorna(); }, 'Un PDF che da solo supera il peso diventa più PDF di pagine consecutive, ognuno sotto il limite.') : null);
    const esclusi = lavori[0]?.arch.esclusi || [];
    lato.replaceChildren(...[sezAzione,
      crea ? h('div', { class: 'sec' }, h('div', { class: 'sec-t' }, 'Nome dello ZIP'), h('div', { class: 'zd-mbrow' }, nomeIn, h('span', { class: 'zd-unit' }, '.zip')),
        esclusi.length ? h('div', { class: 'hint small zd-nota' }, `${plural(esclusi.length, 'file di sistema lasciato fuori', 'file di sistema lasciati fuori')} (${[...new Set(esclusi.map(n => n.split('/').pop().replace(/^\._.*/, '._*')))].slice(0, 3).join(', ')}): li creano Windows e Mac da soli e a chi riceve non servono.`) : null) : null,
      sezDiv, sezionePassword()].filter(Boolean));
  }
  function sezioneAzione() {
    return h('div', { class: 'sec zd-azione' }, h('div', { class: 'sec-t' }, 'Cosa vuoi fare'),
      seg([['dividi', 'Dividi ZIP'], ['estrai', 'Estrai i file']], st.azione, v => { st.azione = v; disegna(); }));
  }
  function sezionePassword() {
    const crea = st.azione === 'crea';
    const gia = lavori.reduce((a, L) => a + cifratiIn(L).length, 0);
    const pwIn = h('input', { class: 'input zd-pw', type: st.vedi ? 'text' : 'password', value: st.pw, autocomplete: 'new-password', spellcheck: 'false', 'aria-label': 'Password', placeholder: 'Scrivi una password',
      oninput: () => { st.pw = pwIn.value; avviso(); aggiorna(); } });
    const vedi = h('button', { type: 'button', class: 'btn sm ghost', 'aria-pressed': String(st.vedi), onclick: () => { st.vedi = !st.vedi; pwIn.type = st.vedi ? 'text' : 'password'; vedi.setAttribute('aria-pressed', String(st.vedi)); vedi.lastChild.textContent = st.vedi ? 'Nascondi' : 'Mostra'; } }, ic('eye', 15), h('span', {}, st.vedi ? 'Nascondi' : 'Mostra'));
    const genera = h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { st.pw = nuovaPassword(); pwIn.value = st.pw; st.vedi = true; pwIn.type = 'text'; vedi.setAttribute('aria-pressed', 'true'); vedi.lastChild.textContent = 'Nascondi'; avviso(); aggiorna(); } }, ic('key', 15), 'Genera');
    const copia = h('button', { type: 'button', class: 'btn sm ghost', onclick: () => copiaPw() }, ic('copy', 15), 'Copia');
    const msg = h('div', { class: 'small zd-pwmsg', 'aria-live': 'polite' });
    const avviso = () => { const p = problemaPw(); msg.className = 'small zd-pwmsg' + (p && st.pw ? ' err' : ''); msg.textContent = st.pw && p ? p : st.pw && st.pw.length < 8 ? 'Password corta: con almeno 8 caratteri è molto più difficile da indovinare.' : ''; };
    avviso();
    const tipo = seg([['aes', 'AES-256 (consigliata)'], ['compatibile', 'Compatibile']], st.tipoP, v => { st.tipoP = v; salvaPref(); disegnaLatoDividi(); aggiorna(); });
    const spiega = st.tipoP === 'aes'
      ? 'Protezione forte. Si apre con 7-Zip, WinRAR, WinZip, Keka (Mac) o con file360 («Estrai i file»). Esplora file di Windows e Utility Archivio del Mac non la aprono.'
      : 'Si apre con un doppio clic su Windows e Mac, ma la protezione è debole: ferma i curiosi, non chi vuole davvero leggere i file. Per dati personali o riservati scegli AES-256.';
    return h('div', { class: 'sec zd-prot' }, h('div', { class: 'sec-t' }, 'Password'),
      checkbox('Proteggi con una password', st.prot, v => { st.prot = v; disegnaLatoDividi(); aggiorna(); if (v) setTimeout(() => lato.querySelector('.zd-pw')?.focus(), 30); },
        crea ? 'Chi riceve lo ZIP vede i nomi dei file, ma per aprirli serve la password.' : 'Si applica ai file dell’archivio; chi riceve vede i nomi, ma per aprirli serve la password.'),
      st.prot ? h('div', { class: 'zd-pwbox' },
        h('div', { class: 'zd-pwrow' }, pwIn, vedi), h('div', { class: 'row zd-pwact' }, genera, copia), msg, tipo,
        // la scelta e le sue conseguenze restano sempre in vista (non sono un aiuto facoltativo)
        h('div', { class: 'hint small zd-spiega' + (st.tipoP === 'compatibile' ? ' warn' : '') }, spiega),
        h('div', { class: 'muted small' }, 'Comunica la password per un’altra strada (telefono, messaggio), non nella stessa email dello ZIP. file360 non la salva da nessuna parte: annotala.'),
        gia && !crea ? h('div', { class: 'hint small zd-nota' }, `${plural(gia, 'file era già protetto', 'file erano già protetti')}: ${gia === 1 ? 'resta' : 'restano'} con la password di prima.`) : null) : null);
  }
  function nuovaPassword() {
    const A = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = [];
    while (out.length < 16) { const b = crypto.getRandomValues(new Uint8Array(32)); for (const x of b) if (x < 248 && out.length < 16) out.push(A[x % A.length]); }
    return out.join('').replace(/(.{4})(?=.)/g, '$1-');
  }
  async function copiaPw() {
    try { await navigator.clipboard.writeText(st.pw); toast('Password copiata'); } catch { toast('Non riesco a copiare: selezionala e copiala a mano', 'error'); }
  }
  // file che da soli superano il peso (con la loro cartella): per l'avviso e la casella dei PDF
  const grandi = L => { if (modo() !== 'peso') return []; const P = Z.piano(Z.proteggi(L.arch, cif()), { modo: 'peso', limite: limite() }); return P.fuori; };

  /* ---------- anteprima: quali file in quale ZIP ---------- */
  function nomiDi(L, n) {
    const base = st.azione === 'crea' ? (st.nome || L.base) : L.base;
    return i => n === 1 ? `${base}.zip` : Z.nomeParte(base, i, n);
  }
  function aggiorna() {
    if (st.azione === 'estrai') return;
    const blocchi = [];
    let nTot = 0, errore = problemaPw();
    if (modo() === 'peso' && !(st.mb >= 0.05)) errore = 'Scrivi un peso di almeno 0,05 MB.';
    if (st.azione === 'crea' && !st.nome) errore = 'Scrivi il nome dello ZIP.';
    for (const L of lavori) {
      const voci = L.arch.voci, fileV = voci.filter(v => !v.dir), pesoIn = L.tipo === 'zip' ? L.arch.size : L.peso;
      const compresso = voci.reduce((a, v) => a + v.csize, 0);
      const testa = h('div', { class: 'zd-src' }, h('span', { class: 'zd-src-ic', 'aria-hidden': 'true' }, ic(L.tipo === 'zip' ? 'zip' : L.cartella ? 'folder' : 'layers', 22)),
        h('div', {}, h('b', {}, L.tipo === 'zip' ? L.file.name : L.cartella ? `Cartella «${L.base}»` : plural(L.nFile, 'file', 'file')),
          h('span', { class: 'muted small' }, [peso(pesoIn), plural(fileV.length, 'file', 'file'), voci.length - fileV.length ? plural(voci.length - fileV.length, 'cartella', 'cartelle') : null,
            L.tipo === 'file' ? `compressi ${peso(compresso)}${pesoIn > 0 && compresso < pesoIn * 0.97 ? ` (−${Math.round((1 - compresso / pesoIn) * 100)}%)` : ''}` : null,
            cifratiIn(L).length ? 'con password' : null].filter(Boolean).join(' · '))));
      if (errore) { blocchi.push(h('div', { class: 'zd-blocco' }, testa)); continue; }
      const A = Z.proteggi(L.arch, cif()), P = Z.piano(A, opzioni()); L.anteprima = P; nTot += P.parti.length;
      const G = new Set(P.fuori), nomeI = nomiDi(L, P.parti.length);
      const righe = P.parti.map((q, i) => {
        const big = q.voci.filter(v => G.has(v)), soloFile = q.voci.filter(v => !v.dir);
        const sotto = big.map(v => {
          const cmp = v.method === 0 && !v.cifrato, pdf = /\.pdf$/i.test(v.nome) && !v.cifrato && st.dividiPdf;
          return h('div', { class: 'zd-warn small' }, ic('alert', 14), `«${v.nome.split('/').pop()}» (${peso(v.csize)}) da solo supera ${num(st.mb)} MB: ` + (cmp ? 'è salvato senza compressione, provo a comprimerlo' + (pdf ? ' (o lo divido in più PDF)' : '') + '.' : pdf ? `lo divido in circa ${Math.ceil(v.csize / (limite() * 0.95))} PDF.` : 'resta intero, in uno ZIP più pesante del limite.'));
        });
        const elenco = h('ul', { class: 'zd-elenco small' }, ...soloFile.slice(0, 8).map(v => h('li', {}, v.nome)), soloFile.length > 8 ? h('li', { class: 'muted' }, `e altri ${num(soloFile.length - 8)}`) : null);
        const frac = modo() === 'peso' ? Math.min(1, q.size / limite()) : q.size / Math.max(...P.parti.map(x => x.size));
        return h('details', { class: 'zd-parte' + (q.oltre ? ' oltre' : ''), open: P.parti.length === 1 },
          h('summary', {}, h('span', { class: 'zd-num' }, String(i + 1)), h('span', { class: 'zd-pt' }, h('b', {}, nomeI(i + 1)), h('span', { class: 'muted small' }, `${peso(q.size)} · ${plural(q.nFile, 'file', 'file')}${st.prot && cif() ? ' · con password' : ''}${q.oltre ? ' · oltre il limite' : ''}`)),
            h('span', { class: 'zd-bar', 'aria-hidden': 'true' }, h('i', { style: { width: (frac * 100).toFixed(1) + '%' } }))),
          ...sotto, elenco);
      });
      const unica = st.azione === 'dividi' && P.parti.length === 1 && !P.fuori.length;
      blocchi.push(h('div', { class: 'zd-blocco' }, testa,
        unica ? h('div', { class: 'hint ok' }, modo() === 'peso' ? `Pesa già meno di ${num(st.mb)} MB: sta in uno ZIP solo, non c’è niente da dividere.` : 'Con un solo file dentro non si può dividere in più ZIP.') : h('div', { class: 'zd-parti' }, ...righe)));
    }
    const titolo = st.azione === 'crea' ? 'Crea ZIP' : lavori.length > 1 ? `Dividi ${lavori.length} archivi ZIP` : `Dividi «${lavori[0].file.name}»`;
    main.replaceChildren(h('div', { class: 'toolbar' }, h('div', { class: 'tb-title' }, titolo), h('span', { class: 'muted small' }, 'Apri uno ZIP per vedere i file che contiene')), h('div', { class: 'zd-scroll' }, ...blocchi));
    const daFare = lavori.filter(L => L.anteprima && !(st.azione === 'dividi' && L.anteprima.parti.length === 1 && !L.anteprima.fuori.length));
    runBtn.disabled = !!errore || !daFare.length;
    runBtn.replaceChildren(ic('zip', 18), st.azione === 'dividi' ? 'Dividi ZIP' : nTot > 1 ? `Crea ${num(nTot)} ZIP` : 'Crea lo ZIP');
    riass.hidden = false;
    riass.className = 'hint zd-riass' + (errore ? ' warn' : '');
    riass.textContent = errore || (!daFare.length ? 'Niente da dividere con queste impostazioni.' : nTot === 1 ? 'Verrà creato 1 ZIP, controllato prima di consegnartelo.' : `Verranno creati circa ${num(nTot)} ZIP, controllati uno per uno.`);
  }

  function avvia() { if (st.azione === 'estrai') Estrai.avvia(); else esegui(); }

  /* ---------- creare o dividere davvero: file troppo grandi, ZIP, password, controllo di ognuno ---------- */
  async function esegui() {
    const risultati = [], C = cif();
    const fatto = await withBusy(st.azione === 'crea' ? 'Creazione dello ZIP…' : 'Divisione in corso…', async () => {
      const daFare = lavori.filter(L => !(st.azione === 'dividi' && L.anteprima?.parti.length === 1 && !L.anteprima.fuori.length));
      for (const [k, L] of daFare.entries()) {
        const quota = f => (k + f) / daFare.length;
        let arch = L.arch, esiti = [];
        if (modo() === 'peso') { Busy.set?.(quota(0), 'Controllo i file più grandi…'); ({ arch, esiti } = await Z.sistemaGrandi(L.arch, { limite: limite(), dividiPdf: st.dividiPdf, annullato, oltre: C ? Z.OLTRE[C.tipo] : 0, onProg: (f, n) => Busy.set?.(quota(f * 0.3), `Sistemo «${n.split('/').pop()}»…`) })); }
        if (annullato()) return null;
        const A = Z.proteggi(arch, C), P = Z.piano(A, opzioni()), n = P.parti.length, parti = [], nomeI = nomiDi(L, n);
        for (const [i, q] of P.parti.entries()) {
          const msg = n > 1 ? `ZIP ${i + 1} di ${n}` : 'lo ZIP';
          Busy.set?.(quota(0.3 + 0.7 * i / n), C ? `Proteggo con la password ${msg}…` : `Scrivo ${msg}…`);
          const blob = await Z.scrivi(q.voci, A.commento, P.z64, { annullato, onProg: f => Busy.set?.(quota(0.3 + 0.7 * (i + f * 0.5) / n), `Proteggo con la password ${msg}…`) });
          if (blob.size !== q.size) console.warn('zip: peso previsto', q.size, 'reale', blob.size);
          Busy.set?.(quota(0.3 + 0.7 * (i + 0.5) / n), `Controllo ${msg}…`);
          const ver = await Z.verifica(blob, { annullato, password: C?.password || '', nostri: q.voci.map(v => !!v._cif), onProg: f => Busy.set?.(quota(0.3 + 0.7 * (i + 0.5 + f * 0.5) / n), `Controllo ${msg}…`) });
          parti.push({ nome: nomeI(i + 1), blob, nFile: q.nFile, oltre: modo() === 'peso' && blob.size > limite(), ver });
        }
        risultati.push({ L, parti, esiti });
      }
      return true;
    }, { cancellable: true });
    if (fatto) mostraRisultato(risultati, C);
  }

  function mostraRisultato(risultati, C) {
    const tutte = risultati.flatMap(r => r.parti);
    const errori = tutte.flatMap(p => p.ver.errori.map(n => `${p.nome}: ${n}`));
    const controllati = tutte.reduce((a, p) => a + p.ver.controllati, 0), cifrati = tutte.reduce((a, p) => a + p.ver.cifrati, 0), altri = tutte.reduce((a, p) => a + p.ver.altri, 0);
    const scarica = p => download(p.blob, p.nome, 'application/zip');
    const tutteBtn = h('button', { class: 'btn primary big', onclick: async e => { const b = e.currentTarget; b.disabled = true; for (const p of tutte) { scarica(p); await new Promise(r => setTimeout(r, 450)); } b.disabled = false; toast(tutte.length > 1 ? 'Se il browser chiede di scaricare più file, rispondi «Consenti»' : 'Scaricato'); } }, ic('download', 18), tutte.length > 1 ? `Scarica tutti (${tutte.length})` : 'Scarica lo ZIP');
    const cartellaBtn = typeof window.showDirectoryPicker === 'function' && !IS_ARTIFACT && tutte.length > 1 ? h('button', { class: 'btn big', onclick: async () => {
      let dir; try { dir = await window.showDirectoryPicker({ id: 'file360-zip', mode: 'readwrite' }); } catch (e) { if (e?.name !== 'AbortError') toast('Non riesco ad aprire la cartella: ' + (e?.message || 'il browser non lo permette'), 'error'); return; }
      const ok = await withBusy('Salvataggio nella cartella…', async () => { for (const [i, p] of tutte.entries()) { Busy.set?.(i / tutte.length, p.nome); const fh = await dir.getFileHandle(p.nome, { create: true }); const w = await fh.createWritable(); await p.blob.stream().pipeTo(w); } return true; });
      if (ok) toast(`${plural(tutte.length, 'ZIP salvato', 'ZIP salvati')} nella cartella «${dir.name}»`);
    } }, ic('folder', 18), 'Salva in una cartella') : null;
    const condividi = canShareFiles() && tutte.reduce((a, p) => a + p.blob.size, 0) < 200 * MB ? h('button', { class: 'btn big', onclick: async () => { try { await navigator.share({ files: tutte.map(p => new File([p.blob], p.nome, { type: 'application/zip' })) }); } catch (e) { if (e?.name !== 'AbortError') toast('Condivisione non riuscita', 'error'); } } }, ic('share', 18), 'Condividi') : null;
    const note = [];
    for (const r of risultati) for (const e of r.esiti) {
      const nome = e.voce.nome.split('/').pop();
      if (e.come === 'ricompresso') note.push(`«${nome}» era salvato senza compressione: compresso, ora pesa ${peso(e.nuove[0].csize)} (prima ${peso(e.voce.csize)}).`);
      else if (e.come === 'pdf') note.push(`«${nome}» (${peso(e.voce.csize)}) è diviso in ${e.nuove.length} PDF di pagine consecutive: ${e.nuove.map(v => `pagine ${v.daPdf.da}–${v.daPdf.a}`).join(', ')}.`);
      else note.push(`«${nome}» (${peso(e.voce.csize)}) da solo supera ${num(st.mb)} MB: è intero in uno ZIP più pesante del limite.`);
    }
    const esitoTesto = errori.length ? `Attenzione: ${plural(errori.length, 'file non torna', 'file non tornano')} uguale all’originale. Non usare questi ZIP: ${errori.slice(0, 3).join('; ')}${errori.length > 3 ? '…' : ''}`
      : `Controllati: ${plural(controllati, 'file si apre ed è identico', 'file si aprono e sono identici')} all’originale` + (C ? ', con la password' : '') + (cifrati ? `; ${plural(cifrati, 'file con password copiato', 'file con password copiati')} così com’è (si apre con la password di prima)` : '') + (altri ? `; ${plural(altri, 'file', 'file')} con una compressione rara copiati così come sono` : '') + '.';
    const pwBox = C ? (() => {
      const val = h('code', { class: 'zd-pwval' }, '•'.repeat(Math.min(16, C.password.length)));
      let vis = false;
      return h('div', { class: 'hint zd-pwres' }, ic('key', 16), h('div', {},
        h('b', {}, C.tipo === 'aes' ? 'Protetti con password (AES-256)' : 'Protetti con password (compatibile)'),
        h('div', { class: 'zd-pwriga' }, val,
          h('button', { type: 'button', class: 'btn sm ghost', onclick: e => { vis = !vis; val.textContent = vis ? C.password : '•'.repeat(Math.min(16, C.password.length)); e.currentTarget.lastChild.textContent = vis ? 'Nascondi' : 'Mostra'; } }, ic('eye', 14), h('span', {}, 'Mostra')),
          h('button', { type: 'button', class: 'btn sm ghost', onclick: () => copiaPw() }, ic('copy', 14), 'Copia')),
        h('div', { class: 'small' }, C.tipo === 'aes' ? 'Chi riceve li apre con 7-Zip, WinRAR, WinZip, Keka o con file360. Invia la password per un’altra strada.' : 'Chi riceve li apre con un doppio clic su Windows e Mac. Invia la password per un’altra strada.')));
    })() : null;
    const blocchi = risultati.map(r => h('div', { class: 'zd-blocco' },
      risultati.length > 1 ? h('div', { class: 'sec-t' }, r.L.file?.name || r.L.base) : null,
      h('div', { class: 'res-list zd-res' }, ...r.parti.map(p => h('div', { class: 'res-row' + (p.oltre ? ' zd-oltre' : '') },
        h('span', { class: 'muted' }, ic('zip', 22)),
        h('div', { class: 'rn' }, h('b', { title: p.nome }, p.nome), h('span', { class: 'muted small' }, `${peso(p.blob.size)} · ${plural(p.nFile, 'file', 'file')}${p.oltre ? ' · oltre il limite' : ''}`)),
        h('button', { class: 'btn sm res-dl', onclick: () => scarica(p) }, ic('download', 16), 'Scarica'))))));
    main.replaceChildren(h('div', { class: 'toolbar' }, h('div', { class: 'tb-title' }, tutte.length === 1 ? 'Lo ZIP è pronto' : `${tutte.length} ZIP pronti`),
      h('button', { class: 'btn sm ghost', onclick: () => disegna() }, ic('undo', 15), 'Cambia impostazioni')),
      h('div', { class: 'zd-scroll' },
        h('div', { class: 'hint zd-ver ' + (errori.length ? 'err' : 'ok') }, ic(errori.length ? 'alert' : 'shield', 16), h('span', {}, esitoTesto)),
        pwBox, ...note.map(t => h('div', { class: 'hint zd-nota' }, t)),
        h('div', { class: 'res-cta' + (cartellaBtn || condividi ? ' two' : '') }, tutteBtn, cartellaBtn || condividi),
        ...blocchi,
        h('p', { class: 'muted small zd-priv' }, ic('shield', 13), ' Tutto è avvenuto sul tuo dispositivo: nessun file è stato caricato online.')));
    riass.hidden = true;
    if (!errori.length) toast(tutte.length === 1 ? 'ZIP pronto e controllato' : `${tutte.length} ZIP pronti e controllati`);
  }

  /* =====================================================================
     Estrai i file: si sfoglia l'archivio come una cartella, si cerca, si sceglie, si estrae
     ===================================================================== */
  const Estrai = (() => {
    const E = { L: lavori.length === 1 ? lavori[0] : null, nodo: null, cerca: '', sel: new Set(), mostra: 300, esito: null, alberi: new Map() };
    const nomeOrd = (a, b) => a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' });
    const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    function albero(L) {
      const k = L.arch; if (E.alberi.has(k) && E.alberi.get(k).sistema === st.sistema) return E.alberi.get(k).rad;
      const rad = { nome: L.file.name, cartelle: new Map(), file: [], n: 0, size: 0, padre: null, L };
      const nodo = parti => { let c = rad; for (const x of parti) { if (!c.cartelle.has(x)) c.cartelle.set(x, { nome: x, cartelle: new Map(), file: [], n: 0, size: 0, padre: c, L }); c = c.cartelle.get(x); } return c; };
      for (const v of L.arch.voci) {
        if (st.sistema && Z.diSistema(v.nome)) continue;
        const parti = v.nome.replace(/\\/g, '/').split('/').filter(x => x && x !== '.' && x !== '..');
        if (v.dir) { if (parti.length) nodo(parti); continue; }
        const nome = parti.pop(); if (!nome) continue;
        const c = nodo(parti); c.file.push(v); v._base = nome;
        for (let q = c; q; q = q.padre) { q.n++; q.size += v.usize; }
      }
      E.alberi.set(k, { sistema: st.sistema, rad });
      return rad;
    }
    function* tutti(n) { yield* n.file; for (const c of n.cartelle.values()) yield* tutti(c); }
    const radici = () => lavori.map(albero);
    const visibili = () => E.L ? [...tutti(albero(E.L))] : radici().flatMap(r => [...tutti(r)]);
    const percorso = n => { const p = []; for (let q = n; q?.padre; q = q.padre) p.unshift(q.nome); return p.join('/'); };

    // la password dell'archivio: si prova subito (sul primo file protetto) e si dice se è giusta
    let prova = 0;
    async function provaPw() {
      const mio = ++prova, v = lavori.flatMap(cifratiIn)[0];
      if (!v || !st.pwE) { st.pwOk = null; statoPw(); return; }
      const ok = await Z.provaPassword(v, st.pwE); if (mio !== prova) return;
      st.pwOk = ok; statoPw();
    }
    let pwMsg = null;
    const statoPw = () => { if (!pwMsg) return; pwMsg.className = 'small zd-pwmsg' + (st.pwOk === false ? ' err' : st.pwOk ? ' ok' : ''); pwMsg.replaceChildren(...(st.pwOk === true ? [ic('check', 14), ' La password è giusta.'] : st.pwOk === false ? ['La password non è giusta. Controlla maiuscole e minuscole.'] : [])); };

    function disegnaLatoEstrai() {
      const n = lavori.flatMap(cifratiIn).length;
      let sezPw = null;
      if (n) {
        const pwIn = h('input', { class: 'input zd-pw', type: st.vedi ? 'text' : 'password', value: st.pwE, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Password dell’archivio', placeholder: 'Password dell’archivio',
          oninput: () => { st.pwE = pwIn.value; st.pwOk = null; statoPw(); clearTimeout(pwIn._t); pwIn._t = setTimeout(provaPw, 250); }, onkeydown: e => { if (e.key === 'Enter') provaPw(); } });
        const vedi = h('button', { type: 'button', class: 'btn sm ghost', 'aria-pressed': String(st.vedi), onclick: () => { st.vedi = !st.vedi; pwIn.type = st.vedi ? 'text' : 'password'; vedi.setAttribute('aria-pressed', String(st.vedi)); vedi.lastChild.textContent = st.vedi ? 'Nascondi' : 'Mostra'; } }, ic('eye', 15), h('span', {}, st.vedi ? 'Nascondi' : 'Mostra'));
        pwMsg = h('div', { class: 'small zd-pwmsg', 'aria-live': 'polite' });
        sezPw = h('div', { class: 'sec zd-prot' }, h('div', { class: 'sec-t' }, 'Password'),
          h('div', { class: 'hint small zd-nota' }, n === lavori.reduce((a, L) => a + L.arch.voci.filter(v => !v.dir).length, 0) ? 'I file di questo archivio sono protetti da una password: scrivila per estrarli.' : `${plural(n, 'file è protetto', 'file sono protetti')} da una password: scrivila per estrarli.`),
          h('div', { class: 'zd-pwrow' }, pwIn, vedi), pwMsg);
        statoPw();
      }
      lato.replaceChildren(...[soloZip ? sezioneAzione() : null, sezPw,
        h('div', { class: 'sec' }, h('div', { class: 'sec-t' }, 'Opzioni'),
          checkbox('Nascondi i file di sistema', st.sistema, v => { st.sistema = v; salvaPref(); E.sel.clear(); E.nodo = null; disegna(); }, '__MACOSX, .DS_Store, Thumbs.db: li creano Mac e Windows da soli e non servono a nessuno.'))].filter(Boolean));
    }

    function riga(v) {
      const sel = E.sel.has(v);
      const cb = h('input', { type: 'checkbox', checked: sel, 'aria-label': 'Seleziona ' + v._base, onchange: () => { if (cb.checked) E.sel.add(v); else E.sel.delete(v); piede(); } });
      const anteprima = typeof Preview !== 'undefined' && v.usize < 200 * MB && Preview.can({ bytes: new Uint8Array(1), name: v._base });
      const conChi = typeof Flow !== 'undefined' ? Flow.compatibili([{ name: v._base, type: mimeDi(v._base) }]).filter(id => id !== 'passa') : [];
      return h('div', { class: 'zd-riga' }, h('label', { class: 'zd-cb' }, cb),
        h('span', { class: 'zd-ic', 'aria-hidden': 'true' }, ic(/\.pdf$/i.test(v._base) ? 'pdf' : /\.zip$/i.test(v._base) ? 'zip' : 'file', 18)),
        h('span', { class: 'zd-nm' }, h('b', { title: v.nome }, v._base), h('span', { class: 'muted small' }, [E.cerca ? v.nome.split('/').slice(0, -1).join('/') || null : null, fmtSize(v.usize), dataDi(v), v.cifrato ? 'con password' : null].filter(Boolean).join(' · '))),
        h('span', { class: 'zd-act' },
          anteprima ? h('button', { type: 'button', class: 'btn sm ghost', title: 'Anteprima', 'aria-label': 'Anteprima di ' + v._base, onclick: () => apriAnteprima(v) }, ic('eye', 16)) : null,
          conChi.length ? h('button', { type: 'button', class: 'btn sm ghost', title: 'Apri con uno strumento di file360', 'aria-label': 'Apri ' + v._base + ' con…', onclick: () => apriCon(v, conChi) }, ic('arrow', 16), h('span', { class: 'zd-lbl' }, 'Apri con…')) : null,
          h('button', { type: 'button', class: 'btn sm', title: 'Scarica questo file', 'aria-label': 'Scarica ' + v._base, onclick: () => scaricaUno(v) }, ic('download', 16), h('span', { class: 'zd-lbl' }, 'Scarica'))));
    }
    function rigaCartella(c) {
      const fs = [...tutti(c)], nSel = fs.filter(v => E.sel.has(v)).length;
      const cb = h('input', { type: 'checkbox', checked: fs.length > 0 && nSel === fs.length, 'aria-label': 'Seleziona la cartella ' + c.nome, onchange: () => { for (const v of fs) { if (cb.checked) E.sel.add(v); else E.sel.delete(v); } piede(); } });
      cb.indeterminate = nSel > 0 && nSel < fs.length;
      return h('div', { class: 'zd-riga dir' }, h('label', { class: 'zd-cb' }, cb),
        h('button', { type: 'button', class: 'zd-apri', onclick: () => { E.nodo = c; E.mostra = 300; disegnaElenco(); } },
          h('span', { class: 'zd-ic', 'aria-hidden': 'true' }, ic(c.padre ? 'folder' : 'zip', 18)),
          h('span', { class: 'zd-nm' }, h('b', {}, c.nome), h('span', { class: 'muted small' }, `${plural(c.n, 'file', 'file')} · ${fmtSize(c.size)}`)),
          ic('chevron', 16)));
    }
    const dataDi = v => { const g = v.date & 31, m = (v.date >> 5) & 15, a = (v.date >> 9) + 1980; return g && m ? `${String(g).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}` : ''; };

    const elenco = h('div', { class: 'zd-elenco-f', role: 'list' });
    const briciole = h('nav', { class: 'zd-bric', 'aria-label': 'Percorso nell’archivio' });
    const piedeEl = h('div', { class: 'zd-piede small' });
    const cercaIn = h('input', { class: 'input zd-cerca', type: 'search', placeholder: 'Cerca nell’archivio', 'aria-label': 'Cerca un file nell’archivio', oninput: () => { E.cerca = cercaIn.value.trim(); E.mostra = 300; disegnaElenco(); } });
    const tuttiCb = h('input', { type: 'checkbox', 'aria-label': 'Seleziona tutti i file mostrati', onchange: () => { for (const v of mostrati()) { if (tuttiCb.checked) E.sel.add(v); else E.sel.delete(v); } disegnaElenco(); } });
    // i file dell'elenco attuale (cartella o ricerca), per «Seleziona tutto»
    function mostrati() {
      if (E.cerca) { const q = norm(E.cerca); return visibili().filter(v => norm(v.nome).includes(q)); }
      const n = E.nodo || (E.L ? albero(E.L) : null);
      return n ? [...tutti(n)] : visibili();
    }
    function disegnaElenco() {
      const righe = [];
      let n = E.nodo || (E.L ? albero(E.L) : null);
      // archivio con una sola cartella in cima (il caso più comune): si apre direttamente lì, senza un clic in più
      if (!E.nodo && n) while (!n.file.length && n.cartelle.size === 1) n = n.cartelle.values().next().value;
      if (E.cerca) {
        const trovati = mostrati().sort((a, b) => nomeOrd(a.nome, b.nome));
        righe.push(...trovati.slice(0, E.mostra).map(riga));
        if (!trovati.length) righe.push(h('div', { class: 'zd-vuoto muted' }, `Nessun file contiene «${E.cerca}» nel nome.`));
        if (trovati.length > E.mostra) righe.push(h('button', { type: 'button', class: 'btn sm ghost zd-altri', onclick: () => { E.mostra += 300; disegnaElenco(); } }, `Mostra altri ${num(Math.min(300, trovati.length - E.mostra))} di ${num(trovati.length - E.mostra)}`));
        briciole.replaceChildren(h('span', {}, `${plural(trovati.length, 'file trovato', 'file trovati')}`));
      } else if (!n) {
        righe.push(...radici().map(rigaCartella));
        briciole.replaceChildren(h('span', {}, `${lavori.length} archivi`));
      } else {
        const cartelle = [...n.cartelle.values()].sort((a, b) => nomeOrd(a.nome, b.nome)), fl = [...n.file].sort((a, b) => nomeOrd(a._base, b._base));
        const tutte = [...cartelle.map(c => ['c', c]), ...fl.map(v => ['f', v])];
        righe.push(...tutte.slice(0, E.mostra).map(([t, x]) => t === 'c' ? rigaCartella(x) : riga(x)));
        if (!tutte.length) righe.push(h('div', { class: 'zd-vuoto muted' }, 'Questa cartella è vuota.'));
        if (tutte.length > E.mostra) righe.push(h('button', { type: 'button', class: 'btn sm ghost zd-altri', onclick: () => { E.mostra += 300; disegnaElenco(); } }, `Mostra altri ${num(Math.min(300, tutte.length - E.mostra))} di ${num(tutte.length - E.mostra)}`));
        // briciole: archivio › cartella › sottocartella
        const catena = []; for (let q = n; q; q = q.padre) catena.unshift(q);
        const pezzi = [];
        if (!E.L) pezzi.push(h('button', { type: 'button', class: 'zd-b', onclick: () => { E.nodo = null; disegnaElenco(); } }, 'Archivi'));
        catena.forEach((q, i) => { if (pezzi.length) pezzi.push(h('span', { class: 'zd-sep', 'aria-hidden': 'true' }, '›')); pezzi.push(i === catena.length - 1 ? h('span', { class: 'zd-b on', 'aria-current': 'location' }, q.nome) : h('button', { type: 'button', class: 'zd-b', onclick: () => { E.nodo = q; E.mostra = 300; disegnaElenco(); } }, q.nome)); });
        briciole.replaceChildren(...pezzi);
      }
      elenco.replaceChildren(...righe);
      piede();
    }
    function piede() {
      const m = mostrati(), nSelM = m.filter(v => E.sel.has(v)).length;
      tuttiCb.checked = m.length > 0 && nSelM === m.length; tuttiCb.indeterminate = nSelM > 0 && nSelM < m.length;
      const sel = [...E.sel], tot = visibili().length;
      piedeEl.textContent = sel.length ? `${plural(sel.length, 'file selezionato', 'file selezionati')} · ${fmtSize(sel.reduce((a, v) => a + v.usize, 0))}` : `${plural(tot, 'file', 'file')} · ${fmtSize(visibili().reduce((a, v) => a + v.usize, 0))} da estrarre`;
      const cartella = typeof window.showDirectoryPicker === 'function' && !IS_ARTIFACT;
      const n = sel.length || tot;
      runBtn.disabled = !tot;
      runBtn.replaceChildren(ic(cartella ? 'folder' : 'download', 18), cartella ? (sel.length && sel.length < tot ? `Estrai i selezionati (${num(sel.length)})` : 'Estrai tutto in una cartella') : n === 1 ? 'Scarica il file' : sel.length && sel.length < tot ? `Scarica i selezionati (${num(sel.length)})` : `Scarica tutti i file (${num(n)})`);
      riass.hidden = false; riass.className = 'hint zd-riass';
      riass.textContent = cartella ? 'Scegli dove estrarre: dentro creo una cartella con il nome dell’archivio, con le sottocartelle così come sono.' : n > 1 ? 'Ogni file si scarica a parte: se il browser lo chiede, consenti i download multipli.' : '';
      if (!riass.textContent) riass.hidden = true;
    }
    function disegna() {
      const sorg = E.L ? E.L.file.name : `${lavori.length} archivi ZIP`;
      main.replaceChildren(h('div', { class: 'toolbar zd-tb' }, h('div', { class: 'tb-title' }, `Estrai da «${sorg}»`), cercaIn),
        h('div', { class: 'zd-scroll zd-sfoglia' },
          E.esito,
          h('div', { class: 'zd-testa' }, h('label', { class: 'zd-cb', title: 'Seleziona tutto' }, tuttiCb), briciole),
          elenco, piedeEl,
          h('p', { class: 'muted small zd-priv' }, ic('shield', 13), ' I file si aprono sul tuo dispositivo: l’archivio non viene caricato online.')));
      disegnaElenco();
    }

    // un file in chiaro (decifrato, decompresso e controllato)
    async function inChiaro(v) {
      if (v.cifrato && !st.pwE) throw Object.assign(new Error('serve la password'), { codice: 'password' });
      return new Response(await Z.apri(v, { password: st.pwE })).blob();
    }
    function spiega(e, v) {
      if (e?.codice === 'password') { toast(st.pwE ? 'La password non è giusta' : 'Serve la password dell’archivio', 'error'); const p = lato.querySelector('.zd-pw'); p?.focus(); p?.select?.(); return; }
      toast(`«${v._base}» ${e?.message || 'non si è potuto aprire'}`, 'error');
    }
    async function conAttesa(v, fn) {
      if (v.usize < 8 * MB) { try { return await fn(); } catch (e) { spiega(e, v); return null; } }
      let err = null;
      const r = await withBusy(`Apro «${v._base}»…`, async () => { try { return await fn(); } catch (e) { err = e; return null; } });
      if (err) spiega(err, v);
      return r;
    }
    async function scaricaUno(v) { const b = await conAttesa(v, () => inChiaro(v)); if (b) download(b, Z.percorsoSicuro(v._base) || 'file', mimeDi(v._base)); }
    async function apriAnteprima(v) { const b = await conAttesa(v, () => inChiaro(v)); if (b) Preview.open({ bytes: new Uint8Array(await b.arrayBuffer()), name: v._base }); }
    async function apriCon(v, ids) {
      const b = await conAttesa(v, () => inChiaro(v)); if (!b) return;
      const f = new File([b], v._base, { type: mimeDi(v._base), lastModified: Date.now() });
      const m = modal([h('h3', {}, `Apri «${v._base}» con…`), h('p', { class: 'muted small' }, 'Il file estratto passa allo strumento che scegli, senza scaricarlo.'),
        h('div', { class: 'chips zd-con' }, ids.map(id => h('button', { type: 'button', class: 'chip', style: { '--hue': TOOLS[id].hue }, onclick: () => { m.close(); handoff(id, f); } }, ic(TOOLS[id].icon, 14), TOOLS[id].short))),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: 'var(--s-4)' } }, h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Chiudi'))], { label: 'Apri con' });
    }

    // estrarre: in una cartella scelta (con la struttura) o, dove non si può, scaricando i file uno per uno
    async function avvia() {
      const sel = E.sel.size ? [...E.sel] : visibili();
      if (!sel.length) return;
      const servePw = sel.some(v => v.cifrato);
      if (servePw && (!st.pwE || st.pwOk === false)) { spiega({ codice: 'password' }); return; }
      const cartella = typeof window.showDirectoryPicker === 'function' && !IS_ARTIFACT;
      if (cartella) return inCartella(sel);
      const errori = [];
      const ok = await withBusy(sel.length > 1 ? 'Estraggo i file…' : 'Estraggo il file…', async () => {
        for (const [i, v] of sel.entries()) {
          if (annullato()) return null;
          Busy.set?.(i / sel.length, v._base);
          try { const b = await inChiaro(v); download(b, Z.percorsoSicuro(v._base) || 'file', mimeDi(v._base)); } catch (e) { errori.push([v, e]); }
          if (sel.length > 1) await new Promise(r => setTimeout(r, 450));
        }
        return true;
      }, { cancellable: true });
      if (ok) esito(sel.length - errori.length, errori, null);
    }
    async function inCartella(sel) {
      let dir; try { dir = await window.showDirectoryPicker({ id: 'file360-estrai', mode: 'readwrite' }); } catch (e) { if (e?.name !== 'AbortError') toast('Non riesco ad aprire la cartella: ' + (e?.message || 'il browser non lo permette'), 'error'); return; }
      const errori = []; let fatti = 0; const dove = [];
      const tot = sel.reduce((a, v) => a + v.usize, 0) || 1; let fatto = 0;
      const ok = await withBusy('Estrazione in corso…', async () => {
        // un archivio alla volta, ognuno nella sua cartella (mai sopra file che esistono già)
        for (const L of lavori) {
          const suoi = sel.filter(v => L.arch.voci.includes(v)); if (!suoi.length) continue;
          const radice = await cartellaNuova(dir, stem(L.file.name)); dove.push(radice.name);
          const cache = new Map([['', radice]]), usati = new Set();
          const sotto = async p => { if (cache.has(p)) return cache.get(p); const i = p.lastIndexOf('/'), pa = await sotto(i < 0 ? '' : p.slice(0, i)); const d = await pa.getDirectoryHandle(p.slice(i + 1), { create: true }); cache.set(p, d); return d; };
          // cartelle vuote dell'archivio (solo estraendo tutto)
          if (!E.sel.size) for (const v of L.arch.voci) if (v.dir && !(st.sistema && Z.diSistema(v.nome))) { const p = Z.percorsoSicuro(v.nome); if (p) await sotto(p); }
          for (const v of suoi) {
            if (annullato()) return null;
            Busy.set?.(fatto / tot, v._base);
            // due nomi che diventano uguali (maiuscole, caratteri non validi): «nome (2).ext»
            const p0 = Z.percorsoSicuro(v.nome) || 'file'; let p = p0;
            for (let k = 2; usati.has(p.toLowerCase()); k++) p = p0.replace(/(\.[^./]+)?$/, m => ` (${k})${m}`);
            usati.add(p.toLowerCase());
            const i = p.lastIndexOf('/'), d = await sotto(i < 0 ? '' : p.slice(0, i)), nome = p.slice(i + 1);
            let fh = null;
            try {
              const s = await Z.apri(v, { password: st.pwE });
              fh = await d.getFileHandle(nome, { create: true });
              const w = await fh.createWritable();
              let parz = 0;
              await s.pipeThrough(new TransformStream({ transform(c, ctl) { parz += c.length; if (parz % (4 * MB) < c.length) Busy.set?.((fatto + parz) / tot, v._base); ctl.enqueue(c); } })).pipeTo(w);
              fatti++;
            } catch (e) {
              errori.push([v, e]);
              if (fh) try { await d.removeEntry(nome); } catch { }   // niente file a metà
              if (annullato()) return null;
            }
            fatto += v.usize;
          }
        }
        return true;
      }, { cancellable: true });
      if (ok) esito(fatti, errori, `${dir.name}/${dove.join(', ')}`);
    }
    async function cartellaNuova(dir, nome) {
      nome = Z.percorsoSicuro(nome).replace(/\//g, '-') || 'Archivio';
      for (let k = 1; k < 1000; k++) {
        const n = k === 1 ? nome : `${nome} (${k})`;
        try { await dir.getDirectoryHandle(n); } catch (e) { if (e?.name === 'NotFoundError') return dir.getDirectoryHandle(n, { create: true }); if (e?.name === 'TypeMismatchError') continue; throw e; }
      }
      return dir.getDirectoryHandle(`${nome} (${Date.now()})`, { create: true });
    }
    function esito(fatti, errori, dove) {
      const motivi = errori.slice(0, 4).map(([v, e]) => `«${v._base}»: ${e?.codice === 'password' ? 'password non giusta' : e?.message || 'errore'}`);
      E.esito = h('div', { class: 'hint ' + (errori.length ? 'warn' : 'ok') + ' zd-esito' }, ic(errori.length ? 'alert' : 'check', 16), h('span', {},
        dove ? `${plural(fatti, 'file estratto', 'file estratti')} nella cartella «${dove}», ognuno controllato.` : `${plural(fatti, 'file estratto', 'file estratti')} e ${fatti === 1 ? 'controllato' : 'controllati'}.`,
        errori.length ? ` ${plural(errori.length, 'file non estratto', 'file non estratti')}: ${motivi.join('; ')}${errori.length > 4 ? '…' : ''}` : ''));
      disegna();
      toast(errori.length ? `${plural(fatti, 'file estratto', 'file estratti')}, ${errori.length} con problemi` : `${plural(fatti, 'file estratto', 'file estratti')}`, errori.length ? 'error' : '');
    }
    return { disegna, avvia, disegnaLato: disegnaLatoEstrai };
  })();
  const disegnaLatoEstrai = () => Estrai.disegnaLato();

  workspace(stage, main, [lato, riass], [runBtn]);
  disegna();
}
