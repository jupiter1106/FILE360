import { Sha256, Store } from './archivio.js';
import { Moduli, Stato, carica } from './avvio.js';
import { Errors } from './errori.js';
import { IS_ARTIFACT, IS_SITE, PAGES, SITE_BASE } from './fondamenta.js';
import { Jobs } from './lavori.js';
import { Scoperta } from './scoperta.js';
import { TOOLS } from './strumenti-elenco.js';

/* Ricette — la facciata nel nucleo. La pagina, l'editor e l'esecuzione (RicetteCorpo, in ricette.js) arrivano quando si
   apre «Ricette» o se ne crea una; la home ne mostra subito numero e nomi, letti come sono salvati sul dispositivo. */
export const Ricette = (() => {
  const corpo = () => carica('RicetteCorpo').then(m => m.RicetteCorpo);
  PAGES.ricette = {
    title: 'Ricette',
    short: 'Ricette',
    icon: 'recipe',
    hue: '#7C3AED',
    desc: 'Le tue sequenze di passaggi (comprimi, unisci, marca da bollo, numeri di pagina…): salvale una volta, rilanciale su file o cartelle con un clic.',
    render(body) {
      corpo().then(
        R => {
          if (body.isConnected) R.render(body);
        },
        e => Errors.show(e),
      );
    },
  };
  const salvate = () => {
    for (const k of ['officina.ricette2', 'officina.ricette']) {
      try {
        const a = JSON.parse(localStorage.getItem(k));
        if (Array.isArray(a)) return a;
      } catch {}
    }
    return [];
  };
  return {
    list: () => (Moduli.RicetteCorpo ? Moduli.RicetteCorpo.list() : salvate()),
    editor: (...a) =>
      corpo().then(
        R => R.editor(...a),
        e => Errors.show(e),
      ),
    corpo,
  };
})();

/* =====================================================================
   Cloud: apri da Google Drive, Dropbox e OneDrive e salva lì i risultati, senza passare dal disco.
   Il collegamento avviene direttamente tra il browser e il servizio (OAuth): file360 non ha un server,
   non vede le credenziali e non conserva l'accesso oltre la scheda aperta.
   Servono le chiavi dell'applicazione registrate presso ogni servizio e un indirizzo https (o localhost): da un file
   aperto dal disco non si può. Le chiavi arrivano dal sito: dal file cloud.json accanto alla pagina (si legge all'avvio)
   o scritte nella pagina da build.py (variabili FILE360_*, es. su Vercel). I pulsanti del cloud compaiono solo se
   almeno un servizio è pronto: altrimenti non si vedono da nessuna parte.
   ===================================================================== */

// ritorno dalla finestra di accesso (Dropbox, OneDrive): si passa il codice alla scheda che l'ha aperta e ci si chiude
(() => {
  try {
    const q = new URLSearchParams(location.search);
    if (window.opener && window.opener !== window && q.get('state') && (q.get('code') || q.get('error')) && /^ofc_/.test(q.get('state'))) {
      window.opener.postMessage(
        { officinaOAuth: { code: q.get('code'), state: q.get('state'), error: q.get('error_description') || q.get('error') } },
        location.origin,
      );
      document.documentElement.innerHTML =
        '<body style="font:15px system-ui;padding:40px;text-align:center">Accesso completato: puoi chiudere questa finestra.</body>';
      setTimeout(() => window.close(), 50);
      window.__oauthPopup = true;
    }
  } catch {}
})();

