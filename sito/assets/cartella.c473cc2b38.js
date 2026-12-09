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
/* =====================================================================
   Password negli ZIP, tutto sul dispositivo.
   - AES (WinZip AE-1/AE-2, lo standard di 7-Zip, WinRAR, WinZip, Keka): AES-256 in modalità CTR con contatore
     little-endian, chiavi da PBKDF2-HMAC-SHA1 (1000 giri), controllo d'integrità HMAC-SHA1 (10 byte).
     Lettura anche di AES-128 e AES-192.
   - «compatibile» (ZipCrypto, PKWARE): si apre con Esplora file di Windows e con Utility Archivio del Mac, ma è debole.
   AES e SHA-1 sono scritti qui perché il WebCrypto del browser non ha il contatore little-endian né un HMAC a pezzi
   (i file possono essere di centinaia di MB e si cifrano mentre si leggono).
   ===================================================================== */
const ZipCifra = (() => {
  /* ---------- AES (solo cifratura: al CTR basta quella) ---------- */
  const SBOX = new Uint8Array(256), M0 = new Uint32Array(256), M1 = new Uint32Array(256), M2 = new Uint32Array(256), M3 = new Uint32Array(256);
  (() => {
    const d = new Uint8Array(256); for (let i = 0; i < 256; i++) d[i] = i < 128 ? i << 1 : (i << 1) ^ 0x11b;
    let x = 0, xi = 0;
    for (let i = 0; i < 256; i++) {
      let sx = xi ^ (xi << 1) ^ (xi << 2) ^ (xi << 3) ^ (xi << 4); sx = (sx >>> 8) ^ (sx & 0xff) ^ 0x63;
      SBOX[x] = sx;
      const x2 = d[x], x4 = d[x2], x8 = d[x4], t = (d[sx] * 0x101) ^ (sx * 0x1010100);
      M0[x] = (t << 24) | (t >>> 8); M1[x] = (t << 16) | (t >>> 16); M2[x] = (t << 8) | (t >>> 24); M3[x] = t;
      if (!x) x = xi = 1; else { x = x2 ^ d[d[d[x8 ^ x2]]]; xi ^= d[d[xi]]; }
    }
  })();
  const RCON = [0, 1, 2, 4, 8, 16, 32, 64, 128, 27, 54];
  function chiaveAes(k) {
    const nk = k.length >> 2, nr = nk + 6, ks = new Uint32Array((nr + 1) * 4);
    for (let i = 0; i < ks.length; i++) {
      if (i < nk) { ks[i] = (k[4 * i] << 24 | k[4 * i + 1] << 16 | k[4 * i + 2] << 8 | k[4 * i + 3]) >>> 0; continue; }
      let t = ks[i - 1];
      if (i % nk === 0) { t = (t << 8) | (t >>> 24); t = (SBOX[t >>> 24] << 24 | SBOX[t >>> 16 & 255] << 16 | SBOX[t >>> 8 & 255] << 8 | SBOX[t & 255]) ^ (RCON[i / nk | 0] << 24); }
      else if (nk > 6 && i % nk === 4) t = SBOX[t >>> 24] << 24 | SBOX[t >>> 16 & 255] << 16 | SBOX[t >>> 8 & 255] << 8 | SBOX[t & 255];
      ks[i] = (ks[i - nk] ^ t) >>> 0;
    }
    return { ks, nr };
  }
  // cifra il blocco (4 parole big-endian) e scrive i 16 byte in out[o..]
  function blocco({ ks, nr }, a, b, c, e, out, o) {
    let s0 = a ^ ks[0], s1 = b ^ ks[1], s2 = c ^ ks[2], s3 = e ^ ks[3], r = 4;
    for (let k = 1; k < nr; k++) {
      const t0 = M0[s0 >>> 24] ^ M1[s1 >>> 16 & 255] ^ M2[s2 >>> 8 & 255] ^ M3[s3 & 255] ^ ks[r++];
      const t1 = M0[s1 >>> 24] ^ M1[s2 >>> 16 & 255] ^ M2[s3 >>> 8 & 255] ^ M3[s0 & 255] ^ ks[r++];
      const t2 = M0[s2 >>> 24] ^ M1[s3 >>> 16 & 255] ^ M2[s0 >>> 8 & 255] ^ M3[s1 & 255] ^ ks[r++];
      const t3 = M0[s3 >>> 24] ^ M1[s0 >>> 16 & 255] ^ M2[s1 >>> 8 & 255] ^ M3[s2 & 255] ^ ks[r++];
      s0 = t0; s1 = t1; s2 = t2; s3 = t3;
    }
    const w = (p, q, x, y) => (SBOX[p >>> 24] << 24 | SBOX[q >>> 16 & 255] << 16 | SBOX[x >>> 8 & 255] << 8 | SBOX[y & 255]) ^ ks[r++];
    const o0 = w(s0, s1, s2, s3), o1 = w(s1, s2, s3, s0), o2 = w(s2, s3, s0, s1), o3 = w(s3, s0, s1, s2);
    out[o] = o0 >>> 24; out[o + 1] = o0 >>> 16; out[o + 2] = o0 >>> 8; out[o + 3] = o0;
    out[o + 4] = o1 >>> 24; out[o + 5] = o1 >>> 16; out[o + 6] = o1 >>> 8; out[o + 7] = o1;
    out[o + 8] = o2 >>> 24; out[o + 9] = o2 >>> 16; out[o + 10] = o2 >>> 8; out[o + 11] = o2;
    out[o + 12] = o3 >>> 24; out[o + 13] = o3 >>> 16; out[o + 14] = o3 >>> 8; out[o + 15] = o3;
  }
  const bswap = x => (x << 24 | (x & 0xff00) << 8 | (x >>> 8) & 0xff00 | x >>> 24) >>> 0;
  // CTR alla WinZip: contatore a 128 bit little-endian che parte da 1; lo stesso giro cifra e decifra
  function ctr(chiave) {
    const K = chiaveAes(chiave), ksBuf = new Uint8Array(16 * 64);
    let n = 0, pos = ksBuf.length, len = ksBuf.length;
    const ricarica = () => { for (let j = 0; j < 64; j++) { n++; blocco(K, bswap(n >>> 0), bswap(Math.floor(n / 4294967296) >>> 0), 0, 0, ksBuf, j * 16); } pos = 0; };
    return d => {
      const out = new Uint8Array(d.length);
      for (let i = 0; i < d.length;) {
        if (pos >= len) ricarica();
        const k = Math.min(len - pos, d.length - i);
        for (let j = 0; j < k; j++) out[i + j] = d[i + j] ^ ksBuf[pos + j];
        i += k; pos += k;
      }
      return out;
    };
  }

  /* ---------- SHA-1 a pezzi, HMAC, PBKDF2 ---------- */
  function sha1() {
    const H = new Int32Array([0x67452301, 0xEFCDAB89 | 0, 0x98BADCFE | 0, 0x10325476, 0xC3D2E1F0 | 0]), W = new Int32Array(80), buf = new Uint8Array(64);
    let bl = 0, tot = 0;
    const giro = (d, o) => {
      for (let i = 0; i < 16; i++) W[i] = d[o + 4 * i] << 24 | d[o + 4 * i + 1] << 16 | d[o + 4 * i + 2] << 8 | d[o + 4 * i + 3];
      for (let i = 16; i < 80; i++) { const x = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16]; W[i] = x << 1 | x >>> 31; }
      let a = H[0], b = H[1], c = H[2], e = H[3], f = H[4], i = 0, t = 0;
      for (; i < 20; i++) { t = ((a << 5 | a >>> 27) + ((b & c) | (~b & e)) + 0x5A827999 + f + W[i]) | 0; f = e; e = c; c = b << 30 | b >>> 2; b = a; a = t; }
      for (; i < 40; i++) { t = ((a << 5 | a >>> 27) + (b ^ c ^ e) + 0x6ED9EBA1 + f + W[i]) | 0; f = e; e = c; c = b << 30 | b >>> 2; b = a; a = t; }
      for (; i < 60; i++) { t = ((a << 5 | a >>> 27) + ((b & c) | (b & e) | (c & e)) - 0x70E44324 + f + W[i]) | 0; f = e; e = c; c = b << 30 | b >>> 2; b = a; a = t; }
      for (; i < 80; i++) { t = ((a << 5 | a >>> 27) + (b ^ c ^ e) - 0x359D3E2A + f + W[i]) | 0; f = e; e = c; c = b << 30 | b >>> 2; b = a; a = t; }
      H[0] += a; H[1] += b; H[2] += c; H[3] += e; H[4] += f;
    };
    const S = {
      agg(d) {
        let i = 0; tot += d.length;
        if (bl) { const k = Math.min(64 - bl, d.length); buf.set(d.subarray(0, k), bl); bl += k; i = k; if (bl === 64) { giro(buf, 0); bl = 0; } }
        for (; i + 64 <= d.length; i += 64) giro(d, i);
        if (i < d.length) { buf.set(d.subarray(i), 0); bl = d.length - i; }
        return S;
      },
      fine() {
        const bits = tot * 8, pad = new Uint8Array((bl < 56 ? 56 : 120) - bl + 8); pad[0] = 0x80;
        const dv = new DataView(pad.buffer); dv.setUint32(pad.length - 8, Math.floor(bits / 4294967296)); dv.setUint32(pad.length - 4, bits >>> 0);
        S.agg(pad);
        const out = new Uint8Array(20), o = new DataView(out.buffer); for (let i = 0; i < 5; i++) o.setInt32(4 * i, H[i]); return out;
      },
      copia() { const c = sha1(); c._set(H, buf, bl, tot); return c; },
      _set(h, b, l, t) { H.set(h); buf.set(b); bl = l; tot = t; },
    };
    return S;
  }
  // HMAC-SHA1 con gli stati interno ed esterno pronti (per PBKDF2 servono migliaia di giri)
  function hmacBase(chiave) {
    let k = chiave.length > 64 ? sha1().agg(chiave).fine() : chiave;
    const ip = new Uint8Array(64).fill(0x36), op = new Uint8Array(64).fill(0x5c);
    for (let i = 0; i < k.length; i++) { ip[i] ^= k[i]; op[i] ^= k[i]; }
    const I = sha1().agg(ip), O = sha1().agg(op);
    return () => { const s = I.copia(); return { agg(d) { s.agg(d); return this; }, fine() { return O.copia().agg(s.fine()).fine(); } }; };
  }
  function pbkdf2(pw, sale, giri, len) {
    const H = hmacBase(pw), out = new Uint8Array(len);
    for (let b = 1, o = 0; o < len; b++, o += 20) {
      const bi = new Uint8Array(sale.length + 4); bi.set(sale); bi[sale.length] = b >>> 24; bi[sale.length + 1] = b >>> 16; bi[sale.length + 2] = b >>> 8; bi[sale.length + 3] = b;
      let u = H().agg(bi).fine(); const t = u.slice();
      for (let i = 1; i < giri; i++) { u = H().agg(u).fine(); for (let j = 0; j < 20; j++) t[j] ^= u[j]; }
      out.set(t.subarray(0, Math.min(20, len - o)), o);
    }
    return out;
  }
  const casuali = n => crypto.getRandomValues(new Uint8Array(n));
  const te = new TextEncoder();
  // la password: solo caratteri che ogni programma legge allo stesso modo (lettere senza accenti, cifre, simboli comuni)
  const passwordValida = s => typeof s === 'string' && s.length > 0 && /^[\x20-\x7e]+$/.test(s);

  /* ---------- AES nello ZIP ---------- */
  const LUN = { 1: 16, 2: 24, 3: 32 };
  // chiavi derivate: cifratura, autenticazione, 2 byte di verifica della password
  function chiaviAes(pw, sale, forza) {
    const n = LUN[forza], d = pbkdf2(te.encode(pw), sale, 1000, 2 * n + 2);
    return { enc: d.subarray(0, n), auth: d.subarray(n, 2 * n), verifica: d.subarray(2 * n, 2 * n + 2) };
  }
  // cifratore: restituisce l'intestazione (sale + verifica), una funzione per i pezzi e la coda (10 byte di HMAC)
  function aesCifra(pw, forza = 3) {
    const sale = casuali(LUN[forza] / 2), K = chiaviAes(pw, sale, forza), x = ctr(K.enc), mac = hmacBase(K.auth)();
    const testa = new Uint8Array(sale.length + 2); testa.set(sale); testa.set(K.verifica, sale.length);
    return { testa, pezzo: d => { const c = x(d); mac.agg(c); return c; }, coda: () => mac.fine().subarray(0, 10) };
  }
  function aesDecifra(pw, forza, testa) {
    const sl = LUN[forza] / 2, K = chiaviAes(pw, testa.subarray(0, sl), forza);
    if (K.verifica[0] !== testa[sl] || K.verifica[1] !== testa[sl + 1]) return null;   // password sbagliata
    const x = ctr(K.enc), mac = hmacBase(K.auth)();
    return { pezzo: d => { mac.agg(d); return x(d); }, controlla: coda => { const m = mac.fine(); for (let i = 0; i < 10; i++) if (m[i] !== coda[i]) return false; return true; } };
  }
  // il campo extra 0x9901: versione (1 = con CRC, 2 = senza), «AE», forza, metodo vero
  function extraAes(versione, forza, metodo) {
    const b = new Uint8Array(11), d = new DataView(b.buffer);
    d.setUint16(0, 0x9901, true); d.setUint16(2, 7, true); d.setUint16(4, versione, true); b[6] = 0x41; b[7] = 0x45; b[8] = forza; d.setUint16(9, metodo, true);
    return b;
  }
  function leggiExtraAes(x) {
    for (let p = 0; p + 4 <= x.length;) {
      const id = x[p] | x[p + 1] << 8, n = x[p + 2] | x[p + 3] << 8;
      if (id === 0x9901 && n >= 7) return { versione: x[p + 4] | x[p + 5] << 8, forza: x[p + 8], metodo: x[p + 9] | x[p + 10] << 8 };
      p += 4 + n;
    }
    return null;
  }

  /* ---------- ZipCrypto («compatibile») ---------- */
  const TC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TC[n] = c >>> 0; }
  function zc(pw) {
    const k = new Uint32Array([0x12345678, 0x23456789, 0x34567890]);
    const agg = c => { k[0] = TC[(k[0] ^ c) & 255] ^ (k[0] >>> 8); k[1] = (Math.imul((k[1] + (k[0] & 255)) >>> 0, 134775813) + 1) >>> 0; k[2] = TC[(k[2] ^ (k[1] >>> 24)) & 255] ^ (k[2] >>> 8); };
    const byte = () => { const t = (k[2] | 2) & 0xffff; return (Math.imul(t, t ^ 1) >>> 8) & 255; };
    for (const c of te.encode(pw)) agg(c);
    return {
      cifra: d => { const o = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) { const p = d[i]; o[i] = p ^ byte(); agg(p); } return o; },
      decifra: d => { const o = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) { const p = d[i] ^ byte(); o[i] = p; agg(p); } return o; },
    };
  }
  // 12 byte d'intestazione: casuali, l'ultimo è il byte alto del CRC (serve a riconoscere la password)
  function zcCifra(pw, crc) {
    const z = zc(pw), h = casuali(12); h[11] = crc >>> 24;
    return { testa: z.cifra(h), pezzo: z.cifra, coda: () => new Uint8Array(0) };
  }
  function zcDecifra(pw, testa, controllo) {
    const z = zc(pw), h = z.decifra(testa);
    return h[11] === controllo ? { pezzo: z.decifra } : null;
  }

  // per la verifica dell'AES nei test: un blocco cifrato con la chiave data
  const _bloccoAes = (k, b) => { const out = new Uint8Array(16), w = i => (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0; blocco(chiaveAes(k), w(0), w(4), w(8), w(12), out, 0); return out; };
  return { aesCifra, aesDecifra, extraAes, leggiExtraAes, zcCifra, zcDecifra, passwordValida, LUN, _t: { sha1: d => sha1().agg(d).fine(), hmac: (k, d) => hmacBase(k)().agg(d).fine(), pbkdf2, bloccoAes: _bloccoAes, ctr } };
})();

