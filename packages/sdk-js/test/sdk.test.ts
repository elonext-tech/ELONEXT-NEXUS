import { afterAll, beforeAll, expect, test } from 'vitest';
import { Nexus, SECRETS, chat, empty, wiki } from '../../../apps/api/test/harness.ts';
import { NexusClient, NexusError, memoryToken } from '../src/index.ts';
let n: Nexus; beforeAll(async () => { n = await Nexus.start(); n.net = (u) => u.hostname === 'pt.wikipedia.org' ? wiki('Fotossíntese', 'A fotossíntese é o processo pelo qual plantas convertem luz em energia química.') : empty; void chat; }); afterAll(() => n.stop());
const via = (h: Record<string, string> = {}) => ((u: string, i: any) => n.mf.dispatchFetch(u, { ...i, headers: { ...i.headers, 'cf-connecting-ip': '10.9.' + Math.floor(Math.random() * 250) + '.1', ...h } })) as unknown as typeof fetch;
const client = async () => { const c = new NexusClient({ base: 'https://nexus.test', token: memoryToken(), fetch: via() }); await c.register({ platform: 'linux', invite: SECRETS.INVITE_CODE }); return c; };

test('cadastro, pergunta em partes, pesquisa e avaliação contra a central real', async () => {
  const c = await client(), seen: string[] = []; let text = '';
  const a = await c.ask({ question: 'o que é fotossíntese?' }, { status: (s) => seen.push(s), delta: (s) => { text += s; }, replace: (s) => { text = s; } });
  expect(a.citations[0]?.source).toMatch(/Wikip/); expect(text).toBe(a.text); expect(seen.length).toBeGreaterThan(0);
  expect((await c.search('fotossíntese')).items).toHaveLength(1); await c.feedback(a.id, 'good');
});
test('outro aparelho entra pelo código; consentimentos e aparelhos', async () => {
  const c = await client(), { code } = await c.link(), d = new NexusClient({ base: 'https://nexus.test', token: memoryToken(), fetch: via() }); await d.register({ platform: 'web', link_code: code });
  expect((await d.account()).id).toBe((await c.account()).id); expect((await c.settings({ share_default: true })).settings.share_default).toBe(true); expect((await c.devices()).items).toHaveLength(2);
});
test('erros trazem código, texto e espera', async () => {
  const c = new NexusClient({ base: 'https://nexus.test', token: memoryToken(), fetch: via() }); await expect(c.register({ platform: 'web', invite: 'x' })).rejects.toMatchObject({ code: 'forbidden', status: 403, message: 'Convite inválido.' });
  const off = new NexusClient({ base: 'https://nexus.test', token: memoryToken(), fetch: (() => Promise.reject(new TypeError('x'))) as unknown as typeof fetch }); await expect(off.account()).rejects.toMatchObject({ code: 'offline' }); expect(new NexusError(0, 'offline', 'x')).toBeInstanceOf(Error);
});
test('credencial recusada é esquecida e avisada', async () => { const t = memoryToken('nxd_' + 'a'.repeat(43)); let out = 0; const c = new NexusClient({ base: 'https://nexus.test', token: t, fetch: via(), signedOut: () => { out++; } }); await expect(c.account()).rejects.toMatchObject({ code: 'unauthorized' }); expect(await t.load()).toBeNull(); expect(out).toBe(1); });
test('sincronização repete com a mesma chave quando a resposta se perde', async () => {
  const keys: string[] = []; let first = true; const real = via(), c = await client(), t = (c as any).o.token;
  const flaky = new NexusClient({ base: 'https://nexus.test', token: t, fetch: (async (u: string, i: any) => { keys.push(i.headers['idempotency-key']); const r = await real(u, i); if (first) { first = false; throw new TypeError('caiu'); } return r; }) as unknown as typeof fetch });
  const r = await flaky.sync(0, [{ collection: 'note', id: 'a', base_rev: 0, data: { text: 'oi' } }]); expect(r.conflicts).toEqual([]); expect(r.items[0]).toMatchObject({ id: 'a', rev: 1 }); expect(keys[0]).toBe(keys[1]);
});
test('resposta cortada é erro, e cancelar interrompe', async () => {
  const cut = new NexusClient({ base: 'https://nexus.test', token: memoryToken('nxd_x'), fetch: (async () => new Response('event: delta\ndata: {"text":"meia"}\n\n', { headers: { 'content-type': 'text/event-stream' } })) as unknown as typeof fetch }); await expect(cut.ask({ question: 'x' }, {})).rejects.toMatchObject({ code: 'incomplete' });
  const stop = new AbortController(); stop.abort(); await expect((await client()).ask({ question: 'x' }, {}, stop.signal)).rejects.toMatchObject({ code: 'cancelled' });
});
