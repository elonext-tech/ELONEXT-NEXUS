# Assinatura digital (Authenticode) dos arquivos do Windows. Sem identidade de verdade configurada, nada é assinado: não existe certificado de mentira aqui.
#   -Assina ARQUIVO    assina com o certificado de impressão ASSINATURA_DIGITAL, com carimbo de tempo, e confere em seguida
#   -Confere ARQUIVO   sai com erro se a assinatura não for válida, sem carimbo de tempo ou de outro editor (-Editor)
#   -Prova ARQUIVO     mostra que a conferência recusa ARQUIVO, sem assinatura, e aceita um programa assinado pela Microsoft
param([string]$Assina, [string]$Confere, [string]$Prova, [string]$Editor = $env:ASSINATURA_EDITOR)
$ErrorActionPreference = 'Stop'
function Conferir($f, $quem) {
  $s = Get-AuthenticodeSignature -LiteralPath $f
  if ($s.Status -ne 'Valid') { throw "sem assinatura válida ($($s.Status)): $f" }
  if ($s.SignatureType -ne 'Authenticode') { throw "a assinatura não está dentro do arquivo: $f" }
  if ($s.SignerCertificate.Subject -eq $s.SignerCertificate.Issuer) { throw "o certificado foi emitido por ele mesmo: $f" }
  if (-not $s.TimeStamperCertificate) { throw "sem carimbo de tempo: $f" }
  $nome = $s.SignerCertificate.GetNameInfo('SimpleName', $false)
  if ($quem -and $nome -ne $quem) { throw "assinado por outro editor: $nome" }
  $nome
}
function Assinar($f) {
  if ($env:ASSINATURA_DIGITAL -notmatch '^[0-9A-Fa-f]{40}$') { throw 'falta ASSINATURA_DIGITAL' }
  $tool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\signtool.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
  if (-not $tool) { throw 'não achei o signtool' }
  $tempo = if ($env:ASSINATURA_TEMPO) { $env:ASSINATURA_TEMPO } else { 'http://timestamp.digicert.com' }
  # O carimbo vem de um servidor de fora e às vezes não responde na primeira.
  for ($i = 1; ; $i++) {
    & $tool.FullName sign /sha1 $env:ASSINATURA_DIGITAL /fd SHA256 /tr $tempo /td SHA256 /d ELONEXT $f
    if ($LASTEXITCODE -eq 0) { break }; if ($i -eq 4) { throw "não consegui assinar $f" }; Start-Sleep (5 * $i)
  }
  "assinado por $(Conferir $f $Editor): $f"
}
function Recusa($porque, [scriptblock]$f) { try { [void](& $f) } catch { Write-Host "ok  recusa $porque"; return }; throw "aceitou $porque" }
if ($Assina) { Assinar $Assina }
elseif ($Confere) { "assinatura válida de $(Conferir $Confere $Editor): $Confere" }
elseif ($Prova) {
  $real = "$env:ProgramFiles\PowerShell\7\pwsh.exe"
  Recusa 'instalador sem assinatura' { Conferir $Prova '' }
  Write-Host "ok  aceita assinatura verdadeira de $(Conferir $real '')"
  Recusa 'outro editor' { Conferir $real 'ELONEXT' }
  $copia = Join-Path ([IO.Path]::GetTempPath()) 'alterado.exe'; $b = [IO.File]::ReadAllBytes($real); $b[0x500] = $b[0x500] -bxor 1; [IO.File]::WriteAllBytes($copia, $b)
  try { Recusa 'arquivo alterado depois de assinado' { Conferir $copia '' } } finally { Remove-Item $copia -Force }
  $env:ASSINATURA_DIGITAL = ''; Recusa 'assinar sem identidade' { Assinar $Prova }
} else { throw 'diga o que fazer: -Assina, -Confere ou -Prova' }
