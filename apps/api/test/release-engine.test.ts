import { afterEach, describe, expect, test } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { apk, sha, type Fake } from '../../../packages/core/test/apk-build.ts';
import { desktopCode } from '../../../packages/core/src/index.ts';
import { next } from '../../../scripts/versao-computador.ts';
import { Nexus, ORIGIN, empty } from './harness.ts';
const OFFICIAL = Buffer.from('certificado-oficial-de-teste'), PART = 2 << 20, REF = 'refs/heads/main', FLOW = 'elonext-tech/POCO/.github/workflows/versao.yml@' + REF;
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
let n: Nexus; afterEach(() => n?.stop());
const start = async () => { n = await Nexus.start({ ANDROID_CERTS: `tech.elonext.ai=${sha(OFFICIAL)}` }); n.net = (u) => (u.hostname === 'token.actions.githubusercontent.com' ? { json: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'g1' }] } } : empty); };
const raw = async (method: string, path: string, body: Buffer | undefined, headers: Record<string, string>) => { const r = await n.mf.dispatchFetch(ORIGIN + path, { method, body, headers } as any); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; };
const cut = (f: Buffer) => Array.from({ length: Math.ceil(f.length / PART) }, (_, i) => f.subarray(i * PART, (i + 1) * PART));
const oidc = (o: object = {}, key = privateKey) => { const t = Math.floor(Date.now() / 1000), b = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url'), m = `${b({ alg: 'RS256', kid: 'g1' })}.${b({ iss: 'https://token.actions.githubusercontent.com', aud: ORIGIN, exp: t + 300, nbf: t - 5, repository_id: '1507911531', ref: REF, event_name: 'push', runner_environment: 'github-hosted', job_workflow_ref: FLOW, sha: 'c'.repeat(40), ...o })}`; return `${m}.${sign('RSA-SHA256', Buffer.from(m), key).toString('base64url')}`; };
const build = (f: Buffer, o: object = {}) => ({ platform: 'android', version_code: 1802, version_name: '0.18.2', size: f.length, sha256: sha(f), hashes: cut(f).map(sha), notes: 'Cápsula nova.', proof: 'a.b.c', ...o });
async function paired() { const h = await n.admin(), p = (await n.call('POST', '/v1/publisher/pair', { name: 'Notebook' })).json; expect((await n.call('POST', '/admin/v1/publishers', { action: 'approve', code: p.code }, { headers: h })).status).toBe(200); return { h, token: p.token as string }; }
async function send(token: string, f: Buffer, channel = 'stable') {
  const o = { token }, r = await n.call('POST', '/v1/publisher/releases', { platform: 'android', channel, size: f.length, sha256: sha(f), hashes: cut(f).map(sha) }, o); if (r.status !== 200) return { r, sent: 0 };
  let sent = 0; for (const [i, p] of cut(f).entries()) if (!r.json.have.includes(i)) { sent++; expect((await raw('PUT', `/v1/publisher/releases/${r.json.id}?part=${i}`, p, { authorization: 'Bearer ' + token, 'x-sha256': sha(p) })).status).toBe(200); }
  return { r: await n.call('POST', '/v1/publisher/releases/' + r.json.id, { action: 'publish' }, o), sent };
}
const signed = (o: Fake = {}) => apk({ certs: [OFFICIAL], ...o });

describe('assinador', () => {
  test('só vale depois que o dono aprova o código, e deixa de valer quando é retirado', async () => {
    await start(); const h = await n.admin(), p = (await n.call('POST', '/v1/publisher/pair', { name: 'Notebook' })).json, o = { token: p.token }, body = { platform: 'android', channel: 'stable', size: 1, sha256: 'a'.repeat(64) };
    expect((await n.call('GET', '/v1/publisher', undefined, o)).json).toEqual({ name: 'Notebook', state: 'waiting' }); expect((await n.call('POST', '/v1/publisher/releases', body, o)).status).toBe(401);
    expect((await n.call('POST', '/admin/v1/publishers', { action: 'approve', code: 'AAAA-AAAA' }, { headers: h })).status).toBe(404); expect((await n.call('POST', '/admin/v1/publishers', { action: 'approve', code: p.code }, {})).status).toBe(401);
    expect((await n.call('POST', '/admin/v1/publishers', { action: 'approve', code: p.code.toLowerCase() }, { headers: h })).status).toBe(200); expect((await n.call('GET', '/v1/publisher', undefined, o)).json).toMatchObject({ state: 'on', builds: [] });
    const list = (await n.call('GET', '/admin/v1/publishers', undefined, { headers: h })).json.items; expect(list).toHaveLength(1); expect(JSON.stringify(list)).not.toMatch(/hash|code|nxp_/); expect(JSON.stringify((await n.call('GET', '/admin/v1/overview', undefined, { headers: h })).json)).not.toContain('publisher.');
    await n.call('POST', '/admin/v1/publishers', { action: 'revoke', id: list[0].id }, { headers: h }); expect((await n.call('GET', '/v1/publisher', undefined, o)).status).toBe(401);
  });
  test('a credencial dele não abre o painel nem retira versão', async () => {
    await start(); const { token } = await paired(), { r } = await send(token, signed({ code: 1802 })); expect(r.status, r.text).toBe(200);
    for (const [m, p] of [['GET', '/admin/v1/releases'], ['GET', '/v1/account'], ['GET', '/admin/v1/overview']] as const) expect((await n.call(m, p, undefined, { token })).status).toBe(401); expect((await n.call('POST', '/v1/publisher/releases/' + r.json.release.id, { action: 'withdraw' }, { token })).status).toBe(400);
  });
  test('APK com outra chave é recusado mesmo vindo do assinador', async () => { await start(); const { token } = await paired(), { r } = await send(token, signed({ code: 1802, certs: [Buffer.from('outra')] })); expect(r.status).toBe(400); expect(r.json.detail).toContain('certificado'); });
  test('pedaço que a central já tem não é enviado nem guardado de novo, e some só quando ninguém mais usa', async () => {
    await start(); const { h, token } = await paired(), a = Buffer.concat([signed({ code: 1802, padding: 2 * PART })]), one = await send(token, a); expect(one.r.status, one.r.text).toBe(200); expect(one.sent).toBe(3);
    const same = cut(a).map(sha), begin = await n.call('POST', '/v1/publisher/releases', { platform: 'android', channel: 'beta', size: a.length, sha256: sha(a), hashes: same }, { token }); expect(begin.json.have).toEqual([0, 1, 2]); const beta = await n.call('POST', '/v1/publisher/releases/' + begin.json.id, { action: 'publish' }, { token }); expect(beta.status, beta.text).toBe(200);
    const keys = async () => (await (await n.mf.getKVNamespace('HOT')).list({ prefix: 'chunk:' })).keys.length, total = await keys(); expect(total).toBe(new Set(same).size);
    for (const x of ['withdraw', 'discard']) await n.call('POST', '/admin/v1/releases/' + begin.json.id, { action: x }, { headers: h }); expect(await keys()).toBe(total); expect(sha((await raw('GET', '/v1/downloads/' + one.r.json.release.id, undefined, {})).body)).toBe(sha(a));
    for (const x of ['withdraw', 'discard']) await n.call('POST', '/admin/v1/releases/' + one.r.json.release.id, { action: x }, { headers: h }); expect(await keys()).toBe(0);
  });
  test('a central só diz que já tem um pedaço conferido, nunca um só anunciado', async () => { await start(); const { token } = await paired(), body = { platform: 'android', channel: 'stable', size: 10, sha256: 'a'.repeat(64), hashes: ['b'.repeat(64)] }; await n.call('POST', '/v1/publisher/releases', body, { token }); expect((await n.call('POST', '/v1/publisher/releases', body, { token })).json.have).toEqual([]); });
});

describe('compilação vinda do GitHub', () => {
  test('chega pelo Actions do projeto, espera assinatura e sai da fila quando a versão é publicada', async () => {
    await start(); const { token } = await paired(), f = Buffer.alloc(PART + 9, 7), auth = { authorization: 'Bearer ' + oidc() };
    for (const p of cut(f)) expect((await raw('PUT', '/v1/builds/' + sha(p), p, auth)).status).toBe(200); expect((await raw('PUT', '/v1/builds/' + 'a'.repeat(64), Buffer.from('x'), auth)).status).toBe(400);
    const r = await n.call('POST', '/v1/builds', build(f), { token: oidc() }); expect(r.status, r.text).toBe(200); expect(r.json.channel).toBe('stable'); const wait = (await n.call('GET', '/v1/publisher', undefined, { token })).json.builds; expect(wait).toHaveLength(1); expect(wait[0]).toMatchObject({ channel: 'stable', version_code: 1802, commit: 'c'.repeat(40) });
    const parts = await Promise.all(wait[0].hashes.map((x: string) => raw('GET', '/v1/publisher/builds/' + x, undefined, { authorization: 'Bearer ' + token }))); expect(sha(Buffer.concat(parts.map((p) => p.body)))).toBe(sha(f)); expect((await raw('GET', '/v1/publisher/builds/' + wait[0].hashes[0], undefined, {})).status).toBe(401);
    expect((await n.call('POST', '/v1/builds', build(f, { version_code: 1801 }), { token: oidc() })).status).toBe(409); expect((await send(token, signed({ code: 1802 }))).r.status).toBe(200); expect((await n.call('GET', '/v1/publisher', undefined, { token })).json.builds).toEqual([]);
  });
  test('computador: o número da versão é o mesmo na compilação, na central e no programa, e a seguinte não fica presa', async () => {
    await start(); const { token } = await paired(), exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]), win = 'elonext-tech/ELONEXT-NEXUS/.github/workflows/versao-computador.yml@' + REF, who = { token: oidc({ repository_id: '1515089211', job_workflow_ref: win }) };
    const announce = (name: string) => n.call('POST', '/v1/builds', build(exe, { platform: 'windows', version_name: name, version_code: desktopCode(name) }), who), waiting = async () => (await n.call('GET', '/v1/publisher?platform=windows', undefined, { token })).json.builds.map((b: any) => b.version_name);
    expect((await announce('0.1.0')).status).toBe(200); expect(await waiting()).toEqual(['0.1.0']);
    const r = await n.call('POST', '/v1/publisher/releases', { platform: 'windows', channel: 'stable', size: exe.length, sha256: sha(exe), hashes: [sha(exe)], version_name: '0.1.0' }, { token }); await raw('PUT', `/v1/publisher/releases/${r.json.id}?part=0`, exe, { authorization: 'Bearer ' + token, 'x-sha256': sha(exe) }); const done = await n.call('POST', '/v1/publisher/releases/' + r.json.id, { action: 'publish' }, { token }); expect(done.status, done.text).toBe(200);
    const item = (await n.call('GET', '/v1/downloads')).json.items[0]; expect(item.version_code).toBe(desktopCode('0.1.0')); expect(await waiting()).toEqual([]); expect(next('0.1.0', [item.version_code])).toEqual([0, 1, 1]);
    expect((await announce('0.1.1')).status).toBe(200); expect(await waiting()).toEqual(['0.1.1']);
  });
  test('o ramo de trabalho só alcança o canal Beta', async () => { await start(); const ref = 'refs/heads/claude/intelligent-wright-0x9t47', r = await n.call('POST', '/v1/builds', build(Buffer.from('x')), { token: oidc({ ref, job_workflow_ref: FLOW.replace(REF, ref) }) }); expect(r.json.channel).toBe('beta'); });
  test.each<[string, object]>([
    ['de outro repositório', { repository_id: '1' }], ['de repositório com nome de propriedade interna', { repository_id: 'constructor' }], ['de pull request', { event_name: 'pull_request' }], ['de outro ramo', { ref: 'refs/heads/x' }], ['de outro fluxo', { job_workflow_ref: 'elonext-tech/POCO/.github/workflows/outro.yml@' + REF }],
    ['para outro serviço', { aud: 'https://outro.test' }], ['vencido', { exp: 1 }], ['de máquina própria', { runner_environment: 'self-hosted' }],
  ])('recusa o token %s', async (_, o) => { await start(); expect((await n.call('POST', '/v1/builds', build(Buffer.from('x')), { token: oidc(o) })).status).toBe(401); });
  test('recusa assinatura falsa e plataforma que não é do repositório', async () => { await start(); expect((await n.call('POST', '/v1/builds', build(Buffer.from('x')), { token: oidc({}, generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey) })).status).toBe(401); expect((await n.call('POST', '/v1/builds', build(Buffer.from('x'), { platform: 'windows' }), { token: oidc() })).status).toBe(403); });
});

