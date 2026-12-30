import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { COLORS, contrast, css, themes } from '../src/index.ts';
test('todo tema tem todos os nomes e o CSS só usa o que o contrato define', () => { for (const t of Object.values(themes)) expect(Object.keys(t).sort()).toEqual([...COLORS].sort()); const s = css(); for (const c of COLORS) expect(s).toContain(`--${c}:`); expect(s).toContain('prefers-reduced-motion'); });
test('contraste mínimo do texto e dos controles nos dois temas', () => { for (const [n, t] of Object.entries(themes)) { expect(contrast(t.text, t.bg), n).toBeGreaterThanOrEqual(7); for (const bg of [t.bg, t.surface]) { expect(contrast(t.soft, bg), n).toBeGreaterThanOrEqual(4.5); expect(contrast(t.accent, bg), n).toBeGreaterThanOrEqual(4.5); expect(contrast(t.danger, bg), n).toBeGreaterThanOrEqual(4.5); expect(contrast(t.warning, bg), n).toBeGreaterThanOrEqual(4.5); } expect(contrast(t.onAccent, t.accent), n).toBeGreaterThanOrEqual(4.5); } });
test('site, painel e computador têm as mesmas cores no tema escuro', () => {
  const site = readFileSync(new URL('../site/site.css', import.meta.url), 'utf8'), of = (n: string) => site.match(new RegExp(`--${n}:(#[0-9A-F]{6})`))![1], d = themes.dark;
  expect([d.bg, d.surface, d.raised, d.line, d.text, d.soft, d.accent, d.onAccent]).toEqual(['ink', 'graphite', 'raised', 'rule', 'ivory', 'muted', 'orange', 'on-orange'].map(of));
});
test('certo e atenção não têm a mesma cor, e os dois se leem', () => { for (const [n, t] of Object.entries(themes)) { expect(t.success, n).not.toBe(t.warning); for (const bg of [t.bg, t.surface, t.raised]) for (const c of [t.success, t.warning, t.danger, t.soft]) expect(contrast(c, bg), n).toBeGreaterThanOrEqual(4.5); } });

test('o robô do site desenha menor e depois para onde o 3D trava a página, e nunca onde é fluido', async () => {
  const { folego } = await import('../site/robo.ts'), run = (gap: number, n = 200) => { const f = folego(), out: string[] = []; for (let i = 0; i < n; i++) { const w = f(gap); if (w !== 'segue') out.push(w); if (w === 'para') break; } return out; };
  expect(run(16)).toEqual([]); expect(run(33)).toEqual([]); expect(run(80)).toEqual(['menor', 'menor', 'para']); expect(run(400)).toEqual(['para']);
  const f = folego(); for (let i = 0; i < 3; i++) f(900); expect(Array.from({ length: 50 }, () => f(16)).every((w) => w === 'segue')).toBe(true);
  // Um travamento isolado, de outra aba ou da própria página, não é falta de placa de vídeo.
  const odd = (at: number[], ms: number) => { const g = folego(); return Array.from({ length: 300 }, (_, i) => g(at.includes(i) ? ms : 16)).filter((w) => w !== 'segue'); };
  expect(odd([20], 60_000)).toEqual([]); expect(odd([20], 800)).toEqual([]); expect(odd([20, 60, 110], 250)).toEqual([]); expect(odd([20, 21], 400)).toEqual([]);
  // Lento, depois fluido por um bom tempo, depois lento de novo: os cortes antigos não contam para parar.
  const g = folego(), feed = (ms: number, n: number) => Array.from({ length: n }, () => g(ms)).filter((w) => w !== 'segue');
  expect(feed(80, 10)).toEqual(['menor']); feed(16, 60); expect(feed(80, 8)).toEqual(['menor']);
});
