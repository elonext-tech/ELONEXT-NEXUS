import { randomId } from './crypto.ts';
import { db, now, type Env } from './env.ts';
import { ApiError } from './http.ts';
import { take } from './limits.ts';
import { protectReport } from './dlp.ts';
import type { Principal } from './auth.ts';
/** Quanto tempo um relatório fica guardado. */
export const REPORT_DAYS = 30;
export async function saveReport(e: Env, who: Principal, b: { consent: boolean; [k: string]: unknown }): Promise<{ id: string; expires_at: number }> {
  if (!b.consent) throw new ApiError('invalid_request', 'Envie só depois de a pessoa autorizar.'); if (!(await take(e, 'report:' + who.accountId, 5))) throw new ApiError('rate_limited', 'O limite é de cinco relatórios por dia.', 3600);
  const { consent: _, ...body } = b, id = randomId('rp_', 6), at = now(); await db.run(e, 'INSERT INTO client_reports(id,account_id,platform,body,at) VALUES(?,?,?,?,?)', id, who.accountId, who.platform, JSON.stringify(protectReport(e, body)), at); return { id, expires_at: at + REPORT_DAYS * 86_400 };
}
/** O painel vê o relatório e o número que a pessoa informa, não a conta. */
export const listReports = async (e: Env) => ({ items: (await db.all<{ id: string; platform: string; body: string; at: number }>(e, 'SELECT id,platform,body,at FROM client_reports ORDER BY at DESC LIMIT 100')).map(({ body, ...r }) => ({ ...r, ...protectReport(e, JSON.parse(body)) })) });
