import { createSign, generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, test } from 'vitest';
import { firebaseIgnored, firebaseNames, stored } from '../src/firebase.ts';
import { chosen, configure, own } from '../../../scripts/deploy.ts';
import { Nexus, ORIGIN, SECRETS } from './harness.ts';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), now = Math.floor(Date.now() / 1000), b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url');
const jwt = (claims: object) => { const h = `${b64({ alg: 'RS256', typ: 'JWT', kid: 'k1' })}.${b64(claims)}`; return `${h}.${createSign('RSA-SHA256').update(h).sign(privateKey).toString('base64url')}`; };
const jwks = { json: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] } };
const API = 'AIza' + 'a'.repeat(35), APP = '1:123:web:abc123', SITE = '6L' + 'b'.repeat(38), PUBLIC = { FIREBASE_PROJECT_ID: 'p1', FIREBASE_WEB_API_KEY: API, FIREBASE_APP_ID: APP, RECAPTCHA_SITE_KEY: SITE };
const login = (sub: string, o: object = {}) => jwt({ iss: 'https://securetoken.google.com/p1', aud: 'p1', sub, iat: now - 5, exp: now + 3000, auth_time: now - 5, ...o });
const proof = (sub = APP) => jwt({ iss: 'https://firebaseappcheck.googleapis.com/123', aud: ['projects/123', 'projects/p1'], sub, iat: now - 5, exp: now + 3000 });
let n: Nexus; afterEach(() => n?.stop());
let referers: Array<string | null> = [];
const start = async (vars: Record<string, string> = PUBLIC) => { referers = []; n = await Nexus.start(vars); n.net = (u, b, h) => { if (u.pathname.endsWith('accounts:lookup')) { referers.push(h.get('referer')); return { json: { users: [{ localId: JSON.parse(Buffer.from(b.idToken.split('.')[1], 'base64url').toString()).sub, validSince: '1' }] } }; } return jwks; }; };
const enter = (body: object, check?: string) => n.call('POST', '/v1/devices/register', { platform: 'web', cookie: true, ...body }, { headers: { origin: ORIGIN, ...(check ? { 'x-firebase-appcheck': check } : {}) } });

