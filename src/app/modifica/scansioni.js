import { cloneRead } from '../attrezzi-pdf.js';
import { READ_CACHE, modal, toast } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
import { PDFDocument, pdfDocument } from '../librerie.js';
import { PT } from '../testo-pdf.js';
import { ScanEdit } from '../../pro/scan-edit.js';
/* Modifica PDF: blocchi sulla pagina, impaginazione e misura, elementi modificabili, testo delle scansioni riscritto con le sue lettere, ritagli e anteprima */
export function modificaScansioni(md) {
  /* ---------- blocco di testo sulla pagina (elemento HTML con gli stessi stili) ---------- */
  function richEl(it, z, cls = '') {
    const el = h('div', { class: 'it it-text rich ' + cls, lang: 'it' });
    Object.assign(el.style, {
      left: it.x * z + 'px',
      top: it.y * z + 'px',
      width: it.wrap ? it.w * z + 'px' : '',
      whiteSpace: it.wrap ? 'pre-wrap' : 'pre',
      lineHeight: it.lh * z + 'px',
      // la riga «vuota» del riquadro con la misura del testo: con quella della pagina (15 px) le righe si allargavano
      // quando il documento è rimpicciolito (telefono) mentre si scrive
      fontSize: (it.runs.find(r => r.sz)?.sz ?? it.def?.sz ?? 11) * z + 'px',
      textAlign: it.align || 'left',
      textIndent: (it.indent || 0) * z + 'px',
      overflowWrap: it.wrap ? 'break-word' : 'normal',
      hyphens: 'manual',
    });
    if (!it.runs.length || !md.textOf(it.runs)) el.append(runSpan({ ...(it.def || defaultRun()), t: '' }, z));
    for (const r of it.runs) el.append(runSpan(r, z));
    return el;
  }
  function runSpan(r, z) {
    const sp = h('span', { class: 'rn' });
    sp.dataset.p = JSON.stringify(md.propsOf(r));
    Object.assign(sp.style, md.runCss(r, z));
    sp.append(document.createTextNode(r.t || ''));
    return sp;
  }
  const defaultRun = () => ({ f: md.st.f, b: md.st.b, i: md.st.i, u: md.st.u, s: md.st.s, sz: md.st.sz, c: md.colors.text });

  function rememberStyle(it) {
    if (!it || it.type !== 'text' || it.srcs?.length) return;
    const r = it.runs.find(x => x.t && x.t.trim()) || it.def;
    if (!r) return;
    Object.assign(md.st, { f: r.f ?? md.st.f, sz: r.sz ?? md.st.sz, b: !!r.b, i: !!r.i, u: !!r.u, s: !!r.s });
    if (r.c) md.colors.text = r.c;
    try {
      localStorage.setItem(
        'file360.edit.textStyle',
        JSON.stringify({ f: md.st.f, sz: md.st.sz, b: md.st.b, i: md.st.i, u: md.st.u, s: md.st.s, c: md.colors.text }),
      );
    } catch {}
  }
  /* dal contenuto modificabile ai pezzi di testo con stile */
  function readRuns(el, def) {
    const out = [];
    const push = (t, p) => {
      if (!t) return;
      const last = out[out.length - 1];
      if (last && md.sameStyle(last, p)) last.t += t;
      else out.push({ ...p, t });
    };
    const walk = (n, blockStart) => {
      for (const k of n.childNodes) {
        if (k.nodeType === 3) {
          const host = k.parentElement.closest('[data-p]');
          const p = host ? JSON.parse(host.dataset.p) : def || defaultRun();
          push(k.nodeValue.replace(/​/g, ''), p);
        } else if (k.nodeName === 'BR') {
          const last = out[out.length - 1];
          push('\n', last ? md.propsOf(last) : def || defaultRun());
        } else if (k.nodeType === 1) {
          const isBlock = /^(DIV|P)$/.test(k.nodeName);
          if (isBlock && out.length && !/\n$/.test(out[out.length - 1].t)) push('\n', md.propsOf(out[out.length - 1]));
          walk(k);
        }
      }
    };
    walk(el);
    // un <br> finale che il browser aggiunge da solo non è testo
    if (out.length && /\n$/.test(out[out.length - 1].t) && el.lastChild?.nodeName === 'BR') out[out.length - 1].t = out[out.length - 1].t.slice(0, -1);
    return out.filter(r => r.t);
  }

  /* impaginazione: dove va ogni parola (riga, posizione, linea di base), come la vede l'utente */
  function computeLayout(it) {
    const z = md.viewer.cur || 1;
    const el = richEl(it, z, 'measure');
    el.style.left = '0px';
    el.style.top = '0px';
    el.style.position = 'absolute';
    md.host.append(el);
    // ogni parola in un contenitore con un segno sulla linea di base
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (tw.nextNode()) texts.push(tw.currentNode);
    const wordEls = [];
    for (const tn of texts) {
      const parts = tn.nodeValue.split(/([ \t\n ]+)/);
      const frag = document.createDocumentFragment();
      for (const part of parts) {
        if (!part) continue;
        if (/^[ \t\n ]+$/.test(part)) {
          frag.append(document.createTextNode(part));
          continue;
        }
        const w = h('span', { class: 'w' }, h('i', { class: 'mk' }), part);
        w._t = part;
        w._p = JSON.parse(tn.parentElement.closest('[data-p]').dataset.p);
        frag.append(w);
        wordEls.push(w);
      }
      tn.replaceWith(frag);
    }
    const o = el.getBoundingClientRect();
    const pieces = [];
    const measure = (w, t, p) => {
      const mk = w.firstChild.getBoundingClientRect(),
        r = w.getBoundingClientRect();
      pieces.push({ x: (mk.left - o.left) / z, base: (mk.top - o.top) / z, w: (r.right - mk.left) / z, t, p });
    };
    for (const w of wordEls) {
      const rs = [...w.getClientRects()].filter(r => r.width > 0.01);
      if (rs.length > 1 && Math.max(...rs.map(r => r.bottom)) - Math.min(...rs.map(r => r.bottom)) > 2) {
        // parola spezzata tra due righe: carattere per carattere (con il trattino dove va a capo)
        const chars = [...w._t];
        w.replaceChildren(...chars.map(ch => h('span', { class: 'w' }, h('i', { class: 'mk' }), ch)));
        const cs = [...w.children];
        let curBase = null,
          buf = '',
          bx = 0,
          bb = 0,
          bw = 0;
        const flush = () => {
          if (buf) pieces.push({ x: bx, base: bb, w: bw, t: buf, p: w._p });
          buf = '';
        };
        cs.forEach((c, k) => {
          const mk = c.firstChild.getBoundingClientRect(),
            r = c.getBoundingClientRect();
          const x = (mk.left - o.left) / z,
            base = (mk.top - o.top) / z;
          if (curBase == null || Math.abs(base - curBase) > 1) {
            flush();
            curBase = base;
            bx = x;
            bb = base;
          }
          let ch = chars[k];
          if (ch === '­') {
            if (r.width > 0.5) ch = '-';
            else ch = '';
          }
          buf += ch;
          bw = (r.right - o.left) / z - bx;
        });
        flush();
      } else measure(w, w._t.replace(/­/g, ''), w._p);
    }
    const box = { w: o.width / z, h: o.height / z };
    el.remove();
    // sottolineature ed evidenziature continue tra le parole della stessa riga
    pieces.forEach((p, k) => {
      const n = pieces[k + 1];
      const chain = n && Math.abs(n.base - p.base) < 0.6 && n.x > p.x && n.x - (p.x + p.w) < (p.p.sz || 10) * 0.8;
      if (p.p.u || p.p.s) p.uw = chain && n.p.u === p.p.u && n.p.s === p.p.s && (n.p.c || n.p.oc) === (p.p.c || p.p.oc) ? n.x - p.x : p.w;
      if (p.p.hl) p.hlw = chain && n.p.hl === p.p.hl ? n.x - p.x : p.w;
    });
    return { pieces: pieces.filter(p => p.t), w: box.w, h: box.h };
  }
  function relayout(it) {
    it.layout = computeLayout(it);
    if (!it.wrap) it.w = it.layout.w;
    it.h = it.layout.h;
  }

  /* ---------- da blocco riconosciuto a elemento modificabile ---------- */
  function convertBlock(pi, key) {
    const b = (md.pageData.get(pi)?.blocks || []).find(x => x.key === key);
    if (!b) return null;
    const it = {
      id: md.nid(),
      type: 'text',
      kind: b.kind,
      blockKey: key,
      x: b.box.x,
      y: b.y,
      w: b.box.w,
      wrap: b.wrap,
      lh: Math.round(b.lh * 100) / 100,
      align: b.align,
      indent: Math.round(b.indent * 100) / 100,
      runs: b.runs.map(r => ({ ...md.propsOf(r), t: r.t })),
      srcs: b.srcs.map(s => ({ ...s })),
      def: { ...md.propsOf(b.runs[0] || {}) },
    };
    // allineamento verticale (e orizzontale per le righe singole) sulla prima riga originale
    relayout(it);
    // il riquadro non è mai più stretto delle righe originali: una riga che stava nel foglio non va a capo da sola
    const nLines = l => new Set(l.pieces.map(q => Math.round(q.base))).size;
    if (it.wrap && nLines(it.layout) > b.srcs.length) {
      if (b.srcs.length === 1) it.wrap = false;
      else {
        const need = Math.max(...b.srcs.map(q => q.x + q.w)) - it.x,
          room = (md.viewer.vw || 600) - it.x - 6;
        for (const k of [1.03, 1.08, 1.15]) {
          it.w = Math.min(room, Math.max(it.w, need * k));
          relayout(it);
          if (nLines(it.layout) <= b.srcs.length) break;
        }
      }
      relayout(it);
    }
    // (riquadro mai più stretto del testo originale, per nessun tipo di blocco)
    {
      const need = Math.max(...b.srcs.map(q => q.x + q.w)) - it.x;
      if (!(it.w >= need - 0.5)) {
        if (b.srcs.length === 1) it.wrap = false;
        it.w = Math.max(it.w || 0, need + 1);
        relayout(it);
      }
    }
    const p0 = it.layout.pieces[0];
    if (p0) {
      it.y += b.srcs[0].base - (it.y + p0.base);
      if (!it.wrap || (it.align === 'left' && !it.indent)) it.x += b.srcs[0].x - (it.x + p0.x + (it.wrap ? 0 : 0));
      relayout(it);
    }
    it.orig = JSON.stringify({ runs: it.runs, x: it.x, y: it.y, w: it.w, wrap: it.wrap, lh: it.lh, align: it.align, indent: it.indent });
    // testo di una scansione: le parole vere (per riscriverlo con le sue lettere) e lo stile di partenza
    if (b.scan) {
      const w0 = b.lines[0].words[0],
        F = md.FONTS.get(w0.f) || md.FONTS.get('std:helv');
      it.scan = {
        bk: b.key,
        x0: it.x,
        y0: it.y,
        lines: b.lines.map(l => l.words.map(w => ({ t: w.t, x0: w.x0, x1: w.x1, base: w.base, y0: w.y0, y1: w.y1, size: w.size, f: w.f, b: !!w.b, i: !!w.i }))),
        st: { fam: F.fam || 'helv', f: w0.f, b: !!w0.b, i: !!w0.i, size: w0.size },
        text0: md.textOf(it.runs),
        fs: [...new Set(b.lines.flatMap(l => l.words.map(w => w.f)))],
        szs: [...new Set(b.lines.flatMap(l => l.words.map(w => Math.round(w.size * 100) / 100)))],
        styles: [...new Set(it.runs.map(r => styleKey(r)))],
        box: { x: b.box.x, w: b.box.w },
        wrap: b.wrap,
        align: b.align,
      };
    }
    const covers = b.srcs
      .filter(s => s.cover)
      .map((s, k) => ({ id: md.nid(), type: 'cover', coverOf: it.id, ...s.cover, ...(b.scan ? { bk: b.key, first: !k } : {}) }));
    it.o = [it.x, it.y]; // posizione d'origine: solo uno spostamento vero rinuncia alla riscrittura fedele
    md.items[pi].push(...covers, it);
    if (b.scan) md.ensurePatch(pi, b);
    return it;
  }
  const untouched = it =>
    it.orig && it.orig === JSON.stringify({ runs: it.runs, x: it.x, y: it.y, w: it.w, wrap: it.wrap, lh: it.lh, align: it.align, indent: it.indent });
  /* ---------- testo della scansione riscritto con le sue lettere (vedi ScanEdit.rewrite) ----------
     Finché lo stile resta quello della scansione, il risultato è un ritaglio della pagina: le parole uguali restano i pixel veri,
     quelle cambiate si ricompongono con le lettere della pagina. Si calcola dopo ogni modifica (non mentre si scrive). */
  const styleKey = r => JSON.stringify(['f', 'b', 'i', 'u', 's', 'sz', 'c', 'hl', 'va'].map(k => r[k] ?? null));

  const compSig = it =>
    JSON.stringify([
      it.runs.map(r => [r.t, styleKey(r)]),
      +it.x.toFixed(2),
      +it.y.toFixed(2),
      it.scan?.reflow ? +it.w.toFixed(1) : 0,
      altriSpostati(it).map(o => [o.id, +o.x.toFixed(1), +o.y.toFixed(1), !!md.textOf(o.runs).trim()]),
    ]);
  /* gli altri blocchi della stessa scansione che si spostano (o si cancellano) vicino a questo: le loro parole sono già tolte
     dalla pagina, e il ritaglio di questo blocco non deve riportarle (vedi `also` in ScanEdit.rewrite) */
  const spostato = o => Math.abs(o.x - o.scan.x0) > 0.05 || Math.abs(o.y - o.scan.y0) > 0.05 || !md.textOf(o.runs).trim();
  const fasciaOrig = o => {
    const ws = o.scan.lines.flat();
    return [Math.min(...ws.map(w => w.y0 ?? w.base - w.size)), Math.max(...ws.map(w => w.y1 ?? w.base + w.size * 0.3))];
  };
  function altriSpostati(it) {
    // (le righe arrivate da un'altra pagina non sono di questa scansione: non tolgono e non riportano niente qui)
    const pi = it.scan?.lines?.length && it.scan.pi0 == null ? md.find(it.id)?.pi : null;
    if (pi == null) return [];
    const [a, b] = fasciaOrig(it),
      su = Math.min(a, it.y) - 20,
      giu = Math.max(b, it.y + (it.h || 0)) + 20;
    return md.items[pi].filter(o => {
      if (o === it || o.type !== 'text' || !o.scan?.lines?.length || o.scan.pi0 != null || !spostato(o)) return false;
      const [c, d] = fasciaOrig(o);
      return c < giu && d > su;
    });
  }
  const zoneDi = os =>
    os.flatMap(o =>
      o.scan.lines.flat().map(w => ({
        x0: w.x0 - w.size * 0.2,
        x1: w.x1 + w.size * 0.3,
        y0: Math.min(w.y0 ?? Infinity, w.base - w.size * 0.86),
        y1: Math.max(w.y1 ?? -Infinity, w.base + w.size * 0.3),
        size: w.size,
      })),
    );
  /* l'ordine in cui si disegnano i blocchi riscritti della scansione: dal basso in alto. Il ritaglio di un blocco sceso va
     dalla sua riga di prima a quella nuova e copre il posto lasciato da quelli sotto; quelli sopra, disegnati dopo, ci
     rimettono le loro righe scese lì. Quelli svuotati (passati a un'altra pagina) solo cancellano: vanno per primi */
  function ordineDisegno(list) {
    const pos = [],
      sc = [];
    list.forEach((o, k) => o.type === 'text' && o.scan && (pos.push(k), sc.push(o)));
    if (sc.length < 2) return list;
    const pieno = o => (md.textOf(o.runs).trim() ? 1 : 0);
    // (le righe arrivate da un'altra pagina, su fondo trasparente, sopra tutto)
    sc.sort((a, b) => pieno(a) - pieno(b) || (a.scan.pi0 != null) - (b.scan.pi0 != null) || b.y - a.y);
    const out = [...list];
    pos.forEach((k, n) => (out[k] = sc[n]));
    return out;
  }
  // la scansione si riscrive con le sue lettere anche cambiando colore, grassetto, corsivo, sottolineato, barrato,
  // evidenziato e dimensione; solo un altro carattere (o apice/pedice) passa al testo normale
  const scanOk = it => !!it.scan && it.runs.every(r => !r.t.trim() || ((!r.f || (it.scan.fs || [it.scan.st.f]).includes(r.f)) && !r.va));
  // stile di ogni carattere rispetto all'originale (null se è com'era)
  function scanSty(it) {
    const st = it.scan.st,
      szs = it.scan.szs || [st.size],
      out = [];
    for (const r of it.runs) {
      const near = szs.reduce((a, b) => (Math.abs(b - (r.sz || st.size)) < Math.abs(a - (r.sz || st.size)) ? b : a), szs[0]);
      const k = Math.abs((r.sz || near) - near) > 0.05 ? (r.sz || near) / near : 1;
      const o = {
        c: r.c || null,
        bold: !!r.b === !!st.b ? 0 : r.b ? 1 : -1,
        ital: !!r.i === !!st.i ? 0 : r.i ? 1 : -1,
        u: !!r.u,
        s: !!r.s,
        hl: r.hl || null,
        k: k !== 1 ? k : 0,
      };
      const v = o.c || o.bold || o.ital || o.u || o.s || o.hl || o.k ? o : null;
      for (let i = 0; i < r.t.length; i++) out.push(v);
    }
    return out.some(Boolean) ? out : null;
  }
  const compOf = it => {
    const c = scanOk(it) && md.comps.get(it.id);
    return c && c.sig === compSig(it) && c.P ? c.P : null;
  };

  function spriteOf(pi, it) {
    if (!it.scan || !scanOk(it) || md.textOf(it.runs) !== it.scan.text0) return null;
    return spriteGet(pi, it.scan.bk, it.scan.lines, it.scan.pi0 ?? pi);
  }
  function spriteGet(pi, bk, lines, da = pi) {
    const c = md.sprites.get(bk);
    if (c) return c.P;
    const job = { P: null };
    md.sprites.set(bk, job);
    (async () => {
      const L = await libFor(da),
        hi = await hiFor(da);
      if (!L) return;
      job.P = await ScanEdit.sprite(hi, L, lines);
      if (job.P && md.viewer.page - 1 === pi && !md.editing && md.items[pi].some(i => i.scan?.bk === bk)) md.render();
    })().catch(e => console.warn('ritaglio', e));
    return null;
  }

  const isDrag = id => !!md.dragXY && (md.dragXY.id === id || !!md.dragXY.ids?.has(id));
  // la pagina ad alta risoluzione; la precedente resta a portata (le righe passate da una pagina all'altra usano tutte e due)
  async function hiFor(pi) {
    if (md.hiPage?.pi !== pi) {
      const prima = md.hiPage;
      md.hiPage = md.hiPrima?.pi === pi ? md.hiPrima : { pi, pr: md.doc.pdfjs.getPage(pi + 1).then(pg => ScanEdit.hiRes(pg)) };
      md.hiPrima = prima;
    }
    return md.hiPage.pr;
  }
  // lettere della pagina (dalle parole lette; le parole ridistribuite a mano non insegnano lettere)
  function makeLib(pi, hi) {
    const ws = (md.pageData.get(pi)?.blocks || [])
      .filter(b => b.scan)
      .flatMap(b => b.lines.flatMap((l, li) => l.words.filter(w => !w.approx).map(w => ({ ...w, ln: b.key + ':' + li }))));
    const R = ScanEdit.library(hi, ws);
    R.s = hi.s;
    return R;
  }
  function libFor(pi) {
    if (!md.libs.has(pi))
      md.libs.set(
        pi,
        hiFor(pi)
          .then(hi => makeLib(pi, hi))
          .catch(e => {
            console.warn('lettere', e);
            md.libs.delete(pi);
            return null;
          }),
      );
    return md.libs.get(pi);
  }
  // le lettere di un'altra pagina, senza toccare la pagina ad alta risoluzione tenuta in memoria (quella su cui si lavora)
  function libOther(pj) {
    if (!md.libs.has(pj))
      md.libs.set(
        pj,
        md.doc.pdfjs
          .getPage(pj + 1)
          .then(pg => ScanEdit.hiRes(pg))
          .then(hi => makeLib(pj, hi))
          .catch(e => {
            console.warn('lettere', e);
            md.libs.delete(pj);
            return null;
          }),
      );
    return md.libs.get(pj);
  }

  const missingChars = (L, text) =>
    [
      ...new Set(
        [...String(text)].flatMap(ch => {
          if (!/[\p{L}\p{N}]/u.test(ch)) return [];
          const d = ch.normalize('NFD');
          return d.length === 2 && /[̀-ͯ]/.test(d[1]) ? [ch, d[0]] : [ch];
        }),
      ),
    ].filter(ch => !L.lib.has(ch));
  function crossView(L, X) {
    if (!X?.got.size) return L;
    const lib = new Map(L.lib);
    for (const [ch, e] of X.got) if (!lib.has(ch)) lib.set(ch, e);
    return { ...L, lib, ref: X.ref, sim: (X.sim ||= new Map()), rs: (X.rs ||= new Map()) };
  }
  async function crossFill(pi, L, X, need) {
    need = need.filter(ch => !X.got.has(ch) && !X.none.has(ch));
    if (!need.length) return false;
    const others = [...md.pageData.keys()]
      .filter(p => p !== pi && md.pageData.get(p)?.ocr && md.pageData.get(p).blocks.some(b => b.scan))
      .sort((a, b) => Math.abs(a - pi) - Math.abs(b - pi));
    let found = false;
    for (const pj of others) {
      if (need.every(ch => X.got.has(ch))) break;
      let Lj = null;
      if (md.libs.has(pj)) Lj = await md.libs.get(pj);
      else if (X.built < md.MAX_OTHER_LIBS) {
        X.built++;
        Lj = await libOther(pj);
      }
      if (!Lj || !L.s || Math.abs(Lj.s / L.s - 1) > 0.02) continue;
      for (const ch of need) {
        if (X.got.has(ch)) continue;
        const e = Lj.lib.get(ch);
        if (!e?.length) continue;
        const lines = [...new Set(e.map(q => q.ln))].slice(0, 12),
          mine = e.filter(q => lines.includes(q.ln));
        X.got.set(
          ch,
          mine.map(q => ({ ...q, k: 'p' + pj + ':' + q.k, ln: 'p' + pj + ':' + q.ln })),
        );
        found = true;
        // le righe da cui vengono: tutte le loro lettere, per misurare quanto somigliano alla riga da modificare
        for (const ln of lines) {
          const key = 'p' + pj + ':' + ln;
          if (X.ref.has(key)) continue;
          const mm = new Map();
          for (const [c2, list] of Lj.lib) {
            const f = list.find(z => z.ln === ln);
            if (f) mm.set(c2, f.m);
          }
          X.ref.set(key, mm);
        }
      }
    }
    for (const ch of need) if (!X.got.has(ch)) X.none.add(ch);
    return found;
  }
  // la libreria della pagina con le lettere mancanti prese dalle altre pagine. wait=false (scrittura dal vivo): si usa ciò che
  // è già pronto e la ricerca continua da sola; quando trova qualcosa, il testo si ridisegna.
  async function withOthers(pi, L, text, wait = true) {
    if (!L || window.__noCross) return L; // (__noCross: solo per il banco, confronto senza le altre pagine)
    if (!md.cross.has(pi)) md.cross.set(pi, { got: new Map(), ref: new Map(), none: new Set(), built: 0, job: Promise.resolve(false) });
    const X = md.cross.get(pi),
      need = missingChars(L, text).filter(ch => !X.got.has(ch) && !X.none.has(ch));
    if (need.length) {
      const job = (X.job = X.job
        .then(() => crossFill(pi, L, X, need))
        .catch(e => {
          console.warn('lettere dalle altre pagine', e);
          return false;
        }));
      if (wait) await job;
      else
        job.then(f => {
          if (f && md.cross.get(pi) === X) crossFound(pi);
        });
    }
    return crossView(L, X);
  }
  function crossFound(pi) {
    if (md.live?.pi === pi) md.liveRedraw();
    for (const it of md.items[pi]) {
      const c = it.type === 'text' && it.scan && md.comps.get(it.id);
      if (c?.P?.stats?.fallback?.length && !(md.live?.it === it)) {
        md.comps.delete(it.id);
        ensureComp(pi, it);
      }
    }
  }
  /* ---------- correzione della lettura: cambia solo il testo letto (ricerca, copia, testo nascosto del PDF salvato,
     nomi delle lettere della pagina), mai i pixel. Le parole con lo stesso numero restano dove sono; se il numero cambia,
     le nuove parole si distribuiscono sulla riga in proporzione alle lettere e non insegnano lettere alla pagina. */
  function respread(words, text) {
    const toks = String(text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!toks.length) return [];
    if (toks.length === words.length) return words.map((w, k) => (w.t === toks[k] ? w : { ...w, t: toks[k], approx: false }));
    const X0 = words[0].x0,
      X1 = words[words.length - 1].x1,
      nch = words.reduce((n, w) => n + [...w.t].length, 0) || 1;
    const cw = words.reduce((n, w) => n + (w.x1 - w.x0), 0) / nch;
    const gap = words.length > 1 ? words.slice(1).reduce((n, w, k) => n + Math.max(0, w.x0 - words[k].x1), 0) / (words.length - 1) : cw * 0.6;
    const nat = toks.reduce((n, t) => n + [...t].length * cw, 0) + gap * (toks.length - 1),
      k = nat > 0 ? (X1 - X0) / nat : 1;
    let x = X0;
    return toks.map((t, i) => {
      const wd = [...t].length * cw * k,
        c = x + wd / 2;
      const near = words.reduce((a, w) => (Math.abs((w.x0 + w.x1) / 2 - c) < Math.abs((a.x0 + a.x1) / 2 - c) ? w : a), words[0]);
      const nw = { ...near, t, x0: x, x1: x + wd, glue: false, approx: true };
      x += wd + gap * k;
      return nw;
    });
  }
  // nuovo testo per le righe di un blocco della scansione (righe vuote: tolte). Restituisce false se non cambia nulla.
  function applyReading(pi, bk, texts) {
    const pd = md.pageData.get(pi),
      b = pd?.blocks.find(x => x.key === bk);
    if (!b?.scan) return false;
    let changed = false;
    for (let li = b.lines.length - 1; li >= 0; li--) {
      const l = b.lines[li],
        old = l.words.map(w => w.t).join(' '),
        nt = String(texts[li] ?? old)
          .replace(/\s+/g, ' ')
          .trim();
      if (nt === old.replace(/\s+/g, ' ').trim()) continue;
      changed = true;
      const nw = respread(l.words, nt);
      if (!nw.length) {
        b.lines.splice(li, 1);
        b.srcs.splice(li, 1);
        continue;
      }
      l.words = nw;
      l.text = nw.reduce((t, w, i) => t + (i && !w.glue ? ' ' : '') + w.t, '');
      if (b.srcs[li]) b.srcs[li].text = l.text;
    }
    if (!changed) return false;
    md.readFixed.add(pi);
    if (!b.lines.length) pd.blocks = pd.blocks.filter(x => x !== b);
    else {
      b.text = b.lines.map(l => l.text).join(' ');
      b.runs = md.blockRuns(b);
    }
    // ciò che dipendeva dal testo di prima: lettere della pagina, ritagli delle parole, pulizia della carta (se una riga è tolta)
    md.libs.delete(pi);
    md.cross.clear();
    md.sprites.delete(bk);
    md.patches.delete(bk);
    md.patchJobs.delete(bk);
    md.previews.delete(pi);
    if (md.readKey(pi)) {
      const c = cloneRead(pd);
      if (c) READ_CACHE.set(md.readKey(pi), c);
    }
    return true;
  }
  function fixReading(pi, bk) {
    if (md.editing) md.finishEdit();
    const pd = md.pageData.get(pi),
      b = pd?.blocks.find(x => x.key === bk);
    if (!b?.scan) return;
    const its = md.items[pi].filter(i => i.type === 'text' && i.scan?.bk === bk);
    if (its.some(i => md.textOf(i.runs) !== i.scan.text0)) {
      toast('Hai già cambiato questo testo: la lettura si corregge sul testo originale. Annulla le modifiche e riprova.');
      return;
    }
    const rows = b.lines.map(l => {
      const x0 = Math.min(...l.words.map(w => w.x0)),
        x1 = Math.max(...l.words.map(w => w.x1)),
        sz = Math.max(...l.words.map(w => w.size));
      const y0 = Math.min(...l.words.map(w => w.y0 ?? w.base - w.size * 0.9)),
        y1 = Math.max(...l.words.map(w => w.y1 ?? w.base + w.size * 0.25));
      const cv = h('canvas', { class: 'fr-img', 'aria-hidden': 'true' });
      const inp = h('input', {
        class: 'inp fr-inp',
        value: l.words.map(w => w.t).join(' '),
        spellcheck: 'true',
        lang: 'it',
        'aria-label': 'Testo letto della riga',
      });
      return { r: { x0: x0 - sz * 0.2, x1: x1 + sz * 0.2, y0: y0 - sz * 0.15, y1: y1 + sz * 0.15 }, cv, inp };
    });
    const save = () => {
      const ok = applyReading(
        pi,
        bk,
        rows.map(r => r.inp.value),
      );
      m.close();
      if (!ok) return;
      for (const it of its) md.removeItem(it.id); // (testo non cambiato: si ricrea dal blocco corretto al prossimo clic)
      md.selId = null;
      md.commit();
      md.syncUi();
      md.render();
      md.drawProps();
      toast('Lettura corretta: l’immagine resta identica, cambia il testo che si cerca e si copia nel PDF salvato');
    };
    rows.forEach(r =>
      r.inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
        }
      }),
    );
    const m = modal(
      [
        h('h3', {}, 'Correggi la lettura'),
        h(
          'p',
          { class: 'small muted' },
          'Sistema le parole lette male. La pagina non cambia di un pixel: cambia solo il testo che si cerca, si copia e ' +
            'resta nascosto nel PDF salvato. Svuota una riga per toglierla dal testo letto.',
        ),
        h(
          'div',
          { class: 'fr-rows' },
          rows.map(r => h('label', { class: 'fr-row' }, r.cv, r.inp)),
        ),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } },
          h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Annulla'),
          h('button', { class: 'btn primary fr-save', onclick: save }, ic('check', 15), 'Salva la lettura'),
        ),
      ],
      { width: 640, cls: 'fr-modal' },
    );
    setTimeout(() => rows[0]?.inp.focus(), 30);
    // ritagli della scansione accanto a ogni riga (dalla pagina ad alta risoluzione)
    hiFor(pi)
      .then(hi => {
        for (const r of rows) {
          const X0 = Math.max(0, Math.floor(r.r.x0 * hi.s)),
            Y0 = Math.max(0, Math.floor(r.r.y0 * hi.s)),
            X1 = Math.min(hi.w, Math.ceil(r.r.x1 * hi.s)),
            Y1 = Math.min(hi.h, Math.ceil(r.r.y1 * hi.s));
          const W = X1 - X0,
            H = Y1 - Y0;
          if (W < 2 || H < 2) continue;
          const id = new ImageData(W, H);
          for (let y = 0; y < H; y++) id.data.set(hi.rgba.subarray(((Y0 + y) * hi.w + X0) * 4, ((Y0 + y) * hi.w + X1) * 4), y * W * 4);
          r.cv.width = W;
          r.cv.height = H;
          r.cv.getContext('2d').putImageData(id, 0, 0);
        }
      })
      .catch(e => console.warn('ritagli lettura', e));
  }

  function objCut(pi, it) {
    const c = md.objCuts.get(it.key);
    if (c) return c.P;
    const job = { P: null };
    md.objCuts.set(it.key, job);
    job.pr = (async () => {
      // (le righe di una scansione portate da un'altra pagina si ritagliano dalla loro pagina: it.pi0)
      const hi = await hiFor(it.pi0 ?? pi);
      job.P = await (it.pi0 != null ? ScanEdit.inchiostro : ScanEdit.cutout)(hi, { x: it.x0, y: it.y0, w: it.w, h: it.h });
      if (md.viewer.page - 1 === pi && !md.editing) md.render();
      schedulePreview(pi);
    })().catch(e => console.warn('oggetto', e));
    return null;
  }
  // margine destro del testo della pagina (fin dove una riga può allungarsi senza andare a capo)
  // (il margine destro della pagina è come quello sinistro del testo, se non c'è già testo più a destra)
  const textRight = pi => {
    const bs = md.pageData.get(pi)?.blocks || [],
      W = md.viewer.vw || 595;
    if (!bs.length) return null;
    const r = Math.max(...bs.map(b => b.x + b.w)),
      l = Math.min(...bs.map(b => b.x));
    return Math.min(W - 12, Math.max(r, W - l));
  };
  function ensureComp(pi, it) {
    if (!scanOk(it)) return;
    const sig = compSig(it),
      c = md.comps.get(it.id);
    if (c && c.sig === sig) return;
    const job = { sig, P: null };
    md.comps.set(it.id, job);
    // (righe passate da un'altra pagina: lettere e pixel sono di quella, e si scrivono su fondo trasparente)
    const da = it.scan.pi0 ?? pi;
    job.pr = (async () => {
      const L0 = await libFor(da);
      if (!L0) return;
      const L = await withOthers(da, L0, md.textOf(it.runs)),
        hi = await hiFor(da);
      const P = await ScanEdit.rewrite(hi, L, it.scan.lines, md.textOf(it.runs), {
        box: it.scan.box,
        wrap: it.scan.wrap,
        align: it.scan.align,
        st: it.scan.st,
        dx: it.x - it.scan.x0,
        dy: it.y - it.scan.y0,
        sty: scanSty(it),
        maxR: textRight(da),
        reflow: !!it.scan.reflow,
        also: da === pi ? zoneDi(altriSpostati(it)) : [],
        sprite: da !== pi,
      });
      if (md.comps.get(it.id) !== job) {
        if (P) URL.revokeObjectURL(P.url);
        return;
      }
      job.P = P || { none: true };
      if (md.viewer.page - 1 === pi && !md.editing) md.render();
      schedulePreview(pi);
    })().catch(e => {
      console.warn('riscrittura della scansione', e);
    });
  }

  // nell'anteprima della pagina finiscono solo le modifiche al testo del documento (che devono sostituire l'originale);
  // le caselle aggiunte restano sopra la pagina, libere, e diventano parte del PDF solo al salvataggio
  const baked = i => i.type === 'text' && !!i.srcs?.length;
  const textSig = pi =>
    JSON.stringify([
      md.items[pi].filter(baked).map(i => [i.id, i.x, i.y, i.layout, i.srcs?.length, md.patches.has(i.blockKey), compOf(i)?.url || null]),
      md.oggettiDa(pi).map(i => i.key),
      md.items[pi].filter(i => i.type === 'pdfobj' && !i.del).map(i => [i.key, i.x, i.y, i.w, i.h]),
      md.items[pi].filter(i => i.type === 'grid' && i.fondi).map(i => [i.id, md.fondiDi(i)]),
      md
        .underOf(md.items[pi], md.items[pi].filter(baked))
        .map(o => [o.id, o.x, o.y, o.w, o.h, o.x1, o.y1, o.x2, o.y2, o.color, o.fill, o.stroke, o.points?.length]),
    ]);

  function schedulePreview(pi) {
    clearTimeout(md.pvTimer);
    md.pvTimer = setTimeout(() => buildPreview(pi).catch(e => console.warn('anteprima', e)), 150);
  }
  async function buildPreview(pi) {
    // (anche un'immagine o una tabella partita da qui: al suo posto di prima l'anteprima ha il vuoto)
    const has = md.items[pi].some(baked) || md.oggettiDa(pi).length > 0 || md.items[pi].some(i => i.type === 'pdfobj' && !i.del);
    const cur = md.previews.get(pi);
    if (!has) {
      if (cur) {
        md.previews.delete(pi);
        try {
          cur.doc.destroy();
        } catch {}
        if (md.viewer.page - 1 === pi) md.viewer.render();
      }
      return;
    }
    const sig = textSig(pi);
    if (cur && cur.sig === sig) return;
    const gen = ++md.pvGen;
    const lib = await md.getSrcLib();
    const tmp = await PDFDocument.create();
    const [cp] = await tmp.copyPages(lib, [pi]);
    tmp.addPage(cp);
    {
      const M = md.items[pi].filter(x => x.type === 'mask' && x.orig);
      if (M.length)
        try {
          PT.removeLines(
            tmp,
            0,
            await md.pageVT(pi),
            M.map(x => x.orig),
          );
        } catch (e) {
          console.warn('linee della tabella', e);
        }
    }
    await md.togliDalPosto(tmp, 0, pi);
    // (le immagini e le tabelle spostate con il testo sono nell'anteprima, sotto il testo delle loro celle)
    await md.oggettiSotto(tmp, 0, pi);
    md.fondiSotto(tmp, 0, pi);
    const out = await md.applyTextItems(tmp, 0, pi, { onlyBaked: true });
    const bytes = await tmp.save();
    if (gen !== md.pvGen || textSig(pi) !== sig) return;
    const pdoc = await pdfDocument({ data: bytes, isEvalSupported: false }).promise;
    const old = md.previews.get(pi);
    md.previews.set(pi, { sig, doc: pdoc, res: out.res });
    if (old)
      setTimeout(() => {
        try {
          old.doc.destroy();
        } catch {}
      }, 2000);
    if (md.viewer.page - 1 === pi) md.viewer.render();
    md.syncUi();
    if (!md.editing) md.drawProps();
  }
  const ghostPage = pi => {
    const p = md.previews.get(pi);
    return !!p && p.sig === textSig(pi) && md.viewer.rendered === pi + 1 && md.viewer.renderedKey === p.sig;
  };

  Object.assign(md, {
    richEl,
    runSpan,
    defaultRun,
    rememberStyle,
    readRuns,
    computeLayout,
    relayout,
    convertBlock,
    untouched,
    scanOk,
    scanSty,
    compOf,
    ordineDisegno,
    spriteOf,
    spriteGet,
    isDrag,
    hiFor,
    libFor,
    withOthers,
    fixReading,
    objCut,
    textRight,
    ensureComp,
    baked,
    textSig,
    schedulePreview,
    ghostPage,
  });
}
