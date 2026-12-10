import { PAG_FAM, SOGLIA_CONTANTI, T_DOC, T_DOC_BREVE, T_PAG, dt, eur, nf, num } from './codici.js';
/* FattureKit: lettura dell'XML FatturaPA (parser) e metodo di pagamento dichiarato */
/* =========================================================================
     6. PARSER FATTURAPA
     ========================================================================= */
const kid = (n, name) => {
  if (!n) return null;
  for (const c of n.children) if (c.localName === name) return c;
  return null;
};

const kids = (n, name) => (n ? Array.from(n.children).filter(c => c.localName === name) : []);

function deep(n, path) {
  let c = n;
  for (const p of path) {
    c = kid(c, p);
    if (!c) return null;
  }
  return c;
}

function tx(n, ...path) {
  const e = path.length ? deep(n, path) : n;
  return e ? e.textContent.trim() : '';
}

function nx(n, ...path) {
  return num(tx(n, ...path));
}

function indirizzo(sede) {
  if (!sede) return '';
  const via = [tx(sede, 'Indirizzo'), tx(sede, 'NumeroCivico')].filter(Boolean).join(', ');
  const citta = [tx(sede, 'CAP'), tx(sede, 'Comune'), tx(sede, 'Provincia') ? '(' + tx(sede, 'Provincia') + ')' : ''].filter(Boolean).join(' ');
  return [via, citta, tx(sede, 'Nazione')].filter(Boolean).join(' \u2014 ');
}

function anagrafica(node) {
  if (!node) return null;
  /* la fattura semplificata raccoglie i dati sotto AltriDatiIdentificativi
       e gli identificativi sotto IdentificativiFiscali */
  const alt = kid(node, 'AltriDatiIdentificativi');
  const da = kid(node, 'DatiAnagrafici') || alt || node;
  const an = kid(da, 'Anagrafica') || da;
  const fisc = kid(node, 'IdentificativiFiscali') || kid(da, 'IdentificativiFiscali') || da;
  const sede = kid(node, 'Sede') || (alt ? kid(alt, 'Sede') : null);
  const so = kid(node, 'StabileOrganizzazione') || (alt ? kid(alt, 'StabileOrganizzazione') : null);
  const rf = kid(node, 'RappresentanteFiscale') || (alt ? kid(alt, 'RappresentanteFiscale') : null);
  const rea = kid(node, 'IscrizioneREA');
  const cont = kid(node, 'Contatti');
  let nome = tx(an, 'Denominazione');
  const cg = tx(an, 'Cognome'),
    nm = tx(an, 'Nome'),
    tt = tx(an, 'Titolo');
  const persona = !nome && !!(cg || nm);
  if (!nome) nome = [tt, nm, cg].filter(Boolean).join(' ').trim();
  const idp = tx(fisc, 'IdFiscaleIVA', 'IdPaese'),
    idc = tx(fisc, 'IdFiscaleIVA', 'IdCodice');
  let rappr = '';
  if (rf) {
    const rn =
      tx(rf, 'Denominazione') ||
      tx(rf, 'DatiAnagrafici', 'Anagrafica', 'Denominazione') ||
      [tx(rf, 'Nome'), tx(rf, 'Cognome'), tx(rf, 'DatiAnagrafici', 'Anagrafica', 'Nome'), tx(rf, 'DatiAnagrafici', 'Anagrafica', 'Cognome')]
        .filter(Boolean)
        .join(' ');
    const rp =
      tx(rf, 'IdFiscaleIVA', 'IdPaese') + tx(rf, 'IdFiscaleIVA', 'IdCodice') ||
      tx(rf, 'DatiAnagrafici', 'IdFiscaleIVA', 'IdPaese') + tx(rf, 'DatiAnagrafici', 'IdFiscaleIVA', 'IdCodice');
    rappr = [rn, rp].filter(Boolean).join(' \u2014 ');
  }
  const naz = tx(sede, 'Nazione');
  return {
    nome: nome || '(anagrafica assente)',
    persona,
    piva: idc ? (idp || '') + idc : '',
    pivaRaw: idc,
    cf: tx(fisc, 'CodiceFiscale'),
    eori: tx(an, 'CodEORI'),
    regime: tx(da, 'RegimeFiscale'),
    albo: [
      tx(da, 'AlboProfessionale'),
      tx(da, 'ProvinciaAlbo') ? '(' + tx(da, 'ProvinciaAlbo') + ')' : '',
      tx(da, 'NumeroIscrizioneAlbo') ? 'n. ' + tx(da, 'NumeroIscrizioneAlbo') : '',
      tx(da, 'DataIscrizioneAlbo') ? 'dal ' + dt(tx(da, 'DataIscrizioneAlbo')) : '',
    ]
      .filter(Boolean)
      .join(' '),
    via: [tx(sede, 'Indirizzo'), tx(sede, 'NumeroCivico')].filter(Boolean).join(', '),
    comune: tx(sede, 'Comune'),
    prov: tx(sede, 'Provincia'),
    cap: tx(sede, 'CAP'),
    nazAll: naz,
    naz: naz && naz !== 'IT' ? naz : '',
    citta: [tx(sede, 'CAP'), tx(sede, 'Comune'), tx(sede, 'Provincia') ? '(' + tx(sede, 'Provincia') + ')' : ''].filter(Boolean).join(' '),
    indirizzo: indirizzo(sede),
    stabile: indirizzo(so),
    rappr: rappr,
    rea: rea ? [tx(rea, 'Ufficio'), tx(rea, 'NumeroREA')].filter(Boolean).join(' ') : '',
    reaCap: rea ? tx(rea, 'CapitaleSociale') : '',
    reaSocio: rea ? tx(rea, 'SocioUnico') : '',
    reaLiq: rea ? tx(rea, 'StatoLiquidazione') : '',
    tel: cont ? tx(cont, 'Telefono') : '',
    fax: cont ? tx(cont, 'Fax') : '',
    mail: cont ? tx(cont, 'Email') : '',
    rifAmm: tx(node, 'RiferimentoAmministrazione'),
  };
}

