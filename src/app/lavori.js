import { BgWork, CancelError, Moduli, OPEN_MODALS, Stato, carica, clamp, plural, setText, showResult, toast, toastActions } from './avvio.js';
import { Flow, docAttivo } from './documento-attivo.js';
import { Errors } from './errori.js';
import { IS_ARTIFACT, h, ic } from './fondamenta.js';
import { LIBRERIE_DEGLI_STRUMENTI, librerie } from './librerie.js';
import { Brand } from './marchio.js';
import { cleanups, nav, routeId } from './navigazione.js';
import { Activity } from './ricette-cloud-attivita.js';
import { TOOLS } from './strumenti-elenco.js';
/* Lavori in corso: attese, tempo rimanente, coda dei lavori, titolo della scheda */
/* ---------- tempo rimanente ----------
   dalla velocità con cui avanza la barra (ultimi secondi, smussata); se un lavoro non dice a che punto è,
   dalla durata delle volte precedenti con lo stesso strumento (a parità di peso del file) */
const Durations = {
  K: 'officina.durate',
  _all() {
    try {
      return JSON.parse(localStorage.getItem(this.K)) || {};
    } catch {
      return {};
    }
  },
  add(key, ms, bytes) {
    if (!key || !(ms > 800)) return;
    const a = this._all();
    const l = (a[key] ||= []);
    l.push([Math.round(ms), Math.round((bytes || 0) / 1024)]);
    if (l.length > 10) l.shift();
    try {
      localStorage.setItem(this.K, JSON.stringify(a));
    } catch {}
  },
  // durata attesa (ms) per un file di questo peso: mediana delle volte precedenti, in proporzione al peso
  expect(key, bytes) {
    const l = this._all()[key];
    if (!l || l.length < 2) return null;
    const mb = (bytes || 0) / 1048576,
      est = l.map(([ms, kb]) => (ms * (0.6 + mb)) / (0.6 + kb / 1024)).sort((a, b) => a - b);
    return est[est.length >> 1];
  },
};

