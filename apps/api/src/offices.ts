/** Quem ocupa um cargo público agora, pela Wikidata, conferido na Wikipédia quando o mandato já deveria ter acabado. Cargo muda: a resposta traz desde quando e em que dia foi conferida, e o modelo nunca responde isso de memória. */
import { normalize, tokens } from '@nexus/core';
import type { Env } from './env.ts';
import { AGENT, egress, readText } from './http.ts';
import { take } from './limits.ts';

export interface Office { word: string; subject: string; property: 'P35' | 'P6'; kind: 'country' | 'state' | 'city' }
export interface Holder { name: string; place: string; since: string | null; url: string; source: 'Wikidata' | 'Wikipédia'; at: number }
const PLACE = '(?:pais|estado|cidade|municipio)', NOW = '(?:agora|hoje|atual|atualmente|neste momento|no momento|hoje em dia)';
const ASK = new RegExp(`^(?:(?:me )?(?:fal[ae]|diz|diga|mostr[ae]|quero saber|sabe)(?: me)? )?(?:(?:quem|qual)(?: que)?(?: e| esta como)?(?: hoje| agora| atualmente)?(?: o nome d[oa])? ?|(?:o )?nome d[oa] )?(?:[oa] )?(?:atual )?(president[ea]|governador[a]?|prefeit[oa]|primeir[oa] ministr[oa]|chanceler|rei|rainha)(?: atual)? (?:d[aeo]s?|em|n[oa]s?) (?:${PLACE} d[aeo]s? )?(.{2,50}?)(?: ${NOW})*$`);
export const UF: Record<string, string> = { ac: 'Acre', al: 'Alagoas', ap: 'Amapá', am: 'Amazonas', ba: 'Bahia', ce: 'Ceará', df: 'Distrito Federal', es: 'Espírito Santo', go: 'Goiás', ma: 'Maranhão', mt: 'Mato Grosso', ms: 'Mato Grosso do Sul', mg: 'Minas Gerais', pa: 'Pará', pb: 'Paraíba', pr: 'Paraná', pe: 'Pernambuco', pi: 'Piauí', rj: 'Rio de Janeiro', rn: 'Rio Grande do Norte', rs: 'Rio Grande do Sul', ro: 'Rondônia', rr: 'Roraima', sc: 'Santa Catarina', sp: 'São Paulo', se: 'Sergipe', to: 'Tocantins' };
/** Null: não é isso ("quem foi o presidente em 1990", "vice-presidente", "salário do prefeito"). */
export function officeAsked(question: string): Office | null {
  const m = normalize(question).match(ASK); if (!m || /\d|\b(?:eleit[oa]|antes|depois|primeir[oa]|ultim[oa]|e)\b/.test(m[2]!)) return null;
  const word = m[1]!, kind = word.startsWith('governador') ? 'state' : word.startsWith('prefeit') ? 'city' : 'country', subject = kind === 'state' ? UF[m[2]!] ?? m[2]! : m[2]!;
  return { word, subject, kind, property: /^(?:president|rei|rainha)/.test(word) ? 'P35' : 'P6' };
}
/** O mesmo nome é cidade e estado ("São Paulo"): a descrição da fonte separa. Sem descrição que sirva, não se adivinha. */
const IS = { country: /\b(?:pa[ií]s|rep[uú]blica|reino|estado soberano|na[cç][aã]o)\b/i, state: /^(?:estado|unidade federativa)\b.*\bbrasil/i, city: /\b(?:munic[ií]pio|cidade|capital)\b/i };
const H = 3_600_000, /** Quatro anos e a semana da posse. */ TERM = 1465 * 24 * H, FRESH = 6 * H, OLD = 7 * 24 * H, kept = new Map<string, Holder>();
/** A fonte limita as chamadas. A última resposta conferida fica guardada e, se ela recusar, ainda vale por até uma semana, com o dia em que foi conferida. */
export async function holder(e: Env, o: Office, signal?: AbortSignal, now = Date.now()): Promise<Holder | null> {
  const key = `cargo:${o.property}|${o.kind}|${normalize(o.subject)}`; let old = kept.get(key);
  if (!old && e.HOT) { const h = await e.HOT.get(key).catch(() => null); if (h) kept.set(key, old = JSON.parse(h) as Holder); } if (old && now - old.at < FRESH) return old;
  try {
    const h = await seek(e, o, signal, now); if (!h) return null; if (kept.size > 300) kept.clear(); kept.set(key, h);
    if (e.HOT && await take(e, 'kv', 800)) await e.HOT.put(key, JSON.stringify(h), { expirationTtl: OLD / 1000 }).catch(() => {}); return h;
  } catch (x) { if (signal?.aborted || !old || now - old.at > OLD) throw x; return old; }
}
const NICK: Record<string, string> = { eua: 'estados unidos', usa: 'estados unidos', 'estados unidos da america': 'estados unidos', inglaterra: 'reino unido', holanda: 'paises baixos' };
/** O lugar pela Wikipédia (que já diz o item da Wikidata); o cargo e o nome pela API REST da Wikidata. */
async function seek(e: Env, o: Office, signal: AbortSignal | undefined, now: number): Promise<Holder | null> {
  let waits = 2;
  const get = async (url: string): Promise<any> => {
    const r = await egress(url, { headers: { 'user-agent': e.HTTP_USER_AGENT ?? AGENT, accept: 'application/json' }, timeoutMs: 5000, ...(signal ? { signal } : {}) });
    // Recusa por excesso diz quanto esperar: espera curta, e poucas vezes.
    const wait = Number(r.headers.get('retry-after') ?? 1); if (r.status === 429 && wait <= 3 && waits-- > 0) { await r.body?.cancel(); await new Promise((ok) => setTimeout(ok, Math.max(1, wait) * 1000 + 200)); signal?.throwIfAborted(); return get(url); }
    if (r.status === 404) { await r.body?.cancel(); return {}; } if (!r.ok) { await r.body?.cancel(); throw new Error('fonte respondeu ' + r.status); } return JSON.parse(await readText(r, 1_000_000));
  };
  const subject = NICK[normalize(o.subject)] ?? o.subject, said = tokens(subject);
  const pages = Object.values((await get('https://pt.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: subject, gsrlimit: '10', gsrnamespace: '0', prop: 'pageprops|description', ppprop: 'wikibase_item' }))).query?.pages ?? {}) as any[];
  const at = pages.filter((x) => /^Q\d+$/.test(x.pageprops?.wikibase_item ?? '') && IS[o.kind].test(x.description ?? '')).map((x) => ({ id: String(x.pageprops.wikibase_item), index: Number(x.index), label: String(x.title).replace(/ \([^)]*\)$/, '') }))
    .filter((x) => { const l = tokens(x.label); return l.length === said.length && said.every((w) => l.includes(w)); }).sort((a, b) => a.index - b.index)[0]; if (!at) return null;
  const items = 'https://www.wikidata.org/w/rest.php/wikibase/v1/entities/items/', qualifier = (c: any, p: string): any => c.qualifiers?.find((q: any) => q.property?.id === p), time = (c: any, p: string): string => String(qualifier(c, p)?.value?.content?.time ?? ''), today = '+' + new Date(now).toISOString().slice(0, 10);
  // Quem já saiu e quem ainda não tomou posse ficam de fora.
  const claims = (((await get(`${items}${at.id}/statements?property=${o.property}`))[o.property] ?? []) as any[]).filter((c) => c.rank !== 'deprecated' && /^Q\d+$/.test(c.value?.content ?? '') && !(qualifier(c, 'P582') && (time(c, 'P582') || '+0').slice(0, 11) <= today) && !(time(c, 'P580').slice(0, 11) > today))
    .sort((a, b) => Number(b.rank === 'preferred') - Number(a.rank === 'preferred') || time(b, 'P580').localeCompare(time(a, 'P580')));
  const id = claims[0]?.value.content; if (!id) return null;
  const labels = await get(`${items}${id}/labels`), name = labels['pt-br'] ?? labels.pt ?? labels.mul ?? labels.en; if (!name) return null;
  const s = qualifier(claims[0], 'P580')?.value?.content, d = String(s?.time ?? '').match(/^\+(\d{4})-(\d\d)-(\d\d)/), since = !d ? null : s.precision >= 11 ? `${d[3]}/${d[2]}/${d[1]}` : d[1]!;
  const h: Holder = { name, place: at.label, since, url: `https://www.wikidata.org/wiki/${at.id}#${o.property}`, source: 'Wikidata', at: now };
  // A Wikidata demora a trocar quem saiu (em 30/12/2026 ainda dava o governador anterior de Santa Catarina). Passado o tempo de um mandato, só vale com a Wikipédia dizendo "atual".
  const began = Date.parse(time(claims[0], 'P580').slice(1, 11)); if (o.kind === 'country' && at.id !== 'Q155' || now - began < TERM) return h;
  const role = o.word.replace(/^(governador|prefeit|president).*/, '$1'), says = new RegExp(`\\batual ${role}\\w* d[aeo] (?:(?:estado|cidade|municipio|republica) d[aeo] )?${normalize(at.label)}(?! d[aeo] )\\b`);
  const people = Object.values((await get('https://pt.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: `atual ${o.word} de ${at.label}`, gsrlimit: '10', gsrnamespace: '0', prop: 'extracts|description', exintro: '1', explaintext: '1', exlimit: '10' }))).query?.pages ?? {}) as any[];
  const now_ = people.filter((x) => /pol[ií]tic/i.test(x.description ?? '') && says.test(normalize(x.extract ?? ''))); if (now_.length !== 1) return null;
  const who = String(now_[0].title).replace(/ \([^)]*\)$/, ''), same = tokens(who).every((w) => tokens(name).includes(w));
  return same ? h : { name: who, place: at.label, since: null, url: 'https://pt.wikipedia.org/wiki/' + encodeURIComponent(String(now_[0].title).replace(/ /g, '_')), source: 'Wikipédia', at: now };
}
export const heldBy = (o: Office, h: Holder): string => `${h.name} ocupa hoje o cargo de ${o.word.replace(' ', '-')} (${h.place})${h.since ? `, desde ${h.since}` : ''}. Conferido na ${h.source} em ${new Date(h.at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`;
