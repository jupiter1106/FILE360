/* Modifica PDF: cosa fa un clic, un tocco o un trascinamento sulla pagina, secondo lo strumento scelto e quello che c'è
   sotto il puntatore (scrittura dal vivo, ritaglio, selezione multipla, timbri della scansione, maniglie, caselle e
   tabelle, testo del documento). Prima stava tutto dentro modifica.js; i gesti «come Word» sono in scrittura.js. */
export function modificaGesti(md) {
  function premi(e) {
    const { viewer, items, pageData, ov, st, colors } = md;
    if (e.button !== 0) return;
    // al tocco, tenere fermo il dito su una parola la prende intera (come il tasto destro)
    if (e.pointerType === 'touch') md.pressioneLunga(e);
    if (md.mode === 'crop') {
      md.closePop();
      md.cropDown(e);
      return;
    }
    // scrittura dal vivo: clic e trascinamento sulle lettere vere spostano il cursore e selezionano
    if (md.editing && md.live && !e.target.closest('.handle, .mv-grip')) {
      const p0 = viewer.toPt(e);
      if (md.editing.el.contains(e.target) || md.liveHit(p0)) {
        e.preventDefault();
        md.editing.el.focus();
        const k0 = md.liveOffsetAt(p0);
        if (k0 == null) return;
        if (e.shiftKey && md.savedSel) md.setOffsets(md.editing.el, Math.min(md.savedSel[0], k0), Math.max(md.savedSel[0], k0));
        else md.setOffsets(md.editing.el, k0, k0);
        md.savedSel = md.selOffsets(md.editing.el);
        md.liveCaret();
        md.dragLoop(
          e,
          q => {
            const k = md.liveOffsetAt(q);
            if (k == null || !md.editing) return;
            md.setOffsets(md.editing.el, Math.min(k0, k), Math.max(k0, k));
            md.savedSel = md.selOffsets(md.editing.el);
            md.liveCaret();
          },
          null,
          { fast: true },
        );
        return;
      }
    }
    if (md.editing) {
      if (md.editing.el.contains(e.target) && !e.target.closest('.handle')) return;
      md.finishEdit({ keep: !!e.target.closest('.mv-grip') });
    }
    md.closePop();
    const pi = viewer.page - 1,
      p = viewer.toPt(e);
    const itEl = e.target.closest('.it'),
      it = itEl ? md.find(itEl.dataset.id)?.it : null;
    const lnEl = e.target.closest('.ln') || e.target.closest('.ln-grip');
    if (md.mode === 'edittext' || md.mode === 'select') {
      const mod = e.ctrlKey || e.metaKey || e.shiftKey,
        ref = md.refOf(e.target);
      if (e.target.closest('.grp-grip')) {
        e.preventDefault();
        md.mDrag(e, p);
        return;
      }
      // Ctrl/⌘/Maiusc+clic: aggiunge o toglie dalla scelta
      if (mod && ref) {
        e.preventDefault();
        const cur = md.mRefs().length ? md.mRefs().slice() : md.selId && md.find(md.selId) ? ['i:' + md.selId] : [],
          k = cur.indexOf(ref);
        if (k >= 0) cur.splice(k, 1);
        else cur.push(ref);
        md.selId = null;
        if (cur.length === 1 && cur[0][0] === 'i') {
          md.selId = cur[0].slice(2);
          md.mSet([]);
        } else md.mSet(cur);
        md.render();
        md.drawProps();
        return;
      }
      // uno degli elementi scelti: si spostano tutti insieme (un clic senza spostare sceglie solo quello)
      if (ref && md.mRefs().length > 1 && md.mRefs().includes(ref)) {
        e.preventDefault();
        md.mDrag(e, p, () => {
          md.mSet([]);
          if (ref[0] === 'i') md.selId = ref.slice(2);
          else if (ref[0] === 'b') {
            const t = md.convertBlock(pi, ref.slice(2));
            if (t) md.selId = t.id;
          }
          md.render();
          md.drawProps();
        });
        return;
      }
      if (md.mRefs().length && !mod) {
        md.mSet([]);
        md.paintMulti();
      }
      // spazio vuoto: rettangolo di selezione
      const inGrid = items[pi].some(g => g.type === 'grid' && p.x > g.x && p.x < g.x + g.w && p.y > g.y && p.y < g.y + g.h);
      if (!ref && !lnEl && !inGrid && !e.target.closest('.mv-grip, .handle, .it, .ob')) {
        e.preventDefault();
        md.marquee(e, p, mod);
        return;
      }
    }
    // timbro, firma o logo della scansione: si prende subito e si trascina (un clic lo seleziona)
    // un'immagine o un disegno del documento: diventa un elemento scelto, che si trascina fra i paragrafi (come in Word)
    const ogEl = e.target.closest('.ob-pdf');
    if (ogEl) {
      e.preventDefault();
      const o = (pageData.get(pi)?.ogg || []).find(q => q.key === ogEl.dataset.ogg),
        t = o && md.prendiOggetto(pi, o);
      if (!t) return;
      md.selId = t.id;
      md.render();
      md.drawProps();
      md.startMove(t, p, e);
      return;
    }
    const obEl = md.mode === 'edittext' && e.target.closest('.ob');
    if (obEl) {
      e.preventDefault();
      const o = (pageData.get(pi)?.objs || []).find(q => q.key === obEl.dataset.key);
      if (!o) return;
      const t = { id: md.nid(), type: 'scanobj', key: o.key, x: o.x, y: o.y, w: o.w, h: o.h, x0: o.x, y0: o.y };
      items[pi].push(t);
      md.selId = t.id;
      md.activeId = t.id;
      md.dragXY = { id: t.id, dx: 0, dy: 0 };
      md.objCut(pi, t);
      md.render();
      md.drawProps();
      let moved = false;
      md.dragLoop(
        e,
        (q, ev) => {
          if (!moved && Math.hypot(q.x - p.x, q.y - p.y) * viewer.cur < 4) return;
          moved = true;
          ov.classList.add('dragging');
          const d = md.snapMove(q.x - p.x, q.y - p.y, ev);
          md.dragXY.dx = d[0];
          md.dragXY.dy = d[1];
          const el = ov.querySelector(`.it[data-id="${t.id}"]`);
          if (el) el.style.transform = `translate(${d[0] * viewer.cur}px, ${d[1] * viewer.cur}px)`;
        },
        () => {
          ov.classList.remove('dragging');
          if (moved) {
            t.x += md.dragXY.dx;
            t.y += md.dragXY.dy;
          }
          md.dragXY = null;
          md.activeId = null;
          md.commit();
          md.render();
          md.drawProps();
        },
        { fast: true },
      );
      return;
    }
    const grip = e.target.closest('.mv-grip');
    if (grip) {
      const g = md.find(grip.dataset.id)?.it;
      if (g) {
        e.preventDefault();
        md.selId = g.id;
        md.render();
        md.drawProps();
        md.startMove(g, p, e);
        return;
      }
    }
    if (e.target.closest('.handle') && it) {
      e.preventDefault();
      md.selId = it.id;
      md.startResize(it, p, e);
      return;
    }
    // testo già modificato, col mouse: come in Word il clic mette il cursore fra le lettere e trascinando si seleziona
    // (si sposta dalla maniglia viola)
    if (it && it.type === 'text' && md.mode === 'edittext' && e.pointerType === 'mouse') {
      e.preventDefault();
      md.selId = it.id;
      md.scriviQui(it, e);
      return;
    }
    if (it && it.type === 'text' && !['select', 'pen', 'rect', 'ellipse', 'line', 'arrow', 'hl', 'white'].includes(md.mode)) {
      e.preventDefault();
      md.selId = it.id;
      md.render();
      md.drawProps();
      md.startMove(it, p, e, true);
      return;
    }
    // clic dentro una cella di una tabella inserita: casella di testo nella cella
    const grid =
      (md.mode === 'text' || md.mode === 'edittext') && items[pi].find(g => g.type === 'grid' && p.x > g.x && p.x < g.x + g.w && p.y > g.y && p.y < g.y + g.h);
    if (grid && !lnEl) {
      e.preventDefault();
      const xs = md.gridXs(grid),
        ys = md.gridYs(grid);
      let c = xs.findIndex((x, k) => k < xs.length - 1 && p.x >= x && p.x < xs[k + 1]),
        r = ys.findIndex((y, k) => k < ys.length - 1 && p.y >= y && p.y < ys[k + 1]);
      {
        const m = md.mergeAt(grid, r, c);
        if (m) {
          r = m.r0;
          c = m.c0;
        }
      }
      const ex = items[pi].find(t => t.type === 'text' && t.inGrid === grid.id && t.cell === `${r}:${c}`);
      if (ex) {
        md.selId = ex.id;
        md.startTextEdit(ex, e);
        return;
      }
      const d = md.defaultRun();
      const c1 = md.mergeAt(grid, r, c)?.c1 ?? c + 1;
      const t = {
        id: md.nid(),
        type: 'text',
        kind: 'box',
        inGrid: grid.id,
        cell: `${r}:${c}`,
        x: xs[c] + 3,
        y: ys[r] + 2,
        w: xs[c1] - xs[c] - 6,
        wrap: true,
        lh: Math.round(d.sz * 1.2 * 100) / 100,
        align: 'left',
        indent: 0,
        runs: [],
        def: md.propsOf(d),
        _fresh: true,
      };
      items[pi].push(t);
      md.selId = t.id;
      md.startTextEdit(t);
      return;
    }
    if (md.mode === 'edittext') {
      if (lnEl) {
        e.preventDefault();
        const key = lnEl.dataset.key,
          p0 = p,
          fromGrip = lnEl.classList.contains('ln-grip');
        // col mouse, come in Word: il clic mette subito il cursore fra le lettere cliccate e trascinando si selezionano
        // le parole; il paragrafo si sposta dalla maniglia viola (col dito resta: tocco = scrivi, trascina = sposta)
        if (!fromGrip && e.pointerType === 'mouse') {
          const t2 = md.convertBlock(pi, key);
          if (t2) {
            t2._fresh = true;
            md.selId = t2.id;
            md.scriviQui(t2, e);
          }
          return;
        }
        let moved = false,
          t = null,
          orig = null,
          d = [0, 0],
          els = [];
        // dalla maniglia: il blocco si prende subito (resta selezionato anche con un solo clic)
        const take = () => {
          t = md.convertBlock(pi, key);
          if (!t) return false;
          orig = { x: t.x, y: t.y };
          md.activeId = t.id;
          md.selId = t.id;
          md.dragXY = { id: t.id, dx: 0, dy: 0 };
          md.goLive();
          md.render();
          md.drawProps();
          return true;
        };
        if (fromGrip && !take()) return;
        md.dragLoop(
          e,
          (q, ev) => {
            if (!moved && Math.hypot(q.x - p0.x, q.y - p0.y) * viewer.cur < 4) return;
            if (!moved && md.editing) return; // la pressione lunga ha già aperto il testo: il dito che scivola non sposta
            if (!moved) {
              moved = true;
              if (!t && !take()) return;
              ov.classList.add('dragging');
            }
            if (!t) return;
            d = md.snapMove(q.x - p0.x, q.y - p0.y, ev, t, orig);
            md.dragXY.dx = d[0];
            md.dragXY.dy = d[1];
            els = md.dragEls(t.id).filter(el => !el.classList.contains('it-cover'));
            const z = viewer.cur;
            for (const el of els) el.style.transform = `translate(${d[0] * z}px, ${d[1] * z}px)`;
          },
          (pt, ev) => {
            ov.classList.remove('dragging');
            md.dragXY = null;
            md.guides(null, null);
            if (moved && t) {
              t.x = orig.x + d[0];
              t.y = orig.y + d[1];
              md.activeId = null;
              if (t.scan) md.ensureComp(pi, t);
              md.commit();
              md.drawProps();
              md.render();
              md.endLive();
              md.addGrip();
            } else if (fromGrip && t) {
              md.activeId = null;
              md.render();
              md.drawProps();
              md.endLive();
              md.addGrip();
            } else if (!moved && ev.type !== 'pointercancel' && !fromGrip && !md.editing) {
              const t2 = md.convertBlock(pi, key);
              if (t2) {
                md.selId = t2.id;
                t2._fresh = true;
                md.startTextEdit(t2, e);
              }
            }
          },
          { fast: true },
        );
        return;
      }
      if (it && it.type !== 'cover') {
        e.preventDefault();
        md.selId = it.id;
        md.render();
        md.drawProps();
        md.startMove(it, p, e);
        return;
      }
      md.selId = null;
      md.render();
      md.drawProps();
      return;
    }
    if (md.mode === 'select') {
      if (it && it.type !== 'cover') {
        e.preventDefault();
        md.selId = it.id;
        md.render();
        md.drawProps();
        md.startMove(it, p, e);
      } else {
        md.selId = null;
        md.render();
        md.drawProps();
      }
      return;
    }
    e.preventDefault();
    if (md.mode === 'text') {
      // clic: casella che si allarga mentre scrivi; trascinamento: casella della larghezza scelta (il testo va a capo)
      const d = md.defaultRun();
      const t = {
        id: md.nid(),
        type: 'text',
        kind: 'box',
        x: p.x,
        y: p.y - d.sz * 0.9,
        w: 0,
        wrap: false,
        lh: Math.round(d.sz * 1.2 * 100) / 100,
        align: st.align,
        indent: 0,
        runs: [],
        def: md.propsOf(d),
        _fresh: true,
      };
      items[pi].push(t);
      md.selId = t.id;
      let dragged = false;
      md.dragLoop(
        e,
        q => {
          if (Math.abs(q.x - p.x) * viewer.cur > 8) {
            dragged = true;
            t.x = Math.min(p.x, q.x);
            t.w = Math.abs(q.x - p.x);
            t.wrap = true;
          }
        },
        () => md.startTextEdit(t),
      );
      return;
    }
    if (md.mode === 'pen') {
      const it2 = { id: md.nid(), type: 'pen', points: [[p.x, p.y]], color: colors.pen, stroke: st.stroke };
      items[pi].push(it2);
      md.dragLoop(
        e,
        q => {
          const l = it2.points[it2.points.length - 1];
          if (Math.hypot(q.x - l[0], q.y - l[1]) > 0.7) it2.points.push([q.x, q.y]);
        },
        () => {
          if (it2.points.length < 2) it2.points.push([p.x + 0.3, p.y + 0.3]);
          md.commit();
        },
      );
      return;
    }
    if (md.mode === 'line' || md.mode === 'arrow') {
      const it2 = { id: md.nid(), type: md.mode, x1: p.x, y1: p.y, x2: p.x, y2: p.y, color: colors.rect, stroke: st.stroke };
      items[pi].push(it2);
      md.dragLoop(
        e,
        (q, ev) => {
          let dx = q.x - p.x,
            dy = q.y - p.y;
          if (ev.shiftKey) {
            if (Math.abs(dx) > Math.abs(dy)) dy = 0;
            else dx = 0;
          }
          it2.x2 = p.x + dx;
          it2.y2 = p.y + dy;
        },
        () => {
          if (Math.hypot(it2.x2 - it2.x1, it2.y2 - it2.y1) < 3) items[pi] = items[pi].filter(x => x !== it2);
          else {
            md.selId = it2.id;
            md.commit();
            md.drawProps();
          }
        },
      );
      return;
    }
    const base = { id: md.nid(), type: md.mode, x: p.x, y: p.y, w: 0, h: 0 };
    if (md.mode === 'rect' || md.mode === 'ellipse') Object.assign(base, { color: colors.rect, stroke: st.stroke, fill: st.fill });
    if (md.mode === 'hl') Object.assign(base, { color: colors.hl });
    items[pi].push(base);
    md.dragLoop(
      e,
      q => {
        base.x = Math.min(p.x, q.x);
        base.y = Math.min(p.y, q.y);
        base.w = Math.abs(q.x - p.x);
        base.h = Math.abs(q.y - p.y);
      },
      () => {
        if (base.w < 3 || base.h < 3) {
          items[pi] = items[pi].filter(x => x !== base);
        } else if (md.inParole(pi, base)) {
          // evidenziato sul testo modificabile: ora colora le parole (segni.js)
          md.commit();
          md.render();
        } else {
          md.selId = base.id;
          md.commit();
          md.drawProps();
        }
      },
    );
  }
  Object.assign(md, { premi });
}