export const Cloud = (() => {
  const P = {
    gdrive: {
      name: 'Google Drive',
      color: '#1A73E8',
      keys: [
        ['clientId', 'ID client OAuth (Google Cloud)'],
        ['apiKey', 'Chiave API (Picker)'],
        ['appId', 'Numero del progetto (App ID)'],
      ],
      help:
        'Google Cloud Console › API e servizi: abilita Google Drive API e Google Picker API, crea un «ID client ' +
        'OAuth» di tipo applicazione web con l’origine JavaScript qui sotto e una chiave API. Il numero del progetto serve perché ' +
        'file360 possa leggere i file che scegli.',
    },
    dropbox: {
      name: 'Dropbox',
      color: '#0061FE',
      keys: [['appKey', 'App key']],
      help: 'Dropbox App Console: crea un’app «Scoped access» con i permessi files.content.read e files.content.write e aggiungi l’indirizzo di ritorno qui sotto (Redirect URI).',
    },
    onedrive: {
      name: 'OneDrive',
      color: '#0078D4',
      keys: [['clientId', 'ID applicazione (client)']],
      help: 'Portale Azure › Registrazioni app: account personali e aziendali, piattaforma «Applicazione a pagina singola» con l’indirizzo di ritorno qui sotto, permesso Files.ReadWrite.',
    },
  };
  const CFG = 'officina.cloud.config';
  const lsGet = (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(k)) ?? d;
    } catch {
      return d;
    }
  };
  const lsSet = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  };
  const config = () => {
    const base = window.OFFICINA_CLOUD || {},
      own = lsGet(CFG, {});
    const out = {};
    for (const id of Object.keys(P)) out[id] = { ...(base[id] || {}), ...(own[id] || {}) };
    return out;
  };
  const secure = () => location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  const configured = id => P[id].keys.every(([k]) => String(config()[id][k] || '').trim());
  const usable = id => secure() && configured(id) && !IS_ARTIFACT;
  const ready = () => Object.keys(P).filter(usable);
  // i pulsanti del cloud si vedono solo se c'è un servizio pronto (html[data-cloud=on])
  const refresh = () => {
    document.documentElement.dataset.cloud = ready().length ? 'on' : 'off';
  };
  const redirectUri = () => location.origin + (IS_SITE ? new URL(SITE_BASE).pathname : location.pathname);
  // accesso, cartelle, caricamenti e finestre (CloudCorpo, in cloud.js) arrivano in sottofondo appena un servizio è pronto
  const corpo = () => carica('CloudCorpo').then(m => m.CloudCorpo);
  async function init() {
    refresh();
    if (!secure() || IS_ARTIFACT) return;
    try {
      const r = await fetch(new URL('cloud.json', IS_SITE ? SITE_BASE : location.href), { cache: 'no-store', credentials: 'omit' });
      if (r.ok && /json/.test(r.headers.get('content-type') || '')) {
        const j = await r.json();
        const base = (window.OFFICINA_CLOUD ||= {});
        for (const id of Object.keys(P)) if (j?.[id]) base[id] = { ...(base[id] || {}), ...j[id] };
      }
    } catch {}
    refresh();
    if (new URLSearchParams(location.search).has('cloud-setup')) settings(); // configurazione a mano (prove): indirizzo?cloud-setup
    if (!ready().length) return;
    // il resto del cloud si prepara subito (senza attendere il primo clic) e, per Google, i suoi componenti appena ci si
    // avvicina a un pulsante del cloud: la finestra di accesso deve aprirsi subito dopo il clic, altrimenti il browser la blocca
    corpo().catch(() => {});
    if (usable('gdrive'))
      for (const ev of ['pointerenter', 'focusin'])
        document.addEventListener(
          ev,
          e => {
            if (e.target?.closest?.('.cloud-btn'))
              corpo()
                .then(C => C.googleReady())
                .catch(() => {});
          },
          true,
        );
  }
  const settings = () =>
    corpo().then(
      C => C.settings(),
      e => Errors.show(e),
    );
  // apri: i file scelti (File), pronti per lo strumento · salva: carica i risultati nella cartella scelta
  const pick = opts =>
    corpo().then(
      C => C.pick(opts),
      e => {
        Errors.show(e);
        return null;
      },
    );
  const saveOutputs = outputs =>
    corpo().then(
      C => C.saveOutputs(outputs),
      e => {
        Errors.show(e);
        return false;
      },
    );
  return {
    pick,
    saveOutputs,
    settings,
    usable,
    configured,
    secure,
    ready,
    refresh,
    init,
    config,
    redirectUri,
    providers: P,
    memoria: { CFG, lsGet, lsSet },
    get _api() {
      return Moduli.CloudCorpo?._api;
    },
  };
})();

/* =====================================================================
   Attività: il registro delle operazioni fatte (anche nei giorni precedenti), in questo browser.
   Per ognuna: quando, con quale strumento, su quali file (nome e peso), cosa è uscito (nome, peso e
   impronta SHA-256 che identifica il file prodotto), com'è andata e quanto è durata. Esportabile in CSV/JSON.
   ===================================================================== */
