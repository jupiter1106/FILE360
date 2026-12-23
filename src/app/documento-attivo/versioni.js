import { OPEN_MODALS, Stato, carica, modal, plural, toast } from '../avvio.js';
import { EDITS, MAX_VERSIONS, QUICK, VLABEL, attivo, changed, kindOf, listeners, sniff, takesPdf } from '../documento-attivo.js';
import { downloadCurrent } from './barra.js';
import { h, ic } from '../fondamenta.js';
import { Busy, Jobs } from '../lavori.js';
import { pdfDocument } from '../librerie.js';
import { handoff, nav, pendingHandoff } from '../navigazione.js';
import { Projects } from '../progetti.js';
import { TOOLS } from '../strumenti-elenco.js';
/* Flow: documento attivo e versioni, stato dello strumento aperto, passaggio ad altri strumenti */
/* —— documento attivo e versioni —— */
export const cur = () => (attivo.S ? attivo.S.versions[attivo.S.cur] : null);

// Ogni strumento lavora su tutto il documento com'è ora, compreso ciò che è scritto nei campi del modulo (Compila). Quel
// testo sta nei campi, sopra la pagina, e gli strumenti che leggono il testo della pagina (Modifica, Oscura, Word, Excel,
// Conta parole…) non lo vedevano: per loro la versione ha una copia con i campi compilati scritti nella pagina (v.testo).
// Compila riceve la versione vera, con i campi, per continuare a compilarli. Scaricare e Visualizza non cambiano.
const CON_I_CAMPI = new Set(['moduli']);
const fileOf = id => {
  const v = cur();
  if (!v) return null;
  return new File([v.testo && !CON_I_CAMPI.has(id) ? v.testo : v.bytes], v.name, { type: 'application/pdf' });
};

export const sessionFiles = id => {
  const arr = [fileOf(id)];
  arr._fromSession = true;
  return arr;
};

// pagine della versione e, se ha campi di testo compilati, la sua copia con quel testo nella pagina
async function countPages(bytes, v) {
  try {
    const d = await pdfDocument({ data: bytes.slice() }).promise;
    const n = d.numPages;
    let pieni = false;
    try {
      pieni = Object.values((await d.getFieldObjects()) || {}).some(L => (L || []).some(f => f.type === 'text' && String(f.value ?? '').trim() !== ''));
    } catch {}
    d.destroy();
    if (pieni && v)
      v.conv = carica('campiInTesto')
        .then(M => M.campiInTesto(bytes))
        .then(r => {
          if (r) v.testo = r.bytes;
        })
        .catch(e => console.warn('campi compilati', e));
    await v?.conv;
    return n;
  } catch {
    return null;
  }
}

export async function start(file, label = 'Originale') {
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
  const v = { bytes, name: file.name || 'documento.pdf', label, tool: null, at: new Date(), pages: null };
  attivo.S = { versions: [v], cur: 0 };
  attivo.finestra = false;
  // se non si riesce nemmeno a contarne le pagine non è un PDF leggibile: non resta come documento aperto
  v.letta = countPages(bytes, v).then(n => {
    v.pages = n;
    if (n == null && attivo.S && attivo.S.versions.length === 1 && attivo.S.versions[0] === v) {
      end();
      return;
    }
    changed();
  });
  changed();
}

export function push(bytes, name, tool, label) {
  if (!attivo.S) {
    start(Object.assign(bytes, { name }), label || VLABEL[tool] || 'Documento');
    return;
  }
  const v = {
    bytes,
    name: attivo.S.versions[0]?.name || name,
    label: label || VLABEL[tool] || TOOLS[tool]?.short || 'Modifica',
    tool,
    at: new Date(),
    pages: null,
  };
  attivo.S.versions.push(v);
  // cronologia limitata: si tengono l'originale e le ultime versioni
  while (attivo.S.versions.length > MAX_VERSIONS) attivo.S.versions.splice(1, 1);
  attivo.S.cur = attivo.S.versions.length - 1;
  v.letta = countPages(bytes, v).then(n => {
    v.pages = n;
    changed();
  });
  changed();
}

export function end() {
  attivo.S = null;
  attivo.track = null;
  changed();
}

export const many = () => attivo.S && attivo.S.versions.length > 1;

/* —— stato dello strumento aperto: cosa è cambiato rispetto all'ultima versione —— */
export function onOpen(id) {
  attivo.track = null;
  attivo.openGen = Stato.gen;
  attivo.fromSession = false;
}

// ogni strumento che modifica il documento registra una «firma» del suo stato
// opts.save/opts.restore: lo stato dello strumento si salva da solo e, alla ripresa, si rimette com'era
let pendingDraft = null;

