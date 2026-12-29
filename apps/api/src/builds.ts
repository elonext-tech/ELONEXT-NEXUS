import { sha256 } from './crypto.ts';
import { db, now, type Env, type KV } from './env.ts';
import { ApiError, BASE_HEADERS } from './http.ts';
import { audit } from './limits.ts';
import { verifyJwt } from './jwt.ts';
import { PART } from './releases.ts';
/**
 * Compilação aprovada nos testes, ainda sem assinatura: o GitHub deixa aqui e o computador que guarda a chave busca.
 * Nenhum segredo fica no GitHub: quem envia se identifica com o token de curta duração do próprio Actions, conferido pelo número do repositório
 * (que ninguém reaproveita, ao contrário do nome), pelo ramo e pelo fluxo. Um projeto copiado ou um pull request não passa.
 */
const ISSUER = 'https://token.actions.githubusercontent.com', DAYS = 14, KEEP = DAYS * 86_400;
const SOURCES: Record<string, { platforms: string[]; workflow: string; refs: Record<string, 'stable' | 'beta'> }> = {
  '1507911531': { platforms: ['android'], workflow: 'POCO/.github/workflows/versao.yml', refs: { 'refs/heads/main': 'stable', 'refs/heads/claude/intelligent-wright-0x9t47': 'beta' } },
  '1515089211': { platforms: ['windows'], workflow: 'ELONEXT-NEXUS/.github/workflows/versao-computador.yml', refs: { 'refs/heads/main': 'stable', 'refs/heads/claude/intelligent-wright-0x9t47': 'beta' } },
};
export interface Build { platform: string; channel: 'stable' | 'beta'; version_code: number; version_name: string; size: number; sha256: string; hashes: string[]; notes: string; proof: string; commit: string; at: number }
export interface Origin { platforms: string[]; channel: 'stable' | 'beta'; commit: string }
const kv = (e: Env): KV => { if (!e.HOT) throw new ApiError('unavailable', 'O armazenamento das versões não está ligado.'); return e.HOT; };
const name = (platform: string, channel: string): string => `build:${platform}:${channel}`;

export async function origin(e: Env, r: Request): Promise<Origin> {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(r.headers.get('authorization') ?? '')?.[1], t = now(), aud = new URL(r.url).origin; if (!token) throw new ApiError('unauthorized');
  const c = await verifyJwt(token, ISSUER + '/.well-known/jwks', (c) => { const s = Object.hasOwn(SOURCES, String(c.repository_id)) ? SOURCES[String(c.repository_id)]! : null; return !!s && c.iss === ISSUER && c.aud === aud && c.exp > t && c.nbf <= t + 60 && c.runner_environment === 'github-hosted'
    && (c.event_name === 'push' || c.event_name === 'workflow_dispatch') && Object.hasOwn(s.refs, String(c.ref)) && String(c.job_workflow_ref).toLowerCase() === `elonext-tech/${s.workflow}@${c.ref}`.toLowerCase(); });
  if (!c) throw new ApiError('unauthorized'); const s = SOURCES[String(c.repository_id)]!; return { platforms: s.platforms, channel: s.refs[c.ref]!, commit: String(c.sha).slice(0, 40) };
}
export async function putBuildPart(e: Env, hash: string, r: Request): Promise<{ ok: true }> {
  if (Number(r.headers.get('content-length')) > PART) throw new ApiError('payload_too_large'); const b = await r.arrayBuffer(); if (!b.byteLength || b.byteLength > PART || await sha256(b) !== hash) throw new ApiError('invalid_request', 'O pedaço chegou diferente: a soma não confere.');
  await kv(e).put('build-part:' + hash, b, { expirationTtl: KEEP }); return { ok: true };
}
/** O anúncio vem por último: quem busca nunca encontra um arquivo pela metade. */
export async function announce(e: Env, from: Origin, b: Omit<Build, 'channel' | 'commit' | 'at'>): Promise<{ ok: true; channel: string }> {
  if (!from.platforms.includes(b.platform)) throw new ApiError('forbidden'); if (b.hashes.length !== Math.ceil(b.size / PART)) throw new ApiError('invalid_request', 'A lista de somas não tem um valor por pedaço.');
  const old = await waiting(e, b.platform, from.channel); if (old && old.version_code > b.version_code) throw new ApiError('conflict', `Já existe a compilação ${old.version_name}, mais nova.`);
  await kv(e).put(name(b.platform, from.channel), JSON.stringify({ ...b, channel: from.channel, commit: from.commit, at: now() } satisfies Build), { expirationTtl: KEEP }); await audit(e, 'github', 'receber compilação', `${b.platform} ${b.version_name}`, b.sha256); return { ok: true, channel: from.channel };
}
const waiting = async (e: Env, platform: string, channel: string): Promise<Build | null> => JSON.parse((await kv(e).get(name(platform, channel))) ?? 'null') as Build | null;
/** O que falta assinar: compilações mais novas que a publicada do mesmo canal. Versão retirada também conta, para não voltar sozinha. */
export async function pending(e: Env, platform: string): Promise<{ builds: Build[] }> {
  const pack = platform === 'android' ? 'tech.elonext.ai' : 'tech.elonext.nexus', out: Build[] = [];
  for (const c of ['stable', 'beta']) { const b = await waiting(e, platform, c); if (b && !(await db.one(e, "SELECT 1 FROM releases WHERE platform=? AND package=? AND channel=? AND status<>'uploading' AND version_code>=? LIMIT 1", platform, pack, c, b.version_code))) out.push(b); } return { builds: out };
}
export async function buildPart(e: Env, hash: string): Promise<Response> { const b = await kv(e).get('build-part:' + hash, { type: 'arrayBuffer' }); if (!b) throw new ApiError('not_found'); return new Response(b, { headers: { ...BASE_HEADERS, 'content-type': 'application/octet-stream' } }); }