export function parseFatture(xmlText, srcName) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('XML non valido o corrotto');
  const root = doc.documentElement;
  if (!root || !/FatturaElettronica/.test(root.localName)) throw new Error('Non è una fattura elettronica');
  const semplificata = /Semplificata/.test(root.localName);
  const head = kid(root, 'FatturaElettronicaHeader');
  const dt_ = kid(head, 'DatiTrasmissione');
  const trasm = {
    idPaese: tx(dt_, 'IdTrasmittente', 'IdPaese'),
    idCodice: tx(dt_, 'IdTrasmittente', 'IdCodice'),
    progressivo: tx(dt_, 'ProgressivoInvio'),
    formato: tx(dt_, 'FormatoTrasmissione'),
    destinatario: tx(dt_, 'CodiceDestinatario'),
    pec: tx(dt_, 'PECDestinatario'),
    tel: tx(dt_, 'ContattiTrasmittente', 'Telefono'),
    mail: tx(dt_, 'ContattiTrasmittente', 'Email'),
  };
  const cedente = anagrafica(kid(head, 'CedentePrestatore'));
  const cessionario = anagrafica(kid(head, 'CessionarioCommittente'));
  const rappr = anagrafica(kid(head, 'RappresentanteFiscale'));
  const terzo = anagrafica(kid(head, 'TerzoIntermediarioOSoggettoEmittente'));
  const emittente = tx(head, 'SoggettoEmittente');
  const bodies = kids(root, 'FatturaElettronicaBody');
  const out = [];
  bodies.forEach((body, i) => {
    out.push(
      semplificata
        ? bodySemplificata(body, { trasm, cedente, cessionario, rappr, terzo, emittente, semplificata: true, srcName, idx: i, tot: bodies.length })
        : bodyOrdinaria(body, { trasm, cedente, cessionario, rappr, terzo, emittente, semplificata: false, srcName, idx: i, tot: bodies.length }),
    );
  });
  return out;
}

