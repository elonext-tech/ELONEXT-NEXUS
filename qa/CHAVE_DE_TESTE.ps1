<#
Uma vez so, no notebook: prepara a chave de TESTE do ELONEXT TESTE (tech.elonext.ai.homologacao) para o segredo DANTE_QA_CHAVE do GitHub.
Usa a que o assinador ja guardou; se nao houver, cria outra. Nunca procura nem le a chave oficial. Sem acentos de proposito (PowerShell 5 sem BOM).
-Pasta e -SemCopiar existem para o teste automatico.
#>
param([string]$Pasta = "$env:LOCALAPPDATA\ELONEXT\assinador", [switch]$SemCopiar)
$ErrorActionPreference = "Stop"
$arquivo = Join-Path $Pasta "teste.keystore"
if (Test-Path -LiteralPath $arquivo) { "Usando a chave de teste que ja existe neste computador." }
else {
    New-Item -ItemType Directory -Force $Pasta | Out-Null
    $c = New-SelfSignedCertificate -Subject "CN=ELONEXT TESTE" -Type CodeSigningCert -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -CertStoreLocation Cert:\CurrentUser\My -NotAfter (Get-Date).AddYears(30)
    try { Export-PfxCertificate -Cert $c -FilePath $arquivo -Password (ConvertTo-SecureString "android" -AsPlainText -Force) | Out-Null }   # quem protege e o segredo inteiro, nao esta senha
    finally { Remove-Item "Cert:\CurrentUser\My\$($c.Thumbprint)" -DeleteKey }
    "Criei uma chave de teste nova."
}
"Arquivo: $arquivo  (guarde: sem ele as proximas versoes de teste nao instalam por cima)"
if ($SemCopiar) { return }
Set-Clipboard ([Convert]::ToBase64String([IO.File]::ReadAllBytes($arquivo)))
Start-Process "https://github.com/elonext-tech/ELONEXT-NEXUS/settings/secrets/actions/new"
"A pagina do GitHub abriu. Name: DANTE_QA_CHAVE    Secret: Ctrl+V    Depois: Add secret"
Read-Host "Quando terminar, aperte Enter: a copia sai da area de transferencia" | Out-Null
Set-Clipboard " "
