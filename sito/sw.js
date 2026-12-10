// file360: la pagina, il codice e, dopo il primo uso, il motore OCR restano sul dispositivo (funziona anche senza rete).
// I file dell'utente non passano mai di qui: non vengono mai inviati né salvati.
// In due tempi: all'installazione solo ciò che apre la home (PRE); il resto (DOPO) quando la pagina lo chiede, cioè
// con la pagina ferma e la rete non a consumo, oppure subito se file360 è installato come app (deve funzionare senza rete).
const V = 'file360-62b822a01647', OCR = 'file360-ocr', PRE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/assets/app-1.2ca27e9a8d.js", "/assets/app-2.4adbd48376.js", "/assets/font-ibm-plex-mono.6e61834433.woff2", "/assets/font-ibm-plex-mono.cecb8f0bc5.woff2", "/assets/font-instrument-sans.2ee17598a9.woff2", "/assets/font-instrument-sans.c4fcfea41f.woff2", "/assets/font-unbounded.22f9b928aa.woff2", "/assets/style.3935556085.css"], DOPO = ["/cartella/", "/assets/cartella-tema.b5ca8b9a76.js", "/assets/cartella.6ee4ba2485.css", "/assets/cartella.c473cc2b38.js", "/informazioni/", "/privacy/", "/termini/", "/assets/later-0.cac10f3ad7.js", "/assets/later-1.de7b538088.js", "/assets/later-10.ad5076b8ec.js", "/assets/later-11.74f752e5a0.js", "/assets/later-12.0d58da22be.js", "/assets/later-13.714ba714cd.js", "/assets/later-14.44606f4208.js", "/assets/later-15.2207059788.js", "/assets/later-16.ea1ece4234.js", "/assets/later-17.51260065a1.js", "/assets/later-18.b7b00ac0ed.js", "/assets/later-19.77740853b7.js", "/assets/later-2.6bda21505d.js", "/assets/later-20.d0554ba9e4.js", "/assets/later-21.a1a04972a2.js", "/assets/later-22.03ba3654ec.js", "/assets/later-23.fa95b1b6e7.js", "/assets/later-24.7ba4547999.js", "/assets/later-3.73827b4b84.js", "/assets/later-4.fc972b8af2.js", "/assets/later-5.d02f0a0873.js", "/assets/later-6.cafc3e416e.js", "/assets/later-7.f713443c16.js", "/assets/later-8.61289f237b.js", "/assets/later-9.65648cfb0c.js", "/assets/later-autentica.aa379f2fe1.js", "/assets/later-brandttf.01aab1f127.js", "/assets/later-compiti.768dffd326.js", "/assets/later-contratti.7d53a7e076.js", "/assets/later-incassi.054c9c2f4c.js", "/assets/later-jszip.acc7e41455.js", "/assets/later-leggicontratto.497a390234.js", "/assets/later-mappa.3aa73ee421.js", "/assets/later-passa.aa8ac8e36b.js", "/assets/later-pdfjs.b4a089553e.js", "/assets/later-pdflib.12dbfb9f4e.js", "/assets/later-rilevaai.384106ede9.js", "/assets/later-segnala.3437da018b.js", "/assets/later-tesseract.a8e29918d0.js", "/assets/later-vendite.133c220183.js", "/assets/later-zipdivisa.9e3a91df37.js", "/assets/lazy-pdfworker.38cde53119.js"];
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
