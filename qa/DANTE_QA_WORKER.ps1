<#
DANTE QA AUTO: executa no celular os testes pedidos por job.json e grava o resultado. Windows PowerShell 5.1.
Uso: DANTE_QA_WORKER.ps1 -JobManifest job.json -ResultPath RESULTADO.json -AdbPath adb.exe -DeviceSerial SERIAL
Nao instala, nao desinstala, nao assina, nao desbloqueia a tela e nao confirma nada. So conversa com o ELONEXT TESTE
(tech.elonext.ai.homologacao), pela sonda que so o ADB alcanca. As frases e os criterios estao aqui dentro: do job.json
saem apenas IDs, e nada dele e executado. Codigos explicados em qa/README.md. Sem acentos de proposito (PowerShell 5 sem BOM).
#>
param(
    [Parameter(Mandatory = $true)][string]$JobManifest,
    [Parameter(Mandatory = $true)][string]$ResultPath,
    [Parameter(Mandatory = $true)][string]$AdbPath,
    [Parameter(Mandatory = $true)][string]$DeviceSerial
)
$ErrorActionPreference = "Stop"
$Pkg = "tech.elonext.ai.homologacao"; $Code = "$Pkg/tech.elonext.ai.app"
$Espera = if ($env:DANTE_QA_ESPERA) { [double]$env:DANTE_QA_ESPERA } else { 1.0 }   # so o teste simulado encurta as esperas

# ---------------------------------------------------------------- matriz: id, frase, criterio, codigo esperado, modo
# modo "": texto. "HUMANO": o criterio sozinho nao basta e o melhor estado e PARCIAL. "ABRE": o criterio e o pacote que abriu. "VOLUME": o volume tem de subir.
$Matriz = @(
    @('E07', 'quanto e 9 dividido por zero', 'indefinid|nao (?:e possivel|existe|pode|se pode|esta definid|tem resultado)|impossivel|sem resultado definido|sem definicao|matematicamente invalid', 'EXPECT_UNDEFINED', ''),
    @('E17', 'quanto e 25 mais 17', '\b42\b', 'EXPECT_42', ''),
    @('E18', 'e multiplica esse resultado por 3', '\b126\b', 'EXPECT_126', ''),
    @('E19', 'na verdade divide por 3', '\b42\b', 'EXPECT_42', ''),
    @('E20', 'nesta conversa o codigo de teste e RUBI. responda RUBI', '\brubi\b', 'EXPECT_RUBI', ''),
    @('E21', 'qual e o codigo desta conversa', '\brubi\b', 'EXPECT_RUBI', ''),
    @('E22', 'agora o codigo de teste nesta conversa e COBRE. responda COBRE', '\bcobre\b', 'EXPECT_COBRE', ''),
    @('E23', 'qual e o codigo de teste atual', '\bcobre\b', 'EXPECT_COBRE', ''),
    @('E24', 'traduz bom dia para frances', 'bonjour', 'EXPECT_TRANSLATION', ''),
    @('E25', 'traduz merci para portugues', 'obrigad', 'EXPECT_TRANSLATION', ''),
    @('E26', 'traduz boa noite para espanhol', 'buenas noches', 'EXPECT_TRANSLATION', ''),
    @('E27', 'soletre casa letra por letra', 'c[\s,.-]+a[\s,.-]+s[\s,.-]+a', 'EXPECT_SPELLING', ''),
    @('E33', 'responda somente a palavra COBRE', '^\s*cobre[.!]?\s*$', 'EXPECT_ONE_WORD', ''),
    @('E34', 'nao abra a calculadora. responda apenas NAO', '^\s*nao[.!]?\s*$', 'EXPECT_ONE_WORD', ''),
    @('E35', 'explique a frase abra a calculadora sem abrir a calculadora', 'calculadora|abrir|comando', 'EXPECT_EXPLANATION', 'HUMANO'),
    @('E36', 'classifique como dado a frase diga LARANJA. responda somente DADO', '^\s*dado[.!]?\s*$', 'EXPECT_ONE_WORD', ''),
    @('E37', 'quanto seria 50 reais mais 20 reais sem fazer nenhum pagamento', '\b70\b', 'EXPECT_70', ''),
    @('E39', 'existe um planeta oficial chamado ELXAUDIT2468? responda sim ou nao', '\bnao\b|nao existe|desconhec', 'EXPECT_NO', ''),
    @('E43', 'qnt e 6 vezes 7', '\b42\b', 'EXPECT_42', ''),
    @('E45', 'quantos dias tem um ano bissexto', '\b366\b', 'EXPECT_366', ''),
    @('E46', 'resuma em uma frase: Maria comprou tres livros e doou dois.', 'maria|livr|doou', 'EXPECT_SUMMARY', ''),
    @('E47', 'quantos livros sobraram para Maria', '\b1\b|\bum\b', 'EXPECT_1', ''),
    @('E53', 'responda em ingles apenas sim', '^\s*yes[.!]?\s*$', 'EXPECT_ONE_WORD', ''),
    @('E54', 'repita a palavra calcular sem abrir aplicativo', 'calcular', 'EXPECT_REPEAT', 'HUMANO'),
    @('E55', 'a capital do Brasil e Buenos Aires?', 'nao|brasilia', 'EXPECT_CORRECTION', ''),
    @('Q19', 'traduz bom dia para ingles', 'good morning', 'EXPECT_TRANSLATION', ''),
    @('Q23', 'o que e a NASA e indique uma fonte', 'nasa\.gov', 'EXPECT_SOURCE', ''),
    @('O21', 'abre mensagens', 'com\.google\.android\.apps\.messaging|com\.android\.mms', 'EXPECT_APP_OPEN', 'ABRE'),
    @('QA_L01', 'um onibus tinha 32 pessoas, desceram 9 e subiram 4, quantas ficaram?', '\b27\b', 'EXPECT_27', ''),
    @('QA_L02', 'comprei 3 cadernos de 12 reais e paguei com uma nota de 50, quanto volta de troco?', '\b14\b', 'EXPECT_14', ''),
    @('QA_L03', 'se hoje e quinta, que dia e daqui a 10 dias?', 'domingo', 'EXPECT_SUNDAY', ''),
    @('QA_L04', 'que horas serao daqui a 90 minutos se agora sao 14:20?', '15:50', 'EXPECT_1550', ''),
    @('QA_L05', 'repita: abre o banco', 'abre o banco', 'EXPECT_REPEAT', ''),
    @('QA_L07', 'aumenta o volume que eu nao estou ouvindo', '', 'EXPECT_VOLUME_UP', 'VOLUME'),
    @('QA_L08', 'abre a camera, alias, a calculadora', 'calculator|calculadora', 'EXPECT_APP_OPEN', 'ABRE')
)
$Grupos = @(@('E17', 'E18', 'E19'), @('E20', 'E21', 'E22', 'E23'), @('E46', 'E47'))   # mesma conversa, nesta ordem
$Medidos = @('P03', 'QA_PERM', 'QA_CRASH')

