/** Central simulada da área "Ao vivo", só para teste. Os nomes e números daqui não existem em lugar nenhum do produto. */
import type { Hop, LiveNode, LiveView, RunState, Trace } from '../src/live-data.ts';
const PROVIDERS = ['Gemini', 'Groq', 'Claude', 'OpenAI', 'Mistral', 'DeepSeek', 'Qwen', 'Grok', 'Cerebras', 'OpenRouter', 'Workers AI', 'GitHub Models'];
const SERVICES: Array<[string, string]> = [['cache', 'Cache'], ['knowledge', 'Conhecimento'], ['research', 'Pesquisa'], ['verify', 'Conferência'], ['d1', 'Banco D1'], ['kv', 'Banco KV'], ['sync', 'Sincronização']];
export const node = (id: string, kind: LiveNode['kind'], label: string, more: Partial<LiveNode> = {}): LiveNode => ({ id, kind, label, state: 'available', detail: null, ok: 0, fail: 0, p95_ms: null, used: null, limit: null, running: 0, last_at: null, tokens: 0, ...more });
export const nodes = (now: number): LiveNode[] => [node('nexus', 'core', 'NEXUS'), node('user', 'user', 'Aplicativos'), ...SERVICES.map(([id, l]) => node(id, 'service', l, { ok: 120, p95_ms: 40, last_at: now - 9000 })),
  ...PROVIDERS.map((l) => node('p-' + l.toLowerCase().replace(/ /g, '-'), 'provider', l, l === 'Gemini' ? { ok: 312, fail: 4, p95_ms: 1840, used: 1210, limit: 1500, last_at: now - 5000, tokens: 184_220, detail: 'Respondendo normalmente.' } : l === 'Groq' ? { state: 'limit', used: 1000, limit: 1000, ok: 1000, p95_ms: 610 } : l === 'Mistral' ? { state: 'unavailable', detail: 'Parado até 14h20 depois de 5 falhas seguidas.', fail: 5 } : ['Claude', 'OpenAI', 'Grok', 'DeepSeek'].includes(l) ? { state: 'disconnected', detail: 'Falta a chave.' } : l === 'Qwen' ? { state: 'waiting' } : {}))];
export function trace(seq: number, at: number, way: string[], state: RunState = 'done', ms = 700): Trace {
  const hops: Hop[] = way.map((n, i) => { const last = i === way.length - 1; return { node: n, at: i * ms, ms: last && state === 'running' ? null : ms, state: last ? state : 'done' }; });
  return { seq, id: (0x3a7f1 * seq + 0x51c3).toString(36).slice(-5), at, ended: state === 'running' ? null : at + way.length * ms, platform: seq % 3 ? 'Android' : 'Web', route: null, state, hops };
}
export const WAYS = [['user', 'nexus', 'cache', 'knowledge', 'p-gemini', 'verify'], ['user', 'nexus', 'cache'], ['user', 'nexus', 'cache', 'research', 'p-cerebras', 'verify', 'd1'], ['user', 'nexus', 'knowledge', 'p-qwen']];
export function view(now: number, traces: Trace[], seq: number, more: Partial<LiveView> = {}): LiveView {
  const running = traces.filter((t) => t.state === 'running'), list = nodes(now).map((n) => { const r = running.filter((t) => t.hops.at(-1)?.node === n.id).length; return r ? { ...n, running: r, state: 'processing' as const } : n; });
  return { now, nodes: list, traces, seq, totals: { accounts: 42, devices: 51, active_accounts_5m: running.length, running: running.length, asks_today: 318, saved_calls: 97, tokens_today: 184_220, tokens_saved_estimate: 61_400, p50_ms: 1240, p95_ms: 4870, p99_ms: null, errors_today: 4 }, alerts: [{ node: 'p-groq', label: 'Groq', used: 1000, limit: 1000, level: 'critical' }, { node: 'p-gemini', label: 'Gemini', used: 1210, limit: 1500, level: 'warn' }], ...more };
}
