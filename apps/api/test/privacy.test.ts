import { afterEach, describe, expect, test } from 'vitest';
import { Nexus, chat, empty, wiki } from './harness.ts';
import { exposed, note, publishable, redact, scan, shareable } from '../src/privacy.ts';
import { PRIVADO, PUBLICO } from './privacy-cases.ts';
let n: Nexus; afterEach(() => n?.stop());

describe('o que não pode ir para todos', () => {
  test.each(Object.entries(PRIVADO))('%s', (_, list) => { expect(list.filter(shareable)).toEqual([]); });
  // Um número da lista fecha a conta do CPF por acaso. Barrar custa uma resposta sem fonte; deixar passar custaria um documento.
  test('pergunta pública continua entrando', () => { expect(PUBLICO.filter((q) => !shareable(q))).toEqual(['qual a raiz quadrada de 98765432100?']); });
  test('o trecho sai inteiro, e o resto da frase fica', () => {
    for (const [t, out] of [['meu cpf é 5 2 9 9 8 2 2 4 7 2 5 ok', 'meu cpf é [removido] ok'], ['fala com fulano arroba gmail ponto com hoje', 'fala com [removido] hoje'], ['cpf 529\u200b982\u200b247\u200b25.', 'cpf [removido].'], ['zap onze nove oito sete meia cinco quatro três dois um já', 'zap [removido] já'], ['chave pix 7d9f0c1e2b3a4d5f8a6b7c8d9e0f1a2b', 'chave pix [removido]']] as const) expect(redact(t)).toBe(out);
    expect(redact('carta para a rua das Flores, 123')).toBe('carta para a rua das Flores, 123'); expect(redact('carta para a rua das Flores, 123', true)).toBe('carta para a [removido]');
  });
  test('texto de fonte pública pode ter endereço; identificador, não', () => { expect(publishable('O museu fica na Avenida Paulista, 1578.')).toBe(true); expect(exposed('O museu fica na Avenida Paulista, 1578, e abriu em 07/11/1968.')).toBe(false); expect(exposed('Ligue para (11) 98765-4321.')).toBe(true); });
  test('comentário: sem identificador, e fora quando conta a intimidade de alguém', () => { expect(note('errou, meu zap é 11987654321')).toBe('errou, meu zap é [removido]'); expect(note('errado, a Maria Souza tem HIV')).toBeNull(); expect(note('a data está errada')).toBe('a data está errada'); });
  test('texto comprido e repetitivo não prende o processador', () => { for (const x of ['1 2 3 ', 'a@', 'maria joao ', 'rua aaaa bbb ', 'nove oito ', 'tenho um uma ', 'a.b-', 'Kaua Ribeiro ']) { const t = performance.now(); scan(x.repeat(25_000 / x.length)); expect(performance.now() - t, x).toBeLessThan(400); } });
});

