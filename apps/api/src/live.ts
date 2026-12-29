import { randomId, sha256 } from './crypto.ts';
import { databaseSize, db, now, today, type Env } from './env.ts';
import { ApiError } from './http.ts';
import { audit, later, limitOf, measured, percentile } from './limits.ts';
import { modelOf, usable } from './providers.ts';
import { pending } from './builds.ts';
import { PROVIDERS } from './registry.ts';

export type HopState = 'running' | 'done' | 'failed';
export interface Hop { node: string; at: number; ms: number | null; state: HopState }
export interface TraceRow { seq: number; id: string; at: number; ended: number | null; platform: string; route: string | null; state: HopState; hops: Hop[] }

/** Quem está com o painel aberto renova este aviso. Sem ninguém olhando, cada pedido grava uma linha só, no fim. */
const WATCH = 'painel-ao-vivo', KEEP_DAYS = 2, SLOW = /^(?:p-|research|voice)/, SAMPLE = 0.25;
let eyes: { at: number; for: Env; on: boolean } | undefined;
/** A última resposta sobre haver alguém olhando, sem ir ao banco. */
export const watched = (): boolean => !!eyes?.on && Date.now() - eyes.at < 45_000;
async function watching(e: Env): Promise<boolean> {
  if (eyes && eyes.for === e && Date.now() - eyes.at < 5000) return eyes.on;
  const on = !!(await db.one(e, 'SELECT 1 FROM leases WHERE key=? AND until>?', WATCH, now())); eyes = { at: Date.now(), for: e, on }; return on;
}
/** O caminho real de um pedido. Nenhum passo entra aqui sem ter acontecido, e nenhum conteúdo entra em momento algum. */
export class Trace {
  readonly id = randomId('t_', 6); readonly at = Date.now(); readonly hops: Hop[] = [];
  private seq = 0; private line: Promise<unknown> = Promise.resolve(); private readonly e: Env; private readonly who: Promise<string>; private readonly platform: string;
  constructor(e: Env, account: string, platform: string) { this.e = e; this.platform = platform; this.hops.push({ node: 'user', at: 0, ms: 0, state: 'done' }); this.who = sha256(`${today()}|${account}`).then((h) => h.slice(0, 12)); }
  /** Marca o começo de um passo e devolve como terminá-lo. */
  hop(node: string): (ok?: boolean) => void {
    const h: Hop = { node, at: Date.now() - this.at, ms: null, state: 'running' }; if (this.hops.length < 24) this.hops.push(h);
    if (SLOW.test(node)) this.push('running', null);
    return (ok = true) => { if (h.state !== 'running') return; h.ms = Date.now() - this.at - h.at; h.state = ok ? 'done' : 'failed'; };
  }
  async run<T>(node: string, what: () => Promise<T>, good: (x: T) => boolean = () => true): Promise<T> { const end = this.hop(node); try { const r = await what(); end(good(r)); return r; } catch (x) { end(false); throw x; } }
  end(route: string | null, ok: boolean): Promise<unknown> { for (const h of this.hops) if (h.state === 'running') { h.ms = Date.now() - this.at - h.at; h.state = 'failed'; }
    if (ok) this.hops.push({ node: 'user', at: Date.now() - this.at, ms: 0, state: 'done' });   // entregue
    return this.push(ok ? 'done' : 'failed', route); }
  /** Uma gravação por vez, na ordem, sem atrasar a resposta. Falhar aqui nunca derruba o pedido. */
  private push(state: HopState, route: string | null): Promise<unknown> {
    const hops = JSON.stringify(this.hops), ended = state === 'running' ? null : Date.now();
    return (this.line = this.line.then(async () => {
      const open = await watching(this.e); if (state === 'running' && !open) return;
      const next = '(SELECT COALESCE(MAX(seq),0)+1 FROM traces)', made = `INSERT INTO traces(seq,id,at,ended,platform,route,state,hops,who) VALUES(${next},?,?,?,?,?,?,?,?)`;
      // Com o painel fechado, comando e conta entram por amostra: os contadores já dizem quantos foram. Falha, pesquisa e IA entram sempre.
      if (!open && !this.seq) { if (route === 'local' && Math.random() >= SAMPLE) return; later(db.st(this.e, made, this.id, this.at, ended, this.platform, route, state, hops, await this.who)); return; }
      if (this.seq) this.seq = (await db.one<{ seq: number }>(this.e, `UPDATE traces SET seq=${next},ended=?,route=?,state=?,hops=? WHERE seq=? RETURNING seq`, ended, route, state, hops, this.seq))?.seq ?? 0;
      else this.seq = (await db.one<{ seq: number }>(this.e, made + ' RETURNING seq', this.id, this.at, ended, this.platform, route, state, hops, await this.who))?.seq ?? 0;
    }).catch(() => {}));
  }
}
/**
 * Os papéis que trabalham num pedido. Só entra quem existe no código e deixa rastro: a contagem vem dos passos da própria resposta. São funções da central, não
 * programas nem modelos separados.
 */
