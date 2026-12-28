import { existsSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { AGENTS } from '../src/agents.ts';
const at = (p: string) => new URL('../../../' + p, import.meta.url);
test('os 40 papéis existem uma vez e nenhum é declarado pronto sem código e teste', () => {
  expect(AGENTS.map((a) => a.n)).toEqual([...Array(40)].map((_, i) => i + 1)); expect(new Set(AGENTS.map((a) => a.id)).size).toBe(40);
  for (const a of AGENTS) {
    if (a.status !== 'pending') { expect(existsSync(at(a.module)), `${a.id}: ${a.module}`).toBe(true); expect(statSync(at(a.module)).size, a.id).toBeGreaterThan(200); }
    if (a.status === 'implemented') expect(existsSync(at(a.test)), `${a.id}: ${a.test}`).toBe(true); else expect(a.note, a.id).toBeTruthy();
  }
});
