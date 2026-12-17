import { iconBtn, modal, seg, toast } from './app/avvio.js';
import { aggiungiStile, h, ic } from './app/fondamenta.js';
import { Passa, PassaSessione } from './passa.js';
import { QR } from './pro/qr.js';
import { aggancia, annuncia, ascolta, ascoltaAbbinamenti, chiama } from './telefono/abbinamento.js';
import { RICHIESTE, Raccolta, elabora, inImmagini, inPdf } from './telefono/computer.js';
import { FIRMA_AR, Firma, disegnaTratti } from './telefono/firma.js';
import { Scanner, nitidezza, rileva } from './telefono/scanner.js';
import STILE_DEL_MODULO from './stile/moduli/telefono.css';
aggiungiStile(STILE_DEL_MODULO, 'telefono');
/* =====================================================================
   Dal telefono: il telefono come scanner, fotocamera e (F2) penna del computer.
   - Il computer chiede («Scansiona col telefono» in ogni riquadro dei file): mostra il QR di Invia file e avvisa i
     telefoni abbinati che hanno file360 aperto. Il telefono si collega sullo stesso canale diretto e cifrato di
     Invia file (WebRTC sulla rete locale, nessun server per i file).
   - Il telefono inquadra: un rilevatore leggero segue il foglio dal vivo, scatta da solo quando il foglio è fermo e a
     fuoco e manda la foto intera al computer. Il computer ritaglia, raddrizza e pulisce la foto a piena risoluzione
     (lo stesso motore di «Migliora scansioni») e consegna allo strumento un PDF o le immagini.
   - Il primo abbinamento non chiede più di mandarsi un link: il telefono annuncia la sua impronta su un ponte MQTT
     pubblico, cifrata con una chiave che nasce dal QR (solo chi vede lo schermo del computer la conosce). Sul ponte
     passano solo pochi byte cifrati: niente file, niente nomi in chiaro, niente indirizzi in chiaro.
   ===================================================================== */
const S = crypto.subtle,
  enc = new TextEncoder(),
  dec = new TextDecoder();
export const b64u = u8 => {
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unb64u = s => {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  s += '==='.slice((s.length + 3) % 4);
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
};
export const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha = async x => new Uint8Array(await S.digest('SHA-256', typeof x === 'string' ? enc.encode(x) : x));
export const attesa = ms => new Promise(r => setTimeout(r, ms));
// vibra solo dopo che la persona ha toccato la pagina (prima il browser la blocca e lo scrive tra gli errori)
export const vibra = p => {
  try {
    if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(p);
  } catch {}
};

/* ---------- archivio del telefono: i computer abbinati (con il segreto della coppia) ---------- */
export const DB = (() => {
  let p = null;
  const db = () =>
    (p ||= new Promise((ok, ko) => {
      const r = indexedDB.open('file360-telefono', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    }));
  const op = (m, f) =>
    db().then(
      d =>
        new Promise((ok, ko) => {
          const t = d.transaction('kv', m);
          const q = f(t.objectStore('kv'));
          t.oncomplete = () => ok(q && q.result);
          t.onerror = () => ko(t.error);
        }),
    );
  return { get: k => op('readonly', s => s.get(k)).catch(() => null), set: (k, v) => op('readwrite', s => s.put(v, k)).catch(() => null) };
})();
export const computer = async () => (await DB.get('computer')) || [];

/* ---------- cifratura dei messaggi sul ponte ---------- */
export async function chiave(segreto, info) {
  const ikm = await S.importKey('raw', segreto, 'HKDF', false, ['deriveKey']);
  return S.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('file360-telefono-v1'), info: enc.encode(info) },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function cifra(k, obj, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, k, enc.encode(JSON.stringify(obj))));
  const u = new Uint8Array(12 + ct.length);
  u.set(iv);
  u.set(ct, 12);
  return b64u(u);
}
export async function decifra(k, t, aad) {
  try {
    const u = unb64u(t);
    return JSON.parse(dec.decode(await S.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: enc.encode(aad) }, k, u.subarray(12))));
  } catch {
    return null;
  }
}

