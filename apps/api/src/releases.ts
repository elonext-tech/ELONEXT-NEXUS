import { desktopCode, readApk, type ApkInfo } from '@nexus/core';
import { randomId, sha256 } from './crypto.ts';
import { db, now, type Env, type KV } from './env.ts';
import { ApiError, BASE_HEADERS } from './http.ts';
import { audit, take } from './limits.ts';
/** Do Workers: informa o tamanho exato, para o aparelho mostrar o progresso e notar um corte. */
declare const FixedLengthStream: new (n: number) => TransformStream<Uint8Array, Uint8Array>;
/** Pedaços de 2 MB: cabem no KV gratuito e no tempo de processamento gratuito, que não permitiria somar o arquivo inteiro de uma vez. */
export const PART = 2 << 20;
/** O KV gratuito guarda 1 GB ao todo e serve também a outras partes da central: ROOM é o que as versões podem ocupar. */
const ROOM = 850e6;
/**
 * Pedaço igual é guardado uma vez só: os modelos ocupam quase todo o APK e não mudam de uma versão para a outra. `h` são as somas de cada
 * pedaço, na ordem, e `got` os que já chegaram. Versão antiga tem só a lista dos que chegaram, com o arquivo guardado por versão.
 */
interface Parts { h: string[]; got: Record<string, 1> }
/** O que versões e pacotes de dados têm em comum: um arquivo em pedaços. */
export interface Stored { id: string; size: number; sha256: string; parts: string }
const parts = (r: { parts: string }): Parts | number[] => JSON.parse(r.parts);
export const hashes = (r: { parts: string }): string[] => { const p = parts(r); return Array.isArray(p) ? [] : p.h; };
const arrived = (r: { parts: string }): number => { const p = parts(r); return Array.isArray(p) ? p.length : Object.keys(p.got).length; };
/** Certificado aceito para cada pacote. É público: está dentro de todo APK. Outro certificado não atualiza o aplicativo instalado. */
const CERTS = 'tech.elonext.ai=83d622d4d5dfe863a9df56ed645c404360606044a9af91d621c85b1aa7cf79a5,tech.elonext.ai.homologacao=fbadd5b3231cad41519cdf119d9ddf2aef961229a377e3783e8ed265537b6aff';
const MAIN = 'tech.elonext.ai', TEST = MAIN + '.homologacao', DESKTOP = 'tech.elonext.nexus', DESKTOP_TEST = DESKTOP + '.teste';
/** Pacote de cada compilação. No Android e no Windows, a do ramo de teste é outro aplicativo. O ELONEXT oficial do Android sai primeiro no Beta, só para a conta de teste, e o mesmo arquivo passa ao Stable quando o dono promove. */
export const packageOf = (platform: string, channel: string): string => (platform === 'android' ? channel === 'beta' ? TEST : MAIN : platform === 'windows' && channel === 'beta' ? DESKTOP_TEST : DESKTOP);
const trial = (pack: string): boolean => pack === TEST || pack === DESKTOP_TEST;
/** O ELONEXT oficial que ainda não foi para todos: só a conta de teste sabe que ele existe. */
const early = (r: Row): boolean => r.package === MAIN && r.channel === 'beta';
/** O que vem do computador que assina: o oficial do Android nunca vai direto para todos. */
export const firstTo = (b: { platform: string; channel: string }): string => (b.platform === 'android' ? 'beta' : b.channel);
const KEEP = 2, TYPES: Record<string, [string, string]> = { android: ['apk', 'application/vnd.android.package-archive'], windows: ['exe', 'application/octet-stream'], linux: ['deb', 'application/octet-stream'], macos: ['dmg', 'application/octet-stream'] };
interface Row { id: string; platform: string; package: string; channel: string; version_code: number; version_name: string; size: number; sha256: string; cert_sha256: string; min_sdk: number; abis: string; notes: string; parts: string; status: string; downloads: number; created_at: number; published_at: number | null }
const store = (e: Env): KV => { if (!e.HOT) throw new ApiError('unavailable', 'O armazenamento das versões não está ligado.'); return e.HOT; }, key = (v: Stored, i: number): string => { const h = hashes(v)[i]; return h ? 'chunk:' + h : `release:${v.id}:${i}`; }, count = (r: { size: number }): number => Math.ceil(r.size / PART);
const load = async (e: Env, id: string): Promise<Row> => { const r = await db.one<Row>(e, 'SELECT * FROM releases WHERE id=?', id); if (!r) throw new ApiError('not_found'); return r; };
export async function piece(e: Env, v: Stored, i: number): Promise<Uint8Array<ArrayBuffer>> { const b = await store(e).get(key(v, i), { type: 'arrayBuffer' }); if (!b) throw new ApiError('unavailable', 'O arquivo guardado está incompleto.'); return new Uint8Array(b); }
const view = (r: Row) => ({ id: r.id, platform: r.platform, package: r.package, channel: r.channel, version_code: r.version_code, version_name: r.version_name, size: r.size, sha256: r.sha256, cert_sha256: r.cert_sha256, min_sdk: r.min_sdk, abis: JSON.parse(r.abis) as string[], notes: r.notes, published_at: r.published_at, path: '/v1/updates/' + r.id });

