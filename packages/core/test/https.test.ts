import { expect, test } from 'vitest';
import { secured } from '../src/index.ts';
test('visita sem cifra vai para https; local e aplicativo do Windows ficam', () => {
  expect(secured('http://nexus.test/entrar?a=1#adm')).toBe('https://nexus.test/entrar?a=1#adm');
  for (const u of ['https://nexus.test/', 'http://localhost:8787/', 'http://127.0.0.1:8787/v1/health', 'http://tauri.localhost/', 'http://[::1]:1/', 'tauri://localhost/']) expect(secured(u), u).toBeNull();
  expect(secured('http://localhost.golpe.test/')).toBe('https://localhost.golpe.test/');
});
