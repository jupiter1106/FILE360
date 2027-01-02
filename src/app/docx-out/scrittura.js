import { clamp } from '../avvio.js';
import { esc, inkW, isVertLine, median, textW } from '../docx-out.js';
import { colsXml, corsieDi, layoutColonne, misureColonne, pariRientro, segnaposto } from './colonne.js';
import { ombreDaFondi } from './fondi.js';
import { bordiDaLinee, filettiDelleNote, filettoXml, lineeCorrenti, segnoXml, spazioBordo } from './linee.js';
import { stringiScritte } from './modulo.js';
import { altezzaTabella, carattereQui, contaRighe, correnteXml, piediIsolati, separaCorrenti } from './pagine.js';
import {
  boxXml,
  fermate,
  layoutPage,
  paraXml,
  pezziColonna,
  picXml,
  rPr,
  scritteXml,
  seguitoDiPagina,
  shapeXml,
  sideBoxXml,
  snapColor,
  snapSizes,
  tw,
} from './paragrafi.js';
import { tabelleLibere } from './tabelle-libere.js';
import { JSZip, librerie } from '../librerie.js';
import { TextStyle } from '../text-style.js';
/* DocxOut: scrittura del .docx (pagine, elenchi, tabelle, regioni speciali, testo verticale) */
/* pages: [{ w, h, lines, images, tables }]  →  Uint8Array (.docx) */
export async function build(pages, { font = 'auto', title = '', overlap = 'behind' } = {}) {
  await librerie('lexicon').catch(() => {}); // riunisce le parole spezzate a fine riga; senza, restano come sono
  for (const pg of pages)
    try {
      tabelleLibere(pg, corsieDi(pg));
    } catch (e) {
      console.warn('tabelle senza linee', e);
    }
  // carattere e dimensione misurati sulle scansioni: decisione su tutto il documento (o pagina per pagina in un fascicolo di documenti diversi)
  const perPagina = [],
    allWords = [];
  for (const pg of pages) {
    const lms = new Set();
    perPagina.push(lms);
    for (const l of pg.lines)
      for (const w of l.words) {
        allWords.push(w);
        if (w.lm) lms.add(w.lm);
      }
    for (const t of pg.tables || [])
      for (const c of t.cells)
        for (const r of c.rows || [])
          for (const w of r.words) {
            allWords.push(w);
            if (w.lm) lms.add(w.lm);
          }
  }
  if (perPagina.some(v => v.size)) {
    TextStyle.decidePagine(perPagina.map(v => [...v]));
    for (const w of allWords)
      if (w.lm) {
        w.font = w.lm.fam;
        if (w.lm.size) w.size = clamp(w.lm.size, 5, 72);
      }
    for (const pg of pages) {
      const ls = [...pg.lines].sort((a, b) => a.base - b.base);
      ls.forEach((l, k) => {
        const lm = l.words[0]?.lm;
        if (!lm || lm.nC >= 2) return;
        const prev = ls[k - 1],
          pl = prev?.words.find(w => w.lm && w.lm.nC >= 2)?.lm;
        if (pl && l.base - prev.base < (prev.size || 12) * 2 && Math.abs(l.x0 - prev.x0) < 30 && (!lm.xh || !pl.xh || Math.abs(lm.xh / pl.xh - 1) < 0.12))
          for (const w of l.words)
            if (w.lm === lm) {
              w.font = pl.fam;
              if (pl.size) w.size = clamp(pl.size, 5, 72);
            }
      });
      for (const l of pg.lines) {
        const ss = l.words.filter(w => w.size).map(w => w.size);
        if (ss.length) l.size = median(ss);
      }
    }
  }
  // corpo dalla larghezza delle parole: con il carattere giusto, una parola di 5-6 lettere misura il corpo meglio dell'altezza
  // delle lettere (pochi pixel). Vale solo se le due misure concordano (entro il 12%): con un carattere sbagliato resta l'altezza.
  for (const pg of pages)
    for (const l of pg.esatto ? [] : pg.lines) {
      const est = [];
      for (const w of l.words) {
        if (!w.font || !w.size || w.x1 == null || !/^\p{L}{4,}$/u.test(w.t || '')) continue;
        const nat = inkW(w.t, w.font, 1, w.b, w.i);
        if (nat > 0) est.push((w.x1 - w.x0) / nat);
      }
      if (est.length < 2) continue;
      const e = median(est),
        cur = median(l.words.filter(w => w.size).map(w => w.size));
      if (cur && Math.abs(e / cur - 1) < 0.12) {
        for (const w of l.words) if (w.size) w.size = clamp((w.size * e) / cur, 5, 72);
        l.size = e;
      }
    }
  snapSizes(pages);
  // carattere prevalente del documento
  const famN = {};
  for (const pg of pages) for (const l of pg.lines) for (const w of l.words) if (w.font) famN[w.font] = (famN[w.font] || 0) + (w.t || '').length;
  const docFont = font !== 'auto' ? font : Object.entries(famN).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Times New Roman';
  const running = separaCorrenti(pages),
    fisse = lineeCorrenti(pages, running.senzaPrima);
  pages.forEach(piediIsolati);
  const lays = pages.map(pg => {
    const tables = (pg.tables || []).map(tablePara),
      opts = { overlap, h: pg.h };
    return { pg, lay: layoutColonne(pg, tables, opts) || layoutPage(pg.lines, pg.images || [], tables, opts) };
  });
  const numbering = listsOf(
    lays.flatMap(x => x.lay.paras),
    docFont,
  );
  const withText = lays.filter(x => x.lay.paras.length);
  const ref = withText[0]?.lay || lays[0].lay;
  // formati di pagina: quello più usato vale per il documento; le pagine girate in orizzontale (o molto più grandi o piccole) hanno
  // la loro sezione di Word con il loro foglio e i loro margini. Sul foglio delle altre uscivano tagliate
  const formati = [];
  for (const x of lays) {
    const { w, h } = x.pg,
      o = formati.find(q => Math.abs(w / q.w - 1) < 0.15 && Math.abs(h / q.h - 1) < 0.15);
    if (o) o.lays.push(x);
    else formati.push({ w, h, lays: [x] });
  }
  for (const o of formati) Object.assign(o, { w: median(o.lays.map(x => x.pg.w)) || 595, h: median(o.lays.map(x => x.pg.h)) || 842 });
  const principale = [...formati].sort((a, b) => b.lays.length - a.lays.length)[0],
    formatoDi = x => formati.find(o => o.lays.includes(x));
  // margini dalle pagine di testo, pesate per quanto testo hanno: una pagina con due righe (la copia di un documento,
  // un allegato) non sposta i margini delle pagine vere
  const chars = x => x.lay.paras.reduce((t, p) => t + (p.rows || []).reduce((u, r) => u + r.words.reduce((v, w) => v + (w.t ? w.t.length : 0), 0), 0), 0) + 1;
  const wmed = (testi, f) => {
    const a = testi
      .map(x => [f(x), chars(x)])
      .filter(v => Number.isFinite(v[0]))
      .sort((p, q) => p[0] - q[0]);
    const tot = a.reduce((t, v) => t + v[1], 0);
    let c = 0;
    for (const [v, w] of a) {
      c += w;
      if (c >= tot / 2) return v;
    }
    return null;
  };
  // testo in una colonna più stretta (a sinistra in una pagina, a destra nell'altra): i margini sono quelli della più larga, le altre
  // pagine hanno i loro rientri
  const largo = v => (Number.isFinite(v) ? v : null);
  const fianchi = o => {
    const testi = o.lays.filter(x => x.lay.paras.length),
      totale = testi.reduce((t, x) => t + chars(x), 0),
      piene = testi.filter(x => chars(x) > (totale / testi.length) * 0.4);
    // le pagine a colonne non hanno rientri verso l'esterno: il margine è quello della colonna più a sinistra (o più a destra)
    const aColonne = k => testi.filter(x => x.lay.fasce).map(x => x.lay[k]);
    o.mL = clamp(Math.min(wmed(testi, x => x.lay.L) || 56, (largo(Math.min(...piene.map(x => x.lay.L))) ?? 56) + 12, ...aColonne('L')), 28, o.w / 3);
    o.mR = clamp(o.w - Math.max(wmed(testi, x => x.lay.R) || o.w - 56, (largo(Math.max(...piene.map(x => x.lay.R))) ?? 0) - 12, ...aColonne('R')), 28, o.w / 3);
  };
  formati.forEach(fianchi);
  // margini: in alto il testo più alto delle pagine, in basso una riserva (al più 36 pt) perché il flusso non trabocchi
  const stile = (w, size) =>
    rPr(
      { b: w.b, i: w.i, color: w.esatto ? w.color : snapColor(w.color), font: w.font || null, size: w.size || size },
      { font: docFont, forceFont: font !== 'auto' ? font : null },
    );
  let testa = running.top.length ? correnteXml(running.top, 'top', principale.h, principale, stile) : null;
  // linee di tutte le pagine senza un'intestazione di testo: ne fa le veci un paragrafo di un punto
  if (fisse.length)
    testa ||= {
      xml: '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>',
      distanza: 8,
      fine: 9,
    };
  const piede = running.bottom.length ? correnteXml(running.bottom, 'bottom', principale.h, principale, stile) : null;
  for (const o of formati) {
    const testi = o.lays.filter(x => x.lay.paras.length);
    o.mT = clamp(Math.max(Math.min(...testi.map(x => x.lay.top)) - 4 || 56, (testa?.fine || 0) + 1), 14, o.h / 4);
    // in basso vale la pagina più piena, così nessuna pagina deve stringersi per un margine più largo del suo
    const fondo = Math.max(...testi.map(x => Math.max(x.lay.bottom, ...x.lay.paras.filter(p => p.fermo != null).map(p => p.images[0].bottom - 4))));
    o.mB = clamp(Math.max(Math.min(o.h - fondo - 6, 36) || 36, piede?.fine || 0), 10, o.h / 4);
  }
  const bodies = withText.map(x => x.lay.body),
    body = Math.round((median(bodies) || 12) * 2) / 2;
  const lineFactor = /times|georgia|garamond|cambria|book/i.test(docFont) ? 1.15 : /calibri/i.test(docFont) ? 1.22 : /courier/i.test(docFont) ? 1.13 : 1.15;
  const ctx = { media: [], imgN: 0, font: docFont, forceFont: font !== 'auto' ? font : null, lineFactor, kinds: {}, overlap, body, links: [] };
  if (fisse.length) testa.xml = testa.xml.replace('</w:p>', `${fisse.map(l => segnoXml(ctx, l)).join('')}</w:p>`);
  const textW_ = W => textW(W.t, ctx.forceFont || W.font || docFont, W.size, W.b, W.i);
  // quanto è largo nel PDF un carattere rispetto a quello con cui si scriverà
  const proporzioni = new Map();
  const proporzione = f => {
    if (!f || proporzioni.has(f)) return proporzioni.get(f) ?? 1;
    const q = [];
    for (const pg of pages)
      if (pg.esatto)
        for (const l of pg.lines)
          for (const w of l.words) if (w.font === f && !w.b && !w.i && q.length < 400 && /^\p{L}{5,}$/u.test(w.t || '')) q.push((w.x1 - w.x0) / textW_(w));
    proporzioni.set(f, q.length >= 10 ? median(q) : 1);
    return proporzioni.get(f);
  };
  const xml = [];
  // interlinea, larghezza dei caratteri e numero di righe di un paragrafo largo `avail`
  const preparaTesto = (p, lay, avail) => {
    p.stacco = p.before;
    // interlinea esatta: il passo misurato (paragrafi di più righe) o quello della pagina; la riga di base cade a 0,8 dell'interlinea
    const sz = p.size || body;
    p.lineH0 =
      p.rows.length > 1 && p.pitch
        ? clamp(p.pitch, sz * 1.0, sz * 3)
        : Math.abs(sz / (lay.body || sz) - 1) <= 0.15
          ? clamp(lay.pitch || sz * 1.15, sz * 1.0, sz * 1.6)
          : sz * 1.17;
    // righe più larghe nel carattere del Word che nell'originale: caratteri leggermente stretti, così gli a capo restano quelli
    let worst = 1;
    p.rows.forEach((r, k) => {
      const ws = r.words.filter(w => w.t);
      // riga a colonne: ogni pezzo deve finire prima di quello dopo, altrimenti la tabulazione salta alla fermata successiva
      const zz = p.tabs?.length ? pezziColonna(r) : [];
      if (zz.length > 1) {
        const nat = z => z.words.reduce((t, w) => t + (w.t ? textW_({ ...w, size: w.size || sz }) + (w.size || sz) * 0.25 : 0), 0);
        for (let q = 0; q < zz.length - 1; q++) {
          const n = nat(zz[q]),
            poi = p.tabs[q]?.[0] === 'right' ? zz[q + 1].x1 - nat(zz[q + 1]) : zz[q + 1].x0;
          if (n > 0 && poi > zz[q].x0) worst = Math.min(worst, (poi - zz[q].x0 - 1) / n);
        }
        // l'ultimo pezzo sta entro il margine, altrimenti andrebbe a capo da solo
        const z = zz[zz.length - 1],
          n = nat(z);
        if (p.finoA && n > 0 && p.tabs[zz.length - 2]?.[0] !== 'right' && p.finoA > z.x0) worst = Math.min(worst, (p.finoA - z.x0) / n);
        return;
      }
      if (ws.length < 2 || r.words.some(w => w.tab || w.img)) return;
      const nat = ws.reduce((t, w) => t + textW_(w), 0) + (ws.length - 1) * textW(' ', ctx.forceFont || ws[0].font || docFont, ws[0].size || sz);
      const room = k < p.rows.length - 1 ? r.x1 - r.x0 : Math.max(r.x1 - r.x0, avail - p.ind - (k === 0 ? p.first || 0 : 0));
      if (nat > 0) worst = Math.min(worst, room / nat);
    });
    // il carattere qui manca e il suo sostituto è più largo: tutti i paragrafi si stringono allo stesso modo, non solo quelli pieni
    const pari = proporzione(p.rows.flatMap(r => r.words).find(w => w.t && w.font)?.font);
    if (pari < 0.97 && worst < 1.02) worst = clamp(worst, Math.max(0.75, pari - 0.04), pari);
    if (worst < 0.995) {
      const n = Math.max(1, median(p.rows.map(r => r.words.reduce((t, w) => t + (w.t ? w.t.length + 1 : 0), 0))));
      const lack = (1 - worst) * median(p.rows.map(r => r.x1 - r.x0)); // pt da recuperare sulla riga
      if (worst >= 0.97) p.condense = Math.min(20, Math.ceil((lack / n) * 20 + 0.5));
      else p.scale = Math.max(75, Math.floor(worst * 99));
    }
    // gli a capo che farà Word: se vengono più righe che nel PDF i caratteri si stringono ancora un poco, poi si contano quelle vere
    const misura = { avail, font: docFont, forceFont: ctx.forceFont };
    p.righe = contaRighe(p, misura);
    for (let c = p.condense || 0; !p.scale && p.righe > p.rows.length && c < 8;) {
      p.condense = c += 2;
      p.righe = contaRighe(p, misura);
    }
    const manca = p.rows.some(r => r.words.some(w => w.t && !carattereQui(ctx.forceFont || w.font || docFont)));
    p.righeMax = Math.max(p.righe, manca ? contaRighe(p, { ...misura, piu: 1.08 }) : 0);
  };
  // riquadro colorato: casella ancorata alla pagina col suo testo in paragrafi veri; se non ci sta, si stringono le interlinee
  const riquadroXml = (im, dy) => {
    const lay = layoutPage(im.side, [], []),
      largo = im.x1 - im.x0 - Math.max(2, lay.L - im.x0) - 2,
      scarto = { dx: ctx.dx, shiftAbs: ctx.shiftAbs };
    for (const p of lay.paras) preparaTesto(p, lay, largo);
    const piano = f => {
      let y = im.top;
      for (const p of lay.paras) {
        p.lineH = Math.max((p.size || body) * 0.98, p.lineH0 * f);
        p.before = Math.max(0, im.top + (p.rows[0].base - im.top) * f - 0.8 * p.lineH - y);
        y += p.before + p.righeMax * p.lineH;
      }
      return y;
    };
    let f = 1;
    while (piano(f) > im.bottom && f > 0.8) f -= 0.02;
    const xmlTesto = lay.paras.map(p => paraXml(p, ctx)).join('');
    Object.assign(ctx, scarto);
    return shapeXml(ctx, {
      x0: im.x0,
      y0: im.top + dy,
      w: im.x1 - im.x0,
      h: im.bottom - im.top,
      ins: [Math.max(2, lay.L - im.x0), 0, 2, 0],
      aCapo: true,
      fondo: im.tinta,
      body: xmlTesto,
      name: 'Riquadro',
      descr: 'Testo del riquadro colorato del documento originale',
    });
  };
  // la prima pagina senza numero (copertina) resta senza: intestazione e piè cominciano dalla seconda
  const copertina = running.senzaPrima;
  const hdrRef = (testa ? '<w:headerReference w:type="default" r:id="rIdH1"/>' : '') + (piede ? '<w:footerReference w:type="default" r:id="rIdF1"/>' : '');
  const sezioneXml = ({ foglio: o, colonne, continua, prima }) =>
    `<w:sectPr>${hdrRef}${continua ? '<w:type w:val="continuous"/>' : ''}<w:pgSz w:w="${tw(o.w)}" w:h="${tw(o.h)}"${o.w > o.h ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(o.mT)}" w:right="${tw(o.mR)}" w:bottom="${tw(o.mB)}" w:left="${tw(o.mL)}" ` +
    `w:header="${tw(testa?.distanza ?? 22.7)}" w:footer="${tw(piede?.distanza ?? 22.7)}" w:gutter="0"/>` +
    `${prima && running.inizio != null && running.inizio !== 1 ? `<w:pgNumType w:start="${running.inizio}"/>` : ''}${colsXml(colonne)}${prima && copertina ? '<w:titlePg/>' : ''}</w:sectPr>`;
  // la sezione in corso: un foglio e le sue colonne (null = testo a tutta larghezza). La pagina e le fasce che ne vogliono altre la chiudono
  let sezione = { foglio: formatoDi(lays[0]), colonne: null, continua: false, prima: true };
  const cambiaSezione = (foglio, colonne, continua, alto = 0) => {
    const fine = sezioneXml(sezione),
      ultimo = xml.at(-1) || '',
      k = ultimo.includes('<w:sectPr>') ? -1 : ultimo.indexOf('</w:pPr>', ultimo.startsWith('<w:tbl>') ? ultimo.lastIndexOf('</w:tbl>') : 0);
    // la fine della sezione sta nell'ultimo paragrafo, se c'è: nessuna riga vuota in più. Lo spazio fino alla fascia dopo è il suo «dopo»;
    // se è tanto lo fa un paragrafo con uno spazio dentro (vuoto, qualche programma lo toglierebbe con la sua altezza)
    if (k < 0 || alto > 40) xml.push(segnaposto(1, alto ? '<w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:t xml:space="preserve"> </w:t></w:r>' : ''));
    const v = xml.at(-1),
      q = v.indexOf('</w:pPr>', v.startsWith('<w:tbl>') ? v.lastIndexOf('</w:tbl>') : 0),
      [lato, m] = k < 0 || alto > 40 ? ['before', alto - 1] : ['after', alto],
      r = v.lastIndexOf(`w:${lato}="0"`, q);
    xml[xml.length - 1] = `${alto > 1 ? `${v.slice(0, r)}w:${lato}="${tw(m)}"${v.slice(r + lato.length + 6, q)}` : v.slice(0, q)}${fine}${v.slice(q)}`;
    sezione = { foglio, colonne, continua, prima: false };
  };
  // il paragrafo che continua nella pagina (o nella colonna) dopo è uno solo, con il salto dentro
  const scriviSeguito = (p, salto, ancore = '') => {
    const unito = xml.pop(),
      stacco = /[-\u00AD]$/.test(p.seguito.rows.at(-1).words.at(-1).t || '') ? '' : '<w:r><w:t xml:space="preserve"> </w:t></w:r>';
    xml.push(`${unito.slice(0, -'</w:p>'.length)}${stacco}<w:r><w:br w:type="${salto}"/></w:r>${ancore}${scritteXml(p, ctx)}</w:p>`);
  };
  const geometrie = new Map(); // le misure delle colonne già usate, per foglio
  lays.forEach((x, pi) => {
    const { lay } = x,
      foglio = formatoDi(x),
      { w: pw, h: ph, mL, mR, mT, mB } = foglio;
    if (!geometrie.has(foglio)) geometrie.set(foglio, []);
    for (const f of lay.fasce || []) f.misure = f.colonne ? misureColonne(f, foglio, geometrie.get(foglio)) : null;
    // una frase che passa alla colonna dopo resta un paragrafo solo, con l'interruzione di colonna dentro
    for (const f of lay.fasce || [])
      for (const [i, z] of f.zone.entries())
        if (i && z.lay.paras.length && pariRientro(f.zone[i - 1], z) && seguitoDiPagina(f.zone[i - 1].lay, z.lay)) {
          z.lay.paras[0].seguito = f.zone[i - 1].lay.paras.at(-1);
          f.unita = true;
        }
    // la pagina comincia nella sezione di quella prima, se ha lo stesso foglio e le stesse colonne. Colonne con una frase a cavallo
    // cominciano alla stessa altezza: lo spazio sopra lo fa un paragrafo a tutta larghezza
    const prima = lay.fasce?.[0],
      giu = prima?.unita && Math.min(...prima.zone.map(z => z.lay.top)) - mT > 6,
      inCima = (!giu && prima?.misure) || null,
      stessa = pi > 0 && sezione.foglio === foglio && sezione.colonne === inCima;
    if (!pi) sezione.colonne = inCima;
    else if (!stessa) cambiaSezione(foglio, inCima, false);
    ctx.dx = 0; // le figure e le caselle stanno al loro posto nella pagina, come il testo
    ctx.shiftAbs = lay.L - mL;
    // una pagina sorgente = una pagina Word: ogni pagina parte con un paragrafo di 1 pt che porta il salto pagina
    // e tiene ancorate (alla pagina, posizione originale) immagini e caselle di testo
    // se comincia con il seguito di una frase della pagina prima, il paragrafo resta uno solo: il salto pagina gli sta dentro
    const [finisce, comincia] = [lays[pi - 1]?.lay.paras.at(-1)?.zona, lay.paras[0]?.zona],
      coda = finisce?.lay || lays[pi - 1]?.lay,
      pari = !(finisce?.fascia.misure && comincia?.fascia.misure) || pariRientro(finisce, comincia),
      seguito = stessa && pari && seguitoDiPagina(coda, comincia?.lay || lay) ? coda.paras.at(-1) : null,
      linee = x.pg.linee || [],
      fondi = x.pg.fondi || [],
      porta = !seguito && (pi > 0 || lay.floats.length || linee.length || fondi.length || !lay.paras.length),
      y0 = mT + (porta ? 1 : 0);
    if (seguito) lay.paras[0].seguito = seguito;
    // dove sta il testo di un paragrafo: la pagina, o la sua colonna (da x0 a x1)
    const intera = { x0: mL, x1: pw - mR, lay },
      postoDi = p => {
        const m = p.zona?.fascia.misure?.[p.zona.i];
        return m ? { ...m, lay: p.zona.lay, stretta: true } : p.zona ? { ...intera, lay: p.zona.lay } : intera;
      };
    lay.paras.forEach(p => {
      const { x0, x1, lay: suo, stretta } = postoDi(p);
      if (p.kind === 'text' || p.kind === 'img') {
        const shift = suo.L - x0, // allinea i rientri al margine del documento
          resta = x1 - suo.R;
        p.destra = resta > (stretta ? 4 : 14) ? resta - (stretta ? 2 : 0) : 0;
        p.ind = Math.max(0, (p.ind || 0) + (p.align === 'left' || p.align === 'both' || shift > 14 ? shift : 0));
        if (p.ind < 2) p.ind = 0;
        // titolo che comincia più a sinistra della colonna di testo della sua pagina
        const da = p.kind === 'text' && !p.rows[0].colRemap && p.align === 'left' ? p.rows[0].x0 : null;
        if (da != null && da < suo.L - 14) p.ind = Math.max(0, da - x0);
        // figura sola nella sua fascia: dove sta nel PDF, anche più a sinistra del testo
        if (p.fermo != null) Object.assign(p, { ind: p.fermo - x0, destra: Math.min(0, x1 - p.images[0].x1) });
      }
      if (p.kind === 'text') {
        // righe a colonne: ogni pezzo alla sua posizione nella pagina, partendo da sinistra (non centrate né appoggiate a destra)
        const rc = p.rows.find(r => pezziColonna(r).length > 1);
        if (rc) {
          if (p.rows.length === 1 && !p.marker) Object.assign(p, { align: 'left', ind: Math.max(0, p.rows[0].x0 - x0), first: 0 });
          else if (p.align === 'both') p.align = 'left';
          p.tabs = fermate(rc, x0);
          p.destra = 0;
          p.finoA = x1;
        }
        if (p.seguito) Object.assign(p, { ind: p.seguito.ind, first: 0, destra: p.seguito.destra, tabs: null });
        p.avail = x1 - x0;
        preparaTesto(p, suo, p.avail - (p.destra || 0));
      } else if (p.kind === 'table') {
        // altezza prevista: righe della griglia, o il testo delle celle se è più alto
        p.tHof = k => altezzaTabella(p.t, k, { font: docFont, forceFont: ctx.forceFont, pari: proporzione });
        p.tScale = 1;
        p.tH = p.tHof(1);
      }
    });
    // il filetto fra due colonne lette una dopo l'altra passerebbe in mezzo alle righe
    const colonne = lay.paras.flatMap(p => p.rows || []).filter(r => r.colRemap),
      fra = l => l.ritta && l.x0 > lay.L + 10 && l.x1 < lay.R - 10 && colonne.some(r => r.base > l.y0 && r.base < l.y1);
    // e un riquadro accanto a quelle righe, diventate larghe quanto la pagina, col suo fondo le coprirebbe
    for (const im of lay.floats) if (im.riquadro && colonne.some(r => r.base > im.top && r.base < im.bottom)) im.tinta = null;
    let ombre = fondi,
      bordi = linee.filter(l => !fra(l));
    for (const z of lay.fasce ? lay.fasce.flatMap(f => f.zone) : [{ lay }]) {
      if (!z.lay.paras.length) continue;
      const { x0, x1 } = postoDi(z.lay.paras[0]),
        campo = { mL: x0, mR: pw - x1, pw },
        qui = l =>
          !z.fascia?.colonne ||
          ((!z.i || l.x0 > x0 - 4) && (z.i === z.fascia.zone.length - 1 || l.x1 < x1 + 4) && (l.x0 + l.x1) / 2 > x0 && (l.x0 + l.x1) / 2 < x1);
      ombre = [...ombre.filter(l => !qui(l)), ...ombreDaFondi(ombre.filter(qui), z.lay.paras, campo)];
      bordi = [...bordi.filter(l => !qui(l)), ...filettiDelleNote(bordiDaLinee(bordi.filter(qui), z.lay.paras, campo), z.lay.paras, lay.paras, lay.body)];
    }
    const sciolte = [...ombre, ...bordi];
    for (const p of lay.paras)
      if ((p.sopra || p.sotto || p.ombra) && p.rows.length === 1) {
        p.scale = p.condense = 0;
        preparaTesto(p, postoDi(p).lay, p.avail - (p.destra || 0));
      }
    // posizioni verticali: ogni paragrafo riparte dalla sua posizione originale (lo spazio prima recupera gli scarti);
    // se la pagina non ci starebbe, si stringono un poco posizioni e interlinee (una pagina sorgente = una pagina Word)
    // in fondo al testo può esserci una figura larga, o una linea: il testo finisce lì
    const sotto = [...lay.floats.filter(im => !im.box && !im.side && im.x1 - im.x0 > pw * 0.3), ...sciolte.filter(l => !l.ritta && l.x1 - l.x0 > pw * 0.3)]
      .map(o => o.top ?? o.y0)
      .filter(v => v > lay.bottom - 1 && v < ph * 0.95);
    const limit = Math.min(ph - mB - 2, ...sotto);
    let f = 1;
    const at = v => (v > mT ? mT + (v - mT) * f : v);
    const altezza = (paras, da) => {
      let y = da,
        inPiu = 0,
        prec = null;
      for (const p of paras) {
        if (p.kind === 'text') {
          const sz = p.size || body;
          if (p.filetto) {
            p.filetto.prima = Math.max(0, at(p.filetto.y0) - 1 - y);
            y += p.filetto.prima + 1 + p.filetto.spessa;
          }
          p.lineH = p.seguito ? p.seguito.lineH : Math.max(sz * 0.98, p.lineH0 * Math.max(f, 0.85));
          // due colonne lette una dopo l'altra: le posizioni del PDF non valgono più, resta lo spazio fra un paragrafo e l'altro
          // (ma sopra un riquadro a tutta larghezza, come il riassunto di un articolo, il testo non sale)
          const sopra = prec?.rows?.at(-1).base,
            inColonna = p.rows[0].colRemap && prec?.rows?.[0].colRemap && !lay.floats.some(im => im.riquadro && im.top > sopra && im.bottom < p.rows[0].base);
          p.before = p.seguito
            ? 0
            : inColonna
              ? Math.min(p.stacco || 0, p.lineH) * f
              : Math.max(0, at(p.rows[0].base) - 0.8 * p.lineH - spazioBordo(p, 'sopra', f) - y);
          p.inizia = y + p.before;
          y += p.before + p.righe * p.lineH + spazioBordo(p, 'sopra', f) + spazioBordo(p, 'sotto', f);
          inPiu += (p.righeMax - p.righe) * p.lineH;
        } else if (p.kind === 'table') {
          p.before = Math.max(0, at(p.t.y0) - y);
          p.ultima = p === lay.paras.at(-1); // in fondo alla pagina il paragrafo dopo la tabella non deve prendere posto
          y += p.before + p.tH + (p.ultima ? 1 : 6);
        } else if (p.kind === 'img') {
          const im = p.images[0];
          p.before = Math.max(0, at(im.top) - y);
          y += p.before + (im.bottom - im.top) * (p.quanto || 1);
        }
        prec = p;
      }
      return [y, y + inPiu];
    };
    // una fascia dopo l'altra; le colonne di una fascia cominciano tutte alla stessa altezza
    const plan = () => {
      if (!lay.fasce) return altezza(lay.paras, y0)[1];
      let y = y0,
        fine = y0,
        piu = 0; // le righe che potrebbero venire in più spingono giù anche le fasce sotto
      for (const fa of lay.fasce) {
        const primi = fa.zone.map(z => z.lay.paras[0]).filter(p => p && !p.seguito),
          cima = p =>
            p.filetto ? at(p.filetto.y0) - 1 : p.kind === 'text' ? at(p.rows[0].base) - 0.8 * p.lineH0 * Math.max(f, 0.85) : at(p.t ? p.t.y0 : p.images[0].top);
        fa.stacco = fa.misure && (fa !== prima || giu) ? Math.min(...primi.map(cima)) - y : 0;
        if (fa.stacco < 3) fa.stacco = 0;
        const ys = fa.zone.map((z, i) => altezza(z.lay.paras, y + fa.stacco + (i && !z.lay.paras[0]?.seguito ? 1 : 0)));
        y = Math.max(...ys.map(v => v[0]));
        fine = Math.max(fine, ...ys.map(v => v[1] + piu));
        piu += Math.max(...ys.map(v => v[1])) - y;
      }
      return fine;
    };
    while (plan() > limit && f > 0.7) f -= 0.02;
    // ancora troppo lunga: il testo delle tabelle si rimpicciolisce un poco (fino all'80%)
    const tabs = lay.paras.filter(p => p.kind === 'table');
    while (tabs.length && plan() > limit && tabs[0].tScale > 0.7)
      for (const p of tabs) {
        p.tScale = +(p.tScale - 0.05).toFixed(2);
        p.tH = p.tHof(p.tScale);
      }
    // due colonne lette una dopo l'altra riempiono la pagina più di prima: il testo si rimpicciolisce appena (fino all'88%)
    for (let k = 1; plan() > limit && k > 0.88 && !tabs.length;) {
      const poi = k - 0.02;
      for (const p of lay.paras)
        if (p.kind === 'text') {
          for (const w of p.rows.flatMap(r => r.words)) if (w.size) w.size *= poi / k;
          p.size *= poi / k;
          p.scale = p.condense = 0;
          preparaTesto(p, postoDi(p).lay, p.avail - (p.destra || 0));
          p.lineH0 = Math.min(p.lineH0, p.size * 1.15);
        }
      k = poi;
    }
    // infine le figure nel flusso: un poco più piccole (fino al 75%) piuttosto che da sole nella pagina dopo
    const figure = lay.paras.filter(p => p.fermo != null);
    while (figure.length && plan() > limit && (figure[0].quanto || 1) > 0.76) for (const p of figure) p.quanto = (p.quanto || 1) - 0.03;
    for (const p of figure)
      if (p.quanto) {
        const im = p.images[0];
        p.images = [{ ...im, x1: im.x0 + (im.x1 - im.x0) * p.quanto, bottom: im.top + (im.bottom - im.top) * p.quanto }];
      }
    // un segno appena sopra un paragrafo (il filetto delle note, letto come immagine) si sposta quanto lui
    const conIlTesto = o => {
      const p = lay.paras.find(
        p => p.kind === 'text' && !p.seguito && p.rows[0].base > o.bottom - 3 && p.rows[0].base < o.bottom + 24 && p.rows[0].x0 < o.x1 && p.rows[0].x1 > o.x0,
      );
      return p && o.bottom - o.top < 20 ? p.inizia - (p.rows[0].base - 0.8 * p.lineH) : at(o.top) - o.top;
    };
    if (porta || seguito) {
      const fl = lay.floats
        .map(im => {
          // (quello che sta sotto a tutto il testo resta in fondo alla pagina)
          const dy = im.fisso || im.box || im.top > lay.bottom ? 0 : im.rif != null ? at(im.rif) - im.rif : lay.fasce ? conIlTesto(im) : at(im.top) - im.top;
          if (im.riquadro) return riquadroXml(im, dy);
          const g = { ...im, top: im.top + dy, bottom: im.bottom + dy, rows0: im.top };
          if (im.kind === 'Scritta del modulo' || im.kind === 'Testo su immagine') stringiScritte(im, docFont, ctx.forceFont);
          return im.box ? boxXml(g, ctx) : im.side ? sideBoxXml(g, ctx) : picXml(g, { x: g.x0 + (ctx.dx || 0), y: g.top }, ctx);
        })
        .join('');
      // il filetto sopra le note a fondo pagina resta fermo con loro
      const ferma = l =>
        l.y0 > lay.bottom || lay.floats.some(im => im.fisso && im.side && im.top > l.y0 - 2 && im.top < l.y0 + 24 && im.x0 < l.x1 && im.x1 > l.x0);
      const segni = sciolte.map(l => segnoXml(ctx, l, ferma(l) ? 0 : at(l.y0) - l.y0)).join('');
      if (seguito) scriviSeguito(lay.paras[0], 'page', segni + fl);
      else xml.push(segnaposto(1, segni + fl, stessa ? '<w:pageBreakBefore/>' : ''));
    }
    const scrivi = p => {
      if (p === lay.paras[0] && seguito) return; // già scritto, in fondo alla pagina prima
      if (p.seguito) return scriviSeguito(p, 'column');
      if (p.kind === 'table' && p.before > 1) xml.push(segnaposto(p.before));
      if (p.filetto) {
        const { x0, x1 } = postoDi(p);
        xml.push(filettoXml(p, { mL: x0, mR: pw - x1, pw }, ctx));
      }
      xml.push(paraXml(p, ctx));
    };
    if (!lay.fasce) lay.paras.forEach(scrivi);
    for (const [k, fa] of (lay.fasce || []).entries()) {
      if (fa.stacco && sezione.colonne) cambiaSezione(foglio, null, true);
      if (fa.stacco) cambiaSezione(foglio, fa.misure, true, fa.stacco);
      else if (sezione.colonne !== fa.misure || (k && fa.misure)) cambiaSezione(foglio, fa.misure, true);
      for (const [i, z] of fa.zone.entries()) {
        if (i && !z.lay.paras[0]?.seguito) xml.push(segnaposto(1, '<w:r><w:br w:type="column"/></w:r>'));
        z.lay.paras.forEach(scrivi);
      }
    }
  });
  const sect = sezioneXml(sezione);
  const NS =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ' +
    'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
    'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml" ' +
    'xmlns:o="urn:schemas-microsoft-com:office:office" mc:Ignorable="wps"';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const doc = `${head}<w:document ${NS}><w:body>${xml.join('')}${sect}</w:body></w:document>`;
  const fontXml = esc(docFont),
    sz = Math.round(body * 2);
  const styles =
    `${head}<w:styles ` +
    `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${fontXml}" w:hAnsi="${fontXml}" w:eastAsia="${fontXml}" w:cs="${fontXml}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang ` +
    `w:val="it-IT" w:eastAsia="it-IT" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${clamp(Math.round((240 * ((ref.pitch || body * 1.15) / (ref.body || body))) / lineFactor), 240, 600)}" ` +
    `w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" ` +
    `w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" ` +
    `w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority ` +
    `w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr></w:style><w:style w:type="paragraph" ` +
    `w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority ` +
    `w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr></w:style><w:style w:type="paragraph" ` +
    `w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority ` +
    `w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="2"/></w:pPr></w:style><w:style w:type="character" ` +
    `w:default="1" w:styleId="Carpredefinitoparagrafo"><w:name w:val="Default Paragraph Font"/><w:uiPriority ` +
    `w:val="1"/><w:semiHidden/></w:style><w:style w:type="table" w:default="1" w:styleId="Tabellanormale"><w:name ` +
    `w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left ` +
    `w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" ` +
    `w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const settings =
    `${head}<w:settings ` +
    `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="708"/><w:hyphenationZone ` +
    `w:val="283"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat>${[...geometrie.values()].some(g => g.length) ? '<w:noColumnBalance/>' : ''}<w:compatSetting w:name="compatibilityMode" ` +
    `w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const rels =
    `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship ` +
    `Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" ` +
    `Target="styles.xml"/><Relationship Id="rId2" ` +
    `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${ctx.media.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}</Relationships>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const core =
    `${head}<cp:coreProperties ` +
    `xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
    `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>file360</dc:creator><dcterms:created ` +
    `xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  const app = `${head}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>file360</Application></Properties>`;
  const types =
    `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default ` +
    `Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ` +
    `ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ` +
    `ContentType="image/jpeg"/><Override PartName="/word/document.xml" ` +
    `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override ` +
    `PartName="/word/styles.xml" ` +
    `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override ` +
    `PartName="/word/settings.xml" ` +
    `ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override ` +
    `PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override ` +
    `PartName="/docProps/app.xml" ` +
    `ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const rootRels =
    `${head}<Relationships ` +
    `xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" ` +
    `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" ` +
    `Target="word/document.xml"/><Relationship Id="rId2" ` +
    `Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" ` +
    `Target="docProps/core.xml"/><Relationship Id="rId3" ` +
    `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" ` +
    `Target="docProps/app.xml"/></Relationships>`;
  const zip = new JSZip();

  zip.file('_rels/.rels', rootRels);
  zip.file('word/document.xml', doc);
  zip.file('word/styles.xml', styles);
  zip.file('word/settings.xml', settings);
  // intestazione, piè di pagina e collegamenti
  const hf = (r, tag) => `${head}<w:${tag} ${NS}>${r.xml}</w:${tag}>`;
  let relsX = rels,
    typesX = types;
  const addRel = x => {
    relsX = relsX.replace('</Relationships>', x + '</Relationships>');
  };
  if (numbering) {
    zip.file('word/numbering.xml', numbering);
    addRel('<Relationship Id="rIdN1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>');
    typesX = typesX.replace(
      '</Types>',
      '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>',
    );
  }
  if (testa) {
    zip.file('word/header1.xml', hf(testa, 'hdr'));
    addRel('<Relationship Id="rIdH1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>');
    typesX = typesX.replace(
      '</Types>',
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>',
    );
  }
  if (piede) {
    zip.file('word/footer1.xml', hf(piede, 'ftr'));
    addRel('<Relationship Id="rIdF1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>');
    typesX = typesX.replace(
      '</Types>',
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>',
    );
  }
  ctx.links.forEach((u, k) =>
    addRel(
      `<Relationship Id="rIdL${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(u)}" TargetMode="External"/>`,
    ),
  );
  zip.file('[Content_Types].xml', typesX);
  zip.file('word/_rels/document.xml.rels', relsX);
  zip.file('docProps/core.xml', core);
  zip.file('docProps/app.xml', app);
  for (const m of ctx.media) zip.file('word/media/' + m.name, m.bytes);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  bytes.stats = {
    lists: ctx.lists || 0,
    font: docFont,
    tables: pages.reduce((n, p) => n + (p.tables || []).length, 0),
    images: ctx.media.length,
    boxes: ctx.boxN || 0,
    kinds: ctx.kinds,
  };
  return bytes;
}

