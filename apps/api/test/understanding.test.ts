import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { validate } from '@nexus/contracts';
import { Nexus, chat, empty } from './harness.ts';
import { drill } from '../src/maintenance.ts';
import { ask, lead } from '../src/ask.ts';
import { ingest } from '../src/knowledge.ts';
import { DEFAULT_FLAGS } from '../src/limits.ts';

/** Erros reais dos testes manuais do proprietário. As fontes aqui são simuladas; a prova com as fontes reais é da homologação. */
let n: Nexus, t: string;
beforeAll(async () => { n = await Nexus.start({ GROQ_API_KEY: 'gsk_teste' }); });
afterAll(() => n.stop());
beforeEach(async () => { t = (await n.device()).token; n.calls = []; n.bodies = []; n.net = () => empty; await n.sql('DELETE FROM breakers'); });
const pages = (...p: Array<[title: string, extract: string, extra?: object]>) => ({ json: { query: { pages: p.map(([title, extract, extra], i) => ({ pageid: i + 1, index: i + 1, title, extract, touched: '2026-10-02T10:00:00Z', fullurl: 'https://pt.wikipedia.org/wiki/' + encodeURIComponent(title), ...extra })) } } });
const CIDADE: [string, string] = ['Céu Azul', 'Céu Azul é um município brasileiro do estado do Paraná. Sua população é de 11 mil habitantes.'];
const prompts = () => n.bodies.filter((b) => b?.messages);