export const fmtDur = ms => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const fmtLeft = ms => {
  const s = Math.round(ms / 1000);
  if (s <= 3) return 'pochi secondi';
  if (s < 60) return `circa ${s < 15 ? s : Math.round(s / 5) * 5} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `circa ${m} min` : `circa ${Math.floor(m / 60)} h ${m % 60} min`;
};

const Eta = {
  // nuova misura dell'avanzamento: aggiorna la stima del tempo che manca
  sample(J, f) {
    const t = performance.now();
    J.t0p ||= t;
    if (f == null || !isFinite(f)) return;
    const S = (J.samp ||= []);
    if (S.length && f < S[S.length - 1][1] - 0.05) S.length = 0; // la barra è ripartita (fase nuova)
    S.push([t, f]);
    while (S.length > 2 && t - S[0][0] > 15000) S.shift();
    if (f < 0.03 || t - J.t0p < 1500 || S.length < 2) return;
    const [t0, f0] = S[0],
      wr = (f - f0) / (t - t0),
      ar = f / (t - J.t0p),
      rate = wr > 0 ? 0.6 * wr + 0.4 * ar : ar;
    if (!(rate > 0)) return;
    const rem = (1 - f) / rate,
      now = J.eta == null ? null : Math.max(0, J.eta - (t - J.etaAt));
    J.eta = now == null ? rem : now * 0.65 + rem * 0.35;
    J.etaAt = t;
  },
  // tempo che manca adesso (ms), oppure null se non si sa
  left(J) {
    if (J.eta == null) return null;
    return Math.max(0, J.eta - (performance.now() - J.etaAt));
  },
  // avanzamento stimato per i lavori che non lo dicono (dalla durata delle volte precedenti)
  guess(J) {
    if (!J.expect) return null;
    const t = Date.now() - J.t0,
      e = J.expect;
    return t < e ? (0.9 * t) / e : 0.9 + 0.08 * (1 - Math.exp(-(t - e) / e));
  },
  // «trascorsi 0:12 · circa 20 s rimanenti»
  line(J) {
    if (!J || !J.t0) return '';
    const el = Date.now() - J.t0,
      left = this.left(J),
      g = J.f == null && J.expect ? Math.max(0, J.expect - el) : null;
    return [
      el > 1500 ? `${fmtDur(el)} trascorsi` : null,
      left != null ? `${fmtLeft(left)} rimanenti` : g != null ? (g > 0 ? `${fmtLeft(g)} rimanenti (stima)` : 'quasi finito') : null,
    ]
      .filter(Boolean)
      .join(' · ');
  },
};

/* ---------- titolo della scheda e notifiche: il lavoro si vede anche da un'altra scheda ---------- */
const TabStatus = {
  // il titolo della scheda (percentuale, «✓ Pronto») lo gestisce BgWork; qui le notifiche di sistema
  tick() {},
  can: () =>
    typeof Notification !== 'undefined' &&
    !IS_ARTIFACT &&
    (location.protocol === 'https:' || location.hostname === 'localhost' || location.protocol === 'file:'),
  notify(title, body) {
    if (!this.can() || Notification.permission !== 'granted' || !document.hidden) return;
    try {
      const n = new Notification(title, { body, icon: document.querySelector('link[rel=icon]')?.href, tag: 'officina-job' });
      n.onclick = () => {
        window.focus();
        n.close();
      };
    } catch {}
  },
  async ask() {
    try {
      const p = await Notification.requestPermission();
      Jobs.render();
      if (p === 'granted') toast('Ti avviso con una notifica quando un lavoro è pronto');
    } catch {}
  },
};

export const Jobs = {
  list: [],
  running: null,
  light: 0,
  seq: 0,
  perGen: new Map(),
  deferred: new Map(),
  tray: null,
  active() {
    return this.list.filter(j => j.state === 'queued' || j.state === 'running');
  },
  activeFor(gen) {
    return (this.perGen.get(gen) || 0) > 0;
  },
  // le pulizie di uno strumento lasciato mentre un suo lavoro è in corso aspettano la fine del lavoro
  defer(gen, fns) {
    this.deferred.set(gen, [...(this.deferred.get(gen) || []), ...fns]);
  },
  _gen(gen, d) {
    const n = (this.perGen.get(gen) || 0) + d;
    if (n > 0) {
      this.perGen.set(gen, n);
      return;
    }
    this.perGen.delete(gen);
    const fns = this.deferred.get(gen);
    this.deferred.delete(gen);
    if (fns) {
      if (gen === Stato.gen) cleanups.push(...fns);
      else
        fns.forEach(f => {
          try {
            f();
          } catch (e) {
            console.warn(e);
          }
        });
    }
  },
  async run(title, fn, opts = {}) {
    // un lavoro leggero (unire, ruotare, salvare…) chiesto mentre uno pesante è in secondo piano: parte subito, non in coda
    if (!opts.cancellable && this.running && this.running.bg) {
      this.light++;
      Busy.show(title);
      try {
        return await fn();
      } catch (e) {
        Errors.show(e, { retry: () => this.run(title, fn, opts) });
        return null;
      } finally {
        this.light--;
        if (!Busy.job) Busy._dom();
      }
    }
    const J = {
      id: ++this.seq,
      title,
      msg: '',
      f: null,
      opts,
      gen: Stato.gen,
      tool: opts.tool || Stato.strumento,
      subject: opts.subject || Stato.soggetto || '',
      state: 'queued',
      cancelled: false,
      bg: !!opts.sfondo, // chiesto già in sottofondo (un comando di Ctrl+K): niente finestra
      doc: Flow.active() ? { S: docAttivo.S, v: Flow.current(), firma: Flow.firma(), stato: Flow.statoOra() } : null, // da dove parte: serve a usare il risultato
      result: null,
      error: null,
      t0: 0,
      inBytes: opts.bytes ?? Stato.input.reduce((a, f) => a + (f?.size || 0), 0),
    };
    J.durKey = (J.tool || '') + '|' + title.replace(/…$/, '');
    // annullare deve funzionare anche se un motore (OCR) fermato non risponde più: le attese lunghe corrono contro questa
    J.cancelP = new Promise((_, rej) => {
      J.rejectCancel = rej;
    });
    J.cancelP.catch(() => {});
    this.list.push(J);
    this._gen(J.gen, +1);
    BgWork.start();
    if (this.running || this.list.some(x => x !== J && x.state === 'queued')) {
      // un altro lavoro è in corso: questo aspetta il suo turno nel pannello, intanto si lavora
      J.bg = true;
      J.turn = new Promise(r => {
        J.go = r;
      });
      toast(`In coda: «${title.replace(/…$/, '')}» parte appena finisce il lavoro in corso`);
      this.render();
      await J.turn;
      if (J.cancelled) {
        this._end(J, 'cancelled');
        return null;
      }
    }
    this.running = J;
    J.state = 'running';
    if (opts.comando && J.doc) J.doc.v = Flow.current(); // un comando in coda lavora sulla versione che trova
    J.t0 = Date.now();
    J.expect = Durations.expect(J.durKey, J.inBytes);
    if (typeof Activity !== 'undefined') Activity.begin(J);
    if (!J.bg) Busy._open(J);
    else this.render();
    try {
      const r = await fn();
      if (opts.sfondo && r?.outputs) J.result = r;
      opts.fatto?.(r);
      return r;
    } catch (e) {
      if (e?.cancel || J.cancelled) {
        J.cancelled = true;
        toast('Operazione annullata');
      } else {
        J.errInfo = Errors.show(e, { retry: () => this.run(title, fn, opts), job: J, noLog: true });
        J.error = J.errInfo.text;
      }
      return null;
    } finally {
      if (Busy.job === J) Busy._close();
      this._end(J, J.cancelled ? 'cancelled' : J.error ? 'error' : J.result ? 'ready' : 'done');
    }
  },
  _end(J, state) {
    J.state = state;
    J.t1 = Date.now();
    if ((state === 'ready' || state === 'done') && J.t0) Durations.add(J.durKey, J.t1 - J.t0, J.inBytes);
    if (typeof Activity !== 'undefined') Activity.finish(J, state);
    if (J.bg && state === 'error') TabStatus.notify('file360: errore', `${J.subject || J.title.replace(/…$/, '')}: ${J.error}`);
    if (this.running === J) this.running = null;
    this._gen(J.gen, -1);
    if (state === 'done' || state === 'cancelled') this.list = this.list.filter(x => x !== J);
    // il prossimo in coda
    const next = this.list.find(x => x.state === 'queued' && !x.cancelled);
    this.list.filter(x => x.state === 'queued' && x.cancelled).forEach(x => x.go?.());
    if (next) next.go();
    else if (!this.running) BgWork.stop();
    if (state === 'ready' && J.bg) this._ready(J);
    this.render();
  },
  // risultato di un lavoro finito in secondo piano: si apre subito se si è ancora lì, altrimenti dal pannello
  _ready(J) {
    TabStatus.notify('file360: pronto', `${J.subject || J.title.replace(/…$/, '')} · ${fmtDur(J.t1 - J.t0)}`);
    if (Moduli.SpazioLavoro?.lavoroPronto(J)) return;
    if (J.gen === Stato.gen && !OPEN_MODALS.size && !Busy.el && !document.hidden) return this.open(J, true);
    toastActions(
      `Pronto: ${J.subject ? (TOOLS[J.tool]?.short || J.title.replace(/…$/, '')) + ' · ' + J.subject : J.title.replace(/…$/, '')}`,
      [['Apri', () => this.open(J)]],
      9000,
    );
  },
  // nello stesso strumento il risultato segue le regole di sempre (documento attivo); altrove si mostra e basta
  open(J, here = false) {
    if (!here && Moduli.SpazioLavoro?.usaLavoro(J)) return;
    const r = J.result;
    this.list = this.list.filter(x => x !== J);
    this.render();
    if (r) showResult(r.outputs, { ...r.opts, _fromJob: !here || J.gen !== Stato.gen });
  },
  cancel(J) {
    J.cancelled = true;
    try {
      J.rejectCancel?.(new CancelError());
    } catch {}
    if (J.state === 'running') {
      J.msg = 'Annullamento…';
      try {
        J.opts.onCancel?.();
      } catch {}
    } else if (J.state === 'queued') J.go?.();
    this.render();
  },
  toBackground(J = this.running) {
    if (!J || J.bg || !(J.opts.cancellable || J.opts.job)) return false;
    J.bg = true;
    Busy._close();
    this.peek();
    return true;
  },
  // cambio di pagina: un lavoro visibile continua nel pannello; le attese brevi si chiudono
  onNavigate() {
    if (this.running && !this.running.bg && this.toBackground()) return;
    Busy.hide();
  },
  render() {
    if (!this._rq)
      this._rq = setTimeout(() => {
        this._rq = null;
        this._render();
      }, 60);
  },
  // nella barra in alto: «Lavori» con l'avanzamento; il pannello si apre sotto (non copre mai i pulsanti degli strumenti)
  _render() {
    const items = this.list.filter(j => j.bg || j.state !== 'running');
    Moduli.SpazioLavoro?.segnaLavori();
    const top = document.querySelector('.topbar');
    if (!items.length) {
      this.pill?.remove();
      this.pill = null;
      this.tray?.remove();
      this.tray = null;
      this.open_ = false;
      return;
    }
    const act = items.filter(j => j.state === 'running' || j.state === 'queued'),
      ready = items.filter(j => j.state === 'ready');
    const run = items.find(j => j.state === 'running');
    if (!this.pill) {
      this.pill = h('button', { class: 'jobs-pill', 'aria-haspopup': 'true', onclick: () => this.toggle() });
      const anchor = top && top.querySelector('.privacy');
      if (anchor) anchor.before(this.pill);
      else document.body.append(this.pill);
    }
    const rf = run ? (run.f ?? Eta.guess(run)) : null,
      pct = rf != null ? Math.round(clamp(rf, 0, 1) * 100) : null,
      left = run ? Eta.left(run) : null;
    this.pill.className = 'jobs-pill' + (ready.length ? ' has-ready' : '') + (act.length ? ' busy' : '');
    this.pill.replaceChildren(
      act.length ? h('span', { class: 'jp-spin' }) : ic('check', 15, 2.6),
      h(
        'span',
        {},
        act.length
          ? `${act.length === 1 ? 'Lavoro' : act.length + ' lavori'}${pct != null ? ' · ' + pct + '%' : ''}${left != null && left > 3000 ? ' · ' + fmtDur(left) : ''}`
          : 'Lavori',
      ),
      ...(ready.length ? [h('span', { class: 'jp-n' }, String(ready.length))] : []),
    );
    this.pill.title = act.length
      ? 'Lavori in corso: clicca per vederli'
      : `${plural(ready.length, 'risultato pronto', 'risultati pronti')}: clicca per aprirli`;
    if (!this.tray) {
      this.tray = h('div', { class: 'jobs', role: 'dialog', 'aria-label': 'Lavori', hidden: true });
      document.body.append(this.tray);
    }
    const queued = items.filter(j => j.state === 'queued');
    const rows = items.map(j => {
      const tool = j.tool && TOOLS[j.tool];
      const qn = queued.indexOf(j) + 1;
      const st = {
        running: j.msg || 'In corso…',
        queued: qn > 1 ? `In coda (${qn}° dopo quello in corso)` : 'In coda: parte appena finisce quello in corso',
        ready: `Pronto${j.t1 && j.t0 ? ' · in ' + fmtDur(j.t1 - j.t0) : ''}`,
        error: j.error || 'Errore',
        cancelled: 'Annullato',
        done: 'Fatto',
      }[j.state];
      const jf = j.state === 'running' ? (j.f ?? Eta.guess(j)) : null;
      return h(
        'div',
        { class: 'job s-' + j.state, style: tool ? { '--hue': tool.hue } : null },
        h('div', { class: 'job-ic' }, ic(tool ? tool.icon : 'file', 18)),
        h(
          'div',
          { class: 'job-t' },
          h('b', { title: j.title }, j.subject || j.title.replace(/…$/, '')),
          h(
            'span',
            { class: 'muted small', title: st },
            (tool ? tool.short + ' · ' : '') + (j.subject && j.state === 'running' && !j.msg ? j.title.replace(/…$/, '') : st),
          ),
          j.state === 'running'
            ? h(
                'div',
                { class: 'job-bar' + (jf == null ? ' indet' : '') },
                h('i', { style: { width: (jf == null ? 30 : Math.max(2, Math.round(clamp(jf, 0, 1) * 100))) + '%' } }),
              )
            : null,
          j.state === 'running'
            ? h(
                'span',
                { class: 'job-eta small muted' },
                [jf != null ? Math.round(clamp(jf, 0, 1) * 100) + '%' + (j.f == null ? ' (stima)' : '') : null, Eta.line(j)].filter(Boolean).join(' · '),
              )
            : null,
          j.state === 'error' && j.errInfo
            ? h(
                'div',
                { class: 'job-err' },
                j.errInfo.actions.map(([l, f]) =>
                  h(
                    'button',
                    {
                      class: 'linkish',
                      onclick: () => {
                        this.toggle(false);
                        f();
                      },
                    },
                    l,
                  ),
                ),
                h('details', {}, h('summary', {}, 'Dettaglio tecnico'), h('pre', {}, j.errInfo.tech)),
              )
            : null,
        ),
        j.state === 'ready' ? h('button', { class: 'btn sm primary', onclick: () => this.open(j) }, 'Apri') : null,
        (j.state === 'running' && j.opts.cancellable) || j.state === 'queued'
          ? h('button', { class: 'btn sm ghost', title: 'Annulla', onclick: () => this.cancel(j) }, ic('x', 15))
          : j.state !== 'running'
            ? h(
                'button',
                {
                  class: 'btn sm ghost',
                  title: 'Togli dall’elenco',
                  onclick: () => {
                    this.list = this.list.filter(x => x !== j);
                    this.render();
                  },
                },
                ic('x', 15),
              )
            : null,
      );
    });
    const keepOpen = this.tray.querySelector('details[open]'); // un dettaglio aperto non si richiude a ogni aggiornamento
    if (keepOpen && run) return;
    const notif =
      TabStatus.can() && Notification.permission === 'default'
        ? h('button', { class: 'linkish small jobs-notif', onclick: () => TabStatus.ask() }, ic('bell', 13), 'Avvisami con una notifica quando è pronto')
        : null;
    this.tray.replaceChildren(
      h(
        'div',
        { class: 'jobs-h' },
        h('b', {}, 'Lavori'),
        h('span', { class: 'muted small' }, 'continuano anche mentre usi altri strumenti: puoi aprire un altro file o un altro strumento'),
        notif,
      ),
      h('div', { class: 'jobs-list' }, rows),
      typeof Activity !== 'undefined'
        ? h(
            'button',
            {
              class: 'jobs-all linkish small',
              onclick: () => {
                this.toggle(false);
                nav('attivita');
              },
            },
            'Tutte le attività',
            ic('arrow', 13),
          )
        : null,
    );
    this.tray.hidden = !this.open_;
  },
  toggle(v = !this.open_) {
    this.open_ = v;
    if (this.tray) this.tray.hidden = !v;
    clearTimeout(this._auto);
    if (v && !this._outside) {
      this._outside = e => {
        if (this.tray && !this.tray.contains(e.target) && !this.pill?.contains(e.target)) this.toggle(false);
      };
      setTimeout(() => document.addEventListener('pointerdown', this._outside), 0);
    }
    if (!v && this._outside) {
      document.removeEventListener('pointerdown', this._outside);
      this._outside = null;
    }
  },
  // mostrato per qualche secondo quando un lavoro passa in secondo piano, così si vede dove è finito
  peek() {
    this._render();
    this.toggle(true);
    this._auto = setTimeout(() => this.toggle(false), 3500);
  },
};

export const Busy = {
  el: null,
  job: null,
  quick: false,
  onCancel: null,
  _cancelled: false,
  // annullamento: quello del lavoro in corso (anche in secondo piano), altrimenti dell'attesa visibile
  get cancelled() {
    return Jobs.running ? Jobs.running.cancelled : this._cancelled;
  },
  set cancelled(v) {
    if (Jobs.running) Jobs.running.cancelled = v;
    else this._cancelled = v;
  },
  get gen() {
    return this.job ? this.job.gen : this._gen;
  },
  set gen(v) {
    this._gen = v;
  },
  // attesa breve (aprire un file…): finestra semplice; se un lavoro è in secondo piano non ne prende il posto
  // dopo: millisecondi prima di farsi vedere (i lavori che di solito finiscono prima non fanno lampeggiare la finestra)
  show(title, { cancellable = false, onCancel = null, dopo = 0 } = {}) {
    if (this.job) return this._retitle(title);
    this.hide();
    this._gen = Stato.gen;
    this._cancelled = false;
    this.onCancel = onCancel;
    this._build(
      title,
      cancellable
        ? () => {
            this._cancelled = true;
            this.set(null, 'Annullamento…');
            this.onCancel?.();
          }
        : null,
      null,
    );
    if (dopo) {
      const { el } = this;
      el.hidden = true;
      setTimeout(() => (el.hidden = false), dopo);
    }
    this.quick = !!(Jobs.running && Jobs.running.bg);
    // attesa breve: la barra non resta ferma e vuota (dopo un attimo si vede che si sta lavorando)
    setTimeout(() => {
      if (this.el && this._f == null) this.barEl?.parentNode?.classList.add('indet');
    }, 700);
  },
  _retitle(t) {
    if (this.titleEl) this.titleEl.textContent = t;
  },
  _build(title, onCancel, onBg) {
    this._f = this._m = null;
    this._t = 0;
    this.barEl = h('i');
    this.msgEl = h('div', { class: 'busy-msg' }, ' ');
    this.etaEl = h('div', { class: 'busy-eta', 'aria-live': 'off' });
    this.titleEl = h('h3', { 'aria-level': '2' }, title);
    this.bgBtn = onBg
      ? h(
          'button',
          { class: 'btn sm busy-bg', title: 'Puoi usare gli altri strumenti: il lavoro continua e ti avviso quando è pronto', onclick: onBg },
          ic('layers', 15),
          'Continua in secondo piano',
        )
      : null;
    this._t0 = Date.now();
    const acts = [this.bgBtn, onCancel ? h('button', { class: 'btn ghost sm', onclick: onCancel }, 'Annulla') : null].filter(Boolean);
    // l'animazione dello strumento al lavoro (o, se non c'è, il logo che gira)
    const ldId = (this.job && this.job.tool) || Stato.strumento || (typeof routeId === 'function' ? routeId() : '');
    let anim = null;
    try {
      anim = Moduli.Loader && ldId && document.documentElement.dataset.anim !== 'off' ? Moduli.Loader.el(ldId) : null;
    } catch (e) {
      console.warn('animazione', e);
    }
    this.pctEl = h('span', { class: 'busy-pct' });
    this.barBox = h('div', { class: 'bar', role: 'progressbar', 'aria-label': title, 'aria-valuemin': '0', 'aria-valuemax': '100' }, this.barEl);
    const card = h(
      'div',
      { class: 'modal busy-card' + (anim ? ' with-ld' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      anim || (typeof Brand !== 'undefined' ? h('div', { class: 'spinner-brand', html: Brand.spinnerSvg(58) }) : h('div', { class: 'spinner' })),
      this.titleEl,
      this.msgEl,
      this.barBox,
      h('div', { class: 'busy-row' }, this.pctEl, this.etaEl),
      acts.length ? h('div', { class: 'busy-acts' }, acts) : null,
      onBg
        ? h(
            'div',
            { class: 'busy-hint muted small', hidden: true },
            'Intanto puoi usare altri strumenti o aprire un altro file: il lavoro continua e ti avviso quando è pronto.',
          )
        : null,
    );
    this.el = h('div', { class: 'scrim busy' }, card);
    document.body.append(this.el);
    document.body.classList.add('is-busy');
  },
  // finestra di un lavoro (con «Annulla» e «Continua in secondo piano»)
  _open(J) {
    this.hide();
    this.job = J;
    const canBg = !(typeof Flow !== 'undefined' && Flow.isCapturing && Flow.isCapturing());
    this._build(
      J.title,
      J.opts.cancellable
        ? () => {
            Jobs.cancel(J);
            this.set(null, 'Annullamento…');
          }
        : null,
      canBg
        ? () => {
            Jobs.toBackground(J);
          }
        : null,
    );
    this._posto();
    Jobs.render();
  },
  // nello spazio di lavoro la finestra copre solo lo strumento: menu e barra restano vivi, e scegliendo altro il lavoro
  // continua da solo in sottofondo
  _posto() {
    const st = this.job?.opts.cancellable && this.job.doc && !Flow.isCapturing() && document.querySelector('#main > .tool[data-spazio] > .stage');
    if (!st || !this.el) return;
    const r = st.getBoundingClientRect();
    Object.assign(this.el.style, { left: Math.max(0, r.left) + 'px', top: Math.max(0, r.top) + 'px' });
    this.el.firstChild.setAttribute('aria-modal', 'false');
  },
  _close() {
    const j = this.job;
    this.job = null;
    this._dom();
    if (j) j.modalClosed = true;
  },
  _dom() {
    if (this._q) {
      clearTimeout(this._q);
      this._q = null;
    }
    this.el?.remove();
    this.el = null;
    this.quick = false;
    document.body.classList.remove('is-busy');
  },
  // gli aggiornamenti arrivano anche decine di volte al secondo: si mostrano al massimo ~8 volte al secondo
  // ogni secondo: tempo trascorso e rimanente; dopo qualche secondo si propone di continuare in secondo piano
  tickEta() {
    if (!this.el || this.quick) return;
    this._posto();
    const J = this.job || (Jobs.running && !Jobs.running.bg ? Jobs.running : null);
    const el = Date.now() - (this._t0 || Date.now());
    let line = J ? Eta.line(J) : el > 2500 ? `${fmtDur(el)} trascorsi` : '';
    if (J && J.f == null) {
      const g = Eta.guess(J);
      if (g != null) {
        this.barEl.style.width = (g * 100).toFixed(1) + '%';
        this.barEl.parentNode.classList.add('guess');
      } else this.barEl.parentNode.classList.add('indet');
    } else this.barEl?.parentNode?.classList.remove('indet', 'guess');
    setText(this.etaEl, line);
    if (this.bgBtn && el > 3000 && !this.bgBtn.classList.contains('primary')) {
      this.bgBtn.classList.add('primary', 'pulse');
      const hint = this.el.querySelector('.busy-hint');
      if (hint) hint.hidden = false;
    }
  },
  tappa: null, // chi lavora su più file: (frac, msg) → [frac, msg], da un file solo a tutto il giro (altri-file.js)
  set(frac, msg) {
    if (this.tappa) [frac, msg] = this.tappa(frac, msg);
    const J = Jobs.running;
    if (J) {
      if (frac != null) {
        J.f = frac;
        Eta.sample(J, frac);
      }
      if (msg != null) J.msg = msg;
      if (frac != null) BgWork.progress(frac);
      if (J.bg) {
        Jobs.render();
        if (!this.el || this.quick) return;
      }
    }
    if (!this.el || this.quick) return;
    if (frac != null) this._f = frac;
    if (msg != null) this._m = msg;
    const now = performance.now();
    if (now - (this._t || 0) >= 120) {
      this._t = now;
      this.flush();
      return;
    }
    if (!this._q)
      this._q = setTimeout(() => {
        this._q = null;
        this._t = performance.now();
        this.flush();
      }, 130);
  },
  flush() {
    if (!this.el || this.quick) return;
    if (this._f != null) this.barEl.parentNode.classList.remove('indet', 'guess');
    if (this._f != null) {
      const w = (clamp(this._f, 0, 1) * 100).toFixed(1) + '%';
      if (this.barEl.style.width !== w) this.barEl.style.width = w;
      const pc = Math.round(clamp(this._f, 0, 1) * 100);
      if (this.pctEl && this.pctEl.textContent !== pc + '%') {
        setText(this.pctEl, pc + '%');
        this.barBox?.setAttribute('aria-valuenow', String(pc));
      }
      if (!Jobs.running) BgWork.progress(this._f);
    }
    if (this._m != null) setText(this.msgEl, this._m);
  },
  title(t) {
    if (Jobs.running) {
      Jobs.running.title = t;
      Jobs.render();
    }
    this._retitle(t);
  },
  // chiude l'attesa visibile (quella breve, o la finestra di un lavoro, che allora continua in silenzio)
  hide() {
    if (this.job) {
      this.job.bg = true;
      this.job = null;
      Jobs.render();
    }
    this._dom();
    this._gen = null;
    if (!Jobs.running) BgWork.stop();
  },
  check() {
    if (this.cancelled) throw new CancelError();
  },
  // attesa che si interrompe subito se il lavoro viene annullato
  until(p) {
    const J = Jobs.running;
    return J && J.cancelP ? Promise.race([p, J.cancelP]) : p;
  },
};

export async function withBusy(title, fn, opts = {}) {
  opts = opts || {};
  // le librerie di base (PDF, ZIP) si usano anche in funzioni sincrone: si aspettano qui. Il resto lo chiede chi lo usa: gli import
  // arrivano con il modulo, i nomi degli altri con carica(). Prima si aspettavano tutti i moduli del sottofondo (oltre 100): su un
  // telefono lento il risultato arrivava 7 secondi dopo. Intanto il sottofondo sta fermo: la rete è di chi lavora
  let fine;
  carica.precedenza(new Promise(r => (fine = r)));
  try {
    await librerie(...LIBRERIE_DEGLI_STRUMENTI).catch(e => console.warn('librerie', e));
    return await esegui(title, fn, opts);
  } finally {
    fine();
  }
}
async function esegui(title, fn, opts) {
  if (opts.cancellable || opts.job) return Jobs.run(title, fn, opts);
  // attesa breve: niente coda
  if (typeof Activity !== 'undefined' && !Busy.el) Activity.mark();
  const outer = !Busy.el;
  Busy.show(title, opts);
  if (outer && !Jobs.running) BgWork.start();
  withBusy.last = null;
  try {
    return await fn();
  } catch (e) {
    // l'errore resta disponibile: chi riceve null può rilanciarlo (così il riquadro dice il motivo vero, non «impossibile aprire»)
    withBusy.last = e;
    Errors.show(e, { retry: opts.retry || null });
    return null;
  } finally {
    if (!Busy.job) {
      Busy._dom();
      if (!Jobs.running) BgWork.stop();
    }
  }
}
setInterval(() => {
  try {
    TabStatus.tick();
    if (Jobs.running) Jobs.render();
    if (Busy.el) Busy.tickEta();
  } catch {}
}, 1000);
document.addEventListener('visibilitychange', () => {
  try {
    TabStatus.tick();
  } catch {}
});