const ROLES: Array<{ id: string; label: string; node?: RegExp; step?: RegExp }> = [
  { id: 'intent', label: 'Entender o pedido', step: /^intent:/ }, { id: 'planner', label: 'Separar perguntas juntas', step: /^plan:/ }, { id: 'memory', label: 'Memória da pessoa', step: /^memoria:/ },
  { id: 'cache', label: 'Respostas prontas', node: /^cache$/, step: /^(?:cache:achou|fila:aproveitou)/ }, { id: 'knowledge', label: 'Conhecimento guardado', node: /^knowledge$/, step: /^conhecimento:/ },
  { id: 'research', label: 'Pesquisa em fontes', node: /^research$/, step: /^(?:wikipedia|wikidata|crossref|commons):/ }, { id: 'router', label: 'Escolha do modelo', node: /^p-/, step: /^modelo:/ },
  { id: 'verify', label: 'Conferência da resposta', node: /^verify$/, step: /^(?:verificacao|sintese):/ }, { id: 'learning', label: 'Guardar para todos', node: /^d1$/ }, { id: 'review', label: 'Respostas contestadas', step: /^revisao:/ }, { id: 'voice', label: 'Transcrição de voz', node: /^voice$/ },
];
export const rolesIn = (a: { steps?: string[]; learned: boolean }): string[] => ROLES.filter((r) => r.id === 'learning' ? a.learned : r.step && a.steps?.some((s) => r.step!.test(s))).map((r) => 'role.' + r.id);
export const dropTraces = (e: Env): Promise<number> => db.run(e, 'DELETE FROM traces WHERE at<?', Date.now() - KEEP_DAYS * 86_400_000);

const SELECT = 'SELECT seq,id,at,ended,platform,route,state,hops,who FROM traces';
/** Um pedido "em andamento" há mais de um minuto perdeu a execução: é falha, não trabalho. */
const read = ({ who: _, ...r }: any): TraceRow => { const lost = r.state === 'running' && Date.now() - r.at > 60_000, hops = JSON.parse(r.hops) as Hop[]; return { ...r, state: lost ? 'failed' : r.state, hops: lost ? hops.map((h) => (h.state === 'running' ? { ...h, state: 'failed' } : h)) : hops }; };

type NodeState = 'available' | 'processing' | 'waiting' | 'limit' | 'unavailable' | 'disconnected';
interface LiveNode { id: string; kind: 'core' | 'user' | 'provider' | 'service'; label: string; state: NodeState; detail: string | null; ok: number; fail: number; p95_ms: number | null; used: number | null; limit: number | null; running: number; last_at: number | null; tokens: number }
/** Nome que cabe num cartão do mapa. */
const SHORT: Record<string, string> = { cloudflare: 'Llama', gemma: 'Gemma', openrouter: 'OpenRouter', gemini: 'Gemini', anthropic: 'Claude', openai: 'OpenAI', xai: 'Grok' };
/** Gravações por dia no D1 gratuito. Conferido em https://developers.cloudflare.com/d1/platform/pricing/ */
const D1_WRITES = 100_000, D1_READS = 5_000_000, D1_SIZE = 500_000_000;