function bodyOrdinaria(body, base) {
  const dg = kid(body, 'DatiGenerali');
  const g = kid(dg, 'DatiGeneraliDocumento');
  const bs = kid(body, 'DatiBeniServizi');
  const inv = Object.assign({}, base);
  inv.tipo = tx(g, 'TipoDocumento');
  inv.divisa = tx(g, 'Divisa') || 'EUR';
  inv.data = tx(g, 'Data');
  inv.numero = tx(g, 'Numero');
  inv.totale = nx(g, 'ImportoTotaleDocumento');
  inv.arrotondamento = nx(g, 'Arrotondamento');
  inv.art73 = tx(g, 'Art73');
  inv.causali = kids(g, 'Causale')
    .map(c => c.textContent.trim())
    .filter(Boolean);
  inv.ritenute = kids(g, 'DatiRitenuta').map(r => ({
    tipo: tx(r, 'TipoRitenuta'),
    importo: nx(r, 'ImportoRitenuta'),
    aliquota: nx(r, 'AliquotaRitenuta'),
    causale: tx(r, 'CausalePagamento'),
  }));
  const bo = kid(g, 'DatiBollo');
  inv.bollo = bo ? { virtuale: tx(bo, 'BolloVirtuale'), importo: nx(bo, 'ImportoBollo') } : null;
  inv.casse = kids(g, 'DatiCassaPrevidenziale').map(c => ({
    tipo: tx(c, 'TipoCassa'),
    aliquota: nx(c, 'AlCassa'),
    importo: nx(c, 'ImportoContributoCassa'),
    imponibile: nx(c, 'ImponibileCassa'),
    iva: nx(c, 'AliquotaIVA'),
    ritenuta: tx(c, 'Ritenuta'),
    natura: tx(c, 'Natura'),
    rifAmm: tx(c, 'RiferimentoAmministrazione'),
  }));
  inv.scontiDoc = kids(g, 'ScontoMaggiorazione').map(s => ({
    tipo: tx(s, 'Tipo'),
    perc: nx(s, 'Percentuale'),
    importo: nx(s, 'Importo'),
  }));
  const rif = n =>
    kids(dg, n).map(o => ({
      id: tx(o, 'IdDocumento'),
      data: tx(o, 'Data'),
      cup: tx(o, 'CodiceCUP'),
      cig: tx(o, 'CodiceCIG'),
      commessa: tx(o, 'CodiceCommessaConvenzione'),
      numItem: tx(o, 'NumItem'),
      rifLinea: tx(o, 'RiferimentoNumeroLinea'),
    }));
  inv.ordini = rif('DatiOrdineAcquisto');
  inv.contratti = rif('DatiContratto');
  inv.convenzioni = rif('DatiConvenzione');
  inv.ricezioni = rif('DatiRicezione');
  inv.collegate = rif('DatiFattureCollegate');
  inv.ddt = kids(dg, 'DatiDDT').map(d => ({ numero: tx(d, 'NumeroDDT'), data: tx(d, 'DataDDT'), rifLinea: tx(d, 'RiferimentoNumeroLinea') }));
  inv.sal = kids(dg, 'DatiSAL').map(o => ({ fase: tx(o, 'RiferimentoFase') }));
  const fp = kid(dg, 'FatturaPrincipale');
  inv.principale = fp ? { numero: tx(fp, 'NumeroFatturaPrincipale'), data: tx(fp, 'DataFatturaPrincipale') } : null;
  const dv = kid(body, 'DatiVeicoli');
  inv.veicoli = dv ? { data: tx(dv, 'Data'), percorso: tx(dv, 'TotalePercorso') } : null;
  inv.rettifica = null;
  const tr = kid(dg, 'DatiTrasporto');
  const vet = tr ? kid(tr, 'DatiAnagraficiVettore') : null;
  const av = vet ? anagrafica(vet) : null;
  inv.trasporto = tr
    ? {
        vettore: av && av.nome !== '(anagrafica assente)' ? av.nome : '',
        vettorePiva: av ? av.piva || av.cf : '',
        licenza: tx(vet, 'NumeroLicenzaGuida'),
        mezzo: tx(tr, 'MezzoTrasporto'),
        causale: tx(tr, 'CausaleTrasporto'),
        colli: tx(tr, 'NumeroColli'),
        aspetto: tx(tr, 'Descrizione'),
        um: tx(tr, 'UnitaMisuraPeso'),
        pesoLordo: tx(tr, 'PesoLordo'),
        pesoNetto: tx(tr, 'PesoNetto'),
        ritiro: tx(tr, 'DataOraRitiro'),
        inizio: tx(tr, 'DataInizioTrasporto'),
        resa: tx(tr, 'TipoResa'),
        indirizzoResa: indirizzo(kid(tr, 'IndirizzoResa')),
        consegna: tx(tr, 'DataOraConsegna'),
      }
    : null;
  inv.righe = kids(bs, 'DettaglioLinee').map(l => ({
    n: tx(l, 'NumeroLinea'),
    tipo: tx(l, 'TipoCessionePrestazione'),
    codici: kids(l, 'CodiceArticolo').map(c => ({ t: tx(c, 'CodiceTipo'), v: tx(c, 'CodiceValore') })),
    desc: tx(l, 'Descrizione'),
    qta: nx(l, 'Quantita'),
    um: tx(l, 'UnitaMisura'),
    dal: tx(l, 'DataInizioPeriodo'),
    al: tx(l, 'DataFinePeriodo'),
    prezzo: nx(l, 'PrezzoUnitario'),
    sconti: kids(l, 'ScontoMaggiorazione').map(s => ({ tipo: tx(s, 'Tipo'), perc: nx(s, 'Percentuale'), importo: nx(s, 'Importo') })),
    totale: nx(l, 'PrezzoTotale'),
    iva: nx(l, 'AliquotaIVA'),
    ritenuta: tx(l, 'Ritenuta'),
    natura: tx(l, 'Natura'),
    rifAmm: tx(l, 'RiferimentoAmministrazione'),
    gestionali: kids(l, 'AltriDatiGestionali').map(a => ({
      t: tx(a, 'TipoDato'),
      rt: tx(a, 'RiferimentoTesto'),
      rn: tx(a, 'RiferimentoNumero'),
      rd: tx(a, 'RiferimentoData'),
    })),
  }));
  inv.riepiloghi = kids(bs, 'DatiRiepilogo').map(r => ({
    iva: nx(r, 'AliquotaIVA'),
    natura: tx(r, 'Natura'),
    spese: nx(r, 'SpeseAccessorie'),
    arrot: nx(r, 'Arrotondamento'),
    imponibile: nx(r, 'ImponibileImporto'),
    imposta: nx(r, 'Imposta'),
    esigibilita: tx(r, 'EsigibilitaIVA'),
    norma: tx(r, 'RiferimentoNormativo'),
  }));
  inv.pagamenti = kids(body, 'DatiPagamento').map(p => ({
    condizioni: tx(p, 'CondizioniPagamento'),
    dettagli: kids(p, 'DettaglioPagamento').map(d => ({
      beneficiario: tx(d, 'Beneficiario'),
      modalita: tx(d, 'ModalitaPagamento'),
      giorni: tx(d, 'GiorniTerminiPagamento'),
      dataRif: tx(d, 'DataRiferimentoTerminiPagamento'),
      scadenza: tx(d, 'DataScadenzaPagamento'),
      importo: nx(d, 'ImportoPagamento'),
      iban: tx(d, 'IBAN'),
      abi: tx(d, 'ABI'),
      cab: tx(d, 'CAB'),
      bic: tx(d, 'BIC'),
      istituto: tx(d, 'IstitutoFinanziario'),
      codPag: tx(d, 'CodicePagamento'),
      codUff: tx(d, 'CodUfficioPostale'),
      quietanzante: [tx(d, 'TitoloQuietanzante'), tx(d, 'NomeQuietanzante'), tx(d, 'CognomeQuietanzante'), tx(d, 'CFQuietanzante')].filter(Boolean).join(' '),
      scontoPag: nx(d, 'ScontoPagamentoAnticipato'),
      dataSconto: tx(d, 'DataLimitePagamentoAnticipato'),
      penale: nx(d, 'PenalitaPagamentiRitardati'),
      dataPenale: tx(d, 'DataDecorrenzaPenale'),
    })),
  }));
  inv.allegati = kids(body, 'Allegati').map(a => ({
    nome: tx(a, 'NomeAttachment'),
    formato: tx(a, 'FormatoAttachment'),
    desc: tx(a, 'DescrizioneAttachment'),
    algoritmo: tx(a, 'AlgoritmoCompressione'),
    dati: tx(a, 'Attachment'),
  }));
  finalize(inv);
  return inv;
}

