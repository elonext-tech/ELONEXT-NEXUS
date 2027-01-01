/**
 * Coloca a central no ar, em homologação privada. Repetir é seguro: encontra o que já existe e não recria.
 * Com --parcial, envia só os segredos de SECRETS presentes no ambiente; os que faltam continuam como estão no cofre do Worker, e a central
 * fica fechada enquanto não houver convite nem segredo do painel. Sem --parcial, exige todos os obrigatórios. Nenhum valor é impresso.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { firebaseNames } from '../apps/api/src/firebase.ts';
export const SECRETS = { need: ['INVITE_CODE', 'ADMIN_TOKEN', 'ADMIN_TOTP_SECRET'], extra: ['GROQ_API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'FIREBASE_PROJECT_ID', 'FIREBASE_PROJECT_NUMBER', 'FIREBASE_WEB_API_KEY', 'FIREBASE_APP_ID', 'FIREBASE_ANDROID_APP_IDS', 'FIREBASE_AUTH_DOMAIN', 'RECAPTCHA_SITE_KEY', 'TURSO_URL', 'TURSO_TOKEN', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'NVIDIA_API_KEY', 'ADMIN_EMAIL', 'BETA_EMAIL'] };
type Env = Record<string, string | undefined>;
export const chosen = (raw: Env): Record<string, string> => { const env: Env = { ...raw, ...firebaseNames(raw) }; return Object.fromEntries([...SECRETS.need, ...SECRETS.extra].filter((k) => env[k]?.trim()).map((k) => [k, env[k]!.trim()])); };
/** O que já existe na central como variável comum fica como está: a Cloudflare recusa um segredo com o mesmo nome. */
export const own = (mine: Record<string, string>, there: Array<{ name: string; type: string }>): Record<string, string> => { const plain = new Set(there.filter((b) => b.type !== 'secret_text').map((b) => b.name)); return Object.fromEntries(Object.entries(mine).filter(([k]) => !plain.has(k))); };
/** Tudo que impede publicar, de uma vez, com o nome e nunca com o valor. */
export function problems(env: Env, partial = false): string[] {
  const out = (partial ? [] : ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', ...SECRETS.need]).filter((k) => !env[k]?.trim()).map((k) => 'Falta ' + k);
  if (env.CLOUDFLARE_ACCOUNT_ID && !/^[0-9a-f]{32}$/.test(env.CLOUDFLARE_ACCOUNT_ID.trim())) out.push('CLOUDFLARE_ACCOUNT_ID deve ter 32 letras e números');
  for (const [k, n] of [['INVITE_CODE', 12], ['ADMIN_TOKEN', 32]] as const) if (env[k] && env[k]!.trim().length < n) out.push(`${k} precisa de ${n} caracteres ou mais`);
  if (env.ADMIN_TOTP_SECRET && !/^[A-Z2-7]{16,}$/.test(env.ADMIN_TOTP_SECRET.trim())) out.push('ADMIN_TOTP_SECRET deve usar só A-Z e 2-7, com 16 ou mais');
  for (const [a, b] of [['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'], ['TURSO_URL', 'TURSO_TOKEN']] as const) if (!!env[a]?.trim() !== !!env[b]?.trim()) out.push(`${a} e ${b} vão juntos`);
  if (env.WORKERS_CI && env.WORKERS_CI_BRANCH !== 'main') out.push('Na Cloudflare, só a main publica');
  return out;
}
/** Configuração com os recursos reais; os comentários e o resto do arquivo do projeto continuam valendo. */
interface Binding { name: string; type: string; store_id?: string; secret_name?: string }
// Identidades administrativas só no cofre. Sem configuração, não substitua a central que está no ar.
export function identityProblems(env: Env, there: Binding[]): string[] {
  const errors: string[] = [];
  for (const name of ['ADMIN_EMAIL', 'BETA_EMAIL']) {
    const value = env[name]?.trim();
    const binding = there.find((b) => b.name === name);
    if (binding && !['secret_text', 'secrets_store_secret'].includes(binding.type)) errors.push(name + ' deve ser um Secret');
    else if (value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) errors.push(name + ' inválido');
    else if (!value && !binding) errors.push('Falta o Secret ' + name);
  }
  return errors;
}
const ABOUT = /FIREBASE|CAPTCHA|APP_?CHECK/i, KNOWN = new Set([...SECRETS.need, ...SECRETS.extra, 'DATABASE', 'NEXUS_ENV', 'ADMIN_EMAIL', 'BETA_EMAIL', 'ADMIN_RECOVERY', 'DEPLOY_SEEN', 'DEPLOY_COMMIT']);
/** Publicar troca todas as ligações: as do Secrets Store precisam ir junto, ou somem. DEPLOY_SEEN guarda só nomes, para a central dizer onde cada um estava. */
export function configure(jsonc: string, ids: { d1: string; kv: string }, there: Binding[] = [], build: Env = {}): Record<string, any> {
  const c = JSON.parse(jsonc.replace(/^\s*\/\/.*$/gm, '')); c.d1_databases[0].database_id = ids.d1; c.kv_namespaces[0].id = ids.kv;
  const far = there.filter((b) => b.type === 'secrets_store_secret'); if (far.length) c.secrets_store_secrets = far.map((b) => ({ binding: b.name, store_id: b.store_id, secret_name: b.secret_name }));
  c.vars = { ...c.vars, ...(/^[0-9a-f]{40}$/.test(build.WORKERS_CI_COMMIT_SHA ?? '') ? { DEPLOY_COMMIT: build.WORKERS_CI_COMMIT_SHA } : {}), DEPLOY_SEEN: JSON.stringify({ worker: there.filter((b) => ABOUT.test(b.name) ? b.name !== 'DEPLOY_SEEN' : /^(?:plain_text|secret_text|secrets_store_secret|json)$/.test(b.type) && !KNOWN.has(b.name)).map((b) => `${b.name}:${b.type}`).sort(), build: Object.keys(build).filter((k) => ABOUT.test(k) && build[k]?.trim()).sort() }) }; return c;
}
async function main(): Promise<void> {
  const env = process.env, bad = problems(env, process.argv.includes('--parcial')), all = chosen(env); if (bad.length) throw new Error(bad.join('\n'));
  const root = join(import.meta.dirname, '..'), api = join(root, 'apps/api'), file = join(api, 'wrangler.deploy.json'), secrets = join(api, '.secrets.json'), token = env.CLOUDFLARE_API_TOKEN?.trim() || 'injetado-pelo-proxy';
  let account = env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? ''; const cf = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts${account && '/' + account}${path && '/' + path}`, { method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000) }), j = await r.json().catch(() => ({})) as { success?: boolean; result: T; errors?: Array<{ code: number; message: string }> };
    if (!r.ok || !j.success) throw new Error(`Cloudflare recusou ${path.split('?')[0] || 'a lista de contas'}: ${r.status} ${(j.errors ?? []).map((e) => e.code + ' ' + e.message).join('; ')}`); return j.result;
  };
  if (!account) { const all = await cf<Array<{ id: string }>>('GET', ''); if (all.length !== 1) throw new Error(`O token alcança ${all.length} contas. Limite a uma, ou informe CLOUDFLARE_ACCOUNT_ID.`); account = all[0]!.id; }
  const wrangler = (args: string[], keep = false): string => { const { PATH, HOME, HTTPS_PROXY, HTTP_PROXY, NO_PROXY, NODE_EXTRA_CA_CERTS } = env, r = spawnSync(join(root, 'node_modules/.bin/wrangler'), [...args, '-c', 'wrangler.deploy.json'], { cwd: api, encoding: 'utf8', stdio: ['ignore', keep ? 'pipe' : 'inherit', 'inherit'], env: Object.fromEntries(Object.entries({ CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, PATH, HOME, HTTPS_PROXY, HTTP_PROXY, NO_PROXY, NODE_EXTRA_CA_CERTS, CI: '1', WRANGLER_SEND_METRICS: 'false' }).filter(([, v]) => v)) as any }); if (r.status) throw new Error('wrangler ' + args[0] + ' falhou'); return r.stdout ?? ''; };
  const name = 'elonext-nexus', there = await cf<{ bindings?: Binding[] }>('GET', `workers/scripts/${name}/settings`).then((s) => s.bindings ?? [], (x: Error) => { if (/settings: 404\b/.test(x.message)) return []; throw x; }), send = own(all, there), some = Object.keys(send).length > 0;   // na primeira vez, ainda não existe
  const identities = identityProblems(env, there); if (identities.length) throw new Error(identities.join('\n'));
  const dbs = await cf<Array<{ name: string; uuid: string }>>('GET', 'd1/database?name=' + name), d1 = dbs.find((d) => d.name === name)?.uuid ?? (await cf<{ uuid: string }>('POST', 'd1/database', { name })).uuid;
  const kvs = await cf<Array<{ title: string; id: string }>>('GET', 'storage/kv/namespaces?per_page=100'), kv = kvs.find((k) => k.title === name + '-hot')?.id ?? (await cf<{ id: string }>('POST', 'storage/kv/namespaces', { title: name + '-hot' })).id;
  try {
    writeFileSync(file, JSON.stringify(configure(readFileSync(join(api, 'wrangler.jsonc'), 'utf8'), { d1, kv }, there, env)));
    if (some) writeFileSync(secrets, JSON.stringify(send), { mode: 0o600 });
    wrangler(['d1', 'migrations', 'apply', 'DB', '--remote']); const out = wrangler(['deploy', ...(some ? ['--secrets-file', '.secrets.json'] : [])], true);
    const url = out.match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0]; if (!url) throw new Error('Publicado, mas sem endereço workers.dev. Ative o subdomínio no painel Workers & Pages.');
    let live = false; for (let i = 0; i < 12 && !live; i++) { live = await fetch(url + '/v1/health', { signal: AbortSignal.timeout(10_000) }).then((r) => r.ok, () => false); if (!live) await new Promise((r) => setTimeout(r, 5000)); }
    if (!live) throw new Error('A central foi publicada, mas não respondeu em um minuto');
    console.log('Central publicada e respondendo.'); if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, 'url=https://elonext-nexus.pages.dev\n'); if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `## ELONEXT NEXUS no ar\n\n- Site: https://elonext-nexus.pages.dev/\n\nPublicação verificada.\n`);
  } finally { rmSync(file, { force: true }); rmSync(secrets, { force: true }); }
}
if (process.argv[1] === import.meta.filename) main().catch((x) => { console.error(x instanceof Error ? x.message : x); process.exitCode = 1; });