export function trackTool(sig, opts = {}) {
  if (Stato.gen !== attivo.openGen) return;
  try {
    const save = opts.save || (opts.restore ? sig : null);
    attivo.track = { sig, base: sig(), gen: Stato.gen, save, restore: opts.restore || null, saveBase: save ? save() : null };
  } catch {
    attivo.track = null;
  }
  // lavoro ripreso dopo una chiusura: lo strumento torna com'era
  if (attivo.track?.restore && pendingDraft && pendingDraft.tool === Stato.strumento) {
    const d = pendingDraft;
    pendingDraft = null;
    setTimeout(() => {
      try {
        attivo.track.restore(d.state);
        toast('Ripreso il lavoro che non avevi ancora applicato');
      } catch (e) {
        console.warn('ripresa', e);
      }
    }, 0);
  }
}

// com'è adesso lo strumento aperto (null se non lo dice)
export const firma = () => {
  try {
    return attivo.track?.gen === Stato.gen ? attivo.track.sig() : null;
  } catch {
    return null;
  }
};

export const dirty = () => {
  const f = firma();
  if (f == null) return false;
  // un lavoro di questo strumento è in corso: ciò che c'era quando è partito lo sta già applicando lui
  const J = Jobs.running;
  return f !== (J?.gen === Stato.gen && J.opts.cancellable && J.doc?.firma != null ? J.doc.firma : attivo.track.base);
};

export const markClean = () => {
  if (attivo.track)
    try {
      attivo.track.base = attivo.track.sig();
      if (attivo.track.save) attivo.track.saveBase = attivo.track.save();
    } catch {}
};

// il lavoro in corso nello strumento (senza effetti collaterali), se diverso da com'era all'apertura
export function draft() {
  if (!attivo.track || attivo.track.gen !== Stato.gen || !attivo.track.save || !Stato.strumento) return null;
  try {
    const st = attivo.track.save();
    return st === attivo.track.saveBase ? null : { tool: Stato.strumento, state: st };
  } catch {
    return null;
  }
}

// il documento attivo, per salvarlo e riprenderlo dopo una chiusura
export const exportSession = () =>
  attivo.S ? { versions: attivo.S.versions.map(v => ({ bytes: v.bytes, name: v.name, label: v.label, tool: v.tool, at: +v.at })), cur: attivo.S.cur } : null;

export function importSession(o, draftIn) {
  attivo.S = { versions: o.versions.map(v => ({ ...v, at: new Date(v.at), pages: null })), cur: Math.min(o.cur, o.versions.length - 1) };
  attivo.S.versions.forEach(v =>
    countPages(v.bytes).then(n => {
      v.pages = n;
      changed();
    }),
  );
  pendingDraft = draftIn || null;
  changed();
}

export const onChange = fn => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/* applica le modifiche dello strumento aperto (come premere il suo pulsante), senza finestre */
export function applyPending(next) {
  if (attivo.applying) return attivo.applying;
  attivo.applying = doApply(next).finally(() => {
    attivo.applying = null;
  });
  return attivo.applying;
}

async function doApply(next) {
  if (!dirty()) return true;
  const btn = document.querySelector('.stage .btn-run');
  if (!btn || btn.disabled) return true;
  const tool = Stato.strumento,
    n0 = attivo.S ? attivo.S.versions.length : 0;
  const got = new Promise(res => {
    attivo.capture = { resolve: res };
  });
  btn.click();
  // aspetta il risultato; se lo strumento chiede qualcosa (una finestra) si aspetta la risposta dell'utente
  const outcome = await Promise.race([
    got,
    (async () => {
      let idle = 0;
      for (let t = 0; t < 6000; t++) {
        await new Promise(r => setTimeout(r, 100));
        if (!attivo.capture) return 'done';
        if (Busy.el || OPEN_MODALS.size || Jobs.activeFor(Stato.gen)) {
          idle = 0;
          continue;
        }
        if (++idle > 25) return 'none';
      }
      return 'none';
    })(),
  ]);
  attivo.capture = null;
  if (outcome !== 'none') {
    const nv = attivo.S ? attivo.S.versions.length : 0;
    if (nv > n0) toast(`v${nv} · ${VLABEL[tool] || TOOLS[tool].short}`);
    return true;
  }
  return await new Promise(res => {
    let done = false;
    const fin = v => {
      if (done) return;
      done = true;
      res(v);
    };
    const m = modal(
      [
        h('h3', {}, 'Modifiche non applicate'),
        h('p', {}, `Le modifiche fatte in «${TOOLS[tool].title}» non sono state applicate: controlla il messaggio dello strumento.`),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap' } },
          h(
            'button',
            {
              class: 'btn',
              onclick: () => {
                fin(false);
                m.close();
              },
            },
            'Resta qui',
          ),
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                fin(true);
                m.close();
              },
            },
            next && TOOLS[next] ? `Vai a ${TOOLS[next].short} senza applicarle` : 'Continua senza applicarle',
          ),
        ),
      ],
      { width: 460, onClose: () => fin(false) },
    );
  });
}

