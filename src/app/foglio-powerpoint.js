import { caratteri, emu, figli, figlio, riquadroFoglio, tutti, xml } from './foglio-word.js';
import { h } from './fondamenta.js';
import { JSZip, librerie } from './librerie.js';
/* Una presentazione creata da file360 (PdfOut.pptx) disegnata come si vedrà in PowerPoint: lo sfondo, e sopra le caselle di
   testo con carattere, corpo, colore, interlinea, rientro e inclinazione veri. La usano l'anteprima di «PDF in PowerPoint»
   prima di convertire (office/ppt-anteprima.js) e quella del risultato (anteprima.js). Un punto è un pixel, come in
   foglio-word.js. */
const PRIMA = 0.8; // dalla cima della casella alla prima linea di base con l'interlinea fissa (la stessa misura di pdf-out.js)
const ALLINEA = { ctr: 'center', r: 'right', just: 'justify' };
const num = (n, a) => +(n?.getAttribute(a) || 0);

let pennello = null;
function altezze(corpo, famiglia) {
  pennello ||= document.createElement('canvas').getContext('2d');
  pennello.font = `${corpo}px ${caratteri(famiglia)}`;
  const m = pennello.measureText('x');
  return [m.fontBoundingBoxAscent, m.fontBoundingBoxDescent];
}

function casella(sp) {
  const x = tutti(sp, 'xfrm')[0],
    dove = figlio(x, 'off'),
    lati = figlio(x, 'ext'),
    corpo = figlio(sp, 'txBody');
  const intera = figlio(corpo, 'bodyPr')?.getAttribute('wrap') === 'none';
  const box = h('div', {
    class: 'fp-casella',
    style: {
      position: 'absolute',
      left: emu(num(dove, 'x')) + 'px',
      top: emu(num(dove, 'y')) + 'px',
      width: emu(num(lati, 'cx')) + 'px',
      height: emu(num(lati, 'cy')) + 'px',
      transform: num(x, 'rot') ? `rotate(${num(x, 'rot') / 60000}deg)` : '',
    },
  });
  for (const p of figli(corpo, 'p')) {
    const pPr = figlio(p, 'pPr'),
      fissa = num(tutti(figlio(pPr, 'lnSpc') || pPr, 'spcPts')[0], 'val') / 100,
      interlinea = figlio(pPr, 'lnSpc') ? fissa : 0;
    const riga = h('p', {
      style: {
        position: 'relative',
        textAlign: ALLINEA[pPr?.getAttribute('algn')] || 'left',
        whiteSpace: intera ? 'pre' : '',
        textIndent: emu(num(pPr, 'indent')) + 'px',
      },
    });
    let alto = 0,
      basso = 0,
      maggiore = 0;
    for (const r of figli(p)) {
      if (r.localName === 'br') riga.append(h('br'));
      if (r.localName !== 'r') continue;
      const rPr = figlio(r, 'rPr'),
        size = num(rPr, 'sz') / 100,
        famiglia = figlio(rPr, 'latin')?.getAttribute('typeface') || 'Arial',
        [su, giu] = altezze(size, famiglia);
      alto = Math.max(alto, su);
      basso = Math.max(basso, giu);
      // la riga prende il carattere più grande che contiene: con quello della pagina il browser la farebbe più alta
      if (size > maggiore) {
        maggiore = size;
        Object.assign(riga.style, { fontFamily: caratteri(famiglia), fontSize: size + 'px' });
      }
      riga.append(
        h(
          'span',
          {
            style: {
              fontFamily: caratteri(famiglia),
              fontSize: size + 'px',
              fontWeight: num(rPr, 'b') ? 700 : 400,
              fontStyle: num(rPr, 'i') ? 'italic' : 'normal',
              color: '#' + (tutti(rPr, 'srgbClr')[0]?.getAttribute('val') || '000000'),
            },
          },
          figlio(r, 't')?.textContent || '',
        ),
      );
    }
    // il browser centra il carattere nella riga, PowerPoint mette la prima linea di base a quattro quinti dell'interlinea
    riga.style.lineHeight = (interlinea || alto + basso) + 'px';
    if (interlinea) riga.style.top = PRIMA * interlinea - (interlinea + alto - basso) / 2 + 'px';
    box.append(riga);
  }
  return box;
}

// → { W, H, diapositive: [{ numero, pagina, larga }], font, chiudi }: larga = quanto la diapositiva è più larga della pagina del PDF
export async function apriFoglioPowerPoint(bytes) {
  await librerie('jszip');
  const z = await JSZip.loadAsync(bytes),
    leggi = async nome => xml(await z.file(nome).async('string')),
    foto = [];
  const misure = tutti(await leggi('ppt/presentation.xml'), 'sldSz')[0],
    W = emu(num(misure, 'cx')),
    H = emu(num(misure, 'cy'));
  const numeri = Object.keys(z.files)
    .map(n => +(/^ppt\/slides\/slide(\d+)\.xml$/.exec(n) || [])[1])
    .filter(Boolean)
    .sort((a, b) => a - b);
  const diapositive = await Promise.all(
    numeri.map(async numero => {
      const albero = tutti(await leggi(`ppt/slides/slide${numero}.xml`), 'spTree')[0],
        sfondo = figlio(albero, 'pic'),
        dove = tutti(sfondo, 'off')[0],
        lati = figlio(tutti(sfondo, 'xfrm')[0], 'ext'),
        url = URL.createObjectURL(await z.file(`ppt/media/pagina${numero}.jpg`).async('blob')),
        larga = emu(num(lati, 'cx'));
      foto.push(url);
      const caselle = figli(albero, 'sp').map(casella);
      return {
        numero,
        larga: W / larga,
        caselle: caselle.length,
        riquadro: riquadroFoglio(
          h(
            'div',
            { class: 'fw-pagina', style: { width: W + 'px', height: H + 'px' } },
            h('img', {
              src: url,
              alt: '',
              style: {
                position: 'absolute',
                left: emu(num(dove, 'x')) + 'px',
                top: emu(num(dove, 'y')) + 'px',
                width: larga + 'px',
                height: emu(num(lati, 'cy')) + 'px',
              },
            }),
            caselle,
          ),
        ),
      };
    }),
  );
  return { W, H, diapositive, chiudi: () => foto.forEach(u => URL.revokeObjectURL(u)) };
}
