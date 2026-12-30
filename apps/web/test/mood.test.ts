import { expect, test } from 'vitest';
import { mood } from '../src/mood.ts';
const base = { ears: false, busy: false, doing: false, talking: false, online: true, fresh: false, pending: false, problem: false };
test('o robô segue o que acontece de verdade na conversa', () => {
  expect(mood(base)).toBe('idle'); expect(mood({ ...base, ears: true })).toBe('listening'); expect(mood({ ...base, busy: true })).toBe('thinking'); expect(mood({ ...base, busy: true, doing: true })).toBe('executing'); expect(mood({ ...base, talking: true, fresh: true })).toBe('speaking');
  expect(mood({ ...base, fresh: true })).toBe('done'); expect(mood({ ...base, fresh: true, problem: true })).toBe('error'); expect(mood({ ...base, online: false })).toBe('offline');
});
test('depois do resultado, recolhe; o que espera confirmação não recolhe nem parece concluído', () => { expect(mood({ ...base, problem: true })).toBe('idle'); expect(mood({ ...base, pending: true })).toBe('confirm'); expect(mood({ ...base, pending: true, fresh: true })).toBe('confirm'); });
test('entre o toque e o microfone aberto ele acorda, sem dizer que ouve', () => { expect(mood({ ...base, waking: true })).toBe('waking'); expect(mood({ ...base, waking: true, ears: true })).toBe('listening'); });
