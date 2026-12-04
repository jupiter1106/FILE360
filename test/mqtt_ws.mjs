// Un piccolo servizio MQTT 3.1.1 su WebSocket, solo per le prove della Rete dello studio in modalità «ponte»
// (come i servizi pubblici HiveMQ ed EMQX): CONNECT, SUBSCRIBE con «+», PUBLISH con messaggi conservati, PING.
import crypto from 'node:crypto';
// spia(topic, payload, retain): facoltativa, per le prove che controllano cosa passa dal servizio
export function ponteMqtt(server, percorso = '/mqtt', { spia = null } = {}) {
  const ritenuti = new Map(), clienti = new Set();
  const corrisponde = (f, t) => { const a = f.split('/'), b = t.split('/'); return a.length === b.length && a.every((x, i) => x === '+' || x === b[i]); };
  const lung = n => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
  const pacchetto = (t, corpo) => Buffer.from([t, ...lung(corpo.length), ...corpo]);
  const pubblica = (topic, payload, retain) => { const tb = Buffer.from(topic); return pacchetto(0x30 | (retain ? 1 : 0), [tb.length >> 8, tb.length & 255, ...tb, ...payload]); };
  const frame = buf => { const n = buf.length, h = n < 126 ? [0x82, n] : n < 65536 ? [0x82, 126, n >> 8, n & 255] : [0x82, 127, 0, 0, 0, 0, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]; return Buffer.concat([Buffer.from(h), buf]); };
  server.on('upgrade', (req, sock) => {
    if (new URL(req.url, 'http://x').pathname !== percorso) return sock.destroy();
    const acc = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\nSec-WebSocket-Protocol: mqtt\r\n\r\n`);
    const c = { sock, filtri: [], manda: b => { try { sock.write(frame(b)); } catch { } } }; clienti.add(c);
    let raw = Buffer.alloc(0), mq = Buffer.alloc(0);
    sock.on('data', d => {
      raw = Buffer.concat([raw, d]);
      for (;;) {   // frame WebSocket dal browser (mascherati)
        if (raw.length < 2) break;
        const op = raw[0] & 15; let len = raw[1] & 127, i = 2;
        if (len === 126) { if (raw.length < 4) break; len = raw.readUInt16BE(2); i = 4; } else if (len === 127) { if (raw.length < 10) break; len = Number(raw.readBigUInt64BE(2)); i = 10; }
        if (raw.length < i + 4 + len) break;
        const mask = raw.subarray(i, i + 4), dati = Buffer.from(raw.subarray(i + 4, i + 4 + len)); for (let k = 0; k < dati.length; k++) dati[k] ^= mask[k & 3];
        raw = raw.subarray(i + 4 + len);
        if (op === 8) { sock.end(); return; }
        if (op === 2 || op === 0) mq = Buffer.concat([mq, dati]);
      }
      for (;;) {   // pacchetti MQTT
        if (mq.length < 2) break;
        let i = 1, len = 0, mul = 1, b; do { if (i >= mq.length) return; b = mq[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128);
        if (mq.length < i + len) break;
        const t = mq[0], corpo = mq.subarray(i, i + len); mq = mq.subarray(i + len);
        const tipo = t >> 4;
        if (tipo === 1) c.manda(Buffer.from([0x20, 2, 0, 0]));
        else if (tipo === 8) {
          const pid = corpo.subarray(0, 2); let k = 2; const qos = [];
          while (k < corpo.length) { const l = corpo.readUInt16BE(k), f = corpo.subarray(k + 2, k + 2 + l).toString(); k += 2 + l + 1; c.filtri.push(f); qos.push(0); }
          c.manda(pacchetto(0x90, [...pid, ...qos]));
          for (const [tp, pl] of ritenuti) if (c.filtri.some(f => corrisponde(f, tp))) c.manda(pubblica(tp, pl, true));
        } else if (tipo === 3) {
          const l = corpo.readUInt16BE(0), topic = corpo.subarray(2, 2 + l).toString(), payload = Buffer.from(corpo.subarray(2 + l)), ret = t & 1;
          spia?.(topic, payload, !!ret);
          if (ret) { if (payload.length) ritenuti.set(topic, payload); else ritenuti.delete(topic); }
          for (const x of clienti) if (x.filtri.some(f => corrisponde(f, topic))) x.manda(pubblica(topic, payload, false));
        } else if (tipo === 12) c.manda(Buffer.from([0xD0, 0]));
        else if (tipo === 14) sock.end();
      }
    });
    sock.on('close', () => clienti.delete(c)); sock.on('error', () => clienti.delete(c));
  });
  return { ritenuti, clienti };
}
