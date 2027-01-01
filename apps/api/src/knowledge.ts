import { clip, detectLanguage, fits, fold, isAbout, namesake, normalize, singular, stripInjection, suspicious, tokens } from '@nexus/core';
import { db, now, type Env, type Param } from './env.ts';
import { note } from './ledger.ts';
import { incident, limitOf, take } from './limits.ts';
import { sha256 } from './crypto.ts';
import { exposed, redact } from './privacy.ts';
import { licenseOk, trust } from './sources.ts';

export interface Item {
  id: number; title: string; body: string; lang: string; topic: string; source: string; url: string; license: string; author: string | null; published_at: string | null;
  confidence: number; status: string; version: number; verified_at: number; expires_at: number | null; created_at: number;
}
export interface Hit extends Item { score: number; coverage: number; stale: boolean }
export interface NewItem { title: string; body: string; source: string; license: string; url?: string; author?: string; topic?: string; language?: string; published_at?: string; ttl?: number; edge?: { subject: string; predicate: string; object: string } }

const TOPICS: Array<[string, RegExp]> = [
  ['saude', /\b(?:doenca|medic|saude|sintoma|remedio|virus|vacina|hospital)/], ['tecnologia', /\b(?:computador|software|internet|programacao|android|algoritmo|processador)/],
  ['ciencia', /\b(?:quimic|fisic|biolog|planta|celula|energia|atomo|planeta|estrela|matematic|metal)/], ['historia', /\b(?:guerra|imperio|seculo|revolucao|rei|colonia)/],
  ['geografia', /\b(?:cidade|pais|capital|rio|montanha|populacao|estado|continente|municipio)/], ['governo', /\b(?:president|ministr|lei|governo|eleicao|politic)/], ['cultura', /\b(?:musica|instrumento|livro|filme|arte|escritor|poeta)/],
];
export const topicOf = (t: string): string => { const f = fold(t); return TOPICS.find(([, re]) => re.test(f))?.[0] ?? 'geral'; };

/** Identidade do item: a mesma página da mesma fonte é o mesmo item, e uma mudança de texto vira nova versão dele. */
const identity = (i: NewItem): Promise<string> => sha256(i.url ? `${i.source}|${i.url}|${i.title}` : `${i.source}|${normalize(i.title)}`);

/**
 * Learning + Deduplication + Security: grava em uma única ida ao banco. Licença desconhecida é recusada; ordem embutida ou
 * dado pessoal vai para quarentena, onde nada lê.
 */
