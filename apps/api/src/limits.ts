import { db, now, takeRows, today, type Env, type Statement } from './env.ts';
import { ApiError } from './http.ts';
import { isPaidSwitch } from './registry.ts';

/** Budget Agent: reserva antes de gastar. A soma e o teto são conferidos na mesma instrução, então pedidos simultâneos não passam do limite. */
export async function take(e: Env, bucket: string, limit: number, amount = 1, windowSec = 86_400): Promise<boolean> {
  if (amount > limit) return false;
  const win = Math.floor(now() / windowSec);
  return (await db.all(e, `INSERT INTO quota(bucket,win,used,expires_at) VALUES(?1,?2,?3,?4) ON CONFLICT(bucket,win) DO UPDATE SET used=used+?3 WHERE used+?3<=?5 RETURNING used`, bucket, win, amount, (win + 2) * windowSec, limit)).length > 0;
}
/** Várias reservas numa ida só ao banco. Cada uma só vale se a anterior passou; devolve quantas passaram, na ordem. */
export async function takeAll(e: Env, list: Array<[bucket: string, limit: number, amount: number]>, first?: Statement): Promise<number> {
  const day = today(), stop = list.findIndex(([, limit, amount]) => amount > limit), ask = stop < 0 ? list : list.slice(0, stop);
  const st = ask.map(([bucket, limit, amount], i) => db.st(e, `INSERT INTO quota(bucket,win,used,expires_at) SELECT ?1,?2,?3,?4 WHERE ${i || first ? 'changes()>0' : 'true'} ON CONFLICT(bucket,win) DO UPDATE SET used=used+?3 WHERE used+?3<=?5 RETURNING used`, bucket, day, amount, (day + 2) * 86_400, limit));
  if (first) st.unshift(first); if (!st.length) return 0; const r = await e.DB.batch(st); let n = 0; while (n < r.length && r[n]!.results.length) n++; return n;
}
/** Uma pergunta: limite por minuto e por dia da conta, numa linha só, e o total de todas as contas, na mesma transação. */
export async function takeAsk(e: Env, account: string, perMinute: number, perDay: number, all: number): Promise<'ok' | 'minute' | 'day'> {
  const m = Math.floor(now() / 60), d = today(); if (perMinute < 1) return 'minute'; if (perDay < 1) return 'day';
  const mine = db.st(e, `INSERT INTO asks(account_id,minute,minute_used,day,day_used) VALUES(?1,?2,1,?3,1) ON CONFLICT(account_id) DO UPDATE SET minute=?2,minute_used=CASE WHEN minute=?2 THEN minute_used+1 ELSE 1 END,day=?3,day_used=CASE WHEN day=?3 THEN day_used+1 ELSE 1 END
    WHERE (minute<>?2 OR minute_used<?4) AND (day<>?3 OR day_used<?5) RETURNING day_used`, account, m, d, perMinute, perDay);
  const passed = await takeAll(e, [['global', all, 1]], mine); if (passed === 2) return 'ok'; if (passed === 1) return 'day';
  const x = await db.one<{ minute: number; minute_used: number }>(e, 'SELECT minute,minute_used FROM asks WHERE account_id=?', account); return x && x.minute === m && x.minute_used >= perMinute ? 'minute' : 'day';
}
/** Freio de rajada na memória desta instância, antes de tocar no banco. É aproximado, porque cada instância conta a sua; os tetos exatos são os de take(). */
let minute = 0; const seen = new Map<string, number>();
export function burst(key: string, limit: number): boolean {
  const m = Math.floor(now() / 60); if (m !== minute || seen.size > 20_000) { minute = m; seen.clear(); }
  const n = (seen.get(key) ?? 0) + 1; seen.set(key, n); return n <= limit;
}
export const used = async (e: Env, bucket: string): Promise<number> => (await db.one<{ used: number }>(e, 'SELECT used FROM quota WHERE bucket=? AND win=?', bucket, today()))?.used ?? 0;

