/** Os números do painel por janela de tempo, por provedor e por conta. Tudo vem do que a central já guarda; o que ela não mede volta nulo, nunca zero. */
import { AGENTS } from './agents.ts';
import { HOMOLOGATION_ENDS, modelCeiling, ownerUid } from './auth.ts';
import { db, now, today, type Env, type Param } from './env.ts';
import { ApiError } from './http.ts';
import { limitOf, measured, percentile, used, windowOf } from './limits.ts';
import { ownerPacks } from './packs.ts';
import { modelOf, modelsOf, pauseKey, usable } from './providers.ts';
import { FREE_NEURONS, PROVIDERS, type Model, type Provider } from './registry.ts';
import type { Hop } from './live.ts';

// ---- estado de um provedor
/** Ter chave não é estar funcionando: "available" só com chamada certa hoje. Sem nenhuma chamada, "unknown". */
export type ProviderState = 'blocked' | 'no_credential' | 'disabled' | 'limit' | 'failed' | 'degraded' | 'unknown' | 'available';
export interface Judged { state: ProviderState; detail: string | null; used: number | null; limit: number | null }
interface Seen { /** Contadores de hoje. */ n(name: string): number; spent(bucket: string): number; breaker: { open_until: number; last_error: string } | undefined; /** Algum modelo dele está em pausa por cota. */ short?: boolean; /** Erro do último teste de hoje. */ check: string | null | undefined }
/** A pausa do provedor ou, com todos os modelos dele em pausa, a que acaba primeiro. Um modelo só parado não para o provedor. */
export function restOf<T extends { provider: string; open_until: number }>(f: Record<string, string>, p: Provider, all: T[]): T | undefined {
  const own = all.find((b) => b.provider === p.id); if (own && own.open_until > now()) return own;
  const each = modelsOf(f, p).map((m) => all.find((b) => b.provider === pauseKey(p, m) && b.open_until > now())); return each.length && each.every(Boolean) ? (each as T[]).sort((a, b) => a.open_until - b.open_until)[0] : own;
}
export const shortOf = (p: Provider, all: Array<{ provider: string; open_until: number; last_error: string }>): boolean => all.some((b) => b.provider.startsWith(p.id + '/') && b.open_until > now() && b.last_error.startsWith('HTTP 429'));
const DEGRADED = 0.2, plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
export function judge(e: Env, f: Record<string, string>, p: Provider, s: Seen): Judged {
  if (p.billing === 'paid') return { state: 'blocked', detail: 'Bloqueado: pago', used: null, limit: null };
  const limit = Math.min(p.dailyRequests, Number(f[`provider.${p.id}.daily_requests`] ?? p.dailyRequests)), spent = s.spent('provider:' + p.id), out = (state: ProviderState, detail: string | null): Judged => ({ state, detail, used: spent, limit });
  if (!(p.edge ? e.AI : p.secret && e[p.secret])) return out('no_credential', 'Sem chave configurada');
  if (f['models.enabled'] === 'off') return out('disabled', 'Todos os modelos estão desligados'); if ((f[`provider.${p.id}.enabled`] ?? (p.defaultOn ? 'on' : 'off')) !== 'on') return out('disabled', 'Desligado no painel');
  if (!modelOf(f, p)) return out('disabled', 'Modelo fora da lista');
  if (s.breaker && s.breaker.open_until > now()) return out(s.breaker.last_error.startsWith('HTTP 429') ? 'limit' : 'failed', `${s.breaker.last_error}. Nova tentativa em ${Math.max(1, Math.ceil((s.breaker.open_until - now()) / 60))} min`);
  if (spent >= limit) return out('limit', 'A cota do dia acabou'); if (p.edge && s.spent('neurons') >= Math.min(FREE_NEURONS, limitOf(f, 'neurons_per_day'))) return out('limit', 'A cota de IA do dia acabou');
  // A última hora diz mais do que o dia; sem chamada nela, vale o dia.
  const slot = windowOf(), near = (k: string): number => s.n(`now.${p.id}.${slot}.${k}`) + (slot ? s.n(`now.${p.id}.${slot - 1}.${k}`) : 0), hour = near('ok') + near('fail') > 0, ok = hour ? near('ok') : s.n(`provider.${p.id}.ok`), fail = hour ? near('fail') : s.n(`provider.${p.id}.fail`), when = hour ? 'na última hora' : 'hoje';
  if (!ok && fail && s.short) return out('limit', 'A cota de um dos modelos acabou e os outros ainda não responderam'); if (!ok && s.check) return out('failed', 'Último teste: ' + s.check); if (!ok && fail) return out('failed', `${plural(fail, 'chamada falhou', 'chamadas falharam')} ${when} e nenhuma deu certo`);
  if (fail && fail / (ok + fail) >= DEGRADED) return out('degraded', `${fail} de ${ok + fail} chamadas falharam ${when}`);
  return ok ? out('available', null) : out('unknown', 'Nenhuma chamada hoje');
}
/** No diagnóstico, o modelo da borda que tem teste próprio se chama workers_ai. */
export const serviceOf = (id: string): string => id === 'cloudflare' ? 'workers_ai' : id;
interface CheckRow { service: string; at: number; simulated: number; connected: number; tested: number; error: string | null; answer: string | null }
/** Estado, último resultado e o que falta para cada provedor. Nada aqui diz o valor de um segredo: só se ele existe. */
export async function providerStates(e: Env, f: Record<string, string>) {
  const d = today(), [metrics, quota, breakers, checks, traces, people] = await Promise.all([
    measured(e, d), db.all<{ bucket: string; used: number }>(e, "SELECT bucket,used FROM quota WHERE (bucket='neurons' OR bucket>='provider:' AND bucket<'provider;' OR bucket>='model:' AND bucket<'model;') AND win=?", d), db.all<{ provider: string; open_until: number; last_error: string }>(e, 'SELECT provider,open_until,last_error FROM breakers'),
    db.all<CheckRow>(e, 'SELECT service,at,simulated,connected,tested,error,answer FROM checks'), db.all<{ at: number; hops: string }>(e, "SELECT at,hops FROM (SELECT at,hops FROM traces ORDER BY seq DESC LIMIT 500) WHERE hops LIKE '%\"p-%'"),
    db.one<{ n: number }>(e, "SELECT COUNT(*) n FROM accounts WHERE json_extract(settings,'$.allow_training_providers')=1"),
  ]);
  const m = new Map(metrics.map((x) => [x.name, x.value])), spent = new Map(quota.map((x) => [x.bucket, x.used])), last = new Map<string, { at: number; ok: boolean; ms: number | null }>();
  for (const t of traces) for (const h of JSON.parse(t.hops) as Hop[]) { const at = t.at + h.at, was = last.get(h.node); if (h.node.startsWith('p-') && h.state !== 'running' && (!was || at > was.at)) last.set(h.node, { at, ok: h.state === 'done', ms: h.ms }); }
  return new Map(PROVIDERS.map((p) => {
    const c = checks.find((x) => x.service === serviceOf(p.id)), j = judge(e, f, p, { n: (k) => m.get(k) ?? 0, spent: (k) => spent.get(k) ?? 0, breaker: restOf(f, p, breakers), short: shortOf(p, breakers), check: c && c.at >= d * 86_400 ? c.error : null }), answer = c?.answer ? JSON.parse(c.answer) as { right: boolean } : null;
    const own = modelsOf(f, p), models = own.length < 2 ? [] : own.map((x) => { const key = pauseKey(p, x), r = breakers.find((b) => b.provider === key && b.open_until > now()), u = spent.get('model:' + key) ?? null; return { id: x.id, calls: m.get('model.' + x.id) ?? 0, used: x.daily ? u ?? 0 : null, limit: x.daily ?? null, left: x.daily ? Math.max(0, x.daily - (u ?? 0)) : null, paused_until: r ? r.open_until * 1000 : null, why: r?.last_error ?? null }; });
    return [p.id, { ...j, models, enabled: p.billing === 'free' && (f[`provider.${p.id}.enabled`] ?? (p.defaultOn ? 'on' : 'off')) === 'on', last_call: last.get('p-' + p.id) ?? null, last_check: c ? { at: c.at * 1000, simulated: !!c.simulated, connected: !!c.connected, tested: !!c.tested, right: answer ? answer.right : null, error: c.error } : null, consents: p.trains ? people?.n ?? 0 : null }];
  }));
}

