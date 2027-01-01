import { Apri } from './apri.js';
import { Moduli, OPEN_MODALS, Stato, carica, toast } from './avvio.js';
import { Flow } from './documento-attivo.js';
import { Errors } from './errori.js';
import { Finestre } from './finestre.js';
import { $, IS_ARTIFACT, IS_SITE, IS_TOUCH, SITE_BASE, h, ic } from './fondamenta.js';
import { Drawer, Prefs, RAIL_ON, buildRail, markRail } from './home.js';
import { Installa } from './installa.js';
import { warmLibs } from './librerie.js';
import { Brand } from './marchio.js';
import { handoff, nav, route } from './navigazione.js';
import { Privacy } from './privacy.js';
import { PATH_MODE } from './sito-pagine.js';
import { TOOLS } from './strumenti-elenco.js';
/* =====================================================================
   Preferiti, Recenti e Command Palette — il cuore dell’efficienza
   Pensati per chi apre lo stesso strumento 20 volte al giorno e per
   chi cerca “oscurare” o “unire” senza ricordare il nome esatto.
   ===================================================================== */
export const Favs = (() => {
  const KEY = 'officina-favs';
  let set = new Set();
  try {
    set = new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
  } catch {}
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify([...set]));
    } catch {}
  };
  const has = id => set.has(id);
  const toggle = id => {
    if (set.has(id)) set.delete(id);
    else set.add(id);
    save();
    // aggiorna subito i puntini oro nella rail
    try {
      if (typeof buildRail === 'function') buildRail();
      if (typeof markRail === 'function') markRail(typeof RAIL_ON !== 'undefined' ? RAIL_ON : '');
    } catch {}
    listeners.forEach(f => {
      try {
        f(id);
      } catch (e) {
        console.warn(e);
      }
    });
    return set.has(id);
  };
  const listeners = new Set();
  const on = f => listeners.add(f),
    off = f => listeners.delete(f);
  const list = () => [...set].filter(id => TOOLS[id]);
  return { has, toggle, list, on, off };
})();

export const Recents = (() => {
  const KEY = 'officina-recents',
    MAX = 8;
  // al caricamento la lista si legge com'è: il filtro sugli strumenti esistenti lo fa get() (TOOLS si esegue dopo questo file)
  let list = [];
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (Array.isArray(x)) list = x.filter(id => typeof id === 'string');
  } catch {}
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch {}
  };
  const push = id => {
    if (!TOOLS[id]) return;
    list = [id, ...list.filter(x => x !== id)].slice(0, MAX);
    save();
  };
  const get = () => list.filter(id => TOOLS[id]);
  return { push, get };
})();

/* La ricerca (Ctrl K) — la facciata nel nucleo. La finestra, la classifica e i sinonimi (CmdPalette e CMD_SYNONYMS, in
   cerca.js) arrivano alla prima ricerca; le scorciatoie da tastiera ci sono da subito. */
export const Cmd = (() => {
  const corpo = () => carica('CmdPalette').then(m => m.CmdPalette);
  // chi apre la ricerca appena entrato e scrive subito non perde le lettere: finché la finestra non è arrivata si tengono da
  // parte, e «Invio» apre il primo risultato appena c'è
  const inAttesa = q => {
    let testo = q || '',
      invio = false;
    const tasti = e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1) testo += e.key;
      else if (e.key === 'Backspace') testo = testo.slice(0, -1);
      else if (e.key === 'Enter') invio = true;
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    addEventListener('keydown', tasti, true);
    return x => {
      removeEventListener('keydown', tasti, true);
      if (!x) return;
      x.show(testo || q);
      if (!invio) return;
      // prima la finestra prende il fuoco, così chiudendosi lo restituisce allo strumento
      const campo = document.querySelector('.cmd-input');
      campo?.addEventListener('focus', () => setTimeout(() => campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))), {
        once: true,
      });
    };
  };
  let arriva = false;
  const show = (q = null) => {
    const c = Moduli.CmdPalette;
    if (c) c.show(q);
    else if (!arriva) {
      arriva = true;
      const apri = inAttesa(q);
      corpo()
        .then(apri, e => {
          apri();
          Errors.show(e);
        })
        .finally(() => {
          arriva = false;
        });
    }
  };
  // Scorciatoie globali: Ctrl/Cmd+K cerca, / apre la ricerca, Ctrl/Cmd+S scarica il PDF attivo, Ctrl/Cmd+P lo stampa.
  addEventListener('keydown', e => {
    const tag = ((e.target && e.target.tagName) || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      show();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      if (typeof Flow !== 'undefined' && Flow.active()) {
        e.preventDefault();
        Flow.downloadCurrent();
        return;
      }
    }
    // stampa il documento che si vede (non la pagina di file360 che lo mostra); con una finestra aperta decide lei
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p' && !e.defaultPrevented && !OPEN_MODALS.size) {
      if (Flow.active() && document.querySelector('.docbar:not(.sl-barra-file), .wb-doc')) {
        e.preventDefault();
        Flow.printCurrent();
        return;
      }
    }
    if (!typing && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      show();
    }
  });
  return {
    show,
    toggle: show,
    close: o => Moduli.CmdPalette?.close(o),
    // la classifica della ricerca: finché il modulo non c'è (pochi istanti) basta il titolo e la descrizione
    rank: q => {
      const c = Moduli.CmdPalette;
      if (c) return c.rank(q);
      corpo().catch(() => {});
      const s = String(q || '').toLowerCase();
      return Object.keys(TOOLS).filter(id => (TOOLS[id].title + ' ' + TOOLS[id].desc).toLowerCase().includes(s));
    },
    prepara: () => corpo(),
  };
})();

