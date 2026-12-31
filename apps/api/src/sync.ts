import { scan } from './privacy.ts';
import { hasKnownSecret } from './dlp.ts';
import { db, now, type Env } from './env.ts';
import { ApiError } from './http.ts';
import type { Principal } from './auth.ts';
interface Change { collection: string; id: string; base_rev: number; deleted?: boolean; data?: Record<string, unknown> }
interface Row { collection: string; id: string; data: string | null; rev: number; deleted: number; updated_at: number }
const view = (r: Row) => ({ collection: r.collection, id: r.id, rev: r.rev, deleted: !!r.deleted, ...(r.data ? { data: JSON.parse(r.data) } : {}), updated_at: r.updated_at });
/** Os apagados ficam só como aviso para os outros aparelhos; o segundo teto é deles e dos vivos juntos. */
const MAX_ITEMS = 5000, MAX_ROWS = 20_000, MAX_ITEM = 16_000;

/** Cada mudança diz sobre qual versão foi feita. Se o servidor já tem outra, nada é sobrescrito: volta como conflito para o aparelho decidir. */
export async function sync(e: Env, who: Principal, b: { since: number; limit?: number; changes?: Change[] }) {
  const rejected: Array<{ id: string; reason: string }> = [], seen = new Set<string>(), ok: Array<Record<string, unknown>> = [];
  for (const c of b.changes ?? []) {
    const data = c.deleted ? null : JSON.stringify(c.data ?? {}), secret = data && data.length <= MAX_ITEM ? (hasKnownSecret(e, data) || scan(data).kinds.some((k) => k === 'secret' || k === 'card')) : false, k = c.collection + '/' + c.id;
    const reason = seen.has(k) ? 'repetido no mesmo envio' : c.collection === 'conversation' && !who.settings.sync_conversations && !c.deleted ? 'conversas exigem autorização' : secret ? 'senha ou cartão não é sincronizado' : data && data.length > MAX_ITEM ? 'item grande demais' : '';
    if (reason) rejected.push({ id: c.id, reason }); else { seen.add(k); ok.push({ c: c.collection, i: c.id, b: c.base_rev, d: data, x: c.deleted ? 1 : 0 }); }
  }
  const conflicts: Row[] = [];
  if (ok.length) {
    const j = JSON.stringify(ok), F = (k: string) => `json_extract(j.value,'$.${k}')`;
    // Só o que faz a memória crescer esbarra no teto: editar e apagar continuam valendo com ela cheia.
    const [size, found] = [(await db.one<{ n: number; live: number }>(e, 'SELECT COUNT(*) n,COALESCE(SUM(deleted=0),0) live FROM sync_items WHERE account_id=?', who.accountId))!,
      new Map((await db.all<{ k: number; rev: number; deleted: number }>(e, `SELECT j.key k,s.rev,s.deleted FROM json_each(?2) j JOIN sync_items s ON s.account_id=?1 AND s.collection=${F('c')} AND s.id=${F('i')}`, who.accountId, j)).map((s) => [Number(s.k), s]))];
    let more = 0, grows = 0;   // o que vai virar conflito não muda nada, então não conta
    ok.forEach((x, k) => { const s = found.get(k); if (!s) more++; else if (s.rev !== x.b) return; grows += (x.x ? 0 : 1) - (s && !s.deleted ? 1 : 0); });
    if ((grows > 0 && size.live + grows > MAX_ITEMS) || (more > 0 && size.n + more > MAX_ROWS)) throw new ApiError('quota_exhausted', 'A memória sincronizada está cheia.');
    const r = await e.DB.batch<any>([   // uma transação: a revisão sobe e os itens entram juntos
      db.st(e, `SELECT s.* FROM json_each(?2) j JOIN sync_items s ON s.account_id=?1 AND s.collection=${F('c')} AND s.id=${F('i')} WHERE s.rev<>${F('b')}`, who.accountId, j),
      db.st(e, 'UPDATE accounts SET rev=rev+?2 WHERE id=?1', who.accountId, ok.length),
      db.st(e, `INSERT OR REPLACE INTO sync_items(account_id,collection,id,data,rev,deleted,updated_at) SELECT ?1,${F('c')},${F('i')},${F('d')},(SELECT rev FROM accounts WHERE id=?1)-?3+j.key+1,${F('x')},?4 FROM json_each(?2) j
        LEFT JOIN sync_items s ON s.account_id=?1 AND s.collection=${F('c')} AND s.id=${F('i')} WHERE s.rev IS NULL OR s.rev=${F('b')}`, who.accountId, j, ok.length, now()),
    ]);
    conflicts.push(...(r[0]!.results as Row[]));
  }
  const limit = b.limit ?? 200, items = await db.all<Row>(e, 'SELECT collection,id,data,rev,deleted,updated_at FROM sync_items WHERE account_id=? AND rev>? ORDER BY rev LIMIT ?', who.accountId, b.since, limit + 1), more = items.length > limit; if (more) items.pop();
  return { rev: more ? items.at(-1)!.rev : Math.max(b.since, items.at(-1)?.rev ?? 0), more, items: items.map(view), conflicts: conflicts.map(view), rejected };
}
export async function exportAccount(e: Env, who: Principal) {
  const [account, devices, items, feedback, operations] = await Promise.all([db.one(e, 'SELECT id,settings,created_at FROM accounts WHERE id=?', who.accountId), db.all(e, 'SELECT id,platform,app_version,name,created_at FROM devices WHERE account_id=?', who.accountId),
    db.all<Row>(e, 'SELECT collection,id,data,rev,deleted,updated_at FROM sync_items WHERE account_id=? ORDER BY rev', who.accountId), db.all(e, 'SELECT answer_id,verdict,comment,at FROM feedback WHERE account_id=?', who.accountId), db.all(e, 'SELECT id,title,command,state,code,result,attempts,created_at,updated_at FROM operations WHERE account_id=? ORDER BY rev', who.accountId)]);
  return { format: 'elonext-nexus-account/1', exported_at: now(), account, devices, items: items.map(view), feedback, operations };
}
/** Contadores que levam o código da conta. */
const COUNTERS = JSON.stringify(['ask:', 'voice:', 'voice-min:', 'voice-try:', 'pack:', 'dl:', 'link:', 'op:', 'report:', 'review:', 'fb:', 'sync:']);
export async function deleteAccount(e: Env, who: Principal): Promise<void> {
  await e.DB.batch(['sync_items', 'operations', 'client_reports', 'feedback', 'knowledge_reports', 'link_codes', 'devices'].map((t) => db.st(e, `DELETE FROM ${t} WHERE account_id=?`, who.accountId)).concat(db.st(e, 'DELETE FROM accounts WHERE id=?', who.accountId), db.st(e, "DELETE FROM replays WHERE key LIKE ?||'|%'", who.accountId), db.st(e, "DELETE FROM idempotency WHERE key LIKE ?||'|%'", who.accountId), db.st(e, 'DELETE FROM quota WHERE bucket IN (SELECT value||?1 FROM json_each(?2))', who.accountId, COUNTERS)));
}
