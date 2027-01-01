#!/usr/bin/env python3
"""Batteria prima di ogni pubblicazione: build, suite, banchi, stress, revisione — le stesse prove di sempre, in parallelo.

Uso:  python3 tools/batteria.py [cartella dei log] [--paralleli N] [--senza-base] [--mirata prova …]
      (di solito attraverso  bash tools/batteria.sh …)

- Completa (predefinita): tutte le prove. Si fa una volta, alla fine, prima di pubblicare.
- --mirata ui:Privacy scoperta novita: build + controlli del codice + solo le prove indicate (per «ui» anche un filtro
  sul nome dopo i due punti). Serve mentre si lavora: dice in pochi minuti se ciò che si è toccato regge.
  «--mirata misure» rifà il banco di misura nel browser (test/misure): tempi, memoria, primo tocco.
- Il banco di misura: le misure deterministiche (peso, codice, stile, repository) subito dopo la build, quelle nel
  browser alla fine, da sole a macchina ferma; peggioramenti oltre la tolleranza di test/misure/metriche.js = rossa.
- Tempi confrontati con main (18/12/2026): la batteria compila main a parte (tools/base-main.sh) e la usa come base:
  la prova «perf» misura ramo e main alternati sulla stessa macchina e passa se il ramo non è più lento di main (oltre il
  15%); il banco di misura nel browser (--base) fa lo stesso e confronta i tempi con main misurato ora, non con il
  riferimento fisso. Così il rosso resta solo per un peggioramento vero, anche su una macchina lenta. PERF_BASE=… usa una
  base già pronta; --senza-base torna alle soglie fisse (e la base non serve quando il ramo è main stesso).

Come resta affidabile pur andando in parallelo:
- ogni prova gira com'è (stesso comando, stessi tempi massimi); la suite ui è divisa in parti (PARTE=k/n) che
  insieme fanno tutte le sue prove; le prove con un server locale usano porte in intervalli separati;
- una prova che fallisce mentre le altre girano viene rifatta da sola, alla fine. Se da sola è verde lo si scrive
  («verde solo da sola»: lentezza dovuta al carico, non un errore del prodotto); se fallisce ancora la batteria è rossa.
- le prove di tempi (DA_SOLE: perf, rete_stress, spazio-tempi) girano sempre da sole, dopo le altre: in parallelo cadevano per il carico.
Ultima riga: «BATTERIA VERDE…» oppure «BATTERIA ROSSA: <prove fallite>». Esce con 0 solo se è tutto verde.
"""
import json, os, re, signal, subprocess, sys, time, pathlib, threading
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = pathlib.Path(__file__).resolve().parent.parent
os.chdir(ROOT)
TEMPI = pathlib.Path.home() / '.cache' / 'file360-batteria.json'   # durate dell'ultimo giro: si parte dalle più lunghe

# prove che non vanno in contemporanea tra loro (stessa catena = una dopo l'altra): la rete dello studio e il suo
# giro col ponte MQTT e il suo stress test si disturbano se girano insieme, da soli sono stabili
CATENA = {'rete': 'rete', 'ponte': 'rete', 'rete_stress': 'rete', 'compiti': 'rete', 'chat': 'rete', 'chat-ponte': 'rete'}
# prove di tempi (soglie in millisecondi): con le altre in corso misurano il carico della macchina, non il prodotto, e
# cadevano sempre per poi passare da sole; girano da sole, subito dopo le altre
DA_SOLE = {'perf', 'rete_stress', 'spazio-tempi'}
PARTI_SPORCO = 3   # testo_sporco: 310 prove indipendenti, divise in parti come ui
SUITE = ['spazio', 'fusione', 'passaggi', 'rifatti', 'altrifile', 'ricettequi', 'commenti', 'raccogli', 'matita', 'pro', 'novita', 'scoperta', 'csp', 'pwa', 'search', 'rete', 'compiti', 'chat', 'perf', 'scene', 'segnala', 'schermo', 'firme', 'zip', 'apri', 'installa', 'cartella', 'tastodestro', 'finestre']
BANCHI = ['vendite_bench', 'incassi_autentica_bench', 'rilevaai_bench', 'leggicontratto_bench', 'daticontratto_bench', 'seconda_bench']


