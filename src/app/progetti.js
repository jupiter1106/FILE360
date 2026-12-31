import { Store } from './archivio.js';
import { Stato, carica, isImage, isPdf, plural, stripExt, toast, toastActions } from './avvio.js';
import { Flow, docAttivo } from './documento-attivo.js';
import { Errors } from './errori.js';
import { PAGES, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { pdfCondiviso } from './librerie.js';
import { nav } from './navigazione.js';
import { TOOLS } from './strumenti-elenco.js';
/* Progetti: i lavori salvati e la ripresa */
/* =====================================================================
   Progetti: lo spazio di lavoro che resta. Ogni volta che apri dei file nasce un progetto con
   i file caricati, tutte le versioni del documento (l'originale e ogni modifica applicata), i risultati
   prodotti e il lavoro non ancora applicato nello strumento. Tutto si salva da solo in questo browser
   (IndexedDB): chiudi la scheda, torni domani e ritrovi tutto, come in un'app di grafica.
   ===================================================================== */
export const Projects = (() => {
  const ST = 'progetti',
    BL = 'blobs',
    MAX_RESULTS = 40,
    MAX_AGE_OPEN = 30 * 86400e3;
  let cur = null; // il progetto aperto in questa scheda (solo i dati, i file sono nell'archivio)
  const keyOf = new WeakMap(); // contenuto già salvato → chiave nell'archivio (le versioni non si salvano due volte)
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const listeners = new Set();
  const changed = () =>
    listeners.forEach(f => {
      try {
        f();
      } catch {}
    });
  let warnedSpace = false;

  /* —— file nell'archivio —— */
  async function putBlob(bytes, type = 'application/octet-stream') {
    let k = keyOf.get(bytes);
    if (k) return k;
    k = newId('b');
    await Store.put(BL, new Blob([bytes], { type }), k);
    keyOf.set(bytes, k);
    return k;
  }
  async function getBytes(k) {
    const b = await Store.get(BL, k);
    if (!b) return null;
    const u = new Uint8Array(await b.arrayBuffer());
    keyOf.set(u, k);
    return u;
  }
  // le aggiunte da ripetere su altri file stanno nel progetto come testo, se non pesano troppo
  const inTesto = u => {
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const conPdf = (a, f) =>
    a
      ? { ...a, pdf: f(a.pdf), ...(a.img ? { img: Object.fromEntries(Object.entries(a.img).map(([id, x]) => [id, { ...x, bytes: f(x.bytes) }])) } : {}) }
      : null;
  // le immagini servono solo a ritoccarle: se pesano, restano fuori
  const leggere = a => (Object.values(a.img || {}).reduce((n, x) => n + x.bytes.length, a.pdf.length) < 2e6 ? a : { ...a, its: null, img: null });
  const keysOf = p => [...(p.versions || []), ...(p.files || []), ...(p.results || [])].map(x => x.key).filter(Boolean);
  // file che nessun progetto usa più: via
  async function gc() {
    try {
      const used = new Set((await Store.all(ST)).flatMap(keysOf));
      if (cur) keysOf(cur).forEach(k => used.add(k));
      const dead = (await Store.keys(BL)).filter(k => !used.has(k));
      if (dead.length) await Store.batch(BL, o => dead.forEach(k => o.delete(k)));
    } catch (e) {
      console.warn('progetti: pulizia non riuscita', e);
    }
  }
  async function write(p) {
    p.updated = Date.now();
    try {
      await Store.put(ST, JSON.parse(JSON.stringify(p)));
    } catch (e) {
      if (Store.isQuota(e)) {
        if (!warnedSpace) {
          warnedSpace = true;
          Errors.show(e, { noLog: true });
        }
      } else console.warn('progetto non salvato', e);
    }
    changed();
    spaceCheck();
  }
  async function spaceCheck() {
    if (warnedSpace) return;
    const est = await Store.estimate();
    if (!est || !est.quota) return;
    if (est.usage / est.quota > 0.85) {
      warnedSpace = true;
      toastActions('Lo spazio per i progetti sta finendo: elimina quelli che non ti servono più', [['Apri i progetti', () => nav('progetti')]], 10000);
    }
  }

  /* —— il progetto aperto —— */
  function create(name) {
    cur = {
      id: newId('p'),
      name: stripExt(name || 'Progetto').slice(0, 80) || 'Progetto',
      created: Date.now(),
      updated: Date.now(),
      open: true,
      cur: 0,
      versions: [],
      files: [],
      results: [],
      draft: null,
      lastTool: null,
      thumb: null,
    };
    Store.persist();
    return cur;
  }
  // il documento del progetto è stato chiuso (la chiusura si salva con un attimo di ritardo): i file nuovi vanno in un progetto nuovo
  const ensure = name => {
    if (cur && cur.versions.length && !Flow.active()) {
      const p = cur;
      p.open = false;
      cur = null;
      lastSig = '';
      write(p);
    }
    return cur || create(name);
  };
  // file caricati (più file, file non PDF): entrano nel progetto
  async function addFiles(list) {
    list = [...(list || [])].filter(f => f && f.size != null && f.size < 400e6);
    if (!list.length) return;
    const p = ensure(list.length === 1 ? list[0].name : `${stripExt(list[0].name)} e altri ${list.length - 1}`);
    for (const f of list) {
      if (p.files.some(x => x.name === f.name && x.size === f.size)) continue;
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        p.files.push({ key: await putBlob(bytes, f.type), name: f.name, size: f.size, type: f.type || '', at: Date.now() });
      } catch (e) {
        console.warn('file non salvato nel progetto', e);
      }
    }
    if (!p.thumb)
      thumbFrom(
        p,
        list.find(f => isPdf(f) || isImage(f)),
      );
    p.open = true;
    await write(p);
  }
  // risultati prodotti: si ritrovano nel progetto (gli ultimi MAX_RESULTS)
  async function addResults(outputs, tool) {
    const outs = (outputs || []).filter(o => o && o.bytes && o.bytes.length < 300e6);
    if (!outs.length || docAttivo.S?.ricetta) return;
    const p = ensure(Stato.input[0]?.name || outs[0].name);
    for (const o of outs) {
      try {
        p.results.push({
          key: await putBlob(o.bytes instanceof Uint8Array ? o.bytes : new Uint8Array(o.bytes), o.type),
          name: o.name,
          size: o.bytes.length,
          type: o.type || '',
          tool: tool || null,
          at: Date.now(),
        });
      } catch (e) {
        console.warn('risultato non salvato nel progetto', e);
      }
    }
    if (p.results.length > MAX_RESULTS) p.results.splice(0, p.results.length - MAX_RESULTS);
    p.open = true;
    await write(p);
  }
  // il documento attivo (tutte le versioni) e il lavoro non applicato
  let lastSig = '',
    lastDraft = '',
    saving = null;
  async function saveDoc() {
    const s = Flow.exportSession();
    if (!s) {
      if (cur && lastSig) {
        lastSig = '';
        cur.open = false;
        const p = cur;
        cur = null;
        await write(p);
        gc();
      }
      return;
    }
    const sig = s.versions.map(v => `${v.bytes.length}:${v.at}`).join('|') + '#' + s.cur + '#' + s.cima;
    if (sig === lastSig && cur) return;
    // un altro documento al posto di quello del progetto: il progetto si chiude (resta tra i progetti) e ne nasce uno nuovo
    if (cur && cur.versions.length && keyOf.get(s.versions[0].bytes) !== cur.versions[0].key) {
      cur.open = false;
      await write(cur);
      cur = null;
    }
    const p = ensure(s.versions[0].name);
    const prevThumbFor = p.versions[p.cur]?.key;
    p.versions = [];
    for (const v of s.versions)
      p.versions.push({
        key: await putBlob(v.bytes, 'application/pdf'),
        name: v.name,
        label: v.label,
        tool: v.tool,
        at: +v.at,
        size: v.bytes.length,
        // la pila dei passaggi: da quale versione è nata, e come si rifà o si cambia
        padre: v.padre,
        passo: v.passo,
        stato: v.stato,
        comando: v.comando,
        aggiunte: v.aggiunte?.pdf.length < 2e6 ? conPdf(leggere(v.aggiunte), inTesto) : null,
      });
    p.cur = s.cur;
    p.cima = s.cima;
    p.open = true;
    p.lastTool = Stato.strumento || p.lastTool;
    lastSig = sig;
    await write(p);
    if (p.versions[p.cur]?.key !== prevThumbFor || !p.thumb) thumbFrom(p, s.versions[s.cur].bytes);
  }
  async function saveDraft() {
    if (!cur || !Flow.active()) return;
    const d = Flow.draft(),
      j = d ? JSON.stringify(d) : '';
    if (j === lastDraft) return;
    lastDraft = j;
    cur.draft = d ? { ...d, at: Date.now() } : null;
    await write(cur);
  }
  const schedule = (() => {
    let t = null;
    return () => {
      clearTimeout(t);
      t = setTimeout(() => {
        // un PDF aperto per ritoccare una ricetta non è un lavoro da tenere: il progetto resta quello di prima
        if (docAttivo.S?.ricetta) return;
        saving = (saving || Promise.resolve())
          .then(saveDoc)
          .then(saveDraft)
          .catch(e => console.warn(e));
      }, 600);
    };
  })();
  // miniatura della prima pagina (o della foto) per l'elenco dei progetti
  async function thumbFrom(p, src) {
    if (!src) return;
    try {
      let c;
      if (src instanceof Uint8Array || isPdf(src)) {
        const bytes = src instanceof Uint8Array ? src : new Uint8Array(await src.arrayBuffer());
        const d = await pdfCondiviso(bytes);
        try {
          const pg = await d.getPage(1),
            v0 = pg.getViewport({ scale: 1 }),
            v = pg.getViewport({ scale: 220 / v0.width });
          c = h('canvas', { width: Math.round(v.width), height: Math.round(v.height) });
          await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
        } finally {
          d.destroy();
        }
      } else {
        const bmp = await createImageBitmap(src);
        const sc = 220 / bmp.width;
        c = h('canvas', { width: 220, height: Math.round(bmp.height * sc) });
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close();
      }
      p.thumb = c.toDataURL('image/jpeg', 0.7);
      c.width = c.height = 0;
      if (p === cur || !cur) await write(p);
    } catch (e) {
      console.warn('miniatura', e);
    }
  }

  /* —— avvio: salvataggio automatico e passaggio dalla vecchia «ripresa» —— */
  let started = false;
  async function start() {
    if (started || typeof Flow === 'undefined') return;
    started = true;
    Flow.onChange(schedule);
    setInterval(() => {
      if (!document.hidden || Busy.el) saveDraft();
    }, 4000);
    addEventListener('pagehide', () => {
      saveDraft();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) saveDraft();
    });
    try {
      const old = await Store.get('ripresa', 'sessione');
      if (old && old.versions?.length && Date.now() - old.at < 14 * 86400e3) {
        const d = await Store.get('ripresa', 'bozza');
        const p = {
          id: newId('p'),
          name: stripExt(old.versions[0].name),
          created: old.at,
          updated: old.at,
          open: true,
          cur: old.cur,
          versions: [],
          files: [],
          results: [],
          draft: d || null,
          lastTool: d?.tool || null,
          thumb: null,
        };
        for (const v of old.versions)
          p.versions.push({ key: await putBlob(v.bytes, 'application/pdf'), name: v.name, label: v.label, tool: v.tool, at: v.at, size: v.bytes.length });
        await Store.put(ST, p);
        thumbFrom(p, old.versions[old.cur]?.bytes);
      }
      if (old) {
        await Store.del('ripresa', 'sessione');
        await Store.del('ripresa', 'bozza');
      }
    } catch (e) {
      console.warn('progetti: passaggio dalla ripresa', e);
    }
    setTimeout(gc, 4000);
  }

  /* —— aprire un progetto —— */
  const list = async () => (await Store.all(ST).catch(() => [])).sort((a, b) => b.updated - a.updated);
  async function openProject(id, { version = null, go = true } = {}) {
    if (Flow.active() && cur?.id !== id && !(await Flow.closeDoc())) return false;
    const p = await Store.get(ST, id);
    if (!p) {
      toast('Progetto non trovato', 'error');
      return false;
    }
    const r = await withBusy('Apertura del progetto…', async () => {
      const versions = [];
      for (const [i, v] of p.versions.entries()) {
        Busy.set(i / Math.max(1, p.versions.length + p.files.length));
        const b = await getBytes(v.key);
        if (b) versions.push({ ...v, bytes: b, era: i, aggiunte: conPdf(v.aggiunte, t => Uint8Array.from(atob(t), c => c.charCodeAt(0))) });
      }
      // se una versione non si è letta, chi è nato da lei nasce da quella prima
      const posto = n => versions.findLastIndex(x => x.era <= n);
      for (const v of versions) if (v.padre != null) v.padre = posto(v.padre);
      const files = [];
      for (const f of p.files) {
        const b = await getBytes(f.key);
        if (b) files.push(new File([b], f.name, { type: f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : '') }));
      }
      return { versions, files, cima: p.cima == null ? null : posto(p.cima) };
    });
    if (!r) return false;
    if (cur && cur.id !== id) {
      cur.open = false;
      await write(cur);
    }
    cur = p;
    cur.open = true;
    lastDraft = '';
    if (r.versions.length) {
      const at = version != null ? Math.min(version, r.versions.length - 1) : Math.min(p.cur, r.versions.length - 1);
      lastSig = r.versions.map(v => `${v.bytes.length}:${v.at}`).join('|') + '#' + at + '#' + (r.cima ?? r.versions.length - 1);
      Flow.importSession({ versions: r.versions, cur: at, cima: r.cima }, version == null ? p.draft : null);
    } else Flow.close();
    if (!r.versions.length && r.files.length) Flow.setWorkbench(r.files);
    await write(cur);
    if (go) {
      const d = version == null ? p.draft : null;
      if (d && TOOLS[d.tool] && r.versions.length) Flow.go(d.tool);
      else nav('');
    }
    return true;
  }
  async function remove(id) {
    if (cur?.id === id) {
      cur = null;
      lastSig = '';
      if (Flow.active()) Flow.close();
    }
    await Store.del(ST, id);
    await gc();
    changed();
  }
  async function rename(id, name) {
    const p = cur?.id === id ? cur : await Store.get(ST, id);
    if (!p || !name) return;
    p.name = name.slice(0, 80);
    await write(p);
  }
  async function forget(id) {
    const p = cur?.id === id ? cur : await Store.get(ST, id);
    if (!p) return;
    p.open = false;
    if (cur?.id === id) {
      cur = null;
      lastSig = '';
    }
    await write(p);
  }

  /* —— in home: «Riprendi sessione» e i progetti recenti —— */
  const ago = t => {
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'poco fa' : m < 60 ? `${m} min fa` : m < 1440 ? `${Math.round(m / 60)} ore fa` : m < 2880 ? 'ieri' : new Date(t).toLocaleDateString('it-IT');
  };
  const counts = p =>
    [
      p.files.length ? plural(p.files.length, 'file', 'file') : null,
      p.versions.length > 1 ? plural(p.versions.length, 'versione', 'versioni') : p.versions.length ? '1 documento' : null,
      p.results.length ? plural(p.results.length, 'risultato', 'risultati') : null,
    ]
      .filter(Boolean)
      .join(' · ');
  function resumeCard(onDone) {
    start();
    if (Flow.active()) return null;
    const box = h('div', { class: 'rs-wrap' });
    (async () => {
      const all = await list();
      if (!all.length) return;
      const last = all.find(p => p.open && Date.now() - p.updated < MAX_AGE_OPEN);
      const kids = [];
      if (last) {
        const tool = last.draft && TOOLS[last.draft.tool];
        const name = last.versions[last.cur]?.name || last.name;
        const sub = [ago(Math.max(last.updated, last.draft?.at || 0)), tool ? `modifiche in «${tool.short}» da applicare` : counts(last)]
          .filter(Boolean)
          .join(' · ');
        // una riga discreta: si riprende con un clic, la × la toglie (il progetto resta tra i tuoi progetti)
        kids.push(
          h(
            'div',
            { class: 'rs-line', role: 'group', 'aria-label': 'Riprendi il lavoro' },
            last.thumb ? h('img', { class: 'rs-thumb', src: last.thumb, alt: '' }) : h('span', { class: 'rs-ic', 'aria-hidden': 'true' }, ic('clock', 16)),
            h('span', { class: 'rs-t' }, h('b', { title: name }, 'Riprendi «', h('span', { class: 'rs-n' }, name), '»'), h('span', {}, sub)),
            h(
              'button',
              {
                class: 'btn sm rs-go',
                onclick: async () => {
                  const ok = await openProject(last.id);
                  if (ok && !(last.draft && TOOLS[last.draft.tool])) onDone?.();
                },
              },
              'Riprendi',
              ic('arrow', 14),
            ),
            h(
              'button',
              {
                class: 'icon-btn rs-no',
                'aria-label': 'Non mi serve: il progetto resta tra i tuoi progetti',
                'data-tip': 'Non mi serve',
                onclick: async () => {
                  await forget(last.id);
                  box.querySelector('.rs-line')?.remove();
                },
              },
              ic('x', 15),
            ),
          ),
        );
      }
      box.replaceChildren(...kids);
    })();
    return box;
  }

  /* —— la pagina dei progetti (ProgettiPagina, in progetti-pagina.js) arriva quando si apre —— */
  PAGES.progetti = {
    title: 'Progetti',
    short: 'Progetti',
    icon: 'project',
    hue: '#0B7285',
    desc: 'Il lavoro dei giorni scorsi: file caricati, tutte le versioni e i risultati, salvati in questo browser. Riprendi da dove eri, torna a qualsiasi versione.',
    render(body) {
      carica('ProgettiPagina').then(
        m => {
          if (body.isConnected) m.ProgettiPagina.render(body);
        },
        e => Errors.show(e),
      );
    },
  };

  // fine del lavoro su questo progetto (nuovi file al suo posto): resta tra i progetti
  async function close() {
    if (!cur) return;
    const p = cur;
    cur = null;
    lastSig = '';
    p.open = false;
    await write(p);
  }
  return {
    start,
    addFiles,
    addResults,
    list,
    openProject,
    remove,
    rename,
    forget,
    close,
    resumeCard,
    current: () => cur,
    gc,
    getBytes,
    ST,
    ago,
    counts,
    ascolta: f => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
})();

// compatibilità: la home chiede la «ripresa»
export const Resume = { card: cb => Projects.resumeCard(cb), start: () => Projects.start() };
setTimeout(() => {
  try {
    Projects.start();
  } catch (e) {
    console.warn(e);
  }
}, 0);
