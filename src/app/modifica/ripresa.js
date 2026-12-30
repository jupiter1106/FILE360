import { withBusy } from '../lavori.js';
/* Modifica PDF: riaprire le modifiche fatte (la matita su un passaggio, un lavoro lasciato a metà). Le modifiche ricordano a
   quale riga del documento si riferiscono; se nel frattempo un altro passaggio è stato tolto o cambiato le righe possono avere
   un altro posto nell'elenco, o un testo un po' diverso: si ritrovano da dove stanno sulla pagina. */
export function modificaRipresa(md) {
  // le pagine di una scansione si leggono dopo, una alla volta: le loro righe si ritrovano quando sono pronte
  const daRilegare = new Set();
  const linea = s => ({ x0: s.x, x1: s.x + s.w, y: s.base, h: s.size });
  const sopra = (a, b) =>
    Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.5 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.4;

  function rilega(pi) {
    const pd = md.pageData.get(pi),
      nuove = new Map(); // chiave di prima → blocco di adesso
    if (!pd) return;
    const presi = new Set(),
      coperture = [];
    for (const it of md.items[pi]) {
      if (it.type !== 'text' || !it.blockKey) continue;
      const mie = (it.srcs || []).map(linea),
        uguale = b =>
          b.srcs.length === mie.length &&
          b.srcs.every((s, k) => Math.abs(s.base - mie[k].y) < 1 && Math.abs(s.x - mie[k].x0) < 1.5 && s.text === it.srcs[k].text),
        tocca = b => b.srcs.filter(s => mie.some(m => sopra(linea(s), m))).length;
      const liberi = pd.blocks.filter(b => b.srcs?.length && !!b.scan === !!it.scan && !presi.has(b.key)),
        b = liberi.find(uguale) || liberi.map(b => [tocca(b), b]).sort((p, q) => q[0] - p[0])[0];
      const trovato = Array.isArray(b) ? (b[0] ? b[1] : null) : b;
      if (trovato) presi.add(trovato.key);
      nuove.set(it.blockKey, trovato);
      if (!trovato) {
        // quella riga non c'è più: resta il testo scritto, come una casella
        it.blockKey = null;
        it.srcs = [];
        it.kind = 'box';
      } else {
        // la riga adesso ha un testo diverso: si toglie quello che c'è
        if (Array.isArray(b) && !it.scan) {
          it.srcs = trovato.srcs.map(s => ({ ...s }));
          coperture.push([it.id, it.srcs.filter(s => s.cover).map(s => ({ id: md.nid(), type: 'cover', coverOf: it.id, ...s.cover }))]);
        }
        it.blockKey = trovato.key;
        if (it.scan) it.scan.bk = trovato.key;
      }
    }
    const via = new Set();
    for (const c of md.items[pi]) {
      if (c.type === 'cover' && c.bk && nuove.has(c.bk)) nuove.get(c.bk) ? (c.bk = nuove.get(c.bk).key) : via.add(c);
      else if (c.type === 'cover' && !md.items[pi].some(x => x.id === c.coverOf && x.srcs?.length)) via.add(c);
      // timbri e firme di una scansione
      if (c.type === 'scanobj' && !c.flusso) {
        const o = (pd.objs || []).find(o => Math.abs(o.x - c.x0) + Math.abs(o.y - c.y0) + Math.abs(o.w - c.w) < 6) || null;
        if (o) c.key = o.key;
      }
    }
    for (const [id, nuove] of coperture) {
      md.items[pi].forEach(c => c.type === 'cover' && c.coverOf === id && via.add(c));
      md.items[pi].splice(
        md.items[pi].findIndex(x => x.id === id),
        0,
        ...nuove,
      );
    }
    if (via.size) md.items[pi] = md.items[pi].filter(x => !via.has(x));
    md.items[pi].forEach(
      it =>
        it.scan &&
        md.ensurePatch(
          pi,
          pd.blocks.find(b => b.key === it.scan.bk),
        ),
    );
  }
  // la lettura di una scansione è finita (lettura.js)
  const letta = pi => daRilegare.delete(pi) && rilega(pi);

  async function riprendi(items) {
    const pagine = items.flatMap((l, pi) => (pi < md.N && l?.length ? [pi] : []));
    // i caratteri del documento si conoscono solo dopo aver letto la pagina: senza, il testo si salverebbe con un altro
    await withBusy(
      'Riapro le modifiche…',
      async () => {
        let k = 0;
        const una = async () => {
          while (k < pagine.length) await md.ensurePage(pagine[k++]).catch(() => null);
        };
        await Promise.all([una(), una(), una()]);
      },
      { dopo: 300 },
    );
    md.uid = Math.max(md.uid, ...items.flat().map(x => +/\d+$/.exec(x?.id ?? '')?.[0] || 0), ...[...md.imgStore.keys()].map(x => +/\d+$/.exec(x)?.[0] || 0));
    // le pagine aggiunte in fondo per il testo che scorreva tornano anche loro (con l'intestazione dell'ultima pagina)
    const tutte = items.findLastIndex(L => L?.some(x => !x.numera)) + 1;
    while (md.items.length < tutte && (await md.paginaNuova(md.items.length - 1, false)));
    md.applica(items.slice(0, md.N));
    for (const pi of pagine) {
      const pd = md.pageData.get(pi);
      if (pd?.scan && !pd.ocr) daRilegare.add(pi);
      else rilega(pi);
    }
    if (pagine.length && !pagine.includes(md.viewer.page - 1)) md.viewer.go(pagine[0] + 1);
    md.render();
    md.schedulePreview(md.viewer.page - 1);
  }
  Object.assign(md, { riprendi, letta });
}
