import { PDFLib, disponibile, librerie } from './app/librerie.js';
import { ZipCifra } from './zipcifra.js';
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
export const ZipDivisa = (() => {
  const u16 = (d, o) => d[o] | (d[o + 1] << 8);
  const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
  const u64 = (d, o) => u32(d, o) + u32(d, o + 4) * 4294967296;
  const pezzo = async (blob, a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());
  const MAX32 = 0xffffffff,
    MAX16 = 0xffff;
  // «creato da» Unix (3) con i permessi soliti, come Info-ZIP, Python e macOS: con «MS-DOS» unzip di Debian/Ubuntu in
  // italiano (UTF-8) converte i nomi da CP437 anche col segno UTF-8 e scrive «Pratica ├и» al posto di «Pratica è»
  const VMADE = (3 << 8) | 20,
    EATTR_FILE = 0o100644 * 65536 + 0x20,
    EATTR_CARTELLA = 0o40755 * 65536 + 0x10;
  const errore = (msg, codice) => Object.assign(new Error(msg), { codice });

  /* ---------- CRC-32 (lo stesso dello ZIP), a otto byte per giro ---------- */
  const T = (() => {
    const t = new Uint32Array(256 * 8);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    for (let n = 0; n < 256; n++) for (let k = 1; k < 8; k++) t[k * 256 + n] = (t[(k - 1) * 256 + n] >>> 8) ^ t[t[(k - 1) * 256 + n] & 255];
    return t;
  })();
  function crcAgg(c, d) {
    c = ~c >>> 0;
    let i = 0;
    const n = d.length,
      n8 = n - (n & 7);
    for (; i < n8; i += 8) {
      const a = (c ^ (d[i] | (d[i + 1] << 8) | (d[i + 2] << 16) | (d[i + 3] << 24))) >>> 0;
      c =
        T[1792 + (a & 255)] ^
        T[1536 + ((a >>> 8) & 255)] ^
        T[1280 + ((a >>> 16) & 255)] ^
        T[1024 + (a >>> 24)] ^
        T[768 + d[i + 4]] ^
        T[512 + d[i + 5]] ^
        T[256 + d[i + 6]] ^
        T[d[i + 7]];
    }
    for (; i < n; i++) c = T[(c ^ d[i]) & 255] ^ (c >>> 8);
    return ~c >>> 0;
  }

  /* ---------- nomi: UTF-8 se lo dice il bit 11, altrimenti la codepage dei vecchi programmi (CP437) ---------- */
  const CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
  const td = new TextDecoder('utf-8', { fatal: true }),
    te = new TextEncoder();
  function nomeDi(b, utf8) {
    if (utf8)
      try {
        return td.decode(b);
      } catch {}
    let ascii = true;
    for (const x of b)
      if (x > 127) {
        ascii = false;
        break;
      }
    if (ascii) return String.fromCharCode(...b);
    if (!utf8)
      try {
        return td.decode(b);
      } catch {} // molti programmi scrivono UTF-8 senza dirlo
    let s = '';
    for (const x of b) s += x < 128 ? String.fromCharCode(x) : CP437[x - 128];
    return s;
  }
  // campi «extra»: si tolgono quelli ZIP64 (0x0001), che si riscrivono secondo la parte nuova
  function senzaZip64(x) {
    if (!x.length) return x;
    const out = [];
    let o = 0;
    while (o + 4 <= x.length) {
      const id = u16(x, o),
        n = u16(x, o + 2);
      if (o + 4 + n > x.length) break;
      if (id !== 1) out.push(x.subarray(o, o + 4 + n));
      o += 4 + n;
    }
    if (o !== x.length) return x.subarray(0, 0); // campi malformati: meglio nessuno che uno rotto
    const r = new Uint8Array(out.reduce((a, p) => a + p.length, 0));
    let k = 0;
    for (const p of out) {
      r.set(p, k);
      k += p.length;
    }
    return r;
  }

  /* ---------- lettura di uno ZIP ---------- */
  async function leggi(file, { onProg = null } = {}) {
    const N = file.size;
    if (N < 22) throw errore('non è un archivio ZIP (è troppo piccolo)', 'nonzip');
    const ini = await pezzo(file, 0, 4);
    const coda = await pezzo(file, Math.max(0, N - 65557), N),
      base = Math.max(0, N - 65557);
    let e = -1;
    for (let i = coda.length - 22; i >= 0; i--)
      if (coda[i] === 0x50 && coda[i + 1] === 0x4b && coda[i + 2] === 5 && coda[i + 3] === 6 && i + 22 + u16(coda, i + 20) <= coda.length) {
        e = i;
        break;
      }
    if (e < 0) {
      if (u32(ini, 0) === 0x08074b50 || u32(ini, 0) === 0x30304b50)
        throw errore('è il primo pezzo di un archivio diviso in volumi (.z01, .z02…): ricomponilo prima con il programma che l’ha creato', 'volumi');
      throw errore(
        u32(ini, 0) === 0x04034b50
          ? 'l’archivio ZIP è incompleto o danneggiato (manca l’indice finale): forse il download non è finito'
          : 'non è un archivio ZIP',
        u32(ini, 0) === 0x04034b50 ? 'rotto' : 'nonzip',
      );
    }
    const eocd = base + e;
    let disco = u16(coda, e + 4),
      discoCd = u16(coda, e + 6),
      nVoci = u16(coda, e + 10),
      cdSize = u32(coda, e + 12),
      cdOff = u32(coda, e + 16);
    const commento = coda.slice(e + 22, e + 22 + u16(coda, e + 20));
    let fineCd = eocd;
    if ((nVoci === MAX16 || cdSize === MAX32 || cdOff === MAX32) && e >= 20 && u32(coda, e - 20) === 0x07064b50) {
      const z = u64(coda, e - 12),
        zz = await pezzo(file, z, z + 56);
      if (u32(zz, 0) !== 0x06064b50) throw errore('l’indice ZIP64 dell’archivio è danneggiato', 'rotto');
      disco = u32(zz, 16);
      discoCd = u32(zz, 20);
      nVoci = u64(zz, 32);
      cdSize = u64(zz, 40);
      cdOff = u64(zz, 48);
      fineCd = z;
    }
    if (disco || discoCd) throw errore('è un archivio diviso in volumi (.z01, .z02…): ricomponilo prima con il programma che l’ha creato', 'volumi');
    // dati prima dell'archivio (autoestraenti .exe): gli offset si spostano di quanto serve
    const inizioCd = fineCd - cdSize,
      sposta = inizioCd - cdOff;
    if (inizioCd < 0 || sposta < 0) throw errore('l’indice dell’archivio ZIP è danneggiato', 'rotto');
    const cd = await pezzo(file, inizioCd, fineCd);
    const voci = [];
    let o = 0;
    for (let i = 0; i < nVoci; i++) {
      if (o + 46 > cd.length || u32(cd, o) !== 0x02014b50) throw errore('l’indice dell’archivio ZIP è danneggiato', 'rotto');
      const nl = u16(cd, o + 28),
        xl = u16(cd, o + 30),
        cl = u16(cd, o + 32);
      const v = {
        vMade: u16(cd, o + 4),
        vNeed: u16(cd, o + 6),
        flags: u16(cd, o + 8),
        method: u16(cd, o + 10),
        time: u16(cd, o + 12),
        date: u16(cd, o + 14),
        crc: u32(cd, o + 16),
        csize: u32(cd, o + 20),
        usize: u32(cd, o + 24),
        iattr: u16(cd, o + 36),
        eattr: u32(cd, o + 38),
        off: u32(cd, o + 42),
      };
      const nomeB = cd.slice(o + 46, o + 46 + nl),
        x = cd.subarray(o + 46 + nl, o + 46 + nl + xl);
      // ZIP64: i valori «pieni» stanno nel campo 0x0001, nell'ordine dimensione, compresso, posizione
      for (let p = 0; p + 4 <= x.length;) {
        const id = u16(x, p),
          n = u16(x, p + 2);
        if (id === 1) {
          let q = p + 4;
          if (v.usize === MAX32 && q + 8 <= p + 4 + n) {
            v.usize = u64(x, q);
            q += 8;
          }
          if (v.csize === MAX32 && q + 8 <= p + 4 + n) {
            v.csize = u64(x, q);
            q += 8;
          }
          if (v.off === MAX32 && q + 8 <= p + 4 + n) {
            v.off = u64(x, q);
            q += 8;
          }
        }
        p += 4 + n;
      }
      v.off += sposta;
      v.nomeB = nomeB;
      v.nome = nomeDi(nomeB, v.flags & 0x800);
      v.xC = senzaZip64(x.slice());
      v.comm = cd.slice(o + 46 + nl + xl, o + 46 + nl + xl + cl);
      v.dir = /[\\/]$/.test(v.nome) && v.usize === 0;
      v.cifrato = !!(v.flags & 1);
      v.ord = i;
      v.fonte = file;
      voci.push(v);
      o += 46 + nl + xl + cl;
    }
    // le intestazioni locali: dove cominciano i dati e quali campi extra hanno (pochi byte per file, a gruppi)
    const G = 64;
    for (let i = 0; i < voci.length; i += G) {
      await Promise.all(
        voci.slice(i, i + G).map(async v => {
          const lh = await pezzo(file, v.off, v.off + 30);
          if (lh.length < 30 || u32(lh, 0) !== 0x04034b50) throw errore(`l’archivio è danneggiato vicino a «${v.nome}»`, 'rotto');
          const n = u16(lh, 26),
            m = u16(lh, 28);
          v.xL = senzaZip64(m ? await pezzo(file, v.off + 30 + n, v.off + 30 + n + m) : new Uint8Array(0));
          v.inizio = v.off + 30 + n + m;
          if (v.inizio + v.csize > N) throw errore(`l’archivio è incompleto: «${v.nome}» finisce oltre la fine del file`, 'rotto');
        }),
      );
      onProg?.(Math.min(1, (i + G) / voci.length));
    }
    for (const v of voci) v.dati = () => v.fonte.slice(v.inizio, v.inizio + v.csize);
    return { voci, commento, nome: file.name, size: N };
  }

  /* ---------- file sciolti: compressione in streaming, con il CRC calcolato mentre si legge ---------- */
  const GIA_COMPRESSI =
    /\.(jpe?g|png|gif|webp|heic|heif|avif|mp4|m4v|mov|avi|mkv|webm|mp3|m4a|aac|ogg|opus|flac|zip|7z|rar|gz|tgz|bz2|xz|zst|docx|xlsx|pptx|docm|xlsm|pptm|odt|ods|odp|epub|jar|apk|p7m|p7s|dwfx)$/i;
  function dosTempo(ms) {
    const d = new Date(ms || Date.now()),
      y = Math.max(1980, Math.min(2107, d.getFullYear()));
    return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
  }
  // comprime un Blob (deflate senza intestazioni, come nello ZIP); restituisce i dati compressi e il CRC dei dati in chiaro
  async function comprimi(blob, { comprimere = true, alto = null } = {}) {
    let crc = 0,
      letti = 0;
    const r = blob.stream().getReader();
    if (!comprimere) {
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        crc = crcAgg(crc, value);
        letti += value.length;
        alto?.(letti);
      }
      return { crc, dati: blob, method: 0, letti };
    }
    const cs = new CompressionStream('deflate-raw'),
      w = cs.writable.getWriter(),
      fuori = new Response(cs.readable).blob();
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      crc = crcAgg(crc, value);
      letti += value.length;
      await w.write(value);
      alto?.(letti);
    }
    await w.close();
    return { crc, dati: await fuori, method: 8, letti };
  }
  function voceSciolta(nome, { mtime, cartella = false } = {}) {
    const { time, date } = dosTempo(mtime);
    const nomeB = te.encode(nome);
    return {
      nome,
      nomeB,
      vMade: VMADE,
      vNeed: 20,
      flags: 0x800,
      method: 0,
      time,
      date,
      crc: 0,
      csize: 0,
      usize: 0,
      iattr: 0,
      eattr: cartella ? EATTR_CARTELLA : EATTR_FILE,
      xC: new Uint8Array(0),
      xL: new Uint8Array(0),
      comm: new Uint8Array(0),
      dir: cartella,
      cifrato: false,
    };
  }
  // file che i sistemi creano da soli e che nessuno vuole ricevere: anteprime di Windows, indici del Mac
  const diSistema = nome => {
    const p = String(nome).replace(/\\/g, '/');
    const b = p.split('/').filter(Boolean).pop() || '';
    return /(^|\/)__MACOSX\//.test(p) || /^(\.DS_Store|Thumbs\.db|ehthumbs\.db|desktop\.ini|\.localized)$/i.test(b) || /^\._/.test(b) || /^~\$/.test(b);
  };
  // prepara i file sciolti: { voci } come per uno ZIP. percorso(f): il percorso dentro l'archivio (cartelle comprese).
  // Comprime più file insieme (i core del dispositivo lavorano in parallelo); l'ordine resta quello dato.
  async function daFile(files, { percorso = f => f.name, onProg = null, annullato = () => false, escludiSistema = true } = {}) {
    const visti = new Map(),
      cartelle = new Set(),
      esclusi = [],
      lista = [];
    for (const f of files) {
      let p =
        String(percorso(f) || f.name)
          .replace(/\\/g, '/')
          .split('/')
          .filter(s => s && s !== '.' && s !== '..')
          .join('/') || 'file';
      if (escludiSistema && diSistema(p)) {
        esclusi.push(p);
        continue;
      }
      // nomi uguali: «nome (2).ext»
      const k = p.toLowerCase();
      if (visti.has(k)) {
        const n = visti.get(k) + 1;
        visti.set(k, n);
        p = p.replace(/(\.[^./]+)?$/, m => ` (${n})${m}`);
      } else visti.set(k, 1);
      const parti = p.split('/');
      for (let i = 1; i < parti.length; i++) cartelle.add(parti.slice(0, i).join('/') + '/');
      lista.push({ f, p });
    }
    const tot = lista.reduce((a, x) => a + x.f.size, 0) || 1,
      inCorso = new Map();
    let fatto = 0,
      prossimo = 0;
    const voci = new Array(lista.length);
    const avanza = p => onProg?.(Math.min(1, (fatto + [...inCorso.values()].reduce((a, n) => a + n, 0)) / tot), p);
    const K = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    await Promise.all(
      Array.from({ length: Math.min(K, lista.length || 1) }, async () => {
        for (;;) {
          if (annullato()) throw errore('annullato', 'annullato');
          const i = prossimo++;
          if (i >= lista.length) return;
          const { f, p } = lista[i],
            v = voceSciolta(p, { mtime: f.lastModified });
          const compr = !GIA_COMPRESSI.test(p) && f.size > 64;
          inCorso.set(i, 0);
          const r = await comprimi(f, {
            comprimere: compr,
            alto: n => {
              inCorso.set(i, n);
              avanza(p);
            },
          });
          if (r.letti !== undefined && r.letti !== f.size)
            throw errore(`«${f.name}» non si è potuto leggere per intero: forse è stato spostato o modificato mentre lo leggevo`, 'lettura');
          // se la compressione non serve (meno del 3%), il file si salva com'è
          if (r.method === 8 && r.dati.size >= f.size * 0.97) {
            r.dati = f;
            r.method = 0;
          }
          Object.assign(v, {
            crc: r.crc,
            method: r.method,
            csize: r.dati.size,
            usize: f.size,
            vNeed: r.method === 8 ? 20 : 10,
            dati: (
              b => () =>
                b
            )(r.dati),
          });
          voci[i] = v;
          inCorso.delete(i);
          fatto += f.size;
          avanza(p);
        }
      }),
    );
    const dirs = [...cartelle].sort().map(c => Object.assign(voceSciolta(c, { cartella: true }), { vNeed: 10, dati: () => new Blob([]) }));
    const tutte = [...dirs, ...voci];
    tutte.forEach((v, i) => {
      v.ord = i;
    });
    return { voci: tutte, commento: new Uint8Array(0), esclusi };
  }

  /* ---------- quanto pesa una voce dentro una parte (byte esatti) ---------- */
  const conDescr = v => !!(v.flags & 8) && v.cifrato; // i file cifrati con descrittore lo tengono (la password si controlla sull'ora)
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
    return {
      dirs,
      di: v => {
        const p = v.nome.replace(/\\/g, '/').split('/'),
          r = [];
        for (let i = 1; i < p.length; i++) {
          const d = dirs.get(p.slice(0, i).join('/') + '/');
          if (d) r.push(d);
        }
        return r;
      },
    };
  }
  // una voce che da sola (con le sue cartelle) supera il peso massimo di una parte
  const daSola = (arch, z64, A) => v => fisso(arch.commento, z64) + costo(v, z64) + A.di(v).reduce((a, d) => a + costo(d, z64), 0) > arch._L;
  function piano(arch, { modo = 'peso', limite = 30e6, parti: nParti = 2 } = {}) {
    const tutte = arch.voci,
      files = tutte.filter(v => !v.dir),
      { dirs, di: antenati } = antenatiDi(tutte);
    const totale = tutte.reduce((a, v) => a + v.csize, 0);
    const z64 = (modo === 'peso' ? limite : totale) >= 4e9 || tutte.length >= MAX16;
    const base = fisso(arch.commento, z64),
      L = modo === 'peso' ? limite - 76 : Infinity; // 76: l'indice ZIP64 se una parte avesse più di 65.535 file
    const nuova = () => ({ voci: new Set(), size: base, oltre: false });
    const aggiunta = (P, v) => costo(v, z64) + antenati(v).reduce((a, d) => a + (P.voci.has(d) ? 0 : costo(d, z64)), 0);
    const metti = (P, v) => {
      for (const d of antenati(v))
        if (!P.voci.has(d)) {
          P.voci.add(d);
          P.size += costo(d, z64);
        }
      P.voci.add(v);
      P.size += costo(v, z64);
    };
    const P = [],
      fuori = [];
    if (modo === 'parti') {
      const n = Math.max(1, Math.min(nParti | 0, files.length || 1));
      for (let i = 0; i < n; i++) P.push(nuova());
      // dal più grande al più piccolo, ognuno nella parte più leggera
      for (const v of [...files].sort((a, b) => costo(b, z64) - costo(a, z64) || a.ord - b.ord)) {
        let m = P[0];
        for (const q of P) if (q.size + aggiunta(q, v) < m.size + aggiunta(m, v)) m = q;
        metti(m, v);
      }
    } else {
      for (const v of files) {
        const inc0 = aggiunta(nuova(), v);
        if (base + inc0 > L) {
          const q = nuova();
          metti(q, v);
          q.oltre = true;
          P.push(q);
          fuori.push(v);
          continue;
        }
        let messo = false;
        for (const q of P)
          if (!q.oltre && q.size + aggiunta(q, v) <= L) {
            metti(q, v);
            messo = true;
            break;
          }
        if (!messo) {
          const q = nuova();
          metti(q, v);
          P.push(q);
        }
      }
    }
    // cartelle vuote (o senza file in nessuna parte): nella prima
    const usate = new Set();
    for (const q of P) for (const v of q.voci) usate.add(v);
    if (!P.length) P.push(nuova());
    const prima = P.find(q => !q.oltre) || P[0];
    for (const d of dirs.values())
      if (!usate.has(d)) {
        prima.voci.add(d);
        prima.size += costo(d, z64);
      }
    const parti = P.filter(q => q.voci.size).map(q => ({
      voci: [...q.voci].sort((a, b) => a.ord - b.ord),
      size: q.size,
      oltre: q.oltre,
      nFile: [...q.voci].filter(v => !v.dir).length,
    }));
    return { parti, fuori, z64, limite, modo, totale };
  }

  /* ---------- password: ogni file (non già cifrato) diventa la sua versione protetta ----------
     Qui si calcola solo com'è fatta (peso esatto, campi): i dati si cifrano quando si scrive la parte.
     AES: metodo 99 + campo 0x9901, 28 byte in più (sale 16, verifica 2, controllo 10); AE-1 (con CRC) tranne i file
     sotto i 20 byte (AE-2, come prescrive WinZip: il CRC di un file minuscolo direbbe troppo sul contenuto).
     Compatibile: 12 byte d'intestazione in più. */
  const OLTRE = { aes: 28 + 22, compatibile: 12 }; // byte in più per file (dati + campi extra locale e centrale)
  function senzaAes(x) {
    const out = [];
    for (let p = 0; p + 4 <= x.length;) {
      const id = u16(x, p),
        n = u16(x, p + 2);
      if (id !== 0x9901) out.push(x.subarray(p, p + 4 + n));
      p += 4 + n;
    }
    const r = new Uint8Array(out.reduce((a, q) => a + q.length, 0));
    let k = 0;
    for (const q of out) {
      r.set(q, k);
      k += q.length;
    }
    return r;
  }
  const unisci = (a, b) => {
    const r = new Uint8Array(a.length + b.length);
    r.set(a);
    r.set(b, a.length);
    return r;
  };
  function proteggi(arch, cif) {
    if (!cif?.password) return arch;
    const voci = arch.voci.map(v => {
      if (v.dir || v.cifrato) return v;
      if (cif.tipo === 'compatibile')
        return Object.assign({}, v, {
          flags: (v.flags | 1) & ~8,
          csize: v.csize + 12,
          vNeed: Math.max(v.vNeed & 0xff, 20) | (v.vNeed & 0xff00),
          cifrato: true,
          _cif: { cif, orig: v },
        });
      const ver = v.usize < 20 ? 2 : 1,
        ex = ZipCifra.extraAes(ver, 3, v.method);
      return Object.assign({}, v, {
        method: 99,
        flags: (v.flags | 1) & ~8,
        csize: v.csize + 28,
        crc: ver === 2 ? 0 : v.crc,
        vNeed: 51 | (v.vNeed & 0xff00),
        xL: unisci(senzaAes(v.xL), ex),
        xC: unisci(senzaAes(v.xC), ex),
        cifrato: true,
        _cif: { cif, orig: v, ver },
      });
    });
    return Object.assign({}, arch, { voci });
  }
  // i dati cifrati di una voce protetta (esattamente csize byte)
  async function cifrati(v, annullato) {
    const { cif, orig } = v._cif;
    const c = cif.tipo === 'compatibile' ? ZipCifra.zcCifra(cif.password, orig.crc) : ZipCifra.aesCifra(cif.password, 3);
    const pezzi = [c.testa],
      r = orig.dati().stream().getReader();
    for (;;) {
      if (annullato?.()) {
        r.cancel().catch(() => {});
        throw errore('annullato', 'annullato');
      }
      const { done, value } = await r.read();
      if (done) break;
      pezzi.push(c.pezzo(value));
    }
    pezzi.push(c.coda());
    const b = new Blob(pezzi);
    if (b.size !== v.csize) throw errore(`«${v.nome}»: errore interno nella cifratura`, 'interno');
    return b;
  }

  /* ---------- la parte: intestazioni nuove + fette dei dati originali ---------- */
  async function scrivi(voci, commento, z64, { annullato = null, onProg = null } = {}) {
    const pezzi = [];
    let pos = 0;
    const cen = [];
    const B = n => {
      const b = new Uint8Array(n),
        dv = new DataView(b.buffer);
      return { b, dv };
    };
    const daCifrare = voci.filter(v => v._cif),
      totC = daCifrare.reduce((a, v) => a + v.csize, 0) || 1;
    let fattoC = 0;
    for (const v of voci) {
      const dati = v._cif ? await cifrati(v, annullato) : v.dati();
      if (v._cif) {
        fattoC += v.csize;
        onProg?.(fattoC / totC);
      }
      const big = z64 || grande(v),
        descr = conDescr(v),
        off = pos;
      const flags = descr ? v.flags : v.flags & ~8,
        vNeed = Math.max(v.vNeed & 0xff, big ? 45 : 10) | (v.vNeed & 0xff00);
      const x64L = big ? 20 : 0,
        { b: lh, dv: l } = B(30 + v.nomeB.length + x64L + v.xL.length);
      l.setUint32(0, 0x04034b50, true);
      l.setUint16(4, vNeed, true);
      l.setUint16(6, flags, true);
      l.setUint16(8, v.method, true);
      l.setUint16(10, v.time, true);
      l.setUint16(12, v.date, true);
      l.setUint32(14, descr ? 0 : v.crc, true);
      l.setUint32(18, big ? MAX32 : descr ? 0 : v.csize, true);
      l.setUint32(22, big ? MAX32 : descr ? 0 : v.usize, true);
      l.setUint16(26, v.nomeB.length, true);
      l.setUint16(28, x64L + v.xL.length, true);
      lh.set(v.nomeB, 30);
      if (big) {
        const q = 30 + v.nomeB.length;
        l.setUint16(q, 1, true);
        l.setUint16(q + 2, 16, true);
        l.setBigUint64(q + 4, BigInt(descr ? 0 : v.usize), true);
        l.setBigUint64(q + 12, BigInt(descr ? 0 : v.csize), true);
      }
      lh.set(v.xL, 30 + v.nomeB.length + x64L);
      pezzi.push(lh, dati);
      pos += lh.length + v.csize;
      if (descr) {
        const { b: dd, dv: d } = B(big ? 24 : 16);
        d.setUint32(0, 0x08074b50, true);
        d.setUint32(4, v.crc, true);
        if (big) {
          d.setBigUint64(8, BigInt(v.csize), true);
          d.setBigUint64(16, BigInt(v.usize), true);
        } else {
          d.setUint32(8, v.csize, true);
          d.setUint32(12, v.usize, true);
        }
        pezzi.push(dd);
        pos += dd.length;
      }
      const x64C = big ? 28 : 0,
        { b: ch, dv: c } = B(46 + v.nomeB.length + x64C + v.xC.length + v.comm.length);
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, v.vMade, true);
      c.setUint16(6, vNeed, true);
      c.setUint16(8, flags, true);
      c.setUint16(10, v.method, true);
      c.setUint16(12, v.time, true);
      c.setUint16(14, v.date, true);
      c.setUint32(16, v.crc, true);
      c.setUint32(20, big ? MAX32 : v.csize, true);
      c.setUint32(24, big ? MAX32 : v.usize, true);
      c.setUint16(28, v.nomeB.length, true);
      c.setUint16(30, x64C + v.xC.length, true);
      c.setUint16(32, v.comm.length, true);
      c.setUint16(34, 0, true);
      c.setUint16(36, v.iattr, true);
      c.setUint32(38, v.eattr, true);
      c.setUint32(42, big ? MAX32 : off, true);
      ch.set(v.nomeB, 46);
      if (big) {
        const q = 46 + v.nomeB.length;
        c.setUint16(q, 1, true);
        c.setUint16(q + 2, 24, true);
        c.setBigUint64(q + 4, BigInt(v.usize), true);
        c.setBigUint64(q + 12, BigInt(v.csize), true);
        c.setBigUint64(q + 20, BigInt(off), true);
      }
      ch.set(v.xC, 46 + v.nomeB.length + x64C);
      ch.set(v.comm, 46 + v.nomeB.length + x64C + v.xC.length);
      cen.push(ch);
    }
    const cdOff = pos,
      cdSize = cen.reduce((a, x) => a + x.length, 0);
    pezzi.push(...cen);
    pos += cdSize;
    const servono64 = z64 || voci.length >= MAX16 || cdOff >= MAX32 || cdSize >= MAX32 || voci.some(grande);
    if (servono64) {
      const { b: z, dv: d } = B(76);
      d.setUint32(0, 0x06064b50, true);
      d.setBigUint64(4, 44n, true);
      d.setUint16(12, 45, true);
      d.setUint16(14, 45, true);
      d.setUint32(16, 0, true);
      d.setUint32(20, 0, true);
      d.setBigUint64(24, BigInt(voci.length), true);
      d.setBigUint64(32, BigInt(voci.length), true);
      d.setBigUint64(40, BigInt(cdSize), true);
      d.setBigUint64(48, BigInt(cdOff), true);
      d.setUint32(56, 0x07064b50, true);
      d.setUint32(60, 0, true);
      d.setBigUint64(64, BigInt(pos), true);
      d.setUint32(72, 1, true);
      pezzi.push(z);
      pos += 76;
    }
    const { b: e, dv: d } = B(22 + commento.length);
    d.setUint32(0, 0x06054b50, true);
    d.setUint16(8, Math.min(voci.length, MAX16), true);
    d.setUint16(10, Math.min(voci.length, MAX16), true);
    d.setUint32(12, servono64 ? MAX32 : cdSize, true);
    d.setUint32(16, servono64 ? MAX32 : cdOff, true);
    d.setUint16(20, commento.length, true);
    e.set(commento, 22);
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
    const r = await comprimi(v.dati());
    if (r.crc !== v.crc) throw errore(`«${v.nome}» è danneggiato nell’archivio (il controllo CRC non torna)`, 'crc');
    if (r.dati.size >= v.csize * 0.97) return null;
    return Object.assign({}, v, {
      method: 8,
      csize: r.dati.size,
      vNeed: Math.max(v.vNeed & 0xff, 20) | (v.vNeed & 0xff00),
      flags: v.flags & ~8,
      dati: () => r.dati,
      ricompresso: true,
    });
  }
  // divide un PDF in più PDF di pagine consecutive, ognuno entro «max» byte. null se non è un PDF che si può dividere
  async function dividiPdf(v, max, { annullato = () => false, onProg = null } = {}) {
    if (v.cifrato || !disponibile('pdflib')) return null;
    await librerie('pdflib');
    const bytes = await inChiaro(v);
    if (crcAgg(0, bytes) !== v.crc) throw errore(`«${v.nome}» è danneggiato nell’archivio (il controllo CRC non torna)`, 'crc');
    let src;
    try {
      src = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
    } catch {
      return null;
    }
    const N = src.getPageCount();
    if (N < 2) return null;
    const salva = async (a, b) => {
      const d = await PDFLib.PDFDocument.create();
      const pp = await d.copyPages(
        src,
        Array.from({ length: b - a }, (_, i) => a + i),
      );
      pp.forEach(p => d.addPage(p));
      try {
        d.setTitle(src.getTitle() || '');
      } catch {}
      return d.save({ useObjectStreams: true });
    };
    const pezzi = [];
    let a = 0,
      stima = Math.max(1, Math.floor(((N * max) / bytes.length) * 0.9));
    while (a < N) {
      if (annullato()) throw errore('annullato', 'annullato');
      let k = Math.min(stima, N - a),
        out = await salva(a, a + k),
        giri = 0;
      while (out.length > max && k > 1 && giri++ < 12) {
        k = Math.max(1, Math.min(k - 1, Math.floor(((k * max) / out.length) * 0.95)));
        out = await salva(a, a + k);
      }
      // se c'è margine, prova ad allungare (un passo)
      if (out.length < max * 0.8 && a + k < N) {
        const k2 = Math.min(N - a, Math.max(k + 1, Math.floor(((k * max) / out.length) * 0.95)));
        const o2 = await salva(a, a + k2);
        if (o2.length <= max) {
          k = k2;
          out = o2;
        }
      }
      pezzi.push({ da: a + 1, a: a + k, bytes: out });
      a += k;
      stima = k;
      onProg?.(a / N);
    }
    if (pezzi.length < 2) return null;
    const stem = v.nome.replace(/\.pdf$/i, ''),
      m = pezzi.length;
    const out = [];
    for (const [i, p] of pezzi.entries()) {
      const nome = `${stem} (parte ${i + 1} di ${m}).pdf`,
        blob = new Blob([p.bytes], { type: 'application/pdf' });
      const r = await comprimi(blob),
        usa = r.dati.size < blob.size * 0.97 ? r : { crc: r.crc, dati: blob, method: 0 };
      out.push(
        Object.assign(voceSciolta(nome), {
          time: v.time,
          date: v.date,
          crc: usa.crc,
          method: usa.method,
          csize: usa.dati.size,
          usize: blob.size,
          vNeed: usa.method === 8 ? 20 : 10,
          dati: (
            b => () =>
              b
          )(usa.dati),
          daPdf: { nome: v.nome, da: p.da, a: p.a, pagine: N },
        }),
      );
    }
    return out;
  }
  // sistema i file troppo grandi prima del piano; restituisce l'archivio aggiornato e cosa è successo a ciascuno
  async function sistemaGrandi(arch, { limite, dividiPdf: siPdf = true, annullato = () => false, onProg = null, oltre = 0 } = {}) {
    // oltre: i byte che la password aggiungerà a ogni file (il file deve stare nel limite anche dopo)
    limite -= oltre;
    const z64 = limite >= 4e9 || arch.voci.length >= MAX16,
      base = fisso(arch.commento, z64) + 76;
    const A = antenatiDi(arch.voci),
      sola = daSola(Object.assign({}, arch, { _L: limite - 76 }), z64, A);
    const troppo = v => !v.dir && sola(v);
    const grandi = arch.voci.filter(troppo);
    if (!grandi.length) return { arch, esiti: [] };
    const esiti = [],
      nuove = [];
    for (const [i, v] of grandi.entries()) {
      onProg?.(i / grandi.length, v.nome);
      let sost = null,
        come = 'solo';
      const rc = await ricomprimi(v);
      if (rc && !troppo(rc)) {
        sost = [rc];
        come = 'ricompresso';
      } else if (siPdf && /\.pdf$/i.test(v.nome)) {
        const pp = await dividiPdf(rc || v, limite - base - 2 * (30 + 46 + 48 + v.nomeB.length + 24) - A.di(v).reduce((a, d) => a + costo(d, z64), 0), {
          annullato,
          onProg: f => onProg?.((i + f) / grandi.length, v.nome),
        });
        if (pp) {
          sost = pp;
          come = 'pdf';
        }
      }
      esiti.push({ voce: v, come, nuove: sost });
      if (sost) nuove.push([v, sost]);
    }
    if (!nuove.length) return { arch, esiti };
    const mappa = new Map(nuove),
      voci = [];
    for (const v of arch.voci) {
      if (mappa.has(v)) voci.push(...mappa.get(v));
      else voci.push(v);
    }
    voci.forEach((v, i) => {
      v.ord = i;
    });
    return { arch: Object.assign({}, arch, { voci }), esiti };
  }

  /* ---------- aprire un file dell'archivio: decifra (se serve), decomprime, controlla CRC e lunghezza ----------
     Restituisce un ReadableStream dei dati in chiaro; se qualcosa non torna, lo stream finisce con un errore
     (codice 'password' se manca o è sbagliata, 'metodo' se la compressione non è supportata, 'crc' se il file non
     torna uguale all'originale). */
  const METODI = { 1: 'Shrink', 6: 'Implode', 9: 'Deflate64', 12: 'BZip2', 14: 'LZMA', 93: 'Zstandard', 95: 'XZ', 96: 'JPEG', 97: 'WavPack', 98: 'PPMd' };
  const nonSupportato = m => errore(`è compresso con un metodo che il browser non sa aprire (${METODI[m] || 'metodo ' + m}): aprilo con 7-Zip`, 'metodo');
  const trasforma = (f, fine) =>
    new TransformStream({
      transform(c, ctl) {
        ctl.enqueue(f(c));
      },
      async flush(ctl) {
        if (fine) {
          const e = await fine();
          if (e) ctl.error(e);
        }
      },
    });
  // la voce richiede una password?
  const serveP = v => !v.dir && v.cifrato;
  async function apri(v, { password = '' } = {}) {
    const dati = v.dati();
    let metodo = v.method,
      controllaCrc = true,
      s;
    if (v.cifrato) {
      if (v.flags & 0x40) throw errore('usa la cifratura «forte» di PKWARE, che si apre solo con PKZIP', 'metodo');
      if (!password) throw errore('serve la password', 'password');
      if (v.method === 99) {
        const ae = ZipCifra.leggiExtraAes(v.xL) || ZipCifra.leggiExtraAes(v.xC);
        if (!ae || !ZipCifra.LUN[ae.forza]) throw errore('usa una cifratura che non conosco', 'metodo');
        const sl = ZipCifra.LUN[ae.forza] / 2,
          n = v.csize;
        if (n < sl + 12) throw errore('è danneggiato nell’archivio', 'crc');
        const testa = await pezzo(dati, 0, sl + 2),
          dec = ZipCifra.aesDecifra(password, ae.forza, testa);
        if (!dec) throw errore('la password non è giusta', 'password');
        metodo = ae.metodo;
        controllaCrc = ae.versione !== 2;
        if (metodo !== 0 && metodo !== 8) throw nonSupportato(metodo);
        s = dati
          .slice(sl + 2, n - 10)
          .stream()
          .pipeThrough(
            trasforma(dec.pezzo, async () =>
              dec.controlla(await pezzo(dati, n - 10, n)) ? null : errore('non torna uguale all’originale (password sbagliata o file danneggiato)', 'crc'),
            ),
          );
      } else {
        if (v.csize < 12) throw errore('è danneggiato nell’archivio', 'crc');
        const dec = ZipCifra.zcDecifra(password, await pezzo(dati, 0, 12), v.flags & 8 ? (v.time >>> 8) & 255 : v.crc >>> 24);
        if (!dec) throw errore('la password non è giusta', 'password');
        s = dati.slice(12).stream().pipeThrough(trasforma(dec.pezzo));
      }
    } else s = dati.stream();
    if (metodo === 8) s = s.pipeThrough(new DecompressionStream('deflate-raw'));
    else if (metodo !== 0) throw nonSupportato(metodo);
    let crc = 0,
      n = 0;
    return s.pipeThrough(
      new TransformStream({
        transform(c, ctl) {
          crc = crcAgg(crc, c);
          n += c.length;
          ctl.enqueue(c);
        },
        flush(ctl) {
          if (n !== v.usize || (controllaCrc && crc !== v.crc))
            ctl.error(
              errore(
                v.cifrato
                  ? 'non torna uguale all’originale (password sbagliata o file danneggiato)'
                  : 'non torna uguale all’originale: l’archivio è danneggiato',
                'crc',
              ),
            );
        },
      }),
    );
  }
  // prova la password su un file cifrato senza leggerlo tutto (AES: 2 byte di verifica; compatibile: 1 byte, 1 su 256 passa per caso)
  async function provaPassword(v, password) {
    if (!serveP(v)) return true;
    try {
      if (v.method === 99) {
        const ae = ZipCifra.leggiExtraAes(v.xL) || ZipCifra.leggiExtraAes(v.xC);
        if (!ae || !ZipCifra.LUN[ae.forza]) return true;
        return !!ZipCifra.aesDecifra(password, ae.forza, await pezzo(v.dati(), 0, ZipCifra.LUN[ae.forza] / 2 + 2));
      }
      return !!ZipCifra.zcDecifra(password, await pezzo(v.dati(), 0, 12), v.flags & 8 ? (v.time >>> 8) & 255 : v.crc >>> 24);
    } catch {
      return false;
    }
  }
  // legge tutto lo stream (il controllo è nella coda); restituisce il numero di byte
  async function consuma(stream, onByte) {
    const r = stream.getReader();
    let n = 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) return n;
      n += value.length;
      onByte?.(value.length);
    }
  }

  /* ---------- controllo: ogni parte si rilegge come ZIP e ogni file torna con il suo CRC ----------
     nostri[i]: il file i-esimo l'abbiamo cifrato noi con «password» (si controlla anche quello); gli altri file cifrati
     (già protetti nell'originale) si contano come copiati così come sono. */
  async function verifica(blob, { onProg = null, annullato = () => false, password = '', nostri = [] } = {}) {
    const a = await leggi(blob);
    const tot = a.voci.reduce((s, v) => s + v.csize, 0) || 1;
    let fatto = 0;
    const esito = { voci: a.voci.length, file: a.voci.filter(v => !v.dir).length, controllati: 0, cifrati: 0, altri: 0, errori: [] };
    for (const [i, v] of a.voci.entries()) {
      if (annullato()) throw errore('annullato', 'annullato');
      if (v.dir) continue;
      if (v.cifrato && !(password && nostri[i])) {
        esito.cifrati++;
        fatto += v.csize;
        continue;
      }
      try {
        await consuma(await apri(v, { password }));
        esito.controllati++;
      } catch (e) {
        if (e?.codice === 'metodo' && !nostri[i]) esito.altri++;
        else esito.errori.push(v.nome);
      }
      fatto += v.csize;
      onProg?.(fatto / tot);
    }
    return esito;
  }

  /* ---------- estrarre: percorsi sicuri (niente «..», niente percorsi assoluti, nomi validi su Windows) ---------- */
  const RISERVATI = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
  function percorsoSicuro(nome) {
    const parti = String(nome)
      .replace(/\\/g, '/')
      .replace(/^[a-z]:/i, '')
      .split('/')
      .filter(x => x && x !== '.' && x !== '..')
      .map(x => {
        let y = x.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
        if (!y) y = '_';
        if (RISERVATI.test(y)) y = '_' + y;
        return y.slice(0, 200);
      });
    return parti.join('/');
  }

  const nomeParte = (base, i, n) => `${base} (parte ${i} di ${n}).zip`;
  return {
    leggi,
    daFile,
    piano,
    scrivi,
    proteggi,
    OLTRE,
    sistemaGrandi,
    verifica,
    apri,
    provaPassword,
    consuma,
    serveP,
    percorsoSicuro,
    diSistema,
    costo,
    nomeParte,
    crc32: d => crcAgg(0, d),
    _t: { comprimi, ricomprimi, dividiPdf, nomeDi },
  };
})();
