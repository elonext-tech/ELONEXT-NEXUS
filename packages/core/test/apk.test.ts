import { describe, expect, test } from 'vitest';
import { readApk } from '../src/apk.ts';
import { CERT, apk, sha, type Fake } from './apk-build.ts';
const read = (b: Buffer) => readApk(async (at, n) => new Uint8Array(b.subarray(at, at + n)), b.length), of = (f?: Fake) => read(apk(f));
describe('leitura do APK', () => {
  test('pacote, versão, Android mínimo, processadores e certificado saem do próprio arquivo', async () => {
    expect(await of()).toEqual({ package: 'tech.elonext.ai', version_code: 1700, version_name: '0.17.0', min_sdk: 27, abis: ['arm64-v8a'], debuggable: false, certs: [sha(CERT)] });
    expect(await of({ abis: ['arm64-v8a', 'x86_64'], debuggable: true, scheme: 0xf05368c0 })).toMatchObject({ abis: ['arm64-v8a', 'x86_64'], debuggable: true, certs: [sha(CERT)] });
  });
  test('sem assinatura e com dois assinantes', async () => { expect((await of({ certs: [] })).certs).toEqual([]); expect((await of({ certs: [CERT, Buffer.from('outro')] })).certs).toHaveLength(2); });
  test('arquivo que não é APK, cortado ou adulterado é recusado sem travar', async () => {
    await expect(read(Buffer.from('isto não é um aplicativo'))).rejects.toThrow('APK'); await expect(read(Buffer.alloc(0))).rejects.toThrow('APK');
    const b = apk(); await expect(read(b.subarray(0, b.length - 30))).rejects.toThrow('APK');
    for (let i = 0; i < b.length; i += 3) { const c = Buffer.from(b); c[i] = c[i]! ^ 0xff; await read(c).catch((x) => expect(String(x)).toContain('APK')); }
  });
});
