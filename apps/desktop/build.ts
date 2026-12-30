/** Monta o aplicativo de computador para UMA central: o endereço entra no binário e na regra de rede da janela. Uso: NEXUS_SERVER=https://... node build.ts [--bundles deb] */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const server = new URL(process.env.NEXUS_SERVER ?? 'http://localhost:8787'); if (server.protocol !== 'https:' && server.hostname !== 'localhost') throw new Error('NEXUS_SERVER precisa ser https.');
// A regra vem do tauri.conf.json e só troca a central: escrita duas vezes, ela já perdeu a liberação das letras.
const csp = (JSON.parse(readFileSync(new URL('src-tauri/tauri.conf.json', import.meta.url), 'utf8')) as { app: { security: { csp: string } } }).app.security.csp.replace('http://localhost:8787', server.origin);
const bin = new URL('../../node_modules/.bin/tauri' + (process.platform === 'win32' ? '.cmd' : ''), import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const r = spawnSync(bin, ['build', '--config', 'src-tauri/tauri.build.json', ...process.argv.slice(2)], { cwd: import.meta.dirname, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, NEXUS_SERVER: server.origin, TAURI_CONFIG: JSON.stringify({ app: { security: { csp } } }) } }); process.exit(r.status ?? 1);
