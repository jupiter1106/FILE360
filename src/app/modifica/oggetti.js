import { pageTransform } from '../attrezzi-pdf.js';
import { renderPageCanvas } from '../avvio.js';
import { PDFDocument, degrees, pdfDocument, pdfjsLib } from '../librerie.js';
import { PT } from '../testo-pdf.js';
/* ---------- Modifica PDF: le immagini, le tabelle e i disegni del corpo della pagina (come in Word) ----------
   Un'immagine, una tabella o un disegno (una linea, un riquadro) che sta fra i paragrafi si sposta con il testo: scende
   quando il testo sopra si allunga, sale quando si accorcia e, se non sta più, passa alla pagina dopo intero. Al primo
   spostamento diventa un elemento della pagina («pdfobj»): al suo posto di prima i suoi disegni e le sue immagini si
   tolgono dal PDF (PT.removeInside) e al posto nuovo si disegna il suo ritaglio della pagina originale SENZA testo. Il
   testo delle celle di una tabella resta testo modificabile, cella per cella: segue la sua tabella (seguiCelle), anche
   nella pagina dopo. Un clic su un'immagine o un disegno del documento lo sceglie (gesti.js): si sposta fra i paragrafi,
   si ingrandisce o si toglie, e il testo intorno si sistema (flusso.js).
   Le linee e le cornici dell'intestazione e del piè di pagina servono anche alle pagine aggiunte (flusso-pagine.js). */

