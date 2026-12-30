import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from 'vitest';
import { digestStep } from '../src/digest.ts';
test('somar em etapas dá a mesma soma que somar de uma vez, em qualquer tamanho', () => {
  for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 5000, 70_001]) for (const step of [64, 4096]) {
    const b = randomBytes(size); let s: number[] | null = null, at = 0; for (; at + step < size; at += step) s = digestStep(s, b.subarray(at, at + step)) as number[];
    expect(digestStep(s, b.subarray(at), size), `${size}/${step}`).toBe(createHash('sha256').update(b).digest('hex'));
  }
});
