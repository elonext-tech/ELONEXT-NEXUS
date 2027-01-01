import { afterEach, describe, expect, test } from 'vitest';
import type { Env } from '../src/env.ts';
import type { Job } from '../src/providers.ts';
import { hasKnownSecret, maskCredentials, protectedStream, protectJob, protectReport, secretValues } from '../src/dlp.ts';
import { publishable, shareable } from '../src/privacy.ts';
import { Nexus, chat, empty } from './harness.ts';

const example = 'fixture' + '-only-' + 'not-a-real-key';
const pattern = 'gh' + 'u_' + 'z'.repeat(32);
const e = { GEMINI_API_KEY: example } as Env;
const job = (content: Job['messages'][0]['content']): Job => ({ messages: [{ role: 'user', content }], maxTokens: 100, needs: 'text', privateData: false, allowTraining: true, hard: false });

describe('prevenção de vazamento na central', () => {
  test('credenciais do ambiente e assinaturas conhecidas não entram no prompt', () => {
    const original = job('Texto: ' + example + ' e ' + pattern), safe = protectJob(e, original);
    expect(hasKnownSecret(e, original.messages[0]!.content as string)).toBe(true);
    expect(safe.privateData).toBe(true); expect(JSON.stringify(safe.messages)).not.toContain(example); expect(JSON.stringify(safe.messages)).not.toContain(pattern);
    expect(original.messages[0]!.content).toContain(example);
    expect(shareable(pattern)).toBe(false); expect(publishable(pattern)).toBe(false);
  });
  test('imagens e dados pessoais no contexto nunca são classificados como públicos', () => {
    const image = job([{ type: 'text', text: 'O que é isto?' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }]);
    expect(protectJob(e, image).privateData).toBe(true);
    expect(protectJob(e, job('Meu contato é pessoa@example.com')).privateData).toBe(true);
    expect(protectJob(e, job('Escreva um poema sobre o mar.')).privateData).toBe(false);
  });
  test('chave privada, inclusive incompleta, e token de autorização são eliminados', () => {
    const key = '-----BEGIN ' + 'PRIVATE KEY-----\n' + 'corpo-de-teste\n';
    expect(maskCredentials('Antes. ' + key, [])).not.toContain('corpo-de-teste');
    expect(maskCredentials('Bearer ' + 'z'.repeat(32), [])).not.toContain('z'.repeat(32));
  });
  test('stream não entrega nem credencial partida nem fragmentos de chave privada', () => {
    const chunks: string[] = [], reset = (): void => { chunks.push('[reset]'); }, guard = protectedStream(secretValues(e), (s) => chunks.push(s), reset);
    const start = 'Uma frase normal para explicar o assunto. '.repeat(12);
    guard.push(start); expect(chunks.join('')).toContain('Uma frase normal');
    guard.push(example.slice(0, 9)); guard.push(example.slice(9) + ' ' + pattern.slice(0, 5)); guard.push(pattern.slice(5) + ' fim.');
    const out = guard.finish(start + example + ' ' + pattern + ' fim.');
    expect(out).not.toContain(example); expect(out).not.toContain(pattern);
    expect(chunks.join('')).not.toContain(example.slice(0, 9)); expect(chunks.join('')).not.toContain(pattern.slice(0, 5));
  });
  test('stream normal preserva todos os caracteres e relatório não conserva dados sensíveis', () => {
    const chunks: string[] = [], guard = protectedStream([], (s) => chunks.push(s));
    guard.push('Olá, '); guard.push('mundo!'); expect(guard.finish('Olá, mundo!')).toBe('Olá, mundo!'); expect(chunks.join('')).toBe('Olá, mundo!');
    const named = protectReport(e, JSON.parse(JSON.stringify({ a: 1, [example]: 2, ['x ' + example]: 3, __proto__x: 4 }))); expect(Object.values(named)).toEqual([1, 2, 3, 4]); expect(JSON.stringify(named)).not.toContain(example);
    const report = protectReport(e, { checks: [{ id: example, value: 42 }], model: 'pessoa@example.com', state: 'ok' });
    expect(JSON.stringify(report)).not.toContain(example); expect(JSON.stringify(report)).not.toContain('pessoa@example.com'); expect(report.checks[0]?.value).toBe(42); expect(report.state).toBe('ok');
  });
});

test('trecho de fonte pública com endereço ou nome não tira o Gemini; telefone e chave ainda tiram', () => {
  const sourced = (t: string) => protectJob(e, { ...job(t), sourced: true }).privateData;
  const museum = '[1] Museu: fica na Avenida Paulista, 1578, São Paulo. Pergunta: onde fica o museu?';
  expect(protectJob(e, job(museum)).privateData).toBe(true); expect(sourced(museum)).toBe(false);
  expect(sourced('[1] Contato: pessoa@example.com')).toBe(true); expect(sourced('[1] ' + pattern)).toBe(true);
});
test('o próprio endereço não bloqueia a pergunta nem a nota da pessoa, mas não vai ao modelo nem ao relatório', () => {
  const mine = { ADMIN_EMAIL: 'dona@example.invalid' } as Env;
  expect(hasKnownSecret(mine, 'anota que meu contato é dona@example.invalid')).toBe(false);
  expect(JSON.stringify(protectJob(mine, job('meu contato é dona@example.invalid')).messages)).not.toContain('dona@');
  expect(JSON.stringify(protectReport(mine, { text: 'dona@example.invalid' }))).not.toContain('dona@');
});
test('resposta longa sai aos poucos e a conferência relê só a janela', () => {
  const text = 'As plantas convertem luz em energia química usando água e gás carbônico. '.repeat(55), out: string[] = [], guard = protectedStream([], (s) => out.push(s));
  let first = 0; for (let i = 0; i < text.length; i += 5) { guard.push(text.slice(i, i + 5)); if (!first && out.length) first = i; }
  expect(guard.finish(text)).toBe(text); expect(out.join('')).toBe(text); expect(first).toBeLessThan(260);
  const late: string[] = [], g2 = protectedStream([], (s) => late.push(s)); const all = text + 'A chave é ' + pattern + ' e pronto. ' + text;
  for (let i = 0; i < all.length; i += 7) g2.push(all.slice(i, i + 7)); expect(late.join('')).not.toContain('ghu_z'); expect(g2.finish(all)).not.toContain(pattern); expect(late.join('')).not.toContain('ghu_z');
});

let n: Nexus; afterEach(() => n?.stop());
test('integração: segredo real do ambiente não sai por pesquisa ou por modelo', async () => {
  n = await Nexus.start({ GROQ_API_KEY: example });
  n.net = () => chat('não deveria ser chamado');
  const { token } = await n.device();
  const answer = await n.ask(token, 'Pesquise: ' + example);
  expect(answer.json.text).toContain('dado protegido');
  expect(JSON.stringify(n.bodies)).not.toContain(example);
});
test('integração: resposta SSE com credencial fragmentada chega filtrada ao aplicativo', async () => {
  n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device();
  n.net = (u) => u.hostname === 'api.groq.com' ? { sse: ['Olá. ', pattern.slice(0, 5), pattern.slice(5), ' fim.'].map((x) => ({ choices: [{ delta: { content: x } }] })) } : empty;
  const r = await n.call('POST', '/v1/ask/stream', { question: 'escreve um poema sobre o mar' }, { token });
  const raw = r.text;
  expect(raw).toContain('dado protegido'); expect(raw).not.toContain(pattern.slice(0, 5)); expect(raw).not.toContain(pattern);
});
