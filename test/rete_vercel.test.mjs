// Prove della Rete dello studio su Vercel: il magazzino Redis (con un Upstash finto in memoria) dietro al cuore del
// servizio, e la funzione /api/rete con e senza magazzino collegato.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crea, idDispositivo, daFirmare, b64u } from '../netlify/rete-core.mjs';
import net from 'node:net';
import { magazzinoRedis, magazzinoTcp, datiRedis, nomiRedis } from '../api/_redis.mjs';

// un Upstash finto: GET, SET [NX], DEL, SCAN con MATCH prefisso*
function upstashFinto() {
  const M = new Map(); let chiamate = 0;
  const f = async (url, o) => {
    chiamate++;
    assert.equal(o.headers.authorization, 'Bearer segreto');
    const [c, ...a] = JSON.parse(o.body); let result = null;
    if (c === 'GET') result = M.has(a[0]) ? M.get(a[0]) : null;
    else if (c === 'SET') { if (a[2] === 'NX' && M.has(a[0])) result = null; else { M.set(a[0], a[1]); result = 'OK'; } }
    else if (c === 'DEL') result = a.reduce((n, k) => n + (M.delete(k) ? 1 : 0), 0);
    else if (c === 'MGET') result = a.map(k => M.has(k) ? M.get(k) : null);
    else if (c === 'SCAN') { const p = a[2].slice(0, -1).replace(/\\(.)/g, '$1'); result = ['0', [...M.keys()].filter(k => k.startsWith(p))]; }
    else return new Response(JSON.stringify({ error: 'ERR comando ' + c }), { status: 400 });
    return new Response(JSON.stringify({ result }), { status: 200 });
  };
  return { f, M, get chiamate() { return chiamate; } };
}
const subtle = globalThis.crypto.subtle, enc = new TextEncoder();
async function dispositivo() {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const raw = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
  return { kp, pk: b64u(raw), d: await idDispositivo(raw) };
}
const G = b64u(crypto.getRandomValues(new Uint8Array(16))).slice(0, 22);
async function firmata(dev, op, extra = {}, dati = '') {
  const ts = Date.now(), c = { op, g: G, d: dev.d, ts, ...extra };
  const s = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, dev.kp.privateKey, enc.encode(await daFirmare({ op, g: G, d: dev.d, ts, a: extra.a || '', dati })));
  return { ...c, sig: b64u(new Uint8Array(s)) };
}

test('su Redis: due computer si vedono, il messaggio arriva una volta sola, chi esce sparisce', async () => {
  const u = upstashFinto(), srv = crea({ store: magazzinoRedis({ url: 'https://finto', token: 'segreto', fetch: u.f }) });
  const chiama = c => srv({ metodo: 'POST', corpo: JSON.stringify(c), host: 'file360.vercel.app' });
  const A = await dispositivo(), B = await dispositivo();
  assert.equal((await chiama(await firmata(A, 'ciao', { pk: A.pk, card: 'a', push: null }, 'a|'))).stato, 200);
  const r = await chiama(await firmata(B, 'ciao', { pk: B.pk, card: 'b', push: null }, 'b|'));
  assert.deepEqual(r.dati.membri.map(m => m.d).sort(), [A.d, B.d].sort());
  assert.equal((await chiama(await firmata(A, 'manda', { a: B.d, msg: 'offerta', sveglia: false }, 'offerta'))).stato, 200);
  const p = await chiama(await firmata(B, 'ciao', { pk: B.pk, card: 'b', push: null }, 'b|'));
  assert.equal(p.dati.posta.length, 1); assert.equal(p.dati.posta[0].msg, 'offerta');
  assert.equal((await chiama(await firmata(B, 'ciao', { pk: B.pk, card: 'b', push: null }, 'b|'))).dati.posta.length, 0);
  assert.equal((await chiama(await firmata(A, 'esci', {}, ''))).stato, 200);
  const dopo = await chiama(await firmata(B, 'ciao', { pk: B.pk, card: 'b', push: null }, 'b|'));
  assert.deepEqual(dopo.dati.membri.map(m => m.d), [B.d]);
  assert.ok([...u.M.keys()].every(k => !k.includes(A.d)), 'nessuna traccia di chi è uscito');
  // il costo: un «ciao» con la posta da ritirare resta sotto le 6 operazioni, qualunque sia il numero di computer
  const C = await dispositivo(), D = await dispositivo();
  for (const x of [C, D]) await chiama(await firmata(x, 'ciao', { pk: x.pk, card: 'x', push: null }, 'x|'));
  await chiama(await firmata(C, 'manda', { a: B.d, msg: 'm', sveglia: false }, 'm'));
  const n0 = u.chiamate; await chiama(await firmata(B, 'ciao', { pk: B.pk, card: 'b', push: null }, 'b|'));
  assert.ok(u.chiamate - n0 <= 6, 'operazioni per un ciao: ' + (u.chiamate - n0));
});

