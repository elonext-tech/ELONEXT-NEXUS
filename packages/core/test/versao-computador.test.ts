import { expect, test } from 'vitest';
import { next } from '../../../scripts/versao-computador.ts';
test('a versão do computador sobe sozinha e nunca repete', () => { expect(next('0.1.0', [])).toEqual([0, 1, 0]); expect(next('0.1.0', [100, 101])).toEqual([0, 1, 2]); expect(next('0.1.0', [199])).toEqual([0, 2, 0]); expect(next('0.99.99', [9999])).toEqual([1, 0, 0]); });
