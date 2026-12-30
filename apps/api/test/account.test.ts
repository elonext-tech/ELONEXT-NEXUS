import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { Nexus, ORIGIN, SECRETS, empty, totp, wiki } from './harness.ts';
let n: Nexus; beforeAll(async () => { n = await Nexus.start({ FIREBASE_PROJECT_ID: 'projeto-teste' }); n.net = () => empty; }); afterAll(() => n.stop());
const note = (id: string, text: string, base_rev = 0, collection = 'note') => ({ collection, id, base_rev, data: { text } });

describe('acesso', () => {
  test('sem credencial, credencial falsa, convite errado', async () => {
    expect((await n.ask('', 'oi')).status).toBe(401); expect((await n.ask('nxd_falso', 'oi')).status).toBe(401);
    const r = await n.call('POST', '/v1/devices/register', { platform: 'web', invite: 'errado' }); expect(r.status).toBe(403); expect(r.json).toMatchObject({ code: 'forbidden', status: 403 }); expect(r.headers.get('content-type')).toContain('problem+json');
  });
  test('o banco guarda só o resumo da credencial', async () => {
    const d = await n.device(); expect(JSON.stringify(await n.sql('SELECT * FROM devices'))).not.toContain(d.token);
  });
  test('navegador recebe cookie HttpOnly e nunca a credencial; outro site não consegue usar', async () => {
    const r = await n.call('POST', '/v1/devices/register', { platform: 'web', invite: SECRETS.INVITE_CODE, cookie: true }, { headers: { origin: ORIGIN } });
    const c = r.headers.get('set-cookie')!; expect(c).toMatch(/HttpOnly/); expect(c).toMatch(/Secure/); expect(c).toMatch(/SameSite=Strict/); expect(r.json.token).toBeUndefined();
    const cookie = c.split(';')[0]!;
    expect((await n.call('POST', '/v1/ask', { question: 'oi' }, { headers: { cookie, origin: ORIGIN } })).status).toBe(200);
    expect((await n.call('POST', '/v1/ask', { question: 'oi' }, { headers: { cookie, origin: 'https://mau.exemplo' } })).status).toBe(403);
    expect((await n.call('POST', '/v1/ask', { question: 'oi' }, { headers: { cookie } })).status).toBe(403);
  });
  test('CORS só para o aplicativo de computador', async () => {
    const pre = (o: string) => n.call('OPTIONS', '/v1/ask', undefined, { headers: { origin: o, 'access-control-request-method': 'POST' } });
    expect((await pre('tauri://localhost')).headers.get('access-control-allow-origin')).toBe('tauri://localhost');
    expect((await pre('https://mau.exemplo')).headers.get('access-control-allow-origin')).toBeNull();
  });
  test('entrada inválida: JSON quebrado, campo a mais, método errado, corpo enorme, rota inexistente', async () => {
    const { token } = await n.device();
    expect((await n.call('POST', '/v1/ask', '{quebrado', { token })).status).toBe(400);
    expect((await n.ask(token, 'oi', { admin: true })).status).toBe(400);
    expect((await n.call('GET', '/v1/ask', undefined, { token })).status).toBe(405);
    expect((await n.call('POST', '/v1/search', { query: 'x'.repeat(9_000) }, { token })).status).toBe(413);
    expect((await n.call('GET', '/v1/nada', undefined, { token })).status).toBe(404);
  });
  test('PATCH pelo cabeçalho, para clientes Java; nenhum outro método pode ser trocado', async () => {
    const { token } = await n.device(), as = (m: string) => n.call('POST', '/v1/account', { share_default: true }, { token, headers: { 'x-http-method-override': m } });
    expect((await as('PATCH')).json.settings).toEqual({ share_default: true }); expect((await as('DELETE')).status).toBe(405);
    expect((await n.call('GET', '/v1/account', undefined, { token })).json.settings).toEqual({ share_default: true });
  });
  test('limite por minuto', async () => {
    const { token } = await n.device(); const s: number[] = []; for (let i = 0; i < 25; i++) s.push((await n.ask(token, 'oi')).status);
    expect(s.filter((x) => x === 200).length).toBeGreaterThanOrEqual(20); expect(s.at(-1)).toBe(429);
  });
  test('tentativas de convite são limitadas por endereço', async () => {
    const h = { 'cf-connecting-ip': '203.0.113.9' }; let last = 0;
    for (let i = 0; i < 12; i++) last = (await n.call('POST', '/v1/devices/register', { platform: 'web', invite: 'x' + i }, { headers: h })).status;
    expect(last).toBe(429);
  });
});

