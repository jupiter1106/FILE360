import { iconBtn, toast } from '../app/avvio.js';
import { h, ic } from '../app/fondamenta.js';
import { nav } from '../app/navigazione.js';
import { DB, ID, IMP, Rete, evento, idSess, membri, sessioni, statoDi } from '../rete.js';
import { MAX_C, cassettaAttiva, lontano, segnaLontano, viaCassetta } from './cassetta.js';
import { TESTO_MAX, leggi, nomeGruppo, pillola, scrivi, segna, testoA } from './chat.js';
import { manda } from './schermo.js';
/* Rete dello studio: avvisi dei messaggi in qualunque schermata */
/* ---------- avvisi dei messaggi, in qualunque schermata ----------
     Un riquadro in alto a destra per ogni conversazione con messaggi nuovi: chi scrive, il testo, «Rispondi» (si scrive
     lì, senza cambiare pagina) e «Apri la chat». Resta finché non lo chiudi o leggi i messaggi. Un suono breve (si spegne
     nelle impostazioni) e, con file360 in un'altra scheda, l'avviso del computer. Nessun avviso solo se stai già guardando
     quella conversazione. */
let suonoCtx = null;

function suono() {
  if (IMP.suono === false) return;
  try {
    suonoCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const t = suonoCtx.currentTime,
      g = suonoCtx.createGain();
    g.connect(suonoCtx.destination);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    for (const [f, d] of [
      [880, 0],
      [1320, 0.11],
    ]) {
      const o = suonoCtx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(g);
      o.start(t + d);
      o.stop(t + d + 0.3);
    }
  } catch {}
}

async function avvisoSistema(nome, testo, g) {
  const titolo = g === '*' ? `${nome} · Tutto lo studio` : nomeGruppo(g) ? `${nome} · ${nomeGruppo(g)}` : nome;
  const opz = {
    body: String(testo || '').slice(0, 180),
    tag: 'f360-msg-' + g,
    renotify: true,
    requireInteraction: true,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { g, url: '/passa-file/' },
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(titolo, opz);
      return;
    }
  } catch {}
  try {
    const n = new Notification(titolo, opz);
    n.onclick = () => {
      window.focus();
      Rete.apriConv = g;
      if (typeof nav === 'function') nav('passa');
      n.close();
    };
  } catch {}
}

// letta la conversazione, il suo avviso del sistema sparisce (non resta lì inutilmente)
async function togliAvvisoSistema(g) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    for (const n of (await reg?.getNotifications({ tag: 'f360-msg-' + g })) || []) n.close();
  } catch {}
}

export async function chiediAvvisi() {
  if (!('Notification' in window)) return 'non disponibile';
  if (Notification.permission === 'default')
    try {
      await Notification.requestPermission();
    } catch {}
  return Notification.permission;
}

const avvisiMsg = new Map(); // g → riquadro

export function avvisa(nome, testo, g) {
  setTimeout(pillola, 300);
  const guardo = Rete.convAperta === g && document.visibilityState === 'visible' && document.querySelector('.ch.aperta, .ch');
  if (guardo) return;
  suono();
  // sul computer: basta una scheda di file360 aperta in Chrome, anche dietro altri siti o programmi. L'avviso del sistema
  // resta finché non lo chiudi; cliccandolo si apre la conversazione.
  if ((document.visibilityState !== 'visible' || !document.hasFocus()) && 'Notification' in window && Notification.permission === 'granted')
    avvisoSistema(nome, testo, g);
  if (typeof document === 'undefined' || typeof h !== 'function') return;
  let box = document.getElementById('ch-avvisi');
  if (!box) {
    box = h('div', { id: 'ch-avvisi', class: 'ch-avvisi', 'aria-live': 'polite' });
    document.body.append(box);
  }
  let r = avvisiMsg.get(g);
  const apri = () => {
    chiudi();
    Rete.apriConv = g;
    if (typeof nav === 'function') nav('passa');
  };
  const chiudi = () => {
    r?.el.remove();
    avvisiMsg.delete(g);
  };
  if (!r) {
    const corpo = h('div', { class: 'ch-av-c' }),
      campo = h('input', { class: 'input', maxlength: TESTO_MAX, placeholder: 'Scrivi la risposta e premi Invio', 'aria-label': 'Risposta a ' + nome });
    const risposta = h(
      'div',
      { class: 'ch-av-r', hidden: true },
      campo,
      h('button', { type: 'button', class: 'btn sm primary', 'aria-label': 'Invia la risposta', onclick: () => manda() }, ic('send', 14)),
    );
    const manda = async () => {
      const t = campo.value.trim();
      if (!t) return;
      campo.disabled = true;
      try {
        await scrivi(g === '*' ? '*' : g.split(',').filter(d => d !== ID.d), { testo: t }, g === '*');
        await leggi(g);
        toast('Risposta mandata a ' + nome);
        chiudi();
      } catch (e) {
        campo.disabled = false;
        toast(e.message, 'error');
      }
    };
    campo.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        manda();
      }
      if (e.key === 'Escape') {
        risposta.hidden = true;
      }
    });
    const el = h(
      'div',
      { class: 'ch-nota', role: 'status' },
      h(
        'div',
        { class: 'ch-av-h' },
        h('b', {}),
        iconBtn('x', "Chiudi l'avviso", () => chiudi()),
      ),
      corpo,
      h(
        'div',
        { class: 'ch-av-az' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm primary',
            onclick: () => {
              risposta.hidden = false;
              campo.focus();
            },
          },
          ic('send', 14),
          'Rispondi',
        ),
        h('button', { type: 'button', class: 'btn sm', onclick: apri }, 'Apri la chat'),
      ),
      risposta,
      'Notification' in window && Notification.permission === 'default'
        ? h(
            'button',
            {
              type: 'button',
              class: 'linkish small ch-av-perm',
              onclick: async e => {
                e.target.remove();
                try {
                  await Notification.requestPermission();
                } catch {}
              },
            },
            "Avvisami anche quando file360 è in un'altra scheda",
          )
        : null,
    );
    r = { el, corpo, testi: [] };
    avvisiMsg.set(g, r);
    box.prepend(el);
    while (box.children.length > 3) {
      const ult = box.lastElementChild;
      for (const [k, v] of avvisiMsg) if (v.el === ult) avvisiMsg.delete(k);
      ult.remove();
    }
  }
  r.testi.push(
    String(testo || '')
      .replace(/\s+/g, ' ')
      .slice(0, 140),
  );
  r.testi = r.testi.slice(-3);
  r.el.querySelector('.ch-av-h b').textContent = g === '*' ? `${nome} · Tutto lo studio` : nomeGruppo(g) ? `${nome} · ${nomeGruppo(g)}` : nome;
  r.corpo.replaceChildren(...r.testi.map(t => h('p', {}, t)));
  r.el.classList.remove('nuovo');
  void r.el.offsetWidth;
  r.el.classList.add('nuovo');
}

