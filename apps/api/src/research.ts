import { fold, normalize, tokens, ttlSeconds, volatility, type Volatility } from '@nexus/core';
import type { Env, Statement } from './env.ts';
import { db, now } from './env.ts';
import { egress, readText } from './http.ts';
import { ingest, type Item, type NewItem } from './knowledge.ts';

/** Propriedades do Wikidata que respondem sozinhas a "X de Y". */
const PROPERTIES: Array<[RegExp, string, string, 'item' | 'time' | 'number', string]> = [
  [/^(?:a )?capital$/, 'P36', 'capital', 'item', 'A capital'], [/^(?:a )?(?:populacao)$/, 'P1082', 'população', 'number', 'A população'], [/^(?:a )?moeda$/, 'P38', 'moeda', 'item', 'A moeda'],
  [/^(?:a )?area(?: territorial)?$/, 'P2046', 'área', 'number', 'A área'], [/^(?:a )?altura|altitude$/, 'P2044', 'altitude', 'number', 'A altitude'], [/^(?:o )?idioma(?: oficial)?|lingua oficial$/, 'P37', 'idioma oficial', 'item', 'O idioma oficial'],
  [/^(?:o )?continente$/, 'P30', 'continente', 'item', 'O continente'], [/^(?:a )?data de nascimento$/, 'P569', 'nascimento', 'time', 'A data de nascimento'], [/^(?:a )?data de morte$/, 'P570', 'morte', 'time', 'A data de morte'],
];
export interface Relation { property: string; predicate: string; subject: string; kind: 'item' | 'time' | 'number'; lead: string }
export function relation(question: string): Relation | null {
  let n = normalize(question).replace(/^(?:qual|quais) (?:e |sao )?(?:a |o )?/, '').replace(/^(?:a |o )/, '');
  let m = n.match(/^quantos habitantes (?:tem|ha n[oa]|vivem n[oa]) (?:o |a )?(.+)$/); if (m) n = `populacao de ${m[1]}`;
  m = n.match(/^(.+?) tem qual (\w+)$/); if (m) n = `${m[2]} de ${m[1]}`;
  m = n.match(/^quando (nasceu|morreu) (.+)$/); if (m) n = `data de ${m[1] === 'nasceu' ? 'nascimento' : 'morte'} de ${m[2]}`;
  m = n.match(/^(.{3,30}?) d(?:e|o|a|os|as) (.{2,60})$/); if (!m) return null;
  // "data de nascimento de X": o nome da relação também tem "de".
  const wide = n.match(/^(data de (?:nascimento|morte)) d(?:e|o|a) (.{2,60})$/), name = (wide ?? m)[1]!, subject = (wide ?? m)[2]!;
  if (/ (?:em|no|na) |\d/.test(subject)) return null;     // recorte de tempo ou lugar muda a pergunta
  for (const [re, property, predicate, kind, lead] of PROPERTIES) if (re.test(name)) return { property, predicate, subject, kind, lead };
  return null;
}
/** Knowledge Graph Agent: a relação já conhecida responde direto, qualquer que seja a frase. */
export const graphOf = (e: Env, r: Relation): Statement => db.st(e, "SELECT k.* FROM edges g JOIN knowledge k ON k.id=g.knowledge_id WHERE g.subject=? AND g.predicate=? AND k.status='active' AND (k.expires_at IS NULL OR k.expires_at>?)", fold(r.subject), r.predicate, now());

const headers = (e: Env): Record<string, string> => ({ 'user-agent': e.HTTP_USER_AGENT ?? 'NexusKnowledge/1.0 (assistant; cached lookups)', accept: 'application/json' });
async function get(e: Env, url: string, signal?: AbortSignal): Promise<any> {
  const r = await egress(url, { headers: headers(e), timeoutMs: 5000, ...(signal ? { signal } : {}) });
  if (!r.ok) { await r.body?.cancel(); throw new Error('fonte respondeu ' + r.status); }
  return JSON.parse(await readText(r, 2_000_000));   // o limite vale mesmo sem tamanho declarado
}
const query = (o: Record<string, string>): string => new URLSearchParams({ format: 'json', formatversion: '2', ...o }).toString();