def prove(parti_ui, mirate=None):
    """Elenco delle prove: (nome, comando, variabili in più, tempo massimo in secondi, controllo extra sul log)."""
    tutte = []
    filtro_ui = {m.split(':', 1)[1] for m in (mirate or []) if m.startswith('ui:')}
    for k in range(parti_ui):
        arg = [next(iter(filtro_ui))] if len(filtro_ui) == 1 else []
        tutte.append((f'ui-{k + 1}di{parti_ui}', ['node', 'test/suite/ui.test.js', *arg], {'PARTE': f'{k}/{parti_ui}'}, 3600, None))
    tutte += [(t, ['node', f'test/suite/{t}.test.js'], {}, 3600, None) for t in SUITE]
    # la prova di tempi di «spazio» (nome che comincia con «prestazioni») gira a parte, da sola: vedi DA_SOLE
    for i, p in enumerate(tutte):
        if p[0] == 'spazio': tutte[i] = (*p[:2], {'TEMPI_A_PARTE': '1'}, *p[3:])
    tutte.append(('spazio-tempi', ['node', 'test/suite/spazio.test.js', 'prestazioni:'], {}, 900, None))
    tutte.append(('ponte', ['node', 'test/suite/rete.test.js'], {'PONTE': '1'}, 900, None))
    tutte.append(('chat-ponte', ['node', 'test/suite/chat.test.js'], {'PONTE': '1'}, 900, None))
    tutte.append(('core', ['node', '--test', 'test/rete_core.test.mjs', 'test/rete_vercel.test.mjs'], {}, 900, None))
    tutte += [(b, ['node', f'test/bench/{b}.js'], {}, 1800, None) for b in BANCHI]
    tutte.append(('veri', ['node', 'test/bench/veri_bench.js', '--controlla'], {}, 1800, None))   # documenti veri e pubblici: OCR, Word, Excel
    tutte.append(('rete_stress', ['node', 'test/stress/rete_stress.js'], {}, 2400, None))
    tutte += [(f'testo_sporco-{k + 1}di{PARTI_SPORCO}', ['node', 'test/stress/testo_sporco.js'], {'PARTE': f'{k}/{PARTI_SPORCO}'}, 2400, None) for k in range(PARTI_SPORCO)]
    tutte.append(('revisione', ['node', 'test/revisione_24.js'], {}, 1800, 'tutti superati'))
    if mirate is None: return tutte
    nomi = {m.split(':', 1)[0] for m in mirate}
    sconosciute = nomi - {'ui', 'testo_sporco', 'misure'} - {n for n, *_ in tutte}
    if sconosciute: sys.exit('prove sconosciute: ' + ', '.join(sorted(sconosciute)))
    if len(filtro_ui) > 1: sys.exit('per «ui» un solo filtro alla volta')
    return [p for p in tutte if p[0] in nomi or any(p[0].startswith(g + '-') and g in nomi for g in ('ui', 'testo_sporco'))]


def esegui(nome, cmd, env, limite, cerca, out, suffisso=''):
    """Esegue una prova nel suo gruppo di processi (alla scadenza si chiude anche il browser). → (verde, secondi)"""
    log = out / f'{nome}{suffisso}.log'
    t0 = time.time()
    with open(log, 'w') as f:
        p = subprocess.Popen(cmd, stdout=f, stderr=subprocess.STDOUT, env={**os.environ, **env}, start_new_session=True)
        ATTIVI.add(p)
        try: rc = p.wait(timeout=limite)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid, signal.SIGKILL); p.wait(); rc = 124
            f.write(f'\n[batteria] tempo massimo di {limite} s superato\n')
        finally: ATTIVI.discard(p)
        try: os.killpg(p.pid, signal.SIGKILL)   # niente processi rimasti (server locali, browser)
        except ProcessLookupError: pass
    verde = rc == 0 and (not cerca or cerca in log.read_text('utf-8', 'replace'))
    return verde, time.time() - t0, rc


def sequenze_vietate():
    """Dentro i <script> eseguibili non devono comparire «<!--» né «</script» (solo la chiusura del tag stesso)."""
    cattivi = []
    for f in [pathlib.Path('dist/file360.html'), *pathlib.Path('dist/sito').rglob('*.js'), *pathlib.Path('src').rglob('*.js')]:
        t = f.read_text('utf-8', 'replace')
        corpi = [m.group(1) for m in re.finditer(r'<script\b[^>]*>(.*?)</script>', t, re.S)] if f.suffix == '.html' else [t]
        if any('<!--' in c or re.search(r'</script', c, re.I) for c in corpi): cattivi.append(str(f))
    return cattivi


