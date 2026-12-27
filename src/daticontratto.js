import { workspace } from './app/attrezzi-pdf.js';
import { carica, copyText, download, modal, pdfSafe, plural, renderPageCanvas, showResult, toast } from './app/avvio.js';
import { aggiungiStile, h, ic } from './app/fondamenta.js';
import { Busy, withBusy } from './app/lavori.js';
import { PDFDocument, PDFLib, StandardFonts, librerie, pdfDocument, pdfjsLib } from './app/librerie.js';
import { handoff } from './app/navigazione.js';
import { makeOcrWorker } from './app/ocr-motore.js';
import { DatiContratto } from './daticontratto-kit.js';
import { TextOf } from './pro/conta-parole.js';
import STILE_DEL_MODULO from './stile/moduli/daticontratto.css';
aggiungiStile(STILE_DEL_MODULO, 'daticontratto');
/* =====================================================================
   Dati del contratto: si apre un contratto (PDF anche scansionato, Word, foto, testo incollato) e si leggono tutti i suoi
   dati fondamentali, raggruppati, ognuno con la frase da cui viene: un clic e la frase si illumina nel testo. Sopra il
   riepilogo, a lato le date da segnare (calendario) e le uscite (testo da copiare, Excel, scheda in PDF). Più contratti
   insieme: si passa dall'uno all'altro e l'Excel li mette in fila, uno per riga. Tutto sul dispositivo.
   ===================================================================== */
