import { Moduli, OPEN_MODALS, Stato, carica, modal, plural, stripExt, toast } from '../avvio.js';
import { EDITS, MAX_VERSIONS, QUICK, VLABEL, attivo, changed, kindOf, listeners, sniff, takesPdf } from '../documento-attivo.js';
import { downloadCurrent } from './barra.js';
import { h, ic } from '../fondamenta.js';
import { Busy, Jobs } from '../lavori.js';
import { pdfCondiviso } from '../librerie.js';
import { handoff, nav, pendingHandoff } from '../navigazione.js';
import { Projects } from '../progetti.js';
import { TOOLS } from '../strumenti-elenco.js';
/* Flow: documento attivo e versioni, stato dello strumento aperto, passaggio ad altri strumenti */
/* —— documento attivo e versioni —— */
export const cur = () => (attivo.S ? attivo.S.versions[attivo.S.cur] : null);

/* La pila dei passaggi: dall'originale all'ultimo passaggio, seguendo da quale versione è nata ognuna (v.padre). Tornando
   indietro i passaggi dopo restano nella pila («Ripeti»); lavorando da lì se ne fa una nuova e quelli lasciati restano fra le
   versioni. S.cima è l'ultimo passaggio della pila, S.cur dove si è adesso. */
export const pila = () => {
  const l = [];
  for (let v = attivo.S?.cima; v; v = v.padre) l.unshift(v);
  return l;
};
// il passaggio prima (o quello dopo) di dove si è adesso, null se non c'è
export const vicino = verso => {
  if (!attivo.S) return null;
  const v = cur(),
    l = pila(),
    i = l.indexOf(v);
  return verso < 0 ? v.padre : i < 0 ? null : (l[i + 1] ?? null);
};
// il numero che si vede («v3»): il posto nella pila; quelle lasciate da parte tengono il loro nell'elenco
export const numero = v => pila().indexOf(v) + 1 || attivo.S.versions.indexOf(v) + 1;
// come si chiama il file scaricandolo: quello che ha deciso una ricetta (v.file), o il nome del documento col suo numero
export const nomeFile = v => {
  for (let x = v; x; x = x.padre) if (x.file) return x.file;
  return attivo.S.versions[0] === v ? v.name : `${stripExt(v.name)}-v${numero(v)}.pdf`;
};
export function rinominaTutte(nome) {
  attivo.S.versions.forEach(v => Object.assign(v, { name: nome, file: undefined }));
  changed();
}
// l'ultimo passaggio di questo strumento che c'è nel documento com'è adesso, se si può rifare (numeri, filigrana)
export const fatto = tool => {
  for (let v = cur(); v; v = v.padre) if (v.tool === tool && v.passo) return v.passo.fai === tool ? v : null; // (una filigrana tolta non c'è)
  return null;
};
// ci si mette su una versione; se non è nella pila (un passaggio lasciato), la pila diventa la sua
export function mettiSu(v) {
  if (!pila().includes(v)) attivo.S.cima = v;
  attivo.S.cur = attivo.S.versions.indexOf(v);
  attivo.S.rifare = null;
}

// Ogni strumento lavora su tutto il documento com'è ora, compreso ciò che è scritto nei campi del modulo (Compila). Quel
// testo sta nei campi, sopra la pagina, e gli strumenti che leggono il testo della pagina (Modifica, Oscura, Word, Excel,
// Conta parole…) non lo vedevano: per loro la versione ha una copia con i campi compilati scritti nella pagina (v.testo).
// Compila riceve la versione vera, con i campi, per continuare a compilarli. Scaricare e Visualizza non cambiano.
const CON_I_CAMPI = new Set(['moduli']);
const fileOf = id => {
  const v = cur(),
    r = attivo.S?.rifare;
  if (!v) return null;
  // un passaggio che si sta cambiando, fatto quando le pagine erano messe in un altro modo (passaggi/stati.js)
  if (r?.bytes && r.di.tool === id) return Object.assign(fileAperto(r.bytes, v.name), { _strumento: true });
  return Object.assign(fileAperto(v.testo && !CON_I_CAMPI.has(id) ? v.testo : v.bytes, v.name), { _strumento: true });
};
// file del documento aperto: porta con sé i suoi byte, così openPdf usa il PDF già aperto (pdfCondiviso); _strumento: è il
// file dato a uno strumento, e openPdf lo chiude quando si lascia lo strumento
export const fileAperto = (bytes, name) => Object.assign(new File([bytes], name, { type: 'application/pdf' }), { _aperto: bytes });

