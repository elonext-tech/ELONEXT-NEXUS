import { createSign, generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Nexus, SECRETS } from './harness.ts';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), now = Math.floor(Date.now() / 1000), b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url'), H = 3_600_000;
const login = (sub: string, email?: string, o: object = {}) => { const h = `${b64({ alg: 'RS256', typ: 'JWT', kid: 'k1' })}.${b64({ iss: 'https://securetoken.google.com/p1', aud: 'p1', sub, iat: now - 5, exp: now + 3000, auth_time: now - 5, ...(email ? { email, email_verified: true, firebase: { sign_in_provider: 'google.com' } } : {}), ...o })}`; return `${h}.${createSign('RSA-SHA256').update(h).sign(privateKey).toString('base64url')}`; };
const met = { json: { properties: { meta: { updated_at: new Date().toISOString() }, timeseries: Array.from({ length: 60 }, (_, i) => ({ time: new Date(Math.floor(Date.now() / H) * H + i * H).toISOString(), data: { instant: { details: { air_temperature: 25 } }, next_1_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 0 } } } })) } } };
const MAIL = 'teste@exemplo.com'; let n: Nexus, tester: string, other: string, headers: Record<string, string>;
const tick = async (): Promise<void> => { await (await n.mf.getWorker()).scheduled({ cron: '*/2 * * * *' } as any); };
const enter = async (sub: string, email?: string, o: object = {}) => (await n.call('POST', '/v1/devices/register', { platform: 'android', invite: SECRETS.INVITE_CODE, id_token: login(sub, email, o) })).json.token as string;
const sees = async (token: string) => (await n.call('GET', '/v1/account', undefined, { token })).json, act = (body: object) => n.call('POST', '/admin/v1/channels', body, { headers }), clima = async (t: string) => (await n.ask(t, 'clima em Itajaí')).json.text.includes('MET Norway') ? 'MET Norway' : null;
beforeAll(async () => {
  n = await Nexus.start({ FIREBASE_PROJECT_ID: 'p1', FIREBASE_WEB_API_KEY: 'AIza' + 'a'.repeat(35), BETA_EMAIL: MAIL, FLAGS_TTL_MS: '0' });
  n.net = (u, b) => (u.pathname.endsWith('accounts:lookup') ? { json: { users: [{ localId: JSON.parse(Buffer.from(b.idToken.split('.')[1], 'base64url').toString()).sub, validSince: '1' }] } } : u.hostname === 'api.met.no' ? met : u.hostname === 'www.googleapis.com' ? { json: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] } } : { status: 503 });
  headers = await n.admin();
}); afterAll(() => n.stop());

