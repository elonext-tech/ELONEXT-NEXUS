import { db, now, today, type Env } from './env.ts';
import { randomId, sameSecret, sha256, totpStep, unb64url } from './crypto.ts';
import { ApiError, egress } from './http.ts';
import { audit, flags, incident, take } from './limits.ts';

export interface Settings { sync_conversations?: boolean; share_default?: boolean; allow_training_providers?: boolean }
export interface Principal { accountId: string; deviceId: string; platform: string; settings: Settings }
export const COOKIE = '__Host-nexus', ADMIN_COOKIE = '__Host-nexus-admin';
export const DESKTOP_ORIGINS = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']);
const cookie = (r: Request, name: string): string => (r.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(name + '='))?.slice(name.length + 1) ?? '';
export const setCookie = (name: string, v: string, age: number): string => `${name}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
/** Pedido com cookie que muda algo precisa vir da própria página. */
export function sameOrigin(r: Request): void { if (r.method !== 'GET' && r.headers.get('origin') !== new URL(r.url).origin) throw new ApiError('forbidden', 'Origem não permitida.'); }
const address = async (r: Request): Promise<string> => (await sha256('ip|' + today() + '|' + (r.headers.get('cf-connecting-ip') ?? 'local'))).slice(0, 24);

export async function principal(e: Env, r: Request): Promise<Principal> {
  const h = r.headers.get('authorization'); let token = h?.startsWith('Bearer ') ? h.slice(7) : '';
  if (!h) { token = cookie(r, COOKIE); if (token) sameOrigin(r); }
  if (!/^nxd_[\w-]{40,60}$/.test(token)) throw new ApiError('unauthorized');
  const d = await db.one<{ id: string; account_id: string; platform: string; settings: string; last_seen_day: number }>(e, 'SELECT d.id,d.account_id,d.platform,d.last_seen_day,a.settings FROM devices d JOIN accounts a ON a.id=d.account_id WHERE d.token_hash=?', await sha256(token));
  if (!d) throw new ApiError('unauthorized');
  if (d.last_seen_day !== today()) await db.run(e, 'UPDATE devices SET last_seen_day=? WHERE id=?', today(), d.id);
  return { accountId: d.account_id, deviceId: d.id, platform: d.platform, settings: JSON.parse(d.settings) };
}

export interface Register { platform: string; app_version?: string; name?: string; invite?: string; link_code?: string; cookie?: boolean }
export async function register(e: Env, r: Request, b: Register): Promise<{ device_id: string; account_id: string; token: string }> {
  if (!(await take(e, 'register:' + await address(r), 10, 1, 3600))) throw new ApiError('rate_limited', '', 3600);
  let account = '';
  if (b.link_code) {
    const c = await db.one<{ account_id: string }>(e, 'DELETE FROM link_codes WHERE code_hash=? AND expires_at>? RETURNING account_id', await sha256(b.link_code.toUpperCase().replace(/[^A-Z0-9]/g, '')), now());
    if (!c) throw new ApiError('forbidden', 'Código inválido ou vencido.'); account = c.account_id;
  } else {
    if ((await flags(e)).registration !== 'invite' || !e.INVITE_CODE) throw new ApiError('forbidden', 'Cadastro fechado.');
    if (!b.invite || !(await sameSecret(b.invite, e.INVITE_CODE))) throw new ApiError('forbidden', 'Convite inválido.');
  }
  const token = randomId('nxd_', 32), device = randomId('dv_'), t = now(), st = [];
  if (!account) { account = randomId('ac_'); st.push(db.st(e, 'INSERT INTO accounts(id,created_at) VALUES(?,?)', account, t)); }
  st.push(db.st(e, 'INSERT INTO devices(id,account_id,token_hash,platform,app_version,name,created_at,last_seen_day) VALUES(?,?,?,?,?,?,?,?)', device, account, await sha256(token), b.platform, b.app_version ?? null, b.name ?? null, t, today()));
  await e.DB.batch(st); return { device_id: device, account_id: account, token };
}
export async function linkCode(e: Env, who: Principal): Promise<{ code: string; expires_at: number }> {
  if (!(await take(e, 'link:' + who.accountId, 10, 1, 3600))) throw new ApiError('rate_limited', '', 3600);
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = [...crypto.getRandomValues(new Uint8Array(10))].map((x) => A[x % A.length]).join(''), expires_at = now() + 600;
  await db.run(e, 'INSERT INTO link_codes(code_hash,account_id,expires_at) VALUES(?,?,?)', await sha256(code), who.accountId, expires_at);
  return { code: code.slice(0, 5) + '-' + code.slice(5), expires_at };
}

let keys: { at: number; v: Array<JsonWebKey & { kid: string }> } | undefined;
/** Confere assinatura, emissor, projeto e validade do login do Firebase. */
export async function firebaseUid(e: Env, token: string): Promise<string> {
  if (!e.FIREBASE_PROJECT_ID) throw new ApiError('unavailable', 'Login do Firebase não configurado.');
  try {
    const [h, p, s] = token.split('.') as [string, string, string], dec = (x: string) => JSON.parse(new TextDecoder().decode(unb64url(x))), head = dec(h), c = dec(p), t = now();
    if (head.alg !== 'RS256' || c.iss !== 'https://securetoken.google.com/' + e.FIREBASE_PROJECT_ID || c.aud !== e.FIREBASE_PROJECT_ID || !(c.exp > t) || !(c.iat <= t + 60) || !(c.auth_time <= t + 60) || typeof c.sub !== 'string' || !c.sub) throw 0;
    if (!keys || Date.now() - keys.at > 3_600_000 || !keys.v.some((k) => k.kid === head.kid)) keys = { at: Date.now(), v: ((await (await egress('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json()) as any).keys };
    const jwk = keys.v.find((k) => k.kid === head.kid); if (!jwk) throw 0;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty!, n: jwk.n!, e: jwk.e! }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(s), new TextEncoder().encode(`${h}.${p}`)))) throw 0;
    return c.sub;
  } catch (x) { if (x instanceof ApiError) throw x; throw new ApiError('unauthorized', 'Login inválido.'); }
}
/** Junta o aparelho à conta do login. O que a conta anônima tinha vai junto; em caso de mesmo item, vale o da conta. */
export async function linkFirebase(e: Env, who: Principal, uid: string): Promise<string> {
  const mine = await db.one<{ firebase_uid: string | null }>(e, 'SELECT firebase_uid FROM accounts WHERE id=?', who.accountId);
  if (mine?.firebase_uid === uid) return who.accountId; if (mine?.firebase_uid) throw new ApiError('conflict', 'Esta conta já usa outro login.');
  const other = await db.one<{ id: string }>(e, 'SELECT id FROM accounts WHERE firebase_uid=?', uid);
  if (!other) { await db.run(e, 'UPDATE accounts SET firebase_uid=? WHERE id=?', uid, who.accountId); return who.accountId; }
  await e.DB.batch([
    db.st(e, 'INSERT OR IGNORE INTO sync_items(account_id,collection,id,data,rev,deleted,updated_at) SELECT ?1,collection,id,data,(SELECT rev FROM accounts WHERE id=?1)+ROW_NUMBER() OVER (ORDER BY rev),deleted,updated_at FROM sync_items WHERE account_id=?2', other.id, who.accountId),
    db.st(e, 'UPDATE accounts SET rev=MAX(rev,(SELECT COALESCE(MAX(rev),0) FROM sync_items WHERE account_id=?1)) WHERE id=?1', other.id),
    db.st(e, 'UPDATE devices SET account_id=? WHERE account_id=?', other.id, who.accountId), db.st(e, 'DELETE FROM sync_items WHERE account_id=?', who.accountId), db.st(e, 'DELETE FROM accounts WHERE id=?', who.accountId),
  ]);
  return other.id;
}

// ---- painel: segredo longo + TOTP, sessão de uma hora em cookie próprio
export async function adminLogin(e: Env, r: Request, b: { token: string; totp: string }): Promise<string> {
  sameOrigin(r);
  if (!e.ADMIN_TOKEN || e.ADMIN_TOKEN.length < 24 || !e.ADMIN_TOTP_SECRET) throw new ApiError('unavailable', 'Painel não configurado.');
  if (!(await take(e, 'admin:' + await address(r), 5, 1, 900))) { await incident(e, 'painel', 'tentativas demais de um mesmo endereço'); throw new ApiError('rate_limited', '', 900); }
  const step = await totpStep(e.ADMIN_TOTP_SECRET, b.totp), ok = await sameSecret(b.token, e.ADMIN_TOKEN);
  if (!ok || step === null || !(await take(e, 'totp:' + step, 1))) { await audit(e, 'painel', 'login recusado', ''); throw new ApiError('unauthorized', 'Segredo ou código incorreto.'); }
  const token = randomId('nxa_', 32); await db.run(e, 'INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)', await sha256(token), now() + 3600);
  await audit(e, 'administrador', 'login', ''); return token;
}
export async function admin(e: Env, r: Request): Promise<string> {
  const h = await sha256(cookie(r, ADMIN_COOKIE)); if (!(await db.one(e, 'SELECT 1 FROM admin_sessions WHERE token_hash=? AND expires_at>?', h, now()))) throw new ApiError('unauthorized');
  sameOrigin(r); return h;
}
