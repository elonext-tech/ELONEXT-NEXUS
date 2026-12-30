import { expect, test } from 'vitest';
import type { Answer, Change, SyncResult } from '@nexus/sdk-js';
import { NexusError } from '@nexus/sdk-js';
import { memoryKv } from '../src/kv.ts';
import { coming } from '../src/diary.ts';
import { Store, openTasks } from '../src/store.ts';
import { Offline } from '../src/offline.ts';
/** Servidor de sincronização com a mesma regra da central: base_rev diferente vira conflito. */
class Server { rows = new Map<string, any>(); rev = 0; down = false;
  sync = async (since: number, changes: Change[] = []): Promise<SyncResult> => { if (this.down) throw new NexusError(0, 'offline', 'x'); const conflicts: any[] = [], rejected: any[] = [];
    for (const c of changes) { const k = c.collection + '/' + c.id, old = this.rows.get(k); if (JSON.stringify(c.data ?? '').includes('senha:')) { rejected.push({ id: c.id, reason: 'senha' }); continue; } if (old && old.rev !== c.base_rev) conflicts.push(old); else this.rows.set(k, { collection: c.collection, id: c.id, rev: ++this.rev, deleted: !!c.deleted, data: c.data, updated_at: 1 }); }
    return { rev: this.rev, more: false, items: [...this.rows.values()].filter((r) => r.rev > since), conflicts, rejected }; }; }
const answer = (o: Partial<Answer> = {}): Answer => ({ id: 'a', kind: 'answer', text: 'texto', language: 'pt', route: 'knowledge', confidence: 0.9, verified: true, direct: true, citations: [], learned: false, latency_ms: 1, ...o });

