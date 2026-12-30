import { randomId } from './crypto.ts';
import { db, now, today, type Env } from './env.ts';
import { ApiError, BASE_HEADERS } from './http.ts';
import { audit, take } from './limits.ts';
import { digestStep } from './digest.ts';
import { origin } from './builds.ts';
import { publisher } from './publisher.ts';
import { PART, body, erase, etagged, hashes, makeRoom, piece, putChunk, rangeOf, type Stored } from './releases.ts';
/**
 * Pacotes opcionais do aplicativo (vozes). São só dados: o aparelho confere a soma do arquivo inteiro contra a que já traz no próprio código antes de abrir.
 * Usam os mesmos pedaços, o mesmo espaço e as mesmas credenciais das versões; não há caminho de publicação pelo painel.
 */
interface Pack extends Stored { name: string; version: number; channel: 'stable' | 'beta'; license: string; notes: string; status: string; downloads: number; created_at: number; published_at: number | null }
const KEEP = 2;
/** Pedaços lidos do KV por dia. O plano gratuito dá 100 mil leituras para tudo: os pacotes param em 40 mil e o resto fica para versões e respostas prontas. */
const PACK_READS = 40_000, ACCOUNT_READS = 500;
const view = (p: Pack) => ({ id: p.id, name: p.name, version: p.version, channel: p.channel, size: p.size, sha256: p.sha256, license: p.license, notes: p.notes, published_at: p.published_at, path: '/v1/packs/' + p.name });
const channelOf = (q: URLSearchParams): string => (q.get('channel') === 'beta' ? 'beta' : 'stable');
const NEWEST = "SELECT * FROM packs WHERE status='published' AND (channel='stable' OR ?1='beta')";

