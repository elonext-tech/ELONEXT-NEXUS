import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { edition } from '../../../apps/desktop/build.ts';
import { TRIAL, identity, manifest, storeVersion } from '../../../apps/desktop/loja.ts';
const root = new URL('../../../', import.meta.url), conf = JSON.parse(readFileSync(new URL('apps/desktop/src-tauri/tauri.conf.json', root), 'utf8'));
test('o oficial guarda nome e identificador de sempre; o de teste tem os seus', () => {
  const o = edition(conf, 'https://c.exemplo', {}, 's.ps1') as any, t = edition(conf, 'https://c.exemplo', { ELONEXT_CANAL: 'teste' }, 's.ps1') as any;
  expect([conf.productName, conf.identifier, conf.bundle.windows.nsis.installMode]).toEqual(['ELONEXT', 'tech.elonext.nexus', 'currentUser']); expect(o.productName ?? o.identifier).toBeUndefined(); expect(o.app.security.csp).toContain('connect-src ipc: http://ipc.localhost https://c.exemplo;');
  expect([t.productName, t.identifier]).toEqual(['ELONEXT TESTE', 'tech.elonext.nexus.teste']); expect(t.app.windows.map((w: any) => [w.label, w.title])).toEqual([['main', 'ELONEXT TESTE'], ['ghost', 'GHOST ONE']]); expect(t.app.windows[1]).toEqual(conf.app.windows[1]); expect(() => edition(conf, 'x', { ELONEXT_CANAL: 'outro' }, '')).toThrow();
});
test('só assina quando há identidade configurada', () => {
  expect((edition(conf, 'x', {}, 's.ps1') as any).bundle).toBeUndefined(); expect((edition(conf, 'x', { ASSINATURA_DIGITAL: 'a'.repeat(40) }, 's.ps1') as any).bundle.windows.signCommand.args).toEqual(['-NoProfile', '-NonInteractive', '-File', 's.ps1', '-Assina', '%1']); expect(() => edition(conf, 'x', { ASSINATURA_DIGITAL: 'x; rm' }, '')).toThrow();
});
test('pacote da Loja: identidade inteira ou nenhuma, versão que ela aceita e só as permissões usadas', () => {
  expect(identity({})).toBeNull(); expect(() => identity({ LOJA_NOME: 'A.B' })).toThrow(); expect(() => identity({ LOJA_NOME: 'A.B', LOJA_EDITOR: 'eu', LOJA_EDITOR_NOME: 'E' })).toThrow();
  const id = identity({ LOJA_NOME: '123.ELONEXT', LOJA_EDITOR: 'CN=ABC', LOJA_EDITOR_NOME: 'E & "F"' })!, m = manifest(id, '0.1.5'); expect(m).toContain('Name="123.ELONEXT" Publisher="CN=ABC" Version="1.1.5.0"'); expect(m).toContain('E &#38; &#34;F&#34;');
  expect([...m.matchAll(/Capability Name="(\w+)"/g)].map((x) => x[1])).toEqual(['internetClient', 'runFullTrust', 'microphone']); expect(m).toContain('TaskId="ELONEXT" Enabled="false"'); expect(['0.1.5', '1.0.0'].map(storeVersion)).toEqual(['1.1.5.0', '2.0.0.0']); expect(() => storeVersion('1.2')).toThrow(); expect(manifest(TRIAL, '0.1.0')).toContain('ELONEXT.Prova');
});
/** Um PE mínimo de 64 bits; `sign` aponta a tabela de certificados para dentro do arquivo. */
const pe = (sign: boolean): Buffer => { const b = Buffer.alloc(1024); b.write('MZ'); b.writeUInt32LE(128, 0x3c); b.write('PE\0\0', 128, 'latin1'); b.writeUInt16LE(0x20b, 152); if (sign) { b.writeUInt32LE(512, 152 + 112 + 32); b.writeUInt32LE(400, 152 + 112 + 36); } return b; };
const deliver = (file: Buffer, ref: string): string => { const d = mkdtempSync(join(tmpdir(), 'entrega-')); try { writeFileSync(join(d, 'a.exe'), file); writeFileSync(join(d, 'v.json'), JSON.stringify({ platform: 'windows', version_name: '0.1.5' })); return spawnSync('python3', [new URL('scripts/entregar.py', root).pathname, 'https://c.invalid', join(d, 'a.exe'), join(d, 'v.json')], { encoding: 'utf8', env: { PATH: process.env.PATH, GITHUB_REF: ref } }).stderr; } finally { rmSync(d, { recursive: true, force: true }); } };
test('a oficial sem assinatura é recusada antes de sair do Actions; a de teste e a assinada seguem', () => {
  for (const f of [pe(false), Buffer.from('MZ'), Buffer.alloc(0)]) expect(deliver(f, 'refs/heads/main')).toContain('só sai com assinatura digital');
  for (const [f, ref] of [[pe(true), 'refs/heads/main'], [pe(false), 'refs/heads/homologacao']] as const) expect(deliver(f, ref)).toContain('ACTIONS_ID_TOKEN_REQUEST_URL');   // passou da trava e parou só por não estar no Actions
});
