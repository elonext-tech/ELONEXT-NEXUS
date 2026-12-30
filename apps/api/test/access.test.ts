/** Quem pode o quê no painel, rota por rota. A lista sai do próprio código: rota nova sem dono, fora do contrato ou sem confirmação aparece aqui. */
import { readFileSync } from 'node:fs';
import { afterEach, expect, test } from 'vitest';
import { openapi } from '@nexus/contracts';
import { Nexus, ORIGIN, SECRETS, chat, empty } from './harness.ts';
let n: Nexus; const start = async (vars: Record<string, string> = {}) => { n = await Nexus.start(vars); n.net = () => empty; }; afterEach(() => n?.stop());
const code = readFileSync(new URL('../src/worker.ts', import.meta.url), 'utf8').split('const ROUTES')[1]!.split('\nfunction route(')[0]!;
const ROUTES = [...code.matchAll(/^ {2}'(\/admin\/v1\/[^']+)': \{ ([^\n]+)$/gm)].flatMap(([, path, rest]) => [...rest!.matchAll(/(?:^|\), )(GET|POST|PUT|PATCH|DELETE): /g)].map((m) => [m[1]!, path!] as const)), OPEN = new Set(['POST /admin/v1/login', 'POST /admin/v1/google']);
/** Mudam algo e não pedem login recente. Sair, encerrar sessões e confirmar não podem pedir; as outras não apagam conhecimento nem publicam. */
const LIGHT = ['POST /admin/v1/personality/preview', 'POST /admin/v1/logout', 'POST /admin/v1/confirm', 'DELETE /admin/v1/sessions', 'POST /admin/v1/diagnostics/:id', 'PUT /admin/v1/releases/:id'];
const inner = ROUTES.filter(([m, p]) => !OPEN.has(`${m} ${p}`)), at = (p: string): string => p.replace(':id', 'x1');

test('toda rota do painel está no contrato, e o contrato não tem rota a mais', () => {
  const known = Object.entries(openapi.paths as Record<string, object>).filter(([p]) => p.startsWith('/admin/')).flatMap(([p, o]) => Object.keys(o).map((m) => `${m.toUpperCase()} ${p.replace('{id}', ':id')}`)); expect(ROUTES.map(([m, p]) => `${m} ${p}`).sort()).toEqual(known.sort()); expect(ROUTES.length).toBeGreaterThan(30);
});
test('sem sessão, com sessão inventada ou com a conta de uma pessoa, nenhuma rota do painel abre', async () => {
  await start(); const { token } = await n.device(), web = await n.call('POST', '/v1/devices/register', { platform: 'web', invite: SECRETS.INVITE_CODE, cookie: true }, { headers: { origin: ORIGIN } }), mine = web.headers.get('set-cookie')!.split(';')[0]!;
  const who: Array<[string, Record<string, string>]> = [['ninguém', {}], ['sessão inventada', { cookie: '__Host-nexus-admin=nxa_' + 'a'.repeat(43) }], ['aparelho', { authorization: 'Bearer ' + token }], ['navegador de uma pessoa', { cookie: mine }], ['credencial de pessoa no lugar da do painel', { cookie: '__Host-nexus-admin=' + token }]];
  for (const [i, [name, headers]] of who.entries()) for (const [m, p] of inner) { const r = await n.call(m, at(p), undefined, { headers: { origin: ORIGIN, 'cf-connecting-ip': '192.0.2.' + (i + 1), ...headers } }); expect([r.status, r.json?.code, r.headers.get('cache-control')], `${name}: ${m} ${p}`).toEqual([401, 'unauthorized', 'no-store']); }
  expect(await n.sql('SELECT 1 FROM audit')).toEqual([]); expect((await n.call('GET', '/v1/account', undefined, { token })).status).toBe(200);
}, 60_000);
test('sessão vencida não abre, e outro site não muda nada mesmo com a sessão certa', async () => {
  await start(); const h = await n.admin(), writes = inner.filter(([m]) => m !== 'GET');
  for (const origin of ['https://mau.exemplo', 'null', ORIGIN + '.mau.exemplo', '']) for (const [m, p] of writes) { const r = await n.call(m, at(p), {}, { headers: { cookie: h.cookie!, ...(origin ? { origin } : {}) } }); expect([r.status, r.json?.code], `${origin || 'sem origem'}: ${m} ${p}`).toEqual([403, 'forbidden']); expect(r.headers.get('access-control-allow-origin')).toBeNull(); }
  for (const [m, p] of ROUTES) expect((await n.call('OPTIONS', at(p), undefined, { headers: { origin: 'tauri://localhost', 'access-control-request-method': m } })).headers.get('access-control-allow-origin'), p).toBeNull();   // nem o aplicativo de computador
  await n.sql('UPDATE admin_sessions SET expires_at=1'); for (const [m, p] of inner) expect((await n.call(m, at(p), undefined, { headers: h })).status, `${m} ${p}`).toBe(401);
}, 60_000);
test('o que muda, exporta ou publica pede login recente antes de ler o pedido', async () => {
  await start(); const h = await n.admin(); await n.sql('UPDATE admin_sessions SET confirmed_until=0'); const asks: string[] = [], keep = LIGHT.filter((x) => !/logout|sessions/.test(x));
  for (const [m, p] of inner) { if (/logout|sessions$/.test(p)) continue; const r = await n.call(m, at(p), m === 'GET' ? undefined : {}, { headers: h }), k = `${m} ${p}`; if (r.json?.code === 'reauth_required') asks.push(k); else expect(m === 'GET' || keep.includes(k), k).toBe(true); }
  expect(asks.sort()).toEqual(inner.map(([m, p]) => `${m} ${p}`).filter((k) => k === 'GET /admin/v1/export' || !k.startsWith('GET') && !LIGHT.includes(k)).sort()); expect(await n.sql("SELECT 1 FROM audit WHERE action IN ('ajuste','exportar','bloquear conta')")).toEqual([]);
});
test('pergunta com nota pessoal nunca chega ao cache de todos, nem depois de repetida', async () => {
  await start({ GROQ_API_KEY: 'a' }); n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Seu portão abre com o código violeta.') : empty); const a = await n.device(), b = await n.device(), q = 'qual é o código do meu portão?'; for (const x of [a, b]) await n.call('PATCH', '/v1/account', { share_default: true }, { token: x.token });
  await n.call('POST', '/v1/sync', { since: 0, changes: [{ collection: 'note', id: 'n1', base_rev: 0, data: { text: 'o código do meu portão é violeta' } }] }, { token: a.token }); for (let i = 0; i < 7; i++) expect((await n.ask(a.token, q)).text).toContain('violeta');
  const hot = await n.mf.getKVNamespace('HOT'), kept = await Promise.all((await hot.list()).keys.map((k: { name: string }) => hot.get(k.name))); expect(JSON.stringify([kept, await n.sql('SELECT * FROM answers'), await n.sql('SELECT title,body FROM knowledge')])).not.toMatch(/violeta|port[aã]o/); n.net = () => empty; expect((await n.ask(b.token, q)).text).not.toContain('violeta');
});
