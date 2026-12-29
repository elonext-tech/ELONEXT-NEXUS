/**
 * Capacidade da central, só em laboratório: workerd, D1 e KV locais (Miniflare), com provedores de IA simulados.
 *
 *   node scripts/carga.ts 100                      um nível: 1, 10, 50, 100, 500 ou 1000 pedidos ao mesmo tempo
 *   node scripts/carga.ts todos                    todos os níveis
 *   node scripts/carga.ts iguais                   perguntas iguais ao mesmo tempo: quantas chamam o provedor
 *   node scripts/carga.ts falhas                   provedor em 429, provedor fora do ar e cota de remoção do KV esgotada
 *   node scripts/carga.ts tamanho                  linhas lidas por busca conforme o conhecimento cresce, e bytes por item
 *   ... --tetos=reais                              mantém os tetos diários da central (o padrão os levanta só aqui, para medir o mecanismo)
 *   ... --medidas=0                                cada pedido grava os próprios contadores (o custo de quem pergunta sozinho)
 *   ... --tipo=provedor  --json=/caminho.json      só um tipo de pedido; grava o resultado
 *
 * Nunca fala com a internet: toda saída da central cai no simulador abaixo. Não mede a Cloudflare, a rede nem o celular.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions, Response as MfResponse } from 'miniflare';
import { split } from '../apps/api/test/harness.ts';

const API = new URL('../apps/api/', import.meta.url), ORIGIN = 'https://nexus.test', LEVELS = [1, 10, 50, 100, 500, 1000];
const args = process.argv.slice(2), opt = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), mode = args.find((a) => !a.startsWith('--')) ?? '';
/** Os contadores esperam 4 s e vão juntos. Com --medidas=0, cada pedido grava os seus: é o custo de quem pergunta sozinho. */
const ALONE = opt('medidas') === '0', real = opt('tetos') === 'reais', only = opt('tipo');
const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms)), sha = (t: string): string => createHash('sha256').update(t).digest('hex');

/** Envolve o Worker de verdade: conta banco, KV, IA e rede de cada pedido, inclusive o que roda depois da resposta. */
const WRAPPER = `
import { AsyncLocalStorage } from 'node:async_hooks';
import worker from './src/worker.ts';
const als = new AsyncLocalStorage(), zero = () => ({ idas: 0, comandos: 0, lidas: 0, gravadas: 0, sql_ms: 0, kv_le: 0, kv_grava: 0, kv_apaga: 0, ia: 0, rede: 0, tokens: 0 });
let recs = [], sim = { mediana: 900, teto: 3000, falha: 0.02, kvApagaMax: Infinity }, apagadas = 0;
const cur = () => als.getStore() ?? zero();
const meta = (r) => { const c = cur(), m = r?.meta; if (m) { c.lidas += m.rows_read ?? 0; c.gravadas += m.rows_written ?? 0; c.sql_ms += m.duration ?? 0; } return r; };
const RAW = Symbol();
const st = (s) => { const go = (k) => async () => { const c = cur(); c.idas++; c.comandos++; return meta(await s[k]()); }; return { [RAW]: s, bind: (...p) => st(s.bind(...p)), all: go('all'), run: go('run'), first: async () => (await go('all')()).results[0] ?? null }; };
const DB = (d) => ({ prepare: (q) => st(d.prepare(q)), batch: async (l) => { const c = cur(); c.idas++; c.comandos += l.length; const r = await d.batch(l.map((x) => x[RAW])); r.forEach(meta); return r; } });
const HOT = (k) => ({ get: (...a) => { cur().kv_le++; return k.get(...a); }, put: (...a) => { cur().kv_grava++; return k.put(...a); }, delete: async (...a) => { cur().kv_apaga++; if (++apagadas > sim.kvApagaMax) throw new Error('KV delete() limit exceeded for the day.'); return k.delete(...a); } });
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const AI = { run: async (model, input) => {
  cur().ia++; await new Promise((ok) => setTimeout(ok, sim.fixa ?? Math.min(sim.teto, sim.mediana * Math.exp(0.52 * gauss())))); if (Math.random() < sim.falha) throw new Error('falha simulada');
  const user = String(input.messages.at(-1).content), part = user.match(/^<\\w+>\\n(?:\\[1\\] )?.*?: ([^]*?)\\n/)?.[1];
  cur().tokens += Math.ceil(user.length / 3) + 90; return { response: part ? part.split('. ').slice(0, 2).join('. ') + '.' : 'As ondas voltam devagar, e a areia guarda o som da tarde.', usage: { prompt_tokens: Math.ceil(user.length / 3), completion_tokens: 90 } };
} };
const wrapped = new WeakMap(), net = globalThis.fetch; globalThis.fetch = (...a) => { cur().rede++; return net(...a); };
export default { async fetch(r, env, ctx) {
  const u = new URL(r.url);
  if (u.pathname === '/__carga') { if (r.method === 'POST') { const s = await r.json(); sim = { ...sim, ...s, fixa: s.fixa, kvApagaMax: s.kvApagaMax ?? Infinity }; apagadas = 0; } const out = recs; recs = []; return Response.json(out); }
  let e = wrapped.get(env); if (!e) wrapped.set(env, e = { ...env, DB: DB(env.DB), HOT: HOT(env.HOT), AI: env.SEM_IA ? undefined : AI });
  const c = zero(); recs.push(c); return als.run(c, () => worker.fetch(r, e, ctx));
} };`;
async function bundle(): Promise<string> {
  const r = await build({ stdin: { contents: WRAPPER, resolveDir: API.pathname, loader: 'js' }, bundle: true, format: 'esm', target: 'es2022', write: false, external: ['node:async_hooks'],
    plugins: real ? [] : [{ name: 'tetos', setup(b) { b.onLoad({ filter: /apps\/api\/src\/registry\.ts$/ }, (a) => ({ loader: 'ts', contents: readFileSync(a.path, 'utf8').replace(/dailyRequests: [1-9]\d*/g, 'dailyRequests: 9000000').replace(/FREE_NEURONS = [\d_]+/, 'FREE_NEURONS = 900000000') })); } }] });
  return r.outputFiles[0]!.text;
}

