// file360: la pagina, il codice e, dopo il primo uso, il motore OCR restano sul dispositivo (funziona anche senza rete).
// I file dell'utente non passano mai di qui: non vengono mai inviati né salvati.
// In due tempi: all'installazione solo ciò che apre la home (PRE); il resto (DOPO) quando la pagina lo chiede, cioè
// con la pagina ferma e la rete non a consumo, oppure subito se file360 è installato come app (deve funzionare senza rete).
const V = 'file360-8524dbd33306', OCR = 'file360-ocr', PRE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/assets/app-1.2ca27e9a8d.js", "/assets/font-ibm-plex-mono.6e61834433.woff2", "/assets/font-ibm-plex-mono.cecb8f0bc5.woff2", "/assets/font-instrument-sans.2ee17598a9.woff2", "/assets/font-instrument-sans.c4fcfea41f.woff2", "/assets/font-unbounded.22f9b928aa.woff2", "/assets/m-main.V7GC67BC.js", "/assets/m-parte.KGJ2FQHB.js", "/assets/m-parte.TJIUOKCO.js", "/assets/style.3935556085.css"], DOPO = ["/cartella/", "/assets/cartella-tema.b5ca8b9a76.js", "/assets/cartella.6ee4ba2485.css", "/assets/cartella.7438c10537.js", "/informazioni/", "/privacy/", "/termini/", "/assets/later-brandttf.01aab1f127.js", "/assets/later-jszip.acc7e41455.js", "/assets/later-mappa.3aa73ee421.js", "/assets/later-pdfjs.b4a089553e.js", "/assets/later-pdflib.12dbfb9f4e.js", "/assets/later-tesseract.a8e29918d0.js", "/assets/lazy-pdfworker.38cde53119.js", "/assets/m-parte.27IYWINF.js", "/assets/m-parte.2GUMLQSX.js", "/assets/m-parte.2TAMB322.js", "/assets/m-parte.36VZ3QWS.js", "/assets/m-parte.43GUD6M5.js", "/assets/m-parte.4KBKT65F.js", "/assets/m-parte.4Q4XIVRU.js", "/assets/m-parte.5UMEKONA.js", "/assets/m-parte.66C5JZ6L.js", "/assets/m-parte.6BAHE3JJ.js", "/assets/m-parte.7YOEKPT5.js", "/assets/m-parte.AH5GXNRO.js", "/assets/m-parte.BDG6COHP.js", "/assets/m-parte.DFDHABK2.js", "/assets/m-parte.DJE2DNDZ.js", "/assets/m-parte.ES2LJZQK.js", "/assets/m-parte.G5BYKLFL.js", "/assets/m-parte.GWSUCEUB.js", "/assets/m-parte.GX5CV2QS.js", "/assets/m-parte.H3DFV7JR.js", "/assets/m-parte.H5OAGDDA.js", "/assets/m-parte.HRDNJ3WP.js", "/assets/m-parte.J2G7TGCI.js", "/assets/m-parte.JWNCOXTA.js", "/assets/m-parte.KLKEFXOG.js", "/assets/m-parte.LHWVNJ2Q.js", "/assets/m-parte.LQKCHUHA.js", "/assets/m-parte.LWV6VKNV.js", "/assets/m-parte.N7TXQDLD.js", "/assets/m-parte.NP7AY5OH.js", "/assets/m-parte.NQBXT5I3.js", "/assets/m-parte.PZME2YHR.js", "/assets/m-parte.RBVR7X52.js", "/assets/m-parte.RQX4MQAS.js", "/assets/m-parte.TMTPCLZN.js", "/assets/m-parte.TOZYWQS2.js", "/assets/m-parte.WEDNXJV7.js", "/assets/m-parte.XPQNU3QT.js", "/assets/m-parte.XYRIKJ3I.js", "/assets/m-parte.YJ4VKJ4V.js", "/assets/m-parte.YUFYKTRV.js", "/assets/m-parte.ZN6LZEKM.js"];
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