test('escreve sem conexão, sobrevive ao fechamento e envia depois', async () => {
  const kv = memoryKv(), s = new Server(), a = await Store.open(kv, s); s.down = true; await a.put('note', { text: 'comprar café' }); expect((await a.sync()).state).toBe('offline'); expect(a.pending).toBe(1);
  const b = await Store.open(kv, s); expect(b.list('note').map((x) => x.data.text)).toEqual(['comprar café']); s.down = false; expect((await b.sync()).state).toBe('ok'); expect(b.pending).toBe(0); expect(s.rows.size).toBe(1);
});
test('dois aparelhos mudam o mesmo item: nada se perde', async () => {
  const s = new Server(), a = await Store.open(memoryKv(), s), id = await a.put('note', { text: 'base' }); await a.sync(); const b = await Store.open(memoryKv(), s); await b.sync();
  await a.put('note', { text: 'do A' }, id); await b.put('note', { text: 'do B' }, id); await a.sync(); expect((await b.sync()).conflicts).toBe(1); await b.sync(); await a.sync();
  const text = (x: Store) => x.list('note').map((i) => i.data.text).sort(); expect(text(b)).toEqual(['do A', 'do B']); expect(text(a)).toEqual(text(b));
});
test('mudança feita durante o envio não some', async () => {
  const s = new Server(), real = s.sync; const a = await Store.open(memoryKv(), s), id = await a.put('note', { text: '1' }); s.sync = async (...p) => { const r = await real(...p); s.sync = real; await a.put('note', { text: '2' }, id); return r; };
  await a.sync(); expect(a.get('note', id)?.data.text).toBe('2'); expect(a.pending).toBe(1); await a.sync(); expect(s.rows.get('note/' + id).data.text).toBe('2'); expect(a.list('note')).toHaveLength(1);
});
test('apagar, item recusado e limpeza', async () => {
  const s = new Server(), a = await Store.open(memoryKv(), s), id = await a.put('task', { text: 'x', done: false }); await a.sync(); await a.remove('task', id); expect(a.list('task')).toEqual([]); await a.sync(); expect(s.rows.get('task/' + id).deleted).toBe(true);
  const bad = await a.put('note', { text: 'senha: 123' }); expect((await a.sync()).rejected).toEqual([{ id: bad, reason: 'senha' }]); expect(a.pending).toBe(0); expect(a.get('note', bad)?.local).toBe(true); await a.clear(); expect(a.list('note')).toEqual([]);
});
test('agenda e tarefas', async () => {
  const a = await Store.open(memoryKv(), new Server()); await a.put('event', { text: 'dentista', at: 200 }); await a.put('event', { text: 'reunião', at: 100 }); await a.put('event', { text: 'ontem', at: 10 }); expect(coming(a, 50).map((e) => e.i.data.text)).toEqual(['reunião', 'dentista']);
  const t = await a.put('task', { text: 'b', done: false }); await a.put('task', { text: 'c', done: true }); expect(openTasks(a).map((x) => x.id)).toEqual([t]);
});
test('sem conexão: conta, conversa, comando e resposta já conferida; nada é inventado', async () => {
  const o = await Offline.open(memoryKv()); await o.remember('O que é fotossíntese?', answer({ text: 'é...' })); await o.remember('privada', answer({ verified: false }));
  expect(o.answer('o que é fotossíntese')?.text).toBe('é...'); expect(o.answer('privada')).toBeNull(); expect(o.answer('quanto é 12 * 3?')?.text).toContain('36'); expect(o.answer('oi')?.kind).toBe('answer'); expect(o.answer('quem inventou o rádio?')).toBeNull();
  expect(o.answer('coloque um alarme para 7:30')?.command?.name).toBe('set_alarm');
});
test('respostas guardadas têm teto e validade', async () => {
  let t = 0; const o = await Offline.open(memoryKv(), { maxChars: 1000, now: () => t }); for (let i = 0; i < 20; i++) await o.remember('pergunta ' + i, answer({ text: 'x'.repeat(100) })); expect(o.size).toBeLessThanOrEqual(1000); expect(o.answer('pergunta 19')).not.toBeNull(); expect(o.answer('pergunta 0')).toBeNull(); t = 31 * 86_400_000; expect(o.answer('pergunta 19')).toBeNull();
});
test('conversa sem autorização nunca sai do aparelho; busca pessoal é local', async () => {
  const s = new Server(), a = await Store.open(memoryKv(), s); await a.put('conversation', { turns: [] }, 'c', true); await a.put('note', { text: 'O médico atende na terça' }); await a.sync(); expect([...s.rows.keys()].some((k) => k.startsWith('conversation'))).toBe(false); expect(a.list('conversation')).toHaveLength(1); expect(a.find('o que anotei sobre médicos?')).toHaveLength(1);
});
test('sem cofre no computador, o acesso vale só até fechar', async () => {
  const { vaultToken } = await import('../src/platform.ts'), broken = async () => { throw 'sem cofre'; }, a = vaultToken(broken as never); expect(await a.load()).toBeNull(); await a.save('nxd_x'); expect(await a.load()).toBe('nxd_x'); expect(await vaultToken(broken as never).load()).toBeNull();
});
test('mudou de conta: busca tudo de novo, larga o que era da outra e guarda o que ainda não foi enviado', async () => {
  const kv = memoryKv(), old = new Server(), s = await Store.open(kv, { sync: (a, b) => remote.sync(a, b) }); let remote = old; await s.put('note', { text: 'da conta antiga' }); await s.sync(); remote = new Server(); for (let i = 0; i < 1; i++) await remote.sync(0, [{ collection: 'note', id: 'n1', base_rev: 0, data: { text: 'da conta nova' } }]);
  old.down = true; await s.put('note', { text: 'ainda aqui' }); await s.adopt(); await s.sync(); const text = (x: Store) => x.list('note').map((i) => i.data.text).sort(); expect(text(s)).toEqual(['ainda aqui', 'da conta nova']); expect(text(await Store.open(kv, remote))).toEqual(['ainda aqui', 'da conta nova']);
});
test('memória pela conversa: guardar, corrigir o mesmo assunto, achar e apagar', async () => {
  const s = new Server(), a = await Store.open(memoryKv(), s); expect(await a.keep({ text: 'meu nome de teste é Atlas', about: 'nome teste' })).toBe('new'); expect(await a.keep({ text: 'meu nome de teste é Zênite', about: 'nome teste' })).toBe('changed'); await a.keep({ text: 'comprar pão' });
  expect(a.find('qual é o meu nome de teste?').map((i) => i.data.text)).toEqual(['meu nome de teste é Zênite']); expect(a.list('note')).toHaveLength(2); await a.sync(); const b = await Store.open(memoryKv(), s); await b.sync(); expect(b.find('meu nome de teste')).toHaveLength(1);
  const i = a.find('meu nome de teste')[0]!; await a.remove(i.collection, i.id); await a.sync(); await b.sync(); expect(a.find('qual é o meu nome de teste?')).toEqual([]); expect(b.find('qual é o meu nome de teste?')).toEqual([]);
});
test('resposta apontada como errada sai do aparelho; pedido incompleto vira pergunta mesmo sem rede', async () => {
  const o = await Offline.open(memoryKv()); await o.remember('o que é zinco?', answer()); await o.forget('O que é zinco'); expect(o.answer('o que é zinco?')).toBeNull(); expect(o.answer('Cria um conta')?.text).toMatch(/\?/);
  expect(o.answer('faz um resumo', true)).toBeNull();
});