describe('memória pessoal', () => {
  test('com a memória cheia ainda dá para editar e apagar; só o que faz crescer é recusado', async () => {
    const d = await n.device(), send = (...changes: unknown[]) => n.call('POST', '/v1/sync', { since: 0, limit: 1, changes }, { token: d.token });
    expect((await send(note('a', 'um'), note('b', 'dois'))).status).toBe(200);
    const [{ account_id: id }] = await n.sql("SELECT account_id FROM sync_items WHERE id='a' ORDER BY updated_at DESC, rowid DESC LIMIT 1") as [{ account_id: string }];
    const fill = (from: number, to: number, gone: number) => n.sql(`WITH RECURSIVE c(i) AS (SELECT ${from} UNION ALL SELECT i+1 FROM c WHERE i<${to}) INSERT INTO sync_items(account_id,collection,id,data,rev,deleted,updated_at) SELECT ?,'note','x'||i,NULL,0,${gone},0 FROM c`, id);
    await fill(1, 4998, 0);
    expect((await send(note('c', 'não cabe'))).json.code).toBe('quota_exhausted');
    // Apagar com a revisão errada vira conflito e não apaga: não pode abrir vaga para outro item.
    expect((await send({ collection: 'note', id: 'x2', base_rev: 99, deleted: true }, note('c', 'fura o teto'))).json.code).toBe('quota_exhausted');
    const stale = await send(note('x2', 'edição atrasada', 99)); expect(stale.status).toBe(200); expect(stale.json.conflicts).toHaveLength(1);
    const edit = await send(note('a', 'editado', 1)); expect(edit.status).toBe(200); expect(edit.json.conflicts).toEqual([]);
    expect((await send({ collection: 'note', id: 'b', base_rev: 2, deleted: true })).status).toBe(200);
    expect((await send(note('c', 'agora cabe'))).status).toBe(200); expect((await send(note('d', 'cheia de novo'))).json.code).toBe('quota_exhausted');
    await fill(5000, 19998, 1); await n.sql("DELETE FROM sync_items WHERE account_id=? AND id='x1'", id); await n.sql("INSERT INTO sync_items SELECT account_id,collection,'y1',data,rev,1,updated_at FROM sync_items WHERE account_id=? AND id='x5000'", id);
    expect((await send(note('e', 'os apagados também têm teto'))).json.code).toBe('quota_exhausted'); expect((await send({ collection: 'note', id: 'c', base_rev: 5, deleted: true })).status).toBe(200);
  });
  test('sincroniza entre dois aparelhos da mesma conta', async () => {
    const a = await n.device(); const code = (await n.call('POST', '/v1/devices/link', undefined, { token: a.token })).json.code;
    const b = (await n.call('POST', '/v1/devices/register', { platform: 'windows', link_code: code })).json; expect(b.account_id).toBe(a.account_id);
    expect((await n.call('POST', '/v1/devices/register', { platform: 'windows', link_code: code })).status).toBe(403);     // uso único
    await n.call('POST', '/v1/sync', { since: 0, changes: [note('n1', 'comprar leite')] }, { token: a.token });
    const got = (await n.call('POST', '/v1/sync', { since: 0 }, { token: b.token })).json; expect(got.items).toMatchObject([{ id: 'n1', data: { text: 'comprar leite' } }]);
    // edição concorrente: a segunda, sobre versão velha, vira conflito com a cópia do servidor
    const rev = got.items[0].rev;
    expect((await n.call('POST', '/v1/sync', { since: rev, changes: [note('n1', 'comprar pão', rev)] }, { token: a.token })).json.conflicts).toEqual([]);
    expect((await n.call('POST', '/v1/sync', { since: rev, changes: [note('n1', 'comprar café', rev)] }, { token: b.token })).json.conflicts).toMatchObject([{ id: 'n1', data: { text: 'comprar pão' } }]);
  });
  test('uma conta nunca vê a outra', async () => {
    const a = await n.device(), b = await n.device(); await n.call('POST', '/v1/sync', { since: 0, changes: [note('s', 'segredo da conta A')] }, { token: a.token });
    for (const r of [await n.call('POST', '/v1/sync', { since: 0 }, { token: b.token }), await n.call('GET', '/v1/account/export', undefined, { token: b.token }), await n.ask(b.token, 'qual é o segredo da minha conta')]) expect(r.text).not.toContain('segredo da conta A');
    expect((await n.call('DELETE', '/v1/devices/' + a.device_id, undefined, { token: b.token })).status).toBe(404);
    expect((await n.call('POST', '/v1/sync', { since: 0 }, { token: a.token })).json.items).toHaveLength(1);
  });
  test('conversa só com consentimento; senha nunca', async () => {
    const { token } = await n.device();
    expect((await n.call('POST', '/v1/sync', { since: 0, changes: [note('c', 'olá', 0, 'conversation'), note('p', 'minha senha é azul123')] }, { token })).json.rejected).toHaveLength(2);
    await n.call('PATCH', '/v1/account', { sync_conversations: true }, { token });
    expect((await n.call('POST', '/v1/sync', { since: 0, changes: [note('c', 'olá', 0, 'conversation')] }, { token })).json.rejected).toEqual([]);
  });
  test('pergunta pessoal usa só as notas da própria conta e não entra no coletivo', async () => {
    const { token } = await n.device(); await n.call('POST', '/v1/sync', { since: 0, changes: [note('m', 'o nome da minha mãe é Lúcia')] }, { token });
    const r = (await n.ask(token, 'qual o nome da minha mãe?', { share: true })).json; expect(r.text).toContain('Lúcia'); expect(r.learned).toBe(false);
    expect(JSON.stringify([await n.sql('SELECT * FROM answers'), await n.sql('SELECT * FROM knowledge')])).not.toContain('Lúcia');
  });
  test('exportar e apagar tudo', async () => {
    const d = await n.device(); await n.call('POST', '/v1/sync', { since: 0, changes: [note('x', 'adeus')] }, { token: d.token });
    expect((await n.call('GET', '/v1/account/export', undefined, { token: d.token })).text).toContain('adeus');
    expect((await n.call('DELETE', '/v1/account', undefined, { token: d.token })).status).toBe(200);
    expect((await n.call('POST', '/v1/sync', { since: 0 }, { token: d.token })).status).toBe(401);
    expect(await n.sql('SELECT * FROM sync_items WHERE account_id=?', d.account_id)).toEqual([]);
  });
  test('repetir com a mesma chave não duplica; corpo diferente é conflito', async () => {
    const { token } = await n.device(), h = { 'idempotency-key': 'k1' }, body = { since: 0, changes: [note('i', 'um')] };
    const a = await n.call('POST', '/v1/sync', body, { token, headers: h }), b = await n.call('POST', '/v1/sync', body, { token, headers: h });
    expect(b.json).toEqual(a.json); expect(b.headers.get('idempotent-replay')).toBe('true');
    expect((await n.call('POST', '/v1/sync', { since: 0 }, { token, headers: h })).status).toBe(409);
  });
});

