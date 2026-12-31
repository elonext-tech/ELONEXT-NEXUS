import { afterAll, beforeAll, expect, test } from 'vitest';
import { UPDATE } from '../src/updates.ts';
import { configure } from '../../../scripts/deploy.ts';
import { readFileSync } from 'node:fs';
import { Nexus, chat, empty } from './harness.ts';
let n: Nexus; const tick = async (): Promise<void> => { await (await n.mf.getWorker()).scheduled({ cron: '*/2 * * * *' } as any); }, log = () => n.sql("SELECT target,detail FROM audit WHERE action='atualização' ORDER BY id");
beforeAll(async () => { n = await Nexus.start({ DEPLOY_COMMIT: 'abcdef1'.padEnd(40, '0') }); }); afterAll(() => n.stop());
test('cada publicação é registrada uma vez, com o que mudou e o resultado, e a volta também', async () => {
  n.net = () => ({ status: 503 }); await tick(); await tick(); let rows = await log() as any[]; expect(rows.map((r) => r.target)).toEqual([UPDATE.id + ' abcdef1']);
  const d = JSON.parse(rows[0].detail); expect(d.resources).toEqual(UPDATE.resources); expect(rows[0].detail.length, 'a auditoria corta em mil caracteres').toBeLessThan(900); expect(d.checks.map((c: any) => [c.name, c.ok])).toEqual([['banco', true], ['previsão do tempo', false], ['notícias', false], ['cargos públicos', false]]); expect(d.back).toBe(false);
  await n.sql("INSERT INTO audit(at,actor,action,target,detail) VALUES(1,'central','atualização','outra','{\"resources\":[],\"checks\":[],\"back\":false}')"); await tick(); rows = await log() as any[]; expect(rows).toHaveLength(3); expect(JSON.parse(rows[2].detail).back).toBe(true);
});
test('a revisão publicada vem da Cloudflare, e só quando é uma revisão', () => {
  const c = (sha?: string) => configure(readFileSync('apps/api/wrangler.jsonc', 'utf8'), { d1: 'D', kv: 'K' }, [], { WORKERS_CI_COMMIT_SHA: sha }).vars.DEPLOY_COMMIT; expect(c('a'.repeat(40))).toBe('a'.repeat(40)); expect(c('x; rm')).toBeUndefined(); expect(c()).toBeUndefined();
});
test('com a chave do Gemini, a publicação o chama uma vez e conta se respondeu; a chave sozinha não vale como prova', async () => {
  for (const [text, ok, why] of [['42', true, undefined], ['não sei', false, 'errou a conta'], [429, false, 'HTTP 429']] as const) {
    n = await Nexus.start({ GEMINI_API_KEY: 'chave-de-teste-gemini' }); n.net = (u) => (u.hostname.startsWith('generativelanguage') ? (typeof text === 'number' ? { status: text, body: 'chave-de-teste-gemini' } : chat(text)) : empty); await tick(); await tick();
    expect((await n.call('GET', '/v1/capabilities')).json.update.checks.find((c: any) => c.name === 'Gemini')).toEqual({ name: 'Gemini', ok, ...(why ? { why } : {}) }); expect(n.calls.filter((c) => c.startsWith('generativelanguage'))).toHaveLength(1); await n.stop();
  }
});