describe('nomes das variáveis', () => {
  test('aceita os nomes usuais e completa o que dá para deduzir', () => {
    const want = { FIREBASE_PROJECT_ID: 'p1', FIREBASE_PROJECT_NUMBER: '123', FIREBASE_WEB_API_KEY: API, FIREBASE_APP_ID: APP, FIREBASE_AUTH_DOMAIN: 'p1.firebaseapp.com', RECAPTCHA_SITE_KEY: SITE };
    expect(firebaseNames(PUBLIC)).toEqual(want); expect(firebaseNames({ VITE_FIREBASE_API_KEY: ` ${API} `, VITE_FIREBASE_AUTH_DOMAIN: 'p1.firebaseapp.com', VITE_FIREBASE_APP_ID: APP, VITE_RECAPTCHA_ENTERPRISE_SITE_KEY: SITE })).toEqual(want);
    expect(firebaseNames({ FIREBASE_MESSAGING_SENDER_ID: '123', FIREBASE_APPCHECK_SITE_KEY: SITE })).toEqual({ FIREBASE_PROJECT_NUMBER: '123', RECAPTCHA_SITE_KEY: SITE });
  });
  test('valor colado com aspas serve, e o que não serve é apontado só pelo nome', () => {
    expect(firebaseNames({ FIREBASE_APP_ID: `"${APP}",` }).FIREBASE_APP_ID).toBe(APP); expect(firebaseIgnored({ ...PUBLIC, RECAPTCHA_SITE_KEY: 'curta', FIREBASE_MEASUREMENT_ID: 'G-1' })).toEqual(['FIREBASE_MEASUREMENT_ID', 'RECAPTCHA_SITE_KEY']);
  });
  test('nome ou valor colado com sobra ainda serve', () => {
    expect(firebaseNames({ ' firebase-app-id ': `appId: "${APP}",`, RECAPTCHA_SITEKEY: `\u200b${SITE} ` })).toEqual({ FIREBASE_APP_ID: APP, FIREBASE_PROJECT_NUMBER: '123', RECAPTCHA_SITE_KEY: SITE }); expect(firebaseNames({ RECAPTCHA_SITE_KEY: SITE + 'x' })).toEqual({});
  });
  test('App ID gravado com outro nome é achado pelo formato, que é só dele', () => {
    expect(firebaseNames({ MEU_APLICATIVO: APP }).FIREBASE_APP_ID).toBe(APP); expect(firebaseNames({ OUTRO: '1:999:web:abc', FIREBASE_PROJECT_NUMBER: '123' }).FIREBASE_APP_ID).toBeUndefined(); expect(firebaseNames({ OUTRO: SITE }).RECAPTCHA_SITE_KEY).toBeUndefined();
  });
  test('com mais de um aplicativo no projeto, a central não escolhe por conta própria', () => { expect(firebaseNames({ UM: APP, DOIS: '1:123:web:def' }).FIREBASE_APP_ID).toBeUndefined(); expect(firebaseNames({ UM: '1:123:web:def', FIREBASE_APP_ID: APP }).FIREBASE_APP_ID).toBe(APP); });
  test('valor guardado no Secrets Store chega como objeto e também é lido', async () => {
    const e = { FIREBASE_APP_ID: { get: async () => APP }, RECAPTCHA_SITE_KEY: { get: async () => { throw new Error('sem acesso'); } }, HOT: { get: async () => 'não ler' } }; const r = await stored(e); expect(r.FIREBASE_APP_ID).toBe(APP); expect(r.HOT).toBe(e.HOT); expect(firebaseNames(r).FIREBASE_APP_ID).toBe(APP); expect(firebaseIgnored(r)).toEqual(['RECAPTCHA_SITE_KEY']);
  });
  test('identidades do Secrets Store são lidas apenas no servidor', async () => {
    const vars = await stored({ ADMIN_EMAIL: { get: async () => 'admin@example.invalid' }, BETA_EMAIL: { get: async () => 'beta@example.invalid' } });
    expect(vars).toEqual({ ADMIN_EMAIL: 'admin@example.invalid', BETA_EMAIL: 'beta@example.invalid' });
    expect(firebaseNames(vars)).toEqual({});
  });
  test('publicar mantém as ligações do Secrets Store e anota onde viu cada nome, sem valor', () => {
    const there = [{ name: 'FIREBASE_APP_ID', type: 'secrets_store_secret', store_id: 's', secret_name: 'app' }, { name: 'GROQ_API_KEY', type: 'secret_text' }, { name: 'FIREBASE_PROJECT_ID', type: 'plain_text' }, { name: 'NOME_LIVRE', type: 'plain_text' }];
    const c = configure('{"d1_databases":[{}],"kv_namespaces":[{}],"vars":{"DATABASE":"d1"}}', { d1: 'a', kv: 'b' }, there, { VITE_RECAPTCHA_SITE_KEY: SITE, GROQ_API_KEY: 'g' });
    expect(c.secrets_store_secrets).toEqual([{ binding: 'FIREBASE_APP_ID', store_id: 's', secret_name: 'app' }]); expect(JSON.parse(c.vars.DEPLOY_SEEN)).toEqual({ worker: ['FIREBASE_APP_ID:secrets_store_secret', 'FIREBASE_PROJECT_ID:plain_text', 'NOME_LIVRE:plain_text'], build: ['VITE_RECAPTCHA_SITE_KEY'] }); expect(JSON.stringify(c)).not.toContain(SITE); expect(c.vars.DATABASE).toBe('d1');
  });
  test('segredo e chave de outro serviço nunca viram valor público', () => {
    expect(firebaseNames({ RECAPTCHA_SECRET_KEY: SITE, GEMINI_API_KEY: API, FIREBASE_PRIVATE_KEY: 'x', FIREBASE_SERVICE_ACCOUNT: '{}', FIREBASE_WEB_API_KEY: 'senha-colada-errado', RECAPTCHA_SITE_KEY: 'curta' })).toEqual({});
  });
  test('publicar não apaga o que foi gravado no painel, nem repete o que já está lá', () => {
    expect(configure('{"d1_databases":[{}],"kv_namespaces":[{}],"keep_vars":true}', { d1: 'a', kv: 'b' }).keep_vars).toBe(true);
    expect(chosen({ VITE_FIREBASE_API_KEY: API })).toMatchObject({ FIREBASE_WEB_API_KEY: API });
    expect(own({ FIREBASE_PROJECT_ID: 'p1', GROQ_API_KEY: 'g' }, [{ name: 'FIREBASE_PROJECT_ID', type: 'plain_text' }, { name: 'GROQ_API_KEY', type: 'secret_text' }])).toEqual({ GROQ_API_KEY: 'g' });
  });
});
test('a página recebe só valores públicos, e só quando o login está completo', async () => {
  await start({ ...PUBLIC, GEMINI_API_KEY: 'AIza' + 'z'.repeat(35) }); const r = await n.call('GET', '/v1/config'); expect(r.json).toEqual({ firebase: { apiKey: API, authDomain: 'p1.firebaseapp.com', projectId: 'p1', appId: APP, messagingSenderId: '123' }, recaptcha_site_key: SITE });
  for (const s of [...Object.values(SECRETS), 'zzzz']) expect(r.text).not.toContain(s); await n.stop();
  await start({ FIREBASE_PROJECT_ID: 'p1' }); expect((await n.call('GET', '/v1/config')).json).toEqual({ firebase: null, recaptcha_site_key: null });
});
describe('entrar com Google', () => {
  test('convite cria a conta; outro aparelho volta a ela só com o login', async () => {
    await start(); expect((await enter({ id_token: login('u1') })).status).toBe(403);   // sem convite não cria
    const a = await enter({ id_token: login('u1'), invite: SECRETS.INVITE_CODE }); expect(a.status).toBe(200); expect(a.json.token).toBeUndefined(); expect(a.headers.get('set-cookie')).toContain('HttpOnly');
    const b = await enter({ id_token: login('u1') }); expect(b.json.account_id).toBe(a.json.account_id); expect(b.json.device_id).not.toBe(a.json.device_id);
    expect((await n.sql('SELECT COUNT(*) n FROM accounts'))[0].n).toBe(1); expect((await n.call('GET', '/v1/account', undefined, { headers: { cookie: b.headers.get('set-cookie')!.split(';')[0]! } })).json.google).toBe(true);
    expect(referers.every((x) => x === ORIGIN + '/')).toBe(true); expect((await n.sql("SELECT value FROM metric_days WHERE name='firebase.login'"))[0].value).toBe(2);
  });
  test('login falso, de outro projeto ou antigo não entra nem com convite', async () => {
    await start(); for (const t of [login('u', { aud: 'p2' }), login('u', { auth_time: now - 900 }), login('u').slice(0, -8) + 'AAAAAAAA']) expect((await enter({ id_token: t, invite: SECRETS.INVITE_CODE })).status).toBe(403);
    expect((await n.sql('SELECT COUNT(*) n FROM accounts'))[0].n).toBe(0);
  });
  test('cadastro fechado barra conta nova, não quem já tem conta', async () => {
    await start(); await enter({ id_token: login('u1'), invite: SECRETS.INVITE_CODE }); await n.sql("INSERT INTO flags(key,value) VALUES('registration','closed')");
    expect((await enter({ id_token: login('u1') })).status).toBe(200); expect((await enter({ id_token: login('u2'), invite: SECRETS.INVITE_CODE })).status).toBe(403);
  });
  test('chave da web recusada pelo Google é defeito de configuração, não login inválido', async () => {
    await start(); const old = n.net; n.net = (u, b, h) => (u.pathname.endsWith('accounts:lookup') ? { status: 403, json: {} } : old(u, b, h)); expect((await enter({ id_token: login('u1'), invite: SECRETS.INVITE_CODE })).status).toBe(503);
  });
});
describe('App Check na Web', () => {
  test('desligado só mede: entrar, vincular e conversar continuam', async () => {
    await start(); const r = await enter({ invite: SECRETS.INVITE_CODE }), headers = { origin: ORIGIN, cookie: r.headers.get('set-cookie')!.split(';')[0]! }; expect(r.status).toBe(200); expect((await enter({ invite: SECRETS.INVITE_CODE }, proof())).status).toBe(200);
    expect((await n.call('POST', '/v1/account/firebase', { id_token: login('u3') }, { headers: { ...headers, 'x-firebase-appcheck': proof() } })).status).toBe(200); expect((await n.call('POST', '/v1/ask', { question: 'oi' }, { headers })).status).toBe(200);
    expect(await n.sql("SELECT name,value FROM metric_days WHERE name LIKE 'appcheck%' ORDER BY name")).toEqual([{ name: 'appcheck.web.missing', value: 1 }, { name: 'appcheck.web.ok', value: 2 }]);
  });
  test('ligado: exige a prova do aplicativo da Web para entrar; quem já entrou continua', async () => {
    await start(); const r = await enter({ invite: SECRETS.INVITE_CODE }), headers = { origin: ORIGIN, cookie: r.headers.get('set-cookie')!.split(';')[0]! }; await n.sql("INSERT INTO flags(key,value) VALUES('appcheck.web','on')");
    expect((await enter({ invite: SECRETS.INVITE_CODE })).status).toBe(403); expect((await enter({ invite: SECRETS.INVITE_CODE }, proof('1:123:android:zzz'))).status).toBe(403); expect((await enter({ invite: SECRETS.INVITE_CODE }, proof())).status).toBe(200);
    expect((await n.call('POST', '/v1/ask', { question: 'oi' }, { headers })).status).toBe(200); expect((await n.call('POST', '/v1/account/firebase', { id_token: login('u3') }, { headers })).status).toBe(403);
  });
});

