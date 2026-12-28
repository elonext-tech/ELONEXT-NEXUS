import { expect, test } from 'vitest';
import { mood } from '../src/mood.ts';
const base = { ears: false, busy: false, online: true, fresh: false, pending: false, problem: false };
test('o robô segue o que acontece de verdade na conversa', () => {
  expect(mood(base)).toEqual({ state: 'idle', label: '' }); expect(mood({ ...base, ears: true }).state).toBe('listening'); expect(mood({ ...base, busy: true }).state).toBe('thinking');
  expect(mood({ ...base, fresh: true }).state).toBe('done'); expect(mood({ ...base, fresh: true, problem: true }).state).toBe('error'); expect(mood({ ...base, online: false }).state).toBe('offline');
});
test('depois do resultado, recolhe; o que espera confirmação não recolhe nem parece concluído', () => { expect(mood({ ...base, problem: true }).label).toBe(''); expect(mood({ ...base, pending: true }).state).toBe('confirm'); expect(mood({ ...base, pending: true, fresh: true }).state).toBe('confirm'); });
