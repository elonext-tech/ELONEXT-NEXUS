import { describe, expect, test } from 'vitest';
import { NexusError, type Operation } from '@nexus/sdk-js';
import { Operations } from '../src/operations.ts';
/** Central de mentira, com a mesma regra de um executor por vez. */
function central() {
  const db = new Map<string, Operation>(); let rev = 0; const log: string[] = []; let fail = 0;
  const put = (o: Operation) => { const n = { ...o, rev: ++rev, updated_at: rev }; db.set(o.id, n); return n; }, as = (me: string) => ({
    operations: async (since = 0) => { const items = [...db.values()].filter((o) => o.rev > since); return { rev: Math.max(since, ...items.map((o) => o.rev)), more: false, items }; },
    createOperation: async (b: any) => { log.push('create'); const old = db.get(b.id); const o = old ?? put({ ...b, origin: me, state: 'queued', attempts: 0, rev: 0, created_at: 0, updated_at: 0 }); if (fail-- > 0) throw new NexusError(0, 'offline', 'Sem conexão'); return o; },
    changeOperation: async (id: string, b: any) => { const o = db.get(id)!; log.push(b.state); if (b.state === 'claim') { if (o.state !== 'queued') throw new NexusError(409, 'conflict', 'Outro aparelho já está com esta operação.'); return { ...put({ ...o, state: 'running', executor: me, attempts: o.attempts + 1 }), lease: 'l' }; } return put({ ...o, state: b.state, ...(b.result ? { result: b.result } : {}) }); },
  }); return { as, log, db, put, failNext: () => { fail = 1; } };
}
const cmd = { name: 'open_app', args: { app: 'whatsapp' } };
describe('operações na tela', () => {
  test('pedido chega ao outro, que executa uma vez e devolve o resultado real', async () => {
    const c = central(), phone = new Operations(c.as('a')), pc = new Operations(c.as('b')); await phone.send('Abrir o WhatsApp', cmd); await pc.refresh(); expect(phone.incoming('a', () => true)).toEqual([]); expect(pc.incoming('b', () => false)).toEqual([]); const [o] = pc.incoming('b', () => true);
    expect(await pc.execute(o!, async () => 'Abri.')).toMatchObject({ state: 'done', result: 'Abri.' }); await phone.refresh(); expect(phone.list()[0]).toMatchObject({ state: 'done', result: 'Abri.' });
    let ran = false; await expect(pc.execute(o!, async () => { ran = true; return 'x'; })).rejects.toThrow('Outro aparelho'); expect(ran).toBe(false);
  });
  test('falha e comando sem suporte nunca viram concluída', async () => { const c = central(), a = new Operations(c.as('a')); const x = await a.send('X', cmd), y = await a.send('Y', cmd); expect(await a.execute(x, async () => null)).toMatchObject({ state: 'failed' }); expect(await a.execute(y, async () => { throw 'Não encontrei o programa.'; })).toMatchObject({ state: 'failed', result: 'Não encontrei o programa.' }); });
  test('resposta perdida no envio não duplica', async () => { const c = central(), a = new Operations(c.as('a')); c.failNext(); await a.send('X', cmd); expect(c.db.size).toBe(1); expect(c.log).toEqual(['create', 'create']); });
  test('pela fala: estado, cancelar, tentar de novo e continuar', async () => {
    const c = central(), a = new Operations(c.as('a')); expect(await a.speak('status')).toBe('Nada em andamento.'); expect(await a.speak('cancel')).toContain('nada em andamento'); expect(await a.speak('resume')).toContain('nada parado'); const o = await a.send('Abrir o WhatsApp.', cmd); expect(await a.speak('status')).toBe('- Abrir o WhatsApp: na fila');
    await a.send('Ligar', cmd); expect(await a.speak('cancel')).toContain('Qual você quer cancelar?'); expect(c.log).not.toContain('canceled'); await a.cancel(a.open()[0]!); expect(await a.speak('cancel')).toContain('Cancelada'); expect(await a.speak('retry')).toContain('nada que tenha falhado');
    c.put({ ...c.db.get(o.id)!, state: 'paused' }); expect(await a.speak('resume')).toBe('De volta à fila: Abrir o WhatsApp.'); expect(c.db.get(o.id)!.state).toBe('queued');
  });
});
