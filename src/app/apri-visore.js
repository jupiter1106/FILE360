import { OPEN_MODALS, Stato, carica, download, fmtSize, iconBtn, osservaDoc, plural, renderPageCanvas, stripExt, toast } from './00-avvio.js';
import { handoff, nav, onLeave, route, routeId, runCleanups } from './01-motore-testo-pdf.js';
import { Counter, Flow } from './15-anteprima-documento-attivo-progetti.js';
import { Orbita } from './18-orbita.js';
import { Apri } from './22-apri.js';
import { Errors } from './errori.js';
import { $, IS_TOUCH, SITE_BASE, h, ic } from './fondamenta.js';
import { markRail } from './home.js';
import { decodeImageFile, imagesToPdfFile, sniffImage } from './immagini.js';
import { Busy, withBusy } from './lavori.js';
import { JSZip, librerie, pdfDocument, pdfjsLib } from './librerie.js';
import { PATH_MODE } from './sito-pagine.js';
import { TOOLS } from './strumenti-elenco.js';
/* file360 · Apri con file360: il visore (arriva quando si apre un file; nel nucleo resta solo la facciata Apri in 22-apri.js) */
/* =====================================================================
   Apri con file360: il visore dei file aperti dal sistema (app installata sul computer)
   Il file è la cosa principale: occupa la pagina, con una barra sottile in alto (che cos'è, pagine, zoom) e al
   massimo tre suggerimenti. «Lavora sul file» apre a lato tutte le funzioni che lo accettano; finché non lo chiedi
   non compare nient'altro. PDF e immagini si vedono come sono; bilanci XBRL, fatture elettroniche, XML, Word, Excel,
   PowerPoint e testo si vedono già convertiti in PDF; ZIP, audio e video con il loro visore; il resto con una scheda.
   Tutto si legge e si converte sul dispositivo: il file non esce mai.
   ===================================================================== */
