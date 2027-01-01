import { afterEach, describe, expect, test } from 'vitest';
import worker from '../src/worker.ts';
import { sha256 } from '../src/crypto.ts';
import type { Env } from '../src/env.ts';
import { admit, flush } from '../src/ledger.ts';
import { edgeError, generate, type Job } from '../src/providers.ts';
import { DEFAULT_FLAGS } from '../src/limits.ts';
import { ALLOWED_MODELS } from '../src/registry.ts';
import { Nexus, chat, empty, wiki } from './harness.ts';
import { lab, type Lab } from './sqlite.ts';
let n: Nexus | undefined; afterEach(async () => { await n?.stop(); n = undefined; });
const TOKEN = 'nxd_' + 'a'.repeat(43), real = globalThis.fetch;
const person = async (db: Lab) => { db.rows("INSERT INTO accounts(id,created_at) VALUES('ac_1',1)"); db.rows("INSERT INTO devices(id,account_id,token_hash,platform,created_at,last_seen_day) VALUES('dv_1','ac_1',?,'web',1,?)", await sha256(TOKEN), Math.floor(Date.now() / 86_400_000)); };
/** Um pedido inteiro, inclusive o que fica para depois da resposta. Devolve as idas antes e depois. */
async function go(e: Env, db: Lab, question: string, key?: string) {
  const later: Promise<unknown>[] = [], t = db.trips, r = await worker.fetch(new Request('https://nexus.test/v1/ask', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + TOKEN, ...(key ? { 'idempotency-key': key } : {}) }, body: JSON.stringify({ question }) }), e, { waitUntil: (p) => { later.push(p); } });
  const text = await r.text(), before = db.trips - t; for (let i = 0; i < later.length; i++) await later[i]; return { status: r.status, json: JSON.parse(text), before, all: db.trips - t, again: r.headers.get('idempotent-replay') };
}
const online = async <T>(net: (u: URL) => unknown, run: () => Promise<T>): Promise<T> => { globalThis.fetch = (async (u: URL | string) => { const x = net(new URL(String(u))) as any; return x ? new Response(JSON.stringify(x.json ?? {}), { status: x.status ?? 200, headers: { 'content-type': 'application/json', ...x.headers } }) : new Response('', { status: 599 }); }) as typeof fetch; try { return await run(); } finally { globalThis.fetch = real; } };

