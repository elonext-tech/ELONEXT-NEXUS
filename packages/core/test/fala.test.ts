import { expect, test } from 'vitest';
import { detectIntent, detectLanguage, inTalk, leansOnTalk, roughly, smallTalk } from '../src/index.ts';
const kind = (q: string, talking = true) => { const i = detectIntent(q, talking); return (i.type === 'knowledge' && inTalk(q, talking) || i).type; };
test('quem conta algo ou desabafa está conversando, mesmo dizendo "hoje" ou "agora"', () => {
  for (const q of ['Trabalho fora o dia todo', 'Não, quis dizer que trabalho fora só de manhã', 'Tô meio desanimado hoje, viu', 'Amanhã eu viajo com a família', 'Na verdade, prefiro gato', 'Hoje meu chefe brigou comigo', 'gostei muito daquele filme']) expect(kind(q), q).toBe('creative');
});
test('o que se diz antes do pedido não muda o pedido', () => {
  for (const q of ['Valeu! Agora escreve uma mensagem curta convidando a Ana pra jantar', 'Beleza, então cria uma legenda para a foto']) expect(kind(q), q).toBe('creative');
  for (const q of ['Agora em inglês', 'deixa mais informal', 'mais curto', 'e em espanhol']) { expect(kind(q), q).toBe('creative'); expect(inTalk(q, false), q).toBeNull(); }
  expect(kind('Então qual porte você me indica?')).toBe('creative'); expect(inTalk('Então qual porte você me indica?', false)).toBeNull();
});
test('fato, notícia, preço e saúde continuam no caminho da fonte', () => {
  for (const q of ['quem é o presidente hoje', 'dólar hoje', 'notícias de agora', 'quero saber quem descobriu o Brasil', 'capital da França', 'eu quero saber o placar do jogo', 'vai chover amanhã?', 'estou com dengue, posso tomar dipirona', 'tenho febre e dor de cabeça', 'fotossíntese', 'meu time ganhou ontem?', 'agora quem é o papa', 'quanto está o dólar agora', 'qual celular você me indica hoje?']) expect(kind(q), q).toBe('knowledge');
});
test('pergunta sem assunto próprio usa o da conversa; com assunto, não', () => {
  for (const q of ['Quanto custa mais ou menos por mês?', 'Demora quanto tempo?', 'precisa de quantas vezes?']) expect(leansOnTalk(q), q).toBe(true);
  for (const q of ['Quanto custa um iPhone?', 'quanto custa hoje?', 'Qual a capital da França?', 'dólar']) expect(leansOnTalk(q), q).toBe(false);
  expect(roughly('Quanto custa mais ou menos por mês?')).toBe(true); expect(roughly('quanto custa?')).toBe(false);
});
test('português com "no" e "que" não vira espanhol', () => {
  expect(detectLanguage('Voltando no cachorro: que brinquedo eu compro primeiro?')).toBe('pt'); expect(detectLanguage('que juguete compro para el perro')).toBe('es'); expect(detectLanguage('la capital de Francia es muy grande')).toBe('es');
});
test('agradecer e se despedir na mesma frase não precisa de modelo', () => {
  expect(smallTalk('Beleza, obrigado, até mais!')).toBe('De nada! Até mais.'); expect(smallTalk('show, valeu')).toBe('De nada!'); expect(smallTalk('beleza')).toBe('Tudo certo por aqui. E com você?');
  expect(smallTalk('beleza, até que horas abre?')).toBeNull(); expect(smallTalk('ok, certo, qual a capital?')).toBeNull();
});
