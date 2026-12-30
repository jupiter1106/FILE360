import { parallelSlots } from './attrezzi-pdf.js';
import { IS_SITE, SITE_BASE } from './fondamenta.js';
import { Busy } from './lavori.js';
import { allinea, diverse, scegliLettura, tratti } from './ocr-seconda-scelta.js';
/* file360 · Seconda lettura dell'OCR (2.46): le righe con parole incerte (fax, scansioni sgranate, cifre rovinate) si
   rileggono con un secondo motore, diverso dal primo, e si tiene la lettura migliore parola per parola.
   Solo sul sito: motore e modello (circa 9 MB) stanno in /tess/seconda-1/, si scaricano la prima volta che servono e poi
   restano sul dispositivo. Se non arrivano, o il browser non può, resta la prima lettura, come sempre. */
const ATTESA = 12000; // con la rete lenta la pagina non aspetta: la seconda lettura entra dalle pagine dopo
let lavoratori = [],
  seq = 0,
  spegni = 0,
  riprova = 0;

function nuovo() {
  const o = { w: new Worker(new URL('tess/seconda-1/lavoratore.mjs', SITE_BASE), { type: 'module' }), attesi: new Map(), rotto: false };
  o.w.onmessage = ({ data }) => {
    const f = o.attesi.get(data.id);
    o.attesi.delete(data.id);
    f?.(data);
  };
  o.w.onerror = () => chiudi(o, 'lavoratore non disponibile');
  return o;
}
function chiudi(o, err) {
  o.rotto = true;
  o.w.terminate();
  lavoratori = lavoratori.filter(x => x !== o);
  for (const f of o.attesi.values()) f({ ok: false, err });
  o.attesi.clear();
}
const chiedi = (o, ritaglio) =>
  new Promise((si, no) => {
    if (o.rotto) return no(new Error('lavoratore non disponibile'));
    const id = ++seq;
    o.attesi.set(id, m => (m.ok ? si(m.res) : no(new Error(m.err))));
    o.w.postMessage({ id, ritaglio }, ritaglio ? [ritaglio.g.buffer] : []);
  });
// inattivi da un minuto: si chiudono (memoria)
function riposo() {
  clearTimeout(spegni);
  spegni = setTimeout(() => {
    if (lavoratori.some(o => o.attesi.size)) return riposo();
    for (const o of [...lavoratori]) chiudi(o, 'chiuso');
  }, 60000);
}
// i lavoratori pronti: uno, o due se il dispositivo ha processori liberi e la pagina ha molto da rileggere
async function prendi(quanti) {
  while (lavoratori.length < Math.min(quanti, 2, parallelSlots())) lavoratori.push(nuovo());
  const miei = lavoratori.slice(0, quanti);
  let t;
  const scade = new Promise((_, no) => (t = setTimeout(() => no(new Error('ancora in arrivo')), ATTESA)));
  scade.catch(() => {});
  try {
    for (const o of miei) await Promise.race([(o.pronto ||= chiedi(o)), scade]);
  } catch (e) {
    // in arrivo: si lascia finire; se è fallito si riprova fra un minuto
    if (e.message !== 'ancora in arrivo') {
      riprova = Date.now() + 60000;
      for (const o of miei) if (!o.rotto) chiudi(o, e.message);
    }
    throw e;
  } finally {
    clearTimeout(t);
  }
  return miei;
}

function ritaglia(img, ws) {
  const y0 = Math.min(...ws.map(w => w.bbox.y0)),
    y1 = Math.max(...ws.map(w => w.bbox.y1)),
    m = Math.round((y1 - y0) * 0.18) + 1;
  const x0 = Math.max(0, Math.round(ws[0].bbox.x0 - m * 2)),
    x1 = Math.min(img.w, Math.round(Math.max(...ws.map(w => w.bbox.x1)) + m * 2)),
    sopra = Math.max(0, Math.round(y0 - m)),
    sotto = Math.min(img.h, Math.round(y1 + m));
  const w = x1 - x0,
    h = sotto - sopra;
  if (w < 4 || h < 4) return null;
  const g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) g.set(img.g.subarray((sopra + y) * img.w + x0, (sopra + y) * img.w + x1), y * w);
  return { w, h, g };
}

const LARGHEZZA = 30000; // quanto si rilegge al massimo in una pagina (punti, con le righe alte 48): 4-8 secondi

/* rilegge le parole incerte di una pagina e corregge data.lines sul posto. img = la pagina preparata, in grigi.
   Restituisce quante parole sono cambiate (null: seconda lettura non disponibile o non necessaria). */
export async function secondaLettura(img, data, { isWord, log = [], page = 0 } = {}) {
  if (!IS_SITE || Date.now() < riprova || typeof OffscreenCanvas === 'undefined' || navigator.connection?.saveData) return null;
  // le meno sicure per prime, fino alla larghezza massima
  const peggio = ws => Math.min(...ws.map(w => w.confidence ?? 0));
  let resto = LARGHEZZA;
  const coda = (data.lines || [])
    .flatMap(l => tratti(l.words || []))
    .sort((a, b) => peggio(a) - peggio(b))
    .map(ws => ({ ws, r: ritaglia(img, ws) }))
    .filter(({ r }) => r && (resto -= (r.w * 48) / r.h) > 0);
  if (!coda.length) return null;
  let n = 0;
  const rileggi = async (o, { ws, r }) => {
    const cs = await Busy.until(chiedi(o, r));
    if (!cs.length) return;
    const altre = allinea(
      ws.map(w => w.text.trim()),
      cs,
    );
    ws.forEach((w, k) => {
      const { t, p } = altre[k],
        prima = w.text.trim(),
        tenuta = scegliLettura(prima, w.confidence ?? 0, t, p, isWord);
      if (tenuta != null) {
        log.push({ page, from: prima, to: tenuta });
        w.text = tenuta;
        // resta sotto la soglia delle parole certe: chi rivede il testo la trova fra quelle da controllare
        w.confidence = Math.min(89, Math.round(p * 100));
        n++;
      } else if (t === prima && p >= 0.9) w.confidence = Math.max(w.confidence ?? 0, 90); // due motori diversi, stessa parola
      // un numero letto in due modi: si ricorda anche l'altra lettura, da mostrare a chi rivede (ocr-dubbi.js)
      if (t && !/\s/.test(t) && /\d/.test(w.text + t) && diverse(w.text, t)) w.altra = t;
    });
  };
  try {
    const miei = await prendi(coda.length > 6 ? 2 : 1);
    await Promise.all(
      miei.map(async o => {
        for (let x; (x = coda.shift());) {
          Busy.check();
          await rileggi(o, x);
        }
      }),
    );
  } finally {
    riposo();
  }
  return n;
}
