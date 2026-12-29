import { randomId, sha256 } from './crypto.ts';
import { db, now, today, type Env } from './env.ts';
import { ApiError } from './http.ts';
import { audit, limitOf, percentile } from './limits.ts';
import { trail } from './ledger.ts';
import { modelOf, usable } from './providers.ts';
import { PROVIDERS } from './registry.ts';

export type HopState = 'running' | 'done' | 'failed';
export interface Hop { node: string; at: number; ms: number | null; state: HopState }
export interface TraceRow { seq: number; id: string; at: number; ended: number | null; platform: string; route: string | null; state: HopState; hops: Hop[] }

/** Quem está com o painel aberto renova este aviso. Sem ninguém olhando, cada pedido grava uma linha só, no fim. */
const WATCH = 'painel-ao-vivo', KEEP_DAYS = 2, SLOW = /^(?:p-|research)/;
let watched: { at: number; for: Env; on: boolean } | undefined;
async function watching(e: Env): Promise<boolean> {
  if (watched && watched.for === e && Date.now() - watched.at < 5000) return watched.on;
  const on = !!(await db.one(e, 'SELECT 1 FROM leases WHERE key=? AND until>?', WATCH, now())); watched = { at: Date.now(), for: e, on }; return on;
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
  /** {@code at}: quando a resposta saiu. O que é gravado depois dela não conta como espera. */
  end(route: string | null, ok: boolean, at = Date.now()): Promise<unknown> { for (const h of this.hops) if (h.state === 'running') { h.ms = Date.now() - this.at - h.at; h.state = 'failed'; }
    if (ok) this.hops.push({ node: 'user', at: at - this.at, ms: 0, state: 'done' });   // entregue
    return this.push(ok ? 'done' : 'failed', route); }
  /** Uma gravação por vez, na ordem, sem atrasar a resposta. Falhar aqui nunca derruba o pedido. */
  private push(state: HopState, route: string | null): Promise<unknown> {
    const hops = JSON.stringify(this.hops), ended = state === 'running' ? null : Date.now();
    return (this.line = this.line.then(async () => {
      if (state === 'running' && !(await watching(this.e))) return;
      const next = '(SELECT COALESCE(MAX(seq),0)+1 FROM traces)';
      if (this.seq) this.seq = (await db.one<{ seq: number }>(this.e, `UPDATE traces SET seq=${next},ended=?,route=?,state=?,hops=? WHERE seq=? RETURNING seq`, ended, route, state, hops, this.seq))?.seq ?? 0;
      else if (state !== 'running') trail(this.e, { id: this.id, at: this.at, ended, platform: this.platform, route, state, hops, who: await this.who });   // vai com as medidas
      else this.seq = (await db.one<{ seq: number }>(this.e, `INSERT INTO traces(seq,id,at,ended,platform,route,state,hops,who) VALUES(${next},?,?,?,?,?,?,?,?) RETURNING seq`, this.id, this.at, ended, this.platform, route, state, hops, await this.who))?.seq ?? 0;
    }).catch(() => {}));
  }
}
export const dropTraces = (e: Env): Promise<number> => db.run(e, 'DELETE FROM traces WHERE at<?', Date.now() - KEEP_DAYS * 86_400_000);

const SELECT = 'SELECT seq,id,at,ended,platform,route,state,hops,who FROM traces';
/** Um pedido "em andamento" há mais de um minuto perdeu a execução: é falha, não trabalho. */
const read = ({ who: _, ...r }: any): TraceRow => { const lost = r.state === 'running' && Date.now() - r.at > 60_000, hops = JSON.parse(r.hops) as Hop[]; return { ...r, state: lost ? 'failed' : r.state, hops: lost ? hops.map((h) => (h.state === 'running' ? { ...h, state: 'failed' } : h)) : hops }; };

type NodeState = 'available' | 'processing' | 'waiting' | 'limit' | 'unavailable' | 'disconnected';
interface LiveNode { id: string; kind: 'core' | 'user' | 'provider' | 'service'; label: string; state: NodeState; detail: string | null; ok: number; fail: number; p95_ms: number | null; used: number | null; limit: number | null; running: number; last_at: number | null; tokens: number }
/** Nome que cabe num cartão do mapa. */
const SHORT: Record<string, string> = { cloudflare: 'Llama', gemma: 'Gemma', openrouter: 'OpenRouter', gemini: 'Gemini', anthropic: 'Claude', openai: 'OpenAI', xai: 'Grok' };
/** Gravações por dia no D1 gratuito. Conferido em https://developers.cloudflare.com/d1/platform/pricing/ */
const D1_WRITES = 100_000;

