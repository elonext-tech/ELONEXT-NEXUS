/** Critérios do ELONEXT SECURITY SHIELD que a central precisa cumprir sozinha. Tudo aqui roda contra o simulador local. */
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findSecrets } from '../../../scripts/secrets.ts';
import { Nexus, ORIGIN, SECRETS, chat, empty, totp } from './harness.ts';
let n: Nexus; const start = async (vars: Record<string, string> = {}) => { n = await Nexus.start(vars); n.net = () => empty; return n; }; afterEach(() => n?.stop());
const now = Math.floor(Date.now() / 1000), { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwt = (claims: object, kid = 'k1', key = privateKey) => { const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'), m = `${b({ alg: 'RS256', typ: 'JWT', kid })}.${b(claims)}`; return `${m}.${sign('RSA-SHA256', Buffer.from(m), key).toString('base64url')}`; };
const jwks = { json: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] } };
const freshCode = () => n.sql("DELETE FROM quota WHERE bucket LIKE 'totp%'");

/** Quantos pedidos passam antes do freio. A janela vira a cada minuto; se a virada cair no meio, a contagem recomeça uma vez. */
const passes = async (limit: number, go: (i: number) => Promise<{ status: number }>): Promise<number> => { for (let i = 0; i <= 2 * limit; i++) { const { status } = await go(i); if (status === 429) return i; expect(status).toBe(200); } return Infinity; };
describe('limites', () => {
  test('um endereço só não derruba a central nem chega ao banco depois do teto', async () => {
    await start(); const headers = { 'cf-connecting-ip': '203.0.113.50' }, ok = await passes(300, () => n.call('GET', '/v1/health', undefined, { headers }));
    expect(ok).toBeGreaterThanOrEqual(300); expect(ok).toBeLessThanOrEqual(600); expect((await n.call('GET', '/v1/health', undefined, { headers: { 'cf-connecting-ip': '203.0.113.51' } })).status).toBe(200);
  });
  test('um aparelho só também tem teto, mesmo trocando de endereço', async () => {
    await start(); const { token } = await n.device(); const ok = await passes(120, (i) => n.call('GET', '/v1/account', undefined, { token, headers: { 'cf-connecting-ip': `198.51.100.${i}` } })); expect(ok).toBeGreaterThanOrEqual(120); expect(ok).toBeLessThanOrEqual(240);
  });
  test('o mesmo convite não cria contas sem fim num dia', async () => {
    await start(); await n.sql("INSERT INTO flags(key,value) VALUES('limits.accounts_per_day','2')"); await n.device(); const { token } = await n.device(); await expect(n.device()).rejects.toThrow(/quota_exhausted/);
    const code = (await n.call('POST', '/v1/devices/link', undefined, { token })).json.code; expect((await n.device({ invite: undefined, link_code: code })).token).toBeTruthy();   // juntar aparelho não é conta nova
  });
});