export async function ingest(e: Env, items: NewItem[], actor: string): Promise<{ added: number; rejected: Array<{ title: string; reason: string }>; items: Item[] }> {
  const rejected: Array<{ title: string; reason: string }> = [], rows: Array<Record<string, unknown>> = [], t = now();
  for (const i of items) {
    const body = i.body.replace(/\s+/g, ' ').trim();
    if (!licenseOk(i.license)) { rejected.push({ title: i.title, reason: 'licença não aceita para reaproveitamento' }); continue; }
    if (body.length < 8) { rejected.push({ title: i.title, reason: 'texto vazio' }); continue; }
    const private_ = exposed(i.title + '. ' + body), order = suspicious(i.title + '. ' + body);
    rows.push({ hash: await identity(i), title: clip(i.title.trim(), 300), body: clip(body, 4000), lang: i.language ?? detectLanguage(body), topic: i.topic ?? topicOf(i.title + ' ' + body), source: i.source, url: i.url ?? '', license: i.license,
      author: i.author ?? null, published_at: i.published_at ?? null, confidence: trust(i.source), status: order || private_ ? 'quarantine' : 'active', reason: order ? 'texto com ordem embutida' : private_ ? 'possível dado pessoal' : null, expires_at: i.ttl ? t + i.ttl : null, edge: i.edge ?? null });
  }
  if (!rows.length) return { added: 0, rejected, items: [] };
  const j = JSON.stringify(rows), F = (k: string) => `json_extract(value,'$.${k}')`;
  // A fonte adulterada não derruba o que era bom: o texto isolado só entra onde não há um ativo.
  const safe = `(${F('status')}='active' OR k.status<>'active')`;
  // CROSS JOIN fixa a ordem: do que chegou para o acervo, pela chave. Sem isso, o SQLite percorria todo o conhecimento a cada pesquisa.
  const r = await e.DB.batch<any>([
    // Texto diferente: guarda a versão anterior, sobe a versão e invalida respostas prontas que usavam o texto velho.
    db.st(e, `INSERT INTO knowledge_history(knowledge_id,version,body,status,actor,reason,at) SELECT k.id,k.version,k.body,k.status,?2,'texto novo na fonte',?3 FROM json_each(?1) CROSS JOIN knowledge k ON k.hash=${F('hash')} WHERE k.body<>${F('body')} AND k.status IN ('active','archived') AND ${safe}`, j, actor, t),
    db.st(e, `DELETE FROM answers WHERE id IN (SELECT a.answer_id FROM json_each(?1) CROSS JOIN knowledge k ON k.hash=${F('hash')} JOIN answer_refs a ON a.knowledge_id=k.id WHERE k.body<>${F('body')} AND ${safe}) RETURNING key`, j),
    db.st(e, `INSERT INTO knowledge(hash,title,body,lang,topic,source,url,license,author,published_at,confidence,status,reason,verified_at,expires_at,created_at)
      SELECT ${['hash', 'title', 'body', 'lang', 'topic', 'source', 'url', 'license', 'author', 'published_at', 'confidence', 'status', 'reason'].map(F).join(',')},?2,${F('expires_at')},?2 FROM json_each(?1) WHERE true
      ON CONFLICT(hash) DO UPDATE SET version=version+(body<>excluded.body), title=excluded.title, body=excluded.body, published_at=excluded.published_at, verified_at=excluded.verified_at, expires_at=excluded.expires_at, status=excluded.status, reason=excluded.reason
      WHERE knowledge.status IN ('active','archived') AND (excluded.status='active' OR knowledge.status<>'active')`, j, t),   // o que o administrador rejeitou ou isolou não volta sozinho
    db.st(e, `INSERT INTO edges(subject,predicate,object,knowledge_id) SELECT json_extract(value,'$.edge.subject'),json_extract(value,'$.edge.predicate'),json_extract(value,'$.edge.object'),k.id FROM json_each(?1) CROSS JOIN knowledge k ON k.hash=${F('hash')} WHERE ${F('edge')} IS NOT NULL AND ${F('status')}='active'
      ON CONFLICT(subject,predicate) DO UPDATE SET object=excluded.object, knowledge_id=excluded.knowledge_id`, j),
    db.st(e, `SELECT k.* FROM json_each(?1) CROSS JOIN knowledge k ON k.hash=${F('hash')} ORDER BY json_each.key`, j),
  ]);
  await forget(e, r[1]!.results.map((x: any) => x.key));
  const saved = (r[4]!.results as Item[]).map((x, i) => (rows[i]!.status === 'active' ? x : { ...x, status: 'quarantine' }));   // o que chegou foi recusado, mesmo que o guardado siga valendo
  const bad = rows.filter((x) => x.status === 'quarantine'); if (bad.length) await incident(e, 'quarentena', bad.map((x) => `${redact(String(x.title), true)}: ${x.reason}`).join('; '));
  await indexVectors(e, saved.filter((x) => x.status === 'active'));
  return { added: saved.length, rejected, items: saved };
}
/** Tira do cache rápido as respostas que deixaram de valer. */
/** O KV gratuito aceita mil remoções por dia. Falhar aqui não pode derrubar uma resposta pronta: fica registrado, e a cópia vence sozinha em até um dia. */
export const forget = async (e: Env, keys: string[]): Promise<void> => {
  if (!e.HOT) return; const gone = await Promise.allSettled(keys.slice(0, 40).map((k) => e.HOT!.delete('a:' + k))), bad = gone.filter((x) => x.status === 'rejected').length + Math.max(0, keys.length - 40);
  if (bad) await incident(e, 'cache', `${bad} cópia(s) rápida(s) não puderam ser removidas e valem até vencer`).catch(() => {});
};
export async function invalidate(e: Env, knowledgeId: number): Promise<void> {
  await forget(e, (await db.all<{ key: string }>(e, 'DELETE FROM answers WHERE id IN (SELECT answer_id FROM answer_refs WHERE knowledge_id=?) RETURNING key', knowledgeId)).map((x) => x.key));
}