/* elenchi: i paragrafi che iniziano con un segno (•, –, ✓…) o con un numero/lettera (1. 2) a) A.) diventano elenchi di Word.
     Livello dal rientro del segno; un elenco numerato continua solo se il numero è proprio il successivo (altrimenti ne parte
     uno nuovo da quel numero), così i numeri mostrati da Word sono sempre quelli dell'originale. → numbering.xml o null */
function listsOf(paras, font) {
  if (window.__noLists) return null; // (solo per il banco: confronto senza elenchi)
  const abs = new Map(),
    nums = [],
    seq = new Map();
  let stack = [];
  const absOf = (fmt, txt) => {
    const k = fmt + '|' + txt;
    if (abs.has(k)) return abs.get(k);
    const id = abs.size;
    abs.set(k, id);
    return id;
  };
  for (const p of paras) {
    if (p.kind !== 'text') continue;
    const m = p.marker,
      r0 = p.rows[0],
      dx = p.zona?.dx || 0; // nella seconda colonna i rientri si contano dal suo bordo
    if (!m || r0.words[0] !== m) {
      if (stack.length && r0.x0 - dx <= stack[0] + 2) stack = [];
      continue;
    }
    const t = (m.t || '').trim();
    let fmt,
      n = 1,
      suf = '',
      ch = '';
    let mm;
    if ((mm = t.match(/^(\d{1,2})([.)])$/))) {
      fmt = 'decimal';
      n = +mm[1];
      suf = mm[2];
    } else if ((mm = t.match(/^([a-z])([.)])$/))) {
      fmt = 'lowerLetter';
      n = mm[1].charCodeAt(0) - 96;
      suf = mm[2];
    } else if ((mm = t.match(/^([A-Z])([.)])$/))) {
      fmt = 'upperLetter';
      n = mm[1].charCodeAt(0) - 64;
      suf = mm[2];
    } else if (t.length === 1) {
      fmt = 'bullet';
      ch = t === '·' ? '•' : t === '*' ? '•' : t;
    } else continue;
    if (fmt !== 'bullet' && n < 1) continue;
    // livello: posizione del segno rispetto ai segni degli elenchi aperti
    const x = m.x0 - dx;
    let lvl = stack.findIndex(v => Math.abs(v - x) <= 4);
    if (lvl < 0) {
      if (stack.length && x > stack[stack.length - 1]) {
        stack.push(x);
        lvl = stack.length - 1;
      } else {
        stack = [x];
        lvl = 0;
      }
    } else stack = stack.slice(0, lvl + 1);
    lvl = Math.min(lvl, 8);
    const a = absOf(fmt, fmt === 'bullet' ? ch : suf);
    const key = `${lvl}|${a}`,
      cur = seq.get(key);
    let numId;
    if (fmt === 'bullet') {
      if (cur) numId = cur.numId;
      else {
        nums.push({ a, start: 0 });
        numId = nums.length;
        seq.set(key, { numId });
      }
    } else if (cur && cur.next === n) {
      numId = cur.numId;
      cur.next++;
    } else {
      nums.push({ a, start: n, lvl });
      numId = nums.length;
      seq.set(key, { numId, next: n + 1 });
    }
    p.list = { lvl, numId };
  }
  if (!nums.length) return null;
  const fx = esc(font);
  const absXml = [...abs]
    .map(([k, id]) => {
      const [fmt, txt] = k.split('|');
      const lv = Array.from(
        { length: 9 },
        (_, l) =>
          `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${esc(fmt === 'bullet' ? txt : `%${l + 1}${txt}`)}"/><w:lvlJc ` +
          `w:val="left"/><w:pPr><w:ind w:left="${360 * (l + 1)}" w:hanging="360"/></w:pPr>${fmt === 'bullet' ? `<w:rPr><w:rFonts w:ascii="${fx}" w:hAnsi="${fx}" w:cs="${fx}" w:hint="default"/></w:rPr>` : ''}</w:lvl>`,
      ).join('');
      return `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="multilevel"/>${lv}</w:abstractNum>`;
    })
    .join('');
  const numXml = nums
    .map(
      (o, i) =>
        `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${o.a}"/>${o.start ? `<w:lvlOverride w:ilvl="${o.lvl}"><w:startOverride w:val="${o.start}"/></w:lvlOverride>` : ''}</w:num>`,
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    absXml +
    numXml +
    '</w:numbering>'
  );
}

