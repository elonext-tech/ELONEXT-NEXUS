/**
 * Medições reproduzíveis: node benchmarks/run.ts [itens]. Mede o núcleo no Node e a central no workerd local, com D1 local.
 * Não mede rede, celular nem a Cloudflare: esses números só existem depois da publicação (scripts/live.ts) e em aparelho físico.
 */
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { detectIntent, scan, signature } from '@nexus/core';
import { Nexus, chat, empty } from '../apps/api/test/harness.ts';
const N = Number(process.argv[2] ?? 5000), pc = (a: number[], p: number): number => Number([...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]!.toFixed(3));
const row = (name: string, a: number[], note = '') => ({ medida: name, p50_ms: pc(a, 0.5), p95_ms: pc(a, 0.95), max_ms: pc(a, 1), amostras: a.length, ...(note ? { nota: note } : {}) });
const time = async (n: number, f: (i: number) => unknown): Promise<number[]> => { const out: number[] = []; for (let i = -5; i < n; i++) { const t = performance.now(); await f(Math.max(0, i)); if (i >= 0) out.push(performance.now() - t); } return out; };
const rows = [], qs = ['o que é fotossíntese?', 'quanto é 12*(3+4)?', 'abre o youtube', 'qual a capital da França?', 'anota comprar café'];
rows.push(row('intenção + privacidade + assinatura, no Node', await time(2000, (i) => { const q = qs[i % 5]!; detectIntent(q); scan(q); signature(q); })));
const n = await Nexus.start({ FLAGS_TTL_MS: '5000', GROQ_API_KEY: 'simulada' }); const plainCall = n.call.bind(n); let turn = 0; n.call = (m, p, b, o = {}) => plainCall(m, p, b, { ...o, headers: { 'cf-connecting-ip': `10.0.${(turn >> 8) & 255}.${turn++ & 255}`, ...o.headers } });   // cada pedido de um endereço: o freio de rajada não é o que se mede
n.net = (u) => u.hostname === 'api.groq.com' ? chat('texto') : empty;
const word = (i: number): string => { let s = ''; do { s = 'bcdfglmnprst'[i % 12]! + 'aeiou'[Math.floor(i / 12) % 5] + s; i = Math.floor(i / 60); } while (i > 0); return 'z' + s + 'x'; };
for (let at = 0; at < N; at += 500) await n.sql(`INSERT INTO knowledge(hash,title,body,lang,topic,source,url,license,confidence,status,verified_at,created_at) SELECT json_extract(value,'$.h'),json_extract(value,'$.t'),json_extract(value,'$.b'),'pt','geral','Wikipédia','','CC BY-SA 4.0',0.9,'active',unixepoch(),unixepoch() FROM json_each(?)`, JSON.stringify([...Array(Math.min(500, N - at))].map((_, k) => { const i = at + k, w = word(i); return { h: i.toString(16).padStart(64, '0'), t: 'Assunto ' + w, b: `Assunto ${w} é um registro sintético usado só para medir a busca, com texto de tamanho comum e palavras repetidas.` }; })));
await n.sql("INSERT OR REPLACE INTO flags(key,value) VALUES('limits.ask_per_minute','1000'),('limits.global_per_day','100000')");   // mede a central, não o limite de uso
const tokens = await Promise.all([...Array(40)].map(() => n.device())), who = (i: number) => tokens[i % 40]!.token, fail: string[] = [];
const ask = (name: string, count: number, q: (i: number) => string, route?: RegExp) => time(count, async (i) => { const r = await n.ask(who(i), q(i)); if (r.status !== 200 || route && !route.test(r.json.route)) fail.push(`${name}: ${r.status} ${r.json?.route}`); });
rows.push(row('pergunta local (conta)', await ask('conta', 100, (i) => `quanto é ${i} * 3?`, /local/)));
rows.push(row('conhecimento já guardado, primeira vez', await ask('primeira', 100, (i) => `o que é assunto ${word(i * 7 + 60)}?`, /knowledge|cache/)));
rows.push(row('resposta pronta reaproveitada', await ask('repetida', 100, () => `o que é assunto ${word(67)}?`, /cache/), 'alvo: 300 ms'));
rows.push(row('busca no conhecimento', await time(100, async (i) => { const r = await n.call('POST', '/v1/search', { query: 'assunto ' + word(i * 3 + 60) }, { token: who(i) }); if (r.status !== 200 || !r.json.items.length) fail.push('busca ' + r.status); })));
rows.push(row('sincronizar 20 itens', await time(40, async (i) => { const r = await n.call('POST', '/v1/sync', { since: 0, limit: 1, changes: [...Array(20)].map((_, k) => ({ collection: 'note', id: `b${i}-${k}-${Math.random().toString(36).slice(2, 8)}`, base_rev: 0, data: { text: 'nota' } })) }, { token: who(i) }); if (r.status !== 200) fail.push('sync ' + r.status + r.text); })));
const t = performance.now(), load = await Promise.all([...Array(200)].map(async (_, i) => { const a = performance.now(), r = await n.ask(who(i), `o que é assunto ${word(60 + i)}?`); if (r.status !== 200) fail.push('carga ' + r.status); return performance.now() - a; })), secs = (performance.now() - t) / 1000;
rows.push(row('200 perguntas ao mesmo tempo, 40 aparelhos', load, `${Math.round(200 / secs)} por segundo nesta máquina`)); await n.stop();
const out = { data: new Date().toISOString().slice(0, 10), condicoes: { maquina: `${cpus().length} × ${cpus()[0]!.model}`, node: process.version, ambiente: 'workerd e D1 locais (Miniflare), sem rede, conhecimento sintético', itens_no_conhecimento: N }, resultados: rows, falhas: [...new Set(fail)] };
writeFileSync(new URL('result.json', import.meta.url), JSON.stringify(out, null, 1) + '\n'); console.log(out.condicoes); console.table(rows); if (fail.length) { console.error(fail.length, out.falhas); process.exitCode = 1; }
