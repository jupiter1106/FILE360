import { Passa } from '../passa.js';
import {
  ID,
  aadMsg,
  adesso,
  aperto,
  attese,
  canale,
  chiama,
  cifra,
  colPonte,
  evento,
  idSess,
  impronta,
  membri,
  mioNome,
  nuovoPc,
  prossimo,
  raccogli,
  ritmo,
  sessioni,
} from '../rete.js';
import { STORIA, TESTO_MAX, chiave, gruppo, nomeGruppo, oraNuova, registra, segna, storia } from './chat.js';
/* Rete dello studio: «Mostra lo schermo» e «Chiedimi lo schermo» */
/* ---------- «Mostra lo schermo»: assistenza tra colleghi, tutto nel browser ----------
     Chi condivide sceglie cosa mostrare (una «trasmissione»); ogni collega che guarda ha il suo collegamento diretto (WebRTC,
     solo la rete dello studio, cifrato): niente server in mezzo, niente registrazioni, niente audio. Gli inviti passano dalla posta cifrata
     della rete e restano validi finché la trasmissione è attiva: chi arriva dopo, o perde il collegamento, chiede un
     collegamento nuovo («schermo-chiedi») e lo riceve da solo. Un canale dati porta i segni di chi guarda (puntatore,
     cerchio, freccia, penna, commento) e la pausa di chi condivide. */
export const schermi = new Map(); // s → collegamento { s, tid, dir: 'out'|'in', d, nome, pc, dc, stream, audio, stato }

export const trasmissioni = new Map(); // tid → { tid, stream, g, dests, pausa }   (chi condivide)

export const inviti = new Map(); // tid → { tid, da, nome, g, s, sdp, t, chiesto }  (chi guarda)

export const richiesteSchermo = new Map(); // da → { da, nome, g, t }  colleghi che chiedono di vedere il mio schermo

const chiestoA = new Map(); // d → t: ho chiesto io di vedere lo schermo di d (la sua offerta si accetta da sola)

const canaleSchermo = pc => pc.createDataChannel('schermo', { negotiated: true, id: 1, ordered: true });

// durante il collegamento di uno schermo la posta si controlla spesso (mezzo secondo) per 30 secondi: risposta immediata
const svelto = () => {
  ritmo.rapido = Date.now() + 30e3;
  prossimo();
};

const mandaA = async (d, v) => {
  const msg = await cifra(v, aadMsg(ID.d, d));
  const r = await chiama('manda', { a: d, msg, sveglia: true }, msg);
  if (/^schermo|^risposta/.test(v.k)) svelto();
  return r;
};

const segnoA = (x, v) => {
  try {
    if (x?.dc?.readyState === 'open') x.dc.send(JSON.stringify(v));
  } catch {}
};

function chiudiCollegamento(x, perche, risposta = false) {
  if (!x || x.stato === 'finito') return;
  x.stato = 'finito';
  x.perche = perche;
  // «fine» a chi guarda vuol dire «non mostro più»: non si manda quando il collegamento lascia il posto a uno nuovo, né in
  // risposta al «fine» dell'altro (gli cancellava l'invito, e da «Guarda» non si rientrava più)
  if (perche !== 'sostituito' && !risposta) segnoA(x, { k: 'fine' });
  try {
    x.pc?.close();
  } catch {}
  if (schermi.get(x.s) === x) schermi.delete(x.s);
  evento('schermo', x);
}

// chi condivide
export function fineTrasmissione(tid, perche = 'fermato') {
  const tx = trasmissioni.get(tid);
  if (!tx) return;
  trasmissioni.delete(tid);
  for (const x of [...schermi.values()]) if (x.tid === tid) chiudiCollegamento(x, perche);
  tx.stream.getTracks().forEach(t => t.stop());
  for (const d of tx.dests) mandaA(d, { k: 'schermo-fine', tid }).catch(() => {}); // le schede «sta mostrando lo schermo» spariscono
  evento('trasmissione', { ...tx, finita: true });
}