def prepara_base(out):
    """Il sito di main compilato a parte (tools/base-main.sh) → cartella dist/sito, o None se il ramo è main o non si può.
    Con PERF_BASE già impostata si usa quella (il suo sito sta accanto a file360.html)."""
    if os.environ.get('PERF_BASE'):
        sito = pathlib.Path(os.environ['PERF_BASE']).resolve().parent / 'sito'
        return str(sito) if (sito / 'index.html').exists() else None
    try:
        subprocess.run(['git', 'fetch', '-q', 'origin', 'main'], timeout=120, check=True)
        if subprocess.run(['git', 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout == subprocess.run(['git', 'rev-parse', 'FETCH_HEAD'], capture_output=True, text=True).stdout: return None
        with open(out / 'base.log', 'w') as f:
            p = subprocess.run(['bash', 'tools/base-main.sh'], stdout=subprocess.PIPE, stderr=f, text=True, timeout=1200)
        if p.returncode: return None
        sito = pathlib.Path(p.stdout.strip().splitlines()[-1]).parent / 'sito'
        return str(sito) if (sito / 'index.html').exists() else None
    except (subprocess.SubprocessError, OSError, IndexError): return None


def rosse_ui(rosse): return any(r.startswith('ui-') for r in rosse)   # una parte rossa ha già prove fallite: il conteggio non aggiunge nulla


ATTIVI = set()
STAMPA = threading.Lock()
def riga(s):
    with STAMPA: print(s, flush=True)
def durata(s): return f'{int(s // 60)} min {int(s % 60):02d} s' if s >= 60 else f'{s:.0f} s'


def main():
    a = sys.argv[1:]
    out = pathlib.Path('/tmp/batteria'); paralleli = 3; parti_ui = 4; mirate = None; con_base = True
    while a:
        x = a.pop(0)
        if x == '--senza-base': con_base = False
        elif x == '--paralleli': paralleli = max(1, int(a.pop(0)))
        elif x == '--parti-ui': parti_ui = max(1, int(a.pop(0)))
        elif x == '--mirata': mirate, a = a, []
        else: out = pathlib.Path(x)
    out.mkdir(parents=True, exist_ok=True)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    rosse, sole, tempi = [], [], {}
    t_inizio = time.time()

    # 0. dati della mappa stradale (fuori da git, fase 4.3): si scaricano solo la prima volta, poi solo se cambiano
    v, s, rc = esegui('mappa', ['node', 'tools/mappa.mjs', 'scarica'], {}, 1800, None, out)
    riga(f"{'✓' if v else '✗'} dati della mappa  ({durata(s)})" + ('' if v else f'  (uscita {rc}, log in {out}/mappa.log)'))
    if not v:
        print('BATTERIA ROSSA: mappa'); return 1
    # 1. build (file unico e sito: «--sito» rifà anche dist/file360.html) e controlli del codice, prima di tutto
    v, s, rc = esegui('build', ['python3', 'build.py', '--sito'], {}, 900, None, out)
    riga(f"{'✓' if v else '✗'} build e sito  ({durata(s)})" + ('' if v else f'  (uscita {rc}, log in {out}/build.log)'))
    if not v:
        print('BATTERIA ROSSA: build'); return 1
    cattivi = sequenze_vietate()
    (out / 'sequenze.log').write_text(''.join(f'sequenza vietata in {c}\n' for c in cattivi))
    riga(('✗ sequenze-vietate: ' + ', '.join(cattivi)) if cattivi else '✓ sequenze-vietate'); rosse += ['sequenze-vietate'] if cattivi else []
    # codice formattato (Prettier, regole in package.json) e import/export dei moduli in ordine
    v, s, rc = esegui('formattazione', ['node', 'tools/build/formatta.js', '--controlla'], {}, 300, None, out)
    riga('✓ formattazione' if v else f'✗ formattazione: node tools/build/formatta.js (log in {out}/formattazione.log)'); rosse += [] if v else ['formattazione']
    v, s, rc = esegui('moduli-es', ['node', 'tools/build/moduli-es.js'], {}, 300, None, out)
    riga('✓ moduli-es' if v else f'✗ moduli-es: import/export da aggiornare (log in {out}/moduli-es.log)'); rosse += [] if v else ['moduli-es']
    v, s, rc = esegui('tokens', ['python3', 'tools/tokens.py'], {}, 300, None, out)
    riga('✓ tokens' if v else f'✗ tokens (log in {out}/tokens.log)'); rosse += [] if v else ['tokens']
    # niente dichiarazioni CSS che la cascata batte sempre (fase 3.0): si tolgono con tools/build/css-ombre.py --scrivi
    v, s, rc = esegui('css-ombre', ['python3', 'tools/build/css-ombre.py', '--controlla'], {}, 300, None, out)
    riga('✓ css-ombre' if v else f'✗ css-ombre: dichiarazioni sempre battute (log in {out}/css-ombre.log)'); rosse += [] if v else ['css-ombre']
    # niente dichiarazioni che un'altra regola degli stessi elementi copre sempre (28/12/2026)
    v, s, rc = esegui('css-superflue', ['python3', 'tools/build/css-superflue.py', '--controlla'], {}, 300, None, out)
    riga('✓ css-superflue' if v else f'✗ css-superflue: python3 tools/build/css-superflue.py --scrivi (log in {out}/css-superflue.log)'); rosse += [] if v else ['css-superflue']
    # niente selettori che non trovano nessun elemento (fase 3.2) né :has() che si possono scrivere come stati (fase 3.4)
    v, s, rc = esegui('css-morte', ['python3', 'tools/build/css-morte.py', '--controlla'], {}, 300, None, out)
    riga('✓ css-morte' if v else f'✗ css-morte: selettori con nomi che il codice non usa (log in {out}/css-morte.log)'); rosse += [] if v else ['css-morte']
    v, s, rc = esegui('css-has', ['python3', 'tools/build/css-has.py', '--controlla'], {}, 300, None, out)
    riga('✓ css-has' if v else f'✗ css-has: :has() da scrivere come stato (log in {out}/css-has.log)'); rosse += [] if v else ['css-has']
    # regole doppie (stesso selettore o stesse dichiarazioni, unibili senza cambiare la cascata): fase 3.2
    v, s, rc = esegui('css-unisci', ['python3', 'tools/build/css-unisci.py', '--controlla'], {}, 300, None, out)
    riga('✓ css-unisci' if v else f'✗ css-unisci: python3 tools/build/css-unisci.py --scrivi (log in {out}/css-unisci.log)'); rosse += [] if v else ['css-unisci']
    # vercel.json (in git, letto da Vercel prima della build) con la CSP di questa build: se è vecchio Vercel non pubblica
    v, s, rc = esegui('vercel-json', ['python3', 'tools/vercel_json.py', 'dist/sito', '--controlla'], {}, 60, None, out)
    riga('✓ vercel.json' if v else f'✗ vercel.json: python3 tools/vercel_json.py (log in {out}/vercel-json.log)'); rosse += [] if v else ['vercel.json']
    # misure deterministiche (peso, codice, stile, repository) contro il riferimento: pochi secondi, sempre
    v, s, rc = esegui('misure-statiche', ['node', 'test/misure/misura.js', '--solo', 'statiche', '--controlla'], {}, 300, None, out)
    riga('✓ misure statiche' if v else f'✗ misure statiche: peggiorate oltre la tolleranza (log in {out}/misure-statiche.log)'); rosse += [] if v else ['misure-statiche']

    # 2. tutte le prove, in parallelo, dalle più lunghe (secondo l'ultimo giro)
    misure = mirate is None or any(m.split(':', 1)[0] == 'misure' for m in mirate)
    if mirate is not None: mirate = [m for m in mirate if m.split(':', 1)[0] != 'misure']
    elenco = prove(parti_ui, mirate) if mirate is None or mirate else []
    # 1b. la base di confronto per i tempi: main compilato a parte, se serve (prova perf o banco di misura nel browser)
    sito_base = None
    if con_base and (misure or any(p[0] == 'perf' for p in elenco)):
        sito_base = prepara_base(out)
        riga(f'✓ base di confronto: main compilato in {pathlib.Path(sito_base).parent}' if sito_base else '· base di confronto: nessuna (il ramo è main, o main non si compila: log in base.log), soglie fisse')
        if sito_base and 'PERF_BASE' not in os.environ: os.environ['PERF_BASE'] = str(pathlib.Path(sito_base).parent / 'file360.html')
    try: prima = json.loads(TEMPI.read_text())
    except Exception: prima = {}
    stima = lambda p: prima.get(p[0], 900 if p[0].startswith('ui-') else 1300 / PARTI_SPORCO if p[0].startswith('testo_sporco-') else 60)
    catene = {}
    for p in elenco:
        if p[0] not in DA_SOLE: catene.setdefault(CATENA.get(p[0], p[0]), []).append(p)   # le prove di una catena vanno una dopo l'altra
    cadute = []
    def catena(ps):
        for p in ps:
            v, s, rc = esegui(*p, out); tempi[p[0]] = s
            if v: riga(f'✓ {p[0]}  ({durata(s)})')
            else: riga(f'… {p[0]} non è passata con le altre in corso ({durata(s)}, uscita {rc}): la rifaccio da sola alla fine'); cadute.append(p)
    with ThreadPoolExecutor(paralleli) as pool:
        for f in as_completed([pool.submit(catena, ps) for ps in sorted(catene.values(), key=lambda ps: -sum(map(stima, ps)))]): f.result()

    # 2b. le prove di tempi, da sole (se cadono si rifanno una volta, come le altre)
    for p in [p for p in elenco if p[0] in DA_SOLE]:
        v, s, rc = esegui(*p, out); tempi[p[0]] = s
        if v: riga(f'✓ {p[0]}  ({durata(s)}, da sola: prova di tempi)')
        else: riga(f'… {p[0]} non è passata da sola ({durata(s)}, uscita {rc}): la rifaccio alla fine'); cadute.append(p)

    # 3. ciò che è caduto si rifà da solo, senza altre prove in corso
    for p in cadute:
        (out / f'{p[0]}.log').rename(out / f'{p[0]}.in-parallelo.log')
        v, s, rc = esegui(*p, out)
        if v: sole.append(p[0]); riga(f'✓ {p[0]}  ({durata(s)}, da sola: con le altre in corso era fallita, log in {out}/{p[0]}.in-parallelo.log)')
        else: rosse.append(p[0]); riga(f'✗ {p[0]} (uscita {rc} anche da sola, log in {out}/{p[0]}.log)')

    # 3b. il banco di misura nel browser (tempi, memoria, primo tocco): da solo, a macchina ferma, altrimenti i tempi
    #     misurerebbero il carico delle altre prove e non il prodotto
    if misure:
        cmd = ['node', 'test/misure/misura.js', '--giri', '3', '--controlla'] + (['--base', sito_base] if sito_base else [])
        v, s, rc = esegui('misure', cmd, {}, 4800 if sito_base else 2400, None, out)
        tempi['misure'] = s
        riga(f'✓ misure  ({durata(s)})' if v else f'✗ misure: peggiorate oltre la tolleranza (log in {out}/misure.log)'); rosse += [] if v else ['misure']

    # 4. le parti di ui insieme devono aver fatto tutte le sue prove (o almeno una, col filtro): niente buchi
    log_ui = [out / f'{n}.log' for n, *_ in elenco if n.startswith('ui-')]
    if log_ui:
        fatte = sum(len(re.findall(r'^  ✓ ', l.read_text('utf-8', 'replace'), re.M)) for l in log_ui)
        attese = len(re.findall(r'^test\(', pathlib.Path('test/suite/ui.test.js').read_text('utf-8'), re.M))
        con_filtro = any(m.startswith('ui:') for m in (mirate or []))
        if (fatte == 0) if con_filtro else (fatte != attese and not rosse_ui(rosse)):
            rosse.append('ui-conteggio'); riga(f'✗ ui: fatte {fatte} prove' + ('' if con_filtro else f' su {attese}') + ' (le parti non le coprono tutte o il filtro non trova nulla)')
        else: riga(f'✓ ui: {fatte} prove' + ('' if con_filtro else f' su {attese}') + f' in {len(log_ui)} parti')

    # le parti di testo_sporco insieme devono aver fatto tutte le prove
    log_sp = [out / f'{n}.log' for n, *_ in elenco if n.startswith('testo_sporco-')]
    if log_sp and not any(r.startswith('testo_sporco-') for r in rosse):
        conti = [re.search(r'^(\d+) prove su (\d+)', l.read_text('utf-8', 'replace'), re.M) for l in log_sp]
        fatte, attese = sum(int(m[1]) for m in conti if m), {int(m[2]) for m in conti if m}
        if None in conti or len(attese) != 1 or fatte != attese.pop():
            rosse.append('testo_sporco-conteggio'); riga(f'✗ testo_sporco: le parti non coprono tutte le prove ({fatte})')
        else: riga(f'✓ testo_sporco: {fatte} prove in {len(log_sp)} parti')

    if mirate is None:
        try: TEMPI.parent.mkdir(parents=True, exist_ok=True); TEMPI.write_text(json.dumps(tempi))
        except OSError: pass
    tot = durata(time.time() - t_inizio)
    if rosse:
        print(f'BATTERIA ROSSA: {" ".join(rosse)}  ({tot})'); return 1
    nota = f'; verdi solo da sole: {", ".join(sole)}' if sole else ''
    print(f'BATTERIA {"MIRATA " if mirate is not None else ""}VERDE  ({tot}{nota})'); return 0


if __name__ == '__main__':
    try: sys.exit(main())
    except (KeyboardInterrupt, SystemExit) as e:
        for p in list(ATTIVI):
            try: os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError: pass
        raise
