import { db, now, takeRows, today, type Env, type Statement } from './env.ts';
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
/** Várias reservas numa ida só ao banco; {@code window} em segundos, um dia se não vier. Cada uma só vale se a anterior passou; devolve quantas passaram, na ordem. */
export async function takeAll(e: Env, list: Array<[bucket: string, limit: number, amount: number, window?: number]>): Promise<number> {
  const t = now(), stop = list.findIndex(([, limit, amount]) => amount > limit), ask = stop < 0 ? list : list.slice(0, stop); if (!ask.length) return 0;
  const r = await e.DB.batch(ask.map(([bucket, limit, amount, window = 86_400], i) => db.st(e, `INSERT INTO quota(bucket,win,used,expires_at) SELECT ?1,?2,?3,?4 WHERE ${i ? 'changes()>0' : 'true'} ON CONFLICT(bucket,win) DO UPDATE SET used=used+?3 WHERE used+?3<=?5 RETURNING used`, bucket, Math.floor(t / window), amount, (Math.floor(t / window) + 2) * window, limit)));
  let n = 0; while (n < r.length && r[n]!.results.length) n++; return n;
}
/** Freio de rajada na memória desta instância, antes de tocar no banco. É aproximado, porque cada instância conta a sua; os tetos exatos são os de take(). */
let minute = 0; const seen = new Map<string, number>();
export function burst(key: string, limit: number): boolean {
  const m = Math.floor(now() / 60); if (m !== minute || seen.size > 20_000) { minute = m; seen.clear(); }
  const n = (seen.get(key) ?? 0) + 1; seen.set(key, n); return n <= limit;
}
export const used = async (e: Env, bucket: string): Promise<number> => (await db.one<{ used: number }>(e, 'SELECT used FROM quota WHERE bucket=? AND win=?', bucket, today()))?.used ?? 0;

