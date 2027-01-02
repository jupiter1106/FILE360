import { FAMIGLIE } from './dati.js';
import { nomiDeiFile } from './nomi.js';
import { passiCon, primaDiPartire } from './parole.js';
import { checkbox, iconBtn, modal, plural } from '../avvio.js';
import { h, ic } from '../fondamenta.js';
import { Ricette } from '../ricette-cloud-attivita.js';
/* Ricette › la cartella tenuta d'occhio (veglia.js): con quale ricetta si lavora ogni documento. Una sola per tutti, oppure una per tipo
   («Fatture e bollette → Archivia»); gli altri hanno la loro o aspettano che la persona scelga. Il tipo lo dice dati.js. */
const ASPETTA = 'Aspettano me';
export const tipoDetto = id => FAMIGLIE.find(f => f[0] === id)?.[1] || '';
// le ricette che possono lavorare da sole: [{ r, guarda: c'è Oscura, nomi }]
async function daSole() {
  const l = [];
  for (const r of (await Ricette.corpo()).list())
    try {
      const { passi, fuori, nomi } = await passiCon(r, []);
      if (passi.length && !fuori.length) l.push({ r, nomi, guarda: passi.some(p => p.oscura) });
    } catch {} // (le sue scelte non sono più in questo browser)
  return l;
}
// una scelta fra più cose: [valore, testo]
const scelta = (detto, l, v, cambia) => {
  const s = h(
    'select',
    { class: 'input', 'aria-label': detto, style: { minWidth: 0, flex: '1 1 150px' }, onchange: () => cambia(s.value) },
    l.map(([id, t]) => h('option', { value: id }, t)),
  );
  s.value = v;
  return s;
};

/* la finestra prima di cominciare. s: come sono adesso le regole, se si cambiano; gia, foto: quanti PDF e quante immagini ci sono già
   → null: lasciato perdere; { regole: [[tipo, id della ricetta]] o null, altri: id o '', foto, anche, risposte: { id: risposte } } */
export async function chiediRegole(r, dir, { s = null, gia = 0, foto: immagini = 0 } = {}) {
  const tutte = await daSole(),
    mie = tutte.map(x => [x.r.id, x.r.name]),
    di = id => tutte.find(x => x.r.id === id);
  let perTipo = !!s?.regole,
    regole = s?.regole?.map(x => [...x]) || [
      ['fattura', r.id],
      ['contratto', (tutte.find(x => x.r.id !== r.id) || { r }).r.id],
    ],
    altri = s?.altri || '',
    foto = s?.foto ?? true,
    anche = false;
  return new Promise(res => {
    let fatto = null;
    const box = h('div', { style: { display: 'grid', gap: '8px' } }),
      detto = h('p', { style: { margin: '8px 0 12px' } }),
      esempio = h('p', { class: 'muted small rc-veglia-es', style: { margin: '12px 0', overflowWrap: 'anywhere' } }),
      errore = h('p', { class: 'err-text', role: 'alert', style: { margin: 0 } }),
      riga = (...x) => h('div', { class: 'rc-regola', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' } }, ...x),
      freccia = () => h('span', { class: 'muted small', 'aria-hidden': 'true' }, 'con'),
      modi = h(
        'div',
        { class: 'seg rc-veglia-modo', role: 'group', 'aria-label': 'Quale ricetta', style: { marginBottom: '12px' } },
        [
          [false, 'Una ricetta per tutti'],
          [true, 'Secondo il tipo'],
        ].map(([v, t]) => h('button', { type: 'button', onclick: () => ((perTipo = v), disegna()) }, t)),
      );
    async function disegna(dove) {
      [...modi.children].forEach((b, i) => {
        b.classList.toggle('on', perTipo === !!i);
        b.setAttribute('aria-pressed', String(perTipo === !!i));
      });
      errore.textContent = '';
      const usate = perTipo ? [...regole.map(x => x[1]), altri].filter(Boolean) : [r.id],
        guarda = usate.some(id => di(id)?.guarda);
      detto.textContent = perTipo
        ? 'Finché file360 è aperto, di ogni file nuovo si legge che documento è, e si lavora con la ricetta del suo tipo. Il risultato si salva lì accanto.'
        : guarda
          ? `Finché file360 è aperto, ogni PDF nuovo in questa cartella aspetta il tuo controllo per «${r.name}»: quando dici di sì si oscura e si salva lì accanto.`
          : `Finché file360 è aperto, ogni PDF nuovo in questa cartella viene lavorato con «${r.name}» e salvato lì accanto.`;
      box.hidden = !perTipo;
      box.style.display = perTipo ? 'grid' : 'none';
      if (perTipo) {
        const presi = regole.map(x => x[0]),
          liberi = FAMIGLIE.filter(f => !presi.includes(f[0]));
        box.replaceChildren(
          ...regole.map((x, i) =>
            riga(
              scelta(
                `Tipo di documento ${i + 1}`,
                FAMIGLIE.filter(f => f[0] === x[0] || !presi.includes(f[0])).map(f => [f[0], f[1]]),
                x[0],
                v => ((x[0] = v), disegna([i, 0])),
              ),
              freccia(),
              scelta(`Ricetta per ${tipoDetto(x[0])}`, mie, x[1], v => ((x[1] = v), disegna([i, 1]))),
              iconBtn('x', `Togli ${tipoDetto(x[0])}`, () => (regole.splice(i, 1), disegna([Math.max(0, i - 1), 0]))),
            ),
          ),
          liberi.length
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm rc-regola-piu',
                  style: { justifySelf: 'start' },
                  onclick: () => (regole.push([liberi[0][0], r.id]), disegna([regole.length - 1, 0])),
                },
                ic('plus', 15),
                'Un altro tipo',
              )
            : '',
          riga(
            h('span', { style: { flex: '1 1 150px' } }, 'Gli altri documenti'),
            scelta('Gli altri documenti', [['', ASPETTA], ...mie], altri, v => ((altri = v), disegna([regole.length, 0]))),
          ),
          guarda ? h('p', { class: 'muted small', style: { margin: 0 } }, 'Le ricette con Oscura aspettano comunque il tuo controllo.') : '',
        );
        // dopo una scelta il cursore resta lì
        if (dove) box.querySelectorAll('.rc-regola')[dove[0]]?.querySelectorAll('select')[dove[1]]?.focus();
      }
      const con = di(perTipo ? regole[0]?.[1] : r.id);
      const [come] = con ? await nomiDeiFile([{ base: 'Documento', fatti: [1] }], con.nomi, { ricetta: con.r.name, prova: true }) : [];
      esempio.textContent = `Gli originali non si toccano.${come ? ` «Documento.pdf» diventa per esempio «${come.nome}».` : ''}`;
    }
    const m = modal(
      [
        h('h3', { style: { overflowWrap: 'anywhere', marginBottom: '12px' } }, `Tengo d’occhio «${dir.name}»`),
        modi,
        detto,
        box,
        esempio,
        h(
          'div',
          { style: { display: 'grid', gap: '10px' } },
          checkbox('Anche foto e scansioni (JPG, PNG, HEIC)', foto, x => (foto = x), 'Diventano un PDF diritto e con il testo cercabile; la foto resta'),
          gia + immagini && !s
            ? checkbox(
                gia + immagini === 1 ? 'Anche il file che c’è già' : `Anche i ${gia + immagini} file che ci sono già`,
                false,
                x => (anche = x),
                immagini && gia ? `${plural(gia, 'PDF', 'PDF')} e ${plural(immagini, 'foto', 'foto')}` : undefined,
              )
            : null,
        ),
        errore,
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '16px' } },
          h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Annulla'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn primary rc-veglia-go',
              onclick: () => {
                if (perTipo && !regole.length && !altri) return (errore.textContent = 'Scegli la ricetta per almeno un tipo di documento.');
                fatto = { regole: perTipo ? regole : null, altri: perTipo ? altri : '', foto, anche };
                m.close();
              },
            },
            s ? 'Salva' : 'Comincia',
          ),
        ),
      ],
      { width: 560, onClose: () => res(fatto) },
    );
    disegna();
  }).then(async x => {
    if (!x) return null;
    // le parole che le ricette chiedono: una volta sola, valgono per tutti i file
    x.risposte = {};
    for (const id of new Set(x.regole ? [...x.regole.map(y => y[1]), x.altri].filter(Boolean) : [r.id])) {
      const gia = s && (id === r.id ? s.risposte : s.altre?.[id]);
      const a = gia
        ? { risposte: gia }
        : await primaDiPartire(di(id)?.r || r, { vai: s ? 'Salva' : 'Comincia', nota: 'Vale per tutti i file della cartella, finché non fermi la ricetta.' });
      if (!a) return null;
      x.risposte[id] = a.risposte;
    }
    return x;
  });
}

