import { afterEach, describe, expect, test } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { apk, sha, type Fake } from '../../../packages/core/test/apk-build.ts';
import { desktopCode } from '../../../packages/core/src/index.ts';
import { next } from '../../../scripts/versao-computador.ts';
import { Nexus, ORIGIN, empty } from './harness.ts';
const OFFICIAL = Buffer.from('certificado-oficial-de-teste'), TRIAL = Buffer.from('certificado-de-homologacao'), MAIN = 'tech.elonext.ai', TEST = MAIN + '.homologacao', PART = 2 << 20, REF = 'refs/heads/main', FLOW = 'elonext-tech/ELONEXT-NEXUS/.github/workflows/versao-android.yml@' + REF;
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
let n: Nexus; afterEach(() => n?.stop());
const start = async () => { n = await Nexus.start({ FLAGS_TTL_MS: '0', ANDROID_CERTS: `${MAIN}=${sha(OFFICIAL)},${TEST}=${sha(TRIAL)}` }); n.net = (u) => (u.hostname === 'token.actions.githubusercontent.com' ? { json: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'g1' }] } } : empty); };
const raw = async (method: string, path: string, body: Buffer | undefined, headers: Record<string, string>) => { const r = await n.mf.dispatchFetch(ORIGIN + path, { method, body, headers } as any); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; };
const cut = (f: Buffer) => Array.from({ length: Math.ceil(f.length / PART) }, (_, i) => f.subarray(i * PART, (i + 1) * PART));
const oidc = (o: object = {}, key = privateKey) => { const t = Math.floor(Date.now() / 1000), b = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url'), m = `${b({ alg: 'RS256', kid: 'g1' })}.${b({ iss: 'https://token.actions.githubusercontent.com', aud: ORIGIN, exp: t + 300, nbf: t - 5, repository_id: '1515089211', ref: REF, event_name: 'push', runner_environment: 'github-hosted', job_workflow_ref: FLOW, sha: 'c'.repeat(40), ...o })}`; return `${m}.${sign('RSA-SHA256', Buffer.from(m), key).toString('base64url')}`; };
const build = (f: Buffer, o: object = {}) => ({ platform: 'android', version_code: 1802, version_name: '0.18.2', size: f.length, sha256: sha(f), hashes: cut(f).map(sha), notes: 'Cápsula nova.', proof: 'a.b.c', ...o });
async function paired() { const h = await n.admin(), p = (await n.call('POST', '/v1/publisher/pair', { name: 'Notebook' })).json; expect((await n.call('POST', '/admin/v1/publishers', { action: 'approve', code: p.code }, { headers: h })).status).toBe(200); return { h, token: p.token as string }; }
async function send(token: string, f: Buffer, channel = 'stable') {
  const o = { token }, r = await n.call('POST', '/v1/publisher/releases', { platform: 'android', channel, size: f.length, sha256: sha(f), hashes: cut(f).map(sha) }, o); if (r.status !== 200) return { r, sent: 0 };
  let sent = 0; for (const [i, p] of cut(f).entries()) if (!r.json.have.includes(i)) { sent++; expect((await raw('PUT', `/v1/publisher/releases/${r.json.id}?part=${i}`, p, { authorization: 'Bearer ' + token, 'x-sha256': sha(p) })).status).toBe(200); }
  return { r: await n.call('POST', '/v1/publisher/releases/' + r.json.id, { action: 'publish' }, o), sent };
}
const signed = (o: Fake = {}) => apk({ certs: [OFFICIAL], ...o }), trial = (o: Fake = {}) => apk({ pkg: TEST, certs: [TRIAL], ...o });
const WIN = 'elonext-tech/ELONEXT-NEXUS/.github/workflows/versao-computador.yml@';
/** O instalador sai do Actions e só depois o assinador o publica. Sem `built`, é uma credencial roubada enviando outro arquivo. */
const setup = async (token: string, version_name: string, channel: string, built = true) => { const exe = Buffer.from('MZ' + version_name), ref = channel === 'beta' ? WORK : REF; if (built) expect((await n.call('POST', '/v1/builds', build(exe, { platform: 'windows', version_name, version_code: desktopCode(version_name) }), { token: oidc({ repository_id: '1515089211', ref, job_workflow_ref: WIN + ref }) })).status).toBe(200); const r = await n.call('POST', '/v1/publisher/releases', { platform: 'windows', channel, size: exe.length, sha256: sha(exe), hashes: [sha(exe)], version_name }, { token }); await raw('PUT', `/v1/publisher/releases/${r.json.id}?part=0`, exe, { authorization: 'Bearer ' + token, 'x-sha256': sha(exe) }); return n.call('POST', '/v1/publisher/releases/' + r.json.id, { action: 'publish' }, { token }); };
const WORK = 'refs/heads/claude/intelligent-wright-0x9t47', working = () => oidc({ ref: WORK, job_workflow_ref: FLOW.replace(REF, WORK) });

/** O oficial chega só à conta de teste; aqui o dono já o liberou para todos. */
const toAll = async (h: Record<string, string>, id: string): Promise<void> => { const r = await n.call('POST', '/admin/v1/releases/' + id, { action: 'promote' }, { headers: h }); expect(r.status, r.text).toBe(200); };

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
    await start(); const { h, token } = await paired(), a = signed({ code: 1802, padding: 2 * PART }), one = await send(token, a); expect(one.r.status, one.r.text).toBe(200); expect(one.sent).toBe(3);
    const same = cut(a).map(sha), begin = await n.call('POST', '/v1/publisher/releases', { platform: 'windows', version_name: '0.1.0', channel: 'beta', size: a.length, sha256: sha(a), hashes: same }, { token }); await n.call('POST', '/v1/builds', build(a, { platform: 'windows', version_name: '0.1.0', version_code: desktopCode('0.1.0') }), { token: oidc({ repository_id: '1515089211', ref: WORK, job_workflow_ref: WIN + WORK }) }); expect(begin.json.have).toEqual([0, 1, 2]); const beta = await n.call('POST', '/v1/publisher/releases/' + begin.json.id, { action: 'publish' }, { token }); expect(beta.status, beta.text).toBe(200);
    const keys = async () => (await (await n.mf.getKVNamespace('HOT')).list({ prefix: 'chunk:' })).keys.length, total = await keys(); expect(total).toBe(new Set(same).size);
    for (const x of ['withdraw', 'discard']) await n.call('POST', '/admin/v1/releases/' + begin.json.id, { action: x }, { headers: h }); expect(await keys()).toBe(total); expect(sha((await raw('GET', '/admin/v1/releases/' + one.r.json.release.id, undefined, h)).body)).toBe(sha(a));
    for (const x of ['withdraw', 'discard']) await n.call('POST', '/admin/v1/releases/' + one.r.json.release.id, { action: x }, { headers: h }); expect(await keys()).toBe(0);
  });
  test('a central só diz que já tem um pedaço conferido, nunca um só anunciado', async () => { await start(); const { token } = await paired(), body = { platform: 'android', channel: 'stable', size: 10, sha256: 'a'.repeat(64), hashes: ['b'.repeat(64)] }; await n.call('POST', '/v1/publisher/releases', body, { token }); expect((await n.call('POST', '/v1/publisher/releases', body, { token })).json.have).toEqual([]); });
});

