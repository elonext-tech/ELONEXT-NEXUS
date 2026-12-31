import { afterEach, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { Nexus, chat } from './harness.ts';
import { SECRETS, chosen, configure, problems, identityProblems } from '../../../scripts/deploy.ts';
import { live, table, publicSummary } from '../../../scripts/live.ts';
import { INTEGRATIONS } from '../src/integrations.ts';
const at = (p: string) => new URL('../../../' + p, import.meta.url), text = (p: string) => readFileSync(at(p), 'utf8');
let n: Nexus; afterEach(() => n?.stop());
const good = { CLOUDFLARE_API_TOKEN: 'segredo-x', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), INVITE_CODE: 'convite-de-teste', ADMIN_TOKEN: 'z'.repeat(40), ADMIN_TOTP_SECRET: 'JBSWY3DPEHPK3PXP' };

test('publicação para antes de começar e diz tudo que falta, sem mostrar valor', () => {
  expect(problems(good)).toEqual([]); expect(problems({})).toHaveLength(5);
  const bad = problems({ ...good, CLOUDFLARE_ACCOUNT_ID: 'valor-secreto', ADMIN_TOKEN: 'curto', SUPABASE_URL: 'https://x.supabase.co' }); expect(bad).toHaveLength(3); expect(bad.join()).not.toMatch(/valor-secreto|curto/);
});
test('publicar sem os segredos do aplicativo é um modo pedido, não um acidente', () => {
  expect(problems({}, true)).toEqual([]); expect(problems({ CLOUDFLARE_ACCOUNT_ID: 'x' }, true)).toHaveLength(1); expect(problems({ CLOUDFLARE_API_TOKEN: 't' })).toHaveLength(4);
});
test('modo parcial envia só o segredo que existe; montagem da Cloudflare só publica a main', () => {
  expect(chosen({ GROQ_API_KEY: ' g ', INVITE_CODE: '', OUTRO: 'x' })).toEqual({ GROQ_API_KEY: 'g' }); expect(problems({ ADMIN_TOKEN: 'curto' }, true)).toHaveLength(1);
  expect(problems({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'outra' }, true).join()).toMatch(/main/); expect(problems({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main' }, true)).toEqual([]);
});
test('publicação exige identidades no cofre antes de substituir a central', () => {
  expect(identityProblems({}, [])).toHaveLength(2);
  const bound = ['ADMIN_EMAIL', 'BETA_EMAIL'].map(name => ({ name, type: 'secret_text' }));
  expect(identityProblems({}, bound)).toEqual([]);
  expect(identityProblems({}, [{ name: 'ADMIN_EMAIL', type: 'plain_text' }, bound[1]!])).toEqual(['ADMIN_EMAIL deve ser um Secret']);
  expect(identityProblems({ ADMIN_EMAIL: 'inválido', BETA_EMAIL: 'teste@example.invalid' }, [])).toEqual(['ADMIN_EMAIL inválido']);
  expect(identityProblems({ ADMIN_EMAIL: 'admin@example.invalid', BETA_EMAIL: 'teste@example.invalid' }, [])).toEqual([]);
  expect(chosen({ ADMIN_EMAIL: 'admin@example.invalid', BETA_EMAIL: 'teste@example.invalid' })).toEqual({ ADMIN_EMAIL: 'admin@example.invalid', BETA_EMAIL: 'teste@example.invalid' });
});
test('configuração publicada é de homologação, usa D1 e recebe os recursos reais', () => {
  const c = configure(text('apps/api/wrangler.jsonc'), { d1: 'D', kv: 'K' }); expect(c.d1_databases[0].database_id).toBe('D'); expect(c.kv_namespaces[0].id).toBe('K'); expect(c.vars).toEqual({ DATABASE: 'd1', NEXUS_ENV: 'homologacao', DEPLOY_SEEN: '{"worker":[],"build":[]}' });
});
test('segredos do assistente, do deploy e do fluxo do GitHub são os mesmos', () => {
  const flow = text('.github/workflows/publicar.yml'), used = new Set([...flow.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]!)); expect([...used].sort()).toEqual([...new Set(['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', ...SECRETS.need, ...SECRETS.extra])].sort());
  for (const s of INTEGRATIONS.flatMap((i) => i.secrets)) expect(used.has(s), s).toBe(true); expect(flow).not.toMatch(/^\s+(?:push|schedule|pull_request)/m);
  for (const f of ['ci', 'publicar', 'desktop']) for (const m of text(`.github/workflows/${f}.yml`).matchAll(/uses: (\S+)/g)) expect(m[1]).toMatch(/@[0-9a-f]{40}$/);
});
test('verificação real testa só o que está configurado e repete o rótulo da central', async () => {
  n = await Nexus.start({ GROQ_API_KEY: 'a' }); n.net = (u) => u.pathname.endsWith('/models') ? { json: { data: [{ id: 'openai/gpt-oss-120b' }] } } : chat('ok'); const headers = await n.admin();
  const r = await live({ json: async (m, p, b) => (await n.call(m, '/admin/v1/' + p, b, { headers })).json }); expect(r.environment).toBe('simulado'); expect(r.rows.find((x) => x.id === 'groq')!.state).toBe('simulated'); expect(r.ok).toBe(false); expect(table(r)).toContain('Só simulado'); expect(n.calls.length).toBeGreaterThan(0); expect(n.calls.every((c) => JSON.stringify(c).includes("api.groq.com"))).toBe(true);
});

test('resumo público não inclui detalhes de integrações nem oculta resultado', () => {
  const report = { environment: 'homologacao', ok: false, rows: [{ id: 'interno', label: 'privado', state: 'error', ms: 1, detail: 'diagnóstico interno' }] };
  expect(publicSummary(report)).not.toMatch(/interno|privado|homologacao/);
  expect(publicSummary(report)).toContain('não aprovada');
  expect(publicSummary({ ...report, ok: true })).toBe('Verificação concluída.');
});
