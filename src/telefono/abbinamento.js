import { Stato, toast, toastActions } from '../app/avvio.js';
import { route } from '../app/navigazione.js';
import { Passa, PassaSessione } from '../passa.js';
import { DB, attesa, b64u, chiave, cifra, computer, decifra, hex, ponte, sha, unb64u, vibra } from '../telefono.js';
import { RICHIESTE, liberaDi, paginaArrivata } from './computer.js';
import { Firma, trattiValidi } from './firma.js';
import { Scanner, richiesta } from './scanner.js';
/* Dal telefono: abbinamento, chiamata dei telefoni e canale di Invia file */
/* ---------- primo abbinamento senza link: il telefono si annuncia sul ponte, il computer lo riconosce ---------- */
const argAbbina = async seme => 'f360t/ab/' + hex(await sha('file360-tel-ab|' + b64u(seme))).slice(0, 32);

// computer: mentre mostra il QR, ascolta i telefoni nuovi che lo hanno inquadrato
export function ascoltaAbbinamenti(seme, quando) {
  let p = null,
    fermo = false;
  (async () => {
    const arg = await argAbbina(seme),
      k = await chiave(seme, 'abbina');
    if (fermo) return;
    p = ponte([arg], async (topic, testo) => {
      const m = await decifra(k, testo, arg);
      if (!m || fermo || !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(m.fp || '')) return;
      p.pubblica(arg, '', true); // il messaggio conservato si cancella: il QR ha già fatto il suo lavoro
      quando({ fp: m.fp, nome: String(m.nome || 'Telefono').slice(0, 40) });
    });
  })().catch(e => console.warn('abbinamento sul ponte', e));
  return () => {
    fermo = true;
    p?.chiudi();
  };
}

// telefono: annuncia la sua impronta (cifrata con la chiave del QR) finché il collegamento non parte
export function annuncia(q, { finito = () => false, esito = () => {} } = {}) {
  let p = null,
    arg = '',
    fermo = false;
  const pulisci = () => {
    if (!p) return;
    const x = p;
    p = null;
    x.pubblica(arg, '', true).finally(() => setTimeout(() => x.chiudi(), 600));
  };
  (async () => {
    const io = await Passa.identita(),
      k = await chiave(q.seme, 'abbina');
    arg = await argAbbina(q.seme);
    if (fermo) return;
    p = ponte([], () => {});
    p.pronto.then(ok => esito(ok));
    const fino = Date.now() + 3 * 60e3;
    while (p && !fermo && !finito() && Date.now() < fino) {
      await p.pubblica(arg, await cifra(k, { fp: io.fp, nome: io.nome, ts: Date.now() }, arg), true);
      await attesa(4000);
    }
    pulisci();
  })().catch(e => console.warn('annuncio sul ponte', e));
  return () => {
    fermo = true;
    pulisci();
  };
}

/* ---------- la chiamata: il computer avvisa i telefoni abbinati che hanno file360 aperto ----------
     Al primo collegamento il computer dà al telefono un segreto della coppia (sul canale cifrato). Da lì nascono
     l'argomento e la chiave della chiamata: sul ponte c'è solo un messaggio cifrato, conservato al massimo 10 minuti. */
const argChiama = async k => 'f360t/c/' + hex(await sha('file360-tel-chiama|' + k)).slice(0, 32);

export async function chiama(sessione, cosa) {
  const voci = (sessione.voci || []).filter(v => v.t && v.t.k);
  if (!voci.length) return { chiamati: [], fine() {} };
  const p = ponte([], () => {}),
    args = [];
  const io = await Passa.identita();
  for (const v of voci) {
    const arg = await argChiama(v.t.k),
      k = await chiave(unb64u(v.t.k), 'chiama');
    args.push(arg);
    p.pubblica(arg, await cifra(k, { t: 'chiama', url: sessione.url, cosa, nome: io.nome, ts: Date.now() }, arg), true);
  }
  const tempo = setTimeout(() => fine(), 10 * 60e3);
  let finito = false;
  async function fine() {
    if (finito) return;
    finito = true;
    clearTimeout(tempo);
    for (const a of args) await p.pubblica(a, '', true);
    setTimeout(() => p.chiudi(), 800);
  }
  return { chiamati: voci.map(v => v.t.nome), fine };
}

// telefono: ascolta le chiamate dei suoi computer finché file360 è aperto e visibile
// (si rifà da capo quando arriva un computer nuovo: chi si abbina adesso è chiamabile subito, senza ricaricare)
let ASC = null,
  ascVis = false;