async function wikidata(e: Env, r: Relation, lang: string, v: Volatility, signal?: AbortSignal): Promise<NewItem[]> {
  const api = 'https://www.wikidata.org/w/api.php?', found = await get(e, api + query({ action: 'wbsearchentities', search: r.subject, language: lang, uselang: lang, limit: '1', type: 'item' }), signal);
  const id = found.search?.[0]?.id; if (!/^Q\d+$/.test(id ?? '')) return [];
  const said = tokens(r.subject), named = tokens(`${found.search[0].label ?? ''} ${found.search[0].match?.text ?? ''}`);
  // Nascimento e morte são de uma pessoa certa: "João Silva" não serve para quem perguntou por "João Pereira".
  if (!(r.kind === 'time' ? said.every((w) => named.includes(w)) : said.some((w) => named.includes(w)))) return [];
  const entity = (await get(e, api + query({ action: 'wbgetentities', ids: id, props: 'labels|claims', languages: `${lang}|pt|en` }), signal)).entities?.[id];
  const label = (x: any): string => x?.labels?.[lang]?.value ?? x?.labels?.pt?.value ?? x?.labels?.en?.value ?? '';
  const claims = ((entity?.claims?.[r.property] ?? []) as any[]).filter((c) => c.rank !== 'deprecated' && !c.qualifiers?.P582 && c.mainsnak?.datavalue);
  const when = (c: any): string => c.qualifiers?.P585?.[0]?.datavalue?.value?.time ?? '';
  const claim = claims.sort((a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred') || when(b).localeCompare(when(a)))[0]; if (!claim) return [];
  const value = claim.mainsnak.datavalue.value; let object = '';
  if (r.kind === 'item') { if (!/^Q\d+$/.test(value.id ?? '')) return []; object = label((await get(e, api + query({ action: 'wbgetentities', ids: value.id, props: 'labels', languages: `${lang}|pt|en` }), signal)).entities?.[value.id]); }
  else if (r.kind === 'time') { const m = String(value.time).match(/^\+(\d{4})-(\d\d)-(\d\d)/); if (m && value.precision >= 11) object = `${m[3]}/${m[2]}/${m[1]}`; else if (m) object = m[1]!; }
  else { object = new Intl.NumberFormat('pt-BR').format(Number(value.amount)); const y = when(claim).match(/\+(\d{4})/)?.[1]; if (r.property === 'P1082' && y) object += ` habitantes (${y})`; else if (r.property === 'P2046' && String(value.unit).endsWith('/Q712226')) object += ' km²'; else if (r.property === 'P2044' && String(value.unit).endsWith('/Q11573')) object += ' metros'; else if (r.property !== 'P1082') return []; }
  const subject = label(entity) || r.subject; if (!object) return [];
  return [{ title: `${subject}: ${r.predicate}`, body: `${r.lead} de ${subject} é ${object}.`, source: 'Wikidata', license: 'CC0 1.0', url: `https://www.wikidata.org/wiki/${id}#${r.property}`, language: lang, ttl: ttlSeconds(v), edge: { subject: fold(r.subject), predicate: r.predicate, object } }];
}
async function wikipedia(e: Env, terms: string, lang: string, v: Volatility, signal?: AbortSignal): Promise<NewItem[]> {
  const j = await get(e, `https://${lang}.wikipedia.org/w/api.php?` + query({ action: 'query', generator: 'search', gsrsearch: terms, gsrlimit: '6', prop: 'extracts|info|pageprops', exintro: '1', explaintext: '1', exlimit: '6', inprop: 'url', ppprop: 'disambiguation', redirects: '1' }), signal);
  return near(terms, ((j.query?.pages ?? []) as any[]).filter((p) => p.extract && !(p.pageprops && 'disambiguation' in p.pageprops) && new URL(p.fullurl).hostname === `${lang}.wikipedia.org`).sort((a, b) => a.index - b.index)
    .map((p) => ({ title: p.title, body: p.extract, source: 'Wikipédia', license: 'CC BY-SA 4.0', url: p.fullurl, author: 'Colaboradores da Wikipédia', language: lang, published_at: String(p.touched ?? '').slice(0, 10), ttl: ttlSeconds(v) })));
}
/** A busca da enciclopédia devolve seis artigos. Ficam os três primeiros e os que têm no título todas as palavras do assunto: cada item guardado custa umas seis linhas da cota do banco. */
function near(terms: string, list: NewItem[]): NewItem[] {
  const want = tokens(terms), exact = (t: string): boolean => { const have = tokens(t.replace(/\(.*?\)/, '')); return want.length > 0 && have.length <= want.length && have.every((w) => want.includes(w)); };
  return list.filter((x, i) => i < 3 || exact(x.title));
}
/** Só dados bibliográficos: título, autores, ano e DOI. Resumos e textos podem ter outra licença. */
async function crossref(e: Env, terms: string, signal?: AbortSignal): Promise<NewItem[]> {
  const j = await get(e, 'https://api.crossref.org/works?' + new URLSearchParams({ query: terms, rows: '3', select: 'DOI,title,author,issued,container-title' }), signal);
  return ((j.message?.items ?? []) as any[]).filter((w) => w.title?.[0] && w.DOI).map((w) => {
    const authors = (w.author ?? []).slice(0, 3).map((a: any) => [a.given, a.family].filter(Boolean).join(' ')).join(', '), year = w.issued?.['date-parts']?.[0]?.[0];
    return { title: w.title[0], body: `Trabalho científico: "${w.title[0]}"${authors ? `, de ${authors}` : ''}${w['container-title']?.[0] ? `, publicado em ${w['container-title'][0]}` : ''}${year ? ` (${year})` : ''}. DOI ${w.DOI}.`, source: 'Crossref', license: 'Metadados abertos (Crossref)', url: 'https://doi.org/' + w.DOI, topic: 'ciencia', ttl: ttlSeconds('stable') };
  });
}
// ---- números oficiais: IBGE e Banco Mundial
const INDICATORS: Array<[RegExp, string, string, (n: number) => string]> = [
  [/\bpib per capita\b/, 'NY.GDP.PCAP.CD', 'PIB per capita', (n) => `US$ ${round(n, 0)}`], [/\b(?:pib|produto interno bruto)\b/, 'NY.GDP.MKTP.CD', 'PIB', (n) => 'US$ ' + large(n)],
  [/\binflacao\b/, 'FP.CPI.TOTL.ZG', 'inflação', (n) => round(n, 1) + '%'], [/\b(?:(?:taxa de )?desemprego)\b/, 'SL.UEM.TOTL.ZS', 'taxa de desemprego', (n) => round(n, 1) + '%'],
  [/\bexpectativa de vida\b/, 'SP.DYN.LE00.IN', 'expectativa de vida', (n) => round(n, 1) + ' anos'], [/\b(?:populacao|habitantes|(?:pessoas|gente) (?:vivem?|moram?|tem|ha|existem?))\b/, 'SP.POP.TOTL', 'população', (n) => round(n, 0) + ' pessoas'],
];
const round = (n: number, d: number): string => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: d }).format(n);
const large = (n: number): string => { const [by, one, many] = n >= 1e12 ? [1e12, 'trilhão', 'trilhões'] : n >= 1e9 ? [1e9, 'bilhão', 'bilhões'] : [1e6, 'milhão', 'milhões']; return `${round(n / by, 2)} ${n / by < 2 ? one : many}`; };
/** Só o que não muda a pergunta. Sobrando outra palavra ("população carcerária", "do estado de"), o número do país não responde. */
const PLAIN = /\b(?:qual|quais|quantos|quantas|quanto|e|foi|era|sao|a|o|as|os|de|do|da|dos|das|no|na|nos|nas|em|que|existe|existem|ha|tem|tinha|possui|possuia|vive|vivem|mora|moram|pessoas|gente|numero|total|media|estimad[oa]|estimativa|atual|atualmente|ano|anual|taxa|pais)\b/g;
let countries: Map<string, string> | undefined;
function countryOf(name: string): { code: string; label: string } | null {
  const names = new Intl.DisplayNames('pt', { type: 'region' });
  if (!countries) { countries = new Map([['eua', 'US']]); for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) { const c = String.fromCharCode(a, b), n = names.of(c); if (n && n !== c && !/^(?:EU|EZ|UN|XA|XB|ZZ|QO)$/.test(c)) countries.set(tokens(fold(n)).join(' '), c); } }
  const code = countries.get(tokens(name).join(' ')); return code ? { code, label: names.of(code)! } : null;
}
export interface Figure { series: string; name: string; show(n: number): string; code: string; country: string; year: number | null }
/** País, número e, se a pessoa disse, o ano. O ano corrente vale como "o mais recente", porque o número dele ainda não fechou. */
export function figure(question: string, today = new Date()): Figure | null {
  const n = normalize(question), found = INDICATORS.find(([re]) => re.test(n)); if (!found) return null;
  const said = n.match(/\b(?:19[6-9]\d|20\d\d)\b/g) ?? [], year = said[0] ? Number(said[0]) : null; if (said.length > 1 || year && year > today.getUTCFullYear()) return null;
  const c = countryOf(n.replace(found[0], ' ').replace(/\b\d{4}\b/g, ' ').replace(PLAIN, ' ').replace(/\s+/g, ' ').trim()); if (!c) return null;
  return { series: found[1], name: found[2], show: found[3], code: c.code, country: c.label, year: year === today.getUTCFullYear() ? null : year };
}
/** A projeção oficial do dia, a mesma do relógio da população do IBGE. */
async function ibge(e: Env, signal?: AbortSignal): Promise<NewItem[]> {
  const j = await get(e, 'https://servicodados.ibge.gov.br/api/v1/projecoes/populacao/BR', signal), n = Number(j?.projecao?.populacao), day = String(j?.horario ?? '').match(/^\d{2}\/\d{2}\/\d{4}/)?.[0]; if (!(n > 1e8 && n < 1e9) || !day) return [];
  return [{ title: 'Brasil: população', body: `O Brasil tem cerca de ${large(n)} de habitantes. A projeção do IBGE para ${day} é de ${round(n, 0)} pessoas.`, source: 'IBGE', license: 'Dados abertos governamentais', url: 'https://www.ibge.gov.br/apps/populacao/projecao/', language: 'pt', topic: 'geografia', ttl: ttlSeconds('volatile') }];
}
async function worldbank(e: Env, f: Figure, signal?: AbortSignal): Promise<NewItem[]> {
  const j = await get(e, `https://api.worldbank.org/v2/country/${f.code}/indicator/${f.series}?` + new URLSearchParams({ format: 'json', ...(f.year ? { date: String(f.year) } : { mrnev: '1' }) }), signal), r = j?.[1]?.[0];
  if (typeof r?.value !== 'number' || !/^\d{4}$/.test(r.date ?? '')) return [];
  return [{ title: `${f.country}: ${f.name} (${r.date})`, body: `${f.country}, ${r.date}: ${f.name} de ${f.show(r.value)}, segundo o Banco Mundial.${f.year ? '' : ' É o dado mais recente publicado.'}`, source: 'Banco Mundial', license: 'CC BY 4.0', url: `https://data.worldbank.org/indicator/${f.series}?locations=${f.code}`, language: 'pt', topic: 'economia', ttl: ttlSeconds('volatile') }];
}
/** Fontes de um número só: o que elas dizem é a resposta inteira. */
export const EXACT = new Set(['Wikidata', 'IBGE', 'Banco Mundial']);
/** "fotos de X" pede imagem; "como tirar foto de X" não. */
export const imageSubject = (q: string): string | null => normalize(q).match(/^(?:(?:me )?(?:mostra|mostre|procura|procure|busca|busque|quero ver|ver) )?(?:me )?(?:uma? |as |os |umas )?(?:imagem|imagens|foto|fotos|fotografias?) d(?:e|o|a|os|as) (.{2,80})$/)?.[1] ?? null;
/** Só o endereço da página do arquivo, com autor e licença dele. A miniatura é montada na tela, quando aparece. */
async function commons(e: Env, subject: string, signal?: AbortSignal): Promise<NewItem[]> {
  const j = await get(e, 'https://commons.wikimedia.org/w/api.php?' + query({ action: 'query', generator: 'search', gsrsearch: 'filetype:bitmap ' + subject, gsrnamespace: '6', gsrlimit: '8', prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiextmetadatafilter: 'LicenseShortName|Artist' }), signal);
  const plain = (x: unknown): string => String(x ?? '').replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  return ((j.query?.pages ?? []) as any[]).sort((a, b) => a.index - b.index).flatMap((p) => {
    const i = p.imageinfo?.[0], page = String(i?.descriptionurl ?? ''), title = String(p.title ?? '').replace(/^[^:]+:/, ''); if (!page.startsWith('https://commons.wikimedia.org/wiki/File:') || !/^image\/(?:jpeg|png|webp)$/.test(i.mime)) return [];
    const author = plain(i.extmetadata?.Artist?.value) || 'Autor não informado'; return [{ title, body: `Imagem de ${subject}: ${title}.`, source: 'Wikimedia Commons', license: plain(i.extmetadata?.LicenseShortName?.value), url: page, author, topic: 'imagem', ttl: ttlSeconds('stable') }];
  });
}
export const pictures = async (e: Env, subject: string, signal?: AbortSignal): Promise<Item[]> => (await ingest(e, await commons(e, subject, signal), 'pesquisa')).items.filter((i) => i.status === 'active').slice(0, 4);
const FILLER = /^(?:qual|quais|que|o|a|os|as|e|foi|sao|quem|quando|onde|como|quanto|quantos|por|significa|explica|fale|sobre|me|um|uma|de|do|da)$/;
export const terms = (q: string): string => { const w = normalize(q).replace(/^para (?:o )?que (?=(?:se )?(?:serve|usa))/, '').replace(/^onde (?:e que )?(?:ficam?|se localizam?) (?=\S)/, '').split(' '); while (w.length > 1 && FILLER.test(w[0]!)) w.shift(); while (w.length > 1 && /^(?:funcionam?|servem?|trabalham?|o|a|os|as)$/.test(w[0]!)) w.shift(); return w.join(' ').slice(0, 120); };

