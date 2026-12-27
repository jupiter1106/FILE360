import { guessFont, sec, tick } from '../attrezzi-pdf.js';
import { modal, plural, toast } from '../avvio.js';
import { ocrPhrases } from '../compila.js';
import { FillKit, FormMemory, formMemoryDialog } from '../fillkit.js';
import { h, ic } from '../fondamenta.js';
import { FormDetect } from '../form-detect.js';
import { Busy, withBusy } from '../lavori.js';
import { librerie } from '../librerie.js';
import { makeOcrWorker, ocrRecognizePage } from '../ocr-motore.js';
import { itemCharBox } from '../ocr-strumento.js';
/* Compila moduli: parole delle scansioni, rilevamento dei campi, memoria, I miei dati, compilazione guidata sul telefono */
export function compilaCampi(cm) {
  function ocrItems(pageNo) {
    if (cm.ocrCache.has(pageNo)) return cm.ocrCache.get(pageNo);
    const job = (async () => {
      try {
        await librerie('tesseract');
      } catch {}
      cm.ocrW ||= makeOcrWorker(new Set(['ita']), 300);
      const pg = await cm.doc.pdfjs.getPage(pageNo),
        vp = pg.getViewport({ scale: 1 });
      const rec = await ocrRecognizePage(await cm.ocrW, cm.doc.pdfjs, pageNo, { dpi: 300, auto: true, fix: true, langs: new Set(['ita']) });
      const k = vp.width / (rec.r.canvas.width || (vp.width * 300) / 72);
      const out = ocrPhrases(rec.data, k);
      rec.r.canvas.width = 0;
      rec.prep?.release?.();
      return out;
    })().catch(e => {
      console.warn(e);
      return [];
    });
    cm.ocrCache.set(pageNo, job);
    return job;
  }
  async function loadLabels(pi) {
    if (cm.labelsCache.has(pi)) return cm.labelsCache.get(pi);
    if (cm.ocrCache.has(pi + 1)) {
      const o = await cm.ocrCache.get(pi + 1);
      cm.labelsCache.set(pi, o);
      return o;
    }
    const pg = await cm.doc.pdfjs.getPage(pi + 1),
      vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (typeof it.str !== 'string' || !it.str.trim()) continue;
      it._fam = guessFont('', tc.styles[it.fontName]?.fontFamily || '');
      const b = itemCharBox(it, 0, it.str.length, vp);
      items.push({ it, str: it.str, b: { x: b.x + 1.5, y: b.y + 1.5, w: b.w - 3, h: b.h - 3 } });
    }
    cm.labelsCache.set(pi, items);
    return items;
  }
  /* etichette leggibili per i campi già presenti («Text1» → «Codice fiscale») */
  async function labelExisting() {
    const pages = [...new Set(cm.fields.filter(f => f.ex).map(f => f.page))];
    for (const pi of pages) {
      let items;
      try {
        items = await loadLabels(pi);
      } catch {
        continue;
      }
      for (const f of cm.fields)
        if (f.ex && f.page === pi && f.near === undefined && f.type !== 'radio') {
          f.near = FormDetect.labelFor(f, items) || '';
          f._sem = undefined;
        }
    }
    if (cm.st.mode === 'fill') {
      cm.drawSide();
      cm.viewer.refresh();
    }
  }
  const defaultName = f => {
    const n = cm.fields.filter(o => !o.ex && (o.type === 'check') === (f.type === 'check')).length + 1;
    return (f.type === 'check' ? 'Casella ' : 'Campo ') + n;
  };
  function uniqueName(base, self) {
    base =
      String(base || 'Campo')
        .replace(/\./g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60) || 'Campo';
    const taken = new Set(cm.fields.filter(o => o !== self && !cm.isRemoved(o)).map(o => o.name));
    if (!taken.has(base)) return base;
    for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
  }

  const keyh = e => {
    const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if (inField) return;
    if (cm.st.mode === 'fill' && cm.st.osel) {
      const o = cm.objs.find(x => x.id === cm.st.osel);
      if (!o) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        cm.snap();
        cm.objs = cm.objs.filter(x => x !== o);
        cm.st.osel = null;
        cm.viewer.refresh();
      } else if (e.key === 'Escape') {
        cm.st.osel = null;
        cm.viewer.refresh();
      } else if (/^Arrow/.test(e.key)) {
        e.preventDefault();
        cm.snap();
        const d = e.shiftKey ? 5 : 0.5;
        if (e.key === 'ArrowLeft') o.x -= d;
        if (e.key === 'ArrowRight') o.x += d;
        if (e.key === 'ArrowUp') o.y -= d;
        if (e.key === 'ArrowDown') o.y += d;
        cm.viewer.refresh();
      }
      return;
    }
    if (cm.st.mode !== 'edit' || !cm.st.sel) return;
    const f = cm.fields.find(x => x.id === cm.st.sel);
    if (!f) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      removeField(f);
    } else if (e.key === 'Escape') {
      cm.st.sel = null;
      cm.viewer.refresh();
      cm.drawSide();
    } else if (/^Arrow/.test(e.key) && (!f.ex || f.ex.nw === 1)) {
      e.preventDefault();
      cm.snap();
      const d = e.shiftKey ? 5 : 0.5;
      if (e.key === 'ArrowLeft') f.x -= d;
      if (e.key === 'ArrowRight') f.x += d;
      if (e.key === 'ArrowUp') f.y -= d;
      if (e.key === 'ArrowDown') f.y += d;
      if (f.ex) f.moved = true;
      cm.viewer.refresh();
    }
  };

  function removeField(f) {
    cm.snap();
    if (f.ex) {
      if (!cm.removed.includes(f.ex.name)) cm.removed.push(f.ex.name);
    } else cm.fields = cm.fields.filter(x => x !== f);
    cm.st.sel = null;
    cm.changed();
  }

  /* ---------- rilevamento ---------- */
  async function detect(pages, manual) {
    let found = 0;
    const ok = await withBusy(
      'Ricerca dei campi…',
      async () => {
        for (let k = 0; k < pages.length; k++) {
          const pi = pages[k];
          Busy.set(k / pages.length, pages.length > 1 ? `Pagina ${pi + 1} di ${cm.N}` : '');
          Busy.check();
          const res = await FormDetect.detectPage(cm.doc.pdfjs, pi + 1, {
            ...cm.st.opt,
            ocr: p => {
              Busy.set(k / pages.length, `Pagina ${pi + 1}: lettura dei nomi dei campi (scansione)…`);
              return ocrItems(p);
            },
          });
          const keep = cm.fields.filter(f => f.page !== pi || f.src !== 'auto' || cm.filled(f));
          const others = keep.filter(f => f.page === pi && !cm.isRemoved(f));
          cm.fields = keep;
          for (const d of res.fields) {
            if (
              others.some(o => {
                const iw = Math.min(o.x + o.w, d.x + d.w) - Math.max(o.x, d.x),
                  ih = Math.min(o.y + o.h, d.y + d.h) - Math.max(o.y, d.y);
                return iw > 0 && ih > 0 && iw * ih > 0.3 * Math.min(o.w * o.h, d.w * d.h);
              })
            )
              continue;
            const f = {
              id: ++cm.fid,
              page: pi,
              x: d.x,
              y: d.y,
              w: d.w,
              h: d.h,
              type: d.type,
              kind: d.kind,
              maxLen: d.maxLen || 0,
              src: 'auto',
              value: d.type === 'check' ? false : '',
              req: !!d.req,
              lab0: d.label || '',
            };
            f.name = uniqueName(d.label || defaultName(f));
            cm.fields.push(f);
            found++;
          }
          await markExclusive(pi);
          cm.detected.add(pi);
          if (!res.hasText) cm.scanned++;
          await tick();
        }
        return true;
      },
      { cancellable: true },
    );
    cm.st.sel = null;
    cm.changed();
    if (ok && manual) toast(found ? `${plural(found, 'campo trovato', 'campi trovati')}` : 'Nessun nuovo campo trovato in questa pagina');
    return found;
  }

  async function markExclusive(pi) {
    let items = [];
    try {
      items = await loadLabels(pi);
    } catch {}
    // intestazione della colonna (SÌ | NO) sopra la casella
    const colHead = f => {
      let best = '',
        bd = 1e9;
      for (const t of items) {
        if (!/\p{L}/u.test(t.str)) continue;
        const cx = t.b.x + t.b.w / 2;
        if (Math.abs(cx - (f.x + f.w / 2)) > Math.max(14, t.b.w / 2 + 4)) continue;
        const d = f.y - (t.b.y + t.b.h);
        if (d < 0 || d > 160) continue;
        if (d < bd) {
          bd = d;
          best = t.str.trim();
        }
      }
      return best;
    };
    const checks = cm.fields.filter(f => f.page === pi && f.type === 'check' && f.src === 'auto').sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const c of checks) {
      const r = rows.find(r => Math.abs(r[0].y + r[0].h / 2 - (c.y + c.h / 2)) < 4);
      if (r) r.push(c);
      else rows.push([c]);
    }
    const YN = /^(s[iìí]|no|vero|falso)$/i;
    // colonna di caselle sotto un'istruzione «una sola» (es. «barrare una sola casella»): si escludono a vicenda
    const ONE = /\buna sola\b|\bsolo una\b|\buna delle\b|\bin alternativa\b|\bun(a|o) soltanto\b/i;
    const cols = [];
    for (const c of checks) {
      const col = cols.find(k => Math.abs(k[k.length - 1].x - c.x) < 4 && c.y - k[k.length - 1].y > 4 && c.y - k[k.length - 1].y < 34);
      if (col) col.push(c);
      else cols.push([c]);
    }
    for (const col of cols) {
      if (col.length < 2 || col.some(f => f.excl)) continue;
      const top = col[0];
      const head = items
        .filter(t => {
          const d = top.y - (t.b.y + t.b.h);
          return d >= -2 && d < 40 && t.b.x < top.x + 300 && t.b.x + t.b.w > top.x - 40;
        })
        .map(t => t.str)
        .join(' ');
      if (ONE.test(head)) {
        const g = 'x' + top.id;
        col.forEach(f => (f.excl = g));
      }
    }
    for (const r of rows) {
      if (r.length < 2 || r.length > 5) continue;
      r.sort((a, b) => a.x - b.x);
      if (r[r.length - 1].x - r[0].x > 220) continue;
      const labs = r.map(f => (f.lab0 || '').trim());
      const heads = r.map(colHead);
      if (labs.every(l => YN.test(l)) || (r.length === 2 && labs[0] && labs[0] === labs[1]) || heads.every(t => YN.test(t))) {
        const g = 'x' + r[0].id;
        r.forEach(f => (f.excl = g));
        // nomi leggibili: «domanda — Sì», «domanda — No»
        const q = labs.find(l => l && !YN.test(l)) || '';
        r.forEach((f, i) => {
          const opt = YN.test(labs[i]) ? labs[i] : YN.test(heads[i]) ? heads[i] : '';
          if (q && opt) {
            f.name = uniqueName(`${q} — ${opt}`, f);
            f._sem = undefined;
          }
        });
      }
    }
  }
  /* ---------- memoria: valori dell'ultima volta e dati ricorrenti ---------- */
  const sizesFor = () => cm.fp?.sizes || [];
  function memSection() {
    if (!FormMemory.enabled())
      return sec('Memoria', h('button', { class: 'btn sm ghost', onclick: () => formMemoryDialog(cm.drawSide) }, 'La memoria dei moduli è spenta: gestisci'));
    const live = cm.groups().filter(f => !f.ro);
    const last = cm.mem ? FormMemory.valuesFor(cm.mem, live, sizesFor()).filter(([f]) => !cm.filled(f)) : [];
    const rec = FormMemory.recurringFor(live, cm.labelOf, cm.isText).filter(([f]) => !cm.filled(f));
    if (!cm.mem && !rec.length)
      return h(
        'div',
        { class: 'muted small fm-note' },
        'I moduli che compili vengono ricordati su questo dispositivo: la prossima volta li riprendi in un clic. ',
        h('button', { class: 'linkish', onclick: () => formMemoryDialog(cm.drawSide) }, 'Gestisci'),
      );
    return sec(
      'Memoria',
      cm.mem
        ? h(
            'div',
            { class: 'small' },
            cm.mem.sameLayout
              ? `Hai già compilato questo modulo il ${new Date(cm.mem.entry.at).toLocaleDateString('it-IT')}.`
              : `Somiglia a un modulo compilato il ${new Date(cm.mem.entry.at).toLocaleDateString('it-IT')} («${cm.mem.entry.name}»).`,
          )
        : null,
      h(
        'div',
        { class: 'row', style: { flexWrap: 'wrap' } },
        last.length
          ? h(
              'button',
              { class: 'btn sm primary fm-last', onclick: () => fillPairs(last, 'valori dell’ultima volta') },
              ic('clock', 16),
              `Riprendi i valori (${last.length})`,
            )
          : null,
        rec.length
          ? h(
              'button',
              {
                class: 'btn sm fm-rec',
                title: rec.map(([, v, l]) => `${l}: ${v}`).join('\n'),
                onclick: () =>
                  fillPairs(
                    rec.map(([f, v]) => [f, v]),
                    'dati ricorrenti',
                  ),
              },
              ic('list', 16),
              `Dati ricorrenti (${rec.length})`,
            )
          : null,
        h('button', { class: 'btn sm ghost', onclick: () => formMemoryDialog(cm.drawSide) }, 'Gestisci'),
      ),
    );
  }
  function fillPairs(pairs, what) {
    cm.snap();
    let n = 0;
    for (const [f, v] of pairs) {
      if (cm.filled(f)) continue;
      if (f.type === 'check') {
        cm.setVal(f, !!v);
        cm.updateEl(f);
      } else if (f.type === 'radio' || f.type === 'select') {
        cm.setVal(f, v);
        cm.updateEl(f);
      } else {
        cm.setVal(f, String(v));
        cm.commit(f);
      }
      n++;
    }
    cm.recalc();
    cm.viewer.refresh();
    cm.drawSide();
    toast(n ? `${plural(n, 'campo compilato', 'campi compilati')} con i ${what}: controllali` : 'Nessun campo vuoto da compilare');
  }
  /* ---------- I miei dati ---------- */
  function profileMap() {
    const ctx = {},
      out = [];
    for (const f of cm.ordered()) {
      if (f.ro || f.calc || !(cm.isText(f) || f.type === 'select')) continue;
      const k = cm.keyOf(f, ctx);
      if (k) out.push([f, k]);
    }
    return out;
  }
  function fillFromProfile() {
    const p = FillKit.profile();
    if (!Object.values(p).some(v => String(v || '').trim())) return profileDialog(true);
    let n = 0;
    cm.snap();
    const seenEx = new Set();
    for (const [f, k] of profileMap()) {
      if (cm.filled(f) || (f.ex && seenEx.has(f.ex.name))) continue;
      let v = FillKit.profileValue(k, p);
      if (!v) continue;
      if (f.type === 'select') {
        const o = (f.options || []).find(o => o.toLowerCase() === v.toLowerCase());
        if (!o) continue;
        v = o;
      }
      if (f.type === 'comb') v = v.replace(/\s+/g, '');
      cm.setVal(f, v);
      if (f.type !== 'select') cm.commit(f);
      else cm.updateEl(f);
      n++;
      if (f.ex) seenEx.add(f.ex.name);
    }
    cm.viewer.refresh();
    cm.drawSide();
    toast(
      n ? `${plural(n, 'campo compilato', 'campi compilati')} con i tuoi dati: controllali` : 'Nessun campo vuoto corrisponde ai tuoi dati',
      n ? '' : 'error',
    );
  }
  function profileDialog(thenFill) {
    const p = FillKit.profile(),
      ins = {};
    const grid = h(
      'div',
      { class: 'prof-grid' },
      ...FillKit.PROFILE.map(([k, l]) => {
        const sem = { cf: 'cf', iban: 'iban', email: 'email', pec: 'email', cap: 'cap', piva: 'piva', telefono: 'tel', dataNascita: 'date' }[k];
        const msg = h('div', { class: 'err small' });
        const i = (ins[k] = h('input', {
          class: 'input',
          value: p[k] || '',
          autocomplete:
            {
              nome: 'given-name',
              cognome: 'family-name',
              email: 'email',
              telefono: 'tel',
              cap: 'postal-code',
              indirizzo: 'street-address',
              comune: 'address-level2',
            }[k] || 'off',
          inputmode: ['cap', 'telefono'].includes(k) ? (k === 'telefono' ? 'tel' : 'numeric') : undefined,
          autocapitalize: ['cf', 'iban', 'prov', 'provNascita'].includes(k) ? 'characters' : undefined,
          onblur: () => {
            if (sem) {
              const v = FillKit.normalize(sem, i.value.trim());
              i.value = v;
              msg.textContent = FillKit.check(sem, v) || '';
            }
          },
        }));
        return h('label', { class: 'field' + (['indirizzo', 'email', 'pec', 'iban'].includes(k) ? ' wide' : '') }, l, i, msg);
      }),
    );
    const m = modal(
      [
        h('h3', {}, 'I miei dati'),
        h(
          'p',
          { class: 'muted small' },
          'Servono a compilare i moduli in un clic: vengono riconosciuti i campi «Nome», «Codice fiscale», «Nato a… il…», ' +
            '«Residente in…» e così via. Restano salvati solo in questo browser, su questo dispositivo.',
        ),
        grid,
        h(
          'div',
          { class: 'row', style: { marginTop: '14px', flexWrap: 'wrap' } },
          cm.fields.length
            ? h(
                'button',
                {
                  class: 'btn sm',
                  title: 'Copia nei tuoi dati i valori già scritti in questo modulo',
                  onclick: () => {
                    let n = 0;
                    for (const [f, k] of profileMap())
                      if (ins[k] && cm.filled(f) && !ins[k].value.trim()) {
                        ins[k].value = String(f.value);
                        n++;
                      }
                    toast(n ? `${plural(n, 'dato preso', 'dati presi')} dal modulo` : 'Nessun dato nuovo nel modulo');
                  },
                },
                ic('download', 16),
                'Prendi dal modulo',
              )
            : null,
          h(
            'button',
            {
              class: 'btn sm ghost',
              onclick: () => {
                Object.values(ins).forEach(i => (i.value = ''));
              },
            },
            ic('eraser', 16),
            'Svuota',
          ),
          h('span', { class: 'grow' }),
          h(
            'button',
            {
              class: 'btn sm primary',
              onclick: () => {
                const np = {};
                for (const [k] of FillKit.PROFILE) {
                  const v = ins[k].value.trim();
                  if (v) np[k] = v;
                }
                if (!FillKit.saveProfile(np)) toast('Il browser non permette di salvare i dati (navigazione privata?)', 'error');
                m.close();
                cm.drawSide();
                if (thenFill && Object.keys(np).length) fillFromProfile();
              },
            },
            ic('check', 16),
            thenFill ? 'Salva e compila' : 'Salva',
          ),
        ),
      ],
      { width: 640 },
    );
  }

  const commitT = f => {
    if (cm.isText(f)) cm.commit(f);
  };
  function closeSheet() {
    if (!cm.sheet) return;
    const s = cm.sheet;
    cm.sheet = null;
    if (s.f) {
      s.f.focused = false;
      commitT(s.f);
    }
    s.el.remove();
    document.body.classList.remove('has-fsheet');
  }
  function openSheet(f) {
    if (f.ro || f.calc) return;
    if (!cm.sheet) {
      const lab = h('div', { class: 'fs-lab', id: 'fs-lab' }),
        err = h('div', { class: 'fs-err', id: 'fs-err', role: 'alert' }),
        pos = h('span', { class: 'muted small', id: 'fs-pos' });
      const inp = h('input', {
        class: 'input fs-in',
        autocomplete: 'off',
        spellcheck: false,
        'aria-labelledby': 'fs-lab',
        'aria-describedby': 'fs-pos fs-err',
      });
      const ta = h('textarea', { class: 'input fs-in', rows: 3, spellcheck: false, 'aria-labelledby': 'fs-lab', 'aria-describedby': 'fs-pos fs-err' });
      const box = h('div', { class: 'fs-box' });
      const prev = h(
        'button',
        { class: 'btn', 'aria-label': 'Campo precedente', onpointerdown: e => e.preventDefault(), onclick: () => step(-1) },
        ic('left', 18),
      );
      const next = h('button', { class: 'btn primary', onpointerdown: e => e.preventDefault(), onclick: () => step(1) }, 'Avanti', ic('right', 18));
      const done = h('button', { class: 'btn ghost', onclick: () => closeSheet() }, 'Fatto');
      const crop = h('canvas', { class: 'fs-crop', 'aria-hidden': 'true' });
      const el = h(
        'div',
        { class: 'fsheet', role: 'dialog', 'aria-label': 'Compilazione del campo' },
        h('div', { class: 'row' }, lab, h('span', { class: 'grow' }), pos),
        crop,
        box,
        err,
        h('div', { class: 'row' }, prev, done, h('span', { class: 'grow' }), next),
      );
      cm.sheet = { el, lab, err, inp, ta, box, pos, next, crop };
      const onIn = e => {
        const s = cm.sheet,
          F = s.f;
        if (!F) return;
        const t = e.target;
        let v = F.type === 'multi' ? t.value : t.value.replace(/\r?\n/g, ' ');
        const nv = cm.liveNorm(F, v);
        if (nv !== t.value) t.value = nv;
        cm.setVal(F, nv);
        F.err = null;
        s.err.textContent = '';
        cm.recalc();
        cm.updateCount();
        cm.listRow(F);
      };
      inp.addEventListener('input', onIn);
      ta.addEventListener('input', onIn);
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          step(1);
        }
      });
      document.body.append(el);
      document.body.classList.add('has-fsheet');
    }
    bind(f);
  }
  function bind(f) {
    const s = cm.sheet;
    if (s.f && s.f !== f) {
      s.f.focused = false;
      commitT(s.f);
    }
    s.f = f;
    f.focused = true;
    const sem = cm.semOfF(f);
    s.lab.replaceChildren(...[cm.labelOf(f) || 'Campo', f.req ? h('span', { class: 'req' }, ' *') : null].filter(Boolean));
    const L = cm.sheetList();
    const k = L.indexOf(f);
    s.pos.textContent = k >= 0 ? `${k + 1} di ${L.length}` : '';
    s.next.replaceChildren(...(k === L.length - 1 ? [ic('check', 18), 'Completa il modulo'] : ['Avanti', ic('right', 18)]));
    s.next.classList.toggle('primary', k === L.length - 1);
    s.err.textContent = f.err || '';
    drawCrop(f);
    if (!cm.isText(f)) {
      // caselle, scelte ed elenchi: pulsanti grandi al posto della tastiera
      if (document.activeElement && s.el.contains(document.activeElement)) document.activeElement.blur();
      const choice = (label, on, pick) =>
        h(
          'button',
          {
            class: 'btn fs-choice' + (on ? ' on' : ''),
            onclick: () => {
              cm.snap();
              pick();
              bind(f);
              cm.updateCount();
              cm.listRow(f);
              if (f.type === 'check' || f.type === 'radio')
                setTimeout(() => {
                  if (cm.sheet?.f === f) step(1);
                }, 220);
            },
          },
          on ? ic('check', 18) : null,
          label,
        );
      let opts;
      if (f.type === 'check')
        opts = [
          choice(f.excl ? 'Scegli questa' : 'Sì, spunta', !!f.value, () => {
            cm.checkSet(f, true);
          }),
          choice('No', !f.value, () => {
            cm.checkSet(f, false);
          }),
        ];
      else if (f.type === 'radio') {
        const grp = cm.fields.filter(o => o.type === 'radio' && o.name === f.name && !cm.isRemoved(o));
        const cur = grp.find(o => o.value)?.value || '';
        opts = grp.map(o =>
          choice(o.opt, cur === o.opt, () =>
            grp.forEach(x => {
              x.value = cur === o.opt ? '' : o.opt;
              cm.updateEl(x);
            }),
          ),
        );
      } else
        opts = (f.options || []).map(o =>
          choice(o, f.value === o, () => {
            cm.setVal(f, f.value === o ? '' : o);
          }),
        );
      s.box.replaceChildren(h('div', { class: 'fs-choices' }, opts));
      cm.goToField(f, false);
      cm.markList(f);
      return;
    }
    const useTa = f.type === 'multi';
    const inp = useTa ? s.ta : s.inp;
    if (!s.box.contains(inp)) s.box.replaceChildren(inp);
    if (!useTa) {
      inp.type = sem === 'email' ? 'email' : sem === 'tel' ? 'tel' : 'text';
      inp.inputMode =
        f.fmt?.kind === 'num' || f.fmt?.kind === 'pct'
          ? 'decimal'
          : sem === 'cap' || sem === 'date' || (f.type === 'comb' && /^\d*$/.test(f.value || '') && f.maxLen <= 8)
            ? 'numeric'
            : sem === 'tel'
              ? 'tel'
              : sem === 'email'
                ? 'email'
                : 'text';
      inp.autocapitalize = ['cf', 'iban', 'prov'].includes(sem) ? 'characters' : 'sentences';
      inp.maxLength = f.maxLen || 524288;
      inp.placeholder = sem === 'date' ? 'gg/mm/aaaa' : f.type === 'comb' ? '□'.repeat(Math.min(f.maxLen || 0, 16)) : '';
    }
    inp.value = cm.editText(f);
    inp.focus({ preventScroll: true });
    cm.goToField(f, false);
    cm.markList(f);
    cm.viewer.overlay.querySelectorAll('.fi.guided').forEach(e => e.classList.remove('guided'));
    cm.elOf(f)?.classList.add('guided');
  }
  // il pezzo di modulo intorno al campo, ingrandito: si capisce subito dove si sta scrivendo (utile nelle scansioni)
  function drawCrop(f) {
    const cv = cm.sheet?.crop;
    if (!cv) return;
    if (f.type === 'check' || f.type === 'radio') {
      cv.hidden = true;
      return;
    } // una casella ritagliata è solo una macchia sfocata
    const draw = () => {
      try {
        const src = cm.viewer.canvas;
        if (!src || !src.width || cm.viewer.page !== f.page + 1) {
          cv.hidden = true;
          return;
        }
        const k = src.width / cm.viewer.vw;
        const x0 = Math.max(0, f.x - 70),
          y0 = Math.max(0, f.y - 16),
          x1 = Math.min(cm.viewer.vw, f.x + f.w + 24),
          y1 = Math.min(cm.viewer.vh, f.y + f.h + 10);
        const W = Math.min(720, Math.round((x1 - x0) * k)),
          H = Math.round((W * (y1 - y0)) / (x1 - x0));
        cv.width = W;
        cv.height = H;
        cv.hidden = false;
        const ctx = cv.getContext('2d');
        ctx.drawImage(src, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, 0, 0, W, H);
        const sx = W / (x1 - x0);
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2;
        ctx.fillStyle = 'rgba(37,99,235,.12)';
        ctx.fillRect((f.x - x0) * sx, (f.y - y0) * sx, f.w * sx, f.h * sx);
        ctx.strokeRect((f.x - x0) * sx, (f.y - y0) * sx, f.w * sx, f.h * sx);
      } catch (e) {
        cv.hidden = true;
      }
    };
    draw();
    setTimeout(draw, 350); // dopo il cambio di pagina la pagina viene ridisegnata
  }
  function step(d) {
    const s = cm.sheet;
    if (!s?.f) return;
    s.f.focused = false;
    commitT(s.f);
    if (s.f.err && d > 0 && !s.warned) {
      s.warned = true;
      s.err.textContent = s.f.err + ' — premi di nuovo per proseguire';
      s.f.focused = true;
      return;
    }
    s.warned = false;
    const L = cm.sheetList(),
      k = L.indexOf(s.f),
      g = L[k + d];
    if (g) bind(g);
    else if (d > 0) {
      closeSheet();
      cm.viewer.overlay.querySelectorAll('.fi.guided').forEach(e => e.classList.remove('guided'));
      const live = cm.groups().filter(x => !x.ro && !x.calc),
        done = live.filter(cm.filled).length,
        req = cm.missingReq().length;
      // dall'ultimo campo si completa direttamente (se non mancano campi obbligatori): un tocco invece di tre
      if (req) toast(`Mancano ${plural(req, 'campo obbligatorio', 'campi obbligatori')}`);
      else {
        if (done < live.length) toast(`Compilati ${done} campi su ${live.length}`);
        setTimeout(() => cm.runBtn.click(), 0);
      }
    }
  }

  Object.assign(cm, {
    loadLabels,
    labelExisting,
    defaultName,
    uniqueName,
    keyh,
    removeField,
    detect,
    memSection,
    fillFromProfile,
    profileDialog,
    closeSheet,
    openSheet,
  });
}
