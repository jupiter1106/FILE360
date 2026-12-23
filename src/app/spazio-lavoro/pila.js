import { Stato, carica } from '../avvio.js';
import { Flow, docAttivo, listeners } from '../documento-attivo.js';
import { h, ic } from '../fondamenta.js';
import { onLeave } from '../navigazione.js';
/* Spazio di lavoro, la pila dei passaggi: una riga sottile sotto il documento con quello che gli si è fatto, in ordine.
   Un clic su un passaggio ci torna, la matita lo cambia, la × lo toglie anche se è in mezzo (passaggi.js). Compare dal primo
   passaggio; sotto i 980 px non c'è, lì si passa da «Passaggi del documento» nel menu «⋯». */
export const passaggi = () => carica('Passaggi').then(m => m.Passaggi);
const bottone = (icona, t, f) =>
  h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      title: t,
      'aria-label': t,
      style: { width: '24px', height: '24px', minWidth: '24px', minHeight: '24px', borderRadius: '6px' },
      onclick: f,
    },
    ic(icona, 13),
  );

export function pila(vaiA) {
  const el = h('div', {
    class: 'sl-pila',
    role: 'group',
    'aria-label': 'Passaggi del documento',
    style: {
      gridRow: 5,
      display: 'none',
      alignItems: 'center',
      gap: '4px',
      padding: '5px 12px',
      borderTop: '1px solid var(--line)',
      background: 'var(--surface)',
      overflowX: 'auto',
      scrollbarWidth: 'thin',
    },
  });
  const largo = matchMedia('(min-width: 981px)');
  let visto = '';
  const disegna = () => {
    const S = docAttivo.S;
    if (!S) return el.remove();
    const l = Flow.pila(),
      qui = Flow.current(),
      n = l.indexOf(qui),
      cambio = S.rifare?.di;
    const firma = l.map(v => `${S.versions.indexOf(v)}${v.label}${!!(v.passo || v.stato)}`).join('|') + `#${n}#${cambio?.label}#${largo.matches}`;
    if (firma === visto) return;
    visto = firma;
    const si = largo.matches && l.length > 1;
    el.style.display = si ? 'flex' : 'none';
    if (!si) return el.replaceChildren();
    el.replaceChildren(
      ...l
        .flatMap((v, i) => {
          const on = cambio ? v === cambio : v === qui,
            dopo = i > n && !on;
          return [
            i ? h('span', { class: 'muted', 'aria-hidden': 'true', style: { display: 'grid', flex: 'none', opacity: 0.6 } }, ic('right', 12)) : null,
            h(
              'div',
              {
                class: 'sl-passo',
                dataset: { n: i, ...(on ? { qui: '' } : {}), ...(dopo ? { dopo: '' } : {}) },
                style: {
                  display: 'flex',
                  flex: 'none',
                  alignItems: 'center',
                  borderRadius: '8px',
                  paddingRight: i ? '3px' : 0,
                  border: `1px solid ${on ? 'var(--accent)' : 'var(--line)'}`,
                  background: on ? 'color-mix(in oklch, var(--accent) 10%, var(--surface))' : 'none',
                  opacity: dopo ? 0.62 : 1,
                },
              },
              h(
                'button',
                {
                  type: 'button',
                  'aria-current': on ? 'step' : null,
                  title: v === qui ? 'Sei qui' : dopo ? 'Ripeti fino a questo passaggio' : i ? 'Torna a questo passaggio' : 'Torna all’originale',
                  style: {
                    border: 0,
                    background: 'none',
                    color: 'var(--ink)',
                    font: `${on ? 650 : 500} 13px/18px var(--font)`,
                    padding: '4px 6px 4px 9px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  },
                  onclick: () => v !== qui && vaiA(v),
                },
                cambio === v ? `Cambi: ${v.label}` : v.label,
              ),
              i && (v.passo || v.stato) && cambio !== v ? bottone('edit', `Cambia «${v.label}»`, () => passaggi().then(P => P.cambia(v))) : null,
              i
                ? cambio === v
                  ? bottone('undo', 'Lascia com’era', () => passaggi().then(P => P.lascia()))
                  : bottone('x', `Togli «${v.label}»`, () => passaggi().then(P => P.togli(v)))
                : null,
            ),
          ];
        })
        .filter(Boolean),
      h('span', { style: { flex: 1 } }),
      h(
        'button',
        { type: 'button', class: 'linkish small', style: { flex: 'none', whiteSpace: 'nowrap' }, onclick: () => Flow.showHistory() },
        'Tutti i passaggi',
      ),
    );
    const g = Stato.gen;
    requestAnimationFrame(() => {
      const q = el.querySelector('[data-qui]');
      if (g === Stato.gen && q && el.scrollWidth > el.clientWidth) el.scrollLeft = q.offsetLeft - el.clientWidth / 2;
    });
  };
  disegna();
  listeners.add(disegna);
  largo.addEventListener('change', disegna);
  onLeave(() => {
    listeners.delete(disegna);
    largo.removeEventListener('change', disegna);
  });
  return el;
}
