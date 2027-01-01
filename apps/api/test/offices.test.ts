/** As perguntas dos vídeos de 30/12/2026, com a fala exata. Fontes simuladas, no formato real da Wikidata. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { officeAsked } from '../src/offices.ts';
import { Nexus } from './harness.ts';
let n: Nexus, t: string;
const ALL = '["clima.1","cargos.1","pesquisa.1","gemini.1"]', at = (p: string, d: string) => ({ property: { id: p }, value: { type: 'value', content: { time: `+${d}T00:00:00Z`, precision: 11 } } });
const claim = (id: string, qualifiers: object[], rank = 'normal') => ({ rank, value: { type: 'value', content: id }, qualifiers });
const page = (index: number, id: string, title: string, description: string) => ({ index, title, description, pageprops: { wikibase_item: id } });
const PLACES: Record<string, any[]> = {
  brasil: [page(2, 'Q9', 'Seleção do Brasil', 'seleção de um país'), page(1, 'Q155', 'Brasil', 'país na América do Sul')],
  'sao paulo': [page(1, 'Q174', 'São Paulo', 'cidade mais populosa do Brasil e capital do estado de São Paulo'), page(2, 'Q175', 'São Paulo (estado)', 'unidade federativa do Brasil')],
};
const CLAIMS: Record<string, any[]> = {
  'Q155|P35': [claim('Q1', [at('P580', '2019-01-01'), at('P582', '2023-01-01')]), claim('Q2', [at('P580', '2023-01-01')], 'preferred'), claim('Q3', [at('P580', '2999-01-05')], 'preferred')],
  'Q174|P6': [claim('Q4', [at('P580', '2025-01-01')], 'preferred')], 'Q175|P6': [claim('Q5', [at('P580', '2023-01-01')], 'preferred')],
};
let PEOPLE: any[] = []; const person = (title: string, extract: string) => ({ title, description: 'político brasileiro', extract });
const wiki = (u: URL) => {
  if (u.searchParams.get('prop')?.startsWith('extracts')) return { json: { query: { pages: PEOPLE } } };
  if (u.hostname === 'pt.wikipedia.org') return { json: { query: { pages: PLACES[(u.searchParams.get('gsrsearch') ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()] ?? [] } } };
  const [, id, what] = /items\/(Q\d+)\/(\w+)$/.exec(u.pathname) ?? [], p = u.searchParams.get('property'); return { json: what === 'labels' ? { pt: 'Pessoa ' + id } : { [p!]: CLAIMS[`${id}|${p}`] ?? [] } }; };
const sources = (u: URL) => (['www.wikidata.org', 'pt.wikipedia.org'].includes(u.hostname) ? wiki(u) : { status: 503 });
beforeAll(async () => { n = await Nexus.start({ GROQ_API_KEY: 'gsk_teste', GEMINI_API_KEY: 'chave-de-teste' }); await n.sql(`INSERT INTO flags(key,value) VALUES('channel.stable','{"revision":1,"features":${ALL}}')`); }); afterAll(() => n.stop());
beforeEach(async () => { t = (await n.device()).token; n.calls = []; n.bodies = []; n.net = sources; });

test('sem a fonte, diz que não conseguiu: nunca o texto sobre o país', async () => {
  n.net = () => ({ status: 429, headers: { 'retry-after': '30' } }); const a = (await n.ask(t, 'Pesquisa quem é o presidente do brasil agora')).json; expect(a).toMatchObject({ kind: 'unavailable', notice: 'provider_failed' }); expect(a.text).toContain('Não consegui consultar');
});
test('quem está no cargo hoje vem da fonte, sem modelo: nem quem saiu, nem quem ainda não tomou posse', async () => {
  for (const q of ['Qual o presidente do brasil', 'Quem é o atual presidente do Brasil?', 'Pesquisa quem é o presidente do brasil agora']) { const a = (await n.ask(t, q)).json; expect(a, q).toMatchObject({ kind: 'answer', verified: true }); expect(a.text, q).toMatch(/^Pessoa Q2 ocupa hoje o cargo de presidente \(Brasil\), desde 01\/01\/2023\. Conferido na Wikidata em /); }
  expect(new Set(n.calls)).toEqual(new Set(['pt.wikipedia.org', 'www.wikidata.org'])); expect(n.calls).toHaveLength(3);   // as outras duas saíram do que já foi conferido
  expect((await n.ask(t, 'governador de sp')).json.text).toContain('Pessoa Q5'); expect((await n.ask(t, 'quem é o prefeito de São Paulo hoje?')).json.text).toContain('Pessoa Q4');
});
test('quando o mandato já deveria ter acabado, a Wikidata sozinha não basta', async () => {
  PLACES['santa catarina'] = [page(1, 'Q41115', 'Santa Catarina', 'unidade federativa do Brasil')]; CLAIMS['Q41115|P6'] = [claim('Q7', [at('P580', '2019-01-01')], 'preferred')];
  PEOPLE = [person('Outro', 'Foi governador de Santa Catarina. É o atual presidente de um banco.')]; expect((await n.ask(t, 'quem é o governador de Santa Catarina?')).json).toMatchObject({ kind: 'unavailable', notice: 'not_found' });
  PEOPLE.push(person('Fulano Novo', 'Fulano é um político brasileiro, atual governador de Santa Catarina eleito em 2022.')); const a = (await n.ask(t, 'governador de sc')).json; expect(a.text).toMatch(/^Fulano Novo ocupa hoje o cargo de governador \(Santa Catarina\)\. Conferido na Wikipédia em /); PEOPLE = [];
});
test('recusa por excesso: espera o que a fonte pediu e segue', async () => {
  let refused = 0; n.net = (u) => (u.hostname === 'www.wikidata.org' && !refused++ ? { status: 429, headers: { 'retry-after': '1' } } : u.searchParams.get('gsrsearch') === 'recife' ? { json: { query: { pages: [page(1, 'Q174', 'Recife', 'município e capital de Pernambuco')] } } } : sources(u));
  expect((await n.ask(t, 'prefeito de Recife')).json.text).toContain('Pessoa Q4 ocupa hoje o cargo de prefeito (Recife)');
});
test('reconhece o cargo, e só ele', () => {
  for (const q of ['primeiro-ministro de Portugal', 'nome do prefeito de Itajaí', 'quem é o rei da Espanha', 'quem é a governadora de Pernambuco']) expect(officeAsked(q), q).not.toBeNull();
  for (const q of ['quem foi o presidente do Brasil em 1990', 'salário do prefeito de Itajaí', 'quem é o vice-presidente do Brasil', 'o que faz um governador', 'quem é o presidente', 'quem foi o primeiro presidente do Brasil']) expect(officeAsked(q), q).toBeNull();
});
test('depois de "De qual cidade?", só o nome da cidade basta', async () => {
  const q = (await n.ask(t, 'o clima agora')).json.text; expect(q).toContain('De qual cidade?'); n.calls = [];
  await n.ask(t, 'Itajaí', { history: [{ role: 'user', text: 'o clima agora' }, { role: 'assistant', text: q }] }); expect(n.calls).toEqual(['api.met.no']);
});
test('o teste do Gemini chama o Gemini de verdade e conta o que aconteceu', async () => {
  expect((await n.ask(t, 'o Gemini está funcionando?')).json.text).toContain('ainda não autorizou'); expect(n.calls).toEqual([]);
  expect((await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token: t })).status).toBe(200);
  n.net = (u) => (u.hostname === 'generativelanguage.googleapis.com' ? { json: { choices: [{ message: { content: '42' }, finish_reason: 'stop' }] } } : { status: 503 });
  expect((await n.ask(t, 'testar gemini')).json.text).toMatch(/^O Gemini está funcionando: respondeu agora/); expect(n.calls).toEqual(['generativelanguage.googleapis.com']);
  await n.sql("INSERT INTO flags(key,value) VALUES('limits.models_per_account','0')"); expect((await n.ask(t, 'o gemini está respondendo?')).json.text).toMatch(/^O Gemini está funcionando/);   // o teto da conta não é cota do Gemini
  n.net = () => ({ status: 403 }); expect((await n.ask(t, 'testar o gemini')).json.text).toMatch(/^O Gemini não respondeu agora/);
  await n.sql("UPDATE breakers SET open_until=open_until+9000,last_error='HTTP 429 por dia' WHERE provider='gemini'"); expect((await n.ask(t, 'status do gemini')).json.text).toMatch(/^O Google recusou: a cota gratuita por dia acabou/);
});
