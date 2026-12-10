import { Stato, iconBtn, modal, saveDoc, seg, toast, toastActions } from './app/00-avvio.js';
import { route } from './app/01-motore-testo-pdf.js';
import { ScanWork } from './app/06-migliora-scansioni-e-foto.js';
import { h, ic } from './app/fondamenta.js';
import { PDFDocument, degrees, librerie } from './app/librerie.js';
import { Passa, PassaSessione } from './passa.js';
import { QR } from './pro/qr.js';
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
export const Telefono = (() => {
  const S = crypto.subtle,
    enc = new TextEncoder(),
    dec = new TextDecoder();
  const b64u = u8 => {
    let s = '';
    for (const b of u8) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64u = s => {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    s += '==='.slice((s.length + 3) % 4);
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  };
  const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
  const sha = async x => new Uint8Array(await S.digest('SHA-256', typeof x === 'string' ? enc.encode(x) : x));
  const attesa = ms => new Promise(r => setTimeout(r, ms));
  // vibra solo dopo che la persona ha toccato la pagina (prima il browser la blocca e lo scrive tra gli errori)
  const vibra = p => {
    try {
      if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(p);
    } catch {}
  };

  /* ---------- archivio del telefono: i computer abbinati (con il segreto della coppia) ---------- */
  const DB = (() => {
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
  const computer = async () => (await DB.get('computer')) || [];

  /* ---------- cifratura dei messaggi sul ponte ---------- */
  async function chiave(segreto, info) {
    const ikm = await S.importKey('raw', segreto, 'HKDF', false, ['deriveKey']);
    return S.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('file360-telefono-v1'), info: enc.encode(info) },
      ikm,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  }
  async function cifra(k, obj, aad) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, k, enc.encode(JSON.stringify(obj))));
    const u = new Uint8Array(12 + ct.length);
    u.set(iv);
    u.set(ct, 12);
    return b64u(u);
  }
  async function decifra(k, t, aad) {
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
  function ponte(argomenti, arriva) {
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

  /* ---------- primo abbinamento senza link: il telefono si annuncia sul ponte, il computer lo riconosce ---------- */
  const argAbbina = async seme => 'f360t/ab/' + hex(await sha('file360-tel-ab|' + b64u(seme))).slice(0, 32);
  // computer: mentre mostra il QR, ascolta i telefoni nuovi che lo hanno inquadrato
  function ascoltaAbbinamenti(seme, quando) {
    let p = null,
      fermo = false;
    (async () => {
      const arg = await argAbbina(seme),
        k = await chiave(seme, 'abbina');
      if (fermo) return;
      p = ponte([arg], async (topic, testo) => {
        const m = await decifra(k, testo, arg);
        if (!m || fermo || !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(m.fp || '')) return;
        p.pubblica(arg, '', true); // il messaggio conservato si cancella: il QR ha già fatto il suo lavoro
        quando({ fp: m.fp, nome: String(m.nome || 'Telefono').slice(0, 40) });
      });
    })().catch(e => console.warn('abbinamento sul ponte', e));
    return () => {
      fermo = true;
      p?.chiudi();
    };
  }
  // telefono: annuncia la sua impronta (cifrata con la chiave del QR) finché il collegamento non parte
  function annuncia(q, { finito = () => false, esito = () => {} } = {}) {
    let p = null,
      arg = '',
      fermo = false;
    const pulisci = () => {
      if (!p) return;
      const x = p;
      p = null;
      x.pubblica(arg, '', true).finally(() => setTimeout(() => x.chiudi(), 600));
    };
    (async () => {
      const io = await Passa.identita(),
        k = await chiave(q.seme, 'abbina');
      arg = await argAbbina(q.seme);
      if (fermo) return;
      p = ponte([], () => {});
      p.pronto.then(ok => esito(ok));
      const fino = Date.now() + 3 * 60e3;
      while (p && !fermo && !finito() && Date.now() < fino) {
        await p.pubblica(arg, await cifra(k, { fp: io.fp, nome: io.nome, ts: Date.now() }, arg), true);
        await attesa(4000);
      }
      pulisci();
    })().catch(e => console.warn('annuncio sul ponte', e));
    return () => {
      fermo = true;
      pulisci();
    };
  }

  /* ---------- la chiamata: il computer avvisa i telefoni abbinati che hanno file360 aperto ----------
     Al primo collegamento il computer dà al telefono un segreto della coppia (sul canale cifrato). Da lì nascono
     l'argomento e la chiave della chiamata: sul ponte c'è solo un messaggio cifrato, conservato al massimo 10 minuti. */
  const argChiama = async k => 'f360t/c/' + hex(await sha('file360-tel-chiama|' + k)).slice(0, 32);
  async function chiama(sessione, cosa) {
    const voci = (sessione.voci || []).filter(v => v.t && v.t.k);
    if (!voci.length) return { chiamati: [], fine() {} };
    const p = ponte([], () => {}),
      args = [];
    const io = await Passa.identita();
    for (const v of voci) {
      const arg = await argChiama(v.t.k),
        k = await chiave(unb64u(v.t.k), 'chiama');
      args.push(arg);
      p.pubblica(arg, await cifra(k, { t: 'chiama', url: sessione.url, cosa, nome: io.nome, ts: Date.now() }, arg), true);
    }
    const tempo = setTimeout(() => fine(), 10 * 60e3);
    let finito = false;
    async function fine() {
      if (finito) return;
      finito = true;
      clearTimeout(tempo);
      for (const a of args) await p.pubblica(a, '', true);
      setTimeout(() => p.chiudi(), 800);
    }
    return { chiamati: voci.map(v => v.t.nome), fine };
  }
  // telefono: ascolta le chiamate dei suoi computer finché file360 è aperto e visibile
  // (si rifà da capo quando arriva un computer nuovo: chi si abbina adesso è chiamabile subito, senza ricaricare)
  let ASC = null,
    ascVis = false;
  async function ascolta(rifai = false) {
    if (ASC && !rifai) return;
    ASC?.p?.chiudi();
    const st = (ASC = { p: null, chiavi: new Map(), visti: new Set() });
    const L = await computer();
    if (ASC !== st) return;
    if (!L.length) {
      ASC = null;
      return;
    }
    for (const c of L) st.chiavi.set(await argChiama(c.k), { k: await chiave(unb64u(c.k), 'chiama'), c });
    if (ASC !== st) return;
    if (!ascVis) {
      ascVis = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') apriAscolto();
        else if (ASC) {
          ASC.p?.chiudi();
          ASC.p = null;
        }
      });
    }
    apriAscolto();
  }
  function apriAscolto() {
    const st = ASC;
    if (!st || st.p || document.visibilityState !== 'visible') return;
    st.p = ponte([...st.chiavi.keys()], async (topic, testo) => {
      const x = st.chiavi.get(topic);
      if (!x) return;
      const m = await decifra(x.k, testo, topic);
      if (!m || m.t !== 'chiama' || Math.abs(Date.now() - m.ts) > 15 * 60e3 || st.visti.has(m.ts)) return;
      st.visti.add(m.ts);
      chiamata(m);
    });
  }
  const COSA = { scan: 'una scansione', foto: 'una foto', firma: 'una firma' };
  function chiamata(m) {
    if (PassaSessione.canale) return; // già collegati: il computer usa il collegamento aperto
    // dal messaggio si usa solo la parte dopo «#» (i dati del QR): l'indirizzo resta sempre questo file360
    const hash = String(m.url || '').split('#')[1] || '';
    if (!/^c=[A-Za-z0-9_.~-]{20,400}$/.test(hash)) return;
    // si passa dall'indirizzo: il router legge i dati dopo «#» (e non quelli di un QR vecchio rimasti nella barra)
    const vai = () => {
      if (location.hash === '#' + hash) {
        Stato.passaIngresso = location.hash;
        route();
      } else location.hash = hash;
    };
    vibra([60, 80, 60]);
    // sulla pagina di Invia file del telefono (pronto per il computer) ci si collega da soli; altrove si chiede
    if (Stato.strumento === 'passa' && document.querySelector('.pa-big')) {
      toast(`${m.nome || 'Il computer'} chiede ${COSA[m.cosa] || 'il telefono'}: mi collego`);
      vai();
      return;
    }
    toastActions(`${m.nome || 'Il computer'} ti chiede ${COSA[m.cosa] || 'il telefono'}`, [['Apri', vai]], 60000);
  }

  /* ---------- il canale di Invia file con i messaggi di «Dal telefono» ---------- */
  const agganciati = new WeakSet();
  function aggancia(can) {
    if (agganciati.has(can)) return;
    agganciati.add(can);
    const gestisci = m => {
      if (m._fatto) return;
      m._fatto = true;
      (can.lato === 'pc' ? suComputer : suTelefono)(can, m);
    };
    can.on((tipo, x) => {
      if (tipo === 'msg') gestisci(x);
      if (tipo === 'file' && can.lato === 'pc' && x.dir === 'in' && x.interno && (x.stato === 'arrivato' || x.stato === 'diverso')) paginaArrivata(can, x);
    });
    for (const m of can.posta || []) gestisci(m);
    if (can.lato === 'pc') daiSegreto(can);
  }
  // computer: il segreto della coppia per le chiamate (uno per telefono, si conserva tra le sessioni)
  async function daiSegreto(can) {
    const fp = can.fpAltro;
    if (!fp) return;
    const L = await Passa.dispositivi(),
      d = L.find(x => x.fp === fp);
    if (!d) return;
    let k = d.k;
    if (!k) {
      k = b64u(crypto.getRandomValues(new Uint8Array(32)));
      await Passa.aggiornaDispositivo(fp, { k });
    }
    const io = await Passa.identita();
    can.manda({ t: 'coppia', k, pc: io.fp, nome: io.nome });
  }
  async function suTelefono(can, m) {
    if (m.t === 'coppia' && /^[A-Za-z0-9_-]{43}$/.test(m.k || '')) {
      const L = (await computer()).filter(c => c.pc !== m.pc);
      L.unshift({ pc: String(m.pc || ''), nome: String(m.nome || 'Computer').slice(0, 40), k: m.k, quando: Date.now() });
      await DB.set('computer', L.slice(0, 6));
      try {
        localStorage.setItem('file360-tel', '1');
      } catch {}
      ascolta(true);
    } else if (m.t === 'chiedi') richiesta(can, m);
    else if (m.t === 'chiedi-chiuso') {
      Scanner.chiusoDalComputer(m);
      Firma.chiusoDalComputer(m);
    }
  }
  function suComputer(can, m) {
    if (m.t === 'firma' || m.t === 'firma-fine') {
      if (trattiValidi(m.tratti)) RICHIESTE.get(m.id)?.messaggio(m);
      return;
    }
    if (m.t === 'scan-fine' || m.t === 'scan-chiuso' || m.t === 'chiedi-no' || m.t === 'pag-via') {
      const r = RICHIESTE.get(m.id) || (m.id === 0 ? liberaDi(can) : null);
      r?.messaggio(m);
    }
  }

  /* =====================================================================
     TELEFONO: la richiesta del computer e lo scanner dal vivo
     ===================================================================== */
  function richiesta(can, m) {
    document.querySelector('.tf-chiede')?.remove();
    if (Scanner.aperto && m.cosa !== 'firma') {
      Scanner.adotta(m);
      return;
    }
    const per = m.per ? ` per «${String(m.per).slice(0, 60)}»` : '';
    const titolo =
      {
        scan: `${can.nomeAltro || 'Il computer'} chiede una scansione${per}`,
        foto: `${can.nomeAltro || 'Il computer'} chiede una foto${per}`,
        firma: `${can.nomeAltro || 'Il computer'} chiede la tua firma${per}`,
      }[m.cosa] || 'Richiesta dal computer';
    const sotto =
      m.cosa === 'firma'
        ? 'Firma con il dito sullo schermo: la firma compare subito sul computer.'
        : 'Inquadra i fogli uno dopo l’altro: lo scatto parte da solo quando il foglio è fermo e a fuoco.';
    const no = () => {
      box.remove();
      can.manda({ t: 'chiedi-no', id: m.id });
    };
    const via = () => {
      box.remove();
      if (m.cosa === 'firma') Firma.apri(can, m);
      else Scanner.apri(can, { rid: m.id, modo: m.cosa === 'foto' ? 'foto' : m.modo || 'pagine' });
    };
    const box = h(
      'div',
      { class: 'tf-chiede', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tf-chiede-t' },
      h(
        'div',
        { class: 'tf-chiede-in' },
        h('span', { class: 'tf-chiede-ic' }, ic(m.cosa === 'firma' ? 'penna' : 'camera', 30)),
        h('h2', { id: 'tf-chiede-t' }, titolo),
        h('p', {}, sotto),
        h(
          'button',
          { type: 'button', class: 'btn primary big', 'data-autofocus': '', onclick: via },
          ic(m.cosa === 'firma' ? 'penna' : 'camera', 20),
          m.cosa === 'firma' ? 'Firma' : 'Inizia',
        ),
        h('button', { type: 'button', class: 'btn ghost', onclick: no }, 'Non ora'),
      ),
    );
    document.body.append(box);
    vibra(50);
    requestAnimationFrame(() => box.querySelector('[data-autofocus]')?.focus());
    can.on(t => {
      if (t === 'chiuso') box.remove();
    });
  }

  /* ---------- rilevatore leggero del foglio (per la guida e lo scatto automatico, non per il ritaglio) ----------
     Su un fotogramma di ~190 px in grigi: soglia di Otsu, la zona (chiara o scura) che contiene il centro, il suo
     involucro convesso ridotto a quattro vertici. Pochi millisecondi anche su un telefono lento; il ritaglio vero lo
     fa il computer sulla foto intera, con il motore di Migliora scansioni. */
  function rileva(g, w, hh, { stretto = false } = {}) {
    const n = w * hh;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += g[i];
    if (sum / n < 26) return { motivo: 'buio' };
    let mig = null,
      motivo = 'nessuno';
    // il testo (scuro su chiaro) spezzerebbe il foglio: una chiusura morfologica lo cancella e lascia i bordi dove sono
    for (const chiaro of [true, false]) {
      const gg = chiaro ? minimo(massimo(g, w, hh, 3), w, hh, 3) : massimo(minimo(g, w, hh, 3), w, hh, 3);
      const t = otsu(gg);
      if (t.sep < 9) {
        if (chiaro) motivo = 'contrasto';
        continue;
      }
      const r = zona(gg, w, hh, t.t, chiaro, stretto);
      if (r.quad) {
        if (!mig || r.voto > mig.voto) mig = r;
        if (chiaro && r.voto > 0.12) break;
      } else if (chiaro) motivo = r.motivo || motivo;
    }
    return mig || { motivo };
  }
  function otsu(g) {
    const n = g.length,
      hist = new Uint32Array(256);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      hist[g[i]]++;
      sum += g[i];
    }
    let sB = 0,
      wB = 0,
      best = 0,
      t = 128;
    for (let k = 0; k < 256; k++) {
      wB += hist[k];
      if (!wB) continue;
      const wF = n - wB;
      if (!wF) break;
      sB += k * hist[k];
      const d = sB / wB - (sum - sB) / wF,
        v = wB * wF * d * d;
      if (v > best) {
        best = v;
        t = k;
      }
    }
    return { t, sep: Math.sqrt(best) / n };
  }
  // massimo e minimo su una finestra (2r+1)×(2r+1), separabili (righe poi colonne), senza chiamate nel ciclo interno
  function massimo(g, w, hh, r) {
    const a = new Uint8Array(g.length),
      b = new Uint8Array(g.length);
    for (let y = 0, o = 0; y < hh; y++, o += w)
      for (let x = 0; x < w; x++) {
        let v = 0;
        const e = o + Math.min(w - 1, x + r);
        for (let k = o + Math.max(0, x - r); k <= e; k++) {
          const q = g[k];
          if (q > v) v = q;
        }
        a[o + x] = v;
      }
    for (let y = 0; y < hh; y++) {
      const y0 = Math.max(0, y - r) * w,
        y1 = Math.min(hh - 1, y + r) * w;
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let k = y0 + x; k <= y1 + x; k += w) {
          const q = a[k];
          if (q > v) v = q;
        }
        b[y * w + x] = v;
      }
    }
    return b;
  }
  function minimo(g, w, hh, r) {
    const a = new Uint8Array(g.length),
      b = new Uint8Array(g.length);
    for (let y = 0, o = 0; y < hh; y++, o += w)
      for (let x = 0; x < w; x++) {
        let v = 255;
        const e = o + Math.min(w - 1, x + r);
        for (let k = o + Math.max(0, x - r); k <= e; k++) {
          const q = g[k];
          if (q < v) v = q;
        }
        a[o + x] = v;
      }
    for (let y = 0; y < hh; y++) {
      const y0 = Math.max(0, y - r) * w,
        y1 = Math.min(hh - 1, y + r) * w;
      for (let x = 0; x < w; x++) {
        let v = 255;
        for (let k = y0 + x; k <= y1 + x; k += w) {
          const q = a[k];
          if (q < v) v = q;
        }
        b[y * w + x] = v;
      }
    }
    return b;
  }
  function zona(g, w, hh, t, chiaro, stretto) {
    const n = w * hh,
      dentro = i => (chiaro ? g[i] > t : g[i] <= t);
    // il punto della zona più vicino al centro (entro un quarto del lato)
    const cx = w >> 1,
      cy = hh >> 1,
      R = Math.round(Math.min(w, hh) * 0.25);
    let seme = -1;
    for (let r = 0; r <= R && seme < 0; r += 2)
      for (let dy = -r; dy <= r && seme < 0; dy += Math.max(1, r))
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx,
            y = cy + dy;
          if (x >= 0 && y >= 0 && x < w && y < hh && dentro(y * w + x)) {
            seme = y * w + x;
            break;
          }
        }
    if (seme < 0) return { motivo: 'nessuno' };
    const vis = new Uint8Array(n),
      pila = new Int32Array(n),
      x0 = new Int16Array(hh).fill(w),
      x1 = new Int16Array(hh).fill(-1);
    let sp = 0,
      area = 0,
      bL = 0,
      bR = 0,
      bT = 0,
      bB = 0;
    pila[sp++] = seme;
    vis[seme] = 1;
    while (sp) {
      const i = pila[--sp],
        y = (i / w) | 0,
        x = i - y * w;
      area++;
      if (x < x0[y]) x0[y] = x;
      if (x > x1[y]) x1[y] = x;
      if (x === 0) bL++;
      if (x === w - 1) bR++;
      if (y === 0) bT++;
      if (y === hh - 1) bB++;
      if (x > 0 && !vis[i - 1] && dentro(i - 1)) {
        vis[i - 1] = 1;
        pila[sp++] = i - 1;
      }
      if (x < w - 1 && !vis[i + 1] && dentro(i + 1)) {
        vis[i + 1] = 1;
        pila[sp++] = i + 1;
      }
      if (y > 0 && !vis[i - w] && dentro(i - w)) {
        vis[i - w] = 1;
        pila[sp++] = i - w;
      }
      if (y < hh - 1 && !vis[i + w] && dentro(i + w)) {
        vis[i + w] = 1;
        pila[sp++] = i + w;
      }
    }
    if (area < n * 0.06) return { motivo: 'piccolo' };
    if (bL > hh * 0.12 || bR > hh * 0.12 || bT > w * 0.12 || bB > w * 0.12) return { motivo: area > n * 0.55 ? 'fuori' : 'nessuno' };
    // contorno (estremi di ogni riga) → involucro convesso → quattro vertici
    const P = [];
    let pieno = 0;
    for (let y = 0; y < hh; y++)
      if (x1[y] >= 0) {
        P.push([x0[y], y], [x1[y] + 1, y], [x0[y], y + 1], [x1[y] + 1, y + 1]);
        pieno += x1[y] - x0[y] + 1;
      }
    let Hl = involucro(P);
    while (Hl.length > 4) {
      let mi = 0,
        ma = Infinity;
      for (let i = 0; i < Hl.length; i++) {
        const a = Hl[(i + Hl.length - 1) % Hl.length],
          b = Hl[i],
          c = Hl[(i + 1) % Hl.length],
          s = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
        if (s < ma) {
          ma = s;
          mi = i;
        }
      }
      Hl.splice(mi, 1);
    }
    if (Hl.length < 4) return { motivo: 'nessuno' };
    // ordine: alto-sinistra, alto-destra, basso-destra, basso-sinistra
    const s0 = Hl.reduce((k, p, i) => (p[0] + p[1] < Hl[k][0] + Hl[k][1] ? i : k), 0);
    Hl = [...Hl.slice(s0), ...Hl.slice(0, s0)];
    if ((Hl[1][0] - Hl[0][0]) * (Hl[3][1] - Hl[0][1]) - (Hl[1][1] - Hl[0][1]) * (Hl[3][0] - Hl[0][0]) < 0) Hl = [Hl[0], Hl[3], Hl[2], Hl[1]];
    let aq = 0;
    for (let i = 0; i < 4; i++) {
      const a = Hl[i],
        b = Hl[(i + 1) % 4];
      aq += a[0] * b[1] - b[0] * a[1];
    }
    aq = Math.abs(aq) / 2;
    const fill = pieno / aq,
      frac = aq / n;
    const lati = Hl.map((p, i) => Math.hypot(Hl[(i + 1) % 4][0] - p[0], Hl[(i + 1) % 4][1] - p[1]));
    const ang = Hl.map((p, i) => {
      const a = Hl[(i + 3) % 4],
        c = Hl[(i + 1) % 4],
        u = [a[0] - p[0], a[1] - p[1]],
        v = [c[0] - p[0], c[1] - p[1]];
      return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180) / Math.PI;
    });
    if (frac < 0.1) return { motivo: 'piccolo' };
    if (fill < 0.86 || fill > 1.12 || ang.some(a => a < 50 || a > 130) || Math.min(...lati) < Math.max(...lati) * (stretto ? 0.08 : 0.22))
      return { motivo: 'nessuno' };
    return { quad: Hl.map(([x, y]) => [x / w, y / hh]), area: frac, voto: frac * Math.min(1, fill) };
  }
  function involucro(P) {
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
      lo = [],
      up = [];
    for (const p of P) {
      while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
      lo.push(p);
    }
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
      up.push(p);
    }
    lo.pop();
    up.pop();
    return lo.concat(up);
  }
  // nitidezza: varianza del laplaciano su un ritaglio a piena risoluzione al centro del foglio
  function nitidezza(g, w, hh) {
    let s = 0,
      s2 = 0,
      n = 0;
    for (let y = 1; y < hh - 1; y += 1)
      for (let x = 1; x < w - 1; x += 1) {
        const i = y * w + x,
          l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
        s += l;
        s2 += l * l;
        n++;
      }
    return n ? s2 / n - (s / n) ** 2 : 0;
  }

  /* ---------- lo scanner del telefono ---------- */
  const MODI = [
    ['pagine', 'Pagine', 'layers'],
    ['libro', 'Libro', 'layout'],
    ['documento', 'Documento', 'user'],
    ['scontrino', 'Scontrino', 'receipt'],
    ['foto', 'Foto', 'camera'],
  ];
  const Scanner = (() => {
    let st = null;
    const SUGG = {
      buio: 'Più luce',
      contrasto: 'Metti il foglio su un piano di colore diverso',
      fuori: 'Allontanati: inquadra tutto il foglio',
      piccolo: 'Avvicinati al foglio',
      nessuno: 'Inquadra il foglio',
    };
    async function apri(can, { rid = 0, modo = 'pagine' } = {}) {
      if (st) return;
      if (!navigator.mediaDevices?.getUserMedia) {
        toast('Questo browser non può usare la fotocamera dal vivo: usa «Foto e file»', 'error');
        return;
      }
      st = {
        can,
        rid,
        modo,
        n: 0,
        inviate: [],
        lato: 'fronte',
        auto: true,
        vivo: true,
        storia: [],
        picco: 0,
        armato: true,
        ultimo: 0,
        scatto: false,
        rif: null,
        q: null,
        qv: null,
        fermoDa: 0,
        persoDa: 0,
        motivo: 'nessuno',
        motivoDa: performance.now(),
      };
      const video = h('video', { class: 'tf-video', playsinline: '', muted: '', autoplay: '' });
      const tela = h('canvas', { class: 'tf-tela', 'aria-hidden': 'true' });
      const lampo = h('div', { class: 'tf-lampo', 'aria-hidden': 'true' });
      const guida = h('div', { class: 'tf-guida', role: 'status', 'aria-live': 'polite' }, 'Avvio la fotocamera…');
      const latoEl = h('div', { class: 'tf-lato', hidden: true });
      const torciaBtn = h(
        'button',
        {
          type: 'button',
          class: 'tf-tb',
          hidden: true,
          'aria-pressed': 'false',
          'aria-label': 'Torcia',
          title: 'Torcia',
          onclick: () => usaTorcia(!st.torcia),
        },
        ic('bulb', 22),
      );
      const autoBtn = h(
        'button',
        {
          type: 'button',
          class: 'tf-auto on',
          'aria-pressed': 'true',
          onclick: () => {
            st.auto = !st.auto;
            autoBtn.classList.toggle('on', st.auto);
            autoBtn.setAttribute('aria-pressed', st.auto);
            autoBtn.lastChild.textContent = st.auto ? 'Automatico' : 'Manuale';
          },
        },
        ic('spark', 16),
        h('span', {}, 'Automatico'),
      );
      const modi = h(
        'div',
        { class: 'tf-modi', role: 'radiogroup', 'aria-label': 'Che cosa inquadri' },
        MODI.map(([k, t, i]) => h('button', { type: 'button', role: 'radio', class: 'tf-modo', 'data-m': k, onclick: () => cambiaModo(k) }, ic(i, 16), t)),
      );
      const miniatura = h('div', { class: 'tf-mini', 'aria-hidden': 'true' });
      const conta = h('span', { class: 'tf-conta' }, '0');
      const togliUltima = h(
        'button',
        {
          type: 'button',
          class: 'tf-tb tf-togli',
          hidden: true,
          'aria-label': 'Togli l’ultimo scatto',
          title: 'Togli l’ultimo scatto',
          onclick: () => togli(),
        },
        ic('back', 20),
      );
      const scattoBtn = h('button', { type: 'button', class: 'tf-scatto', 'aria-label': 'Scatta', onclick: () => scatta(true) }, h('i'));
      const fineBtn = h(
        'button',
        { type: 'button', class: 'btn primary tf-fine', disabled: true, onclick: () => fine() },
        ic('check', 18),
        h('span', {}, 'Fine'),
      );
      const chiudiBtn = h(
        'button',
        { type: 'button', class: 'tf-tb', 'aria-label': 'Chiudi lo scanner', title: 'Chiudi', onclick: () => chiudi({ annulla: true }) },
        ic('x', 22),
      );
      const box = h(
        'div',
        { class: 'tf-scanner', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Scanner' },
        h('div', { class: 'tf-alto' }, chiudiBtn, modi, torciaBtn),
        h('div', { class: 'tf-vista' }, video, tela, lampo, h('div', { class: 'tf-sopra' }, guida, latoEl, autoBtn)),
        h('div', { class: 'tf-basso' }, h('div', { class: 'tf-sx' }, miniatura, conta, togliUltima), scattoBtn, fineBtn),
      );
      Object.assign(st, { box, video, tela, lampo, guidaEl: guida, latoEl, torciaBtn, autoBtn, modi, miniatura, conta, togliUltima, fineBtn, scattoBtn });
      document.body.append(box);
      document.documentElement.classList.add('tf-aperto');
      cambiaModo(modo, true);
      st.offCan = can.on((t, x) => {
        if (t === 'chiuso') {
          toast('Collegamento con il computer interrotto', 'error');
          chiudi({ annulla: true, muto: true });
        }
        if (t === 'file' && x.dir === 'out' && x.interno) aggiornaConta();
      });
      st.tasto = e => {
        if (e.key === 'Escape') chiudi({ annulla: true });
      };
      document.addEventListener('keydown', st.tasto);
      try {
        st.flusso = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
          audio: false,
        });
      } catch (e) {
        chiudi({ annulla: true, muto: true });
        toast(
          e.name === 'NotAllowedError' ? 'Permesso della fotocamera negato: concedilo nelle impostazioni del browser' : 'Fotocamera non disponibile',
          'error',
        );
        return;
      }
      if (!st) {
        return;
      }
      video.srcObject = st.flusso;
      await video.play().catch(() => {});
      st.traccia = st.flusso.getVideoTracks()[0];
      try {
        const cap = st.traccia.getCapabilities?.() || {};
        if (cap.torch) torciaBtn.hidden = false;
        if ((cap.focusMode || []).includes('continuous')) st.traccia.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      } catch {}
      // la foto vera (dove c'è): senza lampo, alla risoluzione più alta
      try {
        if (typeof ImageCapture !== 'undefined') {
          st.ic = new ImageCapture(st.traccia);
          st.icOpz = {};
          st.ic
            .getPhotoCapabilities()
            .then(c => {
              if ((c.fillLightMode || []).includes('off')) st.icOpz.fillLightMode = 'off';
              if (c.imageWidth?.max) st.icOpz.imageWidth = c.imageWidth.max;
            })
            .catch(() => {});
        }
      } catch {}
      prendiSchermo();
      st.visib = () => {
        if (document.visibilityState === 'visible') prendiSchermo();
      };
      document.addEventListener('visibilitychange', st.visib);
      giro();
    }
    async function prendiSchermo() {
      try {
        if ('wakeLock' in navigator && st) st.wl = await navigator.wakeLock.request('screen');
      } catch {}
    }
    function usaTorcia(on) {
      if (!st?.traccia) return;
      st.traccia
        .applyConstraints({ advanced: [{ torch: on }] })
        .then(() => {
          if (!st) return;
          st.torcia = on;
          st.torciaBtn.setAttribute('aria-pressed', on);
        })
        .catch(() => toast('Torcia non disponibile', 'error'));
    }
    function cambiaModo(k, primo) {
      st.modo = k;
      st.lato = 'fronte';
      st.armato = true;
      st.storia = [];
      st.modi.querySelectorAll('.tf-modo').forEach(b => {
        const on = b.dataset.m === k;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on);
      });
      st.autoBtn.hidden = k === 'foto';
      aggiornaLato();
      if (!primo) guida(k === 'foto' ? 'Inquadra e scatta' : 'Inquadra il foglio');
    }
    function aggiornaLato() {
      const el = st.latoEl;
      if (st.modo === 'documento') {
        el.hidden = false;
        el.textContent = st.lato === 'fronte' ? 'Fronte del documento' : 'Ora il retro';
      } else if (st.modo === 'libro') {
        el.hidden = false;
        el.textContent = 'Libro aperto: due pagine per scatto';
      } else if (st.modo === 'scontrino') {
        el.hidden = false;
        el.textContent = 'Scontrino intero, anche lungo';
      } else el.hidden = true;
    }
    function guida(t) {
      if (st.guidaEl.textContent !== t) st.guidaEl.textContent = t;
    }
    // ogni ~90 ms: rilevamento, guida, scatto automatico
    const PIC = document.createElement('canvas'),
      NIT = document.createElement('canvas');
    function giro() {
      if (!st || !st.vivo) return;
      const v = st.video,
        prossimo = () => {
          if (!st || !st.vivo) return;
          if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => setTimeout(giro, 60));
          else setTimeout(giro, 90);
        };
      try {
        if (v.readyState >= 2 && v.videoWidth) passo();
      } catch (e) {
        console.warn(e);
      }
      prossimo();
    }
    function grigi(cv, src, sx, sy, sw, sh, w, hh) {
      cv.width = w;
      cv.height = hh;
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(src, sx, sy, sw, sh, 0, 0, w, hh);
      const d = g.getImageData(0, 0, w, hh).data,
        out = new Uint8Array(w * hh);
      for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
      return out;
    }
    function passo() {
      const v = st.video,
        vw = v.videoWidth,
        vh = v.videoHeight,
        t = performance.now();
      const k = 192 / Math.max(vw, vh),
        w = Math.max(16, Math.round(vw * k)),
        hh = Math.max(16, Math.round(vh * k));
      const g = grigi(PIC, v, 0, 0, vw, vh, w, hh);
      st.ultimoG = { g, w, hh };
      if (st.modo === 'foto') {
        st.q = null;
        disegna(null, 0);
        guida('Inquadra e scatta');
        return;
      }
      const r = rileva(g, w, hh, { stretto: st.modo === 'scontrino' });
      if (r.quad) {
        st.persoDa = 0;
        const prima = st.storia.length ? st.storia[st.storia.length - 1].q : null;
        const mossa = prima ? Math.max(...r.quad.map((p, i) => Math.hypot(p[0] - prima[i][0], p[1] - prima[i][1]))) : 1;
        st.storia.push({ t, q: r.quad });
        while (st.storia.length && t - st.storia[0].t > 1500) st.storia.shift();
        if (mossa > 0.025) st.fermoDa = t;
        st.q = r.quad;
        // la nitidezza al centro del foglio, sui pixel veri della fotocamera
        const cx = (r.quad.reduce((s, p) => s + p[0], 0) / 4) * vw,
          cy = (r.quad.reduce((s, p) => s + p[1], 0) / 4) * vh,
          L = Math.min(256, vw >> 2, vh >> 2);
        const n = nitidezza(
          grigi(NIT, v, Math.max(0, Math.min(vw - L, cx - L / 2)), Math.max(0, Math.min(vh - L, cy - L / 2)), L, L, Math.min(L, 160), Math.min(L, 160)),
          Math.min(L, 160),
          Math.min(L, 160),
        );
        st.picco = Math.max(st.picco * 0.97, n);
        const fermo = t - st.fermoDa,
          nitido = n >= st.picco * 0.72 && n > 4;
        // dopo uno scatto: si riparte quando il foglio cambia (contenuto diverso, spostato o tolto)
        if (!st.armato && st.rif) {
          const sp = Math.max(...r.quad.map((p, i) => Math.hypot(p[0] - st.rif.q[i][0], p[1] - st.rif.q[i][1])));
          if (sp > 0.08 || diff(g, st.rif.g) > 16) st.armato = true;
        }
        const pronto = st.armato && fermo > 650 && nitido && t - st.ultimo > 1200 && !st.scatto;
        disegna(r.quad, st.armato ? Math.min(1, fermo / 650) : 0);
        if (!st.armato)
          guida(st.modo === 'libro' ? 'Volta pagina' : st.modo === 'documento' && st.lato === 'retro' ? 'Gira il documento' : 'Metti il foglio successivo');
        else if (!st.auto) guida('Tocca il pulsante per scattare');
        else if (fermo < 650) guida('Tieni fermo…');
        else if (!nitido) guida('Messa a fuoco…');
        if (pronto && st.auto) scatta(false);
      } else {
        if (!st.persoDa) st.persoDa = t;
        if (t - st.persoDa > 450) {
          st.armato = true;
          st.q = null;
          st.storia = [];
        }
        disegna(null, 0);
        if (r.motivo !== st.motivo) {
          st.motivo = r.motivo;
          st.motivoDa = t;
        }
        // il consiglio cambia solo se resta valido per un attimo (niente scritte che lampeggiano)
        if (t - st.motivoDa > 500)
          guida(r.motivo === 'buio' && !st.torcia && !st.torciaBtn.hidden ? 'Più luce: accendi la torcia' : SUGG[r.motivo] || SUGG.nessuno);
      }
    }
    function diff(a, b) {
      if (!b || a.length !== b.length) return 255;
      let s = 0;
      for (let i = 0; i < a.length; i += 3) s += Math.abs(a[i] - b[i]);
      return s / (a.length / 3);
    }
    // il bordo del foglio sopra il video (con «contain», ciò che si vede è ciò che si scatta)
    function disegna(q, avanzamento) {
      const c = st.tela,
        r = c.getBoundingClientRect(),
        dpr = Math.min(2, devicePixelRatio || 1),
        W = Math.round(r.width * dpr),
        H = Math.round(r.height * dpr);
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
      }
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      if (!q) {
        st.qv = null;
        return;
      }
      const vw = st.video.videoWidth,
        vh = st.video.videoHeight,
        s = Math.min(W / vw, H / vh),
        ox = (W - vw * s) / 2,
        oy = (H - vh * s) / 2;
      const P = q.map(([x, y]) => [ox + x * vw * s, oy + y * vh * s]);
      st.qv = st.qv ? st.qv.map((p, i) => [p[0] + (P[i][0] - p[0]) * 0.55, p[1] + (P[i][1] - p[1]) * 0.55]) : P;
      g.beginPath();
      st.qv.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fillStyle = `rgba(14,165,233,${0.12 + 0.22 * avanzamento})`;
      g.fill();
      g.lineWidth = 3 * dpr;
      g.strokeStyle = avanzamento >= 1 ? '#22C55E' : '#38BDF8';
      g.stroke();
      for (const [x, y] of st.qv) {
        g.beginPath();
        g.arc(x, y, 6 * dpr, 0, Math.PI * 2);
        g.fillStyle = '#fff';
        g.fill();
      }
    }
    // lo scatto: la foto intera (la più grande che la fotocamera dà) con il bordo trovato come suggerimento per il computer
    async function scatta(manuale) {
      if (!st || st.scatto) return;
      const v = st.video,
        vw = v.videoWidth,
        vh = v.videoHeight;
      if (!vw) return;
      st.scatto = true;
      st.ultimo = performance.now();
      const q = st.q,
        modo = st.modo,
        lato = st.lato,
        g0 = st.ultimoG;
      try {
        st.lampo.classList.remove('via');
        void st.lampo.offsetWidth;
        st.lampo.classList.add('via');
        vibra(35);
        const c = document.createElement('canvas');
        c.width = vw;
        c.height = vh;
        c.getContext('2d').drawImage(v, 0, 0);
        let blob = null,
          quad = q;
        // fotocamere che danno poco video (molti Android a 1080p): la foto vera ha più pixel; il suggerimento del bordo
        // vale solo se la foto ha la stessa forma del video
        if (st.ic && Math.min(vw, vh) < 1400) {
          try {
            const ph = await Promise.race([st.ic.takePhoto(st.icOpz).catch(() => st.ic.takePhoto()), attesa(3500).then(() => null)]);
            if (ph && ph.size > 50000) {
              const bm = await createImageBitmap(ph);
              const ok = Math.abs(bm.width / bm.height - vw / vh) < 0.03 && Math.min(bm.width, bm.height) > Math.min(vw, vh);
              bm.close?.();
              if (ok) blob = ph;
            }
          } catch {}
        }
        if (!blob) blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
        c.width = c.height = 0;
        if (!st || !blob) return;
        st.n++;
        const nome = `${modo === 'documento' ? 'documento-' + lato : modo === 'foto' ? 'foto' : 'pagina'}-${st.n}.jpg`;
        const f = new File([blob], nome, { type: 'image/jpeg', lastModified: Date.now() });
        const meta = { rid: st.rid, n: st.n, modo, lato: modo === 'documento' ? lato : undefined, quad: quad || null };
        st.can.invia([f], { interno: true, meta });
        st.inviate.push({ n: st.n, f });
        // dopo lo scatto si aspetta un foglio diverso (se il foglio era stato trovato)
        st.rif = g0 && q ? { g: g0.g, q } : null;
        st.armato = !q;
        if (modo === 'documento') {
          st.lato = lato === 'fronte' ? 'retro' : 'fronte';
          aggiornaLato();
        }
        mini(blob);
        aggiornaConta();
        guida(modo === 'foto' ? 'Foto inviata' : 'Fatto!');
      } catch (e) {
        console.warn(e);
        toast('Scatto non riuscito: riprova', 'error');
      } finally {
        if (st) st.scatto = false;
      }
    }
    function mini(blob) {
      const u = URL.createObjectURL(blob),
        im = h('img', { alt: '', src: u, onload: () => setTimeout(() => URL.revokeObjectURL(u), 1000) });
      st.miniatura.replaceChildren(im);
      st.miniatura.classList.remove('arriva');
      void st.miniatura.offsetWidth;
      st.miniatura.classList.add('arriva');
    }
    function aggiornaConta() {
      if (!st) return;
      const out = st.can.file.filter(x => x.dir === 'out' && x.interno && st.inviate.some(y => y.f === x.f));
      const ok = out.filter(x => x.stato === 'consegnato').length;
      st.conta.textContent = String(st.inviate.length);
      st.conta.title = `${ok} di ${st.inviate.length} arrivate al computer`;
      st.fineBtn.disabled = !st.inviate.length;
      st.fineBtn.lastChild.textContent = st.inviate.length ? `Fine (${st.inviate.length})` : 'Fine';
      st.togliUltima.hidden = !st.inviate.length;
      if (st.finito) st.finito(out, ok);
    }
    function togli() {
      const u = st.inviate.pop();
      if (!u) return;
      st.can.manda({ t: 'pag-via', id: st.rid, n: u.n });
      if (st.modo === 'documento') {
        st.lato = st.lato === 'fronte' ? 'retro' : 'fronte';
        aggiornaLato();
      }
      const prima = st.inviate[st.inviate.length - 1];
      if (prima) mini(prima.f);
      else st.miniatura.replaceChildren();
      st.armato = true;
      aggiornaConta();
      toast('Ultimo scatto tolto');
    }
    function ferma() {
      if (!st) return;
      st.vivo = false;
      st.flusso?.getTracks().forEach(t => t.stop());
      st.wl?.release?.();
      st.offCan?.();
      document.removeEventListener('keydown', st.tasto);
      document.removeEventListener('visibilitychange', st.visib);
    }
    function chiudi({ annulla = false, muto = false } = {}) {
      if (!st) return;
      const s = st;
      if (annulla && s.inviate.length && !muto) {
        if (
          !confirm(
            `Chiudere lo scanner? ${s.inviate.length === 1 ? 'La pagina già mandata resta' : `Le ${s.inviate.length} pagine già mandate restano`} sul computer.`,
          )
        )
          return;
      }
      ferma();
      s.box.remove();
      document.documentElement.classList.remove('tf-aperto');
      st = null;
      if (annulla) s.can.manda({ t: 'scan-chiuso', id: s.rid, n: s.inviate.length });
    }
    // «Fine»: il computer impagina; qui si aspetta che tutte le foto siano arrivate
    function fine() {
      if (!st || !st.inviate.length) return;
      const s = st;
      s.can.manda({ t: 'scan-fine', id: s.rid, n: s.inviate.length });
      ferma();
      const stato = h('p', { class: 'tf-fatto-s', role: 'status', 'aria-live': 'polite' });
      const ok = h(
        'div',
        { class: 'tf-fatto' },
        h('span', { class: 'tf-fatto-ic' }, ic('check', 34, 2.6)),
        h('h2', {}, s.inviate.length === 1 ? 'Una pagina al computer' : `${s.inviate.length} pagine al computer`),
        stato,
        h(
          'div',
          { class: 'tf-fatto-b' },
          h('button', { type: 'button', class: 'btn primary big', onclick: () => via() }, 'Chiudi'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn big',
              onclick: () => {
                via();
                apri(s.can, { rid: 0, modo: s.modo });
              },
            },
            ic('camera', 18),
            'Scansiona altro',
          ),
        ),
      );
      const via = () => {
        s.offCan?.();
        s.box.remove();
        document.documentElement.classList.remove('tf-aperto');
        if (st === s) st = null;
      };
      s.box.replaceChildren(ok);
      s.finito = (out, n) => {
        stato.textContent = n >= s.inviate.length ? 'Arrivate tutte, identiche. Il computer le sta impaginando.' : `In invio: ${n} di ${s.inviate.length}…`;
      };
      st = s;
      st.vivo = false;
      aggiornaConta();
      st.offCan = s.can.on((t, x) => {
        if (t === 'file' && x.dir === 'out' && x.interno) aggiornaConta();
      });
    }
    function chiusoDalComputer(m) {
      if (!st || (m.id && st.rid !== m.id)) return;
      if (st.vivo) {
        ferma();
        st.box.remove();
        document.documentElement.classList.remove('tf-aperto');
        st = null;
        toast(m.esito === 'fatto' ? 'Fatto: le pagine sono sul computer' : 'Il computer ha chiuso la richiesta');
      }
    }
    function adotta(m) {
      if (st) {
        st.rid = m.id;
        if (m.cosa === 'foto' && st.modo !== 'foto') cambiaModo('foto');
      }
    }
    return {
      apri,
      chiusoDalComputer,
      adotta,
      get aperto() {
        return !!st && st.vivo;
      },
      _rileva: rileva,
    };
  })();

  /* ---------- la firma: tratti in coordinate del foglio (larghezza = 1), stessa resa sul telefono e sul computer ----------
     Il foglio ha sempre proporzione 2:1 (girando il telefono cambia solo la grandezza, non la forma). Lo spessore
     segue la velocità del dito, come una penna vera; il computer ridisegna i tratti a 1600 px, quindi la firma è
     nitida a qualsiasi grandezza e ha lo sfondo trasparente. */
  const FIRMA_AR = 2;
  function disegnaTratti(g, tratti, W, colore) {
    g.strokeStyle = g.fillStyle = colore;
    g.lineCap = g.lineJoin = 'round';
    for (const s of tratti) {
      if (s.length < 2) continue;
      if (s.length === 2) {
        g.beginPath();
        g.arc(s[0] * W, s[1] * W, 0.0045 * W, 0, 7);
        g.fill();
        continue;
      }
      for (let i = 2; i < s.length; i += 2) disegnaPezzo(g, s, i, W);
    }
  }
  // il pezzo che finisce nel punto i (indici pari): curva tra i punti medi, spessore dalla velocità
  function disegnaPezzo(g, s, i, W) {
    const qx = s[i - 2],
      qy = s[i - 1],
      px = s[i],
      py = s[i + 1],
      v = Math.hypot(px - qx, py - qy);
    g.lineWidth = Math.min(0.0089, Math.max(0.0039, 0.0089 - v * 0.06)) * W;
    g.beginPath();
    if (i >= 4) {
      const ox = s[i - 4],
        oy = s[i - 3];
      g.moveTo(((ox + qx) / 2) * W, ((oy + qy) / 2) * W);
      g.quadraticCurveTo(qx * W, qy * W, ((qx + px) / 2) * W, ((qy + py) / 2) * W);
    } else {
      g.moveTo(qx * W, qy * W);
      g.lineTo(px * W, py * W);
    }
    g.stroke();
  }
  const trattiValidi = x =>
    Array.isArray(x) && x.length <= 400 && x.every(s => Array.isArray(s) && s.length <= 4000 && s.every(n => typeof n === 'number' && n >= -0.2 && n <= 1.2));

  const Firma = (() => {
    let st = null;
    function apri(can, m) {
      if (st) chiudi({ muto: true });
      const tela = h('canvas', { class: 'tf-firma-tela', role: 'img', 'aria-label': 'Spazio per la firma: firma con il dito' });
      const foglio = h(
        'div',
        { class: 'sig-foglio tf-firma-foglio' },
        tela,
        h('span', { class: 'sig-x', 'aria-hidden': 'true' }, '×'),
        h('span', { class: 'sig-riga', 'aria-hidden': 'true' }),
      );
      const indietro = h(
        'button',
        {
          type: 'button',
          class: 'tf-tb',
          disabled: true,
          'aria-label': 'Togli l’ultimo tratto',
          title: 'Togli l’ultimo tratto',
          onclick: () => {
            st.tratti.pop();
            ridisegna();
            manda(true);
          },
        },
        ic('undo', 20),
      );
      const cancella = h(
        'button',
        {
          type: 'button',
          class: 'btn big tf-firma-canc',
          disabled: true,
          onclick: () => {
            st.tratti = [];
            ridisegna();
            manda(true);
          },
        },
        'Cancella',
      );
      const fatto = h('button', { type: 'button', class: 'btn primary big tf-firma-ok', disabled: true, onclick: () => fine() }, ic('check', 18), 'Fatto');
      const box = h(
        'div',
        { class: 'tf-firma', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tf-firma-t' },
        h(
          'div',
          { class: 'tf-alto' },
          h(
            'button',
            { type: 'button', class: 'tf-tb', 'aria-label': 'Chiudi senza firmare', title: 'Chiudi', onclick: () => chiudi({ no: true }) },
            ic('x', 22),
          ),
          h('div', { class: 'tf-firma-testa' }, h('b', { id: 'tf-firma-t' }, 'Firma qui'), h('span', {}, 'La vedi subito sul computer')),
          indietro,
        ),
        h('div', { class: 'tf-firma-area' }, foglio),
        h('p', { class: 'tf-firma-aiuto' }, 'Firma con il dito, come su carta. Gira il telefono in orizzontale per avere più spazio.'),
        h('div', { class: 'tf-firma-basso' }, cancella, fatto),
      );
      st = { can, rid: m.id, tratti: [], box, tela, foglio, indietro, cancella, fatto, inviato: 0, attesa: 0 };
      document.body.append(box);
      document.documentElement.classList.add('tf-aperto');
      const s = st;
      s.misura = () => {
        const ar = box.querySelector('.tf-firma-area'),
          cs = getComputedStyle(ar);
        const aw = ar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
          ah = ar.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        const W = Math.max(120, Math.min(aw, ah * FIRMA_AR)),
          H = W / FIRMA_AR,
          dpr = Math.min(3, devicePixelRatio || 1);
        foglio.style.width = W + 'px';
        foglio.style.height = H + 'px';
        tela.width = Math.round(W * dpr);
        tela.height = Math.round(H * dpr);
        s.W = W;
        s.dpr = dpr;
        ridisegna();
      };
      s.ro = new ResizeObserver(() => s.misura());
      s.ro.observe(box.querySelector('.tf-firma-area'));
      let cur = null;
      // il dito può uscire dal foglio (il puntatore resta catturato): il tratto si ferma al bordo, così il computer lo accetta sempre
      const dentro = (v, max) => Math.min(max + 0.02, Math.max(-0.02, v));
      const punto = e => {
        const r = tela.getBoundingClientRect();
        return [Math.round(dentro((e.clientX - r.left) / s.W, 1) * 1e4) / 1e4, Math.round(dentro((e.clientY - r.top) / s.W, 1 / FIRMA_AR) * 1e4) / 1e4];
      };
      tela.addEventListener('pointerdown', e => {
        if (cur || s.tratti.length >= 400) return;
        tela.setPointerCapture(e.pointerId);
        cur = { id: e.pointerId, s: punto(e) };
        s.tratti.push(cur.s);
        ridisegna();
        manda();
        e.preventDefault();
      });
      tela.addEventListener('pointermove', e => {
        if (!cur || e.pointerId !== cur.id) return;
        for (const ev of e.getCoalescedEvents?.() || [e]) {
          const [x, y] = punto(ev),
            q = cur.s;
          if (q.length >= 4000 || Math.hypot(x - q[q.length - 2], y - q[q.length - 1]) < 0.002) continue; // gli stessi limiti che il computer accetta
          q.push(x, y);
          const g = tela.getContext('2d');
          g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
          g.strokeStyle = '#0B1F66';
          g.lineCap = g.lineJoin = 'round';
          disegnaPezzo(g, q, q.length - 2, s.W);
        }
        manda();
      });
      const su = e => {
        if (!cur || e.pointerId !== cur.id) return;
        cur = null;
        ridisegna();
        manda(true);
      };
      tela.addEventListener('pointerup', su);
      tela.addEventListener('pointercancel', su);
      s.offCan = can.on(t => {
        if (t === 'chiuso') {
          toast('Collegamento con il computer interrotto', 'error');
          chiudi({ muto: true });
        }
      });
      s.tasto = e => {
        if (e.key === 'Escape') chiudi({ no: true });
      };
      document.addEventListener('keydown', s.tasto);
      requestAnimationFrame(() => s.misura());
      vibra(30);
    }
    function ridisegna() {
      const s = st;
      if (!s || !s.W) return;
      const g = s.tela.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, s.tela.width, s.tela.height);
      g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
      disegnaTratti(g, s.tratti, s.W, '#0B1F66');
      const vuoto = !s.tratti.length;
      s.indietro.disabled = s.cancella.disabled = s.fatto.disabled = vuoto;
    }
    // al computer i tratti interi, al massimo ~16 volte al secondo mentre si firma (e subito a ogni tratto finito)
    function manda(subito = false) {
      const s = st;
      if (!s) return;
      const via = () => {
        s.attesa = 0;
        s.inviato = performance.now();
        s.can.manda({ t: 'firma', id: s.rid, tratti: s.tratti });
      };
      if (subito) {
        clearTimeout(s.attesa);
        via();
        return;
      }
      if (s.attesa) return;
      const dopo = Math.max(0, 60 - (performance.now() - s.inviato));
      s.attesa = setTimeout(via, dopo);
    }
    function fine() {
      const s = st;
      if (!s || !s.tratti.length) return;
      clearTimeout(s.attesa);
      s.can.manda({ t: 'firma-fine', id: s.rid, tratti: s.tratti });
      const ok = h(
        'div',
        { class: 'tf-fatto' },
        h('span', { class: 'tf-fatto-ic' }, ic('check', 34, 2.6)),
        h('h2', {}, 'Firma mandata'),
        h('p', { class: 'tf-fatto-s' }, `È su ${s.can.nomeAltro || 'il computer'}, pronta da mettere nel documento.`),
        h('div', { class: 'tf-fatto-b' }, h('button', { type: 'button', class: 'btn primary big', onclick: () => chiudi({ muto: true }) }, 'Chiudi')),
      );
      s.box.replaceChildren(ok);
      s.ro.disconnect();
      s.finita = true;
      setTimeout(() => {
        if (st === s) chiudi({ muto: true });
      }, 2500);
    }
    function chiudi({ no = false, muto = false } = {}) {
      const s = st;
      if (!s) return;
      st = null;
      clearTimeout(s.attesa);
      s.ro.disconnect();
      s.offCan?.();
      document.removeEventListener('keydown', s.tasto);
      s.box.remove();
      document.documentElement.classList.remove('tf-aperto');
      if (no && !s.finita) s.can.manda({ t: 'chiedi-no', id: s.rid });
      void muto;
    }
    function chiusoDalComputer(m) {
      if (st && (!m.id || st.rid === m.id) && !st.finita) {
        chiudi({ muto: true });
        toast(m.esito === 'fatto' ? 'Fatto: la firma è sul computer' : 'Il computer ha chiuso la richiesta');
      }
    }
    return {
      apri,
      chiusoDalComputer,
      get aperto() {
        return !!st;
      },
    };
  })();

  /* =====================================================================
     COMPUTER: la richiesta, le pagine che arrivano, il PDF
     ===================================================================== */
  const RICHIESTE = new Map();
  let nRich = 0;
  const LIBERE = new WeakMap();
  const liberaDi = can => {
    let r = LIBERE.get(can);
    if (!r) {
      r = raccoltaLibera(can);
      LIBERE.set(can, r);
    }
    return r;
  };
  function paginaArrivata(can, x) {
    const m = x.meta || {};
    if (x._preso) return;
    x._preso = true;
    const r = (m.rid && RICHIESTE.get(m.rid)) || liberaDi(can);
    if (x.stato !== 'arrivato') {
      r.errore?.(`la pagina ${m.n || ''} è arrivata diversa: rifai lo scatto`);
      return;
    }
    r.raccolta.aggiungi(x.file, m);
  }

  /* ---------- le pagine: ritaglio e pulizia sul computer, a piena risoluzione ---------- */
  class Raccolta {
    constructor({ colore = 'color', quando = () => {} } = {}) {
      this.pag = [];
      this.colore = colore;
      this.quando = quando;
      this.seq = 0;
    }
    aggiungi(file, meta = {}) {
      const p = { id: ++this.seq, file, meta, stato: 'lavoro', parti: [], rot: 0 };
      this.pag.push(p);
      this.quando();
      this._lavora(p);
      return p;
    }
    togli(p) {
      this.pag = this.pag.filter(x => x !== p);
      p.parti.forEach(x => x.url && URL.revokeObjectURL(x.url));
      this.quando();
    }
    togliN(n) {
      const p = this.pag.find(x => x.meta.n === n);
      if (p) this.togli(p);
    }
    gira(p) {
      p.rot = (p.rot + 90) % 360;
      this.quando();
    }
    get pronte() {
      return this.pag.every(p => p.stato !== 'lavoro');
    }
    imposta(colore) {
      if (colore === this.colore) return;
      this.colore = colore;
      for (const p of this.pag)
        if (p.meta.modo !== 'foto') {
          p.stato = 'lavoro';
          this._lavora(p);
        }
      this.quando();
    }
    async _lavora(p) {
      const giro = (p.giro = (p.giro || 0) + 1),
        colore = this.colore;
      try {
        const parti = await elabora(p.file, p.meta, colore);
        if (giro !== p.giro || !this.pag.includes(p)) {
          parti.forEach(x => x.url && URL.revokeObjectURL(x.url));
          return;
        }
        p.parti.forEach(x => x.url && URL.revokeObjectURL(x.url));
        p.parti = parti;
        p.stato = 'pronta';
      } catch (e) {
        console.warn(e);
        if (giro === p.giro) {
          p.stato = 'errore';
          p.errore = e.message;
        }
      }
      this.quando();
    }
    // le parti in ordine (Libro: due per scatto; Documento: fronte e retro insieme)
    elenco() {
      const out = [];
      for (const p of this.pag) for (const x of p.parti) out.push({ ...x, rot: p.rot, modo: p.meta.modo, lato: p.meta.lato });
      return out;
    }
    chiudi() {
      for (const p of this.pag) p.parti.forEach(x => x.url && URL.revokeObjectURL(x.url));
      this.pag = [];
    }
  }
  async function elabora(file, meta, colore) {
    const bmp = await createImageBitmap(file);
    if (meta.modo === 'foto') {
      const w = bmp.width,
        hh = bmp.height;
      const url = await anteprima(bmp);
      bmp.close?.();
      return [{ blob: file, tipo: 'image/jpeg', w, hh, url }];
    }
    const opts = { mode: colore, crop: 'auto', deskew: true, maxSide: meta.modo === 'scontrino' ? 3200 : 2480, minSide: colore === 'bw' ? 2339 : 0 };
    let r = await ScanWork.run(bmp, opts, 'bitmap');
    // il motore preciso non trova il bordo (foglio bianco su piano chiaro): vale quello visto dal telefono
    if (!r.quad && Array.isArray(meta.quad) && meta.quad.length === 4) {
      r.bmp.close?.();
      r = await ScanWork.run(await createImageBitmap(file), { ...opts, crop: meta.quad }, 'bitmap');
    }
    const src = r.bmp,
      pezzi = [];
    if (meta.modo === 'libro' && src.width > src.height * 1.08) {
      const m = Math.round(src.width / 2);
      pezzi.push([0, 0, m, src.height], [m, 0, src.width - m, src.height]);
    } else pezzi.push([0, 0, src.width, src.height]);
    const out = [];
    for (const [x, y, w, hh] of pezzi) {
      const c = new OffscreenCanvas(w, hh);
      c.getContext('2d').drawImage(src, x, y, w, hh, 0, 0, w, hh);
      const tipo = colore === 'bw' ? 'image/png' : 'image/jpeg',
        blob = await c.convertToBlob({ type: tipo, quality: 0.86 });
      out.push({ blob, tipo, w, hh, url: await anteprima(c) });
    }
    src.close?.();
    return out;
  }
  async function anteprima(src) {
    const k = 260 / Math.max(src.width, src.height),
      c = new OffscreenCanvas(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, c.width, c.height);
    return URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }));
  }
  const nomeScansione = () => {
    const d = new Date();
    return `Scansione ${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
  };
  // il PDF: A4 nel verso della pagina; scontrini alla loro misura (200 dpi); documento d'identità fronte e retro su un A4 a grandezza vera
  async function inPdf(raccolta) {
    await librerie('pdflib');
    const pdf = await PDFDocument.create(),
      L = raccolta.elenco();
    const emb = async x =>
      x.tipo === 'image/png' ? pdf.embedPng(new Uint8Array(await x.blob.arrayBuffer())) : pdf.embedJpg(new Uint8Array(await x.blob.arrayBuffer()));
    for (let i = 0; i < L.length; i++) {
      const x = L[i];
      if (x.modo === 'documento') {
        // fronte e retro (quando c'è) sulla stessa pagina, 85,6 mm di larghezza come la tessera vera
        const y = L[i + 1] && L[i + 1].modo === 'documento' && x.lato === 'fronte' && L[i + 1].lato === 'retro' ? L[++i] : null;
        const page = pdf.addPage([595.28, 841.89]),
          mm = 72 / 25.4;
        let top = 841.89 - (70 * mm) / 2.2;
        for (const z of [x, y].filter(Boolean)) {
          const im = await emb(z),
            ruota = z.rot % 180 !== 0,
            ar = ruota ? z.hh / z.w : z.w / z.hh,
            W = (ar >= 1 ? 85.6 : 54) * mm,
            H = W / ar;
          const xx = (595.28 - W) / 2;
          top -= H;
          disegnaRuotata(page, im, xx, top, W, H, z.rot);
          top -= 14 * mm;
        }
        continue;
      }
      const ruota = x.rot % 180 !== 0,
        iw = ruota ? x.hh : x.w,
        ih = ruota ? x.w : x.hh;
      const [PW, PH] = x.modo === 'scontrino' ? [(iw / 200) * 72, (ih / 200) * 72] : iw > ih ? [841.89, 595.28] : [595.28, 841.89];
      const page = pdf.addPage([PW, PH]),
        im = await emb(x);
      const k = Math.min(PW / iw, PH / ih),
        dw = iw * k,
        dh = ih * k;
      disegnaRuotata(page, im, (PW - dw) / 2, (PH - dh) / 2, dw, dh, x.rot);
    }
    return new File([await saveDoc(pdf)], nomeScansione() + '.pdf', { type: 'application/pdf' });
  }
  // un'immagine nel riquadro (x, y, w, h) della pagina, girata di 0/90/180/270 gradi
  function disegnaRuotata(page, im, x, y, w, hh, rot) {
    if (!rot) return page.drawImage(im, { x, y, width: w, height: hh });
    const r = ((rot % 360) + 360) % 360;
    if (r === 90) page.drawImage(im, { x, y: y + hh, width: hh, height: w, rotate: degrees(-90) });
    else if (r === 180) page.drawImage(im, { x: x + w, y: y + hh, width: w, height: hh, rotate: degrees(180) });
    else page.drawImage(im, { x: x + w, y, width: hh, height: w, rotate: degrees(90) });
  }
  async function inImmagini(raccolta) {
    const L = raccolta.elenco(),
      base = nomeScansione(),
      out = [];
    for (let i = 0; i < L.length; i++) {
      const x = L[i];
      let blob = x.blob,
        tipo = x.tipo;
      if (x.rot) {
        const bm = await createImageBitmap(x.blob),
          r = x.rot % 180 !== 0,
          c = new OffscreenCanvas(r ? bm.height : bm.width, r ? bm.width : bm.height),
          g = c.getContext('2d');
        g.translate(c.width / 2, c.height / 2);
        g.rotate((x.rot * Math.PI) / 180);
        g.drawImage(bm, -bm.width / 2, -bm.height / 2);
        bm.close?.();
        blob = await c.convertToBlob({ type: tipo, quality: 0.9 });
      }
      out.push(
        new File([blob], `${base}${L.length > 1 ? ' ' + String(i + 1).padStart(String(L.length).length, '0') : ''}.${tipo === 'image/png' ? 'png' : 'jpg'}`, {
          type: tipo,
        }),
      );
    }
    return out;
  }

  /* ---------- scansioni partite dal telefono senza richiesta: un PDF nell'elenco di Invia file ---------- */
  function raccoltaLibera(can) {
    const r = { raccolta: new Raccolta({ quando: () => {} }), attese: 0 };
    r.messaggio = async m => {
      if (m.t === 'pag-via') {
        r.raccolta.togliN(m.n);
        return;
      }
      if (m.t !== 'scan-fine' && !(m.t === 'scan-chiuso' && m.n)) return;
      const rac = r.raccolta;
      r.raccolta = new Raccolta({ quando: () => {} });
      // si aspetta che arrivino tutte (il telefono dice quante) e che siano pronte
      const fino = Date.now() + 120e3;
      while (Date.now() < fino && (rac.pag.length < m.n || !rac.pronte)) await attesa(250);
      if (!rac.pag.length) return;
      try {
        const f = await inPdf(rac);
        const x = {
          id: ++can.nId,
          dir: 'in',
          nome: f.name,
          size: f.size,
          tipo: f.type,
          fatti: f.size,
          t0: performance.now(),
          t1: performance.now(),
          file: f,
          stato: 'arrivato',
          verificato: true,
          scansione: true,
        };
        can.file.push(x);
        can._evento('file', x);
      } catch (e) {
        console.warn(e);
        toast('Non riesco a impaginare la scansione: ' + e.message, 'error');
      } finally {
        rac.chiudi();
      }
    };
    return r;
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

  return {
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
})();
