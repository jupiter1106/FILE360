import { OPEN_MODALS, carica, toast, toastActions } from '../avvio.js';
import { Flow, docAttivo, listeners } from '../documento-attivo.js';
import { h, ic } from '../fondamenta.js';
import { onLeave } from '../navigazione.js';
/* Spazio di lavoro, la pila dei passaggi: una riga sottile sotto il documento con quello che gli si è fatto, in ordine.
   Un clic su un passaggio ci torna e mostra che cosa ha cambiato (l'occhio, su quello in uso), la matita lo cambia, la × lo
   toglie anche se è in mezzo (passaggi.js). Compare dal primo passaggio. Sul computer sta sotto; su tablet e telefono sta
   sopra il documento, scorre di lato, e sul telefono «Annulla» e «Ripeti» sono fermi alla sua sinistra.
   Qui arrivano anche le conferme («v3 · Numerazione aggiunta», con Scarica e Stampa): sopra il documento lo coprivano. */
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

/* ---------- la conferma dopo un passaggio ---------- */
let avviso = null, // { testo, azioni, icona, v, fine }: resta anche se intanto la vista si ridisegna
  viva = null; // la riga a schermo
/* azioni: [{ t, f, icona, gia, sotto }]; gia: sul telefono c'è già un pulsante uguale nella riga; sotto: solo nell'avviso in basso.
   Senza azioni la dice solo a chi usa un lettore di schermo: gli altri vedono il passaggio acceso. Se la riga non si vede
   (una finestra aperta, un file che non è un PDF) la conferma torna in basso, come tutti gli avvisi. */
export function annuncia(testo, azioni = [], ms = 8000, icona = 'check') {
  // ritoccando una ricetta il PDF è di prova: niente da scaricare, e il posto serve a «Metti nella ricetta»
  if (docAttivo.S?.ricetta) azioni = [];
  if (!viva?.el.getClientRects().length || OPEN_MODALS.size)
    return azioni.length
      ? toastActions(
          testo,
          azioni.map(a => [a.t, a.f]),
          ms,
          icona,
        )
      : toast(testo);
  avviso = { testo, azioni: azioni.filter(a => !a.sotto), icona, v: Flow.current(), fine: Date.now() + ms };
  viva.nota();
}