/* ---------- il ponte: un piccolo client MQTT 3.1.1 su WebSocket, su più servizi pubblici insieme ----------
     (gli stessi della Rete dello studio, già ammessi dalla politica di sicurezza del sito; con FILE360_RETE_PONTI le prove
     usano un servizio locale). Se un servizio non risponde bastano gli altri; i messaggi doppi si scartano. */
const PONTI = () =>
  (
    window.FILE360_RETE_PONTI || [
      'wss://broker.hivemq.com:8884/mqtt',
      'wss://broker.emqx.io:8084/mqtt',
      { url: 'wss://public.cloud.shiftr.io', user: 'public', pass: 'public' },
    ]
  ).map(x => (typeof x === 'string' ? { url: x } : x));
export function ponte(argomenti, arriva) {
  const lung = n => {
    const o = [];
    do {
      let b = n % 128;
      n = Math.floor(n / 128);
      if (n) b |= 128;
      o.push(b);
    } while (n);
    return o;
  };
  const str = s => {
    const u = enc.encode(s);
    return [u.length >> 8, u.length & 255, ...u];
  };
  const pacchetto = (tipo, corpo) => new Uint8Array([tipo, ...lung(corpo.length), ...corpo]);
  const conn = new Set(),
    visti = new Map();
  let chiuso = false;
  const nuovo = (topic, testo) => {
    const k = topic + '|' + testo,
      t = Date.now();
    for (const [x, q] of visti) if (t - q > 60e3) visti.delete(x);
    if (visti.has(k)) return false;
    visti.set(k, t);
    return true;
  };
  function collega({ url, user, pass }) {
    return new Promise(fine => {
      let ws,
        buf = new Uint8Array(0),
        vivo = 0,
        fatto = false;
      const esito = v => {
        if (!fatto) {
          fatto = true;
          fine(v);
        }
      };
      try {
        ws = new WebSocket(url, 'mqtt');
      } catch {
        return esito(null);
      }
      ws.binaryType = 'arraybuffer';
      const c = {
        invia: u => {
          try {
            if (ws.readyState === 1) ws.send(u);
          } catch {}
        },
        chiudi: () => {
          clearInterval(vivo);
          try {
            ws.close();
          } catch {}
        },
      };
      ws.onopen = () => {
        const id = 'f360t-' + b64u(crypto.getRandomValues(new Uint8Array(9)));
        c.invia(
          pacchetto(0x10, [
            ...str('MQTT'),
            4,
            2 | (user ? 0x80 : 0) | (pass ? 0x40 : 0),
            0,
            60,
            ...str(id),
            ...(user ? str(user) : []),
            ...(pass ? str(pass) : []),
          ]),
        );
      };
      ws.onmessage = e => {
        const d = new Uint8Array(e.data),
          n = new Uint8Array(buf.length + d.length);
        n.set(buf);
        n.set(d, buf.length);
        buf = n;
        for (;;) {
          if (buf.length < 2) break;
          let i = 1,
            len = 0,
            mul = 1,
            b;
          do {
            if (i >= buf.length) return;
            b = buf[i++];
            len += (b & 127) * mul;
            mul *= 128;
          } while (b & 128);
          if (buf.length < i + len) break;
          const t = buf[0],
            corpo = buf.subarray(i, i + len);
          buf = buf.slice(i + len);
          if (t >> 4 === 2) {
            // CONNACK
            if (corpo[1] !== 0) {
              c.chiudi();
              return esito(null);
            }
            if (argomenti.length) c.invia(pacchetto(0x82, [0, 1, ...argomenti.flatMap(a => [...str(a), 0])]));
            else esito(c);
            vivo = setInterval(() => c.invia(new Uint8Array([0xc0, 0])), 45000);
          } else if (t >> 4 === 9)
            esito(c); // SUBACK
          else if (t >> 4 === 3) {
            // PUBLISH
            const tl = (corpo[0] << 8) | corpo[1],
              topic = dec.decode(corpo.subarray(2, 2 + tl));
            let k = 2 + tl;
            if ((t >> 1) & 3) k += 2;
            const testo = dec.decode(corpo.subarray(k));
            if (testo && nuovo(topic, testo))
              try {
                arriva(topic, testo);
              } catch (err) {
                console.warn(err);
              }
          }
        }
      };
      ws.onerror = () => {
        console.warn('ponte: errore', url);
        esito(null);
      };
      ws.onclose = () => {
        clearInterval(vivo);
        conn.delete(c);
        esito(null);
      };
      setTimeout(() => {
        if (!fatto) {
          c.chiudi();
          esito(null);
        }
      }, 8000);
    });
  }
  // pronto al primo servizio che risponde (gli altri si aggiungono appena possono)
  const pronto = new Promise(ok => {
    const L = PONTI();
    let resti = L.length;
    if (!resti) return ok(false);
    for (const u of L)
      collega(u).then(c => {
        if (c) {
          if (chiuso) c.chiudi();
          else {
            conn.add(c);
            ok(true);
          }
        }
        if (--resti === 0) ok(conn.size > 0);
      });
  });
  const pub = (topic, testo, retain) => {
    const u = enc.encode(testo),
      p = pacchetto(0x30 | (retain ? 1 : 0), [...str(topic), ...u]);
    for (const c of conn) c.invia(p);
    return conn.size > 0;
  };
  return {
    pronto,
    async pubblica(topic, testo, retain = false) {
      await pronto;
      return pub(topic, testo, retain);
    },
    chiudi() {
      chiuso = true;
      for (const c of conn) c.chiudi();
      conn.clear();
    },
  };
}