function bodySemplificata(body, base) {
  const g = deep(body, ['DatiGenerali', 'DatiGeneraliDocumento']);
  const inv = Object.assign({}, base);
  inv.tipo = tx(g, 'TipoDocumento');
  inv.divisa = tx(g, 'Divisa') || 'EUR';
  inv.data = tx(g, 'Data');
  inv.numero = tx(g, 'Numero');
  inv.totale = nx(g, 'ImportoTotaleDocumento');
  inv.causali = kids(g, 'Causale')
    .map(c => c.textContent.trim())
    .filter(Boolean);
  const bo = kid(g, 'DatiBollo') || kid(g, 'Bollo');
  inv.bollo = bo ? { virtuale: tx(bo, 'BolloVirtuale'), importo: nx(bo, 'ImportoBollo') } : null;
  const rt = kid(g, 'DatiRettifica');
  inv.rettifica = rt ? { numero: tx(rt, 'NumeroFR'), data: tx(rt, 'DataFR'), elementi: tx(rt, 'ElementiRettificati') } : null;
  inv.art73 = tx(g, 'Art73');
  inv.casse = [];
  inv.ritenute = [];
  inv.scontiDoc = [];
  inv.ordini = [];
  inv.contratti = [];
  inv.convenzioni = [];
  inv.ricezioni = [];
  inv.collegate = [];
  inv.ddt = [];
  inv.sal = [];
  inv.principale = null;
  inv.veicoli = null;
  inv.trasporto = null;
  inv.pagamenti = [];
  inv.allegati = [];
  inv.righe = kids(body, 'DatiBeniServizi').map((d, i) => {
    const iva = kid(d, 'DatiIVA');
    return {
      n: String(i + 1),
      desc: tx(d, 'Descrizione'),
      qta: null,
      um: '',
      prezzo: nx(d, 'Importo'),
      totale: nx(d, 'Importo'),
      sconti: [],
      codici: [],
      gestionali: [],
      iva: iva ? num(tx(iva, 'Aliquota')) : null,
      imposta: iva ? num(tx(iva, 'Imposta')) : null,
      natura: tx(d, 'Natura') || (iva ? tx(iva, 'Natura') : ''),
      norma: tx(d, 'RiferimentoNormativo'),
      arrot: nx(d, 'ArrotondamentoImporto'),
    };
  });
  /* riepilogo ricostruito per aliquota */
  const map = new Map();
  for (const r of inv.righe) {
    const k = (r.iva == null ? '-' : r.iva) + '|' + (r.natura || '');
    const cur = map.get(k) || { iva: r.iva, natura: r.natura, imponibile: 0, imposta: 0, esigibilita: '', norma: '', arrot: null };
    cur.imponibile += (r.totale || 0) - (r.imposta || 0);
    cur.imposta += r.imposta || 0;
    if (r.norma) cur.norma = r.norma;
    if (r.arrot != null) cur.arrot = (cur.arrot || 0) + r.arrot;
    map.set(k, cur);
  }
  inv.riepiloghi = Array.from(map.values());
  finalize(inv);
  return inv;
}

