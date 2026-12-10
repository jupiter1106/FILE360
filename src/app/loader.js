import { TOOLS } from './01-motore-testo-pdf.js';
import { inLegacy } from './attrezzi-pdf.js';
import { PAGES, h } from './fondamenta.js';
/* file360 · Loader: le animazioni d'attesa di ogni strumento (arrivano con lo strumento) */
/* =====================================================================
   Loader — durante l'attesa, una piccola animazione in loop dedicata allo strumento
   (la stessa mano del «video» accanto al caricamento: pagine bianche, colore dello strumento,
   gesti semplici). Solo trasformazioni e opacità: restano fluide anche quando il lavoro tiene
   impegnato il processore. Chi preferisce meno movimento vede un fotogramma fermo.
   ===================================================================== */
export const Loader = (() => {
  const D = 2.8; // secondi per giro
  // pagina: righe di testo (::before) e intestazione colorata (::after)
  const pg = (cls, st = '', inner = '') => `<i class="ld-pg ${cls}" style="${st}">${inner}</i>`;
  const tag = (t, c, st = '') => `<b class="ld-tag" style="background:${c};${st}">${t}</b>`;
  const CHK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const ok = (cls, st) => `<i class="ld-ok ${cls}" style="${st}">${CHK}</i>`;
  const PEN =
    '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 20l1.2-4.6L15.6 5a2.1 2.1 0 0 1 3 0l.4.4a2.1 2.1 0 0 1 0 3L8.6 18.8z" fill="#F7C548" stroke="#1d1f25" stroke-width="1.4" stroke-linejoin="round"/><path d="M4 20l1.2-4.6 3.4 3.4z" fill="#1d1f25"/><path d="M14 6.6l3.4 3.4" stroke="#1d1f25" stroke-width="1.4"/></svg>';
  const SCI =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--hue)" stroke-width="2.2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/></svg>';
  const STAR = (s = 20) =>
    `<svg viewBox="0 0 24 24" width="${s}" height="${s}"><path d="M12 1.5c.6 5.3 3.2 8 10.5 10.5-7.3 2.5-9.9 5.2-10.5 10.5C11.4 17.2 8.8 14.5 1.5 12 8.8 9.5 11.4 6.8 12 1.5z" fill="var(--hue)"/></svg>`;
  const SWAP =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--hue)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg>';
  const BASE = `
.ld{position:relative;width:224px;height:126px;margin:0 auto 12px;border-radius:16px;overflow:hidden;background:radial-gradient(120% 100% at 0% 0%,color-mix(in srgb,var(--hue) 18%,var(--surface)) 0%,color-mix(in srgb,var(--hue) 5%,var(--surface)) 62%);border:1px solid color-mix(in srgb,var(--hue) 16%,var(--line))}
.ld::before{content:"";position:absolute;inset:0;background-image:radial-gradient(color-mix(in srgb,var(--hue) 24%,transparent) 1px,transparent 1.2px);background-size:13px 13px;opacity:.35}
.ld svg *{position:static}
.ld *{position:absolute;box-sizing:border-box;font-style:normal;animation-duration:${D}s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.45,0,.25,1)}
.ld-pg{width:46px;height:60px;background:#fff;border-radius:5px;box-shadow:0 5px 14px rgba(20,20,30,.15),0 0 0 1px rgba(20,20,30,.06)}
.ld-pg::before{content:"";position:absolute;left:7px;right:9px;top:17px;bottom:8px;background:repeating-linear-gradient(#D7D9DF 0 2.5px,transparent 2.5px 7px);-webkit-mask:linear-gradient(90deg,#000 0 82%,transparent 82%) 0 0/100% 14px,linear-gradient(#000,#000);mask:linear-gradient(#000,#000)}
.ld-pg::after{content:"";position:absolute;left:7px;top:8px;width:55%;height:5px;border-radius:3px;background:var(--hue)}
.ld-pg.np::after{display:none}.ld-pg.np::before{top:9px}
.ld-tag{font:800 7.5px/1 var(--font,system-ui);color:#fff;padding:3px 4.5px;border-radius:4px;letter-spacing:.04em;white-space:nowrap}
.ld-ok{width:22px;height:22px;border-radius:50%;background:#16A34A;display:grid;place-items:center;box-shadow:0 4px 10px rgba(22,163,74,.4)}
.ld-ok svg{position:static;width:13px;height:13px}
.ld-chip{background:#fff;border-radius:7px;padding:4px 6px;font:750 8px/1 var(--font,system-ui);color:#1d1f25;box-shadow:0 4px 10px rgba(20,20,30,.13);white-space:nowrap}
.ld-hue{background:var(--hue)}
@media (prefers-reduced-motion:reduce){.ld *{animation-play-state:paused!important;animation-delay:-1.4s!important}}
`;
  // ogni scena: html (in coordinate di un palcoscenico 224×126) e css con le sue animazioni
  const S = {
    comprimi: {
      html: `<i class="c-plate t"></i><i class="c-plate b"></i>${pg('c-doc', 'left:89px;top:30px')}<i class="ld-chip c-kb" style="left:146px;top:22px">pesante</i><i class="ld-chip c-kb2" style="left:146px;top:22px;color:#15803D">leggero</i><i class="c-arr" style="left:28px;top:52px"></i><i class="c-arr r" style="left:178px;top:52px"></i>`,
      css: `.c-plate{left:72px;width:80px;height:9px;border-radius:5px;background:var(--hue);box-shadow:0 3px 8px color-mix(in srgb,var(--hue) 40%,transparent)}
.c-plate.t{top:12px;animation-name:cT}.c-plate.b{top:105px;animation-name:cB}
@keyframes cT{0%,15%{transform:none}45%,70%{transform:translateY(19px)}90%,100%{transform:none}}
@keyframes cB{0%,15%{transform:none}45%,70%{transform:translateY(-19px)}90%,100%{transform:none}}
.c-doc{animation-name:cD;transform-origin:50% 50%}
@keyframes cD{0%,15%{transform:none}45%,70%{transform:scaleY(.42) scaleX(1.06)}90%,100%{transform:none}}
.c-kb{animation-name:cK1}.c-kb2{animation-name:cK2}
@keyframes cK1{0%,35%{opacity:1;transform:none}48%,100%{opacity:0;transform:translateY(-6px)}}
@keyframes cK2{0%,45%{opacity:0;transform:translateY(6px) scale(.8)}55%,85%{opacity:1;transform:none}95%,100%{opacity:0}}
.c-arr{width:18px;height:18px;border-right:3px solid var(--hue);border-bottom:3px solid var(--hue);border-radius:2px;transform:rotate(-45deg);opacity:.5;animation-name:cA}
.c-arr.r{transform:rotate(135deg);animation-name:cAr}
@keyframes cA{0%,15%,90%,100%{transform:rotate(-45deg);opacity:.25}45%,70%{transform:translateX(10px) rotate(-45deg);opacity:.8}}
@keyframes cAr{0%,15%,90%,100%{transform:rotate(135deg);opacity:.25}45%,70%{transform:translateX(-10px) rotate(135deg);opacity:.8}}`,
    },
    unisci: {
      html: `${pg('u-a', 'left:22px;top:12px')}${pg('u-b', 'left:89px;top:-70px')}${pg('u-c', 'left:156px;top:12px')}<i class="u-stack ld-pg" style="left:89px;top:40px"></i>${tag('1 PDF', 'var(--hue)', 'left:120px;top:92px')}`,
      css: `.u-a{animation-name:uA}.u-b{animation-name:uB}.u-c{animation-name:uC}
@keyframes uA{0%{transform:translate(0,0) rotate(-8deg);opacity:0}12%{opacity:1}35%,100%{transform:translate(67px,28px) rotate(0);opacity:0}}
@keyframes uB{0%,18%{transform:translate(0,0);opacity:0}25%{opacity:1}52%,100%{transform:translate(0,110px);opacity:0}}
@keyframes uC{0%,32%{transform:translate(0,0) rotate(8deg);opacity:0}42%{opacity:1}68%,100%{transform:translate(-67px,28px) rotate(0);opacity:0}}
.u-stack{animation-name:uS;box-shadow:3px 3px 0 -1px #fff,3px 3px 0 0 rgba(20,20,30,.13),6px 6px 0 -1px #fff,6px 6px 0 0 rgba(20,20,30,.1),0 8px 18px rgba(20,20,30,.16)}
@keyframes uS{0%,30%{transform:scale(.92)}36%{transform:scale(1.05)}44%,100%{transform:none}}
.ld .ld-tag:last-child{animation-name:uT}
@keyframes uT{0%,66%{opacity:0;transform:scale(.6)}74%,92%{opacity:1;transform:none}100%{opacity:0}}`,
    },
    dividi: {
      html: `<i class="dv-l" style="left:56px;top:30px">${pg('', 'left:0;top:0')}</i><i class="dv-r" style="left:122px;top:30px">${pg('', 'left:0;top:0')}</i><i class="dv-cut" style="left:111px;top:14px"></i><i class="dv-sc" style="left:102px;top:4px">${SCI}</i>`,
      css: `.dv-l,.dv-r{width:46px;height:60px}.dv-l{animation-name:dvL}.dv-r{animation-name:dvR}
@keyframes dvL{0%,10%{transform:translateX(33px)}45%,100%{transform:none}}
@keyframes dvR{0%,10%{transform:translateX(-33px)}45%,100%{transform:none}}
.dv-cut{width:2px;height:96px;background:repeating-linear-gradient(var(--hue) 0 5px,transparent 5px 9px);animation-name:dvC;transform-origin:top}
@keyframes dvC{0%,8%{transform:scaleY(0);opacity:1}35%{transform:scaleY(1);opacity:1}55%,100%{opacity:0}}
.dv-sc{animation-name:dvS;line-height:0}
@keyframes dvS{0%{transform:translateY(0) rotate(90deg);opacity:0}8%{opacity:1}35%{transform:translateY(92px) rotate(90deg);opacity:1}45%,100%{transform:translateY(100px) rotate(90deg);opacity:0}}`,
    },
    ocr: {
      html: `<i class="ld-pg np o-pg" style="left:62px;top:14px;width:76px;height:98px"><i class="o-blur"></i><i class="o-txt"></i><i class="o-beam"></i></i><i class="ld-chip o-a" style="left:150px;top:30px">Aa</i><i class="ld-chip o-b" style="left:150px;top:62px">«testo»</i>`,
      css: `.o-pg::before{display:none}
.o-blur,.o-txt{left:8px;right:10px;top:10px;bottom:10px;background:repeating-linear-gradient(#C7CAD2 0 4px,transparent 4px 9px);filter:blur(1.4px);opacity:.75}
.o-txt{filter:none;opacity:1;background:repeating-linear-gradient(#2E3138 0 3px,transparent 3px 9px);transform-origin:top;animation-name:oT}
@keyframes oT{0%,6%{transform:scaleY(0)}70%,88%{transform:scaleY(1)}100%{transform:scaleY(1);opacity:0}}
.o-beam{left:-6px;right:-6px;top:6px;height:3px;border-radius:2px;background:var(--hue);box-shadow:0 0 12px 3px color-mix(in srgb,var(--hue) 55%,transparent);animation-name:oB}
@keyframes oB{0%,6%{transform:translateY(0);opacity:1}70%{transform:translateY(80px);opacity:1}78%,100%{transform:translateY(80px);opacity:0}}
.o-a{animation-name:oA}.o-b{animation-name:oC}
@keyframes oA{0%,25%{opacity:0;transform:translateX(-8px)}35%,88%{opacity:1;transform:none}100%{opacity:0}}
@keyframes oC{0%,50%{opacity:0;transform:translateX(-8px)}60%,88%{opacity:1;transform:none}100%{opacity:0}}`,
    },
    word: {
      html: `${pg('w-src', 'left:30px;top:32px', tag('PDF', '#E5484D', 'right:-4px;bottom:6px'))}<i class="w-ch" style="left:96px;top:54px"></i><i class="w-ch" style="left:106px;top:54px;animation-delay:.15s"></i><i class="w-ch" style="left:116px;top:54px;animation-delay:.3s"></i>${pg('w-dst', 'left:146px;top:32px', tag('W', '#2B579A', 'right:-4px;bottom:6px') + '<i class="w-car" style="left:30px;top:24px"></i>')}`,
      css: `.w-ch{width:10px;height:10px;border-right:3px solid var(--hue);border-top:3px solid var(--hue);transform:rotate(45deg);animation-name:wC}
@keyframes wC{0%,100%{opacity:.2}30%{opacity:1}}
.w-src{animation-name:wS}@keyframes wS{0%,20%{transform:none}40%{transform:translateX(6px) scale(.96)}60%,100%{transform:none}}
.w-dst{animation-name:wD}@keyframes wD{0%,35%{opacity:.25;transform:scale(.92)}52%,100%{opacity:1;transform:none}}
.w-car{width:2px;height:9px;background:#2B579A;animation-name:wK;animation-timing-function:steps(1)}
@keyframes wK{0%,49%{opacity:1}50%,100%{opacity:0}}`,
    },
    excel: {
      html: `<i class="x-grid" style="left:46px;top:20px">${Array.from({ length: 15 }, (_, i) => `<i class="x-c${i < 3 ? ' h' : ''}" style="left:${(i % 3) * 44}px;top:${Math.floor(i / 3) * 17}px;animation-delay:${(0.1 + i * 0.09).toFixed(2)}s"></i>`).join('')}</i>${tag('XLS', '#1D6F42', 'left:176px;top:96px')}`,
      css: `.x-grid{width:132px;height:85px;background:#fff;border-radius:6px;box-shadow:0 5px 14px rgba(20,20,30,.15);overflow:hidden}
.x-c{width:44px;height:17px;border-right:1px solid #E3E6EA;border-bottom:1px solid #E3E6EA}
.x-c::after{content:"";position:absolute;right:6px;top:6px;width:24px;height:4px;border-radius:2px;background:color-mix(in srgb,var(--hue) 70%,#fff);transform-origin:right;animation:inherit;animation-name:xF;animation-delay:inherit}
.x-c.h{background:#17181C}.x-c.h::after{background:#fff;left:6px;right:auto;width:22px;transform-origin:left}
@keyframes xF{0%{transform:scaleX(0)}20%,85%{transform:scaleX(1)}100%{transform:scaleX(0)}}`,
    },
    ruota: {
      html: `${pg('r-doc', 'left:89px;top:33px')}<i class="r-arc" style="left:70px;top:22px"></i>`,
      css: `.r-doc{animation-name:rD}
@keyframes rD{0%,15%{transform:rotate(90deg)}45%,60%{transform:rotate(0)}60.01%,100%{transform:rotate(0)}}
.r-arc{width:84px;height:84px;border-radius:50%;border:3px solid transparent;border-top-color:var(--hue);border-right-color:var(--hue);animation-name:rA;opacity:.8}
.r-arc::after{content:"";position:absolute;right:2px;top:58px;border:6px solid transparent;border-top:8px solid var(--hue);transform:rotate(20deg)}
@keyframes rA{0%,15%{transform:rotate(-90deg);opacity:0}25%{opacity:.8}45%{transform:rotate(0);opacity:.8}60%,100%{transform:rotate(0);opacity:0}}`,
    },
    ordina: {
      html: ['3', '1', '2']
        .map((n, i) => `<i class="ld-pg np or-${n}" style="left:${42 + i * 50}px;top:36px;width:40px;height:52px"><b class="or-n">${n}</b></i>`)
        .join(''),
      css: `.or-n{left:0;right:0;top:15px;text-align:center;font:800 18px/1 var(--font,system-ui);color:var(--hue)}
.ld-pg.np[class*="or-"]::before{display:none}
.or-3{animation-name:or3}.or-1{animation-name:or1}.or-2{animation-name:or2}
@keyframes or3{0%,15%{transform:none}25%{transform:translateY(-18px)}45%{transform:translate(100px,-18px)}55%,85%{transform:translate(100px,0)}100%{transform:none}}
@keyframes or1{0%,40%{transform:none}55%,85%{transform:translateX(-50px)}100%{transform:none}}
@keyframes or2{0%,40%{transform:none}55%,85%{transform:translateX(-50px)}100%{transform:none}}`,
    },
    numeri: {
      html: [0, 1, 2]
        .map(i =>
          pg(
            'nu-p',
            `left:${40 + i * 52}px;top:26px;animation-delay:${i * 0.3}s`,
            `<b class="nu-n" style="animation-delay:${(0.35 + i * 0.3).toFixed(2)}s">${i + 1}</b>`,
          ),
        )
        .join(''),
      css: `.nu-p{animation-name:nuP}@keyframes nuP{0%{transform:translateY(6px);opacity:0}12%,90%{transform:none;opacity:1}100%{opacity:0}}
.nu-n{left:0;right:0;bottom:4px;text-align:center;font:800 9px/1 var(--font,system-ui);color:#fff;background:var(--hue);width:16px;margin:auto;border-radius:4px;padding:2px 0;animation-name:nuN}
@keyframes nuN{0%{transform:scale(2.2);opacity:0}10%{transform:scale(.9);opacity:1}16%,85%{transform:none;opacity:1}100%{opacity:0}}`,
    },
    pdfa: {
      html: `${pg('', 'left:80px;top:26px;width:54px;height:72px')}<i class="pa-seal" style="left:116px;top:62px"><b>PDF/A</b></i><i class="pa-shine"></i>${ok('pa-ok', 'left:150px;top:24px')}`,
      css: `.pa-seal{width:44px;height:44px;border-radius:50%;background:var(--hue);display:grid;place-items:center;box-shadow:0 0 0 3px #fff,0 6px 14px color-mix(in srgb,var(--hue) 45%,transparent);animation-name:paS}
.pa-seal b{position:static;font:800 8.5px/1 var(--font,system-ui);color:#fff}
@keyframes paS{0%,15%{transform:translateY(-60px) rotate(-30deg) scale(1.3);opacity:0}32%{transform:rotate(6deg) scale(.92);opacity:1}40%,88%{transform:rotate(-8deg);opacity:1}100%{opacity:0}}
.pa-shine{left:0;top:0;width:40px;height:126px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);transform:translateX(-60px) skewX(-18deg);animation-name:paH}
@keyframes paH{0%,45%{transform:translateX(-60px) skewX(-18deg)}70%,100%{transform:translateX(260px) skewX(-18deg)}}
.pa-ok{animation-name:paO}@keyframes paO{0%,48%{transform:scale(0)}56%{transform:scale(1.2)}62%,88%{transform:none}100%{transform:scale(0)}}`,
    },
    verificapdfa: {
      html: `${pg('', 'left:34px;top:24px;width:56px;height:76px')}<i class="vf-lens" style="left:40px;top:28px"></i>${[0, 1, 2].map(i => `<i class="vf-row" style="left:112px;top:${30 + i * 24}px;animation-delay:${(0.4 + i * 0.45).toFixed(2)}s"><i class="vf-b"></i><i class="vf-k">${CHK}</i></i>`).join('')}`,
      css: `.vf-lens{width:30px;height:30px;border-radius:50%;border:4px solid var(--hue);background:rgba(255,255,255,.35);animation-name:vfL}
.vf-lens::after{content:"";position:absolute;width:4px;height:13px;border-radius:2px;background:var(--hue);left:27px;top:24px;transform:rotate(-45deg)}
@keyframes vfL{0%{transform:none}30%{transform:translate(18px,12px)}60%{transform:translate(4px,36px)}85%{transform:translate(20px,24px)}100%{transform:none}}
.vf-row{width:84px;height:16px;animation-name:vfR}
.vf-b{left:22px;top:5px;width:58px;height:5px;border-radius:3px;background:color-mix(in srgb,var(--hue) 35%,#fff)}
.vf-k{left:0;top:0;width:16px;height:16px;border-radius:50%;background:#16A34A;display:grid;place-items:center}.vf-k svg{position:static;width:10px;height:10px}
@keyframes vfR{0%{opacity:0;transform:translateX(-8px)}12%,85%{opacity:1;transform:none}100%{opacity:0}}`,
    },
    modifica: {
      html: `<i class="ld-pg np" style="left:66px;top:16px;width:76px;height:96px"><i class="md-l" style="top:14px;width:52px"></i><i class="md-l" style="top:24px;width:40px"></i><i class="md-w" style="top:38px"></i><i class="md-l" style="top:52px;width:48px"></i><i class="md-l" style="top:62px;width:34px"></i></i><i class="md-pen" style="left:80px;top:20px">${PEN}</i>`,
      css: `.md-l{left:10px;height:3px;border-radius:2px;background:#D7D9DF}
.md-w{left:10px;width:50px;height:4px;border-radius:2px;background:var(--hue);transform-origin:left;animation-name:mdW}
@keyframes mdW{0%,10%{transform:scaleX(0)}60%,85%{transform:scaleX(1)}100%{transform:scaleX(1);opacity:0}}
.md-pen{line-height:0;animation-name:mdP;filter:drop-shadow(0 3px 4px rgba(0,0,0,.2))}
@keyframes mdP{0%,10%{transform:translate(-6px,8px)}20%{transform:translate(4px,6px)}30%{transform:translate(14px,9px)}40%{transform:translate(24px,6px)}50%{transform:translate(34px,9px)}60%{transform:translate(44px,6px)}75%,100%{transform:translate(60px,-6px);opacity:.0}}`,
    },
    moduli: {
      html: `<i class="ld-pg np" style="left:56px;top:12px;width:112px;height:102px">${[0, 1, 2].map(i => `<i class="mo-f" style="top:${12 + i * 26}px"><i class="mo-t" style="animation-delay:${(i * 0.5).toFixed(1)}s"></i></i>`).join('')}<i class="mo-box" style="left:10px;top:86px"><i class="mo-x">${CHK}</i></i><i class="md-l" style="left:28px;top:90px;width:40px"></i></i>`,
      css: `.mo-f{left:10px;right:10px;height:16px;border:1.5px solid color-mix(in srgb,var(--hue) 55%,#ccc);border-radius:4px;background:color-mix(in srgb,var(--hue) 6%,#fff)}
.mo-t{left:5px;top:5px;width:60%;height:4px;border-radius:2px;background:#2E3138;transform-origin:left;animation-name:moT;animation-timing-function:steps(8)}
@keyframes moT{0%,5%{transform:scaleX(0)}30%,88%{transform:scaleX(1)}100%{transform:scaleX(1);opacity:0}}
.mo-box{width:12px;height:12px;border:1.5px solid var(--hue);border-radius:3px}
.mo-x{inset:-1.5px;background:var(--hue);border-radius:3px;display:grid;place-items:center;animation-name:moX}.mo-x svg{position:static;width:9px;height:9px}
@keyframes moX{0%,72%{transform:scale(0)}80%,90%{transform:none}100%{transform:scale(0)}}
.md-l{height:3px;border-radius:2px;background:#D7D9DF}`,
    },
    oscura: {
      html: `<i class="ld-pg np" style="left:66px;top:14px;width:84px;height:98px">${[14, 26, 38, 50, 62, 74].map((y, i) => `<i class="os-l" style="top:${y}px;width:${[58, 46, 62, 40, 54, 36][i]}px"></i>`).join('')}${[
        [26, 40, 0.2],
        [50, 30, 0.7],
        [74, 26, 1.2],
      ]
        .map(
          ([y, w, d]) => `<i class="os-b" style="top:${y - 2}px;width:${w + 8}px;left:${[18, 30, 12][[26, 50, 74].indexOf(y)]}px;animation-delay:${d}s"></i>`,
        )
        .join('')}</i>`,
      css: `.os-l{left:10px;height:3px;border-radius:2px;background:#D7D9DF}
.os-b{height:8px;border-radius:2px;background:#111;transform-origin:left;animation-name:osB}
@keyframes osB{0%{transform:scaleX(0)}18%,85%{transform:scaleX(1)}100%{transform:scaleX(1);opacity:0}}`,
    },
    firme: {
      html: `${pg('', 'left:54px;top:16px;width:70px;height:94px')}<svg class="fi-sig" style="left:62px;top:72px" width="54" height="20" viewBox="0 0 54 20" fill="none" stroke="#1E3A8A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" d="M2 14c4-8 7-11 8-8s-3 11 2 9 5-9 8-8-1 8 3 7 4-6 7-6 3 4 6 4 4-3 8-4 4 0 6-1"/></svg><i class="fi-seal" style="left:132px;top:34px"><i class="fi-rib a"></i><i class="fi-rib b"></i><i class="fi-c">${CHK}</i></i>`,
      css: `.fi-sig path{stroke-dasharray:1;stroke-dashoffset:1;animation:fiS ${D}s infinite ease-in-out}
@keyframes fiS{0%,8%{stroke-dashoffset:1}50%,88%{stroke-dashoffset:0}100%{stroke-dashoffset:0;opacity:0}}
.fi-seal{width:42px;height:42px;animation-name:fiE}
.fi-c{inset:0;border-radius:50%;background:var(--hue);display:grid;place-items:center;box-shadow:0 0 0 3px #fff,0 6px 14px color-mix(in srgb,var(--hue) 40%,transparent)}.fi-c svg{position:static;width:20px;height:20px}
.fi-rib{width:10px;height:20px;background:color-mix(in srgb,var(--hue) 80%,#000);top:32px;clip-path:polygon(0 0,100% 0,100% 100%,50% 75%,0 100%)}.fi-rib.a{left:8px;transform:rotate(18deg)}.fi-rib.b{left:24px;transform:rotate(-18deg)}
@keyframes fiE{0%,50%{transform:scale(0) rotate(-40deg)}62%{transform:scale(1.15)}70%,90%{transform:none}100%{transform:scale(0)}}`,
    },
    xbrl: {
      html: `<i class="ld-chip xb-t" style="left:18px;top:28px;color:var(--hue)">&lt;xbrl&gt;</i><i class="ld-chip xb-t" style="left:26px;top:58px;color:var(--hue);animation-delay:.25s">&lt;ricavi&gt;</i><i class="ld-chip xb-t" style="left:18px;top:88px;color:var(--hue);animation-delay:.5s">&lt;utile&gt;</i><i class="xb-ch" style="left:112px;top:20px">${[46, 62, 38, 74].map((hh, i) => `<i class="xb-b" style="left:${12 + i * 22}px;height:${hh}px;animation-delay:${(0.5 + i * 0.15).toFixed(2)}s"></i>`).join('')}</i>`,
      css: `.xb-t{animation-name:xbT}@keyframes xbT{0%{opacity:0;transform:translateX(-10px)}10%,40%{opacity:1;transform:none}55%,100%{opacity:0;transform:translateX(40px)}}
.xb-ch{width:100px;height:86px;background:#fff;border-radius:8px;box-shadow:0 5px 14px rgba(20,20,30,.15)}
.xb-b{bottom:10px;width:14px;border-radius:3px 3px 0 0;background:var(--hue);transform-origin:bottom;animation-name:xbB}
@keyframes xbB{0%,10%{transform:scaleY(0)}35%,88%{transform:scaleY(1)}100%{transform:scaleY(0)}}`,
    },
    fatture: {
      html: `${['XML', 'P7M', 'ZIP'].map((t, i) => `<i class="ft-f" style="left:${24 + i * 30}px;top:8px;animation-delay:${(i * 0.2).toFixed(1)}s">${tag(t, ['#0B7285', '#0F766E', '#475467'][i], 'position:static')}</i>`).join('')}<i class="ld-pg np ft-inv" style="left:118px;top:24px;width:66px;height:86px"><i class="md-l" style="left:9px;top:12px;width:30px"></i><i class="md-l" style="left:9px;top:22px;width:44px"></i><i class="md-l" style="left:9px;top:32px;width:38px"></i><i class="ft-tot">1.220,00 €</i></i>`,
      css: `.ft-f{animation-name:ftF}@keyframes ftF{0%{transform:translate(0,0);opacity:0}10%{opacity:1}45%,100%{transform:translate(90px,60px) scale(.5);opacity:0}}
.ft-inv{animation-name:ftI}@keyframes ftI{0%,35%{transform:scale(.9);opacity:.35}50%,90%{transform:none;opacity:1}100%{opacity:.35}}
.md-l{height:3px;border-radius:2px;background:#D7D9DF}
.ft-tot{left:7px;right:7px;bottom:8px;font:800 8px/1 var(--font,system-ui);color:#fff;background:var(--hue);border-radius:4px;padding:4px 3px;text-align:center;animation-name:ftT}
@keyframes ftT{0%,48%{transform:scaleX(0)}60%,90%{transform:none}100%{transform:scaleX(0)}}`,
    },
    ricevute: {
      html: `<i class="rc-env" style="left:64px;top:52px"><i class="rc-rec ld-pg" style="left:14px;top:-4px;width:68px;height:56px"></i><i class="rc-front"></i><i class="rc-flap"></i></i>${ok('rc-ok', 'left:166px;top:20px')}`,
      css: `.rc-env{width:96px;height:58px}
.rc-front{inset:0;border-radius:6px;background:color-mix(in srgb,var(--hue) 75%,#fff);clip-path:polygon(0 0,50% 55%,100% 0,100% 100%,0 100%);box-shadow:0 6px 14px rgba(20,20,30,.15)}
.rc-flap{left:0;right:0;top:0;height:34px;background:var(--hue);clip-path:polygon(0 0,100% 0,50% 100%);transform-origin:top;animation-name:rcF}
@keyframes rcF{0%,10%{transform:none}30%,80%{transform:scaleY(-1)}95%,100%{transform:none}}
.rc-rec{animation-name:rcR}@keyframes rcR{0%,25%{transform:translateY(10px)}50%,80%{transform:translateY(-46px)}95%,100%{transform:translateY(10px)}}
.rc-ok{animation-name:paO}@keyframes paO{0%,48%{transform:scale(0)}56%{transform:scale(1.2)}62%,82%{transform:none}92%,100%{transform:scale(0)}}`,
    },
    immagini: {
      html: `<i class="ld-pg np im-pg" style="left:84px;top:26px;width:58px;height:78px"></i>${[0, 1, 2].map(i => `<i class="im-ph" style="left:${88}px;top:${30}px;animation-delay:${(i * 0.35).toFixed(2)}s;background:${['#F59E0B', '#22C55E', '#3B82F6'][i]}"><i class="im-m"></i><i class="im-s"></i></i>`).join('')}`,
      css: `.im-pg::before{display:none}
.im-ph{width:50px;height:38px;border-radius:4px;overflow:hidden;box-shadow:0 4px 10px rgba(0,0,0,.18);border:2px solid #fff;animation-name:imP}
.im-m{left:-6px;bottom:-10px;width:40px;height:30px;background:rgba(255,255,255,.55);transform:rotate(45deg)}
.im-s{right:6px;top:5px;width:9px;height:9px;border-radius:50%;background:#fff}
@keyframes imP{0%{transform:translate(-80px,-40px) rotate(-20deg);opacity:0}12%{opacity:1}30%,80%{transform:translate(0,0) rotate(0);opacity:1}95%,100%{transform:translate(0,0);opacity:0}}`,
    },
    immaginipdf: {
      html: `${pg('ip-src', 'left:34px;top:30px')}${[0, 1, 2].map(i => `<i class="im-ph ip-ph" style="left:44px;top:42px;animation-delay:${(i * 0.3).toFixed(1)}s;background:${['#F59E0B', '#22C55E', '#3B82F6'][i]};--tx:${100 + i * 26}px;--ty:${-22 + i * 22}px"><i class="im-m"></i><i class="im-s"></i></i>`).join('')}`,
      css: `.im-ph{width:42px;height:32px;border-radius:4px;overflow:hidden;box-shadow:0 4px 10px rgba(0,0,0,.18);border:2px solid #fff}
.im-m{left:-6px;bottom:-10px;width:36px;height:26px;background:rgba(255,255,255,.55);transform:rotate(45deg)}.im-s{right:5px;top:4px;width:8px;height:8px;border-radius:50%;background:#fff}
.ip-ph{animation-name:ipP}@keyframes ipP{0%,10%{transform:none;opacity:0}20%{opacity:1}50%,85%{transform:translate(var(--tx),var(--ty)) rotate(6deg);opacity:1}100%{transform:translate(var(--tx),var(--ty));opacity:0}}`,
    },
    impagina: {
      html: `<i class="ld-pg np ia-sheet" style="left:52px;top:30px;width:120px;height:80px"></i>${pg('ia-a', 'left:20px;top:8px;width:34px;height:46px')}${pg('ia-b', 'left:170px;top:8px;width:34px;height:46px')}`,
      css: `.ia-sheet::before{display:none}.ia-sheet::after{display:none}
.ia-a{animation-name:iaA}.ia-b{animation-name:iaB}
@keyframes iaA{0%{transform:translate(0,0) rotate(-10deg)}35%,85%{transform:translate(52px,40px)}100%{transform:translate(0,0) rotate(-10deg)}}
@keyframes iaB{0%,15%{transform:translate(0,0) rotate(10deg)}50%,85%{transform:translate(-56px,40px)}100%{transform:translate(0,0) rotate(10deg)}}`,
    },
    proteggi: {
      html: `<i class="pr-lock" style="left:88px;top:22px"><i class="pr-sh"></i><i class="pr-body"><i class="pr-key"></i></i></i><i class="ld-chip pr-aes" style="left:150px;top:88px">AES 256</i>`,
      css: `.pr-lock{width:48px;height:76px}
.pr-sh{left:9px;top:0;width:30px;height:36px;border:6px solid color-mix(in srgb,var(--hue) 85%,#000);border-bottom:0;border-radius:15px 15px 0 0;animation-name:prS}
@keyframes prS{0%,15%{transform:translateY(-12px)}40%,85%{transform:none}100%{transform:translateY(-12px)}}
.pr-body{left:0;top:30px;width:48px;height:40px;border-radius:9px;background:var(--hue);box-shadow:0 6px 14px color-mix(in srgb,var(--hue) 40%,transparent)}
.pr-key{left:20px;top:11px;width:8px;height:14px;border-radius:4px;background:rgba(255,255,255,.85);animation-name:prK}
@keyframes prK{0%,40%{opacity:.4}48%{opacity:1;transform:scale(1.3)}56%,100%{opacity:.85;transform:none}}
.pr-aes{animation-name:prA}@keyframes prA{0%,42%{opacity:0;transform:scale(.7)}52%,88%{opacity:1;transform:none}100%{opacity:0}}`,
    },
    migliora: {
      html: `<i class="mg-ph" style="left:74px;top:24px"><i class="mg-txt"></i><i class="mg-dark"></i></i>${[16, 12, 18].map((z, i) => `<i class="mg-sp" style="left:${[66, 150, 140][i]}px;top:${[18, 30, 92][i]}px;animation-delay:${(0.6 + i * 0.2).toFixed(1)}s">${STAR(z)}</i>`).join('')}`,
      css: `.mg-ph{width:72px;height:80px;background:#fff;border-radius:4px;box-shadow:0 5px 14px rgba(20,20,30,.18);animation-name:mgP;overflow:hidden}
@keyframes mgP{0%,15%{transform:rotate(-14deg) skewX(6deg) scale(.92)}45%,85%{transform:none}100%{transform:rotate(-14deg) skewX(6deg) scale(.92)}}
.mg-txt{left:9px;right:12px;top:12px;bottom:10px;background:repeating-linear-gradient(#3A3D46 0 2.5px,transparent 2.5px 7px)}
.mg-dark{inset:0;background:linear-gradient(135deg,rgba(80,70,50,.55),rgba(30,30,30,.25));animation-name:mgD}
@keyframes mgD{0%,25%{opacity:1}50%,85%{opacity:0}100%{opacity:1}}
.mg-sp{color:var(--hue);font-size:16px;line-height:1;animation-name:mgS}
@keyframes mgS{0%,40%{transform:scale(0) rotate(0)}55%{transform:scale(1.3) rotate(90deg)}70%,100%{transform:scale(0) rotate(180deg)}}`,
    },
    confronta: {
      html: `${['l', 'r'].map((s, i) => `<i class="ld-pg np" style="left:${42 + i * 84}px;top:20px;width:58px;height:86px">${[12, 22, 32, 42, 52, 62, 72].map((y, k) => `<i class="md-l" style="left:8px;top:${y}px;width:${[40, 34, 42, 30, 38, 26, 36][k]}px"></i>`).join('')}<i class="cf-h ${s}" style="top:29px"></i><i class="cf-h ${s} d2" style="top:59px"></i></i>`).join('')}<i class="cf-sw" style="left:102px;top:52px">${SWAP}</i>`,
      css: `.md-l{height:3px;border-radius:2px;background:#D7D9DF}
.cf-h{left:5px;right:5px;height:9px;border-radius:3px;background:color-mix(in srgb,var(--hue) 35%,transparent);transform-origin:left;animation-name:cfH}.cf-h.r{background:color-mix(in srgb,#16A34A 35%,transparent)}.cf-h.d2{animation-delay:.6s}
@keyframes cfH{0%,15%{transform:scaleX(0)}35%,85%{transform:scaleX(1)}100%{transform:scaleX(0)}}
.cf-sw{font:800 18px/1 var(--font,system-ui);color:var(--hue);animation-name:cfS}@keyframes cfS{0%,100%{transform:translateX(-3px)}50%{transform:translateX(3px)}}`,
    },
    assistente: {
      html: `<i class="as-w" style="left:26px;top:30px">${STAR(34)}</i>${[0, 1, 2].map(i => `<i class="as-r" style="left:78px;top:${24 + i * 28}px;animation-delay:${(0.3 + i * 0.5).toFixed(1)}s"><i class="vf-k">${CHK}</i><i class="vf-b"></i></i>`).join('')}`,
      css: `.as-w{font-size:30px;color:var(--hue);line-height:1;animation-name:asW}@keyframes asW{0%,100%{transform:rotate(-12deg) scale(.9)}50%{transform:rotate(14deg) scale(1.1)}}
.as-r{width:120px;height:18px;background:#fff;border-radius:9px;box-shadow:0 3px 8px rgba(20,20,30,.12);animation-name:asR}
.as-r .vf-k{left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#16A34A;display:grid;place-items:center}.as-r .vf-k svg{position:static;width:9px;height:9px}
.as-r .vf-b{left:24px;top:7px;width:80px;height:4px;border-radius:2px;background:color-mix(in srgb,var(--hue) 40%,#ddd)}
@keyframes asR{0%{opacity:0;transform:translateX(-14px)}12%,85%{opacity:1;transform:none}100%{opacity:0}}`,
    },
    analisi: {
      html: `<i class="xb-ch" style="left:40px;top:18px;width:144px;height:90px">${[30, 44, 38, 58, 70].map((hh, i) => `<i class="xb-b" style="left:${14 + i * 25}px;height:${hh}px;animation-delay:${(i * 0.15).toFixed(2)}s"></i>`).join('')}<svg class="an-ln" style="left:10px;top:8px" width="124" height="60" viewBox="0 0 124 60" fill="none" stroke="#E5484D" stroke-width="2.4" stroke-linecap="round"><path pathLength="1" d="M4 48 L30 36 L56 40 L82 22 L108 8"/></svg></i>`,
      css: `.xb-ch{background:#fff;border-radius:8px;box-shadow:0 5px 14px rgba(20,20,30,.15)}
.xb-b{bottom:10px;width:14px;border-radius:3px 3px 0 0;background:var(--hue);transform-origin:bottom;animation-name:xbB}
@keyframes xbB{0%,10%{transform:scaleY(0)}35%,88%{transform:scaleY(1)}100%{transform:scaleY(0)}}
.an-ln path{stroke-dasharray:1;stroke-dashoffset:1;animation:anL ${D}s infinite ease-in-out}@keyframes anL{0%,35%{stroke-dashoffset:1}65%,88%{stroke-dashoffset:0}100%{stroke-dashoffset:0;opacity:0}}`,
    },
    estrai: {
      html: `${pg('', 'left:24px;top:22px;width:58px;height:80px')}<i class="vf-lens" style="left:34px;top:34px"></i>${['€ 1.220,00', 'IT60 X054…', '12/03/2026'].map((t, i) => `<i class="ld-chip es-c" style="left:108px;top:${26 + i * 28}px;animation-delay:${(0.3 + i * 0.35).toFixed(2)}s">${t}</i>`).join('')}`,
      css: `.vf-lens{width:28px;height:28px;border-radius:50%;border:4px solid var(--hue);background:rgba(255,255,255,.35);animation-name:esL}
.vf-lens::after{content:"";position:absolute;width:4px;height:12px;border-radius:2px;background:var(--hue);left:25px;top:22px;transform:rotate(-45deg)}
@keyframes esL{0%{transform:none}33%{transform:translate(10px,20px)}66%{transform:translate(2px,36px)}100%{transform:none}}
.es-c{animation-name:esC;border-left:3px solid var(--hue)}@keyframes esC{0%{opacity:0;transform:translateX(-40px) scale(.7)}15%,85%{opacity:1;transform:none}100%{opacity:0}}`,
    },
    // pagine e lavori senza uno strumento (ricette, progetti, cloud): un nastro di passaggi
    lavoro: {
      html: `<i class="lv-belt" style="left:20px;top:84px"></i>${[0, 1, 2].map(i => pg('lv-p', `left:-50px;top:30px;width:38px;height:50px;animation-delay:${((i * D) / 3).toFixed(2)}s`)).join('')}<i class="lv-st" style="left:98px;top:16px">${STAR(24)}</i>`,
      css: `.lv-belt{width:184px;height:6px;border-radius:3px;background:repeating-linear-gradient(90deg,color-mix(in srgb,var(--hue) 60%,#fff) 0 8px,color-mix(in srgb,var(--hue) 30%,#fff) 8px 16px)}
.lv-p{animation-name:lvP;animation-timing-function:linear}
@keyframes lvP{0%{transform:translateX(0)}100%{transform:translateX(320px)}}
.lv-st{font-size:22px;color:var(--hue);line-height:1;animation-name:asW}@keyframes asW{0%,100%{transform:rotate(-12deg) scale(.9)}50%{transform:rotate(14deg) scale(1.1)}}`,
    },
  };
  // strumenti che condividono una scena
  const ALIAS = { pdfaverifica: 'verificapdfa' };
  // regole della scena dentro .ld-<id> e animazioni con nomi propri (due scene possono usare lo stesso nome)
  function scope(css, id) {
    css = css
      .replace(/@keyframes\s+([\w-]+)/g, (m, n) => `@keyframes ${n}_${id}`)
      .replace(/animation-name:\s*([\w-]+)/g, (m, n) => `animation-name:${n}_${id}`)
      .replace(/animation:\s*([A-Za-z][\w-]*)\s/g, (m, n) => `animation:${n}_${id} `);
    let out = '',
      i = 0,
      depth = 0,
      sel = '';
    while (i < css.length) {
      const c = css[i];
      if (depth === 0 && c === '{') {
        const s2 = sel.trim();
        sel = '';
        if (s2.startsWith('@')) {
          let d = 1,
            j = i + 1;
          while (j < css.length && d) {
            if (css[j] === '{') d++;
            else if (css[j] === '}') d--;
            j++;
          }
          out += s2 + css.slice(i, j) + '\n';
          i = j;
          continue;
        }
        out +=
          s2
            .split(',')
            .map(x => `.ld-${id} ${x.trim()}`)
            .join(',') + '{';
        depth = 1;
        i++;
        continue;
      }
      if (depth > 0) {
        out += c;
        if (c === '{') depth++;
        else if (c === '}') {
          depth--;
          if (!depth) out += '\n';
        }
        i++;
        continue;
      }
      sel += c;
      i++;
    }
    return out;
  }
  let injected = new Set();
  function inject(id) {
    if (!injected.size) document.head.append(h('style', { id: 'ld-css' }, inLegacy(BASE)));
    if (injected.has(id)) return;
    injected.add(id);
    // ogni scena con le classi dentro .ld-<id> per non pestarsi i piedi
    document.head.append(h('style', { 'data-ld': id }, inLegacy(scope(S[id].css, id))));
  }
  function el(id) {
    id = ALIAS[id] || id;
    const key = S[id] ? id : 'lavoro';
    inject(key);
    const hue = (TOOLS[id] && TOOLS[id].hue) || (typeof PAGES !== 'undefined' && PAGES[id] && PAGES[id].hue) || 'var(--accent)';
    const box = h('div', { class: `ld ld-${key}`, style: { '--hue': hue }, 'aria-hidden': 'true' });
    box.innerHTML = S[key].html;
    return box;
  }
  return { el, ids: () => Object.keys(S) };
})();
