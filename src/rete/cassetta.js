import {
  ID,
  S,
  ST,
  aadMsg,
  arrivati,
  attivo,
  b64u,
  chiama,
  cifra,
  dec,
  decifra,
  enc,
  evento,
  hex,
  idSess,
  membri,
  mioNome,
  normale,
  salva,
  sha,
  statoDi,
  tieni,
  unb64u,
} from '../rete.js';
import { avvisa } from './avvisi.js';
import { MEM, STORIA, TESTO_MAX, chiave, gruppo, nomeArrivato, nomeGruppo, registra, riceviCompito, salvaPresto, segna, storia } from './chat.js';
/* Rete dello studio: la cassetta (messaggi per chi ha file360 chiuso) e il ritiro */
/* ---------- cassetta dello studio: per chi ha file360 chiuso ----------
     Se il sito ha lo spazio (Vercel Blob), un messaggio o un file per un computer spento non aspetta sul computer di
     chi manda: va nella cassetta, cifrato con la chiave dello studio e firmato, e chi manda può spegnere. Il computer
     che lo riceve, appena apre una qualsiasi pagina di file360, lo ritira da solo (file in Download o nella cartella
     scelta), lo cancella dalla cassetta e manda la ricevuta («consegnato»). Dura al massimo 7 giorni; sopra i 40 MB
     resta la coda sul computer di chi manda. */
const apiC = () => window.FILE360_CASSETTA_API || (/^https?:$/.test(location.protocol) ? location.origin + '/api/cassetta/' : null);

export const MAX_C = 40e6,
  PEZZO_C = 3.5 * 1024 * 1024;

export let cassettaSi = null,
  cassettaT = 0,
  ritiroOra = false,
  ritiroAncora = false,
  ultimoRitiro = 0;

export async function cassettaAttiva() {
  if (!apiC() || !ST) return false;
  if (cassettaSi != null && Date.now() - cassettaT < 10 * 60e3) return cassettaSi;
  try {
    const r = await fetch(apiC() + '?op=stato', { cache: 'no-store' });
    cassettaSi = r.ok && (await r.json()).attivo === true;
  } catch {
    cassettaSi = false;
  }
  cassettaT = Date.now();
  return cassettaSi;
}

const unisciB = parti => {
  const o = new Uint8Array(parti.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of parti) {
    o.set(x, i);
    i += x.length;
  }
  return o;
};

async function cifraB(u8, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return unisciB([iv, new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, ST.key, u8))]);
}

async function decifraB(u8, aad) {
  return new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12), additionalData: enc.encode(aad) }, ST.key, u8.subarray(12)));
}

async function firmaCon(testo) {
  return b64u(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, ID.kp.privateKey, enc.encode(testo))));
}

async function firmaOk(pk, testo, sig) {
  try {
    const k = await S.importKey('raw', unb64u(pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64u(sig), enc.encode(testo));
  } catch {
    return false;
  }
}

const qC = o => new URLSearchParams({ g: ST.g, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) });

async function postC(o, corpo) {
  for (let tent = 0; ; tent++) {
    try {
      const r = await fetch(apiC() + '?' + qC(o), { method: 'POST', body: corpo, headers: { 'content-type': 'application/octet-stream' } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.errore || 'cassetta ' + r.status), { stato: r.status });
      return j;
    } catch (e) {
      if (tent >= 2 || (e.stato && e.stato < 500)) throw e;
      await new Promise(r => setTimeout(r, 700 * (tent + 1)));
    }
  }
}

/* ---------- computer «lontani»: acceso, ma su un'altra rete (telefono in 4G/5G, fuori ufficio) ----------
     Il collegamento diretto non si apre: il file passa dalla cassetta (cifrato, come per chi è spento) e chi lo
     riceve viene avvisato di ritirarlo subito. Per 10 minuti con quel computer si usa direttamente la cassetta. */
const lontani = new Map();
export const lontano = d => (lontani.get(d) || 0) > Date.now();
export const segnaLontano = (d, si = true) => (si ? lontani.set(d, Date.now() + 10 * 60e3) : lontani.delete(d));

export async function viaCassetta(d, opz) {
  await deposita(d, opz);
  // chi riceve è acceso (o lo sembra spento perché è lento a rispondere): un messaggio breve, cifrato, dal servizio di
  // appuntamento gli dice di ritirare adesso. Senza, un computer acceso guarderebbe la cassetta solo ogni ora
  try {
    const msg = await cifra({ k: 'ritira' }, aadMsg(ID.d, d));
    await chiama('manda', { a: d, msg, sveglia: true }, msg);
  } catch {}
}

export async function deposita(d, { id, g = null, testo = '', files = [], ricevuta = null, cp = null }) {
  files = [...files].filter(f => f && f.size != null);
  const size = files.reduce((a, f) => a + f.size, 0);
  if (size > MAX_C) throw Object.assign(new Error('troppo grande per la cassetta'), { stato: 413 });
  const descr = [];
  let n = 0;
  for (const f of files) {
    const b = new Uint8Array(await f.arrayBuffer()),
      parti = [];
    for (let i = 0; i < b.length || (i === 0 && !b.length); i += PEZZO_C) {
      await postC({ op: 'parte', a: d, id, n }, await cifraB(b.subarray(i, i + PEZZO_C), `cassetta|${ST.g}|${d}|${id}|${n}`));
      parti.push(n++);
      if (!b.length) break;
    }
    descr.push({ n: f.name, size: f.size, tipo: f.type || '', parti });
  }
  const r = b64u(crypto.getRandomValues(new Uint8Array(24))),
    h = hex(await sha(r));
  const c = await cifra(
    {
      k: 'cassetta',
      id,
      g: ricevuta ? undefined : gruppo(g, d),
      gn: ricevuta ? undefined : nomeGruppo(chiave(g, d)) || undefined,
      testo: String(testo || '').slice(0, TESTO_MAX),
      files: descr,
      nome: await mioNome(),
      t: Date.now(),
      r,
      ricevuta: ricevuta || undefined,
      cp: cp || undefined,
    },
    `cassetta|${ST.g}|${ID.d}|${d}|${id}`,
  );
  const s = await firmaCon(`file360-cassetta|${ST.g}|${ID.d}|${d}|${id}|${hex(await sha(c))}`);
  await postC({ op: 'chiudi', a: d, da: ID.d, id, parti: n, size, h }, enc.encode(JSON.stringify({ c, s, pk: ID.pk })));
  if (!ricevuta && !cp) segna(id, d, 'in cassetta');
}