describe('arquivos', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');
  test('imagem é reconhecida pelo conteúdo, não pelo nome nem pelo tipo declarado', async () => {
    await start(); const { token } = await n.device(), send = (data: string, mime = 'image/png') => n.ask(token, 'o que tem nesta imagem?', { attachments: [{ type: 'image', mime, data }] });
    for (const [data, mime] of [[btoa('<svg onload=alert(1)>'), 'image/png'], [btoa('MZ executavel'), 'image/jpeg'], [png, 'image/svg+xml'], [png, 'image/jpeg'], ['não é base64!', 'image/png']] as const) expect((await send(data, mime)).status, mime).toBe(415);
    expect((await send(png)).status).toBe(200);
  });
  test('base64 quebrado em linhas, como o do Android, continua aceito', async () => { await start(); const { token } = await n.device(); expect((await n.ask(token, 'o que tem nesta imagem?', { attachments: [{ type: 'image', mime: 'image/png', data: png.slice(0, 8) + '\n' + png.slice(8) + '\n' }] })).status).toBe(200); });
  test('dado pessoal bem no corte do anexo não escapa pela metade', async () => {
    await start({ GROQ_API_KEY: 'x' }); n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Resumo.') : empty); const { token } = await n.device(), many = 'cliente@exemplo-de-empresa.com.br '.repeat(40);
    for (const at of [24_000, 24_100, 25_000]) { n.bodies = []; const data = many + 'a '.repeat(20_000).slice(0, at - many.length - 8) + '4111 1111 1111 1111 fim ' + 'b '.repeat(3000); expect((await n.ask(token, 'resume este arquivo ' + at, { attachments: [{ type: 'text', data }] })).status).toBe(200); const sent = JSON.stringify(n.bodies); expect(sent).toContain('a a a'); expect(sent, String(at)).not.toMatch(/4111/); }
  });
  test('texto com conteúdo binário é recusado', async () => { await start(); const { token } = await n.device(); expect((await n.ask(token, 'resume', { attachments: [{ type: 'text', name: 'x.txt', data: 'PK\u0003\u0004\u0000\u0000' }] })).status).toBe(415); });
  test('dado pessoal no nome do arquivo não vai ao provedor', async () => {
    await start({ GROQ_API_KEY: 'x' }); n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Resumo.') : empty); const { token } = await n.device();
    await n.ask(token, 'resume este arquivo', { attachments: [{ type: 'text', name: 'cliente 529.982.247-25.txt', data: 'texto' }] }); const sent = JSON.stringify(n.bodies); expect(sent).toContain('cliente'); expect(sent).not.toContain('529.982.247-25');
  });
});

describe('Firebase', () => {
  const good = { iss: 'https://securetoken.google.com/p1', aud: 'p1', sub: 'uid-9', iat: now - 5, exp: now + 3000, auth_time: now - 5 }, link = (token: string, id_token: string) => n.call('POST', '/v1/account/firebase', { id_token }, { token });
  test('vincular conta exige login recente', async () => {
    await start({ FIREBASE_PROJECT_ID: 'p1' }); n.net = () => jwks; const { token } = await n.device();
    expect((await link(token, jwt({ ...good, auth_time: now - 3600 }))).status).toBe(403); expect((await link(token, jwt(good))).status).toBe(200);
  });
  test('com a chave pública do projeto, conta desativada ou sessão revogada é recusada', async () => {
    await start({ FIREBASE_PROJECT_ID: 'p1', FIREBASE_WEB_API_KEY: 'publica' }); let user: any; n.net = (u) => (u.hostname === 'identitytoolkit.googleapis.com' ? { json: user } : jwks); const { token } = await n.device(), u = (o: object) => ({ users: [{ localId: 'uid-9', validSince: String(now - 100), ...o }] });
    for (user of [u({ disabled: true }), u({ validSince: String(now) }), u({ localId: 'outro' }), { users: [] }]) expect((await link(token, jwt(good))).status, JSON.stringify(user)).toBe(403);
    user = u({}); expect((await link(token, jwt(good))).status).toBe(200);
  });
  test('chave desconhecida não faz a central buscar as chaves do Google a cada pedido', async () => {
    await start({ FIREBASE_PROJECT_ID: 'p1' }); n.net = () => jwks; const { token } = await n.device(); for (let i = 0; i < 5; i++) expect((await link(token, jwt(good, 'k' + (i + 5)))).status).toBe(403); expect(n.calls.length).toBeLessThanOrEqual(1);
  });
});

test('Google fora do ar não vira login inválido nem fica guardado', async () => {
  await start({ FIREBASE_PROJECT_ID: 'p1' }); let down = true; n.net = () => (down ? { status: 503, json: { error: 'x' } } : jwks); const { token } = await n.device(), id_token = jwt({ iss: 'https://securetoken.google.com/p1', aud: 'p1', sub: 'uid-8', iat: now - 5, exp: now + 3000, auth_time: now - 5 }), link = () => n.call('POST', '/v1/account/firebase', { id_token }, { token });
  expect((await link()).status).toBe(503); down = false; expect((await link()).status).toBe(200);
});

