import { inLegacy } from './attrezzi-pdf.js';
import { h } from './fondamenta.js';
/* file360 · Promo: il brevissimo «video» accanto al caricamento del file (arriva con lo strumento) */
/* =====================================================================
   Promo — accanto al caricamento del file, un brevissimo «video» animato in loop
   che mostra come funziona lo strumento e che risultato aspettarsi.
   Sempre visibile: parte da solo, non si ferma e non si chiude.

   Regia: ogni scena è un piccolo palcoscenico 320×178 con elementi marcati
   data-a="chiave"; per ogni chiave una traccia di fotogrammi chiave a tempi
   assoluti (secondi nel giro di T). Le tracce diventano animazioni Web
   Animations con la stessa durata e iterazioni infinite: partono insieme e
   restano sincronizzate, giro dopo giro.
   Schema di ogni giro: prima l'azione (che cosa fai), poi la trasformazione
   e il risultato (che cosa ottieni); dissolvenza e si ricomincia.
   ===================================================================== */
export const Promo = (() => {
  const T = 7; // secondi per giro
  const EASE = 'cubic-bezier(.45,0,.25,1)',
    POP = 'cubic-bezier(.3,1.45,.5,1)',
    LIN = 'linear';
  const CSS = `
.pv{position:relative;width:100%;max-width:340px;border-radius:20px;background:var(--surface);border:1px solid var(--line);box-shadow:var(--shadow);padding:10px 10px 12px;animation:pvEnter .7s cubic-bezier(.2,.8,.2,1) both .15s}
.pv-stage{position:relative;height:178px;border-radius:14px;overflow:hidden;background:radial-gradient(120% 90% at 0% 0%,color-mix(in srgb,var(--hue) 20%,var(--surface)) 0%,color-mix(in srgb,var(--hue) 6%,var(--surface)) 60%,var(--surface-2) 100%)}
.pv-stage::before{content:"";position:absolute;inset:0;background-image:radial-gradient(color-mix(in srgb,var(--hue) 22%,transparent) 1px,transparent 1.2px);background-size:14px 14px;opacity:.35}
.pv-scene{position:absolute;left:50%;top:0;width:320px;height:178px;margin-left:-160px}
.pv-scene *{box-sizing:border-box}
.pv-scene [data-a],.pv-scene .ab{position:absolute}
.pv-doc{background:#fff;border-radius:6px;box-shadow:0 6px 16px rgba(20,20,30,.14),0 0 0 1px rgba(20,20,30,.06);padding:9px 7px 0;display:flex;flex-direction:column;gap:4px;overflow:hidden}
.pv-doc .hd{height:6px;border-radius:3px;width:58%;margin-bottom:2px;background:var(--hue);flex:none}
.pv-doc b{display:block;height:3px;border-radius:2px;background:#D5D7DE;flex:none}
.pv-doc b.k{background:#3A3D46}
.pv-pile{box-shadow:4px 4px 0 -1px #fff,4px 4px 0 0 rgba(20,20,30,.12),8px 8px 0 -1px #fff,8px 8px 0 0 rgba(20,20,30,.09),0 10px 22px rgba(20,20,30,.16)!important;overflow:visible!important}
.pv-tag{position:absolute;right:-3px;bottom:7px;font:800 8px/1 var(--font);letter-spacing:.04em;color:#fff;padding:3px 5px;border-radius:4px;font-style:normal;white-space:nowrap}
.pv-chip{display:flex;align-items:center;gap:6px;background:#fff;color:#1d1f25;border-radius:9px;padding:6px 9px;font:700 10.5px/1 var(--font);box-shadow:0 6px 14px rgba(20,20,30,.13);white-space:nowrap}
.pv-chip>i{width:16px;height:16px;border-radius:4px;display:grid;place-items:center;color:#fff;font:800 7px/1 var(--font);font-style:normal;flex:none}
.pv-chip .g{color:#15803D;font-weight:800}
.pv-ok{width:22px;height:22px;border-radius:50%;background:#16A34A;color:#fff;display:grid;place-items:center;box-shadow:0 4px 10px rgba(22,163,74,.4)}
.pv-dl{display:flex;align-items:center;gap:5px;background:var(--hue);color:#fff;border-radius:99px;padding:6px 11px;font:750 10px/1 var(--font);box-shadow:0 6px 14px color-mix(in srgb,var(--hue) 40%,transparent);white-space:nowrap}
.pv-cur{width:18px;height:18px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));z-index:9;left:0;top:0}
.pv-scene .pv-row{display:grid;font:600 7px/1 var(--font);color:#333;background:#fff}
.pv-scene .pv-row span{border-right:1px solid #E3E6EA;border-bottom:1px solid #E3E6EA;padding:3.5px 4px;white-space:nowrap;overflow:hidden}
.pv-scene .pv-row span.n{text-align:right;font-variant-numeric:tabular-nums}
.pv-scene .pv-row.h span{background:#17181C;color:#fff;font-weight:800;border-color:#2c2e35}
.pv-sheet{border-radius:6px;overflow:hidden;box-shadow:0 6px 16px rgba(20,20,30,.16)}
.pv-spin{display:block;width:12px;height:12px;border-radius:50%;border:2px solid color-mix(in srgb,var(--hue) 25%,#fff);border-top-color:var(--hue);animation:pvSpin .7s linear infinite}
.pv-cap{position:relative;height:40px;margin:10px 4px 0}
.pv-cap span{position:absolute;inset:0;font-weight:750;font-size:14.5px;line-height:1.25;letter-spacing:-.01em;color:var(--ink)}
.pv-cap span em{font-style:normal;color:color-mix(in oklab,var(--hue) 72%,var(--ink))}
.pv-foot{display:flex;align-items:center;gap:8px;margin:2px 4px 0;font-size:11.5px;color:var(--ink-2);font-weight:650}
.pv-bar{position:relative;flex:1;height:3px;border-radius:2px;background:var(--line);overflow:hidden}
.pv-bar i{position:absolute;inset:0;background:var(--hue);transform-origin:left}
.pv-dot{width:7px;height:7px;border-radius:50%;background:#E5484D;animation:pvRec 1.2s ease-in-out infinite}
@keyframes pvEnter{from{clip-path:inset(0 0 0 100% round 20px);transform:translateX(40px) scale(.97)}to{clip-path:inset(0 0 0 0 round 20px);transform:none}}
@keyframes pvEnterUp{from{clip-path:inset(0 0 100% 0 round 20px);transform:translateY(18px) scale(.97)}to{clip-path:inset(0 0 0 0 round 20px);transform:none}}
@media (max-width:980px){.pv{animation-name:pvEnterUp}}
.pv-ferma [data-a]{animation-play-state:paused}
@keyframes pvRec{0%,100%{opacity:1}50%{opacity:.25}}
@keyframes pvSpin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.pv{animation:none}.pv-dot,.pv-spin{animation:none}}
`;
  let injected = false;
  const inject = () => {
    if (injected) return;
    injected = true;
    if (document.getElementById('promo-css')) return;
    document.head.append(h('style', { id: 'promo-css' }, inLegacy(CSS)));
  };

  /* —— tracce: uno stato che si porta avanti, un fotogramma per ogni .at() —— */
  const norm = p => {
    const o = { ...p };
    if (o.s != null) {
      o.sx = o.sy = o.s;
      delete o.s;
    }
    return o;
  };
  const a = (init = {}) => {
    let cur = { o: 1, x: 0, y: 0, r: 0, sx: 1, sy: 1, ...norm(init) };
    const fr = [[0, { ...cur }, EASE]];
    const api = {
      fr,
      /* raggiunge p al tempo t (la transizione parte dal fotogramma precedente) */
      at(t, p = {}, e = EASE) {
        cur = { ...cur, ...norm(p) };
        fr.push([t, { ...cur }, e]);
        return api;
      },
      /* fermo fino a t0, poi verso p entro t1 */
      go(t0, t1, p, e = EASE) {
        api.at(t0);
        return api.at(t1, p, e);
      },
      /* comparsa: dallo scostamento `from` (e trasparente) alla posizione attuale */
      show(t, d = 0.35, from = {}, e = EASE) {
        const b = { ...cur },
          f = norm({ y: 8, ...from });
        api.at(t, { o: 0, x: b.x + (f.x || 0), y: b.y + (f.y || 0), r: b.r + (f.r || 0), sx: f.sx != null ? f.sx : b.sx, sy: f.sy != null ? f.sy : b.sy }, LIN);
        return api.at(t + d, { o: 1, x: b.x, y: b.y, r: b.r, sx: b.sx, sy: b.sy }, e);
      },
      pop(t, d = 0.38) {
        api.at(t, { o: 0, s: 0.5 }, LIN);
        return api.at(t + d, { o: 1, s: 1 }, POP);
      },
      hide(t, d = 0.3, p = {}) {
        api.at(t);
        return api.at(t + d, { o: 0, ...p });
      },
      /* clic: piccolo schiacciamento */
      click(t) {
        const s = cur.sx;
        api.at(t);
        api.at(t + 0.08, { sx: s * 0.84, sy: s * 0.84 });
        return api.at(t + 0.22, { sx: s, sy: s });
      },
    };
    return api;
  };
  const TF = s => `translate(${s.x}px,${s.y}px) rotate(${s.r}deg) scale(${s.sx},${s.sy})`;
  const PROP = { clip: 'clipPath', w: 'width' };
  function keyframes(fr) {
    const used = Object.keys(PROP).filter(k => fr.some(f => f[1][k] != null));
    const sorted = fr.map((f, i) => [...f, i]).sort((p, q) => p[0] - q[0] || p[3] - q[3]);
    const first = {};
    for (const k of used) first[k] = sorted.find(f => f[1][k] != null)[1][k];
    const out = sorted.map(([t, s, e]) => {
      const o = { offset: Math.min(1, Math.max(0, t / T)), easing: e, opacity: s.o, transform: TF(s) };
      for (const k of used) o[PROP[k]] = s[k] != null ? s[k] : first[k];
      return o;
    });
    // l'easing di .at() descrive il tratto che arriva al fotogramma; in WAAPI vale per il tratto che parte
    for (let i = 1; i < out.length; i++) out[i - 1].easing = out[i].easing;
    out[out.length - 1].easing = LIN;
    if (out[out.length - 1].offset < 1) out.push({ ...out[out.length - 1], offset: 1 });
    return out;
  }

  /* —— pezzi —— */
  const st = o =>
    Object.entries(o)
      .map(([k, v]) => `${k}:${typeof v === 'number' && !/^--|opacity|z-index/.test(k) ? v + 'px' : v}`)
      .join(';');
  const lines = (n, k = [], ws = [92, 70, 84, 58, 88, 64, 78, 50]) =>
    Array.from({ length: n }, (_, i) => `<b class="${k.includes(i) ? 'k' : ''}" style="width:${ws[i % ws.length]}%"></b>`).join('');
  const doc = (key, pos, { n = 6, head = null, tag = null, tagC = '#E5484D', k = [], inner = '', style = '', cls = '' } = {}) =>
    `<div${key ? ` data-a="${key}"` : ''} class="pv-doc ${key ? '' : 'ab'} ${cls}" style="${st(pos)};${style}">${head === false ? '' : `<i class="hd" style="${head ? 'background:' + head : ''}"></i>`}${lines(n, k)}${inner}${tag ? `<em class="pv-tag" style="background:${tagC}">${tag}</em>` : ''}</div>`;
  const chip = (key, pos, label, ext, c, style = '') =>
    `<div data-a="${key}" class="pv-chip" style="${st(pos)};${style}"><i style="background:${c}">${ext}</i>${label}</div>`;
  const ok = (key, pos) =>
    `<div data-a="${key}" class="pv-ok" style="${st(pos)}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>`;
  const DL =
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>';
  const dl = (key, pos, t) => `<div data-a="${key}" class="pv-dl" style="${st(pos)}">${DL}${t}</div>`;
  const cursor = key =>
    `<svg data-a="${key}" class="pv-cur" viewBox="0 0 24 24"><path d="M4 2l15 9.5-6.6 1.4 3.9 7.4-3 1.5-3.8-7.5L4 19z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  const CHK = (c = '#fff', s = 9) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  const LOUPE =
    '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.6-4.6"/></svg>';
  const ROT = (c, s = 12) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>`;
  const SIGN = (c = '#1E3A8A') =>
    `<svg width="34" height="14" viewBox="0 0 34 14" fill="none" stroke="${c}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 10c3-6 5-8 6-6s-2 8 1 7 4-7 6-6-1 6 2 5 3-4 5-4 2 3 4 3 3-2 6-3"/></svg>`;
  const row = (key, cells, cols, { head = false, style = '' } = {}) =>
    `<div data-a="${key}" class="pv-row${head ? ' h' : ''}" style="position:relative;grid-template-columns:${cols};${style}">${cells.map((c, i) => `<span class="${i && /^[−\-+]?[\d.,/%]+( €)?$/.test(c) ? 'n' : ''}">${c}</span>`).join('')}</div>`;
  const PDF = '#E5484D';
  /* il finale comune: spunta e pulsante di download (premuto a metà del risultato) */
  const finale = (tr, okPos, dlPos, label = 'Scarica', tOk = 3.9) => {
    tr.ok = a({ o: 0 }).pop(tOk);
    tr.dl = a({ o: 0 })
      .show(tOk + 0.3, 0.35, { y: 8 })
      .click(5.3);
    return ok('ok', okPos) + dl('dl', dlPos, label);
  };

  /* —— le scene: () => { html, tr: {chiave: traccia}, cap: [prima, seconda], capAt } —— */
  const S = {
    flow() {
      const tr = {};
      const T0 = [1.3, 2.1, 3.0],
        DONE = [1.5, 2.3, 3.2];
      tr.f = a({ o: 0, y: -24 }).at(0.45, { o: 1, y: 0 }).go(0.75, 1.1, { o: 0, x: -10, y: 62, s: 0.55 });
      tr.d = a({ o: 0, s: 0.8, r: -90 }).go(0.85, 1.15, { o: 1, s: 1 }, POP).go(2.15, 2.6, { r: 0 });
      tr.hl = a({ o: 0, sx: 0 }).go(1.35, 1.65, { o: 1, sx: 1 });
      tr.rd = a({ sx: 0 }).go(3.1, 3.4, { sx: 1 });
      const VT = [1.0, ...DONE];
      ['v1', 'v2', 'v3', 'v4'].forEach((k, i) => {
        const x = a({ o: 0, s: 0.6 })
          .at(VT[i])
          .at(VT[i] + 0.22, { o: 1, s: 1 }, POP);
        if (i < 3) x.at(VT[i + 1]).at(VT[i + 1] + 0.1, { o: 0 });
        tr[k] = x;
      });
      [0, 1, 2].forEach(i => {
        tr['t' + i] = a({ o: 0 })
          .show(0.9 + i * 0.12, 0.35, { x: 14, y: 0 })
          .click(T0[i]);
        tr['k' + i] = a({ o: 0 }).pop(DONE[i]);
      });
      tr.cur = a({ o: 0, x: 300, y: 172 })
        .go(0.95, 1.05, { o: 1 })
        .at(1.28, { x: 206, y: 32 })
        .click(T0[0])
        .go(1.75, 2.08, { x: 206, y: 76 })
        .click(T0[1])
        .go(2.6, 2.98, { x: 206, y: 120 })
        .click(T0[2])
        .go(3.3, 3.7, { x: 300, y: 178, o: 0 });
      const html =
        `<div data-a="f" class="pv-chip" style="left:58px;top:6px"><i style="background:${PDF}">PDF</i>contratto.pdf</div>` +
        `<div data-a="d" class="pv-doc" style="left:66px;top:46px;width:64px;height:84px">
           <i class="hd"></i><b style="width:90%"></b><b style="width:72%"></b>
           <div style="position:relative;height:3px;flex:none"><b style="width:82%"></b><i data-a="hl" style="left:0;top:-1.5px;width:82%;height:6px;border-radius:2px;background:#F2711C;transform-origin:left"></i></div>
           <b style="width:64%"></b><b style="width:86%"></b>
           <div style="position:relative;height:3px;flex:none"><b style="width:76%"></b><i data-a="rd" style="left:0;top:-2px;width:76%;height:7px;border-radius:1.5px;background:#111;transform-origin:left"></i></div>
           <b style="width:58%"></b>
           ${['v1', 'v2', 'v3', 'v4'].map(k => `<em data-a="${k}" class="pv-tag" style="background:var(--accent);right:4px;bottom:5px">${k}</em>`).join('')}</div>` +
        [
          ['✎', 'Modifica', '#F2711C'],
          [ROT('#fff', 9), 'Ruota', '#3E63DD'],
          ['■', 'Oscura', '#475467'],
        ]
          .map(
            ([n, l, c], i) =>
              `<div data-a="t${i}" class="pv-chip" style="left:182px;top:${22 + i * 44}px;width:104px"><i style="background:${c};font-size:9px">${n}</i>${l}<span data-a="k${i}" style="right:8px;top:6.5px;width:14px;height:14px;border-radius:50%;background:#16A34A;display:grid;place-items:center">${CHK('#fff', 8)}</span></div>`,
          )
          .join('') +
        cursor('cur') +
        finale(tr, { left: 132, top: 38 }, { left: 52, top: 140 }, 'Scarica v4', 3.85);
      return { html, tr, cap: ['Carica il file e <em>scegli cosa farci</em>…', '…uno strumento dopo l’altro, <em>sullo stesso documento</em>'], capAt: 3.6 };
    },
    unisci() {
      const tr = {};
      const D = [
        ['#7C5CFC', 18, 18, -8, 8],
        ['#1E88E5', 44, 62, 6, 4],
        ['#F2711C', 16, 104, -3, 0],
      ];
      D.forEach(([, x, y, r, off], i) => {
        tr['p' + i] = a({ o: 0, r })
          .show(0.2 + i * 0.15, 0.35, { y: 10 })
          .go(1.15 + i * 0.25, 1.85 + i * 0.25, { x: 112 - x + off, y: 50 - y + off, r: 0 })
          .go(2.85, 3.05, { o: 0 });
      });
      tr.m = a({ o: 0, s: 0.92 }).go(2.8, 3.15, { o: 1, s: 1 }, POP);
      tr.c = a({ o: 0 }).show(3.55, 0.35, { x: -8, y: 0 });
      const html =
        D.map(([c, x, y], i) => doc('p' + i, { left: x, top: y, width: 50, height: 64 }, { n: 5, head: c, tag: 'PDF', style: 'transform-origin:center' })).join(
          '',
        ) +
        `<div data-a="m" class="pv-doc pv-pile" style="left:112px;top:50px;width:52px;height:68px;gap:3px">
           ${['#7C5CFC', '#1E88E5', '#F2711C'].map(c => `<i class="hd" style="background:${c};width:46%;height:4px;margin:2px 0 0"></i><b style="width:84%"></b><b style="width:66%"></b>`).join('')}<em class="pv-tag" style="background:${PDF}">PDF</em></div>` +
        `<div data-a="c" class="pv-chip" style="left:186px;top:72px"><i style="background:var(--hue)">3→1</i>un solo file</div>` +
        finale(tr, { left: 158, top: 36 }, { left: 186, top: 142 });
      return { html, tr, cap: ['Trascina più PDF, anche foto…', '…e ottieni <em>un unico PDF</em>, nell’ordine che vuoi'], capAt: 3.3 };
    },
    immagini() {
      const tr = {};
      tr.i0 = a({ o: 0, r: -6 }).show(0.2, 0.4, { y: 10 }).go(1.3, 2.05, { x: 119, y: 18, r: 0, s: 0.62 });
      tr.i1 = a({ o: 0, r: 6 }).show(0.4, 0.4, { y: 10 }).go(1.6, 2.35, { x: 184, y: -57, r: 0, s: 0.74 });
      tr.g0 = a({ o: 0, s: 0.85 }).go(0.95, 1.25, { o: 1, s: 1 }, POP);
      tr.g1 = a({ o: 0, s: 0.85 }).go(1.1, 1.4, { o: 1, s: 1 }, POP);
      tr.n0 = a({ o: 0 }).pop(2.55);
      tr.n1 = a({ o: 0 }).pop(2.7);
      tr.c = a({ o: 0 }).show(3.5, 0.35, { y: 8 });
      const photo = (key, pos, bg, inner, label) =>
        `<div data-a="${key}" style="${st(pos)};border-radius:7px;background:${bg};box-shadow:0 6px 14px rgba(0,0,0,.16);overflow:hidden;z-index:2">${inner}<em class="pv-tag" style="background:rgba(0,0,0,.45);right:4px;bottom:4px">${label}</em></div>`;
      const html =
        `<div data-a="g0" class="pv-doc" style="left:146px;top:30px;width:56px;height:76px;padding:0"><em data-a="n0" class="pv-tag" style="background:var(--hue);right:4px;bottom:4px;z-index:3">1</em></div>` +
        `<div data-a="g1" class="pv-doc" style="left:218px;top:30px;width:56px;height:76px;padding:0"><em data-a="n1" class="pv-tag" style="background:var(--hue);right:4px;bottom:4px;z-index:3">2</em></div>` +
        photo(
          'i0',
          { left: 22, top: 26, width: 66, height: 48 },
          'linear-gradient(160deg,#7CC4FF,#3B82F6)',
          '<div style="position:absolute;left:8px;bottom:-13px;width:34px;height:34px;background:#16A34A;transform:rotate(45deg)"></div><div style="position:absolute;right:10px;top:7px;width:10px;height:10px;border-radius:50%;background:#FDE047"></div>',
          'JPG',
        ) +
        photo(
          'i1',
          { left: 40, top: 96, width: 44, height: 58 },
          'linear-gradient(160deg,#FDBA74,#DB2777)',
          '<div style="position:absolute;left:12px;top:14px;width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.75)"></div><div style="position:absolute;left:6px;top:36px;width:32px;height:26px;border-radius:14px 14px 0 0;background:rgba(255,255,255,.6)"></div>',
          'HEIC',
        ) +
        `<div data-a="c" class="pv-chip" style="left:150px;top:118px"><i style="background:${PDF}">PDF</i>2 pagine</div>` +
        finale(tr, { left: 266, top: 14 }, { left: 220, top: 146 });
      return { html, tr, cap: ['Foto, scansioni, HEIC dal telefono…', '…diventano <em>un PDF ordinato</em>, una pagina per immagine'], capAt: 3.3 };
    },
    dividi() {
      const tr = {};
      tr.s = a({ o: 0 }).show(0.2, 0.4, { y: 10 }).go(2.0, 2.25, { o: 0, s: 0.92 });
      tr.c = a({ o: 0 }).show(0.75, 0.35, { y: -8 }).click(1.45).hide(2.4, 0.3);
      tr.cur = a({ o: 0, x: 280, y: 170 }).go(0.9, 1.0, { o: 1 }).at(1.42, { x: 150, y: 16 }).click(1.45).go(1.75, 2.1, { x: 290, y: 178, o: 0 });
      const X = [42, 135, 228];
      [0, 1, 2].forEach(i => {
        tr['p' + i] = a({ o: 0, x: 133 - X[i] })
          .go(1.95 + i * 0.1, 2.1 + i * 0.1, { o: 1 })
          .go(2.1 + i * 0.1, 2.85 + i * 0.1, { x: 0, r: (i - 1) * 5 });
      });
      const html =
        `<div data-a="s" class="pv-doc pv-pile" style="left:131px;top:44px;width:54px;height:72px"><i class="hd"></i>${lines(6)}<em class="pv-tag" style="background:${PDF}">PDF</em></div>` +
        `<div data-a="c" class="pv-chip" style="left:112px;top:8px"><i style="background:var(--hue)">÷</i>Ogni pagina</div>` +
        X.map((x, i) =>
          doc('p' + i, { left: x, top: 46, width: 50, height: 66 }, { n: 5, tag: i + 1 + '.pdf', tagC: 'var(--hue)', style: 'transform-origin:center' }),
        ).join('') +
        cursor('cur') +
        finale(tr, { left: 268, top: 14 }, { left: 116, top: 140 }, 'Scarica i 3 file');
      return { html, tr, cap: ['Un PDF con tante pagine…', '…diviso in <em>file separati</em>: per pagine, intervalli o ogni N'], capAt: 3.2 };
    },
    comprimi() {
      const tr = {};
      tr.d = a({ o: 0 }).show(0.2, 0.4, { y: 10 }).go(1.35, 2.2, { sx: 0.86, sy: 0.74 }).go(2.45, 2.85, { sx: 0.8, sy: 0.8 }, POP);
      tr.bt = a({ o: 0, y: -10 }).go(0.9, 1.15, { o: 1, y: 0 }).go(1.35, 2.2, { y: 13 }).go(2.45, 2.8, { y: -6, o: 0 });
      tr.bb = a({ o: 0, y: 10 }).go(0.9, 1.15, { o: 1, y: 0 }).go(1.35, 2.2, { y: -13 }).go(2.45, 2.8, { y: 6, o: 0 });
      tr.z1 = a({ o: 0 }).show(0.5, 0.35, { x: -8, y: 0 }).go(2.2, 2.4, { o: 0, s: 0.7 });
      tr.z2 = a({ o: 0, s: 0.6 }).go(2.4, 2.75, { o: 1, s: 1 }, POP);
      const html =
        doc(
          'd',
          { left: 92, top: 30, width: 76, height: 104 },
          {
            n: 4,
            tag: 'PDF',
            inner: `<div style="height:30px;border-radius:3px;background:linear-gradient(160deg,#9AD7CF,#0FA38F);flex:none;margin:2px 0"></div>${lines(4)}`,
            style: 'transform-origin:center',
          },
        ) +
        `<i data-a="bt" style="left:78px;top:16px;width:104px;height:8px;border-radius:4px;background:var(--hue);box-shadow:0 3px 8px color-mix(in srgb,var(--hue) 45%,transparent)"></i>` +
        `<i data-a="bb" style="left:78px;top:142px;width:104px;height:8px;border-radius:4px;background:var(--hue);box-shadow:0 -3px 8px color-mix(in srgb,var(--hue) 45%,transparent)"></i>` +
        `<div data-a="z1" class="pv-chip" style="left:190px;top:64px"><i style="background:${PDF}">MB</i>8,4 MB</div>` +
        `<div data-a="z2" class="pv-chip" style="left:190px;top:64px"><i style="background:#16A34A">MB</i>1,2 MB <span class="g">−86%</span></div>` +
        finale(tr, { left: 266, top: 14 }, { left: 206, top: 142 });
      return { html, tr, cap: ['PDF troppo pesante per la PEC?', '<em>Fino a 10 volte più leggero</em>, con la qualità che scegli'], capAt: 3.2 };
    },
    modifica() {
      const tr = {};
      tr.box = a({ o: 0, s: 0.96 }).go(1.05, 1.25, { o: 1, s: 1 }).hide(3.45, 0.3);
      tr.old = a({}).go(1.6, 1.72, { o: 0 });
      tr.sel = a({ o: 0, sx: 0 }).go(1.3, 1.55, { o: 1, sx: 1 }).go(1.6, 1.7, { o: 0 });
      tr.nw = a({ w: '0px' }).go(1.75, 2.65, { w: '50px' }, 'steps(10,end)').go(3.05, 3.1, { o: 0 });
      tr.nb = a({ o: 0 }).go(3.05, 3.1, { o: 1 });
      tr.car = a({ o: 0 }).go(1.7, 1.75, { o: 1 }).go(1.75, 2.65, { x: 50 }, 'steps(10,end)').hide(3.4, 0.2);
      tr.tb = a({ o: 0 }).show(1.3, 0.3, { y: 6 }).hide(3.45, 0.3);
      tr.bB = a({}).click(3.0);
      tr.cur = a({ o: 0, x: 300, y: 170 })
        .go(0.3, 0.45, { o: 1 })
        .at(0.98, { x: 100, y: 62 })
        .click(1.0)
        .go(2.6, 2.95, { x: 120, y: 34 })
        .click(3.0)
        .go(3.3, 3.7, { x: 300, y: 178, o: 0 });
      const html =
        `<div class="pv-doc ab" style="left:40px;top:12px;width:176px;height:154px;padding:14px 12px;gap:7px"><i class="hd" style="width:44%"></i><b style="width:92%"></b><b style="width:84%"></b>
           <div style="position:relative;height:12px;flex:none;margin:3px 0">
             <i data-a="box" style="left:-4px;top:-3px;width:118px;height:18px;border:1.5px solid var(--hue);border-radius:4px;background:color-mix(in srgb,var(--hue) 6%,#fff)"></i>
             <span class="ab" style="left:0;top:0;font:700 9px/12px var(--font);color:#3A3D46">Totale:</span>
             <i data-a="sel" style="left:35px;top:0;width:52px;height:12px;background:color-mix(in srgb,#3B82F6 30%,transparent);transform-origin:left"></i>
             <span data-a="old" style="left:36px;top:0;font:700 9px/12px var(--font);color:#3A3D46;white-space:nowrap">1.200,00 €</span>
             <span data-a="nw" style="left:36px;top:0;height:12px;overflow:hidden;font:600 9px/12px var(--font);color:var(--hue);white-space:nowrap">1.450,00 €</span>
             <span data-a="nb" style="left:36px;top:0;font:900 9px/12px var(--font);color:var(--hue);white-space:nowrap">1.450,00 €</span>
             <i data-a="car" style="left:36px;top:0;width:1.5px;height:12px;background:#17181C"></i>
           </div>${lines(7, [], [76, 88, 60, 82, 70, 86, 54])}</div>` +
        `<div data-a="tb" style="left:104px;top:24px;display:flex;gap:3px;padding:3px;background:#fff;border-radius:8px;box-shadow:0 6px 14px rgba(0,0,0,.16)"><b data-a="bB" style="position:relative;display:grid;place-items:center;width:20px;height:18px;border-radius:5px;background:color-mix(in srgb,var(--hue) 14%,#fff);font:900 10px var(--font);color:#222">B</b>${['<i>I</i>', '<u>U</u>', '<span style="color:#E5484D">A</span>'].map(x => `<div style="width:20px;height:18px;display:grid;place-items:center;font:700 10px var(--font);color:#222">${x}</div>`).join('')}</div>` +
        cursor('cur') +
        finale(tr, { left: 228, top: 14 }, { left: 228, top: 142 }, 'Salva PDF');
      return { html, tr, cap: ['Clicca su un testo del PDF…', '…e <em>riscrivilo come in Word</em>: stile, colore, paragrafi'], capAt: 3.4 };
    },
    ruota() {
      const tr = {};
      const X = [34, 135, 236],
        R0 = [0, 180, -90];
      X.forEach((x, i) => {
        tr['p' + i] = a({ o: 0, r: R0[i] }).show(0.2 + i * 0.12, 0.35, { y: 10 });
        tr['b' + i] = a({ o: 0 }).show(0.6 + i * 0.1, 0.3, { y: 6 });
        tr['k' + i] = a({ o: 0 }).pop(3.6 + i * 0.15);
      });
      tr.p1.go(1.15, 1.85, { r: 360 });
      tr.p2.go(2.15, 2.7, { r: 0 });
      tr.b1.click(1.05);
      tr.b2.click(2.05);
      tr.cur = a({ o: 0, x: 290, y: 175 })
        .go(0.6, 0.7, { o: 1 })
        .at(1.02, { x: 157, y: 127 })
        .click(1.05)
        .go(1.6, 1.95, { x: 258, y: 127 })
        .click(2.05)
        .go(2.8, 3.2, { x: 300, y: 178, o: 0 });
      const html =
        X.map(
          (x, i) =>
            doc('p' + i, { left: x, top: 28, width: 52, height: 70 }, { n: 6, tag: 'PDF', style: 'transform-origin:center' }) +
            `<div data-a="b${i}" style="left:${x + 14}px;top:116px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 4px 10px rgba(0,0,0,.14);display:grid;place-items:center">${ROT('var(--hue)')}</div>` +
            `<div data-a="k${i}" style="left:${x + 16}px;top:118px;width:20px;height:20px;border-radius:50%;background:#16A34A;display:grid;place-items:center;box-shadow:0 4px 10px rgba(22,163,74,.35)">${CHK('#fff', 10)}</div>`,
        ).join('') + cursor('cur');
      return { html, tr, cap: ['Pagine storte o capovolte?', '<em>Raddrizzale</em> una a una o tutte insieme'], capAt: 3.3 };
    },
    ordina() {
      const tr = {};
      const X = [24, 90, 156, 222];
      tr.p3 = a({ o: 0 })
        .show(0.2, 0.35, { y: 10 })
        .go(1.0, 1.2, { y: -6, r: -4, s: 1.08 })
        .go(1.25, 2.2, { x: 132, y: -6, r: -4, s: 1.08 })
        .go(2.25, 2.45, { x: 132, y: 0, r: 0, s: 1 });
      tr.p1 = a({ o: 0 }).show(0.3, 0.35, { y: 10 }).go(1.55, 2.0, { x: -66 });
      tr.p2 = a({ o: 0 }).show(0.4, 0.35, { y: 10 }).go(1.7, 2.15, { x: -66 });
      tr.cur = a({ o: 0, x: 280, y: 170 })
        .go(0.45, 0.55, { o: 1 })
        .at(0.95, { x: 46, y: 76 })
        .click(1.0)
        .go(1.25, 2.2, { x: 178, y: 70 })
        .at(2.45, { x: 178, y: 76 })
        .go(2.6, 3.0, { x: 300, y: 178, o: 0 });
      tr.ph = a({ o: 0, s: 0.9 }).go(3.65, 3.95, { o: 1, s: 1 }, POP).go(4.35, 4.5, { o: 0 });
      tr.p4 = a({ o: 0, s: 0.9 }).go(4.35, 4.6, { o: 1, s: 1 }, POP);
      tr.ok = a({ o: 0 }).pop(4.9);
      const pg = (key, x, n, blank = false) =>
        doc(
          key,
          { left: x, top: 46, width: 50, height: 66 },
          { n: blank ? 0 : 5, head: blank ? false : null, tag: String(n), tagC: 'var(--hue)', style: 'transform-origin:center;z-index:' + (n === 3 ? 3 : 1) },
        );
      const html =
        pg('p3', X[0], 3) +
        pg('p1', X[1], 1) +
        pg('p2', X[2], 2) +
        `<div data-a="ph" style="left:${X[3]}px;top:46px;width:50px;height:66px;border-radius:6px;border:1.5px dashed color-mix(in srgb,var(--hue) 70%,#fff);display:grid;place-items:center;color:var(--hue);font:800 18px var(--font)">+</div>` +
        pg('p4', X[3], 4, true) +
        ok('ok', { left: 262, top: 14 }) +
        cursor('cur');
      return { html, tr, cap: ['Trascina le pagine nell’ordine giusto…', '…<em>duplica, elimina</em> o aggiungi pagine bianche'], capAt: 3.4 };
    },
    numeri() {
      const tr = {};
      const X = [34, 129, 224];
      X.forEach((x, i) => {
        tr['p' + i] = a({ o: 0 }).show(0.15 + i * 0.1, 0.35, { y: 10 });
        tr['n' + i] = a({ o: 0, s: 1.6 })
          .go(1.45 + i * 0.22, 1.7 + i * 0.22, { o: 1, s: 1 }, POP)
          .go(4.05, 4.45, { x: 16 });
        tr['h' + i] = a({ o: 0, sx: 0 }).go(2.3 + i * 0.15, 2.6 + i * 0.15, { o: 0.55, sx: 1 });
      });
      tr.c1 = a({ o: 0 }).show(0.55, 0.35, { y: 8 }).click(1.15).hide(3.75, 0.2);
      tr.c2 = a({ o: 0 }).go(3.75, 3.95, { o: 1 }).click(3.9);
      tr.cur = a({ o: 0, x: 290, y: 175 })
        .go(0.7, 0.8, { o: 1 })
        .at(1.12, { x: 140, y: 140 })
        .click(1.15)
        .go(1.4, 1.8, { x: 300, y: 178, o: 0 })
        .go(3.4, 3.5, { o: 1 })
        .at(3.88, { x: 214, y: 140 })
        .click(3.9)
        .go(4.2, 4.6, { x: 300, y: 178, o: 0 });
      tr.ok = a({ o: 0 }).pop(4.7);
      const html =
        X.map(
          (x, i) => `<div data-a="p${i}" class="pv-doc" style="left:${x}px;top:16px;width:62px;height:100px;padding-top:12px"><i class="hd"></i>${lines(7)}
          <i data-a="h${i}" style="left:7px;right:7px;top:4px;height:3px;border-radius:2px;background:var(--hue);transform-origin:left"></i>
          <span data-a="n${i}" style="left:0;right:0;bottom:6px;text-align:center;font:800 7.5px var(--font);color:var(--hue)">${i + 1} di 3</span></div>`,
        ).join('') +
        `<div data-a="c1" class="pv-chip" style="left:84px;top:130px"><i style="background:var(--hue)">#</i>Pagina N di T · al centro</div>` +
        `<div data-a="c2" class="pv-chip" style="left:84px;top:130px"><i style="background:var(--hue)">#</i>Pagina N di T · a destra</div>` +
        ok('ok', { left: 288, top: 4 }) +
        cursor('cur');
      return { html, tr, cap: ['Numeri, intestazioni e piè di pagina…', '…con <em>anteprima dal vivo</em> su ogni pagina'], capAt: 3.4 };
    },
    ocr() {
      const tr = {};
      tr.d = a({ o: 0, r: -1.5 }).show(0.15, 0.4, { y: 10 });
      tr.cr = a({ clip: 'inset(0px 0px 100% 0px)' }).go(0.8, 2.6, { clip: 'inset(0px 0px 0% 0px)' }, LIN);
      tr.bm = a({ o: 0 }).go(0.7, 0.8, { o: 1 }).go(0.8, 2.6, { y: 148 }, LIN).go(2.6, 2.8, { o: 0 });
      tr.sel = a({ o: 0, sx: 0 }).go(3.0, 3.4, { o: 1, sx: 1 });
      tr.c1 = a({ o: 0 }).show(3.5, 0.35, { x: -10, y: 0 });
      tr.c2 = a({ o: 0 }).show(3.85, 0.35, { x: -10, y: 0 });
      tr.ok = a({ o: 0 }).pop(4.4);
      const ws = [90, 80, 88, 64, 92, 74, 86, 58, 80, 70];
      const L = k => ws.map(w => `<b style="width:${w}%;${k ? 'background:#2F323A' : 'background:#B9B6AE;filter:blur(.7px)'}"></b>`).join('');
      const html =
        `<div data-a="d" class="pv-doc" style="left:40px;top:12px;width:124px;height:154px;padding:14px 11px;gap:9px;background:#EFECE6;transform-origin:center">
           <i class="hd" style="background:#999;filter:blur(.6px)"></i>${L(false)}
           <div data-a="cr" style="inset:0;padding:14px 11px;display:flex;flex-direction:column;gap:9px;background:#fff"><i class="hd" style="background:var(--hue);flex:none;height:6px;border-radius:3px;width:58%;margin-bottom:2px"></i>${L(true)}
             <i data-a="sel" style="left:9px;top:47px;width:96px;height:9px;border-radius:2px;background:color-mix(in srgb,#3B82F6 32%,transparent);transform-origin:left"></i></div></div>` +
        `<i data-a="bm" style="left:30px;top:10px;width:144px;height:3px;border-radius:2px;background:var(--hue);box-shadow:0 0 14px 4px color-mix(in srgb,var(--hue) 55%,transparent)"></i>` +
        `<div data-a="c1" class="pv-chip" style="left:178px;top:50px"><i style="background:var(--hue)">Aa</i>Testo copiabile</div>` +
        `<div data-a="c2" class="pv-chip" style="left:178px;top:88px"><i style="background:#3B82F6">${LOUPE}</i>Ricercabile</div>` +
        ok('ok', { left: 268, top: 14 });
      return { html, tr, cap: ['Una scansione o una foto…', '…diventa un PDF <em>ricercabile e copiabile</em>'], capAt: 3.3 };
    },
    word() {
      const tr = {};
      tr.p = a({ o: 0 }).show(0.15, 0.4, { y: 10 });
      tr.ar = a({ o: 0 }).show(0.7, 0.3, { x: -8, y: 0 });
      tr.pb = a({ sx: 0 }).go(0.9, 2.3, { sx: 1 });
      tr.w = a({ o: 0, sx: 0 }).go(2.4, 2.8, { o: 1, sx: 1 }, POP);
      tr.ty = a({ w: '0px' }).go(3.7, 4.4, { w: '44px' }, 'steps(8,end)');
      const body = c =>
        `<div style="display:flex;align-items:center;gap:5px;flex:none"><i style="width:12px;height:12px;border-radius:3px;background:linear-gradient(135deg,#F59E0B,#E5484D);flex:none"></i><i class="hd" style="background:${c};width:44%;margin:0"></i></div>${lines(5)}`;
      const html =
        `<div data-a="p" class="pv-doc" style="left:30px;top:26px;width:80px;height:110px;padding:10px 8px;gap:5px">${body('#3A3D46')}<div style="flex:none;align-self:flex-end;margin-top:2px">${SIGN()}</div><em class="pv-tag" style="background:${PDF}">PDF</em></div>` +
        `<div data-a="ar" style="left:122px;top:66px;width:38px;display:flex;flex-direction:column;align-items:center;gap:6px"><div style="width:30px;height:30px;border-radius:50%;background:var(--hue);color:#fff;display:grid;place-items:center;box-shadow:0 6px 16px color-mix(in srgb,var(--hue) 45%,transparent)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></div><div style="position:relative;width:34px;height:3px;border-radius:2px;background:#D9DCE3;overflow:hidden"><i data-a="pb" style="left:0;top:0;width:100%;height:100%;background:var(--hue);transform-origin:left"></i></div></div>` +
        `<div data-a="w" class="pv-doc" style="left:176px;top:22px;width:88px;height:116px;padding:10px 8px;gap:5px">${body('#2B579A')}
           <div style="position:relative;height:3px;flex:none"><span data-a="ty" style="left:0;top:-3px;height:9px;overflow:hidden;font:700 6.5px/9px var(--font);color:#2B579A;white-space:nowrap">Rev. 2 · ok</span></div>
           <div style="flex:none;align-self:flex-end;margin-top:2px">${SIGN()}</div><em class="pv-tag" style="background:#2B579A">DOCX</em></div>` +
        finale(tr, { left: 256, top: 10 }, { left: 190, top: 146 }, 'Word');
      return { html, tr, cap: ['PDF e scansioni…', '…in <em>Word modificabile</em>, con loghi e firme al loro posto'], capAt: 3.1 };
    },
    pdfa() {
      const tr = {};
      const C = ['Font incorporati', 'Colori sRGB', 'Metadati XMP'];
      tr.d = a({ o: 0 }).show(0.15, 0.4, { y: 10 }).go(3.35, 3.42, { y: 2 }).at(3.55, { y: 0 });
      C.forEach((_, i) => {
        tr['c' + i] = a({ o: 0 }).show(0.6 + i * 0.25, 0.35, { x: -10, y: 0 });
        tr['s' + i] = a({}).go(1.4 + i * 0.5, 1.5 + i * 0.5, { o: 0 });
        tr['k' + i] = a({ o: 0, s: 0.4 }).go(1.45 + i * 0.5, 1.7 + i * 0.5, { o: 1, s: 1 }, POP);
      });
      tr.st = a({ o: 0, s: 1.9, r: -12 }).go(3.1, 3.35, { o: 1, s: 1 }, 'cubic-bezier(.5,0,.9,.6)').go(3.35, 3.48, { s: 1.04 }).at(3.62, { s: 1 });
      tr.dl = a({ o: 0 }).show(4.0, 0.35, { y: 8 }).click(5.3);
      const html =
        doc('d', { left: 40, top: 24, width: 96, height: 126 }, { n: 11, tag: 'PDF' }) +
        C.map(
          (t, i) =>
            `<div data-a="c${i}" class="pv-chip" style="left:158px;top:${26 + i * 36}px;width:130px"><i style="background:transparent;position:relative"><span data-a="s${i}" style="left:2px;top:2px"><i class="pv-spin"></i></span><span data-a="k${i}" style="inset:0;border-radius:4px;background:#16A34A;display:grid;place-items:center">${CHK()}</span></i>${t}</div>`,
        ).join('') +
        `<div data-a="st" style="left:46px;top:72px;border:3px solid var(--hue);color:var(--hue);font:900 15px/1 var(--font);padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.88);letter-spacing:.02em;white-space:nowrap">PDF/A-2b</div>` +
        dl('dl', { left: 172, top: 140 }, 'Scarica PDF/A');
      return { html, tr, cap: ['Serve il PDF/A per PEC o conservazione?', '<em>Conforme e verificato</em>, pronto da archiviare'], capAt: 3.2 };
    },
    moduli() {
      const tr = {};
      const F = [
        ['Nome', 'Mario'],
        ['Cognome', 'Rossi'],
        ['Codice fiscale', 'RSSMRA80A01H501U'],
      ];
      tr.bm = a({ o: 0 }).go(0.6, 0.7, { o: 1 }).go(0.7, 2.1, { y: 116 }, LIN).go(2.1, 2.3, { o: 0 });
      [0, 1, 2, 3].forEach(i => {
        tr['f' + i] = a({ o: 0, s: 0.9 }).go(0.95 + i * 0.3, 1.2 + i * 0.3, { o: 1, s: 1 }, POP);
      });
      tr.c = a({ o: 0 }).show(2.3, 0.35, { x: -10, y: 0 });
      const TT = [
        [3.75, 4.1, 5],
        [4.25, 4.6, 5],
        [4.75, 5.4, 16],
      ];
      F.forEach(([, v], i) => {
        const [t0, t1, n] = TT[i];
        tr['t' + i] = a({ w: '0px' }).go(t0, t1, { w: (v.length * 4.82 + 2).toFixed(1) + 'px' }, `steps(${n},end)`);
      });
      tr.x = a({ o: 0, s: 0.4 }).go(5.5, 5.7, { o: 1, s: 1 }, POP);
      tr.cur = a({ o: 0, x: 300, y: 172 })
        .go(3.45, 3.55, { o: 1 })
        .at(3.7, { x: 124, y: 48 })
        .click(3.72)
        .go(4.15, 4.24, { x: 124, y: 76 })
        .click(4.24)
        .go(4.65, 4.74, { x: 124, y: 104 })
        .click(4.74)
        .go(5.25, 5.45, { x: 93, y: 132 })
        .click(5.48)
        .go(5.7, 6.1, { x: 300, y: 178, o: 0 });
      tr.dl = a({ o: 0 }).show(5.7, 0.35, { y: 8 });
      const html =
        `<div class="pv-doc ab" style="left:28px;top:10px;width:178px;height:158px;padding:12px 12px">
           <i class="hd" style="width:52%"></i>
           ${F.map(
             (
               [l, v],
               i,
             ) => `<div class="ab" style="left:12px;right:12px;top:${32 + i * 28}px;height:16px;display:flex;align-items:flex-end;gap:6px;font:700 7.5px var(--font);color:#555"><span style="padding-bottom:2px">${l}</span><i style="flex:1;height:1px;background:#AAA;margin-bottom:3px"></i></div>
             <i data-a="f${i}" style="left:${i === 2 ? 74 : 62}px;top:${32 + i * 28}px;width:${i === 2 ? 92 : 104}px;height:16px;border:1.5px solid var(--hue);border-radius:3px;background:color-mix(in srgb,var(--hue) 8%,#fff)"></i>
             <span data-a="t${i}" style="left:${(i === 2 ? 74 : 62) + 4}px;top:${32 + i * 28 + 2}px;height:12px;overflow:hidden;white-space:nowrap;font:700 8px/12px ui-monospace,monospace;color:#111">${v}</span>`,
           ).join('')}
           <div class="ab" style="left:12px;top:118px;height:16px;display:flex;align-items:center;font:700 7.5px var(--font);color:#555">Privacy</div>
           <i data-a="f3" style="left:62px;top:119px;width:14px;height:14px;border:1.5px solid var(--hue);border-radius:3px;background:#fff"></i>
           <span data-a="x" style="left:64px;top:121px;width:10px;height:10px;display:grid;place-items:center">${CHK('var(--hue)', 11)}</span>
         </div>` +
        `<i data-a="bm" style="left:20px;top:34px;width:194px;height:3px;border-radius:2px;background:var(--hue);box-shadow:0 0 14px 4px color-mix(in srgb,var(--hue) 50%,transparent)"></i>` +
        `<div data-a="c" class="pv-chip" style="left:214px;top:28px;padding:6px 8px"><i style="background:var(--hue)">4</i>campi</div>` +
        dl('dl', { left: 218, top: 142 }, 'Scarica') +
        cursor('cur');
      return { html, tr, cap: ['Un PDF da stampare e compilare a penna?', '<em>Campi riconosciuti da soli</em>: compilalo al computer'], capAt: 3.4 };
    },
    firme() {
      const tr = {};
      tr.env = a({ o: 0 }).show(0.2, 0.4, { y: 10 }).click(1.2).go(1.6, 2.0, { o: 0, s: 0.85, y: 14 });
      tr.d = a({ o: 0, y: 26, s: 0.85 }).go(1.35, 1.5, { o: 1 }).go(1.5, 2.1, { y: -10, s: 1, r: -3 });
      tr.cur = a({ o: 0, x: 290, y: 170 }).go(0.6, 0.7, { o: 1 }).at(1.15, { x: 80, y: 78 }).click(1.2).go(1.5, 1.9, { x: 300, y: 178, o: 0 });
      tr.pn = a({ o: 0 }).show(2.3, 0.35, { x: -10, y: 0 });
      [0, 1, 2, 3].forEach(i => {
        tr['r' + i] = a({ o: 0 }).show(2.5 + i * 0.28, 0.3, { x: -6, y: 0 });
      });
      tr.dl = a({ o: 0 }).show(4.0, 0.35, { y: 8 }).click(5.3);
      const html =
        `<div data-a="d" style="left:46px;top:40px;transform-origin:center">${doc('', { left: 0, top: 0, width: 66, height: 88 }, { n: 7, tag: 'PDF', style: 'position:relative', inner: `<div style="flex:none;align-self:flex-end">${SIGN('#0F766E')}</div>` })}</div>` +
        `<div data-a="env" style="left:34px;top:44px;width:96px;height:72px;border-radius:10px;background:linear-gradient(160deg,#14B8A6,#0F766E);box-shadow:0 8px 18px rgba(0,0,0,.2);color:#fff;font:900 13px var(--font);display:grid;place-items:center;overflow:hidden">
           <svg class="ab" style="left:0;top:0" width="96" height="40" viewBox="0 0 96 40"><path d="M0 0l48 30L96 0" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/></svg>
           <span style="margin-top:22px">.p7m</span><i class="ab" style="left:40px;top:22px;width:16px;height:16px;border-radius:50%;background:#E5484D;box-shadow:0 0 0 2px rgba(255,255,255,.5)"></i></div>` +
        `<div data-a="pn" style="left:136px;top:26px;width:154px;background:#fff;border-radius:10px;box-shadow:0 8px 18px rgba(0,0,0,.14);padding:10px;font:600 8.5px/1 var(--font);color:#333;display:flex;flex-direction:column;gap:7px">
           ${['<b style="color:#16A34A;font-weight:800;font-size:10px">Firma valida</b>', 'Firmato da <b>M. Bianchi</b>', '12/03/2026 · CAdES', 'Certificato attendibile'].map((t, i) => `<div data-a="r${i}" style="position:relative;display:flex;align-items:center;gap:6px"><span style="width:13px;height:13px;border-radius:50%;background:#16A34A;display:grid;place-items:center;flex:none">${CHK('#fff', 8)}</span><span>${t}</span></div>`).join('')}</div>` +
        dl('dl', { left: 166, top: 138 }, 'Report PDF') +
        cursor('cur');
      return { html, tr, cap: ['Ti arriva un file firmato .p7m?', '<em>Aprilo</em> e verifica chi ha firmato e quando'], capAt: 2.5 };
    },
    xbrl() {
      const tr = {};
      tr.c = a({ o: 0 }).show(0.15, 0.4, { y: 10 }).go(2.6, 3.0, { x: -4, s: 0.95 });
      tr.hl = a({ o: 0 }).go(0.8, 0.95, { o: 1 }).go(1.2, 1.5, { y: 22 }).go(1.75, 2.05, { y: 44 }).go(2.3, 2.5, { o: 0 });
      tr.p = a({ o: 0 }).pop(2.75);
      const R = [
        ['Voce', '2025', '2024'],
        ['Totale attivo', '505.595', '463.780'],
        ['Ricavi', '1.245.890', '1.132.470'],
        ['Utile', '81.560', '61.000'],
      ];
      R.forEach((_, i) => {
        tr['g' + i] = a({ o: 0 }).show(3.0 + i * 0.15, 0.3, { x: 8, y: 0 });
      });
      tr.sh = a({ clip: 'inset(-20px -20px 100% -20px)' }).go(3.0, 3.75, { clip: 'inset(-20px -20px -20px -20px)' }, LIN);
      const code = `&lt;<span style="color:#89B4FA">xbrl</span>&gt;<br>&nbsp;&lt;<span style="color:#F9E2AF">TotaleAttivo</span>&gt;<br>&nbsp;&nbsp;<span style="color:#A6E3A1">505595</span><br>&nbsp;&lt;<span style="color:#F9E2AF">Ricavi</span>&gt;<br>&nbsp;&nbsp;<span style="color:#A6E3A1">1245890</span><br>&nbsp;&lt;<span style="color:#F9E2AF">Utile</span>&gt;<br>&nbsp;&nbsp;<span style="color:#A6E3A1">81560</span><br>&lt;/<span style="color:#89B4FA">xbrl</span>&gt;`;
      const html =
        `<div data-a="c" style="left:12px;top:22px;width:108px;height:136px;border-radius:9px;background:#1E1E2E;box-shadow:0 8px 18px rgba(0,0,0,.2);padding:10px 9px;font:600 7px/11px ui-monospace,monospace;color:#A6ADC8;white-space:nowrap;overflow:hidden;transform-origin:left center">
           <i data-a="hl" style="left:4px;right:4px;top:31px;height:12px;border-radius:3px;background:rgba(166,227,161,.18);box-shadow:inset 0 0 0 1px rgba(166,227,161,.45)"></i>${code}</div>` +
        doc('p', { left: 214, top: 6, width: 50, height: 66 }, { n: 6, tag: 'PDF' }) +
        `<div data-a="sh" class="pv-sheet" style="left:132px;top:80px;width:176px">${R.map((r, i) => row('g' + i, r, '70px 53px 53px', { head: !i })).join('')}</div>` +
        finale(tr, { left: 276, top: 6 }, { left: 132, top: 150 }, 'PDF + Excel', 3.9);
      return {
        html,
        tr,
        cap: ['Il bilancio XBRL della Camera di commercio…', 'in <em>PDF leggibile</em> e in <em>Excel</em>: voce, anno, anno prima'],
        capAt: 2.8,
      };
    },
    excel() {
      const tr = {};
      tr.p = a({ o: 0 }).show(0.15, 0.4, { y: 10 });
      tr.bm = a({ o: 0 }).go(0.7, 0.8, { o: 1 }).go(0.8, 2.2, { y: 118 }, LIN).go(2.2, 2.4, { o: 0 });
      const R = [
        ['Voce', '2025', '2024'],
        ['Ricavi', '1.245', '1.132'],
        ['Costi', '1.131', '1.050'],
        ['Imposte', '35', '26'],
        ['Utile', '79', '56'],
      ];
      R.forEach((_, i) => {
        tr['g' + i] = a({ o: 0 }).show(1.2 + i * 0.25, 0.3, { x: 8, y: 0 });
      });
      tr.sh = a({ clip: 'inset(-20px -20px 100% -20px)' }).go(1.2, 2.5, { clip: 'inset(-20px -20px -20px -20px)' }, LIN);
      tr.cell = a({ o: 0, s: 0.9 }).go(3.6, 3.85, { o: 1, s: 1 }, POP);
      tr.fx = a({ o: 0 }).show(3.7, 0.35, { y: 8 });
      tr.dl = a({ o: 0 }).show(4.1, 0.35, { y: 8 }).click(5.3);
      const html =
        `<div data-a="p" class="pv-doc" style="left:14px;top:20px;width:102px;height:136px;padding:10px 8px;gap:6px"><i class="hd" style="background:#3A3D46"></i>${R.map((r, i) => `<div style="display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:3px;flex:none;padding-bottom:3px;border-bottom:1px solid #E6E7EB">${r.map((c, j) => `<span style="font:${i ? 600 : 800} 5.5px/1 var(--font);color:#555;${j ? 'text-align:right' : ''}">${c}</span>`).join('')}</div>`).join('')}${lines(3)}<em class="pv-tag" style="background:${PDF}">PDF</em></div>` +
        `<i data-a="bm" style="left:8px;top:22px;width:114px;height:3px;border-radius:2px;background:var(--hue);box-shadow:0 0 14px 4px color-mix(in srgb,var(--hue) 50%,transparent)"></i>` +
        `<div data-a="sh" class="pv-sheet" style="left:142px;top:20px;width:164px">${R.map((r, i) => row('g' + i, r, '64px 50px 50px', { head: !i })).join('')}
           <i data-a="cell" style="left:64px;top:60px;width:50px;height:15px;border:2px solid #1D6F42;border-radius:1px"></i></div>` +
        `<div data-a="fx" class="pv-chip" style="left:142px;top:112px;font:700 10px/1 ui-monospace,monospace"><i style="background:#1D6F42;font-family:var(--font)">fx</i>=B2-B3-B4</div>` +
        dl('dl', { left: 226, top: 146 }, 'Excel');
      return { html, tr, cap: ['Tabelle in PDF, anche scansionate…', '…in <em>Excel con numeri veri</em>, bordi e colonne come nel PDF'], capAt: 3.3 };
    },
    ricevute() {
      const tr = {};
      tr.r = a({ o: 0 }).show(0.2, 0.35, { x: -10, y: 0 }).go(1.3, 2.0, { x: 76, y: 20, s: 0.5, o: 0 });
      tr.k = a({ o: 0 }).show(0.45, 0.35, { x: -10, y: 0 }).go(1.45, 2.15, { x: 74, y: -26, s: 0.5, o: 0 });
      tr.lk = a({ o: 0, s: 0.7 }).go(0.9, 1.2, { o: 1, s: 1 }, POP).go(2.2, 2.35, { s: 1.12 }).go(2.35, 2.6, { o: 0, s: 0.8 });
      tr.sh = a({}).go(2.1, 2.3, { y: -5, r: 18 });
      tr.p = a({ o: 0, s: 0.7 }).go(2.45, 2.8, { o: 1, s: 1 }, POP);
      tr.es = a({ sx: 0 }).go(3.0, 3.35, { sx: 1 });
      tr.v = a({ o: 0 }).show(3.6, 0.35, { x: -10, y: 0 });
      const html =
        chip('r', { left: 16, top: 50 }, 'ricevuta.rcc', 'RCC', '#B45309') +
        chip(
          'k',
          { left: 26, top: 96 },
          'UTEC.P12',
          '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><circle cx="8" cy="15" r="4.5"/><path d="M11.5 12L20 3.5M17 6.5l2.5 2.5"/></svg>',
          '#475467',
        ) +
        `<div data-a="lk" style="left:122px;top:62px;width:40px;height:44px"><svg width="40" height="44" viewBox="0 0 40 44" style="overflow:visible"><path data-a="sh" d="M11 20v-7a9 9 0 0 1 18 0v7" fill="none" stroke="var(--hue)" stroke-width="4" stroke-linecap="round" style="transform-origin:29px 20px"/><rect x="5" y="19" width="30" height="23" rx="6" fill="var(--hue)"/><circle cx="20" cy="30" r="3.4" fill="#fff"/></svg></div>` +
        `<div data-a="p" class="pv-doc" style="left:114px;top:12px;width:92px;height:118px;padding:12px 9px;gap:5px"><i class="hd"></i>${lines(3)}<div style="position:relative;height:16px;flex:none;margin:3px 0"><div data-a="es" style="inset:0;border-radius:5px;background:#DCFCE7;color:#15803D;font:900 7.5px/16px var(--font);padding:0 5px;transform-origin:left;white-space:nowrap">ESITO: ACCOLTA</div></div>${lines(3)}<em class="pv-tag" style="background:${PDF}">PDF</em></div>` +
        `<div data-a="v" class="pv-chip" style="left:84px;top:142px"><i style="background:#16A34A">${CHK()}</i>Firma dell’Agenzia verificata</div>` +
        ok('ok', { left: 196, top: 4 });
      tr.ok = a({ o: 0 }).pop(3.9);
      return { html, tr, cap: ['Le ricevute Entratel (.rcc)…', '…in <em>PDF stampabile</em>, con la firma dell’Agenzia verificata'], capAt: 2.6 };
    },
    oscura() {
      const tr = {};
      tr.b0 = a({ sx: 0 }).go(0.95, 1.55, { sx: 1 }, LIN);
      tr.cur = a({ o: 0, x: 290, y: 172 })
        .go(0.5, 0.6, { o: 1 })
        .at(0.93, { x: 58, y: 54 })
        .go(0.95, 1.55, { x: 186, y: 54 }, LIN)
        .go(1.7, 2.0, { x: 300, y: 178, o: 0 });
      tr.au = a({ o: 0 }).show(1.75, 0.35, { y: -8 });
      tr.b1 = a({ sx: 0 }).go(2.15, 2.45, { sx: 1 });
      tr.b2 = a({ sx: 0 }).go(2.45, 2.75, { sx: 1 });
      tr.sr = a({ o: 0 }).show(3.6, 0.35, { y: 8 });
      tr.ok = a({ o: 0 }).pop(4.2);
      const ln = (txt, bar, x, w) =>
        `<div style="position:relative;flex:none;white-space:nowrap">${txt}<i data-a="${bar}" style="left:${x}px;top:-2px;width:${w}px;height:11px;background:#111;border-radius:2px;transform-origin:left"></i></div>`;
      const html =
        `<div class="pv-doc ab" style="left:20px;top:10px;width:196px;height:156px;padding:14px 12px;gap:10px;font:700 8px/1 ui-monospace,monospace;color:#333">
          <i class="hd"></i><b style="width:88%"></b>
          ${ln('IBAN IT60X0542811101000000123456', 'b0', 23, 132)}<b style="width:72%"></b>
          ${ln('C.F. RSSMRA80A01H501U', 'b1', 23, 79)}<b style="width:80%"></b>
          ${ln('mario.rossi@pec.it', 'b2', -1, 89)}<b style="width:64%"></b></div>` +
        `<div data-a="au" class="pv-chip" style="left:176px;top:6px"><i style="background:var(--hue)">${LOUPE}</i>Trova C.F. ed email</div>` +
        `<div data-a="sr" class="pv-chip" style="left:150px;top:142px"><i style="background:var(--hue)">${LOUPE}</i>«IT60…» · <span class="g">0 risultati</span></div>` +
        ok('ok', { left: 232, top: 62 }) +
        cursor('cur');
      return { html, tr, cap: ['IBAN, codici fiscali, email…', '…<em>oscurati per sempre</em>: il testo sotto non c’è più'], capAt: 3.3 };
    },
    fatture() {
      const tr = {};
      const F = [
        ['IT01234567890_0001.xml', 'XML', '#0B7285'],
        ['fattura_0042.xml.p7m', 'P7M', '#0F766E'],
        ['fatture_marzo.zip', 'ZIP', '#475467'],
      ];
      F.forEach((_, i) => {
        tr['f' + i] = a({ o: 0 })
          .show(0.15 + i * 0.18, 0.35, { x: 12, y: 0 })
          .go(1.05 + i * 0.15, 1.6 + i * 0.15, { x: -110, y: 20 - i * 30, s: 0.6, o: 0 });
      });
      const R = [
        ['Controparte', 'Data', 'Totale'],
        ['Alfa S.r.l.', '03/03', '1.220,00'],
        ['Beta S.p.A.', '11/03', '488,00'],
        ['Studio Gamma', '28/03', '2.537,60'],
      ];
      R.forEach((_, i) => {
        tr['g' + i] = a({ o: 0 }).show(1.3 + i * 0.2, 0.3, { x: -8, y: 0 });
      });
      tr.sh = a({ clip: 'inset(-20px -20px 100% -20px)' }).go(1.3, 2.2, { clip: 'inset(-20px -20px -20px -20px)' }, LIN);
      tr.sel = a({ o: 0 }).go(2.35, 2.5, { o: 1 });
      tr.p0 = a({ o: 0, r: -6, x: -20, s: 0.8 }).go(3.0, 3.45, { o: 1, x: 0, s: 1 }, POP);
      tr.p1 = a({ o: 0, r: 5, x: -20, s: 0.8 }).go(3.15, 3.6, { o: 1, x: 0, s: 1 }, POP);
      tr.x = a({ o: 0 }).show(3.6, 0.35, { y: 8 });
      const inv = key =>
        `<div data-a="${key}" class="pv-doc" style="left:${key === 'p0' ? 204 : 240}px;top:${key === 'p0' ? 18 : 30}px;width:56px;height:74px;padding:8px 6px;gap:3px"><div style="display:flex;gap:3px;flex:none"><i style="flex:1;height:14px;border:1px solid #BBB;border-radius:1px"></i><i style="flex:1;height:14px;border:1px solid #BBB;border-radius:1px"></i></div>${lines(5)}<em class="pv-tag" style="background:${PDF}">PDF</em></div>`;
      const html =
        F.map(([n, e, c], i) => chip('f' + i, { left: 132, top: 26 + i * 38 }, n, e, c, 'font-size:9.5px')).join('') +
        `<div data-a="sh" class="pv-sheet" style="left:12px;top:26px;width:176px">${R.map((r, i) => row('g' + i, r, '78px 40px 58px', { head: !i, style: 'font-size:7.5px' })).join('')}
           <i data-a="sel" style="left:0;right:0;top:15px;bottom:0;background:color-mix(in srgb,var(--hue) 12%,transparent);box-shadow:inset 3px 0 0 var(--hue)"></i></div>` +
        inv('p0') +
        inv('p1') +
        `<div data-a="x" class="pv-chip" style="left:204px;top:116px"><i style="background:#1D6F42">XLS</i>Prestazioni</div>` +
        finale(tr, { left: 284, top: 8 }, { left: 30, top: 142 }, 'Scarica i PDF (ZIP)', 4.0);
      return { html, tr, cap: ['XML, P7M o ZIP, anche a centinaia…', '…in <em>PDF leggibili</em> e nell’<em>Excel</em> delle prestazioni'], capAt: 2.9 };
    },
  };

  /* —— in pausa quando la scheda non si vede (risparmio di CPU): si fermano e ripartono insieme —— */
  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('pv-ferma', !e.isIntersecting)))
      : null;
  const reduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const POSTER = 5.0; // fotogramma fermo per chi preferisce meno movimento
  /* Le tracce diventano @keyframes CSS (una volta per scena): un'animazione CSS si ferma da sola quando la scheda
     esce dal documento, quindi una home sostituita non resta in memoria (con element.animate infinito la timeline
     del documento la teneva viva). Stesse curve e stessi tempi: l'easing di ogni fotogramma vale per il tratto
     che parte da lì, come in WAAPI. */
  const fatte = new Set();
  const PCSS = { opacity: 'opacity', transform: 'transform', clipPath: 'clip-path', width: 'width' };
  const nome = (id, k) => 'pv-' + id + '-' + k.replace(/[^\w-]/g, '');
  function regole(id, all) {
    if (fatte.has(id)) return;
    fatte.add(id);
    let css = '';
    for (const [k, track] of Object.entries(all)) {
      css +=
        '@keyframes ' +
        nome(id, k) +
        '{' +
        keyframes(track.fr)
          .map(
            f =>
              Math.round(f.offset * 1e5) / 1e3 +
              '%{' +
              Object.keys(PCSS)
                .filter(p => f[p] != null)
                .map(p => PCSS[p] + ':' + f[p])
                .join(';') +
              ';animation-timing-function:' +
              f.easing +
              '}',
          )
          .join('') +
        '}\n';
    }
    document.head.append(h('style', { dataset: { pv: id } }, css));
  }

  function card(id, t) {
    const f = S[id];
    if (!f) return null;
    inject();
    const { html, tr, cap, capAt = 3.4 } = f();
    const el = h('aside', { class: 'pv', style: { '--hue': t.hue }, 'aria-label': 'Come funziona: ' + t.title });
    const stage = h('div', { class: 'pv-stage' });
    stage.innerHTML = `<div class="pv-scene" data-a="_scene">${html}</div>`;
    const capEl = h('div', { class: 'pv-cap' });
    capEl.innerHTML = `<span data-a="_c1">${cap[0]}</span><span data-a="_c2">${cap[1]}</span>`;
    el.append(
      stage,
      capEl,
      h('div', { class: 'pv-foot' }, h('span', { class: 'pv-dot' }), 'Come funziona', h('span', { class: 'pv-bar' }, h('i', { 'data-a': '_bar' }))),
    );
    const all = {
      ...tr,
      _scene: a({ o: 0 }).at(0.3, { o: 1 }).go(6.65, 7, { o: 0 }),
      // didascalie a tendina, non in dissolvenza: il testo ha sempre il suo colore pieno (contrasto leggibile in ogni istante)
      _c1: a({ clip: 'inset(0% 100% 0% 0%)', y: 4 })
        .at(0.3, { clip: 'inset(0% 0% 0% 0%)', y: 0 })
        .go(capAt - 0.25, capAt, { clip: 'inset(0% 0% 0% 100%)', y: 0 }),
      _c2: a({ clip: 'inset(0% 100% 0% 0%)', y: 4 })
        .go(capAt, capAt + 0.3, { clip: 'inset(0% 0% 0% 0%)', y: 0 })
        .go(6.6, 6.95, { clip: 'inset(0% 0% 0% 100%)', y: 0 }),
      _bar: a({ sx: 0 }).at(7, { sx: 1 }, LIN),
    };
    try {
      regole(id, all);
    } catch (e) {
      console.warn('promo', id, e);
      return el;
    }
    const ferma = reduce();
    // solo le proprietà dell'animazione, non lo stato: «in pausa» lo decide la classe pv-ferma (fuori vista o meno movimento)
    for (const node of el.querySelectorAll('[data-a]')) {
      const k = node.getAttribute('data-a');
      if (!all[k]) continue;
      Object.assign(node.style, {
        animationName: nome(id, k),
        animationDuration: T + 's',
        animationTimingFunction: 'linear',
        animationDelay: ferma ? -POSTER + 's' : '0s',
        animationIterationCount: 'infinite',
        animationFillMode: 'both',
      });
    }
    if (ferma) el.classList.add('pv-ferma');
    else if (io) io.observe(el);
    return el;
  }
  return { card, ids: () => Object.keys(S), T };
})();