// ---- limites e últimas respostas
/** Folga por chamada da borda ao contar o que ainda cabe: perto da maior reserva de uma resposta comum. */
const EDGE_CALL = 25;
/** O teto da conta proprietária, o de todos e o que a cota gratuita ainda comporta. Nunca diz o e-mail nem o UID. */
export async function limitsView(e: Env, f: Record<string, string>) {
  const all = limitOf(f, 'models_per_account'), uid = await ownerUid(e, f), [who, spent] = await Promise.all([uid ? db.one<{ id: string; trains: number | null }>(e, "SELECT id,json_extract(settings,'$.allow_training_providers') trains FROM accounts WHERE firebase_uid=?", uid) : null, db.all<{ bucket: string; used: number }>(e, 'SELECT bucket,used FROM quota WHERE win=?', today())]);
  const n = new Map(spent.map((x) => [x.bucket, x.used])), took = (k: string): number => n.get(k) ?? 0, each = (p: Provider, m: Model): number => m.daily ? Math.max(0, m.daily - took('model:' + pauseKey(p, m))) : Infinity, room = (p: Provider): number => Math.max(0, Math.min(Math.min(p.dailyRequests, Number(f[`provider.${p.id}.daily_requests`] ?? p.dailyRequests)) - took('provider:' + p.id), modelsOf(f, p).reduce((a, m) => a + each(p, m), 0))), on = PROVIDERS.filter((p) => !p.trial && usable(e, f, p) && modelOf(f, p));   // a reserva de teste não conta como cota
  const neurons = Math.max(0, Math.min(FREE_NEURONS, limitOf(f, 'neurons_per_day')) - took('neurons')), left = on.filter((p) => !p.edge && (!p.trains || who?.trains)).reduce((a, p) => a + room(p), 0) + Math.min(on.filter((p) => p.edge).reduce((a, p) => a + room(p), 0), Math.floor(neurons / EDGE_CALL));
  const set = await modelCeiling(e, f, uid || null), used_ = who ? took('models:' + who.id) : 0;
  return { everyone: all, free_calls_left: left, neurons_left: neurons, owner: { recognised: !!uid, has_account: !!who, homologation: set > all, ends_at: HOMOLOGATION_ENDS, set, /** O menor entre o teto e o que a cota gratuita ainda comporta. */ effective: Math.min(set, used_ + left), used: used_ } };
}
/** Quem respondeu às últimas perguntas, em quanto tempo, e por que outro ficou de fora. Sem conta, sem pergunta e sem resposta. */
export async function lastModels(e: Env) {
  const rows = await db.all<{ at: number; platform: string; hops: string }>(e, "SELECT at,platform,hops FROM (SELECT seq,at,platform,hops FROM traces ORDER BY seq DESC LIMIT 200) WHERE hops LIKE '%\"p-%' ORDER BY seq DESC LIMIT 20");
  return rows.map((r) => ({ at: r.at, platform: r.platform, calls: (JSON.parse(r.hops) as Hop[]).filter((h) => h.node.startsWith('p-')).map((h) => ({ provider: h.node.slice(2), model: h.model ?? null, ms: h.ms, ok: h.state === 'done', why: h.why ?? null })) }));
}