/* tabella (pt) → paragrafi delle celle */
function tablePara(t) {
  // nelle tabelle il testo ha (quasi) sempre un solo corpo: le misure sballate (righe rilette a cavallo delle celle) tornano a quello tipico
  const tsz = median(t.cells.flatMap(c => (c.rows || []).flatMap(r => r.words.filter(w => w.t && w.size).map(w => w.size))));
  if (tsz) for (const c of t.cells) for (const r of c.rows || []) for (const w of r.words) if (w.t && w.size && Math.abs(w.size / tsz - 1) > 0.12) w.size = tsz;
  for (const c of t.cells) {
    // segni a mano: piccola immagine in linea nella riga della cella che le sta accanto (o in una riga propria), al suo posto in orizzontale
    for (const im of c.marks || []) {
      if (!im.bytes) continue;
      const my = (im.top + im.bottom) / 2,
        rs = (c.rows ||= []);
      const r = rs.find(r => {
        const sz = median(r.words.map(w => w.size || 10)) || 10;
        return my > r.base - sz * 1.2 && my < r.base + sz * 0.6;
      });
      // non più alto di 1,3 righe di testo: la riga della tabella non cresce (la proporzione resta)
      const sz = r ? median(r.words.map(w => w.size || 10)) || 10 : 10;
      const w = { img: im, t: '', x0: im.x0, x1: im.x1, size: sz };
      if (r) {
        r.words.push(w);
        r.words.sort((a, b) => a.x0 - b.x0);
      } else {
        rs.push({ base: im.bottom, words: [w] });
        rs.sort((a, b) => a.base - b.base);
      }
    }
    c.marks = [];
    const rows = (c.rows || []).filter(r => r.words.length);
    c.paras = [];
    let cur = null,
      prev = null;
    for (const r of rows) {
      const size = median(r.words.map(w => w.size || 10)) || 10;
      const voce = !!r.words[0].bullet && r.words.length > 1;
      if (cur && prev && !voce && r.base - prev.base < size * 1.8) cur.rows.push(r);
      else {
        cur = { rows: [r], size, marker: voce };
        c.paras.push(cur);
      }
      prev = r;
    }
    const cw = c.x1 - c.x0;
    for (const p of c.paras) {
      const x0 = Math.min(...p.rows.map(r => r.words[0].x0)),
        x1 = Math.max(...p.rows.map(r => r.words[r.words.length - 1].x1));
      const left = x0 - c.x0,
        right = c.x1 - x1;
      p.align = Math.abs(left - right) < cw * 0.08 && left > cw * 0.1 ? 'center' : right < cw * 0.08 && left > cw * 0.3 ? 'right' : 'left';
    }
    if (rows.length) {
      const top = Math.min(...rows.map(r => r.base)) - (c.paras[0]?.size || 10),
        bot = Math.max(...rows.map(r => r.base));
      const mid = (top + bot) / 2,
        cmid = (c.y0 + c.y1) / 2;
      c.valign = Math.abs(mid - cmid) < (c.y1 - c.y0) * (t.rigata ? 0.25 : 0.15) && (t.rigata || c.y1 - c.y0 > (bot - top) * 1.6) ? 'center' : null;
    }
  }
  // tabelle senza griglia: numeri incolonnati a destra (o al centro) come nel PDF, con lo stesso spazio dal bordo della cella
  if (t.senza)
    for (let j = 0; j < t.C; j++) {
      const ps = t.cells
          .filter(c => c.c0 === j && c.c1 === j + 1)
          .flatMap(c =>
            c.paras.map(p => ({ p, c, x0: Math.min(...p.rows.map(r => r.words[0].x0)), x1: Math.max(...p.rows.map(r => r.words[r.words.length - 1].x1)) })),
          ),
        num = ps.filter(q => q.p.rows.length === 1 && /^[-+−(]?[\d.,]+[%)]*$/.test(q.p.rows[0].words.map(w => w.t).join('')));
      if (num.length < 2 || num.length < ps.length * 0.5) {
        // scritte che cominciano tutte dallo stesso punto: a sinistra, anche quando una sembra al centro della sua cella
        const via = median(ps.map(q => q.x0)),
          pari = ps.filter(q => Math.abs(q.x0 - via) < 2);
        if (pari.length >= 2 && pari.length >= ps.length * 0.6)
          for (const q of pari) Object.assign(q.p, { align: 'left', inizio: Math.max(0, via - q.c.x0 - 2.85) });
        continue;
      }
      const fine = median(num.map(q => q.x1)),
        centro = median(num.map(q => (q.x0 + q.x1) / 2)),
        aDestra = num.filter(q => Math.abs(q.x1 - fine) < 1.5).length >= num.length * 0.8;
      for (const q of ps) {
        if (aDestra && Math.abs(q.x1 - fine) < 2.5) Object.assign(q.p, { align: 'right', bordo: Math.max(0, q.c.x1 - fine - 2.85) });
        else if (!aDestra && Math.abs((q.x0 + q.x1) / 2 - centro) < 2.5) {
          const fuori = centro - (q.c.x0 + q.c.x1) / 2; // il centro delle scritte può non essere quello della cella
          Object.assign(q.p, { align: 'center', [fuori > 0 ? 'inizio' : 'bordo']: Math.abs(fuori) * 2 });
        }
      }
    }
  return t;
}