/* codice IVA: una voce per ogni riepilogo, aliquota oppure natura quando l'IVA non si applica */
function codiciIva(inv) {
  const out = [];
  (inv.riepiloghi || []).forEach(r => {
    const c = r.natura ? r.natura : r.iva != null ? nf(r.iva, r.iva % 1 ? 2 : 0) + '%' : '';
    if (c && out.indexOf(c) < 0) out.push(c);
  });
  return out;
}

export function finalize(inv) {
  inv.imponibile = inv.riepiloghi.reduce((s, r) => s + (r.imponibile || 0), 0);
  inv.imposta = inv.riepiloghi.reduce((s, r) => s + (r.imposta || 0), 0);
  inv.ritenutaTot = (inv.ritenute || []).reduce((s, r) => s + (r.importo || 0), 0);
  inv.tipoLabel = T_DOC[inv.tipo] || inv.tipo || 'Documento';
  inv.tipoBreve = T_DOC_BREVE[inv.tipo] || inv.tipo || 'Documento';
  inv.classe = inv.semplificata ? 'semp' : inv.tipo === 'TD04' || inv.tipo === 'TD08' ? 'nc' : /^TD(1[6-9]|2[0-3]|27)$/.test(inv.tipo) ? 'auto' : 'std';
  /* il totale può essere esposto con o senza ritenuta e con o senza bollo addebitato */
  const lordo = inv.imponibile + inv.imposta;
  const bollo = (inv.bollo && inv.bollo.importo) || 0,
    arr = inv.arrotondamento || 0;
  inv.quadra =
    inv.totale == null
      ? null
      : [lordo, lordo - inv.ritenutaTot, lordo + bollo, lordo - inv.ritenutaTot + bollo].some(
          v => Math.abs(v - inv.totale) < 0.02 || Math.abs(v + arr - inv.totale) < 0.02,
        );
  inv.codiciIva = codiciIva(inv);
  inv.metodo = metodoPagamento(inv);
  inv.id = 'f' + Math.random().toString(36).slice(2, 10);
}