describe('App Check no Android', () => {
  const A = '1:123:android:aaa', B = '1:123:android:bbb', join = (check?: string) => n.call('POST', '/v1/devices/register', { platform: 'android', invite: SECRETS.INVITE_CODE }, { headers: check ? { 'x-firebase-appcheck': check } : {} }), on = (p: string) => n.sql(`INSERT INTO flags(key,value) VALUES('appcheck.${p}','on')`);
  test('ligado, só aceita os aplicativos Android cadastrados; a prova da Web não serve', async () => {
    await start({ ...PUBLIC, FIREBASE_ANDROID_APP_IDS: `${A}, ${B}` }); await on('android'); expect((await join(proof(A))).status).toBe(200); expect((await join(proof(B))).status).toBe(200); for (const p of [undefined, proof(APP), proof('1:123:android:ccc'), 'falsa']) expect((await join(p)).status).toBe(403);
  });
  test('ligado sem o aplicativo esperado, recusa em vez de aceitar qualquer um do projeto', async () => {
    await start(); await on('android'); expect((await join(proof(A))).status).toBe(403); await n.stop();
    const { FIREBASE_APP_ID: _, ...rest } = PUBLIC as any; await start({ ...rest, FIREBASE_PROJECT_NUMBER: '123' }); await on('web'); expect((await enter({ invite: SECRETS.INVITE_CODE }, proof())).status).toBe(403);
  });
  test('desligado, mede a prova da Web usada no Android como inválida', async () => { await start(); expect((await join(proof(APP))).status).toBe(200); expect((await join(proof(A))).status).toBe(200); expect(await n.sql("SELECT name,value FROM metric_days WHERE name LIKE 'appcheck%' ORDER BY name")).toEqual([{ name: 'appcheck.android.invalid', value: 1 }, { name: 'appcheck.android.ok', value: 1 }]); });
});
describe('cadastro pelo Google sem convite', () => {
  const MAIL = 'dona@exemplo.com', g = (email: string, o: object = {}) => ({ email, email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...o }), V = { ...PUBLIC, ADMIN_EMAIL: MAIL };
  test('com o cadastro público fechado, só a conta principal cria cadastro sem convite', async () => {
    await start(V); await n.sql("INSERT INTO flags(key,value) VALUES('registration.google','owner')"); const a = await enter({ id_token: login('dona', g(MAIL)) }); expect(a.status).toBe(200); expect((await enter({ id_token: login('dona', g(MAIL)) })).json.account_id).toBe(a.json.account_id);
    for (const [sub, c] of [['u2', g('outra@exemplo.com')], ['u3', g(MAIL, { email_verified: false })], ['u4', g(MAIL, { firebase: { sign_in_provider: 'password' } })], ['u5', g(MAIL)]] as const) { const r = await enter({ id_token: login(sub, c) }); expect(r.status, sub).toBe(403); expect(r.json.detail).toContain('ainda não está aberto'); }
    expect(await n.sql('SELECT firebase_uid FROM accounts')).toEqual([{ firebase_uid: 'dona' }]);
  });
  test('o painel abre e fecha o cadastro público; quem já entrou continua, e os limites valem', async () => {
    await start({ ...V, ADMIN_RECOVERY: 'on' }); const headers = await n.admin(), set = async (key: string, value: string) => (await n.call('POST', '/admin/v1/flags', { key, value }, { headers })).status, go = (sub: string, o: object = {}) => enter({ id_token: login(sub, g(sub + '@exemplo.com', o)) });
    expect((await n.call('GET', '/admin/v1/overview', undefined, { headers })).json.flags['registration.google']).toBe('open'); expect(await set('registration.google', 'talvez')).toBe(400); expect(await set('registration.google', 'owner')).toBe(200); expect((await go('u1')).status).toBe(403);
    expect(await set('registration.google', 'open')).toBe(200); expect(await set('registration', 'closed')).toBe(200); const a = await go('u1'); expect(a.status).toBe(200); expect((await go('u2', { email_verified: false })).status).toBe(403); expect((await go('u2', { firebase: { sign_in_provider: 'password' } })).status).toBe(403);
    expect(await set('limits.accounts_per_day', '1')).toBe(200); expect((await go('u3')).status).toBe(429);
    expect(await set('registration.google', 'owner')).toBe(200); expect((await go('u4')).status).toBe(403); expect((await go('u1')).json.account_id).toBe(a.json.account_id);
    expect(await set('appcheck.web', 'on')).toBe(200); expect((await go('u1')).status).toBe(403);
  });
  test('vinte pessoas entram com Google: cada uma só vê o que é dela, nenhuma vira administradora, e quem sai volta para a mesma conta', async () => {
    await start(V); const people = Array.from({ length: 20 }, (_, i) => 'p' + i), go = (sub: string) => n.call('POST', '/v1/devices/register', { platform: 'android', id_token: login(sub, g(sub + '@exemplo.com')) }, { headers: { 'cf-connecting-ip': '203.0.113.' + sub.slice(1) } });
    const all = await Promise.all(people.map(go)), as = (r: any) => ({ token: r.json.token as string }); expect(all.map((r) => r.status)).toEqual(people.map(() => 200)); expect(new Set(all.map((r) => r.json.account_id)).size).toBe(20);
    await Promise.all(all.map((r, i) => n.call('POST', '/v1/sync', { since: 0, changes: [{ collection: 'note', id: 'n', base_rev: 0, data: { text: 'segredo-' + i + '-fim' } }] }, as(r))));
    for (const [i, r] of all.entries()) {
      const seen = (await n.call('POST', '/v1/sync', { since: 0, changes: [] }, as(r))).text + (await n.call('GET', '/v1/account/export', undefined, as(r))).text; expect([...new Set(seen.match(/segredo-\d+-fim/g))]).toEqual([`segredo-${i}-fim`]);
      for (const p of ['overview', 'accounts', 'knowledge', 'releases']) expect((await n.call('GET', '/admin/v1/' + p, undefined, as(r))).status).toBe(401);
    }
    expect((await n.call('POST', '/admin/v1/google', { id_token: login('p1', g('p1@exemplo.com')) }, { headers: { origin: ORIGIN } })).status).toBe(403);
    // Um não desliga o aparelho do outro; desligar o próprio encerra o acesso na hora, e entrar de novo devolve tudo.
    const [a, b] = all as [any, any]; expect((await n.call('DELETE', '/v1/devices/' + b.json.device_id, undefined, as(a))).status).toBe(404); expect((await n.call('DELETE', '/v1/devices/' + a.json.device_id, undefined, as(a))).status).toBe(200); expect((await n.call('GET', '/v1/account', undefined, as(a))).status).toBe(401);
    const back = await go('p0'); expect(back.json.account_id).toBe(a.json.account_id); expect((await n.call('POST', '/v1/sync', { since: 0, changes: [] }, as(back))).text).toContain('segredo-0-fim');
  });
  test('login recusado ao vincular não derruba o aparelho, e o motivo aparece no título que o aplicativo mostra', async () => {
    await start(V); const { token } = await n.device(), bad = login('u').slice(0, -8) + 'AAAAAAAA', link = await n.call('POST', '/v1/account/firebase', { id_token: bad }, { token });
    expect(link.status).toBe(403); expect(link.json.title).toContain('Login inválido'); expect((await n.call('GET', '/v1/account', undefined, { token })).status).toBe(200);
    const r = await n.call('POST', '/v1/devices/register', { platform: 'android', link_code: 'AAAAA-BBBBB' }); expect([r.status, r.json.title]).toEqual([403, 'Código inválido ou vencido.']);
  });
  test('aparelho que perdeu a credencial volta à mesma conta sem código, e a central sabe que não foi ela que o retirou', async () => {
    await start(V); const go = (name: string) => n.call('POST', '/v1/devices/register', { platform: 'android', name, id_token: login('comum', g('comum@exemplo.com')) }), a = await go('POCO'), b = await go('POCO'); await go('Outro');
    expect(b.json.account_id).toBe(a.json.account_id); for (const r of [a, b]) expect((await n.call('GET', '/v1/operations?since=9007199254740991', undefined, { token: r.json.token })).status).toBe(200);
    expect((await n.call('DELETE', '/v1/devices/' + a.json.device_id, undefined, { token: b.json.token })).status).toBe(200); expect((await n.call('GET', '/v1/account', undefined, { token: a.json.token })).status).toBe(401); expect((await n.call('GET', '/v1/account', undefined, { token: b.json.token })).status).toBe(200);
    const seen = Object.fromEntries((await n.sql("SELECT name,value FROM metric_days WHERE name LIKE 'device.%' OR name LIKE 'credential.%'")).map((r: any) => [r.name, r.value])); expect(seen).toEqual({ 'device.android.new': 3, 'device.android.again': 1, 'credential.unknown': 1 });
  });
  test('a conferência feita sem credencial é recusada sem 401, e nenhuma outra porta muda', async () => {
    await start(V); const probe = '/v1/operations?since=9007199254740991', r = await n.call('GET', probe); expect([r.status, r.json.items]).toEqual([403, undefined]);
    for (const [m, p] of [['GET', '/v1/operations?since=0'], ['GET', '/v1/account'], ['POST', '/v1/sync']] as const) expect((await n.call(m, p, m === 'POST' ? { since: 0 } : undefined)).status).toBe(401);
    expect((await n.call('GET', probe, undefined, { token: 'nxd_' + 'a'.repeat(43) })).status).toBe(401); expect((await n.call('GET', probe, undefined, { token: 'errada' })).status).toBe(401);
  });
  test('a conta feita por convite se junta à do Google sem perder memória nem permissões', async () => {
    await start(V); const old = await enter({ invite: SECRETS.INVITE_CODE }), headers = { origin: ORIGIN, cookie: old.headers.get('set-cookie')!.split(';')[0]! };
    await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { headers }); await n.call('POST', '/v1/sync', { since: 0, changes: [{ collection: 'note', id: 'n1', base_rev: 0, data: { text: 'chave na gaveta' } }] }, { headers });
    const fresh = await enter({ id_token: login('dona', g(MAIL)) }); const r = await n.call('POST', '/v1/account/firebase', { id_token: login('dona', g(MAIL)) }, { headers }); expect(r.json.account_id).toBe(fresh.json.account_id);
    expect((await n.call('POST', '/v1/sync', { since: 0, changes: [] }, { headers })).text).toContain('chave na gaveta'); expect((await n.call('GET', '/v1/account', undefined, { headers })).json.settings.allow_training_providers).toBe(true);
  });
});

