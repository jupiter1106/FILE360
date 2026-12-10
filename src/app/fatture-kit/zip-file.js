/* FattureKit: archivi ZIP (scrittura e lettura) e lettura dei file, anche firmati CAdES (.p7m) */
/* =========================================================================
     2. ARCHIVI ZIP — scrittura (store) e lettura (store + deflate nativo)
     ========================================================================= */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosStamp(d) {
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
  const date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time, date };
}

export function zipCreate(files) {
  const enc = new TextEncoder();
  const st = dosStamp(new Date());
  const parts = [],
    central = [];
  let offset = 0,
    total = 0;
  for (const f of files) {
    const nm = enc.encode(f.name);
    const crc = crc32(f.data),
      sz = f.data.length;
    const lh = new Uint8Array(30 + nm.length);
    const a = new DataView(lh.buffer);
    a.setUint32(0, 0x04034b50, true);
    a.setUint16(4, 20, true);
    a.setUint16(6, 0x0800, true);
    a.setUint16(8, 0, true);
    a.setUint16(10, st.time, true);
    a.setUint16(12, st.date, true);
    a.setUint32(14, crc, true);
    a.setUint32(18, sz, true);
    a.setUint32(22, sz, true);
    a.setUint16(26, nm.length, true);
    a.setUint16(28, 0, true);
    lh.set(nm, 30);
    const cd = new Uint8Array(46 + nm.length);
    const b = new DataView(cd.buffer);
    b.setUint32(0, 0x02014b50, true);
    b.setUint16(4, (3 << 8) | 20, true);
    b.setUint16(6, 20, true); // creato da Unix: nomi accentati giusti anche con unzip di Linux
    b.setUint16(8, 0x0800, true);
    b.setUint16(10, 0, true);
    b.setUint16(12, st.time, true);
    b.setUint16(14, st.date, true);
    b.setUint32(16, crc, true);
    b.setUint32(20, sz, true);
    b.setUint32(24, sz, true);
    b.setUint16(28, nm.length, true);
    b.setUint32(38, 0o100644 * 65536 + 0x20, true);
    b.setUint32(42, offset, true);
    cd.set(nm, 46);
    parts.push(lh, f.data);
    central.push(cd);
    offset += lh.length + sz;
    total += lh.length + sz;
  }
  let cdSize = 0;
  for (const c of central) cdSize += c.length;
  const eocd = new Uint8Array(22);
  const e = new DataView(eocd.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true);
  e.setUint32(16, total, true);
  const all = new Uint8Array(total + cdSize + 22);
  let p = 0;
  for (const c of parts) {
    all.set(c, p);
    p += c.length;
  }
  for (const c of central) {
    all.set(c, p);
    p += c.length;
  }
  all.set(eocd, p);
  return all;
}

// una voce dello ZIP si decomprime a pezzi e si ferma oltre il limite: un archivio «bomba» (pochi KB che diventano
// gigabyte) non blocca la pagina. Una fattura XML pesa pochi KB, un PDF allegato qualche MB.
const ZIP_VOCE_MAX = 200 * 1048576;

async function inflateRaw(bytes, max = ZIP_VOCE_MAX) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Il browser non sa decomprimere lo ZIP');
  const r = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),
    parti = [];
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      try {
        await r.cancel();
      } catch (e) {}
      const e = new Error('Una voce dell’archivio è troppo grande una volta decompressa: saltata');
      e.code = 'ZIPMAX';
      throw e;
    }
    parti.push(value);
  }
  const out = new Uint8Array(n);
  let i = 0;
  for (const p of parti) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

export async function zipRead(buf) {
  const u = new Uint8Array(buf),
    dv = new DataView(buf);
  let eocd = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Archivio ZIP non leggibile');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder('utf-8'),
    dec2 = new TextDecoder('windows-1252');
  const out = [];
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const lo = dv.getUint32(p + 42, true);
    const nameB = u.subarray(p + 46, p + 46 + nlen);
    const name = flags & 0x0800 ? dec.decode(nameB) : dec2.decode(nameB);
    p += 46 + nlen + elen + clen;
    if (name.endsWith('/')) continue;
    const lnlen = dv.getUint16(lo + 26, true),
      lelen = dv.getUint16(lo + 28, true);
    const start = lo + 30 + lnlen + lelen;
    const raw = u.subarray(start, start + csize);
    out.push({ name, method, raw });
  }
  const files = [];
  /* le voci illeggibili o troppo grandi si saltano, ma si dice quali (files.saltate) */
  files.saltate = [];
  for (const f of out) {
    try {
      files.push({ name: f.name, data: f.method === 0 ? f.raw.slice() : await inflateRaw(f.raw) });
    } catch (e) {
      files.saltate.push({
        name: f.name,
        motivo: e && e.code === 'ZIPMAX' ? 'troppo grande una volta estratto (oltre 200 MB): estrailo e caricalo da solo' : 'voce dell’archivio danneggiata',
      });
    }
  }
  return files;
}

/* =========================================================================
     3. LETTURA DEI FILE — estrazione XML anche da firma CAdES (.p7m)
     ========================================================================= */
function latin1(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return s;
}

const RE_OPEN = /<([A-Za-z0-9_.\-]+:)?FatturaElettronica(Semplificata)?[\s>]/;

const RE_CLOSE = /<\/([A-Za-z0-9_.\-]+:)?FatturaElettronica(Semplificata)?>/g;

