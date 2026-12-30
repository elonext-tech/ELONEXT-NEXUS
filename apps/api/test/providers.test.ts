import { afterEach, describe, expect, test } from 'vitest';
import { Nexus, chat, empty } from './harness.ts';
import { ALLOWED_MODELS } from '../src/registry.ts';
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
