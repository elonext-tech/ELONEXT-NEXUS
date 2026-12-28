import { expect, test } from 'vitest';
import { blocks, spans } from '../src/markdown.ts';
test('blocos: título, lista, código, tabela e parágrafo', () => {
  expect(blocks('## Oi\nlinha 1\nlinha 2\n\n- a\n- b\n\n3. x\n4. y\n\n```js\nconst **a**\n```\n\n| A | B |\n|---|:-:|\n| 1 | 2 |')).toEqual([
    { t: 'h', text: 'Oi' }, { t: 'p', text: 'linha 1\nlinha 2' }, { t: 'ul', items: ['a', 'b'] }, { t: 'ol', start: 3, items: ['x', 'y'] }, { t: 'code', text: 'const **a**' }, { t: 'table', head: ['A', 'B'], rows: [['1', '2']] }]);
});
test('trechos: negrito, itálico, código e link; o que não fecha fica como veio', () => {
  expect(spans('a **b** *c* `d*` [e](https://x.org/a_b) 2 * 3 * 4 **solto')).toEqual([{ t: '', text: 'a ' }, { t: 'strong', text: 'b' }, { t: '', text: ' ' }, { t: 'em', text: 'c' }, { t: '', text: ' ' }, { t: 'code', text: 'd*' }, { t: '', text: ' ' }, { t: 'a', text: 'e', url: 'https://x.org/a_b' }, { t: '', text: ' 2 * 3 * 4 **solto' }]);
});
test('HTML e endereço perigoso nunca viram marcação nem link', () => {
  expect(spans('<img src=x onerror=alert(1)> [clique](javascript:alert(1)) ![x](http://a.b/c.png)').every((s) => s.t !== 'a')).toBe(true);
  expect(blocks('<script>alert(1)</script>')).toEqual([{ t: 'p', text: '<script>alert(1)</script>' }]);
});
test('texto enorme e malicioso não trava', () => { const t = performance.now(); for (const s of ['*'.repeat(20_000), '['.repeat(20_000), '`a'.repeat(10_000), '**a '.repeat(5000), '|'.repeat(20_000), '- '.repeat(10_000), ' '.repeat(20_000)]) { blocks(s); spans(s); } expect(performance.now() - t).toBeLessThan(500); });