/* il metodo di pagamento dichiarato (ModalitaPagamento di ogni rata): codici, nomi, famiglia, importo in contanti.
     Nella fattura è facoltativo: senza DatiPagamento il metodo resta «non indicato», mai indovinato. */
export function metodoPagamento(inv) {
  const dett = (inv.pagamenti || []).reduce((a, p) => a.concat(p.dettagli || []), []);
  const codici = [],
    imp = {};
  dett.forEach(d => {
    const k = String(d.modalita || '')
      .trim()
      .toUpperCase();
    if (!k) return;
    if (!codici.includes(k)) codici.push(k);
    imp[k] = (imp[k] || 0) + (typeof d.importo === 'number' && isFinite(d.importo) ? d.importo : 0);
  });
  if (!codici.length) return { codici: [], nome: '', famiglia: 'nd', famiglie: [], contanti: 0, oltreSoglia: false, rate: dett.length };
  const famiglie = codici.map(k => PAG_FAM[k] || 'altro').filter((f, i, a) => a.indexOf(f) === i);
  /* contanti veri e propri (MP01; MP04 è il versamento alla tesoreria di un ente pubblico): l'importo delle rate, o il totale se le rate non lo dicono */
  let contanti = codici.includes('MP01') ? imp.MP01 : 0;
  if (codici.includes('MP01') && !contanti && codici.length === 1) contanti = Math.abs(inv.totale || 0);
  return {
    codici,
    nome: codici.map(k => T_PAG[k] || k).join(' + '),
    famiglia: famiglie.length === 1 ? famiglie[0] : 'misto',
    famiglie,
    contanti: Math.round(contanti * 100) / 100,
    oltreSoglia: contanti >= SOGLIA_CONTANTI,
    rate: dett.length,
  };
}