export async function listPacks(e: Env, q: URLSearchParams): Promise<{ part_size: number; items: ReturnType<typeof view>[] }> {
  const seen = new Map<string, Pack>(); for (const p of await db.all<Pack>(e, NEWEST + ' ORDER BY name,version DESC LIMIT 100', channelOf(q))) if (!seen.has(p.name)) seen.set(p.name, p); return { part_size: PART, items: [...seen.values()].map(view) };
}
/** Com sha256, o aparelho recebe exatamente o arquivo que o aplicativo dele conhece, mesmo que já exista um mais novo. */
async function find(e: Env, name: string, q: URLSearchParams): Promise<Pack> {
  const sha = q.get('sha256') ?? '', p = await db.one<Pack>(e, NEWEST + ' AND name=?2 AND (?3=\'\' OR sha256=?3) ORDER BY version DESC LIMIT 1', channelOf(q), name, sha); if (!p) throw new ApiError('not_found', 'Este pacote não está disponível.'); return p;
}
export const packPieces = async (e: Env, name: string, q: URLSearchParams) => { const p = await find(e, name, q); return { name: p.name, version: p.version, size: p.size, sha256: p.sha256, part_size: PART, hashes: hashes(p) }; };
export async function downloadPack(e: Env, account: string, name: string, q: URLSearchParams, r: Request): Promise<Response> {
  const p = await find(e, name, q), headers: Record<string, string> = { ...BASE_HEADERS, 'content-type': 'application/octet-stream', etag: `"${p.sha256}"`, 'accept-ranges': 'bytes', 'cache-control': 'private, no-cache', 'x-pack-version': String(p.version), 'content-disposition': `attachment; filename="${p.name}-${p.version}.pack"` };
  if (etagged(r, p.sha256)) return new Response(null, { status: 304, headers }); const at = rangeOf(r, p); if (!at) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${p.size}` } });
  const n = Math.floor(at.to / PART) - Math.floor(at.from / PART) + 1, tomorrow = 86_400 - (now() % 86_400);
  if (!(await take(e, 'pack:' + account, ACCOUNT_READS, n))) throw new ApiError('quota_exhausted', 'Você já baixou pacotes demais hoje. Tente de novo amanhã.', tomorrow);
  if (!(await take(e, 'packs', PACK_READS, n))) throw new ApiError('quota_exhausted', 'O limite de downloads de hoje acabou. Tente de novo amanhã.', tomorrow);
  const res = await body(e, p, at, headers); if (!at.from) await db.run(e, 'UPDATE packs SET downloads=downloads+1 WHERE id=?', p.id); return res;
}

/** Quem publica: o computador que assina ou o fluxo aprovado do repositório no GitHub Actions, que só alcança o canal do próprio ramo. */
export async function packer(e: Env, r: Request): Promise<{ actor: string; channel: string | null }> {
  if (/^Bearer nxp_/.test(r.headers.get('authorization') ?? '')) return { actor: 'assinador ' + (await publisher(e, r)).name, channel: null };
  const from = await origin(e, r); if (!from.platforms.some((x) => x === 'android' || x === 'pack')) throw new ApiError('forbidden'); return { actor: 'github ' + from.commit.slice(0, 12), channel: from.channel };
}
type Packer = Awaited<ReturnType<typeof packer>>;
const load = async (e: Env, by: Packer, id: string): Promise<Pack> => { const p = await db.one<Pack>(e, 'SELECT * FROM packs WHERE id=?', id); if (!p) throw new ApiError('not_found'); if (by.channel && by.channel !== p.channel) throw new ApiError('forbidden'); return p; };
export async function beginPack(e: Env, by: Packer, b: { name: string; version: number; channel: 'stable' | 'beta'; size: number; sha256: string; license: string; notes?: string; hashes: string[] }): Promise<{ id: string; part_size: number; have: number[] }> {
  if (by.channel && by.channel !== b.channel) throw new ApiError('forbidden', 'Este ramo não publica neste canal.'); if (b.hashes.length !== Math.ceil(b.size / PART)) throw new ApiError('invalid_request', 'A lista de somas não tem um valor por pedaço.');
  if (await db.one(e, "SELECT 1 FROM packs WHERE name=? AND channel=? AND status='published' AND version>=?", b.name, b.channel, b.version)) throw new ApiError('conflict', 'Já existe uma versão igual ou mais nova deste pacote.');
  const known = await makeRoom(e, { ...b, platform: 'pack' }), have = b.hashes.flatMap((h, i) => known.has(h) ? [i] : []), id = randomId('pk_', 12);
  await db.run(e, "INSERT INTO packs(id,name,version,channel,size,sha256,license,notes,parts,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,'uploading',?)", id, b.name, b.version, b.channel, b.size, b.sha256, b.license, b.notes ?? '', JSON.stringify({ h: b.hashes, got: Object.fromEntries(have.map((i) => [i, 1])) }), now());
  return { id, part_size: PART, have };
}
export async function putPackPart(e: Env, by: Packer, id: string, part: string | null, r: Request): Promise<{ ok: true }> { const p = await load(e, by, id); await putChunk(e, 'packs', p, part, r); return { ok: true }; }
/** Quanto se soma por pedido: um oitavo de pedaço cabe nos 10 ms gratuitos mesmo na primeira vez, quando o código ainda está frio. Múltiplo de 64. */
const STEP = 256 * 1024;
interface Sum { at: number; s: number[]; ok?: 1 }
const summed = (p: Pack): Sum => (JSON.parse(p.parts) as { sum?: Sum }).sum ?? { at: 0, s: [] };
const whole = (p: Pack): boolean => Object.keys((JSON.parse(p.parts) as { got: object }).got).length === hashes(p).length;
/** Uma etapa da soma do arquivo inteiro. Quem publica repete até {@code done}. Se a soma final não for a anunciada, o envio é apagado e a mesma versão pode ser enviada de novo. */
async function verifyPack(e: Env, p: Pack): Promise<{ checked: number; size: number; done: boolean }> {
  if (p.status !== 'uploading' || !whole(p)) throw new ApiError('conflict', 'O envio ainda não terminou.'); const { at, s, ok } = summed(p); if (ok) return { checked: p.size, size: p.size, done: true };
  const b = await piece(e, p, Math.floor(at / PART)), part = b.subarray(at % PART, at % PART + STEP), next = at + part.length, last = next >= p.size, r = digestStep(at ? s : null, part, last ? p.size : undefined);
  if (last && r !== p.sha256) { await erase(e, 'packs', p); throw new ApiError('invalid_request', 'A soma do arquivo inteiro não é a anunciada. O envio foi apagado: envie de novo.'); }
  // Dois pedidos na mesma etapa chegam ao mesmo valor: o segundo não grava por cima do que já andou.
  await db.run(e, "UPDATE packs SET parts=json_set(parts,'$.sum',json(?2)) WHERE id=?1 AND status='uploading' AND COALESCE(json_extract(parts,'$.sum.at'),0)=?3", p.id, JSON.stringify(last ? { at: next, s: [], ok: 1 } : { at: next, s: r }), at); return { checked: next, size: p.size, done: last };
}
export async function changePack(e: Env, by: Packer, id: string, action: 'publish' | 'discard' | 'withdraw' | 'verify') {
  const p = await load(e, by, id); if (action === 'verify') return verifyPack(e, p);
  if (action === 'discard') { if (p.status === 'published') throw new ApiError('conflict', 'Retire o pacote antes de apagar.'); await erase(e, 'packs', p); return { ok: true }; }
  if (action === 'withdraw') { if (!(await db.all(e, "UPDATE packs SET status='withdrawn' WHERE id=? AND status='published' RETURNING id", id)).length) throw new ApiError('conflict', 'Só um pacote publicado pode ser retirado.'); await audit(e, by.actor, 'retirar pacote', `${p.name} ${p.version}`, p.sha256); return { ok: true }; }
  if (p.status === 'published') return { ok: true, pack: view(p) };   // a primeira resposta se perdeu e quem publica repetiu
  if (p.status !== 'uploading' || !whole(p)) throw new ApiError('conflict', 'O envio ainda não terminou.'); if (!summed(p).ok) throw new ApiError('conflict', 'Falta terminar a conferência do arquivo inteiro: repita "verify" até o fim.');
  const ok = await db.all(e, "UPDATE packs SET status='published',published_at=?2 WHERE id=?1 AND status='uploading' AND NOT EXISTS (SELECT 1 FROM packs x WHERE x.name=?3 AND x.channel=?4 AND x.status='published' AND x.version>=?5) RETURNING id", id, now(), p.name, p.channel, p.version);
  if (!ok.length) throw new ApiError('conflict', 'Já existe uma versão igual ou mais nova deste pacote.'); await audit(e, by.actor, 'publicar pacote', `${p.name} ${p.version}`, p.sha256);
  for (const old of await db.all<Pack>(e, "SELECT * FROM packs WHERE name=? AND channel=? AND status<>'uploading' ORDER BY version DESC LIMIT 20 OFFSET ?", p.name, p.channel, KEEP)) await erase(e, 'packs', old);
  return { ok: true, pack: view({ ...p, published_at: now() }) };
}
export const ownerPacks = async (e: Env) => ({ items: (await db.all<Pack>(e, 'SELECT * FROM packs ORDER BY created_at DESC LIMIT 50')).map((p) => ({ ...view(p), status: p.status, downloads: p.downloads })), reads_today: (await db.one<{ used: number }>(e, "SELECT used FROM quota WHERE bucket='packs' AND win=?", today()))?.used ?? 0, reads_limit: PACK_READS });
