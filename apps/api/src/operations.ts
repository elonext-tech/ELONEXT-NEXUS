import { COMMANDS, scan } from '@nexus/core';
import { randomId } from './crypto.ts';
import { db, now, type Env, type Param } from './env.ts';
import { ApiError } from './http.ts';
import { take } from './limits.ts';
import type { Principal } from './auth.ts';
interface Row { id: string; title: string; command: string; origin: string; target: string | null; state: string; code: string | null; progress: number | null; result: string | null; executor: string | null; lease: string | null; lease_until: number; attempts: number; rev: number; created_at: number; updated_at: number }
/** Sem notícia por dois minutos, o executor é dado como perdido. Esperando a pessoa autorizar, são dez. */
const LEASE = 120, WAIT = 600, WAITING_DAY = 86_400, TRIES = 5, PAGE = 100, OVER = ['done', 'failed', 'canceled', 'expired'], NAMES: Record<string, string> = { done: 'concluída', failed: 'encerrada com erro', canceled: 'cancelada', expired: 'vencida' };
/** A credencial do executor só aparece para ele, na hora em que pega a operação. */
export const view = ({ lease: _, lease_until: __, command, ...r }: Row) => ({ ...Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== null && k !== 'account_id')), command: JSON.parse(command) }) as Record<string, unknown>;
const find = (e: Env, who: Principal, id: string) => db.one<Row>(e, 'SELECT * FROM operations WHERE account_id=? AND id=?', who.accountId, id);
/** Toda mudança sobe a revisão da conta na mesma transação: o outro aparelho só pede o que veio depois da última que viu. */
async function write(e: Env, account: string, sql: string, ...p: Param[]): Promise<Row[]> { return (await e.DB.batch<any>([db.st(e, 'UPDATE accounts SET rev=rev+1 WHERE id=?', account), db.st(e, sql, account, ...p)]))[1]!.results as Row[]; }
const REV = '(SELECT rev FROM accounts WHERE id=?1)';

