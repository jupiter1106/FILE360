import { HelpOnDemand, Moduli, Stato, carica, clamp, loadLib, modal, saveDoc, stripExt, toast } from './avvio.js';
import { docAttivo } from './documento-attivo.js';
import { codedError } from './errori.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { Busy } from './lavori.js';
import { PDFDocument, pdfCondiviso, pdfDocument, rgb } from './librerie.js';
import { handoff, onLeave } from './navigazione.js';
import { Activity } from './ricette-cloud-attivita.js';
import { showResultNow } from './risultato.js';
import { SEO, TOOLS } from './strumenti-elenco.js';
import STILE_DEL_MODULO from '../stile/moduli/app-attrezzi-pdf.css';
aggiungiStile(STILE_DEL_MODULO, 'app-attrezzi-pdf');
/* file360 · attrezzi comuni degli strumenti PDF (apertura, intervalli di pagine, caratteri, linee di base, lavori in parallelo): arrivano con gli strumenti */
// PDF cifrato? Lo dice il dizionario /Encrypt nelle ultime o nelle prime 128 KB (controllo veloce, a ogni apertura)
export function pdfCifrato(bytes) {
  const dec = u => new TextDecoder('latin1').decode(u);
  const re = /\/Encrypt\s*(\d+\s+\d+\s+R|<<)/;
  return re.test(dec(bytes.subarray(Math.max(0, bytes.length - 131072)))) || re.test(dec(bytes.subarray(0, 131072)));
}

// pausa minima per lasciare respirare la pagina. Non usa setTimeout: nelle schede in secondo piano il browser lo rallenta
// (fino a una volta al minuto) e le elaborazioni sembravano ferme finché non si tornava su Officina.
export const tick = (() => {
  if (typeof MessageChannel === 'undefined') return () => new Promise(r => setTimeout(r, 0));
  const ch = new MessageChannel(),
    q = [];
  ch.port1.onmessage = () => {
    const r = q.shift();
    r && r();
  };
  return () =>
    new Promise(r => {
      q.push(r);
      ch.port2.postMessage(0);
    });
})();

// testo semplice da byte: archivi e file binari con un nome da testo non si leggono come testo; UTF-16 con il segno
// iniziale (il «Unicode» del Blocco note) e i file Windows in Latin-1 si leggono con la codifica giusta
export function testoDaByte(bytes, name = 'file') {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4)
    throw new Error(`«${name}» è un archivio compresso (ZIP), non un testo: estrai i documenti e caricali uno per uno.`);
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))
    return new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(bytes).replace(/^\ufeff/, '');
  const testa = bytes.subarray(0, 65536);
  let ctrl = 0;
  for (const b of testa) if (b === 0 || b < 9 || (b > 13 && b < 32 && b !== 27)) ctrl++;
  if (testa.includes(0) || ctrl > Math.max(8, testa.length * 0.02))
    throw new Error(`«${name}» non contiene testo leggibile: sembra un file binario o danneggiato.`);
  const t = new TextDecoder('utf-8').decode(bytes),
    rotti = (t.match(/\ufffd/g) || []).length;
  // quasi tutti i caratteri non ASCII illeggibili in UTF-8: è un testo salvato in Latin-1 / Windows-1252
  if (rotti && rotti > (t.match(/[^\x00-\x7f]/g) || []).length * 0.5) return new TextDecoder('windows-1252').decode(bytes);
  return t.replace(/^\ufeff/, '');
}

