# Prova do pacote da Microsoft Store num Windows de verdade: empacota, registra em modo de desenvolvedor, abre com a identidade do pacote e remove.
# Nada é assinado: registrar a pasta aberta não pede certificado, e no envio quem assina é a Loja. Muda uma chave do Windows; feita para o Actions.
# Uso: pwsh apps/desktop/loja.ps1 PASTA SAIDA.msix
param([Parameter(Mandatory)][string]$Pasta, [Parameter(Mandatory)][string]$Saida)
$ErrorActionPreference = 'Stop'; $Pasta = (Resolve-Path $Pasta).Path
Add-Type -Namespace Loja -Name Win -MemberDefinition @'
[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern int GetPackageFullName(IntPtr p, ref uint n, System.Text.StringBuilder s);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
'@
function Need($ok, $why) { if (-not $ok) { throw $why } }
function Running { @(Get-Process -Name ELONEXT -ErrorAction SilentlyContinue | Where-Object Path -eq "$Pasta\ELONEXT.exe") }
$tool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1; Need $tool 'não achei o makeappx'
& $tool.FullName pack /d $Pasta /p $Saida /o; Need ($LASTEXITCODE -eq 0) 'o pacote não fechou: veja o manifesto'; Write-Host 'ok  empacota'
$nome = ([xml](Get-Content -Raw "$Pasta\AppxManifest.xml")).Package.Identity.Name; $chave = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'
if (-not (Test-Path $chave)) { New-Item $chave | Out-Null }; $antes = (Get-ItemProperty $chave).PSObject.Properties['AllowDevelopmentWithoutDevLicense']
try {
  Set-ItemProperty $chave AllowDevelopmentWithoutDevLicense 1 -Type DWord
  Add-AppxPackage -Register "$Pasta\AppxManifest.xml"; $pacote = Get-AppxPackage -Name $nome; Need $pacote 'o Windows não registrou o pacote'; Write-Host "ok  registra $($pacote.PackageFullName)"
  Start-Process "shell:AppsFolder\$($pacote.PackageFamilyName)!ELONEXT"
  for ($i = 0; $i -lt 120; $i++) { $h = [Loja.Win]::FindWindow([NullString]::Value, 'ELONEXT'); if ($h -ne [IntPtr]::Zero -and [Loja.Win]::IsWindowVisible($h)) { break }; Start-Sleep -Milliseconds 250 }
  Need ($i -lt 120) 'não abriu a janela'; Start-Sleep 5; $p = Running; Need ($p.Count -eq 1) "há $($p.Count) cópias"
  $n = [uint32]300; $s = [Text.StringBuilder]::new(300); Need ([Loja.Win]::GetPackageFullName($p[0].Handle, [ref]$n, $s) -eq 0) 'o programa abriu sem a identidade do pacote'; Need ($s.ToString() -eq $pacote.PackageFullName) 'a identidade é de outro pacote'
  Write-Host 'ok  abre com a janela e a identidade do pacote'
} finally {
  Running | Stop-Process -Force -ErrorAction SilentlyContinue; Get-AppxPackage -Name $nome | Remove-AppxPackage -ErrorAction Continue
  if ($antes) { Set-ItemProperty $chave AllowDevelopmentWithoutDevLicense $antes.Value } else { Remove-ItemProperty $chave AllowDevelopmentWithoutDevLicense -ErrorAction SilentlyContinue }
}
Need (-not (Get-AppxPackage -Name $nome)) 'o pacote não saiu'; Write-Host 'ok  remove'
