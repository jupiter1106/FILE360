// file360: la pagina, il codice e, dopo il primo uso, il motore OCR restano sul dispositivo (funziona anche senza rete).
// I file dell'utente non passano mai di qui: non vengono mai inviati né salvati.
// In due tempi: all'installazione solo ciò che apre la home (PRE); il resto (DOPO) quando la pagina lo chiede, cioè
// con la pagina ferma e la rete non a consumo, oppure subito se file360 è installato come app (deve funzionare senza rete).
const V = 'file360-c308349ab280', OCR = 'file360-ocr', PRE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/assets/font-ibm-plex-mono.6e61834433.woff2", "/assets/font-ibm-plex-mono.cecb8f0bc5.woff2", "/assets/font-instrument-sans.2ee17598a9.woff2", "/assets/font-instrument-sans.c4fcfea41f.woff2", "/assets/font-unbounded.22f9b928aa.woff2", "/assets/m-main.4E7HD4AL.js", "/assets/m-parte.7QQ3LDWJ.js", "/assets/m-parte.TJIUOKCO.js", "/assets/m-parte.X34U4VIU.js", "/assets/style.6840412808.css"], DOPO = ["/cartella/", "/assets/cartella-tema.b5ca8b9a76.js", "/assets/cartella.6ee4ba2485.css", "/assets/cartella.3ddc65b046.js", "/informazioni/", "/privacy/", "/termini/", "/assets/later-brandttf.01aab1f127.js", "/assets/later-jszip.acc7e41455.js", "/assets/later-mappa.3aa73ee421.js", "/assets/later-pako.ff794daf49.js", "/assets/later-pdfjs.b4a089553e.js", "/assets/later-pdflib.f0931a81e0.js", "/assets/later-tesseract.a8e29918d0.js", "/assets/lazy-pdfworker.38cde53119.js", "/assets/m-parte.27CIDFFR.js", "/assets/m-parte.2DJLS3KU.js", "/assets/m-parte.2TAMB322.js", "/assets/m-parte.2YRONT7H.js", "/assets/m-parte.32CBMLWR.js", "/assets/m-parte.3KIAYB27.js", "/assets/m-parte.3ZDBUBZ2.js", "/assets/m-parte.4CSOW5TD.js", "/assets/m-parte.4LXYY74E.js", "/assets/m-parte.4YTD2773.js", "/assets/m-parte.4ZHYNY4T.js", "/assets/m-parte.5GFY4KGR.js", "/assets/m-parte.5IFBY5B4.js", "/assets/m-parte.5JFBGURE.js", "/assets/m-parte.5Q5XQN6Q.js", "/assets/m-parte.644RQII6.js", "/assets/m-parte.66C5JZ6L.js", "/assets/m-parte.7WH2GBEC.js", "/assets/m-parte.AH5GXNRO.js", "/assets/m-parte.BSMXIL4W.js", "/assets/m-parte.BVRSPFMB.js", "/assets/m-parte.C4WSJ6WA.js", "/assets/m-parte.CCXHIITC.js", "/assets/m-parte.CJSDYRGB.js", "/assets/m-parte.CWEVLUQW.js", "/assets/m-parte.DGQKC6NM.js", "/assets/m-parte.DJHJE4AU.js", "/assets/m-parte.DQ5XOW6W.js", "/assets/m-parte.EBPZSTAK.js", "/assets/m-parte.EHDUSNCE.js", "/assets/m-parte.EJHDUET3.js", "/assets/m-parte.EXBYLZDF.js", "/assets/m-parte.FDWBWSRK.js", "/assets/m-parte.FHNTCQ7N.js", "/assets/m-parte.FQMRLC2N.js", "/assets/m-parte.FSV36TXZ.js", "/assets/m-parte.G5CD6V2D.js", "/assets/m-parte.G5ZL74PR.js", "/assets/m-parte.G7HM6N6S.js", "/assets/m-parte.GAH6TID4.js", "/assets/m-parte.GE54YXJ4.js", "/assets/m-parte.GWDDW7JT.js", "/assets/m-parte.H5OAGDDA.js", "/assets/m-parte.HI6BUDR5.js", "/assets/m-parte.HO7ZMRIP.js", "/assets/m-parte.IS26VVR6.js", "/assets/m-parte.J2KIRGW7.js", "/assets/m-parte.JKTHQTDK.js", "/assets/m-parte.JLQUGOBZ.js", "/assets/m-parte.JWNCOXTA.js", "/assets/m-parte.JXGOJBPV.js", "/assets/m-parte.KK4TVVVU.js", "/assets/m-parte.KOATHEGG.js", "/assets/m-parte.LFHXUH2M.js", "/assets/m-parte.LUGGJLIP.js", "/assets/m-parte.MG4LC2L5.js", "/assets/m-parte.MVFVGD7F.js", "/assets/m-parte.N7TXQDLD.js", "/assets/m-parte.NMK6EZPG.js", "/assets/m-parte.OCA3BEVM.js", "/assets/m-parte.P2UJOGUW.js", "/assets/m-parte.PM72FV2A.js", "/assets/m-parte.PMF6GG55.js", "/assets/m-parte.QPRTHASM.js", "/assets/m-parte.RKCPHENF.js", "/assets/m-parte.RMAE6ZYA.js", "/assets/m-parte.SE3IV5RR.js", "/assets/m-parte.T4VV2PJW.js", "/assets/m-parte.TOZYWQS2.js", "/assets/m-parte.U5ZYZHRR.js", "/assets/m-parte.UFJM6AYJ.js", "/assets/m-parte.UOJJ4XNY.js", "/assets/m-parte.UQBQDSCP.js", "/assets/m-parte.VHYWG6CW.js", "/assets/m-parte.VWXBW3UZ.js", "/assets/m-parte.WT2EXEN5.js", "/assets/m-parte.X2WZLVSY.js", "/assets/m-parte.XC7T7FCB.js", "/assets/m-parte.XCLEJ6Q6.js", "/assets/m-parte.XJTQAQGR.js", "/assets/m-parte.XPQNU3QT.js", "/assets/m-parte.Y4I7SL3A.js", "/assets/m-parte.Z2J3GJ6G.js", "/assets/m-parte.ZTY7EEZB.js", "/assets/m-parte.ZU3CZQ3B.js"];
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