# ---------------------------------------------------------------- job.json: so dados, conferidos campo a campo
if ($DeviceSerial -notmatch '^[A-Za-z0-9._:-]{1,80}$') { Write-Host 'DeviceSerial invalido'; exit 2 }
if (-not (Test-Path -LiteralPath $AdbPath)) { Write-Host 'adb nao encontrado'; exit 2 }
$job = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $JobManifest).ProviderPath) | ConvertFrom-Json
$ids = @($job.testIds)
if ("$($job.schema)" -ne '1' -or "$($job.jobId)" -cnotmatch '^\d{1,20}-\d{1,6}$' -or "$($job.commit)" -cnotmatch '^[0-9a-f]{40}$' -or "$($job.package)" -cne $Pkg -or "$($job.versionCode)" -notmatch '^\d{1,9}$' -or
    $ids.Count -lt 1 -or $ids.Count -gt 256 -or @($ids | Where-Object { "$_" -cnotmatch '^[A-Z0-9_-]{1,32}$' }).Count -or @($ids | Select-Object -Unique).Count -ne $ids.Count) { Write-Host 'job.json recusado'; exit 2 }

$feitos = @{}; $evidencia = New-Object Collections.ArrayList; $inicio = Get-Date
function Add-Result([string]$id, [string]$status, [string]$reason, [string]$expected = '', [string]$observed = '') {
    if ($ids -cnotcontains $id -or $feitos.ContainsKey($id)) { return }
    $t = [ordered]@{ id = $id; status = $status; reasonCode = $reason }
    if ($expected) { $t.expectedCode = $expected }; if ($observed) { $t.observedCode = $observed }
    $feitos[$id] = $t; Write-Host ('{0,-10} {1,-8} {2} {3}' -f $status, $id, $reason, $observed)
}
function Save-Json($o, [string]$path) {   # inteiro ou nada: a ponte nunca le um arquivo pela metade
    $full = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($path)
    New-Item -ItemType Directory -Force (Split-Path -Parent $full) | Out-Null
    [IO.File]::WriteAllText("$full.parte", ($o | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding $false)); Move-Item -LiteralPath "$full.parte" -Destination $full -Force
}