/** O painel relê isto a cada poucos segundos, e o D1 gratuito dá 5 milhões de linhas lidas por dia: só o recente, por chave, e contagens guardadas por um minuto. */
const RECENT = 60, BUCKETS = JSON.stringify(['global', 'research', 'neurons', 'kv', 'voice', 'packs', ...PROVIDERS.map((p) => 'provider:' + p.id)]);
interface Slow { accounts: number; devices: number; accounts_today: number; accounts_5m: number; devices_today: number; platforms: Array<{ platform: string; total: number; active: number }>; operations: Record<string, number>; reviews: number; uploads: number; builds: number; versions: Array<Record<string, unknown>>; packs: Array<Record<string, unknown>>; backup: { at: number; ok: number } | null; incidents: number; upkeep: string | null }
let counted: { at: number; for: Env; v: Slow } | undefined;
/** O que muda devagar ou obriga a percorrer uma tabela: uma leitura por minuto, numa ida só. */
async function totalsOf(e: Env): Promise<Slow> {
  if (counted && counted.for.DB === e.DB && Date.now() - counted.at < (e.FLAGS_TTL_MS === '0' ? 0 : 60_000)) return counted.v; const d = today();
  const [accounts, asks, devices, operations, open, versions, backup, incidents, upkeep, packs] = (await e.DB.batch<any>([
    db.st(e, 'SELECT COUNT(*) n FROM accounts'), db.st(e, 'SELECT COUNT(*) today,COALESCE(SUM(minute>?2),0) recent FROM asks WHERE day=?1', d, Math.floor(now() / 60) - 5), db.st(e, 'SELECT platform,COUNT(*) total,SUM(last_seen_day>=?) active FROM devices GROUP BY platform ORDER BY active DESC,total DESC', d),
    db.st(e, "SELECT state,COUNT(*) n FROM operations WHERE state IN ('queued','running','waiting','paused') GROUP BY state"), db.st(e, "SELECT (SELECT COUNT(*) FROM reviews WHERE status='open') reviews,(SELECT COUNT(*) FROM releases WHERE status='uploading')+(SELECT COUNT(*) FROM packs WHERE status='uploading') uploads"),
    db.st(e, "SELECT platform,channel,version_name,version_code,size,downloads,published_at FROM releases WHERE status='published' ORDER BY platform,channel DESC,version_code DESC LIMIT 12"), db.st(e, 'SELECT at,ok FROM backups ORDER BY id DESC LIMIT 1'), db.st(e, 'SELECT COUNT(*) n FROM incidents WHERE at>?', now() - 86_400), db.st(e, "SELECT MAX(day) day FROM metric_days WHERE day>? AND name='cron.maintenance'", d - 3), db.st(e, "SELECT name,version,channel,size,downloads FROM packs WHERE status='published' ORDER BY name,version DESC LIMIT 12"),
  ])).map((r) => r.results);
  const builds = e.HOT ? (await Promise.all(['android', 'windows'].map((p) => pending(e, p).then((x) => x.builds.length, () => 0)))).reduce((a, n) => a + n, 0) : 0, day = upkeep![0]?.day as number | null, sum = (k: string): number => devices!.reduce((a: number, x: any) => a + x[k], 0);
  const v: Slow = { accounts: accounts![0].n, devices: sum('total'), accounts_today: asks![0].today, accounts_5m: asks![0].recent, devices_today: sum('active'), platforms: devices!, operations: Object.fromEntries(operations!.map((x: any) => [x.state, x.n])), reviews: open![0].reviews, uploads: open![0].uploads, builds, versions: versions!, packs: packs!, backup: backup![0] ?? null, incidents: incidents![0].n, upkeep: day == null ? null : new Date(day * 86_400_000).toISOString().slice(0, 10) };
  counted = { at: Date.now(), for: e, v }; return v;
}
async function board(e: Env, f: Record<string, string>) {
  const t0 = Date.now(), d = today(), [metrics, quota, breakers, recent, counts, lines] = await Promise.all([
    measured(e, d), db.all<{ bucket: string; used: number }>(e, 'SELECT bucket,used FROM quota WHERE bucket IN (SELECT value FROM json_each(?)) AND win=?', BUCKETS, d),
    db.all<{ provider: string; open_until: number; last_error: string }>(e, 'SELECT provider,open_until,last_error FROM breakers WHERE open_until>?', now()),
    db.all(e, `${SELECT} ORDER BY seq DESC LIMIT ${RECENT}`), totalsOf(e), db.one<{ n: number }>(e, 'SELECT COUNT(*) n FROM turns WHERE until>?', now()),
  ]), db_ms = Date.now() - t0;
  const m = new Map(metrics.map((x) => [x.name, x.value])), n = (k: string): number => m.get(k) ?? 0, spent = new Map(quota.map((q) => [q.bucket, q.used])), traces = recent.map(read);
  const running = (id: string): number => traces.reduce((a, t) => a + (t.state === 'running' ? t.hops.filter((h) => h.node === id && h.state === 'running').length : 0), 0);
  const last = (id: string): number | null => { let at: number | null = null; for (const t of traces) for (const h of t.hops) if (h.node === id) at = Math.max(at ?? 0, t.at + h.at); return at; };
  const slow = (prefix: string): number | null => percentile(metrics.filter((x) => x.name.startsWith(prefix)).map((x) => ({ le: Number(x.name.slice(prefix.length)), n: x.value })), 0.95) || null;
  const seen = (id: string): { ok: number; fail: number } => { let ok = 0, fail = 0; for (const t of traces) if (t.at >= d * 86_400_000) for (const h of t.hops) if (h.node === id) { if (h.state === 'done') ok++; else if (h.state === 'failed') fail++; } return { ok, fail }; };
  const make = (id: string, kind: LiveNode['kind'], label: string, more: Partial<LiveNode> = {}): LiveNode => {
    const x: LiveNode = { id, kind, label, state: 'available', detail: null, ok: 0, fail: 0, p95_ms: null, used: null, limit: null, tokens: 0, ...more, running: running(id), last_at: last(id) };
    if (x.state === 'available') x.state = x.limit != null && (x.used ?? 0) >= x.limit ? 'limit' : x.running ? 'processing' : 'available'; return x;
  };
  const routes = ['local', 'cache', 'semantic_cache', 'knowledge', 'research', 'model', 'none'], asks = routes.reduce((a, r) => a + n('route.' + r), 0), errors = n('error.internal') + n('error.unavailable');
  const providers = PROVIDERS.map((p) => {
    const id = `p-${p.id}`, b = breakers.find((x) => x.provider === p.id), key = p.edge ? !!e.AI : !!(p.secret && e[p.secret]), t = (k: string): number => n(`provider.${p.id}.${k}`), limit = p.billing === 'free' ? Math.min(p.dailyRequests, Number(f[`provider.${p.id}.daily_requests`] ?? p.dailyRequests)) : null;
    const off = p.billing === 'paid' ? 'Serviço pago, não contratado' : !key ? 'Sem chave configurada' : !usable(e, f, p) ? 'Desligado no painel' : !modelOf(f, p) ? 'Modelo fora da lista' : null;
    return make(id, 'provider', SHORT[p.id] ?? p.label, { ...(off ? { state: 'disconnected' as const, detail: off } : b ? { state: b.last_error === 'HTTP 429' ? 'limit' as const : 'unavailable' as const, detail: `${b.last_error}. Nova tentativa em ${Math.max(1, Math.ceil((b.open_until - now()) / 60))} min` } : { detail: modelOf(f, p)?.id ?? null }), ok: t('ok'), fail: t('fail'), p95_ms: slow(`provider.${p.id}.ms.`), used: limit == null ? null : spent.get('provider:' + p.id) ?? 0, limit, tokens: t('tokens_in') + t('tokens_out') + t('tokens_undivided') });
  });
  const tokens = providers.reduce((a, p) => a + p.tokens, 0), metered = PROVIDERS.reduce((a, p) => a + n(`provider.${p.id}.metered`), 0), cached = n('route.cache') + n('route.semantic_cache');
  const lat = metrics.filter((x) => x.name.startsWith('ms.')).map((x) => ({ le: Number(x.name.slice(3)), n: x.value })), at = (p: number): number | null => percentile(lat, p) || null, used = (b: string): number => spent.get(b) ?? 0;
  const nodes: LiveNode[] = [
    make('user', 'user', 'Pessoas', { ok: asks }), make('nexus', 'core', 'NEXUS', { ok: asks, fail: errors, p95_ms: at(0.95), used: used('global'), limit: limitOf(f, 'global_per_day'), ...(f['ask.enabled'] === 'off' ? { state: 'unavailable', detail: 'Perguntas desligadas no painel' } : {}) }),
    make('cache', 'service', 'Cache', { ok: cached }), make('knowledge', 'service', 'Conhecimento', { ok: n('route.knowledge') }),
    make('research', 'service', 'Pesquisa', { ...seen('research'), used: used('research'), limit: limitOf(f, 'research_per_day'), ...(f['research.enabled'] === 'off' ? { state: 'disconnected', detail: 'Desligada no painel' } : {}) }),
    make('voice', 'service', 'Voz', e.AI && f['voice.enabled'] !== 'off' ? { ok: n('voice.ok') + n('voice.silent'), fail: n('voice.fail'), p95_ms: slow('voice.ms.'), detail: 'Neurônios reservados hoje', used: used('voice'), limit: limitOf(f, 'voice_neurons_per_day') } : { state: 'disconnected', detail: 'Não ligada' }),
    make('verify', 'service', 'Validação', { ok: n('answer.verified'), fail: PROVIDERS.reduce((a, p) => a + n(`provider.${p.id}.answer.rejected`), 0) }),
    make('d1', 'service', 'Banco D1', { ...seen('d1'), detail: 'Linhas gravadas hoje', used: n('d1.written'), limit: D1_WRITES }), make('kv', 'service', 'Banco KV', e.HOT ? { used: used('kv'), limit: 800, detail: 'Gravações hoje' } : { state: 'disconnected', detail: 'Não ligada' }),
    make('neurons', 'service', 'Cota de IA', e.AI ? { detail: 'Neurônios reservados hoje', used: used('neurons'), limit: limitOf(f, 'neurons_per_day') } : { state: 'disconnected', detail: 'Não ligada' }),
    ...providers,
  ];
  const alerts = nodes.filter((x) => x.state !== 'disconnected' && x.limit && x.used != null && x.used >= x.limit * 0.8).map((x) => ({ node: x.id, label: x.label, used: x.used!, limit: x.limit!, level: x.used! >= x.limit! * 0.95 ? 'critical' as const : 'warn' as const }));
  const starts = metrics.filter((x) => x.name.startsWith('first.')).map((x) => ({ le: Number(x.name.slice(6)), n: x.value })), first = (p: number): number | null => percentile(starts, p) || null;
  const roles = ROLES.map((r) => { const at = nodes.filter((x) => r.node?.test(x.id)), off = r.id === 'router' ? !PROVIDERS.some((p) => usable(e, f, p)) : at.length > 0 && at.every((x) => x.state === 'disconnected'), working = at.reduce((a, x) => a + x.running, 0); return { id: r.id, label: r.label, state: off ? 'off' as const : working ? 'working' as const : 'available' as const, working, today: n('role.' + r.id) }; });
  const system = {
    roles, platforms: counts.platforms, queues: { same_question: lines?.n ?? 0, operations: counts.operations, reviews: counts.reviews, uploads: counts.uploads, builds: counts.builds },
    database: { written: n('d1.written'), written_limit: D1_WRITES, read: n('d1.read'), read_limit: D1_READS, size: databaseSize() || null, size_limit: D1_SIZE, answered_ms: db_ms }, versions: counts.versions, packs: { items: counts.packs, reads: used('packs'), reads_limit: 40_000 },
    health: { errors: errors, incidents_24h: counts.incidents, resting: breakers.map((b) => b.provider), backup: counts.backup, maintenance: counts.upkeep },
  };
  return { nodes, alerts, traces, system, totals: { accounts: counts.accounts, devices: counts.devices, active_accounts_5m: counts.accounts_5m, active_accounts_today: counts.accounts_today, active_devices_today: counts.devices_today, first_p50_ms: first(0.5), first_p95_ms: first(0.95), running: traces.filter((t) => t.state === 'running').length, asks_today: asks, saved_calls: cached + n('route.knowledge'), tokens_today: tokens, tokens_saved_estimate: metered ? Math.round(tokens / metered * cached) : null, p50_ms: at(0.5), p95_ms: at(0.95), p99_ms: at(0.99), errors_today: errors } };
}
export async function live(e: Env, f: Record<string, string>, after: number) {
  if (!(await db.one(e, 'SELECT 1 FROM leases WHERE key=? AND until>?', WATCH, now() + 15))) await db.run(e, 'INSERT INTO leases(key,until) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET until=?2', WATCH, now() + 45);
  eyes = { at: Date.now(), for: e, on: true };
  const b = await board(e, f), seq = b.traces[0]?.seq ?? 0, from = after > seq ? 0 : after;   // a limpeza pode ter recomeçado a contagem
  return { now: Date.now(), nodes: b.nodes, traces: (from ? b.traces.filter((t) => t.seq > from) : b.traces.slice(0, 30)).reverse(), seq, totals: b.totals, alerts: b.alerts, system: b.system };
}
export async function liveNode(e: Env, f: Record<string, string>, id: string) {
  const b = await board(e, f), node = b.nodes.find((x) => x.id === id); if (!node) throw new ApiError('not_found');
  const provider = id.startsWith('p-') ? id.slice(2) : '', names = provider ? [`provider.${provider}.ok`, `provider.${provider}.fail`, `provider.${provider}.tokens_in`, `provider.${provider}.tokens_out`, `provider.${provider}.tokens_undivided`]
    : ({ cache: ['route.cache', 'route.semantic_cache'], knowledge: ['route.knowledge'], research: ['route.research'], verify: ['answer.verified'], d1: ['d1.written'], user: ['route.local', 'route.cache', 'route.semantic_cache', 'route.knowledge', 'route.research', 'route.model', 'route.none'], nexus: ['route.local', 'route.cache', 'route.semantic_cache', 'route.knowledge', 'route.research', 'route.model', 'route.none', 'error.internal', 'error.unavailable'] } as Record<string, string[]>)[id] ?? [];
  const rows = names.length ? await db.all<{ day: number; name: string; value: number }>(e, 'SELECT day,name,value FROM metric_days WHERE day>? AND name IN (SELECT value FROM json_each(?)) ORDER BY day', today() - 14, JSON.stringify(names)) : [], days = new Map<number, { day: string; ok: number; fail: number; tokens: number }>();
  for (const r of rows) { const x = days.get(r.day) ?? { day: new Date(r.day * 86_400_000).toISOString().slice(0, 10), ok: 0, fail: 0, tokens: 0 }; if (/tokens_/.test(r.name)) x.tokens += r.value; else if (/\.fail$|^error\./.test(r.name)) x.fail += r.value; else x.ok += r.value; days.set(r.day, x); }
  const p = PROVIDERS.find((x) => x.id === provider), models = p?.models.length ? await db.all<{ id: string; calls: number }>(e, "SELECT substr(name,7) id,SUM(value) calls FROM metric_days WHERE day>? AND name IN (SELECT 'model.'||value FROM json_each(?)) GROUP BY name", today() - 14, JSON.stringify(p.models.map((x) => x.id))) : [];
  return { node, days: [...days.values()], recent: b.traces.filter((t) => id === 'nexus' || id === 'user' || t.hops.some((h) => h.node === id)).slice(0, 12), models };
}

