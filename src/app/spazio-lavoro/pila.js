import { Stato, carica } from '../avvio.js';
import { Flow, docAttivo, listeners } from '../documento-attivo.js';
import { h, ic } from '../fondamenta.js';
import { onLeave } from '../navigazione.js';
/* Spazio di lavoro, la pila dei passaggi: una riga sottile sotto il documento con quello che gli si è fatto, in ordine.
   Un clic su un passaggio ci torna e mostra che cosa ha cambiato (l'occhio, su quello in uso), la matita lo cambia, la × lo
   toglie anche se è in mezzo (passaggi.js). Compare dal primo passaggio. Sul computer sta sotto; su tablet e telefono sta
   sopra il documento, scorre di lato, e sul telefono «Annulla» e «Ripeti» sono fermi alla sua sinistra. */
export const passaggi = () => carica('Passaggi').then(m => m.Passaggi);
const largo = matchMedia('(min-width: 981px)'),
  stretto = matchMedia('(max-width: 640px)');
const bottone = (icona, t, f, prima, lato = stretto.matches ? 36 : 24) =>
  h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      title: t,
      'aria-label': t,
      style: { width: lato + 'px', height: lato + 'px', minWidth: lato + 'px', minHeight: lato + 'px', borderRadius: '6px' },
      onclick: f,
      onpointerenter: prima,
      onfocus: prima,
    },
    ic(icona, lato > 24 ? 16 : 13),
  );

// storia: { annulla, ripeti }; guarda(v): mostra che cosa ha cambiato quel passaggio
export function pila(vaiA, guarda, storia) {
  const el = h('div', {
    class: 'sl-pila',
    role: 'group',
    'aria-label': 'Passaggi del documento',
    style: {
      position: 'relative',
      display: 'none',
      alignItems: 'center',
      gap: '4px',
      padding: '5px 12px',
      background: 'var(--surface)',
      overflowX: 'auto',
      scrollbarWidth: 'thin',
    },
  });
  let visto = '';
  const disegna = () => {
    const S = docAttivo.S;
    if (!S) return el.remove();
    const l = Flow.pila(),
      qui = Flow.current(),
      n = l.indexOf(qui),
      cambio = S.rifare?.di;
    const firma =
      l.map(v => `${S.versions.indexOf(v)}${v.label}${!!(v.passo || v.stato)}`).join('|') + `#${n}#${cambio?.label}#${largo.matches}${stretto.matches}`;
    if (firma === visto) return;
    visto = firma;
    const si = l.length > 1,
      tel = stretto.matches;
    Object.assign(el.style, {
      display: si ? 'flex' : 'none',
      gridRow: largo.matches ? 5 : 3,
      padding: tel ? '4px 8px 4px 0' : '5px 12px',
      [largo.matches ? 'borderTop' : 'borderBottom']: '1px solid var(--line)',
      [largo.matches ? 'borderBottom' : 'borderTop']: '0',
    });
    el.closest('.tool')?.toggleAttribute('data-pila', si);
    if (!si) return el.replaceChildren();
    el.replaceChildren(
      ...(tel
        ? [
            h(
              'span',
              {
                class: 'sl-pila-storia',
                style: { position: 'sticky', left: 0, zIndex: 1, display: 'flex', flex: 'none', padding: '0 4px', background: 'var(--surface)' },
              },
              bottone('undo', 'Annulla', storia.annulla, null, 44),
              n < l.length - 1 ? bottone('redo', 'Ripeti', storia.ripeti, null, 44) : null,
            ),
          ]
        : []),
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
                    padding: tel ? '9px 6px 9px 10px' : '4px 6px 4px 9px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  },
                  onclick: () => (v !== qui ? vaiA(v) : i && guarda(v)),
                  onpointerenter: () => i && v !== qui && v.bytes.length < 3e6 && passaggi().then(P => P.cosaCambia(v)),
                },
                cambio === v ? `Cambi: ${v.label}` : v.label,
              ),
              i && v === qui && !cambio ? bottone('eye', `Vedi che cosa ha cambiato «${v.label}»`, () => guarda(v)) : null,
              i && (v.passo || v.stato) && cambio !== v ? bottone('edit', `Cambia «${v.label}»`, () => passaggi().then(P => P.cambia(v))) : null,
              i
                ? cambio === v
                  ? bottone('undo', 'Lascia com’era', () => passaggi().then(P => P.lascia()))
                  : bottone(
                      'x',
                      `Togli «${v.label}»`,
                      () => passaggi().then(P => P.togli(v)),
                      () => passaggi().then(P => P.anticipa(v)),
                    )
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
      if (g !== Stato.gen || !q || el.scrollWidth <= el.clientWidth) return;
      // al centro dello spazio libero (a sinistra, sul telefono, ci sono i pulsanti fermi); se non ci sta, dal suo inizio
      const fermi = el.querySelector('.sl-pila-storia')?.offsetWidth || 0,
        libero = el.clientWidth - fermi;
      el.scrollLeft = q.offsetLeft - fermi - Math.max(4, (libero - q.offsetWidth) / 2);
    });
  };
  disegna();
  listeners.add(disegna);
  for (const q of [largo, stretto]) q.addEventListener('change', disegna);
  onLeave(() => {
    listeners.delete(disegna);
    for (const q of [largo, stretto]) q.removeEventListener('change', disegna);
  });
  return el;
}
