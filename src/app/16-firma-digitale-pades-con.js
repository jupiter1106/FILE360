import { Busy, Errors, Jobs, Moduli, Sha256, Stato, Store, carica, codedError, copyText, download, fmtDur, fmtSize, modal, plural, toast, withBusy } from './00-avvio.js';
import { TOOLS, onLeave } from './01-motore-testo-pdf.js';
import { Scoperta } from './17b-scoperta.js';
import { IS_ARTIFACT, IS_SITE, PAGES, SITE_BASE, h, ic } from './fondamenta.js';

/* Ricette — la facciata nel nucleo. La pagina, l'editor e l'esecuzione (RicetteCorpo, in ricette.js) arrivano quando si
   apre «Ricette» o se ne crea una; la home ne mostra subito numero e nomi, letti come sono salvati sul dispositivo. */
export const Ricette = (() => {
  const corpo = () => carica('RicetteCorpo').then(m => m.RicetteCorpo);
  PAGES.ricette = { title: 'Ricette', short: 'Ricette', icon: 'recipe', hue: '#7C3AED', desc: 'Le tue sequenze di passaggi (comprimi, unisci, marca da bollo, firma…): salvale una volta, rilanciale su file o cartelle con un clic.',
    render(body) { corpo().then(R => { if (body.isConnected) R.render(body); }, e => Errors.show(e)); } };
  const salvate = () => { for (const k of ['officina.ricette2', 'officina.ricette']) { try { const a = JSON.parse(localStorage.getItem(k)); if (Array.isArray(a)) return a; } catch { } } return []; };
  return {
    list: () => Moduli.RicetteCorpo ? Moduli.RicetteCorpo.list() : salvate(),
    editor: (...a) => corpo().then(R => R.editor(...a), e => Errors.show(e)),
    corpo,
  };
})();

/* =====================================================================
   Cloud: apri da Google Drive, Dropbox e OneDrive e salva lì i risultati, senza passare dal disco.
   Il collegamento avviene direttamente tra il browser e il servizio (OAuth): file360 non ha un server,
   non vede le credenziali e non conserva l'accesso oltre la scheda aperta.
   Servono le chiavi dell'applicazione registrate presso ogni servizio e un indirizzo https (o localhost): da un file
   aperto dal disco non si può. Le chiavi arrivano dal sito: dal file cloud.json accanto alla pagina (si legge all'avvio)
   o scritte nella pagina da build.py (variabili FILE360_*, es. su Netlify). I pulsanti del cloud compaiono solo se
   almeno un servizio è pronto: altrimenti non si vedono da nessuna parte.
   ===================================================================== */

// ritorno dalla finestra di accesso (Dropbox, OneDrive): si passa il codice alla scheda che l'ha aperta e ci si chiude
(() => {
  try {
    const q = new URLSearchParams(location.search);
    if (window.opener && window.opener !== window && q.get('state') && (q.get('code') || q.get('error')) && /^ofc_/.test(q.get('state'))) {
      window.opener.postMessage({ officinaOAuth: { code: q.get('code'), state: q.get('state'), error: q.get('error_description') || q.get('error') } }, location.origin);
      document.documentElement.innerHTML = '<body style="font:15px system-ui;padding:40px;text-align:center">Accesso completato: puoi chiudere questa finestra.</body>';
      setTimeout(() => window.close(), 50);
      window.__oauthPopup = true;
    }
  } catch { }
})();

