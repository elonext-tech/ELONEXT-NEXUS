import { openapi } from '@nexus/contracts';
import { clip, secured } from '@nexus/core';
import { capabilities, changeKnowledge, knowledgeItem, knowledgeStatus, listKnowledge, overview, providersView } from './admin.ts';
import { appCheck } from './appcheck.ts';
import { firebaseNames, stored, webConfig, withAppId } from './firebase.ts';
import { transcribe } from './transcribe.ts';
import { beginPack, changePack, downloadPack, listPacks, ownerPacks, packPieces, packer, putPackPart } from './packs.ts';
import { ask, checkFiles, instant, type Answer, type AskRequest } from './ask.ts';
import { ADMIN_COOKIE, COOKIE, address, network, DESKTOP_ORIGINS, admin, adminGoogle, adminLogin, confirm, confirmed, cookie, firebaseUid, linkCode, linkFirebase, principal, register, setCookie, type Principal, type Register, type Settings } from './auth.ts';
import { randomId, sha256 } from './crypto.ts';
import { db, metered, now, type Ctx, type Env } from './env.ts';
import { listReviews, resolveReview } from './review.ts';
import { feedback } from './feedback.ts';
import { ApiError, BASE_HEADERS, json, problem, readBody } from './http.ts';
import { ingest, safeBody, search, type NewItem } from './knowledge.ts';
import { audit, burst, count, flags, flush, latencyBucket, limitOf, setFlag, take, takeAsk } from './limits.ts';
import { diagnose, diagnostics } from './diagnostics.ts';
import { advance, homologation, homologationOpen } from './homologation.ts';
import { exportPage, maintain, restore } from './maintenance.ts';
import { changeOperation, createOperation, listOperations } from './operations.ts';
import { begin, changeRelease, download, latest, listReleases, pieces, published, putPart } from './releases.ts';
import { announce, attested, buildPart, origin, pending, putBuildPart, type Build } from './builds.ts';
import { changePublisher, pair, publisher, publishers } from './publisher.ts';
import { Trace, changeAccount, listAccounts, live, liveNode, rolesIn, watched } from './live.ts';
import { listReports, saveReport } from './reports.ts';
import { turso } from './turso.ts';
import { deleteAccount, exportAccount, sync } from './sync.ts';

interface Call { e: Env; r: Request; ctx: Ctx; url: URL; id: string }
type Handler = (c: Call) => Promise<Response>;
const VERSION = '0.1.0', KB = 1024, SESSION = 180 * 86_400;

async function allowAsk(c: Call, who: Principal, f: Record<string, string>): Promise<void> {
  if (f['ask.enabled'] === 'off') throw new ApiError('unavailable', 'As perguntas estão desligadas no momento. Tente mais tarde.');
  if (who.platform !== 'web') await appCheck(c.e, f, c.r, who.platform);
  const passed = await takeAsk(c.e, who.accountId, limitOf(f, 'ask_per_minute'), limitOf(f, 'ask_per_day'), limitOf(f, 'global_per_day'));
  if (passed === 'minute') throw new ApiError('rate_limited', '', 60 - (now() % 60)); if (passed === 'day') throw new ApiError('quota_exhausted', '', 86_400 - (now() % 86_400));
}
const measure = (c: Call, a: Answer): Promise<void> => count(c.e, ['route.' + a.route, 'ms.' + latencyBucket(a.latency_ms), ...(a.verified ? ['answer.verified'] : a.notice === 'unsourced' ? ['answer.unsourced'] : []), ...rolesIn(a)]);
/** Contadores e trajetos vão juntos, depois da resposta. Falhar aqui nunca derruba o pedido. */
const settle = async (e: Env): Promise<void> => { try { await flush(e, watched()); } catch { /* perde só a contagem */ } };

