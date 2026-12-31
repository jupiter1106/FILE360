import { openPdf, pageTransform, sec, workspace } from './attrezzi-pdf.js';
import { checkbox, fmtSize, loadLib, pdfSafe, plural, showResult, stripExt } from './avvio.js';
import { FirmaKit } from './firme.js';
import { IS_TOUCH, aggiungiStile, h, ic } from './fondamenta.js';
import { Busy, withBusy } from './lavori.js';
import { PDFDocument, StandardFonts, degrees, pdfDocument, rgb } from './librerie.js';
import { Brand } from './marchio.js';
import { handoff, onLeave } from './navigazione.js';
import { batchMain, batchNote, batchPool, batchRow, batchSlots, uniqueNames } from './ocr-strumento.js';
import { TOOLS } from './strumenti-elenco.js';
import { Viewer } from './visore.js';
import STILE_DEL_MODULO from '../stile/moduli/app-firme-ui.css';
aggiungiStile(STILE_DEL_MODULO, 'app-firme-ui');
/* Firme: interfaccia dello strumento */
/* ============================================================
   Firme digitali e P7M: estrazione del documento, verifica, rapporto
   ============================================================ */
const FirmeUI = (() => {
  const sha256hex = async u => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u))].map(x => x.toString(16).padStart(2, '0')).join('');
  const LEVEL = { ok: ['Firma valida', 'ok'], warn: ['Firma valida, con avvisi', 'warn'], bad: ['Firma NON valida', 'bad'] };
  const yes = v => (v === true ? 'sì' : v === false ? 'no' : '—');

  /* tutte le firme di un risultato, in forma piatta */
  function flatten(res) {
    const out = [];
    if (res.pdfSigs)
      res.pdfSigs.forEach((p, i) =>
        out.push({
          kind: p.docTs ? 'marca' : 'pades',
          idx: i,
          p,
          s: p.sig,
          ts: p.ts,
          label: p.docTs ? 'Marca temporale del documento' : `Firma nel PDF${res.pdfSigs.length > 1 ? ' ' + (i + 1) : ''}`,
        }),
      );
    (res.layers || []).forEach((l, li) => {
      if (l.sigs)
        l.sigs.forEach(s =>
          out.push({
            kind: 'cades',
            layer: li,
            s,
            label: res.layers.filter(x => x.sigs).length > 1 ? `Firma ${li + 1} (busta ${li === 0 ? 'esterna' : 'interna'})` : 'Firma CAdES (.p7m)',
          }),
        );
      else if (l.ts) out.push({ kind: 'marca', ts: l.ts, label: l.label });
    });
    return out;
  }
  const levelOf = it =>
    it.s ? (it.s.level === 'ok' && it.visual && !it.visual.same ? 'warn' : it.s.level) : it.ts ? (it.ts.ok ? 'ok' : 'bad') : it.p?.error ? 'bad' : 'warn';
  function overall(items) {
    if (!items.length) return 'none';
    return items.some(i => levelOf(i) === 'bad') ? 'bad' : items.some(i => levelOf(i) === 'warn') ? 'warn' : 'ok';
  }
  /* righe di dettaglio comuni a pannello e rapporto */
  function details(it) {
    const rows = [],
      s = it.s;
    if (s) {
      const w = s.who || {};
      rows.push(['Firmatario', w.name || '—']);
      if (w.cf) rows.push(['Codice fiscale', w.cf]);
      if (w.org) rows.push(['Organizzazione', w.org + (w.piva ? ` (P.IVA ${w.piva})` : '')]);
      if (w.title) rows.push(['Ruolo', w.title]);
      if (w.email) rows.push(['E-mail', w.email]);
      rows.push([s.timeFromPdf ? 'Data indicata nel PDF' : 'Data dichiarata della firma', s.signingTime ? FirmaKit.fmtTz(s.signingTime) : 'non indicata']);
      if (s.timestamp)
        rows.push([
          'Marca temporale',
          s.timestamp.ok
            ? `${FirmaKit.fmtTz(s.timestamp.time)} · ${s.timestamp.tsa}${s.timestamp.tsaOrg && s.timestamp.tsaOrg !== s.timestamp.tsa ? ' (' + s.timestamp.tsaOrg + ')' : ''}`
            : 'non valida' + (s.timestamp.error ? ': ' + s.timestamp.error : ''),
        ]);
      if (s.cert) {
        rows.push(['Certificato rilasciato da', s.issuer || '—']);
        rows.push(['Validità del certificato', `dal ${FirmaKit.fmt(s.cert.notBefore, false)} al ${FirmaKit.fmt(s.cert.notAfter, false)}`]);
        rows.push(['Numero di serie', s.cert.serial]);
        rows.push([
          'Certificato qualificato',
          yes(s.qualified) +
            (s.qscd ? ' · su dispositivo sicuro (QSCD)' : '') +
            (s.untrusted && s.qualifiedClaim ? ' (si dichiara qualificato, ma chi l’ha rilasciato non è nell’elenco ufficiale)' : ''),
        ]);
        if (s.trustChecked)
          rows.push([
            'Certificatore',
            s.trusted
              ? `${s.trust.name} · nell’elenco AgID dei certificatori qualificati${s.trust.issued ? ' (aggiornato al ' + new Date(s.trust.issued).toLocaleDateString('it-IT') + ')' : ''}`
              : 'non presente nell’elenco ufficiale dei certificatori qualificati (AgID)',
          ]);
      }
      rows.push(['Algoritmo', `${s.alg}${s.hash && !/SHA/.test(s.alg) ? ' · ' + s.hash : ''}`]);
      rows.push([
        'Formato',
        it.kind === 'pades'
          ? 'PAdES' + (it.p?.sub ? ` (${it.p.sub})` : '')
          : s.cades
            ? 'CAdES' + (s.timestamp?.ok ? '-T (con marca temporale)' : '-BES')
            : 'PKCS#7',
      ]);
      if (it.p) {
        if (it.p.reason) rows.push(['Motivo', it.p.reason]);
        if (it.p.location) rows.push(['Luogo', it.p.location]);
        rows.push(['Parte del PDF firmata', it.p.whole ? 'tutto il documento' : 'una versione precedente (dopo sono state aggiunte modifiche o altre firme)']);
      }
    } else if (it.ts) {
      rows.push(['Data e ora certa', it.ts.ok || it.ts.time ? FirmaKit.fmtTz(it.ts.time) : '—']);
      if (it.ts.tsa) rows.push(['Ente (TSA)', it.ts.tsa + (it.ts.tsaOrg && it.ts.tsaOrg !== it.ts.tsa ? ' · ' + it.ts.tsaOrg : '')]);
      if (it.ts.serial) rows.push(['Numero della marca', it.ts.serial]);
      rows.push(['Impronta del documento', it.ts.imprintOk ? 'corrisponde' : it.ts.imprintOk === false ? 'NON corrisponde' : '—']);
      if (it.ts.error) rows.push(['Errore', it.ts.error]);
    } else if (it.p?.error) rows.push(['Errore', it.p.error]);
    return rows;
  }
  const say = (v, yes, no, unk = '') => [v === true ? yes : v === false ? no : unk || yes, v];
  function checks(it) {
    const s = it.s;
    if (!s) return [];
    return [
      // la frase dice sempre com'è andata (non solo l'icona): chi legge in fretta o con un lettore di schermo capisce subito
      say(
        s.integrity,
        'Il documento non è stato modificato dopo la firma',
        'Il documento è stato modificato dopo la firma',
        'Integrità del documento non verificabile',
      ),
      say(
        s.sigOk,
        'La firma corrisponde al certificato del firmatario',
        'La firma non corrisponde al certificato del firmatario',
        'Corrispondenza della firma non verificabile',
      ),
      say(
        s.certAtRef ? s.certAtRef === 'valido' : null,
        'Il certificato era valido al momento della firma',
        s.certAtRef === 'futuro' ? 'Il certificato non era ancora valido al momento della firma' : 'Il certificato era scaduto al momento della firma',
        'Validità del certificato non verificabile',
      ),
      s.essOk != null ? say(s.essOk, 'Il certificato è quello indicato nella firma', 'Il certificato non è quello indicato nella firma') : null,
      s.trustChecked
        ? say(
            s.trusted,
            `Rilasciato da un certificatore qualificato${s.trust?.name ? ' (' + s.trust.name + ')' : ''}`,
            'Rilasciato da un ente che non è nell’elenco ufficiale dei certificatori qualificati',
          )
        : null,
      s.timestamp ? say(s.timestamp.ok, 'Marca temporale valida', 'Marca temporale non valida') : null,
      s.revocation?.checked
        ? say(
            s.revocation.ok,
            `Certificato non revocato al momento della firma (${s.revocation.how === 'OCSP' ? 'risposta del certificatore' : 'lista dei revocati'} inclusa nel file)`,
            'Certificato revocato prima della firma',
          )
        : s.revocation?.found
          ? say(null, '', '', 'Informazioni di revoca incluse nel file, ma non verificabili (manca il certificato di chi le ha firmate)')
          : null,
      s.chain && s.chain.length > 1
        ? say(s.chainOk, 'Catena dei certificati inclusa nel file valida', 'Catena dei certificati inclusa nel file non valida')
        : null,
      it.visual ? say(it.visual.same, 'Nessuna modifica visibile dopo questa firma', 'Il contenuto visibile è cambiato dopo questa firma') : null,
    ].filter(Boolean);
  }

  /* ---------- confronto visivo tra la versione firmata e il PDF finale ---------- */
  async function visualCheck(revBytes, fullBytes) {
    const A = await pdfDocument({ data: revBytes.slice(), isEvalSupported: false }).promise;
    const B = await pdfDocument({ data: fullBytes.slice(), isEvalSupported: false }).promise;
    const changed = [];
    if (A.numPages !== B.numPages) return { same: false, pages: [], note: `il numero di pagine è cambiato (${A.numPages} → ${B.numPages})` };
    for (let i = 1; i <= A.numPages; i++) {
      const pa = await A.getPage(i),
        pb = await B.getPage(i);
      const sc = Math.min(1, 900 / Math.max(pa.view[2], pa.view[3]));
      const va = pa.getViewport({ scale: sc }),
        vb = pb.getViewport({ scale: sc });
      if (Math.abs(va.width - vb.width) > 1 || Math.abs(va.height - vb.height) > 1) {
        changed.push(i);
        continue;
      }
      const draw = async (p, v) => {
        const c = h('canvas', { width: Math.ceil(v.width), height: Math.ceil(v.height) });
        const x = c.getContext('2d');
        x.fillStyle = '#fff';
        x.fillRect(0, 0, c.width, c.height);
        await p.render({ canvasContext: x, viewport: v }).promise;
        return x.getImageData(0, 0, c.width, c.height).data;
      };
      const da = await draw(pa, va),
        db = await draw(pb, vb);
      // le firme aggiunte dopo (campi firma) non contano come modifica
      const masks = [];
      for (const an of await pb.getAnnotations())
        if (an.subtype === 'Widget' && an.fieldType === 'Sig') {
          const r = vb.convertToViewportRectangle(an.rect);
          masks.push([Math.min(r[0], r[2]) - 2, Math.min(r[1], r[3]) - 2, Math.max(r[0], r[2]) + 2, Math.max(r[1], r[3]) + 2]);
        }
      const W = Math.ceil(va.width);
      let diff = 0,
        tot = 0;
      for (let k = 0; k < da.length; k += 4) {
        const px = (k >> 2) % W,
          py = Math.floor((k >> 2) / W);
        if (masks.some(m => px >= m[0] && px <= m[2] && py >= m[1] && py <= m[3])) continue;
        tot++;
        if (Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]) > 90) diff++;
      }
      if (diff > Math.max(12, tot * 0.00005)) changed.push(i);
      pa.cleanup();
      pb.cleanup();
    }
    A.destroy();
    B.destroy();
    return { same: !changed.length, pages: changed };
  }

  /* ---------- rapporto PDF ---------- */
  async function report(res, meta) {
    const pdf = await PDFDocument.create();
    const BF = await Brand.pdfFonts(pdf);
    const F = BF.r,
      FB = BF.b;
    const W = 595.28,
      H = 841.89,
      M = 48;
    let page, y;
    const C = {
      ink: Brand.rgbHex(Brand.C.ink),
      mute: Brand.rgbHex(Brand.C.muted),
      line: Brand.rgbHex(Brand.C.line2),
      ok: rgb(0.09, 0.55, 0.35),
      warn: rgb(0.7, 0.45, 0.05),
      bad: rgb(0.78, 0.16, 0.16),
    };
    const newPage = () => {
      page = pdf.addPage([W, H]);
      y = H - M - 10;
    };
    const need = hgt => {
      if (y - hgt < M + 24) newPage();
    };
    const wrap = (t, font, size, width) => {
      const out = [];
      for (const para of String(t).split('\n')) {
        let line = '';
        for (const w of para.split(' ')) {
          const tryL = line ? line + ' ' + w : w;
          if (font.widthOfTextAtSize(pdfSafe(font, tryL), size) > width && line) {
            out.push(line);
            line = w;
          } else line = tryL;
        }
        out.push(line);
      }
      return out;
    };
    const text = (t, { font = F, size = 10, color = C.ink, x = M, width = W - 2 * M, gap = 3 } = {}) => {
      for (const l of wrap(t, font, size, width)) {
        need(size + gap);
        page.drawText(pdfSafe(font, l), { x, y: y - size, size, font, color });
        y -= size + gap;
      }
    };
    const rowsT = (rows, x0 = M + 8) => {
      for (const [k, v] of rows) {
        const lines = wrap(v, F, 9.5, W - M - x0 - 150);
        need(lines.length * 12.5 + 2);
        page.drawText(pdfSafe(F, k), { x: x0, y: y - 9.5, size: 8.8, font: F, color: C.mute });
        lines.forEach((l, i) => page.drawText(pdfSafe(F, l), { x: x0 + 150, y: y - 9.5 - i * 12.5, size: 9.5, font: F, color: C.ink }));
        y -= lines.length * 12.5 + 2.5;
      }
    };
    newPage();
    page.drawRectangle({ x: M, y: y - 3, width: 28, height: 3, color: Brand.rgbHex(Brand.C.accent) });
    y -= 14;
    page.drawText('Rapporto di verifica delle firme digitali', { x: M, y: y - 19, size: 19, font: BF.x, color: C.ink });
    y -= 31;
    text(`Verifica eseguita il ${FirmaKit.fmtTz(new Date())} con file360, sul dispositivo dell'utente.`, { size: 9, color: C.mute });
    y -= 6;
    rowsT(
      [
        ['File esaminato', meta.fileName],
        ['Dimensione', fmtSize(meta.fileSize)],
        ['Impronta SHA-256', meta.fileHash],
        ...(meta.contentName
          ? [
              ['Documento contenuto', `${meta.contentName} (${meta.contentType})`],
              ['Impronta SHA-256', meta.contentHash],
            ]
          : []),
      ],
      M,
    );
    y -= 8;
    const items = flatten(res),
      ov = overall(items);
    const modified = items.some(i => i.visual && !i.visual.same);
    const head =
      ov === 'ok'
        ? ['ESITO: tutte le firme sono valide', C.ok]
        : ov === 'warn'
          ? [modified ? 'ESITO: firma valida, ma il PDF è stato modificato dopo la firma' : 'ESITO: firme valide, con avvisi da leggere', C.warn]
          : ov === 'bad'
            ? ['ESITO: almeno una firma NON è valida', C.bad]
            : ['ESITO: nessuna firma digitale trovata', C.mute];
    need(30);
    page.drawRectangle({ x: M, y: y - 24, width: W - 2 * M, height: 24, color: head[1], opacity: 0.1 });
    page.drawText(head[0], { x: M + 10, y: y - 16.5, size: 11.5, font: FB, color: head[1] });
    y -= 36;
    items.forEach((it, n) => {
      const lv = levelOf(it),
        col = C[lv];
      need(60);
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: C.line });
      y -= 14;
      page.drawText(pdfSafe(FB, `${n + 1}. ${it.label}`), { x: M, y: y - 11, size: 11.5, font: FB, color: C.ink });
      const st = it.s
        ? it.visual && !it.visual.same && lv === 'warn' && it.s.level === 'ok'
          ? 'Valida, documento modificato dopo'
          : LEVEL[lv][0]
        : it.ts
          ? it.ts.ok
            ? 'Marca temporale valida'
            : 'Marca temporale NON valida'
          : 'Non verificabile';
      const sw = FB.widthOfTextAtSize(st, 10);
      page.drawText(st, { x: W - M - sw, y: y - 11, size: 10, font: FB, color: col });
      y -= 20;
      rowsT(details(it));
      const ck = checks(it);
      if (ck.length) {
        y -= 3;
        for (const [t, v] of ck) {
          need(13);
          const mark = v === true ? 'OK' : v === false ? 'NO' : '—';
          page.drawText(mark, { x: M + 8, y: y - 9.5, size: 8.5, font: FB, color: v === true ? C.ok : v === false ? C.bad : C.mute });
          page.drawText(pdfSafe(F, t), { x: M + 32, y: y - 9.5, size: 9.5, font: F, color: C.ink });
          y -= 12.5;
        }
      }
      const msgs = [
        ...(it.s?.errors || []).map(e => ['Errore', e, C.bad]),
        ...(it.s?.warnings || []).map(e => ['Avviso', e, C.warn]),
        ...(it.s?.notes || []).map(e => ['Nota', e, C.mute]),
        ...(it.visual && !it.visual.same
          ? [
              [
                'Attenzione',
                `Il contenuto visibile è cambiato dopo questa firma${it.visual.pages.length ? ' (pagine ' + it.visual.pages.join(', ') + ')' : ''}${it.visual.note ? ': ' + it.visual.note : ''}.`,
                C.bad,
              ],
            ]
          : []),
      ];
      if (msgs.length) {
        y -= 3;
        for (const [k, t, c] of msgs) text(`${k}: ${t}`, { size: 9, color: c, x: M + 8, width: W - 2 * M - 8 });
      }
      y -= 10;
    });
    y -= 6;
    need(80);
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: C.line });
    y -= 12;
    text('Come leggere questo rapporto', { font: FB, size: 9.5 });
    text(
      'Le verifiche crittografiche (integrità del documento, corrispondenza della firma, validità del certificato alla ' +
        'data, marca temporale) sono state eseguite sul tuo dispositivo, senza inviare il file a nessuno. Non è stato possibile ' +
        'controllare, perché richiedono una connessione a servizi esterni: l’iscrizione dell’ente che ha rilasciato il ' +
        'certificato negli elenchi di fiducia europei/AgID e l’eventuale revoca o sospensione del certificato (OCSP/CRL). Per un ' +
        'controllo con valore legale verifica il file anche con un servizio di verifica ufficiale.',
      { size: 8.5, color: C.mute, gap: 2.5 },
    );
    const n = pdf.getPageCount();
    Brand.decorate(pdf, BF, { label: 'Rapporto di verifica delle firme digitali', ml: M, mr: M, foot: 26 });
    pdf.setTitle('Rapporto di verifica delle firme digitali');
    pdf.setProducer('file360');
    pdf.setCreationDate(new Date());
    return pdf.save();
  }
  /* dicitura in calce: «Firmato digitalmente da …» */
  async function stampSigners(lib, items) {
    const who = items
      .filter(i => i.s?.valid && i.s.who)
      .map(
        i =>
          `${i.s.who.name}${i.s.who.cf ? ' (CF ' + i.s.who.cf + ')' : ''}${(i.s.timestamp?.ok ? i.s.timestamp.time : i.s.signingTime) ? ' il ' + FirmaKit.fmt(i.s.timestamp?.ok ? i.s.timestamp.time : i.s.signingTime, false) : ''}`,
      );
    if (!who.length) return 0;
    const F = await lib.embedFont(StandardFonts.Helvetica);
    const line = pdfSafe(F, `Documento firmato digitalmente da ${[...new Set(who)].join('; ')} · firma verificata il ${FirmaKit.fmt(new Date(), false)}`);
    for (const page of lib.getPages()) {
      const T = pageTransform(page);
      let s = 6.5;
      while (s > 4.5 && F.widthOfTextAtSize(line, s) > T.dw - 40) s -= 0.25;
      const w = F.widthOfTextAtSize(line, s),
        p = T((T.dw - w) / 2, T.dh - 9);
      page.drawText(line, { x: p.x, y: p.y, size: s, font: F, color: rgb(0.35, 0.37, 0.4), rotate: degrees(T.rot) });
    }
    return who.length;
  }

  /* ---------- interfaccia ---------- */
  function card(it) {
    const lv = levelOf(it);
    const ttl = it.s ? it.s.who?.name || 'Firmatario sconosciuto' : it.ts ? 'Marca temporale' : it.label;
    const sub = it.s
      ? `${it.s.untrusted && it.s.valid ? 'Firma integra, certificatore non riconosciuto' : LEVEL[lv][0]}${(it.s.timestamp?.ok ? it.s.timestamp.time : it.s.signingTime) ? ' · ' + FirmaKit.fmt(it.s.timestamp?.ok ? it.s.timestamp.time : it.s.signingTime) : ''}`
      : it.ts
        ? it.ts.ok
          ? 'Valida · ' + FirmaKit.fmt(it.ts.time)
          : 'NON valida'
        : it.p?.error || '';
    const msgs = [
      ...(it.s?.errors || []).map(e => ['bad', e]),
      ...(it.visual && !it.visual.same
        ? [['bad', `Il contenuto visibile è cambiato dopo questa firma${it.visual.pages.length ? ' (pagine ' + it.visual.pages.join(', ') + ')' : ''}.`]]
        : []),
      ...(it.s?.warnings || []).map(e => ['warn', e]),
    ];
    return h(
      'details',
      { class: 'sigc s-' + lv, open: lv !== 'ok' },
      h(
        'summary',
        {},
        h('span', { class: 'sig-badge' }, ic(lv === 'ok' ? 'check' : lv === 'warn' ? 'shield' : 'x', 16, 2.6)),
        h('span', { class: 'sig-t' }, h('b', {}, ttl), h('span', { class: 'muted small' }, it.label + ' · ' + sub)),
      ),
      msgs.length ? h('div', { class: 'sig-msgs' }, ...msgs.map(([k, t]) => h('div', { class: 'sig-m ' + k }, t))) : null,
      h(
        'div',
        { class: 'sig-ck' },
        ...checks(it).map(([t, v]) =>
          h('div', { class: 'ck ' + (v === true ? 'y' : v === false ? 'n' : 'u') }, ic(v === true ? 'check' : v === false ? 'x' : 'shield', 14, 2.6), t),
        ),
      ),
      h('dl', { class: 'sig-dl' }, ...details(it).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    );
  }

  // apre e verifica un file (PDF firmato o busta .p7m/.tsd/.m7m)
  async function openSigned(file, onStep = () => {}) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.length) throw new Error(`«${file.name}» è vuoto.`);
    let res;
    if (FirmaKit.isPdf(bytes)) {
      const pdfSigs = await FirmaKit.pdfSignatures(bytes);
      res = { pdfSigs, layers: [], content: bytes, type: FirmaKit.sniff(bytes), name: file.name, isPdfInput: true };
      for (const p of pdfSigs)
        if (!p.whole && p.sig) {
          onStep();
          try {
            p.visual = await visualCheck(bytes.slice(0, p.covers), bytes);
          } catch (e) {
            console.warn(e);
          }
        }
    } else {
      res = await FirmaKit.open(bytes, file.name);
      if (!res.signed) throw new Error('non è un file firmato digitalmente riconosciuto (.p7m, .tsd, .m7m) né un PDF');
    }
    const items = flatten(res);
    if (res.pdfSigs)
      items.forEach(it => {
        if (it.p?.visual) it.visual = it.p.visual;
      });
    const ov = overall(items);
    const meta = {
      fileName: file.name,
      fileSize: bytes.length,
      fileHash: await sha256hex(bytes),
      contentName: res.isPdfInput ? '' : res.name,
      contentType: res.type.label,
      contentHash: res.isPdfInput ? '' : await sha256hex(res.content),
    };
    const signers = [...new Set(items.filter(i => i.s?.who).map(i => i.s.who.name))];
    return { file, bytes, res, items, ov, meta, signers };
  }
  const OV_SHORT = { ok: 'Firma valida', warn: 'Firma valida, con avvisi', bad: 'Firma NON valida', none: 'Nessuna firma' };
  const ovShort = o => (o.ov !== 'bad' && o.items.some(i => i.s?.untrusted && i.s.valid) ? 'Firma integra, certificatore non riconosciuto' : OV_SHORT[o.ov]);

  // più file insieme: ognuno verificato e, se è una busta, estratto; i risultati restano separati
  async function startMany(stage, files) {
    const rows = files.map(f => batchRow(f.name, fmtSize(f.size), ic('seal', 22)));
    const opened = new Array(files.length).fill(null);
    const st = { reports: false, appendReport: false, stamp: false };
    let openErrors = [];
    await withBusy('Verifica delle firme…', async () => {
      const { results, errors } = await batchPool(rows, batchSlots(files.length, false), async (i, r, ctx, prog) => {
        const o = await openSigned(files[i], () => prog(0.5, 'Confronto con la versione firmata…'));
        const lv = o.ov === 'none' ? 'none' : o.ov;
        r.subEl.textContent = `${o.res.isPdfInput ? 'PDF' : o.res.type.label + ' estratto: ' + o.res.name} · ${fmtSize(o.res.content.length)}${o.signers.length ? ' · ' + o.signers.join(', ') : ''}`;
        r.done(ovShort(o) || 'Fatto');
        r.el.classList.add('sv-' + lv);
        return o;
      });
      results.forEach((o, i) => {
        opened[i] = o;
      });
      openErrors = errors;
    });
    const ok = opened.filter(Boolean);
    if (!ok.length) throw new Error('Nessuno dei file è un documento firmato digitalmente riconosciuto.');
    rows.forEach((r, i) => {
      if (!opened[i]) r.stEl.textContent = 'Non riconosciuto';
    });
    const allPdf = ok.every(o => o.res.isPdfInput);
    const nBad = ok.filter(o => o.ov === 'bad').length,
      nPdfOut = ok.filter(o => o.res.type.ext === 'pdf' && !o.res.isPdfInput).length;
    const counts = ['ok', 'warn', 'bad', 'none'].map(k => [k, ok.filter(o => o.ov === k).length]).filter(x => x[1]);
    const mainEl = batchMain(
      rows,
      `${plural(files.length, 'file', 'file')} · ${counts.map(([k, n]) => `${n} ${{ ok: n > 1 ? 'con firme valide' : 'con firma valida', warn: 'con avvisi', bad: n > 1 ? 'NON validi' : 'NON valido', none: 'senza firma' }[k]}`).join(' · ')}`,
    );
    mainEl.querySelector('.filelist').classList.add('nobar');
    workspace(
      stage,
      mainEl,
      [
        h(
          'div',
          { class: 'sig-head s-' + (nBad ? 'bad' : ok.every(o => o.ov === 'ok') ? 'ok' : 'warn') },
          ic(nBad ? 'x' : 'check', 22, 2.4),
          h(
            'div',
            {},
            h(
              'b',
              {},
              nBad ? `${plural(nBad, 'file con firma non valida', 'file con firma non valida')}` : `${plural(ok.length, 'file verificato', 'file verificati')}`,
            ),
            h(
              'div',
              { class: 'small' },
              'Ogni documento viene estratto dalla sua busta e resta un file separato, con il suo nome. Per il dettaglio delle firme di un singolo file aprilo da solo.',
            ),
          ),
        ),
        sec(
          'Cosa scaricare',
          checkbox(
            'Anche il rapporto di verifica di ogni file (PDF)',
            st.reports,
            v => (st.reports = v),
            'Un rapporto separato per ciascun documento, con firmatari, certificati e controlli eseguiti.',
          ),
          nPdfOut ? checkbox('Aggiungi il rapporto in fondo ai PDF estratti', st.appendReport, v => (st.appendReport = v)) : null,
          nPdfOut
            ? checkbox(
                'Scrivi in calce alle pagine chi ha firmato',
                st.stamp,
                v => (st.stamp = v),
                '«Documento firmato digitalmente da …» in piccolo, in fondo a ogni pagina dei PDF estratti.',
              )
            : null,
        ),
        h(
          'div',
          { class: 'hint' },
          'Verifica fatta sul tuo dispositivo, con l’elenco ufficiale italiano dei certificatori qualificati (AgID) ' +
            'incluso nell’app. La revoca si controlla quando il file contiene la risposta del certificatore (OCSP) o la lista dei ' +
            'certificati revocati (CRL), come nelle firme «a lungo termine»; il controllo online non si fa, per non mandare dati ' +
            'fuori dal dispositivo.',
        ),
      ].filter(Boolean),
      [
        h(
          'button',
          { class: 'btn primary big btn-run', onclick: run },
          ic('download', 18),
          allPdf ? `Scarica i ${ok.length} rapporti di verifica` : `Scarica i ${ok.length} documenti`,
        ),
      ],
    );

    async function run() {
      await withBusy(
        'Preparazione dei file…',
        async () => {
          const outs = [];
          for (const [k, o] of ok.entries()) {
            Busy.check();
            Busy.set(k / ok.length, o.file.name);
            const { res } = o;
            const isPdfContent = res.type.ext === 'pdf';
            const needRep = st.reports || res.isPdfInput || (isPdfContent && st.appendReport);
            const rep = needRep ? await report(res, o.meta) : null;
            const repName = `${FirmaKit.stripName(o.file.name).replace(/\.[a-z0-9]{2,5}$/i, '')}-verifica-firme.pdf`;
            if (res.isPdfInput) {
              outs.push({ name: repName, bytes: rep, info: `Rapporto di verifica di ${o.file.name} · ${ovShort(o)}` });
              continue;
            }
            let content = res.content;
            if (isPdfContent && (st.appendReport || st.stamp)) {
              const lib = await loadLib(content);
              if (st.stamp) await stampSigners(lib, o.items);
              if (st.appendReport) {
                const r = await PDFDocument.load(rep);
                (await lib.copyPages(r, r.getPageIndices())).forEach(p => lib.addPage(p));
              }
              content = await lib.save({ useObjectStreams: true });
            }
            outs.push({ name: res.name, bytes: content, type: res.type.mime, info: `${ovShort(o)}${o.signers.length ? ' · ' + o.signers.join(', ') : ''}` });
            if (st.reports) outs.push({ name: repName, bytes: rep, info: 'Rapporto di verifica' });
          }
          uniqueNames(outs.map(x => x.name)).forEach((n, i) => (outs[i].name = n));
          showResult(outs, {
            title: allPdf ? 'Rapporti pronti' : 'Documenti estratti',
            zipName: 'documenti-estratti.zip',
            note: batchNote(outs.length, openErrors, [
              nBad ? `Attenzione: ${plural(nBad, 'file ha', 'file hanno')} una firma non valida.` : '',
              allPdf ? '' : 'I documenti estratti non contengono più la firma: per inviarli come originali usa i file .p7m.',
            ]),
          });
        },
        { cancellable: true },
      );
    }
  }

  async function start(stage, files) {
    if (files.length > 1) return startMany(stage, files);
    const file = files[0];
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.length) throw new Error(`«${file.name}» è vuoto.`);
    const res = await withBusy('Verifica delle firme…', async () => {
      if (FirmaKit.isPdf(bytes)) {
        const pdfSigs = await FirmaKit.pdfSignatures(bytes);
        const r = { pdfSigs, layers: [], content: bytes, type: FirmaKit.sniff(bytes), name: file.name, isPdfInput: true };
        // revisioni: ciò che è stato aggiunto dopo ogni firma
        for (const p of pdfSigs)
          if (!p.whole && p.sig) {
            Busy.set(0.5, 'Confronto della versione firmata con il PDF attuale…');
            try {
              p.visual = await visualCheck(bytes.slice(0, p.covers), bytes);
            } catch (e) {
              console.warn(e);
            }
          }
        return r;
      }
      const r = await FirmaKit.open(bytes, file.name);
      if (!r.signed) throw new Error(`«${file.name}» non è un file firmato digitalmente riconosciuto (.p7m, .tsd, .m7m) né un PDF.`);
      return r;
    });
    const items = flatten(res);
    if (res.pdfSigs)
      items.forEach(it => {
        if (it.p?.visual) it.visual = it.p.visual;
      });
    const ov = overall(items);
    const isPdfContent = res.type.ext === 'pdf';
    let doc = null;
    if (isPdfContent)
      doc = await withBusy('Apertura del documento…', () => openPdf(new File([res.content], res.name, { type: 'application/pdf' })), { apre: true });
    const st = { appendReport: false, stamp: false };
    const meta = {
      fileName: file.name,
      fileSize: bytes.length,
      fileHash: await sha256hex(bytes),
      contentName: res.isPdfInput ? '' : res.name,
      contentType: res.type.label,
      contentHash: res.isPdfInput ? '' : await sha256hex(res.content),
    };

    let mainEl;
    if (doc) {
      const viewer = new Viewer(doc, { fit: IS_TOUCH ? 'width' : 'page' });
      mainEl = viewer.el;
      requestAnimationFrame(() => viewer.render());
      onLeave(() => viewer.destroy());
    } else {
      let prev;
      if (/^(xml|xbrl|txt)$/.test(res.type.ext)) {
        const t = new TextDecoder('utf-8').decode(res.content.subarray(0, 60000));
        prev = h('pre', { class: 'fx-pre' }, t.length >= 60000 ? t + '\n…' : t);
      } else if (/^(jpg|png)$/.test(res.type.ext))
        prev = h('img', { class: 'fx-img', src: URL.createObjectURL(new Blob([res.content], { type: res.type.mime })), alt: res.name });
      else prev = h('div', { class: 'muted' }, 'Anteprima non disponibile per questo tipo di file: scaricalo e aprilo con il programma adatto.');
      mainEl = h(
        'div',
        { class: 'fx-box' },
        h(
          'div',
          { class: 'fx-head' },
          ic('file', 20),
          h('b', {}, res.name),
          h('span', { class: 'muted small' }, `${res.type.label} · ${fmtSize(res.content.length)}`),
        ),
        res.type.ext === 'xbrl' && TOOLS.xbrl
          ? h(
              'div',
              { class: 'hint' },
              'È un bilancio XBRL: puoi trasformarlo in un PDF leggibile.',
              h(
                'button',
                {
                  class: 'btn sm primary',
                  style: { marginLeft: '8px' },
                  onclick: () => handoff('xbrl', new File([res.content], res.name, { type: 'application/xml' })),
                },
                'Converti in PDF',
              ),
            )
          : null,
        prev,
      );
    }
    const modified = items.some(i => i.visual && !i.visual.same),
      untrusted = items.some(i => i.s?.untrusted && i.s.valid);
    const head = {
      ok: ['Tutte le firme sono valide', 'ok'],
      warn: [
        modified
          ? 'Firma valida, ma il PDF è stato modificato dopo la firma'
          : untrusted
            ? 'Firma integra, ma il certificatore non è riconosciuto'
            : 'Firme valide, con avvisi',
        'warn',
      ],
      bad: ['Attenzione: firma non valida', 'bad'],
      none: ['Nessuna firma digitale in questo PDF', 'none'],
    }[ov];
    const signers = [...new Set(items.filter(i => i.s?.who).map(i => i.s.who.name))];
    const runBtn = h(
      'button',
      { class: 'btn primary big btn-run', onclick: run },
      ic('download', 18),
      res.isPdfInput ? 'Crea il rapporto di verifica' : isPdfContent ? 'Estrai il PDF' : `Estrai il file ${res.type.ext.toUpperCase()}`,
    );
    const side = [
      h(
        'div',
        { class: 'sig-head s-' + head[1] },
        ic(ov === 'ok' ? 'check' : ov === 'none' ? 'file' : ov === 'warn' ? 'shield' : 'x', 22, 2.4),
        h(
          'div',
          {},
          h('b', {}, head[0]),
          h(
            'div',
            { class: 'small' },
            signers.length
              ? 'Firmato da ' + signers.join(', ')
              : res.isPdfInput && !items.length
                ? 'Il PDF non contiene firme digitali: eventuali firme visibili sono solo immagini.'
                : '',
          ),
        ),
      ),
      ...items.map(card),
      res.layers?.length
        ? h(
            'div',
            { class: 'muted small' },
            res.layers.length > 1 ? `Il file conteneva ${res.layers.length} buste una dentro l’altra: sono state aperte e verificate tutte.` : '',
          )
        : null,
      isPdfContent && !res.isPdfInput
        ? sec(
            'Opzioni del PDF estratto',
            checkbox(
              'Aggiungi in fondo il rapporto di verifica',
              st.appendReport,
              v => (st.appendReport = v),
              'Utile per stampare o archiviare il documento insieme all’esito delle firme.',
            ),
            checkbox(
              'Scrivi in calce alle pagine chi ha firmato',
              st.stamp,
              v => (st.stamp = v),
              '«Documento firmato digitalmente da …» in piccolo, in fondo a ogni pagina.',
            ),
          )
        : null,
      h(
        'div',
        { class: 'hint' },
        'Verifica fatta sul tuo dispositivo, con l’elenco ufficiale italiano dei certificatori qualificati (AgID) incluso ' +
          'nell’app. La revoca si controlla quando il file contiene la risposta del certificatore (OCSP) o la lista dei certificati ' +
          'revocati (CRL), come nelle firme «a lungo termine»; il controllo online non si fa, per non mandare dati fuori dal dispositivo.',
      ),
    ].filter(Boolean);
    workspace(stage, h('div', { class: 'ws-main vw' }, mainEl), side, [runBtn]);

    async function run() {
      await withBusy(
        'Preparazione dei file…',
        async () => {
          const rep = await report(res, meta);
          const outs = [];
          if (res.isPdfInput) {
            outs.push({ name: `${stripExt(file.name)}-verifica-firme.pdf`, bytes: rep, info: 'Rapporto di verifica' });
            res.pdfSigs.forEach((p, i) => {
              if (!p.whole)
                outs.push({
                  name: `${stripExt(file.name)}-versione-firmata-${i + 1}.pdf`,
                  bytes: bytes.slice(0, p.covers),
                  info: `Il PDF com’era quando è stata apposta la firma ${i + 1}`,
                });
            });
            return showResult(outs, { primary: 0, title: 'Rapporto pronto', note: head[0] + '.', zipName: stripExt(file.name) + '-verifica.zip' });
          }
          let content = res.content;
          if (isPdfContent && (st.appendReport || st.stamp)) {
            const lib = await loadLib(content);
            if (st.stamp) await stampSigners(lib, items);
            if (st.appendReport) {
              const r = await PDFDocument.load(rep);
              (await lib.copyPages(r, r.getPageIndices())).forEach(p => lib.addPage(p));
            }
            content = await lib.save({ useObjectStreams: true });
          }
          outs.push({ name: res.name, bytes: content, type: res.type.mime, info: isPdfContent ? 'Documento estratto dal file firmato' : res.type.label });
          outs.push({ name: `${FirmaKit.stripName(file.name).replace(/\.[a-z0-9]{2,5}$/i, '')}-verifica-firme.pdf`, bytes: rep, info: 'Rapporto di verifica' });
          showResult(outs, {
            primary: 0,
            title: isPdfContent ? 'PDF estratto' : 'File estratto',
            note: `${head[0]}${signers.length ? ': ' + signers.join(', ') : ''}. Il documento estratto non contiene più la firma: per inviarlo come originale usa il file .p7m.`,
            zipName: stripExt(file.name) + '.zip',
          });
        },
        { job: true },
      );
    }
  }
  return { start, report, flatten };
})();

export const startFirme = (...a) => FirmeUI.start(...a);
