import { aggiungiStile, h } from './fondamenta.js';
import { JSZip, librerie } from './librerie.js';
import STILE_DEL_MODULO from '../stile/moduli/app-foglio-word.css';
aggiungiStile(STILE_DEL_MODULO, 'app-foglio-word');
/* Un documento Word creato da file360 (docx-out) disegnato come si vedrà in Word: foglio e margini veri, caratteri, corpi,
   interlinee, rientri, elenchi, tabelle con i bordi, immagini e caselle di testo al loro posto. Lo usano l'anteprima di
   «PDF in Word» prima di convertire (word-anteprima.js) e quella del risultato (anteprima.js). Le misure sono in punti: un
   punto del documento è un pixel, poi il foglio si ingrandisce tutto insieme e gli a capo non cambiano. */
export const xml = s => new DOMParser().parseFromString(s, 'application/xml');
export const figli = (n, nome) => (n ? [...n.children].filter(c => !nome || c.localName === nome) : []);
export const figlio = (n, nome) => figli(n, nome)[0];
export const tutti = (n, nome) => [...n.getElementsByTagNameNS('*', nome)];
const val = (n, a = 'val') => n?.getAttribute('w:' + a);
const pt = v => (v ? +v / 20 : 0);
const px = v => v + 'px';
export const emu = v => +v / 12700;
const RIPIEGO = f => (/times|georgia|garamond|cambria|book/i.test(f) ? 'serif' : /courier/i.test(f) ? 'monospace' : 'sans-serif');
export const caratteri = f => `"${f}"${/^calibri$/i.test(f) ? ',Carlito' : ''},${RIPIEGO(f)}`;
const EVIDENZIA = { lightGray: '#c0c0c0', darkGray: '#808080', green: '#0f0', darkYellow: '#808000' };
const GIUSTEZZA = { both: 'justify', center: 'center', right: 'right' };

let pennello = null;
function larghezzaMedia(testo, stile, f) {
  pennello ||= document.createElement('canvas').getContext('2d');
  pennello.font = `${stile.fontStyle || 'normal'} ${stile.fontWeight || 400} ${stile.fontSize} ${caratteri(f)}`;
  return pennello.measureText(testo).width / testo.length;
}

