import { fontCache, pageTransform, sec, tick } from '../attrezzi-pdf.js';
import { checkbox, loadLib, modal, pdfSafe, plural, seg, showResult } from '../avvio.js';
import { DA_RE, pdfRectFromDisplay, widgetPlacement } from '../compila.js';
import { FillKit, FormMemory } from '../fillkit.js';
import { IS_TOUCH, h, ic } from '../fondamenta.js';
import { withBusy } from '../lavori.js';
import { PDFLib, degrees, rgb } from '../librerie.js';
/* Compila moduli: pannello laterale e salvataggio */
export function compilaPannello(cm) {
  const anyFilled = () => cm.objs.length > 0 || cm.fields.some(f => !cm.isRemoved(f) && !f.ro && !f.calc && cm.filled(f) && (f.ex ? f.value !== f.orig : true));
  function updateRun() {
    const live = cm.fields.filter(f => !cm.isRemoved(f));
    if (cm.st.mode === 'edit') {
      cm.runBtn.replaceChildren('Continua: compila i campi', ic('right', 18));
      cm.runBtn.disabled = false;
      return;
    }
    cm.runBtn.replaceChildren(ic('check', 18), anyFilled() || !live.length || live.every(f => f.ex) ? 'Completa il modulo' : 'Crea il PDF compilabile');
    cm.runBtn.disabled = !live.length && !cm.removed.length && !cm.objs.length;
  }

  const missingReq = () => groups().filter(f => f.req && !f.ro && !cm.filled(f));
  function groups() {
    const g = new Map();
    for (const f of cm.fields) {
      if (cm.isRemoved(f)) continue;
      const k = f.type === 'radio' ? 'r:' + f.name : f.ex ? 'e:' + f.ex.name : 'f:' + f.id;
      if (!g.has(k)) g.set(k, f);
    }
    return [...g.values()];
  }
  function updateCount() {
    const live = groups().filter(f => !f.ro && !f.calc);
    const tot = live.length,
      done = live.filter(cm.filled).length,
      req = missingReq().length,
      bad = live.filter(f => f.err).length;
    if (cm.st.mode === 'fill') {
      cm.countEl.replaceChildren(
        ...[
          h('div', { class: 'prog' }, h('i', { style: { width: (tot ? (done / tot) * 100 : 0) + '%' } })),
          h(
            'div',
            {},
            tot
              ? `${done} di ${plural(tot, 'campo compilato', 'campi compilati')}`
              : cm.objs.length
                ? plural(cm.objs.length, 'elemento aggiunto', 'elementi aggiunti')
                : 'Nessun campo compilabile',
          ),
          req ? h('div', { class: 'warn-t' }, `${plural(req, 'campo obbligatorio', 'campi obbligatori')} da compilare`) : null,
          bad ? h('div', { class: 'err' }, `${plural(bad, 'valore da controllare', 'valori da controllare')}`) : null,
        ].filter(Boolean),
      );
    } else {
      cm.countEl.textContent = tot
        ? `${plural(tot, 'campo', 'campi')} su ${plural(new Set(live.map(f => f.page)).size, 'pagina', 'pagine')}.`
        : 'Nessun campo: disegnalo trascinando sulla pagina.';
    }
    cm.viewer.thumbBtns.forEach(
      (b, i) =>
        (b.style.boxShadow = cm.fields.some(f => f.page === i && !cm.isRemoved(f)) || cm.objs.some(o => o.page === i) ? 'inset 0 -3px 0 var(--hue)' : ''),
    );
    updateRun();
  }
  function changed() {
    cm.viewer.refresh();
    drawSide();
    updateRun();
  }

  function rowOf(f) {
    const stt = cm.fieldState(f);
    const val =
      f.type === 'check'
        ? f.value
          ? 'Sì'
          : ''
        : f.type === 'radio'
          ? cm.fields.find(o => o.type === 'radio' && o.name === f.name && o.value)?.value || ''
          : cm.formatted(f);
    return h(
      'button',
      { class: 'frow s-' + stt, dataset: { fid: f.id }, onclick: () => cm.goToField(f, true), title: f.err || '' },
      h('i', { class: 'fdot' }),
      h('span', { class: 'fl' }, cm.labelOf(f) || '—', f.req ? h('span', { class: 'req' }, ' *') : null),
      h('span', { class: 'fv' }, f.err ? f.err : String(val || (f.calc ? 'calcolato' : ''))),
    );
  }
  function drawList() {
    const L = groups()
      .filter(f => !f.ro)
      .sort(cm.rowSort);
    let lastPage = -1;
    const kids = [];
    for (const f of L) {
      if (cm.N > 1 && f.page !== lastPage) {
        kids.push(h('div', { class: 'fpage' }, `Pagina ${f.page + 1}`));
        lastPage = f.page;
      }
      kids.push(rowOf(f));
    }
    cm.listBox.replaceChildren(...kids);
  }
  function listRow(f) {
    if (cm.st.mode !== 'fill') return;
    const g = f.type === 'radio' ? groups().find(o => o.type === 'radio' && o.name === f.name) : f.ex ? groups().find(o => o.ex && o.ex.name === f.ex.name) : f;
    const old = g && cm.listBox.querySelector(`[data-fid="${g.id}"]`);
    if (old) {
      const n = rowOf(g);
      n.classList.toggle('cur', old.classList.contains('cur'));
      old.replaceWith(n);
    }
  }
  function markList(f) {
    const g = f.ex ? groups().find(o => o.ex && o.ex.name === f.ex.name) : f;
    cm.listBox.querySelectorAll('.frow.cur').forEach(r => r.classList.remove('cur'));
    const r = g && cm.listBox.querySelector(`[data-fid="${g.id}"]`);
    if (r) {
      r.classList.add('cur');
      r.scrollIntoView({ block: 'nearest' });
    }
  }

  function propsPanel(f) {
    if (f.ex)
      return sec(
        'Campo selezionato',
        h('div', { class: 'small' }, h('b', {}, f.name)),
        h('div', { class: 'muted small' }, cm.TYPE_LABEL[f.type] + ' · già presente nel PDF'),
        f.ex.nw === 1 ? h('div', { class: 'muted small' }, 'Puoi spostarlo o eliminarlo.') : null,
        h('button', { class: 'btn sm danger-ghost', onclick: () => cm.removeField(f) }, ic('trash', 16), 'Elimina campo'),
      );
    const nameIn = h('input', {
      class: 'input',
      value: f.name,
      onchange: () => {
        cm.snap();
        f.name = cm.uniqueName(nameIn.value, f);
        f._sem = undefined;
        nameIn.value = f.name;
        cm.viewer.refresh();
      },
    });
    const setType = t => {
      cm.snap();
      f.type = t;
      if (t === 'comb' && !f.maxLen) f.maxLen = Math.max(2, Math.round(f.w / Math.max(f.h * 0.8, 8)));
      if (t === 'check') f.value = !!f.value;
      else if (typeof f.value !== 'string') f.value = '';
      changed();
    };
    const num = (label, val, set, min = 0) => {
      const i = h('input', {
        class: 'input',
        type: 'number',
        min,
        max: 999,
        value: val,
        onchange: () => {
          cm.snap();
          set(Math.max(min, parseInt(i.value) || 0));
          changed();
        },
      });
      return h('label', { class: 'field' }, label, i);
    };
    const sizeSel = h(
      'select',
      {
        class: 'input',
        onchange: () => {
          cm.snap();
          f.size = +sizeSel.value;
          cm.viewer.refresh();
        },
      },
      [
        [0, 'Automatica'],
        [8, '8 pt'],
        [9, '9 pt'],
        [10, '10 pt'],
        [11, '11 pt'],
        [12, '12 pt'],
        [14, '14 pt'],
      ].map(([v, l]) => h('option', { value: v, selected: (f.size || 0) === v }, l)),
    );
    return sec(
      'Campo selezionato',
      h('label', { class: 'field' }, 'Nome del campo', nameIn),
      h(
        'label',
        { class: 'field' },
        'Tipo',
        seg(
          [
            ['text', 'Testo'],
            ['multi', 'Righe'],
            ['comb', 'Quadretti'],
            ['check', 'Casella'],
          ],
          f.type,
          setType,
        ),
      ),
      f.type === 'comb' ? num('Numero di quadretti', f.maxLen || 1, v => (f.maxLen = Math.max(1, v)), 1) : null,
      f.type === 'text' || f.type === 'multi' ? num('Lunghezza massima (0 = libera)', f.maxLen || 0, v => (f.maxLen = v)) : null,
      f.type !== 'check' ? h('label', { class: 'field' }, 'Dimensione del testo', sizeSel) : null,
      f.type === 'text' || f.type === 'multi'
        ? h(
            'label',
            { class: 'field' },
            'Allineamento',
            seg(
              [
                [0, 'Sinistra'],
                [1, 'Centro'],
                [2, 'Destra'],
              ],
              f.align || 0,
              v => {
                cm.snap();
                f.align = v;
              },
            ),
          )
        : null,
      f.type !== 'check'
        ? checkbox('Obbligatorio', !!f.req, v => {
            cm.snap();
            f.req = v;
          })
        : null,
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'btn sm',
            onclick: () => {
              cm.snap();
              const c = { ...f, id: ++cm.fid, y: f.y + f.h + 4, src: 'manual' };
              c.name = cm.uniqueName(f.name, c);
              cm.fields.push(c);
              cm.st.sel = c.id;
              changed();
            },
          },
          ic('copy', 16),
          'Duplica',
        ),
        h('button', { class: 'btn sm danger-ghost', onclick: () => cm.removeField(f) }, ic('trash', 16), 'Elimina'),
      ),
    );
  }
  function drawSide() {
    updateCount();
    const sel = cm.fields.find(f => f.id === cm.st.sel && !cm.isRemoved(f));
    if (cm.st.mode === 'edit') {
      const optChk = (k, l, sub) => checkbox(l, cm.st.opt[k], v => (cm.st.opt[k] = v), sub);
      const nLive = groups().length;
      cm.sideBox.replaceChildren(
        ...[
          sec(
            'Passo 1 · Controlla i campi',
            h(
              'div',
              { class: 'review-t' },
              nLive
                ? ['Ci sono ', h('b', {}, plural(nLive, 'spazio da compilare', 'spazi da compilare')), ' (in blu sulla pagina).']
                : 'Nessuno spazio da compilare trovato.',
            ),
            h(
              'div',
              { class: 'muted small' },
              nLive
                ? 'Manca qualcosa o c’è un campo di troppo? Correggi qui, poi continua.'
                : 'Aggiungili tu, oppure continua e scrivi direttamente sulla pagina.',
            ),
            h(
              'details',
              {
                class: 'review-how-d',
                open: drawSide.howOpen || null,
                ontoggle: e => {
                  drawSide.howOpen = e.target.open;
                },
              },
              h('summary', { class: 'small' }, 'Come aggiungere, correggere o togliere un campo'),
              h(
                'ul',
                { class: 'review-how small' },
                h(
                  'li',
                  {},
                  h('b', {}, 'Aggiungi: '),
                  IS_TOUCH
                    ? 'tocca il punto della pagina, oppure trascina per disegnare il campo.'
                    : 'clicca nel punto della pagina, oppure trascina per disegnare il campo della misura giusta.',
                ),
                h(
                  'li',
                  {},
                  h('b', {}, 'Correggi o togli: '),
                  IS_TOUCH ? 'tocca un campo, poi usa i comandi qui sotto.' : 'clicca un campo per selezionarlo, trascinalo per spostarlo, Canc per toglierlo.',
                ),
                h(
                  'li',
                  {},
                  h('b', {}, 'Tipo: '),
                  'per una casella da spuntare o i quadretti del codice fiscale, sceglilo nella barra in alto prima di aggiungere.',
                ),
              ),
            ),
            cm.scanned && cm.scanned === cm.detected.size
              ? h('div', { class: 'hint warn' }, 'Documento scansionato: i nomi dei campi sono letti dall’immagine. Se uno è sbagliato, correggilo qui.')
              : null,
          ),
          sel ? propsPanel(sel) : null,
          h(
            'details',
            { class: 'adv' },
            h('summary', {}, 'Avanzate'),
            sec(
              'Rilevamento automatico',
              optChk('lines', 'Righe da compilare', 'Linee e trattini bassi ____'),
              optChk('boxes', 'Riquadri e celle vuote delle tabelle'),
              optChk('checks', 'Caselle di spunta ☐'),
              optChk('combs', 'Quadretti (codice fiscale, date)'),
              optChk('dots', 'Puntini ………'),
              optChk('tint', 'Riquadri colorati'),
              optChk('colon', 'Spazio vuoto dopo i due punti', '«Nome:      » senza linea'),
              h(
                'div',
                { class: 'row' },
                h(
                  'button',
                  {
                    class: 'btn sm',
                    onclick: () =>
                      cm.detect(
                        Array.from({ length: cm.N }, (_, i) => i),
                        true,
                      ),
                  },
                  ic('wand', 16),
                  'Rileva in tutte le pagine',
                ),
                h(
                  'button',
                  {
                    class: 'btn sm ghost',
                    onclick: () => {
                      cm.snap();
                      cm.fields = cm.fields.filter(f => f.page !== cm.viewer.page - 1 || f.ex);
                      cm.st.sel = null;
                      changed();
                    },
                  },
                  ic('trash', 16),
                  'Svuota pagina',
                ),
              ),
            ),
            sec(
              'Aspetto',
              checkbox(
                'Sfondo azzurro nei campi',
                cm.st.highlight,
                v => (cm.st.highlight = v),
                'Rende i campi ben visibili anche nei lettori che non li evidenziano (resta anche in stampa).',
              ),
            ),
            sec(
              'Solo il modulo vuoto',
              h(
                'button',
                {
                  class: 'btn sm',
                  onclick: () => {
                    cm.st.flatten = false;
                    save();
                  },
                },
                ic('download', 16),
                'Scarica il PDF compilabile, senza compilarlo',
              ),
            ),
          ),
          cm.hasExisting
            ? h(
                'div',
                { class: 'hint ok' },
                `Questo PDF era già compilabile: ${plural(new Set(cm.ex.fields.map(f => f.name)).size, 'campo esistente', 'campi esistenti')} (bordo tratteggiato verde).`,
              )
            : null,
          cm.ripristinaTel,
        ].filter(Boolean),
      );
    } else {
      const hasProfile = Object.values(FillKit.profile()).some(v => String(v || '').trim());
      const nFields = groups().filter(f => !f.ro).length;
      if (nFields) drawList();
      cm.sideBox.replaceChildren(
        ...[
          sec(
            'Compilazione',
            cm.countEl,
            // una riga sempre in vista; il resto a richiesta (come nel passo 1)
            h(
              'div',
              { class: 'muted small' },
              nFields
                ? IS_TOUCH
                  ? 'Tocca un campo azzurro per scriverci: si apre la compilazione guidata.'
                  : 'Scrivi nei campi azzurri: Invio o Tab passano al successivo.'
                : IS_TOUCH
                  ? 'Scegli «Testo libero» e tocca il punto dove vuoi scrivere.'
                  : 'Scegli «Testo libero» e clicca il punto dove vuoi scrivere.',
            ),
            h(
              'details',
              {
                class: 'review-how-d',
                open: drawSide.fillHowOpen || null,
                ontoggle: e => {
                  drawSide.fillHowOpen = e.target.open;
                },
              },
              h('summary', { class: 'small' }, 'Testo libero, spunte, data e firma'),
              h(
                'div',
                { class: 'muted small review-how' },
                nFields
                  ? IS_TOUCH
                    ? 'Per scrivere fuori dai campi scegli prima «Testo libero» nella barra. Con Spunta, Croce e Punto metti i segni, con «Firma» la tua firma.'
                    : 'Per scrivere fuori dai campi scegli prima «Testo libero»; spunte, data e firma sono nella barra. Un campo sbagliato si corregge con «⋯».'
                  : IS_TOUCH
                    ? 'Con Spunta, Croce e Punto metti i segni, con «Firma» la tua firma.'
                    : 'Con ✓ ✗ ● metti spunte e croci, con «Firma» la tua firma. Per aggiungere campi compilabili torna al passo 1.',
              ),
            ),
          ),
          cm.memSection(),
          sec(
            'I miei dati',
            h(
              'div',
              { class: 'row' },
              h(
                'button',
                { class: 'btn sm' + (hasProfile ? ' primary' : ''), disabled: !nFields, onclick: cm.fillFromProfile },
                ic('user', 16),
                'Compila con i miei dati',
              ),
              h('button', { class: 'btn sm', onclick: () => cm.profileDialog(false) }, hasProfile ? 'Modifica i miei dati' : 'Salva i miei dati'),
            ),
            h(
              'div',
              { class: 'muted small' },
              hasProfile
                ? 'Riempie nome, codice fiscale, nascita, residenza, contatti e IBAN nei campi vuoti.'
                : 'Salva una volta nome, codice fiscale, indirizzo… e compila i moduli in un clic. Restano solo su questo dispositivo.',
            ),
          ),
          nFields
            ? sec(
                'Campi',
                cm.listBox,
                h(
                  'button',
                  {
                    class: 'btn sm ghost',
                    onclick: () => {
                      cm.snap();
                      cm.fields.forEach(f => {
                        if (!f.ro && !f.calc && !cm.isRemoved(f)) {
                          f.value = f.type === 'check' ? false : '';
                          f.err = null;
                        }
                      });
                      cm.recalc();
                      cm.viewer.refresh();
                      drawSide();
                    },
                  },
                  ic('eraser', 16),
                  'Svuota tutti i campi',
                ),
              )
            : null,
          sec(
            'Come vuoi il file',
            nFields
              ? h(
                  'div',
                  { class: 'save-ch' },
                  ...[
                    [true, 'Da inviare', 'I dati scritti diventano parte della pagina e non si possono più cambiare. Consigliato con la firma.'],
                    [false, 'Ancora modificabile', 'Chi lo riceve può correggere i campi con Acrobat Reader, il browser o l’app File.'],
                  ].map(([v, t, d]) =>
                    h(
                      'label',
                      { class: 'save-o' + (cm.st.flatten === v ? ' on' : '') },
                      h('input', {
                        type: 'radio',
                        name: 'flat',
                        checked: cm.st.flatten === v,
                        onchange: () => {
                          cm.st.flatten = v;
                          cm.st.flatChosen = true;
                          drawSide();
                        },
                      }),
                      h('span', {}, h('b', {}, t), h('span', { class: 'muted small' }, d)),
                    ),
                  ),
                )
              : h('div', { class: 'muted small' }, 'Testo, spunte e firma diventano parte della pagina.'),
          ),
          cm.ex.xfa
            ? h(
                'div',
                { class: 'hint warn' },
                'Il PDF conteneva anche un modulo XFA (formato dinamico di Adobe): viene rimosso e resta il modulo standard, compatibile con tutti i lettori.',
              )
            : null,
          cm.fields.some(f => f.calcCustom)
            ? h(
                'div',
                { class: 'hint' },
                'Alcuni campi del modulo hanno calcoli personalizzati: verranno aggiornati quando apri il file con Adobe Acrobat Reader.',
              )
            : null,
          cm.ripristinaTel,
        ].filter(Boolean),
      );
    }
  }

  /* ---------- salvataggio ---------- */
  function confirmIssues(req, bad) {
    return new Promise(res => {
      const list = [...bad.map(f => `${cm.labelOf(f)}: ${f.err}`), ...req.map(f => `${cm.labelOf(f)}: obbligatorio`)];
      const m = modal(
        [
          h('h3', {}, 'Controlla il modulo'),
          h(
            'p',
            {},
            [
              req.length ? plural(req.length, 'campo obbligatorio è vuoto', 'campi obbligatori sono vuoti') : '',
              bad.length ? plural(bad.length, 'valore sembra sbagliato', 'valori sembrano sbagliati') : '',
            ]
              .filter(Boolean)
              .join(' e ') + '.',
          ),
          h(
            'ul',
            { class: 'small issues' },
            ...list.slice(0, 8).map(t => h('li', {}, t)),
            list.length > 8 ? h('li', { class: 'muted' }, `e altri ${list.length - 8}…`) : null,
          ),
          h(
            'div',
            { class: 'row', style: { justifyContent: 'flex-end', marginTop: '12px' } },
            h(
              'button',
              {
                class: 'btn',
                onclick: () => {
                  res(false);
                  m.close();
                },
              },
              'Torna al modulo',
            ),
            h(
              'button',
              {
                class: 'btn primary',
                onclick: () => {
                  res(true);
                  m.close();
                },
              },
              'Salva comunque',
            ),
          ),
        ],
        { width: 480, onClose: () => res(false) },
      );
    });
  }
  async function run() {
    if (cm.st.mode === 'edit') {
      cm.setMode('fill');
      // il primo campo pronto per scrivere (dopo che la pagina è stata ridisegnata in modalità compilazione)
      const first = cm.navList()[0];
      if (first)
        setTimeout(() => {
          if (cm.st.mode !== 'fill') return;
          if (IS_TOUCH) cm.openSheet(cm.sheetList()[0]);
          else cm.goToField(first, true);
        }, 160);
      return;
    }
    return save();
  }
  async function save() {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    cm.closeSheet();
    await tick();
    if (cm.st.mode === 'fill') {
      const req = missingReq(),
        bad = groups().filter(f => f.err && !f.ro);
      if (req.length || bad.length) {
        if (!(await confirmIssues(req, bad))) {
          const f = [...bad, ...req].sort(cm.rowSort)[0];
          if (f) cm.goToField(f, true);
          return;
        }
      }
    }
    await withBusy(
      'Creazione del PDF…',
      async () => {
        const lib = await loadLib(cm.doc.bytes);
        const form = lib.getForm();
        try {
          if (form.hasXFA()) form.deleteXFA();
        } catch {}
        const NM = PDFLib.PDFName.of;
        const pages = lib.getPages();
        const getFont = fontCache(lib);
        const helv = await getFont('helv');
        const used = new Map([[helv.name, helv]]);
        const byName = new Map(form.getFields().map(f => [f.getName(), f]));
        const failed = [];
        const getDA = d => {
          try {
            return d.lookup(NM('DA'))?.decodeText?.() || '';
          } catch {
            return '';
          }
        };
        const setDA = (d, s) => d.set(NM('DA'), PDFLib.PDFString.of(s));
        const withSize = (da, s) => (DA_RE.test(da) ? da.replace(/(\/[^\s/]+\s+)[\d.]+(\s+Tf)/, `$1${+s.toFixed(2)}$2`) : da);
        const colorOp = c => (c ? `${c.map(v => +v.toFixed(3)).join(' ')} rg` : '0 g');
        const fontOf = async F => {
          const fo = F.font || { fam: 'helv' };
          const f = await getFont(fo.fam, !!fo.bold, !!fo.italic);
          used.set(f.name, f);
          return f;
        };
        /* testo: stessa dimensione dell'anteprima; valore grezzo nel campo, aspetto formattato (come Acrobat) */
        async function writeText(tf, F, isNew) {
          const font = await fontOf(F);
          const raw = String(F.value ?? '');
          let disp = pdfSafe(font, cm.formatted(F));
          if (F.type !== 'multi') disp = disp.replace(/\r?\n/g, ' ');
          const ml = tf.getMaxLength();
          if (ml && disp.length > ml) disp = disp.slice(0, ml);
          const L = FillKit.layout(F, disp);
          const dicts = [tf.acroField.dict, ...tf.acroField.getWidgets().map(w => w.dict)];
          const orig = dicts.map(getDA);
          dicts.forEach((d, i) => {
            if (orig[i] || i === 0) setDA(d, withSize(orig[i] || `/${font.name} 0 Tf ${colorOp(F.color)}`, L.size));
          });
          tf.setText(disp || undefined);
          tf.updateAppearances(font);
          dicts.forEach((d, i) => {
            if (isNew) {
              if (i === 0) setDA(d, `/${font.name} ${+L.size.toFixed(2)} Tf ${colorOp(F.color)}`);
              else d.delete(NM('DA'));
            } else if (orig[i]) setDA(d, withSize(orig[i], L.size));
            else d.delete(NM('DA'));
          });
          const rawSafe = pdfSafe(font, raw);
          if (rawSafe !== disp && rawSafe !== '') tf.acroField.setValue(PDFLib.PDFHexString.fromText(rawSafe));
        }
        const keepButtonLook = f => {
          try {
            if (f.acroField.getWidgets().every(w => w.getOnValue())) f.markAsClean();
          } catch {}
        };
        // campi esistenti
        for (const name of cm.removed) {
          const f = byName.get(name);
          if (f)
            try {
              form.removeField(f);
            } catch (e) {
              console.warn(e);
            }
        }
        const seen = new Set();
        for (const F of cm.fields) {
          if (!F.ex || cm.removed.includes(F.ex.name)) continue;
          const f = byName.get(F.ex.name);
          if (!f) continue;
          try {
            if (F.moved) {
              const w = f.acroField.getWidgets()[F.ex.wi],
                R = pdfRectFromDisplay(pages[F.page], F);
              w.setRectangle({ x: R.x, y: R.y, width: R.width, height: R.height });
              f.markAsDirty?.();
            }
            if ((F.ro && !F.calc) || seen.has(F.ex.name)) continue;
            seen.add(F.ex.name);
            if (F.value === F.orig && !F.moved) continue;
            if (F.type === 'check') {
              F.value ? f.check() : f.uncheck();
              keepButtonLook(f);
            } else if (F.type === 'radio') {
              const v = cm.fields.find(o => o.type === 'radio' && o.name === F.name && o.value)?.value || '';
              v ? f.select(v) : f.clear();
              keepButtonLook(f);
            } else if (F.type === 'select') {
              F.value ? f.select(F.value) : f.clear();
              f.updateAppearances(await fontOf(F));
            } else await writeText(f, F, false);
          } catch (e) {
            console.warn(e);
            failed.push(F.ex.name);
          }
        }
        // nuovi campi
        const taken = new Set(form.getFields().map(f => f.getName()));
        const uniq = n => {
          n = (n || 'Campo').replace(/\./g, ' ').trim() || 'Campo';
          if (!taken.has(n)) {
            taken.add(n);
            return n;
          }
          for (let i = 2; ; i++)
            if (!taken.has(`${n} ${i}`)) {
              taken.add(`${n} ${i}`);
              return `${n} ${i}`;
            }
        };
        let created = 0;
        for (const F of cm.fields) {
          if (F.ex) continue;
          const page = pages[F.page],
            R = pdfRectFromDisplay(page, F);
          const place = {
            ...widgetPlacement(R),
            font: helv,
            textColor: rgb(0, 0, 0),
            backgroundColor: cm.st.highlight ? rgb(0.88, 0.93, 1) : undefined,
            borderColor: undefined,
            borderWidth: 0,
          };
          try {
            if (F.type === 'check') {
              const cb = form.createCheckBox(uniq(F.name));
              cb.addToPage(page, place);
              if (F.value) cb.check();
              if (F.req) cb.enableRequired();
            } else {
              const t = form.createTextField(uniq(F.name));
              if (F.type === 'multi') t.enableMultiline();
              if (F.type === 'comb') {
                t.setMaxLength(Math.max(1, F.maxLen || 1));
                t.enableCombing();
              } else if (F.maxLen) t.setMaxLength(F.maxLen);
              if (F.align) t.setAlignment([PDFLib.TextAlignment.Left, PDFLib.TextAlignment.Center, PDFLib.TextAlignment.Right][F.align]);
              if (F.req) t.enableRequired();
              t.addToPage(page, place);
              await writeText(t, F, true);
            }
            created++;
          } catch (e) {
            console.warn(e);
            failed.push(F.name);
          }
        }
        // aspetto degli altri campi (caselle nuove…)
        let needApp = false;
        for (const f of form.getFields()) {
          try {
            if (f.needsAppearancesUpdate()) f.defaultUpdateAppearances(helv);
          } catch (e) {
            console.warn(e);
            needApp = true;
          }
        }
        // i font usati negli aspetti devono esistere nelle risorse del modulo (DR), così Acrobat può riscrivere i campi
        try {
          const af = form.acroForm.dict;
          let DR = af.lookup(NM('DR'));
          if (!DR) {
            DR = lib.context.obj({});
            af.set(NM('DR'), DR);
          }
          let FD = DR.lookup(NM('Font'));
          if (!FD) {
            FD = lib.context.obj({});
            DR.set(NM('Font'), FD);
          }
          for (const [n, f] of used) if (!FD.has(NM(n))) FD.set(NM(n), f.ref);
          if (!af.has(NM('DA'))) af.set(NM('DA'), PDFLib.PDFString.of(`/${helv.name} 0 Tf 0 g`));
        } catch (e) {
          console.warn(e);
        }
        if (needApp && !cm.st.flatten) form.acroForm.dict.set(NM('NeedAppearances'), PDFLib.PDFBool.True);
        if (cm.st.flatten) {
          try {
            form.flatten({ updateFieldAppearances: false });
          } catch (e) {
            console.warn(e);
            failed.push('appiattimento');
          }
        }
        // testo libero, spunte e firme: diventano parte della pagina
        const bl = cm.TBL();
        for (const o of cm.objs) {
          const page = pages[o.page];
          if (!page) continue;
          const T = pageTransform(page),
            color = o.color === 'blue' ? rgb(0.043, 0.165, 0.549) : rgb(0.067, 0.067, 0.067);
          try {
            if (o.kind === 'text') {
              const lines = String(o.text).split('\n');
              lines.forEach((ln, i) => {
                if (!ln) return;
                const p = T(o.x, o.y + (bl + i * 1.2) * o.size);
                page.drawText(pdfSafe(helv, ln), { x: p.x, y: p.y, size: o.size, font: helv, color, rotate: degrees(T.rot) });
              });
            } else if (o.kind === 'sign') {
              const bytes = Uint8Array.from(atob(o.src.split(',')[1]), c => c.charCodeAt(0));
              const img = await lib.embedPng(bytes);
              const p = T(o.x, o.y + o.h);
              page.drawImage(img, { x: p.x, y: p.y, width: o.w, height: o.h, rotate: degrees(T.rot) });
            } else if (o.kind === 'dot') {
              const c = T(o.x + o.w / 2, o.y + o.h / 2);
              page.drawCircle({ x: c.x, y: c.y, size: (o.w * 6) / 24, color });
            } else if (cm.MARK[o.kind]) {
              const k = o.w / 24;
              for (const [x1, y1, x2, y2] of cm.MARK[o.kind].lines) {
                const a = T(o.x + x1 * k, o.y + y1 * k),
                  b = T(o.x + x2 * k, o.y + y2 * k);
                page.drawLine({ start: a, end: b, thickness: 2.6 * k, color, lineCap: PDFLib.LineCapStyle.Round });
              }
            }
          } catch (e) {
            console.warn(e);
            failed.push('elemento aggiunto');
          }
        }
        lib.setProducer('file360');
        lib.setModificationDate(new Date());
        const bytes = await lib.save({ useObjectStreams: true, updateFieldAppearances: false });
        // memoria: il modulo come l'hai sistemato e compilato
        if (cm.fp)
          try {
            FormMemory.remember(cm.fp, {
              name: cm.doc.name,
              fields: cm.fields.filter(f => !cm.isRemoved(f)),
              removed: cm.removed,
              labelOf: cm.labelOf,
              isText: cm.isText,
              profileKeyOf: f => cm.keyOf(f, {}),
            });
            cm.mem = FormMemory.match(cm.fp);
          } catch (e) {
            console.warn('memoria moduli', e);
          }
        const tot = new Set(cm.fields.filter(f => !cm.isRemoved(f)).map(f => (f.ex ? 'e:' + f.ex.name : 'n:' + f.id))).size;
        const did = anyFilled();
        const nameTag = cm.st.flatten || (did && !tot) ? 'compilato' : did ? 'compilato' : 'compilabile';
        const info = cm.st.flatten
          ? 'Valori inseriti nella pagina (non più modificabili)'
          : tot
            ? `${plural(tot, 'campo compilabile', 'campi compilabili')}${did ? ' · compilato' : ''}`
            : plural(cm.objs.length, 'elemento aggiunto', 'elementi aggiunti');
        showResult([{ name: `${cm.doc.base}-${nameTag}.pdf`, bytes, info }], {
          note:
            (cm.st.flatten || !tot
              ? 'Il documento è pronto: quello che hai scritto fa parte della pagina.'
              : 'I campi restano modificabili: puoi riaprire il file con Adobe Acrobat Reader, il browser o l’app File del telefono e cambiare i valori.') +
            (failed.length
              ? ` Attenzione: ${plural(failed.length, 'elemento non è stato salvato', 'elementi non sono stati salvati')} (${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}).`
              : ''),
        });
      },
      { job: true },
    );
  }

  Object.assign(cm, { updateRun, missingReq, groups, updateCount, changed, listRow, markList, drawSide, run });
}