// storia: { annulla, ripeti }; guarda(v): mostra che cosa ha cambiato quel passaggio
export function pila(vaiA, guarda, storia) {
  // Annulla e Ripeti (telefono), i passaggi che scorrono, la conferma, «Tutti i passaggi»
  const fermi = h('span', { class: 'sl-pila-storia', style: { display: 'none', flex: 'none', padding: '0 4px' } }),
    lista = h('div', {
      class: 'sl-pila-lista',
      style: { position: 'relative', display: 'flex', flex: '1 1 0', minWidth: 0, alignItems: 'center', gap: '4px', overflowX: 'auto', scrollbarWidth: 'none' },
      onscroll: () => bordi(),
      // solo col Tab: col mouse la riga si sposterebbe sotto il puntatore a metà clic
      onfocusin: e => e.target.matches(':focus-visible') && e.target.closest('.sl-passo')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    }),
    conferma = h('div', { class: 'sl-pila-nota', role: 'status', style: { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 } }),
    tutti = h(
      'button',
      { type: 'button', class: 'linkish small', style: { flex: 'none', whiteSpace: 'nowrap' }, onclick: () => Flow.showHistory() },
      'Tutti i passaggi',
    ),
    altri = h(
      'button',
      {
        type: 'button',
        class: 'linkish small',
        title: 'Gli stessi passaggi, con le stesse scelte, su altri PDF',
        style: { flex: 'none', whiteSpace: 'nowrap' },
        onclick: () => carica('altriFile').then(m => m.altriFile()),
      },
      'Rifai su altri PDF',
    ),
    // si sta ritoccando una ricetta (altri-file/ritocca.js): da qui si torna a lei
    torna = si => () => carica('ritorno').then(m => m.ritorno(si)),
    diRicetta = h('span', { class: 'sl-pila-ric', style: { display: 'none', flex: 'none', alignItems: 'center', gap: '6px' } }),
    el = h(
      'div',
      {
        class: 'sl-pila',
        role: 'group',
        'aria-label': 'Passaggi del documento',
        style: { position: 'relative', display: 'none', alignItems: 'center', gap: '8px', padding: '5px 12px', background: 'var(--surface)' },
      },
      fermi,
      lista,
      conferma,
      tutti,
      altri,
      diRicetta,
    );
  /* un passaggio tagliato dal bordo sfuma, e i suoi pulsanti a metà non si vedono: si scorre, o ci si arriva col Tab */
  const bordi = () => {
    const r = lista.getBoundingClientRect();
    if (!r.width) return;
    const prima = lista.scrollLeft > 2,
      dopo = lista.scrollLeft < lista.scrollWidth - lista.clientWidth - 2;
    lista.style.maskImage =
      prima || dopo ? `linear-gradient(90deg,${prima ? 'transparent,#000 22px' : '#000'},${dopo ? '#000 calc(100% - 22px),transparent' : '#000'})` : '';
    for (const b of lista.querySelectorAll('.icon-btn')) {
      const q = b.getBoundingClientRect(),
        meta = q.right > r.left && q.left < r.right && (q.left < r.left - 1 || q.right > r.right + 1);
      b.style.visibility = meta ? 'hidden' : '';
    }
  };
  let sparisce = 0;
  const nota = () => {
    const S = docAttivo.S,
      tel = stretto.matches,
      a = avviso && S && avviso.v === Flow.current() && avviso.fine > Date.now() ? avviso : null;
    clearTimeout(sparisce);
    if (!a) avviso = null;
    const piena = !!a?.azioni.length,
      // due pulsanti su un telefono: il testo sta su una riga sua, sennò se ne leggono tre lettere
      sopra = tel && a?.azioni.filter(x => !x.gia).length > 1;
    // sul telefono la conferma prende il posto dei passaggi per qualche secondo; sul computer quello di «Tutti i passaggi»
    lista.style.display = piena && tel ? 'none' : 'flex';
    tutti.style.display = piena && !tel ? 'none' : '';
    // fra i due c'è poco posto: resta nell'elenco dei passaggi
    altri.style.display = (piena && !tel) || (!tel && innerWidth < 1200) ? 'none' : '';
    Object.assign(conferma.style, {
      flex: piena ? (tel ? '1 1 0' : '0 1 auto') : 'none',
      maxWidth: piena && !tel ? '64%' : '',
      flexWrap: sopra ? 'wrap' : '',
      justifyContent: sopra ? 'flex-end' : '',
      // senza azioni: solo per i lettori di schermo
      ...(piena ? { position: '', width: '', height: '', overflow: '' } : { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden' }),
    });
    conferma.replaceChildren(
      ...(a
        ? [
            piena
              ? h('span', { 'aria-hidden': 'true', style: { display: 'grid', flex: 'none', color: 'var(--ok-ink, var(--accent))' } }, ic(a.icona, 16, 2.4))
              : null,
            h(
              'span',
              {
                class: 'sl-pila-testo',
                title: a.testo,
                style: {
                  flex: sopra ? '1 1 calc(100% - 22px)' : tel ? '1 1 0' : '0 1 auto',
                  minWidth: 0,
                  font: '600 13px/17px var(--font)',
                  overflow: 'hidden',
                  display: '-webkit-box',
                  WebkitBoxOrient: 'vertical',
                  WebkitLineClamp: sopra ? 3 : 2,
                },
              },
              a.testo,
            ),
            ...a.azioni
              .filter(x => !(tel && x.gia))
              .map(x => {
                const f = () => ((avviso = null), nota(), x.f());
                return tel && x.icona
                  ? bottone(x.icona, x.t, f, null, 44)
                  : h(
                      'button',
                      { type: 'button', class: 'btn sm', style: { flex: 'none', minHeight: largo.matches ? '30px' : '36px', padding: '0 12px' }, onclick: f },
                      x.t,
                    );
              }),
          ].filter(Boolean)
        : []),
    );
    if (a)
      sparisce = setTimeout(function via() {
        // chi ci sta sopra o ci è arrivato col Tab la tiene
        if (conferma.matches(':hover,:focus-within')) return (sparisce = setTimeout(via, 1000));
        if (avviso === a) avviso = null;
        nota();
      }, a.fine - Date.now());
    if (!piena || !tel) requestAnimationFrame(alCentro);
  };
  const alCentro = () => {
    const q = lista.querySelector('[data-qui]');
    // al centro; se non ci sta, dal suo inizio
    if (q && lista.scrollWidth > lista.clientWidth) lista.scrollLeft = q.offsetLeft - Math.max(4, (lista.clientWidth - q.offsetWidth) / 2);
    bordi();
  };
  let visto = '';
  const disegna = () => {
    const S = docAttivo.S;
    if (!S) return el.remove();
    const l = Flow.pila(),
      qui = Flow.current(),
      n = l.indexOf(qui),
      cambio = S.rifare?.di;
    const firma =
      l.map(v => `${S.versions.indexOf(v)}${v.label}${Flow.siCambia(v)}${v.controlla || ''}`).join('|') +
      `#${n}#${cambio?.label}#${!!S.ricetta}#${largo.matches}${stretto.matches}`;
    if (firma === visto) return;
    visto = firma;
    const si = l.length > 1 || !!S.ricetta,
      tel = stretto.matches;
    Object.assign(el.style, {
      display: si ? 'flex' : 'none',
      gridRow: largo.matches ? 5 : 3,
      padding: tel ? '4px 8px 4px 0' : '5px 12px',
      minHeight: tel ? '53px' : largo.matches ? '43px' : '55px',
      gap: tel ? '4px' : '8px',
      boxSizing: 'border-box',
      [largo.matches ? 'borderTop' : 'borderBottom']: '1px solid var(--line)',
      [largo.matches ? 'borderBottom' : 'borderTop']: '0',
    });
    el.closest('.tool')?.toggleAttribute('data-pila', si);
    fermi.style.display = tel && !S.ricetta ? 'flex' : 'none';
    fermi.replaceChildren(
      ...(si && tel
        ? [bottone('undo', 'Annulla', storia.annulla, null, 44), n < l.length - 1 ? bottone('redo', 'Ripeti', storia.ripeti, null, 44) : null].filter(Boolean)
        : []),
    );
    if (!si) return lista.replaceChildren();
    lista.replaceChildren(
      ...l
        .flatMap((v, i) => {
          const on = cambio ? v === cambio : v === qui,
            dopo = i > n && !on,
            // chi ci passa sopra di solito poi clicca: intanto si guarda che cosa ha cambiato
            prepara = () => i && v.bytes.length < 3e6 && passaggi().then(P => P.cosaCambia(v));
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
                  onpointerenter: v === qui ? null : prepara,
                },
                cambio === v ? `Cambi: ${v.label}` : v.label,
              ),
              v.controlla && !cambio
                ? bottone('alert', `Ricontrolla le pagine oscurate di nuovo: ${v.controlla.join(', ')}`, () => passaggi().then(P => P.guardaOscurate(v)))
                : null,
              i && v === qui && !cambio ? bottone('eye', `Vedi che cosa ha cambiato «${v.label}»`, () => guarda(v), prepara) : null,
              i && Flow.siCambia(v) && cambio !== v ? bottone('edit', `Cambia «${v.label}»`, () => passaggi().then(P => P.cambia(v))) : null,
              i
                ? cambio === v
                  ? S.ricetta
                    ? null
                    : bottone('undo', 'Lascia com’era', () => passaggi().then(P => P.lascia()))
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
    );
    (tel ? lista : el).append(tutti, altri);
    if (S.ricetta) for (const x of [tutti, altri]) x.remove();
    diRicetta.style.display = S.ricetta ? 'flex' : 'none';
    diRicetta.replaceChildren(
      tel ? bottone('x', 'Lascia com’era', torna(false), null, 44) : h('button', { type: 'button', class: 'btn sm', onclick: torna(false) }, 'Lascia com’era'),
      h('button', { type: 'button', class: 'btn sm primary', onclick: torna(true) }, 'Metti nella ricetta'),
    );
    el.append(diRicetta);
    nota();
  };
  viva = { el, nota };
  disegna();
  listeners.add(disegna);
  for (const q of [largo, stretto]) q.addEventListener('change', disegna);
  const misura = new ResizeObserver(bordi);
  misura.observe(lista);
  onLeave(() => {
    listeners.delete(disegna);
    misura.disconnect();
    clearTimeout(sparisce);
    for (const q of [largo, stretto]) q.removeEventListener('change', disegna);
  });
  return el;
}
