import { seg } from '../app/avvio.js';
import { FattureKit } from '../app/fatture-kit.js';
import { h, ic } from '../app/fondamenta.js';
import { Mappa } from '../mappa.js';
/* Analisi vendite: il contenuto delle schede (metodi di pagamento, voci da più fornitori) e i filtri */
export function venditeSchede(vd) {
  /* contenuto delle schede */
  const kpi = (l, v, sub = null, cls = '') => h('div', { class: 'vd-kpi ' + cls }, h('span', {}, l), h('b', {}, v), sub ? h('small', {}, sub) : null);
  const sez = (titolo, ...kids) => h('section', { class: 'vd-sec' }, h('h3', {}, titolo), ...kids);
  const mesiDati = (lbl = true) =>
    vd.A.mesi.map((m, i) => ({
      v: m.fatt,
      tit: m.nome,
      lbl: lbl && (m.k.endsWith('-01') || i === 0) ? `${vd.V.MESI3[+m.k.slice(5) - 1]} ${m.k.slice(2, 4)}` : vd.V.MESI3[+m.k.slice(5) - 1],
      mostra: m.k.endsWith('-01') || i === 0,
      extra: `${m.n} fatture · ${m.clienti} clienti${m.nuovi ? ` · ${m.nuovi} nuovi` : ''}`,
    }));
  const prevDati = () =>
    (vd.A.previsione?.mesi || []).map(m => ({ v: m.val, lo: m.lo, hi: m.hi, prev: true, tit: `${m.nome} (stima)`, lbl: vd.V.MESI3[+m.k.slice(5) - 1] }));
  function scoperteEl(max = 6) {
    if (!vd.A.scoperte.length) return h('p', { class: 'muted' }, 'Servono più fatture per trovare tendenze.');
    const ICO = { rischio: 'alert', azione: 'bell', stagione: 'cal', bene: 'check', info: 'bulb', territorio: 'home', incassi: 'bank', previsione: 'chart' };
    return h(
      'div',
      { class: 'vd-scop' },
      vd.A.scoperte.slice(0, max).map(s =>
        h(
          'article',
          { class: `vd-sc t-${s.tipo}` },
          h('div', { class: 'vd-sci' }, ic(ICO[s.tipo] || 'bulb', 18)),
          h(
            'div',
            {},
            h('h4', {}, s.titolo),
            h('p', {}, s.testo),
            s.rif
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'linkbtn',
                    onclick: () => {
                      vd.st.tab = s.rif.tab;
                      if (s.rif.segmento) vd.st.segmento = s.rif.segmento;
                      drawMain();
                    },
                  },
                  s.azione || 'Approfondisci',
                )
              : null,
          ),
        ),
      ),
    );
  }
  function tabella(cols, righe, key, { onRow = null, vuoto = 'Nessun dato.' } = {}) {
    const [k, dir] = vd.st.ord[key] || [cols[0].k, 1];
    const sorted = [...righe].sort((a, b) => {
      const x = a[k],
        y = b[k];
      return (x == null) - (y == null) || (typeof x === 'string' ? x.localeCompare(y, 'it') : x - y) * dir;
    });
    return h(
      'div',
      { class: 'vd-tw' },
      h(
        'table',
        { class: 'vd-t' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            cols.map(c =>
              h(
                'th',
                { class: c.num ? 'num' : '', 'aria-sort': k === c.k ? (dir > 0 ? 'ascending' : 'descending') : null },
                h(
                  'button',
                  {
                    type: 'button',
                    onclick: () => {
                      vd.st.ord[key] = [c.k, k === c.k ? -dir : c.num ? -1 : 1];
                      drawMain();
                    },
                  },
                  c.l,
                  k === c.k ? (dir > 0 ? ' ↑' : ' ↓') : '',
                ),
              ),
            ),
          ),
        ),
        h(
          'tbody',
          {},
          sorted.length
            ? sorted.slice(0, 500).map(r =>
                h(
                  'tr',
                  {
                    tabindex: onRow ? '0' : null,
                    class: onRow ? 'cl' : '',
                    onclick: onRow ? () => onRow(r) : null,
                    onkeydown: onRow
                      ? e => {
                          if (e.key === 'Enter') onRow(r);
                        }
                      : null,
                  },
                  cols.map(c => h('td', { class: c.num ? 'num' : '' }, c.f ? c.f(r) : (r[c.k] ?? '—'))),
                ),
              )
            : h('tr', {}, h('td', { colspan: cols.length, class: 'muted' }, vuoto)),
        ),
      ),
    );
  }
  const pv = v => (v == null ? '' : `${v > 0 ? '+' : '−'}${(Math.abs(v) * 100).toFixed(1).replace('.', ',')}%`);
  const cercaInp = ph =>
    h('input', {
      class: 'input vd-q',
      type: 'search',
      placeholder: ph,
      value: vd.st.cerca,
      'aria-label': ph,
      oninput: e => {
        vd.st.cerca = e.target.value;
        const pos = e.target.selectionStart;
        drawMain();
        const el = vd.main.querySelector('.vd-q');
        el?.focus();
        try {
          el?.setSelectionRange(pos, pos);
        } catch {}
      },
    });
  // metodo di pagamento per famiglia: barre con l'etichetta del metodo, i contanti in evidenza
  function metodiEl(lista, chiaveV) {
    if (!lista.length) return h('p', { class: 'muted' }, '—');
    const max = Math.max(1, ...lista.map(m => Math.abs(m[chiaveV]))),
      tot = lista.reduce((a, m) => a + Math.max(0, m[chiaveV]), 0) || 1;
    return h(
      'ol',
      { class: 'vd-hb vd-hbm' },
      lista.map(m =>
        h(
          'li',
          {},
          h('span', { class: 'vd-hbl' }, vd.chipMetodo(m.k === '—' ? '' : m.k)),
          h(
            'span',
            { class: 'vd-hbt' },
            h('i', { class: FattureKit.tabelle.PAG_FAM[m.k] === 'contanti' ? 'w' : '', style: `width:${Math.max(1, (Math.abs(m[chiaveV]) / max) * 100)}%` }),
          ),
          h('span', { class: 'vd-hbv' }, vd.eur(m[chiaveV]), h('small', {}, ' ' + vd.pct(Math.max(0, m[chiaveV]) / tot))),
        ),
      ),
    );
  }
  function sogliaEl(ct, lab) {
    if (!ct?.n) return null;
    return h(
      'div',
      { class: 'vd-soglia' + (ct.soglia.length ? ' bad' : '') },
      ic(ct.soglia.length ? 'alert' : 'receipt', 18),
      h(
        'div',
        {},
        h('b', {}, `${lab} in contanti: ${vd.eur(ct.tot)} in ${ct.n} ${ct.n === 1 ? 'fattura' : 'fatture'}`),
        ct.soglia.length
          ? h(
              'p',
              {},
              `${ct.soglia.length} da 5.000 € in su, che fra soggetti diversi non sono ammesse in contanti (d.lgs. 231/2007): `,
              ct.soglia.slice(0, 4).map((x, i) => [i ? ', ' : '', h('b', {}, x.nome), ` n. ${x.numero} del ${vd.data(x.t)} (${vd.eur(x.imp)})`]),
              '. Verifica come sono state pagate davvero.',
            )
          : h('p', { class: 'muted' }, 'Tutte sotto la soglia di 5.000 €.'),
      ),
    );
  }
  // categorie di spesa: nome, voci principali, andamento mese per mese, valore e variazione degli ultimi 6 mesi
  function categorieEl(B) {
    const max = Math.max(1, ...B.categorie.map(c => c.spesa));
    return h(
      'ol',
      { class: 'vd-cats' },
      B.categorie.map(c =>
        h(
          'li',
          {},
          h(
            'div',
            { class: 'vd-catn' },
            h('b', {}, c.nome),
            h(
              'small',
              { class: 'muted' },
              c.voci
                .slice(0, 3)
                .map(v => v.desc)
                .join(' · '),
            ),
          ),
          h('div', { class: 'vd-catb' }, h('i', { style: `width:${Math.max(1, (c.spesa / max) * 100)}%` })),
          vd.linea(c.mesi, { w: 90, h: 26 }) || h('span'),
          h(
            'div',
            { class: 'vd-catv' },
            h('b', {}, vd.eur(c.spesa)),
            h('small', {}, `${vd.pct(c.quota)} · ${c.fornitori} ${c.fornitori === 1 ? 'fornitore' : 'fornitori'}`),
            c.var6 != null && Math.abs(c.var6) >= 0.05
              ? h('small', { class: c.var6 > 0 ? 'vd-neg' : 'vd-pos', title: 'Ultimi 6 mesi rispetto ai 6 prima' }, `${pv(c.var6)} in 6 mesi`)
              : null,
          ),
        ),
      ),
    );
  }
  // stessa voce da più fornitori: una barra per fornitore con il prezzo medio pagato
  function confrontiEl(B) {
    if (!B.confronti.length)
      return h(
        'p',
        { class: 'muted' },
        'Nessuna voce comprata da più fornitori a prezzi diversi (si confrontano voci con la stessa descrizione e la stessa unità di misura).',
      );
    return h(
      'div',
      { class: 'vd-cfs' },
      B.confronti.slice(0, 6).map(cf => {
        const max = Math.max(...cf.fornitori.map(x => x.prezzo));
        return h(
          'article',
          { class: 'vd-cf' },
          h('div', { class: 'vd-cfh' }, h('b', {}, cf.desc), h('span', { class: 'vd-pos' }, `${vd.eur(cf.risparmio)} risparmiabili`)),
          h(
            'ol',
            {},
            cf.fornitori.map((x, i) =>
              h(
                'li',
                { class: i ? '' : 'best' },
                h('span', { class: 'vd-cfn', title: x.nome }, x.nome),
                h('span', { class: 'vd-cft' }, h('i', { style: `width:${Math.max(4, (x.prezzo / max) * 100)}%` })),
                h('b', {}, `${vd.eur(x.prezzo)}${cf.um ? '/' + cf.um : ''}`),
                h('small', { class: 'muted' }, `${Math.round(x.qta).toLocaleString('it-IT')} ${cf.um || ''} · ${x.n} ${x.n === 1 ? 'volta' : 'volte'}`),
              ),
            ),
          ),
        );
      }),
      h(
        'p',
        { class: 'muted small' },
        `In tutto ${vd.eur(B.risparmio)}: quanto avresti risparmiato comprando ogni voce al prezzo medio del fornitore più conveniente. Confronta anche qualità, tempi di consegna e condizioni.`,
      ),
    );
  }
  function contenuto() {
    if (!vd.D.fatture.length && !vd.D.acquisti.length)
      return [
        h(
          'div',
          { class: 'vd-empty' },
          h('h3', { 'aria-level': '2' }, vd.invs.length ? 'Nessuna fattura dell’azienda' : 'Nessuna fattura letta'),
          h(
            'p',
            {},
            vd.invs.length
              ? 'I file caricati non sono fatture elettroniche leggibili dell’azienda. Carica le fatture emesse e ricevute: XML, P7M, lo ZIP del cassetto fiscale o i PDF della fattura elettronica.'
              : 'Carica le fatture emesse (vendite) e ricevute (acquisti): XML, P7M, lo ZIP scaricato dal cassetto fiscale o i PDF della fattura elettronica.',
          ),
        ),
      ];
    const B = vd.A.acq;
    const t = vd.st.tab;
    if (t === 'panoramica')
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          kpi('Fatturato', vd.eur(vd.A.fatturato), 'imponibile, senza IVA'),
          kpi('Fatture', vd.A.nFatture.toLocaleString('it-IT'), vd.A.nNote ? `${vd.A.nNote} note di credito` : null),
          kpi('Clienti', vd.A.nClienti.toLocaleString('it-IT'), `80% da ${vd.A.pareto.n80}`),
          B ? kpi('Acquisti', vd.eur(B.spesa), `${B.nFornitori} fornitori`) : null,
          B && vd.A.vendite
            ? kpi('Vendite − acquisti', vd.eur(vd.A.saldo), `acquisti ${vd.pct(B.spesa / vd.A.vendite)} delle vendite`, vd.A.saldo >= 0 ? 'up' : 'down')
            : null,
          kpi('Fattura media', vd.eur(vd.A.media)),
          vd.A.crescita?.var != null
            ? kpi(
                'Ultimi 12 mesi',
                `${vd.A.crescita.var >= 0 ? '+' : '−'}${vd.pct(Math.abs(vd.A.crescita.var))}`,
                'sui 12 mesi prima',
                vd.A.crescita.var >= 0 ? 'up' : 'down',
              )
            : kpi('Periodo', `${vd.data(vd.A.da)}`, `→ ${vd.data(vd.A.a)}`),
        ),
        sez('Scoperte', scoperteEl(vd.A.acq ? 10 : 6)),
        h(
          'div',
          { class: 'vd-two' },
          sez(B ? 'Dove sono clienti e fornitori' : 'Dove sono i clienti', vd.mappa()),
          sez(
            'Andamento mensile',
            B
              ? vd.dueSerie(vd.A.confronto, { desc: 'Vendite e acquisti per mese', meta: true })
              : vd.barre([...mesiDati()], { prev: prevDati(), desc: 'Fatturato per mese', meta: true }),
            !B && vd.A.previsione ? h('p', { class: 'muted small' }, 'In chiaro la stima dei prossimi 3 mesi, con l’intervallo probabile.') : null,
            h('div', { class: 'vd-st' }, 'Primi clienti'),
            vd.hbar(
              vd.A.clienti.slice(0, 5).map(c => ({ l: c.nome, v: c.fatt, sub: vd.pct(c.quota), k: c.key })),
              { onClick: r => vd.seleziona({ tipo: 'cliente', k: r.k }) },
            ),
            B
              ? [
                  h('div', { class: 'vd-st' }, 'Primi fornitori'),
                  vd.hbar(
                    B.fornitori.slice(0, 5).map(g => ({ l: g.nome, v: g.spesa, sub: vd.pct(g.quota), k: g.key })),
                    { onClick: r => vd.seleziona({ tipo: 'fornitore', k: r.k }) },
                  ),
                ]
              : null,
          ),
        ),
      ];
    const sw =
      vd.haC() && vd.haF()
        ? seg(
            vd.st.modo === 'province'
              ? [
                  ['clienti', 'Clienti'],
                  ['fornitori', 'Fornitori'],
                ]
              : [
                  ['tutti', 'Tutti'],
                  ['clienti', 'Clienti'],
                  ['fornitori', 'Fornitori'],
                ],
            vd.st.modo === 'province' && vd.st.chi === 'tutti' ? 'clienti' : vd.st.chi,
            v => {
              vd.st.chi = v;
              if (vd.st.modo === 'strade') {
                vd.GL.inst?.mostra(v);
                vd.avviaGL();
              }
              drawMain();
            },
          )
        : null;
    const tbMappa = () =>
      h(
        'div',
        { class: 'vd-maptb' },
        seg(
          [...(typeof Mappa !== 'undefined' && Mappa.webgl() ? [['strade', 'Strade']] : []), ['bolle', 'Comuni'], ['province', 'Province']],
          vd.st.modo,
          v => {
            vd.st.modo = v;
            drawMain();
          },
        ),
        vd.st.modo === 'strade' ? null : sw,
        vd.sedeT()?.distanze
          ? h(
              'span',
              { class: 'muted small' },
              vd
                .insiemi()
                .map(c =>
                  vd.TV(c).distanze ? `Metà ${c === 'fornitori' ? 'degli acquisti' : 'del fatturato'} entro ${vd.TV(c).distanze.mediana ?? '—'} km` : '',
                )
                .filter(Boolean)
                .join(' · ') + ' dalla sede',
            )
          : null,
      );
    const listeTerr = () =>
      vd.insiemi().map(c => {
        const T = vd.TV(c),
          Wc = vd.W(c);
        return h(
          'div',
          { class: 'vd-terr' + (c === 'fornitori' ? ' f' : '') },
          vd.insiemi().length > 1 ? h('h3', { class: 'vd-terrh' }, c === 'fornitori' ? 'Fornitori' : 'Clienti') : null,
          T.distanze
            ? sez(
                'Distanza dalla sede',
                vd.hbar(
                  T.distanze.fasce
                    .filter(f => f.n)
                    .map(f => ({ l: f.r === Infinity ? 'oltre 250 km' : `entro ${f.r} km`, v: f.fatt, sub: `· ${vd.nn(f.n, c)}` })),
                ),
              )
            : null,
          sez(
            'Regioni',
            vd.hbar(
              T.regioni.slice(0, 10).map(r => ({ l: r.n, v: r.fatt, k: r.n })),
              c === 'clienti'
                ? {
                    onClick: r => {
                      vd.st.regione = r.k;
                      ridisegna();
                    },
                  }
                : {},
            ),
          ),
          sez(
            'Comuni',
            vd.hbar(
              T.luoghi.slice(0, 10).map(l => ({ l: `${l.comune} (${l.prov})`, v: l.fatt, sub: `· ${l.clienti.length}`, k: l.k })),
              { onClick: r => vd.seleziona({ tipo: 'luogo', k: r.k, chi: c }) },
            ),
          ),
          T.estero.length ? sez('Estero', vd.hbar(T.estero.map(e => ({ l: e.paese, v: e.fatt, sub: `· ${e.clienti.length}` })))) : null,
          T.senzaLuogo.n
            ? h('p', { class: 'muted small' }, `${vd.nn(T.senzaLuogo.n, c)} senza un Comune riconoscibile in fattura (${vd.eur(T.senzaLuogo.fatt)}).`)
            : null,
        );
      });
    if (t === 'mappa' && vd.st.modo === 'strade') {
      setTimeout(vd.avviaGL, 0);
      vd.vistaGL();
      return [
        tbMappa(),
        vd.GL.barra,
        vd.GL.wrap,
        vd.GL.avviso,
        h('div', { class: 'vd-two' }, vd.GL.zona, h('div', {}, vd.GL.prec)),
        h('div', { class: 'vd-two vd-terrs' }, ...listeTerr()),
      ];
    }
    if (t === 'mappa') return [tbMappa(), h('div', { class: 'vd-two map' }, vd.mappa({ grande: true }), h('div', {}, ...listeTerr()))];
    if (t === 'clienti') {
      const q = vd.st.cerca.toLowerCase(),
        righe = vd.A.clienti.filter(
          c =>
            (!vd.st.segmento || c.segmento === vd.st.segmento) && (!q || c.nome.toLowerCase().includes(q) || (c.luogo?.comune || '').toLowerCase().includes(q)),
        );
      return [
        h(
          'div',
          { class: 'vd-segs', role: 'group', 'aria-label': 'Segmenti di clienti' },
          h(
            'button',
            {
              type: 'button',
              class: 'vd-segb' + (!vd.st.segmento ? ' on' : ''),
              'aria-pressed': String(!vd.st.segmento),
              onclick: () => {
                vd.st.segmento = '';
                drawMain();
              },
            },
            `Tutti · ${vd.A.clienti.length}`,
          ),
          vd.A.segmenti.map(s =>
            h(
              'button',
              {
                type: 'button',
                class: 'vd-segb' + (vd.st.segmento === s.s ? ' on' : ''),
                'aria-pressed': String(vd.st.segmento === s.s),
                title: vd.segInfo[s.s],
                onclick: () => {
                  vd.st.segmento = vd.st.segmento === s.s ? '' : s.s;
                  drawMain();
                },
              },
              `${s.s} · ${s.n}`,
              h('small', {}, ` ${vd.corto(s.fatt)} €`),
            ),
          ),
        ),
        vd.st.segmento ? h('p', { class: 'muted small' }, vd.segInfo[vd.st.segmento]) : null,
        cercaInp('Cerca un cliente o un Comune'),
        tabella(
          [
            {
              k: 'nome',
              l: 'Cliente',
              f: c => h('span', {}, h('b', {}, c.nome), h('small', { class: 'muted' }, ' ' + (c.luogo?.estero ? c.luogo.paese : c.luogo?.comune || ''))),
            },
            { k: 'fatt', l: 'Fatturato', num: true, f: c => vd.eur(c.fatt) },
            { k: 'quota', l: 'Quota', num: true, f: c => vd.pct(c.quota) },
            { k: 'n', l: 'Fatture', num: true },
            { k: 'ultimo', l: 'Ultimo acquisto', num: true, f: c => vd.data(c.ultimo) },
            { k: 'ritmo', l: 'Ritmo', num: true, f: c => (c.ritmo ? `${c.ritmo} gg` : '—') },
            { k: 'modalita', l: 'Pagamento', f: c => vd.chipMetodo(c.modalita) },
            { k: 'segmento', l: 'Segmento', f: c => vd.chipSeg(c.segmento) },
            { k: 'abc', l: 'ABC' },
          ],
          righe,
          'clienti',
          { onRow: c => vd.seleziona({ tipo: 'cliente', k: c.key }), vuoto: 'Nessun cliente con questi filtri.' },
        ),
      ];
    }
    if (t === 'prodotti')
      return [
        tabella(
          [
            { k: 'desc', l: 'Prodotto o servizio', f: p => h('b', {}, p.desc) },
            { k: 'fatt', l: 'Fatturato', num: true, f: p => vd.eur(p.fatt) },
            { k: 'qta', l: 'Quantità', num: true, f: p => `${Math.round(p.qta).toLocaleString('it-IT')} ${p.um || ''}` },
            { k: 'clienti', l: 'Clienti', num: true },
            { k: 'prezzoMedio', l: 'Prezzo medio', num: true, f: p => (p.prezzoMedio != null ? vd.eur(p.prezzoMedio) : '—') },
            {
              k: 'variazione',
              l: 'Prezzo nel tempo',
              num: true,
              f: p =>
                h(
                  'span',
                  { class: 'vd-pv' },
                  vd.linea(p.prezzi),
                  p.variazione != null ? h('small', { class: p.variazione > 0.005 ? 'up' : p.variazione < -0.005 ? 'down' : '' }, pv(p.variazione)) : null,
                ),
            },
          ],
          vd.A.prodotti,
          'prodotti',
          {
            onRow: p => {
              vd.st.prodotto = vd.st.prodotto === p.k ? '' : p.k;
              ridisegna();
            },
          },
        ),
        h('p', { class: 'muted small' }, 'Tocca un prodotto per vedere solo le vendite che lo contengono (mappa, clienti, andamento).'),
        vd.A.margini?.length ? sez('Margini sui prodotti che compri e rivendi', margineEl()) : null,
        vd.A.coppie.length
          ? sez(
              'Comprati insieme',
              h(
                'ul',
                { class: 'vd-pairs' },
                vd.A.coppie
                  .slice(0, 6)
                  .map(c =>
                    h(
                      'li',
                      {},
                      h('b', {}, c.nomeA),
                      ' + ',
                      h('b', {}, c.nomeB),
                      h('span', { class: 'muted' }, ` · ${c.n} fatture · ${c.lift.toFixed(1)} volte più del caso`),
                    ),
                  ),
              ),
            )
          : null,
      ];
    if ((t === 'fornitori' || t === 'acquisti') && !B)
      return [
        h(
          'div',
          { class: 'vd-empty' },
          h('h3', { 'aria-level': '2' }, 'Nessuna fattura di acquisto'),
          h(
            'p',
            {},
            'Carica anche le fatture ricevute dai fornitori (passive): lo ZIP del cassetto fiscale le contiene già. Qui vedrai a chi compri, che cosa, a che prezzo e quando devi pagare.',
          ),
        ),
      ];
    if (t === 'fornitori') {
      const q = vd.st.cerca.toLowerCase(),
        righe = B.fornitori.filter(
          g =>
            !q || g.nome.toLowerCase().includes(q) || (g.luogo?.comune || '').toLowerCase().includes(q) || g.voci.some(v => v.desc.toLowerCase().includes(q)),
        );
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          kpi('Acquisti', vd.eur(B.spesa), 'imponibile, senza IVA'),
          kpi('Fatture ricevute', B.nFatture.toLocaleString('it-IT'), B.nNote ? `${B.nNote} note di credito` : null),
          kpi('Fornitori', B.nFornitori.toLocaleString('it-IT'), B.top ? `il primo vale ${vd.pct(B.top.quota)}` : null),
          kpi('IVA sugli acquisti', vd.eur(B.iva), 'a credito, stima'),
          B.vicini != null ? kpi('Entro 50 km', vd.pct(B.vicini), 'degli acquisti') : null,
          B.crescita?.var != null
            ? kpi(
                'Ultimi 12 mesi',
                `${B.crescita.var >= 0 ? '+' : '−'}${vd.pct(Math.abs(B.crescita.var))}`,
                'sui 12 mesi prima',
                B.crescita.var > 0 ? 'down' : 'up',
              )
            : B.vicini == null
              ? kpi('Termini medi', B.termini != null ? `${B.termini} giorni` : '—', 'per pagare')
              : null,
        ),
        cercaInp('Cerca un fornitore, un Comune o una voce'),
        tabella(
          [
            {
              k: 'nome',
              l: 'Fornitore',
              f: g =>
                h(
                  'span',
                  {},
                  h('b', {}, g.nome),
                  h('small', { class: 'muted' }, ' ' + (g.luogo?.estero ? g.luogo.paese : g.luogo?.comune || '') + (g.cliente ? ' · anche cliente' : '')),
                ),
            },
            { k: 'spesa', l: 'Acquisti', num: true, f: g => vd.eur(g.spesa) },
            { k: 'quota', l: 'Quota', num: true, f: g => vd.pct(g.quota) },
            { k: 'n', l: 'Fatture', num: true },
            { k: 'ultimo', l: 'Ultimo acquisto', num: true, f: g => vd.data(g.ultimo) },
            { k: 'termini', l: 'Termini', num: true, f: g => (g.termini != null ? `${g.termini} gg` : '—') },
            { k: 'modalita', l: 'Pagamento', f: g => vd.chipMetodo(g.modalita) },
            { k: 'km', l: 'Km', num: true, f: g => (g.km != null ? `${g.km}` : '—') },
            { k: 'abc', l: 'ABC' },
          ],
          righe,
          'fornitori',
          { onRow: g => vd.seleziona({ tipo: 'fornitore', k: g.key }), vuoto: 'Nessun fornitore con questi filtri.' },
        ),
        h(
          'div',
          { class: 'vd-two' },
          sez(
            'Dove sono i fornitori',
            vd.mappa(),
            B.vicini != null
              ? h(
                  'p',
                  { class: 'muted small' },
                  `${vd.pct(B.vicini)} degli acquisti da fornitori entro 50 km dalla sede. Apri «Mappa» per vederli strada per strada.`,
                )
              : null,
          ),
          h(
            'div',
            {},
            sez(
              'Concentrazione',
              h(
                'p',
                {},
                `I primi 3 fornitori valgono ${vd.pct(B.fornitori.slice(0, 3).reduce((a, g) => a + g.quota, 0))} degli acquisti; ${B.fornitori.filter(g => g.abc === 'A').length} ` +
                  `fornitori fanno l’80%.`,
              ),
              vd.hbar(
                B.fornitori.slice(0, 8).map(g => ({ l: g.nome, v: g.spesa, sub: vd.pct(g.quota), k: g.key })),
                { onClick: r => vd.seleziona({ tipo: 'fornitore', k: r.k }) },
              ),
            ),
            sez(
              'Fornitori che sono anche clienti',
              (() => {
                const l = B.fornitori.filter(g => g.cliente);
                return l.length
                  ? vd.hbar(
                      l.map(g => ({ l: g.nome, v: g.spesa, sub: `· vendite ${vd.corto(vd.A.clienti.find(c => c.key === g.key)?.fatt || 0)} €`, k: g.key })),
                      { onClick: r => vd.seleziona({ tipo: 'fornitore', k: r.k }) },
                    )
                  : h('p', { class: 'muted' }, 'Nessuno.');
              })(),
            ),
          ),
        ),
      ];
    }
    if (t === 'acquisti') {
      const q = vd.st.cerca.toLowerCase(),
        voci = B.voci.filter(
          v => !q || v.desc.toLowerCase().includes(q) || v.catNome.toLowerCase().includes(q) || v.nomiFornitori.some(n => n.toLowerCase().includes(q)),
        );
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          kpi('Voci acquistate', B.voci.length.toLocaleString('it-IT'), `80% della spesa da ${B.paretoVoci.n80}`),
          B.categorie[0] ? kpi('Categoria principale', B.categorie[0].nome, `${vd.pct(B.categorie[0].quota)} · ${vd.eur(B.categorie[0].spesa)}`) : null,
          kpi(
            'Risparmio possibile',
            vd.eur(B.risparmio),
            B.confronti.length ? `su ${B.confronti.length} ${B.confronti.length === 1 ? 'voce' : 'voci'} da più fornitori` : 'nessuna voce da più fornitori',
            B.risparmio > 0 ? 'up' : '',
          ),
          vd.A.margini?.length
            ? kpi(
                'Margine sui rivenduti',
                vd.pct(
                  vd.A.margini.reduce((a, m) => a + m.utile, 0) /
                    Math.max(
                      1,
                      vd.A.margini.reduce((a, m) => a + m.vendite, 0),
                    ),
                ),
                `${vd.A.margini.length} ${vd.A.margini.length === 1 ? 'prodotto' : 'prodotti'}`,
              )
            : null,
          B.ritenute ? kpi('Ritenute da versare', vd.eur(B.ritenute.tot), `${B.ritenute.n} fatture di professionisti`) : null,
        ),
        h(
          'div',
          { class: 'vd-two' },
          sez(
            'Categorie di spesa',
            categorieEl(B),
            h(
              'p',
              { class: 'muted small' },
              'Riconosciute dalle parole della descrizione di ogni riga: indicative. A destra la variazione degli ultimi 6 mesi sui 6 prima.',
            ),
          ),
          sez('Stesso articolo, prezzi diversi', confrontiEl(B)),
        ),
        sez(
          'Che cosa compri',
          cercaInp('Cerca una voce, una categoria o un fornitore'),
          tabella(
            [
              { k: 'desc', l: 'Voce', f: v => h('span', {}, h('b', {}, v.desc), h('small', { class: 'muted' }, ' ' + v.catNome)) },
              { k: 'spesa', l: 'Acquisti', num: true, f: v => vd.eur(v.spesa) },
              { k: 'qta', l: 'Quantità', num: true, f: v => `${Math.round(v.qta).toLocaleString('it-IT')} ${v.um || ''}` },
              { k: 'prezzoMedio', l: 'Prezzo medio', num: true, f: v => (v.prezzoMedio != null ? vd.eur(v.prezzoMedio) : '—') },
              {
                k: 'variazione',
                l: 'Prezzo nel tempo',
                num: true,
                f: v =>
                  h(
                    'span',
                    { class: 'vd-pv' },
                    vd.linea(v.prezzi),
                    v.variazione != null ? h('small', { class: v.variazione > 0.005 ? 'down' : v.variazione < -0.005 ? 'up' : '' }, pv(v.variazione)) : null,
                  ),
              },
              { k: 'fornitori', l: 'Fornitori', num: true, f: v => h('span', { title: v.nomiFornitori.join(', ') }, String(v.fornitori)) },
              { k: 'ritmo', l: 'Ogni', num: true, f: v => (v.ritmo ? `${v.ritmo} gg` : '—') },
              { k: 'prossimo', l: 'Prossimo acquisto', num: true, f: v => (v.prossimo ? vd.data(v.prossimo) : '—') },
            ],
            voci,
            'voci',
            {
              onRow: v => {
                if (v.chiaviFornitori.length === 1) vd.seleziona({ tipo: 'fornitore', k: v.chiaviFornitori[0] });
              },
              vuoto: 'Nessuna voce.',
            },
          ),
          h(
            'p',
            { class: 'muted small' },
            'Il prezzo è quello pagato davvero (importo della riga diviso la quantità, sconti compresi). «Prossimo acquisto» è la data attesa dal ritmo abituale.',
          ),
        ),
        h(
          'div',
          { class: 'vd-two' },
          sez(
            'Voci con un solo fornitore',
            B.unici.length
              ? vd.hbar(
                  B.unici.map(v => ({ l: v.desc, v: v.spesa, sub: `· ${v.nomiFornitori[0]}`, k: v.chiaviFornitori[0] })),
                  { onClick: r => vd.seleziona({ tipo: 'fornitore', k: r.k }) },
                )
              : h('p', { class: 'muted' }, 'Le voci principali hanno almeno due fornitori.'),
            h(
              'p',
              { class: 'muted small' },
              'Voci comprate più volte, sopra il 2% della spesa, sempre dallo stesso fornitore: se si ferma lui, si ferma la voce.',
            ),
          ),
          vd.A.margini?.length ? sez('Margini sui prodotti che compri e rivendi', margineEl()) : sez('Ritenute d’acconto', ritenuteEl(B)),
        ),
        vd.A.margini?.length && B.ritenute ? sez('Ritenute d’acconto', ritenuteEl(B)) : null,
      ];
    }
    if (t === 'tempo' && !vd.D.fatture.length)
      return [
        sez(
          'Acquisti per mese',
          vd.barre(
            B.mesi.map((m, i) => ({
              v: m.spesa,
              tit: m.nome,
              lbl: m.k.endsWith('-01') || i === 0 ? `${vd.V.MESI3[+m.k.slice(5) - 1]} ${m.k.slice(2, 4)}` : vd.V.MESI3[+m.k.slice(5) - 1],
              mostra: m.k.endsWith('-01') || i === 0,
              extra: `${m.n} fatture`,
            })),
            { h: 260, desc: 'Acquisti per mese' },
          ),
        ),
        sez('Categorie di spesa nel tempo', categorieEl(B)),
      ];
    if (t === 'tempo')
      return [
        B
          ? sez(
              'Vendite e acquisti per mese',
              vd.dueSerie(vd.A.confronto, { desc: 'Vendite e acquisti per mese, con la differenza' }),
              h(
                'p',
                { class: 'muted small' },
                `Nel periodo: vendite ${vd.eur(vd.A.vendite)}, acquisti ${vd.eur(B.spesa)}, differenza ${vd.eur(vd.A.saldo)}. ` +
                  `Imponibili; non è l’utile (mancano personale, affitti e le spese senza fattura).`,
              ),
            )
          : null,
        sez(
          'Fatturato per mese',
          vd.barre(mesiDati(), { prev: prevDati(), h: 260, desc: 'Fatturato per mese con la stima dei prossimi tre mesi' }),
          vd.A.previsione
            ? h(
                'p',
                { class: 'muted small' },
                `Stima dei prossimi 3 mesi con la tendenza (${vd.A.previsione.tendenza >= 0 ? 'in crescita' : 'in calo'} di circa ${vd.eur(Math.abs(vd.A.previsione.tendenza))} ` +
                  `al mese) e la stagionalità: ${vd.A.previsione.mesi.map(m => `${m.nome} ${vd.eur(m.val)}`).join(', ')}.`,
              )
            : h('p', { class: 'muted small' }, 'Con almeno 12 mesi di fatture compare anche la stima dei prossimi 3 mesi.'),
        ),
        h(
          'div',
          { class: 'vd-two' },
          sez(
            'Stagionalità: media di ogni mese',
            vd.barre(
              vd.A.stagioni.map(s => ({
                v: s.media || 0,
                tit: s.nome,
                lbl: vd.V.MESI3[s.m],
                extra: s.anni ? `media di ${s.anni} ${s.anni === 1 ? 'anno' : 'anni'}` : 'nessun dato',
              })),
              { h: 200, desc: 'Fatturato medio per mese dell’anno', meta: true },
            ),
          ),
          sez(
            'Clienti nuovi per mese',
            vd.barre(
              vd.A.mesi.map((m, i) => ({ v: m.nuovi, tit: m.nome, lbl: vd.V.MESI3[+m.k.slice(5) - 1], mostra: m.k.endsWith('-01') || i === 0 })),
              { h: 200, fmt: v => `${v} ${v === 1 ? 'cliente nuovo' : 'clienti nuovi'}`, desc: 'Clienti nuovi per mese', meta: true },
            ),
          ),
        ),
        B ? sez('Categorie di spesa nel tempo', categorieEl(B)) : null,
      ];
    if (t === 'incassi' && B) {
      const cassa = h(
        'div',
        { class: 'vd-tw', tabindex: '0', role: 'region', 'aria-label': 'Cassa prevista' },
        h(
          'table',
          { class: 'vd-t vd-cassa' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              ['Scadenze', 'Incassi attesi', 'Pagamenti attesi', 'Saldo'].map((x, i) => h('th', { class: i ? 'num' : '' }, x)),
            ),
          ),
          h(
            'tbody',
            {},
            vd.A.cassa.map(c =>
              h(
                'tr',
                {},
                h('td', {}, c.d === 30 ? 'entro 30 giorni' : `da ${c.d - 29} a ${c.d} giorni`),
                h('td', { class: 'num' }, vd.eur(c.entrate)),
                h('td', { class: 'num' }, vd.eur(c.uscite)),
                h('td', { class: 'num' + (c.saldo < 0 ? ' neg' : '') }, vd.eur(c.saldo)),
              ),
            ),
          ),
        ),
      );
      const iva = vd.A.ivaTrim.length
        ? h(
            'div',
            { class: 'vd-tw', tabindex: '0', role: 'region', 'aria-label': 'IVA per trimestre' },
            h(
              'table',
              { class: 'vd-t vd-cassa' },
              h(
                'thead',
                {},
                h(
                  'tr',
                  {},
                  ['Trimestre', 'IVA sulle vendite', 'IVA sugli acquisti', 'Differenza'].map((x, i) => h('th', { class: i ? 'num' : '' }, x)),
                ),
              ),
              h(
                'tbody',
                {},
                vd.A.ivaTrim
                  .slice(-8)
                  .reverse()
                  .map(x =>
                    h(
                      'tr',
                      {},
                      h('td', {}, x.nome),
                      h('td', { class: 'num' }, vd.eur(x.debito)),
                      h('td', { class: 'num' }, vd.eur(x.credito)),
                      h('td', { class: 'num' + (x.saldo < 0 ? ' neg' : '') }, vd.eur(x.saldo)),
                    ),
                  ),
              ),
            ),
          )
        : null;
      const V0 = !vd.D.fatture.length,
        paghi = sez('Come paghi i fornitori', metodiEl(B.modalita, 'spesa'));
      if (V0)
        cassa.querySelectorAll('tr').forEach(tr => {
          tr.children[1]?.remove();
          tr.children[2]?.remove();
        });
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          V0 ? null : kpi('Incassi attesi a 30 giorni', vd.eur(vd.A.cassa[0].entrate)),
          kpi('Pagamenti attesi a 30 giorni', vd.eur(vd.A.cassa[0].uscite)),
          V0
            ? kpi('Pagamenti attesi da 31 a 60 giorni', vd.eur(vd.A.cassa[1].uscite))
            : kpi('Saldo a 30 giorni', vd.eur(vd.A.cassa[0].saldo), null, vd.A.cassa[0].saldo >= 0 ? 'up' : 'down'),
          V0 ? null : kpi('Incassi dai clienti', vd.A.pagamenti.termini != null ? `${vd.A.pagamenti.termini} giorni` : '—', 'termini medi'),
          kpi('Pagamenti ai fornitori', B.termini != null ? `${B.termini} giorni` : '—', 'termini medi'),
        ),
        V0 ? null : sogliaEl(vd.A.pagamenti.contanti, 'Incassi'),
        sogliaEl(B.contanti, 'Pagamenti'),
        sez(
          V0 ? 'Pagamenti previsti' : 'Cassa prevista',
          cassa,
          h('p', { class: 'muted small' }, 'Dalle scadenze scritte nelle fatture: il programma non sa quali sono già state incassate o pagate.'),
        ),
        h(
          'div',
          { class: 'vd-two' },
          V0 ? paghi : sez('Come pagano i clienti', metodiEl(vd.A.pagamenti.modalita, 'fatt')),
          V0 ? (B.ritenute ? sez('Ritenute d’acconto', ritenuteEl(B)) : null) : paghi,
        ),
        V0
          ? null
          : h(
              'div',
              { class: 'vd-two' },
              sez(
                'IVA per trimestre (stima)',
                iva,
                h(
                  'p',
                  { class: 'muted small' },
                  'IVA delle vendite meno IVA degli acquisti caricati. È una stima: non tiene conto di detraibilità, ' +
                    'scissione dei pagamenti, inversione contabile, acconti e crediti precedenti. Per il versamento fa fede la liquidazione del commercialista.',
                ),
              ),
              B.ritenute ? sez('Ritenute d’acconto', ritenuteEl(B)) : null,
            ),
      ];
    }
    if (t === 'incassi')
      return [
        h(
          'div',
          { class: 'vd-kpis' },
          kpi('Termini medi', vd.A.pagamenti.termini != null ? `${vd.A.pagamenti.termini} giorni` : '—', 'dalla data della fattura alla scadenza'),
          ...vd.A.pagamenti.futuro.map((f, i) => kpi(`Scadenze entro ${f.d} giorni`, vd.eur(f.imp), `${f.n} rate${i ? '' : ' · da verificare in banca'}`)),
        ),
        sogliaEl(vd.A.pagamenti.contanti, 'Incassi'),
        h(
          'div',
          { class: 'vd-two' },
          sez('Come pagano i clienti', metodiEl(vd.A.pagamenti.modalita, 'fatt')),
          sez(
            'Termini di 90 giorni o più',
            vd.A.pagamenti.lunghi.length
              ? vd.hbar(
                  vd.A.pagamenti.lunghi.map(c => ({ l: c.nome, v: c.fatt, sub: `· ${c.termini} gg`, k: c.key })),
                  { onClick: r => vd.seleziona({ tipo: 'cliente', k: r.k }) },
                )
              : h('p', { class: 'muted' }, 'Nessun cliente con termini così lunghi.'),
          ),
        ),
        h('p', { class: 'muted small' }, 'Le scadenze vengono dalle fatture: il programma non sa quali sono già state incassate.'),
      ];
    return [];
  }
  function margineEl() {
    return h(
      'div',
      {},
      tabella(
        [
          { k: 'desc', l: 'Prodotto', f: m => h('span', {}, h('b', {}, m.desc), h('small', { class: 'muted' }, ' da ' + m.fornitori.slice(0, 2).join(', '))) },
          { k: 'pa', l: 'Compri a', num: true, f: m => vd.eur(m.pa) },
          { k: 'pv', l: 'Vendi a', num: true, f: m => vd.eur(m.pv) },
          { k: 'margine', l: 'Margine', num: true, f: m => h('b', { class: m.margine < 0.15 ? 'vd-neg' : '' }, vd.pct(m.margine)) },
          { k: 'utile', l: 'Sul periodo', num: true, f: m => vd.eur(m.utile) },
          {
            k: 'varA',
            l: 'Prezzi (acquisto / vendita)',
            num: true,
            f: m => h('span', { class: 'muted' }, `${m.varA == null ? '—' : pv(m.varA)} / ${m.varV == null ? '—' : pv(m.varV)}`),
          },
        ],
        vd.A.margini,
        'margini',
        {},
      ),
      h(
        'p',
        { class: 'muted small' },
        'Stessa descrizione (o stesso codice articolo) nelle vendite e negli acquisti, stessa unità di misura. Prezzi ' +
          'medi pagati e incassati: il margine non tiene conto di trasporti, scarti e magazzino.',
      ),
    );
  }
  function ritenuteEl(B) {
    if (!B.ritenute) return h('p', { class: 'muted' }, 'Nessuna ritenuta d’acconto nelle fatture di acquisto.');
    return h(
      'div',
      {},
      vd.barre(
        B.ritenute.mesi.map((m, i) => ({ v: m.imp, tit: m.nome, lbl: vd.V.MESI3[+m.k.slice(5) - 1], mostra: m.k.endsWith('-01') || i === 0 })),
        { h: 160, desc: 'Ritenute d’acconto per mese della fattura', meta: true },
      ),
      vd.hbar(
        B.ritenute.fornitori.slice(0, 6).map(x => ({ l: x.nome, v: x.imp, k: x.key })),
        { onClick: r => vd.seleziona({ tipo: 'fornitore', k: r.k }) },
      ),
      h(
        'p',
        { class: 'muted small' },
        `In tutto ${vd.eur(B.ritenute.tot)} trattenuti a professionisti e agenti: li versa l’azienda con l’F24 entro il 16 del mese dopo il pagamento (qui per mese della fattura).`,
      ),
    );
  }

  /* filtri in una riga sopra i contenuti; schede */
  const TABS = () =>
    vd.D.fatture.length
      ? [
          ['panoramica', 'Panoramica'],
          ['mappa', 'Mappa'],
          ['clienti', 'Clienti'],
          ...(vd.D.acquisti.length
            ? [
                ['fornitori', 'Fornitori'],
                ['acquisti', 'Cosa compri'],
              ]
            : []),
          ['prodotti', 'Prodotti'],
          ['tempo', 'Andamento'],
          ['incassi', vd.D.acquisti.length ? 'Incassi e pagamenti' : 'Incassi'],
        ]
      : vd.D.acquisti.length
        ? [
            ['fornitori', 'Fornitori'],
            ['acquisti', 'Cosa compri'],
            ['mappa', 'Mappa'],
            ['tempo', 'Andamento'],
            ['incassi', 'Pagamenti'],
          ]
        : [];
  function barraFiltri() {
    const attivi = [
      vd.st.regione && ['regione', vd.st.regione],
      vd.st.prov && !vd.st.comune && ['prov', `Provincia ${vd.st.prov}`],
      vd.st.comune && ['comune', `${vd.st.comune}${vd.st.prov ? ` (${vd.st.prov})` : ''}`],
      vd.st.estero && ['estero', 'Estero'],
      vd.st.cliente && ['cliente', vd.D.clienti.get(vd.st.cliente)?.nome || 'cliente'],
      vd.st.fornitore && ['fornitore', `Fornitore: ${vd.D.fornitori.get(vd.st.fornitore)?.nome || ''}`],
      vd.st.prodotto && [
        'prodotto',
        vd.A.prodotti.find(p => p.k === vd.st.prodotto)?.desc || vd.D.fatture.flatMap(f => f.righe).find(r => r.k === vd.st.prodotto)?.desc || 'prodotto',
      ],
    ].filter(Boolean);
    return h(
      'div',
      { class: 'vd-filt' },
      h(
        'label',
        { class: 'vd-f' },
        h('span', {}, 'Periodo'),
        h(
          'select',
          {
            class: 'select',
            onchange: e => {
              vd.st.periodo = e.target.value;
              ridisegna();
            },
          },
          vd.periodi().map(([v, l]) => h('option', { value: v, selected: vd.st.periodo === v }, l)),
        ),
      ),
      !vd.D.fatture.length
        ? null
        : h(
            'label',
            { class: 'vd-f' },
            h('span', {}, 'Clienti'),
            h(
              'select',
              {
                class: 'select',
                onchange: e => {
                  vd.st.tipoCli = e.target.value;
                  ridisegna();
                },
              },
              [
                ['', 'Tutti'],
                ['aziende', 'Aziende'],
                ['privati', 'Privati'],
                ['pa', 'Pubblica amministrazione'],
              ].map(([v, l]) => h('option', { value: v, selected: vd.st.tipoCli === v }, l)),
            ),
          ),
      attivi.map(([k, l]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'vd-chipf',
            'aria-label': `Togli il filtro ${l}`,
            onclick: () => {
              vd.st[k] = k === 'estero' ? false : '';
              if (k === 'prov' || k === 'comune') {
                vd.st.comune = '';
                vd.st.prov = '';
              }
              ridisegna();
            },
          },
          l,
          ic('x', 14),
        ),
      ),
    );
  }

  function drawMain() {
    vd.nascondiTip();
    vd.main.replaceChildren(
      ...[
        h('div', { class: 'toolbar vd-tb' }, barraFiltri()),
        TABS().length
          ? h(
              'div',
              { class: 'vd-tabs', role: 'tablist', 'aria-label': 'Analisi' },
              TABS().map(([k, l]) =>
                h(
                  'button',
                  {
                    type: 'button',
                    role: 'tab',
                    class: 'vd-tab' + (vd.st.tab === k ? ' on' : ''),
                    'aria-selected': String(vd.st.tab === k),
                    onclick: () => {
                      vd.st.tab = k;
                      drawMain();
                    },
                  },
                  l,
                ),
              ),
            )
          : null,
        h('div', { class: 'vd-body', role: 'tabpanel' }, ...contenuto().filter(Boolean)),
        vd.tip,
      ].filter(Boolean),
    );
  }
  function ridisegna() {
    vd.calcola();
    drawMain();
    vd.drawSide();
  }

  Object.assign(vd, { drawMain, ridisegna });
}
