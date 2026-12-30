# Prova num Windows de verdade: instala, abre, fica em segundo plano, não duplica, abre sem rede, instala por cima e remove. Sem som, sem segredo, sem publicar.
# Com o segundo instalador, prova também que o ELONEXT TESTE convive com o oficial.
# Uso: pwsh apps/desktop/windows.ps1 ELONEXT.exe [ELONEXT-TESTE.exe]
param([Parameter(Mandatory)][string]$Setup, [string]$Teste)
$ErrorActionPreference = 'Stop'
$dir = "$env:LOCALAPPDATA\ELONEXT"; $data = "$env:APPDATA\tech.elonext.nexus"; $run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
Add-Type -Namespace Nexus -Name Win -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern uint GetLongPathName(string s, System.Text.StringBuilder l, uint n);
'@
function Step($n, [scriptblock]$f) { & $f; Write-Host "ok  $n" }
function Wait($n, [scriptblock]$f, $s = 40) { for ($i = 0; $i -lt $s * 4; $i++) { if (& $f) { return }; Start-Sleep -Milliseconds 250 }; throw "esperei demais: $n" }
function Need($ok, $why) { if (-not $ok) { throw $why } }
function Install { $p = Start-Process $Setup -ArgumentList '/S' -Wait -PassThru; Need ($p.ExitCode -eq 0) "instalador saiu com $($p.ExitCode)" }
function Copies { @(Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object Path -eq $exe.FullName) }
function Shown($title = 'ELONEXT') { $h = [Nexus.Win]::FindWindow([NullString]::Value, $title); ($h -ne [IntPtr]::Zero) -and [Nexus.Win]::IsWindowVisible($h) }
function CloseWindow { [void][Nexus.Win]::PostMessage([Nexus.Win]::FindWindow([NullString]::Value, 'ELONEXT'), 0x10, [IntPtr]::Zero, [IntPtr]::Zero) }
function Stop-All { Copies | Stop-Process -Force; Wait 'encerrar' { (Copies).Count -eq 0 } }
# O firewall recusa o nome curto (C:\Users\RUNNER~1\...) que o Actions põe em TEMP: a regra leva sempre o caminho por extenso.
function Long($path) { $b = [Text.StringBuilder]::new(32768); Need ([Nexus.Win]::GetLongPathName($path, $b, 32768)) "não achei $path"; $b.ToString() }
function Block($path) {
  $full = Long $path; Need ($full -notmatch '~\d') "o caminho continua curto: $full"
  try { New-NetFirewallRule -DisplayName $rule -Direction Outbound -Action Block -Program $full -Profile Any -Enabled True -ErrorAction Stop | Out-Null } catch { throw "o firewall não aceitou a regra para '$full': $_" }
  $full
}
# Sai para a rede? Cada chamada é uma conexão nova.
function Reaches($curl) { & $curl -sS -m 5 -o NUL https://www.cloudflare.com 2>$null; $ok = $LASTEXITCODE -eq 0; $global:LASTEXITCODE = 0; $ok }
# O programa e os processos do WebView2 que ele abriu.
function Family($root) {
  $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId; $ids = [Collections.Generic.HashSet[int]]::new(); [void]$ids.Add([int]$root)
  do { $n = $ids.Count; foreach ($p in $all) { if ($ids.Contains([int]$p.ParentProcessId)) { [void]$ids.Add([int]$p.ProcessId) } } } while ($ids.Count -gt $n)
  @(Get-Process -Id @($ids) -ErrorAction SilentlyContinue)
}
function Measure-Rest($label, $root) {
  $a = Family $root; $t0 = ($a | Measure-Object CPU -Sum).Sum; Start-Sleep 20; $b = Family $root | Where-Object { $a.Id -contains $_.Id }
  $cpu = [math]::Max(0, (($b | Measure-Object CPU -Sum).Sum - $t0) / 20 * 100); $mb = ($b | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB
  $line = '{0}: {1:N2}% de um núcleo, {2:N0} MB privados, {3} processos' -f $label, $cpu, $mb, @($b).Count; Write-Host "medido  $line"
  if ($env:GITHUB_STEP_SUMMARY) { "- $line" | Add-Content $env:GITHUB_STEP_SUMMARY }
  $cpu
}

$rule = 'ELONEXT teste sem rede'; $walls = @(Get-NetFirewallProfile | Select-Object Name, Enabled)
try {
  Step 'instala' { Install; $script:exe = Get-ChildItem "$dir\*.exe" | Where-Object Name -ne 'uninstall.exe' | Select-Object -First 1; Need $exe 'não instalou'; $script:name = $exe.BaseName }
  Step 'abre com a janela' { $script:p = Start-Process $exe.FullName -PassThru; Wait 'janela' { Shown }; Start-Sleep 10; Need (-not $p.HasExited) 'fechou sozinho' }
  Step 'segunda abertura não duplica' { $q = Start-Process $exe.FullName -PassThru; Need ($q.WaitForExit(10000)) 'a segunda cópia continuou aberta'; Need ((Copies).Count -eq 1) "há $((Copies).Count) cópias" }
  Step 'sem a escolha, fechar encerra' { CloseWindow; Wait 'encerrar ao fechar' { (Copies).Count -eq 0 } }
  Step 'com a escolha, fechar mantém em segundo plano' {
    New-Item -ItemType Directory -Force $data | Out-Null; '{"keep":true}' | Set-Content -NoNewline "$data\background.json"
    $script:p = Start-Process $exe.FullName -PassThru; Wait 'janela' { Shown }; Start-Sleep 5; CloseWindow; Wait 'esconder' { -not (Shown) }; Start-Sleep 3; Need (-not $p.HasExited) 'encerrou'
  }
  $script:cpu = 0
  Step 'em repouso não gasta o processador' { Start-Sleep 30; $script:cpu = Measure-Rest 'Em segundo plano' $p.Id; Need ($cpu -lt 10) "gastou $cpu% de um núcleo em repouso" }
  Step 'abrir de novo traz a mesma janela' { Start-Process $exe.FullName | Out-Null; Wait 'voltar' { Shown }; Start-Sleep 1; Need (-not $p.HasExited -and (Copies).Count -eq 1) 'abriu outra cópia'; [void](Measure-Rest 'Com a janela aberta' $p.Id); Stop-All }
  Step 'com o sistema, abre sem janela' { $script:p = Start-Process $exe.FullName -ArgumentList '--segundo-plano' -PassThru; Start-Sleep 12; Need (-not $p.HasExited) 'encerrou'; Need (-not (Shown)) 'mostrou a janela'; Stop-All }
  Step 'abre sem rede' {
    # Sem o firewall ligado o bloqueio não valeria nada: liga e confere, com uma cópia do curl, que ela saía e deixou de sair.
    Set-NetFirewallProfile -All -Enabled True -ErrorAction Stop; Need (@(Get-NetFirewallProfile | Where-Object { "$($_.Enabled)" -ne 'True' }).Count -eq 0) 'o firewall não ligou'
    $script:probe = "$env:TEMP\sem-rede.exe"; Copy-Item "$env:SystemRoot\System32\curl.exe" $probe
    Wait 'a cópia do curl sair para a rede antes do bloqueio' { Reaches $probe } 5; [void](Block $probe); Wait 'o bloqueio de rede valer' { -not (Reaches $probe) } 5
    # O pedido de rede sai pelo WebView2; bloquear os dois deixa o resto da máquina, e o Actions, com rede.
    $webs = @(Get-ChildItem "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application\*\msedgewebview2.exe" -ErrorAction SilentlyContinue | ForEach-Object FullName); Need $webs.Count 'não achei o WebView2'
    $walled = @(@($exe.FullName) + $webs | ForEach-Object { Block $_ })
    $script:p = Start-Process $exe.FullName -PassThru; Wait 'janela sem rede' { Shown }; Start-Sleep 10; Need (-not $p.HasExited) 'fechou sem rede'; $p.Refresh(); Need $p.Responding 'travou sem rede'
    $all = Family $p.Id; $loose = @($all | Where-Object { $_.Path -and (Long $_.Path) -notin $walled } | ForEach-Object Path); Need (-not $loose.Count) "ficou fora do bloqueio: $loose"; Need ($all.Count -gt 1) 'o WebView2 não abriu'
    $out = @(Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue | Where-Object { $all.Id -contains $_.OwningProcess -and $_.RemoteAddress -notin '127.0.0.1', '::1' }); Need (-not $out.Count) 'o programa continuou com rede'
    Remove-NetFirewallRule -DisplayName $rule; Wait 'a rede voltar' { Reaches $probe } 5
  }
  Step 'instala por cima, com ele aberto, e preserva os dados' {
    'conta-e-notas' | Set-Content -NoNewline "$data\prova.txt"; Install; Need ((Get-Content -Raw "$data\prova.txt") -eq 'conta-e-notas') 'perdeu o arquivo'; Need ((Get-Content -Raw "$data\background.json") -eq '{"keep":true}') 'perdeu a escolha'
    $n = @(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -eq 'ELONEXT' }).Count; Need ($n -eq 1) "há $n instalações registradas"
    if ((Copies).Count) { Stop-All }; $script:p = Start-Process $exe.FullName -PassThru; Wait 'janela depois de atualizar' { Shown }; Stop-All
  }
  Step 'atualiza como o próprio programa faz: fecha, instala e abre de novo com os dados' {
    $script:p = Start-Process $exe.FullName -PassThru; Wait 'janela' { Shown }; $q = Start-Process $Setup -ArgumentList '/P /R /UPDATE' -PassThru
    Need ($q.WaitForExit(120000)) 'o instalador não terminou'; Need ($q.ExitCode -eq 0) "instalador saiu com $($q.ExitCode)"; Wait 'fechar a versão antiga' { $p.HasExited }; Wait 'abrir de novo' { Shown }
    Need ((Copies).Count -eq 1) "há $((Copies).Count) cópias"; Need ((Get-Content -Raw "$data\prova.txt") -eq 'conta-e-notas' -and (Get-Content -Raw "$data\background.json") -eq '{"keep":true}') 'perdeu os dados'; Stop-All
  }
  if ($Teste) { Step 'o de teste convive com o oficial e sai sem levar nada dele' {
    $q = Start-Process $Teste -ArgumentList '/S' -Wait -PassThru; Need ($q.ExitCode -eq 0) "instalador saiu com $($q.ExitCode)"; $t = Get-ChildItem "$dir TESTE\*.exe" | Where-Object Name -ne 'uninstall.exe' | Select-Object -First 1; Need $t 'o de teste não foi para a pasta dele'
    $script:p = Start-Process $exe.FullName -PassThru; $u = Start-Process $t.FullName -PassThru
    try { Wait 'as duas janelas' { (Shown) -and (Shown 'ELONEXT TESTE') }; Start-Sleep 3; Need (-not $p.HasExited -and -not $u.HasExited) 'um fechou o outro'; Need ((Test-Path "$env:APPDATA\tech.elonext.nexus.teste") -or (Test-Path "$env:LOCALAPPDATA\tech.elonext.nexus.teste")) 'o de teste não tem pasta própria' }
    finally { Stop-Process $u -Force -ErrorAction SilentlyContinue }
    Start-Process "$dir TESTE\uninstall.exe" -ArgumentList '/S' -Wait; Wait 'remover o de teste' { -not (Test-Path $t.FullName) }
    Need (Test-Path $exe.FullName) 'levou o oficial junto'; Need ((Get-Content -Raw "$data\prova.txt") -eq 'conta-e-notas') 'levou os dados do oficial'; Need (-not $p.HasExited) 'fechou o oficial'; Stop-All
  } }
  Step 'desinstala e não deixa início automático' {
    if (-not (Test-Path $run)) { New-Item $run | Out-Null }; Set-ItemProperty $run ELONEXT "`"$($exe.FullName)`" --segundo-plano"; Start-Process "$dir\uninstall.exe" -ArgumentList '/S' -Wait; Wait 'remover' { -not (Test-Path $exe.FullName) }
    Wait 'tirar o início automático' { (Get-Item $run).GetValueNames() -notcontains 'ELONEXT' }
  }
} finally {
  # O firewall volta ao que era, tenha dado certo ou não.
  Remove-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue; foreach ($w in $walls) { Set-NetFirewallProfile -Name $w.Name -Enabled $w.Enabled -ErrorAction Continue }
  if ($name) { Copies | Stop-Process -Force -ErrorAction SilentlyContinue }; if ($probe) { Remove-Item $probe -Force -ErrorAction SilentlyContinue }
}