describe('a fonte precisa responder ao que foi perguntado', () => {
  test('“Por que o céu é azul?” explica o fenômeno, não o município', async () => {
    n.net = (u) => u.hostname === 'pt.wikipedia.org' ? pages(CIDADE, ['Dispersão de Rayleigh', 'A dispersão de Rayleigh é a dispersão da luz por partículas muito menores que o comprimento de onda. Ela explica por que o céu é azul: a luz azul se espalha mais.'])
      : u.hostname === 'api.groq.com' ? chat('O céu é azul porque a luz azul se espalha mais, a chamada dispersão de Rayleigh [1].') : empty;
    const a = (await n.ask(t, 'Por que o céu é azul?')).json;
    expect(a.text).toContain('Rayleigh'); expect(a.verified).toBe(true); expect(JSON.stringify(a)).not.toMatch(/munic[ií]pio|Paraná/); expect(JSON.stringify(prompts())).not.toMatch(/município/);
  });
  test('só achou o homônimo: o modelo responde sem fonte e isso é dito, com confiança baixa', async () => {
    await n.sql("DELETE FROM knowledge WHERE title<>'Céu Azul'"); await n.sql('DELETE FROM answers');
    n.net = (u) => u.hostname === 'pt.wikipedia.org' ? pages(CIDADE) : u.hostname === 'api.groq.com' ? chat('A atmosfera espalha mais a luz azul [1].') : empty;
    const a = (await n.ask(t, 'por que o ceu e azul')).json;
    expect(a).toMatchObject({ text: 'A atmosfera espalha mais a luz azul.', verified: false, notice: 'unsourced', citations: [], learned: false }); expect(a.confidence).toBeLessThanOrEqual(0.4);
    expect(await n.sql('SELECT * FROM answers')).toEqual([]);
  });
  test('sem modelo, diz que não encontrou em vez de mostrar o homônimo', async () => {
    n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? pages(CIDADE) : { status: 500 });
    const a = (await n.ask(t, 'por que o céu fica azul mesmo?')).json; expect(a.kind).toBe('unavailable'); expect(a.text).not.toMatch(/munic/);
   
  });
  test('a cidade continua sendo encontrada quando a pergunta é sobre ela', async () => { const a = (await n.ask(t, 'o que é Céu Azul?')).json; expect(a.text).toContain('município'); expect(a.verified).toBe(true); });
  test('fontes que não respondem levam a uma segunda tentativa, sem os trechos', async () => {
    let i = 0; n.net = (u) => u.hostname === 'pt.wikipedia.org' ? pages(['Sabão', 'Sabão é um produto usado com água para lavar. O sabão limpa.']) : u.hostname === 'api.groq.com' ? chat(i++ ? 'Uma ponta da molécula gruda na gordura e a outra na água.' : 'NAO_ENCONTRADO') : empty;
    const a = (await n.ask(t, 'por que o sabão limpa a gordura com água?')).json; expect(a.text).toContain('molécula'); expect(a).toMatchObject({ verified: false, notice: 'unsourced' }); expect(JSON.stringify(prompts().at(-1))).not.toContain('Sabão é um produto');
  });
  test('número inventado não ganha segunda chance', async () => {
    n.net = (u) => u.hostname === 'pt.wikipedia.org' ? pages(['Farol Zelandir', 'O farol Zelandir foi aceso em 1932 para guiar navios.']) : u.hostname === 'api.groq.com' ? chat('O farol Zelandir foi aceso em 1948 [1].') : empty;
    const a = (await n.ask(t, 'por que o farol Zelandir foi aceso?')).json; expect(a.text).not.toContain('1948'); expect(a.text).toContain('1932'); expect(a.text).toMatch(/^Não encontrei uma resposta completa/); expect(a.confidence).toBeLessThanOrEqual(0.3); expect(a.verified).toBe(false);
  });
  test('o que muda com o tempo não é respondido de memória pelo modelo', async () => {
    n.net = (u) => (u.hostname === 'api.groq.com' ? chat('É a Fulana.') : empty); const a = (await n.ask(t, 'quem é o prefeito atual de Zelandir?')).json; expect(a.kind).toBe('unavailable'); expect(n.calls).not.toContain('api.groq.com');
  });
});
describe('“como funciona X” usa o artigo sobre X', () => {
  test.each([['Como funciona o cérebro humano?', 'Cérebro humano', 'O cérebro humano é o órgão central do sistema nervoso, formado por neurônios.', 'cerebro humano'], ['pra que serve a energia solar?', 'Energia solar', 'Energia solar é a energia do Sol, usada para gerar eletricidade e calor.', 'energia solar']])('%s', async (q, title, body, search) => {
    let asked = ''; await n.sql('DELETE FROM answers'); n.net = (u) => { if (u.hostname === 'pt.wikipedia.org') { asked = u.searchParams.get('gsrsearch')!; return pages([title, body]); } return u.hostname === 'api.groq.com' ? chat(body + ' [1]') : empty; };
    const a = (await n.ask(t, q)).json; expect(asked).toBe(search); expect(a.verified).toBe(true); expect(a.citations.map((c: any) => c.title)).toEqual([title]);
  });
});
describe('acabamento da resposta com fontes', () => {
  const ALLEN: [string, string] = ['Instituto Allen para Ciência do Cérebro', 'O Instituto Allen para Ciência do Cérebro estuda como funciona o cérebro humano. O cérebro humano é o tema do instituto.'], BRAIN: [string, string] = ['Cérebro', 'O cérebro é o órgão central do sistema nervoso. O cérebro humano tem cerca de 86 bilhões de neurônios.'];
  beforeEach(async () => { await n.sql('DELETE FROM knowledge'); await n.sql('DELETE FROM answers'); });
  const answers = (said: string, ...found: Array<[string, string]>) => { n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? pages(...found) : u.hostname === 'api.groq.com' ? chat(said) : empty); };
  test('instituição com o nome do assunto não vira fonte, e o verbete vem primeiro', async () => {
    answers('O cérebro é o órgão central do sistema nervoso e tem cerca de 86 bilhões de neurônios [1].', ALLEN, BRAIN);
    const a = (await n.ask(t, 'Como funciona o cérebro humano?')).json; expect(a.citations.map((c: any) => c.title)).toEqual(['Cérebro']); expect(a.verified).toBe(true); expect(JSON.stringify(prompts().at(-1))).not.toContain('Instituto Allen');
  });
  test('sem o verbete do assunto, a instituição continua valendo', async () => {
    answers('É uma universidade particular de São Paulo [1].', ['Universidade Presbiteriana Mackenzie', 'A Universidade Presbiteriana Mackenzie é uma universidade particular de São Paulo.']);
    expect((await n.ask(t, 'o que é o mackenzie?')).json.citations.map((c: any) => c.title)).toEqual(['Universidade Presbiteriana Mackenzie']);
  });
  const SKY: [string, string] = ['Dispersão de Rayleigh', 'Dispersão de Rayleigh é o espalhamento da luz por partículas pequenas, e por isso o céu é azul.'], AIR: [string, string] = ['Céu', 'O céu é a parte da atmosfera vista do chão, e é azul durante o dia por causa da luz.'];
  test('o verbete do assunto fica na frente, e o que explica continua junto', async () => {
    answers('O céu é azul por causa do espalhamento da luz por partículas pequenas [2].', SKY, AIR);
    const a = (await n.ask(t, 'Por que o céu é azul?')).json; expect(a.citations.map((c: any) => c.title)).toEqual(['Dispersão de Rayleigh']); expect(JSON.stringify(prompts().at(-1))).toMatch(/\[1\] Céu:.*\[2\] Dispersão de Rayleigh:/);
  });
  test.each([['O céu é azul por causa do espalhamento da luz por partículas pequenas.\n\n[1] e [2]', 'O céu é azul por causa do espalhamento da luz por partículas pequenas. [1] [2]'], ['O céu é azul por causa do espalhamento da luz por partículas pequenas.\n\nFontes: [1], [2].', 'O céu é azul por causa do espalhamento da luz por partículas pequenas. [1] [2]'],
    ['O céu é azul por causa do espalhamento da luz por partículas pequenas [2].\n\nNão sabe por que o céu é azul?', 'O céu é azul por causa do espalhamento da luz por partículas pequenas [2].'], ['O céu é azul por causa do espalhamento da luz por partículas pequenas [2].', 'O céu é azul por causa do espalhamento da luz por partículas pequenas [2].'],
    ['[2]\n\nO céu é azul por causa do espalhamento da luz por partículas pequenas.\n\nExplicação: a luz se espalha por partículas pequenas.', 'O céu é azul por causa do espalhamento da luz por partículas pequenas. [2]\n\nA luz se espalha por partículas pequenas.'],
    ['[1] e [2] O céu é azul por causa do espalhamento da luz [2].', 'O céu é azul por causa do espalhamento da luz [2]. [1]'], ['**Resposta:** O céu é azul por causa do espalhamento da luz [2].\n\nPorque é assim: a luz se espalha.', 'O céu é azul por causa do espalhamento da luz [2].\n\nA luz se espalha.']])('%j', async (said, want) => {
    answers(said, SKY, AIR); expect((await n.ask(t, 'Por que o céu é azul?')).json.text).toBe(want);
  });
});
describe('comparação', () => {
  const WIFI: [string, string] = ['Wi-Fi', 'Wi-Fi é uma tecnologia de rede sem fio que liga aparelhos à internet a dezenas de metros.'], BLUE: [string, string] = ['Bluetooth', 'Bluetooth é uma tecnologia sem fio de curto alcance que liga aparelhos próximos com pouca energia.'], WIMAX: [string, string] = ['WiMAX', 'WiMAX é um padrão de banda larga sem fio. Difere do Wi-Fi e do Bluetooth pelo alcance.'];
  const web = (u: URL) => { const q = u.searchParams.get('gsrsearch') ?? ''; return /blue/i.test(q) && /wi/i.test(q) ? pages(WIMAX) : /blue/i.test(q) ? pages(BLUE) : pages(WIMAX, WIFI); };
  test('sem modelo, mostra os dois assuntos com as duas fontes', async () => {
    n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? web(u) : { status: 500 });
    const a = (await n.ask(t, 'Qual a diferença entre Wi-Fi e Bluetooth?')).json;
    expect(a.citations.map((c: any) => c.title)).toEqual(['Wi-Fi', 'Bluetooth']); expect(a.text).toMatch(/Wi-Fi é.*\[1\][\s\S]*Bluetooth é.*\[2\]/); expect(a.text).not.toMatch(/WiMAX/i); expect(validate('AskResponse', a)).toEqual([]);
  });
  test('com modelo, compara usando as duas fontes', async () => {
    n.net = (u) => u.hostname === 'pt.wikipedia.org' ? web(u) : u.hostname === 'api.groq.com' ? chat('O Wi-Fi liga aparelhos à internet a dezenas de metros [1]. O Bluetooth liga aparelhos próximos e usa pouca energia [2].') : empty;
    const a = (await n.ask(t, 'qual a diferença do wifi pro bluetooth')).json; expect(a.verified).toBe(true); expect(a.citations.map((c: any) => c.title)).toEqual(['Wi-Fi', 'Bluetooth']); expect(n.calls).toEqual(['api.groq.com']);
  });
});
describe('desambiguação', () => {
  test('nome com vários sentidos vira pergunta; com o sentido dito, responde', async () => {
    n.net = (u) => u.hostname === 'pt.wikipedia.org' ? pages(['Mercúrio (planeta)', 'Mercúrio é o menor planeta do Sistema Solar.'], ['Mercúrio (elemento químico)', 'Mercúrio é um elemento químico metálico, líquido à temperatura ambiente.'], ['Mercúrio (mitologia)', 'Mercúrio é o mensageiro dos deuses na mitologia romana.']) : empty;
    const a = (await n.ask(t, 'o que é mercúrio?')).json; expect(a.notice).toBe('ambiguous'); expect(a.text).toMatch(/planeta.*elemento químico.*mitologia/s); expect(a.verified).toBe(false);
    expect((await n.ask(t, 'o que é o planeta mercúrio?')).json.text).toContain('menor planeta');
    expect((await n.ask(t, 'o elemento químico', { history: [{ role: 'user', text: 'o que é mercúrio?' }, { role: 'assistant', text: a.text }] })).json.text).toContain('metálico');
  });
});
describe('conversa', () => {
  test('continuação leva o assunto anterior para a pergunta', async () => {
    n.net = (u) => { if (u.hostname === 'pt.wikipedia.org') n.bodies.push('BUSCA:' + u.searchParams.get('gsrsearch')); return empty; }; const history = [{ role: 'user', text: 'o que é telescópio?' }, { role: 'assistant', text: 'Um instrumento.' }];
    await n.ask(t, 'e quem inventou?', { history }); await n.ask(t, 'pra que ele serve?', { history }); expect(n.bodies.filter((b) => typeof b === 'string' && b.startsWith('BUSCA:')).every((b) => /telescopio/.test(b))).toBe(true); expect(n.bodies.filter((b) => typeof b === 'string' && b.startsWith('BUSCA:'))).toHaveLength(2);
  });
  test('“Cria um conta” recebe uma pergunta, sem gastar modelo', async () => { const a = (await n.ask(t, 'Cria um conta')).json; expect(a).toMatchObject({ route: 'local', notice: 'clarify' }); expect(a.text).toMatch(/\?/); expect(n.calls).toEqual([]); expect(validate('AskResponse', a)).toEqual([]); });
  test('o modelo é avisado de que “meu” é da pessoa', async () => { n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Certo.') : empty); const r = await n.ask(t, 'estou aprendendo a cozinhar, por onde eu começo?'); expect(r.json.steps).toContain('modelo:groq'); expect(prompts().at(-1).messages[0].content).toMatch(/“meu”.*pessoa.*nunca/s); });
});
describe('memória de verdade no banco', () => {
  const put = (token: string, id: string, data: object | null, base_rev = 0) => n.call('POST', '/v1/sync', { since: 0, changes: [{ collection: 'note', id, base_rev, ...(data ? { data } : { deleted: true }) }] }, { token });
  test('guardar, recuperar, corrigir, isolar e apagar', async () => {
    const c = (await n.ask(t, 'Guarde que meu nome de teste é Atlas')).json; expect(c).toMatchObject({ kind: 'command', command: { name: 'create_note', args: { text: 'meu nome de teste é Atlas' } } });
    const rev = (await put(t, 'm1', c.command.args)).json.rev, q = 'qual é o meu nome de teste?'; expect((await n.ask(t, q)).json.text).toBe('Seu nome de teste é Atlas.');
    const other = (await n.device()).token; expect((await n.ask(other, q)).json.text).not.toContain('Atlas');
    const rev2 = (await put(t, 'm1', { text: 'meu nome de teste é Zênite', about: 'nome teste' }, rev)).json.rev; expect((await n.ask(t, q)).json.text).toBe('Seu nome de teste é Zênite.');
    await put(t, 'm1', null, rev2); const gone = (await n.ask(t, q)).json; expect(gone.text).not.toMatch(/Atlas|Zênite/); expect(gone.confidence).toBe(0);
    expect(JSON.stringify([await n.sql('SELECT * FROM sync_items'), await n.sql('SELECT * FROM answers'), await n.sql('SELECT * FROM knowledge')])).not.toMatch(/Atlas|Zênite/); expect(n.calls).toEqual([]);
  });
});
describe('síntese', () => {
  test('o texto da fonte sai limpo de pronúncia, idioma e nota', () => expect(lead('Osmose (do grego ὠσμός, "impulso"; pronúncia: [ozˈmɔzi]) é a passagem de água[1] por uma membrana.[nota 2] Ela não gasta energia.')).toBe('Osmose é a passagem de água por uma membrana. Ela não gasta energia.'));
  test('com o modelo da própria borda, a definição é reescrita, conferida e reaproveitada; reescrita ruim volta ao trecho', async () => {
    const DB = await n.mf.getD1Database('DB') as any, seen: any[] = [], person = { accountId: 'x', deviceId: 'x', platform: 'web' as const, settings: {} }; let says = '';
    const e = { DB, AI: { run: async (_: string, i: any) => { seen.push(i); return { response: says, usage: { total_tokens: 90 } }; } } }, go = (q: string) => ask(e, { ...DEFAULT_FLAGS, 'research.enabled': 'off' }, person, { question: q });
    await ingest(e, ['Zimbose', 'Zamfose'].map((x) => ({ title: x, body: `${x} é a passagem de água por uma membrana semipermeável, do meio menos concentrado para o mais concentrado, sem gasto de energia.`, source: 'Wikipédia', license: 'CC BY-SA 4.0', url: 'https://pt.wikipedia.org/wiki/' + x })), 'teste');
    says = 'A zimbose acontece quando a água atravessa uma membrana semipermeável, indo do meio menos concentrado para o mais concentrado, sem gastar energia.';
    const a = await go('o que é zimbose?'); expect(a.text).toBe(says + ' [1]'); expect(a).toMatchObject({ verified: true, route: 'knowledge' }); expect(a.citations[0]!.source).toBe('Wikipédia'); expect(seen).toHaveLength(1);
    expect(await go('me explica o que significa zimbose')).toMatchObject({ text: a.text, route: 'semantic_cache' }); expect(seen).toHaveLength(1);
    says = 'A zamfose foi descoberta em 1748 por um padre francês chamado Nollet.'; expect((await go('o que é zamfose?')).text).toMatch(/^Zamfose é a passagem/);
  });
});

describe('avaliação leva à revisão, sem promover nada sozinha', () => {
  const VERBETE: [string, string] = ['Quimbolo', 'Quimbolo é um metal azul encontrado em Zelandir.'], q = 'o que é quimbolo?', judge = (token: string, answer_id: string, extra = {}) => n.call('POST', '/v1/feedback', { answer_id, verdict: 'wrong', question: q, ...extra }, { token });
let h: Record<string, string>; beforeAll(async () => { h = await n.admin(); });   // o código de 6 dígitos vale uma vez só
  const decide = (key: string, body: object) => n.call('POST', '/admin/v1/reviews/' + key, body, { headers: h });
  test('sai do cache, aparece como contestada, espera o administrador, e a correção vale para todos', async () => {
    n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? pages(VERBETE) : empty); const first = (await n.ask(t, q)).json; expect(first.verified).toBe(true);
    expect((await judge(t, first.id)).json.effect).toBe('enviada para revisão'); expect(await n.sql('SELECT 1 FROM answers WHERE id=?', first.id)).toEqual([]);
    const other = (await n.device()).token, seen = (await n.ask(other, q)).json; expect(seen).toMatchObject({ notice: 'under_review', verified: false }); expect(seen.confidence).toBeLessThanOrEqual(0.5); expect(await n.sql("SELECT 1 FROM answers WHERE response LIKE '%Quimbolo%'")).toEqual([]);
    n.net = () => empty; expect((await n.ask(t, q)).json.text).not.toContain('metal azul');   // quem contestou não recebe o mesmo trecho
    expect((await n.call('GET', '/admin/v1/reviews')).status).toBe(401); const list = (await n.call('GET', '/admin/v1/reviews', undefined, { headers: h })).json; expect(list.items).toHaveLength(1); expect(list.items[0]).toMatchObject({ question: q, reports: 1, sources: [{ title: 'Quimbolo' }] }); expect(JSON.stringify(await n.sql('SELECT * FROM reviews'))).not.toMatch(/ac_|account/);
    expect((await decide(list.items[0].key, { action: 'fix' })).status).toBe(400); expect((await decide(list.items[0].key, { action: 'fix', text: 'Quimbolo é uma palavra inventada.' })).json.status).toBe('fixed');
    for (const who of [t, other]) expect((await n.ask(who, 'me explica o que é quimbolo')).json).toMatchObject({ text: 'Quimbolo é uma palavra inventada.', verified: true }); expect((await n.sql("SELECT status FROM knowledge WHERE title='Quimbolo'"))[0].status).toBe('active');
  });
  test('“não servem estas fontes” tira o trecho só desta pergunta', async () => {
    const key = (await n.sql('SELECT key FROM reviews'))[0].key; await decide(key, { action: 'wrong' }); n.net = () => empty; const a = (await n.ask((await n.device()).token, q)).json; expect(a.text).not.toMatch(/metal azul|inventada/); expect(a.notice).not.toBe('under_review');
  });
  test('resposta sem fonte só chega à revisão com a pergunta junto, e dado pessoal fica de fora', async () => {
    expect((await judge(t, 'an_semfonte1', { question: undefined })).json.effect).toBe('registrado'); expect((await judge(t, 'an_semfonte2', { question: 'meu cpf é 529.982.247-25?' })).json.effect).toBe('registrado');
    expect((await judge(t, 'an_semfonte3', { question: 'por que o gato mia?', text: 'Porque sim.' })).json.effect).toBe('enviada para revisão'); const rows = await n.sql("SELECT * FROM reviews WHERE status='open'"); expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ question: 'por que o gato mia?', answer: 'Porque sim.' }); expect(JSON.stringify(await n.sql('SELECT question, answer FROM reviews'))).not.toContain('529');
  });
  test('uma conta não contesta para todos o que ela só declarou, nem troca a pergunta que o administrador vê', async () => {
    n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? pages(['Trambelo', 'Trambelo é um metal verde encontrado em Zelandir.']) : empty); const ask1 = 'o que é trambelo?'; await n.ask(t, ask1);
    await judge((await n.device()).token, 'an_inventado', { question: ask1, text: 'mentira' }); await n.sql('DELETE FROM answers'); const seen = (await n.ask(t, ask1)).json; expect(seen).toMatchObject({ verified: true }); expect(seen.notice).toBeUndefined();
    expect((await judge(t, seen.id, { question: 'qual a capital do Brasil?' })).json.effect).toBe('enviada para revisão'); const rows = await n.sql("SELECT question,answer FROM reviews WHERE answer_id=?", seen.id); expect(rows).toHaveLength(1); expect(rows[0].question).not.toBe('qual a capital do Brasil?'); expect(rows[0].answer).toContain('metal verde');
  });
});
test('recuperação do Supabase com dados inventados não toca no conhecimento', async () => {
  const DB = await n.mf.getD1Database('DB') as any, before = await n.sql('SELECT * FROM knowledge'), real = globalThis.fetch, table = new Map<string, any>();
  globalThis.fetch = (async (u: any, i: any) => { const url = new URL(String(u.url ?? u)); if (i?.method === 'POST') { const b = JSON.parse(i.body); table.set(String(b.first_after), b); return new Response(null, { status: 201 }); } return new Response(JSON.stringify([table.get(url.searchParams.get('first_after')!.slice(3))])); }) as typeof fetch;
  try { const r = await drill({ DB, SUPABASE_URL: 'https://projetoteste1.supabase.co', SUPABASE_SERVICE_KEY: 'x' }); expect(r).toEqual({ items: 3, lost: 3, restored: 3, identical: true, checksum: true, damaged_copy_refused: true, production_changed: false }); } finally { globalThis.fetch = real; }
  expect(await n.sql('SELECT * FROM knowledge')).toEqual(before); expect(await n.sql('SELECT * FROM restore_drill')).toEqual([]); expect([...table.values()][0].saved_at).toMatch(/^1970/);
});

