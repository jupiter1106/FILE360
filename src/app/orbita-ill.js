import { aggiungiStile } from './fondamenta.js';
import STILE_DEL_MODULO from '../stile/moduli/app-orbita-ill.css';
aggiungiStile(STILE_DEL_MODULO, 'app-orbita-ill');
/* ---------- Home «Orbita»: le illustrazioni dei servizi ----------
   Ognuna è disegnata per il suo servizio, con contenuti veri (dati di esempio inventati). Classi con il prefisso «o-»
   (stili in ds.css, sotto «.orb-il»). Entrano nella pagina solo quando il riquadro si avvicina allo schermo. */
/* Una scena si muove solo quando si vede e non si sta scorrendo. Una scena che si muove fuori dallo schermo (dentro
   content-visibility, che non la disegna) non va sulla scheda grafica e costringe Chrome a ricalcolare a ogni fotogramma
   tutte le animazioni della pagina; farle partire mentre si scorre ricalcolava ogni loro pezzo a ogni fotogramma. Classe
   o-fuori (pausa, regola in ds.css) e non in-vista: chi la riceve fa ricalcolare la sua scena, e solo quella. Una scena
   che entra mentre si scorre parte quando ci si ferma (250 ms senza scorrere). */
let ultimo = 0,
  attesa = 0,
  occhio = null,
  pausa = false; // nessuno tocca niente da un po' (quiete.js)
