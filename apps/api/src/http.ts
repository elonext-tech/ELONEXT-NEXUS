import { ERRORS, validate } from '@nexus/contracts';
const TITLES: Record<string, string> = {
  invalid_request: 'Pedido inválido.', unauthorized: 'Entre novamente.', forbidden: 'Sem permissão.', consent_required: 'Falta a autorização para enviar a voz.', reauth_required: 'Confirme com o código de 6 dígitos.', not_found: 'Não encontrado.', method_not_allowed: 'Método não aceito.', conflict: 'Conflito.',
  payload_too_large: 'Conteúdo grande demais.', unsupported_media: 'Formato não aceito.', rate_limited: 'Muitos pedidos em pouco tempo.', quota_exhausted: 'O limite de hoje acabou.', internal: 'Algo falhou do nosso lado. Tente de novo.', unavailable: 'Serviço indisponível.',
};
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly code: string; readonly retryAfter: number | undefined;
  constructor(code: string, detail = '', retryAfter?: number) { super(detail || TITLES[code]); this.code = code; this.retryAfter = retryAfter; }
}
export const BASE_HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'" };
export const json = (v: unknown, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(v), { headers: { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', ...headers } });
export function problem(e: ApiError, requestId: string): Response {
  const status = ERRORS[e.code] ?? 500;
  // O aplicativo Android já instalado mostra só o título: o motivo precisa estar nele, senão toda recusa vira "Sem permissão.".
  const title = e.message && status > 400 && status !== 500 ? e.message : TITLES[e.code] ?? 'Erro';
  return new Response(JSON.stringify({ type: 'about:blank', title, status, code: e.code, ...(e.message && e.message !== TITLES[e.code] ? { detail: e.message } : {}), ...(e.retryAfter ? { retry_after: e.retryAfter } : {}), request_id: requestId }),
    { status, headers: { ...BASE_HEADERS, 'content-type': 'application/problem+json; charset=utf-8', ...(e.retryAfter ? { 'retry-after': String(e.retryAfter) } : {}) } });
}
/** Lê no máximo {@code max} bytes, mesmo quando o cliente mente no Content-Length. */
export async function readBytes(r: Request | Response, max: number): Promise<Uint8Array> {
  if (Number(r.headers.get('content-length') ?? 0) > max) throw new ApiError('payload_too_large');
  if (!r.body) return new Uint8Array(0);
  const reader = r.body.getReader(), parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > max) { await reader.cancel(); throw new ApiError('payload_too_large'); } parts.push(value); }
  const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
export const readText = async (r: Request | Response, max: number): Promise<string> => new TextDecoder().decode(await readBytes(r, max));
export async function readBody<T>(r: Request, schema: string, max: number): Promise<{ body: T; raw: string }> {
  if (!/^application\/json\b/i.test(r.headers.get('content-type') ?? '')) throw new ApiError('unsupported_media', 'Use application/json.');
  const raw = await readText(r, max); let body: unknown;
  try { body = JSON.parse(raw); } catch { throw new ApiError('invalid_request', 'JSON inválido.'); }
  const bad = validate(schema, body); if (bad.length) throw new ApiError('invalid_request', bad.join('; '));
  return { body: body as T, raw };
}
/** Só estes endereços podem ser chamados pela central. Nada vindo do usuário ou de um modelo escolhe o destino. */
const EGRESS = /^(?:(?:pt|en|es)\.wikipedia\.org|www\.wikidata\.org|commons\.wikimedia\.org|api\.crossref\.org|servicodados\.ibge\.gov\.br|api\.worldbank\.org|agenciabrasil\.ebc\.com\.br|api\.met\.no|api\.groq\.com|openrouter\.ai|generativelanguage\.googleapis\.com|integrate\.api\.nvidia\.com|www\.googleapis\.com|token\.actions\.githubusercontent\.com|identitytoolkit\.googleapis\.com|firebaseappcheck\.googleapis\.com|[a-z0-9-]{1,40}\.firebaseapp\.com|[a-z0-9]{10,40}\.supabase\.co|[a-z0-9-]+(?:\.[a-z0-9-]+)?\.turso\.io)$/;
/** As fontes abertas pedem um nome e um contato: é o do site público, nunca o de uma pessoa. Sem isso, elas recusam mais. */
export const AGENT = 'ELONEXT-NEXUS/1.0 https://elonext-nexus.pages.dev';
export async function egress(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.port || u.username || !EGRESS.test(u.hostname)) throw new ApiError('internal', 'destino não permitido');
  const { timeoutMs = 6000, ...rest } = init, limit = AbortSignal.timeout(timeoutMs);
  return fetch(u, { ...rest, redirect: 'manual', signal: rest.signal ? AbortSignal.any([rest.signal, limit]) : limit });
}