test('su Redis: la chiave VAPID nasce una volta sola (SET NX) e resta la stessa', async () => {
  const u = upstashFinto(), st = magazzinoRedis({ url: 'https://finto', token: 'segreto', fetch: u.f });
  const a = await crea({ store: st })({ metodo: 'GET', corpo: '', host: 'x' }), b = await crea({ store: st })({ metodo: 'GET', corpo: '', host: 'x' });
  assert.ok(a.dati.vapid && a.dati.vapid === b.dati.vapid);
  assert.equal((await st.setJSON('cfg/prova', 1, { onlyIfNew: true })).modified, true);
  assert.equal((await st.setJSON('cfg/prova', 2, { onlyIfNew: true })).modified, false);
  assert.equal(await st.get('cfg/prova'), 1);
});

test('la funzione /api/rete: senza magazzino risponde 503 con la spiegazione; i nomi delle variabili di Vercel e di Upstash valgono entrambi', async () => {
  assert.equal(datiRedis({}), null);
  assert.deepEqual(datiRedis({ KV_REST_API_URL: 'https://a/', KV_REST_API_TOKEN: 't' }), { tipo: 'rest', url: 'https://a', token: 't' });
  assert.deepEqual(datiRedis({ UPSTASH_REDIS_REST_URL: 'https://b', UPSTASH_REDIS_REST_TOKEN: 'u' }), { tipo: 'rest', url: 'https://b', token: 'u' });
  // prefisso scelto nel pannello di Vercel
  assert.deepEqual(datiRedis({ STORAGE_KV_REST_API_URL: 'https://c', STORAGE_KV_REST_API_TOKEN: 'v' }), { tipo: 'rest', url: 'https://c', token: 'v' });
  assert.deepEqual(datiRedis({ FILE360_REST_API_URL: 'https://d', FILE360_REST_API_TOKEN: 'w' }), { tipo: 'rest', url: 'https://d', token: 'w' });
  // Redis classico (solo l'indirizzo redis://)
  assert.deepEqual(datiRedis({ REDIS_URL: 'rediss://default:x@h:6380' }), { tipo: 'tcp', url: 'rediss://default:x@h:6380' });
  assert.deepEqual(datiRedis({ KV_URL: 'redis://h:6379', KV_REST_API_URL: 'https://e', KV_REST_API_TOKEN: 'z' }), { tipo: 'rest', url: 'https://e', token: 'z' }, 'REST preferito');
  // il token di sola lettura da solo non basta; i nomi (non i valori) aiutano a capire cosa manca
  assert.equal(datiRedis({ KV_REST_API_URL: 'https://a', KV_REST_API_READ_ONLY_TOKEN: 'r' }), null);
  assert.deepEqual(nomiRedis({ KV_REST_API_URL: 'x', PATH: '/bin', KV_REST_API_READ_ONLY_TOKEN: 'r' }), ['KV_REST_API_READ_ONLY_TOKEN', 'KV_REST_API_URL']);
  const prima = { ...process.env }; for (const k of Object.keys(process.env)) if (/REDIS|UPSTASH|(^|_)KV_|REST_API/.test(k)) delete process.env[k];
  const { GET } = await import('../api/rete.mjs');
  const r = await GET(new Request('https://file360.vercel.app/api/rete'));
  assert.equal(r.status, 503); assert.match((await r.json()).errore, /Upstash/);
  Object.assign(process.env, prima);
});

