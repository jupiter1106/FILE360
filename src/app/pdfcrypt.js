import { pdfCifrato, sec, tick, workspace } from './attrezzi-pdf.js';
import { checkbox, fmtSize, modal, plural, seg, showResult, stripExt, toast } from './avvio.js';
import { aggiungiStile, h, ic, pigro } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, PDFLib } from './librerie.js';
import { batchRow } from './ocr-strumento.js';
import { ricorda } from './scelte-ricordate.js';
import STILE_DEL_MODULO from '../stile/moduli/app-pdfcrypt.css';
aggiungiStile(STILE_DEL_MODULO, 'app-pdfcrypt');
/* PdfCrypt: proteggere e sbloccare i PDF con password */
/* =====================================================================
   Proteggi e sblocca. PdfCrypt legge e scrive la cifratura standard dei PDF:
   - apertura: RC4 40/128 bit (R2-R3), AES 128 (R4), AES 256 (R5-R6), anche con gli oggetti in «object stream»;
   - protezione: AES 256 bit (R6, la più robusta prevista dal formato), password di apertura e limiti
     (stampa, copia, modifica…).
   Usato anche da openPdf: un PDF protetto si apre in ogni strumento chiedendo la password.
   ===================================================================== */
export const PdfCrypt = pigro(() => {
  const { PDFName, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFString, PDFHexString, PDFNumber, PDFParser, PDFObjectStreamParser, ParseSpeeds } = PDFLib;
  const PAD = Uint8Array.from([
    0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c,
    0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
  ]);
  const cat = (...a) => {
    const n = a.reduce((t, x) => t + x.length, 0),
      o = new Uint8Array(n);
    let k = 0;
    for (const x of a) {
      o.set(x, k);
      k += x.length;
    }
    return o;
  };
  const eq = (a, b, n = Math.min(a.length, b.length)) => {
    if (a.length < n || b.length < n) return false;
    for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  const hex = u => [...u].map(x => x.toString(16).padStart(2, '0')).join('');
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  /* ---------- MD5 e RC4 (non presenti in WebCrypto) ---------- */
  const MD5K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
  const MD5S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  function md5(d) {
    const L = d.length,
      nb = ((L + 8) >>> 6) + 1,
      w = new Uint32Array(nb * 16);
    for (let i = 0; i < L; i++) w[i >> 2] |= d[i] << ((i % 4) * 8);
    w[L >> 2] |= 0x80 << ((L % 4) * 8);
    w[nb * 16 - 2] = (L * 8) >>> 0;
    w[nb * 16 - 1] = Math.floor(L / 0x20000000);
    let a0 = 0x67452301,
      b0 = 0xefcdab89,
      c0 = 0x98badcfe,
      d0 = 0x10325476;
    for (let k = 0; k < w.length; k += 16) {
      let A = a0,
        B = b0,
        C = c0,
        D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) {
          F = (B & C) | (~B & D);
          g = i;
        } else if (i < 32) {
          F = (D & B) | (~D & C);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          F = B ^ C ^ D;
          g = (3 * i + 5) % 16;
        } else {
          F = C ^ (B | ~D);
          g = (7 * i) % 16;
        }
        F = (F + A + MD5K[i] + w[k + g]) >>> 0;
        A = D;
        D = C;
        C = B;
        const s = MD5S[(i >> 4) * 4 + (i % 4)];
        B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
      }
      a0 = (a0 + A) >>> 0;
      b0 = (b0 + B) >>> 0;
      c0 = (c0 + C) >>> 0;
      d0 = (d0 + D) >>> 0;
    }
    const o = new Uint8Array(16),
      dv = new DataView(o.buffer);
    [a0, b0, c0, d0].forEach((v, i) => dv.setUint32(i * 4, v, true));
    return o;
  }
  function rc4(key, data) {
    const S = new Uint8Array(256);
    for (let i = 0; i < 256; i++) S[i] = i;
    for (let i = 0, j = 0; i < 256; i++) {
      j = (j + S[i] + key[i % key.length]) & 255;
      const t = S[i];
      S[i] = S[j];
      S[j] = t;
    }
    const o = new Uint8Array(data.length);
    for (let k = 0, i = 0, j = 0; k < data.length; k++) {
      i = (i + 1) & 255;
      j = (j + S[i]) & 255;
      const t = S[i];
      S[i] = S[j];
      S[j] = t;
      o[k] = data[k] ^ S[(S[i] + S[j]) & 255];
    }
    return o;
  }
  /* ---------- AES e SHA con WebCrypto ---------- */
  const keyCache = new Map();
  const aesKey = k => {
    const id = hex(k);
    let p = keyCache.get(id);
    if (!p) {
      p = crypto.subtle.importKey('raw', k, 'AES-CBC', false, ['encrypt', 'decrypt']);
      if (keyCache.size > 64) keyCache.clear();
      keyCache.set(id, p);
    }
    return p;
  };
  const sha = async (alg, d) => new Uint8Array(await crypto.subtle.digest(alg, d));
  async function aesEnc(key, iv, data, pad = true) {
    const o = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, await aesKey(key), data));
    return pad ? o : o.subarray(0, data.length);
  }
  async function aesDec(key, iv, data, pad = true) {
    const k = await aesKey(key);
    if (pad)
      try {
        return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, k, data));
      } catch {}
    // senza riempimento (o riempimento rovinato): si aggiunge un blocco di riempimento valido e lo si toglie
    if (!data.length || data.length % 16) return new Uint8Array(0);
    const last = data.subarray(data.length - 16);
    const extra = await aesEnc(key, last, new Uint8Array(16).fill(16), false);
    const o = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, k, cat(data, extra)));
    return o;
  }
  // password: per AES 256 in UTF-8 (max 127 byte), per le vecchie in Latin-1 (max 32)
  const pwUtf8 = pw => new TextEncoder().encode((pw || '').normalize('NFKC')).subarray(0, 127);
  const pwPad = pw => {
    const b = [];
    for (const ch of pw || '') {
      const c = ch.codePointAt(0);
      if (c < 256) b.push(c);
    }
    const u = Uint8Array.from(b.slice(0, 32));
    return cat(u, PAD.subarray(0, 32 - u.length));
  };
  // hash di R5/R6 (ISO 32000-2, algoritmo 2.B)
  async function hash6(pw, salt, udata, R) {
    let K = await sha('SHA-256', cat(pw, salt, udata));
    if (R === 5) return K;
    let E,
      i = 0;
    while (i < 64 || E[E.length - 1] > i - 32) {
      const K1 = cat(pw, K, udata),
        rep = new Uint8Array(K1.length * 64);
      for (let j = 0; j < 64; j++) rep.set(K1, j * K1.length);
      E = await aesEnc(K.subarray(0, 16), K.subarray(16, 32), rep, false);
      let sum = 0;
      for (let j = 0; j < 16; j++) sum += E[j];
      K = await sha(['SHA-256', 'SHA-384', 'SHA-512'][sum % 3], E);
      i++;
    }
    return K.subarray(0, 32);
  }

  /* ---------- lettura: il documento con gli oggetti decifrati ---------- */
  // gli «object stream» cifrati non si possono leggere durante l'analisi: si mettono da parte e si leggono dopo
  const STATE = new WeakMap();
  const origFor = PDFObjectStreamParser.forStream;
  PDFObjectStreamParser.forStream = function (raw, t) {
    const s = STATE.get(raw.dict.context);
    if (s && !s.open) {
      const ref = s.last,
        seq = s.seq;
      return {
        parseIntoContext: async () => {
          s.pending.push({ ref, raw, seq });
        },
      };
    }
    return origFor.call(this, raw, t);
  };
  // l'ordine in cui gli oggetti compaiono nel file: con gli aggiornamenti incrementali vince l'ultima versione
  const origHead = PDFParser.prototype.parseIndirectObjectHeader;
  PDFParser.prototype.parseIndirectObjectHeader = function () {
    const r = origHead.call(this);
    const s = STATE.get(this.context);
    if (s && !s.open) {
      s.last = r;
      s.seq++;
      s.top.set(r.objectNumber, s.seq);
    }
    return r;
  };
  // legge un object stream messo da parte, senza sovrascrivere le versioni più recenti degli oggetti
  async function readObjStm(ctx, s, raw, seq) {
    const nums = origFor(raw)
      .parseOffsetsAndObjectNumbers()
      .map(x => x.objectNumber);
    const keep = new Map(nums.filter(n => (s.top.get(n) || 0) > seq).map(n => [n, ctx.lookup(PDFRef.of(n, 0))]));
    await origFor(raw).parseIntoContext();
    for (const n of nums) {
      if (keep.has(n)) {
        const v = keep.get(n);
        if (v) ctx.assign(PDFRef.of(n, 0), v);
      } else s.inStm.add(n);
    }
  }
  const looksEncrypted = pdfCifrato;
  async function parse(bytes) {
    const parser = PDFParser.forBytesWithOptions(bytes, ParseSpeeds.Slow, false, false);
    const s = { pending: [], inStm: new Set(), last: null, open: false, seq: 0, top: new Map() };
    STATE.set(parser.context, s);
    const ctx = await parser.parseDocument();
    return { ctx, s };
  }
  const num = (ctx, o) => {
    o = o instanceof PDFRef ? ctx.lookup(o) : o;
    return o?.asNumber ? o.asNumber() : 0;
  };
  const bytesOf = (ctx, o) => {
    o = o instanceof PDFRef ? ctx.lookup(o) : o;
    return o instanceof PDFString || o instanceof PDFHexString ? o.asBytes() : new Uint8Array(0);
  };
  const nameOf = (ctx, o) => {
    o = o instanceof PDFRef ? ctx.lookup(o) : o;
    return o instanceof PDFName ? o.asString().slice(1) : '';
  };
  // la chiave del file da una password (utente o proprietario); null se sbagliata
  async function deriveKey(ctx, enc, id0, pw) {
    const V = num(ctx, enc.get(PDFName.of('V'))),
      R = num(ctx, enc.get(PDFName.of('R')));
    const O = bytesOf(ctx, enc.get(PDFName.of('O'))),
      U = bytesOf(ctx, enc.get(PDFName.of('U')));
    const P = num(ctx, enc.get(PDFName.of('P'))) | 0;
    const em = enc.lookup(PDFName.of('EncryptMetadata'));
    const encMeta = !(em && em.asBoolean && em.asBoolean() === false);
    // metodo: RC4 o AES, per gli stream e per le stringhe
    let stm = 'rc4',
      str = 'rc4';
    if (V >= 4) {
      const cf = enc.lookup(PDFName.of('CF'));
      const m = n => {
        if (!n || n === 'Identity') return 'none';
        const f = cf instanceof PDFDict ? cf.lookup(PDFName.of(n)) : null;
        const c = f instanceof PDFDict ? nameOf(ctx, f.get(PDFName.of('CFM'))) : '';
        return c === 'AESV3' ? 'aes256' : c === 'AESV2' ? 'aes' : c === 'None' ? 'none' : 'rc4';
      };
      stm = m(nameOf(ctx, enc.get(PDFName.of('StmF'))) || 'Identity');
      str = m(nameOf(ctx, enc.get(PDFName.of('StrF'))) || 'Identity');
    }
    const info = { V, R, P, encMeta, stm, str };
    if (R >= 5) {
      const p = pwUtf8(pw),
        U48 = U.subarray(0, 48);
      const OE = bytesOf(ctx, enc.get(PDFName.of('OE'))),
        UE = bytesOf(ctx, enc.get(PDFName.of('UE')));
      if (eq(await hash6(p, O.subarray(32, 40), U48, R), O.subarray(0, 32), 32))
        return { ...info, key: await aesDec(await hash6(p, O.subarray(40, 48), U48, R), new Uint8Array(16), OE.subarray(0, 32), false), owner: true };
      if (eq(await hash6(p, U.subarray(32, 40), new Uint8Array(0), R), U.subarray(0, 32), 32))
        return {
          ...info,
          key: await aesDec(await hash6(p, U.subarray(40, 48), new Uint8Array(0), R), new Uint8Array(16), UE.subarray(0, 32), false),
          owner: false,
        };
      return null;
    }
    const n = R === 2 ? 5 : Math.max(5, Math.min(16, (num(ctx, enc.get(PDFName.of('Length'))) || 40) / 8));
    const pLE = Uint8Array.from([P & 255, (P >> 8) & 255, (P >> 16) & 255, (P >>> 24) & 255]);
    const keyFrom = up => {
      let k = md5(cat(up, O.subarray(0, 32), pLE, id0, R >= 4 && !encMeta ? Uint8Array.from([255, 255, 255, 255]) : new Uint8Array(0)));
      if (R >= 3) for (let i = 0; i < 50; i++) k = md5(k.subarray(0, n));
      return k.slice(0, n);
    };
    const userOk = key => {
      if (R === 2) return eq(rc4(key, PAD), U, 32);
      let x = rc4(key, md5(cat(PAD, id0)));
      for (let i = 1; i <= 19; i++)
        x = rc4(
          key.map(b => b ^ i),
          x,
        );
      return eq(x, U, 16);
    };
    let key = keyFrom(pwPad(pw));
    if (userOk(key)) return { ...info, key, owner: false };
    // come password del proprietario: si ricava quella dell'utente
    let ok = md5(pwPad(pw));
    if (R >= 3) for (let i = 0; i < 50; i++) ok = md5(ok);
    ok = ok.subarray(0, n);
    let up = O.subarray(0, 32);
    if (R === 2) up = rc4(ok, up);
    else
      for (let i = 19; i >= 0; i--)
        up = rc4(
          ok.map(b => b ^ i),
          up,
        );
    key = keyFrom(up);
    if (userOk(key)) return { ...info, key, owner: true };
    return null;
  }
  function objKey(k, ref, aes) {
    const n = ref.objectNumber,
      g = ref.generationNumber;
    return md5(
      cat(
        k.key,
        Uint8Array.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, g & 255, (g >> 8) & 255]),
        aes ? Uint8Array.from([0x73, 0x41, 0x6c, 0x54]) : new Uint8Array(0),
      ),
    ).subarray(0, Math.min(16, k.key.length + 5));
  }
  async function decBytes(k, method, ref, data) {
    if (method === 'none') return data;
    if (method === 'rc4') return rc4(objKey(k, ref, false), data);
    if (data.length < 16) return new Uint8Array(0);
    const key = method === 'aes256' ? k.key : objKey(k, ref, true);
    return aesDec(key, data.subarray(0, 16), data.subarray(16));
  }
  const isSig = d => d instanceof PDFDict && (d.has(PDFName.of('ByteRange')) || nameOf(null, d.get(PDFName.of('Type'))) === 'Sig');
  // tutte le stringhe di un oggetto (anche annidate), con la funzione che le sostituisce
  function collectStrings(o, out, parentSig = false) {
    if (o instanceof PDFDict) {
      const sig = isSig(o);
      for (const [kk, v] of o.entries()) {
        if (v instanceof PDFString || v instanceof PDFHexString) {
          if (!(sig && kk.asString() === '/Contents')) out.push([v, nv => o.set(kk, nv)]);
        } else collectStrings(v, out, sig);
      }
    } else if (o instanceof PDFArray)
      o.asArray().forEach((v, i) => {
        if (v instanceof PDFString || v instanceof PDFHexString) out.push([v, nv => o.set(i, nv)]);
        else collectStrings(v, out);
      });
  }
  // informazioni senza aprire: è cifrato? serve una password? quali limiti?
  async function inspect(bytes) {
    if (!looksEncrypted(bytes)) return { encrypted: false };
    const { ctx } = await parse(bytes);
    const enc = ctx.lookup(ctx.trailerInfo.Encrypt);
    if (!(enc instanceof PDFDict)) return { encrypted: false };
    const id0 = (() => {
      const id = ctx.trailerInfo.ID;
      const a = id instanceof PDFRef ? ctx.lookup(id) : id;
      return a instanceof PDFArray ? bytesOf(ctx, a.get(0)) : new Uint8Array(0);
    })();
    const k = await deriveKey(ctx, enc, id0, '');
    const V = num(ctx, enc.get(PDFName.of('V'))),
      R = num(ctx, enc.get(PDFName.of('R'))),
      P = num(ctx, enc.get(PDFName.of('P'))) | 0;
    const method =
      R >= 5
        ? 'AES 256 bit'
        : (k?.stm || '') === 'aes' || /AESV2/.test(String(enc.lookup(PDFName.of('CF')) || ''))
          ? 'AES 128 bit'
          : R === 2
            ? 'RC4 40 bit'
            : 'RC4 128 bit';
    return { encrypted: true, needsPassword: !k, method, perms: permsOf(P), P, V, R };
  }
  const PERMS = [
    ['print', 4, 'Stampa'],
    ['modify', 8, 'Modifica'],
    ['copy', 16, 'Copia del testo'],
    ['annot', 32, 'Commenti'],
    ['fill', 256, 'Compilazione moduli'],
    ['assemble', 1024, 'Riordino pagine'],
    ['hq', 2048, 'Stampa in alta qualità'],
  ];
  const permsOf = P => Object.fromEntries(PERMS.map(([id, bit]) => [id, !!(P & bit)]));
  // apre un PDF cifrato con la password (anche vuota); errore WRONG se non va
  async function decrypt(bytes, pw = '') {
    const { ctx, s } = await parse(bytes);
    const encRef = ctx.trailerInfo.Encrypt,
      enc = ctx.lookup(encRef);
    if (!(enc instanceof PDFDict)) {
      // non era cifrato: si leggono normalmente gli object stream messi da parte
      s.open = true;
      for (const { raw, seq } of s.pending) await readObjStm(ctx, s, raw, seq);
      return { doc: new PDFDocument(ctx, true, false), info: null };
    }
    const filter = nameOf(ctx, enc.get(PDFName.of('Filter')));
    if (filter && filter !== 'Standard')
      throw Object.assign(
        new Error('Questo PDF è protetto con un certificato digitale (non con una password): si apre solo con il certificato di chi lo ha cifrato.'),
        { code: 'CERT' },
      );
    const idA = ctx.trailerInfo.ID instanceof PDFRef ? ctx.lookup(ctx.trailerInfo.ID) : ctx.trailerInfo.ID;
    const id0 = idA instanceof PDFArray ? bytesOf(ctx, idA.get(0)) : new Uint8Array(0);
    const k = await deriveKey(ctx, enc, id0, pw);
    if (!k) throw Object.assign(new Error('Password non corretta'), { code: 'WRONG' });
    // 1. gli object stream: decifrati e letti
    s.open = true;
    for (const { ref, raw, seq } of s.pending) {
      raw.contents = await decBytes(k, k.stm, ref, raw.contents);
      raw.dict.set(PDFName.of('Length'), PDFNumber.of(raw.contents.length));
      await readObjStm(ctx, s, raw, seq);
    }
    // 2. tutti gli altri oggetti: stringhe e stream
    let n = 0;
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (ref === encRef || s.inStm.has(ref.objectNumber)) continue;
      const strs = [];
      collectStrings(obj instanceof PDFRawStream ? obj.dict : obj, strs);
      if (obj instanceof PDFString || obj instanceof PDFHexString) {
        ctx.assign(ref, PDFHexString.of(hex(await decBytes(k, k.str, ref, obj.asBytes()))));
        continue;
      }
      for (const [v, set] of strs) set(PDFHexString.of(hex(await decBytes(k, k.str, ref, v.asBytes()))));
      if (obj instanceof PDFRawStream) {
        const d = obj.dict,
          type = nameOf(ctx, d.get(PDFName.of('Type')));
        const f = d.lookup(PDFName.of('Filter')),
          fl = f instanceof PDFArray ? f.asArray().map(x => nameOf(ctx, x)) : [nameOf(ctx, f)];
        if (type === 'XRef' || (type === 'Metadata' && !k.encMeta) || fl.includes('Crypt')) continue;
        obj.contents = await decBytes(k, k.stm, ref, obj.contents);
        d.set(PDFName.of('Length'), PDFNumber.of(obj.contents.length));
      }
      if (++n % 200 === 0) await tick();
    }
    ctx.delete(encRef);
    ctx.trailerInfo.Encrypt = undefined;
    return { doc: new PDFDocument(ctx, true, false), info: { ...k, key: undefined, perms: permsOf(k.P) } };
  }
  async function decryptToBytes(bytes, pw = '') {
    const { doc, info } = await decrypt(bytes, pw);
    return { bytes: await doc.save({ useObjectStreams: true, updateFieldAppearances: false }), info };
  }

  /* ---------- scrittura: AES 256 bit (R6) ---------- */
  async function encrypt(bytes, { userPw = '', ownerPw = '', perms = {} } = {}) {
    // copia pulita senza object stream: ogni stringa e ogni stream si cifra per conto suo
    let doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
    try {
      doc.setProducer('file360');
      doc.setModificationDate(new Date());
    } catch {}
    doc = await PDFDocument.load(await doc.save({ useObjectStreams: false, updateFieldAppearances: false }), { updateMetadata: false });
    const ctx = doc.context,
      FK = rnd(32);
    const up = pwUtf8(userPw),
      op = pwUtf8(ownerPw || hex(rnd(16)));
    // U, UE, O, OE
    const uvs = rnd(8),
      uks = rnd(8);
    const U = cat(await hash6(up, uvs, new Uint8Array(0), 6), uvs, uks);
    const UE = await aesEnc(await hash6(up, uks, new Uint8Array(0), 6), new Uint8Array(16), FK, false);
    const ovs = rnd(8),
      oks = rnd(8);
    const O = cat(await hash6(op, ovs, U, 6), ovs, oks);
    const OE = await aesEnc(await hash6(op, oks, U, 6), new Uint8Array(16), FK, false);
    let P = 0xfffff0c0 | 0;
    for (const [id, bit] of PERMS) if (perms[id] !== false) P |= bit;
    P |= 512; // estrazione per l'accessibilità (lettori di schermo): sempre permessa
    const pb = Uint8Array.from([P & 255, (P >> 8) & 255, (P >> 16) & 255, (P >>> 24) & 255, 255, 255, 255, 255, 0x54, 0x61, 0x64, 0x62, ...rnd(4)]);
    const Perms = await aesEnc(FK, new Uint8Array(16), pb, false);
    const enc = async data => {
      const iv = rnd(16);
      return cat(iv, await aesEnc(FK, iv, data));
    };
    let n = 0;
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (obj instanceof PDFString || obj instanceof PDFHexString) {
        ctx.assign(ref, PDFHexString.of(hex(await enc(obj.asBytes()))));
        continue;
      }
      const strs = [];
      collectStrings(obj instanceof PDFRawStream ? obj.dict : obj, strs);
      for (const [v, set] of strs) set(PDFHexString.of(hex(await enc(v.asBytes()))));
      if (obj instanceof PDFRawStream) {
        obj.contents = await enc(obj.contents);
        obj.dict.set(PDFName.of('Length'), PDFNumber.of(obj.contents.length));
      }
      if (++n % 200 === 0) await tick();
    }
    const H = u => PDFHexString.of(hex(u));
    const encDict = ctx.obj({
      Filter: 'Standard',
      V: 5,
      R: 6,
      Length: 256,
      StmF: 'StdCF',
      StrF: 'StdCF',
      P,
      EncryptMetadata: true,
      CF: { StdCF: { Type: 'CryptFilter', AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 } },
    });
    encDict.set(PDFName.of('O'), H(O));
    encDict.set(PDFName.of('U'), H(U));
    encDict.set(PDFName.of('OE'), H(OE));
    encDict.set(PDFName.of('UE'), H(UE));
    encDict.set(PDFName.of('Perms'), H(Perms));
    ctx.trailerInfo.Encrypt = ctx.register(encDict);
    const id = H(md5(rnd(32)));
    ctx.trailerInfo.ID = ctx.obj([id, id]);
    return doc.save({ useObjectStreams: false, updateFieldAppearances: false, addDefaultPage: false });
  }
  return { looksEncrypted, inspect, decrypt, decryptToBytes, encrypt, PERMS, permsOf, md5, rc4 };
});