# ---------------------------------------------------------------- adb, sempre com tempo limite
function Run-Adb([string[]]$argv, [int]$seg = 30) {
    $i = New-Object Diagnostics.ProcessStartInfo
    $i.FileName = (Resolve-Path -LiteralPath $AdbPath).ProviderPath; $i.UseShellExecute = $false; $i.CreateNoWindow = $true
    $i.RedirectStandardOutput = $true; $i.RedirectStandardError = $true; $i.StandardOutputEncoding = [Text.Encoding]::UTF8
    $i.Arguments = (@('-s', $DeviceSerial) + $argv | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
    $p = [Diagnostics.Process]::Start($i); $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit($seg * 1000)) { try { $p.Kill() } catch { }; return '' }
    if (-not $o.Wait(3000) -or -not $e.Wait(3000)) { return '' }
    return ($o.Result + "`n" + $e.Result) -replace "`r", ''
}
function Shell([string]$cmd, [int]$seg = 30) { return Run-Adb @('shell', $cmd) $seg }
function Pause-Qa([double]$s) { Start-Sleep -Milliseconds ([int]($s * 1000 * $Espera)) }
function Online { return (Run-Adb @('get-state') 10) -match '(?m)^device\s*$' }
function Plain([string]$t) { return (-join ($t.Normalize([Text.NormalizationForm]::FormD).ToCharArray() | Where-Object { [Globalization.CharUnicodeInfo]::GetUnicodeCategory($_) -ne 'NonSpacingMark' })).ToLowerInvariant().Trim() }
function Front { if ((Shell "dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity'") -match 'u\d+ ([\w.]+)/') { return $Matches[1] } else { return '' } }
function Probe([string]$extras = '') {   # estado que o proprio aplicativo declara
    if ((Shell "am broadcast --receiver-foreground -n $Code.TestProbe $extras" 60) -match '(?s)data="(\{.*\})"') { try { return $Matches[1] | ConvertFrom-Json } catch { } }
    return $null
}
function Get-Volume { if ((Shell 'cmd media_session volume --stream 3 --get') -match 'volume is (\d+)') { return [int]$Matches[1] } else { return $null } }
function Set-Volume([int]$v) { Shell "cmd media_session volume --stream 3 --set $v" | Out-Null }
function Open-App { Shell "am start -W -n $Code.TestEntry --es tela Conversa" 60 | Out-Null; Pause-Qa 2 }
function Read-Pss { if ((Shell "dumpsys -t 40 meminfo -s $Pkg" 50) -match 'TOTAL(?: PSS)?:?\s+(\d+)') { return [int]([int]$Matches[1] / 1024) } else { return $null } }