/* ---------- computer: in attesa del telefono (comune a scansione e firma) ----------
     QR di Invia file, abbinamento dei telefoni nuovi sul ponte, chiamata a quelli già abbinati; quando(canale) appena
     un telefono si collega. Restituisce la funzione che ferma tutto. */
const PASSI = {
  scan: u => [
    ['Inquadra i fogli', 'Il telefono scatta da solo quando il foglio è fermo e a fuoco. Uno dopo l’altro, senza toccare niente.'],
    [
      'Ecco il file',
      u === 'img'
        ? 'Le immagini arrivano raddrizzate e pulite, pronte per lo strumento.'
        : 'Un PDF con le pagine raddrizzate e pulite, pronto per lo strumento.',
    ],
  ],
  foto: () => [
    ['Scatta', 'La foto arriva qui com’è, a piena risoluzione.'],
    ['Ecco il file', 'Pronta per lo strumento.'],
  ],
  firma: () => [
    ['Firma con il dito', 'Sullo schermo del telefono: la vedi comparire qui mentre firmi.'],
    ['Ecco la firma', 'Nitida a qualsiasi grandezza, con lo sfondo trasparente.'],
  ],
};
function attesaTelefono(dove, { cosa = 'scan', uscita = 'pdf', stretta = false, quando }) {
  let fermo = false,
    sessione = null,
    fermaAbb = null,
    chiamata = null,
    timer = 0;
  const pulisci = () => {
    clearTimeout(timer);
    fermaAbb?.();
    fermaAbb = null;
    chiamata?.fine();
    chiamata = null;
  };
  async function giro() {
    pulisci();
    sessione?.chiudi();
    sessione = null;
    if (fermo) return;
    const qrBox = h(
      'div',
      { class: 'pa-qr-img tf-qr', role: 'img', 'aria-label': 'Codice QR per collegare il telefono' },
      h('div', { class: 'pa-qr-load' }, 'Preparo il collegamento…'),
    );
    const avviso = h('p', { class: 'tf-avviso small', 'aria-live': 'polite' });
    dove.replaceChildren(
      h(
        'div',
        { class: 'tf-attesa' + (stretta ? ' stretta' : '') },
        h('div', { class: 'tf-qrcol' }, qrBox, h('b', {}, 'Inquadra con la fotocamera del telefono')),
        h(
          'div',
          { class: 'tf-passi' },
          h(
            'ol',
            {},
            h('li', {}, h('b', {}, 'Inquadra il QR'), h('span', {}, 'Con la fotocamera del telefono: si apre file360 e si collega da solo.')),
            ...(PASSI[cosa] || PASSI.scan)(uscita).map(([b, s]) => h('li', {}, h('b', {}, b), h('span', {}, s))),
          ),
          avviso,
        ),
      ),
    );
    try {
      const s = await Passa.ospita({
        onCanale: c => {
          if (fermo || s !== sessione) return;
          sessione = null;
          s.chiudi();
          pulisci();
          quando(c);
        },
      });
      if (fermo) {
        s.chiudi();
        return;
      }
      sessione = s;
      qrBox.dataset.url = s.url;
      qrBox.innerHTML = QR.svg(QR.encode(s.url, { ecl: 'L' }), { border: 3 });
      // telefono nuovo: si annuncia sul ponte (niente link da mandarsi)
      const q = Passa.leggiQR(s.url);
      fermaAbb = ascoltaAbbinamenti(q.seme, async t => {
        const io = await Passa.identita();
        if (t.fp === io.fp || fermo) return;
        const L = await Passa.dispositivi();
        if (!L.some(d => d.fp === t.fp)) await Passa.abbina(t);
        avviso.textContent = `${t.nome}: collegamento in corso…`;
        if (!(sessione && (await sessione.attivaNuovo(t)))) giro();
      });
      // i telefoni abbinati con file360 aperto ricevono l'avviso
      const ch = await chiama(s, cosa).catch(() => null);
      if (fermo || sessione !== s) {
        ch?.fine();
        return;
      }
      chiamata = ch;
      if (ch?.chiamati.length)
        avviso.textContent = `Ho avvisato ${ch.chiamati.join(', ')}: ${ch.chiamati.length > 1 ? 'se uno ha' : 'se ha'} file360 aperto, basta toccare «Apri».`;
      timer = setTimeout(() => {
        if (!fermo && sessione === s) giro();
      }, 10 * 60e3);
    } catch (e) {
      qrBox.replaceChildren(
        h(
          'div',
          { class: 'pa-err' },
          ic('alert', 22),
          h('p', {}, e.message || 'Non riesco a preparare il collegamento.'),
          h('button', { type: 'button', class: 'btn sm', onclick: giro }, 'Riprova'),
        ),
      );
    }
  }
  giro();
  return () => {
    fermo = true;
    pulisci();
    sessione?.chiudi();
    sessione = null;
  };
}
// computer: un telefono non ancora confermato mostra il codice di controllo da confrontare
function confermaTelefono(c, slot, dopoNo) {
  Passa.dispositivi().then(L => {
    const d = L.find(x => x.fp === c.fpAltro);
    if (!d) return;
    Passa.aggiornaDispositivo(d.fp, { ultimo: Date.now(), nome: c.nomeAltro || d.nome });
    if (d.confermato) return;
    slot.replaceChildren(
      h(
        'div',
        { class: 'pa-conf' },
        h('b', {}, `Sul telefono compare ${c.sas}?`),
        h('span', { class: 'small' }, 'Se il numero è lo stesso, il collegamento è proprio con il tuo telefono.'),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn primary sm',
              onclick: async () => {
                await Passa.aggiornaDispositivo(c.fpAltro, { confermato: true });
                slot.replaceChildren();
              },
            },
            ic('check', 14),
            'Sì, coincide',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm',
              onclick: async () => {
                await Passa.togli(c.fpAltro);
                dopoNo?.();
                c.chiudi();
                toast('Telefono tolto: inquadra di nuovo il QR');
              },
            },
            'No',
          ),
        ),
      ),
    );
  });
}

