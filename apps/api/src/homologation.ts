/**
 * Homologação real, executada pela própria central com os segredos que só ela tem. Um passo por disparo do agendador, cada passo uma vez por
 * roteiro (RUN). Não há como disparar de fora, nada aqui abre o painel, e o resultado publicado não tem segredo, conta nem texto de pessoa.
 */
import { normalize } from '@nexus/core';
import { ask, type Answer } from './ask.ts';
import { adminLogin, firebaseUid, register, type Principal } from './auth.ts';
import { diagnose, real } from './diagnostics.ts';
import { db, now, type Env } from './env.ts';
import { firebaseNames, webConfig } from './firebase.ts';
import { egress } from './http.ts';
import { flags, setFlag, used } from './limits.ts';
import { backup, readBackup, restore } from './maintenance.ts';
import { generate, usable } from './providers.ts';
import { PROVIDERS } from './registry.ts';
import { deleteAccount, sync } from './sync.ts';

/** Mude para repetir o roteiro inteiro na próxima publicação. */
export const RUN = '2026-12-28.1';
type State = 'ok' | 'failed' | 'pending';
interface Out { state: State; detail: Record<string, unknown>; keep?: Record<string, unknown> }
interface Ctx { e: Env; f: Record<string, string>; kept: Record<string, any> }
const out = (ok: boolean, detail: Record<string, unknown>, keep?: Record<string, unknown>): Out => ({ state: ok ? 'ok' : 'failed', detail, ...(keep ? { keep } : {}) });
const person = (c: Ctx, k: 'a' | 'b'): Principal => { const p = c.kept[k]; if (!p) throw new Error('sem contas de teste'); return { accountId: p.account, deviceId: p.device, platform: 'web', settings: {} }; };
const EXTERNAL = /^(?:modelo:(?!quota_exhausted|no_provider)|wikipedia|wikidata|crossref|commons)/;
const measured = (a: Answer) => ({ route: a.route, ms: a.latency_ms, external: a.steps!.filter((s) => EXTERNAL.test(s)).length, tokens: a.steps!.reduce((n, s) => n + (Number(s.match(/^tokens:(\d+)$/)?.[1]) || 0), 0), sources: a.citations.length, learned: a.learned, steps: a.steps });
const say = (c: Ctx, who: 'a' | 'b', question: string, f = c.f): Promise<Answer> => ask(c.e, f, person(c, who), { question });
const refused = async (p: Promise<unknown>): Promise<boolean> => p.then(() => false, () => true);
const request = (e: { origin: string }): Request => new Request(e.origin + '/', { method: 'POST', headers: { origin: e.origin } }), SELF = { origin: 'https://homologacao.invalid' };
const breakers = (e: Env) => db.all<{ provider: string; last_error: string }>(e, 'SELECT provider,last_error FROM breakers');