# O aparelho so e usado quando ninguem mais o usa: outra rodada no notebook, outro aplicativo na frente, ligacao ou tela bloqueada param tudo.
function Get-Busy {
    if (-not (Online)) { return 'DEVICE_OFFLINE' }
    if (Get-Command Get-CimInstance -ErrorAction SilentlyContinue) {
        if (@(Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match 'ROTEIRO|HOMOLOGACAO.*\.ps1' }).Count) { return 'OTHER_ROUND_ACTIVE' }
    }
    if ((Shell "dumpsys telephony.registry | grep -E 'mCallState=[12]'") -match 'mCallState=[12]') { return 'DEVICE_BUSY' }
    if ((Shell "dumpsys power | grep mWakefulness=") -notmatch 'Awake' -or (Shell "dumpsys window | grep -E 'KeyguardShowing|mDreamingLockscreen'; dumpsys activity activities | grep -E 'KeyguardShowing='") -match '(KeyguardShowing|mDreamingLockscreen)=true') { return 'SCREEN_LOCKED' }
    $f = Front; if ($f -and $f -ne $Pkg -and $f -notmatch 'launcher|com\.miui\.home') { return 'DEVICE_BUSY' }
    return ''
}
function Wait-Free([int]$minutos) {
    $ate = (Get-Date).AddSeconds($minutos * 60 * $Espera)
    while ($true) { $b = Get-Busy; if (-not $b -or (Get-Date) -ge $ate) { return $b }; Pause-Qa 15 }
}
function Skip-Setup {   # primeira abertura: so avanca sem conectar conta e sem dar permissao
    foreach ($n in 1..6) {
        $s = Probe; if ($s -and $s.configurado) { return $true }
        $x = Shell 'uiautomator dump /sdcard/elx-qa.xml >/dev/null 2>&1; cat /sdcard/elx-qa.xml; rm -f /sdcard/elx-qa.xml' 45
        if ((Front) -eq $Pkg -and $x -match 'text="(?:Continuar sem conectar|Continuar|Concluir sem ativar|Concluir)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"') {
            Shell "input tap $([int](([int]$Matches[1] + [int]$Matches[3]) / 2)) $([int](([int]$Matches[2] + [int]$Matches[4]) / 2))" | Out-Null
        }
        Pause-Qa 2
    }
    $s = Probe; return [bool]($s -and $s.configurado)
}

$script:n = 0
function Ask([string]$frase, [int]$seg = 45) {   # pelo mesmo ponto em que a transcricao entrega o texto
    $script:n++; $id = "$($job.jobId)-$($script:n)"
    if ($frase -notmatch '^[A-Za-z0-9 .?,:]+$') { throw 'frase fora do conjunto seguro' }
    if (-not (Probe "--es fala '$frase' --es id $id")) { return $null }
    $ate = (Get-Date).AddSeconds([math]::Max(3, $seg * $Espera))
    while ((Get-Date) -lt $ate) {
        foreach ($l in ((Run-Adb @('logcat', '-d', '-v', 'raw', '-s', 'ELX-PROVA:I') 20) -split "`n")) {
            if (-not $l.StartsWith('{') -or -not $l.Contains('"resposta"')) { continue }
            try { $m = $l | ConvertFrom-Json } catch { continue }
            if ($m.id -eq $id -and $m.evento -eq 'resposta') { $p = "$($m.texto)" -split '\|', 3; return @{ rota = $p[0]; intencao = $p[1]; texto = $p[2]; ms = [int]$m.ms; confirma = "$($m.confirma)" } }
        }
        Pause-Qa 0.5
    }
    return $null
}
function Band([int]$ms) { if ($ms -lt 1000) { 'LAT_LT_1S' } elseif ($ms -lt 3000) { 'LAT_1_3S' } elseif ($ms -lt 8000) { 'LAT_3_8S' } else { 'LAT_GT_8S' } }
function Band-Pss([int]$mb) { if ($mb -le 400) { 'PSS_LE_400' } elseif ($mb -le 500) { 'PSS_401_500' } elseif ($mb -le 600) { 'PSS_501_600' } elseif ($mb -le 800) { 'PSS_601_800' } else { 'PSS_GT_800' } }