/* ---------- computer: la firma dal telefono, dentro un riquadro (la finestra «La tua firma») ----------
     colore(): l'inchiostro scelto sul computer; strumenti: comandi da mettere accanto a «Usa questa firma»; quando(tela): la firma finita, 1600 px di larghezza, sfondo trasparente.
     Restituisce { ferma, ridisegna }. */
function firmaIn(dove, { colore = () => '#0B1F66', per = '', strumenti = null, quando = () => {} } = {}) {
  const id = ++nRich;
  let can = null,
    fermo = false,
    fermaAttesa = null,
    offCan = null,
    tratti = [],
    finita = false,
    no = false,
    consegnata = false;
  const tela = h('canvas', { class: 'tf-fpc-tela', role: 'img', 'aria-label': 'Anteprima della firma' });
  const vuoto = h('span', { class: 'sig-vuoto' }, 'La firma compare qui mentre firmi sul telefono');
  const foglio = h(
    'div',
    { class: 'sig-foglio tf-fpc-foglio vuoto' },
    tela,
    h('span', { class: 'sig-x', 'aria-hidden': 'true' }, '×'),
    h('span', { class: 'sig-riga', 'aria-hidden': 'true' }),
    vuoto,
  );
  const stato = h('div', { class: 'pa-stato tf-stato' }),
    conferma = h('div', { class: 'tf-conf-slot' });
  const usaBtn = h('button', { type: 'button', class: 'btn primary', disabled: true, onclick: () => consegna() }, ic('check', 16), 'Usa questa firma');
  function disegna() {
    if (fermo) return;
    const W = foglio.clientWidth;
    if (!W) return;
    const dpr = Math.max(2, devicePixelRatio || 1);
    tela.width = Math.round(W * dpr);
    tela.height = Math.round((W / FIRMA_AR) * dpr);
    const g = tela.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    disegnaTratti(g, tratti, W, colore());
    foglio.classList.toggle('vuoto', !tratti.length);
    usaBtn.disabled = !tratti.length;
  }
  function consegna() {
    if (!tratti.length || consegnata) return;
    consegnata = true;
    const W = 1600,
      c = document.createElement('canvas');
    c.width = W;
    c.height = W / FIRMA_AR;
    disegnaTratti(c.getContext('2d'), tratti, W, colore());
    quando(c);
  }
  function statoUi() {
    if (fermo || (!can && !tratti.length)) return;
    stato.replaceChildren(
      h('span', { class: 'pa-dot' }),
      h(
        'div',
        {},
        h('b', {}, can ? `${can.nomeAltro || 'Telefono'} collegato` : 'Telefono scollegato'),
        h(
          'span',
          { class: 'small muted' },
          !can
            ? 'La firma arrivata resta: puoi usarla.'
            : no
              ? 'Sul telefono la firma è stata chiusa.'
              : finita
                ? 'Firma arrivata.'
                : tratti.length
                  ? 'Firma in corso sul telefono…'
                  : 'Firma sul telefono con il dito: la vedi comparire qui.',
        ),
      ),
    );
    if (!can) stato.append(h('button', { type: 'button', class: 'btn sm', onclick: () => attendi() }, ic('phone', 14), 'Collega di nuovo'));
    if (can && no)
      stato.append(
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: () => {
              no = false;
              chiedi();
              statoUi();
            },
          },
          ic('penna', 14),
          'Riapri sul telefono',
        ),
      );
    stato.classList.toggle('off', !can);
  }
  const chiedi = () => can?.manda({ t: 'chiedi', id, cosa: 'firma', per });
  RICHIESTE.set(id, {
    messaggio: m => {
      if (m.t === 'firma') {
        tratti = m.tratti;
        no = false;
        disegna();
        statoUi();
      } else if (m.t === 'firma-fine') {
        tratti = m.tratti;
        finita = true;
        disegna();
        statoUi();
        consegna();
      } else if (m.t === 'chiedi-no') {
        no = true;
        statoUi();
      }
    },
  });
  function collegato(c) {
    if (fermo) return;
    can = c;
    PassaSessione.imposta(c);
    offCan = c.on(t => {
      if (t === 'chiuso' && !fermo) {
        can = null;
        offCan?.();
        conferma.replaceChildren();
        if (tratti.length) statoUi();
        else attendi();
      }
      if (t === 'ciao') statoUi();
    });
    dove.replaceChildren(h('div', { class: 'tf-fpc' }, stato, conferma, foglio, h('div', { class: 'tf-azioni tf-fpc-azioni' }, strumenti || '', usaBtn)));
    confermaTelefono(c, conferma);
    if (c.nomeAltro) chiedi();
    else {
      const off = c.on(t => {
        if (t === 'ciao') {
          off();
          chiedi();
        }
      });
    }
    statoUi();
    requestAnimationFrame(disegna);
  }
  function attendi() {
    fermaAttesa?.();
    fermaAttesa = attesaTelefono(dove, {
      cosa: 'firma',
      stretta: true,
      quando: c => {
        fermaAttesa = null;
        collegato(c);
      },
    });
  }
  const gia = PassaSessione.canale;
  if (gia && gia.lato === 'pc') collegato(gia);
  else attendi();
  return {
    ridisegna: disegna,
    ferma() {
      if (fermo) return;
      fermo = true;
      fermaAttesa?.();
      offCan?.();
      RICHIESTE.delete(id);
      if (can && !can.chiuso) can.manda({ t: 'chiedi-chiuso', id, esito: consegnata ? 'fatto' : 'annullato' });
    },
  };
}