const { GRUPPI, gg, fonte } = DatiContratto;
const base = n => String(n || 'contratto').replace(/\.[^.]+$/, '');
const maiuscolaIniziale = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const nomeFile = s => s.replace(/[\\/:*?"<>|]+/g, '-');

export async function startDatiContratto(stage, files = []) {
  const docs = []; // { nome, info, file, testo, R }
  let cur = 0,
    sel = null,
    filtro = '';
  const main = h('div', { class: 'ws-main dc-main' }),
    side = h('div', { class: 'dc-side' });
  const D = () => docs[cur];
  const chip = (cls, t) => h('span', { class: 'au-chip ' + cls }, t);

  async function leggi(list) {
    let worker = null;
    await withBusy(list.length > 1 ? `Lettura di ${list.length} contratti…` : 'Lettura del contratto…', async () => {
      try {
        for (const [k, f] of list.entries()) {
          const r = await TextOf.fromFile(f, {
            getWorker: async () => {
              await librerie('tesseract');
              return (worker ||= await makeOcrWorker(new Set(['ita']), 300));
            },
            onProg: (x, m) => Busy.set?.((k + x) / list.length, m),
          });
          const pagine = TextOf.stripRepeated(r.pages);
          const testo = pagine.map(p => p.body).join('\n\n');
          docs.push({
            nome: f.name,
            file: f,
            // le pagine si mostrano solo per i PDF; quelle lette con l'OCR non hanno il testo per evidenziare la frase
            pdf: /\.pdf$/i.test(f.name) || f.type === 'application/pdf',
            ocr: new Set(pagine.filter(p => p.ocr).map(p => p.p)),
            testo,
            info: `${r.kind}${pagine.some(p => p.ocr) ? ', letto con l’OCR' : ''} · ${plural(pagine.length, 'pagina', 'pagine')}`,
            R: testo.trim().split(/\s+/).length >= 30 ? DatiContratto.estrai(pagine.map(p => ({ p: p.p, testo: p.body }))) : null,
          });
        }
      } finally {
        try {
          worker?.terminate();
        } catch {}
      }
    });
    if (docs.some(d => !d.R))
      toast(
        `${docs
          .filter(d => !d.R)
          .map(d => d.nome)
          .join(', ')}: testo troppo corto per un contratto`,
        'error',
      );
    cur = Math.max(
      0,
      docs.findIndex(d => d.R),
    );
    sel = null;
    draw();
  }
  function daTesto(t) {
    if (t.trim().split(/\s+/).length < 30) return toast('Il testo è troppo corto per un contratto: incolla tutto il testo o carica il file', 'error');
    docs.splice(0, docs.length, { nome: 'testo incollato', info: 'testo incollato', file: null, testo: t, R: DatiContratto.estrai(t) });
    cur = 0;
    sel = null;
    draw();
  }

  /* ---------- il riquadro per incollare ---------- */
  function vistaIncolla() {
    const ta = h('textarea', {
      class: 'input dc-paste',
      rows: 14,
      placeholder: 'Incolla qui il testo del contratto…',
      'aria-label': 'Testo del contratto',
      value: D()?.testo || '',
    });
    main.replaceChildren(
      h(
        'div',
        { class: 'vd-body' },
        h(
          'section',
          { class: 'vd-sec' },
          h('h3', {}, 'Incolla il testo o carica il file'),
          h('p', { class: 'muted' }, 'Il contratto: PDF (anche scansionato), Word, foto delle pagine o il testo copiato da un’email.'),
          ta,
          h(
            'div',
            { class: 'vd-acts' },
            h('button', { type: 'button', class: 'btn primary', onclick: () => daTesto(ta.value) }, ic('search', 16), 'Leggi i dati'),
          ),
        ),
      ),
    );
  }

  /* ---------- i dati ---------- */
  // la riga di un dato: etichetta, valore, da dove viene; un clic mostra la frase nel testo
  function riga(v, etichetta = v.l) {
    const on = sel === v;
    return h(
      'li',
      { class: 'dc-voce' + (v.avviso ? ' warn' : '') + (on ? ' on' : '') },
      h(
        'button',
        { type: 'button', class: 'dc-vb', 'aria-pressed': String(on), title: v.f ? 'Mostra la frase nel contratto' : '', onclick: () => scegli(v) },
        h('span', { class: 'dc-l' }, etichetta),
        h(
          'span',
          { class: 'dc-v' + (v.k === 'cf' || v.k === 'piva' ? ' cod' : '') },
          v.v,
          v.avviso ? [' ', chip('warn', 'da notare')] : null,
          v.calcolata ? [' ', chip('', 'calcolata')] : null,
        ),
        fonte(D().R, v) ? h('span', { class: 'dc-src' }, fonte(D().R, v)) : null,
      ),
      h(
        'button',
        { type: 'button', class: 'icon-btn dc-cp', title: 'Copia «' + v.l + '»', 'aria-label': 'Copia ' + v.l, onclick: () => copyText(v.v) },
        ic('copy', 15),
      ),
    );
  }
  // con lo schermo stretto la colonna laterale sta sotto il testo, migliaia di pixel più giù: il dato scelto si apre in un
  // riquadro dal basso (frase e pagina), senza spostare l'elenco; chiuso il riquadro si riprende dal dato dopo
  const stretto = () => matchMedia('(max-width: 980px)').matches;
  let foglio = null;
  function scegli(v) {
    sel = sel === v && !stretto() ? null : v;
    main.querySelectorAll('.dc-voce.on').forEach(e => {
      e.classList.remove('on');
      e.querySelector('.dc-vb')?.setAttribute('aria-pressed', 'false');
    });
    main.querySelectorAll('.dc-m.on').forEach(e => e.classList.remove('on'));
    if (sel) {
      const li = [...main.querySelectorAll('.dc-voce')].find(e => e._v === sel);
      li?.classList.add('on');
      li?.querySelector('.dc-vb')?.setAttribute('aria-pressed', 'true');
      const m = sel.f && main.querySelector('#dcf-' + sel.f.i);
      if (m) {
        m.classList.add('on');
        if (!stretto()) m.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    disegnaSide();
    if (sel && stretto()) apriFoglio(sel);
  }
  // la frase, da dove viene e la pagina del PDF: nella colonna laterale o nel riquadro dal basso
  const dettaglio = (d, v, inFoglio = false) => [
    v.f ? h('blockquote', { class: 'dc-q' }, v.f.t) : h('p', { class: 'small muted' }, 'Ricavato dall’insieme del testo.'),
    fonte(d.R, v) ? h('p', { class: 'small muted' }, fonte(d.R, v)) : null,
    v.f && d.pdf && d.file && v.f.p ? figuraPagina(d, v.f, inFoglio) : null,
  ];
  function apriFoglio(v) {
    foglio?.close();
    const chiudi = h('button', { type: 'button', class: 'btn', onclick: () => foglio?.close() }, 'Chiudi');
    foglio = modal(
      [
        h('h3', {}, `${v.l}: ${v.v}`),
        ...dettaglio(D(), v, true),
        h(
          'div',
          { class: 'dc-acts', style: { marginTop: 'var(--s-3)' } },
          h('button', { type: 'button', class: 'btn', onclick: () => copyText(v.v) }, ic('copy', 15), 'Copia il dato'),
          chiudi,
        ),
      ],
      { cls: 'dc-foglio', onClose: () => (foglio = null) },
    );
  }
  /* la pagina del PDF da cui viene il dato, con la frase evidenziata: il PDF si apre una volta per contratto */
  const pdfDi = d => (d._pdf ||= d.file.arrayBuffer().then(b => pdfDocument({ data: new Uint8Array(b), isEvalSupported: false }).promise));
  const norm = s =>
    String(s)
      .toLowerCase()
      .replace(/[\s\u00ad\-‐–]+/g, '');
  // i rettangoli della frase nella pagina, in frazioni della pagina (la figura si può ridimensionare)
  async function rettangoli(page, frase) {
    const vp = page.getViewport({ scale: 1 }),
      tc = await page.getTextContent();
    let tutto = '';
    const di = [],
      da = [];
    tc.items.forEach((it, k) => {
      const n = norm(it.str || '');
      da[k] = tutto.length;
      for (let i = 0; i < n.length; i++) di.push(k);
      tutto += n;
    });
    const q = norm(frase);
    if (q.length < 6) return [];
    const a = tutto.indexOf(q.slice(0, 40));
    if (a < 0) return [];
    const e = tutto.indexOf(q.slice(-30), a),
      b = e >= 0 ? e + Math.min(30, q.length) - 1 : Math.min(tutto.length - 1, a + q.length - 1);
    const out = [];
    for (const k of [...new Set(di.slice(a, b + 1))]) {
      const it = tc.items[k],
        n = norm(it.str).length || 1;
      const t = pdfjsLib.Util.transform(vp.transform, it.transform),
        alto = Math.hypot(t[2], t[3]) || 10;
      // la prima e l'ultima riga solo dalla frase in poi (o fino alla sua fine)
      const i0 = Math.max(0, a - da[k]) / n,
        i1 = Math.min(n, b + 1 - da[k]) / n;
      const x = t[4] + it.width * i0,
        w = it.width * (i1 - i0);
      if (w > 0) out.push([x / vp.width, (t[5] - alto) / vp.height, w / vp.width, (alto * 1.25) / vp.height]);
    }
    return out;
  }
  // l'aspetto della figura e dell'evidenziazione sta qui (con i colori del sistema visivo), così il foglio di stile non cresce
  const EVIDENZA = {
    position: 'absolute',
    background: 'var(--warn-soft)',
    outline: '2px solid var(--warn)',
    mixBlendMode: 'multiply',
    borderRadius: '2px',
    pointerEvents: 'none',
  };
  const PICCOLA = 'margin:10px 0 0;cursor:zoom-in',
    GRANDE =
      'position:fixed;inset:var(--s-4);z-index:60;margin:0;padding:var(--s-3);overflow:auto;background:var(--surface);border-radius:var(--r-lg);box-shadow:var(--shadow-lg);cursor:zoom-out',
    TELA = 'position:relative;min-height:120px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface-2);overflow:hidden';
  function figuraPagina(d, f, inFoglio = false) {
    // la pagina e i rettangoli stanno in un foglio interno: nel riquadro dal basso si allarga e si scorre fino alla frase
    const pane = h('div', { style: { position: 'relative' } }),
      tela = h('div', { class: 'dc-pag-c' }, pane),
      nota = h('figcaption', { class: 'small muted' }, `Pagina ${f.p}`);
    const fig = h(
      'figure',
      {
        class: 'dc-pag',
        title: 'Ingrandisci la pagina',
        tabindex: '0',
        role: 'button',
        'aria-label': `Pagina ${f.p} del contratto, con la frase evidenziata: ingrandisci`,
      },
      tela,
      nota,
    );
    // centra la frase nella finestra della pagina (nel riquadro dal basso la pagina scorre dentro di sé)
    const centra = () => {
      const s = pane.querySelector('.dc-hl');
      if (s) tela.scrollTo?.({ left: s.offsetLeft + s.offsetWidth / 2 - tela.clientWidth / 2, top: s.offsetTop + s.offsetHeight / 2 - tela.clientHeight / 2 });
    };
    const grande = on => {
      fig.classList.toggle('big', on);
      if (inFoglio) {
        fig.style.cssText = PICCOLA;
        tela.style.cssText = TELA + ';overflow:auto;max-height:55dvh';
        pane.style.width = on ? '250%' : '100%';
        centra();
        return;
      }
      fig.style.cssText = on ? GRANDE : PICCOLA;
      tela.style.cssText = TELA + (on ? ';max-width:900px;margin:0 auto' : '');
    };
    grande(false);
    fig.onclick = () => grande(!fig.classList.contains('big'));
    fig.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') (e.preventDefault(), grande(!fig.classList.contains('big')));
      // Esc rimpicciolisce la pagina; il riquadro intorno si chiude con un secondo Esc
      if (e.key === 'Escape' && fig.classList.contains('big')) (e.stopPropagation(), grande(false));
    };
    (async () => {
      const doc = await pdfDi(d);
      if (f.p > doc.numPages) return fig.remove();
      const page = await doc.getPage(f.p);
      const [{ canvas }, R] = await Promise.all([renderPageCanvas(doc, f.p, 144), d.ocr.has(f.p) ? [] : rettangoli(page, f.t)]);
      if (!fig.isConnected && !document.contains(side) && !inFoglio) return;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'display:block;width:100%;height:auto';
      pane.replaceChildren(
        canvas,
        ...R.map(([x, y, w, hh]) =>
          h('span', { class: 'dc-hl', style: { ...EVIDENZA, left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${hh * 100}%` } }),
        ),
      );
      if (R.length && inFoglio) requestAnimationFrame(centra);
      else if (R.length) pane.querySelector('.dc-hl').scrollIntoView?.({ block: 'nearest' });
      nota.textContent = `Pagina ${f.p}${R.length ? ', con la frase evidenziata' : d.ocr.has(f.p) ? ' (pagina scansionata: la frase è nel riquadro sopra)' : ''} · tocca per ingrandire`;
    })().catch(() => fig.remove());
    return fig;
  }
  const corrisponde = v => !filtro || (v.l + ' ' + v.v).toLowerCase().includes(filtro);
  function lista(vv, etichetta = v => v.l) {
    const ul = h('ul', { class: 'dc-voci' });
    for (const v of vv) {
      const li = riga(v, etichetta(v));
      li._v = v;
      ul.append(li);
    }
    return ul;
  }
  function vistaParti(R) {
    const pp = R.voci.filter(v => v.g === 'parti' && corrisponde(v));
    if (!pp.length) return null;
    const per = new Map();
    for (const v of pp) {
      if (!per.has(v.parte)) per.set(v.parte, []);
      per.get(v.parte).push(v);
    }
    return h(
      'section',
      { class: 'vd-sec' },
      h('h3', {}, 'Le parti'),
      h(
        'div',
        { class: 'dc-parti' },
        [...per.values()].map(vv => {
          const p = R.parti[vv[0].parte];
          const testa = vv.find(v => v.k === 'parte');
          return h(
            'div',
            { class: 'dc-parte' },
            h('div', { class: 'dc-pt' }, chip('', p.ruolo), h('b', {}, p.nome), p.societa ? chip('', 'società') : null),
            lista(
              vv.filter(v => v !== testa),
              v => maiuscolaIniziale(v.l.replace(p.ruolo + ' · ', '')),
            ),
          );
        }),
      ),
    );
  }
  function vistaTesto(R) {
    const segnate = new Map();
    for (const v of R.voci) if (v.f && !segnate.has(v.f.i)) segnate.set(v.f.i, v);
    return h(
      'div',
      { class: 'dc-testo' },
      R.articoli.map(a =>
        h(
          'section',
          { class: 'dc-art' },
          h('h4', {}, a.titolo),
          h(
            'p',
            {},
            a.frasi.map(f => {
              const v = segnate.get(f.i);
              return v
                ? [
                    h(
                      'mark',
                      {
                        class: 'dc-m' + (sel && sel.f?.i === f.i ? ' on' : ''),
                        id: 'dcf-' + f.i,
                        tabindex: '0',
                        title: R.voci
                          .filter(x => x.f?.i === f.i)
                          .map(x => x.l)
                          .join(' · '),
                        onclick: () => scegli(v),
                        onkeydown: e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), scegli(v)),
                      },
                      f.t,
                    ),
                    ' ',
                  ]
                : [f.t, ' '];
            }),
          ),
        ),
      ),
    );
  }
  function riepilogo(R) {
    const prima = (k, l) => R.voci.find(v => v.k === k && (!l || v.l === l));
    const corr = R.voci.find(v => v.ruolo === 'corrispettivo') || prima('corrispettivo');
    const k = (l, v) => (v ? h('div', { class: 'vd-kpi' }, h('span', {}, l), h('b', {}, v)) : null);
    return h(
      'div',
      { class: 'vd-kpis dc-kpis' },
      k('Parti', R.parti.map(p => p.nome).join(' · ')),
      k(corr ? corr.l : 'Corrispettivo', corr?.v),
      k('Durata', prima('durata')?.v),
      k('Decorrenza', prima('inizio')?.v),
      k('Scadenza', prima('scadenza')?.v),
      k('Rinnovo', prima('rinnovo')?.v),
      k('Disdetta', prima('disdetta')?.v),
      k('Foro', prima('foro')?.v),
    );
  }
  function draw() {
    const d = D();
    if (!d?.R) {
      vistaIncolla();
      disegnaSide();
      return;
    }
    const R = d.R;
    const dubbio = !R.contratto;
    const testa = h(
      'section',
      { class: 'au-esito ' + (dubbio ? 'warn' : 'ok') },
      h('div', { class: 'au-ico' }, ic(dubbio ? 'alert' : 'contractdata', 26)),
      h(
        'div',
        {},
        h('h2', {}, dubbio ? 'Questo testo non sembra un contratto' : R.tipo.label),
        h(
          'p',
          {},
          dubbio
            ? 'Mancano quasi tutti i segni di un contratto (le parti, gli obblighi, la durata, il corrispettivo, le firme): i dati qui sotto sono quelli trovati comunque nel testo.'
            : `${R.voci.find(v => v.k === 'titolo')?.v || d.nome} · ${plural(R.articoli.length, 'articolo', 'articoli')} · ${R.parole.toLocaleString('it-IT')} parole`,
        ),
        h(
          'div',
          { class: 'au-num' },
          chip('ok', plural(R.voci.length, 'dato trovato', 'dati trovati')),
          R.date.length ? chip('', plural(R.date.length, 'data da segnare', 'date da segnare')) : null,
          R.mancano.length ? chip('warn', plural(R.mancano.length, 'dato non indicato', 'dati non indicati')) : null,
          R.voci.some(v => v.avviso) ? chip('warn', plural(R.voci.filter(v => v.avviso).length, 'clausola da notare', 'clausole da notare')) : null,
        ),
      ),
    );
    const cerca = h('input', {
      type: 'search',
      class: 'input dc-cerca',
      placeholder: 'Cerca fra i dati (es. IBAN, foro, penale)',
      'aria-label': 'Cerca fra i dati del contratto',
      value: filtro,
      oninput: () => {
        filtro = cerca.value.trim().toLowerCase();
        const pos = cerca.selectionStart;
        disegnaDati();
        const c = main.querySelector('.dc-cerca');
        c.focus();
        c.setSelectionRange(pos, pos);
      },
    });
    const dati = h('div', { class: 'dc-dati' });
    function disegnaDati() {
      const sezioni = GRUPPI.filter(([g]) => g !== 'parti').map(([g, l]) => {
        const vv = R.voci.filter(v => v.g === g && corrisponde(v));
        return vv.length ? h('section', { class: 'vd-sec' }, h('h3', {}, l), lista(vv)) : null;
      });
      const parti = vistaParti(R);
      const nulla = !parti && !sezioni.some(Boolean);
      dati.replaceChildren(
        ...[sezioni[0], parti, ...sezioni.slice(1)].filter(Boolean),
        nulla ? h('p', { class: 'muted' }, filtro ? 'Nessun dato con queste parole.' : 'Nessun dato trovato nel testo.') : '',
      );
    }
    disegnaDati();
    const mancano = R.mancano.length
      ? h(
          'section',
          { class: 'vd-sec dc-mancano' },
          h('h3', {}, 'Non indicati nel contratto'),
          h(
            'div',
            { class: 'dc-chips' },
            R.mancano.map(m => chip('warn', m)),
          ),
          h(
            'p',
            { class: 'small muted' },
            'Il testo non ne parla, o lo fa con parole che il controllo non riconosce: verifica leggendo il contratto. Dove il contratto tace vale quanto dice la legge.',
          ),
        )
      : null;
    main.replaceChildren(
      h(
        'div',
        { class: 'vd-body' },
        testa,
        riepilogo(R),
        cerca,
        dati,
        mancano,
        h('section', { class: 'vd-sec' }, h('h3', {}, 'Il testo con le frasi da cui vengono i dati'), vistaTesto(R)),
      ),
    );
    disegnaSide();
  }

  /* ---------- la colonna: contratti, dato scelto, date, uscite ---------- */
  function disegnaSide() {
    const d = D(),
      R = d?.R;
    const btn = (icona, testo, fn, cls = 'btn sm') => h('button', { type: 'button', class: cls, onclick: fn }, ic(icona, 15), testo);
    side.replaceChildren(
      ...(docs.length > 1
        ? [
            h('div', { class: 'vd-st' }, 'Contratti'),
            h(
              'div',
              { class: 'dc-docs', role: 'group', 'aria-label': 'Contratti aperti' },
              docs.map((x, i) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'dc-doc' + (i === cur ? ' on' : ''),
                    'aria-pressed': String(i === cur),
                    disabled: !x.R,
                    onclick: () => {
                      cur = i;
                      sel = null;
                      draw();
                      main.scrollTo?.({ top: 0 });
                    },
                  },
                  h('b', {}, x.nome),
                  h('span', { class: 'small muted' }, x.R ? x.R.tipo.label : 'testo non leggibile'),
                ),
              ),
            ),
          ]
        : []),
      ...(R
        ? [
            ...(sel && !stretto()
              ? [
                  h('div', { class: 'vd-st' }, 'Dato scelto'),
                  h('div', { class: 'au-zoom' + (sel.avviso ? '' : ' dc-ok') }, h('b', {}, `${sel.l}: ${sel.v}`), ...dettaglio(d, sel)),
                ]
              : []),
            h('div', { class: 'vd-st' }, 'Date da segnare'),
            R.date.length
              ? h(
                  'ul',
                  { class: 'dc-date' },
                  R.date.map(x => h('li', { class: x.avviso ? 'warn' : '' }, h('b', {}, gg(x.t)), h('span', {}, x.cosa))),
                )
              : h('p', { class: 'small muted' }, 'Nessuna data trovata nel testo.'),
            R.date.length
              ? btn('cal', 'Aggiungi al calendario', () =>
                  download(new TextEncoder().encode(DatiContratto.ics(R, base(d.nome))), nomeFile(`Scadenze - ${base(d.nome)}.ics`), 'text/calendar'),
                )
              : null,
            h('div', { class: 'vd-st' }, 'Porta i dati altrove'),
            h(
              'div',
              { class: 'dc-acts' },
              btn('copy', 'Copia tutti i dati', () => copyText(DatiContratto.testo(R, d.nome))),
              btn('table', docs.length > 1 ? `Excel di ${docs.filter(x => x.R).length} contratti` : 'Excel', () =>
                excel().catch(e => toast(e.message, 'error')),
              ),
              d.file ? btn('contractcheck', 'Controlla le clausole', () => handoff('leggicontratto', d.file)) : null,
            ),
            h('div', { class: 'vd-st' }, 'File'),
            h('p', { class: 'small muted' }, `${d.nome} · ${d.info}`),
            btn('edit', 'Correggi o incolla il testo', () => {
              docs.splice(0, docs.length, { ...d, R: null });
              cur = 0;
              sel = null;
              draw();
            }),
          ]
        : []),
      h('div', { class: 'vd-st' }, 'Come funziona'),
      h(
        'p',
        { class: 'small muted' },
        'Il testo è diviso in articoli e frasi; regole scritte riconoscono parti, codici fiscali e partite IVA (con la ' +
          'cifra di controllo), date, durate, importi, pagamenti, penali, vincoli, foro, firme e allegati. Ogni dato porta con sé ' +
          'la frase da cui viene: toccalo per vederla nel testo.',
      ),
      h(
        'p',
        { class: 'small muted' },
        'È una lettura automatica, non un parere legale: per le decisioni importanti controlla sempre il testo. Il contratto resta su questo dispositivo, nessuna intelligenza artificiale esterna.',
      ),
    );
  }

  /* ---------- uscite ---------- */
  async function excel() {
    const pronti = docs.filter(x => x.R);
    if (!pronti.length) return toast('Carica o incolla prima il contratto', 'error');
    const { XlsxOut } = await carica('XlsxOut');
    const H = v => ({ t: 's', v, bold: true, fill: '#17181C', color: '#FFFFFF', valign: 'center', wrap: true });
    const S = v => (v ? { t: 's', v: String(v), wrap: String(v).length > 40 } : null);
    const N = v => (v == null ? null : { t: 'n', v, fmt: '#,##0.00' });
    // riepilogo: un contratto per riga, i dati principali in colonna
    const COL = [
      ['Tipo', R => R.tipo.label, 26],
      ['Parti', R => R.parti.map(p => `${p.ruolo}: ${p.nome}`).join('; '), 40],
      ['Oggetto', R => R.voci.find(v => v.k === 'oggetto')?.v, 50],
      ['Corrispettivo', R => R.voci.find(v => v.ruolo === 'corrispettivo')?.v, 24],
      ['Importo', R => N(R.voci.find(v => v.ruolo === 'corrispettivo')?.n), 14],
      ['Decorrenza', R => R.voci.find(v => v.k === 'inizio')?.v, 16],
      ['Durata', R => R.voci.find(v => v.k === 'durata')?.v, 14],
      ['Scadenza', R => R.voci.find(v => v.k === 'scadenza')?.v, 16],
      ['Rinnovo', R => R.voci.find(v => v.k === 'rinnovo')?.v, 22],
      ['Disdetta', R => R.voci.find(v => v.k === 'disdetta')?.v, 26],
      [
        'Recesso',
        R =>
          R.voci
            .filter(v => v.k === 'recesso')
            .map(v => v.v)
            .join('; '),
        32,
      ],
      ['Foro', R => R.voci.find(v => v.k === 'foro')?.v, 18],
      ['Firmato', R => R.voci.find(v => v.k === 'firma')?.v, 22],
      ['Non indicati', R => R.mancano.join(', '), 30],
    ];
    const rie = [
      [H('File'), ...COL.map(c => H(c[0]))],
      ...pronti.map(x => [S(x.nome), ...COL.map(([, f]) => (c => (c && typeof c === 'object' ? c : S(c)))(f(x.R)))]),
    ];
    const tutti = [[H('File'), H('Gruppo'), H('Dato'), H('Valore'), H('Articolo e pagina'), H('Frase del contratto')]];
    for (const x of pronti)
      for (const v of x.R.voci)
        tutti.push([
          S(x.nome),
          S(GRUPPI.find(g => g[0] === v.g)?.[1]),
          S(v.l),
          v.n != null && v.k === 'importo' ? N(v.n) : S(v.v),
          S(fonte(x.R, v)),
          S(v.f?.t),
        ]);
    const date = [[H('File'), H('Data'), H('Che cosa')]];
    for (const x of pronti)
      for (const d of x.R.date) date.push([S(x.nome), { t: 'd', v: (d.t - Date.UTC(1899, 11, 30)) / 864e5, fmt: 'dd/mm/yyyy' }, S(d.cosa)]);
    const bytes = await XlsxOut.build([
      { name: 'Riepilogo', rows: rie, widths: [30, ...COL.map(c => c[2])], freeze: 1 },
      { name: 'Tutti i dati', rows: tutti, widths: [30, 24, 30, 44, 14, 80], freeze: 1 },
      { name: 'Date da segnare', rows: date, widths: [30, 12, 70], freeze: 1 },
    ]);
    download(
      bytes,
      nomeFile(pronti.length > 1 ? `Dati di ${pronti.length} contratti.xlsx` : `Dati del contratto - ${base(pronti[0].nome)}.xlsx`),
      XlsxOut.MIME,
    );
  }
  async function scheda() {
    const d = D(),
      R = d?.R;
    if (!R) return toast('Carica o incolla prima il contratto', 'error');
    await withBusy('Preparazione della scheda…', async () => {
      const pdf = await PDFDocument.create(),
        font = await pdf.embedFont(StandardFonts.Helvetica),
        bold = await pdf.embedFont(StandardFonts.HelveticaBold),
        it = await pdf.embedFont(StandardFonts.HelveticaOblique);
      const W = 595.28,
        Hh = 841.89,
        M = 56;
      let page = pdf.addPage([W, Hh]),
        y = Hh - 62;
      const safe = s => pdfSafe(font, s);
      const nuova = () => {
        page = pdf.addPage([W, Hh]);
        y = Hh - 62;
      };
      const righe = (t, f, size, w) => {
        const out = [];
        let r = '';
        for (const p of safe(t).split(' ')) {
          const x = r ? r + ' ' + p : p;
          if (f.widthOfTextAtSize(x, size) > w && r) {
            out.push(r);
            r = p;
          } else r = x;
        }
        if (r) out.push(r);
        return out;
      };
      const testo = (t, { f = font, size = 10, x = M, w = W - 2 * M, c = [0.1, 0.1, 0.15], gap = 3 } = {}) => {
        for (const l of righe(t, f, size, w)) {
          if (y < 60) nuova();
          page.drawText(l, { x, y, size, font: f, color: PDFLib.rgb(...c) });
          y -= size + 3;
        }
        y -= gap;
      };
      testo('Dati del contratto', { f: bold, size: 17, gap: 2 });
      testo(`${d.nome} · ${R.tipo.label}`, { c: [0.4, 0.4, 0.45], gap: 14 });
      for (const [g, l] of GRUPPI) {
        const vv = R.voci.filter(v => v.g === g);
        if (!vv.length) continue;
        if (y < 110) nuova();
        testo(l, { f: bold, size: 12, gap: 4 });
        for (const v of vv) {
          const sl = righe(v.l, bold, 9.5, 150),
            sv = righe(v.v, font, 9.5, W - 2 * M - 160);
          if (y - Math.max(sl.length, sv.length) * 12.5 < 60) nuova();
          const y0 = y;
          sl.forEach((r, i) => page.drawText(r, { x: M, y: y0 - i * 12.5, size: 9.5, font: bold, color: PDFLib.rgb(0.3, 0.3, 0.35) }));
          sv.forEach((r, i) => page.drawText(r, { x: M + 160, y: y0 - i * 12.5, size: 9.5, font, color: PDFLib.rgb(0.1, 0.1, 0.15) }));
          y = y0 - Math.max(sl.length, sv.length) * 12.5;
          const src = fonte(R, v);
          if (src) testo(src, { f: it, size: 8, x: M + 160, w: W - 2 * M - 160, c: [0.45, 0.45, 0.5], gap: 3 });
          else y -= 3;
        }
        y -= 8;
      }
      if (R.date.length) {
        if (y < 110) nuova();
        testo('Date da segnare', { f: bold, size: 12, gap: 4 });
        for (const x of R.date) testo(`${gg(x.t)}: ${x.cosa}`, { size: 9.5, gap: 1 });
        y -= 8;
      }
      if (R.mancano.length) testo(`Non indicati nel contratto: ${R.mancano.join(', ')}.`, { size: 9.5, gap: 10 });
      testo('Lettura automatica basata su regole, non è un parere legale. Eseguita sul dispositivo con file360, senza inviare il testo.', {
        size: 8.5,
        c: [0.4, 0.4, 0.45],
      });
      pdf.setTitle('Dati del contratto - ' + d.nome);
      showResult(
        [
          {
            name: nomeFile(`Dati del contratto - ${base(d.nome)}.pdf`),
            bytes: await pdf.save(),
            type: 'application/pdf',
            info: plural(R.voci.length, 'dato', 'dati'),
          },
        ],
        {
          title: 'Scheda pronta',
          note: 'Il file resta sul tuo dispositivo.',
        },
      );
    });
  }
  const ws = workspace(stage, main, [side], [h('button', { class: 'btn primary big btn-run', onclick: scheda }, ic('download', 18), 'Scarica la scheda')]);
  ws.classList.add('vd-ws', 'dc-ws');
  if (files.length) await leggi(files);
  else draw();
}
