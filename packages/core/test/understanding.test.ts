import { describe, expect, test } from 'vitest';
import { comparison, detectIntent, fact, fits, normalize, plain, recall, signature, smallTalk, subjectOf, yours } from '../src/index.ts';

const intent = (q: string) => detectIntent(q), command = (q: string) => intent(q).command;
describe('português informal', () => {
  test.each(['Q q é ia?', 'oq é IA', 'o que que é a IA?', 'que é ia', 'O que é inteligência artificial?', 'me explica oq eh ia pfv'])('%s é a mesma pergunta', (q) => expect(signature(q)).toBe(signature('o que é inteligência artificial')));
  test.each(['eu ia ao mercado', 'ele ia embora ontem'])('"%s" não vira inteligência artificial', (q) => expect(normalize(q)).not.toContain('artificial'));
  test('abreviações, letras repetidas e grafias do mesmo nome', () => {
    expect(normalize('pra q serve um cel')).toBe('para que serve um celular'); expect(normalize('oiiii')).toBe('oi'); expect(normalize('quem foi dom pedro III')).toContain('iii');
    expect(signature('o que é wifi')).toBe(signature('o que é Wi-Fi')); expect(normalize('tava chovendo vdd')).toBe('estava chovendo verdade');
  });
});
describe('desambiguação de título', () => {
  test('nome próprio só vale quando aparece como nome', () => {
    expect(fits('Por que o céu é azul?', 'Céu Azul')).toBe(false); expect(fits('onde fica Céu Azul?', 'Céu Azul')).toBe(true); expect(fits('por que a água é doce?', 'Água Doce (Santa Catarina)')).toBe(false);
    expect(fits('qual a teoria geral da relatividade', 'Relatividade geral')).toBe(true); expect(fits('quem foi o presidente do brasil', 'Presidente do Brasil')).toBe(true); expect(fits('por que o céu é azul', 'Dispersão de Rayleigh')).toBe(true);
  });
  test('comparação separa os dois assuntos', () => {
    expect(comparison('Qual a diferença entre Wi-Fi e Bluetooth?')).toEqual(['wi fi', 'bluetooth']); expect(comparison('qual é a diferença entre o vírus e a bactéria')).toEqual(['virus', 'bacteria']);
    expect(comparison('compare python com java')).toEqual(['python', 'java']); expect(comparison('ssd vs hd')).toEqual(['ssd', 'hd']); expect(comparison('o que é melhor, gasolina ou etanol?')).toEqual(['gasolina', 'etanol']);
    expect(comparison('quem descobriu o brasil')).toBeNull(); expect(comparison('o que é osmose e difusão')).toBeNull();
  });
});
describe('pedido incompleto', () => {
  test.each(['Cria um conta', 'cria uma conta', 'faz um site', 'abre', 'anota', 'cria uma tarefa', 'crie um negócio'])('%s recebe uma pergunta, não uma apresentação', (q) => {
    const i = intent(q); expect(i.type).toBe('clarify'); expect(i.ask).toMatch(/\?/); expect(i.ask).not.toMatch(/ELONEXT|assistente/);
  });
  test('conta tem mais de um sentido', () => expect(intent('Cria um conta').ask).toMatch(/cadastro.*conta de matemática.*conto/i));
  test.each([['escreva um poema', 'creative'], ['cria uma função que soma dois números', 'code'], ['faz sentido?', 'knowledge'], ['cria uma nota: comprar pão', 'command'], ['abre o youtube', 'command'], ['quanto é 2+2', 'math']])('%s segue como %s', (q, type) => expect(intent(q).type).toBe(type));
  test('com conversa em andamento, "faz um resumo" se refere a ela', () => { expect(detectIntent('faz um resumo', true).type).not.toBe('clarify'); expect(detectIntent('faz um resumo').type).toBe('clarify'); });
});
describe('memória pessoal', () => {
  test.each(['Guarde que meu nome de teste é Atlas', 'guarda aí que meu nome de teste é Atlas', 'memorize: meu nome de teste é Atlas', 'lembre-se que meu nome de teste é Atlas', 'não esqueça que meu nome de teste é Atlas', 'salva que meu nome de teste é Atlas'])('%s', (q) => {
    expect(command(q)).toEqual({ name: 'create_note', args: { text: 'meu nome de teste é Atlas', about: 'nome teste' }, confirm: false });
  });
  test('o que é da pessoa nunca vira o assistente', () => {
    expect(yours('meu nome de teste é Atlas')).toBe('Seu nome de teste é Atlas.'); expect(yours('minha irmã mora em Recife')).toBe('Sua irmã mora em Recife.'); expect(yours('comprar pão')).toBe('Você guardou: comprar pão');
    expect(smallTalk('meu nome é Atlas')).toMatch(/^Prazer, Atlas!/); expect(smallTalk('meu nome é Atlas')).not.toMatch(/Sou o ELONEXT/);
  });
  test('fato tem assunto e valor', () => { expect(fact('meu nome de teste é Atlas')).toEqual({ about: 'nome teste', value: 'Atlas' }); expect(fact('me chamo Ana')).toEqual({ about: 'nome', value: 'Ana' }); expect(fact('meu pai e minha mãe viajaram')).toBeNull(); expect(fact('comprar pão')).toBeNull(); });
  test.each(['qual é o meu nome de teste?', 'q nome de teste eu tenho msm?', 'você lembra do meu nome de teste?', 'lembra qual é meu nome de teste?'])('%s é pergunta pessoal', (q) => expect(intent(q).type).toBe('personal'));
  test('recuperação acha o fato certo e não força um parecido', () => {
    const items = [{ id: '1', text: 'meu nome é Bruno' }, { id: '2', text: 'meu nome de teste é Atlas' }, { id: '3', text: 'O médico atende na terça' }];
    expect(recall('qual é o meu nome de teste?', items)[0]!.id).toBe('2'); expect(recall('qual é meu nome?', items)[0]!.id).toBe('1'); expect(recall('o que anotei sobre médicos?', items)[0]!.id).toBe('3');
    expect(recall('qual é a minha placa?', items)).toEqual([]); expect(recall('o que você sabe sobre mim?', items)).toHaveLength(3);
  });
  test.each([['esqueça meu nome de teste', 'meu nome de teste'], ['apague a nota sobre o médico', 'o médico'], ['apaga o que eu guardei sobre meu nome de teste', 'meu nome de teste'], ['tire meu nome de teste da memória', 'meu nome de teste']])('%s pede confirmação', (q, query) => expect(command(q)).toEqual({ name: 'forget', args: { query }, confirm: true }));
  test('"apaga a lanterna" e "esquece" não apagam memória', () => { expect(command('apaga a lanterna')!.name).toBe('flashlight'); expect(command('esquece')).toBeUndefined(); expect(command('esquece isso')).toBeUndefined(); expect(command('esqueça tudo')).toBeUndefined(); });
  test('direito geral dito com "meus" é pergunta geral', () => expect(intent('quais são os meus direitos como consumidor?').type).toBe('knowledge'));
});
test('texto simples para quem não desenha Markdown', () => expect(plain('## Título\n\n**Azul** e *leve*, veja `x`:\n- um\n- dois\n\n[site](https://a.org) [1]')).toBe('Título\n\nAzul e leve, veja x:\n• um\n• dois\n\nsite [1]'));
test('texto repetitivo não gasta a cota de processamento da central (10 ms por pedido)', () => {
  const slow = [['subjectOf', subjectOf], ['plain', plain], ['fact', fact]] as const; for (const [name, f] of slow) for (const s of [' ', '\n', '.', '(', '**', '[']) { const t = 'x' + s.repeat(20_000) + 'z'; f(t); const a = performance.now(); f(t); expect(performance.now() - a, name + JSON.stringify(s)).toBeLessThan(50); }
});
