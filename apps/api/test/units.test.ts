import { describe, expect, test } from 'vitest';
import { verify } from '../src/verify.ts';
import { ftsQuery, rrf, search } from '../src/knowledge.ts';
import { relation, terms } from '../src/research.ts';
import { answersAlone, resolve, splitQuestions } from '../src/ask.ts';
import { latencyBucket, OVER, percentile } from '../src/limits.ts';
import { egress } from '../src/http.ts';
import { totpStep } from '../src/crypto.ts';
import { PROVIDERS, isPaidSwitch } from '../src/registry.ts';
import { readSse } from '../src/providers.ts';
import { licenseOk } from '../src/sources.ts';
import { totp } from './harness.ts';

const page = (title: string, source = 'Wikipédia') => ({ title, source }) as any;
describe('verificação', () => {
  const ev = ['A ponte Zelandir foi aberta em 1932 e mede 1.250 metros.', 'O rio Kal passa pela cidade.'];
  test.each([['A ponte foi aberta em 1932 [1].', true], ['A ponte mede 1250 metros [1].', true], ['A ponte foi aberta em 1932.', false], ['A ponte foi aberta em 1932 [3].', false], ['Aberta em 1933 [1].', false],
    ['A ponte mede 1250 metros [2].', false], ['Elefantes dançam alegremente durante tempestades solares [1].', false]])('%s → %s', (a, ok) => expect(verify(a as string, ev, 'a ponte').ok).toBe(ok));
});
describe('recuperação', () => {
  test('RRF premia quem aparece bem nas duas listas', () => { const r = rrf([[1, 2, 3], [2, 4, 1]]); expect([...r].sort((a, b) => b[1] - a[1])[0]![0]).toBe(2); });
  test('a consulta FTS não aceita operadores do usuário', () => { expect(ftsQuery('foo" OR title:* NEAR(x) -bar')).not.toMatch(/title:|NEAR\(|-/); expect(ftsQuery('o que é')).toBe(''); });
  test('vetores somam candidatos que o texto não acha e param quando a cota acaba', async () => {
    const row = { id: 7, title: 'Automóvel', body: 'Veículo com motor usado para transporte.', confidence: 0.8, expires_at: null, status: 'active' }; let allow = true;
    const st = (sql: string) => ({ bind: () => st(sql), run: async () => ({}), first: async () => null, all: async () => ({ results: /INTO quota/.test(sql) ? (allow ? [{ used: 1 }] : []) : /knowledge_fts/.test(sql) ? [] : [row] }) }) as any;
    const e: any = { DB: { prepare: st }, AI: { run: async () => ({ data: [[0.1, 0.2]] }) }, VECTORS: { query: async () => ({ matches: [{ id: '7', score: 0.9 }, { id: '9', score: 0.1 }] }) } };
    expect((await search(e, { 'limits.neurons_per_day': '100' }, 'veículo motor', 3)).map((h) => h.id)).toEqual([7]);
    allow = false; expect(await search(e, { 'limits.neurons_per_day': '100' }, 'veículo motor', 3)).toEqual([]);
  });
});
describe('pesquisa', () => {
  test.each([['qual a capital da França?', 'P36', 'franca'], ['quantos habitantes tem o Brasil', 'P1082', 'brasil'], ['quando nasceu Machado de Assis', 'P569', 'machado de assis'], ['qual é a data de nascimento de Santos Dumont', 'P569', 'santos dumont']])('%s', (q, p, s) => expect(relation(q)).toMatchObject({ property: p, subject: s }));
  test.each(['população do Brasil em 1950', 'capital de giro de uma empresa no Brasil', 'quem inventou o avião', 'primeira capital do Brasil'])('não força relação: %s', (q) => expect(relation(q)).toBeNull());
  test('termos sem palavras de enchimento', () => expect(terms('O que é a fotossíntese?')).toBe('fotossintese'));
  test('só destinos da lista, sempre https', async () => { for (const u of ['http://pt.wikipedia.org/', 'https://169.254.169.254/', 'https://localhost/', 'https://pt.wikipedia.org.mau.exemplo/', 'https://x@pt.wikipedia.org/', 'https://pt.wikipedia.org:8443/']) await expect(egress(u)).rejects.toThrow('destino'); });
  test('licenças', () => { for (const l of ['CC BY-SA 4.0', 'CC0 1.0']) expect(licenseOk(l)).toBe(true); for (const l of ['CC BY-NC 4.0', 'CC BY-ND 4.0', '', 'desconhecida']) expect(licenseOk(l)).toBe(false); });
});
describe('planejamento e contexto', () => {
  test('continuação', () => { expect(resolve('e a da Alemanha?', [{ role: 'user', text: 'qual a capital da França?' }]).question).toBe('qual a capital da Alemanha'); expect(resolve('por que ele fez isso?', [{ role: 'user', text: 'quem foi Dom Pedro?' }]).contextual).toBe(true); expect(resolve('o que é zinco?', []).contextual).toBe(false); });
  test('divisão', () => { expect(splitQuestions('O que é zinco? Quem foi Zumbi?')).toHaveLength(2); expect(splitQuestions('Sério? Quem foi Zumbi?')).toHaveLength(2); expect(splitQuestions('Ele disse "por quê?" e saiu')).toHaveLength(1); });
  test('trecho que responde sozinho', () => {
    expect(answersAlone('o que é fotossíntese', page('Fotossíntese'))).toBe(true); expect(answersAlone('quem foi Zumbi dos Palmares', page('Zumbi dos Palmares'))).toBe(true);
    expect(answersAlone('por que o céu é azul', page('Céu azul'))).toBe(false); expect(answersAlone('capital da França', page('França'))).toBe(false); expect(answersAlone('quando acabou a segunda guerra', page('Segunda guerra'))).toBe(false); expect(answersAlone('o que é guerra', page('Segunda Guerra Mundial'))).toBe(false);
  });
});
describe('custo e acesso', () => {
  test('nenhum provedor pago tem modelo nem endereço', () => { for (const p of PROVIDERS.filter((x) => x.billing === 'paid')) { expect(p.models).toEqual([]); expect(p.endpoint).toBeUndefined(); expect(isPaidSwitch(`provider.${p.id}.enabled`, 'on')).toBe(true); } });
  test('demora acima da última faixa nunca aparece menor do que foi', () => { const c = (ms: number, n: number) => ({ le: latencyBucket(ms), n }); expect(percentile([c(10, 980), c(90_000, 20)], 0.99)).toBe(120_000); expect(latencyBucket(400_000)).toBe(OVER); });
  test('percentis', () => { const c = [{ le: 50, n: 90 }, { le: 500, n: 9 }, { le: 5000, n: 1 }]; expect([percentile(c, 0.5), percentile(c, 0.95), percentile(c, 1), percentile([], 0.5)]).toEqual([50, 500, 5000, 0]); });
  test('TOTP aceita a janela e recusa o resto', async () => { const s = 'JBSWY3DPEHPK3PXP', t = 1_800_000_000_000; expect(await totpStep(s, totp(s, t), t)).toBe(t / 30_000); expect(await totpStep(s, totp(s, t - 30_000), t)).not.toBeNull(); expect(await totpStep(s, totp(s, t - 120_000), t)).toBeNull(); });
  test('SSE cortado no meio de um caractere', async () => { const b = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"ação"}}]}\n\ndata: {"response":"!"}\n\ndata: [DONE]\n'); const out: string[] = [];
    expect(await readSse(new ReadableStream({ start(c) { for (const x of b) c.enqueue(Uint8Array.of(x)); c.close(); } }), (d) => out.push(d))).toBe('ação!'); expect(out).toEqual(['ação', '!']); });
});

test('definição completa não herda o assunto anterior; continuação herda', () => {
  const h = [{ role: 'user' as const, text: 'anota: comprar café' }]; for (const q of ['o que é fotossíntese?', 'O que são vulcões?', 'quem foi Einstein?']) expect(resolve(q, h).contextual, q).toBe(false); for (const q of ['quem foi ele?', 'o que é isso?', 'por quê?', 'qual a altura?', 'e no Japão?']) expect(resolve(q, h).contextual, q).toBe(true);
});
test('"ir lá" segue o lugar da conversa', () => {
  const h = [{ role: 'user' as const, text: 'qual a capital do Haiti?' }, { role: 'assistant' as const, text: 'Porto Príncipe.' }];
  for (const q of ['Quantos tá a passagem pra ir lá', 'faz frio para lá?']) { const r = resolve(q, h); expect(r.contextual || /haiti/i.test(r.question), q).toBe(true); }
  expect(resolve('o que é fotossíntese?', h).contextual).toBe(false);
});
