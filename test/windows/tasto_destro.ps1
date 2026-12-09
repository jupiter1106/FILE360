# Prova dello script del tasto destro (src/windows/file360-tasto-destro.cmd) con un registro di Windows simulato:
# si avvia con pwsh anche su Linux. Argomenti: <script.cmd> <scenario> <cartella dati>
param([string]$Cmd, [string]$Scenario, [string]$Dati)
$ErrorActionPreference = 'Stop'
class Chiave {
  [hashtable]$Tutto; [string]$P
  Chiave([hashtable]$t, [string]$p) { $this.Tutto = $t; $this.P = $p }
  [object] OpenSubKey([string]$s) { $q = $this.P + '\' + $s; if ($this.Tutto.ContainsKey($q.ToLower())) { return [Chiave]::new($this.Tutto, $q) }; return $null }
  [object] CreateSubKey([string]$s) { $q = $this.P; foreach ($x in $s.Split('\')) { $q = $q + '\' + $x; if (-not $this.Tutto.ContainsKey($q.ToLower())) { $this.Tutto[$q.ToLower()] = @{ nome = $q; valori = @{} } } }; return [Chiave]::new($this.Tutto, $q) }
  [object] GetValue([string]$v) { $k = $this.Tutto[$this.P.ToLower()]; if ($k.valori.ContainsKey($v)) { return $k.valori[$v] }; return $null }
  [void] SetValue([string]$v, [object]$x) { $this.Tutto[$this.P.ToLower()].valori[$v] = $x }
  [void] DeleteValue([string]$v) { $this.Tutto[$this.P.ToLower()].valori.Remove($v) }
  [string[]] GetValueNames() { return @($this.Tutto[$this.P.ToLower()].valori.Keys) }
  [string[]] GetSubKeyNames() { $pre = $this.P.ToLower() + '\'; return @($this.Tutto.Keys | Where-Object { $_.StartsWith($pre) -and -not $_.Substring($pre.Length).Contains('\') } | ForEach-Object { $this.Tutto[$_].nome.Split('\')[-1] }) }
  [void] DeleteSubKeyTree([string]$s, [bool]$e) { $q = ($this.P + '\' + $s).ToLower(); foreach ($k in @($this.Tutto.Keys)) { if ($k -eq $q -or $k.StartsWith($q + '\')) { $this.Tutto.Remove($k) } } }
  [void] Close() { }
}
$reg = @{}
$hk = [Chiave]::new($reg, 'HKCU'); $reg['hkcu'] = @{ nome = 'HKCU'; valori = @{} }
$exe = Join-Path $Dati 'Web Applications\_crx_abc\file360.exe'
New-Item -ItemType Directory -Force -Path (Split-Path $exe) | Out-Null; Set-Content -Path $exe -Value 'x'
$pid1 = 'FILE360.abc123'
# l'identita' di file360 del sito (impronta di https://file360.vercel.app/, come la calcola Chrome) e di una vecchia installazione
$GIUSTO = 'gfjochgkcgahdecbmphomjnlmepmoijl'; $VECCHIO = 'abcdefghijklmnopabcdefghijklmnop'
$id = if ($Scenario -like 'vecchia*') { $VECCHIO } else { $GIUSTO }
switch -Wildcard ($Scenario) {
  'virgolette*' { $c = "`"$exe`" --profile-directory=Default --app-id=$id `"%1`"" }
  'doppia*' { $c = "`"$exe`" --profile-directory=Default --app-id=$id `"%1`"" }
  'vecchia*' { $c = "`"$exe`" --profile-directory=Default --app-id=$id `"%1`"" }
  'senza*' { $c = "`"$exe`" --profile-directory=Default --app-id=$id %1" }
  'proxy*' { $c = "`"C:\Program Files\Google\Chrome\Application\chrome_proxy.exe`" --profile-directory=Default --app-id=$id" }
  'assente*' { $c = $null }
}
if ($c) {
  # «doppia»: prima, in «Apri con», una vecchia file360 con lo stesso nome (un altro indirizzo); poi quella del sito
  if ($Scenario -like 'doppia*') {
    $hk.CreateSubKey('Software\Classes\FILE360.vecchia\shell\open\command').SetValue('', "`"C:\vecchia\file360.exe`" --profile-directory=Default --app-id=$VECCHIO `"%1`"")
    $hk.CreateSubKey('Software\Classes\.zip\OpenWithProgids').SetValue('FILE360.vecchia', '')
  }
  $hk.CreateSubKey("Software\Classes\$pid1\shell\open\command").SetValue('', $c)
  # i tipi di file che file360 apre (come li registra Chrome: un ProgId per gruppo di formati, con l'icona dell'app)
  foreach ($q in 'FILE360.pdf789', 'FILE360.misto') { $hk.CreateSubKey("Software\Classes\$q\shell\open\command").SetValue('', $c) }
  $hk.CreateSubKey('Software\Classes\FILE360.pdf789\DefaultIcon').SetValue('', 'C:\chrome\app.ico,0')
  $hk.CreateSubKey('Software\Classes\.pdf\OpenWithProgids').SetValue('FILE360.pdf789', '')
  # un tipo con formati diversi insieme (vecchie installazioni): nessuna icona di formato, sarebbe sbagliata per qualcuno
  foreach ($e in '.txt', '.csv') { $hk.CreateSubKey("Software\Classes\$e\OpenWithProgids").SetValue('FILE360.misto', '') }
  $hk.CreateSubKey('Software\Classes\FILE360.def456\shell\open\command').SetValue('', $c)
  foreach ($e in '.docx', '.doc', '.odt') { $hk.CreateSubKey("Software\Classes\$e\OpenWithProgids").SetValue('FILE360.def456', '') }
  if ($Scenario -like 'proxy*') { $hk.CreateSubKey("Software\Classes\$pid1\Application").SetValue('ApplicationName', 'file360') }
  if ($Scenario -notlike '*nascosto') { $hk.CreateSubKey('Software\Classes\.zip\OpenWithProgids').SetValue($pid1, '') }
  $hk.CreateSubKey('Software\Classes\Altro.Programma\shell\open\command').SetValue('', '"C:\altro.exe" "%1"')
}
$env:LOCALAPPDATA = $Dati
$global:RISPOSTE = [Collections.Queue]::new(); foreach ($r in ($Scenario -split '\+' | Select-Object -Skip 1)) { $RISPOSTE.Enqueue($r) }
$global:REG = $reg; $global:HKF = $hk
$s = [IO.File]::ReadAllText($Cmd)
$ps = $s.Substring($s.LastIndexOf('#==PS==#'))
$ps = $ps.Replace('$HK = [Microsoft.Win32.Registry]::CurrentUser', '$HK = $global:HKF')
function global:Read-Host([string]$t) {
  if ($t -like 'Premi Invio*') {
    $out = @{}; foreach ($k in $global:REG.Keys) { if ($k -like '*systemfileassociations*' -or $k -like '*\defaulticon') { $out[$global:REG[$k].nome] = $global:REG[$k].valori } }
    $seg = @{}; $d = Join-Path $env:LOCALAPPDATA 'file360\tasto-destro'; if (Test-Path $d) { Get-ChildItem -File $d | ForEach-Object { $seg[$_.Name] = Get-Content -Raw $_.FullName } }
    $ico = @(); $i = Join-Path $d 'icone'; if (Test-Path $i) { $ico = @(Get-ChildItem -File $i | ForEach-Object { $_.Name + ':' + $_.Length }) }
    [Console]::Out.WriteLine('##JSON##' + (@{ chiavi = $out; segnali = $seg; icone = $ico } | ConvertTo-Json -Depth 6 -Compress))
    return ''
  }
  if ($global:RISPOSTE.Count) { return $global:RISPOSTE.Dequeue() }; return ''
}
# lo stesso script due volte di seguito (per provare «aggiorna» e «togli») nello stesso registro
$fine = "Read-Host 'Premi Invio per chiudere' | Out-Null; exit }"
if (-not $ps.Contains($fine)) { throw 'Fine non trovata' }
$ps = $ps.Replace($fine, "Read-Host 'Premi Invio per chiudere' | Out-Null; throw 'FINE' }")
try { Invoke-Expression $ps } catch { if ("$_" -ne 'FINE') { throw } }
foreach ($n in 1..($RISPOSTE.Count)) { if (-not $RISPOSTE.Count) { break }; try { Invoke-Expression $ps } catch { if ("$_" -ne 'FINE') { throw } } }
