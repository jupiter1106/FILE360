import { modal, plural, renderPageCanvas } from '../avvio.js';
import { changed } from '../documento-attivo.js';
import { h, ic } from '../fondamenta.js';
import { pdfCondiviso } from '../librerie.js';
/* Passaggi › le pagine oscurate di nuovo da sole, da guardare una a una: sotto un'area che non si è mossa il testo può essere un
   altro. Le aree sono contornate; «Correggi» riapre Oscura su quella pagina, «Va bene» passa alla prossima. Finché ce n'è,
   il passaggio lo dice nella riga sotto il documento (v.controlla: numeri di pagina). */
export async function ricontrolla(v, correggi, avviso = '') {
  const tot = v.controlla?.length;
  if (!tot) return;
  const d = await pdfCondiviso(v.bytes),
    { aree } = JSON.parse(v.stato?.state || '{}'),
    titolo = h('h3', { tabindex: -1 }),
    che = h('p', { class: 'muted small', role: 'status', style: { margin: '4px 0 10px' } }),
    foglio = h('div', {
      class: 'rc-foglio',
      tabindex: 0,
      role: 'region',
      'aria-label': 'La pagina oscurata',
      style: { overflow: 'auto', maxHeight: 'max(200px, calc(100dvh - 350px))', border: '1px solid var(--line)', borderRadius: '8px', background: 'var(--bg)' },
    }),
    bene = h('button', { type: 'button', class: 'btn primary', onclick: () => fatta() }, ic('check', 16), h('span')),
    m = modal(
      [
        titolo,
        avviso ? h('div', { class: 'hint warn', role: 'alert', style: { margin: '8px 0' } }, avviso) : null,
        che,
        foglio,
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: '12px' } },
          h(
            'button',
            {
              type: 'button',
              class: 'btn',
              onclick: () => {
                const n = v.controlla[0];
                m.close();
                correggi(n);
              },
            },
            ic('redact', 16),
            'Correggi le aree',
          ),
          bene,
        ),
      ],
      { width: 760, onClose: () => d.destroy() },
    );
  async function mostra() {
    const n = v.controlla[0],
      l = aree?.[n - 1] || [],
      ultima = v.controlla.length === 1;
    titolo.textContent = `Ricontrolla la pagina ${n}` + (tot > 1 ? ` (${tot - v.controlla.length + 1} di ${tot})` : '');
    che.textContent = l.length
      ? `Ho oscurato di nuovo ${plural(l.length, 'area', 'aree')}: guarda che copra${l.length === 1 ? '' : 'no'} ancora i dati giusti.`
      : 'Questa pagina prima non c’era e non ha aree oscurate: guarda che non ci siano dati da coprire.';
    bene.lastChild.textContent = ultima ? 'Va bene' : 'Va bene, la prossima';
    foglio.replaceChildren();
    const L = Math.max(260, foglio.clientWidth - 2),
      p = await d.getPage(n),
      vp = p.getViewport({ scale: 1 }),
      r = await renderPageCanvas(d, n, (72 * L * Math.min(2, devicePixelRatio || 1)) / vp.width);
    if (v.controlla[0] !== n || !foglio.isConnected) return;
    Object.assign(r.canvas.style, { display: 'block', width: L + 'px', height: 'auto' });
    const k = L / vp.width,
      // con la pagina girata dopo, le aree erano segnate com'era prima: restano visibili, senza contorno
      segni = v.stato?.vista?.[n - 1] ? [] : l;
    foglio.replaceChildren(
      h(
        'div',
        { style: { position: 'relative', width: L + 'px' } },
        r.canvas,
        segni.map(b =>
          h('span', {
            class: 'rc-area',
            style: {
              position: 'absolute',
              left: b.x * k - 3 + 'px',
              top: b.y * k - 3 + 'px',
              width: b.w * k + 6 + 'px',
              height: b.h * k + 6 + 'px',
              boxSizing: 'border-box',
              border: '2px solid var(--accent)',
              borderRadius: '4px',
              pointerEvents: 'none',
            },
          }),
        ),
      ),
    );
    if (segni.length) foglio.scrollTop = Math.max(0, Math.min(...segni.map(b => b.y)) * k - foglio.clientHeight / 3);
  }
  function fatta() {
    const [, ...resto] = v.controlla;
    v.controlla = resto.length ? resto : null;
    changed();
    if (!resto.length) return m.close();
    titolo.focus();
    mostra();
  }
  await mostra();
}
