import { loadLib, saveDoc } from '../avvio.js';
import { PDFLib } from '../librerie.js';
import { fondi, fondiFlussi } from './flusso.js';
import { riordinaPagine, spazza } from '../pdf-pagine.js';
/* Passaggi › rifare un passaggio su una base diversa.
   Un passaggio ha portato il documento da «prima» a «loro». La base ora è un'altra, «nostro» (manca un passaggio che stava
   prima, o è stato cambiato): si parte da «loro», che ha già tutto il lavoro fatto, e si riporta solo ciò che è cambiato fra
   «prima» e «nostro»: pagine in più, in meno o in un altro ordine, rotazione, disegno della pagina, immagini, commenti, campi.
   Dove tutti e due hanno cambiato la stessa cosa è un conflitto: lo si dice, senza indovinare. */
const N = x => PDFLib.PDFName.of(x);
const SALTA = new Set(['/Parent', '/P', '/Popup', '/StructParent', '/StructParents', '/Length', '/Metadata', '/PieceInfo', '/LastModified', '/B']);
const RIQUADRI = ['MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox'];
// gli strumenti che spostano, tolgono e aggiungono pagine intere: il contenuto resta quello
export const DI_PAGINE = new Set(['ordina', 'ruota', 'unisci', 'dividi']);

