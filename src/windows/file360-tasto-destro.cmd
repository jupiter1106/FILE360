@echo off
rem file360: aggiunge (o toglie) la voce "file360" nel menu del tasto destro sugli archivi .zip di Esplora file.
rem Scrive solo nel registro del tuo utente (HKCU), non chiede permessi di amministratore, non scarica nulla.
rem Il resto del file e' lo script PowerShell che fa il lavoro: puoi leggerlo con il Blocco note.
setlocal
set "F360_SCRIPT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText($env:F360_SCRIPT); iex $s.Substring($s.LastIndexOf('#==PS==#'))"
exit /b

#==PS==#
$ErrorActionPreference = 'Stop'
try { $Host.UI.RawUI.WindowTitle = 'file360 - tasto destro sugli ZIP' } catch { }
function Scrivi([string]$t, [string]$c = 'Gray') { Write-Host $t -ForegroundColor $c }
function ScriviIcona([string]$f, [string]$b) { [IO.File]::WriteAllBytes($f, [Convert]::FromBase64String($b)) }
function Fine { Scrivi ''; Read-Host 'Premi Invio per chiudere' | Out-Null; exit }

$HK = [Microsoft.Win32.Registry]::CurrentUser
$CLASSI = 'Software\Classes'
$MENU = "$CLASSI\SystemFileAssociations\.zip\shell\file360"
$DATI = Join-Path $env:LOCALAPPDATA 'file360\tasto-destro'
$ICO = Join-Path $DATI 'icone'
# le icone dei formati (un foglio con PDF, DOC, ZIP... in viola) e il formato di ogni estensione: le scrive build.py
#==ICONE==#
# le voci: chiave (ordina il menu), testo, azione passata a file360
$VOCI = @(
  @('1qui', 'Estrai qui', 'qui'),
  @('2cartella', 'Estrai in una cartella con il nome dello ZIP', 'cartella'),
  @('3scegli', 'Estrai con le tue scelte...', 'scegli'),
  @('4vedi', 'Visualizza il contenuto', 'vedi')
)

Scrivi ''
Scrivi '  file360 - comandi nel tasto destro sugli archivi ZIP' 'Cyan'
Scrivi '  ----------------------------------------------------' 'DarkCyan'
Scrivi ''