const viste = new Set();
const parti = () => {
  attesa = 0;
  if (performance.now() - ultimo < 240) return void (attesa = setTimeout(parti, 250));
  if (!pausa) viste.forEach(el => el.closest('.riposo') || el.classList.remove('o-fuori'));
};
export function scenePausa(si) {
  pausa = si;
  if (si) viste.forEach(el => el.closest('.riposo') || el.classList.add('o-fuori'));
  else parti();
}
// ferma=true quando la scena si riempie: content-visibility la disegna prima che l'osservatore dica che si vede
export function seguiScena(el, ferma) {
  if (!('IntersectionObserver' in window)) return;
  if (!occhio) {
    addEventListener('scroll', () => (ultimo = performance.now()), { passive: true, capture: true });
    occhio = new IntersectionObserver(
      es =>
        es.forEach(e => {
          const s = e.target;
          // la home va da parte (strumento aperto): le scene restano come sono, cambiarle adesso rifaceva lo stile di
          // tutte mentre lo strumento si costruisce; al ritorno l'osservatore riferisce di nuovo
          if (s.closest('.riposo')) return;
          if (!e.isIntersecting) {
            viste.delete(s);
            s.classList.add('o-fuori');
            return;
          }
          viste.add(s);
          // già in moto: è una scena che si vedeva quando la home è andata da parte, e al ritorno lo scorrimento rimesso a
          // posto dal browser la fermava e la faceva ripartire (due ricalcoli di tutta la scena)
          if (!s.classList.contains('o-fuori')) return;
          if (!pausa && performance.now() - ultimo >= 240) return s.classList.remove('o-fuori');
          s.classList.add('o-fuori');
          attesa = attesa || setTimeout(parti, 250);
        }),
      { rootMargin: '40px 0px' },
    );
  }
  if (ferma) el.classList.add('o-fuori');
  occhio.observe(el);
}
export const ORBITA_ILL = {
  net_pc:
    `<div class="o-ic" data-b="10,4,262,122"><i class="o-pcd" style="left:10px;top:30px"></i><div class="o-flow" ` +
    `style="left:94px;top:52px;width:72px"><i style="--d:0s"></i><i style="--d:.6s"></i><i style="--d:1.2s"></i></div><i ` +
    `class="o-pcd" style="left:174px;top:30px"></i><span class="o-mo" style="left:14px;top:4px">Reception</span><span ` +
    `class="o-mo" style="left:180px;top:4px">Studio 2</span><span class="o-ch o-ok o-a o-pp" ` +
    `style="left:52px;top:98px;--d:1s">✓ 3 file consegnati, identici</span></div>`,
  comprimi:
    `<div class="o-ic" data-b="3,14,252,130"><div ` +
    `style="left:8px;right:8px;top:16px;display:flex;justify-content:space-between;align-items:baseline"><span ` +
    `style="font:700 15px/20px 'Instrument Sans';color:var(--txt2);text-decoration:line-through">14,2 MB</span><span ` +
    `class="o-a o-up" style="--d:.9s;font:800 22px/24px 'Unbounded';letter-spacing:-.03em;color:oklch(.5 .14 160)">1,9 ` +
    `MB</span></div><div ` +
    `style="left:8px;right:8px;top:50px;height:14px;border-radius:999px;overflow:hidden;background:oklch(.95 .01 295)"><div ` +
    `class="o-shrink"></div></div><div style="left:8px;right:8px;top:80px;display:flex;gap:6px;flex-wrap:wrap"><span ` +
    `class="o-ch o-ok o-a o-pp" style="--d:1.1s">✓ entra nella PEC</span><span class="o-mo o-a o-up" ` +
    `style="--d:1.3s;align-self:center">testo selezionabile</span></div></div>`,
  word:
    `<div class="o-ic" data-b="0,-9,263,122"><div class="o-pa o-a o-fo" style="left:4px;top:18px;width:74px;height:96px;padding:12px ` +
    `10px"><i class="o-ln o-d" style="width:60%"></i><i class="o-ln"></i><i class="o-ln" style="width:88%"></i><i ` +
    `class="o-ln" style="width:94%"></i><i class="o-ln" style="width:70%"></i></div><span class="o-fb o-pdf" ` +
    `style="left:0;top:10px">PDF</span><div class="o-flow" style="left:86px;top:64px;width:44px"><i style="--d:0s"></i><i ` +
    `style="--d:.6s"></i><i style="--d:1.2s"></i></div><div class="o-pa o-a o-pp" ` +
    `style="left:138px;top:4px;width:120px;height:114px;padding:11px 11px;--d:.3s"><b style="display:block;font:700 10px/13px ` +
    `'Unbounded';color:oklch(.42 .16 258);margin-bottom:6px">Relazione tecnica</b><span class="o-a o-up" ` +
    `style="--d:.6s;display:flex;gap:5px;align-items:center;margin-bottom:5px"><i ` +
    `style="width:4px;height:4px;border-radius:50%;background:var(--txt)"></i><i class="o-ln" ` +
    `style="flex:1;margin:0"></i></span><span class="o-a o-up" ` +
    `style="--d:.75s;display:flex;gap:5px;align-items:center;margin-bottom:5px"><i ` +
    `style="width:4px;height:4px;border-radius:50%;background:var(--txt)"></i><i class="o-ln" ` +
    `style="width:70%;margin:0"></i></span><b class="o-a o-up" style="--d:.9s;display:block;font:700 10px/12px 'Instrument ` +
    `Sans';margin:6px 0 4px">1. Stato lavori<span class="o-car"></span></b><span class="o-a o-up" ` +
    `style="--d:1.05s;display:grid;grid-template-columns:repeat(3,1fr);gap:2px"><i style="height:9px;background:oklch(.9 .05 ` +
    `258);border-radius:2px"></i><i style="height:9px;background:oklch(.9 .05 258);border-radius:2px"></i><i ` +
    `style="height:9px;background:oklch(.9 .05 258);border-radius:2px"></i><i style="height:9px;background:oklch(.95 .01 ` +
    `290);border-radius:2px"></i><i style="height:9px;background:oklch(.95 .01 290);border-radius:2px"></i><i ` +
    `style="height:9px;background:oklch(.95 .01 290);border-radius:2px"></i></span></div><span class="o-fb o-w o-a o-pp" ` +
    `style="left:244px;top:-8px;--d:.55s">W</span></div>`,
  excel:
    `<div class="o-ic" data-b="0,2,258,117"><div class="o-pa o-a o-fo" style="left:2px;top:30px;width:56px;height:70px;padding:9px ` +
    `7px"><i class="o-ln o-d" style="width:70%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i></div><span ` +
    `class="o-fb o-pdf" style="left:0;top:22px">PDF</span><span style="left:66px;top:52px;font:800 15px/1 'Instrument ` +
    `Sans';color:oklch(.47 .13 155)">→</span><div class="o-cellg" ` +
    `style="left:84px;top:2px;width:174px;grid-template-columns:.9fr 1.3fr 1fr"><span class="o-h">Data</span><span ` +
    `class="o-h">Voce</span><span class="o-h" style="justify-content:flex-end">Importo</span><span class="o-a o-up" ` +
    `style="--d:.5s">03/02</span><span class="o-a o-up" style="--d:.55s;justify-content:flex-start">Affitto</span><span ` +
    `class="o-a o-up" style="--d:.6s">1.200,00</span><span class="o-a o-up" style="--d:.7s">05/02</span><span class="o-a ` +
    `o-up" style="--d:.75s;justify-content:flex-start">Utenze</span><span class="o-a o-up" style="--d:.8s">184,30</span><span ` +
    `class="o-a o-up" style="--d:.9s">11/02</span><span class="o-a o-up" ` +
    `style="--d:.95s;justify-content:flex-start">Fornitore</span><span class="o-a o-up" style="--d:1s">2.418,90</span><span ` +
    `class="o-a o-up" style="--d:1.1s;background:oklch(.88 .07 155)">Totale</span><span class="o-a o-up" ` +
    `style="--d:1.15s;background:oklch(.88 .07 155)"></span><span class="o-a o-up" style="--d:1.2s;background:oklch(.88 .07 ` +
    `155);font-weight:700">3.803,20</span></div><span class="o-fb o-x o-a o-pp" ` +
    `style="left:62px;top:80px;--d:1.3s">X</span></div>`,
  pdfppt:
    `<div class="o-ic" data-b="0,-1,288,129"><div class="o-pa" style="left:2px;top:16px;width:60px;height:78px;padding:9px 7px"><i ` +
    `class="o-ln o-d" style="width:70%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" ` +
    `style="width:60%"></i></div><span class="o-fb o-pdf" style="left:0;top:8px">PDF</span><div class="o-pa o-a o-fly" ` +
    `style="left:92px;top:6px;width:164px;height:96px;padding:10px;--fx:-60px;--fy:10px;--fo:0;--d:.2s;--fr:-4deg"><i ` +
    `style="display:block;height:12px;width:64%;border-radius:3px;background:oklch(.65 .17 45);margin-bottom:8px"></i><span ` +
    `style="display:block;border:1.5px dashed oklch(.65 .17 45);border-radius:4px;padding:4px 6px;font:600 10px/13px ` +
    `'Instrument Sans';color:var(--txt)"><span class="o-tw" style="--w:96px;--n:14;--d:.9s">Risultati 2026</span><span ` +
    `class="o-car" style="background:oklch(.65 .17 45)"></span></span><span ` +
    `style="display:flex;gap:6px;margin-top:8px;align-items:flex-end;height:22px"><i class="o-a o-gy" ` +
    `style="--d:1s;width:12px;height:12px;background:oklch(.8 .1 45);border-radius:2px"></i><i class="o-a o-gy" ` +
    `style="--d:1.1s;width:12px;height:18px;background:oklch(.75 .13 45);border-radius:2px"></i><i class="o-a o-gy" ` +
    `style="--d:1.2s;width:12px;height:22px;background:oklch(.65 .17 45);border-radius:2px"></i></span></div><span ` +
    `class="o-fb o-p o-a o-pp" style="left:240px;top:0;--d:.5s">P</span><span class="o-mo o-a o-up" ` +
    `style="left:96px;top:108px;--d:1.3s">testo modificabile, non immagini</span></div>`,
  pdftesto:
    `<div class="o-ic" data-b="0,4,260,118"><div class="o-pa" style="left:2px;top:12px;width:66px;height:90px;padding:10px 8px"><i ` +
    `class="o-ln o-d" style="width:70%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" style="width:86%"></i><i ` +
    `class="o-ln"></i><i class="o-ln" style="width:60%"></i></div><span class="o-fb o-pdf" ` +
    `style="left:0;top:4px">PDF</span><div style="left:86px;top:10px;width:172px;font:600 10px/17px 'IBM Plex ` +
    `Mono',monospace;color:var(--txt)"><div class="o-tw" style="--w:160px;--n:24;--d:.2s">Art. 1 – Oggetto</div><div ` +
    `class="o-tw" style="--w:170px;--n:26;--d:.5s;color:var(--txt2)">Il locatore concede in</div><div class="o-tw" ` +
    `style="--w:170px;--n:26;--d:.8s;color:var(--txt2)">locazione l’immobile sito</div><div class="o-tw" ` +
    `style="--w:120px;--n:18;--d:1.1s;color:var(--txt2)">in via Roma 4…<span class="o-car"></span></div></div><div ` +
    `style="left:86px;right:0;top:94px;display:flex;gap:6px;align-items:center"><span class="o-ch o-a o-pp" ` +
    `style="--d:1.3s">.txt</span><span class="o-ch o-a o-pp" style="--d:1.4s">&lt;/&gt; .html</span></div></div>`,
  ocr:
    `<div class="o-ic" data-b="16,4,238,118"><div class="o-pa" style="left:20px;top:4px;width:112px;height:114px;padding:14px ` +
    `12px;background:oklch(.94 .025 80);border-color:oklch(.86 .03 80);overflow:hidden"><span class="o-gt" ` +
    `style="display:block;font-size:10px;line-height:17px;color:oklch(.35 .03 70)">Il <span class="o-ev" ` +
    `style="--d:1s">canone</span> annuo è di euro 14.400, da versare entro il 5 di ogni mese. Il <span class="o-ev" ` +
    `style="--d:1.2s">canone</span> è aggiornato…</span></div><i class="o-a o-scan" ` +
    `style="left:16px;top:4px;width:120px;height:3px;border-radius:2px;background:var(--c);box-shadow:0 0 14px var(--c),0 ` +
    `-18px 22px -8px color-mix(in oklch,var(--c) 45%,transparent);--sy:110px"></i><span class="o-ch o-a o-pp" ` +
    `style="left:148px;top:26px;--d:1s">⌕ canone</span><span class="o-ch o-ok o-a o-pp" ` +
    `style="left:148px;top:54px;--d:1.25s">3 trovati</span><span class="o-mo o-a o-up" ` +
    `style="left:148px;top:86px;--d:1.4s">testo copiabile</span></div>`,
  pdfa:
    `<div class="o-ic" data-b="24,6,273,131"><div class="o-pa" style="left:24px;top:6px;width:84px;height:110px;padding:12px 10px"><i ` +
    `class="o-ln o-d" style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" style="width:80%"></i><i ` +
    `class="o-ln"></i><i class="o-ln" style="width:56%"></i></div><div class="o-stamp o-a o-stp" ` +
    `style="left:56px;top:46px;--d:.2s;border-radius:50%;width:66px;height:66px;display:grid;place-items:center;padding:0;box-sizing:border-box">PDF/A<br>2b</div><i ` +
    `class="o-ring o-a o-ping" style="left:52px;top:42px;width:74px;height:74px;--d:.2s"></i><span class="o-ch o-ok o-a o-up" ` +
    `style="left:140px;top:16px;--d:.9s">✓ font incorporati</span><span class="o-ch o-ok o-a o-up" ` +
    `style="left:140px;top:44px;--d:1.05s">✓ colori definiti</span><span class="o-ch o-ok o-a o-up" ` +
    `style="left:140px;top:72px;--d:1.2s">✓ niente immagini</span></div>`,
  migliora:
    `<div class="o-ic" data-b="65,-3,248,123"><div class="o-pa o-a o-st" style="left:74px;top:6px;width:96px;height:110px;padding:14px ` +
    `12px;background:#fff"><i class="o-ln o-d" style="width:60%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" ` +
    `style="width:84%"></i><i class="o-ln"></i><i class="o-ln" style="width:50%"></i><span class="o-hw" ` +
    `style="display:block;margin-top:6px;font-size:15px">M. Rossi</span></div><i class="o-a o-pp" ` +
    `style="left:66px;top:-2px;width:14px;height:14px;border-left:3px solid var(--c);border-top:3px solid ` +
    `var(--c);--d:.9s"></i><i class="o-a o-pp" style="left:164px;top:-2px;width:14px;height:14px;border-right:3px solid ` +
    `var(--c);border-top:3px solid var(--c);--d:1s"></i><i class="o-a o-pp" ` +
    `style="left:164px;top:108px;width:14px;height:14px;border-right:3px solid var(--c);border-bottom:3px solid ` +
    `var(--c);--d:1.1s"></i><i class="o-a o-pp" style="left:66px;top:108px;width:14px;height:14px;border-left:3px solid ` +
    `var(--c);border-bottom:3px solid var(--c);--d:1.2s"></i><span class="o-ch o-a o-pp" ` +
    `style="left:188px;top:34px;--d:1.2s">dritta</span><span class="o-ch o-a o-pp" ` +
    `style="left:188px;top:62px;--d:1.35s">nitida</span></div>`,
  immagini:
    `<div class="o-ic" data-b="0,4,254,124"><div class="o-photo o-a o-fly" ` +
    `style="left:95px;top:22px;width:62px;height:80px;--fx:-86px;--fy:-12px;--fr:-14deg;--fo:1"></div><div class="o-photo ` +
    `o-a o-fly" style="left:99px;top:18px;width:62px;height:80px;--fx:0px;--fy:18px;--fr:9deg;--fo:1;--d:.15s"></div><div ` +
    `class="o-photo o-a o-fly" ` +
    `style="left:103px;top:14px;width:62px;height:80px;--fx:86px;--fy:-6px;--fr:-5deg;--fo:1;--d:.3s"></div><span ` +
    `class="o-fb o-pdf o-a o-pp" style="left:147px;top:6px;--d:.8s">PDF</span><span class="o-mo o-a o-up" ` +
    `style="left:70px;top:104px;--d:.95s">3 pagine · in ordine</span></div>`,
  immaginipdf:
    `<div class="o-ic" data-b="4,1,276,125"><div class="o-pa" style="left:8px;top:16px;width:74px;height:96px;padding:12px ` +
    `10px;z-index:2"><i class="o-ln o-d" style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" ` +
    `style="width:70%"></i></div><span class="o-fb o-pdf" style="left:4px;top:8px;z-index:3">PDF</span><div class="o-photo ` +
    `o-a o-go" style="left:16px;top:26px;width:52px;height:66px;--fx:98px;--fy:-22px;--fr:-8deg"></div><div class="o-photo ` +
    `o-a o-go" style="left:16px;top:26px;width:52px;height:66px;--fx:150px;--fy:8px;--fr:5deg;--d:.12s"></div><div ` +
    `class="o-photo o-a o-go" ` +
    `style="left:16px;top:26px;width:52px;height:66px;--fx:202px;--fy:-12px;--fr:11deg;--d:.24s"></div><span class="o-mo o-a ` +
    `o-up" style="left:120px;top:104px;--d:.9s">JPG · PNG · 600 dpi</span></div>`,
  officepdf:
    `<div class="o-ic" data-b="3,1,263,118"><div class="o-pa o-a o-go" ` +
    `style="left:6px;top:6px;width:52px;height:66px;--fx:16px;--fy:4px;--fo:.4"><span class="o-fb o-w" ` +
    `style="left:-4px;top:-6px;position:absolute">W</span></div><div class="o-pa o-a o-go" ` +
    `style="left:44px;top:46px;width:52px;height:66px;--fx:12px;--fy:-3px;--fo:.4;--d:.12s;background:repeating-linear-gradient(90deg,oklch(.9 ` +
    `.04 155) 0 1px,transparent 1px 10px),repeating-linear-gradient(oklch(.9 .04 155) 0 1px,transparent 1px 9px),#fff"><span ` +
    `class="o-fb o-x" style="left:-4px;top:-6px;position:absolute">X</span></div><div class="o-pa o-a o-go" ` +
    `style="left:86px;top:14px;width:66px;height:46px;--fx:8px;--fy:3px;--fo:.4;--d:.24s"><span class="o-fb o-p" ` +
    `style="left:-4px;top:-6px;position:absolute">P</span></div><div class="o-pa o-a o-pp" ` +
    `style="left:164px;top:10px;width:84px;height:104px;padding:12px 10px;--d:.6s"><i class="o-ln o-d" ` +
    `style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" style="width:76%"></i><i ` +
    `class="o-ln"></i></div><span class="o-fb o-pdf o-a o-pp" style="left:232px;top:2px;--d:.8s">PDF</span></div>`,
  vettoriale:
    `<div class="o-ic" data-b="10,20,259,106"><div class="o-stamp" ` +
    `style="left:10px;top:30px;width:66px;height:66px;border-radius:50%;display:grid;place-items:center;padding:0;box-sizing:border-box;filter:blur(1.8px);opacity:.85;--c:oklch(.48 ` +
    `.13 258)">STUDIO<br>ROSSI</div><span style="left:92px;top:54px;font:800 15px/1 'Instrument ` +
    `Sans';color:var(--c)">→</span><div class="o-stamp o-a o-pp" ` +
    `style="left:120px;top:24px;width:78px;height:78px;border-radius:50%;display:grid;place-items:center;padding:0;box-sizing:border-box;--c:oklch(.48 ` +
    `.13 258);--d:.2s">STUDIO<br>ROSSI</div><i class="o-a o-pp" ` +
    `style="left:116px;top:20px;width:8px;height:8px;background:#fff;border:2px solid var(--c);--d:.7s"></i><i class="o-a ` +
    `o-pp" style="left:194px;top:20px;width:8px;height:8px;background:#fff;border:2px solid var(--c);--d:.8s"></i><i ` +
    `class="o-a o-pp" style="left:194px;top:98px;width:8px;height:8px;background:#fff;border:2px solid ` +
    `var(--c);--d:.9s"></i><i class="o-a o-pp" style="left:116px;top:98px;width:8px;height:8px;background:#fff;border:2px ` +
    `solid var(--c);--d:1s"></i><span class="o-ch o-a o-pp" style="left:212px;top:54px;--d:1.1s">.svg</span></div>`,
  modifica:
    `<div class="o-ic" data-b="1,3,264,122"><div class="o-pa" style="left:2px;top:6px;width:256px;height:112px;padding:14px ` +
    `16px;transform:rotate(-1.5deg)"><i class="o-ln o-d" style="width:36%;height:7px"></i><p class="o-gt" style="margin:8px 0 ` +
    `0">Il canone mensile è fissato in euro <span style="position:relative;display:inline-block;padding:0 ` +
    `3px;border-radius:3px;background:oklch(.93 .06 292);outline:2px solid var(--c)"><span class="o-a o-gone" ` +
    `style="display:inline-block">850,00</span><span class="o-a o-up" ` +
    `style="position:absolute;left:3px;top:0;--d:.25s;color:color-mix(in oklch,var(--c) ` +
    `75%,#000);font-weight:700">920,00</span></span><span class="o-car"></span> da versare entro il giorno 5.</p><i ` +
    `class="o-ln" style="width:92%;margin-top:8px"></i><i class="o-ln" style="width:74%"></i></div><span class="o-ch o-a ` +
    `o-pp" style="left:80px;top:98px;--d:.9s;background:var(--txt);color:#fff;border-color:transparent">stesso carattere e colore</span></div>`,
  moduli:
    `<div class="o-ic" data-b="4,4,254,118"><div class="o-pa" style="left:4px;top:4px;width:150px;height:114px;padding:12px 14px"><span ` +
    `class="o-mo" style="display:block">Cognome e nome</span><span style="display:block;height:18px;border-bottom:1.5px solid ` +
    `oklch(.8 .04 290);font:600 12px/18px 'Caveat',cursive;font-family:'Caveat';font-size:16px;color:oklch(.35 .12 ` +
    `260)"><span class="o-tw" style="--w:110px;--n:14;--d:.2s">Bianchi Laura</span></span><span class="o-mo" ` +
    `style="display:block;margin-top:6px">Data di nascita</span><span style="display:block;height:18px;border-bottom:1.5px ` +
    `solid oklch(.8 .04 290);font-family:'Caveat';font-size:16px;line-height:18px;color:oklch(.35 .12 260)"><span ` +
    `class="o-tw" style="--w:84px;--n:10;--d:.7s">04/05/1980</span></span><span ` +
    `style="display:flex;align-items:center;gap:6px;margin-top:8px"><i ` +
    `style="position:relative;width:12px;height:12px;border:1.5px solid oklch(.7 .04 290);border-radius:3px"><b class="o-a ` +
    `o-pp" style="position:absolute;inset:1px;border-radius:2px;background:var(--c);--d:1.1s"></b></i><span ` +
    `class="o-mo">acconsento</span></span></div><span class="o-ch o-vi o-a o-pp" style="left:164px;top:22px;--d:.4s">6 ` +
    `campi</span><span class="o-mo o-a o-up" style="left:164px;top:52px;--d:.6s">trovati da soli</span><span class="o-mo o-a ` +
    `o-up" style="left:164px;top:66px;--d:.7s">anche sulle</span><span class="o-mo o-a o-up" ` +
    `style="left:164px;top:80px;--d:.8s">scansioni</span></div>`,
  raccogli:
    `<div class="o-ic" data-b="2,4,262,120"><div class="o-pa" style="left:4px;top:8px;width:104px;height:108px;padding:11px 10px"><i class="o-ln o-d" ` +
    `style="width:56%"></i><i class="o-ln"></i><span class="o-hl" style="--d:.2s;display:block;height:9px;margin:0 0 5px;border-radius:2px"></span><i class="o-ln" ` +
    `style="width:84%"></i><i class="o-ln"></i><span class="o-hl" style="--d:.9s;display:block;height:9px;margin:0 0 5px;border-radius:2px;width:78%"></span><i ` +
    `class="o-ln"></i><i class="o-ln" style="width:62%"></i></div><div class="o-flow" style="left:114px;top:58px;width:34px"><i style="--d:0s"></i><i ` +
    `style="--d:.6s"></i><i style="--d:1.2s"></i></div><div class="o-pa" style="left:154px;top:8px;width:104px;height:108px;padding:11px 10px"><b ` +
    `style="display:block;font:700 9px/12px 'Unbounded';color:oklch(.45 .12 70);margin-bottom:6px">I miei appunti</b><span class="o-gt o-a o-up" ` +
    `style="--d:.7s;display:block;font-size:9px;line-height:12px;margin-bottom:6px">Il deposito è di tre mesi. <span class="o-mo">p. 2</span></span><span ` +
    `class="o-gt o-a o-up" style="--d:1.4s;display:block;font-size:9px;line-height:12px">Disdetta: sei mesi prima. <span class="o-mo">p. ` +
    `5</span></span></div></div>`,
  annota:
    `<div class="o-ic" data-b="2,-9,262,116"><div class="o-pa" style="left:2px;top:8px;width:196px;height:108px;padding:14px 14px"><p ` +
    `class="o-gt" style="margin:0;font-size:10.5px;line-height:18px">Il conduttore si impegna a <span class="o-hl" ` +
    `style="--d:.2s">restituire l’immobile nello stato</span> in cui lo ha ricevuto, <span ` +
    `style="background:linear-gradient(oklch(.6 .2 25),oklch(.6 .2 25)) 0 58%/0 1.5px no-repeat;animation:o-strike 4.4s ease ` +
    `-3.95s infinite">salvo il normale</span> deperimento d’uso entro <span style="background:linear-gradient(oklch(.6 .2 ` +
    `25),oklch(.6 .2 25)) 0 100%/0 2px no-repeat;animation:o-uline 4.4s ease -3.7s infinite">trenta ` +
    `giorni</span>.</p></div><div class="o-a o-pp" style="left:176px;top:-2px;width:80px;height:66px;border-radius:4px 4px ` +
    `16px 4px;background:oklch(.92 .13 95);box-shadow:0 12px 18px -10px rgb(0 0 ` +
    `0/.4);padding:8px;box-sizing:border-box;rotate:6deg;--d:1s"><span class="o-hw" ` +
    `style="font-size:15px;line-height:16px;white-space:normal;color:oklch(.35 .06 70)">da verificare col ` +
    `cliente</span></div></div>`,
  oscura:
    `<div class="o-ic" data-b="-3,6,254,124"><div style="left:6px;top:6px;width:248px;display:flex;flex-direction:column;gap:9px"><span ` +
    `style="display:flex;gap:8px;align-items:center"><span class="o-mo" ` +
    `style="width:70px;color:var(--txt)">Conduttore</span><span class="o-rd" style="width:130px"></span></span><span ` +
    `style="display:flex;gap:8px;align-items:center"><span class="o-mo" style="width:70px;color:var(--txt)">Cod. ` +
    `fiscale</span><span class="o-rd" style="width:150px;--d:.3s"></span></span><span ` +
    `style="display:flex;gap:8px;align-items:center"><span class="o-mo" style="width:70px;color:var(--txt)">IBAN</span><span ` +
    `class="o-rd" style="width:166px;--d:.6s"></span></span><span style="display:flex;gap:8px;align-items:center"><span ` +
    `class="o-mo" style="width:70px;color:var(--txt)">Indirizzo</span><span class="o-rd" ` +
    `style="width:96px;--d:.9s"></span></span></div><span class="o-ch o-ok o-a o-pp" style="left:6px;top:100px;--d:1.3s">✓ ` +
    `tolti dal file, non solo coperti</span></div>`,
  proteggi:
    `<div class="o-ic" data-b="20,8,253,116"><div class="o-pa o-a o-fo" style="left:20px;top:8px;width:86px;height:108px;padding:12px ` +
    `10px"><i class="o-ln o-d" style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" ` +
    `style="width:80%"></i><i class="o-ln"></i></div><i class="o-shk o-a o-go" ` +
    `style="left:51px;top:38px;--fy:12px;--d:.3s"></i><i class="o-lockb o-a o-pp" ` +
    `style="left:46px;top:52px;--d:.05s"></i><span class="o-ch o-a o-up" ` +
    `style="left:126px;top:18px;--d:.7s">AES-256</span><span class="o-ch o-ko o-a o-up" ` +
    `style="left:126px;top:46px;--d:.85s">stampa ✕</span><span class="o-ch o-ko o-a o-up" ` +
    `style="left:126px;top:74px;--d:1s">copia del testo ✕</span></div>`,
  filigrana:
    `<div class="o-ic" data-b="35,-10,225,118"><div class="o-pa" ` +
    `style="left:40px;top:14px;width:80px;height:100px;rotate:-6deg"></div><div class="o-pa" ` +
    `style="left:140px;top:14px;width:80px;height:100px;rotate:6deg"></div><div class="o-pa" ` +
    `style="left:88px;top:6px;width:86px;height:110px;padding:12px 10px;overflow:hidden"><i class="o-ln o-d" ` +
    `style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" ` +
    `style="width:70%"></i><i class="o-ln"></i><b class="o-a o-pp" ` +
    `style="position:absolute;left:4px;top:42px;rotate:-32deg;font:800 19px/1 ` +
    `'Unbounded';letter-spacing:.06em;color:color-mix(in oklch,var(--c) 45%,transparent);--d:.3s">BOZZA</b></div><span ` +
    `class="o-mo o-a o-up" style="left:96px;top:-8px;--d:1s">su tutte le pagine</span></div>`,
  unisci:
    `<div class="o-ic" data-b="30,6,230,122"><div class="o-pa o-a o-go" style="left:30px;top:8px;width:74px;height:86px;padding:12px ` +
    `10px;--fx:54px;--fr:-4deg"><i class="o-ln" style="width:66%;background:oklch(.6 .17 258)"></i><i class="o-ln"></i><i ` +
    `class="o-ln"></i><i class="o-ln"></i></div><div class="o-pa o-a o-go" ` +
    `style="left:156px;top:8px;width:74px;height:86px;padding:12px 10px;--fx:-58px;--fy:6px;--fr:5deg"><i class="o-ln" ` +
    `style="width:66%;background:var(--c)"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i></div><span ` +
    `class="o-a o-gone" style="left:120px;top:50px;font:800 20px/1 'Instrument Sans';color:var(--c)">+</span><span ` +
    `class="o-ch o-vi o-a o-pp" style="left:84px;top:98px;--d:.8s">1 PDF · 12 pagine</span></div>`,
  dividi:
    `<div class="o-ic" data-b="5,2,255,129"><div class="o-pa o-a o-go" style="left:92px;top:6px;width:72px;height:92px;padding:11px ` +
    `9px;--fx:-82px;--fr:-6deg"><i class="o-ln o-d" style="width:60%"></i><i class="o-ln"></i><i class="o-ln"></i></div><div ` +
    `class="o-pa" style="left:94px;top:10px;width:72px;height:92px;padding:11px 9px"><i class="o-ln o-d" ` +
    `style="width:60%"></i><i class="o-ln"></i><i class="o-ln"></i></div><div class="o-pa o-a o-go" ` +
    `style="left:96px;top:14px;width:72px;height:92px;padding:11px 9px;--fx:82px;--fr:6deg"><i class="o-ln o-d" ` +
    `style="width:60%"></i><i class="o-ln"></i><i class="o-ln"></i></div><span class="o-mo o-a o-up" ` +
    `style="left:24px;top:108px;--d:.8s">pag. 1–4</span><span class="o-mo o-a o-up" ` +
    `style="left:110px;top:108px;--d:.9s">5–8</span><span class="o-mo o-a o-up" ` +
    `style="left:186px;top:108px;--d:1s">9–12</span></div>`,
  ordina:
    `<div class="o-ic" data-b="10,29,224,121"><div class="o-pa o-a o-go" ` +
    `style="left:12px;top:30px;width:44px;height:58px;display:grid;place-items:center;font:700 14px/1 'IBM Plex ` +
    `Mono';color:var(--txt2);--fx:56px;--d:.6s">1</div><div class="o-pa o-a o-go" ` +
    `style="left:68px;top:30px;width:44px;height:58px;display:grid;place-items:center;font:700 14px/1 'IBM Plex ` +
    `Mono';color:var(--txt2);--fx:56px;--d:.6s">2</div><div class="o-pa o-a o-go" ` +
    `style="left:124px;top:30px;width:44px;height:58px;display:grid;place-items:center;font:700 14px/1 'IBM Plex ` +
    `Mono';color:var(--txt2);--fx:56px;--d:.6s">3</div><div class="o-pa o-a o-go" ` +
    `style="left:180px;top:30px;width:44px;height:58px;display:grid;place-items:center;font:700 14px/1 'IBM Plex ` +
    `Mono';color:#fff;background:var(--c);border-color:transparent;z-index:2;--fx:-168px;--fy:0px;--fr:-4deg">4</div><span ` +
    `class="o-mo o-a o-up" style="left:12px;top:100px;--d:1s">trascini, l’ordine è quello del PDF</span></div>`,
  ruota:
    `<div class="o-ic" data-b="62,1,250,125"><div class="o-pa o-a o-rt" style="left:86px;top:14px;width:76px;height:98px;padding:12px ` +
    `10px"><i class="o-ln o-d" style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" ` +
    `style="width:76%"></i><i class="o-ln"></i></div><i class="o-spin" ` +
    `style="left:186px;top:22px;width:40px;height:40px;border-radius:50%;border:3px solid ` +
    `var(--c);border-right-color:transparent"></i><span class="o-mo o-a o-up" style="left:184px;top:76px;--d:.9s">90° · tutte</span></div>`,
  impagina:
    `<div class="o-ic" data-b="20,14,236,128"><div class="o-pa o-a o-nm" style="left:20px;top:20px;width:60px;height:78px;padding:9px ` +
    `7px;--fx:-6px;--fy:0px;--sx:.6;--sy:1.12;--fr:-5deg"><i class="o-ln"></i><i class="o-ln"></i><i ` +
    `class="o-ln"></i></div><div class="o-pa o-a o-nm" style="left:98px;top:20px;width:60px;height:78px;padding:9px ` +
    `7px;--fx:0px;--fy:16px;--sx:1.2;--sy:.46;--fr:3deg"><i class="o-ln"></i><i class="o-ln"></i></div><div class="o-pa o-a ` +
    `o-nm" style="left:176px;top:20px;width:60px;height:78px;padding:9px 7px;--sx:.7;--sy:.7;--fr:7deg"><i ` +
    `class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i></div><span class="o-ch o-vi o-a o-pp" ` +
    `style="left:90px;top:104px;--d:.9s">tutto in A4</span></div>`,
  numeri:
    `<div class="o-ic" data-b="17,12,241,129"><div class="o-pa" style="left:18px;top:12px;width:66px;height:90px;padding:8px"><i ` +
    `class="o-a o-gx" style="display:block;height:3px;background:var(--c);border-radius:2px;margin-bottom:8px;--d:.2s"></i><i ` +
    `class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i><b class="o-a o-pp" ` +
    `style="position:absolute;bottom:6px;left:0;right:0;text-align:center;font:700 10px/1 'IBM Plex ` +
    `Mono';color:var(--c);--d:.6s">1</b></div><div class="o-pa" ` +
    `style="left:96px;top:12px;width:66px;height:90px;padding:8px"><i class="o-a o-gx" ` +
    `style="display:block;height:3px;background:var(--c);border-radius:2px;margin-bottom:8px;--d:.3s"></i><i ` +
    `class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i><b class="o-a o-pp" ` +
    `style="position:absolute;bottom:6px;left:0;right:0;text-align:center;font:700 10px/1 'IBM Plex ` +
    `Mono';color:var(--c);--d:.75s">2</b></div><div class="o-pa" ` +
    `style="left:174px;top:12px;width:66px;height:90px;padding:8px"><i class="o-a o-gx" ` +
    `style="display:block;height:3px;background:var(--c);border-radius:2px;margin-bottom:8px;--d:.4s"></i><i ` +
    `class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i><b class="o-a o-pp" ` +
    `style="position:absolute;bottom:6px;left:0;right:0;text-align:center;font:700 10px/1 'IBM Plex ` +
    `Mono';color:var(--c);--d:.9s">3</b></div><span class="o-mo o-a o-up" style="left:70px;top:108px;--d:1.1s">intestazione · ` +
    `pag. 1 di 3</span></div>`,
  tavola:
    `<div class="o-ic" data-b="34,-7,289,122"><div class="o-a o-go" style="left:40px;top:6px;width:90px;height:56px;border:1.5px dashed ` +
    `var(--c);border-radius:3px;--fx:-6px;--fy:-4px"></div><div class="o-a o-go" ` +
    `style="left:130px;top:6px;width:90px;height:56px;border:1.5px dashed ` +
    `var(--c);border-radius:3px;--fx:6px;--fy:-4px"></div><div class="o-a o-go" ` +
    `style="left:40px;top:62px;width:90px;height:56px;border:1.5px dashed ` +
    `var(--c);border-radius:3px;--fx:-6px;--fy:4px"></div><div class="o-a o-go" ` +
    `style="left:130px;top:62px;width:90px;height:56px;border:1.5px dashed ` +
    `var(--c);border-radius:3px;--fx:6px;--fy:4px"></div><div class="o-plan" ` +
    `style="left:62px;top:22px;width:136px;height:80px"></div><div class="o-plan" ` +
    `style="left:110px;top:22px;width:3px;height:80px;border:0;background:var(--txt)"></div><span class="o-ch o-a o-pp" ` +
    `style="left:196px;top:-6px;--d:.9s">A1 → 4 × A3</span></div>`,
  estrai:
    `<div class="o-ic" data-b="4,6,253,119"><div class="o-pa" style="left:4px;top:6px;width:110px;height:112px;padding:14px 12px"><i ` +
    `class="o-ln o-d" style="width:60%"></i><i class="o-ln"></i><i class="o-ln" style="width:80%"></i><i class="o-ln"></i><i ` +
    `class="o-ln" style="width:70%"></i><i class="o-ln"></i><i class="o-ln" style="width:50%"></i></div><i class="o-lens o-a ` +
    `o-scanx" style="left:10px;top:10px"></i><span class="o-ch o-a o-fly" ` +
    `style="left:132px;top:12px;--fx:-70px;--fo:0;--d:.3s">C.F. ✓ RSSMRA…</span><span class="o-ch o-a o-fly" ` +
    `style="left:132px;top:44px;--fx:-70px;--fo:0;--d:.5s">€ 1.200,00</span><span class="o-ch o-a o-fly" ` +
    `style="left:132px;top:76px;--fx:-70px;--fo:0;--d:.7s">scade 12/03/2026</span><span class="o-fb o-x o-a o-pp" ` +
    `style="left:232px;top:100px;--d:1s">X</span></div>`,
  estrattoconto:
    `<div class="o-ic" data-b="1,4,254,121"><div class="o-cellg" style="left:6px;top:4px;width:248px;grid-template-columns:.8fr ` +
    `1.8fr 1fr"><span class="o-h">Data</span><span class="o-h">Descrizione</span><span class="o-h" ` +
    `style="justify-content:flex-end">Importo</span><span class="o-a o-up" style="--d:.3s">02/03</span><span class="o-a o-up" ` +
    `style="--d:.35s;justify-content:flex-start">Bonifico cliente</span><span class="o-a o-up" style="--d:.4s;color:oklch(.45 ` +
    `.14 155)">+3.660,00</span><span class="o-a o-up" style="--d:.5s">04/03</span><span class="o-a o-up" ` +
    `style="--d:.55s;justify-content:flex-start">F24 marzo</span><span class="o-a o-up" style="--d:.6s;color:oklch(.5 .2 ` +
    `25)">−2.270,00</span><span class="o-a o-up" style="--d:.7s">09/03</span><span class="o-a o-up" ` +
    `style="--d:.75s;justify-content:flex-start">Canone locazione</span><span class="o-a o-up" style="--d:.8s;color:oklch(.5 ` +
    `.2 25)">−1.200,00</span></div><span class="o-ch o-ok o-a o-pp" style="left:6px;top:96px;--d:1.1s">✓ i saldi ` +
    `quadrano</span><span class="o-mo o-a o-up" style="left:140px;top:100px;--d:1.2s">anche da scansione</span></div>`,
  f24:
    `<div class="o-ic" data-b="6,2,254,128"><div style="left:6px;top:4px;width:248px;display:flex;flex-direction:column;gap:6px;font:600 ` +
    `10.5px/14px 'IBM Plex Mono'"><span class="o-a o-up" ` +
    `style="--d:.2s;display:flex;justify-content:space-between;padding:5px 8px;border-radius:8px;background:#fff;border:1px ` +
    `solid var(--line)"><b style="color:var(--c)">1001</b><span ` +
    `style="color:var(--txt2)">ritenute</span><span>1.540,00</span></span><span class="o-a o-up" ` +
    `style="--d:.35s;display:flex;justify-content:space-between;padding:5px 8px;border-radius:8px;background:#fff;border:1px ` +
    `solid var(--line)"><b style="color:var(--c)">1040</b><span ` +
    `style="color:var(--txt2)">autonomi</span><span>320,00</span></span><span class="o-a o-up" ` +
    `style="--d:.5s;display:flex;justify-content:space-between;padding:5px 8px;border-radius:8px;background:#fff;border:1px ` +
    `solid var(--line)"><b style="color:var(--c)">3918</b><span ` +
    `style="color:var(--txt2)">IMU</span><span>410,00</span></span></div><i class="o-a o-gx" ` +
    `style="left:6px;top:100px;width:248px;height:2px;background:var(--c);--d:.8s"></i><span class="o-a o-up" ` +
    `style="left:6px;top:106px;width:248px;display:flex;justify-content:space-between;font:700 11px/14px 'IBM Plex ` +
    `Mono';--d:1s"><span>Totale</span><span>2.270,00</span></span></div>`,
  visure:
    `<div class="o-ic" data-b="6,2,254,118"><div class="o-pa" style="left:6px;top:2px;width:248px;height:116px;padding:12px ` +
    `14px;display:grid;grid-template-columns:70px 1fr;row-gap:8px;align-items:center"><span class="o-mo">Impresa</span><span ` +
    `style="font:600 11px/14px 'Instrument Sans'"><span class="o-tw" style="--w:150px;--n:24;--d:.2s">Edilnova Costruzioni ` +
    `S.r.l.</span></span><span class="o-mo">ATECO</span><span style="font:600 11px/14px 'IBM Plex Mono'"><span class="o-tw" ` +
    `style="--w:60px;--n:8;--d:.5s">41.20.00</span></span><span class="o-mo">PEC</span><span style="font:600 11px/14px 'IBM ` +
    `Plex Mono'"><span class="o-tw" style="--w:140px;--n:22;--d:.75s">edilnova@pec.esempio.it</span></span><span ` +
    `class="o-mo">Catasto</span><span style="font:600 11px/14px 'IBM Plex Mono'"><span class="o-tw" ` +
    `style="--w:120px;--n:18;--d:1s">fg. 12 · part. 418</span></span></div></div>`,
  laboratorio:
    `<div class="o-ic" data-b="6,6,254,121"><div style="left:6px;top:8px;width:248px;display:grid;grid-template-columns:84px 38px ` +
    `1fr;row-gap:16px;align-items:center;font:600 10.5px/14px 'Instrument Sans'"><span>Glicemia</span><b class="o-a o-up" ` +
    `style="--d:.3s;font-family:'IBM Plex Mono'">92</b><span style="position:relative"><i class="o-trk" ` +
    `style="display:block"></i><i class="o-a o-fly" ` +
    `style="position:absolute;left:48%;top:-3px;width:12px;height:12px;border-radius:50%;background:oklch(.62 .15 ` +
    `155);box-shadow:0 0 0 3px #fff;--fx:-50px;--fo:0;--d:.3s"></i></span><span>Emoglobina</span><b class="o-a o-up" ` +
    `style="--d:.5s;font-family:'IBM Plex Mono'">14,1</b><span style="position:relative"><i class="o-trk" ` +
    `style="display:block"></i><i class="o-a o-fly" ` +
    `style="position:absolute;left:56%;top:-3px;width:12px;height:12px;border-radius:50%;background:oklch(.62 .15 ` +
    `155);box-shadow:0 0 0 3px #fff;--fx:-60px;--fo:0;--d:.5s"></i></span><span>Colesterolo</span><b class="o-a o-up" ` +
    `style="--d:.7s;font-family:'IBM Plex Mono';color:oklch(.55 .2 25)">231 ↑</b><span style="position:relative"><i ` +
    `class="o-trk" style="display:block"></i><i class="o-a o-fly" ` +
    `style="position:absolute;left:88%;top:-3px;width:12px;height:12px;border-radius:50%;background:oklch(.6 .2 ` +
    `25);box-shadow:0 0 0 3px #fff;--fx:-90px;--fo:0;--d:.7s"></i></span></div><span class="o-mo o-a o-up" ` +
    `style="left:6px;top:100px;--d:1.1s">valori e intervalli di riferimento</span></div>`,
  conta:
    `<div class="o-ic" data-b="4,14,260,145"><div class="o-pa" style="left:4px;top:14px;width:70px;height:94px;padding:11px 9px"><i ` +
    `class="o-ln o-d" style="width:60%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" ` +
    `style="width:70%"></i></div><span class="o-cnt" style="left:92px;top:14px;--n:1248;font:800 40px/44px ` +
    `'Unbounded';letter-spacing:-.04em;color:var(--txt)"></span><span style="left:94px;top:60px;font:600 13px/16px ` +
    `'Instrument Sans';color:var(--txt2)">parole</span><div ` +
    `style="left:92px;right:0;top:86px;display:flex;gap:6px;flex-wrap:wrap"><span class="o-ch o-a o-up" style="--d:1s">7.512 ` +
    `caratteri</span><span class="o-ch o-a o-up" style="--d:1.15s">4,2 cartelle</span></div></div>`,
  tesi:
    `<div class="o-ic" data-b="14,-3,259,122"><div class="o-pa" style="left:14px;top:6px;width:96px;height:112px;padding:14px ` +
    `10px;text-align:center"><span class="o-mo" style="display:block;font-size:10px">UNIVERSITÀ</span><i ` +
    `class="o-ln o-d" style="width:80%;margin:14px auto 6px"></i><i class="o-ln" style="width:60%;margin:0 auto ` +
    `18px"></i><span class="o-mo" style="display:block;font-size:10px">Candidata</span></div><div class="o-pa o-a ` +
    `o-pp" style="left:126px;top:6px;width:124px;height:112px;padding:12px 12px;--d:.2s"><b style="display:block;font:700 ` +
    `10px/13px 'Unbounded';margin-bottom:8px">Indice</b><span class="o-a o-up" ` +
    `style="--d:.5s;display:flex;justify-content:space-between;font:600 9.7px/16px 'IBM Plex Mono'"><span>1. ` +
    `Introduzione</span><span>3</span></span><span class="o-a o-up" ` +
    `style="--d:.65s;display:flex;justify-content:space-between;font:600 9.7px/16px 'IBM Plex Mono'"><span>2. ` +
    `Metodo</span><span>11</span></span><span class="o-a o-up" ` +
    `style="--d:.8s;display:flex;justify-content:space-between;font:600 9.7px/16px 'IBM Plex Mono'"><span>3. ` +
    `Risultati</span><span>27</span></span></div><i class="o-okd o-a o-pp" style="left:240px;top:-2px;--d:1.1s"></i></div>`,
  fatture:
    `<div class="o-ic" data-b="0,0,260,122"><div class="o-code o-a o-fo" ` +
    `style="left:2px;top:14px;width:103px;height:92px;font-size:9.5px">&lt;<b>Numero</b>&gt;124\n&lt;<b>Data</b>&gt;2026-03-04\n&lt;<b>Cliente</b>&gt;Studio\n ` +
    `Verdi\n&lt;<b>Totale</b>&gt;1220.00</div><span class="o-fb o-xml" style="left:0;top:6px">XML · P7M</span><div ` +
    `class="o-flow" style="left:106px;top:60px;width:26px"><i></i></div><div class="o-pa o-a o-pp" ` +
    `style="left:138px;top:4px;width:118px;height:114px;padding:11px 11px;--d:.3s"><span ` +
    `style="display:flex;justify-content:space-between;align-items:baseline"><b style="font:700 10px/13px ` +
    `'Unbounded'">Fattura</b><span class="o-mo">n. 124</span></span><i class="o-a o-gx" ` +
    `style="display:block;height:4px;background:var(--c);border-radius:2px;margin:6px 0 8px;--d:.5s"></i><i ` +
    `class="o-ln"></i><i class="o-ln" style="width:70%"></i><span class="o-a o-up" ` +
    `style="--d:.8s;display:flex;justify-content:space-between;margin-top:10px;font:700 9.5px/14px 'IBM Plex ` +
    `Mono'"><span>Totale</span><span>€ 1.220,00</span></span></div></div>`,
  vendite:
    `<div class="o-ic" data-b="4,8,256,124"><div ` +
    `style="left:4px;top:8px;width:116px;height:96px;border-radius:12px;background:radial-gradient(circle at 34% 40%,oklch(.9 ` +
    `.04 160) 0 22%,transparent 23%),radial-gradient(circle at 68% 64%,oklch(.9 .04 160) 0 27%,transparent 28%),oklch(.95 .02 ` +
    `230);border:1px solid oklch(.88 .03 230)"></div><i class="o-pin o-a o-fly" ` +
    `style="left:30px;top:30px;--fy:-26px;--fo:0;--d:.1s"></i><i class="o-pin o-a o-fly" ` +
    `style="left:66px;top:52px;--fy:-26px;--fo:0;--d:.25s"></i><i class="o-pin o-a o-fly" ` +
    `style="left:46px;top:70px;--fy:-26px;--fo:0;--d:.4s;background:oklch(.62 .2 335)"></i><i class="o-pin o-a o-fly" ` +
    `style="left:88px;top:34px;--fy:-26px;--fo:0;--d:.55s"></i><div ` +
    `style="left:136px;top:14px;width:120px;height:80px;display:flex;align-items:flex-end;gap:8px;border-bottom:2px solid ` +
    `oklch(.9 .02 260)"><i class="o-a o-gy" style="flex:1;height:36%;border-radius:6px 6px 2px ` +
    `2px;background:linear-gradient(oklch(.68 .17 255),oklch(.56 .17 262))"></i><i class="o-a o-gy" ` +
    `style="flex:1;height:50%;border-radius:6px 6px 2px 2px;background:linear-gradient(oklch(.68 .17 255),oklch(.56 .17 ` +
    `262));--d:.1s"></i><i class="o-a o-gy" style="flex:1;height:44%;border-radius:6px 6px 2px ` +
    `2px;background:linear-gradient(oklch(.68 .17 255),oklch(.56 .17 262));--d:.2s"></i><i class="o-a o-gy" ` +
    `style="flex:1;height:68%;border-radius:6px 6px 2px 2px;background:linear-gradient(oklch(.68 .17 255),oklch(.56 .17 ` +
    `262));--d:.3s"></i><i class="o-a o-gy" style="flex:1;height:96%;border-radius:6px 6px 2px ` +
    `2px;background:linear-gradient(oklch(.72 .22 340),oklch(.58 .26 300));--d:.4s"></i></div><span class="o-ch o-ok o-a ` +
    `o-pp" style="left:150px;top:100px;--d:1s">+18% sul 2025</span></div>`,
  incassi:
    `<div class="o-ic" data-b="6,3,258,121"><div style="left:6px;top:4px;width:248px;display:flex;flex-direction:column;gap:8px"><span ` +
    `style="display:flex;align-items:center;gap:8px;font:600 10.5px/14px 'IBM Plex Mono'"><span style="flex:1">N. 118 · ` +
    `2.440,00</span><i class="o-a o-gx" style="width:20px;height:2px;background:oklch(.62 .15 155);--d:.3s"></i><span ` +
    `class="o-ch o-ok o-a o-pp" style="position:relative;--d:.5s">pagata 06/03</span></span><span ` +
    `style="display:flex;align-items:center;gap:8px;font:600 10.5px/14px 'IBM Plex Mono'"><span style="flex:1">N. 121 · ` +
    `980,00</span><i class="o-a o-gx" style="width:20px;height:2px;background:oklch(.62 .15 155);--d:.5s"></i><span ` +
    `class="o-ch o-ok o-a o-pp" style="position:relative;--d:.7s">pagata 11/03</span></span><span ` +
    `style="display:flex;align-items:center;gap:8px;font:600 10.5px/14px 'IBM Plex Mono'"><span style="flex:1">N. 124 · ` +
    `1.220,00</span><span class="o-ch o-wa o-a o-pp" style="position:relative;--d:.9s">da ` +
    `sollecitare</span></span></div><span class="o-mo o-a o-up" style="left:6px;top:100px;--d:1.2s">estratto conto ↔ fatture, ` +
    `riga per riga</span></div>`,
  analisi:
    `<div class="o-ic" data-b="10,8,256,124"><div class="o-dial" style="left:10px;top:24px"></div><i class="o-ndl o-a o-nd" ` +
    `style="left:56px;top:32px;--na:38deg"></i><span class="o-mo" style="left:28px;top:80px">solidità</span><div ` +
    `style="left:126px;top:10px;width:130px;display:flex;flex-direction:column;gap:7px"><span class="o-ch o-a o-up" ` +
    `style="position:relative;--d:.4s;display:flex;justify-content:space-between">ROE <b>12,4%</b></span><span class="o-ch ` +
    `o-a o-up" style="position:relative;--d:.55s;display:flex;justify-content:space-between">Liquidità ` +
    `<b>1,32</b></span><span class="o-ch o-a o-up" ` +
    `style="position:relative;--d:.7s;display:flex;justify-content:space-between">Debiti/PN <b>0,8</b></span></div><span ` +
    `class="o-ch o-ok o-a o-pp" style="left:126px;top:100px;--d:1s">equilibrio buono</span></div>`,
  xbrl:
    `<div class="o-ic" data-b="2,0,261,120"><div class="o-code" ` +
    `style="left:2px;top:10px;width:108px;height:96px">&lt;<b>itcc-ci:Ricavi</b>&gt;\n ` +
    `1240500\n&lt;<b>itcc-ci:Utile</b>&gt;\n 96300\n&lt;<b>itcc-ci:Debiti</b>&gt;\n 412800</div><div class="o-pa o-a o-pp" ` +
    `style="left:124px;top:4px;width:132px;height:112px;padding:10px;--d:.3s"><span class="o-a o-up" ` +
    `style="--d:.5s;display:flex;justify-content:space-between;font:600 9.5px/16px 'IBM Plex ` +
    `Mono'"><span>Ricavi</span><b>1.240.500</b></span><span class="o-a o-up" ` +
    `style="--d:.6s;display:flex;justify-content:space-between;font:600 9.5px/16px 'IBM Plex ` +
    `Mono'"><span>Utile</span><b>96.300</b></span><span class="o-a o-up" ` +
    `style="--d:.7s;display:flex;justify-content:space-between;font:600 9.5px/16px 'IBM Plex ` +
    `Mono'"><span>Debiti</span><b>412.800</b></span><span ` +
    `style="display:flex;gap:6px;align-items:flex-end;height:30px;margin-top:6px"><i class="o-a o-gy" ` +
    `style="flex:1;height:100%;background:var(--c);border-radius:3px;--d:.8s"></i><i class="o-a o-gy" ` +
    `style="flex:1;height:22%;background:oklch(.62 .15 155);border-radius:3px;--d:.9s"></i><i class="o-a o-gy" ` +
    `style="flex:1;height:48%;background:oklch(.66 .18 25);border-radius:3px;--d:1s"></i></span></div></div>`,
  firme:
    `<div class="o-ic" data-b="14,-12,251,125"><div class="o-pa o-a o-fly" style="left:28px;top:4px;width:72px;height:92px;padding:11px ` +
    `9px;--fy:28px;--fo:0;--d:.1s"><i class="o-ln o-d" style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><span ` +
    `class="o-hw" style="display:block;font-size:14px;margin-top:4px">L. Conti</span></div><div ` +
    `style="left:14px;top:62px;width:100px;height:56px;border-radius:8px;background:oklch(.93 .04 80);border:1px solid ` +
    `oklch(.84 .05 80);box-shadow:0 10px 18px -12px rgb(0 0 0/.4)"></div><span class="o-mo" ` +
    `style="left:22px;top:96px;font-size:11px;color:oklch(.45 .06 70)">atto.pdf.p7m</span><div class="o-stamp o-a o-stp" ` +
    `style="left:140px;top:8px;font-size:11px;--c:oklch(.5 .14 ` +
    `155);border-radius:50%;width:70px;height:70px;display:grid;place-items:center;padding:0;box-sizing:border-box;--d:.5s">✓<br>FIRMA<br>VALIDA</div><span ` +
    `class="o-mo o-a o-up" style="left:132px;top:90px;font-size:11px;--d:1s">2 firmatari</span><span class="o-mo o-a o-up" ` +
    `style="left:132px;top:104px;font-size:11px;--d:1.1s">revoca controllata</span></div>`,
  conforme:
    `<div class="o-ic" data-b="40,4,244,118"><div class="o-pa" style="left:40px;top:4px;width:120px;height:114px;padding:12px 12px"><i ` +
    `class="o-ln o-d" style="width:56%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" style="width:80%"></i><i ` +
    `class="o-ln"></i></div><i class="o-ring o-a o-ping" ` +
    `style="left:68px;top:34px;width:110px;height:44px;border-radius:10px;--d:0s"></i><div class="o-stamp o-a o-stp" ` +
    `style="left:62px;top:40px;--d:0s">COPIA CONFORME<br>ALL’ORIGINALE</div><span class="o-hw o-a o-up" ` +
    `style="left:150px;top:92px;--d:.9s">avv. M. Galli</span></div>`,
  qrsepa:
    `<div class="o-ic" data-b="4,10,294,121"><div class="o-pa" style="left:4px;top:10px;width:96px;height:104px;padding:11px 10px"><b ` +
    `style="display:block;font:700 9.5px/12px 'Unbounded'">Fattura 124</b><i class="o-ln" style="margin-top:8px"></i><i ` +
    `class="o-ln" style="width:70%"></i><span style="display:block;margin-top:14px;font:700 11px/14px 'IBM Plex Mono'">€ ` +
    `1.220,00</span><span class="o-mo" style="font-size:9.5px">IT60 X0542…</span></div><i class="o-qr o-a o-pp" ` +
    `style="left:128px;top:34px;--d:.2s"></i><i class="o-phn o-a o-fly" ` +
    `style="left:196px;top:30px;--fx:50px;--fo:0;--d:.5s"></i><i class="o-a o-scan" ` +
    `style="left:124px;top:34px;width:58px;height:2px;background:oklch(.62 .15 155);box-shadow:0 0 10px oklch(.62 .15 ` +
    `155);--sy:50px;--d:1s"></i><span class="o-mo o-a o-up" style="left:120px;top:100px;--d:1.2s">la banca legge importo e IBAN</span></div>`,
  contratto:
    `<div class="o-ic" data-b="4,2,298,118"><div class="o-pa" style="left:4px;top:2px;width:120px;height:116px;padding:12px 12px"><b ` +
    `style="display:block;font:700 9.4px/12px 'Unbounded';text-align:center;margin-bottom:8px">CONTRATTO DI ` +
    `LOCAZIONE</b><span class="o-a o-up" style="display:block;--d:.2s"><i class="o-ln o-d" style="width:40%"></i><i ` +
    `class="o-ln"></i></span><span class="o-a o-up" style="display:block;--d:.4s"><i class="o-ln o-d" ` +
    `style="width:46%"></i><i class="o-ln"></i></span><span class="o-a o-up" style="display:block;--d:.6s"><i class="o-ln ` +
    `o-d" style="width:36%"></i><i class="o-ln" style="width:80%"></i></span></div><span class="o-ch o-vi o-a o-pp" ` +
    `style="left:140px;top:10px;--d:.7s">4 + 4 anni</span><span class="o-ch o-a o-pp" ` +
    `style="left:140px;top:38px;--d:.85s">cedolare secca</span><span class="o-ch o-a o-pp" ` +
    `style="left:140px;top:66px;--d:1s">deposito 2 mesi</span><span class="o-ch o-ok o-a o-pp" ` +
    `style="left:140px;top:94px;--d:1.15s">✓ nei limiti di legge</span></div>`,
  confronta:
    `<div class="o-ic" data-b="4,4,256,118"><div class="o-pa" style="left:4px;top:4px;width:122px;height:114px;padding:12px ` +
    `10px"><span class="o-mo" style="display:block;margin-bottom:6px">versione 1</span><p class="o-gt" ` +
    `style="margin:0;font-size:9.5px;line-height:16px">Il canone è di euro <span class="o-hlr" style="--d:.2s">12.000</span> ` +
    `annui, pagabili <span class="o-hlr" style="--d:.35s">in quattro rate</span>.</p></div><div class="o-pa" ` +
    `style="left:134px;top:4px;width:122px;height:114px;padding:12px 10px"><span class="o-mo" ` +
    `style="display:block;margin-bottom:6px">versione 2</span><p class="o-gt" ` +
    `style="margin:0;font-size:9.5px;line-height:16px">Il canone è di euro <span class="o-hlg" style="--d:.5s">14.400</span> ` +
    `annui, pagabili <span class="o-hlg" style="--d:.65s">mensilmente</span>. <span class="o-hlg" style="--d:.8s">Deposito: 2 ` +
    `mesi.</span></p></div></div>`,
  autentica:
    `<div class="o-ic" data-b="2,1,282,119"><div class="o-pa o-a o-go" style="left:70px;top:6px;width:84px;height:108px;padding:12px ` +
    `10px;background:oklch(.97 .02 25);--fx:-62px;--fr:-7deg;--d:.2s"><span class="o-mo" style="color:oklch(.5 .2 ` +
    `25)">versione 1</span><i class="o-ln" style="margin-top:6px"></i><i class="o-ln"></i></div><div class="o-pa" ` +
    `style="left:72px;top:6px;width:84px;height:108px;padding:12px 10px;z-index:2"><i class="o-ln o-d" ` +
    `style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" style="width:76%"></i><i ` +
    `class="o-ln"></i></div><i class="o-ring o-a o-ping" ` +
    `style="left:84px;top:30px;width:60px;height:60px;z-index:3;--d:.1s"></i><span class="o-ch o-ko o-a o-pp" ` +
    `style="left:168px;top:24px;--d:.8s">modificato</span><span class="o-mo o-a o-up" style="left:168px;top:54px;--d:1s">dopo ` +
    `la firma,</span><span class="o-mo o-a o-up" style="left:168px;top:68px;--d:1.1s">il 12/03 alle 18:40</span></div>`,
  daticontratto:
    `<div class="o-ic" data-b="2,8,286,121"><div class="o-pa" style="left:2px;top:8px;width:120px;height:110px;padding:12px ` +
    `12px"><p class="o-gt" style="margin:0;font-size:9px;line-height:14px"><b>Art. 2 · Durata</b><br>dal 1° gennaio 2027 ` +
    `<span class="o-mark" style="--d:.2s">al 31 dicembre 2028</span>, rinnovo tacito di anno in anno…</p></div><span ` +
    `class="o-ch o-a o-fly" style="left:134px;top:8px;--fx:-70px;--fo:0;--d:.3s">Alfa S.r.l. · P.IVA ✓</span><span ` +
    `class="o-ch o-a o-fly" style="left:134px;top:38px;--fx:-70px;--fo:0;--d:.5s">€ 24.000,00 / anno</span><span class="o-ch ` +
    `o-a o-fly" style="left:134px;top:68px;--fx:-70px;--fo:0;--d:.7s">scade 31/12/2028</span><span class="o-ch o-a o-fly" ` +
    `style="left:134px;top:98px;--fx:-70px;--fo:0;--d:.9s">Foro di Torino</span></div>`,
  leggicontratto:
    `<div class="o-ic" data-b="2,-1,289,118"><div class="o-pa" style="left:2px;top:12px;width:256px;height:106px;padding:14px ` +
    `16px"><p class="o-gt" style="margin:0;font-size:11px;line-height:19px">Art. 7 · Il conduttore rinuncia <span ` +
    `class="o-mark" style="--d:.2s">a qualsiasi indennità per la perdita dell’avviamento</span>, anche nei casi previsti ` +
    `dalla legge.</p></div><span class="o-ch o-ko o-a o-pp" style="left:92px;top:0;--d:.9s">nulla · art. 79 L. ` +
    `392/1978</span></div>`,
  rilevaai:
    `<div class="o-ic" data-b="2,6,262,123"><div class="o-pa" style="left:2px;top:6px;width:160px;height:110px;padding:12px 12px"><p ` +
    `class="o-gt" style="margin:0;font-size:9.5px;line-height:16px"><span class="o-hlv" style="--d:.2s">In sintesi, è ` +
    `importante sottolineare</span> che il progetto offre numerosi vantaggi. <span class="o-hlv" style="--d:.5s">Inoltre, ` +
    `vale la pena notare</span> che…</p></div><div ` +
    `style="left:176px;top:14px;width:80px;height:80px;border-radius:50%;background:conic-gradient(var(--c) 0 78%,oklch(.93 ` +
    `.015 290) 0);-webkit-mask:radial-gradient(circle,transparent 26px,#000 27px);mask:radial-gradient(circle,transparent ` +
    `26px,#000 27px)" class="o-a o-pp"></div><b class="o-a o-up" style="left:198px;top:44px;font:800 14px/1 ` +
    `'Unbounded';--d:.6s">78%</b><span class="o-mo o-a o-up" style="left:172px;top:102px;--d:.9s">indizi di stile</span></div>`,
  verificapdfa:
    `<div class="o-ic" data-b="6,6,251,118"><div class="o-pa" style="left:6px;top:6px;width:92px;height:110px;padding:12px ` +
    `10px"><i class="o-ln o-d" style="width:66%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln" ` +
    `style="width:76%"></i><i class="o-ln"></i></div><i class="o-lens o-a o-scanx" style="left:8px;top:8px"></i><span ` +
    `class="o-ch o-ok o-a o-up" style="left:118px;top:8px;--d:.5s">✓ font incorporati</span><span class="o-ch o-ok o-a o-up" ` +
    `style="left:118px;top:36px;--d:.7s">✓ colori ICC</span><span class="o-ch o-ok o-a o-up" ` +
    `style="left:118px;top:64px;--d:.9s">✓ metadati XMP</span><span class="o-ch o-vi o-a o-pp" ` +
    `style="left:118px;top:94px;--d:1.2s">valido PDF/A-2b</span></div>`,
  misure:
    `<div class="o-ic" data-b="30,10,266,128"><div class="o-plan" style="left:30px;top:10px;width:150px;height:76px"></div><i ` +
    `class="o-dim o-a o-gx" style="left:30px;top:96px;width:150px;--d:.2s"></i><span class="o-ch o-a o-pp" ` +
    `style="left:80px;top:104px;--d:.7s">4,20 m</span><i class="o-dim o-a o-gx" ` +
    `style="left:198px;top:10px;width:76px;rotate:90deg;--d:.5s"></i><span class="o-ch o-a o-pp" ` +
    `style="left:206px;top:40px;--d:.9s">2,50 m</span><b class="o-a o-up" style="left:76px;top:38px;font:800 14px/1 ` +
    `'Unbounded';--d:1.1s">10,5 m²</b></div>`,
  dividizip:
    `<div class="o-ic" data-b="5,2,255,129"><div class="o-pa o-a o-go" style="left:92px;top:6px;width:72px;height:92px;padding:11px ` +
    `9px;--fx:-82px;--fr:-6deg"><i class="o-ln o-d" style="width:40%"></i><i class="o-ln"></i><i class="o-ln"></i><i ` +
    `class="o-ln"></i></div><div class="o-pa" style="left:94px;top:10px;width:72px;height:92px;padding:11px 9px"><i ` +
    `class="o-ln o-d" style="width:40%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i></div><div ` +
    `class="o-pa o-a o-go" style="left:96px;top:14px;width:72px;height:92px;padding:11px 9px;--fx:82px;--fr:6deg"><i ` +
    `class="o-ln o-d" style="width:40%"></i><i class="o-ln"></i><i class="o-ln"></i><i class="o-ln"></i></div><span ` +
    `class="o-mo o-a o-up" style="left:22px;top:108px;--d:.8s">29 MB</span><span class="o-mo o-a o-up" ` +
    `style="left:106px;top:108px;--d:.9s">30 MB</span><span class="o-mo o-a o-up" style="left:184px;top:108px;--d:1s">12 MB</span></div>`,
  passa:
    `<div class="o-ic" data-b="22,36,267,126"><i class="o-phn" style="left:22px;top:36px"></i><div class="o-flow" ` +
    `style="left:64px;top:62px;width:96px"><i style="--d:0s"></i><i style="--d:.6s"></i><i style="--d:1.2s"></i></div><i ` +
    `class="o-pcd" style="left:170px;top:36px"></i><i class="o-qr o-a o-pp" ` +
    `style="left:190px;top:42px;width:30px;height:30px;--d:.1s"></i><span class="o-ch o-ok o-a o-pp" ` +
    `style="left:70px;top:102px;--d:1s">✓ arrivato identico · 24 MB</span></div>`,
  assistente:
    `<div class="o-ic" data-b="-1,9,254,118"><div style="left:6px;top:10px;width:248px;display:flex;flex-wrap:wrap;gap:8px"><span ` +
    `class="o-ch" style="position:relative">1 · Raddrizza<b class="o-a o-pp" ` +
    `style="position:absolute;inset:-1px;border-radius:999px;background:var(--c);color:#fff;display:grid;place-items:center;font:inherit;--d:.1s">✓ ` +
    `Raddrizza</b></span><span class="o-ch" style="position:relative">2 · Testo (OCR)<b class="o-a o-pp" ` +
    `style="position:absolute;inset:-1px;border-radius:999px;background:var(--c);color:#fff;display:grid;place-items:center;font:inherit;--d:.35s">✓ ` +
    `Testo (OCR)</b></span><span class="o-ch" style="position:relative">3 · PDF/A<b class="o-a o-pp" ` +
    `style="position:absolute;inset:-1px;border-radius:999px;background:var(--c);color:#fff;display:grid;place-items:center;font:inherit;--d:.6s">✓ ` +
    `PDF/A</b></span><span class="o-ch" style="position:relative">4 · Comprimi<b class="o-a o-pp" ` +
    `style="position:absolute;inset:-1px;border-radius:999px;background:var(--c);color:#fff;display:grid;place-items:center;font:inherit;--d:.85s">✓ ` +
    `Comprimi</b></span></div><span class="o-mo" style="left:6px;top:74px">«mi serve per la PEC» →</span><span class="o-ch ` +
    `o-ok o-a o-pp" style="left:6px;top:94px;--d:1.1s">✓ pronto da allegare · 2,1 MB</span></div>`,
};