export const ensurePdf = n => {
  n = (n || 'documento').trim().replace(/[\\/:*?"<>|]+/g, '-');
  return /\.pdf$/i.test(n) ? n : n + '.pdf';
};

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') || [0, '000000'];
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export const toHex = (r, g, b) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

/* gli stili aggiunti a pagina aperta (animazioni degli strumenti) stanno nello stesso livello del CSS storico:
   così tra loro valgono le regole di sempre e il design system, fuori dai livelli, ha l'ultima parola */
// lo stile scritto dal codice dichiara il suo livello (fase 3.1): le scene dell'attesa e le anteprime animate stanno nello
// storico («legacy»), i fotogrammi generati delle anteprime accanto al design system («ds»)
export const nelLivello = (livello, css) => '@layer ' + livello + '{' + css + '}';

/* ---------- page ranges ---------- */
export function parseRanges(str, max) {
  const groups = [];
  for (const tok of String(str).split(/[,;]+/)) {
    const t = tok.trim();
    if (!t) continue;
    let a, b;
    const m = t.match(/^(\d*)\s*[-–]\s*(\d*)$/);
    if (m && (m[1] || m[2])) {
      a = m[1] ? +m[1] : 1;
      b = m[2] ? +m[2] : max;
    } else if (/^\d+$/.test(t)) a = b = +t;
    else throw new Error(`"${t}" non è un intervallo valido (es. 1-3, 5, 8-)`);
    if (a < 1 || b > max || a > b) throw new Error(`"${t}" è fuori dalle pagine 1–${max}`);
    const g = [];
    for (let i = a; i <= b; i++) g.push(i);
    groups.push(g);
  }
  if (!groups.length) throw new Error('Indica almeno una pagina');
  return groups;
}

// [2,3,4,7] → «2-4, 7»
export function rangesText(list) {
  const a = [...new Set(list)].sort((x, y) => x - y),
    out = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`);
    i = j;
  }
  return out.join(', ');
}

/* ---------- le pagine scelte in «Pagine», condivise con gli altri strumenti ----------
   Le pagine selezionate nella vista Pagine valgono anche cambiando strumento (OCR, Excel, Numeri, Filigrana partono già
   «su queste pagine»), per il documento aperto e finché ha lo stesso numero di pagine. Stanno nel documento attivo:
   aprendo un altro documento non valgono più. */
export const Scelte = {
  metti(pagine, n) {
    docAttivo.scelte = docAttivo.S && pagine?.length && pagine.length < n ? { S: docAttivo.S, pagine: [...pagine], n } : null;
  },
  prendi(n) {
    const s = docAttivo.scelte;
    return s && s.S === docAttivo.S && s.n === n ? s.pagine : null;
  },
  // «2-4, 7», o null se non c'è una selezione per questo documento
  testo: n => {
    const p = Scelte.prendi(n);
    return p ? rangesText(p) : null;
  },
};

/* ---------- estrai pagine (Organizza, Modifica) ----------
   Le pagine estratte diventano un PDF in più; il documento di partenza resta com'è, oppure (se si sceglie di toglierle)
   la sua nuova versione senza quelle pagine diventa il documento su cui si continua a lavorare. */
export async function pdfWithPages(bytes, idx) {
  const src = await loadLib(bytes),
    out = await PDFDocument.create();
  const cp = await out.copyPages(src, idx);
  cp.forEach(p => out.addPage(p));
  (await carica('DocStruct')).DocStruct.carry(out, [
    {
      src,
      map: k => {
        const j = idx.indexOf(k);
        return j >= 0 ? j : undefined;
      },
    },
  ]);
  return saveDoc(out);
}

// posizione nel file nuovo di ogni pagina d'origine (la prima volta che compare: le copie non hanno segnalibri)
export function posMap(entries) {
  const m = new Map(),
    all = new Map();
  entries.forEach((e, j) => {
    if (e.src === 'blank') return;
    if (!m.has(e.src)) m.set(e.src, j);
    if (!all.has(e.src)) all.set(e.src, []);
    all.get(e.src).push(j);
  });
  const f = k => m.get(k);
  f.all = k => all.get(k) || [];
  return f; // (all: tutte le posizioni di una pagina usata più volte)
}

export function showExtracted({ base, positions, extracted, rest = null }) {
  const n = positions.length,
    lab = n === 1 ? `pagina-${positions[0]}` : `pagine ${rangesText(positions)}`;
  const ex = { name: `${base}-${lab}.pdf`, bytes: extracted, info: n === 1 ? 'pagina estratta' : `${n} pagine estratte` };
  const title = n === 1 ? 'Pagina estratta' : 'Pagine estratte';
  if (typeof Activity !== 'undefined')
    try {
      Activity.result(rest ? [ex, { name: `${base}-senza.pdf`, bytes: rest }] : [ex], { title });
    } catch {}
  if (!rest)
    return showResultNow([ex], { title, note: 'Il documento di partenza resta com’è: le pagine sono anche nel nuovo PDF.', noNext: true, _fromJob: true });
  const r = { name: `${base}-senza ${lab.replace(/^pagina-/, 'pagina ')}.pdf`, bytes: rest, info: 'il documento senza le pagine estratte' };
  return showResultNow([ex, r], {
    title,
    note:
      n === 1
        ? 'La pagina è stata tolta dal documento: continui a lavorare sulla versione senza di essa.'
        : 'Le pagine sono state tolte dal documento: continui a lavorare sulla versione senza di esse.',
    primary: 0,
    version: 1,
    noNext: true,
    reloadAfter: true,
  });
}

/* annuncio per chi usa un lettore di schermo (una sola regione, discreta) */
export function say(msg) {
  let r = document.getElementById('sr-say');
  if (!r) {
    r = h('div', { id: 'sr-say', class: 'sr-only', role: 'status' });
    document.body.append(r);
  }
  r.textContent = '';
  setTimeout(() => {
    r.textContent = msg;
  }, 60);
}

/* spostare una scheda con i pulsanti: il fuoco resta sullo stesso pulsante (o sull'altro, se si è arrivati in fondo) e lo si annuncia */
export function keepMoveFocus(el, label, other, msg) {
  requestAnimationFrame(() => {
    const b = el.querySelector(`[aria-label="${label}"]`),
      o = el.querySelector(`[aria-label="${other}"]`);
    (b && !b.disabled ? b : o || b)?.focus();
    say(msg);
  });
}

export const cloneRead = v => {
  try {
    return structuredClone(v);
  } catch {
    return null;
  }
};

/* ---------- più pagine (o file) insieme ----------
   quante elaborazioni pesanti in parallelo: una per processore, entro la memoria del dispositivo */
export function parallelSlots(n = Infinity) {
  const cores = navigator.hardwareConcurrency || 4,
    mem = navigator.deviceMemory;
  const memCap = !mem ? 4 : mem >= 8 ? 6 : mem >= 4 ? 4 : 1;
  const k = IS_TOUCH ? (mem >= 6 ? 2 : 1) : Math.min(cores, memCap);
  return Math.max(1, Math.min(n, k));
}

// esegue fn su ogni voce, k alla volta; i risultati restano nell'ordine originale
export async function inParallel(items, k, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(k, items.length)) }, async (_, slot) => {
      for (;;) {
        Busy.check();
        const i = next++;
        if (i >= items.length) return;
        out[i] = await fn(items[i], i, slot);
      }
    }),
  );
  return out;
}

// avvia in anticipo (k alla volta, nell'ordine) i calcoli delle voci; get(i) restituisce il risultato quando serve
export function prefetcher(items, k, fn) {
  const started = new Map();
  let next = 0,
    running = 0;
  const pump = () => {
    while (running < k && next < items.length) {
      const i = next++;
      running++;
      const pr = Promise.resolve().then(() => fn(items[i], i));
      pr.catch(() => {}).finally(() => {
        running--;
        pump();
      });
      started.set(items[i], pr);
    }
  };
  pump();
  return { get: it => started.get(it) || null };
}

// conferma semplice (Continua / Annulla)
export function confirmDlg(msg, { ok = 'Continua', cancel = 'Annulla' } = {}) {
  return new Promise(res => {
    let done = false;
    const fin = v => {
      if (done) return;
      done = true;
      res(v);
      m.close();
    };
    const m = modal(
      [
        h('p', { class: 'cf-msg' }, msg),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', marginTop: '16px', gap: '8px' } },
          h('button', { class: 'btn', onclick: () => fin(false) }, cancel),
          h('button', { class: 'btn primary', onclick: () => fin(true) }, ok),
        ),
      ],
      {
        width: 460,
        onClose: () => {
          if (!done) {
            done = true;
            res(false);
          }
        },
      },
    );
  });
}

/* «cosa fare dopo» quando il risultato non è il documento aperto: i passi più probabili, gli altri a richiesta */
function resNext(pdfOut, onGo) {
  const all = Object.entries(TOOLS)
    .filter(([id, t]) => id !== Stato.strumento && t.pdfIn !== false && t.chain !== false)
    .map(([id]) => id);
  const rel = ((typeof SEO !== 'undefined' && SEO.P[Stato.strumento]?.rel) || []).filter(t => all.includes(t));
  const first = [...new Set([...rel, ...['comprimi', 'unisci', 'modifica', 'pdfa', 'oscura', 'proteggi'].filter(t => all.includes(t))])].slice(0, 5),
    rest = all.filter(t => !first.includes(t));
  const chip = id =>
    h(
      'button',
      {
        class: 'chip',
        style: { '--hue': TOOLS[id].hue },
        onclick: () => {
          onGo();
          handoff(id, new File([pdfOut.bytes], pdfOut.name, { type: 'application/pdf' }));
        },
      },
      ic(TOOLS[id].icon, 14),
      TOOLS[id].short,
    );
  const box = h('div', { class: 'chips' }, first.map(chip));
  if (rest.length)
    box.append(
      h(
        'button',
        {
          class: 'chip more',
          onclick: e => {
            e.currentTarget.replaceWith(...rest.map(chip));
          },
        },
        `Altri ${rest.length}…`,
      ),
    );
  return h('div', { class: 'res-next' }, h('div', { class: 'sec-t' }, 'Cosa fare dopo'), box);
}

/* ---------- file loading ---------- */
let DOC_SEQ = 0;

export async function openPdf(file) {
  const aperto = file._aperto; // il documento aperto: niente rilettura
  let bytes = aperto || (file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer()));
  if (!bytes.length) throw codedError(`«${file.name}» è vuoto (0 byte): prova a salvarlo di nuovo sul computer.`, 'INVALID');
  // file firmato digitalmente (.p7m, .tsd, .m7m): si usa il PDF contenuto
  if (bytes[0] === 0x30 || !new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) {
    try {
      const { FirmaKit } = await carica('FirmaKit');
      const r = await FirmaKit.open(bytes, file.name || '');
      if (r.signed && r.type.ext === 'pdf') {
        bytes = r.content;
        file = new File([bytes], r.name, { type: 'application/pdf' });
        toast('PDF estratto dal file firmato digitalmente: la firma non resta nel file modificato');
      } else if (r.signed) throw new Error(`«${file.name}» è un file firmato che contiene un ${r.type.label}, non un PDF: aprilo con «Firme digitali e P7M».`);
    } catch (e) {
      if (/contiene un/.test(e.message)) throw e;
    }
  }
  // PDF protetto: si apre chiedendo la password (o senza, se ha solo dei limiti) e si lavora sulla copia in chiaro
  if (pdfCifrato(bytes)) {
    let r = null;
    try {
      r = await (await carica('unlockForOpen')).unlockForOpen(bytes, file.name || 'documento');
    } catch (e) {
      if (e.code === 'CERT' || /password/i.test(e.message)) throw e;
      console.warn('decifratura non riuscita', e);
    }
    if (r && r.info) {
      bytes = r.bytes;
      file = new File([bytes], file.name, { type: 'application/pdf' });
      toast(
        r.asked
          ? 'PDF aperto con la password: ciò che salvi da qui non avrà la password (per rimetterla usa «Proteggi e sblocca»).'
          : 'Il PDF aveva dei limiti (stampa, copia o modifica): ciò che salvi da qui non li avrà.',
      );
    }
  }
  let pdfjs;
  try {
    pdfjs = await (bytes === aperto ? pdfCondiviso(bytes) : pdfDocument({ data: bytes.slice(), isEvalSupported: false }).promise);
  } catch (e) {
    const n = e && e.name;
    if (n === 'PasswordException') throw codedError(`«${file.name}» è protetto da password: rimuovi prima la protezione.`, 'PASSWORD');
    if (n === 'InvalidPDFException' || n === 'MissingPDFException') {
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
      if (/\.p7m$/i.test(file.name) || /^0\x80|^\x30/.test(head))
        throw new Error(`«${file.name}» sembra un file con firma digitale ma non è stato possibile leggerlo: prova con lo strumento «Firme digitali e P7M».`);
      if (/<html|<!doctype/i.test(head)) throw codedError(`«${file.name}» in realtà è una pagina web salvata con estensione .pdf, non un PDF.`, 'FORMAT');
      throw codedError(
        `«${file.name}» non sembra un PDF valido (file danneggiato o di un altro formato).`,
        n === 'MissingPDFException' && !bytes.length ? 'MISSING' : 'INVALID',
      );
    }
    console.error(e);
    throw new Error(`Impossibile leggere «${file.name}»: ${(e && e.message) || e}. Prova ad aprire file360 direttamente in Chrome, Edge o Firefox.`);
  }
  if (bytes === aperto && file._strumento) onLeave(() => pdfjs.destroy());
  return { id: ++DOC_SEQ, file, name: file.name, base: stripExt(file.name), size: bytes.length, bytes, pdfjs, numPages: pdfjs.numPages };
}

/* ---------- display <-> PDF coordinates ----------
   "Display" space = page as shown (rotation applied), in points, origin top-left. */
export function pageTransform(page) {
  const cb = page.getCropBox();
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  const { x: x0, y: y0, width: W, height: H } = cb;
  const f = (dx, dy) => {
    switch (r) {
      case 90:
        return { x: x0 + dy, y: y0 + dx };
      case 180:
        return { x: x0 + W - dx, y: y0 + dy };
      case 270:
        return { x: x0 + W - dy, y: y0 + H - dx };
      default:
        return { x: x0 + dx, y: y0 + H - dy };
    }
  };
  f.rot = r;
  f.dw = r % 180 ? H : W;
  f.dh = r % 180 ? W : H;
  return f;
}

/* ---------- fonts ---------- */
export const FONT_CSS = {
  helv: 'Helvetica, Arial, "Liberation Sans", "Nimbus Sans", sans-serif',
  times: '"Times New Roman", Times, "Liberation Serif", "Nimbus Roman", serif',
  cour: '"Courier New", Courier, "Liberation Mono", "Nimbus Mono PS", monospace',
};

export const FONT_LABEL = { helv: 'Helvetica / Arial', times: 'Times New Roman', cour: 'Courier' };

export const STD = {
  /* i nomi dei 14 font standard di pdf-lib (StandardFonts.*), scritti per esteso: leggerli da pdf-lib qui
     costringerebbe a caricare la libreria all'avvio */
  helv: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'],
  times: ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'],
  cour: ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'],
};

export function fontCache(pdf) {
  const m = new Map();
  return async (fam = 'helv', bold = false, italic = false) => {
    const name = STD[fam][(bold ? 1 : 0) + (italic ? 2 : 0)];
    if (!m.has(name)) m.set(name, await pdf.embedFont(name));
    return m.get(name);
  };
}

/* CSS baseline position (fraction of font-size) for line-height 1.2 and 1, measured on the real browser font */
export const BASELINE = {};

// si misura alla prima scrittura che ne ha bisogno (non all'avvio: ogni misura costringe il browser a impaginare)
export function measureBaselines() {
  if (BASELINE._ok) return;
  BASELINE._ok = true;
  for (const fam of Object.keys(FONT_CSS))
    for (const lh of [1.2, 1]) {
      const box = h('div', {
        style: { position: 'absolute', left: '-9999px', top: '0', fontFamily: FONT_CSS[fam], fontSize: '100px', lineHeight: String(lh), whiteSpace: 'pre' },
      });
      const mark = h('span', { style: { display: 'inline-block', width: '1px', height: '0px', verticalAlign: 'baseline' } });
      box.append('Hg', mark);
      document.body.append(box);
      BASELINE[fam + lh] = (mark.getBoundingClientRect().top - box.getBoundingClientRect().top) / 100;
      box.remove();
    }
}

const _blCache = new Map();

export function baselineFor(css, lh = 1.2) {
  const key = css + '|' + lh;
  if (_blCache.has(key)) return _blCache.get(key);
  const box = h('div', {
    style: { position: 'absolute', left: '-9999px', top: '0', fontFamily: css, fontSize: '100px', lineHeight: String(lh), whiteSpace: 'pre' },
  });
  const mark = h('span', { style: { display: 'inline-block', width: '1px', height: '0px', verticalAlign: 'baseline' } });
  box.append('Hg', mark);
  document.body.append(box);
  const v = (mark.getBoundingClientRect().top - box.getBoundingClientRect().top) / 100;
  box.remove();
  const first = (css.match(/^"([^"]+)"/) || [])[1];
  let loaded = true;
  try {
    if (first) loaded = document.fonts.check(`10px "${first}"`);
  } catch {}
  if (loaded) _blCache.set(key, v);
  return v;
}

/* Scorrimento automatico mentre si trascina qualcosa vicino al bordo alto o basso della zona che scorre (o della finestra):
   più ci si avvicina al bordo, più scorre veloce; continua anche tenendo fermo il puntatore. muovi(e, el) a ogni movimento,
   ferma() alla fine del trascinamento. */
export function scorriAiBordi() {
  let y = null,
    sc = null,
    raf = 0;
  const zonaCheScorre = el => {
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement || document.documentElement;
  };
  // l'anteprima ferma in alto (visore.js) copre la cima della finestra: il bordo è sotto di lei
  const sotto = () => {
    const a = document.querySelector('.side [data-sort]') && document.querySelector('.ws[data-ferma=""] > .ws-main');
    const giu = a ? a.getBoundingClientRect().bottom : 0;
    return giu < innerHeight * 0.75 ? giu : 0;
  };
  const passo = () => {
    raf = 0;
    if (y == null || !sc) return;
    const radice = sc === document.scrollingElement || sc === document.documentElement;
    const r = radice ? { top: sotto(), bottom: innerHeight } : sc.getBoundingClientRect();
    const alto = Math.max(r.top, 0),
      basso = Math.min(r.bottom, innerHeight),
      zona = Math.max(24, Math.min(90, (basso - alto) / 4));
    let v = 0;
    if (y < alto + zona) v = -Math.min(1.6, (alto + zona - y) / zona);
    else if (y > basso - zona) v = Math.min(1.6, (y - (basso - zona)) / zona);
    if (!v) return;
    const prima = sc.scrollTop;
    sc.scrollTop += Math.round(v * 24) || Math.sign(v);
    if (sc.scrollTop !== prima) raf = requestAnimationFrame(passo);
  };
  return {
    muovi(e, el) {
      y = e.clientY;
      sc ||= zonaCheScorre(el);
      if (!raf) raf = requestAnimationFrame(passo);
    },
    ferma() {
      y = null;
      sc = null;
      cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}

/* ---------- sortable grid (drag & drop) ---------- */
// tenuta(scheda, x, y): al tocco, una scheda tenuta premuta e lasciata senza spostarla (Pagine: il menu della pagina)
export function makeSortable(container, onChange, { tenuta = null } = {}) {
  let dragEl = null;
  // vicino al bordo alto o basso la pagina scorre da sola: si porta una scheda in fondo a un documento lungo senza lasciarla
  const bordi = scorriAiBordi();
  const sopra = e => dragEl && bordi.muovi(e, container);
  container.addEventListener('dragstart', e => {
    const c = e.target.closest?.('[data-sort]');
    if (!c) return;
    dragEl = c;
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', c.dataset.sort);
    requestAnimationFrame(() => c.classList.add('dragging'));
    document.addEventListener('dragover', sopra, true);
  });
  container.addEventListener('dragover', e => {
    if (!dragEl) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const over = e.target.closest?.('[data-sort]');
    if (!over || over === dragEl) return;
    const r = over.getBoundingClientRect();
    const after = e.clientX - r.left > r.width / 2;
    const ref = after ? over.nextSibling : over;
    if ((ref !== dragEl && ref !== dragEl.nextSibling) || (!after && over.previousSibling !== dragEl)) container.insertBefore(dragEl, ref);
  });
  container.addEventListener('drop', e => {
    if (dragEl) e.preventDefault();
  });
  container.addEventListener('dragend', () => {
    document.removeEventListener('dragover', sopra, true);
    bordi.ferma();
    if (!dragEl) return;
    dragEl.classList.remove('dragging');
    dragEl = null;
    onChange([...container.querySelectorAll('[data-sort]')].map(el => el.dataset.sort));
  });
  // touch: press and hold a card, then move it (normal swipes keep scrolling the page)
  let touch = null;
  const endTouch = commit => {
    bordi.ferma();
    if (!touch) return;
    clearTimeout(touch.timer);
    if (touch.active) {
      touch.card.classList.remove('dragging');
      touch.ghost.remove();
      if (commit && !touch.mosso && tenuta) tenuta(touch.card, touch.x, touch.y);
      else if (commit) onChange([...container.querySelectorAll('[data-sort]')].map(el => el.dataset.sort));
    }
    touch = null;
  };
  container.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    const card = e.target.closest('[data-sort]');
    if (!card || e.target.closest('button,input,select')) return;
    endTouch(false);
    touch = { card, x: e.clientX, y: e.clientY, active: false };
    touch.timer = setTimeout(() => {
      if (!touch) return;
      const r = card.getBoundingClientRect();
      touch.active = true;
      touch.dx = touch.x - r.left;
      touch.dy = touch.y - r.top;
      touch.ghost = card.cloneNode(true);
      Object.assign(touch.ghost.style, {
        position: 'fixed',
        left: '0',
        top: '0',
        width: r.width + 'px',
        zIndex: 70,
        pointerEvents: 'none',
        boxShadow: 'var(--shadow-lg)',
        transform: `translate(${r.left}px,${r.top}px) scale(1.04)`,
      });
      document.body.append(touch.ghost);
      card.classList.add('dragging');
      try {
        navigator.vibrate?.(12);
      } catch {}
    }, 380);
  });
  container.addEventListener(
    'touchmove',
    e => {
      if (!touch) return;
      const t = e.touches[0];
      if (!touch.active) {
        if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > 10) endTouch(false);
        return;
      }
      e.preventDefault();
      if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > 10) touch.mosso = true;
      touch.ghost.style.transform = `translate(${t.clientX - touch.dx}px,${t.clientY - touch.dy}px) scale(1.04)`;
      bordi.muovi(t, container);
      const over = document.elementFromPoint(t.clientX, t.clientY)?.closest('[data-sort]');
      if (over && over !== touch.card && over.parentNode === container) {
        const r = over.getBoundingClientRect();
        container.insertBefore(touch.card, t.clientX > r.left + r.width / 2 ? over.nextSibling : over);
      }
    },
    { passive: false },
  );
  container.addEventListener('touchend', () => endTouch(true));
  container.addEventListener('touchcancel', () => endTouch(false));
  container.addEventListener('contextmenu', e => {
    if (touch) e.preventDefault();
  });
}

/* annulla, ripeti e «ripristina tutto» per gli strumenti che modificano. get() dà lo stato (copiabile in JSON), set(s) lo
   rimette e ridisegna. Si chiama prima() PRIMA di ogni modifica. Ctrl+Z, Ctrl+Y e Ctrl+Maiusc+Z finché lo strumento è aperto
   (non dentro un campo di testo). «Ripristina tutto» torna allo stato dell'apertura e si annulla a sua volta. */
/* errori tipici dell'OCR su codici e importi (estratti conto, F24, fatture): «O» al posto di 0 e «l», «I», «|» al posto di 1
   dentro i numeri, «1T» al posto di «IT» in partite IVA e IBAN, «O» nei codici ente dell'F24 (H5O1). Le parole restano com'erano:
   si tocca solo ciò che ha almeno due cifre vere e nessun'altra lettera. */
export function correggiOcrCodici(t) {
  t = String(t ?? '');
  if (/^[1lI]T\d{11}$/.test(t) || /^[1lI]T\d{2}[A-Z]\d{10}[A-Z0-9]{12}$/i.test(t)) return 'IT' + t.slice(2);
  const cifre = (t.match(/\d/g) || []).length;
  if (cifre >= 2 && /[OoIl|]/.test(t) && /^[-+(]?[\d.,'\/OoIl|-]+[)%€]?$/.test(t)) return t.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
  if (cifre >= 1 && /^[A-Z][0-9O]{3}$/.test(t) && /O/.test(t)) return t[0] + t.slice(1).replace(/O/g, '0');
  return t;
}

export function storiaModifiche({ get, set, cosa = 'documento', tasti = true, pulsanti = 'tbtn' }) {
  // prima(): si chiama PRIMA di una modifica; registra(): DOPO (per gli strumenti che confrontano con l'ultimo stato);
  // fissa(): lo stato attuale diventa quello «dell'apertura» (dopo aver letto campi e dati del documento)
  const hist = [],
    fut = [],
    cur = () => JSON.stringify(get());
  let orig = cur(),
    ultimo = orig;
  const btns = { u: [], r: [], t: [] },
    cbs = [];
  const agg = () => {
    const c = cur();
    btns.u.forEach(b => {
      b.disabled = !hist.some(x => x !== c);
    });
    btns.r.forEach(b => {
      b.disabled = !fut.length;
    });
    btns.t.forEach(b => {
      b.disabled = c === orig;
    });
    cbs.forEach(f => {
      try {
        f();
      } catch {}
    });
  };
  const metti = s => {
    set(JSON.parse(s));
    ultimo = cur();
  };
  const H = {
    prima() {
      const c = cur();
      if (hist[hist.length - 1] === c) return;
      hist.push(c);
      if (hist.length > 100) hist.shift();
      fut.length = 0;
      ultimo = c;
      setTimeout(agg, 0);
    },
    // conPrima: il cambiamento fa parte del passo di prima (un solo Ctrl+Z annulla tutti e due)
    registra(conPrima) {
      const c = cur();
      if (c === ultimo) return false;
      (conPrima && hist.length) || hist.push(ultimo);
      if (hist.length > 100) hist.shift();
      ultimo = c;
      fut.length = 0;
      agg();
      return true;
    },
    fissa() {
      orig = ultimo = cur();
      hist.length = 0;
      fut.length = 0;
      agg();
    },
    aggiungi(snap) {
      if (!snap || snap === cur() || hist[hist.length - 1] === snap) return;
      hist.push(snap);
      if (hist.length > 100) hist.shift();
      fut.length = 0;
      agg();
    }, // uno stato «prima» già salvato
    // un'istantanea uguale allo stato attuale (presa entrando in un campo senza poi cambiare nulla) non è un passo: si salta
    undo() {
      const c = cur();
      while (hist.length && hist[hist.length - 1] === c) hist.pop();
      if (!hist.length) {
        agg();
        return false;
      }
      fut.push(c);
      metti(hist.pop());
      agg();
      return true;
    },
    redo() {
      const c = cur();
      while (fut.length && fut[fut.length - 1] === c) fut.pop();
      if (!fut.length) {
        agg();
        return false;
      }
      hist.push(c);
      metti(fut.pop());
      agg();
      return true;
    },
    async tutto() {
      const c = cur();
      if (c === orig) return toast(`Il ${cosa} è già com’era all’apertura`);
      if (
        !(await confirmDlg(`Tolgo tutte le modifiche e torno al ${cosa} com’era all’apertura? Puoi rimetterle con Annulla (Ctrl+Z).`, {
          ok: 'Ripristina tutto',
        }))
      )
        return;
      hist.push(c);
      fut.length = 0;
      metti(orig);
      agg();
      toast(`Ripristinato com’era all’apertura`);
    },
    agg,
    get passi() {
      return hist.length;
    },
    get avanti() {
      return fut.length;
    },
    get originale() {
      return orig;
    },
    get modificato() {
      return cur() !== orig;
    },
    quando(f) {
      cbs.push(f);
    },
    // i pulsanti (anche più serie, per barre diverse dello stesso strumento): Annulla, Ripeti, Ripristina tutto
    bottoni({ ripeti = true } = {}) {
      const u = toolBtn('undo', 'Annulla', 'Annulla l’ultima modifica (Ctrl+Z)', () => H.undo()),
        r = ripeti ? toolBtn('redo', 'Ripeti', 'Ripeti (Ctrl+Y)', () => H.redo()) : null;
      const t = toolBtn('reset', pulsanti === 'compatti' ? '' : 'Ripristina', `Ripristina tutto: il ${cosa} com’era all’apertura`, () => H.tutto());
      btns.u.push(u);
      if (r) btns.r.push(r);
      btns.t.push(t);
      agg();
      return [u, r, t];
    },
  };
  const key = e => {
    if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('.scrim')) return;
    const a = document.activeElement;
    if (
      a &&
      (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|email|url|tel|password|number)$/.test(a.type || 'text')))
    )
      return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey ? H.undo() : (k === 'y' || (k === 'z' && e.shiftKey)) && H.redo()) e.preventDefault();
  };
  if (tasti) {
    document.addEventListener('keydown', key);
    if (typeof onLeave === 'function') onLeave(() => document.removeEventListener('keydown', key));
  }
  return H;
}

export function toolBtn(icon, label, title, onclick) {
  // al telefono si legge la prima parola sotto l'icona («Anteprima», «Svuota»): mai icone mute
  const short = label ? label.split(' ')[0] : '';
  return h(
    'button',
    { class: 'tbtn' + (label ? '' : ' only'), title, 'aria-label': label ? null : title, onclick },
    ic(icon, 18),
    label ? h('span', { class: 'lbl' }, label) : null,
    label ? h('span', { class: 'lbl-s' }, short) : null,
  );
}

export function guessFont(name = '', family = '') {
  const s = (name + ' ' + family).toLowerCase();
  if (/courier|mono|consol/.test(s)) return 'cour';
  if (/times|serif|roman|garamond|georgia|cambria|book|minion|palatino/.test(s) && !/sans/.test(s)) return 'times';
  return 'helv';
}

const _mctx = document.createElement('canvas').getContext('2d');

/* relative x offset (0..1) of each character boundary inside a pdf.js text item */
export function charOffsets(it, fam) {
  if (it._offs) return it._offs;
  _mctx.font = `100px ${FONT_CSS[fam] || FONT_CSS.helv}`;
  const total = _mctx.measureText(it.str).width || 1;
  const offs = [0];
  for (let k = 1; k <= it.str.length; k++) offs.push(Math.min(1, _mctx.measureText(it.str.slice(0, k)).width / total));
  return (it._offs = offs);
}

/* ---------- side panel helpers ---------- */
/* opzioni che servono di rado: chiuse sotto «Altre opzioni» con il riassunto di come sono impostate; si ricorda se l'utente le ha aperte (per strumento) */
export function advanced(key, summaryOf, ...kids) {
  const K = 'officina.adv.' + key;
  let open = false;
  try {
    open = localStorage.getItem(K) === '1';
  } catch {}
  const sum = h('span', { class: 'adv-sum' });
  const d = h(
    'details',
    {
      class: 'adv',
      open,
      ontoggle: () => {
        try {
          localStorage.setItem(K, d.open ? '1' : '0');
        } catch {}
      },
    },
    h('summary', {}, 'Altre opzioni', sum),
    ...kids.filter(Boolean),
  );
  const upd = () => {
    try {
      sum.textContent = summaryOf ? summaryOf() : '';
    } catch {}
  };
  upd();
  d.addEventListener('change', () => setTimeout(upd, 0));
  d.addEventListener('click', () => setTimeout(upd, 0));
  return d;
}

export function sec(title, ...kids) {
  // il titolo della sezione fa da etichetta ai campi che contiene e che non ne hanno una loro
  if (title && typeof title === 'string')
    for (const k of kids.flat(3))
      if (k && k.nodeType === 1) {
        const f = k.matches?.('input,select,textarea')
          ? [k]
          : [...(k.querySelectorAll?.('input:not([type=checkbox]):not([type=radio]):not([type=hidden]),select,textarea') || [])];
        f.forEach(el => {
          if (!el.getAttribute('aria-label') && !el.id && !el.closest('label')) el.setAttribute('aria-label', title);
        });
      }
  return h('div', { class: 'sec' }, title ? h('div', { class: 'sec-t' }, title) : null, kids);
}

export function workspace(stage, mainEl, sideKids, footKids) {
  const side = h('aside', { class: 'side' }, h('div', { class: 'side-scroll' }, sideKids), h('div', { class: 'side-foot' }, footKids));
  HelpOnDemand.watch(side.firstChild);
  const ws = h('div', { class: 'ws' }, mainEl, side);
  stage.replaceChildren(ws);
  // sul computer il pannello si può chiudere, per vedere il documento più grande
  Moduli.SpazioLavoro?.pannello(ws);
  return ws;
}
