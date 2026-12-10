// file360: la pagina, il codice e, dopo il primo uso, il motore OCR restano sul dispositivo (funziona anche senza rete).
// I file dell'utente non passano mai di qui: non vengono mai inviati né salvati.
// In due tempi: all'installazione solo ciò che apre la home (PRE); il resto (DOPO) quando la pagina lo chiede, cioè
// con la pagina ferma e la rete non a consumo, oppure subito se file360 è installato come app (deve funzionare senza rete).
const V = 'file360-4d9e927cee29', OCR = 'file360-ocr', PRE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/assets/font-ibm-plex-mono.6e61834433.woff2", "/assets/font-ibm-plex-mono.cecb8f0bc5.woff2", "/assets/font-instrument-sans.2ee17598a9.woff2", "/assets/font-instrument-sans.c4fcfea41f.woff2", "/assets/font-unbounded.22f9b928aa.woff2", "/assets/m-main.ZA6EPLIU.js", "/assets/m-parte.7VFF3MSC.js", "/assets/m-parte.BG2OJR7V.js", "/assets/m-parte.TJIUOKCO.js", "/assets/style.3935556085.css"], DOPO = ["/cartella/", "/assets/cartella-tema.b5ca8b9a76.js", "/assets/cartella.6ee4ba2485.css", "/assets/cartella.7438c10537.js", "/informazioni/", "/privacy/", "/termini/", "/assets/later-brandttf.01aab1f127.js", "/assets/later-jszip.acc7e41455.js", "/assets/later-mappa.3aa73ee421.js", "/assets/later-pako.2ca27e9a8d.js", "/assets/later-pdfjs.b4a089553e.js", "/assets/later-pdflib.12dbfb9f4e.js", "/assets/later-tesseract.a8e29918d0.js", "/assets/lazy-pdfworker.38cde53119.js", "/assets/m-parte.2L2ZID45.js", "/assets/m-parte.2TAMB322.js", "/assets/m-parte.36N6BVTA.js", "/assets/m-parte.3XLDAPD3.js", "/assets/m-parte.4GD26432.js", "/assets/m-parte.4NGHMBRC.js", "/assets/m-parte.4TGNXTJQ.js", "/assets/m-parte.4VZR3HOH.js", "/assets/m-parte.4YJBU53O.js", "/assets/m-parte.4ZALMBSI.js", "/assets/m-parte.57B2D6UF.js", "/assets/m-parte.5EAKVXXG.js", "/assets/m-parte.5LGWRM5I.js", "/assets/m-parte.5UMEKONA.js", "/assets/m-parte.66C5JZ6L.js", "/assets/m-parte.6T3UFNTH.js", "/assets/m-parte.6XZJO27J.js", "/assets/m-parte.7SE5HQQ5.js", "/assets/m-parte.AH2GJWGK.js", "/assets/m-parte.AH5GXNRO.js", "/assets/m-parte.AHTC3LJM.js", "/assets/m-parte.ATURHR2A.js", "/assets/m-parte.B3BU6X4Y.js", "/assets/m-parte.BFKBYCLK.js", "/assets/m-parte.C4WRQFQU.js", "/assets/m-parte.D5O2AWJJ.js", "/assets/m-parte.DTT4CWKD.js", "/assets/m-parte.EILPX4OX.js", "/assets/m-parte.F72JZLJH.js", "/assets/m-parte.GFEGIFEC.js", "/assets/m-parte.GI4EAGWN.js", "/assets/m-parte.GJRVYE2S.js", "/assets/m-parte.GX5CV2QS.js", "/assets/m-parte.H5OAGDDA.js", "/assets/m-parte.IANX6OZ6.js", "/assets/m-parte.IDE3LCSL.js", "/assets/m-parte.IUKKPYAL.js", "/assets/m-parte.JKTHQTDK.js", "/assets/m-parte.JWNCOXTA.js", "/assets/m-parte.JZ6ZLGPN.js", "/assets/m-parte.JZYMRG32.js", "/assets/m-parte.L643PCVA.js", "/assets/m-parte.LD3AC4DN.js", "/assets/m-parte.LE36KGNX.js", "/assets/m-parte.LS74D7YP.js", "/assets/m-parte.LUGGJLIP.js", "/assets/m-parte.MIBCVVHF.js", "/assets/m-parte.MKUJX262.js", "/assets/m-parte.MWO5XE7N.js", "/assets/m-parte.N47V7KQZ.js", "/assets/m-parte.N7TXQDLD.js", "/assets/m-parte.NAAUBCTN.js", "/assets/m-parte.NOQGOGFP.js", "/assets/m-parte.NQBXT5I3.js", "/assets/m-parte.NWH4R4ED.js", "/assets/m-parte.NZUXJEIC.js", "/assets/m-parte.ORDC65KG.js", "/assets/m-parte.OS3X64F5.js", "/assets/m-parte.PICOGCJX.js", "/assets/m-parte.PKJBPTBB.js", "/assets/m-parte.PLKINDOC.js", "/assets/m-parte.Q57TLJSG.js", "/assets/m-parte.QELGQFWT.js", "/assets/m-parte.RMAE6ZYA.js", "/assets/m-parte.T3QZ75E4.js", "/assets/m-parte.T7TTGIGT.js", "/assets/m-parte.TOZYWQS2.js", "/assets/m-parte.TXFVXQ2E.js", "/assets/m-parte.U5DF2UN3.js", "/assets/m-parte.U5HQFMKS.js", "/assets/m-parte.UDODDUWW.js", "/assets/m-parte.UTOPZJUQ.js", "/assets/m-parte.UUKPPPK2.js", "/assets/m-parte.V7ZLWCY3.js", "/assets/m-parte.WT2EXEN5.js", "/assets/m-parte.XKXTR66Z.js", "/assets/m-parte.XPQNU3QT.js", "/assets/m-parte.YBLJ72BP.js", "/assets/m-parte.YPXQV75V.js", "/assets/m-parte.YZMUATEV.js", "/assets/m-parte.ZIQ6LHLE.js", "/assets/m-parte.ZN6LZEKM.js", "/assets/m-parte.ZXOLNEYJ.js"];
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
