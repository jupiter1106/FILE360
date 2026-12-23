import { scorriAiBordi } from '../attrezzi-pdf.js';
import { download, iconBtn, isPdf, plural, saveDoc, toast, toastActions } from '../avvio.js';
import { Flow, changed, docAttivo } from '../documento-attivo.js';
import { h, ic } from '../fondamenta.js';
import { withBusy } from '../lavori.js';
import { comePagine } from '../menu-pagina.js';
import { handoff, onLeave } from '../navigazione.js';
import { Projects } from '../progetti.js';
import { COLORI } from './colori.js';
/* Pagine › due documenti affiancati: le pagine si trascinano dall'uno all'altro (con Ctrl si copiano), o si spostano con il
   pulsante della selezione. L'altro documento è un documento aperto come il primo, con i suoi passaggi (docAttivo.affianco):
   «Applica» salva tutti e due, «Lavora su questo» li scambia. Sul telefono se ne vede uno alla volta, con due linguette.
   C: lo stato della vista Pagine (pagine.js). */
export function affiancaPagine(C) {
  let B = null, // { S, e: pagine, n: quante all'apertura }
    lato = 'a'; // telefono: quale si vede
  const stretto = matchMedia('(max-width: 760px)');
  const testaA = h('div'),
    testaB = h('div'),
    grigliaB = h('div', { class: 'cards pg-cards' }),
    linea = h('div', { class: 'ord-posto', hidden: true }),
    zonaB = h('div', { class: 'ord-zona' }, grigliaB, linea),
    colA = h('div', { style: { minWidth: 0 } }, testaA),
    colB = h('div', { style: { minWidth: 0 }, class: 'pg-altro-doc', hidden: true }, testaB, zonaB),
    due = h('div', { class: 'pg-due' }, colA, colB);
  const nomeA = () => Flow.current()?.name || C.doc.base,
    nomeB = () => B.S.versions[B.S.cur].name,
    nomeDi = l => (l === 'a' ? nomeA() : nomeB()),
    lista = l => (l === 'a' ? C.entries : B.e),
    metti = (l, v) => (l === 'a' ? (C.entries = v) : (B.e = v)),
    latoDi = e => (B?.e.includes(e) ? 'b' : 'a');

  /* ---------- apri, chiudi, scambia ---------- */
  const campo = h('input', {
    type: 'file',
    hidden: true,
    'aria-label': 'Documento da affiancare',
    onchange: () => {
      const f = [...campo.files];
      campo.value = '';
      if (f.length) apri(f[0]);
    },
  });
  async function apri(file) {
    if (!isPdf(file)) {
      const r = await withBusy('Conversione in PDF…', () => comePagine([file]));
      if (!r?.pagine.length) return toast(`«${file.name}» non può diventare un PDF`, 'error');
      file = r.pagine[0];
    }
    docAttivo.affianco = Flow.sessione(new Uint8Array(await file.arrayBuffer()), file.name.replace(/\.[^.]+$/, '') + '.pdf');
    if (!(await mostra())) docAttivo.affianco = null;
  }
  // il documento affiancato entra nella vista (anche quando la vista riparte dopo «Applica»)
  async function mostra() {
    const S = docAttivo.affianco,
      v = S?.versions[S.cur];
    if (!v || S === docAttivo.S) return false;
    const d = await withBusy('Apertura del documento…', () => C.apri(new File([v.bytes], v.name, { type: 'application/pdf' })));
    if (d == null || !C.stage.isConnected) return false;
    C.docs[d].nome = v.name;
    B = { S, d, e: C.pagineDi(d) };
    B.n = B.e.length;
    lato = 'a';
    C.elFor.clear(); // i nomi sotto le pagine ora dicono da quale documento vengono
    disponi();
    C.render();
    C.storia.fissa();
    return true;
  }
  function chiudi() {
    const via = () => {
      docAttivo.affianco = null;
      ripartiSu();
    };
    // le pagine portate qui (o tolte da qui) e non ancora applicate si perderebbero
    if (!cambiato() && B.S.versions.length < 2) return via();
    toastActions(`Chiudi «${nomeB()}»? ${cambiato() ? 'Le modifiche non sono ancora applicate' : 'Se ti serve, scaricalo prima'}`, [
      ['Scarica', scarica],
      ['Chiudi', via],
    ]);
  }
  const ripartiSu = () => handoff('ordina', Flow.sessionFiles('ordina'));
  async function scambia() {
    if (Flow.dirty() && !(await Flow.applyPending(null))) return;
    [docAttivo.S, docAttivo.affianco] = [docAttivo.affianco, docAttivo.S];
    changed();
    ripartiSu();
    toast(`Ora lavori su «${Flow.current().name}»`);
  }
  async function scarica() {
    const bytes = cambiato() ? await withBusy('Preparo il documento…', costruito) : B.S.versions[B.S.cur].bytes;
    if (bytes) download(bytes, nomeB(), 'application/pdf');
  }

  /* ---------- spostare e copiare ---------- */
  // le pagine scelte di un documento vanno nell'altro: dove sono state lasciate, dopo quelle selezionate di là, o in fondo
  function trasferisci(list, { copia = false, dove = null } = {}) {
    if (!B || !list.length) return;
    const da = latoDi(list[0]),
      a = da === 'a' ? 'b' : 'a',
      l = lista(da).filter(e => list.includes(e));
    if (!copia && l.length >= lista(da).length)
      return toast(`«${nomeDi(da)}» non può restare senza pagine: puoi copiarle, tenendo premuto Ctrl o da «Altro»`, 'error');
    C.storia.prima();
    const nuove = copia ? l.map(C.copia) : l,
      arrivo = [...lista(a)];
    if (!copia)
      metti(
        da,
        lista(da).filter(e => !l.includes(e)),
      );
    const scelta = arrivo.findLastIndex(e => C.sel.has(e.key));
    arrivo.splice(dove ?? (scelta < 0 ? arrivo.length : scelta + 1), 0, ...nuove);
    metti(a, arrivo);
    C.sel.clear();
    if (!stretto.matches) nuove.forEach(e => C.sel.add(e.key));
    C.render();
    if (!stretto.matches) C.evidenzia(nuove);
    toastActions(`${plural(nuove.length, copia ? 'pagina copiata' : 'pagina spostata', copia ? 'pagine copiate' : 'pagine spostate')} in «${nomeDi(a)}»`, [
      ['Annulla', () => C.storia.undo()],
      ...(stretto.matches ? [['Vedi', () => vedi(a)]] : []),
    ]);
  }
  // trascinando da un documento all'altro: una linea dice dove entrano; si sposta quando la scheda è stata lasciata davvero
  let presa = null,
    arrivo = null;
  const bordi = scorriAiBordi();
  const punto = (ev, griglia) => {
    const c = ev.target.closest?.('.card[data-key]') || null,
      schede = [...griglia.querySelectorAll('.card[data-key]')];
    if (!c || c.parentNode !== griglia) return { i: schede.length, c: schede.at(-1), dopo: true };
    const r = c.getBoundingClientRect(),
      dopo = ev.clientX > r.left + r.width / 2;
    return { i: schede.indexOf(c) + (dopo ? 1 : 0), c, dopo };
  };
  const viaLinea = () => (linea.hidden = C.segnaPosto.hidden = true);
  function accoglie(zona, griglia, segno, l) {
    const estranea = ev => presa && presa.lato !== l && !ev.dataTransfer.types.includes('Files');
    zona.addEventListener('dragover', ev => {
      if (!estranea(ev)) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = ev.ctrlKey || ev.metaKey ? 'copy' : 'move';
      bordi.muovi(ev, griglia);
      const p = punto(ev, griglia),
        g = zona.getBoundingClientRect(),
        r = p.c?.getBoundingClientRect();
      if (r)
        Object.assign(segno.style, {
          left: (p.dopo ? r.right + 3 : r.left - 5) - g.left + zona.scrollLeft + 'px',
          top: r.top - g.top + zona.scrollTop + 'px',
          height: r.height + 'px',
        });
      segno.hidden = !r;
    });
    zona.addEventListener('dragleave', ev => zona.contains(ev.relatedTarget) || (viaLinea(), bordi.ferma()));
    zona.addEventListener('drop', ev => {
      if (!estranea(ev)) return;
      ev.preventDefault();
      arrivo = { dove: punto(ev, griglia).i, copia: ev.ctrlKey || ev.metaKey };
    });
  }
  due.addEventListener(
    'dragstart',
    ev => {
      const k = ev.target.closest?.('.card[data-key]')?.dataset.key,
        e = B && C.tutte().find(x => x.key === k);
      presa = e ? { e, lato: latoDi(e) } : null;
      arrivo = null;
    },
    true,
  );
  const fine = () => {
    const p = presa,
      a = arrivo;
    presa = null;
    viaLinea();
    bordi.ferma();
    if (!p || !a) return;
    setTimeout(() => {
      arrivo = null;
      const gruppo = C.sel.has(p.e.key) ? C.tutte().filter(e => C.sel.has(e.key) && latoDi(e) === p.lato) : [p.e];
      trasferisci(gruppo, a);
    }, 0);
  };
  document.addEventListener('dragend', fine);
  onLeave(() => document.removeEventListener('dragend', fine));

  /* ---------- a schermo ---------- */
  const testo = l => h('span', { class: 'muted small', style: { flex: 'none' } }, plural(lista(l).length, 'pagina', 'pagine'));
  const titolo = (l, d) =>
    h(
      'b',
      { style: { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, font: '600 14px/20px var(--font)' }, title: nomeDi(l) },
      h('span', { style: { flex: 'none', width: '8px', height: '8px', borderRadius: '50%', background: COLORI[d % COLORI.length] } }),
      h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, nomeDi(l)),
    );
  const RIGA = { display: 'flex', alignItems: 'center', gap: '8px', height: '48px', padding: '0 4px' };
  function vedi(l) {
    lato = l;
    disponi();
    teste();
  }
  function teste() {
    if (!B) return testaA.replaceChildren();
    const strumenti = h(
      'span',
      { style: { display: 'flex', flex: 'none', marginLeft: 'auto' } },
      iconBtn('download', 'Scarica questo documento', scarica),
      iconBtn('swap', 'Lavora su questo: diventa il documento aperto', scambia),
      iconBtn('x', 'Chiudi il documento affiancato', chiudi),
    );
    if (stretto.matches) {
      const linguetta = (l, d) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: 'btn sm' + (l === lato ? '' : ' ghost'),
            'aria-selected': String(l === lato),
            style: { flex: '1 1 0', minWidth: 0, minHeight: '44px', justifyContent: 'flex-start' },
            onclick: () => vedi(l),
          },
          titolo(l, d),
          h('span', { class: 'muted small', style: { flex: 'none', marginLeft: 'auto' } }, String(lista(l).length)),
        );
      testaA.replaceChildren(h('div', { role: 'tablist', 'aria-label': 'Quale documento vedere', style: RIGA }, linguetta('a', 0), linguetta('b', B.d)));
      testaB.replaceChildren(h('div', { style: RIGA }, testo('b'), strumenti));
      return;
    }
    // colonne strette: del numero di pagine resta solo il numero, il nome conta di più
    const quante = colB.clientWidth < 340 ? l => h('span', { class: 'muted small', style: { flex: 'none' } }, String(lista(l).length)) : testo;
    testaA.replaceChildren(h('div', { style: RIGA }, titolo('a', 0), quante('a')));
    testaB.replaceChildren(h('div', { style: RIGA }, titolo('b', B.d), quante('b'), strumenti));
  }
  // computer: due colonne che scorrono ognuna per conto suo, alte quanto lo spazio che c'è
  function disponi() {
    const si = !!B,
      largo = si && !stretto.matches;
    if (stretto.matches && si) due.prepend(testaA);
    else colA.prepend(testaA);
    colA.hidden = si && stretto.matches && lato === 'b';
    colB.hidden = !si || (stretto.matches && lato === 'a');
    Object.assign(due.style, largo ? { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: '16px' } : { display: 'block' });
    const main = due.closest('.ws-main');
    for (const z of [C.zona, zonaB])
      Object.assign(
        z.style,
        largo && main
          ? {
              height: Math.max(320, main.getBoundingClientRect().bottom - z.getBoundingClientRect().top - 16) + 'px',
              overflowY: 'auto',
              padding: '4px 8px 40px 4px',
              borderRadius: 'var(--r)',
              background: 'color-mix(in srgb, var(--ink) 4%, transparent)',
            }
          : { height: '', overflowY: '', padding: '', background: '' },
      );
  }
  const ridisponi = () => B && (disponi(), teste());
  addEventListener('resize', ridisponi);
  onLeave(() => removeEventListener('resize', ridisponi));

  /* ---------- applica ---------- */
  const cambiato = () => !!B && (B.e.length !== B.n || B.e.some((e, i) => e.d !== B.d || e.src !== i || e.rot));
  const costruito = async () => saveDoc(await C.costruisci(B.e));
  // le modifiche dell'altro documento diventano un suo passaggio (il file resta anche nel progetto)
  async function applica() {
    const bytes = await costruito(),
      nome = nomeB();
    Flow.suAltro(B.S, () => Flow.push(bytes, nome, 'ordina', C.etichetta(B.e, B.d, B.n)));
    Projects.addResults([{ name: nome, bytes, type: 'application/pdf' }], 'ordina').catch(() => {});
    return nome;
  }

  C.ordina(grigliaB, 'b');
  accoglie(zonaB, grigliaB, linea, 'b');
  return {
    el: due,
    campo,
    griglia: grigliaB,
    // la griglia del documento aperto entra nella prima colonna
    monta() {
      colA.append(C.zona);
      accoglie(C.zona, C.grid, C.segnaPosto, 'a');
    },
    get nome() {
      return B ? nomeB() : '';
    },
    get aperto() {
      return !!B;
    },
    get e() {
      return B ? B.e : [];
    },
    set e(v) {
      if (B && v) B.e = v;
    },
    get arriva() {
      return !!arrivo;
    },
    scegli: () => campo.click(),
    mostra,
    latoDi,
    trasferisci,
    disegna() {
      if (!B) return;
      grigliaB.replaceChildren(...B.e.map(C.cardFor));
      teste();
    },
    cambiato,
    applica,
    chiudi,
  };
}
