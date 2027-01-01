import { sec, workspace } from './app/attrezzi-pdf.js';
import { modal, plural, showResult, toast } from './app/avvio.js';
import { Errors } from './app/errori.js';
import { aggiungiStile, h, ic } from './app/fondamenta.js';
import { Busy, withBusy } from './app/lavori.js';
import { FlowPdf } from './office/tag-pdf.js';
import { RilevaAI } from './rilevaai.js';
import STILE_DEL_MODULO from './stile/moduli/rilevaai-ui.css';
aggiungiStile(STILE_DEL_MODULO, 'rilevaai-ui');
/* Rileva AI: interfaccia dello strumento */
/* ---------- lo strumento ---------- */
export async function startRilevaAI(stage, files = []) {
  const R = RilevaAI;
  const docs = [];
  let cur = 0,
    refs = [],
    pasteMeta = null;
  const LIVELLO = d =>
    d.prove.some(p => p.forza === 'certa')
      ? 'certa'
      : d.prove.some(p => p.forza === 'forte')
        ? d.prove.some(p => p.forza === 'forte' && p.tipo !== 'nascosto')
          ? 'forte'
          : 'nascosto'
        : d.stile?.ai
          ? 'stile'
          : d.stile?.parte
            ? 'parte'
            : d.prove.some(p => p.tipo === 'programma')
              ? 'programma'
              : d.prove.length
                ? 'indizio'
                : d.stile?.vicino
                  ? 'incerto'
                  : 'nessuna';
  const analizza = d => {
    d.prove = R.prove(d.text, d);
    d.stile = R.stile(d.text);
    d.conf = refs.length ? R.confronta(d.text, refs) : [];
    return d;
  };
  const MIS = () => R.modello()?.misure || {}; // letto al momento: il modello può arrivare dopo l'avvio dello strumento
  // più file: ognuno si confronta anche con gli altri (passaggi in comune tra compiti)
  const incrocia = () => {
    if (docs.length < 2) return [];
    const out = [];
    for (let i = 0; i < docs.length; i++) {
      const altri = docs.map((d, j) => ({ nome: d.name, text: d.text, j })).filter(x => x.j !== i);
      R.confronta(docs[i].text, altri).forEach((c, k) => {
        if (c.parole >= 16) out.push({ i, j: altri[k].j, quota: c.quota, parole: c.parole });
      });
    }
    return out.sort((a, b) => b.quota - a.quota);
  };
  if (files.length) {
    await withBusy('Lettura dei file…', async () => {
      for (const [k, f] of files.entries()) {
        Busy.set?.(k / files.length, `File ${k + 1} di ${files.length}`);
        try {
          docs.push(analizza(await R.leggiFile(f)));
        } catch (e) {
          docs.push({
            name: f.name,
            text: '',
            props: {},
            fonts: [],
            commentAuthors: [],
            prove: [],
            conf: [],
            errore: Errors?.explain?.(e)?.text || 'Il file non si legge',
          });
        }
      }
    });
  }
  const paste = !files.length;
  if (paste) docs.push(analizza({ name: 'Testo incollato', kind: 'testo', text: '', props: {}, fonts: [], commentAuthors: [] }));

  /* testo con i segni */
  const KIND = {
    chat: 'Residuo di chat',
    markdown: 'Markdown',
    invisibile: 'Carattere invisibile',
    omoglifo: 'Lettere di altri alfabeti',
    comune: 'Passaggio in comune',
  };
  const incrociati = i =>
    docs.length < 2
      ? []
      : R.confronta(
          docs[i].text,
          docs.map((x, j) => ({ nome: x.name, text: x.text, j })).filter(x => x.j !== i),
        ).filter(c => c.parole >= 8);
  // passaggi dello stile (finestre di ~180 parole sopra la soglia) come sfondo, con i segni delle prove dentro
  function testoEl(d, extra = []) {
    const t = d.text,
      M = R.segni(t, [...(d.conf || []), ...extra]);
    const piece = (a, b) => {
      const out = [];
      let at = a;
      for (const m0 of M) {
        const m = { ...m0, a: Math.max(m0.a, a), b: Math.min(m0.b, b) };
        if (m.b <= m.a || m.a < at) continue;
        if (m.a > at) out.push(t.slice(at, m.a));
        const s = t.slice(m.a, m.b);
        out.push(
          h(
            'mark',
            { class: 'ra-m ra-' + m.kind, title: KIND[m.kind] + (m.ref ? ` · ${m.ref}` : '') },
            m.kind === 'invisibile'
              ? `⟨${[...s]
                  .map(c => 'U+' + c.codePointAt(0).toString(16).toUpperCase())
                  .slice(0, 3)
                  .join(' ')}${[...s].length > 3 ? '…' : ''}⟩`
              : s,
          ),
        );
        at = m.b;
      }
      if (at < b) out.push(t.slice(at, b));
      return out;
    };
    const P = (d.stile?.passaggi || []).filter(p => p.ai),
      out = [];
    let at = 0;
    for (const p of P) {
      if (p.a > at) out.push(...piece(at, p.a));
      out.push(h('span', { class: 'ra-pass', title: 'Passaggio con lo stile tipico di Claude (modello statistico)' }, piece(p.a, p.b)));
      at = p.b;
    }
    if (at < t.length) out.push(...piece(at, t.length));
    return h(
      'div',
      { class: 'ra-text', tabindex: '0', role: 'region', 'aria-label': 'Testo analizzato' },
      out.length ? out : h('span', { class: 'muted' }, 'Nessun testo.'),
    );
  }
  const VERD = {
    certa: [
      'bad',
      'alert',
      'Prove certe di un assistente AI',
      'Il file stesso nomina un assistente AI: nei metadati, nell’autore di un commento o nel carattere della sua chat.',
    ],
    nascosto: [
      'warn',
      'alert',
      'Testo nascosto nel documento',
      'Ci sono caratteri invisibili che nascondono un messaggio: leggilo qui sotto. Non dice chi ha scritto il resto.',
    ],
    forte: ['warn', 'alert', 'Tracce di copia da una chat AI', 'Nel testo restano elementi tipici delle risposte di un assistente.'],
    stile: [
      'warn',
      'alert',
      'Stile molto simile a quello di Claude',
      'Il modello statistico riconosce nel testo il modo di scrivere di Claude. È una valutazione, non una prova: usala ' +
        'per decidere cosa verificare, per esempio chiedendo all’autore di spiegare il testo.',
    ],
    parte: [
      'warn',
      'alert',
      'Alcuni passaggi scritti come scrive Claude',
      'Il testo nel suo insieme resta sotto la soglia, ma i passaggi evidenziati hanno lo stile di Claude con un punteggio molto alto. Possono essere parti incollate da un assistente: verificale.',
    ],
    incerto: [
      'note',
      'info',
      'Nessuna prova; stile non decisivo',
      'Il punteggio dello stile è nella fascia in cui cadono anche 5 testi umani su 100 (per esempio prosa letteraria o giornalistica molto curata): non indica un assistente AI.',
    ],
    programma: [
      'note',
      'info',
      'File creato da un programma: non è una prova',
      'Non viene da Word, PowerPoint o Excel. Lo fanno gli assistenti AI, ma anche gestionali, siti e moduli automatici: guarda lo stile del testo e chiedi da dove arriva il file.',
    ],
    indizio: ['note', 'info', 'Solo indizi deboli', 'Ci sono elementi insoliti, ma da soli non indicano un assistente AI.'],
    nessuna: [
      'ok',
      'check',
      'Nessuna prova trovata',
      'Né prove nei file né stile da assistente AI. Un testo riscritto a mano con parole proprie può comunque sfuggire.',
    ],
  };
  function esitoEl(d) {
    if (d.errore) return h('div', { class: 'ra-verd bad' }, h('b', {}, 'Il file non si legge'), h('div', {}, d.errore));
    if (paste && !d.text.trim())
      return h('div', { class: 'ra-verd note' }, h('b', {}, 'Incolla o scrivi un testo'), h('div', {}, 'Il controllo parte da solo mentre scrivi.'));
    // niente testo e niente prove nel file: non c'è niente da giudicare, e l'esito non deve sembrare un via libera
    if (!paste && !/\p{L}/u.test(d.text) && !(d.prove || []).length)
      return h(
        'div',
        { class: 'ra-verd note', role: 'status' },
        h('div', { class: 'ra-vh' }, ic('info', 18), h('b', {}, 'Nessun testo da valutare')),
        h(
          'div',
          {},
          d.nota ||
            'Il file non contiene parole: lo stile non si può valutare. Nei controlli sul file (metadati, programmi usati, caratteri) non ci sono prove di un assistente AI.',
        ),
      );
    const L = LIVELLO(d),
      [cls, icon, t, sub] = VERD[L];
    return h('div', { class: 'ra-verd ' + cls, role: 'status' }, h('div', { class: 'ra-vh' }, ic(icon, 18), h('b', {}, t)), h('div', {}, sub));
  }
  function proveEl(d) {
    if (!d.prove.length) return null;
    const ord = { certa: 0, forte: 1, indizio: 2 };
    return h(
      'div',
      { class: 'ra-list' },
      d.prove
        .slice()
        .sort((a, b) => ord[a.forza] - ord[b.forza])
        .map(p =>
          h(
            'div',
            { class: 'ra-item' },
            h(
              'div',
              { class: 'ra-ih' },
              h('span', { class: 'ra-chip ' + p.forza }, p.forza === 'certa' ? 'prova certa' : p.forza === 'forte' ? 'prova forte' : 'indizio'),
              h('b', {}, p.titolo),
            ),
            h('div', { class: 'ra-id' }, p.dettaglio),
            p.esempi?.length
              ? h(
                  'ul',
                  { class: 'ra-ex' },
                  p.esempi.map(x => h('li', {}, '«' + x + '»')),
                )
              : null,
          ),
        ),
    );
  }
  const pct = x => `${Math.round(x * 100)}%`;
  function stileEl(d) {
    const S = d.stile;
    if (!S || d.errore || (paste && !d.text.trim())) return null;
    if (S.breve)
      return h(
        'div',
        { class: 'ra-item' },
        h('div', { class: 'ra-ih' }, h('span', { class: 'ra-chip' }, 'stile'), h('b', {}, 'Testo troppo breve per lo stile')),
        h('div', { class: 'ra-id' }, `Servono almeno ${S.min} parole (ora ${S.parole}). Le prove nei file e nel testo si controllano comunque.`),
      );
    const pos = Math.max(0, Math.min(1, (S.score - S.soglia + 4) / 8)),
      n = S.passaggi.length,
      nai = S.passaggi.filter(p => p.ai).length;
    return h(
      'div',
      { class: 'ra-item' },
      h(
        'div',
        { class: 'ra-ih' },
        h('span', { class: 'ra-chip ' + (S.ai || S.parte ? 'forte' : S.vicino ? '' : 'ok') }, 'stile'),
        h(
          'b',
          {},
          S.ai
            ? 'Scritto come scrive Claude'
            : S.parte
              ? 'Passaggi scritti come scrive Claude'
              : S.vicino
                ? 'Sotto la soglia, fascia incerta'
                : 'Non scritto come scrive Claude',
        ),
      ),
      h(
        'div',
        { class: 'ra-gauge', role: 'img', 'aria-label': `Punteggio di stile ${S.score.toFixed(1)}, soglia ${S.soglia.toFixed(1)}` },
        h('i', { style: `left:${(pos * 100).toFixed(1)}%` }),
        h('u', { style: 'left:50%' }),
      ),
      h('div', { class: 'ra-gl' }, h('span', {}, 'persona'), h('span', {}, 'soglia'), h('span', {}, 'Claude')),
      h(
        'div',
        { class: 'ra-id' },
        (S.quota >= 0.99
          ? 'Punteggio più alto di quello di oltre il 99% dei testi umani di taratura.'
          : `Punteggio più alto di quello del ${pct(S.quota)} dei testi umani di taratura.`) +
          (n > 1 ? ` Passaggi con lo stile di Claude: ${nai} su ${n} (evidenziati nel testo).` : ''),
      ),
      MIS().claude
        ? h(
            'div',
            { class: 'ra-id ra-nota' },
            `Nelle prove su testi mai visti: riconosciuti ${pct(MIS().claude)} dei testi di Claude (Haiku ${pct(MIS().haiku)}, Sonnet ${pct(MIS().sonnet)}, Opus ${pct(MIS().opus)}); ` +
              `falsi allarmi al massimo ${MIS().fp_max_txt} in ogni gruppo di testi umani.`,
          )
        : null,
    );
  }
  function metaEl(d) {
    const rows = Object.entries(d.props || {}).filter(([, v]) => v);
    if (!rows.length && !d.fonts?.length && !d.commentAuthors?.length) return null;
    return h(
      'details',
      { class: 'adv' },
      h('summary', {}, 'Metadati del file'),
      rows.length
        ? h(
            'table',
            { class: 'ra-meta' },
            rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, String(v).slice(0, 160)))),
          )
        : null,
      d.fonts?.length ? h('div', { class: 'ra-id' }, h('b', {}, 'Caratteri: '), d.fonts.slice(0, 30).join(', ')) : null,
      d.commentAuthors?.length ? h('div', { class: 'ra-id' }, h('b', {}, 'Autori di commenti e revisioni: '), d.commentAuthors.join(', ')) : null,
    );
  }
  function confEl(d) {
    const box = h('div', { class: 'ra-conf' });
    for (const c of [...(d.conf || []), ...(docs.length > 1 ? incrociati(docs.indexOf(d)) : [])])
      box.append(
        h(
          'div',
          { class: 'ra-cr' },
          h('span', {}, c.nome),
          h('b', { class: c.quota >= 0.15 ? 'ra-hi' : '' }, `${Math.round(c.quota * 100)}% in comune`),
          h('span', { class: 'muted small' }, plural(c.tratti.length, 'passaggio', 'passaggi')),
        ),
      );
    return box;
  }
  /* confronto: testi incollati o file */
  function aggiungiTesto() {
    const ta = h('textarea', {
        class: 'input',
        rows: 10,
        placeholder: 'Incolla qui il testo da confrontare (per esempio la risposta di Claude alla stessa consegna)',
        'aria-label': 'Testo da confrontare',
      }),
      nome = h('input', { class: 'input', value: `Testo di confronto ${refs.length + 1}`, 'aria-label': 'Nome del testo' });
    const m = modal(
      h(
        'div',
        { class: 'ra-dlg' },
        h('h3', {}, 'Aggiungi un testo di confronto'),
        nome,
        ta,
        h(
          'div',
          { class: 'ra-dacts' },
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                if (ta.value.trim()) {
                  refs.push({ nome: nome.value.trim() || 'Testo', text: ta.value });
                  docs.forEach(analizza);
                  m.close();
                  draw();
                }
              },
            },
            'Confronta',
          ),
          h('button', { class: 'btn', onclick: () => m.close() }, 'Annulla'),
        ),
      ),
      { width: 640 },
    );
    setTimeout(() => ta.focus(), 50);
  }
  function aggiungiFile() {
    const inp = h('input', {
      type: 'file',
      multiple: true,
      hidden: true,
      accept: ACCEPT,
      onchange: async () => {
        const fs = [...inp.files];
        inp.remove();
        await withBusy('Lettura dei testi di confronto…', async () => {
          for (const f of fs) {
            try {
              const x = await R.leggiFile(f);
              refs.push({ nome: f.name, text: x.text });
            } catch {
              toast(`«${f.name}» non si legge`, 'error');
            }
          }
        });
        docs.forEach(analizza);
        draw();
      },
    });
    document.body.append(inp);
    inp.click();
  }
  /* rapporto in PDF */
  async function rapporto() {
    await withBusy('Preparazione del rapporto…', async () => {
      const B = [],
        P = (t, o = {}) => ({ type: 'p', runs: [{ t, ...(o.r || {}) }], size: 10, fam: 'sans', after: 4, lh: 1.3, ...o });
      B.push(
        {
          type: 'p',
          role: 'H1',
          runs: [{ t: 'Rapporto di verifica: testo scritto con un assistente AI?', b: true, size: 15 }],
          size: 15,
          fam: 'sans',
          after: 4,
        },
        P(`Data: ${new Date().toLocaleDateString('it-IT')} · ${plural(docs.length, 'documento esaminato', 'documenti esaminati')}`, {
          r: { color: '#555555' },
          after: 12,
        }),
      );
      for (const d of docs) {
        const L = LIVELLO(d),
          [, , t, sub] = VERD[L];
        B.push(
          { type: 'p', role: 'H2', runs: [{ t: d.name, b: true }], size: 12, fam: 'sans', before: 8, after: 2, keepNext: true },
          P(`Esito: ${d.errore ? 'il file non si legge' : t}. ${d.errore ? '' : sub}`, { r: { b: L === 'certa' || L === 'forte' } }),
        );
        for (const p of d.prove)
          B.push(
            P(`• [${p.forza}] ${p.titolo}: ${p.dettaglio}${p.esempi?.length ? ' Esempi: ' + p.esempi.map(x => '«' + x + '»').join('; ') : ''}`, { left: 10 }),
          );
        const S = d.stile;
        if (S && !d.errore)
          B.push(
            P(
              S.breve
                ? `• Stile: testo troppo breve (${S.parole} parole, ne servono ${S.min}).`
                : `• Stile: ${S.ai ? 'scritto come scrive Claude' : S.parte ? 'alcuni passaggi scritti come scrive Claude' : S.vicino ? 'sotto la soglia, fascia incerta, nessuna segnalazione' : 'non scritto come scrive Claude'} (punteggio ${S.score.toFixed(2)}, soglia ${S.soglia.toFixed(2)}; più alto del ${pct(S.quota)} ` +
                    `dei testi umani di taratura; passaggi sopra la soglia: ${S.passaggi.filter(p => p.ai).length} su ${S.passaggi.length}).`,
              { left: 10 },
            ),
          );
        for (const c of d.conf || [])
          B.push(
            P(
              `• Confronto con «${c.nome}»: ${Math.round(c.quota * 100)}% delle parole in passaggi identici di almeno 8 parole (${plural(c.tratti.length, 'passaggio', 'passaggi')}).`,
              { left: 10 },
            ),
          );
      }
      const X = incrocia();
      if (X.length) {
        B.push({ type: 'p', role: 'H2', runs: [{ t: 'Passaggi in comune tra i file', b: true }], size: 12, fam: 'sans', before: 10, after: 2 });
        X.slice(0, 40).forEach(x => B.push(P(`• «${docs[x.i].name}» e «${docs[x.j].name}»: ${Math.round(x.quota * 100)}% (${x.parole} parole)`, { left: 10 })));
      }
      B.push(
        { type: 'space', h: 10 },
        P(
          `Metodo. Prove certe: il file nomina un assistente AI, nei metadati, nell’autore di un commento o nel carattere della sua ` +
            `chat. Prove forti: residui di una conversazione con un assistente, formattazione Markdown non interpretata, testo nascosto. ` +
            `Indizi: il programma che ha creato il file, usato dagli assistenti AI ma anche da gestionali e siti. Stile: modello statistico locale (sequenze di ` +
            `lettere e di parole) addestrato su testi di Claude (Haiku, Sonnet, Opus, anche scritti su richiesta «per non sembrare ` +
            `AI») e su testi scritti da persone prima degli assistenti AI; soglia scelta per non superare ${MIS().fp_max_txt || '1%'} ` +
            `di falsi allarmi in ogni gruppo di testi umani misurato${MIS().claude ? `; sui testi di prova mai visti ha riconosciuto il ${pct(MIS().claude)} dei testi di Claude` : ''}. ` +
            `Lo stile è una valutazione statistica, non una prova.`,
          { r: { i: true, color: '#555555' }, size: 9 },
        ),
      );
      const out = await FlowPdf.make({
        size: FlowPdf.SIZES.a4,
        margins: { t: 56, r: 56, b: 56, l: 56 },
        blocks: B,
        title: 'Rapporto di verifica AI',
        lang: 'it-IT',
        brand: false,
      });
      showResult([{ name: 'Rapporto verifica AI.pdf', bytes: out.bytes, type: 'application/pdf', info: plural(docs.length, 'documento', 'documenti') }], {
        title: 'Rapporto pronto',
      });
    });
  }
  const ACCEPT = '.docx,.docm,.dotx,.pptx,.pptm,.xlsx,.xlsm,.odt,.odp,.ods,.pdf,.txt,.md,.html,.htm,.rtf,.csv';

  /* impaginazione */
  const main = h('div', { class: 'ws-main ra-main' }),
    side = h('div', { class: 'ra-side' });
  let ta = null;
  function draw() {
    const d = docs[cur],
      X = incrocia();
    const tb = h(
      'div',
      { class: 'toolbar' },
      h('div', { class: 'tb-title' }, paste ? 'Testo da verificare' : docs.length > 1 ? `${plural(docs.length, 'file', 'file')} · ${d.name}` : d.name),
    );
    const tabella =
      docs.length > 1
        ? h(
            'table',
            { class: 'ra-tab' },
            h('thead', {}, h('tr', {}, h('th', {}, 'File'), h('th', {}, 'Esito'), h('th', {}, 'Stile'), h('th', {}, 'In comune con un altro file'))),
            h(
              'tbody',
              {},
              docs.map((x, i) => {
                const L = LIVELLO(x),
                  mx = X.filter(y => y.i === i)[0];
                return h(
                  'tr',
                  {
                    class: i === cur ? 'on' : '',
                    tabindex: '0',
                    onclick: () => {
                      cur = i;
                      draw();
                    },
                    onkeydown: e => {
                      if (e.key === 'Enter') {
                        cur = i;
                        draw();
                      }
                    },
                  },
                  h('td', {}, x.name),
                  h(
                    'td',
                    {},
                    h(
                      'span',
                      { class: 'ra-chip ' + (x.errore ? 'certa' : { nessuna: 'ok', stile: 'forte', nascosto: 'forte', programma: 'indizio' }[L] || L) },
                      x.errore ? 'non leggibile' : VERD[L][2],
                    ),
                  ),
                  h(
                    'td',
                    {},
                    !x.stile || x.errore
                      ? '—'
                      : x.stile.breve
                        ? 'troppo breve'
                        : x.stile.ai
                          ? 'come Claude'
                          : x.stile.parte
                            ? 'passaggi come Claude'
                            : x.stile.vicino
                              ? 'non decisivo'
                              : 'da persona',
                  ),
                  h('td', {}, mx ? `${Math.round(mx.quota * 100)}% con «${docs[mx.j].name}»` : '—'),
                );
              }),
            ),
          )
        : null;
    if (paste) {
      if (!ta) {
        ta = h('textarea', {
          class: 'input ra-ta',
          rows: 12,
          placeholder: 'Incolla o scrivi qui il testo da verificare. Incollando da Word o da una pagina web si controllano anche i caratteri tipografici.',
          'aria-label': 'Testo da verificare',
          oninput: () => {
            d.text = ta.value;
            clearTimeout(ta._t);
            ta._t = setTimeout(() => {
              analizza(d);
              draw();
            }, 250);
          },
          onpaste: e => {
            const html = e.clipboardData?.getData('text/html');
            if (html) {
              pasteMeta = R.datiIncolla(html);
              d.fonts = pasteMeta.fonts;
              d.props = pasteMeta.props;
            }
          },
        });
      }
      main.replaceChildren(
        ...[
          tb,
          ta,
          d.text.trim() && (d.prove.length || d.conf.length || d.stile?.passaggi?.some(p => p.ai))
            ? h('div', { class: 'ra-sec' }, h('div', { class: 'ra-st' }, 'Dove sono le tracce'), testoEl(d))
            : null,
        ].filter(Boolean),
      );
    } else main.replaceChildren(...[tb, tabella, d.nota ? h('div', { class: 'hint' }, d.nota) : null, testoEl(d, incrociati(cur))].filter(Boolean));
    side.replaceChildren(
      ...[
        sec('Esito', esitoEl(d), stileEl(d), proveEl(d)),
        metaEl(d),
        sec(
          'Confronta con altri testi',
          h(
            'div',
            { class: 'muted small' },
            'Passaggi identici di almeno 8 parole con le risposte di Claude alla stessa consegna, con una fonte o con altri compiti.',
          ),
          confEl(d),
          h(
            'div',
            { class: 'ra-acts' },
            h('button', { class: 'btn sm', onclick: aggiungiTesto }, ic('plus', 15), 'Incolla un testo'),
            h('button', { class: 'btn sm', onclick: aggiungiFile }, ic('upload', 15), 'Aggiungi file'),
            refs.length
              ? h(
                  'button',
                  {
                    class: 'btn sm ghost',
                    onclick: () => {
                      refs = [];
                      docs.forEach(analizza);
                      draw();
                    },
                  },
                  'Togli i confronti',
                )
              : null,
          ),
        ),
        h(
          'details',
          { class: 'adv' },
          h('summary', {}, 'Come funziona l’analisi dello stile'),
          h(
            'p',
            { class: 'small' },
            'Un modello statistico, calcolato su questo dispositivo, confronta le sequenze di lettere e di parole del ' +
              'testo con quelle di centinaia di testi scritti da Claude (Haiku, Sonnet e Opus, anche su richieste come «scrivilo in ' +
              'modo che non sembri fatto con l’AI») e di decine di migliaia di testi scritti da persone prima che esistessero gli ' +
              'assistenti AI: siti web, giornali, enciclopedie, temi e appunti di studenti.',
          ),
          h(
            'p',
            { class: 'small' },
            `La soglia è scelta per segnalare per errore al massimo ${MIS().fp_max_txt || 'un testo umano su cento'} in ` +
              `ogni gruppo di testi umani, anche quelli scritti meglio (articoli di giornale).` +
              (MIS().claude ? ` Su testi di prova mai visti dal modello ha riconosciuto il ${pct(MIS().claude)} dei testi di Claude.` : '') +
              ' Un testo riscritto a mano con parole proprie può sfuggire; un testo segnalato va verificato, non sanzionato sulla sola base del punteggio.',
          ),
        ),
      ].filter(Boolean),
    );
  }
  const ws = workspace(
    stage,
    main,
    [side],
    [
      h('button', { class: 'btn primary big btn-run', onclick: rapporto }, ic('download', 18), 'Scarica il rapporto'),
      h('div', { class: 'muted small ra-foot' }, 'Tutto avviene su questo dispositivo: i testi non vengono inviati a nessuno.'),
    ],
  );
  ws.classList.add('ra-ws');
  draw();
  if (paste) setTimeout(() => ta?.focus(), 50);
}
