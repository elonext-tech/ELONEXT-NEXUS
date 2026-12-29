import { afterEach, describe, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { apk, sha, type Fake } from '../../../packages/core/test/apk-build.ts';
import { Nexus, ORIGIN, empty } from './harness.ts';
const OFFICIAL = Buffer.from('certificado-oficial-de-teste'), DEBUG = Buffer.from('certificado-de-homologacao'), PART = 2 << 20;
let n: Nexus; const start = async () => { n = await Nexus.start({ ANDROID_CERTS: `tech.elonext.ai=${sha(OFFICIAL)},tech.elonext.ai.homologacao=${sha(DEBUG)}` }); n.net = () => empty; }; afterEach(() => n?.stop());
const fetchRaw = async (path: string, o: { method?: string; body?: Buffer; headers?: Record<string, string> } = {}) => { const r = await n.mf.dispatchFetch(ORIGIN + path, o as any); return { status: r.status, headers: r.headers, body: Buffer.from(await r.arrayBuffer()) }; };

async function upload(h: Record<string, string>, file: Buffer, extra: object = {}) {
  const r = await n.call('POST', '/admin/v1/releases', { platform: 'android', channel: 'stable', size: file.length, sha256: sha(file), notes: 'Voz melhor.', ...extra }, { headers: h }); if (r.status !== 200) return r;
  for (let i = 0; i * r.json.part_size < file.length; i++) { const p = file.subarray(i * r.json.part_size, (i + 1) * r.json.part_size), x = await fetchRaw(`/admin/v1/releases/${r.json.id}?part=${i}`, { method: 'PUT', body: p, headers: { ...h, 'content-type': 'application/octet-stream', 'x-sha256': sha(p) } }); expect(x.status).toBe(200); }
  return n.call('POST', '/admin/v1/releases/' + r.json.id, { action: 'publish' }, { headers: h });
}
const signed = (o: Fake = {}) => apk({ certs: [OFFICIAL], ...o });
const latest = (token: string, q = 'platform=android&channel=stable&version_code=1700&sdk=36&abi=arm64-v8a') => n.call('GET', '/v1/updates?' + q, undefined, { token });

describe('atualização oficial', () => {
  test('publicada, aparece para quem tem versão menor, com os dados lidos do próprio APK', async () => {
    await start(); const h = await n.admin(), d = await n.device(), file = signed({ code: 1800, name: '0.18.0', padding: PART });
    expect((await latest(d.token)).json).toEqual({ update: null }); const p = await upload(h, file); expect(p.status, p.text).toBe(200);
    const u = (await latest(d.token)).json.update; expect(u).toMatchObject({ version_code: 1800, version_name: '0.18.0', package: 'tech.elonext.ai', size: file.length, sha256: sha(file), cert_sha256: sha(OFFICIAL), min_sdk: 27, abis: ['arm64-v8a'], notes: 'Voz melhor.', channel: 'stable' });
    const got = await fetchRaw(u.path, { headers: { authorization: 'Bearer ' + d.token } }); expect(got.status).toBe(200); expect(sha(got.body)).toBe(u.sha256); expect(got.headers.get('content-type')).toBe('application/vnd.android.package-archive'); expect(got.headers.get('content-disposition')).toContain('ELONEXT.apk');
    expect((await latest(d.token, 'platform=android&channel=stable&version_code=1800&sdk=36&abi=arm64-v8a')).json.update).toBeNull();   // já está nela
  });
  test('continua o download interrompido, também atravessando pedaços', async () => {
    await start(); const h = await n.admin(), d = await n.device(), file = signed({ code: 1800, padding: PART + 5000 }); await upload(h, file); const { path, sha256 } = (await latest(d.token)).json.update, auth = { authorization: 'Bearer ' + d.token };
    const cut = PART - 100, r = await fetchRaw(path, { headers: { ...auth, range: `bytes=${cut}-`, 'if-range': `"${sha256}"` } }); expect(r.status).toBe(206); expect(r.headers.get('content-range')).toBe(`bytes ${cut}-${file.length - 1}/${file.length}`); expect(r.body.equals(file.subarray(cut))).toBe(true);
    const mid = await fetchRaw(path, { headers: { ...auth, range: `bytes=${PART - 5}-${PART + 4}` } }); expect(mid.body.equals(file.subarray(PART - 5, PART + 5))).toBe(true);
    expect((await fetchRaw(path, { headers: { ...auth, range: 'bytes=10-', 'if-range': '"outra-versao"' } })).status).toBe(200);   // o arquivo mudou: recomeça
    expect((await fetchRaw(path, { headers: { ...auth, range: `bytes=${file.length}-` } })).status).toBe(416);
  });
  test('sem credencial não lista nem baixa; versão ainda não publicada também não sai', async () => {
    await start(); const h = await n.admin(), d = await n.device(), file = signed({ code: 1800 }); const r = await n.call('POST', '/admin/v1/releases', { platform: 'android', channel: 'stable', size: file.length, sha256: sha(file) }, { headers: h });
    expect((await n.call('GET', '/v1/updates?platform=android')).status).toBe(401); expect((await n.call('GET', '/v1/updates/' + r.json.id)).status).toBe(401); expect((await n.call('GET', '/v1/updates/' + r.json.id, undefined, { token: d.token })).status).toBe(404);
    expect((await n.call('POST', '/admin/v1/releases', { platform: 'android', channel: 'stable', size: 1, sha256: sha(file) }, { token: d.token })).status).toBe(401);
  });
  test.each<[string, Fake, string]>([
    ['sem assinatura', { certs: [] }, 'sem assinatura'], ['com outro certificado', { certs: [Buffer.from('falso')] }, 'certificado'], ['com dois assinantes', { certs: [OFFICIAL, Buffer.from('falso')] }, 'certificado'],
    ['de outro aplicativo', { pkg: 'com.exemplo.outro' }, 'pacote'], ['de depuração no pacote oficial', { debuggable: true }, 'depuração'],
  ])('recusa APK %s', async (_, o, why) => { await start(); const r = await upload(await n.admin(), signed({ code: 1800, ...o })); expect(r.status).toBe(400); expect(r.json.detail).toContain(why); expect((await n.sql("SELECT * FROM releases WHERE status='published'"))).toHaveLength(0); });
  test('recusa versão repetida ou anterior, e arquivo diferente do anunciado', async () => {
    await start(); const h = await n.admin(); expect((await upload(h, signed({ code: 1800 }))).status).toBe(200); for (const code of [1800, 1700]) { const r = await upload(h, signed({ code })); expect(r.status).toBe(409); }
    const file = signed({ code: 1900 }), r = await n.call('POST', '/admin/v1/releases', { platform: 'android', channel: 'stable', size: file.length + 5, sha256: sha(file) }, { headers: h }); expect((await fetchRaw(`/admin/v1/releases/${r.json.id}?part=0`, { method: 'PUT', body: file, headers: { ...h, 'x-sha256': sha(file) } })).status).toBe(400);
    expect((await n.call('POST', '/admin/v1/releases/' + r.json.id, { action: 'publish' }, { headers: h })).status).toBe(409);   // incompleto
  });
  test('sem espaço gratuito, sai a versão mais antiga e nunca a publicada mais nova', async () => {
    await start(); const h = await n.admin(), begin = (size: number) => n.call('POST', '/admin/v1/releases', { platform: 'android', channel: 'stable', size, sha256: 'a'.repeat(64) }, { headers: h }), codes = async () => (await n.sql('SELECT version_code c FROM releases WHERE status<>\'uploading\' ORDER BY c')).map((x: any) => x.c);
    await upload(h, signed({ code: 1800 })); await upload(h, signed({ code: 1810 })); expect(await codes()).toEqual([1800, 1810]);
    await n.sql('UPDATE releases SET size=330000000'); const big = await begin(330_000_000); expect(big.status).toBe(200); expect(await codes()).toEqual([1810]);
    const full = await begin(300_000_000); expect(full.status).toBe(409); expect(full.json.detail).toContain('espaço gratuito'); expect(await codes()).toEqual([1810]);
    expect((await begin(700_000_000)).status).toBe(400);
  });
  test('aplicativo maior que 400 MB é aceito enquanto cabe no espaço gratuito', async () => { await start(); const h = await n.admin(); const r = await n.call('POST', '/admin/v1/releases', { platform: 'android', channel: 'beta', size: 600 * 1024 * 1024, sha256: 'b'.repeat(64) }, { headers: h }); expect(r.status).toBe(200); });
  test('o dono confere o arquivo publicado, sem contar como download', async () => { await start(); const h = await n.admin(), d = await n.device(), file = signed({ code: 1800 }); await upload(h, file); const { id } = (await latest(d.token)).json.update; expect(sha((await fetchRaw('/admin/v1/releases/' + id, { headers: h })).body)).toBe(sha(file)); expect((await fetchRaw('/admin/v1/releases/' + id)).status).toBe(401); expect((await n.call('GET', '/admin/v1/releases', undefined, { headers: h })).json.items[0].downloads).toBe(0); });
  test('pedaço que chega diferente é recusado', async () => { await start(); const h = await n.admin(), file = signed({ code: 1800 }), r = await n.call('POST', '/admin/v1/releases', { platform: 'android', channel: 'stable', size: file.length, sha256: sha(file) }, { headers: h }); const x = await fetchRaw(`/admin/v1/releases/${r.json.id}?part=0`, { method: 'PUT', body: Buffer.alloc(file.length), headers: { ...h, 'x-sha256': sha(file) } }); expect(x.status).toBe(400); expect(x.body.toString()).toContain('soma'); });
  test('canal Beta não chega ao Stable; quem está no Beta recebe a maior das duas', async () => {
    await start(); const h = await n.admin(), d = await n.device(), put = async (v: string, channel: string) => expect((await upload(h, Buffer.from('MZ' + v), { platform: 'windows', version_name: v, channel })).status).toBe(200), got = async (c: string) => (await latest(d.token, `platform=windows&channel=${c}&version_code=1`)).json.update.version_name;
    await put('0.2.0', 'stable'); await put('0.2.1', 'beta'); expect(await got('stable')).toBe('0.2.0'); expect(await got('beta')).toBe('0.2.1'); await put('0.2.2', 'stable'); expect(await got('beta')).toBe('0.2.2');
  });
  test('não oferece o que o aparelho não roda, nem o pacote de teste ao oficial', async () => {
    await start(); const h = await n.admin(), d = await n.device(); await upload(h, signed({ code: 1800, minSdk: 30 })); const q = 'platform=android&channel=stable&version_code=1&';
    expect((await latest(d.token, q + 'sdk=27&abi=arm64-v8a')).json.update).toBeNull(); expect((await latest(d.token, q + 'sdk=34&abi=armeabi-v7a')).json.update).toBeNull(); expect((await latest(d.token, q + 'sdk=34&abi=arm64-v8a,armeabi-v7a')).json.update).not.toBeNull();
    const test = apk({ pkg: 'tech.elonext.ai.homologacao', code: 1900, certs: [DEBUG], debuggable: true }); expect((await upload(h, test, { channel: 'beta' })).status).toBe(200); expect((await latest(d.token, q + 'sdk=34&abi=arm64-v8a')).json.update.version_code).toBe(1800); expect((await latest(d.token, 'platform=android&version_code=1&sdk=34&abi=arm64-v8a&package=tech.elonext.ai.homologacao&channel=beta')).json.update.version_code).toBe(1900);
  });
  test('retirar uma versão tira da lista e do download, e volta a anterior', async () => {
    await start(); const h = await n.admin(), d = await n.device(); await upload(h, signed({ code: 1800 })); await upload(h, signed({ code: 1810 })); const u = (await latest(d.token)).json.update; expect((await n.call('POST', '/admin/v1/releases/' + u.id, { action: 'withdraw' }, { headers: h })).status).toBe(200);
    expect((await latest(d.token)).json.update.version_code).toBe(1800); expect((await n.call('GET', u.path, undefined, { token: d.token })).status).toBe(404); expect((await n.call('GET', '/admin/v1/releases', undefined, { headers: h })).json.items).toHaveLength(2);
  });
  test('instalador do computador exige versão digitada e avisa que não tem assinatura', async () => {
    await start(); const h = await n.admin(), d = await n.device(), file = Buffer.from('instalador'); expect((await upload(h, file, { platform: 'windows' })).status).toBe(400); const r = await upload(h, file, { platform: 'windows', version_name: '0.2.0' }); expect(r.status, r.text).toBe(200);
    const u = (await latest(d.token, 'platform=windows&channel=stable')).json.update; expect(u).toMatchObject({ version_name: '0.2.0', version_code: 2000, cert_sha256: '' }); expect((await fetchRaw(u.path, { headers: { authorization: 'Bearer ' + d.token } })).headers.get('content-disposition')).toContain('.exe');
  });
});

describe('operações entre aparelhos', () => {
  const cmd = { name: 'open_app', args: { app: 'whatsapp' } };
  async function pair() { await start(); const a = await n.device(); await n.call('PATCH', '/v1/account', { sync_operations: true }, { token: a.token }); const link = await n.call('POST', '/v1/devices/link', undefined, { token: a.token }); const b = await n.device({ invite: undefined, link_code: link.json.code, platform: 'windows' }); return { a, b }; }
  const post = (token: string, path: string, body?: unknown) => n.call('POST', '/v1/operations' + path, body, { token }), make = (token: string, extra: object = {}) => post(token, '', { id: randomUUID(), title: 'Abrir o WhatsApp', command: cmd, ...extra });
  test('só guarda com autorização', async () => { await start(); const d = await n.device(); expect((await make(d.token)).status).toBe(403); });
  test('nasce num aparelho, um só executa e o outro acompanha', async () => {
    const { a, b } = await pair(), op = await make(a.token); expect(op.json).toMatchObject({ state: 'queued', origin: a.device_id, attempts: 0 }); const id = '/' + op.json.id;
    const both = await Promise.all([post(a.token, id, { state: 'claim' }), post(b.token, id, { state: 'claim' })]); expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const won = both[0]!.status === 200 ? a : b, lost = won === a ? b : a, lease = both.find((r) => r.status === 200)!.json.lease; expect(lease).toBeTruthy();
    const seen = await n.call('GET', '/v1/operations?since=0', undefined, { token: lost.token }); expect(seen.json.items[0]).toMatchObject({ state: 'running', executor: won.device_id }); expect(seen.text).not.toContain(lease);
    expect((await post(lost.token, id, { state: 'done', lease: 'ls_errado' })).status).toBe(409); expect((await post(won.token, id, { state: 'running', lease, progress: 40 })).json.progress).toBe(40);
    expect((await post(won.token, id, { state: 'done', lease, code: 'ok', result: 'Abri.' })).json.state).toBe('done'); const now = await n.call('GET', '/v1/operations?since=' + seen.json.rev, undefined, { token: lost.token }); expect(now.json.items).toHaveLength(1); expect(now.json.items[0]).toMatchObject({ state: 'done', result: 'Abri.' });
    expect((await n.call('GET', '/v1/operations?since=' + now.json.rev, undefined, { token: lost.token })).json.items).toHaveLength(0);
  });
  test('o mesmo pedido repetido não duplica; com outro conteúdo é recusado', async () => { const { a, b } = await pair(), id = randomUUID(); expect((await make(a.token, { id })).status).toBe(200); expect((await make(b.token, { id })).json.id).toBe(id); expect(await n.sql('SELECT * FROM operations')).toHaveLength(1); expect((await make(a.token, { id, command: { name: 'call', args: { to: 'mãe' } } })).status).toBe(409); });
  test('pedido para um aparelho só esse aparelho pega', async () => { const { a, b } = await pair(), op = await make(a.token, { target: b.device_id }); expect((await post(a.token, '/' + op.json.id, { state: 'claim' })).status).toBe(409); expect((await post(b.token, '/' + op.json.id, { state: 'claim' })).status).toBe(200); expect((await make(a.token, { target: 'dv_inexistente' })).status).toBe(400); });
  test('executor que some deixa a operação pausada: ninguém refaz sozinho, e a pessoa pode retomar', async () => {
    const { a, b } = await pair(), op = await make(a.token), id = '/' + op.json.id, first = (await post(a.token, id, { state: 'claim' })).json.lease; await n.sql('UPDATE operations SET lease_until=1');
    expect((await n.call('GET', '/v1/operations', undefined, { token: b.token })).json.items[0]).toMatchObject({ state: 'paused', code: 'lost' }); expect((await post(b.token, id, { state: 'claim' })).status).toBe(409);
    expect((await post(b.token, id, { state: 'queued' })).json.state).toBe('queued'); expect((await post(b.token, id, { state: 'claim' })).json.attempts).toBe(2); expect((await post(a.token, id, { state: 'done', lease: first })).status).toBe(409);   // o antigo voltou: não vale mais
  });
  test('quem some e volta antes de outro retomar ainda pode concluir', async () => { const { a } = await pair(), op = await make(a.token), id = '/' + op.json.id, { lease } = (await post(a.token, id, { state: 'claim' })).json; await n.sql('UPDATE operations SET lease_until=1'); await n.call('GET', '/v1/operations', undefined, { token: a.token }); expect((await post(a.token, id, { state: 'done', lease })).json.state).toBe('done'); });
  test('qualquer aparelho da conta cancela, e o executor descobre', async () => { const { a, b } = await pair(), op = await make(a.token), id = '/' + op.json.id, { lease } = (await post(b.token, id, { state: 'claim' })).json; expect((await post(a.token, id, { state: 'canceled' })).json.state).toBe('canceled'); const r = await post(b.token, id, { state: 'running', lease }); expect(r.status).toBe(409); expect(r.json.detail).toContain('cancelada'); expect((await post(a.token, id, { state: 'canceled' })).status).toBe(200); });
  test('outra conta não vê, não pega e não cancela', async () => { const { a } = await pair(), op = await make(a.token), x = await n.device(); expect((await n.call('GET', '/v1/operations', undefined, { token: x.token })).json.items).toEqual([]); for (const state of ['claim', 'canceled', 'queued']) expect((await post(x.token, '/' + op.json.id, { state })).status).toBe(404); });
  test('comando fora da lista, senha e estado de executor sem credencial são recusados', async () => { const { a } = await pair(); expect((await make(a.token, { command: { name: 'shell', args: { x: 'rm' } } })).status).toBe(400); expect((await make(a.token, { command: { name: 'create_note', args: { text: 'minha senha é azul123' } } })).status).toBe(400); const op = await make(a.token); expect((await post(a.token, '/' + op.json.id, { state: 'done' })).status).toBe(409); });
  test('pedido parado por um dia vence; apagar a conta apaga tudo; a exportação inclui', async () => {
    const { a } = await pair(); await make(a.token); await n.sql('UPDATE operations SET created_at=1,updated_at=1'); expect((await n.call('GET', '/v1/operations', undefined, { token: a.token })).json.items[0].state).toBe('expired');
    expect((await n.call('GET', '/v1/account/export', undefined, { token: a.token })).json.operations).toHaveLength(1); await n.call('DELETE', '/v1/account', undefined, { token: a.token }); expect(await n.sql('SELECT * FROM operations')).toEqual([]);
  });
});

describe('relatório de diagnóstico', () => {
  const body = { consent: true, app_version: '0.17.0', version_code: 1700, model: 'POCO X8 Pro', sdk: 36, checks: [{ id: 'mic.permission', state: 'ok' }, { id: 'service.voice', state: 'fail', code: 'killed_by_system' }], events: [{ code: 'voice.low_volume', count: 3, last_at: 1_798_500_000 }] };
  test('com autorização, chega ao painel sem dizer de quem é', async () => { await start(); const d = await n.device(), h = await n.admin(); const r = await n.call('POST', '/v1/diagnostics', body, { token: d.token }); expect(r.status, r.text).toBe(200); expect(r.json.id).toBeTruthy(); const l = await n.call('GET', '/admin/v1/reports', undefined, { headers: h }); expect(l.json.items[0]).toMatchObject({ platform: 'android', model: 'POCO X8 Pro', checks: body.checks }); expect(l.text).not.toContain(d.account_id); expect(l.text).not.toContain('consent'); });
  test('sem autorização, com texto livre ou campo a mais é recusado', async () => { await start(); const { token } = await n.device(); for (const x of [{ consent: false }, { checks: [{ id: 'mic', state: 'ok', code: 'falei com Maria' }] }, { conversa: 'oi' }, { events: [{ code: 'x', count: 1, text: 'oi' }] }]) expect((await n.call('POST', '/v1/diagnostics', { ...body, ...x }, { token })).status).toBe(400); });
});
