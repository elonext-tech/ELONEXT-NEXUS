import { clip } from '@nexus/core';
import { JUDGED, reviewed } from './homologation.ts';
import { AGENTS } from './agents.ts';
import { db, now, today, type Env, type Param } from './env.ts';
import { ApiError } from './http.ts';
import { invalidate, type Item } from './knowledge.ts';
import { audit, limitOf, measured, percentile, used } from './limits.ts';
import { lastModels, limitsView, providerStates, restOf } from './panel.ts';
import { modelOf, modelsOf, usable } from './providers.ts';
import { PROVIDERS } from './registry.ts';
import { CONNECTORS } from './sources.ts';

export const providersView = (e: Env, f: Record<string, string>) => PROVIDERS.map((p) => { const m = modelOf(f, p); return { id: p.id, label: p.label, billing: p.billing, available: usable(e, f, p), configured: p.edge ? !!e.AI : !!(p.secret && e[p.secret]), trains_on_data: p.trains, terms: p.terms, daily_requests: Number(f[`provider.${p.id}.daily_requests`] ?? p.dailyRequests), model: m && { id: m.id, inputs: m.caps, languages: m.languages, reusable_output: m.reusable } }; });
/** Capability Agent: o que existe e está ligado agora, sem prometer o que falta. */
export const capabilities = (e: Env, f: Record<string, string>) => ({
  contract: '1.0.0', agents: AGENTS.map(({ n, id, status, note }) => ({ n, id, status, ...(note ? { note } : {}) })), sources: CONNECTORS,
  features: { transcribe: !!e.AI && f['voice.enabled'] === 'on', packs: !!e.HOT, ask: f['ask.enabled'] === 'on', research: f['research.enabled'] === 'on', models: PROVIDERS.some((p) => !p.trial && usable(e, f, p)), vision: PROVIDERS.some((p) => usable(e, f, p) && !p.trial && modelsOf(f, p).some((m) => m.caps.includes('image'))), vectors: !!(e.AI && e.VECTORS) && f['vectors.enabled'] === 'on', firebase_login: !!e.FIREBASE_PROJECT_ID, registration: f.registration },
  platforms: Object.fromEntries(Object.entries(f).filter(([k]) => k.startsWith('feature.')).map(([k, v]) => [k.slice(8), v])), limits: { ask_per_minute: limitOf(f, 'ask_per_minute'), ask_per_day: limitOf(f, 'ask_per_day') },
});
export async function knowledgeStatus(e: Env) {
  const r = await db.all<{ status: string; n: number; stale: number }>(e, 'SELECT status,COUNT(*) n,SUM(expires_at IS NOT NULL AND expires_at<?) stale FROM knowledge GROUP BY status', now());
  const n = (s: string) => r.find((x) => x.status === s)?.n ?? 0;
  return { active: n('active'), quarantine: n('quarantine'), rejected: n('rejected'), archived: n('archived'), stale: r.find((x) => x.status === 'active')?.stale ?? 0, topics: await db.all(e, "SELECT topic,COUNT(*) n FROM knowledge WHERE status='active' GROUP BY topic ORDER BY n DESC") };
}
/** Resultados das provas reais. Resposta certa é a que teve o conteúdo conferido; o resto só prova que o serviço funcionou. */
async function tests(e: Env) {
  const rows = await db.all<{ run: string; step: string; at: number; state: string; detail: string }>(e, "SELECT run,step,at,state,detail FROM homologation WHERE state<>'running' ORDER BY rowid DESC LIMIT 400"), runs = new Map<string, typeof rows>(); for (const r of rows) runs.set(r.run, [r, ...(runs.get(r.run) ?? [])]);
  return [...runs].map(([run, raw]) => { const all = raw.map(reviewed);
    const by: Record<string, { calls: number; tokens: number }> = {}, steps = all.map((r) => {
      const d = JSON.parse(r.detail), judged = JUDGED.test(r.step), summary = r.step === 'desempenho'; let last = '';
      for (const s of (d.steps ?? []) as string[]) { const m = s.match(/^modelo:(\w+)$/), t = s.match(/^tokens:(\d+)$/); if (m && PROVIDERS.some((p) => p.id === m[1])) { last = m[1]!; (by[last] ??= { calls: 0, tokens: 0 }).calls++; } else if (t && last) by[last]!.tokens += Number(t[1]); }
      return { step: r.step, at: r.at, state: r.state, judged, question: d.question ?? null, answer: d.text ?? d.answer?.text ?? null, asks: summary ? 0 : d.used?.asks ?? (typeof d.route === 'string' ? 1 : 0), tokens: summary ? 0 : d.used?.tokens ?? d.tokens ?? 0, error: d.error ?? null };
    }), n = (judged: boolean, state: string) => steps.filter((s) => s.judged === judged && s.state === state).length;
    return { run, questions: steps.reduce((a, s) => a + s.asks, 0), right: n(true, 'ok'), wrong: n(true, 'failed'), checks_ok: n(false, 'ok'), checks_failed: n(false, 'failed'), pending: steps.filter((s) => s.state === 'pending').length, tokens: steps.reduce((a, s) => a + s.tokens, 0), providers: Object.entries(by).map(([id, v]) => ({ id, ...v })), steps };
  });
}
export async function overview(e: Env, f: Record<string, string>) {
  const d = today(), [knowledge, metrics, history, sources, devices, breakers, incidents, backups, top, errors] = await Promise.all([
    knowledgeStatus(e), measured(e, d), db.all<{ day: number; name: string; value: number }>(e, "SELECT day,name,SUM(value) value FROM metric_days WHERE day>? AND name LIKE 'route.%' GROUP BY day,name ORDER BY day", d - 14),
    db.all(e, "SELECT source,license,COUNT(*) items FROM knowledge WHERE status='active' GROUP BY source,license ORDER BY items DESC LIMIT 20"), db.all<{ platform: string; app_version: string; total: number; active: number }>(e, 'SELECT platform,app_version,COUNT(*) total,SUM(last_seen_day>=?) active FROM devices GROUP BY platform,app_version ORDER BY total DESC LIMIT 40', d - 1),
    db.all(e, 'SELECT * FROM breakers'), db.all(e, 'SELECT at,kind,detail FROM incidents ORDER BY id DESC LIMIT 30'), db.all(e, 'SELECT at,destination,items,sha256,ok FROM backups ORDER BY id DESC LIMIT 10'),
    // Só perguntas que a pessoa autorizou reaproveitar, sem dado pessoal e sem dizer de quem são.
    db.all(e, 'SELECT question,hits FROM answers WHERE question IS NOT NULL ORDER BY hits DESC LIMIT 20'), db.all<{ name: string; value: number }>(e, "SELECT name,SUM(value) value FROM metric_days WHERE day>? AND name LIKE 'error.%' GROUP BY name", d - 7),
  ]);
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value])), route = (r: string) => m['route.' + r] ?? 0, lat = metrics.filter((x) => x.name.startsWith('ms.')).map((x) => ({ le: Number(x.name.slice(3)), n: x.value }));
  const all = ['local', 'cache', 'semantic_cache', 'knowledge', 'research', 'model', 'none'].reduce((a, r) => a + route(r), 0), quotas = [['perguntas (todas as contas)', 'global', limitOf(f, 'global_per_day')], ['pesquisas externas', 'research', limitOf(f, 'research_per_day')], ['neurônios Workers AI', 'neurons', limitOf(f, 'neurons_per_day')], ['gravações no KV', 'kv', 800]] as const;
  const sums = Object.fromEntries((await db.all<{ name: string; value: number }>(e, "SELECT name,SUM(value) value FROM metric_days WHERE name LIKE 'provider.%' OR name LIKE 'route.%' GROUP BY name")).map((x) => [x.name, x.value]));
  // O que as respostas prontas pouparam, pelo que a primeira de cada uma gastou. Sem identidade: a central só sabe se é a mesma conta ou outra.
  const gained = async (since: number) => { const x = Object.fromEntries((await db.all<{ name: string; value: number }>(e, "SELECT name,SUM(value) value FROM metric_days WHERE day>=? AND (name LIKE 'reuse.%' OR name LIKE 'saved.%') GROUP BY name", since)).map((r) => [r.name, r.value])), n = (k: string): number => x[k] ?? 0;
    return { others: n('reuse.others'), own: n('reuse.own'), unknown: n('reuse.unknown'), base: n('reuse.base'), models: n('saved.model'), tokens: n('saved.tokens'), research: n('saved.research'), embeds: n('saved.embed'), neurons: n('saved.neurons') }; };
  const votes = (await db.one<{ good: number; bad: number; unhelpful: number }>(e, "SELECT COALESCE(SUM(verdict='good'),0) good,COALESCE(SUM(verdict NOT IN ('good','unhelpful')),0) bad,COALESCE(SUM(verdict='unhelpful'),0) unhelpful FROM feedback"))!;
  const total = (id: string) => { const t = (k: string) => sums[`provider.${id}.${k}`] ?? 0; return { ok: t('ok'), fail: t('fail'), metered: t('metered'), tokens_in: t('tokens_in'), tokens_out: t('tokens_out'), tokens_undivided: t('tokens_undivided'), verified: t('answer.verified'), unsourced: t('answer.unsourced'), free: t('answer.free'), rejected: t('answer.rejected'), declined: t('answer.declined') }; };
  const named = (head: string): Array<{ what: string; n: number }> => metrics.filter((x) => x.name.startsWith(head)).map((x) => ({ what: x.name.slice(head.length), n: x.value })).sort((a, b) => b.n - a.n);
  const states = await providerStates(e, f), tokensToday = metrics.filter((x) => /^provider\.\w+\.tokens_/.test(x.name)).reduce((a, x) => a + x.value, 0);
  return {
    tests: await tests(e), accounts: (await db.one<{ n: number }>(e, 'SELECT COUNT(*) n FROM accounts'))!.n, asks_total: Object.entries(sums).filter(([k]) => k.startsWith('route.')).reduce((a, [, v]) => a + v, 0), knowledge, sources, active_devices: devices.reduce((a, x) => a + x.active, 0), devices, asks_today: all, reuse_rate: all ? (route('cache') + route('semantic_cache') + route('knowledge')) / all : 0, external_rate: all ? (route('research') + route('model')) / all : 0,
    latency: { p50: percentile(lat, 0.5), p95: percentile(lat, 0.95), p99: percentile(lat, 0.99), samples: lat.reduce((a, x) => a + x.n, 0) }, history, errors,
    quality: { verified: m['answer.verified'] ?? 0, unsourced: m['answer.unsourced'] ?? 0, good: votes.good, bad: votes.bad, unhelpful: votes.unhelpful, reviews_open: (await db.one<{ n: number }>(e, "SELECT COUNT(*) n FROM reviews WHERE status='open'"))!.n }, tokens_today: (m.tokens ?? 0) + tokensToday,
    quotas: await Promise.all(quotas.map(async ([label, b, limit]) => ({ label, used: await used(e, b), limit }))),
    providers: await Promise.all(providersView(e, f).map(async (p) => ({ ...p, ...states.get(p.id)!, samples: metrics.filter((x) => x.name.startsWith(`provider.${p.id}.ms.`)).reduce((a, x) => a + x.value, 0), total: total(p.id), errors_today: named(`provider.${p.id}.error.`), skipped_today: named(`provider.${p.id}.skip.`), cancelled_today: m[`provider.${p.id}.cancelled`] ?? 0, tokens_today: (m[`provider.${p.id}.tokens_in`] ?? 0) + (m[`provider.${p.id}.tokens_out`] ?? 0) + (m[`provider.${p.id}.tokens_undivided`] ?? 0), used: await used(e, 'provider:' + p.id), ok: m[`provider.${p.id}.ok`] ?? 0, fail: m[`provider.${p.id}.fail`] ?? 0, p95_ms: percentile(metrics.filter((x) => x.name.startsWith(`provider.${p.id}.ms.`)).map((x) => ({ le: Number(x.name.split('.').at(-1)), n: x.value })), 0.95), breaker: ((b) => (b && b.open_until > now() ? b : null))(restOf(f, PROVIDERS.find((x) => x.id === p.id)!, breakers as Array<{ provider: string; open_until: number }>)) }))),
    reuse: { today: await gained(d), days30: await gained(d - 29) }, limits: await limitsView(e, f), last_models: await lastModels(e), models: metrics.filter((x) => x.name.startsWith('model.')).map((x) => ({ model: x.name.slice(6), calls: x.value })), agents: AGENTS, top_questions: top, incidents, backups, flags: f,
  };
}
export async function listKnowledge(e: Env, q: URLSearchParams) {
  const status = q.get('status') ?? 'quarantine', after = Number(q.get('cursor')) || Number.MAX_SAFE_INTEGER, find = q.get('q') ?? '', p: Param[] = [status, after]; if (find) p.push(`%${find.replace(/[%_\\]/g, '\\$&')}%`);
  const items = await db.all<Item>(e, `SELECT * FROM knowledge WHERE status=? AND id<? ${find ? "AND title LIKE ? ESCAPE '\\'" : ''} ORDER BY id DESC LIMIT 30`, ...p);
  return { items: items.map((i) => ({ ...i, body: clip(i.body, 600) })), next_cursor: items.length === 30 ? String(items.at(-1)!.id) : undefined };
}
export async function changeKnowledge(e: Env, id: number, b: { action: string; body?: string; reason?: string }) {
  const k = await db.one<Item>(e, 'SELECT * FROM knowledge WHERE id=?', id); if (!k) throw new ApiError('not_found');
  if (b.action === 'edit' && !b.body?.trim()) throw new ApiError('invalid_request', 'Informe o texto novo.');
  const status = { approve: 'active', reject: 'rejected', quarantine: 'quarantine', edit: 'active', archive: 'archived' }[b.action]!, body = b.action === 'edit' ? b.body!.trim() : k.body;
  await e.DB.batch([
    db.st(e, 'INSERT INTO knowledge_history(knowledge_id,version,body,status,actor,reason,at) VALUES(?,?,?,?,?,?,?)', id, k.version, k.body, k.status, 'administrador', b.reason ?? b.action, now()),
    db.st(e, 'UPDATE knowledge SET status=?1,reason=?2,body=?3,version=version+(body<>?3),verified_at=?4 WHERE id=?5', status, b.reason ?? null, body, now(), id),
    ...(b.action === 'approve' ? [db.st(e, 'DELETE FROM knowledge_reports WHERE knowledge_id=?', id)] : []),
  ]);
  await invalidate(e, id); await audit(e, 'administrador', b.action, String(id), `${k.title}${b.reason ? ': ' + b.reason : ''}`); return { ok: true, status };
}
export async function knowledgeItem(e: Env, id: number) { const item = await db.one(e, 'SELECT * FROM knowledge WHERE id=?', id); if (!item) throw new ApiError('not_found'); return { item, history: await db.all(e, 'SELECT version,body,status,actor,reason,at FROM knowledge_history WHERE knowledge_id=? ORDER BY at DESC', id) }; }
