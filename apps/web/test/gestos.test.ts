import { expect, test } from 'vitest';
import { deed, reply, tone } from '../src/gestos.ts';
const a = (o: object) => reply({ kind: 'answer', text: 'A capital é Lima.', verified: false, citations: [], ...o } as any);
test('o gesto vem do que aconteceu', () => {
  expect(a({ verified: true, citations: [{}] })).toBe('found'); expect(a({ citations: [{}] })).toBeNull(); expect(a({ kind: 'unavailable', verified: true, citations: [{}] })).toBeNull(); expect(a({ notice: 'clarify' })).toBe('curious');
  expect(a({ text: 'Sim, é verdade.' })).toBe('yes'); expect(a({ text: 'Não, são coisas diferentes.' })).toBe('no'); expect(a({ text: 'Simples: some os dois.' })).toBeNull(); expect(deed({ name: 'create_note', args: {} })).toBe('remember'); expect(deed({ name: 'open_app', args: {} })).toBeNull();
});
test('o tom da frase não se confunde com pedido', () => {
  expect(['tchau!', 'Boa noite', 'kkkkk boa', 'hahaha', 'muito obrigado', 'você é demais', 'Nossa!'].map(tone)).toEqual(['bye', 'bye', 'laugh', 'laugh', 'shy', 'shy', 'surprise']);
  for (const q of ['Nossa Senhora aparecida fica em que cidade do Brasil?', 'boa noite cinderela é o quê e como a polícia investiga?', 'onde fica a Croácia?', 'me obrigaram a pagar, o que faço?', 'abre o WhatsApp']) expect(tone(q), q).toBeNull();
});