function impronta(u) {
  let a = 0xdeadbeef ^ u.length,
    b = 0x41c6ce57;
  for (let i = 0; i < u.length; i++) {
    a = Math.imul(a ^ u[i], 2654435761);
    b = Math.imul(b ^ u[i], 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
const testo = new TextEncoder();

// un documento aperto, con l'impronta di ogni oggetto (uguale in due file diversi se il contenuto è uguale)
const leggi = async bytes => analizza(await loadLib(bytes));
// lo stesso, ma solo da guardare: rifacendo più passaggi di fila ogni versione si apre una volta (letti: byte → documento)
function guarda(bytes, letti) {
  if (!letti.has(bytes)) letti.set(bytes, leggi(bytes));
  return letti.get(bytes);
}
function analizza(pdf) {
  const { PDFRef, PDFDict, PDFArray, PDFStream, PDFPageLeaf } = PDFLib,
    ctx = pdf.context,
    memo = new Map();
  const di = o => {
    if (o == null) return '';
    if (o instanceof PDFRef) {
      if (!memo.has(o)) {
        memo.set(o, '~');
        const s = di(ctx.lookup(o));
        memo.set(o, s.length > 40 ? impronta(testo.encode(s)) : s);
      }
      return memo.get(o);
    }
    if (o instanceof PDFPageLeaf) return 'pagina';
    if (o instanceof PDFStream) return di(o.dict) + impronta(o.getContents());
    if (o instanceof PDFDict)
      return `<${o
        .entries()
        .map(([k, v]) => [k.toString(), v])
        .filter(([k]) => !SALTA.has(k))
        .sort((x, y) => (x[0] < y[0] ? -1 : 1))
        .map(([k, v]) => k + ':' + di(v))
        .join(' ')}>`;
    if (o instanceof PDFArray) return `[${o.asArray().map(di).join(' ')}]`;
    return o.toString();
  };
  const pagine = pdf.getPages().map(p => {
    const v = k => p.node.getInheritableAttribute(N(k)) ?? p.node.get(N(k)),
      c = ctx.lookup(v('Contents'));
    return {
      p,
      v,
      flussi: c instanceof PDFArray ? c.asArray() : c ? [v('Contents')] : [],
      rot: p.getRotation().angle,
    };
  });
  for (const x of pagine) {
    x.disegno = x.flussi.map(di).join(' ');
    x.riquadri = RIQUADRI.map(k => di(x.v(k))).join(' ');
    x.risorse = di(x.v('Resources'));
    x.note = di(x.v('Annots'));
  }
  return { pdf, ctx, di, pagine, campi: di(pdf.catalog.get(N('AcroForm'))) };
}
const uguali = (x, y) => x.disegno === y.disegno && x.riquadri === y.riquadri && x.risorse === y.risorse && x.note === y.note;

/* di quale pagina di «prima» è ogni pagina di «dopo» (null: nuova). Gli strumenti che lavorano dentro le pagine le tengono
   nello stesso ordine; gli altri si riconoscono dal contenuto, preferendo la pagina che viene dopo quella precedente */
function mappa(prima, dopo, tool) {
  if (!DI_PAGINE.has(tool) && prima.pagine.length === dopo.pagine.length) return dopo.pagine.map((_, i) => i);
  const chi = new Map();
  prima.pagine.forEach((x, i) => {
    const k = x.disegno + '|' + x.riquadri;
    chi.has(k) ? chi.get(k).push(i) : chi.set(k, [i]);
  });
  const presi = new Set();
  let ultima = -1;
  return dopo.pagine.map(x => {
    const l = chi.get(x.disegno + '|' + x.riquadri);
    if (!l) return null;
    const liberi = l.filter(i => !presi.has(i)),
      i = liberi.includes(ultima + 1) ? ultima + 1 : (liberi[0] ?? l[0]);
    presi.add(i);
    return (ultima = i);
  });
}
export async function mappaPagine(prima, dopo, tool, letti = new Map()) {
  return mappa(await guarda(prima, letti), await guarda(dopo, letti), tool);
}

/* il documento su cui si rifà un passaggio, rispetto a quello su cui era stato fatto. corr: per ogni pagina di «adesso», quale
   di «prima» è. → { ferme: le pagine rimaste identiche, gemella: per ogni pagina nuova, una identica che c'era già (o null) } */
export async function cheCosaResta(prima, adesso, corr, letti) {
  const B = await guarda(prima, letti),
    O = await guarda(adesso, letti),
    stessa = (x, y) => uguali(x, y) && x.rot === y.rot;
  return {
    ferme: new Set(B.campi === O.campi ? corr.flatMap((b, i) => (b != null && stessa(B.pagine[b], O.pagine[i]) ? [i] : [])) : []),
    gemella: corr.map((b, i) => {
      const g = b == null ? corr.findIndex((c, j) => c != null && stessa(O.pagine[i], O.pagine[j])) : -1;
      return g < 0 ? null : g;
    }),
  };
}

// come sta ogni pagina: { rot, media, crop }
export async function misure(bytes, letti) {
  const d = await guarda(bytes, letti),
    lati = x => (x instanceof PDFLib.PDFArray ? x.asArray().map(n => d.ctx.lookup(n)?.asNumber?.() ?? 0) : null);
  return d.pagine.map(x => {
    const media = lati(d.ctx.lookup(x.v('MediaBox'))) || [0, 0, 612, 792];
    return { rot: ((x.rot % 360) + 360) % 360, media, crop: lati(d.ctx.lookup(x.v('CropBox'))) || media };
  });
}

/* prima, nostro, loro: byte dei PDF; corr: per ogni pagina di «nostro», quale pagina di «prima» è (null: non c'era).
   → { bytes, corr: per ogni pagina del risultato quale pagina di «loro» è, conflitti: pagine di «loro» rimaste com'erano,
       tutto: true se il conflitto riguarda il documento intero } */
export async function unisci({ prima, nostro, loro, corr, tool, letti = new Map() }) {
  const { PDFDict, PDFArray, PDFRef, PDFRawStream, decodePDFRawStream } = PDFLib;
  const [B, O, T] = [await guarda(prima, letti), await guarda(nostro, letti), await leggi(loro)],
    ctx = T.ctx,
    mt = mappa(B, T, tool),
    conflitti = new Set();
  const inNostro = new Map(); // pagina di «prima» → pagina di «nostro»
  corr.forEach((b, o) => b != null && !inNostro.has(b) && inNostro.set(b, o));
  const nuove = mt.some(b => b == null);
  // pagine che «loro» ha rifatto da capo (più pagine per foglio…): non si sa che cosa sia finito dove
  if (!DI_PAGINE.has(tool) && nuove) {
    const usate = new Set(mt),
      cambia = B.pagine.some((x, b) => !usate.has(b) && (!inNostro.has(b) || !uguali(x, O.pagine[inNostro.get(b)]) || x.rot !== O.pagine[inNostro.get(b)].rot));
    if (cambia || corr.some(b => b == null)) return { conflitti: T.pagine.map((_, i) => i + 1), tutto: true };
  }

  /* —— ciò che si copia da «nostro»: le pagine che ci sono anche in «loro» restano quelle —— */
  const copia = PDFLib.PDFObjectCopier.for(O.ctx, ctx),
    vuoto = ctx.register(PDFLib.PDFNull);
  const dove = new Map(); // pagina di «nostro» → pagine di «loro»
  mt.forEach((b, t) => {
    const o = b == null ? undefined : inNostro.get(b);
    if (o != null) (dove.get(o) || dove.set(o, []).get(o)).push(t);
  });
  O.pagine.forEach((x, o) => copia.traversedObjects.set(x.p.ref, dove.has(o) ? T.pagine[dove.get(o)[0]].p.ref : vuoto));
  // le pagine che tornano (le aveva tolte il passaggio che non c'è più)
  const tornate = new Map();
  corr.forEach((b, o) => {
    if (b != null) return;
    const leaf = O.pagine[o].p.node.clone(O.ctx);
    for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
      const v = O.pagine[o].v(k);
      if (v && !leaf.has(N(k))) leaf.set(N(k), v);
    }
    leaf.delete(N('Parent'));
    leaf.delete(N('StructParents'));
    const ref = ctx.nextRef();
    copia.traversedObjects.set(O.pagine[o].p.ref, ref);
    tornate.set(o, { leaf, ref });
  });
  for (const x of tornate.values()) {
    const nuova = PDFLib.PDFPageLeaf.fromMapWithContext(new Map(), ctx);
    for (const [k, v] of x.leaf.entries()) nuova.set(k, copia.copy(v));
    ctx.assign(x.ref, nuova);
    x.p = PDFLib.PDFPage.of(nuova, x.ref, T.pdf);
  }

  /* —— dentro le pagine —— */
  const scritto = (d, x) => {
    let s = '';
    for (const r of x.flussi) {
      const st = d.ctx.lookup(r);
      if (!(st instanceof PDFRawStream)) continue;
      const u = decodePDFRawStream(st).decode();
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
      s += '\n';
    }
    return s;
  };
  const adatta = (t, b, o) => {
    const x = T.pagine[t],
      y = B.pagine[b],
      z = O.pagine[o],
      nodo = x.p.node;
    if (z.rot !== y.rot) x.p.setRotation(PDFLib.degrees((((x.rot + z.rot - y.rot) % 360) + 360) % 360));
    if (uguali(y, z)) return true;
    const da = []; // cambiamenti da fare, tutti insieme solo se nessuno è in conflitto
    if (y.riquadri !== z.riquadri) {
      if (x.riquadri === y.riquadri) da.push(() => RIQUADRI.forEach(k => (z.v(k) ? nodo.set(N(k), copia.copy(z.v(k))) : nodo.delete(N(k)))));
      else if (x.riquadri !== z.riquadri) return false;
    }
    let disegno = null;
    if (y.disegno !== z.disegno && x.disegno !== z.disegno) {
      if (x.disegno === y.disegno) da.push(() => nodo.set(N('Contents'), ctx.obj(z.flussi.map(r => copia.copy(r)))));
      else {
        disegno = fondiFlussi(scritto(B, y), scritto(O, z), scritto(T, x));
        if (disegno == null) return false;
        const u = new Uint8Array(disegno.length);
        for (let i = 0; i < u.length; i++) u[i] = disegno.charCodeAt(i);
        da.push(() => nodo.set(N('Contents'), ctx.obj([ctx.register(ctx.flateStream(u))])));
      }
    }
    if (y.risorse !== z.risorse) {
      // voce per voce (caratteri, immagini…): entra ciò che serve al disegno di «nostro», esce ciò che non serve più
      const voci = (d, v) => {
        const R = d.ctx.lookup(v('Resources')),
          m = new Map();
        if (R instanceof PDFDict)
          for (const [k, g] of R.entries()) {
            const G = d.ctx.lookup(g);
            if (G instanceof PDFDict) for (const [n, w] of G.entries()) m.set(k.toString() + ' ' + n.toString(), w);
          }
        return m;
      };
      const vb = voci(B, y.v),
        vo = voci(O, z.v),
        vt = voci(T, x.v),
        usa = disegno ?? (x.disegno === y.disegno ? scritto(O, z) : scritto(T, x)),
        serve = k => new RegExp(k.split(' ')[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![^\\s()<>[\\]{}/%])').test(usa),
        metti = [],
        togli = [];
      for (const [k, w] of vo) {
        const h = O.di(w);
        if (h === B.di(vb.get(k))) continue;
        // «loro» l'ha tolta (per esempio un'immagine oscurata): non torna di nascosto. Se il disegno la vuole ancora, si chiede
        if (vb.has(k) && !vt.has(k)) {
          if (serve(k)) return false;
          continue;
        }
        const c = vt.has(k) ? T.di(vt.get(k)) : '';
        if (c === h) continue;
        // un carattere cambiato da tutti e due: quello di «loro» ha già le lettere di prima e quelle nuove
        if (c && c !== B.di(vb.get(k))) {
          if (k.startsWith('/Font ')) continue;
          return false;
        }
        metti.push([k, w]);
      }
      for (const k of vb.keys()) if (!vo.has(k) && vt.has(k) && !serve(k)) togli.push(k);
      da.push(() => {
        // le risorse possono essere le stesse per più pagine: questa pagina ne ha una copia sua
        const R0 = ctx.lookup(x.v('Resources')),
          R = R0 instanceof PDFDict ? R0.clone(ctx) : ctx.obj({}),
          mie = new Set();
        const gruppo = k => {
          if (!mie.has(k)) {
            const g = R.lookup(N(k));
            R.set(N(k), g instanceof PDFDict ? g.clone(ctx) : ctx.obj({}));
            mie.add(k);
          }
          return R.lookup(N(k));
        };
        const parti = k => k.split(' ').map(s => PDFLib.PDFName.of(s.slice(1)).toString().slice(1));
        for (const [k, w] of metti) gruppo(parti(k)[0]).set(N(parti(k)[1]), copia.copy(w));
        for (const k of togli) gruppo(parti(k)[0]).delete(N(parti(k)[1]));
        nodo.set(N('Resources'), R);
      });
    }
    if (y.note !== z.note && x.note !== z.note && !campiNuovi) {
      const lista = (d, v) => {
        const a = d.ctx.lookup(v('Annots'));
        return a instanceof PDFArray ? a.asArray() : [];
      };
      const lo = lista(O, z.v),
        lt = lista(T, x.v),
        r = fondi(lista(B, y.v).map(B.di), lo.map(O.di), lt.map(T.di));
      if (!r) return false;
      da.push(() => {
        const ho = lo.map(O.di),
          ht = lt.map(T.di);
        const l = r.map(k => (ht.includes(k) ? lt[ht.indexOf(k)] : copia.copy(lo[ho.indexOf(k)])));
        l.length ? nodo.set(N('Annots'), ctx.obj(l)) : nodo.delete(N('Annots'));
      });
    }
    da.forEach(f => f());
    return true;
  };
  // i campi compilabili cambiano tutti insieme (il modulo e i riquadri sulle pagine sono la stessa cosa)
  const campiNuovi = B.campi !== O.campi && T.campi !== O.campi;
  if (campiNuovi && (T.campi !== B.campi || mt.some((b, t) => b != null && T.pagine[t].note !== B.pagine[b].note)))
    return { conflitti: T.pagine.map((_, i) => i + 1), tutto: true };

  const tieni = []; // le pagine di «loro» che restano
  T.pagine.forEach((x, t) => {
    const b = mt[t];
    if (b == null) return tieni.push(t);
    const o = inNostro.get(b);
    if (o == null) return; // c'era solo per via del passaggio che non c'è più
    tieni.push(t);
    if (!adatta(t, b, o)) conflitti.add(t + 1);
    if (campiNuovi) {
      const a = O.pagine[o].v('Annots');
      a ? x.p.node.set(N('Annots'), copia.copy(a)) : x.p.node.delete(N('Annots'));
    }
  });
  const catalogo = T.pdf.catalog;
  if (campiNuovi) {
    const f = O.pdf.catalog.get(N('AcroForm'));
    f ? catalogo.set(N('AcroForm'), copia.copy(f)) : catalogo.delete(N('AcroForm'));
  } else if (tornate.size) riprendiCampi(O, T, copia, [...tornate.keys()]);

  /* —— l'ordine: quello di chi l'ha cambiato; le pagine che ha solo l'altro vanno dopo quella che le precedeva —— */
  const crescente = l => l.every((x, i) => !i || l[i - 1] < x),
    noto = tieni.map(t => mt[t]).filter(b => b != null),
    guidaNostro = crescente(noto) && !crescente(corr.filter(b => b != null));
  let ordine = []; // { t } di «loro», { o } tornata da «nostro»
  const dopo = (el, prima) => {
    const i = prima ? ordine.findIndex(x => x.t === prima.t && x.o === prima.o) : -1;
    ordine.splice(i + 1, 0, el);
  };
  if (guidaNostro) {
    corr.forEach((b, o) => {
      if (tornate.has(o)) ordine.push({ o });
      else {
        const t = tieni.find(x => mt[x] === b);
        if (t != null) ordine.push({ t });
      }
    });
    tieni.forEach((t, i) => ordine.some(x => x.t === t) || dopo({ t }, i ? { t: tieni[i - 1] } : null));
  } else {
    ordine = tieni.map(t => ({ t }));
    let prec = null;
    corr.forEach((b, o) => {
      if (tornate.has(o)) {
        dopo({ o }, prec);
        prec = { o };
      } else {
        const t = tieni.findLast(x => mt[x] === b);
        if (t != null) prec = { t };
      }
    });
  }
  const via = T.pagine.filter((_, t) => !tieni.includes(t)).map(x => x.p);
  if (via.length || tornate.size || !crescente(ordine.map(x => x.t))) {
    riordinaPagine(
      T.pdf,
      ordine.map(x => (x.t != null ? T.pagine[x.t].p : tornate.get(x.o).p)),
    );
  }
  spazza(T.pdf, via);
  const bytes = await saveDoc(T.pdf);
  letti.delete(prima);
  letti.set(bytes, analizza(T.pdf)); // è il «nostro» del passaggio dopo
  return { bytes, corr: ordine.map(x => x.t ?? null), conflitti: [...conflitti] };
}

// i campi delle pagine che tornano, se il modulo non ne ha già con quel nome
function riprendiCampi(O, T, copia, pagine) {
  const { PDFDict, PDFArray } = PDFLib,
    radici = new Set();
  for (const o of pagine) {
    const a = O.ctx.lookup(O.pagine[o].v('Annots'));
    if (!(a instanceof PDFArray)) continue;
    for (let r of a.asArray()) {
      let d = O.ctx.lookup(r);
      if (!(d instanceof PDFDict) || d.lookup(N('Subtype'))?.toString() !== '/Widget') continue;
      for (let i = 0; i < 20 && d.get(N('Parent')); i++) d = O.ctx.lookup((r = d.get(N('Parent'))));
      radici.add(r);
    }
  }
  const fo = O.pdf.catalog.lookup(N('AcroForm'));
  if (!radici.size || !(fo instanceof PDFDict)) return;
  let ft = T.pdf.catalog.lookup(N('AcroForm'));
  if (!(ft instanceof PDFDict)) {
    ft = T.ctx.obj({});
    for (const [k, v] of fo.entries()) if (k.toString() !== '/Fields') ft.set(k, copia.copy(v));
    T.pdf.catalog.set(N('AcroForm'), T.ctx.register(ft));
  }
  const campi = ft.lookup(N('Fields')) instanceof PDFArray ? ft.lookup(N('Fields')).asArray() : [],
    nome = (d, r) => d.lookup(r)?.get?.(N('T'))?.toString(),
    presenti = new Set(campi.map(r => nome(T.ctx, r)));
  ft.set(N('Fields'), T.ctx.obj([...campi, ...[...radici].filter(r => !presenti.has(nome(O.ctx, r))).map(r => copia.copy(r))]));
}

/* che cosa ha fatto un passaggio, pagina per pagina: { dove: [{ n, da, nuova, spostata }], tolte, tot, era }, dove n è la pagina
   di «dopo» (da 1) e da la stessa pagina in «prima» (null se non c'era); tolte: le pagine di «prima» che non ci sono più;
   era e giri: per ogni pagina di «dopo», quella di «prima» e di quanto è girata */
export async function cambiate(prima, dopo, tool) {
  const letti = new Map(),
    a = await guarda(prima, letti),
    b = await guarda(dopo, letti),
    m = mappa(a, b, tool),
    ferme = crescenti(m),
    dove = [];
  m.forEach((da, i) => {
    const x = b.pagine[i],
      y = a.pagine[da];
    const spostata = da != null && !ferme.has(i);
    if (da == null || spostata || !uguali(y, x) || y.rot !== x.rot) dove.push({ n: i + 1, da: da == null ? null : da + 1, nuova: da == null, spostata });
  });
  const viste = new Set(m);
  const tolte = a.pagine.map((_, i) => i + 1).filter(n => !viste.has(n - 1));
  return {
    dove,
    tolte,
    tot: b.pagine.length,
    era: m.map(da => (da == null ? null : da + 1)),
    giri: m.map((da, i) => (da == null ? 0 : (b.pagine[i].rot - a.pagine[da].rot + 360) % 360)),
  };
}
// le posizioni della sequenza crescente più lunga: le pagine che sono rimaste in ordine (le altre si sono spostate)
function crescenti(m) {
  const code = [], // per ogni lunghezza, la posizione dell'ultimo elemento più piccolo
    prec = [];
  m.forEach((x, i) => {
    if (x == null) return;
    let k = code.findIndex(j => m[j] >= x);
    if (k < 0) k = code.length;
    prec[i] = k ? code[k - 1] : null;
    code[k] = i;
  });
  const r = new Set();
  for (let i = code.at(-1); i != null; i = prec[i]) r.add(i);
  return r;
}
