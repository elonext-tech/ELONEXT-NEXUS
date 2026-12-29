import { expect, test } from 'vitest';
import { forget } from '../src/knowledge.ts';
test('cota de remoções do KV esgotada não derruba o pedido, e fica registrada', async () => {
  const written: unknown[][] = [], st = { bind: (...p: unknown[]) => { written.push(p); return st; }, run: async () => ({ meta: {} }), all: async () => ({ results: [], meta: {} }), first: async () => null };
  const e = { HOT: { delete: async () => { throw new Error('limite de remoções'); } }, DB: { prepare: () => st, batch: async () => [] } } as any;
  await expect(forget(e, ['a', 'b'])).resolves.toBeUndefined(); expect(JSON.stringify(written)).toContain('2 cópia(s)');
});