/* l'etichetta del metodo (HTML, per gli elenchi a schermo): icona della famiglia e nome breve; i contanti in evidenza,
     in rosso da 5.000 euro in su. Il titolo dice il codice e il nome completo. */
const PAG_ICO = {
  contanti: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/>',
  carta: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6.5 15h4"/>',
  bonifico: '<path d="M3 10 12 4.5 21 10"/><path d="M5.5 10v7.5M10 10v7.5M14 10v7.5M18.5 10v7.5M3 20h18"/>',
  assegno: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 14.5c1.4-2 2.4.8 3.8-1s2 .9 3.2-.2M15 10h3.5"/>',
  addebito:
    '<path d="M17 3l3.5 3.5L17 10"/><path d="M3.5 11.5v-1A4 4 0 0 1 7.5 6.5h13"/><path d="M7 21l-3.5-3.5L7 14"/><path d="M20.5 12.5v1a4 4 0 0 1-4 4h-13"/>',
  bollettino: '<path d="M5.5 3h13v18l-2.6-1.7-2.2 1.7-1.7-1.7-1.7 1.7-2.2-1.7L5.5 21z"/><path d="M9 8h6M9 12h6"/>',
  altro: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12h7"/>',
  misto: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
};

const PAG_BREVE = {
  MP08: 'Carta',
  MP04: 'Contanti (tesoreria)',
  MP15: 'Giroconto',
  MP14: 'Quietanza erario',
  MP22: 'Trattenuta',
  MP19: 'SEPA Direct Debit',
  MP20: 'SDD CORE',
  MP21: 'SDD B2B',
  MP16: 'Domiciliazione bancaria',
  MP17: 'Domiciliazione postale',
  MP18: 'Bollettino postale',
};

const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function metodoBreve(m) {
  if (!m || !m.codici || !m.codici.length) return 'Non indicato';
  return m.codici.length === 1 ? PAG_BREVE[m.codici[0]] || T_PAG[m.codici[0]] || m.codici[0] : m.codici.map(k => PAG_BREVE[k] || T_PAG[k] || k).join(' + ');
}

export function metodoTitolo(m) {
  if (!m || !m.codici || !m.codici.length) return 'Metodo di pagamento non indicato nella fattura';
  let t = 'Metodo di pagamento: ' + m.codici.map(k => k + ' ' + (T_PAG[k] || '')).join(', ');
  if (m.oltreSoglia)
    t +=
      ' \u2014 contanti per ' +
      eur(m.contanti) +
      ' euro: da 5.000 euro in su il contante non \u00e8 ammesso fra soggetti diversi (d.lgs. 231/2007). Da verificare.';
  return t;
}

/* o.famiglia + o.label: l'etichetta di una famiglia intera (riepiloghi); o.soglia: in rosso */
export function pagChip(m, o) {
  o = o || {};
  const f = o.famiglia || (m && m.codici && m.codici.length ? m.famiglia : 'nd'),
    soglia = o.famiglia ? !!o.soglia : !!(m && m.oltreSoglia);
  const svg = PAG_ICO[f]
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      PAG_ICO[f] +
      '</svg>'
    : '';
  const label = o.label || (f === 'nd' ? '\u2014' : metodoBreve(m)),
    title = o.famiglia ? '' : ' title="' + escH(metodoTitolo(m)) + '"';
  return (
    '<span class="pag-chip f-' +
    f +
    (soglia ? ' soglia' : '') +
    '"' +
    title +
    '>' +
    svg +
    escH(label) +
    (soglia ? '<b aria-label="oltre la soglia del contante">!</b>' : '') +
    '</span>'
  );
}
