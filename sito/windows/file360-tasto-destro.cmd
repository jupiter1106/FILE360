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
function Fine { Scrivi ''; Read-Host 'Premi Invio per chiudere' | Out-Null; exit }

$HK = [Microsoft.Win32.Registry]::CurrentUser
$CLASSI = 'Software\Classes'
$MENU = "$CLASSI\SystemFileAssociations\.zip\shell\file360"
$DATI = Join-Path $env:LOCALAPPDATA 'file360\tasto-destro'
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
function ComandoDi($progid) {
  $c = Testo "$CLASSI\$progid\shell\open\command"
  if (-not $c -or $c -notmatch '--app-id=') { return $null }
  $nomi = @($c, (Testo "$CLASSI\$progid"), (Testo "$CLASSI\$progid\Application" 'ApplicationName'), (Testo "$CLASSI\$progid\Application" 'ApplicationDescription'))
  if (($nomi -join ' ') -match 'file360') { return $c }
  return $null
}
$cmd = $null
$ow = $HK.OpenSubKey("$CLASSI\.zip\OpenWithProgids")
if ($ow) { foreach ($p in $ow.GetValueNames()) { $c = ComandoDi $p; if ($c) { $cmd = $c; break } }; $ow.Close() }
$nascosta = $false
if (-not $cmd) {
  $nascosta = $true
  Scrivi '  Cerco file360 tra le app installate...' 'DarkGray'
  $cl = $HK.OpenSubKey($CLASSI)
  if ($cl) { foreach ($p in $cl.GetSubKeyNames()) { if ($p.StartsWith('.')) { continue }; $c = ComandoDi $p; if ($c) { $cmd = $c; break } } }
}
if (-not $cmd) {
  Scrivi '  Non trovo file360 installata su questo computer con il permesso di aprire gli ZIP.' 'Yellow'
  Scrivi ''
  Scrivi '  1. Apri file360 in Chrome o Edge e installala (pulsante "Installa l''app" in alto).'
  Scrivi '  2. Fai clic destro su un file .zip > Apri con > file360, e consenti quando te lo chiede.'
  Scrivi '  3. Poi avvia di nuovo questo file.'
  Fine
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

Scrivi '  Fatto! Fai clic destro su un file .zip: trovi "file360" con' 'Green'
foreach ($v in $VOCI) { Scrivi ('     - ' + $v[1]) 'Green' }
Scrivi ''
Scrivi '  Su Windows 11 la voce e'' in "Mostra altre opzioni" (o Maiusc + clic destro).' 'DarkGray'
Scrivi '  Se file360 e'' aperta, chiudila e riaprila una volta: cosi'' si aggiorna.' 'DarkGray'
if ($nascosta) {
  Scrivi ''
  Scrivi '  Nota: file360 non compare ancora in "Apri con" per gli ZIP. Se la voce apre solo' 'Yellow'
  Scrivi '  la pagina iniziale: clic destro su un .zip > Apri con > file360 (e consenti), poi riprova.' 'Yellow'
}
Scrivi '  Per toglierla: avvia di nuovo questo file e scegli 2.' 'DarkGray'
Fine
