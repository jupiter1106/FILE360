// Prove del servizio di appuntamento della rete dello studio (netlify/rete-core.mjs), con un magazzino in memoria.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crea, magazzinoMemoria, idDispositivo, daFirmare, b64u, unb64u, LIMITI } from '../netlify/rete-core.mjs';

const subtle = globalThis.crypto.subtle, enc = new TextEncoder();
async function dispositivo() {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const raw = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
  return { kp, pk: b64u(raw), d: await idDispositivo(raw) };
}
const G = b64u(crypto.getRandomValues(new Uint8Array(16))).slice(0, 22);
async function firmata(dev, op, extra = {}, dati = '', ts = Date.now()) {
  const c = { op, g: G, d: dev.d, ts, ...extra };
  const s = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, dev.kp.privateKey, enc.encode(await daFirmare({ op, g: G, d: dev.d, ts, a: extra.a || '', dati })));
  return { ...c, sig: b64u(new Uint8Array(s)) };
}
const chiama = async (srv, c) => srv({ metodo: 'POST', corpo: JSON.stringify(c), host: 'esempio.netlify.app' });
const ciao = async (srv, dev, card = 'scheda-cifrata', push = null) => chiama(srv, await firmata(dev, 'ciao', { pk: dev.pk, card, push }, card + '|' + (push || '')));
const manda = async (srv, dev, a, msg, sveglia = false) => chiama(srv, await firmata(dev, 'manda', { a, msg, sveglia }, msg));

test('due computer si vedono, si scambiano un messaggio che arriva una volta sola', async () => {
  const srv = crea({ store: magazzinoMemoria() }), A = await dispositivo(), B = await dispositivo();
  assert.equal((await ciao(srv, A)).stato, 200);
  const r = await ciao(srv, B, 'scheda-B');
  assert.deepEqual(r.dati.membri.map(m => m.d).sort(), [A.d, B.d].sort());
  assert.equal((await manda(srv, A, B.d, 'offerta-cifrata')).stato, 200);
  const p1 = await ciao(srv, B, 'scheda-B');
  assert.equal(p1.dati.posta.length, 1); assert.equal(p1.dati.posta[0].da, A.d); assert.equal(p1.dati.posta[0].msg, 'offerta-cifrata');
  assert.equal((await ciao(srv, B, 'scheda-B')).dati.posta.length, 0, 'la posta letta non torna');
});

test('nessuno parla a nome di un altro: firma sbagliata, chiave altrui, richiesta vecchia', async () => {
  const srv = crea({ store: magazzinoMemoria() }), A = await dispositivo(), B = await dispositivo(), C = await dispositivo();
  await ciao(srv, A); await ciao(srv, B);
  const finto = await firmata(C, 'manda', { a: B.d, msg: 'x' }, 'x'); finto.d = A.d;   // C firma ma dice di essere A
  assert.equal((await chiama(srv, finto)).stato, 401);
  const rubata = await firmata(C, 'ciao', { pk: A.pk, card: 'c', push: null }, 'c|'); rubata.d = A.d;   // scheda di A riscritta da C
  assert.equal((await chiama(srv, rubata)).stato, 401);
  assert.equal((await chiama(srv, await firmata(A, 'manda', { a: B.d, msg: 'x' }, 'x', Date.now() - LIMITI.finestra - 1000))).stato, 401);
  const alterata = await firmata(A, 'manda', { a: B.d, msg: 'originale' }, 'originale'); alterata.msg = 'cambiato';
  assert.equal((await chiama(srv, alterata)).stato, 401);
  assert.equal((await manda(srv, C, B.d, 'x')).stato, 404, 'chi non è registrato non scrive');
  const fuori = await firmata(A, 'esci', { a: B.d }); fuori.g = b64u(new Uint8Array(16)).slice(0, 22);
  assert.ok([401, 404].includes((await chiama(srv, fuori)).stato), 'la firma vale per un solo studio');
});

