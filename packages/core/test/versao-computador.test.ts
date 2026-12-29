import { expect, test } from 'vitest';
import { next } from '../../../scripts/versao-computador.ts';
test('a versão do computador sobe sozinha e nunca repete', () => { expect(next('0.1.0', [])).toEqual([0, 1, 0]); expect(next('0.1.0', [1000, 1001])).toEqual([0, 1, 2]); expect(next('0.1.0', [1999])).toEqual([0, 2, 0]); expect(next('0.999.999', [999_999])).toEqual([1, 0, 0]); });