/* i file di cui non si sa la ricetta: la sceglie la persona. l: [{ nome, tipo }] → null, o { nome: id della ricetta, o '' per lasciarlo stare } */
export async function chiediQuale(l) {
  const mie = (await daSole()).map(x => [x.r.id, x.r.name]);
  return new Promise(res => {
    const scelte = Object.fromEntries(l.map(x => [x.nome, mie[0]?.[0] || ''])),
      campi = new Map();
    let fatto = null;
    const m = modal(
      [
        h('h3', {}, 'Con quale ricetta?'),
        h(
          'p',
          { class: 'muted small', style: { margin: '4px 0 14px' } },
          l.length === 1 ? 'Di questo file non so quale ricetta usare.' : 'Di questi file non so quale ricetta usare.',
        ),
        l.length > 2
          ? h(
              'div',
              { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '12px' } },
              h('span', { style: { flex: '1 1 160px', fontWeight: 600 } }, 'Per tutti'),
              scelta('La stessa ricetta per tutti', [...mie, ['', 'Lascialo stare']], mie[0]?.[0] || '', v => {
                for (const [nome, el] of campi) scelte[nome] = el.value = v;
              }),
            )
          : null,
        h(
          'div',
          { style: { display: 'grid', gap: '10px', maxHeight: '46vh', overflow: 'auto' } },
          l.map(({ nome, tipo }) => {
            const el = scelta(`Ricetta per ${nome}`, [...mie, ['', 'Lascialo stare']], scelte[nome], v => (scelte[nome] = v));
            campi.set(nome, el);
            return h(
              'div',
              { class: 'rc-quale', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' } },
              h(
                'span',
                { style: { flex: '1 1 160px', minWidth: 0, display: 'grid', overflowWrap: 'anywhere' } },
                nome,
                h('span', { class: 'muted small' }, tipo ? `Sembra: ${tipo}` : 'Tipo non riconosciuto'),
              ),
              el,
            );
          }),
        ),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'flex-end', gap: '8px', marginTop: '16px' } },
          h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Più tardi'),
          h('button', { type: 'button', class: 'btn primary rc-quale-go', onclick: () => ((fatto = scelte), m.close()) }, 'Vai'),
        ),
      ],
      { width: 560, onClose: () => res(fatto) },
    );
  });
}
