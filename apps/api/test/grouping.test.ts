import { createHash } from 'node:crypto';
import { afterEach, describe, expect, test } from 'vitest';
import { rank, signals, skillOf, windowOf, type Candidate, type Signal } from '../src/router.ts';
import { edgeError } from '../src/providers.ts';
import { Nexus, chat, empty, wiki } from './harness.ts';
let n: Nexus; afterEach(() => n?.stop());
const flag = (k: string, v: string) => n.sql('INSERT INTO flags(key,value) VALUES(?,?)', k, v), poem = 'escreve um poema sobre o mar';
/** A linha da conta guarda dia, minuto e quantas no minuto. */
const ASKS = "SELECT substr(bucket,5) account_id,used/100000000 day_used,used%10000 minute_used FROM quota WHERE bucket LIKE 'ask:%'";
const until = async (ok: () => Promise<boolean>) => { for (let i = 0; i < 60; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('não chegou'); };

describe('gravações juntas', () => {
  test('a linha do dia guarda só a janela de agora e a anterior; o resto do dia continua', async () => {
    n = await Nexus.start(); const a = await n.device(), slot = windowOf(), old = (slot + 40) % 48;
    await n.sql('INSERT OR REPLACE INTO measures(day,body) VALUES(?,?)', Math.floor(Date.now() / 86_400_000), JSON.stringify({ [`now.groq.${old}.ok`]: 7, [`now.groq.${slot}.ok`]: 3, 'provider.groq.ok': 10 }));
    await n.ask(a.token, 'liga a lanterna'); await until(async () => (await n.sql(`SELECT COUNT(*) n FROM metric_days WHERE name='now.groq.${old}.ok'`))[0].n === 0);
    expect((await n.sql(`SELECT value FROM metric_days WHERE name IN ('now.groq.${slot}.ok','provider.groq.ok') ORDER BY value`)).map((r) => r.value)).toEqual([3, 10]);
  });
  test('uma linha por conta guarda o minuto e o dia; o limite do minuto não deixa passar a mais, nem em paralelo', async () => {
    n = await Nexus.start(); const a = await n.device(), b = await n.device(); await flag('limits.ask_per_minute', '5');
    const left = 60_000 - Date.now() % 60_000; if (left < 5_000) await new Promise((r) => setTimeout(r, left + 50));   // o minuto não pode virar no meio
    const all = await Promise.all(Array.from({ length: 12 }, () => n.ask(a.token, 'liga a lanterna'))); expect(all.filter((r) => r.status === 200)).toHaveLength(5); expect(all.filter((r) => r.json.code === 'rate_limited')).toHaveLength(7);
    expect(await n.sql(ASKS)).toEqual([{ account_id: a.account_id, minute_used: 5, day_used: 5 }]); expect((await n.sql("SELECT used FROM quota WHERE bucket='global'"))[0].used).toBe(5); expect((await n.ask(b.token, 'liga a lanterna')).status).toBe(200);
  });
  test('minuto novo zera só o minuto; dia cheio diz que a cota acabou; o total de todas as contas também vale', async () => {
    n = await Nexus.start(); const { token } = await n.device(); await flag('limits.ask_per_day', '3'); for (let i = 0; i < 2; i++) await n.ask(token, 'liga a lanterna'); await n.sql("UPDATE quota SET used=used-10000 WHERE bucket LIKE 'ask:%'");
    expect((await n.ask(token, 'liga a lanterna')).status).toBe(200); expect(await n.sql(ASKS)).toMatchObject([{ minute_used: 1, day_used: 3 }]); const r = await n.ask(token, 'liga a lanterna'); expect(r.json.code).toBe('quota_exhausted');
    await n.sql("UPDATE quota SET used=4500 WHERE bucket='global'"); expect((await n.ask((await n.device()).token, 'liga a lanterna')).json.code).toBe('quota_exhausted');
  });
  test('os contadores do dia somam numa linha só, e o painel lê a mesma conta de antes', async () => {
    n = await Nexus.start(); const { token } = await n.device(), h = await n.admin(); await Promise.all(Array.from({ length: 6 }, () => n.ask(token, 'liga a lanterna'))); await n.sql("INSERT INTO metrics(day,name,value) VALUES(?,'route.local',4)", Math.floor(Date.now() / 86_400_000));
    await until(async () => (await n.sql("SELECT SUM(value) v FROM metric_days WHERE name='route.local'"))[0].v === 10); expect((await n.sql('SELECT COUNT(*) n FROM measures'))[0].n).toBe(1); expect((await n.call('GET', '/admin/v1/overview', undefined, { headers: h })).json.asks_today).toBe(10);
  });
  test('chave usada na versão anterior da central ainda responde igual, na pergunta e na sincronização', async () => {
    n = await Nexus.start(); const { token, account_id } = await n.device(), k = { 'idempotency-key': 'velha' }, q = { question: 'liga a lanterna' }, s = { since: 0, changes: [] }, put = (path: string, body: object) => n.sql('INSERT INTO idempotency(key,body_hash,response,expires_at) VALUES(?,?,?,?)', `${account_id}|${path}|velha`, createHash('sha256').update(JSON.stringify(body)).digest('hex'), '{"id":"antiga"}', Math.floor(Date.now() / 1000) + 3600);
    await put('/v1/ask', q); await put('/v1/sync', s); for (const [p, b] of [['/v1/ask', q], ['/v1/sync', s]] as const) { const r = await n.call('POST', p, b, { token, headers: k }); expect(r.headers.get('idempotent-replay'), p).toBe('true'); expect(r.json.id).toBe('antiga'); }
    expect((await n.call('POST', '/v1/ask', { question: 'desliga a lanterna' }, { token, headers: k })).status).toBe(409); expect((await n.sql('SELECT COUNT(*) n FROM replays'))[0].n).toBe(0); await n.sql('UPDATE idempotency SET expires_at=1'); expect((await n.call('POST', '/v1/ask', q, { token, headers: k })).json.id).not.toBe('antiga');
  });
  test('comando repetido com a mesma chave devolve a mesma resposta; corpo diferente é conflito', async () => {
    n = await Nexus.start(); const { token } = await n.device(), k = { 'idempotency-key': 'k1' }, a = await n.ask(token, 'liga a lanterna', {}, k), b = await n.ask(token, 'liga a lanterna', {}, k); expect(b.json.id).toBe(a.json.id); expect(b.headers.get('idempotent-replay')).toBe('true'); expect((await n.ask(token, 'desliga a lanterna', {}, k)).status).toBe(409);
    expect((await n.sql('SELECT COUNT(*) n FROM replays'))[0].n).toBe(1); const other = await n.device(); expect((await n.ask(other.token, 'desliga a lanterna', {}, k)).status).toBe(200);
  });
});

describe('escolha do modelo', () => {
  const c = (id: string, quality: number, more: object = {}, p: object = {}): Candidate => ({ p: { id, edge: false, ...p } as any, m: { id, quality, ...more } as any }), order = (l: Candidate[], hard: boolean, skill: any = null, s: Record<string, Signal> = {}) => rank(l, hard, skill, new Map(Object.entries(s))).map((x) => x.p.id);
  const list = [c('a', 0.8), c('b', 0.78, { good: ['code'] }), c('borda', 0.7, { neurons: [9000, 27000] }, { edge: true })];
  test('sem medição, vale o registro: a borda no fácil, o melhor no difícil', () => { expect(order(list, false)[0]).toBe('borda'); expect(order(list, true)[0]).toBe('a'); });
  test('especialidade desempata; demora e falha medidas mudam a ordem; poucas chamadas não', () => {
    expect(order(list, true, 'code')[0]).toBe('b'); expect(order(list, true, null, { a: { calls: 20, fail: 0, ms: 5000 } })[0]).toBe('b'); expect(order(list, true, null, { a: { calls: 20, fail: 8, ms: 300 } }).at(-1)).toBe('a'); expect(order(list, true, null, { a: { calls: 3, fail: 3, ms: 9000 } })[0]).toBe('a');
  });
  test('falha antiga não pesa, falha de agora pesa, e resposta reprovada na conferência conta como falha', async () => {
    n = await Nexus.start(); const slot = Math.floor(Date.now() % 86_400_000 / 1_800_000), m = (day: Record<string, number>) => signals({ DB: {} as any, FLAGS_TTL_MS: '0' } as any, ['a'], Object.entries(day).map(([name, value]) => ({ name, value })), slot).then((x) => x.get('a')!);
    expect(await m({ 'provider.a.ok': 100, 'provider.a.fail': 90, [`now.a.${slot - 3}.fail`]: 90 })).toMatchObject({ calls: 0, fail: 0 }); expect(await m({ [`now.a.${slot}.ok`]: 6, [`now.a.${slot - 1}.fail`]: 2, [`now.a.${slot}.bad`]: 3 })).toMatchObject({ calls: 8, fail: 5 });
  });
  test('a forma do pedido diz a especialidade', () => { expect(skillOf('escreva uma função em python que ordena')).toBe('code'); expect(skillOf('compare gato e cachorro')).toBe('reason'); expect(skillOf('tenho 10 carros e vendi 3, quantos tenho?')).toBe('reason'); expect(skillOf('um poema', { creative: true })).toBe('write'); expect(skillOf('o que é isto', { image: true })).toBe('image'); expect(skillOf('oi')).toBeNull(); });
  test('a cota da Cloudflare é reconhecida', () => { expect(edgeError(new Error('4006: you have used up your daily free allocation of 10,000 neurons')).shared).toBe(true); expect(edgeError(new Error('timeout')).shared).toBe(false); });
  test('quem falhou descansa e o próximo responde; só um provedor é perguntado por vez', async () => {
    n = await Nexus.start({ AI: 'on', GROQ_API_KEY: 'a' }); const { token } = await n.device(); n.net = (u) => (u.hostname === 'api.groq.com' ? { status: 429, headers: { 'retry-after': '600' } } : u.hostname === 'ai.test' ? { json: { response: 'O mar canta baixo.' } } : empty);
    expect((await n.ask(token, 'compare e explique: ' + poem)).json.route).toBe('model'); n.calls = []; expect((await n.ask(token, poem + ' azul')).json.text).toContain('mar canta'); expect(n.calls).toEqual(['ai.test']);
  });
  test('cota da borda no fim: uma tentativa só, e os outros da borda nem são chamados', async () => {
    n = await Nexus.start({ AI: 'on' }); const { token } = await n.device(); n.net = (u) => (u.hostname === 'ai.test' ? { status: 500, json: { error: '4006: you have used up your daily free allocation of 10,000 neurons' } } : empty);
    expect((await n.ask(token, poem)).json.kind).toBe('unavailable'); expect(n.calls.filter((x) => x === 'ai.test')).toHaveLength(1);
  });
});

describe('resposta com fonte, frase a frase', () => {
  const ask = async (parts: string[]) => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device();
    n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? wiki('Osmose', 'Osmose é a passagem de água por uma membrana semipermeável. A água vai do meio menos concentrado para o mais concentrado, e isso equilibra as células.') : u.hostname === 'api.groq.com' ? { sse: parts.map((content) => ({ choices: [{ delta: { content } }] })) } : empty);
    const r = await n.call('POST', '/v1/ask/stream', { question: 'por que a osmose equilibra as células?' }, { token }), ev = r.text.trim().split('\n\n').map((b) => ({ event: b.match(/^event: (.*)$/m)![1]!, data: JSON.parse(b.match(/^data: (.*)$/m)![1]!) }));
    let shown = ''; for (const e of ev) if (e.event === 'delta') shown += e.data.text; else if (e.event === 'replace') shown = e.data.text; return { ev, shown, done: ev.at(-1)!.data };
  };
  test('a primeira frase sai antes do fim e o que ficou na tela é a resposta', async () => {
    const { ev, shown, done } = await ask(['Na osmose, a água passa por uma membrana semipermeável [1]. ', 'A água vai do meio menos concentrado ', 'para o mais concentrado [1].']); expect(done).toMatchObject({ route: 'model', verified: true });
    expect(ev.filter((e) => e.event === 'delta')).toHaveLength(2); expect(ev.some((e) => e.event === 'replace')).toBe(false); expect(shown).toBe(done.text);
  });
  test('resposta reprovada fica anotada contra o provedor na janela de agora', async () => {
    await ask(['Isso acontece em 93 segundos [1]. ', 'Fim da explicação da membrana [1].']); await until(async () => (await n.sql("SELECT COUNT(*) n FROM metric_days WHERE name LIKE 'now.groq.%.bad'"))[0].n === 1);
  });
  test('número inventado no meio não aparece, e o que já saiu é trocado pelo trecho da fonte', async () => {
    const { ev, shown, done } = await ask(['Na osmose, a água passa por uma membrana semipermeável [1]. ', 'Isso acontece em 93 segundos [1]. ', 'Fim da explicação da membrana [1].']);
    expect(ev.filter((e) => e.event === 'delta').map((e) => e.data.text).join()).not.toContain('93'); expect(ev.some((e) => e.event === 'replace')).toBe(true); expect(shown).toBe(done.text); expect(done.text).not.toContain('93');
  });
});