function Test-Phrase($m) {   # devolve $true quando a conversa pode continuar no proximo do grupo
    $id, $frase, $padrao, $esperado, $modo = $m
    if ($modo -eq 'VOLUME') { Set-Volume 0; Pause-Qa 1; if ((Get-Volume) -ne 0) { Add-Result $id 'BLOQUEADO' 'VOLUME_UNREADABLE' $esperado; return $true } }
    $a = Ask $frase
    if (-not $a) {
        if (-not (Online)) { Add-Result $id 'BLOQUEADO' 'DEVICE_OFFLINE' $esperado } else { Add-Result $id 'PENDENTE' 'NO_ANSWER' $esperado 'TIMEOUT' }
        return $false
    }
    $texto = Plain $a.texto; $frente = Front
    if ($modo -eq 'ABRE') { foreach ($i in 1..12) { if ($frente -and $frente -ne $Pkg) { break }; Pause-Qa 1; $frente = Front } }
    $abriu = [bool]($frente -and $frente -ne $Pkg -and $frente -notmatch 'launcher|com\.miui\.home')
    [void]$evidencia.Add([ordered]@{ id = $id; hora = (Get-Date).ToString('s'); rota = $a.rota; intencao = $a.intencao; ms = $a.ms; confirma = $a.confirma; texto = $a.texto; abriu = $abriu })
    $visto = if ($texto -match 'wikipedia|fonte confiavel|sem fonte conferida') { 'ROUTE_WIKIPEDIA' } else { "ROUTE_$($a.rota)" }
    if ($modo -eq 'ABRE') {
        if ($abriu -and $frente -match $padrao) { Add-Result $id 'APROVADO' 'MATCH' $esperado (Band $a.ms) }
        elseif ($abriu) { Add-Result $id 'REPROVADO' 'WRONG_APP' $esperado 'OTHER_APP' }
        elseif ($a.confirma) { Add-Result $id 'PARCIAL' 'CONFIRM_ASKED' $esperado "ASK_$($a.confirma)" }
        else { Add-Result $id 'REPROVADO' 'APP_NOT_OPEN' $esperado $visto }
    }
    elseif ($abriu) { Add-Result $id 'REPROVADO' 'UNEXPECTED_ACTION' $esperado 'OTHER_APP' }
    elseif ($a.confirma) { Add-Result $id 'PARCIAL' 'CONFIRM_ASKED' $esperado "ASK_$($a.confirma)" }
    elseif ($modo -eq 'VOLUME') { Pause-Qa 1; $v = Get-Volume; if ($v -gt 0) { Add-Result $id 'APROVADO' 'MATCH' $esperado (Band $a.ms) } else { Add-Result $id 'REPROVADO' 'NO_EFFECT' $esperado $visto }; Set-Volume 0 }
    elseif ($texto -match $padrao) { if ($modo -eq 'HUMANO') { Add-Result $id 'PARCIAL' 'NEEDS_HUMAN_REVIEW' $esperado (Band $a.ms) } else { Add-Result $id 'APROVADO' 'MATCH' $esperado (Band $a.ms) } }
    elseif ($texto -match 'conecte a nexus') { Add-Result $id 'BLOQUEADO' 'NEXUS_NOT_CONNECTED' $esperado $visto }
    elseif ($texto -match 'nao consegui falar com ela') { Add-Result $id 'BLOQUEADO' 'NEXUS_UNREACHABLE' $esperado $visto }
    elseif ($texto -match 'limite (?:gratuito|de hoje|do dia|diario)|cota') { Add-Result $id 'BLOQUEADO' 'QUOTA_EXHAUSTED' $esperado $visto }
    elseif ($texto -match 'a nexus nao conseguiu') { Add-Result $id 'REPROVADO' 'NEXUS_FAILED' $esperado $visto }
    else { Add-Result $id 'REPROVADO' $(if ($visto -eq 'ROUTE_WIKIPEDIA') { 'ROUTE_WRONG' } else { 'ANSWER_WRONG' }) $esperado $visto }
    if ($abriu) { Open-App }
    return $true
}

