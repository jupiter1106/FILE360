// file360: la pagina, il codice e, dopo il primo uso, il motore OCR restano sul dispositivo (funziona anche senza rete).
// I file dell'utente non passano mai di qui: non vengono mai inviati né salvati.
// In due tempi: all'installazione solo ciò che apre la home (PRE); il resto (DOPO) quando la pagina lo chiede, cioè
// con la pagina ferma e la rete non a consumo, oppure subito se file360 è installato come app (deve funzionare senza rete).
const V = 'file360-0d3363e9f7ba', OCR = 'file360-ocr', PRE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/assets/app-1.2ca27e9a8d.js", "/assets/app-2.16db76656f.js", "/assets/font-ibm-plex-mono.6e61834433.woff2", "/assets/font-ibm-plex-mono.cecb8f0bc5.woff2", "/assets/font-instrument-sans.2ee17598a9.woff2", "/assets/font-instrument-sans.c4fcfea41f.woff2", "/assets/font-unbounded.22f9b928aa.woff2", "/assets/style.3935556085.css"], DOPO = ["/cartella/", "/assets/cartella-tema.b5ca8b9a76.js", "/assets/cartella.6ee4ba2485.css", "/assets/cartella.c473cc2b38.js", "/informazioni/", "/privacy/", "/termini/", "/assets/later-0.cac10f3ad7.js", "/assets/later-1.d48197d3f3.js", "/assets/later-10.8b70c8a6ec.js", "/assets/later-11.f98d7ed141.js", "/assets/later-12.f83614fd84.js", "/assets/later-13.3ab1a7fbd8.js", "/assets/later-14.714ba714cd.js", "/assets/later-15.44606f4208.js", "/assets/later-16.b460694a9b.js", "/assets/later-17.f18e700528.js", "/assets/later-18.622b9e9646.js", "/assets/later-19.b7b00ac0ed.js", "/assets/later-2.957f1b0274.js", "/assets/later-20.c930ac8dda.js", "/assets/later-21.c8d2127aea.js", "/assets/later-22.283ad36595.js", "/assets/later-23.03ba3654ec.js", "/assets/later-24.ce28ffd2c3.js", "/assets/later-25.a4b7521c23.js", "/assets/later-3.163b1b3c01.js", "/assets/later-4.73827b4b84.js", "/assets/later-5.fc972b8af2.js", "/assets/later-6.2926043900.js", "/assets/later-7.d5f54c96f8.js", "/assets/later-8.7b9ea56b1a.js", "/assets/later-9.9e54cf225b.js", "/assets/later-autentica.833d3507b5.js", "/assets/later-brandttf.01aab1f127.js", "/assets/later-compiti.7fd12e7f2f.js", "/assets/later-contratti.ed2919efa9.js", "/assets/later-incassi.3c15835988.js", "/assets/later-jszip.acc7e41455.js", "/assets/later-leggicontratto.78e5a06c75.js", "/assets/later-mappa.3aa73ee421.js", "/assets/later-passa.35c1cac098.js", "/assets/later-pdfjs.b4a089553e.js", "/assets/later-pdflib.12dbfb9f4e.js", "/assets/later-rilevaai.5a8a325523.js", "/assets/later-segnala.4f3ee1b902.js", "/assets/later-tesseract.a8e29918d0.js", "/assets/later-vendite.d6eee8668f.js", "/assets/later-zipdivisa.39e16d487c.js", "/assets/lazy-pdfworker.38cde53119.js"];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(PRE)).then(() => self.skipWaiting())); });
let completo = null;
self.addEventListener('message', e => {
  if (!e.data || e.data.t !== 'completa') return;
  // uno alla volta e senza ripetere ciò che c'è già: non contende la rete con quello che la persona sta facendo
  e.waitUntil(completo ||= caches.open(V).then(c => DOPO.reduce((p, u) => p.then(() => c.match(u).then(hit => hit || c.add(u)).catch(() => { })), Promise.resolve())));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== OCR).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const fromCache = (name, r) => caches.open(name).then(c => c.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; })));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== location.origin || u.pathname === '/cloud.json') return;
  if (u.pathname.startsWith('/tess/')) { e.respondWith(fromCache(OCR, r)); return; }            // motore OCR e lingue
  if (u.pathname.startsWith('/assets/')) { e.respondWith(fromCache(V, r)); return; }           // codice con l'impronta nel nome
  if (r.mode === 'navigate') {                                                                  // le pagine: dalla rete, altrimenti dalla memoria
    e.respondWith(fetch(r).then(res => { if (res.ok) caches.open(V).then(c => c.put(u.pathname, res.clone())); return res; })
      .catch(() => caches.open(V).then(c => c.match(u.pathname).then(hit => hit || c.match('/')))));
  }
});
// Rete dello studio: la sveglia arriva vuota (nessun dato): se file360 è aperto controlla la posta, altrimenti un avviso
self.addEventListener('push', e => {
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    cs.forEach(c => c.postMessage({ t: 'rete-sveglia' }));
    if (cs.some(c => c.visibilityState === 'visible')) return;
    return self.registration.showNotification('file360 · Colleghi dello studio', { body: 'Un collega ti sta mandando dei file. Tocca per riceverli.', tag: 'file360-rete', renotify: true, requireInteraction: true, icon: '/icons/icon-192.png', data: { url: '/passa-file/#rete' } });
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    // un avviso di un messaggio porta alla sua conversazione (nella scheda di file360 già aperta, se c'è)
    const d = e.notification.data || {}, c = cs.find(x => x.focused) || cs[0];
    if (c) { c.postMessage({ t: 'rete-sveglia' }); if (d.g) c.postMessage({ t: 'rete-apri', g: d.g }); return c.focus(); }
    return self.clients.openWindow(d.url || '/');
  }));
});