// letti i messaggi di una conversazione (aprendola), il suo avviso sparisce
export const togliAvviso = g => {
  avvisiMsg.get(g)?.el.remove();
  avvisiMsg.delete(g);
  togliAvvisoSistema(g);
};

/* ---------- coda: file per un computer spento, partono quando torna ---------- */
// le code (messaggi e compiti per chi non risponde) si cambiano solo così: leggi, cambia, scrivi in un passo unico, uno
// alla volta (DB.cambia: anche con più finestre aperte). Prima un messaggio messo in coda mentre la coda si svuotava poteva
// essere cancellato dalla copia vecchia. Se f dà lo stesso elenco non si scrive nulla.
let codaP = Promise.resolve();

export const muta = (k, f) => (codaP = codaP.catch(() => {}).then(() => DB.cambia(k, L => f(L || []))));

export async function inCoda(d, files, opz = {}) {
  const x = { id: idSess(), d, files: [...(files || [])], t: Date.now(), mid: opz.id || null, g: opz.g || null, testo: opz.testo || '' };
  await muta('coda', L => (x.mid && L.some(y => y.mid === x.mid && y.d === d) ? L : [...L, x]));
  if (opz.id) segna(opz.id, d, 'in coda');
  evento('coda');
}

let inCodaOra = false;

export async function coda() {
  if (inCodaOra) return;
  inCodaOra = true;
  try {
    // chi non è (ancora) nell'elenco non fa perdere il messaggio: dopo una ricarica i computer compaiono un po' alla volta
    const vivo = x => Date.now() - x.t < 48 * 3600e3;
    const L = (await muta('coda', L => (L.every(vivo) ? L : L.filter(vivo)))).slice();
    const togli = x => muta('coda', L => L.filter(y => y.id !== x.id));
    // i messaggi di solo testo per chi è di nuovo acceso partono a gruppi (l'ordine lo rimette chi riceve, con l'ora di
    // chi ha scritto): 50 messaggi rimasti in coda arrivano in pochi secondi invece che uno ogni due
    const acceso = x => {
      const m = membri.find(y => y.d === x.d);
      return m && statoDi(m) === 'acceso';
    };
    const testi = L.filter(x => !x.files?.length && x.mid && acceso(x));
    for (let i = 0; i < testi.length; i += 8)
      await Promise.all(
        testi.slice(i, i + 8).map(async x => {
          await togli(x);
          const st = await testoA(x.d, x.mid, x.g, x.testo);
          if (st !== 'consegnato') {
            await muta('coda', L => (L.some(y => y.id === x.id) ? L : [...L, x]));
            segna(x.mid, x.d, 'in coda');
          }
        }),
      );
    if (testi.length) evento('coda');
    for (const x of L) {
      if (testi.includes(x)) continue;
      const m = membri.find(y => y.d === x.d);
      const via = m && x.mid && lontano(x.d) && x.files?.length;
      if (
        m &&
        (via || (statoDi(m) === 'spento' && Date.now() - x.t > 60e3)) &&
        x.mid &&
        (x.files || []).reduce((a, f) => a + f.size, 0) <= MAX_C &&
        (await cassettaAttiva())
      ) {
        try {
          await viaCassetta(x.d, { id: x.mid, g: x.g, testo: x.testo, files: x.files });
          await togli(x);
          evento('coda');
          continue;
        } catch {}
      }
      if (!m || statoDi(m) !== 'acceso' || [...sessioni.values()].some(z => z.d === x.d && ['chiamo', 'attesa', 'collego', 'invio'].includes(z.stato)))
        continue;
      await togli(x);
      evento('coda');
      const r = x.files?.length
        ? await manda(x.d, x.files, { id: x.mid || undefined, g: x.g, testo: x.testo })
        : { stato: await testoA(x.d, x.mid, x.g, x.testo) };
      if (r.stato === 'irraggiungibile') segnaLontano(x.d);
      if (!['consegnato', 'invio', 'rifiutato'].includes(r.stato)) {
        await muta('coda', L => (L.some(y => y.id === x.id) ? L : [...L, x]));
        if (x.mid) segna(x.mid, x.d, 'in coda');
      }
    }
    evento('coda');
  } finally {
    inCodaOra = false;
  }
}
