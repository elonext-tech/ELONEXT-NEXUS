import { expect, test } from 'vitest';
import { detectIntent } from '../src/index';

/** Laboratório da central: monta frases que ninguém escreveu e confere pelo sentido, não por lista. Tudo local, nenhum provedor é chamado.
 *  Volume e semente: ELX_LAB=200000 ELX_SEED=7 npx vitest run packages/core/test/laboratorio.test.ts */
const CASES = Number(process.env.ELX_LAB ?? 8000), SEED = Number(process.env.ELX_SEED ?? 5);
function dice(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r = dice(SEED), n = (x: number) => Math.floor(r() * x), one = <T>(...x: T[]): T => x[n(x.length)]!;

const TEXT = ['o relatório fica pronto amanhã', 'Maria comprou três livros e doou dois', 'a reunião mudou para a sala dois', 'abre o youtube', 'quem descobriu o Brasil?', 'o gato dormiu no sofá', 'apaga a lanterna', 'preciso de mais tempo'];
const LEAD = ['', '', '', 'por favor, ', 'por favor ', 'oi, ', 'mano, ', 'pode ', 'você pode ', 'vc pode ', 'me ajuda: ', 'dá pra ', 'preciso que você '], TAIL = ['', '', '', ' por favor', ' pfv', ', valeu', '!', '.'];
const TONGUE = ['inglês', 'espanhol', 'francês', 'italiano', 'alemão', 'japonês'];
const noise = (s: string): string => one(s, s, s, s.normalize('NFD').replace(/\p{M}/gu, ''), s.toUpperCase(), s[0]!.toUpperCase() + s.slice(1), s.replace(/ /g, '  '), s.replace(/você/g, 'vc').replace(/para /g, 'pra '));
/** "pode traduzir", "preciso que você traduza": o verbo concorda com o que vem antes. */
const agree = (lead: string, [now, inf, sub]: [string, string, string]): string => lead + (/(?:pode|dá pra) $/.test(lead) ? inf : /que você $/.test(lead) ? sub : one(now, sub));
const translate = (): string => { const v = agree(one(...LEAD), ['traduz', 'traduzir', 'traduza']), t = one(...TEXT), l = one(...TONGUE);
  return noise(one(`${v} para ${l}: ${t}`, `${v} ${t} para ${l}`, `${v} "${t}" para ${l}`, `como se diz ${t} em ${l}?`, `como fica "${t}" em ${l}?`) + one('', '', ' por favor')); };
const rewrite = (): string => noise(agree(one(...LEAD), one<[string, string, string]>(['resume', 'resumir', 'resuma'], ['corrige', 'corrigir', 'corrija'], ['reescreve', 'reescrever', 'reescreva'], ['simplifica', 'simplificar', 'simplifique'], ['melhora', 'melhorar', 'melhore'])) + one('', ' esse texto', ' esta frase', ' isso') + ': ' + one(...TEXT));
const write = (): string => noise(agree(one(...LEAD), one<[string, string, string]>(['escreve', 'escrever', 'escreva'], ['cria', 'criar', 'crie'], ['faz', 'fazer', 'faça'])) + ' ' + one('um poema sobre o mar', 'uma mensagem de aniversário para um amigo', 'um e-mail pedindo desculpas pelo atraso', 'uma legenda para uma foto na praia', 'uma história curta sobre um cachorro', 'uma carta de apresentação') + one(...TAIL));
const IDLE = ['ligar a lanterna', 'abrir o youtube', 'aumentar o volume', 'mandar mensagem para a Ana', 'apagar a nota do mercado', 'ligar para o João'];
const idle = (): string => { const t = one(...IDLE); return noise(one(`não quero ${t}`, `não precisa ${t}`, `ontem eu tentei ${t}`, `minha mãe pediu para ${t}`, `como faço para ${t}?`, `o que acontece se eu ${t}?`, `é perigoso ${t} de noite?`, `eu ia ${t} mas desisti`, `traduz para inglês: ${t}`, `explica a frase ${t}`, `nunca deixe ninguém ${t}`)); };
const sum = (): [string, number] => { const a = 2 + n(900), b = 2 + n(90), k = n(4), x = k === 3 ? a * b : a;
  return [noise(one('quanto é ', 'quanto dá ', 'calcula ', 'calcule ', 'qual o resultado de ', '') + `${x} ${[one('mais', '+'), one('menos', '-'), one('vezes', 'x', '*'), one('dividido por', '/')][k]} ${b}` + one('', '?', ' por favor')), [a + b, a - b, a * b, a][k]!]; };
const fact = (): string => noise(one('quem foi ', 'o que é ', 'quem descobriu ', 'onde fica ', 'por que existe ') + one('Santos Dumont', 'a fotossíntese', 'o Pantanal', 'a penicilina', 'o eclipse') + '?');

test('o sentido decide o caminho: texto não vai à enciclopédia, conversa não vira comando, conta dá o número certo', () => {
  const wrong = new Map<string, string>(), tally: Record<string, [number, number]> = {};
  const judge = (kind: string, said: string, bad: string | null): void => { const t = (tally[kind] ??= [0, 0]); t[0]++; if (bad) { t[1]++; wrong.set(`${kind} | ${said}`, bad); } };
  for (let i = 0; i < CASES; i++) {
    const k = n(100);
    if (k < 25) { const q = translate(), t = detectIntent(q).type; judge('tradução', q, t === 'translate' ? null : t); }
    else if (k < 45) { const q = rewrite(), t = detectIntent(q).type; judge('texto para trabalhar', q, t === 'creative' ? null : t); }
    else if (k < 60) { const q = write(), t = detectIntent(q).type; judge('escrita', q, t === 'creative' ? null : t); }
    else if (k < 75) { const q = idle(), t = detectIntent(q).type; judge('negada ou só contada', q, t === 'command' ? t : null); }
    else if (k < 90) { const [q, v] = sum(), x = detectIntent(q); judge('conta', q, x.type === 'math' && Math.abs(Number(x.value) - v) < 1e-9 ? null : `${x.type} ${x.value}`); }
    else { const q = fact(), t = detectIntent(q).type; judge('pergunta de fato', q, t === 'knowledge' ? null : t); }
  }
  const sheet = Object.entries(tally).map(([k, [a, b]]) => `${k}: ${a} casos, ${b} errados`).join('\n');
  if (process.env.ELX_LAB) console.log(sheet);
  const all = [...wrong]; expect(all.length, `${sheet}\n${all.filter((_, i) => i % Math.ceil(all.length / 60) === 0).map(([q, b]) => `${q} => ${b}`).join('\n')}`).toBe(0);
});

/** Frases escritas à mão, fora da gramática acima. */
test('pedidos que o gerador não monta', () => {
  const kind = (q: string): string => detectIntent(q).type;
  for (const q of ['me traduz isso aqui pro inglês: bom dia, tudo certo?', 'passa essa frase pro espanhol: eu te amo', 'qual a tradução de saudade em inglês?', 'bom dia em francês como é?', 'como eu falo obrigado em japonês']) expect([q, kind(q)]).toEqual([q, 'translate']);
  for (const q of ['dá uma melhorada nesse texto: nois vai', 'arruma o português disso: nois foi', 'faz um resumão desse texto: a casa caiu', 'me escreve um bilhete pro porteiro', 'bola uma legenda pra foto do meu cachorro', 'quero um texto de feliz aniversário pra minha tia', 'transforma em lista: pão, leite, ovos', 'tira os erros: nois vai abri']) expect([q, kind(q)]).toEqual([q, 'creative']);
  for (const q of ['quem fez a tradução da Bíblia para o português?', 'quais livros de Machado foram traduzidos para o inglês?', 'oi pode me dizer quem foi Tiradentes?', 'pode tomar dipirona com álcool?', 'o que é um texto dissertativo?', 'em que país se fala inglês?', 'como escrever uma redação nota mil?', 'não abre o youtube']) expect([q, kind(q)]).toEqual([q, 'knowledge']);
  for (const q of ['bom dia', 'oi, bom dia!', 'boa noite']) expect([q, kind(q)]).toEqual([q, 'chat']);
  expect(detectIntent('quanto que é 12 vezes 12 mano').value).toBe(144); expect(detectIntent('me fala quanto dá 30% de 90').value).toBe(27);
  expect(detectIntent('pode mandar mensagem para Ana dizendo oi').command?.confirm).toBe(true);   // a cortesia não tira a confirmação
});