// ritiro: all'avvio, quando la pagina torna visibile dopo un po', e ogni ora (una sola lettura semplice ogni volta)
export async function ritira() {
  if (ritiroOra) {
    ritiroAncora = true;
    return;
  }
  if (!ST || !attivo || !(await cassettaAttiva())) return;
  ritiroOra = true;
  ultimoRitiro = Date.now();
  try {
    await storia();
    const r = await fetch(apiC() + '?' + qC({ op: 'elenco', a: ID.d }), { cache: 'no-store' });
    if (!r.ok) return;
    for (const v of (await r.json()).consegne || []) {
      try {
        await apriConsegna(v);
      } catch (e) {
        console.warn('cassetta:', e?.message);
      }
    }
  } catch {
  } finally {
    ritiroOra = false;
    if (ritiroAncora) {
      ritiroAncora = false;
      setTimeout(ritira, 0);
    }
  }
}

async function apriConsegna(v) {
  const mitt = membri.find(m => m.d === v.da);
  if (!mitt?.pk || b64u(await sha(unb64u(mitt.pk))).slice(0, 22) !== v.da) return; // solo da computer dello studio
  const busta = JSON.parse(dec.decode(unb64u(v.m)));
  if (!(await firmaOk(mitt.pk, `file360-cassetta|${ST.g}|${v.da}|${ID.d}|${v.id}|${hex(await sha(busta.c))}`, busta.s))) return;
  const m0 = await decifra(busta.c, `cassetta|${ST.g}|${v.da}|${ID.d}|${v.id}`);
  if (!m0 || m0.k !== 'cassetta' || m0.id !== v.id) return;
  const m = normale(m0);
  const via = () => fetch(apiC() + '?' + qC({ op: 'ritira', a: ID.d, id: v.id, r: m.r }), { method: 'POST' });
  if (m.ricevuta) {
    segna(String(m.ricevuta).slice(0, 24), v.da, 'consegnato');
    await via();
    return;
  }
  if (m.cp) {
    if (!(await riceviCompito(m.id, m.cp, v.da, mitt.nome || m.nome))) return; // non salvato: resta nella cassetta
    await via();
    const ok = await cifra({ k: 'ok', id: m.id }, aadMsg(ID.d, v.da));
    chiama('manda', { a: v.da, msg: ok }, ok).catch(() => {}); // se chi l'ha dato è spento lo rimanderà: qui si riconosce e si conferma
    return;
  }
  const g = chiave(m.g, v.da);
  nomeArrivato(g, m.gn);
  const prima = STORIA.find(x => x.id === m.id);
  const mancano = prima && prima.dir === 'in' && (prima.files || []).some(f => f.stato !== 'arrivato');
  if (!prima || mancano) {
    const files = [];
    for (const f of m.files || []) {
      const parti = [];
      for (const n of f.parti) {
        const b = await fetch(apiC() + '?' + qC({ op: 'pezzo', a: ID.d, id: v.id, n }), { cache: 'no-store' });
        if (!b.ok) throw new Error('pezzo mancante');
        parti.push(await decifraB(new Uint8Array(await b.arrayBuffer()), `cassetta|${ST.g}|${ID.d}|${v.id}|${n}`));
      }
      files.push(new File(parti, String(f.n).slice(0, 200), { type: f.tipo || '' }));
    }
    const nome = mitt.nome || m.nome || 'Un collega';
    registra({
      id: m.id,
      g,
      dir: 'in',
      da: v.da,
      nome,
      t: prima?.t || Math.min(Date.now(), +m.t || Date.now()),
      testo: String(m.testo || '').slice(0, TESTO_MAX),
      files: files.map(f => ({ nome: f.name, size: f.size, stato: 'arrivato' })),
      stato: files.length ? 'arrivato' : undefined,
      letto: prima ? !!prima.letto : false,
      cassetta: true,
    });
    for (const f of files) {
      const x = { nome: f.name, size: f.size, tipo: f.type, file: f, stato: 'arrivato' };
      MEM.set(m.id + '|' + f.name, x);
      arrivati.unshift({ x, da: nome, t: Date.now() });
      await tieni(m.id, x);
      await salva(x, nome);
      evento('arrivo', x);
    }
    if (!prima) evento('messaggio', { id: m.id, da: v.da, nome, testo: m.testo, g });
    await salvaPresto(); // non salvato: resta nella cassetta, e si riprova
    if (!prima) avvisa(nome, m.testo || (files.length === 1 ? '📎 ' + files[0].name : files.length ? `📎 ${files.length} file` : ''), g);
  }
  await via();
  // la ricevuta: subito se chi ha mandato è acceso, altrimenti nella sua cassetta
  if (statoDi(mitt) !== 'spento') {
    const ok = await cifra({ k: 'ok', id: m.id }, aadMsg(ID.d, v.da));
    chiama('manda', { a: v.da, msg: ok }, ok).catch(() => {});
  } else deposita(v.da, { id: idSess(), ricevuta: m.id }).catch(() => {});
}