describe('App Check', () => {
  const good = { iss: 'https://firebaseappcheck.googleapis.com/123', aud: ['projects/123', 'projects/p1'], sub: '1:123:android:abc', iat: now - 5, exp: now + 3000 };
  const ask = (token: string, check?: string) => n.ask(token, 'oi', {}, check ? { 'x-firebase-appcheck': check } : {});
  test('primeiro só mede; ligado, recusa quem não prova o aplicativo', async () => {
    await start({ FIREBASE_PROJECT_NUMBER: '123', FIREBASE_ANDROID_APP_IDS: good.sub }); n.net = () => jwks; const { token } = await n.device();
    expect((await ask(token)).status).toBe(200); expect((await ask(token, jwt(good))).status).toBe(200); expect((await ask(token, jwt({ ...good, aud: ['projects/9'] }))).status).toBe(200);
    const seen = async (k: string) => (await n.sql('SELECT value FROM metric_days WHERE name=?', 'appcheck.android.' + k))[0]?.value; expect([await seen('missing'), await seen('ok'), await seen('invalid')]).toEqual([2, 1, 1]);   // o cadastro também conta
    await n.sql("INSERT INTO flags(key,value) VALUES('appcheck.android','on')");
    for (const bad of [undefined, jwt({ ...good, iss: 'https://firebaseappcheck.googleapis.com/9' }), jwt({ ...good, exp: now - 1 }), jwt({ ...good, aud: ['projects/9'] }), jwt({ ...good, sub: '1:123:android:outro' }), jwt(good, 'k1', generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey)]) expect((await ask(token, bad)).status).toBe(403);
    expect((await ask(token, jwt(good))).status).toBe(200);
  });
});

test('App Check: Google fora do ar não derruba ninguém enquanto só mede, e cadastro barrado não grava', async () => {
  await start({ FIREBASE_PROJECT_NUMBER: '123' }); n.net = () => ({ status: 503 }); const check = jwt({ iss: 'https://firebaseappcheck.googleapis.com/123', aud: ['projects/123'], exp: now + 3000 }), { token } = await n.device();
  expect((await n.ask(token, 'oi', {}, { 'x-firebase-appcheck': check })).status).toBe(200);
  for (let i = 0; i < 15; i++) await n.call('POST', '/v1/devices/register', { platform: 'web', invite: 'x' }, { headers: { 'cf-connecting-ip': '9.9.9.9' } });
  expect((await n.sql("SELECT value FROM metric_days WHERE name='appcheck.web.missing'"))[0]?.value).toBe(10);
});