/* =====================================================================
   ZIP: crea, dividi, estrai. Il motore.
   - Crea: file sciolti o cartelle diventano uno ZIP (o più ZIP sotto un peso, o in N parti); si comprime qui
     (deflate, in streaming), i file già compressi (foto, video, Office…) si salvano come sono.
   - Dividi: un archivio (anche di centinaia di MB o di più GB) diventa più ZIP, ognuno sotto un peso massimo (o in
     un numero di parti), e ognuno si apre da solo: non sono «volumi» da ricongiungere.
   - Estrai: si sfoglia l'archivio e si estraggono i file (anche con password), con percorsi resi sicuri.
   Come lavora:
   - legge solo la directory centrale (in fondo al file) e le intestazioni dei singoli file, con File.slice: il file
     intero non entra mai in memoria;
   - nella divisione i dati compressi si copiano così come sono (niente ricompressione): stessi byte, stesso CRC;
     i file già cifrati restano cifrati e apribili con la stessa password;
   - password: AES-256 o «compatibile» (vedi zipcifra.js), applicata ai dati compressi mentre si scrive la parte;
   - alla fine ogni parte si rilegge come ZIP e ogni file si decomprime (e si decifra) e si confronta con il suo CRC.
   Un file che da solo supera il peso massimo: se è salvato senza compressione si comprime; se è un PDF si divide
   in più PDF (pagine consecutive); altrimenti va da solo in una parte, e lo si dice.
   ===================================================================== */