/* ---------- regioni speciali della pagina (contratto con l'analisi della pagina: data.regions) ----------
     { type: 'rotated'|'hand'|'signature'|'stamp'|'figure', bbox: {x0,y0,x1,y1} px, angle?: 90|270, lines?: [string], conf? }
     Ripiego (se l'analisi non le dà): righe verticali di Tesseract raggruppate in riquadri, con la cornice accanto */
function vertRegions(data, s, inTable) {
  const vl = (data.lines || []).filter(l => isVertLine(l) && !inTable(l.bbox) && (l.words || []).some(w => (w.text || '').trim()));
  const groups = [];
  for (const l of [...vl].sort((a, b) => a.bbox.x0 - b.bbox.x0)) {
    const b = l.bbox,
      up = l.baseline ? l.baseline.y1 < l.baseline.y0 : true,
      th = b.x1 - b.x0;
    const g = groups.find(o => o.up === up && b.x0 - o.x1 < Math.max(th, o.th) * 2.2 && Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0) > 0);
    if (g) {
      g.x0 = Math.min(g.x0, b.x0);
      g.x1 = Math.max(g.x1, b.x1);
      g.y0 = Math.min(g.y0, b.y0);
      g.y1 = Math.max(g.y1, b.y1);
      g.lines.push(l);
      g.th = Math.max(g.th, th);
    } else groups.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, th, up, lines: [l] });
  }
  return groups.map(o => {
    // cornice: filetti di Tesseract che toccano il riquadro (non le righe dello scanner lunghe quanto la pagina)
    const bb = { x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1 };
    for (const bk of data.blocks || []) {
      const q = bk.bbox;
      if (!q || (bk.blocktype !== 'VERT_LINE' && bk.blocktype !== 'HORZ_LINE')) continue;
      if (
        q.x0 < o.x1 + 12 * s &&
        q.x1 > o.x0 - 12 * s &&
        q.y0 < o.y1 + 12 * s &&
        q.y1 > o.y0 - 12 * s &&
        q.y1 - q.y0 < (o.y1 - o.y0) * 1.6 &&
        q.x1 - q.x0 < Math.max(60 * s, (o.x1 - o.x0) * 3)
      ) {
        bb.x0 = Math.min(bb.x0, q.x0);
        bb.x1 = Math.max(bb.x1, q.x1);
        bb.y0 = Math.min(bb.y0, q.y0);
        bb.y1 = Math.max(bb.y1, q.y1);
      }
    }
    const ls = [...o.lines].sort((a, b) => (o.up ? a.bbox.x0 - b.bbox.x0 : b.bbox.x0 - a.bbox.x0));
    const ws = ls.flatMap(l => l.words.filter(w => (w.text || '').trim()));
    const conf =
      ws.reduce((t, w) => t + (w.confidence ?? 0) * w.text.length, 0) /
      Math.max(
        1,
        ws.reduce((t, w) => t + w.text.length, 0),
      );
    return {
      type: 'rotated',
      bbox: bb,
      angle: o.up ? 270 : 90,
      lines: ls.map(l =>
        l.words
          .map(w => (w.text || '').trim())
          .filter(Boolean)
          .join(' '),
      ),
      conf,
      auto: true,
    };
  });
}