/** Executor sumido vira pausa, nunca nova execução: a ação pode ter acontecido antes de ele sumir, e repetir uma mensagem é pior que perguntar. */
async function settle(e: Env, account: string): Promise<void> {
  const t = now(); if (!(await db.one(e, "SELECT 1 FROM operations WHERE account_id=?1 AND (state IN ('running','waiting') AND lease_until<?2 OR state='queued' AND updated_at<?3) LIMIT 1", account, t, t - WAITING_DAY))) return;
  await write(e, account, `UPDATE operations SET code=CASE state WHEN 'queued' THEN 'expired' ELSE 'lost' END,state=CASE state WHEN 'queued' THEN 'expired' ELSE 'paused' END,rev=${REV},updated_at=?2 WHERE account_id=?1 AND (state IN ('running','waiting') AND lease_until<?2 OR state='queued' AND updated_at<?3)`, t, t - WAITING_DAY);
}
export async function listOperations(e: Env, who: Principal, since: number) {
  if (!Number.isSafeInteger(since) || since < 0) throw new ApiError('invalid_request', 'since inválido.'); await settle(e, who.accountId);
  const rows = await db.all<Row>(e, 'SELECT * FROM operations WHERE account_id=? AND rev>? ORDER BY rev,id LIMIT ?', who.accountId, since, PAGE + 1);
  // A mesma revisão pode marcar várias; cortar no meio dela faria o aparelho perder o resto.
  let more = rows.length > PAGE; if (more) { const cut = rows.at(-1)!.rev; const whole = rows.filter((r) => r.rev < cut); if (whole.length) rows.splice(0, rows.length, ...whole); else { more = false; rows.splice(0, rows.length, ...await db.all<Row>(e, 'SELECT * FROM operations WHERE account_id=? AND rev=?', who.accountId, cut)); more = !!(await db.one(e, 'SELECT 1 FROM operations WHERE account_id=? AND rev>?', who.accountId, cut)); } }
  return { rev: rows.at(-1)?.rev ?? since, more, items: rows.map(view) };
}
export async function createOperation(e: Env, who: Principal, b: { id: string; title: string; command: { name: string; args: Record<string, unknown> }; target?: string }) {
  if (!who.settings.sync_operations) throw new ApiError('forbidden', 'Ligue "Operações entre aparelhos" nos Ajustes.');
  const command = JSON.stringify({ name: b.command.name, args: b.command.args }); if (!(COMMANDS as readonly string[]).includes(b.command.name) || command.length > 4000 || Object.values(b.command.args).some((v) => !['string', 'number', 'boolean'].includes(typeof v))) throw new ApiError('invalid_request', 'Este comando não existe.');
  if (scan(b.title + '\n' + Object.values(b.command.args).join('\n')).kinds.some((k) => k === 'secret' || k === 'card')) throw new ApiError('invalid_request', 'Senha ou cartão não é enviado a outro aparelho.');
  if (b.target && !(await db.one(e, 'SELECT 1 FROM devices WHERE id=? AND account_id=?', b.target, who.accountId))) throw new ApiError('invalid_request', 'Este aparelho não é da sua conta.');
  const same = (r: Row) => { if (r.command !== command) throw new ApiError('conflict', 'Este id já foi usado em outro pedido.'); return view(r); }, old = await find(e, who, b.id); if (old) return same(old);
  if (!(await take(e, 'op:' + who.accountId, 300))) throw new ApiError('rate_limited', '', 3600);
  const made = await write(e, who.accountId, `INSERT INTO operations(account_id,id,title,command,origin,target,state,rev,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,'queued',${REV},?7,?7) ON CONFLICT DO NOTHING RETURNING *`, b.id, b.title, command, who.deviceId, b.target ?? null, now());
  return made[0] ? view(made[0]) : same((await find(e, who, b.id))!);
}
export async function changeOperation(e: Env, who: Principal, id: string, b: { state: string; lease?: string; code?: string; progress?: number; result?: string }) {
  await settle(e, who.accountId); const op = await find(e, who, id); if (!op) throw new ApiError('not_found'); const t = now(), over = OVER.includes(op.state);
  if (b.state === 'claim') {
    const lease = randomId('ls_'), r = await write(e, who.accountId, `UPDATE operations SET state='running',code=NULL,progress=NULL,result=NULL,executor=?3,lease=?4,lease_until=?5,attempts=attempts+1,rev=${REV},updated_at=?6 WHERE account_id=?1 AND id=?2 AND state='queued' AND (target IS NULL OR target=?3) RETURNING *`, id, who.deviceId, lease, t + LEASE, t);
    if (!r[0]) throw new ApiError('conflict', op.target && op.target !== who.deviceId ? 'Este pedido é para outro aparelho.' : 'Outro aparelho já está com esta operação.'); return { ...view(r[0]), lease, lease_until: r[0].lease_until };
  }
  if (b.state === 'canceled') {
    if (over) return view(op); const r = await write(e, who.accountId, `UPDATE operations SET state='canceled',lease=NULL,rev=${REV},updated_at=?3 WHERE account_id=?1 AND id=?2 AND state NOT IN ('done','failed','canceled','expired') RETURNING *`, id, t); return view(r[0] ?? (await find(e, who, id))!);
  }
  if (b.state === 'queued') {   // a pessoa mandou tentar de novo; a credencial antiga deixa de valer
    if (op.state === 'queued') return view(op); if (op.attempts >= TRIES) throw new ApiError('conflict', 'Esta operação já foi tentada cinco vezes.');
    const r = await write(e, who.accountId, `UPDATE operations SET state='queued',code=NULL,progress=NULL,result=NULL,executor=NULL,lease=NULL,rev=${REV},updated_at=?3 WHERE account_id=?1 AND id=?2 AND state IN ('paused','failed','canceled','expired') RETURNING *`, id, t); if (!r[0]) throw new ApiError('conflict', op.state === 'done' ? 'Esta operação já foi concluída.' : 'Esta operação ainda está em andamento.'); return view(r[0]);
  }
  if (over) throw new ApiError('conflict', `A operação já foi ${NAMES[op.state]}.`);
  if (b.result && scan(b.result).kinds.some((k) => k === 'secret' || k === 'card')) throw new ApiError('invalid_request', 'O resultado tem senha ou cartão.');
  const r = await write(e, who.accountId, `UPDATE operations SET state=?4,code=?5,progress=COALESCE(?6,progress),result=COALESCE(?7,result),lease_until=?8,rev=${REV},updated_at=?9 WHERE account_id=?1 AND id=?2 AND lease=?3 AND executor=?10 AND state IN ('running','waiting','paused') RETURNING *`, id, b.lease ?? '', b.state, b.code ?? null, b.progress ?? null, b.result ?? null, t + (b.state === 'waiting' ? WAIT : LEASE), t, who.deviceId);
  if (!r[0]) throw new ApiError('conflict', 'Este aparelho não está executando esta operação.'); return view(r[0]);
}