const ZipDivisa = (() => {
  const u16 = (d, o) => d[o] | d[o + 1] << 8;
  const u32 = (d, o) => (d[o] | d[o + 1] << 8 | d[o + 2] << 16 | d[o + 3] << 24) >>> 0;
  const u64 = (d, o) => u32(d, o) + u32(d, o + 4) * 4294967296;
  const pezzo = async (blob, a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());
  const MAX32 = 0xFFFFFFFF, MAX16 = 0xFFFF;
  // «creato da» Unix (3) con i permessi soliti, come Info-ZIP, Python e macOS: con «MS-DOS» unzip di Debian/Ubuntu in
  // italiano (UTF-8) converte i nomi da CP437 anche col segno UTF-8 e scrive «Pratica ├и» al posto di «Pratica è»
  const VMADE = 3 << 8 | 20, EATTR_FILE = 0o100644 * 65536 + 0x20, EATTR_CARTELLA = 0o40755 * 65536 + 0x10;
  const errore = (msg, codice) => Object.assign(new Error(msg), { codice });

  /* ---------- CRC-32 (lo stesso dello ZIP), a otto byte per giro ---------- */
  const T = (() => {
    const t = new Uint32Array(256 * 8);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    for (let n = 0; n < 256; n++) for (let k = 1; k < 8; k++) t[k * 256 + n] = (t[(k - 1) * 256 + n] >>> 8) ^ t[t[(k - 1) * 256 + n] & 255];
    return t;
  })();
  function crcAgg(c, d) {
    c = ~c >>> 0; let i = 0; const n = d.length, n8 = n - (n & 7);
    for (; i < n8; i += 8) {
      const a = (c ^ (d[i] | d[i + 1] << 8 | d[i + 2] << 16 | d[i + 3] << 24)) >>> 0;
      c = T[1792 + (a & 255)] ^ T[1536 + (a >>> 8 & 255)] ^ T[1280 + (a >>> 16 & 255)] ^ T[1024 + (a >>> 24)] ^ T[768 + d[i + 4]] ^ T[512 + d[i + 5]] ^ T[256 + d[i + 6]] ^ T[d[i + 7]];
    }
    for (; i < n; i++) c = T[(c ^ d[i]) & 255] ^ (c >>> 8);
    return ~c >>> 0;
  }

  /* ---------- nomi: UTF-8 se lo dice il bit 11, altrimenti la codepage dei vecchi programmi (CP437) ---------- */
  const CP437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
  const td = new TextDecoder('utf-8', { fatal: true }), te = new TextEncoder();
  function nomeDi(b, utf8) {
    if (utf8) try { return td.decode(b); } catch { }
    let ascii = true; for (const x of b) if (x > 127) { ascii = false; break; }
    if (ascii) return String.fromCharCode(...b);
    if (!utf8) try { return td.decode(b); } catch { }   // molti programmi scrivono UTF-8 senza dirlo
    let s = ''; for (const x of b) s += x < 128 ? String.fromCharCode(x) : CP437[x - 128]; return s;
  }
  // campi «extra»: si tolgono quelli ZIP64 (0x0001), che si riscrivono secondo la parte nuova
  function senzaZip64(x) {
    if (!x.length) return x;
    const out = []; let o = 0;
    while (o + 4 <= x.length) { const id = u16(x, o), n = u16(x, o + 2); if (o + 4 + n > x.length) break; if (id !== 1) out.push(x.subarray(o, o + 4 + n)); o += 4 + n; }
    if (o !== x.length) return x.subarray(0, 0);   // campi malformati: meglio nessuno che uno rotto
    const r = new Uint8Array(out.reduce((a, p) => a + p.length, 0)); let k = 0; for (const p of out) { r.set(p, k); k += p.length; } return r;
  }

  /* ---------- lettura di uno ZIP ---------- */
  async function leggi(file, { onProg = null } = {}) {
    const N = file.size;
    if (N < 22) throw errore('non è un archivio ZIP (è troppo piccolo)', 'nonzip');
    const ini = await pezzo(file, 0, 4);
    const coda = await pezzo(file, Math.max(0, N - 65557), N), base = Math.max(0, N - 65557);
    let e = -1;
    for (let i = coda.length - 22; i >= 0; i--) if (coda[i] === 0x50 && coda[i + 1] === 0x4b && coda[i + 2] === 5 && coda[i + 3] === 6 && i + 22 + u16(coda, i + 20) <= coda.length) { e = i; break; }
    if (e < 0) {
      if (u32(ini, 0) === 0x08074b50 || u32(ini, 0) === 0x30304b50) throw errore('è il primo pezzo di un archivio diviso in volumi (.z01, .z02…): ricomponilo prima con il programma che l’ha creato', 'volumi');
      throw errore(u32(ini, 0) === 0x04034b50 ? 'l’archivio ZIP è incompleto o danneggiato (manca l’indice finale): forse il download non è finito' : 'non è un archivio ZIP', u32(ini, 0) === 0x04034b50 ? 'rotto' : 'nonzip');
    }
    const eocd = base + e;
    let disco = u16(coda, e + 4), discoCd = u16(coda, e + 6), nVoci = u16(coda, e + 10), cdSize = u32(coda, e + 12), cdOff = u32(coda, e + 16);
    const commento = coda.slice(e + 22, e + 22 + u16(coda, e + 20));
    let fineCd = eocd;
    if ((nVoci === MAX16 || cdSize === MAX32 || cdOff === MAX32) && e >= 20 && u32(coda, e - 20) === 0x07064b50) {
      const z = u64(coda, e - 12), zz = await pezzo(file, z, z + 56);
      if (u32(zz, 0) !== 0x06064b50) throw errore('l’indice ZIP64 dell’archivio è danneggiato', 'rotto');
      disco = u32(zz, 16); discoCd = u32(zz, 20); nVoci = u64(zz, 32); cdSize = u64(zz, 40); cdOff = u64(zz, 48); fineCd = z;
    }
    if (disco || discoCd) throw errore('è un archivio diviso in volumi (.z01, .z02…): ricomponilo prima con il programma che l’ha creato', 'volumi');
    // dati prima dell'archivio (autoestraenti .exe): gli offset si spostano di quanto serve
    const inizioCd = fineCd - cdSize, sposta = inizioCd - cdOff;
    if (inizioCd < 0 || sposta < 0) throw errore('l’indice dell’archivio ZIP è danneggiato', 'rotto');
    const cd = await pezzo(file, inizioCd, fineCd);
    const voci = [];
    let o = 0;
    for (let i = 0; i < nVoci; i++) {
      if (o + 46 > cd.length || u32(cd, o) !== 0x02014b50) throw errore('l’indice dell’archivio ZIP è danneggiato', 'rotto');
      const nl = u16(cd, o + 28), xl = u16(cd, o + 30), cl = u16(cd, o + 32);
      const v = { vMade: u16(cd, o + 4), vNeed: u16(cd, o + 6), flags: u16(cd, o + 8), method: u16(cd, o + 10), time: u16(cd, o + 12), date: u16(cd, o + 14),
        crc: u32(cd, o + 16), csize: u32(cd, o + 20), usize: u32(cd, o + 24), iattr: u16(cd, o + 36), eattr: u32(cd, o + 38), off: u32(cd, o + 42) };
      const nomeB = cd.slice(o + 46, o + 46 + nl), x = cd.subarray(o + 46 + nl, o + 46 + nl + xl);
      // ZIP64: i valori «pieni» stanno nel campo 0x0001, nell'ordine dimensione, compresso, posizione
      for (let p = 0; p + 4 <= x.length;) {
        const id = u16(x, p), n = u16(x, p + 2);
        if (id === 1) { let q = p + 4; if (v.usize === MAX32 && q + 8 <= p + 4 + n) { v.usize = u64(x, q); q += 8; } if (v.csize === MAX32 && q + 8 <= p + 4 + n) { v.csize = u64(x, q); q += 8; } if (v.off === MAX32 && q + 8 <= p + 4 + n) { v.off = u64(x, q); q += 8; } }
        p += 4 + n;
      }
      v.off += sposta;
      v.nomeB = nomeB; v.nome = nomeDi(nomeB, v.flags & 0x800); v.xC = senzaZip64(x.slice()); v.comm = cd.slice(o + 46 + nl + xl, o + 46 + nl + xl + cl);
      v.dir = /[\\/]$/.test(v.nome) && v.usize === 0; v.cifrato = !!(v.flags & 1); v.ord = i; v.fonte = file;
      voci.push(v); o += 46 + nl + xl + cl;
    }
    // le intestazioni locali: dove cominciano i dati e quali campi extra hanno (pochi byte per file, a gruppi)
    const G = 64;
    for (let i = 0; i < voci.length; i += G) {
      await Promise.all(voci.slice(i, i + G).map(async v => {
        const lh = await pezzo(file, v.off, v.off + 30);
        if (lh.length < 30 || u32(lh, 0) !== 0x04034b50) throw errore(`l’archivio è danneggiato vicino a «${v.nome}»`, 'rotto');
        const n = u16(lh, 26), m = u16(lh, 28);
        v.xL = senzaZip64(m ? await pezzo(file, v.off + 30 + n, v.off + 30 + n + m) : new Uint8Array(0));
        v.inizio = v.off + 30 + n + m;
        if (v.inizio + v.csize > N) throw errore(`l’archivio è incompleto: «${v.nome}» finisce oltre la fine del file`, 'rotto');
      }));
      onProg?.(Math.min(1, (i + G) / voci.length));
    }
    for (const v of voci) v.dati = () => v.fonte.slice(v.inizio, v.inizio + v.csize);
    return { voci, commento, nome: file.name, size: N };
  }

  /* ---------- file sciolti: compressione in streaming, con il CRC calcolato mentre si legge ---------- */
  const GIA_COMPRESSI = /\.(jpe?g|png|gif|webp|heic|heif|avif|mp4|m4v|mov|avi|mkv|webm|mp3|m4a|aac|ogg|opus|flac|zip|7z|rar|gz|tgz|bz2|xz|zst|docx|xlsx|pptx|docm|xlsm|pptm|odt|ods|odp|epub|jar|apk|p7m|p7s|dwfx)$/i;
  function dosTempo(ms) {
    const d = new Date(ms || Date.now()), y = Math.max(1980, Math.min(2107, d.getFullYear()));
    return { time: d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date: (y - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate() };
  }
  // comprime un Blob (deflate senza intestazioni, come nello ZIP); restituisce i dati compressi e il CRC dei dati in chiaro
  async function comprimi(blob, { comprimere = true, alto = null } = {}) {
    let crc = 0, letti = 0;
    const r = blob.stream().getReader();
    if (!comprimere) { for (;;) { const { done, value } = await r.read(); if (done) break; crc = crcAgg(crc, value); letti += value.length; alto?.(letti); } return { crc, dati: blob, method: 0, letti }; }
    const cs = new CompressionStream('deflate-raw'), w = cs.writable.getWriter(), fuori = new Response(cs.readable).blob();
    for (;;) { const { done, value } = await r.read(); if (done) break; crc = crcAgg(crc, value); letti += value.length; await w.write(value); alto?.(letti); }
    await w.close();
    return { crc, dati: await fuori, method: 8, letti };
  }
  function voceSciolta(nome, { mtime, cartella = false } = {}) {
    const { time, date } = dosTempo(mtime);
    const nomeB = te.encode(nome);
    return { nome, nomeB, vMade: VMADE, vNeed: 20, flags: 0x800, method: 0, time, date, crc: 0, csize: 0, usize: 0, iattr: 0, eattr: cartella ? EATTR_CARTELLA : EATTR_FILE, xC: new Uint8Array(0), xL: new Uint8Array(0), comm: new Uint8Array(0), dir: cartella, cifrato: false };
  }
  // file che i sistemi creano da soli e che nessuno vuole ricevere: anteprime di Windows, indici del Mac
  const diSistema = nome => { const p = String(nome).replace(/\\/g, '/'); const b = p.split('/').filter(Boolean).pop() || ''; return /(^|\/)__MACOSX\//.test(p) || /^(\.DS_Store|Thumbs\.db|ehthumbs\.db|desktop\.ini|\.localized)$/i.test(b) || /^\._/.test(b) || /^~\$/.test(b); };
  // prepara i file sciolti: { voci } come per uno ZIP. percorso(f): il percorso dentro l'archivio (cartelle comprese).
  // Comprime più file insieme (i core del dispositivo lavorano in parallelo); l'ordine resta quello dato.
  async function daFile(files, { percorso = f => f.name, onProg = null, annullato = () => false, escludiSistema = true } = {}) {
    const visti = new Map(), cartelle = new Set(), esclusi = [], lista = [];
    for (const f of files) {
      let p = String(percorso(f) || f.name).replace(/\\/g, '/').split('/').filter(s => s && s !== '.' && s !== '..').join('/') || 'file';
      if (escludiSistema && diSistema(p)) { esclusi.push(p); continue; }
      // nomi uguali: «nome (2).ext»
      const k = p.toLowerCase(); if (visti.has(k)) { const n = visti.get(k) + 1; visti.set(k, n); p = p.replace(/(\.[^./]+)?$/, m => ` (${n})${m}`); } else visti.set(k, 1);
      const parti = p.split('/'); for (let i = 1; i < parti.length; i++) cartelle.add(parti.slice(0, i).join('/') + '/');
      lista.push({ f, p });
    }
    const tot = lista.reduce((a, x) => a + x.f.size, 0) || 1, inCorso = new Map(); let fatto = 0, prossimo = 0;
    const voci = new Array(lista.length);
    const avanza = p => onProg?.(Math.min(1, (fatto + [...inCorso.values()].reduce((a, n) => a + n, 0)) / tot), p);
    const K = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    await Promise.all(Array.from({ length: Math.min(K, lista.length || 1) }, async () => {
      for (;;) {
        if (annullato()) throw errore('annullato', 'annullato');
        const i = prossimo++; if (i >= lista.length) return;
        const { f, p } = lista[i], v = voceSciolta(p, { mtime: f.lastModified });
        const compr = !GIA_COMPRESSI.test(p) && f.size > 64;
        inCorso.set(i, 0);
        const r = await comprimi(f, { comprimere: compr, alto: n => { inCorso.set(i, n); avanza(p); } });
        if (r.letti !== undefined && r.letti !== f.size) throw errore(`«${f.name}» non si è potuto leggere per intero: forse è stato spostato o modificato mentre lo leggevo`, 'lettura');
        // se la compressione non serve (meno del 3%), il file si salva com'è
        if (r.method === 8 && r.dati.size >= f.size * 0.97) { r.dati = f; r.method = 0; }
        Object.assign(v, { crc: r.crc, method: r.method, csize: r.dati.size, usize: f.size, vNeed: r.method === 8 ? 20 : 10, dati: (b => () => b)(r.dati) });
        voci[i] = v; inCorso.delete(i); fatto += f.size; avanza(p);
      }
    }));
    const dirs = [...cartelle].sort().map(c => Object.assign(voceSciolta(c, { cartella: true }), { vNeed: 10, dati: () => new Blob([]) }));
    const tutte = [...dirs, ...voci]; tutte.forEach((v, i) => { v.ord = i; });
    return { voci: tutte, commento: new Uint8Array(0), esclusi };
  }

  /* ---------- quanto pesa una voce dentro una parte (byte esatti) ---------- */
  const conDescr = v => !!(v.flags & 8) && v.cifrato;   // i file cifrati con descrittore lo tengono (la password si controlla sull'ora)
  const grande = v => v.csize >= MAX32 || v.usize >= MAX32;
  function costo(v, z64) {
    const big = z64 || grande(v);
    const loc = 30 + v.nomeB.length + v.xL.length + (big ? 20 : 0) + v.csize + (conDescr(v) ? (big ? 24 : 16) : 0);
    const cen = 46 + v.nomeB.length + v.xC.length + v.comm.length + (big ? 28 : 0);
    return loc + cen;
  }
  const fisso = (commento, z64) => 22 + commento.length + (z64 ? 76 : 0);

  /* ---------- il piano: quali file in quale parte ----------
     modo 'peso': ogni parte entro «limite» byte; i file si mettono nella prima parte dove stanno, nell'ordine
     dell'archivio (così le cartelle restano vicine e le parti sono poche). modo 'parti': N parti di peso simile.
     Le voci «cartella» vanno nella parte dei loro file; le cartelle vuote nella prima. */
  // le voci «cartella» che contengono v (quelle che esistono nell'archivio)
  function antenatiDi(voci) {
    const dirs = new Map(voci.filter(v => v.dir).map(v => [v.nome.replace(/\\/g, '/'), v]));
    return { dirs, di: v => { const p = v.nome.replace(/\\/g, '/').split('/'), r = []; for (let i = 1; i < p.length; i++) { const d = dirs.get(p.slice(0, i).join('/') + '/'); if (d) r.push(d); } return r; } };
  }
  // una voce che da sola (con le sue cartelle) supera il peso massimo di una parte
  const daSola = (arch, z64, A) => v => fisso(arch.commento, z64) + costo(v, z64) + A.di(v).reduce((a, d) => a + costo(d, z64), 0) > arch._L;
  function piano(arch, { modo = 'peso', limite = 30e6, parti: nParti = 2 } = {}) {
    const tutte = arch.voci, files = tutte.filter(v => !v.dir), { dirs, di: antenati } = antenatiDi(tutte);
    const totale = tutte.reduce((a, v) => a + v.csize, 0);
    const z64 = (modo === 'peso' ? limite : totale) >= 4e9 || tutte.length >= MAX16;
    const base = fisso(arch.commento, z64), L = modo === 'peso' ? limite - 76 : Infinity;   // 76: l'indice ZIP64 se una parte avesse più di 65.535 file
    const nuova = () => ({ voci: new Set(), size: base, oltre: false });
    const aggiunta = (P, v) => costo(v, z64) + antenati(v).reduce((a, d) => a + (P.voci.has(d) ? 0 : costo(d, z64)), 0);
    const metti = (P, v) => { for (const d of antenati(v)) if (!P.voci.has(d)) { P.voci.add(d); P.size += costo(d, z64); } P.voci.add(v); P.size += costo(v, z64); };
    const P = [], fuori = [];
    if (modo === 'parti') {
      const n = Math.max(1, Math.min(nParti | 0, files.length || 1));
      for (let i = 0; i < n; i++) P.push(nuova());
      // dal più grande al più piccolo, ognuno nella parte più leggera
      for (const v of [...files].sort((a, b) => costo(b, z64) - costo(a, z64) || a.ord - b.ord)) { let m = P[0]; for (const q of P) if (q.size + aggiunta(q, v) < m.size + aggiunta(m, v)) m = q; metti(m, v); }
    } else {
      for (const v of files) {
        const inc0 = aggiunta(nuova(), v);
        if (base + inc0 > L) { const q = nuova(); metti(q, v); q.oltre = true; P.push(q); fuori.push(v); continue; }
        let messo = false;
        for (const q of P) if (!q.oltre && q.size + aggiunta(q, v) <= L) { metti(q, v); messo = true; break; }
        if (!messo) { const q = nuova(); metti(q, v); P.push(q); }
      }
    }
    // cartelle vuote (o senza file in nessuna parte): nella prima
    const usate = new Set(); for (const q of P) for (const v of q.voci) usate.add(v);
    if (!P.length) P.push(nuova());
    const prima = P.find(q => !q.oltre) || P[0];
    for (const d of dirs.values()) if (!usate.has(d)) { prima.voci.add(d); prima.size += costo(d, z64); }
    const parti = P.filter(q => q.voci.size).map(q => ({ voci: [...q.voci].sort((a, b) => a.ord - b.ord), size: q.size, oltre: q.oltre, nFile: [...q.voci].filter(v => !v.dir).length }));
    return { parti, fuori, z64, limite, modo, totale };
  }

  /* ---------- password: ogni file (non già cifrato) diventa la sua versione protetta ----------
     Qui si calcola solo com'è fatta (peso esatto, campi): i dati si cifrano quando si scrive la parte.
     AES: metodo 99 + campo 0x9901, 28 byte in più (sale 16, verifica 2, controllo 10); AE-1 (con CRC) tranne i file
     sotto i 20 byte (AE-2, come prescrive WinZip: il CRC di un file minuscolo direbbe troppo sul contenuto).
     Compatibile: 12 byte d'intestazione in più. */
  const OLTRE = { aes: 28 + 22, compatibile: 12 };   // byte in più per file (dati + campi extra locale e centrale)
  function senzaAes(x) { const out = []; for (let p = 0; p + 4 <= x.length;) { const id = u16(x, p), n = u16(x, p + 2); if (id !== 0x9901) out.push(x.subarray(p, p + 4 + n)); p += 4 + n; } const r = new Uint8Array(out.reduce((a, q) => a + q.length, 0)); let k = 0; for (const q of out) { r.set(q, k); k += q.length; } return r; }
  const unisci = (a, b) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
  function proteggi(arch, cif) {
    if (!cif?.password) return arch;
    const voci = arch.voci.map(v => {
      if (v.dir || v.cifrato) return v;
      if (cif.tipo === 'compatibile') return Object.assign({}, v, { flags: (v.flags | 1) & ~8, csize: v.csize + 12, vNeed: Math.max(v.vNeed & 0xff, 20) | (v.vNeed & 0xff00), cifrato: true, _cif: { cif, orig: v } });
      const ver = v.usize < 20 ? 2 : 1, ex = ZipCifra.extraAes(ver, 3, v.method);
      return Object.assign({}, v, { method: 99, flags: (v.flags | 1) & ~8, csize: v.csize + 28, crc: ver === 2 ? 0 : v.crc, vNeed: 51 | (v.vNeed & 0xff00),
        xL: unisci(senzaAes(v.xL), ex), xC: unisci(senzaAes(v.xC), ex), cifrato: true, _cif: { cif, orig: v, ver } });
    });
    return Object.assign({}, arch, { voci });
  }
  // i dati cifrati di una voce protetta (esattamente csize byte)
  async function cifrati(v, annullato) {
    const { cif, orig } = v._cif;
    const c = cif.tipo === 'compatibile' ? ZipCifra.zcCifra(cif.password, orig.crc) : ZipCifra.aesCifra(cif.password, 3);
    const pezzi = [c.testa], r = orig.dati().stream().getReader();
    for (;;) { if (annullato?.()) { r.cancel().catch(() => { }); throw errore('annullato', 'annullato'); } const { done, value } = await r.read(); if (done) break; pezzi.push(c.pezzo(value)); }
    pezzi.push(c.coda());
    const b = new Blob(pezzi);
    if (b.size !== v.csize) throw errore(`«${v.nome}»: errore interno nella cifratura`, 'interno');
    return b;
  }

  /* ---------- la parte: intestazioni nuove + fette dei dati originali ---------- */
  async function scrivi(voci, commento, z64, { annullato = null, onProg = null } = {}) {
    const pezzi = []; let pos = 0; const cen = [];
    const B = n => { const b = new Uint8Array(n), dv = new DataView(b.buffer); return { b, dv }; };
    const daCifrare = voci.filter(v => v._cif), totC = daCifrare.reduce((a, v) => a + v.csize, 0) || 1; let fattoC = 0;
    for (const v of voci) {
      const dati = v._cif ? await cifrati(v, annullato) : v.dati();
      if (v._cif) { fattoC += v.csize; onProg?.(fattoC / totC); }
      const big = z64 || grande(v), descr = conDescr(v), off = pos;
      const flags = descr ? v.flags : v.flags & ~8, vNeed = Math.max(v.vNeed & 0xff, big ? 45 : 10) | (v.vNeed & 0xff00);
      const x64L = big ? 20 : 0, { b: lh, dv: l } = B(30 + v.nomeB.length + x64L + v.xL.length);
      l.setUint32(0, 0x04034b50, true); l.setUint16(4, vNeed, true); l.setUint16(6, flags, true); l.setUint16(8, v.method, true); l.setUint16(10, v.time, true); l.setUint16(12, v.date, true);
      l.setUint32(14, descr ? 0 : v.crc, true); l.setUint32(18, big ? MAX32 : descr ? 0 : v.csize, true); l.setUint32(22, big ? MAX32 : descr ? 0 : v.usize, true);
      l.setUint16(26, v.nomeB.length, true); l.setUint16(28, x64L + v.xL.length, true); lh.set(v.nomeB, 30);
      if (big) { const q = 30 + v.nomeB.length; l.setUint16(q, 1, true); l.setUint16(q + 2, 16, true); l.setBigUint64(q + 4, BigInt(descr ? 0 : v.usize), true); l.setBigUint64(q + 12, BigInt(descr ? 0 : v.csize), true); }
      lh.set(v.xL, 30 + v.nomeB.length + x64L);
      pezzi.push(lh, dati); pos += lh.length + v.csize;
      if (descr) { const { b: dd, dv: d } = B(big ? 24 : 16); d.setUint32(0, 0x08074b50, true); d.setUint32(4, v.crc, true); if (big) { d.setBigUint64(8, BigInt(v.csize), true); d.setBigUint64(16, BigInt(v.usize), true); } else { d.setUint32(8, v.csize, true); d.setUint32(12, v.usize, true); } pezzi.push(dd); pos += dd.length; }
      const x64C = big ? 28 : 0, { b: ch, dv: c } = B(46 + v.nomeB.length + x64C + v.xC.length + v.comm.length);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, v.vMade, true); c.setUint16(6, vNeed, true); c.setUint16(8, flags, true); c.setUint16(10, v.method, true); c.setUint16(12, v.time, true); c.setUint16(14, v.date, true);
      c.setUint32(16, v.crc, true); c.setUint32(20, big ? MAX32 : v.csize, true); c.setUint32(24, big ? MAX32 : v.usize, true);
      c.setUint16(28, v.nomeB.length, true); c.setUint16(30, x64C + v.xC.length, true); c.setUint16(32, v.comm.length, true); c.setUint16(34, 0, true); c.setUint16(36, v.iattr, true); c.setUint32(38, v.eattr, true); c.setUint32(42, big ? MAX32 : off, true);
      ch.set(v.nomeB, 46);
      if (big) { const q = 46 + v.nomeB.length; c.setUint16(q, 1, true); c.setUint16(q + 2, 24, true); c.setBigUint64(q + 4, BigInt(v.usize), true); c.setBigUint64(q + 12, BigInt(v.csize), true); c.setBigUint64(q + 20, BigInt(off), true); }
      ch.set(v.xC, 46 + v.nomeB.length + x64C); ch.set(v.comm, 46 + v.nomeB.length + x64C + v.xC.length);
      cen.push(ch);
    }
    const cdOff = pos, cdSize = cen.reduce((a, x) => a + x.length, 0);
    pezzi.push(...cen); pos += cdSize;
    const servono64 = z64 || voci.length >= MAX16 || cdOff >= MAX32 || cdSize >= MAX32 || voci.some(grande);
    if (servono64) {
      const { b: z, dv: d } = B(76);
      d.setUint32(0, 0x06064b50, true); d.setBigUint64(4, 44n, true); d.setUint16(12, 45, true); d.setUint16(14, 45, true); d.setUint32(16, 0, true); d.setUint32(20, 0, true);
      d.setBigUint64(24, BigInt(voci.length), true); d.setBigUint64(32, BigInt(voci.length), true); d.setBigUint64(40, BigInt(cdSize), true); d.setBigUint64(48, BigInt(cdOff), true);
      d.setUint32(56, 0x07064b50, true); d.setUint32(60, 0, true); d.setBigUint64(64, BigInt(pos), true); d.setUint32(72, 1, true);
      pezzi.push(z); pos += 76;
    }
    const { b: e, dv: d } = B(22 + commento.length);
    d.setUint32(0, 0x06054b50, true); d.setUint16(8, Math.min(voci.length, MAX16), true); d.setUint16(10, Math.min(voci.length, MAX16), true);
    d.setUint32(12, servono64 ? MAX32 : cdSize, true); d.setUint32(16, servono64 ? MAX32 : cdOff, true); d.setUint16(20, commento.length, true); e.set(commento, 22);
    pezzi.push(e);
    return new Blob(pezzi, { type: 'application/zip' });
  }

  /* ---------- file che da soli non stanno nel peso massimo ---------- */
  async function inChiaro(v) {
    if (v.method === 0) return new Uint8Array(await v.dati().arrayBuffer());
    if (v.method !== 8) throw errore('metodo di compressione non supportato', 'metodo');
    return new Uint8Array(await new Response(v.dati().stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  // ricomprime un file salvato senza compressione; null se non è possibile
  async function ricomprimi(v) {
    if (v.method !== 0 || v.cifrato || v.usize < 1024) return null;
    const r = await comprimi(v.dati()); if (r.crc !== v.crc) throw errore(`«${v.nome}» è danneggiato nell’archivio (il controllo CRC non torna)`, 'crc');
    if (r.dati.size >= v.csize * 0.97) return null;
    return Object.assign({}, v, { method: 8, csize: r.dati.size, vNeed: Math.max(v.vNeed & 0xff, 20) | (v.vNeed & 0xff00), flags: v.flags & ~8, dati: () => r.dati, ricompresso: true });
  }
  // divide un PDF in più PDF di pagine consecutive, ognuno entro «max» byte. null se non è un PDF che si può dividere
  async function dividiPdf(v, max, { annullato = () => false, onProg = null } = {}) {
    if (v.cifrato || typeof PDFLib === 'undefined') return null;
    const bytes = await inChiaro(v);
    if (crcAgg(0, bytes) !== v.crc) throw errore(`«${v.nome}» è danneggiato nell’archivio (il controllo CRC non torna)`, 'crc');
    let src; try { src = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false }); } catch { return null; }
    const N = src.getPageCount(); if (N < 2) return null;
    const salva = async (a, b) => { const d = await PDFLib.PDFDocument.create(); const pp = await d.copyPages(src, Array.from({ length: b - a }, (_, i) => a + i)); pp.forEach(p => d.addPage(p)); try { d.setTitle(src.getTitle() || ''); } catch { } return d.save({ useObjectStreams: true }); };
    const pezzi = []; let a = 0, stima = Math.max(1, Math.floor(N * max / bytes.length * 0.9));
    while (a < N) {
      if (annullato()) throw errore('annullato', 'annullato');
      let k = Math.min(stima, N - a), out = await salva(a, a + k), giri = 0;
      while (out.length > max && k > 1 && giri++ < 12) { k = Math.max(1, Math.min(k - 1, Math.floor(k * max / out.length * 0.95))); out = await salva(a, a + k); }
      // se c'è margine, prova ad allungare (un passo)
      if (out.length < max * 0.8 && a + k < N) { const k2 = Math.min(N - a, Math.max(k + 1, Math.floor(k * max / out.length * 0.95))); const o2 = await salva(a, a + k2); if (o2.length <= max) { k = k2; out = o2; } }
      pezzi.push({ da: a + 1, a: a + k, bytes: out }); a += k; stima = k;
      onProg?.(a / N);
    }
    if (pezzi.length < 2) return null;
    const stem = v.nome.replace(/\.pdf$/i, ''), m = pezzi.length;
    const out = [];
    for (const [i, p] of pezzi.entries()) {
      const nome = `${stem} (parte ${i + 1} di ${m}).pdf`, blob = new Blob([p.bytes], { type: 'application/pdf' });
      const r = await comprimi(blob), usa = r.dati.size < blob.size * 0.97 ? r : { crc: r.crc, dati: blob, method: 0 };
      out.push(Object.assign(voceSciolta(nome), { time: v.time, date: v.date, crc: usa.crc, method: usa.method, csize: usa.dati.size, usize: blob.size, vNeed: usa.method === 8 ? 20 : 10, dati: (b => () => b)(usa.dati), daPdf: { nome: v.nome, da: p.da, a: p.a, pagine: N } }));
    }
    return out;
  }
  // sistema i file troppo grandi prima del piano; restituisce l'archivio aggiornato e cosa è successo a ciascuno
  async function sistemaGrandi(arch, { limite, dividiPdf: siPdf = true, annullato = () => false, onProg = null, oltre = 0 } = {}) {
    // oltre: i byte che la password aggiungerà a ogni file (il file deve stare nel limite anche dopo)
    limite -= oltre;
    const z64 = limite >= 4e9 || arch.voci.length >= MAX16, base = fisso(arch.commento, z64) + 76;
    const A = antenatiDi(arch.voci), sola = daSola(Object.assign({}, arch, { _L: limite - 76 }), z64, A);
    const troppo = v => !v.dir && sola(v);
    const grandi = arch.voci.filter(troppo); if (!grandi.length) return { arch, esiti: [] };
    const esiti = [], nuove = [];
    for (const [i, v] of grandi.entries()) {
      onProg?.(i / grandi.length, v.nome);
      let sost = null, come = 'solo';
      const rc = await ricomprimi(v);
      if (rc && !troppo(rc)) { sost = [rc]; come = 'ricompresso'; }
      else if (siPdf && /\.pdf$/i.test(v.nome)) {
        const pp = await dividiPdf(rc || v, limite - base - 2 * (30 + 46 + 48 + v.nomeB.length + 24) - A.di(v).reduce((a, d) => a + costo(d, z64), 0), { annullato, onProg: f => onProg?.((i + f) / grandi.length, v.nome) });
        if (pp) { sost = pp; come = 'pdf'; }
      }
      esiti.push({ voce: v, come, nuove: sost });
      if (sost) nuove.push([v, sost]);
    }
    if (!nuove.length) return { arch, esiti };
    const mappa = new Map(nuove), voci = [];
    for (const v of arch.voci) { if (mappa.has(v)) voci.push(...mappa.get(v)); else voci.push(v); }
    voci.forEach((v, i) => { v.ord = i; });
    return { arch: Object.assign({}, arch, { voci }), esiti };
  }

  /* ---------- aprire un file dell'archivio: decifra (se serve), decomprime, controlla CRC e lunghezza ----------
     Restituisce un ReadableStream dei dati in chiaro; se qualcosa non torna, lo stream finisce con un errore
     (codice 'password' se manca o è sbagliata, 'metodo' se la compressione non è supportata, 'crc' se il file non
     torna uguale all'originale). */
  const METODI = { 1: 'Shrink', 6: 'Implode', 9: 'Deflate64', 12: 'BZip2', 14: 'LZMA', 93: 'Zstandard', 95: 'XZ', 96: 'JPEG', 97: 'WavPack', 98: 'PPMd' };
  const nonSupportato = m => errore(`è compresso con un metodo che il browser non sa aprire (${METODI[m] || 'metodo ' + m}): aprilo con 7-Zip`, 'metodo');
  const trasforma = (f, fine) => new TransformStream({ transform(c, ctl) { ctl.enqueue(f(c)); }, async flush(ctl) { if (fine) { const e = await fine(); if (e) ctl.error(e); } } });
  // la voce richiede una password?
  const serveP = v => !v.dir && v.cifrato;
  async function apri(v, { password = '' } = {}) {
    const dati = v.dati();
    let metodo = v.method, controllaCrc = true, s;
    if (v.cifrato) {
      if (v.flags & 0x40) throw errore('usa la cifratura «forte» di PKWARE, che si apre solo con PKZIP', 'metodo');
      if (!password) throw errore('serve la password', 'password');
      if (v.method === 99) {
        const ae = ZipCifra.leggiExtraAes(v.xL) || ZipCifra.leggiExtraAes(v.xC);
        if (!ae || !ZipCifra.LUN[ae.forza]) throw errore('usa una cifratura che non conosco', 'metodo');
        const sl = ZipCifra.LUN[ae.forza] / 2, n = v.csize;
        if (n < sl + 12) throw errore('è danneggiato nell’archivio', 'crc');
        const testa = await pezzo(dati, 0, sl + 2), dec = ZipCifra.aesDecifra(password, ae.forza, testa);
        if (!dec) throw errore('la password non è giusta', 'password');
        metodo = ae.metodo; controllaCrc = ae.versione !== 2;
        if (metodo !== 0 && metodo !== 8) throw nonSupportato(metodo);
        s = dati.slice(sl + 2, n - 10).stream().pipeThrough(trasforma(dec.pezzo, async () => dec.controlla(await pezzo(dati, n - 10, n)) ? null : errore('non torna uguale all’originale (password sbagliata o file danneggiato)', 'crc')));
      } else {
        if (v.csize < 12) throw errore('è danneggiato nell’archivio', 'crc');
        const dec = ZipCifra.zcDecifra(password, await pezzo(dati, 0, 12), v.flags & 8 ? (v.time >>> 8) & 255 : v.crc >>> 24);
        if (!dec) throw errore('la password non è giusta', 'password');
        s = dati.slice(12).stream().pipeThrough(trasforma(dec.pezzo));
      }
    } else s = dati.stream();
    if (metodo === 8) s = s.pipeThrough(new DecompressionStream('deflate-raw'));
    else if (metodo !== 0) throw nonSupportato(metodo);
    let crc = 0, n = 0;
    return s.pipeThrough(new TransformStream({
      transform(c, ctl) { crc = crcAgg(crc, c); n += c.length; ctl.enqueue(c); },
      flush(ctl) { if (n !== v.usize || (controllaCrc && crc !== v.crc)) ctl.error(errore(v.cifrato ? 'non torna uguale all’originale (password sbagliata o file danneggiato)' : 'non torna uguale all’originale: l’archivio è danneggiato', 'crc')); },
    }));
  }
  // prova la password su un file cifrato senza leggerlo tutto (AES: 2 byte di verifica; compatibile: 1 byte, 1 su 256 passa per caso)
  async function provaPassword(v, password) {
    if (!serveP(v)) return true;
    try {
      if (v.method === 99) { const ae = ZipCifra.leggiExtraAes(v.xL) || ZipCifra.leggiExtraAes(v.xC); if (!ae || !ZipCifra.LUN[ae.forza]) return true; return !!ZipCifra.aesDecifra(password, ae.forza, await pezzo(v.dati(), 0, ZipCifra.LUN[ae.forza] / 2 + 2)); }
      return !!ZipCifra.zcDecifra(password, await pezzo(v.dati(), 0, 12), v.flags & 8 ? (v.time >>> 8) & 255 : v.crc >>> 24);
    } catch { return false; }
  }
  // legge tutto lo stream (il controllo è nella coda); restituisce il numero di byte
  async function consuma(stream, onByte) { const r = stream.getReader(); let n = 0; for (;;) { const { done, value } = await r.read(); if (done) return n; n += value.length; onByte?.(value.length); } }

  /* ---------- controllo: ogni parte si rilegge come ZIP e ogni file torna con il suo CRC ----------
     nostri[i]: il file i-esimo l'abbiamo cifrato noi con «password» (si controlla anche quello); gli altri file cifrati
     (già protetti nell'originale) si contano come copiati così come sono. */
  async function verifica(blob, { onProg = null, annullato = () => false, password = '', nostri = [] } = {}) {
    const a = await leggi(blob);
    const tot = a.voci.reduce((s, v) => s + v.csize, 0) || 1; let fatto = 0;
    const esito = { voci: a.voci.length, file: a.voci.filter(v => !v.dir).length, controllati: 0, cifrati: 0, altri: 0, errori: [] };
    for (const [i, v] of a.voci.entries()) {
      if (annullato()) throw errore('annullato', 'annullato');
      if (v.dir) continue;
      if (v.cifrato && !(password && nostri[i])) { esito.cifrati++; fatto += v.csize; continue; }
      try { await consuma(await apri(v, { password })); esito.controllati++; }
      catch (e) { if (e?.codice === 'metodo' && !nostri[i]) esito.altri++; else esito.errori.push(v.nome); }
      fatto += v.csize; onProg?.(fatto / tot);
    }
    return esito;
  }

  /* ---------- estrarre: percorsi sicuri (niente «..», niente percorsi assoluti, nomi validi su Windows) ---------- */
  const RISERVATI = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
  function percorsoSicuro(nome) {
    const parti = String(nome).replace(/\\/g, '/').replace(/^[a-z]:/i, '').split('/')
      .filter(x => x && x !== '.' && x !== '..')
      .map(x => { let y = x.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, ''); if (!y) y = '_'; if (RISERVATI.test(y)) y = '_' + y; return y.slice(0, 200); });
    return parti.join('/');
  }

  const nomeParte = (base, i, n) => `${base} (parte ${i} di ${n}).zip`;
  return { leggi, daFile, piano, scrivi, proteggi, OLTRE, sistemaGrandi, verifica, apri, provaPassword, consuma, serveP, percorsoSicuro, diSistema, costo, nomeParte, crc32: d => crcAgg(0, d), _t: { comprimi, ricomprimi, dividiPdf, nomeDi } };
})();


/* =====================================================================
   file360 · Cartella ZIP: la finestra che si apre con «Apri con file360» su un archivio .zip.
   Leggera (non carica tutto file360): l'archivio si sfoglia come una cartella del computer, con colonne, ordinamento,
   ricerca, anteprima e archivi dentro archivi; da qui si estrae:
   - «Estrai qui»: nella cartella dove sta lo ZIP;
   - «Estrai in “Nome”»: in una nuova cartella con il nome dell'archivio, accanto allo ZIP;
   - «Estrai…»: scegli cosa (tutto, i selezionati, per tipo, per dimensione, per nome), dove, se tenere le cartelle e
     cosa fare dei file che esistono già.
   Il browser non dice a una pagina in che cartella sta un file: la prima volta in una cartella la finestra di scelta si
   apre già lì e basta confermare; la cartella poi si ricorda (con il permesso dato), e le volte dopo «Estrai qui» parte
   subito. Ogni file si estrae in streaming (anche archivi di più GB) e si controlla con il suo CRC; un file non riuscito
   non resta a metà. Nessun file lascia il computer.
   Usa il motore ZIP di file360 (zipdivisa.js, zipcifra.js), le icone (ICONS) e lo stile del sito.
   ===================================================================== */
const Cartella = (() => {
  const Z = ZipDivisa;
  const $ = s => document.querySelector(s);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  const ic = (n, s = 18, sw = 1.9) => h('span', { class: 'ic', html: `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>` });
  const peso = n => n >= 1e9 ? (n / 1e9).toFixed(2).replace('.', ',') + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' kB' : n + ' byte';
  const plur = (n, a, b) => `${n.toLocaleString('it-IT')} ${n === 1 ? a : b}`;
  const ext = n => (String(n).match(/\.([a-z0-9]{1,6})$/i)?.[1] || '').toLowerCase();
  const stem = n => String(n).replace(/\.[^.]+$/, '') || n;
  const pausa = () => new Promise(r => setTimeout(r, 0));
  // quanto lo ZIP fa risparmiare (come la colonna «Rapporto» di Esplora file); niente se il file non si è ridotto
  const risp = (n, pre) => { if (!n.size) return ''; const r = Math.round((1 - n.csize / n.size) * 100); return r >= 1 ? pre + r + '%' : ''; };
  const FS = typeof window.showDirectoryPicker === 'function';

  /* ---------- tipi: etichetta, gruppo per i filtri, colore ---------- */
  const TIPI = [
    ['pdf', 'Documento PDF', 'pdf', ['pdf']],
    ['img', 'Immagine', 'img', ['jpg', 'jpeg', 'jfif', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif', 'svg']],
    ['doc', 'Documento Word', 'doc', ['docx', 'doc', 'odt', 'rtf', 'pages']],
    ['xls', 'Foglio di calcolo', 'xls', ['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'numbers']],
    ['ppt', 'Presentazione', 'ppt', ['pptx', 'ppt', 'odp', 'key']],
    ['txt', 'Testo', 'txt', ['txt', 'md', 'log', 'json', 'xml', 'html', 'htm', 'css', 'js', 'ini', 'cfg', 'yml', 'yaml']],
    ['xml', 'Fattura o dati XML', 'txt', ['xbrl']],
    ['firma', 'File firmato', 'firma', ['p7m', 'p7s', 'tsd', 'm7m']],
    ['media', 'Audio', 'media', ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac', 'aac']],
    ['media', 'Video', 'media', ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi']],
    ['arch', 'Archivio', 'arch', ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz']],
    ['exe', 'Programma', 'altro', ['exe', 'msi', 'bat', 'cmd', 'ps1', 'dmg', 'apk']],
  ];
  const PER_EXT = new Map(); for (const [c, l, g, es] of TIPI) for (const e of es) PER_EXT.set(e, { c, l, g });
  const GRUPPI = { pdf: 'PDF', img: 'Immagini', doc: 'Word', xls: 'Fogli di calcolo', ppt: 'Presentazioni', txt: 'Testo e dati', firma: 'Firmati', media: 'Audio e video', arch: 'Archivi', altro: 'Altri' };
  const tipo = n => n.dir ? { c: 'dir', l: 'Cartella', g: 'dir' } : PER_EXT.get(ext(n.nome)) || { c: 'altro', l: ext(n.nome) ? 'File ' + ext(n.nome).toUpperCase() : 'File', g: 'altro' };
  const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff',
    txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', xml: 'application/xml', html: 'text/html', htm: 'text/html', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg',
    mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
  const mime = n => MIME[ext(n)] || 'application/octet-stream';

  /* ---------- l'archivio come albero ---------- */
  const dosData = v => { const d = v.date, t = v.time; if (!d) return null; const x = new Date(1980 + (d >> 9), ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2); return isNaN(x) ? null : x; };
  function nodo(nome, path, dir, padre) { return { nome, path, dir, padre, figli: dir ? new Map() : null, v: null, size: 0, csize: 0, t: null, nFile: 0, sistema: false }; }
  function albero(voci) {
    const root = nodo('', '', true, null);
    for (const v of voci) {
      const parti = String(v.nome).replace(/\\/g, '/').split('/').filter(x => x && x !== '.' && x !== '..');
      if (!parti.length) continue;
      let n = root;
      parti.forEach((p, i) => {
        const ultimo = i === parti.length - 1;
        let c = n.figli.get(p);
        if (!c || (!c.dir && !ultimo)) { c = nodo(p, (n.path ? n.path + '/' : '') + p, !ultimo || v.dir, n); n.figli.set(p, c); }
        if (ultimo) { if (v.dir) c.t = dosData(v); else { c.v = v; c.size = v.usize; c.csize = v.csize; c.t = dosData(v); } }
        n = c;
      });
    }
    const marca = n => { n.sistema = !!n.path && Z.diSistema(n.path + (n.dir ? '/' : '')); if (n.dir) for (const c of n.figli.values()) marca(c); };
    marca(root);
    // i conteggi e i pesi delle cartelle non contano i file di sistema (__MACOSX, .DS_Store…): non sono file dell'utente
    const somma = n => { if (!n.dir) { n.nFile = n.sistema ? 0 : 1; return; } n.size = 0; n.csize = 0; n.nFile = 0; for (const c of n.figli.values()) { somma(c); if (c.sistema) continue; n.size += c.size; n.csize += c.csize; n.nFile += c.nFile; if (!n.t || (c.t && c.t > n.t)) n.t = c.t || n.t; } };
    somma(root);
    return root;
  }
  const fileSotto = (n, out = []) => { if (!n.dir) out.push(n); else for (const c of n.figli.values()) fileSotto(c, out); return out; };

  /* ---------- stato ---------- */
  const st = {
    archivi: [],    // { nome, file, handle, radice, voci, cifrati, pila: [{ nome, radice, voci, file }] }
    a: null,        // l'archivio mostrato
    cwd: null, dietro: [], avanti: [],
    sel: new Set(), ancora: -1, fuoco: -1,
    ordine: { k: 'nome', dir: 1 }, cerca: '', sistema: false, lato: false,
    pw: '', pwOk: null, lavoro: null, proposta: null,
  };
  const corr = () => st.a?.pila.length ? st.a.pila[st.a.pila.length - 1] : st.a;

  /* ---------- aprire ---------- */
  async function apri(fonte, { handle = null, aggiungi = false } = {}) {
    const file = fonte instanceof Blob ? fonte : await fonte.getFile();
    stato(`Apro «${file.name}»…`);
    let arch;
    try { arch = await Z.leggi(file); }
    catch (e) { errore(`«${file.name}» non si apre: ${e.message}`); return; }
    const a = { nome: file.name, file, handle: handle || (fonte instanceof Blob ? null : fonte), voci: arch.voci, radice: albero(arch.voci), cifrati: arch.voci.some(v => Z.serveP(v)), pila: [] };
    if (!aggiungi) st.archivi = [];
    st.archivi.push(a); mostra(a);
  }
  function mostra(a) {
    st.a = a; st.cwd = corr().radice; st.dietro = []; st.avanti = []; st.sel.clear(); st.ancora = -1; st.fuoco = -1; st.cerca = ''; st.pw = ''; st.pwOk = null;
    document.title = a.nome + ' · file360';
    disegna();
  }
  async function annidato(n) {
    const b = await blobDi(n); if (!b) return;
    let arch; try { arch = await Z.leggi(new File([b], n.nome)); } catch (e) { avviso(`«${n.nome}» non si apre: ${e.message}`, 'bad'); return; }
    st.a.pila.push({ nome: n.nome, file: new File([b], n.nome), voci: arch.voci, radice: albero(arch.voci), cifrati: arch.voci.some(v => Z.serveP(v)), da: st.cwd });
    st.dietro.push(st.cwd); st.avanti = []; st.cwd = corr().radice; st.sel.clear(); st.fuoco = -1; disegna();
  }

  /* ---------- navigazione ---------- */
  function vai(n, { storia = true } = {}) {
    if (!n || !n.dir) return;
    if (storia && n !== st.cwd) { st.dietro.push(st.cwd); st.avanti = []; }
    st.cwd = n; st.sel.clear(); st.ancora = -1; st.fuoco = -1; st.cerca = ''; disegna();
  }
  function su() {
    if (st.cwd.padre) return vai(st.cwd.padre);
    if (st.a.pila.length) { const p = st.a.pila.pop(); st.cwd = p.da; st.sel.clear(); st.fuoco = -1; disegna(); }
  }
  const radiceDi = n => { while (n.padre) n = n.padre; return n; };
  function indietro() { const n = st.dietro.pop(); if (!n) return; st.avanti.push(st.cwd); fuoriPila(n); st.cwd = n; st.sel.clear(); disegna(); }
  function avanti() { const n = st.avanti.pop(); if (!n) return; st.dietro.push(st.cwd); st.cwd = n; st.sel.clear(); disegna(); }
  // tornando indietro da un archivio annidato, se il nodo è dell'archivio di fuori si chiude quello di dentro
  function fuoriPila(n) { const r = radiceDi(n); while (st.a.pila.length && corr().radice !== r) st.a.pila.pop(); }

  /* ---------- elenco mostrato ---------- */
  function elenco() {
    let L;
    if (st.cerca) {
      const q = st.cerca.toLocaleLowerCase('it');
      L = []; const giro = n => { for (const c of n.figli.values()) { if (!st.sistema && c.sistema) continue; if (c.nome.toLocaleLowerCase('it').includes(q)) L.push(c); if (c.dir) giro(c); } }; giro(st.cwd);
    } else L = [...st.cwd.figli.values()].filter(c => st.sistema || !c.sistema);
    const { k, dir } = st.ordine, coll = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
    const val = n => k === 'size' ? n.size : k === 'csize' ? (n.size ? 1 - n.csize / n.size : 0) : k === 't' ? +(n.t || 0) : k === 'tipo' ? tipo(n).l : n.nome;
    L.sort((a, b) => (b.dir - a.dir) || (typeof val(a) === 'string' ? coll.compare(val(a), val(b)) : val(a) - val(b)) * dir || coll.compare(a.nome, b.nome));
    return L;
  }

  /* ---------- disegno ---------- */
  const RH = 36;
  let LISTA = [], lista = null, corpo = null, spaz = null;
  function disegna() {
    const app = $('#cz');
    if (!st.a) return vuoto();
    const c = corr(), tot = st.a.radice;
    LISTA = elenco();
    const nomeCart = stem(st.a.nome);
    // barra del titolo: archivio, numeri, azioni principali
    const testa = h('header', { class: 'cz-testa' },
      h('div', { class: 'cz-id' }, h('span', { class: 'cz-zip' }, ic('zip', 22)),
        h('div', { class: 'cz-tt' }, h('h1', { title: st.a.nome }, st.a.nome),
          h('span', { class: 'cz-meta' }, `${plur(tot.nFile, 'file', 'file')} · ${peso(tot.size)}` + risp(tot, ' · ridotto del '), st.a.cifrati ? h('span', { class: 'cz-lock', title: 'Ci sono file protetti da password' }, ic('key', 13), 'con password') : null))),
      h('div', { class: 'cz-az' },
        FS ? h('button', { type: 'button', class: 'btn primary cz-qui', title: 'Estrae nella cartella dove si trova lo ZIP', onclick: () => estraiRapido('qui') }, ic('extract', 17), 'Estrai qui') : null,
        FS ? h('button', { type: 'button', class: 'btn cz-incart', title: `Crea la cartella «${nomeCart}» accanto allo ZIP ed estrae lì`, onclick: () => estraiRapido('cartella') }, ic('folder', 17), h('span', { class: 'cz-lbl' }, 'Estrai in «', h('b', {}, nomeCart), '»')) : null,
        h('button', { type: 'button', class: 'btn cz-pers', onclick: () => pannelloEstrai() }, ic('settings', 17), FS ? 'Estrai…' : 'Salva i file…'),
        h('button', { type: 'button', class: 'icon-btn cz-altro', title: 'Altro', 'aria-label': 'Altro', 'aria-haspopup': 'menu', onclick: e => menuAltro(e.currentTarget) }, ic('more', 20))));
    const schede = st.archivi.length > 1 ? h('nav', { class: 'cz-schede', 'aria-label': 'Archivi aperti' }, st.archivi.map(a => h('button', { type: 'button', class: 'cz-scheda' + (a === st.a ? ' on' : ''), onclick: () => mostra(a) }, ic('zip', 14), a.nome))) : null;
    // percorso e ricerca
    const briciole = [];
    const tappe = []; for (let n = st.cwd; n; n = n.padre) tappe.unshift(n);
    const pilaN = [st.a, ...st.a.pila];
    pilaN.forEach((p, i) => {
      const ultima = i === pilaN.length - 1;
      if (i) briciole.push(h('span', { class: 'cz-sep' }, ic('right', 14)));
      const rad = p.radice;
      briciole.push(h('button', { type: 'button', class: 'cz-bc' + (ultima && st.cwd === rad ? ' on' : ''), onclick: () => { while (st.a.pila.length > i) st.a.pila.pop(); vai(rad); } }, ic('zip', 14), p.nome));
      if (ultima) for (const n of tappe.slice(1)) { briciole.push(h('span', { class: 'cz-sep' }, ic('right', 14))); briciole.push(h('button', { type: 'button', class: 'cz-bc' + (n === st.cwd ? ' on' : ''), onclick: () => vai(n) }, n.nome)); }
    });
    const cerca = h('input', { class: 'input cz-cerca', type: 'search', placeholder: `Cerca in ${st.cwd === c.radice ? c.nome : st.cwd.nome}`, value: st.cerca, 'aria-label': 'Cerca nell’archivio',
      oninput: e => { st.cerca = e.target.value.trim(); st.sel.clear(); st.fuoco = -1; LISTA = elenco(); disegnaLista(); piede(); } });
    const nav = h('div', { class: 'cz-nav' },
      h('button', { type: 'button', class: 'icon-btn', title: 'Indietro (Alt+←)', 'aria-label': 'Indietro', disabled: !st.dietro.length, onclick: indietro }, ic('back', 18)),
      h('button', { type: 'button', class: 'icon-btn cz-fw', title: 'Avanti (Alt+→)', 'aria-label': 'Avanti', disabled: !st.avanti.length, onclick: avanti }, ic('arrow', 18)),
      h('button', { type: 'button', class: 'icon-btn cz-up', title: 'Cartella superiore (Backspace)', 'aria-label': 'Cartella superiore', disabled: !st.cwd.padre && !st.a.pila.length, onclick: su }, ic('back', 18)),
      h('div', { class: 'cz-briciole' }, briciole),
      h('label', { class: 'cz-cw' }, ic('search', 16), cerca),
      h('button', { type: 'button', class: 'icon-btn' + (st.lato ? ' on' : ''), title: 'Anteprima (barra spaziatrice)', 'aria-label': 'Anteprima', 'aria-pressed': String(st.lato), onclick: () => { st.lato = !st.lato; disegna(); } }, ic('eye', 18)));
    // password
    const pw = c.cifrati && st.pwOk !== true ? h('div', { class: 'cz-pw' }, ic('key', 16), h('span', {}, 'Alcuni file sono protetti da password.'),
      h('input', { class: 'input', type: 'password', placeholder: 'Password', value: st.pw, autocomplete: 'off', 'aria-label': 'Password dell’archivio', onkeydown: e => { if (e.key === 'Enter') provaPw(e.target.value); } }),
      h('button', { type: 'button', class: 'btn sm', onclick: e => provaPw(e.currentTarget.previousElementSibling.value) }, 'Sblocca'),
      st.pwOk === false ? h('span', { class: 'cz-pw-no' }, 'Password non giusta') : null) : null;
    // intestazione delle colonne
    const col = (k, l, cls = '') => h('button', { type: 'button', class: 'cz-col ' + cls + (st.ordine.k === k ? ' on' : ''), 'aria-sort': st.ordine.k === k ? (st.ordine.dir > 0 ? 'ascending' : 'descending') : 'none', onclick: () => { st.ordine = { k, dir: st.ordine.k === k ? -st.ordine.dir : 1 }; LISTA = elenco(); disegnaLista(); intest(); } }, l, st.ordine.k === k ? ic('chevron', 13) : null);
    const testaL = h('div', { class: 'cz-riga cz-th', role: 'row' });
    const intest = () => testaL.replaceChildren(col('nome', 'Nome', 'c-nome'), col('t', 'Ultima modifica', 'c-t'), col('tipo', 'Tipo', 'c-tipo'), col('size', 'Dimensione', 'c-size'), col('csize', 'Risparmio', 'c-csize'));
    intest();
    spaz = h('div', { class: 'cz-spaz' });
    lista = h('div', { class: 'cz-lista', role: 'grid', tabindex: '0', 'aria-label': 'Contenuto dell’archivio', 'aria-multiselectable': 'true', onscroll: () => disegnaRighe(), onkeydown: tasti, oncontextmenu: e => { if (e.target === lista || e.target === spaz) { e.preventDefault(); st.sel.clear(); disegnaRighe(); menuContesto(e, null); } } }, spaz);
    corpo = h('div', { class: 'cz-corpo' + (st.lato ? ' lato' : '') }, h('div', { class: 'cz-tab' }, testaL, lista), st.lato ? h('aside', { class: 'cz-lato', 'aria-label': 'Anteprima' }) : null);
    app.replaceChildren(...[testa, barraProposta(), barraIdee(), schede, nav, pw, corpo].filter(Boolean), h('footer', { class: 'cz-piede', 'aria-live': 'polite' }), $('#cz-prog') || h('div', { id: 'cz-prog', hidden: true }));
    disegnaLista(); piede(); lato();
  }
  function disegnaLista() {
    if (!lista) return;
    spaz.style.height = (LISTA.length * RH) + 'px';
    if (!LISTA.length) spaz.replaceChildren(h('div', { class: 'cz-vuota' }, st.cerca ? `Nessun file con «${st.cerca}»` : 'Questa cartella è vuota'));
    disegnaRighe(true);
  }
  let righeDa = -1, righeA = -1;
  function disegnaRighe(forza) {
    if (!lista || !LISTA.length) return;
    const da = Math.max(0, Math.floor(lista.scrollTop / RH) - 8), a = Math.min(LISTA.length, Math.ceil((lista.scrollTop + lista.clientHeight) / RH) + 8);
    if (!forza && da === righeDa && a === righeA) return;
    righeDa = da; righeA = a;
    const out = [];
    for (let i = da; i < a; i++) out.push(riga(LISTA[i], i));
    spaz.replaceChildren(...out);
  }
  function riga(n, i) {
    const t = tipo(n), on = st.sel.has(n);
    const nomeCel = h('span', { class: 'cz-c c-nome' }, h('span', { class: 'cz-ti t-' + t.c, 'aria-hidden': 'true' }, n.dir ? ic('folder', 17) : ext(n.nome) === 'zip' ? ic('zip', 17) : h('b', {}, (ext(n.nome) || '·').slice(0, 4).toUpperCase())),
      h('span', { class: 'cz-nm' }, h('span', { class: 'cz-n', title: n.nome }, n.nome), st.cerca && n.padre && n.padre !== st.cwd ? h('span', { class: 'cz-dove' }, n.padre.path.slice(st.cwd.path ? st.cwd.path.length + 1 : 0)) : null),
      n.v && Z.serveP(n.v) ? h('span', { class: 'cz-l', title: 'Protetto da password' }, ic('key', 13)) : null);
    const r = h('div', { class: 'cz-riga' + (on ? ' sel' : '') + (i === st.fuoco ? ' fuoco' : ''), role: 'row', 'aria-selected': String(on), style: { top: (i * RH) + 'px' }, dataset: { i },
      onmousedown: e => { if (e.button === 2 && st.sel.has(n)) return; scegli(i, e); },
      ondblclick: () => attiva(n), oncontextmenu: e => { e.preventDefault(); if (!st.sel.has(n)) scegli(i, {}); menuContesto(e, n); } },
      nomeCel,
      h('span', { class: 'cz-c c-t' }, n.t ? n.t.toLocaleDateString('it-IT') + ' ' + n.t.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : ''),
      h('span', { class: 'cz-c c-tipo' }, t.l),
      h('span', { class: 'cz-c c-size' }, n.dir ? (n.nFile ? plur(n.nFile, 'file', 'file') : 'vuota') : peso(n.size)),
      h('span', { class: 'cz-c c-csize' }, n.dir ? '' : risp(n, '') || '—'));
    if (!n.dir && n.size <= 50e6 && !(n.v && Z.serveP(n.v) && !st.pw)) { r.draggable = true; r.addEventListener('dragstart', e => trascina(e, n)); }
    return r;
  }
  function piede() {
    const p = $('.cz-piede'); if (!p) return;
    const sel = [...st.sel], fs = sel.flatMap(n => fileSotto(n)), dim = fs.reduce((a, n) => a + n.size, 0);
    p.replaceChildren(...[h('span', {}, plur(LISTA.length, 'elemento', 'elementi')), sel.length ? h('span', { class: 'cz-psel' }, `${plur(sel.length, 'selezionato', 'selezionati')} · ${plur(fs.length, 'file', 'file')} · ${peso(dim)}`) : null,
      h('span', { class: 'cz-grow' }), h('span', { class: 'cz-priv' }, ic('check', 13), 'Tutto avviene su questo computer')].filter(Boolean));
  }

  /* ---------- selezione e tastiera ---------- */
  function scegli(i, e) {
    const n = LISTA[i]; if (!n) return;
    if (e.shiftKey && st.ancora >= 0) { if (!e.ctrlKey && !e.metaKey) st.sel.clear(); const [a, b] = [Math.min(st.ancora, i), Math.max(st.ancora, i)]; for (let k = a; k <= b; k++) st.sel.add(LISTA[k]); }
    else if (e.ctrlKey || e.metaKey) { st.sel.has(n) ? st.sel.delete(n) : st.sel.add(n); st.ancora = i; }
    else { st.sel.clear(); st.sel.add(n); st.ancora = i; }
    st.fuoco = i; ritocca(); piede(); lato();
  }
  // la selezione cambia sulle righe che ci sono (non si ridisegnano: il doppio clic resta sulla stessa riga)
  function ritocca() {
    if (!spaz) return;
    for (const r of spaz.children) { const i = +r.dataset.i, n = LISTA[i]; if (!n) continue; const on = st.sel.has(n); r.classList.toggle('sel', on); r.classList.toggle('fuoco', i === st.fuoco); r.setAttribute('aria-selected', String(on)); }
  }
  function vedi(i) { if (i * RH < lista.scrollTop) lista.scrollTop = i * RH; else if ((i + 1) * RH > lista.scrollTop + lista.clientHeight) lista.scrollTop = (i + 1) * RH - lista.clientHeight; }
  function tasti(e) {
    const n = LISTA.length; if (!n && !['Backspace'].includes(e.key)) return;
    const muovi = i => { i = Math.max(0, Math.min(n - 1, i)); scegli(i, e.shiftKey ? { shiftKey: true } : {}); vedi(i); };
    const passo = Math.max(1, Math.floor(lista.clientHeight / RH) - 1);
    if (e.key === 'ArrowDown') { e.preventDefault(); muovi(st.fuoco + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); muovi(st.fuoco < 0 ? 0 : st.fuoco - 1); }
    else if (e.key === 'PageDown') { e.preventDefault(); muovi(st.fuoco + passo); }
    else if (e.key === 'PageUp') { e.preventDefault(); muovi(st.fuoco - passo); }
    else if (e.key === 'Home') { e.preventDefault(); muovi(0); }
    else if (e.key === 'End') { e.preventDefault(); muovi(n - 1); }
    else if (e.key === 'Enter' && st.fuoco >= 0) { e.preventDefault(); attiva(LISTA[st.fuoco]); }
    else if (e.key === 'Backspace') { e.preventDefault(); su(); }
    else if (e.key === ' ') { e.preventDefault(); st.lato = !st.lato; disegna(); lista.focus(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); LISTA.forEach(x => st.sel.add(x)); ritocca(); piede(); lato(); }
    else if (e.key === 'Escape') { if (st.sel.size) { st.sel.clear(); ritocca(); piede(); lato(); } }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {   // scrivendo si va al primo nome che comincia così
      clearTimeout(tasti.t); tasti.q = (tasti.q || '') + e.key.toLowerCase(); tasti.t = setTimeout(() => { tasti.q = ''; }, 800);
      const i = LISTA.findIndex(x => x.nome.toLowerCase().startsWith(tasti.q)); if (i >= 0) muovi(i);
    }
  }
  document.addEventListener('keydown', e => {
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); indietro(); }
    else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); avanti(); }
    else if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); su(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && st.a) { e.preventDefault(); $('.cz-cerca')?.focus(); }
    else if (e.key === 'Escape') { chiudiMenu(); }
  });

  /* ---------- aprire un elemento ---------- */
  function attiva(n) {
    if (n.dir) return vai(n);
    if (ext(n.nome) === 'zip') return annidato(n);
    apriInFile360([n]);
  }
  async function provaPw(p) {
    const v = corr().voci.find(x => Z.serveP(x)); if (!v) return;
    const ok = await Z.provaPassword(v, p); st.pw = ok ? p : ''; st.pwOk = ok; disegna();
    if (ok) avviso('Archivio sbloccato', 'ok');
  }
  // i byte in chiaro di un file (in memoria: per l'anteprima, per aprirlo in file360, per trascinarlo fuori)
  async function blobDi(n, { zitto = false } = {}) {
    if (Z.serveP(n.v) && !st.pw) { if (!zitto) avviso('Questo file è protetto: scrivi la password in alto', 'bad'); return null; }
    try { return await new Response(await Z.apri(n.v, { password: st.pw })).blob(); }
    catch (e) { if (!zitto) avviso(`«${n.nome}»: ${e.codice === 'password' ? 'password non giusta' : e.message}`, 'bad'); return null; }
  }
  // un file passa a file360 (finestra nuova): si lascia nell'archivio del browser, la finestra lo prende e lo cancella
  async function apriInFile360(nodi, strumento) {
    const files = [];
    if (nodi.length > 5) avviso(`Preparo ${plur(nodi.length, 'file', 'file')} per file360…`, 'ok');
    for (const n of nodi) { const b = await blobDi(n); if (!b) return; files.push(new File([b], n.nome, { type: mime(n.nome), lastModified: +(n.t || Date.now()) })); }
    await consegna(files, strumento);
  }
  async function consegna(files, strumento) {
    try {
      const id = await Consegne.metti({ files, strumento: strumento || null, t: Date.now() });
      const u = '/?' + (strumento && strumento !== 'galleria' ? '' : 'apri&') + 'consegna=' + id;
      if (!window.open(u, '_blank')) location.href = u;
    } catch (e) { avviso('Non riesco a passare il file a file360: ' + e.message, 'bad'); }
  }
  // trascinare un file fuori dalla finestra (Chrome ed Edge: sul desktop o in una cartella): si prepara al primo movimento
  const pronti = new Map();
  function trascina(e, n) {
    const u = pronti.get(n);
    if (u) { e.dataTransfer.setData('DownloadURL', `${mime(n.nome)}:${n.nome}:${u}`); e.dataTransfer.effectAllowed = 'copy'; return; }
    e.dataTransfer.setData('text/plain', n.nome);
    blobDi(n, { zitto: true }).then(b => { if (b) pronti.set(n, URL.createObjectURL(b)); });
  }

  /* ---------- anteprima ---------- */
  let latoGen = 0;
  async function lato() {
    const el = $('.cz-lato'); if (!el) return;
    const g = ++latoGen, sel = [...st.sel];
    if (sel.length !== 1) {
      const fs = sel.flatMap(n => fileSotto(n)), a = corr();
      el.replaceChildren(h('div', { class: 'cz-lv' }, h('span', { class: 'cz-lv-ic' }, ic('zip', 40, 1.5)), h('b', {}, sel.length ? plur(sel.length, 'elemento scelto', 'elementi scelti') : a.nome),
        h('span', { class: 'cz-lv-m' }, sel.length ? `${plur(fs.length, 'file', 'file')} · ${peso(fs.reduce((x, n) => x + n.size, 0))}` : `${plur(a.radice.nFile, 'file', 'file')} · ${peso(a.radice.size)}`),
        h('span', { class: 'cz-lv-m' }, 'Scegli un file per vederlo qui.')));
      return;
    }
    const n = sel[0], t = tipo(n);
    const info = h('dl', { class: 'cz-info' }, ...[['Tipo', t.l], ['Dimensione', n.dir ? `${plur(n.nFile, 'file', 'file')} · ${peso(n.size)}` : peso(n.size)], !n.dir ? ['Nello ZIP', peso(n.csize) + (risp(n, ', ridotto del ') ? risp(n, ', ridotto del ') : ', non compresso')] : null,
      n.t ? ['Ultima modifica', n.t.toLocaleString('it-IT', { dateStyle: 'long', timeStyle: 'short' })] : null, ['Percorso', n.path], n.v && Z.serveP(n.v) ? ['Protezione', 'con password'] : null].filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
    const vista = h('div', { class: 'cz-lv' }, h('span', { class: 'cz-lv-ic t-' + t.c }, n.dir ? ic('folder', 40, 1.5) : ic(t.c === 'img' ? 'image' : t.c === 'pdf' ? 'pdf' : 'file', 40, 1.5)), h('b', { class: 'cz-lv-n' }, n.nome));
    const az = h('div', { class: 'cz-lv-az' },
      n.dir ? h('button', { type: 'button', class: 'btn sm', onclick: () => vai(n) }, 'Apri la cartella') : h('button', { type: 'button', class: 'btn sm primary', onclick: () => attiva(n) }, ext(n.nome) === 'zip' ? 'Apri l’archivio' : 'Apri in file360'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => pannelloEstrai({ soloSel: true }) }, FS ? 'Estrai…' : 'Salva…'));
    el.replaceChildren(vista, az, info);
    if (n.dir || n.size > 30e6) return;
    const g2 = t.c === 'img' && !/^(tif|tiff|heic|heif)$/.test(ext(n.nome)) ? 'img' : t.c === 'txt' || /^(csv|xml)$/.test(ext(n.nome)) ? 'txt' : t.g === 'media' ? (t.l === 'Video' ? 'video' : 'audio') : null;
    if (!g2) return;
    const b = await blobDi(n, { zitto: true }); if (!b || g !== latoGen) return;
    if (g2 === 'txt') { const s = await b.slice(0, 64e3).text(); vista.replaceChildren(h('pre', { class: 'cz-pre' }, s + (b.size > 64e3 ? '\n…' : ''))); return; }
    const u = URL.createObjectURL(b);
    vista.replaceChildren(g2 === 'img' ? h('img', { class: 'cz-img', src: u, alt: n.nome }) : h(g2, { class: 'cz-media', src: u, controls: true }));
    const vecchio = lato.u; lato.u = u; if (vecchio) setTimeout(() => URL.revokeObjectURL(vecchio), 2000);
  }

  /* ---------- menù ---------- */
  let menuAperto = null;
  function chiudiMenu() { menuAperto?.remove(); menuAperto = null; }
  function menu(x, y, voci) {
    chiudiMenu();
    const m = h('div', { class: 'cz-menu', role: 'menu' }, voci.filter(Boolean).map(v => v === '-' ? h('hr', {}) : h('button', { type: 'button', role: 'menuitem', class: 'cz-mi', disabled: v[3] === false, onclick: () => { chiudiMenu(); v[2](); } }, ic(v[0], 16), h('span', {}, v[1]))));
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    menuAperto = m; m.querySelector('button:not([disabled])')?.focus();
    m.addEventListener('keydown', e => { const bs = [...m.querySelectorAll('button:not([disabled])')], i = bs.indexOf(document.activeElement); if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length]?.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length]?.focus(); } });
    setTimeout(() => document.addEventListener('mousedown', function f(e) { if (!m.contains(e.target)) { chiudiMenu(); document.removeEventListener('mousedown', f); } }), 0);
  }
  function menuContesto(e, n) {
    const sel = [...st.sel], uno = sel.length === 1 ? sel[0] : null;
    menu(e.clientX, e.clientY, [
      uno ? ['eye', uno.dir ? 'Apri' : ext(uno.nome) === 'zip' ? 'Apri l’archivio' : 'Apri in file360', () => attiva(uno)] : null,
      sel.length > 1 && sel.every(x => !x.dir) ? ['eye', `Apri i ${sel.length} file in file360`, () => apriInFile360(sel)] : null,
      sel.length ? '-' : null,
      FS && sel.length ? ['extract', 'Estrai qui', () => estraiRapido('qui', sel)] : null,
      FS && sel.length ? ['folder', `Estrai in «${stem(st.a.nome)}»`, () => estraiRapido('cartella', sel)] : null,
      sel.length ? ['settings', FS ? 'Estrai…' : 'Salva…', () => pannelloEstrai({ soloSel: true })] : null,
      uno && !uno.dir ? ['download', 'Salva con nome…', () => salvaUno(uno)] : null,
      '-',
      uno ? ['copy', 'Copia il nome', () => navigator.clipboard?.writeText(uno.nome).then(() => avviso('Nome copiato', 'ok'))] : null,
      ['check', 'Seleziona tutto', () => { LISTA.forEach(x => st.sel.add(x)); ritocca(); piede(); lato(); }],
    ]);
  }
  function menuAltro(btn) {
    const r = btn.getBoundingClientRect();
    menu(r.right - 260, r.bottom + 6, [
      ['zip', 'Apri nello strumento ZIP di file360', () => consegnaArchivio('dividizip')],
      ['upload', 'Apri un altro archivio…', () => scegliArchivio()],
      '-',
      [st.sistema ? 'eye' : 'eye', st.sistema ? 'Nascondi i file di sistema' : 'Mostra i file di sistema (__MACOSX, Thumbs.db…)', () => { st.sistema = !st.sistema; disegna(); }],
      /Windows NT/.test(navigator.userAgent) ? ['download', 'Aggiungi file360 al tasto destro di Windows…', () => { scriptTastoDestro().then(b => scarica(b, 'file360-tasto-destro.cmd')).catch(() => scaricaUrl('/windows/file360-tasto-destro.cmd', 'file360-tasto-destro.cmd')); avviso('Apri «file360-tasto-destro.cmd» dalla cartella Download: poi clic destro su uno ZIP › file360', 'ok'); }] : null,
      FS ? ['folder', 'Dimentica le cartelle ricordate', async () => { await Ricordo.svuota(); avviso('Le cartelle non sono più ricordate: la prossima volta te le chiedo di nuovo', 'ok'); }] : null,
    ]);
  }
  async function consegnaArchivio(strumento) {
    const a = corr(); const f = a.file instanceof File ? a.file : new File([a.file], a.nome, { type: 'application/zip' });
    await consegna([f], strumento);
  }
  async function scegliArchivio() {
    if (window.showOpenFilePicker) {
      try { const hs = await showOpenFilePicker({ id: 'f360-cartella-apri', multiple: true, types: [{ description: 'Archivi ZIP', accept: { 'application/zip': ['.zip'] } }] }); hs.forEach((x, i) => apri(x, { aggiungi: i > 0 || !!st.a })); } catch (e) { if (e.name !== 'AbortError') avviso(e.message, 'bad'); }
      return;
    }
    const inp = h('input', { type: 'file', accept: '.zip,application/zip', multiple: true, onchange: () => [...inp.files].forEach((f, i) => apri(f, { aggiungi: i > 0 || !!st.a })) }); inp.click();
  }
  async function salvaUno(n) {
    const b = await blobDi(n); if (!b) return;
    if (window.showSaveFilePicker) {
      try { const fh = await showSaveFilePicker({ suggestedName: n.nome, startIn: st.a.handle || 'downloads' }); const w = await fh.createWritable(); await w.write(b); await w.close(); avviso(`«${n.nome}» salvato`, 'ok'); } catch (e) { if (e.name !== 'AbortError') avviso(e.message, 'bad'); }
      return;
    }
    scarica(b, n.nome);
  }
  // come nella pagina principale: lo script riconosce file360 anche dall'indirizzo di questo sito
  function scriptTastoDestro() {
    return fetch('/windows/file360-tasto-destro.cmd').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(t => {
      const o = location.origin + '/', riga = "$SITI = @('https://file360.vercel.app/')";
      if (/^https:\/\/[\x21-\x7e]+\/$/.test(o) && !t.includes("'" + o + "'") && t.includes(riga)) t = t.replace(riga, riga.slice(0, -1) + ", '" + o.replace(/'/g, '') + "')");
      return new Blob([t], { type: 'application/octet-stream' });
    });
  }
  function scaricaUrl(u, nome) { const a = h('a', { href: u, download: nome }); document.body.append(a); a.click(); a.remove(); }
  function scarica(b, nome) { const u = URL.createObjectURL(b); const a = h('a', { href: u, download: nome }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }

  /* ---------- cartelle ricordate (handle con permesso: «Estrai qui» senza chiedere di nuovo) ---------- */
  const Ricordo = (() => {
    let p = null; const db = () => p ||= new Promise((ok, ko) => { const r = indexedDB.open('file360-cartella', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
    const op = async (m, f) => { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction('kv', m), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q?.result); t.onerror = () => ko(t.error); }); };
    // in memoria per la sessione; nel browser per le volte dopo (le prove automatiche usano solo la memoria: le loro
    // cartelle finte non si possono salvare)
    let mem = null; const persiste = !window.__f360SoloMemoria;
    const lista = async () => mem ||= (persiste && (await op('readonly', s => s.get('cartelle')).catch(() => null))) || [];
    return {
      lista,
      async metti(dir) { const L = await lista(); const out = [dir]; for (const d of L) { try { if (!(await d.isSameEntry(dir))) out.push(d); } catch { } } mem = out.slice(0, 24); if (persiste) await op('readwrite', s => s.put(mem, 'cartelle')); },
      async svuota() { mem = []; if (persiste) await op('readwrite', s => s.delete('cartelle')); },
    };
  })();
  async function permesso(dir, chiedi = true) {
    try { if ((await dir.queryPermission({ mode: 'readwrite' })) === 'granted') return true; return chiedi && (await dir.requestPermission({ mode: 'readwrite' })) === 'granted'; } catch { return false; }
  }
  // la cartella dello ZIP: tra quelle ricordate (che la contengono), altrimenti scelta (la finestra si apre già lì)
  async function cartellaRicordata(chiedi = true) {
    const hz = st.a.handle;
    if (hz && hz.kind === 'file') for (const d of await Ricordo.lista()) {
      try {
        const p = await d.resolve(hz); if (!p) continue;
        let dir = d; for (const s of p.slice(0, -1)) dir = await dir.getDirectoryHandle(s);
        if (await permesso(d, chiedi)) return dir;
      } catch { }
    }
    return null;
  }
  async function cartellaDelloZip() {
    const hz = st.a.handle, ric = await cartellaRicordata();
    if (ric) return ric;
    const dir = await window.showDirectoryPicker({ id: 'f360-cartella', mode: 'readwrite', startIn: hz || 'downloads' });
    Ricordo.metti(dir).catch(() => { });
    return dir;
  }
  async function cartellaScelta() {
    const dir = await window.showDirectoryPicker({ id: 'f360-cartella-scelta', mode: 'readwrite', startIn: st.a.handle || 'downloads' });
    Ricordo.metti(dir).catch(() => { });
    return dir;
  }

  /* ---------- estrarre ---------- */
  async function esiste(dir, nome) { try { await dir.getFileHandle(nome); return 'file'; } catch (e) { if (e.name === 'TypeMismatchError') return 'cartella'; return false; } }
  async function esisteDir(dir, nome) { try { await dir.getDirectoryHandle(nome); return true; } catch (e) { return e.name === 'TypeMismatchError' ? 'file' : false; } }
  const conNumero = (nome, k) => nome.replace(/(\.[^./]+)?$/, m => ` (${k})${m}`);
  async function cartellaNuova(dir, nome) {
    nome = Z.percorsoSicuro(nome).replace(/\//g, '-') || 'Archivio';
    for (let k = 1; k < 1000; k++) { const n = k === 1 ? nome : `${nome} (${k})`; if (!(await esisteDir(dir, n)) && !(await esiste(dir, n))) return dir.getDirectoryHandle(n, { create: true }); }
    return dir.getDirectoryHandle(`${nome} (${Date.now()})`, { create: true });
  }
  // «Estrai qui» e «Estrai in “Nome”»: tutto (o i selezionati), cartelle mantenute, file esistenti tenuti (copia numerata)
  async function estraiRapido(dove, sel = st.sel.size ? [...st.sel] : null) {
    if (st.lavoro) return;
    const base = st.cwd;
    const nodi = sel || [corr().radice];
    await estrai({ nodi, base: sel ? base : corr().radice, dove, struttura: 'mantieni', conflitto: 'rinomina', sistema: st.sistema });
  }
  async function estrai(o) {
    let files = o.nodi.flatMap(n => fileSotto(n)).filter(n => o.sistema || !n.sistema);
    if (o.filtro) files = files.filter(o.filtro);
    if (!files.length) { avviso('Nessun file da estrarre con queste scelte', 'bad'); return; }
    if (files.some(n => Z.serveP(n.v)) && !st.pw) {
      avviso('Ci sono file protetti: scrivi la password in alto, poi estrai', 'bad'); $('.cz-pw input')?.focus(); return;
    }
    // le cartelle vuote dell'archivio (solo estraendo tutto, mantenendo le cartelle)
    const vuote = o.struttura === 'mantieni' && !o.filtro ? o.nodi.flatMap(function giu(n) { return n.dir ? (n.figli.size ? [...n.figli.values()].flatMap(giu) : [n]) : []; }).filter(n => o.sistema || !n.sistema) : [];
    let radice;
    try {
      if (!FS) return scaricaTutti(files);
      radice = o.dove === 'scegli' ? await cartellaScelta() : await cartellaDelloZip();
      if (o.dove === 'cartella') radice = await cartellaNuova(radice, stem(st.a.pila.length ? corr().nome : st.a.nome));
    } catch (e) { if (e.name !== 'AbortError') avviso('Non riesco ad aprire la cartella: ' + (e.message || 'il browser non lo permette'), 'bad'); return; }
    const rel = n => { const p = o.base.path, x = n.path; return p && x.startsWith(p + '/') ? x.slice(p.length + 1) : x; };
    const tot = files.reduce((a, n) => a + n.size, 0) || 1;
    const L = st.lavoro = { annullato: false, fatto: 0, n: 0, errori: [], saltati: 0, t0: performance.now() };
    progresso(L, files.length, tot, '');
    const cache = new Map([['', radice]]), usati = new Set();
    const sotto = async p => { if (cache.has(p)) return cache.get(p); const i = p.lastIndexOf('/'), pa = await sotto(i < 0 ? '' : p.slice(0, i)); const nome = p.slice(i + 1); let d; try { d = await pa.getDirectoryHandle(nome, { create: true }); } catch (e) { if (e.name !== 'TypeMismatchError') throw e; d = await pa.getDirectoryHandle(conNumero(nome, 2), { create: true }); } cache.set(p, d); return d; };
    try {
      for (const n of vuote) { const p = Z.percorsoSicuro(rel(n)); if (p) await sotto(p); }
      for (const n of files) {
        if (L.annullato) break;
        let p = Z.percorsoSicuro(o.struttura === 'piatta' ? n.nome : rel(n)) || 'file';
        // due nomi che diventano uguali (maiuscole, caratteri non validi su Windows): «nome (2).ext»
        for (let k = 2; usati.has(p.toLowerCase()); k++) p = conNumero(Z.percorsoSicuro(o.struttura === 'piatta' ? n.nome : rel(n)) || 'file', k);
        usati.add(p.toLowerCase());
        const i = p.lastIndexOf('/'); let d, nome = p.slice(i + 1);
        try { d = await sotto(i < 0 ? '' : p.slice(0, i)); } catch (e) { L.errori.push([n, e]); L.fatto += n.size; continue; }
        const c = await esiste(d, nome);
        if (c && o.conflitto === 'salta') { L.saltati++; L.fatto += n.size; continue; }
        if (c === 'cartella' || (c && o.conflitto === 'rinomina')) { let k = 2; while (await esiste(d, conNumero(nome, k))) k++; nome = conNumero(nome, k); }
        const nuovo = !(await esiste(d, nome));
        let fh = null;
        try {
          const s = await Z.apri(n.v, { password: st.pw });
          fh = await d.getFileHandle(nome, { create: true });
          const w = await fh.createWritable();
          let parz = 0, ult = 0;
          await s.pipeThrough(new TransformStream({ transform(ch, ctl) { if (L.annullato) { ctl.error(Object.assign(new Error('annullato'), { codice: 'annullato' })); return; } parz += ch.length; const t = performance.now(); if (t - ult > 120) { ult = t; progresso(L, files.length, tot, n.nome, parz); } ctl.enqueue(ch); } })).pipeTo(w);
          L.n++;
        } catch (e) {
          if (e?.codice !== 'annullato') L.errori.push([n, e]);
          if (fh && nuovo) try { await d.removeEntry(nome); } catch { }   // niente file a metà
        }
        L.fatto += n.size; progresso(L, files.length, tot, n.nome);
        await pausa();
      }
    } finally {
      st.lavoro = null; progresso(null);
    }
    const dove = radice.name;
    if (L.annullato) avviso(`Estrazione annullata: ${plur(L.n, 'file estratto', 'file estratti')} in «${dove}»`, '');
    else if (L.errori.length) esito(`${plur(L.n, 'file estratto', 'file estratti')} in «${dove}», ${L.errori.length} con problemi`, 'bad', L.errori);
    else esito(`${plur(L.n, 'file estratto', 'file estratti')} in «${dove}» e controllati uno per uno${L.saltati ? ` · ${plur(L.saltati, 'già presente saltato', 'già presenti saltati')}` : ''}`, 'ok');
  }
  async function scaricaTutti(files) {
    if (files.length > 1 && !confirm(`Il browser non permette di scrivere in una cartella: scarico i ${files.length} file uno per uno nella cartella dei download?`)) return;
    let n = 0;
    for (const f of files) { const b = await blobDi(f); if (b) { scarica(b, f.nome); n++; } if (files.length > 1) await new Promise(r => setTimeout(r, 400)); }
    avviso(`${plur(n, 'file salvato', 'file salvati')} nei download`, 'ok');
  }

  /* ---------- «Estrai…»: scelte ---------- */
  function pannelloEstrai({ soloSel = false } = {}) {
    if (st.lavoro) return;
    const a = corr(), sel = [...st.sel];
    const o = { cosa: soloSel && sel.length ? 'sel' : 'tutto', dove: 'cartella', struttura: 'mantieni', conflitto: 'rinomina', gruppi: new Set(), min: '', max: '', nome: '', sistema: st.sistema };
    const tutti = fileSotto(a.radice), utente = tutti.filter(n => !n.sistema);
    const presenti = new Map(); for (const n of tutti) { if (!o.sistema && n.sistema) continue; const g = tipo(n).g; presenti.set(g, (presenti.get(g) || 0) + 1); }
    const radio = (nome, k, v, l, sub) => h('label', { class: 'cz-op' }, h('input', { type: 'radio', name: nome, checked: o[k] === v, onchange: () => { o[k] = v; agg(); } }), h('span', {}, h('b', {}, l), sub ? h('span', {}, sub) : null));
    const chips = h('div', { class: 'cz-chips' }, [...presenti].sort((x, y) => y[1] - x[1]).map(([g, n]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: e => { o.gruppi.has(g) ? o.gruppi.delete(g) : o.gruppi.add(g); e.currentTarget.setAttribute('aria-pressed', String(o.gruppi.has(g))); e.currentTarget.classList.toggle('on', o.gruppi.has(g)); agg(); } }, `${GRUPPI[g]} · ${n}`)));
    const num = (k, ph) => h('input', { class: 'input cz-mb', type: 'number', min: '0', step: 'any', inputmode: 'decimal', placeholder: ph, oninput: e => { o[k] = e.target.value; agg(); } });
    const veloci = h('div', { class: 'cz-chips' }, [['sotto 1 MB', '', '1'], ['1–10 MB', '1', '10'], ['10–100 MB', '10', '100'], ['sopra 100 MB', '100', '']].map(([l, mi, ma]) => h('button', { type: 'button', class: 'chip', onclick: () => { o.min = mi; o.max = ma; const [i1, i2] = scatola.querySelectorAll('.cz-mb'); i1.value = mi; i2.value = ma; agg(); } }, l)));
    const riass = h('p', { class: 'cz-riass', 'aria-live': 'polite' }), via = h('button', { type: 'button', class: 'btn primary' }, ic('extract', 17), 'Estrai');
    const filtro = () => {
      const mi = o.min === '' ? null : +o.min * 1e6, ma = o.max === '' ? null : +o.max * 1e6, q = o.nome.trim().toLocaleLowerCase('it');
      if (!o.gruppi.size && mi == null && ma == null && !q) return null;
      return n => (!o.gruppi.size || o.gruppi.has(tipo(n).g)) && (mi == null || n.size >= mi) && (ma == null || n.size <= ma) && (!q || n.nome.toLocaleLowerCase('it').includes(q));
    };
    const scelti = () => { const nodi = o.cosa === 'sel' ? sel : [a.radice]; let fs = nodi.flatMap(n => fileSotto(n)).filter(n => o.sistema || !n.sistema); const f = filtro(); if (f) fs = fs.filter(f); return { nodi, fs, f }; };
    function agg() {
      const { fs } = scelti(), dim = fs.reduce((x, n) => x + n.size, 0);
      const dove = !FS ? 'nei download, uno per uno' : o.dove === 'qui' ? 'nella cartella dello ZIP' : o.dove === 'cartella' ? `nella nuova cartella «${stem(st.a.pila.length ? a.nome : st.a.nome)}», accanto allo ZIP` : 'nella cartella che scegli';
      riass.replaceChildren(fs.length ? h('span', {}, 'Estraggo ', h('b', {}, plur(fs.length, 'file', 'file')), ` (${peso(dim)}) ${dove}` + (o.struttura === 'piatta' ? ', tutti insieme senza sottocartelle.' : '.')) : h('span', { class: 'cz-no' }, 'Nessun file corrisponde a queste scelte.'));
      via.disabled = !fs.length;
    }
    const scatola = h('div', { class: 'cz-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Estrai con le tue scelte' },
      h('div', { class: 'cz-dlg-h' }, h('h2', {}, FS ? 'Estrai con le tue scelte' : 'Salva i file con le tue scelte'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => chiudi() }, ic('x', 18))),
      h('div', { class: 'cz-dlg-b' },
        h('section', {}, h('h3', {}, 'Cosa'), h('div', { class: 'cz-ops' }, radio('cosa', 'cosa', 'tutto', 'Tutto l’archivio', `${plur(utente.length, 'file', 'file')} · ${peso(a.radice.size)}`),
          sel.length ? radio('cosa', 'cosa', 'sel', 'Solo gli elementi scelti', `${plur(sel.length, 'elemento', 'elementi')} · ${peso(sel.reduce((x, n) => x + n.size, 0))}`) : null)),
        h('section', {}, h('h3', {}, 'Solo alcuni tipi', h('span', {}, ' · facoltativo')), chips),
        h('section', {}, h('h3', {}, 'Per dimensione', h('span', {}, ' · facoltativo')), veloci,
          h('div', { class: 'cz-range' }, h('label', {}, 'da', num('min', '0'), 'MB'), h('label', {}, 'a', num('max', 'senza limite'), 'MB'))),
        h('section', {}, h('h3', {}, 'Nel nome', h('span', {}, ' · facoltativo')), h('input', { class: 'input', type: 'search', placeholder: 'es. fattura, 2024, .pdf', oninput: e => { o.nome = e.target.value; agg(); } })),
        FS ? h('section', {}, h('h3', {}, 'Dove'), h('div', { class: 'cz-ops' }, radio('dove', 'dove', 'cartella', `In una nuova cartella «${stem(st.a.nome)}»`, 'accanto allo ZIP: niente si mescola con i file che ci sono già'),
          radio('dove', 'dove', 'qui', 'Nella cartella dello ZIP', 'dove si trova l’archivio'), radio('dove', 'dove', 'scegli', 'In un’altra cartella…', 'la scegli tu'))) : null,
        h('section', {}, h('h3', {}, 'Cartelle'), h('div', { class: 'cz-ops' }, radio('str', 'struttura', 'mantieni', 'Mantieni le cartelle dell’archivio', null), radio('str', 'struttura', 'piatta', 'Tutti i file in una cartella sola', 'i nomi uguali diventano «nome (2)»'))),
        FS ? h('section', {}, h('h3', {}, 'Se un file c’è già'), h('div', { class: 'cz-ops' }, radio('conf', 'conflitto', 'rinomina', 'Tieni tutti e due', 'il nuovo diventa «nome (2)»'), radio('conf', 'conflitto', 'sostituisci', 'Sostituisci', 'con quello dell’archivio'), radio('conf', 'conflitto', 'salta', 'Salta', 'resta quello che c’è'))) : null,
        h('label', { class: 'cz-op cz-sys' }, h('input', { type: 'checkbox', checked: o.sistema, onchange: e => { o.sistema = e.target.checked; agg(); } }), h('span', {}, h('b', {}, 'Includi i file di sistema'), h('span', {}, '__MACOSX, .DS_Store, Thumbs.db: di solito non servono')))),
      h('div', { class: 'cz-dlg-f' }, riass, h('div', { class: 'cz-dlg-bt' }, h('button', { type: 'button', class: 'btn ghost', onclick: () => chiudi() }, 'Annulla'), via)));
    const velo = h('div', { class: 'cz-velo', onmousedown: e => { if (e.target === velo) chiudi(); } }, scatola);
    function chiudi() { velo.remove(); document.removeEventListener('keydown', esc, true); lista?.focus(); }
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); chiudi(); } };
    document.addEventListener('keydown', esc, true);
    via.onclick = () => { const { nodi, f } = scelti(); chiudi(); estrai({ nodi, base: o.cosa === 'sel' ? st.cwd : a.radice, dove: o.dove, struttura: o.struttura, conflitto: o.conflitto, filtro: f, sistema: o.sistema }); };
    document.body.append(velo); agg(); via.focus();
  }

  /* ---------- avvisi, progresso, stato vuoto ---------- */
  function avviso(t, k = '') {
    const box = $('#cz-avvisi') || document.body.appendChild(h('div', { id: 'cz-avvisi', 'aria-live': 'polite' }));
    const el = h('div', { class: 'cz-av ' + k }, ic(k === 'bad' ? 'alert' : 'check', 16), h('span', {}, t)); box.append(el);
    setTimeout(() => { el.classList.add('via'); setTimeout(() => el.remove(), 300); }, k === 'bad' ? 6000 : 3500);
  }
  function esito(t, k, errori = []) {
    const box = $('#cz-avvisi') || document.body.appendChild(h('div', { id: 'cz-avvisi', 'aria-live': 'polite' }));
    const el = h('div', { class: 'cz-av cz-esito ' + k }, ic(k === 'bad' ? 'alert' : 'check', 18), h('div', {}, h('b', {}, t),
      errori.length ? h('ul', {}, errori.slice(0, 6).map(([n, e]) => h('li', {}, `${n.nome}: ${e?.codice === 'password' ? 'password non giusta' : e?.message || 'errore'}`))) : null),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: () => el.remove() }, ic('x', 16)));
    box.append(el); if (k === 'ok') setTimeout(() => { el.classList.add('via'); setTimeout(() => el.remove(), 300); }, 9000);
  }
  function progresso(L, nTot, tot, nome, parz = 0) {
    const el = $('#cz-prog'); if (!el) return;
    if (!L) { el.hidden = true; el.replaceChildren(); return; }
    const fatto = L.fatto + parz, p = Math.min(1, fatto / tot), sec = (performance.now() - L.t0) / 1000, vel = sec > .5 ? fatto / sec : 0;
    el.hidden = false; el.className = 'cz-prog';
    el.replaceChildren(h('div', { class: 'cz-prog-t' }, h('b', {}, `Estraggo ${Math.min(L.n + 1, nTot).toLocaleString('it-IT')} di ${nTot.toLocaleString('it-IT')}`), h('span', { class: 'cz-prog-n' }, nome),
      h('span', { class: 'cz-grow' }), h('span', {}, `${Math.round(p * 100)}%` + (vel ? ` · ${peso(vel)}/s` : '')), h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { L.annullato = true; } }, 'Annulla')),
      h('div', { class: 'cz-bar' }, h('i', { style: { width: (p * 100).toFixed(1) + '%' } })));
  }
  function stato(t) { const app = $('#cz'); app.replaceChildren(h('div', { class: 'cz-attesa' }, h('span', { class: 'cz-spin' }), h('span', {}, t))); }
  function errore(t) { const app = $('#cz'); app.replaceChildren(h('div', { class: 'cz-attesa bad' }, ic('alert', 22), h('span', {}, t), h('button', { type: 'button', class: 'btn', onclick: scegliArchivio }, 'Apri un altro archivio'))); }
  function vuoto() {
    const app = $('#cz');
    app.replaceChildren(h('div', { class: 'cz-vuoto' }, h('span', { class: 'cz-zip big' }, ic('zip', 40, 1.6)), h('h1', {}, 'Apri un archivio ZIP'),
      h('p', {}, 'Lo sfogli come una cartella, ne vedi i file ed estrai tutto o solo ciò che ti serve. Niente esce dal computer.'),
      h('button', { type: 'button', class: 'btn primary', onclick: scegliArchivio }, ic('upload', 17), 'Scegli un archivio'),
      h('p', { class: 'cz-dica' }, 'Oppure trascinalo qui. Con file360 installato puoi anche fare clic destro su uno ZIP › Apri con › file360.')));
  }

  /* ---------- avvio ---------- */
  // dal tasto destro di Windows («file360 › Estrai qui…», vedi windows/file360-tasto-destro.cmd): insieme allo ZIP arriva
  // un piccolo file-segnale con l'azione scelta: «qui.f360.zip» (estensione .zip, così Chrome lo passa sempre insieme allo
  // ZIP, qualunque versione del manifest abbia in memoria) o, dagli script della prima versione, «qui.f360op»
  const AZIONI = { qui: 'Estrai qui', cartella: 'Estrai in una cartella', scegli: 'Estrai con le tue scelte', vedi: '' };
  const SEGNALE = /\.f360(op|\.zip)$/i;
  // il file-segnale: nome riconosciuto, pochi byte, un oggetto JSON con l'azione (un vero ZIP con quel nome resta uno ZIP)
  async function azioneDi(f) {
    if (!SEGNALE.test(f.name) || f.size > 512) return null;
    try { const a = JSON.parse(await f.text()).azione; return a in AZIONI ? a : null; } catch { return null; }
  }
  // voci: handle (dalla launchQueue) oppure { file, handle } (passati dalla pagina principale di file360)
  async function arrivo(voci) {
    let azione = 'vedi'; const zip = [];
    for (const v of voci) {
      let file = null, handle = null;
      try { if (v instanceof Blob) file = v; else if (v?.file instanceof Blob) { file = v.file; handle = v.handle || null; } else { handle = v; file = await v.getFile(); } } catch (e) { console.warn('file non leggibile', e); continue; }
      const a = await azioneDi(file);
      if (a) azione = a; else zip.push({ file, handle });
    }
    if (!zip.length) { vuoto(); return; }
    for (let i = 0; i < zip.length; i++) await apri(zip[i].file, { handle: zip[i].handle, aggiungi: i > 0 });
    if (!st.a || azione === 'vedi') return;
    if (azione === 'scegli') { pannelloEstrai(); return; }
    // senza un clic il browser non apre la scelta della cartella: se la cartella dello ZIP è già ricordata (con il permesso)
    // si estrae subito, altrimenti un solo pulsante grande conferma
    const dir = await cartellaRicordata(false);
    if (dir) { estraiRapido(azione); return; }
    proponi(azione);
  }
  function proponi(azione) { st.proposta = azione; disegna(); $('#cz-proponi .btn.primary')?.focus(); }
  function barraProposta() {
    const azione = st.proposta; if (!azione || !st.a) return null;
    const chiudi = () => { st.proposta = null; $('#cz-proponi')?.remove(); };
    const dove = azione === 'qui' ? 'nella cartella dello ZIP' : `nella nuova cartella «${stem(st.a.nome)}», accanto allo ZIP`;
    return h('div', { id: 'cz-proponi', class: 'cz-proponi', role: 'region', 'aria-label': 'Estrazione chiesta dal tasto destro' },
      ic('folder', 20), h('div', { class: 'cz-pr-t' }, h('b', {}, `${AZIONI[azione]}: ${plur(st.a.radice.nFile, 'file', 'file')} ${dove}`),
        h('span', {}, st.a.handle ? 'Conferma con il pulsante: la prima volta scegli la cartella dello ZIP (la finestra si apre già lì), poi file360 la ricorda.'
          : 'Conferma con il pulsante e scegli la cartella dove si trova lo ZIP: file360 la ricorda per le prossime volte.')),
      h('button', { type: 'button', class: 'btn primary', onclick: () => { chiudi(); estraiRapido(azione); } }, ic('extract', 17), AZIONI[azione]),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: chiudi }, ic('x', 18)));
  }
  /* ---------- che cosa c'è nell'archivio, e cosa farne con file360 ----------
     Dai nomi subito, poi (per gli XML) da un'occhiata all'inizio del file: fatture elettroniche → «Fatture»; bilanci
     XBRL → «XBRL»; più PDF o foto → «Vedi tutti» (le anteprime da scorrere nel visore di file360) e «Unisci»; file
     firmati → «Firme». Un clic passa a file360 solo i file che servono, sempre sul computer. */
  const FATTURA_NOME = /^[A-Z]{2}[A-Z0-9]{2,28}_[A-Z0-9]{1,5}(_[A-Z]{2}_[0-9]{3})?\.xml(\.p7m)?$/i;
  function idee(a) {
    if (a.idee) return a.idee;
    const tutti = fileSotto(a.radice).filter(n => !n.sistema);
    const I = a.idee = { fatture: [], xbrl: [], pdf: [], img: [], firmati: [], letti: false };
    const xml = [];
    for (const n of tutti) {
      const e = ext(n.nome), nm = n.nome;
      if (FATTURA_NOME.test(nm)) I.fatture.push(n);
      else if (e === 'xbrl') I.xbrl.push(n);
      else if (e === 'xml') xml.push(n);
      else if (e === 'pdf') I.pdf.push(n);
      else if (/^(jpg|jpeg|jfif|png|webp|gif|bmp|heic|heif|tif|tiff|avif)$/.test(e)) I.img.push(n);
      else if (/^(p7m|tsd|m7m)$/.test(e)) I.firmati.push(n);
    }
    // gli XML con un nome qualsiasi: si guarda l'inizio (al massimo 60 file piccoli)
    (async () => {
      for (const n of xml.slice(0, 60)) {
        if (n.size > 8e6 || (Z.serveP(n.v) && !st.pw)) continue;
        const b = await blobDi(n, { zitto: true }); if (!b) continue;
        const t = await b.slice(0, 6000).text();
        if (/FatturaElettronica/.test(t)) I.fatture.push(n); else if (/xbrl/i.test(t)) I.xbrl.push(n);
      }
      I.letti = true;
      if (st.a && corr() === a) { const v = $('#cz-idee'), nuovo = barraIdee(); if (v && nuovo) v.replaceWith(nuovo); else if (!v && nuovo) ($('#cz-proponi') || $('#cz .cz-testa'))?.after(nuovo); }
    })();
    return I;
  }
  function barraIdee() {
    const a = corr(); if (!a) return null;
    const I = idee(a), voci = [];
    const btn = (icona, testo, fn, primo = false) => h('button', { type: 'button', class: 'btn sm' + (primo ? ' primary' : ''), onclick: fn }, ic(icona, 15), testo);
    const vedibili = [...I.pdf, ...I.img];
    if (I.fatture.length) voci.push([plur(I.fatture.length, 'fattura elettronica', 'fatture elettroniche'), btn('invoice', I.fatture.length > 1 ? 'Apri le fatture' : 'Apri la fattura', () => apriInFile360(I.fatture, 'fatture'), true)]);
    if (I.xbrl.length) voci.push([plur(I.xbrl.length, 'bilancio XBRL', 'bilanci XBRL'), btn('xbrl', 'Leggi il bilancio', () => apriInFile360(I.xbrl.slice(0, 1), 'xbrl'), !I.fatture.length)]);
    if (vedibili.length > 1) {
      const lab = I.pdf.length && I.img.length ? `${plur(I.pdf.length, 'PDF', 'PDF')} e ${plur(I.img.length, 'foto', 'foto')}` : I.pdf.length ? plur(I.pdf.length, 'PDF', 'PDF') : plur(I.img.length, 'foto', 'foto');
      const troppi = vedibili.length > 200;
      voci.push([lab,
        btn('grid', troppi ? 'Vedi i primi 200' : 'Vedi tutti', () => apriInFile360(vedibili.slice(0, 200), 'galleria'), !voci.length),
        I.pdf.length > 1 ? btn('merge', `Unisci i ${I.pdf.length} PDF`, () => apriInFile360(I.pdf, 'unisci')) : null,
        I.img.length > 1 && !I.pdf.length ? btn('photo', 'Foto in un PDF', () => apriInFile360(I.img, 'immagini')) : null]);
    }
    if (I.firmati.length) voci.push([plur(I.firmati.length, 'file firmato', 'file firmati'), btn('seal', 'Verifica le firme', () => apriInFile360(I.firmati, 'firme'))]);
    if (!voci.length) return null;
    return h('div', { id: 'cz-idee', class: 'cz-idee', role: 'region', 'aria-label': 'Cosa fare con questi file' },
      h('span', { class: 'cz-id-t' }, ic('wand', 16), 'Nell’archivio'),
      voci.map(([t, ...bs]) => h('div', { class: 'cz-idea' }, h('span', { class: 'cz-idea-t' }, t), bs)));
  }
  function avvia() {
    const attende = (/[?&]apri(=|&|$)/.test(location.search) && 'launchQueue' in window) || /[?&]consegna=/.test(location.search);
    if (attende) stato('Apro l’archivio…'); else vuoto();
    if ('launchQueue' in window) launchQueue.setConsumer(p => arrivo(p.files || []));
    // passati dalla pagina principale di file360 (tasto destro con l'app che ha ancora il manifest di prima)
    const cid = location.search.match(/[?&]consegna=([a-z0-9]{6,24})/)?.[1];
    if (cid) {
      Consegne.prendi(cid).then(v => { try { history.replaceState(null, '', location.pathname); } catch { } if (v?.voci?.length) arrivo(v.voci); else vuoto(); }, () => vuoto());
    }
    if (attende) setTimeout(() => { if (!st.a) vuoto(); }, 4000);
    // trascinare uno ZIP nella finestra
    addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); document.body.classList.add('cz-drop'); } });
    addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('cz-drop'); });
    addEventListener('drop', async e => {
      document.body.classList.remove('cz-drop'); if (!e.dataTransfer?.files?.length) return; e.preventDefault();
      const items = [...e.dataTransfer.items].filter(x => x.kind === 'file');
      const hs = await Promise.all(items.map(x => x.getAsFileSystemHandle?.().catch(() => null) || null));
      [...e.dataTransfer.files].forEach((f, i) => apri(hs[i] && hs[i].kind === 'file' ? hs[i] : f, { aggiungi: i > 0 || !!st.a }));
    });
    addEventListener('resize', () => disegnaRighe(true));
    Consegne.pulisci();
  }
  return { avvia, apri, _arrivo: arrivo, _stato: () => st, _estrai: estrai, _Ricordo: Ricordo };
})();

/* lo scambio con le altre finestre di file360: i file restano nel browser (IndexedDB) giusto il tempo di passare */
const Consegne = (() => {
  let p = null; const db = () => p ||= new Promise((ok, ko) => { const r = indexedDB.open('file360-consegne', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  const op = async (m, f) => { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction('kv', m), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q?.result); t.onerror = () => ko(t.error); }); };
  return {
    async prendi(id) { let v; await op('readwrite', s => { const q = s.get(id); q.onsuccess = () => { v = q.result; s.delete(id); }; return q; }); return v; },
    async metti(v) { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); await op('readwrite', s => s.put(v, id)); return id; },
    async pulisci() { try { const ks = await op('readonly', s => s.getAllKeys()); const vecchi = ks.filter(k => Date.now() - parseInt(String(k).slice(0, 8), 36) > 3600e3); if (vecchi.length) await op('readwrite', s => vecchi.forEach(k => s.delete(k))); } catch { } },
  };
})();

Cartella.avvia();
