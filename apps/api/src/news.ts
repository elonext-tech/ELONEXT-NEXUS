/** Notícias do dia pelo canal RSS oficial da Agência Brasil. Só título, data e endereço: a matéria fica lá, e nada entra no acervo. */
import { fold, normalize, suspicious, tokens } from '@nexus/core';
import type { Env } from './env.ts';
import { egress, readText } from './http.ts';

export interface Headline { title: string; url: string; at: number }
const FEEDS: Array<[RegExp, string]> = [[/\b(?:politica|governo|congresso|eleic(?:ao|oes))\b/, 'politica'], [/\b(?:economia|dolar|mercado|emprego)\b/, 'economia'], [/\b(?:esportes?|futebol)\b/, 'esportes'], [/\b(?:saude|vacina)\b/, 'saude'], [/\b(?:educacao|enem)\b/, 'educacao'], [/\b(?:mundo|internaciona(?:l|is))\b/, 'internacional'], [/\bjustica\b/, 'justica']];
const FRESH = 10 * 60_000, OLD = 48 * 3_600_000;
const kept = new Map<string, { at: number; list: Headline[] }>();

/** "quais as notícias de hoje sobre saúde": o assunto é "saúde"; sem assunto, vazio. Null: não é pedido de notícia. */
export function newsAbout(question: string): string | null {
  const n = normalize(question); if (/^(?:o que (?:aconteceu|esta acontecendo|rolou)|quais sao os destaques) (?:hoje|no brasil|no mundo)(?: (?:hoje|no brasil|no mundo))*$/.test(n)) return /mundo/.test(n) ? 'mundo' : '';
  const m = n.match(/^(?:(?:quais|qual|que|tem|ha|quero|ver|ler|mostra|mostre|me|conta|conte|da|as|a|sao|e|ultimas?|principais|alguma|umas?) )*(?:noticias?|manchetes?)(?: (.+))?$/); if (!m) return null;
  return (m[1] ?? '').replace(/\b(?:de hoje|hoje|agora|do dia|recentes?|do momento|do brasil|no brasil|mais importantes|principais|ultimas)\b/g, ' ').replace(/^\s*(?:sobre|de|do|da|dos|das|em|no|na)\b/, ' ').replace(/\s+/g, ' ').trim();
}
const ENTITIES: Record<string, string> = { quot: '"', apos: "'", lt: '<', gt: '>', amp: '&', nbsp: ' ' };
const tag = (item: string, name: string): string => {
  const raw = item.match(new RegExp(`<${name}\\b[^>]{0,200}>([\\s\\S]{0,2000}?)</${name}>`))?.[1]?.trim() ?? '', s = raw.startsWith('<![CDATA[') && raw.endsWith(']]>') ? raw.slice(9, -3) : raw;
  return s.replace(/<[^>]{0,300}>/g, ' ').replace(/&(?:#(\d{1,6})|([a-z]{2,5}));/g, (all, n, w) => (n ? (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : '') : ENTITIES[w] ?? all)).replace(/\s+/g, ' ').trim();
};
/** RSS lido por três marcas, sem interpretar XML: nenhuma entidade externa é seguida. Sem data, com ordem embutida ou fora do endereço da fonte, não entra. */
export function readFeed(xml: string, now = Date.now()): Headline[] {
  const out: Headline[] = [], seen = new Set<string>();
  for (const [, item] of xml.matchAll(/<item\b[^>]{0,200}>([\s\S]*?)<\/item>/g)) {
    const title = tag(item!, 'title').slice(0, 180), url = tag(item!, 'link').replace(/^http:/, 'https:'), at = Date.parse(tag(item!, 'pubDate')); let host = ''; try { host = new URL(url).hostname; } catch { continue; }
    if (title.length < 8 || host !== 'agenciabrasil.ebc.com.br' || !(at > now - OLD && at < now + 3_600_000) || suspicious(title) || seen.has(fold(title))) continue;
    seen.add(fold(title)); out.push({ title, url, at }); if (out.length === 60) break;
  }
  return out.sort((a, b) => b.at - a.at);
}
export async function news(e: Env, about: string, signal?: AbortSignal): Promise<Headline[]> {
  const section = FEEDS.find(([re]) => re.test(about))?.[1], key = section ?? 'ultimasnoticias', old = kept.get(key); let list = old && Date.now() - old.at < FRESH ? old.list : null;
  if (!list) {
    const r = await egress(`https://agenciabrasil.ebc.com.br/rss/${key}/feed.xml`, { headers: { 'user-agent': e.HTTP_USER_AGENT ?? 'NexusKnowledge/1.0 (assistant; cached lookups)', accept: 'application/rss+xml, application/xml' }, timeoutMs: 5000, ...(signal ? { signal } : {}) });
    if (!r.ok) { await r.body?.cancel(); throw new Error('fonte respondeu ' + r.status); } list = readFeed(await readText(r, 1_000_000)); if (list.length) kept.set(key, { at: Date.now(), list });
  }
  const want = section || !about ? [] : tokens(about); return (want.length ? list.filter((h) => { const has = tokens(h.title); return want.every((w) => has.includes(w)); }) : list).slice(0, 5);
}
