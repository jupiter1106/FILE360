import { openPdf } from '../app/attrezzi-pdf.js';
import { download, modal, plural, showResult, toast } from '../app/avvio.js';
import { FillKit } from '../app/fillkit.js';
import { h, ic } from '../app/fondamenta.js';
import { withBusy } from '../app/lavori.js';
import { makeOcrWorker } from '../app/ocr-motore.js';
import { DocRead } from '../pro/letture.js';
import { CatastoRead } from '../pro/visure.js';
/* Contratti: anteprima, errori accanto ai campi, telefono, visura e «I miei dati», download e impaginazione */
export function contrattoAnteprima(ct) {
  /* anteprima del contratto: carta, articoli modificabili */
  // un dato mancante nell'anteprima porta al suo campo (clic, Invio o spazio)
  const runsEl = t =>
    ct.C.pezzi(t).map(x =>
      x.ph != null
        ? h(
            'mark',
            {
              class: 'paper-ph',
              role: 'button',
              tabindex: '0',
              title: `Compila: ${x.ph}`,
              'data-k': x.k || null,
              onclick: () => vaiAlCampo(x.k, x.ph),
              onkeydown: e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  vaiAlCampo(x.k, x.ph);
                }
              },
            },
            x.ph,
          )
        : x.b
          ? h('b', {}, x.t)
          : x.t,
    );
  const parasEl = t => t.split('\n').flatMap((l, i) => (i ? [h('br'), ...runsEl(l)] : runsEl(l)));
  // modifica diretta: Modifica, doppio clic o Invio su un articolo (anche titolo), sull'intestazione, sulle parti o sulla chiusura
  const apri = key => {
    ct.editing = key;
    renderPreview();
  };
  function editorEl(key, label, testo, auto, mano, titolo = null) {
    const ta = h('textarea', {
      class: 'input paper-ta',
      rows: Math.min(18, Math.max(4, testo.length / 70 + testo.split('\n').length + 1)),
      'aria-label': `Testo: ${label}`,
    });
    ta.value = ct.C.senzaPercorsi(testo);
    const ti = titolo ? h('input', { class: 'input paper-ti', value: titolo.v, 'aria-label': `Titolo: ${label}` }) : null;
    setTimeout(() => (ti || ta).focus(), 0);
    const salva = () => {
      if (ti) {
        const v = ti.value.trim();
        if (v && v !== titolo.auto) ct.st.ovT[key] = v;
        else delete ct.st.ovT[key];
      }
      if (ct.C.senzaPercorsi(auto).trim() !== ta.value.trim()) ct.st.ov[key] = ta.value;
      else delete ct.st.ov[key];
      ct.editing = null;
      ct.saveLocal();
      rebuild();
    };
    return h(
      'section',
      { class: 'paper-art editing', 'data-key': key },
      ti ? h('div', { class: 'ct-f' }, h('span', { class: 'ct-l' }, 'Titolo'), ti) : h('h3', { class: 'paper-h' }, label),
      h('div', { class: 'ct-h' }, 'Modifica liberamente il testo. Una riga vuota separa i paragrafi; ⟦…⟧ indica un dato da completare.'),
      ta,
      h(
        'div',
        { class: 'paper-acts' },
        ct.btn('Salva il testo', salva, 'check', 'btn sm primary'),
        ct.btn('Annulla', () => {
          ct.editing = null;
          renderPreview();
        }),
        mano
          ? ct.btn(
              'Ripristina il testo automatico',
              () => {
                delete ct.st.ov[key];
                delete ct.st.ovT[key];
                ct.editing = null;
                ct.saveLocal();
                rebuild();
              },
              'undo',
            )
          : null,
      ),
    );
  }
  const modificabile = (key, label, el, mano, extra = null) =>
    h(
      'section',
      {
        class: 'paper-art paper-blk' + (mano ? ' edited' : ''),
        'data-key': key,
        ondblclick: e => {
          if (!e.target.closest('mark, button')) apri(key);
        },
      },
      h(
        'div',
        { class: 'paper-hrow paper-hrow-s' },
        mano ? h('span', { class: 'ct-chip warn', title: 'Testo scritto a mano: non cambia più con i dati' }, 'modificato') : null,
        h(
          'span',
          { class: 'paper-acts' },
          ct.btn(`Modifica ${label}`, () => apri(key), 'edit', 'btn sm ghost'),
          extra,
        ),
      ),
      el,
    );
  function articleEl(a) {
    if (ct.editing === a.key)
      return editorEl(a.key, `articolo ${a.n}`, a.paras.join('\n\n'), a.auto.join('\n\n'), a.edited, { v: a.title, auto: a.titoloAuto });
    return h(
      'section',
      {
        class: 'paper-art' + (a.edited ? ' edited' : ''),
        'data-key': a.key,
        ondblclick: e => {
          if (!e.target.closest('mark, button')) apri(a.key);
        },
      },
      h(
        'div',
        { class: 'paper-hrow' },
        h('h3', { class: 'paper-h' }, `Art. ${a.n} – ${a.title}`),
        a.edited ? h('span', { class: 'ct-chip warn', title: 'Testo modificato a mano: non cambia più con i dati' }, 'modificato') : null,
        h(
          'span',
          { class: 'paper-acts' },
          ct.btn('Modifica', () => apri(a.key), 'edit', 'btn sm ghost'),
          !a.fixed
            ? ct.btn(
                'Togli',
                () => {
                  ct.st.off[a.key] = true;
                  ct.saveLocal();
                  rebuild();
                  toast(`Articolo «${a.title}» tolto: puoi rimetterlo da «Clausole personalizzate»`);
                },
                'x',
                'btn sm ghost',
              )
            : null,
        ),
      ),
      a.paras.map(t => h('p', {}, parasEl(t))),
    );
  }

  function renderPreview() {
    const d = ct.C.documento(ct.st);
    // la carta si ridisegna solo se il testo è cambiato (un clic su un dato mancante non si perde mentre il campo si chiude)
    const sig = JSON.stringify([
      d.title,
      d.sub,
      d.intro,
      d.arts.map(a => [a.key, a.n, a.title, a.paras, a.edited, a.fixed]),
      d.allegati,
      d.chiusa,
      d.firme,
      d.approv,
      d.mano,
      ct.editing,
    ]);
    const blocco = (key, label, testo, el) =>
      ct.editing === key ? editorEl(key, label, testo, d.auto[key], d.mano[key]) : modificabile(key, label, el, d.mano[key]);
    if (sig !== ct.firmaCarta) {
      ct.firmaCarta = sig;
      ct.paper.replaceChildren(
        blocco('_titolo', 'l’intestazione', `${d.title}\n${d.sub}`, [h('h2', { class: 'paper-t' }, d.title), h('div', { class: 'paper-s' }, d.sub)]),
        blocco(
          '_intro',
          'le parti',
          d.intro.join('\n\n'),
          d.intro.map(t => h('p', { class: 'paper-i' }, parasEl(t))),
        ),
        ...d.arts.map(articleEl),
        d.allegati.length ? h('p', { class: 'paper-i' }, h('b', {}, 'Allegati: '), parasEl(d.allegati.join('; ') + '.')) : null,
        blocco('_chiusa', 'la chiusura', d.chiusa, h('p', { class: 'paper-i' }, parasEl(d.chiusa))),
        h(
          'div',
          { class: 'paper-sign' },
          d.firme.map(f => h('div', {}, h('div', {}, f.ruolo), h('div', { class: 'paper-line' }), h('div', { class: 'paper-n' }, runsEl(f.nome)))),
        ),
        d.approv ? h('p', { class: 'paper-ap' }, parasEl(d.approv)) : null,
      );
    }
    // stato: dati obbligatori e avvisi
    const req = ct.k.req,
      warn = ct.avvisi().filter(w => !w.path);
    refreshProg();
    ct.status.replaceChildren(
      req.length
        ? h(
            'div',
            { class: 'ct-sline ' + (ct.showAll ? 'bad' : 'todo') },
            ic(ct.showAll ? 'alert' : 'edit', 16),
            h(
              'b',
              {},
              ct.showAll
                ? `Mancano ${plural(req.length, 'dato obbligatorio', 'dati obbligatori')}`
                : `Da compilare: ${plural(req.length, 'dato obbligatorio', 'dati obbligatori')}, segnati con *`,
            ),
            h(
              'span',
              { class: 'ct-miss' },
              req.slice(0, 8).map(x => h('button', { type: 'button', class: 'ct-mbtn', onclick: () => goTo(x) }, x.label)),
              req.length > 8 ? h('span', { class: 'muted' }, ` e altri ${req.length - 8}`) : null,
            ),
          )
        : h(
            'div',
            { class: 'ct-sline ok' },
            ic('check', 16),
            h('b', {}, 'Dati obbligatori completi'),
            h('span', { class: 'muted' }, ` · ${plural(d.arts.length, 'articolo', 'articoli')}`),
          ),
      warn.length
        ? h(
            'ul',
            { class: 'ct-warn' },
            warn.map(w => h('li', {}, w.msg)),
          )
        : '',
    ); // (replaceChildren scriverebbe «null» come testo)
  }
  function vaiAlCampo(path, label) {
    if (!path || !ct.side.querySelector(`[data-path="${CSS.escape(path)}"]`)) {
      const r0 = ct.k.req.find(x => x.path === path) || ct.k.req.find(x => x.label.startsWith(label));
      if (r0) path = r0.path;
    }
    if (!path) return;
    setVista('dati');
    let f = ct.side.querySelector(`[data-path="${CSS.escape(path)}"]`);
    const sec = f?.closest('.ct-sec')?.dataset.sec || ct.k.req.find(x => x.path === path)?.sec;
    if (sec && (!ct.open.has(sec) || !f)) {
      ct.open.add(sec);
      rebuild();
      f = ct.side.querySelector(`[data-path="${CSS.escape(path)}"]`);
    }
    const el = f?.querySelector('input:not([type=radio]), select, textarea') || f?.closest('.ct-body')?.querySelector('button');
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    setTimeout(() => el.focus({ preventScroll: true }), 250);
    f.classList.remove('ct-flash');
    void f.offsetWidth;
    f.classList.add('ct-flash');
  }
  function goTo(x) {
    ct.open.add(x.sec);
    ct.showAll = true;
    setVista('dati');
    rebuild();
    const el = ct.side.querySelector(
      `[data-path="${CSS.escape(x.path)}"] input, [data-path="${CSS.escape(x.path)}"] select, [data-path="${CSS.escape(x.path)}"] textarea`,
    );
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(() => el.focus({ preventScroll: true }), 250);
    }
  }
  // errori accanto ai campi (dopo che il campo è stato toccato, o dopo aver provato a scaricare) e stato delle sezioni
  function refreshErrors() {
    ct.k = ct.C.controlla(ct.st);
    ct.side.querySelectorAll('.ct-f[data-path]').forEach(f => {
      const p = f.dataset.path,
        e = ct.errOf(p),
        w0 = ct.k.warn.find(x => x.path === p),
        vis = ct.showAll || ct.touched.has(p) || !!w0?.der,
        show = e && vis,
        w = !show && vis && w0;
      const inp = f.querySelector('input,select,textarea'),
        msg = f.querySelector('.ct-e');
      if (inp) inp.setAttribute('aria-invalid', show ? 'true' : 'false');
      if (msg) {
        // fuori dai limiti di legge: si può tenere il proprio valore, con un clic consapevole (e tornare indietro)
        const der =
          w && w.der
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'linkbtn ct-der',
                  onclick: () => {
                    ct.st.der = { ...(ct.st.der || {}), [w.der]: !w.on };
                    if (w.on) delete ct.st.der[w.der];
                    ct.saveLocal();
                    rebuild();
                  },
                },
                w.on ? 'Torna al valore di legge' : `Usa comunque ${w.scelto}`,
              )
            : null;
        // si ridisegna solo se cambia (il clic su «Usa comunque» non si perde mentre il campo si chiude)
        const firma = `${show ? e.msg : w ? w.msg : ''}|${der ? der.textContent : ''}`;
        if (msg.dataset.firma !== firma) {
          msg.dataset.firma = firma;
          msg.replaceChildren(show ? e.msg : w ? w.msg : '', ...(der ? [' ', der] : []));
        }
        msg.classList.toggle('warn', !!w);
      }
    });
    ct.side.querySelectorAll('[data-chip]').forEach(c => {
      const [cls, txt] = ct.chip(c.dataset.chip);
      c.className = 'ct-chip ' + cls;
      c.textContent = txt;
    });
    refreshProg();
  }

  function refreshProg() {
    const tot = ct.k.tot || 1,
      done = Math.max(0, tot - ct.k.req.filter(x => x.need).length);
    ct.prog.setAttribute('aria-valuemax', String(tot));
    ct.prog.setAttribute('aria-valuenow', String(done));
    ct.prog.setAttribute('aria-valuetext', `${done} di ${tot}`);
    ct.prog.querySelector('.ct-prog-t').textContent = done >= tot ? 'Dati obbligatori completi' : `${done} di ${tot} dati obbligatori`;
    ct.prog.querySelector('i').style.width = `${Math.round((done / tot) * 100)}%`;
    ct.prog.classList.toggle('ok', done >= tot);
    const n = ct.vistaBtns.dati.querySelector('.ct-vn');
    if (n) n.textContent = done >= tot ? '✓' : `${done}/${tot}`;
  }
  // al telefono: «Dati» e «Anteprima» come due schede, l'anteprima a un tocco
  const vistaBtn = (v, label) =>
    h(
      'button',
      {
        type: 'button',
        class: 'ct-vb',
        'data-ct-vista': v,
        'aria-pressed': String(ct.vista === v),
        onclick: () => {
          setVista(v);
          scrollTo({ top: 0 });
        },
      },
      label,
      v === 'dati' ? h('span', { class: 'ct-vn' }) : null,
    );

  function setVista(v) {
    ct.vista = v;
    ct.ws.dataset.vista = v;
    for (const [kk, b] of Object.entries(ct.vistaBtns)) b.setAttribute('aria-pressed', String(kk === v));
  }

  const passo2 = () => {
    if (!ct.fase2 && ct.touched.size && !ct.k.req.length) {
      ct.fase2 = true;
      ct.open.add('cl');
      const d = ct.side.querySelector('.ct-sec[data-sec="cl"]');
      if (d && !d.open) d.open = true;
      toast('Dati obbligatori completi: ora scegli le clausole da aggiungere');
    }
  };

  const soon = () => {
    clearTimeout(ct.tm);
    ct.tm = setTimeout(() => {
      refreshErrors();
      renderPreview();
      passo2();
    }, 40);
  };
  // ridisegno della colonna (cambia la struttura): il fuoco e la posizione restano dove erano
  function rebuild() {
    const ae = document.activeElement,
      path = ae?.closest?.('[data-path]')?.dataset.path,
      sc = ct.sideScroll.scrollTop;
    ct.k = ct.C.controlla(ct.st);
    ct.sideScroll.replaceChildren(...ct.sideKids().filter(Boolean));
    ct.sideScroll.scrollTop = sc;
    const on = ct.sideScroll.querySelector('.ct-type.on'),
      row0 = on?.parentElement;
    if (row0 && row0.scrollWidth > row0.clientWidth) row0.scrollLeft = on.offsetLeft - row0.offsetLeft - 16;
    if (path) {
      const el = ct.side.querySelector(
        `[data-path="${CSS.escape(path)}"] input:not([type=radio]), [data-path="${CSS.escape(path)}"] select, [data-path="${CSS.escape(path)}"] textarea`,
      );
      if (el) {
        el.focus({ preventScroll: true });
        try {
          if (el.setSelectionRange && /text|search|tel/.test(el.type)) el.setSelectionRange(el.value.length, el.value.length);
        } catch {}
      }
    }
    refreshErrors();
    renderPreview();
  }

  /* visura catastale e «I miei dati» */
  const title = s =>
    String(s || '')
      .toLowerCase()
      .replace(/(^|[\s'’(\-/])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
      .replace(/\b(Di|Del|Della|Dei|Degli|Delle|De|Da|In|E|Al|Alla|Via|Viale|Piazza|Corso|Vicolo|Largo|Strada|Contrada|Località)\b/g, w => w.toLowerCase())
      .replace(/^\p{Ll}/u, c => c.toUpperCase());
  const codice = s => {
    const t = String(s)
        .toUpperCase()
        .replace(/[^A-Z]/g, ''),
      c = t.replace(/[AEIOU]/g, ''),
      v = t.replace(/[^AEIOU]/g, '');
    return (c + v + 'XXX').slice(0, 3);
  };
  function nomeDaVisura(full, cf) {
    const w = String(full || '')
      .trim()
      .split(/\s+/);
    if (w.length < 2) return { cognome: title(full), nome: '' };
    if (cf && ct.C.cfOk(cf))
      for (let i = 1; i < w.length; i++)
        if (codice(w.slice(0, i).join('')) === cf.toUpperCase().slice(0, 3))
          return { cognome: title(w.slice(0, i).join(' ')), nome: title(w.slice(i).join(' ')) };
    return { cognome: title(w[0]), nome: title(w.slice(1).join(' ')) };
  }
  function pickVisura() {
    const inp = h('input', {
      type: 'file',
      accept: '.pdf,application/pdf',
      hidden: true,
      onchange: () => {
        const f = inp.files[0];
        inp.remove();
        if (f) importaVisura(f);
      },
    });
    document.body.append(inp);
    inp.click();
  }
  async function importaVisura(file) {
    let worker = null,
      msg = null;
    await withBusy('Lettura della visura catastale…', async () => {
      try {
        const doc = await openPdf(file);
        if (!doc) throw withBusy.last || new Error('Impossibile aprire il file');
        const pages = await DocRead.pages(doc, { getWorker: async () => (worker ||= await makeOcrWorker(new Set(['ita']), 300)) });
        const v = CatastoRead.parse(pages),
          fab = (v.rows || []).filter(x => x.cat === 'Fabbricati');
        // proprietari → locatori (solo se il locatore non è ancora compilato)
        const aiLocatori = () => {
          let nOwn = 0;
          const vuoto = p => !p.nome.trim() && !p.cognome.trim() && !p.cf.trim() && !p.den.trim();
          if ((v.owners || []).length && ct.st.A.every(vuoto)) {
            ct.st.A = v.owners.slice(0, 4).map(o => {
              const p = ct.C.persona(),
                cf = String(o.cf || '').toUpperCase();
              if (/^\d{11}$/.test(cf)) {
                p.tipo = 'pg';
                p.den = o.nome;
                p.cf = cf;
              } else {
                Object.assign(p, nomeDaVisura(o.nome, cf));
                p.cf = cf;
                const dd = ct.C.daCf(cf);
                if (dd) Object.assign(p, dd);
              }
              return p;
            });
            nOwn = ct.st.A.length;
          }
          return nOwn;
        };
        // fondo rustico: i terreni del Catasto Terreni (superficie in ettari, qualità, redditi)
        const cmn = /^(.*?)\s*\(([A-Z0-9]{2,4})\)/.exec(v.comune || '');
        // una visura con soli terreni porta da sola al contratto di affitto di fondo rustico
        if (ct.st.tipo !== 'fondo' && !fab.length && (v.rows || []).some(x => x.cat === 'Terreni')) {
          ct.st.tipo = 'fondo';
          ct.st.dep.mesi = 0;
          ct.st.dur.anni = Math.max(+ct.st.dur.anni || 0, 15);
          ct.st.can.periodo = 'annuale';
        }
        if (ct.st.tipo === 'fondo') {
          const ter = (v.rows || []).filter(x => x.cat === 'Terreni');
          if (!ter.length) {
            msg = ['Non ho trovato terreni del Catasto Terreni in questa visura.', 'error'];
            return;
          }
          if (cmn) {
            ct.st.imm.comune = title(cmn[1]);
            if (/^[A-Z]{2}$/.test(cmn[2])) ct.st.imm.prov = cmn[2];
          }
          let n = 0;
          for (const x of ter)
            if (!ct.st.fondo.terreni.some(t => t.foglio === String(x.foglio) && t.part === String(x.part))) {
              ct.st.fondo.terreni.push({
                foglio: String(x.foglio || ''),
                part: String(x.part || ''),
                sup: num(x.sup) > 0 ? (x.sup / 10000).toLocaleString('it-IT', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) : '',
                qualita: String(x.qualita || '').toLowerCase(),
                rd: x.rdom != null ? ct.C.eur(x.rdom) : '',
                ra: x.ragr != null ? ct.C.eur(x.ragr) : '',
              });
              n++;
            }
          const nO = aiLocatori();
          msg = [
            `Dalla visura: ${plural(n, 'terreno', 'terreni')} con foglio, particella, superficie e redditi${nO ? `, ${plural(nO, 'proprietario', 'proprietari')} come ${ct.r().Ap}` : ''}.`,
            '',
          ];
          ct.open.add('imm');
          ct.saveLocal();
          return;
        }
        if (!fab.length) {
          msg = ['Non ho trovato immobili del Catasto Fabbricati: è una visura catastale?', 'error'];
          return;
        }
        const main =
            (ct.st.tipo === 'box'
              ? fab.find(x => /^C\/?[67]$/i.test(x.categoria || ''))
              : ct.st.tipo === 'commerciale'
                ? fab.find(x => /^(C\/?[13]|D|A\/?10)/i.test(x.categoria || ''))
                : null) ||
            fab.find(x => /^A/i.test(x.categoria || '')) ||
            fab[0],
          I = ct.st.imm;
        Object.assign(I.cat, {
          foglio: String(main.foglio || ''),
          part: String(main.part || ''),
          sub: String(main.sub || ''),
          categoria: String(main.categoria || '').toUpperCase(),
          classe: String(main.classe || ''),
          rendita: main.rendita != null ? ct.C.eur(main.rendita) : '',
          sez: String(main.sez || ''),
        });
        // «ROMA (H501)»: il nome del Comune; la provincia solo se è una sigla di due lettere (non il codice catastale)
        const cm = /^(.*?)\s*\(([A-Z0-9]{2,4})\)/.exec(v.comune || '');
        if (cm) {
          I.comune = title(cm[1]);
          if (/^[A-Z]{2}$/.test(cm[2])) I.prov = cm[2];
        }
        if (main.ind) {
          let s = String(main.ind);
          const g = re => {
            const m = re.exec(s);
            if (m) {
              s = s.replace(m[0], ' ');
              return m[1];
            }
            return '';
          };
          const piano = g(/\bpiano:?\s*([\w-]+)/i),
            interno = g(/\binterno:?\s*([\w-]+)/i),
            scala = g(/\bscala:?\s*([\w-]+)/i);
          s = s
            .replace(/\s{2,}/g, ' ')
            .replace(/[\s,;]+$/, '')
            .trim();
          if (s) I.indirizzo = title(s).replace(/\bN\.\s*/g, 'n. ');
          if (piano) I.piano = piano.toUpperCase() === 'T' ? 'terra' : piano;
          if (interno) I.interno = interno;
          if (scala) I.scala = scala;
        }
        if (num(main.sup) > 0 && !I.mq) I.mq = String(main.sup);
        const TIPO = { 'C/2': 'cantina', 'C/6': 'box auto', 'C/7': 'posto auto' };
        const pert = fab.filter(x => x !== main && TIPO[(x.categoria || '').toUpperCase()]);
        for (const x of pert)
          if (!I.pert.some(p => p.foglio === String(x.foglio) && p.part === String(x.part) && p.sub === String(x.sub || '')))
            I.pert.push({
              tipo: TIPO[x.categoria.toUpperCase()],
              descr: '',
              foglio: String(x.foglio || ''),
              part: String(x.part || ''),
              sub: String(x.sub || ''),
              categoria: x.categoria.toUpperCase(),
              rendita: x.rendita != null ? ct.C.eur(x.rendita) : '',
            });
        const nOwn = aiLocatori();
        const others = fab.filter(x => x !== main && !TIPO[(x.categoria || '').toUpperCase()]).length;
        msg = [
          `Dalla visura: dati catastali (${main.categoria || 'categoria'}), indirizzo${pert.length ? `, ${plural(pert.length, 'pertinenza', 'pertinenze')}` : ''}${nOwn ? `, ${plural(nOwn, 'proprietario', 'proprietari')} come ${ct.r().Ap}` : ''}.${others ? ` La visura contiene altre ${others} unità: controlla di aver preso quella giusta.` : ''} ` +
            `Controlla i dati prima di firmare.`,
          'ok',
        ];
        ct.open.add('imm');
        ct.touchedSec.add('imm');
        ct.saveLocal();
      } finally {
        try {
          await worker?.terminate();
        } catch {}
      }
    });
    if (msg) toast(msg[0], msg[1] === 'error' ? 'error' : '');
    ct.derive();
    rebuild();
  }
  function mieiDati() {
    const pr = FillKit.profile();
    if (!pr || !Object.values(pr).some(Boolean))
      return toast('Non hai ancora salvato «I miei dati»: si compilano nel Centro privacy o nella compilazione dei moduli.', 'error');
    const p = ct.st.A[0],
      d = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(pr.dataNascita || '');
    Object.assign(p, {
      tipo: 'pf',
      nome: pr.nome || p.nome,
      cognome: pr.cognome || p.cognome,
      cf: (pr.cf || p.cf).toUpperCase(),
      luogoN: pr.luogoNascita || p.luogoN,
      provN: pr.provNascita || p.provN,
      comune: pr.comune || p.comune,
      prov: pr.prov || p.prov,
      indirizzo: pr.indirizzo || p.indirizzo,
      cap: pr.cap || p.cap,
      email: pr.pec || pr.email || p.email,
      tel: pr.telefono || p.tel,
    });
    if (d) p.dataN = `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
    const dd = ct.C.daCf(p.cf);
    if (dd) {
      p.sesso ||= dd.sesso;
      p.dataN ||= dd.dataN;
    }
    if (pr.iban && !ct.st.can.iban) {
      ct.st.can.iban = ct.C.ibanFmt(pr.iban);
      ct.st.can.intestatario ||= `${p.nome} ${p.cognome}`.trim();
    }
    ct.touchedSec.add('A');
    ct.derive();
    ct.saveLocal();
    rebuild();
    toast('Locatore compilato con i tuoi dati');
  }
  const num = v => ct.C.num(v);

  /* scarica: contratto PDF e Word, promemoria, lettera per la cedolare */
  async function run() {
    ct.k = ct.C.controlla(ct.st);
    if (ct.k.req.length) {
      ct.showAll = true;
      rebuild();
      const go = await new Promise(res => {
        const m = modal(
          h(
            'div',
            { class: 'ct-dlg' },
            h('h3', {}, `Mancano ${plural(ct.k.req.length, 'dato obbligatorio', 'dati obbligatori')}`),
            h(
              'ul',
              { class: 'ct-dl' },
              ct.k.req.slice(0, 10).map(x => h('li', {}, x.msg)),
            ),
            ct.k.req.length > 10 ? h('p', { class: 'muted' }, `e altri ${ct.k.req.length - 10}.`) : null,
            h('p', { class: 'muted' }, 'Puoi completarli ora, oppure scaricare una bozza con gli spazi da compilare a mano.'),
            h(
              'div',
              { class: 'ct-dacts' },
              h(
                'button',
                {
                  class: 'btn primary',
                  'data-autofocus': '',
                  onclick: () => {
                    res(false);
                    m.close();
                    goTo(ct.k.req[0]);
                  },
                },
                'Completa i dati',
              ),
              h(
                'button',
                {
                  class: 'btn',
                  onclick: () => {
                    res(true);
                    m.close();
                  },
                },
                'Scarica la bozza',
              ),
            ),
          ),
          { width: 520, onClose: () => res(false) },
        );
      });
      if (!go) return;
    }
    const bozza = ct.k.req.length > 0;
    await withBusy(bozza ? 'Preparazione della bozza…' : 'Preparazione del contratto…', async () => {
      const p = await ct.C.pdf(ct.st),
        w = await ct.C.docx(ct.st),
        pr = await ct.C.promemoriaPdf(ct.st, p.pages);
      const tipoN = ct.st.tipo === 'comodato' ? 'Contratto di comodato' : 'Contratto di locazione';
      const base = `${bozza ? 'Bozza - ' : ''}${tipoN} - ${p.doc.immBreve}`
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, ' ')
        .slice(0, 110);
      const outs = [
        { name: base + '.pdf', bytes: p.bytes, type: 'application/pdf', info: `${plural(p.pages, 'pagina', 'pagine')} · PDF accessibile` },
        { name: base + '.docx', bytes: w, type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', info: 'Word, da modificare' },
        { name: 'Promemoria - cosa fare dopo la firma.pdf', bytes: pr, type: 'application/pdf', info: 'Scadenze, imposte, comunicazioni' },
      ];
      if (ct.C.isAbit(ct.st) && ct.st.can.cedolare)
        outs.push({
          name: 'Lettera per la cedolare secca.pdf',
          bytes: await ct.C.letteraCedolare(ct.st),
          type: 'application/pdf',
          info: 'Da consegnare all’inquilino',
        });
      const a = ct.C.adempimenti(ct.st, p.pages);
      showResult(outs, {
        title: bozza ? 'Bozza pronta' : 'Contratto pronto',
        zipName: base + '.zip',
        note:
          `${plural(p.doc.arts.length, 'articolo', 'articoli')}${bozza ? `; ${plural(ct.k.req.length, 'dato è', 'dati sono')} da completare a mano` : ''}. ${a.lim ? `Registrazione entro il ${ct.C.dataEstesa(a.lim)}. ` : ''}Stampa ` +
          `due originali e firmate ogni pagina. Il testo segue le norme citate; per i casi particolari fallo vedere a un professionista.`,
      });
    });
  }
  function nuovo() {
    const m = modal(
      h(
        'div',
        { class: 'ct-dlg' },
        h('h3', {}, 'Ricominciare da capo?'),
        h('p', {}, 'I dati inseriti in questo contratto si cancellano da questo dispositivo. Se vuoi conservarli, prima salva la bozza.'),
        h(
          'div',
          { class: 'ct-dacts' },
          h(
            'button',
            {
              class: 'btn danger',
              onclick: () => {
                m.close();
                ct.st = ct.C.nuovo();
                ct.editing = null;
                ct.guida = null;
                ct.touched.clear();
                ct.touchedSec.clear();
                for (const kk of Object.keys(ct.AUTO)) delete ct.AUTO[kk];
                ct.showAll = false;
                try {
                  localStorage.removeItem(ct.KEY);
                } catch {}
                ct.open.clear();
                ct.APERTE.forEach(x => ct.open.add(x));
                setVista('dati');
                rebuild();
                ct.banner.replaceChildren();
              },
            },
            'Ricomincia',
          ),
          h('button', { class: 'btn', 'data-autofocus': '', onclick: () => m.close() }, 'Annulla'),
        ),
      ),
      { width: 460 },
    );
  }
  function salvaBozza() {
    download(
      new Blob([JSON.stringify({ tipo: 'file360-contratto', salvato: new Date().toISOString(), ...ct.st }, null, 1)], { type: 'application/json' }),
      `Bozza contratto - ${ct.C.documento(ct.st).immBreve}.json`.replace(/[\\/:*?"<>|]+/g, '-'),
      'application/json',
    );
    toast('Bozza salvata: riaprila trascinando il file .json nello strumento');
  }

  Object.assign(ct, { renderPreview, refreshErrors, vistaBtn, soon, rebuild, pickVisura, importaVisura, mieiDati, run, nuovo, salvaBozza });
}