describe('painel', () => {
  test('ação sensível pede o código de novo depois de cinco minutos', async () => {
    await start(); const headers = await n.admin(), flag = () => n.call('POST', '/admin/v1/flags', { key: 'research.enabled', value: 'on' }, { headers }); expect((await flag()).status).toBe(200);
    await n.sql('UPDATE admin_sessions SET confirmed_until=0'); expect((await flag()).json).toMatchObject({ status: 403, code: 'reauth_required' });
    for (const [m, p, b] of [['GET', 'export'], ['POST', 'restore', { ndjson: '{}' }], ['POST', 'knowledge/1', { action: 'reject' }], ['POST', 'knowledge', { items: [{ title: 'a', body: 'b', source: 'c', license: 'd' }] }]] as const) expect((await n.call(m, '/admin/v1/' + p, b, { headers })).json?.code, p).toBe('reauth_required');
    expect((await n.call('GET', '/admin/v1/overview', undefined, { headers })).status).toBe(200);
    const confirm = (code: string) => n.call('POST', '/admin/v1/confirm', { totp: code }, { headers }); expect((await confirm('000000')).status).toBe(403); expect((await confirm(totp(SECRETS.ADMIN_TOTP_SECRET))).status).toBe(403);   // o código do login não vale duas vezes
    await freshCode(); expect((await confirm(totp(SECRETS.ADMIN_TOTP_SECRET))).status).toBe(200); expect((await flag()).status).toBe(200);
  });
  test('adivinhar o código da confirmação trava', async () => { await start(); const headers = await n.admin(); let last = 0; for (let i = 0; i < 7; i++) last = (await n.call('POST', '/admin/v1/confirm', { totp: '000000' }, { headers })).status; expect(last).toBe(429); });
  test('encerrar todas as sessões derruba as outras', async () => {
    await start(); const a = await n.admin(); await freshCode(); const b = await n.admin(); expect((await n.call('DELETE', '/admin/v1/sessions', undefined, { headers: { cookie: a.cookie!, origin: 'https://mau.exemplo' } })).status).toBe(403);
    expect((await n.call('DELETE', '/admin/v1/sessions', undefined, { headers: a })).status).toBe(200); for (const headers of [a, b]) expect((await n.call('GET', '/admin/v1/overview', undefined, { headers })).status).toBe(401);
  });
  test('o registro de alterações não pode ser mudado nem apagado', async () => {
    await start(); await n.admin(); await expect(n.sql("UPDATE audit SET actor='outro'")).rejects.toThrow(/protegido/); await expect(n.sql('DELETE FROM audit')).rejects.toThrow(/protegido/); expect(await n.sql('SELECT 1 FROM audit')).not.toHaveLength(0);
  });
  test('toda rota do painel recusa quem não entrou, inclusive com credencial de aparelho', async () => {
    await start(); const { token } = await n.device(); const { openapi } = await import('@nexus/contracts'); let seen = 0;
    for (const [path, ops] of Object.entries(openapi.paths as Record<string, object>)) if (path.startsWith('/admin/') && !/^\/admin\/v1\/(?:login|google)$/.test(path)) for (const m of Object.keys(ops)) { seen++; for (const o of [{}, { token }]) expect((await n.call(m.toUpperCase(), path.replace('{id}', '1'), undefined, { ...o, headers: { origin: ORIGIN } })).status, m + path).toBe(401); }
    expect(seen).toBeGreaterThan(12);
  });
});

describe('informação pública', () => {
  test('diagnóstico sempre exige sessão ADM, inclusive após prova recente ou flag antiga', async () => {
    await start({ NEXUS_ENV: 'homologacao' });
    const open = async () => (await n.call('GET', '/v1/homologation')).status; expect(await open()).toBe(401);
    await n.sql("INSERT INTO homologation(run,step,at,state,ms,detail) VALUES('r','x',?,'ok',1,'{}')", now); expect(await open()).toBe(401);
    await n.sql("INSERT INTO flags(key,value) VALUES('homologation.public','on')"); expect(await open()).toBe(401);
    const d = await n.device(); expect((await n.call('GET', '/v1/homologation', undefined, { token: d.token })).status).toBe(401);
    expect((await n.call('GET', '/v1/homologation', undefined, { headers: await n.admin() })).status).toBe(200);
  });
  test('o contrato público não lista o painel', async () => { await start(); const r = await n.call('GET', '/v1/openapi.json'); expect(r.json.paths['/v1/ask']).toBeTruthy(); expect(r.text).not.toMatch(/\/admin|Admin/); });
});

