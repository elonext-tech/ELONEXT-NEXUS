import { afterEach, describe, expect, test } from 'vitest';
import { Nexus, chat, empty } from './harness.ts';
let n: Nexus, h: Record<string, string>; const start = async (vars: Record<string, string> = {}) => { n = await Nexus.start(vars); n.net = () => empty; h = await n.admin(); }; afterEach(() => n?.stop());
const get = async (path: string) => (await n.call('GET', '/admin/v1/' + path, undefined, { headers: h })).json, MIN = 60_000, DAY = 86_400_000;
/** Um pedido guardado como a central guarda: o último passo é a hora em que a resposta saiu. */
const put = (seq: number, ago: number, o: { ms?: number; state?: string; route?: string | null; platform?: string; who?: string; node?: string; ok?: boolean } = {}) => { const at = Date.now() - ago, ms = o.ms ?? 100, state = o.state ?? 'done', hops = [{ node: 'user', at: 0, ms: 0, state: 'done' }, ...(o.node ? [{ node: o.node, at: 10, ms: ms - 20, state: o.ok === false ? 'failed' : 'done' }] : []), ...(state === 'done' ? [{ node: 'user', at: ms, ms: 0, state: 'done' }] : [])];
  return n.sql('INSERT INTO traces(seq,id,at,ended,platform,route,state,hops,who) VALUES(?,?,?,?,?,?,?,?,?)', seq, 't_' + seq, at, state === 'running' ? null : at + ms + 900, o.platform ?? 'android', o.route === undefined ? 'model' : o.route, state, JSON.stringify(hops), o.who ?? 'a'); };
const count = (day: number, body: object) => n.sql('INSERT OR REPLACE INTO measures(day,body) VALUES(?,?)', day, JSON.stringify(body)), today = () => Math.floor(Date.now() / DAY);

describe('números por período', () => {
  test('sem pedido nenhum, tempo e contas voltam nulos, não zero', async () => {
    await start(); for (const s of ['15m', '1h', '24h', '7d']) expect(await get('window?span=' + s), s).toMatchObject({ window: s, asks: 0, latency: { n: 0, p50_ms: null, p95_ms: null }, providers: [], covered_from: null }); expect((await n.call('GET', '/admin/v1/window?span=30d', undefined, { headers: h })).status).toBe(400);
  });
  test('cada janela conta só o que cai nela, com tempo exato e sem o que é gravado depois', async () => {
    await start(); await put(1, 30 * 60 * MIN); await put(2, 5 * 60 * MIN, { ms: 5000 }); await put(3, 40 * MIN, { ms: 300, platform: 'web', route: 'cache' }); await put(4, 9 * MIN, { ms: 100 }); await put(5, 8 * MIN, { ms: 200 }); await put(6, 7 * MIN, { state: 'failed', route: null }); await put(7, 6 * MIN, { route: 'voice' }); await put(8, 1000, { state: 'running', route: null }); await put(9, 5 * MIN, { state: 'running', route: null });
    expect(await get('window?span=15m')).toMatchObject({ source: 'requests', exact: true, asks: 5, answered: 2, failed: 2, running: 1, reused: 0, voice: { n: 1, failed: 0 }, latency: { n: 2, p50_ms: 100, p95_ms: 200 }, first: null });   // parado há cinco minutos é perda, não trabalho
    expect(await get('window?span=1h')).toMatchObject({ asks: 6, answered: 3, reused: 1, latency: { n: 3, p50_ms: 200, p95_ms: 300 }, platforms: [{ platform: 'android', asks: 5 }, { platform: 'web', asks: 1 }] });
    expect(await get('window?span=24h')).toMatchObject({ asks: 7, answered: 4, latency: { n: 4, p95_ms: 5000 }, covered_from: null, accounts: null });
  });
  test('registro mais novo que o começo da janela é avisado', async () => { await start(); await put(1, 20 * MIN); const v = await get('window?span=1h'); expect(v.covered_from).toBeGreaterThan(v.from); expect((await get('window?span=15m'))).toMatchObject({ asks: 0, covered_from: null }); });
  test('lê além da primeira página e para quando a janela acaba', async () => {
    await start(); const at = Date.now(), rows = [...Array(2600)].map((_, i) => ({ s: i + 1, a: at - (2600 - i) * 1000 - 1 }));
    await n.sql(`INSERT INTO traces(seq,id,at,ended,platform,route,state,hops,who) SELECT json_extract(value,'$.s'),'t',json_extract(value,'$.a'),json_extract(value,'$.a')+5,'web','local','done','[{"node":"user","at":0,"ms":0,"state":"done"},{"node":"user","at":4,"ms":0,"state":"done"}]','a' FROM json_each(?)`, JSON.stringify(rows));
    const v = await get('window?span=1h'); expect(v).toMatchObject({ asks: 2600, truncated: false }); const s = await get('window?span=15m'); expect(s.asks).toBeGreaterThan(880); expect(s.asks).toBeLessThanOrEqual(900);
  });
  test('sete dias vêm dos totais diários e dizem quantos dias têm registro', async () => {
    await start(); const { account_id } = await n.device(); const d = today(); await count(d - 8, { 'route.model': 50 }); await count(d - 3, { 'route.model': 3, 'route.cache': 1, 'ms.500': 3, 'ms.2000': 1, 'provider.groq.ok': 2, 'provider.groq.fail': 1, 'provider.groq.ms.500': 2, 'error.internal': 1, 'now.groq.3.ok': 9 }); await count(d - 1, { 'route.local': 1, 'ms.25': 1 });
    const v = await get('window?span=7d'); expect(v).toMatchObject({ source: 'days', exact: false, asks: 5, failed: null, errors: 1, reused: 1, accounts: 1, latency: { n: 5, p50_ms: 500, p95_ms: 2000 } }); expect(v.providers).toEqual([{ id: 'groq', label: 'Groq', ok: 2, fail: 1, n: 2, p50_ms: 500, p95_ms: 500 }]); expect(v.days_recorded).toBeGreaterThanOrEqual(2); expect(v.days_recorded).toBeLessThanOrEqual(3); expect(account_id).toBeTruthy();
  });
  test('nada do período identifica alguém nem traz conteúdo', async () => { await start(); const { token, account_id } = await n.device(); await n.ask(token, 'quanto é 987654 + 1?'); for (const s of ['15m', '7d']) expect(JSON.stringify(await get('window?span=' + s))).not.toMatch(new RegExp(`${account_id}|987654|"who"`)); });
});