describe('Firebase', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwt = (claims: object, key = privateKey) => { const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'); const m = `${b({ alg: 'RS256', kid: 'k1' })}.${b(claims)}`; return `${m}.${sign('RSA-SHA256', Buffer.from(m), key).toString('base64url')}`; };
  const now = Math.floor(Date.now() / 1000), good = { iss: 'https://securetoken.google.com/projeto-teste', aud: 'projeto-teste', sub: 'uid-1', iat: now - 5, exp: now + 3000, auth_time: now - 5 };
  test('login vincula dois aparelhos à mesma conta; token adulterado ou de outro projeto é recusado', async () => {
    n.net = (u) => (u.hostname === 'www.googleapis.com' ? { json: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] } } : empty);
    const a = await n.device(), b = await n.device(), link = (token: string, id_token: string) => n.call('POST', '/v1/account/firebase', { id_token }, { token });
    expect((await link(a.token, jwt({ ...good, aud: 'outro' }))).status).toBe(403); expect((await link(a.token, jwt({ ...good, exp: now - 10 }))).status).toBe(403);
    expect((await link(a.token, jwt(good, generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey))).status).toBe(403);
    await n.call('POST', '/v1/sync', { since: 0, changes: [note('b1', 'nota do aparelho B')] }, { token: b.token });
    expect((await link(a.token, jwt(good))).status).toBe(200); expect((await link(b.token, jwt(good))).json.account_id).toBe(a.account_id);
    expect((await n.call('POST', '/v1/sync', { since: 0 }, { token: a.token })).text).toContain('nota do aparelho B');
    n.net = () => empty;
  });
});

