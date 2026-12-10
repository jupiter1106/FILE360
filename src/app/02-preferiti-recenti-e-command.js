import { Brand, Errors, MAX_CANVAS_PX, Moduli, Privacy, Stato, carica, iconBtn, modal, toast, warmLibs } from './00-avvio.js';
import { Drawer, PATH_MODE, Prefs, RAIL_ON, TOOLS, buildRail, handoff, markRail, nav, route } from './01-motore-testo-pdf.js';
import { Installa } from './02b-installa.js';
import { Flow } from './15-anteprima-documento-attivo-progetti.js';
import { Apri } from './22-apri.js';
import { $, IS_ARTIFACT, IS_SITE, IS_TOUCH, SITE_BASE, h, ic } from './fondamenta.js';
/* =====================================================================
   Preferiti, Recenti e Command Palette — il cuore dell’efficienza
   Pensati per chi apre lo stesso strumento 20 volte al giorno e per
   chi cerca “oscurare” o “unire” senza ricordare il nome esatto.
   ===================================================================== */
export const Favs = (() => {
  const KEY = 'officina-favs';
  let set = new Set();
  try { set = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...set])); } catch { } };
  const has = id => set.has(id);
  const toggle = id => {
    if (set.has(id)) set.delete(id); else set.add(id);
    save();
    // aggiorna subito i puntini oro nella rail
    try { if (typeof buildRail === 'function') buildRail(); if (typeof markRail === 'function') markRail(typeof RAIL_ON !== 'undefined' ? RAIL_ON : ''); } catch {}
    listeners.forEach(f => { try { f(id); } catch (e) { console.warn(e); } });
    return set.has(id);
  };
  const listeners = new Set();
  const on = f => listeners.add(f), off = f => listeners.delete(f);
  const list = () => [...set].filter(id => TOOLS[id]);
  return { has, toggle, list, on, off };
})();

export const Recents = (() => {
  const KEY = 'officina-recents', MAX = 8;
  // al caricamento la lista si legge com'è: il filtro sugli strumenti esistenti lo fa get() (TOOLS si esegue dopo questo file)
  let list = [];
  try { const x = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(x)) list = x.filter(id => typeof id === 'string'); } catch { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { } };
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
  const show = (q = null) => { const c = Moduli.CmdPalette; if (c) c.show(q); else corpo().then(x => x.show(q)).catch(e => Errors.show(e)); };
  // Scorciatoie globali: Ctrl/Cmd+K cerca, / apre la ricerca, Ctrl/Cmd+S scarica il PDF attivo.
  addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); show(); return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      if (typeof Flow !== 'undefined' && Flow.active()) { e.preventDefault(); Flow.downloadCurrent(); return; }
    }
    if (!typing && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); show();
    }
  });
  return {
    show, toggle: show,
    close: o => Moduli.CmdPalette?.close(o),
    // la classifica della ricerca: finché il modulo non c'è (pochi istanti) basta il titolo e la descrizione
    rank: q => {
      const c = Moduli.CmdPalette; if (c) return c.rank(q);
      corpo().catch(() => { });
      const s = String(q || '').toLowerCase();
      return Object.keys(TOOLS).filter(id => (TOOLS[id].title + ' ' + TOOLS[id].desc).toLowerCase().includes(s));
    },
    prepara: () => corpo(),
  };
})();

