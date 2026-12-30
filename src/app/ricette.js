import { Store } from './archivio.js';
import { Stato, carica, fmtSize, iconBtn, isImage, isPdf, modal, pdfSafe, plural, showResult, stripExt, toast } from './avvio.js';
import { Errors, codedError } from './errori.js';
import { CAN_PICK_DIR, IMG_ACCEPT, IS_ARTIFACT, IS_IOS, IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, PDFLib, StandardFonts, degrees, forge, librerie, rgb } from './librerie.js';
import { filesFromDrop, onLeave } from './navigazione.js';
import { Cloud } from './ricette-cloud-attivita.js';
import { AutoName, embedImageFile } from './risultato.js';
import { TOOLS } from './strumenti-elenco.js';
import STILE_DEL_MODULO from '../stile/moduli/app-ricette.css';
aggiungiStile(STILE_DEL_MODULO, 'app-ricette');
/* file360 · Ricette: elenco, editor, esecuzione dei passaggi e firma PAdES (arrivano quando servono; nel nucleo resta la facciata Ricette) */
/* ---------- firma digitale PAdES con certificato .p12 / .pfx (tutto nel browser) ---------- */
const PadesSign = (() => {
  const toBin = u => {
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return s;
  };
  const SIG_LEN = 24576; // spazio per la firma (byte): certificato, catena e attributi
  async function loadP12(bytes, password) {
    await librerie('forge');
    let p12 = null,
      err = null;
    const asn1 = forge.asn1.fromDer(toBin(bytes), { strict: false });
    for (const pw of [password, password === '' ? null : undefined].filter(x => x !== undefined)) {
      try {
        p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, pw);
        break;
      } catch (e) {
        err = e;
      }
    }
    if (!p12)
      throw codedError(
        /mac|password|invalid/i.test(err?.message || '')
          ? 'Password del certificato non corretta.'
          : 'Il file del certificato non è leggibile (serve un .p12 o .pfx).',
        'CERT',
      );
    const keys = [],
      certs = [];
    for (const sc of p12.safeContents)
      for (const bag of sc.safeBags) {
        if (bag.key) keys.push(bag.key);
        if (bag.cert) certs.push(bag.cert);
      }
    if (!keys.length) throw new Error('Nel certificato non c’è la chiave privata: serve il file .p12/.pfx completo.');
    const key = keys[0],
      cert = certs.find(c => c.publicKey?.n && c.publicKey.n.equals(key.n)) || certs[0];
    if (!cert) throw new Error('Nel file non c’è il certificato del firmatario.');
    const cn = cert.subject.getField('CN')?.value || cert.subject.attributes.map(a => a.value).join(', ');
    const now = new Date();
    return { key, cert, chain: certs.filter(c => c !== cert), name: cn, expired: cert.validity.notAfter < now, notAfter: cert.validity.notAfter };
  }
  async function sign(bytes, cred, { reason = 'Firma del documento', location = '', visible = false } = {}) {
    await librerie('pdflib');
    await librerie('forge');
    const { PDFName, PDFString, PDFHexString, PDFNumber, PDFArray } = PDFLib;
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    const ctx = pdf.context,
      pages = pdf.getPages(),
      page = pages[pages.length - 1];
    if (visible) {
      const font = await pdf.embedFont(StandardFonts.Helvetica),
        { width } = page.getSize();
      const lines = [`Firmato digitalmente da ${cred.name}`, `il ${new Date().toLocaleString('it-IT')}`];
      const w = Math.max(...lines.map(l => font.widthOfTextAtSize(pdfSafe(font, l), 7.5))) + 12;
      page.drawRectangle({
        x: width - w - 24,
        y: 20,
        width: w,
        height: 26,
        borderColor: rgb(0.2, 0.3, 0.55),
        borderWidth: 0.6,
        color: rgb(1, 1, 1),
        opacity: 0.92,
      });
      lines.forEach((l, i) => page.drawText(pdfSafe(font, l), { x: width - w - 18, y: 37 - i * 10, size: 7.5, font, color: rgb(0.15, 0.22, 0.45) }));
    }
    const br = PDFArray.withContext(ctx);
    br.push(PDFNumber.of(0));
    for (let i = 0; i < 3; i++) br.push(PDFName.of('**********'));
    const sig = ctx.obj({
      Type: 'Sig',
      Filter: 'Adobe.PPKLite',
      SubFilter: 'adbe.pkcs7.detached',
      ByteRange: br,
      Contents: PDFHexString.of('0'.repeat(SIG_LEN * 2)),
      Reason: PDFString.of(reason),
      M: PDFString.fromDate(new Date()),
      Name: PDFString.of(cred.name),
      ...(location ? { Location: PDFString.of(location) } : {}),
    });
    const sigRef = ctx.register(sig);
    const form = pdf.getForm();
    const n = form.getFields().filter(f => f.constructor.name === 'PDFSignature').length + 1;
    const widget = ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', Rect: [0, 0, 0, 0], V: sigRef, T: PDFString.of(`Firma${n}`), F: 132, P: page.ref });
    const wRef = ctx.register(widget);
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (annots instanceof PDFArray) annots.push(wRef);
    else page.node.set(PDFName.of('Annots'), ctx.obj([wRef]));
    const af = form.acroForm.dict;
    let fields = af.lookup(PDFName.of('Fields'));
    if (!(fields instanceof PDFArray)) {
      fields = ctx.obj([]);
      af.set(PDFName.of('Fields'), fields);
    }
    fields.push(wRef);
    af.set(PDFName.of('SigFlags'), PDFNumber.of(3));
    const out = await pdf.save({ useObjectStreams: false, updateFieldAppearances: false });
    // posizione dello spazio per la firma e intervalli firmati (ByteRange)
    const s = new TextDecoder('latin1').decode(out);
    const ph = '<' + '0'.repeat(SIG_LEN * 2) + '>',
      c0 = s.indexOf(ph);
    const brm = /\/ByteRange\s*\[\s*0\s+\/\*{10}\s+\/\*{10}\s+\/\*{10}\s*\]/.exec(s);
    if (c0 < 0 || !brm) throw new Error('Firma: struttura del PDF inattesa.');
    const c1 = c0 + ph.length,
      range = [0, c0, c1, out.length - c1];
    let brs = `/ByteRange [${range.join(' ')}]`;
    if (brs.length > brm[0].length) throw new Error('Firma: documento troppo grande.');
    brs = brs.padEnd(brm[0].length, ' ');
    out.set(new TextEncoder().encode(brs), brm.index);
    const data = new Uint8Array(range[1] + range[3]);
    data.set(out.subarray(0, c0), 0);
    data.set(out.subarray(c1), c0);
    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(toBin(data));
    p7.addCertificate(cred.cert);
    cred.chain.forEach(c => p7.addCertificate(c));
    p7.addSigner({
      key: cred.key,
      certificate: cred.cert,
      digestAlgorithm: forge.pki.oids.sha256,
      authenticatedAttributes: [
        { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
        { type: forge.pki.oids.messageDigest },
        { type: forge.pki.oids.signingTime, value: new Date() },
      ],
    });
    p7.sign({ detached: true });
    const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
    let hex = '';
    for (let i = 0; i < der.length; i++) hex += der.charCodeAt(i).toString(16).padStart(2, '0');
    if (hex.length > SIG_LEN * 2) throw new Error('Firma: certificato troppo grande.');
    out.set(new TextEncoder().encode(hex), c0 + 1);
    return out;
  }
  return { loadP12, sign };
})();