describe('poucas idas ao banco', () => {
  // Uma das idas é a dos ajustes, que na central publicada vale por 30 segundos. Na pesquisa, outra é a que pergunta se há alguém no painel ao vivo, uma a cada 5 segundos.
  test('conta: login e entrada antes da resposta, uma gravação depois', async () => { const { db, e } = lab(); await person(db); const r = await go(e, db, 'quanto é 12 * 3?', 'k1'); expect(r.json.text).toBe('36'); expect(r.before - 1).toBe(2); expect(r.all - 1).toBe(3); expect(db.rows('SELECT route,state FROM traces')).toEqual([{ route: 'local', state: 'done' }]); });
  test('pesquisa nova e, depois, resposta pronta', async () => {
    const { db, e } = lab(); await person(db); await online(() => wiki('Fotossíntese', 'A fotossíntese é o processo pelo qual plantas convertem luz em energia química.'), async () => {
      const a = await go(e, db, 'o que é fotossíntese?', 'k1'); expect(a.json.route).toBe('research'); expect(a.all - 1).toBeLessThanOrEqual(10); const b = await go(e, db, 'o que é fotossíntese?', 'k2'); expect(b.json.route).toBe('cache'); expect(b.all - 1).toBeLessThanOrEqual(5);
    }); expect(db.rows('SELECT * FROM turns')).toEqual([]);
  });
  test('cem contas ao mesmo tempo gravam as medidas em poucas idas, sem perder nenhuma', async () => {
    const { db, e } = lab(); await person(db); db.rows("INSERT INTO flags VALUES('limits.ask_per_minute','1000')"); const t = db.trips; await Promise.all([...Array(100)].map((_, i) => go(e, db, `quanto é ${i} + 1?`, 'k' + i)));
    expect(db.rows("SELECT value FROM metric_days WHERE name='route.local'")).toEqual([{ value: 100 }]); expect(db.rows('SELECT COUNT(*) n,COUNT(DISTINCT seq) s FROM traces')).toEqual([{ n: 100, s: 100 }]); expect(db.trips - t).toBeLessThan(330);
  });
});
describe('limites e repetição na mesma transação', () => {
  test('trinta de uma vez com limite de cinco por minuto: passam cinco, e só eles contam no total', async () => {
    n = await Nexus.start(); await n.sql("INSERT INTO flags(key,value) VALUES('limits.ask_per_minute','5')"); const { token } = await n.device(), r = await Promise.all([...Array(30)].map((_, i) => n!.ask(token, `quanto é ${i}+1`, {}, { 'idempotency-key': 'k' + i })));
    expect(r.filter((x) => x.status === 200)).toHaveLength(5); expect(new Set(r.filter((x) => x.status !== 200).map((x) => x.json.code))).toEqual(new Set(['rate_limited'])); expect(await n.sql("SELECT used FROM quota WHERE bucket='global'")).toEqual([{ used: 5 }]); expect(await n.sql('SELECT COUNT(*) n FROM replays')).toEqual([{ n: 5 }]);
  });
  test('o minuto vira, o dia não: conta, total e chave', async () => {
    const { db, e } = lab(), f = { ...DEFAULT_FLAGS, 'limits.ask_per_minute': '2', 'limits.ask_per_day': '3' }, code = (p: Promise<unknown>) => p.then(() => 'ok', (x) => x.code), past = () => db.rows("UPDATE quota SET used=used-10000 WHERE bucket LIKE 'ask:%'");
    if (Math.floor(Date.now() / 60_000) % 1440 === 0) return;   // no primeiro minuto do dia não há minuto anterior
    expect([await code(admit(e, f, 'a')), await code(admit(e, f, 'a')), await code(admit(e, f, 'a'))]).toEqual(['ok', 'ok', 'rate_limited']); past(); expect(await code(admit(e, f, 'a'))).toBe('ok'); past(); expect(await code(admit(e, f, 'a', { key: 'x', hash: 'h', response: null }))).toBe('quota_exhausted');
    expect(db.rows('SELECT * FROM replays')).toEqual([]); expect(await code(admit(e, f, 'b'))).toBe('ok'); expect(await code(admit(e, { ...f, 'limits.global_per_day': '4' }, 'c'))).toBe('quota_exhausted'); expect(db.rows("SELECT used FROM quota WHERE bucket='global'")).toEqual([{ used: 4 }]);
  });
  test('mesma chave: conta repete a mesma resposta; texto em andamento recusa a cópia e depois a repete; corpo diferente é conflito', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(), h = { 'idempotency-key': 'k' }, two = await Promise.all([n.ask(token, 'quanto é 2+2', {}, h), n.ask(token, 'quanto é 2+2', {}, h)]); expect(two[0]!.json.id).toBe(two[1]!.json.id); expect((await n.ask(token, 'quanto é 2+3', {}, h)).status).toBe(409);
    n.net = () => ({ ...chat('Mar.'), delay: 400 }); const p = { 'idempotency-key': 'p' }, go2 = () => n!.ask(token, 'escreve um poema sobre o mar', {}, p), first = go2(); await new Promise((ok) => setTimeout(ok, 150)); expect((await go2()).status).toBe(409); const a = (await first).json, b = await go2(); expect(b.json.id).toBe(a.id); expect(b.headers.get('idempotent-replay')).toBe('true'); expect(n.calls).toHaveLength(1);
  });
  test('não conseguir guardar o que aprendeu não derruba a resposta nem prende quem espera', async () => {
    const { db, e } = lab(); await person(db); db.db.exec("CREATE TRIGGER cheio BEFORE INSERT ON answers BEGIN SELECT RAISE(ABORT,'cheio'); END"); await online(() => wiki('Fotossíntese', 'A fotossíntese é o processo pelo qual plantas convertem luz em energia química.'), async () => { const r = await go(e, db, 'o que é fotossíntese?', 'k1'); expect(r).toMatchObject({ status: 200, json: { kind: 'answer' } }); expect((await go(e, db, 'o que é fotossíntese?', 'k1')).again).toBe('true'); });
    expect(db.rows('SELECT * FROM turns')).toEqual([]);
  });
});