export const Cloud = (() => {
  const P = {
    gdrive: { name: 'Google Drive', color: '#1A73E8', keys: [['clientId', 'ID client OAuth (Google Cloud)'], ['apiKey', 'Chiave API (Picker)'], ['appId', 'Numero del progetto (App ID)']],
      help: 'Google Cloud Console › API e servizi: abilita Google Drive API e Google Picker API, crea un «ID client OAuth» di tipo applicazione web con l’origine JavaScript qui sotto e una chiave API. Il numero del progetto serve perché file360 possa leggere i file che scegli.' },
    dropbox: { name: 'Dropbox', color: '#0061FE', keys: [['appKey', 'App key']], help: 'Dropbox App Console: crea un’app «Scoped access» con i permessi files.content.read e files.content.write e aggiungi l’indirizzo di ritorno qui sotto (Redirect URI).' },
    onedrive: { name: 'OneDrive', color: '#0078D4', keys: [['clientId', 'ID applicazione (client)']], help: 'Portale Azure › Registrazioni app: account personali e aziendali, piattaforma «Applicazione a pagina singola» con l’indirizzo di ritorno qui sotto, permesso Files.ReadWrite.' },
  };
  const CFG = 'officina.cloud.config', LAST = 'officina.cloud.last';
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
  const config = () => { const base = window.OFFICINA_CLOUD || {}, own = lsGet(CFG, {}); const out = {}; for (const id of Object.keys(P)) out[id] = { ...(base[id] || {}), ...(own[id] || {}) }; return out; };
  const secure = () => location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  const configured = id => P[id].keys.every(([k]) => String(config()[id][k] || '').trim());
  const usable = id => secure() && configured(id) && !IS_ARTIFACT;
  const ready = () => Object.keys(P).filter(usable);
  // i pulsanti del cloud si vedono solo se c'è un servizio pronto (html[data-cloud=on])
  const refresh = () => { document.documentElement.dataset.cloud = ready().length ? 'on' : 'off'; };
  async function init() {
    refresh();
    if (!secure() || IS_ARTIFACT) return;
    try {
      const r = await fetch(new URL('cloud.json', IS_SITE ? SITE_BASE : location.href), { cache: 'no-store', credentials: 'omit' });
      if (r.ok && /json/.test(r.headers.get('content-type') || '')) { const j = await r.json(); const base = window.OFFICINA_CLOUD ||= {}; for (const id of Object.keys(P)) if (j?.[id]) base[id] = { ...(base[id] || {}), ...j[id] }; }
    } catch { }
    refresh();
    if (new URLSearchParams(location.search).has('cloud-setup')) settings(); // configurazione a mano (prove): indirizzo?cloud-setup
    // i componenti di Google si preparano appena ci si avvicina a un pulsante del cloud: la finestra di accesso
    // deve aprirsi subito dopo il clic, altrimenti il browser la blocca
    if (usable('gdrive')) for (const ev of ['pointerenter', 'focusin']) document.addEventListener(ev, e => { if (e.target?.closest?.('.cloud-btn')) googleReady().catch(() => {}); }, true);
  }
  const redirectUri = () => location.origin + (IS_SITE ? new URL(SITE_BASE).pathname : location.pathname);

  /* —— accesso —— */
  const TK = id => 'officina.cloud.tok.' + id;
  const token = id => { try { const t = JSON.parse(sessionStorage.getItem(TK(id))); return t && t.exp > Date.now() + 60e3 ? t.access : null; } catch { return null; } };
  const keepToken = (id, access, sec) => { try { sessionStorage.setItem(TK(id), JSON.stringify({ access, exp: Date.now() + (sec || 3600) * 1000 })); } catch { } };
  const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
  // finestra di accesso con PKCE (nessun segreto nel browser): restituisce il codice
  function popup(url, state) {
    return new Promise((res, rej) => {
      const w = window.open(url, 'officina-oauth', 'width=520,height=680');
      if (!w) return rej(codedError('Il browser ha bloccato la finestra di accesso: consenti le finestre popup per questo sito e riprova.', 'POPUP'));
      let done = false;
      const fin = (f, v) => { if (done) return; done = true; removeEventListener('message', on); clearInterval(t); f(v); };
      const on = e => { const m = e.data?.officinaOAuth; if (!m || e.origin !== location.origin || m.state !== state) return; if (m.error) fin(rej, new Error('Accesso non riuscito: ' + m.error)); else fin(res, m.code); };
      addEventListener('message', on);
      const t = setInterval(() => { if (w.closed) fin(rej, Object.assign(new Error('Accesso annullato'), { cancel: true })); }, 600);
    });
  }
  async function pkceLogin(id) {
    const c = config()[id], verifier = rand(48), challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))), state = 'ofc_' + rand(12);
    const ru = redirectUri();
    if (id === 'dropbox') {
      const code = await popup(`https://www.dropbox.com/oauth2/authorize?${new URLSearchParams({ client_id: c.appKey, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', redirect_uri: ru, state, token_access_type: 'online' })}`, state);
      const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ code, grant_type: 'authorization_code', client_id: c.appKey, redirect_uri: ru, code_verifier: verifier }) });
      const j = await r.json(); if (!r.ok || !j.access_token) throw new Error('Dropbox: accesso non riuscito (' + (j.error_description || r.status) + ')');
      keepToken(id, j.access_token, j.expires_in); return j.access_token;
    }
    const scope = 'Files.ReadWrite offline_access';
    const code = await popup(`https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${new URLSearchParams({ client_id: c.clientId, response_type: 'code', redirect_uri: ru, response_mode: 'query', scope, code_challenge: challenge, code_challenge_method: 'S256', state })}`, state);
    const r = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', { method: 'POST', body: new URLSearchParams({ client_id: c.clientId, scope, code, redirect_uri: ru, grant_type: 'authorization_code', code_verifier: verifier }) });
    const j = await r.json(); if (!r.ok || !j.access_token) throw new Error('OneDrive: accesso non riuscito (' + (j.error_description || r.status) + ')');
    keepToken(id, j.access_token, j.expires_in); return j.access_token;
  }
  // Google: libreria di accesso e selettore di file ufficiali
  // una sola attesa per script (il precaricamento e il clic possono chiederlo insieme); se non si carica si potrà riprovare
  const scripts = new Map();
  const script = src => { if (!scripts.has(src)) scripts.set(src, new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = () => { scripts.delete(src); s.remove(); rej(codedError('Impossibile caricare i componenti di Google: controlla la connessione (o un blocco degli annunci) e riprova.', 'CLOUD')); }; document.head.append(s); })); return scripts.get(src); };
  let gReady = null;
  function googleReady() {
    return gReady ||= (async () => {
      if (!window.google?.accounts?.oauth2) await script('https://accounts.google.com/gsi/client');
      if (!window.google?.picker) { if (!window.gapi) await script('https://apis.google.com/js/api.js'); await new Promise((res, rej) => gapi.load('picker', { callback: res, onerror: () => rej(codedError('Il selettore di file di Google non è disponibile: riprova tra poco.', 'CLOUD')) })); }
    })().catch(e => { gReady = null; throw e; });
  }
  async function googleToken() {
    await googleReady();
    return new Promise((res, rej) => {
      const tc = google.accounts.oauth2.initTokenClient({ client_id: config().gdrive.clientId, scope: 'https://www.googleapis.com/auth/drive.file',
        callback: r => { if (r.error) rej(new Error(r.error === 'access_denied' ? 'Google: accesso negato. Per aprire e salvare i file serve il permesso su Google Drive.' : 'Google: accesso non riuscito (' + r.error + ')')); else { keepToken('gdrive', r.access_token, r.expires_in); res(r.access_token); } },
        error_callback: e => rej(Object.assign(new Error(e?.type === 'popup_closed' ? 'Accesso annullato' : e?.type === 'popup_failed_to_open' ? 'Il browser ha bloccato la finestra di accesso di Google: consenti le finestre popup per questo sito e riprova.' : 'Google: accesso non riuscito'), { cancel: e?.type === 'popup_closed' })) });
      tc.requestAccessToken({ prompt: '' });
    });
  }
  async function auth(id) { return token(id) || (id === 'gdrive' ? googleToken() : pkceLogin(id)); }
  // chiamata autenticata; se l'accesso è scaduto si rifà una volta
  async function call(id, url, opts = {}, retry = true) {
    const t = await auth(id);
    const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + t } });
    if (r.status === 401 && retry) { try { sessionStorage.removeItem(TK(id)); } catch { } return call(id, url, opts, false); }
    if (!r.ok) { let m = ''; try { m = (await r.clone().json()).error_summary || (await r.json()).error?.message || ''; } catch { } throw new Error(`${P[id].name}: richiesta non riuscita (${r.status}${m ? ' · ' + m : ''})`); }
    return r;
  }
  const asciiJson = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

  /* —— cartelle e file (Dropbox, OneDrive) —— */
  async function listFolder(id, folder) {
    if (id === 'dropbox') {
      let r = await (await call(id, 'https://api.dropboxapi.com/2/files/list_folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: folder?.path || '', limit: 500 }) })).json();
      const all = [...r.entries];
      while (r.has_more && all.length < 3000) { r = await (await call(id, 'https://api.dropboxapi.com/2/files/list_folder/continue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cursor: r.cursor }) })).json(); all.push(...r.entries); }
      return all.map(e => ({ id: e.id, name: e.name, path: e.path_lower, folder: e['.tag'] === 'folder', size: e.size || 0 }));
    }
    let url = `https://graph.microsoft.com/v1.0/me/drive/${folder?.id ? 'items/' + folder.id : 'root'}/children?$select=id,name,size,folder,file&$top=200`;
    const all = [];
    while (url && all.length < 3000) { const j = await (await call(id, url)).json(); all.push(...j.value); url = j['@odata.nextLink']; }
    return all.map(e => ({ id: e.id, name: e.name, folder: !!e.folder, size: e.size || 0 }));
  }
  async function download(id, item, token2) {
    let r;
    if (id === 'dropbox') r = await call(id, 'https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { 'Dropbox-API-Arg': asciiJson({ path: item.id }) } });
    else if (id === 'onedrive') r = await call(id, `https://graph.microsoft.com/v1.0/me/drive/items/${item.id}/content`);
    else r = await call(id, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media`);
    const b = await r.blob();
    return new File([b], item.name, { type: b.type || (/\.pdf$/i.test(item.name) ? 'application/pdf' : '') });
  }
  async function upload(id, folder, name, bytes, type = 'application/octet-stream') {
    if (id === 'dropbox') return (await call(id, 'https://content.dropboxapi.com/2/files/upload', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': asciiJson({ path: `${folder?.path || ''}/${name}`, mode: 'add', autorename: true }) }, body: bytes })).json();
    if (id === 'onedrive') return (await call(id, `https://graph.microsoft.com/v1.0/me/drive/${folder?.id ? 'items/' + folder.id : 'root'}:/${encodeURIComponent(name)}:/content?@microsoft.graph.conflictBehavior=rename`, { method: 'PUT', headers: { 'Content-Type': type }, body: bytes })).json();
    const bd = 'ofc' + rand(9), meta = { name, ...(folder?.id ? { parents: [folder.id] } : {}) };
    const body = new Blob([`--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: ${type}\r\n\r\n`, bytes, `\r\n--${bd}--`]);
    return (await call(id, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${bd}` }, body })).json();
  }
  // Google Picker: file da aprire o cartella in cui salvare
  async function googlePick({ folders = false, multiple = true } = {}) {
    const tok = await auth('gdrive'), c = config().gdrive;
    return new Promise(res => {
      const view = folders ? new google.picker.DocsView(google.picker.ViewId.FOLDERS).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder')
        : new google.picker.DocsView().setIncludeFolders(true).setMimeTypes('application/pdf,image/jpeg,image/png,image/heic,image/tiff,image/webp,application/xml,text/xml,application/pkcs7-mime,application/zip');
      let b = new google.picker.PickerBuilder().addView(view).setOAuthToken(tok).setDeveloperKey(c.apiKey).setLocale('it').setTitle(folders ? 'Scegli la cartella in cui salvare' : 'Apri da Google Drive')
        .setCallback(d => { if (d.action === google.picker.Action.PICKED) res(d.docs.map(x => ({ id: x.id, name: x.name, folder: folders }))); else if (d.action === google.picker.Action.CANCEL) res(null); });
      b = b.setAppId(String(c.appId).trim()).setOrigin(location.protocol + '//' + location.host);
      if (multiple && !folders) b = b.enableFeature(google.picker.Feature.MULTISELECT_ENABLED);
      b.build().setVisible(true);
    });
  }

  /* —— navigatore di cartelle (Dropbox, OneDrive) —— */
  function browse(id, { mode = 'open', multiple = true, accept = null } = {}) {
    return new Promise(res => {
      let done = false, path = [{ id: null, path: '', name: P[id].name }], items = [], sel = new Set();
      const fin = v => { if (done) return; done = true; m.close(); res(v); };
      const crumbs = h('div', { class: 'cl-crumbs' }), listEl = h('div', { class: 'cl-list' }), foot = h('div', { class: 'cl-foot' });
      const okType = n => !accept || accept.test(n);
      async function load() {
        listEl.replaceChildren(h('div', { class: 'cl-wait' }, h('span', { class: 'jp-spin' }), 'Lettura della cartella…'));
        try { items = (await listFolder(id, path[path.length - 1])).sort((a, b) => (b.folder - a.folder) || a.name.localeCompare(b.name, 'it', { numeric: true })); }
        catch (e) { listEl.replaceChildren(h('div', { class: 'err-text' }, Errors.explain(e).text)); return; }
        sel.clear(); draw();
      }
      function draw() {
        crumbs.replaceChildren(...path.flatMap((f, i) => [i ? h('span', { class: 'muted' }, '›') : null, h('button', { class: 'linkish', onclick: () => { path = path.slice(0, i + 1); load(); } }, f.name)]).filter(Boolean));
        const shown = items.filter(x => x.folder || (mode === 'open' && okType(x.name)));
        listEl.replaceChildren(...(shown.length ? shown.map(x => h('div', { class: 'cl-item' + (sel.has(x.id) ? ' on' : '') + (x.folder ? ' dir' : ''), role: 'button', tabindex: 0,
          onclick: () => { if (x.folder) { path.push(x); load(); return; } if (!multiple) sel.clear(); sel.has(x.id) ? sel.delete(x.id) : sel.add(x.id); draw(); } },
          ic(x.folder ? 'folder' : 'file', 18), h('span', { class: 'cl-n' }, x.name), x.folder ? ic('chevron', 14) : h('span', { class: 'muted small' }, fmtSize(x.size)))) : [h('div', { class: 'muted small cl-wait' }, mode === 'open' ? 'Nessun file utilizzabile in questa cartella.' : 'Cartella vuota.')]));
        const here = path[path.length - 1];
        foot.replaceChildren(h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'),
          mode === 'open' ? h('button', { class: 'btn primary cl-ok', disabled: !sel.size, onclick: () => fin(items.filter(x => sel.has(x.id))) }, sel.size ? `Apri ${plural(sel.size, 'file', 'file')}` : 'Scegli i file')
            : h('button', { class: 'btn primary cl-ok', onclick: () => fin(here) }, ic('upload', 15), `Salva in «${here.name}»`));
      }
      const m = modal([h('h3', {}, mode === 'open' ? `Apri da ${P[id].name}` : `Salva su ${P[id].name}`), crumbs, listEl, foot], { width: 560, onClose: () => fin(null) });
      load();
    });
  }

  /* —— impostazioni (chiavi delle app) —— */
  function settings() {
    const cfg = lsGet(CFG, {}), base = window.OFFICINA_CLOUD || {};
    const inputs = {};
    const m = modal([h('h3', {}, 'Servizi cloud: chiavi delle applicazioni'),
      h('p', { class: 'muted small' }, 'Per collegare un servizio serve un’applicazione registrata presso di esso (gratuita). Le chiavi restano in questo browser. Indirizzo da registrare come origine e ritorno: ', h('code', { class: 'cl-uri' }, redirectUri())),
      !secure() ? h('div', { class: 'hint warn' }, 'Questa pagina è aperta da un file sul disco: i servizi cloud accettano solo indirizzi https (o localhost). Pubblica file360 su un sito o aprila da un server locale.') : null,
      ...Object.entries(P).map(([id, p]) => h('div', { class: 'cl-set' }, h('b', { style: { color: p.color } }, p.name), h('p', { class: 'muted small' }, p.help),
        ...p.keys.map(([k, l]) => h('label', { class: 'field' }, l, inputs[id + '.' + k] = h('input', { class: 'input', value: cfg[id]?.[k] || '', placeholder: base[id]?.[k] ? 'impostata dal sito' : '' }))))),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } }, h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
        h('button', { class: 'btn primary', onclick: () => { const out = {}; for (const [key, el] of Object.entries(inputs)) { const [id, k] = key.split('.'); if (el.value.trim()) (out[id] ||= {})[k] = el.value.trim(); } lsSet(CFG, out); m.close(); refresh(); toast('Impostazioni salvate'); } }, 'Salva'))], { width: 600 });
  }

  /* —— scelta del servizio —— */
  function chooser(title, sub) {
    const ok = ready();
    if (!ok.length) { toast('Nessun servizio cloud disponibile', 'error'); return Promise.resolve(null); }
    if (ok.length === 1) return Promise.resolve(ok[0]);
    return new Promise(res => {
      let done = false; const fin = v => { if (done) return; done = true; m.close(); res(v); };
      const m = modal([h('h3', {}, title), sub ? h('p', { class: 'muted small' }, sub) : null,
        h('div', { class: 'cl-prov' }, Object.entries(P).filter(([id]) => ok.includes(id)).map(([id, p]) => {
          const ok = usable(id), why = !secure() ? 'Serve la versione online (https)' : !configured(id) ? 'Da configurare' : token(id) ? 'Collegato' : 'Accedi al primo uso';
          return h('button', { class: 'cl-p' + (ok ? '' : ' off'), dataset: { prov: id }, style: { '--c': p.color }, onclick: () => ok ? fin(id) : (secure() ? settings() : toast('I servizi cloud funzionano quando file360 è aperta da un indirizzo https', 'error')) },
            h('span', { class: 'cl-pi' }, ic('cloud', 20)), h('b', {}, p.name), h('span', { class: 'muted small' }, why));
        })),
        h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'))], { width: 520, onClose: () => fin(null) });
    });
  }
  // apri: restituisce i file scelti (File), pronti per lo strumento
  async function pick({ multiple = true, accept = /\.(pdf|p7m|tsd|m7m|jpe?g|png|heic|heif|tiff?|webp|gif|bmp|avif|xml|xbrl|zip|rcc|rel)$/i } = {}) {
    const id = await chooser('Apri dal cloud', 'Scegli il servizio: i file vengono scaricati direttamente in questo browser.'); if (!id) return null;
    try {
      const items = id === 'gdrive' ? await googlePick({ multiple }) : await browse(id, { mode: 'open', multiple, accept });
      if (!items?.length) return null;
      return await withBusy(`Download da ${P[id].name}…`, async () => { const out = []; for (const [i, it] of items.entries()) { Busy.set(i / items.length, it.name); out.push(await download(id, it)); } return out; });
    } catch (e) { if (!e?.cancel) Errors.show(e); return null; }
  }
  // salva: carica i file nella cartella scelta (si ricorda l'ultima)
  async function saveOutputs(outputs) {
    const id = await chooser('Salva sul cloud', `${plural(outputs.length, 'file', 'file')} da salvare.`); if (!id) return false;
    try {
      const last = lsGet(LAST, {})[id];
      let folder;
      if (last) {
        folder = await new Promise(res => { let d = false; const fin = v => { if (d) return; d = true; m.close(); res(v); };
          const m = modal([h('h3', {}, `Salva su ${P[id].name}`), h('p', {}, 'Dove vuoi salvare?'), h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
            h('button', { class: 'btn', onclick: () => fin('choose') }, 'Scegli un’altra cartella'), h('button', { class: 'btn primary cl-last', onclick: () => fin(last) }, ic('folder', 15), `In «${last.name}»`))], { width: 460, onClose: () => fin(null) }); });
        if (!folder) return false;
      }
      if (!folder || folder === 'choose') folder = id === 'gdrive' ? (await googlePick({ folders: true }))?.[0] : await browse(id, { mode: 'save' });
      if (!folder) return false;
      const all = lsGet(LAST, {}); all[id] = { id: folder.id || null, path: folder.path || '', name: folder.name }; lsSet(LAST, all);
      const ok = await withBusy(`Salvataggio su ${P[id].name}…`, async () => { for (const [i, o] of outputs.entries()) { Busy.set(i / outputs.length, o.name); await upload(id, folder, o.name, o.bytes, o.type || (/\.pdf$/i.test(o.name) ? 'application/pdf' : 'application/octet-stream')); } return true; });
      if (ok) toast(`${plural(outputs.length, 'file salvato', 'file salvati')} su ${P[id].name} in «${folder.name}»`);
      return !!ok;
    } catch (e) { if (!e?.cancel) Errors.show(e); return false; }
  }
  return { pick, saveOutputs, settings, usable, configured, secure, ready, refresh, init, providers: P, _api: { listFolder, download, upload, auth } };
})();

/* =====================================================================
   Attività: il registro delle operazioni fatte (anche nei giorni precedenti), in questo browser.
   Per ognuna: quando, con quale strumento, su quali file (nome e peso), cosa è uscito (nome, peso e
   impronta SHA-256 che identifica il file prodotto), com'è andata e quanto è durata. Esportabile in CSV/JSON.
   ===================================================================== */
export const Activity = (() => {
  const MAX = 2000, ST = 'attivita';
  const open = new Map();   // lavoro → voce in corso
  const files = list => (list || []).filter(Boolean).map(f => ({ name: f.name || 'file', size: f.size ?? f.bytes?.length ?? 0 }));
  const toolOf = (tool, title) => tool && TOOLS[tool] ? TOOLS[tool].title : title ? title.replace(/…$/, '') : 'file360';
  let lastMark = { gen: -1, at: Date.now() };
  // inizio di un'attesa (anche breve): la durata di un risultato senza lavoro si conta da qui
  const mark = () => { lastMark = { gen: Stato.gen, at: Date.now() }; };
  let seq = 0, writing = Promise.resolve();
  async function save(e) {
    writing = writing.then(async () => {
      try {
        const id = await Store.put(ST, e); e.id = id;
        if (++seq % 50 === 0) { const ks = await Store.keys(ST); if (ks.length > MAX) await Store.batch(ST, o => ks.slice(0, ks.length - MAX).forEach(k => o.delete(k))); }
      } catch (er) { console.warn('registro: voce non salvata', er); }
    });
    await writing;
    changed();
  }
  async function hashOutputs(e, outs) {
    for (const [i, o] of outs.entries()) {
      try { const b = o.bytes; if (!b) continue; e.outputs[i].sha256 = b.length > 120e6 && !(crypto?.subtle) ? '' : await Sha256.of(b instanceof Uint8Array ? b : new Uint8Array(b)); } catch { }
    }
    if (e.id != null) { try { await Store.put(ST, e); } catch { } changed(); }
  }
  async function record({ tool, title, inputs, outputs = [], outcome, ms, error = null, tech = null, at = Date.now() }) {
    const e = { at, tool: tool || null, toolName: toolOf(tool, title), op: title && !/in corso|^(lettura|apertura|preparazione|al lavoro)/i.test(title) ? title.replace(/…$/, '') : '', inputs: files(inputs), outputs: outputs.map(o => ({ name: o.name, size: o.bytes?.length ?? o.size ?? 0, sha256: null })), outcome, ms: Math.max(0, Math.round(ms || 0)), error, tech };
    await save(e);
    if (outcome === 'completato' && tool && typeof Scoperta !== 'undefined') Scoperta.fatto(tool);   // strumento usato fino in fondo
    if (outputs.length) hashOutputs(e, outputs);
    return e;
  }
  // lavori (con la coda): inizio e fine
  function begin(J) { open.set(J, { at: Date.now(), tool: J.tool, title: J.title, inputs: Stato.input.slice() }); }
  function finish(J, state) {
    const o = open.get(J); open.delete(J); if (!o) return;
    const outs = J.result?.outputs || J._outs || [];
    if (state === 'error') return record({ ...o, outcome: 'errore', ms: Date.now() - o.at, error: J.errInfo?.text || J.error, tech: J.errInfo?.tech || null });
    if (state === 'cancelled') return record({ ...o, outcome: 'annullato', ms: Date.now() - o.at });
    if (outs.length) return record({ ...o, outputs: outs, outcome: 'completato', ms: Date.now() - o.at });
  }
  // un risultato mostrato: dentro un lavoro si aggancia a quello, altrimenti è una voce a sé
  function result(outputs, opts = {}) {
    const J = Jobs.running;
    if (J && open.has(J) && !Jobs.light) { J._outs = outputs; return; }
    record({ tool: Stato.strumento, title: opts.title || '', inputs: Stato.input, outputs, outcome: 'completato', ms: lastMark.gen === Stato.gen ? Date.now() - lastMark.at : 0 });
  }
  function error(info, ctx = {}) {
    if (ctx.job && open.has(ctx.job)) return;   // lo registra la fine del lavoro
    record({ tool: ctx.tool || Stato.strumento, title: '', inputs: ctx.file ? [ctx.file] : Stato.input, outcome: 'errore', ms: lastMark.gen === Stato.gen ? Date.now() - lastMark.at : 0, error: info.text, tech: info.tech });
  }
  const listeners = new Set();
  const changed = () => listeners.forEach(f => { try { f(); } catch { } });
  const list = async () => (await Store.all(ST).catch(() => [])).sort((a, b) => b.at - a.at);

  /* —— esportazione —— */
  const when = t => new Date(t).toLocaleString('it-IT', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const iso = t => { const d = new Date(t), z = -d.getTimezoneOffset(), p = n => String(Math.abs(n)).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${z >= 0 ? '+' : '-'}${p(Math.floor(Math.abs(z) / 60))}:${p(Math.abs(z) % 60)}`; };
  function csv(rows) {
    const q = v => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['data_ora', 'strumento', 'operazione', 'file_input', 'byte_input', 'file_output', 'byte_output', 'sha256_output', 'esito', 'durata_secondi', 'errore'];
    const lines = rows.map(e => [iso(e.at), e.toolName, e.op, e.inputs.map(f => f.name).join(' | '), e.inputs.map(f => f.size).join(' | '), e.outputs.map(f => f.name).join(' | '), e.outputs.map(f => f.size).join(' | '), e.outputs.map(f => f.sha256 || '').join(' | '), e.outcome, (e.ms / 1000).toFixed(1).replace('.', ','), e.error || ''].map(q).join(';'));
    return '﻿' + [head.join(';'), ...lines].join('\r\n');
  }
  const json = rows => JSON.stringify({ generato: iso(Date.now()), applicazione: 'file360', voci: rows.map(e => ({ data_ora: iso(e.at), strumento: e.toolName, operazione: e.op || null, input: e.inputs, output: e.outputs, esito: e.outcome, durata_ms: e.ms, errore: e.error || null })) }, null, 2);

  /* —— la pagina —— */
  const OUT = { completato: ['Completato', 'ok'], errore: ['Errore', 'err'], annullato: ['Annullato', 'mute'] };
  function render(body) {
    const st = { q: '', out: 'tutti', rows: [] };
    const search = h('input', { class: 'input act-q', type: 'search', placeholder: 'Cerca per file o strumento', oninput: () => { st.q = search.value.trim().toLowerCase(); draw(); } });
    const outSel = h('select', { class: 'input act-f', 'aria-label': 'Mostra le attività per esito', onchange: () => { st.out = outSel.value; draw(); } }, [['tutti', 'Tutti gli esiti'], ['completato', 'Completati'], ['errore', 'Con errore'], ['annullato', 'Annullati']].map(([v, l]) => h('option', { value: v }, l)));
    const shown = () => st.rows.filter(e => (st.out === 'tutti' || e.outcome === st.out) && (!st.q || [e.toolName, e.op, ...e.inputs.map(f => f.name), ...e.outputs.map(f => f.name), e.outputs.map(f => f.sha256 || '').join(' ')].join(' ').toLowerCase().includes(st.q)));
    const stamp = () => new Date().toISOString().slice(0, 10);
    const bar = h('div', { class: 'act-bar' }, search, outSel,
      h('button', { class: 'btn sm act-csv', onclick: () => download(new TextEncoder().encode(csv(shown())), `attivita-officina-${stamp()}.csv`, 'text/csv') }, ic('download', 15), 'CSV'),
      h('button', { class: 'btn sm act-json', onclick: () => download(new TextEncoder().encode(json(shown())), `attivita-officina-${stamp()}.json`, 'application/json') }, ic('download', 15), 'JSON'),
      h('button', { class: 'btn sm ghost act-clear', onclick: () => {
        const m = modal([h('h3', {}, 'Svuotare il registro?'), h('p', {}, 'Le voci delle attività vengono cancellate da questo browser. I progetti e i file non vengono toccati.'),
          h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } }, h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
            h('button', { class: 'btn danger', onclick: async () => { m.close(); await Store.clear(ST).catch(() => {}); load(); } }, 'Svuota'))], { width: 420 });
      } }, ic('trash', 15), 'Svuota'));
    const listEl = h('div', { class: 'act-list' });
    const sum = h('div', { class: 'act-sum muted small' });
    const fl = (arr, sha) => arr.length ? h('div', { class: 'act-files' }, arr.map(f => h('div', { class: 'act-file' }, h('span', { class: 'act-fn', title: f.name }, f.name), h('span', { class: 'muted' }, fmtSize(f.size)),
      sha && f.sha256 ? h('button', { class: 'act-sha', title: 'SHA-256: ' + f.sha256 + ' — clicca per copiarlo', onclick: () => copyText(f.sha256) }, 'SHA-256 ' + f.sha256.slice(0, 12) + '…') : null))) : h('span', { class: 'muted' }, '—');
    function draw() {
      const rows = shown();
      sum.textContent = st.rows.length ? `${plural(rows.length, 'attività', 'attività')}${rows.length !== st.rows.length ? ` su ${st.rows.length}` : ''} · il registro resta solo in questo browser` : '';
      if (!st.rows.length) { listEl.replaceChildren(h('div', { class: 'act-empty' }, ic('activity', 26), h('b', {}, 'Ancora nessuna attività'), h('span', { class: 'muted small' }, 'Qui trovi ogni operazione fatta: file di partenza, risultato, esito, durata e impronta SHA-256 del file prodotto.'))); return; }
      listEl.replaceChildren(h('div', { class: 'act-row act-head' }, h('span', {}, 'Quando'), h('span', {}, 'Strumento'), h('span', {}, 'File di partenza'), h('span', {}, 'Risultato'), h('span', {}, 'Esito'), h('span', {}, 'Durata')),
        ...rows.slice(0, 500).map(e => {
          const [ol, oc] = OUT[e.outcome] || [e.outcome, 'mute'], t = e.tool && TOOLS[e.tool];
          return h('div', { class: 'act-row', style: t ? { '--hue': t.hue } : null },
            h('span', { class: 'act-when' }, when(e.at)),
            h('span', { class: 'act-tool' }, t ? ic(t.icon, 15) : null, h('span', {}, e.toolName, e.op && e.op !== e.toolName ? h('small', { class: 'muted' }, e.op) : null)),
            fl(e.inputs), fl(e.outputs, true),
            h('span', { class: 'act-out ' + oc }, ol, e.error ? h('details', {}, h('summary', {}, 'perché'), h('p', {}, e.error), e.tech ? h('pre', {}, e.tech) : null) : null),
            h('span', { class: 'act-ms' }, e.ms ? fmtDur(e.ms) : '—'));
        }), ...(rows.length > 500 ? [h('div', { class: 'muted small', style: { padding: '10px' } }, `Mostrate le 500 più recenti: l’esportazione le comprende tutte (${rows.length}).`)] : []));
    }
    async function load() { st.rows = await list(); draw(); bar.querySelectorAll('.act-csv, .act-json, .act-clear').forEach(b => { b.disabled = !st.rows.length; }); }
    body.replaceChildren(h('div', { class: 'act' }, bar, sum, listEl));
    load();
    listeners.add(load); onLeave(() => listeners.delete(load));
  }
  PAGES.attivita = { title: 'Attività', short: 'Attività', icon: 'activity', hue: '#475467', desc: 'Il registro delle operazioni: file di partenza, risultato, esito, durata e impronta SHA-256. Esportabile in CSV e JSON.', render };
  return { begin, finish, result, error, mark, list, csv, json, record };
})();