/** Acompanha o pedido do começo ao fim. A gravação do trajeto fica para depois da resposta. */
async function traced(c: Call, who: Principal, run: () => Promise<Answer>): Promise<Answer> {
  const t = (who.trace = new Trace(c.e, who.accountId, who.platform)), end = t.hop('nexus');
  const close = (route: string | null, ok: boolean): void => c.ctx.waitUntil(t.end(route, ok).then(() => settle(c.e)));
  try { const a = await run(); end(); void measure(c, a); close(a.route, true); return a; } catch (x) { end(false); close(null, false); throw x; }
}
/** Mesma chave, mesma resposta por 24 horas. A chave é da conta, e um corpo diferente com a mesma chave é erro do cliente. {@code instant}: responder não gasta nem muda nada, então a reserva e a resposta são uma gravação só. */
async function once(c: Call, who: Principal, raw: string, run: () => Promise<unknown>, instant = false): Promise<Response> {
  const k = c.r.headers.get('idempotency-key'); if (!k) return json(await run());
  if (!/^[\w-]{1,64}$/.test(k)) throw new ApiError('invalid_request', 'Idempotency-Key inválida.');
  const key = `${who.accountId}|${c.url.pathname}|${k}`, hash = await sha256(raw), reply = (text: string, again = false) => new Response(text, { headers: { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', ...(again ? { 'idempotent-replay': 'true' } : {}) } });
  const ready = instant ? JSON.stringify(await run()) : null;
  if (!(await db.all(c.e, 'INSERT INTO replays(key,body_hash,response,expires_at) VALUES(?1,?2,?5,?3) ON CONFLICT(key) DO UPDATE SET body_hash=?2,response=?5,expires_at=?3 WHERE expires_at<?4 RETURNING expires_at', key, hash, now() + 86_400, now(), ready)).length) {
    const old = await db.one<{ body_hash: string; response: string | null }>(c.e, 'SELECT body_hash,response FROM replays WHERE key=?', key);
    if (old?.body_hash !== hash) throw new ApiError('conflict', 'Esta chave já foi usada com outro conteúdo.'); if (!old.response) throw new ApiError('conflict', 'O pedido original ainda está em andamento.', 2);
    return reply(old.response, true);
  }
  if (ready !== null) return reply(ready);
  try { const text = JSON.stringify(await run()); await db.run(c.e, 'UPDATE replays SET response=? WHERE key=?', text, key); return reply(text); }
  catch (x) { await db.run(c.e, 'DELETE FROM replays WHERE key=?', key); throw x; }
}

async function askStream(c: Call): Promise<Response> {
  const who = await principal(c.e, c.r), { body } = await readBody<AskRequest>(c.r, 'AskRequest', 1500 * KB), f = await flags(c.e); checkFiles(body.attachments); await allowAsk(c, who, f);
  const stop = new AbortController(), enc = new TextEncoder(), t0 = Date.now(); let open = true, begun = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(out) {
      const send = (event: string, data: unknown): void => { if (open) try { out.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { open = false; } };
      try { const a = await traced(c, who, () => ask(c.e, f, who, body, { status: (text) => send('status', { text }), delta: (text) => { if (!begun && text) { begun = true; void count(c.e, ['first.' + latencyBucket(Date.now() - t0)]); } send('delta', { text }); }, reset: () => send('replace', { text: '' }), signal: stop.signal })); send('done', a); }
      catch (x) { const p = x instanceof ApiError ? x : new ApiError('internal'); if (!stop.signal.aborted) { if (!(x instanceof ApiError)) log(c, x); send('error', { code: p.code, title: p.message, status: 500 }); } }
      if (open) { open = false; out.close(); }
    },
    cancel() { open = false; stop.abort(); },     // a pessoa cancelou: a chamada ao modelo para junto
  });
  return new Response(stream, { headers: { ...BASE_HEADERS, 'content-type': 'text/event-stream; charset=utf-8', 'x-accel-buffering': 'no' } });
}

const device = (h: (c: Call, who: Principal) => Promise<Response>): Handler => async (c) => h(c, await principal(c.e, c.r));
const owner = (h: Handler): Handler => async (c) => { await admin(c.e, c.r); return h(c); };
/** Ação sensível do painel: além de entrar, o código de 6 dígitos precisa ser recente. */
const sensitive = (h: Handler): Handler => async (c) => { await confirmed(c.e, c.r); return h(c); };
const signer = (h: (c: Call, name: string) => Promise<Response>): Handler => async (c) => h(c, (await publisher(c.e, c.r)).name);
const itemId = (c: Call): number => { const n = Number(c.id); if (!Number.isSafeInteger(n) || n < 1) throw new ApiError('not_found'); return n; };

const isPublic = ([k]: [string, unknown]): boolean => !/^\/admin|^Admin|^\/v1\/(?:publisher|builds)|^Publisher|^Build$/.test(k), PUBLIC_API = { ...openapi, paths: Object.fromEntries(Object.entries(openapi.paths).filter(isPublic)), components: { ...openapi.components, schemas: Object.fromEntries(Object.entries(openapi.components.schemas).filter(isPublic)) } };
const ROUTES: Record<string, Record<string, Handler>> = {
  '/v1/health': { GET: async (c) => { let ok = false; try { ok = !!(await db.one(c.e, 'SELECT 1')); } catch { /* informado abaixo */ } return json({ status: ok ? 'ok' : 'degraded', database: ok ? 'ok' : 'indisponível', time: now() }); } },
  '/v1/version': { GET: async (c) => json({ service: 'elonext-nexus', version: c.e.APP_VERSION ?? VERSION, contract: openapi.info.version, supported: ['v1'] }) },
  '/v1/capabilities': { GET: async (c) => json(capabilities(c.e, await flags(c.e))) },
  '/v1/config': { GET: async (c) => json(webConfig(await withAppId(c.e))) },
  '/v1/homologation': { GET: async (c) => { if (!(await homologationOpen(c.e, await flags(c.e)))) await admin(c.e, c.r); return json(await homologation(c.e)); } },
  '/v1/openapi.json': { GET: async () => json(PUBLIC_API) },
  '/v1/devices/register': { POST: async (c) => {
    const { body } = await readBody<Register>(c.r, 'RegisterRequest', 8 * KB); const d = await register(c.e, c.r, body); if (!body.cookie) return json(d);
    if (c.r.headers.get('origin') !== c.url.origin) throw new ApiError('forbidden', 'Origem não permitida.');
    return json({ device_id: d.device_id, account_id: d.account_id }, { 'set-cookie': setCookie(COOKIE, d.token, SESSION) });
  } },
  '/v1/devices/link': { POST: device(async (c, who) => json(await linkCode(c.e, who))) },
  '/v1/devices': { GET: device(async (c, who) => json({ current: who.deviceId, items: await db.all(c.e, 'SELECT id,platform,app_version,name,created_at FROM devices WHERE account_id=?', who.accountId) })) },
  '/v1/devices/:id': { DELETE: device(async (c, who) => { if (!(await db.all(c.e, 'DELETE FROM devices WHERE id=? AND account_id=? RETURNING id', c.id, who.accountId)).length) throw new ApiError('not_found'); return json({ ok: true }); }) },
  '/v1/ask': { POST: device(async (c, who) => { const { body, raw } = await readBody<AskRequest>(c.r, 'AskRequest', 1500 * KB), f = await flags(c.e); checkFiles(body.attachments); await allowAsk(c, who, f); return once(c, who, raw, async () => { return traced(c, who, () => ask(c.e, f, who, body)); }, instant(body)); }) },
  '/v1/ask/stream': { POST: askStream },
  '/v1/transcribe': { POST: device(async (c, who) => { const t = (who.trace = new Trace(c.e, who.accountId, who.platform)), end = t.hop('nexus'); let ok = false; try { const x = await transcribe(c.e, await flags(c.e), who, c.r); ok = true; return json(x); } finally { end(ok); if (t.hops.some((h) => h.node === 'voice')) c.ctx.waitUntil(t.end('voice', ok).then(() => settle(c.e))); } }) },
  '/v1/packs': { GET: device(async (c) => json(await listPacks(c.e, c.url.searchParams))) },
  '/v1/packs/:id': { GET: device((c, who) => downloadPack(c.e, who.accountId, c.id, c.url.searchParams, c.r)) },
  '/v1/packs/:id/pieces': { GET: device(async (c) => json(await packPieces(c.e, c.id, c.url.searchParams))) },
  '/v1/search': { POST: device(async (c, who) => {
    const { body: b } = await readBody<{ query: string; limit?: number; topic?: string; cursor?: string }>(c.r, 'SearchRequest', 8 * KB), f = await flags(c.e); await allowAsk(c, who, f);
    const limit = b.limit ?? 10, at = Number(b.cursor) || 0, hits = await search(c.e, f, b.query, limit, { offset: at, after: 'any', ...(b.topic ? { topic: b.topic } : {}) });
    return json({ items: hits.map((h) => ({ id: h.id, title: h.title, excerpt: clip(safeBody(h), 1000), url: h.url, source: h.source, license: h.license, topic: h.topic, confidence: h.stale ? Math.min(0.4, h.confidence) : h.confidence, verified_at: h.verified_at })), ...(hits.length === limit ? { next_cursor: String(at + limit) } : {}) });
  }) },
  '/v1/feedback': { POST: device(async (c, who) => { const { body, raw } = await readBody<any>(c.r, 'FeedbackRequest', 100 * KB); if (!(await take(c.e, 'fb:' + who.accountId, 100))) throw new ApiError('rate_limited', '', 3600); return once(c, who, raw, () => feedback(c.e, who, body)); }) },
  '/v1/sync': { POST: device(async (c, who) => { const { body, raw } = await readBody<any>(c.r, 'SyncRequest', 1000 * KB); if (!(await take(c.e, 'sync:' + who.accountId, 60, 1, 60))) throw new ApiError('rate_limited', '', 60); return once(c, who, raw, () => sync(c.e, who, body)); }) },
  '/v1/updates': { GET: device(async (c) => json(await latest(c.e, c.url.searchParams))) },
  '/v1/updates/:id': { GET: device((c, who) => download(c.e, who.accountId, c.id, c.r)) },
  // Página oficial: lista e arquivo sem conta. O limite por endereço e o total do dia protegem a cota gratuita de leitura.
  '/v1/updates/:id/pieces': { GET: async (c) => { const mine = !!c.r.headers.get('authorization') && !!(await principal(c.e, c.r)); return json(await pieces(c.e, c.id, !mine)); } },
  '/v1/downloads': { GET: async (c) => json(await published(c.e)) },
  '/v1/downloads/:id': { GET: async (c) => download(c.e, await address(c.r), c.id, c.r, true) },
  '/v1/publisher/pair': { POST: async (c) => { const { body } = await readBody<{ name: string }>(c.r, 'PublisherPair', KB); return json(await pair(c.e, c.r, body.name)); } },
  '/v1/publisher': { GET: async (c) => { const p = await publisher(c.e, c.r, true); return json({ ...p, ...(p.state === 'on' ? await pending(c.e, c.url.searchParams.get('platform') ?? 'android') : {}) }); } },
  '/v1/publisher/builds/:id': { GET: signer((c) => buildPart(c.e, c.id)) },
  '/v1/publisher/releases': { POST: signer(async (c) => json(await begin(c.e, (await readBody<any>(c.r, 'AdminRelease', 40 * KB)).body))) },
  '/v1/publisher/releases/:id': { PUT: signer(async (c) => json(await putPart(c.e, c.id, c.url.searchParams.get('part'), c.r))), POST: signer(async (c, who) => { const { action } = (await readBody<any>(c.r, 'PublisherAction', KB)).body; if (action === 'publish') await attested(c.e, c.id); return json(await changeRelease(c.e, c.id, action, 'assinador ' + who)); }) },
  '/v1/publisher/packs': { POST: async (c) => { const by = await packer(c.e, c.r); return json(await beginPack(c.e, by, (await readBody<any>(c.r, 'PublisherPack', 24 * KB)).body)); } },
  '/v1/publisher/packs/:id': { PUT: async (c) => json(await putPackPart(c.e, await packer(c.e, c.r), c.id, c.url.searchParams.get('part'), c.r)), POST: async (c) => { const by = await packer(c.e, c.r); return json(await changePack(c.e, by, c.id, (await readBody<any>(c.r, 'PublisherAction', KB)).body.action)); } },
  '/v1/builds': { POST: async (c) => { const from = await origin(c.e, c.r), { body } = await readBody<Build>(c.r, 'Build', 16 * KB); return json(await announce(c.e, from, body)); } },
  '/v1/builds/:id': { PUT: async (c) => { await origin(c.e, c.r); return json(await putBuildPart(c.e, c.id, c.r)); } },
  '/v1/operations': { GET: device(async (c, who) => json(await listOperations(c.e, who, Number(c.url.searchParams.get('since') ?? 0)))), POST: device(async (c, who) => json(await createOperation(c.e, who, (await readBody<any>(c.r, 'OperationRequest', 16 * KB)).body))) },
  '/v1/operations/:id': { POST: device(async (c, who) => json(await changeOperation(c.e, who, c.id, (await readBody<any>(c.r, 'OperationChange', 8 * KB)).body))) },
  '/v1/diagnostics': { POST: device(async (c, who) => json(await saveReport(c.e, who, (await readBody<any>(c.r, 'DiagnosticReport', 60 * KB)).body))) },
  '/v1/models': { GET: device(async (c) => { const f = await flags(c.e); return json({ items: providersView(c.e, f).filter((p) => p.available) }); }) },
  '/v1/knowledge/status': { GET: device(async (c) => json(await knowledgeStatus(c.e))) },
  '/v1/account': {
    GET: device(async (c, who) => { const t = c.r.headers.get('authorization') ? '' : cookie(c.r, COOKIE); return json({ id: who.accountId, device_id: who.deviceId, google: !!who.google, settings: who.settings }, t ? { 'set-cookie': setCookie(COOKIE, t, SESSION) } : {}); }),
    PATCH: device(async (c, who) => { const { body } = await readBody<Settings>(c.r, 'Settings', 4 * KB), settings = { ...who.settings, ...body }; await db.run(c.e, 'UPDATE accounts SET settings=? WHERE id=?', JSON.stringify(settings), who.accountId); return json({ id: who.accountId, settings }); }),
    DELETE: device(async (c, who) => { await deleteAccount(c.e, who); return json({ ok: true }, { 'set-cookie': setCookie(COOKIE, '', 0) }); }),
  },
  '/v1/account/export': { GET: device(async (c, who) => json(await exportAccount(c.e, who), { 'content-disposition': 'attachment; filename="elonext-dados.json"' })) },
  '/v1/account/firebase': { POST: device(async (c, who) => { const { body } = await readBody<{ id_token: string }>(c.r, 'FirebaseRequest', 8 * KB); if (!(await take(c.e, 'fbl:' + who.deviceId, 20, 1, 3600))) throw new ApiError('rate_limited', '', 3600); if (who.platform === 'web') await appCheck(c.e, await flags(c.e), c.r, 'web'); const account_id = await linkFirebase(c.e, who, await firebaseUid(c.e, body.id_token, c.url.origin)); await count(c.e, ['firebase.login']); return json({ account_id }); }) },

  '/admin/v1/login': { POST: async (c) => { const { body } = await readBody<{ token: string; totp: string }>(c.r, 'AdminLogin', 2 * KB); return json({ ok: true }, { 'set-cookie': setCookie(ADMIN_COOKIE, await adminLogin(c.e, c.r, body), 3600) }); } },
  '/admin/v1/google': { POST: async (c) => { const { body } = await readBody<{ id_token: string }>(c.r, 'AdminGoogle', 8 * KB); return json({ ok: true }, { 'set-cookie': setCookie(ADMIN_COOKIE, await adminGoogle(c.e, c.r, body.id_token), 3600) }); } },
  '/admin/v1/logout': { POST: async (c) => { await db.run(c.e, 'DELETE FROM admin_sessions WHERE token_hash=?', await admin(c.e, c.r)); return json({ ok: true }, { 'set-cookie': setCookie(ADMIN_COOKIE, '', 0) }); } },
  '/admin/v1/confirm': { POST: async (c) => { const session = await admin(c.e, c.r), { body } = await readBody<{ totp: string }>(c.r, 'AdminConfirm', KB); await confirm(c.e, session, body.totp); return json({ ok: true }); } },
  '/admin/v1/sessions': { DELETE: owner(async (c) => { await db.run(c.e, 'DELETE FROM admin_sessions'); await audit(c.e, 'administrador', 'encerrar sessões', ''); return json({ ok: true }, { 'set-cookie': setCookie(ADMIN_COOKIE, '', 0) }); }) },
  '/admin/v1/overview': { GET: owner(async (c) => json(await overview(c.e, await flags(c.e, true)))) },
  '/admin/v1/live': { GET: owner(async (c) => json(await live(c.e, await flags(c.e), Number(c.url.searchParams.get('after')) || 0))) },
  '/admin/v1/live/:id': { GET: owner(async (c) => json(await liveNode(c.e, await flags(c.e), c.id))) },
  '/admin/v1/accounts': { GET: owner(async (c) => json(await listAccounts(c.e, c.url.searchParams.get('cursor') ?? ''))) },
  '/admin/v1/accounts/:id': { POST: sensitive(async (c) => json(await changeAccount(c.e, c.id, (await readBody<{ action: 'block' | 'unblock' | 'revoke' }>(c.r, 'AdminAccount', KB)).body.action))) },
  '/admin/v1/knowledge': { GET: owner(async (c) => json(await listKnowledge(c.e, c.url.searchParams))), POST: sensitive(async (c) => { const { body } = await readBody<{ items: NewItem[] }>(c.r, 'AdminIngest', 500 * KB), r = await ingest(c.e, body.items, 'administrador'); await audit(c.e, 'administrador', 'incluir', '', `${r.added} itens`); return json({ added: r.added, rejected: r.rejected }); }) },
  '/admin/v1/knowledge/:id': { GET: owner(async (c) => json(await knowledgeItem(c.e, itemId(c)))), POST: sensitive(async (c) => { const { body } = await readBody<any>(c.r, 'AdminKnowledge', 40 * KB); return json(await changeKnowledge(c.e, itemId(c), body)); }) },
  '/admin/v1/reviews': { GET: owner(async (c) => json(await listReviews(c.e))) },
  '/admin/v1/reviews/:id': { POST: sensitive(async (c) => { const { body } = await readBody<{ action: 'right' | 'wrong' | 'fix'; text?: string }>(c.r, 'AdminReview', 20 * KB); return json(await resolveReview(c.e, c.id, body)); }) },
  '/admin/v1/flags': { POST: sensitive(async (c) => { const { body } = await readBody<{ key: string; value: string }>(c.r, 'AdminFlag', 2 * KB); await setFlag(c.e, body.key, body.value); await audit(c.e, 'administrador', 'ajuste', body.key, body.value); return json({ ok: true }); }) },
  '/admin/v1/audit': { GET: owner(async (c) => json({ items: await db.all(c.e, 'SELECT at,actor,action,target,detail FROM audit ORDER BY id DESC LIMIT 100') })) },
  '/admin/v1/export': { GET: sensitive(async (c) => { const p = await exportPage(c.e, Number(c.url.searchParams.get('after')) || 0); await audit(c.e, 'administrador', 'exportar', '', `${p.items} itens`); return new Response(p.ndjson, { headers: { ...BASE_HEADERS, 'content-type': 'application/x-ndjson; charset=utf-8', 'x-sha256': p.sha256, ...(p.next ? { 'x-next': String(p.next) } : {}) } }); }) },
  '/admin/v1/restore': { POST: sensitive(async (c) => { const { body } = await readBody<{ ndjson: string; sha256?: string }>(c.r, 'AdminRestore', 1500 * KB); return json(await restore(c.e, body.ndjson, body.sha256, 'administrador')); }) },
  '/admin/v1/diagnostics': { GET: owner(async (c) => json(await diagnostics(c.e, await flags(c.e, true)))) },
  '/admin/v1/diagnostics/:id': { POST: owner(async (c) => json(await diagnose(c.e, await flags(c.e, true), c.id))) },
  '/admin/v1/releases': { GET: owner(async (c) => json(await listReleases(c.e))), POST: sensitive(async (c) => json(await begin(c.e, (await readBody<any>(c.r, 'AdminRelease', 40 * KB)).body))) },
  '/admin/v1/releases/:id': { GET: owner(async (c) => download(c.e, null, c.id, c.r)), PUT: owner(async (c) => json(await putPart(c.e, c.id, c.url.searchParams.get('part'), c.r))), POST: sensitive(async (c) => json(await changeRelease(c.e, c.id, (await readBody<any>(c.r, 'AdminReleaseAction', KB)).body.action))) },
  '/admin/v1/packs': { GET: owner(async (c) => json(await ownerPacks(c.e))) },
  '/admin/v1/packs/:id': { POST: sensitive(async (c) => json(await changePack(c.e, { actor: 'administrador', channel: null }, c.id, (await readBody<any>(c.r, 'AdminPackAction', KB)).body.action))) },
  '/admin/v1/publishers': { GET: owner(async (c) => json({ items: await publishers(c.e) })), POST: sensitive(async (c) => json(await changePublisher(c.e, (await readBody<any>(c.r, 'AdminPublisher', KB)).body))) },
  '/admin/v1/reports': { GET: owner(async (c) => json(await listReports(c.e))) },
  '/admin/v1/maintenance': { POST: owner(async (c) => json(await maintain(c.e))) },
};
function route(path: string): { methods: Record<string, Handler>; id: string } | null {
  if (Object.hasOwn(ROUTES, path)) return { methods: ROUTES[path]!, id: '' };
  const m = path.match(/^(\/.+?)\/([\w-]{1,64})(\/pieces)?$/), k = m && m[1] + '/:id' + (m[3] ?? ''); return k && Object.hasOwn(ROUTES, k) ? { methods: ROUTES[k]!, id: m[2]! } : null;
}
/** Registro sem conteúdo: só o caminho e o nome do erro. Perguntas, notas e credenciais nunca vão para o log. */
const log = (c: { url: URL }, x: unknown): void => console.error(JSON.stringify({ path: c.url.pathname.replace(/\/[\w-]{16,}$/, '/:id'), error: x instanceof Error ? `${x.name}: ${clip(x.message, 160)}` : 'erro' }));

/** D1 é o banco. DATABASE=turso troca para a reserva, por decisão de quem opera (docs/RECOVERY.md); nunca sozinho, para não dividir os dados. */
const reserve = new WeakMap<Env, Env>(), named = new WeakMap<Env, Promise<Env>>();
const withNames = (e: Env): Promise<Env> => { let r = named.get(e); if (!r) named.set(e, (r = stored(e).then((x) => ({ ...x, ...firebaseNames(x), DB: metered(x.DB) })))); return r; };
const withDatabase = async (raw: Env): Promise<Env> => { const e = await withNames(raw); if (e.DATABASE !== 'turso' || !e.TURSO_URL || !e.TURSO_TOKEN) return e; let r = reserve.get(e); if (!r) reserve.set(e, (r = { ...e, DB: turso(e.TURSO_URL, e.TURSO_TOKEN) })); return r; };

export default {
  async fetch(r: Request, env: Env, ctx: Ctx): Promise<Response> {
    const safe = secured(r.url); if (safe) return new Response(null, { status: 308, headers: { location: safe } });
    const e = await withDatabase(env);
    const url = new URL(r.url), origin = r.headers.get('origin') ?? '', id = randomId('r_', 9), desktop = DESKTOP_ORIGINS.has(origin) && !url.pathname.startsWith('/admin');
    const cors: Record<string, string> = desktop ? { 'access-control-allow-origin': origin, 'access-control-expose-headers': 'retry-after, idempotent-replay', vary: 'origin' } : {};
    if (r.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, ...(desktop ? { 'access-control-allow-methods': 'GET, POST, PATCH, DELETE', 'access-control-allow-headers': 'authorization, content-type, idempotency-key, range, if-range, if-none-match, x-nexus-names', 'access-control-max-age': '86400' } : {}) } });
    let res: Response; const ip = r.headers.get('cf-connecting-ip');
    try {
      if (ip && !burst('i' + network(ip), 300)) throw new ApiError('rate_limited', '', 60);
      const to = route(url.pathname); if (!to) { if (e.ASSETS && r.method === 'GET' && !/^\/(?:admin\/)?v1\//.test(url.pathname)) return e.ASSETS.fetch(r); throw new ApiError('not_found'); }
      const method = r.method === 'POST' && r.headers.get('x-http-method-override') === 'PATCH' ? 'PATCH' : r.method;   // HttpURLConnection não envia PATCH
      const h = Object.hasOwn(to.methods, method) ? to.methods[method] : undefined; if (!h) throw new ApiError('method_not_allowed');
      res = await h({ e, r, ctx, url, id: to.id });
    } catch (x) {
      const p = x instanceof ApiError ? x : new ApiError(/D1_ERROR|SQLITE/.test(String(x)) ? 'unavailable' : 'internal'); if (!(x instanceof ApiError)) log({ url }, x);
      if (p.code === 'internal' || p.code === 'unavailable') void count(e, [`error.${p.code}`]);
      res = problem(p, id);
    }
    ctx.waitUntil(settle(e));
    for (const [k, v] of Object.entries({ ...cors, 'x-request-id': id, 'strict-transport-security': 'max-age=31536000' })) res.headers.set(k, v);
    return res;
  },
  async scheduled(at: { cron?: string }, e: Env, ctx: Ctx): Promise<void> { ctx.waitUntil(withDatabase(e).then((x): Promise<unknown> => (at.cron === '*/2 * * * *' ? advance : maintain)(x).then(() => settle(x))).catch((x) => log({ url: new URL('https://cron/') }, x))); },
};
