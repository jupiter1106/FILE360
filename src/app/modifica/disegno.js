import { plural, toast } from '../avvio.js';
import { IS_TOUCH, h, ic } from '../fondamenta.js';
import { librerie } from '../librerie.js';
import { pageHasImage } from '../ocr-motore.js';
/* Modifica PDF: lettura della scansione all'apertura, sovrapposizione, maniglie, griglia e barra delle tabelle, livelli, modalità e pannello */
export function modificaDisegno(md) {
  function bannerProgress(pi, f, m) {
    if (!md.readAll.running) return;
    (md.readAll.part ||= new Map()).set(pi, f || 0);
    const tot = Math.max(1, md.readAll.total),
      act = [...md.readAll.part.values()].reduce((a, b) => a + b, 0),
      frac = Math.min(1, (md.readAll.k + act) / tot);
    md.bannerT.textContent = (tot > 1 ? `${Math.min(tot, md.readAll.k + 1)} di ${tot} pagine · ` : '') + Math.round(frac * 100) + '%';
    md.bannerBar.style.width = Math.round(frac * 100) + '%';
  }
  function ocrAll() {
    if (!md.readAll.running) md.readAll.pr = ocrAllRun();
    return md.readAll.pr;
  }
  async function ocrAllRun() {
    md.readAll.running = true;
    try {
      const order = [md.viewer.page - 1, ...Array.from({ length: md.N }, (_, i) => i).filter(i => i !== md.viewer.page - 1)],
        todo = [];
      // le pagine si preparano tutte insieme (prima una alla volta); il motore OCR si carica intanto, in sottofondo
      librerie('tesseract').catch(() => {});
      // (due alla volta, prima quella che si guarda; le pagine senza immagini non possono essere scansioni: si preparano solo
      // quando si aprono. Tutte insieme, su un documento lungo, la memoria esplodeva e la prima pagina arrivava tardi)
      const pds = new Array(order.length);
      let nx = 0;
      await Promise.all(
        Array.from({ length: Math.min(2, order.length) }, async () => {
          for (;;) {
            const k = nx++;
            if (k >= order.length) return;
            const pi = order[k];
            if (k > 0 && !(await pageHasImage(md.doc.pdfjs, pi + 1).catch(() => true))) continue;
            pds[k] = await md.ensurePage(pi).catch(() => null);
          }
        }),
      );
      order.forEach((pi, k) => {
        if (pds[k]?.scan && !pds[k].ocr) todo.push(pi);
      });
      if (!todo.length) return;
      md.readAll.total = todo.length;
      md.readAll.k = 0;
      md.banner.hidden = false;
      md.banner.classList.remove('done');
      md.bannerH.textContent = todo.length > 1 ? `Sto leggendo la scansione (${todo.length} pagine)…` : 'Sto leggendo la scansione…';
      bannerProgress(todo[0], 0);
      md.ov.classList.add('reading');
      md.drawProps();
      // più pagine insieme (prima quella che si guarda), ognuna con il suo motore
      let next = 0;
      const slotRun = async k => {
        for (;;) {
          const i = next++;
          if (i >= todo.length) return;
          const pi = todo[i];
          if (!md.pageData.get(pi)?.ocr) {
            const job = md.ocrRun.get(pi) || md.ocrPage(pi, { quiet: true, slot: k });
            md.ocrRun.set(pi, job);
            try {
              await job;
            } catch (e) {
              console.warn('lettura della pagina', pi + 1, e);
            } finally {
              md.ocrRun.delete(pi);
            }
          }
          md.readAll.part?.delete(pi);
          md.readAll.k++;
          bannerProgress(pi, 0);
        }
      };
      await Promise.all(Array.from({ length: Math.min(md.ocrSlots(), todo.length) }, (_, k) => slotRun(k)));
      md.banner.classList.add('done');
      md.banner.querySelector('small')?.remove();
      md.bannerH.textContent = 'Scansione pronta';
      md.bannerT.textContent = 'Clicca su una riga per modificarla, o trascinala dalla maniglia per spostarla.';
      md.bannerBar.style.width = '100%';
      setTimeout(
        () => {
          md.banner.hidden = true;
        },
        IS_TOUCH ? 2500 : 4500,
      );
    } catch (e) {
      console.warn('lettura della scansione', e);
      md.banner.hidden = true;
      toast('Lettura della scansione non riuscita: riprova dal pulsante nel pannello.', 'error');
    } finally {
      md.readAll.running = false;
      md.ov.classList.remove('reading');
      md.drawProps();
    }
  }

  /* ---------- disegno della sovrapposizione ---------- */
  /* `vivo`: mentre scrivi (il testo sotto si è spostato), si ridisegna tutto intorno al paragrafo che scrivi, che resta lui
     (con il cursore e quello che hai scritto) */
  let fatti = new WeakSet();
  function render(vivo = false) {
    if (md.editing && !vivo) return;
    // (il testo delle celle di una tabella spostata va dove è andata lei)
    md.seguiCelle?.();
    md.seguiGriglie();
    // (e i segni disegnati sul testo vanno dove è andata la loro riga: segni.js)
    md.seguiSegni();
    const pi = md.viewer.page - 1,
      z = md.viewer.cur;
    md.ov.dataset.tool = md.mode;
    const ghost = !md.activeId && md.ghostPage(pi);
    const kids = [];
    const pd = md.pageData.get(pi);
    if (md.mode === 'edittext' && pd) {
      const used = new Set(md.items[pi].filter(i => i.blockKey).map(i => i.blockKey));
      for (const b of pd.blocks)
        if (!used.has(b.key))
          kids.push(
            h('div', {
              class: 'ln ln-' + b.kind,
              dataset: { key: b.key },
              title:
                b.kind === 'para'
                  ? 'Paragrafo: clicca per modificarlo tutto insieme'
                  : b.kind === 'cell'
                    ? 'Cella di tabella: clicca per modificarla'
                    : 'Clicca per modificare',
              style: { left: b.x * z - 2 + 'px', top: b.y * z + 'px', width: b.w * z + 4 + 'px', height: b.h * z + 'px' },
            }),
          );
    }
    if (md.mode === 'edittext' && pd?.objs?.length) {
      // (prima dei testi: dove si sovrappongono, vince il testo)
      const usedO = new Set(md.items[pi].filter(i => i.type === 'scanobj').map(i => i.key));
      for (const o of pd.objs)
        if (!usedO.has(o.key))
          kids.unshift(
            h('div', {
              class: 'ob',
              dataset: { key: o.key },
              title: 'Timbro, firma o logo: trascinalo per spostarlo, oppure cliccalo e premi Canc per toglierlo',
              style: { left: o.x * z + 'px', top: o.y * z + 'px', width: o.w * z + 'px', height: o.h * z + 'px' },
            }),
          );
    }
    if ((md.mode === 'edittext' || md.mode === 'select') && pd?.ogg?.length) {
      // le immagini e i disegni del documento ancora al loro posto: un clic li sceglie, trascinandoli si spostano nel testo
      const presi = new Set(md.oggettiDa(pi).map(x => x.key));
      for (const o of pd.ogg)
        if (!presi.has(o.key) && !o.fisso && !o.tab)
          kids.unshift(
            h('div', {
              class: 'ob ob-pdf',
              dataset: { ogg: o.key },
              title: 'Immagine del documento: trascinala fra due paragrafi per spostarla, oppure cliccala e premi Canc per toglierla',
              style: { left: o.x0 * z + 'px', top: o.y0 * z + 'px', width: (o.x1 - o.x0) * z + 'px', height: (o.y1 - o.y0) * z + 'px' },
            }),
          );
    }
    if (!pd) md.ensurePage(pi);
    const sotto = ghost ? new Set(underOf(md.items[pi], md.items[pi].filter(md.baked)).map(x => x.id)) : null;
    for (const it of md.ordineDisegno(md.items[pi])) {
      if (sotto?.has(it.id) && it.id !== md.activeId) {
        const el = itemEl(it, z, false);
        if (el) {
          [].concat(el).forEach(e => e.classList.add('it-sotto'));
          kids.push(...[].concat(el));
        }
        continue;
      } // già nell'anteprima, sotto il testo: resta solo da scegliere
      if (it.type === 'mask' && ghost) continue; // l'anteprima ha già le linee vecchie tolte
      if (vivo && md.editing?.it === it) {
        kids.push(md.editing.el);
        continue;
      }
      const el = itemEl(
        it,
        z,
        ghost &&
          (md.baked(it) || it.type === 'cover' || it.type === 'scanobj' || it.type === 'pdfobj' || it.type === 'grid') &&
          it.id !== md.activeId &&
          it.coverOf !== md.activeId,
      );
      if (el) kids.push(...[].concat(el));
    }
    kids.push(...md.cropEls(pi, z));
    const tieni = vivo && md.editing?.el,
      i = tieni ? kids.indexOf(tieni) : -1;
    if (tieni && i >= 0 && tieni.parentNode === md.ov) {
      for (const c of [...md.ov.children]) if (c !== tieni && fatti.has(c)) c.remove();
      tieni.before(...kids.slice(0, i));
      tieni.after(...kids.slice(i + 1));
    } else if (tieni) return;
    else md.ov.replaceChildren(...kids);
    fatti = new WeakSet(kids);
    addGrip();
    md.hoverGrip();
    md.paintMulti();
    barraTabella();
    syncUi();
    md.paragrafi?.disegna();
  }
  // maniglia «sposta» accanto alla casella di testo scelta: si vede anche mentre scrivi
  function addGrip() {
    md.ov.querySelector('.mv-grip:not(.ln-grip)')?.remove();
    const it = md.selected();
    if (!it || it.type !== 'text' || it.inGrid) return;
    const z = md.viewer.cur;
    md.ov.append(
      h(
        'div',
        {
          class: 'mv-grip',
          dataset: { id: it.id },
          title: 'Trascina per spostare la casella (oppure usa le frecce)',
          'aria-label': 'Sposta la casella',
          style: {
            left: Math.max(2, it.x * z - 30) + 'px',
            top: it.y * z - 2 + 'px',
            transform: md.isDrag(it.id) ? `translate(${md.dragXY.dx * z}px, ${md.dragXY.dy * z}px)` : '',
          },
        },
        ic('move', 15),
      ),
    );
  }
  function itemEl(it, z, ghost) {
    const box = (x, y, w, hh) => ({ left: x * z + 'px', top: y * z + 'px', width: w * z + 'px', height: hh * z + 'px' });
    let el;
    if (it.type === 'crop') return null; // il ritaglio si disegna a parte (cropEls)
    switch (it.type) {
      case 'cover': {
        if (ghost) return null;
        {
          const ow = md.find(it.coverOf)?.it;
          if (ow && md.editing?.it !== ow && !md.isDrag(ow.id) && md.compOf(ow)) return null;
        } // il ritaglio riscritto toglie già quello che serve
        const P = it.bk && md.patches.get(it.bk);
        if (P && !it.first) return null;
        el = P
          ? h('div', {
              class: 'it it-cover',
              dataset: { of: it.coverOf },
              style: { ...box(P.x, P.y, P.w, P.h), background: `url("${P.url}") 0 0 / 100% 100% no-repeat` },
            })
          : h('div', {
              class: 'it it-cover',
              dataset: { of: it.coverOf, bk: it.bk || '', first: it.first ? '1' : '0' },
              style: { ...box(it.x, it.y, it.w, it.h), background: it.color },
            });
        break;
      }
      case 'text': {
        // testo di una scansione (non mentre si scrive): il ritaglio riscritto con le sue lettere, o le parole originali spostate
        // mentre si trascina: le parole originali (ritaglio trasparente) sopra la pagina ripulita, così si vede cosa si sposta
        const moving = md.isDrag(it.id),
          live = it.scan && !ghost && md.editing?.it !== it,
          P = live && !moving && md.compOf(it),
          S = live && !P && md.spriteOf(md.viewer.page - 1, it);
        el = md.richEl(it, z, ghost ? 'ghost' : P || S ? 'scan-comp' : '');
        const img = (Q, ox, oy) =>
          el.append(
            h('img', {
              class: 'sc-img',
              src: Q.url,
              alt: '',
              draggable: false,
              style: { left: (Q.x + ox - it.x) * z + 'px', top: (Q.y + oy - it.y) * z + 'px', width: Q.w * z + 'px', height: Q.h * z + 'px' },
            }),
          );
        if (P && !P.none) img(P, 0, 0);
        else if (S) img(S, it.x - it.scan.x0, it.y - it.scan.y0);
        if (live && !P && !moving) md.ensureComp(md.viewer.page - 1, it);
        if (!it.inGrid) el.append(h('div', { class: 'handle wh', title: 'Trascina per allargare o stringere il riquadro (il testo va a capo da solo)' }));
        if (moving) el.style.transform = `translate(${md.dragXY.dx * z}px, ${md.dragXY.dy * z}px)`;
        break;
      }
      case 'rect':
        el = h('div', {
          class: 'it it-rect',
          style: {
            ...box(it.x, it.y, it.w, it.h),
            border: `${Math.max(it.stroke * z, 1)}px solid ${it.color}`,
            background: it.fill ? it.color : 'transparent',
          },
        });
        break;
      case 'ellipse':
        el = h('div', {
          class: 'it it-rect',
          style: {
            ...box(it.x, it.y, it.w, it.h),
            border: `${Math.max(it.stroke * z, 1)}px solid ${it.color}`,
            background: it.fill ? it.color : 'transparent',
            borderRadius: '50%',
          },
        });
        break;
      case 'hl':
        el = h('div', { class: 'it it-hl', style: { ...box(it.x, it.y, it.w, it.h), background: it.color } });
        break;
      case 'white':
        el = h('div', { class: 'it it-white', style: box(it.x, it.y, it.w, it.h) });
        break;
      case 'mask': {
        // (anche gli sfondi delle celle al loro posto di prima: ora li disegna la griglia dove sono le celle)
        const F = it.fondi || [],
          X0 = Math.min(...it.segs.map(q => Math.min(q[0], q[2])), ...F.map(f => f.x0)) - it.lw,
          Y0 = Math.min(...it.segs.map(q => Math.min(q[1], q[3])), ...F.map(f => f.y0)) - it.lw,
          X1 = Math.max(...it.segs.map(q => Math.max(q[0], q[2])), ...F.map(f => f.x1)) + it.lw,
          Y1 = Math.max(...it.segs.map(q => Math.max(q[1], q[3])), ...F.map(f => f.y1)) + it.lw;
        el = h('div', { class: 'it it-mask', style: box(X0, Y0, X1 - X0, Y1 - Y0) });
        el.innerHTML =
          `<svg viewBox="${X0} ${Y0} ${X1 - X0} ${Y1 - Y0}" preserveAspectRatio="none" width="100%" height="100%">` +
          F.map(f => `<rect x="${f.x0}" y="${f.y0}" width="${f.x1 - f.x0}" height="${f.y1 - f.y0}" fill="#fff"/>`).join('') +
          `${it.segs.map(([a1, b1, a2, b2]) => `<line x1="${a1}" y1="${b1}" x2="${a2}" y2="${b2}" stroke="#fff" stroke-width="${it.lw}" stroke-linecap="square"/>`).join('')}</svg>`;
        break;
      }
      case 'img':
        el = h('div', { class: 'it it-img', style: box(it.x, it.y, it.w, it.h) }, h('img', { src: md.imgStore.get(it.img)?.url, alt: '', draggable: false }));
        break;
      case 'pdfobj': {
        // un'immagine, una tabella o un disegno del documento spostato con il testo: il suo ritaglio della pagina originale
        // (al posto di prima lo toglie l'anteprima della pagina, o lo copre la sua copertura)
        if (it.del) return null;
        // (nell'anteprima pronta c'è già, disegnato sotto il testo: qui resta da scegliere e da trascinare)
        const url = ghost ? null : md.fotoOggetto(it);
        el = h('div', {
          class: 'it it-pdfobj',
          title: it.tab ? 'Tabella del documento: scende e sale con il testo' : 'Immagine del documento: scende e sale con il testo',
          style: { ...box(it.x, it.y, it.w, it.h), background: url ? `url("${url}") 0 0 / 100% 100% no-repeat` : '' },
        });
        break;
      }
      case 'scanobj': {
        // la carta senza l'oggetto (resta ferma) e l'oggetto con il suo inchiostro vero (si sposta); l'anteprima della
        // pagina non li ha, quindi si disegnano sempre
        const C = md.objCut(md.viewer.page - 1, it),
          out = [];
        if (C?.erase && it.pi0 == null)
          out.push(
            h('div', {
              class: 'it-objer',
              style: { ...box(C.erase.x, C.erase.y, C.erase.w, C.erase.h), background: `url("${C.erase.url}") 0 0 / 100% 100% no-repeat` },
            }),
          );
        el = h(
          'div',
          {
            class: 'it it-obj' + (it.del ? ' del' : ''),
            style: { ...box(it.x, it.y, it.w, it.h), transform: md.isDrag(it.id) ? `translate(${md.dragXY.dx * z}px, ${md.dragXY.dy * z}px)` : '' },
          },
          !it.del && C?.sprite
            ? h('img', {
                src: C.sprite.url,
                alt: '',
                draggable: false,
                style: {
                  position: 'absolute',
                  left: (C.sprite.x - it.x0) * z + 'px',
                  top: (C.sprite.y - it.y0) * z + 'px',
                  width: C.sprite.w * z + 'px',
                  height: C.sprite.h * z + 'px',
                },
              })
            : null,
        );
        el.dataset.id = it.id;
        if (it.id === md.selId) el.classList.add('sel');
        out.push(el);
        return out;
      }
      case 'grid': {
        el = h('div', { class: 'it it-grid', style: box(it.x, it.y, it.w, it.h) });
        const sv = [`<svg viewBox="0 0 ${it.w} ${it.h}" preserveAspectRatio="none" style="overflow:visible">`];
        // gli sfondi delle celle (celle.js): con l'anteprima pronta sono già nella pagina, sotto il testo
        if (!ghost)
          for (const f of md.fondiDi(it))
            sv.push(`<rect x="${f.x0 - it.x}" y="${f.y0 - it.y}" width="${f.x1 - f.x0}" height="${f.y1 - f.y0}" fill="${f.color}"/>`);
        for (const [x1, y1, x2, y2] of gridSegs(it))
          sv.push(
            `<line x1="${x1 - it.x}" y1="${y1 - it.y}" x2="${x2 - it.x}" y2="${y2 - it.y}" stroke="${it.color}" stroke-width="${it.stroke}" vector-effect="non-scaling-stroke"/>`,
          );
        el.innerHTML = sv.join('') + '</svg>';
        break;
      }
      case 'pen':
      case 'line':
      case 'arrow': {
        const b = shapeBox(it);
        el = h('div', { class: 'it it-pen', style: box(b.x, b.y, b.w, b.h) });
        const d = (
          it.type === 'pen'
            ? it.points
            : [
                [it.x1, it.y1],
                [it.x2, it.y2],
              ]
        )
          .map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2))
          .join(' ');
        el.innerHTML =
          `<svg viewBox="${b.x} ${b.y} ${b.w} ${b.h}" preserveAspectRatio="none"><path d="${d}${it.type === 'arrow' ? arrowHead(it) : ''}" ` +
          `fill="none" stroke="${it.color}" stroke-width="${it.stroke}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
        break;
      }
    }
    el.dataset.id = it.id;
    if (it.id === md.selId) {
      el.classList.add('sel');
      // (una tabella del documento non si ingrandisce: il testo delle sue celle non la seguirebbe)
      if (!['text', 'cover', 'line', 'arrow'].includes(it.type) && !(it.type === 'pdfobj' && it.tab)) el.append(h('div', { class: 'handle' }));
    }
    return el;
  }
  const gridXs = it => {
    const a = [it.x];
    let x = it.x;
    for (const w of it.cw) {
      x += w * it.w;
      a.push(x);
    }
    return a;
  };
  const gridYs = it => {
    const a = [it.y];
    let y = it.y;
    for (let r = 0; r < it.rows; r++) {
      y += (it.rh ? it.rh[r] : 1 / it.rows) * it.h;
      a.push(y);
    }
    return a;
  };
  // i tratti della griglia (le linee dentro una cella unita non si disegnano)
  function gridSegs(it) {
    const xs = gridXs(it),
      ys = gridYs(it),
      M = it.merge || [],
      out = [];
    for (let k = 0; k <= it.cols; k++)
      for (let r = 0; r < it.rows; r++) if (!M.some(m => m.c0 < k && k < m.c1 && r >= m.r0 && r < m.r1)) out.push([xs[k], ys[r], xs[k], ys[r + 1]]);
    for (let k = 0; k <= it.rows; k++)
      for (let c = 0; c < it.cols; c++) if (!M.some(m => m.r0 < k && k < m.r1 && c >= m.c0 && c < m.c1)) out.push([xs[c], ys[k], xs[c + 1], ys[k]]);
    return out;
  }
  const mergeAt = (g, r, c) => (g.merge || []).find(m => r >= m.r0 && r < m.r1 && c >= m.c0 && c < m.c1) || null;
  /* ---------- tabelle: struttura modificabile ----------
     Una tabella del PDF (riconosciuta dalle sue linee) al primo comando diventa una tabella di file360: sotto si copre
     l'originale, sopra si ridisegna la griglia (stesse colonne, stesse altezze delle righe, celle unite) e ogni cella è
     il suo testo, già modificabile. Poi righe e colonne si aggiungono e si tolgono, e la tabella si elimina con un clic.
     Il testo tolto sparisce davvero dal PDF salvato (come quando si cancella un paragrafo), non resta nascosto. */
  const pdfTableOf = (pi, x, y) => (md.pageData.get(pi)?.tables || []).find(t => x >= t.x0 - 1 && x <= t.x1 + 1 && y >= t.y0 - 1 && y <= t.y1 + 1) || null;
  function tabCtx() {
    const pi = md.viewer.page - 1,
      it = md.editing ? md.editing.it : md.selected();
    if (!it) return null;
    if (it.inGrid) {
      const g = md.find(it.inGrid)?.it;
      if (!g) return null;
      const [r, c] = it.cell.split(':').map(Number);
      return { pi, g, r, c };
    }
    if (it.type === 'grid') return { pi, g: it, r: 0, c: 0 };
    const P = cellaPdf(pi, it);
    return P ? { pi, T: P.T, o: P.o, it, cx: P.cx, cy: P.cy } : null;
  }
  // una tabella del PDF spostata con il testo (oggetti.js) diventa di file360 (per dividerla fra due pagine: flusso.js)
  function grigliaDaOggetto(o) {
    const loc = md.find(o.id),
      s = o.src,
      T = (md.pageData.get(o.pi0)?.tables || []).find(t => t.x0 >= s.x - 3 && t.x1 <= s.x + s.w + 3 && t.y0 >= s.y - 3 && t.y1 <= s.y + s.h + 3);
    return loc && T ? tabellaDaPdf(loc.pi, T, o) : null;
  }
  /* la tabella del PDF e la cella in cui sta il testo `it` (una cella non ancora diventata tabella di file360): { T, o, c, cx,
     cy, fondo }. Se la tabella è stata spostata (o: l'oggetto del documento, oggetti.js) il centro della cella (cx, cy) e il
     suo fondo sono dove è lei adesso */
  function cellaPdf(pi, it) {
    if (!it || it.type !== 'text' || it.inGrid) return null;
    if (it.in) {
      const o = md.find(it.in)?.it;
      if (!o || o.type !== 'pdfobj' || !o.tab || o.del) return null;
      const s = o.src,
        T = (md.pageData.get(o.pi0)?.tables || []).find(t => t.x0 >= s.x - 3 && t.x1 <= s.x + s.w + 3 && t.y0 >= s.y - 3 && t.y1 <= s.y + s.h + 3);
      const ox = s.x + it.inDx + 1,
        oy = s.y + it.inDy + (it.lh || 10) / 2,
        c = T?.cells.find(c => ox >= c.x0 && ox < c.x1 && oy >= c.y0 && oy < c.y1);
      if (!c) return null;
      const dx = o.x - s.x,
        dy = o.y - s.y;
      return { T, o, c, cx: (c.x0 + c.x1) / 2 + dx, cy: (c.y0 + c.y1) / 2 + dy, fondo: c.y1 + dy };
    }
    if (it.kind !== 'cell' || !it.blockKey) return null;
    const b = md.pageData.get(pi)?.blocks.find(x => x.key === it.blockKey),
      c = b?.cell;
    if (!c) return null;
    const cx = (c.x0 + c.x1) / 2,
      cy = (c.y0 + c.y1) / 2,
      T = pdfTableOf(pi, cx, cy);
    return T ? { T, o: null, c, cx, cy, fondo: c.y1 } : null;
  }
  const raggruppa = (vals, tol = 1.6) => {
    const v = [...vals].sort((a, b) => a - b),
      out = [];
    for (const x of v) {
      const l = out[out.length - 1];
      if (l && x - l.v < tol) {
        l.n++;
        l.s += x;
        l.v = l.s / l.n;
      } else out.push({ v: x, s: x, n: 1 });
    }
    return out.map(o => o.v);
  };
  // `o`: la tabella era già stata spostata (un oggetto del documento, oggetti.js): la griglia va dove è lei adesso, il testo
  // delle sue celle (legato a lei con `in`) passa alla griglia e l'oggetto non si disegna più (il suo posto di prima resta vuoto)
  function tabellaDaPdf(pi, T, o = null) {
    const dx = o ? o.x - o.src.x : 0,
      dy = o ? o.y - o.src.y : 0;
    const xs = raggruppa(T.cells.flatMap(c => [c.x0, c.x1])).map(x => x + dx),
      ys = raggruppa(T.cells.flatMap(c => [c.y0, c.y1])).map(y => y + dy);
    const near = (arr, v) => arr.reduce((bi, x, i) => (Math.abs(x - v) < Math.abs(arr[bi] - v) ? i : bi), 0);
    const C = xs.length - 1,
      R = ys.length - 1;
    if (C < 1 || R < 1) return null;
    const W = xs[C] - xs[0],
      H = ys[R] - ys[0];
    const merge = [];
    for (const c of T.cells) {
      const c0 = near(xs, c.x0 + dx),
        c1 = near(xs, c.x1 + dx),
        r0 = near(ys, c.y0 + dy),
        r1 = near(ys, c.y1 + dy);
      if (c1 - c0 > 1 || r1 - r0 > 1) merge.push({ r0, r1, c0, c1 });
    }
    const g = {
      id: md.nid(),
      type: 'grid',
      x: xs[0],
      y: ys[0],
      w: W,
      h: H,
      rows: R,
      cols: C,
      cw: xs.slice(1).map((x, k) => (x - xs[k]) / W),
      rh: ys.slice(1).map((y, k) => (y - ys[k]) / H),
      merge,
      color: '#111111',
      stroke: 0.6,
      daPdf: true,
    };
    const cellaDi = (t, cx, cy) => {
      let r = ys.findIndex((y, k) => k < R && cy >= y && cy < ys[k + 1]),
        c = xs.findIndex((x, k) => k < C && cx >= x && cx < xs[k + 1]);
      if (r < 0 || c < 0) return;
      const m = merge.find(m => r >= m.r0 && r < m.r1 && c >= m.c0 && c < m.c1);
      if (m) {
        r = m.r0;
        c = m.c0;
      }
      t.inGrid = g.id;
      t.cell = `${r}:${c}`;
    };
    // gli sfondi colorati delle celle vanno con la griglia (celle.js): si disegnano nelle loro celle, dove sono adesso
    const tolti = md.fondiTabella(o ? o.pi0 : pi, g, dx, dy);
    if (o) {
      const L = md.items[pi];
      for (const t of L.filter(x => x.type === 'text' && x.in === o.id)) {
        // (la cella in cui stava il testo nella tabella com'era, spostata dove è ora)
        const ox = o.src.x + t.inDx + 1,
          oy = o.src.y + t.inDy + (t.lh || 10) / 2,
          c = T.cells.find(c => ox >= c.x0 && ox < c.x1 && oy >= c.y0 && oy < c.y1);
        delete t.in;
        delete t.inDx;
        delete t.inDy;
        if (c) cellaDi(t, (c.x0 + c.x1) / 2 + dx, (c.y0 + c.y1) / 2 + dy);
      }
      o.del = true;
      L.splice(Math.max(0, L.indexOf(o)), 0, g);
      return g;
    }
    // le linee della tabella originale si tolgono dal contenuto della pagina (vedi PT.removeLines); qui a schermo,
    // finché l'anteprima non è pronta, le copre una maschera sottile
    g.orig = { x0: xs[0], y0: ys[0], x1: xs[C], y1: ys[R], ...(tolti.length ? { fondi: tolti } : {}) };
    const white = { id: md.nid(), type: 'mask', segs: gridSegs(g), lw: 2.4, tabella: g.id, orig: g.orig, ...(tolti.length ? { fondi: tolti } : {}) };
    g.white = white.id;
    // il testo di ogni cella: il blocco riconosciuto (o la casella già presa), legato alla sua cella
    for (const b of md.pageData.get(pi)?.blocks || []) {
      if (!b.cell) continue;
      const cx = (b.cell.x0 + b.cell.x1) / 2,
        cy = (b.cell.y0 + b.cell.y1) / 2;
      if (cx < xs[0] || cx > xs[C] || cy < ys[0] || cy > ys[R]) continue;
      const t = md.items[pi].find(x => x.blockKey === b.key && x.type === 'text') || md.convertBlock(pi, b.key);
      if (t) cellaDi(t, cx, cy);
    }
    // sotto: la copertura dell'originale; poi la griglia; il testo sopra
    // a schermo (finché l'anteprima non è pronta) le coperture del testo di prima delle celle stanno sotto la griglia, che
    // disegna gli sfondi dove sono adesso le celle; dentro uno sfondo tolto sono bianche
    const celle = new Set(md.items[pi].filter(t => t.inGrid === g.id).map(t => t.id)),
      coperture = md.items[pi].filter(cv => cv.type === 'cover' && celle.has(cv.coverOf));
    for (const cv of coperture) if (tolti.some(f => cv.x < f.x1 && cv.x + cv.w > f.x0 && cv.y < f.y1 && cv.y + cv.h > f.y0)) cv.color = '#ffffff';
    md.items[pi] = md.items[pi].filter(cv => !coperture.includes(cv));
    md.items[pi].unshift(white, ...coperture, g);
    return g;
  }
  const svuota = (pi, t) => {
    if (t.blockKey) {
      t.runs = [];
      delete t.inGrid;
      delete t.cell;
      md.relayout(t);
    } else md.items[pi] = md.items[pi].filter(x => x.id !== t.id && x.coverOf !== t.id);
  };
  function tabOp(op) {
    // il contesto si legge prima di chiudere la cella (una cella non cambiata, chiusa, torna parte del documento originale)
    let ctx = tabCtx();
    if (md.editing) md.finishEdit();
    if (!ctx) return;
    const pi = ctx.pi;
    if (ctx.T) {
      const g = tabellaDaPdf(pi, ctx.T, ctx.o);
      if (!g) return toast('Questa tabella non si riesce a modificare', 'error');
      const xs = gridXs(g),
        ys = gridYs(g);
      let r = Math.max(
          0,
          ys.findIndex((y, k) => k < g.rows && ctx.cy >= y && ctx.cy < ys[k + 1]),
        ),
        c = Math.max(
          0,
          xs.findIndex((x, k) => k < g.cols && ctx.cx >= x && ctx.cx < xs[k + 1]),
        );
      const m = mergeAt(g, r, c);
      if (m) {
        r = m.r0;
        c = m.c0;
      }
      ctx = { pi, g, r, c, it: md.items[pi].find(x => x.inGrid === g.id && x.cell === `${r}:${c}`) };
    } else if (ctx.it == null) ctx.it = md.items[pi].find(x => x.inGrid === ctx.g.id && x.cell === `${ctx.r}:${ctx.c}`);
    const cellaAttiva = ctx.it || (md.selected()?.inGrid ? md.selected() : null);
    const g = ctx.g,
      fondo0 = g.y + g.h,
      cells = () => md.items[pi].filter(t => t.type === 'text' && t.inGrid === g.id),
      rc = t => t.cell.split(':').map(Number);
    const xs0 = gridXs(g),
      ys0 = gridYs(g),
      rhA = ys0.slice(1).map((y, k) => y - ys0[k]),
      cwA = xs0.slice(1).map((x, k) => x - xs0[k]);
    const setRows = A => {
      g.rows = A.length;
      g.h = A.reduce((a, b) => a + b, 0);
      g.rh = A.map(v => v / g.h);
    };
    const setCols = A => {
      g.cols = A.length;
      g.w = A.reduce((a, b) => a + b, 0);
      g.cw = A.map(v => v / g.w);
    };
    const fineTabella = () => {
      for (const t of cells()) svuota(pi, t);
      md.items[pi] = md.items[pi].filter(x => x.id !== g.id);
      if (md.selId === g.id) md.selId = null;
    };
    let { r, c } = ctx;
    if (op === 'elimina' || (op === 'via-riga' && g.rows === 1) || (op === 'via-col' && g.cols === 1)) {
      fineTabella();
      toast(g.daPdf ? 'Tabella eliminata: anche il suo testo sparisce dal PDF' : 'Tabella eliminata');
    } else if (op === 'riga-sopra' || op === 'riga-sotto') {
      const k = op === 'riga-sotto' ? (mergeAt(g, r, c)?.r1 ?? r + 1) : r,
        hh = rhA[Math.min(r, g.rows - 1)];
      rhA.splice(k, 0, hh);
      setRows(rhA);
      // (la riga nuova prende i colori della riga da cui nasce, come in Word)
      md.spostaFondi(g, (rr, cc) => [rr >= k ? rr + 1 : rr, cc], [op === 'riga-sotto' ? k - 1 : k + 1, k]);
      for (const t of cells()) {
        const [rr, cc] = rc(t);
        if (rr >= k) {
          t.cell = `${rr + 1}:${cc}`;
          t.y += hh;
        }
      }
      for (const m of g.merge || []) {
        if (m.r0 >= k) {
          m.r0++;
          m.r1++;
        } else if (m.r1 > k) m.r1++;
      }
    } else if (op === 'via-riga') {
      const hh = rhA[r];
      rhA.splice(r, 1);
      setRows(rhA);
      md.spostaFondi(g, (rr, cc) => (rr === r ? null : [rr > r ? rr - 1 : rr, cc]));
      for (const t of cells()) {
        const [rr, cc] = rc(t);
        if (rr === r) svuota(pi, t);
        else if (rr > r) {
          t.cell = `${rr - 1}:${cc}`;
          t.y -= hh;
        }
      }
      g.merge = (g.merge || [])
        .filter(m => !(m.r0 === r && m.r1 === r + 1))
        .map(m => (m.r0 > r ? { ...m, r0: m.r0 - 1, r1: m.r1 - 1 } : m.r1 > r ? { ...m, r1: m.r1 - 1 } : m))
        .filter(m => m.r1 - m.r0 > 1 || m.c1 - m.c0 > 1);
    } else if (op === 'col-sinistra' || op === 'col-destra') {
      // la tabella resta larga com'è: tutte le colonne si stringono un poco e la nuova prende la larghezza media
      const k = op === 'col-destra' ? (mergeAt(g, r, c)?.c1 ?? c + 1) : c,
        W0 = g.w,
        n = g.cols;
      md.spostaFondi(g, (rr, cc) => [rr, cc >= k ? cc + 1 : cc]);
      const nuove = cwA.map(v => (v * n) / (n + 1));
      nuove.splice(k, 0, W0 / (n + 1));
      setCols(nuove);
      g.w = W0;
      g.cw = nuove.map(v => v / W0);
      const xs1 = gridXs(g);
      for (const m of g.merge || []) {
        if (m.c0 >= k) {
          m.c0++;
          m.c1++;
        } else if (m.c1 > k) m.c1++;
      }
      for (const t of cells()) {
        const [rr, cc] = rc(t),
          nc = cc >= k ? cc + 1 : cc;
        t.cell = `${rr}:${nc}`;
        const e = mergeAt(g, rr, nc)?.c1 ?? nc + 1,
          dl = xs1[nc] - xs0[cc],
          dr = xs1[nc + 1] - xs0[cc + 1];
        t.x += t.align === 'right' ? dr : t.align === 'center' ? (dl + dr) / 2 : dl;
        if (t.x + (t.w || 0) > xs1[e] - 2) {
          t.wrap = true;
          t.x = Math.max(t.x, xs1[nc] + 2);
          t.w = Math.max(10, xs1[e] - t.x - 3);
        }
        md.relayout(t);
      }
    } else if (op === 'via-col') {
      const ww = cwA[c];
      cwA.splice(c, 1);
      setCols(cwA);
      md.spostaFondi(g, (rr, cc) => (cc === c ? null : [rr, cc > c ? cc - 1 : cc]));
      // il testo di una cella unita che continua nelle colonne dopo resta (la cella si accorcia)
      for (const t of cells()) {
        const [rr, cc] = rc(t),
          m = mergeAt(g, rr, cc);
        if (cc === c && !(m && m.c1 - m.c0 > 1)) svuota(pi, t);
        else if (cc > c) {
          t.cell = `${rr}:${cc - 1}`;
          t.x -= ww;
        } else if (cc === c && t.w > 0) {
          t.w = Math.max(10, t.w - ww);
          md.relayout(t);
        }
      }
      g.merge = (g.merge || [])
        .map(m => (m.c0 > c ? { ...m, c0: m.c0 - 1, c1: m.c1 - 1 } : m.c1 > c ? { ...m, c1: m.c1 - 1 } : m))
        .filter(m => m.c1 > m.c0 && (m.r1 - m.r0 > 1 || m.c1 - m.c0 > 1));
    }
    // come in Word: una riga diventa alta quanto il testo più alto delle sue celle (e quelle sotto scendono), e il testo
    // della pagina sotto la tabella scende o sale con lei (celle.js)
    if (md.items[pi].some(x => x.id === g.id)) {
      md.adattaRighe(pi, g);
      if (Math.abs(g.y + g.h - fondo0) > 0.5) md.spingiSotto(g, fondo0);
    }
    // la barra resta: si continua dalla stessa cella (o, se è stata tolta, dalla griglia)
    if (md.items[pi].some(x => x.id === g.id))
      md.selId = cellaAttiva && md.items[pi].some(x => x.id === cellaAttiva.id && x.inGrid === g.id) ? cellaAttiva.id : g.id;
    md.commit();
    render();
    md.drawProps();
    barraTabella();
  }
  // la barra della tabella: compare sopra la tabella su cui stai lavorando (anche mentre scrivi in una cella)
  function barraTabella() {
    md.ov.querySelector('.tb-bar')?.remove();
    const ctx = tabCtx();
    if (!ctx) return;
    const z = md.viewer.cur,
      T = ctx.g ? { x0: ctx.g.x, y0: ctx.g.y, x1: ctx.g.x + ctx.g.w } : ctx.T;
    const b = (icn, label, op, cls = '') =>
      h(
        'button',
        {
          type: 'button',
          class: 'tb-b ' + cls,
          title: label,
          'aria-label': label,
          onpointerdown: e => {
            e.preventDefault();
            e.stopPropagation();
            if (e.button === 0) tabOp(op);
          },
          onclick: e => {
            e.stopPropagation();
            if (e.detail === 0) tabOp(op);
          },
        },
        ic(icn, 15),
        h('span', {}, label),
      ); // il comando parte alla pressione: la cella non perde il fuoco (con la tastiera, al clic)
    const bar = h(
      'div',
      {
        class: 'tb-bar',
        role: 'toolbar',
        'aria-label': 'Tabella',
        style: { left: Math.max(0, T.x0 * z) + 'px', top: Math.max(0, T.y0 * z - 40) + 'px' },
        onpointerdown: e => e.stopPropagation(),
      },
      h('b', { class: 'tb-t' }, ic('table', 15), 'Tabella'),
      b('plus', 'Riga sopra', 'riga-sopra'),
      b('plus', 'Riga sotto', 'riga-sotto'),
      b('plus', 'Colonna a sinistra', 'col-sinistra'),
      b('plus', 'Colonna a destra', 'col-destra'),
      h('i', { class: 'tb-sep' }),
      b('minus', 'Togli la riga', 'via-riga'),
      b('minus', 'Togli la colonna', 'via-col'),
      b('trash', 'Elimina la tabella', 'elimina', 'danger'),
    );
    md.ov.append(bar);
    // sempre tutta dentro la pagina
    const maxL = md.ov.clientWidth - bar.offsetWidth - 4;
    if (bar.offsetLeft > maxL) bar.style.left = Math.max(0, maxL) + 'px';
  }
  function arrowHead(it) {
    const a = Math.atan2(it.y2 - it.y1, it.x2 - it.x1),
      L = Math.max(6, it.stroke * 4);
    const p = s => [it.x2 - L * Math.cos(a + s), it.y2 - L * Math.sin(a + s)];
    const [x1, y1] = p(0.45),
      [x2, y2] = p(-0.45);
    return ` M${x1.toFixed(2)} ${y1.toFixed(2)} L${it.x2} ${it.y2} L${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }
  function shapeBox(it) {
    const pts =
      it.type === 'pen'
        ? it.points
        : [
            [it.x1, it.y1],
            [it.x2, it.y2],
          ];
    const xs = pts.map(p => p[0]),
      ys = pts.map(p => p[1]),
      pad = it.stroke / 2 + (it.type === 'arrow' ? Math.max(6, it.stroke * 4) : 1);
    const x = Math.min(...xs) - pad,
      y = Math.min(...ys) - pad;
    return { x, y, w: Math.max(...xs) - x + pad, h: Math.max(...ys) - y + pad };
  }

  function boxOfItem(it) {
    if (it.type === 'text') {
      const ps = md.piecesOf(it);
      if (!ps.length) return null;
      return {
        x0: Math.min(...ps.map(p => p.x)),
        y0: Math.min(...ps.map(p => p.base - p.size)),
        x1: Math.max(...ps.map(p => p.x + (p.w || 0))),
        y1: Math.max(...ps.map(p => p.base + p.size * 0.3)),
      };
    }
    const b = it.type === 'pen' || it.type === 'line' || it.type === 'arrow' ? shapeBox(it) : { x: it.x, y: it.y, w: it.w, h: it.h };
    return b && Number.isFinite(b.x) ? { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } : null;
  }
  function underOf(L, texts) {
    const idx = new Map(L.map((x, k) => [x.id, k])),
      tb = texts.map(t => [idx.get(t.id) ?? -1, boxOfItem(t), t.id]).filter(v => v[1]);
    const over = new Set();
    const list = L.filter((o, k) => {
      if (!md.UNDER_T.has(o.type)) return false;
      const b = boxOfItem(o);
      if (!b) return false;
      let hit = false;
      tb.forEach(([j, q, id]) => {
        if (j > k && q.x0 < b.x1 && q.x1 > b.x0 && q.y0 < b.y1 && q.y1 > b.y0) {
          hit = true;
          over.add(id);
        }
      });
      return hit;
    });
    list.over = over; // i testi che stanno sopra a qualcosa: si riscrivono dopo (non nel punto originale del contenuto, che resterebbe sotto)
    return list;
  }
  // gli stessi elementi come istruzioni PDF nelle coordinate della vista (y verso il basso), da mettere prima del testo
  function underOps(list) {
    const f = v => (Math.round(v * 1000) / 1000).toString(),
      col = hx => {
        const m = /^#?([0-9a-f]{6})$/i.exec(hx || '') || [0, '000000'],
          n = parseInt(m[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => f(v / 255)).join(' ');
      };
    let o = '';
    for (const it of list) {
      if (it.type === 'white') o += `1 g ${f(it.x)} ${f(it.y)} ${f(it.w)} ${f(it.h)} re f\n`;
      else if (it.type === 'rect')
        o += `q ${col(it.color)} rg ${col(it.color)} RG ${f(it.stroke || 1)} w ${f(it.x)} ${f(it.y)} ${f(it.w)} ${f(it.h)} re ${it.fill ? 'B' : 'S'} Q\n`;
      else if (it.type === 'ellipse') {
        const rx = it.w / 2,
          ry = it.h / 2,
          cx = it.x + rx,
          cy = it.y + ry,
          k = 0.5523;
        o += `q ${col(it.color)} rg ${col(it.color)} RG ${f(it.stroke || 1)} w ${f(cx - rx)} ${f(cy)} m ${f(cx - rx)} ${f(cy - ry * k)} ${f(cx - rx * k)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)} c ${f(cx + rx * k)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - ry * k)} ${f(cx + rx)} ${f(cy)} c ${f(cx + rx)} ${f(cy + ry * k)} ${f(cx + rx * k)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)} c ${f(cx - rx * k)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + ry * k)} ${f(cx - rx)} ${f(cy)} c ${it.fill ? 'B' : 'S'} Q\n`;
      } else {
        const pts =
          it.type === 'pen'
            ? it.points
            : [
                [it.x1, it.y1],
                [it.x2, it.y2],
              ];
        if (!pts?.length) continue;
        o += `q ${col(it.color)} RG ${f(it.stroke || 1)} w 1 J 1 j ` + pts.map((q, k) => `${f(q[0])} ${f(q[1])} ${k ? 'l' : 'm'}`).join(' ');
        if (it.type === 'arrow') {
          const a = Math.atan2(it.y2 - it.y1, it.x2 - it.x1),
            L2 = Math.max(6, it.stroke * 4),
            p2 = d => [it.x2 - L2 * Math.cos(a + d), it.y2 - L2 * Math.sin(a + d)];
          const [x1, y1] = p2(0.45),
            [x2, y2] = p2(-0.45);
          o += ` ${f(x1)} ${f(y1)} m ${f(it.x2)} ${f(it.y2)} l ${f(x2)} ${f(y2)} l`;
        }
        o += ' S Q\n';
      }
    }
    return o;
  }

  /* ---------- modalità e pannello ---------- */
  function setMode(m) {
    md.finishEdit();
    md.mode = m;
    Object.entries(md.toolBtns).forEach(([k, b]) => b.classList.toggle('on', k === m));
    if (m !== 'select' && m !== 'edittext') md.selId = null;
    render();
    md.drawProps();
    md.updateRibbon();
  }
  function syncUi() {
    const edited = md.items.flatMap(a => a.filter(i => i.type === 'text' && i.srcs?.length));
    const added = md.items.reduce(
      (s, a) => s + a.filter(i => i.type !== 'cover' && i.type !== 'crop' && i.type !== 'pdfobj' && !(i.type === 'text' && i.srcs?.length)).length,
      0,
    );
    const ritagli = md.items.filter(a => a.some(i => i.type === 'crop')).length;
    let nat = 0,
      cov = 0;
    md.items.forEach((a, pi) => {
      const p = md.previews.get(pi);
      if (!p || p.sig !== md.textSig(pi)) return;
      a.forEach(i => {
        const r = p.res?.get(i.id);
        if (r && i.srcs?.length) {
          if (r.failed.length) cov++;
          else nat++;
        }
      });
    });
    md.statEl.replaceChildren(
      edited.length || added || ritagli
        ? h(
            'div',
            {},
            [
              edited.length || !ritagli ? plural(edited.length, 'blocco di testo modificato', 'blocchi di testo modificati') : '',
              added || !ritagli ? plural(added, 'elemento aggiunto', 'elementi aggiunti') : '',
              ritagli ? plural(ritagli, 'pagina ritagliata', 'pagine ritagliate') : '',
            ]
              .filter(Boolean)
              .join(' · '),
            nat || cov
              ? h(
                  'div',
                  { class: 'small', style: { marginTop: '4px', color: cov ? 'var(--warn)' : 'var(--ok)' } },
                  cov ? `${nat} riscritti nel PDF · ${cov} coperti e riscritti sopra` : 'Tutti riscritti direttamente nel PDF',
                )
              : null,
          )
        : md.readFixed.size
          ? `Lettura corretta ${md.readFixed.size === 1 ? 'in una pagina' : 'in ' + md.readFixed.size + ' pagine'}: il PDF salvato si cerca con il testo corretto, la pagina resta identica.`
          : 'Nessuna modifica per ora.',
    );
    md.viewer.thumbBtns.forEach((b, i) => (b.style.boxShadow = md.items[i].length ? 'inset 0 -3px 0 var(--hue)' : ''));
    if (!md.editing) md.updateRibbon();
  }

  /* ---------- puntatore ---------- */
  function dragLoop(e, onMove, onUp, { fast = false } = {}) {
    md.ov.setPointerCapture(e.pointerId);
    let raf = 0;
    // fast: chi trascina sposta da sé l'elemento (senza ridisegnare la pagina a ogni movimento)
    const mv = ev => {
      onMove(md.viewer.toPt(ev), ev);
      if (!fast && !raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          render();
        });
    };
    const up = ev => {
      md.ov.removeEventListener('pointermove', mv);
      md.ov.removeEventListener('pointerup', up);
      md.ov.removeEventListener('pointercancel', up);
      cancelAnimationFrame(raf);
      raf = 0;
      onUp?.(md.viewer.toPt(ev), ev);
      render();
    };
    md.ov.addEventListener('pointermove', mv);
    md.ov.addEventListener('pointerup', up);
    md.ov.addEventListener('pointercancel', up);
  }
  function moveBy(it, dx, dy, orig) {
    const o = orig || it;
    if (it.type === 'pen') it.points = o.points.map(q => [q[0] + dx, q[1] + dy]);
    else if (it.type === 'line' || it.type === 'arrow') {
      it.x1 = o.x1 + dx;
      it.y1 = o.y1 + dy;
      it.x2 = o.x2 + dx;
      it.y2 = o.y2 + dy;
    } else {
      it.x = o.x + dx;
      it.y = o.y + dy;
    }
  }
  // la pagina senza l'anteprima delle modifiche, finché un elemento è in mano (scrittura, spostamento, ridimensionamento)
  function goLive() {
    if (md.viewer.renderedKey && md.viewer.renderedKey !== 'orig') md.viewer.render();
  }
  function endLive() {
    if (!md.activeId && md.previews.get(md.viewer.page - 1)?.sig === md.textSig(md.viewer.page - 1)) md.viewer.render();
  }
  // spostamento: l'elemento segue il puntatore con una trasformazione (fluido anche su pagine piene); si aggancia alla
  // posizione di partenza in orizzontale e in verticale (resta sulla stessa riga), Maiusc blocca la direzione
  // guide di allineamento: mentre si sposta un testo si aggancia al margine sinistro e alla linea di base degli altri testi
  // della pagina (una linea viola mostra l'aggancio); Alt disattiva l'aggancio
  function snapMove(dx, dy, ev, it = null, orig = null) {
    const z = md.viewer.cur,
      T = 6 / z;
    if (ev?.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    if (Math.abs(dy) * z < 5) dy = 0;
    if (Math.abs(dx) * z < 5) dx = 0;
    let gx = null,
      gy = null;
    if (it?.type === 'text' && orig && !ev?.altKey && (dx || dy)) {
      const pi = md.viewer.page - 1,
        own = it.blockKey,
        b0 = it.layout?.pieces?.[0]?.base ?? 0;
      const xs = [],
        ys = [];
      for (const b of md.pageData.get(pi)?.blocks || []) {
        if (b.key === own) continue;
        xs.push(b.x);
        for (const sr of b.srcs || []) ys.push(sr.base);
      }
      for (const o of md.items[pi])
        if (o.type === 'text' && o.id !== it.id) {
          xs.push(o.x);
          const pb = o.layout?.pieces?.[0]?.base;
          if (pb != null) ys.push(o.y + pb);
        }
      const L0 = orig.x + dx,
        B0 = orig.y + b0 + dy;
      let bx = null;
      for (const x of xs) if (Math.abs(x - L0) < T && (bx == null || Math.abs(x - L0) < Math.abs(bx - L0))) bx = x;
      let by = null;
      for (const y of ys) if (Math.abs(y - B0) < T && (by == null || Math.abs(y - B0) < Math.abs(by - B0))) by = y;
      if (bx != null && dx) {
        dx = bx - orig.x;
        gx = bx;
      }
      if (by != null && dy) {
        dy = by - orig.y - b0;
        gy = by;
      }
    }
    guides(gx, gy);
    return [dx, dy];
  }
  function guides(gx, gy) {
    const z = md.viewer.cur;
    let v = md.ov.querySelector('.ed-guide.v'),
      hz = md.ov.querySelector('.ed-guide.h');
    if (gx == null) v?.remove();
    else {
      if (!v) md.ov.append((v = h('i', { class: 'ed-guide v' })));
      v.style.left = gx * z + 'px';
    }
    if (gy == null) hz?.remove();
    else {
      if (!hz) md.ov.append((hz = h('i', { class: 'ed-guide h' })));
      hz.style.top = gy * z + 'px';
    }
  }
  function dragEls(id) {
    return [
      md.ov.querySelector(`.it[data-id="${id}"]`),
      md.ov.querySelector(`.mv-grip[data-id="${id}"]`),
      ...md.ov.querySelectorAll(`.it-cover[data-of="${id}"]`),
    ].filter(Boolean);
  }
  function startMove(it, p0, e, thenEdit) {
    const orig = JSON.parse(JSON.stringify(it));
    let moved = false,
      d = [0, 0],
      els = null;
    const fastOk = !['pen', 'line', 'arrow', 'grid'].includes(it.type);
    md.activeId = it.id;
    dragLoop(
      e,
      (p, ev) => {
        const dx = p.x - p0.x,
          dy = p.y - p0.y;
        if (!moved && Math.hypot(dx, dy) * md.viewer.cur < 4) return;
        if (!moved && thenEdit && md.editing?.it === it) return; // aperto dalla pressione lunga: non si sposta
        if (!moved) {
          moved = true;
          goLive();
          md.ov.classList.add('dragging');
          md.dragXY = { id: it.id, dx: 0, dy: 0 };
          if (it.scan) render();
        }
        d = snapMove(dx, dy, ev, it, orig);
        if (md.dragXY) {
          md.dragXY.dx = d[0];
          md.dragXY.dy = d[1];
        }
        if (!fastOk) {
          moveBy(it, d[0], d[1], orig);
          render();
          return;
        }
        els = dragEls(it.id).filter(el => !el.classList.contains('it-cover')); // (riletti: un ridisegno può averli sostituiti)
        const z = md.viewer.cur;
        for (const el of els) el.style.transform = `translate(${d[0] * z}px, ${d[1] * z}px)`;
      },
      () => {
        md.activeId = null;
        md.ov.classList.remove('dragging');
        md.dragXY = null;
        guides(null, null);
        if (moved) {
          moveBy(it, d[0], d[1], orig);
          if (it.type === 'text' && it.scan) md.ensureComp(md.viewer.page - 1, it);
          // (un'immagine o una tabella del documento, come in Word, va fra due paragrafi: il testo si sistema)
          if (it.type === 'pdfobj') md.riposiziona(it, orig);
          md.commit();
        } else if (thenEdit && md.editing?.it !== it) md.startTextEdit(it, e);
        if (!md.editing) {
          render();
          endLive();
          addGrip();
        }
      },
      { fast: true },
    );
  }
  function startResize(it, p0, e) {
    md.activeId = it.id;
    goLive();
    const b0 = { ...(it.type === 'pen' ? shapeBox(it) : it) },
      orig = JSON.parse(JSON.stringify(it));
    const ratio = it.type === 'img' || it.type === 'pdfobj' ? orig.h / orig.w : null;
    dragLoop(
      e,
      (p, ev) => {
        let w = Math.max(6, b0.w + p.x - p0.x),
          hh = Math.max(6, b0.h + p.y - p0.y);
        if (ratio && !ev.shiftKey) hh = w * ratio;
        if (it.type === 'pen') {
          const sx = w / b0.w,
            sy = hh / b0.h;
          it.points = orig.points.map(q => [b0.x + (q[0] - b0.x) * sx, b0.y + (q[1] - b0.y) * sy]);
        } else if (it.type === 'text') {
          it.w = Math.max(12, b0.w + p.x - p0.x);
          it.wrap = true;
          // testo di una scansione: il riquadro nuovo (nella posizione originale) guida la riscrittura con le sue lettere
          if (it.scan) {
            it.scan.box = { x: it.scan.box.x, w: Math.max(6, it.scan.x0 + it.w - it.scan.box.x) };
            it.scan.wrap = true;
            it.scan.reflow = true;
          }
        } else {
          it.w = w;
          it.h = hh;
        }
      },
      () => {
        md.activeId = null;
        if (it.type === 'text') {
          md.relayout(it);
          if (it.scan) md.ensureComp(md.viewer.page - 1, it);
        }
        // (un'immagine del documento più alta o più bassa: il testo sotto scende o sale)
        if (it.type === 'pdfobj' && Math.abs(it.h - orig.h) > 0.5) md.faiScendere(it, orig.y + orig.h);
        md.commit();
        render();
        endLive();
      },
    );
  }

  Object.assign(md, {
    bannerProgress,
    ocrAll,
    render,
    renderVivo: () => render(true),
    addGrip,
    gridXs,
    gridYs,
    gridSegs,
    mergeAt,
    barraTabella,
    cellaPdf,
    tabellaDaPdf,
    grigliaDaOggetto,
    tabCtx,
    tabOp,
    arrowHead,
    underOf,
    boxOfItem,
    underOps,
    setMode,
    syncUi,
    dragLoop,
    moveBy,
    goLive,
    endLive,
    snapMove,
    guides,
    dragEls,
    startMove,
    startResize,
  });
}
