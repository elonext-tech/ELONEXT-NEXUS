import { now, type Env } from './env.ts';
import { withAppId } from './firebase.ts';
import { ApiError } from './http.ts';
import { verifyJwt } from './jwt.ts';
import { count } from './limits.ts';
/**
 * App Check: prova que o pedido vem do aplicativo oficial. Sem FIREBASE_PROJECT_NUMBER não faz nada. Com ele, só mede (appcheck.<plataforma>.ok,
 * missing, invalid) até o painel ligar appcheck.android ou appcheck.web. O Firebase não oferece prova para computador: lá valem a credencial por
 * aparelho no cofre do sistema e os limites. Nunca substitui a credencial. Na Web, a prova é pedida para entrar e para vincular conta, não a cada
 * pergunta: a credencial em cookie só nasce depois dela, e assim só a página de entrada carrega código do Google.
 */
export async function appCheck(raw: Env, f: Record<string, string>, r: Request, platform: string): Promise<void> {
  const e = platform === 'web' ? await withAppId(raw) : raw, on = f['appcheck.' + platform] === 'on', number = e.FIREBASE_PROJECT_NUMBER; if (!number && !on) return;
  // Só os aplicativos esperados valem. Exigindo a prova sem saber quais são, recusa; só medindo, basta ser da plataforma certa.
  const apps = (platform === 'web' ? e.FIREBASE_APP_ID : e.FIREBASE_ANDROID_APP_IDS)?.split(/\s*,\s*/) ?? [], ours = (sub: unknown): boolean => (apps.length ? apps.includes(String(sub)) : !on && new RegExp(`^1:${number}:${platform === 'web' ? 'web' : 'android'}:`).test(String(sub)));
  const token = r.headers.get('x-firebase-appcheck'), valid = async () => !!(token && number && await verifyJwt(token, 'https://firebaseappcheck.googleapis.com/v1/jwks',
    (c, h) => h.typ === 'JWT' && c.iss === 'https://firebaseappcheck.googleapis.com/' + number && Array.isArray(c.aud) && c.aud.includes('projects/' + number) && c.exp > now() && ours(c.sub))), ok = await valid().catch((x) => { if (on) throw x; return false; });
  await count(e, [`appcheck.${platform}.${ok ? 'ok' : token ? 'invalid' : 'missing'}`]);
  if (on && !ok) throw new ApiError('forbidden', 'Use o aplicativo oficial.');
}