describe('credencial do assinador roubada', () => {
  test('não publica programa de computador que o GitHub não compilou, nem troca canal, versão ou conteúdo', async () => {
    await start(); const { h, token } = await paired(), none = await setup(token, '0.1.0', 'stable', false); expect(none.status).toBe(403); expect(none.json.detail).toContain('compilação aprovada'); expect((await n.call('GET', '/v1/downloads')).json.items).toEqual([]);
    const exe = Buffer.from('MZ0.1.1'), bad = Buffer.from('MZ-outro'); expect((await n.call('POST', '/v1/builds', build(exe, { platform: 'windows', version_name: '0.1.1', version_code: desktopCode('0.1.1') }), { token: oidc({ repository_id: '1515089211', job_workflow_ref: WIN + REF }) })).status).toBe(200);
    const go = async (f: Buffer, o: object) => { const r = await n.call('POST', '/v1/publisher/releases', { platform: 'windows', channel: 'stable', version_name: '0.1.1', size: f.length, sha256: sha(exe), hashes: [sha(f)], ...o }, { token }); await raw('PUT', `/v1/publisher/releases/${r.json.id}?part=0`, f, { authorization: 'Bearer ' + token, 'x-sha256': sha(f) }); return { id: r.json.id, status: (await n.call('POST', '/v1/publisher/releases/' + r.json.id, { action: 'publish' }, { token })).status }; };
    for (const [f, o] of [[bad, { sha256: sha(bad) }], [bad, {}], [exe, { channel: 'beta' }], [exe, { version_name: '0.1.9' }], [exe, { platform: 'linux' }], [exe, { hashes: undefined }]] as [Buffer, object][]) expect((await go(f, o)).status, JSON.stringify(o)).toBe(403);
    expect((await go(exe, {})).status).toBe(200); const mine = await go(bad, { sha256: sha(bad), version_name: '0.1.2' }); expect(mine.status).toBe(403); expect((await n.call('POST', '/admin/v1/releases/' + mine.id, { action: 'publish' }, { headers: h })).status).toBe(200);   // o dono, no painel, publica
  });
});

