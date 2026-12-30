import { Store } from './archivio.js';
import { Moduli, READ_CACHE, carica, toastActions } from './avvio.js';
import { Errors } from './errori.js';
/* Centro privacy: cosa resta sul dispositivo, cosa si può cancellare */
/* =====================================================================
   Centro privacy. I documenti non escono mai dal dispositivo; qui si vede (e si cancella) tutto ciò che il
   prodotto tiene in questo browser: progetti e versioni, registro, dati personali per compilare i moduli,
   preferenze, letture in memoria. In più:
   · scadenza: progetti, lavori da riprendere e registro più vecchi di N giorni si cancellano da soli all'apertura;
   · nessuna traccia: tutto ciò che si salva si cancella alla chiusura della scheda (e comunque alla riapertura);
   · frase segreta: i dati personali salvati (profilo, valori dei moduli, firme e timbri, correzioni imparate, bozza del contratto) si
     cifrano con AES-GCM 256 (chiave da PBKDF2-SHA-256, 310 000 passaggi): senza la frase restano illeggibili.
     La frase non si salva da nessuna parte; dimenticarla significa perdere quei dati (non il resto).
   ===================================================================== */
export const Privacy = (() => {
  const CFG = 'file360.privacy';
  const KEEP = k => k === CFG || k === 'officina-theme' || k === 'file360-theme';
  const OURS = k => /^(officina|file360)/.test(k);
  const PERSONAL = k =>
    k === 'officina-profilo' ||
    k === 'officina-firme' ||
    k === 'officina.moduli' ||
    k === 'officina.moduli.valori' ||
    k === 'file360.stamps' ||
    k === 'officina.ocr.impara' ||
    k === 'officina-contratto';
  const S = typeof Storage !== 'undefined' ? Storage.prototype : null;
  const gi = S && S.getItem,
    si = S && S.setItem,
    ri = S && S.removeItem;
  const raw = {
    get: k => {
      try {
        return gi.call(localStorage, k);
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        si.call(localStorage, k, v);
      } catch {}
    },
    del: k => {
      try {
        ri.call(localStorage, k);
      } catch {}
    },
  };
  const cfg = () => {
    try {
      return JSON.parse(raw.get(CFG)) || {};
    } catch {
      return {};
    }
  };
  const setCfg = c => raw.set(CFG, JSON.stringify(c));
  let key = null;
  const plain = new Map();
  let warned = false;
  const vaultOn = () => !!cfg().vault;
  const b64 = u => btoa(String.fromCharCode(...u)),
    unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const te = new TextEncoder(),
    td = new TextDecoder();
  async function derive(pass, salt, iter) {
    const base = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
  }
  async function enc(k, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, te.encode(text)));
    const o = new Uint8Array(12 + ct.length);
    o.set(iv);
    o.set(ct, 12);
    return 'enc1:' + b64(o);
  }
  async function dec(k, s) {
    const u = unb64(s.slice(5));
    return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, k, u.slice(12)));
  }
  const personalKeys = () => {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && PERSONAL(k)) out.push(k);
      }
    } catch {}
    return out;
  };
  // la memoria del browser passa di qui: i dati personali, se protetti, si leggono e scrivono solo sbloccati (e cifrati)
  if (S) {
    S.getItem = function (k) {
      if (this === window.localStorage && PERSONAL(k) && vaultOn()) return key && plain.has(k) ? plain.get(k) : null;
      return gi.call(this, k);
    };
    S.setItem = function (k, v) {
      if (this === window.localStorage && PERSONAL(k) && vaultOn()) {
        if (!key) {
          if (!warned) {
            warned = true;
            setTimeout(
              () => typeof toastActions === 'function' && toastActions('Dati personali protetti: sbloccali per salvarli', [['Sblocca', () => open()]]),
              0,
            );
          }
          return;
        }
        plain.set(k, String(v));
        enc(key, String(v))
          .then(c => raw.set(k, c))
          .catch(e => console.warn('cifratura', e));
        return;
      }
      return si.call(this, k, v);
    };
    S.removeItem = function (k) {
      if (this === window.localStorage) plain.delete(k);
      return ri.call(this, k);
    };
  }
  async function protect(pass) {
    const salt = crypto.getRandomValues(new Uint8Array(16)),
      iter = 310000,
      k = await derive(pass, salt, iter);
    const vals = personalKeys().map(n => [n, raw.get(n)]);
    for (const [n, v] of vals)
      if (v != null && !v.startsWith('enc1:')) {
        raw.set(n, await enc(k, v));
        plain.set(n, v);
      }
    setCfg({ ...cfg(), vault: { salt: b64(salt), iter, check: await enc(k, 'file360') } });
    key = k;
  }
  async function unlock(pass) {
    const v = cfg().vault;
    if (!v) return true;
    const k = await derive(pass, unb64(v.salt), v.iter);
    try {
      if ((await dec(k, v.check)) !== 'file360') return false;
    } catch {
      return false;
    }
    plain.clear();
    for (const n of personalKeys()) {
      const c = raw.get(n);
      if (c && c.startsWith('enc1:')) {
        try {
          plain.set(n, await dec(k, c));
        } catch {}
      } else if (c != null) plain.set(n, c);
    }
    key = k;
    return true;
  }
  function lock() {
    key = null;
    plain.clear();
  }
  async function unprotect(pass) {
    if (!key && !(await unlock(pass))) return false;
    for (const [n, v] of plain) raw.set(n, v);
    const c = cfg();
    delete c.vault;
    setCfg(c);
    lock();
    return true;
  }
  // cancellazioni
  const memClear = () => {
    try {
      Moduli.SharedRead?.clear();
    } catch {}
    try {
      READ_CACHE.clear();
    } catch {}
    try {
      Moduli.OcrPool?.clear();
    } catch {}
  };
  // le scelte salvate con una ricetta (altri-file.js) vanno via con le ricette, il resto con i progetti
  async function clearRipresa(ricette) {
    const ks = (await Store.keys('ripresa')).filter(k => String(k).startsWith('ricetta:') === ricette);
    if (ks.length) await Store.batch('ripresa', o => ks.forEach(k => o.delete(k)));
  }
  async function clearProjects() {
    try {
      await Store.clear('progetti');
      await Store.clear('blobs');
      await clearRipresa(false);
    } catch (e) {
      console.warn(e);
    }
  }
  async function clearLog() {
    try {
      await Store.clear('attivita');
    } catch (e) {
      console.warn(e);
    }
  }
  function clearPersonal() {
    for (const n of personalKeys()) raw.del(n);
    plain.clear();
  }
  function clearPrefs() {
    clearRipresa(true).catch(() => {});
    const ks = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && OURS(k) && !KEEP(k) && !PERSONAL(k)) ks.push(k);
      }
    } catch {}
    ks.forEach(raw.del);
    try {
      for (const k of Object.keys(sessionStorage)) if (OURS(k)) sessionStorage.removeItem(k);
    } catch {}
  }
  async function clearAll() {
    memClear();
    clearPersonal();
    clearPrefs();
    await clearProjects();
    await clearLog();
    const c = cfg();
    delete c.vault;
    setCfg(c);
    lock();
  }
  // scadenza e «nessuna traccia», all'avvio
  async function startup() {
    const c = cfg();
    if (c.temp) {
      clearPersonal();
      clearPrefs();
      await clearProjects();
      await clearLog();
      return;
    }
    const days = c.days ?? 90;
    if (!days) return;
    const cut = Date.now() - days * 86400e3;
    try {
      const ps = await Store.all('progetti'),
        old = ps.filter(p => (p.updated || p.created || 0) < cut && !p.open);
      if (old.length) {
        await Store.batch('progetti', o => old.forEach(p => o.delete(p.id)));
        const used = new Set((await Store.all('progetti')).flatMap(p => [...(p.versions || []), ...(p.files || []), ...(p.results || [])].map(x => x.key)));
        const dead = (await Store.keys('blobs')).filter(k => !used.has(k));
        if (dead.length) await Store.batch('blobs', o => dead.forEach(k => o.delete(k)));
      }
      const log = await Store.all('attivita'),
        oldL = log.filter(e => (e.at || 0) < cut);
      if (oldL.length) await Store.batch('attivita', o => oldL.forEach(e => o.delete(e.id)));
    } catch (e) {
      console.warn('scadenza dei dati', e);
    }
  }
  if (typeof window !== 'undefined') {
    setTimeout(() => {
      startup();
      if (vaultOn() && personalKeys().length && typeof toastActions === 'function')
        toastActions('I tuoi dati personali salvati sono protetti dalla frase segreta', [['Sblocca', () => open()]], 9000);
    }, 1500);
    window.addEventListener('pagehide', () => {
      if (cfg().temp) {
        clearPersonal();
        clearPrefs();
        clearProjects();
        clearLog();
      }
    });
  }
  // la finestra (PrivacyFinestra, in privacy-finestra.js) arriva quando si apre
  const open = () =>
    carica('PrivacyFinestra').then(
      m => m.PrivacyFinestra.open(),
      e => Errors.show(e),
    );
  return {
    open,
    protect,
    unlock,
    lock,
    unprotect,
    clearAll,
    clearProjects,
    clearLog,
    clearPersonal,
    clearPrefs,
    memClear,
    cfg,
    setCfg,
    startup,
    vaultOn,
    isLocked: () => vaultOn() && !key,
    chiavi: { raw, OURS, KEEP, PERSONAL },
  };
})();
