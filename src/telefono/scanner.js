import { toast } from '../app/avvio.js';
import { h, ic } from '../app/fondamenta.js';
import { attesa, vibra } from '../telefono.js';
import { Firma } from './firma.js';
/* Dal telefono, sul telefono: la richiesta del computer e lo scanner dal vivo (rilevatore del foglio, nitidezza, scatto) */
/* =====================================================================
     TELEFONO: la richiesta del computer e lo scanner dal vivo
     ===================================================================== */
export function richiesta(can, m) {
  document.querySelector('.tf-chiede')?.remove();
  if (Scanner.aperto && m.cosa !== 'firma') {
    Scanner.adotta(m);
    return;
  }
  const per = m.per ? ` per «${String(m.per).slice(0, 60)}»` : '';
  const titolo =
    {
      scan: `${can.nomeAltro || 'Il computer'} chiede una scansione${per}`,
      foto: `${can.nomeAltro || 'Il computer'} chiede una foto${per}`,
      firma: `${can.nomeAltro || 'Il computer'} chiede la tua firma${per}`,
    }[m.cosa] || 'Richiesta dal computer';
  const sotto =
    m.cosa === 'firma'
      ? 'Firma con il dito sullo schermo: la firma compare subito sul computer.'
      : 'Inquadra i fogli uno dopo l’altro: lo scatto parte da solo quando il foglio è fermo e a fuoco.';
  const no = () => {
    box.remove();
    can.manda({ t: 'chiedi-no', id: m.id });
  };
  const via = () => {
    box.remove();
    if (m.cosa === 'firma') Firma.apri(can, m);
    else Scanner.apri(can, { rid: m.id, modo: m.cosa === 'foto' ? 'foto' : m.modo || 'pagine' });
  };
  const box = h(
    'div',
    { class: 'tf-chiede', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tf-chiede-t' },
    h(
      'div',
      { class: 'tf-chiede-in' },
      h('span', { class: 'tf-chiede-ic' }, ic(m.cosa === 'firma' ? 'penna' : 'camera', 30)),
      h('h2', { id: 'tf-chiede-t' }, titolo),
      h('p', {}, sotto),
      h(
        'button',
        { type: 'button', class: 'btn primary big', 'data-autofocus': '', onclick: via },
        ic(m.cosa === 'firma' ? 'penna' : 'camera', 20),
        m.cosa === 'firma' ? 'Firma' : 'Inizia',
      ),
      h('button', { type: 'button', class: 'btn ghost', onclick: no }, 'Non ora'),
    ),
  );
  document.body.append(box);
  vibra(50);
  requestAnimationFrame(() => box.querySelector('[data-autofocus]')?.focus());
  can.on(t => {
    if (t === 'chiuso') box.remove();
  });
}

/* ---------- rilevatore leggero del foglio (per la guida e lo scatto automatico, non per il ritaglio) ----------
     Su un fotogramma di ~190 px in grigi: soglia di Otsu, la zona (chiara o scura) che contiene il centro, il suo
     involucro convesso ridotto a quattro vertici. Pochi millisecondi anche su un telefono lento; il ritaglio vero lo
     fa il computer sulla foto intera, con il motore di Migliora scansioni. */
export function rileva(g, w, hh, { stretto = false } = {}) {
  const n = w * hh;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += g[i];
  if (sum / n < 26) return { motivo: 'buio' };
  let mig = null,
    motivo = 'nessuno';
  // il testo (scuro su chiaro) spezzerebbe il foglio: una chiusura morfologica lo cancella e lascia i bordi dove sono
  for (const chiaro of [true, false]) {
    const gg = chiaro ? minimo(massimo(g, w, hh, 3), w, hh, 3) : massimo(minimo(g, w, hh, 3), w, hh, 3);
    const t = otsu(gg);
    if (t.sep < 9) {
      if (chiaro) motivo = 'contrasto';
      continue;
    }
    const r = zona(gg, w, hh, t.t, chiaro, stretto);
    if (r.quad) {
      if (!mig || r.voto > mig.voto) mig = r;
      if (chiaro && r.voto > 0.12) break;
    } else if (chiaro) motivo = r.motivo || motivo;
  }
  return mig || { motivo };
}

function otsu(g) {
  const n = g.length,
    hist = new Uint32Array(256);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    hist[g[i]]++;
    sum += g[i];
  }
  let sB = 0,
    wB = 0,
    best = 0,
    t = 128;
  for (let k = 0; k < 256; k++) {
    wB += hist[k];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sB += k * hist[k];
    const d = sB / wB - (sum - sB) / wF,
      v = wB * wF * d * d;
    if (v > best) {
      best = v;
      t = k;
    }
  }
  return { t, sep: Math.sqrt(best) / n };
}

