import { T_CESSIONE, T_SM, dt, dtFile, eur, nf } from './codici.js';
import { zipCreate } from './zip-file.js';
/* FattureKit: nome del file, righe di prestazione e file Excel (.xlsx nativo) */
/* =========================================================================
     10. NOME DEL FILE
     ========================================================================= */
export function controparte(inv, tipo) {
  return tipo === 'passive' ? inv.cedente : inv.cessionario;
}

export function pulisci(s, finale) {
  let v = String(s || '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  /* Windows non tollera punti o spazi in coda: li tolgo solo al nome completo */
  if (finale) v = v.replace(/[.\s]+$/, '').trim();
  return v;
}

export function nomeFile(inv, cfg) {
  const cp = controparte(inv, cfg.tipo);
  const prefisso = cfg.tipopref ? inv.tipoBreve : 'Fattura';
  let nome = pulisci(cp.nome);
  if (nome.length > 70)
    nome = nome
      .slice(0, 70)
      .replace(/\s+\S*$/, '')
      .trim();
  if (!nome) nome = 'Controparte';
  let base = prefisso + ' ' + nome + ' n. ' + pulisci(inv.numero) + ' del ' + dtFile(inv.data);
  base = pulisci(base, true);
  if (base.length > 150) base = base.slice(0, 150).trim();
  return base + '.pdf';
}

export function nomiUnivoci(list, cfg) {
  const visti = new Map();
  return list.map(inv => {
    let nome = nomeFile(inv, cfg);
    const chiave = nome.toLowerCase();
    if (visti.has(chiave)) {
      const k = visti.get(chiave) + 1;
      visti.set(chiave, k);
      nome = nome.replace(/\.pdf$/i, '') + ' (' + k + ').pdf';
    } else visti.set(chiave, 1);
    return nome;
  });
}

/* =========================================================================
     7. ESPLOSIONE IN RIGHE DI PRESTAZIONE
     Una riga per ogni DettaglioLinee. Imposta e ritenuta non esistono a
     livello di riga nel tracciato: vengono derivate e la derivazione è
     dichiarata, non nascosta.
     ========================================================================= */
export function nomeControparte(inv, tipo) {
  const a = controparte(inv, tipo);
  return a && a.nome ? a.nome : '';
}

function codiceIvaRiga(l) {
  if (l.natura) return l.natura;
  return l.iva != null ? nf(l.iva, l.iva % 1 ? 2 : 0) + '%' : '';
}

/* ripartizione di un totale di documento sulle righe, in proporzione
     all'importo, con l'ultimo centesimo assegnato per differenza */
function riparti(totale, pesi) {
  const somma = pesi.reduce((a, v) => a + Math.abs(v), 0);
  const out = pesi.map(() => 0);
  if (!totale || !somma) return out;
  let residuo = totale;
  for (let i = 0; i < pesi.length; i++) {
    if (i === pesi.length - 1) {
      out[i] = Math.round(residuo * 100) / 100;
      break;
    }
    const q = Math.round(totale * (Math.abs(pesi[i]) / somma) * 100) / 100;
    out[i] = q;
    residuo -= q;
  }
  return out;
}

function scontiRiga(l) {
  return (l.sconti || [])
    .map(s2 =>
      [s2.tipo || '', T_SM[s2.tipo] ? T_SM[s2.tipo].toLowerCase() : '', s2.perc != null ? nf(s2.perc, 2) + '%' : '', s2.importo != null ? eur(s2.importo) : '']
        .filter(Boolean)
        .join(' '),
    )
    .join('  \u00b7  ');
}

function gestionaliRiga(l) {
  return (l.gestionali || []).map(g => [g.t, g.rt, g.rn, g.rd ? dt(g.rd) : ''].filter(Boolean).join(' ')).join('  \u00b7  ');
}

/* Il riferimento normativo non sta nella riga di dettaglio delle fatture
     ordinarie ma nel riepilogo IVA: lo si ritrova abbinando aliquota e natura.
     Nelle semplificate è invece già sulla riga. */
function normaRiga(l, inv) {
  if (l.norma) return l.norma;
  const nat = l.natura || '';
  const riep = inv.riepiloghi || [];
  /* prima l'abbinamento pieno su natura e aliquota, poi solo sulla natura */
  let r = riep.find(x => (x.natura || '') === nat && ((x.iva == null && l.iva == null) || Number(x.iva) === Number(l.iva)));
  if (!r && nat) r = riep.find(x => (x.natura || '') === nat);
  if (!r && !nat && riep.length === 1) r = riep[0];
  return r && r.norma ? r.norma : '';
}

function codiciRiga(l) {
  return (l.codici || []).map(c => [c.t, c.v].filter(Boolean).join(' ')).join('  \u00b7  ');
}

export function esplodi(inv) {
  const righe = inv.righe || [];
  /* 6. una fattura senza righe di dettaglio non deve sparire dall'elenco */
  if (!righe.length)
    return [
      {
        id: inv.id + '-0',
        inv: inv,
        n: '',
        vuota: true,
        desc: '',
        codici: '',
        qta: null,
        um: '',
        prezzo: null,
        periodo: '',
        sconti: '',
        gestionali: '',
        rifAmm: '',
        cessione: '',
        conRitenuta: false,
        norma: '',
        importo: inv.totale != null ? null : null,
        codIva: (inv.codiciIva || []).join(' \u00b7 '),
        imposta: null,
        ritenuta: null,
        derivata: false,
      },
    ];
  /* imposta: dall'aliquota della riga, azzerata quando c'è una natura */
  const imposte = righe.map(l => {
    if (l.imposta != null) return l.imposta;
    if (l.natura || !l.iva) return 0;
    return Math.round((l.totale || 0) * l.iva) / 100;
  });
  /* ritenuta: il documento la espone solo in testata. La ripartisco sulle
       righe marcate Ritenuta=SI; se nessuna lo è, su tutte in proporzione. */
  const marcate = righe.map(l => l.ritenuta === 'SI');
  const qualcunaMarcata = marcate.some(Boolean);
  const pesi = righe.map((l, i) => (qualcunaMarcata && !marcate[i] ? 0 : l.totale || 0));
  const ritenute = riparti(inv.ritenutaTot || 0, pesi);
  return righe.map((l, i) => ({
    id: inv.id + '-' + i,
    inv: inv,
    n: l.n,
    vuota: false,
    /* 7. la descrizione conserva gli a capo originali: si perderebbe la struttura */
    desc: (l.desc || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .split('\n')
      .map(x => x.trim())
      .filter(Boolean)
      .join('\n'),
    codici: codiciRiga(l),
    sconti: scontiRiga(l),
    gestionali: gestionaliRiga(l),
    rifAmm: l.rifAmm || '',
    norma: normaRiga(l, inv),
    cessione: l.tipo ? l.tipo + (T_CESSIONE[l.tipo] ? ' ' + T_CESSIONE[l.tipo] : '') : '',
    conRitenuta: l.ritenuta === 'SI',
    qta: l.qta,
    um: l.um,
    prezzo: l.prezzo,
    periodo: l.dal || l.al ? dt(l.dal) + (l.al ? ' \u2013 ' + dt(l.al) : '') : '',
    importo: l.totale,
    codIva: codiceIvaRiga(l),
    imposta: imposte[i],
    ritenuta: ritenute[i],
    derivata: l.imposta == null,
  }));
}

/* =========================================================================
     8. SCRITTURA DEL FILE EXCEL (.xlsx nativo, nessuna libreria)
     ========================================================================= */
const xmlEsc = s =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const colonna = n => {
  let s = '';
  n++;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = (n - r - 1) / 26;
  }
  return s;
};

/* data in numero seriale, come Excel la vuole */
export function serialeData(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return null;
  const g = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Math.floor(g / 86400000) + 25569;
}

function cella(rif, v, stile) {
  if (v == null || v === '') return '<c r="' + rif + '"' + (stile ? ' s="' + stile + '"' : '') + '/>';
  if (typeof v === 'number' && isFinite(v)) return '<c r="' + rif + '"' + (stile ? ' s="' + stile + '"' : '') + '><v>' + v + '</v></c>';
  return '<c r="' + rif + '" t="inlineStr"' + (stile ? ' s="' + stile + '"' : '') + '><is><t xml:space="preserve">' + xmlEsc(v) + '</t></is></c>';
}

/* intestazioni: array di {label, w, tipo} — tipo: testo | data | importo */
function xlsx(intestazioni, righe, nomeFoglio) {
  const enc = new TextEncoder();
  const S = { testo: 0, data: 2, importo: 3, capo: 1 };
  let sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<cols>' +
    intestazioni.map((h, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (h.w || 16) + '" customWidth="1"/>').join('') +
    '</cols><sheetData>';
  sheet += '<row r="1">' + intestazioni.map((h, i) => cella(colonna(i) + '1', h.label, S.capo)).join('') + '</row>';
  righe.forEach((r, ri) => {
    const n = ri + 2;
    sheet +=
      '<row r="' +
      n +
      '">' +
      intestazioni
        .map((h, i) => {
          let v = r[i];
          let st = S.testo;
          if (h.tipo === 'data') {
            const s = serialeData(v);
            if (s != null) {
              v = s;
              st = S.data;
            }
          } else if (h.tipo === 'importo') {
            v = v == null || v === '' ? null : Number(v);
            st = S.importo;
          }
          return cella(colonna(i) + n, v, st);
        })
        .join('') +
      '</row>';
  });
  sheet += '</sheetData><autoFilter ref="A1:' + colonna(intestazioni.length - 1) + (righe.length + 1) + '"/>' + '<sheetViews/></worksheet>';
  /* il pannello bloccato va dichiarato prima di sheetData */
  sheet = sheet
    .replace('<sheetViews/>', '')
    .replace(
      '<cols>',
      '<sheetViews><sheetView workbookViewId="0" tabSelected="1">' +
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>',
    );

  const styles =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/>' +
    '<numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEDEDEA"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left/><right/><top/><bottom style="thin"><color rgb="FF808080"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '</cellXfs></styleSheet>';

  const files = [
    {
      name: '[Content_Types].xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '</Types>',
      ),
    },
    {
      name: '_rels/.rels',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>',
      ),
    },
    {
      name: 'xl/workbook.xml',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="' +
          xmlEsc((nomeFoglio || 'Prestazioni').slice(0, 28)) +
          '" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: enc.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          '</Relationships>',
      ),
    },
    { name: 'xl/styles.xml', data: enc.encode(styles) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheet) },
  ];
  return zipCreate(files);
}