/** Tudo o que a central guardou, menos o que é da própria conta. */
const stored = async (): Promise<string> => { let out = ''; for (const t of ['knowledge', 'knowledge_history', 'edges', 'answers', 'answer_refs', 'reviews', 'feedback', 'traces', 'incidents', 'audit', 'metric_days', 'measures', 'leases', 'turns', 'replays']) out += JSON.stringify(await n.sql(`SELECT * FROM ${t}`)); return out; };
/** Horário e código sorteado podem ter "982" por acaso. Só eles saem: número solto em qualquer outro campo, texto e soma continuam valendo. */
const chance = (t: string): string => t.replace(/(?<=\\?"(?:at|ended|created_at|updated_at|expires_at|until)\\?":)1[789]\d{8}(?:\d{3})?(?=[,}])/g, '0').replace(/(?<=\\?")(?:an|ac|dv|ls|pb|pk|r|rl|rp|t)_[\w-]{8,24}(?=\\?")/g, 'id').replace(/(?<="who":")[0-9a-f]{12}(?=")/g, 'id');
const leak = (all: string, mark: RegExp): string | null => { const t = chance(all), m = mark.exec(t); return m && t.slice(Math.max(0, m.index - 60), m.index + 60); };
const MARKS: Array<[string, RegExp]> = [
  ['o cpf 529 982 247 25 está limpo?', /529|982/], ['cpf cinco dois nove nove oito dois dois quatro sete dois cinco é de quem', /cinco dois/], ['quem é zuleica arroba gmail ponto com', /zuleica/i], ['quem mora na rua das Zínias, 123', /z[ií]nias/i],
  ['de quem é a placa QWE4F56', /qwe4f56/i], ['Zuleica Prado tem HIV?', /zuleica/i], ['quem liga do 11987654321', /98765/], ['pix aleatório 7d9f0c1e2b3a4d5f8a6b7c8d9e0f1a2b', /7d9f0c1e/], ['cartão 4111.1111.1111.1111 é de que banco?', /4111/], ['tenho sífilis, zumbido é sintoma?', /zumbido/],
];
describe('do pedido ao banco', () => {
  test('a procura por vazamento ignora horário e código sorteado, e nada mais', () => {
    const cpf = /529|982/; expect(leak('[{"id":"an_S982eSt9UjPr_lnh","at":1798616982529}][{\\"at\\":1798616982}]', cpf)).toBeNull();
    for (const x of ['"comment":"o cpf 529 982 247 25"', '"comment":"1798616982529"', '"value":52998224725', '"q":"an 529"', '"at":"529.982"', '"phone":1798616982529', '"id":"52998224725"']) expect(leak(`[{${x}}]`, cpf), x).not.toBeNull();
  });
  test('pergunta com dado pessoal não é pesquisada fora, não fica guardada e não entra na revisão', async () => {
    n = await Nexus.start({ GROQ_API_KEY: 'a', NEXUS_ENV: '' }); const { token } = await n.device(); n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Não consigo saber isso.') : u.hostname.endsWith('wikipedia.org') ? wiki('Zuleica', 'Zuleica é um nome próprio de origem persa, usado em vários países.') : empty);
    for (const [q, mark] of MARKS) {
      n.calls = []; n.bodies = []; const a = (await n.ask(token, q, { share: true })).json; expect(n.calls.filter((c) => c !== 'api.groq.com'), q).toEqual([]); expect(a.learned, q).toBe(false);
      await n.call('POST', '/v1/feedback', { answer_id: a.id, verdict: 'wrong', question: q, text: `Sobre ${q}`, comment: q }, { token }); expect(leak(await stored(), mark), q).toBeNull();
    }
  });
  test('pergunta pública com a mesma cara continua pesquisada e reaproveitada', async () => {
    n = await Nexus.start(); const { token } = await n.device(); n.net = (u) => (u.hostname.endsWith('wikipedia.org') ? wiki('Zumbi dos Palmares', 'Zumbi dos Palmares foi o último líder do Quilombo dos Palmares, no Brasil colonial.') : empty);
    expect((await n.ask(token, 'quem foi Zumbi dos Palmares?')).json).toMatchObject({ route: 'research', learned: true }); expect((await n.ask(token, 'quem foi Zumbi dos Palmares?')).json.route).toBe('cache');
    n.net = (u) => (u.hostname.endsWith('wikipedia.org') ? wiki('Sergio Moro', 'Sergio Moro é um jurista e político brasileiro, senador pelo Paraná.') : empty); expect((await n.ask(token, 'quem é Sergio Moro?')).json).toMatchObject({ route: 'research', learned: true });
  });
  test('conversa íntima antes da pergunta também não vai a provedor que treina', async () => {
    n = await Nexus.start({ OPENROUTER_API_KEY: 'b' }); const { token } = await n.device(); await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token }); n.net = () => chat('Ondas.');
    const history = [{ role: 'user', text: 'tenho HIV e ninguém sabe' }, { role: 'assistant', text: 'Entendo.' }]; await n.ask(token, 'escreve um poema sobre coragem', { history }); expect(n.calls).toEqual([]);
    await n.ask(token, 'escreve um poema sobre coragem'); expect(n.calls).toEqual(['openrouter.ai']);
  });
  test('data de nascimento de um desconhecido não vira a de um famoso com o mesmo prenome', async () => {
    n = await Nexus.start(); const { token } = await n.device(); n.net = (u) => (u.searchParams.get('action') === 'wbsearchentities' ? { json: { search: [{ id: 'Q1', label: 'João Cândido' }] } } : u.hostname.includes('wikidata') ? { json: { entities: { Q1: { labels: { pt: { value: 'João Cândido' } }, claims: { P569: [{ rank: 'normal', mainsnak: { datavalue: { value: { time: '+1880-06-24T00:00:00Z', precision: 11 } } } }] } } } } } : empty);
    expect((await n.ask(token, 'quando nasceu João Pereira Lima?')).json.text).not.toContain('1880'); expect(await n.sql('SELECT * FROM edges')).toEqual([]); expect((await n.ask(token, 'quando nasceu João Cândido?')).json.text).toContain('24/06/1880');
  });
});
