import { clamp } from '../avvio.js';
import { esc, h_canvas, median, textW } from '../docx-out.js';
import { hs, tw } from './paragrafi.js';
/* DocxOut: una pagina del PDF = una pagina di Word. Intestazioni e piè di pagina veri, righe isolate in fondo fuori dal
   flusso, conto degli a capo che Word farà davvero, posizioni che si stringono quando il testo non ci starebbe. */

const testo = l => l.words.filter(w => w.t);
const chiave = l =>
  testo(l)
    .map(w => w.t)
    .join(' ')
    .toLowerCase()
    .replace(/\d+/g, '#')
    .trim();

/* righe della pagina con i pezzi alla stessa altezza riuniti (sinistra, centro e destra di un'intestazione) */
function righeUnite(lines) {
  const out = [];
  for (const l of [...lines].filter(l => testo(l).length).sort((a, b) => a.base - b.base)) {
    const o = out[out.length - 1];
    if (o && Math.abs(o.base - l.base) < Math.min(o.size, l.size) * 0.4) {
      o.words = [...o.words, ...testo(l)].sort((a, b) => a.x0 - b.x0);
      Object.assign(o, { x0: Math.min(o.x0, l.x0), x1: Math.max(o.x1, l.x1), top: Math.min(o.top, l.top), bottom: Math.max(o.bottom, l.bottom) });
      o.da.push(l);
    } else out.push({ ...l, words: testo(l), da: [l] });
  }
  return out;
}

/* i numeri di una riga ripetuta: uguali dappertutto, il totale delle pagine o il numero di pagina (che può partire da qualunque valore:
   un estratto comincia da pagina 3). null se un numero cambia senza seguire le pagine: quella riga non è un'intestazione */
function campi(occ, NP) {
  const prima = occ[0].l,
    parole = testo(prima);
  let inizio = null;
  const words = [];
  for (let k = 0; k < parole.length; k++) {
    const w = parole[k],
      altri = occ.map(o => testo(o.l)[k]?.t);
    if (altri.every(t => t === w.t)) {
      words.push({ ...w, field: /^\d+$/.test(w.t) && +w.t === NP && occ.length === NP && NP > 1 && k > 0 ? 'NUMPAGES' : null });
      continue;
    }
    const n = altri.map(t => (/^\D*\d+\D*$/.test(t || '') ? +t.replace(/\D/g, '') : null));
    const da = n[0] == null ? null : n[0] - occ[0].i;
    if (da == null || da < 0 || !n.every((v, j) => v != null && v - occ[j].i === da) || (inizio != null && inizio !== da)) return null;
    inizio = da;
    const [, a, , z] = w.t.match(/^(\D*)(\d+)(\D*)$/);
    words.push({ ...w, field: 'PAGE', prima: a, numero: String(n[0]), dopo: z });
  }
  return { words, inizio };
}

/* intestazione e piè ripetuti su più pagine: nel Word diventano l'intestazione e il piè di pagina (una volta sola, con il numero di
   pagina che si aggiorna), non righe ripetute nel testo di ogni pagina. Fino a tre righe per lato; anche il solo numero di pagina,
   se cresce di uno a ogni pagina. */