export async function mostraSchermo(dests, stream, opz = {}) {
  if (!stream?.getVideoTracks().length) throw new Error('Nessuno schermo scelto');
  const tid = idSess(),
    tx = { tid, stream, g: opz.g, dests: [...dests], pausa: false, t0: Date.now() };
  trasmissioni.set(tid, tx);
  const v = stream.getVideoTracks()[0];
  try {
    v.contentHint = 'detail';
  } catch {} // uno schermo si legge: prima la nitidezza (il testo), poi la fluidità
  v.addEventListener('ended', () => fineTrasmissione(tid, 'fermato')); // «Interrompi condivisione» del browser
  evento('trasmissione', tx);
  for (const d of dests) offri(tx, d).catch(() => {});
  return tx;
}

// nome: c'è quando il collega ha appena chiesto lui di (ri)collegarsi. Se in quell'istante manca dall'elenco dei presenti gli si
// risponde lo stesso, altrimenti resterebbe ad aspettare fino alla scadenza dell'invito
async function offri(tx, d, auto = false, nome = '') {
  const m = membri.find(x => x.d === d) || (nome && { nome });
  if (!m || !trasmissioni.has(tx.tid)) return null;
  for (const y of [...schermi.values()]) if (y.tid === tx.tid && y.d === d) chiudiCollegamento(y, 'sostituito');
  const s = idSess(),
    x = { s, tid: tx.tid, dir: 'out', d, nome: m.nome, stream: tx.stream, stato: 'invito', t0: Date.now() };
  schermi.set(s, x);
  evento('schermo', x);
  try {
    const pc = (x.pc = nuovoPc()),
      dc = (x.dc = canaleSchermo(pc));
    const invii = tx.stream.getVideoTracks().map(tr => pc.addTrack(tr, tx.stream));
    dc.onopen = () => {
      if (tx.pausa) segnoA(x, { k: 'pausa', v: true });
    };
    dc.onmessage = e => {
      try {
        const v = JSON.parse(e.data);
        if (v.k === 'fine') return chiudiCollegamento(x, 'chiuso', true);
        evento('schermo-segno', { s, d, nome: m.nome, ...v });
      } catch {}
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected' && x.stato !== 'finito') {
        x.stato = 'in onda';
        evento('schermo', x);
      }
      if (pc.connectionState === 'failed' && x.stato !== 'finito') {
        x.stato = 'perso';
        evento('schermo', x);
      } // chi guarda chiede da solo un collegamento nuovo
    };
    await pc.setLocalDescription(await pc.createOffer());
    await raccogli(pc);
    for (const snd of invii)
      try {
        const q = snd.getParameters();
        q.degradationPreference = 'maintain-resolution';
        if (q.encodings?.[0]) q.encodings[0].maxBitrate = 6e6;
        await snd.setParameters(q);
      } catch {}
    const risposta = new Promise(r => attese.set(s, r));
    await mandaA(d, {
      k: 'schermo',
      s,
      tid: tx.tid,
      sdp: pc.localDescription.sdp,
      nome: await mioNome(),
      g: gruppo(tx.g, d),
      gn: nomeGruppo(chiave(tx.g, d)) || undefined,
      auto: !!auto,
    });
    const r = await risposta;
    attese.delete(s); // l'invito vale finché la trasmissione è attiva
    if (x.stato === 'finito') return x;
    if (r.k === 'no') {
      chiudiCollegamento(x, 'rifiutato');
      // se tutti hanno detto di no, lo schermo si spegne da solo (nessuno resta a guardare una condivisione inutile)
      (tx.rifiuti ||= new Set()).add(d);
      if (tx.dests.every(z => tx.rifiuti.has(z)) && ![...schermi.values()].some(y => y.tid === tx.tid && y.stato !== 'finito'))
        fineTrasmissione(tx.tid, 'rifiutato');
      return x;
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
    if (x.stato === 'invito') {
      x.stato = 'collego';
      evento('schermo', x);
    }
  } catch (e) {
    x.errore = e.message;
    chiudiCollegamento(x, 'errore');
  }
  return x;
}

export function pausaSchermo(tid, v) {
  const tx = trasmissioni.get(tid);
  if (!tx) return;
  tx.pausa = !!v;
  for (const t of tx.stream.getVideoTracks()) t.enabled = !v;
  for (const x of schermi.values()) if (x.tid === tid) segnoA(x, { k: 'pausa', v: !!v });
  evento('trasmissione', tx);
}