export function regionsOf(data, s, inTable) {
  const given = Array.isArray(data.regions) ? data.regions.filter(r => r && r.bbox && r.type) : [];
  const rot = given.filter(r => r.type === 'rotated');
  // righe verticali che l'analisi non ha già messo in un riquadro: mai nel corpo orizzontale
  const own = vertRegions(data, s, inTable).filter(
    v => !rot.some(r => Math.min(r.bbox.x1, v.bbox.x1) > Math.max(r.bbox.x0, v.bbox.x0) && Math.min(r.bbox.y1, v.bbox.y1) > Math.max(r.bbox.y0, v.bbox.y0)),
  );
  return [...given, ...own];
}

/* riquadro col testo verticale misurato sul disegno: righe (tratti d'inchiostro paralleli), spessore, inizio e lunghezza di ciascuna, cornice */
export function vertInk(r, g, W, H, s) {
  const b = r.bbox,
    x0 = clamp(Math.floor(b.x0), 0, W - 1),
    x1 = clamp(Math.ceil(b.x1), x0 + 1, W),
    y0 = clamp(Math.floor(b.y0), 0, H - 1),
    y1 = clamp(Math.ceil(b.y1), y0 + 1, H);
  const w = x1 - x0,
    hh = y1 - y0,
    dark = (x, y) => g[y * W + x] < 140;
  const col = new Int32Array(w),
    row = new Int32Array(hh);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++)
      if (dark(x, y)) {
        col[x - x0]++;
        row[y - y0]++;
      }
  // filetti (colonne o righe quasi tutte scure), allargati di 2 px
  const ruleC = new Uint8Array(w),
    ruleR = new Uint8Array(hh);
  for (let i = 0; i < w; i++) if (col[i] > hh * 0.6) for (let k = Math.max(0, i - 2); k <= Math.min(w - 1, i + 2); k++) ruleC[k] = 1;
  for (let j = 0; j < hh; j++) if (row[j] > w * 0.6) for (let k = Math.max(0, j - 2); k <= Math.min(hh - 1, j + 2); k++) ruleR[k] = 1;
  const prof = new Int32Array(w);
  for (let y = 0; y < hh; y++) {
    if (ruleR[y]) continue;
    for (let i = 0; i < w; i++) if (!ruleC[i] && dark(x0 + i, y0 + y)) prof[i]++;
  }
  const runs = [];
  let cur = null;
  const gapMax = Math.max(2, Math.round(0.8 * s));
  for (let i = 0; i < w; i++)
    if (prof[i] > Math.max(1, hh * 0.002)) {
      if (cur && i - cur.b <= gapMax) {
        cur.b = i;
        cur.ink += prof[i];
      } else {
        cur = { a: i, b: i, ink: prof[i] };
        runs.push(cur);
      }
    }
  let ls = runs.filter(u => u.b - u.a >= 2 && u.ink >= 25);
  const n = r.lines?.length || ls.length;
  while (ls.length > n) {
    // tratti in più (accenti, apici, sporco): si uniscono i più vicini
    let k = 1,
      best = 1e9;
    for (let i = 1; i < ls.length; i++) {
      const d = ls[i].a - ls[i - 1].b;
      if (d < best) {
        best = d;
        k = i;
      }
    }
    ls[k - 1] = { a: ls[k - 1].a, b: ls[k].b, ink: ls[k - 1].ink + ls[k].ink };
    ls.splice(k, 1);
  }
  if (!ls.length) return null;
  for (const u of ls) {
    let ya = hh,
      yb = -1;
    for (let y = 0; y < hh; y++) {
      if (ruleR[y]) continue;
      for (let i = u.a; i <= u.b; i++)
        if (!ruleC[i] && dark(x0 + i, y0 + y)) {
          if (y < ya) ya = y;
          yb = y;
          break;
        }
    }
    Object.assign(u, { a: (x0 + u.a) / s, b: (x0 + u.b + 1) / s, ya: (y0 + ya) / s, yb: (y0 + yb + 1) / s });
  }
  const e = Math.max(3, Math.round(3 * s)),
    near = (arr, from, to) => {
      for (let i = Math.max(0, from); i < Math.min(arr.length, to); i++) if (arr[i]) return true;
      return false;
    };
  const frame = [near(ruleC, 0, e), near(ruleC, w - e, w), near(ruleR, 0, e), near(ruleR, hh - e, hh)].filter(Boolean).length >= 3;
  return { lines: ls, frame, x0: x0 / s, y0: y0 / s, x1: x1 / s, y1: y1 / s };
}