export const DEFAULT_FLAGS: Record<string, string> = {
  'ask.enabled': 'on', 'research.enabled': 'on', 'models.enabled': 'on', 'vectors.enabled': 'on', 'news.enabled': 'on', 'weather.enabled': 'on', 'beta.enabled': 'on', registration: 'invite', 'registration.google': 'open',
  'limits.ask_per_minute': '20', 'limits.ask_per_day': '300',
  // Medido em scripts/carga.ts: até 19 linhas gravadas no D1 por pergunta, e o plano gratuito dá 100 mil por dia.
  // Chamadas a modelos por conta: a cota gratuita é uma só, e sem este teto uma pessoa gastaria a de todas.
  'limits.models_per_account': '60',
  // Só a conta proprietária, e só até HOMOLOGATION_ENDS. Nunca passa de 200; no painel, 60 ou menos desliga.
  'limits.models_homologation': '200',
  'limits.accounts_per_day': '200', 'limits.global_per_day': '4500', 'limits.research_per_day': '3000', 'limits.neurons_per_day': '8000',
  // Voz: tetos próprios em neurônios (4 por comando de cinco segundos), dentro da mesma cota da conta.
  'voice.enabled': 'on', 'limits.voice_neurons_per_day': '2500', 'limits.voice_neurons_per_account': '240', 'limits.voice_per_minute': '10',
  // Tentativas, contadas antes de ler o áudio: silêncio e recusa também custam linhas gravadas (umas oito por tentativa).
  'limits.voice_tries_per_day': '1500', 'limits.voice_tries_per_account': '150',
};
const FLAG_KEYS = /^(?:ask|research|models|vectors|voice|news|weather|beta)\.enabled$|^registration(?:\.google)?$|^appcheck\.(?:android|web)$|^limits\.[a-z_]+$|^provider\.[a-z]+\.(?:enabled|daily_requests|model)$|^feature\.(?:android|web|windows|linux|macos)\.[a-z_]+$/;
/** A personalidade guarda uma linha por revisão; a em vigor é a de número maior. */
const newest = (v: Record<string, string>, key: string, value: string): void => { const n = Number(key.slice(12)); if (n > Number(v['personality.at'] ?? 0)) { v['personality.at'] = String(n); v.personality = value; } };
export const dropFlags = (): void => { cache = undefined; };
let cache: { at: number; for: Env; v: Record<string, string> } | undefined;
/** {@code fresh}: o painel lê direto do banco; com a cópia de 30 segundos, um ajuste recém-salvo parecia desfeito. */
export async function flags(e: Env, fresh = false): Promise<Record<string, string>> {
  if (!fresh && cache && cache.for === e && Date.now() - cache.at < Number(e.FLAGS_TTL_MS ?? 30_000)) return cache.v;
  const v = { ...DEFAULT_FLAGS }; for (const r of await db.all<{ key: string; value: string }>(e, "SELECT key,value FROM flags WHERE key NOT LIKE 'publisher.%' AND key NOT LIKE 'revision.%'")) r.key.startsWith('personality.') ? newest(v, r.key, r.value) : v[r.key] = r.value; delete v['personality.at'];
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
export const BUCKETS = [25, 50, 100, 200, 300, 500, 800, 1200, 2000, 3000, 5000, 8000, 15000, 30000, 60_000, 120_000, 300_000];
/** Meia hora do dia, para as medidas que só valem agora. */
export const windowOf = (at = Date.now()): number => Math.floor(at % 86_400_000 / 1_800_000);
/** Acima da última faixa (o estouro do HdrHistogram): um teto que nenhum pedido alcança, para a demora nunca aparecer menor do que foi. */
export const OVER = 3_600_000;
export const latencyBucket = (ms: number): number => BUCKETS.find((b) => ms <= b) ?? OVER;
export function percentile(counts: Array<{ le: number; n: number }>, p: number): number {
  const s = [...counts].sort((a, b) => a.le - b.le), total = s.reduce((a, x) => a + x.n, 0); let seen = 0;
  for (const x of s) if ((seen += x.n) >= total * p && total > 0) return x.le; return 0;
}
/** Os contadores do dia ficam numa linha só, em JSON: dez contadores custam uma gravação, não dez. Leva junto o que o banco gravou e leu desde a última vez. As janelas curtas (now.*) só valem agora e na anterior: as velhas saem, para a linha não crescer sem parar. */
export function sumInto(e: Env, sums: Iterable<[string, number]>): Statement | null {
  const all = new Map<string, number>(); for (const [k, n] of [...sums, ...Object.entries(takeRows())]) if (n > 0) all.set(k, (all.get(k) ?? 0) + n); if (!all.size) return null;
  return db.st(e, `INSERT INTO measures(day,body) VALUES(?1,?2) ON CONFLICT(day) DO UPDATE SET body=(SELECT json_group_object(key,n) FROM (SELECT key,SUM(value) n FROM (SELECT key,value FROM json_each(measures.body) UNION ALL SELECT key,value FROM json_each(excluded.body)) WHERE key NOT LIKE 'now.%' OR key LIKE ?3 OR key LIKE ?4 GROUP BY key))`, today(), JSON.stringify(Object.fromEntries(all)), `%.${windowOf()}.%`, `%.${windowOf() - 1}.%`);
}
/** {@code sums}: quantidades que somam mais de um por vez, como tokens. */
export async function count(e: Env, names: string[], sums: Record<string, number> = {}): Promise<void> { await sumInto(e, [...names.map((n): [string, number] => [n, 1]), ...Object.entries(sums)])?.run(); }
/** Os contadores de um dia. No dia da mudança de tabela, soma as duas. */
export async function measured(e: Env, day: number): Promise<Array<{ name: string; value: number }>> {
  const m = new Map<string, number>(); for (const r of await db.all<{ name: string; value: number }>(e, 'SELECT name,value FROM metric_days WHERE day=?', day)) m.set(r.name, (m.get(r.name) ?? 0) + r.value); return [...m].map(([name, value]) => ({ name, value }));
}
export const incident = (e: Env, kind: string, detail: string): Promise<number> => db.run(e, 'INSERT INTO incidents(at,kind,detail) VALUES(?,?,?)', now(), kind, detail.slice(0, 500));
export const audit = (e: Env, actor: string, action: string, target: string, detail = ''): Promise<number> => db.run(e, 'INSERT INTO audit(at,actor,action,target,detail) VALUES(?,?,?,?,?)', now(), actor, action, target, detail.slice(0, 1000));
