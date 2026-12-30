/** O teste em aparelho real de 30/12/2026, com as falas exatas. Fontes e modelo simulados. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { detectIntent, smallTalk, topicOfSearch } from '@nexus/core';
import { figure } from '../src/research.ts';
import { clock } from '../../web/src/platform.ts';
import { Nexus } from './harness.ts';
let n: Nexus, t: string; const chat = (text: string) => ({ json: { choices: [{ message: { content: text }, finish_reason: 'stop' }] } }), empty = { json: { query: { pages: [] } } };
beforeAll(async () => { n = await Nexus.start({ GROQ_API_KEY: 'gsk_teste' }); }); afterAll(() => n.stop());
beforeEach(async () => { t = (await n.device()).token; n.calls = []; n.bodies = []; n.net = () => empty; for (const x of ['breakers', 'answers', 'knowledge']) await n.sql('DELETE FROM ' + x); });

test('a hora e a data são do aparelho, do jeito que se fala', async () => {
  for (const q of ['você pode me dizer que hora é', 'que horas são agora?', 'me diz as horas', 'hoje é que dia?', 'que dia da semana é hoje', 'em que ano estamos', 'e a data de hoje?']) expect(detectIntent(q).command?.name, q).toBe('show_time');
  for (const q of ['que dia?', 'que horas', 'que horas abre o banco', 'que horas são em Tóquio', 'que dia é o carnaval', 'qual a data da independência', 'que horas é o jogo']) expect(detectIntent(q).command?.name, q).toBeUndefined();
  const a = (await n.ask(t, 'você pode me dizer que hora é')).json; expect(a).toMatchObject({ kind: 'command', command: { name: 'show_time' } }); expect(n.calls).toEqual([]);
  expect(clock(new Date(2026, 11, 30, 12, 4))).toBe('São 12:04 de quarta-feira, 30 de dezembro de 2026.'); expect(clock(new Date(2026, 11, 30, 1, 4))).toMatch(/^É 01:04/);
});
test('sabe que pesquisa, e não promete o Google', async () => {
  const a = (await n.ask(t, 'você tem acesso para pesquisar alguma coisa para mim')).json; expect(a.text).toMatch(/^Consigo, sim\..*IBGE/); expect(a.route).toBe('local'); expect(n.calls).toEqual([]);
  expect(smallTalk('você pode pesquisar no Google?')).toMatch(/^O Google, não/); expect(smallTalk('quais são suas ferramentas?')).toMatch(/^Pesquiso e mostro as fontes/);
  expect(smallTalk('você pode pesquisar a capital da França?')).toBeNull();
  n.net = (u) => (u.hostname === 'api.groq.com' ? chat('Claro.') : empty); await n.ask(t, 'escreva um texto sobre amizade'); expect(JSON.stringify(n.bodies)).toContain('O ELONEXT pesquisa em fontes abertas');
});
test('a ordem de pesquisar não entra na busca', async () => {
  for (const [q, s] of [['Pesquisa onde fica o Brasil', 'onde fica o Brasil'], ['Você pode pesquisar a história de Roma?', 'a história de Roma?'], ['pesquisa pra mim quem foi Pelé', 'quem foi Pelé'], ['pesquise na internet sobre energia solar', 'energia solar'], ['pesquisa de mercado o que é', 'pesquisa de mercado o que é'], ['busca binária', 'busca binária']]) expect(topicOfSearch(q!)).toBe(s);
  let asked = ''; const page = (i: number, title: string, extract: string) => ({ pageid: i, index: i, title, extract, touched: '2026-10-02T10:00:00Z', fullurl: 'https://pt.wikipedia.org/wiki/' + title });
  n.net = (u) => { if (u.hostname === 'pt.wikipedia.org') { asked = u.searchParams.get('gsrsearch')!; return { json: { query: { pages: [page(1, 'Geografia', 'A geografia do Brasil estuda o território.'), page(2, 'Brasil', 'O Brasil fica na América do Sul e é banhado pelo oceano Atlântico.')] } } }; } return u.hostname === 'api.groq.com' ? chat('O Brasil fica na América do Sul [1] [2].') : empty; };
  const a = (await n.ask(t, 'Pesquisa onde fica o Brasil')).json; expect(asked).toBe('brasil'); expect(a.verified, JSON.stringify(a)).toBe(true); expect(a.text).toMatch(/^O Brasil fica na América do Sul/); expect(a.citations.map((c: any) => c.title)).toContain('Brasil');
});
test('habitantes do Brasil vêm do IBGE, sem enciclopédia nem modelo', async () => {
  n.net = (u) => (u.hostname === 'servicodados.ibge.gov.br' ? { json: { localidade: 'BR', horario: '30/12/2026 12:05:00', projecao: { populacao: 214211951 } } } : empty);
  const a = (await n.ask(t, 'Qual que é a média de habitantes que o Brasil possui em ' + new Date().getUTCFullYear())).json; expect(a.text).toBe('O Brasil tem cerca de 214,21 milhões de habitantes. A projeção do IBGE para 30/12/2026 é de 214.211.951 pessoas.'); expect(a).toMatchObject({ verified: true, route: 'research' }); expect(a.citations[0].source).toBe('IBGE'); expect(n.calls).toEqual(['servicodados.ibge.gov.br']);
});
test('economia e anos passados vêm do Banco Mundial; se ele falhar, a pesquisa continua', async () => {
  n.net = (u) => (u.hostname === 'api.worldbank.org' ? { json: [{ page: 1 }, [{ date: '2024', value: 638365455340.7 }]] } : empty);
  const a = (await n.ask(t, 'qual o PIB da Argentina?')).json; expect(a.text).toContain('US$ 638,37 bilhões'); expect(a.citations[0]).toMatchObject({ source: 'Banco Mundial', url: 'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD?locations=AR' });
  n.calls = []; n.net = (u) => (u.hostname === 'api.worldbank.org' ? { status: 503 } : empty); await n.ask(t, 'qual a inflação do Chile?'); expect(n.calls).toEqual(expect.arrayContaining(['api.worldbank.org', 'pt.wikipedia.org']));
  const at = new Date(Date.UTC(2026, 11, 30)); expect(figure('população do Brasil em 1980', at)).toMatchObject({ code: 'BR', year: 1980 });
  for (const q of ['população carcerária do Brasil', 'população do estado de São Paulo', 'pib do Brasil em 2040', 'inflação', 'diferença entre o pib do Brasil e da Argentina']) expect(figure(q, at), q).toBeNull();
});
