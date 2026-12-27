import { plural } from '../app/avvio.js';
import { PiiKit } from '../app/pii.js';
import { DocRead } from './letture.js';
/* Visure: camerale (dati dell'impresa e persone con cariche) e catastale (immobili, intestati, valore ai fini IMU).
   Stesse regole delle altre letture (pro/letture.js): il testo arriva dal PDF o dall'OCR con la posizione di ogni pezzo. */
/* ---------- visura camerale: dati dell'impresa e persone con cariche ---------- */
export const CameraleRead = (() => {
  const { boxOf, dateOf } = DocRead;
  const FIELDS = [
    ['denominazione', 'Denominazione', /^(denominazione|ragione sociale|ditta)\b/i],
    ['forma', 'Forma giuridica', /^forma giuridica/i],
    ['cf', 'Codice fiscale', /^codice fiscale(?: e n(?:\.|umero)? ?(?:di |d')?iscr(?:\.|izione)?(?: al)?(?: registro imprese)?)?|^c\.f\./i],
    ['piva', 'Partita IVA', /^partita iva|^p\.? ?iva/i],
    ['rea', 'Numero REA', /^(numero )?r\.?e\.?a\.?\b|^n\.? rea|^numero repertorio economico/i],
    ['sede', 'Sede legale', /^(indirizzo )?sede legale|^indirizzo sede/i],
    ['pec', 'PEC (domicilio digitale)', /^(indirizzo )?pec|^domicilio digitale/i],
    ['costituzione', 'Data di costituzione', /^data (atto di )?costituzione/i],
    ['iscrizione', 'Data di iscrizione', /^data (di )?iscrizione/i],
    ['capitale', 'Capitale sociale', /^capitale sociale|^capitale (sottoscritto|deliberato|versato)/i],
    ['ateco', 'Codice ATECO', /^codice ateco|^attivit[aà] prevalente|^codice:?\s*\d{2}\.\d/i],
    ['stato', 'Stato attività', /^stato (attivit[aà]|impresa)/i],
    ['addetti', 'Addetti', /^(numero )?addetti/i],
    ['inizio', 'Data inizio attività', /^data inizio attivit/i],
    ['telefono', 'Telefono', /^telefono\b/i],
    ['oggetto', 'Oggetto sociale', /^oggetto sociale\b/i],
  ];
  const ROLES =
    /amministratore unico|presidente del consiglio di amministrazione|vice presidente|amministratore delegato|consigliere|socio amministratore|legale rappresentante|titolare|socio accomandatario|socio accomandante|liquidatore|sindaco (effettivo|supplente)|presidente del collegio sindacale|revisore( legale)?|procuratore|institore|socio unico|\bsocio\b|amministratore/i;
  const LABEL_SKIP = /^(pec|e-?mail|iscr|al registro|registro imprese|amministrativo|\(rea\))/i;
  // valore di un'etichetta: nella stessa cella, nella cella a destra o nella riga sotto a destra; poi le righe che continuano
  // allineate al valore (indirizzi e PEC lunghi vanno a capo); si ferma alla prossima etichetta nella colonna delle etichette
  function valueOf(P, i, ci, re, joinTight) {
    const L = P.lines[i],
      c = L.cells[ci],
      m = re.exec(c.text);
    let v = c.text
        .slice(m ? m.index + m[0].length : 0)
        .replace(/^[\s:.\-–'’\/]+/, '')
        .replace(/^al\s+\d{1,2}\/\d{1,2}\/\d{2,4}\s*/i, '')
        .trim(),
      vx = null,
      at = i;
    if (v.length < 3 || LABEL_SKIP.test(v)) v = '';
    if (!v) {
      const nx = L.cells[ci + 1];
      if (nx) {
        v = nx.text;
        vx = nx.x0;
      }
    }
    if (!v)
      for (let j = i + 1; j <= i + 2 && j < P.lines.length; j++) {
        const N = P.lines[j];
        if (N.y - L.y > L.size * 3.4) break;
        const r = N.cells.find(q => q.x0 > c.x1 - 2 && q.x0 > c.x0 + 20);
        if (r) {
          v = r.text;
          vx = r.x0;
          at = j;
          break;
        }
        if (j === i + 1 && Math.abs(N.cells[0].x0 - c.x0) < 8 && !FIELDS.some(f => f[2].test(N.cells[0].text))) {
          v = N.cells[0].text;
          at = j;
          break;
        }
      }
    if (v && vx != null) {
      let prev = P.lines[at].y;
      for (let j = at + 1; j <= at + (/^oggetto/i.test(c.text) ? 12 : 5) && j < P.lines.length; j++) {
        const N = P.lines[j];
        if (N.y - prev > N.size * 2.3) break;
        const vc = N.cells.find(q => Math.abs(q.x0 - vx) < 9),
          lc = N.cells.find(q => q !== vc && Math.abs(q.x0 - c.x0) < 9);
        if (!vc && !lc) continue; // una riga della colonna di sinistra in mezzo (la denominazione che va a capo)
        if (!vc || lc || FIELDS.some(f => f[2].test(vc.text)) || (/:/.test(vc.text) && !joinTight && !/^oggetto/i.test(c.text))) break;
        v += (joinTight ? '' : ' ') + vc.text;
        prev = N.y;
      }
    }
    return v.replace(/\s{2,}/g, ' ').trim();
  }
  const NAME = /^[A-ZÀ-Ý][A-ZÀ-Ý'’.\- ]{2,70}$/;
  const NOT_NAME =
    /^(PROPRIETA|DOMICILIO|CARICA|CONSIGLIERE|PRESIDENTE|AMMINISTRAZIONE|SINDACO|REVISORE|SOCIO|TIPO DI DIRITTO|ELENCO|VISURA|REGISTRO|CAMERA|ATTIVIT|SEZIONE|CAPITALE)/;
  function parse(pg) {
    const out = {},
      boxes = {};
    for (const P of pg)
      for (let i = 0; i < P.lines.length; i++) {
        const L = P.lines[i];
        L.cells.forEach((c, ci) => {
          const t = c.text.trim();
          for (const [k, , re] of FIELDS) {
            if (out[k] || !re.test(t)) continue;
            const v = valueOf(P, i, ci, re, k === 'pec');
            if (v && v.length < (k === 'oggetto' ? 2000 : 300) && (k !== 'pec' || /@/.test(v))) {
              out[k] = k === 'oggetto' ? v.slice(0, 600) : v;
              boxes[k] = boxOf(L, c.x0);
            }
          }
        });
      }
    const all = pg.map(x => x.text).join('\n');
    // denominazione nel titolo della prima pagina (visura del Registro Imprese): le righe a sinistra sotto «VISURA …»
    if (!out.denominazione && pg[0]) {
      const P = pg[0],
        k0 = P.lines.findIndex(L => /visura\s+(ordinaria|storica|camerale)/i.test(L.text));
      if (k0 >= 0) {
        const parts = [];
        for (const L of P.lines.slice(k0 + 1, k0 + 14)) {
          if (/qr code|^attivit|il qr/i.test(L.text)) break;
          const left = L.cells.filter(c => c.x0 < P.w * 0.45 && !/^[A-Z0-9]{4,8}$/.test(c.text.trim()));
          if (left.length) parts.push(left.map(c => c.text).join(' '));
        }
        if (parts.length) {
          out.denominazione = parts.join(' ').replace(/\s+/g, ' ').trim();
          boxes.denominazione = boxOf(P.lines[k0 + 1] || P.lines[k0]);
        }
      }
    }
    if (out.cf) {
      const c = (/\b(\d{11}|[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z])\b/i.exec(out.cf) || [])[1];
      if (c) out.cf = c.toUpperCase();
    }
    if (out.piva) {
      const c = (/\b\d{11}\b/.exec(out.piva) || [])[0];
      if (c) out.piva = c;
    }
    if (!out.piva && out.cf && /^\d{11}$/.test(out.cf)) out.piva = out.cf;
    if (out.rea) {
      const c = /\b([A-Z]{2})\s*[-–]?\s*(\d{4,8})\b/.exec(out.rea) || [];
      if (c[2]) out.rea = `${c[1]}-${c[2]}`;
    }
    if (out.capitale) {
      const m = /([\d.]+,\d{2})/.exec(out.capitale);
      if (m) out.capitale = m[1] + ' €';
    }
    if (out.ateco) {
      const m = /(\d{2}\.\d{1,2}(?:\.\d{1,2})?)\s*[-–]?\s*(.*)/.exec(out.ateco);
      if (m) out.ateco = m[1] + (m[2] ? ' - ' + m[2].slice(0, 120) : '');
    }
    if (out.sede) out.sede = out.sede.replace(/\s*luogo di conservazione.*$/i, '').replace(/\s*telefono:?.*$/i, '');
    if (out.telefono) out.telefono = (/[\d+][\d\s\/.\-]{5,}/.exec(out.telefono) || [out.telefono])[0].trim();
    if (out.addetti) out.addetti = (/\d[\d.]*/.exec(out.addetti) || [out.addetti])[0];
    if (!out.pec) {
      const m =
        /\b[\w.+-]+@(?:pec|legalmail|postacert|cert|arubapec|pec\.[\w-]+)\.[\w.]+\b/i.exec(all) || /\b[\w.+-]+@[\w-]+\.(?:pec\.it|legalmail\.it)\b/i.exec(all);
      if (m) out.pec = m[0].toLowerCase();
    }
    const capN = out.capitale ? DocRead.amt(out.capitale.replace(/\s*€/, '')) : null;
    // persone: per sezione (soci, amministratori, sindaci) con quota, diritto, carica e data di nomina
    const people = [],
      seen = new Set();
    let sect = '',
      quota = null;
    // tutte le righe in fila, anche tra una pagina e l'altra (un blocco può continuare sulla pagina dopo)
    const FL = pg.flatMap(P => P.lines.map(L => ({ L, P })));
    FL.forEach(({ L, P }, i) => {
      const t = L.text.trim();
      if (!/\.{4}/.test(t)) {
        if (/^\d{1,2}\s+soci e titolari/i.test(t)) sect = 'soci';
        else if (/^\d{1,2}\s+amministratori/i.test(t)) sect = 'amm';
        else if (/^\d{1,2}\s+sindaci|^\d{1,2}\s+organi di controllo/i.test(t)) sect = 'sind';
        else if (/^\d{1,2}\s+titolari di (altre )?cariche/i.test(t)) sect = 'car';
        else if (/^\d{1,2}\s+[A-Z][a-zà-ù]/.test(t) && L.cells.length === 1 && L.cells[0].x0 < P.w * 0.1) {
          sect = sect === 'soci' || sect === 'amm' || sect === 'sind' || sect === 'car' ? '' : sect;
        }
      }
      const qm = /quota di nominali:?\s*([\d.]+,\d{2})/i.exec(t);
      if (qm) quota = DocRead.amt(qm[1]);
      for (const cf of PiiKit.cfsOf(t)) {
        const key = cf + '|' + sect + '|' + (sect === 'soci' ? quota : '');
        if (seen.has(key) || cf === out.cf) continue;
        seen.add(key); // un socio può avere una quota sua e una in comune: sono due righe
        const isName = c => c && c.x0 < P.w * 0.4 && NAME.test(c.text.trim()) && !NOT_NAME.test(c.text.trim().toUpperCase()) && !/\d/.test(c.text);
        let nome = '';
        const own = L.cells.find(isName);
        if (own) nome = own.text.trim();
        else
          for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
            const c = FL[j].L.cells.find(isName);
            if (c) {
              nome = c.text.trim();
              break;
            }
          }
        if (!nome)
          nome = L.text
            .split(cf)[0]
            .replace(/codice fiscale:?|c\.f\.:?|nat[oa] a.*$/gi, '')
            .replace(/[,;:]\s*$/, '')
            .trim();
        // nome che va a capo sotto (es. il secondo nome)
        const nx = FL[i + 1]?.L;
        const cont = nx && nx.cells.find(c => isName(c) && c.text.trim().split(' ').length <= 2);
        if (own && cont && !PiiKit.cfsOf(nx.text).length) nome += ' ' + cont.text.trim();
        const near = FL.slice(i, i + 16)
          .map(x => x.L.text)
          .join(' \n ');
        let role = '',
          dal = '',
          q = '';
        if (sect === 'soci') {
          // solo le righe di questa persona: fino al prossimo codice fiscale o alla prossima quota
          const own = [];
          for (let j = i; j < Math.min(FL.length, i + 7); j++) {
            const tx = FL[j].L.text;
            if (j > i && (PiiKit.cfsOf(tx).length || /quota di nominali/i.test(tx))) break;
            own.push(tx);
          }
          const mine = own.join(' \n ');
          const dir = /tipo di diritto:?\s*([a-zà-ù' ]+)/i.exec(mine),
            rag = /in ragione di\s*(\d+\s*\/\s*\d+)/i.exec(mine);
          role = 'Socio' + (dir ? ' · ' + dir[1].trim().replace(/a['’]$/i, 'à') : '') + (rag ? ' ' + rag[1].replace(/\s/g, '') : '');
          if (quota != null) {
            const share = rag
              ? (() => {
                  const [a, b] = rag[1].split('/').map(Number);
                  return b ? a / b : 1;
                })()
              : 1;
            q =
              DocRead.fmt(quota) +
              ' €' +
              (capN ? ` (${((quota / capN) * 100).toLocaleString('it-IT', { maximumFractionDigits: 2 })}%${share < 1 ? ', in comune' : ''})` : '');
          }
        } else {
          const crow = FL.slice(i, i + 18)
            .map(x => x.L)
            .find(x => x.cells[0] && /^carica$/i.test(x.cells[0].text.trim()));
          if (crow && crow.cells[1]) role = crow.cells[1].text.trim();
          // il ruolo scritto sopra il nome (es. «Consigliere»), se la riga «carica» non si trova
          if (!role)
            for (let j = i - 1; j >= Math.max(0, i - 3) && !role; j--) {
              const c = FL[j].L.cells.find(x => ROLES.test(x.text) && x.text.length < 50);
              if (c) role = c.text.trim();
            }
          if (!role) role = (ROLES.exec(near) || [''])[0];
          const nom = /(?:data atto di nomina|nominat[oa]\s*(?:con atto)?\s*(?:del|in data)?)[:\s]*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})/i.exec(near);
          if (nom) dal = DocRead.dateIt(dateOf(nom[1]));
          if (sect === 'sind' && !role) role = 'Organo di controllo';
        }
        if (!sect || sect === 'soci' || sect === 'amm' || sect === 'sind' || sect === 'car' || role)
          people.push({
            nome: nome.slice(0, 80),
            cf,
            role: role ? role.charAt(0).toUpperCase() + role.slice(1).toLowerCase() : '',
            dal,
            quota: q,
            box: boxOf(L),
          });
      }
    });
    const checks = [];
    if (out.cf)
      checks.push(
        PiiKit.cfValid(out.cf) || PiiKit.pivaValid(out.cf)
          ? { ok: true, msg: `Codice fiscale ${out.cf} con cifra di controllo corretta.` }
          : { ok: false, msg: `Il codice fiscale ${out.cf} non ha la cifra di controllo corretta: controllalo.` },
      );
    if (out.piva && out.piva !== out.cf)
      checks.push(
        PiiKit.pivaValid(out.piva)
          ? { ok: true, msg: `Partita IVA ${out.piva} corretta.` }
          : { ok: false, msg: `La partita IVA ${out.piva} non è corretta: controllala.` },
      );
    // le quote dei soci devono sommare il capitale sociale
    const soci = people.filter(p => /^Socio/.test(p.role));
    if (soci.length && capN) {
      let sum = 0,
        last = null;
      for (const P of pg)
        for (const L of P.lines) {
          const qm = /quota di nominali:?\s*([\d.]+,\d{2})/i.exec(L.text);
          if (qm) {
            sum += DocRead.amt(qm[1]);
            last = qm[1];
          }
        }
      void last;
      const d = Math.round((sum - capN) * 100) / 100;
      checks.push(
        Math.abs(d) < 0.01
          ? { ok: true, msg: `I conti tornano: le quote dei soci sommano ${DocRead.fmt(sum)} €, come il capitale sociale.` }
          : { ok: false, msg: `Le quote dei soci sommano ${DocRead.fmt(sum)} € ma il capitale sociale è ${DocRead.fmt(capN)} €: controlla l’elenco dei soci.` },
      );
    }
    const nAmm = /amministratori\s+(\d+)\b/i.exec(all),
      am = people.filter(p => p.role && !/^Socio/.test(p.role)).length;
    if (nAmm && am && +nAmm[1] !== am && !/sindac/i.test(nAmm[0]))
      checks.push({ ok: null, msg: `La visura indica ${nAmm[1]} amministratori; ne ho letti ${am} con il codice fiscale.` });
    if (!out.denominazione) checks.push({ ok: null, msg: 'Denominazione non trovata: la visura potrebbe avere un formato diverso.' });
    const rows = FIELDS.filter(([k]) => out[k]).map(([k, label]) => ({ label, v: out[k], box: boxes[k] }));
    return { kind: 'camerale', data: out, rows, people, checks, ok: rows.length >= 2 };
  }
  return { parse, FIELDS };
})();

/* ---------- visura catastale: immobili (fabbricati e terreni), intestati, valore ai fini IMU ---------- */
export const CatastoRead = (() => {
  const { tokens, boxOf, amt } = DocRead;
  // coefficienti IMU per categoria (rendita rivalutata del 5%)
  const coefOf = cat => {
    if (!cat) return null;
    const [g, n] = cat.split('/');
    const k = +n;
    if (g === 'A') return k === 10 ? 80 : 160;
    if (g === 'B') return 140;
    if (g === 'C') return k === 1 ? 55 : [3, 4, 5].includes(k) ? 140 : 160;
    if (g === 'D') return k === 5 ? 80 : 65;
    return null;
  };
  const QUAL =
    /\b(SEMINATIVO(?: ARBORATO| IRRIGUO)?|ULIVETO|VIGNETO|FRUTTETO|PASCOLO(?: ARBORATO| CESPUGLIATO)?|PRATO|BOSCO (?:CEDUO|ALTO|MISTO)|INCOLTO (?:PRODUTTIVO|STERILE)|AGRUMETO|CANNETO|ORTO(?: IRRIGUO)?|ENTE URBANO|FABBRICATO RURALE|CASTAGNETO|NOCCIOLETO|SEMIN ARBOR|SEMIN IRRIG|PASC CESPUG)\b/;
  // visura «per soggetto» o «per immobile» del formato attuale: un blocco per immobile (dati identificativi, indirizzo,
  // classamento, superficie, intestati) su due colonne; a destra le causali, che non servono
  function parseRecords(pg, com) {
    const L = [];
    for (const P of pg)
      for (const ln of P.lines) {
        const left = ln.cells.filter(c => c.x0 < P.w * 0.47);
        if (!left.length) continue;
        const t = left
          .map(c => c.text)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!t || /^(direzione provinciale|ufficio provinciale|servizi catastali|data:|ora:|numero pratica|pag:)/i.test(t)) continue;
        L.push({ t, ln });
      }
    const recs = [];
    let r = null,
      owner = null;
    const E = s0 => DocRead.amt(s0);
    for (let i = 0; i < L.length; i++) {
      const { t, ln } = L[i];
      const st = /immobile di catasto (fabbricati|terreni)/i.exec(t);
      if (st) {
        r = { cat: /terreni/i.test(st[1]) ? 'Terreni' : 'Fabbricati', foglio: '', part: '', sub: '', sez: '', ind: '', box: boxOf(ln), owners: [] };
        recs.push(r);
        owner = null;
        continue;
      }
      if (!r) continue;
      if (/^totale parziale|^totale immobili|^immobili siti nel comune/i.test(t)) {
        r = null;
        continue;
      }
      let m;
      if (!r.foglio && (m = /(?:sezione(?: urbana)?\s+(\w+)\s+)?foglio\s+(\w+)\s+particella\s+(\w+)(?:\s+subalterno\s+(\w+))?/i.exec(t))) {
        r.sez = m[1] || '';
        r.foglio = m[2];
        r.part = m[3];
        r.sub = m[4] || '';
        r.box = boxOf(ln);
      }
      if (/^indirizzo$/i.test(t) && L[i + 1]) r.ind = L[i + 1].t;
      if ((m = /rendita:?\s*(?:euro|€)\s*([\d.]+,\d{2})/i.exec(t))) r.rendita = E(m[1]);
      if ((m = /categoria\s+([A-F])\s?\/\s?(\d{1,2})/i.exec(t))) r.categoria = `${m[1].toUpperCase()}/${m[2]}`;
      if ((m = /classe\s+(\w+)/i.exec(t)) && !r.classe) r.classe = m[1].replace(/[^\w]/g, '');
      if ((m = /consistenza\s+([\d.,]+)\s*(vani|m2|m²|mq|m3|m³|m(?![a-zà-ÿ]))/i.exec(t))) {
        const u = m[2].toLowerCase();
        r.cons = `${m[1]} ${u === 'vani' ? 'vani' : /3|³/.test(u) ? 'm³' : 'm²'}`;
      }
      if ((m = /^totale:?\s*([\d.]+)\s*m(?:2|²|q)?(?![a-z])/i.exec(t))) r.sup = +m[1].replace(/\./g, ''); // il «2» di m² a volte è un pezzo a parte, più in alto
      if ((m = /dominicale:?\s*(?:euro|€)\s*([\d.]+,\d{2})/i.exec(t))) r.rdom = E(m[1]);
      if ((m = /agrario:?\s*(?:euro|€)\s*([\d.]+,\d{2})/i.exec(t))) r.ragr = E(m[1]);
      if ((m = /qualit[aà]:?\s*([A-Z][A-Z ]+?)\s*(?:di\s+)?classe\s+(\w+)/i.exec(t))) {
        r.qualita = m[1].trim().toUpperCase();
        r.classe = m[2];
      }
      if (r.cat === 'Terreni' && (m = /superficie:?\s*(?:(\d+)\s*ha\s*)?(?:(\d+)\s*are\s*)?(?:(\d+)\s*ca)?/i.exec(t)) && (m[1] || m[2] || m[3]))
        r.sup = (+m[1] || 0) * 10000 + (+m[2] || 0) * 100 + (+m[3] || 0);
      // intestati: «1. Cognome Nome», «(CF …)», «Diritto di: Proprieta' per 1000/1000»
      if (
        (m = /^(\d{1,3})\.\s+(?!\s*(?:voltura|costituzione|variazione|frazionamento|denuncia|atto|istrumento|successione))(.{3,80})$/i.exec(t)) &&
        !/\d{2}\/\d{2}\/\d{4}/.test(t)
      ) {
        owner = { nome: m[2].trim(), cf: '', diritto: '', quota: '', box: boxOf(ln) };
        r.owners.push(owner);
      }
      const cfs = PiiKit.cfsOf(t);
      if (owner && cfs.length && !owner.cf) owner.cf = cfs[0];
      if (owner && (m = /diritto di:?\s*([^\d(]+?)\s*(?:per\s+)?(\d+\s*\/\s*\d+)?(?:\s*\(|$)/i.exec(t))) {
        owner.diritto = m[1]
          .trim()
          .replace(/a['’]$/i, 'à')
          .replace(/^propriet[aà]/i, 'Proprietà');
        owner.quota = (m[2] || '').replace(/\s/g, '');
      }
    }
    const rows = recs
      .filter(x => x.foglio && (x.rendita != null || x.rdom != null))
      .map(x => {
        const k = x.categoria ? coefOf(x.categoria) : 135;
        return x.cat === 'Terreni'
          ? { ...x, base: x.rdom != null ? Math.round(x.rdom * 1.25 * 135 * 100) / 100 : null, coef: 135 }
          : { ...x, base: x.rendita != null && k ? Math.round(x.rendita * 1.05 * k * 100) / 100 : null, coef: k };
      });
    return rows;
  }
  function parse(pg) {
    const all = pg.map(x => x.text).join('\n'),
      rows = [],
      owners = [];
    const com = /comune di\s+([A-ZÀ-Ý' .\-]{2,40}?)\s*\(\s*(?:codice:?\s*)?([A-Z]\d{3})\s*\)/i.exec(all);
    let cat = /catasto terreni/i.test(all) && !/catasto fabbricati/i.test(all) ? 'Terreni' : 'Fabbricati',
      cols = null;
    for (const P of pg)
      P.lines.forEach((L, i) => {
        const t = L.text;
        if (/catasto terreni/i.test(t)) cat = 'Terreni';
        else if (/catasto fabbricati/i.test(t)) cat = 'Fabbricati';
        if (/foglio/i.test(t) && /particella|mappale/i.test(t)) {
          const tk = tokens(L),
            at = re => tk.find(k => re.test(k.t));
          cols = { foglio: at(/^foglio/i), part: at(/^(particella|mappale)/i), sub: at(/^sub/i) };
          return;
        }
        const tk = tokens(L),
          nums = tk.filter(k => /^\d{1,5}$/.test(k.t));
        if (nums.length < 2) return;
        let foglio = null,
          part = null,
          sub = '';
        if (cols?.foglio && cols?.part) {
          const near = col =>
            col
              ? nums.filter(k => Math.abs((k.x0 + k.x1) / 2 - (col.x0 + col.x1) / 2) < 26).sort((a, b) => Math.abs(a.x0 - col.x0) - Math.abs(b.x0 - col.x0))[0]
              : null;
          foglio = near(cols.foglio)?.t;
          part = near(cols.part)?.t;
          sub = near(cols.sub)?.t || '';
        }
        if (cat === 'Fabbricati') {
          const c = /\b([A-F])\s?\/\s?(\d{1,2})\b/.exec(t);
          if (!c) return;
          const rend = /(?:euro|€)\s*([\d.]+,\d{2})/i.exec(t) || /\b(\d{1,3}(?:\.\d{3})*,\d{2})\s*$/.exec(t);
          if (!rend) return;
          if (!foglio) {
            const head = t.slice(0, c.index).match(/\b\d{1,5}\b/g) || [];
            const h2 = head.slice(head.length >= 4 && head[0].length <= 2 && +head[0] < 50 ? 1 : 0);
            foglio = h2[0];
            part = h2[1];
            sub = h2[2] || '';
          }
          if (!foglio || !part) return;
          const after = t.slice(c.index + c[0].length);
          const classe = (/^\s*(\d{1,2}|U)\b/.exec(after) || [])[1] || '';
          const cons = /(\d+(?:[.,]\d+)?)\s*(vani|m²|mq|m2|metri quadri|m(?![a-z]))/i.exec(after) || [];
          const sup = (/totale:?\s*(\d+)\s*(?:m²|mq|m2)/i.exec(after + ' ' + (P.lines[i + 1]?.text || '')) || [])[1] || '';
          const r = amt(rend[1]),
            categoria = `${c[1]}/${c[2]}`,
            k = coefOf(categoria);
          let ind = '';
          for (const N of P.lines.slice(i + 1, i + 4)) {
            if (/^(indirizzo|via|viale|v\.le|piazza|p\.zza|corso|strada|localit|largo|vicolo)\b/i.test(N.text)) {
              ind = N.text.replace(/^indirizzo:?\s*/i, '').trim();
              break;
            }
          }
          rows.push({
            cat: 'Fabbricati',
            foglio,
            part,
            sub,
            categoria,
            classe,
            cons: cons[1] ? `${cons[1]} ${cons[2].toLowerCase().replace('mq', 'm²').replace('m2', 'm²')}` : '',
            sup: sup ? +sup : null,
            rendita: r,
            base: r != null && k ? Math.round(r * 1.05 * k * 100) / 100 : null,
            coef: k,
            ind,
            box: boxOf(L),
          });
        } else {
          const q = QUAL.exec(t);
          const eur = [...t.matchAll(/(?:euro|€)\s*([\d.]+,\d{2})/gi)].map(m => amt(m[1]));
          if (!q || eur.length < 1) return;
          if (!foglio) {
            const head = t.slice(0, q.index).match(/\b\d{1,5}\b/g) || [];
            foglio = head[head.length >= 3 && +head[0] < 50 && head[0].length <= 2 ? 1 : 0];
            part = head[head.length >= 3 && +head[0] < 50 && head[0].length <= 2 ? 2 : 1];
          }
          if (!foglio || !part) return;
          const after = t.slice(q.index + q[0].length),
            classe = (/^\s*(\d{1,2}|U)\b/.exec(after) || [])[1] || '';
          const ha = /(\d{1,4})\s+(\d{1,2})\s+(\d{1,2})(?=\s+(?:euro|€))/i.exec(after);
          const mq = ha
            ? +ha[1] * 10000 + +ha[2] * 100 + +ha[3]
            : /(\d[\d.]*)\s*(?:m²|mq|m2)/i.exec(after)
              ? +/(\d[\d.]*)\s*(?:m²|mq|m2)/i.exec(after)[1].replace(/\./g, '')
              : null;
          const rd = eur[0],
            ra = eur[1] ?? null;
          rows.push({
            cat: 'Terreni',
            foglio,
            part,
            sub,
            qualita: q[1],
            classe,
            sup: mq,
            rdom: rd,
            ragr: ra,
            base: rd != null ? Math.round(rd * 1.25 * 135 * 100) / 100 : null,
            coef: 135,
            box: boxOf(L),
          });
        }
      });
    // intestati: codice fiscale + diritto
    const seen = new Set();
    for (const P of pg)
      P.lines.forEach((L, i) => {
        for (const cf of PiiKit.cfsOf(L.text)) {
          if (seen.has(cf)) continue;
          seen.add(cf);
          const near = [L.text, P.lines[i + 1]?.text || ''].join(' ');
          const dir = /\b(propriet[aà]|nuda propriet[aà]|usufrutto|diritto di abitazione|superficie|enfiteusi|uso)\b[^\d\n]{0,20}(\d+\s*\/\s*\d+)?/i.exec(near);
          const nome = L.text
            .split(cf)[0]
            .replace(/^\s*\d+\s+/, '')
            .replace(/nat[oa] a .*$/i, '')
            .trim();
          owners.push({
            nome: nome.slice(0, 80),
            cf,
            diritto: dir ? dir[1].replace(/^./, c => c.toUpperCase()) : '',
            quota: dir?.[2]?.replace(/\s/g, '') || '',
            box: boxOf(L),
          });
        }
      });
    let recRows = [];
    if (/immobile di catasto (fabbricati|terreni)/i.test(all)) {
      recRows = parseRecords(pg, com);
      if (recRows.length) {
        rows.length = 0;
        rows.push(...recRows);
        // intestati presi dai blocchi (uno per codice fiscale, con il numero di immobili)
        owners.length = 0;
        const byCf = new Map();
        for (const x of recRows)
          for (const o of x.owners) {
            const k = o.cf || o.nome;
            const e = byCf.get(k);
            if (e) {
              e.n++;
              if (o.quota && !e.quote.includes(o.quota)) e.quote.push(o.quota);
            } else byCf.set(k, { ...o, n: 1, quote: o.quota ? [o.quota] : [] });
          }
        for (const o of byCf.values()) owners.push({ nome: o.nome, cf: o.cf, diritto: o.diritto, quota: o.quote.join(', '), immobili: o.n, box: o.box });
      }
    }
    const checks = [];
    const tot = rows.reduce((t, r) => t + (r.rendita || 0), 0);
    // il totale scritto in fondo alla visura: la somma delle rendite lette deve dare lo stesso numero
    const totM = /totale immobili:?[^\n]*?rendita:?\s*(?:euro|€)\s*([\d.]+,\d{2})/i.exec(all);
    const nM = /totale immobili:?\s*(?:di catasto fabbricati\s*)?(\d+)/i.exec(all) || /totali immobili:?\s*di catasto fabbricati\s*(\d+)/i.exec(all);
    if (totM && rows.length) {
      const T = DocRead.amt(totM[1]),
        d = Math.round((tot - T) * 100) / 100;
      checks.push(
        Math.abs(d) < 0.01
          ? { ok: true, msg: `I conti tornano: la somma delle rendite lette (${DocRead.fmt(tot)} €) è uguale al totale della visura.` }
          : {
              ok: false,
              msg: `La somma delle rendite lette (${DocRead.fmt(tot)} €) non è uguale al totale della visura (${DocRead.fmt(T)} €): manca qualche immobile, controlla.`,
            },
      );
    }
    if (nM && rows.length && rows.filter(r => r.cat === 'Fabbricati').length !== +nM[1] && !/terreni/i.test(all.slice(0, 2000)))
      checks.push({ ok: false, msg: `La visura indica ${nM[1]} immobili, ne ho letti ${rows.length}.` });
    if (rows.length)
      checks.push({
        ok: true,
        msg:
          `${plural(rows.length, 'immobile letto', 'immobili letti')}${tot ? ` · rendita totale ${DocRead.fmt(tot)} €` : ''}. ` +
          `Valore IMU = rendita × 1,05 × coefficiente della categoria (per i terreni: reddito dominicale × 1,25 × 135).`,
      });
    else checks.push({ ok: null, msg: 'Nessun immobile riconosciuto: la visura potrebbe essere una scansione poco leggibile.' });
    const q = owners.map(o => o.quota).filter(Boolean);
    if (q.length > 1) {
      const s = q.reduce((t, x) => {
        const [a, b] = x.split('/').map(Number);
        return t + (b ? a / b : 0);
      }, 0);
      if (Math.abs(s - 1) > 0.001 && s > 0)
        checks.push({ ok: null, msg: `Le quote degli intestati sommano ${Math.round(s * 1000) / 10}%: possono riguardare immobili diversi, controlla.` });
    }
    return { kind: 'catasto', comune: com ? `${com[1].trim()} (${com[2]})` : '', rows, owners, checks, ok: rows.length > 0 };
  }
  return { parse, coefOf };
})();