describe('uma conta nunca alcança a outra, e o que é pessoal não vira conhecimento', () => {
  const COLLECTIVE = ['knowledge', 'answers', 'knowledge_history', 'reviews'], shared = async () => { let all = ''; for (const t of COLLECTIVE) all += JSON.stringify(await n.sql(`SELECT * FROM ${t}`)); const kv = await n.mf.getKVNamespace('HOT'); for (const k of (await kv.list()).keys) all += k.name + await kv.get(k.name); return all; };
  const PERSONAL = ['meu nome é Jacinta Verdugo e moro na Rua das Acácias 42, o que é osmose?', 'minha senha do banco é girassol77, como troco?', 'meu telefone é (11) 98765-4321, o que é osmose?', 'sou diabética e tomo metformina, o que eu faço?', 'Fui diagnosticada com lúpus na Clínica Acácias, e agora?', 'jacinta.verdugo@exemplo.com, o que é osmose?'];
  test('nem pedindo para compartilhar: dado pessoal na pergunta, na conversa, no anexo ou na avaliação fica fora do que é de todos', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(); n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? wiki('Osmose', 'Osmose é a passagem de água por uma membrana semipermeável.') : u.hostname === 'api.groq.com' ? chat('Procure o serviço oficial.') : empty);
    await n.call('PATCH', '/v1/account', { share_default: true }, { token });
    for (const q of PERSONAL) { const r = await n.ask(token, q, { share: true, history: [{ role: 'user', text: 'eu sou a Jacinta Verdugo' }] }); expect(r.status, q).toBe(200); expect(r.json.learned, q).toBe(false); await n.call('POST', '/v1/feedback', { answer_id: r.json.id, verdict: 'wrong', question: q, text: 'Jacinta Verdugo, (11) 98765-4321', comment: q }, { token }); }
    await n.ask(token, 'resume este arquivo', { share: true, attachments: [{ type: 'text', name: 'jacinta.txt', data: 'Jacinta Verdugo, CPF 529.982.247-25' }] }); expect(await shared()).not.toMatch(/Jacinta|Verdugo|Ac[aá]cias|girassol77|98765|metformina|529\.982/i);
  });
  test('sem o consentimento desta pergunta, o texto dela não fica guardado, mesmo com o padrão da conta ligado', async () => {
    n = await Nexus.start(); const { token } = await n.device(); n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? wiki('Osmose', 'Osmose é a passagem de água por uma membrana semipermeável.') : empty); await n.call('PATCH', '/v1/account', { share_default: true }, { token });
    await n.ask(token, 'o que é osmose?'); expect(await n.sql('SELECT question FROM answers')).toEqual([{ question: null }]); await n.sql('DELETE FROM answers'); await n.ask(token, 'o que é osmose?', { share: true }); expect((await n.sql('SELECT question FROM answers'))[0].question).toContain('osmose');
  });
  test('nota, aparelho, operação, exportação e resposta repetida de uma conta não respondem à outra', async () => {
    n = await Nexus.start(); const a = await n.device(), b = await n.device(), k = { 'idempotency-key': 'mesma' }; await n.call('POST', '/v1/sync', { since: 0, changes: [{ collection: 'note', id: 'n1', base_rev: 0, data: { text: 'o nome da minha mãe é Jacinta' } }] }, { token: a.token });
    const id = 'op-' + 'a'.repeat(20); await n.call('PATCH', '/v1/account', { sync_operations: true }, { token: a.token }); await n.call('PATCH', '/v1/account', { sync_operations: true }, { token: b.token }); expect((await n.call('POST', '/v1/operations', { id, title: 'Abrir', command: { name: 'open_app', args: {} } }, { token: a.token })).status).toBe(200);
    const mine = await n.ask(a.token, 'qual o nome da minha mãe?', {}, k), theirs = await n.ask(b.token, 'qual o nome da minha mãe?', {}, k); expect(mine.json.text).toContain('Jacinta'); expect(theirs.text).not.toContain('Jacinta'); expect(theirs.headers.get('idempotent-replay')).toBeNull();
    for (const p of ['/v1/account/export', '/v1/devices', '/v1/operations']) expect((await n.call('GET', p, undefined, { token: b.token })).text, p).not.toMatch(new RegExp(`Jacinta|${a.device_id}|${id}|${a.account_id}`)); expect((await n.call('POST', '/v1/sync', { since: 0 }, { token: b.token })).text).not.toContain('Jacinta');
    expect((await n.call('DELETE', '/v1/devices/' + a.device_id, undefined, { token: b.token })).status).toBe(404); expect((await n.call('POST', '/v1/operations/' + id, { state: 'canceled' }, { token: b.token })).status).toBe(404); expect(await shared()).not.toContain('Jacinta');
  });
  test('apagar a conta leva os contadores dela e não toca nos da outra', async () => {
    n = await Nexus.start(); const a = await n.device(), b = await n.device(); for (const x of [a, b]) await n.ask(x.token, 'liga a lanterna', {}, { 'idempotency-key': 'z' }); expect((await n.call('DELETE', '/v1/account', undefined, { token: a.token })).status).toBe(200);
    expect(await n.sql(ASKS)).toMatchObject([{ account_id: b.account_id }]); const keys = (await n.sql('SELECT key FROM replays')).map((x) => x.key).join(); expect(keys).not.toContain(a.account_id); expect(keys).toContain(b.account_id);
  });
});
test('Gemini ligado e aceito vem primeiro; falhando, dá a vez', async () => {
  const { PROVIDERS } = await import('../src/registry.ts'), { rank } = await import('../src/router.ts'), of = (id: string) => { const p = PROVIDERS.find((x) => x.id === id)!; return { p, m: p.models[0]! }; }, list = [of('cloudflare'), of('groq'), of('gemini')];
  for (const hard of [true, false]) expect(rank(list, hard, null, new Map())[0]!.p.id).toBe('gemini');
  expect(rank(list, true, null, new Map([['gemini', { calls: 10, fail: 8, ms: 900 }]]))[0]!.p.id).toBe('groq');
});
