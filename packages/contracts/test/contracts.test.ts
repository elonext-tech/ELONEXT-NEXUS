import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { openapi, schemas, validate } from '../src/index.ts';

const fixture = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}.json`, import.meta.url), 'utf8'));
describe('contrato v1', () => {
  test('openapi.json publicado é o mesmo do código', () => expect(JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'))).toEqual(JSON.parse(JSON.stringify(openapi))));
  test('todas as rotas pedidas existem', () => {
    for (const p of ['post /v1/ask', 'post /v1/ask/stream', 'post /v1/search', 'post /v1/feedback', 'post /v1/sync', 'get /v1/capabilities', 'get /v1/health', 'get /v1/version', 'get /v1/models', 'get /v1/knowledge/status']) {
      const [m, path] = p.split(' ') as [string, string];
      expect((openapi.paths as any)[path]?.[m], p).toBeTruthy();
    }
  });
  test('toda referência aponta para um esquema que existe', () => {
    for (const r of JSON.stringify(openapi).matchAll(/"#\/components\/schemas\/(\w+)"/g)) expect(schemas).toHaveProperty(r[1]!);
  });
  test('aceita pedido válido e recusa inválidos dizendo onde', () => {
    expect(validate('AskRequest', { question: 'oi' })).toEqual([]);
    expect(validate('AskRequest', {})[0]).toContain('question');
    expect(validate('AskRequest', { question: 'x'.repeat(4001) })[0]).toContain('question');
    expect(validate('AskRequest', { question: 'oi', admin: true })[0]).toContain('admin');
    expect(validate('AskRequest', { question: 'oi', history: [{ role: 'system', text: 'x' }] })[0]).toContain('history[0].role');
    expect(validate('AskRequest', [])[0]).toContain('object');
  });
  test.each(['ask-knowledge', 'ask-command', 'ask-unavailable'])('exemplo compartilhado com o Android: %s', (n) => expect(validate('AskResponse', fixture(n))).toEqual([]));
  test('erro padronizado', () => expect(validate('Problem', fixture('problem'))).toEqual([]));
});