// chi guarda
export function posteSchermo(m, da, nome, t) {
  svelto();
  if (m.k === 'schermo-fine' && m.tid === 'richiesta') {
    chiestoA.delete(da);
    evento('schermo-rifiuto', { da, nome });
    return;
  }
  if (m.k === 'schermo-fine') {
    const inv = inviti.get(m.tid);
    if (inv) {
      inviti.delete(m.tid);
      evento('schermo-invito', { ...inv, scaduto: true });
    }
    for (const x of [...schermi.values()]) if (x.tid === m.tid && x.dir === 'in') chiudiCollegamento(x, 'fermato');
    return;
  }
  if (m.k === 'schermo-chiedi') {
    // un collega vuole (ri)collegarsi alla mia trasmissione
    const tx = trasmissioni.get(m.tid);
    if (!tx) return mandaA(da, { k: 'schermo-fine', tid: m.tid }).catch(() => {});
    if (!tx.dests.includes(da)) {
      if (!membri.some(x => x.d === da)) return;
      tx.dests.push(da);
    }
    return offri(tx, da, true, nome);
  }
  if (m.k === 'schermo-richiesta') {
    // un collega chiede di vedere il mio schermo
    richiesteSchermo.set(da, { da, nome, g: m.g, t: Date.now() });
    evento('schermo-richiesta', { da, nome, g: m.g });
    if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted')
      try {
        new Notification(nome, { body: 'Ti chiede di vedere il tuo schermo', tag: 'f360-schermo' });
      } catch {}
    return;
  }
  if (m.k !== 'schermo' || !m.tid) return;
  const prima = inviti.get(m.tid);
  const inv = { tid: m.tid, da, nome, g: m.g, s: m.s, sdp: m.sdp, t: Date.now() };
  inviti.set(m.tid, inv);
  const collegato = [...schermi.values()].find(x => x.tid === m.tid && x.dir === 'in' && x.stato !== 'finito');
  // si accetta da solo: l'ho chiesto io (Guarda, «Chiedimi lo schermo»), oppure è il collegamento nuovo dopo una caduta
  if (prima?.chiesto || collegato || (chiestoA.get(da) && Date.now() - chiestoA.get(da) < 180e3)) {
    chiestoA.delete(da);
    return guardaSchermo(m.tid).catch(() => {});
  }
  if (adesso() - t > 6 * 3600e3) return;
  evento('schermo-invito', inv);
  if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted')
    try {
      new Notification(nome, { body: 'Vuole mostrarti il suo schermo', tag: 'f360-schermo' });
    } catch {}
}

export async function rifiutaSchermo(tid) {
  const inv = inviti.get(tid);
  if (!inv) return;
  inviti.delete(tid);
  evento('schermo-invito', { ...inv, scaduto: true });
  const msg = await cifra({ k: 'no', s: inv.s }, aadMsg(ID.d, inv.da));
  chiama('manda', { a: inv.da, msg }, msg).catch(() => {});
}

