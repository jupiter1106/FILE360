/* =====================================================================
   file360 — fondamenta
   Ciò che gli altri moduli usano già mentre si caricano: l'ambiente (sito, file unico, telefono), le librerie su
   richiesta (pigro), le icone, la creazione degli elementi (h, $), i tipi di immagine accettati, il registro delle
   pagine. Non importa nulla: si esegue per primo, qualunque sia l'ordine degli import.
   ===================================================================== */
/* un modulo che usa pdf-lib nasce al primo uso, non all'avvio: fuori è un oggetto qualsiasi (proprietà, metodi,
   «in», chiavi), dentro la funzione che lo crea gira una volta sola, alla prima volta che lo si tocca */
export function pigro(crea) {
  let m = null; const v = () => m || (m = crea());
  return new Proxy({}, {
    get: (_, k) => v()[k], set: (_, k, x) => { v()[k] = x; return true; }, has: (_, k) => k in v(),
    ownKeys: () => Reflect.ownKeys(v()), deleteProperty: (_, k) => Reflect.deleteProperty(v(), k),
    defineProperty: (_, k, d) => Reflect.defineProperty(v(), k, d),
    getOwnPropertyDescriptor: (_, k) => { const d = Reflect.getOwnPropertyDescriptor(v(), k); if (d) d.configurable = true; return d; },
  });
}
/* ---------- environment ---------- */
export const IS_ARTIFACT = window.OFFICINA_ENV === 'artifact';
export const IS_SITE = window.OFFICINA_ENV === 'site';      // sito pubblicato: una pagina per strumento, librerie pesanti caricate al primo uso
export const SITE_BASE = IS_SITE && window.OFFICINA_BASE ? window.OFFICINA_BASE : new URL('./', location.href).href;
export const IS_TOUCH = matchMedia('(pointer: coarse)').matches;
export const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// telefono: si può scegliere una cartella? (iPhone e iPad no)
export const CAN_PICK_DIR = !IS_IOS && 'webkitdirectory' in document.createElement('input');
/* ---------- icons ---------- */
const ICONS = {
  print:'<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/><path d="M17.5 12h.01"/>',
  crop:'<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  alert:'<path d="M12 3.5 2.6 19.5h18.8z"/><path d="M12 10v4.5"/><path d="M12 17.2v.3"/>',
  keyboard:'<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7 14h10"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  pin:'<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  cloud:'<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.5a3.75 3.75 0 0 1 0 7.5z"/>',
  activity:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  recipe:'<path d="M5 4h11l3 3v13H5z"/><path d="M9 10h6M9 14h6M9 18h3"/><path d="m8.5 6.5 1 1 2-2"/>',
  project:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/>',
  extract:'<path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M13 3v5h5v3"/><path d="M14 18h7"/><path d="m18 15 3 3-3 3"/>',
  form:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><rect x="8" y="11" width="3.2" height="3.2" rx=".6"/><path d="M13.5 12.6H16"/><path d="M8 17.5h8"/>',
  field:'<rect x="2.5" y="7" width="19" height="10" rx="2"/><path d="M7 10v4"/>',
  checkbox:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  comb:'<rect x="2.5" y="7" width="19" height="10" rx="1.5"/><path d="M7.25 7v10M12 7v10M16.75 7v10"/>',
  wand:'<path d="m15.5 3.5 1.1 2.4 2.4 1.1-2.4 1.1-1.1 2.4-1.1-2.4L12 7l2.4-1.1z"/><path d="M4 20l9-9"/><path d="M19 14.5v3M17.5 16h3"/>',
  play:'<path d="M7.5 4.8v14.4L19 12z"/>',
  cart:'<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h3l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2L21.5 8H6.3"/>',
  pdf:'<path d="M9 9V5a2 2 0 0 1 2-2h5l5 5v11a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-1"/><path d="M16 3v5h5"/><path d="M3 13.5h9"/><path d="m9 10.5 3 3-3 3"/>',
  pdfa:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="m9 14.5 2 2 4-4.5"/>',
  pdfacheck:'<path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M13 3v5h5v2"/><circle cx="16" cy="16" r="3.5"/><path d="m18.6 18.6 2.9 2.9"/>',
  merge:'<rect x="3" y="3" width="7.5" height="10" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="10" rx="1.5"/><path d="M6.75 13v2.5a2 2 0 0 0 2 2h6.5a2 2 0 0 0 2-2V13"/><path d="M12 17.5V21"/>',
  split:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/>',
  compress:'<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  rotate:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  rotl:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  order:'<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="m21 8-4-4-4 4"/><path d="M17 4v16"/>',
  hash:'<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  ocr:'<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h8"/><path d="M7 12h10"/><path d="M7 16h6"/>',
  redact:'<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="6.5" y="8" width="8" height="3.2" rx=".6" fill="currentColor"/><path d="M6.5 15.5h11"/>',
  brush:'<path d="m14.6 2.2 7.2 7.2-9.7 9.7-7.2-7.2z"/><path d="m9.5 7.3 7.2 7.2"/><path d="M4.9 11.9 2.3 21.7l9.8-2.6"/>',
  send:'<path d="M14.5 21.7a.5.5 0 0 0 .9-.1L22 2.6a.5.5 0 0 0-.6-.6L2.4 8.6a.5.5 0 0 0-.1.9l7.9 3.2a2 2 0 0 1 1.1 1.1z"/><path d="m21.9 2.1-10.9 10.9"/>',
  clip:'<path d="m21.4 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  settings:'<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  upload:'<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
  download:'<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
  x:'<path d="M18 6 6 18M6 6l12 12"/>',
  minus:'<path d="M5 12h14"/>',
  phone:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  schermo:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/><path d="m9 10 3-3 3 3M12 7v6"/>',
  expand:'<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  pause:'<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  freccia:'<path d="M5 19 19 5M10 5h9v9"/>',
  penna:'<path d="M12 20h9"/><path d="M16.4 3.6a2 2 0 0 1 2.9 2.9L7 18.8l-4 1 1-4Z"/>',
  commento:'<path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.6A8 8 0 1 1 21 12Z"/><path d="M8.5 10.5h7M8.5 13.5h4"/>',
  indica:'<path d="m4 4 7.07 17 2.51-7.39L21 11.07z"/>',
  cerchia:'<ellipse cx="12" cy="12" rx="9" ry="7" stroke-dasharray="3 2.5"/><path d="M12 9v6M9 12h6"/>',
  pcs:'<rect x="2" y="4" width="10" height="7" rx="1.5"/><path d="M5 14h4M7 11v3"/><rect x="12" y="10" width="10" height="7" rx="1.5"/><path d="M15 20h4M17 17v3"/>',
  camera:'<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3.5"/>',
  share:'<path d="M12 3v13"/><path d="m7 8 5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  hand:'<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  trash:'<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  copy:'<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  spark:'<path d="M12 3l1.8 4.9L19 9.7l-5.2 1.8L12 16.5l-1.8-5L5 9.7l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  chart:'<path d="M4 20V10M9.5 20V5M15 20v-7M20.5 20V8"/><path d="M3 20.5h18"/>',
  layout:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v18"/><path d="M5.5 7h4M5.5 10h4M14.5 7h4M14.5 10h4M14.5 13h4"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  left:'<path d="m15 18-6-6 6-6"/>', right:'<path d="m9 18 6-6-6-6"/>',
  back:'<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  arrow:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  star:'<path d="m12 2.5 2.6 5.3 5.9.9-4.3 4.2 1 5.9L12 15.9 6.8 18.8l1-5.9L3.5 8.7l5.9-.9z" fill="currentColor" stroke="none"/>',
  'star-o':'<path d="m12 2.5 2.6 5.3 5.9.9-4.3 4.2 1 5.9L12 15.9 6.8 18.8l1-5.9L3.5 8.7l5.9-.9z"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h10"/>',
  more:'<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  bulb:'<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>',
  orbit:'<ellipse cx="12" cy="12.5" rx="10" ry="4" transform="rotate(-24 12 12.5)"/><path d="M9 6h4l3 3v7a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 16V7.5A1.5 1.5 0 0 1 9 6z"/>',
  disk:'<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  wifi0:'<path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><path d="M3 3l18 18"/>',
  contractcheck:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5"/><path d="M14 3v4a1 1 0 0 0 1 1h4v3"/><path d="M8.5 9h3M8.5 12.5h5M8.5 16h2.5"/><circle cx="17" cy="17" r="3.5"/><path d="m19.6 19.6 2 2"/>',
  fingerprint:'<path d="M12 4a7 7 0 0 0-7 7v2"/><path d="M19 11a7 7 0 0 0-11.5-5.4"/><path d="M8.5 13v-2a3.5 3.5 0 0 1 7 0v3c0 2.5-.6 4.6-1.6 6.4"/><path d="M12 11v3c0 2.6-.9 5-2.4 6.8"/><path d="M19 13.5c0 1.6-.3 3.2-.8 4.6"/><path d="M5 16.5c.4.7.6 1.6.6 2.5"/>',
  shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  seal:'<path d="M12 2.6l2.3 1.5 2.8-.1.9 2.6 2.2 1.7-.9 2.7.9 2.7-2.2 1.7-.9 2.6-2.8-.1L12 21.4l-2.3-1.5-2.8.1-.9-2.6-2.2-1.7.9-2.7-.9-2.7 2.2-1.7.9-2.6 2.8.1z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>',
  key:'<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.7-8.7M16 7l2.5 2.5M14 9l2 2"/>',
  underline:'<path d="M7 4v7a5 5 0 0 0 10 0V4"/><path d="M5 20h14"/>',
  strike:'<path d="M5 12h14"/><path d="M16.5 7.5C16 5.6 14.2 4.5 12 4.5c-2.6 0-4.5 1.4-4.5 3.4 0 1.5 1 2.6 3 3.1"/><path d="M8 16.5c.5 1.9 2.3 3 4.5 3 2.6 0 4.5-1.4 4.5-3.4 0-.5-.1-.9-.3-1.3"/>',
  sup:'<path d="m4 8 8 10M12 8 4 18"/><path d="M15.5 6.5a2 2 0 1 1 3.4 1.4L15.5 11h4"/>',
  sub:'<path d="m4 6 8 10M12 6 4 16"/><path d="M15.5 15.5a2 2 0 1 1 3.4 1.4L15.5 20h4"/>',
  aleft:'<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  acenter:'<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  aright:'<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  ajust:'<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>',
  bullets:'<circle cx="5" cy="7" r="1.2"/><circle cx="5" cy="12" r="1.2"/><circle cx="5" cy="17" r="1.2"/><path d="M9.5 7H20M9.5 12H20M9.5 17H20"/>',
  numbers:'<path d="M4 5.5 5.5 4.5V10M4 10h3"/><path d="M4 14.5a1.5 1.5 0 1 1 2.6 1L4 19.5h3"/><path d="M10.5 7H20M10.5 12H20M10.5 17H20"/>',
  indentin:'<path d="M4 6h16M11 10h9M11 14h9M4 18h16"/><path d="m4 9.5 3 2.5-3 2.5"/>',
  indentout:'<path d="M4 6h16M11 10h9M11 14h9M4 18h16"/><path d="m7 9.5-3 2.5 3 2.5"/>',
  fcolor:'<path d="m6 17 6-13 6 13M8.3 12h7.4"/><path d="M4 20.5h16" stroke-width="3"/>',
  aacase:'<path d="m3 18 4.5-12L12 18M4.6 14h5.8"/><path d="M14 11.5a3 3 0 0 1 6 0V18M20 14.5h-3.5a2 2 0 1 0 0 3.5c2 0 3.5-1.3 3.5-3"/>',
  clearfmt:'<path d="M6 5h12M12 5l-3.5 14"/><path d="m15 14 5 5M20 14l-5 5"/>',
  ellipse:'<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>',
  line:'<path d="M5 19 19 5"/>',
  arrowline:'<path d="M5 19 19 5M10 5h9v9"/>',
  replace:'<circle cx="10" cy="10" r="5.5"/><path d="m14 14 5 5"/><path d="M7.5 10h5M10 7.5v5"/>',
  symbol:'<path d="M8 19H5v-1.5C3.2 16 2.5 13.8 2.5 12a9.5 9.5 0 0 1 19 0c0 1.8-.7 4-2.5 5.5V19h-3"/><path d="M8 19c-1.6-1.8-2.5-4-2.5-6.5"/>',
  spacing:'<path d="M10 6h10M10 12h10M10 18h10"/><path d="m3.5 7.5 2-2.5 2 2.5M3.5 16.5l2 2.5 2-2.5M5.5 5v14"/>',
  growfont:'<path d="m3 19 5-14 5 14M5 14h6"/><path d="M17 9V3M14 6h6"/>',
  shrinkfont:'<path d="m3 19 5-14 5 14M5 14h6"/><path d="M14 6h6"/>',
  table:'<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 9.3h17M3.5 14.6h17M9.2 4v16M14.8 4v16"/>',
  invoice:'<path d="M6 3h8.5L18 6.5V21H6z"/><path d="M14.5 3v3.5H18"/><path d="M14.6 11.3a3.2 3.2 0 1 0 0 4.4M9 12.6h4.4M9 14.4h4.4"/>',
  receipt:'<path d="M6 3h12v18l-2.2-1.4L13.6 21l-1.6-1.4-1.6 1.4-2.2-1.4L6 21z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
  xbrl:'<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 9h17M9 9v11"/><path d="M12 13h5M12 16.5h3"/>',
  dot:'<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8 14h2M12 14h2M8 17h2"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="3"/>',
  file:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  cursor:'<path d="m4 4 7.07 17 2.51-7.39L21 11.07z"/>',
  type:'<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
  textedit:'<path d="M4 6V4h12v2"/><path d="M10 4v14"/><path d="M7 18h6"/><path d="M17 11v10"/><path d="M15 11h4M15 21h4"/>',
  square:'<rect x="3" y="3" width="18" height="18" rx="2"/>',
  aidetect:'<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/><path d="M8.5 12.5 10 9.5l1.5 3M8.9 11.7h2.2M13.3 9.5v3"/>',
  lease:'<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M9.5 14h5M9.5 17h5"/>',
  comment:'<path d="M4 5.5h16v10H9.5L5 19.5v-4H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  textbox:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M8 9h8M12 9v7"/>',
  highlight:'<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  eraser:'<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  pen:'<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
  photo:'<rect x="3" y="5" width="14" height="14" rx="2"/><circle cx="8" cy="10" r="1.6"/><path d="m17 15-3.5-3.5L6 19"/><path d="M20 8v11a2 2 0 0 1-2 2H8"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  sign:'<path d="M3 17c3-1 4-9 6-9s-1 9 2 9 3-5 5-5 1 4 3 4h2"/><path d="M3 21h18"/>',
  undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-1"/>',
  redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h1"/>',
  zoomin:'<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M11 8v6M8 11h6"/>',
  zoomout:'<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3M8 11h6"/>',
  fit:'<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  swap:'<path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/>',
  reset:'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  az:'<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="M20 8h-5"/><path d="M15 10V6.5a2.5 2.5 0 0 1 5 0V10"/><path d="M15 14h5l-5 6h5"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  zip:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M10 6h1M10 9h1M10 12h1M10 15h1v3h-1z"/>',
  bold:'<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7z"/><path d="M7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic:'<path d="M19 4h-9M14 20H5M15 4 9 20"/>',
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  move:'<path d="M12 3v18M3 12h18"/><path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  info:'<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.2M12 7.6v.2"/>',
  bank:'<path d="M3.5 9.5 12 4l8.5 5.5z"/><path d="M5.5 10v7M10 10v7M14 10v7M18.5 10v7M3.5 20h17"/>',
  flask:'<path d="M9.5 3.5h5M10.5 3.5v5.2L5.4 18a1.8 1.8 0 0 0 1.6 2.6h10a1.8 1.8 0 0 0 1.6-2.6l-5.1-9.3V3.5"/><path d="M7.4 14.5h9.2"/>',
  qr:'<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 18.5v2M18.5 14h2"/>',
  ruler:'<path d="m3.5 16.5 13-13 4 4-13 13z"/><path d="m7 13 1.8 1.8M9.6 10.4l1.2 1.2M12.2 7.8l1.8 1.8M14.8 5.2l1.2 1.2"/>',
  cap:'<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.3c1.4 1.4 3.4 2.2 5.5 2.2s4.1-.8 5.5-2.2v-4.3M21.5 9.5v5"/>',
  vector:'<path d="M5 19c2-9 5-13 14-14"/><rect x="2.8" y="17" width="4.4" height="4.4" rx=".6"/><rect x="16.8" y="2.6" width="4.4" height="4.4" rx=".6"/><circle cx="12" cy="9" r="1.6"/>',
  poster:'<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M12 3v18M3 12h18"/><path d="M6.5 6.5l2 2M15.5 15.5l2 2" opacity=".6"/>',
  count:'<path d="M4 6h11M4 11h16M4 16h8"/><path d="M16.5 15.5h4l-4 4h4"/>',
  building:'<rect x="4.5" y="3.5" width="10" height="17" rx="1"/><path d="M14.5 9.5h5v11h-5M8 7.5h3M8 11h3M8 14.5h3M10 20.5v-2.5"/>',
  stamp:'<path d="M9.5 3.5h5l-.8 6.5h3.3a2 2 0 0 1 2 2v2.5H5V12a2 2 0 0 1 2-2h3.3z"/><path d="M5 18h14M7 20.5h10"/>',
  blank:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 11v6M9 14h6"/>',
  // un documento che entra nel PDF (Word, Excel, PowerPoint in PDF)
};
export function ic(name, size = 20, sw = 1.9) {
  const s = document.createElement('span');
  s.className = 'ic';
  s.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return s;
}
/* ---------- DOM helper ---------- */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let value;
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sv == null) continue; if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value') value = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (typeof v === 'boolean' || typeof v === 'number' && k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c instanceof Node ? c : String(c)); }
  if (value !== undefined) el.value = value;
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const IMG_ACCEPT = 'image/*,.jpg,.jpeg,.jfif,.png,.heic,.heif,.tif,.tiff,.webp,.gif,.bmp,.avif';
export const IMG_EXT_RE = /\.(jpe?g|jfif|png|heic|heif|tiff?|webp|gif|bmp|avif)$/i;
/* pagine dell'area di lavoro (non sono strumenti): progetti, ricette, attività; sempre con l'indirizzo #pagina */
export const PAGES = {};
