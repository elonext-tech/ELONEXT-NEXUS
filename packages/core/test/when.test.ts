import { expect, test } from 'vitest';
import { detectIntent, occurrence, readWhen, sayWhen } from '../src/index.ts';
const now = new Date(2026, 11, 30, 10, 0).getTime();   // quarta-feira, 30/12/2026, 10h
const show = (t: number): string => { const d = new Date(t); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear() % 100} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
test.each([
  ['pagar a luz amanhã às 8', 'pagar a luz', '31/12/26 8:00', undefined], ['pagar a luz amanhã às oito e meia da noite', 'pagar a luz', '31/12/26 20:30', undefined],
  ['tenho dentista depois de amanhã às 15h30', 'tenho dentista', '1/1/27 15:30', undefined], ['beber água em 10 minutos', 'beber água', '30/12/26 10:10', undefined], ['tirar o bolo daqui a uma hora e meia', 'tirar o bolo', '30/12/26 11:30', undefined],
  ['daqui a meia hora de ligar para a Ana', 'ligar para a Ana', '30/12/26 10:30', undefined], ['tomar o remédio todo dia às 8', 'tomar o remédio', '31/12/26 8:00', 'day'], ['tomar o remédio todos os dias às 22h', 'tomar o remédio', '30/12/26 22:00', 'day'],
  ['levar o lixo toda segunda às 7 da manhã', 'levar o lixo', '4/1/27 7:00', 'week'], ['reunião de segunda a sexta às 9', 'reunião', '31/12/26 9:00', 'weekdays'], ['pagar o aluguel todo dia 5 às 10h', 'pagar o aluguel', '5/1/27 10:00', 'month'],
  ['dentista na sexta às 14h', 'dentista', '1/1/27 14:00', undefined], ['prova dia 15 às 13:45', 'prova', '15/1/27 13:45', undefined], ['viagem dia 10/02 às 6h', 'viagem', '10/2/27 6:00', undefined], ['aniversário da Bia 3 de março', 'aniversário da Bia', '3/3/27 9:00', undefined],
  ['almoço ao meio-dia', 'almoço', '30/12/26 12:00', undefined], ['sair às 8', 'sair', '31/12/26 8:00', undefined], ['ver o jogo hoje às 9', 'ver o jogo', '30/12/26 21:00', undefined], ['ver o jogo hoje à noite', 'ver o jogo', '30/12/26 20:00', undefined], ['Às 18h buscar as crianças', 'buscar as crianças', '30/12/26 18:00', undefined],
] as const)('%s', (q, text, at, repeat) => { const w = readWhen(q, now)!; expect(w, q).not.toBeNull(); expect([w.text, show(w.at), w.repeat]).toEqual([text, at, repeat]); });
test('sem data nem hora, ou com data que não existe, não inventa', () => {
  for (const q of ['comprar 2 pilhas', 'alimentar as duas gatas', 'fazer a segunda prova', 'ligar para a Ana', 'comprar leite hoje', 'festa dia 31 de fevereiro', 'sair às 27h', 'comprar 5 quilos de arroz', 'ler o capítulo 8', 'estudar para a prova', '']) expect(readWhen(q, now), q).toBeNull();
});
test('repetição segue o relógio local', () => {
  const at = new Date(2026, 0, 31, 8).getTime(); expect(show(occurrence(at, 'month', new Date(2026, 1, 1).getTime()))).toBe('28/2/26 8:00'); expect(show(occurrence(at, 'month', new Date(2026, 2, 1).getTime()))).toBe('31/3/26 8:00');
  expect(show(occurrence(new Date(2026, 0, 2, 8).getTime(), 'weekdays', new Date(2026, 0, 2, 9).getTime()))).toBe('5/1/26 8:00'); expect(show(occurrence(new Date(2020, 0, 1, 8).getTime(), 'day', now))).toBe('31/12/26 8:00'); expect(occurrence(at, undefined, now)).toBe(at);
  expect(show(occurrence(new Date(2024, 1, 29, 8).getTime(), 'year', now))).toBe('28/2/27 8:00');
});
test('fala o horário de volta', () => {
  expect(sayWhen(new Date(2026, 11, 31, 8).getTime(), undefined, now)).toBe('amanhã às 8h'); expect(sayWhen(new Date(2027, 0, 4, 7, 5).getTime(), 'week', now)).toBe('toda segunda-feira às 7h05'); expect(sayWhen(new Date(2027, 1, 10, 1).getTime(), undefined, now)).toBe('10 de fevereiro de 2027 à 1h');
});
test('a frase com a hora no começo vira o mesmo pedido', () => {
  const text = (q: string) => { const c = detectIntent(q).command; return c && [c.name, c.args.text]; };
  expect(text('me lembra amanhã às 8 de pagar a luz')).toEqual(['create_task', 'pagar a luz às 8 amanhã']); expect(text('todo dia às 8 me lembra de tomar o remédio')).toEqual(['create_task', 'tomar o remédio todo dia às 8']);
  expect(text('me avisa em 10 minutos para tirar o bolo')).toEqual(['create_task', 'tirar o bolo em 10 minutos']); expect(text('cria um lembrete para sair às 18h')).toEqual(['create_task', 'sair às 18h']); expect(text('me lembre de pagar a luz')).toEqual(['create_task', 'pagar a luz']);
  expect(detectIntent('cancela o lembrete do dentista').command).toMatchObject({ name: 'forget', args: { query: 'dentista' }, confirm: true }); expect(detectIntent('me avisa quem descobriu o Brasil').command).toBeUndefined();
});
test('fala do dia a dia: "quinze para as oito", meses, fim do mês; o que ele não sabe repetir volta para a pessoa', () => {
  const now = new Date(2026, 11, 3, 10).getTime(), w = (q: string) => { const r = readWhen(q, now); return r && [r.text, show(r.at)]; };
  expect(w('ligar às quinze para as oito da noite')).toEqual(['ligar', '3/12/26 19:45']); expect(w('sair amanhã às dez pras sete')).toEqual(w('sair amanhã às dez para as sete')); expect(w('sair amanhã às 10 para as 7 da manhã')).toEqual(['sair', '4/12/26 6:50']);
  expect(w('reunião hoje 5 para o meio-dia')).toEqual(['reunião', '3/12/26 11:55']); expect(w('remédio daqui a uma hora e quinze')).toEqual(['remédio', '3/12/26 11:15']);
  expect(w('pagar conta daqui a um mês')).toEqual(['pagar conta', '3/1/27 10:00']); expect(w('consulta em 2 anos')).toEqual(['consulta', '3/12/28 10:00']); expect(w('boleto dia 5 do mês que vem')).toEqual(['boleto', '5/1/27 9:00']); expect(w('fechar o caixa no último dia do mês')).toEqual(['fechar o caixa', '31/12/26 9:00']);
  expect(w('comprar pão amanhã cedo')).toEqual(['comprar pão', '4/12/26 9:00']); expect(w('remédio de 8 em 8 horas')).toBeNull(); expect(w('academia toda segunda e quarta às 7')).toBeNull(); expect(w('comprar 15 para o time às 8')).toEqual(['comprar 15 para o time', expect.stringContaining(' 8:00')]);
});