function Togli {
  try { $HK.DeleteSubKeyTree($MENU, $false) } catch { }
  # le icone di prima sui tipi di file (quelle che c'erano prima di questo script)
  $orig = Join-Path $ICO 'originali.txt'
  if (Test-Path -LiteralPath $orig) {
    foreach ($r in [IO.File]::ReadAllLines($orig)) { $i = $r.IndexOf('='); if ($i -lt 1) { continue }
      $k = $HK.CreateSubKey("$CLASSI\" + $r.Substring(0, $i) + '\DefaultIcon'); $v = $r.Substring($i + 1)
      if ($v) { $k.SetValue('', $v) } else { try { $k.DeleteValue('') } catch { } }; $k.Close() }
  }
  if (Test-Path -LiteralPath $DATI) { Remove-Item -LiteralPath $DATI -Recurse -Force -ErrorAction SilentlyContinue }
}

if ($HK.OpenSubKey($MENU)) {
  Scrivi '  La voce "file360" e'' gia'' nel menu del tasto destro.'
  Scrivi ''
  Scrivi '    1  Aggiornala (dopo aver reinstallato file360 o cambiato browser)'
  Scrivi '    2  Toglila dal menu'
  Scrivi '    3  Esci senza cambiare nulla'
  Scrivi ''
  $s = Read-Host '  Scegli 1, 2 o 3'
  if ($s -eq '2') { Togli; Scrivi ''; Scrivi '  Fatto: la voce "file360" non c''e'' piu'' nel menu del tasto destro.' 'Green'; Fine }
  if ($s -ne '1') { Fine }
}

# il comando con cui Windows apre gli ZIP con l'app file360 installata (quello di "Apri con > file360"):
# lo scrive Chrome o Edge quando installi file360 e gli permetti di aprire i file
function Testo($k, $v = '') { try { $x = $HK.OpenSubKey($k); if ($x) { $r = $x.GetValue($v); $x.Close(); return [string]$r } } catch { }; return '' }
# l'identita' con cui Chrome ed Edge registrano un'app installata: l'impronta SHA-256 del suo indirizzo, in lettere a-p.
# Cosi' si sceglie proprio file360 di questo sito, anche se sul computer c'e' una vecchia installazione con lo stesso nome
# (che aprirebbe la sua pagina iniziale senza sapere cosa fare)
$SITI = @('https://file360.vercel.app/')
function AppId([string]$u) {
  $h = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($u)); $s = ''
  foreach ($b in $h[0..15]) { $s += [char](97 + ($b -shr 4)); $s += [char](97 + ($b -band 15)) }
  return $s
}
$GIUSTI = @($SITI | ForEach-Object { AppId $_ })
function ComandoDi($progid) {
  $c = Testo "$CLASSI\$progid\shell\open\command"
  if (-not $c -or $c -notmatch '--app-id=([a-p]{32})') { return $null }
  $id = $Matches[1]
  $nomi = @($c, (Testo "$CLASSI\$progid"), (Testo "$CLASSI\$progid\Application" 'ApplicationName'), (Testo "$CLASSI\$progid\Application" 'ApplicationDescription'))
  if (($GIUSTI -contains $id) -or (($nomi -join ' ') -match 'file360')) { return [pscustomobject]@{ P = $progid; Cmd = $c; Id = $id; Giusta = ($GIUSTI -contains $id); Zip = $false } }
  return $null
}
# tutte le installazioni di file360: prima quelle in "Apri con" per i .zip, poi le altre app registrate
$trovate = @()
$ow = $HK.OpenSubKey("$CLASSI\.zip\OpenWithProgids")
if ($ow) { foreach ($p in $ow.GetValueNames()) { $c = ComandoDi $p; if ($c) { $c.Zip = $true; $trovate += $c } }; $ow.Close() }
Scrivi '  Cerco file360 tra le app installate...' 'DarkGray'
$cl = $HK.OpenSubKey($CLASSI)
if ($cl) { foreach ($p in $cl.GetSubKeyNames()) { if ($p.StartsWith('.')) { continue }; $c = ComandoDi $p; if ($c -and -not ($trovate | Where-Object { $_.P -eq $c.P })) { $trovate += $c } }; $cl.Close() }
$scelta = $trovate | Where-Object { $_.Giusta -and $_.Zip } | Select-Object -First 1
if (-not $scelta) { $scelta = $trovate | Where-Object { $_.Giusta } | Select-Object -First 1 }
if (-not $scelta) { $scelta = $trovate | Where-Object { $_.Zip } | Select-Object -First 1 }
if (-not $scelta) { $scelta = $trovate | Select-Object -First 1 }
if (-not $scelta) {
  Scrivi '  Non trovo file360 installata su questo computer con il permesso di aprire gli ZIP.' 'Yellow'
  Scrivi ''
  Scrivi '  1. Apri file360 in Chrome o Edge e installala (pulsante "Installa l''app" in alto).'
  Scrivi '  2. Fai clic destro su un file .zip > Apri con > file360, e consenti quando te lo chiede.'
  Scrivi '  3. Poi avvia di nuovo questo file.'
  Fine
}
$cmd = $scelta.Cmd
$nascosta = -not $scelta.Zip
$altre = @($trovate | Where-Object { $_.Id -ne $scelta.Id } | ForEach-Object { $_.Id } | Select-Object -Unique)
if (-not $scelta.Giusta) {
  Scrivi '  Attenzione: la file360 installata qui non e'' quella del sito attuale' 'Yellow'
  Scrivi ('  (' + ($SITI -join ', ') + '): le voci potrebbero aprire solo la sua pagina iniziale.') 'Yellow'
  Scrivi '  Apri il sito, installa l''app da li'' e avvia di nuovo questo file.' 'Yellow'
  Scrivi ''
}

# il programma che avvia l'app (per l'icona della voce)
$exe = if ($cmd -match '^\s*"([^"]+)"') { $Matches[1] } else { ($cmd -split '\s+')[0] }

