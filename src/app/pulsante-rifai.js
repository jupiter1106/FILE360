import { carica, iconBtn, modal } from './avvio.js';
import { h, ic } from './fondamenta.js';
import { TOOLS } from './strumenti-elenco.js';
import { fissaLavoro, lavoriSalvati, rimettiLavoro, togliLavoro } from './ultimi-lavori.js';

/* ---------- «Rifai: Word, in inglese» ----------
   L'ultimo lavoro si rifà con un tocco, accanto al documento (spazio-lavoro/ultimo.js) o al file aperto nel visore
   (apri-visore/pagina.js); la freccia apre l'elenco, dove si sceglie che cosa propone. Il nome completo e il lavoro arrivano
   con i comandi (comandi/ultimi.js): fino ad allora si legge solo lo strumento, nello stesso posto.
   primo(): il lavoro da proporre adesso; adatto(id): lo strumento lavora su questo file; files(id): i file da dargli, se non
   è il documento aperto; tutti: sono più d'uno */
export function pulsanteRifai({ primo, adatto, files = () => null, tutti = false }) {
  const comandi = carica('Comandi').then(m => m.Comandi);
  const rifai = l => comandi.then(C => C.rifaiLavoro(l, files(l.id)));
  const gruppo = h('div', { class: 'sl-rifai', role: 'group', 'aria-label': 'I tuoi lavori' });
  const disegna = () => {
    const l = primo();
    gruppo.hidden = !l;
    if (!l) return;
    const testo = h('span', {}, breve(l));
    comandi.then(C => (testo.textContent = C.nomeLavoro(l))).catch(() => {});
    gruppo.replaceChildren(
      h(
        'button',
        {
          type: 'button',
          class: 'btn sm',
          title: `Rifà questo lavoro ${tutti ? 'su tutti questi file' : 'sul file aperto'}, con le stesse scelte`,
          onclick: () => rifai(l),
        },
        ic(l.fissato ? 'fissa' : TOOLS[l.id].icon, 16),
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, h('b', {}, tutti ? 'Rifai su tutti: ' : 'Rifai: '), testo),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn sm',
          style: { flex: 'none', paddingInline: '8px' },
          'aria-haspopup': 'dialog',
          'aria-label': 'Scegli cosa propone «Rifai»',
          title: 'Scegli cosa propone «Rifai»',
          onclick: () =>
            scegliLavori({
              adatto,
              rifai,
              finito() {
                disegna();
                gruppo.lastElementChild.focus();
              },
            }),
        },
        ic('chevron', 16),
      ),
    );
  };
  disegna();
  return gruppo;
}
const breve = l => TOOLS[l.id].short || TOOLS[l.id].title;

/* l'elenco dei lavori fatti: se ne rifà un altro, si fissa quello di sempre, si toglie quello che non serve */
export async function scegliLavori({ adatto, rifai, finito = () => {} }) {
  const { Comandi } = await carica('Comandi');
  const elenco = h('ul', { class: 'sl-lavori', style: { flexDirection: 'column', alignItems: 'stretch' } });
  let tolti = []; // [lavoro, posto]: restano in vista, da rimettere, finché la finestra è aperta
  const m = modal(
    [
      h(
        'div',
        { class: 'row', style: { justifyContent: 'space-between' } },
        h('h3', {}, 'I tuoi lavori'),
        iconBtn('x', 'Chiudi', () => m.close()),
      ),
      h('p', { class: 'muted small' }, '«Rifai» propone il primo adatto al file aperto. Quello che fissi resta davanti anche dopo averne fatti altri.'),
      elenco,
    ],
    { width: 480, onClose: finito },
  );
  // dopo un tocco l'elenco si ridisegna: il fuoco resta sul pulsante che ha preso il posto di quello toccato
  const poi = (fai, l, quale) => () => {
    fai();
    disegna();
    elenco.querySelector(`[data-l="${CSS.escape(chi(l))}"] .${quale}`)?.focus();
  };
  const chi = l => l.id + JSON.stringify(l.scelte);
  function riga(l, tolto) {
    const nome = Comandi.nomeLavoro(l),
      va = adatto(l.id);
    if (tolto)
      return h(
        'li',
        { dataset: { l: chi(l) } },
        h('span', { class: 'muted' }, h('s', {}, nome)),
        h('button', { type: 'button', class: 'btn sm ghost a', 'aria-label': 'Rimetti ' + nome, onclick: poi(() => rimetti(l), l, 'x') }, 'Rimetti'),
      );
    const fa = [
      ic(TOOLS[l.id].icon, 16),
      h('span', {}, nome, va ? null : h('small', { class: 'muted', style: { display: 'block' } }, 'Per altri tipi di file')),
    ];
    return h(
      'li',
      { dataset: { l: chi(l) } },
      va ? h('button', { type: 'button', class: 'btn sm', title: 'Rifai adesso', onclick: () => (m.close(), rifai(l)) }, fa) : h('span', {}, fa),
      h(
        'button',
        {
          type: 'button',
          class: 'btn sm f ' + (l.fissato ? '' : 'ghost'),
          style: l.fissato ? { background: 'var(--sel-soft)' } : null,
          'aria-pressed': String(!!l.fissato),
          'aria-label': 'Fissa ' + nome,
          onclick: poi(() => fissaLavoro(l, !l.fissato), l, 'f'),
        },
        ic('fissa', 15),
        h('span', {}, l.fissato ? 'Fissato' : 'Fissa'),
      ),
      iconBtn(
        'trash',
        'Togli ' + nome,
        poi(() => togli(l), l, 'a'),
        'icon-btn x',
      ),
    );
  }
  function togli(l) {
    tolti.push([l, lavoriSalvati().findIndex(x => chi(x) === chi(l))]);
    togliLavoro(l);
  }
  function rimetti(l) {
    const t = tolti.find(([x]) => x === l);
    tolti = tolti.filter(x => x !== t);
    rimettiLavoro(...t);
  }
  function disegna() {
    const righe = lavoriSalvati().map(l => riga(l));
    for (const [l, posto] of [...tolti].reverse()) righe.splice(posto, 0, riga(l, true));
    elenco.replaceChildren(...righe);
  }
  disegna();
}