export function initApp() {
  if (window.__oauthPopup) return;   // finestra di ritorno dall'accesso a un servizio cloud
  Prefs.apply();
  // logo nella barra in alto e come icona della scheda
  $('#brand-logo').innerHTML = Brand.logoSvg(46, { live: true });
  let link = document.querySelector('link[rel=icon]');
  if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.append(link); }
  if (!link.dataset.static) link.href = Brand.favicon();
  // icona per «Aggiungi alla schermata Home» (iPhone, iPad, Android)
  try {
    if (!document.querySelector('link[rel=apple-touch-icon]')) {
      const img = new Image(); img.onload = () => { const c = h('canvas', { width: 180, height: 180 }), x = c.getContext('2d'); x.fillStyle = '#F4F2ED'; x.fillRect(0, 0, 180, 180); x.drawImage(img, 26, 26, 128, 128); document.head.append(h('link', { rel: 'apple-touch-icon', href: c.toDataURL('image/png') })); };
      img.src = 'data:image/svg+xml,' + encodeURIComponent(Brand.logoSvg(128));
    }
  } catch { }
  $('#shield-ic').replaceChildren(ic('shield', 15, 2.2));
  if (IS_ARTIFACT || IS_TOUCH) { const sp = $('#shield-ic').nextElementSibling; if (sp) sp.textContent = 'I file restano sul tuo dispositivo'; }
  if (IS_SITE) {   // sito online: niente «sul tuo computer», si dice che i file non vengono caricati
    const sp = $('#shield-ic').nextElementSibling; if (sp) sp.textContent = 'Nessun caricamento dei file';
    // (accanto al logo solo il nome: la frase descrittiva è stata tolta)
    const pr = document.querySelector('.privacy'); if (pr) pr.title = 'I documenti vengono elaborati nel browser: non vengono caricati su nessun server.';
  }
  // il bollino della privacy apre il centro privacy (cosa resta sul dispositivo, cancellazione, protezione)
  { const pr = document.querySelector('.privacy'); if (pr) { pr.title += ' Clicca per vedere e cancellare ciò che resta sul dispositivo.'; pr.setAttribute('role', 'button'); pr.tabIndex = 0; pr.style.cursor = 'pointer'; pr.addEventListener('click', () => Privacy.open()); pr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); Privacy.open(); } }); } }
  const menuBtn = $('#menu-btn');
  if (menuBtn) { menuBtn.replaceChildren(ic('menu', 22)); menuBtn.onclick = () => Drawer.toggle(); }
  const searchBtn = $('#search-btn');
  if (searchBtn) {
    const sic = $('#search-ic'); if (sic) sic.replaceChildren(ic('search', 18));
    searchBtn.onclick = () => Cmd.show();
  }
  const themeBtn = $('#theme-btn');
  if (IS_ARTIFACT) {
    // the viewer chooses the theme (light/dark/system); the page follows it
    themeBtn.hidden = true;
  } else {
    /* tema: segue il dispositivo (e cambia con lui); se il dispositivo non ne indica uno, si regola sull'ora:
       scuro dalle 15:00 alle 7:00. Una scelta fatta col pulsante resta finché non si torna ad «Automatico» dal menu. */
    const KEY = 'file360-theme', mqD = matchMedia('(prefers-color-scheme: dark)'), mqL = matchMedia('(prefers-color-scheme: light)');
    let clock = 0;
    const choice = () => { try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : 'auto'; } catch { return 'auto'; } };
    const byClock = () => { const hr = new Date().getHours(); return hr >= 15 || hr < 7 ? 'dark' : 'light'; };
    const apply = () => {
      const c = choice(), t = c !== 'auto' ? c : mqD.matches ? 'dark' : mqL.matches ? 'light' : byClock();
      document.documentElement.dataset.theme = t;
      themeBtn.replaceChildren(ic(t === 'dark' ? 'sun' : 'moon', 18));
      const lab = t === 'dark' ? 'Attiva il tema chiaro' : 'Attiva il tema scuro';
      themeBtn.setAttribute('aria-label', lab); themeBtn.title = lab; themeBtn.setAttribute('aria-pressed', String(t === 'dark'));
      clearInterval(clock); if (c === 'auto' && !mqD.matches && !mqL.matches) clock = setInterval(apply, 60000);
      if (typeof Drawer !== 'undefined') Drawer.refresh();
    };
    window.Theme = { choice, set: c => { try { c === 'auto' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, c); } catch { } apply(); }, apply };
    try { localStorage.removeItem('officina-theme'); } catch { }   // la vecchia chiave salvava il tema a ogni avvio: non era una scelta
    mqD.addEventListener?.('change', apply); mqL.addEventListener?.('change', apply);
    apply();
    themeBtn.onclick = () => Theme.set(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  }
  if (typeof Installa !== 'undefined') { Installa.init(); Installa.onCambio(() => { Drawer.refresh(); document.querySelectorAll('.inst-tip').forEach(t => { if (!Installa.proponibile()) t.remove(); }); }); }
  $('#brand').onclick = () => nav('');
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => e.preventDefault());
  // cambio di pagina (anche con «indietro» del browser): prima si applicano le modifiche in sospeso
  let lastUrl = location.href;
  Stato.navHandler = async () => {
    if (location.href === lastUrl) return;
    const ok = await Flow.beforeRoute();
    if (!ok) { history.replaceState(null, '', lastUrl); return; }
    route(); lastUrl = location.href;
  };
  window.addEventListener('hashchange', Stato.navHandler);
  // sito installato come app: funziona anche senza rete (service worker) e apre i PDF scelti con «Apri con»
  if (window.OFFICINA_PWA && 'serviceWorker' in navigator && /^https:$|^http:$/.test(location.protocol)) {
    // (dalla radice del sito, anche se la pagina aperta è quella di uno strumento; subito se la pagina è già caricata)
    // il resto del codice (strumenti, pagine, finestra ZIP) si conserva in un secondo tempo: subito se file360 è installato
    // come app, altrimenti appena la pagina è ferma e solo se la rete non è a risparmio o lenta (lì arriva strumento per strumento)
    const completa = () => navigator.serviceWorker.ready.then(r => r.active?.postMessage({ t: 'completa' })).catch(() => { });
    const comeApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const reteLibera = () => { const c = navigator.connection; return !c || (!c.saveData && !/(^|-)(2g|3g)$/.test(c.effectiveType || '')); };
    const reg = () => {
      navigator.serviceWorker.register(new URL('sw.js', SITE_BASE).href, { scope: new URL(SITE_BASE).pathname }).catch(e => console.warn('app senza rete non disponibile', e));
      if (comeApp()) completa(); else navigator.serviceWorker.ready.then(() => (window.requestIdleCallback || (f => setTimeout(f, 200)))(() => { if (reteLibera()) completa(); }, { timeout: 4000 }));
    };
    addEventListener('appinstalled', completa);
    if (document.readyState === 'complete') reg(); else addEventListener('load', reg);
  }
  // «Apri con file360» dal computer (app installata): ogni file si apre nel visore, il file al centro
  if ('launchQueue' in window) launchQueue.setConsumer(async p => {
    const hs = p.files || [];
    const files = (await Promise.all(hs.map(fh => fh.getFile().catch(() => null)))); if (!files.some(Boolean)) return;
    // tasto destro di Windows sugli ZIP («file360 › Estrai qui…»): se Chrome ha ancora in memoria il manifest di prima,
    // lo ZIP e il file-segnale arrivano qui invece che alla finestra ZIP: glieli si passa con l'azione scelta (solo il
    // contenuto: un handle salvato in IndexedDB e riletto da un'altra pagina può far chiudere il browser)
    if (window.OFFICINA_PWA && hs.some(fh => /\.f360(op|\.zip)$/i.test(fh.name))) {
      try {
        const voci = files.filter(Boolean).map(file => ({ file }));
        const d = await new Promise((ok, ko) => { const r = indexedDB.open('file360-consegne', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        await new Promise((ok, ko) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put({ voci }, id); t.oncomplete = ok; t.onerror = () => ko(t.error); }); d.close();
        location.replace(new URL('cartella/?consegna=' + id, SITE_BASE).href); return;
      } catch (e) { console.warn('passaggio alla finestra ZIP', e); }
    }
    Apri.mostra(files.filter(Boolean));
  });
  // file passati dalla finestra della cartella ZIP: restano nel browser (IndexedDB) solo il tempo del passaggio
  { const cid = location.search.match(/[?&]consegna=([a-z0-9]{6,24})/)?.[1]; if (cid) (async () => {
    let v = null;
    try {
      const d = await new Promise((ok, ko) => { const r = indexedDB.open('file360-consegne', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
      v = await new Promise((ok, ko) => { const t = d.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get(cid); s.delete(cid); t.oncomplete = () => ok(q.result); t.onerror = () => ko(t.error); });
      d.close();
    } catch (e) { console.warn('consegna', e); }
    const files = (v?.files || []).filter(f => f instanceof Blob);
    try { history.replaceState(null, '', location.pathname); } catch { }
    if (!files.length) { if (Apri.inArrivo()) { Apri.annullaArrivo(); route(); } toast('I file non sono più disponibili: riaprili dalla cartella.', 'warn'); return; }
    if (v.strumento && TOOLS[v.strumento]) handoff(v.strumento, files.length > 1 ? files : files[0]); else Apri.mostra(files, { galleria: v.strumento === 'galleria' });
  })(); }
  if (PATH_MODE) window.addEventListener('popstate', Stato.navHandler);
  buildRail();
  route(); lastUrl = location.href;
  warmLibs();
}

/* =====================================================================
   Unisci · Dividi · Comprimi · Ruota · Ordina · Numerazione
   ===================================================================== */

/* ---------- anteprima grande di una pagina ----------
   frecce ← → (o i pulsanti) per passare alle altre, + e − per ingrandire, Esc per chiudere; al telefono si scorre col dito quando è ingrandita */
export const PageLook = {
  open(list, start = 0) {
    if (!list.length) return;
    let i = start, zoom = 1, gen = 0;
    const view = h('div', { class: 'pl-view', tabindex: 0, 'aria-label': 'Pagina ingrandita' });
    const title = h('h3', { class: 'pl-t' }), pos = h('span', { class: 'muted small pl-pos', 'aria-live': 'polite' });
    const prev = iconBtn('left', 'Pagina precedente', () => go(-1)), next = iconBtn('right', 'Pagina successiva', () => go(1));
    const zLbl = h('span', { class: 'pl-z small' });
    const zout = iconBtn('zoomout', 'Riduci', () => setZoom(zoom / 1.5)), zin = iconBtn('zoomin', 'Ingrandisci', () => setZoom(zoom * 1.5)), zfit = iconBtn('fit', 'Adatta alla finestra', () => setZoom(1));
    const close = iconBtn('x', 'Chiudi', () => m.close());
    const m = modal([h('div', { class: 'pl-head' }, title, pos, h('span', { class: 'grow' }), zout, zLbl, zin, zfit, close),
      h('div', { class: 'pl-body' }, prev, view, next)], { cls: 'pl-modal' });
    m.box.addEventListener('keydown', e => {
      if (e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowLeft' && zoom === 1) { e.preventDefault(); go(-1); }
      else if (e.key === 'ArrowRight' && zoom === 1) { e.preventDefault(); go(1); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(zoom * 1.5); }
      else if (e.key === '-') { e.preventDefault(); setZoom(zoom / 1.5); }
      else if (e.key === '0') { e.preventDefault(); setZoom(1); }
    });
    // al tocco: scorrimento orizzontale veloce a zoom 1 = pagina accanto
    let sx = null;
    view.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && zoom === 1) sx = [e.clientX, e.clientY]; });
    view.addEventListener('pointerup', e => { if (!sx) return; const dx = e.clientX - sx[0], dy = e.clientY - sx[1]; sx = null; if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(dx < 0 ? 1 : -1); });
    view.addEventListener('dblclick', () => setZoom(zoom === 1 ? 2.25 : 1));
    function go(d) { const j = Math.max(0, Math.min(list.length - 1, i + d)); if (j === i) return; i = j; zoom = 1; draw(); }
    function setZoom(z) { zoom = Math.max(1, Math.min(6, z)); draw(); }
    async function draw() {
      const g = ++gen, e = list[i];
      title.textContent = typeof e.label === 'function' ? e.label(e.p) : e.label;
      pos.textContent = list.length > 1 ? `${i + 1} di ${list.length}` : '';
      prev.disabled = i === 0; next.disabled = i === list.length - 1; prev.hidden = next.hidden = list.length < 2;
      zLbl.textContent = Math.round(zoom * 100) + '%'; zout.disabled = zfit.disabled = zoom === 1; zin.disabled = zoom >= 6;
      try {
        const W = Math.max(200, view.clientWidth - 16), H = Math.max(200, view.clientHeight - 16);
        const xrot = ((typeof e.rot === 'function' ? e.rot() : e.rot || 0) % 360 + 360) % 360;
        if (e.urls) {   // immagini (Unisci, Immagini in PDF): si disegnano girate come nella miniatura
          const im = new Image(); im.src = e.urls[e.p - 1]; await im.decode(); if (g !== gen) return;
          const sw = xrot % 180 ? im.naturalHeight : im.naturalWidth, sh = xrot % 180 ? im.naturalWidth : im.naturalHeight;
          const css = Math.min(W / sw, H / sh, 4) * zoom, k = Math.min(1, Math.sqrt(MAX_CANVAS_PX / (sw * sh)));
          const c = h('canvas', { class: 'pl-cv', width: Math.round(sw * k), height: Math.round(sh * k), style: { width: Math.round(sw * css) + 'px', height: Math.round(sh * css) + 'px' }, role: 'img', 'aria-label': title.textContent });
          const ctx = c.getContext('2d'); ctx.translate(c.width / 2, c.height / 2); ctx.rotate(xrot * Math.PI / 180); ctx.scale(k, k); ctx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
          view.replaceChildren(c); view.classList.toggle('zoomed', zoom > 1); return;
        }
        const page = await e.pdfjs.getPage(e.p); if (g !== gen) return;
        const rot = (page.rotate + xrot) % 360;
        const v1 = page.getViewport({ scale: 1, rotation: rot });
        const fit = Math.min(W / v1.width, H / v1.height), css = fit * zoom, dpr = Math.min(2, devicePixelRatio || 1);
        let sc = css * dpr; const px = v1.width * v1.height * sc * sc; if (px > MAX_CANVAS_PX) sc *= Math.sqrt(MAX_CANVAS_PX / px);
        const vp = page.getViewport({ scale: sc, rotation: rot });
        const c = h('canvas', { class: 'pl-cv', width: Math.round(vp.width), height: Math.round(vp.height), style: { width: Math.round(v1.width * css) + 'px', height: Math.round(v1.height * css) + 'px' }, role: 'img', 'aria-label': title.textContent });
        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise; if (g !== gen) return;
        // si tiene il centro della vista quando si ingrandisce
        const cx = view.scrollWidth ? (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth : .5, cy = view.scrollHeight ? (view.scrollTop + view.clientHeight / 2) / view.scrollHeight : .5;
        view.replaceChildren(c); view.classList.toggle('zoomed', zoom > 1);
        view.scrollLeft = cx * view.scrollWidth - view.clientWidth / 2; view.scrollTop = cy * view.scrollHeight - view.clientHeight / 2;
      } catch (err) { if (g === gen) view.replaceChildren(h('div', { class: 'muted pl-err' }, 'Anteprima non disponibile per questa pagina.')); }
    }
    requestAnimationFrame(() => { draw(); view.focus({ preventScroll: true }); });
    return m;
  },
};