/** Um assunto de uma comparação: só a enciclopédia, com o nome puro. */
export async function lookUp(e: Env, subject: string, lang: string, signal?: AbortSignal): Promise<Item[]> { return (await ingest(e, await wikipedia(e, subject, lang, 'stable', signal), 'pesquisa')).items.filter((i) => i.status === 'active'); }
/** Research Agent: para na primeira fonte que responde. Falha de uma fonte não impede a outra. */
export async function research(e: Env, question: string, lang: string, signal?: AbortSignal): Promise<{ items: Item[]; failed: boolean; steps: string[] }> {
  const v = volatility(question), steps: string[] = []; let failed = false; const found: Item[] = [];
  const attempt = async (name: string, f: () => Promise<NewItem[]>): Promise<Item[]> => {
    try { const got = await f(); steps.push(`${name}:${got.length}`); return got.length ? (await ingest(e, got, 'pesquisa')).items : []; } catch (x) { if (signal?.aborted) throw x; failed = true; steps.push(name + ':falhou'); return []; }
  };
  // O número oficial vem antes: para o Brasil de hoje, o IBGE; para economia e anos passados, o Banco Mundial. Sem ele, seguem as outras fontes.
  const fig = figure(question);
  if (fig) { const home = fig.code === 'BR' && fig.series === 'SP.POP.TOTL' && !fig.year; found.push(...await attempt(home ? 'ibge' : 'worldbank', () => home ? ibge(e, signal) : worldbank(e, fig, signal))); if (found.length) return { items: found, failed: false, steps }; }
  const r = relation(question);
  if (r) { found.push(...await attempt('wikidata', () => wikidata(e, r, lang, v, signal))); if (found.length) return { items: found, failed, steps }; }
  if (/\b(?:artigos? cientificos?|estudos? sobre|papers?|doi)\b/.test(normalize(question))) { found.push(...await attempt('crossref', () => crossref(e, terms(question), signal))); if (found.length) return { items: found, failed, steps }; }
  found.push(...await attempt('wikipedia', () => wikipedia(e, terms(question), lang, v, signal)));
  return { items: found, failed: failed && !found.length, steps };
}