export const Activity = (() => {
  const MAX = 2000,
    ST = 'attivita';
  const open = new Map(); // lavoro → voce in corso
  const files = list => (list || []).filter(Boolean).map(f => ({ name: f.name || 'file', size: f.size ?? f.bytes?.length ?? 0 }));
  const toolOf = (tool, title) => (tool && TOOLS[tool] ? TOOLS[tool].title : title ? title.replace(/…$/, '') : 'file360');
  let lastMark = { gen: -1, at: Date.now() };
  // inizio di un'attesa (anche breve): la durata di un risultato senza lavoro si conta da qui
  const mark = () => {
    lastMark = { gen: Stato.gen, at: Date.now() };
  };
  let seq = 0,
    writing = Promise.resolve();
  async function save(e) {
    writing = writing.then(async () => {
      try {
        const id = await Store.put(ST, e);
        e.id = id;
        if (++seq % 50 === 0) {
          const ks = await Store.keys(ST);
          if (ks.length > MAX) await Store.batch(ST, o => ks.slice(0, ks.length - MAX).forEach(k => o.delete(k)));
        }
      } catch (er) {
        console.warn('registro: voce non salvata', er);
      }
    });
    await writing;
    changed();
  }
  async function hashOutputs(e, outs) {
    // l'impronta copia tutto il file: dopo, quando il risultato è già a schermo
    await new Promise(r => setTimeout(r, 1000));
    for (const [i, o] of outs.entries()) {
      try {
        const b = o.bytes;
        if (!b) continue;
        e.outputs[i].sha256 = b.length > 120e6 && !crypto?.subtle ? '' : await Sha256.of(b instanceof Uint8Array ? b : new Uint8Array(b));
      } catch {}
    }
    if (e.id != null) {
      try {
        await Store.put(ST, e);
      } catch {}
      changed();
    }
  }
  async function record({ tool, title, inputs, outputs = [], outcome, ms, error = null, tech = null, at = Date.now() }) {
    const e = {
      at,
      tool: tool || null,
      toolName: toolOf(tool, title),
      op: title && !/in corso|^(lettura|apertura|preparazione|al lavoro)/i.test(title) ? title.replace(/…$/, '') : '',
      inputs: files(inputs),
      outputs: outputs.map(o => ({ name: o.name, size: o.bytes?.length ?? o.size ?? 0, sha256: null })),
      outcome,
      ms: Math.max(0, Math.round(ms || 0)),
      error,
      tech,
    };
    await save(e);
    if (outcome === 'completato' && tool && typeof Scoperta !== 'undefined') Scoperta.fatto(tool); // strumento usato fino in fondo
    if (outcome === 'completato') Moduli.lavoroFatto?.(tool);
    if (outputs.length) hashOutputs(e, outputs);
    return e;
  }
  // lavori (con la coda): inizio e fine
  function begin(J) {
    open.set(J, { at: Date.now(), tool: J.tool, title: J.title, inputs: Stato.input.slice() });
  }
  function finish(J, state) {
    const o = open.get(J);
    open.delete(J);
    if (!o) return;
    const outs = J.result?.outputs || J._outs || [];
    if (state === 'error') return record({ ...o, outcome: 'errore', ms: Date.now() - o.at, error: J.errInfo?.text || J.error, tech: J.errInfo?.tech || null });
    if (state === 'cancelled') return record({ ...o, outcome: 'annullato', ms: Date.now() - o.at });
    if (outs.length) return record({ ...o, outputs: outs, outcome: 'completato', ms: Date.now() - o.at });
  }
  // un risultato mostrato: dentro un lavoro si aggancia a quello, altrimenti è una voce a sé
  function result(outputs, opts = {}) {
    const J = Jobs.running;
    if (J && open.has(J) && !Jobs.light) {
      J._outs = outputs;
      return;
    }
    record({
      tool: Stato.strumento,
      title: opts.title || '',
      inputs: Stato.input,
      outputs,
      outcome: 'completato',
      ms: lastMark.gen === Stato.gen ? Date.now() - lastMark.at : 0,
    });
  }
  function error(info, ctx = {}) {
    if (ctx.job && open.has(ctx.job)) return; // lo registra la fine del lavoro
    record({
      tool: ctx.tool || Stato.strumento,
      title: '',
      inputs: ctx.file ? [ctx.file] : Stato.input,
      outcome: 'errore',
      ms: lastMark.gen === Stato.gen ? Date.now() - lastMark.at : 0,
      error: info.text,
      tech: info.tech,
    });
  }
  const listeners = new Set();
  const changed = () =>
    listeners.forEach(f => {
      try {
        f();
      } catch {}
    });
  const list = async () => (await Store.all(ST).catch(() => [])).sort((a, b) => b.at - a.at);

  /* —— la pagina e l'esportazione (AttivitaPagina, in attivita.js) arrivano quando si apre «Attività» —— */
  const pagina = () => carica('AttivitaPagina').then(m => m.AttivitaPagina);
  PAGES.attivita = {
    title: 'Attività',
    short: 'Attività',
    icon: 'activity',
    hue: '#475467',
    desc: 'Il registro delle operazioni: file di partenza, risultato, esito, durata e impronta SHA-256. Esportabile in CSV e JSON.',
    render(body) {
      pagina().then(
        A => {
          if (body.isConnected) A.render(body);
        },
        e => Errors.show(e),
      );
    },
  };
  return {
    begin,
    finish,
    result,
    error,
    mark,
    list,
    record,
    ST,
    ascolta: f => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    csv: rows => pagina().then(A => A.csv(rows)),
    json: rows => pagina().then(A => A.json(rows)),
  };
})();