/* chiamata da showResult */
export function onResult(outputs, opts) {
  // risultato arrivato dopo aver cambiato strumento: si ignora
  if (Busy.gen != null && Busy.gen !== Stato.gen) {
    if (attivo.capture) {
      const c = attivo.capture;
      attivo.capture = null;
      c.resolve(outputs);
    }
    return { captured: true, stale: true };
  }
  const pdfs = outputs.filter(o => /\.pdf$/i.test(o.name) && (!o.type || /pdf/.test(o.type)));
  const main = opts.primary != null ? outputs[opts.primary] : outputs.length === 1 ? outputs[0] : null;
  const one = main && /\.pdf$/i.test(main.name) ? main : pdfs.length === 1 && outputs.length === 1 ? pdfs[0] : null;
  let pushed = false;
  const same = (a, b) => {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
    return true;
  };
  if (one && EDITS.has(Stato.strumento) && attivo.S && attivo.fromSession && same(one.bytes, cur()?.bytes)) {
    markClean();
    if (attivo.capture) {
      const c = attivo.capture;
      attivo.capture = null;
      c.resolve(outputs);
      return { captured: true };
    }
    return { captured: false, pushed: false, unchanged: true };
  }
  if (one && EDITS.has(Stato.strumento)) {
    if (attivo.S && attivo.fromSession) push(one.bytes, one.name, Stato.strumento);
    else {
      start(Object.assign(new Uint8Array(one.bytes), { name: one.name }), VLABEL[Stato.strumento] || 'Documento');
      attivo.fromSession = true;
      attivo.finestra = true;
    }
    markClean();
    pushed = true;
  }
  if (attivo.capture) {
    const c = attivo.capture;
    attivo.capture = null;
    c.resolve(outputs);
    return { captured: true };
  }
  return { captured: false, pushed, quick: pushed && QUICK.has(Stato.strumento) && !window.__resultModal };
}

/* passa a un altro strumento con il documento attivo */
export async function go(id) {
  if (!TOOLS[id]) {
    nav('');
    return;
  }
  if (id === Stato.strumento || attivo.going) return;
  attivo.going = true;
  attivo.finestra = false;
  try {
    if (Stato.strumento) {
      const ok = await applyPending(id);
      if (!ok) return;
    }
    if (attivo.S && takesPdf(id)) {
      // la copia con i campi compilati nella pagina, se c'è e non è ancora pronta (di solito lo è da un pezzo)
      const v = cur();
      if (!CON_I_CAMPI.has(id) && v?.letta) await v.letta;
      handoff(id, sessionFiles(id));
    } else {
      attivo.skipGuard = true;
      nav(id);
    }
  } finally {
    attivo.going = false;
  }
}

// prima di cambiare pagina (indietro del browser, Home, logo…): le modifiche in sospeso si applicano

export async function beforeRoute() {
  if (attivo.skipGuard || pendingHandoff) {
    attivo.skipGuard = false;
    return true;
  }
  if (!Stato.strumento || !dirty()) return true;
  return applyPending(null);
}

// quando uno strumento si apre senza file e c'è un documento attivo, lo usa
export function preloadFor(id) {
  if (!attivo.S || !takesPdf(id)) return null;
  return sessionFiles(id);
}

// file caricati in uno strumento: un solo PDF diventa il documento attivo (e si lavora nello spazio di lavoro)
export async function loaded(id, files) {
  if (files._fromSession) {
    attivo.fromSession = true;
    return;
  }
  // gli stessi file passati da uno strumento all'altro col menu dello spazio di lavoro: sono già nel progetto
  if (files._aperti) {
    attivo.fromSession = false;
    return;
  }
  if (files.length === 1 && kindOf(files[0]) === 'pdf' && takesPdf(id)) {
    attivo.fromSession = true;
    await start(files[0]);
    attivo.finestra = true;
    return;
  }
  attivo.fromSession = false;
  // fatture elettroniche in XML, P7M o ZIP si riconoscono dal contenuto (come nella home): il menu offre i loro strumenti
  await Promise.all(files.map(sniff));
  // più file (o file non PDF) in uno strumento: entrano nel progetto
  if (typeof Projects !== 'undefined' && files.length && !files._fromProject) Projects.addFiles(files);
}

// nuovo file al posto del documento aperto: conferma se ci sono versioni
export function confirmReplace() {
  if (!many() && !dirty()) return Promise.resolve(true);
  return new Promise(res => {
    let done = false;
    const fin = v => {
      if (done) return;
      done = true;
      res(v);
    };
    const m = modal(
      [
        h('h3', {}, 'Chiudere il documento aperto?'),
        h('p', {}, `«${cur().name}» ha ${plural(attivo.S.versions.length, 'versione', 'versioni')}. Se ti serve, scarica prima la versione attuale.`),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap' } },
          h(
            'button',
            {
              class: 'btn',
              onclick: () => {
                fin(false);
                m.close();
              },
            },
            'Annulla',
          ),
          h(
            'button',
            {
              class: 'btn',
              onclick: async () => {
                await downloadCurrent();
                fin(true);
                m.close();
              },
            },
            ic('download', 15),
            'Scarica e chiudi',
          ),
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                fin(true);
                m.close();
              },
            },
            'Chiudi documento',
          ),
        ),
      ],
      { width: 480, onClose: () => fin(false) },
    );
  });
}

export async function closeDoc() {
  if (!(await confirmReplace())) return false;
  end();
  return true;
}
