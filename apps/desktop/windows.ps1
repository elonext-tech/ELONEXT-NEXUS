# Prova num Windows de verdade: instala, abre, fica em segundo plano, não duplica, abre sem rede, instala por cima e remove. Sem som, sem segredo, sem publicar.
# Uso: pwsh apps/desktop/windows.ps1 CAMINHO_DO_INSTALADOR
param([Parameter(Mandatory)][string]$Setup)
$ErrorActionPreference = 'Stop'
$dir = "$env:LOCALAPPDATA\ELONEXT"; $data = "$env:APPDATA\tech.elonext.nexus"; $run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
Add-Type -Namespace Nexus -Name Win -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
'@
function Step($n, [scriptblock]$f) { & $f; Write-Host "ok  $n" }
function Wait($n, [scriptblock]$f, $s = 40) { for ($i = 0; $i -lt $s * 4; $i++) { if (& $f) { return }; Start-Sleep -Milliseconds 250 }; throw "esperei demais: $n" }
function Need($ok, $why) { if (-not $ok) { throw $why } }
function Install { $p = Start-Process $Setup -ArgumentList '/S' -Wait -PassThru; Need ($p.ExitCode -eq 0) "instalador saiu com $($p.ExitCode)" }
function Copies { @(Get-Process -Name $name -ErrorAction SilentlyContinue) }
function Shown { $h = [Nexus.Win]::FindWindow([NullString]::Value, 'ELONEXT'); ($h -ne [IntPtr]::Zero) -and [Nexus.Win]::IsWindowVisible($h) }
function CloseWindow { [void][Nexus.Win]::PostMessage([Nexus.Win]::FindWindow([NullString]::Value, 'ELONEXT'), 0x10, [IntPtr]::Zero, [IntPtr]::Zero) }
function Stop-All { Copies | Stop-Process -Force; Wait 'encerrar' { (Copies).Count -eq 0 } }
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
    # Sem o firewall ligado o bloqueio não valeria nada: liga e confere com uma cópia do curl.
    Set-NetFirewallProfile -All -Enabled True; $probe = "$env:TEMP\sem-rede.exe"; Copy-Item "$env:SystemRoot\System32\curl.exe" $probe
    New-NetFirewallRule -DisplayName $rule -Direction Outbound -Action Block -Program $probe | Out-Null; & $probe -sS -m 5 -o NUL https://www.cloudflare.com 2>$null; Need ($LASTEXITCODE -ne 0) 'o bloqueio de rede não funcionou'; $global:LASTEXITCODE = 0
    # O pedido de rede sai pelo WebView2; bloquear os dois deixa o resto da máquina, e o Actions, com rede.
    $webs = @(Get-ChildItem "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application\*\msedgewebview2.exe" -ErrorAction SilentlyContinue).FullName; Need $webs.Count 'não achei o WebView2'
    foreach ($f in @($exe.FullName) + $webs) { New-NetFirewallRule -DisplayName $rule -Direction Outbound -Action Block -Program $f | Out-Null }
    $script:p = Start-Process $exe.FullName -PassThru; Wait 'janela sem rede' { Shown }; Start-Sleep 10; Need (-not $p.HasExited) 'fechou sem rede'; $p.Refresh(); Need $p.Responding 'travou sem rede'
    Remove-NetFirewallRule -DisplayName $rule
  }
  Step 'instala por cima, com ele aberto, e preserva os dados' {
    'conta-e-notas' | Set-Content -NoNewline "$data\prova.txt"; Install; Need ((Get-Content -Raw "$data\prova.txt") -eq 'conta-e-notas') 'perdeu o arquivo'; Need ((Get-Content -Raw "$data\background.json") -eq '{"keep":true}') 'perdeu a escolha'
    $n = @(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object { $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -eq 'ELONEXT' }).Count; Need ($n -eq 1) "há $n instalações registradas"
    if ((Copies).Count) { Stop-All }; $script:p = Start-Process $exe.FullName -PassThru; Wait 'janela depois de atualizar' { Shown }; Stop-All
  }
  Step 'desinstala e não deixa início automático' {
    Set-ItemProperty $run ELONEXT "`"$($exe.FullName)`" --segundo-plano"; Start-Process "$dir\uninstall.exe" -ArgumentList '/S' -Wait; Wait 'remover' { -not (Test-Path $exe.FullName) }
    Wait 'tirar o início automático' { $null -eq (Get-ItemProperty $run).PSObject.Properties['ELONEXT'] }
  }
} finally { Remove-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue; foreach ($w in $walls) { Set-NetFirewallProfile -Name $w.Name -Enabled $w.Enabled }; if ($name) { Copies | Stop-Process -Force -ErrorAction SilentlyContinue } }