describe('compilação vinda do GitHub', () => {
  test('chega pelo Actions do projeto, espera assinatura e sai da fila quando a versão é publicada', async () => {
    await start(); const { token } = await paired(), f = Buffer.alloc(PART + 9, 7), auth = { authorization: 'Bearer ' + oidc() };
    for (const p of cut(f)) expect((await raw('PUT', '/v1/builds/' + sha(p), p, auth)).status).toBe(200); expect((await raw('PUT', '/v1/builds/' + 'a'.repeat(64), Buffer.from('x'), auth)).status).toBe(400);
    const r = await n.call('POST', '/v1/builds', build(f), { token: oidc() }); expect(r.status, r.text).toBe(200); expect(r.json.channel).toBe('stable'); const wait = (await n.call('GET', '/v1/publisher', undefined, { token })).json.builds; expect(wait).toHaveLength(1); expect(wait[0]).toMatchObject({ channel: 'stable', package: MAIN, version_code: 1802, commit: 'c'.repeat(40) });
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
  test('o ramo de trabalho só alcança o canal Beta, com o pacote de teste, e cada canal espera a versão do seu pacote', async () => {
    await start(); const { token } = await paired(), f = Buffer.from('x'), list = async () => (await n.call('GET', '/v1/publisher', undefined, { token })).json.builds.map((b: any) => [b.channel, b.package, b.version_code]);
    expect((await n.call('POST', '/v1/builds', build(f), { token: working() })).json.channel).toBe('beta'); await n.call('POST', '/v1/builds', build(f), { token: oidc() }); expect(await list()).toEqual([['stable', MAIN, 1802], ['beta', TEST, 1802]]);
    expect((await send(token, signed({ code: 1802 }))).r.status).toBe(200); expect(await list()).toEqual([['beta', TEST, 1802]]);   // publicar o oficial não tira o de teste da fila
    expect((await send(token, trial({ code: 1802 }), 'beta')).r.status).toBe(200); expect(await list()).toEqual([]);
  });
  test.each([['Android', {}, FLOW, { platform: 'android' }], ['computador', { repository_id: '1515089211' }, WIN + REF, { platform: 'windows' }]])('o ramo de homologação do %s entrega Beta e nunca Stable', async (_, who, flow, o) => {
    await start(); const ref = 'refs/heads/homologacao', go = (from: string, workflow: string) => n.call('POST', '/v1/builds', build(Buffer.from('x'), o), { token: oidc({ ...who, ref: from, job_workflow_ref: workflow }) });
    const r = await go(ref, flow.replace(REF, ref)); expect(r.status, r.text).toBe(200); expect(r.json.channel).toBe('beta'); expect((await go(REF, flow)).json.channel).toBe('stable');
    expect((await go(ref, flow)).status).toBe(401); for (const x of ['refs/tags/homologacao', 'refs/heads/homologacao-2', 'refs/heads/x/homologacao']) expect((await go(x, flow.replace(REF, x))).status, x).toBe(401);
  });
  test('entrega do Beta feita antes da separação, com o pacote oficial, não é assinada como teste nem trava a próxima', async () => {
    await start(); const { token } = await paired(), f = Buffer.from('x'), old = (channel: string) => JSON.stringify({ ...build(f, { version_code: 1900 }), channel, commit: 'c', at: 1 }), hot = await n.mf.getKVNamespace('HOT'), list = async () => (await n.call('GET', '/v1/publisher', undefined, { token })).json.builds.map((b: any) => [b.package, b.version_code]);
    await hot.put('build:android:beta', old('beta')); await hot.put('build:android:stable', old('stable')); expect(await list()).toEqual([[MAIN, 1900]]); expect((await n.call('POST', '/v1/builds', build(f), { token: working() })).status).toBe(200); expect(await list()).toEqual([[MAIN, 1900], [TEST, 1802]]);
  });
  test('quem compila não escolhe o pacote', async () => { await start(); expect((await n.call('POST', '/v1/builds', build(Buffer.from('x'), { package: MAIN }), { token: working() })).status).toBe(400); });
  test.each<[string, object]>([
    ['de outro repositório', { repository_id: '1' }], ['do POCO, que não entrega mais', { repository_id: '1507911531', job_workflow_ref: 'elonext-tech/POCO/.github/workflows/versao.yml@' + REF }], ['de repositório com nome de propriedade interna', { repository_id: 'constructor' }], ['de pull request', { event_name: 'pull_request' }], ['de outro ramo', { ref: 'refs/heads/x' }], ['de outro fluxo', { job_workflow_ref: 'elonext-tech/ELONEXT-NEXUS/.github/workflows/outro.yml@' + REF }],
    ['para outro serviço', { aud: 'https://outro.test' }], ['vencido', { exp: 1 }], ['de máquina própria', { runner_environment: 'self-hosted' }],
  ])('recusa o token %s', async (_, o) => { await start(); expect((await n.call('POST', '/v1/builds', build(Buffer.from('x')), { token: oidc(o) })).status).toBe(401); });
  test('recusa assinatura falsa e plataforma que não é do repositório', async () => { await start(); expect((await n.call('POST', '/v1/builds', build(Buffer.from('x')), { token: oidc({}, generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey) })).status).toBe(401); expect((await n.call('POST', '/v1/builds', build(Buffer.from('x'), { platform: 'windows' }), { token: oidc() })).status).toBe(403); });
});

describe('página oficial e promoção', () => {
  test('qualquer pessoa vê e baixa o que está publicado, sem conta; o resto não aparece', async () => {
    await start(); const { h, token } = await paired(), f = signed({ code: 1802, padding: PART }), { r } = await send(token, f), id = r.json.release.id; await toAll(h, id); const list = (await n.call('GET', '/v1/downloads')).json.items; expect(list).toHaveLength(1); expect(list[0]).toMatchObject({ version_name: r.json.release.version_name, sha256: sha(f) }); expect(JSON.stringify(list)).not.toContain('downloads":');
    const p = (await n.call('GET', `/v1/updates/${id}/pieces`)).json; expect(p).toEqual({ size: f.length, sha256: sha(f), part_size: PART, hashes: cut(f).map(sha) }); expect(sha((await raw('GET', '/v1/downloads/' + id, undefined, {})).body)).toBe(sha(f));
    await n.call('POST', '/admin/v1/releases/' + id, { action: 'withdraw' }, { headers: h }); expect((await n.call('GET', '/v1/downloads')).json.items).toEqual([]); expect((await raw('GET', '/v1/downloads/' + id, undefined, {})).status).toBe(404); expect((await n.call('GET', `/v1/updates/${id}/pieces`)).status).toBe(404);
  });
  test('promover leva o mesmo arquivo do Beta ao Stable, e só se for mais novo', async () => {
    await start(); const { h, token } = await paired(), id = (await setup(token, '0.1.1', 'beta')).json.release.id, go = () => n.call('POST', '/admin/v1/releases/' + id, { action: 'promote' }, { headers: h }), s = (await setup(token, '0.1.2', 'stable')).json.release.id;
    const win = await go(); expect(win.status).toBe(400); expect(win.json.detail).toContain('não vira a versão oficial'); await n.sql("UPDATE releases SET package='tech.elonext.nexus' WHERE id=?", id); expect((await go()).status, 'Beta do Windows de antes da separação').toBe(400);
    await n.sql("UPDATE releases SET platform='linux'"); expect((await go()).status).toBe(409);   // onde o Beta e o Stable são o mesmo programa
    await n.call('POST', '/admin/v1/releases/' + s, { action: 'withdraw' }, { headers: h }); expect((await go()).status).toBe(200); expect((await go()).status).toBe(409); expect((await n.call('GET', '/v1/downloads')).json.items[0]).toMatchObject({ id, channel: 'stable', version_name: '0.1.1' });
  });
});

describe('teste separado do oficial', () => {
  test('o aplicativo de teste nunca é promovido', async () => {
    await start(); const { h, token } = await paired(), no = async (f: Buffer, channel: string, why: string) => { const { r } = await send(token, f, channel); expect(r.status).toBe(400); expect(r.json.detail).toContain(why); };
    await no(trial({ code: 1802, certs: [OFFICIAL] }), 'beta', 'certificado');
    const { r } = await send(token, trial({ code: 1802 }), 'beta'); expect(r.status, r.text).toBe(200); expect(r.json.release).toMatchObject({ package: TEST, channel: 'beta', cert_sha256: sha(TRIAL) });
    const up = await n.call('POST', '/admin/v1/releases/' + r.json.release.id, { action: 'promote' }, { headers: h }); expect(up.status).toBe(400); expect(up.json.detail).toContain('não vira a versão oficial'); expect((await n.sql('SELECT channel FROM releases WHERE package=?', TEST))[0]).toEqual({ channel: 'beta' });
  });
  test('de fora, a versão de teste não existe; o dono e o aparelho com conta baixam', async () => {
    await start(); const { h, token } = await paired(), d = await n.device(), f = trial({ code: 1850 }), id = (await send(token, f, 'beta')).r.json.release.id, win = (await setup(token, '0.1.3', 'beta')).json.release.id; await toAll(h, (await send(token, signed({ code: 1802 }))).r.json.release.id);
    const out = await n.call('GET', '/v1/downloads'); expect(out.json.items.map((x: any) => x.package)).toEqual([MAIN]); expect(out.json.last_codes).toEqual({ [MAIN]: 1802, [TEST]: 1850, 'tech.elonext.nexus.teste': desktopCode('0.1.3') }); expect(out.text).not.toContain(id);
    expect((await n.call('GET', '/v1/updates?platform=windows&package=tech.elonext.nexus.teste&channel=beta&version_code=1', undefined, { token: d.token })).json.update).toMatchObject({ id: win, package: 'tech.elonext.nexus.teste', channel: 'beta' }); expect((await n.call('GET', '/v1/updates?platform=windows&channel=beta&version_code=1', undefined, { token: d.token })).json.update, 'o oficial nunca recebe o de teste').toBeNull();
    for (const x of [id, win]) for (const p of [`/v1/downloads/${x}`, `/v1/updates/${x}/pieces`]) expect((await n.call('GET', p)).status, p).toBe(404); expect((await n.call('GET', '/v1/updates/' + id)).status).toBe(401);
    const q = (channel: string, code = 1) => n.call('GET', `/v1/updates?platform=android&package=${TEST}&channel=${channel}&version_code=${code}&sdk=36&abi=arm64-v8a`, undefined, { token: d.token }); expect((await q('beta')).json.update).toMatchObject({ id, package: TEST, version_code: 1850 }); expect((await q('beta', 1850)).json.update).toBeNull(); expect((await q('stable')).json.update).toBeNull();
    expect(sha((await raw('GET', '/v1/updates/' + id, undefined, { authorization: 'Bearer ' + d.token })).body)).toBe(sha(f)); expect((await n.call('GET', `/v1/updates/${id}/pieces`, undefined, { token: d.token })).json.sha256).toBe(sha(f)); expect(sha((await raw('GET', '/admin/v1/releases/' + id, undefined, h)).body)).toBe(sha(f));
  });
  test('o oficial assinado chega só à conta de teste, e a todos só quando o dono promove', async () => {
    await start(); const { h, token } = await paired(), f = signed({ code: 1802, padding: PART }), other = await n.device(), mine = await n.device();
    await n.sql("UPDATE accounts SET firebase_uid='dono' WHERE id=(SELECT account_id FROM devices WHERE id=?)", mine.device_id); await n.sql("INSERT INTO flags(key,value) VALUES('beta.uid',?)", 'a'.repeat(16) + ':dono');
    const { r } = await send(token, f), id = r.json.release.id; expect(r.json.release, 'o assinador pede Stable').toMatchObject({ package: MAIN, channel: 'beta' });
    const q = async (t: string, channel = 'stable') => (await n.call('GET', `/v1/updates?platform=android&package=${MAIN}&channel=${channel}&version_code=1&sdk=36&abi=arm64-v8a`, undefined, { token: t })).json.update, get = (t: string, path: string) => raw('GET', path, undefined, t ? { authorization: 'Bearer ' + t } : {});
    const out = await n.call('GET', '/v1/downloads'); expect(out.json.items).toEqual([]); expect(out.text).not.toContain(id); expect(await q(other.token)).toBeNull(); expect(await q(other.token, 'beta'), 'pedir o Beta não abre').toBeNull();
    for (const t of ['', other.token]) for (const p of [`/v1/downloads/${id}`, `/v1/updates/${id}/pieces`]) expect((await get(t, p)).status, p).toBe(404); expect((await get(other.token, '/v1/updates/' + id)).status).toBe(404); expect((await get(mine.token, '/v1/downloads/' + id)).status).toBe(404);
    expect(await q(mine.token)).toMatchObject({ id, channel: 'beta', version_code: 1802 }); expect(sha((await get(mine.token, '/v1/updates/' + id)).body)).toBe(sha(f)); expect((await get(mine.token, `/v1/updates/${id}/pieces`)).status).toBe(200);
    expect((await n.call('POST', '/v1/publisher/releases/' + id, { action: 'promote' }, { token })).status, 'quem assina não libera').toBe(400);
    await toAll(h, id); expect(await q(other.token)).toMatchObject({ id, channel: 'stable' }); expect(sha((await get('', '/v1/downloads/' + id)).body)).toBe(sha(f));
  });
  test('o APK completo, com os modelos dentro, faz o caminho inteiro: GitHub, assinador e conta de teste', async () => {
    await start(); const { token } = await paired(), size = 196 * 1024 * 1024, whole = Buffer.alloc(size), auth = { authorization: 'Bearer ' + oidc() }; for (let i = 0; i < size; i += PART) whole.writeUInt32LE(i + 1, i);
    for (const p of cut(whole)) expect((await raw('PUT', '/v1/builds/' + sha(p), p, auth)).status).toBe(200);
    const r = await n.call('POST', '/v1/builds', build(whole, { notes: 'ção '.repeat(870), proof: 'a'.repeat(3000) }), { token: oidc() }); expect(r.status, r.text).toBe(200);
    const [b] = (await n.call('GET', '/v1/publisher', undefined, { token })).json.builds; expect(b.hashes).toHaveLength(98); expect((await raw('GET', '/v1/publisher/builds/' + b.hashes[97], undefined, { authorization: 'Bearer ' + token })).status).toBe(200);
    const f = signed({ code: 1802, padding: size }), out = await send(token, f), mine = await n.device(); expect(out.r.status, out.r.text).toBe(200);
    await n.sql("UPDATE accounts SET firebase_uid='dono' WHERE id=(SELECT account_id FROM devices WHERE id=?)", mine.device_id); await n.sql("INSERT INTO flags(key,value) VALUES('beta.uid',?)", 'a'.repeat(16) + ':dono');
    expect(sha((await raw('GET', '/v1/updates/' + out.r.json.release.id, undefined, { authorization: 'Bearer ' + mine.token })).body)).toBe(sha(f));
  }, 120_000);
  test('last_codes lembra o número de versão retirada, para ninguém repeti-lo', async () => {
    await start(); const { h, token } = await paired(), id = (await send(token, signed({ code: 1802 }))).r.json.release.id; await n.call('POST', '/admin/v1/releases/' + id, { action: 'withdraw' }, { headers: h }); expect((await n.call('GET', '/v1/downloads')).json).toEqual({ items: [], last_codes: { [MAIN]: 1802 } });
  });
  test('o arquivo baixado tem sempre o mesmo nome, sem versão', async () => {
    await start(); const { h, token } = await paired(), name = async (id: string) => (await n.mf.dispatchFetch(ORIGIN + '/admin/v1/releases/' + id, { headers: h } as any)).headers.get('content-disposition');
    expect(await name((await send(token, signed({ code: 1802 }))).r.json.release.id)).toBe('attachment; filename="ELONEXT.apk"'); expect(await name((await send(token, trial({ code: 1802 }), 'beta')).r.json.release.id)).toBe('attachment; filename="ELONEXT-TESTE.apk"'); expect(await name((await setup(token, '0.1.0', 'stable')).json.release.id)).toBe('attachment; filename="ELONEXT.exe"');
  });
});