type Counts = Record<'idas' | 'comandos' | 'lidas' | 'gravadas' | 'sql_ms' | 'kv_le' | 'kv_grava' | 'kv_apaga' | 'ia' | 'rede' | 'tokens', number>;
interface Reply { ms: number; status: number; code: string; route: string }
const word = (i: number): string => { let s = ''; do { s = 'bcdfglmnprst'[i % 12]! + 'aeiou'[Math.floor(i / 12) % 5] + s; i = Math.floor(i / 60); } while (i > 0); return 'z' + s + 'x'; };
/** Cerca de 700 letras, o tamanho comum da introdução de um artigo. */
const text = (name: string): string => `${name} é um tema de laboratório usado para medir a central. Ele descreve um processo com várias etapas e resultados conhecidos. ` + 'A descrição segue com detalhes de contexto, datas, lugares e relações com outros temas do mesmo campo. '.repeat(5);
const pct = (a: number[], p: number): number => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.ceil(s.length * p) - 1)] ?? 0); };

class Lab {
  mf!: Miniflare; net = { wiki: 0, groq: 0, groq429: 0 }; seq = 0; accounts = 0; subject = 100_000;
  static async start(secrets: Record<string, string> = {}): Promise<Lab> {
    const l = new Lab();
    l.mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: await bundle(), compatibilityDate: '2026-12-01', compatibilityFlags: ['nodejs_als'], cf: false, d1Databases: ['DB'], kvNamespaces: ['HOT'], bindings: { ...secrets, ...(ALONE ? { MEASURE_MS: '0' } : {}) },
      outboundService: async (req: any) => {
        const u = new URL(req.url); await req.text();
        if (u.hostname === 'pt.wikipedia.org') {
          l.net.wiki++; await sleep(150 + Math.random() * 300); const t = u.searchParams.get('gsrsearch') ?? '', name = t.replace(/^./, (x) => x.toUpperCase());
          const page = (title: string, index: number) => ({ pageid: index, index, title, extract: text(title), touched: '2026-10-02T10:00:00Z', fullurl: 'https://pt.wikipedia.org/wiki/' + encodeURIComponent(title) });
          return new MfResponse(JSON.stringify({ query: { pages: [page(name, 1), ...['História', 'Lista', 'Teoria', 'Museu', 'Prêmio'].map((x, i) => page(`${x} ${name}`, i + 2))] } }), { headers: { 'content-type': 'application/json' } });
        }
        if (u.hostname === 'api.groq.com') { l.net.groq++; await sleep(80 + Math.random() * 120); l.net.groq429++; return new MfResponse('{}', { status: 429, headers: { 'retry-after': '60' } }); }
        return new MfResponse('sem simulação', { status: 599 });
      } }));
    const db = await l.mf.getD1Database('DB');
    for (const f of readdirSync(new URL('migrations/', API)).sort()) for (const s of split(readFileSync(new URL('migrations/' + f, API), 'utf8'))) await db.prepare(s).run();
    if (!real) await l.sql("INSERT OR REPLACE INTO flags(key,value) VALUES('limits.global_per_day','9000000'),('limits.research_per_day','9000000'),('limits.neurons_per_day','900000000')");
    await l.people(4000); await l.knowledge(0, 2000); return l;
  }
  sql = async (q: string, ...p: unknown[]): Promise<{ results: any[]; meta: any }> => (await this.mf.getD1Database('DB')).prepare(q).bind(...p).all() as any;
  /** Contas criadas direto no banco: o cadastro tem limite próprio por dia e por endereço, e não é o que se mede aqui. */
  async people(n: number): Promise<void> {
    for (let at = this.accounts; at < this.accounts + n; at += 1000) {
      const j = JSON.stringify([...Array(1000)].map((_, i) => ({ i: at + i, h: sha(this.token(at + i)) })));
      await this.sql("INSERT INTO accounts(id,created_at) SELECT printf('ac_laboratorio_%08d',json_extract(value,'$.i')),unixepoch() FROM json_each(?)", j);
      await this.sql("INSERT INTO devices(id,account_id,token_hash,platform,app_version,name,created_at,last_seen_day) SELECT printf('dv_laboratorio_%08d',json_extract(value,'$.i')),printf('ac_laboratorio_%08d',json_extract(value,'$.i')),json_extract(value,'$.h'),'android','1.0','Aparelho',unixepoch(),unixepoch()/86400 FROM json_each(?)", j);
    } this.accounts += n;
  }
  token = (i: number): string => 'nxd_' + sha('laboratorio' + i).slice(0, 43);
  async knowledge(from: number, n: number): Promise<void> {
    for (let at = from; at < from + n; at += 500) await this.sql(`INSERT INTO knowledge(hash,title,body,lang,topic,source,url,license,confidence,status,verified_at,created_at) SELECT json_extract(value,'$.h'),json_extract(value,'$.t'),json_extract(value,'$.b'),'pt','geral','Proprietário','','Autorizado pelo proprietário',0.95,'active',unixepoch(),unixepoch() FROM json_each(?)`,
      JSON.stringify([...Array(Math.min(500, from + n - at))].map((_, i) => { const t = word(at + i + 60).replace(/^./, (x) => x.toUpperCase()); return { h: sha(t), t, b: text(t) }; })));
  }
  /** Um dia novo: zera cotas, disjuntores e filas. */
  reset = async (): Promise<void> => { for (const t of ['quota', 'breakers', 'turns', 'asks', 'measures']) await this.sql('DELETE FROM ' + t); };
  counts = async (sim?: object): Promise<Counts[]> => (await (await this.mf.dispatchFetch(ORIGIN + '/__carga', sim ? { method: 'POST', body: JSON.stringify(sim) } : {})).json()) as Counts[];
  /** Cada pedido vem de uma conta e de um endereço diferentes, com a chave de repetição que os aplicativos enviam. */
  async ask(question: string, extra: object = {}): Promise<Reply> {
    const i = this.seq++, t = performance.now();
    const r = await this.mf.dispatchFetch(ORIGIN + '/v1/ask', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + this.token(i % this.accounts), 'cf-connecting-ip': `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`, 'idempotency-key': 'k' + i }, body: JSON.stringify({ question, ...extra }) });
    const j = JSON.parse(await r.text().catch(() => '{}') || '{}'); return { ms: performance.now() - t, status: r.status, code: r.status === 200 ? j.kind === 'unavailable' ? 'sem_resposta:' + j.notice : 'ok' : `${r.status}:${j.code ?? ''}`, route: j.route ?? '' };
  }
  cpu(): number { let s = 0; for (const p of readdirSync('/proc')) if (/^\d+$/.test(p)) try { const f = readFileSync(`/proc/${p}/stat`, 'utf8'), v = f.slice(f.lastIndexOf(')') + 2).split(' '); if (Number(v[1]) === process.pid) s += (Number(v[11]) + Number(v[12])) * 10; } catch { /* terminou */ } return s; }
  async run(name: string, level: number, total: number, q: (i: number) => string, extra: object = {}): Promise<Record<string, unknown>> {
    await this.reset(); await this.counts(); this.net = { wiki: 0, groq: 0, groq429: 0 }; const out: Reply[] = []; let next = 0; const c0 = this.cpu(), own = process.cpuUsage(), t = performance.now();
    await Promise.all([...Array(level)].map(async () => { for (let i = next++; i < total; i = next++) out.push(await this.ask(q(i), extra)); }));
    const secs = (performance.now() - t) / 1000; await sleep(ALONE ? 600 : 4800); const cpu = this.cpu() - c0, gen = process.cpuUsage(own), c = await this.counts(), n = c.length, avg = (k: keyof Counts): number => Number((c.reduce((a, x) => a + x[k], 0) / n).toFixed(2));
    const codes: Record<string, number> = {}, routes: Record<string, number> = {}; for (const r of out) { codes[r.code] = (codes[r.code] ?? 0) + 1; if (r.route) routes[r.route] = (routes[r.route] ?? 0) + 1; } const ms = out.map((r) => r.ms);
    return { tipo: name, nivel: level, pedidos: total, ok: codes.ok ?? 0, outros: Object.entries(codes).filter(([k]) => k !== 'ok').map(([k, v]) => `${k}=${v}`).join(' '), p50: pct(ms, 0.5), p95: pct(ms, 0.95), p99: pct(ms, 0.99), por_s: Math.round(total / secs), idas_d1: avg('idas'), comandos: avg('comandos'), lidas: avg('lidas'), gravadas: avg('gravadas'), sql_ms: avg('sql_ms'), max_idas: Math.max(...c.map((x) => x.idas)), kv_le: avg('kv_le'), kv_grava: avg('kv_grava'), kv_apaga: avg('kv_apaga'), ia: avg('ia'), rede: avg('rede'), tokens: avg('tokens'), cpu_workerd_ms: Number((cpu / total).toFixed(2)), ia_total: c.reduce((a, x) => a + x.ia, 0), cpu_gerador_pct: Math.round((gen.user + gen.system) / 10_000 / secs), rotas: routes };
  }
}
const poem = (i: number): string => `escreve um poema curto sobre o mar e o número ${i}`;
const show = (rows: Array<Record<string, unknown>>): void => { console.table(rows.map(({ rotas: _, ia_total: __, ...r }) => r)); };