/* --- lettura della busta CAdES (PKCS#7 / CMS) ---
     Le firme prodotte da alcuni certificatori usano lunghezze indefinite e
     spezzano il documento in segmenti da 1000 byte, ciascuno preceduto da
     quattro byte di intestazione. Estrarre il testo "a occhio" produce quindi
     un XML corrotto: bisogna percorrere la struttura ASN.1 e ricucire i pezzi. */
function berNodo(u, i, limite) {
  if (i >= limite) return null;
  const tag = u[i];
  let j = i + 1;
  if ((tag & 0x1f) === 0x1f) {
    while (j < limite && u[j] & 0x80) j++;
    j++;
  }
  if (j >= limite) return null;
  let l = u[j];
  j++;
  let cs, ce, next;
  if (l === 0x80) {
    /* lunghezza indefinita: cerco l'EOC */
    cs = j;
    let k = j;
    while (k < limite - 1) {
      if (u[k] === 0x00 && u[k + 1] === 0x00) break;
      const n = berNodo(u, k, limite);
      if (!n || n.next <= k) {
        k = limite - 1;
        break;
      }
      k = n.next;
    }
    ce = k;
    next = k + 2;
  } else if (l & 0x80) {
    const n = l & 0x7f;
    if (n > 4 || j + n > limite) return null;
    let len = 0;
    for (let k = 0; k < n; k++) len = len * 256 + u[j + k];
    j += n;
    cs = j;
    ce = Math.min(j + len, limite);
    next = ce;
  } else {
    cs = j;
    ce = Math.min(j + l, limite);
    next = ce;
  }
  return { tag, costruito: !!(tag & 0x20), cs, ce, next };
}

function berFigli(u, start, end) {
  const out = [];
  let i = start;
  while (i < end - 1) {
    if (u[i] === 0x00 && u[i + 1] === 0x00) break;
    const n = berNodo(u, i, end);
    if (!n || n.next <= i) break;
    out.push(n);
    i = n.next;
  }
  return out;
}

export function estraiCms(u) {
  try {
    const top = berNodo(u, 0, u.length);
    if (!top || !top.costruito) return null;
    const ctx = berFigli(u, top.cs, top.ce).find(n => (n.tag & 0xc0) === 0x80 && n.costruito);
    if (!ctx) return null;
    const sd = berFigli(u, ctx.cs, ctx.ce)[0];
    if (!sd) return null;
    const eci = berFigli(u, sd.cs, sd.ce).find(n => (n.tag & 0x1f) === 0x10 && n.costruito);
    if (!eci) return null;
    const cont = berFigli(u, eci.cs, eci.ce).find(n => (n.tag & 0xc0) === 0x80 && n.costruito);
    if (!cont) return null;
    const oct = berFigli(u, cont.cs, cont.ce)[0];
    if (!oct) return null;
    if (!oct.costruito) return u.subarray(oct.cs, oct.ce);
    const segs = berFigli(u, oct.cs, oct.ce); /* documento spezzettato */
    let tot = 0;
    segs.forEach(x => {
      tot += x.ce - x.cs;
    });
    const out = new Uint8Array(tot);
    let p = 0;
    segs.forEach(x => {
      out.set(u.subarray(x.cs, x.ce), p);
      p += x.ce - x.cs;
    });
    return out;
  } catch (e) {
    return null;
  }
}

function testoXml(u) {
  if (!u || !u.length) return null;
  const t = new TextDecoder('utf-8')
    .decode(u)
    .replace(/^\uFEFF/, '')
    .trim();
  return RE_OPEN.test(t.slice(0, 400000)) ? t : null;
}

function daBase64(u) {
  const s = latin1(u)
    .replace(/-----[^-]+-----/g, '')
    .replace(/\s+/g, '');
  if (s.length < 100 || !/^[A-Za-z0-9+/=]+$/.test(s.slice(0, 4000))) return null;
  try {
    const bin = atob(s);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  } catch (e) {
    return null;
  }
}

/* ritaglio grezzo: usato solo se la struttura della busta non è leggibile */
function ritaglia(bytes) {
  const s = latin1(bytes);
  const m = RE_OPEN.exec(s);
  if (!m) return null;
  let start = m.index;
  const decl = s.lastIndexOf('<?xml', start);
  if (decl >= 0 && start - decl < 400) start = decl;
  RE_CLOSE.lastIndex = 0;
  let end = -1,
    mc;
  while ((mc = RE_CLOSE.exec(s)) !== null) end = mc.index + mc[0].length;
  if (end < 0) return null;
  return new TextDecoder('utf-8').decode(bytes.subarray(start, end)).replace(/^\uFEFF/, '');
}

function xmlValido(t) {
  if (!t) return false;
  try {
    const d = new DOMParser().parseFromString(t, 'application/xml');
    return !d.getElementsByTagName('parsererror').length && !!d.documentElement && /FatturaElettronica/.test(d.documentElement.localName);
  } catch (e) {
    return false;
  }
}

/* Provo tutte le strade e tengo la prima che dà un XML davvero ben formato:
     se una busta è malformata, il ritaglio grezzo resta come rete di sicurezza. */
export function carveXml(bytes) {
  const cand = [];
  const agg = v => {
    if (v) cand.push(v);
  };
  agg(testoXml(estraiCms(bytes)));
  const b64 = daBase64(bytes);
  if (b64) {
    agg(testoXml(estraiCms(b64)));
    agg(testoXml(b64));
    agg(ritaglia(b64));
  }
  agg(testoXml(bytes));
  agg(ritaglia(bytes));
  for (const t of cand) if (xmlValido(t)) return t;
  return cand.length ? cand[0] : null;
}