const job = (o: Partial<Job> = {}): Job => ({ messages: [{ role: 'user', content: 'oi' }], maxTokens: 100, needs: 'text', privateData: false, allowTraining: false, hard: true, ...o }), poem = 'escreve um poema sobre o mar';
describe('IAs gratuitas', () => {
  test('provedor recusando com 429: de dez ao mesmo tempo, no máximo dois chamam cada modelo dele, e todos são atendidos', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a', OPENROUTER_API_KEY: 'b' }); const people = await Promise.all([...Array(10)].map(() => n!.device())); for (const p of people) await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token: p.token });
    n.calls = []; n.net = (u) => (u.hostname === 'api.groq.com' ? { status: 429, headers: { 'retry-after': '60' }, delay: 120 } : u.hostname === 'openrouter.ai' ? chat('Ondas.') : empty); const r = await Promise.all(people.map((p, i) => n!.ask(p.token, `${poem} ${i}`)));
    expect(r.map((x) => x.json.text)).toEqual(Array(10).fill('Ondas.')); for (const m of ALLOWED_MODELS.groq!) expect(n.bodies.filter((b) => b?.model === m).length).toBeLessThanOrEqual(2);
  });
  test('Retry-After com fração não derruba a resposta', async () => { n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(); n.net = () => ({ status: 429, headers: { 'retry-after': '7.66' } }); expect((await n.ask(token, poem)).json).toMatchObject({ kind: 'unavailable', notice: 'provider_failed' }); expect((await n.sql('SELECT open_until-unixepoch() s FROM breakers'))[0].s).toBeGreaterThan(5); });
  test('sem prazo informado, a pausa cresce a cada recusa', async () => {
    const { db, e } = lab({ GROQ_API_KEY: 'a' }), waits: number[] = []; await online(() => ({ status: 429 }), async () => { for (let i = 0; i < 4; i++) { await generate(e, DEFAULT_FLAGS, job()); waits.push(Math.round((db.rows('SELECT open_until-unixepoch() s FROM breakers')[0].s) / 10) * 10); db.rows('UPDATE breakers SET open_until=0'); } }); expect(waits).toEqual([60, 240, 960, 3600]);
  });
  test('cancelado antes de sair devolve a reserva inteira; cancelado depois de sair conta', async () => {
    const { db, e } = lab({ GROQ_API_KEY: 'a', AI: { run: async () => ({ response: 'Mar.' }) } }), mine = { id: 'ac_1', limit: 60 }, left = () => db.rows('SELECT bucket,used FROM quota WHERE used>0 ORDER BY bucket'); const before = AbortSignal.abort(new Error('saiu'));
    await expect(generate(e, DEFAULT_FLAGS, { ...job(), account: mine, signal: before })).rejects.toThrow('saiu'); await flush(e); expect(left()).toEqual([]);
    const stop = new AbortController(); await online(() => { stop.abort(new Error('saiu')); return { status: 200 }; }, async () => { await generate(e, { ...DEFAULT_FLAGS, 'provider.gemma.enabled': 'off', 'provider.mistral.enabled': 'off', 'provider.cloudflare.enabled': 'off', 'provider.qwen.enabled': 'off' }, { ...job(), account: mine, signal: stop.signal }).catch(() => {}); }); await flush(e); expect(left()).toEqual([{ bucket: 'model:groq/openai/gpt-oss-120b', used: 1 }, { bucket: 'models:ac_1', used: 1 }, { bucket: 'provider:groq', used: 1 }]);
  });
  test('provedor que informa custo é desligado na hora e não recebe mais nada', async () => {
    const { db, e } = lab({ GROQ_API_KEY: 'a' }); let calls = 0; const paid = { json: { choices: [{ message: { content: 'Mar.' } }], usage: { cost: 0.01, prompt_tokens: 5, completion_tokens: 5 } } };
    await online(() => { calls++; return paid; }, async () => { await generate(e, DEFAULT_FLAGS, job()); const f = { ...DEFAULT_FLAGS, ...Object.fromEntries(db.rows('SELECT key,value FROM flags').map((x: any) => [x.key, x.value])) }; expect(f['provider.groq.enabled']).toBe('off'); expect(await generate(e, f, job())).toBe('no_provider'); }); expect(calls).toBe(1); expect(db.rows("SELECT kind FROM incidents")).toEqual([{ kind: 'custo' }]);
  });
  test('texto grande demais para um modelo não o desliga para todo mundo', async () => {
    const { db, e } = lab({ GROQ_API_KEY: 'a', AI: { run: async () => ({ response: 'Resumo.' }) } }); await online(() => ({ status: 413 }), async () => { for (let i = 0; i < 4; i++) expect(await generate(e, DEFAULT_FLAGS, job())).toMatchObject({ provider: 'gemma' }); }); expect(db.rows('SELECT * FROM breakers')).toEqual([]);
  });
  test('falhou uma vez, vai ao próximo antes de insistir no mesmo', async () => {
    const seen: string[] = [], { e } = lab({ AI: { run: async (m) => { seen.push(m); if (seen.length === 1) throw new Error('InferenceUpstreamError'); return { response: 'Mar.' }; } } }); expect(await generate(e, DEFAULT_FLAGS, job())).toMatchObject({ provider: 'mistral' }); expect(seen).toHaveLength(2);
  });
  test('falhas espalhadas entre muitos acertos não pausam ninguém; três seguidas, sim', async () => {
    let i = 0, bad = (k: number) => k % 25 === 0; const { db, e } = lab({ AI: { run: async () => { const k = i++; await new Promise((ok) => setTimeout(ok, k % 40)); if (bad(k)) throw new Error('InferenceUpstreamError'); return { response: 'Mar.' }; } } }), f = { ...DEFAULT_FLAGS, 'limits.neurons_per_day': '10000' };
    const r = await Promise.all([...Array(300)].map((_, k) => new Promise((ok) => setTimeout(ok, k)).then(() => generate(e, f, job())))); expect(r.filter((x) => typeof x === 'string')).toEqual([]); expect(db.rows('SELECT * FROM breakers WHERE open_until>0')).toEqual([]);
    bad = () => true; for (let k = 0; k < 3; k++) await generate(e, f, job()); expect(db.rows("SELECT open_until>unixepoch() x FROM breakers WHERE provider='gemma'")).toEqual([{ x: 1 }]);
  });
  test('neurônios do dia esgotados na Cloudflare: uma chamada basta, os quatro modelos descansam até o dia virar', async () => {
    const seen: string[] = [], { db, e } = lab({ AI: { run: async (m) => { seen.push(m); throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } } }); expect(await generate(e, DEFAULT_FLAGS, job())).toBe('provider_failed'); expect(await generate(e, DEFAULT_FLAGS, job())).toBe('provider_failed'); expect(seen).toHaveLength(1);
    const midnight = (Math.floor(Date.now() / 86_400_000) + 1) * 86_400; expect(db.rows('SELECT provider,open_until FROM breakers ORDER BY 1').map((b) => [b.provider, Math.abs(b.open_until - midnight) < 3])).toEqual([['cloudflare', true], ['gemma', true], ['mistral', true], ['qwen', true]]);
  });
  test('erro da borda vira código', () => { expect([new Error('3040: Capacity temporarily exceeded'), new Error('5007: No such model @cf/x'), new Error('rede')].map((x) => edgeError(x).status)).toEqual([429, 404, 0]); });
  test('reserva inteira ou nenhuma: cota do provedor no fim não gasta neurônios, e um teto por vez não passa do limite', async () => {
    const { db, e } = lab({ AI: { run: async () => ({ response: 'Mar.' }) } }), f = { ...DEFAULT_FLAGS, 'provider.gemma.daily_requests': '0', 'provider.cloudflare.enabled': 'off', 'provider.mistral.enabled': 'off', 'provider.qwen.enabled': 'off' }; expect(await generate(e, f, job())).toBe('quota_exhausted'); expect(db.rows('SELECT * FROM quota')).toEqual([]);
    const one = { ...DEFAULT_FLAGS, 'limits.neurons_per_day': '30' }; await Promise.all([...Array(20)].map(() => generate(e, one, job()))); expect(db.rows("SELECT used FROM quota WHERE bucket='neurons'")[0].used).toBeLessThanOrEqual(30);
  });
  test('modelo que demora demais é trocado, e o que ele escreve depois não se mistura', async () => {
    let first = true; const { e } = lab({ AI: { run: async () => { if (!first) return { response: 'Certa.' }; first = false; return new ReadableStream({ async start(c) { c.enqueue(new TextEncoder().encode('data: {"response":"Velha"}\n\n')); await new Promise((ok) => setTimeout(ok, 10_600)); try { c.enqueue(new TextEncoder().encode('data: {"response":" atrasada"}\n\n')); c.close(); } catch { /* cancelado */ } } }); } } });
    let shown = ''; const r = await generate(e, DEFAULT_FLAGS, job({ onDelta: (t) => { shown += t; }, onReset: () => { shown = ''; } })); await new Promise((ok) => setTimeout(ok, 900)); expect(r).toMatchObject({ text: 'Certa.' }); expect(shown).toBe('');
  }, 20_000);
});
