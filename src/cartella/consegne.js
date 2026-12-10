/* Cartella ZIP: lo scambio con le altre finestre di file360: i file restano nel browser (IndexedDB) giusto il tempo di passare */
export const Consegne = (() => {
  let p = null;
  const db = () =>
    (p ||= new Promise((ok, ko) => {
      const r = indexedDB.open('file360-consegne', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    }));
  const op = async (m, f) => {
    const d = await db();
    return new Promise((ok, ko) => {
      const t = d.transaction('kv', m),
        q = f(t.objectStore('kv'));
      t.oncomplete = () => ok(q?.result);
      t.onerror = () => ko(t.error);
    });
  };
  return {
    async prendi(id) {
      let v;
      await op('readwrite', s => {
        const q = s.get(id);
        q.onsuccess = () => {
          v = q.result;
          s.delete(id);
        };
        return q;
      });
      return v;
    },
    async metti(v) {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      await op('readwrite', s => s.put(v, id));
      return id;
    },
    async pulisci() {
      try {
        const ks = await op('readonly', s => s.getAllKeys());
        const vecchi = ks.filter(k => Date.now() - parseInt(String(k).slice(0, 8), 36) > 3600e3);
        if (vecchi.length) await op('readwrite', s => vecchi.forEach(k => s.delete(k)));
      } catch {}
    },
  };
})();