/* finestra per la password, usata da openPdf e da «Proteggi e sblocca» */
function askPdfPassword(name, { wrong = false } = {}) {
  return new Promise(res => {
    let done = false;
    const inp = h('input', {
      class: 'input',
      type: 'password',
      autocomplete: 'off',
      placeholder: 'Password',
      onkeydown: e => {
        if (e.key === 'Enter') ok();
      },
    });
    const eye = h(
      'button',
      {
        class: 'btn ghost sm',
        title: 'Mostra la password',
        onclick: () => {
          inp.type = inp.type === 'password' ? 'text' : 'password';
        },
      },
      ic('eye', 18),
    );
    const m = modal(
      h(
        'div',
        { class: 'pw-ask' },
        h('div', { class: 'pw-ask-ic' }, ic('key', 24)),
        h('h3', {}, 'PDF protetto da password'),
        h('p', { class: 'muted' }, `Per aprire «${name}» serve la password con cui è stato protetto.`),
        h('div', { class: 'pw-row' }, inp, eye),
        wrong ? h('div', { class: 'err-text' }, 'Password non corretta: riprova.') : null,
        h(
          'div',
          { class: 'row end', style: { marginTop: '14px', gap: '8px', justifyContent: 'flex-end' } },
          h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'),
          h('button', { class: 'btn primary', onclick: ok }, 'Apri'),
        ),
      ),
      { width: 420, onClose: () => fin(null) },
    );
    m.box.parentElement.style.zIndex = 70; // sopra la schermata di attesa dell'apertura
    function ok() {
      fin(inp.value);
    }
    function fin(v) {
      if (done) return;
      done = true;
      m.close();
      res(v);
    }
    setTimeout(() => inp.focus(), 50);
  });
}