// un Redis finto che parla RESP su TCP (con AUTH): per il client del Redis classico
function redisFinto() {
  const M = new Map();
  const srv = net.createServer(sock => {
    let buf = Buffer.alloc(0), auth = false;
    const bulk = v => v == null ? '$-1\r\n' : `$${Buffer.byteLength(v)}\r\n${v}\r\n`;
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        const t = buf.toString('utf8'); if (!t.startsWith('*')) return;
        const righe = t.split('\r\n'), n = Number(righe[0].slice(1)); if (righe.length < 1 + 2 * n + 1) return;
        const a = []; for (let i = 0; i < n; i++) a.push(righe[2 + 2 * i]);
        const usati = righe.slice(0, 1 + 2 * n).join('\r\n').length + 2; buf = Buffer.from(t.slice(usati));
        const [c, ...x] = a; let out;
        if (c === 'AUTH') { auth = x[x.length - 1] === 'segreto'; out = auth ? '+OK\r\n' : '-WRONGPASS\r\n'; }
        else if (!auth) out = '-NOAUTH\r\n';
        else if (c === 'GET') out = bulk(M.get(x[0]));
        else if (c === 'SET') { if (x[2] === 'NX' && M.has(x[0])) out = '$-1\r\n'; else { M.set(x[0], x[1]); out = '+OK\r\n'; } }
        else if (c === 'DEL') out = `:${x.reduce((k, y) => k + (M.delete(y) ? 1 : 0), 0)}\r\n`;
        else if (c === 'MGET') out = `*${x.length}\r\n` + x.map(y => bulk(M.get(y))).join('');
        else if (c === 'SCAN') { const p = x[2].slice(0, -1).replace(/\\(.)/g, '$1'), L = [...M.keys()].filter(k => k.startsWith(p)); out = `*2\r\n${bulk('0')}*${L.length}\r\n` + L.map(bulk).join(''); }
        else out = '-ERR\r\n';
        sock.write(out);
      }
    });
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok({ srv, M, porta: srv.address().port })));
}

test('Redis classico (redis://, RESP con AUTH): messaggi, chiave VAPID e uscita come su Upstash', async () => {
  const { srv, M, porta } = await redisFinto();
  try {
    const nuovo = () => magazzinoTcp(`redis://default:segreto@127.0.0.1:${porta}`);
    const giro = async (fn) => { const st = nuovo(); try { return await fn(crea({ store: st })); } finally { st.chiudi(); } };
    const A = await dispositivo(), B = await dispositivo();
    const post = c => srv2 => srv2({ metodo: 'POST', corpo: JSON.stringify(c), host: 'x' });
    assert.equal((await giro(post(await firmata(A, 'ciao', { pk: A.pk, card: 'a', push: null }, 'a|')))).stato, 200);
    assert.equal((await giro(post(await firmata(B, 'ciao', { pk: B.pk, card: 'b', push: null }, 'b|')))).dati.membri.length, 2);
    assert.equal((await giro(post(await firmata(A, 'manda', { a: B.d, msg: 'òfferta €', sveglia: false }, 'òfferta €')))).stato, 200);
    const p = await giro(post(await firmata(B, 'ciao', { pk: B.pk, card: 'b', push: null }, 'b|')));
    assert.equal(p.dati.posta[0].msg, 'òfferta €', 'accenti e simboli arrivano intatti');
    const v1 = await giro(s => s({ metodo: 'GET', corpo: '', host: 'x' })), v2 = await giro(s => s({ metodo: 'GET', corpo: '', host: 'x' }));
    assert.ok(v1.dati.vapid && v1.dati.vapid === v2.dati.vapid);
    await giro(post(await firmata(A, 'esci', {}, '')));
    assert.ok([...M.keys()].every(k => !k.includes(A.d)));
    // password sbagliata: errore chiaro, nessun blocco
    const st = magazzinoTcp(`redis://default:no@127.0.0.1:${porta}`);
    await assert.rejects(() => st.get('x'), /WRONGPASS/); st.chiudi();
  } finally { srv.close(); }
});