async function levels(list: number[]): Promise<Array<Record<string, unknown>>> {
  const l = await Lab.start(), rows: Array<Record<string, unknown>> = []; let known = 0;
  const pool = [...Array(20)].map((_, i) => `o que é ${word(60 + i)}?`); known = 20; for (let k = 0; k < 2; k++) for (const q of pool) await l.ask(q);
  // 1.980 assuntos guardados: o nível mais alto gasta um novo por pedido; depois disso as respostas prontas são apagadas e a volta recomeça.
  const stored = (): string => `o que é ${word(60 + 20 + (known++ - 20) % 1980)}?`, fresh = (): string => `o que é ${word(l.subject++)}?`;
  const kinds: Record<string, (i: number) => string> = { conta: (i) => `quanto é ${i} * 3?`, cache: (i) => pool[i % 20]!, conhecimento: stored, provedor: poem, pesquisa: fresh, complexa: () => `explique por que ${word(l.subject++)} é importante, compare com outros temas do mesmo campo e diga quais são as etapas do processo` };
  kinds.mistura = (i) => { const x = (i * 37) % 100; return x < 60 ? kinds.conta!(i) : x < 72 ? kinds.cache!(i) : x < 85 ? stored() : x < 93 ? poem(i) : fresh(); };
  for (const level of list) {
    const total = level === 1 ? 30 : level === 10 ? 100 : Math.max(300, level);
    for (const [name, q] of Object.entries(kinds)) { if (only && only !== name) continue; if (name === 'conhecimento') { await l.sql("DELETE FROM answers WHERE json_extract(response,'$.route')='knowledge' AND hits=0"); } rows.push(await l.run(name, level, /provedor|pesquisa|complexa/.test(name) && level === 1 ? 10 : total, q)); console.error(level, name, 'pronto'); }
  }
  await l.mf.dispose(); show(rows); return rows;
}
/** Todas ao mesmo tempo, a mesma pergunta nova. A resposta certa seria uma pesquisa e uma chamada ao modelo. */
async function same(): Promise<Array<Record<string, unknown>>> {
  const l = await Lab.start(), rows: Array<Record<string, unknown>> = [];
  const go = async (cenario: string, n: number, sim: object, q: string): Promise<void> => { await l.counts({ mediana: 900, teto: 3000, falha: 0, ...sim }); const r = await l.run(cenario, n, n, () => q); rows.push({ cenario, iguais: n, pesquisas: l.net.wiki, chamadas_ia: r.ia_total, p50: r.p50, p95: r.p95, max_idas_d1: r.max_idas, idas_d1: r.idas_d1, kv_le: r.kv_le, outros: r.outros }); console.error(cenario, n, 'pronto'); };
  for (const n of [10, 100, 1000]) { await go('pergunta geral, IA normal', n, { fixa: 900 }, `o que é ${word(l.subject++)}?`); await go('pergunta geral, IA lenta (4,5 s)', n, { fixa: 4500 }, `o que é ${word(l.subject++)}?`); await go('texto criativo igual', n, {}, `escreve um poema sobre ${word(l.subject++)}`); }
  await l.mf.dispose(); console.table(rows); return rows;
}
async function failures(): Promise<Array<Record<string, unknown>>> {
  const rows: Array<Record<string, unknown>> = [], add = (cenario: string, r: Record<string, unknown>, l: Lab): void => { rows.push({ cenario, pedidos: r.pedidos, ok: r.ok, outros: r.outros, p50: r.p50, p95: r.p95, ia: r.ia, chamadas_groq: l.net.groq }); console.error(cenario, 'pronto'); };
  let l = await Lab.start({ GROQ_API_KEY: 'simulada' }); for (const n of [10, 100, 1000]) add(`Groq em 429, ${n} ao mesmo tempo`, await l.run('429', n, n, poem), l); await l.mf.dispose();
  l = await Lab.start(); await l.counts({ falha: 1 }); add('única IA fora do ar, 100', await l.run('fora', 100, 300, poem), l);
  await l.counts({ falha: 0.02 }); add('IA com 2% de falha, 1000', await l.run('2%', 1000, 3000, poem), l);
  await l.counts({ falha: 0, kvApagaMax: 100 }); add('remoções do KV acabam na 101ª', await l.run('kv', 50, 200, () => `o que é ${word(l.subject++)}?`), l); await l.mf.dispose(); console.table(rows); return rows;
}
async function growth(): Promise<Array<Record<string, unknown>>> {
  const l = await Lab.start(), rows: Array<Record<string, unknown>> = [], size = async (): Promise<number> => (await l.sql('SELECT 1')).meta.size_after; let at = 2000;
  const s0 = await size(); await l.people(10_000); const account = (await size() - s0) / 10_000;
  for (const n of [2000, 10_000, 50_000]) {
    const before = await size(), added = n - at; if (added) await l.knowledge(at, added); at = n; const bytes = added ? (await size() - before) / added : 0;
    // "tema" está em todos os itens; a palavra inventada, em um só. Uma pergunta real cai entre os dois.
    const rare = await l.run('raro', 1, 5, (i) => `o que é ${word(n - 50 + i)}?`), common = await l.run('comum', 1, 5, (i) => `o que é o processo ${word(l.subject++)}?`, { mode: 'stored_only' }), search = await l.run('pesquisa', 1, 5, () => `o que é ${word(l.subject++)}?`);
    rows.push({ itens: n, bytes_por_item: Math.round(bytes), lidas_palavra_rara: rare.lidas, lidas_palavra_em_todos: common.lidas, lidas_pesquisa_nova: search.lidas, sql_ms_rara: rare.sql_ms, sql_ms_em_todos: common.sql_ms, sql_ms_pesquisa: search.sql_ms, bytes_por_conta: Math.round(account), gravadas_pesquisa: search.gravadas });
  }
  await l.mf.dispose(); console.table(rows); return rows;
}

const level = Number(mode), job = mode === 'todos' ? levels(LEVELS) : mode === 'iguais' ? same() : mode === 'falhas' ? failures() : mode === 'tamanho' ? growth() : LEVELS.includes(level) ? levels([level]) : null;
if (!job) { console.error(`Uso: node scripts/carga.ts <${LEVELS.join('|')}|todos|iguais|falhas|tamanho> [--tetos=reais] [--tipo=conta|cache|conhecimento|provedor|pesquisa|complexa|mistura] [--json=arquivo]`); process.exit(2); }
console.log(`Laboratório: ${cpus().length} × ${cpus()[0]!.model}, Node ${process.version}, workerd, D1 e KV locais, IA simulada, tetos ${real ? 'reais' : 'levantados só neste teste'}. Não é a Cloudflare.`);
const rows = await job; if (opt('json')) writeFileSync(opt('json')!, JSON.stringify(rows, null, 1) + '\n');
