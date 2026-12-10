import { FillKit } from '../app/fillkit.js';
import { h, ic } from '../app/fondamenta.js';
/* Contratti: le sezioni della colonna laterale con lo stato di ciascuna */
export function contrattoColonna(ct) {
  /* sezioni della colonna, ciascuna con lo stato (completa / dati mancanti) */
  // stato di una sezione: in grigio quello che resta da fare; in rosso solo dopo aver provato a scaricare; gli avvisi
  // compaiono quando si è lavorato nella sezione (all'apertura nessun allarme)
  const avvisi = () => ct.k.warn.filter(w => ct.showAll || ct.touchedSec.has(w.sec) || (w.path && ct.touched.has(w.path)));
  function chip(id) {
    if (id === 'tipo') return ['', ct.TIPO_UI[ct.st.tipo][1]];
    const n = ct.k.req.filter(x => x.sec === id).length,
      w = avvisi().filter(x => x.sec === id).length;
    return n ? [ct.showAll ? 'bad' : '', `${n} da completare`] : w ? ['warn', `${w} ${w === 1 ? 'avviso' : 'avvisi'}`] : ['ok', 'completa'];
  }
  function sezione(id, title, kids, sub = null) {
    const [cls, txt] = chip(id);
    const d = h(
      'details',
      {
        class: 'ct-sec',
        'data-sec': id,
        open: ct.open.has(id),
        ontoggle: () => {
          if (d.open) ct.open.add(id);
          else ct.open.delete(id);
        },
      },
      h('summary', {}, h('span', { class: 'ct-st' }, title), h('span', { class: 'ct-chip ' + cls, 'data-chip': id }, txt)),
      sub ? h('div', { class: 'ct-sub' }, sub) : null,
      h('div', { class: 'ct-body' }, kids),
    );
    return d;
  }

  function setTipo(id) {
    const x = ct.C.TIPI[id];
    ct.st.tipo = id;
    if (id === 'fondo') {
      ct.st.dep.mesi = 0;
      ct.st.dur.anni = Math.max(+ct.st.dur.anni || 0, 15);
      ct.st.can.periodo = 'annuale';
    } else if (ct.st.can.periodo === 'annuale' || ct.st.can.periodo === 'semestrale') ct.st.can.periodo = 'mensile';
    if (x.anni) ct.st.dur.anni = Math.max(+ct.st.dur.anni || 0, x.anni[0]);
    if (x.mesi) ct.st.dur.mesi = Math.min(x.mesi[1], Math.max(x.mesi[0], +ct.st.dur.mesi || x.mesi[0]));
    if (id === 'commerciale' && ct.st.can.istat > 75) ct.st.can.istat = 75;
    ct.saveLocal();
    ct.rebuild();
  }

  function guidaUI() {
    const g = ct.guida,
      chiudi = h(
        'button',
        {
          type: 'button',
          class: 'icon-btn ct-x',
          title: 'Chiudi',
          'aria-label': 'Chiudi la guida',
          onclick: () => {
            ct.guida = null;
            ct.rebuild();
          },
        },
        ic('x', 16),
      );
    const fatto = g.storia.length ? h('div', { class: 'ct-gs' }, g.storia.join(' · ')) : null;
    if (g.esito) {
      const [id, nota] = g.esito,
        x = ct.C.TIPI[id];
      return h(
        'div',
        { class: 'ct-guida', role: 'group', 'aria-label': 'Aiuto per scegliere il tipo' },
        h('div', { class: 'ct-ph' }, h('b', {}, 'Il tipo giusto'), chiudi),
        fatto,
        h('div', { class: 'ct-gr' }, ic(ct.TIPO_UI[id][0], 20), h('div', {}, h('b', {}, x.label), h('div', { class: 'ct-h' }, nota || x.desc))),
        h(
          'div',
          { class: 'ct-row' },
          h(
            'button',
            {
              type: 'button',
              class: 'btn sm primary',
              'data-ct-usa': '',
              onclick: () => {
                ct.guida = null;
                setTipo(id);
                ct.side.querySelector('[data-ct-guida]')?.focus({ preventScroll: true });
              },
            },
            ic('check', 15),
            'Usa questo tipo',
          ),
          ct.btn(
            'Ricomincia',
            () => {
              ct.guida = { nodo: 'start', storia: [] };
              ct.rebuild();
            },
            'undo',
            'btn sm ghost',
          ),
        ),
      );
    }
    const [dom, opts] = ct.GUIDA[g.nodo];
    return h(
      'div',
      { class: 'ct-guida', role: 'group', 'aria-label': 'Aiuto per scegliere il tipo' },
      h('div', { class: 'ct-ph' }, h('b', {}, dom), chiudi),
      fatto,
      h(
        'div',
        { class: 'ct-gopts' },
        opts.map(([l, to, nota]) =>
          h(
            'button',
            {
              type: 'button',
              class: 'ct-gopt',
              onclick: () => {
                g.storia.push(l);
                if (to[0] === '=') g.esito = [to.slice(1), nota];
                else g.nodo = to;
                ct.rebuild();
                ct.side.querySelector('.ct-guida button')?.focus({ preventScroll: true });
              },
            },
            l,
          ),
        ),
      ),
      g.storia.length
        ? ct.btn(
            'Indietro',
            () => {
              g.storia.pop();
              let n = 'start';
              for (const l of g.storia) n = ct.GUIDA[n][1].find(o => o[0] === l)[1];
              g.nodo = n;
              g.esito = null;
              ct.rebuild();
            },
            'back',
            'btn sm ghost',
          )
        : null,
    );
  }
  function sideKids() {
    const t = ct.T(),
      R0 = ct.r(),
      I = ct.st.imm;
    const out = [];
    // tipo
    out.push(
      sezione('tipo', 'Tipo di contratto', [
        h(
          'div',
          { class: 'ct-types', role: 'radiogroup', 'aria-label': 'Tipo di contratto' },
          Object.entries(ct.C.TIPI).map(([id, x]) =>
            h(
              'label',
              { class: 'ct-type' + (ct.st.tipo === id ? ' on' : ''), title: x.label },
              h('input', {
                type: 'radio',
                name: 'ct-tipo',
                value: id,
                checked: ct.st.tipo === id,
                'aria-describedby': ct.st.tipo === id ? 'ct-tipo-desc' : null,
                onchange: () => setTipo(id),
              }),
              ic(ct.TIPO_UI[id][0], 18),
              h('span', {}, ct.TIPO_UI[id][1]),
            ),
          ),
        ),
        h(
          'p',
          { class: 'ct-tdesc' },
          h('span', { id: 'ct-tipo-desc' }, t.desc),
          ct.guida
            ? null
            : [
                ' ',
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'linkbtn ct-gbtn',
                    'data-ct-guida': '',
                    onclick: () => {
                      ct.guida = { nodo: 'start', storia: [] };
                      ct.rebuild();
                      ct.side.querySelector('.ct-guida button.ct-gopt')?.focus({ preventScroll: true });
                    },
                  },
                  'Non sai quale scegliere? Ti aiuto io',
                ),
              ],
        ),
        ct.guida ? guidaUI() : null,
      ]),
    );
    // parti
    const parti = (sec, key, ruolo, ruoloP) =>
      sezione(
        sec,
        ruolo[0].toUpperCase() + ruolo.slice(1) + (ct.st[key].length > 1 ? ` (${ct.st[key].length})` : ''),
        [
          ...ct.st[key].map((p, i) => ct.personaUI(`${key}.${i}`, p, ruolo[0].toUpperCase() + ruolo.slice(1), i, ct.st[key])),
          ct.row(
            ct.btn(
              `Aggiungi un altro ${ruolo}`,
              () => {
                ct.st[key].push(ct.C.persona());
                ct.saveLocal();
                ct.rebuild();
              },
              'plus',
            ),
            sec === 'A' && typeof FillKit !== 'undefined' ? ct.btn('Usa i miei dati', ct.mieiDati, 'user') : null,
          ),
          sec === 'B' && ct.st.tipo === 'studenti'
            ? h(
                'div',
                { class: 'ct-card' },
                h('div', { class: 'ct-ph' }, h('b', {}, 'Iscrizione all’università')),
                ct.F('stud.universita', 'Università', { req: true }),
                ct.F('stud.corso', 'Corso di studi', { req: true, ph: 'laurea magistrale in …' }),
              )
            : null,
        ],
        ct.st[key].length > 1 ? `Più ${ruoloP}: nel contratto sono indicati insieme e firmano tutti.` : null,
      );
    out.push(parti('A', 'A', R0.A, R0.Ap), parti('B', 'B', R0.B, R0.Bp));
    // immobile
    const pertUI = I.pert.map((x, i) =>
      h(
        'div',
        { class: 'ct-card' },
        h(
          'div',
          { class: 'ct-ph' },
          h('b', {}, `Pertinenza ${i + 1}`),
          h(
            'button',
            {
              type: 'button',
              class: 'icon-btn ct-x',
              title: 'Togli la pertinenza',
              'aria-label': `Togli la pertinenza ${i + 1}`,
              onclick: () => {
                I.pert.splice(i, 1);
                ct.saveLocal();
                ct.rebuild();
              },
            },
            ic('x', 16),
          ),
        ),
        ct.row(
          ct.F(`imm.pert.${i}.tipo`, 'Tipo', {
            type: 'select',
            w: 'half',
            opts: ['cantina', 'box auto', 'posto auto', 'soffitta', 'giardino', 'magazzino', 'altro'].map(v => [v, v]),
          }),
          ct.F(`imm.pert.${i}.descr`, 'Descrizione', { w: 'half', ph: 'al piano interrato' }),
        ),
        ct.row(
          ct.F(`imm.pert.${i}.foglio`, 'Foglio', { w: 'third' }),
          ct.F(`imm.pert.${i}.part`, 'Particella', { w: 'third' }),
          ct.F(`imm.pert.${i}.sub`, 'Sub.', { w: 'third' }),
        ),
        ct.row(
          ct.F(`imm.pert.${i}.categoria`, 'Categoria', { w: 'half', up: true, ph: 'C/6' }),
          ct.F(`imm.pert.${i}.rendita`, 'Rendita €', { w: 'half', im: 'decimal' }),
        ),
      ),
    );
    const tipo = ct.st.tipo,
      isBox = tipo === 'box',
      isFondo = tipo === 'fondo',
      isFores = tipo === 'foresteria';
    if (isFondo) {
      const TR = ct.st.fondo.terreni;
      const trUI = TR.map((x, i) =>
        h(
          'div',
          { class: 'ct-card' },
          h(
            'div',
            { class: 'ct-ph' },
            h('b', {}, `Terreno ${i + 1}`),
            h(
              'button',
              {
                type: 'button',
                class: 'icon-btn ct-x',
                title: 'Togli il terreno',
                'aria-label': `Togli il terreno ${i + 1}`,
                onclick: () => {
                  TR.splice(i, 1);
                  ct.saveLocal();
                  ct.rebuild();
                },
              },
              ic('x', 16),
            ),
          ),
          ct.row(
            ct.F(`fondo.terreni.${i}.foglio`, 'Foglio', { req: true, w: 'third' }),
            ct.F(`fondo.terreni.${i}.part`, 'Particella', { req: true, w: 'third' }),
            ct.F(`fondo.terreni.${i}.sup`, 'Superficie (ettari)', { w: 'third', im: 'decimal', ph: '1,2500' }),
          ),
          ct.row(
            ct.F(`fondo.terreni.${i}.qualita`, 'Qualità', { w: 'third', ph: 'seminativo' }),
            ct.F(`fondo.terreni.${i}.rd`, 'Reddito dominicale €', { w: 'third', im: 'decimal' }),
            ct.F(`fondo.terreni.${i}.ra`, 'Reddito agrario €', { w: 'third', im: 'decimal' }),
          ),
        ),
      );
      out.push(
        sezione(
          'imm',
          'Terreni',
          [
            ct.row(
              ct.btn('Compila dalla visura catastale (PDF)', () => ct.pickVisura(), 'upload'),
              h('span', { class: 'ct-h' }, 'Terreni, superfici, redditi e proprietari si leggono dalla visura del Catasto Terreni, sul tuo dispositivo.'),
            ),
            ct.row(ct.F('imm.comune', 'Comune', { req: true, w: 'grow', comune: 'imm.prov' }), ct.F('imm.prov', 'Prov.', { up: true, w: 'xs', maxlength: 2 })),
            ct.F('imm.indirizzo', 'Località (facoltativa)', { ph: 'contrada …' }),
            h('div', { class: 'ct-group' }, 'Catasto Terreni (dalla visura)'),
            ...trUI,
            ct.row(
              ct.btn(
                'Aggiungi un terreno',
                () => {
                  TR.push({ foglio: TR[TR.length - 1]?.foglio || '', part: '', sup: '', qualita: '', rd: '', ra: '' });
                  ct.saveLocal();
                  ct.rebuild();
                },
                'plus',
              ),
            ),
            ct.F('fondo.coltura', 'Indirizzo colturale (facoltativo)', { ph: 'seminativo, vigneto, uliveto…' }),
            ct.CB(
              'fondo.coltivatore',
              'L’affittuario è coltivatore diretto o imprenditore agricolo professionale',
              'Il contratto ricorda il suo diritto di prelazione in caso di vendita (art. 8 L. 590/1965).',
            ),
          ],
          TR.length ? null : 'Aggiungi i terreni con foglio e particella: si leggono dalla visura del Catasto Terreni.',
        ),
      );
    } else
      out.push(
        sezione('imm', tipo === 'commerciale' ? 'Locali' : isBox ? 'Box o posto auto' : 'Immobile', [
          ct.row(
            ct.btn('Compila dalla visura catastale (PDF)', () => ct.pickVisura(), 'upload'),
            h('span', { class: 'ct-h' }, 'Dati catastali, indirizzo, pertinenze e proprietari si leggono dalla visura, sul tuo dispositivo.'),
          ),
          ct.row(ct.F('imm.comune', 'Comune', { req: true, w: 'grow', comune: 'imm.prov' }), ct.F('imm.prov', 'Prov.', { up: true, w: 'xs', maxlength: 2 })),
          ct.row(
            ct.F('imm.indirizzo', 'Indirizzo e numero civico', { req: true, w: 'grow', ph: 'via Garibaldi 12' }),
            ct.F('imm.cap', 'CAP', { w: 'xs', im: 'numeric', maxlength: 5 }),
          ),
          ct.row(ct.F('imm.scala', 'Scala', { w: 'third' }), ct.F('imm.piano', 'Piano', { w: 'third' }), ct.F('imm.interno', 'Interno', { w: 'third' })),
          ct.F('imm.descr', tipo === 'commerciale' ? 'Descrizione dei locali' : isBox ? 'Descrizione' : 'Composizione', {
            req: true,
            type: 'textarea',
            rows: 2,
            ph:
              tipo === 'commerciale'
                ? 'un locale al piano terra con vetrina, retro e bagno'
                : isBox
                  ? 'box auto al piano interrato con porta basculante'
                  : 'ingresso, soggiorno, cucina, due camere e bagno',
          }),
          isBox
            ? ct.F('imm.mq', 'Superficie m²', { im: 'decimal' })
            : ct.row(
                ct.F('imm.mq', 'Superficie m²', { w: 'half', im: 'decimal' }),
                ct.F('imm.arredo', 'Arredi', {
                  type: 'select',
                  w: 'half',
                  rebuild: true,
                  opts: [
                    ['no', 'Non arredato'],
                    ['si', 'Arredato'],
                    ['parz', 'Parzialmente arredato'],
                  ],
                }),
              ),
          isBox ? ct.row(ct.F('box.uso', 'Destinato a', { w: 'grow' }), ct.F('box.targa', 'Targa (facoltativa)', { w: 'sm', up: true, maxlength: 10 })) : null,
          isFores ? ct.F('fores.destinatari', 'Chi lo abiterà', { req: true, hint: 'Per esempio: «propri dipendenti, collaboratori e ospiti».' }) : null,
          I.arredo !== 'no' && !isBox
            ? ct.F('imm.inventario', 'Inventario degli arredi (uno per riga)', {
                type: 'textarea',
                rows: 4,
                ph: 'Cucina con elettrodomestici\nDivano tre posti\nLetto matrimoniale con materasso',
                hint: 'Diventa l’allegato «Inventario degli arredi».',
              })
            : null,
          ct.st.tipo === 'commerciale' ? ct.F('comm.attivita', 'Attività che si svolgerà', { req: true, ph: 'vendita al dettaglio di abbigliamento' }) : null,
          ct.st.tipo === 'commerciale'
            ? ct.CB(
                'comm.pubblico',
                'L’attività comporta contatti diretti con il pubblico',
                'Dà diritto all’indennità di avviamento e alla prelazione (artt. 34, 38–40 L. 392/1978).',
              )
            : null,
          h('div', { class: 'ct-group' }, 'Dati catastali (dalla visura)'),
          ct.row(
            ct.F('imm.cat.foglio', 'Foglio', { req: true, w: 'third' }),
            ct.F('imm.cat.part', 'Particella', { req: true, w: 'third' }),
            ct.F('imm.cat.sub', 'Subalterno', { w: 'third' }),
          ),
          ct.row(
            ct.F('imm.cat.categoria', 'Categoria', { req: true, w: 'third', up: true, ph: 'A/2' }),
            ct.F('imm.cat.classe', 'Classe', { w: 'third' }),
            ct.F('imm.cat.rendita', 'Rendita €', { w: 'third', im: 'decimal' }),
          ),
          ct.F('imm.cat.sez', 'Sezione urbana (se c’è)', { w: 'half' }),
          ...pertUI,
          ct.row(
            ct.btn(
              'Aggiungi una pertinenza (box, cantina…)',
              () => {
                I.pert.push({ tipo: 'cantina', descr: '', foglio: I.cat.foglio, part: I.cat.part, sub: '', categoria: '', rendita: '' });
                ct.saveLocal();
                ct.rebuild();
              },
              'plus',
            ),
          ),
          ct.loc() && !isBox
            ? ct.row(
                ct.F('imm.ape.classe', 'Classe energetica (APE)', {
                  req: true,
                  type: 'select',
                  w: 'half',
                  opts: [
                    ['', 'Scegli…'],
                    ...['A4', 'A3', 'A2', 'A1', 'B', 'C', 'D', 'E', 'F', 'G'].map(v => [v, v]),
                    ['esente', 'Non richiesto (casi esclusi)'],
                  ],
                }),
                ct.F('imm.ape.codice', 'Codice dell’attestato', { w: 'half' }),
              )
            : null,
          !isBox ? ct.CB('imm.riscAut', 'Riscaldamento autonomo', 'Esercizio e manutenzione della caldaia a chi abita (D.P.R. 74/2013).') : null,
          ct.abit() || isFores || isBox
            ? ct.CB(
                'imm.condominio',
                'L’immobile è in un condominio',
                ct.abit()
                  ? 'Regolamento allegato e voto del conduttore sul riscaldamento (art. 10 L. 392/1978).'
                  : 'Regolamento di condominio allegato e da rispettare.',
              )
            : null,
          ct.abit() ? ct.F('imm.conviventi', 'Persone che abiteranno con il conduttore (facoltativo)', { ph: 'nomi o «nessuno»' }) : null,
        ]),
      );
    // durata
    const mesi = ct.C.mesiDurata(ct.st),
      fine = mesi && ct.C.parseIso(ct.st.dur.inizio) ? ct.C.fineDurata(ct.st.dur.inizio, mesi) : null;
    out.push(
      sezione('dur', 'Durata', [
        ct.F('dur.inizio', 'Data di inizio', { req: true, type: 'date' }),
        t.anni ? ct.F('dur.anni', `Durata in anni (per legge almeno ${ct.C.anniMinimi(ct.st)})`, { type: 'number', min: 1, max: 99, im: 'numeric' }) : null,
        t.mesi ? ct.F('dur.mesi', `Durata in mesi (per legge da ${t.mesi[0]} a ${t.mesi[1]})`, { type: 'number', min: 1, max: 600, im: 'numeric' }) : null,
        ct.st.tipo === 'box'
          ? ct.F('box.disdetta', 'Preavviso per la disdetta e il recesso (giorni)', { type: 'number', min: 1, max: 365, im: 'numeric' })
          : null,
        ct.st.tipo === 'fondo'
          ? ct.CB(
              'fondo.deroga',
              'Patti in deroga con le organizzazioni agricole',
              'Durata e patti diversi dalla legge, con l’assistenza delle organizzazioni professionali agricole che firmano il contratto (art. 45 L. 203/1982).',
            )
          : null,
        ct.st.tipo === 'fondo' && ct.st.fondo.deroga
          ? ct.F('fondo.org', 'Organizzazioni che assistono le parti', { req: true, ph: 'nomi delle organizzazioni e dei loro rappresentanti' })
          : null,
        ct.st.tipo === 'commerciale'
          ? ct.CB('dur.alberghiero', 'Attività alberghiera o teatrale', 'Durata minima 9 anni, rinnovo di 9, disdetta 18 mesi prima.')
          : null,
        fine
          ? ct.note(
              `Fine: ${ct.C.dataEstesa(fine)}${ct.st.tipo === 'libero' ? ' (poi rinnovo di 4 anni)' : ct.st.tipo === 'concordato' ? ' (poi proroga di 2 anni)' : ct.st.tipo === 'commerciale' ? ` (poi rinnovo di ${ct.st.dur.alberghiero ? 9 : 6} anni)` : ct.st.tipo === 'box' ? ' (poi di anno in anno)' : ct.st.tipo === 'foresteria' || (ct.st.tipo === 'fondo' && !ct.st.fondo.deroga) ? ' (poi rinnovo per uguale durata)' : ''}`,
            )
          : null,
        ct.st.tipo === 'comodato'
          ? ct.CB(
              'dur.termine',
              'Con una data di fine',
              'Senza data di fine il comodatario restituisce l’immobile quando il comodante lo chiede (art. 1810 c.c.).',
            )
          : null,
        ct.st.tipo === 'comodato' && ct.st.dur.termine ? ct.F('dur.fine', 'Data di fine', { req: true, type: 'date' }) : null,
        ct.st.tipo === 'comodato' && !ct.st.dur.termine
          ? ct.F('dur.preavviso', 'Giorni per restituirlo dopo la richiesta', { type: 'number', min: 1, im: 'numeric' })
          : null,
        ct.st.tipo === 'transitorio'
          ? h(
              'div',
              { class: 'ct-card' },
              h('div', { class: 'ct-ph' }, h('b', {}, 'Esigenza transitoria')),
              ct.F('trans.chi', 'Di chi è l’esigenza', {
                type: 'select',
                rebuild: true,
                opts: [
                  ['conduttore', 'Del conduttore'],
                  ['locatore', 'Del locatore'],
                ],
              }),
              ct.F('trans.esigenza', 'Esigenza', {
                req: true,
                type: 'textarea',
                rows: 2,
                ph: ct.st.trans.chi === 'locatore' ? 'rientro in Italia del figlio previsto per il …' : 'trasferimento temporaneo per lavoro fino al …',
                hint: 'Deve rientrare tra quelle previste dall’Accordo territoriale del Comune.',
              }),
              ct.F('trans.doc', 'Documento che la prova (allegato)', { req: true, ph: 'lettera del datore di lavoro del …' }),
              ct.F('trans.preavviso', 'Preavviso per il recesso per gravi motivi (mesi)', { type: 'number', min: 1, max: 12, im: 'numeric' }),
            )
          : null,
      ]),
    );
    // canone
    if (ct.loc()) {
      const can = ct.C.num(ct.st.can.mensile),
        pg = ct.st.A.some(p => p.tipo === 'pg');
      const accordo = t.accordo || ct.st.tipo === 'transitorio';
      out.push(
        sezione('can', 'Canone e pagamento', [
          ct.row(
            ct.F('can.mensile', ct.st.tipo === 'fondo' ? 'Canone annuo €' : 'Canone mensile €', {
              req: true,
              w: 'half',
              im: 'decimal',
              ph: ct.st.tipo === 'fondo' ? '3.000,00' : '750,00',
              fmt: v => {
                const n = ct.C.num(v);
                return isFinite(n) && n > 0 ? ct.C.eur(n) : v;
              },
            }),
            ct.F('can.periodo', 'Rate', {
              type: 'select',
              w: 'half',
              opts:
                ct.st.tipo === 'fondo'
                  ? [
                      ['annuale', 'Una rata annuale'],
                      ['semestrale', 'Semestrali'],
                    ]
                  : [
                      ['mensile', 'Mensili'],
                      ['trimestrale', 'Trimestrali'],
                    ],
            }),
          ),
          can > 0 && ct.st.tipo !== 'fondo'
            ? ct.note(`Canone annuo: ${ct.C.eur(can * 12)} € (${ct.C.eurLettere(can * 12)})`)
            : can > 0
              ? ct.note(`${ct.C.eurLettere(can)}`)
              : null,
          ct.F('can.giorno', 'Da pagare entro il giorno', { type: 'number', min: 1, max: 31, im: 'numeric' }),
          ct.F('can.modo', 'Modalità di pagamento', {
            type: 'select',
            rebuild: true,
            opts: [
              ['bonifico', 'Bonifico bancario'],
              ['altro', 'Altra modalità tracciabile'],
            ],
            hint: ct.abit() ? 'Per l’abitativo il contante non è ammesso (art. 1, c. 50, L. 147/2013).' : null,
          }),
          ct.st.can.modo === 'bonifico' ? ct.F('can.iban', 'IBAN', { req: true, up: true, maxlength: 42, fmt: ct.C.ibanFmt }) : null,
          ct.st.can.modo === 'bonifico'
            ? ct.F('can.intestatario', 'Intestatario del conto', { req: true })
            : ct.F('can.altro', 'Modalità', { req: true, ph: 'assegno bancario non trasferibile' }),
          accordo
            ? h(
                'div',
                { class: 'ct-card' },
                h('div', { class: 'ct-ph' }, h('b', {}, 'Accordo territoriale')),
                ct.row(
                  ct.F('can.accordo.comune', 'Comune dell’Accordo', { req: ct.st.tipo !== 'transitorio', w: 'half', comune: true }),
                  ct.F('can.accordo.zona', 'Zona o fascia', { w: 'half', ph: 'es. zona C, fascia 2' }),
                ),
                ct.st.tipo === 'transitorio'
                  ? ct.note('Compila solo se nel Comune il canone dei transitori è fissato dall’Accordo territoriale.', 'muted')
                  : null,
                ct.st.tipo === 'concordato'
                  ? ct.F('can.accordo.assistenza', 'Come si stipula', {
                      type: 'select',
                      rebuild: true,
                      opts: [
                        ['attestazione', 'Da soli, poi attestazione di un’organizzazione'],
                        ['assistito', 'Con l’assistenza delle organizzazioni'],
                      ],
                    })
                  : null,
                ct.st.tipo === 'concordato' && ct.st.can.accordo.assistenza === 'assistito'
                  ? ct.F('can.accordo.org', 'Organizzazioni', { req: true, ph: 'nomi delle organizzazioni di proprietari e inquilini' })
                  : null,
                ct.st.tipo === 'concordato'
                  ? ct.CB('can.alta', 'Comune ad alta tensione abitativa', 'Solo per il promemoria fiscale: base del registro al 70% e cedolare al 10%.')
                  : null,
              )
            : null,
          ct.abit()
            ? ct.CB(
                'can.cedolare',
                'Cedolare secca',
                pg ? 'Non disponibile: c’è un locatore società.' : 'Niente registro e bollo; il locatore rinuncia all’aggiornamento ISTAT.',
                { disabled: pg && !ct.st.can.cedolare },
              )
            : null,
          ct.st.tipo === 'commerciale' || ct.st.tipo === 'box'
            ? ct.CB('can.iva', 'Canone più IVA', 'Se il locatore è soggetto IVA e sceglie di applicarla.')
            : null,
          !(ct.abit() && ct.st.can.cedolare)
            ? ct.F('can.istat', 'Aggiornamento ISTAT annuale (% della variazione, 0 = nessuno)', {
                type: 'number',
                min: 0,
                max: 100,
                im: 'numeric',
                hint: ['commerciale', 'foresteria'].includes(ct.st.tipo)
                  ? 'Al massimo il 75% (art. 32 L. 392/1978).'
                  : ct.C.mesiDurata(ct.st) <= 12 && ct.st.tipo !== 'box'
                    ? 'Non si applica ai contratti fino a 12 mesi.'
                    : null,
              })
            : null,
        ]),
      );
      // deposito e garanzie
      const dm = +ct.st.dep.mesi || 0;
      out.push(
        sezione('dep', 'Deposito e garanzie', [
          ct.F('dep.mesi', 'Deposito cauzionale (mensilità, 0 = nessuno)', {
            type: 'number',
            min: 0,
            max: 12,
            im: 'numeric',
            hint: can > 0 && dm ? `${ct.C.eur(can * dm)} €, restituito con gli interessi legali.` : 'Per legge non più di tre mensilità (art. 11 L. 392/1978).',
          }),
          ct.CB('gar.on', 'C’è un garante (fideiussore)', 'Una persona che garantisce i pagamenti dell’inquilino.'),
          ct.st.gar.on ? ct.personaUI('gar.p', ct.st.gar.p, 'Garante') : null,
          ct.st.gar.on
            ? ct.F('gar.max', 'Importo massimo garantito €', {
                req: true,
                im: 'decimal',
                hint: 'Obbligatorio per legge (art. 1938 c.c.): di solito da 6 a 12 mensilità.',
                fmt: v => {
                  const n = ct.C.num(v);
                  return isFinite(n) && n > 0 ? ct.C.eur(n) : v;
                },
              })
            : null,
        ]),
      );
      if (!['box', 'fondo'].includes(ct.st.tipo))
        out.push(
          sezione('spese', 'Spese e utenze', [
            ct.F('spese.oneri', 'Spese condominiali (oneri accessori)', {
              type: 'select',
              rebuild: true,
              opts: [
                ['acconto', 'Acconto mensile e conguaglio annuale'],
                ['consuntivo', 'A consuntivo, su richiesta'],
                ['inclusi', 'Comprese nel canone'],
              ],
            }),
            ct.st.spese.oneri === 'acconto'
              ? ct.F('spese.acconto', 'Acconto mensile €', {
                  im: 'decimal',
                  fmt: v => {
                    const n = ct.C.num(v);
                    return isFinite(n) && n > 0 ? ct.C.eur(n) : v;
                  },
                })
              : null,
            ct.F('spese.utenze', 'Utenze (luce, gas, acqua, internet)', {
              type: 'select',
              opts: [
                ['conduttore', 'Intestate al conduttore'],
                ['locatore', 'Restano al locatore, con rimborso dei consumi'],
              ],
            }),
          ]),
        );
    } else
      out.push(
        sezione('spese', 'Spese', [
          ct.F('comod.uso', 'Uso dell’immobile', { req: true }),
          ct.F('comod.spCond', 'Spese condominiali ordinarie', {
            type: 'select',
            opts: [
              ['comodatario', 'A carico del comodatario'],
              ['comodante', 'A carico del comodante'],
            ],
          }),
          ct.F('comod.spReg', 'Spese di registrazione', {
            type: 'select',
            opts: [
              ['comodatario', 'A carico del comodatario'],
              ['comodante', 'A carico del comodante'],
              ['meta', 'Metà ciascuno'],
            ],
          }),
          ct.CB('comod.parente', 'Comodato a un figlio o a un genitore', 'Per la riduzione IMU del 50%: il contratto indica l’uso come abitazione principale.'),
          ct.st.comod.parente
            ? ct.F('comod.rel', 'Il comodatario è', {
                type: 'select',
                opts: [
                  ['figlio', 'Figlio o figlia del comodante'],
                  ['genitore', 'Genitore del comodante'],
                ],
              })
            : null,
        ]),
      );
    // clausole facoltative
    const cl = ct.st.cl,
      CL = (key, label, sub, extra = null, when = true) =>
        when
          ? h(
              'div',
              { class: 'ct-cl' + (cl[key].on ? ' on' : '') },
              ct.CB(`cl.${key}.on`, label, sub),
              cl[key].on && extra ? h('div', { class: 'ct-clx' }, extra) : null,
            )
          : null;
    out.push(
      sezione('cl', 'Clausole facoltative', [
        CL(
          'recesso',
          'Recesso libero dell’inquilino',
          'Oltre ai «gravi motivi» di legge, può lasciare l’immobile quando vuole con un preavviso.',
          ct.F('cl.recesso.mesi', 'Preavviso (mesi)', { type: 'number', min: 1, max: 24, im: 'numeric' }),
          ct.loc() && !['studenti', 'box', 'fondo'].includes(ct.st.tipo),
        ),
        CL(
          'risolutiva',
          'Clausola risolutiva espressa',
          'Il contratto si risolve se l’inquilino non paga alcune rate (art. 1456 c.c.).',
          ct.F('cl.risolutiva.rate', 'Rate non pagate', { type: 'number', min: 1, max: 12, im: 'numeric' }),
          ct.loc(),
        ),
        CL(
          'animali',
          'Animali domestici',
          'Una regola chiara evita discussioni.',
          ct.F('cl.animali.mode', 'Regola', {
            type: 'select',
            opts: [
              ['consenso', 'Solo con consenso scritto'],
              ['si', 'Ammessi'],
              ['no', 'Non ammessi'],
            ],
          }),
          !['box', 'fondo'].includes(ct.st.tipo),
        ),
        CL('fumo', 'Divieto di fumo all’interno', '', null, !['box', 'fondo'].includes(ct.st.tipo)),
        CL('subParz', 'Vietata anche la sublocazione parziale', 'La legge vieta solo quella totale.', null, ct.abit()),
        CL('assic', 'Assicurazione dell’inquilino', 'Responsabilità civile e danni da incendio e acqua.'),
        CL(
          'visite',
          'Visite all’immobile con preavviso',
          'Anche per mostrarlo a chi vuole comprarlo o affittarlo.',
          ct.F('cl.visite.giorni', 'Preavviso (giorni)', { type: 'number', min: 1, max: 60, im: 'numeric' }),
        ),
        CL('migliorie', 'Lavori e migliorie solo con consenso scritto', 'Restano all’immobile senza indennità.', null, ct.loc() && ct.st.tipo !== 'fondo'),
        CL(
          'esonero',
          'Esonero del locatore per fatti di terzi',
          'Danni causati da altri inquilini o da terzi, furti, interruzioni dei servizi non dovute al locatore.',
          null,
          ct.loc() && ct.st.tipo !== 'fondo',
        ),
        CL(
          'bombole',
          'Divieto di bombole di gas',
          'Niente GPL o combustibili in recipienti mobili nell’abitazione.',
          null,
          ct.abit() || ['foresteria', 'comodato'].includes(ct.st.tipo),
        ),
        CL(
          'clima',
          'Climatizzatori e pompe di calore consentiti',
          'L’inquilino può installarli a sue spese e li toglie alla riconsegna, ripristinando.',
          null,
          !['box', 'fondo'].includes(ct.st.tipo),
        ),
        CL(
          'noPrel',
          'Nessuna prelazione all’inquilino',
          'Né in caso di vendita né per una nuova locazione (la legge non la prevede per questi contratti).',
          null,
          ['libero', 'concordato', 'transitorio', 'studenti', 'foresteria', 'box'].includes(ct.st.tipo),
        ),
        CL('pec', 'Comunicazioni anche via PEC ed e-mail', 'La PEC vale come raccomandata.'),
        CL(
          'regLoc',
          'Imposte di registro e bollo tutte a carico del locatore',
          'Per legge sono divise (bollo al conduttore).',
          null,
          ct.loc() && !(ct.abit() && ct.st.can.cedolare),
        ),
        CL('verbale', 'Verbale di consegna allegato', 'Letture dei contatori, chiavi e stato dell’immobile alla consegna.', [
          ct.F('cl.verbale.data', 'Data della consegna', { type: 'date' }),
          ct.row(
            ct.F('cl.verbale.luce', 'Contatore luce', { w: 'third' }),
            ct.F('cl.verbale.gas', 'Contatore gas', { w: 'third' }),
            ct.F('cl.verbale.acqua', 'Contatore acqua', { w: 'third' }),
          ),
          ct.F('cl.verbale.chiavi', 'Chiavi consegnate', { ph: '2 portone, 3 appartamento, 1 cantina' }),
          ct.F('cl.verbale.note', 'Stato dell’immobile e osservazioni', { type: 'textarea', rows: 2 }),
        ]),
      ]),
    );
    // clausole personalizzate e articoli tolti
    const doc = ct.C.documento(ct.st);
    out.push(
      sezione(
        'pers',
        'Clausole personalizzate',
        [
          ...ct.st.pers.map((c, i) =>
            h(
              'div',
              { class: 'ct-card' },
              h(
                'div',
                { class: 'ct-ph' },
                h('b', {}, `Clausola ${i + 1}`),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'icon-btn ct-x',
                    title: 'Togli la clausola',
                    'aria-label': `Togli la clausola ${i + 1}`,
                    onclick: () => {
                      ct.st.pers.splice(i, 1);
                      ct.saveLocal();
                      ct.rebuild();
                    },
                  },
                  ic('x', 16),
                ),
              ),
              ct.F(`pers.${i}.titolo`, 'Titolo', { ph: 'Posto bici in cortile' }),
              ct.F(`pers.${i}.testo`, 'Testo', { type: 'textarea', rows: 4, hint: 'Una riga vuota separa i paragrafi.' }),
              ct.CB(`pers.${i}.onerosa`, 'Da approvare specificamente (artt. 1341–1342 c.c.)', 'Per le clausole che limitano i diritti di una parte.', {
                rebuild: false,
              }),
            ),
          ),
          ct.row(
            ct.btn(
              'Aggiungi una clausola',
              () => {
                ct.st.pers.push({ titolo: '', testo: '', onerosa: false });
                ct.open.add('pers');
                ct.saveLocal();
                ct.rebuild();
              },
              'plus',
            ),
          ),
          doc.off.length
            ? h(
                'div',
                { class: 'ct-off' },
                h('div', { class: 'ct-group' }, 'Articoli tolti'),
                doc.off.map(a =>
                  ct.row(
                    h('span', {}, a.title),
                    ct.btn('Rimetti', () => {
                      delete ct.st.off[a.key];
                      ct.saveLocal();
                      ct.rebuild();
                    }),
                  ),
                ),
              )
            : null,
        ],
        'Ogni articolo si può anche modificare direttamente nell’anteprima.',
      ),
    );
    out.push(
      sezione('firma', 'Firma', [
        ct.row(ct.F('firma.luogo', 'Luogo', { req: true, w: 'half', comune: true }), ct.F('firma.data', 'Data', { req: true, type: 'date', w: 'half' })),
      ]),
    );
    return out;
  }

  Object.assign(ct, { avvisi, chip, sideKids });
}