export async function guardaSchermo(tid) {
  const inv = inviti.get(tid);
  if (!inv) throw new Error('Non sta più mostrando lo schermo');
  // l'offerta dell'invito vale una volta: già usata (o vecchia) → se ne chiede una nuova, che si accetterà da sola
  if (!inv.sdp || inv.usato) {
    inv.chiesto = Date.now();
    evento('schermo-invito', { ...inv, silenzioso: true });
    await mandaA(inv.da, { k: 'schermo-chiedi', tid });
    setTimeout(() => {
      if (inviti.get(tid) === inv && inv.chiesto) {
        inviti.delete(tid);
        evento('schermo-invito', { ...inv, scaduto: true, perso: true });
      }
    }, 20000);
    return null;
  }
  inv.usato = true;
  inv.chiesto = 0;
  const vecchio = [...schermi.values()].find(x => x.tid === tid && x.dir === 'in' && x.stato !== 'finito');
  const x = vecchio || { s: inv.s, tid, dir: 'in', d: inv.da, nome: inv.nome, stato: 'collego', t0: Date.now(), stream: null, tentativi: 0 };
  if (vecchio) {
    try {
      vecchio.pc?.close();
    } catch {}
    schermi.delete(vecchio.s);
    x.s = inv.s;
    x.stato = 'riconnetto';
  }
  schermi.set(x.s, x);
  evento('schermo', x);
  try {
    const pc = (x.pc = nuovoPc()),
      dc = (x.dc = canaleSchermo(pc));
    dc.onmessage = e => {
      if (x.stato === 'finito' || x.pc !== pc) return; // messaggi rimasti in coda di un collegamento già chiuso
      try {
        const v = JSON.parse(e.data);
        if (v.k === 'fine') {
          inviti.delete(tid);
          return chiudiCollegamento(x, 'fermato', true);
        }
        if (v.k === 'pausa') {
          x.pausa = !!v.v;
          evento('schermo', x);
        }
        if (v.k === 'togli-commento' || v.k === 'pulisci') evento('schermo-segno-in', { s: x.s, ...v });
      } catch {}
    };
    pc.ontrack = e => {
      if (e.track.kind === 'video') {
        x.stream = e.streams[0] || new MediaStream([e.track]);
        evento('schermo', x);
      }
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') {
        x.stato = 'in onda';
        x.tentativi = 0;
        evento('schermo', x);
      }
      if ((st === 'failed' || st === 'disconnected') && x.stato !== 'finito' && x.pc === pc) {
        setTimeout(
          () => {
            if (x.pc !== pc || x.stato === 'finito' || !['failed', 'disconnected'].includes(pc.connectionState)) return;
            // collegamento caduto: se ne chiede uno nuovo (fino a 4 volte), chi guarda resta nella stessa finestra
            if (x.tentativi++ < 4 && inviti.has(tid)) {
              x.stato = 'riconnetto';
              evento('schermo', x);
              const i = inviti.get(tid);
              i.usato = true;
              guardaSchermo(tid).catch(() => {});
            } else chiudiCollegamento(x, 'perso');
          },
          st === 'disconnected' ? 3000 : 0,
        );
      }
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: inv.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await raccogli(pc);
    await mandaA(inv.da, { k: 'risposta', s: inv.s, sdp: pc.localDescription.sdp });
  } catch (e) {
    x.errore = e.message;
    chiudiCollegamento(x, 'errore');
    throw e;
  }
  return x;
}

// «Chiedimi lo schermo»: si chiede a un collega di mostrare il suo; la sua offerta, quando arriva, si accetta da sola
export async function chiediSchermo(d, opz = {}) {
  chiestoA.set(d, Date.now());
  await mandaA(d, { k: 'schermo-richiesta', g: gruppo(opz.g, d), nome: await mioNome() });
}

export function rispostaRichiesta(da, si) {
  const r = richiesteSchermo.get(da);
  richiesteSchermo.delete(da);
  evento('schermo-richiesta', { da, chiusa: true });
  if (!si && r) mandaA(da, { k: 'schermo-fine', tid: 'richiesta' }).catch(() => {});
  return r;
}

export const segnoSchermo = (s, v) => segnoA(schermi.get(s), v);

// chi guarda chiude la finestra: il collega può continuare a mostrare lo schermo, e da «Guarda» si rientra quando si vuole
export function smettiDiGuardare(s) {
  const x = schermi.get(s);
  if (!x) return;
  const inv = inviti.get(x.tid);
  if (inv) {
    inv.usato = true;
    inv.sdp = null;
  }
  chiudiCollegamento(x, 'chiuso');
  evento('schermo-invito', inv ? { ...inv, silenzioso: true } : { tid: x.tid, scaduto: true });
}