export const DEFAULT_FLAGS: Record<string, string> = {
  'ask.enabled': 'on', 'research.enabled': 'on', 'models.enabled': 'on', 'vectors.enabled': 'on', registration: 'invite', 'registration.google': 'owner',
  'limits.ask_per_minute': '20', 'limits.ask_per_day': '300',
  // Medido em scripts/carga.ts: até 19 linhas gravadas no D1 por pergunta, e o plano gratuito dá 100 mil por dia.
  'limits.accounts_per_day': '50', 'limits.global_per_day': '4500', 'limits.research_per_day': '3000', 'limits.neurons_per_day': '8000',
  // Voz: tetos próprios em neurônios (4 por comando de cinco segundos), dentro da mesma cota da conta.
  'voice.enabled': 'on', 'limits.voice_neurons_per_day': '2500', 'limits.voice_neurons_per_account': '240', 'limits.voice_per_minute': '10',
};
const FLAG_KEYS = /^(?:ask|research|models|vectors)\.enabled$|^registration(?:\.google)?$|^appcheck\.(?:android|web)$|^homologation\.public$|^limits\.[a-z_]+$|^provider\.[a-z]+\.(?:enabled|daily_requests|model)$|^feature\.(?:android|web|windows|linux|macos)\.[a-z_]+$/;
let cache: { at: number; for: Env; v: Record<string, string> } | undefined;
/** {@code fresh}: o painel lê direto do banco; com a cópia de 30 segundos, um ajuste recém-salvo parecia desfeito. */
export async function flags(e: Env, fresh = false): Promise<Record<string, string>> {
  if (!fresh && cache && cache.for === e && Date.now() - cache.at < Number(e.FLAGS_TTL_MS ?? 30_000)) return cache.v;
  const v = { ...DEFAULT_FLAGS }; for (const r of await db.all<{ key: string; value: string }>(e, "SELECT key,value FROM flags WHERE key NOT LIKE 'publisher.%'")) v[r.key] = r.value;
  cache = { at: Date.now(), for: e, v }; return v;
}
export async function setFlag(e: Env, key: string, value: string): Promise<void> {
  if (!FLAG_KEYS.test(key)) throw new ApiError('invalid_request', 'Ajuste desconhecido.');
  if (/\.enabled$|^appcheck\.|\.public$/.test(key) && !/^(?:on|off)$/.test(value) || /^limits\.|daily_requests$/.test(key) && !/^\d{1,7}$/.test(value) || key === 'registration' && !/^(?:invite|closed)$/.test(value) || key === 'registration.google' && !/^(?:owner|open)$/.test(value)) throw new ApiError('invalid_request', 'Valor inválido para este ajuste.');
  if (isPaidSwitch(key, value)) throw new ApiError('forbidden', 'Integração paga: bloqueada pelo princípio de custo zero. Mudar isso exige alteração revisada no código.');
  await db.run(e, 'INSERT INTO flags(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=?2', key, value); cache = undefined;
}
export const limitOf = (f: Record<string, string>, key: string): number => Number(f['limits.' + key] ?? 0);

/** Latência em faixas fixas: um contador por faixa basta para p50, p95 e p99 sem guardar cada pedido. */
export const BUCKETS = [25, 50, 100, 200, 300, 500, 800, 1200, 2000, 3000, 5000, 8000, 15000, 30000];
export const latencyBucket = (ms: number): number => BUCKETS.find((b) => ms <= b) ?? 60_000;
export function percentile(counts: Array<{ le: number; n: number }>, p: number): number {
  const s = [...counts].sort((a, b) => a.le - b.le), total = s.reduce((a, x) => a + x.n, 0); let seen = 0;
  for (const x of s) if ((seen += x.n) >= total * p && total > 0) return x.le; return 0;
}
/**
 * Contadores: somam na memória e vão juntos ao banco por flush(), numa linha só. {@code sums}: quantidades que somam mais de um por vez, como tokens.
 * Se esta instância morrer antes, perde-se a contagem de poucos segundos, nunca um limite: os tetos são de take().
 */
let pending: Record<string, number> = {}, rows: Statement[] = [], waiting = 0;
export async function count(_e: Env, names: string[], sums: Record<string, number> = {}): Promise<void> {
  for (const [k, n] of Object.entries(sums)) if (n > 0) pending[k] = (pending[k] ?? 0) + n; for (const n of names) pending[n] = (pending[n] ?? 0) + 1;
}
/** Uma gravação que pode esperar e ir na mesma ida dos contadores. */
export const later = (s: Statement): void => { rows.push(s); };
/** Leva ao banco o que está somado. Quem chega enquanto outro pedido espera não grava nada: pega carona. {@code soon}: há alguém olhando o painel. */
export async function flush(e: Env, soon = false): Promise<void> {
  const wait = Number(e.MEASURE_MS ?? 4000); if (!rows.length && !Object.keys(pending).length || wait > 0 && !soon && Date.now() - waiting < wait + 2000) return;
  if (wait > 0) { waiting = Date.now(); await new Promise((ok) => setTimeout(ok, soon ? Math.min(wait, 250) : wait)); waiting = 0; }
  const extra = rows, all = pending; rows = []; pending = {}; if (!extra.length && !Object.keys(all).length) return;
  for (const [k, n] of Object.entries(takeRows())) if (n) all[k] = (all[k] ?? 0) + n;
  const sum = db.st(e, `INSERT INTO measures(day,body) VALUES(?1,?2) ON CONFLICT(day) DO UPDATE SET body=(SELECT json_group_object(key,n) FROM (SELECT key,SUM(value) n FROM (SELECT key,value FROM json_each(measures.body) UNION ALL SELECT key,value FROM json_each(excluded.body)) GROUP BY key))`, today(), JSON.stringify(all));
  await e.DB.batch([sum, ...extra.slice(0, 40)]); for (let at = 40; at < extra.length; at += 40) await e.DB.batch(extra.slice(at, at + 40));
}
/** Os contadores de um dia. No dia da mudança de tabela, soma as duas. */
export async function measured(e: Env, day: number): Promise<Array<{ name: string; value: number }>> {
  const m = new Map<string, number>(); for (const r of await db.all<{ name: string; value: number }>(e, 'SELECT name,value FROM metric_days WHERE day=?', day)) m.set(r.name, (m.get(r.name) ?? 0) + r.value); return [...m].map(([name, value]) => ({ name, value }));
}
export const incident = (e: Env, kind: string, detail: string): Promise<number> => db.run(e, 'INSERT INTO incidents(at,kind,detail) VALUES(?,?,?)', now(), kind, detail.slice(0, 500));
export const audit = (e: Env, actor: string, action: string, target: string, detail = ''): Promise<number> => db.run(e, 'INSERT INTO audit(at,actor,action,target,detail) VALUES(?,?,?,?,?)', now(), actor, action, target, detail.slice(0, 1000));
