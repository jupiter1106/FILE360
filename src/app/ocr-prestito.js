import { CancelError } from './avvio.js';
/* Un motore OCR in prestito dal gruppo condiviso (OcrPool). Chi lo restituisce mentre una pagina è a metà lo libera solo a
   pagina finita (tieni), poi quel motore non risponde più a lui. Prima veniva spento o passato ad altri durante la lettura:
   errore «postMessage» o una lettura che non finiva mai. */
export function prestito(w, dpi, riponi) {
  let back = false,
    tenute = 0, // pagine in lettura con questo motore
    libero = null;
  const incorso = new Set(); // richieste al motore non ancora finite
  const lasciato = () => back && !tenute && !incorso.size && libero?.();
  const chiama = (t, f, a) => {
    if (back && !tenute) return Promise.reject(new CancelError());
    const r = f.apply(t, a);
    if (typeof r?.then !== 'function') return r;
    incorso.add(r);
    const via = () => {
      incorso.delete(r);
      lasciato();
    };
    r.then(via, via);
    return r;
  };
  return new Proxy(w, {
    get(t, prop) {
      if (prop === 'tieni')
        return () => {
          if (back) throw new CancelError();
          tenute++;
          let mia = true;
          return () => {
            if (!mia) return;
            mia = false;
            tenute--;
            lasciato();
          };
        };
      if (prop === 'terminate')
        return async () => {
          if (back) return;
          back = true;
          if (tenute || incorso.size) await new Promise(ok => (libero = ok));
          try {
            if (t._box) t._box.log = null;
            await t.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1', user_defined_dpi: String(dpi), tessedit_char_whitelist: '' });
            riponi();
          } catch {
            try {
              await t.terminate();
            } catch {}
          }
        };
      const v = t[prop];
      return typeof v === 'function' ? (...a) => chiama(t, v, a) : v;
    },
  });
}
