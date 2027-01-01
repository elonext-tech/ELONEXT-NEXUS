import { afterEach, describe, expect, test } from 'vitest';
import { describe as say } from '../src/ask.ts';
import { attribute, plainly, unsourced } from '../src/verify.ts';
import { Nexus, chat, empty } from './harness.ts';
let n: Nexus; afterEach(() => n?.stop());
describe('jeito de falar', () => {
  test.each([
    ['Claro! O sal derrete o gelo porque baixa o ponto de congelamento.', 'O sal derrete o gelo porque baixa o ponto de congelamento.'], ['Ótima pergunta! Com certeza, ele voa.', 'Ele voa.'], ['Claro que sim! o mar é salgado.', 'O mar é salgado.'],
    ['O mar é salgado. Espero ter ajudado!', 'O mar é salgado.'], ['O mar é salgado [1]. Se precisar de mais alguma coisa, estou à disposição.', 'O mar é salgado [1].'], ['O mar é salgado. Se quiser saber mais, é só perguntar! Fico à disposição.', 'O mar é salgado.'],
    ['Claro.', 'Claro.'], ['Se precisar de ajuda médica, ligue 192.', 'Se precisar de ajuda médica, ligue 192.'], ['Sim. Se tiver febre, procure um médico.', 'Sim. Se tiver febre, procure um médico.'], ['Claros e escuros se alternam.', 'Claros e escuros se alternam.'],
  ])('%s', (a, b) => expect(plainly(a)).toBe(b));
  test('texto encomendado: sai o anúncio, fica a despedida da carta', () => {
    expect(plainly('Claro! Aqui está um poema sobre o mar:\n\nOndas vêm.\n\nSe quiser que eu mude algo, é só dizer!', true)).toBe('Ondas vêm.');
    const letter = 'Prezada Ana,\n\nO relatório segue anexo. Se precisar de mais dados, me avise.\n\nAbraço,'; expect(plainly(letter, true)).toBe(letter);
  });
  test('citação continua com a frase', () => expect(attribute('Claro! A ponte abriu em 1932 [1]. Espero ter ajudado!', ['A ponte abriu em 1932.'])).toBe('A ponte abriu em 1932 [1].'));
  test('sem fonte consultada, nenhum endereço', () => { expect(unsourced('Mia para pedir comida [1]. Veja [este guia](https://gatos.exemplo/x) ou https://outro.exemplo. Faz isso desde filhote.')).toBe('Mia para pedir comida. Faz isso desde filhote.'); expect(unsourced('Veja https://x.exemplo')).toBe('Veja'); });
  test('comando dito como gente diz', () => { const t = (seconds: number) => say({ name: 'set_timer', args: { seconds }, confirm: false }); expect([t(45), t(60), t(300), t(5400), t(3661)]).toEqual(['Timer de 45 segundos.', 'Timer de 1 minuto.', 'Timer de 5 minutos.', 'Timer de 1 hora e 30 minutos.', 'Timer de 1 hora, 1 minuto e 1 segundo.']); expect(say({ name: 'volume', args: { level: 40 }, confirm: false })).toBe('Volume em 40%.'); });
  test('cumprimento sem fórmula, motivo claro quando não há resposta, instrução curta ao modelo', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a' }); const { token } = await n.device(); expect((await n.ask(token, 'bom dia')).json.text).toMatch(/^Bom dia!/); expect((await n.ask(token, 'tudo bem?')).json.text).toMatch(/E (?:com )?você\?$/);
    n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Claro! Porque ele quer comida. Fonte: https://gatos.exemplo/x') : empty); const a = (await n.ask(token, 'por que o gato mia?')).json; expect(a.text).not.toMatch(/Claro|https/); expect(a.notice).toBe('unsourced');
    const system = n.bodies.find((b) => b?.messages).messages[0].content as string; expect(system.length).toBeLessThan(900); expect(system).toMatch(/português do Brasil/); expect(system).toMatch(/Nunca invente/);
    n.bodies.length = 0; n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Não fecha: com 1 carro não dá para vender 3.') : empty); await n.ask(token, 'Se eu tenho um carro e vendo 3 e ganhei 5 quantos carros tenho');
    expect(n.bodies.find((b) => b?.messages).messages[0].content).toMatch(/confira cada conta/);
    n.net = (u) => (u.hostname === 'api.groq.com' ? { status: 429 } : empty); expect((await n.ask(token, 'escreve um poema sobre o mar')).json).toMatchObject({ notice: 'provider_failed', text: expect.stringContaining('Tente de novo') });
  });
});