describe('estado de cada provedor', () => {
  const state = async (id: string) => (await get('overview')).providers.find((p: any) => p.id === id), map = async (id: string) => (await get('live')).nodes.find((x: any) => x.id === 'p-' + id);
  test('chave não é prova: sem chamada, fica sem evidência; os outros motivos são distintos', async () => {
    await start({ GROQ_API_KEY: 'valor-secreto-a', GEMINI_API_KEY: 'valor-secreto-b' }); expect([(await state('groq')).state, (await state('openrouter')).state, (await state('gemini')).state, (await state('anthropic')).state]).toEqual(['unknown', 'no_credential', 'unknown', 'blocked']); expect((await map('groq')).state).toBe('unknown');
    const d = today(); await count(d, { 'provider.groq.ok': 9, 'provider.groq.fail': 1 }); expect((await state('groq')).state).toBe('available'); expect((await map('groq')).state).toBe('available');
    await count(d, { 'provider.groq.ok': 6, 'provider.groq.fail': 4 }); expect(await state('groq')).toMatchObject({ state: 'degraded', detail: '4 de 10 chamadas falharam hoje' }); expect((await map('groq')).state).toBe('degraded');
    await count(d, { 'provider.groq.fail': 2 }); expect((await state('groq')).state).toBe('failed'); expect((await map('groq')).state).toBe('unavailable');
    const slot = Math.floor(Date.now() % DAY / 1_800_000); await count(d, { 'provider.groq.ok': 5, 'provider.groq.fail': 50, [`now.groq.${slot}.ok`]: 5 }); expect((await state('groq')).state).toBe('available');   // voltou: a última hora vale mais que o dia
    await n.sql("INSERT INTO quota(bucket,win,used,expires_at) VALUES('provider:groq',?,270,?)", d, (d + 2) * 86_400); expect(await state('groq')).toMatchObject({ state: 'limit', used: 270, limit: 270 });
    await n.sql("INSERT INTO breakers(provider,failures,open_until,last_error) VALUES('groq',2,?,'HTTP 401')", Math.floor(Date.now() / 1000) + 3600); expect((await state('groq')).state).toBe('failed');
    expect((await n.call('GET', '/admin/v1/overview', undefined, { headers: h })).text).not.toContain('valor-secreto');
  });
  test('Gemini: chave guardada, ligar, testar e a primeira chamada de uma pessoa aparecem em ordem', async () => {
    await start({ GEMINI_API_KEY: 'g', NEXUS_ENV: 'homologacao' }); let said = 'Vermelho'; n.net = (u) => (u.hostname === 'generativelanguage.googleapis.com' ? u.pathname.endsWith('/models') ? { json: { data: [{ id: 'models/gemini-3.5-flash-lite' }] } } : chat(said) : empty); const test = () => n.call('POST', '/admin/v1/diagnostics/gemini', undefined, { headers: h });
    expect((await state('gemini')).state).toBe('unknown'); await n.call('POST', '/admin/v1/flags', { key: 'provider.gemini.enabled', value: 'off' }, { headers: h });
    expect((await test()).status).toBe(200); expect(await state('gemini')).toMatchObject({ state: 'disabled', enabled: false, last_check: { connected: true, tested: false }, last_call: null, consents: 0 });   // a chave é aceita, mas nada foi gerado
    expect((await n.call('POST', '/admin/v1/flags', { key: 'provider.gemini.enabled', value: 'on' }, { headers: h })).status).toBe(200); expect((await state('gemini')).state).toBe('unknown');
    await test(); expect(await state('gemini')).toMatchObject({ state: 'available', last_check: { tested: true, right: true, simulated: false }, last_call: null, used: 1, limit: 400 });
    const { token } = await n.device(); await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token }); said = 'Ondas vão e voltam.'; expect((await n.ask(token, 'escreve um poema sobre o mar')).json.route).toBe('model'); let g: any; for (let i = 0; i < 40 && !g?.last_call; i++) { await new Promise((r) => setTimeout(r, 50)); g = await state('gemini'); }
    expect(g).toMatchObject({ state: 'available', consents: 1, last_call: { ok: true } });
  });
});

