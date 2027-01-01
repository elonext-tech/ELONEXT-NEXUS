import { createHash } from 'node:crypto';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Nexus, chat, empty } from './harness.ts';
import { HOMOLOGATION_ENDS, modelCeiling } from '../src/auth.ts';
import { ALLOWED_MODELS, PROVIDERS } from '../src/registry.ts';
import { payload } from '../src/providers.ts';
import { rank } from '../src/router.ts';
let n: Nexus; afterEach(() => n?.stop());
const agree = (token: string) => n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token });
const poem = 'escreve um poema sobre o mar';
describe('provedores e custo zero', () => {
  test('sem nenhuma chave: diz que está indisponível, sem erro', async () => {
    n = await Nexus.start(); const { token } = await n.device();
    const a = (await n.ask(token, poem)).json; expect(a).toMatchObject({ kind: 'unavailable', notice: 'no_provider' });
  });
  test('falha de um provedor passa ao próximo e o disjuntor evita insistir', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a', OPENROUTER_API_KEY: 'b' }); const { token } = await n.device(); await agree(token);
    n.net = (u) => (u.hostname === 'api.groq.com' ? { status: 500 } : u.hostname === 'openrouter.ai' ? chat('Ondas.') : empty);
    for (let i = 0; i < 4; i++) expect((await n.ask(token, poem + ' ' + i)).json.text).toBe('Ondas.');
    const groq = n.calls.filter((c) => c === 'api.groq.com').length; expect(groq).toBeLessThanOrEqual(4);
    n.calls = []; await n.ask(token, poem + ' de novo'); expect(n.calls).toEqual(['openrouter.ai']);
  });
  test('404 de configuração da conta: um erro basta, descansa uma hora e os outros seguem', async () => {
    n = await Nexus.start({ OPENROUTER_API_KEY: 'b', GROQ_API_KEY: 'a' }); const { token } = await n.device(); await agree(token); await n.sql("INSERT OR REPLACE INTO flags(key,value) VALUES('provider.groq.enabled','off')");
    n.net = (u) => (u.hostname === 'openrouter.ai' ? { status: 404, json: { error: { message: 'No endpoints found matching your data policy (Free model training).' } } } : chat('Mar.')); await n.ask(token, poem);
    const [b] = await n.sql("SELECT * FROM breakers WHERE provider='openrouter'") as any[]; expect(b.open_until - Date.now() / 1000).toBeGreaterThan(3500); const before = n.calls.filter((c) => c === 'openrouter.ai').length; expect(before).toBeLessThanOrEqual(1);
    await n.sql("DELETE FROM flags WHERE key='provider.groq.enabled'"); expect((await n.ask(token, poem + ' azul')).json.text).toBe('Mar.'); expect(n.calls.filter((c) => c === 'openrouter.ai')).toHaveLength(before);
  });
  test('painel mede conferidas, sem fonte, avaliações e tokens', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(); n.net = (u) => (u.hostname === 'api.groq.com' ? { json: { choices: [{ message: { content: 'Porque sim.' } }], usage: { total_tokens: 40 } } } : empty);
    const a = (await n.ask(token, 'por que o gato mia?')).json; expect(a.notice).toBe('unsourced'); await n.call('POST', '/v1/feedback', { answer_id: a.id, verdict: 'wrong', question: 'por que o gato mia?', text: a.text }, { token });
    expect((await n.call('GET', '/admin/v1/overview', undefined, { headers: await n.admin() })).json).toMatchObject({ quality: { unsourced: 1, bad: 1, reviews_open: 1 }, tokens_today: 40 });
  });
  test('OpenRouter só recebe modelo :free e teto de preço zero', async () => {
    n = await Nexus.start({ OPENROUTER_API_KEY: 'b' }); const { token } = await n.device(); await agree(token); n.net = () => chat('Ondas.');
    await n.ask(token, poem);
    const b = n.bodies.find((x) => x?.model); expect(ALLOWED_MODELS.openrouter).toContain(b.model); expect(b.provider.max_price).toEqual({ prompt: 0, completion: 0 });
  });
  test('modelo pago configurado por engano não é chamado', async () => {
    n = await Nexus.start({ OPENROUTER_API_KEY: 'b' }); const h = await n.admin();
    expect((await n.call('POST', '/admin/v1/flags', { key: 'provider.openrouter.model', value: 'openai/gpt-5' }, { headers: h })).status).toBe(403);
    await n.sql("INSERT INTO flags(key,value) VALUES('provider.openrouter.model','openai/gpt-5')");
    const { token } = await n.device(); await agree(token); n.net = () => chat('x');
    expect((await n.ask(token, poem)).json.kind).toBe('unavailable'); expect(n.calls).toEqual([]);
  });
  test('provedor pago não pode ser ligado', async () => {
    n = await Nexus.start(); const h = await n.admin();
    expect((await n.call('POST', '/admin/v1/flags', { key: 'provider.openai.enabled', value: 'on' }, { headers: h })).status).toBe(403);
  });
  test('cota diária esgotada: para de chamar e segue com o conhecimento guardado', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const h = await n.admin(); const { token } = await n.device(); n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Ondas.') : empty);
    await n.call('POST', '/admin/v1/flags', { key: 'provider.groq.daily_requests', value: '2' }, { headers: h });
    await n.ask(token, poem + ' 1'); await n.ask(token, poem + ' 2'); n.calls = [];
    expect((await n.ask(token, poem + ' 3')).json).toMatchObject({ kind: 'unavailable', notice: 'quota_exhausted' }); expect(n.calls).toEqual([]);
    expect((await n.ask(token, 'quanto é 2+2')).json.text).toContain('4');
  });
  test('uma pessoa que gasta a parte dela não tira a dos outros', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const [a, b] = [await n.device(), await n.device()]; n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Ondas.') : empty); await n.sql("INSERT INTO flags(key,value) VALUES('limits.models_per_account','2')");
    for (let i = 0; i < 2; i++) expect((await n.ask(a.token, poem + ' ' + i)).json.text).toBe('Ondas.');
    n.calls = []; expect((await n.ask(a.token, poem + ' três')).json).toMatchObject({ kind: 'unavailable', notice: 'quota_exhausted' }); expect(n.calls).toEqual([]);
    expect((await n.ask(b.token, poem)).json.text).toBe('Ondas.'); expect((await n.ask(a.token, 'quanto é 2 mais 2?')).json.text).toBe('4');
  });
  test('provedor que treina com os dados só é usado com autorização da pessoa', async () => {
    n = await Nexus.start({ GEMINI_API_KEY: 'g' }); const { token } = await n.device(); n.net = () => chat('Ondas.');
    expect((await n.ask(token, poem)).json.kind).toBe('unavailable');
    await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token });
    expect((await n.ask(token, poem)).json.text).toBe('Ondas.');
    n.calls = []; await n.ask(token, 'escreve uma carta para minha esposa, meu cpf é 529.982.247-25'); expect(n.calls).toEqual([]);
  });
  test('429 respeita o Retry-After', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(); n.net = () => ({ status: 429, headers: { 'retry-after': '60' } });
    await n.ask(token, poem); n.calls = []; await n.ask(token, poem + ' 2'); expect(n.calls).toEqual([]);
  });
  test('Google recusa por dia: descansa até a cota voltar; por minuto: só o prazo que ele deu; e outro modelo responde', async () => {
    const google = (id: string, delay: string) => ({ status: 429, json: [{ error: { code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: id }] }, { retryDelay: delay }] } }] });
    for (const [id, delay, error, least, most] of [['GenerateRequestsPerDayPerProjectPerModel-FreeTier', '31s', 'HTTP 429 por dia', 60, 90_000], ['GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '31s', 'HTTP 429 por minuto', 25, 32]] as const) {
      n = await Nexus.start({ GEMINI_API_KEY: 'g', GROQ_API_KEY: 'a' }); const { token } = await n.device(); await agree(token); n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Ondas.') : google(id, delay));
      expect((await n.ask(token, poem)).json.text).toBe('Ondas.'); const [b] = await n.sql("SELECT * FROM breakers WHERE provider='gemini/gemini-3.5-flash-lite'") as any[];
      expect(b.last_error).toBe(error); expect(b.open_until - Date.now() / 1000).toBeGreaterThan(least); expect(b.open_until - Date.now() / 1000).toBeLessThan(most);
      n.calls = []; expect((await n.ask(token, poem + ' 2')).json.text).toBe('Ondas.'); expect(n.calls).toEqual(['api.groq.com']);
    }
  });
  test('200 só para a conta proprietária, 60 para as outras, e volta sozinho quando a homologação termina', async () => {
    const mail = 'dono@exemplo.com', day = Math.floor(Date.now() / 86_400_000); n = await Nexus.start({ GROQ_API_KEY: 'a', GEMINI_API_KEY: 'g', ADMIN_EMAIL: mail }); const [own, other] = [await n.device(), await n.device()], a = own.account_id, b = other.account_id, key = 'admin.uid.' + createHash('sha256').update(mail).digest('hex').slice(0, 16); n.net = () => chat('Ondas.'); await agree(own.token); await agree(other.token); const headers = await n.admin();
    await n.sql(`UPDATE accounts SET firebase_uid='uid-dono' WHERE id='${a}'`); await n.sql(`UPDATE accounts SET firebase_uid='uid-outro' WHERE id='${b}'`); await n.sql(`INSERT INTO flags(key,value) VALUES('${key}','uid-dono')`);
    const spend = (x: string, used: number) => n.sql(`INSERT OR REPLACE INTO quota(bucket,win,used,expires_at) VALUES('models:${x}',${day},${used},${(day + 2) * 86_400})`), kind = async (t: string, q: string): Promise<any> => (await n.ask(t, q)).json, limits = async () => (await n.call('GET', '/admin/v1/overview', undefined, { headers })).json.limits;
    await spend(a, 60); await spend(b, 60); expect((await kind(own.token, poem)).text).toBe('Ondas.'); const no = await kind(other.token, poem); expect(no.notice).toBe('quota_exhausted'); expect(no.text).toContain('limite de respostas novas da sua conta na NEXUS');
    await spend(a, 199); expect((await kind(own.token, poem + ' 2')).text).toBe('Ondas.'); expect((await kind(own.token, poem + ' 3')).notice).toBe('quota_exhausted');
    expect(await limits()).toMatchObject({ everyone: 60, owner: { recognised: true, has_account: true, homologation: true, set: 200, used: 200 } });
    // Nem pelo painel passa de 200; e com pouca cota gratuita sobrando, o teto que vale encolhe.
    await n.sql("INSERT OR REPLACE INTO flags(key,value) VALUES('limits.models_homologation','900')"); expect((await limits()).owner.set).toBe(200);
    await spend(a, 10); for (const [p, u] of [['gemini', 395], ['groq', 268]] as const) await n.sql(`INSERT OR REPLACE INTO quota(bucket,win,used,expires_at) VALUES('provider:${p}',${day},${u},${(day + 2) * 86_400})`); expect(await limits()).toMatchObject({ free_calls_left: 7, owner: { set: 200, effective: 17 } });
    await n.sql("UPDATE flags SET value='0' WHERE key='limits.models_homologation'"); expect((await limits()).owner.set).toBe(60);
    const on = { ADMIN_EMAIL: mail } as any, f = { [key]: 'uid-dono', 'limits.models_per_account': '60', 'limits.models_homologation': '200' }; expect(await modelCeiling(on, f, 'uid-dono')).toBe(200); expect(await modelCeiling(on, f, 'uid-outro')).toBe(60); expect(await modelCeiling(on, f, null)).toBe(60); expect(await modelCeiling({ ADMIN_EMAIL: 'x@y.com' } as any, f, 'uid-dono')).toBe(60);
    vi.useFakeTimers({ now: HOMOLOGATION_ENDS }); try { expect(await modelCeiling(on, f, 'uid-dono')).toBe(60); } finally { vi.useRealTimers(); }
  });
  test('pedidos simultâneos não passam do teto da conta, e cada chamada que saiu conta uma', async () => {
    n = await Nexus.start({ GEMINI_API_KEY: 'g', GROQ_API_KEY: 'a' }); const { token } = await n.device(); await agree(token); await n.sql("INSERT INTO flags(key,value) VALUES('limits.models_per_account','5')"); n.net = () => chat('Ondas.');
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => n.ask(token, poem + ' ' + i))), good = all.filter((r) => r.json.text === 'Ondas.').length; expect(good).toBe(5); expect(n.calls.length).toBe(5); expect(all.filter((r) => r.json.notice === 'quota_exhausted').length).toBe(7);
    const [q] = await n.sql("SELECT used FROM quota WHERE bucket LIKE 'models:%'") as any[]; expect(q.used).toBe(5);
  });
  test('o painel diz quem respondeu, com que modelo, por que o outro não serviu e de quem é o limite', async () => {
    n = await Nexus.start({ GEMINI_API_KEY: 'g', GROQ_API_KEY: 'a' }); const { token } = await n.device(), headers = await n.admin(); await agree(token); n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Ondas.') : { status: 503 });
    await n.ask(token, poem); await n.call('POST', '/admin/v1/flags', { key: 'provider.groq.daily_requests', value: '1' }, { headers }); await n.ask(token, poem + ' azul'); await new Promise((ok) => setTimeout(ok, 100));
    const o = (await n.call('GET', '/admin/v1/overview', undefined, { headers })).json, p = (id: string) => o.providers.find((x: any) => x.id === id); expect(p('gemini').errors_today[0].what).toBe('HTTP 503'); expect(p('groq').skipped_today).toEqual([{ what: 'provedor', n: 1 }]);
    expect(o.last_models.at(-1).calls).toMatchObject([{ provider: 'gemini', ok: false, why: 'HTTP 503' }, { provider: 'groq', model: 'openai/gpt-oss-120b', ok: true, why: 'gemini: HTTP 503' }]); expect(JSON.stringify(o.last_models)).not.toMatch(/poema|Ondas|ac_/);
  });
  test('cota de um modelo acabou: o irmão responde, e o esgotado não é chamado de novo', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(), headers = await n.admin(), [big, small] = ALLOWED_MODELS.groq as [string, string]; const asked = () => n.bodies.filter((b) => b?.model).map((b) => b.model);
    n.net = (_u, b) => (b.model === big ? { status: 429, headers: { 'retry-after': '600' } } : chat('Ondas.')); expect((await n.ask(token, poem)).json.text).toBe('Ondas.'); expect(asked()).toEqual([big, small]);
    await n.ask(token, poem + ' azul'); expect(asked()).toEqual([big, small, small]); await new Promise((ok) => setTimeout(ok, 50));
    const o = (await n.call('GET', '/admin/v1/overview', undefined, { headers })).json, g = o.providers.find((x: any) => x.id === 'groq'); expect(g.state).not.toBe('limit'); expect(g.breaker).toBeNull(); expect(g.models[0]).toMatchObject({ id: big, used: 1, limit: 90, left: 89, why: 'HTTP 429' }); expect(g.models[1]).toMatchObject({ id: small, used: 2, left: 88, paused_until: null });
    expect(o.last_models[1].calls).toMatchObject([{ model: big, ok: false }, { model: small, ok: true, why: 'groq: HTTP 429' }]);
  });
  test('o teto de um modelo não para os irmãos, e a soma deles não passa do teto do provedor', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(), day = Math.floor(Date.now() / 86_400_000), [big, small] = ALLOWED_MODELS.groq as [string, string], fill = (k: string, u: number) => n.sql(`INSERT OR REPLACE INTO quota(bucket,win,used,expires_at) VALUES('${k}',${day},${u},${(day + 2) * 86_400})`); n.net = () => chat('Ondas.');
    await fill('model:groq/' + big, 90); await n.ask(token, poem); expect(n.bodies.at(-1).model).toBe(small); await fill('provider:groq', 270); n.calls = []; expect((await n.ask(token, poem + ' dois')).json.notice).toBe('quota_exhausted'); expect(n.calls).toEqual([]);
  });
  test('a cota gratuita do OpenRouter é uma só: esgotada, nenhum outro modelo dele é tentado', async () => {
    n = await Nexus.start({ OPENROUTER_API_KEY: 'b', GROQ_API_KEY: 'a' }); const { token } = await n.device(); await agree(token); await n.sql("INSERT INTO flags(key,value) VALUES('provider.groq.model','openai/gpt-oss-20b')");
    n.net = (u) => (u.hostname === 'openrouter.ai' ? { status: 429, json: { error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' } } } : chat('Ondas.')); expect((await n.ask(token, poem)).json.text).toBe('Ondas.'); expect(n.calls.filter((c) => c === 'openrouter.ai')).toHaveLength(1);
    expect(await n.sql("SELECT provider FROM breakers WHERE provider LIKE 'openrouter%'")).toEqual([{ provider: 'openrouter' }]);
  });
  test('NVIDIA atende só a conta proprietária em homologação, por último, e nunca recebe dado privado', async () => {
    const mail = 'dono@exemplo.com', key = 'admin.uid.' + createHash('sha256').update(mail).digest('hex').slice(0, 16); n = await Nexus.start({ NVIDIA_API_KEY: 'v', GROQ_API_KEY: 'a', ADMIN_EMAIL: mail }); const [own, other] = [await n.device(), await n.device()];
    await n.sql(`UPDATE accounts SET firebase_uid='uid-dono' WHERE id='${own.account_id}'`); await n.sql(`INSERT INTO flags(key,value) VALUES('${key}','uid-dono')`); const nv = 'integrate.api.nvidia.com'; n.net = () => chat('Ondas.');
    await n.ask(own.token, poem); expect(n.calls).toEqual(['api.groq.com']); await n.sql("INSERT INTO flags(key,value) VALUES('provider.groq.enabled','off')"); n.calls = [];
    expect((await n.ask(own.token, poem + ' dois')).json.text).toBe('Ondas.'); expect(n.calls).toEqual([nv]); n.calls = [];
    expect((await n.ask(other.token, poem + ' três')).json.kind).toBe('unavailable'); await n.ask(own.token, 'escreve uma carta para minha esposa, meu cpf é 529.982.247-25'); expect(n.calls).toEqual([]);
  });
  test('o Gemini recebe folga para raciocinar, e a reserva de teste vem depois de todos', () => {
    const p = PROVIDERS.find((x) => x.id === 'gemini')!, list = PROVIDERS.filter((x) => ['gemini', 'groq', 'nvidia'].includes(x.id)).flatMap((x) => x.models.map((m) => ({ p: x, m }))); expect(payload(p, p.models[0]!, [], 500, false).max_tokens).toBe(2000);
    for (const hard of [true, false]) { const order = rank(list, hard, 'reason', new Map()).map((c) => c.m.id); expect(order[0]).toBe('gemini-3.5-flash-lite'); expect(order.slice(-4)).toEqual(ALLOWED_MODELS.nvidia); }
  });
  test('com metade da cota do Gemini gasta, pergunta fácil fica na borda e a difícil continua nele', () => {
    const of = (id: string) => { const p = PROVIDERS.find((x) => x.id === id)!; return { p, m: p.models[0]! }; }, list = ['gemini', 'gemma', 'groq'].map(of), s = new Map([['gemini', { calls: 0, fail: 0, ms: null, today: 100 }]]);
    expect(rank(list, false, null, s)[0]!.p.id).toBe('gemma'); expect(rank(list, true, null, s)[0]!.p.id).toBe('gemini'); expect(rank(list, false, null, new Map())[0]!.p.id).toBe('gemini');
  });
  test('neurônios reservados e não gastos voltam para a cota', async () => {
    n = await Nexus.start({ AI: 'on' }); const { token } = await n.device(); n.net = () => ({ json: { response: 'Ondas.', usage: { prompt_tokens: 100, completion_tokens: 20 } } });
    expect((await n.ask(token, poem)).json.text).toBe('Ondas.'); await new Promise((ok) => setTimeout(ok, 50)); const [q] = await n.sql("SELECT used FROM quota WHERE bucket='neurons'") as any[]; expect(q.used).toBeGreaterThan(0); expect(q.used).toBeLessThan(10);   // a reserva passa de 25
  });
  test('a chave do provedor nunca aparece para o cliente', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'gsk_supersecreta' }); const { token } = await n.device(); const h = await n.admin();
    for (const r of [await n.call('GET', '/v1/models', undefined, { token }), await n.call('GET', '/v1/capabilities'), await n.call('GET', '/admin/v1/overview', undefined, { headers: h })]) { expect(r.status).toBe(200); expect(r.text).not.toContain('supersecreta'); }
  });
  test('imagem só vai a modelo que enxerga', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(); n.net = () => chat('x');
    const a = (await n.ask(token, 'o que tem nesta imagem?', { attachments: [{ type: 'image', mime: 'image/png', data: 'iVBORw0KGgo=' }] })).json;
    expect(a).toMatchObject({ kind: 'unavailable', notice: 'no_provider' }); expect(n.calls).toEqual([]);
  });
  const view = async (h: Record<string, string>) => (await n.call('GET', '/admin/v1/overview', undefined, { headers: h })).json, of = (o: any, id: string) => o.providers.find((p: any) => p.id === id);
  test('tokens de entrada e saída por provedor, também na resposta ao vivo; sem informação, nada é estimado', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const h = await n.admin(), { token } = await n.device();
    n.net = () => ({ sse: [{ choices: [{ delta: { content: 'Ondas.' } }] }, { choices: [], usage: { prompt_tokens: 30, completion_tokens: 5, total_tokens: 47 } }] });
    await n.call('POST', '/v1/ask/stream', { question: poem }, { token }); expect(n.bodies.at(-1).stream_options).toEqual({ include_usage: true });
    n.net = () => chat('Mar.'); await n.ask(token, poem + ' azul'); n.net = () => ({ json: { choices: [{ message: { content: 'Sal.' } }] } }); await n.ask(token, poem + ' verde');
    const o = await view(h); expect(of(o, 'groq').total).toMatchObject({ ok: 3, fail: 0, metered: 2, tokens_in: 80, tokens_out: 37, tokens_undivided: 0, free: 3, verified: 0 }); expect(o).toMatchObject({ tokens_today: 117, asks_total: 3 });
  });
  test('a mesma pessoa avaliando de novo não soma outra vez', async () => {
    n = await Nexus.start(); const h = await n.admin(), { token } = await n.device(), vote = (verdict: string) => n.call('POST', '/v1/feedback', { answer_id: 'x1', verdict }, { token });
    await vote('good'); await vote('good'); expect((await view(h)).quality).toMatchObject({ good: 1, bad: 0 }); await vote('wrong'); expect((await view(h)).quality).toMatchObject({ good: 0, bad: 1 });
  });
  test('a avaliação é da conta, não do aparelho: o Android aponta erro, a Web corrige, e fica uma só', async () => {
    n = await Nexus.start(); const h = await n.admin(), a = await n.device(), code = (await n.call('POST', '/v1/devices/link', undefined, { token: a.token })).json.code, w = await n.device({ platform: 'web', invite: undefined, link_code: code }); expect(w.account_id).toBe(a.account_id);
    const vote = (token: string, verdict: string) => n.call('POST', '/v1/feedback', { answer_id: 'x9', verdict }, { token }), quality = async () => (await view(h)).quality;
    await vote(a.token, 'wrong'); expect(await quality()).toMatchObject({ good: 0, bad: 1, unhelpful: 0 }); await vote(w.token, 'unhelpful'); expect(await quality()).toMatchObject({ good: 0, bad: 0, unhelpful: 1 }); await vote(w.token, 'good'); expect(await quality()).toMatchObject({ good: 1, bad: 0, unhelpful: 0 });
    expect(await n.sql('SELECT account_id,verdict FROM feedback')).toEqual([{ account_id: a.account_id, verdict: 'good' }]); await vote((await n.device()).token, 'wrong'); expect(await quality()).toMatchObject({ good: 1, bad: 1 }); expect(await view(h)).toMatchObject({ accounts: 2, active_devices: 3 });
  });
  test('teste reprovado segura o OpenRouter; aprovado, libera', async () => {
    n = await Nexus.start({ NEXUS_ENV: 'homologacao', OPENROUTER_API_KEY: 'b', GROQ_API_KEY: 'a' }); const h = await n.admin(), { token } = await n.device(); await agree(token); let good = false;
    n.net = (u) => (u.pathname.endsWith('/key') ? { json: { data: { is_free_tier: true } } } : u.pathname.endsWith('/endpoints') ? { json: { data: { endpoints: [{}] } } } : u.hostname === 'openrouter.ai' && !good ? { status: 404 } : u.hostname === 'openrouter.ai' ? chat('42') : { status: 500 });
    await n.call('POST', '/admin/v1/diagnostics/openrouter', undefined, { headers: h }); expect(of(await view(h), 'openrouter').breaker.last_error).toContain('não permite'); n.calls = []; await n.ask(token, poem); expect(n.calls).not.toContain('openrouter.ai');
    good = true; const r = (await n.call('POST', '/admin/v1/diagnostics/openrouter', undefined, { headers: h })).json; expect(r).toMatchObject({ state: 'tested', answer: { right: true, text: '42', tokens_in: 50, tokens_out: 20 } }); expect(of(await view(h), 'openrouter').breaker).toBeNull();
  });
  test('API que responde errado não conta como resposta certa', async () => {
    n = await Nexus.start({ NEXUS_ENV: 'homologacao', GROQ_API_KEY: 'a' }); const h = await n.admin(); n.net = (u) => (u.pathname.endsWith('/models') ? { json: { data: [{ id: 'openai/gpt-oss-120b' }] } } : chat('43'));
    expect((await n.call('POST', '/admin/v1/diagnostics/groq', undefined, { headers: h })).json).toMatchObject({ state: 'tested', answer: { right: false, text: '43' } });
  });
});
describe('fim da resposta ao vivo', () => {
  const live = (...parts: string[]) => new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } }), piece = (t: string, why?: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: t }, ...(why ? { finish_reason: why } : {}) }] })}\n\n`;
  test('conexão que cai no meio é falha, não resposta', async () => { const { readSse } = await import('../src/providers.ts'); await expect(readSse(live(piece('Plantas de sombra ou meia')), () => {})).rejects.toMatchObject({ status: 502 }); });
  test('erro no meio da escrita é falha', async () => { const { readSse } = await import('../src/providers.ts'); await expect(readSse(live(piece('Oi. '), 'data: {"error":{"code":503}}\n\n'), () => {})).rejects.toMatchObject({ status: 503 }); });
  test('limite de tamanho para na última frase inteira', async () => { const { readSse } = await import('../src/providers.ts'); expect(await readSse(live(piece('Use hortelã. Regue pouco. Se a'), piece(' planta vai', 'length')), () => {})).toBe('Use hortelã. Regue pouco.'); });
  test('fim normal, com ou sem o aviso final', async () => { const { readSse } = await import('../src/providers.ts'); expect(await readSse(live(piece('Pronto', 'stop')), () => {})).toBe('Pronto'); expect(await readSse(live(piece('Pronto'), 'data: [DONE]\n\n'), () => {})).toBe('Pronto'); });
});
