/**
 * Monta o aplicativo de computador para UMA central: o endereço entra no binário e na regra de rede da janela.
 * Uso: NEXUS_SERVER=https://... [ELONEXT_CANAL=teste] [ASSINATURA_DIGITAL=impressão do certificado] node build.ts [--bundles nsis]
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
interface Conf { app: { windows: { label: string; title: string }[]; security: { csp: string } }; [k: string]: unknown }
/** O que muda sobre o tauri.conf.json. O teste tem nome, identificador e pasta próprios; o oficial continua com os de sempre, para atualizar quem já instalou. */
export function edition(conf: Conf, server: string, env: { ELONEXT_CANAL?: string; ASSINATURA_DIGITAL?: string }, script: string): Record<string, unknown> {
  const canal = env.ELONEXT_CANAL ?? ''; if (canal && canal !== 'teste') throw new Error('ELONEXT_CANAL só aceita teste.'); if (env.ASSINATURA_DIGITAL && !/^[0-9A-Fa-f]{40}$/.test(env.ASSINATURA_DIGITAL)) throw new Error('ASSINATURA_DIGITAL é a impressão do certificado, com 40 caracteres.');
  // A regra vem do tauri.conf.json e só troca a central: escrita duas vezes, ela já perdeu a liberação das letras.
  const app: Record<string, unknown> = { security: { csp: conf.app.security.csp.replace('http://localhost:8787', server) } }, name = 'ELONEXT TESTE';
  if (canal) app.windows = conf.app.windows.map((w) => w.label === 'main' ? { ...w, title: name } : w);
  return { app, ...(canal ? { productName: name, identifier: 'tech.elonext.nexus.teste' } : {}), ...(env.ASSINATURA_DIGITAL ? { bundle: { windows: { signCommand: { cmd: 'pwsh', args: ['-NoProfile', '-NonInteractive', '-File', script, '-Assina', '%1'] } } } } : {}) };
}
function main(): number {
  const server = new URL(process.env.NEXUS_SERVER ?? 'http://localhost:8787'); if (server.protocol !== 'https:' && server.hostname !== 'localhost') throw new Error('NEXUS_SERVER precisa ser https.');
  const conf = JSON.parse(readFileSync(new URL('src-tauri/tauri.conf.json', import.meta.url), 'utf8')) as Conf, change = edition(conf, server.origin, process.env, join(import.meta.dirname, 'assinatura.ps1'));
  const bin = new URL('../../node_modules/.bin/tauri' + (process.platform === 'win32' ? '.cmd' : ''), import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), dir = mkdtempSync(join(tmpdir(), 'elonext-')), file = join(dir, 'edicao.json'); writeFileSync(file, JSON.stringify(change));
  try { return spawnSync(bin, ['build', '--config', 'src-tauri/tauri.build.json', '--config', file, ...process.argv.slice(2)], { cwd: import.meta.dirname, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, NEXUS_SERVER: server.origin } }).status ?? 1; } finally { rmSync(dir, { recursive: true, force: true }); }
}
if (import.meta.main) process.exit(main());
