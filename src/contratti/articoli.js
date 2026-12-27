import { KP, R, TIPI, fem, ibanFmt, isAbit, isLoc, pron } from '../contratti.js';
import { RATE, annuoDi, dataEstesa, eur, fineDurata, importo, lettere, mesiDurata, num, parseIso } from './numeri-date.js';
/* Contratti: il testo degli articoli (dati mancanti, terreni, articoli per tipo, comodato, clausole, articoli finali, diciture al femminile) */
/* ---------- testo ----------
     I dati mancanti diventano segnaposto ⟦etichetta⟧: evidenziati nell'anteprima, spazi da compilare a mano nella
     bozza stampata. **testo** = grassetto. Ogni articolo: { key, title, paras, onerous (approvazione specifica
     artt. 1341–1342 c.c.), fixed (non si può togliere) }. */
// il segnaposto porta con sé il campo da compilare (⟦etichetta§percorso⟧): un clic nell'anteprima ci porta
export const PH = (l, k) => `⟦${l}${k ? '§' + k : ''}⟧`;

export const val = (v, l, k) => {
  const x = String(v ?? '').trim();
  return x || PH(l, k);
};

const pk = (p, f) => {
  const b = KP.get(p);
  return b ? `${b}.${f}` : '';
};

const prov = p => (p ? ` (${String(p).trim().toUpperCase()})` : '');

export function chi(p) {
  if (p.tipo === 'pg') {
    const piva = p.piva.trim() && p.piva.replace(/\s/g, '') !== p.cf.replace(/\s/g, '') ? ` e partita IVA ${p.piva.trim()}` : '';
    return `**${val(p.den, 'denominazione', pk(p, 'den'))}**, con sede in ${val(p.comune, 'comune della sede', pk(p, 'comune'))}${prov(p.prov)}, ${val(p.indirizzo, 'indirizzo della sede', pk(p, 'indirizzo'))}${p.cap ? `, CAP ${p.cap}` : ''}, codice fiscale ${val(p.cf.toUpperCase(), 'codice fiscale', pk(p, 'cf'))}${piva}, in persona del ${p.lrRuolo.trim() || 'legale rappresentante'} ${val(p.lr, 'nome del legale rappresentante', pk(p, 'lr'))}${p.lrCf.trim() ? `, codice fiscale ${p.lrCf.trim().toUpperCase()}` : ''}`;
  }
  const f = p.sesso === 'F',
    m = p.sesso === 'M';
  return `${f ? 'la sig.ra' : m ? 'il sig.' : 'il/la sig./sig.ra'} **${val(p.nome, 'nome', pk(p, 'nome'))} ${val(p.cognome, 'cognome', pk(p, 'cognome'))}**, ${f ? 'nata' : m ? 'nato' : 'nato/a'} a ${val(p.luogoN, 'luogo di nascita', pk(p, 'luogoN'))}${prov(p.provN)} il ${p.dataN ? dataEstesa(p.dataN) : PH('data di nascita', pk(p, 'dataN'))}, codice fiscale ${val(p.cf.toUpperCase(), 'codice fiscale', pk(p, 'cf'))}, residente in ${val(p.comune, 'comune di residenza', pk(p, 'comune'))}${prov(p.prov)}, ${val(p.indirizzo, 'indirizzo', pk(p, 'indirizzo'))}${p.cap ? `, CAP ${p.cap}` : ''}`;
}

export const nomeBreve = p =>
  p.tipo === 'pg'
    ? p.den.trim() || PH('denominazione', pk(p, 'den'))
    : `${p.nome.trim() || PH('nome', pk(p, 'nome'))} ${p.cognome.trim() || PH('cognome', pk(p, 'cognome'))}`;

const elenco = a => (a.length <= 1 ? a[0] || '' : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]);

function immobile(st, comp = true) {
  const I = st.imm,
    pos = [I.scala.trim() && `scala ${I.scala.trim()}`, I.piano.trim() && `piano ${I.piano.trim()}`, I.interno.trim() && `interno ${I.interno.trim()}`]
      .filter(Boolean)
      .join(', ');
  const arr = ['commerciale', 'box', 'fondo'].includes(st.tipo)
    ? ''
    : I.arredo === 'si'
      ? ', arredata come da inventario allegato'
      : I.arredo === 'parz'
        ? ', parzialmente arredata come da inventario allegato'
        : ', non arredata';
  return `l’unità immobiliare sita in ${val(I.comune, 'Comune', 'imm.comune')}${prov(I.prov)}, ${val(I.indirizzo, 'indirizzo e numero civico', 'imm.indirizzo')}${pos ? `, ${pos}` : ''}${comp ? `, composta da ${val(I.descr, 'descrizione: vani e accessori', 'imm.descr')}` : ''}${num(I.mq) > 0 ? `, della superficie di circa ${String(I.mq).trim()} m²` : ''}${arr}`;
}

const catasto = (c, b = 'imm.cat') =>
  `foglio ${val(c.foglio, 'foglio', b + '.foglio')}, particella ${val(c.part, 'particella', b + '.part')}${c.sub.trim() ? `, subalterno ${c.sub.trim()}` : ''}, categoria ${val(c.categoria.toUpperCase(), 'categoria', b + '.categoria')}${c.classe.trim() ? `, classe ${c.classe.trim()}` : ''}${num(c.rendita) > 0 ? `, rendita catastale euro ${eur(num(c.rendita))}` : ''}`;

function pertinenze(st) {
  const P = st.imm.pert.filter(x => x.tipo || x.descr);
  if (!P.length) return '';
  return P.map(x => {
    const i = st.imm.pert.indexOf(x);
    return `${x.tipo || 'pertinenza'}${x.descr.trim() ? ` (${x.descr.trim()})` : ''}${x.foglio.trim() || x.part.trim() ? `, identificata al Catasto Fabbricati al foglio ${val(x.foglio, 'foglio', `imm.pert.${i}.foglio`)}, particella ${val(x.part, 'particella', `imm.pert.${i}.part`)}${x.sub.trim() ? `, subalterno ${x.sub.trim()}` : ''}${x.categoria.trim() ? `, categoria ${x.categoria.trim().toUpperCase()}` : ''}${num(x.rendita) > 0 ? `, rendita euro ${eur(num(x.rendita))}` : ''}` : ''}`;
  }).join('; ');
}