// ---- janelas de tempo
export const SPANS = { '15m': 900_000, '1h': 3_600_000, '24h': 86_400_000, '7d': 604_800_000 } as const; export type Span = keyof typeof SPANS;
const rank = (sorted: number[], p: number): number => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)]!, stats = (a: number[]) => { const s = a.sort((x, y) => x - y); return { n: s.length, p50_ms: s.length ? rank(s, 0.5) : null, p95_ms: s.length ? rank(s, 0.95) : null }; };
const PAGE = 1000, PAGES = 12, REUSED = /^(?:cache|semantic_cache|knowledge)$/;
interface Line { seq: number; at: number; ended: number | null; platform: string; route: string | null; state: string; hops: string; who: string }
/** As linhas entram na ordem em que os pedidos terminam: ao achar uma que terminou antes do começo, o resto é mais antigo. Assim só se lê a janela. */
async function lines(e: Env, from: number): Promise<{ rows: Line[]; cut: boolean }> {
  const rows: Line[] = []; let before = Number.MAX_SAFE_INTEGER;
  for (let i = 0; i < PAGES; i++) { const page = await db.all<Line>(e, `SELECT seq,at,ended,platform,route,state,hops,who FROM traces WHERE seq<? ORDER BY seq DESC LIMIT ${PAGE}`, before); rows.push(...page); before = page.at(-1)?.seq ?? 0; if (page.length < PAGE || (page.at(-1)!.ended ?? page.at(-1)!.at + 60_000) < from) return { rows: rows.filter((r) => r.at >= from), cut: false }; }
  return { rows: rows.filter((r) => r.at >= from), cut: true };
}
export interface Stats { n: number; p50_ms: number | null; p95_ms: number | null }
export interface WindowView {
  window: Span; from: number; to: number; /** Quem conta: cada pedido guardado, ou os totais por dia. */ source: 'requests' | 'days';
  /** O que a janela não cobre por inteiro. */ covered_from: number | null; days_recorded: number | null; truncated: boolean;
  asks: number; answered: number; failed: number | null; running: number | null; errors: number | null; reused: number; accounts: number | null; voice: { n: number; failed: number };
  latency: Stats; /** Verdadeiro: tempos exatos. Falso: o topo da faixa em que caem. */ exact: boolean; first: Stats | null;
  platforms: Array<{ platform: string; asks: number }> | null; providers: Array<{ id: string; label: string; ok: number; fail: number } & Stats>;
}
const kept = new WeakMap<Env['DB'], Map<Span, { at: number; v: WindowView }>>();
export async function windowView(e: Env, raw: string): Promise<WindowView> {
  if (!Object.hasOwn(SPANS, raw)) throw new ApiError('invalid_request', 'A janela pode ser 15m, 1h, 24h ou 7d.'); const span = raw as Span, held = kept.get(e.DB) ?? new Map(), old = held.get(span), fresh = e.FLAGS_TTL_MS === '0' ? 0 : SPANS[span] > 3_600_000 ? 300_000 : 30_000;
  if (old && Date.now() - old.at < fresh) return old.v; const v = span === '7d' ? await week(e) : await recent(e, span); held.set(span, { at: Date.now(), v }); kept.set(e.DB, held); return v;
}
async function recent(e: Env, span: Span): Promise<WindowView> {
  const to = Date.now(), from = to - SPANS[span], [{ rows, cut }, first] = await Promise.all([lines(e, from), db.one<{ at: number }>(e, 'SELECT at FROM traces ORDER BY seq LIMIT 1')]);
  const asks = rows.filter((r) => r.route !== 'voice' && !(r.state === 'running' && r.hops.includes('"voice"'))), voice = rows.filter((r) => r.route === 'voice'), lost = (r: Line): boolean => r.state === 'failed' || r.state === 'running' && to - r.at > 60_000, done = asks.filter((r) => r.state === 'done'), by = new Map<string, { ok: number; fail: number; ms: number[] }>(), places = new Map<string, number>(), took: number[] = [];
  for (const r of asks) { places.set(r.platform, (places.get(r.platform) ?? 0) + 1); const hops = JSON.parse(r.hops) as Hop[], out = hops.at(-1); if (r.state === 'done' && out?.node === 'user') took.push(out.at);   // quando a resposta saiu, sem o que é gravado depois
    for (const h of hops) if (h.node.startsWith('p-') && h.state !== 'running') { const x = by.get(h.node.slice(2)) ?? { ok: 0, fail: 0, ms: [] }; by.set(h.node.slice(2), x); if (h.state === 'done') { x.ok++; if (h.ms != null) x.ms.push(h.ms); } else x.fail++; } }
  const oldest = first?.at ?? null, one = Math.floor(from / 86_400_000) === Math.floor(to / 86_400_000);
  return {
    window: span, from, to, source: 'requests', covered_from: oldest != null && oldest > from ? oldest : null, days_recorded: null, truncated: cut,
    asks: asks.length, answered: done.length, failed: asks.filter(lost).length, running: asks.filter((r) => r.state === 'running' && !lost(r)).length, errors: null, reused: done.filter((r) => REUSED.test(r.route ?? '')).length,
    accounts: one ? new Set(rows.map((r) => r.who)).size : null,   // o código da conta muda todo dia: atravessando a meia-noite, contaria a mesma pessoa duas vezes
    voice: { n: voice.length, failed: voice.filter(lost).length }, latency: stats(took), exact: true, first: null, platforms: [...places].map(([platform, n]) => ({ platform, asks: n })).sort((a, b) => b.asks - a.asks),
    providers: [...by].map(([id, x]) => ({ id, label: PROVIDERS.find((p) => p.id === id)?.label ?? id, ok: x.ok, fail: x.fail, ...stats(x.ms) })).sort((a, b) => b.ok + b.fail - a.ok - a.fail),
  };
}
const banded = (m: Map<string, number>, prefix: string): Stats => { const c = [...m].filter(([k]) => k.startsWith(prefix)).map(([k, n]) => ({ le: Number(k.slice(prefix.length)), n })), n = c.reduce((a, x) => a + x.n, 0); return { n, p50_ms: n ? percentile(c, 0.5) : null, p95_ms: n ? percentile(c, 0.95) : null }; };
/** Sete dias corridos, com o de hoje: pedido por pedido só fica dois dias, então aqui valem os totais diários. */
async function week(e: Env): Promise<WindowView> {
  const d = today() - 6, [rows, people] = await Promise.all([db.all<{ day: number; name: string; value: number }>(e, "SELECT day,name,SUM(value) value FROM metric_days WHERE day>=? AND name NOT LIKE 'now.%' GROUP BY day,name", d), db.one<{ n: number }>(e, 'SELECT COUNT(DISTINCT account_id) n FROM devices WHERE last_seen_day>=?', d)]);
  const m = new Map<string, number>(); for (const r of rows) m.set(r.name, (m.get(r.name) ?? 0) + r.value); const n = (k: string): number => m.get(k) ?? 0, days = [...new Set(rows.map((r) => r.day))].sort((a, b) => a - b), asks = [...m].filter(([k]) => k.startsWith('route.')).reduce((a, [, v]) => a + v, 0);
  return {
    window: '7d', from: d * 86_400_000, to: Date.now(), source: 'days', covered_from: days.length && days[0]! > d ? days[0]! * 86_400_000 : null, days_recorded: days.length, truncated: false,
    asks, answered: asks, failed: null, running: null, errors: n('error.internal') + n('error.unavailable'), reused: n('route.cache') + n('route.semantic_cache') + n('route.knowledge'), accounts: people?.n ?? 0, voice: { n: n('voice.ok') + n('voice.silent') + n('voice.fail'), failed: n('voice.fail') },
    latency: banded(m, 'ms.'), exact: false, first: banded(m, 'first.'), platforms: null,
    providers: PROVIDERS.map((p) => ({ id: p.id, label: p.label, ok: n(`provider.${p.id}.ok`), fail: n(`provider.${p.id}.fail`), ...banded(m, `provider.${p.id}.ms.`) })).filter((x) => x.ok + x.fail).sort((a, b) => b.ok + b.fail - a.ok - a.fail),
  };
}