// massimo e minimo su una finestra (2r+1)×(2r+1), separabili (righe poi colonne), senza chiamate nel ciclo interno
function massimo(g, w, hh, r) {
  const a = new Uint8Array(g.length),
    b = new Uint8Array(g.length);
  for (let y = 0, o = 0; y < hh; y++, o += w)
    for (let x = 0; x < w; x++) {
      let v = 0;
      const e = o + Math.min(w - 1, x + r);
      for (let k = o + Math.max(0, x - r); k <= e; k++) {
        const q = g[k];
        if (q > v) v = q;
      }
      a[o + x] = v;
    }
  for (let y = 0; y < hh; y++) {
    const y0 = Math.max(0, y - r) * w,
      y1 = Math.min(hh - 1, y + r) * w;
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = y0 + x; k <= y1 + x; k += w) {
        const q = a[k];
        if (q > v) v = q;
      }
      b[y * w + x] = v;
    }
  }
  return b;
}

function minimo(g, w, hh, r) {
  const a = new Uint8Array(g.length),
    b = new Uint8Array(g.length);
  for (let y = 0, o = 0; y < hh; y++, o += w)
    for (let x = 0; x < w; x++) {
      let v = 255;
      const e = o + Math.min(w - 1, x + r);
      for (let k = o + Math.max(0, x - r); k <= e; k++) {
        const q = g[k];
        if (q < v) v = q;
      }
      a[o + x] = v;
    }
  for (let y = 0; y < hh; y++) {
    const y0 = Math.max(0, y - r) * w,
      y1 = Math.min(hh - 1, y + r) * w;
    for (let x = 0; x < w; x++) {
      let v = 255;
      for (let k = y0 + x; k <= y1 + x; k += w) {
        const q = a[k];
        if (q < v) v = q;
      }
      b[y * w + x] = v;
    }
  }
  return b;
}

