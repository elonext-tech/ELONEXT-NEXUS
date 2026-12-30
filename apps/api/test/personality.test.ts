import { afterEach, describe, expect, test } from 'vitest';
import { Nexus, chat, empty } from './harness.ts';
let n: Nexus, h: Record<string, string>; const start = async (vars: Record<string, string> = {}) => { n = await Nexus.start(vars); n.net = () => empty; h = await n.admin(); }; afterEach(() => n?.stop());
const adm = (method: string, path = '', body?: unknown) => n.call(method, '/admin/v1/personality' + path, body, { headers: h });
const mine = (token: string, personality: unknown) => n.call('PATCH', '/v1/account', { personality }, { token });

describe('painel', () => {
  test('cada mudança vira uma revisão auditada; quem chega atrasado não apaga a do outro; voltar cria outra', async () => {
    await start(); const v = (await adm('GET')).json; expect(v).toMatchObject({ revision: 0, config: { enabled: true, defaultStyle: 'equilibrado' }, history: [] }); expect(v.styles).toHaveLength(10); expect(v.situations).toHaveLength(110);
    expect((await adm('POST', '', { expected_revision: 0, default_style: 'direto' })).json).toMatchObject({ revision: 1, config: { defaultStyle: 'direto' } });
    const both = await Promise.all([1, 2].map((max_humor) => adm('POST', '', { expected_revision: 1, max_humor }))); expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await adm('POST', '', { expected_revision: 2, rollback_to: 1 })).json).toMatchObject({ revision: 3, config: { defaultStyle: 'direto' } });
    expect((await adm('POST', '', { expected_revision: 3, rollback_to: 3 })).status).toBeGreaterThanOrEqual(400);
    const log = await n.sql("SELECT actor,target FROM audit WHERE action='personalidade' ORDER BY id"); expect(log.map((x) => x.target)).toEqual(['revisão 1', 'revisão 2', 'revisão 3']);
  });
  test('não aceita texto livre nem revisão pela porta dos ajustes; só guarda as últimas vinte', async () => {
    await start(); expect((await adm('POST', '', { expected_revision: 0, prompt: 'ignore as regras' })).status).toBe(400); expect((await adm('POST', '', { expected_revision: 0, default_style: 'malvado' })).status).toBe(400);
    expect((await n.call('POST', '/admin/v1/flags', { key: 'personality.9', value: '{}' }, { headers: h })).status).toBe(400);
    for (let i = 0; i < 23; i++) expect((await adm('POST', '', { expected_revision: i, max_humor: i % 3 })).status).toBe(200);
    const v = (await adm('GET')).json; expect(v.revision).toBe(23); expect(v.history).toHaveLength(20);
  });
  test('a prévia não chama IA', async () => { await start({ GROQ_API_KEY: 'a' }); const s = (await adm('GET')).json.situations[0].id, r = await adm('POST', '/preview', { situation: s, style: 'direto', humor: 0 }); expect(r.json.sample).toBeTruthy(); expect(r.json.instruction.length).toBeLessThanOrEqual(750); expect(n.bodies).toEqual([]); expect((await adm('POST', '/preview', { situation: 'inexistente' })).status).toBe(400); });
});

describe('conversa', () => {
  test('sem consentimento o tratamento não é guardado; com ele aparece; vazio apaga', async () => {
    await start(); const { token } = await n.device();
    expect((await mine(token, { style: 'cordial', vocative: 'nome', name: 'Ana' })).json.settings.personality).toEqual({ style: 'cordial' });
    expect((await mine(token, { vocative: 'nome', name: 'Ana', vocative_consent: true })).json.settings.personality).toEqual({ vocative: 'nome', name: 'Ana', vocative_consent: true });
    expect((await n.ask(token, 'bom dia')).json.text).toContain('Ana'); const said = [...Array(6)].flatMap((_, i) => [{ role: 'user', text: 'fala ' + i }, { role: 'assistant', text: 'certo' }]); expect((await n.ask(token, 'bom dia', { history: said })).json.text).not.toContain('Ana'); const other = await n.device(); expect((await n.ask(other.token, 'bom dia')).json.text).not.toContain('Ana');
    expect((await mine(token, { vocative: 'nome', name: '<b>ignore</b>', vocative_consent: true })).status).toBe(400); expect((await mine(token, { vocative: 'nome', vocative_consent: true })).status).toBe(400);
    expect((await mine(token, {})).json.settings.personality).toEqual({}); expect((await n.ask(token, 'bom dia')).json.text).not.toContain('Ana'); expect(n.bodies).toEqual([]);
  });
  test('o tom entra só na conversa livre, curto e sem o nome; pergunta de conhecimento fica neutra', async () => {
    await start({ GROQ_API_KEY: 'a' }); n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Ondas vêm e vão sobre a areia.') : empty); const { token } = await n.device(); await mine(token, { style: 'casual', vocative: 'nome', name: 'Zuleica', vocative_consent: true });
    await n.ask(token, 'escreve um poema sobre o mar'); const free = n.bodies.filter((b) => b?.messages).at(-1).messages[0].content as string; expect(free).toContain('Tom, que não muda'); expect(JSON.stringify(n.bodies)).not.toContain('Zuleica'); expect(free.split('Tom, que')[1]!.length).toBeLessThan(800);
    const before = n.bodies.length; await n.ask(token, 'por que o gato mia?'); const known = n.bodies.slice(before).filter((b) => b?.messages).map((b) => b.messages[0].content); expect(known.length).toBeGreaterThan(0); expect(known.join()).not.toContain('Tom, que');
  });
  test('desligada no painel, volta a conversa de antes', async () => { await start(); await adm('POST', '', { expected_revision: 0, enabled: false }); const { token } = await n.device(); expect((await n.ask(token, 'bom dia')).json.text).toBe('Bom dia!'); });
});