describe('painel', () => {
  test('exige segredo e TOTP, não aceita o mesmo código duas vezes, bloqueia tentativas', async () => {
    const login = (token: string, code: string, ip = '198.51.100.1') => n.call('POST', '/admin/v1/login', { token, totp: code }, { headers: { origin: ORIGIN, 'cf-connecting-ip': ip } });
    expect((await n.call('GET', '/admin/v1/overview')).status).toBe(401);
    expect((await n.call('GET', '/admin/v1/overview', undefined, { token: (await n.device()).token })).status).toBe(401);
    const code = totp(SECRETS.ADMIN_TOTP_SECRET);
    expect((await login('errado', code)).status).toBe(401); expect((await login(SECRETS.ADMIN_TOKEN, code)).status).toBe(200); expect((await login(SECRETS.ADMIN_TOKEN, code)).status).toBe(401);
    let last = 0; for (let i = 0; i < 7; i++) last = (await login('errado', '000000', '198.51.100.2')).status; expect(last).toBe(429);
  });
  test('indicadores, correção, auditoria, exportar e restaurar', async () => {
    await n.sql("DELETE FROM quota WHERE bucket LIKE 'totp%'"); const h = await n.admin(), { token } = await n.device();
    n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? wiki('Kalimba', 'A kalimba é um instrumento musical africano de teclas de metal.') : empty);
    await n.ask(token, 'o que é kalimba?');
    const id = (await n.sql("SELECT id FROM knowledge WHERE title='Kalimba'"))[0].id;
    expect((await n.call('POST', `/admin/v1/knowledge/${id}`, { action: 'edit', body: 'A kalimba é um instrumento musical africano de lâminas de metal.', reason: 'termo certo' }, { headers: h })).status).toBe(200);
    expect((await n.ask(token, 'o que é kalimba?')).json.text).toContain('lâminas');          // o cache antigo foi invalidado
    expect((await n.call('POST', `/admin/v1/knowledge/${id}`, { action: 'reject' }, { headers: { cookie: h.cookie!, origin: 'https://mau.exemplo' } })).status).toBe(403);
    const o = (await n.call('GET', '/admin/v1/overview', undefined, { headers: h })).json;
    expect(o.knowledge.active).toBeGreaterThan(0); expect(o.latency.p95).toBeGreaterThanOrEqual(o.latency.p50); expect(o.agents.length).toBe(40); expect(o.active_devices).toBeGreaterThan(0);
    expect((await n.call('GET', '/admin/v1/audit', undefined, { headers: h })).text).toContain('termo certo');
    const ex = await n.call('GET', '/admin/v1/export', undefined, { headers: h }), before = await n.sql('SELECT title, body, status FROM knowledge ORDER BY title');
    await n.sql('DELETE FROM knowledge');
    const body = { ndjson: ex.text, sha256: ex.headers.get('x-sha256')! };
    expect((await n.call('POST', '/admin/v1/restore', { ...body, sha256: '0'.repeat(64) }, { headers: h })).status).toBe(400);
    expect((await n.call('POST', '/admin/v1/restore', body, { headers: h })).status).toBe(200); expect((await n.call('POST', '/admin/v1/restore', body, { headers: h })).json.restored).toBe(0);
    expect(await n.sql('SELECT title, body, status FROM knowledge ORDER BY title')).toEqual(before);
    expect((await n.ask(token, 'o que é kalimba?', { mode: 'stored_only' })).json.text).toContain('lâminas');
    expect((await n.call('POST', '/admin/v1/maintenance', undefined, { headers: h })).status).toBe(200);
  });
  test('conhecimento manual exige licença conhecida', async () => {
    await n.sql("DELETE FROM quota WHERE bucket LIKE 'totp%'"); const h = await n.admin();
    const add = (license: string) => n.call('POST', '/admin/v1/knowledge', { items: [{ title: 'Manual X', body: 'O manual X explica o produto X.', source: 'Proprietário', license }] }, { headers: h });
    expect((await add('Todos os direitos reservados')).json.rejected).toHaveLength(1); expect((await add('Autorizado pelo proprietário')).json.added).toBe(1);
  });
});

describe('carga e estado', () => {
  test('50 perguntas simultâneas de 10 contas, mesma dúvida nova: uma só pesquisa', async () => {
    const tokens = await Promise.all([...Array(10)].map(async () => (await n.device()).token)); n.calls = [];
    n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? { ...wiki('Quaternião', 'Quaternião é uma extensão dos números complexos.'), delay: 150 } : empty);
    const r = await Promise.all([...Array(50)].map((_, i) => n.ask(tokens[i % 10]!, 'o que é quaternião?')));
    expect(r.every((x) => x.status === 200 && x.json.text.includes('complexos'))).toBe(true);
    expect(n.calls.filter((c) => c === 'pt.wikipedia.org').length).toBeLessThanOrEqual(2);
  });
  test('saúde, versão, capacidades honestas', async () => {
    expect((await n.call('GET', '/v1/health')).json).toMatchObject({ status: 'ok', database: 'ok' });
    const c = (await n.call('GET', '/v1/capabilities')).json; expect(c.agents).toHaveLength(40); expect(c.agents.some((a: any) => a.status === 'partial' && a.note)).toBe(true);
    expect((await n.call('GET', '/v1/version')).json.contract).toBe('1.0.0');
  });
});
