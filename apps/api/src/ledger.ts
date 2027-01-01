import { db, type Env, type Statement } from './env.ts';
import { ApiError } from './http.ts';
import { limitOf, sumInto } from './limits.ts';
/** O que cada pedido grava, em poucas idas ao banco: uma para entrar, uma para guardar o que aprendeu, e as medidas depois da resposta, junto com as de quem terminou na mesma hora. */

// ---- entrada: limites e repetição, na mesma transação
export interface Repeat { key: string; hash: string; /** Já pronta quando a resposta é só cálculo; nula enquanto o pedido está em andamento. */ response: string | null }
/** Chaves gravadas pela versão anterior da central, até um dia depois da troca de tabela. Vazia a tabela antiga, isto pode sair. */
export const OLD_REPLAY = 'SELECT body_hash,response FROM idempotency WHERE key=?1 AND expires_at>=?2';
/** O dia e o minuto da conta cabem numa linha só: perguntas do dia, minuto da última e quantas nele. Duas linhas custavam três gravações a mais por pedido. */
const DAY = 100_000_000, MINUTE = 10_000;
const STATE = '(SELECT COALESCE((SELECT used FROM quota WHERE bucket=?1 AND win=?2),0) a,COALESCE((SELECT used FROM quota WHERE bucket=\'global\' AND win=?2),0) g)', COUNT = `CASE WHEN a/${MINUTE}%${MINUTE}<?3 THEN 0 ELSE a%${MINUTE} END`;
const FREE = `a/${DAY}<?5 AND g<?6 AND ${COUNT}<?4`;
/**
 * Tudo ou nada: ou o pedido cabe no minuto, no dia e no total de todos, ou nada é cobrado. A conferência e a soma são a mesma instrução.
 * Devolve a resposta de antes quando a chave se repete.
 */
export async function admit(e: Env, f: Record<string, string>, account: string, r?: Repeat): Promise<{ body_hash: string; response: string | null } | null> {
  const t = Math.floor(Date.now() / 1000), win = Math.floor(t / 86_400), minute = Math.floor(t % 86_400 / 60), bucket = 'ask:' + account, perMinute = Math.min(MINUTE - 1, limitOf(f, 'ask_per_minute')), perDay = limitOf(f, 'ask_per_day'), all = [bucket, win, minute, perMinute, perDay, limitOf(f, 'global_per_day')] as const;
  const res = await e.DB.batch<any>([
    db.st(e, `SELECT a/${DAY} day,${COUNT} minute FROM ${STATE}`, bucket, win, minute),
    ...(r ? [db.st(e, `INSERT INTO replays(key,body_hash,response,expires_at) SELECT ?7,?8,?9,?10 FROM ${STATE} WHERE ${FREE} AND NOT EXISTS(SELECT 1 FROM idempotency WHERE key=?7 AND expires_at>=?11) ON CONFLICT(key) DO UPDATE SET body_hash=?8,response=?9,expires_at=?10 WHERE expires_at<?11 RETURNING key`, ...all, r.key, r.hash, r.response, t + 86_400, t)] : []),
    db.st(e, `INSERT INTO quota(bucket,win,used,expires_at) SELECT ?1,?2,(a/${DAY}+1)*${DAY}+max(?3,a/${MINUTE}%${MINUTE})*${MINUTE}+${COUNT}+1,?7 FROM ${STATE} WHERE ${FREE} UNION ALL SELECT 'global',?2,g+1,?7 FROM ${STATE} WHERE ${FREE}
      ON CONFLICT(bucket,win) DO UPDATE SET used=excluded.used RETURNING bucket`, ...all, (win + 2) * 86_400),
    ...(r ? [db.st(e, OLD_REPLAY + ' UNION ALL SELECT body_hash,response FROM replays WHERE key=?1', r.key, t)] : []),
  ]);
  if (!res[r ? 2 : 1]!.results.length) { const s = res[0]!.results[0] as { minute: number }; throw s.minute >= perMinute ? new ApiError('rate_limited', '', 60 - (t % 60)) : new ApiError('quota_exhausted', '', 86_400 - (t % 86_400)); }
  return r && !res[1]!.results.length ? res[3]!.results[0] ?? null : null;
}