test('só o login Google verificado, com o UID fixado, entra no Beta', async () => {
  for (const [sub, mail, o] of [['x1', undefined, {}], ['x2', MAIL, { email_verified: false }], ['x3', MAIL, { firebase: { sign_in_provider: 'password' } }], ['x4', 'outra@exemplo.com', {}]] as const) expect(await sees(await enter(sub, mail, o)), sub).toMatchObject({ channel: 'stable' });
  other = await enter('comum', 'comum@exemplo.com'); tester = await enter('dono', MAIL.toUpperCase()); expect(await sees(tester)).toMatchObject({ channel: 'beta', revision: 0 }); expect((await sees(tester)).uid).toBeUndefined();
  expect(await sees(await enter('impostor', MAIL))).toMatchObject({ channel: 'stable' });   // mesmo e-mail, outro UID
  expect((await n.call('PATCH', '/v1/account', { channel: 'beta' }, { token: other })).status).toBe(400); expect((await n.call('GET', '/admin/v1/channels', undefined, { token: tester })).status).toBe(401);   // Beta não abre o painel
});
test('o recurso novo chega sozinho ao Beta e a mais ninguém', async () => {
  await tick(); await tick(); const v = (await n.call('GET', '/admin/v1/channels', undefined, { headers })).json; expect(v).toMatchObject({ beta: { revision: 1, features: ['cargos.1', 'clima.1', 'clima.2', 'conversa.1', 'gemini.1', 'linguagem.1', 'personalidade.2', 'pesquisa.1', 'voz.1'] }, stable: { revision: 0, features: [] }, tester: { known: true } }); expect(v.revisions).toHaveLength(1); expect(JSON.stringify(v)).not.toContain(MAIL);
  expect(await clima(tester)).toBe('MET Norway'); expect(await clima(other)).toBeNull();
});
test('a conta de teste pergunta pela revisão e relata erro na conversa; para os outros é pergunta comum', async () => {
  expect((await n.ask(tester, 'canal beta')).json.text).toMatch(/^Você está no canal Beta, revisão 1/); expect((await n.ask(tester, 'Reportar erro: a voz parou no meio, meu e-mail é a@b.com')).json.text).toMatch(/^Anotei o erro na revisão 1/);
  await n.ask(other, 'reportar erro: nada disso'); const { reports } = (await n.call('GET', '/admin/v1/channels', undefined, { headers })).json; expect(reports).toHaveLength(1); expect(reports[0]).toMatchObject({ revision: 1 }); expect(reports[0].text).toContain('a voz parou'); expect(reports[0].text).not.toContain('a@b.com');
});
test('promover exige teste aprovado e liga exatamente aquela revisão; depois dá para voltar', async () => {
  expect((await act({ action: 'promote', revision: 1, expected_stable: 0 })).status).toBe(409); expect((await act({ action: 'result', revision: 1, ok: true, note: 'clima certo' })).status).toBe(200);
  expect((await act({ action: 'publish', features: [] })).json.revision).toBe(2); expect(await clima(tester)).toBeNull();   // o Beta seguiu; a promoção ainda é da 1
  expect((await act({ action: 'promote', revision: 1, expected_stable: 9 })).status).toBe(409); expect((await act({ action: 'promote', revision: 1, expected_stable: 0 })).status).toBe(200); expect(await clima(other)).toBe('MET Norway'); expect(await sees(other)).toMatchObject({ channel: 'stable', revision: 1 });
  expect((await act({ action: 'restore', revision: 2, expected_stable: 1 })).status).toBe(409);   // nunca foi estável
  expect((await act({ action: 'restore', revision: 0, expected_stable: 1 })).status).toBe(200); expect(await clima(other)).toBeNull(); expect((await act({ action: 'restore', revision: 1, expected_stable: 0 })).status).toBe(200); expect(await clima(other)).toBe('MET Norway');
  expect((await act({ action: 'publish', features: ['inventado'] })).status).toBe(400); const log = (await n.sql("SELECT action FROM audit WHERE action NOT IN ('login','atualização') ORDER BY id")).map((r) => r.action); expect(log).toEqual(['conta de teste', 'publicar no Beta', 'teste aprovado', 'publicar no Beta', 'promover ao Estável', 'restaurar Estável', 'restaurar Estável']);
});
test('desligar o canal devolve a conta de teste ao Estável', async () => { await n.call('POST', '/admin/v1/flags', { key: 'beta.enabled', value: 'off' }, { headers }); expect(await sees(tester)).toMatchObject({ channel: 'stable' }); });

test('sem segredo Beta não cria vínculo nem aceita um novo UID', async () => {
  const m = await Nexus.start({ FIREBASE_PROJECT_ID: 'p1', FIREBASE_WEB_API_KEY: 'AIza' + 'a'.repeat(35), BETA_EMAIL: '' });
  try {
    m.net = n.net;
    const r = await m.call('POST', '/v1/devices/register', { platform: 'android', invite: SECRETS.INVITE_CODE, id_token: login('novo', MAIL) });
    expect(r.status).toBe(200);
    expect((await m.call('GET', '/v1/account', undefined, { token: r.json.token })).json.channel).toBe('stable');
    expect(await m.sql("SELECT * FROM flags WHERE key='beta.uid'")).toEqual([]);
  } finally { await m.stop(); }
});
