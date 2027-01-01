import { carica, iconBtn, modal, plural, renderPageCanvas } from '../avvio.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { pdfDocument } from '../librerie.js';
import { PiiKit } from '../pii.js';
/* Stessi passaggi su altri file › le pagine oscurate, da guardare prima di scaricare: su un altro documento i dati possono stare
   altrove. Si vede la pagina con i dati ancora leggibili e, colorate, le zone che spariscono: un tocco ne toglie o ne rimette una,
   «Aggiungi una zona» ne disegna una nuova. Una parola coperta (o lasciata) in un punto si copre (o si lascia) con un tocco in tutti
   i file. I file si oscurano dopo, con le zone di qui (passi.js, oscura).
   file: quelli da oscurare; qui: è il documento aperto. true: guardati tutti; false: si è lasciato perdere */
export async function controlla(file, { qui = false } = {}) {
  // le pagine con delle zone; se in un file non c'è niente, tutte: magari i dati ci sono e non li ho riconosciuti
  const voci = file.flatMap(f => {
    const { aree } = f.oscurato,
      con = aree.flatMap((l, i) => (l.length ? [i] : []));
    return (con.length ? con : aree.map((_, i) => i)).map(i => ({ f, i, con: con.length }));
  });
  for (;;) {
    if (await finestra(file, voci, qui)) return true;
    // chiusa per sbaglio: il lavoro fatto non si perde
    if (await lascia(qui)) return false;
  }
}
/* la stessa scritta altrove. testo(f, i): le parole di una pagina, da ciò che si è già letto (null: scansione non letta) */
async function altrove(file, RK, testo, frasi) {
  const punti = [];
  let nonLette = 0;
  for (const f of file)
    for (const [i, l] of f.oscurato.aree.entries()) {
      const idx = await testo(f, i);
      if (!idx) nonLette++;
      else for (const t of frasi) for (const q of RK.dove(idx, t)) if (!q.every(b => RK.coperto(b, l))) punti.push({ f, i, t, q });
    }
  return { punti, nonLette };
}
const viaDi = ({ oscurato: o }, i) => {
  o.tolte ||= new Map();
  return o.tolte.get(i) || o.tolte.set(i, new Set()).get(i);
};
const nuovoId = aree => Math.max(0, ...aree.flat().map(b => b.id || 0)) + 1;
const corta = t => (t.length > 40 ? t.slice(0, 38) + '…' : t);
const lascia = qui =>
  new Promise(res => {
    let via = false;
    const m = modal(
      [
        h('h3', {}, qui ? 'Lasci perdere la ricetta?' : 'Lasci perdere questi PDF?'),
        h('p', {}, qui ? 'Il documento torna com’era prima di applicarla.' : 'Non li hai ancora scaricati: per riaverli dovresti rifare i passaggi.'),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap' } },
          h('button', { type: 'button', class: 'btn', onclick: () => ((via = true), m.close()) }, 'Lascia perdere'),
          h('button', { type: 'button', class: 'btn primary', onclick: () => m.close() }, 'Torna al controllo'),
        ),
      ],
      { width: 440, onClose: () => res(via) },
    );
  });