export const ApriVisore = (() => {
  const TIPI = {
    pdf: ['PDF', '#E0453A'],
    img: ['Immagine', '#DB2777'],
    fattura: ['Fattura elettronica', '#0B7285'],
    xbrl: ['Bilancio XBRL', '#4F46E5'],
    xml: ['XML', '#5A2BFF'],
    json: ['JSON', '#5A2BFF'],
    office: ['Documento', '#2F6FE0'],
    testo: ['Testo', '#475467'],
    zip: ['Archivio ZIP', '#475467'],
    audio: ['Audio', '#9B30D9'],
    video: ['Video', '#9B30D9'],
    vecchio: ['Documento', '#2F6FE0'],
    altro: ['File', '#6F727C'],
  };
  const FIRMATO = /\.(p7m|tsd|m7m|p7s)$/i;
  const MEDIA_A = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i,
    MEDIA_V = /\.(mp4|m4v|webm|mov|ogv|mkv)$/i;
  const IMG_NATIVE = /^(jpg|png|gif|webp|avif|bmp)$/;
  const TESTO_MAX = 3e6; // oltre, il testo si mostra com'è (convertirlo in PDF richiederebbe migliaia di pagine)
  const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
  let items = [],
    cur = 0,
    seq = 0,
    zoom = 1,
    lato = false,
    gen = 0,
    tutti = false; // tutti: la galleria con le anteprime di ogni file
  let V = null; // la vista disegnata ora: { root, box, it, ... }

  const ext = f => (f.name.match(/\.([a-z0-9]{1,6})$/i)?.[1] || '').toLowerCase();
  const latin = b => {
    let s = '';
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return s;
  };
  const pausa = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const fileDi = (bytes, name, type = 'application/pdf') => new File([bytes], name, { type });

  /* ---------- che cos'è: dal contenuto (il nome può mentire), poi dall'estensione ---------- */
  async function riconosci(f) {
    const n = f.name.toLowerCase(),
      e = ext(f);
    const b = new Uint8Array(await f.slice(0, 8192).arrayBuffer()),
      s = latin(b.subarray(0, 4096));
    // busta firmata (CAdES .p7m, .tsd, .m7m): prima del PDF, che può comparire già nei primi byte della busta
    if (FIRMATO.test(n) || (b[0] === 0x30 && (b[1] === 0x80 || b[1] === 0x82 || b[1] === 0x83)) || /^MIME-Version/i.test(s)) return 'firmato';
    if (s.slice(0, 1024).includes('%PDF-')) return 'pdf';
    const im = typeof sniffImage === 'function' ? sniffImage(b) : null;
    if ((im && im !== 'other') || e === 'svg') return 'img';
    if (b[0] === 0x50 && b[1] === 0x4b) {
      if (/^(docx|xlsx|xlsm|pptx)$/.test(e)) return 'office';
      if (/^(odt|ods|odp|pages|numbers|key)$/.test(e)) return 'vecchio';
      return 'zip';
    }
    if (/^(doc|xls|ppt|rtf)$/.test(e)) return 'vecchio';
    if (MEDIA_A.test(n) || /^audio\//.test(f.type)) return 'audio';
    if (MEDIA_V.test(n) || /^video\//.test(f.type)) return 'video';
    // testo: nessun byte nullo all'inizio
    if (!b.subarray(0, 4096).includes(0)) {
      const t = new TextDecoder('utf-8').decode(b.subarray(0, 4096)).replace(/^﻿/, '').trimStart();
      if (/^(html?)$/.test(e) || /^<!doctype html|^<html/i.test(t)) return 'office';
      if (t.startsWith('<'))
        return /FatturaElettronica(Semplificata)?[\s>:]/.test(t) || /FatturaElettronica/.test(latin(b))
          ? 'fattura'
          : /xbrl/i.test(latin(b)) || e === 'xbrl'
            ? 'xbrl'
            : 'xml';
      if (e === 'json' || (t.startsWith('{') && !/^(txt|md|log|csv|cfg|ini|conf)$/.test(e))) return 'json';
      if (/^(docx|xlsx|xlsm|pptx|md|markdown|csv|txt|text|log)$/.test(e)) return 'office';
      return 'testo';
    }
    return 'altro';
  }

  /* ---------- preparazione: ciò che si vede (il PDF convertito, le immagini, l'elenco dello ZIP) ---------- */
  function stato(it, s, msg = '') {
    it.stato = s;
    it.msg = msg;
    if (V && V.it === it) disegnaVista();
    if (G) G.carta(it);
    aggiornaBarra();
  }
  async function prepara(it) {
    if (it.prep) return it.prep;
    return (it.prep = (async () => {
      try {
        await fai(it);
      } catch (e) {
        console.warn(e);
        it.err = e;
        stato(it, 'errore');
        return;
      }
      if (it.stato === 'lavoro' || it.stato === 'attesa') stato(it, 'pronto');
    })());
  }
  async function fai(it) {
    const f = it.dentro || it.file;
    if (!f.size && !it.dentro) {
      it.tipo = 'altro';
      it.vuoto = true;
      return;
    }
    const tipo = await riconosci(f);
    if (tipo === 'firmato' && !it.dentro) {
      stato(it, 'lavoro', 'Apro il file firmato…');
      await pausa();
      const { FirmaKit } = await carica('FirmaKit');
      let r = null;
      try {
        r = await FirmaKit.open(new Uint8Array(await f.arrayBuffer()), f.name);
      } catch (e) {
        if (FIRMATO.test(f.name))
          throw new Error(`«${f.name}» sembra un file firmato digitalmente, ma la busta non si legge: il file è danneggiato o incompleto.`);
      }
      if (r && r.signed) {
        const chi = (r.layers || [])
          .flatMap(l => l.sigs || [])
          .filter(x => x.who)
          .map(x => ({ nome: x.who.name, quando: x.signingTime ? FirmaKit.fmt(x.signingTime, false) : '' }));
        it.firma = { chi };
        it.dentro = fileDi(r.content, r.name, r.type?.ext === 'pdf' ? 'application/pdf' : '');
        return fai(it);
      }
      it.tipo = 'altro';
      return;
    }
    it.tipo = tipo === 'firmato' ? 'altro' : tipo;
    const nome = stripExt((it.dentro || it.file).name);
    if (tipo === 'pdf') {
      it.pdf = new Uint8Array(await f.arrayBuffer());
      if (it.dentro) it.conv = 'Estratto dal file firmato';
      return;
    }
    if (tipo === 'img') {
      await immagini(it, f);
      return;
    }
    if (tipo === 'fattura') {
      stato(it, 'lavoro', 'Preparo la fattura in PDF…');
      await pausa();
      const { FattureKit, FT, OfficePdf } = await carica('FattureKit', 'FT', 'OfficePdf');
      // dal file originale (anche .p7m): il motore delle fatture legge da sé la busta firmata
      let list = [];
      try {
        list = FattureKit.leggiBytes(new Uint8Array(await it.file.arrayBuffer()), it.file.name);
      } catch (e) {
        list = [];
      }
      if (list.length) {
        const parti = [];
        for (const [k, inv] of list.entries()) {
          if (list.length > 1) stato(it, 'lavoro', `Fattura ${k + 1} di ${list.length}…`);
          parti.push(await FattureKit.creaPdf(inv, FT.cfg.layout || 'cmp'));
        }
        it.pdf = parti.length > 1 ? await OfficePdf.merge(parti, nome) : new Uint8Array(parti[0]);
        it.conv = list.length > 1 ? `${list.length} fatture elettroniche in PDF` : 'Fattura elettronica in PDF';
        it.pdfNome = nome + '.pdf';
        return;
      }
      it.tipo = 'xml'; // XML dello SdI che non è una fattura (ricevute, metadati): si legge come XML
    }
    if (tipo === 'xbrl') {
      stato(it, 'lavoro', 'Impagino il bilancio…');
      await pausa();
      const { xbrlPrepare, xbrlConvert, xbrlOutName } = await carica('xbrlPrepare', 'xbrlConvert', 'xbrlOutName');
      try {
        const p = await xbrlPrepare(it.file);
        const out = await xbrlConvert(p.text, { signers: p.signers });
        it.pdf = out.bytes;
        it.conv = 'Bilancio XBRL in PDF';
        it.pdfNome = xbrlOutName(out.D);
        if (out.missing?.length) it.note = [`${plural(out.missing.length, 'dato del file non riportato', 'dati del file non riportati')} nel PDF`];
        return;
      } catch (e) {
        if (e && e.needTaxonomy !== undefined) {
          it.tassonomia = e;
          it.tipo = 'xbrl';
          stato(it, 'tassonomia');
          return;
        }
        throw e;
      }
    }
    if (it.tipo === 'xml' || tipo === 'json') {
      if (f.size > TESTO_MAX) {
        it.tipo = 'testo';
        it.testo = await testoDi(f);
        return;
      }
      stato(it, 'lavoro', 'Converto in PDF…');
      await pausa();
      const txt = await testoDi(f);
      // XML o JSON non validi: si impagina il testo com'è
      const lette = tipo === 'json' ? righeJson(txt) : righeXml(txt),
        righe = lette || { l: righeTesto(txt), tagliato: '' };
      const r = await codicePdf(righe.l, nome);
      it.pdf = r.bytes;
      it.conv = lette ? (tipo === 'json' ? 'JSON' : 'XML') + ' in PDF' : 'Testo in PDF';
      it.pdfNome = nome + '.pdf';
      if (righe.tagliato) it.note = [righe.tagliato];
      return;
    }
    if (tipo === 'office') {
      const k = OfficeKind(f.name);
      if (f.size > TESTO_MAX && /^(txt|md|csv)$/.test(k || '')) {
        it.tipo = 'testo';
        it.testo = await testoDi(f);
        return;
      }
      stato(it, 'lavoro', 'Converto in PDF…');
      await pausa();
      const { OfficePdf } = await carica('OfficePdf');
      const src = k ? f : fileDi(f, f.name + '.txt', 'text/plain');
      const r = await OfficePdf.convert(src, {}, m => stato(it, 'lavoro', 'Converto in PDF: ' + m + '…'));
      it.pdf = r.bytes;
      it.conv = 'Convertito da ' + (OfficePdf.LABEL[r.kind] || 'documento');
      it.pdfNome = nome + '.pdf';
      it.note = r.notes || [];
      return;
    }
    if (tipo === 'testo') {
      if (f.size > TESTO_MAX) {
        it.testo = await testoDi(f);
        return;
      }
      stato(it, 'lavoro', 'Converto in PDF…');
      await pausa();
      const r = await codicePdf(righeTesto(await testoDi(f)), nome);
      it.pdf = r.bytes;
      it.conv = 'Testo in PDF';
      it.pdfNome = nome + '.pdf';
      return;
    }
    if (tipo === 'zip') {
      await zip(it, f);
      return;
    }
    if (tipo === 'audio' || tipo === 'video') {
      it.url = URL.createObjectURL(f);
      return;
    }
    // vecchi formati di Office e file senza anteprima: una scheda con ciò che si può fare
  }
  const OfficeKind = n =>
    /\.docx$/i.test(n)
      ? 'docx'
      : /\.pptx$/i.test(n)
        ? 'pptx'
        : /\.(xlsx|xlsm)$/i.test(n)
          ? 'xlsx'
          : /\.(md|markdown)$/i.test(n)
            ? 'md'
            : /\.csv$/i.test(n)
              ? 'csv'
              : /\.html?$/i.test(n)
                ? 'html'
                : /\.(txt|text|log)$/i.test(n)
                  ? 'txt'
                  : null;
  async function testoDi(f) {
    const b = new Uint8Array(await f.slice(0, TESTO_MAX * 2).arrayBuffer());
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, '');
    } catch {
      return new TextDecoder('windows-1252').decode(b);
    }
  }
  async function immagini(it, f) {
    const e = ext(f),
      b = new Uint8Array(await f.slice(0, 64).arrayBuffer()),
      k = typeof sniffImage === 'function' ? sniffImage(b) : null;
    if (e === 'svg' || IMG_NATIVE.test(k || '') || (!k && IMG_NATIVE.test(e.replace('jpeg', 'jpg').replace('jfif', 'jpg')))) {
      it.foto = [{ url: URL.createObjectURL(f), propria: true }];
      return;
    }
    // HEIC, TIFF (anche a più pagine): decodificati come negli altri strumenti
    stato(it, 'lavoro', 'Leggo l’immagine…');
    const fr = await decodeImageFile(f);
    it.foto = fr.map(x => ({ url: x.url || URL.createObjectURL(x.blob), propria: !x.url }));
  }
  async function zip(it, f) {
    stato(it, 'lavoro', 'Leggo l’archivio…');
    let voci = null;
    if (
      f.size < 3e8 &&
      (await librerie('jszip').then(
        () => true,
        () => false,
      ))
    ) {
      try {
        const z = await JSZip.loadAsync(f);
        it.jz = z;
        voci = Object.values(z.files)
          .filter(x => !x.dir)
          .map(x => ({ nome: x.name, size: x._data?.uncompressedSize ?? null }));
      } catch (e) {
        console.warn(e);
      }
    }
    if (!voci)
      voci = (
        (await carica('zipNames')
          .then(m => m.zipNames(f))
          .catch(() => null)) || []
      )
        .filter(n => !n.endsWith('/'))
        .map(nome => ({ nome, size: null }));
    it.voci = voci || [];
  }

  /* ---------- XML, JSON e testo in PDF: righe rientrate, carattere a spaziatura fissa, i nomi colorati ---------- */
  const C_TAG = '#3B2A99',
    C_ATT = '#8A4B00',
    C_VAL = '#0B6B6B',
    C_NOTA = '#6F727C';
  const MAX_RIGHE = 40000,
    MAX_VAL = 1500;
  const corto = s => (s.length > MAX_VAL ? s.slice(0, 160) + ` … (${s.length.toLocaleString('it-IT')} caratteri)` : s);
  function righeXml(text) {
    let d;
    try {
      d = new DOMParser().parseFromString(text, 'application/xml');
    } catch {
      return null;
    }
    if (!d || d.getElementsByTagName('parsererror').length || !d.documentElement) return null;
    const l = [];
    let tagliato = '';
    const testo = n => (n.nodeValue || '').replace(/\s+/g, ' ').trim();
    const apri = n => [
      { t: '<' + n.nodeName, color: C_TAG },
      ...[...n.attributes].flatMap(a => [
        { t: ' ' + a.name + '=', color: C_ATT },
        { t: '"' + corto(a.value) + '"', color: C_VAL },
      ]),
    ];
    const nota = (n, p) =>
      n.nodeType === 8 ? { d: p, r: [{ t: '<!' + '-- ' + corto(testo(n)) + ' --' + '>', color: C_NOTA, i: true }] } : { d: p, r: [{ t: corto(testo(n)) }] };
    const visita = (n, p) => {
      if (l.length >= MAX_RIGHE) {
        tagliato = `Il file è molto lungo: nel PDF ci sono le prime ${MAX_RIGHE.toLocaleString('it-IT')} righe.`;
        return;
      }
      const figli = [...n.childNodes].filter(c => c.nodeType === 1 || c.nodeType === 8 || ((c.nodeType === 3 || c.nodeType === 4) && testo(c)));
      if (!figli.length) {
        l.push({ d: p, r: [...apri(n), { t: '/>', color: C_TAG }] });
        return;
      }
      if (figli.length === 1 && figli[0].nodeType !== 1 && figli[0].nodeType !== 8) {
        l.push({ d: p, r: [...apri(n), { t: '>', color: C_TAG }, { t: corto(testo(figli[0])), b: true }, { t: '</' + n.nodeName + '>', color: C_TAG }] });
        return;
      }
      l.push({ d: p, r: [...apri(n), { t: '>', color: C_TAG }] });
      for (const c of figli) {
        if (c.nodeType === 1) visita(c, p + 1);
        else l.push(nota(c, p + 1));
      }
      l.push({ d: p, r: [{ t: '</' + n.nodeName + '>', color: C_TAG }] });
    };
    visita(d.documentElement, 0);
    return { l, tagliato };
  }
  function righeJson(text) {
    let v;
    try {
      v = JSON.parse(text);
    } catch {
      return null;
    }
    const out = JSON.stringify(v, null, 2).split('\n');
    const l = out.slice(0, MAX_RIGHE).map(s => {
      const m = /^( *)(.*)$/.exec(s),
        r = [];
      const kv = /^("(?:[^"\\]|\\.)*")(: )(.*)$/.exec(m[2]);
      if (kv) r.push({ t: kv[1], color: C_ATT }, { t: kv[2] }, { t: corto(kv[3]), color: C_VAL });
      else r.push({ t: corto(m[2]) });
      return { d: m[1].length / 2, r };
    });
    return { l, tagliato: out.length > MAX_RIGHE ? `Il file è molto lungo: nel PDF ci sono le prime ${MAX_RIGHE.toLocaleString('it-IT')} righe.` : '' };
  }
  const righeTesto = t =>
    t
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .slice(0, MAX_RIGHE)
      .map(s => {
        const m = /^([ \t]*)(.*)$/.exec(s);
        return { d: m[1].replace(/\t/g, '    ').length / 4, r: [{ t: corto(m[2]) }] };
      });
  async function codicePdf(righe, titolo) {
    const { FlowPdf } = await carica('FlowPdf');
    const M = (2 / 2.54) * 72,
      sz = 8.5;
    const blocks = righe.map(x => ({
      type: 'p',
      runs: x.r.map(r => ({ fam: 'mono', size: sz, ...r })),
      size: sz,
      fam: 'mono',
      left: Math.min(x.d, 24) * 9,
      hang: 0,
      after: 0,
      lh: 1.32,
    }));
    if (!blocks.length) blocks.push({ type: 'p', runs: [{ t: '(file vuoto)', color: C_NOTA }], size: sz, after: 0 });
    const r = await FlowPdf.make(
      {
        size: FlowPdf.SIZES.a4,
        margins: { t: M, r: M, b: M, l: M },
        blocks,
        title: titolo,
        lang: 'it-IT',
        footer: [{ type: 'p', runs: [{ t: titolo + ' · pagina {PAGE} di {PAGES}', size: 8, color: '#777777' }], size: 8, align: 'center', after: 0 }],
        footerY: 26,
      },
      {},
    );
    return r;
  }

  /* ---------- arrivo dei file ---------- */
  function nuovo(f) {
    return { id: ++seq, file: f, stato: 'attesa', msg: '', tipo: null, pdf: null, conv: '', note: [], pagine: null, pos: null };
  }
  function mostra(files, { aggiungi = false, galleria = false } = {}) {
    files = [...files].filter(Boolean);
    if (!files.length) return;
    if (!aggiungi) {
      chiudiTutti();
      lato = false;
      zoom = 1;
    }
    tutti = galleria && items.length + files.length > 1;
    const nuovi = files.map(nuovo);
    items.push(...nuovi);
    cur = items.indexOf(nuovi[0]);
    if (typeof Counter !== 'undefined')
      try {
        Counter.files(files);
      } catch {}
    nuovi.forEach((it, i) => {
      if (i === 0) prepara(it);
      else setTimeout(() => prepara(it), 300 * i);
    });
    const arrivo = Apri._prendiArrivo();
    const url = (PATH_MODE ? new URL(SITE_BASE).pathname : location.pathname) + '#apri';
    if (routeId() === 'apri' || arrivo) {
      try {
        history.replaceState(null, '', url);
      } catch {}
      route();
    } else {
      history.pushState(null, '', url);
      if (Stato.navHandler) Stato.navHandler();
      else route();
    }
  }
  function chiudiTutti() {
    for (const it of items) {
      (it.foto || []).forEach(x => {
        if (x.propria) URL.revokeObjectURL(x.url);
      });
      if (it.url) URL.revokeObjectURL(it.url);
    }
    items = [];
    cur = 0;
  }
  function togli(i) {
    const it = items[i];
    if (!it) return;
    (it.foto || []).forEach(x => {
      if (x.propria) URL.revokeObjectURL(x.url);
    });
    if (it.url) URL.revokeObjectURL(it.url);
    items.splice(i, 1);
    if (!items.length) {
      nav('');
      return;
    }
    cur = Math.min(cur, items.length - 1);
    pagina();
  }

  /* ---------- la pagina del visore ---------- */
  let barra = null,
    corpo = null,
    latoEl = null,
    scegli = null;
  function pagina() {
    runCleanups();
    Stato.gen++;
    Stato.strumento = null;
    Stato.soggetto = '';
    Stato.input = [];
    markRail('');
    Flow.onOpen(null);
    const main = $('#main');
    gen++;
    scegli = h('input', {
      type: 'file',
      multiple: true,
      hidden: true,
      onchange: () => {
        const f = [...scegli.files];
        scegli.value = '';
        if (f.length) mostra(f, { aggiungi: true });
      },
    });
    barra = h('header', { class: 'av-bar', 'aria-label': 'Il file aperto' });
    const box = h('div', { class: 'av-vista', tabIndex: -1 });
    latoEl = h('aside', { class: 'av-lato', 'aria-label': 'Lavora sul file', hidden: !lato });
    corpo = h('div', { class: 'av-corpo' }, box, latoEl);
    const root = h('div', { class: 'av' + (lato ? ' lato' : '') }, barra, corpo, scegli);
    main.replaceChildren(root);
    main.scrollTop = 0;
    root.addEventListener('dragover', e => {
      if ([...(e.dataTransfer?.types || [])].includes('Files')) {
        e.preventDefault();
        root.classList.add('over');
      }
    });
    root.addEventListener('dragleave', e => {
      if (!root.contains(e.relatedTarget)) root.classList.remove('over');
    });
    root.addEventListener('drop', e => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      root.classList.remove('over');
      mostra([...e.dataTransfer.files], { aggiungi: true });
    });
    const tasti = e => {
      if (e.key === 'Escape' && lato && !OPEN_MODALS.size) {
        apriLato(false);
        return;
      }
      // Ctrl+P stampa il file, non la pagina di file360 che lo mostra
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p' && V && stampabile(V.it) && !OPEN_MODALS.size) {
        e.preventDefault();
        stampa(V.it);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || !V || !(V.it.pdf || V.it.foto)) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        passoZoom(1);
      } else if (e.key === '-') {
        e.preventDefault();
        passoZoom(-1);
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      }
    };
    const rotella = e => {
      if (!(e.ctrlKey || e.metaKey) || !V || !(V.it.pdf || V.it.foto) || !box.contains(e.target)) return;
      e.preventDefault();
      passoZoom(e.deltaY < 0 ? 1 : -1);
    };
    document.addEventListener('keydown', tasti);
    document.addEventListener('wheel', rotella, { passive: false });
    const mia = barra;
    onLeave(() => {
      document.removeEventListener('keydown', tasti);
      document.removeEventListener('wheel', rotella);
      if (barra !== mia) return;
      salvaPos();
      chiudiVista();
      insOff?.();
      insOff = null;
      gen++;
      barra = corpo = latoEl = null;
    });
    if (!items.length) {
      V = null;
      box.replaceChildren(h('div', { class: 'av-stato' }, h('span', { class: 'av-spin', 'aria-hidden': 'true' }), h('p', {}, 'Apro il file…')));
      aggiornaBarra();
      return;
    }
    if (tutti && items.length > 1) {
      V = null;
      document.title = plural(items.length, 'file', 'file') + ' · file360';
      aggiornaBarra();
      galleria(box);
      return;
    }
    const it = items[cur];
    document.title = it.file.name + ' · file360';
    V = { it, box, root };
    aggiornaBarra();
    disegnaVista();
    if (lato) disegnaLato();
    prepara(it);
  }
  function scegliFile(i) {
    if (tutti && items[i]) {
      salvaPos();
      tutti = false;
      cur = i;
      pagina();
      return;
    }
    if (i === cur || !items[i]) return;
    salvaPos();
    cur = i;
    lato && latoEl && (latoEl.hidden = false);
    pagina();
  }

  /* ---------- la barra: che cos'è, zoom, suggerimenti, «Lavora sul file» ---------- */
  function aggiornaBarra() {
    if (!barra || !barra.isConnected) return;
    const it = items[cur];
    if (!it) {
      barra.replaceChildren(
        h(
          'div',
          { class: 'av-r1' },
          iconBtn('back', 'Home', () => nav('')),
          h('div', { class: 'av-tt' }, h('h1', {}, 'Apri con file360')),
        ),
      );
      return;
    }
    const schede = () =>
      items.length > 1
        ? h(
            'nav',
            { class: 'av-tabs', 'aria-label': 'File aperti' },
            h(
              'div',
              { class: 'av-tab av-tab-tutti' + (tutti ? ' on' : '') },
              h(
                'button',
                {
                  type: 'button',
                  class: 'av-tb',
                  'aria-current': tutti ? 'true' : null,
                  title: 'Le anteprime di tutti i file',
                  onclick: () => {
                    if (!tutti) {
                      salvaPos();
                      tutti = true;
                      pagina();
                    }
                  },
                },
                ic('grid', 14),
                `Tutti (${items.length})`,
              ),
            ),
            items.map((x, i) =>
              h(
                'div',
                { class: 'av-tab' + (!tutti && i === cur ? ' on' : '') },
                h(
                  'button',
                  { type: 'button', class: 'av-tb', 'aria-current': !tutti && i === cur ? 'true' : null, title: x.file.name, onclick: () => scegliFile(i) },
                  h('i', { class: 'av-dot', style: { background: (TIPI[x.tipo || 'altro'] || TIPI.altro)[1] }, 'aria-hidden': 'true' }),
                  x.file.name,
                ),
                iconBtn('x', 'Chiudi ' + x.file.name, () => togli(i), 'icon-btn av-tx'),
              ),
            ),
          )
        : null;
    if (tutti && items.length > 1) {
      // la galleria: quanti file e di che tipo, e le funzioni che lavorano con tutti insieme
      const conta = new Map();
      for (const x of items) {
        const l = x.stato === 'attesa' ? null : (TIPI[x.tipo || 'altro'] || TIPI.altro)[0];
        if (l) conta.set(l, (conta.get(l) || 0) + 1);
      }
      const pag = items.reduce((n, x) => n + (x.pagine || 0), 0);
      const meta = [
        [...conta].map(([l, n]) => `${n} ${l}`).join(', '),
        pag ? plural(pag, 'pagina', 'pagine') + ' in tutto' : null,
        fmtSize(items.reduce((n, x) => n + x.file.size, 0)),
      ]
        .filter(Boolean)
        .join(' · ');
      const sugT = (() => {
        try {
          return Flow.suggest(items.map(x => x.file))
            .filter(id => TOOLS[id]?.multiple)
            .slice(0, 3);
        } catch {
          return [];
        }
      })();
      barra.replaceChildren(
        h(
          'div',
          { class: 'av-r1' },
          iconBtn('back', 'Home', () => nav('')),
          h('i', { class: 'wb-ext', style: { background: 'var(--accent)' }, 'aria-hidden': 'true' }, items.length),
          h('div', { class: 'av-tt' }, h('h1', {}, plural(items.length, 'file aperto', 'file aperti')), h('span', { class: 'av-meta' }, meta)),
          sugT.length
            ? h(
                'div',
                { class: 'av-sug av-sug-tutti' },
                sugT.map(id =>
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'btn sm ' + (id === sugT[0] ? 'primary' : 'ghost av-sg'),
                      style: { '--hue': TOOLS[id].hue },
                      title: TOOLS[id].desc,
                      onclick: () => usa(id, true),
                    },
                    ic(TOOLS[id].icon, 15),
                    (TOOLS[id].short || TOOLS[id].title) + ' tutti',
                  ),
                ),
              )
            : null,
        ),
        schede(),
      );
      const b0 = barra;
      requestAnimationFrame(() => {
        if (b0.isConnected) b0.parentElement.style.setProperty('--av-bar', b0.offsetHeight + 'px');
      });
      return;
    }
    const [lab, col] = TIPI[it.tipo || 'altro'] || TIPI.altro;
    const f = it.file,
      e = (ext(f) || '?').toUpperCase().slice(0, 4);
    const meta = [
      it.dentro ? 'File firmato · ' + (TIPI[it.tipo]?.[0] || 'File') : lab,
      it.pagine ? plural(it.pagine, 'pagina', 'pagine') : null,
      it.voci ? plural(it.voci.length, 'file', 'file') : null,
      fmtSize(f.size),
      it.conv || null,
    ]
      .filter(Boolean)
      .join(' · ');
    const vedi = !!(V && V.it === it && (it.pdf || it.foto) && it.stato === 'pronto');
    const zoomEl = vedi
      ? h(
          'div',
          { class: 'av-zoom', role: 'group', 'aria-label': 'Ingrandimento' },
          iconBtn('minus', 'Riduci (Ctrl −)', () => passoZoom(-1)),
          h('button', { type: 'button', class: 'av-zl', title: 'Adatta alla larghezza (Ctrl 0)', onclick: () => setZoom(1) }, percento()),
          iconBtn('plus', 'Ingrandisci (Ctrl +)', () => passoZoom(1)),
        )
      : null;
    // un file che non è un PDF (Word, XML, bilancio XBRL, fattura, testo…) si vede già convertito: si salva come PDF con un clic
    const scarica =
      it.pdf && (it.conv || it.dentro)
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn sm ghost av-dl',
              title: 'Salva sul dispositivo il PDF che vedi',
              onclick: () => download(it.pdf, it.pdfNome || stripExt((it.dentro || f).name) + '.pdf'),
            },
            ic('download', 15),
            h('span', { class: 'av-l' }, 'Salva come PDF'),
          )
        : null;
    const stampaB = stampabile(it)
      ? h(
          'button',
          { type: 'button', class: 'btn sm ghost av-dl av-pr', title: 'Stampa (Ctrl+P)', onclick: () => stampa(it) },
          ic('print', 15),
          h('span', { class: 'av-l' }, 'Stampa'),
        )
      : null;
    const sug = suggeriti(it)
      .slice(0, 3)
      .map(id =>
        h(
          'button',
          { type: 'button', class: 'btn sm ghost av-sg', style: { '--hue': TOOLS[id].hue }, title: TOOLS[id].desc, onclick: () => usa(id) },
          ic(TOOLS[id].icon, 15),
          TOOLS[id].short || TOOLS[id].title,
        ),
      );
    const lav = h(
      'button',
      { type: 'button', class: 'btn sm primary av-lav', 'aria-expanded': String(lato), 'aria-controls': 'av-lato', onclick: () => apriLato(!lato) },
      ic('wand', 15),
      h('span', { class: 'av-l' }, 'Lavora sul file'),
    );
    barra.replaceChildren(
      h(
        'div',
        { class: 'av-r1' },
        iconBtn('back', 'Home', () => nav('')),
        h('i', { class: 'wb-ext', style: { background: col }, 'aria-hidden': 'true' }, e),
        h('div', { class: 'av-tt' }, h('h1', { title: f.name }, f.name), h('span', { class: 'av-meta' }, meta, h('span', { class: 'av-pn' }, V?.pn || ''))),
        zoomEl,
        stampaB,
        scarica,
        sug.length ? h('div', { class: 'av-sug' }, sug) : null,
        lav,
      ),
      schede(),
    );
    // l'altezza della barra: le pagine raggiunte con un salto e il pannello laterale si fermano sotto di lei
    const b = barra;
    requestAnimationFrame(() => {
      if (b.isConnected) b.parentElement.style.setProperty('--av-bar', b.offsetHeight + 'px');
    });
  }
  /* ---------- galleria: le anteprime di tutti i file aperti ----------
     Una griglia che si scorre: per ogni file la prima pagina (o la foto), il nome, il tipo e le pagine; un clic lo apre.
     Le anteprime si disegnano solo quando entrano nello schermo, due alla volta, così anche cento PDF scorrono fluidi. */
  let G = null;
  function galleria(box) {
    G?.chiudi();
    const carte = new Map(),
      coda = [],
      io = new IntersectionObserver(
        es => {
          for (const e of es)
            if (e.isIntersecting) {
              const it = e.target._it;
              io.unobserve(e.target);
              metti(it);
            }
        },
        { rootMargin: '400px 0px' },
      );
    let attivi = 0,
      chiuso = false;
    const metti = it => {
      if (!coda.includes(it)) coda.push(it);
      avanti();
    };
    const avanti = () => {
      while (attivi < 2 && coda.length) {
        const it = coda.shift();
        attivi++;
        disegnaMini(it).finally(() => {
          attivi--;
          avanti();
        });
      }
    };
    async function disegnaMini(it) {
      const c = carte.get(it);
      if (!c || chiuso) return;
      if (it.stato === 'attesa' || it.stato === 'lavoro') {
        await prepara(it);
      }
      if (chiuso || !c.isConnected) return;
      const t = c.querySelector('.av-gt');
      if (t.dataset.ok) return;
      if (it.foto?.length) {
        t.replaceChildren(h('img', { src: it.foto[0].url, alt: '', loading: 'lazy', decoding: 'async' }));
        t.dataset.ok = '1';
        return;
      }
      if (it.pdf) {
        let pd = null;
        try {
          pd = await pdfDocument({ data: it.pdf.slice(), isEvalSupported: false }).promise;
          if (!it.pagine) it.pagine = pd.numPages;
          const pg = await pd.getPage(1),
            v1 = pg.getViewport({ scale: 1 }),
            w = Math.min(560, Math.round(t.clientWidth * (devicePixelRatio || 1)) || 320),
            vp = pg.getViewport({ scale: w / v1.width });
          const cv = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) }),
            x = cv.getContext('2d');
          x.fillStyle = '#fff';
          x.fillRect(0, 0, cv.width, cv.height);
          await pg.render({ canvasContext: x, viewport: vp }).promise;
          if (chiuso) return;
          t.replaceChildren(cv);
          t.dataset.ok = '1';
          aggiornaCarta(it);
        } catch (e) {
          console.warn('anteprima', e);
        } finally {
          try {
            pd?.destroy();
          } catch {}
        }
      }
    }
    const metaDi = it =>
      [
        it.stato === 'attesa' || it.stato === 'lavoro' ? 'apro…' : (TIPI[it.tipo || 'altro'] || TIPI.altro)[0],
        it.pagine ? plural(it.pagine, 'pagina', 'pagine') : null,
        fmtSize(it.file.size),
      ]
        .filter(Boolean)
        .join(' · ');
    function aggiornaCarta(it) {
      const c = carte.get(it);
      if (c) c.querySelector('.av-gm').textContent = metaDi(it);
    }
    const griglia = h(
      'div',
      { class: 'av-gal', role: 'list' },
      items.map((it, i) => {
        const e = (ext(it.file) || '?').toUpperCase().slice(0, 4),
          col = (TIPI[it.tipo || 'altro'] || TIPI.altro)[1];
        const c = h(
          'button',
          { type: 'button', class: 'av-gc', role: 'listitem', title: it.file.name, onclick: () => scegliFile(i) },
          h('span', { class: 'av-gt' }, h('i', { class: 'wb-ext', style: { background: col }, 'aria-hidden': 'true' }, e)),
          h('span', { class: 'av-gn' }, it.file.name),
          h('span', { class: 'av-gm' }, metaDi(it)),
        );
        c._it = it;
        carte.set(it, c);
        io.observe(c);
        return c;
      }),
    );
    box.replaceChildren(griglia);
    G = {
      carta: it => {
        const c = carte.get(it);
        if (!c) return;
        aggiornaCarta(it);
        const t = c.querySelector('.av-gt');
        if (!t.dataset.ok && (it.pdf || it.foto) && it.stato === 'pronto') {
          const r = c.getBoundingClientRect();
          if (r.bottom > -400 && r.top < innerHeight + 400) metti(it);
        }
      },
      chiudi: () => {
        chiuso = true;
        io.disconnect();
        coda.length = 0;
        G = null;
      },
    };
    onLeave(() => G?.chiudi());
  }

  /* ---------- stampa ----------
     Il PDF (originale o convertito) va al browser così com'è: la stampa resta vettoriale, nitida come l'originale.
     Sul telefono e sul tablet, e se il browser non riesce, si stampano le pagine come immagini ad alta risoluzione
     (200 dpi), che funziona ovunque. Le foto si stampano una per foglio. Il file non esce dal dispositivo. */
  const stampabile = it => it.stato === 'pronto' && !!(it.pdf || it.foto?.length);
  let stampaInCorso = false;
  async function stampa(it) {
    if (stampaInCorso || !stampabile(it)) return;
    stampaInCorso = true;
    try {
      if (it.pdf && !IS_TOUCH && !window.__f360StampaImmagini && (await stampaVettoriale(it.pdf))) return;
      if (it.pdf) {
        const urls = [];
        await withBusy('Preparo la stampa…', async () => {
          const pd = await pdfDocument({ data: it.pdf.slice(), isEvalSupported: false }).promise;
          try {
            for (let p = 1; p <= pd.numPages; p++) {
              Busy.check();
              if (pd.numPages > 3) Busy.set((p - 1) / pd.numPages, `Pagina ${p} di ${pd.numPages}`);
              const r = await renderPageCanvas(pd, p, IS_TOUCH ? 150 : 200);
              urls.push(URL.createObjectURL(await new Promise(ok => r.canvas.toBlob(ok, 'image/jpeg', 0.92))));
              r.canvas.width = r.canvas.height = 0;
            }
          } finally {
            pd.destroy();
          }
        });
        if (urls.length) await stampaImmagini(urls, true);
      } else
        await stampaImmagini(
          it.foto.map(x => x.url),
          false,
        );
    } catch (e) {
      if (!(e?.name === 'AbortError' || /annull/i.test(e?.message || ''))) Errors.show(e);
    } finally {
      stampaInCorso = false;
    }
  }
  // il PDF in una cornice invisibile (della stessa origine: blob), stampato dal visore PDF del browser
  function stampaVettoriale(bytes) {
    return new Promise(fatto => {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const fr = h('iframe', { class: 'av-print-fr', src: url, title: 'Stampa', 'aria-hidden': 'true', tabIndex: -1 });
      let finito = false;
      const via = () =>
        setTimeout(() => {
          fr.remove();
          URL.revokeObjectURL(url);
        }, 60000);
      const t = setTimeout(() => {
        if (finito) return;
        finito = true;
        fr.remove();
        URL.revokeObjectURL(url);
        fatto(false);
      }, 8000);
      fr.onload = () =>
        setTimeout(() => {
          if (finito) return;
          finito = true;
          clearTimeout(t);
          try {
            fr.contentWindow.focus();
            fr.contentWindow.print();
            via();
            fatto(true);
          } catch (e) {
            console.warn('stampa del PDF', e);
            fr.remove();
            URL.revokeObjectURL(url);
            fatto(false);
          }
        }, 250);
      document.body.append(fr);
    });
  }
  // immagini una per foglio, in un contenitore che in stampa è l'unica cosa visibile
  async function stampaImmagini(urls, proprie) {
    document.querySelector('.av-stampa')?.remove();
    const box = h(
      'div',
      { class: 'av-stampa', 'aria-hidden': 'true' },
      urls.map(u => h('img', { src: u, alt: '' })),
    );
    document.body.append(box);
    await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    document.body.classList.add('av-stampando');
    const fine = () => {
      removeEventListener('afterprint', fine);
      document.body.classList.remove('av-stampando');
      box.remove();
      if (proprie) urls.forEach(u => URL.revokeObjectURL(u));
    };
    addEventListener('afterprint', fine);
    window.print();
  }
  const percento = () => (V && V.scala ? Math.round((V.scala / (96 / 72)) * 100) + '%' : 'Adatta');
  // i tre suggerimenti: ciò che il documento chiede (scansione senza testo, pagine storte…), poi i più utili per il tipo
  function suggeriti(it) {
    const out = [],
      add = id => {
        if (TOOLS[id] && !out.includes(id) && compatibili(it).includes(id)) out.push(id);
      };
    (it.consigli || []).forEach(a => add(a.tool));
    if (it.firma) add('firme');
    const tipo = it.tipo;
    const base =
      {
        pdf: ['modifica', 'unisci', 'comprimi'],
        img: ['immagini', 'ocr', 'migliora'],
        fattura: ['fatture', 'vendite'],
        xbrl: ['analisi', 'xbrl'],
        zip: ['dividizip'],
        office: ['modifica', 'comprimi'],
        xml: ['modifica'],
        json: [],
        testo: ['modifica'],
      }[tipo] || [];
    base.forEach(add);
    try {
      Flow.suggest([it.file]).forEach(add);
    } catch {}
    return out;
  }
  // le funzioni che accettano il file: quelle per l'originale più quelle per il PDF che si vede
  function compatibili(it) {
    if (it._comp) return it._comp;
    const ids = new Set(Flow.compatibili([it.file]));
    if (it.dentro) Flow.compatibili([it.dentro]).forEach(x => ids.add(x));
    if (it.pdf) Flow.compatibili([{ name: 'documento.pdf', type: 'application/pdf' }]).forEach(x => ids.add(x));
    ids.delete('passa');
    if (TOOLS.dividizip) ids.add('dividizip'); // uno ZIP accetta file di ogni tipo
    const out = [...ids].filter(id => TOOLS[id]);
    if (it.stato === 'pronto' || it.stato === 'errore' || it.stato === 'tassonomia') it._comp = out;
    return out;
  }
  // una funzione scelta: riceve l'originale se lo accetta, altrimenti il PDF (convertito o estratto)
  function fileFor(it, id) {
    if (Flow.compatibili([it.file]).includes(id)) return it.file;
    if (it.dentro && Flow.compatibili([it.dentro]).includes(id)) return it.dentro;
    if (it.pdf) return fileDi(it.pdf, it.pdfNome || stripExt((it.dentro || it.file).name) + '.pdf');
    return it.file;
  }
  function usa(id, tutti = false) {
    const it = items[cur];
    if (!it || !TOOLS[id]) return;
    salvaPos();
    const t = TOOLS[id];
    let files = tutti ? items.filter(x => compatibili(x).includes(id)).map(x => fileFor(x, id)) : [fileFor(it, id)];
    if (!t.multiple) files = files.slice(0, 1);
    handoff(id, files);
  }

  /* ---------- il pannello «Lavora sul file» ---------- */
  function apriLato(on) {
    lato = on;
    if (!V) return;
    V.root.classList.toggle('lato', on);
    latoEl.hidden = !on;
    barra.querySelector('.av-lav')?.setAttribute('aria-expanded', String(on));
    if (on) {
      disegnaLato();
      requestAnimationFrame(() => latoEl?.querySelector('.av-lh .icon-btn')?.focus({ preventScroll: true }));
    } else {
      latoEl.replaceChildren();
      insOff?.();
      insOff = null;
      barra.querySelector('.av-lav')?.focus({ preventScroll: true });
    }
    if (V.it.foto && zoom === 1) requestAnimationFrame(() => V?.it?.foto && vistaFoto(V.it));
  }
  let insOff = null;
  function disegnaLato() {
    const it = items[cur];
    if (!it || !latoEl) return;
    latoEl.id = 'av-lato';
    const ids = compatibili(it),
      primi = suggeriti(it);
    const altri =
      items.length > 1
        ? (() => {
            const tutti = items.map(x => x.file),
              sug = Flow.suggest(tutti)
                .filter(id => TOOLS[id]?.multiple)
                .slice(0, 4);
            return sug.length
              ? h(
                  'section',
                  { class: 'av-sez' },
                  h('h3', {}, `Con tutti i ${items.length} file`),
                  h(
                    'div',
                    { class: 'av-chips' },
                    sug.map(id =>
                      h(
                        'button',
                        { type: 'button', class: 'btn sm ghost av-sg', style: { '--hue': TOOLS[id].hue }, onclick: () => usa(id, true) },
                        ic(TOOLS[id].icon, 15),
                        TOOLS[id].short || TOOLS[id].title,
                      ),
                    ),
                  ),
                )
              : null;
          })()
        : null;
    const firma = it.firma
      ? h(
          'section',
          { class: 'av-sez av-firma' },
          h('div', { class: 'av-fh' }, ic('seal', 17), h('b', {}, 'File firmato digitalmente')),
          it.firma.chi.length ? h('p', { class: 'small' }, it.firma.chi.map(c => c.nome + (c.quando ? ' · ' + c.quando : '')).join('; ')) : null,
          h('button', { type: 'button', class: 'btn sm', onclick: () => handoff('firme', [it.file]) }, ic('shield', 15), 'Verifica la firma'),
        )
      : null;
    const ins = it.pdf ? insight(it) : null;
    const salvaPdf =
      it.foto && !it.pdf
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn sm ghost',
              onclick: async () => {
                try {
                  const pf = await imagesToPdfFile([it.file], stripExt(it.file.name) + '.pdf');
                  download(new Uint8Array(await pf.arrayBuffer()), pf.name);
                } catch (e) {
                  toast(e.message, 'error');
                }
              },
            },
            ic('pdf', 15),
            'Salva come PDF',
          )
        : null;
    latoEl.replaceChildren(
      h(
        'div',
        { class: 'av-lh' },
        h('h2', {}, 'Lavora sul file'),
        iconBtn('x', 'Chiudi il pannello (Esc)', () => apriLato(false)),
      ),
      firma,
      ins,
      altri,
      h(
        'section',
        { class: 'av-sez av-fun' },
        ids.length
          ? typeof Orbita !== 'undefined' && Orbita.funzioni
            ? Orbita.funzioni(ids, id => usa(id), 'questo file', primi)
            : h(
                'div',
                { class: 'av-chips' },
                ids.map(id => h('button', { type: 'button', class: 'btn sm ghost', onclick: () => usa(id) }, TOOLS[id].title)),
              )
          : h('p', { class: 'muted small' }, 'Nessuno strumento lavora su questo tipo di file: puoi metterlo in uno ZIP o mandarlo al telefono.'),
      ),
      h(
        'div',
        { class: 'av-lf' },
        h(
          'button',
          { type: 'button', class: 'btn sm ghost', onclick: () => download(it.file, it.file.name, it.file.type || 'application/octet-stream') },
          ic('download', 15),
          'Salva l’originale',
        ),
        salvaPdf,
        h('button', { type: 'button', class: 'btn sm ghost', onclick: () => scegli.click() }, ic('upload', 15), 'Apri un altro file'),
        TOOLS.passa
          ? h('button', { type: 'button', class: 'btn sm ghost', onclick: () => handoff('passa', [it.file]) }, ic('send', 15), 'Manda al telefono')
          : null,
      ),
    );
  }
  // «cosa ho notato» sul PDF: lo stesso riconoscimento del documento aperto in home
  function insight(it) {
    insOff?.();
    insOff = null;
    const box = h('section', { class: 'av-sez wb-ins', 'aria-live': 'polite' });
    const paint = (f, DocInsight) => {
      if (!box.isConnected) return;
      const adv = DocInsight.advise(f),
        sum = DocInsight.summary(f);
      box.replaceChildren(
        h(
          'div',
          { class: 'wb-ins-h' },
          f.done ? ic('check', 15, 2.6) : h('span', { class: 'jp-spin' }),
          h('b', {}, f.done ? (adv.length ? 'Cosa ho notato' : 'Nessun intervento necessario') : 'Analisi del documento…'),
          sum ? h('span', { class: 'muted small' }, sum) : null,
        ),
        ...adv
          .slice(0, 4)
          .map(a =>
            h(
              'div',
              { class: 'wb-ins-row', style: { '--hue': TOOLS[a.tool].hue } },
              h('span', { class: 't-ic' }, ic(TOOLS[a.tool].icon, 17)),
              h('span', { class: 'wb-ins-t' }, a.text),
              h('button', { class: 'btn sm', onclick: () => usa(a.tool) }, a.cta, ic('arrow', 14)),
            ),
          ),
      );
    };
    insOff = osservaDoc(it.pdf, (f, DI) => {
      requestAnimationFrame(() => paint(f, DI));
    }).off;
    return box;
  }
  // l'analisi del PDF anche a pannello chiuso: i suggerimenti della barra seguono ciò che il documento chiede
  function consigli(it) {
    if (it._cons || !it.pdf) return;
    it._cons = true;
    const sub = osservaDoc(it.pdf, (f, DocInsight) => {
      if (!f.done) return;
      it.consigli = DocInsight.advise(f);
      if (items[cur] === it) aggiornaBarra();
      setTimeout(() => sub?.off?.(), 0);
    });
  }

  /* ---------- la vista del file ---------- */
  function scheda(icona, titolo, testo, azioni = []) {
    return h(
      'div',
      { class: 'av-scheda' },
      h('div', { class: 'av-si', 'aria-hidden': 'true' }, ic(icona, 26)),
      h('h2', {}, titolo),
      testo ? h('p', {}, testo) : null,
      azioni.length ? h('div', { class: 'row av-az' }, azioni) : null,
    );
  }
  function disegnaVista() {
    if (!V || !V.box.isConnected) return;
    const it = V.it,
      box = V.box;
    if (it.stato === 'attesa' || it.stato === 'lavoro') {
      chiudiVista();
      box.replaceChildren(
        h('div', { class: 'av-stato', role: 'status' }, h('span', { class: 'av-spin', 'aria-hidden': 'true' }), h('p', {}, it.msg || 'Apro il file…')),
      );
      return;
    }
    const lavora = h('button', { type: 'button', class: 'btn sm primary', onclick: () => apriLato(true) }, ic('wand', 15), 'Lavora sul file');
    const orig = h(
      'button',
      { type: 'button', class: 'btn sm ghost', onclick: () => download(it.file, it.file.name, it.file.type || 'application/octet-stream') },
      ic('download', 15),
      'Salva l’originale',
    );
    if (it.stato === 'errore') {
      chiudiVista();
      box.replaceChildren(scheda('alert', 'Non riesco a mostrare questo file', (it.err && it.err.message) || String(it.err || ''), [lavora, orig]));
      return;
    }
    if (it.stato === 'tassonomia') {
      chiudiVista();
      box.replaceChildren(
        scheda('xbrl', 'Serve la tassonomia del bilancio', it.tassonomia.message, [
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm primary',
              onclick: async () => {
                try {
                  const { xbrlAskTaxonomy } = await carica('xbrlAskTaxonomy');
                  await xbrlAskTaxonomy(it.tassonomia);
                  it.prep = null;
                  it.tassonomia = null;
                  it._comp = null;
                  stato(it, 'lavoro');
                  prepara(it);
                } catch {}
              },
            },
            ic('upload', 15),
            'Scegli lo zip della tassonomia',
          ),
          orig,
        ]),
      );
      return;
    }
    if (it.pdf) {
      if (V.pdfDi !== it) vistaPdf(it);
      return;
    }
    chiudiVista();
    if (it.foto) {
      vistaFoto(it);
      return;
    }
    if (it.testo != null) {
      box.replaceChildren(
        h(
          'div',
          { class: 'av-testo' },
          it.testo.length >= TESTO_MAX * 2 - 4 ? h('p', { class: 'muted small' }, 'Il file è molto grande: qui ne vedi l’inizio.') : null,
          h('pre', {}, it.testo.slice(0, TESTO_MAX)),
        ),
      );
      return;
    }
    if (it.voci) {
      vistaZip(it);
      return;
    }
    if (it.url && it.tipo === 'audio') {
      box.replaceChildren(
        h(
          'div',
          { class: 'av-media' },
          h('audio', {
            controls: true,
            src: it.url,
            preload: 'metadata',
            onerror: () =>
              box.replaceChildren(
                scheda('alert', 'Questo audio non si riproduce nel browser', 'Il formato non è supportato. Puoi salvarlo o mandarlo al telefono.', [
                  lavora,
                  orig,
                ]),
              ),
          }),
        ),
      );
      return;
    }
    if (it.url && it.tipo === 'video') {
      box.replaceChildren(
        h(
          'div',
          { class: 'av-media' },
          h('video', {
            controls: true,
            src: it.url,
            preload: 'metadata',
            playsinline: true,
            onerror: () =>
              box.replaceChildren(
                scheda(
                  'alert',
                  'Questo video non si riproduce nel browser',
                  'Il formato o la codifica non sono supportati. Puoi salvarlo o mandarlo al telefono.',
                  [lavora, orig],
                ),
              ),
          }),
        ),
      );
      return;
    }
    if (it.tipo === 'vecchio') {
      box.replaceChildren(
        scheda(
          'file',
          'Formato che il browser non sa leggere',
          `«${it.file.name}» è in un formato di Office o di OpenOffice più vecchio: aprilo con il suo programma e salvalo come .docx, .xlsx, .pptx o PDF (File › Salva con nome), poi aprilo qui.`,
          [lavora, orig],
        ),
      );
      return;
    }
    box.replaceChildren(
      scheda(
        'file',
        it.vuoto ? 'Il file è vuoto' : 'Nessuna anteprima per questo tipo di file',
        it.vuoto
          ? `«${it.file.name}» non contiene dati (0 byte).`
          : `«${it.file.name}» (${fmtSize(it.file.size)}) non è un documento, un’immagine o un archivio che file360 sa mostrare. Puoi comunque metterlo in uno ZIP, proteggerlo con una password o mandarlo al telefono.`,
        [lavora, orig],
      ),
    );
  }
  function chiudiVista() {
    if (!V) return;
    V.io?.disconnect();
    V.ro?.disconnect();
    V.sc && removeEventListener('scroll', V.sc, true);
    if (V.doc) {
      const d = V.doc;
      V.doc = null;
      try {
        d.destroy();
      } catch {}
    }
    V.pdfDi = null;
    V.pg = null;
    V.scala = 0;
    V.pn = '';
  }
  function salvaPos() {
    if (!V || !V.pg || !V.it) return;
    const P = V.pg[V.cor || 0];
    if (!P) return;
    const r = P.el.getBoundingClientRect();
    V.it.pos = { n: P.n, f: r.height ? Math.max(0, Math.min(1, -r.top / r.height)) : 0, zoom };
  }

  /* —— PDF: pagine disegnate quando servono, testo selezionabile, zoom —— */
  async function vistaPdf(it, pw) {
    chiudiVista();
    const g = gen,
      box = V.box;
    V.pdfDi = it;
    box.replaceChildren(h('div', { class: 'av-stato', role: 'status' }, h('span', { class: 'av-spin', 'aria-hidden': 'true' }), h('p', {}, 'Apro il PDF…')));
    let doc;
    try {
      doc = await pdfDocument({ data: it.pdf.slice(), isEvalSupported: false, password: pw ?? it.pw }).promise;
    } catch (e) {
      if (g !== gen) return;
      if (e && e.name === 'PasswordException') {
        password(it, e.code === 2);
        return;
      }
      it.err = new Error(
        `Il PDF non si apre: ${e && e.name === 'InvalidPDFException' ? 'il file è danneggiato o non è un PDF valido' : (e && e.message) || e}.`,
      );
      stato(it, 'errore');
      return;
    }
    if (g !== gen || V?.it !== it) {
      try {
        doc.destroy();
      } catch {}
      return;
    }
    if (pw != null) it.pw = pw;
    V.doc = doc;
    it.pagine = doc.numPages;
    const p1 = await doc.getPage(1);
    if (g !== gen) return;
    const v1 = p1.getViewport({ scale: 1 });
    V.base = { w: v1.width, h: v1.height };
    const wrap = h('div', { class: 'av-pages' });
    V.pg = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const el = h('div', { class: 'av-pg', role: 'region', 'aria-label': `Pagina ${n} di ${doc.numPages}`, dataset: { n } });
      V.pg.push({ el, n, w: v1.width, h: v1.height, st: 0, txt: 0, cv: null });
      wrap.append(el);
    }
    box.replaceChildren(wrap);
    V.wrap = wrap;
    V.cor = 0;
    V.coda = [];
    V.attivi = 0;
    V.vis = new Set();
    if (it.pos?.zoom) zoom = it.pos.zoom;
    adatta();
    aggiornaBarra();
    V.io = new IntersectionObserver(
      es => {
        for (const e of es) {
          const P = V.pg[+e.target.dataset.n - 1];
          if (!P) continue;
          if (e.isIntersecting) {
            V.vis.add(P);
            if (P.st !== 2) metti(P);
          } else {
            V.vis.delete(P);
            if (P.cv && doc.numPages > 24 && Math.abs(P.n - 1 - V.cor) > 6) {
              P.cv.remove();
              P.cv = null;
              P.st = 0;
            }
          }
        }
      },
      { root: radice(box), rootMargin: '1200px 0px' },
    );
    V.pg.forEach(P => V.io.observe(P.el));
    // la pagina che stai leggendo (al centro dello schermo): indicatore e posizione da ritrovare tornando qui
    let rq = 0;
    V.sc = () => {
      if (rq) return;
      rq = requestAnimationFrame(() => {
        rq = 0;
        segui();
      });
    };
    addEventListener('scroll', V.sc, true);
    V.ro = new ResizeObserver(() => {
      if (zoom === 1 && V?.pg && Math.abs(V.box.clientWidth - (V.bw || 0)) > 8) rifai();
    });
    V.ro.observe(box);
    if (it.pos)
      requestAnimationFrame(() => {
        const P = V?.pg?.[it.pos.n - 1];
        if (!P) return;
        P.el.scrollIntoView({ block: 'start' });
        scrollaDi(P.el, it.pos.f * P.el.offsetHeight - 8);
      });
    segui();
    consigli(it);
    testoTutto(g);
  }
  function scrollaDi(el, dy) {
    const sc = scroller(el);
    if (sc) sc.scrollTop += dy;
  }
  // il contenitore che scorre davvero (sul computer il riquadro principale, sul telefono la pagina): l'anticipo del disegno
  // (rootMargin) vale solo rispetto a lui
  function radice(el) {
    const s = scroller(el);
    return s && s !== document.scrollingElement && s !== document.body ? s : null;
  }
  function scroller(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement;
  }
  function segui() {
    if (!V?.pg) return;
    const mid = innerHeight / 2;
    let best = V.cor || 0;
    for (const P of V.vis) {
      const r = P.el.getBoundingClientRect();
      if (r.top <= mid && r.bottom >= mid) {
        best = P.n - 1;
        break;
      }
    }
    if (!V.vis.size) best = 0;
    V.cor = best;
    const t = `Pagina ${best + 1} di ${V.pg.length}`;
    const vis = V.pg.length > 1 ? ' · ' + t : '';
    if (vis !== V.pn) {
      V.pn = vis;
      const el = barra?.querySelector('.av-pn');
      if (el) el.textContent = vis;
    }
  }
  function adatta() {
    if (!V?.pg) return;
    const w = Math.max(200, V.box.clientWidth - (innerWidth < 640 ? 16 : 48));
    V.bw = V.box.clientWidth;
    const fit = Math.min(w / V.base.w, 1.5);
    V.scala = Math.max(0.2, Math.min(6, fit * zoom));
    const s = V.scala;
    for (const P of V.pg) {
      P.el.style.width = Math.round(P.w * s) + 'px';
      P.el.style.height = Math.round(P.h * s) + 'px';
      P.el.style.setProperty('--scale-factor', s);
      if (P.st === 2) P.st = 3;
    }
    const zl = barra?.querySelector('.av-zl');
    if (zl) zl.textContent = percento();
  }
  // nuovo ingrandimento: le pagine cambiano misura subito (il disegno di prima si allarga), poi si ridisegnano nitide
  let rifT = 0;
  function rifai() {
    if (!V?.pg) return;
    const P0 = V.pg[V.cor || 0],
      r0 = P0?.el.getBoundingClientRect(),
      f0 = r0 && r0.height ? -r0.top / r0.height : 0;
    adatta();
    if (P0) {
      const r1 = P0.el.getBoundingClientRect();
      scrollaDi(P0.el, r1.top + f0 * r1.height - (r0.top + f0 * r0.height));
    }
    clearTimeout(rifT);
    rifT = setTimeout(() => {
      if (!V?.pg) return;
      V.coda = [];
      [...V.vis].sort((a, b) => Math.abs(a.n - 1 - V.cor) - Math.abs(b.n - 1 - V.cor)).forEach(metti);
    }, 140);
  }
  function setZoom(z) {
    zoom = z;
    if (V?.it?.foto) {
      vistaFoto(V.it);
      aggiornaBarra();
      return;
    }
    rifai();
  }
  function passoZoom(d) {
    const i = ZOOMS.findIndex(z => z >= zoom - 1e-6);
    const k = Math.max(0, Math.min(ZOOMS.length - 1, (ZOOMS[i] === zoom ? i : d > 0 ? i - 1 : i) + d));
    setZoom(ZOOMS[k]);
  }
  function metti(P) {
    if (P.st === 1 || V.coda.includes(P)) return;
    V.coda.push(P);
    pompa();
  }
  function pompa() {
    while (V && V.attivi < 2 && V.coda.length) {
      V.coda.sort((a, b) => Math.abs(a.n - 1 - V.cor) - Math.abs(b.n - 1 - V.cor));
      const P = V.coda.shift();
      if (!V.vis.has(P)) continue;
      V.attivi++;
      const v = V;
      disegna(P)
        .catch(e => {
          if (e?.name !== 'RenderingCancelledException') console.warn(e);
        })
        .finally(() => {
          v.attivi--;
          if (V === v) pompa();
        });
    }
  }
  async function disegna(P) {
    const g = gen,
      doc = V.doc,
      s = V.scala;
    if (!doc) return;
    P.st = 1;
    const page = await doc.getPage(P.n);
    if (g !== gen || V.doc !== doc) return;
    const v1 = page.getViewport({ scale: 1 });
    // pagina di misura diversa dalla prima: si corregge; se sta sopra quella che leggi, il testo sotto gli occhi non si sposta
    if (Math.abs(v1.width - P.w) > 0.5 || Math.abs(v1.height - P.h) > 0.5) {
      const sopra = P.el.getBoundingClientRect().bottom < 80,
        h0 = P.el.offsetHeight;
      P.w = v1.width;
      P.h = v1.height;
      P.el.style.width = Math.round(P.w * V.scala) + 'px';
      P.el.style.height = Math.round(P.h * V.scala) + 'px';
      if (sopra) scrollaDi(P.el, P.el.offsetHeight - h0);
    }
    // nitida anche con l'ingrandimento dell'interfaccia (la pagina sullo schermo è più grande della sua misura CSS)
    const ui = P.el.offsetWidth ? P.el.getBoundingClientRect().width / P.el.offsetWidth : 1;
    let k = s * ui * Math.min(devicePixelRatio || 1, 2);
    if (v1.width * v1.height * k * k > 14e6) k = Math.sqrt(14e6 / (v1.width * v1.height));
    const vp = page.getViewport({ scale: k });
    const cv = h('canvas', { class: 'av-cv', width: Math.ceil(vp.width), height: Math.ceil(vp.height), 'aria-hidden': 'true' });
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    if (g !== gen || V.doc !== doc) return;
    if (P.cv) P.cv.replaceWith(cv);
    else P.el.prepend(cv);
    P.cv = cv;
    P.st = s === V.scala ? 2 : 3;
    if (P.st === 3 && V.vis.has(P)) metti(P);
    if (!P.txt) testo(P, page).catch(() => {});
  }
  async function testo(P, page) {
    await librerie('pdfjs');
    if (P.txt) return;
    P.txt = 1;
    const doc = V.doc;
    page ||= await doc.getPage(P.n);
    const tc = await page.getTextContent();
    if (!V || V.doc !== doc) return;
    if (!tc.items.length) return;
    const div = h('div', { class: 'textLayer' });
    P.el.append(div);
    await pdfjsLib.renderTextLayer({ textContentSource: tc, container: div, viewport: page.getViewport({ scale: V.scala }), textDivs: [] }).promise;
    div.append(h('div', { class: 'endOfContent' }));
  }
  // il testo di tutte le pagine (anche quelle non ancora disegnate): Ctrl F del browser trova le parole in tutto il documento
  async function testoTutto(g) {
    await new Promise(r => setTimeout(r, 600));
    for (let i = 0; V?.pg && g === gen && i < V.pg.length && i < 800; i++) {
      const P = V.pg[i];
      if (P.txt) continue;
      try {
        await testo(P);
      } catch {}
      if (i % 4 === 3) await new Promise(r => (window.requestIdleCallback || setTimeout)(r, { timeout: 200 }));
    }
  }
  function password(it, sbagliata) {
    const inp = h('input', { type: 'password', class: 'input', autocomplete: 'off', 'aria-label': 'Password del PDF' });
    const vai = () => {
      if (!inp.value) {
        inp.focus();
        return;
      }
      vistaPdf(it, inp.value);
    };
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') vai();
    });
    V.box.replaceChildren(
      scheda(
        'key',
        'PDF protetto da password',
        sbagliata ? 'La password non è corretta: riprova.' : 'Scrivi la password per vederlo. Resta su questo dispositivo.',
        [inp, h('button', { type: 'button', class: 'btn sm primary', onclick: vai }, 'Apri')],
      ),
    );
    requestAnimationFrame(() => inp.focus());
  }

  /* —— immagini —— */
  function vistaFoto(it) {
    const box = V.box,
      w = Math.max(200, box.clientWidth - (innerWidth < 640 ? 16 : 48));
    const imgs = it.foto.map((x, i) => {
      const im = h('img', { src: x.url, alt: it.foto.length > 1 ? `${it.file.name}, pagina ${i + 1}` : it.file.name, decoding: 'async', draggable: 'false' });
      const fit = () => {
        const nw = im.naturalWidth || 800;
        im.style.width = Math.round(Math.min(nw, w) * zoom) + 'px';
        if (!V.scala || i === 0) {
          V.scala = ((Math.min(nw, w) * zoom) / nw) * (96 / 72);
          const zl = barra?.querySelector('.av-zl');
          if (zl) zl.textContent = percento();
        }
      };
      if (im.complete && im.naturalWidth) fit();
      else im.addEventListener('load', fit, { once: true });
      im.addEventListener(
        'error',
        () => {
          im.replaceWith(scheda('alert', 'Immagine non leggibile', 'Il file è danneggiato o in un formato che questo browser non sa mostrare.'));
        },
        { once: true },
      );
      return im;
    });
    box.replaceChildren(h('div', { class: 'av-foto' }, imgs));
  }
  /* —— ZIP: l'elenco, e ogni file si apre qui accanto —— */
  function vistaZip(it) {
    const voci = it.voci,
      max = 2000;
    const apriVoce = async v => {
      if (!it.jz) {
        toast('Questo archivio si apre con «ZIP: crea, dividi, estrai».');
        return;
      }
      try {
        const data = await it.jz.files[v.nome].async('uint8array');
        mostra([fileDi(data, v.nome.split('/').pop(), '')], { aggiungi: true });
      } catch (e) {
        toast(
          /encrypt/i.test(e.message)
            ? 'Il file nell’archivio è protetto da password: aprilo con «ZIP: crea, dividi, estrai».'
            : 'Non riesco a estrarre il file: ' + e.message,
          'error',
        );
      }
    };
    V.box.replaceChildren(
      h(
        'div',
        { class: 'av-zip' },
        voci.length
          ? h(
              'ul',
              { class: 'av-zl-l' },
              voci
                .slice(0, max)
                .map(v =>
                  h(
                    'li',
                    {},
                    h(
                      'button',
                      { type: 'button', class: 'av-zv', onclick: () => apriVoce(v), title: 'Apri ' + v.nome },
                      h(
                        'i',
                        { class: 'wb-ext', style: { background: '#6F727C' }, 'aria-hidden': 'true' },
                        (v.nome.match(/\.([a-z0-9]{1,4})$/i)?.[1] || '·').toUpperCase(),
                      ),
                      h(
                        'span',
                        { class: 'av-zn' },
                        h('b', {}, v.nome.split('/').pop()),
                        v.nome.includes('/') ? h('span', { class: 'muted small' }, v.nome.slice(0, v.nome.lastIndexOf('/'))) : null,
                      ),
                      v.size != null ? h('span', { class: 'muted small' }, fmtSize(v.size)) : null,
                    ),
                  ),
                ),
            )
          : h('p', { class: 'muted' }, 'L’archivio è vuoto o non si riesce a leggere.'),
        voci.length > max
          ? h('p', { class: 'muted small' }, `E altri ${(voci.length - max).toLocaleString('it-IT')} file: li trovi tutti in «ZIP: crea, dividi, estrai».`)
          : null,
      ),
    );
  }

  return {
    _stampa: stampa,
    mostra,
    ha: () => items.length > 0,
    pagina,
    // per le prove
    _stato: () => ({
      items: items.map(x => ({
        nome: x.file.name,
        tipo: x.tipo,
        stato: x.stato,
        pdf: !!x.pdf,
        conv: x.conv,
        pagine: x.pagine,
        firma: !!x.firma,
        voci: x.voci?.length ?? null,
      })),
      cur,
      lato,
      scala: V?.scala || 0,
    }),
  };
})();
