import { afterEach, describe, expect, test } from 'vitest';
import { Nexus, chat, empty } from './harness.ts';
let n: Nexus; afterEach(() => n?.stop());
const get = async (h: Record<string, string>, path = '/admin/v1/live') => (await n.call('GET', path, undefined, { headers: h })).json;
const until = async (ok: () => Promise<boolean>) => { for (let i = 0; i < 60; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('não chegou'); };
const node = (o: any, id: string) => o.nodes.find((x: any) => x.id === id);

describe('painel ao vivo', () => {
  test('sem pedido nenhum, nada se move e o que não foi medido não vira número', async () => {
    n = await Nexus.start(); const o = await get(await n.admin());
    expect(o).toMatchObject({ traces: [], seq: 0, alerts: [], totals: { asks_today: 0, running: 0, p95_ms: null, tokens_saved_estimate: null } });
    expect(node(o, 'p-anthropic')).toMatchObject({ state: 'disconnected', used: null }); expect(node(o, 'p-groq')).toMatchObject({ state: 'disconnected', detail: 'Sem chave configurada' });
  });
  test('o trajeto é o que aconteceu: falha de um provedor, resposta do outro, e nenhum conteúdo', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a', OPENROUTER_API_KEY: 'b' }); const h = await n.admin(), { token, account_id } = await n.device(); await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token });
    n.net = (u) => (u.hostname === 'api.groq.com' ? { status: 429 } : u.hostname === 'openrouter.ai' ? chat('Ondas secretas.') : empty); await n.ask(token, 'escreve um poema sobre o segredo do mar');
    await until(async () => (await get(h)).traces.length === 1); const o = await get(h), [t] = o.traces;
    expect(t.hops.map((x: any) => [x.node, x.state])).toEqual([['user', 'done'], ['nexus', 'done'], ['p-groq', 'failed'], ['p-openrouter', 'done'], ['user', 'done']]); expect(t).toMatchObject({ state: 'done', route: 'model' }); expect(t.id).toMatch(/^t_/);
    expect(node(o, 'p-groq')).toMatchObject({ state: 'limit', fail: 1 }); expect(node(o, 'p-openrouter')).toMatchObject({ state: 'available', ok: 1 }); expect(o.totals.active_accounts_5m).toBe(1);
    const raw = JSON.stringify([await n.sql('SELECT * FROM traces'), o]); for (const x of ['segredo', 'secretas', account_id]) expect(raw).not.toContain(x);
    expect((await get(h, '/admin/v1/live?after=' + o.seq)).traces).toEqual([]); await n.ask(token, 'quanto é 2+2'); await until(async () => (await get(h, '/admin/v1/live?after=' + o.seq)).traces.length === 1);
    const d = await get(h, '/admin/v1/live/p-groq'); expect(d.days).toMatchObject([{ fail: 1 }]); expect(d.recent).toHaveLength(1); expect((await n.call('GET', '/admin/v1/live/nada', undefined, { headers: h })).status).toBe(404);
  });
  test('com o painel aberto, o pedido aparece em andamento antes de terminar', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const h = await n.admin(), { token } = await n.device(); await get(h); n.net = () => ({ ...chat('Mar.'), delay: 1500 });
    const asking = n.ask(token, 'escreve um poema sobre o mar'); await until(async () => (await get(h)).totals.running === 1); const o = await get(h); expect(node(o, 'p-groq')).toMatchObject({ state: 'processing', running: 1 });
    await asking; await until(async () => (await get(h)).totals.running === 0); const end = (await get(h)).traces; expect(end).toHaveLength(1); expect(end[0].id).toBe(o.traces[0].id); expect(end[0].seq).toBeGreaterThan(o.traces[0].seq);
  });
  test('sem ninguém olhando, cada pedido grava o trajeto uma vez só', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(); n.net = () => chat('Mar.'); await n.ask(token, 'escreve um poema sobre o mar');
    await until(async () => (await n.sql('SELECT seq FROM traces')).length === 1); expect(await n.sql('SELECT seq,state FROM traces')).toEqual([{ seq: 1, state: 'done' }]);
  });
  test('avisa antes de a cota acabar e marca quando acabou', async () => {
    n = await Nexus.start(); const h = await n.admin(), day = Math.floor(Date.now() / 86_400_000); await n.sql('INSERT INTO quota(bucket,win,used,expires_at) VALUES(?,?,?,?)', 'global', day, 4100, 9_999_999_999);
    let o = await get(h); expect(o.alerts).toMatchObject([{ node: 'nexus', level: 'warn', used: 4100, limit: 4500 }]); await n.sql("UPDATE quota SET used=4500 WHERE bucket='global'"); o = await get(h); expect(o.alerts[0].level).toBe('critical'); expect(node(o, 'nexus').state).toBe('limit');
  });
  test('as gravações do banco são medidas, não estimadas', async () => {
    n = await Nexus.start(); const h = await n.admin(), { token } = await n.device(); for (let i = 0; i < 3; i++) await n.ask(token, `quanto é ${i}+2`); await until(async () => node(await get(h), 'd1').used > 5);
  });
  test('conta bloqueada perde o acesso na hora, volta ao desbloquear, e desconectar apaga os aparelhos', async () => {
    n = await Nexus.start(); const a = await n.device(), b = await n.device(), h = await n.admin(), act = (action: string) => n.call('POST', '/admin/v1/accounts/' + a.account_id, { action }, { headers: h });
    const list = (await n.call('GET', '/admin/v1/accounts', undefined, { headers: h })).json; expect(list.items).toHaveLength(2); expect(Object.keys(list.items[0]).sort()).toEqual(['apps', 'blocked', 'created_at', 'devices', 'google', 'id', 'last_seen_day']);
    expect((await act('block')).status).toBe(200); expect((await n.ask(a.token, 'quanto é 2+2')).status).toBe(403); expect((await n.ask(b.token, 'quanto é 2+2')).status).toBe(200);
    await act('unblock'); expect((await n.ask(a.token, 'quanto é 2+2')).status).toBe(200); await act('revoke'); expect((await n.ask(a.token, 'quanto é 2+2')).status).toBe(401);
    expect((await n.call('GET', '/admin/v1/audit', undefined, { headers: h })).text).toContain('bloquear conta'); expect((await act('apagar')).status).toBe(400);
    await n.sql('UPDATE admin_sessions SET confirmed_until=0'); expect((await act('block')).status).toBeGreaterThanOrEqual(400);
  });
  test('encerrar os acessos também cancela o código de vínculo que estava aberto', async () => {
    n = await Nexus.start(); const a = await n.device(), h = await n.admin(), link = (await n.call('POST', '/v1/devices/link', undefined, { token: a.token })).json; expect((await n.sql('SELECT 1 FROM link_codes')).length).toBe(1); expect(link).toBeTruthy();
    await n.call('POST', '/admin/v1/accounts/' + a.account_id, { action: 'revoke' }, { headers: h }); expect((await n.sql('SELECT 1 FROM link_codes')).length).toBe(0);
  });
  test('conta suspensa ainda leva e apaga os próprios dados', async () => {
    n = await Nexus.start(); const a = await n.device(), h = await n.admin(); await n.call('POST', '/admin/v1/accounts/' + a.account_id, { action: 'block' }, { headers: h });
    expect((await n.call('GET', '/v1/account/export', undefined, { token: a.token })).status).toBe(200); expect((await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token: a.token })).status).toBe(403); expect((await n.call('DELETE', '/v1/account', undefined, { token: a.token })).status).toBe(200);
  });
  test('ninguém de fora vê o painel', async () => { n = await Nexus.start(); const { token } = await n.device(); for (const p of ['/admin/v1/live', '/admin/v1/live/nexus', '/admin/v1/accounts']) expect((await n.call('GET', p, undefined, { token })).status).toBeGreaterThanOrEqual(401); });
  test('o estado da central vem dos contadores: papéis que agiram, contas ativas, banco e filas; pago aparece bloqueado', async () => {
    n = await Nexus.start(); const h = await n.admin(), a = await n.device(), b = await n.device({ platform: 'web' }); await n.ask(a.token, 'liga a lanterna'); await n.ask(b.token, 'quanto é 2+2'); let o: any;
    await until(async () => { o = await get(h); return o.system.roles.find((r: any) => r.id === 'intent').today === 2; }); expect(o.totals).toMatchObject({ active_accounts_5m: 2, active_accounts_today: 2, active_devices_today: 2, first_p50_ms: null });
    expect(o.system.roles.find((r: any) => r.id === 'router')).toMatchObject({ state: 'off', today: 0 }); expect(o.system.roles.every((r: any) => r.working === 0)).toBe(true); expect(o.system.platforms.map((p: any) => p.platform).sort()).toEqual(['android', 'web']);
    expect(o.system.database.written).toBeGreaterThan(0); expect(o.system.database.read).toBeGreaterThan(0); expect(o.system.queues).toMatchObject({ reviews: 0, uploads: 0, builds: 0 }); expect(o.system.versions).toEqual([]); expect(node(o, 'p-anthropic')).toMatchObject({ state: 'disconnected', detail: 'Bloqueado: pago' }); expect(JSON.stringify(o.system)).not.toMatch(new RegExp(`${a.account_id}|${a.device_id}|lanterna`));
  });
});
