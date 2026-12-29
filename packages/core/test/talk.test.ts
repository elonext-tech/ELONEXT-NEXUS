import { expect, test } from 'vitest';
import { detectIntent } from '../src/index.ts';
const type = (t: string) => detectIntent(t).type;
test('conversa e conselho vão para a conversa livre', () => { for (const t of ['estou cansado hoje', 'Tô triste', 'me dá ideias de presente para a minha mãe', 'me dá umas dicas de estudo', 'quero conversar', 'tive um dia difícil']) expect(type(t), t).toBe('creative'); });
test('pergunta de fato continua procurando fonte, e o pessoal continua pessoal', () => { for (const t of ['quem descobriu o brasil', 'estou em dúvida, quando começou a segunda guerra', 'estou certo que a lua é maior que a terra?', 'fotossíntese', 'quanto pesa um elefante']) expect(type(t), t).toBe('knowledge'); expect(type('qual é o meu nome')).toBe('personal'); });