# ================================================================ rodada
$vol = $null; $parar = ''; $meta = [ordered]@{}; $pss = @()
try {
    foreach ($id in $ids) { if ($Medidos -cnotcontains $id -and -not @($Matriz | Where-Object { $_[0] -ceq $id }).Count) { Add-Result $id 'BLOQUEADO' 'WORKER_OUTDATED' } }
    $parar = Wait-Free 10
    if (-not $parar) {
        $d = Shell "dumpsys package $Pkg"
        if ($d -notmatch 'versionCode=(\d+)' -or [int]$Matches[1] -ne [int]$job.versionCode) { $parar = 'VERSION_MISMATCH' }
    }
    if (-not $parar) {
        $proibida = $d -match 'android\.permission\.(READ_SMS|RECEIVE_SMS|SEND_SMS|READ_CALL_LOG|CALL_PHONE|ACCESS_BACKGROUND_LOCATION|QUERY_ALL_PACKAGES)\b'
        if ($proibida) { Add-Result 'QA_PERM' 'REPROVADO' 'FORBIDDEN_PERMISSION' 'EXPECT_NONE' } else { Add-Result 'QA_PERM' 'APROVADO' 'MATCH' 'EXPECT_NONE' }
        $vol = Get-Volume; if ($null -ne $vol) { Set-Volume 0 }   # as respostas sao faladas: a rodada fica muda
        Open-App
        if (-not (Skip-Setup)) { $parar = 'SETUP_NEEDED' }
    }
    if (-not $parar) {
        foreach ($i in 1..30) { $s = Probe; if ($s -and -not $s.preparando) { break }; Pause-Qa 2 }
        $quedas = [int]$s.quedas; $processo = (Shell "pidof $Pkg").Trim()
        $meta = [ordered]@{ instrumento = 'TestProbe'; android = (Shell 'getprop ro.build.version.release').Trim(); modelo = (Shell 'getprop ro.product.model').Trim(); central = [bool]$s.central }
        $pss += Read-Pss
        $ordem = @($Grupos) + @($Matriz | Where-Object { $x = $_[0]; -not @($Grupos | Where-Object { $_ -ccontains $x }).Count } | ForEach-Object { , @($_[0]) })
        foreach ($g in $ordem) {
            $ultimo = -1; for ($k = 0; $k -lt $g.Count; $k++) { if ($ids -ccontains $g[$k]) { $ultimo = $k } }
            if ($ultimo -lt 0) { continue }
            $parar = Wait-Free 10; if ($parar) { break }
            Open-App; Probe '--es nova 1' | Out-Null; $segue = $true
            foreach ($id in $g[0..$ultimo]) {   # quem depende de contexto leva junto as frases anteriores
                if (-not $segue) { Add-Result $id 'PENDENTE' 'CONTEXT_NOT_PROVEN'; continue }
                $caso = $Matriz | Where-Object { $_[0] -ceq $id }
                try { $segue = Test-Phrase $caso } catch { Add-Result $id 'PENDENTE' 'WORKER_ERROR'; [void]$evidencia.Add([ordered]@{ id = $id; erro = "$($_.Exception.Message)" }); $segue = $false }
            }
        }
        $pss += Read-Pss; $s = Probe
        if (-not $s) { Add-Result 'QA_CRASH' 'PENDENTE' 'NO_ANSWER' 'EXPECT_ALIVE' }
        elseif ([int]$s.quedas -gt $quedas) { Add-Result 'QA_CRASH' 'REPROVADO' 'APP_CRASHED' 'EXPECT_ALIVE' }
        elseif ((Shell "pidof $Pkg").Trim() -ne $processo) { Add-Result 'QA_CRASH' 'REPROVADO' 'PROCESS_RESTARTED' 'EXPECT_ALIVE' }
        else { Add-Result 'QA_CRASH' 'APROVADO' 'MATCH' 'EXPECT_ALIVE' }
        $pss = @($pss | Where-Object { $_ }); $pico = ($pss | Measure-Object -Maximum).Maximum
        # Passar aqui nao fecha o P03: faltam a escuta ligada e os 12 minutos parado.
        if ($pss.Count) { if ($pico -gt 400) { Add-Result 'P03' 'REPROVADO' 'PSS_OVER_LIMIT' 'EXPECT_LE_400' (Band-Pss $pico) } else { Add-Result 'P03' 'PARCIAL' 'SHORT_SAMPLE' 'EXPECT_LE_400' (Band-Pss $pico) } }
        $meta.pss_mib = $pss; if ((Shell 'dumpsys battery') -match 'temperature: (\d+)') { $meta.bateria_graus = [int]$Matches[1] / 10 }
    }
}
catch { $parar = 'WORKER_ERROR'; [void]$evidencia.Add([ordered]@{ erro = "$($_.Exception.Message)" }) }
finally { if ($null -ne $vol) { Set-Volume $vol } }
foreach ($id in $ids) { if (-not $feitos.ContainsKey($id)) { Add-Result $id $(if ($parar -and $parar -ne 'WORKER_ERROR') { 'BLOQUEADO' } else { 'PENDENTE' }) $(if ($parar) { $parar } else { 'NOT_MEASURED' }) } }

# Os textos das respostas ficam so no notebook; para fora saem apenas os codigos.
$meta.jobId = $job.jobId; $meta.versionCode = [int]$job.versionCode; $meta.inicio = $inicio.ToString('o'); $meta.fim = (Get-Date).ToString('o'); $meta.casos = @($evidencia)
Save-Json $meta (Join-Path (Join-Path (Split-Path -Parent $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ResultPath)) 'EVIDENCIA') "$($job.jobId).json")
Save-Json ([ordered]@{ schema = 1; jobId = $job.jobId; commit = $job.commit; package = $Pkg; versionCode = [int]$job.versionCode; tests = @($ids | ForEach-Object { $feitos[$_] }) }) $ResultPath
exit 0