export function modificaOggetti(md) {
  const pronti = new Map(),
    elenchi = new Map(),
    foto = new Map(),
    pagine = new Map();

  /* i disegni della pagina, dall'elenco delle sue operazioni: [{ x0, y0, x1, y1, k: 'img' | 'tratto' | 'modulo', dentro,
     piena }] in punti dall'alto (dentro = sta in un modulo grande: non si toglie dal contenuto della pagina; piena: il
     colore di un tratto riempito, es. lo sfondo di una cella), e la sua vista */
  function disegni(pi) {
    if (!elenchi.has(pi))
      elenchi.set(
        pi,
        (async () => {
          const page = await md.doc.pdfjs.getPage(pi + 1),
            vp = page.getViewport({ scale: 1 }),
            ops = await page.getOperatorList(),
            O = pdfjsLib.OPS,
            mul = pdfjsLib.Util.transform,
            box = (q, m) => {
              const [x0, y0, x1, y1] = pdfjsLib.Util.getAxialAlignedBoundingBox(q, m);
              return { x0, y0, x1, y1 };
            },
            area = vp.width * vp.height,
            DIPINGE = new Set([O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]),
            RIEMPIE = new Set([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]),
            esa = c =>
              typeof c === 'string'
                ? c
                : c && c.length >= 3
                  ? '#' +
                    [0, 1, 2]
                      .map(k =>
                        Math.round(Math.max(0, Math.min(255, c[k])))
                          .toString(16)
                          .padStart(2, '0'),
                      )
                      .join('')
                  : '#000000',
            IMG = new Set([O.paintImageXObject, O.paintJpegXObject, O.paintInlineImageXObject, O.paintImageMaskXObject]),
            out = [],
            stack = [];
          let m = vp.transform,
            fc = '#000000',
            lw = 1,
            grandi = 0,
            salta = 0;
          for (let i = 0; i < ops.fnArray.length; i++) {
            const fn = ops.fnArray[i],
              a = ops.argsArray[i];
            if (salta) {
              // (dentro un modulo piccolo, già preso intero)
              if (fn === O.paintFormXObjectBegin) salta++;
              else if (fn === O.paintFormXObjectEnd) salta--;
              continue;
            }
            if (fn === O.save) stack.push([m, lw, false, fc]);
            else if (fn === O.restore) [m, lw, , fc = fc] = stack.pop() || [m, lw];
            else if (fn === O.setFillRGBColor) fc = esa(a);
            else if (fn === O.transform) m = mul(m, a);
            else if (fn === O.setLineWidth) lw = a?.[0] ?? lw;
            else if (fn === O.paintFormXObjectBegin) {
              const mm = a?.[0] ? mul(m, a[0]) : m,
                b = a?.[1] ? box(a[1], mm) : null;
              // un modulo piccolo è un disegno solo (un logo); in uno grande (spesso tutta la pagina) si guarda dentro
              if (b && (b.x1 - b.x0) * (b.y1 - b.y0) < area * 0.4) {
                out.push({ ...b, k: 'modulo', dentro: grandi > 0 });
                salta = 1;
              } else {
                stack.push([m, lw, true, fc]);
                m = mm;
                grandi++;
              }
            } else if (fn === O.paintFormXObjectEnd) {
              const s = stack.pop();
              if (s) [m, lw, , fc = fc] = s;
              grandi = Math.max(0, grandi - 1);
            } else if (fn === O.constructPath) {
              // (un percorso che ritaglia non si vede)
              if (!DIPINGE.has(ops.fnArray[i + 1])) continue;
              const [x0, x1, y0, y1] = a[2] || [],
                s = Math.hypot(m[0], m[1]) || 1,
                p = ((lw || 1) * s) / 2;
              if (![x0, x1, y0, y1].every(isFinite)) continue;
              const b = box([x0, y0, x1, y1], m);
              const piena = RIEMPIE.has(ops.fnArray[i + 1]) ? fc : null,
                q = piena && ops.fnArray[i + 1] !== O.fillStroke && ops.fnArray[i + 1] !== O.eoFillStroke ? 0 : p;
              out.push({ x0: b.x0 - q, y0: b.y0 - q, x1: b.x1 + q, y1: b.y1 + q, k: 'tratto', dentro: grandi > 0, piena });
            } else if (IMG.has(fn)) {
              const b = box([0, 0, 1, 1], m);
              if (b.x1 - b.x0 > 2 && b.y1 - b.y0 > 2) out.push({ ...b, k: 'img', dentro: grandi > 0 });
            }
          }
          pronti.set(pi, { vp, out });
          return { vp, out };
        })().catch(e => {
          console.warn('disegni della pagina', e);
          elenchi.delete(pi);
          return { vp: null, out: [] };
        }),
      );
    return elenchi.get(pi);
  }

  /* gli oggetti del corpo della pagina (fra l'intestazione e il piè di pagina): le tabelle, con il testo delle loro celle, e
     i gruppi di disegni vicini che non toccano il testo. Si calcolano alla lettura della pagina (lettura.js) */
  async function oggettiDelCorpo(pi, blocks, tables) {
    const { vp, out } = await disegni(pi);
    if (!vp || vp.rotation % 360 || !out.length) return [];
    const W = vp.width,
      H = vp.height,
      sopra = (a, b, t = 0) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > t && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > t,
      dentro = (a, b, t = 3) => a.x0 >= b.x0 - t && a.x1 <= b.x1 + t && a.y0 >= b.y0 - t && a.y1 <= b.y1 + t,
      testi = blocks
        .filter(b => b.box && b.srcs?.length)
        .map(b => ({ key: b.key, x0: b.box.x, x1: b.box.x + b.box.w, y0: b.y, y1: b.y + b.h, cell: !!b.cell })),
      corpo = a => a.y0 > H * 0.12 && a.y1 < H * 0.9,
      grande = a => (a.x1 - a.x0) * (a.y1 - a.y0) > W * H * 0.4,
      res = [],
      usati = new Set();
    // le tabelle: le loro linee, i loro riempimenti e il testo delle celle
    for (const T of tables || []) {
      const t = { x0: T.x0, y0: T.y0, x1: T.x1, y1: T.y1 };
      if (!corpo(t)) continue;
      const suoi = out.filter(a => !usati.has(a) && dentro(a, t));
      suoi.forEach(a => usati.add(a));
      const b = unisci([t, ...suoi]);
      // (un pezzo di un modulo grande non si toglie dalla pagina, e una tabella che passa sotto il testo resta)
      const fisso = suoi.some(a => a.dentro) || testi.some(q => !q.cell && sopra(q, b, 1) && !dentro(q, b, 1));
      res.push({ ...b, tab: true, fisso, testi: testi.filter(q => dentro(q, b, 2)).map(q => q.key) });
    }
    // i disegni: vicini fra loro (2 punti) diventano un oggetto solo
    const liberi = out.filter(a => !usati.has(a) && corpo(a) && !grande(a) && !testi.some(q => sopra(q, a, 0.5)));
    const gruppi = [];
    for (const a of liberi) {
      const vicini = gruppi.filter(g => sopra({ x0: g.x0 - 2, y0: g.y0 - 2, x1: g.x1 + 2, y1: g.y1 + 2 }, a, -0.01));
      const g = unisci([a, ...vicini]);
      g.parti = [a, ...vicini.flatMap(v => v.parti)];
      for (const v of vicini) gruppi.splice(gruppi.indexOf(v), 1);
      gruppi.push(g);
    }
    for (const g of gruppi) {
      // (un gruppo cresciuto fin sopra il testo, o fatto di pezzi di un modulo grande, resta dov'è)
      if (testi.some(q => sopra(q, g, 0.5)) || g.parti.some(a => a.dentro)) continue;
      res.push({ x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1, img: g.parti.some(a => a.k !== 'tratto'), testi: [] });
    }
    return res.map((o, n) => {
      const [l, b] = vp.convertToPdfPoint(o.x0, o.y1),
        [r, t] = vp.convertToPdfPoint(o.x1, o.y0);
      return { ...o, key: `o${pi}:${n}`, pdf: { left: Math.min(l, r), bottom: Math.min(b, t), right: Math.max(l, r), top: Math.max(b, t) } };
    });
  }
  const unisci = L => ({
    x0: Math.min(...L.map(a => a.x0)),
    y0: Math.min(...L.map(a => a.y0)),
    x1: Math.max(...L.map(a => a.x1)),
    y1: Math.max(...L.map(a => a.y1)),
  });

  // l'oggetto `o` della pagina pi diventa un elemento che si sposta (il testo delle sue celle resta testo: lo segue)
  function prendiOggetto(pi, o) {
    const gia = md.items.flat().find(x => x.type === 'pdfobj' && x.key === o.key);
    if (gia) return gia;
    if (o.fisso) return null;
    const w = o.x1 - o.x0,
      hh = o.y1 - o.y0,
      it = {
        id: md.nid(),
        type: 'pdfobj',
        key: o.key,
        pi0: pi,
        tab: !!o.tab,
        src: { x: o.x0, y: o.y0, w, h: hh },
        pdf: o.pdf,
        x: o.x0,
        y: o.y0,
        w,
        h: hh,
        flusso: true,
      };
    const L = md.items[pi],
      celle = [];
    for (const k of o.testi) {
      const t = L.find(x => x.blockKey === k && x.type === 'text') || md.convertBlock(pi, k);
      if (!t) continue;
      t.in = it.id;
      t.inDx = t.x - o.x0;
      t.inDy = t.y - o.y0;
      celle.push(t);
    }
    // (le celle sopra la tabella: si tolgono e si rimettono dopo di lei)
    for (const t of celle) L.splice(L.indexOf(t), 1);
    // a schermo, finché l'anteprima della pagina non è pronta, il posto di prima si copre
    L.push({ id: md.nid(), type: 'cover', coverOf: it.id, x: o.x0 - 0.5, y: o.y0 - 0.5, w: w + 1, h: hh + 1, color: '#fff' }, it, ...celle);
    fotoDi(it);
    return it;
  }

  /* il testo delle celle segue la sua tabella: stessa distanza dal suo angolo, e nella stessa pagina. Una cella del PDF
     che cambia pagina lascia al suo posto di prima il suo vuoto (toglie il testo originale) e ne passa una copia */
  function seguiCelle() {
    const tab = new Map();
    md.items.forEach((L, pi) => L.forEach(x => x.type === 'pdfobj' && x.tab && tab.set(x.id, { it: x, pi })));
    if (!tab.size) return;
    md.items.forEach((L, pi) => {
      for (const c of [...L]) {
        const T = c.in && c.type === 'text' && tab.get(c.in);
        if (!T) continue;
        const { it } = T,
          x = it.x + c.inDx * (it.w / it.src.w),
          y = it.y + c.inDy * (it.h / it.src.h);
        let d = c;
        if (T.pi !== pi) {
          if (c.srcs?.length) {
            d = { ...JSON.parse(JSON.stringify(c)), id: md.nid() };
            for (const k of ['srcs', 'blockKey', 'orig', 'o', 'layout']) delete d[k];
            d.copiaDi = c.id;
            c.runs = [];
            c.vuotaDi = c.in;
            delete c.in;
            md.relayout(c);
          } else L.splice(L.indexOf(c), 1);
          // (una copia che torna dove c'è la cella da cui è nata: torna a essere lei)
          const casa = d.copiaDi && md.items[T.pi].find(q => q.id === d.copiaDi);
          if (casa) {
            casa.runs = d.runs;
            casa.in = casa.vuotaDi;
            delete casa.vuotaDi;
            d = casa;
            md.items[T.pi].splice(md.items[T.pi].indexOf(casa), 1);
          }
          md.items[T.pi].push(d);
        }
        if (Math.abs(d.x - x) > 0.01 || Math.abs(d.y - y) > 0.01 || d !== c) {
          d.x = x;
          d.y = y;
          md.relayout(d);
        }
      }
    });
    // (le celle sopra la loro tabella: chi sposta il testo può aver messo lei in fondo all'elenco)
    for (const L of md.items) {
      const pos = new Map(L.map((x, k) => [x.id, k])),
        sotto = L.filter(c => c.in && pos.has(c.in) && pos.get(c.id) < pos.get(c.in));
      for (const c of sotto) L.push(...L.splice(L.indexOf(c), 1));
    }
  }

  // la tabella tolta: il testo delle sue celle se ne va con lei
  function svuotaCelle(it) {
    for (const L of md.items)
      for (const c of L)
        if (c.type === 'text' && c.in === it.id) {
          c.runs = [];
          md.relayout(c);
        }
  }

  /* la pagina originale pi senza testo (il testo delle celle resta testo vero, scritto a parte): una copia da cui si
     ritagliano gli oggetti, a schermo (pdf.js) e nel PDF salvato (pdf-lib) */
  const senza = new Map();
  function senzaTesto(pi) {
    if (!senza.has(pi))
      senza.set(
        pi,
        (async () => {
          const lib = await md.getSrcLib(),
            tmp = await PDFDocument.create(),
            [cp] = await tmp.copyPages(lib, [pi]);
          tmp.addPage(cp);
          PT.removeText(tmp, 0);
          return { lib: tmp, js: null, bytes: await tmp.save() };
        })().catch(e => {
          senza.delete(pi);
          throw e;
        }),
      );
    return senza.get(pi);
  }

  // il ritaglio della pagina originale che si vede al posto nuovo (pronto dopo un attimo: poi si ridisegna)
  function fotoDi(it) {
    const f = foto.get(it.key);
    if (f) return f.url;
    const v = { url: null };
    foto.set(it.key, v);
    (async () => {
      if (!pagine.has(it.pi0)) {
        pagine.set(
          it.pi0,
          (async () => {
            const S = await senzaTesto(it.pi0);
            S.js ??= await pdfDocument({ data: S.bytes.slice(), isEvalSupported: false }).promise;
            return renderPageCanvas(S.js, 1, 144);
          })(),
        );
        setTimeout(() => pagine.delete(it.pi0), 4000);
      }
      const { canvas: c } = await pagine.get(it.pi0),
        s = c.width / (await md.doc.pdfjs.getPage(it.pi0 + 1)).getViewport({ scale: 1 }).width,
        q = document.createElement('canvas');
      q.width = Math.max(1, Math.round(it.src.w * s));
      q.height = Math.max(1, Math.round(it.src.h * s));
      q.getContext('2d').drawImage(c, it.src.x * s, it.src.y * s, it.src.w * s, it.src.h * s, 0, 0, q.width, q.height);
      v.url = q.toDataURL('image/png');
      if (!md.editing) md.render();
    })().catch(e => {
      console.warn('ritaglio dell’oggetto', e);
      foto.delete(it.key);
    });
    return null;
  }

  // gli oggetti nati nella pagina pi (anche quelli passati alla pagina dopo): al loro posto di prima si tolgono
  const oggettiDa = pi => md.items.flat().filter(x => x.type === 'pdfobj' && x.pi0 === pi);

  // nella pagina ti di `doc` (una copia della pagina pi) si tolgono gli oggetti partiti da lì (anteprima, miniature, salvataggio)
  async function togliDalPosto(doc, ti, pi) {
    const L = oggettiDa(pi);
    if (!L.length) return;
    try {
      PT.removeInside(
        doc,
        ti,
        await md.pageVT(pi),
        L.map(x => ({ x0: x.src.x, y0: x.src.y, x1: x.src.x + x.src.w, y1: x.src.y + x.src.h })),
      );
    } catch (e) {
      console.warn('oggetti tolti dal loro posto', e);
    }
  }
  // l'oggetto disegnato al posto nuovo nella pagina `page` (T: dall'editor ai punti del PDF), dal ritaglio della pagina originale
  async function disegnaOggetto(out, page, T, rot, it, cache = new Map()) {
    if (it.del) return;
    let e = cache.get('o:' + it.key);
    if (!e) {
      const { lib } = await senzaTesto(it.pi0);
      e = await out.embedPage(lib.getPage(0), it.pdf);
      cache.set('o:' + it.key, e);
    }
    const p = T(it.x, it.y + it.h);
    page.drawPage(e, { x: p.x, y: p.y, width: it.w, height: it.h, rotate: rot });
  }

  // gli oggetti della pagina pi al loro posto nuovo, disegnati PRIMA del testo (anteprima e salvataggio): il testo delle
  // celle e quello che ci passa sopra restano sopra di loro. Gli id disegnati
  async function oggettiSotto(doc, ti, pi, cache = new Map()) {
    const L = (md.items[pi] || []).filter(x => x.type === 'pdfobj' && !x.del);
    if (!L.length) return [];
    const page = doc.getPage(ti),
      T = pageTransform(page),
      rot = degrees(T.rot),
      fatti = [];
    for (const it of L)
      try {
        await disegnaOggetto(doc, page, T, rot, it, cache);
        fatti.push(it.id);
      } catch (e) {
        console.warn('oggetto al posto nuovo', e);
      }
    return fatti;
  }

  Object.assign(md, {
    disegni,
    // (quelli già letti, subito: null se la pagina non è ancora stata letta)
    disegniPronti: pi => pronti.get(pi) || null,
    oggettiDelCorpo,
    prendiOggetto,
    seguiCelle,
    svuotaCelle,
    fotoOggetto: fotoDi,
    oggettiDa,
    togliDalPosto,
    disegnaOggetto,
    oggettiSotto,
  });
}