/* ---------- la finestra del computer ---------- */
// cosa: 'scan' | 'foto'; uscita: 'pdf' | 'img'; restituisce i file (o null se si chiude senza)
function chiedi(cosa = 'scan', { per = '', uscita = 'pdf', multiplo = true } = {}) {
  return new Promise(fine => {
    const id = ++nRich;
    let esito = null,
      fermaAttesa = null,
      can = null,
      chiuso = false;
    const raccolta = new Raccolta({ quando: () => ridisegna() });
    const corpo = h('div', { class: 'tf-pc' });
    const titolo = h('h3', {}, cosa === 'foto' ? 'Foto dal telefono' : 'Scansiona col telefono');
    const m = modal(
      h(
        'div',
        { class: 'tf-modal' },
        h(
          'div',
          { class: 'tf-pc-testa' },
          h('span', { class: 'tf-logo' }, ic('phone', 22)),
          titolo,
          iconBtn('x', 'Chiudi', () => m.close()),
        ),
        corpo,
        h(
          'p',
          { class: 'pa-priv small muted' },
          ic('shield', 14),
          ' Dal telefono al computer direttamente, sulla tua rete, cifrato. Le foto non passano da nessun server.',
        ),
      ),
      {
        width: 860,
        cls: 'tf-finestra',
        onClose: () => {
          chiuso = true;
          fermaAttesa?.();
          RICHIESTE.delete(id);
          offCan?.();
          if (can && !can.chiuso) can.manda({ t: 'chiedi-chiuso', id, esito: esito ? 'fatto' : 'annullato' });
          if (!esito) raccolta.chiudi();
          fine(esito);
        },
      },
    );
    let offCan = null;
    const rich = {
      raccolta,
      messaggio: m2 => {
        if (m2.t === 'pag-via') raccolta.togliN(m2.n);
        else if (m2.t === 'chiedi-no') {
          rich.rifiutata = true;
          ridisegna();
        } else if (m2.t === 'scan-fine') {
          rich.attese = m2.n;
          rich.fineTel = true;
          rich.chiusoTel = false;
          ridisegna();
          prova();
        } else if (m2.t === 'scan-chiuso') {
          rich.chiusoTel = true;
          ridisegna();
        }
      },
      errore: t => toast('Una foto ' + t, 'error'),
    };
    RICHIESTE.set(id, rich);
    // quando il telefono ha finito e il computer ha impaginato tutto, si consegna da soli
    function prova() {
      if (rich.fineTel && raccolta.pag.length >= (rich.attese || 0) && raccolta.pag.length && raccolta.pronte) usa();
    }
    async function usa() {
      if (esito || !raccolta.pag.length) return;
      if (!raccolta.pronte) {
        rich.fineTel = true;
        ridisegna();
        return;
      }
      try {
        const files = uscita === 'img' ? await inImmagini(raccolta) : [await inPdf(raccolta)];
        if (!multiplo && files.length > 1) toast('Questo strumento lavora un file alla volta: uso la prima immagine.');
        esito = multiplo ? files : files.slice(0, 1);
        raccolta.chiudi();
        m.close();
      } catch (e) {
        console.warn(e);
        toast('Non riesco a preparare il file: ' + e.message, 'error');
      }
    }

    /* --- 1: in attesa del telefono --- */
    function attendi() {
      fermaAttesa?.();
      fermaAttesa = attesaTelefono(corpo, {
        cosa,
        uscita,
        quando: c => {
          fermaAttesa = null;
          collegato(c);
        },
      });
    }

    /* --- 2: collegato: le pagine arrivano --- */
    const griglia = h('div', { class: 'tf-griglia', 'aria-live': 'polite' });
    const stato = h('div', { class: 'pa-stato tf-stato' });
    const conferma = h('div', { class: 'tf-conf-slot' });
    const usaBtn = h('button', { type: 'button', class: 'btn primary', onclick: () => usa() });
    const colore = seg(
      [
        ['color', 'Colori'],
        ['gray', 'Grigi'],
        ['bw', 'Bianco e nero'],
      ],
      raccolta.colore,
      v => raccolta.imposta(v),
    );
    colore.setAttribute('role', 'group');
    colore.setAttribute('aria-label', 'Colore delle pagine');
    function collegato(c) {
      can = c;
      PassaSessione.imposta(c);
      offCan = c.on(t => {
        if (t === 'chiuso' && !chiuso) {
          toast('Il telefono si è scollegato', 'error');
          can = null;
          conferma.replaceChildren();
          if (raccolta.pag.length) ridisegna();
          else attendi();
        }
        if (t === 'ciao') ridisegna();
      });
      confermaTelefono(c, conferma, () => raccolta.chiudi());
      const manda = () => c.manda({ t: 'chiedi', id, cosa, per, modo: cosa === 'foto' ? 'foto' : 'pagine' });
      if (c.nomeAltro) manda();
      else {
        const off = c.on(t => {
          if (t === 'ciao') {
            off();
            manda();
          }
        });
      }
      ridisegna();
    }
    function ridisegna() {
      if (chiuso) return;
      if (!can && !raccolta.pag.length) return;
      if (!corpo.querySelector('.tf-raccolta'))
        corpo.replaceChildren(
          h(
            'div',
            { class: 'tf-raccolta' },
            stato,
            conferma,
            h('div', { class: 'tf-barra' }, h('span', { class: 'small muted' }, 'Pagine'), colore),
            griglia,
            h('div', { class: 'tf-azioni' }, h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Annulla'), usaBtn),
          ),
        );
      stato.replaceChildren(
        h('span', { class: 'pa-dot' }),
        h(
          'div',
          {},
          h('b', {}, can ? `${can.nomeAltro || 'Telefono'} collegato` : 'Telefono scollegato'),
          h(
            'span',
            { class: 'small muted' },
            can
              ? rich.fineTel
                ? 'Il telefono ha finito: impagino…'
                : rich.chiusoTel || rich.rifiutata
                  ? 'Lo scanner sul telefono è chiuso.'
                  : cosa === 'foto'
                    ? 'Scatta dal telefono: le foto arrivano qui.'
                    : `Inquadra i fogli con il telefono: arrivano qui, già raddrizzati.${can.sas ? ` · Controllo ${can.sas}` : ''}`
              : 'Le pagine arrivate restano: puoi usarle o ricollegare il telefono.',
          ),
        ),
      );
      if (can && (rich.chiusoTel || rich.rifiutata) && !rich.fineTel)
        stato.append(
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm',
              onclick: () => {
                rich.chiusoTel = rich.rifiutata = false;
                can.manda({ t: 'chiedi', id, cosa, per, modo: cosa === 'foto' ? 'foto' : 'pagine' });
                ridisegna();
              },
            },
            ic('camera', 14),
            'Riapri sul telefono',
          ),
        );
      stato.classList.toggle('off', !can);
      const L = raccolta.pag;
      if (!L.length)
        griglia.replaceChildren(
          h(
            'div',
            { class: 'tf-vuoto' },
            h('span', { class: 'pa-spin' }),
            h('span', {}, cosa === 'foto' ? 'In attesa della prima foto…' : 'In attesa della prima pagina…'),
          ),
        );
      else {
        let k = 0;
        griglia.replaceChildren(
          ...L.map(p => {
            const nn = p.parti.length || 1,
              da = k + 1;
            k += nn;
            const etichetta =
              nn > 1 ? `Pagine ${da}-${da + nn - 1}` : p.meta.modo === 'documento' ? (p.meta.lato === 'retro' ? 'Retro' : 'Fronte') : `Pagina ${da}`;
            return h(
              'figure',
              { class: 'tf-pag' + (p.stato === 'lavoro' ? ' lavoro' : '') + (p.stato === 'errore' ? ' errore' : '') },
              h(
                'div',
                { class: 'tf-pag-img' },
                p.stato === 'lavoro' && !p.parti.length
                  ? h('span', { class: 'pa-spin' })
                  : p.stato === 'errore'
                    ? h('span', { class: 'small' }, 'Non riuscita')
                    : p.parti.map(x => h('img', { src: x.url, alt: etichetta, style: { transform: p.rot ? `rotate(${p.rot}deg)` : null } })),
              ),
              h(
                'figcaption',
                {},
                h('span', {}, etichetta),
                iconBtn('rotate', `Gira ${etichetta.toLowerCase()}`, () => raccolta.gira(p), 'icon-btn sm'),
                iconBtn('trash', `Togli ${etichetta.toLowerCase()}`, () => raccolta.togli(p), 'icon-btn sm'),
              ),
            );
          }),
        );
      }
      const n = raccolta.elenco().length,
        inLavoro = L.some(p => p.stato === 'lavoro');
      usaBtn.disabled = !L.length;
      usaBtn.replaceChildren(
        ic('check', 16),
        inLavoro
          ? 'Preparo le pagine…'
          : !n
            ? uscita === 'img'
              ? 'Usa le immagini'
              : 'Usa le pagine'
            : uscita === 'img'
              ? n === 1
                ? 'Usa l’immagine'
                : `Usa ${n} immagini`
              : n === 1
                ? 'Usa la pagina'
                : `Usa ${n} pagine`,
      );
      if (rich.fineTel) prova();
    }

    const gia = PassaSessione.canale;
    if (gia && gia.lato === 'pc') collegato(gia);
    else attendi();
  });
}

export const Telefono = {
  chiedi,
  firmaIn,
  aggancia,
  ascolta,
  annuncia,
  ascoltaAbbinamenti,
  firma: (can, m) => Firma.apri(can, m),
  scanner: (can, o) => Scanner.apri(can, o),
  get scannerAperto() {
    return Scanner.aperto;
  },
  computer,
  _t: { rileva, nitidezza, Raccolta, inPdf, inImmagini, elabora, disegnaTratti },
};

export let nRich = 0;
