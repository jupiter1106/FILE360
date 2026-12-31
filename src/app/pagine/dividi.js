import { openPdf, parseRanges, tick } from '../attrezzi-pdf.js';
import { carica, checkbox, clamp, plural, saveDoc, seg, setText, showResult, toast } from '../avvio.js';
import { IS_TOUCH, h, ic } from '../fondamenta.js';
import { Busy, withBusy } from '../lavori.js';
import { onLeave } from '../navigazione.js';
import { COLORI } from './colori.js';
/* Pagine › Dividi: le forbici fra le pagine e i modi che le mettono per te (parte di pagine.js).
   C: lo stato della vista (C.entries è sempre l'elenco attuale delle pagine; tagli, fuori e nomi sono condivisi). */
export function dividiPagine(C) {
  const { tagli, fuori, nomi, storia, grid, doc, N, costruisci } = C;
  /* ---------- Dividi: forbici fra le pagine ----------
     I tagli sono l'unica verità: «Ogni N», «In N file», «Intervalli», «Una per pagina» e «Per documento» li mettono per te,
     poi li correggi a mano con le forbici. Ogni file è colorato (la barretta sotto le pagine). */
  const dv = { modo: 'mano', every: 2, files: 2, ranges: '', by: 'auto', byText: '', dropBlank: true };
  const auto = { info: null, keys: null, busy: false, prog: '' };
  function gruppi() {
    const g = [];
    let nuovo = true;
    C.entries.forEach((e, i) => {
      if (i && tagli.has(e.key)) nuovo = true;
      if (fuori.has(e.key)) return;
      if (nuovo || !g.length) g.push([]);
      nuovo = false;
      g[g.length - 1].push(e);
    });
    return g;
  }
  // le forbici a mano valgono per questo documento: il modo scelto prima resta quello della prossima volta
  function aMano() {
    dv.modo = 'mano';
    dv.scelto = false;
  }
  function taglia(k) {
    storia.prima();
    tagli.has(k) ? tagli.delete(k) : tagli.add(k);
    aMano();
    disegnaDividi();
    C.render();
  }
  // i tagli scritti da una delle modalità (sostituiscono quelli di prima)
  let senzaStoria = false;
  function metti(starts, via = []) {
    if (!senzaStoria) storia.prima();
    tagli.clear();
    fuori.clear();
    nomi.clear();
    starts.forEach(i => C.entries[i] && i > 0 && tagli.add(C.entries[i].key));
    via.forEach(i => C.entries[i] && fuori.add(C.entries[i].key));
    C.render();
  }
  function genera() {
    const n = C.entries.length;
    const err = msg => {
      dvErr.textContent = msg;
    };
    dvErr.textContent = '';
    if (dv.modo === 'every') {
      const k = clamp(dv.every | 0 || 1, 1, n);
      metti(C.entries.map((_, i) => i).filter(i => i % k === 0));
    } else if (dv.modo === 'each') metti(C.entries.map((_, i) => i));
    else if (dv.modo === 'files') {
      const m = clamp(dv.files | 0 || 2, 1, n),
        b = Math.floor(n / m),
        r = n % m,
        s = [];
      let at = 0;
      for (let k = 0; k < m; k++) {
        s.push(at);
        at += b + (k < r ? 1 : 0);
      }
      metti(s);
    } else if (dv.modo === 'ranges') {
      let g;
      try {
        g = parseRanges(dv.ranges, n);
      } catch (e) {
        return err(e.message);
      }
      const usate = g.flat();
      if (new Set(usate).size !== usate.length) return err('Gli intervalli si sovrappongono: per mettere una pagina in più file duplicala prima.');
      if (g.some((x, k) => k && x[0] <= g[k - 1][g[k - 1].length - 1]))
        return err('Scrivi gli intervalli nell’ordine delle pagine (per cambiare l’ordine, trascina le pagine).');
      if (g.some(x => x.some((p, k) => k && p !== x[k - 1] + 1))) return err('Ogni intervallo deve essere fatto di pagine consecutive, come 1-3.');
      const dentro = new Set(usate);
      metti(
        g.map(x => x[0] - 1),
        C.entries.map((_, i) => i).filter(i => !dentro.has(i + 1)),
      );
    } else if (dv.modo === 'auto') leggiDocumenti();
  }
  // «Per documento»: legge le pagine (anche scansioni, con l'OCR) e trova da solo dove comincia ogni fattura, cedolino…
  async function leggiDocumenti() {
    const keys = C.entries.map(e => e.key).join();
    if (auto.info && auto.keys === keys) return applicaAuto();
    if (auto.busy) return;
    auto.busy = true;
    disegnaDividi();
    let w = null,
      alive = true;
    onLeave(() => {
      alive = false;
      w?.then(x => x.terminate()).catch(() => {});
    });
    try {
      const { SplitAuto, makeOcrWorker } = await carica('SplitAuto', 'makeOcrWorker');
      // il documento così com'è adesso (se è cambiato rispetto all'originale, si ricostruisce)
      const intatto = C.entries.length === N && C.entries.every((e, i) => !e.d && e.src === i && !e.rot);
      const dc = intatto ? doc : await openPdf(new File([await saveDoc(await costruisci(C.entries))], doc.base + '.pdf', { type: 'application/pdf' }));
      auto.info = await SplitAuto.analyze(dc, {
        getWorker: () => (w ||= makeOcrWorker(new Set(['ita']), 300)),
        alive: () => alive,
        onProg: (f, m) => {
          auto.prog = m;
          setText(dvSomma, m);
        },
      });
      auto.keys = keys;
      auto.SplitAuto = SplitAuto;
    } catch (e) {
      console.error(e);
      if (alive) toast('Lettura delle pagine non riuscita: ' + e.message, 'error');
    } finally {
      auto.busy = false;
      w?.then(x => x.terminate()).catch(() => {});
      w = null;
    }
    if (!alive) return;
    if (auto.info && dv.modo === 'auto') applicaAuto();
    else disegnaDividi();
  }
  function applicaAuto() {
    const S = auto.SplitAuto.starts(auto.info, { by: dv.by, text: dv.byText });
    const starts = [],
      via = [];
    S.forEach((s, i) => {
      if (s) starts.push(i);
      if (dv.dropBlank && auto.info[i].blank) via.push(i);
    });
    metti(starts, via);
    disegnaDividi();
  }
  // nome di ogni file: dal contenuto (Per documento, finché le pagine sono quelle lette), altrimenti dalle pagine
  function nomeFile(grp, k) {
    const first = grp[0].key;
    if (nomi.has(first)) return nomi.get(first);
    const keys = C.entries.map(e => e.key).join();
    const pos = grp.map(e => C.entries.indexOf(e) + 1);
    if (auto.info && auto.keys === keys) return auto.SplitAuto.nameOf(auto.info, pos, doc.base, k);
    const label =
      pos.length === 1 ? `pagina-${pos[0]}` : pos.every((p, j) => !j || p === pos[j - 1] + 1) ? `pagine-${pos[0]}-${pos[pos.length - 1]}` : 'pagine-estratte';
    return `${doc.base}-${label}`;
  }
  const dvOpz = h('div', { class: 'pg-dv-opz' }),
    dvIniziali = h('div'), // «Torna alle scelte iniziali»
    dvErr = h('div', { class: 'err-text' }),
    dvSomma = h('div', { class: 'muted small', style: { marginTop: '8px' }, 'aria-live': 'polite' }),
    namesBox = h('div', { class: 'split-names', style: { marginTop: '10px' } });
  const dividiBtn = h('button', { class: 'btn primary big pg-dividi', hidden: true, onclick: () => dividi() }, ic('split', 18), h('span', {}, 'Dividi PDF'));
  const dvSenza = h(
    'button',
    {
      class: 'btn sm ghost',
      hidden: true,
      onclick: () => {
        metti([]);
        aMano();
        disegnaDividi();
      },
    },
    ic('x', 14),
    'Togli i tagli',
  );
  function disegnaDividi() {
    const kids = [];
    const numero = (val, set, label, cls = '') => {
      const inp = h('input', {
        class: 'input ' + cls,
        type: 'number',
        min: 1,
        max: C.entries.length,
        value: val,
        'aria-label': label,
        oninput: () => {
          set(clamp(+inp.value || 1, 1, C.entries.length));
          genera();
        },
      });
      return inp;
    };
    if (dv.modo === 'mano')
      kids.push(
        h(
          'div',
          { class: 'muted small' },
          IS_TOUCH
            ? 'Tocca le forbici fra due pagine: da lì comincia un file nuovo. Oppure scegli un modo qui sopra.'
            : 'Passa fra due pagine e clicca le forbici: da lì comincia un file nuovo. Oppure scegli un modo qui sopra.',
        ),
      );
    else if (dv.modo === 'every')
      kids.push(
        h(
          'label',
          { class: 'field' },
          'Pagine per file',
          numero(dv.every, v => (dv.every = v), 'Pagine per file'),
        ),
      );
    else if (dv.modo === 'files') {
      const nIn = numero(dv.files, v => (dv.files = v), 'Numero di file', 'split-nfiles');
      nIn.style.cssText = 'width:84px;text-align:center';
      const step = d => {
        dv.files = clamp(dv.files + d, 1, C.entries.length);
        nIn.value = dv.files;
        genera();
      };
      kids.push(
        h(
          'label',
          { class: 'field' },
          'Quanti file',
          h(
            'div',
            { class: 'row', style: { gap: '6px', alignItems: 'center' } },
            h('button', { class: 'btn sm', 'aria-label': 'Un file in meno', onclick: () => step(-1) }, '−'),
            nIn,
            h('button', { class: 'btn sm', 'aria-label': 'Un file in più', onclick: () => step(1) }, '+'),
          ),
        ),
        h('div', { class: 'muted small' }, 'Parti uguali; sposta le forbici per cambiare dove finisce ciascun file.'),
      );
    } else if (dv.modo === 'ranges') {
      const inp = h('input', {
        class: 'input split-ranges',
        value: dv.ranges,
        placeholder: 'es. 1-3, 4-8, 9',
        oninput: () => {
          dv.ranges = inp.value;
          genera();
        },
      });
      kids.push(
        h('label', { class: 'field' }, 'Un file per ogni intervallo', inp),
        h('div', { class: 'muted small' }, 'Separa con la virgola. «8-» vuol dire dalla pagina 8 alla fine. Le pagine fuori dagli intervalli restano fuori.'),
      );
    } else if (dv.modo === 'each') kids.push(h('div', { class: 'muted small' }, `Un file per ogni pagina (${C.entries.length}).`));
    else if (dv.modo === 'auto') {
      const txt = h('input', {
        class: 'input',
        value: dv.byText,
        placeholder: 'es. FATTURA, Spett.le, CEDOLINO',
        oninput: () => {
          dv.byText = txt.value;
          if (auto.info) applicaAuto();
        },
      });
      kids.push(
        h('div', { class: 'muted small' }, 'Un PDF con tante fatture, cedolini o documenti diventa un file per ciascuno; poi correggi i tagli con le forbici.'),
        h(
          'label',
          { class: 'field' },
          'Dove comincia ogni documento',
          seg(
            [
              ['auto', 'Da solo'],
              ['num', 'Cambia il numero'],
              ['cf', 'Cambia il codice fiscale'],
              ['blank', 'Dopo una pagina bianca'],
              ['text', 'Dove c’è un testo'],
            ],
            dv.by,
            v => {
              dv.by = v;
              disegnaDividi();
              if (auto.info) applicaAuto();
            },
          ),
        ),
        dv.by === 'auto'
          ? h(
              'div',
              { class: 'muted small' },
              'Uso «Pagina 1 di N», il numero del documento, il codice fiscale di chi lo riceve e le pagine bianche di separazione.',
            )
          : null,
        dv.by === 'text' ? h('label', { class: 'field' }, 'Testo in cima alla prima pagina di ogni documento', txt) : null,
        checkbox('Togli le pagine bianche di separazione', dv.dropBlank, v => {
          dv.dropBlank = v;
          if (auto.info) applicaAuto();
        }),
      );
    }
    const modi = seg(
      [
        ['mano', 'Forbici'],
        ...(C.entries.length > 1
          ? [
              ['auto', 'Per documento'],
              ['files', 'In N file'],
            ]
          : []),
        ['ranges', 'Intervalli'],
        ['every', 'Ogni N'],
        ['each', 'Singole'],
      ],
      dv.modo,
      v => {
        dv.modo = v;
        dv.scelto = true;
        grid.classList.add('pg-taglia');
        disegnaDividi();
        if (v !== 'mano') genera();
      },
    );
    modi.classList.add('seg-wrap');
    dvOpz.replaceChildren(modi, ...kids);
    aggiornaDividi();
  }
  function aggiornaDividi() {
    const g = gruppi(),
      tanti = g.length > 1;
    dividiBtn.hidden = !tanti;
    dividiBtn.lastChild.textContent = tanti ? `Dividi in ${g.length} file` : 'Dividi PDF';
    C.runBtn().classList.toggle('primary', !tanti);
    C.runBtn().classList.toggle('big', !tanti);
    dvSenza.hidden = !tagli.size && !fuori.size;
    if (auto.busy) setText(dvSomma, auto.prog || 'Lettura delle pagine…');
    else
      setText(
        dvSomma,
        tanti
          ? `${plural(g.length, 'file', 'file')}${fuori.size ? `, ${plural(fuori.size, 'pagina lasciata', 'pagine lasciate')} fuori` : ''}: si scaricano insieme in uno ZIP.`
          : 'Nessun taglio: il documento resta uno solo.',
      );
    // i nomi dei file (si possono cambiare); con «Per documento» vengono dal contenuto, quando le pagine sono state lette
    if (!tanti || g.length > 60 || (dv.modo === 'auto' && (auto.busy || !auto.info))) {
      namesBox.replaceChildren();
      return;
    }
    namesBox.replaceChildren(
      h('div', { class: 'sec-t' }, `Nomi dei file (${g.length})`),
      ...g.map((grp, k) => {
        const pos = grp.map(e => C.entries.indexOf(e) + 1);
        return h(
          'label',
          { class: 'split-name' },
          h('span', { class: 'sn-tag', style: { background: COLORI[k % COLORI.length] } }),
          h('span', { class: 'muted small sn-p', style: { whiteSpace: 'nowrap' } }, pos.length === 1 ? `p. ${pos[0]}` : `p. ${pos[0]}–${pos[pos.length - 1]}`),
          h('input', {
            class: 'input',
            value: nomeFile(grp, k),
            'aria-label': `Nome del file ${k + 1}`,
            oninput: ev => nomi.set(grp[0].key, ev.target.value),
          }),
        );
      }),
    );
  }
  async function dividi() {
    const g = gruppi();
    if (g.length < 2) return;
    const visti = new Map();
    const nomiFile = g.map((grp, k) => {
      const n =
          String(nomeFile(grp, k))
            .replace(/[\\/:*?"<>|]+/g, '-')
            .trim() || `${doc.base}-${k + 1}`,
        c = visti.get(n.toLowerCase()) || 0;
      visti.set(n.toLowerCase(), c + 1);
      return c ? `${n} (${c + 1})` : n;
    });
    await withBusy(
      'Divisione in corso…',
      async () => {
        const outs = [];
        for (const [i, grp] of g.entries()) {
          Busy.set(i / g.length, `File ${i + 1} di ${g.length}`);
          outs.push({ name: nomiFile[i] + '.pdf', bytes: await saveDoc(await costruisci(grp)), info: plural(grp.length, 'pagina', 'pagine') });
          await tick();
        }
        showResult(outs, {
          zipName: `${doc.base}-diviso.zip`,
          ...(dv.modo === 'auto' && auto.info
            ? { note: `${plural(outs.length, 'documento separato', 'documenti separati')}, con il nome preso dal contenuto.` }
            : {}),
        });
      },
      { job: true },
    );
  }

  return {
    dv,
    gruppi,
    taglia,
    aMano,
    genera,
    disegnaDividi,
    aggiornaDividi,
    dividiBtn,
    dvSenza,
    dove: dvIniziali,
    parti: [dvOpz, dvIniziali, dvErr, dvSomma, dvSenza, namesBox],
    iniziale() {
      senzaStoria = true;
      genera();
      senzaStoria = false;
      storia.fissa();
    },
  };
}