function zona(g, w, hh, t, chiaro, stretto) {
  const n = w * hh,
    dentro = i => (chiaro ? g[i] > t : g[i] <= t);
  // il punto della zona più vicino al centro (entro un quarto del lato)
  const cx = w >> 1,
    cy = hh >> 1,
    R = Math.round(Math.min(w, hh) * 0.25);
  let seme = -1;
  for (let r = 0; r <= R && seme < 0; r += 2)
    for (let dy = -r; dy <= r && seme < 0; dy += Math.max(1, r))
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx,
          y = cy + dy;
        if (x >= 0 && y >= 0 && x < w && y < hh && dentro(y * w + x)) {
          seme = y * w + x;
          break;
        }
      }
  if (seme < 0) return { motivo: 'nessuno' };
  const vis = new Uint8Array(n),
    pila = new Int32Array(n),
    x0 = new Int16Array(hh).fill(w),
    x1 = new Int16Array(hh).fill(-1);
  let sp = 0,
    area = 0,
    bL = 0,
    bR = 0,
    bT = 0,
    bB = 0;
  pila[sp++] = seme;
  vis[seme] = 1;
  while (sp) {
    const i = pila[--sp],
      y = (i / w) | 0,
      x = i - y * w;
    area++;
    if (x < x0[y]) x0[y] = x;
    if (x > x1[y]) x1[y] = x;
    if (x === 0) bL++;
    if (x === w - 1) bR++;
    if (y === 0) bT++;
    if (y === hh - 1) bB++;
    if (x > 0 && !vis[i - 1] && dentro(i - 1)) {
      vis[i - 1] = 1;
      pila[sp++] = i - 1;
    }
    if (x < w - 1 && !vis[i + 1] && dentro(i + 1)) {
      vis[i + 1] = 1;
      pila[sp++] = i + 1;
    }
    if (y > 0 && !vis[i - w] && dentro(i - w)) {
      vis[i - w] = 1;
      pila[sp++] = i - w;
    }
    if (y < hh - 1 && !vis[i + w] && dentro(i + w)) {
      vis[i + w] = 1;
      pila[sp++] = i + w;
    }
  }
  if (area < n * 0.06) return { motivo: 'piccolo' };
  if (bL > hh * 0.12 || bR > hh * 0.12 || bT > w * 0.12 || bB > w * 0.12) return { motivo: area > n * 0.55 ? 'fuori' : 'nessuno' };
  // contorno (estremi di ogni riga) → involucro convesso → quattro vertici
  const P = [];
  let pieno = 0;
  for (let y = 0; y < hh; y++)
    if (x1[y] >= 0) {
      P.push([x0[y], y], [x1[y] + 1, y], [x0[y], y + 1], [x1[y] + 1, y + 1]);
      pieno += x1[y] - x0[y] + 1;
    }
  let Hl = involucro(P);
  while (Hl.length > 4) {
    let mi = 0,
      ma = Infinity;
    for (let i = 0; i < Hl.length; i++) {
      const a = Hl[(i + Hl.length - 1) % Hl.length],
        b = Hl[i],
        c = Hl[(i + 1) % Hl.length],
        s = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
      if (s < ma) {
        ma = s;
        mi = i;
      }
    }
    Hl.splice(mi, 1);
  }
  if (Hl.length < 4) return { motivo: 'nessuno' };
  // ordine: alto-sinistra, alto-destra, basso-destra, basso-sinistra
  const s0 = Hl.reduce((k, p, i) => (p[0] + p[1] < Hl[k][0] + Hl[k][1] ? i : k), 0);
  Hl = [...Hl.slice(s0), ...Hl.slice(0, s0)];
  if ((Hl[1][0] - Hl[0][0]) * (Hl[3][1] - Hl[0][1]) - (Hl[1][1] - Hl[0][1]) * (Hl[3][0] - Hl[0][0]) < 0) Hl = [Hl[0], Hl[3], Hl[2], Hl[1]];
  let aq = 0;
  for (let i = 0; i < 4; i++) {
    const a = Hl[i],
      b = Hl[(i + 1) % 4];
    aq += a[0] * b[1] - b[0] * a[1];
  }
  aq = Math.abs(aq) / 2;
  const fill = pieno / aq,
    frac = aq / n;
  const lati = Hl.map((p, i) => Math.hypot(Hl[(i + 1) % 4][0] - p[0], Hl[(i + 1) % 4][1] - p[1]));
  const ang = Hl.map((p, i) => {
    const a = Hl[(i + 3) % 4],
      c = Hl[(i + 1) % 4],
      u = [a[0] - p[0], a[1] - p[1]],
      v = [c[0] - p[0], c[1] - p[1]];
    return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180) / Math.PI;
  });
  if (frac < 0.1) return { motivo: 'piccolo' };
  if (fill < 0.86 || fill > 1.12 || ang.some(a => a < 50 || a > 130) || Math.min(...lati) < Math.max(...lati) * (stretto ? 0.08 : 0.22))
    return { motivo: 'nessuno' };
  return { quad: Hl.map(([x, y]) => [x / w, y / hh]), area: frac, voto: frac * Math.min(1, fill) };
}

function involucro(P) {
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    lo = [],
    up = [];
  for (const p of P) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
    up.push(p);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}

// nitidezza: varianza del laplaciano su un ritaglio a piena risoluzione al centro del foglio
export function nitidezza(g, w, hh) {
  let s = 0,
    s2 = 0,
    n = 0;
  for (let y = 1; y < hh - 1; y += 1)
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x,
        l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      s += l;
      s2 += l * l;
      n++;
    }
  return n ? s2 / n - (s / n) ** 2 : 0;
}

/* ---------- lo scanner del telefono ---------- */
const MODI = [
  ['pagine', 'Pagine', 'layers'],
  ['libro', 'Libro', 'layout'],
  ['documento', 'Documento', 'user'],
  ['scontrino', 'Scontrino', 'receipt'],
  ['foto', 'Foto', 'camera'],
];