// ---- voz e capacidades
/** Só somas que a central já faz ao transcrever. Som, texto e conta não entram aqui porque não são guardados em lugar nenhum. */
export async function voiceView(e: Env, f: Record<string, string>) {
  const d = today(), [rows, packs, rest, neurons, tries, line] = await Promise.all([db.all<{ day: number; name: string; value: number }>(e, "SELECT day,name,SUM(value) value FROM metric_days WHERE day>? AND name>='voice.' AND name<'voice/' GROUP BY day,name", d - 14), ownerPacks(e), db.one<{ open_until: number; last_error: string }>(e, "SELECT open_until,last_error FROM breakers WHERE provider='whisper' AND open_until>?", now()), used(e, 'voice'), used(e, 'voice-tries'), lines(e, Date.now() - 86_400_000)]);
  const sum = (from: number) => { const m = new Map<string, number>(); for (const r of rows) if (r.day >= from) m.set(r.name, (m.get(r.name) ?? 0) + r.value); const n = (k: string): number => m.get('voice.' + k) ?? 0; return { ok: n('ok'), silent: n('silent'), fail: n('fail'), quota: n('quota'), seconds: n('tenths') / 10, neurons: n('neurons'), latency: banded(m, 'voice.ms.') }; };
  const from = new Map<string, { n: number; failed: number }>(); for (const r of line.rows) if (r.route === 'voice') { const x = from.get(r.platform) ?? { n: 0, failed: 0 }; x.n++; if (r.state === 'failed') x.failed++; from.set(r.platform, x); }
  return {
    central: { state: !e.AI ? 'no_credential' : f['voice.enabled'] === 'off' ? 'disabled' : rest || neurons >= limitOf(f, 'voice_neurons_per_day') ? 'limit' : 'on', resting_until: rest?.open_until ?? null }, today: sum(d), days14: sum(d - 13), days_recorded: new Set(rows.map((r) => r.day)).size,
    quotas: { neurons: { used: neurons, limit: limitOf(f, 'voice_neurons_per_day') }, tries: { used: tries, limit: limitOf(f, 'voice_tries_per_day') } }, platforms_24h: [...from].map(([platform, x]) => ({ platform, ...x })), packs,
    agents: AGENTS.map(({ n, id, status, note }) => ({ n, id, status, ...(note ? { note } : {}) })),
  };
}