/** Contas sem nome nem e-mail: o painel administra acesso, não identidade. */
export async function listAccounts(e: Env, cursor: string) {
  const rows = await db.all<{ id: string; devices: number; created_at: number; last_seen_day: number | null; blocked_at: number | null; google: number }>(e, 'SELECT a.id,a.created_at,a.blocked_at,a.firebase_uid IS NOT NULL google,COUNT(d.id) devices,MAX(d.last_seen_day) last_seen_day FROM accounts a LEFT JOIN devices d ON d.account_id=a.id WHERE a.id>? GROUP BY a.id ORDER BY a.id LIMIT 50', cursor);
  return { items: rows.map((r) => ({ id: r.id, devices: r.devices, created_at: r.created_at, last_seen_day: r.last_seen_day == null ? null : new Date(r.last_seen_day * 86_400_000).toISOString().slice(0, 10), blocked: r.blocked_at != null, google: !!r.google })), ...(rows.length === 50 ? { next_cursor: rows.at(-1)!.id } : {}) };
}
export async function changeAccount(e: Env, id: string, action: 'block' | 'unblock' | 'revoke') {
  if (!(await db.one(e, 'SELECT 1 FROM accounts WHERE id=?', id))) throw new ApiError('not_found');
  if (action === 'revoke') await e.DB.batch([db.st(e, 'DELETE FROM devices WHERE account_id=?', id), db.st(e, 'DELETE FROM link_codes WHERE account_id=?', id)]); else await db.run(e, 'UPDATE accounts SET blocked_at=? WHERE id=?', action === 'block' ? now() : null, id);
  await audit(e, 'administrador', { block: 'bloquear conta', unblock: 'desbloquear conta', revoke: 'desconectar aparelhos' }[action], id); return { ok: true };
}