export async function manda(d, files, opz = {}) {
  files = [...files].filter(f => f && f.size != null);
  const m = membri.find(x => x.d === d);
  if (!m || !files.length) throw new Error('Computer o file mancanti');
  await storia();
  // ogni invio è anche un messaggio della conversazione (da «Manda a…», dalla coda o dalla chat)
  const mid = opz.id || idSess();
  if (!STORIA.some(x => x.id === mid))
    registra({
      id: mid,
      g: chiave(opz.g, d),
      dir: 'out',
      da: ID.d,
      t: oraNuova(),
      testo: opz.testo || '',
      files: files.map(f => ({ nome: f.name, size: f.size })),
      stati: { [d]: 'invio' },
    });
  const s = idSess(),
    sess = { s, d, nome: m.nome, dir: 'out', stato: 'chiamo', files: files.map(f => ({ nome: f.name, size: f.size })), t0: Date.now(), mid };
  sessioni.set(s, sess);
  evento('sessione', sess);
  let finito;
  sess.finito = new Promise(r => (finito = r)); // com'è andata, a cose fatte
  const fine = (stato, msg) => {
    if (!['attesa', 'collego', 'invio'].includes(stato)) finito(stato);
    sess.stato = stato;
    if (msg) sess.errore = msg;
    segna(mid, d, stato);
    evento('sessione', sess);
    return sess;
  };
  let pc = null;
  try {
    pc = nuovoPc();
    const dc = canale(pc);
    await pc.setLocalDescription(await pc.createOffer());
    await raccogli(pc);
    const risposta = new Promise(r => attese.set(s, r));
    const msg = await cifra(
      {
        k: 'offerta',
        s,
        sdp: pc.localDescription.sdp,
        files: files.map(f => ({ n: f.name, size: f.size })),
        nome: await mioNome(),
        id: mid,
        g: gruppo(opz.g, d),
        gn: nomeGruppo(chiave(opz.g, d)) || undefined,
        testo: (opz.testo || '').slice(0, TESTO_MAX),
      },
      aadMsg(ID.d, d),
    );
    const r = await chiama('manda', { a: d, msg, sveglia: true }, msg);
    sess.push = r.push;
    fine('attesa');
    // col ponte l'offerta arriva solo a chi è collegato in quell'istante: se l'altro ha appena chiuso o ricaricato file360 si
    // perdeva, e si riprovava dopo due minuti. La stessa offerta si rimanda finché non risponde (chi l'ha già la ignora)
    if (colPonte())
      (async () => {
        for (const sec of [4, 6, 10, 20, 30]) {
          await new Promise(ok => setTimeout(ok, sec * 1000));
          if (sess.stato !== 'attesa' || !attese.has(s)) return;
          await chiama('manda', { a: d, msg, sveglia: true }, msg).catch(() => {});
        }
      })();
    ritmo.veloce = Date.now() + 25e3;
    ritmo.lento = Date.now() + 130e3;
    prossimo();
    const ans = await Promise.race([
      risposta,
      new Promise(ok => {
        sess._stop = () => ok({ k: 'stop' });
        attese.set('ok:' + mid + '|' + d, () => ok({ k: 'gia' })); // li aveva già: la conferma di prima si era persa
        setTimeout(() => ok(null), 120e3);
      }),
    ]);
    attese.delete(s);
    attese.delete('ok:' + mid + '|' + d);
    ritmo.veloce = ritmo.lento = 0;
    prossimo();
    if (!ans || ans.k !== 'risposta') pc.close();
    if (!ans) return fine('nessuna risposta');
    if (ans.k === 'gia') return fine('consegnato');
    if (ans.k === 'stop') return fine('annullato');
    if (ans.k === 'no') return fine('rifiutato');
    await pc.setRemoteDescription({ type: 'answer', sdp: ans.sdp });
    const can = new Passa.Canale(pc, dc, {
      io: { nome: await mioNome() },
      altro: m.nome,
      fpMio: impronta(pc.localDescription.sdp),
      fpAltro: impronta(ans.sdp),
    });
    sess.can = can;
    fine('collego');
    const out = new Set();
    can.on((tp, x) => {
      if (tp === 'file' && x.dir === 'out') {
        out.add(x);
        if ([...out].length === files.length && [...out].every(y => ['consegnato', 'diverso', 'annullato', 'errore', 'interrotto'].includes(y.stato))) {
          fine([...out].every(y => y.stato === 'consegnato') ? 'consegnato' : 'errore', [...out].find(y => y.stato !== 'consegnato')?.stato);
          setTimeout(() => can.chiudi(), 800);
        }
      }
      if (tp === 'progresso' || tp === 'file') evento('progresso', sess);
      if (tp === 'chiuso' && !['consegnato', 'errore'].includes(sess.stato)) fine('interrotto');
    });
    can.invia(files);
    if (!(await aperto(can, 20000))) {
      can.chiudi();
      return fine('irraggiungibile', 'I due computer non si raggiungono');
    }
    fine('invio');
    return sess;
  } catch (e) {
    try {
      pc?.close();
    } catch {}
    return fine('errore', e.message);
  }
}

export function annulla(s) {
  const x = sessioni.get(s);
  if (!x) return;
  if (x._stop) x._stop();
  if (x.can) x.can.chiudi();
}