/* casella di testo verticale (pt) dalle misure del disegno: le righe nell'ordine di lettura */
export function vertBoxOf(r, ink) {
  const vert = r.angle === 90 ? 'vert' : 'vert270';
  const texts = (r.lines || []).map(t => String(t).trim()).filter(Boolean);
  if (!texts.length) return null;
  const ord = vert === 'vert270' ? [...ink.lines].sort((a, b) => a.a - b.a) : [...ink.lines].sort((a, b) => b.a - a.a);
  const one = ord.length === texts.length;
  const lines = texts.map((t, k) => {
    const u = one ? ord[k] : null;
    return u ? { t, inkA: u.a, inkB: u.b, start: vert === 'vert270' ? u.yb : u.ya, len: u.yb - u.ya } : { t };
  });
  if (!one) {
    // righe non separabili sul disegno: passo uniforme nella larghezza del riquadro
    const lo = Math.min(...ink.lines.map(u => u.a)),
      hi = Math.max(...ink.lines.map(u => u.b)),
      p = (hi - lo) / texts.length;
    lines.forEach((l, k) => {
      const a = vert === 'vert270' ? lo + k * p : hi - (k + 1) * p;
      Object.assign(l, { inkA: a + p * 0.1, inkB: a + p * 0.9, start: vert === 'vert270' ? ink.y1 : ink.y0 });
    });
  }
  const thick = median(ord.map(u => u.b - u.a));
  return { vert, lines, thick, frame: ink.frame, x0: ink.x0, y0: ink.y0, x1: ink.x1, y1: ink.y1 };
}