const service = (id: string, again = ''): [string, (c: Ctx) => Promise<Out>] => ['servico.' + id + again, async (c) => {
  const s = await diagnose(c.e, c.f, id), detail = { result: s.state, ms: s.tested?.ms ?? null, quota: s.quota, ...(s.missing.length ? { missing: s.missing } : {}), ...(s.error ? { error: s.error.detail } : {}) };
  return { state: s.state === 'tested' ? 'ok' : s.state === 'error' ? 'failed' : 'pending', detail };
}];
const DIRECT = 'O que é osmose?', DIRECT_AGAIN = 'Me explica o que significa osmose', WRITTEN = 'Para que serve o baço no corpo humano?';
export const STEPS: Array<[string, (c: Ctx) => Promise<Out>]> = [
  ...['d1', 'kv', 'workers_ai', 'groq', 'gemini', 'supabase'].map((id) => service(id)),
  // Nome novo faz só este passo rodar de novo: na primeira vez o OpenRouter respondeu 404 e o Firebase não estava no cofre.
  service('openrouter', '.2'), service('firebase', '.2'),
  ['cadastro.convite', async ({ e }) => {
    const wrong = await refused(register(e, request(SELF), { platform: 'web', invite: 'errado' })), make = async () => { const d = await register(e, request(SELF), { platform: 'web', name: 'homologação', invite: e.INVITE_CODE ?? '' }); return { account: d.account_id, device: d.device_id }; };
    const a = await make(), b = await make(); return out(wrong && a.account !== b.account, { wrong_invite_refused: wrong, accounts: 2 }, { a, b });
  }],
  ['painel.seguranca', async ({ e }) => {
    const wrong = await refused(adminLogin(e, request(SELF), { token: 'x'.repeat(40), totp: '000000' })), foreign = await refused(adminLogin(e, new Request(SELF.origin, { method: 'POST', headers: { origin: 'https://outro.invalid' } }), { token: 'x', totp: '0' }));
    const n = (await db.one<{ n: number }>(e, "SELECT COUNT(*) n FROM audit WHERE action='login'"))!.n, configured = (e.ADMIN_TOKEN?.length ?? 0) >= 24 && /^[A-Z2-7]{16,}$/.test(e.ADMIN_TOTP_SECRET ?? '');
    return out(wrong && foreign && configured, { configured, wrong_login_refused: wrong, foreign_origin_refused: foreign, owner_logins: n });
  }],
  ['firebase.login_falso.2', async ({ e }) => {
    if (!e.FIREBASE_PROJECT_ID) return { state: 'pending', detail: { missing: ['FIREBASE_PROJECT_ID'] } };
    const b = (x: unknown) => btoa(JSON.stringify(x)).replace(/=+$/, ''), t = now(), p = e.FIREBASE_PROJECT_ID;
    return out(await refused(firebaseUid(e, `${b({ alg: 'RS256', kid: 'falsa' })}.${b({ iss: 'https://securetoken.google.com/' + p, aud: p, sub: 'x', iat: t, auth_time: t, exp: t + 600 })}.AAAA`)), { forged_token_refused: true });
  }],
  // Só leitura: nenhuma conta é criada. O primeiro login de verdade depende de uma pessoa e aparece em `web`.
  ['firebase.web', async ({ e }) => {
    const { firebase: w, recaptcha_site_key: site } = webConfig(e); if (!w || !site) return { state: 'pending', detail: { missing: ['FIREBASE_PROJECT_ID', 'FIREBASE_WEB_API_KEY', 'FIREBASE_APP_ID', 'RECAPTCHA_SITE_KEY'].filter((k) => !firebaseNames(e)[k]) } };
    const call = async (url: string, body?: object): Promise<{ status: number; j: any }> => { const r = await egress(`${url}?key=${w.apiKey}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); return { status: r.status, j: await r.json().catch(() => ({})) }; }, why = (r: { status: number; j: any }): string => `${r.status} ${String(r.j.error?.message ?? '').replaceAll(w.apiKey, '').slice(0, 120)}`.trim();
    const auth = 'https://identitytoolkit.googleapis.com/v1/', p = await call(auth + 'projects'), g = await call(auth + 'accounts:createAuthUri', { providerId: 'google.com', continueUri: `https://${w.authDomain}/__/auth/handler` }), a = await call(`https://firebaseappcheck.googleapis.com/v1/projects/${w.projectId}/apps/${w.appId}:exchangeRecaptchaEnterpriseToken`, { recaptchaEnterpriseToken: 'falsa' });
    const google = !!g.j.authUri, domain = !!p.j.authorizedDomains?.some((d: string) => d.endsWith('.workers.dev')), forged = a.status >= 400 && a.status < 500 && !a.j.token;
    return out(google && domain && forged && p.j.projectId === w.messagingSenderId, { google_login_enabled: google, ...(google ? {} : { login_error: String(g.j.error?.message ?? why(g)).slice(0, 120) }), workers_domain_authorized: domain, ...(p.status === 200 ? { same_project: p.j.projectId === w.messagingSenderId } : { config_error: why(p) }), forged_app_refused: forged, appcheck_answer: why(a) });
  }],
  ['agentes.locais', async (c) => {
    const m = await say(c, 'a', 'quanto é 17 vezes 23?'), k = await say(c, 'a', 'abre o WhatsApp');
    return out(m.text === '391' && k.command?.name === 'open_app' && measured(m).external + measured(k).external === 0, { math: m.text, command: k.command?.name ?? null, external: 0 });
  }],
  ['coletivo.primeira', async (c) => { const a = await say(c, 'a', DIRECT), d = measured(a); return out(a.kind === 'answer' && d.sources > 0, d, { url: a.citations[0]?.url }); }],
  ['coletivo.repetida', async (c) => { const d = measured(await say(c, 'b', DIRECT)); return out(/cache|knowledge/.test(d.route) && !d.external, d); }],
  ['coletivo.reformulada', async (c) => { const a = await say(c, 'b', DIRECT_AGAIN), d = measured(a), same = a.citations[0]?.url === c.kept.url; return out(!d.external && same && a.kind === 'answer', { ...d, same_source: same }); }],
  ['coletivo.persistencia', async (c) => {
    const k = await db.one<Record<string, any>>(c.e, 'SELECT source,url,license,verified_at,expires_at,status FROM knowledge WHERE url=? ORDER BY id DESC LIMIT 1', c.kept.url ?? ''); return out(!!k?.verified_at && k.status === 'active', k ?? {});
  }],
  ['coletivo.escrita_primeira', async (c) => { const a = await say(c, 'a', WRITTEN), d = measured(a); return { ...out(a.kind === 'answer', { ...d, model: a.model ?? null, breakers: await breakers(c.e) }), keep: { written: d.tokens, reusable: a.learned } }; }],
  ['coletivo.escrita_repetida', async (c) => {
    const d = measured(await say(c, 'b', WRITTEN)), saved = c.kept.written > 0 ? c.kept.written - d.tokens : 0;
    return out(d.route !== 'none' && (!c.kept.reusable || !d.external), { ...d, tokens_first: c.kept.written ?? 0, tokens_saved: saved });
  }],
  ['coletivo.sem_ia', async (c) => { const a = await say(c, 'b', DIRECT_AGAIN, { ...c.f, 'models.enabled': 'off', 'research.enabled': 'off' }), d = measured(a); return out(a.kind === 'answer' && !d.external, d); }],
  ['coletivo.isolamento', async (c) => {
    const mark = 'zq' + crypto.randomUUID().slice(0, 8); await sync(c.e, person(c, 'a'), { since: 0, changes: [{ collection: 'note', id: 'h1', base_rev: 0, data: { title: 'Guarda-chuva', text: `guardei o guarda-chuva na estante ${mark}` } }] });
    const q = 'onde eu guardei meu guarda-chuva?', mine = await say(c, 'a', q), other = await say(c, 'b', q);
    const leaked = (await db.one<{ n: number }>(c.e, 'SELECT (SELECT COUNT(*) FROM answers WHERE instr(response,?1))+(SELECT COUNT(*) FROM knowledge WHERE instr(body,?1)) n', mark))!.n;
    return out(mine.text.includes(mark) && !other.text.includes(mark) && !leaked, { owner_finds: mine.text.includes(mark), other_account_finds: other.text.includes(mark), copies_in_collective: leaked });
  }],
  ['provedores.troca', async (c) => {
    if (!usable(c.e, c.f, PROVIDERS.find((p) => p.id === 'groq')!)) return { state: 'pending', detail: { missing: ['GROQ_API_KEY'] } };
    // Só esta chamada usa uma chave inválida: o Groq recusa de verdade e o roteador precisa seguir para outro provedor gratuito.
    const before = await breakers(c.e), t0 = Date.now(), g = await generate({ ...c.e, GROQ_API_KEY: 'invalida' }, c.f, { messages: [{ role: 'user', content: 'Responda só: ok' }], maxTokens: 16, needs: 'text', privateData: false, allowTraining: true, hard: true }), after = await breakers(c.e);
    if (!before.some((b) => b.provider === 'groq')) await db.run(c.e, "DELETE FROM breakers WHERE provider='groq'");
    return out(typeof g !== 'string' && g.provider !== 'groq', { ...(typeof g === 'string' ? { reason: g } : { provider: g.provider, model: g.model }), ms: Date.now() - t0, breakers: after });
  }],
  ['custo.zero', async ({ e, f }) => {
    const paid = PROVIDERS.filter((p) => p.billing === 'paid'); let blocked = 0; for (const p of paid) if (await refused(setFlag(e, `provider.${p.id}.enabled`, 'on')) && !usable(e, f, p)) blocked++;
    return out(blocked === paid.length, { paid_providers: paid.length, blocked, neurons_today: await used(e, 'neurons'), neurons_limit: Number(f['limits.neurons_per_day']), cost_incidents: (await db.one<{ n: number }>(e, "SELECT COUNT(*) n FROM incidents WHERE kind='custo'"))!.n });
  }],
  // A primeira versão passou com uma cópia vazia, que não prova nada.
  ['copia.recuperacao_com_itens', async ({ e }) => {
    if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) return { state: 'pending', detail: { missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] } };
    let b = await readBackup(e); if (!b?.items) { await backup(e); b = await readBackup(e); }
    if (!b?.items) return out(false, { items: 0, error: 'a cópia está vazia' });
    const r = await restore(e, b.ndjson, b.sha256, 'homologação'); return out(r.restored + r.skipped === b.items, { items: b.items, checksum: true, restored: r.restored, already_present: r.skipped });
  }],
  ['limpeza', async (c) => {
    const ids = [person(c, 'a'), person(c, 'b')]; for (const p of ids) await deleteAccount(c.e, p);
    const left = (await db.one<{ n: number }>(c.e, 'SELECT COUNT(*) n FROM accounts WHERE id IN (?,?)', ids[0]!.accountId, ids[1]!.accountId))!.n; return out(!left, { test_accounts_left: left });
  }],
];

