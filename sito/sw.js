// file360: la pagina, il codice e, dopo il primo uso, il motore OCR restano sul dispositivo (funziona anche senza rete).
// I file dell'utente non passano mai di qui: non vengono mai inviati né salvati.
// In due tempi: all'installazione solo ciò che apre la home (PRE); il resto (DOPO) quando la pagina lo chiede, cioè
// con la pagina ferma e la rete non a consumo, oppure subito se file360 è installato come app (deve funzionare senza rete).
const V = 'file360-32cd653c854d', OCR = 'file360-ocr', PRE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/assets/font-ibm-plex-mono.6e61834433.woff2", "/assets/font-ibm-plex-mono.cecb8f0bc5.woff2", "/assets/font-instrument-sans.2ee17598a9.woff2", "/assets/font-instrument-sans.c4fcfea41f.woff2", "/assets/font-unbounded.22f9b928aa.woff2", "/assets/m-main.WS2GRKQG.js", "/assets/m-parte.7QQ3LDWJ.js", "/assets/m-parte.T7HMPLIT.js", "/assets/m-parte.TJIUOKCO.js", "/assets/style.3935556085.css"], DOPO = ["/cartella/", "/assets/cartella-tema.b5ca8b9a76.js", "/assets/cartella.6ee4ba2485.css", "/assets/cartella.3ddc65b046.js", "/informazioni/", "/privacy/", "/termini/", "/assets/later-brandttf.01aab1f127.js", "/assets/later-jszip.acc7e41455.js", "/assets/later-mappa.3aa73ee421.js", "/assets/later-pako.ff794daf49.js", "/assets/later-pdfjs.b4a089553e.js", "/assets/later-pdflib.f0931a81e0.js", "/assets/later-tesseract.a8e29918d0.js", "/assets/lazy-pdfworker.38cde53119.js", "/assets/m-parte.2NSPUCEZ.js", "/assets/m-parte.2TAMB322.js", "/assets/m-parte.2ZVM4XRX.js", "/assets/m-parte.32CBMLWR.js", "/assets/m-parte.3H473DOR.js", "/assets/m-parte.3H5QIWPA.js", "/assets/m-parte.3J6BDQLW.js", "/assets/m-parte.45MDBCRY.js", "/assets/m-parte.46BRT6IP.js", "/assets/m-parte.4AX3TH2S.js", "/assets/m-parte.4WRKBR2T.js", "/assets/m-parte.5Q33ZV3P.js", "/assets/m-parte.66C5JZ6L.js", "/assets/m-parte.6NNKNAMZ.js", "/assets/m-parte.6XGA55PN.js", "/assets/m-parte.7ATDT3AS.js", "/assets/m-parte.7UZOH74Z.js", "/assets/m-parte.AH5GXNRO.js", "/assets/m-parte.ASQN3ZTS.js", "/assets/m-parte.AXIWVIWN.js", "/assets/m-parte.BEJSLS26.js", "/assets/m-parte.BHJWM344.js", "/assets/m-parte.BJFRNH2M.js", "/assets/m-parte.BL7CUHLM.js", "/assets/m-parte.CXFWZXKY.js", "/assets/m-parte.DJHJE4AU.js", "/assets/m-parte.DQ5XOW6W.js", "/assets/m-parte.DSO3RRVU.js", "/assets/m-parte.GPB5OY46.js", "/assets/m-parte.GWDDW7JT.js", "/assets/m-parte.H5OAGDDA.js", "/assets/m-parte.HDNA2YFI.js", "/assets/m-parte.HKGMZNIF.js", "/assets/m-parte.HWQPRQBG.js", "/assets/m-parte.HZWDHBXU.js", "/assets/m-parte.J2Z5OHDS.js", "/assets/m-parte.J3TKZUV7.js", "/assets/m-parte.J4OHXNAP.js", "/assets/m-parte.JKTHQTDK.js", "/assets/m-parte.JWNCOXTA.js", "/assets/m-parte.KQH3U53H.js", "/assets/m-parte.LUGGJLIP.js", "/assets/m-parte.MMPCZ3OI.js", "/assets/m-parte.MMTRT5CY.js", "/assets/m-parte.N7TXQDLD.js", "/assets/m-parte.NDUOWSK2.js", "/assets/m-parte.NIF5VS7G.js", "/assets/m-parte.NUJ75IKD.js", "/assets/m-parte.NWYY4NMT.js", "/assets/m-parte.O4X5ZMOE.js", "/assets/m-parte.OCA3BEVM.js", "/assets/m-parte.OELWHV2F.js", "/assets/m-parte.OVXSWNWB.js", "/assets/m-parte.PD2AH2LW.js", "/assets/m-parte.PPPXDDTE.js", "/assets/m-parte.PQT6NKKV.js", "/assets/m-parte.PYZMOOH5.js", "/assets/m-parte.Q4CBZ2JF.js", "/assets/m-parte.QPRTHASM.js", "/assets/m-parte.QVKVYUH2.js", "/assets/m-parte.QW7IOUND.js", "/assets/m-parte.RI4OCR76.js", "/assets/m-parte.RMAE6ZYA.js", "/assets/m-parte.SC64BP5N.js", "/assets/m-parte.SV2V2PTF.js", "/assets/m-parte.T5U6JPX6.js", "/assets/m-parte.TOZYWQS2.js", "/assets/m-parte.TQC7LS6O.js", "/assets/m-parte.TTYLKZAV.js", "/assets/m-parte.U5ZYZHRR.js", "/assets/m-parte.VHYWG6CW.js", "/assets/m-parte.W64JT6ZR.js", "/assets/m-parte.W6CU3DZ7.js", "/assets/m-parte.WAS5BXMA.js", "/assets/m-parte.WT2EXEN5.js", "/assets/m-parte.X6APXQJL.js", "/assets/m-parte.XATCC7F3.js", "/assets/m-parte.XPQNU3QT.js", "/assets/m-parte.YRD2QY77.js", "/assets/m-parte.YVN3CLRX.js", "/assets/m-parte.Z4H5YAGP.js", "/assets/m-parte.ZO7EFDNK.js", "/assets/m-parte.ZZOG647C.js"];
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