// apre un PDF cifrato: senza password se basta, altrimenti chiedendola. Restituisce i byte in chiaro.
export async function unlockForOpen(bytes, name) {
  let wrong = false;
  try {
    const r = await PdfCrypt.decryptToBytes(bytes, '');
    return { ...r, asked: false };
  } catch (e) {
    if (e.code !== 'WRONG') throw e;
  }
  for (;;) {
    const pw = await askPdfPassword(name, { wrong });
    if (pw == null) throw new Error(`«${name}» è protetto da password: senza la password non si può aprire.`);
    try {
      const r = await PdfCrypt.decryptToBytes(bytes, pw);
      return { ...r, asked: true };
    } catch (e) {
      if (e.code !== 'WRONG') throw e;
      wrong = true;
    }
  }
}

/* ----------------------------- lo strumento ------------------------------ */
export async function startProteggi(stage, files) {
  const items = await withBusy(
    'Lettura dei file…',
    async () => {
      const out = [];
      for (const [i, f] of files.entries()) {
        Busy.set(i / files.length, f.name);
        const bytes = new Uint8Array(await f.arrayBuffer());
        let info;
        try {
          info = await PdfCrypt.inspect(bytes);
        } catch (e) {
          info = { error: e.message };
        }
        out.push({ file: f, name: f.name, base: stripExt(f.name), bytes, info });
      }
      return out;
    },
    { apre: true },
  );
  const anyLocked = items.some(x => x.info.encrypted),
    needPw = items.some(x => x.info.needsPassword);
  const st = {
    mode: anyLocked ? 'unlock' : 'protect',
    pw: '',
    pw2: '',
    cur: '',
    limit: false,
    owner: '',
    perms: { print: true, hq: true, copy: false, modify: false, annot: true, fill: true, assemble: false },
  };
  // solo i limiti: le password non si salvano mai
  ricorda('proteggi', st, ['limit', 'perms'], { rimetti: () => draw(), quando: () => st.mode === 'protect' });
  const rows = items.map(x => {
    const i = x.info;
    const chip = i.error
      ? h('span', { class: 'chip-st err' }, 'Non leggibile')
      : !i.encrypted
        ? h('span', { class: 'chip-st' }, 'Non protetto')
        : i.needsPassword
          ? h('span', { class: 'chip-st lock' }, ic('key', 13), 'Password per aprire')
          : h('span', { class: 'chip-st warn' }, 'Con limiti');
    const lim = i.encrypted && !i.needsPassword ? PdfCrypt.PERMS.filter(([id]) => !i.perms[id]).map(p => p[2].toLowerCase()) : [];
    const r = batchRow(
      x.name,
      [fmtSize(x.bytes.length), i.encrypted ? i.method : '', lim.length ? 'bloccati: ' + lim.join(', ') : ''].filter(Boolean).join(' · '),
      h('div', { class: 'pw-thumb' }, ic(i.encrypted ? 'key' : 'shield', 20)),
    );
    r.stEl.textContent = '';
    r.stEl.before(chip);
    return r;
  });
  const side = h('div', { class: 'opt-stack' });
  const strength = pw => {
    if (!pw) return [0, ''];
    let s = 0;
    if (pw.length >= 8) s++;
    if (pw.length >= 12) s++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
    if (/\d/.test(pw)) s++;
    if (/[^\w\s]/.test(pw)) s++;
    if (pw.length < 6) s = 0;
    return [s, ['Debole', 'Debole', 'Discreta', 'Buona', 'Forte', 'Molto forte'][s]];
  };
  const genPw = () => {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789',
      S = '-_.!#';
    const r = crypto.getRandomValues(new Uint32Array(16));
    return Array.from(r, (v, i) => (i === 5 || i === 11 ? S[v % S.length] : A[v % A.length])).join('');
  };
  function pwField(key, ph, { auto } = {}) {
    const inp = h('input', {
      class: 'input',
      type: 'password',
      value: st[key],
      placeholder: ph,
      autocomplete: auto || 'new-password',
      oninput: () => {
        st[key] = inp.value;
        upd();
      },
    });
    const eye = h(
      'button',
      { class: 'btn ghost sm', type: 'button', title: 'Mostra', onclick: () => (inp.type = inp.type === 'password' ? 'text' : 'password') },
      ic('eye', 18),
    );
    return { el: h('div', { class: 'pw-row' }, inp, eye), inp };
  }
  const meter = h('div', { class: 'pw-meter' }, h('i'), h('span'));
  const err = h('div', { class: 'err-text' });
  let runBtn;
  function upd() {
    const [s, l] = strength(st.pw);
    meter.firstChild.style.width = (s / 5) * 100 + '%';
    meter.firstChild.dataset.s = s;
    meter.lastChild.textContent = st.pw ? l : '';
    let e = '';
    if (st.mode === 'protect') {
      if (!st.pw && !st.limit) e = 'Scegli una password, oppure limita cosa si può fare con il file.';
      else if (st.pw && st.pw2 && st.pw !== st.pw2) e = 'Le due password non coincidono.';
      else if (st.pw && !st.pw2) e = '';
    }
    err.textContent = e;
    if (runBtn) runBtn.disabled = !!e || (st.mode === 'protect' && st.pw && st.pw !== st.pw2) || (needPw && st.mode === 'unlock' && !st.cur);
  }
  function draw() {
    const o = [];
    if ((anyLocked && items.some(x => !x.info.encrypted)) || anyLocked)
      o.push(
        sec(
          'Cosa vuoi fare',
          seg(
            [
              ['unlock', 'Sblocca'],
              ['protect', anyLocked ? 'Cambia protezione' : 'Proteggi'],
            ],
            st.mode,
            v => {
              st.mode = v;
              draw();
            },
          ),
        ),
      );
    const cur = pwField('cur', 'Password attuale', { auto: 'current-password' });
    if (st.mode === 'unlock') {
      if (needPw)
        o.push(
          sec(
            'Password per aprire',
            cur.el,
            h(
              'div',
              { class: 'muted small', style: { marginTop: '6px' } },
              items.length > 1 ? 'La stessa per tutti i file che la chiedono.' : 'Quella con cui il file è stato protetto.',
            ),
          ),
        );
      o.push(
        h(
          'div',
          { class: 'hint' },
          needPw
            ? 'Il file sbloccato si apre senza password e senza limiti di stampa o copia.'
            : 'Il file si apre già senza password ma ha dei limiti (stampa, copia, modifica…): lo sblocco li toglie.',
        ),
        h('div', { class: 'muted small' }, 'Usa lo sblocco solo per documenti tuoi o che hai il diritto di modificare.'),
      );
    } else {
      if (needPw) o.push(sec('Password attuale', cur.el));
      const p1 = pwField('pw', 'Nuova password'),
        p2 = pwField('pw2', 'Ripeti la password');
      o.push(
        sec(
          'Password per aprire il file',
          p1.el,
          h('div', { style: { marginTop: '8px' } }, p2.el),
          meter,
          h(
            'button',
            {
              class: 'btn sm',
              style: { marginTop: '8px' },
              onclick: () => {
                const g = genPw();
                st.pw = st.pw2 = g;
                p1.inp.value = p2.inp.value = g;
                p1.inp.type = p2.inp.type = 'text';
                navigator.clipboard
                  ?.writeText(g)
                  .then(() => toast('Password generata e copiata: conservala in un posto sicuro'))
                  .catch(() => {});
                upd();
              },
            },
            ic('wand', 15),
            'Genera una password sicura',
          ),
        ),
        sec(
          'Limiti per chi lo apre',
          checkbox(
            'Limita cosa si può fare',
            st.limit,
            v => {
              st.limit = v;
              draw();
            },
            'Chi apre il file non potrà stampare, copiare o modificare, secondo le tue scelte.',
          ),
        ),
      );
      if (st.limit) {
        o.push(
          sec(
            'Consentito',
            ...PdfCrypt.PERMS.filter(([id]) => id !== 'hq').map(([id, , label]) =>
              checkbox(label, st.perms[id], v => {
                st.perms[id] = v;
                if (id === 'print') st.perms.hq = v;
              }),
            ),
          ),
        );
        const ow = pwField('owner', 'Password per togliere i limiti (facoltativa)');
        o.push(
          sec(
            'Password dei limiti',
            ow.el,
            h(
              'div',
              { class: 'muted small', style: { marginTop: '6px' } },
              'Se la lasci vuota ne viene creata una casuale. I limiti sono rispettati da Acrobat e dai principali ' +
                'lettori, ma non sono una protezione assoluta: per i dati riservati usa la password di apertura.',
            ),
          ),
        );
      }
      o.push(
        h(
          'div',
          { class: 'hint' },
          'Cifratura AES a 256 bit, la più robusta prevista dal formato PDF. ',
          h('b', {}, 'Se dimentichi la password il file non si potrà più aprire:'),
          ' nessuno può recuperarla.',
        ),
      );
      if (items.some(x => /\/ByteRange\s*\[/.test(new TextDecoder('latin1').decode(x.bytes.subarray(0, Math.min(x.bytes.length, 4e6))))))
        o.push(h('div', { class: 'hint warn' }, 'Il file contiene una firma digitale: proteggendolo la firma non sarà più valida.'));
    }
    o.push(err);
    side.replaceChildren(...o);
    runBtn.replaceChildren(ic(st.mode === 'unlock' ? 'key' : 'shield', 18), st.mode === 'unlock' ? 'Sblocca' : 'Proteggi');
    upd();
  }
  runBtn = h('button', { class: 'btn primary big btn-run', onclick: run });
  workspace(
    stage,
    h(
      'div',
      { class: 'ws-main' },
      h('div', { class: 'toolbar' }, h('div', { class: 'tb-title' }, plural(items.length, 'file', 'file'))),
      h(
        'div',
        { class: 'filelist' },
        rows.map(r => r.el),
      ),
    ),
    [side],
    [runBtn],
  );
  draw();

  async function run() {
    if (st.mode === 'protect' && st.pw && st.pw !== st.pw2) return toast('Le due password non coincidono', 'error');
    await withBusy(
      st.mode === 'unlock' ? 'Sblocco…' : 'Protezione…',
      async () => {
        const outs = [],
          errors = [];
        for (const [i, x] of items.entries()) {
          Busy.check();
          rows[i].start();
          Busy.set(i / items.length, x.name);
          try {
            let plain = x.bytes;
            if (x.info.encrypted) {
              try {
                plain = (await PdfCrypt.decryptToBytes(x.bytes, x.info.needsPassword ? st.cur : '')).bytes;
              } catch (e) {
                if (e.code === 'WRONG') throw new Error('password non corretta');
                throw e;
              }
            }
            if (st.mode === 'unlock') {
              if (!x.info.encrypted) {
                rows[i].done('Non era protetto');
                continue;
              }
              outs.push({ name: `${x.base}-sbloccato.pdf`, bytes: plain });
            } else {
              const bytes = await PdfCrypt.encrypt(plain, { userPw: st.pw, ownerPw: st.owner || (st.limit ? '' : st.pw), perms: st.limit ? st.perms : {} });
              outs.push({ name: `${x.base}-protetto.pdf`, bytes });
            }
            rows[i].done();
          } catch (e) {
            console.error(e);
            rows[i].fail(e.message);
            errors.push(`${x.name}: ${e.message}`);
          }
        }
        if (!outs.length) throw new Error(errors.join('; ') || 'Nessun file da elaborare');
        const note =
          st.mode === 'protect'
            ? [
                st.pw ? 'Il file chiede la password a chi lo apre.' : '',
                st.limit ? 'I limiti scelti sono attivi.' : '',
                errors.length ? `Non elaborati: ${errors.join('; ')}.` : '',
              ]
                .filter(Boolean)
                .join(' ')
            : [`Ora si apre senza password e senza limiti.`, errors.length ? `Non elaborati: ${errors.join('; ')}.` : ''].filter(Boolean).join(' ');
        // i file protetti non si aprono nell'anteprima senza password: si scaricano e basta
        showResult(outs, {
          note,
          title: st.mode === 'protect' ? (outs.length > 1 ? 'File protetti' : 'File protetto') : outs.length > 1 ? 'File sbloccati' : 'File sbloccato',
          zipName: st.mode === 'protect' ? 'protetti.zip' : 'sbloccati.zip',
        });
      },
      { job: true },
    );
  }
}