export function initApp() {
  if (window.__oauthPopup) return; // finestra di ritorno dall'accesso a un servizio cloud
  Prefs.apply();
  // logo nella barra in alto e come icona della scheda
  $('#brand-logo').innerHTML = Brand.logoSvg(46, { live: true });
  let link = document.querySelector('link[rel=icon]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.append(link);
  }
  if (!link.dataset.static) link.href = Brand.favicon();
  // icona per «Aggiungi alla schermata Home» (iPhone, iPad, Android)
  try {
    if (!document.querySelector('link[rel=apple-touch-icon]')) {
      const img = new Image();
      img.onload = () => {
        const c = h('canvas', { width: 180, height: 180 }),
          x = c.getContext('2d');
        x.fillStyle = '#F4F2ED';
        x.fillRect(0, 0, 180, 180);
        x.drawImage(img, 26, 26, 128, 128);
        document.head.append(h('link', { rel: 'apple-touch-icon', href: c.toDataURL('image/png') }));
      };
      img.src = 'data:image/svg+xml,' + encodeURIComponent(Brand.logoSvg(128));
    }
  } catch {}
  $('#shield-ic').replaceChildren(ic('shield', 15, 2.2));
  if (IS_ARTIFACT || IS_TOUCH) {
    const sp = $('#shield-ic').nextElementSibling;
    if (sp) sp.textContent = 'I file restano sul tuo dispositivo';
  }
  if (IS_SITE) {
    // sito online: niente «sul tuo computer», si dice che i file non vengono caricati
    const sp = $('#shield-ic').nextElementSibling;
    if (sp) sp.textContent = 'Nessun caricamento dei file';
    // (accanto al logo solo il nome: la frase descrittiva è stata tolta)
    const pr = document.querySelector('.privacy');
    if (pr) pr.title = 'I documenti vengono elaborati nel browser: non vengono caricati su nessun server.';
  }
  // il bollino della privacy apre il centro privacy (cosa resta sul dispositivo, cancellazione, protezione)
  {
    const pr = document.querySelector('.privacy');
    if (pr) {
      pr.title += ' Clicca per vedere e cancellare ciò che resta sul dispositivo.';
      pr.setAttribute('role', 'button');
      pr.tabIndex = 0;
      pr.style.cursor = 'pointer';
      pr.addEventListener('click', () => Privacy.open());
      pr.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          Privacy.open();
        }
      });
    }
  }
  const menuBtn = $('#menu-btn');
  if (menuBtn) {
    menuBtn.replaceChildren(ic('menu', 22));
    menuBtn.onclick = () => Drawer.toggle();
  }
  const searchBtn = $('#search-btn');
  if (searchBtn) {
    const sic = $('#search-ic');
    if (sic) sic.replaceChildren(ic('search', 18));
    searchBtn.onclick = () => Cmd.show();
  }
  const themeBtn = $('#theme-btn');
  if (IS_ARTIFACT) {
    // the viewer chooses the theme (light/dark/system); the page follows it
    themeBtn.hidden = true;
  } else {
    /* tema: segue il dispositivo (e cambia con lui); se il dispositivo non ne indica uno, si regola sull'ora:
       scuro dalle 15:00 alle 7:00. Una scelta fatta col pulsante resta finché non si torna ad «Automatico» dal menu. */
    const KEY = 'file360-theme',
      mqD = matchMedia('(prefers-color-scheme: dark)'),
      mqL = matchMedia('(prefers-color-scheme: light)');
    let clock = 0;
    const choice = () => {
      try {
        const v = localStorage.getItem(KEY);
        return v === 'dark' || v === 'light' ? v : 'auto';
      } catch {
        return 'auto';
      }
    };
    const byClock = () => {
      const hr = new Date().getHours();
      return hr >= 15 || hr < 7 ? 'dark' : 'light';
    };
    const apply = () => {
      const c = choice(),
        t = c !== 'auto' ? c : mqD.matches ? 'dark' : mqL.matches ? 'light' : byClock();
      document.documentElement.dataset.theme = t;
      themeBtn.replaceChildren(ic(t === 'dark' ? 'sun' : 'moon', 18));
      const lab = t === 'dark' ? 'Attiva il tema chiaro' : 'Attiva il tema scuro';
      themeBtn.setAttribute('aria-label', lab);
      themeBtn.title = lab;
      themeBtn.setAttribute('aria-pressed', String(t === 'dark'));
      clearInterval(clock);
      if (c === 'auto' && !mqD.matches && !mqL.matches) clock = setInterval(apply, 60000);
      if (typeof Drawer !== 'undefined') Drawer.refresh();
    };
    window.Theme = {
      choice,
      set: c => {
        try {
          c === 'auto' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, c);
        } catch {}
        apply();
      },
      apply,
    };
    try {
      localStorage.removeItem('officina-theme');
    } catch {} // la vecchia chiave salvava il tema a ogni avvio: non era una scelta
    mqD.addEventListener?.('change', apply);
    mqL.addEventListener?.('change', apply);
    apply();
    themeBtn.onclick = () => Theme.set(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  }
  if (typeof Installa !== 'undefined') {
    Installa.init();
    Installa.onCambio(() => {
      Drawer.refresh();
      document.querySelectorAll('.inst-tip').forEach(t => {
        if (!Installa.proponibile()) t.remove();
      });
    });
  }
  $('#brand').onclick = () => nav('');
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => e.preventDefault());
  // cambio di pagina (anche con «indietro» del browser): prima si applicano le modifiche in sospeso
  let lastUrl = location.href;
  // Dopo un tocco o un clic la schermata nuova si costruisce subito dopo il fotogramma successivo: il telefono mostra
  // prima che ha ricevuto il tocco (il riquadro premuto) e poi lo strumento, invece di restare fermo finché lo strumento
  // è pronto (risposta al tocco circa 200 ms più rapida su un telefono medio; il tempo totale non cambia)
  const dopoIlDisegno = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  Stato.navHandler = async () => {
    if (location.href === lastUrl) return;
    const tocco = /^(click|keydown|pointerup)$/.test(window.event?.type || '') && !document.hidden;
    const ok = await Flow.beforeRoute();
    if (!ok) {
      history.replaceState(null, '', lastUrl);
      return;
    }
    const dove = (lastUrl = location.href);
    if (tocco) {
      await dopoIlDisegno();
      if (location.href !== dove) return; // nel frattempo si è andati altrove: ci pensa il passaggio successivo
    }
    route();
    lastUrl = location.href;
  };
  window.addEventListener('hashchange', Stato.navHandler);
  // sito installato come app: funziona anche senza rete (service worker) e apre i PDF scelti con «Apri con»
  if (window.OFFICINA_PWA && 'serviceWorker' in navigator && /^https:$|^http:$/.test(location.protocol)) {
    // (dalla radice del sito, anche se la pagina aperta è quella di uno strumento; subito se la pagina è già caricata)
    // il resto del codice (strumenti, pagine, finestra ZIP) si conserva in un secondo tempo: subito se file360 è installato
    // come app, altrimenti appena la pagina è ferma e solo se la rete non è a risparmio o lenta (lì arriva strumento per strumento)
    const completa = () => navigator.serviceWorker.ready.then(r => r.active?.postMessage({ t: 'completa' })).catch(() => {});
    const comeApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const reteLibera = () => {
      const c = navigator.connection;
      return !c || (!c.saveData && !/(^|-)(2g|3g)$/.test(c.effectiveType || ''));
    };
    const reg = () => {
      navigator.serviceWorker
        .register(new URL('sw.js', SITE_BASE).href, { scope: new URL(SITE_BASE).pathname })
        .catch(e => console.warn('app senza rete non disponibile', e));
      if (comeApp()) completa();
      else
        navigator.serviceWorker.ready.then(() =>
          (window.requestIdleCallback || (f => setTimeout(f, 200)))(
            () => {
              if (reteLibera()) completa();
            },
            { timeout: 4000 },
          ),
        );
    };
    addEventListener('appinstalled', completa);
    if (document.readyState === 'complete') reg();
    else addEventListener('load', reg);
  }
  // app installata: le finestre aperte si conoscono (elenco dei file aperti, passaggio dall'una all'altra, titolo col file)
  Finestre.avvia();
  // le cartelle che una ricetta tiene d'occhio (altri-file/veglia.js)
  try {
    if (localStorage.getItem('file360.veglia')) setTimeout(() => carica('vegliaRiprendi').then(m => m.vegliaRiprendi()), 2500);
  } catch {}
  // «Apri con file360» dal computer (app installata): ogni file si apre nel visore, il file al centro
  if ('launchQueue' in window)
    launchQueue.setConsumer(async p => {
      const hs = p.files || [];
      const files = await Promise.all(hs.map(fh => fh.getFile().catch(() => null)));
      if (!files.some(Boolean)) return;
      // tasto destro di Windows sugli ZIP («file360 › Estrai qui…»): se Chrome ha ancora in memoria il manifest di prima,
      // lo ZIP e il file-segnale arrivano qui invece che alla finestra ZIP: glieli si passa con l'azione scelta (solo il
      // contenuto: un handle salvato in IndexedDB e riletto da un'altra pagina può far chiudere il browser)
      if (window.OFFICINA_PWA && hs.some(fh => /\.f360(op|\.zip)$/i.test(fh.name))) {
        try {
          const voci = files.filter(Boolean).map(file => ({ file }));
          const d = await new Promise((ok, ko) => {
            const r = indexedDB.open('file360-consegne', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('kv');
            r.onsuccess = () => ok(r.result);
            r.onerror = () => ko(r.error);
          });
          const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
          await new Promise((ok, ko) => {
            const t = d.transaction('kv', 'readwrite');
            t.objectStore('kv').put({ voci }, id);
            t.oncomplete = ok;
            t.onerror = () => ko(t.error);
          });
          d.close();
          location.replace(new URL('cartella/?consegna=' + id, SITE_BASE).href);
          return;
        } catch (e) {
          console.warn('passaggio alla finestra ZIP', e);
        }
      }
      Apri.mostra(files.filter(Boolean));
    });
  // file passati dalla finestra della cartella ZIP: restano nel browser (IndexedDB) solo il tempo del passaggio
  {
    const cid = location.search.match(/[?&]consegna=([a-z0-9]{6,24})/)?.[1];
    if (cid)
      (async () => {
        let v = null;
        try {
          const d = await new Promise((ok, ko) => {
            const r = indexedDB.open('file360-consegne', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('kv');
            r.onsuccess = () => ok(r.result);
            r.onerror = () => ko(r.error);
          });
          v = await new Promise((ok, ko) => {
            const t = d.transaction('kv', 'readwrite'),
              s = t.objectStore('kv'),
              q = s.get(cid);
            s.delete(cid);
            t.oncomplete = () => ok(q.result);
            t.onerror = () => ko(t.error);
          });
          d.close();
        } catch (e) {
          console.warn('consegna', e);
        }
        const files = (v?.files || []).filter(f => f instanceof Blob);
        try {
          history.replaceState(null, '', location.pathname);
        } catch {}
        if (!files.length) {
          if (Apri.inArrivo()) {
            Apri.annullaArrivo();
            route();
          }
          toast('I file non sono più disponibili: riaprili dalla cartella.', 'warn');
          return;
        }
        if (v.strumento && TOOLS[v.strumento]) handoff(v.strumento, files.length > 1 ? files : files[0]);
        else Apri.mostra(files, { galleria: v.strumento === 'galleria' });
      })();
  }
  if (PATH_MODE) window.addEventListener('popstate', Stato.navHandler);
  buildRail();
  route();
  lastUrl = location.href;
  warmLibs();
}

/* =====================================================================
   Unisci · Dividi · Comprimi · Ruota · Ordina · Numerazione
   ===================================================================== */