describe('App ID buscado no próprio Firebase', () => {
  const NO_APP = { FIREBASE_PROJECT_ID: 'p1', FIREBASE_PROJECT_NUMBER: '123', FIREBASE_WEB_API_KEY: API, RECAPTCHA_SITE_KEY: SITE }, serve = (j: object | null) => { const old = n.net; n.net = (u, b, h) => (u.pathname === '/__/firebase/init.json' ? (j ? { json: j } : { status: 404 }) : old(u, b, h)); };
  test('sem a variável, lê o valor público do projeto, guarda e passa a conferir o App Check por ele', async () => {
    await start(NO_APP); serve({ projectId: 'p1', appId: APP }); expect((await n.call('GET', '/v1/config')).json).toMatchObject({ firebase: { appId: APP }, recaptcha_site_key: SITE }); n.calls = []; await n.call('GET', '/v1/config'); expect(n.calls).toEqual([]);
    await n.sql("INSERT INTO flags(key,value) VALUES('appcheck.web','on')"); expect((await enter({ invite: SECRETS.INVITE_CODE }, proof('1:123:web:def'))).status).toBe(403); expect((await enter({ invite: SECRETS.INVITE_CODE }, proof())).status).toBe(200);
  });
  test('valor de outro projeto, ou ausente, não é usado; a variável gravada vale mais', async () => {
    for (const j of [{ projectId: 'p2', appId: APP }, { projectId: 'p1', appId: '1:999:web:abc' }, { projectId: 'p1', appId: '' }, null]) { await start(NO_APP); serve(j); expect((await n.call('GET', '/v1/config')).json).toMatchObject({ firebase: { projectId: 'p1' }, recaptcha_site_key: null }); await n.stop(); }
    await start(); n.calls = []; await n.call('GET', '/v1/config'); expect(n.calls).toEqual([]);
  });
});
describe('painel com a conta Google', () => {
  const MAIL = 'dona@exemplo.com', google = { email: MAIL, email_verified: true, firebase: { sign_in_provider: 'google.com' } }, V = { FIREBASE_PROJECT_ID: 'p1', FIREBASE_WEB_API_KEY: API, ADMIN_EMAIL: MAIL, ADMIN_RECOVERY: '' };
  const go = (id_token: string, origin = ORIGIN) => n.call('POST', '/admin/v1/google', { id_token }, { headers: { origin } });
  test('só a conta autorizada entra, com e-mail verificado, pelo Google e sempre com o mesmo UID', async () => {
    await start(V); for (const o of [{ email: 'outra@exemplo.com' }, { email: undefined }, { email_verified: false }, { email_verified: 'true' }, { firebase: { sign_in_provider: 'password' } }, { firebase: undefined }]) expect((await go(login('dona', { ...google, ...o }))).status, JSON.stringify(o)).toBe(403);
    expect(await n.sql('SELECT * FROM admin_sessions')).toEqual([]); expect(await n.sql("SELECT * FROM flags WHERE key LIKE 'admin.uid.%'")).toEqual([]);
    const r = await go(login('dona', google)); expect(r.status).toBe(200); const cookie = r.headers.get('set-cookie')!; expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Strict/); const headers = { cookie: cookie.split(';')[0]!, origin: ORIGIN };
    expect((await n.call('GET', '/admin/v1/overview', undefined, { headers })).status).toBe(200); expect((await n.call('POST', '/admin/v1/flags', { key: 'ask.enabled', value: 'on' }, { headers })).status).toBe(200);
    expect((await go(login('outro-uid', google))).status).toBe(403); expect((await go(login('dona', { ...google, email: 'DONA@exemplo.com' }))).status).toBe(200);
  });
  test('token falso, antigo, de outro projeto ou de outra origem não entra', async () => {
    await start(V); const [h, c] = login('dona', google).split('.'); expect((await go(`${h}.${c}.AAAA`)).status).toBe(401); expect((await go(login('dona', { ...google, auth_time: now - 900 }))).status).toBe(401); expect((await go(login('dona', { ...google, aud: 'p2' }))).status).toBe(401); expect((await go(login('dona', google), 'https://outro.invalid')).status).toBe(403);
  });
  test('sem ADMIN_EMAIL nenhuma conta ganha acesso ao painel, e a recuperação fica fechada', async () => {
    await start({ ...V, ADMIN_EMAIL: '' }); expect((await go(login('dona', google))).status).toBe(403); await expect(n.admin()).rejects.toThrow('Entre com a conta Google autorizada'); expect((await n.call('GET', '/v1/config')).json).toEqual({ firebase: { apiKey: API, authDomain: 'p1.firebaseapp.com', projectId: 'p1' }, recaptcha_site_key: null });
  });
  test('quem tem conta comum na central não ganha o painel', async () => { await start(V); const { token } = await n.device(); expect((await n.call('GET', '/admin/v1/overview', undefined, { token })).status).toBe(401); });
});
