import { db, now, takeWritten, today, type Env, type Statement } from './env.ts';
import { ApiError } from './http.ts';
import { isPaidSwitch } from './registry.ts';

/** Budget Agent: reserva antes de gastar. A soma e o teto são conferidos na mesma instrução, então pedidos simultâneos não passam do limite. */
export async function take(e: Env, bucket: string, limit: number, amount = 1, windowSec = 86_400): Promise<boolean> {
  return amount <= limit && (await takeStatement(e, bucket, limit, amount, windowSec).all()).results.length > 0;
}
/** A mesma reserva, para ir num lote. Só com {@code amount} dentro do limite. */
export function takeStatement(e: Env, bucket: string, limit: number, amount = 1, windowSec = 86_400): Statement {
  const win = Math.floor(now() / windowSec);
  return db.st(e, `INSERT INTO quota(bucket,win,used,expires_at) VALUES(?1,?2,?3,?4) ON CONFLICT(bucket,win) DO UPDATE SET used=used+?3 WHERE used+?3<=?5 RETURNING used`, bucket, win, amount, (win + 2) * windowSec, limit);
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
/** {@code sums}: quantidades que somam mais de um por vez, como tokens. */
export async function count(e: Env, names: string[], sums: Record<string, number> = {}): Promise<void> {
  const all: Record<string, number> = { ...sums, 'd1.written': takeWritten() }; for (const n of names) all[n] = (all[n] ?? 0) + 1; const rows = Object.entries(all).filter(([, n]) => n > 0); if (!rows.length) return;
  await db.run(e, "INSERT INTO metrics(day,name,value) SELECT ?1,json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?2) WHERE true ON CONFLICT(day,name) DO UPDATE SET value=value+excluded.value", today(), JSON.stringify(rows));
}
export const incident = (e: Env, kind: string, detail: string): Promise<number> => db.run(e, 'INSERT INTO incidents(at,kind,detail) VALUES(?,?,?)', now(), kind, detail.slice(0, 500));
export const audit = (e: Env, actor: string, action: string, target: string, detail = ''): Promise<number> => db.run(e, 'INSERT INTO audit(at,actor,action,target,detail) VALUES(?,?,?,?,?)', now(), actor, action, target, detail.slice(0, 1000));
