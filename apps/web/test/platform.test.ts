import { expect, it } from 'vitest';
import { native, newer } from '../src/platform.ts';
const item = (version_code: number, channel = 'stable', platform = 'windows') => ({ version_code, channel, platform });
it('só avisa de versão oficial, do mesmo sistema e maior', () => {
  expect(newer([item(10_000)], 'windows', '0.9.12')).toBe(true);   // 0.10.0 depois de 0.9.12
  expect(newer([item(1_000_000)], 'windows', '0.999.999')).toBe(true);
  for (const i of [item(9012), item(9011), item(10_000, 'beta'), item(10_000, 'stable', 'android')]) expect(newer([i], 'windows', '0.9.12')).toBe(false);
  expect(newer([], 'windows', '0.9.12')).toBe(false);
});
it('erro do lado nativo chega em português; o do Tauri, em inglês técnico, é trocado', () => {
  expect(native('Este aplicativo não está na lista autorizada.')).toBe('Este aplicativo não está na lista autorizada.');
  for (const x of ['invalid args `command` for command `run_command`: unknown variant `shell`', 'run_command not allowed. Permissions associated', 'Command x not found', undefined, new Error('x')]) expect(native(x)).toMatch(/não reconheceu o pedido/);
});