# per ogni azione un piccolo file-segnale: Windows lo passa a file360 insieme allo ZIP e la finestra sa cosa fare.
# Ha l'estensione .zip, cosi' Chrome o Edge lo consegnano sempre insieme all'archivio (un'estensione propria,
# usata dalla prima versione di questo script, poteva far aprire solo la pagina iniziale di file360)
New-Item -ItemType Directory -Force -Path $DATI | Out-Null
Togli
New-Item -ItemType Directory -Force -Path $DATI | Out-Null
$k = $HK.CreateSubKey($MENU)
$k.SetValue('MUIVerb', 'file360')
$k.SetValue('SubCommands', '')
if (Test-Path -LiteralPath $exe) { $k.SetValue('Icon', "`"$exe`",0") }
foreach ($v in $VOCI) {
  $segnale = Join-Path $DATI ($v[2] + '.f360.zip')
  [IO.File]::WriteAllText($segnale, '{"azione":"' + $v[2] + '"}')
  $file = '"%1" "' + $segnale + '"'
  if ($cmd -match '"%1"') { $riga = $cmd.Replace('"%1"', $file) }
  elseif ($cmd -match '%1') { $riga = $cmd.Replace('%1', $file) }
  else { $riga = $cmd + ' ' + $file }
  $s = $k.CreateSubKey('shell\' + $v[0])
  $s.SetValue('MUIVerb', $v[1])
  $c = $s.CreateSubKey('command'); $c.SetValue('', $riga); $c.Close(); $s.Close()
}
$k.Close()

# le icone dei formati sui tipi di file che si aprono con file360: in Esplora file, al posto del foglio bianco, un foglio
# con il formato scritto in viola (PDF, DOC, ZIP...). Le icone di prima si annotano e tornano togliendo la voce (scelta 2)
$conIcona = 0
if ($ICONE.Count) {
  New-Item -ItemType Directory -Force -Path $ICO | Out-Null
  # le icone di prima gia' annotate (se lo script si avvia di nuovo restano quelle originali, non le nostre)
  $orig = Join-Path $ICO 'originali.txt'; $prima = [ordered]@{}
  if (Test-Path -LiteralPath $orig) { foreach ($r in [IO.File]::ReadAllLines($orig)) { $i = $r.IndexOf('='); if ($i -gt 0) { $prima[$r.Substring(0, $i)] = $r.Substring($i + 1) } } }
  foreach ($r in @($trovate | Where-Object { $_.Id -eq $scelta.Id })) {
    $conta = @{}
    foreach ($e in $FORMATI.Keys) { $o = $HK.OpenSubKey("$CLASSI\$e\OpenWithProgids"); if ($o) { if ($o.GetValueNames() -contains $r.P) { $f = $FORMATI[$e]; $conta[$f] = 1 + [int]$conta[$f] }; $o.Close() } }
    # solo se tutti i formati di questo tipo sono uno stesso formato (Chrome registra un tipo per ogni gruppo del sito)
    if ($conta.Count -ne 1) { continue }
    $f = @($conta.Keys)[0]
    $file = Join-Path $ICO ($f + '.ico')
    if (-not (Test-Path -LiteralPath $file)) { ScriviIcona $file $ICONE[$f] }
    if (-not $prima.Contains($r.P)) { $prima[$r.P] = Testo "$CLASSI\$($r.P)\DefaultIcon" }
    $d = $HK.CreateSubKey("$CLASSI\$($r.P)\DefaultIcon"); $d.SetValue('', $file); $d.Close(); $conIcona++
  }
  if ($prima.Count) { [IO.File]::WriteAllLines($orig, [string[]]@($prima.Keys | ForEach-Object { $_ + '=' + $prima[$_] })) }
  # Esplora file rilegge le icone subito
  try { Add-Type -Namespace F360 -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, int f, System.IntPtr a, System.IntPtr b);'; [F360.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero) } catch { }
}

Scrivi '  Fatto! Fai clic destro su un file .zip: trovi "file360" con' 'Green'
foreach ($v in $VOCI) { Scrivi ('     - ' + $v[1]) 'Green' }
Scrivi ''
if ($conIcona) { Scrivi '  I file che apri con file360 hanno ora un''icona con il formato in viola (PDF, DOC, ZIP...).' 'Green' }
Scrivi '  Su Windows 11 la voce e'' in "Mostra altre opzioni" (o Maiusc + clic destro).' 'DarkGray'
Scrivi '  Se file360 e'' aperta, chiudila e riaprila una volta: cosi'' si aggiorna.' 'DarkGray'
if ($nascosta) {
  Scrivi ''
  Scrivi '  Nota: file360 non compare ancora in "Apri con" per gli ZIP. Se la voce apre solo' 'Yellow'
  Scrivi '  la pagina iniziale: clic destro su un .zip > Apri con > file360 (e consenti), poi riprova.' 'Yellow'
}
if ($altre.Count -gt 0) {
  Scrivi ''
  Scrivi ('  Su questo computer ci sono altre ' + $altre.Count + ' installazioni di file360 (vecchie): non le uso.') 'Yellow'
  Scrivi '  Se in "Apri con" vedi piu'' di un file360, togli quelle vecchie (Chrome: chrome://apps,' 'Yellow'
  Scrivi '  clic destro sull''icona > Rimuovi da Chrome; Edge: edge://apps).' 'Yellow'
}
Scrivi '  Per toglierla: avvia di nuovo questo file e scegli 2.' 'DarkGray'
Fine
