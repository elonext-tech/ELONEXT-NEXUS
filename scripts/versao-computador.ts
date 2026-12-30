/** Escolhe a versão do instalador: a do tauri.conf.json ou, se ela já saiu, a seguinte. Uso: node scripts/versao-computador.ts PASTA_DE_SAIDA (com NEXUS_SERVER) */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { desktopCode } from '../packages/core/src/version.ts';
const root = new URL('../', import.meta.url), config = new URL('apps/desktop/src-tauri/tauri.conf.json', root), code = (v: number[]): number => desktopCode(v.join('.'));
export function next(now: string, used: number[]): number[] { const v = now.split('.').map(Number), top = Math.max(0, ...used); while (code(v) <= top) { v[2]!++; if (v[2]! > 999) { v[1]!++; v[2] = 0; } if (v[1]! > 999) { v[0]!++; v[1] = 0; } } return v; }
/** A central pode estar trocando de versão no mesmo push: espera até dois minutos. */
async function answer(url: string): Promise<Response> { for (let i = 0; ; i++) { const r = await fetch(url).catch(() => null); if (r?.ok) return r; if (i === 12) throw new Error('a central não respondeu: ' + (r?.status ?? 'sem rede')); await new Promise((f) => setTimeout(f, 10_000)); } }
/** As novidades ficam em apps/desktop/NOVIDADES.md, uma por linha, escritas para quem usa. */
export async function main(out: string): Promise<void> {
  const text = readFileSync(config, 'utf8'), now = (JSON.parse(text) as { version: string }).version, r = await answer(process.env.NEXUS_SERVER + '/v1/downloads');
  // last_codes conta também o Beta e as retiradas; a lista fica para a central que ainda não o devolve.
  const d = (await r.json()) as { items: { platform: string; version_code: number }[]; last_codes?: Record<string, number> }, used = [d.last_codes?.['tech.elonext.nexus'] ?? 0, d.last_codes?.['tech.elonext.nexus.teste'] ?? 0, ...d.items.filter((i) => i.platform === 'windows').map((i) => i.version_code)], v = next(now, used), name = v.join('.');
  writeFileSync(config, text.replace(`"version": "${now}"`, `"version": "${name}"`)); mkdirSync(out, { recursive: true });
  const notes = readFileSync(new URL('apps/desktop/NOVIDADES.md', root), 'utf8').split('\n').filter((l) => l.startsWith('- ')).join('\n').slice(0, 3500); writeFileSync(out + '/versao.json', JSON.stringify({ platform: 'windows', version_code: code(v), version_name: name, notes })); console.log('versão', name, code(v));
}
if (import.meta.main) await main(process.argv[2]!);
