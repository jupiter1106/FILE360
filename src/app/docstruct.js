import { pigro } from './fondamenta.js';
import { PDFLib } from './librerie.js';
/* file360 · DocStruct: la struttura di un PDF (titoli, paragrafi, tabelle) per Word, Office e Migliora. Caricato al primo uso (carica). */
/* ---------- struttura del documento da portare nei file nuovi: segnalibri e allegati ----------
   Unisci, Dividi, Organizza e Migliora creano un PDF nuovo con le pagine copiate: senza questo, segnalibri (anche a
   più livelli) e file allegati andavano persi. I segnalibri si rileggono come albero e si riportano sulle pagine nella
   loro nuova posizione; gli allegati si copiano così come sono. */
export const DocStruct = pigro(() => {
  const { PDFName, PDFDict, PDFArray, PDFRef, PDFString, PDFHexString, PDFNumber, PDFObjectCopier } = PDFLib;
  const N = s => PDFName.of(s);
  const txt = o => (o && o.decodeText ? o.decodeText() : o instanceof PDFName ? o.decodeText() : '');
  function nameTree(ctx, node, want, depth = 0) {
    node = node instanceof PDFRef ? ctx.lookup(node) : node;
    if (!(node instanceof PDFDict) || depth > 30) return null;
    const names = ctx.lookup(node.get(N('Names')));
    if (names instanceof PDFArray) for (let i = 0; i + 1 < names.size(); i += 2) if (txt(ctx.lookup(names.get(i))) === want) return names.get(i + 1);
    const kids = ctx.lookup(node.get(N('Kids')));
    if (kids instanceof PDFArray)
      for (const k of kids.asArray()) {
        const r = nameTree(ctx, k, want, depth + 1);
        if (r) return r;
      }
    return null;
  }
  function allNames(ctx, node, out = [], depth = 0) {
    node = node instanceof PDFRef ? ctx.lookup(node) : node;
    if (!(node instanceof PDFDict) || depth > 30) return out;
    const names = ctx.lookup(node.get(N('Names')));
    if (names instanceof PDFArray) for (let i = 0; i + 1 < names.size(); i += 2) out.push([txt(ctx.lookup(names.get(i))), names.get(i + 1)]);
    const kids = ctx.lookup(node.get(N('Kids')));
    if (kids instanceof PDFArray) for (const k of kids.asArray()) allNames(ctx, k, out, depth + 1);
    return out;
  }
  // l'albero dei segnalibri: [{ title, page (indice da 0, o null), top, kids }]
  function outline(doc) {
    try {
      const ctx = doc.context,
        look = o => (o instanceof PDFRef ? ctx.lookup(o) : o);
      const pageIdx = new Map(doc.getPages().map((p, i) => [p.ref.toString(), i]));
      const cat = doc.catalog,
        namesD = look(cat.get(N('Names'))),
        destsTree = namesD instanceof PDFDict ? namesD.get(N('Dests')) : null,
        destsDict = look(cat.get(N('Dests')));
      const named = n => (destsDict instanceof PDFDict && destsDict.get(N(n))) || (destsTree && nameTree(ctx, destsTree, n)) || null;
      const destOf = d => {
        d = look(d);
        if (d instanceof PDFString || d instanceof PDFHexString || d instanceof PDFName) d = look(named(txt(d)));
        if (d instanceof PDFDict) d = look(d.get(N('D')));
        if (d instanceof PDFArray && d.size()) {
          const r = d.get(0),
            i = r instanceof PDFRef ? pageIdx.get(r.toString()) : r instanceof PDFNumber ? r.asNumber() : undefined;
          const t = d.size() > 3 ? look(d.get(3)) : null;
          return { page: i ?? null, top: t instanceof PDFNumber ? t.asNumber() : null };
        }
        return { page: null, top: null };
      };
      let budget = 20000;
      const walk = (it, depth) => {
        const out = [],
          seen = new Set();
        while (it instanceof PDFDict && !seen.has(it) && budget-- > 0) {
          seen.add(it);
          let dst = { page: null, top: null };
          const a = look(it.get(N('A')));
          if (a instanceof PDFDict && txt(a.get(N('S'))) === 'GoTo') dst = destOf(a.get(N('D')));
          else if (it.has(N('Dest'))) dst = destOf(it.get(N('Dest')));
          out.push({ title: txt(look(it.get(N('Title')))), ...dst, kids: depth < 25 ? walk(look(it.get(N('First'))), depth + 1) : [] });
          it = look(it.get(N('Next')));
        }
        return out;
      };
      const root = look(cat.get(N('Outlines')));
      return root instanceof PDFDict ? walk(look(root.get(N('First'))), 0) : [];
    } catch (e) {
      console.warn('segnalibri', e);
      return [];
    }
  }
  // riporta l'albero sulle pagine nuove (map: indice d'origine → indice nel file nuovo, o undefined se la pagina non c'è)
  function remap(items, map) {
    return items.flatMap(it => {
      const kids = remap(it.kids || [], map),
        p = it.page != null ? map(it.page) : undefined;
      if (p == null && !kids.length) return [];
      return [{ ...it, page: p ?? kids.find(k => k.page != null)?.page ?? null, top: p != null ? it.top : null, kids }];
    });
  }
  function writeOutline(out, items) {
    if (!items.length) return;
    const ctx = out.context,
      pages = out.getPages(),
      rootRef = ctx.nextRef();
    const build = (list, parentRef) => {
      const refs = list.map(() => ctx.nextRef());
      let total = 0;
      list.forEach((it, k) => {
        const d = ctx.obj({ Title: PDFHexString.fromText(it.title || ' '), Parent: parentRef });
        if (k) d.set(N('Prev'), refs[k - 1]);
        if (k < list.length - 1) d.set(N('Next'), refs[k + 1]);
        if (it.page != null && pages[it.page]) d.set(N('Dest'), ctx.obj([pages[it.page].ref, N('XYZ'), null, it.top ?? null, null]));
        if (it.kids?.length) {
          const c = build(it.kids, refs[k]);
          d.set(N('First'), c.first);
          d.set(N('Last'), c.last);
          d.set(N('Count'), PDFNumber.of(-c.count));
        }
        ctx.assign(refs[k], d);
        total++;
      });
      return { first: refs[0], last: refs[refs.length - 1], count: total };
    };
    const top = build(items, rootRef);
    ctx.assign(rootRef, ctx.obj({ Type: 'Outlines', First: top.first, Last: top.last, Count: PDFNumber.of(top.count) }));
    out.catalog.set(N('Outlines'), rootRef);
  }
  // allegati: [[nome, specifica del file]] da più documenti, copiati nel file nuovo (nomi doppi resi unici)
  function attachments(src) {
    try {
      const n = src.catalog.lookup(N('Names'));
      const ef = n instanceof PDFDict ? n.get(N('EmbeddedFiles')) : null;
      return ef ? allNames(src.context, ef) : [];
    } catch {
      return [];
    }
  }
  function copyAttachments(out, list) {
    // list: [{ src, items: [[nome, rif]] }]
    const names = [],
      used = new Set();
    for (const { src, items } of list) {
      if (!items.length) continue;
      const copier = PDFObjectCopier.for(src.context, out.context);
      for (const [name, ref] of items) {
        let n = name || 'allegato',
          k = 2;
        while (used.has(n)) n = `${name} (${k++})`;
        used.add(n);
        try {
          names.push([n, copier.copy(ref)]);
        } catch (e) {
          console.warn('allegato', e);
        }
      }
    }
    if (!names.length) return;
    names.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const ctx = out.context,
      arr = ctx.obj(names.flatMap(([n, r]) => [PDFHexString.fromText(n), r]));
    let nd = out.catalog.lookup(N('Names'));
    if (!(nd instanceof PDFDict)) {
      nd = ctx.obj({});
      out.catalog.set(N('Names'), nd);
    }
    nd.set(N('EmbeddedFiles'), ctx.obj({ Names: arr }));
  }
  /* struttura per l'accessibilità (tag): l'albero degli elementi di ogni file d'origine, con le pagine e le annotazioni del
     file nuovo al posto di quelle vecchie. Gli elementi che stavano solo su pagine tolte si eliminano; i numeri che legano
     il contenuto delle pagine agli elementi (StructParents) ripartono da capo, file dopo file, e la tabella che li raccoglie
     (ParentTree) si ricostruisce. parts: [{ src, map, tagMap? (solo le pagine copiate così come sono) }] */
  function numTree(ctx, node, out = new Map(), depth = 0) {
    node = node instanceof PDFRef ? ctx.lookup(node) : node;
    if (!(node instanceof PDFDict) || depth > 30) return out;
    const nums = ctx.lookup(node.get(N('Nums')));
    if (nums instanceof PDFArray)
      for (let i = 0; i + 1 < nums.size(); i += 2) {
        const k = ctx.lookup(nums.get(i));
        if (k instanceof PDFNumber) out.set(k.asNumber(), nums.get(i + 1));
      }
    const kids = ctx.lookup(node.get(N('Kids')));
    if (kids instanceof PDFArray) for (const k of kids.asArray()) numTree(ctx, k, out, depth + 1);
    return out;
  }
  function tags(out, parts) {
    const ctx = out.context,
      outPages = out.getPages(),
      rootRef = ctx.nextRef(),
      docRef = ctx.nextRef();
    const DEAD = ctx.register(ctx.obj({})),
      dead = r => r instanceof PDFRef && r.toString() === DEAD.toString();
    const tops = [],
      nums = [],
      roleMap = ctx.obj({}),
      classMap = ctx.obj({}),
      tagged = new Set();
    let next = 0,
      lang = null;
    const numOf = (c, o) => {
      const v = c.lookup(o);
      return v instanceof PDFNumber ? v.asNumber() : null;
    };
    // una pagina usata più volte (Duplica): ogni copia riceve la sua parte di struttura, come il contenuto che si ripete
    const rounds = [];
    for (const p of parts) {
      if (!p.src) continue;
      const all = (p.tagMap || p.map).all,
        n = all ? Math.max(1, ...p.src.getPageIndices().map(k => all(k).length)) : 1;
      for (let r = 0; r < Math.min(n, 20); r++) rounds.push({ p, map: r === 0 ? p.tagMap || p.map : k => all(k)[r] });
    }
    for (const { p, map } of rounds) {
      const sctx = p.src.context,
        L = o => (o instanceof PDFRef ? sctx.lookup(o) : o);
      const rootV = p.src.catalog.get(N('StructTreeRoot')),
        root = L(rootV);
      if (!(root instanceof PDFDict)) continue;
      const srcPages = p.src.getPages(),
        keep = [];
      const copier = PDFObjectCopier.for(sctx, ctx),
        seed = (a, b) => {
          if (a instanceof PDFRef) copier.traversedObjects.set(a, b);
        };
      if (rootV instanceof PDFRef) seed(rootV, rootRef);
      srcPages.forEach((sp, si) => {
        const oi = map(si),
          op = oi != null ? outPages[oi] : null,
          ok = op && !tagged.has(oi);
        seed(sp.ref, ok ? op.ref : DEAD);
        const sa = L(sp.node.get(N('Annots'))),
          oa = ok ? ctx.lookup(op.node.get(N('Annots'))) : null;
        const sl = sa instanceof PDFArray ? sa.asArray() : [],
          ol = oa instanceof PDFArray ? oa.asArray() : [];
        sl.forEach((a, k) => seed(a, ok && ol.length === sl.length && ol[k] instanceof PDFRef ? ol[k] : DEAD));
        if (ok) {
          tagged.add(oi);
          keep.push({ sp, op, sl, ol: ol.length === sl.length ? ol : [] });
        }
      });
      if (!keep.length) continue;
      let K = L(root.get(N('K')));
      const list = K instanceof PDFArray ? K.asArray() : K ? [root.get(N('K'))] : [];
      const lg = L(p.src.catalog.get(N('Lang')));
      for (const k of list) {
        try {
          const c = copier.copy(k),
            e = ctx.lookup(c);
          if (e instanceof PDFDict) {
            if (lg && !e.has(N('Lang'))) e.set(N('Lang'), copier.copy(lg));
            tops.push(c);
          }
        } catch (e) {
          console.warn('tag', e);
        }
      }
      if (lg && !lang) lang = copier.copy(lg);
      for (const [mapD, dst] of [
        [L(root.get(N('RoleMap'))), roleMap],
        [L(root.get(N('ClassMap'))), classMap],
      ])
        if (mapD instanceof PDFDict)
          for (const [kk, vv] of mapD.entries())
            if (!dst.has(kk)) {
              try {
                dst.set(kk, copier.copy(vv));
              } catch {}
            }
      // numeri nuovi per pagine, annotazioni e disegni (XObject) delle pagine tenute
      const pt = numTree(sctx, root.get(N('ParentTree')));
      const renum = (sNode, oNode, key) => {
        const k = numOf(sctx, sNode.get(N(key)));
        if (k == null || !pt.has(k)) {
          oNode.delete(N(key));
          return;
        }
        try {
          nums.push(next, copier.copy(pt.get(k)));
          oNode.set(N(key), PDFNumber.of(next++));
        } catch {
          oNode.delete(N(key));
        }
      };
      for (const { sp, op, sl, ol } of keep) {
        renum(sp.node, op.node, 'StructParents');
        sl.forEach((a, k) => {
          const sa = L(a),
            oa = ol[k] ? ctx.lookup(ol[k]) : null;
          if (sa instanceof PDFDict && oa instanceof PDFDict) {
            if (sa.has(N('StructParent'))) renum(sa, oa, 'StructParent');
            else oa.delete(N('StructParent'));
          }
        });
        const sx = L(L(sp.node.get(N('Resources')))?.get?.(N('XObject'))),
          ox = ctx.lookup(ctx.lookup(op.node.get(N('Resources')))?.get?.(N('XObject')));
        if (sx instanceof PDFDict && ox instanceof PDFDict)
          for (const [nmK, v] of sx.entries()) {
            const so = L(v),
              oo = ctx.lookup(ox.get(nmK));
            if (so?.dict && oo?.dict && so.dict.has(N('StructParents'))) renum(so.dict, oo.dict, 'StructParents');
          }
      }
    }
    // pagine senza tag (o doppioni di una pagina già legata): niente numeri che punterebbero a elementi sbagliati
    outPages.forEach((op, i) => {
      if (tagged.has(i)) return;
      op.node.delete(N('StructParents'));
      const oa = ctx.lookup(op.node.get(N('Annots')));
      if (oa instanceof PDFArray)
        for (const a of oa.asArray()) {
          const d = ctx.lookup(a);
          if (d instanceof PDFDict) d.delete(N('StructParent'));
        }
    });
    if (!tops.length) {
      ctx.delete(DEAD);
      return false;
    }
    // potatura: via i rimandi a pagine e annotazioni tolte, e gli elementi rimasti vuoti
    const seen = new Set(),
      alive = new Set();
    const prune = (ref, inheritedDead) => {
      const ok = prune1(ref, inheritedDead),
        e = ctx.lookup(ref);
      if (ok) alive.add(e);
      else if (ref instanceof PDFRef) ctx.delete(ref);
      return ok;
    };
    const prune1 = (ref, inheritedDead) => {
      const e = ctx.lookup(ref);
      if (!(e instanceof PDFDict)) return true;
      if (seen.has(e)) return alive.has(e);
      seen.add(e);
      const pgDead = dead(e.get(N('Pg'))) || (inheritedDead && !e.has(N('Pg')));
      const K = e.get(N('K'));
      if (K == null) return !pgDead;
      const arr = ctx.lookup(K) instanceof PDFArray ? ctx.lookup(K).asArray() : [K];
      const kept = arr.filter(k => {
        const v = ctx.lookup(k);
        if (v instanceof PDFNumber) return !pgDead;
        if (v instanceof PDFDict) {
          const t = v.get(N('Type')),
            tn = t instanceof PDFName ? t.decodeText() : '';
          if (tn === 'MCR') return !(dead(v.get(N('Pg'))) || (!v.has(N('Pg')) && pgDead));
          if (tn === 'OBJR') return !dead(v.get(N('Obj'))) && !dead(v.get(N('Pg')));
          return prune(k, pgDead);
        }
        return true;
      });
      if (!kept.length) return false;
      if (kept.length !== arr.length) e.set(N('K'), kept.length === 1 && !(ctx.lookup(kept[0]) instanceof PDFNumber) ? kept[0] : ctx.obj(kept));
      if (dead(e.get(N('Pg')))) e.delete(N('Pg'));
      return true;
    };
    const live = tops.filter(t => prune(t, false));
    ctx.delete(DEAD);
    if (!live.length) return false;
    // nei rimandi della tabella restano solo elementi vivi
    for (let i = 1; i < nums.length; i += 2) {
      const v = ctx.lookup(nums[i]);
      if (v instanceof PDFArray) nums[i] = ctx.obj(v.asArray().map(r => (r instanceof PDFRef && alive.has(ctx.lookup(r)) ? r : PDFLib.PDFNull)));
      else if (!(nums[i] instanceof PDFRef && alive.has(v))) nums[i] = PDFLib.PDFNull;
    }
    let K;
    if (live.length === 1) {
      K = live[0];
      const e = ctx.lookup(K);
      if (e instanceof PDFDict) e.set(N('P'), rootRef);
    } else {
      ctx.assign(docRef, ctx.obj({ Type: 'StructElem', S: 'Document', P: rootRef, K: live }));
      live.forEach(r => {
        const e = ctx.lookup(r);
        if (e instanceof PDFDict) e.set(N('P'), docRef);
      });
      K = docRef;
    }
    const rootD = ctx.obj({ Type: 'StructTreeRoot', K, ParentTree: ctx.obj({ Nums: ctx.obj(nums) }), ParentTreeNextKey: PDFNumber.of(next) });
    if (roleMap.keys().length) rootD.set(N('RoleMap'), roleMap);
    if (classMap.keys().length) rootD.set(N('ClassMap'), classMap);
    ctx.assign(rootRef, rootD);
    out.catalog.set(N('StructTreeRoot'), rootRef);
    out.catalog.set(N('MarkInfo'), ctx.obj({ Marked: true }));
    if (lang && !out.catalog.has(N('Lang'))) out.catalog.set(N('Lang'), lang);
    return true;
  }
  /* tutto insieme, per i casi comuni: parts = [{ src, map(indice d'origine) → indice nel nuovo, title? (un livello in più) }] */
  function carry(out, parts) {
    const items = [];
    for (const p of parts) {
      const ol = remap(outline(p.src), p.map);
      if (p.title != null) {
        const first = p.first ?? ol.find(x => x.page != null)?.page ?? null;
        items.push({ title: p.title, page: first, top: null, kids: ol });
      } else items.push(...ol);
    }
    try {
      writeOutline(out, items);
    } catch (e) {
      console.warn('segnalibri', e);
    }
    try {
      copyAttachments(
        out,
        parts.filter(p => p.attach !== false).map(p => ({ src: p.src, items: attachments(p.src) })),
      );
    } catch (e) {
      console.warn('allegati', e);
    }
    if (parts.some(p => p.src && p.tags !== false))
      try {
        tags(
          out,
          parts.filter(p => p.tags !== false),
        );
      } catch (e) {
        console.warn('tag', e);
        out.catalog.delete(N('StructTreeRoot'));
      }
  }
  return { outline, remap, writeOutline, attachments, copyAttachments, carry, tags };
});