function finestra(file, voci, qui) {
  return new Promise(res => {
    let finito = false,
      n = Math.max(
        0,
        voci.findIndex(v => !v.vista),
      ),
      disegna = false, // il prossimo trascinamento disegna una zona
      giro = 0;
    const documenti = new Map(),
      apri = f => {
        if (!documenti.has(f)) documenti.set(f, pdfDocument({ data: f.oscurato.prima.slice(), isEvalSupported: false }).promise);
        return documenti.get(f);
      };
    const dove = h('p', { style: { margin: '2px 0 0', fontWeight: 600, overflowWrap: 'anywhere' }, role: 'status' }),
      che = h('p', { class: 'muted small', style: { margin: '2px 0 10px' } }),
      avviso = h('div', { class: 'hint warn', style: { margin: '0 0 10px' } }),
      foglio = h('div', {
        class: 'rc-foglio',
        tabindex: 0,
        role: 'region',
        'aria-label': 'La pagina con le zone da oscurare',
        style: {
          overflow: 'auto',
          height: 'max(180px, calc(100dvh - 370px))',
          border: '1px solid var(--line)',
          borderRadius: '8px',
          background: 'var(--bg)',
        },
      }),
      // sotto la pagina: la scritta appena coperta (o lasciata) c'è anche altrove
      ovunque = h('div', {
        role: 'status',
        style: { position: 'absolute', insetInline: '8px', bottom: '8px', display: 'flex', justifyContent: 'center', pointerEvents: 'none' },
      }),
      indietro = iconBtn('left', 'Pagina prima', () => vai(n - 1)),
      nuova = h(
        'button',
        { type: 'button', class: 'btn', 'aria-pressed': 'false', onclick: () => modo(!disegna) },
        ic('plus', 16),
        h('span', {}, 'Aggiungi una zona'),
      ),
      tutte = h('button', { type: 'button', class: 'btn', style: { whiteSpace: 'nowrap', paddingInline: '14px' }, onclick: () => fine() }, 'Vanno bene tutte'),
      bene = h('button', { type: 'button', class: 'btn primary', onclick: () => avanti() }, ic('check', 16), h('span')),
      m = modal(
        [
          h('h3', {}, qui ? 'Ricontrolla prima di oscurare' : 'Ricontrolla prima di scaricare'),
          dove,
          che,
          avviso,
          h('div', { style: { position: 'relative' } }, foglio, ovunque),
          h(
            'div',
            { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: '12px', gap: '8px' } },
            h('div', { style: { display: 'flex', gap: '8px', flex: '1 1 250px' } }, indietro, nuova),
            h('div', { style: { display: 'flex', gap: '8px' } }, tutte, bene),
          ),
        ],
        {
          width: 860,
          onClose: () => {
            documenti.forEach(p => p.then(d => d.destroy()));
            res(finito);
          },
        },
      );
    const fine = () => {
      finito = true;
      for (const f of file) f.oscurato.visto = true;
      m.close();
    };
    // la prossima da guardare: dopo questa, o prima se una pagina già vista ha zone nuove
    const manca = () => {
      const dopo = voci.findIndex((v, k) => k > n && !v.vista);
      return dopo < 0 ? voci.findIndex((v, k) => k !== n && !v.vista) : dopo;
    };
    const avanti = () => {
      const k = manca();
      voci[n].vista = true;
      k < 0 ? fine() : vai(k);
    };
    const vai = k => {
      if (k < 0 || k >= voci.length) return;
      n = k;
      proponi(null);
      modo(false);
      mostra();
    };
    function modo(si) {
      disegna = si;
      if (si) proponi(null); // la pagina libera, per disegnare anche in fondo
      nuova.setAttribute('aria-pressed', String(si));
      nuova.classList.toggle('on', si);
      nuova.lastChild.textContent = si ? 'Trascina sulla pagina' : 'Aggiungi una zona';
      const p = foglio.firstChild;
      if (p?.style) Object.assign(p.style, { touchAction: si ? 'none' : '', cursor: si ? 'crosshair' : '' });
    }
    const segna = () => (voci[n].f.oscurato.daFare = true);
    const pulsanti = () => {
      const restano = voci.filter((v, k) => k !== n && !v.vista).length;
      dove.textContent = `${voci[n].f.nome} · pagina ${voci[n].i + 1}` + (voci.length > 1 ? ` (${n + 1} di ${voci.length})` : '');
      indietro.disabled = !n;
      tutte.hidden = !restano;
      bene.lastChild.textContent = 'Va bene' + (restano && innerWidth > 640 ? ', la prossima' : '');
    };
    /* —— la stessa scritta negli altri punti —— */
    let proposta = 0;
    // la striscia sta dalla parte opposta alla zona, per non coprirla
    const lontanaDa = (b, k) => {
      const giu = b.y * k - foglio.scrollTop > foglio.clientHeight / 2;
      Object.assign(ovunque.style, giu ? { top: '8px', bottom: 'auto' } : { top: 'auto', bottom: '8px' });
    };
    const kit = carica('RedactKit').then(m => m.RedactKit),
      testo = async (f, i) => {
        const l = f.oscurato.letti,
          idx = await (l.get(i + 1) || kit.then(async RK => RK.nativeIndex(await apri(f), i + 1)));
        return idx.text.trim() ? idx : null;
      };
    function proponi(che, nome, azione) {
      proposta++;
      ovunque.replaceChildren(
        ...(che
          ? [
              h(
                'div',
                {
                  class: 'rc-ovunque',
                  style: {
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px 12px',
                    maxWidth: '100%',
                    padding: '8px 8px 8px 14px',
                    border: '1px solid var(--line)',
                    borderRadius: '12px',
                    background: 'var(--surface)',
                    boxShadow: 'var(--shadow-lg)',
                    pointerEvents: 'auto',
                    overflowWrap: 'anywhere',
                  },
                },
                h('span', { class: 'small', style: { flex: '0 1 auto' } }, che),
                h(
                  'span',
                  { style: { display: 'flex', gap: '4px' } },
                  h('button', { type: 'button', class: 'btn', onclick: azione }, nome),
                  iconBtn('x', 'Chiudi', () => proponi(null)),
                ),
              ),
            ]
          : []),
      );
    }
    // cambia le zone di più pagine in una volta; le pagine cambiate si guardano (di nuovo)
    function cambia(detto, fa) {
      const prima = new Map(),
        qui = voci[n],
        tocca = (f, i) => {
          const k = `${file.indexOf(f)}|${i}`;
          if (!prima.has(k)) prima.set(k, { f, i, l: [...f.oscurato.aree[i]], via: [...viaDi(f, i)] });
          f.oscurato.daFare = true;
        },
        voceDi = ({ f, i }) => voci.find(v => v.f === f && v.i === i);
      fa(tocca);
      for (const x of prima.values()) {
        const v = voceDi(x);
        if (!v) voci.push({ f: x.f, i: x.i, con: 1 });
        else if (v !== qui) v.vista = false;
        for (const w of voci) if (w.f === x.f) w.con ||= 1;
      }
      const inFila = () => {
        voci.sort((a, b) => file.indexOf(a.f) - file.indexOf(b.f) || a.i - b.i);
        n = voci.indexOf(qui);
        mostra(true);
      };
      inFila();
      proponi(detto, 'Annulla', () => {
        for (const { f, i, l, via } of prima.values()) {
          f.oscurato.aree[i] = l;
          f.oscurato.tolte.set(i, new Set(via));
        }
        inFila();
        proponi(null);
      });
    }
    // coperta qui: si copre anche dove si legge ancora
    async function copriOvunque(frasi) {
      proponi(null);
      const giro = proposta,
        RK = await kit,
        l = [...new Set(frasi.map(RK.pulita))].filter(t => RK.keyOf(t).length >= 3);
      if (!l.length || l.length > 3) return;
      const { punti, nonLette } = await altrove(file, RK, testo, l);
      if (giro !== proposta || !foglio.isConnected || !punti.length) return;
      const quali = l.map(t => `«${corta(t)}»`).join(' e '),
        dove = new Set(punti.map(x => x.f)).size,
        si = l.length > 1 ? 'si leggono' : 'si legge';
      proponi(
        `${quali} ${si} ancora in ${plural(punti.length, 'punto', 'punti')}${file.length > 1 ? ` di ${dove === 1 ? 'un file' : `${dove} file`}` : ''}.` +
          (nonLette ? ` ${nonLette === 1 ? 'Una pagina scansionata non è stata letta' : `${nonLette} pagine scansionate non sono state lette`}.` : ''),
        'Copri ovunque',
        () =>
          cambia(`${quali}: ${punti.length === 1 ? 'coperto anche l’altro punto' : `coperti altri ${punti.length} punti`}.`, tocca => {
            for (const { f, i, t, q } of punti) {
              tocca(f, i);
              const { aree } = f.oscurato,
                via = viaDi(f, i);
              // una zona tolta prima torna com'era
              for (const b of [...via]) if (q.some(x => RK.coperto(x, [b]))) (via.delete(b), aree[i].push(b));
              if (!q.every(x => RK.coperto(x, aree[i])))
                for (const [j, x] of RK.joinBoxes(q).entries()) aree[i].push({ id: nuovoId(aree), color: 'auto', ...x, t: j ? undefined : t });
            }
          }),
      );
    }
    // lasciata qui: si lascia anche dove è ancora coperta
    async function lasciaOvunque(t) {
      proponi(null);
      const giro = proposta,
        { keyOf } = await kit,
        k = keyOf(t),
        punti = file.flatMap(f => f.oscurato.aree.flatMap((l, i) => l.filter(b => b.t && keyOf(b.t) === k).map(b => ({ f, i, b }))));
      if (giro !== proposta || k.length < 3 || !punti.length) return;
      proponi(`«${corta(t)}» è coperto in ${punti.length === 1 ? 'un altro punto' : `altri ${punti.length} punti`}.`, 'Lascia ovunque', () =>
        cambia(`«${corta(t)}»: resta leggibile in ${punti.length === 1 ? 'un altro punto' : `altri ${punti.length} punti`}.`, tocca => {
          for (const { f, i, b } of punti) {
            tocca(f, i);
            const { aree } = f.oscurato,
              l = aree[i],
              // un dato su due righe ha più riquadri: la scritta sta sul primo
              da = l.indexOf(b),
              n = l.slice(da + 1).findIndex(x => x.t || x.manual || x.cat !== b.cat),
              suoi = new Set(l.slice(da, n < 0 ? undefined : da + 1 + n));
            aree[i] = l.filter(x => !suoi.has(x));
            suoi.forEach(x => viaDi(f, i).add(x));
          }
        }),
      );
    }
    async function mostra(fermo) {
      const { f, i, con } = voci[n],
        g = ++giro,
        { aree } = f.oscurato,
        stesse = voci.filter(v => v.f === f),
        altre = aree.length - stesse.length;
      pulsanti();
      che.textContent = con
        ? `Le zone colorate spariscono dal PDF: tocca quelle da lasciare.${altre ? ` ${altre === 1 ? 'Un’altra pagina non ha' : `Altre ${altre} pagine non hanno`} dati trovati.` : ''}`
        : 'In questo file non ho trovato niente da oscurare: se vedi un dato, aggiungi una zona.';
      avviso.hidden = !f.oscurato.avviso || stesse[0].i !== i;
      avviso.textContent = f.oscurato.avviso;
      const d = await apri(f),
        p = await d.getPage(i + 1),
        vp = p.getViewport({ scale: 1 }),
        // sul telefono la pagina è più larga del riquadro: i dati si devono leggere, e si scorre in tutti e due i versi
        L = Math.max(foglio.clientWidth - 2, Math.min(560, vp.width)),
        r = await renderPageCanvas(d, i + 1, (72 * L * Math.min(2, devicePixelRatio || 1)) / vp.width);
      if (g !== giro || !foglio.isConnected) return;
      Object.assign(r.canvas.style, { display: 'block', width: L + 'px', height: 'auto' });
      const k = L / vp.width,
        // le zone tolte restano segnate, per rimetterle
        via = viaDi(f, i),
        strato = h('div', { style: { position: 'absolute', inset: 0 } }),
        pagina = h('div', { style: { position: 'relative', width: L + 'px' } }, r.canvas, strato);
      const zone = () =>
        strato.replaceChildren(
          ...[...aree[i], ...via].map(b => {
            const si = !via.has(b),
              nome = [b.cat && (PiiKit.CATS[b.cat] || b.cat), b.t && `«${corta(b.t)}»`].filter(Boolean).join(' ') || 'zona';
            return h('button', {
              type: 'button',
              class: 'rc-area',
              'aria-pressed': String(si),
              'aria-label': `${nome}: ${si ? 'sparisce' : 'resta'}`,
              title: si ? `${nome}: tocca per lasciarlo` : `${nome}: tocca per oscurarlo`,
              onclick: () => {
                if (si) {
                  aree[i] = aree[i].filter(x => x !== b);
                  via.add(b);
                } else {
                  via.delete(b);
                  aree[i].push(b);
                }
                segna();
                const quale = [...strato.children].indexOf(document.activeElement);
                zone();
                strato.children[Math.max(0, quale)]?.focus({ preventScroll: true });
                lontanaDa(b, k);
                if (b.t) (si ? lasciaOvunque(b.t) : copriOvunque([b.t])).catch(e => console.warn('altrove', e));
              },
              style: {
                position: 'absolute',
                left: b.x * k - 2 + 'px',
                top: b.y * k - 2 + 'px',
                width: b.w * k + 4 + 'px',
                height: b.h * k + 4 + 'px',
                minWidth: 0,
                minHeight: 0,
                padding: 0,
                boxSizing: 'border-box',
                border: si ? '2px solid #0E7A6E' : '2px dashed #6B7280',
                borderRadius: '4px',
                background: si ? 'rgba(14,147,132,.34)' : 'none',
                cursor: 'pointer',
              },
            });
          }),
        );
      zone();
      // una zona nuova: si trascina sulla pagina
      strato.addEventListener(
        'pointerdown',
        e => {
          if (!disegna || e.button) return;
          e.preventDefault();
          e.stopPropagation();
          const q = strato.getBoundingClientRect(),
            z1 = q.width / L || 1, // sul computer le finestre sono ingrandite (zoom): si torna alle misure del foglio
            punto = x => [Math.max(0, Math.min(q.width, x.clientX - q.left)) / z1, Math.max(0, Math.min(q.height, x.clientY - q.top)) / z1],
            [x0, y0] = punto(e),
            segno = h('div', { style: { position: 'absolute', border: '2px dashed #0E7A6E', background: 'rgba(14,147,132,.2)', pointerEvents: 'none' } });
          let z = null;
          strato.append(segno);
          strato.setPointerCapture(e.pointerId);
          const muovi = x => {
            const [x1, y1] = punto(x);
            z = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
            Object.assign(segno.style, { left: z.x + 'px', top: z.y + 'px', width: z.w + 'px', height: z.h + 'px' });
          };
          const basta = x => {
            for (const t of ['pointerup', 'pointercancel']) strato.removeEventListener(t, basta);
            strato.removeEventListener('pointermove', muovi);
            segno.remove();
            if (x.type === 'pointerup' && z?.w > 4 && z.h > 4) {
              const b = { id: nuovoId(aree), color: 'auto', manual: true, x: z.x / k, y: z.y / k, w: z.w / k, h: z.h / k };
              aree[i].push(b);
              segna();
              modo(false);
              lontanaDa(b, k);
              // le parole che ci stanno sotto
              Promise.all([kit, testo(f, i)])
                .then(([RK, idx]) => idx && copriOvunque(RK.frasiSotto(RK.wordsOf(idx), b)))
                .catch(e => console.warn('altrove', e));
            }
            zone();
          };
          strato.addEventListener('pointermove', muovi);
          for (const t of ['pointerup', 'pointercancel']) strato.addEventListener(t, basta);
        },
        true,
      );
      const { scrollTop, scrollLeft } = foglio;
      foglio.replaceChildren(pagina);
      if (fermo) return Object.assign(foglio, { scrollTop, scrollLeft });
      const [x, y] = ['x', 'y'].map(c => Math.min(...aree[i].map(b => b[c])) * k);
      foglio.scrollTop = aree[i].length ? Math.max(0, y - foglio.clientHeight / 3) : 0;
      foglio.scrollLeft = aree[i].length ? Math.max(0, x - 40) : 0;
    }
    mostra().catch(e => Errors.show(e));
  });
}
