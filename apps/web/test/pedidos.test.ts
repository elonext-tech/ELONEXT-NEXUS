import { expect, test } from 'vitest';
import { answer } from '../src/site/pedidos.ts';
const at = new Date(2026, 11, 29, 14, 5), a = (t: string, n: string[] = []) => answer(t, n, at);
test('a demonstração responde o que promete', () => {
  expect(a('Quanto é 18% de 240?').text).toBe('18% de 240 é 43,2.'); expect(a('quanto é 1.200 + 0,5').text).toBe('Dá 1.200,5.'); expect(a('12 x 3').text).toBe('Dá 36.'); expect(a('8 dividido por 0').ok).toBe(false);
  expect(a('Que dia é hoje?').text).toContain('29 de dezembro de 2026'); expect(a('Elonext, que horas são?').text).toBe('São 14:05.');
  const n: string[] = []; expect(a('Anota: comprar café e pão', n).text).toContain('comprar café e pão'); expect(a('minhas notas', n).text).toBe('Suas notas: comprar café e pão.');
  expect(a('Me lembra de beber água em 10 segundos')).toEqual({ ok: true, text: 'Certo. Aviso daqui a 10 segundos.', after: { ms: 10_000, text: 'Hora de beber água.' } }); expect(a('me lembra de sair em 3 horas').after).toBeUndefined();
});
test('e não finge o que um site não faz', () => { expect(a('Abre o WhatsApp').text).toContain('O navegador não deixa'); expect(a('quem ganhou o jogo').ok).toBe(false); expect(a('').ok).toBe(false); });