export const sessionFiles = id => {
  const arr = [fileOf(id)];
  arr._fromSession = true;
  return arr;
};

// pagine della versione e, se ha campi di testo compilati, la sua copia con quel testo nella pagina
export async function countPages(bytes, v) {
  try {
    const d = await pdfCondiviso(bytes);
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
  attivo.S = { versions: [v], cur: 0, cima: v };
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

// passo: come rifarlo su un'altra base; stato: com'era lo strumento quando si è applicato (per cambiarlo); comando: l'azione
// sulle pagine chiesta a parole («ruota le pari»), per rifarla su altri file
export function push(bytes, name, tool, label, { passo = null, stato = null, comando = null, aggiunte = null } = {}) {
  if (!attivo.S) {
    start(Object.assign(bytes, { name }), label || VLABEL[tool] || 'Documento');
    return;
  }
  const S = attivo.S,
    v = {
      padre: cur(),
      passo,
      stato,
      comando,
      aggiunte, // logo, timbro e testi messi con Modifica, per ripeterli su altri file (altri-file/aggiunte.js)
      bytes,
      name: attivo.S.versions[0]?.name || name,
      label: label || VLABEL[tool] || TOOLS[tool]?.short || 'Modifica',
      tool,
      at: new Date(),
      pages: null,
    };
  S.versions.push(v);
  S.cima = v;
  // cronologia limitata: si tengono l'originale e le ultime versioni. Prima vanno via quelle lasciate; se non ce ne sono, il
  // passaggio più vecchio della pila si fonde con quello dopo
  while (S.versions.length > MAX_VERSIONS) {
    const mia = pila(),
      i = Math.max(
        1,
        S.versions.findIndex(x => !mia.includes(x)),
      ),
      [via] = S.versions.splice(i, 1);
    for (const x of S.versions) if (x.padre === via) Object.assign(x, { padre: via.padre, passo: null, stato: null, comando: null });
  }
  S.cur = S.versions.length - 1;
  // si stava cambiando un passaggio in mezzo: quelli dopo vanno rifatti su questo (passaggi.js)
  if (S.rifare) [S.riportare, S.rifare] = [{ ...S.rifare, nuovo: v }, null];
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
  if (attivo.S?.rifare?.di.tool === id) attivo.S.rifare.aperto = true;
  else lasciaCambio();
  attivo.track = null;
  attivo.openGen = Stato.gen;
  attivo.fromSession = false;
}

// ogni strumento che modifica il documento registra una «firma» del suo stato
// opts.save/opts.restore: lo stato dello strumento si salva da solo e, alla ripresa, si rimette com'era
let pendingDraft = null;
/* lo strumento che mette le sue scelte mentre si costruisce (OCR, Migliora…) le chiede qui, appena si apre: com'era quando
   si è fatto il passaggio che si sta cambiando, o il lavoro lasciato a metà. Poi trackTool lo sa già ripreso */
let ripreso = null;
export function ripresa(id) {
  if (pendingDraft?.tool !== id) return null;
  ripreso = pendingDraft;
  pendingDraft = null;
  try {
    return JSON.parse(ripreso.state);
  } catch {
    return null;
  }
}

export function trackTool(sig, opts = {}) {
  if (Stato.gen !== attivo.openGen) return;
  try {
    const save = opts.save || (opts.restore ? sig : null);
    attivo.track = {
      sig,
      base: sig(),
      gen: Stato.gen,
      save,
      restore: opts.restore || null,
      saveBase: save ? save() : null,
      vivo: opts.vivo,
      pagine: opts.pagine,
    };
  } catch {
    attivo.track = null;
  }
  if (ripreso?.tool === Stato.strumento && attivo.track) {
    // lasciato a metà: finché non si applica resta da salvare
    if (ripreso.vivo === undefined) {
      attivo.track.saveBase = '';
      toast('Ripreso il lavoro che non avevi ancora applicato');
    }
  }
  ripreso = null;
  // lavoro ripreso dopo una chiusura: lo strumento torna com'era
  if (attivo.track?.restore && pendingDraft && pendingDraft.tool === Stato.strumento) {
    const d = pendingDraft;
    pendingDraft = null;
    setTimeout(async () => {
      try {
        await attivo.track.restore(d.state, d.vivo);
        if (d.vivo !== undefined) markClean();
        else toast('Ripreso il lavoro che non avevi ancora applicato');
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

// quante pagine ha il documento con le modifiche aperte nello strumento (anche riaperte con la matita; null: non lo dice)
export const pagineOra = () => {
  try {
    return attivo.track?.gen === Stato.gen ? (attivo.track.pagine?.() ?? null) : null;
  } catch {
    return null;
  }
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

// lo stato con cui si è applicato un passaggio: serve a riaprirlo per cambiarlo
export function statoOra() {
  try {
    const t = attivo.track,
      state = t?.gen === Stato.gen && t.save ? t.save() : null,
      vivo = t?.vivo?.() ?? null;
    return state && vivo !== false ? { state, vivo } : null;
  } catch {
    return null;
  }
}
/* si riapre lo strumento di un passaggio com'era, sulla versione di prima; applicando si rifanno anche quelli dopo */
// stato: com'era, ricavato dal passaggio stesso quando lo strumento non l'aveva detto (azioni rapide sulle pagine);
// bytes: il documento con le pagine messe come allora, se adesso stanno in un altro modo
export function riapri(v, dopo, stato = v.stato, bytes = null) {
  attivo.S.cur = attivo.S.versions.indexOf(v.padre);
  attivo.S.rifare = { di: v, dopo, aperto: false, bytes, vista: bytes && stato.vista };
  pendingDraft = stato && !v.passo ? { tool: v.tool, state: stato.state, vivo: stato.vivo ?? null } : null;
  changed();
}
// ogni passaggio fatto da uno strumento si può cambiare: riaperto com'era, o da capo se non si sa com'era
export const siCambia = v => !!v.padre && !!TOOLS[v.tool] && takesPdf(v.tool) && v.passo?.fai !== 'viaFiligrana'; // (togliere non ha scelte da cambiare)
// le scelte del passaggio che si sta cambiando, per gli strumenti che ripartono da quelle
export const daCambiare = id => (attivo.S?.rifare?.di.tool === id ? attivo.S.rifare.di.passo : null);
// si esce senza applicare: si torna all'ultimo passaggio, com'era
function lasciaCambio() {
  if (!attivo.S?.rifare?.aperto) return;
  mettiSu(attivo.S.cima);
  changed();
}
// i passaggi dopo quello appena cambiato si rifanno sulla versione nuova
const riporta = async () => !attivo.S?.riportare || (await carica('Passaggi')).Passaggi.riporta();

// il documento attivo, per salvarlo e riprenderlo dopo una chiusura
export const exportSession = () => {
  const S = attivo.S;
  if (!S) return null;
  const n = v => S.versions.indexOf(v);
  return {
    versions: S.versions.map(v => ({
      bytes: v.bytes,
      name: v.name,
      label: v.label,
      tool: v.tool,
      at: +v.at,
      padre: n(v.padre),
      // l'immagine di una filigrana non sta in un progetto (si salva come testo)
      passo: v.passo?.opz?.image ? null : v.passo,
      // le immagini aggiunte vivono solo finché la pagina è aperta, e uno stato enorme non vale il posto che occupa
      stato: v.stato && !v.stato.vivo && v.stato.state.length < 3e5 ? v.stato : null,
      comando: v.comando,
      aggiunte: v.aggiunte,
      controlla: v.controlla,
      file: v.file,
    })),
    cur: S.cur,
    cima: n(S.cima),
  };
};

export function importSession(o, draftIn) {
  const versions = o.versions.map(({ bytes, name, label, tool, at, padre, passo, stato, comando, aggiunte, controlla, file }) => ({
      bytes,
      name,
      label,
      tool,
      at: new Date(at),
      pages: null,
      padre,
      passo,
      stato,
      comando,
      aggiunte,
      file,
      controlla, // pagine oscurate di nuovo da ricontrollare (passaggi/ricontrolla.js)
    })),
    ultima = versions.length - 1;
  // i progetti salvati prima della pila hanno solo l'elenco: ogni versione nasce da quella prima
  versions.forEach((v, i) => (v.padre = i ? versions[v.padre >= 0 && v.padre < i ? v.padre : i - 1] : null));
  attivo.S = { versions, cur: Math.min(o.cur, ultima), cima: versions[Math.min(o.cima ?? ultima, ultima)] };
  if (!pila().includes(cur())) attivo.S.cima = cur();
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
    if (attivo.S?.riportare) return riporta();
    if (nv > n0) {
      const v = cur(),
        SL = Moduli.SpazioLavoro;
      if (SL) setTimeout(() => attivo.S && cur() === v && SL.avvisaVersione(v.padre), 60);
      else toast(`v${numero(v)} · ${VLABEL[tool] || TOOLS[tool].short}`);
    }
    return true;
  }
  return domanda('Modifiche non applicate', `Le modifiche fatte in «${TOOLS[tool].title}» non sono state applicate: controlla il messaggio dello strumento.`, [
    ['Resta qui', () => false],
    [next && TOOLS[next] ? `Vai a ${TOOLS[next].short} senza applicarle` : 'Continua senza applicarle'],
  ]);
}
// una domanda con i suoi pulsanti [testo, che cosa fa (false: no), icona], l'ultimo in evidenza; chiuderla vale no
function domanda(titolo, testo, scelte) {
  return new Promise(res => {
    const m = modal(
      [
        h('h3', {}, titolo),
        h('p', {}, testo),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap' } },
          scelte.map(([t, f, icona], i) =>
            h(
              'button',
              {
                class: i === scelte.length - 1 ? 'btn primary' : 'btn',
                onclick: async () => {
                  res((await f?.()) !== false); // conta la prima risposta
                  m.close();
                },
              },
              icona && ic(icona, 15),
              t,
            ),
          ),
        ),
      ],
      { width: 480, onClose: () => res(false) },
    );
  });
}

// chi aspettava il risultato dello strumento (cambio di strumento in corso) lo riceve; false: non lo aspettava nessuno
function consegna(outputs) {
  const c = attivo.capture;
  attivo.capture = null;
  c?.resolve(outputs);
  return !!c;
}
/* chiamata da showResult */
export function onResult(outputs, opts) {
  // risultato arrivato dopo aver cambiato strumento: si ignora
  if (Busy.gen != null && Busy.gen !== Stato.gen) {
    consegna(outputs);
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
    return consegna(outputs) ? { captured: true } : { captured: false, pushed: false, unchanged: true };
  }
  if (one && EDITS.has(Stato.strumento)) {
    if (attivo.S && attivo.fromSession)
      push(one.bytes, one.name, Stato.strumento, one.label, {
        passo: one.passo,
        stato: one.stato === undefined ? statoOra() : one.stato,
        aggiunte: one.aggiunte,
      });
    else {
      start(Object.assign(new Uint8Array(one.bytes), { name: one.name }), VLABEL[Stato.strumento] || 'Documento');
      attivo.fromSession = true;
      attivo.finestra = true;
    }
    markClean();
    pushed = true;
  }
  if (consegna(outputs)) return { captured: true };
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
    lasciaCambio();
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
  const ok = !Stato.strumento || !dirty() || (await applyPending(null));
  if (ok) lasciaCambio();
  return ok;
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
    Object.assign(files[0], { _aperto: attivo.S?.versions[0].bytes, _strumento: true });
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
  return domanda(
    'Chiudere il documento aperto?',
    `«${cur().name}» ha ${plural(attivo.S.versions.length, 'versione', 'versioni')}. Se ti serve, scarica prima la versione attuale.`,
    [['Annulla', () => false], ['Scarica e chiudi', downloadCurrent, 'download'], ['Chiudi documento']],
  );
}

export async function closeDoc() {
  // il PDF su cui si ritocca una ricetta: si torna a lei, com'era
  if (attivo.S?.ricetta) return (await carica('ritorno')).ritorno(false).then(() => false);
  if (!(await confirmReplace())) return false;
  const altro = attivo.affianco;
  attivo.affianco = null;
  end();
  // il documento affiancato con delle modifiche non si perde: resta aperto lui
  if (altro?.versions.length > 1) {
    attivo.S = altro;
    changed();
    toast(`Resta aperto «${cur().name}», che avevi affiancato`);
  }
  return true;
}
// un altro documento aperto insieme a quello attivo (Pagine, due documenti affiancati), con la sua pila
export function sessione(bytes, name) {
  const v = { bytes, name, label: 'Originale', tool: null, at: new Date(), pages: null, padre: null };
  v.letta = countPages(bytes, v).then(n => (v.pages = n));
  return { versions: [v], cur: 0, cima: v };
}
export function suAltro(S, f) {
  const mio = attivo.S;
  attivo.S = S;
  try {
    f();
  } finally {
    attivo.S = mio;
  }
  changed();
}
// lo strumento ha finito senza un risultato per il documento aperto
export function concludi() {
  markClean();
  consegna([]);
}
