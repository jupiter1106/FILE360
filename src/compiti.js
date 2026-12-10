import { download, iconBtn, modal, toast, toastActions } from './app/00-avvio.js';
import { handoff, nav } from './app/01-motore-testo-pdf.js';
import { h, ic } from './app/fondamenta.js';
import { Rete } from './rete.js';
/* =====================================================================
   Compiti: il lavoro da fare, tuo e dello studio.
   Un compito ha titolo, scadenza (con l'ora, se serve), descrizione, allegati, priorità, etichette, sotto-passi,
   commenti e una cronologia di tutto quello che è successo. Si assegna ai colleghi della rete dello studio: chi lo
   riceve accetta, propone un'altra scadenza o dice che non può; quando lo segna fatto, chi l'ha dato lo approva
   («Da verificare») o lo riapre. «Rimodulato» e «modificato» non sono stati ma fatti della cronologia: la scadenza
   cambiata resta scritta, con il motivo.
   Tutto resta su questo computer (IndexedDB); i compiti condivisi viaggiano cifrati nella rete dello studio, come i
   messaggi della chat (con la coda e la cassetta per chi ha file360 chiuso). Gli allegati passano come file della chat.
   ===================================================================== */
export const Compiti = (() => {
  const STATI = {
    'da fare': { t: 'Da fare', c: 'todo' },
    'in corso': { t: 'In corso', c: 'doing' },
    'in attesa': { t: 'In attesa', c: 'wait' },
    sospeso: { t: 'Sospeso', c: 'paused' },
    'da verificare': { t: 'Da verificare', c: 'review' },
    completato: { t: 'Completato', c: 'done' },
    annullato: { t: 'Annullato', c: 'off' },
  };
  const APERTI = ['da fare', 'in corso', 'in attesa', 'sospeso', 'da verificare'];
  const PRIO = { alta: 'Alta', media: 'Media', bassa: 'Bassa' };
  const DB = (() => {
    let p = null;
    const db = () =>
      p ||
      (p = new Promise((ok, ko) => {
        const r = indexedDB.open('file360-compiti', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ko(r.error);
      }));
    const op = async (m, f) => {
      const d = await db();
      return new Promise((ok, ko) => {
        const t = d.transaction('kv', m);
        const q = f(t.objectStore('kv'));
        t.oncomplete = () => ok(q && q.result);
        t.onerror = () => ko(t.error);
      });
    };
    return {
      get: k => op('readonly', s => s.get(k)).catch(() => null),
      set: (k, v) => op('readwrite', s => s.put(v, k)),
      del: k => op('readwrite', s => s.delete(k)),
    };
  })();
  const nid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const ascolta = new Set(),
    evento = (t, x) =>
      ascolta.forEach(f => {
        try {
          f(t, x);
        } catch (e) {
          console.warn(e);
        }
      });
  let LISTA = null;
  const lista = async () => LISTA || (LISTA = (await DB.get('lista')) || []);
  let salvaT = 0;
  const salva = () => {
    clearTimeout(salvaT);
    salvaT = setTimeout(() => {
      badge();
      DB.set('lista', LISTA);
      try {
        localStorage.setItem('file360-compiti', LISTA.length ? '1' : '0');
      } catch {}
    }, 150);
  };
  const rete = () => typeof Rete !== 'undefined' && Rete.attiva;
  const io = () => (rete() && Rete.io) || 'io';
  const nomeDi = d => (d === io() || d === 'io' ? 'Tu' : (typeof Rete !== 'undefined' && Rete.membri.find(m => m.d === d)?.nome) || 'Un collega');
  const partecipanti = c => [...new Set([c.da, ...(c.a || [])])];
  const altri = c => partecipanti(c).filter(d => d !== io() && d !== 'io');
  const mio = c => (c.a || []).includes(io()) || (!(c.a || []).length && c.da === io()); // lo devo fare io
  const dato = c => c.da === io() && (c.a || []).some(d => d !== io()); // l'ho dato a qualcun altro

  /* ---------- date ---------- */
  const giornoISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const oggi0 = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  };
  const daISO = s => {
    const [y, m, g] = String(s).split('-').map(Number);
    return new Date(y, m - 1, g);
  };
  const giorniA = s => Math.round((daISO(s) - oggi0()) / 864e5);
  const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  function quando(c) {
    if (!c.scadenza) return '';
    const n = giorniA(c.scadenza),
      d = daISO(c.scadenza),
      ora = c.ora ? ' alle ' + c.ora : '';
    if (n === 0) return 'oggi' + ora;
    if (n === 1) return 'domani' + ora;
    if (n === -1) return 'ieri' + ora;
    if (n > 1 && n < 7) return GIORNI[d.getDay()] + ora;
    return (
      d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }) + ora
    );
  }
  const urgenza = c =>
    !c.scadenza
      ? 'senza'
      : giorniA(c.scadenza) < 0
        ? 'ritardo'
        : giorniA(c.scadenza) === 0
          ? 'oggi'
          : giorniA(c.scadenza) === 1
            ? 'domani'
            : giorniA(c.scadenza) < 7
              ? 'settimana'
              : 'dopo';

  /* ---------- inserimento rapido: una riga in italiano diventa un compito ----------
     «Mandare F24 a Rossi venerdì alle 15 @Marco !alta #fisco» → titolo, scadenza, ora, persona, priorità, etichetta.
     Capisce: oggi, domani, dopodomani, i giorni della settimana, «tra 3 giorni / 2 settimane», «fine mese», «fine
     settimana», 12/12, 12/12/2027, «15 dicembre», «alle 15», «ore 9:30», «ogni mese il 16», «ogni lunedì». */
  function leggi(testo, membri = []) {
    let t = ' ' + String(testo || '') + ' ';
    const out = { titolo: '', scadenza: null, ora: null, a: [], priorita: 'media', tag: [], ricorrenza: null };
    const togli = re => {
      const m = t.match(re);
      if (m) t = t.replace(m[0], ' ');
      return m;
    };
    const base = oggi0(),
      conGiorni = n => {
        const d = new Date(base);
        d.setDate(d.getDate() + n);
        return d;
      };
    let m;
    if ((m = togli(/\s!(alta|urgente|!+)\b|\s!!+(?=\s)/i))) out.priorita = 'alta';
    else if ((m = togli(/\s!(bassa)\b/i))) out.priorita = 'bassa';
    else if ((m = togli(/\s!(media)\b/i))) out.priorita = 'media';
    while ((m = togli(/\s#([\p{L}\p{N}_-]{2,30})/u))) out.tag.push(m[1].toLowerCase());
    while ((m = togli(/\s@([\p{L}\p{N}._-]{2,40})/u))) {
      const q = m[1].toLowerCase();
      if (q === 'io' || q === 'me') {
        out.a.push('io');
        continue;
      }
      const x =
        membri.find(y => y.nome.toLowerCase().replace(/\s+/g, '') === q) ||
        membri.find(y => y.nome.toLowerCase().startsWith(q)) ||
        membri.find(y =>
          y.nome
            .toLowerCase()
            .split(/\s+/)
            .some(w => w.startsWith(q)),
        );
      if (x) out.a.push(x.d);
      else t += ' @' + m[1] + ' ';
    }
    if ((m = togli(/\sogni\s+mese\s+(?:il\s+)?(\d{1,2})\b/i))) out.ricorrenza = { ogni: 'mese', giorno: +m[1] };
    else if ((m = togli(/\sogni\s+(lunedì|lunedi|martedì|martedi|mercoledì|mercoledi|giovedì|giovedi|venerdì|venerdi|sabato|domenica)(?=[\s,.;:!?]|$)/i)))
      out.ricorrenza = { ogni: 'settimana', gs: GIORNI.findIndex(g => g.slice(0, 5) === m[1].toLowerCase().slice(0, 5)) };
    else if ((m = togli(/\sogni\s+(giorno|settimana|mese|anno)\b/i))) out.ricorrenza = { ogni: m[1].toLowerCase() };
    if ((m = togli(/\s(?:alle|ore|h)\s*(\d{1,2})(?:[:.](\d{2}))?\b/i)) && +m[1] < 24) out.ora = String(m[1]).padStart(2, '0') + ':' + (m[2] || '00');
    const pre = String.raw`(?:\s(?:entro|per|da\s+fare)(?:\s+(?:il|la|lo|l'))?)?`;
    let d = null;
    if ((m = togli(new RegExp(pre + String.raw`\s(oggi|stasera)\b`, 'i')))) d = conGiorni(0);
    else if ((m = togli(new RegExp(pre + String.raw`\s(dopodomani)\b`, 'i')))) d = conGiorni(2);
    else if ((m = togli(new RegExp(pre + String.raw`\s(domani)\b`, 'i')))) d = conGiorni(1);
    else if ((m = togli(new RegExp(pre + String.raw`\stra\s+(\d{1,3})\s+(giorn[oi]|settiman[ae]|mes[ei])\b`, 'i')))) {
      const n = +m[1],
        u = m[2][0].toLowerCase();
      d =
        u === 'g'
          ? conGiorni(n)
          : u === 's'
            ? conGiorni(7 * n)
            : (() => {
                const x = new Date(base);
                x.setMonth(x.getMonth() + n);
                return x;
              })();
    } else if ((m = togli(new RegExp(pre + String.raw`\sfine\s+mese\b`, 'i')))) d = new Date(base.getFullYear(), base.getMonth() + 1, 0);
    else if ((m = togli(new RegExp(pre + String.raw`\sfine\s+settimana\b`, 'i')))) d = conGiorni((5 - base.getDay() + 7) % 7 || 7);
    else if ((m = togli(new RegExp(pre + String.raw`\s(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?(?=\s)`, 'i')))) {
      let y = m[3] ? +m[3] : base.getFullYear();
      if (y < 100) y += 2000;
      d = new Date(y, +m[2] - 1, +m[1]);
      if (!m[3] && d < base) d.setFullYear(y + 1);
    } else if ((m = togli(new RegExp(pre + String.raw`\s(\d{1,2})\s+(` + MESI.join('|') + String.raw`)(?:\s+(\d{4}))?\b`, 'i')))) {
      const y = m[3] ? +m[3] : base.getFullYear();
      d = new Date(y, MESI.indexOf(m[2].toLowerCase()), +m[1]);
      if (!m[3] && d < base) d.setFullYear(y + 1);
    } else if (
      (m = togli(
        new RegExp(
          pre + String.raw`\s(lunedì|lunedi|martedì|martedi|mercoledì|mercoledi|giovedì|giovedi|venerdì|venerdi|sabato|domenica)(?=[\s,.;:!?]|$)`,
          'i',
        ),
      ))
    ) {
      const g = GIORNI.findIndex(x => x.slice(0, 5) === m[1].toLowerCase().slice(0, 5));
      d = conGiorni((g - base.getDay() + 7) % 7 || 7);
    }
    if (d && !isNaN(d)) out.scadenza = giornoISO(d);
    if (!out.scadenza && out.ricorrenza) out.scadenza = giornoISO(prossima(out.ricorrenza, base, true));
    if (!out.scadenza && out.ora) out.scadenza = giornoISO(base);
    out.titolo = t
      .replace(/\s+/g, ' ')
      .replace(/\s+([,;:.!?])/g, '$1')
      .trim()
      .replace(/^[,;:–-]\s*/, '')
      .replace(/\s[,;:–-]$/, '');
    out.titolo = out.titolo.charAt(0).toUpperCase() + out.titolo.slice(1);
    return out;
  }
  // la prossima scadenza di un compito che si ripete
  function prossima(r, dopo, anche = false) {
    const d = new Date(dopo);
    d.setHours(0, 0, 0, 0);
    if (!anche) d.setDate(d.getDate() + 1);
    if (r.ogni === 'giorno') return d;
    if (r.ogni === 'settimana') {
      const g = r.gs ?? d.getDay();
      d.setDate(d.getDate() + ((g - d.getDay() + 7) % 7));
      return d;
    }
    if (r.ogni === 'mese') {
      const g = r.giorno || d.getDate();
      const x = new Date(d.getFullYear(), d.getMonth(), Math.min(g, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      if (x < d) {
        x.setMonth(x.getMonth() + 1, 1);
        x.setDate(Math.min(g, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
      }
      return x;
    }
    if (r.ogni === 'anno') {
      const x = new Date(d);
      x.setFullYear(x.getFullYear() + (anche ? 0 : 1));
      return x;
    }
    return d;
  }
  const descriviRic = r =>
    !r
      ? ''
      : r.ogni === 'mese'
        ? `ogni mese${r.giorno ? ' il ' + r.giorno : ''}`
        : r.ogni === 'settimana'
          ? `ogni ${r.gs != null ? GIORNI[r.gs] : 'settimana'}`
          : r.ogni === 'giorno'
            ? 'ogni giorno'
            : 'ogni anno';

  /* ---------- il motore ---------- */
  const voce = (cosa, extra = {}) => ({ id: nid(), t: Date.now(), chi: io(), cosa, ...extra });
  async function crea(dati, files = []) {
    await lista();
    const c = {
      id: nid(),
      titolo:
        String(dati.titolo || '')
          .trim()
          .slice(0, 200) || 'Senza titolo',
      descr: String(dati.descr || '').slice(0, 8000),
      scadenza: dati.scadenza || null,
      ora: dati.ora || null,
      priorita: dati.priorita || 'media',
      tag: [...new Set(dati.tag || [])].slice(0, 8),
      stato: 'da fare',
      da: io(),
      a: [...new Set((dati.a || []).map(d => (d === 'io' ? io() : d)))],
      ricorrenza: dati.ricorrenza || null,
      passi: (dati.passi || []).map(t => ({ id: nid(), t: String(t).slice(0, 300), fatto: false })),
      allegati: [],
      commenti: [],
      storia: [],
      risposte: {},
      creato: Date.now(),
      aggiornato: Date.now(),
      g: dati.g || null,
    };
    c.storia.push(voce('creato', { a: c.a }));
    LISTA.unshift(c);
    salva();
    evento('cambiato', c);
    if (files.length) await allega(c.id, files, false);
    await condividi(c);
    return c;
  }
  const trova = id => LISTA?.find(c => c.id === id);
  async function cambia(id, cambi, { cosa = 'modificato', motivo = '', silenzioso = false } = {}) {
    await lista();
    const c = trova(id);
    if (!c) return null;
    const prima = { ...c };
    Object.assign(c, cambi);
    c.aggiornato = Date.now();
    if (('scadenza' in cambi && (cambi.scadenza || null) !== (prima.scadenza || null)) || ('ora' in cambi && (cambi.ora || null) !== (prima.ora || null)))
      c.storia.push(voce('rimodulato', { da: [prima.scadenza, prima.ora], a: [c.scadenza, c.ora], motivo: String(motivo || '').slice(0, 300) }));
    if ('stato' in cambi && cambi.stato !== prima.stato)
      c.storia.push(voce('stato', { da: prima.stato, a: cambi.stato, motivo: String(motivo || '').slice(0, 300) }));
    if ('a' in cambi && JSON.stringify(cambi.a) !== JSON.stringify(prima.a)) c.storia.push(voce('assegnato', { a: cambi.a }));
    const edit = ['titolo', 'descr', 'priorita', 'tag', 'ricorrenza'].filter(k => k in cambi && JSON.stringify(cambi[k]) !== JSON.stringify(prima[k]));
    if (edit.length && cosa === 'modificato') c.storia.push(voce('modificato', { campi: edit }));
    salva();
    evento('cambiato', c);
    if (!silenzioso) await condividi(c);
    return c;
  }
  // stati con le regole del lavoro vero: chi riceve un compito lo segna fatto, chi l'ha dato lo verifica
  async function stato(id, nuovo, motivo = '') {
    const c = trova(id);
    if (!c) return;
    if (nuovo === 'completato' && c.da !== io() && c.stato !== 'da verificare') nuovo = 'da verificare';
    await cambia(id, { stato: nuovo, ...(nuovo === 'in attesa' ? { attesa: String(motivo || '').slice(0, 200) } : {}) }, { motivo });
    if (nuovo === 'completato' && c.ricorrenza) await ripeti(c);
  }
  async function ripeti(c) {
    const dopo = c.scadenza ? daISO(c.scadenza) : oggi0();
    await crea({
      titolo: c.titolo,
      descr: c.descr,
      scadenza: giornoISO(prossima(c.ricorrenza, dopo)),
      ora: c.ora,
      priorita: c.priorita,
      tag: c.tag,
      a: c.a,
      ricorrenza: c.ricorrenza,
      passi: c.passi.map(p => p.t),
      g: c.g,
    });
  }
  async function passo(id, testo) {
    const c = trova(id);
    if (!c || !String(testo).trim()) return;
    await cambia(id, { passi: [...c.passi, { id: nid(), t: String(testo).trim().slice(0, 300), fatto: false }] }, { cosa: 'passi' });
  }
  async function spunta(id, pid) {
    const c = trova(id);
    if (!c) return;
    await cambia(id, { passi: c.passi.map(p => (p.id === pid ? { ...p, fatto: !p.fatto } : p)) }, { cosa: 'passi' });
  }
  async function togliPasso(id, pid) {
    const c = trova(id);
    if (!c) return;
    await cambia(id, { passi: c.passi.filter(p => p.id !== pid) }, { cosa: 'passi' });
  }
  async function commenta(id, testo) {
    const c = trova(id);
    if (!c || !String(testo).trim()) return;
    c.commenti.push({ id: nid(), t: Date.now(), chi: io(), testo: String(testo).trim().slice(0, 4000) });
    c.aggiornato = Date.now();
    salva();
    evento('cambiato', c);
    await condividi(c, { commento: true });
  }
  // risposta di chi riceve: accetta, propone un'altra scadenza, non può
  async function rispondi(id, tipo, { scadenza = null, ora = null, motivo = '' } = {}) {
    const c = trova(id);
    if (!c) return;
    c.risposte = { ...c.risposte, [io()]: { tipo, scadenza, ora, motivo: String(motivo || '').slice(0, 300), t: Date.now() } };
    c.storia.push(voce(tipo === 'accetto' ? 'accettato' : tipo === 'proposta' ? 'proposta' : 'rifiutato', { scadenza, ora, motivo }));
    if (tipo === 'accetto' && c.stato === 'da fare') c.stato = 'in corso';
    c.aggiornato = Date.now();
    salva();
    evento('cambiato', c);
    await condividi(c);
  }
  // chi ha dato il compito decide sulla proposta di una nuova scadenza
  async function decidi(id, d, si) {
    const c = trova(id);
    const r = c?.risposte?.[d];
    if (!r || r.tipo !== 'proposta') return;
    c.risposte = { ...c.risposte, [d]: { ...r, tipo: si ? 'accetto' : 'respinta', deciso: Date.now() } };
    if (si)
      await cambia(
        id,
        { scadenza: r.scadenza, ora: r.ora, ...(c.stato === 'da fare' ? { stato: 'in corso' } : {}) },
        { motivo: `proposta di ${nomeDi(d)}${r.motivo ? ': ' + r.motivo : ''}` },
      );
    else {
      c.storia.push(voce('proposta respinta', { di: d }));
      c.aggiornato = Date.now();
      salva();
      evento('cambiato', c);
      await condividi(c);
    }
  }
  async function elimina(id) {
    const c = trova(id);
    if (!c) return;
    if (c.da !== io() && altri(c).length) throw new Error('Solo chi ha creato il compito può eliminarlo: puoi annullarlo o segnarlo fatto');
    const resta = { ...c, eliminato: true, aggiornato: Date.now() };
    LISTA = LISTA.filter(x => x.id !== id);
    salva();
    evento('cambiato', null);
    await condividi(resta);
  }
  // allegati: conservati qui; ai colleghi arrivano come file della chat (con la coda e la cassetta della rete)
  async function allega(id, files, manda = true) {
    const c = trova(id);
    if (!c) return;
    files = [...files].filter(f => f && f.size != null);
    if (!files.length) return;
    let msg = null;
    if (altri(c).length && rete())
      try {
        msg = await Rete.scrivi(altri(c), { testo: `📎 ${files.length === 1 ? 'Allegato' : 'Allegati'} del compito «${c.titolo}»`, files });
      } catch (e) {
        console.warn('allegati del compito', e);
      }
    for (const f of files) {
      await DB.set('f|' + c.id + '|' + f.name, f);
      c.allegati.push({ id: nid(), nome: f.name, size: f.size, tipo: f.type || '', msg: msg?.id || null, chi: io(), t: Date.now() });
    }
    c.storia.push(voce('allegato', { nomi: files.map(f => f.name) }));
    c.aggiornato = Date.now();
    salva();
    evento('cambiato', c);
    if (manda) await condividi(c);
  }
  async function file(c, a) {
    const f = await DB.get('f|' + c.id + '|' + a.nome);
    if (f) return f;
    if (a.msg && typeof Rete !== 'undefined') {
      const m = await Rete.fileDa(a.msg, a.nome);
      if (m?.file) {
        await DB.set('f|' + c.id + '|' + a.nome, m.file);
        return m.file;
      }
    }
    return null;
  }
  // condividere: il compito intero (senza file) a ogni partecipante; si fonde con la copia che ha
  async function condividi(c, opz = {}) {
    if (!rete() || !altri(c).length) return;
    const { ...cp } = c;
    cp.v = 1;
    for (const d of altri(c)) Rete.mandaCompito(d, { compito: cp, ...opz }).catch(e => console.warn('compito non mandato', e));
  }
  const unisci = (a, b, k = 'id') => {
    const m = new Map();
    for (const x of [...(a || []), ...(b || [])]) m.set(x[k], { ...(m.get(x[k]) || {}), ...x });
    return [...m.values()].sort((x, y) => x.t - y.t);
  };
  /* ---------- un compito arrivato da un altro computer: solo i campi noti, ognuno nella sua forma ----------
     Chi manda è un collega dello studio (firma verificata dalla Rete), ma il contenuto può essere di una versione diversa
     di file360 o semplicemente sbagliato: niente tipi inattesi, niente chiavi speciali, niente elenchi senza fine. */
  const VIETATE = new Set(['__proto__', 'constructor', 'prototype']);
  const tx = (v, max) => (typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : '').slice(0, max);
  const idOk = v => (typeof v === 'string' && /^[\w.:-]{1,64}$/.test(v) && !VIETATE.has(v) ? v : null);
  const tempo = v => {
    const n = +v;
    return isFinite(n) && n > 0 ? Math.min(n, Date.now() + 864e5) : 0;
  };
  const giornoOk = v => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const [y, m, d] = v.split('-').map(Number),
      x = new Date(y, m - 1, d);
    return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d && y >= 1970 && y <= 2200 ? v : null;
  };
  const oraOk = v => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
  const elenco = (v, max) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && !Array.isArray(x)).slice(-max) : []);
  // una voce di cronologia, un commento, un allegato: chiavi semplici, valori semplici (o elenchi di valori semplici)
  const piatto = (x, maxTesto = 1000) => {
    const o = {};
    for (const k of Object.keys(x).slice(0, 20)) {
      if (VIETATE.has(k) || !/^[\w-]{1,30}$/.test(k)) continue;
      const v = x[k];
      if (typeof v === 'string') o[k] = v.slice(0, maxTesto);
      else if (typeof v === 'boolean' || v === null) o[k] = v;
      else if (typeof v === 'number' && isFinite(v)) o[k] = v;
      else if (Array.isArray(v))
        o[k] = v
          .filter(y => y === null || ['string', 'number', 'boolean'].includes(typeof y))
          .slice(0, 50)
          .map(y => (typeof y === 'string' ? y.slice(0, 200) : y));
    }
    o.id = idOk(o.id) || nid();
    o.t = tempo(o.t);
    if ('chi' in o) o.chi = tx(o.chi, 64);
    return o;
  };
  function pulito(n) {
    if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
    const id = idOk(n.id);
    if (!id) return null;
    if (n.eliminato === true)
      return {
        id,
        eliminato: true,
        titolo: tx(n.titolo, 200) || 'Senza titolo',
        da: tx(n.da, 64),
        a: (Array.isArray(n.a) ? n.a : [])
          .map(d => tx(d, 64))
          .filter(Boolean)
          .slice(0, 50),
      };
    const r =
      n.ricorrenza && typeof n.ricorrenza === 'object' && ['giorno', 'settimana', 'mese', 'anno'].includes(n.ricorrenza.ogni)
        ? { ogni: n.ricorrenza.ogni }
        : null;
    if (r && Number.isInteger(n.ricorrenza.gs) && n.ricorrenza.gs >= 0 && n.ricorrenza.gs <= 6) r.gs = n.ricorrenza.gs;
    if (r && Number.isInteger(n.ricorrenza.giorno) && n.ricorrenza.giorno >= 1 && n.ricorrenza.giorno <= 31) r.giorno = n.ricorrenza.giorno;
    const risposte = {};
    if (n.risposte && typeof n.risposte === 'object')
      for (const [d, v] of Object.entries(n.risposte).slice(0, 50)) {
        if (VIETATE.has(d) || !v || typeof v !== 'object' || !['accetto', 'proposta', 'rifiuto', 'respinta'].includes(v.tipo)) continue;
        risposte[tx(d, 64)] = {
          tipo: v.tipo,
          scadenza: giornoOk(v.scadenza),
          ora: oraOk(v.ora),
          motivo: tx(v.motivo, 300),
          t: tempo(v.t),
          ...(v.deciso ? { deciso: tempo(v.deciso) } : {}),
        };
      }
    return {
      id,
      titolo: tx(n.titolo, 200).trim() || 'Senza titolo',
      descr: tx(n.descr, 8000),
      scadenza: giornoOk(n.scadenza),
      ora: oraOk(n.ora),
      priorita: PRIO[n.priorita] ? n.priorita : 'media',
      stato: STATI[n.stato] ? n.stato : 'da fare',
      tag: [...new Set((Array.isArray(n.tag) ? n.tag : []).map(t => tx(t, 40).trim()).filter(Boolean))].slice(0, 8),
      da: tx(n.da, 64),
      a: [...new Set((Array.isArray(n.a) ? n.a : []).map(d => tx(d, 64)).filter(Boolean))].slice(0, 50),
      ricorrenza: r,
      passi: elenco(n.passi, 200).map(p => ({ id: idOk(p.id) || nid(), t: tx(p.t, 300), fatto: p.fatto === true })),
      allegati: elenco(n.allegati, 50).map(a => ({
        id: idOk(a.id) || nid(),
        nome: tx(a.nome, 200).replace(/[\\/]/g, '_') || 'allegato',
        size: Math.max(0, +a.size || 0),
        tipo: tx(a.tipo, 100),
        msg: idOk(a.msg),
        chi: tx(a.chi, 64),
        t: tempo(a.t),
      })),
      commenti: elenco(n.commenti, 500)
        .map(k => ({ ...piatto(k, 4000), testo: tx(k.testo, 4000) }))
        .filter(k => k.testo),
      storia: elenco(n.storia, 500).map(v => ({ ...piatto(v), cosa: tx(v.cosa, 40) || 'modificato' })),
      risposte,
      creato: tempo(n.creato) || Date.now(),
      aggiornato: tempo(n.aggiornato),
      g: typeof n.g === 'string' ? n.g.slice(0, 400) : null,
    };
  }
  async function ricevi({ cp, da, nome }) {
    const n = pulito(cp?.compito);
    if (!n) return;
    await lista();
    nome = tx(nome, 80) || 'Un collega';
    if (!partecipanti(n).includes(da)) return; // solo chi partecipa al compito può cambiarlo
    const c = trova(n.id);
    if (n.eliminato) {
      if (c) {
        LISTA = LISTA.filter(x => x.id !== n.id);
        salva();
        evento('cambiato', null);
        avvisa(`${nome} ha eliminato il compito «${n.titolo}»`, '', null);
      }
      return;
    }
    if (!partecipanti(n).includes(io())) {
      if (c) {
        LISTA = LISTA.filter(x => x.id !== n.id);
        salva();
        evento('cambiato', null);
      }
      return;
    } // tolto dal compito
    if (!c) {
      LISTA.unshift({ ...n, nuovo: true });
      salva();
      evento('cambiato', n);
      if ((n.a || []).includes(io())) avvisa(`${nome} ti ha assegnato un compito`, n.titolo + (n.scadenza ? ` · entro ${quando(n)}` : ''), n.id, true);
      return;
    }
    const piuNuovo = (n.aggiornato || 0) >= (c.aggiornato || 0),
      primaStato = c.stato;
    const fuso = piuNuovo ? { ...c, ...n } : { ...n, ...c };
    fuso.storia = unisci(c.storia, n.storia).slice(-500);
    fuso.commenti = unisci(c.commenti, n.commenti).slice(-500);
    fuso.allegati = unisci(c.allegati, n.allegati).slice(-50);
    fuso.risposte = { ...(piuNuovo ? c.risposte : n.risposte), ...(piuNuovo ? n.risposte : c.risposte) };
    fuso.nuovo = c.nuovo;
    Object.keys(c).forEach(k => delete c[k]);
    Object.assign(c, fuso);
    salva();
    evento('cambiato', c);
    // cosa vale la pena dire a chi lavora
    const ultima = (n.storia || []).filter(v => v.chi === da).slice(-1)[0];
    if (cp.commento) avvisa(`${nome} ha commentato «${c.titolo}»`, (n.commenti || []).slice(-1)[0]?.testo || '', c.id);
    else if (ultima?.cosa === 'proposta' && c.da === io())
      avvisa(
        `${nome} propone un'altra scadenza`,
        `«${c.titolo}»: ${ultima.scadenza ? daISO(ultima.scadenza).toLocaleDateString('it-IT') : ''}${ultima.motivo ? ' · ' + ultima.motivo : ''}`,
        c.id,
        true,
      );
    else if (ultima?.cosa === 'rifiutato' && c.da === io())
      avvisa(`${nome} non può fare il compito`, `«${c.titolo}»${ultima.motivo ? ': ' + ultima.motivo : ''}`, c.id, true);
    else if (ultima?.cosa === 'accettato' && c.da === io()) avvisa(`${nome} ha accettato il compito`, c.titolo, c.id);
    else if (c.stato !== primaStato)
      avvisa(
        c.stato === 'da verificare' ? `${nome} ha completato un compito: da verificare` : `«${c.titolo}»: ${STATI[c.stato]?.t.toLowerCase()}`,
        c.stato === 'da verificare' ? c.titolo : `cambiato da ${nome}`,
        c.id,
        c.stato === 'da verificare',
      );
    else if (ultima?.cosa === 'rimodulato')
      avvisa(`«${c.titolo}»: nuova scadenza`, `${quando(c) || 'senza scadenza'}${ultima.motivo ? ' · ' + ultima.motivo : ''} (da ${nome})`, c.id);
  }

  /* ---------- avvisi e promemoria ---------- */
  function avvisa(titolo, testo, id, importante = false) {
    if (typeof toastActions === 'function')
      toastActions(testo ? `${titolo}: ${testo}` : titolo, id ? [['Apri', () => apri(id)]] : [], importante ? 30000 : 12000);
    if ((document.visibilityState !== 'visible' || !document.hasFocus()) && 'Notification' in window && Notification.permission === 'granted') {
      const opz = {
        body: testo || '',
        tag: 'f360-cp-' + (id || nid()),
        requireInteraction: importante,
        icon: '/icons/icon-192.png',
        data: { url: '/#compiti' },
      };
      try {
        const n = new Notification(titolo, opz);
        n.onclick = () => {
          window.focus();
          if (id) apri(id);
          n.close();
        };
      } catch {}
    }
    badge();
  }
  function apri(id) {
    sessionStorage.setItem('f360-cp-apri', id);
    if (typeof nav === 'function') nav('compiti');
    setTimeout(() => {
      if (document.querySelector('.cp')) dettaglio(id);
    }, 400);
  }
  // promemoria: una volta al giorno per i compiti di oggi, e quando un compito va in ritardo
  async function promemoria() {
    const L = await lista(),
      fatti = JSON.parse(localStorage.getItem('f360-cp-ricordati') || '{}'),
      oggi = giornoISO(new Date());
    for (const c of L) {
      if (!mio(c) || !APERTI.includes(c.stato) || c.stato === 'da verificare' || !c.scadenza) continue;
      const n = giorniA(c.scadenza),
        k = c.id + '|' + c.scadenza;
      if (n === 0 && fatti[k] !== oggi) {
        const adesso = new Date();
        if (!c.ora || adesso.getHours() * 60 + adesso.getMinutes() >= +c.ora.slice(0, 2) * 60 + +c.ora.slice(3) - 30) {
          fatti[k] = oggi;
          avvisa('In scadenza oggi' + (c.ora ? ' alle ' + c.ora : ''), c.titolo, c.id, true);
        }
      } else if (n < 0 && !String(fatti[k] || '').startsWith('r')) {
        fatti[k] = 'r' + oggi;
        avvisa('Compito in ritardo', `${c.titolo} · era per ${quando(c)}`, c.id, true);
      }
    }
    try {
      localStorage.setItem('f360-cp-ricordati', JSON.stringify(fatti));
    } catch {}
    badge();
  }
  // il numero sul pulsante «Compiti» in alto: in ritardo, di oggi, da accettare e da verificare
  async function badge() {
    const L = await lista();
    const n = L.filter(
      c =>
        APERTI.includes(c.stato) &&
        ((mio(c) && (urgenza(c) === 'ritardo' || urgenza(c) === 'oggi' || (c.da !== io() && !c.risposte?.[io()]))) ||
          (c.da === io() && (c.stato === 'da verificare' || Object.values(c.risposte || {}).some(r => r.tipo === 'proposta' || r.tipo === 'rifiuto')))),
    ).length;
    const b = document.querySelector('.tw-btn[data-id="compiti"]');
    if (b) {
      b.dataset.n = n || '';
      b.setAttribute('aria-label', 'Compiti' + (n ? `: ${n} da guardare` : ''));
    }
  }
  let avviato = false;
  function avvia() {
    if (avviato) return;
    avviato = true;
    if (typeof Rete !== 'undefined')
      Rete.on((t, x) => {
        if (t === 'compito') ricevi(x);
        if (t === 'membri' && V) disegna();
      });
    lista().then(() => {
      promemoria();
      badge();
    });
    setInterval(promemoria, 60e3);
  }

  /* ---------- finestre di domanda (al posto di prompt e confirm del browser: stesso stile, tastiera, telefono) ---------- */
  function chiedi(titolo, { sotto = '', valore = '', segnaposto = '', ok = 'Salva', obbligatorio = false } = {}) {
    return new Promise(res => {
      let fatto = false,
        m = null;
      const inp = h('textarea', { class: 'input cp-ask-t', rows: 2, maxlength: 300, placeholder: segnaposto, 'aria-label': titolo });
      inp.value = valore;
      const fine = v => {
        if (fatto) return;
        if (v != null && obbligatorio && !v.trim()) {
          inp.focus();
          inp.classList.add('err');
          return;
        }
        fatto = true;
        m.close();
        res(v == null ? null : v.trim());
      };
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          fine(inp.value);
        }
      });
      m = modal(
        h(
          'div',
          { class: 'cp-mod cp-ask' },
          h('h3', {}, titolo),
          sotto ? h('p', { class: 'small muted' }, sotto) : null,
          inp,
          h(
            'div',
            { class: 'row cp-az' },
            h('button', { type: 'button', class: 'btn ghost', onclick: () => fine(null) }, 'Annulla'),
            h('button', { type: 'button', class: 'btn primary', onclick: () => fine(inp.value) }, ok),
          ),
        ),
        { width: 460, label: titolo, onClose: () => fine(null) },
      );
      setTimeout(() => {
        inp.focus();
        inp.select();
      }, 40);
    });
  }
  function conferma(titolo, sotto, ok, pericolo = false) {
    return new Promise(res => {
      let fatto = false,
        m = null;
      const fine = v => {
        if (fatto) return;
        fatto = true;
        m.close();
        res(v);
      };
      m = modal(
        h(
          'div',
          { class: 'cp-mod cp-ask' },
          h('h3', {}, titolo),
          sotto ? h('p', { class: 'small muted' }, sotto) : null,
          h(
            'div',
            { class: 'row cp-az' },
            h('button', { type: 'button', class: 'btn ghost', onclick: () => fine(false) }, 'Annulla'),
            h('button', { type: 'button', class: 'btn ' + (pericolo ? 'danger' : 'primary'), 'data-autofocus': '', onclick: () => fine(true) }, ok),
          ),
        ),
        { width: 420, label: titolo, onClose: () => fine(false) },
      );
    });
  }

  /* ---------- la pagina ---------- */
  let V = null; // { box, filtro, vista, cerca }
  const avv = (d, cls = '') => {
    const n = nomeDi(d);
    return h(
      'span',
      { class: 'cp-av ' + cls, title: n, 'aria-label': n },
      n === 'Tu'
        ? 'Tu'
        : n
            .split(/\s+/)
            .map(w => w[0])
            .join('')
            .slice(0, 2)
            .toUpperCase(),
    );
  };
  const chipStato = c => h('span', { class: 'cp-st ' + (STATI[c.stato]?.c || '') }, STATI[c.stato]?.t || c.stato);
  const nRimod = c => (c.storia || []).filter(v => v.cosa === 'rimodulato').length;
  function scheda(c) {
    const u = APERTI.includes(c.stato) ? urgenza(c) : '';
    const fatti = c.passi.filter(p => p.fatto).length;
    const daAccettare = mio(c) && c.da !== io() && !c.risposte?.[io()] && APERTI.includes(c.stato);
    const el = h(
      'article',
      {
        class: 'cp-card prio-' + c.priorita + (c.nuovo ? ' nuovo' : ''),
        tabindex: '0',
        draggable: 'true',
        dataset: { id: c.id },
        'aria-label': c.titolo,
        onclick: () => dettaglio(c.id),
        onkeydown: e => {
          if (e.key === 'Enter') dettaglio(c.id);
        },
      },
      h(
        'div',
        { class: 'cp-card-t' },
        h(
          'button',
          {
            type: 'button',
            class: 'cp-fatto' + (c.stato === 'completato' ? ' on' : ''),
            'aria-label': c.stato === 'completato' ? 'Riapri' : 'Segna fatto',
            title: c.stato === 'completato' ? 'Riapri' : c.da !== io() ? "Segna fatto (poi lo verifica chi te l'ha dato)" : 'Segna fatto',
            onclick: e => {
              e.stopPropagation();
              stato(c.id, c.stato === 'completato' ? 'in corso' : 'completato');
            },
          },
          ic('check', 13, 3),
        ),
        h('b', {}, c.titolo),
      ),
      h(
        'div',
        { class: 'cp-card-m' },
        c.scadenza ? h('span', { class: 'cp-q ' + u }, ic('cal', 13), quando(c)) : null,
        c.stato !== 'da fare' ? chipStato(c) : null,
        daAccettare ? h('span', { class: 'cp-st review' }, 'Da accettare') : null,
        c.ricorrenza ? h('span', { class: 'cp-i', title: descriviRic(c.ricorrenza) }, ic('reset', 13)) : null,
        c.passi.length ? h('span', { class: 'cp-i' }, ic('check', 13), `${fatti}/${c.passi.length}`) : null,
        c.allegati.length ? h('span', { class: 'cp-i' }, ic('clip', 13), String(c.allegati.length)) : null,
        c.commenti.length ? h('span', { class: 'cp-i' }, ic('comment', 13), String(c.commenti.length)) : null,
        nRimod(c)
          ? h('span', { class: 'cp-i cp-rim', title: 'Scadenza cambiata ' + nRimod(c) + ' volte' }, 'rimodulato' + (nRimod(c) > 1 ? ' ×' + nRimod(c) : ''))
          : null,
        ...c.tag.map(t => h('span', { class: 'cp-tag' }, '#' + t)),
        altri(c).length ? h('span', { class: 'cp-chi' }, ...((c.a || []).length ? c.a.slice(0, 3).map(d => avv(d)) : [avv(c.da)])) : null,
      ),
    );
    el.addEventListener('dragstart', e => {
      e.dataTransfer.setData('text/plain', c.id);
      el.classList.add('trascino');
    });
    el.addEventListener('dragend', () => el.classList.remove('trascino'));
    return el;
  }
  const FILTRI = [
    ['mio', 'Il mio lavoro'],
    ['dati', 'Ho assegnato'],
    ['bacheca', 'Bacheca'],
    ['archivio', 'Archivio'],
  ];
  const GRUPPI = [
    ['ritardo', 'In ritardo'],
    ['oggi', 'Oggi'],
    ['domani', 'Domani'],
    ['settimana', 'Questa settimana'],
    ['dopo', 'Più avanti'],
    ['senza', 'Senza scadenza'],
  ];
  const COLONNE = [
    ['da fare', 'Da fare'],
    ['in corso', 'In corso'],
    ['in attesa', 'In attesa / sospesi'],
    ['da verificare', 'Da verificare'],
    ['completato', 'Completati'],
  ];
  async function vista(body) {
    avvia();
    const box = h('div', { class: 'cp' });
    body.replaceChildren(box);
    V = { box, filtro: sessionStorage.getItem('f360-cp-filtro') || 'mio', cerca: '' };
    await disegna();
    const da = sessionStorage.getItem('f360-cp-apri');
    if (da) {
      sessionStorage.removeItem('f360-cp-apri');
      dettaglio(da);
    }
  }
  async function disegna() {
    if (!V || !V.box.isConnected) {
      V = null;
      return;
    }
    const L = await lista();
    const membri = rete() ? Rete.altri() : [];
    // il modulo di un compito nuovo, completo e sempre aperto: il titolo capisce anche data, @persona, !priorità e #etichetta
    const F = moduloNuovo(membri);
    const campo = F.titolo;

    const cerca = h('input', { type: 'search', class: 'input cp-cerca', placeholder: 'Cerca nei compiti', 'aria-label': 'Cerca nei compiti', value: V.cerca });
    cerca.addEventListener('input', () => {
      V.cerca = cerca.value;
      clearTimeout(cerca._t);
      cerca._t = setTimeout(() => disegnaElenco(), 150);
    });
    const tabs = h(
      'div',
      { class: 'cp-tabs', role: 'tablist' },
      FILTRI.map(([id, t]) => {
        const n =
          id === 'mio'
            ? L.filter(c => mio(c) && APERTI.includes(c.stato)).length
            : id === 'dati'
              ? L.filter(c => dato(c) && APERTI.includes(c.stato)).length
              : null;
        return h(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: 'cp-tab',
            'aria-selected': String(V.filtro === id),
            onclick: () => {
              V.filtro = id;
              try {
                sessionStorage.setItem('f360-cp-filtro', id);
              } catch {}
              disegna();
            },
          },
          t,
          n ? h('span', { class: 'cp-n' }, String(n)) : null,
        );
      }),
    );
    const elenco = h('div', { class: 'cp-elenco' });
    V.elenco = elenco;
    V.box.replaceChildren(
      h(
        'div',
        { class: 'cp-nuovo' },
        F.el,
        !rete()
          ? h(
              'p',
              { class: 'small muted cp-solo' },
              ic('pcs', 14),
              ' Per assegnare compiti ai colleghi entra nella rete dello studio (Invia file → Chat dello studio). I tuoi compiti funzionano anche così.',
            )
          : null,
      ),
      h('div', { class: 'cp-barra' }, tabs, cerca),
      elenco,
    );
    disegnaElenco();
  }
  function disegnaElenco() {
    if (!V?.elenco) return;
    const L = LISTA || [];
    const q = V.cerca.trim().toLowerCase();
    const ok = c => !q || [c.titolo, c.descr, ...c.tag, ...(c.a || []).map(nomeDi), nomeDi(c.da)].join(' ').toLowerCase().includes(q);
    const ord = (a, b) =>
      (a.scadenza || '9999').localeCompare(b.scadenza || '9999') ||
      (a.ora || '99').localeCompare(b.ora || '99') ||
      { alta: 0, media: 1, bassa: 2 }[a.priorita] - { alta: 0, media: 1, bassa: 2 }[b.priorita];
    let parti = [];
    if (V.filtro === 'mio' || V.filtro === 'dati') {
      const S = L.filter(c => (V.filtro === 'mio' ? mio(c) : dato(c)) && APERTI.includes(c.stato) && ok(c)).sort(ord);
      if (V.filtro === 'mio') {
        const acc = S.filter(c => c.da !== io() && !c.risposte?.[io()]);
        if (acc.length) parti.push(gruppo('Da accettare', acc, 'acc'));
      }
      for (const [k, t] of GRUPPI) {
        const G = S.filter(c => urgenza(c) === k && !(V.filtro === 'mio' && c.da !== io() && !c.risposte?.[io()]));
        if (G.length) parti.push(gruppo(t, G, k));
      }
      if (!parti.length)
        parti.push(
          h(
            'div',
            { class: 'cp-vuoto' },
            h('b', {}, V.filtro === 'mio' ? 'Niente da fare: tutto in ordine' : 'Non hai compiti assegnati ai colleghi'),
            h(
              'p',
              { class: 'small muted' },
              V.filtro === 'mio'
                ? 'Scrivi un compito qui sopra: data, @persona e #etichetta si capiscono da soli.'
                : 'Scrivi un compito con @ e il nome di un collega: gli arriva subito, e qui segui come procede.',
            ),
          ),
        );
    } else if (V.filtro === 'bacheca') {
      const S = L.filter(c => c.stato !== 'annullato' && ok(c) && (c.stato !== 'completato' || Date.now() - c.aggiornato < 14 * 864e5));
      parti.push(
        h(
          'div',
          { class: 'cp-bacheca' },
          COLONNE.map(([st, t]) => {
            const G = S.filter(c => (st === 'in attesa' ? ['in attesa', 'sospeso'].includes(c.stato) : c.stato === st)).sort(ord);
            const col = h(
              'section',
              { class: 'cp-col', dataset: { st }, 'aria-label': t },
              h('h3', {}, t, h('span', { class: 'cp-n' }, String(G.length))),
              h('div', { class: 'cp-col-c' }, schede(G)),
            );
            col.addEventListener('dragover', e => {
              e.preventDefault();
              col.classList.add('sopra');
            });
            col.addEventListener('dragleave', () => col.classList.remove('sopra'));
            col.addEventListener('drop', e => {
              e.preventDefault();
              col.classList.remove('sopra');
              const id = e.dataTransfer.getData('text/plain');
              if (id) stato(id, st).then(disegna);
            });
            return col;
          }),
        ),
      );
    } else {
      const S = L.filter(c => ['completato', 'annullato'].includes(c.stato) && ok(c)).sort((a, b) => b.aggiornato - a.aggiornato);
      parti.push(S.length ? gruppo('Completati e annullati', S, 'arch') : h('div', { class: 'cp-vuoto' }, h('b', {}, 'Ancora niente in archivio')));
    }
    V.elenco.replaceChildren(...parti);
  }
  // schede a blocchi: con migliaia di compiti la pagina resta pronta subito; «Mostra altri» aggiunge il blocco seguente
  const BLOCCO = 60;
  function schede(L, da = 0) {
    const fine = Math.min(L.length, da + (da ? 200 : BLOCCO)),
      out = L.slice(da, fine).map(scheda);
    if (fine < L.length) {
      const b = h(
        'button',
        {
          type: 'button',
          class: 'btn sm ghost cp-altri',
          onclick: () => {
            const nuovi = schede(L, fine);
            b.replaceWith(...nuovi);
            nuovi[0]?.focus?.({ preventScroll: true });
          },
        },
        `Mostra altri ${Math.min(200, L.length - fine)} di ${L.length - fine}`,
      );
      out.push(b);
    }
    return out;
  }
  const gruppo = (t, L, k) =>
    h('section', { class: 'cp-gr ' + k }, h('h3', {}, t, h('span', { class: 'cp-n' }, String(L.length))), h('div', { class: 'cp-gr-c' }, schede(L)));

  // il modulo del compito nuovo, nel pannello e sempre completo: titolo, scadenza, ora, priorità, ripetizione,
  // persone, etichette, descrizione e allegati. Quello che si scrive nel titolo («venerdì alle 15 @Marco !alta #fisco»)
  // vale se il campo corrispondente è rimasto vuoto; un campo compilato a mano vince sempre.
  function moduloNuovo(membri) {
    const titolo = h('input', {
      class: 'input cp-q-in',
      placeholder: 'Che cosa va fatto (es. «Mandare F24 a Rossi venerdì alle 15»)',
      'aria-label': 'Titolo del compito nuovo',
      maxlength: 300,
    });
    const anteprima = h('div', { class: 'cp-ant', 'aria-live': 'polite' });
    const descr = h('textarea', {
      class: 'input cp-nf-descr',
      rows: 2,
      maxlength: 8000,
      placeholder: 'Istruzioni, link, note (facoltativo)',
      'aria-label': 'Descrizione',
    });
    const data = h('input', { type: 'date', class: 'input', 'aria-label': 'Scadenza' }),
      ora = h('input', { type: 'time', class: 'input', 'aria-label': 'Ora della scadenza' });
    const prio = h(
      'select',
      { class: 'input', 'aria-label': 'Priorità' },
      Object.entries(PRIO).map(([k, t]) => h('option', { value: k, selected: k === 'media' }, t)),
    );
    const ric = h(
      'select',
      { class: 'input', 'aria-label': 'Si ripete' },
      [
        ['', 'No'],
        ['settimana', 'Ogni settimana'],
        ['mese', 'Ogni mese'],
        ['anno', 'Ogni anno'],
      ].map(([v, t]) => h('option', { value: v }, t)),
    );
    const tag = h('input', { class: 'input', placeholder: 'es. fisco, clienti', 'aria-label': 'Etichette' });
    const chi = membri.map(m => h('label', { class: 'cp-chk' }, h('input', { type: 'checkbox', value: m.d }), avv(m.d), m.nome));
    let files = [];
    const nomiF = h('span', { class: 'small muted cp-nf-file' });
    const pick = h('input', {
      type: 'file',
      multiple: true,
      hidden: true,
      onchange: () => {
        files = [...files, ...pick.files];
        nomiF.textContent = files.map(f => f.name).join(', ');
        pick.value = '';
      },
    });
    let toccati = new Set();
    for (const [k, el] of [
      ['data', data],
      ['ora', ora],
      ['prio', prio],
      ['ric', ric],
      ['tag', tag],
    ])
      el.addEventListener('input', () => toccati.add(k));
    // quello che il titolo dice da solo, mostrato sotto: si vede subito che cosa verrà salvato
    const mostra = () => {
      const v = titolo.value;
      const x = leggi(v, membri);
      anteprima.replaceChildren(
        ...(v.trim()
          ? [
              x.scadenza && !toccati.has('data')
                ? h('span', { class: 'cp-q' }, ic('cal', 13), quando(x))
                : x.ora && !toccati.has('ora')
                  ? h('span', { class: 'cp-q' }, ic('clock', 13), 'alle ' + x.ora + ' (oggi)')
                  : null,
              x.ricorrenza && !toccati.has('ric') ? h('span', { class: 'cp-i' }, ic('reset', 13), descriviRic(x.ricorrenza)) : null,
              ...x.a.map(d => h('span', { class: 'cp-i' }, ic('user', 13), nomeDi(d === 'io' ? io() : d))),
              x.priorita !== 'media' && !toccati.has('prio') ? h('span', { class: 'cp-i prio-' + x.priorita }, 'priorità ' + x.priorita) : null,
              ...x.tag.map(t => h('span', { class: 'cp-tag' }, '#' + t)),
            ].filter(Boolean)
          : []),
      );
    };
    titolo.addEventListener('input', mostra);
    const svuota = () => {
      titolo.value = '';
      descr.value = '';
      data.value = '';
      ora.value = '';
      prio.value = 'media';
      ric.value = '';
      tag.value = '';
      chi.forEach(l => {
        l.querySelector('input').checked = false;
      });
      files = [];
      nomiF.textContent = '';
      toccati = new Set();
      mostra();
    };
    const salva = async () => {
      const v = titolo.value.trim();
      if (!v) {
        toast('Scrivi che cosa va fatto');
        return titolo.focus();
      }
      const x = leggi(v, membri);
      if (!x.titolo) {
        toast('Scrivi il titolo del compito');
        return titolo.focus();
      }
      const scelti = chi
        .map(l => l.querySelector('input'))
        .filter(i => i.checked)
        .map(i => i.value);
      const giorno = data.value || x.scadenza || null;
      const r = ric.value
        ? {
            ogni: ric.value,
            ...(ric.value === 'mese' && giorno ? { giorno: daISO(giorno).getDate() } : {}),
            ...(ric.value === 'settimana' && giorno ? { gs: daISO(giorno).getDay() } : {}),
          }
        : toccati.has('ric')
          ? null
          : x.ricorrenza || null;
      const etichette = [
        ...new Set([
          ...x.tag,
          ...tag.value
            .split(/[,\s]+/)
            .map(t => t.replace(/^#/, '').toLowerCase())
            .filter(Boolean),
        ]),
      ];
      const dati = {
        ...x,
        descr: descr.value,
        scadenza: giorno,
        ora: ora.value || x.ora || null,
        priorita: toccati.has('prio') ? prio.value : x.priorita !== 'media' ? x.priorita : prio.value,
        a: [...new Set([...x.a, ...scelti])],
        tag: etichette,
        ricorrenza: r,
      };
      const c = await crea(dati, files);
      svuota();
      const altri = c.a.filter(d => d !== io());
      toast(altri.length ? `Compito assegnato a ${altri.map(nomeDi).join(', ')}` : 'Compito aggiunto');
      disegna();
    };
    titolo.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        salva();
      }
    });
    const f = (t, el, cls = '') => h('label', { class: 'cp-f ' + cls }, h('span', {}, t), el);
    const el = h(
      'div',
      { class: 'cp-nf' },
      h('div', { class: 'cp-nuovo-r' }, ic('plus', 18), titolo),
      anteprima,
      h('div', { class: 'cp-nf-g' }, f('Scadenza', data), f('Ora', ora), f('Priorità', prio), f('Si ripete', ric)),
      membri.length ? h('div', { class: 'cp-f' }, h('span', {}, 'Assegna a (nessuno: è un tuo compito)'), h('div', { class: 'cp-chi-l' }, chi)) : null,
      h('div', { class: 'cp-nf-g2' }, f('Etichette', tag), f('Descrizione', descr, 'cp-nf-d')),
      h(
        'div',
        { class: 'row cp-nf-az' },
        h('button', { type: 'button', class: 'btn sm', onclick: () => pick.click() }, ic('clip', 14), 'Allega file'),
        nomiF,
        pick,
        h('button', { type: 'button', class: 'btn primary cp-nf-ok', onclick: salva }, 'Aggiungi il compito'),
      ),
    );
    return { el, titolo };
  }

  // il dettaglio: tutto modificabile al suo posto, con le azioni giuste per chi guarda
  async function dettaglio(id) {
    await lista();
    const c = trova(id);
    if (!c) return toast("Questo compito non c'è più", 'error');
    if (c.nuovo) {
      delete c.nuovo;
      salva();
    }
    let mref = null;
    const corpo = h('div', { class: 'cp-det' });
    const ridisegna = () => {
      const x = trova(id);
      if (!x) {
        mref?.close();
        return;
      }
      corpo.replaceChildren(...contenuto(x).filter(Boolean));
    };
    const off = (() => {
      const f = (t, x) => {
        if (t === 'cambiato' && (!x || x.id === id)) ridisegna();
      };
      ascolta.add(f);
      return () => ascolta.delete(f);
    })();
    function contenuto(c) {
      const sonoA = mio(c) && c.da !== io(),
        sonoDa = c.da === io(),
        r = c.risposte?.[io()];
      const banner = [];
      if (sonoA && !r && APERTI.includes(c.stato))
        banner.push(
          h(
            'div',
            { class: 'cp-ban' },
            h('span', {}, h('b', {}, nomeDi(c.da)), ' ti ha assegnato questo compito' + (c.scadenza ? ` per ${quando(c)}` : '') + '.'),
            h('button', { type: 'button', class: 'btn sm primary', onclick: () => rispondi(c.id, 'accetto') }, 'Accetto'),
            h('button', { type: 'button', class: 'btn sm', onclick: () => proponi(c) }, "Proponi un'altra scadenza"),
            h(
              'button',
              {
                type: 'button',
                class: 'btn sm ghost',
                onclick: async () => {
                  const m = await chiedi('Perché non puoi farlo?', {
                    sotto: `Lo legge ${nomeDi(c.da)}, che potrà darlo a qualcun altro.`,
                    segnaposto: 'es. «sono fuori sede fino a giovedì»',
                    ok: 'Manda',
                    obbligatorio: true,
                  });
                  if (m != null) rispondi(c.id, 'rifiuto', { motivo: m });
                },
              },
              'Non posso',
            ),
          ),
        );
      if (sonoDa)
        for (const [d, x] of Object.entries(c.risposte || {})) {
          if (x.tipo === 'proposta')
            banner.push(
              h(
                'div',
                { class: 'cp-ban' },
                h(
                  'span',
                  {},
                  h('b', {}, nomeDi(d)),
                  ` propone ${x.scadenza ? daISO(x.scadenza).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }) : "un'altra data"}${x.ora ? ' alle ' + x.ora : ''}${x.motivo ? ': «' + x.motivo + '»' : ''}.`,
                ),
                h('button', { type: 'button', class: 'btn sm primary', onclick: () => decidi(c.id, d, true) }, 'Va bene'),
                h('button', { type: 'button', class: 'btn sm', onclick: () => decidi(c.id, d, false) }, 'Resta la data'),
              ),
            );
          if (x.tipo === 'rifiuto')
            banner.push(
              h(
                'div',
                { class: 'cp-ban warn' },
                h('span', {}, h('b', {}, nomeDi(d)), ` non può farlo${x.motivo ? ': «' + x.motivo + '»' : ''}.`),
                h('button', { type: 'button', class: 'btn sm', onclick: () => riassegna(c) }, 'Assegna a qualcun altro'),
              ),
            );
        }
      if (sonoDa && c.stato === 'da verificare')
        banner.push(
          h(
            'div',
            { class: 'cp-ban ok' },
            h('span', {}, 'Segnato come fatto. Va bene così?'),
            h('button', { type: 'button', class: 'btn sm primary', onclick: () => stato(c.id, 'completato') }, 'Approva'),
            h(
              'button',
              {
                type: 'button',
                class: 'btn sm',
                onclick: async () => {
                  const m = await chiedi('Cosa manca?', { sotto: 'Lo legge chi l’ha fatto, e il compito torna «In corso».', ok: 'Riapri', obbligatorio: true });
                  if (m != null) {
                    commenta(c.id, 'Riaperto: ' + m);
                    stato(c.id, 'in corso', m);
                  }
                },
              },
              'Riapri',
            ),
          ),
        );
      // titolo su più righe se serve (al telefono non si taglia), Invio conferma
      const tit = h('textarea', { class: 'cp-det-tit', rows: 1, maxlength: 200, 'aria-label': 'Titolo del compito' });
      tit.value = c.titolo;
      const alto = () => {
        tit.style.height = 'auto';
        tit.style.height = tit.scrollHeight + 'px';
      };
      tit.addEventListener('input', alto);
      requestAnimationFrame(alto);
      tit.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          tit.blur();
        }
      });
      tit.addEventListener('change', () => cambia(c.id, { titolo: tit.value.replace(/\s+/g, ' ').trim() || c.titolo }));
      const statoBtns = h(
        'div',
        { class: 'cp-stati', role: 'group', 'aria-label': 'Stato' },
        ['da fare', 'in corso', 'in attesa', 'sospeso', 'completato', 'annullato'].map(s =>
          h(
            'button',
            {
              type: 'button',
              class: 'cp-sb ' + STATI[s].c,
              'aria-pressed': String(c.stato === s || (s === 'completato' && c.stato === 'da verificare')),
              onclick: async () => {
                if (s === 'in attesa') {
                  const m = await chiedi('In attesa di cosa?', { valore: c.attesa || '', segnaposto: 'es. «documenti del cliente»', ok: 'Metti in attesa' });
                  if (m == null) return;
                  stato(c.id, s, m);
                } else if (s === 'annullato' || s === 'sospeso') {
                  const m = await chiedi(s === 'annullato' ? 'Perché si annulla?' : 'Perché si sospende?', {
                    sotto: 'Facoltativo: resta nella cronologia.',
                    ok: s === 'annullato' ? 'Annulla il compito' : 'Sospendi',
                  });
                  if (m == null) return;
                  stato(c.id, s, m);
                } else stato(c.id, s);
              },
            },
            s === 'completato' && c.da !== io() ? 'Fatto' : STATI[s].t,
          ),
        ),
      );
      const data = h('input', { type: 'date', class: 'input', value: c.scadenza || '', 'aria-label': 'Scadenza' }),
        ora = h('input', { type: 'time', class: 'input', value: c.ora || '', 'aria-label': 'Ora' });
      const cambiaData = async () => {
        if ((data.value || null) === (c.scadenza || null) && (ora.value || null) === (c.ora || null)) return;
        const m = c.scadenza
          ? await chiedi('Perché cambia la scadenza?', {
              sotto: 'Facoltativo: resta nella cronologia, così si sa perché è stata rimodulata.',
              segnaposto: 'es. «il cliente manda i documenti lunedì»',
              ok: 'Cambia la scadenza',
            })
          : '';
        if (m == null) {
          data.value = c.scadenza || '';
          ora.value = c.ora || '';
          return;
        }
        cambia(c.id, { scadenza: data.value || null, ora: ora.value || null }, { motivo: m });
      };
      data.addEventListener('change', cambiaData);
      ora.addEventListener('change', cambiaData);
      const prio = h(
        'select',
        { class: 'input', 'aria-label': 'Priorità' },
        Object.entries(PRIO).map(([k, t]) => h('option', { value: k, selected: c.priorita === k }, t)),
      );
      prio.addEventListener('change', () => cambia(c.id, { priorita: prio.value }));
      const descr = h('textarea', { class: 'input cp-descr', rows: 4, maxlength: 8000, placeholder: 'Aggiungi i dettagli…', 'aria-label': 'Descrizione' });
      descr.value = c.descr || '';
      descr.addEventListener('change', () => cambia(c.id, { descr: descr.value }));
      const nuovoPasso = h('input', { class: 'input', placeholder: 'Aggiungi un passo e premi Invio', 'aria-label': 'Nuovo passo' });
      nuovoPasso.addEventListener('keydown', e => {
        if (e.key === 'Enter' && nuovoPasso.value.trim()) {
          passo(c.id, nuovoPasso.value);
          nuovoPasso.value = '';
        }
      });
      const pick = h('input', {
        type: 'file',
        multiple: true,
        hidden: true,
        onchange: () => {
          allega(c.id, [...pick.files]);
          pick.value = '';
        },
      });
      const com = h('textarea', { class: 'input', rows: 2, maxlength: 4000, placeholder: 'Scrivi un commento (Invio per mandare)', 'aria-label': 'Commento' });
      com.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (com.value.trim()) {
            commenta(c.id, com.value);
            com.value = '';
          }
        }
      });
      const persone = (c.a || []).length ? c.a : [c.da];
      return [
        ...banner,
        h('div', { class: 'cp-det-h' }, tit),
        statoBtns,
        c.stato === 'in attesa' && c.attesa ? h('p', { class: 'small muted' }, 'In attesa di: ' + c.attesa) : null,
        h(
          'div',
          { class: 'cp-det-g' },
          h('label', { class: 'cp-f' }, h('span', {}, 'Scadenza'), h('div', { class: 'row' }, data, ora)),
          h('label', { class: 'cp-f' }, h('span', {}, 'Priorità'), prio),
          h(
            'div',
            { class: 'cp-f' },
            h('span', {}, 'Chi lo fa'),
            h(
              'div',
              { class: 'row cp-pers' },
              ...persone.map(d =>
                h(
                  'span',
                  { class: 'cp-pchip' },
                  avv(d),
                  nomeDi(d),
                  c.risposte?.[d]
                    ? h(
                        'small',
                        { class: 'muted' },
                        ' · ' +
                          ({ accetto: 'ha accettato', proposta: "propone un'altra data", rifiuto: 'non può', respinta: 'proposta respinta' }[
                            c.risposte[d].tipo
                          ] || ''),
                      )
                    : null,
                ),
              ),
              c.da === io() && rete() && Rete.altri().length
                ? h('button', { type: 'button', class: 'btn sm ghost', onclick: () => riassegna(c) }, altri(c).length ? 'Cambia' : 'Assegna a un collega')
                : null,
            ),
          ),
          h(
            'div',
            { class: 'cp-f' },
            h('span', {}, altri(c).length ? 'Dato da' : 'Creato'),
            h(
              'div',
              { class: 'row cp-pers' },
              altri(c).length ? h('span', { class: 'cp-pchip' }, avv(c.da), nomeDi(c.da)) : null,
              h('small', { class: 'muted' }, new Date(c.creato).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })),
            ),
          ),
          c.ricorrenza ? h('div', { class: 'cp-f' }, h('span', {}, 'Si ripete'), h('span', {}, descriviRic(c.ricorrenza))) : null,
        ),
        h('div', { class: 'cp-f' }, h('span', {}, 'Descrizione'), descr),
        h(
          'div',
          { class: 'cp-f' },
          h('span', {}, `Passi${c.passi.length ? ` (${c.passi.filter(p => p.fatto).length} di ${c.passi.length})` : ''}`),
          h(
            'div',
            { class: 'cp-passi' },
            c.passi.map(p =>
              h(
                'div',
                { class: 'cp-passo' + (p.fatto ? ' fatto' : '') },
                h('label', {}, h('input', { type: 'checkbox', checked: p.fatto, onchange: () => spunta(c.id, p.id) }), h('span', {}, p.t)),
                iconBtn('x', 'Togli il passo', () => togliPasso(c.id, p.id)),
              ),
            ),
          ),
          nuovoPasso,
        ),
        h(
          'div',
          { class: 'cp-f' },
          h('span', {}, 'Allegati'),
          h(
            'div',
            { class: 'cp-all' },
            c.allegati.map(a =>
              h(
                'div',
                { class: 'cp-alleg' },
                ic('file', 16),
                h('span', { class: 'cp-alleg-n', title: a.nome }, a.nome),
                h('small', { class: 'muted' }, Rete?.peso ? Rete.peso(a.size) : ''),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn sm',
                    'aria-label': 'Scarica ' + a.nome,
                    onclick: async () => {
                      const f = await file(c, a);
                      if (!f) return toast('Il file non è ancora arrivato su questo computer: riprova tra poco', 'error');
                      download(f, a.nome, a.tipo || f.type || 'application/octet-stream');
                    },
                  },
                  ic('download', 14),
                ),
                /\.pdf$/i.test(a.nome)
                  ? h(
                      'button',
                      {
                        type: 'button',
                        class: 'btn sm',
                        'aria-label': 'Apri ' + a.nome + ' in file360',
                        onclick: async () => {
                          const f = await file(c, a);
                          if (!f) return toast('Il file non è ancora arrivato su questo computer', 'error');
                          mref.close();
                          handoff('modifica', [f instanceof File ? f : new File([f], a.nome, { type: 'application/pdf' })]);
                        },
                      },
                      'Apri',
                    )
                  : null,
              ),
            ),
          ),
          h('button', { type: 'button', class: 'btn sm', onclick: () => pick.click() }, ic('clip', 14), 'Allega file'),
          pick,
        ),
        h(
          'div',
          { class: 'cp-f' },
          h('span', {}, 'Commenti'),
          h(
            'div',
            { class: 'cp-com' },
            c.commenti.map(k =>
              h(
                'div',
                { class: 'cp-c' },
                avv(k.chi),
                h(
                  'div',
                  {},
                  h('b', {}, nomeDi(k.chi)),
                  h(
                    'small',
                    { class: 'muted' },
                    ' ' + new Date(k.t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
                  ),
                  h('p', {}, k.testo),
                ),
              ),
            ),
          ),
          com,
        ),
        h(
          'details',
          { class: 'cp-storia' },
          h('summary', {}, `Cronologia (${c.storia.length})`),
          h(
            'ol',
            {},
            [...c.storia]
              .reverse()
              .map(v =>
                h(
                  'li',
                  {},
                  h(
                    'small',
                    { class: 'muted' },
                    new Date(v.t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · ',
                  ),
                  racconta(v),
                ),
              ),
          ),
        ),
        h(
          'div',
          { class: 'row cp-az' },
          dato(c) && APERTI.includes(c.stato)
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm',
                  onclick: () => {
                    commenta(c.id, '⏰ Promemoria: come procede?');
                    toast('Promemoria mandato');
                  },
                },
                ic('bell', 14),
                'Sollecita',
              )
            : null,
          h('button', { type: 'button', class: 'btn sm ghost', onclick: () => copia(c) }, ic('copy', 14), 'Copia'),
          c.da === io() || !altri(c).length
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'btn sm danger-ghost',
                  onclick: async () => {
                    if (
                      !(await conferma(
                        'Eliminare il compito?',
                        altri(c).length
                          ? 'Sparisce anche per i colleghi a cui l’hai assegnato. Se è solo da chiudere, segnalo fatto o annullato.'
                          : 'Non si può annullare.',
                        'Elimina',
                        true,
                      ))
                    )
                      return;
                    try {
                      await elimina(c.id);
                    } catch (e) {
                      return toast(e.message, 'error');
                    }
                    mref.close();
                    disegna();
                  },
                },
                'Elimina',
              )
            : null,
          h('button', { type: 'button', class: 'btn sm primary', 'data-autofocus': '', onclick: () => mref.close() }, 'Chiudi'),
        ),
      ];
    }
    ridisegna();
    mref = modal(corpo, {
      width: 760,
      label: 'Compito',
      onClose: () => {
        off();
        disegna();
        badge();
      },
    });
  }
  function racconta(v) {
    const chi = nomeDi(v.chi),
      dd = x => (x && x[0] ? daISO(x[0]).toLocaleDateString('it-IT') + (x[1] ? ' ' + x[1] : '') : 'nessuna');
    switch (v.cosa) {
      case 'creato':
        return `${chi} ha creato il compito` + ((v.a || []).length ? ` per ${(v.a || []).map(nomeDi).join(', ')}` : '');
      case 'rimodulato':
        return `${chi} ha rimodulato la scadenza: da ${dd(v.da)} a ${dd(v.a)}` + (v.motivo ? ` — «${v.motivo}»` : '');
      case 'stato':
        return `${chi}: da «${STATI[v.da]?.t || v.da}» a «${STATI[v.a]?.t || v.a}»` + (v.motivo ? ` — «${v.motivo}»` : '');
      case 'modificato':
        return `${chi} ha modificato ${(v.campi || []).map(k => ({ titolo: 'il titolo', descr: 'la descrizione', priorita: 'la priorità', tag: 'le etichette', ricorrenza: 'la ripetizione' })[k] || k).join(', ')}`;
      case 'assegnato':
        return `${chi} l'ha assegnato a ${(v.a || []).map(nomeDi).join(', ') || 'sé'}`;
      case 'accettato':
        return `${chi} ha accettato`;
      case 'proposta':
        return `${chi} ha proposto ${v.scadenza ? daISO(v.scadenza).toLocaleDateString('it-IT') : "un'altra data"}` + (v.motivo ? ` — «${v.motivo}»` : '');
      case 'proposta respinta':
        return `${chi} ha tenuto la scadenza`;
      case 'rifiutato':
        return `${chi} non può farlo` + (v.motivo ? ` — «${v.motivo}»` : '');
      case 'allegato':
        return `${chi} ha allegato ${(v.nomi || []).join(', ')}`;
      default:
        return `${chi}: ${v.cosa}`;
    }
  }
  function proponi(c) {
    let mref = null;
    const data = h('input', { type: 'date', class: 'input', value: c.scadenza || '', 'aria-label': 'Nuova scadenza' }),
      ora = h('input', { type: 'time', class: 'input', value: c.ora || '', 'aria-label': 'Ora' }),
      mot = h('input', { class: 'input', maxlength: 300, placeholder: 'Perché (es. «aspetto i documenti dal cliente»)', 'aria-label': 'Motivo' });
    mref = modal(
      h(
        'div',
        { class: 'cp-mod' },
        h('h3', {}, "Proponi un'altra scadenza"),
        h('p', { class: 'small muted' }, `La vede ${nomeDi(c.da)}, che può accettarla o tenere la data.`),
        h('div', { class: 'cp-f2' }, h('label', { class: 'cp-f' }, h('span', {}, 'Scadenza'), data), h('label', { class: 'cp-f' }, h('span', {}, 'Ora'), ora)),
        h('label', { class: 'cp-f' }, h('span', {}, 'Motivo'), mot),
        h(
          'div',
          { class: 'row cp-az' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => mref.close() }, 'Annulla'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn primary',
              onclick: async () => {
                if (!data.value) return data.focus();
                await rispondi(c.id, 'proposta', { scadenza: data.value, ora: ora.value || null, motivo: mot.value });
                mref.close();
                toast('Proposta mandata a ' + nomeDi(c.da));
              },
            },
            'Manda la proposta',
          ),
        ),
      ),
      { width: 460, label: "Proponi un'altra scadenza" },
    );
  }
  function riassegna(c) {
    let mref = null;
    const membri = rete() ? Rete.altri() : [];
    const chi = membri.map(m =>
      h('label', { class: 'cp-chk' }, h('input', { type: 'checkbox', value: m.d, checked: (c.a || []).includes(m.d) }), avv(m.d), m.nome),
    );
    mref = modal(
      h(
        'div',
        { class: 'cp-mod' },
        h('h3', {}, 'Chi lo fa'),
        h(
          'div',
          { class: 'cp-chi-l' },
          h('label', { class: 'cp-chk' }, h('input', { type: 'checkbox', value: io(), checked: (c.a || []).includes(io()) }), avv(io()), 'Io'),
          chi,
        ),
        h(
          'div',
          { class: 'row cp-az' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => mref.close() }, 'Annulla'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn primary',
              onclick: async () => {
                const a = [...mref.box.querySelectorAll('input:checked')].map(i => i.value),
                  prima = altri(c);
                const nuovoA = a.filter(d => d !== io());
                c.risposte = Object.fromEntries(Object.entries(c.risposte || {}).filter(([d]) => a.includes(d) && !['rifiuto'].includes(c.risposte[d].tipo)));
                await cambia(c.id, { a });
                const tolti = prima.filter(d => !partecipanti(c).includes(d));
                for (const d of tolti) Rete.mandaCompito(d, { compito: { ...c } }).catch(() => {}); // chi è stato tolto lo sa (e lo toglie dalla sua lista)
                mref.close();
                toast(nuovoA.length ? 'Assegnato a ' + nuovoA.map(nomeDi).join(', ') : 'Ora è un tuo compito');
              },
            },
            'Salva',
          ),
        ),
      ),
      { width: 460, label: 'Chi lo fa' },
    );
  }
  async function copia(c) {
    const t = [
      `${c.titolo}`,
      c.scadenza ? `Scadenza: ${daISO(c.scadenza).toLocaleDateString('it-IT')}${c.ora ? ' ' + c.ora : ''}` : null,
      `Stato: ${STATI[c.stato]?.t}`,
      (c.a || []).length ? `Lo fa: ${c.a.map(nomeDi).join(', ')}` : null,
      c.descr ? '\n' + c.descr : null,
      c.passi.length ? '\n' + c.passi.map(p => (p.fatto ? '☑ ' : '☐ ') + p.t).join('\n') : null,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      const x = h('textarea');
      x.value = t;
      document.body.append(x);
      x.select();
      try {
        document.execCommand('copy');
      } finally {
        x.remove();
      }
    }
    toast('Compito copiato');
  }
  const on = f => (ascolta.add(f), () => ascolta.delete(f));
  return {
    leggi,
    prossima,
    crea,
    cambia,
    stato,
    passo,
    spunta,
    commenta,
    rispondi,
    decidi,
    elimina,
    allega,
    lista,
    ricevi,
    vista,
    dettaglio,
    avvia,
    badge,
    promemoria,
    on,
    STATI,
    _quando: quando,
  };
})();
