// file360 · Segnalazioni e idee su un foglio Google (come un modulo compilato).
// Il sito manda la segnalazione a /api/segnala; questo servizio la inoltra all'Apps Script del foglio, con una parola
// segreta: l'indirizzo dello script e il segreto restano sul server (variabili FILE360_SEGNALAZIONI_FOGLIO e
// FILE360_SEGNALAZIONI_SEGRETO), nessuno può scrivere nel foglio direttamente. Lo script (tools/segnalazioni-foglio.gs)
// aggiunge una riga per segnalazione e salva gli allegati in una cartella privata di Drive, con il collegamento nella riga.
//   GET  ?op=stato                                   → { attivo, modo: 'foglio', limiti }
//   POST ?op=parte&id=…&n=…    (corpo: un pezzo di un allegato, ≤ 3,9 MB)
//   POST ?op=chiudi&id=…&parti=N (corpo: la scheda in JSON: tipo, testo, contatto, file, dati tecnici) → { codice }
export const LIMITI = { parte: 3.9e6, scheda: 96e3, perSegnalazione: 20e6, parti: 8 };   // 20 MB: l'Apps Script ricompone gli allegati in memoria
const ID = /^[A-Za-z0-9_-]{16,40}$/;

export function creaFoglio({ url, segreto, limiti = LIMITI, inoltra = fetch }) {
  const json = (stato, dati) => ({ stato, dati });
  // l'Apps Script risponde con un rinvio (302) a una pagina con il risultato: fetch lo segue da solo
  async function script(dati) {
    const r = await inoltra(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ segreto, ...dati }), redirect: 'follow' });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { }
    if (!r.ok || !j) throw new Error('il foglio non risponde (' + r.status + ')');
    if (j.errore) { const e = new Error(j.errore); e.dalFoglio = true; throw e; }
    return j;
  }
  return async function servi({ metodo, url: u, corpo }) {
    const q = u.searchParams, op = q.get('op') || 'stato';
    if (op === 'stato') return json(200, { attivo: true, modo: 'foglio', limiti: { perSegnalazione: limiti.perSegnalazione, parte: limiti.parte } });
    if (metodo !== 'POST') return json(405, { errore: 'metodo' });
    const id = q.get('id') || '';
    if (!ID.test(id)) return json(400, { errore: 'codice della segnalazione non valido' });
    if (op === 'parte') {
      const n = +q.get('n');
      if (!Number.isInteger(n) || n < 0 || n >= limiti.parti) return json(413, { errore: `Gli allegati superano ${Math.round(limiti.perSegnalazione / 1e6)} MB in tutto` });
      if (!corpo || corpo.byteLength > limiti.parte + 64) return json(413, { errore: 'pezzo troppo grande' });
      await script({ azione: 'parte', id, n, dati: Buffer.from(corpo).toString('base64') });
      return json(200, { ok: true });
    }
    if (op === 'chiudi') {
      if (!corpo?.byteLength || corpo.byteLength > limiti.scheda) return json(413, { errore: 'segnalazione troppo lunga' });
      let s; try { s = JSON.parse(Buffer.from(corpo).toString('utf8')); } catch { return json(400, { errore: 'segnalazione non leggibile' }); }
      const parti = Math.max(0, Math.min(limiti.parti, +q.get('parti') || 0));
      const files = (Array.isArray(s.files) ? s.files : []).slice(0, 20).map(f => ({ nome: String(f.nome || 'allegato').slice(0, 200), tipo: String(f.tipo || '').slice(0, 100), size: Math.max(0, +f.size || 0), parti: (Array.isArray(f.parti) ? f.parti : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n < parti) }));
      if (files.reduce((a, f) => a + f.size, 0) > limiti.perSegnalazione) return json(413, { errore: 'allegati troppo grandi' });
      const tecnico = Object.fromEntries(Object.entries(s.tecnico || {}).slice(0, 20).map(([k, v]) => [String(k).slice(0, 40), String(v ?? '').slice(0, 300)]));
      const codice = id.slice(0, 6).toUpperCase();
      await script({ azione: 'chiudi', id, codice, scheda: { tipo: String(s.tipo || 'altro').slice(0, 20), testo: String(s.testo || '').slice(0, 8000), contatto: String(s.contatto || '').slice(0, 200), t: +s.t || Date.now(), files, tecnico } });
      return json(200, { codice });
    }
    return json(400, { errore: 'operazione sconosciuta' });
  };
}
