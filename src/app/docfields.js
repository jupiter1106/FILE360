import { PiiKit } from './pii.js';
import { DocKind } from './tipo-documento.js';
/* DocFields e dati chiave dei documenti */
/* =====================================================================
   DocFields — i campi principali di un documento letti dalla sua impaginazione, non dal testo «a fiume».
   Le parole tornano righe e celle con la loro posizione (dal PDF o dall'OCR); un dato si cerca accanto alla
   sua etichetta: nella stessa cella («Totale: 1.220,00»), nella cella a destra (tabelle e riepiloghi) o
   nella cella sotto (intestazioni di colonna con i valori nella riga dopo, come nelle fatture elettroniche).
   Gli importi si scelgono insieme: imponibile + IVA = totale è la prova che sono quelli giusti.
   ===================================================================== */
export const DocFields = (() => {
  /* ---------- righe e celle ---------- */
  // le parole di pdf.js nello spazio della pagina come si vede (pagine ruotate comprese): x verso destra, y verso il basso
  function itemsFromPdf(tc, vp) {
    const M = vp.transform,
      out = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const t = it.transform;
      const a = M[0] * t[0] + M[2] * t[1],
        b = M[1] * t[0] + M[3] * t[1],
        c = M[0] * t[2] + M[2] * t[3],
        d = M[1] * t[2] + M[3] * t[3];
      const e = M[0] * t[4] + M[2] * t[5] + M[4],
        f = M[1] * t[4] + M[3] * t[5] + M[5];
      if (Math.abs(b) > Math.abs(a) * 0.3 || a <= 0) continue; // testo verticale o al contrario: fuori dalle righe
      const size = Math.hypot(c, d) || it.height || 10;
      out.push({ str: it.str, x0: e, x1: e + (it.width || it.str.length * size * 0.5) * Math.hypot(M[0], M[1]), y0: f - size, y1: f });
    }
    return out;
  }
  // pagine → righe [{ y, size, cells: [{ x0, x1, text }], text }] (y cresce verso il basso)
  function layout(page) {
    const its = [];
    for (const it of page.items || []) {
      const s = (it.str ?? it.text ?? '').replace(/\s+/g, ' ');
      if (!s.trim()) continue;
      let x0, x1, y, size;
      if (it.transform) {
        const [a, b, c, d, e, f] = it.transform;
        if (Math.abs(b) > Math.abs(a) * 0.3) continue; // testo ruotato: fuori dalle righe
        size = Math.hypot(c, d) || it.height || 10;
        x0 = e;
        x1 = e + (it.width || s.length * size * 0.5);
        y = (page.height || 842) - f;
      } else {
        x0 = it.x0;
        x1 = it.x1;
        y = it.y1;
        size = Math.max(4, it.y1 - it.y0);
      }
      // OCR: i bordi dei riquadri letti come «|» e i trattini sparsi non sono testo
      if (!it.transform && !it.str) {
        const c = s.replace(/[|¦]/g, '').trim();
        if (!c || /^[\[\]_—–\-.,'’"]+$/.test(c)) continue;
        its.push({ s: c, x0, x1, y, size, mezzo: (it.y0 + it.y1) / 2 });
        continue;
      }
      its.push({ s, x0, x1, y, size });
    }
    its.sort((a, b) => a.y - b.y || a.x0 - b.x0);
    const lines = [];
    for (const it of its) {
      let L = lines.length ? lines[lines.length - 1] : null;
      const alto = Math.min(it.size, L?.size);
      // nelle scansioni il riquadro di una parola può scendere più delle altre: vale anche se i centri sono alla stessa altezza
      if (!L || (Math.abs(it.y - L.y) > Math.max(2, 0.45 * alto) && !(it.mezzo && L.mezzo && Math.abs(it.mezzo - L.mezzo) < 0.3 * alto))) {
        L = { y: it.y, size: it.size, mezzo: it.mezzo, its: [] };
        lines.push(L);
      }
      L.its.push(it);
      L.size = Math.max(L.size, it.size);
    }
    for (const L of lines) {
      L.its.sort((a, b) => a.x0 - b.x0);
      const cells = [];
      for (const it of L.its) {
        const c = cells[cells.length - 1],
          gap = c ? it.x0 - c.x1 : Infinity,
          sz = Math.max(it.size, c?.size || 0);
        if (c && gap < 1.05 * sz) {
          c.text += (gap > 0.12 * sz && !/\s$/.test(c.text) && !/^\s/.test(it.s) ? ' ' : '') + it.s;
          c.x1 = Math.max(c.x1, it.x1);
          c.size = sz;
        } else cells.push({ x0: it.x0, x1: it.x1, text: it.s, size: it.size });
      }
      cells.forEach(c => {
        c.text = c.text.replace(/\s+/g, ' ').trim();
      });
      L.cells = cells.filter(c => c.text);
      L.text = L.cells.map(c => c.text).join('   ');
      delete L.its;
    }
    return lines.filter(L => L.cells.length);
  }

  /* ---------- valori ---------- */
  const AMT = /^(?:(?:€|eur(?:o)?)\s*)?([-−–]?\s*\d{1,3}(?:[.\s']\d{3})*,\d{2}|[-−–]?\d+,\d{2})(?:\s*(?:€|eur(?:o)?))?$/i;
  const AMT_EN = /^(?:(?:€|eur|usd|\$)\s*)?([-−]?\d{1,3}(?:,\d{3})*\.\d{2})(?:\s*(?:€|eur))?$/i;
  const amountOf = s => {
    s = String(s)
      .trim()
      .replace(/\s*\(.*\)$/, '');
    let m = AMT.exec(s);
    if (m)
      return +m[1]
        .replace(/[−–]/, '-')
        .replace(/[.\s']/g, '')
        .replace(',', '.');
    m = AMT_EN.exec(s);
    if (m) return +m[1].replace(/[−]/, '-').replace(/,/g, '');
    // letture dell'OCR: «1.220.00», «1,220,00», «1 220,00»
    m = /^(?:(?:€|eur(?:o)?)\s*)?([-−]?\d{1,3}(?:[.,\s]\d{3})*[.,]\d{2})(?:\s*(?:€|eur(?:o)?))?$/i.exec(s);
    if (m) {
      const t = m[1].replace(/[−]/, '-').replace(/\s/g, '');
      const k = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
      return +(t.slice(0, k).replace(/[.,]/g, '') + '.' + t.slice(k + 1));
    }
    return null;
  };
  // un importo dentro un testo più lungo (il primo dopo una posizione)
  const AMT_IN = /(?:€\s*|eur(?:o)?\s+)?([-−]?\d{1,3}(?:\.\d{3})+,\d{2}|[-−]?\d{1,9},\d{2})(?![\d,])(?:\s*(?:€|eur(?:o)?))?/i;
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const pad = x => String(x).padStart(2, '0');
  const isoOf = (d, m, y) => {
    if (y < 100) y += y > 50 ? 1900 : 2000;
    return d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1950 && y <= 2100 ? `${y}-${pad(m)}-${pad(d)}` : null;
  };
  function dateIn(s) {
    let m = /\b(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4}|\d{2})\b/.exec(s);
    if (m) {
      const v = isoOf(+m[1], +m[2], +m[3]);
      if (v) return { iso: v, at: m.index, len: m[0].length };
    }
    m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
    if (m) {
      const v = isoOf(+m[3], +m[2], +m[1]);
      if (v) return { iso: v, at: m.index, len: m[0].length };
    }
    m = new RegExp(`\\b(\\d{1,2})(?:°|º)?\\s+(${MESI.join('|')})\\s+(\\d{4})\\b`, 'i').exec(s);
    if (m) {
      const v = isoOf(+m[1], MESI.indexOf(m[2].toLowerCase()) + 1, +m[3]);
      if (v) return { iso: v, at: m.index, len: m[0].length };
    }
    m = new RegExp(`\\b(${MONTHS.join('|')})\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, 'i').exec(s);
    if (m) {
      const v = isoOf(+m[2], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[3]);
      if (v) return { iso: v, at: m.index, len: m[0].length };
    }
    m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join('|')}),?\\s+(\\d{4})\\b`, 'i').exec(s);
    if (m) {
      const v = isoOf(+m[1], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[3]);
      if (v) return { iso: v, at: m.index, len: m[0].length };
    }
    return null;
  }
  // date scritte in lettere negli atti: «L'anno duemilaventisei, il giorno quattordici del mese di luglio»
  const NUMW = [
    '',
    'uno',
    'due',
    'tre',
    'quattro',
    'cinque',
    'sei',
    'sette',
    'otto',
    'nove',
    'dieci',
    'undici',
    'dodici',
    'tredici',
    'quattordici',
    'quindici',
    'sedici',
    'diciassette',
    'diciotto',
    'diciannove',
    'venti',
  ];
  function wordNum(w) {
    w = w.toLowerCase().replace(/[^a-zà-ÿ0-9]/g, '');
    if (/^\d+$/.test(w)) return +w;
    if (w === 'primo') return 1;
    const i = NUMW.indexOf(w);
    if (i > 0) return i;
    let m = /^(venti|trenta)(.*)$/.exec(w);
    if (m) {
      const base = m[1] === 'venti' ? 20 : 30;
      const r = m[2].replace(/^(?=[aeiou])/, '');
      if (!r) return base;
      const k = NUMW.indexOf(r) > 0 ? NUMW.indexOf(r) : NUMW.indexOf('u' + r) > 0 ? NUMW.indexOf('u' + r) : -1;
      return k > 0 && k < 10 ? base + k : null;
    }
    m = /^duemila(.*)$/.exec(w);
    if (m) {
      if (!m[1]) return 2000;
      const r = wordNum(m[1]);
      return r != null ? 2000 + r : null;
    }
    m = /^millenovecento(.*)$/.exec(w);
    if (m) {
      const r = m[1] ? wordNum(m[1]) : 0;
      return r != null ? 1900 + r : null;
    }
    return null;
  }
  function deedDate(text) {
    const m =
      /l['’]\s?anno\s+(\d{4}|[a-z]+)[\s,]+(?:addì\s+)?(?:il\s+giorno\s+)?(\d{1,2}|[a-zà-ÿ]+)\s+(?:\(\s*\d+\s*\)\s+)?(?:del\s+mese\s+di\s+)?([a-z]+)/i.exec(
        text,
      );
    if (!m) return null;
    const y = wordNum(m[1]),
      d = wordNum(m[2]),
      mo = MESI.indexOf(m[3].toLowerCase()) + 1;
    return y && d && mo ? isoOf(d, mo, y) : null;
  }
  // numero di documento: cifre con prefissi, barre, trattini (FPA 12/26, 2026/145, A/0089, NC-4/2026, INV-20931)
  const NUM_RE = /^(?:[A-Z]{1,6}[ \-_\/.]?)?[A-Z]{0,3}\d[\w\/\-._]{0,24}(?: ?\/ ?\d{2,4})?$/i;
  function numberIn(s) {
    s = s
      .replace(/^[\s:.°º#-]+/, '')
      .replace(/\s+(?:del|dd\.?|data|in\s+data|emess[ao]|date)\b[\s\S]*$/i, '')
      .trim();
    const m = /^((?:[A-Z]{1,6}[ \-_\/.]?)?[A-Z]{0,3}\d[\w\/\-._]{0,24}(?: ?\/ ?\d{2,4})?)/i.exec(s);
    if (!m) return null;
    const v = m[1].replace(/[.\-\/_]+$/, '');
    if (!/\d/.test(v) || dateIn(v)?.at === 0 || /^\d{1,3}(?:\.\d{3})*,\d{2}$/.test(v)) return null;
    return v;
  }

  /* ---------- etichette e valori vicini ---------- */
  // tutte le coppie etichetta → valore del documento, cercando nella cella, a destra e sotto
  function pairs(lines, labelRe, accept, { below = 3, right = 3, sumRows = false } = {}) {
    const out = [];
    lines.forEach((L, li) => {
      L.cells.forEach((c, ci) => {
        labelRe.lastIndex = 0;
        const m = labelRe.exec(c.text);
        if (!m) return;
        const after = c.text.slice(m.index + m[0].length);
        // nella stessa cella, dopo l'etichetta
        const label = c.text.slice(Math.max(0, m.index - 16), m.index + m[0].length),
          lab = c.text;
        const v0 = accept(after.replace(/^\s*[:=\-–]?\s*/, ''), true);
        if (v0 != null) out.push({ v: v0, score: 3, li, ci, page: L.page, where: 'cella', label, lab });
        // l'etichetta deve finire la cella (o quasi) per prendere il valore altrove
        if (after.replace(/[\s:.€()%\d-]/g, '').length > 3) return;
        const headerRow = L.cells.length >= 3 && L.cells.every(d => !/\d/.test(d.text));
        for (let k = 1; !headerRow && k <= right && ci + k < L.cells.length; k++) {
          const v = accept(L.cells[ci + k].text, false);
          if (v != null) {
            out.push({ v, score: 2.6 - k * 0.2, li, ci: ci + k, page: L.page, where: 'destra', label, lab });
            break;
          }
        }
        // sotto: una cella che si sovrappone in orizzontale all'etichetta, nelle righe che seguono
        const below2 = headerRow ? Math.max(below, 6) : below,
          found = [];
        for (let k = 1; k <= below2 && li + k < lines.length; k++) {
          const N = lines[li + k];
          if (N.page !== L.page || N.y - L.y > (L.size + N.size) * 2.4 * k) break;
          // in una tabella: uno stacco molto più ampio dell'interlinea delle righe vuol dire che la tabella è finita
          if (headerRow && found.length) {
            const f0 = lines[found[0].li],
              fl = lines[found[found.length - 1].li],
              gap = Math.max(4, f0.y - L.y);
            if (N.y - fl.y > gap * 2.2) break;
          }
          // la colonna dell'etichetta: in una riga di intestazioni va fino all'inizio dell'intestazione successiva
          const nx = headerRow ? L.cells[ci + 1] : null;
          const span = headerRow ? [c.x0 - c.size, nx ? nx.x0 - c.size * 0.3 : Infinity] : [c.x0 - c.size, c.x1 + c.size];
          const cand = N.cells.filter(d =>
            headerRow
              ? d.x1 > span[0] && d.x1 <= span[1] + c.size * 0.3 && (d.x0 + d.x1) / 2 >= span[0]
              : Math.min(d.x1, span[1]) - Math.max(d.x0, span[0]) > 0,
          );
          for (const d of cand) {
            const v = accept(d.text, false);
            if (v != null) {
              found.push({
                v,
                score: 2.2 - k * 0.3 + (/^tot(?:ale|ali)\b/i.test(N.cells[0].text) ? 1 : 0),
                li: li + k,
                ci: N.cells.indexOf(d),
                page: L.page,
                where: 'sotto',
                label,
                lab,
              });
              break;
            }
          }
          if (found.length && !headerRow) break;
          // la riga sotto è un'altra riga di etichette: ci si ferma
          if (N.cells.length >= 2 && N.cells.every(d => !/\d/.test(d.text))) break;
        }
        if (found.length) {
          const tot = found.find(f => /^tot(?:ale|ali)\b/i.test(lines[f.li].cells[0].text));
          if (sumRows && headerRow && !tot && found.length > 1 && found.every(f => typeof f.v === 'number'))
            out.push({ ...found[0], v: Math.round(found.reduce((a, f) => a + f.v, 0) * 100) / 100, score: found[0].score + 0.3, where: 'somma' });
          else out.push(found.sort((a, b) => b.score - a.score)[0]);
        }
      });
    });
    return out.sort((a, b) => b.score - a.score);
  }
  const acceptAmount = (s, inCell) => {
    const t = s.trim();
    // la fattura elettronica scrive gli importi col punto: «Importo totale documento: 1342.00»
    if (/^:?\s*\d{1,9}\.\d{2}$/.test(t)) return +t.replace(/^:\s*/, '');
    if (!inCell) return amountOf(t);
    const m = AMT_IN.exec(t);
    if (!m || m.index > 12) return null;
    return amountOf(m[0]);
  };
  const acceptDate = (s, inCell) => {
    const t = s.replace(/^[\s:.,\-–]+/, '');
    const d = dateIn(t);
    return d && d.at <= (inCell ? 1 : 3) ? d.iso : null;
  };
  const acceptNumber = (s, inCell) => {
    const t = s.trim();
    if (!inCell && !NUM_RE.test(t)) return null;
    return numberIn(t);
  };

  /* ---------- etichette ---------- */
  const LBL = {
    totale:
      /(?:^|\b)(?:importo\s+totale\s+documento|totale\s+(?:documento|fattura|bolletta|parcella|nota\s+di\s+credito|preventivo|ricevuta|da\s+pagare|a\s+pagare|complessivo|generale|dovuto|ivato|lordo|ordine|offerta|eur(?:o)?|€|importo)|importo\s+(?:totale|complessivo|da\s+pagare|dovuto)|total(?:e)?\s+(?:due|amount|invoice)|amount\s+due|saldo\s+finale(?:\s+(?:euro|contabile))?|saldo\s+(?:da\s+addebitare|a\s+debito|dovuto|da\s+pagare)|netto\s+in\s+busta|spesa\s+complessiva|importo\s+contrattuale|stanziamento\s+complessivo|totale\s+da\s+pagare\s+entro|total(?:e)?)(?![\wÀ-ÿ])\s*(?:eur(?:o)?|€)?\s*:?/i,
    imponibile:
      /(?:^|\b)(?:totale\s+imponibile|imponibile(?:\s+iva)?|base\s+imponibile|totale\s+(?:prestazion[ei]|merce|servizi|imponibile\/netto|netto\s+merce)|subtotal|sub\s*totale)(?![\wÀ-ÿ])\s*:?/i,
    iva: /(?:^|\b)(?:totale\s+(?:iva|imposta)|i\.?v\.?a\.?(?:\s*\d{1,2}(?:[.,]\d+)?\s*%)?|imposta(?:\s+\d{1,2}\s*%)?|vat(?:\s*\([^)]*\))?(?:\s*\d{1,2}\s*%)?)\s*:?/i,
    netto: /(?:^|\b)netto\s+(?:a|da)\s+pagare(?![\wÀ-ÿ])\s*:?/i,
    ritenuta: /(?:^|\b)ritenuta(?:\s+d['’]\s?acconto)?\b[^:\d]{0,12}(?:\d{1,2}\s*%)?\s*:?/i,
    bollo: /(?:^|\b)(?:importo\s+)?(?:marca\s+da\s+)?bollo(?![\wÀ-ÿ])\s*:?/i,
    scadenza:
      /(?:^|\b)(?:data\s+(?:di\s+)?scadenza|scadenze|scadenza(?:\s+(?:del\s+)?(?:pagamento|validit[àa]|rata|termine))?|scad\.|due\s+date|valid\w*(?:[^\d\n]{0,40}?\d+\s+giorni)?[^\d\n]{0,40}?(?:fino\s+al|entro\s+il)|valido\s+fino\s+al|scade\s+il|da\s+pagare\s+entro\s+il|entro\s+(?:e\s+non\s+oltre\s+)?il)(?![\wÀ-ÿ])\s*:?/i,
  };

  /* ---------- il documento ---------- */
  function analyze(pages) {
    const all = [];
    pages.forEach((pg, i) => {
      const ls = layout(pg);
      ls.forEach(L => {
        L.page = pg.p || i + 1;
      });
      all.push(...ls);
    });
    const text = all.map(L => L.text).join('\n');
    const first = all.filter(L => L.page === all[0]?.page);
    const res = { lines: all, text };
    // il titolo: righe in alto con il tipo del documento
    const kind = typeof DocKind !== 'undefined' ? DocKind.classify(text, { title: titleOf(first) }) : {};
    res.kind = kind;
    const type = kind.type;
    // importi
    const A = {};
    for (const k of ['totale', 'imponibile', 'iva', 'netto', 'ritenuta', 'bollo'])
      A[k] = pairs(all, new RegExp(LBL[k].source, 'gi'), acceptAmount, { sumRows: k === 'imponibile' || k === 'iva' });
    // le colonne delle aliquote («%IVA», «IVA %», «Aliquota») danno percentuali, non importi
    const rateHdr = l => /aliq/i.test(l) || (/%/.test(l) && !/\d\s*%/.test(l));
    for (const k of ['iva', 'imponibile']) A[k] = A[k].filter(x => x.where === 'cella' || !rateHdr(x.lab || x.label || ''));
    // «Imponibile IVA», «IVA inclusa», «esente IVA» non sono l'imposta
    A.iva = A.iva.filter(x => !/imponibil\w*\s*$|imponibil\w*\s+i\.?v\.?a|esent|inclus|compres/i.test(x.label || ''));
    // un'etichetta di IVA dentro «totale imponibile/iva» non conta per l'IVA; e «Totale imposta» non è il totale
    A.totale = A.totale.filter(
      x =>
        !/imponibile|imposta|\biva\b|\bvat\b|prestazion|merce|servizi/i.test(
          (x.lab || '').replace(/i\.?v\.?a\.?\s+(?:inclusa|compresa)|(?:inclusa|compresa)\s+i\.?v\.?a/gi, ''),
        ) && !/prezzo\s+totale|totale\s+riga|importo\s+riga|valore\s+totale\s+riga/i.test(x.label || ''),
    );
    // «Totale … IVA inclusa» è il totale; «Totale … (IVA esclusa)» è l'imponibile
    A.totale.push(
      ...pairs(
        all,
        /(?:^|\b)(?:totale|importo|prezzo)?[^:\n\d]{0,30}?\(?(?:i\.?v\.?a\.?\s+(?:inclusa|compresa)|(?:inclusa|compresa)\s+i\.?v\.?a\.?|ivat[oa])\)?\s*:?/gi,
        acceptAmount,
      ).map(x => ({ ...x, score: x.score + 0.2 })),
    );
    A.imponibile.push(
      ...pairs(
        all,
        /(?:^|\b)(?:totale|importo|prezzo)[^:\n\d]{0,30}?\(?(?:i\.?v\.?a\.?\s+esclusa|esclus[ao]\s+i\.?v\.?a\.?|al\s+netto\s+(?:dell['’]\s?)?i\.?v\.?a\.?|oltre\s+i\.?v\.?a\.?)\)?\s*:?/gi,
        acceptAmount,
      ),
    );
    A.totale.sort((a, b) => b.score - a.score);
    A.imponibile.sort((a, b) => b.score - a.score);
    // senza un totale con l'etichetta: l'«Importo», «la somma di», «pari a», «corrispettivo»
    if (!A.totale.length)
      A.totale = pairs(
        all,
        /(?:^|\b)(?:importo(?:\s+(?:del\s+mandato|da\s+pagare|lordo))?|la\s+somma\s+(?:complessiva\s+)?di|pari\s+a|corrispettivo(?:\s+(?:di|pari\s+a))?)(?![\wÀ-ÿ])\s*:?/gi,
        acceptAmount,
      ).map(x => ({ ...x, score: x.score - 1 }));
    res.amounts = reconcile(A, type, all);
    const unTotale = res.amounts.conf !== 'bassa' || (A.totale.length && netto(A.totale, 2.3));
    // data, numero, scadenza
    // sicuri: i dati letti accanto alla loro etichetta, senza un altro valore altrettanto buono; gli altri sono da ricontrollare
    const sicuri = (res.sicuri = new Set(unTotale ? ['amount'] : []));
    res.date = docDate(all, kind, text, sicuri);
    res.number = docNumber(all, kind, text, sicuri);
    const sc = pairs(all, new RegExp(LBL.scadenza.source, 'gi'), acceptDate);
    res.due = sc.length ? sc[0].v : null;
    // chi emette e a chi è diretto
    const pp = parties(all, kind, text);
    for (const k of pp.sicuri) sicuri.add(k);
    res.issuer = pp.issuer;
    res.recipient = pp.recipient;
    return res;
  }
  const cellText = (lines, li, ci, labelOf) => {
    const L = lines[li];
    if (!L) return '';
    if (!labelOf) return L.cells[ci]?.text || '';
    return L.text;
  };
  function titleOf(lines) {
    // le prime righe con le parole del tipo (FATTURA, DETERMINAZIONE, PREVENTIVO…), preferendo il carattere più grande
    const top = lines.slice(0, 18);
    const KW =
      /\b(fattura|bolletta|parcella|accordo|incarico\s+di|condizioni\s+generali|scrittura\s+privata|nota\s+di\s+credito|invoice|preventivo|offerta|ricevuta|quietanza|determin(?:a|azione)|deliberazione|delibera|ordinanza|decreto|mandato\s+di\s+pagamento|contratto|verbale|avviso\s+pubblico|bando|cartella\s+di\s+pagamento|estratto\s+(?:di\s+)?conto|cedolino|busta\s+paga|certificazione\s+unica|visura|durc|modello\s+(?:di\s+pagamento\s+unificato\s+)?f\s?24|f24)\b/i;
    const cand = top.filter(L => KW.test(L.text));
    if (!cand.length) return '';
    const starts = L => {
      const m = KW.exec(L.text);
      return m && m.index <= 6 ? 1 : 0;
    };
    cand.sort((a, b) => starts(b) - starts(a) || b.size - a.size || a.y - b.y);
    return cand[0].text;
  }

  // gli importi: le etichette danno i candidati, la somma imponibile + IVA (+ bollo) = totale decide
  function reconcile(A, type, lines) {
    const best = arr => (arr.length ? arr[0].v : null);
    const near = (a, b) => a != null && b != null && Math.abs(a - b) <= 0.011 + Math.abs(b) * 0.00002;
    const T = A.totale.map(x => x.v),
      I = A.imponibile.map(x => x.v),
      V = A.iva.map(x => x.v),
      B = A.bollo.map(x => x.v);
    let tot = null,
      imp = null,
      iva = null,
      conf = 'bassa';
    // terne coerenti, dal totale con l'etichetta più forte
    outer: for (const t of uniq(T))
      for (const i of uniq(I)) {
        for (const v of uniq(V.length ? V : [0]))
          for (const b of [0, ...uniq(B)]) {
            if (near(i + v + b, t) && (v === 0 || v <= i * 0.25 + 0.02)) {
              tot = t;
              imp = i;
              iva = v || (V.length ? 0 : null);
              conf = 'alta';
              break outer;
            }
          }
      }
    if (tot == null) {
      tot = best(A.totale);
      imp = best(A.imponibile);
      iva = best(A.iva);
      // totale mancante ma imponibile e IVA presenti
      if (tot == null && imp != null && iva != null) {
        tot = Math.round((imp + iva) * 100) / 100;
        conf = 'media';
      }
      // imponibile + IVA trovati solo in parte: si ricava quello che manca
      if (tot != null && imp != null && iva == null && imp < tot) {
        const d = Math.round((tot - imp) * 100) / 100;
        if ([0.22, 0.1, 0.05, 0.04].some(r => Math.abs(imp * r - d) < 0.02)) iva = d;
      }
      if (tot != null && imp == null && iva != null && iva < tot) imp = Math.round((tot - iva) * 100) / 100;
      if (tot != null && (imp != null || iva != null)) conf = 'media';
      else if (tot != null) conf = A.totale[0]?.score >= 2.5 ? 'media' : 'bassa';
    }
    // IVA uguale a zero senza etichetta (forfettari): niente IVA
    if (iva === 0 && !V.length) iva = null;
    if (imp != null && tot != null && imp > tot + 0.01) imp = null;
    return {
      totale: tot,
      imponibile: imp,
      iva,
      netto: best(A.netto),
      ritenuta: A.ritenuta.length ? Math.abs(A.ritenuta[0].v) : null,
      bollo: best(A.bollo),
      conf,
    };
  }
  const uniq = a => [...new Set(a)];

  // una colonna con sotto una data per riga è un elenco (movimenti, registro): i suoi valori non sono i dati del documento
  const elenco = (lines, li) => lines.slice(li + 1, li + 8).filter(x => /^\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\b/.test(x.text.trim())).length > 1;
  const TITOLO = {
    fattura: /^\s*(?:fattura|parcella|bolletta|invoice)\b/i,
    notacredito: /^\s*nota\s+di\s+credito\b/i,
    preventivo: /^\s*(?:preventivo|offerta)\b/i,
    ricevuta: /^\s*(?:ricevuta|quietanza)\b/i,
    contratto: /^\s*contratto\b/i,
  };
  // il primo candidato vale se nessun altro, diverso, è buono quanto lui
  const netto = (c, almeno) => c[0].score >= almeno && !c.some(x => x.v !== c[0].v && x.score >= c[0].score - 0.05);
  function docDate(lines, kind, text, sicuri) {
    const L = [
      /(?:^|\b)(?<!\bin\s)(?:data\s+(?:del\s+|della\s+|dell['’]\s?|di\s+)?(?:prelievo|referto|documento|fattura|emissione|doc\.?|ricevuta|atto(?!\s+(?:di\s+)?costituzione)|contratto|richiesta|di\s+notifica|versamento|estratto(?:\s+conto)?|registrazione|protocollo|seduta|stampa)|emess[ao]\s+il|^del$|^date(?=\s*:)|invoice\s+date|date\s+of\s+issue|data(?!\s+(?:di\s+|del\s+|dell['’]\s?)?(?:scadenza|nascita|costituzione|iscrizione|nomina|addebito|accredito|valuta|pagamento|consegna|inizio|fine|scad|decorrenza|validit|ultimo|termine|bonifico|operazione)))(?![\wÀ-ÿ])\s*:?/gi,
    ];
    const cands = [];
    // nel corpo di un contratto le date con un'etichetta sono di altri atti («…emesso il 23/11/2023»)
    for (const re of L)
      for (const x of pairs(lines, re, acceptDate)) if ((kind.type !== 'contratto' || lines[x.li].text.length < 60) && !elenco(lines, x.li)) cands.push(x);
    // estratto conto: la fine del periodo
    if (kind.type === 'estratto')
      lines.slice(0, 40).forEach((Ln, li) => {
        const m = /\b(?:periodo|dal)\b.{0,30}?\bal\s+(.{6,22})/i.exec(Ln.text),
          d = m && dateIn(m[1]);
        if (d && d.at === 0) cands.push({ v: d.iso, score: 3, li });
      });
    // «Torino, 15 dicembre 2026» o «Letto e sottoscritto. Mantova, lì 5 gennaio 2026»: luogo e data, anche in fondo
    lines.forEach((Ln, li) => {
      const m = /(?:^|[.;]\s+)[A-ZÀ-Ý][\wÀ-ÿ'’ ]{1,30},\s+(?:l[iì]\s+)?(\S.{5,20})$/.exec(Ln.text.trim()),
        d = m && dateIn(m[1]);
      if (d && d.at === 0) cands.push({ v: d.iso, score: 1.9, li });
    });
    // «n. 145 del 12/03/2026», «… DEL 03/10/2026», «Carini, 18/09/2026», «al 30/09/2026»
    const top = lines.slice(0, 40);
    top.forEach((Ln, li) => {
      let m = /\b(?:nr\.?|numero|n°|n\.?(?![a-z]))\s*(?:[A-Z]{1,4}\s)?[\w\/\-.]+\s+(?:del|dd\.?|in\s+data)\s+(.{6,22})/i.exec(Ln.text);
      // «… della fattura n. 88 del …» in una lettera, «DDT n. 101 del …» in una fattura: è un altro documento citato
      const cited =
        m &&
        (() => {
          const before = Ln.text.slice(0, m.index).toLowerCase();
          const w =
            /(fattura|parcella|bolletta|nota\s+di\s+credito|ddt|documento\s+di\s+trasporto|ordine|contratto|delibera(?:zione)?|determina(?:zione)?|preventivo|offerta|ricevuta|protocollo|prot\.?|rep(?:ertorio|\.)?|verbale|ordinanza|decreto|mandato)\s*$/.exec(
              before.trim(),
            );
          // in un contratto «n. 98 del 9 maggio 2022» senza altro è quasi sempre una delibera o un decreto
          if (!w && kind.type === 'contratto') return !/^\s*contratto\b/i.test(before);
          if (!w) return /\b(?:rif\.?|riferimento|storno|relativ[oa]|oggetto)\b/.test(before);
          const ty = {
            fattura: 'fattura',
            parcella: 'fattura',
            bolletta: 'fattura',
            'nota di credito': 'notacredito',
            delibera: 'delibera',
            deliberazione: 'delibera',
            determina: 'determina',
            determinazione: 'determina',
            preventivo: 'preventivo',
            offerta: 'preventivo',
            ricevuta: 'ricevuta',
            contratto: 'contratto',
            verbale: 'verbale',
            ordinanza: 'ordinanza',
            decreto: 'decreto',
            mandato: 'mandato',
          }[w[1].replace(/\s+/g, ' ')];
          // «Documento di trasporto n. 512 del…» come intestazione è la data del documento stesso
          if (!ty && li < 8 && w.index === 0 && !['fattura', 'notacredito', 'lettera'].includes(kind.type)) return false;
          return !ty || (kind.type && ty !== kind.type) || /\b(?:rif\.?|riferimento|storno|relativ[oa]|sollecito)\b/.test(before);
        })();
      if (m && !cited) {
        const d = dateIn(m[1]);
        if (d) cands.push({ v: d.iso, score: 2.9 - li * 0.01, li });
      }
      m = /^(?:[A-Z][\wÀ-ÿ'’ ]{2,30}),\s+(?:l[iì]\s+)?(.{6,22})$/i.exec(Ln.text.trim());
      if (m) {
        const d = dateIn(m[1]);
        if (d && d.at === 0) cands.push({ v: d.iso, score: 2.0, li });
      }
      // nella riga del titolo: «Fattura n. 214 - Lucca, 08/06/2026»
      if (!cited && TITOLO[kind.type]?.test(Ln.text)) {
        const d = dateIn(Ln.text);
        if (d && !dateIn(Ln.text.slice(d.at + d.len)) && !/scad|entro/i.test(Ln.text)) cands.push({ v: d.iso, score: 2.25, li });
      }
      // su una riga sua, sotto il numero: «del 10/02/2026»
      m = Ln.cells.map(c => /^(?:del|emess[ao]\s+il|in\s+data)\s+(.{6,22})$/i.exec(c.text)).find(Boolean);
      if (m && dateIn(m[1])?.at === 0) cands.push({ v: dateIn(m[1]).iso, score: 2.3, li });
      m = /\b(?:al|del)\s+(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})\s*$/i.exec(Ln.text);
      if (m && /estratto|conto|saldo|situazione/i.test(Ln.text)) {
        const d = dateIn(m[1]);
        if (d) cands.push({ v: d.iso, score: 2.4, li });
      }
    });
    // una sola data da sola su una riga in alto («n. 22/2026» e sotto «29 giugno 2026»): è quella del documento
    if (kind.type === 'fattura' && !cands.length) {
      const sole = top.flatMap((Ln, li) =>
        Ln.cells.flatMap(c => (dateIn(c.text)?.at === 0 && dateIn(c.text).len === c.text.trim().length ? [{ v: dateIn(c.text).iso, li }] : [])),
      );
      if (new Set(sole.map(x => x.v)).size === 1 && !/scad|entro/i.test(lines[Math.max(0, sole[0].li - 1)].text)) cands.push({ ...sole[0], score: 1.95 });
    }
    {
      const dd = deedDate(
        lines
          .slice(0, 30)
          .map(x => x.text)
          .join(' '),
      );
      if (dd) cands.push({ v: dd, score: 2.7, li: 0 });
    }
    // cedolini e F24: la data del documento non è una data di pagamento o di accredito
    const bad = new Set();
    lines.forEach(Ln => {
      const m = /(?:accredito|valuta|nat[oa]\s+il|scadenza|scade|entro\s+il|fino\s+al|dal\s+\d|periodo)[^\n]{0,30}?(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})/i.exec(
        Ln.text,
      );
      if (m) {
        const d = dateIn(m[1]);
        if (d) bad.add(d.iso);
      }
    });
    const ok = cands.filter(c => !bad.has(c.v) || c.score >= 2.9).sort((a, b) => b.score - a.score || a.li - b.li);
    if (ok.length) {
      if (netto(ok, 1.9)) sicuri.add('date');
      return ok[0].v;
    }
    // senza un'etichetta la data è una supposizione: vale solo per i documenti contabili e gli atti, quando nel testo è la
    // sola o è scritta come «del 12/03/2026», «lì 12/03/2026»
    if (!['fattura', 'notacredito', 'preventivo', 'ricevuta', 'mandato', 'determina', 'delibera', 'ordinanza', 'decreto'].includes(kind.type)) return null;
    const k = kind.date,
      tutte = DocKind.dates(text);
    const certa =
      tutte.every(d => d.iso === k) ||
      tutte.some(d => d.iso === k && /(?:\bdata|\bdel|\bl[iì]|\baddì)\s*[,:]?\s*$/i.test(text.slice(Math.max(0, d.at - 12), d.at)));
    return k && !bad.has(k) && certa ? k : null;
  }

  function docNumber(lines, kind, text, sicuri) {
    const t = kind.type;
    const head = {
      fattura:
        /(?:^|\b)(?:(?:fattura|bolletta|parcella|notula|fatt\.|ft\.)(?:\s+(?:elettronica|immediata|differita|accompagnatoria|commerciale|semplificata|riepilogativa|sanitaria|(?:di|in)\s+(?:acconto|saldo|vendita|cortesia|anticipo)))?\s*(?:nr\.?|n°|num(?:ero)?\.?|n\.?(?![a-z])|#)|n\.?\s*fattura|numero\s+(?:documento|fattura|bolletta)|n\.?\s*(?:documento|bolletta)|documento\s+n\.?|^(?:fattura|parcella|bolletta)(?=\s+(?:[A-Z]{1,4}[\/\-]?)?\d[\w\/\-]*\s+del\b)|invoice\s+(?:no\.?|number|#|n\.?)|nr\.|^fattura(?=\s*:\s*[A-Z\d\/-]*\d))\s*:?/gi,
      notacredito: /(?:^|\b)(?:nota\s+di\s+credito\s*(?:n\.?|nr\.?|n°|num(?:ero)?\.?)|numero\s+documento)\s*:?/gi,
      preventivo: /(?:^|\b)(?:preventivo|offerta)\s*(?:n\.?|nr\.?|n°|num(?:ero)?\.?)\s*:?/gi,
      ricevuta: /(?:^|\b)(?:ricevuta|quietanza)(?:\s+di\s+pagamento|\s+fiscale)?\s*(?:nr\.?|n°|n\.?(?![a-z]))\s*:?/gi,
      determina: /(?:^|\b)(?:determin(?:a|azione)(?:\s+(?:dirigenziale|sindacale|del\s+responsabile))?\s*(?:nr\.?|n°|numero|n\.?(?![a-z])))\s*:?/gi,
      delibera: /(?:^|\b)(?:deliberazione|delibera|verbale\s+di\s+deliberazione)[^\n]{0,60}?(?:nr\.?|n°|n\.?(?![a-z]))\s*:?|^n\.\s*(?=\d)/gi,
      mandato: /(?:^|\b)(?:mandato(?:\s+di\s+pagamento)?\s*(?:nr\.?|n°|n\.?(?![a-z]))|n\.?\s*mandato)\s*:?/gi,
      contratto: /(?:^|\b)(?:rep(?:ertorio)?\.?\s*(?:nr\.?|n°|n\.?(?![a-z]))|contratto\s*(?:n\.?|nr\.?)|numero\s+(?:del\s+)?contratto)\s*:?/gi,
      durc: /(?:^|\b)numero\s+protocollo\s*:?/gi,
      cartella: /(?:^|\b)(?:cartella(?:\s+di\s+pagamento)?\s*(?:nr\.?|n°|n\.?(?![a-z]))|numero\s+cartella)\s*:?/gi,
      bando: /(?:^|\b)prot(?:ocollo)?\.?\s*(?:gen\.?\s*)?(?:nr\.?|n°|n\.?(?![a-z]))\s*:?/gi,
      lettera: /(?:^|\b)prot(?:ocollo)?\.?\s*(?:gen\.?\s*)?(?:nr\.?|n°|n\.?(?![a-z]))\s*:?/gi,
      ordinanza: /(?:^|\b)ordinanza[^\n]{0,20}?(?:nr\.?|n°|n\.?(?![a-z]))\s*:?/gi,
      decreto: /(?:^|\b)decreto[^\n]{0,20}?(?:nr\.?|n°|n\.?(?![a-z]))\s*:?/gi,
      verbale: /(?:^|\b)verbale[^\n]{0,20}?(?:nr\.?|n°|n\.?(?![a-z]))\s*:?/gi,
    }[t];
    const cands = [];
    if (head) for (const x of pairs(lines, head, acceptNumber)) cands.push(x);
    // la colonna «Numero» / «Numero documento» / «N.» in una testata a tabella
    if (!cands.length && ['fattura', 'notacredito', 'preventivo', 'ricevuta'].includes(t))
      for (const x of pairs(lines, /^(?:numero|n\.|n°|nr\.?)(?:\s*:|$|\s(?=\S*\d\S*$))/gi, acceptNumber)) cands.push({ ...x, score: x.score - 0.5 });
    // in una tabella: «Fattura» e sotto «n. 2026-0733»
    if (!cands.length && t === 'fattura') {
      const dopoN = x => (/^\s*(?:n\.|nr\.?|n°)/i.test(x) ? numberIn(x.replace(/^\s*(?:nr?[.°]*)\s*/i, '')) : null);
      for (const x of pairs(lines, /^fattura\s*:?$/gi, dopoN)) cands.push(x);
      // «Fattura | CC/26/10044» in due caselle della stessa riga
      if (!cands.length) for (const x of pairs(lines, /^fattura\s*:?$/gi, acceptNumber, { right: 1, below: 0 })) cands.push(x);
    }
    if (cands.length) {
      if (netto(cands, 1.3)) sicuri.add('number');
      return cands[0].v;
    }
    return kind.number || null;
  }

  // chi emette il documento e a chi è diretto
  const FORMS =
      /\b(?:s\.?\s?r\.?\s?l\.?(?:\s?s\.?)?|s\.?\s?p\.?\s?a\.?|s\.?\s?n\.?\s?c\.?|s\.?\s?a\.?\s?s\.?|s\.?\s?c\.?\s?a\.?\s?r\.?\s?l\.?|soc\.?\s+coop\.?|societ[àa]\s+cooperativa|onlus|a\.?s\.?d\.?|a\.?p\.?s\.?|ltd|gmbh|inc\.?|s\.?a\.?|sagl)\b/i,
    DI_NOME = /\bdi\s+[A-Z][a-zà-ÿ]+\s+[A-Z][a-zà-ÿ]+/; // «Falegnameria Conti di Conti Luca»
  const ENTE =
    /^(?:comune|citt[àa]|provincia|regione|libero\s+consorzio|azienda|asp|asl|universit[àa]|ministero|agenzia|camera\s+di\s+commercio|tribunale|corte|t\.?a\.?r\.?|inps|inail|istituto|banca|ente)\b/i;
  const NOT_NAME =
    /^(?:ditta$|fattura|invoice|nota\s+di\s+credito|preventivo|documento|pagina|page|data|totale|spett|cliente|destinatario|oggetto|mod(?:ello)?|cedolino|ricevuta|determin|delibera|verbale|contratto|accordo|incarico|avviso|cartella|estratto|visura|durc|f24|settore|servizio|ufficio|registro|n\.|prot|rep\.|contribuente|cup\b|cig\b|ordine|rif\b|delega|sezione|codice|intestatario|riepilog|modalit|descrizione|quantit|importo|prezzo|destinazione|luogo|consegna|indirizzo|lettera|attestat|certificat|polizza|scrittura|condizioni|richiesta|domanda|dichiarazion|procura|regolamento|bolletta|relazione|premess|art\.)/i;
  const tidy = s =>
    s
      .replace(/\s+/g, ' ')
      .replace(
        /^(?:spett\.?\s?le|spettabile|spett\.?li|egr\.?(?:egio)?|gent\.?(?:ile)?|sig\.?(?:ra|nor[ae]?)?\.?|ditta|alla\s+cortese\s+attenzione\s+(?:di|del(?:la)?)|c\.a\.)\s+/i,
        '',
      )
      .replace(/[\s,;:–-]+$/, '')
      .replace(/\s+[-–]\s+.*$/, '')
      .trim()
      .slice(0, 80);
  const titleCase = s =>
    s === s.toUpperCase() && ENTE.test(s)
      ? s
          .toLowerCase()
          .replace(/(^|[\s'’(-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase())
          .replace(/\b(Di|Del|Della|Degli|Delle|Dell'|Ed|E|Per|Il|La)\b/g, w => w.toLowerCase())
      : s;
  const ADDR =
    /^(?:via|viale|v\.le|piazza|p\.zza|corso|c\.so|largo|contrada|c\.da|vicolo|vico|strada|lungomare|località|loc\.|salita|calle|borgo|frazione|fraz\.|rione|zona\s+(?:industriale|artigianale))\s|\b(?:via|viale|piazza|corso|c\.so|p\.zza|largo|contrada|c\.da|lungomare)\s+[^\d,]{2,40}\s\d{1,4}\b/i;
  const looksName = s =>
    s &&
    s.length >= 3 &&
    !NOT_NAME.test(s) &&
    (!ADDR.test(s) || /^condominio\s/i.test(s)) &&
    !/:\s*$|^[\wÀ-ÿ. ]{1,24}:\s*\S/.test(s) &&
    !/\d{4,}|@|https?:|www\.|\d[.,]\d{2}\b|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\b(?:tel|fax|cap|euro|eur)\b/i.test(s) &&
    /[A-Za-zÀ-ÿ]{3}/.test(s);
  // un nome proprio, non un pezzo di frase: comincia con la maiuscola, è corto, non ha verbi né parole comuni in fila
  const ORG =
    /\b(?:studio|farmacia|laboratorio|scuola|liceo|accademia|associazione|fondazione|cooperativa|consorzio|condominio|hotel|albergo|ristorante|officina|impresa|ditta|falegnameria|tipografia|libreria|clinica|ospedale|poliambulatorio|museo|assicurazion[ie]|banc[ao]|cassa|agenzia|immobiliare|notaio|avv\.?|avvocato|dott\.?(?:ssa)?|ing\.|arch\.|geom\.|rag\.|eredi|f\.lli|fratelli|snc|srl|spa|sas)(?![\wÀ-ÿ])/i;
  const VERBI =
    /(?:^|\s)(?:si|è|e'|ha|hanno|sono|deve|devono|può|possono|potrà|dovrà|sarà|intende|conferisce|promette|concede|accetta|garantisce|impegna|presta|disciplina|quanto|segue|seguito|presente|presenti|non|che|legale\s+rappresentante)(?![\wÀ-ÿ])/i;
  const nomeProprio = s => {
    if (!looksName(s) || /^\d+[.)]\s/.test(s) || !/^["«“']?[A-ZÀ-Ý0-9]/.test(s) || VERBI.test(s) || /[;:!?]|,\s+[a-zà-ÿ]|[^.]\.\s+[a-z]/.test(s)) return false;
    const w = s.split(/\s+/),
      comuni = w.filter(
        x =>
          /^[a-zà-ÿ]/.test(x) &&
          !/^(?:di|de|da|del|dello|della|dei|degli|delle|e|ed|in|per|il|la|lo|al|alla|d['’]\S*|dell['’]\S*|all['’]\S*|snc|srl|spa|sas|s\.\S*)$/.test(x),
      );
    return w.length <= 10 && comuni.length <= (ORG.test(s) || FORMS.test(s) ? 2 : 0);
  };
  function parties(lines, kind, text) {
    const t = kind.type,
      first = lines.filter(L => L.page === lines[0]?.page);
    let issuer = null,
      recipient = null;
    const valueAfter = (re, accept = nomeProprio, opts) => {
      const p = pairs(
        lines,
        re,
        s => {
          const v = tidy(s.replace(/^\s*[:\-]?\s*/, ''));
          return v && accept(v) ? v : null;
        },
        opts,
      );
      return p.length ? p[0].v : null;
    };
    // riquadri della fattura elettronica: «Cedente/prestatore» e «Cessionario/committente», con «Denominazione» sotto
    const colOf = re => {
      for (const [li, L] of lines.entries()) for (const c of L.cells) if (re.test(c.text)) return { li, x0: c.x0, x1: c.x1, page: L.page };
      return null;
    };
    const inColumn = (col, labelRe) => {
      if (!col) return null;
      for (let li = col.li + 1; li < Math.min(lines.length, col.li + 14); li++) {
        const L = lines[li];
        if (L.page !== col.page) break;
        for (const c of L.cells) {
          if (c.x0 < col.x0 - 20 || c.x0 > col.x1 + 120) continue;
          const m = labelRe.exec(c.text);
          if (m) {
            const v = tidy(c.text.slice(m.index + m[0].length));
            if (v) return v;
          }
        }
      }
      return null;
    };
    // il foglio del ministero: «Dati del cedente / prestatore», poi «Denominazione: X» o «Nome: X», «Cognome: Y»
    const inSezione = re => {
      const da = lines.findIndex(L => re.test(L.text));
      if (da < 0) return null;
      const fino = lines.findIndex((L, i) => i > da && /^dati\s/i.test(L.text)),
        qui = lines.slice(da + 1, fino < 0 ? da + 12 : Math.min(fino, da + 12)).map(L => L.text),
        uno = e => qui.map(x => e.exec(x)?.[1].trim()).find(Boolean);
      return uno(/^denominazione\s*:\s*(.+)$/i) || [uno(/^nome\s*:\s*(.+)$/i), uno(/^cognome\s*:\s*(.+)$/i)].filter(Boolean).join(' ') || null;
    };
    const sicuri = [];
    const ced = colOf(/^cedente\s*\/?\s*prestatore|^fornitore\b/i),
      ces = colOf(/^cessionario\s*\/?\s*committente|^cliente\s*\(|^committente\b/i);
    if (ced) issuer = inColumn(ced, /^(?:denominazione|ragione\s+sociale|cognome\s+nome|nome\s+e\s+cognome)\s*:?\s*/i);
    if (ces) recipient = inColumn(ces, /^(?:denominazione|ragione\s+sociale|cognome\s+nome|nome\s+e\s+cognome)\s*:?\s*/i);
    issuer ||= inSezione(/^dati\s+del\s+cedente/i);
    recipient ||= inSezione(/^dati\s+del\s+cessionario/i);
    // l'ente o la ditta indicati come tali
    if (!issuer)
      issuer = valueAfter(
        /(?:^|\b)(?:ente\s+creditore|ente\s+emittente|emittente|mittente(?!\s*\/)|fornitore|venditore|venduto\s+da|prestatore)(?![\wÀ-ÿ])\s*:?/gi,
        // in una fattura «Venditore: Pace» è la persona che ha seguito la vendita
        v => nomeProprio(v) && !/^(?:\(|fornitore\b)/i.test(v) && (!['fattura', 'notacredito'].includes(t) || FORMS.test(v) || ENTE.test(v)),
        { below: 1, right: 2 },
      );
    // DURC, visura: il soggetto è la «Denominazione / ragione sociale»
    if (!issuer && ['durc', 'visura'].includes(t)) issuer = valueAfter(/(?:^|\b)denominazione(?:\s*\/\s*ragione\s+sociale)?\b\s*:?/gi);
    // F24: il contribuente (cognome e nome o denominazione)
    if (!issuer && t === 'f24') {
      const m =
        /cognome,?\s+denominazione\s+o\s+ragione\s+sociale\s*:?\s*([A-ZÀ-Ý][A-ZÀ-Ý'’.&\- ]{1,60}?)(?:\s{2,}|\s+nome\s*:?\s*([A-ZÀ-Ý'’\- ]{2,40}))?\s*$/im.exec(
          text,
        );
      if (m) issuer = (m[1].trim() + (m[2] ? ' ' + m[2].trim() : '')).trim();
    }
    // atti della PA: l'ente dell'intestazione
    const PA = ['determina', 'delibera', 'ordinanza', 'decreto', 'bando', 'verbale', 'mandato', 'contratto', 'lettera'];
    if (!issuer && PA.includes(t)) {
      const hd = first.slice(0, 8).find(L => ENTE.test(L.text.trim()) && L.text.length < 60);
      if (hd) {
        const cs = hd.cells.map(c => c.text);
        let n = cs[0];
        for (let k = 1; k < cs.length && (/^(?:di|del|della|dello|dei|degli|delle|d['’])\s/i.test(cs[k]) || /^[\wÀ-ÿ]+$/.test(n)); k++) n += ' ' + cs[k];
        issuer = titleCase(tidy(n));
      }
    }
    // estratto conto: la banca nominata nelle prime righe (i nomi dei movimenti sono altri)
    if (!issuer && t === 'estratto')
      for (const L of first.slice(0, 8)) {
        const v = L.text.split(/\s+[-–]\s+|\s{3,}/).find(x => /^(?:banc[ao]|bcc|cassa|credito|poste)\b/i.test(x.trim()) && nomeProprio(x.trim()));
        if (v && !issuer) issuer = v.trim();
      }
    // visura catastale: la rilascia l'Agenzia delle Entrate; il comune è quello degli immobili
    if (t === 'visuracat') issuer = /agenzia\s+delle\s+entrate/i.test(text) ? 'Agenzia delle Entrate' : null;
    if (issuer) sicuri.push('issuer');
    // «Alfa S.p.A. Sede legale: Via del Commercio 1» sulla stessa riga
    const senzaSede = x => x.replace(/[\s,–-]+(?:sede\s+(?:legale|operativa|amministrativa)|(?:via|viale|piazza|corso)\s+[A-ZÀ-Ý]).*$/i, '');
    // fatture: il nome più in evidenza in alto (carattere più grande), che non sia il titolo del documento
    if (!issuer && ['fattura', 'notacredito'].includes(t)) {
      // un nome con la sua partita IVA poco sotto
      const conPiva = (L, c) => {
        const li = first.indexOf(L);
        return first
          .slice(li + 1, li + 7)
          .some(x =>
            x.cells.some(
              d =>
                (Math.abs(d.x0 - c.x0) < c.size || Math.abs(d.x0 + d.x1 - c.x0 - c.x1) < c.size) &&
                /\bp(?:art(?:ita)?)?\.?\s?(?:iva|i\.)|\bc\.?f\.|codice\s+fiscale/i.test(d.text),
            ),
          );
      };
      const largo = Math.max(...first.flatMap(L => L.cells.map(c => c.x1))),
        top = first.slice(0, 14).filter(L => L.y < (first[0]?.y || 0) + 260);
      const cand = top
        .flatMap(L => L.cells.map(c => ({ c, L })))
        .filter(({ c }) => looksName(tidy(senzaSede(c.text))) && !/^(?:spett|egr|gent|al\s|alla\s|ai\s|cliente|destinatario|intestat|bill\s+to)/i.test(c.text))
        .map(({ c, L }) => ({
          v: tidy(senzaSede(c.text)),
          size: c.size,
          y: L.y,
          L,
          c,
          piva: conPiva(L, c),
          destra: c.x0 > largo * 0.5,
          form: FORMS.test(c.text) || ENTE.test(c.text),
        }));
      // a parità di carattere chi scrive sta a sinistra, il destinatario a destra
      cand.sort(
        (a, b) => (Math.abs(b.size - a.size) > 0.05 * a.size ? b.size - a.size : 0) || a.destra - b.destra || b.piva - a.piva || b.form - a.form || a.y - b.y,
      );
      if (cand.length && cand[0].size >= 0.95 * (cand[cand.length - 1].size || 0)) issuer = titleCase(cand[0].v.split(/\s+[-–]\s+/)[0]);
      // in evidenza davvero, o è lo stesso che si trova nel testo
      const medio = first.map(L => L.size).sort((a, b) => a - b)[first.length >> 1] || 0;
      if (
        issuer &&
        ((cand[0].piva && !cand[0].destra && first.indexOf(cand[0].L) < 3) ||
          cand[0].size > medio * 1.15 ||
          (kind.party && cand[0].v.toLowerCase().startsWith(kind.party.toLowerCase())))
      )
        sicuri.push('issuer');
    }
    // altrimenti: l'intestazione. Il nome più in evidenza in alto vale solo se ha la forma di una ditta, di un ente o di uno
    // studio, o se sotto ci sono il suo indirizzo o la partita IVA: un titolo o una frase non sono chi emette
    if (!issuer && !['estratto', 'visuracat'].includes(t) && !(t === 'contratto' && !first.slice(0, 3).some(L => FORMS.test(L.text) || ORG.test(L.text)))) {
      const top = first.slice(0, 14).filter(L => L.y < (first[0]?.y || 0) + 260),
        sotto = (c, L) =>
          top
            .slice(top.indexOf(L) + 1, top.indexOf(L) + 4)
            .some(N =>
              N.cells.some(d => d.x0 < c.x1 && d.x1 > c.x0 && (ADDR.test(d.text) || /p\.?\s?iva|partita\s+iva|c\.\s?f\.|sede\s+legale/i.test(d.text))),
            );
      const cand = top
        .flatMap(L => L.cells.map(c => ({ c, L })))
        .filter(({ c }) => !/^(?:spett|egr|gent|al\s|alla\s|ai\s|cliente|destinatario|intestat|bill\s+to)/i.test(c.text))
        .map(({ c, L }) => ({
          v: tidy(c.text.replace(/^(?:azienda|ditta|denominazione|ragione\s+sociale)\s*:\s*/i, '')),
          size: c.size,
          y: L.y,
          form: FORMS.test(c.text) || DI_NOME.test(c.text) || ENTE.test(c.text) || ORG.test(c.text),
          c,
          L,
        }))
        .filter(x => nomeProprio(x.v) && (x.form || (/\s/.test(x.v) && sotto(x.c, x.L))));
      cand.sort((a, b) => b.size - a.size || b.form - a.form || a.y - b.y);
      if (cand.length) issuer = titleCase(cand[0].v.split(/\s+[-–]\s+/)[0]);
    }
    // l'ente o la società trovati nel testo valgono solo se stanno nell'intestazione
    if (
      !issuer &&
      kind.party &&
      nomeProprio(kind.party) &&
      !['contratto', 'estratto', 'visuracat'].includes(t) &&
      first.slice(0, 5).some(L => L.text.toLowerCase().startsWith(kind.party.toLowerCase()))
    )
      issuer = kind.party;
    if (recipient) sicuri.push('recipient');
    // il destinatario: dopo «Spett.le», «Cliente», «Destinatario», «Intestata a», «Bill to», «Beneficiario», «Dipendente», «Intestatario», «Al …»
    if (!recipient) {
      const R =
        /(?:^|\b)(?:(?:gentile|egregio|spett(?:\.?\s?le|abile))\s+client[ei]|spett(?:\.?\s?l[ei]|abil[ei])?(?:\.?\s+ditta)?|indirizzo\s+di\s+fatturazione|dati\s+(?:di\s+|per\s+la\s+)?fatturazione|fatturat[oa]\s+a|(?<!\b(?:cod(?:ice|\.)|num(?:ero|\.)|n\.|servizio)\s*)cliente(?:\s*\/\s*[a-zà-ù]+)?|paziente|proprietario|assistit[oa]|destinatario(?:\s+(?:dell['’]\s?avviso|avviso|del\s+pagamento))?|intestat[ao]\s+a|intestatario(?:\s+(?:fattura|documento|del\s+documento|della\s+fattura))?|titolare|bill(?:ed)?\s+to|^(?:a|per)(?=\s*:)|(?:all['’]\s?|alla\s+)?(?:c\.\s?a\.|cortese\s+attenzione|att(?:\.ne|enzione))(?:\s+(?:di|del(?:la|l['’])?|dei))?|(?:ricevut[oa]|versat[oa]|pagat[oa])\s+da(?:l(?:la|l['’]|lo)?)?(?:\s+sig\.?(?:ra|nor[ae]?)?\.?)?|sold\s+to|beneficiario|dipendente|^al(?:la|l['’]|le|lo|i)?(?=\s+[A-ZÀ-Ý"«])|egr(?:\.|egio)?\s+(?:sig\.?(?:ra|nor[ae]?)?\.?|dott\.?(?:ssa)?|avv\.?)?|gent(?:\.|ile|\.?\s?m[oa])?\s+(?:sig\.?(?:\s?ra|nor[ae]?)?\.?|dott\.?(?:ssa)?)?|cessionario(?:\s*\/\s*committente)?)\b\.?\s*:?/gi;
      const acc = s => {
        if (/:\s*$/.test(s.trim()) || /^\s*\(/.test(s)) return null;
        let v = tidy(
          s
            .replace(/^\s*[:\-]?\s*/, '')
            .replace(/\s*[,(-]\s*(?:c\.?\s?f\.?|p\.?\s?iva|cod\.?\s?fisc|vat|partita|matricola)[\s\S]*$/i, '')
            .replace(/\s*,\s*(?:IT)?[A-Z0-9]{11,16}\s*$/i, '')
            .replace(/\s*(?:,|\s-)\s*(?:via|viale|piazza|corso|largo|vicolo|strada)\s[\s\S]*$/i, '')
            .replace(/\s+(?:matricola|c\.?f\.?)\b[\s\S]*$/i, ''),
        );
        if (!nomeProprio(v) || v.length > 70) return null;
        if (/^[A-ZÀ-Ý]{2,}\s+[A-ZÀ-Ý]{2,}$/.test(v) && t === 'cedolino') v = v.split(' ').reverse().join(' ');
        return v;
      };
      const p = pairs(lines, R, acc, { right: 2, below: 2 }).filter(x => x.where !== 'sotto' || !elenco(lines, x.li));
      // escluso chi emette
      const pick = (t === 'estratto' ? p.filter(x => /intestat|titolare/i.test(x.label)) : p).find(x => !issuer || x.v.toLowerCase() !== issuer.toLowerCase());
      if (pick) {
        recipient = pick.v;
        if (!p.some(x => x.score >= pick.score - 0.05 && ![recipient, issuer].some(y => y && y.toLowerCase() === x.v.toLowerCase()))) sicuri.push('recipient');
      }
    }
    // senza un'etichetta: il nome sopra un indirizzo, come sulla finestra della busta
    if (!recipient && ['fattura', 'notacredito'].includes(t)) {
      const sopra = [];
      first.forEach((L, li) => {
        for (const c of L.cells) {
          // a filo a sinistra, o a destra se l'indirizzo è allineato al margine destro
          const insieme = d => Math.abs(d.x0 - c.x0) < c.size || Math.abs(d.x1 - c.x1) < c.size * 0.5,
            giu = first
              .slice(li + 1, li + 8)
              .map(x => x.cells.find(insieme)?.text)
              .filter(Boolean),
            sotto = k => giu[k - 1] || '',
            v = tidy(c.text);
          if (!looksName(v) || !ADDR.test(sotto(1)) || !/^(?:I-)?\d{5}\s+[A-ZÀ-Ý]/i.test(sotto(2))) continue;
          const titolo = li && first[li - 1].cells.find(insieme)?.text;
          if (/consegna|spedizione|destinazione|fornitura/i.test(titolo || '') || (issuer && v.toLowerCase().startsWith(issuer.toLowerCase().slice(0, 12))))
            continue;
          sopra.push(v);
        }
      });
      if (sopra.length) recipient = sopra[0];
      if (sopra.length === 1 && sicuri.includes('issuer')) sicuri.push('recipient');
    }
    // atti: la ditta/beneficiario nominata nel testo
    if (!recipient && ['contratto', 'mandato'].includes(t)) {
      const m = /\b(?:la\s+ditta|ditta|societ[àa]|impresa)\s+([A-Z][A-Z0-9À-Ý&'’.\- ]{2,60}?(?:S\.?R\.?L\.?|S\.?P\.?A\.?|S\.?N\.?C\.?|S\.?A\.?S\.?))/.exec(
        text,
      );
      if (m) recipient = tidy(m[1]);
    }
    if (recipient && /^al\s+comune|^alla\s+regione/i.test(recipient)) recipient = recipient.replace(/^al(?:la)?\s+/i, '');
    return { issuer: issuer ? titleCase(issuer) : null, recipient: recipient ? titleCase(recipient) : null, sicuri };
  }
  return { layout, analyze, pairs, amountOf, dateIn, numberIn, itemsFromPdf };
})();

/* =====================================================================
   «Estrai i dati»: i dati chiave di uno o più documenti (anche scansioni) in Excel, Word o PDF.
   Per ogni documento: tipo, data, numero, controparte, oggetto, importi (totale, imponibile, IVA),
   scadenze, codici fiscali e partite IVA verificati, IBAN verificati, CIG, CUP, protocollo, PEC,
   email, telefoni, riferimenti normativi, persone e indirizzi, con la pagina in cui compaiono.
   Con tanti file insieme diventa un elenco (es. i giustificativi di una rendicontazione).
   ===================================================================== */
export const KeyData = (() => {
  const CATS = {
    tipo: 'Tipo di documento',
    data: 'Data',
    numero: 'Numero',
    parti: 'Parti',
    controparte: 'Emesso da',
    destinatario: 'Destinatario',
    oggetto: 'Oggetto',
    importo: 'Importi',
    scadenza: 'Scadenze',
    cf: 'Codici fiscali',
    piva: 'Partite IVA',
    iban: 'IBAN',
    cig: 'CIG',
    cup: 'CUP',
    prot: 'Protocollo',
    pec: 'PEC',
    email: 'Email',
    tel: 'Telefoni',
    norma: 'Riferimenti normativi',
    nome: 'Persone',
    indirizzo: 'Indirizzi',
    nascita: 'Nascita',
    doc: 'Documenti d’identità',
    targa: 'Targhe',
    altro: 'Altri codici',
    date: 'Altre date',
  };
  // gruppi mostrati come scelte
  const GROUPS = [
    ['doc', 'Dati del documento', ['tipo', 'data', 'numero', 'parti', 'controparte', 'destinatario', 'oggetto']],
    ['importi', 'Importi e scadenze', ['importo', 'scadenza']],
    ['fisco', 'Codici fiscali e partite IVA', ['cf', 'piva']],
    ['banca', 'IBAN', ['iban']],
    ['appalti', 'CIG, CUP, protocollo', ['cig', 'cup', 'prot']],
    ['contatti', 'PEC, email, telefoni', ['pec', 'email', 'tel']],
    ['norme', 'Riferimenti normativi', ['norma']],
    ['persone', 'Persone, indirizzi, documenti', ['nome', 'indirizzo', 'nascita', 'doc', 'targa']],
    ['altro', 'Altri codici e date', ['altro', 'date']],
  ];
  const AMOUNT = /(?<![\d.,])(?:€\s*|EUR\s*)?([+-]?\d{1,3}(?:\.\d{3})+,\d{2}|[+-]?\d{1,9},\d{2})(?![\d,])(?:\s*(?:€|EUR|euro))?/gi;
  const parseAmount = s => +s.replace(/\./g, '').replace(',', '.');
  const AMOUNT_LABELS = [
    [
      'Totale',
      /\btotale\s+(?:documento|fattura|da\s+pagare|complessivo|generale|dovuto|importo|a\s+pagare|ivato|lordo)\b|\bimporto\s+totale\b|\btotale\s*(?:€|eur)?\s*:?\s*$/i,
    ],
    ['Netto a pagare', /\bnetto\s+(?:a\s+pagare|da\s+pagare|in\s+busta)\b/i],
    ['Imponibile', /\bimponibile\b|\btotale\s+imponibile\b/i],
    ['IVA', /\b(?:totale\s+)?i\.?v\.?a\.?\b|\bimposta\b/i],
    ['Ritenuta', /\britenuta\b/i],
    ['Bollo', /\bbollo\b/i],
    ['Saldo', /\bsaldo\b/i],
    ['Importo', /\bimporto\b|\bsomma\s+di\b|\bpari\s+a\b|\bcorrispettivo\b|\bspesa\b/i],
  ];
  const fmtEuro = v => v.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const fmtDate = iso => (iso ? iso.split('-').reverse().join('/') : '');
  function extract(pages) {
    const items = [],
      seen = new Map();
    const add = (cat, value, page, ctx = '', extra = {}) => {
      value = String(value).replace(/\s+/g, ' ').trim();
      if (!value) return;
      const key = cat + '|' + (extra.norm || value).toUpperCase();
      if (seen.has(key)) {
        seen.get(key).count++;
        return;
      }
      const it = { cat, value, page, ctx: ctx.replace(/\s+/g, ' ').trim().slice(0, 140), count: 1, ...extra };
      seen.set(key, it);
      items.push(it);
    };
    const full = pages.map(x => x.text).join('\n');
    // il documento nel suo insieme
    const k = typeof DocKind !== 'undefined' ? DocKind.classify(full) : {};
    for (const { p, text } of pages) {
      const each = (re, fn) => {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text))) {
          if (!m[0]) {
            re.lastIndex++;
            continue;
          }
          fn(m);
        }
      };
      const around = (i, n = 60) => text.slice(Math.max(0, i - n), i + n);
      const lineBefore = i => {
        const s = text.lastIndexOf('\n', i - 1);
        return text.slice(Math.max(s + 1, i - 70), i);
      };
      // dati personali e fiscali (verificati con le cifre di controllo)
      if (typeof PiiKit !== 'undefined') {
        const cfs = PiiKit.cfsOf(text);
        for (const f of PiiKit.detect(text, { cfs })) {
          if (f.cat === 'cf' && !PiiKit.cfValid(f.text.replace(/\s/g, ''))) continue;
          // partita IVA che non supera il controllo ma è dopo l'etichetta: si tiene, segnalata
          if (f.cat === 'piva' && !f.sure && !/(p\.?\s?iva|partita\s+iva|vat)/i.test(lineBefore(f.start))) continue;
          if (f.cat === 'piva' && !f.sure) {
            add('piva', f.text.replace(/^IT\s?/i, '') + ' (cifra di controllo errata)', p, around(f.start), { norm: f.text.replace(/\D/g, '') });
            continue;
          }
          if (f.cat === 'nome' && !f.sure) continue;
          const v =
            f.cat === 'cf'
              ? f.text.replace(/\s/g, '').toUpperCase()
              : f.cat === 'iban'
                ? f.text
                    .replace(/\s/g, '')
                    .toUpperCase()
                    .replace(/(.{4})/g, '$1 ')
                    .trim()
                : f.text;
          if (f.cat === 'email' && (/pec|legalmail|postacert|cert\.|arubapec|sicurezzapostale|pec\.it/i.test(f.text) || /\bpec\b/i.test(lineBefore(f.start))))
            add('pec', f.text.toLowerCase(), p, around(f.start));
          else add(f.cat, v, p, around(f.start), { norm: v.replace(/\s/g, '') });
        }
      }
      // CIG (dopo l'etichetta) e CUP (anche senza: il formato è riconoscibile)
      each(/\bC\.?\s?I\.?\s?G\.?\s*(?:n\.?|nr\.?|:|°)?\s*([A-Z0-9]{10})\b/g, m => add('cig', m[1], p, around(m.index)));
      each(/\bC\.?\s?U\.?\s?P\.?\s*(?:n\.?|nr\.?|:|°)?\s*([A-Z]\d{2}[A-Z]\d{2}[A-Z0-9]{9})\b/g, m => add('cup', m[1], p, around(m.index)));
      each(/(?<![A-Z0-9])([A-Z]\d{2}[A-Z]\d{2}\d{9})(?![A-Z0-9])/g, m => add('cup', m[1], p, around(m.index)));
      // protocollo (con la data, se c'è)
      each(
        /\bprot(?:ocollo)?\.?\s*(?:gen(?:erale)?\.?\s*)?(?:n\.?|nr\.?|num\.?|°)?\s*[:.]?\s*(\d[\d\/\-.]{1,18}\d|\d)(?:\s+(?:del|dd\.?)\s+(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}))?/gi,
        m => add('prot', m[1] + (m[2] ? ` del ${m[2]}` : ''), p, around(m.index), { norm: m[1] }),
      );
      // importi con la loro etichetta
      each(AMOUNT, m => {
        const before = lineBefore(m.index),
          v = parseAmount(m[1]);
        if (!isFinite(v) || Math.abs(v) < 0.01) return;
        // non è un importo: percentuali, quantità con unità, codici
        if (/%\s*$/.test(text.slice(m.index + m[0].length, m.index + m[0].length + 2))) return;
        const lab = AMOUNT_LABELS.find(([, re]) => re.test(before));
        const label = lab ? lab[0] : /[€]|eur/i.test(m[0]) ? 'Importo' : null;
        if (!label) return;
        add('importo', `${label}: ${fmtEuro(v)}`, p, around(m.index), { label, amount: v, norm: label + v.toFixed(2) });
      });
      // date: scadenze a parte; le altre date tutte (la data del documento è nei dati del documento)
      if (typeof DocKind !== 'undefined')
        for (const d of DocKind.dates(text)) {
          const b = text.slice(Math.max(0, d.at - 50), d.at);
          if (/nat[oa]\s+(?:a\s+\S+\s+)?il\s*$|nascita\s*:?\s*$/i.test(b)) continue;
          if (
            /scadenz\w*\s*(?:il|:)?\s*$|scade\s+il\s*$|entro\s+(?:e\s+non\s+oltre\s+)?il\s*$|termine\s+(?:ultimo\s+)?(?:del|il|:)?\s*$|valid\w*\s+(?:fino\s+)?al\s*$/i.test(
              b,
            )
          )
            add('scadenza', fmtDate(d.iso), p, around(d.at), { iso: d.iso, norm: d.iso });
          else add('date', fmtDate(d.iso), p, around(d.at), { iso: d.iso, norm: d.iso });
        }
      // riferimenti normativi
      each(
        /\b(?:art(?:icolo|t)?\.?\s*\d+[\w\-]*(?:,?\s*(?:comma|co\.)\s*\d+[\w\-]*)?(?:,?\s*(?:lett(?:era)?\.?)\s*[a-z]\)?)?\s*,?\s*(?:del(?:la|l')?\s+)?)?(?:D\.?\s?Lgs\.?|D\.?\s?L\.?|D\.?\s?P\.?\s?R\.?|D\.?\s?M\.?|D\.?\s?P\.?\s?C\.?\s?M\.?|L\.|Legge|L\.\s?R\.|Legge\s+regionale|Reg(?:olamento)?\.?\s*\(?(?:UE|CE)\)?|Direttiva)\s*(?:n\.?|nr\.?)?\s*\d+\s*(?:\/\s*\d{2,4}|\s+del\s+\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\s+del\s+\d{1,2}\s+\w+\s+\d{4})/gi,
        m => add('norma', m[0].replace(/\s+/g, ' '), p, around(m.index), { norm: m[0].replace(/[\s.]/g, '').toUpperCase() }),
      );
      // altri codici utili
      each(/\b(IT\d{3}E\d{8})\b/g, m => add('altro', 'POD ' + m[1], p, around(m.index)));
      each(/\bPDR\s*[:n.°]*\s*(\d{14})\b/gi, m => add('altro', 'PDR ' + m[1], p, around(m.index)));
      each(/\bREA\s*[:n.°]*\s*([A-Z]{2}\s?[-–]?\s?\d{4,7})\b/g, m => add('altro', 'REA ' + m[1].replace(/\s+/g, ''), p, around(m.index)));
      each(/\b(?:codice\s+)?ATECO\s*(?:20\d\d)?\s*[:n.°]*\s*(\d{2}(?:\.\d{1,2}){1,2})\b/gi, m => add('altro', 'ATECO ' + m[1], p, around(m.index)));
      each(/\bcodice\s+tributo\s*[:n.°]*\s*(\d{4}|[A-Z]{2}\d{2})\b/gi, m => add('altro', 'Codice tributo ' + m[1], p, around(m.index)));
      each(/\b(?:matricola|codice\s+cliente|n\.?\s*cliente|n\.?\s*pratica|pratica\s+n\.?)\s*[:n.°]*\s*([A-Z0-9][\w\/\-]{3,20})/gi, m =>
        add('altro', m[0].replace(/\s+/g, ' ').trim(), p, around(m.index)),
      );
    }
    const pick = cat => items.filter(i => i.cat === cat);
    const amounts = pick('importo');
    const best = lab => {
      const l = amounts.filter(a => a.label === lab);
      return l.length ? l.reduce((a, b) => (Math.abs(b.amount) > Math.abs(a.amount) ? b : a)).amount : null;
    };
    const summary = {
      tipo: k.label ? k.label[0].toUpperCase() + k.label.slice(1) : '',
      data: k.date ? fmtDate(k.date) : '',
      dataISO: k.date || null,
      numero: k.number || '',
      controparte: k.party || '',
      oggetto: k.subject || '',
      totale: best('Totale') ?? best('Netto a pagare') ?? (amounts.length === 1 ? amounts[0].amount : null),
      imponibile: best('Imponibile'),
      iva: best('IVA'),
      scadenza: pick('scadenza').map(x => x.value)[0] || '',
      cf: pick('cf').map(x => x.value),
      piva: pick('piva').map(x => x.value.replace(/^IT\s?/i, '')),
      iban: pick('iban').map(x => x.value),
      cig: pick('cig').map(x => x.value),
      cup: pick('cup').map(x => x.value),
      pec: pick('pec').map(x => x.value),
      prot: pick('prot').map(x => x.value),
    };
    // i dati del documento come voci (così compaiono anche nell'elenco completo)
    const head = [
      ['tipo', summary.tipo],
      ['data', summary.data],
      ['numero', summary.numero],
      ['controparte', summary.controparte],
      ['oggetto', summary.oggetto],
    ]
      .filter(([, v]) => v)
      .map(([cat, value]) => ({ cat, value, page: null, ctx: '', count: 1 }));
    return { items: [...head, ...items], summary, kind: k };
  }
  // con l'impaginazione (posizioni delle parole): campi del documento letti accanto alle loro etichette
  function extractLayout(pages) {
    if (typeof DocFields === 'undefined' || !pages.some(p => p.items && p.items.length)) return extract(pages);
    const F = DocFields.analyze(pages);
    // le voci (codici, importi, date…) sul testo ricostruito riga per riga, pagina per pagina
    const byPage = pages.map(pg => ({
      p: pg.p,
      text:
        F.lines
          .filter(L => L.page === pg.p)
          .map(L => L.text)
          .join('\n') ||
        pg.text ||
        '',
    }));
    const r = extract(byPage);
    const k = F.kind || {},
      s = r.summary,
      A = F.amounts;
    s.tipoId = k.type || null;
    if (k.label) s.tipo = k.label[0].toUpperCase() + k.label.slice(1);
    if (F.date) {
      s.dataISO = F.date;
      s.data = fmtDate(F.date);
    } else {
      s.dataISO = null;
      s.data = '';
    }
    if (F.number) s.numero = F.number;
    s.controparte = F.issuer || ''; // incerto: meglio vuoto
    s.destinatario = F.recipient || '';
    if (A.totale != null) s.totale = A.totale;
    s.imponibile = A.imponibile ?? null;
    s.iva = A.iva ?? null;
    if (A.netto != null) s.netto = A.netto;
    if (A.ritenuta != null) s.ritenuta = A.ritenuta;
    s.importiCerti = A.conf;
    if (F.due) {
      s.scadenzaISO = F.due;
      s.scadenza = fmtDate(F.due);
    }
    return testa({ items: r.items, summary: s, kind: k });
  }
  // le voci di testa (i dati del documento nel suo insieme) rifatte dai valori del riepilogo
  function testa(r) {
    const s = r.summary;
    const head = [
      ['tipo', s.tipo],
      ['data', s.data],
      ['numero', s.numero],
      ...(s.parti
        ? s.parti.map(p => ['parti', `${p.nome} (${p.ruolo.toLowerCase()})`])
        : [
            ['controparte', s.controparte],
            ['destinatario', s.destinatario],
          ]),
      ['oggetto', s.oggetto],
    ]
      .filter(([, v]) => v)
      .map(([cat, value]) => ({ cat, value, page: null, ctx: '', count: 1 }));
    r.items = [...head, ...r.items.filter(it => it.page != null)];
    return r;
  }
  return { extract, extractLayout, testa, CATS, GROUPS, fmtEuro };
})();