export async function apriFoglioWord(bytes) {
  await librerie('jszip');
  const z = await JSZip.loadAsync(bytes),
    leggi = async nome => {
      const s = await z.file('word/' + nome)?.async('string');
      return s ? xml(s) : null;
    };
  const [doc, stili, rels, numeri] = await Promise.all(['document.xml', 'styles.xml', '_rels/document.xml.rels', 'numbering.xml'].map(leggi));
  const corpo = figlio(doc.documentElement, 'body'),
    sezione = figlio(corpo, 'sectPr'),
    foglio = figlio(sezione, 'pgSz'),
    margini = figlio(sezione, 'pgMar'),
    primaSezione = tutti(corpo, 'sectPr')[0],
    primaDiversa = figlio(primaSezione, 'titlePg');
  const misura = f => [pt(val(f, 'w')), pt(val(f, 'h'))],
    lati = m => Object.fromEntries(['top', 'right', 'bottom', 'left'].map(l => [l, pt(val(m, l))]));
  const [W, H] = misura(foglio);
  const base = tutti(stili, 'docDefaults')[0],
    font = val(tutti(base, 'rFonts')[0], 'ascii'),
    corpoPt = +val(tutti(base, 'sz')[0]) / 2,
    interlinea = +val(tutti(base, 'spacing')[0], 'line') / 240;
  // immagini: indirizzi temporanei, da liberare con chiudi()
  const dove = new Map(tutti(rels, 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')])),
    foto = new Map();
  await Promise.all(
    [...dove].map(async ([id, t]) => {
      if (/^media\//.test(t)) foto.set(id, URL.createObjectURL(await z.file('word/' + t).async('blob')));
    }),
  );
  const [testa, piede] = await Promise.all(
    ['headerReference', 'footerReference'].map(n => {
      const r = figli(sezione, n).find(x => val(x, 'type') === 'default');
      return r && leggi(dove.get(r.getAttribute('r:id')));
    }),
  );
  /* elenchi: il segno lo scrive Word contando i paragrafi con lo stesso numId */
  const conti = new Map();
  const segno = numPr => {
    const id = val(figlio(numPr, 'numId')),
      liv = val(figlio(numPr, 'ilvl')) || '0',
      num = tutti(numeri, 'num').find(n => val(n, 'numId') === id),
      astratto = tutti(numeri, 'abstractNum').find(n => val(n, 'abstractNumId') === val(figlio(num, 'abstractNumId'))),
      lvl = figli(astratto, 'lvl').find(l => val(l, 'ilvl') === liv),
      forma = val(figlio(lvl, 'numFmt')),
      testo = val(figlio(lvl, 'lvlText'));
    if (forma === 'bullet') return testo;
    const inizio = figli(num, 'lvlOverride').find(o => val(o, 'ilvl') === liv),
      n = conti.has(id) ? conti.get(id) + 1 : +(val(figlio(inizio, 'startOverride')) || 1);
    conti.set(id, n);
    const lettera = forma === 'lowerLetter' ? 96 : 64;
    return testo.replace(/%\d/, forma === 'decimal' ? n : String.fromCharCode(lettera + n));
  };
  let pagina = 1,
    quante = 1,
    ripetendo = false; // i disegni dell'intestazione hanno le misure dal bordo del foglio: li mette la pagina
  const immagine = (dis, st) => h('img', { src: foto.get(tutti(dis, 'blip')[0]?.getAttribute('r:embed')) || '', alt: '', style: st });
  function disegno(dis) {
    const est = tutti(dis, 'extent')[0],
      w = emu(est.getAttribute('cx')),
      alto = emu(est.getAttribute('cy')),
      misura = { width: px(w), height: px(alto) },
      ancora = figlio(dis, 'anchor');
    if (!ancora) return immagine(dis, misura);
    const [x, y] = ['positionH', 'positionV'].map(n => emu(tutti(ancora, n)[0].textContent)),
      posto = { position: 'absolute', left: px(x), top: px(y), zIndex: ancora.getAttribute('behindDoc') === '1' ? -1 : 1, ...misura },
      casella = tutti(ancora, 'txbxContent')[0],
      forma = figlio(tutti(ancora, 'wsp')[0], 'spPr');
    if (!casella && forma) {
      // linea (larga o alta zero) o rettangolo pieno
      const ln = figlio(forma, 'ln'),
        spessa = emu(ln?.getAttribute('w') || 0),
        tinta = n => '#' + tutti(n, 'srgbClr')[0]?.getAttribute('val');
      if (w && alto) return h('div', { style: { ...posto, background: tinta(forma) } });
      const meta = v => px(v - Math.max(0.5, spessa) / 2);
      return h('div', {
        style: {
          ...posto,
          ...(w ? { top: meta(y), height: px(Math.max(0.5, spessa)) } : { left: meta(x), width: px(Math.max(0.5, spessa)) }),
          background: tinta(ln),
        },
      });
    }
    if (!casella) return immagine(dis, posto);
    const bp = tutti(ancora, 'bodyPr')[0],
      [l, t, r, b] = ['lIns', 'tIns', 'rIns', 'bIns'].map(a => emu(bp.getAttribute(a) || 0)),
      vert = bp.getAttribute('vert'),
      dentro = blocchi(casella);
    if (tutti(ancora, 'ln')[0]?.querySelector('solidFill')) posto.outline = '.75px solid #000';
    const pieno = [...(tutti(ancora, 'spPr')[0]?.children || [])].find(n => n.localName === 'solidFill');
    if (pieno) posto.background = '#' + tutti(pieno, 'srgbClr')[0]?.getAttribute('val');
    if (vert === 'horz') return h('div', { style: { ...posto, padding: `${t}px ${r}px ${b}px ${l}px`, whiteSpace: 'nowrap' } }, dentro);
    // testo ruotato: un riquadro coricato (base = altezza della casella), girato attorno a un angolo
    const su = vert === 'vert270';
    return h(
      'div',
      { style: posto },
      h(
        'div',
        {
          style: {
            position: 'absolute',
            left: su ? 0 : px(w),
            top: su ? px(alto) : 0,
            width: px(alto),
            height: px(w),
            padding: su ? `${l}px 0 0 ${b}px` : `${r}px 0 0 ${t}px`,
            transformOrigin: '0 0',
            transform: `rotate(${su ? -90 : 90}deg)`,
            whiteSpace: 'nowrap',
          },
        },
        dentro,
      ),
    );
  }
  function pezzo(r, campo) {
    const pr = figlio(r, 'rPr'),
      p = n => figlio(pr, n),
      sz = val(p('sz')) / 2 || corpoPt,
      f = val(p('rFonts'), 'ascii'),
      stretto = +(val(p('w')) || 100),
      ev = val(p('highlight')),
      stile = {
        fontSize: px(sz),
        fontFamily: f ? caratteri(f) : '',
        fontWeight: p('b') ? 700 : '',
        fontStyle: p('i') ? 'italic' : '',
        textDecoration: [p('u') && 'underline', p('strike') && 'line-through'].filter(Boolean).join(' '),
        color: p('color') ? '#' + val(p('color')) : '',
        ...(val(p('vertAlign')) === 'superscript' && { fontSize: px(sz * 0.65), verticalAlign: px(sz * 0.33), lineHeight: 0 }),
        background: ev ? EVIDENZIA[ev] || ev : p('shd') ? '#' + val(p('shd'), 'fill') : '',
      };
    let testo = '';
    const fuori = [];
    for (const c of r.children) {
      if (c.localName === 't') testo += campo || c.textContent;
      else if (c.localName === 'tab') testo += '\t';
      else if (c.localName === 'br') testo += '\n';
      else if (ripetendo) continue;
      else if (c.localName === 'drawing') fuori.push(disegno(c));
      else if (c.localName === 'AlternateContent') fuori.push(disegno(tutti(c, 'drawing')[0]));
    }
    // spazio fra le lettere, più i caratteri stretti (w:w): si toglie a ogni lettera la sua parte della larghezza vera del testo
    const aria = pt(val(p('spacing'))) + (stretto < 100 && testo ? (stretto / 100 - 1) * larghezzaMedia(testo, stile, f || font) : 0);
    if (aria) stile.letterSpacing = px(aria);
    return testo ? [h('span', { style: stile }, testo), ...fuori] : fuori;
  }
  function paragrafo(p) {
    const pr = figlio(p, 'pPr'),
      sp = figlio(pr, 'spacing'),
      ind = figlio(pr, 'ind'),
      num = figlio(pr, 'numPr'),
      riga = val(sp, 'line'),
      prima = pt(val(ind, 'firstLine')) - pt(val(ind, 'hanging')),
      sz = val(tutti(pr || p, 'sz')[0]) / 2 || corpoPt,
      bordi = figlio(pr, 'pBdr'),
      ombra = val(figlio(pr, 'shd'), 'fill'),
      bordo = lato => {
        const b = figlio(bordi, lato);
        return b ? { aria: +val(b, 'space') || 0, stile: `${Math.max(0.5, +val(b, 'sz') / 8)}px solid #${val(b, 'color')}` } : { aria: 0, stile: '' };
      },
      [sopra, sotto] = [bordo('top'), bordo('bottom')],
      sporge = bordi || ombra ? pt(val(ind, 'left')) + Math.min(0, prima) : 0; // la linea comincia dove comincia il testo
    const pezzi = figli(p).flatMap(c =>
      c.localName === 'r'
        ? pezzo(c)
        : c.localName === 'hyperlink'
          ? figli(c, 'r').flatMap(r => pezzo(r))
          : c.localName === 'fldSimple'
            ? figli(c).flatMap(r => pezzo(r, String(/NUMPAGES/.test(val(c, 'instr')) ? quante : pagina)))
            : [],
    );
    // tabulazioni: ogni pezzo dopo la prima comincia (o finisce, se la fermata è a destra) alla sua fermata
    const fermate = figli(figlio(pr, 'tabs'), 'tab').map(t => [val(t), pt(val(t, 'pos'))]);
    if (fermate.length && pezzi.some(x => x.textContent === '\t')) {
      const parti = [[]];
      for (const x of pezzi)
        if (x.textContent === '\t' && parti.length <= fermate.length) parti.push([]);
        else parti.at(-1).push(x);
      pezzi.splice(
        0,
        pezzi.length,
        ...parti[0],
        ...parti.slice(1).map((q, k) => {
          const [verso, dove] = fermate[k],
            st = {
              position: 'absolute',
              left: px(dove - sporge),
              top: px(bordi || ombra ? sopra.aria : pt(val(sp, 'before'))),
              textIndent: 0,
              whiteSpace: 'nowrap',
            };
          return h('span', { style: verso === 'right' ? { ...st, transform: 'translateX(-100%)' } : st }, q);
        }),
      );
      if (!parti[0].length) pezzi.unshift('\u200b');
    }
    const tinta = val(figlio(figlio(pr, 'rPr'), 'color')); // il segno dell'elenco ha il colore del segno di paragrafo
    if (num)
      pezzi.unshift(
        h(
          'span',
          { style: { display: 'inline-block', minWidth: px(-prima), textIndent: 0, fontSize: px(sz), color: tinta ? '#' + tinta : '' } },
          segno(num) + (prima ? '' : ' '),
        ),
      );
    return h(
      'p',
      {
        style: {
          paddingTop: px(pt(val(sp, 'before'))),
          paddingLeft: px(pt(val(ind, 'left'))),
          [pt(val(ind, 'right')) < 0 ? 'marginRight' : 'paddingRight']: px(pt(val(ind, 'right'))),
          textIndent: px(prima),
          textAlign: GIUSTEZZA[val(figlio(pr, 'jc'))] || '',
          // giustificando, Word stringe un poco gli spazi pur di far stare un'altra parola nella riga
          wordSpacing: val(figlio(pr, 'jc')) === 'both' ? '-.04em' : '',
          lineHeight: val(sp, 'lineRule') === 'exact' ? px(pt(riga)) : riga ? 'normal' : interlinea * 1.17,
          fontSize: px(sz),
          ...(fermate.length && { position: 'relative' }),
          ...((bordi || ombra) && {
            background: ombra ? '#' + ombra : '',
            marginTop: px(pt(val(sp, 'before'))),
            marginLeft: px(sporge),
            marginRight: px(pt(val(ind, 'right'))),
            padding: `${sopra.aria}px 0 ${sotto.aria}px ${Math.max(0, -prima)}px`,
            borderTop: sopra.stile,
            borderBottom: sotto.stile,
          }),
        },
      },
      pezzi.length ? pezzi : '\u200b',
    );
  }
  function tabella(t) {
    const pr = figlio(t, 'tblPr'),
      colonne = figli(figlio(t, 'tblGrid')).map(c => pt(val(c, 'w'))),
      aperte = new Map(); // colonna → la cella che continua nelle righe sotto (vMerge)
    const righe = figli(t, 'tr').map(tr => {
      let col = 0;
      const alta = pt(val(tutti(figlio(tr, 'trPr'), 'trHeight')[0]));
      const celle = figli(tr, 'tc').map(tc => {
        const cp = figlio(tc, 'tcPr'),
          largo = +(val(figlio(cp, 'gridSpan')) || 1),
          unita = figlio(cp, 'vMerge'),
          qui = col;
        col += largo;
        if (unita && !val(unita)) {
          const sopra = aperte.get(qui);
          if (sopra) sopra.rowSpan++;
          return null;
        }
        const bordi = figlio(cp, 'tcBorders'),
          fondo = val(figlio(cp, 'shd'), 'fill'),
          stile = { background: fondo ? '#' + fondo : '', verticalAlign: val(figlio(cp, 'vAlign')) === 'center' ? 'middle' : val(figlio(cp, 'vAlign')) || '' };
        for (const lato of ['Top', 'Right', 'Bottom', 'Left']) {
          const b = figlio(bordi, lato.toLowerCase());
          if (val(b) === 'single') stile['border' + lato] = `${Math.max(0.5, +val(b, 'sz') / 8)}px solid #${val(b, 'color')}`;
        }
        const td = h('td', { colSpan: largo, style: stile }, blocchi(tc));
        if (unita) aperte.set(qui, td);
        return td;
      });
      return h('tr', { style: { height: px(alta) } }, celle);
    });
    return h(
      'table',
      { style: { width: px(colonne.reduce((a, b) => a + b, 0)), marginLeft: px(pt(val(figlio(pr, 'tblInd'), 'w'))) } },
      h(
        'colgroup',
        {},
        colonne.map(w => h('col', { style: { width: px(w) } })),
      ),
      h('tbody', {}, righe),
    );
  }
  const blocchi = n => figli(n).flatMap(c => (c.localName === 'p' ? paragrafo(c) : c.localName === 'tbl' ? tabella(c) : []));
  // un paragrafo che passa alla pagina (o alla colonna) dopo ha il salto dentro: a video sono due pezzi, il secondo senza rientro né numero
  const salto = r => tutti(r, 'br').find(b => ['page', 'column'].includes(val(b, 'type')));
  const spezza = (p, capo = figlio(figlio(p, 'pPr'), 'pageBreakBefore') && 'page') => {
    const k = p.localName === 'p' ? figli(p).findIndex(salto) : -1;
    if (k < 0) return [{ p, capo }];
    const verso = val(salto(figli(p)[k]), 'type'),
      prima = p.cloneNode(true),
      dopo = p.cloneNode(true),
      pr = figlio(dopo, 'pPr'),
      comincia = !figli(prima)
        .slice(0, k)
        .some(x => x.localName !== 'pPr');
    figli(prima)
      .slice(k)
      .forEach(x => x.remove());
    figli(dopo)
      .slice(0, k + 1)
      .forEach(x => x !== pr && x.remove());
    if (comincia) return spezza(dopo, verso); // il salto è la prima cosa del paragrafo: il paragrafo comincia di là, intero
    figlio(pr, 'numPr')?.remove();
    const NS = p.namespaceURI,
      ind = figlio(pr, 'ind');
    for (const a of ['firstLine', 'hanging']) ind?.removeAttributeNS(NS, a);
    figlio(pr, 'spacing')?.setAttributeNS(NS, 'w:before', '0');
    return [{ p: prima, capo }, ...spezza(dopo, verso)];
  };
  // una pagina del PDF = una pagina di Word: ogni salto apre un foglio nuovo. Una sezione nuova pure (pagine in orizzontale o di
  // un'altra misura), a meno che non continui sulla stessa pagina: allora è una fascia, da sola o a colonne, sotto quella di prima
  const gruppi = [],
    fogli = [],
    sezioni = [[]];
  for (const c of figli(corpo)) {
    const fine = c === sezione ? c : figlio(figlio(c, 'pPr'), 'sectPr');
    if (c !== sezione) sezioni.at(-1).push(...spezza(c));
    if (!fine) continue;
    sezioni.at(-1).s = fine;
    sezioni.push([]);
  }
  for (const sez of sezioni.slice(0, -1)) {
    const cols = figli(figlio(sez.s, 'cols'), 'col').map(c => ['w', 'space'].map(a => pt(val(c, a)))),
      fascia = () => gruppi.at(-1).push({ cols, colonne: [[]] }),
      foglio = () => {
        gruppi.push([]);
        fogli.push({ dim: misura(figlio(sez.s, 'pgSz')), M: lati(figlio(sez.s, 'pgMar')) });
        fascia();
      };
    if (!gruppi.length || val(figlio(sez.s, 'type')) !== 'continuous') foglio();
    else fascia();
    sez.forEach(({ p, capo }, i) => {
      const qui = gruppi.at(-1).at(-1).colonne;
      if (capo === 'page' && (i || qui.length > 1)) foglio();
      else if (capo === 'column') qui.push([]);
      gruppi.at(-1).at(-1).colonne.at(-1).push(p);
    });
  }
  const corre = xs => xs.flatMap(c => (c.localName === 'tbl' ? tabella(c) : paragrafo(c)));
  const disegnaFascia = ({ cols, colonne }) =>
    cols.length < 2
      ? corre(colonne.flat())
      : h(
          'div',
          { class: 'fw-colonne' },
          colonne.map((c, i) => h('div', { style: { width: px(cols[i]?.[0] || 0), marginRight: px(cols[i]?.[1] || 0) } }, corre(c))),
        );
  quante = gruppi.length;
  const prima = +(val(figlio(primaSezione, 'pgNumType'), 'start') || 1);
  const ripetuto = (x, lato, W, M) => {
    if (!x) return null;
    ripetendo = true;
    const righe = blocchi(x.documentElement);
    ripetendo = false;
    return h(
      'div',
      {
        style: { position: 'absolute', [lato]: px(pt(val(margini, lato === 'top' ? 'header' : 'footer'))), left: px(M.left), width: px(W - M.left - M.right) },
      },
      righe,
    );
  };
  const disegni = x => (x ? tutti(x, 'AlternateContent').map(a => disegno(tutti(a, 'drawing')[0])) : []);
  return {
    W,
    H,
    font,
    pagine: gruppi.map((g, i) => {
      pagina = i + prima;
      const {
        dim: [W, H],
        M,
      } = fogli[i];
      return h(
        'div',
        {
          class: 'fw-pagina',
          style: {
            width: px(W),
            minHeight: px(H),
            padding: `${M.top}px ${M.right}px ${M.bottom}px ${M.left}px`,
            fontFamily: caratteri(font),
            fontSize: px(corpoPt),
          },
        },
        // prima pagina diversa (titlePg): intestazione e piè di pagina cominciano dalla seconda
        ...(i || !primaDiversa ? [...disegni(testa), ripetuto(testa, 'top', W, M), ripetuto(piede, 'bottom', W, M)] : []),
        g.flatMap(disegnaFascia),
      );
    }),
    chiudi: () => foto.forEach(u => URL.revokeObjectURL(u)),
  };
}
/* il foglio alla misura giusta: la pagina (in punti) dentro un riquadro largo w pixel; se il testo è più lungo del foglio, il
   riquadro lo segue */
export const riquadroFoglio = pagina => h('div', { class: 'fw-foglio' }, pagina);
export function misuraFoglio(riquadro, w) {
  const p = riquadro.firstChild,
    k = w / p.offsetWidth;
  p.style.transform = `scale(${k})`;
  riquadro.style.width = w + 'px';
  riquadro.style.height = p.offsetHeight * k + 'px';
}
