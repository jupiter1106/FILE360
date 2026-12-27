import { workspace } from './app/attrezzi-pdf.js';
import { checkbox, seg, toast } from './app/avvio.js';
import { aggiungiStile, h, ic } from './app/fondamenta.js';
import { contrattoAnteprima } from './contratti-ui/anteprima.js';
import { contrattoColonna } from './contratti-ui/colonna.js';
import { statoContratto } from './contratti-ui/stato.js';
import { Contratti } from './contratti.js';
import STILE_DEL_MODULO from './stile/moduli/contratti-ui.css';
aggiungiStile(STILE_DEL_MODULO, 'contratti-ui');
/* Contratti: interfaccia dello strumento */
/* ---------- lo strumento: colonna laterale con i dati, anteprima del contratto dal vivo ---------- */
export async function startContratto(stage, files = []) {
  // lo stato di questa apertura, condiviso con le parti della cartella contratti-ui/ (stato.js e le fabbriche)
  const ct = statoContratto();
  ct.F = F;
  ct.derive = derive;
  ct.personaUI = personaUI;
  contrattoColonna(ct);
  contrattoAnteprima(ct);

  const C = Contratti;
  ct.C = C;
  const KEY = 'officina-contratto';
  ct.KEY = KEY;
  const DAY = 864e5;
  const load = () => {
    try {
      const x = JSON.parse(localStorage.getItem(KEY) || 'null');
      return x && x.st && Date.now() - x.t < 30 * DAY ? x : null;
    } catch {
      return null;
    }
  };
  const saveLocal = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), st: ct.st }));
    } catch {}
  };
  ct.saveLocal = saveLocal;
  ct.st = C.nuovo();
  let resumed = null;
  const json = files.find(f => /\.json$/i.test(f.name || '')),
    pdfIn = files.find(f => /\.pdf$/i.test(f.name || '') || f.type === 'application/pdf');
  if (json) {
    try {
      ct.st = C.normalizza(JSON.parse(await json.text()));
      resumed = 'file';
    } catch {
      toast('Il file non è una bozza di contratto valida', 'error');
    }
  } else {
    const x = load();
    if (x) {
      ct.st = C.normalizza(x.st);
      resumed = x.t;
    }
  }
  // le sezioni con i dati da scrivere sono aperte: si compila scorrendo, senza aprire e chiudere (le clausole restano chiuse)
  const APERTE = ['tipo', 'A', 'B', 'imm', 'dur', 'can', 'dep', 'spese', 'firma'];
  ct.APERTE = APERTE;
  const open = new Set(APERTE);
  ct.open = open;
  const touched = new Set();
  ct.touched = touched;
  const touchedSec = new Set();
  ct.touchedSec = touchedSec;
  ct.showAll = false;
  ct.editing = null;
  ct.k = C.controlla(ct.st);
  ct.guida = null;
  ct.vista = 'dati';
  const AUTO = {}; // valori proposti dal programma (intestatario, luogo della firma): seguono la fonte finché nessuno li cambia
  ct.AUTO = AUTO;
  const get = p => p.split('.').reduce((o, x) => (o == null ? o : o[x]), ct.st);
  const set = (p, v) => {
    const ks = p.split('.');
    let o = ct.st;
    for (const x of ks.slice(0, -1)) o = o[x];
    o[ks[ks.length - 1]] = v;
  };
  const T = () => C.TIPI[ct.st.tipo];
  ct.T = T;
  const loc = () => C.isLoc(ct.st);
  ct.loc = loc;
  const abit = () => C.isAbit(ct.st);
  ct.abit = abit;
  const r = () => C.R(ct.st);
  ct.r = r;

  /* campi */
  const errOf = p => ct.k.req.find(x => x.path === p);
  ct.errOf = errOf;
  function F(path, label, o = {}) {
    const id = 'ct-' + path.replace(/\./g, '-'),
      v = get(path);
    const after = () => {
      derive();
      saveLocal();
      if (o.rebuild) ct.rebuild();
      else ct.soon();
    };
    const tocca = () => {
      touched.add(path);
      const sec = inp.closest('.ct-sec')?.dataset.sec;
      if (sec) touchedSec.add(sec);
    };
    let inp;
    if (o.type === 'select')
      inp = h(
        'select',
        {
          class: 'select',
          id,
          onchange: e => {
            set(path, o.num ? +e.target.value : e.target.value);
            tocca();
            after();
          },
        },
        o.opts.map(([kk, l]) => h('option', { value: String(kk), selected: String(v) === String(kk) }, l)),
      );
    else if (o.type === 'textarea') {
      inp = h('textarea', {
        class: 'input',
        id,
        rows: o.rows || 3,
        placeholder: o.ph || '',
        oninput: e => {
          set(path, e.target.value);
          after();
        },
        onblur: () => {
          tocca();
          ct.refreshErrors();
          ct.renderPreview();
        },
      });
      inp.value = v || '';
    } else
      inp = h('input', {
        class: 'input',
        id,
        type: o.type || 'text',
        value: v ?? '',
        placeholder: o.ph || '',
        inputmode: o.im || null,
        autocomplete: 'off',
        spellcheck: o.type ? null : 'false',
        min: o.min,
        max: o.max,
        maxlength: o.maxlength || null,
        list: o.comune ? 'ct-comuni' : null,
        oninput: e => {
          let x = e.target.value;
          if (o.up) {
            const pos = e.target.selectionStart;
            x = x.toUpperCase();
            e.target.value = x;
            try {
              e.target.setSelectionRange(pos, pos);
            } catch {}
          }
          set(path, x);
          o.onInput?.(x);
          if (o.comune) suggerisci(x);
          after();
        },
        onblur: () => {
          tocca();
          if (o.fmt) {
            const f = o.fmt(get(path));
            if (f !== get(path)) {
              set(path, f);
              inp.value = f;
              saveLocal();
              ct.soon();
            }
          }
          if (o.comune) comuneScelto(path, o.comune);
          ct.refreshErrors();
          ct.renderPreview();
        },
      });
    if (o.req) inp.setAttribute('aria-required', 'true');
    // etichetta collegata al campo; suggerimento ed errore come descrizione (non fanno parte del nome del campo)
    const err = h('span', { class: 'ct-e', id: id + '-e' });
    inp.setAttribute('aria-describedby', (o.hint ? id + '-h ' : '') + id + '-e');
    return h(
      'div',
      { class: 'ct-f' + (o.w ? ' ' + o.w : ''), 'data-path': path },
      h('label', { class: 'ct-l', for: id }, label, o.req ? h('span', { class: 'ct-req', 'aria-hidden': 'true' }, ' *') : null),
      inp,
      o.hint ? h('span', { class: 'ct-h', id: id + '-h' }, o.hint) : null,
      err,
    );
  }
  const CB = (path, label, sub, o = {}) => {
    const el = checkbox(
      label,
      !!get(path),
      v => {
        set(path, v);
        saveLocal();
        if (o.rebuild !== false) ct.rebuild();
        else ct.soon();
      },
      sub,
    );
    el.dataset.path = path;
    if (o.disabled) {
      el.querySelector('input').disabled = true;
      el.classList.add('ct-dis');
    }
    return el;
  };
  ct.CB = CB;
  const row = (...kids) => h('div', { class: 'ct-row' }, kids);
  ct.row = row;
  // scrive un valore anche nel campo visibile (senza ridisegnare la colonna)
  const metti = (p, v, sempre = false) => {
    set(p, v);
    const el = side?.querySelector(`[data-path="${CSS.escape(p)}"] input, [data-path="${CSS.escape(p)}"] select`);
    if (el && (sempre || el !== document.activeElement)) el.value = v;
  };
  // valori che si ricavano da altri: l'intestatario del conto è il locatore, la firma di solito si fa nel Comune dell'immobile
  function derive() {
    const put = (p, v) => {
      const cur = String(get(p) ?? '');
      v = String(v || '').trim();
      if (v && (cur === '' || cur === AUTO[p]) && cur !== v) {
        AUTO[p] = v;
        metti(p, v);
      } else if (!v && cur && cur === AUTO[p]) {
        AUTO[p] = '';
        metti(p, '');
      }
    };
    const a = ct.st.A[0];
    if (C.isLoc(ct.st)) put('can.intestatario', ct.st.A.length === 1 ? (a.tipo === 'pg' ? a.den : `${a.nome.trim()} ${a.cognome.trim()}`) : '');
    put('firma.luogo', ct.st.imm.comune);
  }
  // Comuni: suggerimenti mentre si scrive (elenco ISTAT) e, a Comune scelto, il nome scritto giusto e la provincia
  const comuniDl = h('datalist', { id: 'ct-comuni' });
  const suggerisci = q => comuniDl.replaceChildren(...C.Comuni.cerca(q, 8).map(c => h('option', { value: c.n, label: `${c.n} (${c.s})` })));
  function comuneScelto(path, provPath) {
    const v = String(get(path) || '').trim(),
      m = v ? C.Comuni.daNome(v) : [];
    if (m.length && m[0].n !== v && m.every(c => c.n === m[0].n)) metti(path, m[0].n, true);
    if (m.length === 1 && typeof provPath === 'string' && !String(get(provPath) || '').trim()) metti(provPath, m[0].s);
    derive();
    saveLocal();
    ct.soon();
  }
  const note = (t, cls = '') => h('div', { class: 'ct-note ' + cls }, t);
  ct.note = note;
  const btn = (label, onclick, icon = null, cls = 'btn sm') => h('button', { type: 'button', class: cls, onclick }, icon ? ic(icon, 15) : null, label);
  ct.btn = btn;

  /* una persona (parte o garante) */
  function personaUI(base, p, ruolo, i, list) {
    const P = (f, l, o = {}) => F(`${base}.${f}`, l, o);
    // dal codice fiscale: data, luogo e provincia di nascita e titolo (solo nei campi ancora vuoti)
    const cfInput = v => {
      const d = C.daCf(v);
      if (!d) return;
      let ch = false;
      for (const f of ['dataN', 'sesso', 'luogoN', 'provN'])
        if (d[f] && !String(p[f] || '').trim()) {
          p[f] = d[f];
          ch = true;
        }
      if (ch) ct.rebuild();
    };
    const head = h(
      'div',
      { class: 'ct-ph' },
      (list && list.length > 1) || base.startsWith('gar') ? h('b', {}, list && list.length > 1 ? `${ruolo} ${i + 1}` : ruolo) : null,
      base.startsWith('gar')
        ? null
        : seg(
            [
              ['pf', 'Persona'],
              ['pg', 'Società o ente'],
            ],
            p.tipo,
            v => {
              p.tipo = v;
              saveLocal();
              ct.rebuild();
            },
          ),
      list && list.length > 1
        ? h(
            'button',
            {
              type: 'button',
              class: 'icon-btn ct-x',
              title: `Togli ${ruolo} ${i + 1}`,
              'aria-label': `Togli ${ruolo} ${i + 1}`,
              onclick: () => {
                list.splice(i, 1);
                saveLocal();
                ct.rebuild();
              },
            },
            ic('x', 16),
          )
        : null,
    );
    if (p.tipo === 'pg')
      return h(
        'div',
        { class: 'ct-card' },
        head,
        P('den', 'Denominazione', { req: true, ph: 'Immobiliare Esempio S.r.l.' }),
        row(
          P('cf', 'Codice fiscale', { req: true, up: true, w: 'half', maxlength: 16 }),
          P('piva', 'Partita IVA', { w: 'half', im: 'numeric', maxlength: 13 }),
        ),
        row(P('comune', 'Comune della sede', { req: true, w: 'grow', comune: `${base}.prov` }), P('prov', 'Prov.', { up: true, w: 'xs', maxlength: 2 })),
        row(P('indirizzo', 'Indirizzo della sede', { req: true, w: 'grow' }), P('cap', 'CAP', { w: 'xs', im: 'numeric', maxlength: 5 })),
        row(P('lr', 'Legale rappresentante', { req: true, w: 'half', ph: 'Nome e cognome' }), P('lrRuolo', 'In qualità di', { w: 'half' })),
        P('lrCf', 'Codice fiscale del rappresentante', { up: true, maxlength: 16 }),
        row(P('pec', 'PEC', { w: 'half', type: 'email' }), P('tel', 'Telefono', { w: 'half', type: 'tel' })),
      );
    return h(
      'div',
      { class: 'ct-card' },
      head,
      row(P('nome', 'Nome', { req: true, w: 'half' }), P('cognome', 'Cognome', { req: true, w: 'half' })),
      row(
        P('cf', 'Codice fiscale', { req: true, up: true, w: 'grow', maxlength: 16, onInput: cfInput, hint: 'Data e luogo di nascita si scrivono da soli.' }),
        P('sesso', 'Titolo', {
          type: 'select',
          w: 'sm',
          opts: [
            ['', '—'],
            ['M', 'Sig.'],
            ['F', 'Sig.ra'],
          ],
          rebuild: true,
        }),
      ),
      row(P('luogoN', 'Luogo di nascita', { req: true, w: 'grow', comune: `${base}.provN` }), P('provN', 'Prov.', { up: true, w: 'xs', maxlength: 2 })),
      P('dataN', 'Data di nascita', { req: true, type: 'date' }),
      row(P('comune', 'Comune di residenza', { req: true, w: 'grow', comune: `${base}.prov` }), P('prov', 'Prov.', { up: true, w: 'xs', maxlength: 2 })),
      row(P('indirizzo', 'Indirizzo', { req: true, w: 'grow', ph: 'via Roma 10' }), P('cap', 'CAP', { w: 'xs', im: 'numeric', maxlength: 5 })),
      row(P('email', 'E-mail o PEC', { w: 'half', type: 'email' }), P('tel', 'Telefono', { w: 'half', type: 'tel' })),
    );
  }

  /* tipo di contratto: riquadri compatti; «Aiutami a scegliere» porta al tipo giusto con poche domande */
  const TIPO_UI = {
    libero: ['home', '4+4 canone libero'],
    concordato: ['seal', '3+2 concordato'],
    transitorio: ['clock', 'Transitorio'],
    studenti: ['cap', 'Studenti'],
    commerciale: ['building', 'Negozio o ufficio'],
    foresteria: ['user', 'Foresteria'],
    box: ['key', 'Box o posto auto'],
    fondo: ['grid', 'Terreni agricoli'],
    comodato: ['hand', 'Comodato gratuito'],
  };
  ct.TIPO_UI = TIPO_UI;
  const GUIDA = {
    start: [
      'Che cosa dai?',
      [
        ['Una casa', 'casa'],
        ['Un negozio, un ufficio o un laboratorio', 'neg'],
        ['Un box o un posto auto', 'box'],
        ['Un terreno agricolo', 'ter'],
      ],
    ],
    casa: [
      'A chi?',
      [
        ['Una persona o una famiglia', 'pers'],
        ['Uno studente universitario fuori sede', '=studenti', 'Iscritto all’università in un Comune diverso da quello in cui vive.'],
        ['Un’impresa per i suoi dipendenti', '=foresteria', 'La casa serve a dipendenti, collaboratori od ospiti dell’impresa.'],
      ],
    ],
    pers: [
      'In cambio di che cosa?',
      [
        ['Con un canone', 'durata'],
        ['Gratis', '=comodato', 'Per esempio a un figlio o a un genitore.'],
      ],
    ],
    durata: [
      'Per quanto tempo?',
      [
        ['Per anni', 'canone'],
        ['Per pochi mesi', '=transitorio', 'Da 1 a 18 mesi, per un bisogno temporaneo da scrivere e documentare.'],
      ],
    ],
    canone: [
      'Che canone?',
      [
        ['Canone libero', '=libero', 'Lo decidete voi. Dura 4 anni, poi altri 4.'],
        ['Canone concordato', '=concordato', 'Entro i valori dell’Accordo del Comune. Meno tasse per tutti e due. Dura 3 anni, poi altri 2.'],
        ['Non lo so', '=libero', 'È il più usato. Se il Comune ha un Accordo territoriale, chiedi del concordato: si pagano meno tasse.'],
      ],
    ],
    neg: [
      'In cambio di che cosa?',
      [
        ['Con un canone', '=commerciale'],
        ['Gratis', '=comodato'],
      ],
    ],
    box: [
      'In cambio di che cosa?',
      [
        ['Con un canone', '=box'],
        ['Gratis', '=comodato'],
      ],
    ],
    ter: [
      'In cambio di che cosa?',
      [
        ['Con un canone', '=fondo'],
        ['Gratis', '=comodato'],
      ],
    ],
  };
  ct.GUIDA = GUIDA;

  const paper = h('article', { class: 'paper ct-paper', 'aria-label': 'Anteprima del contratto' });
  ct.paper = paper;
  const status = h('div', { class: 'ct-status', role: 'status' });
  ct.status = status;
  ct.firmaCarta = '';
  // avanzamento: dati obbligatori compilati sul totale del tipo scelto (nella barra in alto e nella scheda «Dati» al telefono)
  const prog = h(
    'div',
    { class: 'ct-prog', role: 'progressbar', 'aria-valuemin': '0', 'aria-label': 'Dati obbligatori compilati' },
    h('span', { class: 'ct-prog-t' }),
    h('span', { class: 'ct-prog-bar' }, h('i')),
  );
  ct.prog = prog;
  const vistaBtns = { dati: ct.vistaBtn('dati', 'Dati'), anteprima: ct.vistaBtn('anteprima', 'Anteprima') };
  ct.vistaBtns = vistaBtns;
  const vistaBar = h('div', { class: 'ct-vista', role: 'group', 'aria-label': 'Che cosa mostrare' }, vistaBtns.dati, vistaBtns.anteprima);
  // passo 2: completati i dati obbligatori si aprono le clausole facoltative (una volta sola, senza togliere il fuoco)
  ct.fase2 = false;
  ct.tm = 0;

  /* impaginazione */
  const banner = h('div', { class: 'ct-banner' });
  ct.banner = banner;
  if (resumed)
    banner.append(
      h(
        'div',
        { class: 'ct-sline' },
        ic('clock', 16),
        h(
          'span',
          {},
          resumed === 'file'
            ? 'Bozza riaperta dal file.'
            : `Ho ripreso la bozza del ${new Date(resumed).toLocaleDateString('it-IT')}, salvata solo su questo dispositivo.`,
        ),
        btn('Ricomincia da capo', ct.nuovo, null, 'btn sm ghost'),
      ),
    );
  const main = h(
    'div',
    { class: 'ws-main ct-main' },
    h(
      'div',
      { class: 'toolbar ct-tb' },
      prog,
      h('div', { class: 'ct-tba' }, btn('Salva bozza', ct.salvaBozza, 'download', 'btn sm ghost'), btn('Nuovo', ct.nuovo, 'plus', 'btn sm ghost')),
    ),
    banner,
    status,
    h(
      'div',
      { class: 'ct-legal muted small' },
      'Il contratto segue le norme indicate in ogni articolo e cambia con le tue scelte. Ogni parte si riscrive con un ' +
        'doppio clic. I dati restano su questo dispositivo. Per i casi particolari fallo vedere a un professionista.',
    ),
    paper,
  );
  const sideScroll = h('div');
  ct.sideScroll = sideScroll;
  const ws = workspace(
    stage,
    main,
    [sideScroll],
    [
      h('button', { class: 'btn primary big btn-run', onclick: ct.run }, ic('download', 18), 'Scarica il contratto'),
      h('div', { class: 'muted small ct-foot' }, 'PDF, Word e promemoria di registrazione'),
    ],
  );
  ct.ws = ws;
  const side = ws.querySelector('.side');
  ct.side = side;
  ws.classList.add('ct-ws');
  ws.dataset.vista = ct.vista;
  ws.append(vistaBar, comuniDl);
  sideScroll.className = 'ct-side';
  ct.rebuild();
  if (pdfIn) ct.importaVisura(pdfIn);
}
