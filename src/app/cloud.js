import { fmtSize, modal, plural, toast } from './avvio.js';
import { Errors, codedError } from './errori.js';
import { aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { Cloud } from './ricette-cloud-attivita.js';
import STILE_DEL_MODULO from '../stile/moduli/app-cloud.css';
aggiungiStile(STILE_DEL_MODULO, 'app-cloud');
/* file360 · Cloud: accesso, cartelle, caricamenti e finestre (arriva quando un servizio è pronto; nel nucleo resta la facciata Cloud in 16-firma) */
export const CloudCorpo = (() => {
  const { providers: P, config, secure, configured, usable, ready, refresh, redirectUri } = Cloud;
  const { CFG, lsGet, lsSet } = Cloud.memoria;
  const LAST = 'officina.cloud.last';

  /* —— accesso —— */
  const TK = id => 'officina.cloud.tok.' + id;
  const token = id => {
    try {
      const t = JSON.parse(sessionStorage.getItem(TK(id)));
      return t && t.exp > Date.now() + 60e3 ? t.access : null;
    } catch {
      return null;
    }
  };
  const keepToken = (id, access, sec) => {
    try {
      sessionStorage.setItem(TK(id), JSON.stringify({ access, exp: Date.now() + (sec || 3600) * 1000 }));
    } catch {}
  };
  const b64u = buf =>
    btoa(String.fromCharCode(...new Uint8Array(buf)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const rand = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
  // finestra di accesso con PKCE (nessun segreto nel browser): restituisce il codice
  function popup(url, state) {
    return new Promise((res, rej) => {
      const w = window.open(url, 'officina-oauth', 'width=520,height=680');
      if (!w) return rej(codedError('Il browser ha bloccato la finestra di accesso: consenti le finestre popup per questo sito e riprova.', 'POPUP'));
      let done = false;
      const fin = (f, v) => {
        if (done) return;
        done = true;
        removeEventListener('message', on);
        clearInterval(t);
        f(v);
      };
      const on = e => {
        const m = e.data?.officinaOAuth;
        if (!m || e.origin !== location.origin || m.state !== state) return;
        if (m.error) fin(rej, new Error('Accesso non riuscito: ' + m.error));
        else fin(res, m.code);
      };
      addEventListener('message', on);
      const t = setInterval(() => {
        if (w.closed) fin(rej, Object.assign(new Error('Accesso annullato'), { cancel: true }));
      }, 600);
    });
  }
  async function pkceLogin(id) {
    const c = config()[id],
      verifier = rand(48),
      challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
      state = 'ofc_' + rand(12);
    const ru = redirectUri();
    if (id === 'dropbox') {
      const code = await popup(
        `https://www.dropbox.com/oauth2/authorize?${new URLSearchParams({ client_id: c.appKey, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', redirect_uri: ru, state, token_access_type: 'online' })}`,
        state,
      );
      const r = await fetch('https://api.dropboxapi.com/oauth2/token', {
        method: 'POST',
        body: new URLSearchParams({ code, grant_type: 'authorization_code', client_id: c.appKey, redirect_uri: ru, code_verifier: verifier }),
      });
      const j = await r.json();
      if (!r.ok || !j.access_token) throw new Error('Dropbox: accesso non riuscito (' + (j.error_description || r.status) + ')');
      keepToken(id, j.access_token, j.expires_in);
      return j.access_token;
    }
    const scope = 'Files.ReadWrite offline_access';
    const code = await popup(
      `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${new URLSearchParams({ client_id: c.clientId, response_type: 'code', redirect_uri: ru, response_mode: 'query', scope, code_challenge: challenge, code_challenge_method: 'S256', state })}`,
      state,
    );
    const r = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id: c.clientId, scope, code, redirect_uri: ru, grant_type: 'authorization_code', code_verifier: verifier }),
    });
    const j = await r.json();
    if (!r.ok || !j.access_token) throw new Error('OneDrive: accesso non riuscito (' + (j.error_description || r.status) + ')');
    keepToken(id, j.access_token, j.expires_in);
    return j.access_token;
  }
  // Google: libreria di accesso e selettore di file ufficiali
  // una sola attesa per script (il precaricamento e il clic possono chiederlo insieme); se non si carica si potrà riprovare
  const scripts = new Map();
  const script = src => {
    if (!scripts.has(src))
      scripts.set(
        src,
        new Promise((res, rej) => {
          const s = document.createElement('script');
          s.src = src;
          s.async = true;
          s.onload = res;
          s.onerror = () => {
            scripts.delete(src);
            s.remove();
            rej(codedError('Impossibile caricare i componenti di Google: controlla la connessione (o un blocco degli annunci) e riprova.', 'CLOUD'));
          };
          document.head.append(s);
        }),
      );
    return scripts.get(src);
  };
  let gReady = null;
  function googleReady() {
    return (gReady ||= (async () => {
      if (!window.google?.accounts?.oauth2) await script('https://accounts.google.com/gsi/client');
      if (!window.google?.picker) {
        if (!window.gapi) await script('https://apis.google.com/js/api.js');
        await new Promise((res, rej) =>
          gapi.load('picker', {
            callback: res,
            onerror: () => rej(codedError('Il selettore di file di Google non è disponibile: riprova tra poco.', 'CLOUD')),
          }),
        );
      }
    })().catch(e => {
      gReady = null;
      throw e;
    }));
  }
  async function googleToken() {
    await googleReady();
    return new Promise((res, rej) => {
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: config().gdrive.clientId,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: r => {
          if (r.error)
            rej(
              new Error(
                r.error === 'access_denied'
                  ? 'Google: accesso negato. Per aprire e salvare i file serve il permesso su Google Drive.'
                  : 'Google: accesso non riuscito (' + r.error + ')',
              ),
            );
          else {
            keepToken('gdrive', r.access_token, r.expires_in);
            res(r.access_token);
          }
        },
        error_callback: e =>
          rej(
            Object.assign(
              new Error(
                e?.type === 'popup_closed'
                  ? 'Accesso annullato'
                  : e?.type === 'popup_failed_to_open'
                    ? 'Il browser ha bloccato la finestra di accesso di Google: consenti le finestre popup per questo sito e riprova.'
                    : 'Google: accesso non riuscito',
              ),
              { cancel: e?.type === 'popup_closed' },
            ),
          ),
      });
      tc.requestAccessToken({ prompt: '' });
    });
  }
  async function auth(id) {
    return token(id) || (id === 'gdrive' ? googleToken() : pkceLogin(id));
  }
  // chiamata autenticata; se l'accesso è scaduto si rifà una volta
  async function call(id, url, opts = {}, retry = true) {
    const t = await auth(id);
    const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + t } });
    if (r.status === 401 && retry) {
      try {
        sessionStorage.removeItem(TK(id));
      } catch {}
      return call(id, url, opts, false);
    }
    if (!r.ok) {
      let m = '';
      try {
        m = (await r.clone().json()).error_summary || (await r.json()).error?.message || '';
      } catch {}
      throw new Error(`${P[id].name}: richiesta non riuscita (${r.status}${m ? ' · ' + m : ''})`);
    }
    return r;
  }
  const asciiJson = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

  /* —— cartelle e file (Dropbox, OneDrive) —— */
  async function listFolder(id, folder) {
    if (id === 'dropbox') {
      let r = await (
        await call(id, 'https://api.dropboxapi.com/2/files/list_folder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: folder?.path || '', limit: 500 }),
        })
      ).json();
      const all = [...r.entries];
      while (r.has_more && all.length < 3000) {
        r = await (
          await call(id, 'https://api.dropboxapi.com/2/files/list_folder/continue', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cursor: r.cursor }),
          })
        ).json();
        all.push(...r.entries);
      }
      return all.map(e => ({ id: e.id, name: e.name, path: e.path_lower, folder: e['.tag'] === 'folder', size: e.size || 0 }));
    }
    let url = `https://graph.microsoft.com/v1.0/me/drive/${folder?.id ? 'items/' + folder.id : 'root'}/children?$select=id,name,size,folder,file&$top=200`;
    const all = [];
    while (url && all.length < 3000) {
      const j = await (await call(id, url)).json();
      all.push(...j.value);
      url = j['@odata.nextLink'];
    }
    return all.map(e => ({ id: e.id, name: e.name, folder: !!e.folder, size: e.size || 0 }));
  }
  async function download(id, item, token2) {
    let r;
    if (id === 'dropbox')
      r = await call(id, 'https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { 'Dropbox-API-Arg': asciiJson({ path: item.id }) } });
    else if (id === 'onedrive') r = await call(id, `https://graph.microsoft.com/v1.0/me/drive/items/${item.id}/content`);
    else r = await call(id, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media`);
    const b = await r.blob();
    return new File([b], item.name, { type: b.type || (/\.pdf$/i.test(item.name) ? 'application/pdf' : '') });
  }
  async function upload(id, folder, name, bytes, type = 'application/octet-stream') {
    if (id === 'dropbox')
      return (
        await call(id, 'https://content.dropboxapi.com/2/files/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'Dropbox-API-Arg': asciiJson({ path: `${folder?.path || ''}/${name}`, mode: 'add', autorename: true }),
          },
          body: bytes,
        })
      ).json();
    if (id === 'onedrive')
      return (
        await call(
          id,
          `https://graph.microsoft.com/v1.0/me/drive/${folder?.id ? 'items/' + folder.id : 'root'}:/${encodeURIComponent(name)}:/content?@microsoft.graph.conflictBehavior=rename`,
          { method: 'PUT', headers: { 'Content-Type': type }, body: bytes },
        )
      ).json();
    const bd = 'ofc' + rand(9),
      meta = { name, ...(folder?.id ? { parents: [folder.id] } : {}) };
    const body = new Blob([
      `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: ${type}\r\n\r\n`,
      bytes,
      `\r\n--${bd}--`,
    ]);
    return (
      await call(id, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${bd}` },
        body,
      })
    ).json();
  }
  // Google Picker: file da aprire o cartella in cui salvare
  async function googlePick({ folders = false, multiple = true } = {}) {
    const tok = await auth('gdrive'),
      c = config().gdrive;
    return new Promise(res => {
      const view = folders
        ? new google.picker.DocsView(google.picker.ViewId.FOLDERS).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder')
        : new google.picker.DocsView()
            .setIncludeFolders(true)
            .setMimeTypes(
              'application/pdf,image/jpeg,image/png,image/heic,image/tiff,image/webp,application/xml,text/xml,application/pkcs7-mime,application/zip',
            );
      let b = new google.picker.PickerBuilder()
        .addView(view)
        .setOAuthToken(tok)
        .setDeveloperKey(c.apiKey)
        .setLocale('it')
        .setTitle(folders ? 'Scegli la cartella in cui salvare' : 'Apri da Google Drive')
        .setCallback(d => {
          if (d.action === google.picker.Action.PICKED) res(d.docs.map(x => ({ id: x.id, name: x.name, folder: folders })));
          else if (d.action === google.picker.Action.CANCEL) res(null);
        });
      b = b.setAppId(String(c.appId).trim()).setOrigin(location.protocol + '//' + location.host);
      if (multiple && !folders) b = b.enableFeature(google.picker.Feature.MULTISELECT_ENABLED);
      b.build().setVisible(true);
    });
  }

  /* —— navigatore di cartelle (Dropbox, OneDrive) —— */
  function browse(id, { mode = 'open', multiple = true, accept = null } = {}) {
    return new Promise(res => {
      let done = false,
        path = [{ id: null, path: '', name: P[id].name }],
        items = [],
        sel = new Set();
      const fin = v => {
        if (done) return;
        done = true;
        m.close();
        res(v);
      };
      const crumbs = h('div', { class: 'cl-crumbs' }),
        listEl = h('div', { class: 'cl-list' }),
        foot = h('div', { class: 'cl-foot' });
      const okType = n => !accept || accept.test(n);
      async function load() {
        listEl.replaceChildren(h('div', { class: 'cl-wait' }, h('span', { class: 'jp-spin' }), 'Lettura della cartella…'));
        try {
          items = (await listFolder(id, path[path.length - 1])).sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name, 'it', { numeric: true }));
        } catch (e) {
          listEl.replaceChildren(h('div', { class: 'err-text' }, Errors.explain(e).text));
          return;
        }
        sel.clear();
        draw();
      }
      function draw() {
        crumbs.replaceChildren(
          ...path
            .flatMap((f, i) => [
              i ? h('span', { class: 'muted' }, '›') : null,
              h(
                'button',
                {
                  class: 'linkish',
                  onclick: () => {
                    path = path.slice(0, i + 1);
                    load();
                  },
                },
                f.name,
              ),
            ])
            .filter(Boolean),
        );
        const shown = items.filter(x => x.folder || (mode === 'open' && okType(x.name)));
        listEl.replaceChildren(
          ...(shown.length
            ? shown.map(x =>
                h(
                  'div',
                  {
                    class: 'cl-item' + (sel.has(x.id) ? ' on' : '') + (x.folder ? ' dir' : ''),
                    role: 'button',
                    tabindex: 0,
                    onclick: () => {
                      if (x.folder) {
                        path.push(x);
                        load();
                        return;
                      }
                      if (!multiple) sel.clear();
                      sel.has(x.id) ? sel.delete(x.id) : sel.add(x.id);
                      draw();
                    },
                  },
                  ic(x.folder ? 'folder' : 'file', 18),
                  h('span', { class: 'cl-n' }, x.name),
                  x.folder ? ic('chevron', 14) : h('span', { class: 'muted small' }, fmtSize(x.size)),
                ),
              )
            : [h('div', { class: 'muted small cl-wait' }, mode === 'open' ? 'Nessun file utilizzabile in questa cartella.' : 'Cartella vuota.')]),
        );
        const here = path[path.length - 1];
        foot.replaceChildren(
          h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'),
          mode === 'open'
            ? h(
                'button',
                { class: 'btn primary cl-ok', disabled: !sel.size, onclick: () => fin(items.filter(x => sel.has(x.id))) },
                sel.size ? `Apri ${plural(sel.size, 'file', 'file')}` : 'Scegli i file',
              )
            : h('button', { class: 'btn primary cl-ok', onclick: () => fin(here) }, ic('upload', 15), `Salva in «${here.name}»`),
        );
      }
      const m = modal([h('h3', {}, mode === 'open' ? `Apri da ${P[id].name}` : `Salva su ${P[id].name}`), crumbs, listEl, foot], {
        width: 560,
        onClose: () => fin(null),
      });
      load();
    });
  }

  /* —— impostazioni (chiavi delle app) —— */
  function settings() {
    const cfg = lsGet(CFG, {}),
      base = window.OFFICINA_CLOUD || {};
    const inputs = {};
    const m = modal(
      [
        h('h3', {}, 'Servizi cloud: chiavi delle applicazioni'),
        h(
          'p',
          { class: 'muted small' },
          'Per collegare un servizio serve un’applicazione registrata presso di esso (gratuita). Le chiavi restano in questo browser. Indirizzo da registrare come origine e ritorno: ',
          h('code', { class: 'cl-uri' }, redirectUri()),
        ),
        !secure()
          ? h(
              'div',
              { class: 'hint warn' },
              'Questa pagina è aperta da un file sul disco: i servizi cloud accettano solo indirizzi https (o localhost). Pubblica file360 su un sito o aprila da un server locale.',
            )
          : null,
        ...Object.entries(P).map(([id, p]) =>
          h(
            'div',
            { class: 'cl-set' },
            h('b', { style: { color: p.color } }, p.name),
            h('p', { class: 'muted small' }, p.help),
            ...p.keys.map(([k, l]) =>
              h(
                'label',
                { class: 'field' },
                l,
                (inputs[id + '.' + k] = h('input', { class: 'input', value: cfg[id]?.[k] || '', placeholder: base[id]?.[k] ? 'impostata dal sito' : '' })),
              ),
            ),
          ),
        ),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } },
          h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                const out = {};
                for (const [key, el] of Object.entries(inputs)) {
                  const [id, k] = key.split('.');
                  if (el.value.trim()) (out[id] ||= {})[k] = el.value.trim();
                }
                lsSet(CFG, out);
                m.close();
                refresh();
                toast('Impostazioni salvate');
              },
            },
            'Salva',
          ),
        ),
      ],
      { width: 600 },
    );
  }

  /* —— scelta del servizio —— */
  function chooser(title, sub) {
    const ok = ready();
    if (!ok.length) {
      toast('Nessun servizio cloud disponibile', 'error');
      return Promise.resolve(null);
    }
    if (ok.length === 1) return Promise.resolve(ok[0]);
    return new Promise(res => {
      let done = false;
      const fin = v => {
        if (done) return;
        done = true;
        m.close();
        res(v);
      };
      const m = modal(
        [
          h('h3', {}, title),
          sub ? h('p', { class: 'muted small' }, sub) : null,
          h(
            'div',
            { class: 'cl-prov' },
            Object.entries(P)
              .filter(([id]) => ok.includes(id))
              .map(([id, p]) => {
                const ok = usable(id),
                  why = !secure() ? 'Serve la versione online (https)' : !configured(id) ? 'Da configurare' : token(id) ? 'Collegato' : 'Accedi al primo uso';
                return h(
                  'button',
                  {
                    class: 'cl-p' + (ok ? '' : ' off'),
                    dataset: { prov: id },
                    style: { '--c': p.color },
                    onclick: () =>
                      ok ? fin(id) : secure() ? settings() : toast('I servizi cloud funzionano quando file360 è aperta da un indirizzo https', 'error'),
                  },
                  h('span', { class: 'cl-pi' }, ic('cloud', 20)),
                  h('b', {}, p.name),
                  h('span', { class: 'muted small' }, why),
                );
              }),
          ),
          h(
            'div',
            { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } },
            h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'),
          ),
        ],
        { width: 520, onClose: () => fin(null) },
      );
    });
  }
  // apri: restituisce i file scelti (File), pronti per lo strumento
  async function pick({ multiple = true, accept = /\.(pdf|p7m|tsd|m7m|jpe?g|png|heic|heif|tiff?|webp|gif|bmp|avif|xml|xbrl|zip|rcc|rel)$/i } = {}) {
    const id = await chooser('Apri dal cloud', 'Scegli il servizio: i file vengono scaricati direttamente in questo browser.');
    if (!id) return null;
    try {
      const items = id === 'gdrive' ? await googlePick({ multiple }) : await browse(id, { mode: 'open', multiple, accept });
      if (!items?.length) return null;
      return await withBusy(`Download da ${P[id].name}…`, async () => {
        const out = [];
        for (const [i, it] of items.entries()) {
          Busy.set(i / items.length, it.name);
          out.push(await download(id, it));
        }
        return out;
      });
    } catch (e) {
      if (!e?.cancel) Errors.show(e);
      return null;
    }
  }
  // salva: carica i file nella cartella scelta (si ricorda l'ultima)
  async function saveOutputs(outputs) {
    const id = await chooser('Salva sul cloud', `${plural(outputs.length, 'file', 'file')} da salvare.`);
    if (!id) return false;
    try {
      const last = lsGet(LAST, {})[id];
      let folder;
      if (last) {
        folder = await new Promise(res => {
          let d = false;
          const fin = v => {
            if (d) return;
            d = true;
            m.close();
            res(v);
          };
          const m = modal(
            [
              h('h3', {}, `Salva su ${P[id].name}`),
              h('p', {}, 'Dove vuoi salvare?'),
              h(
                'div',
                { class: 'row', style: { gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
                h('button', { class: 'btn', onclick: () => fin('choose') }, 'Scegli un’altra cartella'),
                h('button', { class: 'btn primary cl-last', onclick: () => fin(last) }, ic('folder', 15), `In «${last.name}»`),
              ),
            ],
            { width: 460, onClose: () => fin(null) },
          );
        });
        if (!folder) return false;
      }
      if (!folder || folder === 'choose') folder = id === 'gdrive' ? (await googlePick({ folders: true }))?.[0] : await browse(id, { mode: 'save' });
      if (!folder) return false;
      const all = lsGet(LAST, {});
      all[id] = { id: folder.id || null, path: folder.path || '', name: folder.name };
      lsSet(LAST, all);
      const ok = await withBusy(`Salvataggio su ${P[id].name}…`, async () => {
        for (const [i, o] of outputs.entries()) {
          Busy.set(i / outputs.length, o.name);
          await upload(id, folder, o.name, o.bytes, o.type || (/\.pdf$/i.test(o.name) ? 'application/pdf' : 'application/octet-stream'));
        }
        return true;
      });
      if (ok) toast(`${plural(outputs.length, 'file salvato', 'file salvati')} su ${P[id].name} in «${folder.name}»`);
      return !!ok;
    } catch (e) {
      if (!e?.cancel) Errors.show(e);
      return false;
    }
  }
  return { pick, saveOutputs, settings, googleReady, _api: { listFolder, download, upload, auth } };
})();