/** Avança um passo. Terminado o roteiro, custa uma leitura por disparo. */
export async function advance(e: Env): Promise<void> {
  if (!real(e)) return;
  const rows = await db.all<{ step: string; state: string; at: number; private: string | null }>(e, 'SELECT step,state,at,private FROM homologation WHERE run=?', RUN), seen = new Set(rows.map((r) => r.step)), stuck = rows.find((r) => r.state === 'running');
  if (stuck) { if (stuck.at > now() - 100) return; await db.run(e, "UPDATE homologation SET state='failed',detail=? WHERE run=? AND step=? AND state='running'", JSON.stringify({ error: 'interrompido pelo limite do servidor' }), RUN, stuck.step); }
  const next = STEPS.find(([s]) => !seen.has(s)); if (!next) return;
  if (!(await db.all(e, "INSERT OR IGNORE INTO homologation(run,step,at,state) VALUES(?,?,?,'running') RETURNING step", RUN, next[0], now())).length) return;
  const t0 = Date.now(), kept = Object.assign({}, ...rows.map((r) => JSON.parse(r.private ?? '{}'))); let o: Out;
  try { o = await next[1]({ e, f: await flags(e), kept }); } catch (x) { o = out(false, { error: reason(x) }); }
  await db.run(e, 'UPDATE homologation SET at=?,state=?,ms=?,detail=?,private=? WHERE run=? AND step=?', now(), o.state, Date.now() - t0, JSON.stringify(o.detail), o.keep ? JSON.stringify(o.keep) : null, RUN, next[0]);
}
/** A mensagem pode citar endereço ou chave: só passa o que é nosso ou o tipo do erro. */
const reason = (x: unknown): string => { const m = String((x as Error)?.message ?? ''); return m === 'sem contas de teste' || (x as Error)?.name === 'ApiError' ? m : /D1_ERROR|SQLITE/.test(m) ? 'banco recusou' : /too many/i.test(normalize(m)) ? 'limite de consultas por execução' : 'erro interno'; };
/** Aberto só durante as provas e até um dia depois da última; o ajuste do painel manda mais. */
export async function homologationOpen(e: Env, f: Record<string, string>): Promise<boolean> {
  const set = f['homologation.public']; return set ? set === 'on' : ((await db.one<{ at: number | null }>(e, 'SELECT MAX(at) at FROM homologation'))?.at ?? 0) > now() - 86_400;
}
export async function homologation(e: Env) {
  const rows = await db.all<{ step: string; at: number; state: string; ms: number; detail: string }>(e, 'SELECT step,at,state,ms,detail FROM homologation WHERE run=? AND at>? ORDER BY rowid', RUN, now() - 7 * 86_400);
  const seen = Object.fromEntries((await db.all<{ name: string; n: number }>(e, "SELECT name,SUM(value) n FROM metrics WHERE name='firebase.login' OR name LIKE 'appcheck.web.%' GROUP BY name")).map((r) => [r.name, r.n])), check = (k: string) => seen['appcheck.web.' + k] ?? 0;
  return { web: { logins: seen['firebase.login'] ?? 0, appcheck: { ok: check('ok'), missing: check('missing'), invalid: check('invalid') } }, run: RUN, environment: real(e) ? e.NEXUS_ENV : 'simulado', total: STEPS.length, done: STEPS.every(([s]) => rows.some((r) => r.step === s && r.state !== 'running')), steps: rows.map((r) => ({ ...r, detail: JSON.parse(r.detail) })) };
}
