import { pdfSafe } from './avvio.js';
import { IS_SITE } from './fondamenta.js';
import { BRAND_TTF, StandardFonts, fontkit, librerie, pronte, rgb } from './librerie.js';
/* Il marchio file360: logo animato */
/* =====================================================================
   Brand — logo, colori e carattere di file360, gli stessi nel sito
   e nei file prodotti (PDF del bilancio XBRL, ricevute, rapporti, Excel).
   Logo «Orbita»: il foglio al centro, un'orbita che gli gira intorno (tutto quello che puoi fare al file,
   senza che il file se ne vada) e un satellite giallo, il risultato che arriva.
   ===================================================================== */
export const Brand = (() => {
  const C = {
    accent: '#5A2BFF',
    accent2: '#4518E6',
    soft: '#ECE6FF',
    ink: '#15122E',
    ink2: '#38345A',
    muted: '#615D7E',
    bg: '#F4F2FF',
    surface2: '#F0EDFB',
    surface3: '#E4E0F5',
    line: '#E1DCF5',
    line2: '#CFC8EC',
    fold: '#B8A6FF',
    orbit: '#FF3D7F',
    sun: '#FFC234',
    ok: '#00875F',
  };
  /* esagono con gli angoli arrotondati (vertici in alto e in basso), come percorso SVG */
  function hexPath(cx, cy, r, round, ccw = false) {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i + 30);
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
    if (ccw) pts.reverse();
    const f = n => n.toFixed(2);
    let d = '';
    pts.forEach((p, i) => {
      const prev = pts[(i + 5) % 6],
        next = pts[(i + 1) % 6];
      const k = round / r;
      const a = [p[0] + (prev[0] - p[0]) * k, p[1] + (prev[1] - p[1]) * k],
        b = [p[0] + (next[0] - p[0]) * k, p[1] + (next[1] - p[1]) * k];
      d += (i ? 'L' : 'M') + f(a[0]) + ' ' + f(a[1]) + 'Q' + f(p[0]) + ' ' + f(p[1]) + ' ' + f(b[0]) + ' ' + f(b[1]);
    });
    return d + 'Z';
  }
  // disegno su 64×64: il foglio con l'orecchia; l'orbita (ellisse inclinata di 24°) passa dietro in alto e davanti in basso
  const PAGE = 'M21 9H36L47 20V51A4 4 0 0 1 43 55H21A4 4 0 0 1 17 51V13A4 4 0 0 1 21 9Z';
  const MARK = PAGE;
  const FOLD = 'M36 9V18A2 2 0 0 0 38 20H47Z';
  const ORBIT_BACK = 'M6.42 46.39A28 10.5 -24 0 1 57.58 23.61';
  const ORBIT_FRONT = 'M57.58 23.61A28 10.5 -24 0 1 6.42 46.39';
  const ORBIT = ORBIT_BACK + 'A28 10.5 -24 0 1 6.42 46.39';
  const SUN = [57.58, 23.61, 4.6];
  let LIVE_N = 0;
  function logoSvg(size = 32, { title = 'file360', mono = null, live = false } = {}) {
    if (live && !mono && !matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.anim !== 'off')
      return liveSvg(size, title);
    const o = mono || C.orbit,
      sw = size < 24 ? 5 : 4;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="${title}"${live && !mono ? ` data-live-size="${size}"` : ''}>` +
      `<path d="${ORBIT_BACK}" fill="none" stroke="${o}" stroke-width="${sw}" stroke-linecap="round"/>` +
      `<path d="${PAGE}" fill="${mono || C.accent}"/><path d="${FOLD}" fill="${mono ? mono : C.fold}" ${mono ? 'opacity=".55"' : ''}/>` +
      `<path d="${ORBIT_FRONT}" fill="none" stroke="${o}" stroke-width="${sw}" stroke-linecap="round"/>` +
      `<circle cx="${SUN[0]}" cy="${SUN[1]}" r="${SUN[2] + (size < 24 ? 0.8 : 0)}" fill="${mono || C.sun}"/></svg>`
    );
  }
  // attesa: il dado che gira nel foglio
  // il dado ruota come livello a sé (solo trasformazione): il browser non ridisegna nulla a ogni fotogramma,
  // così l'attesa non ruba processore all'elaborazione
  /* il logo vivo: il satellite gira sempre sull'orbita; passa dietro il foglio in alto e davanti in basso.
     Due copie del punto con lo stesso moto: una sotto il foglio, una sopra ma ritagliata alla metà anteriore dell'orbita.
     Il punto è un elemento HTML mosso da sole rotazioni CSS (cerchio schiacciato e inclinato come l'orbita): lo muove la
     scheda grafica. Prima era un'animazione SVG (animateMotion), che obbligava il browser a ricalcolare e ridisegnare
     tutta la pagina 60 volte al secondo, anche con tutto il resto fermo. */
  function liveSvg(size, title) {
    const k = ++LIVE_N,
      R = SUN[2];
    const sat = cls =>
      `<span class="lg-s${cls}" style="transform:scale(${size / 64})"><span class="lg-o"><span class="lg-a"><span class="lg-t"><span class="lg-b"><span class="lg-c">` +
      `<i style="width:${2 * R}px;height:${2 * R}px;left:${-R}px;top:${-R}px;background:${C.sun};box-shadow:0 0 0 3px ${C.sun}47"></i></span></span></span></span></span></span>`;
    const svg = inner =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" class="lg-l">${inner}</svg>`;
    return (
      `<span class="logo-live" role="img" aria-label="${title}" data-live-size="${size}" style="width:${size}px;height:${size}px">` +
      svg(
        `<defs><linearGradient id="lgo${k}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.orbit}"/><stop ` +
          `offset=".55" stop-color="#FF7A59"/><stop offset="1" stop-color="${C.orbit}"/></linearGradient></defs>` +
          `<path d="${ORBIT_BACK}" fill="none" stroke="url(#lgo${k})" stroke-width="4" stroke-linecap="round" opacity=".9"/>`,
      ) +
      sat('') +
      svg(
        `<defs><linearGradient id="lgp${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7A52FF"/><stop offset="1" stop-color="${C.accent2}"/></linearGradient>` +
          (`<linearGradient id="lgq${k}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.orbit}"/><stop ` +
            `offset=".55" stop-color="#FF7A59"/><stop offset="1" stop-color="${C.orbit}"/></linearGradient></defs>`) +
          `<path d="${PAGE}" fill="url(#lgp${k})"/><path d="${FOLD}" fill="${C.fold}"/>` +
          `<path d="M22 31h18M22 37h18M22 43h11" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".42"/>` +
          `<path d="${ORBIT_FRONT}" fill="none" stroke="url(#lgq${k})" stroke-width="4" stroke-linecap="round"/>`,
      ) +
      sat(' lg-fr') +
      '</span>'
    );
  }
  // attesa: il satellite gira sull'orbita intorno al foglio, con lo stesso moto del logo vivo (solo rotazioni CSS: resta
  // fluido anche mentre il processore è occupato dall'elaborazione e non gli ruba fotogrammi)
  const spinnerSvg = (size = 56) =>
    `<span class="brand-spin" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 ` +
    `0 64 64" aria-hidden="true"><path d="${ORBIT_BACK}" fill="none" stroke="${C.orbit}" stroke-width="4" ` +
    `stroke-linecap="round" opacity=".55"/><path d="${PAGE}" fill="${C.accent}"/><path d="${FOLD}" fill="${C.fold}"/><path d="${ORBIT_FRONT}" ` +
    `fill="none" stroke="${C.orbit}" stroke-width="4" stroke-linecap="round"/></svg><span class="orbit lg-s" ` +
    `style="transform:scale(${size / 64})"><span class="lg-o"><span class="lg-a"><span class="lg-t"><span class="lg-b"><span ` +
    `class="lg-c"><i class="sat"></i></span></span></span></span></span></span></span>`;
  const favicon = () => 'data:image/svg+xml,' + encodeURIComponent(logoSvg(64));
  /* —— nei PDF (pdf-lib): logo e caratteri —— */
  const rgbHex = hx => {
    const n = parseInt(hx.slice(1), 16);
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  };
  function drawLogo(page, x, yTop, size) {
    const s = size / 64;
    page.drawSvgPath(ORBIT_BACK, { x, y: yTop, scale: s, borderColor: rgbHex(C.orbit), borderWidth: 4, borderLineCap: 1 });
    page.drawSvgPath(MARK, { x, y: yTop, scale: s, color: rgbHex(C.accent) });
    page.drawSvgPath(FOLD, { x, y: yTop, scale: s, color: rgbHex(C.fold) });
    page.drawSvgPath(ORBIT_FRONT, { x, y: yTop, scale: s, borderColor: rgbHex(C.orbit), borderWidth: 4, borderLineCap: 1 });
    page.drawCircle({ x: x + SUN[0] * s, y: yTop - SUN[1] * s, size: SUN[2] * s, color: rgbHex(C.sun) });
  }
  let ttf = null;
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const ITAL = new WeakSet();
  /* Instrument Sans nel PDF (r 500, m 600, b 700, x 700; corsivo = inclinato); se manca, Helvetica */
  async function pdfFonts(pdf) {
    await librerie('pdflib');
    try {
      await librerie('fontkit', 'brandttf');
    } catch {}
    const T = pronte('brandttf') ? BRAND_TTF : null;
    if (!T || !pronte('fontkit')) {
      const r = await pdf.embedFont(StandardFonts.Helvetica),
        b = await pdf.embedFont(StandardFonts.HelveticaBold);
      return {
        r,
        m: b,
        b,
        x: b,
        i: await pdf.embedFont(StandardFonts.HelveticaOblique),
        bi: await pdf.embedFont(StandardFonts.HelveticaBoldOblique),
        brand: false,
      };
    }
    if (!ttf) ttf = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, b64(v)]));
    pdf.registerFontkit(fontkit);
    const E = w => pdf.embedFont(ttf[w], { subset: true });
    const F = { r: await E(500), m: await E(600), b: await E(700), x: await E(800), i: await E(500), bi: await E(700), brand: true };
    ITAL.add(F.i);
    ITAL.add(F.bi);
    return F;
  }
  const italic = f => ITAL.has(f);
  /* intestazione e piè di pagina dei PDF prodotti da Officina: barretta rossa, logo, titolo, numero di pagina */
  function decorate(pdf, F, { label = '', ml = 42, mr = 42, foot = 30 } = {}) {
    const pages = pdf.getPages(),
      N = pages.length;
    const ink = rgbHex(C.ink),
      mute = rgbHex(C.muted),
      line = rgbHex(C.line),
      acc = rgbHex(C.accent);
    const fit = (t, f, s, w) => {
      t = pdfSafe(f, t);
      while (t.length > 4 && f.widthOfTextAtSize(t, s) > w) t = t.slice(0, -2).replace(/\s*$/, '') + '…';
      return t;
    };
    pages.forEach((p, i) => {
      const { width: W, height: H } = p.getSize();
      p.drawRectangle({ x: 0, y: H - 3.5, width: W, height: 3.5, color: acc });
      drawLogo(p, ml, H - 13, 13);
      p.drawText('file', { x: ml + 18, y: H - 23.2, size: 8, font: F.x, color: ink });
      p.drawText('360', { x: ml + 18 + F.x.widthOfTextAtSize('file', 8), y: H - 23.2, size: 8, font: F.x, color: acc });
      if (label) {
        const t = fit(label, F.r, 7.5, W - ml - mr - 120);
        p.drawText(t, { x: W - mr - F.r.widthOfTextAtSize(t, 7.5), y: H - 23, size: 7.5, font: F.r, color: mute });
      }
      p.drawLine({ start: { x: ml, y: foot + 10 }, end: { x: W - mr, y: foot + 10 }, thickness: 0.5, color: line });
      const pn = `Pagina ${i + 1} di ${N}`;
      p.drawText(pn, { x: W - mr - F.m.widthOfTextAtSize(pn, 7.5), y: foot, size: 7.5, font: F.m, color: ink });
      p.drawText(fit(IS_SITE ? 'Creato con file360' : 'Creato con file360, sul tuo dispositivo', F.r, 7, W / 2), {
        x: ml,
        y: foot,
        size: 7,
        font: F.r,
        color: mute,
      });
    });
    pdf.setProducer('file360');
    pdf.setCreator('file360');
    pdf.setLanguage('it-IT');
  }
  /* —— in Excel —— */
  const XL = { font: 'Instrument Sans', head: C.ink, headInk: '#FFFFFF', accent: C.accent, band: C.surface2, soft: C.soft, muted: C.muted, line: C.line2 };
  return { C, logoSvg, spinnerSvg, favicon, drawLogo, pdfFonts, italic, rgbHex, XL, hexPath, decorate, ORBIT };
})();