// terreni del fondo rustico (Catasto Terreni): foglio, particella, superficie, qualità, redditi
// ettari: la virgola è sempre il separatore dei decimali («1,5000» è un ettaro e mezzo); con il solo punto, il punto
export const haNum = v => {
  const t = String(v ?? '').replace(/\s/g, '');
  if (!t) return NaN;
  return +(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
};

const ha = v => {
  const n = haNum(v);
  return isFinite(n) && n > 0 ? n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : '';
};

function terreni(st) {
  const T = st.fondo.terreni;
  if (!T.length) return PH('terreni: foglio, particella e superficie', 'fondo.terreni');
  const one = (x, i) =>
    `foglio ${val(x.foglio, 'foglio', `fondo.terreni.${i}.foglio`)}, particella ${val(x.part, 'particella', `fondo.terreni.${i}.part`)}${ha(x.sup) ? `, superficie ettari ${ha(x.sup)}` : ''}${String(x.qualita || '').trim() ? `, qualità ${String(x.qualita).trim()}` : ''}${num(x.rd) > 0 ? `, reddito dominicale euro ${eur(num(x.rd))}` : ''}${num(x.ra) > 0 ? `, reddito agrario euro ${eur(num(x.ra))}` : ''}`;
  const tot = T.reduce((a, x) => a + (haNum(x.sup) > 0 ? haNum(x.sup) : 0), 0);
  return T.map((x, i) => one(x, i)).join('; ') + (T.length > 1 && tot > 0 ? `; per una superficie complessiva di ettari ${ha(tot)}` : '');
}

const ARTICOLO = (key, title, paras, o = {}) => ({ key, title, paras: paras.filter(Boolean), ...o });

// «un mese», «una mensilità», «tre mesi»
const qta = (n, sing, plur, fem = false) => (n === 1 ? `${fem ? 'una' : 'un'} ${sing}` : `${lettere(n)} ${plur}`);

export function articoli(st) {
  const T = TIPI[st.tipo],
    r = R(st),
    A = r.A,
    B = r.B,
    out = [];
  const loc = isLoc(st),
    abit = isAbit(st),
    comm = st.tipo === 'commerciale';
  const mesi = mesiDurata(st),
    ini = st.dur.inizio,
    fine = mesi ? fineDurata(ini, mesi) : st.dur.fine;
  const dIni = ini ? dataEstesa(ini) : PH('data di inizio', 'dur.inizio'),
    dFine = fine && parseIso(ini) ? dataEstesa(fine) : PH('data di fine', 'dur.inizio');
  const annuo = annuoDi(st) > 0 ? annuoDi(st) : NaN,
    can = annuo / 12;
  const canTxt = v => (isFinite(v) && v > 0 ? importo(v) : `euro ${PH('importo', 'can.mensile')}`);
  const multiB = st.B.length > 1,
    D = st.der || {};
  const luiA = pron(st.A),
    luiB = pron(st.B);

  /* oggetto */
  const fondo = st.tipo === 'fondo',
    box = st.tipo === 'box',
    fores = st.tipo === 'foresteria';
  const ogg = fondo
    ? [
        `Il ${A} concede in affitto all’${B}, che accetta, i terreni agricoli siti nel Comune di ${val(st.imm.comune, 'Comune', 'imm.comune')}${prov(st.imm.prov)}${st.imm.indirizzo.trim() ? `, località ${st.imm.indirizzo.trim()}` : ''}, ` +
          `nello stato di fatto e di diritto in cui si trovano, censiti al Catasto Terreni del medesimo Comune come segue: ${terreni(st)}.`,
        `I terreni sono concessi a corpo e non a misura, con le relative servitù attive e passive.`,
      ]
    : [
        `Il ${A} concede ${loc ? 'in locazione' : 'in comodato d’uso gratuito'} al ${B}, che accetta, ${immobile(st)}.`,
        `L’unità immobiliare è identificata al Catasto Fabbricati del Comune di ${val(st.imm.comune, 'Comune', 'imm.comune')}${st.imm.cat.sez.trim() ? `, sezione ${st.imm.cat.sez.trim()}` : ''}, al ${catasto(st.imm.cat)}.`,
      ];
  if (box)
    ogg.push(`Le parti comuni dell’edificio e gli spazi di manovra non sono oggetto della locazione: il ${B} ne usa soltanto per accedere all’autorimessa.`);
  const pz = pertinenze(st);
  if (pz) ogg.push(`Sono comprese ${loc ? 'nella locazione' : 'nel comodato'} le seguenti pertinenze: ${pz}.`);
  if (comm)
    ogg.push(
      `L’unità immobiliare è locata per l’esercizio della seguente attività: ${val(st.comm.attivita, 'attività', 'comm.attivita')}. Il ${B} ` +
        `dichiara che l’attività ${st.comm.pubblico ? 'comporta' : 'non comporta'} contatti diretti con il pubblico degli utenti e dei consumatori.`,
    );
  out.push(ARTICOLO('oggetto', 'Oggetto', ogg, { fixed: true }));

  if (st.tipo === 'comodato') return out.concat(comodato(st, r, dIni, dFine));

  /* durata */
  const dur = [];
  if (st.tipo === 'libero') {
    dur.push(
      `Il contratto è stipulato per la durata di ${qta(mesi / 12, 'anno', 'anni')}, dal ${dIni} al ${dFine}. Alla prima ` +
        `scadenza il contratto è rinnovato di diritto per un periodo di quattro anni, fatta salva la facoltà di disdetta del ${A} ` +
        `che intenda adibire l’immobile agli usi o effettuare su di esso le opere di cui all’art. 3 della legge n. 431/1998, ` +
        `ovvero vendere l’immobile alle condizioni e con le modalità previste dal medesimo articolo; la disdetta, che deve ` +
        `indicare il motivo, va comunicata al ${B} con lettera raccomandata almeno sei mesi prima della scadenza.`,
    );
    dur.push(
      `Alla scadenza del periodo di rinnovo ciascuna parte ha diritto di attivare la procedura per il rinnovo a nuove ` +
        `condizioni o per la rinuncia al rinnovo, comunicando la propria intenzione all’altra con lettera raccomandata almeno sei ` +
        `mesi prima della scadenza. La parte interpellata deve rispondere con lettera raccomandata entro sessanta giorni dal ` +
        `ricevimento; in mancanza di risposta o di accordo il contratto si intende scaduto alla data di cessazione della ` +
        `locazione. In mancanza della comunicazione il contratto è rinnovato tacitamente alle medesime condizioni (art. 2, comma ` +
        `1, legge n. 431/1998).`,
    );
  } else if (st.tipo === 'concordato') {
    dur.push(
      `Il contratto è stipulato per la durata di ${qta(mesi / 12, 'anno', 'anni')}, dal ${dIni} al ${dFine}. Alla prima ` +
        `scadenza, ove le parti non concordino sul rinnovo, il contratto è prorogato di diritto per due anni, fatta salva la ` +
        `facoltà di disdetta del ${A} che intenda adibire l’immobile agli usi o effettuare su di esso le opere di cui all’art. 3 ` +
        `della legge n. 431/1998, ovvero vendere l’immobile alle condizioni e con le modalità ivi previste; la disdetta va ` +
        `comunicata con lettera raccomandata almeno sei mesi prima della scadenza.`,
    );
    dur.push(
      `Alla scadenza del periodo di proroga biennale ciascuna parte ha diritto di attivare la procedura per il rinnovo a ` +
        `nuove condizioni o per la rinuncia al rinnovo, comunicando la propria intenzione con lettera raccomandata da inviare ` +
        `all’altra parte almeno sei mesi prima della scadenza. In mancanza della comunicazione il contratto è rinnovato ` +
        `tacitamente alle medesime condizioni (art. 2, comma 5, legge n. 431/1998).`,
    );
  } else if (st.tipo === 'transitorio') {
    dur.push(
      `Il contratto è stipulato per la durata di ${qta(mesi, 'mese', 'mesi')}, dal ${dIni} al ${dFine}, data in cui ` +
        `cessa senza bisogno di disdetta e il ${B} rilascia l’immobile libero da persone e cose.`,
    );
    const del = st.trans.chi === 'locatore' ? `del ${A}` : `del ${B}`;
    dur.push(
      `Le parti concordano che la presente locazione ha natura transitoria per la seguente esigenza ${del}: ${val(st.trans.esigenza, 'esigenza transitoria', 'trans.esigenza')}. ` +
        `L’esigenza è provata dalla seguente documentazione, allegata al contratto: ${val(st.trans.doc, 'documento', 'trans.doc')}.`,
    );
    if (st.trans.chi === 'locatore')
      dur.push(
        `Il ${A} ha l’onere di confermare il verificarsi dell’esigenza transitoria con lettera raccomandata da inviare al ${B} ` +
          `prima della scadenza. In mancanza della conferma, o se l’esigenza viene meno, il contratto è ricondotto alla durata ` +
          `prevista dall’art. 2, comma 1, della legge n. 431/1998.`,
      );
    else
      dur.push(
        `Se l’esigenza transitoria del ${B} viene meno o non è provata, il contratto è ricondotto alla durata prevista dall’art. 2, comma 1, della legge n. 431/1998.`,
      );
  } else if (st.tipo === 'studenti') {
    dur.push(
      `Il contratto è stipulato per la durata di ${qta(mesi, 'mese', 'mesi')}, dal ${dIni} al ${dFine}. Alla scadenza il ` +
        `contratto si rinnova automaticamente per uguale periodo, salvo disdetta del ${B} da comunicarsi al ${A} con lettera ` +
        `raccomandata almeno un mese e non oltre tre mesi prima della scadenza.`,
    );
    dur.push(
      `Il contratto è stipulato in considerazione della condizione di studente universitario del ${B}, iscritto al corso di ${val(st.stud.corso, 'corso di studi', 'stud.corso')} presso ${val(st.stud.universita, 'università', 'stud.universita')}, ` +
        `con sede in un comune diverso da quello di residenza.`,
    );
  } else if (box) {
    const g = Math.max(1, +st.box.disdetta || 30);
    dur.push(
      `La locazione ha la durata di ${qta(mesi / 12, 'anno', 'anni')}, dal ${dIni} al ${dFine}. Alla scadenza il ` +
        `contratto si rinnova tacitamente di anno in anno alle stesse condizioni, se nessuna delle parti comunica all’altra ` +
        `disdetta con lettera raccomandata o posta elettronica certificata almeno ${lettere(g)} giorni prima della scadenza.`,
    );
  } else if (fores) {
    dur.push(
      `La locazione ha la durata di ${qta(mesi / 12, 'anno', 'anni')}, dal ${dIni} al ${dFine}, e si rinnova tacitamente ` +
        `per un periodo di uguale durata se nessuna delle parti comunica all’altra disdetta con lettera raccomandata almeno sei ` +
        `mesi prima della scadenza.`,
    );
    dur.push(
      `Le parti danno atto che il ${B} è un’impresa e che l’immobile è destinato a soddisfare esigenze abitative temporanee di ${val(st.fores.destinatari, 'destinatari', 'fores.destinatari')}, ` +
        `e convengono che la locazione è regolata dagli artt. 1571 e seguenti del codice civile e, in quanto compatibili, dalle ` +
        `norme della legge n. 392/1978.`,
    );
  } else if (fondo) {
    if (st.fondo.deroga) {
      dur.push(
        `L’affitto ha la durata di ${qta(mesi / 12, 'anno', 'anni')}, dal ${dIni} al ${dFine}, data in cui cessa senza ` +
          `bisogno di disdetta; l’${B} rilascia i terreni liberi da persone e cose, fatti salvi i frutti pendenti della coltura in corso.`,
      );
      dur.push(
        `Le parti, assistite dalle rispettive organizzazioni professionali agricole maggiormente rappresentative a livello nazionale (${val(st.fondo.org, 'organizzazioni', 'fondo.org')}), ` +
          `i cui rappresentanti sottoscrivono il contratto, stipulano il presente accordo anche in deroga alle norme vigenti in ` +
          `materia di contratti agrari, ai sensi dell’art. 45 della legge n. 203/1982.`,
      );
    } else {
      dur.push(
        `L’affitto ha la durata di ${qta(mesi / 12, 'anno', 'anni')}, dal ${dIni} al ${dFine} (art. 1 legge n. ` +
          `203/1982). In mancanza di disdetta comunicata da una delle parti all’altra con lettera raccomandata con avviso di ` +
          `ricevimento almeno un anno prima della scadenza, il contratto si intende rinnovato per un periodo di uguale durata (art. ` +
          `4 legge n. 203/1982).`,
      );
    }
  } else if (comm) {
    const a = st.dur.alberghiero,
      rin = a ? 'nove anni in nove anni' : 'sei anni in sei anni',
      prea = a ? 'diciotto' : 'dodici';
    dur.push(
      `La locazione ha la durata di ${qta(mesi / 12, 'anno', 'anni')}, dal ${dIni} al ${dFine}, e si rinnova tacitamente di ${rin} ` +
        `se nessuna delle parti comunica all’altra disdetta con lettera raccomandata con avviso di ricevimento almeno ${prea} ` +
        `mesi prima della scadenza (art. 28 legge n. 392/1978).`,
    );
    dur.push(
      `Alla prima scadenza il ${A} può negare la rinnovazione soltanto per i motivi indicati dall’art. 29 della legge n. ` +
        `392/1978, da specificare a pena di nullità nella comunicazione di diniego, con le modalità e nei termini ivi previsti.`,
    );
  }
  out.push(ARTICOLO('durata', 'Durata', dur, { fixed: true }));

  /* recesso del conduttore */
  const rec = [];
  if (st.tipo === 'studenti')
    rec.push(
      `Il ${B} ha facoltà di recedere dal contratto per gravi motivi, anche connessi al corso di studi, previo avviso da recapitarsi al ${A} ` +
        `con lettera raccomandata almeno un mese e non oltre tre mesi prima.`,
    );
  else if (st.tipo === 'transitorio') {
    const m = Math.max(1, Math.min(12, +st.trans.preavviso || 3));
    rec.push(
      `Il ${B} ha facoltà di recedere dal contratto per gravi motivi, previo avviso da recapitarsi al ${A} con lettera raccomandata almeno ${qta(m, 'mese', 'mesi')} prima.`,
    );
  } else if (fondo)
    rec.push(
      `L’${B} può recedere dal contratto con semplice preavviso da comunicare al ${A} con lettera raccomandata con ` +
        `avviso di ricevimento almeno un anno prima della scadenza dell’annata agraria (art. 5, primo comma, legge n. 203/1982).`,
    );
  else if (box)
    rec.push(
      `Il ${B} può recedere in qualsiasi momento dal contratto dandone avviso al ${A} con lettera raccomandata o posta ` +
        `elettronica certificata almeno ${lettere(Math.max(1, +st.box.disdetta || 30))} giorni prima.`,
    );
  else if (comm || fores)
    rec.push(
      `Il ${B} può recedere in qualsiasi momento dal contratto qualora ricorrano gravi motivi, dandone avviso al ${A} ` +
        `con lettera raccomandata almeno sei mesi prima della data in cui il recesso deve avere esecuzione (art. 27, ultimo ` +
        `comma, legge n. 392/1978).`,
    );
  else
    rec.push(
      `Il ${B} ha facoltà di recedere dal contratto qualora ricorrano gravi motivi, previo avviso da recapitarsi al ${A} ` +
        `con lettera raccomandata almeno sei mesi prima (art. 3, comma 6, legge n. 431/1998).`,
    );
  if (st.cl.recesso.on && !['studenti', 'box', 'fondo'].includes(st.tipo)) {
    const m = Math.max(comm && !D.recesso ? 6 : 1, +st.cl.recesso.mesi || 3);
    rec.push(
      `È inoltre facoltà del ${B} recedere in qualsiasi momento dal contratto, anche in assenza di gravi motivi, dandone avviso al ${A} ` +
        `con lettera raccomandata almeno ${qta(m, 'mese', 'mesi')} prima della data del rilascio${comm ? ' (art. 27, comma 7, legge n. 392/1978)' : ''}.`,
    );
  }
  if (multiB)
    rec.push(
      `In caso di recesso di uno solo dei ${r.Bp}, il contratto prosegue con gli altri, che restano obbligati in solido per l’intero canone, salvo diverso accordo scritto con il ${A}.`,
    );
  out.push(ARTICOLO('recesso', (fondo ? 'Recesso dell’' : 'Recesso del ') + B, rec, { onerous: true }));

  /* canone */
  const cn = [];
  const rate = RATE[st.can.periodo] || 12,
    rataV = isFinite(annuo) ? annuo / rate : NaN;
  const rateTxt =
    rate === 1
      ? `in un’unica rata annuale anticipata di ${canTxt(rataV)}, entro il giorno ${Math.max(1, Math.min(31, +st.can.giorno || 5))} del primo mese di ogni annata`
      : `in ${lettere(rate)} rate ${rate === 12 ? 'mensili' : rate === 4 ? 'trimestrali' : 'semestrali'} anticipate di ${canTxt(rataV)} ` +
        `ciascuna, entro il giorno ${Math.max(1, Math.min(31, +st.can.giorno || 5))} ${rate === 12 ? 'di ogni mese' : 'del primo mese di ogni ' + (rate === 4 ? 'trimestre' : 'semestre')}`;
  const giorno = Math.max(1, Math.min(31, +st.can.giorno || 5));
  let base = `Il canone annuo ${fondo ? 'di affitto' : 'di locazione'} è convenuto in ${canTxt(annuo)}`;
  if (st.tipo === 'concordato' || st.tipo === 'studenti' || (st.tipo === 'transitorio' && st.can.accordo.comune.trim()))
    base =
      `Il canone annuo di locazione, determinato dalle parti nei valori minimo e massimo stabiliti${st.can.accordo.zona.trim() ? ` per la zona ${st.can.accordo.zona.trim()}` : ''} ` +
      `dall’Accordo territoriale per il Comune di ${val(st.can.accordo.comune, 'Comune', 'can.accordo.comune')}, è convenuto in ${canTxt(annuo)}`;
  if ((comm || box) && st.can.iva)
    base += `, oltre IVA nella misura di legge, avendo il ${A} optato per l’imponibilità ai sensi dell’art. 10, primo comma, n. 8, del D.P.R. n. 633/1972`;
  const modo =
    st.can.modo === 'bonifico'
      ? `mediante bonifico bancario sul conto corrente intestato a ${val(st.can.intestatario, 'intestatario del conto', 'can.intestatario')}, IBAN ${val(ibanFmt(st.can.iban), 'IBAN', 'can.iban')}`
      : `con la seguente modalità tracciabile: ${val(st.can.altro, 'modalità di pagamento', 'can.altro')}`;
  cn.push(`${base}, che ${fondo ? 'l’' : 'il '}${B} si obbliga a corrispondere ${rateTxt}, ${modo}.`);
  if (abit) cn.push('Il pagamento avviene in forme che escludono l’uso del contante e ne assicurano la tracciabilità (art. 1, comma 50, legge n. 147/2013).');
  cn.push(
    `Il mancato pagamento, in tutto o in parte, del canone decorsi venti giorni dalla scadenza, ovvero il mancato ` +
      `pagamento degli oneri accessori quando l’importo non pagato superi quello di due mensilità del canone, costituisce ` +
      `motivo di risoluzione del contratto ai sensi dell’art. 1455 del codice civile${abit ? ', come previsto dall’art. 5 della legge n. 392/1978, fatto salvo quanto previsto dall’art. 55 della medesima legge' : ''}.`,
  );
  if (fondo)
    cn.splice(
      cn.length - 1,
      1,
      `Il mancato pagamento del canone per almeno una annualità costituisce grave inadempimento ai sensi dell’art. 5, ` +
        `secondo comma, della legge n. 203/1982, previa contestazione con le modalità ivi previste.`,
    );
  if (comm || box || fores)
    cn.splice(
      cn.length - 1,
      1,
      `Il pagamento del canone non può essere sospeso né ritardato da pretese o eccezioni del ${B}, quale ne sia il ` +
        `titolo. Il mancato pagamento di una rata del canone decorsi venti giorni dalla scadenza costituisce grave inadempimento ` +
        `ai sensi dell’art. 1455 del codice civile.`,
    );
  out.push(ARTICOLO('canone', 'Canone e pagamento', cn, { fixed: true, onerous: true }));

  /* aggiornamento o cedolare secca */
  if (st.can.cedolare && abit) {
    out.push(
      ARTICOLO('aggiornamento', 'Cedolare secca', [
        `Il ${A} comunica al ${B} che intende optare per il regime della cedolare secca previsto dall’art. 3 del D.Lgs. ` +
          `n. 23/2011 e che, per tutta la durata dell’opzione, rinuncia a chiedere l’aggiornamento del canone a qualsiasi titolo, ` +
          `compreso l’aggiornamento ISTAT. Per la durata dell’opzione non sono dovute l’imposta di registro e l’imposta di bollo sul contratto.`,
      ]),
    );
  } else {
    const pct = Math.max(0, Math.min(100, comm || fores ? (D.istat ? +st.can.istat || 0 : Math.min(75, +st.can.istat || 0)) : +st.can.istat || 0));
    if (pct > 0 && (mesi > 12 || box))
      out.push(
        ARTICOLO('aggiornamento', 'Aggiornamento del canone', [
          `Il canone è aggiornato ogni anno, su richiesta del ${A} da comunicare con lettera raccomandata, nella misura del ${pct}% ` +
            `della variazione, accertata dall’ISTAT, dell’indice dei prezzi al consumo per le famiglie di operai e impiegati (FOI) ` +
            `verificatasi nell’anno precedente${comm || fores ? ' (art. 32 legge n. 392/1978)' : ''}. L’aggiornamento decorre dal ` +
            `mese successivo a quello della richiesta.`,
        ]),
      );
  }

  /* deposito cauzionale e garanzie */
  const dm = Math.max(0, Math.min(D.deposito ? 12 : 3, Math.round(+st.dep.mesi || 0))),
    dep = [];
  if (dm > 0)
    dep.push(
      `A garanzia delle obbligazioni assunte, il ${B} versa al ${A}, che con la sottoscrizione del contratto ne rilascia ` +
        `quietanza, la somma di ${canTxt(isFinite(can) ? can * dm : NaN)}, pari a ${qta(dm, 'mensilità', 'mensilità', true)} del ` +
        `canone, non imputabile in conto canoni e produttiva di interessi legali, che sono corrisposti al ${B} al termine di ` +
        `ogni anno di locazione (art. 11 legge n. 392/1978). Il deposito è restituito al termine della locazione, previa verifica ` +
        `dello stato dell’unità immobiliare e dell’adempimento di tutte le obbligazioni contrattuali.`,
    );
  if (st.gar.on)
    dep.push(
      `Interviene al presente contratto ${chi(st.gar.p)}, che si costituisce ${fem([st.gar.p]) ? 'fideiussora' : 'fideiussore'} del ${B} ` +
        `e garantisce in solido con ${luiB} l’adempimento di tutte le obbligazioni derivanti dal contratto, fino all’importo massimo di ${canTxt(num(st.gar.max))} ` +
        `(art. 1938 c.c.), rinunciando al beneficio della preventiva escussione del debitore principale (art. 1944, secondo ` +
        `comma, c.c.) e al termine previsto dall’art. 1957 c.c.`,
    );
  if (dep.length) out.push(ARTICOLO('deposito', dm > 0 ? 'Deposito cauzionale' + (st.gar.on ? ' e garanzia' : '') : 'Garanzia', dep, { onerous: st.gar.on }));

  /* oneri accessori e utenze */
  const on = [];
  if (fondo)
    on.push(
      `Le imposte e i contributi gravanti sui terreni sono ripartiti tra le parti secondo la legge; i contributi dei ` +
        `consorzi di bonifica e di irrigazione per la parte relativa all’esercizio e alla manutenzione delle opere sono a carico dell’${B}, ` +
        `salvo diverso accordo scritto.`,
    );
  else if (box)
    on.push(
      `Sono a carico del ${B} gli oneri accessori relativi all’uso dell’autorimessa (illuminazione e pulizia delle parti ` +
        `comuni di accesso, manutenzione ordinaria del cancello o della porta automatica), nella misura indicata dal ${A} sulla ` +
        `base del rendiconto condominiale.`,
    );
  else if (st.spese.oneri === 'inclusi')
    on.push(`Il canone comprende gli oneri accessori relativi ai servizi comuni dell’edificio; nulla è dovuto dal ${B} a tale titolo oltre al canone.`);
  else {
    on.push(
      `Sono interamente a carico del ${B} le spese relative al servizio di pulizia, al funzionamento e all’ordinaria ` +
        `manutenzione dell’ascensore, alla fornitura dell’acqua, dell’energia elettrica, del riscaldamento e del condizionamento ` +
        `dell’aria, allo spurgo dei pozzi neri e delle latrine e alla fornitura degli altri servizi comuni; le spese per il ` +
        `servizio di portineria sono a carico del ${B} nella misura del novanta per cento (art. 9 legge n. 392/1978).`,
    );
    if (st.spese.oneri === 'acconto')
      on.push(
        `Il ${B} versa, insieme a ogni rata del canone, un acconto sugli oneri accessori di ${canTxt(num(st.spese.acconto) * (rate === 12 ? 1 : 3))}${rate === 12 ? ' al mese' : ' a trimestre'}; ` +
          `il conguaglio è effettuato ogni anno sulla base del rendiconto.`,
      );
    on.push(
      `Il pagamento degli oneri accessori deve avvenire entro due mesi dalla richiesta. Prima di effettuarlo il ${B} ha ` +
        `diritto di ottenere l’indicazione specifica delle spese, con la menzione dei criteri di ripartizione, e di prendere ` +
        `visione dei documenti giustificativi.`,
    );
  }
  if (!fondo && !box)
    on.push(
      st.spese.utenze === 'locatore'
        ? `Le utenze restano intestate al ${A}; il ${B} ne rimborsa il costo secondo i consumi, entro trenta giorni dalla presentazione delle relative fatture.`
        : `Le utenze (energia elettrica, gas, acqua se con contatore individuale, telefonia e connessione) sono a carico del ${B}, che provvede a intestarsi i relativi contratti di fornitura.`,
    );
  out.push(ARTICOLO('oneri', fondo ? 'Imposte e contributi' : box ? 'Oneri accessori' : 'Oneri accessori e utenze', on));

  /* spese di registrazione e bollo */
  const reg = [];
  if (fondo)
    reg.push(
      `Il ${A} provvede alla registrazione del contratto nel termine di trenta giorni dalla sottoscrizione, salva la ` +
        `facoltà di registrazione cumulativa prevista dall’art. 17, terzo comma, del D.P.R. n. 131/1986; l’imposta di registro, ` +
        `pari allo 0,50% dei canoni dovuti per l’intera durata, e l’imposta di bollo sono a carico delle parti in uguale misura.`,
    );
  else if (st.can.cedolare && abit)
    reg.push(
      `Il ${A} provvede alla registrazione del contratto nel termine di trenta giorni, optando per la cedolare secca, e ` +
        `ne dà documentata comunicazione al ${B} e all’amministratore del condominio entro i successivi sessanta giorni (art. ` +
        `13, comma 1, legge n. 431/1998).`,
    );
  else {
    reg.push(
      st.cl.regLoc.on
        ? `Le spese di bollo e l’imposta di registro per il contratto e per i rinnovi sono interamente a carico del ${A}.`
        : `Le spese di bollo per il contratto e per le quietanze sono a carico del ${B}; l’imposta di registro è a carico del ${A} e del ${B} in parti uguali (art. 8 legge n. 392/1978).`,
    );
    reg.push(
      abit
        ? `Il ${A} provvede alla registrazione del contratto nel termine di trenta giorni e ne dà documentata comunicazione al ${B} ` +
            `e all’amministratore del condominio entro i successivi sessanta giorni (art. 13, comma 1, legge n. 431/1998).`
        : `Il ${A} provvede alla registrazione del contratto nel termine di trenta giorni dalla sottoscrizione.`,
    );
  }
  out.push(ARTICOLO('registro', 'Spese di bollo e di registrazione', reg));

  /* uso, sublocazione, cessione */
  const uso = [];
  if (abit) {
    uso.push(
      `L’immobile è destinato esclusivamente ad abitazione del ${B}${st.imm.conviventi.trim() ? ` e delle seguenti persone con ${luiB} conviventi: ${st.imm.conviventi.trim()}` : ` e delle persone con ${luiB} stabilmente conviventi`}. ` +
        `È vietato mutare la destinazione d’uso.`,
    );
    uso.push(
      st.cl.subParz.on
        ? `È vietato al ${B} sublocare, in tutto o in parte, l’immobile, cederne il godimento anche gratuito a terzi e cedere il contratto senza il consenso scritto del ${A}.`
        : `Il ${B} non può sublocare totalmente l’immobile né cedere ad altri il contratto senza il consenso scritto del ${A}. ` +
            `La sublocazione parziale è consentita previa comunicazione al ${A} con lettera raccomandata che indichi la persona del ` +
            `subconduttore, la durata del contratto e i vani sublocati (art. 2 legge n. 392/1978).`,
    );
  } else if (box) {
    uso.push(
      `L’autorimessa è destinata esclusivamente a ${val(st.box.uso, 'uso', 'box.uso')}${st.box.targa.trim() ? ` (veicolo targato ${st.box.targa.trim().toUpperCase()})` : ''}. ` +
        `La destinazione costituisce condizione essenziale del contratto: il suo mutamento ne comporta la risoluzione.`,
    );
    uso.push(
      `Sono vietati: sostare con il veicolo negli spazi di manovra e nelle parti comuni; lavare o riparare il veicolo ` +
        `nell’autorimessa o nelle parti comuni; introdurre o tenere sostanze infiammabili, esplosive, maleodoranti o nocive, ` +
        `oltre al carburante contenuto nel serbatoio; duplicare o cedere a terzi chiavi, telecomandi o tessere di accesso; ` +
        `consentire l’accesso alle parti comuni a persone estranee.`,
    );
    uso.push(
      `Le chiavi, i telecomandi e le tessere di accesso sono forniti dal ${A}; le copie aggiuntive sono a carico del ${B}. Il ${B} ` +
        `non può sublocare l’autorimessa né cederne il godimento, anche gratuito, a terzi, né cedere il contratto senza il ` +
        `consenso scritto del ${A}.`,
    );
  } else if (fores) {
    uso.push(
      `L’immobile è destinato esclusivamente all’uso foresteria, cioè ad abitazione temporanea di ${val(st.fores.destinatari, 'destinatari', 'fores.destinatari')} del ${B}, ` +
        `con esclusione di ogni altro uso. È vietato mutare la destinazione senza il consenso scritto del ${A}.`,
    );
    uso.push(
      `Il ${B} comunica al ${A}, su richiesta, i nominativi delle persone che occupano l’immobile, risponde del loro ` +
        `comportamento e dei danni da esse causati e provvede alle comunicazioni all’autorità di pubblica sicurezza previste ` +
        `dalla legge. È vietato sublocare l’immobile o cedere il contratto senza il consenso scritto del ${A}.`,
    );
  } else if (fondo) {
    uso.push(
      `L’${B} si impegna a coltivare i terreni secondo le regole della buona tecnica agraria e a conservarne la ` +
        `destinazione agricola${st.fondo.coltura.trim() ? `, con il seguente indirizzo colturale: ${st.fondo.coltura.trim()}` : ''}, ` +
        `con la diligenza del buon coltivatore.`,
    );
    uso.push(
      `È vietato il subaffitto e la sublocazione, totale o parziale, dei terreni, a pena di risoluzione del contratto ` +
        `(art. 21 legge n. 203/1982). I miglioramenti, le addizioni e le trasformazioni sono regolati dagli artt. 16 e 17 della legge n. 203/1982.`,
    );
    if (st.fondo.coltivatore)
      uso.push(
        `L’${B} dichiara di essere coltivatore diretto o imprenditore agricolo professionale: in caso di trasferimento a ` +
          `titolo oneroso dei terreni gli spetta il diritto di prelazione nei limiti e con le modalità previsti dall’art. 8 della ` +
          `legge n. 590/1965 e dall’art. 7 della legge n. 817/1971.`,
      );
  } else if (comm) {
    uso.push(
      `È vietato mutare l’attività indicata all’art. 1 senza il consenso scritto del ${A}. Il ${B} provvede a sua cura e ` +
        `spese alle licenze, autorizzazioni e comunicazioni amministrative necessarie all’esercizio dell’attività. Il ${A} ` +
        `dichiara che l’immobile ha una destinazione d’uso compatibile con l’attività indicata.`,
    );
    uso.push(
      `Il ${B} può sublocare l’immobile o cedere il contratto anche senza il consenso del ${A}, purché venga insieme ` +
        `ceduta o locata l’azienda, dandone comunicazione al ${A} con lettera raccomandata con avviso di ricevimento; il ${A} ` +
        `può opporsi, per gravi motivi, entro trenta giorni dal ricevimento della comunicazione (art. 36 legge n. 392/1978). Ogni ` +
        `altra sublocazione o cessione richiede il consenso scritto del ${A}.`,
    );
  }
  out.push(ARTICOLO('uso', fondo ? 'Coltivazione, subaffitto e miglioramenti' : 'Uso, sublocazione e cessione', uso, { fixed: true, onerous: true }));

  /* avviamento e prelazione (uso diverso con pubblico) */
  if (comm && st.comm.pubblico)
    out.push(
      ARTICOLO('avviamento', 'Indennità di avviamento e prelazione', [
        `In caso di cessazione del rapporto non dovuta a risoluzione per inadempimento, disdetta o recesso del ${B}, o ` +
          `alle altre ipotesi escluse dalla legge, spetta al ${B} l’indennità per la perdita dell’avviamento pari a ${st.dur.alberghiero ? 'ventuno' : 'diciotto'} ` +
          `mensilità dell’ultimo canone corrisposto, nei termini e con le modalità dell’art. 34 della legge n. 392/1978.`,
        `Spettano al ${B} il diritto di prelazione e di riscatto in caso di trasferimento a titolo oneroso dell’immobile ` +
          `e il diritto di prelazione in caso di nuova locazione, nei limiti e con le modalità degli artt. 38, 39 e 40 della legge n. 392/1978.`,
      ]),
    );

  /* consegna e stato */
  if (fondo)
    out.push(
      ARTICOLO('consegna', 'Consegna e riconsegna dei terreni', [
        `L’${B} dichiara di conoscere i terreni, di averli visitati e di riceverli in consegna con la sottoscrizione del contratto${st.cl.verbale.on ? ', come descritto nel verbale di consegna allegato' : ''}.`,
        `Alla cessazione del contratto l’${B} riconsegna i terreni nello stato in cui li ha ricevuti, salvo il normale ` +
          `deterioramento e i miglioramenti eseguiti secondo la legge, liberi da persone e cose.`,
      ]),
    );
  else
    out.push(
      ARTICOLO('consegna', 'Consegna e stato dell’immobile', [
        `Il ${B} dichiara di aver visitato l’unità immobiliare, di averla trovata adatta all’uso convenuto e in buono ` +
          `stato di manutenzione${st.cl.verbale.on ? ', come descritto nel verbale di consegna allegato,' : ''} e di prenderla in ` +
          `consegna con la sottoscrizione del contratto, costituendosi custode della stessa.`,
        `Al termine della locazione il ${B} restituisce l’immobile nello stato in cui lo ha ricevuto, salvo il ` +
          `deterioramento derivante dall’uso in conformità del contratto (art. 1590 c.c.), libero da persone e cose e con la ` +
          `riconsegna di tutte le chiavi.`,
      ]),
    );

  /* manutenzione, modifiche, danni */
  const man = fondo
    ? [
        `Sono a carico dell’${B} la manutenzione ordinaria dei terreni, dei fossi, delle strade poderali e delle ` +
          `recinzioni e le riparazioni di piccola manutenzione (art. 1621 c.c.); restano a carico del ${A} le riparazioni straordinarie.`,
      ]
    : [
        `Sono a carico del ${B} le riparazioni di piccola manutenzione dipendenti da deterioramenti prodotti dall’uso ` +
          `(art. 1609 c.c.); sono a carico del ${A} le riparazioni straordinarie e quelle necessarie a mantenere l’immobile in ` +
          `stato da servire all’uso convenuto (art. 1576 c.c.). Il ${B} avvisa senza ritardo il ${A} delle riparazioni che non ` +
          `sono a suo carico (art. 1577 c.c.).`,
      ];
  if (st.cl.migliorie.on)
    man.push(
      `Il ${B} non può eseguire innovazioni, migliorie o addizioni senza il consenso scritto del ${A}. Quelle eseguite ` +
        `restano acquisite all’immobile senza diritto a indennità, salvo diverso accordo scritto, ferma la facoltà del ${A} di ` +
        `chiedere il ripristino dello stato originario per quelle eseguite senza consenso.`,
    );
  if (box)
    man.push(
      `Sono a carico del ${B} anche le piccole riparazioni della porta, della serranda o della basculante, delle serrature e dei congegni di apertura dovute all’uso.`,
    );
  if (st.imm.riscAut && !box && !fondo)
    man.push(
      `L’immobile è dotato di impianto di riscaldamento autonomo: il ${B}, quale occupante, è responsabile ` +
        `dell’esercizio e della manutenzione ordinaria dell’impianto termico e dei controlli periodici di efficienza energetica, ` +
        `e conserva il libretto di impianto (D.P.R. n. 74/2013).`,
    );
  if (!fondo)
    man.push(
      `Il ${B} è custode dell’immobile e risponde dei danni causati a sé, al ${A} o a terzi per sua colpa o negligenza, ` +
        `anche dalle persone che con ${luiB} convivono o che ${st.B.length > 1 ? 'essi vi ammettono' : (fem(st.B) ? 'ella' : 'egli') + ' vi ammette'}.`,
    );
  out.push(ARTICOLO('manutenzione', 'Manutenzione, modifiche e danni', man, { onerous: st.cl.migliorie.on }));

  /* condominio */
  if (st.imm.condominio && (fores || box))
    out.push(
      ARTICOLO('condominio', 'Regolamento di condominio', [
        `Il ${B} si impegna a rispettare, e a far rispettare a chi usa l’immobile, il regolamento di condominio, di cui dichiara di aver ricevuto copia, e le deliberazioni dell’assemblea.`,
      ]),
    );
  if (st.imm.condominio && abit)
    out.push(
      ARTICOLO('condominio', 'Regolamento di condominio e assemblee', [
        `Il ${B} si impegna a rispettare il regolamento di condominio, di cui dichiara di aver ricevuto copia, e le deliberazioni dell’assemblea.`,
        `Il ${B} ha diritto di voto, in luogo del proprietario, nelle delibere dell’assemblea condominiale relative alle ` +
          `spese e alle modalità di gestione dei servizi di riscaldamento e di condizionamento d’aria, e di intervenire, senza ` +
          `diritto di voto, sulle delibere relative alla modifica degli altri servizi comuni (art. 10 legge n. 392/1978).`,
      ]),
    );

  /* accessi */
  if (st.cl.visite.on) {
    const g = Math.max(1, +st.cl.visite.giorni || 3),
      og = fondo ? 'i terreni' : 'l’immobile';
    out.push(
      ARTICOLO(
        'accessi',
        fondo ? 'Accesso ai terreni' : 'Accesso all’immobile',
        [
          `Il ${B} consente al ${A}, o a persona da ${luiA} incaricata, di visitare ${og} per motivate ragioni, previo avviso di almeno ${qta(g, 'giorno', 'giorni')}. ` +
            `In caso di disdetta, di cessazione del contratto o di messa in vendita ${fondo ? 'dei terreni' : 'dell’immobile'}, il ${B} ` +
            `consente la visita a chi sia interessato ${fondo ? 'all’affitto' : 'alla locazione'} o all’acquisto, in giorni e orari da concordare.`,
        ],
        { onerous: true },
      ),
    );
  }

  /* dichiarazioni: APE e impianti */
  const ape = st.imm.ape.classe;
  if (!box && !fondo)
    out.push(
      ARTICOLO('ape', 'Prestazione energetica e impianti', [
        ape === 'esente'
          ? `Le parti danno atto che l’immobile rientra tra i casi di esclusione dall’obbligo di dotazione dell’attestato di prestazione energetica previsti dalla normativa vigente.`
          : `Il ${B} dà atto di aver ricevuto le informazioni e la documentazione, comprensiva dell’attestato, in ordine ` +
            `alla prestazione energetica dell’unità immobiliare (art. 6, comma 3, D.Lgs. n. 192/2005). L’immobile è in classe energetica ${val(ape, 'classe', 'imm.ape.classe')}${st.imm.ape.codice.trim() ? ` (attestato n. ${st.imm.ape.codice.trim()})` : ''}.`,
        `Il ${A} dichiara che gli impianti dell’unità immobiliare sono conformi alla normativa vigente in materia di sicurezza; il ${B} ` +
          `ne fa uso secondo la loro destinazione e le istruzioni ricevute.`,
      ]),
    );

  /* commissione di conciliazione (contratti tipo D.M. 16 gennaio 2017) */
  if (st.tipo === 'concordato' || st.tipo === 'transitorio' || st.tipo === 'studenti') {
    const acc = st.tipo !== 'transitorio' || st.can.accordo.comune.trim();
    const c = [
      `Per ogni controversia sull’interpretazione e sull’esecuzione del contratto${acc ? ', nonché sull’attestazione della rispondenza del contratto all’Accordo territoriale' : ''}, ` +
        `ciascuna parte può rivolgersi alla Commissione di negoziazione paritetica e conciliazione stragiudiziale prevista dal ` +
        `D.M. 16 gennaio 2017 e dall’Accordo territoriale.`,
    ];
    if (st.tipo === 'concordato')
      c.unshift(
        st.can.accordo.assistenza === 'assistito'
          ? `Il contratto è stipulato con l’assistenza delle seguenti organizzazioni della proprietà edilizia e dei ` +
              `conduttori firmatarie dell’Accordo territoriale: ${val(st.can.accordo.org, 'organizzazioni', 'can.accordo.org')}.`
          : `Il contratto è stipulato senza l’assistenza delle organizzazioni; la rispondenza del suo contenuto ` +
              `economico e normativo all’Accordo territoriale è attestata, su richiesta di una delle parti, da almeno un’organizzazione ` +
              `firmataria dell’Accordo, secondo il D.M. 16 gennaio 2017.`,
      );
    out.push(ARTICOLO('commissione', st.tipo === 'concordato' ? 'Assistenza, attestazione e conciliazione' : 'Commissione di conciliazione', c));
  }

  /* clausole facoltative */
  out.push(...facoltative(st, r));
  return out;
}

/* comodato (artt. 1803–1812 c.c.) */
function comodato(st, r) {
  const A = r.A,
    B = r.B,
    out = [],
    C = st.comod;
  const luiA = pron(st.A),
    luiB = pron(st.B);
  const ini = st.dur.inizio,
    dIni = ini ? dataEstesa(ini) : PH('data di inizio', 'dur.inizio'),
    dFine = st.dur.fine ? dataEstesa(st.dur.fine) : PH('data di fine', 'dur.fine');
  const uso = [`Il ${B} si serve dell’immobile esclusivamente per il seguente uso: ${val(C.uso, 'uso dell’immobile', 'comod.uso')}.`];
  if (C.parente)
    uso.push(
      `Il ${B}, ${C.rel === 'genitore' ? 'genitore' : st.B[0].sesso === 'F' ? 'figlia' : 'figlio'} del ${A}, adibisce ` +
        `l’immobile ad abitazione principale, nella quale stabilisce la propria residenza anagrafica e dimora abitualmente.`,
    );
  out.push(
    ARTICOLO(
      'uso',
      'Uso e gratuità',
      [...uso, `Il comodato è essenzialmente gratuito (art. 1803 c.c.): per l’uso dell’immobile non è dovuto alcun corrispettivo.`],
      { fixed: true },
    ),
  );
  const dur = st.dur.termine
    ? [
        `Il comodato ha durata dal ${dIni} al ${dFine}. Alla scadenza il ${B} restituisce l’immobile senza bisogno di disdetta (art. 1809 c.c.).`,
        `Se, prima della scadenza, sopravviene al ${A} un urgente e impreveduto bisogno, ${st.A.length > 1 ? (fem(st.A) ? 'queste possono' : 'questi possono') : fem(st.A) ? 'questa può' : 'questi può'} ` +
          `esigere la restituzione immediata dell’immobile (art. 1809, secondo comma, c.c.).`,
      ]
    : [
        `Il comodato decorre dal ${dIni} ed è a tempo indeterminato: il ${B} restituisce l’immobile non appena il ${A} ` +
          `lo richieda (art. 1810 c.c.), entro ${qta(Math.max(1, +st.dur.preavviso || 30), 'giorno', 'giorni')} dalla richiesta ` +
          `comunicata con lettera raccomandata.`,
        `Le parti convengono che la destinazione dell’immobile ad abitazione del ${B} o della sua famiglia non comporta l’apposizione di un termine al comodato.`,
      ];
  out.push(ARTICOLO('durata', 'Durata e restituzione', dur, { fixed: true, onerous: !st.dur.termine }));
  out.push(
    ARTICOLO(
      'obblighi',
      'Obblighi del ' + B,
      [
        `Il ${B} è tenuto a custodire e conservare l’immobile con la diligenza del buon padre di famiglia e non può ` +
          `servirsene che per l’uso indicato; non può concedere a terzi il godimento dell’immobile, nemmeno temporaneo o parziale, ` +
          `senza il consenso scritto del ${A} (art. 1804 c.c.).`,
        `Il ${B} non può eseguire modifiche, innovazioni o migliorie senza il consenso scritto del ${A}; quelle eseguite restano acquisite all’immobile senza diritto a rimborso o indennità.`,
      ],
      { onerous: true },
    ),
  );
  const sc = C.spCond === 'comodante' ? `del ${A}` : `del ${B}`;
  out.push(
    ARTICOLO('spese', 'Spese', [
      `Sono a carico del ${B} le spese ordinarie di manutenzione, le utenze, la tassa sui rifiuti e ogni altra spesa ` +
        `sostenuta per servirsi dell’immobile, senza diritto a rimborso (art. 1808, primo comma, c.c.). Le spese condominiali ` +
        `ordinarie sono a carico ${sc}.`,
      `Restano a carico del ${A} le spese straordinarie e le imposte gravanti sulla proprietà. Il ${B} ha diritto al ` +
        `rimborso delle spese straordinarie da ${luiB} anticipate solo se necessarie e urgenti (art. 1808, secondo comma, c.c.).`,
    ]),
  );
  out.push(
    ARTICOLO('consegna', 'Consegna, stato e riconsegna', [
      `Il ${B} dichiara di aver visitato l’immobile, di averlo trovato in buono stato e adatto all’uso convenuto${st.cl.verbale.on ? ', come descritto nel verbale di consegna allegato,' : ''} ` +
        `e di riceverlo in consegna con la sottoscrizione del contratto.`,
      `Alla cessazione del comodato il ${B} restituisce l’immobile nello stato in cui lo ha ricevuto, salvo il normale ` +
        `deterioramento per l’uso, libero da persone e cose. In caso di morte del ${B} il ${A} può esigere dagli eredi ` +
        `l’immediata restituzione (art. 1811 c.c.).`,
    ]),
  );
  const rg = C.spReg === 'comodante' ? `del ${A}` : C.spReg === 'meta' ? `del ${A} e del ${B} in parti uguali` : `del ${B}`;
  out.push(
    ARTICOLO('registro', 'Registrazione', [
      `Il contratto è registrato entro venti giorni dalla sottoscrizione; l’imposta di registro in misura fissa e l’imposta di bollo sono a carico ${rg}.`,
    ]),
  );
  if (st.cl.visite.on) {
    const g = Math.max(1, +st.cl.visite.giorni || 3);
    out.push(
      ARTICOLO(
        'accessi',
        'Accesso all’immobile',
        [
          `Il ${B} consente al ${A}, o a persona da ${luiA} incaricata, di visitare l’immobile per motivate ragioni, previo avviso di almeno ${qta(g, 'giorno', 'giorni')}.`,
        ],
        { onerous: true },
      ),
    );
  }
  out.push(...facoltative(st, r));
  return out;
}

/* clausole facoltative (dopo gli articoli del tipo, prima di quelli finali) */
function facoltative(st, r) {
  const A = r.A,
    B = r.B,
    cl = st.cl,
    out = [],
    loc = isLoc(st);
  if (cl.animali.on)
    out.push(
      ARTICOLO(
        'animali',
        'Animali domestici',
        [
          cl.animali.mode === 'si'
            ? `Il ${B} può tenere nell’immobile animali domestici, rispondendo di ogni danno da essi causato all’immobile, alle parti comuni e a terzi.`
            : cl.animali.mode === 'no'
              ? `Il ${B} non può tenere animali nell’immobile.`
              : `Il ${B} può tenere animali domestici nell’immobile solo con il consenso scritto del ${A}, rispondendo di ogni danno da essi causato all’immobile, alle parti comuni e a terzi.`,
        ],
        { onerous: cl.animali.mode !== 'si' },
      ),
    );
  if (cl.fumo.on)
    out.push(
      ARTICOLO(
        'fumo',
        'Divieto di fumo',
        [`È vietato fumare all’interno dell’immobile. Il ${B} risponde dei danni a pareti, tessuti e arredi causati dal fumo.`],
        { onerous: true },
      ),
    );
  if (cl.assic.on)
    out.push(
      ARTICOLO(
        'assicurazione',
        'Assicurazione',
        [
          `Il ${B} si impegna a stipulare, entro trenta giorni dalla consegna e per tutta la durata del contratto, una ` +
            `polizza di assicurazione per la responsabilità civile verso terzi e per i danni all’immobile derivanti da incendio, ` +
            `scoppio e acqua condotta (rischio locativo), consegnandone copia al ${A}.`,
        ],
        { onerous: true },
      ),
    );
  if (loc && cl.risolutiva.on) {
    const n = Math.max(1, Math.min(12, +cl.risolutiva.rate || 2));
    out.push(
      ARTICOLO(
        'risolutiva',
        'Clausola risolutiva espressa',
        [
          `Il contratto si risolve di diritto, ai sensi dell’art. 1456 c.c., quando il ${A} dichiara al ${B}, con ` +
            `lettera raccomandata, di volersi avvalere della presente clausola in caso di: mancato pagamento di ${qta(n, 'rata', 'rate', true)} ` +
            `del canone, anche non consecutive; sublocazione o cessione del contratto in violazione di quanto previsto dal contratto; ` +
            `mutamento della destinazione d’uso dell’immobile.${isAbit(st) ? ' Resta ferma la facoltà del conduttore di sanare la morosità nei termini dell’art. 55 della legge n. 392/1978.' : ''}`,
        ],
        { onerous: true },
      ),
    );
  }
  if (loc && cl.esonero.on)
    out.push(
      ARTICOLO(
        'esonero',
        'Esonero da responsabilità',
        [
          `Il ${B} esonera il ${A} da ogni responsabilità per i danni diretti o indiretti che possano ${st.A.length > 1 ? 'derivare loro' : fem(st.A) ? 'derivarle' : 'derivargli'} ` +
            `da fatti dolosi o colposi di altri occupanti dell’edificio o di terzi, compresi furti e interruzioni di servizi non imputabili al ${A}.`,
        ],
        { onerous: true },
      ),
    );
  if (cl.bombole.on && (isAbit(st) || st.tipo === 'foresteria' || st.tipo === 'comodato'))
    out.push(
      ARTICOLO(
        'bombole',
        'Divieto di bombole di gas',
        [`È vietato al ${B} detenere e usare nell’immobile bombole di gas di petrolio liquefatto (GPL) o altri combustibili in recipienti mobili.`],
        { onerous: true },
      ),
    );
  if (cl.clima.on && st.tipo !== 'box' && st.tipo !== 'fondo')
    out.push(
      ARTICOLO('climatizzazione', 'Climatizzatori e pompe di calore', [
        `Il ${B} può installare a sua cura e spese climatizzatori o pompe di calore, nel rispetto del regolamento di ` +
          `condominio e delle norme vigenti, previa comunicazione scritta al ${A}. Alla riconsegna il ${B} rimuove gli apparecchi ` +
          `e ripristina a sue spese le parti interessate dall’installazione, salvo che il ${A} chieda per iscritto di trattenerli ` +
          `senza corrispettivo.`,
      ]),
    );
  if (cl.noPrel.on && ['libero', 'concordato', 'transitorio', 'studenti', 'foresteria', 'box'].includes(st.tipo))
    out.push(
      ARTICOLO('prelazione', 'Prelazione', [
        `Le parti danno atto che al ${B} non spetta alcun diritto di prelazione, né in caso di vendita dell’immobile né ` +
          `in caso di nuova locazione alla scadenza, salvo quanto previsto inderogabilmente dalla legge.`,
      ]),
    );
  for (const [i, c] of st.pers.entries())
    if ((c.titolo || '').trim() || (c.testo || '').trim())
      out.push(
        ARTICOLO(
          'pers' + i,
          (c.titolo || '').trim() || 'Clausola aggiuntiva',
          String(c.testo || '')
            .split(/\n{2,}/)
            .map(t => t.trim()),
          { custom: true, onerous: !!c.onerosa },
        ),
      );
  return out;
}

/* articoli finali: comunicazioni, dati personali, rinvio e controversie */
export function finali(st, r) {
  const A = r.A,
    B = r.B,
    out = [],
    loc = isLoc(st);
  const com = [
    `Per ogni comunicazione relativa al contratto il ${A} elegge domicilio presso ${st.A.length > 1 ? 'le rispettive residenze o sedi' : st.A[0].tipo === 'pg' ? 'la propria sede' : 'la propria residenza'} ${st.A.length > 1 ? 'indicate' : 'indicata'} in epigrafe e il ${B} ${st.tipo === 'fondo' ? (st.B.length > 1 ? 'presso le rispettive residenze o sedi indicate in epigrafe' : 'presso la residenza o la sede indicata in epigrafe') : `presso l’immobile ${loc ? 'locato' : 'concesso in comodato'}`}.`,
  ];
  if (st.cl.pec.on) {
    const ind = [...st.A, ...st.B].map(p => ((p.pec || p.email).trim() ? `${nomeBreve(p)}: ${(p.pec || p.email).trim()}` : null)).filter(Boolean);
    com.push(
      `Le comunicazioni per le quali il contratto o la legge prevedono la lettera raccomandata possono essere effettuate ` +
        `anche a mezzo posta elettronica certificata, che le parti riconoscono a tal fine equivalente; le altre comunicazioni ` +
        `anche per posta elettronica ordinaria. Indirizzi: ${ind.length ? ind.join('; ') : PH('indirizzi PEC o e-mail delle parti')}.`,
    );
  }
  out.push(ARTICOLO('comunicazioni', 'Comunicazioni e domicilio', com));
  out.push(
    ARTICOLO('privacy', 'Dati personali', [
      `Le parti si danno reciprocamente atto che i dati personali contenuti nel contratto sono trattati esclusivamente ` +
        `per l’esecuzione del contratto e per gli adempimenti di legge connessi, nel rispetto del Regolamento (UE) 2016/679.`,
    ]),
  );
  const leggi =
    st.tipo === 'comodato'
      ? 'agli artt. 1803 e seguenti del codice civile'
      : st.tipo === 'box'
        ? 'agli artt. 1571 e seguenti del codice civile'
        : st.tipo === 'foresteria'
          ? 'agli artt. 1571 e seguenti del codice civile e, in quanto compatibile, alla legge n. 392/1978'
          : st.tipo === 'fondo'
            ? 'alla legge n. 203/1982, alle altre leggi in materia di contratti agrari e al codice civile'
            : st.tipo === 'commerciale'
              ? 'al codice civile, alla legge n. 392/1978'
              : `al codice civile, alla legge n. 392/1978, alla legge n. 431/1998${st.tipo === 'libero' ? '' : ', al D.M. 16 gennaio 2017, all’Accordo territoriale applicabile'}`;
  const fin = [
    `Per quanto non previsto dal contratto le parti rinviano ${leggi} e alle altre norme vigenti. Qualsiasi modifica del contratto deve essere fatta per iscritto.`,
  ];
  if (st.B.length > 1) fin.push(`I ${r.Bp} sono obbligati in solido all’adempimento di tutte le obbligazioni derivanti dal contratto.`);
  fin.push(
    st.tipo === 'fondo'
      ? `Per qualsiasi controversia relativa al contratto è competente la sezione specializzata agraria del tribunale ` +
          `del luogo in cui si trovano i terreni, previo il tentativo di conciliazione previsto dall’art. 46 della legge n. 203/1982.`
      : `Per qualsiasi controversia relativa al contratto è competente il giudice del luogo in cui si trova l’immobile ` +
          `(art. 21 c.p.c.), previo esperimento del procedimento di mediazione previsto dall’art. 5 del D.Lgs. n. 28/2010.`,
  );
  out.push(ARTICOLO('rinvio', 'Rinvio e controversie', fin, { fixed: true }));
  return out;
}

/* diciture al femminile: «la locatrice», «della conduttrice», «alla comodataria», «l’affittuaria», «la garante»… */
const FEMM = {
  locatore: 'locatrice',
  locatori: 'locatrici',
  conduttore: 'conduttrice',
  conduttori: 'conduttrici',
  comodatario: 'comodataria',
  comodatari: 'comodatarie',
  affittuario: 'affittuaria',
  affittuari: 'affittuarie',
  comodante: 'comodante',
  comodanti: 'comodanti',
  concedente: 'concedente',
  concedenti: 'concedenti',
  garante: 'garante',
};

const PLUR = new Set(['locatori', 'conduttori', 'comodatari', 'affittuari', 'comodanti', 'concedenti']);

const ART_S = {
  il: 'la',
  Il: 'La',
  lo: 'la',
  Lo: 'La',
  del: 'della',
  Del: 'Della',
  al: 'alla',
  Al: 'Alla',
  dal: 'dalla',
  Dal: 'Dalla',
  nel: 'nella',
  Nel: 'Nella',
  sul: 'sulla',
  Sul: 'Sulla',
  un: 'una',
  Un: 'Una',
};

const ART_P = {
  i: 'le',
  I: 'Le',
  gli: 'le',
  Gli: 'Le',
  dei: 'delle',
  Dei: 'Delle',
  degli: 'delle',
  Degli: 'Delle',
  ai: 'alle',
  Ai: 'Alle',
  agli: 'alle',
  Agli: 'Alle',
  dai: 'dalle',
  Dai: 'Dalle',
  dagli: 'dalle',
  Dagli: 'Dalle',
  nei: 'nelle',
  Nei: 'Nelle',
  sui: 'sulle',
  Sui: 'Sulle',
};

export function genere(t, nomi, o = {}) {
  if (typeof t !== 'string') return t;
  for (const n of nomi) {
    const f = FEMM[n];
    if (!f) continue;
    const A = PLUR.has(n) ? ART_P : ART_S;
    t = t
      .replace(new RegExp(`\\b(${Object.keys(A).join('|')}) ${n}\\b`, 'g'), (m, a) => `${A[a]} ${f}`)
      .replace(new RegExp(`([Ll]|[Dd]ell|[Aa]ll|[Dd]all|[Nn]ell|[Ss]ull)’${n}\\b`, 'g'), (m, a) => `${a}’${f}`)
      .replace(new RegExp(`\\b${n}\\b`, 'g'), f);
  }
  // concordanze che riguardano chi prende l'immobile
  if (o.B)
    t = t
      .replace(/condizione di studente universitario/g, 'condizione di studentessa universitaria')
      .replace(/, iscritto al corso/g, ', iscritta al corso')
      .replace(/è tenuto a custodire/g, 'è tenuta a custodire')
      .replace(/prosegue con gli altri, che restano obbligati/g, 'prosegue con le altre, che restano obbligate')
      .replace(/sono obbligati in solido/g, 'sono obbligate in solido')
      .replace(/di uno solo delle/g, 'di una sola delle');
  return t;
}
