/**
 * Testes REAIS, de baixo consumo, contra a central publicada: uma chamada mínima por integração configurada.
 * Fica fora da suíte simulada. O relatório diz "real" só quando a própria central diz. Uso: NEXUS_URL ADMIN_TOKEN ADMIN_TOTP_SECRET node scripts/live.ts
 */
import { appendFileSync } from 'node:fs';
import { Admin } from './nexus.ts';
export interface Row { id: string; label: string; state: string; ms: number | null; detail: string }
const NAMES: Record<string, string> = { unused: 'Não usado', not_configured: 'Não configurado', configured: 'Configurado', connected: 'Conectado', tested: 'Testado com credenciais reais', simulated: 'Só simulado', error: 'Erro de conexão' };
export async function live(admin: Pick<Admin, 'json'>): Promise<{ environment: string; rows: Row[]; ok: boolean }> {
  const before = await admin.json('GET', 'diagnostics'), tried: string[] = [];
  for (const s of before.services) if (s.configured && s.state !== 'unused') { tried.push(s.id); await admin.json('POST', 'diagnostics/' + s.id).catch(() => {}); }
  const after = await admin.json('GET', 'diagnostics'), rows: Row[] = after.services.map((s: any) => ({ id: s.id, label: s.label, state: s.state, ms: s.tested?.ms ?? null, detail: s.error?.detail ?? (s.missing?.length ? 'Falta ' + s.missing.join(', ') : '') }));
  return { environment: after.environment, rows, ok: tried.length > 0 && rows.filter((r) => tried.includes(r.id)).every((r) => r.state === 'tested' || r.state === 'connected') };
}
export const table = (r: { environment: string; rows: Row[] }): string => `Ambiente: ${r.environment}\n\n| Serviço | Estado | Tempo | Observação |\n|---|---|---|---|\n${r.rows.map((x) => `| ${x.label} | ${NAMES[x.state] ?? x.state} | ${x.ms === null ? '' : x.ms + ' ms'} | ${x.detail.replace(/[|\n]/g, ' ')} |`).join('\n')}\n`;
if (process.argv[1] === import.meta.filename) {
  const { NEXUS_URL, ADMIN_TOKEN, ADMIN_TOTP_SECRET, GITHUB_STEP_SUMMARY } = process.env; if (!NEXUS_URL || !ADMIN_TOKEN || !ADMIN_TOTP_SECRET) throw new Error('Faltam NEXUS_URL, ADMIN_TOKEN e ADMIN_TOTP_SECRET.');
  const a = new Admin(NEXUS_URL); await a.login(ADMIN_TOKEN, ADMIN_TOTP_SECRET); const r = await live(a), t = table(r); console.log(t); if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, '## Testes com credenciais reais\n\n' + t); if (!r.ok) process.exitCode = 1;
}
