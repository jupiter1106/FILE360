import { ICONS } from './icone.js';
/* =====================================================================
   file360 — fondamenta
   Ciò che gli altri moduli usano già mentre si caricano: l'ambiente (sito, file unico, telefono), le librerie su
   richiesta (pigro), la creazione degli elementi (h, $, ic), i tipi di immagine accettati, il registro delle pagine.
   Importa solo le icone (icone.js, soli dati): si esegue per primo, qualunque sia l'ordine degli import.
   ===================================================================== */
/* un modulo che usa pdf-lib nasce al primo uso, non all'avvio: fuori è un oggetto qualsiasi (proprietà, metodi,
   «in», chiavi), dentro la funzione che lo crea gira una volta sola, alla prima volta che lo si tocca */
export function pigro(crea) {
  let m = null;
  const v = () => m || (m = crea());
  return new Proxy(
    {},
    {
      get: (_, k) => v()[k],
      set: (_, k, x) => {
        v()[k] = x;
        return true;
      },
      has: (_, k) => k in v(),
      ownKeys: () => Reflect.ownKeys(v()),
      deleteProperty: (_, k) => Reflect.deleteProperty(v(), k),
      defineProperty: (_, k, d) => Reflect.defineProperty(v(), k, d),
      getOwnPropertyDescriptor: (_, k) => {
        const d = Reflect.getOwnPropertyDescriptor(v(), k);
        if (d) d.configurable = true;
        return d;
      },
    },
  );
}
/* ---------- environment ---------- */
export const IS_ARTIFACT = window.OFFICINA_ENV === 'artifact';
export const IS_SITE = window.OFFICINA_ENV === 'site'; // sito pubblicato: una pagina per strumento, librerie pesanti caricate al primo uso
export const SITE_BASE = IS_SITE && window.OFFICINA_BASE ? window.OFFICINA_BASE : new URL('./', location.href).href;
export const IS_TOUCH = matchMedia('(pointer: coarse)').matches;
export const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// telefono: si può scegliere una cartella? (iPhone e iPad no)
export const CAN_PICK_DIR = !IS_IOS && 'webkitdirectory' in document.createElement('input');
export function ic(name, size = 20, sw = 1.9) {
  const s = document.createElement('span');
  s.className = 'ic';
  s.innerHTML =
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" ` +
    `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return s;
}
/* lo stile di un modulo rimandato (src/stile/moduli/*.css, fase 3.3): la home non lo scarica né lo legge. Il modulo lo
   consegna appena si esegue e resta in attesa finché serve: un foglio nuovo fa rifare al browser i conti di tutto lo stile
   della pagina, e i moduli che si preparano in sottofondo dopo l'avvio sono decine. Entra quindi tutto insieme, in un solo
   foglio: prima che il codice di un modulo si usi (carica() e Moduli lo mettono prima di restituire i nomi, src/app/avvio.js),
   al primo tocco o tasto (prima di chi lo gestisce) e alla fine del sottofondo */
const STILI_IN_ATTESA = [];
export function aggiungiStile(css, nome) {
  STILI_IN_ATTESA.push([nome, css]);
}
export function mettiStili() {
  if (!STILI_IN_ATTESA.length) return;
  const s = document.createElement('style');
  s.dataset.moduli = STILI_IN_ATTESA.map(x => x[0]).join(' ');
  s.textContent = STILI_IN_ATTESA.map(x => x[1]).join('\n');
  STILI_IN_ATTESA.length = 0;
  document.head.append(s);
}
for (const t of ['pointerdown', 'keydown', 'focusin']) addEventListener(t, mettiStili, { capture: true, passive: true });
/* ---------- DOM helper ---------- */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let value;
  if (props)
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') {
        for (const [sk, sv] of Object.entries(v)) {
          if (sv == null) continue;
          if (sk.startsWith('--')) el.style.setProperty(sk, sv);
          else el.style[sk] = sv;
        }
      } else if (k === 'html') el.innerHTML = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value') value = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (typeof v === 'boolean' || (typeof v === 'number' && k in el)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  if (value !== undefined) el.value = value;
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const IMG_ACCEPT = 'image/*,.jpg,.jpeg,.jfif,.png,.heic,.heif,.tif,.tiff,.webp,.gif,.bmp,.avif';
export const IMG_EXT_RE = /\.(jpe?g|jfif|png|heic|heif|tiff?|webp|gif|bmp|avif)$/i;
/* pagine dell'area di lavoro (non sono strumenti): progetti, ricette, attività; sempre con l'indirizzo #pagina */
export const PAGES = {};
