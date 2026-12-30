import { db, now, type Env, type Statement } from './env.ts';
import { forget } from './knowledge.ts';
import { ApiError } from './http.ts';
import { audit, take } from './limits.ts';
import { note, shareable } from './privacy.ts';
/** Revisão: uma contestação nunca promove nem apaga conhecimento sozinha. A resposta sai do cache, passa a aparecer como contestada e espera uma pessoa. */
export interface Dispute { open: boolean; /** Trechos que não servem para esta pergunta: descartados na revisão ou contestados por esta conta. */ mine: number[]; fixed: string | null }
export const disputeOf = (e: Env, key: string, account: string): Statement => db.st(e, `SELECT status,excluded,fixed,sources,(SELECT json_group_array(k.knowledge_id) FROM json_each(reviews.sources) j JOIN knowledge_reports k ON k.knowledge_id=j.value AND k.account_id=?2) mine FROM reviews WHERE key=?1`, key, account);
export function readDispute(r: { status: string; excluded: string; sources: string; fixed: string | null; mine: string } | undefined): Dispute {
  // Sem fontes, a contestação veio só da palavra do aplicativo: entra na fila, mas não marca a resposta para as outras pessoas.
  return r ? { open: r.status === 'open' && r.sources !== '[]' && r.fixed === null, mine: [...JSON.parse(r.excluded), ...(r.status === 'open' ? JSON.parse(r.mine) : [])], fixed: r.fixed } : { open: false, mine: [], fixed: null };
}
export interface Contested { key: string; answerId: string; question?: string | null; answer?: string | null; sources: number[]; verdict: string; comment?: string | null; /** A mesma conta já tinha apontado esta resposta: atualiza, não soma. */ again?: boolean }
/** Pergunta e resposta só entram na fila se não tiverem dado pessoal. Nunca guarda de quem veio. */
export async function contest(e: Env, account: string, c: Contested): Promise<boolean> {
  if (!(await take(e, 'review:' + account, 20))) return false;
  const safe = (t: string | null | undefined, max: number): string | null => (t && shareable(t) ? t.slice(0, max) : null);
  await db.run(e, `INSERT INTO reviews(key,answer_id,question,answer,sources,verdict,comment,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)
    ON CONFLICT(key) DO UPDATE SET answer_id=?2,question=COALESCE(?3,question),answer=COALESCE(?4,answer),sources=CASE WHEN ?5='[]' AND status='open' THEN sources ELSE ?5 END,verdict=?6,comment=COALESCE(?7,comment),reports=reports+?9,status=CASE status WHEN 'right' THEN 'right' ELSE 'open' END`,
  c.key, c.answerId, safe(c.question, 500), safe(c.answer, 4000), JSON.stringify(c.sources), c.verdict, note(c.comment), now(), c.again ? 0 : 1);
  return true;
}
export async function listReviews(e: Env) {
  const items = await db.all(e, `SELECT key,question,answer,verdict,comment,reports,created_at,(SELECT json_group_array(json_object('id',k.id,'title',k.title,'url',k.url)) FROM json_each(reviews.sources) j JOIN knowledge k ON k.id=j.value) sources FROM reviews WHERE status='open' ORDER BY reports DESC,created_at LIMIT 50`);
  return { items: items.map((r) => ({ ...r, sources: JSON.parse(r.sources) })), open: (await db.one<{ n: number }>(e, "SELECT COUNT(*) n FROM reviews WHERE status='open'"))!.n };
}
/** right: a resposta estava certa. wrong: aquelas fontes não servem para esta pergunta. fix: o administrador escreve a resposta. */
export async function resolveReview(e: Env, key: string, b: { action: 'right' | 'wrong' | 'fix'; text?: string }): Promise<{ ok: true; status: string }> {
  const text = b.text?.trim(); if (b.action === 'fix' && !text) throw new ApiError('invalid_request', 'Informe a resposta certa.');
  const status = b.action === 'fix' ? 'fixed' : b.action;
  const done = await db.all<{ sources: string }>(e, `UPDATE reviews SET status=?2,closed_at=?3,fixed=CASE ?2 WHEN 'fixed' THEN ?4 WHEN 'wrong' THEN NULL ELSE fixed END,
    excluded=CASE ?2 WHEN 'wrong' THEN (SELECT json_group_array(DISTINCT value) FROM (SELECT value FROM json_each(reviews.excluded) UNION SELECT value FROM json_each(reviews.sources))) ELSE excluded END WHERE key=?1 RETURNING sources`, key, status, now(), text ?? null);
  if (!done.length) throw new ApiError('not_found');
  if (status === 'right') await db.run(e, 'DELETE FROM knowledge_reports WHERE knowledge_id IN (SELECT value FROM json_each(?))', done[0]!.sources);
  await db.run(e, 'DELETE FROM answers WHERE key=?', key); await forget(e, [key]); await audit(e, 'administrador', 'revisão: ' + status, key.slice(0, 12)); return { ok: true, status };
}