const STOPWORDS = /^(?:o|a|e|de|do|da|que|em|no|na|foi|era|quem|qual|como|quando|onde|quanto|quantos|por|para|ser|sao|um|uma|os|as|dos|das|the|is|of|what)$/;
export const ftsQuery = (q: string): string => ftsTerms(q).join(' OR ');
const ftsTerms = (q: string): string[] => [...new Set(normalize(q).replace(/\bwi fi\b/g, 'wifi').split(' ').filter((w) => w.length > 1 && !STOPWORDS.test(w)).flatMap((w) => { const s = singular(w).replace(/[^\p{L}\p{N}]/gu, ''); return s === 'wifi' ? ['"wi fi"', '"wifi"'] : s ? [s.length >= 4 ? `"${s}"*` : `"${s}"`] : []; }))].slice(0, 12);
/**
 * As palavras que valem a busca: das raras para as comuns, até {@code WIDE} itens somados. Uma palavra que está no acervo inteiro só entra se for a única,
 * porque obrigaria o banco a ler tudo e a cobertura já descarta quem só tem ela.
 */
const WIDE = 300;
async function rare(e: Env, list: string[]): Promise<string[]> {
  if (list.length < 2) return list; const keys = list.map((x) => ({ w: x.replace(/["*]/g, '').split(' ')[0], p: x.endsWith('*') ? 1 : 0 }));
  const n = (await db.all<{ n: number }>(e, `SELECT (SELECT COALESCE(SUM(doc),0) FROM (SELECT doc FROM knowledge_vocab v WHERE v.term>=json_extract(j.value,'$.w') AND v.term<json_extract(j.value,'$.w')||CASE json_extract(j.value,'$.p') WHEN 1 THEN char(65535) ELSE ' ' END LIMIT 40)) n FROM json_each(?) j ORDER BY j.key`, JSON.stringify(keys))).map((r) => Number(r.n) || 0);
  let sum = 0, kept = 0; return list.map((x, i) => ({ x, n: n[i] ?? 0 })).sort((a, b) => a.n - b.n).filter((t) => { if (!t.n) return false; if (kept && sum + t.n > WIDE) return false; sum += t.n; kept++; return true; }).map((t) => t.x);
}

export function coverage(q: string[], text: string): number {
  if (!q.length) return 0; const t = new Set(tokens(text)); return q.filter((w) => t.has(w)).length / q.length;
}
/** Reciprocal Rank Fusion: junta listas pela posição, sem comparar notas de escalas diferentes. */
export function rrf(lists: number[][], k = 60): Map<number, number> { const s = new Map<number, number>(); for (const l of lists) l.forEach((id, i) => s.set(id, (s.get(id) ?? 0) + 1 / (k + i + 1))); return s; }

/** O jeito de perguntar não é o assunto: o artigo "Cérebro humano" serve para "como funciona o cérebro humano" sem ter a palavra "funciona". */
const HOW = /^(?:#\w+|como|funcionam?|funcionar|servem?|servir|trabalham?|onde|localiza(?:m|d[oa]s?)?)$/;
/** Knowledge + Semantic + Freshness: busca híbrida. Vencidos voltam marcados, para uso só quando não houver nada melhor. */
export async function search(e: Env, f: Record<string, string>, q: string, k: number, o: { topic?: string; offset?: number; after?: 'relevant' | 'any' } = {}): Promise<Hit[]> {
  const said = ftsTerms(q); if (!said.length) return []; const match = (await rare(e, said)).join(' OR ');
  const p: Param[] = [match]; let where = "k.status='active'"; if (o.topic) { where += ' AND k.topic=?'; p.push(o.topic); } else where += " AND k.topic<>'imagem'";
  // Título e texto em separado, com teto: uma palavra que está em milhares de itens não faz o banco ler todos, e o item que a tem no título não se perde.
  const wide = !!(o.offset || o.after), size = Math.max(k * 3, 12), inner = `SELECT rowid id,bm25(knowledge_fts, 6.0, 1.0) b FROM knowledge_fts WHERE knowledge_fts MATCH ? LIMIT ${wide ? 5000 : 400}`;
  const text = !match ? [] : await db.all<Item>(e, `SELECT k.* FROM (SELECT id,MIN(b) b FROM (SELECT * FROM (${inner}) UNION ALL SELECT * FROM (${inner})) GROUP BY id ORDER BY b ${wide ? '' : `LIMIT ${size * 4}`}) h JOIN knowledge k ON k.id=h.id WHERE ${where} ORDER BY h.b LIMIT ? OFFSET ?`, `title : (${match})`, ...p, size, o.offset ?? 0);
  const all = tokens(q), topic = all.filter((w) => !HOW.test(w)), want = topic.length ? topic : all;
  // O texto já trouxe o assunto: a busca por sentido não acrescenta nada e gastaria a cota de IA.
  const enough = text.some((r) => isAbout(q, r.title) && fits(q, r.title) && coverage(want, r.title + ' ' + r.body) >= 0.6); if (enough && !o.offset && semantic(e, f)) note(e, ['saved.embed'], { 'saved.neurons': embedCost([q]) });
  const near = o.offset || enough ? [] : await nearest(e, f, q, 12), rows = new Map(text.map((r) => [r.id, r]));
  const missing = near.filter((id) => !rows.has(id));
  if (missing.length) for (const r of await db.all<Item>(e, `SELECT k.* FROM json_each(?) JOIN knowledge k ON k.id=json_each.value WHERE k.status='active'`, JSON.stringify(missing))) rows.set(r.id, r);
  const score = rrf([text.map((r) => r.id), near]), t = now(), close = new Set(near.slice(0, 3));
  const list = [...rows.values()].map((r) => ({ ...r, score: score.get(r.id) ?? 0, coverage: coverage(want, r.title + ' ' + r.body), stale: r.expires_at !== null && r.expires_at < t }))
    .filter((r) => o.after === 'any' || (r.coverage >= 0.6 || close.has(r.id) && r.coverage >= 0.3) && fits(q, r.title)).sort((a, b) => b.score * (0.5 + b.coverage) - a.score * (0.5 + a.coverage));
  return (list.some((r) => isAbout(q, r.title)) ? list.filter((r) => !namesake(q, r.title)) : list).slice(0, k);
}
/** Texto seguro para virar evidência: sem as frases que tentam dar ordens. */
export const safeBody = (i: Item): string => stripInjection(i.body);

// ---- vetores: opcionais. Sem Vectorize ou sem cota, a busca textual segue sozinha.
export const EMBEDDING = { model: '@cf/baai/bge-m3', neurons: 1075, dimensions: 1024 };
const semantic = (e: Env, f: Record<string, string>): boolean => !!e.AI && !!e.VECTORS && f['vectors.enabled'] !== 'off';
const embedCost = (texts: string[]): number => Math.max(1, Math.ceil(texts.join('').length / 3 * EMBEDDING.neurons / 1e6));
export async function embed(e: Env, f: Record<string, string>, texts: string[]): Promise<number[][] | null> {
  if (!semantic(e, f) || !texts.length) return null;
  if (!(await take(e, 'neurons', limitOf(f, 'neurons_per_day') || 8000, embedCost(texts)))) return null;
  try { const r = await e.AI!.run(EMBEDDING.model, { text: texts.map((t) => t.slice(0, 2000)) }); return Array.isArray(r?.data) ? r.data : null; } catch { return null; }
}
async function nearest(e: Env, f: Record<string, string>, q: string, k: number): Promise<number[]> {
  const v = await embed(e, f, [q]); if (!v?.[0]) return [];
  try { return (await e.VECTORS!.query(v[0], { topK: k })).matches.filter((m) => m.score >= 0.55).map((m) => Number(m.id)); } catch { return []; }
}
async function indexVectors(e: Env, items: Item[]): Promise<void> {
  const v = await embed(e, {}, items.map((i) => `${i.title}. ${i.body}`)); if (!v) return;
  try { await e.VECTORS!.upsert(items.flatMap((i, n) => (v[n] ? [{ id: String(i.id), values: v[n] }] : []))); } catch { await incident(e, 'vetores', 'falha ao indexar'); }
}