export function separaCorrenti(pages) {
  const running = { top: [], bottom: [], inizio: null, senzaPrima: false };
  const NP = pages.length;
  if (NP < 2) return running;
  const corpo = median(pages.flatMap(pg => pg.lines.map(l => l.size)).filter(Boolean)) || 11;
  for (const side of ['top', 'bottom'])
    for (let giro = 0; giro < 3; giro++) {
      const cand = pages.map(pg => {
        const ls = righeUnite(pg.lines),
          l = side === 'top' ? ls[0] : ls[ls.length - 1];
        return l && ls.length > 1 && (side === 'top' ? l.top < pg.h * 0.12 : l.bottom > pg.h * 0.88) ? l : null;
      });
      const conta = new Map();
      for (const l of cand) if (l) conta.set(chiave(l), (conta.get(chiave(l)) || 0) + 1);
      const [bk, bn] = [...conta].sort((a, b) => b[1] - a[1])[0] || [];
      if (!bk || bn < Math.max(2, Math.ceil(NP * 0.5))) break;
      const occ = cand.map((l, i) => (l && chiave(l) === bk ? { l, i } : null)).filter(Boolean),
        prima = occ[0].l;
      const c = campi(occ, NP);
      // (a destra nelle pagine dispari e a sinistra nelle pari: non è una riga sola, ogni numero resta al suo posto)
      if (!c || occ.some(o => Math.abs(o.l.x0 - prima.x0) > 30) || (c.inizio != null && running.inizio != null && c.inizio !== running.inizio)) break;
      // poche lettere («9», «— 4 —»): solo se è davvero il numero di pagina
      if (bk.replace(/[#\s]/g, '').length < 3 && c.inizio == null) break;
      // (un titolo in cima a ogni pagina, più grande del testo, non è un'intestazione)
      if (c.inizio == null && (prima.size > corpo * 1.05 || (prima.words.every(w => w.b) && prima.size >= corpo))) break;
      if (c.inizio != null) running.inizio = c.inizio;
      if (occ[0].i === 1 && occ.length === NP - 1) running.senzaPrima = true;
      const r = { words: c.words, size: prima.size, base: prima.base, x0: prima.x0, x1: prima.x1, pagina: pages[occ[0].i] };
      if (side === 'top') running.top.push(r);
      else running.bottom.unshift(r);
      for (const o of occ) pages[o.i].lines = pages[o.i].lines.filter(l => !o.l.da.includes(l));
      // il numero di una pagina letta in un altro modo (una scansione, un altro carattere): ora lo scrive il piè di pagina
      if (c.inizio != null)
        pages.forEach((pg, i) => {
          if (occ.some(o => o.i === i)) return;
          pg.lines = pg.lines.filter(
            l =>
              (side === 'top' ? l.top > pg.h * 0.12 : l.bottom < pg.h * 0.88) ||
              testo(l)
                .map(w => w.t)
                .join('') !== String(c.inizio + i),
          );
        });
    }
  return running;
}

/* righe isolate in fondo alla pagina (numero di pagina, recapiti) che non si ripetono: casella di testo al loro posto. Nel flusso
   resterebbero in coda a tutta la pagina e al primo a capo in più scivolerebbero da sole nella pagina dopo */
export function piediIsolati(pg) {
  const ls = righeUnite(pg.lines);
  if (ls.length < 3 && !pg.tables?.length) return;
  let k = ls.length;
  const corpo = median(ls.map(l => l.size)); // (più piccole del testo: possono stare anche un poco più su)
  while (k > (pg.tables?.length ? 0 : 1) && ls[k - 1].top > pg.h * (ls[k - 1].size < corpo * 0.95 ? 0.87 : 0.9) && ls.length - k < 3) k--;
  // il gruppo in fondo è staccato dal testo: almeno una riga vuota
  while (k && k < ls.length && ls[k].top - ls[k - 1].bottom < Math.max(ls[k].size, ls[k - 1].size) * (ls[k].size < corpo * 0.85 ? 0.5 : 0.9)) k++;
  if (k >= ls.length) return;
  const via = ls.slice(k);
  if ((pg.tables || []).some(t => t.y1 > via[0].top)) return;
  pg.lines = pg.lines.filter(l => !via.some(v => v.da.includes(l)));
  const gruppi = [];
  for (const l of via.flatMap(v => v.da).sort((a, b) => a.base - b.base || a.x0 - b.x0)) {
    const g = gruppi.find(g => Math.min(g.x1, l.x1) > Math.max(g.x0, l.x0) && l.base > g.rows[g.rows.length - 1].base + 1);
    if (g) {
      g.rows.push(l);
      Object.assign(g, { x0: Math.min(g.x0, l.x0), x1: Math.max(g.x1, l.x1), bottom: Math.max(g.bottom, l.bottom) });
    } else gruppi.push({ rows: [l], x0: l.x0, x1: l.x1, top: l.top, bottom: l.bottom });
  }
  pg.images = [...(pg.images || []), ...gruppi.map(g => ({ ...g, side: g.rows, fisso: true, kind: 'Testo a fondo pagina' }))];
}

/* intestazione o piè: righe con interlinea esatta alla distanza dal bordo misurata nel PDF. Restituisce { xml, distanza, alto } */
const ALTA = 1.2;
export function correnteXml(righe, side, ph, { mL, mR }, stile) {
  const passo = r => r.size * ALTA,
    cima = r => r.base - 0.8 * passo(r);
  let y = null;
  const xml = righe
    .map(r => {
      const prima = y == null ? 0 : Math.max(0, cima(r) - y);
      y = (y == null ? cima(r) : y + prima) + passo(r);
      let runs = '',
        prev = null;
      const stop = [];
      r.words.forEach((w, k) => {
        const pr = stile(w, r.size);
        if (k) {
          const largo = w.x0 - prev.x1 > r.size * 2.6;
          if (largo) {
            // l'ultimo pezzo si appoggia a destra, gli altri partono da dove partono nel PDF
            let q = k;
            while (q + 1 < r.words.length && r.words[q + 1].x0 - r.words[q].x1 <= r.size * 2.6) q++;
            stop.push(q === r.words.length - 1 ? ['right', r.words[q].x1 - mL] : ['left', w.x0 - mL]);
          }
          runs += `<w:r>${pr}${largo ? '<w:tab/>' : '<w:t xml:space="preserve"> </w:t>'}</w:r>`;
        }
        const t = v => (v ? `<w:r>${pr}<w:t xml:space="preserve">${esc(v)}</w:t></w:r>` : '');
        runs += w.field ? `${t(w.prima)}<w:fldSimple w:instr=" ${w.field} ">${t(w.numero || w.t)}</w:fldSimple>${t(w.dopo)}` : t(w.t);
        prev = w;
      });
      const mid = (r.x0 + r.x1) / 2,
        w = r.pagina.w;
      const jc = stop.length ? '' : Math.abs(mid - w / 2) < w * 0.06 ? 'center' : r.x0 > w * 0.55 ? 'right' : '';
      // a destra o al centro del foglio, non della colonna di testo (i margini possono essere diversi fra loro)
      const fuori = jc === 'right' ? r.x1 - (w - mR) : jc ? 2 * mid - (mL + w - mR) : 0,
        sx = jc === 'center' ? Math.max(0, fuori) : !jc ? r.x0 - mL : 0,
        dx = jc === 'right' ? -fuori : Math.max(0, -fuori);
      const ind = sx > 3 || Math.abs(dx) > 3 ? `<w:ind w:left="${tw(sx)}" w:right="${tw(dx)}"/>` : '';
      const tabs = stop.length ? `<w:tabs>${stop.map(([v, x]) => `<w:tab w:val="${v}" w:pos="${tw(Math.max(1, x))}"/>`).join('')}</w:tabs>` : '';
      return `<w:p><w:pPr>${tabs}<w:spacing w:before="${tw(prima)}" w:after="0" w:line="${tw(passo(r))}" w:lineRule="exact"/>${ind}${jc ? `<w:jc w:val="${jc}"/>` : ''}<w:rPr><w:sz w:val="${hs(r.size)}"/></w:rPr></w:pPr>${runs}</w:p>`;
    })
    .join('');
  const inizio = cima(righe[0]);
  return side === 'top'
    ? { xml, distanza: clamp(inizio, 5, ph / 4), fine: Math.max(5, inizio) + (y - inizio) }
    : { xml, distanza: clamp(ph - y, 5, ph / 4), fine: Math.max(5, ph - y) + (y - inizio) };
}

/* il carattere c'è su questo dispositivo? Se manca qui può mancare anche dove si aprirà il file: Word ne userà un altro, spesso più largo */
const noti = new Map();
let tela = null;
export function carattereQui(f) {
  if (!f) return true;
  if (!noti.has(f)) {
    tela ||= h_canvas(8, 8).getContext('2d');
    const largo = s => {
      tela.font = `100px ${s}`;
      return tela.measureText('Il quale mmm WWW 0123 giustificazione').width;
    };
    noti.set(f, /times|arial|helvetica|courier|calibri|cambria/i.test(f) || ['monospace', 'serif'].some(g => Math.abs(largo(`"${f}", ${g}`) - largo(g)) > 0.5));
  }
  return noti.get(f);
}

/* quante righe farà Word: le parole una dopo l'altra nella larghezza disponibile. `piu` = quanto è più largo il carattere */
export function contaRighe(p, { avail, font, forceFont, piu = 1 }) {
  if (p.tabs?.length || p.rows.some(r => r.words.some(w => w.tab || w.img))) return p.rows.length;
  const parole = p.rows.flatMap(r => r.words.filter(w => w.t)),
    elenco = !!parole[0]?.bullet && p.first < 0;
  if (elenco) parole.shift();
  const k = ((p.scale || 100) / 100) * piu,
    stringi = (p.condense || 0) / 20;
  const largo = avail - (p.ind || 0),
    primaRiga = largo - (elenco ? 0 : p.first || 0);
  let n = 1,
    x = 0,
    prec = null;
  for (const w of parole) {
    const f = forceFont || w.font || font,
      sz = w.size || p.size,
      wd = textW(w.t, f, sz, w.b, w.i) * k - stringi * w.t.length,
      sp = prec && !prec.glue ? textW(' ', f, sz) * k - stringi : 0;
    if (x > 0 && x + sp + wd > (n === 1 ? primaRiga : largo) + 0.3) {
      n++;
      x = wd;
    } else x += sp + wd;
    prec = w;
  }
  return n;
}

/* celle: a capo contati con il carattere del Word, interlinea esatta che sta nella riga della tabella; una riga sola appena più larga
   della cella si stringe invece di andare a capo. Restituisce l'altezza della tabella con il corpo moltiplicato per k */
export function altezzaTabella(t, k, { font, forceFont, pari = () => 1 }) {
  const rh = t.ys.slice(1).map((v, i) => v - t.ys[i]);
  for (const c of t.cells) {
    if (!c.paras?.length) continue;
    let righe = 0,
      fisso = 0;
    for (const cp of c.paras) {
      const dentro = Math.max(6, c.x1 - c.x0 - 5.7 - (cp.bordo || 0) - (cp.inizio || 0) - (cp.marker ? cp.rows[0].words[1].x0 - cp.rows[0].words[0].x0 : 0)),
        sz = cp.size * k,
        figure = cp.rows.flatMap(r => r.words.filter(w => w.img).map(w => w.img));
      const largo = cp.rows.map(r =>
        r.words.reduce(
          (b, w) => b + (w.img ? w.img.x1 - w.img.x0 + 3 : textW(w.t || '', forceFont || w.font || font, (w.size || cp.size) * k, w.b, w.i) + sz * 0.28),
          -sz * 0.28,
        ),
      );
      const piu = cp.rows.some(r => r.words.some(w => w.t && !carattereQui(forceFont || w.font || font))) ? 1.08 : 1;
      const suo = pari(cp.rows[0].words.find(w => w.font)?.font);
      cp.scale = suo < 0.97 ? Math.max(75, Math.floor(suo * 99)) : 0;
      let n = 1,
        x = 0;
      const lunga = w => (w.img ? w.img.x1 - w.img.x0 + 3 : textW(w.t || '', forceFont || w.font || font, (w.size || cp.size) * k, w.b, w.i) * piu),
        parola = Math.max(0, ...cp.rows.flatMap(r => r.words.filter(w => w.t).map(lunga)));
      // una parola più larga della cella si stringe: spezzata a metà non si legge
      if (cp.rows.length > 1 && parola * (cp.scale / 100 || 1) > dentro) cp.scale = Math.max(66, Math.floor((98 * dentro) / parola));
      const stretta = cp.scale ? cp.scale / 100 : 1;
      cp.rows.forEach((r, i) => {
        const poi = cp.rows[i + 1]?.words[0];
        r.acapo =
          !!poi?.t &&
          !poi.lm &&
          poi.conf == null &&
          !/[-\u00AD]$/.test(r.words[r.words.length - 1].t || '') &&
          (largo[i] * piu + sz * 0.6 + lunga(poi)) * stretta < dentro * 0.97;
      });
      if (cp.rows.length === 1 && !figure.length) {
        const nat = largo[0] * piu;
        if (nat * stretta > dentro) {
          const s = Math.floor((98 * dentro) / nat);
          if (s >= 66) cp.scale = s;
          else n = Math.ceil(nat / dentro);
        }
      } else
        cp.rows.forEach((r, i) => {
          if (i && cp.rows[i - 1].acapo) {
            n++;
            x = 0;
          }
          for (const w of r.words) {
            const wd = lunga(w) * stretta;
            if (x > 0 && x + sz * 0.28 * stretta + wd > dentro) {
              n++;
              x = wd;
            } else x += (x ? sz * 0.28 * stretta : 0) + wd;
          }
        });
      cp.righe = n;
      cp.figura = figure.length ? Math.max(...figure.map(im => im.bottom - im.top + 2)) : 0;
      if (cp.figura) fisso += Math.max(cp.figura, sz * 1.15) + (n - 1) * sz * 1.15;
      else righe += n * sz;
    }
    // la riga della tabella non cresce per il solo spazio bianco delle righe di testo: l'interlinea scende fino al corpo del carattere
    const posto = t.ys[c.r1] - t.ys[c.r0] - fisso - 0.5,
      passo = righe ? clamp(posto / righe, 0.98, 1.17) : 1.17;
    let y = t.ys[c.r0];
    for (const cp of c.paras) {
      // più righe nella stessa cella: il passo del PDF, così restano all'altezza dei numeri accanto
      const ds = cp.rows.slice(1).map((r, i) => r.base - cp.rows[i].base),
        suo = ds.length && cp.righe === cp.rows.length ? median(ds) : 0;
      cp.passo = cp.figura ? 0 : suo > cp.size * k * passo && posto > righe * 1.1 ? Math.min(suo, cp.size * 3) : cp.size * k * passo;
      cp.prima = suo && !c.valign ? Math.max(0, cp.rows[0].base - 0.8 * cp.passo - y) : 0;
      y += cp.prima + (cp.passo || 0) * cp.righe;
    }
    if (y > t.ys[c.r1]) for (const cp of c.paras) cp.prima = 0;
    if (c.r1 - c.r0 === 1) rh[c.r0] = Math.max(rh[c.r0], righe * passo + fisso + 0.5);
  }
  return rh.reduce((a, b) => a + b, 0);
}