describe('contas', () => {
  const list = async (q = '') => (await get('accounts' + q)).items as any[];
  test('mostra plataforma, versão e último contato; o nome do aparelho não vem', async () => {
    await start(); const a = await n.device({ app_version: '0.21.0', name: 'Celular da Fulana' }), b = await n.device({ platform: 'windows' }); await n.sql('UPDATE devices SET last_seen_day=last_seen_day-40 WHERE account_id=?', b.account_id);
    const all = await list(); expect(all.find((x) => x.id === a.account_id)).toMatchObject({ devices: 1, apps: [{ platform: 'android', version: '0.21.0', last_seen_day: new Date().toISOString().slice(0, 10) }] }); expect(JSON.stringify(all)).not.toContain('Fulana');
    const ids = async (q: string) => (await list(q)).map((x) => x.id); expect(await ids('?platform=windows')).toEqual([b.account_id]); expect(await ids('?state=idle')).toEqual([b.account_id]); expect(await ids('?q=' + a.account_id.slice(4, 14))).toEqual([a.account_id]); expect(await ids('?state=blocked')).toEqual([]);
    await n.call('POST', '/admin/v1/accounts/' + a.account_id, { action: 'block' }, { headers: h }); expect(await ids('?state=blocked')).toEqual([a.account_id]); expect(await ids('?state=open&platform=android')).toEqual([]); for (const q of ['?state=x', '?platform=x', "?q=a'b"]) expect((await n.call('GET', '/admin/v1/accounts' + q, undefined, { headers: h })).status, q).toBe(400);
    expect((await n.sql("SELECT action,target FROM audit WHERE action='bloquear conta'"))).toEqual([{ action: 'bloquear conta', target: a.account_id }]);
  });
  test('páginas não repetem nem pulam contas, também com filtro', async () => {
    await start(); await n.sql("INSERT INTO accounts(id,created_at) SELECT printf('ac_%04d',value),1 FROM (WITH RECURSIVE c(value) AS (SELECT 1 UNION ALL SELECT value+1 FROM c WHERE value<120) SELECT value FROM c)"); const seen: string[] = []; let at = ''; do { const p = await get('accounts?state=idle' + (at && '&cursor=' + at)); seen.push(...p.items.map((x: any) => x.id)); at = p.next_cursor ?? ''; } while (at); expect(seen).toHaveLength(120); expect(new Set(seen).size).toBe(120);
  });
});

test('voz: sem uso, nada é inventado; com uso, só somas', async () => {
  await start({ AI: 'on' }); const v = await get('voice'); expect(v).toMatchObject({ central: { state: 'on' }, today: { ok: 0, latency: { n: 0, p50_ms: null, p95_ms: null } }, days_recorded: 0, platforms_24h: [], packs: { items: [] } }); expect(v.agents).toHaveLength(40);
  await count(today(), { 'voice.ok': 3, 'voice.fail': 1, 'voice.tenths': 55, 'voice.ms.800': 2, 'voice.ms.2000': 1, 'voice.neurons': 12 }); await put(1, MIN, { route: 'voice', platform: 'windows' }); expect(await get('voice')).toMatchObject({ today: { ok: 3, fail: 1, seconds: 5.5, neurons: 12, latency: { n: 3, p50_ms: 800, p95_ms: 2000 } }, days_recorded: 1, platforms_24h: [{ platform: 'windows', n: 1, failed: 0 }] });
});
