/**
 * Pasta do pacote MSIX para a Microsoft Store. Quem assina é a própria Loja, depois da análise: aqui não entra certificado nenhum.
 * A identidade vem do Partner Center (Identidade do produto) e mora nas variáveis do repositório. Sem ela, a pasta sai com uma identidade de prova, que não é enviada.
 * Uso: node apps/desktop/loja.ts PROGRAMA.exe PASTA
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export interface Identity { name: string; publisher: string; display: string }
export const TRIAL: Identity = { name: 'ELONEXT.Prova', publisher: 'CN=00000000-0000-0000-0000-000000000000', display: 'ELONEXT' };
/** Tudo ou nada: identidade pela metade faria a Loja recusar o pacote no fim do caminho. */
export function identity(env: Record<string, string | undefined>): Identity | null {
  const v = [env.LOJA_NOME, env.LOJA_EDITOR, env.LOJA_EDITOR_NOME].map((x) => x?.trim() ?? ''); if (v.every((x) => !x)) return null;
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(v[0]!) || !/^CN=.{1,500}$/.test(v[1]!) || !v[2]) throw new Error('Preencha LOJA_NOME, LOJA_EDITOR (começa com CN=) e LOJA_EDITOR_NOME como aparecem no Partner Center.');
  return { name: v[0]!, publisher: v[1]!, display: v[2]! };
}
/** A Loja não aceita 0 no primeiro número e reserva o quarto: 0.1.5 vira 1.1.5.0. A ordem entre versões continua a mesma. */
export function storeVersion(v: string): string { const n = v.split('.').map(Number); if (n.length !== 3 || n.some((x) => !Number.isInteger(x) || x < 0 || x > 999)) throw new Error('Versão inválida: ' + v); return `${n[0]! + 1}.${n[1]}.${n[2]}.0`; }
const x = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const manifest = (id: Identity, version: string): string => `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:desktop="http://schemas.microsoft.com/appx/manifest/desktop/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap desktop rescap">
  <Identity Name="${x(id.name)}" Publisher="${x(id.publisher)}" Version="${storeVersion(version)}" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>ELONEXT</DisplayName>
    <PublisherDisplayName>${x(id.display)}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources><Resource Language="pt-BR" /></Resources>
  <Applications>
    <Application Id="ELONEXT" Executable="ELONEXT.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="ELONEXT" Description="Assistente em português para o seu computador." BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png" />
      <Extensions>
        <desktop:Extension Category="windows.startupTask" Executable="ELONEXT.exe" EntryPoint="Windows.FullTrustApplication">
          <desktop:StartupTask TaskId="ELONEXT" Enabled="false" DisplayName="ELONEXT" />
        </desktop:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities>
    <Capability Name="internetClient" />
    <rescap:Capability Name="runFullTrust" />
    <DeviceCapability Name="microphone" />
  </Capabilities>
</Package>
`;
function main(exe: string, out: string): void {
  const id = identity(process.env), here = import.meta.dirname, version = (JSON.parse(readFileSync(join(here, 'src-tauri/tauri.conf.json'), 'utf8')) as { version: string }).version;
  rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'Assets'), { recursive: true }); copyFileSync(exe, join(out, 'ELONEXT.exe')); writeFileSync(join(out, 'AppxManifest.xml'), manifest(id ?? TRIAL, version));
  const win = process.platform === 'win32', icons = mkdtempSync(join(tmpdir(), 'elonext-icones-')), r = spawnSync(join(here, '../../node_modules/.bin/tauri' + (win ? '.cmd' : '')), ['icon', join(here, 'src-tauri/icons/icon.png'), '-o', icons], { stdio: ['ignore', 'ignore', 'inherit'], shell: win });
  try { if (r.status) throw new Error('Não consegui preparar os ícones.'); for (const n of ['StoreLogo', 'Square44x44Logo', 'Square150x150Logo']) copyFileSync(join(icons, n + '.png'), join(out, 'Assets', n + '.png')); } finally { rmSync(icons, { recursive: true, force: true }); }
  console.log(id ? 'identidade da Loja' : 'identidade de prova: preencha as variáveis da Loja para gerar o pacote de envio', storeVersion(version));
}
if (import.meta.main) main(process.argv[2]!, process.argv[3]!);
