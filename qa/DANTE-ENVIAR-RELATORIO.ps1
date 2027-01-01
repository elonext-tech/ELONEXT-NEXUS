# DANTE QA: envia ao Claude um relatorio ja pronto que a API recusou. Windows PowerShell 5.1.
# Nao usa ADB, nao repete teste, nao muda o relatorio e nao para o executor: deixa o mesmo recibo que ele procura.
param([string]$JobId='53179304146-1')
$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$root='C:\DANTE-QA\AUTO'; $state=Join-Path $root 'STATE-LOCAL-AUTO'
if($JobId -cnotmatch '^\d+-\d+$'){throw 'JobId invalido.'}
$report=Join-Path $root "RESULTS-LOCAL-AUTO\QA-$JobId.json"; $receipt=Join-Path $state "$JobId.sent.json"; $sending=Join-Path $state "$JobId.sending.json"
function Save-Json($o,[string]$path){ [IO.File]::WriteAllText("$path.envio",($o|ConvertTo-Json -Compress),(New-Object Text.UTF8Encoding($false))); Move-Item -LiteralPath "$path.envio" -Destination $path -Force }
function Read-Json([string]$path){ [IO.File]::ReadAllText($path)|ConvertFrom-Json }
if(!(Test-Path -LiteralPath $report)){Write-Host "Relatorio nao encontrado: $report" -ForegroundColor Red;return}
if(Test-Path -LiteralPath $receipt){Write-Host "Ja enviado: $((Read-Json $receipt).sessionUrl)" -ForegroundColor Green;return}
$sha=(Get-FileHash -LiteralPath $report -Algorithm SHA256).Hash.ToLowerInvariant()
if((Read-Json (Join-Path $state "$JobId.ready.json")).reportSha -cne $sha){Write-Host 'O relatorio mudou depois de pronto. Nada foi enviado.' -ForegroundColor Red;return}
# ReadAllText, e nao Get-Content: no PowerShell 5.1 o texto do Get-Content vira um objeto no ConvertTo-Json, e a API responde 400.
$text=[IO.File]::ReadAllText($report).Trim()
$r=$text|ConvertFrom-Json
if($r.kind -cne 'DANTE_QA_RESULT' -or $r.jobId -cne $JobId -or $text.Length -gt 65000){Write-Host 'Relatorio fora do contrato. Nada foi enviado.' -ForegroundColor Red;return}
$body=@{text=$text}|ConvertTo-Json -Compress
if(($body|ConvertFrom-Json).text -isnot [string]){Write-Host 'Corpo invalido. Nada foi enviado.' -ForegroundColor Red;return}
$url=[string](Read-Json (Join-Path $root 'CONFIG-LOCAL-AUTO.json')).fireUrl
if($url -cnotmatch '^https://api\.anthropic\.com/v1/claude_code/routines/trig_[A-Za-z0-9]+/fire$'){Write-Host 'Endereco da rotina invalido.' -ForegroundColor Red;return}
# CreateNew falha se o executor estiver enviando agora: nunca dois envios ao mesmo tempo.
$mark=$null
foreach($i in 1..30){ try{$mark=[IO.File]::Open($sending,[IO.FileMode]::CreateNew);break}catch{Start-Sleep -Seconds 2; if(Test-Path -LiteralPath $receipt){Write-Host 'O executor acabou de enviar.' -ForegroundColor Green;return}} }
if(!$mark){Write-Host 'Ha um envio sem resposta. Nada foi repetido; me mostre esta mensagem.' -ForegroundColor Yellow;return}
$b=[Text.Encoding]::UTF8.GetBytes("{`"startedUtc`":`"$([DateTime]::UtcNow.ToString('o'))`",`"reportSha`":`"$sha`"}"); $mark.Write($b,0,$b.Length); $mark.Dispose()
$ptr=[IntPtr]::Zero; $posted=$false
try{
    $sec=[IO.File]::ReadAllText((Join-Path $root 'CLAUDE_TOKEN.dpapi')).Trim()|ConvertTo-SecureString
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    $h=@{Authorization='Bearer '+[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr);'anthropic-version'='2023-06-01';'anthropic-beta'='experimental-cc-routine-2026-04-01'}
    $posted=$true
    $reply=Invoke-RestMethod -Method Post -Uri $url -MaximumRedirection 0 -TimeoutSec 60 -Headers $h -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body))
    Save-Json ([ordered]@{sentUtc=[DateTime]::UtcNow.ToString('o');reportSha=$sha;sessionId=[string]$reply.claude_code_session_id;sessionUrl=[string]$reply.claude_code_session_url}) $receipt
    Remove-Item -LiteralPath $sending
    Write-Host "ENVIADO AO CLAUDE: $($reply.claude_code_session_url)" -ForegroundColor Green
}catch{
    $code=0; try{$code=[int]$_.Exception.Response.StatusCode}catch{}
    $m=[string]$_.ErrorDetails.Message; if(!$m){try{$s=$_.Exception.Response.GetResponseStream();$s.Position=0;$m=(New-Object IO.StreamReader($s)).ReadToEnd()}catch{}}
    try{$m=[string]($m|ConvertFrom-Json).error.message}catch{$m=''}
    if(!$posted -or ($code -ge 400 -and $code -lt 500)){
        # Recusa clara: nenhuma sessao foi aberta.
        Remove-Item -LiteralPath $sending -ErrorAction SilentlyContinue
        Write-Host "RECUSADO (HTTP $code): $m Nada foi perdido; pode repetir." -ForegroundColor Red
    }else{Write-Host 'Sem resposta clara. O executor espera o AUTO_ACK antes de qualquer repeticao.' -ForegroundColor Yellow}
}finally{ $h=$null; if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)} }
