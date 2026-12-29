import { randomId, sha256 } from './crypto.ts';
import { db, now, type Env } from './env.ts';
import { ApiError } from './http.ts';
import { audit, take } from './limits.ts';
import { address } from './auth.ts';
/**
 * O assinador é o computador que guarda a chave oficial. A credencial dele só envia versões: não entra no painel, não retira nem lê nada, e a
 * central ainda confere o certificado de cada APK. Nasce esperando e só vale depois que o dono aprova o código no painel.
 */
interface Publisher { name: string; hash: string; code: string; on: boolean; at: number; used: number }
const PREFIX = 'publisher.', WAIT = 900, A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const all = async (e: Env): Promise<{ id: string; p: Publisher }[]> => (await db.all<{ key: string; value: string }>(e, "SELECT key,value FROM flags WHERE key LIKE 'publisher.%'")).map((r) => ({ id: r.key.slice(PREFIX.length), p: JSON.parse(r.value) as Publisher }));
const save = (e: Env, id: string, p: Publisher) => db.run(e, 'INSERT INTO flags(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=?2', PREFIX + id, JSON.stringify(p));
const drop = (e: Env, id: string) => db.run(e, 'DELETE FROM flags WHERE key=?', PREFIX + id);

export async function pair(e: Env, r: Request, name: string): Promise<{ token: string; code: string; expires_in: number }> {
  if (!(await take(e, 'pair:' + await address(r), 5, 1, 3600))) throw new ApiError('rate_limited', '', 3600);
  // Ficam no máximo cinco pedidos esperando. Cheio, sai o mais antigo: recusar o novo deixaria um estranho impedir o dono de parear.
  const wait = (await all(e)).filter((x) => !x.p.on).sort((a, b) => b.p.at - a.p.at); for (const [i, x] of wait.entries()) if (i >= 4 || x.p.at < now() - WAIT) await drop(e, x.id);
  const token = randomId('nxp_', 32), raw = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => A[x % A.length]).join(''), code = raw.slice(0, 4) + '-' + raw.slice(4);
  await save(e, randomId('pb_', 9), { name, hash: await sha256(token), code, on: false, at: now(), used: 0 }); return { token, code, expires_in: WAIT };
}
/** `waiting`: aceita também quem ainda espera, só para o computador saber se já foi aprovado. */
export async function publisher(e: Env, r: Request, waiting = false): Promise<{ name: string; state: 'waiting' | 'on' }> {
  const token = /^Bearer (nxp_[\w-]{40,60})$/.exec(r.headers.get('authorization') ?? '')?.[1]; if (!token) throw new ApiError('unauthorized');
  const hash = await sha256(token), x = (await all(e)).find((v) => v.p.hash === hash); if (!x || !x.p.on && (!waiting || x.p.at < now() - WAIT)) throw new ApiError('unauthorized');
  if (x.p.on && x.p.used < now() - 3600) await save(e, x.id, { ...x.p, used: now() }); return { name: x.p.name, state: x.p.on ? 'on' : 'waiting' };
}
export const publishers = async (e: Env) => (await all(e)).filter((x) => x.p.on || x.p.at >= now() - WAIT).map(({ id, p }) => ({ id, name: p.name, on: p.on, at: p.at, used: p.used }));
/** Aprovar pede o código mostrado no computador: um pedido de outra pessoa na lista não basta para ser aceito por engano. */
export async function changePublisher(e: Env, b: { action: 'approve' | 'revoke'; code?: string; id?: string }): Promise<{ ok: true }> {
  const list = await all(e), x = b.action === 'approve' ? list.find((v) => !v.p.on && v.p.at >= now() - WAIT && v.p.code === (b.code ?? '').trim().toUpperCase()) : list.find((v) => v.id === b.id);
  if (!x) throw new ApiError('not_found', b.action === 'approve' ? 'Código inválido ou vencido.' : ''); if (b.action === 'approve') await save(e, x.id, { ...x.p, on: true, code: '', at: now() }); else await drop(e, x.id);
  await audit(e, 'administrador', b.action === 'approve' ? 'autorizar assinador' : 'retirar assinador', x.p.name); return { ok: true };
}
