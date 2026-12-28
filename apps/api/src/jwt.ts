import { unb64url } from './crypto.ts';
import { egress } from './http.ts';

const cache = new Map<string, { at: number; keys: Array<JsonWebKey & { kid: string }> }>();
/** Quem manda identificador de chave inventado não faz a central buscar as chaves a cada pedido. */
async function publicKey(jwks: string, kid: string): Promise<(JsonWebKey & { kid: string }) | undefined> {
  const age = (c?: { at: number }) => Date.now() - (c?.at ?? 0); let c = cache.get(jwks);
  if (!c || age(c) > 3_600_000 || age(c) > 60_000 && !c.keys.some((k) => k.kid === kid)) { c = { at: Date.now(), keys: ((await (await egress(jwks)).json()) as any).keys }; cache.set(jwks, c); }
  return c.keys.find((k) => k.kid === kid);
}
/** Confere RS256 com as chaves públicas do emissor e devolve o conteúdo, ou null. {@code accept} vem antes: nada é buscado para um token que já não serviria. */
export async function verifyJwt(token: string, jwks: string, accept: (claims: any, head: any) => boolean): Promise<any> {
  try {
    const [h, p, s, extra] = token.split('.') as [string, string, string, string?], dec = (x: string) => JSON.parse(new TextDecoder().decode(unb64url(x))), head = dec(h), claims = dec(p);
    if (extra !== undefined || head.alg !== 'RS256' || !accept(claims, head)) return null;
    const jwk = await publicKey(jwks, head.kid); if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty!, n: jwk.n!, e: jwk.e! }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(s), new TextEncoder().encode(`${h}.${p}`)) ? claims : null;
  } catch { return null; }
}