export const Scanner = (() => {
  let st = null;
  const SUGG = {
    buio: 'Più luce',
    contrasto: 'Metti il foglio su un piano di colore diverso',
    fuori: 'Allontanati: inquadra tutto il foglio',
    piccolo: 'Avvicinati al foglio',
    nessuno: 'Inquadra il foglio',
  };
  async function apri(can, { rid = 0, modo = 'pagine' } = {}) {
    if (st) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('Questo browser non può usare la fotocamera dal vivo: usa «Foto e file»', 'error');
      return;
    }
    st = {
      can,
      rid,
      modo,
      n: 0,
      inviate: [],
      lato: 'fronte',
      auto: true,
      vivo: true,
      storia: [],
      picco: 0,
      armato: true,
      ultimo: 0,
      scatto: false,
      rif: null,
      q: null,
      qv: null,
      fermoDa: 0,
      persoDa: 0,
      motivo: 'nessuno',
      motivoDa: performance.now(),
    };
    const video = h('video', { class: 'tf-video', playsinline: '', muted: '', autoplay: '' });
    const tela = h('canvas', { class: 'tf-tela', 'aria-hidden': 'true' });
    const lampo = h('div', { class: 'tf-lampo', 'aria-hidden': 'true' });
    const guida = h('div', { class: 'tf-guida', role: 'status', 'aria-live': 'polite' }, 'Avvio la fotocamera…');
    const latoEl = h('div', { class: 'tf-lato', hidden: true });
    const torciaBtn = h(
      'button',
      {
        type: 'button',
        class: 'tf-tb',
        hidden: true,
        'aria-pressed': 'false',
        'aria-label': 'Torcia',
        title: 'Torcia',
        onclick: () => usaTorcia(!st.torcia),
      },
      ic('bulb', 22),
    );
    const autoBtn = h(
      'button',
      {
        type: 'button',
        class: 'tf-auto on',
        'aria-pressed': 'true',
        onclick: () => {
          st.auto = !st.auto;
          autoBtn.classList.toggle('on', st.auto);
          autoBtn.setAttribute('aria-pressed', st.auto);
          autoBtn.lastChild.textContent = st.auto ? 'Automatico' : 'Manuale';
        },
      },
      ic('spark', 16),
      h('span', {}, 'Automatico'),
    );
    const modi = h(
      'div',
      { class: 'tf-modi', role: 'radiogroup', 'aria-label': 'Che cosa inquadri' },
      MODI.map(([k, t, i]) => h('button', { type: 'button', role: 'radio', class: 'tf-modo', 'data-m': k, onclick: () => cambiaModo(k) }, ic(i, 16), t)),
    );
    const miniatura = h('div', { class: 'tf-mini', 'aria-hidden': 'true' });
    const conta = h('span', { class: 'tf-conta' }, '0');
    const togliUltima = h(
      'button',
      {
        type: 'button',
        class: 'tf-tb tf-togli',
        hidden: true,
        'aria-label': 'Togli l’ultimo scatto',
        title: 'Togli l’ultimo scatto',
        onclick: () => togli(),
      },
      ic('back', 20),
    );
    const scattoBtn = h('button', { type: 'button', class: 'tf-scatto', 'aria-label': 'Scatta', onclick: () => scatta(true) }, h('i'));
    const fineBtn = h(
      'button',
      { type: 'button', class: 'btn primary tf-fine', disabled: true, onclick: () => fine() },
      ic('check', 18),
      h('span', {}, 'Fine'),
    );
    const chiudiBtn = h(
      'button',
      { type: 'button', class: 'tf-tb', 'aria-label': 'Chiudi lo scanner', title: 'Chiudi', onclick: () => chiudi({ annulla: true }) },
      ic('x', 22),
    );
    const box = h(
      'div',
      { class: 'tf-scanner', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Scanner' },
      h('div', { class: 'tf-alto' }, chiudiBtn, modi, torciaBtn),
      h('div', { class: 'tf-vista' }, video, tela, lampo, h('div', { class: 'tf-sopra' }, guida, latoEl, autoBtn)),
      h('div', { class: 'tf-basso' }, h('div', { class: 'tf-sx' }, miniatura, conta, togliUltima), scattoBtn, fineBtn),
    );
    Object.assign(st, { box, video, tela, lampo, guidaEl: guida, latoEl, torciaBtn, autoBtn, modi, miniatura, conta, togliUltima, fineBtn, scattoBtn });
    document.body.append(box);
    document.documentElement.classList.add('tf-aperto');
    cambiaModo(modo, true);
    st.offCan = can.on((t, x) => {
      if (t === 'chiuso') {
        toast('Collegamento con il computer interrotto', 'error');
        chiudi({ annulla: true, muto: true });
      }
      if (t === 'file' && x.dir === 'out' && x.interno) aggiornaConta();
    });
    st.tasto = e => {
      if (e.key === 'Escape') chiudi({ annulla: true });
    };
    document.addEventListener('keydown', st.tasto);
    try {
      st.flusso = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        audio: false,
      });
    } catch (e) {
      chiudi({ annulla: true, muto: true });
      toast(
        e.name === 'NotAllowedError' ? 'Permesso della fotocamera negato: concedilo nelle impostazioni del browser' : 'Fotocamera non disponibile',
        'error',
      );
      return;
    }
    if (!st) {
      return;
    }
    video.srcObject = st.flusso;
    await video.play().catch(() => {});
    st.traccia = st.flusso.getVideoTracks()[0];
    try {
      const cap = st.traccia.getCapabilities?.() || {};
      if (cap.torch) torciaBtn.hidden = false;
      if ((cap.focusMode || []).includes('continuous')) st.traccia.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    } catch {}
    // la foto vera (dove c'è): senza lampo, alla risoluzione più alta
    try {
      if (typeof ImageCapture !== 'undefined') {
        st.ic = new ImageCapture(st.traccia);
        st.icOpz = {};
        st.ic
          .getPhotoCapabilities()
          .then(c => {
            if ((c.fillLightMode || []).includes('off')) st.icOpz.fillLightMode = 'off';
            if (c.imageWidth?.max) st.icOpz.imageWidth = c.imageWidth.max;
          })
          .catch(() => {});
      }
    } catch {}
    prendiSchermo();
    st.visib = () => {
      if (document.visibilityState === 'visible') prendiSchermo();
    };
    document.addEventListener('visibilitychange', st.visib);
    giro();
  }
  async function prendiSchermo() {
    try {
      if ('wakeLock' in navigator && st) st.wl = await navigator.wakeLock.request('screen');
    } catch {}
  }
  function usaTorcia(on) {
    if (!st?.traccia) return;
    st.traccia
      .applyConstraints({ advanced: [{ torch: on }] })
      .then(() => {
        if (!st) return;
        st.torcia = on;
        st.torciaBtn.setAttribute('aria-pressed', on);
      })
      .catch(() => toast('Torcia non disponibile', 'error'));
  }
  function cambiaModo(k, primo) {
    st.modo = k;
    st.lato = 'fronte';
    st.armato = true;
    st.storia = [];
    st.modi.querySelectorAll('.tf-modo').forEach(b => {
      const on = b.dataset.m === k;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', on);
    });
    st.autoBtn.hidden = k === 'foto';
    aggiornaLato();
    if (!primo) guida(k === 'foto' ? 'Inquadra e scatta' : 'Inquadra il foglio');
  }
  function aggiornaLato() {
    const el = st.latoEl;
    if (st.modo === 'documento') {
      el.hidden = false;
      el.textContent = st.lato === 'fronte' ? 'Fronte del documento' : 'Ora il retro';
    } else if (st.modo === 'libro') {
      el.hidden = false;
      el.textContent = 'Libro aperto: due pagine per scatto';
    } else if (st.modo === 'scontrino') {
      el.hidden = false;
      el.textContent = 'Scontrino intero, anche lungo';
    } else el.hidden = true;
  }
  function guida(t) {
    if (st.guidaEl.textContent !== t) st.guidaEl.textContent = t;
  }
  // ogni ~90 ms: rilevamento, guida, scatto automatico
  const PIC = document.createElement('canvas'),
    NIT = document.createElement('canvas');
  function giro() {
    if (!st || !st.vivo) return;
    const v = st.video,
      prossimo = () => {
        if (!st || !st.vivo) return;
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => setTimeout(giro, 60));
        else setTimeout(giro, 90);
      };
    try {
      if (v.readyState >= 2 && v.videoWidth) passo();
    } catch (e) {
      console.warn(e);
    }
    prossimo();
  }
  function grigi(cv, src, sx, sy, sw, sh, w, hh) {
    cv.width = w;
    cv.height = hh;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, sx, sy, sw, sh, 0, 0, w, hh);
    const d = g.getImageData(0, 0, w, hh).data,
      out = new Uint8Array(w * hh);
    for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return out;
  }
  function passo() {
    const v = st.video,
      vw = v.videoWidth,
      vh = v.videoHeight,
      t = performance.now();
    const k = 192 / Math.max(vw, vh),
      w = Math.max(16, Math.round(vw * k)),
      hh = Math.max(16, Math.round(vh * k));
    const g = grigi(PIC, v, 0, 0, vw, vh, w, hh);
    st.ultimoG = { g, w, hh };
    if (st.modo === 'foto') {
      st.q = null;
      disegna(null, 0);
      guida('Inquadra e scatta');
      return;
    }
    const r = rileva(g, w, hh, { stretto: st.modo === 'scontrino' });
    if (r.quad) {
      st.persoDa = 0;
      const prima = st.storia.length ? st.storia[st.storia.length - 1].q : null;
      const mossa = prima ? Math.max(...r.quad.map((p, i) => Math.hypot(p[0] - prima[i][0], p[1] - prima[i][1]))) : 1;
      st.storia.push({ t, q: r.quad });
      while (st.storia.length && t - st.storia[0].t > 1500) st.storia.shift();
      if (mossa > 0.025) st.fermoDa = t;
      st.q = r.quad;
      // la nitidezza al centro del foglio, sui pixel veri della fotocamera
      const cx = (r.quad.reduce((s, p) => s + p[0], 0) / 4) * vw,
        cy = (r.quad.reduce((s, p) => s + p[1], 0) / 4) * vh,
        L = Math.min(256, vw >> 2, vh >> 2);
      const n = nitidezza(
        grigi(NIT, v, Math.max(0, Math.min(vw - L, cx - L / 2)), Math.max(0, Math.min(vh - L, cy - L / 2)), L, L, Math.min(L, 160), Math.min(L, 160)),
        Math.min(L, 160),
        Math.min(L, 160),
      );
      st.picco = Math.max(st.picco * 0.97, n);
      const fermo = t - st.fermoDa,
        nitido = n >= st.picco * 0.72 && n > 4;
      // dopo uno scatto: si riparte quando il foglio cambia (contenuto diverso, spostato o tolto)
      if (!st.armato && st.rif) {
        const sp = Math.max(...r.quad.map((p, i) => Math.hypot(p[0] - st.rif.q[i][0], p[1] - st.rif.q[i][1])));
        if (sp > 0.08 || diff(g, st.rif.g) > 16) st.armato = true;
      }
      const pronto = st.armato && fermo > 650 && nitido && t - st.ultimo > 1200 && !st.scatto;
      disegna(r.quad, st.armato ? Math.min(1, fermo / 650) : 0);
      if (!st.armato)
        guida(st.modo === 'libro' ? 'Volta pagina' : st.modo === 'documento' && st.lato === 'retro' ? 'Gira il documento' : 'Metti il foglio successivo');
      else if (!st.auto) guida('Tocca il pulsante per scattare');
      else if (fermo < 650) guida('Tieni fermo…');
      else if (!nitido) guida('Messa a fuoco…');
      if (pronto && st.auto) scatta(false);
    } else {
      if (!st.persoDa) st.persoDa = t;
      if (t - st.persoDa > 450) {
        st.armato = true;
        st.q = null;
        st.storia = [];
      }
      disegna(null, 0);
      if (r.motivo !== st.motivo) {
        st.motivo = r.motivo;
        st.motivoDa = t;
      }
      // il consiglio cambia solo se resta valido per un attimo (niente scritte che lampeggiano)
      if (t - st.motivoDa > 500)
        guida(r.motivo === 'buio' && !st.torcia && !st.torciaBtn.hidden ? 'Più luce: accendi la torcia' : SUGG[r.motivo] || SUGG.nessuno);
    }
  }
  function diff(a, b) {
    if (!b || a.length !== b.length) return 255;
    let s = 0;
    for (let i = 0; i < a.length; i += 3) s += Math.abs(a[i] - b[i]);
    return s / (a.length / 3);
  }
  // il bordo del foglio sopra il video (con «contain», ciò che si vede è ciò che si scatta)
  function disegna(q, avanzamento) {
    const c = st.tela,
      r = c.getBoundingClientRect(),
      dpr = Math.min(2, devicePixelRatio || 1),
      W = Math.round(r.width * dpr),
      H = Math.round(r.height * dpr);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    if (!q) {
      st.qv = null;
      return;
    }
    const vw = st.video.videoWidth,
      vh = st.video.videoHeight,
      s = Math.min(W / vw, H / vh),
      ox = (W - vw * s) / 2,
      oy = (H - vh * s) / 2;
    const P = q.map(([x, y]) => [ox + x * vw * s, oy + y * vh * s]);
    st.qv = st.qv ? st.qv.map((p, i) => [p[0] + (P[i][0] - p[0]) * 0.55, p[1] + (P[i][1] - p[1]) * 0.55]) : P;
    g.beginPath();
    st.qv.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = `rgba(14,165,233,${0.12 + 0.22 * avanzamento})`;
    g.fill();
    g.lineWidth = 3 * dpr;
    g.strokeStyle = avanzamento >= 1 ? '#22C55E' : '#38BDF8';
    g.stroke();
    for (const [x, y] of st.qv) {
      g.beginPath();
      g.arc(x, y, 6 * dpr, 0, Math.PI * 2);
      g.fillStyle = '#fff';
      g.fill();
    }
  }
  // lo scatto: la foto intera (la più grande che la fotocamera dà) con il bordo trovato come suggerimento per il computer
  async function scatta(manuale) {
    if (!st || st.scatto) return;
    const v = st.video,
      vw = v.videoWidth,
      vh = v.videoHeight;
    if (!vw) return;
    st.scatto = true;
    st.ultimo = performance.now();
    const q = st.q,
      modo = st.modo,
      lato = st.lato,
      g0 = st.ultimoG;
    try {
      st.lampo.classList.remove('via');
      void st.lampo.offsetWidth;
      st.lampo.classList.add('via');
      vibra(35);
      const c = document.createElement('canvas');
      c.width = vw;
      c.height = vh;
      c.getContext('2d').drawImage(v, 0, 0);
      let blob = null,
        quad = q;
      // fotocamere che danno poco video (molti Android a 1080p): la foto vera ha più pixel; il suggerimento del bordo
      // vale solo se la foto ha la stessa forma del video
      if (st.ic && Math.min(vw, vh) < 1400) {
        try {
          const ph = await Promise.race([st.ic.takePhoto(st.icOpz).catch(() => st.ic.takePhoto()), attesa(3500).then(() => null)]);
          if (ph && ph.size > 50000) {
            const bm = await createImageBitmap(ph);
            const ok = Math.abs(bm.width / bm.height - vw / vh) < 0.03 && Math.min(bm.width, bm.height) > Math.min(vw, vh);
            bm.close?.();
            if (ok) blob = ph;
          }
        } catch {}
      }
      if (!blob) blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
      c.width = c.height = 0;
      if (!st || !blob) return;
      st.n++;
      const nome = `${modo === 'documento' ? 'documento-' + lato : modo === 'foto' ? 'foto' : 'pagina'}-${st.n}.jpg`;
      const f = new File([blob], nome, { type: 'image/jpeg', lastModified: Date.now() });
      const meta = { rid: st.rid, n: st.n, modo, lato: modo === 'documento' ? lato : undefined, quad: quad || null };
      st.can.invia([f], { interno: true, meta });
      st.inviate.push({ n: st.n, f });
      // dopo lo scatto si aspetta un foglio diverso (se il foglio era stato trovato)
      st.rif = g0 && q ? { g: g0.g, q } : null;
      st.armato = !q;
      if (modo === 'documento') {
        st.lato = lato === 'fronte' ? 'retro' : 'fronte';
        aggiornaLato();
      }
      mini(blob);
      aggiornaConta();
      guida(modo === 'foto' ? 'Foto inviata' : 'Fatto!');
    } catch (e) {
      console.warn(e);
      toast('Scatto non riuscito: riprova', 'error');
    } finally {
      if (st) st.scatto = false;
    }
  }
  function mini(blob) {
    const u = URL.createObjectURL(blob),
      im = h('img', { alt: '', src: u, onload: () => setTimeout(() => URL.revokeObjectURL(u), 1000) });
    st.miniatura.replaceChildren(im);
    st.miniatura.classList.remove('arriva');
    void st.miniatura.offsetWidth;
    st.miniatura.classList.add('arriva');
  }
  function aggiornaConta() {
    if (!st) return;
    const out = st.can.file.filter(x => x.dir === 'out' && x.interno && st.inviate.some(y => y.f === x.f));
    const ok = out.filter(x => x.stato === 'consegnato').length;
    st.conta.textContent = String(st.inviate.length);
    st.conta.title = `${ok} di ${st.inviate.length} arrivate al computer`;
    st.fineBtn.disabled = !st.inviate.length;
    st.fineBtn.lastChild.textContent = st.inviate.length ? `Fine (${st.inviate.length})` : 'Fine';
    st.togliUltima.hidden = !st.inviate.length;
    if (st.finito) st.finito(out, ok);
  }
  function togli() {
    const u = st.inviate.pop();
    if (!u) return;
    st.can.manda({ t: 'pag-via', id: st.rid, n: u.n });
    if (st.modo === 'documento') {
      st.lato = st.lato === 'fronte' ? 'retro' : 'fronte';
      aggiornaLato();
    }
    const prima = st.inviate[st.inviate.length - 1];
    if (prima) mini(prima.f);
    else st.miniatura.replaceChildren();
    st.armato = true;
    aggiornaConta();
    toast('Ultimo scatto tolto');
  }
  function ferma() {
    if (!st) return;
    st.vivo = false;
    st.flusso?.getTracks().forEach(t => t.stop());
    st.wl?.release?.();
    st.offCan?.();
    document.removeEventListener('keydown', st.tasto);
    document.removeEventListener('visibilitychange', st.visib);
  }
  function chiudi({ annulla = false, muto = false } = {}) {
    if (!st) return;
    const s = st;
    if (annulla && s.inviate.length && !muto) {
      if (
        !confirm(
          `Chiudere lo scanner? ${s.inviate.length === 1 ? 'La pagina già mandata resta' : `Le ${s.inviate.length} pagine già mandate restano`} sul computer.`,
        )
      )
        return;
    }
    ferma();
    s.box.remove();
    document.documentElement.classList.remove('tf-aperto');
    st = null;
    if (annulla) s.can.manda({ t: 'scan-chiuso', id: s.rid, n: s.inviate.length });
  }
  // «Fine»: il computer impagina; qui si aspetta che tutte le foto siano arrivate
  function fine() {
    if (!st || !st.inviate.length) return;
    const s = st;
    s.can.manda({ t: 'scan-fine', id: s.rid, n: s.inviate.length });
    ferma();
    const stato = h('p', { class: 'tf-fatto-s', role: 'status', 'aria-live': 'polite' });
    const ok = h(
      'div',
      { class: 'tf-fatto' },
      h('span', { class: 'tf-fatto-ic' }, ic('check', 34, 2.6)),
      h('h2', {}, s.inviate.length === 1 ? 'Una pagina al computer' : `${s.inviate.length} pagine al computer`),
      stato,
      h(
        'div',
        { class: 'tf-fatto-b' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => via() }, 'Chiudi'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn big',
            onclick: () => {
              via();
              apri(s.can, { rid: 0, modo: s.modo });
            },
          },
          ic('camera', 18),
          'Scansiona altro',
        ),
      ),
    );
    const via = () => {
      s.offCan?.();
      s.box.remove();
      document.documentElement.classList.remove('tf-aperto');
      if (st === s) st = null;
    };
    s.box.replaceChildren(ok);
    s.finito = (out, n) => {
      stato.textContent = n >= s.inviate.length ? 'Arrivate tutte, identiche. Il computer le sta impaginando.' : `In invio: ${n} di ${s.inviate.length}…`;
    };
    st = s;
    st.vivo = false;
    aggiornaConta();
    st.offCan = s.can.on((t, x) => {
      if (t === 'file' && x.dir === 'out' && x.interno) aggiornaConta();
    });
  }
  function chiusoDalComputer(m) {
    if (!st || (m.id && st.rid !== m.id)) return;
    if (st.vivo) {
      ferma();
      st.box.remove();
      document.documentElement.classList.remove('tf-aperto');
      st = null;
      toast(m.esito === 'fatto' ? 'Fatto: le pagine sono sul computer' : 'Il computer ha chiuso la richiesta');
    }
  }
  function adotta(m) {
    if (st) {
      st.rid = m.id;
      if (m.cosa === 'foto' && st.modo !== 'foto') cambiaModo('foto');
    }
  }
  return {
    apri,
    chiusoDalComputer,
    adotta,
    get aperto() {
      return !!st && st.vivo;
    },
    _rileva: rileva,
  };
})();