test('limiti: dimensioni, posta piena, indirizzi di notifica solo dei browser, operazioni sconosciute', async () => {
  const srv = crea({ store: magazzinoMemoria() }), A = await dispositivo(), B = await dispositivo();
  await ciao(srv, A); await ciao(srv, B);
  assert.equal((await manda(srv, A, B.d, 'x'.repeat(LIMITI.messaggio + 1))).stato, 400);
  assert.equal((await ciao(srv, A, 'c', 'http://169.254.169.254/latest/meta-data')).stato, 400);
  assert.equal((await ciao(srv, A, 'c', 'https://interno.studio.local/x')).stato, 400);
  assert.equal((await chiama(srv, { op: 'constructor' })).stato, 400);
  assert.equal((await srv({ metodo: 'POST', corpo: 'x'.repeat(LIMITI.corpo + 1) })).stato, 413);
  for (let i = 0; i < LIMITI.posta; i++) await manda(srv, A, B.d, 'm' + i);
  assert.equal((await manda(srv, A, B.d, 'troppi')).stato, 429);
  assert.equal((await ciao(srv, B)).dati.posta.length, LIMITI.posta);
});

test('la posta non ritirata scade; chi esce sparisce con la sua posta', async () => {
  let t = Date.now(); const store = magazzinoMemoria(), srv = crea({ store, ora: () => t }), A = await dispositivo(), B = await dispositivo();
  await ciao(srv, A); await ciao(srv, B);
  await manda(srv, A, B.d, 'vecchio');
  t += LIMITI.scadenzaPosta + 1000;
  const r = await chiama(srv, await firmata(B, 'ciao', { pk: B.pk, card: 'c', push: null }, 'c|', t));
  assert.equal(r.dati.posta.length, 0);
  await manda(srv, A, B.d, 'per B');   // ora reale: ts dentro la finestra rispetto a t? usa la stessa ora
  const e = await chiama(srv, await firmata(B, 'esci', {}, '', t));
  assert.equal(e.stato, 200);
  assert.equal([...store._M.keys()].filter(k => k.includes(B.d)).length, 0);
});

test('la sveglia: un POST vuoto con firma VAPID valida, solo verso il servizio di notifica; abbonamento scaduto tolto', async () => {
  const chiamate = []; let risposta = 201;
  const srv = crea({ store: magazzinoMemoria(), invia: async (u, o) => { chiamate.push({ u, o }); return { status: risposta, ok: risposta < 300 }; } });
  const A = await dispositivo(), B = await dispositivo();
  const ep = 'https://fcm.googleapis.com/fcm/send/abc123';
  await ciao(srv, A); await ciao(srv, B, 'c', ep);
  const pub = (await srv({ metodo: 'GET' })).dati.vapid;
  const r = await manda(srv, A, B.d, 'offerta', true);
  assert.equal(r.dati.push, 'ok'); assert.equal(chiamate.length, 1); assert.equal(chiamate[0].u, ep);
  const h = chiamate[0].o.headers; assert.equal(h['Content-Length'], '0'); assert.ok(!chiamate[0].o.body, 'la sveglia non porta contenuti');
  const [, jwt, k] = h.Authorization.match(/^vapid t=([^,]+), k=(.+)$/); assert.equal(k, pub);
  const [hh, pp, ss] = jwt.split('.');
  const key = await subtle.importKey('raw', unb64u(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64u(ss), enc.encode(hh + '.' + pp)), 'firma VAPID');
  const claims = JSON.parse(Buffer.from(unb64u(pp)).toString()); assert.equal(claims.aud, 'https://fcm.googleapis.com'); assert.match(claims.sub, /^https:\/\//);
  assert.equal((await srv({ metodo: 'GET' })).dati.vapid, pub, 'la chiave VAPID resta la stessa');
  risposta = 410; assert.equal((await manda(srv, A, B.d, 'offerta', true)).dati.push, 'scaduto');
  assert.equal((await manda(srv, A, B.d, 'offerta', true)).dati.push, 'no', 'abbonamento scaduto tolto');
});