describe('sessão e retenção', () => {
  test('aparelho parado há um ano perde o acesso, e a manutenção apaga o que ninguém mais alcança', async () => {
    await start(); const old = await n.device(), live = await n.device(), kept = await n.device();
    for (const d of [old, live]) await n.call('POST', '/v1/sync', { since: 0, changes: [{ collection: 'note', id: 'n1', base_rev: 0, data: { text: 'oi' } }] }, { token: d.token });
    await n.sql('UPDATE devices SET last_seen_day=last_seen_day-366 WHERE id IN (?,?)', old.device_id, kept.device_id); await n.sql("UPDATE accounts SET firebase_uid='u' WHERE id=?", kept.account_id); expect((await n.call('GET', '/v1/account', undefined, { token: old.token })).status).toBe(401);
    await n.call('POST', '/admin/v1/maintenance', undefined, { headers: await n.admin() });
    expect(await n.sql('SELECT account_id FROM sync_items')).toEqual([{ account_id: live.account_id }]); expect((await n.sql('SELECT id FROM accounts')).map((x) => x.id).sort()).toEqual([live.account_id, kept.account_id].sort());   // quem tem login ainda consegue voltar
  });
  test('o cookie do navegador é renovado no uso', async () => {
    await start(); const r = await n.call('POST', '/v1/devices/register', { platform: 'web', invite: SECRETS.INVITE_CODE, cookie: true }, { headers: { origin: ORIGIN } }), cookie = r.headers.get('set-cookie')!.split(';')[0]!;
    expect((await n.call('GET', '/v1/account', undefined, { headers: { cookie } })).headers.get('set-cookie')).toMatch(/^__Host-nexus=nxd_.*HttpOnly; Secure; SameSite=Strict/); expect((await n.call('GET', '/v1/account', undefined, { token: (await n.device()).token })).headers.get('set-cookie')).toBeNull();
  });
});