/** O painel relê isto a cada poucos segundos, e o D1 gratuito dá 5 milhões de linhas lidas por dia: só o recente, por chave, e contagens guardadas por um minuto. */
const RECENT = 60, BUCKETS = JSON.stringify(['global', 'research', 'neurons', 'kv', ...PROVIDERS.map((p) => 'provider:' + p.id)]);
let counted: { at: number; for: Env; v: { accounts: number; devices: number } } | undefined;
async function totalsOf(e: Env): Promise<{ accounts: number; devices: number }> {
  if (counted && counted.for.DB === e.DB && Date.now() - counted.at < 60_000) return counted.v;
  const v = (await db.one<{ accounts: number; devices: number }>(e, 'SELECT (SELECT COUNT(*) FROM accounts) accounts,(SELECT COUNT(*) FROM devices) devices'))!; counted = { at: Date.now(), for: e, v }; return v;
}
async function board(e: Env, f: Record<string, string>) {
  const d = today(), [metrics, quota, breakers, recent, counts] = await Promise.all([
    db.all<{ name: string; value: number }>(e, 'SELECT name,value FROM metrics WHERE day=?', d), db.all<{ bucket: string; used: number }>(e, 'SELECT bucket,used FROM quota WHERE bucket IN (SELECT value FROM json_each(?)) AND win=?', BUCKETS, d),
    db.all<{ provider: string; open_until: number; last_error: string }>(e, 'SELECT provider,open_until,last_error FROM breakers WHERE open_until>?', now()),
    db.all(e, `${SELECT} ORDER BY seq DESC LIMIT ${RECENT}`), totalsOf(e),
  ]);
  const m = new Map(metrics.map((x) => [x.name, x.value])), n = (k: string): number => m.get(k) ?? 0, spent = new Map(quota.map((q) => [q.bucket, q.used])), traces = recent.map(read), active = new Set(recent.filter((r) => Number(r.at) > Date.now() - 300_000).map((r) => r.who)).size;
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
    make('verify', 'service', 'Validação', { ok: n('answer.verified'), fail: PROVIDERS.reduce((a, p) => a + n(`provider.${p.id}.answer.rejected`), 0) }),
    make('d1', 'service', 'Banco D1', { ...seen('d1'), detail: 'Linhas gravadas hoje', used: n('d1.written'), limit: D1_WRITES }), make('kv', 'service', 'Banco KV', e.HOT ? { used: used('kv'), limit: 800, detail: 'Gravações hoje' } : { state: 'disconnected', detail: 'Não ligada' }),
    make('neurons', 'service', 'Cota de IA', e.AI ? { detail: 'Neurônios reservados hoje', used: used('neurons'), limit: limitOf(f, 'neurons_per_day') } : { state: 'disconnected', detail: 'Não ligada' }),
    ...providers,
  ];
  const alerts = nodes.filter((x) => x.state !== 'disconnected' && x.limit && x.used != null && x.used >= x.limit * 0.8).map((x) => ({ node: x.id, label: x.label, used: x.used!, limit: x.limit!, level: x.used! >= x.limit! * 0.95 ? 'critical' as const : 'warn' as const }));
  return { nodes, alerts, traces, totals: { accounts: counts.accounts, devices: counts.devices, active_accounts_5m: active, running: traces.filter((t) => t.state === 'running').length, asks_today: asks, saved_calls: cached + n('route.knowledge'), tokens_today: tokens, tokens_saved_estimate: metered ? Math.round(tokens / metered * cached) : null, p50_ms: at(0.5), p95_ms: at(0.95), p99_ms: at(0.99), errors_today: errors } };
}
export async function live(e: Env, f: Record<string, string>, after: number) {
  if (!(await db.one(e, 'SELECT 1 FROM leases WHERE key=? AND until>?', WATCH, now() + 15))) await db.run(e, 'INSERT INTO leases(key,until) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET until=?2', WATCH, now() + 45);
  const b = await board(e, f), seq = b.traces[0]?.seq ?? 0, from = after > seq ? 0 : after;   // a limpeza pode ter recomeçado a contagem
  return { now: Date.now(), nodes: b.nodes, traces: (from ? b.traces.filter((t) => t.seq > from) : b.traces.slice(0, 30)).reverse(), seq, totals: b.totals, alerts: b.alerts };
}
export async function liveNode(e: Env, f: Record<string, string>, id: string) {
  const b = await board(e, f), node = b.nodes.find((x) => x.id === id); if (!node) throw new ApiError('not_found');
  const provider = id.startsWith('p-') ? id.slice(2) : '', names = provider ? [`provider.${provider}.ok`, `provider.${provider}.fail`, `provider.${provider}.tokens_in`, `provider.${provider}.tokens_out`, `provider.${provider}.tokens_undivided`]
    : ({ cache: ['route.cache', 'route.semantic_cache'], knowledge: ['route.knowledge'], research: ['route.research'], verify: ['answer.verified'], d1: ['d1.written'], user: ['route.local', 'route.cache', 'route.semantic_cache', 'route.knowledge', 'route.research', 'route.model', 'route.none'], nexus: ['route.local', 'route.cache', 'route.semantic_cache', 'route.knowledge', 'route.research', 'route.model', 'route.none', 'error.internal', 'error.unavailable'] } as Record<string, string[]>)[id] ?? [];
  const rows = names.length ? await db.all<{ day: number; name: string; value: number }>(e, 'SELECT day,name,value FROM metrics WHERE day>? AND name IN (SELECT value FROM json_each(?)) ORDER BY day', today() - 14, JSON.stringify(names)) : [], days = new Map<number, { day: string; ok: number; fail: number; tokens: number }>();
  for (const r of rows) { const x = days.get(r.day) ?? { day: new Date(r.day * 86_400_000).toISOString().slice(0, 10), ok: 0, fail: 0, tokens: 0 }; if (/tokens_/.test(r.name)) x.tokens += r.value; else if (/\.fail$|^error\./.test(r.name)) x.fail += r.value; else x.ok += r.value; days.set(r.day, x); }
  const p = PROVIDERS.find((x) => x.id === provider), models = p?.models.length ? await db.all<{ id: string; calls: number }>(e, "SELECT substr(name,7) id,SUM(value) calls FROM metrics WHERE day>? AND name IN (SELECT 'model.'||value FROM json_each(?)) GROUP BY name", today() - 14, JSON.stringify(p.models.map((x) => x.id))) : [];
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