/** A versão mais nova que serve no aparelho. Quem está no Beta também recebe a Stable quando ela for mais nova. */
export async function latest(e: Env, q: URLSearchParams, tester = false): Promise<{ update: ReturnType<typeof view> | null }> {
  const platform = q.get('platform') ?? 'android', pack = q.get('package') ?? (platform === 'android' ? MAIN : DESKTOP), n = (k: string): number => { const v = Number(q.get(k) ?? 0); if (!Number.isSafeInteger(v) || v < 0) throw new ApiError('invalid_request', k + ' inválido.'); return v; }, code = n('version_code'), sdk = n('sdk'), abi = (q.get('abi') ?? '').split(',').filter(Boolean);
  if (!TYPES[platform]) throw new ApiError('invalid_request', 'platform inválido.');
  const rows = await db.all<Row>(e, "SELECT * FROM releases WHERE platform=? AND package=? AND status='published' AND version_code>? AND (channel='stable' OR ?='beta') ORDER BY version_code DESC LIMIT 10", platform, pack, code, pack === MAIN ? (tester ? 'beta' : 'stable') : q.get('channel') ?? 'stable');
  const fit = rows.find((r) => { const has = JSON.parse(r.abis) as string[]; return (!sdk || r.min_sdk <= sdk) && (!abi.length || !has.length || abi.some((a) => has.includes(a))); }); return { update: fit ? view(fit) : null };
}

