import { detectLanguage } from '@nexus/core';
import { questionKey } from './ask.ts';
import { db, now, type Env } from './env.ts';
import { forget, invalidate } from './knowledge.ts';
import { audit, count, incident } from './limits.ts';
import { note, shareable } from './privacy.ts';
import { contest } from './review.ts';
import type { Principal } from './auth.ts';
/** Quantas contas diferentes precisam apontar erro para um fato sair de uso até alguém conferir. */
export const REPORTS_TO_QUARANTINE = 3;
/** Quality Agent: uma reclamação tira a resposta do cache e a manda para revisão; só várias contas isolam o fato, para uma pessoa não derrubar conhecimento. */
export async function feedback(e: Env, who: Principal, b: { answer_id: string; verdict: string; comment?: string; question?: string; text?: string }): Promise<{ accepted: true; effect: string }> {
  const before = (await db.one<{ verdict: string }>(e, 'SELECT verdict FROM feedback WHERE answer_id=? AND account_id=?', b.answer_id, who.accountId))?.verdict, against = (v?: string): boolean => !!v && !['good', 'unhelpful'].includes(v);
  await db.run(e, 'INSERT INTO feedback(answer_id,account_id,verdict,comment,at) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(answer_id,account_id) DO UPDATE SET verdict=?3,comment=?4,at=?5', b.answer_id, who.accountId, b.verdict, note(b.comment), now());
  if (before !== b.verdict) await count(e, [b.verdict === 'good' ? 'feedback.good' : against(b.verdict) ? 'feedback.bad' : 'feedback.unhelpful']);
  if (!against(b.verdict)) {
    // Mudou de ideia: a denúncia desta conta sai, a não ser que outra resposta com o mesmo trecho ainda a sustente. A revisão aberta continua com o administrador.
    if (against(before)) await db.run(e, `DELETE FROM knowledge_reports WHERE account_id=?1 AND knowledge_id IN (SELECT knowledge_id FROM answer_refs WHERE answer_id=?2) AND knowledge_id NOT IN (SELECT r.knowledge_id FROM answer_refs r JOIN feedback f ON f.answer_id=r.answer_id AND f.account_id=?1 WHERE f.verdict NOT IN ('good','unhelpful'))`, who.accountId, b.answer_id);
    return { accepted: true, effect: 'registrado' };
  }
  const refs = (await db.all<{ knowledge_id: number }>(e, 'SELECT knowledge_id FROM answer_refs WHERE answer_id=?', b.answer_id)).map((r) => r.knowledge_id);
  const kept = await db.one<{ key: string; question: string | null; response: string }>(e, 'DELETE FROM answers WHERE id=? RETURNING key,question,response', b.answer_id); if (kept) await forget(e, [kept.key]);
  // O mesmo texto pode estar servindo a perguntas equivalentes: sai de todas.
  if (kept && refs.length) await forget(e, (await db.all<{ key: string }>(e, `DELETE FROM answers WHERE id IN (SELECT answer_id FROM answer_refs WHERE knowledge_id IN (SELECT value FROM json_each(?1))) AND json_extract(response,'$.text')=json_extract(?2,'$.text') RETURNING key`, JSON.stringify(refs), kept.response)).map((x) => x.key));
  // Resposta sem fonte não fica guardada: ela só vai para a revisão se o aplicativo mandar a pergunta junto, e sem dado pessoal.
  const said = b.question && shareable(b.question) ? await questionKey(b.question, detectLanguage(b.question)) : null, key = kept?.key ?? said;
  // A pergunta do aplicativo só vale se for a da resposta guardada: trocada, a correção do administrador cairia em outro assunto.
  const asked = kept && said !== kept.key ? kept.question : b.question;
  const queued = key !== null && await contest(e, who.accountId, { key, answerId: b.answer_id, question: asked, answer: kept ? (JSON.parse(kept.response) as { text: string }).text : b.text, sources: refs, verdict: b.verdict, comment: b.comment, again: against(before) });
  if (!refs.length) return { accepted: true, effect: queued ? 'enviada para revisão' : 'registrado' };
  await db.run(e, 'INSERT OR IGNORE INTO knowledge_reports(knowledge_id,account_id,at) SELECT value,?2,?3 FROM json_each(?1)', JSON.stringify(refs), who.accountId, now());
  const out = await db.all<{ id: number; title: string }>(e, `UPDATE knowledge SET status='quarantine',reason='apontado como errado por várias contas' WHERE status='active' AND source<>'Proprietário' AND id IN (SELECT knowledge_id FROM knowledge_reports WHERE knowledge_id IN (SELECT value FROM json_each(?1)) GROUP BY knowledge_id HAVING COUNT(*)>=?2) RETURNING id,title`, JSON.stringify(refs), REPORTS_TO_QUARANTINE);
  for (const k of out) { await invalidate(e, k.id); await audit(e, 'qualidade', 'quarentena', String(k.id), k.title); await incident(e, 'qualidade', `"${k.title}" isolado por avaliações`); }
  return { accepted: true, effect: out.length ? 'isolado para conferência' : 'enviada para revisão' };
}
