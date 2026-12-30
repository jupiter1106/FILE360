import { Stato, download, fmtSize, modal, toast } from './app/avvio.js';
import { Flow } from './app/documento-attivo.js';
import { aggiungiStile, h, ic } from './app/fondamenta.js';
import { handoff, nav } from './app/navigazione.js';
import { Novita } from './app/novita.js';
import { zipOutputs } from './app/risultato.js';
import { TOOLS } from './app/strumenti-elenco.js';
import STILE_DEL_MODULO from './stile/moduli/segnala.css';
aggiungiStile(STILE_DEL_MODULO, 'segnala');
/* ---------- Segnalazioni e idee ----------
   Chi usa file360 manda un problema, un'idea o una miglioria, anche con il file che non viene elaborato bene: diventa
   un caso di prova per migliorare. Tutto viene cifrato qui, nel browser, con la chiave pubblica di chi sviluppa file360
   (ECDH P-256 → AES-GCM a 256 bit): il servizio sul sito conserva solo dati illeggibili. Gli allegati escono dal
   dispositivo solo con questo invio, e solo se chi scrive li aggiunge. Chi sviluppa li legge dalla pagina «Segnalazioni
   ricevute», con la chiave privata che resta nel suo browser (con una copia di sicurezza da salvare). */
export const Segnala = (() => {
  const S = crypto.subtle,
    enc = new TextEncoder(),
    dec = new TextDecoder();
  const b64u = u8 => {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64u = t => {
    t = String(t).replace(/-/g, '+').replace(/_/g, '/');
    t += '==='.slice((t.length + 3) % 4);
    return Uint8Array.from(atob(t), c => c.charCodeAt(0));
  };
  const unisci = (...a) => {
    const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
    let i = 0;
    for (const x of a) {
      o.set(x, i);
      i += x.length;
    }
    return o;
  };
  const api = () => window.FILE360_SEGNALA_API || (/^https?:$/.test(location.protocol) ? location.origin + '/api/segnala/' : null);
  const PEZZO = 3.5 * 1024 * 1024,
    MAX_TESTO = 10000;
  const TIPI = [
    ['problema', 'Un problema', 'alert', 'Cosa è successo? Cosa ti aspettavi? Se puoi, allega il file che dà problemi.'],
    ['idea', 'Un’idea', 'bulb', 'Cosa ti piacerebbe poter fare con file360?'],
    ['miglioria', 'Una miglioria', 'spark', 'Cosa si potrebbe fare meglio, e dove?'],
    ['altro', 'Altro', 'comment', 'Scrivi pure.'],
  ];

  /* —— lato di chi scrive —— */
  let statoC = null,
    statoT = 0;
  async function stato() {
    if (!api()) return { attivo: false, motivo: 'locale' };
    if (statoC && Date.now() - statoT < 60e3) return statoC;
    try {
      const r = await fetch(api() + '?op=stato', { cache: 'no-store' });
      statoC = r.ok ? await r.json() : { attivo: false, motivo: 'servizio' };
    } catch {
      statoC = { attivo: false, motivo: 'rete' };
    }
    statoT = Date.now();
    return statoC;
  }
  async function cifratore(chiaveE) {
    const eph = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const pub = await S.importKey('jwk', chiaveE, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const k = await S.deriveKey({ name: 'ECDH', public: pub }, eph.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const raw = new Uint8Array(await S.exportKey('raw', eph.publicKey));
    return {
      raw,
      cifra: async u8 => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        return unisci(iv, new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, k, u8)));
      },
    };
  }
  const tecnico = (extra = {}) => ({
    versione: typeof Novita !== 'undefined' ? Novita.ultima.v : '',
    strumento: Stato.strumento || 'home',
    pagina: location.pathname + location.hash,
    browser: navigator.userAgent,
    lingua: navigator.language,
    schermo: `${screen.width}×${screen.height} @${devicePixelRatio}`,
    finestra: `${innerWidth}×${innerHeight}`,
    memoria: navigator.deviceMemory || null,
    processori: navigator.hardwareConcurrency || null,
    tema: document.documentElement.dataset.theme || 'auto',
    ...extra,
  });
  // manda: i pezzi cifrati degli allegati, poi la scheda (testo, contatto, dati tecnici, elenco dei file)
  async function manda({ tipo, testo, contatto, files, extra }, progresso = () => {}) {
    const st = await stato();
    if (!st.attivo) throw new Error('Le segnalazioni non sono ancora attive su questo sito.');
    const tot = files.reduce((a, f) => a + f.size, 0);
    if (tot > (st.limiti?.perSegnalazione || 25e6))
      throw new Error(
        `Gli allegati superano ${Math.round((st.limiti?.perSegnalazione || 25e6) / 1e6)} MB: allega solo le pagine che servono (Dividi) o comprimi il file.`,
      );
    if (files.length && st.spazio === false) throw new Error('Lo spazio per gli allegati è pieno in questo momento: manda la segnalazione senza allegati.');
    // modo «foglio»: la segnalazione arriva al foglio Google di chi sviluppa (per riga, come un modulo); modo cifrato: solo dati cifrati
    const foglio = st.modo === 'foglio';
    const id = b64u(crypto.getRandomValues(new Uint8Array(18))),
      c = foglio ? { cifra: async u8 => u8, raw: new Uint8Array(0) } : await cifratore(st.chiave);
    const descr = [];
    let n = 0,
      fatti = 0;
    const post = async (q, corpo) => {
      for (let tent = 0; ; tent++) {
        try {
          const r = await fetch(api() + '?' + q, { method: 'POST', body: corpo, headers: { 'content-type': 'application/octet-stream' } });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) {
            const e = new Error(j.errore || 'Invio non riuscito (' + r.status + ')');
            e.stato = r.status;
            throw e;
          }
          return j;
        } catch (e) {
          if (tent >= 2 || (e.stato && e.stato < 500)) throw e;
          await new Promise(r => setTimeout(r, 800 * (tent + 1)));
        }
      }
    };
    for (const f of files) {
      const b = new Uint8Array(await f.arrayBuffer()),
        parti = [];
      for (let i = 0; i < b.length || (i === 0 && !b.length); i += PEZZO) {
        await post(`op=parte&id=${id}&n=${n}`, await c.cifra(b.subarray(i, i + PEZZO)));
        parti.push(n++);
        fatti += Math.min(PEZZO, b.length - i);
        progresso(tot ? fatti / tot : 1);
        if (!b.length) break;
      }
      descr.push({ nome: (f.ruolo ? f.ruolo + ' · ' : '') + f.name, tipo: f.type || '', size: f.size, parti });
    }
    const scheda = {
      v: 1,
      tipo,
      testo: String(testo || '').slice(0, MAX_TESTO),
      contatto: String(contatto || '').slice(0, 200),
      files: descr,
      t: Date.now(),
      tecnico: tecnico(extra),
    };
    const r = await post(
      `op=chiudi&id=${id}&parti=${n}`,
      foglio ? enc.encode(JSON.stringify(scheda)) : unisci(c.raw, await c.cifra(enc.encode(JSON.stringify(scheda)))),
    );
    progresso(1);
    return r.codice || id.slice(0, 6).toUpperCase();
  }

  // il documento su cui stai lavorando, da allegare con un clic (mai da solo)
  function suggeriti() {
    const L = [];
    try {
      const st = typeof Flow !== 'undefined' && Flow.active() ? Flow.exportSession?.() : null;
      const v = st?.versions?.[st.cur ?? st.versions.length - 1];
      if (v?.bytes) L.push(new File([v.bytes], v.name || 'documento.pdf', { type: 'application/pdf' }));
    } catch {}
    for (const f of Stato.input) if (f && f.size != null && !L.some(x => x.name === f.name)) L.push(f);
    return L.slice(0, 4);
  }

  const RISULTATO = [
    'risultato',
    'Un risultato venuto male',
    'alert',
    'Cosa non va nel risultato? Per esempio: «la tabella a pagina 2 ha le colonne sfasate», «il carattere è diverso».',
  ];
  const tipoDi = k => TIPI.find(y => y[0] === k) || (k === RISULTATO[0] ? RISULTATO : TIPI[3]);
  function apri(opz = {}) {
    const ris = !!opz.risultato;
    let tipo = ris ? RISULTATO[0] : opz.tipo || 'problema',
      files = [...(opz.files || [])],
      mref = null;
    const area = h('textarea', { class: 'input sg-t', rows: 5, maxlength: MAX_TESTO, 'aria-label': 'Descrizione' });
    if (opz.testo) area.value = opz.testo;
    const contatto = h('input', {
      class: 'input',
      type: 'text',
      maxlength: 200,
      autocomplete: 'email',
      placeholder: 'Email o telefono (facoltativo)',
      'aria-label': 'Contatto per una risposta (facoltativo)',
    });
    const pick = h('input', {
      type: 'file',
      multiple: true,
      hidden: true,
      onchange: () => {
        files = [...files, ...pick.files];
        pick.value = '';
        disegnaFile();
      },
    });
    const lista = h('div', { class: 'sg-files' }),
      sugg = h('div', { class: 'sg-sugg' });
    const chips = h('div', { class: 'sg-tipi', role: 'radiogroup', 'aria-label': 'Di cosa si tratta' });
    const disegnaTipi = () =>
      chips.replaceChildren(
        ...TIPI.map(([k, l, i]) =>
          h(
            'button',
            {
              type: 'button',
              role: 'radio',
              'aria-checked': String(k === tipo),
              class: 'sg-tipo' + (k === tipo ? ' on' : ''),
              onclick: () => {
                tipo = k;
                disegnaTipi();
                area.placeholder = tipoDi(k)[3];
              },
            },
            ic(i, 16),
            l,
          ),
        ),
      );
    function disegnaFile() {
      const tot = files.reduce((a, f) => a + f.size, 0);
      lista.replaceChildren(
        ...files.map((f, i) =>
          h(
            'span',
            { class: 'ch-a' },
            ic('clip', 14),
            f.ruolo ? h('span', { class: 'sg-ruolo' }, f.ruolo) : null,
            h('span', { class: 'ch-a-n', title: f.name }, f.name),
            h('span', { class: 'muted' }, fmtSize(f.size)),
            h(
              'button',
              {
                type: 'button',
                class: 'ch-a-x',
                'aria-label': 'Togli ' + f.name,
                onclick: () => {
                  files.splice(i, 1);
                  disegnaFile();
                },
              },
              ic('x', 13),
            ),
          ),
        ),
        ...(tot > 25e6
          ? [h('p', { class: 'small sg-warn' }, ic('alert', 14), ` In tutto ${fmtSize(tot)}: il limite è 25 MB. Allega solo le pagine che servono.`)]
          : []),
      );
      const s = suggeriti().filter(f => !files.some(x => x.name === f.name && x.size === f.size));
      consenso.hidden = !files.length;
      if (!files.length) {
        conf.checked = false;
        consenso.classList.remove('err');
      }
      sugg.replaceChildren(
        ...s.map(f =>
          h(
            'button',
            {
              type: 'button',
              class: 'sg-s',
              onclick: () => {
                files.push(f);
                disegnaFile();
              },
            },
            ic('plus', 14),
            'Allega ',
            h('b', {}, f.name),
            h('span', { class: 'muted' }, ' · ' + fmtSize(f.size)),
          ),
        ),
      );
    }
    const zona = h(
      'div',
      {
        class: 'sg-zona',
        tabindex: '0',
        role: 'button',
        'aria-label': 'Allega file',
        onclick: () => pick.click(),
        onkeydown: e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            pick.click();
          }
        },
      },
      ic('upload', 18),
      h(
        'span',
        { class: 'sg-zona-t' },
        h('b', {}, 'Allega file'),
        h('span', { class: 'small muted' }, 'Anche quello che non viene elaborato bene: diventa un caso di prova'),
      ),
      pick,
    );
    zona.addEventListener('dragover', e => {
      e.preventDefault();
      zona.classList.add('over');
    });
    zona.addEventListener('dragleave', () => zona.classList.remove('over'));
    zona.addEventListener('drop', e => {
      e.preventDefault();
      zona.classList.remove('over');
      files = [...files, ...(e.dataTransfer?.files || [])];
      disegnaFile();
    });
    const info = tecnico(opz.extra);
    const tech = h(
      'details',
      { class: 'sg-tech' },
      h('summary', {}, 'Informazioni tecniche incluse'),
      h(
        'dl',
        {},
        Object.entries(info)
          .filter(([, v]) => v != null && v !== '')
          .map(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v).slice(0, 300))]),
      ),
    );
    const avviso = h(
      'p',
      { class: 'sg-priv small' },
      ic('shield', 14),
      h(
        'span',
        { class: 'sg-priv-t' },
        'Testo e allegati vengono cifrati qui nel browser: li può aprire solo chi sviluppa file360, e servono solo a ' +
          'migliorarlo. Gli allegati lasciano il dispositivo solo con questo invio. Se il documento contiene dati di altre persone, ' +
          'oscurali prima (con Oscura) o allega solo le pagine che servono.',
      ),
    );
    // gli allegati escono dal dispositivo solo con un sì esplicito, ogni volta (anche quelli aggiunti da file360)
    const conf = h('input', { type: 'checkbox', class: 'sg-conf-c', onchange: () => consenso.classList.remove('err') });
    const consenso = h(
      'label',
      { class: 'sg-conf', hidden: true },
      conf,
      h(
        'span',
        {},
        h('b', {}, 'Acconsento a inviare questi file'),
        h(
          'span',
          { class: 'small muted' },
          ' a chi sviluppa file360, solo per esaminare il problema e usarli come caso di prova. Contengono solo dati miei, o di altri che me lo permettono.',
        ),
      ),
    );
    const barra = h('div', { class: 'pa-bar sg-bar', hidden: true }, h('i', { style: { width: '0%' } }));
    const statoEl = h('p', { class: 'small muted sg-stato' });
    const bInvia = h('button', { type: 'button', class: 'btn primary', onclick: invia }, ic('send', 16), 'Invia');
    const corpo = h(
      'div',
      { class: 'sg' },
      h('h3', {}, ris ? 'Segnala questo risultato' : 'Aiutaci a migliorare file360'),
      h(
        'p',
        { class: 'muted small sg-sub' },
        ris
          ? 'Il file di partenza e quello prodotto sono già allegati: li usiamo per capire cosa è andato storto e perché non succeda più. Togli quelli che non vuoi mandare.'
          : 'Problemi, idee, file che non vengono elaborati bene: leggiamo tutto.',
      ),
      ris ? null : chips,
      area,
      sugg,
      lista,
      zona,
      contatto,
      tech,
      avviso,
      consenso,
      barra,
      statoEl,
      h('div', { class: 'row sg-azioni' }, h('button', { type: 'button', class: 'btn ghost', onclick: () => mref.close() }, 'Annulla'), bInvia),
    );
    disegnaTipi();
    area.placeholder = tipoDi(tipo)[3];
    disegnaFile();
    mref = modal(corpo, { width: 600, label: ris ? 'Segnala questo risultato' : 'Segnala un problema o un’idea' });
    setTimeout(() => area.focus(), 60);
    stato().then(st => {
      if (st.attivo && st.modo === 'foglio')
        avviso.querySelector('.sg-priv-t').textContent =
          'Testo e allegati arrivano solo a chi sviluppa file360, in un foglio Google privato, e servono solo a ' +
          'migliorarlo. Gli allegati lasciano il dispositivo solo con questo invio. Se il documento contiene dati di altre persone, ' +
          'oscurali prima (con Oscura) o allega solo le pagine che servono.';
      if (st.attivo) return;
      bInvia.disabled = true;
      statoEl.textContent =
        st.motivo === 'locale'
          ? 'Le segnalazioni si mandano dal sito di file360 (non dal file scaricato).'
          : 'Le segnalazioni non sono ancora attive su questo sito: riprova più tardi.';
    });
    async function invia() {
      const testo = area.value.trim();
      if (!testo && !files.length) {
        area.focus();
        statoEl.textContent = 'Scrivi due righe o allega un file.';
        return;
      }
      if (files.length && !conf.checked) {
        consenso.classList.add('err');
        conf.focus();
        statoEl.textContent = 'Per mandare gli allegati serve il tuo consenso (la casella qui sopra), oppure toglili.';
        return;
      }
      bInvia.disabled = true;
      barra.hidden = !files.length;
      statoEl.textContent = files.length ? (statoC?.modo === 'foglio' ? 'Invio gli allegati…' : 'Cifro e invio gli allegati…') : 'Invio…';
      try {
        const codice = await manda({ tipo, testo, contatto: contatto.value.trim(), files, extra: opz.extra }, p => {
          barra.firstChild.style.width = Math.round(p * 100) + '%';
        });
        corpo.replaceChildren(
          h(
            'div',
            { class: 'sg-ok' },
            h('span', { class: 'sg-ok-ic' }, ic('check', 26, 2.6)),
            h('h3', {}, 'Grazie: segnalazione ricevuta'),
            h(
              'p',
              { class: 'muted' },
              `Codice ${codice}${files.length ? ` · ${files.length === 1 ? '1 allegato' : files.length + ' allegati'}${statoC?.modo === 'foglio' ? '' : ', cifrati'}` : ''}. ` +
                `Se hai lasciato un contatto, ti rispondiamo lì.`,
            ),
            h('button', { type: 'button', class: 'btn primary', onclick: () => mref.close() }, 'Chiudi'),
          ),
        );
      } catch (e) {
        bInvia.disabled = false;
        barra.hidden = true;
        statoEl.textContent = e.message;
      }
    }
  }

  /* —— lato di chi sviluppa: la casella delle segnalazioni ricevute —— */
  const DB = (() => {
    let p = null;
    const db = () =>
      p ||
      (p = new Promise((ok, ko) => {
        const r = indexedDB.open('file360-segnala', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ko(r.error);
      }));
    const op = async (m, f) => {
      const d = await db();
      return new Promise((ok, ko) => {
        const t = d.transaction('kv', m);
        const q = f(t.objectStore('kv'));
        t.oncomplete = () => ok(q && q.result);
        t.onerror = () => ko(t.error);
      });
    };
    return {
      get: k => op('readonly', s => s.get(k)).catch(() => null),
      set: (k, v) => op('readwrite', s => s.put(v, k)),
      del: k => op('readwrite', s => s.delete(k)),
    };
  })();
  async function chiavi() {
    const j = await DB.get('chiavi');
    if (!j) return null;
    return {
      j,
      e: await S.importKey('jwk', j.ePriv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']),
      f: await S.importKey('jwk', j.fPriv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']),
    };
  }
  async function creaChiavi() {
    const e = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']),
      f = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const j = {
      v: 1,
      ePriv: await S.exportKey('jwk', e.privateKey),
      ePub: await S.exportKey('jwk', e.publicKey),
      fPriv: await S.exportKey('jwk', f.privateKey),
      fPub: await S.exportKey('jwk', f.publicKey),
      t: Date.now(),
    };
    await DB.set('chiavi', j);
    try {
      localStorage.setItem('file360-segnala-casella', '1');
    } catch {}
    return j;
  }
  const pubblica = j => b64u(enc.encode(JSON.stringify({ e: j.ePub, f: j.fPub })));
  async function firmata(K, op, q = {}, init = {}) {
    const ts = Date.now(),
      testo = `${op}|${q.id || ''}|${q.n ?? ''}|${ts}`;
    const sig = b64u(new Uint8Array(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, K.f, enc.encode(testo))));
    const r = await fetch(api() + '?' + new URLSearchParams({ op, ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])) }), {
      ...init,
      headers: { 'x-f360-ts': String(ts), 'x-f360-firma': sig, ...(init.headers || {}) },
      cache: 'no-store',
    });
    if (!r.ok) {
      let m = '';
      try {
        m = (await r.json()).errore;
      } catch {}
      throw new Error(m || 'Il servizio ha risposto ' + r.status);
    }
    return r;
  }
  async function decifratore(K, raw) {
    const pub = await S.importKey('raw', raw, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const k = await S.deriveKey({ name: 'ECDH', public: pub }, K.e, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    return async u8 => new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, k, u8.subarray(12)));
  }
  async function leggi(K) {
    const r = await (await firmata(K, 'elenco')).json(),
      out = [];
    for (const x of r.segnalazioni || []) {
      try {
        const b = unb64u(x.m),
          d = await decifratore(K, b.subarray(0, 65));
        out.push({ ...x, s: JSON.parse(dec.decode(await d(b.subarray(65)))), d });
      } catch {
        out.push({ ...x, s: null });
      }
    }
    return { L: out, occupato: r.occupato, limite: r.limite };
  }
  async function allegato(K, x, f) {
    const pezzi = [];
    for (const n of f.parti) pezzi.push(await x.d(new Uint8Array(await (await firmata(K, 'scarica', { id: x.id, n })).arrayBuffer())));
    return new File([unisci(...pezzi)], f.nome, { type: f.tipo || 'application/octet-stream' });
  }

  async function casella(main) {
    const box = h('div', { class: 'sg-casella' });
    main.replaceChildren(box);
    // con il foglio Google le segnalazioni non passano da qui: si leggono nel foglio
    const st0 = await stato();
    if (st0.attivo && st0.modo === 'foglio')
      return box.replaceChildren(
        h(
          'div',
          { class: 'sg-ch' },
          h(
            'div',
            {},
            h('h2', {}, 'Segnalazioni ricevute'),
            h(
              'p',
              { class: 'muted small' },
              'Le segnalazioni di questo sito arrivano nel foglio Google collegato: una riga per segnalazione, gli allegati nella cartella «Segnalazioni file360» del tuo Drive.',
            ),
          ),
        ),
      );
    const K = await chiavi();
    if (!K) return preparazione(box, main);
    const st = await stato();
    const testa = h(
      'div',
      { class: 'sg-ch' },
      h('div', {}, h('h2', {}, 'Segnalazioni ricevute'), h('p', { class: 'muted small' }, 'Si leggono solo qui: la chiave per aprirle è in questo browser.')),
      h(
        'div',
        { class: 'row' },
        h('button', { type: 'button', class: 'btn sm', onclick: () => casella(main) }, ic('reset', 15), 'Aggiorna'),
        h('button', { type: 'button', class: 'btn sm ghost', onclick: () => impostazioni(K, main) }, ic('key', 15), 'Chiave e configurazione'),
      ),
    );
    if (!st.attivo) {
      box.replaceChildren(
        testa,
        h(
          'div',
          { class: 'hint warn' },
          st.motivo === 'chiave'
            ? 'Manca la chiave pubblica sul sito: aggiungila nelle variabili di Vercel (vedi «Chiave e configurazione») e ripubblica.'
            : st.motivo === 'spazio'
              ? 'Manca lo spazio Vercel Blob collegato al progetto (vedi «Chiave e configurazione»).'
              : 'Il servizio delle segnalazioni non risponde da qui.',
        ),
      );
      return;
    }
    const corpoL = h('div', { class: 'sg-lista' }, h('p', { class: 'muted' }, h('span', { class: 'jp-spin' }), ' Leggo e decifro…'));
    box.replaceChildren(testa, corpoL);
    let R;
    try {
      R = await leggi(K);
    } catch (e) {
      corpoL.replaceChildren(h('div', { class: 'hint warn' }, e.message));
      return;
    }
    const sintesi = h(
      'p',
      { class: 'small muted' },
      `${R.L.length} segnalazion${R.L.length === 1 ? 'e' : 'i'} · spazio usato ${fmtSize(R.occupato || 0)} di ${fmtSize(R.limite || 0)}`,
    );
    const tutto = R.L.length
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn sm',
            onclick: async e => {
              const b = e.currentTarget;
              b.disabled = true;
              try {
                const out = [];
                for (const x of R.L) {
                  if (!x.s) continue;
                  out.push({
                    name: `${x.id}/segnalazione.json`,
                    bytes: enc.encode(JSON.stringify({ id: x.id, ricevuta: new Date(x.t).toISOString(), ...x.s }, null, 2)),
                  });
                  for (const f of x.s.files || [])
                    out.push({ name: `${x.id}/${f.nome}`, bytes: new Uint8Array(await (await allegato(K, x, f)).arrayBuffer()) });
                }
                download(await zipOutputs(out), 'segnalazioni-file360.zip', 'application/zip');
              } catch (er) {
                toast(er.message, 'error');
              } finally {
                b.disabled = false;
              }
            },
          },
          ic('zip', 15),
          'Scarica tutto (banco di prova)',
        )
      : null;
    corpoL.replaceChildren(
      h('div', { class: 'row sg-top' }, sintesi, tutto),
      ...(R.L.length
        ? R.L.map(x => scheda(K, x, () => casella(main)))
        : [
            h(
              'div',
              { class: 'sg-vuota' },
              ic('check', 22),
              h('b', {}, 'Nessuna segnalazione'),
              h('p', { class: 'muted small' }, 'Quando qualcuno ne manda una, la trovi qui.'),
            ),
          ]),
    );
  }
  function scheda(K, x, ricarica) {
    if (!x.s)
      return h(
        'div',
        { class: 'sg-card' },
        h('b', {}, 'Segnalazione illeggibile'),
        h('p', { class: 'small muted' }, 'Cifrata con un’altra chiave.'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm ghost',
            onclick: async () => {
              await firmata(K, 'elimina', { id: x.id }, { method: 'POST' });
              ricarica();
            },
          },
          'Elimina',
        ),
      );
    const s = x.s,
      t = tipoDi(s.tipo);
    return h(
      'article',
      { class: 'sg-card' },
      h(
        'div',
        { class: 'sg-card-h' },
        h('span', { class: 'sg-badge ' + s.tipo }, ic(t[2], 14), t[1].replace(/^(Un|Una|Un’)\s?/, '')),
        h(
          'span',
          { class: 'small muted' },
          new Date(x.t).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + x.id.slice(0, 6).toUpperCase(),
        ),
        s.tecnico?.strumento ? h('span', { class: 'small muted' }, '· ' + (TOOLS[s.tecnico.strumento]?.title || s.tecnico.strumento)) : null,
      ),
      s.testo ? h('p', { class: 'sg-card-t' }, s.testo) : h('p', { class: 'muted small' }, '(senza testo)'),
      s.contatto ? h('p', { class: 'small' }, ic('user', 14), ' ', s.contatto) : null,
      ...(s.files || []).map(f =>
        h(
          'div',
          { class: 'ch-f' },
          h('span', { class: 'ch-f-ic' + (/\.pdf$/i.test(f.nome) ? ' pdf' : '') }, (f.nome.match(/\.([a-z0-9]{1,4})$/i)?.[1] || 'file').toUpperCase()),
          h('div', { class: 'ch-f-t' }, h('b', { title: f.nome }, f.nome), h('span', { class: 'small muted' }, fmtSize(f.size))),
          h(
            'div',
            { class: 'ch-f-a' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn sm',
                'aria-label': 'Scarica ' + f.nome,
                onclick: async e => {
                  const bt = e.currentTarget;
                  bt.disabled = true;
                  try {
                    const fl = await allegato(K, x, f);
                    download(fl, f.nome, fl.type || 'application/octet-stream');
                  } catch (er) {
                    toast(er.message, 'error');
                  } finally {
                    bt.disabled = false;
                  }
                },
              },
              ic('download', 14),
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn sm',
                onclick: async () => {
                  try {
                    const fl = await allegato(K, x, f),
                      id = s.tecnico?.strumento;
                    if (id && TOOLS[id]) handoff(id, [fl]);
                    else if (typeof Flow !== 'undefined') {
                      nav('');
                      setTimeout(() => Flow.homeAdd([fl]), 300);
                    }
                  } catch (er) {
                    toast(er.message, 'error');
                  }
                },
              },
              ic('play', 14),
              h('span', { class: 'ch-f-l' }, 'Riprova'),
            ),
          ),
        ),
      ),
      h(
        'details',
        { class: 'sg-tech' },
        h('summary', {}, 'Informazioni tecniche'),
        h(
          'dl',
          {},
          Object.entries(s.tecnico || {}).map(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))]),
        ),
      ),
      h(
        'div',
        { class: 'row sg-card-a' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn sm ghost',
            onclick: async e => {
              const bt = e.currentTarget;
              if (!confirm('Eliminare questa segnalazione e i suoi allegati?')) return;
              bt.disabled = true;
              try {
                await firmata(K, 'elimina', { id: x.id }, { method: 'POST' });
                ricarica();
              } catch (er) {
                toast(er.message, 'error');
              }
            },
          },
          ic('trash', 14),
          'Elimina',
        ),
      ),
    );
  }
  function passi(j) {
    const chiave = j ? pubblica(j) : '';
    return h(
      'ol',
      { class: 'sg-passi' },
      h(
        'li',
        {},
        h('b', {}, 'Spazio per le segnalazioni. '),
        'Su Vercel, nel progetto: Storage → Create → Blob, scegli «Private», poi Connect Project. Il piano gratuito ' +
          '(Hobby) lo include entro i suoi limiti; file360 accetta al massimo 25 MB per segnalazione e si ferma prima di riempirlo.',
      ),
      h(
        'li',
        {},
        h('b', {}, 'La chiave pubblica sul sito. '),
        'Settings → Environment Variables → aggiungi ',
        h('code', {}, 'FILE360_SEGNALAZIONI_CHIAVE'),
        ' con questo valore:',
        chiave
          ? h(
              'div',
              { class: 'sg-key' },
              h('code', {}, chiave),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm',
                  onclick: async () => {
                    try {
                      await navigator.clipboard.writeText(chiave);
                      toast('Chiave copiata');
                    } catch {
                      toast('Seleziona la chiave e copiala', 'error');
                    }
                  },
                },
                ic('copy', 14),
                'Copia',
              ),
            )
          : null,
      ),
      h('li', {}, h('b', {}, 'Ripubblica. '), 'Deployments → l’ultimo → Redeploy. Poi torna qui: le segnalazioni compaiono da sole.'),
    );
  }
  async function preparazione(box, main) {
    const imp = h('input', {
      type: 'file',
      accept: '.json,application/json',
      hidden: true,
      onchange: async () => {
        try {
          const j = JSON.parse(await imp.files[0].text());
          if (!j.ePriv || !j.fPriv) throw new Error('File della chiave non valido');
          await DB.set('chiavi', j);
          try {
            localStorage.setItem('file360-segnala-casella', '1');
          } catch {}
          toast('Chiave importata');
          casella(main);
        } catch (e) {
          toast(e.message, 'error');
        }
      },
    });
    box.replaceChildren(
      h(
        'div',
        { class: 'sg-ch' },
        h(
          'div',
          {},
          h('h2', {}, 'Segnalazioni ricevute'),
          h('p', { class: 'muted' }, 'Questa pagina è per chi sviluppa file360: qui si leggono le segnalazioni e i file allegati da chi usa il sito.'),
        ),
      ),
      h(
        'div',
        { class: 'rt-start' },
        h(
          'div',
          { class: 'rt-card' },
          h('b', {}, 'Prima volta'),
          h(
            'p',
            { class: 'small muted' },
            'Crea la chiave: la parte privata resta in questo browser (ne salvi una copia), quella pubblica va sul sito per cifrare le segnalazioni.',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn primary',
              onclick: async () => {
                const j = await creaChiavi();
                download(new Blob([JSON.stringify(j)], { type: 'application/json' }), 'chiave-segnalazioni-file360.json', 'application/json');
                toast('Chiave creata: conserva il file scaricato, serve per leggere le segnalazioni da un altro computer');
                casella(main);
              },
            },
            ic('key', 16),
            'Crea la chiave',
          ),
        ),
        h(
          'div',
          { class: 'rt-card' },
          h('b', {}, 'Hai già la chiave'),
          h('p', { class: 'small muted' }, 'Importa il file salvato (chiave-segnalazioni-file360.json) per leggere le segnalazioni anche da qui.'),
          h('button', { type: 'button', class: 'btn', onclick: () => imp.click() }, ic('upload', 16), 'Importa la chiave'),
          imp,
        ),
      ),
    );
  }
  function impostazioni(K, main) {
    let mref = null;
    mref = modal(
      h(
        'div',
        { class: 'sg' },
        h('h3', {}, 'Chiave e configurazione'),
        passi(K.j),
        h(
          'div',
          { class: 'row sg-azioni' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn',
              onclick: () => download(new Blob([JSON.stringify(K.j)], { type: 'application/json' }), 'chiave-segnalazioni-file360.json', 'application/json'),
            },
            ic('download', 15),
            'Salva una copia della chiave',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn ghost',
              onclick: async () => {
                if (!confirm('Togliere la chiave da questo browser? Senza una copia non potrai più leggere le segnalazioni già ricevute.')) return;
                await DB.del('chiavi');
                try {
                  localStorage.removeItem('file360-segnala-casella');
                } catch {}
                mref.close();
                casella(main);
              },
            },
            'Togli da questo browser',
          ),
          h('button', { type: 'button', class: 'btn primary', onclick: () => mref.close() }, 'Fatto'),
        ),
      ),
      { width: 620, label: 'Chiave e configurazione delle segnalazioni' },
    );
  }
  return { apri, casella, stato, manda, _prova: { creaChiavi, pubblica, chiavi, leggi, allegato } };
})();