/** O que qualquer pessoa pode ver e baixar. Beta e pacote de teste só saem para o painel e para aparelho ligado a uma conta. */
const open = (r: Row): boolean => r.status === 'published' && r.channel === 'stable' && !trial(r.package);
/** Pedaços por dia. O KV gratuito lê 100 mil: 50 mil para as versões, uns 2.200 downloads do APK, e o resto fica para os pacotes e o uso. Cada endereço, uns 40. */
const PERSON = 900, EVERYONE = 50_000;
/** Entrega inteira ou a partir de um ponto. If-Range com outra soma recomeça: juntar metades de versões diferentes daria um arquivo quebrado. */
export async function download(e: Env, who: string | null, id: string, r: Request, anyone = false, tester = who === null): Promise<Response> {
  const v = await load(e, id); if (anyone ? !open(v) : v.status !== 'published' || early(v) && !tester) throw new ApiError('not_found');
  const [ext, type] = TYPES[v.platform]!, headers: Record<string, string> = { ...BASE_HEADERS, 'content-type': type, etag: `"${v.sha256}"`, 'accept-ranges': 'bytes', 'content-disposition': `attachment; filename="ELONEXT${trial(v.package) ? '-TESTE' : ''}.${ext}"` };
  const at = rangeOf(r, v); if (!at) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${v.size}` } });
  // Conta por pedaço lido: retomar um download cortado gasta só o que falta. A ordem protege o teto do dia: versão que não existe, trecho inválido e endereço que já passou do limite não gastam os downloads de todos.
  const n = Math.floor(at.to / PART) - Math.floor(at.from / PART) + 1, all = Math.ceil(v.size / PART); if (who && !(await take(e, 'dl:' + who, Math.max(PERSON, 3 * all), n))) throw new ApiError('rate_limited', '', 3600);
  if (!(await take(e, 'dl-all', EVERYONE, n))) throw new ApiError('quota_exhausted', 'O limite de downloads de hoje acabou. Tente de novo amanhã.', 86_400 - (now() % 86_400));
  if (!at.from && who) await db.run(e, 'UPDATE releases SET downloads=downloads+1 WHERE id=?', id); return body(e, v, at, headers);
}
export interface Span { from: number; to: number; partial: boolean }
export const etagged = (r: Request, sha: string): boolean => !r.headers.has('range') && (r.headers.get('if-none-match') ?? '').split(',').some((x) => x.trim().replace(/^W\//, '') === `"${sha}"`);
/** O trecho pedido, ou null quando ele não existe no arquivo. */
export function rangeOf(r: Request, v: Stored): Span | null {
  const asked = r.headers.get('range'), since = r.headers.get('if-range'), m = asked && (!since || since === `"${v.sha256}"`) ? /^bytes=(\d+)-(\d*)$/.exec(asked) : null, from = m ? Number(m[1]) : 0, to = m?.[2] ? Math.min(Number(m[2]), v.size - 1) : v.size - 1;
  return from >= v.size || to < from ? null : { from, to, partial: !!m };
}
export async function body(e: Env, v: Stored, { from, to, partial }: Span, headers: Record<string, string>): Promise<Response> {
  let at = from; const first = await piece(e, v, Math.floor(at / PART));   // sem o arquivo, o erro sai antes do cabeçalho de sucesso
  const out = new ReadableStream<Uint8Array>({ async pull(out) { const i = Math.floor(at / PART), b = i === Math.floor(from / PART) ? first : await piece(e, v, i), end = Math.min(b.length, to + 1 - i * PART); out.enqueue(b.slice(at - i * PART, end)); at = i * PART + end; if (at > to) out.close(); } });
  return new Response(out.pipeThrough(new FixedLengthStream(to - from + 1)), { status: partial ? 206 : 200, headers: { ...headers, ...(partial ? { 'content-range': `bytes ${from}-${to}/${v.size}` } : {}) } });
}

/**
 * O que está publicado, para a página oficial: só Stable, nada do pacote de teste, de quem baixou nem de envios em andamento.
 * `last_codes` é o maior número já usado por pacote, em qualquer canal e mesmo que retirado: quem compila escolhe um maior sem ver a versão de teste.
 */
export const published = async (e: Env) => ({
  items: (await db.all<Row>(e, "SELECT * FROM releases WHERE status='published' AND channel='stable' AND package IN (?,?) ORDER BY published_at DESC,version_code DESC LIMIT 20", MAIN, DESKTOP)).map(view),
  last_codes: Object.fromEntries((await db.all<{ package: string; code: number }>(e, "SELECT package,MAX(version_code) code FROM releases WHERE status<>'uploading' GROUP BY package ORDER BY package")).map((r) => [r.package, r.code])),
});
/** As somas de cada pedaço: o aparelho reaproveita os que já tem instalados e baixa só os outros. */
export async function pieces(e: Env, id: string, anyone: boolean, tester = false): Promise<{ size: number; sha256: string; part_size: number; hashes: string[] }> { const v = await load(e, id); if (anyone ? !open(v) : v.status !== 'published' || early(v) && !tester) throw new ApiError('not_found'); return { size: v.size, sha256: v.sha256, part_size: PART, hashes: hashes(v) }; }
export const listReleases = async (e: Env) => ({ certs: Object.fromEntries((e.ANDROID_CERTS || CERTS).split(',').map((x) => x.split('='))), items: (await db.all<Row>(e, 'SELECT * FROM releases ORDER BY created_at DESC,version_code DESC LIMIT 50')).map((r) => ({ ...view(r), status: r.status, downloads: r.downloads, created_at: r.created_at })) });
export async function begin(e: Env, b: { platform: string; channel: string; size: number; sha256: string; notes?: string; version_name?: string; hashes?: string[] }): Promise<{ id: string; part_size: number; have: number[] }> {
  store(e); if (b.platform !== 'android' && !b.version_name) throw new ApiError('invalid_request', 'Informe a versão do instalador, como 0.2.0.');
  if (b.hashes && b.hashes.length !== count(b)) throw new ApiError('invalid_request', 'A lista de somas não tem um valor por pedaço.');
  const known = await makeRoom(e, b), have = (b.hashes ?? []).flatMap((h, i) => known.has(h) ? [i] : []);
  const id = randomId('rl_', 12), desk = b.platform !== 'android';
  await db.run(e, "INSERT INTO releases(id,platform,package,channel,version_code,version_name,size,sha256,notes,parts,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,'uploading',?)", id, b.platform, desk ? packageOf(b.platform, b.channel) : '', b.channel, desk ? desktopCode(b.version_name!) : 0, desk ? b.version_name! : '', b.size, b.sha256, b.notes ?? '', b.hashes ? JSON.stringify({ h: b.hashes, got: Object.fromEntries(have.map((i) => [i, 1])) }) : '[]', now());
  return { id, part_size: PART, have };
}
interface Kept extends Stored { kind: Table; platform: string; grp: string; ver: number; status: string; created_at: number }
type Table = 'releases' | 'packs';
const KEPT = "SELECT 'releases' kind,id,size,sha256,parts,platform,package||channel grp,version_code ver,status,created_at FROM releases UNION ALL SELECT 'packs',id,size,sha256,parts,'pack',name||channel,version,status,created_at FROM packs";
/**
 * Versões e pacotes dividem o mesmo espaço. Sem lugar para o que chega, sai o mais antigo da mesma plataforma; o publicado mais novo de cada canal e de cada
 * pacote nunca sai por isso.
 */
export async function makeRoom(e: Env, b: { size: number; platform: string; hashes?: string[] }): Promise<Set<string>> {
  let all = await db.all<Kept>(e, KEPT + ' ORDER BY created_at'); const newest = new Map<string, Kept>();
  const known = () => new Set(all.filter((r) => r.status !== 'uploading').flatMap(hashes));   // só o que já foi conferido inteiro
  const full = () => new Set([...all.flatMap(hashes), ...(b.hashes ?? [])]).size * PART + all.reduce((t, r) => t + (hashes(r).length ? 0 : r.size), 0) + (b.hashes ? 0 : b.size) > ROOM;
  for (const r of all) { const k = r.kind + r.grp; if (r.status === 'published' && r.ver >= (newest.get(k)?.ver ?? 0)) newest.set(k, r); } const stay = new Set(newest.values());
  for (const r of [...all]) { if (!full()) return known(); if (r.platform !== b.platform || r.status === 'uploading' || stay.has(r)) continue; await erase(e, r.kind, r); all = all.filter((x) => x !== r); }
  if (full()) throw new ApiError('conflict', 'O que já está guardado ocupa o espaço gratuito. Apague um envio incompleto ou um pacote antes de enviar este.');
  return known();
}
export async function putPart(e: Env, id: string, part: string | null, r: Request): Promise<{ ok: true }> {
  await putChunk(e, 'releases', await load(e, id), part, r); return { ok: true };
}
export async function putChunk(e: Env, table: Table, v: Stored & { status: string }, part: string | null, r: Request): Promise<void> {
  const i = Number(part), want = i === count(v) - 1 ? v.size - i * PART : PART; if (v.status !== 'uploading') throw new ApiError('conflict', 'Este envio já foi fechado.'); if (!part || !Number.isSafeInteger(i) || i < 0 || i >= count(v)) throw new ApiError('invalid_request', 'Pedaço inexistente.');
  if (Number(r.headers.get('content-length')) !== want) throw new ApiError('invalid_request', 'Tamanho diferente do anunciado.');
  const b = await r.arrayBuffer(), sum = await sha256(b), told = hashes(v)[i]; if (b.byteLength !== want || sum !== r.headers.get('x-sha256') || told && told !== sum) throw new ApiError('invalid_request', 'O pedaço chegou diferente: a soma não confere.');
  await store(e).put(key(v, i), b); if (told) return void (await db.run(e, `UPDATE ${table} SET parts=json_set(parts,'$.got."'||?2||'"',1) WHERE id=?1`, v.id, i));
  await db.run(e, "UPDATE releases SET parts=(SELECT json_group_array(value) FROM (SELECT value FROM json_each(parts) UNION SELECT ?2)) WHERE id=?1", v.id, i);
}
export async function changeRelease(e: Env, id: string, action: 'publish' | 'withdraw' | 'discard' | 'promote', actor = 'administrador') {
  const v = await load(e, id);
  if (action === 'withdraw') { if (v.status !== 'published') throw new ApiError('conflict', 'Só uma versão publicada pode ser retirada.'); await db.run(e, "UPDATE releases SET status='withdrawn' WHERE id=?", id); await audit(e, 'administrador', 'retirar versão', v.version_name, v.sha256); return { ok: true }; }
  if (action === 'promote') {   // o mesmo arquivo, já provado no Beta: nada é enviado de novo
    // Beta do Windows de antes da separação também fica de fora: não passou pela conferência de assinatura do Stable.
    if (trial(v.package) || v.package !== MAIN && packageOf(v.platform, 'beta') !== packageOf(v.platform, 'stable')) throw new ApiError('invalid_request', 'O ELONEXT TESTE não vira a versão oficial: é outro aplicativo. Publique o ELONEXT no canal Stable.');
    const ok = await db.all(e, "UPDATE releases SET channel='stable',published_at=?2 WHERE id=?1 AND status='published' AND channel='beta' AND NOT EXISTS (SELECT 1 FROM releases x WHERE x.platform=?3 AND x.package=?4 AND x.channel='stable' AND x.status='published' AND x.version_code>=?5) RETURNING id", id, now(), v.platform, v.package, v.version_code);
    if (!ok.length) throw new ApiError('conflict', 'Só uma versão Beta publicada, mais nova que a Stable, pode ser promovida.'); await audit(e, actor, 'promover versão', v.version_name, v.sha256); return { ok: true };
  }
  if (action === 'discard') { if (v.status === 'published') throw new ApiError('conflict', 'Retire a versão antes de apagar.'); await erase(e, 'releases', v); return { ok: true }; }
  if (v.status !== 'uploading' || arrived(v) !== count(v)) throw new ApiError('conflict', 'O envio ainda não terminou.');
  if (v.platform === 'android') Object.assign(v, await inspect(e, v));
  // Uma só instrução: duas publicações ao mesmo tempo não deixam passar a versão menor.
  const ok = await db.all(e, "UPDATE releases SET status='published',published_at=?2,package=?3,version_code=?4,version_name=?5,cert_sha256=?6,min_sdk=?7,abis=?8 WHERE id=?1 AND NOT EXISTS (SELECT 1 FROM releases x WHERE x.platform=?9 AND x.package=?3 AND x.channel=?10 AND x.status='published' AND x.version_code>=?4) RETURNING id", id, now(), v.package, v.version_code, v.version_name, v.cert_sha256, v.min_sdk, v.abis, v.platform, v.channel);
  if (!ok.length) throw new ApiError('conflict', `Já existe uma versão igual ou mais nova que ${v.version_name || v.version_code} neste canal.`);
  await audit(e, actor, 'publicar versão', `${v.package} ${v.version_name}`, v.sha256);
  for (const old of await db.all<Row>(e, "SELECT * FROM releases WHERE platform=? AND package=? AND channel=? AND status<>'uploading' ORDER BY version_code DESC LIMIT 20 OFFSET ?", v.platform, v.package, v.channel, KEEP)) await erase(e, 'releases', old);
  return { ok: true, release: view(await load(e, id)) };
}
export async function erase(e: Env, table: Table, v: Stored): Promise<void> {
  const mine = hashes(v), others = mine.length ? new Set((await db.all<Stored>(e, 'SELECT parts FROM releases WHERE id<>?1 UNION ALL SELECT parts FROM packs WHERE id<>?1', v.id)).flatMap(hashes)) : new Set<string>();
  await Promise.all((mine.length ? [...new Set(mine)].filter((h) => !others.has(h)).map((h) => 'chunk:' + h) : Array.from({ length: count(v) }, (_, i) => key(v, i))).map((k) => store(e).delete(k)));
  await db.run(e, `DELETE FROM ${table} WHERE id=?`, v.id);
}
/** Envio abandonado ocupa espaço da cota: sai depois de um dia. */
export async function dropAbandoned(e: Env): Promise<number> { if (!e.HOT) return 0; const old = await db.all<Kept>(e, `SELECT * FROM (${KEPT}) WHERE status='uploading' AND created_at<? LIMIT 5`, now() - 86_400); for (const v of old) await erase(e, v.kind, v); return old.length; }

async function inspect(e: Env, v: Row): Promise<Partial<Row>> {
  const kept = new Map<number, Uint8Array<ArrayBuffer>>(), part = async (i: number) => { let b = kept.get(i); if (!b) { if (kept.size > 4) kept.clear(); kept.set(i, (b = await piece(e, v, i))); } return b; }; let a: ApkInfo;
  const read = async (at: number, n: number) => { const out = new Uint8Array(n); for (let p = at; p < at + n;) { const i = Math.floor(p / PART), b = await part(i), s = b.subarray(p - i * PART, Math.min(b.length, at + n - i * PART)); out.set(s, p - at); p += s.length; } return out; };
  try { a = await readApk(read, v.size); } catch (x) { if (x instanceof ApiError) throw x; throw new ApiError('invalid_request', x instanceof Error ? x.message : 'APK inválido.'); }
  const wanted = new Map((e.ANDROID_CERTS || CERTS).split(',').map((x) => x.split('=') as [string, string])).get(a.package);
  if (!wanted) throw new ApiError('invalid_request', `O pacote ${a.package} não é do ELONEXT.`);
  if (a.package === TEST && v.channel !== 'beta') throw new ApiError('invalid_request', 'Este arquivo é o ELONEXT TESTE. Ele só pode ser publicado no canal Beta.');
  if (!a.certs.length) throw new ApiError('invalid_request', 'Este APK está sem assinatura. Assine com a chave oficial antes de publicar.');
  if (a.certs.length !== 1 || a.certs[0] !== wanted) throw new ApiError('invalid_request', 'O certificado não é o oficial: este APK não atualizaria o aplicativo instalado.'); if (a.debuggable && a.package === MAIN) throw new ApiError('invalid_request', 'Este APK é de depuração. Publique a versão release.');
  return { package: a.package, version_code: a.version_code, version_name: a.version_name, cert_sha256: a.certs[0]!, min_sdk: a.min_sdk, abis: JSON.stringify(a.abis) };
}
