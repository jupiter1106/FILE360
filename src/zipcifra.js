/* =====================================================================
   Password negli ZIP, tutto sul dispositivo.
   - AES (WinZip AE-1/AE-2, lo standard di 7-Zip, WinRAR, WinZip, Keka): AES-256 in modalità CTR con contatore
     little-endian, chiavi da PBKDF2-HMAC-SHA1 (1000 giri), controllo d'integrità HMAC-SHA1 (10 byte).
     Lettura anche di AES-128 e AES-192.
   - «compatibile» (ZipCrypto, PKWARE): si apre con Esplora file di Windows e con Utility Archivio del Mac, ma è debole.
   AES e SHA-1 sono scritti qui perché il WebCrypto del browser non ha il contatore little-endian né un HMAC a pezzi
   (i file possono essere di centinaia di MB e si cifrano mentre si leggono).
   ===================================================================== */
export const ZipCifra = (() => {
  /* ---------- AES (solo cifratura: al CTR basta quella) ---------- */
  const SBOX = new Uint8Array(256),
    M0 = new Uint32Array(256),
    M1 = new Uint32Array(256),
    M2 = new Uint32Array(256),
    M3 = new Uint32Array(256);
  (() => {
    const d = new Uint8Array(256);
    for (let i = 0; i < 256; i++) d[i] = i < 128 ? i << 1 : (i << 1) ^ 0x11b;
    let x = 0,
      xi = 0;
    for (let i = 0; i < 256; i++) {
      let sx = xi ^ (xi << 1) ^ (xi << 2) ^ (xi << 3) ^ (xi << 4);
      sx = (sx >>> 8) ^ (sx & 0xff) ^ 0x63;
      SBOX[x] = sx;
      const x2 = d[x],
        x4 = d[x2],
        x8 = d[x4],
        t = (d[sx] * 0x101) ^ (sx * 0x1010100);
      M0[x] = (t << 24) | (t >>> 8);
      M1[x] = (t << 16) | (t >>> 16);
      M2[x] = (t << 8) | (t >>> 24);
      M3[x] = t;
      if (!x) x = xi = 1;
      else {
        x = x2 ^ d[d[d[x8 ^ x2]]];
        xi ^= d[d[xi]];
      }
    }
  })();
  const RCON = [0, 1, 2, 4, 8, 16, 32, 64, 128, 27, 54];
  function chiaveAes(k) {
    const nk = k.length >> 2,
      nr = nk + 6,
      ks = new Uint32Array((nr + 1) * 4);
    for (let i = 0; i < ks.length; i++) {
      if (i < nk) {
        ks[i] = ((k[4 * i] << 24) | (k[4 * i + 1] << 16) | (k[4 * i + 2] << 8) | k[4 * i + 3]) >>> 0;
        continue;
      }
      let t = ks[i - 1];
      if (i % nk === 0) {
        t = (t << 8) | (t >>> 24);
        t = ((SBOX[t >>> 24] << 24) | (SBOX[(t >>> 16) & 255] << 16) | (SBOX[(t >>> 8) & 255] << 8) | SBOX[t & 255]) ^ (RCON[(i / nk) | 0] << 24);
      } else if (nk > 6 && i % nk === 4) t = (SBOX[t >>> 24] << 24) | (SBOX[(t >>> 16) & 255] << 16) | (SBOX[(t >>> 8) & 255] << 8) | SBOX[t & 255];
      ks[i] = (ks[i - nk] ^ t) >>> 0;
    }
    return { ks, nr };
  }
  // cifra il blocco (4 parole big-endian) e scrive i 16 byte in out[o..]
  function blocco({ ks, nr }, a, b, c, e, out, o) {
    let s0 = a ^ ks[0],
      s1 = b ^ ks[1],
      s2 = c ^ ks[2],
      s3 = e ^ ks[3],
      r = 4;
    for (let k = 1; k < nr; k++) {
      const t0 = M0[s0 >>> 24] ^ M1[(s1 >>> 16) & 255] ^ M2[(s2 >>> 8) & 255] ^ M3[s3 & 255] ^ ks[r++];
      const t1 = M0[s1 >>> 24] ^ M1[(s2 >>> 16) & 255] ^ M2[(s3 >>> 8) & 255] ^ M3[s0 & 255] ^ ks[r++];
      const t2 = M0[s2 >>> 24] ^ M1[(s3 >>> 16) & 255] ^ M2[(s0 >>> 8) & 255] ^ M3[s1 & 255] ^ ks[r++];
      const t3 = M0[s3 >>> 24] ^ M1[(s0 >>> 16) & 255] ^ M2[(s1 >>> 8) & 255] ^ M3[s2 & 255] ^ ks[r++];
      s0 = t0;
      s1 = t1;
      s2 = t2;
      s3 = t3;
    }
    const w = (p, q, x, y) => ((SBOX[p >>> 24] << 24) | (SBOX[(q >>> 16) & 255] << 16) | (SBOX[(x >>> 8) & 255] << 8) | SBOX[y & 255]) ^ ks[r++];
    const o0 = w(s0, s1, s2, s3),
      o1 = w(s1, s2, s3, s0),
      o2 = w(s2, s3, s0, s1),
      o3 = w(s3, s0, s1, s2);
    out[o] = o0 >>> 24;
    out[o + 1] = o0 >>> 16;
    out[o + 2] = o0 >>> 8;
    out[o + 3] = o0;
    out[o + 4] = o1 >>> 24;
    out[o + 5] = o1 >>> 16;
    out[o + 6] = o1 >>> 8;
    out[o + 7] = o1;
    out[o + 8] = o2 >>> 24;
    out[o + 9] = o2 >>> 16;
    out[o + 10] = o2 >>> 8;
    out[o + 11] = o2;
    out[o + 12] = o3 >>> 24;
    out[o + 13] = o3 >>> 16;
    out[o + 14] = o3 >>> 8;
    out[o + 15] = o3;
  }
  const bswap = x => ((x << 24) | ((x & 0xff00) << 8) | ((x >>> 8) & 0xff00) | (x >>> 24)) >>> 0;
  // CTR alla WinZip: contatore a 128 bit little-endian che parte da 1; lo stesso giro cifra e decifra
  function ctr(chiave) {
    const K = chiaveAes(chiave),
      ksBuf = new Uint8Array(16 * 64);
    let n = 0,
      pos = ksBuf.length,
      len = ksBuf.length;
    const ricarica = () => {
      for (let j = 0; j < 64; j++) {
        n++;
        blocco(K, bswap(n >>> 0), bswap(Math.floor(n / 4294967296) >>> 0), 0, 0, ksBuf, j * 16);
      }
      pos = 0;
    };
    return d => {
      const out = new Uint8Array(d.length);
      for (let i = 0; i < d.length;) {
        if (pos >= len) ricarica();
        const k = Math.min(len - pos, d.length - i);
        for (let j = 0; j < k; j++) out[i + j] = d[i + j] ^ ksBuf[pos + j];
        i += k;
        pos += k;
      }
      return out;
    };
  }

  /* ---------- SHA-1 a pezzi, HMAC, PBKDF2 ---------- */
  function sha1() {
    const H = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0]),
      W = new Int32Array(80),
      buf = new Uint8Array(64);
    let bl = 0,
      tot = 0;
    const giro = (d, o) => {
      for (let i = 0; i < 16; i++) W[i] = (d[o + 4 * i] << 24) | (d[o + 4 * i + 1] << 16) | (d[o + 4 * i + 2] << 8) | d[o + 4 * i + 3];
      for (let i = 16; i < 80; i++) {
        const x = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16];
        W[i] = (x << 1) | (x >>> 31);
      }
      let a = H[0],
        b = H[1],
        c = H[2],
        e = H[3],
        f = H[4],
        i = 0,
        t = 0;
      for (; i < 20; i++) {
        t = (((a << 5) | (a >>> 27)) + ((b & c) | (~b & e)) + 0x5a827999 + f + W[i]) | 0;
        f = e;
        e = c;
        c = (b << 30) | (b >>> 2);
        b = a;
        a = t;
      }
      for (; i < 40; i++) {
        t = (((a << 5) | (a >>> 27)) + (b ^ c ^ e) + 0x6ed9eba1 + f + W[i]) | 0;
        f = e;
        e = c;
        c = (b << 30) | (b >>> 2);
        b = a;
        a = t;
      }
      for (; i < 60; i++) {
        t = (((a << 5) | (a >>> 27)) + ((b & c) | (b & e) | (c & e)) - 0x70e44324 + f + W[i]) | 0;
        f = e;
        e = c;
        c = (b << 30) | (b >>> 2);
        b = a;
        a = t;
      }
      for (; i < 80; i++) {
        t = (((a << 5) | (a >>> 27)) + (b ^ c ^ e) - 0x359d3e2a + f + W[i]) | 0;
        f = e;
        e = c;
        c = (b << 30) | (b >>> 2);
        b = a;
        a = t;
      }
      H[0] += a;
      H[1] += b;
      H[2] += c;
      H[3] += e;
      H[4] += f;
    };
    const S = {
      agg(d) {
        let i = 0;
        tot += d.length;
        if (bl) {
          const k = Math.min(64 - bl, d.length);
          buf.set(d.subarray(0, k), bl);
          bl += k;
          i = k;
          if (bl === 64) {
            giro(buf, 0);
            bl = 0;
          }
        }
        for (; i + 64 <= d.length; i += 64) giro(d, i);
        if (i < d.length) {
          buf.set(d.subarray(i), 0);
          bl = d.length - i;
        }
        return S;
      },
      fine() {
        const bits = tot * 8,
          pad = new Uint8Array((bl < 56 ? 56 : 120) - bl + 8);
        pad[0] = 0x80;
        const dv = new DataView(pad.buffer);
        dv.setUint32(pad.length - 8, Math.floor(bits / 4294967296));
        dv.setUint32(pad.length - 4, bits >>> 0);
        S.agg(pad);
        const out = new Uint8Array(20),
          o = new DataView(out.buffer);
        for (let i = 0; i < 5; i++) o.setInt32(4 * i, H[i]);
        return out;
      },
      copia() {
        const c = sha1();
        c._set(H, buf, bl, tot);
        return c;
      },
      _set(h, b, l, t) {
        H.set(h);
        buf.set(b);
        bl = l;
        tot = t;
      },
    };
    return S;
  }
  // HMAC-SHA1 con gli stati interno ed esterno pronti (per PBKDF2 servono migliaia di giri)
  function hmacBase(chiave) {
    let k = chiave.length > 64 ? sha1().agg(chiave).fine() : chiave;
    const ip = new Uint8Array(64).fill(0x36),
      op = new Uint8Array(64).fill(0x5c);
    for (let i = 0; i < k.length; i++) {
      ip[i] ^= k[i];
      op[i] ^= k[i];
    }
    const I = sha1().agg(ip),
      O = sha1().agg(op);
    return () => {
      const s = I.copia();
      return {
        agg(d) {
          s.agg(d);
          return this;
        },
        fine() {
          return O.copia().agg(s.fine()).fine();
        },
      };
    };
  }
  function pbkdf2(pw, sale, giri, len) {
    const H = hmacBase(pw),
      out = new Uint8Array(len);
    for (let b = 1, o = 0; o < len; b++, o += 20) {
      const bi = new Uint8Array(sale.length + 4);
      bi.set(sale);
      bi[sale.length] = b >>> 24;
      bi[sale.length + 1] = b >>> 16;
      bi[sale.length + 2] = b >>> 8;
      bi[sale.length + 3] = b;
      let u = H().agg(bi).fine();
      const t = u.slice();
      for (let i = 1; i < giri; i++) {
        u = H().agg(u).fine();
        for (let j = 0; j < 20; j++) t[j] ^= u[j];
      }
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
    const n = LUN[forza],
      d = pbkdf2(te.encode(pw), sale, 1000, 2 * n + 2);
    return { enc: d.subarray(0, n), auth: d.subarray(n, 2 * n), verifica: d.subarray(2 * n, 2 * n + 2) };
  }
  // cifratore: restituisce l'intestazione (sale + verifica), una funzione per i pezzi e la coda (10 byte di HMAC)
  function aesCifra(pw, forza = 3) {
    const sale = casuali(LUN[forza] / 2),
      K = chiaviAes(pw, sale, forza),
      x = ctr(K.enc),
      mac = hmacBase(K.auth)();
    const testa = new Uint8Array(sale.length + 2);
    testa.set(sale);
    testa.set(K.verifica, sale.length);
    return {
      testa,
      pezzo: d => {
        const c = x(d);
        mac.agg(c);
        return c;
      },
      coda: () => mac.fine().subarray(0, 10),
    };
  }
  function aesDecifra(pw, forza, testa) {
    const sl = LUN[forza] / 2,
      K = chiaviAes(pw, testa.subarray(0, sl), forza);
    if (K.verifica[0] !== testa[sl] || K.verifica[1] !== testa[sl + 1]) return null; // password sbagliata
    const x = ctr(K.enc),
      mac = hmacBase(K.auth)();
    return {
      pezzo: d => {
        mac.agg(d);
        return x(d);
      },
      controlla: coda => {
        const m = mac.fine();
        for (let i = 0; i < 10; i++) if (m[i] !== coda[i]) return false;
        return true;
      },
    };
  }
  // il campo extra 0x9901: versione (1 = con CRC, 2 = senza), «AE», forza, metodo vero
  function extraAes(versione, forza, metodo) {
    const b = new Uint8Array(11),
      d = new DataView(b.buffer);
    d.setUint16(0, 0x9901, true);
    d.setUint16(2, 7, true);
    d.setUint16(4, versione, true);
    b[6] = 0x41;
    b[7] = 0x45;
    b[8] = forza;
    d.setUint16(9, metodo, true);
    return b;
  }
  function leggiExtraAes(x) {
    for (let p = 0; p + 4 <= x.length;) {
      const id = x[p] | (x[p + 1] << 8),
        n = x[p + 2] | (x[p + 3] << 8);
      if (id === 0x9901 && n >= 7) return { versione: x[p + 4] | (x[p + 5] << 8), forza: x[p + 8], metodo: x[p + 9] | (x[p + 10] << 8) };
      p += 4 + n;
    }
    return null;
  }

  /* ---------- ZipCrypto («compatibile») ---------- */
  const TC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    TC[n] = c >>> 0;
  }
  function zc(pw) {
    const k = new Uint32Array([0x12345678, 0x23456789, 0x34567890]);
    const agg = c => {
      k[0] = TC[(k[0] ^ c) & 255] ^ (k[0] >>> 8);
      k[1] = (Math.imul((k[1] + (k[0] & 255)) >>> 0, 134775813) + 1) >>> 0;
      k[2] = TC[(k[2] ^ (k[1] >>> 24)) & 255] ^ (k[2] >>> 8);
    };
    const byte = () => {
      const t = (k[2] | 2) & 0xffff;
      return (Math.imul(t, t ^ 1) >>> 8) & 255;
    };
    for (const c of te.encode(pw)) agg(c);
    return {
      cifra: d => {
        const o = new Uint8Array(d.length);
        for (let i = 0; i < d.length; i++) {
          const p = d[i];
          o[i] = p ^ byte();
          agg(p);
        }
        return o;
      },
      decifra: d => {
        const o = new Uint8Array(d.length);
        for (let i = 0; i < d.length; i++) {
          const p = d[i] ^ byte();
          o[i] = p;
          agg(p);
        }
        return o;
      },
    };
  }
  // 12 byte d'intestazione: casuali, l'ultimo è il byte alto del CRC (serve a riconoscere la password)
  function zcCifra(pw, crc) {
    const z = zc(pw),
      h = casuali(12);
    h[11] = crc >>> 24;
    return { testa: z.cifra(h), pezzo: z.cifra, coda: () => new Uint8Array(0) };
  }
  function zcDecifra(pw, testa, controllo) {
    const z = zc(pw),
      h = z.decifra(testa);
    return h[11] === controllo ? { pezzo: z.decifra } : null;
  }

  // per la verifica dell'AES nei test: un blocco cifrato con la chiave data
  const _bloccoAes = (k, b) => {
    const out = new Uint8Array(16),
      w = i => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    blocco(chiaveAes(k), w(0), w(4), w(8), w(12), out, 0);
    return out;
  };
  return {
    aesCifra,
    aesDecifra,
    extraAes,
    leggiExtraAes,
    zcCifra,
    zcDecifra,
    passwordValida,
    LUN,
    _t: { sha1: d => sha1().agg(d).fine(), hmac: (k, d) => hmacBase(k)().agg(d).fine(), pbkdf2, bloccoAes: _bloccoAes, ctr },
  };
})();