describe('página oficial e promoção', () => {
  test('qualquer pessoa vê e baixa o que está publicado, sem conta; o resto não aparece', async () => {
    await start(); const { h, token } = await paired(), f = signed({ code: 1802, padding: PART }), { r } = await send(token, f), id = r.json.release.id, list = (await n.call('GET', '/v1/downloads')).json.items; expect(list).toHaveLength(1); expect(list[0]).toMatchObject({ version_name: r.json.release.version_name, sha256: sha(f) }); expect(JSON.stringify(list)).not.toContain('downloads":');
    const p = (await n.call('GET', `/v1/updates/${id}/pieces`)).json; expect(p).toEqual({ size: f.length, sha256: sha(f), part_size: PART, hashes: cut(f).map(sha) }); expect(sha((await raw('GET', '/v1/downloads/' + id, undefined, {})).body)).toBe(sha(f));
    await n.call('POST', '/admin/v1/releases/' + id, { action: 'withdraw' }, { headers: h }); expect((await n.call('GET', '/v1/downloads')).json.items).toEqual([]); expect((await raw('GET', '/v1/downloads/' + id, undefined, {})).status).toBe(404); expect((await n.call('GET', `/v1/updates/${id}/pieces`)).status).toBe(404);
  });
  test('promover leva o mesmo arquivo do Beta ao Stable, e só se for mais novo', async () => {
    await start(); const { h, token } = await paired(), b = await send(token, signed({ code: 1810 }), 'beta'), id = b.r.json.release.id, go = () => n.call('POST', '/admin/v1/releases/' + id, { action: 'promote' }, { headers: h }); await send(token, signed({ code: 1820 })); expect((await go()).status).toBe(409);
    const s = (await n.call('GET', '/v1/downloads')).json.items.find((x: any) => x.version_code === 1820); await n.call('POST', '/admin/v1/releases/' + s.id, { action: 'withdraw' }, { headers: h }); expect((await go()).status).toBe(200); expect((await go()).status).toBe(409); expect((await n.call('GET', '/v1/downloads')).json.items[0]).toMatchObject({ id, channel: 'stable', version_code: 1810 });
  });
});