export const RicetteCorpo = (() => {
  const K = 'officina.ricette2',
    KOLD = 'officina.ricette';
  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(K)) || null;
    } catch {
      return null;
    }
  };
  const store = a => {
    try {
      localStorage.setItem(K, JSON.stringify(a));
    } catch (e) {
      Errors.show(e);
    }
    changed();
  };
  const listeners = new Set();
  const changed = () =>
    listeners.forEach(f => {
      try {
        f();
      } catch {}
    });
  const newId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  /* —— i passaggi possibili —— */
  const BOLLO = 'Imposta di bollo assolta in modo virtuale ai sensi del D.M. 17 giugno 2014 - euro 2,00';
  const S = {
    compress: {
      label: 'Comprimi',
      icon: 'compress',
      group: 'Peso e formato',
      def: { mode: 'media', mb: 5 },
      desc: p => (p.mode === 'target' ? `sotto ${p.mb} MB` : { leggera: 'leggera, qualità alta', media: 'media', forte: 'forte, file piccolissimi' }[p.mode]),
    },
    merge: {
      label: 'Unisci in un solo PDF',
      icon: 'merge',
      group: 'Pagine',
      many: true,
      def: { order: 'nome', name: '{ricetta} {data}' },
      desc: p => `in ordine ${p.order === 'nome' ? 'di nome' : 'di caricamento'} · «${p.name}»`,
    },
    stamp: {
      label: 'Timbro o dicitura (marca da bollo)',
      icon: 'seal',
      group: 'Aggiungi',
      def: { text: BOLLO, pos: 'tr', pages: 'first', size: 8, box: true },
      desc: p => `«${p.text.slice(0, 40)}${p.text.length > 40 ? '…' : ''}» · ${POS[p.pos]} · ${PG[p.pages]}`,
    },
    numbers: {
      label: 'Numeri di pagina',
      icon: 'hash',
      group: 'Aggiungi',
      def: { format: 'Pagina {n} di {N}', pos: 'bc', size: 9 },
      desc: p => `«${p.format}» · ${POS[p.pos]}`,
    },
    watermark: { label: 'Filigrana', icon: 'type', group: 'Aggiungi', def: { text: 'COPIA', opacity: 15 }, desc: p => `«${p.text}» al ${p.opacity}%` },
    orient: { label: 'Raddrizza le pagine', icon: 'rotate', group: 'Pagine', def: {}, desc: () => 'capovolte o di lato' },
    a4: { label: 'Tutte le pagine in A4', icon: 'layout', group: 'Pagine', def: {}, desc: () => 'formati diversi portati in A4' },
    ocr: { label: 'Rendi ricercabile (OCR)', icon: 'ocr', group: 'Peso e formato', def: {}, desc: () => 'solo le pagine senza testo' },
    pdfa: { label: 'Converti in PDF/A', icon: 'pdfa', group: 'Peso e formato', def: { part: 1 }, desc: p => `PDF/A-${p.part}b` },
    flatten: { label: 'Blocca i campi compilati', icon: 'form', group: 'Sicurezza', def: {}, desc: () => 'i valori diventano parte della pagina' },
    clean: { label: 'Togli i metadati', icon: 'eraser', group: 'Sicurezza', def: {}, desc: () => 'autore, programmi, dati nascosti' },
    protect: { label: 'Proteggi con password', icon: 'key', group: 'Sicurezza', def: {}, desc: () => 'la password si chiede a ogni esecuzione' },
    name: { label: 'Rinomina', icon: 'type', group: 'Nome', def: { pattern: '{nome}' }, desc: p => `«${p.pattern}»` },
  };
  const POS = {
    tl: 'in alto a sinistra',
    tc: 'in alto al centro',
    tr: 'in alto a destra',
    bl: 'in basso a sinistra',
    bc: 'in basso al centro',
    br: 'in basso a destra',
  };
  const PG = { first: 'prima pagina', last: 'ultima pagina', all: 'tutte le pagine' };
  const TEMPLATES = [
    {
      name: 'Chiusura mensile fatture',
      steps: [
        { id: 'compress', p: { mode: 'media' } },
        { id: 'merge', p: { order: 'nome', name: 'Fatture {mese}' } },
        { id: 'stamp', p: { text: BOLLO, pos: 'tr', pages: 'first', size: 8, box: true } },
      ],
    },
    {
      name: 'Pronto per PEC',
      steps: [
        { id: 'orient', p: {} },
        { id: 'ocr', p: {} },
        { id: 'pdfa', p: { part: 1 } },
      ],
    },
    {
      name: 'Archivio ricercabile',
      steps: [
        { id: 'orient', p: {} },
        { id: 'ocr', p: {} },
        { id: 'pdfa', p: { part: 2 } },
        { id: 'name', p: { pattern: '{contenuto}' } },
      ],
    },
    {
      name: 'Invio riservato',
      steps: [
        { id: 'flatten', p: {} },
        { id: 'clean', p: {} },
        { id: 'protect', p: {} },
      ],
    },
  ];
  // la prima volta: le ricette create con «Prepara il file» passano qui
  function list() {
    let a = load();
    if (!a) {
      a = [];
      try {
        for (const r of JSON.parse(localStorage.getItem(KOLD)) || [])
          a.push({
            id: r.id || newId(),
            name: r.name,
            at: r.at || Date.now(),
            steps: (r.steps || []).filter(id => S[id]).map(id => ({ id, p: id === 'compress' ? { mode: 'target', mb: r.mb || 5 } : { ...S[id].def } })),
          });
      } catch {}
      try {
        localStorage.setItem(K, JSON.stringify(a));
      } catch {}
    }
    // (passaggi non più disponibili, es. la firma digitale: si tralasciano)
    return a.map(r => ({ ...r, steps: (r.steps || []).filter(x => S[x.id]) }));
  }
  const get = id => list().find(r => r.id === id);
  function save(r) {
    const a = list().filter(x => x.id !== r.id);
    const rec = { ...r, id: r.id || newId(), at: r.at || Date.now(), upd: Date.now() };
    a.unshift(rec);
    store(a.slice(0, 60));
    return rec;
  }
  function remove(id) {
    store(list().filter(r => r.id !== id));
    for (const k of ['dir:', 'ricetta:']) Store.del('ripresa', k + id).catch(() => {});
  }
  // una ricetta fatta dai passaggi di un documento (altri-file.js): le scelte sono con lei, qui solo i nomi
  const Salvate = () => carica('Salvate').then(m => m.Salvate);
  const stepsText = r => r.fatti?.map(p => p.label).join(' → ') || r.steps.map(s => S[s.id]?.label || s.id).join(' → ');

  /* —— esecuzione —— */
  const pad = n => String(n).padStart(2, '0');
  function fill(pattern, { nome = '', ricetta = '', n = 1, contenuto = '' } = {}) {
    const d = new Date(),
      mesi = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
    const pm = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    return (
      String(pattern || '{nome}')
        .replace(/\{nome\}/g, nome)
        .replace(/\{ricetta\}/g, ricetta)
        .replace(/\{data\}/g, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)
        .replace(/\{mese\}/g, `${mesi[pm.getMonth()]} ${pm.getFullYear()}`)
        .replace(/\{anno\}/g, String(d.getFullYear()))
        .replace(/\{n\}/g, String(n))
        .replace(/\{contenuto\}/g, contenuto || nome)
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, ' ')
        .trim() || 'documento'
    );
  }
  async function toPdf(f) {
    await librerie('pdflib');
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (isPdf(f) && !isImage(f)) {
      if (bytes[0] === 0x30 || !new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) {
        const { FirmaKit } = await carica('FirmaKit'),
          r = await FirmaKit.open(bytes, f.name);
        if (r.signed && r.type.ext === 'pdf') return { name: stripExt(r.name), bytes: r.content };
      }
      return { name: stripExt(f.name), bytes };
    }
    const pdf = await PDFDocument.create(),
      img = await embedImageFile(pdf, f);
    const pg = pdf.addPage([img.width * 0.75, img.height * 0.75]);
    pg.drawImage(img, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() });
    return { name: stripExt(f.name), bytes: await pdf.save() };
  }
  async function drawOnPages(bytes, which, fn) {
    await librerie('pdflib');
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const pages = pdf.getPages(),
      N = pages.length,
      font = await pdf.embedFont(StandardFonts.Helvetica);
    const idx = which === 'first' ? [0] : which === 'last' ? [N - 1] : pages.map((_, i) => i);
    for (const i of idx) {
      const pg = pages[i],
        rot = ((pg.getRotation().angle % 360) + 360) % 360,
        { width, height } = pg.getSize();
      // in coordinate della pagina come si vede (anche se è ruotata)
      const W = rot % 180 ? height : width,
        H = rot % 180 ? width : height;
      const at = (x, y) => (rot === 90 ? [y, width - x] : rot === 180 ? [width - x, height - y] : rot === 270 ? [height - y, x] : [x, y]);
      fn({ pg, font, W, H, at, rot, n: i + 1, N });
    }
    return pdf.save({ useObjectStreams: true });
  }
  function place(pos, W, H, w, h, m = 24) {
    const x = pos[1] === 'l' ? m : pos[1] === 'c' ? (W - w) / 2 : W - w - m;
    const y = pos[0] === 't' ? H - m - h : m;
    return [x, y];
  }
  const textAt = (ctx, s, x, y, size, opts = {}) => {
    const [px, py] = ctx.at(x, y);
    ctx.pg.drawText(s, {
      x: px,
      y: py,
      size,
      font: ctx.font,
      rotate: degrees(ctx.rot),
      color: opts.color || rgb(0.12, 0.13, 0.16),
      opacity: opts.opacity ?? 1,
    });
  };
  async function stamp(bytes, p) {
    return drawOnPages(bytes, p.pages, ctx => {
      const size = +p.size || 8,
        lines = String(p.text || '')
          .split('\n')
          .map(l => pdfSafe(ctx.font, l.trim()))
          .filter(Boolean);
      const lh = size * 1.25,
        w = Math.min(ctx.W - 48, Math.max(...lines.map(l => ctx.font.widthOfTextAtSize(l, size)))) + (p.box ? 14 : 0),
        hh = lines.length * lh + (p.box ? 10 : 0);
      const [x, y] = place(p.pos, ctx.W, ctx.H, w, hh);
      if (p.box) {
        const [rx, ry] = ctx.at(x, y);
        ctx.pg.drawRectangle({
          x: rx,
          y: ry,
          width: w,
          height: hh,
          rotate: degrees(ctx.rot),
          borderColor: rgb(0.25, 0.27, 0.32),
          borderWidth: 0.7,
          color: rgb(1, 1, 1),
          opacity: 0.9,
        });
      }
      lines.forEach((l, i) => textAt(ctx, l, x + (p.box ? 7 : 0), y + hh - (p.box ? 5 : 0) - (i + 1) * lh + size * 0.25, size));
    });
  }
  async function numbers(bytes, p) {
    return drawOnPages(bytes, 'all', ctx => {
      const s = pdfSafe(
          ctx.font,
          String(p.format || '{n}')
            .replace(/\{n\}/g, ctx.n)
            .replace(/\{N\}/g, ctx.N),
        ),
        size = +p.size || 9,
        w = ctx.font.widthOfTextAtSize(s, size);
      const [x, y] = place(p.pos, ctx.W, ctx.H, w, size, 18);
      textAt(ctx, s, x, y, size, { color: rgb(0.25, 0.25, 0.28) });
    });
  }
  async function watermark(bytes, p) {
    return drawOnPages(bytes, 'all', ctx => {
      const s = pdfSafe(ctx.font, p.text || 'COPIA'),
        size = Math.min(ctx.W, ctx.H) / Math.max(4, s.length * 0.62),
        w = ctx.font.widthOfTextAtSize(s, size);
      const a = Math.atan2(ctx.H, ctx.W),
        cx = ctx.W / 2 - (Math.cos(a) * w) / 2 + (Math.sin(a) * size) / 3,
        cy = ctx.H / 2 - (Math.sin(a) * w) / 2 - (Math.cos(a) * size) / 3;
      const [px, py] = ctx.at(cx, cy);
      ctx.pg.drawText(s, {
        x: px,
        y: py,
        size,
        font: ctx.font,
        rotate: degrees(ctx.rot + (a * 180) / Math.PI),
        color: rgb(0.55, 0.1, 0.1),
        opacity: (+p.opacity || 15) / 100,
      });
    });
  }
  async function merge(docs, p, r) {
    await librerie('pdflib');
    const list = p.order === 'nome' ? [...docs].sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true })) : docs;
    const out = await PDFDocument.create();
    for (const d of list) {
      Busy.check();
      const src = await PDFDocument.load(d.bytes, { ignoreEncryption: true, updateMetadata: false });
      (await out.copyPages(src, src.getPageIndices())).forEach(pg => out.addPage(pg));
    }
    return [
      {
        name: fill(p.name || '{ricetta} {data}', { ricetta: r.name, nome: list[0]?.name }),
        bytes: await out.save({ useObjectStreams: true }),
        did: [`${plural(list.length, 'file unito', 'file uniti')}`],
      },
    ];
  }
  // esegue la ricetta sui file: ogni passaggio su ogni documento (l'unione li riduce a uno)
  async function run(r, files, ctx = {}) {
    let docs = [];
    for (const [i, f] of files.entries()) {
      Busy.set(0, `Lettura di ${f.name}`);
      try {
        docs.push({ ...(await toPdf(f)), did: [] });
      } catch (e) {
        ctx.notes?.push(`${f.name}: ${Errors.explain(e).text}`);
      }
    }
    if (!docs.length) throw codedError('Nessun file utilizzabile: servono PDF o immagini.', 'FORMAT');
    const { Pipeline, PdfCrypt, makeOcrWorker } = await carica('Pipeline', 'PdfCrypt', 'makeOcrWorker'); // motori fuori dal nucleo
    let worker = null;
    const getWorker = async () => (worker ||= await makeOcrWorker(new Set(['ita']), 300));
    try {
      const steps = r.steps.filter(s => S[s.id]);
      for (const [k, s] of steps.entries()) {
        const p = { ...S[s.id].def, ...(s.p || {}) };
        if (s.id === 'merge') {
          Busy.set(k / steps.length, S.merge.label);
          const prev = docs.flatMap(x => x.did).filter((v, i, a) => a.indexOf(v) === i);
          docs = (await merge(docs, p, r)).map(d => ({ ...d, did: [...prev, ...d.did] }));
          continue;
        }
        for (const [i, d] of docs.entries()) {
          Busy.check();
          const frac = x => Busy.set((k + (i + (x || 0)) / docs.length) / steps.length, `${d.name} · ${S[s.id].label}`);
          frac(0);
          let b = d.bytes;
          if (s.id === 'compress') {
            const before = b.length;
            if (p.mode === 'target') b = (await Pipeline.compressTo(b, (+p.mb || 5) * 1048576, frac)).bytes;
            else {
              const lv = Pipeline.LEVELS[{ leggera: 0, media: 2, forte: 4 }[p.mode] ?? 2];
              const res = await Pipeline.shrinkImages(b, lv, frac);
              if (res.bytes.length < b.length) b = res.bytes;
            }
            d.did.push(b.length < before ? `da ${fmtSize(before)} a ${fmtSize(b.length)}` : 'peso già minimo');
          } else if (s.id === 'stamp') {
            b = await stamp(b, p);
            d.did.push('dicitura aggiunta');
          } else if (s.id === 'numbers') {
            b = await numbers(b, p);
            d.did.push('pagine numerate');
          } else if (s.id === 'watermark') {
            b = await watermark(b, p);
            d.did.push('filigrana');
          } else if (s.id === 'orient') {
            const res = await Pipeline.orient(b, getWorker, frac);
            b = res.bytes;
            if (res.n) d.did.push(`${plural(res.n, 'pagina raddrizzata', 'pagine raddrizzate')}`);
          } else if (s.id === 'a4') {
            const res = await Pipeline.a4(b);
            b = res.bytes;
            if (res.n) d.did.push('pagine in A4');
          } else if (s.id === 'ocr') {
            const res = await Pipeline.ocr(b, d.name + '.pdf', getWorker, frac);
            b = res.bytes;
            if (res.n) d.did.push(`OCR su ${plural(res.n, 'pagina', 'pagine')}`);
          } else if (s.id === 'pdfa') {
            const res = await Pipeline.pdfa(b, d.name + '.pdf', +p.part || 1, frac);
            b = res.bytes;
            d.did.push(`PDF/A-${p.part || 1}b`);
          } else if (s.id === 'flatten') {
            b = await Pipeline.flatten(b);
            d.did.push('campi bloccati');
          } else if (s.id === 'clean') {
            b = await Pipeline.clean(b);
            d.did.push('metadati tolti');
          } else if (s.id === 'protect') {
            if (!ctx.pw) throw new Error('Manca la password per proteggere i file.');
            b = await PdfCrypt.encrypt(b, { userPw: ctx.pw, ownerPw: ctx.pw });
            d.did.push('protetto con password');
          } else if (s.id === 'sign') {
            if (!ctx.cred) throw new Error('Manca il certificato per la firma.');
            b = await PadesSign.sign(b, ctx.cred, { reason: p.reason, visible: !!p.visible });
            d.did.push(`firmato da ${ctx.cred.name}`);
          } else if (s.id === 'name') {
            const cont = /\{contenuto\}/.test(p.pattern) && typeof AutoName !== 'undefined' ? await AutoName.propose(b).catch(() => null) : null;
            d.name = fill(p.pattern, { nome: d.name, ricetta: r.name, n: i + 1, contenuto: cont });
            d.did.push('rinominato');
          }
          d.bytes = b;
        }
      }
    } finally {
      try {
        (await worker)?.terminate?.();
      } catch {}
    }
    // la firma va per ultima: un passaggio dopo la firma la renderebbe non valida
    const iSign = r.steps.findIndex(s => s.id === 'sign');
    if (iSign >= 0 && r.steps.slice(iSign + 1).some(s => !['name'].includes(s.id)))
      ctx.notes?.push('Attenzione: ci sono passaggi dopo la firma, che la rendono non valida. Sposta la firma in fondo.');
    const used = new Set();
    return docs.map(d => {
      let n = AutoName.clean ? AutoName.clean(d.name) : d.name,
        k = 2;
      while (used.has(n.toLowerCase())) n = `${d.name} (${k++})`;
      used.add(n.toLowerCase());
      return { name: n + '.pdf', bytes: d.bytes, info: d.did.join(' · ') || 'nessuna modifica necessaria' };
    });
  }

  /* —— cartelle (File System Access, dove il browser lo permette) —— */
  const canDir = () => typeof window.showDirectoryPicker === 'function' && !IS_ARTIFACT && !IS_IOS;
  const ACCEPT = /\.(pdf|p7m|jpe?g|png|heic|heif|tiff?|webp)$/i;
  async function readDir(dir, depth = 0, base = '') {
    const out = [];
    for await (const [name, hd] of dir.entries()) {
      if (hd.kind === 'file' && ACCEPT.test(name)) out.push(await hd.getFile());
      else if (hd.kind === 'directory' && depth < 1 && !/^(Officina|file360) - /.test(name)) out.push(...(await readDir(hd, depth + 1, base + name + '/')));
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }));
  }
  async function permit(dir) {
    try {
      if ((await dir.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
      return (await dir.requestPermission({ mode: 'readwrite' })) === 'granted';
    } catch {
      return false;
    }
  }
  async function writeOut(dir, sub, outs) {
    const d = await dir.getDirectoryHandle(sub, { create: true });
    for (const o of outs) {
      const fh = await d.getFileHandle(o.name, { create: true });
      const w = await fh.createWritable();
      await w.write(o.bytes);
      await w.close();
    }
    return d.name;
  }
  const savedDir = id => Store.get('ripresa', 'dir:' + id).catch(() => null);
  const keepDir = (id, dir) => Store.put('ripresa', dir, 'dir:' + id).catch(() => {});

  /* —— prima di eseguire: password e certificato (mai salvati) —— */
  function askSecrets(r) {
    const needPw = r.steps.some(s => s.id === 'protect'),
      needCert = r.steps.some(s => s.id === 'sign');
    if (!needPw && !needCert) return Promise.resolve({});
    return new Promise(res => {
      let done = false,
        certFile = null;
      const fin = v => {
        if (done) return;
        done = true;
        m.close();
        res(v);
      };
      const pw = h('input', { class: 'input rc-pw', type: 'text', placeholder: 'La password che servirà per aprirli' });
      const certInp = h('input', {
        type: 'file',
        accept: '.p12,.pfx',
        hidden: true,
        onchange: () => {
          certFile = certInp.files[0] || null;
          certName.textContent = certFile ? certFile.name : 'Nessun certificato scelto';
        },
      });
      const certName = h('span', { class: 'muted small' }, 'Nessun certificato scelto');
      const certPw = h('input', { class: 'input rc-certpw', type: 'password', placeholder: 'Password (PIN) del certificato', autocomplete: 'off' });
      const err = h('div', { class: 'err-text' });
      const go = async () => {
        const out = {};
        if (needPw) {
          if (!pw.value) {
            err.textContent = 'Scegli la password per proteggere i file.';
            return;
          }
          out.pw = pw.value;
        }
        if (needCert) {
          if (!certFile) {
            err.textContent = 'Scegli il file del certificato (.p12 o .pfx).';
            return;
          }
          try {
            out.cred = await PadesSign.loadP12(new Uint8Array(await certFile.arrayBuffer()), certPw.value);
          } catch (e) {
            err.textContent = e.message || Errors.explain(e).text;
            return;
          }
          if (out.cred.expired) {
            err.textContent = `Il certificato di ${out.cred.name} è scaduto il ${out.cred.notAfter.toLocaleDateString('it-IT')}.`;
            return;
          }
        }
        fin(out);
      };
      const m = modal(
        [
          h('h3', {}, 'Prima di iniziare'),
          needPw ? h('label', { class: 'field' }, 'Password da mettere ai file prodotti', pw) : null,
          needCert
            ? h(
                'div',
                { class: 'field' },
                h('span', {}, 'Certificato di firma digitale'),
                h(
                  'div',
                  { class: 'row', style: { gap: '8px', alignItems: 'center' } },
                  h('button', { class: 'btn sm rc-cert', onclick: () => certInp.click() }, ic('upload', 15), 'Scegli .p12 / .pfx'),
                  certName,
                  certInp,
                ),
                certPw,
                h(
                  'p',
                  { class: 'muted small' },
                  'Il certificato e la password restano sul dispositivo e non vengono salvati: servono solo per questa esecuzione.',
                ),
              )
            : null,
          err,
          h(
            'div',
            { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } },
            h('button', { class: 'btn', onclick: () => fin(null) }, 'Annulla'),
            h('button', { class: 'btn primary rc-go', onclick: go }, 'Continua'),
          ),
        ],
        { width: 460, onClose: () => fin(null) },
      );
    });
  }
  // esecuzione completa: chiede i segreti, lavora in coda (con barra e tempo rimanente), consegna
  // i risultati anche in una sottocartella → che cosa dire
  async function inCartella(dir, r, outs) {
    try {
      const sub = `file360 - ${fill(r.name)} - ${fill('{data}')} ${pad(new Date().getHours())}${pad(new Date().getMinutes())}`;
      await writeOut(dir, sub, outs);
      return `Salvati anche nella cartella «${dir.name}/${sub}».`;
    } catch (e) {
      return `Non è stato possibile scrivere nella cartella (${Errors.explain(e).text}): scaricali da qui.`;
    }
  }
  function contata(id) {
    const all = list(),
      rec = all.find(x => x.id === id);
    if (!rec) return;
    rec.runs = (rec.runs || 0) + 1;
    rec.last = Date.now();
    store(all);
  }
  // le foto diventano PDF, come nelle altre ricette
  async function eseguiFatti(r, files, scrivi) {
    try {
      const S1 = await Salvate(),
        pdf = [];
      if (files.some(isImage))
        await withBusy('Preparo i file…', async () => {
          for (const f of files) {
            if (!isImage(f)) pdf.push(f);
            else
              try {
                const d = await toPdf(f);
                pdf.push(new File([d.bytes], d.name + '.pdf', { type: 'application/pdf' }));
              } catch (e) {
                toast(`${f.name}: ${Errors.explain(e).text}`, 'error');
              }
          }
        });
      else pdf.push(...files);
      if (pdf.length && (await S1.esegui(r, pdf, { scrivi }))) contata(r.id);
    } catch (e) {
      Errors.show(e);
    }
  }
  async function execute(r, files, { dir = null, toDir = false } = {}) {
    if (!files.length) return toast('Nessun file da elaborare', 'error');
    Stato.input = [...files];
    if (r.fatti) return eseguiFatti(r, files, toDir && dir ? outs => inCartella(dir, r, outs) : null);
    const sec = await askSecrets(r);
    if (!sec) return;
    const notes = [];
    const outs = await withBusy(`Ricetta «${r.name}»…`, () => run(r, files, { ...sec, notes }), {
      job: true,
      cancellable: true,
      subject: `${r.name} · ${plural(files.length, 'file', 'file')}`,
      bytes: files.reduce((a, f) => a + f.size, 0),
    });
    if (!outs) return;
    contata(r.id);
    let note = notes.join(' ');
    if (toDir && dir) note = `${await inCartella(dir, r, outs)} ${note}`;
    showResult(outs, {
      title: outs.length > 1 ? `Ricetta «${r.name}»: file pronti` : `Ricetta «${r.name}»: file pronto`,
      zipName: fill(r.name) + '.zip',
      note: note || undefined,
      noNext: outs.length > 1,
    });
  }

  /* —— editor —— */
  // le scelte si cambiano rifacendo i passaggi su un documento: qui il nome e i passaggi da togliere
  function editorFatti(r, onSaved) {
    let l = r.fatti.map((p, i) => ({ ...p, i }));
    const nome = h('input', { class: 'input rc-name', value: r.name, maxlength: 60 }),
      passi = h('div', { class: 'rc-steps' }),
      disegna = () =>
        passi.replaceChildren(
          ...l.map((p, k) =>
            h(
              'div',
              { class: 'rc-step' },
              h(
                'div',
                { class: 'rc-sh' },
                h('span', { class: 'as-n' }, k + 1),
                h('span', { class: 'as-si' }, ic(TOOLS[p.tool]?.icon || 'file', 16)),
                h('span', { class: 'rc-ct' }, h('b', {}, p.label), p.che ? h('span', { class: 'muted small' }, p.che) : null),
                h(
                  'span',
                  { class: 'rc-sa', style: { marginLeft: 'auto' } },
                  l.length > 1
                    ? iconBtn('x', `Togli il passaggio: ${p.label}`, () => {
                        l = l.filter(x => x !== p);
                        disegna();
                      })
                    : null,
                ),
              ),
            ),
          ),
        );
    const m = modal(
      [
        h('h3', {}, 'Modifica la ricetta'),
        h('label', { style: { display: 'grid', gap: '6px', fontWeight: 600 } }, 'Nome', nome),
        h('div', { class: 'sec-t', style: { marginTop: '16px' } }, 'Passaggi'),
        passi,
        h('p', { class: 'muted small' }, 'Per cambiare le scelte di un passaggio, rifallo su un documento e salva di nuovo la ricetta.'),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '14px' } },
          h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
          h(
            'button',
            {
              class: 'btn primary rc-save',
              onclick: async () => {
                const n = nome.value.trim();
                if (!n) {
                  nome.focus();
                  return toast('Dai un nome alla ricetta', 'error');
                }
                try {
                  if (l.length < r.fatti.length)
                    await (
                      await Salvate()
                    ).tieni(
                      r.id,
                      l.map(p => p.i),
                    );
                  const saved = save({ ...r, name: n, fatti: l.map(({ i, ...p }) => p) });
                  m.close();
                  toast(`Ricetta «${saved.name}» salvata`);
                  onSaved?.(saved);
                } catch (e) {
                  Errors.show(e);
                }
              },
            },
            'Salva la ricetta',
          ),
        ),
      ],
      { width: 560 },
    );
    disegna();
  }
  function editor(r0, onSaved) {
    if (r0?.fatti) return editorFatti(r0, onSaved);
    const r = r0 ? JSON.parse(JSON.stringify(r0)) : { name: '', steps: [] };
    r.steps = r.steps.filter(s => S[s.id]).map(s => ({ id: s.id, p: { ...S[s.id].def, ...(s.p || {}) } }));
    const nameIn = h('input', {
      class: 'input rc-name',
      value: r.name,
      placeholder: 'Es. Chiusura mensile',
      oninput: () => {
        r.name = nameIn.value;
      },
    });
    const stepsEl = h('div', { class: 'rc-steps' });
    const field = (label, el) => h('label', { class: 'rc-f' }, h('span', {}, label), el);
    const sel = (opts, v, on) =>
      h(
        'select',
        { class: 'input', onchange: e => on(e.target.value) },
        Object.entries(opts).map(([k, l]) => h('option', { value: k, selected: k === v }, l)),
      );
    const num = (v, on, min = 1, max = 100, step = 1) =>
      h('input', { class: 'input', type: 'number', min, max, step, value: v, onchange: e => on(+e.target.value) });
    const txt = (v, on, ph = '') => h('input', { class: 'input', value: v, placeholder: ph, oninput: e => on(e.target.value) });
    function params(s) {
      const p = s.p,
        set = k => v => {
          p[k] = v;
          draw(false);
        };
      switch (s.id) {
        case 'compress':
          return [
            field(
              'Quanto',
              sel({ leggera: 'Leggera (qualità alta)', media: 'Media', forte: 'Forte', target: 'Sotto un peso massimo' }, p.mode, v => {
                p.mode = v;
                draw();
              }),
            ),
            p.mode === 'target' ? field('MB', num(p.mb, set('mb'), 0.2, 500, 0.5)) : null,
          ];
        case 'merge':
          return [
            field('Ordine', sel({ nome: 'Per nome del file', arrivo: 'Come caricati' }, p.order, set('order'))),
            field('Nome del file unito', txt(p.name, set('name'), '{ricetta} {data}')),
          ];
        case 'stamp':
          return [
            h(
              'label',
              { class: 'rc-f wide' },
              h('span', {}, 'Testo (anche su più righe)'),
              h(
                'textarea',
                {
                  class: 'input',
                  rows: 2,
                  oninput: e => {
                    p.text = e.target.value;
                  },
                },
                p.text,
              ),
            ),
            h(
              'div',
              { class: 'rc-presets' },
              h('span', { class: 'muted small' }, 'Pronti:'),
              ...[
                ['Marca da bollo virtuale', BOLLO],
                ['Copia conforme', 'Copia conforme all’originale'],
                ['Pagato', 'PAGATO il {data}'],
                ['Ricevuto', 'Ricevuto il {data}'],
              ].map(([l, t]) =>
                h(
                  'button',
                  {
                    class: 'chip',
                    onclick: () => {
                      p.text = t;
                      draw();
                    },
                  },
                  l,
                ),
              ),
            ),
            field('Posizione', sel(POS, p.pos, set('pos'))),
            field('Pagine', sel(PG, p.pages, set('pages'))),
            field('Corpo', num(p.size, set('size'), 5, 30)),
            h(
              'label',
              { class: 'rc-f chk' },
              h('input', {
                type: 'checkbox',
                checked: p.box,
                onchange: e => {
                  p.box = e.target.checked;
                },
              }),
              h('span', {}, 'Con riquadro'),
            ),
          ];
        case 'numbers':
          return [
            field('Formato', txt(p.format, set('format'), 'Pagina {n} di {N}')),
            field('Posizione', sel(POS, p.pos, set('pos'))),
            field('Corpo', num(p.size, set('size'), 5, 24)),
          ];
        case 'watermark':
          return [field('Testo', txt(p.text, set('text'), 'COPIA')), field('Intensità %', num(p.opacity, set('opacity'), 5, 60))];
        case 'pdfa':
          return [
            field(
              'Livello',
              sel({ 1: 'PDF/A-1b (PEC, PA)', 2: 'PDF/A-2b' }, String(p.part), v => {
                p.part = +v;
              }),
            ),
          ];
        case 'sign':
          return [
            field('Motivo', txt(p.reason, set('reason'))),
            h(
              'label',
              { class: 'rc-f chk' },
              h('input', {
                type: 'checkbox',
                checked: p.visible,
                onchange: e => {
                  p.visible = e.target.checked;
                },
              }),
              h('span', {}, 'Riquadro «Firmato digitalmente da…» sull’ultima pagina'),
            ),
          ];
        case 'name':
          return [
            field('Nome', txt(p.pattern, set('pattern'), '{nome}')),
            h('span', { class: 'muted small rc-help' }, 'Puoi usare {nome}, {data}, {mese}, {anno}, {n}, {contenuto} (letto dal documento).'),
          ];
        default:
          return [];
      }
    }
    function draw(full = true) {
      if (!full) return;
      stepsEl.replaceChildren(
        ...(r.steps.length
          ? r.steps.map((s, i) =>
              h(
                'div',
                { class: 'rc-step' },
                h(
                  'div',
                  { class: 'rc-sh' },
                  h('span', { class: 'as-n' }, i + 1),
                  h('span', { class: 'as-si' }, ic(S[s.id].icon, 16)),
                  h('b', {}, S[s.id].label),
                  h(
                    'span',
                    { class: 'rc-sa' },
                    iconBtn(
                      'chevron',
                      'Sposta su',
                      () => {
                        if (i) {
                          [r.steps[i - 1], r.steps[i]] = [r.steps[i], r.steps[i - 1]];
                          draw();
                        }
                      },
                      'icon-btn rc-up',
                    ),
                    iconBtn(
                      'chevron',
                      'Sposta giù',
                      () => {
                        if (i < r.steps.length - 1) {
                          [r.steps[i + 1], r.steps[i]] = [r.steps[i], r.steps[i + 1]];
                          draw();
                        }
                      },
                      'icon-btn rc-down',
                    ),
                    iconBtn('x', 'Togli il passaggio', () => {
                      r.steps.splice(i, 1);
                      draw();
                    }),
                  ),
                ),
                h('div', { class: 'rc-params' }, params(s)),
              ),
            )
          : [h('div', { class: 'muted small rc-empty' }, 'Aggiungi i passaggi nell’ordine in cui vanno fatti.')]),
      );
      warn.textContent =
        r.steps.findIndex(s => s.id === 'sign') >= 0 && r.steps.slice(r.steps.findIndex(s => s.id === 'sign') + 1).some(s => s.id !== 'name')
          ? 'La firma deve essere l’ultimo passaggio: quelli dopo la renderebbero non valida.'
          : '';
    }
    const warn = h('div', { class: 'hint warn rc-warn' });
    const groups = [...new Set(Object.values(S).map(s => s.group))];
    const add = h(
      'div',
      { class: 'rc-add' },
      groups.map(g =>
        h(
          'div',
          { class: 'rc-ag' },
          h('span', { class: 'muted small' }, g),
          h(
            'div',
            { class: 'chips' },
            Object.entries(S)
              .filter(([, s]) => s.group === g)
              .map(([id, s]) =>
                h(
                  'button',
                  {
                    class: 'chip',
                    dataset: { step: id },
                    onclick: () => {
                      r.steps.push({ id, p: { ...s.def } });
                      draw();
                    },
                  },
                  ic(s.icon, 14),
                  s.label,
                ),
              ),
          ),
        ),
      ),
    );
    const m = modal(
      [
        h('h3', {}, r0?.id ? 'Modifica la ricetta' : 'Nuova ricetta'),
        field('Nome', nameIn),
        h('div', { class: 'sec-t' }, 'Passaggi'),
        stepsEl,
        warn,
        h('div', { class: 'sec-t' }, 'Aggiungi un passaggio'),
        add,
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '14px' } },
          h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
          h(
            'button',
            {
              class: 'btn primary rc-save',
              onclick: () => {
                if (!r.name.trim()) {
                  nameIn.focus();
                  return toast('Dai un nome alla ricetta', 'error');
                }
                if (!r.steps.length) return toast('Aggiungi almeno un passaggio', 'error');
                const saved = save({ ...r, name: r.name.trim() });
                m.close();
                toast(`Ricetta «${saved.name}» salvata`);
                onSaved?.(saved);
              },
            },
            'Salva la ricetta',
          ),
        ),
      ],
      { width: 680 },
    );
    draw();
  }

  /* —— la pagina —— */
  function render(body) {
    const filesIn = h('input', { type: 'file', multiple: true, hidden: true, accept: '.pdf,.p7m,' + IMG_ACCEPT });
    const dirIn = h('input', { type: 'file', multiple: true, hidden: true, webkitdirectory: '', directory: '' });
    async function chooseFiles(r) {
      filesIn.onchange = () => {
        const f = [...filesIn.files].filter(x => ACCEPT.test(x.name));
        filesIn.value = '';
        if (f.length) execute(r, f);
      };
      filesIn.click();
    }
    async function chooseDir(r, again = false) {
      if (canDir()) {
        let dir = again ? await savedDir(r.id) : null;
        try {
          if (!dir) dir = await window.showDirectoryPicker({ id: 'officina-ricette', mode: 'readwrite' });
        } catch (e) {
          if (e.name !== 'AbortError') Errors.show(e);
          return;
        }
        if (!(await permit(dir))) return toast('Senza il permesso sulla cartella non posso leggere i file', 'error');
        keepDir(r.id, dir);
        const files = await withBusy('Lettura della cartella…', () => readDir(dir));
        if (!files) return;
        if (!files.length) return toast(`Nella cartella «${dir.name}» non ci sono PDF o immagini`, 'error');
        return execute(r, files, { dir, toDir: true });
      }
      dirIn.onchange = () => {
        const f = [...dirIn.files].filter(x => ACCEPT.test(x.name) && !/(^|\/)(Officina|file360) - /.test(x.webkitRelativePath || ''));
        dirIn.value = '';
        if (f.length) execute(r, f);
        else toast('Nella cartella non ci sono PDF o immagini', 'error');
      };
      dirIn.click();
    }
    const listEl = h('div', { class: 'rc-list' });
    const tpl = h('div', { class: 'rc-tpl' });
    /* file (o cartelle) trascinati sopra una ricetta: si esegue su quelli, come con «Esegui su file» */
    const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
    const dropFiles = async e =>
      (await filesFromDrop(e.dataTransfer)).filter(x => ACCEPT.test(x.name) && !/(^|\/)(Officina|file360) - /.test(x.webkitRelativePath || x._path || ''));
    function dropRun(r, card) {
      card.addEventListener('dragenter', e => {
        if (hasFiles(e)) {
          e.preventDefault();
          card.classList.add('dropping');
        }
      });
      card.addEventListener('dragover', e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        try {
          e.dataTransfer.dropEffect = 'copy';
        } catch {
          /* niente */
        }
        card.classList.add('dropping');
      });
      card.addEventListener('dragleave', e => {
        if (!card.contains(e.relatedTarget)) card.classList.remove('dropping');
      });
      card.addEventListener('drop', async e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        card.classList.remove('dropping'); // la pagina vede defaultPrevented e non fa altro
        const f = await dropFiles(e);
        if (!f.length) return toast('Fra i file trascinati non ci sono PDF o immagini', 'error');
        execute(r, f);
      });
      return card;
    }
    async function draw() {
      const all = list();
      const dirs = await Promise.all(all.map(r => (canDir() ? savedDir(r.id) : null)));
      listEl.replaceChildren(
        ...(all.length
          ? all.map((r, i) =>
              dropRun(
                r,
                h(
                  'div',
                  { class: 'rc-card', dataset: { id: r.id } },
                  h('div', { class: 'rc-drop', 'aria-hidden': 'true' }, ic('upload', 22), h('b', {}, `Rilascia per eseguire «${r.name}»`)),
                  h(
                    'div',
                    { class: 'rc-ch' },
                    h('span', { class: 'rc-ic' }, ic('recipe', 20)),
                    h(
                      'div',
                      { class: 'rc-ct' },
                      h('b', {}, r.name),
                      h(
                        'span',
                        { class: 'muted small' },
                        r.runs
                          ? `Eseguita ${plural(r.runs, 'volta', 'volte')}${r.last ? ' · l’ultima il ' + new Date(r.last).toLocaleDateString('it-IT') : ''}`
                          : 'Mai eseguita',
                        r.fatti ? ' · con le tue scelte, fino a 20 file' : '',
                      ),
                    ),
                  ),
                  h(
                    'div',
                    { class: 'rc-chips' },
                    (r.fatti || r.steps).map((s, k) =>
                      h(
                        'span',
                        { class: 'rc-chip', title: s.che || null },
                        h('i', {}, k + 1),
                        ic((r.fatti ? TOOLS[s.tool] : S[s.id])?.icon || 'file', 13),
                        r.fatti ? s.label : S[s.id]?.label || s.id,
                      ),
                    ),
                  ),
                  h(
                    'div',
                    { class: 'rc-acts' },
                    dirs[i]
                      ? h(
                          'button',
                          {
                            class: 'btn primary sm rc-again',
                            title: 'Rilegge la cartella e salva i risultati in una sottocartella',
                            onclick: () => chooseDir(r, true),
                          },
                          ic('folder', 15),
                          `Esegui su «${dirs[i].name}»`,
                        )
                      : null,
                    h('button', { class: (dirs[i] ? 'btn' : 'btn primary') + ' sm rc-files', onclick: () => chooseFiles(r) }, ic('file', 15), 'Esegui su file'),
                    IS_TOUCH ? null : h('span', { class: 'muted small rc-drop-hint' }, 'o trascina qui file e cartelle'),
                    canDir() || CAN_PICK_DIR
                      ? h(
                          'button',
                          { class: 'btn sm rc-dir', onclick: () => chooseDir(r) },
                          ic('folder', 15),
                          dirs[i] ? 'Altra cartella' : 'Esegui su una cartella',
                        )
                      : null,
                    typeof Cloud !== 'undefined'
                      ? h(
                          'button',
                          {
                            class: 'btn sm rc-cloud cloud-btn',
                            onclick: async () => {
                              const f = await Cloud.pick({ multiple: true });
                              if (f?.length) execute(r, f);
                            },
                          },
                          ic('cloud', 15),
                          'Dal cloud',
                        )
                      : null,
                    h('span', { style: { flex: 1 } }),
                    iconBtn('edit', 'Modifica', () => editor(r, draw)),
                    iconBtn('copy', 'Duplica', async () => {
                      const c = save({ ...r, id: null, name: r.name + ' (copia)', runs: 0, last: null });
                      if (r.fatti) await (await Salvate()).copia(r.id, c.id).catch(e => Errors.show(e));
                    }),
                    iconBtn('trash', 'Elimina', () => {
                      remove(r.id);
                      toast(`Ricetta «${r.name}» eliminata`);
                    }),
                  ),
                ),
              ),
            )
          : [
              h(
                'div',
                { class: 'act-empty' },
                ic('recipe', 26),
                h('b', {}, 'Ancora nessuna ricetta'),
                h(
                  'span',
                  { class: 'muted small' },
                  'Una ricetta è una sequenza di passaggi che fai spesso: la salvi una volta e poi la rilanci su file o su un’intera cartella con un clic. Puoi crearla qui o dai passaggi già fatti su un documento.',
                ),
              ),
            ]),
      );
      tpl.replaceChildren(
        h('div', { class: 'sec-t' }, 'Parti da un modello'),
        h(
          'div',
          { class: 'chips' },
          TEMPLATES.map(t =>
            h(
              'button',
              { class: 'chip rc-t', onclick: () => editor({ ...JSON.parse(JSON.stringify(t)), id: null }, draw) },
              h('span', { class: 'rc-t-h' }, ic('recipe', 15), h('b', {}, t.name), h('span', { class: 'rc-t-use' }, 'Usa', ic('arrow', 13))),
              h('span', { class: 'muted small rc-t-s' }, t.steps.map(s => S[s.id].label.split(' (')[0]).join(' → ')),
            ),
          ),
        ),
      );
    }
    // mentre si trascinano file sulla pagina, le ricette si evidenziano; con una sola ricetta va bene rilasciarli ovunque
    let dragDepth = 0;
    const page = h(
      'div',
      {
        class: 'rc',
        ondragenter: e => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          dragDepth++;
          page.classList.add('rc-dragging');
        },
        ondragover: e => {
          if (hasFiles(e)) e.preventDefault();
        },
        ondragleave: () => {
          if (--dragDepth <= 0) {
            dragDepth = 0;
            page.classList.remove('rc-dragging');
          }
        },
        ondrop: async e => {
          if (!hasFiles(e)) return;
          dragDepth = 0;
          page.classList.remove('rc-dragging');
          if (e.defaultPrevented) return;
          e.preventDefault();
          const all = list();
          if (all.length === 1) {
            const f = await dropFiles(e);
            if (f.length) execute(all[0], f);
            else toast('Fra i file trascinati non ci sono PDF o immagini', 'error');
          } else toast(all.length ? 'Rilascia i file sopra la ricetta da eseguire' : 'Crea prima una ricetta, poi trascina i file sopra di essa', 'error');
        },
      },
      h(
        'div',
        { class: 'act-bar' },
        h('button', { class: 'btn primary rc-new', onclick: () => editor(null, draw) }, ic('plus', 16), 'Nuova ricetta'),
        h(
          'span',
          { class: 'muted small' },
          canDir()
            ? 'Puoi lanciarla su una cartella: la ricorda e la volta dopo basta un clic; i risultati vanno in una sottocartella.'
            : CAN_PICK_DIR
              ? 'Puoi lanciarla su file o su una cartella intera; i risultati si scaricano in un archivio ZIP.'
              : 'Puoi lanciarla sui file scelti dal telefono (anche da iCloud Drive o dal cloud); i risultati si salvano o si condividono.',
        ),
      ),
      listEl,
      tpl,
      filesIn,
      dirIn,
    );
    body.replaceChildren(page);
    draw();
    listeners.add(draw);
    onLeave(() => listeners.delete(draw));
  }
  return { list, get, save, remove, run, execute, editor, stepsText, render, STEPS: S, TEMPLATES, fill };
})();
