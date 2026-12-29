import { afterEach, describe, expect, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { Nexus, chat, empty } from './harness.ts';
import { INTEGRATIONS } from '../src/integrations.ts';
import { ALLOWED_MODELS, PROVIDERS, isPaidSwitch } from '../src/registry.ts';
/** Aqui tudo é simulado. "homologacao" só exercita o caminho; resultado real vem de scripts/live.ts contra a central publicada. */
let n: Nexus; afterEach(() => n?.stop());
const one = (r: any, id: string) => r.json.services.find((s: any) => s.id === id);
const groq = (u: URL) => u.pathname.endsWith('/models') ? { json: { data: [{ id: 'openai/gpt-oss-120b' }] } } : { ...chat('ok'), headers: { 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '97' } };

describe('lista fechada de modelos', () => {
  test('só o que está escrito na lista é aceito; nome com cara de gratuito não basta', () => {
    expect(isPaidSwitch('provider.openrouter.model', 'fabricante/novo:free')).toBe(true); expect(isPaidSwitch('provider.groq.model', 'openai/gpt-oss-120b-pro')).toBe(true); expect(isPaidSwitch('provider.gemini.model', 'gemini-3.1-pro-preview')).toBe(true); expect(isPaidSwitch('provider.groq.model', 'openai/gpt-oss-20b')).toBe(false);
    for (const p of PROVIDERS) for (const m of p.models) expect(ALLOWED_MODELS[p.id]).toContain(m.id);
    for (const m of PROVIDERS.flatMap((p) => p.models)) { expect(m.checked).toMatch(/^\d{4}-\d\d-\d\d$/); expect(m.evidence).toMatch(/^https:\/\//); }
  });
  test('modelo fora da lista gravado direto no banco não é chamado', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); n.net = () => chat('x'); await n.sql("INSERT INTO flags(key,value) VALUES('provider.groq.model','qwen/qualquer')"); const { token } = await n.device();
    expect((await n.ask(token, 'escreve um poema sobre o mar')).json.kind).toBe('unavailable'); expect(n.calls).toEqual([]);
  });
  test('o painel não consegue subir a cota acima da gratuita', async () => {
    n = await Nexus.start(); const headers = await n.admin(), set = async (key: string, value: string) => (await n.call('POST', '/admin/v1/flags', { key, value }, { headers })).status;
    expect(await set('limits.neurons_per_day', '10001')).toBe(403); expect(await set('limits.neurons_per_day', '9000')).toBe(200); expect(await set('provider.groq.daily_requests', '5000')).toBe(403); expect(await set('provider.groq.daily_requests', '50')).toBe(200);
  });
  test('custo diferente de zero desliga o provedor na hora', async () => {
    n = await Nexus.start({ OPENROUTER_API_KEY: 'b' }); const { token } = await n.device(), headers = await n.admin(); await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token });
    n.net = () => ({ json: { choices: [{ message: { content: 'Ondas.' } }], usage: { cost: 0.0004 } } }); await n.ask(token, 'escreve um poema sobre o mar'); n.calls = [];
    await n.ask(token, 'escreve um poema sobre o rio'); expect(n.calls).toEqual([]); const o = (await n.call('GET', '/admin/v1/overview', undefined, { headers })).json; expect(o.flags['provider.openrouter.enabled']).toBe('off'); expect(o.incidents[0].kind).toBe('custo');
  });
});
describe('diagnóstico', () => {
  test('cada serviço mostra seus estados separados; sem chave, diz o que falta', async () => {
    n = await Nexus.start({ NEXUS_ENV: 'homologacao' }); const r = await n.call('GET', '/admin/v1/diagnostics', undefined, { headers: await n.admin() });
    expect(r.json.services.map((s: any) => s.id)).toEqual(INTEGRATIONS.map((i) => i.id)); expect(one(r, 'groq')).toMatchObject({ state: 'not_configured', configured: false, missing: ['GROQ_API_KEY'], connected: null, tested: null, error: null }); expect(one(r, 'd1')).toMatchObject({ state: 'configured', configured: true }); expect(n.calls).toEqual([]);
  });
  test('teste conecta, faz uma chamada mínima e mostra a cota informada pelo provedor', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'gsk_segredo', NEXUS_ENV: 'homologacao' }); n.net = groq; const headers = await n.admin(), r = await n.call('POST', '/admin/v1/diagnostics/groq', undefined, { headers });
    expect(r.json).toMatchObject({ id: 'groq', state: 'tested', connected: { ok: true }, tested: { ok: true }, quota: { limit: 100, remaining: 97, source: 'provedor' }, error: null }); expect(r.text).not.toContain('segredo');
    const b = n.bodies.find((x) => x?.model); expect(b.max_tokens).toBeLessThanOrEqual(256); expect(ALLOWED_MODELS.groq).toContain(b.model); expect(one(await n.call('GET', '/admin/v1/diagnostics', undefined, { headers }), 'groq').state).toBe('tested');
  });
  test('teste em ambiente simulado nunca aparece como real', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); n.net = groq; const r = await n.call('POST', '/admin/v1/diagnostics/groq', undefined, { headers: await n.admin() }); expect(r.json).toMatchObject({ state: 'simulated', tested: null, simulated: { ok: true } }); expect(r.json.environment).toBe('simulado');
  });
  test('chave recusada, provedor fora e modelo que saiu do catálogo viram erro claro', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a', NEXUS_ENV: 'homologacao' }); const headers = await n.admin(), run = async () => (await n.call('POST', '/admin/v1/diagnostics/groq', undefined, { headers })).json;
    n.net = () => ({ status: 401, json: { error: { message: 'Invalid API Key gsk_vazou' } } }); let r = await run(); expect(r).toMatchObject({ state: 'error', connected: { ok: false }, error: { detail: 'HTTP 401: credencial recusada' } }); expect(JSON.stringify(r)).not.toContain('vazou');
    n.net = () => ({ json: { data: [{ id: 'outro' }] } }); r = await run(); expect(r.state).toBe('error'); expect(r.error.detail).toContain('openai/gpt-oss-120b');
    n.net = groq; r = await run(); expect(r).toMatchObject({ state: 'tested', error: null });
  });
  test('OpenRouter: 404 diz se o modelo saiu do catálogo ou se a conta bloqueia modelos gratuitos', async () => {
    n = await Nexus.start({ OPENROUTER_API_KEY: 'a', NEXUS_ENV: 'homologacao' }); let listed = false; const headers = await n.admin(), run = async () => (await n.call('POST', '/admin/v1/diagnostics/openrouter', undefined, { headers })).json;
    n.net = (u) => u.pathname.endsWith('/key') ? { json: { data: { is_free_tier: true } } } : u.pathname.endsWith('/endpoints') && listed ? { json: { data: { endpoints: [{}] } } } : { status: 404 };
    expect((await run()).error.detail).toMatch(/não oferece mais o modelo/); listed = true; expect((await run()).error.detail).toMatch(/settings\/privacy/);
  });
  test('OpenRouter com créditos comprados é recusado, mesmo que a chave funcione', async () => {
    n = await Nexus.start({ OPENROUTER_API_KEY: 'a', NEXUS_ENV: 'homologacao' }); n.net = (u) => u.pathname.endsWith('/key') ? { json: { data: { is_free_tier: false, free_model_daily_requests: { used: 2, limit: 1000, remaining: 998 } } } } : chat('ok');
    const r = (await n.call('POST', '/admin/v1/diagnostics/openrouter', undefined, { headers: await n.admin() })).json; expect(r.state).toBe('error'); expect(r.error.detail).toMatch(/créditos/); expect(n.bodies.some((b) => b?.model)).toBe(false);
  });
  test('D1, KV e IA da borda; limite de testes por dia; serviço inexistente; sem sessão', async () => {
    n = await Nexus.start({ NEXUS_ENV: 'homologacao' }); const headers = await n.admin(), run = (id: string) => n.call('POST', '/admin/v1/diagnostics/' + id, undefined, { headers });
    expect((await run('d1')).json.state).toBe('tested'); expect((await run('kv')).json.state).toBe('tested'); expect((await run('workers_ai')).json).toMatchObject({ state: 'not_configured' }); expect((await run('nada')).status).toBe(404); expect((await n.call('POST', '/admin/v1/diagnostics/d1')).status).toBe(401);
    let last = 0; for (let i = 0; i < 12; i++) last = (await run('kv')).status; expect(last).toBe(429);
  });
  test('Supabase, Turso e Firebase', async () => {
    n = await Nexus.start({ NEXUS_ENV: 'homologacao', SUPABASE_URL: 'https://projetoteste1.supabase.co', SUPABASE_SERVICE_KEY: 'k', FIREBASE_PROJECT_ID: 'p', TURSO_URL: 'https://a-b.turso.io', TURSO_TOKEN: 't' }); const headers = await n.admin(), run = async (id: string) => (await n.call('POST', '/admin/v1/diagnostics/' + id, undefined, { headers })).json;
    n.net = (u) => u.hostname.endsWith('supabase.co') ? { json: [] } : u.hostname === 'www.googleapis.com' ? { json: { keys: [{ kid: 'a' }] } } : empty; expect((await run('supabase')).state).toBe('tested');
    // As chaves públicas do Google respondem, mas isso não prova login: só um login real conta como testado.
    expect(await run('firebase')).toMatchObject({ state: 'connected', tested: null });
    n.net = (_, b) => ({ json: { results: [b.requests[0].stmt.sql === 'SELECT 1' ? { type: 'ok', response: { type: 'execute', result: { cols: [], rows: [], affected_row_count: 0 } } } : { type: 'error', error: { message: 'SQLite error: no such table: checks' } }] } }); const t = await run('turso'); expect(t.state).toBe('error'); expect(t.error.detail).toMatch(/esquema/);
  });
});
describe('assistente', () => {
  test('todo serviço tem painel em https, papel, custo e passos; nenhum pede senha', () => {
    for (const i of INTEGRATIONS) { expect(i.panel, i.id).toMatch(/^https:\/\//); expect(i.role.length).toBeGreaterThan(10); expect(i.free.length).toBeGreaterThan(10); expect(i.steps.length, i.id).toBeGreaterThan(0); expect(i.steps.join(' ')).not.toMatch(/sua senha|envie a chave|cole aqui no chat/i); }
  });
  test('o guia é gerado desta mesma lista e o assistente não vai para o site', () => {
    const s = readFileSync(new URL('../../../docs/SETUP.md', import.meta.url), 'utf8'); for (const i of INTEGRATIONS) { expect(s, i.id).toContain(i.label); for (const k of i.secrets) expect(s).toContain(k); }
    expect(existsSync(new URL('../../web/public/setup.html', import.meta.url))).toBe(false);
  });
});