describe('repositório', () => {
  const root = new URL('../../../', import.meta.url).pathname; let files: string[]; beforeAll(() => { files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean); });
  test('o detector acha credenciais e ignora exemplos', () => {
    const j = (...x: string[]) => x.join('');   // montadas aos pedaços para este arquivo não ser o achado
    for (const s of [j('gsk', '_', 'aB3dE5gH7jK9mN1pQ3sT5vW7'), j('ghp', '_', 'aB3dE5gH7jK9mN1pQ3sT5vW7xY9zA1bC3dE5'), j('AI', 'za', 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q'), j('sb_', 'secret_', 'aB3dE5gH7jK9mN1pQ3sT5v'), j('-----BEGIN ', 'PRIVATE KEY-----')]) expect(findSecrets('x.ts', s), s.slice(0, 6)).toHaveLength(1);
    for (const s of [j('AS', 'IA', 'ABCDEFGHIJKLMNOP'), j('npm', '_', 'aB3dE5gH7jK9mN1pQ3sT5vW7xY9zA1bC3dE5'), j('hf', '_', 'aBcdEfghIjklmNopqRstuVwxyzAbCdEfGh'), j('sk', '_live_', 'aB3dE5gH7jK9mN1p')]) expect(findSecrets('x.ts', s), s.slice(0, 6)).toHaveLength(1);
    expect(findSecrets('x.ts', "GROQ_API_KEY: 'a', token: process.env.TOKEN")).toEqual([]); expect(findSecrets('app/keystore.properties', '')).toHaveLength(1); expect(findSecrets('x.jks', '')).toHaveLength(1); expect(findSecrets('.env.example', 'A=')).toEqual([]);
  });
  test('bloqueia hash de identidade e e-mail pessoal fora de fixtures', () => {
    expect(findSecrets('apps/api/src/auth.ts', "const OWNER = '" + '1'.repeat(64) + "'")).toContain('apps/api/src/auth.ts:1: identidade pessoal');
    expect(findSecrets('docs/qualquer.md', 'nome' + '@' + 'gmail.com')).toContain('docs/qualquer.md:1: e-mail pessoal');
    expect(findSecrets('apps/api/test/example.test.ts', 'nome' + '@' + 'gmail.com')).toEqual([]);
    expect(findSecrets('x.pfx', '')).toHaveLength(1);
  });
  test('arquivo com acento no nome também é lido', () => {
    const d = mkdtempSync(join(tmpdir(), 'nx-')); try {
      const git = (...a: string[]) => execFileSync('git', ['-C', d, ...a], { stdio: 'pipe' }); git('init', '-q'); writeFileSync(join(d, 'configuração.ts'), 'const k = "gsk_' + 'a1B2'.repeat(8) + '"'); git('add', '-A');
      // A máquina da integração não tem identidade do Git: o teste leva a sua, e a conferência de quem assina continua valendo.
      const env = { ...process.env, GIT_AUTHOR_NAME: 'Teste', GIT_AUTHOR_EMAIL: 'teste@example.invalid', GIT_COMMITTER_NAME: 'Teste', GIT_COMMITTER_EMAIL: 'teste@example.invalid' };
      for (const args of [[], ['--staged']]) { const r = spawnSync(process.execPath, [root + 'scripts/secrets.ts', ...args], { cwd: d, encoding: 'utf8', env }); expect(r.status, r.stdout).toBe(1); expect(r.stderr).toContain('configuração.ts:1: Groq'); }
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  test('nenhum arquivo do repositório tem credencial', () => { const bad = files.filter((f) => !/\.(?:png|ico|icns|jar|lock)$/.test(f)).flatMap((f) => { try { return findSecrets(f, readFileSync(root + f, 'utf8')); } catch { return []; } }); expect(bad).toEqual([]); expect(files.length).toBeGreaterThan(100); });
  test('páginas mandam o navegador ficar em https, e a API não atende sem cifra', async () => {
    expect(readFileSync(root + 'apps/web/public/_headers', 'utf8').split('\n/')[0]).toContain('Strict-Transport-Security: max-age=31536000');
    const n = await Nexus.start(); try { for (const m of ['GET', 'POST']) { const r = await n.mf.dispatchFetch('http://nexus.test/v1/account?x=1', { method: m, redirect: 'manual', headers: { authorization: 'Bearer x' } } as any); expect(r.status).toBe(308); expect(r.headers.get('location')).toBe('https://nexus.test/v1/account?x=1'); expect(await r.text()).toBe(''); } expect((await n.call('GET', '/v1/health')).status).toBe(200); } finally { await n.stop(); }
  });
  test('os registros da Cloudflare não guardam IP, cidade nem coordenadas de quem acessa', () => {
    const c = JSON.parse(readFileSync('apps/api/wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '')).observability;
    expect(c.logs).toMatchObject({ enabled: true, invocation_logs: false }); expect(c.redact_query_string).toBe(true);
  });
  test('nenhuma resposta da API pode ser indexada', async () => {
    await start(); const { token } = await n.device();
    for (const [path, t] of [['/v1/health', ''], ['/v1/account', token], ['/v1/account', ''], ['/admin/v1/me', ''], ['/v1/nada', '']] as const) expect((await n.call('GET', path, undefined, t ? { token: t } : {})).headers.get('x-robots-tag'), path).toBe('noindex');
  });
  test('regras do Firebase negam tudo nos três bancos que o NEXUS não usa', () => {
    const f = (x: string) => readFileSync(root + 'infra/firebase/' + x, 'utf8'), c = JSON.parse(f('firebase.json')); expect(c).toMatchObject({ firestore: { rules: 'firestore.rules' }, database: { rules: 'database.rules.json' }, storage: { rules: 'storage.rules' } });
    expect(JSON.parse(f('database.rules.json'))).toEqual({ rules: { '.read': false, '.write': false } }); for (const x of ['firestore.rules', 'storage.rules']) expect(f(x).match(/allow [^;]+;/g)).toEqual(['allow read, write: if false;']);
  });
});

describe('auditoria de 29/12/2026: limites por endereço', () => {
  const at = (ip: string) => ({ headers: { 'cf-connecting-ip': ip } });
  test('pedir uma versão que não existe não gasta os downloads de todos', async () => {
    await start(); for (let i = 0; i < 5; i++) expect((await n.call('GET', '/v1/downloads/rl_inexistente00', undefined, at('203.0.113.7'))).status).toBe(404); expect(await n.sql("SELECT * FROM quota WHERE bucket='dl-all'")).toEqual([]);
    await n.sql("INSERT INTO releases(id,platform,package,channel,version_code,version_name,size,sha256,notes,parts,status,created_at) VALUES('rl_teste','windows','tech.elonext.nexus','stable',1,'0.0.1',1,'a','','[]','published',1)"); const get = (ip: string) => n.call('GET', '/v1/downloads/rl_teste', undefined, at(ip));
    await get('2001:db8:1:1::1'); expect((await n.sql("SELECT used FROM quota WHERE bucket='dl-all'"))[0].used).toBe(1); await n.sql("UPDATE quota SET used=900 WHERE bucket LIKE 'dl:%'"); expect((await get('2001:db8:1:1::2')).status).toBe(429); expect((await n.sql("SELECT used FROM quota WHERE bucket='dl-all'"))[0].used).toBe(1);   // quem já passou do limite dele também não gasta o dos outros
  });
  test('o limite conta pedaços: retomar gasta só o que falta e trecho que não existe não gasta', async () => {
    await start(); const size = 5 * (2 << 20) + 9; await n.sql(`INSERT INTO releases(id,platform,package,channel,version_code,version_name,size,sha256,notes,parts,status,created_at) VALUES('rl_teste','windows','tech.elonext.nexus','stable',1,'0.0.1',${size},'a','','[]','published',1)`);
    const get = async (range?: string) => { await n.call('GET', '/v1/downloads/rl_teste', undefined, { headers: { 'cf-connecting-ip': '203.0.113.9', ...(range ? { range } : {}) } }); return Number((await n.sql("SELECT used FROM quota WHERE bucket='dl-all'"))[0]?.used ?? 0); };
    expect(await get(`bytes=${size}-`)).toBe(0); expect(await get()).toBe(6); expect(await get(`bytes=${size - 5}-`)).toBe(7);
  });
  test('trocar de endereço dentro da mesma rede IPv6 não renova o limite; outra rede tem o dela', async () => {
    await start(); const join = async (ip: string) => (await n.call('POST', '/v1/devices/register', { platform: 'web', invite: 'errado' }, at(ip))).status, all: number[] = []; for (let i = 1; i <= 12; i++) all.push(await join(`2001:db8:0:7::${i.toString(16)}`)); expect(all).toEqual([...Array(10).fill(403), 429, 429]);
    expect(await join('2001:0db8:0000:0007:ffff:0:0:1')).toBe(429); expect(await join('2001:db8:0:8::1')).toBe(403); expect(await join('198.51.100.9')).toBe(403);
  });
  test('fila de pareamento cheia abre lugar para o pedido novo, no lugar do mais antigo', async () => {
    await start(); const h = await n.admin(), ask = async (i: number) => (await n.call('POST', '/v1/publisher/pair', { name: 'PC ' + i }, at('198.51.100.' + i))); const first = await ask(1); await n.sql("UPDATE flags SET value=json_set(value,'$.at',json_extract(value,'$.at')-60) WHERE key LIKE 'publisher.%'"); for (let i = 2; i <= 5; i++) expect((await ask(i)).status).toBe(200);
    const mine = await ask(6); expect(mine.status, mine.text).toBe(200); expect(await n.sql("SELECT key FROM flags WHERE key LIKE 'publisher.%'")).toHaveLength(5); const ok = async (code: string) => (await n.call('POST', '/admin/v1/publishers', { action: 'approve', code }, { headers: h })).status; expect(await ok(mine.json.code)).toBe(200); expect(await ok(first.json.code)).toBe(404);
  });
  test('insistir depois do bloqueio grava um só incidente por janela e por endereço', async () => {
    await start({ FIREBASE_WEB_API_KEY: 'k', FIREBASE_PROJECT_ID: 'p' }); const go = (ip: string) => n.call('POST', '/admin/v1/google', { id_token: 'a.b.c' }, { headers: { origin: ORIGIN, 'cf-connecting-ip': ip } }), rows = async () => (await n.sql("SELECT * FROM incidents WHERE detail LIKE 'tentativas demais%'")).length;
    for (let i = 0; i < 20; i++) await go('203.0.113.8'); expect(await rows()).toBe(0); for (let i = 0; i < 6; i++) expect((await go('203.0.113.8')).status).toBe(429); expect(await rows()).toBe(1); for (let i = 0; i < 22; i++) await go('203.0.113.9'); expect(await rows()).toBe(2);
  });
});