describe('perguntas do proprietário que não podem inventar', () => {
  test('nome que nenhuma fonte conhece não vai para o modelo', async () => {
    n.net = (u) => u.hostname === 'pt.wikipedia.org' ? pages(['Computação quântica', 'Computação quântica usa qubits em um processador.']) : u.hostname === 'api.groq.com' ? chat('O Zorblax 9000 usa 9 mil qubits.') : empty;
    const a = (await n.ask(t, 'como funciona o processador quântico Zorblax 9000?')).json; expect(a).toMatchObject({ kind: 'unavailable', notice: 'not_found', verified: false }); expect(a.text).toContain('Zorblax'); expect(JSON.stringify(a)).not.toContain('9 mil'); expect(n.calls).not.toContain('api.groq.com');
  });
  test('nome conhecido pela fonte, ou busca fora do ar, segue o caminho normal', async () => {
    n.net = (u) => u.hostname === 'pt.wikipedia.org' ? { status: 500 } : u.hostname === 'api.groq.com' ? chat('É uma linguagem de programação.') : empty; expect((await n.ask(t, 'para que se usa o Python no dia a dia?')).json).toMatchObject({ kind: 'answer', notice: 'unsourced' });
  });
  test('conta, sequência e peso saem na hora, sem rede', async () => { for (const [q, w] of [['o que pesa mais, 1 kg de ferro ou 1 kg de algodão?', 'pesam o mesmo'], ['próximo número da sequência 2, 4, 8, 16', '32']] as const) { const a = (await n.ask(t, q)).json; expect(a.route).toBe('local'); expect(a.text).toContain(w); } expect(n.calls).toEqual([]); });
  test('“reformula a resposta” leva a conversa ao modelo e não pesquisa', async () => {
    n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Em outras palavras: a água passa.') : empty); const a = (await n.ask(t, 'reformula a resposta', { history: [{ role: 'user', text: 'o que é osmose?' }, { role: 'assistant', text: 'Osmose é a passagem de água.' }] })).json;
    expect(a.text).toContain('Em outras palavras'); expect(n.calls).not.toContain('pt.wikipedia.org'); expect(JSON.stringify(prompts().at(-1))).toContain('passagem de água');
  });
  test('conversa longa: lembra do começo resumido, sem passar dado pessoal cortado ao meio', async () => {
    n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Comece pela mala.') : empty);
    const talk = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, text: i === 0 ? 'vou viajar para Lisboa em março. ' + 'x'.repeat(190) + ' 529.982.247-25' : `fala ${i}` }));
    await n.ask(t, 'escreve uma lista para a mala', { history: talk }); const sent = JSON.stringify(prompts().at(-1));
    expect(sent).toContain('Lisboa'); expect(sent).toContain('fala 11'); expect(sent).not.toMatch(/529\.?9?/);
  });
});
describe('avaliação da mesma pessoa', () => {
  const setup = async () => { n.net = (u) => (u.hostname === 'pt.wikipedia.org' ? pages(['Trimbolo', 'Trimbolo é um metal verde encontrado em Zelandir.']) : empty); await n.sql("DELETE FROM knowledge WHERE title='Trimbolo'"); await n.sql('DELETE FROM answers'); await n.sql('DELETE FROM reviews'); await n.sql('DELETE FROM knowledge_reports'); await n.sql("DELETE FROM flags WHERE key='models.enabled'"); await n.sql("INSERT INTO flags(key,value) VALUES('models.enabled','off')"); return (await n.ask(t, 'o que é trimbolo?')).json; };
  const vote = (answer_id: string, verdict: string) => n.call('POST', '/v1/feedback', { answer_id, verdict, question: 'o que é trimbolo?' }, { token: t });
  test('repetir “errada” não soma na revisão; trocar para “correta” retira a denúncia', async () => {
    const a = await setup(); await vote(a.id, 'wrong'); await vote(a.id, 'wrong'); expect((await n.sql('SELECT reports FROM reviews'))[0].reports).toBe(1); expect(await n.sql('SELECT * FROM knowledge_reports')).toHaveLength(1);
    await vote(a.id, 'good'); expect(await n.sql('SELECT * FROM knowledge_reports')).toEqual([]); expect(await n.sql('SELECT verdict FROM feedback WHERE answer_id=?', a.id)).toEqual([{ verdict: 'good' }]); expect((await n.sql('SELECT status FROM reviews'))[0].status).toBe('open'); await n.sql("DELETE FROM flags WHERE key='models.enabled'");
  });
  test('“não foi útil” fica registrado, mas não contesta nem apaga a resposta', async () => {
    const a = await setup(); expect((await vote(a.id, 'unhelpful')).json).toEqual({ accepted: true, effect: 'registrado' }); expect(await n.sql('SELECT * FROM reviews')).toEqual([]); expect(await n.sql('SELECT * FROM knowledge_reports')).toEqual([]); expect(await n.sql('SELECT id FROM answers')).toEqual([{ id: a.id }]); await n.sql("DELETE FROM flags WHERE key='models.enabled'");
  });
});
