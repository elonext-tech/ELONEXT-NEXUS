import { db, now, today, type Env } from './env.ts';
import { randomId, sameSecret, sha256, totpStep } from './crypto.ts';
import { ApiError, egress } from './http.ts';
import { appCheck } from './appcheck.ts';
import { meet } from './channels.ts';
import { verifyJwt } from './jwt.ts';
import { audit, burst, count, flags, incident, limitOf, take } from './limits.ts';

export interface Settings { sync_conversations?: boolean; sync_operations?: boolean; share_default?: boolean; allow_training_providers?: boolean; personality?: { style?: string; humor?: number; vocative?: string; name?: string; vocative_consent?: boolean } }
import type { Tail } from './ledger.ts';
import type { Trace } from './live.ts';
export interface Principal { accountId: string; deviceId: string; platform: string; settings: Settings; google?: boolean; /** UID do Firebase desta conta. Nunca sai em resposta. */ uid?: string | null; /** O trajeto do pedido atual, para o painel ao vivo. */ trace?: Trace; /** O que este pedido ainda vai gravar, num lote só. */ tail?: Tail[] }
export const COOKIE = '__Host-nexus', ADMIN_COOKIE = '__Host-nexus-admin';
export const DESKTOP_ORIGINS = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']);
export const cookie = (r: Request, name: string): string => (r.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(name + '='))?.slice(name.length + 1) ?? '';
export const setCookie = (name: string, v: string, age: number): string => `${name}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
/** Pedido com cookie que muda algo precisa vir da própria página. */
export function sameOrigin(r: Request): void { if (r.method !== 'GET' && r.headers.get('origin') !== new URL(r.url).origin) throw new ApiError('forbidden', 'Origem não permitida.'); }
/** Em IPv6, uma casa ou um servidor recebe um /64 inteiro: trocar de endereço dentro dele não pode renovar o limite. */
export function network(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1); const [a, b] = ip.split('::').map((x) => x.split(':').filter(Boolean)) as [string[], string[]?];
  return [...a, ...(b ? Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0') : []), ...(b ?? [])].slice(0, 4).map((x) => x.toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
export const address = async (r: Request): Promise<string> => (await sha256('ip|' + today() + '|' + network(r.headers.get('cf-connecting-ip') ?? 'local'))).slice(0, 24);

/** Aparelho parado por um ano perde o acesso; a manutenção apaga o cadastro. */
export const IDLE_DAYS = 365;
export async function principal(e: Env, r: Request): Promise<Principal> {
  const h = r.headers.get('authorization'); let token = h?.startsWith('Bearer ') ? h.slice(7) : '';
  if (!h) { token = cookie(r, COOKIE); if (token) sameOrigin(r); }
  // O aplicativo até a 0.22.2 faz esta conferência antes de receber a credencial e, com um 401, apaga a que acabou de chegar. Continua recusado, só que sem o 401.
  if (!h && !token) { const u = new URL(r.url); if (u.pathname === '/v1/operations' && u.searchParams.get('since') === '9007199254740991') { if (burst('early', 20)) await count(e, ['credential.early']); throw new ApiError('forbidden', 'Entre novamente.'); } }
  if (!/^nxd_[\w-]{40,60}$/.test(token)) throw new ApiError('unauthorized');
  const hash = await sha256(token), gone = async (why: string): Promise<never> => { if (burst('g' + hash, 1) && burst('gone', 20)) await count(e, ['credential.' + why]); throw new ApiError('unauthorized'); }; if (!burst('d' + hash, 120)) throw new ApiError('rate_limited', '', 60);
  const d = await db.one<{ id: string; account_id: string; platform: string; settings: string; last_seen_day: number; uid: string | null; blocked_at: number | null }>(e, 'SELECT d.id,d.account_id,d.platform,d.last_seen_day,a.settings,a.firebase_uid uid,a.blocked_at FROM devices d JOIN accounts a ON a.id=d.account_id WHERE d.token_hash=?', hash);
  if (!d) return gone('unknown'); if (d.last_seen_day < today() - IDLE_DAYS) return gone('idle');
  // Mesmo suspensa, a pessoa continua podendo ver, levar e apagar o que é dela.
  const own = /^\/v1\/account(?:\/export)?$/.test(new URL(r.url).pathname) && (r.method === 'GET' || r.method === 'DELETE');
  if (d.blocked_at != null && !own) throw new ApiError('forbidden', 'O acesso desta conta está suspenso. Fale com o suporte.');
  if (d.last_seen_day !== today()) await db.run(e, 'UPDATE devices SET last_seen_day=? WHERE id=?', today(), d.id);
  return { accountId: d.account_id, deviceId: d.id, platform: d.platform, settings: JSON.parse(d.settings), google: !!d.uid, uid: d.uid };
}

/** Fim do teto de homologação da conta proprietária: depois desta data ela volta ao limite de todos, sem ninguém precisar lembrar. */
export const HOMOLOGATION_ENDS = Date.UTC(2027, 1, 1), HOMOLOGATION_MAX = 200;
const ownerKey = async (e: Env): Promise<string> => { const email = typeof e.ADMIN_EMAIL === 'string' ? e.ADMIN_EMAIL.trim().toLowerCase() : ''; return email ? 'admin.uid.' + (await sha256(email)).slice(0, 16) : ''; };
/** O UID da conta que abre o painel, já fixado por um login Google verificado. Vazio enquanto ela não entrou. */
export const ownerUid = async (e: Env, f: Record<string, string>): Promise<string> => f[await ownerKey(e)] ?? '';
/** A conta proprietária, enquanto durar a homologação. */
export const homologating = async (e: Env, f: Record<string, string>, uid: string | null | undefined): Promise<boolean> => !!uid && Date.now() < HOMOLOGATION_ENDS && uid === await ownerUid(e, f);
/** Chamadas a modelos por dia desta conta. O que sobra em cada provedor e nos neurônios é conferido na mesma reserva, então vale sempre o menor. */
export async function modelCeiling(e: Env, f: Record<string, string>, uid: string | null | undefined): Promise<number> {
  const all = limitOf(f, 'models_per_account'); return await homologating(e, f, uid) ? Math.max(all, Math.min(HOMOLOGATION_MAX, limitOf(f, 'models_homologation'))) : all;
}
/** De quem é a chamada a um modelo, quantas ela pode e se alcança a reserva que é só de teste. */
export const spender = async (e: Env, f: Record<string, string>, who: { accountId: string; uid?: string | null }): Promise<{ id: string; limit: number; trial: boolean }> => ({ id: who.accountId, limit: await modelCeiling(e, f, who.uid), trial: await homologating(e, f, who.uid) });

export interface Register { platform: string; app_version?: string; name?: string; invite?: string; link_code?: string; id_token?: string; cookie?: boolean }
export async function register(e: Env, r: Request, b: Register): Promise<{ device_id: string; account_id: string; token: string }> {
  if (!(await take(e, 'register:' + await address(r), 10, 1, 3600))) throw new ApiError('rate_limited', '', 3600);
  await appCheck(e, await flags(e), r, b.platform);   // depois do limite por endereço, porque grava medida
  let account = '', uid: string | null = null, user: FirebaseUser | null = null;
  if (b.id_token && !b.link_code) { user = await login(e, b.id_token, new URL(r.url).origin); uid = user.sub; await known(e, user); account = (await db.one<{ id: string }>(e, 'SELECT id FROM accounts WHERE firebase_uid=?', uid))?.id ?? ''; }
  if (b.link_code) {
    const c = await db.one<{ account_id: string }>(e, 'DELETE FROM link_codes WHERE code_hash=? AND expires_at>? RETURNING account_id', await sha256(b.link_code.toUpperCase().replace(/[^A-Z0-9]/g, '')), now());
    if (!c) throw new ApiError('forbidden', 'Código inválido ou vencido.'); account = c.account_id;
  } else if (!account) {
    // Com Google não há convite nem senha: a conta principal sempre entra, e as outras só quando o painel abre o cadastro público.
    const free = !!user && verified(user) && ((await flags(e, true))['registration.google'] === 'open' || await isOwner(e, user));
    if (!free) {
      if (user && !b.invite) throw new ApiError('forbidden', 'O cadastro com Google ainda não está aberto. Se você tem um convite, entre com ele e depois vincule o Google nos Ajustes.');
      if ((await flags(e)).registration !== 'invite' || !e.INVITE_CODE) throw new ApiError('forbidden', 'Cadastro fechado.');
      if (!b.invite || !(await sameSecret(b.invite, e.INVITE_CODE))) throw new ApiError('forbidden', 'Convite inválido.');
    }
    if (!(await take(e, 'accounts', limitOf(await flags(e), 'accounts_per_day')))) throw new ApiError('quota_exhausted', 'O limite de contas novas de hoje acabou.', 86_400 - (now() % 86_400));
  }
  // O mesmo modelo voltando à conta com o cadastro anterior ainda válido: a central não o retirou, quem perdeu a credencial foi o aparelho.
  const again = !!(account && b.name && await db.one(e, 'SELECT 1 FROM devices WHERE account_id=? AND platform=? AND name=? LIMIT 1', account, b.platform, b.name));
  const token = randomId('nxd_', 32), device = randomId('dv_'), t = now(), st = [];
  if (!account) { account = randomId('ac_'); st.push(db.st(e, 'INSERT INTO accounts(id,created_at,firebase_uid) VALUES(?,?,?)', account, t, uid)); }
  st.push(db.st(e, 'INSERT INTO devices(id,account_id,token_hash,platform,app_version,name,created_at,last_seen_day) VALUES(?,?,?,?,?,?,?,?)', device, account, await sha256(token), b.platform, b.app_version ?? null, b.name ?? null, t, today()));
  await e.DB.batch(st); await count(e, [`device.${b.platform}.new`, ...(again ? [`device.${b.platform}.again`] : []), ...(uid ? ['firebase.login', `firebase.login.${b.platform}`] : [])]); return { device_id: device, account_id: account, token };
}
export async function linkCode(e: Env, who: Principal): Promise<{ code: string; expires_at: number }> {
  if (!(await take(e, 'link:' + who.accountId, 10, 1, 3600))) throw new ApiError('rate_limited', '', 3600);
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = [...crypto.getRandomValues(new Uint8Array(10))].map((x) => A[x % A.length]).join(''), expires_at = now() + 600;
  await db.run(e, 'INSERT INTO link_codes(code_hash,account_id,expires_at) VALUES(?,?,?)', await sha256(code), who.accountId, expires_at);
  return { code: code.slice(0, 5) + '-' + code.slice(5), expires_at };
}

const RECENT = 600;
/**
 * Confere assinatura, emissor, projeto e validade do login do Firebase. Vincular conta é ação sensível, então o login precisa ter até dez minutos: um
 * token roubado e antigo não serve. Com FIREBASE_WEB_API_KEY (chave pública do projeto), pergunta também ao Firebase se a conta foi desativada ou a sessão revogada.
 */
export const firebaseUid = async (e: Env, token: string, origin = ''): Promise<string> => (await firebaseUser(e, token, origin)).sub;
/** Login recusado de quem está entrando ou vinculando: 403. O 401 é só da credencial do aparelho, porque com ele o aplicativo a apaga. */
export const login = async (e: Env, token: string, origin = ''): Promise<FirebaseUser> => { try { return await firebaseUser(e, token, origin); } catch (x) { if (!(x instanceof ApiError) || x.code !== 'unauthorized') throw x; await count(e, ['firebase.login_refused']); throw new ApiError('forbidden', x.message); } };
export interface FirebaseUser { sub: string; email?: unknown; email_verified?: unknown; firebase?: { sign_in_provider?: unknown } }
async function firebaseUser(e: Env, token: string, origin: string): Promise<FirebaseUser> {
  const p = e.FIREBASE_PROJECT_ID, t = now(), no = () => new ApiError('unauthorized', 'Login inválido ou antigo. Entre de novo.'); if (!p) throw new ApiError('unavailable', 'A entrada com Google não está disponível agora.');
  const c = await verifyJwt(token, 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com', (c) => c.iss === 'https://securetoken.google.com/' + p && c.aud === p && c.exp > t && c.iat <= t + 60 && c.auth_time <= t + 60 && c.auth_time > t - RECENT && typeof c.sub === 'string' && !!c.sub);
  if (!c) throw no();
  if (e.FIREBASE_WEB_API_KEY) {
    const r = await egress('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(e.FIREBASE_WEB_API_KEY), { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { referer: origin + '/' } : {}) }, body: JSON.stringify({ idToken: token }) }), u = ((await r.json().catch(() => ({}))) as any).users?.[0];
    // 403: a chave da web tem restrição que barra a consulta. O login pode ser bom, mas sem conferir ele não entra.
    if (r.status >= 500 || r.status === 403 || r.status === 429) throw new ApiError('unavailable', 'O serviço de login não respondeu.');
    if (!r.ok || u?.localId !== c.sub || u.disabled || Number(u.validSince ?? 0) > c.auth_time) throw no();
  }
  return c as { sub: string };
}
/** Junta o aparelho à conta do login. O que a conta anônima tinha vai junto; em caso de mesmo item, vale o da conta. */
export async function linkFirebase(e: Env, who: Principal, uid: string): Promise<string> {
  const mine = await db.one<{ firebase_uid: string | null }>(e, 'SELECT firebase_uid FROM accounts WHERE id=?', who.accountId);
  if (mine?.firebase_uid === uid) return who.accountId; if (mine?.firebase_uid) throw new ApiError('conflict', 'Esta conta já usa outro login.');
  const other = await db.one<{ id: string }>(e, 'SELECT id FROM accounts WHERE firebase_uid=?', uid);
  if (!other) { await db.run(e, 'UPDATE accounts SET firebase_uid=? WHERE id=?', uid, who.accountId); return who.accountId; }
  await e.DB.batch([
    db.st(e, 'INSERT OR IGNORE INTO sync_items(account_id,collection,id,data,rev,deleted,updated_at) SELECT ?1,collection,id,data,(SELECT rev FROM accounts WHERE id=?1)+ROW_NUMBER() OVER (ORDER BY rev),deleted,updated_at FROM sync_items WHERE account_id=?2', other.id, who.accountId),
    // Permissão que a conta do login nunca escolheu vem da outra; a que ela escolheu vale.
    db.st(e, 'UPDATE accounts SET settings=json_patch((SELECT settings FROM accounts WHERE id=?2),settings) WHERE id=?1', other.id, who.accountId),
    db.st(e, 'UPDATE OR IGNORE operations SET rev=rev+(SELECT rev FROM accounts WHERE id=?1),account_id=?1 WHERE account_id=?2', other.id, who.accountId), db.st(e, 'DELETE FROM operations WHERE account_id=?', who.accountId), db.st(e, 'UPDATE client_reports SET account_id=? WHERE account_id=?', other.id, who.accountId),
    db.st(e, 'UPDATE accounts SET rev=MAX(rev,(SELECT COALESCE(MAX(rev),0) FROM sync_items WHERE account_id=?1),(SELECT COALESCE(MAX(rev),0) FROM operations WHERE account_id=?1)) WHERE id=?1', other.id),
    db.st(e, 'UPDATE devices SET account_id=? WHERE account_id=?', other.id, who.accountId), db.st(e, 'DELETE FROM sync_items WHERE account_id=?', who.accountId), db.st(e, 'DELETE FROM accounts WHERE id=?', who.accountId),
  ]);
  return other.id;
}

// ---- painel: só a conta Google do proprietário; sessão de uma hora em cookie próprio
const CONFIRMED = 300;
const verified = (u: FirebaseUser): boolean => typeof u.email === 'string' && u.email_verified === true && u.firebase?.sign_in_provider === 'google.com';
/** Reconhece a conta de teste por este login, e só por ele: o e-mail vem do token assinado, nunca do aplicativo. */
export const known = async (e: Env, u: FirebaseUser): Promise<void> => meet(e, u.sub, verified(u) ? await sha256(String(u.email).trim().toLowerCase()) : null);
/** A conta principal: e-mail autorizado, verificado, vindo do Google. O primeiro acesso fixa o UID. */
async function isOwner(e: Env, u: FirebaseUser): Promise<boolean> {
  const email = typeof e.ADMIN_EMAIL === 'string' ? e.ADMIN_EMAIL.trim().toLowerCase() : '';
  if (!email || !verified(u)) return false;
  const owner = await sha256(email); if (await sha256(String(u.email).trim().toLowerCase()) !== owner) return false;
  const key = 'admin.uid.' + owner.slice(0, 16); await db.run(e, 'INSERT OR IGNORE INTO flags(key,value) VALUES(?,?)', key, u.sub); return (await db.one<{ value: string }>(e, 'SELECT value FROM flags WHERE key=?', key))?.value === u.sub;
}
async function open(e: Env): Promise<string> { const token = randomId('nxa_', 32); await db.run(e, 'INSERT INTO admin_sessions(token_hash,expires_at,confirmed_until) VALUES(?,?,?)', await sha256(token), now() + 3600, now() + CONFIRMED); return token; }
/** Um incidente por janela: quem insiste não gasta a cota de escrita nem empurra para fora da lista o que importa. */
async function blocked(e: Env, who: string, detail: string): Promise<never> { if (await take(e, 'told:' + who, 1, 1, 900)) await incident(e, 'painel', detail); throw new ApiError('rate_limited', '', 900); }
/** Token assinado pelo Firebase, vindo do Google, e-mail verificado e igual ao autorizado. O primeiro acesso fixa o UID: depois dele, o mesmo e-mail com outro UID não entra. */
export async function adminGoogle(e: Env, r: Request, idToken: string): Promise<string> {
  sameOrigin(r); if (!e.FIREBASE_WEB_API_KEY) throw new ApiError('unavailable', 'Login do Google não configurado.');   // sem ela não dá para saber se a conta foi revogada
  const from = await address(r); if (!(await take(e, 'gadmin:' + from, 20, 1, 900))) await blocked(e, 'g' + from, 'tentativas demais de um mesmo endereço');
  const ok = await isOwner(e, await firebaseUser(e, idToken, new URL(r.url).origin));
  if (!ok) { await audit(e, 'painel', 'login recusado', 'google'); throw new ApiError('forbidden', 'Esta conta Google não tem acesso ao painel.'); }
  const token = await open(e); await audit(e, 'administrador', 'login', 'google'); return token;
}
/** Entrada de emergência, fechada: só abre se o proprietário gravar ADMIN_RECOVERY na Cloudflare. */
export async function adminLogin(e: Env, r: Request, b: { token: string; totp: string }): Promise<string> {
  sameOrigin(r); if (e.ADMIN_RECOVERY !== 'on') throw new ApiError('forbidden', 'Entre com a conta Google autorizada.');
  if (!e.ADMIN_TOKEN || e.ADMIN_TOKEN.length < 24 || !e.ADMIN_TOTP_SECRET) throw new ApiError('unavailable', 'Painel não configurado.');
  const from = await address(r); if (!(await take(e, 'admin:' + from, 5, 1, 900))) await blocked(e, 'a' + from, 'tentativas demais de um mesmo endereço');
  const step = await totpStep(e.ADMIN_TOTP_SECRET, b.totp), ok = await sameSecret(b.token, e.ADMIN_TOKEN);
  if (!ok || step === null || !(await take(e, 'totp:' + step, 1))) { await audit(e, 'painel', 'login recusado', ''); throw new ApiError('unauthorized', 'Segredo ou código incorreto.'); }
  const token = await open(e); await audit(e, 'administrador', 'login', ''); return token;
}
export async function admin(e: Env, r: Request): Promise<string> {
  const h = await sha256(cookie(r, ADMIN_COOKIE)); if (!(await db.one(e, 'SELECT 1 FROM admin_sessions WHERE token_hash=? AND expires_at>?', h, now()))) throw new ApiError('unauthorized');
  sameOrigin(r); return h;
}
/** Ação que apaga, exporta, publica ou muda proteção: vale por cinco minutos depois do login ou de um código novo. */
export async function confirmed(e: Env, r: Request): Promise<void> {
  if (!(await db.one(e, 'SELECT 1 FROM admin_sessions WHERE token_hash=? AND confirmed_until>?', await admin(e, r), now()))) throw new ApiError('reauth_required');
}
export async function confirm(e: Env, session: string, code: string): Promise<void> {
  if (e.ADMIN_RECOVERY !== 'on') throw new ApiError('forbidden', 'Confirme com a conta Google autorizada.');
  if (!(await take(e, 'confirm:' + session, 5, 1, 900))) await blocked(e, 'c' + session, 'códigos errados demais numa sessão');
  const step = await totpStep(e.ADMIN_TOTP_SECRET ?? '', code); if (step === null || !(await take(e, 'totp:' + step, 1))) { await audit(e, 'painel', 'confirmação recusada', ''); throw new ApiError('forbidden', 'Código incorreto ou já usado.'); }
  await db.run(e, 'UPDATE admin_sessions SET confirmed_until=? WHERE token_hash=?', now() + CONFIRMED, session); await audit(e, 'administrador', 'confirmação', '');
}