// ---- saída: o que a resposta deixa guardado
export interface Tail { st: Statement[]; /** Soltar a vez de quem espera: vale mesmo se o resto do lote falhar. */ must?: boolean; done?: (ok: boolean) => void; then?: (rows: any[][]) => Promise<unknown> }
export interface Owner { tail?: Tail[] }
/** Quem tem lista deixa para o fim, num lote só; quem não tem grava na hora. */
export async function later(e: Env, who: Owner, t: Tail): Promise<void> { if (who.tail) who.tail.push(t); else await settle(e, { tail: [t] }); }
/** Grava a lista e, junto, o que não pode faltar. Falhar em aprender não derruba a resposta; falhar em {@code required}, sim. */
export async function settle(e: Env, who: Owner, required: Statement[] = []): Promise<void> {
  const list = who.tail ?? []; if (who.tail) who.tail = []; const all = [...list.flatMap((t) => t.st), ...required]; if (!all.length) return;
  let rows: any[][]; try { rows = (await e.DB.batch<any>(all)).map((r) => r.results); } catch (x) {
    for (const t of list) t.done?.(false); if (!list.length) throw x;
    await Promise.allSettled(list.filter((t) => t.must).map((t) => e.DB.batch(t.st))); if (required.length) await e.DB.batch(required); return;
  }
  let at = 0; for (const t of list) { const mine = rows.slice(at, at += t.st.length); t.done?.(true); await t.then?.(mine).catch(() => {}); }
}

// ---- medidas: depois da resposta, em grupo
type Finished = Record<string, string | number | null>;
interface Pending { /** Reservado e não gasto, a devolver à cota do dia em que foi reservado. */ back: Map<string, number>; sums: Map<string, number>; traces: Finished[]; /** Desde quando alguém está gravando. */ busy: number }
const waiting = new WeakMap<Env['DB'], Pending>();
const of = (e: Env): Pending => { let p = waiting.get(e.DB); if (!p) waiting.set(e.DB, p = { back: new Map(), sums: new Map(), traces: [], busy: 0 }); return p; };
/** Anota sem ir ao banco. {@code flush} leva. */
export function note(e: Env, names: string[], sums: Record<string, number> = {}): void { const m = of(e).sums; for (const [k, n] of [...names.map((x) => [x, 1] as const), ...Object.entries(sums)]) if (n > 0) m.set(k, (m.get(k) ?? 0) + n); }
/** Devolve à cota o que foi reservado e comprovadamente não gasto, na mesma gravação das medidas. */
export const refund = (e: Env, win: number, list: Array<[bucket: string, amount: number]>): void => { const m = of(e).back; for (const [b, n] of list) if (n >= 1) m.set(`${win}|${b}`, (m.get(`${win}|${b}`) ?? 0) + Math.floor(n)); };
export const trail = (e: Env, t: Finished): void => { of(e).traces.push(t); };
/** Um grava por vez nesta instância. Quem termina enquanto isso deixa o seu na lista, e o mesmo laço leva: cem pedidos juntos somam poucas idas. */
export async function flush(e: Env): Promise<void> {
  const p = of(e), start = Date.now(); if (p.busy > start - 10_000) return;   // parado há mais tempo: o pedido que gravava foi encerrado, e este assume
  try {
    while ((p.sums.size || p.traces.length || p.back.size) && Date.now() < start + 20_000) {
      p.busy = Date.now(); const { sums, traces, back } = p; p.sums = new Map(); p.traces = []; p.back = new Map(); const totals = sumInto(e, sums);
      try {
        await e.DB.batch([
          ...(totals ? [totals] : []),
          ...[...back].map(([k, n]) => db.st(e, 'UPDATE quota SET used=max(0,used-?) WHERE win=? AND bucket=?', n, Number(k.slice(0, k.indexOf('|'))), k.slice(k.indexOf('|') + 1))),
          ...(traces.length ? [db.st(e, `INSERT INTO traces(seq,${FIELDS.join(',')}) SELECT (SELECT COALESCE(MAX(seq),0) FROM traces)+key+1,${FIELDS.map((k) => `json_extract(value,'$.${k}')`).join(',')} FROM json_each(?)`, JSON.stringify(traces))] : []),
        ]);
      } catch { note(e, [], Object.fromEntries(sums)); for (const [k, n] of back) p.back.set(k, (p.back.get(k) ?? 0) + n); break; }   // os totais ficam para a próxima; o trajeto se perde, como antes
    }
  } finally { p.busy = 0; }
}
const FIELDS = ['id', 'at', 'ended', 'platform', 'route', 'state', 'hops', 'who'];
