const enc = new TextEncoder();
const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s: string | ArrayBuffer): Promise<string> => hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? enc.encode(s) : s));
export const randomId = (prefix: string, bytes = 12): string => prefix + b64url(crypto.getRandomValues(new Uint8Array(bytes)));
export const b64url = (b: Uint8Array): string => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
/** Compara resumos de tamanho fixo: o tempo não revela onde está a diferença nem o tamanho do segredo. */
export async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]); let d = 0; for (let i = 0; i < 64; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i); return d === 0;
}
/** TOTP (RFC 6238, SHA-1, 30 s, 6 dígitos). Devolve o passo aceito, para impedir reuso, ou null. */
export async function totpStep(secret: string, code: string, at = Date.now()): Promise<number | null> {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const raw = Uint8Array.from(bits.match(/.{8}/g) ?? [], (b) => parseInt(b, 2)); if (raw.length < 10) return null;
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']), t = Math.floor(at / 30_000); let ok: number | null = null;
  for (const step of [t - 1, t, t + 1]) {
    const m = new DataView(new ArrayBuffer(8)); m.setUint32(4, step);
    const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, m.buffer)), o = h[19]! & 15;
    const v = (((h[o]! & 127) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!) % 1e6;
    if (await sameSecret(String(v).padStart(6, '0'), code)) ok = step;
  }
  return ok;
}