export async function ascolta(rifai = false) {
  if (ASC && !rifai) return;
  ASC?.p?.chiudi();
  const st = (ASC = { p: null, chiavi: new Map(), visti: new Set() });
  const L = await computer();
  if (ASC !== st) return;
  if (!L.length) {
    ASC = null;
    return;
  }
  for (const c of L) st.chiavi.set(await argChiama(c.k), { k: await chiave(unb64u(c.k), 'chiama'), c });
  if (ASC !== st) return;
  if (!ascVis) {
    ascVis = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') apriAscolto();
      else if (ASC) {
        ASC.p?.chiudi();
        ASC.p = null;
      }
    });
  }
  apriAscolto();
}

function apriAscolto() {
  const st = ASC;
  if (!st || st.p || document.visibilityState !== 'visible') return;
  st.p = ponte([...st.chiavi.keys()], async (topic, testo) => {
    const x = st.chiavi.get(topic);
    if (!x) return;
    const m = await decifra(x.k, testo, topic);
    if (!m || m.t !== 'chiama' || Math.abs(Date.now() - m.ts) > 15 * 60e3 || st.visti.has(m.ts)) return;
    st.visti.add(m.ts);
    chiamata(m);
  });
}

const COSA = { scan: 'una scansione', foto: 'una foto', firma: 'una firma' };

function chiamata(m) {
  if (PassaSessione.canale) return; // già collegati: il computer usa il collegamento aperto
  // dal messaggio si usa solo la parte dopo «#» (i dati del QR): l'indirizzo resta sempre questo file360
  const hash = String(m.url || '').split('#')[1] || '';
  if (!/^c=[A-Za-z0-9_.~-]{20,400}$/.test(hash)) return;
  // si passa dall'indirizzo: il router legge i dati dopo «#» (e non quelli di un QR vecchio rimasti nella barra)
  const vai = () => {
    if (location.hash === '#' + hash) {
      Stato.passaIngresso = location.hash;
      route();
    } else location.hash = hash;
  };
  vibra([60, 80, 60]);
  // sulla pagina di Invia file del telefono (pronto per il computer) ci si collega da soli; altrove si chiede
  if (Stato.strumento === 'passa' && document.querySelector('.pa-big')) {
    toast(`${m.nome || 'Il computer'} chiede ${COSA[m.cosa] || 'il telefono'}: mi collego`);
    vai();
    return;
  }
  toastActions(`${m.nome || 'Il computer'} ti chiede ${COSA[m.cosa] || 'il telefono'}`, [['Apri', vai]], 60000);
}

/* ---------- il canale di Invia file con i messaggi di «Dal telefono» ---------- */
const agganciati = new WeakSet();

export function aggancia(can) {
  if (agganciati.has(can)) return;
  agganciati.add(can);
  const gestisci = m => {
    if (m._fatto) return;
    m._fatto = true;
    (can.lato === 'pc' ? suComputer : suTelefono)(can, m);
  };
  can.on((tipo, x) => {
    if (tipo === 'msg') gestisci(x);
    if (tipo === 'file' && can.lato === 'pc' && x.dir === 'in' && x.interno && (x.stato === 'arrivato' || x.stato === 'diverso')) paginaArrivata(can, x);
  });
  for (const m of can.posta || []) gestisci(m);
  if (can.lato === 'pc') daiSegreto(can);
}

// computer: il segreto della coppia per le chiamate (uno per telefono, si conserva tra le sessioni)
async function daiSegreto(can) {
  const fp = can.fpAltro;
  if (!fp) return;
  const L = await Passa.dispositivi(),
    d = L.find(x => x.fp === fp);
  if (!d) return;
  let k = d.k;
  if (!k) {
    k = b64u(crypto.getRandomValues(new Uint8Array(32)));
    await Passa.aggiornaDispositivo(fp, { k });
  }
  const io = await Passa.identita();
  can.manda({ t: 'coppia', k, pc: io.fp, nome: io.nome });
}

async function suTelefono(can, m) {
  if (m.t === 'coppia' && /^[A-Za-z0-9_-]{43}$/.test(m.k || '')) {
    const L = (await computer()).filter(c => c.pc !== m.pc);
    L.unshift({ pc: String(m.pc || ''), nome: String(m.nome || 'Computer').slice(0, 40), k: m.k, quando: Date.now() });
    await DB.set('computer', L.slice(0, 6));
    try {
      localStorage.setItem('file360-tel', '1');
    } catch {}
    ascolta(true);
  } else if (m.t === 'chiedi') richiesta(can, m);
  else if (m.t === 'chiedi-chiuso') {
    Scanner.chiusoDalComputer(m);
    Firma.chiusoDalComputer(m);
  }
}

function suComputer(can, m) {
  if (m.t === 'firma' || m.t === 'firma-fine') {
    if (trattiValidi(m.tratti)) RICHIESTE.get(m.id)?.messaggio(m);
    return;
  }
  if (m.t === 'scan-fine' || m.t === 'scan-chiuso' || m.t === 'chiedi-no' || m.t === 'pag-via') {
    const r = RICHIESTE.get(m.id) || (m.id === 0 ? liberaDi(can) : null);
    r?.messaggio(m);
  }
}
