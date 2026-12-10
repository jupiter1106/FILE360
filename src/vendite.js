import { FattureKit } from './app/14-fatturekit-il-motore-di.js';
import { GEO_IT } from './geo-it.js';
/* =====================================================================
   Analisi delle vendite dalle fatture attive: dove sono i clienti (mappa), chi sono, che cosa comprano, quando,
   come pagano, e le scoperte che contano per l'azienda. Tutto sul dispositivo: solo i dati scritti nelle fatture,
   coordinate dei Comuni dall'elenco incorporato (GEO_IT), nessuna richiesta di rete.
   ===================================================================== */
export const Vendite = (() => {
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const MESI3 = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  // i nomi dei metodi di pagamento (MP01…MP23): la tabella unica di FattureKit
  const MOD_PAG = FattureKit.tabelle.T_PAG;
  const PAESI = {
    AT: 'Austria',
    BE: 'Belgio',
    BG: 'Bulgaria',
    CH: 'Svizzera',
    CN: 'Cina',
    CY: 'Cipro',
    CZ: 'Repubblica Ceca',
    DE: 'Germania',
    DK: 'Danimarca',
    EE: 'Estonia',
    ES: 'Spagna',
    FI: 'Finlandia',
    FR: 'Francia',
    GB: 'Regno Unito',
    GR: 'Grecia',
    HR: 'Croazia',
    HU: 'Ungheria',
    IE: 'Irlanda',
    LT: 'Lituania',
    LU: 'Lussemburgo',
    LV: 'Lettonia',
    MT: 'Malta',
    NL: 'Paesi Bassi',
    NO: 'Norvegia',
    PL: 'Polonia',
    PT: 'Portogallo',
    RO: 'Romania',
    SE: 'Svezia',
    SI: 'Slovenia',
    SK: 'Slovacchia',
    SM: 'San Marino',
    VA: 'Città del Vaticano',
    US: 'Stati Uniti',
    CA: 'Canada',
    AE: 'Emirati Arabi Uniti',
    JP: 'Giappone',
    BR: 'Brasile',
    AU: 'Australia',
    TR: 'Turchia',
    AL: 'Albania',
    RS: 'Serbia',
    MA: 'Marocco',
    TN: 'Tunisia',
    IL: 'Israele',
    IN: 'India',
    MX: 'Messico',
    RU: 'Russia',
    UA: 'Ucraina',
  };
  const DAY = 864e5;
  const r2 = v => Math.round(v * 100) / 100;
  const norm = s =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]/g, '');

  /* ---------- luoghi: Comune → coordinate (elenco incorporato), con il CAP e la provincia come riserva ---------- */
  let G = null;
  function geo() {
    if (G) return G;
    const src = typeof GEO_IT !== 'undefined' ? GEO_IT : null;
    G = { byKey: new Map(), byName: new Map(), byCap: new Map(), prov: {}, ok: !!src, proj: src?.proj, regioni: src?.regioni || [] };
    if (!src) return G;
    for (const line of src.comuni.split('|')) {
      const [nomi, s, ri, x, y, caps, b, cl] = line.split(';');
      const [n, alt] = nomi.split('/');
      const o = { n, s, r: G.regioni[+ri], x: +x, y: +y, cap: caps, cl: !!cl };
      for (const nn of [n, alt].filter(Boolean)) {
        const k = norm(nn);
        G.byKey.set(k + '|' + s, o);
        if (!G.byName.has(k)) G.byName.set(k, []);
        G.byName.get(k).push(o);
      }
      for (const c of caps.split(' ').filter(Boolean)) {
        const [a, z] = c.split('-');
        const lo = +a,
          hi = +(z || a);
        for (let v = lo; v <= hi && v - lo < 200; v++) {
          const k = String(v).padStart(5, '0');
          if (!G.byCap.has(k)) G.byCap.set(k, o);
        }
      }
    }
    for (const [sig, p] of Object.entries(src.province)) G.prov[sig] = { n: p.n, r: p.r, x: p.c[0], y: p.c[1] };
    return G;
  }
  // dalla proiezione della mappa a latitudine e longitudine (per le distanze in km)
  function lonLat(x, y) {
    const P = geo().proj;
    const lon = P.lon0 + ((x / P.k) * 180) / Math.PI;
    const Y0 = Math.log(Math.tan(Math.PI / 4 + (P.lat1 * Math.PI) / 360));
    const lat = ((2 * Math.atan(Math.exp(Y0 - y / P.k)) - Math.PI / 2) * 180) / Math.PI;
    return [lon, lat];
  }
  function km(a, b) {
    const [lo1, la1] = lonLat(a.x, a.y),
      [lo2, la2] = lonLat(b.x, b.y),
      R = 6371,
      t = Math.PI / 180;
    const dLa = (la2 - la1) * t,
      dLo = (lo2 - lo1) * t;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * t) * Math.cos(la2 * t) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  // la sede di una parte: Comune e provincia → Comune; poi solo il Comune (se il nome è unico); poi il CAP; poi la provincia
  function luogo(a) {
    const g = geo(),
      naz = (a?.nazAll || a?.naz || 'IT').toUpperCase() || 'IT';
    if (naz !== 'IT') return { estero: true, naz, paese: PAESI[naz] || naz, prec: 'estero' };
    if (!g.ok) return { prec: null };
    const com = String(a?.comune || '')
        .replace(/[’`]/g, "'")
        .replace(/\s+/g, ' ')
        .trim(),
      prov = String(a?.prov || '')
        .toUpperCase()
        .trim(),
      cap = String(a?.cap || '').replace(/\D/g, '');
    const fix = s => s.replace(/(\w)'$/u, (m, c) => ({ a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù' })[c] || m); // «Forli'» → «Forlì»
    const k = norm(fix(com));
    let o = (k && prov && g.byKey.get(k + '|' + prov)) || null,
      prec = o ? 'comune' : null;
    if (!o && k) {
      const l = g.byName.get(k) || [];
      if (l.length === 1) {
        o = l[0];
        prec = 'comune';
      } else if (l.length > 1 && cap) {
        o = l.find(x => g.byCap.get(cap) === x) || null;
        if (o) prec = 'comune';
      }
    }
    if (!o && k) {
      // «Reggio Emilia» per «Reggio nell'Emilia», «Monza» per «Monza»: il nome scritto è l'inizio o la fine di uno solo nella provincia
      const cand = [];
      for (const [kk, l] of g.byName)
        if (kk.length > 3 && (kk.startsWith(k) || k.startsWith(kk) || kk.replace(/nell|nella|di|del|della/g, '') === k))
          for (const x of l) if (!prov || x.s === prov) cand.push(x);
      if (cand.length === 1) {
        o = cand[0];
        prec = 'comune';
      }
    }
    if (!o && cap.length === 5 && g.byCap.has(cap)) {
      o = g.byCap.get(cap);
      prec = 'cap';
    }
    if (o) return { x: o.x, y: o.y, comune: o.n, prov: o.s, regione: o.r, prec, scritto: com };
    if (prov && g.prov[prov]) {
      const p = g.prov[prov];
      return { x: p.x, y: p.y, comune: com || '', prov, regione: p.r, prec: 'provincia', scritto: com };
    }
    return { prec: null, scritto: com, prov };
  }

  /* ---------- lettura: fatture attive dell'azienda (chi emette più fatture tra quelle caricate) ---------- */
  const chiave = a =>
    String(a?.piva || a?.cf || a?.nome || '')
      .toUpperCase()
      .replace(/\s/g, '') || '?';
  // descrizione della riga senza mesi, anni, date e numeri d'ordine: «Consulenza ottobre 2024» e «Consulenza novembre 2024» sono lo stesso servizio
  const pulisciDesc = d =>
    String(d || '')
      .replace(/\s+/g, ' ')
      .trim();
  const chiaveProdotto = r => {
    const cod = (r.codici || []).find(c => c.v)?.v;
    if (cod) return 'c:' + cod.toUpperCase();
    return chiaveDesc(r);
  };
  // la stessa voce scritta da fornitori diversi (ognuno con il suo codice articolo): si riconosce dalla descrizione
  const chiaveDesc = r => {
    return (
      'd:' +
      norm(
        pulisciDesc(r.desc)
          .toLowerCase()
          .replace(new RegExp(`\\b(${MESI.join('|')}|${MESI3.join('|')})\\b`, 'g'), '')
          .replace(/\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/g, '')
          .replace(/\b(19|20)\d{2}\b/g, '')
          .replace(/\b(n\.?|nr\.?|numero)\s*\d+/g, '')
          .replace(/\s+/g, ' '),
      ).slice(0, 60)
    );
  };
  // documenti di autofattura che non sono acquisti veri (integrazioni di fatture già presenti, autoconsumo, splafonamento):
  // restano fuori; le integrazioni di acquisti dall'estero (TD17 servizi, TD18 beni UE, TD19 beni in Italia) sono acquisti
  const ACQ_ESTERO = /^TD1[789]$/;
  function prepara(invs, meScelto = null) {
    // la stessa fattura caricata due volte (XML e PDF, ZIP e file sciolto, due copie): conta una volta
    const viste = new Set(),
      uniche = [];
    let doppie = 0;
    for (const f of invs) {
      const k = [
        chiave(f.cedente),
        String(f.numero || '')
          .trim()
          .toUpperCase(),
        f.data,
        f.tipo,
        Math.round((f.totale ?? f.imponibile ?? 0) * 100),
      ].join('|');
      if (viste.has(k)) {
        doppie++;
        continue;
      }
      viste.add(k);
      uniche.push(f);
    }
    invs = uniche;
    // l'azienda è chi compare in più fatture, come venditore o come acquirente: così si riconosce anche quando ci sono
    // molte fatture di acquisto (prima si guardava solo chi emetteva di più, e un fornitore frequente poteva sembrare l'azienda)
    const conta = new Map(),
      nomi = new Map();
    const conto = (a, ruolo) => {
      const k = chiave(a);
      if (k === '?') return;
      const c = conta.get(k) || { k, ced: 0, ces: 0 };
      c[ruolo]++;
      conta.set(k, c);
      if (!nomi.has(k) && a?.nome) nomi.set(k, a);
    };
    for (const f of invs) {
      conto(f.cedente, 'ced');
      if (chiave(f.cessionario) !== chiave(f.cedente)) conto(f.cessionario, 'ces');
    }
    const ordine = [...conta.values()].sort((a, b) => b.ced + b.ces - (a.ced + a.ces) || b.ced - a.ced);
    const meKey = meScelto || ordine[0]?.k;
    const meA = nomi.get(meKey);
    const me = meA ? { key: meKey, nome: meA.nome, piva: meA.piva, luogo: luogo(meA), sede: meA.citta, via: meA.via || '' } : null;
    // aziende che si possono scegliere: chi emette fatture a qualcuno che non sia l'azienda scelta (i fornitori, che
    // fatturano solo all'azienda, non sono un'altra azienda da analizzare)
    const altrove = new Set(invs.filter(f => chiave(f.cessionario) !== meKey).map(f => chiave(f.cedente)));
    const emittenti = ordine
      .filter(c => c.k === meKey || (c.ced > 0 && altrove.has(c.k)))
      .slice(0, 8)
      .map(c => ({ key: c.k, n: c.ced + c.ces, vendite: c.ced, acquisti: c.ces, nome: nomi.get(c.k)?.nome || c.k }));
    const fatture = [],
      acquisti = [],
      scartate = { passive: 0, autofatture: 0, altre: 0, doppie };
    const pagDi = f => (f.pagamenti || []).flatMap(p => p.dettagli || []);
    // il totale da pagare: ImportoTotaleDocumento è facoltativo e a volte sbagliato; se manca o non torna con imponibile + IVA
    // (anche contando ritenuta, bollo e arrotondamento) si usa la somma del riepilogo, che è il dato strutturato della fattura
    const totDi = f => (f.totale != null && f.quadra !== false ? f.totale : r2((f.imponibile || 0) + (f.imposta || 0)));
    for (const f of invs) {
      const ced = chiave(f.cedente),
        ces = chiave(f.cessionario),
        segno = f.tipo === 'TD04' || f.tipo === 'TD08' ? -1 : 1;
      if (ced !== meKey) {
        if (ces !== meKey) {
          scartate.altre++;
          continue;
        }
        if (f.classe === 'auto' && !ACQ_ESTERO.test(f.tipo)) {
          scartate.autofatture++;
          continue;
        }
        // fattura di acquisto (passiva): il fornitore è chi la emette
        const c = f.cedente || {},
          pag = pagDi(f);
        acquisti.push({
          id: f.id,
          numero: f.numero,
          data: f.data,
          t: Date.parse(f.data) || 0,
          tipo: f.tipo,
          segno,
          estero: ACQ_ESTERO.test(f.tipo),
          imp: segno * (f.imponibile || 0),
          iva: segno * (f.imposta || 0),
          tot: segno * totDi(f),
          nonQuadra: f.quadra === false,
          forn: ced,
          fornNome: c.nome || '(senza nome)',
          fornDati: c,
          righe: (f.righe || [])
            .filter(r => r.desc || r.totale)
            .map(r => ({
              k: chiaveProdotto(r),
              kd: chiaveDesc(r),
              desc: pulisciDesc(r.desc),
              qta: segno * (r.qta || (r.totale ? 1 : 0)),
              um: r.um || '',
              prezzo: r.prezzo || 0,
              tot: segno * (r.totale || 0),
            })),
          split: (f.riepiloghi || []).some(r => r.esigibilita === 'S'),
          rit: segno * (f.ritenutaTot || 0),
          ritTipi: (f.ritenute || []).map(r => r.tipo).filter(Boolean),
          metodo: f.metodo || null,
          modalita: pag[0]?.modalita || '',
          scadenze: pag.filter(d => d.scadenza).map(d => ({ data: d.scadenza, t: Date.parse(d.scadenza), imp: d.importo || 0 })),
          file: f.srcName,
        });
        scartate.passive++;
        continue;
      }
      if (f.classe === 'auto') {
        scartate.autofatture++;
        continue;
      }
      const c = f.cessionario || {},
        ck = ces;
      const pa = /^FPA/.test(f.trasm?.formato || '') || (String(f.trasm?.destinatario || '').length === 6 && f.trasm?.destinatario !== '000000');
      const pag = pagDi(f);
      const righe = (f.righe || [])
        .filter(r => r.desc || r.totale)
        .map(r => ({
          k: chiaveProdotto(r),
          kd: chiaveDesc(r),
          desc: pulisciDesc(r.desc),
          qta: segno * (r.qta || (r.totale ? 1 : 0)),
          um: r.um || '',
          prezzo: r.prezzo || 0,
          tot: segno * (r.totale || 0),
        }));
      fatture.push({
        id: f.id,
        numero: f.numero,
        data: f.data,
        t: Date.parse(f.data) || 0,
        tipo: f.tipo,
        segno,
        imp: segno * (f.imponibile || 0),
        iva: segno * (f.imposta || 0),
        tot: segno * totDi(f),
        nonQuadra: f.quadra === false,
        cli: ck,
        cliNome: c.nome || '(senza nome)',
        persona: !!c.persona || (!c.piva && !!c.cf && !pa),
        pa,
        cliDati: c,
        righe,
        split: (f.riepiloghi || []).some(r => r.esigibilita === 'S'),
        rit: segno * (f.ritenutaTot || 0),
        metodo: f.metodo || null,
        modalita: pag[0]?.modalita || '',
        scadenze: pag.filter(d => d.scadenza).map(d => ({ data: d.scadenza, t: Date.parse(d.scadenza), imp: d.importo || 0 })),
        file: f.srcName,
      });
    }
    fatture.sort((a, b) => a.t - b.t);
    acquisti.sort((a, b) => a.t - b.t);
    // una scheda per cliente e per fornitore con la sua posizione
    const clienti = new Map();
    for (const f of fatture)
      if (!clienti.has(f.cli))
        clienti.set(f.cli, {
          key: f.cli,
          nome: f.cliNome,
          piva: f.cliDati.piva,
          cf: f.cliDati.cf,
          persona: f.persona,
          pa: f.pa,
          luogo: luogo(f.cliDati),
          sede: f.cliDati.citta || '',
          via: f.cliDati.via || '',
        });
    const fornitori = new Map();
    for (const f of acquisti)
      if (!fornitori.has(f.forn))
        fornitori.set(f.forn, {
          key: f.forn,
          nome: f.fornNome,
          piva: f.fornDati.piva,
          luogo: luogo(f.fornDati),
          sede: f.fornDati.citta || '',
          via: f.fornDati.via || '',
        });
    return { me, emittenti, fatture, acquisti, clienti, fornitori, scartate };
  }

  /* ---------- analisi: tutte le misure su un insieme filtrato ---------- */
  const ym = t => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const meseNome = k => `${MESI[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
  function filtra(D, f = {}) {
    return D.fatture.filter(
      x =>
        (!f.da || x.t >= f.da) &&
        (!f.a || x.t <= f.a) &&
        (!f.cliente || x.cli === f.cliente) &&
        (!f.tipoCli || (f.tipoCli === 'pa' ? x.pa : f.tipoCli === 'privati' ? x.persona : !x.pa && !x.persona)) &&
        ((!f.regione && !f.prov && !f.comune && !f.estero) ||
          (() => {
            const l = D.clienti.get(x.cli)?.luogo || {};
            return f.estero ? !!l.estero : (!f.regione || l.regione === f.regione) && (!f.prov || l.prov === f.prov) && (!f.comune || l.comune === f.comune);
          })()) &&
        (!f.prodotto || x.righe.some(r => r.k === f.prodotto)),
    );
  }
  function analizza(D, filtro = {}, oggi = Date.now()) {
    const F = filtra(D, filtro),
      A = {};
    const pos = F.filter(f => f.segno > 0),
      neg = F.filter(f => f.segno < 0);
    A.fatturato = r2(F.reduce((s, f) => s + f.imp, 0));
    A.iva = r2(F.reduce((s, f) => s + f.iva, 0));
    A.note = r2(-neg.reduce((s, f) => s + f.imp, 0));
    A.nFatture = pos.length;
    A.nNote = neg.length;
    A.media = pos.length ? r2(pos.reduce((s, f) => s + f.imp, 0) / pos.length) : 0;
    A.da = F[0]?.t || null;
    A.a = F[F.length - 1]?.t || null;
    // mesi (anche quelli vuoti, dal primo all'ultimo)
    const mesi = new Map();
    if (F.length) {
      const d0 = new Date(F[0].t),
        d1 = new Date(F[F.length - 1].t);
      for (let d = new Date(d0.getFullYear(), d0.getMonth(), 1); d <= d1; d.setMonth(d.getMonth() + 1))
        mesi.set(ym(d.getTime()), { k: ym(d.getTime()), fatt: 0, n: 0, nuovi: 0, clienti: new Set() });
    }
    const primoAcquisto = new Map();
    for (const f of D.fatture) if (f.segno > 0 && !primoAcquisto.has(f.cli)) primoAcquisto.set(f.cli, f.t);
    for (const f of F) {
      const m = mesi.get(ym(f.t));
      if (!m) continue;
      m.fatt += f.imp;
      if (f.segno > 0) {
        m.n++;
        m.clienti.add(f.cli);
        if (ym(primoAcquisto.get(f.cli)) === m.k) m.nuovi++;
      }
    }
    A.mesi = [...mesi.values()].map(m => ({ k: m.k, nome: meseNome(m.k), fatt: r2(m.fatt), n: m.n, nuovi: m.nuovi, clienti: m.clienti.size }));
    // clienti
    const C = new Map();
    for (const f of F) {
      let c = C.get(f.cli);
      if (!c) {
        const s = D.clienti.get(f.cli);
        c = { ...s, fatt: 0, n: 0, note: 0, date: [], prodotti: new Map(), termini: [], modalita: new Map() };
        C.set(f.cli, c);
      }
      c.fatt += f.imp;
      if (f.segno > 0) {
        c.n++;
        c.date.push(f.t);
      } else c.note -= f.imp;
      for (const r of f.righe) {
        const p = c.prodotti.get(r.k) || { k: r.k, desc: r.desc, fatt: 0, qta: 0 };
        p.fatt += r.tot;
        p.qta += r.qta;
        c.prodotti.set(r.k, p);
      }
      for (const s of f.scadenze) if (f.segno > 0 && s.t && f.t) c.termini.push(Math.round((s.t - f.t) / DAY));
      if (f.modalita && f.segno > 0) c.modalita.set(f.modalita, (c.modalita.get(f.modalita) || 0) + f.imp);
    }
    const lista = [...C.values()]
      .map(c => {
        const d = [...new Set(c.date)].sort((a, b) => a - b),
          gaps = d.slice(1).map((t, i) => (t - d[i]) / DAY),
          gapMed = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : null;
        const ultimo = d[d.length - 1] || null,
          primo = d[0] || null,
          giorni = ultimo ? Math.round((oggi - ultimo) / DAY) : null;
        return {
          key: c.key,
          nome: c.nome,
          piva: c.piva,
          persona: c.persona,
          pa: c.pa,
          luogo: c.luogo,
          sede: c.sede,
          via: c.via,
          fatt: r2(c.fatt),
          n: c.n,
          note: r2(c.note),
          primo,
          ultimo,
          giorni,
          ritmo: gapMed != null ? Math.round(gapMed) : null,
          prossimo: ultimo && gapMed ? ultimo + gapMed * DAY : null,
          prodotti: [...c.prodotti.values()].sort((a, b) => b.fatt - a.fatt).map(p => ({ ...p, fatt: r2(p.fatt) })),
          termini: c.termini.length ? Math.round(c.termini.reduce((a, b) => a + b, 0) / c.termini.length) : null,
          modalita: [...c.modalita.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
        };
      })
      .sort((a, b) => b.fatt - a.fatt);
    // ABC e segmenti (RFM): chi compra da poco, spesso e molto
    const tot = lista.reduce((s, c) => s + Math.max(0, c.fatt), 0) || 1;
    let acc = 0;
    for (const c of lista) {
      acc += Math.max(0, c.fatt);
      c.quota = Math.max(0, c.fatt) / tot;
      c.abc = acc / tot <= 0.8 + 1e-9 || c === lista[0] ? 'A' : acc / tot <= 0.95 ? 'B' : 'C';
    }
    const rank = (arr, f) => {
      const v = arr
        .map(f)
        .filter(x => x != null)
        .sort((a, b) => a - b);
      return x => (x == null || !v.length ? 0 : (v.findIndex(y => y >= x) + 1) / v.length);
    };
    const rR = rank(lista, c => (c.giorni == null ? null : -c.giorni)),
      rF = rank(lista, c => c.n),
      rM = rank(lista, c => c.fatt),
      fine = A.a || oggi;
    for (const c of lista) {
      const R = rR(c.giorni == null ? null : -c.giorni),
        Fq = rF(c.n),
        M = rM(c.fatt),
        assente = c.ultimo ? (fine - c.ultimo) / DAY : 0;
      const atteso = c.ritmo ? Math.max(c.ritmo * 2.2, 45) : 120;
      c.dormiente = c.n >= 3 && assente > atteso;
      c.segmento =
        c.n === 0
          ? 'note'
          : c.dormiente && M >= 0.6
            ? 'da recuperare'
            : c.dormiente
              ? 'persi'
              : c.primo && (fine - c.primo) / DAY < 120
                ? 'nuovi'
                : R >= 0.6 && Fq >= 0.6 && M >= 0.6
                  ? 'campioni'
                  : Fq >= 0.5 && R >= 0.4
                    ? 'fedeli'
                    : R < 0.35
                      ? 'a rischio'
                      : 'da coltivare';
    }
    A.clienti = lista;
    A.nClienti = lista.filter(c => c.n > 0).length;
    A.segmenti = ['campioni', 'fedeli', 'nuovi', 'da coltivare', 'a rischio', 'da recuperare', 'persi']
      .map(s => {
        const l = lista.filter(c => c.segmento === s);
        return { s, n: l.length, fatt: r2(l.reduce((a, c) => a + c.fatt, 0)) };
      })
      .filter(x => x.n);
    // concentrazione: quanti clienti fanno l'80%, quota dei primi 3 e 5, indice di Herfindahl
    let k80 = 0;
    acc = 0;
    for (const c of lista) {
      if (acc / tot >= 0.8) break;
      acc += Math.max(0, c.fatt);
      k80++;
    }
    A.pareto = {
      n80: k80,
      su: lista.length,
      top3: lista.slice(0, 3).reduce((s, c) => s + c.quota, 0),
      top5: lista.slice(0, 5).reduce((s, c) => s + c.quota, 0),
      hhi: Math.round(lista.reduce((s, c) => s + (c.quota * 100) ** 2, 0)),
    };
    // prodotti e servizi
    const P = new Map(),
      perFattura = [];
    for (const f of F) {
      const ks = new Set();
      for (const r of f.righe) {
        let p = P.get(r.k);
        if (!p) {
          p = { k: r.k, desc: r.desc, um: r.um, fatt: 0, qta: 0, righe: 0, clienti: new Set(), prezzi: [] };
          P.set(r.k, p);
        }
        p.fatt += r.tot;
        p.qta += r.qta;
        p.righe++;
        if (f.segno > 0) {
          p.clienti.add(f.cli);
          if (r.prezzo) p.prezzi.push([f.t, r.prezzo]);
          ks.add(r.k);
        }
        if (r.desc.length > p.desc.length && r.desc.length < 80 && p.righe < 3) p.desc = r.desc;
      }
      if (ks.size) perFattura.push([...ks]);
    }
    A.prodotti = [...P.values()]
      .map(p => {
        const pr = p.prezzi.sort((a, b) => a[0] - b[0]),
          q = Math.max(1, Math.floor(pr.length / 4));
        const m0 = pr.slice(0, q).reduce((s, x) => s + x[1], 0) / q,
          m1 = pr.slice(-q).reduce((s, x) => s + x[1], 0) / q;
        return {
          k: p.k,
          desc: p.desc,
          um: p.um,
          fatt: r2(p.fatt),
          qta: r2(p.qta),
          righe: p.righe,
          clienti: p.clienti.size,
          prezzoMedio: pr.length ? r2(pr.reduce((s, x) => s + x[1], 0) / pr.length) : null,
          variazione: pr.length >= 6 && m0 ? (m1 - m0) / m0 : null,
          prezzi: pr,
        };
      })
      .sort((a, b) => b.fatt - a.fatt);
    // comprati insieme: coppie con il loro «lift» (quanto più spesso del caso)
    const nF = perFattura.length || 1,
      cnt = new Map(),
      pair = new Map();
    for (const ks of perFattura) {
      for (const a of ks) cnt.set(a, (cnt.get(a) || 0) + 1);
      for (let i = 0; i < ks.length; i++)
        for (let j = i + 1; j < ks.length; j++) {
          const k = [ks[i], ks[j]].sort().join('\u0001');
          pair.set(k, (pair.get(k) || 0) + 1);
        }
    }
    const nomeP = k => P.get(k)?.desc || k;
    A.coppie = [...pair.entries()]
      .map(([k, n]) => {
        const [a, b] = k.split('\u0001');
        return {
          a,
          b,
          nomeA: nomeP(a),
          nomeB: nomeP(b),
          n,
          lift: n / nF / ((cnt.get(a) / nF) * (cnt.get(b) / nF)),
          conf: n / Math.min(cnt.get(a), cnt.get(b)),
        };
      })
      .filter(x => x.n >= 3)
      .sort((x, y) => y.lift * Math.log(1 + y.n) - x.lift * Math.log(1 + x.n))
      .slice(0, 12);
    // territorio: un punto per Comune, poi province, regioni, estero, distanza dalla sede
    Object.assign(
      A,
      territorio(lista, c => c.fatt, D.me?.luogo),
    );
    // pagamenti: modalità, termini concessi, scadenze dei prossimi mesi (dalle fatture: non sappiamo se sono state pagate)
    const mod = new Map();
    let tg = 0,
      tw = 0;
    const fut = [30, 60, 90].map(d => ({ d, imp: 0, n: 0 }));
    for (const f of pos) {
      mod.set(f.modalita || '—', (mod.get(f.modalita || '—') || 0) + f.imp);
      for (const s of f.scadenze) {
        if (s.t && f.t) {
          tg += ((s.t - f.t) / DAY) * f.imp;
          tw += f.imp;
        }
        const dd = (s.t - oggi) / DAY;
        if (dd >= 0) {
          const b = fut.find(x => dd <= x.d);
          if (b) {
            b.imp += s.imp;
            b.n++;
          }
        }
      }
    }
    A.pagamenti = {
      modalita: [...mod.entries()].map(([k, v]) => ({ k, nome: MOD_PAG[k] || (k === '—' ? 'Non indicata' : k), fatt: r2(v) })).sort((a, b) => b.fatt - a.fatt),
      termini: tw ? Math.round(tg / tw) : null,
      futuro: fut.map(x => ({ ...x, imp: r2(x.imp) })),
      lunghi: lista.filter(c => c.termini != null && c.termini >= 90).slice(0, 8),
      contanti: contanti(pos, f => f.cliNome),
    };
    // stagionalità: media di ogni mese dell'anno
    const perMese = Array.from({ length: 12 }, () => []);
    for (const m of A.mesi) perMese[+m.k.slice(5) - 1].push(m.fatt);
    A.stagioni = perMese.map((v, i) => ({ m: i, nome: MESI[i], media: v.length ? r2(v.reduce((a, b) => a + b, 0) / v.length) : null, anni: v.length }));
    // previsione dei prossimi 3 mesi: tendenza lineare × indice stagionale (solo con almeno 12 mesi di storia)
    A.previsione = previsione(A.mesi);
    // confronto con il periodo precedente di uguale durata
    if (A.da && A.a && !filtro.da) A.crescita = crescita(F, A.a); // F è già filtrato senza limiti di data
    A.scoperte = scoperte(A, D, oggi);
    // acquisti (fatture passive) e il confronto con le vendite: stesso periodo, gli altri filtri valgono solo per le vendite
    if (D.acquisti?.length) {
      A.acq = analizzaAcquisti(D, filtro, oggi);
      unisci(A, D, filtro, oggi);
      A.scoperte = [...A.scoperte, ...scoperteAcquisti(A, D)].sort((a, b) => b.peso - a.peso);
    }
    return A;
  }

  // pagamenti in contanti dichiarati in fattura (MP01) e quelli da 5.000 euro in su, che fra soggetti diversi non sono ammessi
  function contanti(lista, nome) {
    const c = lista.filter(f => f.metodo && f.metodo.contanti > 0);
    return {
      tot: r2(c.reduce((a, f) => a + f.metodo.contanti, 0)),
      n: c.length,
      soglia: c
        .filter(f => f.metodo.oltreSoglia)
        .map(f => ({ id: f.id, numero: f.numero, t: f.t, nome: nome(f), imp: r2(f.metodo.contanti) }))
        .sort((a, b) => b.imp - a.imp),
    };
  }
  /* territorio di un elenco di clienti o di fornitori (val = fatturato o acquisti): un punto per Comune, province, regioni,
     estero, precisione delle posizioni e distanza dalla sede. Nei luoghi «fatt» è il valore e «clienti» chi c'è. */
  function territorio(lista, val, sede) {
    const L = new Map(),
      prov = new Map(),
      reg = new Map(),
      est = new Map(),
      T = {};
    let senza = 0,
      senzaFatt = 0;
    for (const c of lista) {
      const l = c.luogo || {},
        v = val(c);
      if (l.estero) {
        const e = est.get(l.naz) || { naz: l.naz, paese: l.paese, fatt: 0, clienti: [] };
        e.fatt += v;
        e.clienti.push(c);
        est.set(l.naz, e);
        continue;
      }
      if (l.x == null) {
        senza++;
        senzaFatt += v;
        continue;
      }
      const k = `${l.comune}|${l.prov}`;
      const p = L.get(k) || { k, comune: l.comune, prov: l.prov, regione: l.regione, x: l.x, y: l.y, prec: l.prec, fatt: 0, clienti: [] };
      p.fatt += v;
      p.clienti.push(c);
      L.set(k, p);
      prov.set(l.prov, (prov.get(l.prov) || 0) + v);
      reg.set(l.regione, (reg.get(l.regione) || 0) + v);
    }
    T.luoghi = [...L.values()].map(p => ({ ...p, fatt: r2(p.fatt) })).sort((a, b) => b.fatt - a.fatt);
    T.province = [...prov.entries()].map(([s, v]) => ({ s, nome: geo().prov[s]?.n || s, fatt: r2(v) })).sort((a, b) => b.fatt - a.fatt);
    T.regioni = [...reg.entries()].map(([n, v]) => ({ n, fatt: r2(v) })).sort((a, b) => b.fatt - a.fatt);
    T.estero = [...est.values()].map(e => ({ ...e, fatt: r2(e.fatt) })).sort((a, b) => b.fatt - a.fatt);
    T.senzaLuogo = { n: senza, fatt: r2(senzaFatt) };
    T.precisione = {
      comune: lista.filter(c => c.luogo?.prec === 'comune').length,
      cap: lista.filter(c => c.luogo?.prec === 'cap').length,
      provincia: lista.filter(c => c.luogo?.prec === 'provincia').length,
      estero: lista.filter(c => c.luogo?.estero).length,
      nessuna: senza,
    };
    if (sede?.x != null) {
      const fasce = [25, 50, 100, 250, Infinity].map(r => ({ r, fatt: 0, n: 0 }));
      for (const p of T.luoghi) {
        const d = km(sede, p);
        p.km = Math.round(d);
        const f = fasce.find(x => d <= x.r);
        f.fatt += p.fatt;
        f.n += p.clienti.length;
      }
      T.distanze = {
        sede,
        fasce: fasce.map(f => ({ ...f, fatt: r2(f.fatt) })),
        mediana: (() => {
          const v = T.luoghi.flatMap(p => p.clienti.map(c => [p.km, val(c)])).sort((a, b) => a[0] - b[0]);
          let s = 0,
            half = v.reduce((a, x) => a + Math.max(0, x[1]), 0) / 2;
          for (const [d, f] of v) {
            s += Math.max(0, f);
            if (s >= half) return d;
          }
          return null;
        })(),
      };
    }
    return T;
  }

  /* categorie di spesa: dalle parole della descrizione di ogni riga (nessuna intelligenza artificiale, un elenco di parole
     chiave in italiano). L'ordine conta: «trasporto con carburante incluso» è un trasporto, «gasolio» è carburante. Senza
     parole riconosciute: «Merci e materiali» se la riga ha un codice articolo o una quantità in pezzi o peso, altrimenti «Altro». */
  const CATEGORIE = [
    [
      'energia',
      'Energia e gas',
      /\b(energia elettrica|fornitura (di )?energia|kwh|gas naturale|metano|smc|teleriscaldamento|potenza impegnata|oneri di sistema|bolletta luce)\b/,
    ],
    ['carburanti', 'Carburanti', /\b(carburant\w*|gasolio|benzina|diesel|gpl|adblue|rifornimento)\b/],
    ['telefonia', 'Telefonia e internet', /\b(telefon\w*|sim|fibra|adsl|internet|traffico (dati|voce)|connettivita|linea fissa|mobile)\b/],
    ['affitti', 'Affitti e locazioni', /\b(affitto|locazione|canone di locazione|pigione)\b/],
    ['noleggi', 'Noleggi e leasing', /\b(noleggio|noleggi|leasing|canone (di )?noleggio)\b/],
    ['subappalti', 'Lavorazioni e subappalti', /\b(subappalto|subappalt\w*|posa in opera|lavorazion\w* (conto|per conto) terzi|manodopera|conto lavoro)\b/],
    [
      'consulenze',
      'Consulenze e professionisti',
      /\b(consulenz\w*|parcella|onorari\w*|prestazion\w* professional\w*|compens\w* professional\w*|commercialist\w*|avvocat\w*|notai\w*|notarile|elaborazione (paghe|cedolini)|paghe|tenuta (della )?contabilita|revisione legale|perizia|progettazione|direzione lavori)\b/,
    ],
    ['software', 'Software e servizi digitali', /\b(software|licenz\w*|saas|cloud|hosting|dominio|gestionale|piattaforma digitale|app)\b/],
    ['trasporti', 'Trasporti e spedizioni', /\b(trasport\w*|spedizion\w*|corriere|nolo|logistica|pedagg\w*|autostrad\w*|facchinaggio)\b/],
    [
      'manutenzioni',
      'Manutenzioni e riparazioni',
      /\b(manutenzion\w*|riparazion\w*|assistenza tecnica|intervento tecnico|revisione (impianto|caldaia|auto)|tagliando)\b/,
    ],
    [
      'marketing',
      'Pubblicità e marketing',
      /\b(pubblicita|pubblicitar\w*|marketing|promozion\w*|sponsorizzazion\w*|inserzion\w*|campagna pubblicitaria|social|volantin\w*|grafica pubblicitaria|progetto grafico|sito web)\b/,
    ],
    ['assicurazioni', 'Assicurazioni e banche', /\b(assicurazion\w*|polizza|premio assicurativo|commission\w* bancari\w*|spese bancarie|fideiussion\w*)\b/],
    ['servizi', 'Pulizie, rifiuti e vigilanza', /\b(pulizi\w*|sanificazion\w*|vigilanza|smaltimento|rifiuti|disinfestazion\w*)\b/],
    ['formazione', 'Formazione', /\b(corsi? di|formazione|aggiornamento professionale|seminario)\b/],
    ['viaggi', 'Viaggi, vitto e alloggio', /\b(albergo|hotel|pernottament\w*|ristorante|pasti|pasto|vitto|alloggio|biglietto|treno|volo|taxi|trasferta)\b/],
    [
      'attrezzature',
      'Attrezzature e beni durevoli',
      /\b(computer|pc|notebook|portatile|stampante|monitor|attrezzatur\w*|macchinari\w*|arred\w*|mobili|scaffal\w*|utensil\w*|furgone|automezzo)\b/,
    ],
    ['consumo', 'Cancelleria e materiali di consumo', /\b(cancelleria|toner|cartucc\w*|carta (a4|per fotocopie)|materiale di consumo|imballagg\w*)\b/],
  ];
  const UM_MERCE = /^(pz|pezz\w*|nr|n|kg|g|gr|t|q|ql|lt?|litri?|m|mt|ml|mq|m2|mc|m3|cf|conf\w*|scatol\w*|rotol\w*|bancal\w*|sacch\w*|cad\w*)\.?$/;
  const nomeCat = Object.fromEntries([...CATEGORIE.map(c => [c[0], c[1]]), ['merci', 'Merci e materiali'], ['altro', 'Altro']]);
  function categoria(r) {
    const t =
      ' ' +
      String(r.desc || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ') +
      ' ';
    for (const [k, , re] of CATEGORIE) if (re.test(t)) return k;
    return r.k?.startsWith('c:') ||
      UM_MERCE.test(
        String(r.um || '')
          .toLowerCase()
          .trim(),
      )
      ? 'merci'
      : 'altro';
  }
  const umUguale = (a, b) => {
    const n = x =>
      String(x || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .replace(/^(pezzi|pezzo|nr|n|cad|cadauno)$/, 'pz');
    return !n(a) || !n(b) || n(a) === n(b);
  };

  /* ---------- acquisti: fornitori, voci di spesa, rincari, scadenze da pagare ---------- */
  function filtraAcq(D, f = {}) {
    return (D.acquisti || []).filter(x => (!f.da || x.t >= f.da) && (!f.a || x.t <= f.a) && (!f.fornitore || x.forn === f.fornitore));
  }
  function analizzaAcquisti(D, filtro = {}, oggi = Date.now()) {
    const F = filtraAcq(D, filtro),
      B = {},
      pos = F.filter(f => f.segno > 0),
      neg = F.filter(f => f.segno < 0);
    B.spesa = r2(F.reduce((s, f) => s + f.imp, 0));
    B.iva = r2(F.reduce((s, f) => s + f.iva, 0));
    B.note = r2(-neg.reduce((s, f) => s + f.imp, 0));
    B.nFatture = pos.length;
    B.nNote = neg.length;
    B.media = pos.length ? r2(pos.reduce((s, f) => s + f.imp, 0) / pos.length) : 0;
    B.da = F[0]?.t || null;
    B.a = F[F.length - 1]?.t || null;
    const mesi = new Map();
    for (const f of F) {
      const k = ym(f.t),
        m = mesi.get(k) || { k, spesa: 0, iva: 0, n: 0 };
      m.spesa += f.imp;
      m.iva += f.iva;
      if (f.segno > 0) m.n++;
      mesi.set(k, m);
    }
    B.mesi = [...mesi.values()].sort((a, b) => (a.k < b.k ? -1 : 1)).map(m => ({ ...m, nome: meseNome(m.k), spesa: r2(m.spesa), iva: r2(m.iva) }));
    // fornitori
    const G = new Map();
    for (const f of F) {
      let g = G.get(f.forn);
      if (!g) {
        g = { ...D.fornitori.get(f.forn), spesa: 0, n: 0, note: 0, date: [], voci: new Map(), termini: [], modalita: new Map() };
        G.set(f.forn, g);
      }
      g.spesa += f.imp;
      if (f.segno > 0) {
        g.n++;
        g.date.push(f.t);
      } else g.note -= f.imp;
      for (const r of f.righe) {
        const v = g.voci.get(r.k) || { k: r.k, desc: r.desc, spesa: 0, qta: 0 };
        v.spesa += r.tot;
        v.qta += r.qta;
        g.voci.set(r.k, v);
      }
      for (const sc of f.scadenze) if (f.segno > 0 && sc.t && f.t) g.termini.push(Math.round((sc.t - f.t) / DAY));
      if (f.modalita && f.segno > 0) g.modalita.set(f.modalita, (g.modalita.get(f.modalita) || 0) + f.imp);
    }
    const tot = Math.max(
      1,
      [...G.values()].reduce((s, g) => s + Math.max(0, g.spesa), 0),
    );
    let acc = 0;
    B.fornitori = [...G.values()]
      .map(g => {
        const d = [...new Set(g.date)].sort((a, b) => a - b),
          gaps = d
            .slice(1)
            .map((t, i) => (t - d[i]) / DAY)
            .sort((a, b) => a - b);
        return {
          key: g.key,
          nome: g.nome,
          piva: g.piva,
          luogo: g.luogo,
          sede: g.sede,
          via: g.via,
          spesa: r2(g.spesa),
          n: g.n,
          note: r2(g.note),
          primo: d[0] || null,
          ultimo: d[d.length - 1] || null,
          ritmo: gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)]) : null,
          voci: [...g.voci.values()].sort((a, b) => b.spesa - a.spesa).map(v => ({ ...v, spesa: r2(v.spesa) })),
          termini: g.termini.length ? Math.round(g.termini.reduce((a, b) => a + b, 0) / g.termini.length) : null,
          modalita: [...g.modalita.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
          cliente: D.clienti.has(g.key),
        };
      })
      .sort((a, b) => b.spesa - a.spesa);
    for (const g of B.fornitori) {
      acc += Math.max(0, g.spesa);
      g.quota = Math.max(0, g.spesa) / tot;
      g.abc = acc / tot <= 0.8 + 1e-9 || g === B.fornitori[0] ? 'A' : acc / tot <= 0.95 ? 'B' : 'C';
    }
    B.nFornitori = B.fornitori.filter(g => g.n > 0).length;
    B.top = B.fornitori[0] || null;
    // voci di spesa (righe raggruppate come i prodotti venduti), con l'andamento del prezzo d'acquisto
    const V = new Map();
    // la voce è la descrizione (fornitori diversi hanno codici diversi per la stessa cosa); il prezzo è quello pagato davvero (importo / quantità)
    for (const f of F)
      for (const r of f.righe) {
        let v = V.get(r.kd);
        if (!v) {
          v = { k: r.kd, desc: r.desc, um: r.um, cat: categoria(r), spesa: 0, qta: 0, fornitori: new Set(), prezzi: [], date: [] };
          V.set(r.kd, v);
        }
        v.spesa += r.tot;
        v.qta += r.qta;
        v.fornitori.add(f.forn);
        if (f.segno > 0) {
          v.date.push(f.t);
          if (r.prezzo) v.prezzi.push([f.t, r.qta > 0 && r.tot > 0 ? r.tot / r.qta : r.prezzo, f.forn]);
        }
      }
    B.voci = [...V.values()]
      .map(v => {
        const pr = v.prezzi.sort((a, b) => a[0] - b[0]),
          q = Math.max(1, Math.floor(pr.length / 4)),
          m0 = pr.slice(0, q).reduce((s, x) => s + x[1], 0) / q,
          m1 = pr.slice(-q).reduce((s, x) => s + x[1], 0) / q;
        const dd = [...new Set(v.date)].sort((a, b) => a - b),
          gg = dd
            .slice(1)
            .map((t, i) => (t - dd[i]) / DAY)
            .sort((a, b) => a - b),
          ritmo = gg.length >= 2 ? Math.round(gg[Math.floor(gg.length / 2)]) : null;
        return {
          k: v.k,
          desc: v.desc,
          um: v.um,
          cat: v.cat,
          catNome: nomeCat[v.cat],
          spesa: r2(v.spesa),
          qta: r2(v.qta),
          volte: dd.length,
          ritmo,
          ultimo: dd[dd.length - 1] || null,
          prossimo: ritmo && dd.length ? dd[dd.length - 1] + ritmo * DAY : null,
          fornitori: v.fornitori.size,
          chiaviFornitori: [...v.fornitori],
          nomiFornitori: [...v.fornitori].map(k => D.fornitori.get(k)?.nome || k),
          prezzi: pr.map(x => [x[0], x[1]]),
          prezzoMedio: pr.length ? r2(pr.reduce((s, x) => s + x[1], 0) / pr.length) : null,
          variazione: pr.length >= 6 && m0 ? (m1 - m0) / m0 : null,
          primo: pr.length ? r2(m0) : null,
          ultimo: pr.length ? r2(m1) : null,
        };
      })
      .sort((a, b) => b.spesa - a.spesa);
    // dove sono i fornitori
    const reg = new Map(),
      est = new Map();
    let vicini = 0;
    const sede = D.me?.luogo;
    for (const g of B.fornitori) {
      const l = g.luogo || {};
      if (l.estero) {
        const e = est.get(l.naz) || { naz: l.naz, paese: l.paese, spesa: 0, n: 0 };
        e.spesa += g.spesa;
        e.n++;
        est.set(l.naz, e);
        continue;
      }
      if (l.regione) reg.set(l.regione, (reg.get(l.regione) || 0) + g.spesa);
      if (sede?.x != null && l.x != null) {
        g.km = Math.round(km(sede, l));
        if (g.km <= 50) vicini += Math.max(0, g.spesa);
      }
    }
    B.regioni = [...reg.entries()].map(([n, v]) => ({ n, spesa: r2(v) })).sort((a, b) => b.spesa - a.spesa);
    B.estero = [...est.values()].map(e => ({ ...e, spesa: r2(e.spesa) })).sort((a, b) => b.spesa - a.spesa);
    B.vicini = sede?.x != null ? vicini / tot : null;
    // pagamenti ai fornitori: termini medi e scadenze dei prossimi mesi (dalle fatture: non sappiamo se sono state pagate)
    let tg = 0,
      tw = 0;
    const fut = [30, 60, 90].map(d => ({ d, imp: 0, n: 0 }));
    for (const f of pos)
      for (const sc of f.scadenze) {
        if (sc.t && f.t) {
          tg += ((sc.t - f.t) / DAY) * f.imp;
          tw += f.imp;
        }
        const dd = (sc.t - oggi) / DAY;
        if (dd >= 0) {
          const b = fut.find(x => dd <= x.d);
          if (b) {
            b.imp += sc.imp;
            b.n++;
          }
        }
      }
    B.termini = tw ? Math.round(tg / tw) : null;
    B.futuro = fut.map(x => ({ ...x, imp: r2(x.imp) }));
    const md = new Map();
    for (const f of pos) md.set(f.modalita || '—', (md.get(f.modalita || '—') || 0) + f.imp);
    B.modalita = [...md.entries()]
      .map(([k, v]) => ({ k, nome: MOD_PAG[k] || (k === '—' ? 'Non indicata' : k), spesa: r2(v) }))
      .sort((a, b) => b.spesa - a.spesa);
    if (B.da && B.a && !filtro.da) B.crescita = crescita(F, B.a);
    // quante voci fanno l'80% della spesa; le voci importanti comprate da un solo fornitore
    {
      let a2 = 0,
        n = 0;
      const tv = B.voci.reduce((x, v) => x + Math.max(0, v.spesa), 0) || 1;
      for (const v of B.voci) {
        if (a2 / tv >= 0.8) break;
        a2 += Math.max(0, v.spesa);
        n++;
      }
      B.paretoVoci = { n80: n, su: B.voci.length };
    }
    B.unici = B.voci.filter(v => v.fornitori === 1 && v.volte >= 2 && v.spesa / tot >= 0.02).slice(0, 10);
    // territorio dei fornitori: la mappa usa lo stesso disegno dei clienti
    B.terr = territorio(B.fornitori, g => g.spesa, D.me?.luogo);
    // categorie di spesa, con gli ultimi 6 mesi confrontati con i 6 prima
    const fine = B.a || oggi,
      sei = 183 * DAY,
      CT = new Map();
    for (const f of F)
      for (const r of f.righe) {
        const k = categoria(r);
        let c = CT.get(k);
        if (!c) {
          c = { k, spesa: 0, ult: 0, prec: 0, voci: new Map(), fornitori: new Set(), mesi: new Map() };
          CT.set(k, c);
        }
        c.spesa += r.tot;
        c.fornitori.add(f.forn);
        const v = c.voci.get(r.kd) || { desc: r.desc, spesa: 0 };
        v.spesa += r.tot;
        c.voci.set(r.kd, v);
        if (f.t > fine - sei) c.ult += r.tot;
        else if (f.t > fine - 2 * sei) c.prec += r.tot;
        c.mesi.set(ym(f.t), (c.mesi.get(ym(f.t)) || 0) + r.tot);
      }
    const lungo = F.length > 0 && fine - F[0].t >= 2 * sei - 15 * DAY;
    B.categorie = [...CT.values()]
      .map(c => ({
        k: c.k,
        nome: nomeCat[c.k],
        spesa: r2(c.spesa),
        quota: Math.max(0, c.spesa) / tot,
        fornitori: c.fornitori.size,
        nomiFornitori: [...c.fornitori].map(k => D.fornitori.get(k)?.nome || k),
        voci: [...c.voci.values()]
          .sort((a, b) => b.spesa - a.spesa)
          .slice(0, 4)
          .map(v => ({ desc: v.desc, spesa: r2(v.spesa) })),
        var6: lungo && c.prec > 0 ? (c.ult - c.prec) / c.prec : null,
        ult6: r2(c.ult),
        prec6: r2(c.prec),
        mesi: B.mesi.map(m => [Date.parse(m.k + '-01'), r2(c.mesi.get(m.k) || 0)]),
      }))
      .filter(c => c.spesa > 0)
      .sort((a, b) => b.spesa - a.spesa);
    // stessa voce da più fornitori a prezzi diversi: quanto si sarebbe speso comprando tutto al prezzo medio del più conveniente
    const CP = new Map();
    for (const f of pos)
      for (const r of f.righe) {
        if (!(r.qta > 0) || !(r.tot > 0)) continue;
        let g = CP.get(r.kd);
        if (!g) {
          g = { desc: r.desc, um: r.um, per: new Map() };
          CP.set(r.kd, g);
        }
        if (!umUguale(g.um, r.um)) continue;
        const x = g.per.get(f.forn) || { forn: f.forn, qta: 0, spesa: 0, t: 0, ultimo: 0, n: 0 };
        x.qta += r.qta;
        x.spesa += r.tot;
        x.n++;
        if (f.t >= x.t) {
          x.t = f.t;
          x.ultimo = r.tot / r.qta;
        }
        g.per.set(f.forn, x);
      }
    B.confronti = [...CP.values()]
      .filter(g => g.per.size >= 2)
      .map(g => {
        const l = [...g.per.values()]
          .map(x => ({
            forn: x.forn,
            nome: D.fornitori.get(x.forn)?.nome || x.forn,
            qta: r2(x.qta),
            n: x.n,
            prezzo: r2(x.spesa / x.qta),
            ultimo: r2(x.ultimo),
            quando: x.t,
          }))
          .sort((a, b) => a.prezzo - b.prezzo);
        const best = l[0];
        return {
          desc: g.desc,
          um: g.um,
          fornitori: l,
          best,
          risparmio: r2(l.slice(1).reduce((a2, x) => a2 + x.qta * (x.prezzo - best.prezzo), 0)),
          scarto: best.prezzo ? (l[l.length - 1].prezzo - best.prezzo) / best.prezzo : 0,
        };
      })
      .filter(g => g.risparmio >= 1 && g.scarto >= 0.02)
      .sort((a, b) => b.risparmio - a.risparmio);
    B.risparmio = r2(B.confronti.reduce((a2, g) => a2 + g.risparmio, 0));
    // ritenute d'acconto trattenute ai professionisti e agli agenti: le versa l'azienda con l'F24
    const RT = new Map(),
      RF = new Map();
    let rtTot = 0,
      rtN = 0;
    for (const f of F)
      if (f.rit) {
        rtTot += f.rit;
        if (f.segno > 0) rtN++;
        RT.set(ym(f.t), (RT.get(ym(f.t)) || 0) + f.rit);
        RF.set(f.forn, (RF.get(f.forn) || 0) + f.rit);
      }
    B.ritenute =
      rtTot > 0
        ? {
            tot: r2(rtTot),
            n: rtN,
            mesi: [...RT.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => ({ k, nome: meseNome(k), imp: r2(v) })),
            fornitori: [...RF.entries()].map(([k, v]) => ({ key: k, nome: D.fornitori.get(k)?.nome || k, imp: r2(v) })).sort((a, b) => b.imp - a.imp),
          }
        : null;
    B.contanti = contanti(pos, f => f.fornNome);
    return B;
  }
  // vendite e acquisti insieme: mese per mese, cassa prevista, IVA stimata per trimestre. Si confrontano TUTTE le vendite
  // del periodo con tutti gli acquisti (i filtri su clienti, territorio e prodotti valgono solo per le schede delle vendite)
  function unisci(A, D, filtro = {}, oggi = Date.now()) {
    const B = A.acq,
      per = { da: filtro.da, a: filtro.a },
      Vp = filtra(D, per),
      Ap = filtraAcq(D, per),
      M = new Map();
    const mese = k => M.get(k) || (M.set(k, { k, vendite: 0, acquisti: 0 }), M.get(k));
    for (const f of Vp) mese(ym(f.t)).vendite += f.imp;
    for (const f of Ap) mese(ym(f.t)).acquisti += f.imp;
    A.confronto = [...M.values()]
      .sort((a, b) => (a.k < b.k ? -1 : 1))
      .map(x => ({ k: x.k, nome: meseNome(x.k), vendite: r2(x.vendite), acquisti: r2(x.acquisti), saldo: r2(x.vendite - x.acquisti) }));
    A.vendite = r2(Vp.reduce((s, f) => s + f.imp, 0));
    A.saldo = r2(A.vendite - B.spesa);
    // cassa dei prossimi 30, 60 e 90 giorni: incassi attesi dai clienti e pagamenti attesi ai fornitori
    const fasce = lista => {
      const o = [30, 60, 90].map(d => ({ d, imp: 0 }));
      for (const f of lista)
        if (f.segno > 0)
          for (const sc of f.scadenze) {
            const dd = (sc.t - oggi) / DAY;
            if (dd >= 0) {
              const b = o.find(x => dd <= x.d);
              if (b) b.imp += sc.imp;
            }
          }
      return o;
    };
    const E = fasce(Vp),
      U = fasce(Ap);
    A.cassa = E.map((e, i) => ({ d: e.d, entrate: r2(e.imp), uscite: r2(U[i].imp), saldo: r2(e.imp - U[i].imp) }));
    // IVA per trimestre: delle vendite (a debito) meno quella degli acquisti (a credito). È una stima: non conosce la
    // detraibilità, la scissione dei pagamenti, l'inversione contabile, gli acconti né i crediti precedenti
    const T = new Map(),
      tri = t => {
        const d = new Date(t);
        return `${d.getFullYear()}-T${Math.floor(d.getMonth() / 3) + 1}`;
      };
    const q = k => T.get(k) || (T.set(k, { k, debito: 0, credito: 0 }), T.get(k));
    for (const f of Vp) q(tri(f.t)).debito += f.iva;
    for (const f of Ap) q(tri(f.t)).credito += f.iva;
    A.margini = margini(Vp, Ap, D);
    A.ivaTrim = [...T.values()]
      .sort((a, b) => (a.k < b.k ? -1 : 1))
      .map(x => ({
        k: x.k,
        nome: `${x.k.slice(6)}° trimestre ${x.k.slice(0, 4)}`,
        debito: r2(x.debito),
        credito: r2(x.credito),
        saldo: r2(x.debito - x.credito),
      }));
  }
  /* prodotti comprati e rivenduti: la stessa descrizione (o lo stesso codice articolo) nelle vendite e negli acquisti, con la
     stessa unità di misura. Prezzo medio pagato e incassato (importo / quantità), margine e andamento dei due prezzi. */
  function margini(Vp, Ap, D) {
    const agg = lista => {
      const M = new Map();
      for (const f of lista)
        if (f.segno > 0)
          for (const r of f.righe) {
            if (!(r.qta > 0) || !(r.tot > 0)) continue;
            const x = M.get(r.kd) || { kd: r.kd, k: r.k, desc: r.desc, um: r.um, qta: 0, tot: 0, pr: [], chi: new Set() };
            x.qta += r.qta;
            x.tot += r.tot;
            x.pr.push([f.t, r.tot / r.qta]);
            x.chi.add(f.forn || f.cli);
            M.set(r.kd, x);
          }
      return M;
    };
    const tend = pr => {
      pr.sort((a, b) => a[0] - b[0]);
      if (pr.length < 6) return null;
      const q = Math.max(1, Math.floor(pr.length / 4)),
        m0 = pr.slice(0, q).reduce((s, x) => s + x[1], 0) / q,
        m1 = pr.slice(-q).reduce((s, x) => s + x[1], 0) / q;
      return m0 ? (m1 - m0) / m0 : null;
    };
    const Vm = agg(Vp),
      Am = agg(Ap),
      perCod = new Map([...Am.values()].filter(x => x.k.startsWith('c:')).map(x => [x.k, x])),
      out = [];
    for (const v of Vm.values()) {
      const a = Am.get(v.kd) || (v.k.startsWith('c:') ? perCod.get(v.k) : null);
      if (!a || !umUguale(v.um, a.um)) continue;
      const pv = v.tot / v.qta,
        pa = a.tot / a.qta;
      out.push({
        desc: v.desc,
        um: v.um || a.um,
        pv: r2(pv),
        pa: r2(pa),
        margine: (pv - pa) / pv,
        ricarico: pa ? (pv - pa) / pa : null,
        qtaV: r2(v.qta),
        qtaA: r2(a.qta),
        vendite: r2(v.tot),
        acquisti: r2(a.tot),
        utile: r2(v.qta * (pv - pa)),
        varV: tend(v.pr),
        varA: tend(a.pr),
        fornitori: [...a.chi].map(k => D.fornitori.get(k)?.nome || k),
        clienti: v.chi.size,
      });
    }
    return out.sort((a, b) => b.vendite - a.vendite);
  }
  function scoperteAcquisti(A, D) {
    const B = A.acq,
      S = [],
      add = (tipo, peso, titolo, testo, azione = null, rif = null) => S.push({ tipo, peso, titolo, testo, azione, rif });
    if (!B?.fornitori.length) return S;
    const g = B.top;
    if (g && B.fornitori.length >= 3 && g.quota >= 0.35)
      add(
        'rischio',
        80 + g.quota * 10,
        `${pct(g.quota)} degli acquisti da ${g.nome}`,
        `Dipendi molto da un solo fornitore: se aumenta i prezzi o ritarda le consegne, l'effetto è diretto. ${B.fornitori[1] ? `Il secondo, ${B.fornitori[1].nome}, vale ${pct(B.fornitori[1].quota)}.` : ''} Valuta un'alternativa per le voci principali.`,
        'Vedi i fornitori',
        { tab: 'fornitori' },
      );
    const rv = B.voci.filter(v => v.variazione != null && v.variazione >= 0.05).sort((a, b) => b.variazione * b.spesa - a.variazione * a.spesa)[0];
    if (rv)
      add(
        'rischio',
        72,
        `${rv.desc}: prezzo d'acquisto +${pct(rv.variazione)}`,
        `Da ${eur(rv.primo)} a ${eur(rv.ultimo)} di media (${rv.nomiFornitori.slice(0, 2).join(', ')}). ${A.prodotti?.length ? 'Controlla che i prezzi di vendita abbiano seguito l’aumento.' : ''}`,
        'Vedi le voci di spesa',
        { tab: 'fornitori' },
      );
    if (A.vendite > 0)
      add(
        A.saldo >= 0 ? 'info' : 'rischio',
        66,
        `Vendite meno acquisti: ${eur(A.saldo)}`,
        `${eur(A.vendite)} di vendite e ${eur(B.spesa)} di acquisti nel periodo (imponibili): gli acquisti valgono ${pct(B.spesa / A.vendite)} delle vendite. Non è l'utile: mancano personale, affitti e le spese senza fattura.`,
        'Vedi l’andamento',
        { tab: 'tempo' },
      );
    if (A.crescita?.var != null && B.crescita?.var != null && B.crescita.var - A.crescita.var > 0.05)
      add(
        'rischio',
        70,
        `Gli acquisti crescono più delle vendite`,
        `Negli ultimi 12 mesi acquisti ${B.crescita.var >= 0 ? '+' : '−'}${pct(Math.abs(B.crescita.var))}, vendite ${A.crescita.var >= 0 ? '+' : '−'}${pct(Math.abs(A.crescita.var))}.`,
        'Vedi l’andamento',
        { tab: 'tempo' },
      );
    const c30 = A.cassa?.[0];
    if (c30 && (c30.entrate || c30.uscite))
      add(
        c30.saldo < 0 ? 'rischio' : 'incassi',
        c30.saldo < 0 ? 78 : 40,
        `Prossimi 30 giorni: ${c30.saldo < 0 ? 'più pagamenti che incassi' : 'incassi sopra i pagamenti'}`,
        `Incassi attesi ${eur(c30.entrate)}, pagamenti attesi ${eur(c30.uscite)} (dalle scadenze in fattura; non sappiamo quali sono già stati saldati).`,
        'Vedi incassi e pagamenti',
        { tab: 'incassi' },
      );
    const anche = B.fornitori.filter(x => x.cliente);
    if (anche.length)
      add(
        'info',
        44,
        `${anche.length} ${anche.length === 1 ? 'fornitore è anche cliente' : 'fornitori sono anche clienti'}`,
        `${anche
          .slice(0, 3)
          .map(x => x.nome)
          .join(
            ', ',
          )}: a ${anche.length === 1 ? 'lui' : 'loro'} vendi e da ${anche.length === 1 ? 'lui' : 'loro'} compri. Un rapporto da guardare nel suo insieme (compensazioni, sconti reciproci).`,
        'Vedi i fornitori',
        { tab: 'fornitori' },
      );
    const cf = B.confronti?.[0];
    if (cf && B.risparmio >= Math.max(100, B.spesa * 0.005))
      add(
        'azione',
        79,
        `Fino a ${eur(B.risparmio)} spendendo come con il fornitore più conveniente`,
        `${cf.desc}: da ${cf.best.nome} ${eur(cf.best.prezzo)}${cf.um ? '/' + cf.um : ''}, da ${cf.fornitori[cf.fornitori.length - 1].nome} ${eur(cf.fornitori[cf.fornitori.length - 1].prezzo)} (+${pct(cf.scarto)}).${B.confronti.length > 1 ? ` Altre ${B.confronti.length - 1} voci comprate da più fornitori a prezzi diversi.` : ''} Confronta anche qualità, consegne e condizioni.`,
        'Vedi cosa compri',
        { tab: 'acquisti' },
      );
    const un = B.unici?.[0];
    if (un && un.spesa / Math.max(1, B.spesa) >= 0.08)
      add(
        'rischio',
        60,
        `${un.desc}: un solo fornitore`,
        `${pct(un.spesa / B.spesa)} degli acquisti (${eur(un.spesa)}) solo da ${un.nomiFornitori[0]}. Se si ferma, si ferma anche questa voce: un'alternativa già provata riduce il rischio.`,
        'Vedi cosa compri',
        { tab: 'acquisti' },
      );
    const sq = (A.margini || [])
      .filter(m => m.varA != null && (m.varV ?? 0) < m.varA - 0.04)
      .sort((a, b) => (b.varA - (b.varV ?? 0)) * b.vendite - (a.varA - (a.varV ?? 0)) * a.vendite)[0];
    if (sq)
      add(
        'rischio',
        77,
        `${sq.desc}: il margine si stringe`,
        `Il prezzo d'acquisto è ${sq.varA >= 0 ? 'salito' : 'sceso'} del ${pct(Math.abs(sq.varA))}, quello di vendita ${sq.varV == null ? 'non è cambiato abbastanza da misurarlo' : `${sq.varV >= 0 ? 'salito' : 'sceso'} del ${pct(Math.abs(sq.varV))}`}. Oggi compri a ${eur(sq.pa)} e vendi a ${eur(sq.pv)} di media (margine ${pct(sq.margine)}).`,
        'Vedi i margini',
        { tab: 'acquisti' },
      );
    else if (A.margini?.length) {
      const m = A.margini[0];
      add(
        'info',
        46,
        `${A.margini.length} ${A.margini.length === 1 ? 'prodotto comprato e rivenduto' : 'prodotti comprati e rivenduti'}`,
        `${m.desc}: compri a ${eur(m.pa)}, vendi a ${eur(m.pv)} (margine ${pct(m.margine)}, ${eur(m.utile)} sul periodo).`,
        'Vedi i margini',
        { tab: 'acquisti' },
      );
    }
    if (B.ritenute)
      add(
        'azione',
        63,
        `Ritenute d'acconto da versare: ${eur(B.ritenute.tot)}`,
        `Trattenute nelle ${B.ritenute.n} fatture di ${B.ritenute.fornitori
          .slice(0, 2)
          .map(x => x.nome)
          .join(', ')}${B.ritenute.fornitori.length > 2 ? ' e altri' : ''}. Le versa l'azienda con l'F24 entro il 16 del mese dopo il pagamento.`,
        'Vedi le ritenute',
        { tab: 'acquisti' },
      );
    const cr = (B.categorie || []).filter(c => c.var6 != null && c.var6 >= 0.15 && c.quota >= 0.05).sort((a, b) => b.var6 * b.spesa - a.var6 * a.spesa)[0];
    if (cr)
      add(
        'rischio',
        61,
        `${cr.nome}: +${pct(cr.var6)} negli ultimi 6 mesi`,
        `${eur(cr.ult6)} contro ${eur(cr.prec6)} dei 6 mesi prima (${cr.nomiFornitori.slice(0, 2).join(', ')}).`,
        'Vedi cosa compri',
        { tab: 'acquisti' },
      );
    if (B.contanti?.soglia.length)
      add(
        'rischio',
        84,
        `${B.contanti.soglia.length} ${B.contanti.soglia.length === 1 ? 'acquisto pagato' : 'acquisti pagati'} in contanti da 5.000 € in su`,
        `${B.contanti.soglia
          .slice(0, 2)
          .map(x => `${x.nome} ${eur(x.imp)}`)
          .join(', ')}. Fra soggetti diversi il contante è ammesso solo sotto 5.000 € (d.lgs. 231/2007): verifica come è stato pagato davvero.`,
        'Vedi i pagamenti',
        { tab: 'incassi' },
      );
    if (B.termini != null && A.pagamenti?.termini != null && A.pagamenti.termini - B.termini >= 15)
      add(
        'incassi',
        62,
        `Paghi in ${B.termini} giorni, incassi in ${A.pagamenti.termini}`,
        `I clienti pagano mediamente ${A.pagamenti.termini - B.termini} giorni dopo di quanto paghi i fornitori: la differenza va finanziata con la cassa.`,
        'Vedi incassi e pagamenti',
        { tab: 'incassi' },
      );
    return S;
  }
  function previsione(mesi) {
    if (mesi.length < 12) return null;
    const v = mesi.map(m => m.fatt),
      n = v.length,
      xs = v.map((_, i) => i),
      mx = (n - 1) / 2,
      my = v.reduce((a, b) => a + b, 0) / n;
    const b = xs.reduce((s, x, i) => s + (x - mx) * (v[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0),
      a = my - b * mx;
    const idx = Array(12)
      .fill(0)
      .map(() => []);
    mesi.forEach((m, i) => idx[+m.k.slice(5) - 1].push(v[i] / Math.max(1, a + b * i)));
    const si = idx.map(l => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : 1));
    const res = v.map((y, i) => y - (a + b * i) * si[+mesi[i].k.slice(5) - 1]),
      sd = Math.sqrt(res.reduce((s, x) => s + x * x, 0) / Math.max(1, n - 2));
    const last = mesi[n - 1].k;
    let [Y, M] = last.split('-').map(Number);
    const out = [];
    for (let h = 1; h <= 3; h++) {
      M++;
      if (M > 12) {
        M = 1;
        Y++;
      }
      const k = `${Y}-${String(M).padStart(2, '0')}`,
        val = Math.max(0, (a + b * (n - 1 + h)) * si[M - 1]);
      out.push({ k, nome: meseNome(k), val: r2(val), lo: r2(Math.max(0, val - 1.28 * sd)), hi: r2(val + 1.28 * sd) });
    }
    return { mesi: out, tendenza: b, base: my };
  }
  function crescita(F, fine) {
    const anno = 365 * DAY,
      a1 = F.filter(f => f.t > fine - anno),
      a0 = F.filter(f => f.t <= fine - anno && f.t > fine - 2 * anno);
    if (!a0.length || (F[0]?.t || fine) > fine - 2 * anno + 30 * DAY) return null;
    const s1 = a1.reduce((s, f) => s + f.imp, 0),
      s0 = a0.reduce((s, f) => s + f.imp, 0);
    return { ultimi12: r2(s1), precedenti12: r2(s0), var: s0 ? (s1 - s0) / s0 : null };
  }

  /* ---------- scoperte: frasi con i numeri, ordinate per importanza ---------- */
  const eur = v =>
    new Intl.NumberFormat('it-IT', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: Math.abs(v) >= 1000 || v === 0 ? 0 : 2,
      minimumFractionDigits: Math.abs(v) >= 1000 || v === 0 ? 0 : undefined,
    }).format(v);
  const pct = v => `${Math.round(v * 100)}%`;
  function scoperte(A, D, oggi) {
    const S = [],
      add = (tipo, peso, titolo, testo, azione = null, rif = null) => S.push({ tipo, peso, titolo, testo, azione, rif });
    if (!A.clienti.length) return S;
    const P = A.pareto;
    if (A.clienti.length >= 5 && P.top3 >= 0.4)
      add(
        'rischio',
        90 + P.top3 * 10,
        `${pct(P.top3)} del fatturato da 3 clienti`,
        `${A.clienti
          .slice(0, 3)
          .map(c => c.nome)
          .join(', ')} valgono ${pct(P.top3)} del fatturato. Se uno di loro rallenta, il colpo è forte: conviene allargare la base clienti.`,
        'Vedi i clienti',
        { tab: 'clienti' },
      );
    else if (A.clienti.length >= 10)
      add('info', 40, `L'80% del fatturato da ${P.n80} clienti su ${P.su}`, `Il fatturato è ben distribuito: i primi 5 clienti valgono ${pct(P.top5)}.`);
    const dorm = A.clienti.filter(c => c.dormiente && c.fatt > 0).sort((a, b) => b.fatt - a.fatt);
    if (dorm.length) {
      const c = dorm[0];
      add(
        'azione',
        85 + Math.min(10, c.quota * 100),
        `${c.nome} non compra da ${c.giorni} giorni`,
        `Di solito comprava ogni ${c.ritmo} giorni e vale ${eur(c.fatt)} (${pct(c.quota)} del fatturato). ${dorm.length > 1 ? `Altri ${dorm.length - 1} clienti abituali sono fermi da molto più del loro solito.` : ''} Una telefonata adesso può recuperarli.`,
        'Clienti da ricontattare',
        { tab: 'clienti', segmento: 'da recuperare' },
      );
    }
    const st = A.stagioni.filter(s => s.media != null);
    if (st.length >= 10) {
      const media = st.reduce((s, x) => s + x.media, 0) / st.length,
        best = st.reduce((a, b) => (b.media > a.media ? b : a)),
        worst = st.reduce((a, b) => (b.media < a.media ? b : a));
      if (best.media > media * 1.2)
        add(
          'stagione',
          70,
          `${best.nome[0].toUpperCase() + best.nome.slice(1)} è il mese migliore`,
          `In media ${eur(best.media)}, il ${pct(best.media / media - 1)} sopra un mese normale; ${worst.nome} è il più debole (${pct(1 - worst.media / media)} sotto). Prepara scorte e personale per tempo e usa ${worst.nome} per manutenzione e promozioni.`,
          null,
          { tab: 'tempo' },
        );
    }
    if (A.crescita?.var != null)
      add(
        A.crescita.var >= 0 ? 'bene' : 'rischio',
        75,
        `${A.crescita.var >= 0 ? '+' : '−'}${pct(Math.abs(A.crescita.var))} negli ultimi 12 mesi`,
        `${eur(A.crescita.ultimi12)} contro ${eur(A.crescita.precedenti12)} dei 12 mesi prima.`,
        null,
        { tab: 'tempo' },
      );
    const fine = A.a || oggi,
      nuovi = A.clienti.filter(c => c.primo && fine - c.primo < 180 * DAY && c.n > 0);
    if (nuovi.length)
      add(
        'bene',
        50,
        `${nuovi.length} ${nuovi.length === 1 ? 'cliente nuovo' : 'clienti nuovi'} negli ultimi 6 mesi`,
        `Valgono già ${eur(nuovi.reduce((s, c) => s + c.fatt, 0))}. Il primo riacquisto è il momento in cui un cliente nuovo diventa abituale: seguili da vicino.`,
        null,
        { tab: 'clienti', segmento: 'nuovi' },
      );
    const p0 = A.prodotti[0];
    if (p0 && A.fatturato > 0)
      add(
        'info',
        45,
        `${p0.desc} vale ${pct(p0.fatt / A.fatturato)} del fatturato`,
        `Lo comprano ${p0.clienti} clienti.${A.prodotti[1] ? ` Seguono ${A.prodotti[1].desc} (${pct(A.prodotti[1].fatt / A.fatturato)})${A.prodotti[2] ? ` e ${A.prodotti[2].desc} (${pct(A.prodotti[2].fatt / A.fatturato)})` : ''}.` : ''}`,
        null,
        { tab: 'prodotti' },
      );
    const pv = A.prodotti
      .filter(p => p.variazione != null && Math.abs(p.variazione) >= 0.05)
      .sort((a, b) => Math.abs(b.variazione) * b.fatt - Math.abs(a.variazione) * a.fatt)[0];
    if (pv)
      add(
        'info',
        55,
        `Prezzo di ${pv.desc} ${pv.variazione > 0 ? 'salito' : 'sceso'} del ${pct(Math.abs(pv.variazione))}`,
        `Dal prezzo medio delle prime vendite a quello delle ultime. ${pv.variazione > 0 ? 'Controlla che i clienti principali non stiano comprando meno.' : 'Verifica che lo sconto sia una scelta e non un’abitudine.'}`,
        null,
        { tab: 'prodotti' },
      );
    const cp = A.coppie.find(c => c.lift >= 1.5 && c.conf >= 0.6);
    if (cp) {
      const conA = new Set(),
        conB = new Set();
      for (const c of A.clienti) {
        const ks = new Set(c.prodotti.map(p => p.k));
        if (ks.has(cp.a) && !ks.has(cp.b)) conA.add(c.nome);
        if (ks.has(cp.b) && !ks.has(cp.a)) conB.add(c.nome);
      }
      const solo = conA.size >= conB.size ? [conA, cp.nomeA, cp.nomeB] : [conB, cp.nomeB, cp.nomeA];
      add(
        'azione',
        65,
        `${cp.nomeA} e ${cp.nomeB} si comprano insieme`,
        `Succede in ${cp.n} fatture, ${cp.lift.toFixed(1)} volte più spesso del caso.${solo[0].size ? ` ${solo[0].size} ${solo[0].size === 1 ? 'cliente compra' : 'clienti comprano'} ${solo[1]} ma non ${solo[2]}: proponiglielo.` : ''}`,
        null,
        { tab: 'prodotti' },
      );
    }
    if (A.distanze) {
      const f50 = A.distanze.fasce.filter(f => f.r <= 50).reduce((s, f) => s + f.fatt, 0);
      add(
        'territorio',
        60,
        `${pct(f50 / Math.max(1, A.fatturato))} del fatturato entro 50 km`,
        `Metà del fatturato viene da clienti entro ${A.distanze.mediana ?? '—'} km dalla sede. ${A.regioni[0] ? `La regione più forte è ${A.regioni[0].n} (${pct(A.regioni[0].fatt / Math.max(1, A.fatturato))}).` : ''}${A.estero.length ? ` All'estero ${A.estero.length} ${A.estero.length === 1 ? 'paese' : 'paesi'}: ${A.estero.map(e => e.paese).join(', ')}.` : ''}`,
        'Apri la mappa',
        { tab: 'mappa' },
      );
    }
    if (A.note > 0 && A.note / Math.max(1, A.fatturato + A.note) >= 0.02) {
      const top = A.clienti.filter(c => c.note > 0).sort((a, b) => b.note - a.note)[0];
      add(
        'rischio',
        52,
        `Note di credito: ${pct(A.note / (A.fatturato + A.note))} del fatturato`,
        `${eur(A.note)} in ${A.nNote} note di credito${top ? `, soprattutto con ${top.nome} (${eur(top.note)})` : ''}. Resi e correzioni costano: vale la pena capire perché.`,
      );
    }
    if (A.pagamenti.termini != null)
      add(
        'incassi',
        A.pagamenti.termini > 60 ? 58 : 35,
        `Termini di pagamento medi: ${A.pagamenti.termini} giorni`,
        `${
          A.pagamenti.lunghi.length
            ? `${A.pagamenti.lunghi.length} clienti hanno 90 giorni o più (${A.pagamenti.lunghi
                .slice(0, 3)
                .map(c => c.nome)
                .join(', ')}): stai finanziando i loro acquisti.`
            : 'Nessun cliente ha termini oltre 90 giorni.'
        } Nei prossimi 30 giorni scadono fatture per ${eur(A.pagamenti.futuro[0].imp)} (dalle fatture: verifica gli incassi in banca).`,
        null,
        { tab: 'incassi' },
      );
    const ct = A.pagamenti.contanti;
    if (ct?.soglia.length)
      add(
        'rischio',
        84,
        `${ct.soglia.length} ${ct.soglia.length === 1 ? 'vendita incassata' : 'vendite incassate'} in contanti da 5.000 € in su`,
        `${ct.soglia
          .slice(0, 2)
          .map(x => `${x.nome} ${eur(x.imp)}`)
          .join(', ')}. Fra soggetti diversi il contante è ammesso solo sotto 5.000 € (d.lgs. 231/2007): verifica come è stato incassato davvero.`,
        'Vedi gli incassi',
        { tab: 'incassi' },
      );
    const nq = (D.fatture || []).filter(f => f.nonQuadra);
    if (nq.length)
      add(
        'rischio',
        76,
        `${nq.length === 1 ? 'Una fattura ha' : nq.length + ' fatture hanno'} il totale che non torna`,
        `Il totale scritto nel file non corrisponde a imponibile più IVA, nemmeno contando ritenuta, bollo e arrotondamento (${nq
          .slice(0, 4)
          .map(f => 'n. ' + (f.numero || '?'))
          .join(', ')}${nq.length > 4 ? '…' : ''}). Le analisi usano imponibile e IVA; apri il file con «Fatture» per controllarlo.`,
      );
    if (A.previsione) {
      const tot3 = A.previsione.mesi.reduce((s, m) => s + m.val, 0);
      add(
        'previsione',
        48,
        `Stima dei prossimi 3 mesi: ${eur(tot3)}`,
        `Con la tendenza e la stagionalità degli ultimi ${A.mesi.length} mesi (${A.previsione.mesi.map(m => `${m.nome.split(' ')[0]} ${eur(m.val)}`).join(', ')}). È una stima, non una promessa.`,
        null,
        { tab: 'tempo' },
      );
    }
    return S.sort((a, b) => b.peso - a.peso);
  }

  return {
    prepara,
    analizza,
    analizzaAcquisti,
    filtra,
    filtraAcq,
    luogo,
    km,
    geo,
    lonLat,
    categoria,
    nomeCat,
    CATEGORIE,
    MESI,
    MESI3,
    MOD_PAG,
    PAESI,
    eur,
    pct,
    meseNome,
  };
})();
