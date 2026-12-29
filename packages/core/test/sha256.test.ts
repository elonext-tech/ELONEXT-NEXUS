import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from 'vitest';
import { Sha256 } from '../src/sha256.ts';
test('soma em fluxo igual à do sistema, com pedaços de qualquer tamanho', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000, 200_003]) { const b = randomBytes(n), h = new Sha256(); for (let i = 0; i < n;) { const k = Math.min(n - i, 1 + (i * 7) % 5000); h.update(b.subarray(i, i + k)); i += k; } expect(h.hex()).toBe(createHash('sha256').update(b).digest('hex')); }
});
