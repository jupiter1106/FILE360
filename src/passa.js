import jsQR from 'jsqr';
/* =====================================================================
   Il canale diretto e cifrato su cui viaggiano i file della chat dello studio (rete.js) e lo schermo condiviso
   (rete/schermo.js): un canale dati WebRTC (DTLS) da dispositivo a dispositivo, con il controllo del flusso e
   l'impronta SHA-256 di ogni file verificata all'arrivo. Qui anche l'identità di questo dispositivo (certificato e
   nome) e il lettore di QR della fotocamera (il QR dello studio inquadrato da file360 sul telefono).
   jsQR (Apache 2.0, dipendenza npm jsqr): lettore di codici QR, sul dispositivo.
   ===================================================================== */
export const Passa = (() => {
  const enc = new TextEncoder();
  const sha = async data => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
  const CERT = { name: 'ECDSA', namedCurve: 'P-256', expires: 360 * 864e5 };

  /* ---------- SHA-256 a pezzi (l'impronta di un file mentre arriva, senza tenerlo tutto in memoria) ---------- */
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74,
    0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
    0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e,
    0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
    0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  class Sha256 {
    constructor() {
      this.h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
      this.buf = new Uint8Array(64);
      this.n = 0;
      this.len = 0;
      this.w = new Uint32Array(64);
    }
    _blk(d, o) {
      const w = this.w,
        h = this.h;
      for (let i = 0; i < 16; i++) w[i] = (d[o + 4 * i] << 24) | (d[o + 4 * i + 1] << 16) | (d[o + 4 * i + 2] << 8) | d[o + 4 * i + 3];
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15],
          b = w[i - 2];
        w[i] =
          (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) +
          w[i - 7] +
          (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)) +
          w[i - 16];
      }
      let a = h[0],
        b = h[1],
        c = h[2],
        e = h[4],
        f = h[5],
        g = h[6],
        dd = h[3],
        hh = h[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (hh + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g;
        g = f;
        f = e;
        e = (dd + t1) | 0;
        dd = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      h[0] += a;
      h[1] += b;
      h[2] += c;
      h[3] += dd;
      h[4] += e;
      h[5] += f;
      h[6] += g;
      h[7] += hh;
    }
    update(d) {
      d = d instanceof Uint8Array ? d : new Uint8Array(d);
      this.len += d.length;
      let i = 0;
      if (this.n) {
        while (this.n < 64 && i < d.length) this.buf[this.n++] = d[i++];
        if (this.n === 64) {
          this._blk(this.buf, 0);
          this.n = 0;
        }
      }
      for (; i + 64 <= d.length; i += 64) this._blk(d, i);
      while (i < d.length) this.buf[this.n++] = d[i++];
      return this;
    }
    hex() {
      const bits = this.len * 8,
        pad = new Uint8Array((this.n < 56 ? 56 : 120) - this.n + 8);
      pad[0] = 0x80;
      const dv = new DataView(pad.buffer);
      dv.setUint32(pad.length - 8, Math.floor(bits / 2 ** 32));
      dv.setUint32(pad.length - 4, bits >>> 0);
      this.update(pad);
      return [...this.h].map(x => x.toString(16).padStart(8, '0')).join('');
    }
  }

  /* ---------- archivio locale: identità di questo dispositivo ---------- */
  const IDB = (() => {
    let p = null;
    const db = () =>
      (p ||= new Promise((res, rej) => {
        const q = indexedDB.open('file360-passa', 1);
        q.onupgradeneeded = () => q.result.createObjectStore('kv');
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
      }));
    const op = (mode, f) =>
      db().then(
        d =>
          new Promise((res, rej) => {
            const t = d.transaction('kv', mode);
            const r = f(t.objectStore('kv'));
            t.oncomplete = () => res(r && r.result);
            t.onerror = () => rej(t.error);
          }),
      );
    return { get: k => op('readonly', s => s.get(k)), set: (k, v) => op('readwrite', s => s.put(v, k)) };
  })();
  const nomeProposto = () => {
    const u = navigator.userAgent || '';
    return /iPhone/.test(u)
      ? 'iPhone'
      : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)
        ? 'iPad'
        : /Android/.test(u)
          ? /Mobile/.test(u)
            ? 'Telefono Android'
            : 'Tablet Android'
          : /Windows/.test(u)
            ? 'Computer Windows'
            : /Mac/.test(u)
              ? 'Mac'
              : /Linux/.test(u)
                ? 'Computer Linux'
                : 'Dispositivo';
  };
  let ID = null;
  async function identita() {
    if (ID) return ID;
    let r = null;
    try {
      r = await IDB.get('identita');
    } catch {}
    let temporanea = false;
    if (!r || !r.cert || r.cert.expires < Date.now() + 864e5) {
      r = { cert: await RTCPeerConnection.generateCertificate(CERT), nome: r?.nome || nomeProposto() };
      try {
        await IDB.set('identita', r);
        const back = await IDB.get('identita');
        temporanea = !(back && back.cert && back.cert.getFingerprints);
      } catch {
        temporanea = true;
      }
    }
    const fp = r.cert
      .getFingerprints()
      .find(f => /sha-256/i.test(f.algorithm))
      ?.value.toUpperCase();
    ID = { cert: r.cert, nome: r.nome, fp, temporanea, scade: r.cert.expires };
    try {
      if (navigator.storage?.persist) navigator.storage.persist();
    } catch {}
    return ID;
  }
  async function rinomina(nome) {
    const i = await identita();
    i.nome =
      String(nome || '')
        .trim()
        .slice(0, 40) || nomeProposto();
    try {
      const r = await IDB.get('identita');
      await IDB.set('identita', { ...r, nome: i.nome });
    } catch {}
    return i.nome;
  }
  // il codice di controllo che i due schermi mostrano uguale (dalle due impronte): chi si mette in mezzo lo cambia
  async function controllo(fpA, fpB) {
    const h = await sha([fpA, fpB].sort().join('|'));
    const n = ((h[0] << 16) | (h[1] << 8) | h[2]) % 10000;
    return String(n)
      .padStart(4, '0')
      .replace(/(\d\d)(\d\d)/, '$1-$2');
  }

  /* ---------- il canale: protocollo dei messaggi e trasferimento dei file ---------- */
  class Canale {
    constructor(pc, dc, { io, altro, fpAltro, fpMio }) {
      Object.assign(this, {
        pc,
        dc,
        io,
        altro,
        fpAltro,
        fpMio,
        ascolta: new Set(),
        coda: [],
        invio: null,
        arrivo: null,
        nId: 0,
        aperto: false,
        chiuso: false,
        file: [],
        posta: [],
      });
      dc.binaryType = 'arraybuffer';
      dc.bufferedAmountLowThreshold = 2 << 20;
      const apri = async () => {
        if (this.aperto) return;
        this.aperto = true;
        this.sas = await controllo(this.fpMio, this.fpAltro);
        this.manda({ t: 'ciao', nome: io.nome, v: 1 });
        this._evento('aperto');
        this._prossimo();
      };
      if (dc.readyState === 'open') apri();
      else dc.addEventListener('open', apri);
      dc.addEventListener('message', e => this._ricevi(e.data));
      const fine = () => {
        if (this.chiuso) return;
        this.chiuso = true;
        if (this.invio) this.invio.errore = 'collegamento interrotto';
        this._evento('chiuso');
      };
      dc.addEventListener('close', fine);
      pc.addEventListener('connectionstatechange', () => {
        if (['failed', 'closed', 'disconnected'].includes(pc.connectionState))
          setTimeout(
            () => {
              if (pc.connectionState !== 'connected') fine();
            },
            pc.connectionState === 'disconnected' ? 4000 : 0,
          );
      });
    }
    on(f) {
      this.ascolta.add(f);
      return () => this.ascolta.delete(f);
    }
    _evento(tipo, x) {
      for (const f of this.ascolta)
        try {
          f(tipo, x, this);
        } catch (e) {
          console.warn(e);
        }
    }
    manda(o) {
      if (this.dc.readyState === 'open') this.dc.send(JSON.stringify(o));
    }
    get chunk() {
      const m = this.pc.sctp?.maxMessageSize || 65536;
      return Math.max(16384, Math.min(m || 65536, 256 * 1024));
    }
    // interno: file di un altro modulo, non mostrati nell'elenco; meta viaggia con il file
    invia(files, { interno = false, meta = null } = {}) {
      for (const f of files) {
        const x = { id: ++this.nId, dir: 'out', nome: f.name || 'file', size: f.size, tipo: f.type || '', fatti: 0, t0: 0, f, stato: 'in coda', interno, meta };
        this.file.push(x);
        this.coda.push(x);
        this._evento('file', x);
      }
      this._prossimo();
    }
    testo(v) {
      this.manda({ t: 'testo', v: String(v) });
      const x = { id: ++this.nId, dir: 'out', testo: String(v), stato: 'inviato' };
      this.file.push(x);
      this._evento('file', x);
    }
    annulla(x) {
      if (x.dir === 'out') {
        if (this.invio === x) x.annullato = true;
        else {
          this.coda = this.coda.filter(y => y !== x);
          x.stato = 'annullato';
          this._evento('file', x);
        }
      } else this.manda({ t: 'stop', id: x.rid });
    }
    chiudi() {
      try {
        this.dc.close();
      } catch {}
      try {
        this.pc.close();
      } catch {}
    }
    async _spazio() {
      const dc = this.dc;
      if (dc.bufferedAmount < 8 << 20) return;
      await new Promise(r => {
        const f = () => {
          dc.removeEventListener('bufferedamountlow', f);
          r();
        };
        dc.addEventListener('bufferedamountlow', f);
        setTimeout(f, 2000);
      });
    }
    async _prossimo() {
      if (this.invio || !this.aperto || this.chiuso) return;
      const x = this.coda.shift();
      if (!x) return;
      this.invio = x;
      x.stato = 'invio';
      x.t0 = performance.now();
      this._evento('file', x);
      try {
        this.manda({ t: 'file', id: x.id, nome: x.nome, size: x.size, tipo: x.tipo, ...(x.interno ? { int: 1, meta: x.meta } : {}) });
        const h = new Sha256(),
          CH = this.chunk,
          BL = 4 << 20;
        for (let o = 0; o < x.size && !x.annullato && !this.chiuso && !x.stop; o += BL) {
          const buf = new Uint8Array(await x.f.slice(o, Math.min(x.size, o + BL)).arrayBuffer());
          h.update(buf);
          for (let i = 0; i < buf.length; i += CH) {
            await this._spazio();
            if (x.annullato || this.chiuso || x.stop) break;
            this.dc.send(buf.subarray(i, Math.min(buf.length, i + CH)));
            x.fatti += Math.min(CH, buf.length - i);
          }
          this._evento('progresso', x);
        }
        if (x.annullato || x.stop) {
          this.manda({ t: 'annullato', id: x.id });
          x.stato = 'annullato';
        } else if (this.chiuso) x.stato = 'interrotto';
        else {
          x.sha = h.hex();
          this.manda({ t: 'fine', id: x.id, sha: x.sha });
          x.stato = 'attesa';
        }
      } catch (e) {
        x.stato = 'errore';
        x.errore = e.message;
      }
      this._evento('file', x);
      this.invio = null;
      this._prossimo();
    }
    _ricevi(d) {
      if (typeof d !== 'string') {
        const a = this.arrivo;
        if (!a) return;
        const u = new Uint8Array(d);
        a.h.update(u);
        a.parti.push(u);
        a.inMem += u.length;
        a.fatti += u.length;
        // ogni 64 MB i pezzi passano in un Blob (il browser li può tenere su disco): niente gigabyte in memoria
        if (a.inMem >= 64 << 20) {
          a.blob = new Blob([a.blob, ...a.parti]);
          a.parti = [];
          a.inMem = 0;
        }
        if (performance.now() - (a.ultimo || 0) > 120) {
          a.ultimo = performance.now();
          this._evento('progresso', a);
        }
        return;
      }
      let m;
      try {
        m = JSON.parse(d);
      } catch {
        return;
      }
      if (m.t === 'ciao') {
        this.nomeAltro = m.nome;
        this._evento('ciao', m);
      } else if (m.t === 'file') {
        const a = (this.arrivo = {
          id: ++this.nId,
          rid: m.id,
          dir: 'in',
          nome: String(m.nome || 'file').replace(/[\\/:*?"<>|]+/g, '-'),
          size: +m.size || 0,
          tipo: m.tipo || '',
          fatti: 0,
          t0: performance.now(),
          h: new Sha256(),
          parti: [],
          blob: new Blob([]),
          inMem: 0,
          stato: 'arrivo',
          interno: !!m.int,
          meta: m.int && m.meta && typeof m.meta === 'object' ? m.meta : null,
        });
        this.file.push(a);
        this._evento('file', a);
      } else if (m.t === 'fine' || m.t === 'annullato') {
        const a = this.arrivo;
        if (!a || a.rid !== m.id) return;
        this.arrivo = null;
        if (m.t === 'annullato') {
          a.stato = 'annullato';
          a.parti = [];
          this._evento('file', a);
          return;
        }
        const blob = new Blob([a.blob, ...a.parti], { type: a.tipo });
        a.parti = [];
        a.blob = null;
        const sha = a.h.hex();
        a.verificato = sha === m.sha && blob.size === a.size;
        a.file = new File([blob], a.nome, { type: a.tipo, lastModified: Date.now() });
        a.stato = a.verificato ? 'arrivato' : 'diverso';
        a.t1 = performance.now();
        this.manda({ t: 'ricevuto', id: m.id, ok: a.verificato });
        this._evento('file', a);
      } else if (m.t === 'ricevuto') {
        const x = this.file.find(y => y.dir === 'out' && y.id === m.id);
        if (x) {
          x.stato = m.ok ? 'consegnato' : 'diverso';
          x.t1 = performance.now();
          this._evento('file', x);
        }
      } else if (m.t === 'stop') {
        const x = this.file.find(y => y.dir === 'out' && y.id === m.id);
        if (x) {
          x.stop = true;
          if (this.invio !== x) {
            this.coda = this.coda.filter(y => y !== x);
            x.stato = 'annullato';
            this._evento('file', x);
          }
        }
      } else if (m.t === 'testo') {
        const x = { id: ++this.nId, dir: 'in', testo: String(m.v || ''), stato: 'arrivato' };
        this.file.push(x);
        this._evento('file', x);
      }
      // i messaggi degli altri moduli (lo schermo condiviso): restano anche per chi si mette in ascolto un attimo dopo
      else if (typeof m.t === 'string') {
        this.posta.push(m);
        if (this.posta.length > 40) this.posta.shift();
        this._evento('msg', m);
      }
    }
  }
  /* ---------- lettore di QR: fotocamera e immagini ---------- */
  let BD = null;
  const rilevatore = async () => {
    if (BD !== null) return BD;
    try {
      BD =
        typeof BarcodeDetector !== 'undefined' && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')
          ? new BarcodeDetector({ formats: ['qr_code'] })
          : false;
    } catch {
      BD = false;
    }
    return BD;
  };
  async function decodifica(src, w, h) {
    const bd = await rilevatore();
    if (bd) {
      try {
        const r = await bd.detect(src);
        if (r[0]?.rawValue) return r[0].rawValue;
      } catch {}
    }
    const c = (decodifica.c ||= document.createElement('canvas')),
      s = Math.min(1, 900 / Math.max(w, h));
    c.width = Math.round(w * s);
    c.height = Math.round(h * s);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height),
      r = jsQR(d.data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
    return r ? r.data || new TextDecoder().decode(Uint8Array.from(r.binaryData)) : null;
  }
  // la fotocamera posteriore che cerca un QR finché lo trova (o finché ferma() viene chiamata)
  async function scansiona(video, { onTrovato, filtro = () => true }) {
    const st = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    video.srcObject = st;
    video.setAttribute('playsinline', '');
    video.muted = true;
    await video.play().catch(() => {});
    let vivo = true;
    (async () => {
      while (vivo) {
        if (video.readyState >= 2 && video.videoWidth) {
          const t = await decodifica(video, video.videoWidth, video.videoHeight).catch(() => null);
          if (t && filtro(t)) {
            vivo = false;
            st.getTracks().forEach(x => x.stop());
            onTrovato(t);
            return;
          }
        }
        await new Promise(r => setTimeout(r, 120));
      }
    })();
    return () => {
      vivo = false;
      st.getTracks().forEach(x => x.stop());
    };
  }

  return {
    Canale,
    identita,
    rinomina,
    controllo,
    scansiona,
    Sha256,
  };
})();