// ---- contas
/** Contas sem nome nem e-mail: o painel administra acesso, não identidade. O nome que a pessoa deu ao aparelho também não vem. */
export async function listAccounts(e: Env, q: URLSearchParams) {
  const where = ['a.id>?'], p: Param[] = [q.get('cursor') ?? ''], find = (q.get('q') ?? '').trim(), platform = q.get('platform') ?? '', state = q.get('state') ?? '', add = (sql: string, ...x: Param[]): void => { where.push(sql); p.push(...x); };
  if (find) { if (!/^[\w-]{1,64}$/.test(find)) throw new ApiError('invalid_request', 'O código da conta só tem letras, números, traço e sublinhado.'); add('instr(a.id,?)>0', find); }
  if (platform) { if (!/^(?:android|windows|linux|macos|web)$/.test(platform)) throw new ApiError('invalid_request', 'Plataforma desconhecida.'); add('a.id IN (SELECT account_id FROM devices WHERE platform=?)', platform); }
  if (state) { const s = ({ blocked: 'a.blocked_at IS NOT NULL', open: 'a.blocked_at IS NULL', idle: 'a.id NOT IN (SELECT account_id FROM devices WHERE last_seen_day>?)' } as Record<string, string>)[state]; if (!s) throw new ApiError('invalid_request', 'Estado desconhecido.'); add(s, ...(state === 'idle' ? [today() - 30] : [])); }
  const day = (n: number | null): string | null => n == null ? null : new Date(n * 86_400_000).toISOString().slice(0, 10);
  const rows = await db.all<{ id: string; created_at: number; blocked_at: number | null; google: number; apps: string }>(e, `SELECT a.id,a.created_at,a.blocked_at,a.firebase_uid IS NOT NULL google,(SELECT json_group_array(json_object('platform',d.platform,'version',d.app_version,'day',d.last_seen_day)) FROM devices d WHERE d.account_id=a.id) apps FROM accounts a WHERE ${where.join(' AND ')} ORDER BY a.id LIMIT 50`, ...p);
  return { items: rows.map((r) => { const apps = (JSON.parse(r.apps) as Array<{ platform: string; version: string | null; day: number }>).sort((a, b) => b.day - a.day); return { id: r.id, devices: apps.length, apps: apps.map((x) => ({ platform: x.platform, version: x.version || null, last_seen_day: day(x.day) })), created_at: r.created_at, last_seen_day: day(apps[0]?.day ?? null), blocked: r.blocked_at != null, google: !!r.google }; }), ...(rows.length === 50 ? { next_cursor: rows.at(-1)!.id } : {}) };
}
