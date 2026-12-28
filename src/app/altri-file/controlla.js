import { iconBtn, modal, renderPageCanvas } from '../avvio.js';
import { Errors } from '../errori.js';
import { h, ic } from '../fondamenta.js';
import { pdfDocument } from '../librerie.js';
import { PiiKit } from '../pii.js';
/* Stessi passaggi su altri file › le pagine oscurate, da guardare prima di scaricare: su un altro documento i dati possono stare
   altrove. Si vede la pagina con i dati ancora leggibili e, colorate, le zone che spariscono: un tocco ne toglie o ne rimette una,
   «Aggiungi una zona» ne disegna una nuova. I file cambiati si oscurano di nuovo (passi.js, correggi).
   file: quelli appena oscurati. true: guardati tutti; false: si è lasciato perdere */
export async function controlla(file) {
  // le pagine con delle zone; se in un file non c'è niente, tutte: magari i dati ci sono e non li ho riconosciuti
  const voci = file.flatMap(f => {
    const { aree } = f.oscurato,
      con = aree.flatMap((l, i) => (l.length ? [i] : []));
    return (con.length ? con : aree.map((_, i) => i)).map(i => ({ f, i, con: con.length }));
  });
  for (;;) {
    if (await finestra(file, voci)) return true;
    // chiusa per sbaglio: il lavoro fatto non si perde
    if (await lascia()) return false;
  }
}
const lascia = () =>
  new Promise(res => {
    let via = false;
    const m = modal(
      [
        h('h3', {}, 'Lasci perdere questi PDF?'),
        h('p', {}, 'Non li hai ancora scaricati: per riaverli dovresti rifare i passaggi.'),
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

function finestra(file, voci) {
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
          h('h3', {}, 'Ricontrolla prima di scaricare'),
          dove,
          che,
          avviso,
          foglio,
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
    const avanti = () => {
      voci[n].vista = true;
      n + 1 < voci.length ? vai(n + 1) : fine();
    };
    const vai = k => {
      if (k < 0 || k >= voci.length) return;
      n = k;
      modo(false);
      mostra();
    };
    function modo(si) {
      disegna = si;
      nuova.setAttribute('aria-pressed', String(si));
      nuova.classList.toggle('on', si);
      nuova.lastChild.textContent = si ? 'Trascina sulla pagina' : 'Aggiungi una zona';
      const p = foglio.firstChild;
      if (p?.style) Object.assign(p.style, { touchAction: si ? 'none' : '', cursor: si ? 'crosshair' : '' });
    }
    const segna = () => {
      const { f, i } = voci[n];
      (f.oscurato.corretto ||= new Set()).add(i);
    };
    async function mostra() {
      const { f, i, con } = voci[n],
        g = ++giro,
        { aree } = f.oscurato,
        stesse = voci.filter(v => v.f === f),
        altre = aree.length - stesse.length;
      dove.textContent = `${f.nome} · pagina ${i + 1}` + (voci.length > 1 ? ` (${n + 1} di ${voci.length})` : '');
      che.textContent = con
        ? `Le zone colorate spariscono dal PDF: tocca quelle da lasciare.${altre ? ` ${altre === 1 ? 'Un’altra pagina non ha' : `Altre ${altre} pagine non hanno`} dati trovati.` : ''}`
        : 'In questo file non ho trovato niente da oscurare: se vedi un dato, aggiungi una zona.';
      avviso.hidden = !f.oscurato.avviso || stesse[0].i !== i;
      avviso.textContent = f.oscurato.avviso;
      indietro.disabled = !n;
      tutte.hidden = voci.length - n < 2;
      bene.lastChild.textContent = 'Va bene' + (n + 1 < voci.length && innerWidth > 640 ? ', la prossima' : '');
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
        tolte = (f.oscurato.tolte ||= new Map()),
        via = tolte.get(i) || tolte.set(i, new Set()).get(i),
        strato = h('div', { style: { position: 'absolute', inset: 0 } }),
        pagina = h('div', { style: { position: 'relative', width: L + 'px' } }, r.canvas, strato);
      const zone = () =>
        strato.replaceChildren(
          ...[...aree[i], ...via].map(b => {
            const si = !via.has(b),
              nome = b.cat ? PiiKit.CATS[b.cat] || b.cat : b.t || 'zona';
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
            punto = x => [Math.max(0, Math.min(q.width, x.clientX - q.left)), Math.max(0, Math.min(q.height, x.clientY - q.top))],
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
              const id = Math.max(0, ...aree.flat().map(b => b.id || 0)) + 1;
              aree[i].push({ id, color: 'auto', manual: true, x: z.x / k, y: z.y / k, w: z.w / k, h: z.h / k });
              segna();
              modo(false);
            }
            zone();
          };
          strato.addEventListener('pointermove', muovi);
          for (const t of ['pointerup', 'pointercancel']) strato.addEventListener(t, basta);
        },
        true,
      );
      foglio.replaceChildren(pagina);
      const [x, y] = ['x', 'y'].map(c => Math.min(...aree[i].map(b => b[c])) * k);
      foglio.scrollTop = aree[i].length ? Math.max(0, y - foglio.clientHeight / 3) : 0;
      foglio.scrollLeft = aree[i].length ? Math.max(0, x - 40) : 0;
    }
    mostra().catch(e => Errors.show(e));
  });
}
