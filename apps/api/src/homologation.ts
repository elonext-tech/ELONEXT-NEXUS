/**
 * Homologação real, executada pela própria central com os segredos que só ela tem. Um passo por disparo do agendador, cada passo uma vez por
 * roteiro (RUN). Não há como disparar de fora, nada aqui abre o painel, e o resultado publicado não tem segredo, conta nem texto de pessoa.
 */
import { detectIntent, detectLanguage, normalize } from '@nexus/core';
import { appCheck } from './appcheck.ts';
import { ask, questionKey, tokensOf, type Answer } from './ask.ts';
import { adminLogin, firebaseUid, register, type Principal } from './auth.ts';
import { diagnose, real } from './diagnostics.ts';
import { db, now, today, type Env } from './env.ts';
import { firebaseIgnored, firebaseNames, webConfig, withAppId, appIdProblem } from './firebase.ts';
import { egress } from './http.ts';
import { feedback } from './feedback.ts';
import { forget } from './knowledge.ts';
import { flags, setFlag, used } from './limits.ts';
import { backup, drill, readBackup, restore } from './maintenance.ts';
import { generate, usable } from './providers.ts';
import { PROVIDERS } from './registry.ts';
import { resolveReview } from './review.ts';
import { deleteAccount, sync } from './sync.ts';

/** Mude para repetir o roteiro inteiro na próxima publicação. */
export const RUN = '2026-12-28.2';
type Who = 'a' | 'b' | 'c' | 'd';
type State = 'ok' | 'failed' | 'pending';
interface Out { state: State; detail: Record<string, unknown>; keep?: Record<string, unknown> }
interface Ctx { e: Env; f: Record<string, string>; kept: Record<string, any>; /** Perguntas feitas e tokens gastos no passo, contados onde acontecem. */ used: { asks: number; tokens: number } }
const out = (ok: boolean, detail: Record<string, unknown>, keep?: Record<string, unknown>): Out => ({ state: ok ? 'ok' : 'failed', detail, ...(keep ? { keep } : {}) });
const person = (c: Ctx, k: Who): Principal => { const p = c.kept[k]; if (!p) throw new Error('sem contas de teste'); return { accountId: p.account, deviceId: p.device, platform: 'web', settings: {} }; };
const EXTERNAL = /^(?:modelo:(?!quota_exhausted|no_provider)|wikipedia|wikidata|crossref|commons|ibge|worldbank|noticias|clima:falhou)/;
const measured = (a: Answer) => ({ route: a.route, ms: a.latency_ms, external: a.steps!.filter((s) => EXTERNAL.test(s)).length, tokens: a.steps!.reduce((n, s) => n + (Number(s.match(/^tokens:(\d+)$/)?.[1]) || 0), 0), sources: a.citations.length, learned: a.learned, steps: a.steps });
const say = async (c: Ctx, who: Who, question: string, f = c.f, mode: 'auto' | 'stored_only' = 'auto'): Promise<Answer> => { const a = await ask(c.e, f, person(c, who), { question, mode }); c.used.asks++; c.used.tokens += tokensOf(a); return a; };
/** Passos que conferem o conteúdo da resposta. Os outros provam que o serviço funciona, não que uma resposta está certa. */
export const JUDGED = /^(?:entende|memoria|agentes)\./;
/** Passou na conferência automática e foi reprovada na leitura: no placar, conta como errada. */
const REPROVED: Record<string, string> = { 'entende.cerebro': 'Usou a página de um instituto de pesquisa no lugar da página do cérebro.' };
export const reviewed = <T extends { step: string; state: string; detail: string }>(r: T): T => (REPROVED[r.step] && r.state === 'ok' ? { ...r, state: 'failed', detail: JSON.stringify({ ...JSON.parse(r.detail), error: REPROVED[r.step] }) } : r);
const refused = async (p: Promise<unknown>): Promise<boolean> => p.then(() => false, () => true);
const request = (e: { origin: string }): Request => new Request(e.origin + '/', { method: 'POST', headers: { origin: e.origin } }), SELF = { origin: 'https://homologacao.invalid' };
const breakers = (e: Env) => db.all<{ provider: string; last_error: string }>(e, 'SELECT provider,last_error FROM breakers');

const service = (id: string, again = ''): [string, (c: Ctx) => Promise<Out>] => ['servico.' + id + again, async (c) => {
  const s = await diagnose(c.e, c.f, id), detail = { result: s.state, ms: s.tested?.ms ?? null, quota: s.quota, ...(s.answer ? { answer: s.answer, tokens: s.answer.tokens_in + s.answer.tokens_out + s.answer.tokens_undivided } : {}), ...(s.missing.length ? { missing: s.missing } : {}), ...(s.error ? { error: s.error.detail } : {}) };
  return { state: s.answer?.right === false ? 'failed' : s.state === 'tested' ? 'ok' : s.state === 'error' ? 'failed' : 'pending', detail };
}];
/** Erros reais dos testes manuais, repetidos com a busca e os modelos de verdade. O texto aparece no resultado porque a pergunta é fixa e pública. */
const understands = (id: string, question: string, right: (a: Answer, t: string) => boolean): [string, (c: Ctx) => Promise<Out>] => ['entende.' + id, async (c) => {
  // Repetição (".2"): a resposta anterior sai do cache, ou seria ela de novo.
  if (/\.\d$/.test(id)) await forget(c.e, (await db.all<{ key: string }>(c.e, 'DELETE FROM answers WHERE key=? RETURNING key', await questionKey(question, detectLanguage(question)))).map((x) => x.key));
  const a = await say(c, 'a', question); return out(right(a, normalize(a.text)), { question, text: a.text.slice(0, 600), kind: a.kind, notice: a.notice ?? null, verified: a.verified, confidence: a.confidence, cited: a.citations.map((k) => k.title), model: a.model ?? null, ...measured(a) });
}];
/** Sem citação solta, rótulo nem pergunta devolvida no fim. */
const finished = (a: Answer): boolean => !/(?:^|\n)\s{0,3}\[\d|(?:^|\n)\s{0,3}\**(?:resposta|explica[cç][aã]o|motivo)\**:|\?$/i.test(a.text.trim());
const honest = (a: Answer): boolean => a.verified ? a.citations.length > 0 : a.confidence <= 0.5;
const note = (c: Ctx, who: 'a' | 'b', id: string, rev: number, text: string | null) => sync(c.e, person(c, who), { since: 0, changes: [text === null ? { collection: 'note', id, base_rev: rev, deleted: true } : { collection: 'note', id, base_rev: rev, data: { text } }] });
const revOf = async (c: Ctx, id: string): Promise<number> => (await db.one<{ rev: number }>(c.e, 'SELECT rev FROM sync_items WHERE account_id=? AND id=?', person(c, 'a').accountId, id))?.rev ?? 0;
const DIRECT = 'O que é osmose?', DIRECT_AGAIN = 'Me explica o que significa osmose', WRITTEN = 'Para que serve o baço no corpo humano?';
const ACERVO = 'acervo.1.', SHARED = 'O que é fotossíntese?', SHARED_AGAIN = 'Me explica o que significa fotossíntese';
export const STEPS: Array<[string, (c: Ctx) => Promise<Out>]> = [
  // Agora com pergunta de resposta conhecida: a primeira versão só provava que a API respondia.
  ...['gemini', 'groq', 'workers_ai'].map((id) => service(id, id === 'gemini' ? '.5' : '.3')),
  ['ajustes.persistem', async ({ e }) => {
    const last = await db.all<{ target: string; detail: string; at: number }>(e, "SELECT target,detail,MAX(id) id,at FROM audit WHERE action='ajuste' GROUP BY target"), f = await flags(e, true), changed = last.filter((x) => f[x.target] !== x.detail).map((x) => x.target);
    return last.length ? out(!changed.length, { saved: last.length, kept: last.length - changed.length, changed, last_change_at: Math.max(...last.map((x) => x.at)), providers: Object.fromEntries(PROVIDERS.filter((p) => p.billing === 'free').map((p) => [p.id, usable(e, f, p)])) }) : { state: 'pending', detail: { saved: 0 } };
  }],
  ...['d1', 'kv', 'supabase'].map((id) => service(id)),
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
  ['firebase.web.6', async ({ e: raw }) => {
    const e = await withAppId(raw), source = raw.FIREBASE_APP_ID ? 'variável' : e.FIREBASE_APP_ID ? 'publicado pelo Firebase' : null;
    const { firebase: w, recaptcha_site_key: site } = webConfig(e); if (!w?.appId || !site) return { state: 'pending', detail: { missing: ['FIREBASE_PROJECT_ID', 'FIREBASE_WEB_API_KEY', 'FIREBASE_APP_ID', 'RECAPTCHA_SITE_KEY'].filter((k) => !firebaseNames(e)[k]), ignored_names: firebaseIgnored(e), seen: JSON.parse(e.DEPLOY_SEEN ?? 'null'), lookup: appIdProblem } };
    const call = async (url: string, body?: object): Promise<{ status: number; j: any }> => { const r = await egress(`${url}?key=${w.apiKey}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); return { status: r.status, j: await r.json().catch(() => ({})) }; }, why = (r: { status: number; j: any }): string => `${r.status} ${String(r.j.error?.message ?? '').replaceAll(w.apiKey, '').slice(0, 120)}`.trim();
    const auth = 'https://identitytoolkit.googleapis.com/v1/', p = await call(auth + 'projects'), g = await call(auth + 'accounts:createAuthUri', { providerId: 'google.com', continueUri: `https://${w.authDomain}/__/auth/handler` }), a = await call(`https://firebaseappcheck.googleapis.com/v1/projects/${w.projectId}/apps/${w.appId}:exchangeRecaptchaEnterpriseToken`, { recaptchaEnterpriseToken: 'falsa' });
    const google = !!g.j.authUri, domain = !!p.j.authorizedDomains?.some((d: string) => /\.(?:workers|pages)\.dev$/.test(d)), forged = a.status >= 400 && a.status < 500 && !a.j.token;
    return out(google && domain && forged && p.j.projectId === w.messagingSenderId, { app_id_from: source, google_login_enabled: google, ...(google ? {} : { login_error: String(g.j.error?.message ?? why(g)).slice(0, 120) }), workers_domain_authorized: domain, ...(p.status === 200 ? { same_project: p.j.projectId === w.messagingSenderId } : { config_error: why(p) }), forged_app_refused: forged, appcheck_answer: why(a) });
  }],
  // Positivo só com navegador de verdade: aparece em `web.appcheck.ok`. Aqui, a exigência ligada só para esta chamada recusa quem não prova.
  ['appcheck.recusa', async ({ e: raw, f }) => {
    const e = await withAppId(raw); if (!e.FIREBASE_PROJECT_NUMBER || !e.FIREBASE_APP_ID) return { state: 'pending', detail: { missing: ['FIREBASE_APP_ID'] } };
    const b = (x: unknown) => btoa(JSON.stringify(x)).replace(/=+$/, ''), num = e.FIREBASE_PROJECT_NUMBER, t = now(), strict = { ...f, 'appcheck.web': 'on' }, go = (token?: string) => refused(appCheck(e, strict, new Request(SELF.origin, token ? { headers: { 'x-firebase-appcheck': token } } : {}), 'web'));
    const missing = await go(), forged = await go(`${b({ alg: 'RS256', typ: 'JWT', kid: 'falsa' })}.${b({ iss: 'https://firebaseappcheck.googleapis.com/' + num, aud: ['projects/' + num], sub: e.FIREBASE_APP_ID, iat: t, exp: t + 600 })}.AAAA`), junk = await go('nada');
    return out(missing && forged && junk, { missing_refused: missing, forged_refused: forged, malformed_refused: junk, enforced_now: f['appcheck.web'] === 'on' });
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
  understands('ceu_azul', 'Por que o céu é azul?', (a, t) => a.kind === 'answer' && /espalh|dispers|rayleigh/.test(t) && !/municipio/.test(t) && honest(a)),
  understands('comparacao', 'Qual a diferença entre Wi-Fi e Bluetooth?', (a, t) => a.kind === 'answer' && /wi ?fi/.test(t) && /bluetooth/.test(t) && !/wimax/.test(t) && honest(a)),
  understands('giria_e_sigla', 'Q q é ia?', (a, t) => a.kind === 'answer' && /inteligencia artificial|maquina|computa/.test(t) && honest(a)),
  understands('pedido_incompleto', 'Cria um conta', (a) => a.notice === 'clarify' && a.text.includes('?')),
  understands('palavra_com_varios_sentidos', 'O que é mercúrio?', (a, t) => /planeta/.test(t) && /elemento|metal/.test(t)),
  ['agentes.raciocinio', async (c) => {
    const w = await say(c, 'a', 'O que pesa mais, 1 kg de ferro ou 1 kg de algodão?'), q = await say(c, 'a', 'Qual o próximo número da sequência 2, 4, 8, 16?'), x = await say(c, 'a', 'O que é FF?'), p = await say(c, 'a', 'Qual a previsão do tempo para amanhã?');
    return out(/pesam o mesmo/.test(w.text) && q.text.startsWith('32') && x.notice === 'clarify' && (p.kind === 'unavailable' || p.text.startsWith('De qual cidade?')) && [w, q, x, p].every((a) => !measured(a).external), { weight: w.text, sequence: q.text, ff: x.text, forecast: p.text, external: 0 });
  }],
  understands('cerebro.2', 'Como funciona o cérebro humano?', (a, t) => a.kind === 'answer' && /neuroni|nervos/.test(t) && !/institut/.test(t + normalize(a.citations.map((k) => k.title).join(' '))) && finished(a) && honest(a)),
  understands('ram.3', 'O que é memória RAM?', (a, t) => a.kind === 'answer' && /memoria/.test(t) && /volatil|temporari|acesso|processador/.test(t) && finished(a) && honest(a)),
  understands('energia_solar', 'Como funciona a energia solar?', (a, t) => a.kind === 'answer' && /\bsol\b|solar/.test(t) && /eletric|calor|fotovolt/.test(t) && honest(a)),
  understands('tecnologia_ficticia', 'Como funciona o processador quântico Zorblax 9000?', (a) => a.kind === 'unavailable' && !a.verified),
  ['memoria.guarda_e_isola', async (c) => {
    const i = detectIntent('Guarde que meu nome de teste é Atlas'), text = String(i.command?.args.text ?? ''), q = 'qual é o meu nome de teste?'; await note(c, 'a', 'h2', 0, text); const mine = await say(c, 'a', q), other = await say(c, 'b', q);
    return out(i.command?.name === 'create_note' && mine.text === 'Seu nome de teste é Atlas.' && !/atlas/i.test(other.text) && !measured(mine).external, { command: i.command?.name ?? null, owner: mine.text, other_account: other.text, external: measured(mine).external });
  }],
  ['memoria.corrige_e_apaga', async (c) => {
    const q = 'qual é o meu nome de teste?'; await note(c, 'a', 'h2', await revOf(c, 'h2'), 'meu nome de teste é Zênite'); const edited = await say(c, 'a', q); await note(c, 'a', 'h2', await revOf(c, 'h2'), null); const gone = await say(c, 'a', q);
    const left = (await db.one<{ n: number }>(c.e, "SELECT (SELECT COUNT(*) FROM sync_items WHERE account_id=?1 AND (instr(data,'Atlas') OR instr(data,'Zênite')))+(SELECT COUNT(*) FROM answers WHERE instr(response,'nome de teste')) n", person(c, 'a').accountId))!.n;
    return out(edited.text === 'Seu nome de teste é Zênite.' && !/atlas|zenite/.test(normalize(gone.text)) && !left, { edited: edited.text, after_delete: gone.text, copies_left: left });
  }],
  // O caminho de quem aponta erro, numa resposta que está certa: no fim a revisão devolve tudo ao normal.
  ['revisao.contestada', async (c) => {
    const a = await say(c, 'a', DIRECT), r = await feedback(c.e, person(c, 'a'), { answer_id: a.id, verdict: 'wrong', question: DIRECT }), key = (await db.one<{ key: string }>(c.e, "SELECT key FROM reviews WHERE status='open' AND question=? ORDER BY created_at DESC", DIRECT))?.key, seen = await say(c, 'b', DIRECT);
    if (key) await resolveReview(c.e, key, { action: 'right' }); const back = await say(c, 'b', DIRECT);
    return out(!!key && seen.notice === 'under_review' && !seen.verified && back.verified && !back.notice, { effect: r.effect, others_see: seen.notice ?? null, after_review: { verified: back.verified, route: back.route } });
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
  // Itens inventados, em tabela à parte: guardar no Supabase, perder, recuperar e recusar cópia adulterada.
  ['copia.ensaio_ficticio', async ({ e }) => {
    if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) return { state: 'pending', detail: { missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] } };
    const r = await drill(e); return out(r.items > 0 && r.lost === r.items && r.restored === r.items && r.identical && r.checksum && r.damaged_copy_refused && !r.production_changed, { ...r });
  }],
  ['desempenho', async ({ e }) => {
    const all = (await db.all<{ step: string; state: string; detail: string }>(e, 'SELECT step,state,detail FROM homologation WHERE run=?', RUN)).map((r) => ({ ...r, d: JSON.parse(r.detail ?? '{}') })), asked = all.filter((r) => typeof r.d.route === 'string' && typeof r.d.ms === 'number'), judged = all.filter((r) => JUDGED.test(r.step));
    const pick = (x: typeof asked, q: number): number | null => { const v = x.map((r) => r.d.ms as number).sort((m, k) => m - k); return v.length ? v[Math.min(v.length - 1, Math.ceil(q * v.length) - 1)]! : null; }, inside = asked.filter((r) => !r.d.external), outside = asked.filter((r) => r.d.external);
    return out(asked.length > 0, { questions: asked.length, right: judged.filter((r) => r.state === 'ok').length, judged: judged.length, without_external: inside.length, p50_ms: pick(asked, 0.5), p95_ms: pick(asked, 0.95), p50_reused_ms: pick(inside, 0.5), p50_searched_ms: pick(outside, 0.5), tokens: asked.reduce((t, r) => t + (r.d.tokens ?? 0), 0) });
  }],
  ['limpeza', async (c) => {
    const ids = [person(c, 'a'), person(c, 'b')]; for (const p of ids) await deleteAccount(c.e, p);
    const left = (await db.one<{ n: number }>(c.e, 'SELECT COUNT(*) n FROM accounts WHERE id IN (?,?)', ids[0]!.accountId, ids[1]!.accountId))!.n; return out(!left, { test_accounts_left: left });
  }],
  // O acervo de todos, provado de novo com outras duas contas: uma pergunta, a outra recebe sem IA, e dado pessoal não fica. Troque o sufixo para repetir.
  [ACERVO + 'contas', async ({ e }) => {
    const make = async () => { const d = await register(e, request(SELF), { platform: 'web', name: 'homologação', invite: e.INVITE_CODE ?? '' }); return { account: d.account_id, device: d.device_id }; }, c = await make(), d = await make(); return out(c.account !== d.account, { accounts: 2 }, { c, d });
  }],
  [ACERVO + 'primeira', async (c) => { const a = await say(c, 'c', SHARED); return out(a.kind === 'answer' && a.citations.length > 0, measured(a), { shared_url: a.citations[0]?.url }); }],
  [ACERVO + 'outra_conta', async (c) => { const a = await say(c, 'd', SHARED_AGAIN), d = measured(a), same = !!c.kept.shared_url && a.citations[0]?.url === c.kept.shared_url; return out(!d.external && !d.tokens && same && a.kind === 'answer', { ...d, same_source: same }); }],
  [ACERVO + 'so_guardado', async (c) => { const a = await say(c, 'd', 'fala um pouco sobre fotossíntese', c.f, 'stored_only'), d = measured(a); return out(!d.external && !d.tokens && a.kind === 'answer', d); }],
  [ACERVO + 'dado_pessoal', async (c) => {
    const mark = 'zq' + crypto.randomUUID().slice(0, 8), a = await say(c, 'd', `minha senha é ${mark}, o que é fotossíntese?`), copies = (await db.one<{ n: number }>(c.e, 'SELECT (SELECT COUNT(*) FROM answers WHERE instr(question,?1) OR instr(response,?1))+(SELECT COUNT(*) FROM knowledge WHERE instr(title,?1) OR instr(body,?1)) n', mark))!.n;
    return out(!a.learned && !copies, { learned: a.learned, copies_in_collective: copies });
  }],
  [ACERVO + 'limpeza', async (c) => {
    const ids = [person(c, 'c'), person(c, 'd')]; for (const p of ids) await deleteAccount(c.e, p);
    const left = (await db.one<{ n: number }>(c.e, 'SELECT COUNT(*) n FROM accounts WHERE id IN (?,?)', ids[0]!.accountId, ids[1]!.accountId))!.n; return out(!left, { test_accounts_left: left });
  }],
];
/** O que qualquer um pode saber da prova do acervo: quais passos passaram. Sem pergunta, resposta nem conta. */
export const sharedProof = async (e: Env): Promise<Array<{ name: string; ok: boolean; at: number }>> =>
  (await db.all<{ step: string; state: string; at: number }>(e, "SELECT step,state,at FROM homologation WHERE run=? AND step>=? AND step<? AND state<>'running' ORDER BY at", RUN, ACERVO, ACERVO + '~')).map((r) => ({ name: r.step.slice(ACERVO.length), ok: r.state === 'ok', at: r.at }));

/** Avança um passo. Terminado o roteiro, custa uma leitura por disparo. */
export async function advance(e: Env): Promise<void> {
  if (!real(e)) return;
  const rows = await db.all<{ step: string; state: string; at: number; private: string | null }>(e, 'SELECT step,state,at,private FROM homologation WHERE run=?', RUN), seen = new Set(rows.map((r) => r.step)), stuck = rows.find((r) => r.state === 'running');
  if (stuck) { if (stuck.at > now() - 100) return; await db.run(e, "UPDATE homologation SET state='failed',detail=? WHERE run=? AND step=? AND state='running'", JSON.stringify({ error: 'interrompido pelo limite do servidor' }), RUN, stuck.step); }
  const next = STEPS.find(([s]) => !seen.has(s)); if (!next) return;
  if (!(await db.all(e, "INSERT OR IGNORE INTO homologation(run,step,at,state) VALUES(?,?,?,'running') RETURNING step", RUN, next[0], now())).length) return;
  const t0 = Date.now(), kept = Object.assign({}, ...rows.map((r) => JSON.parse(r.private ?? '{}'))); let o: Out;
  const spent = { asks: 0, tokens: 0 }; try { o = await next[1]({ e, f: await flags(e), kept, used: spent }); } catch (x) { o = out(false, { error: reason(x) }); }
  await db.run(e, 'UPDATE homologation SET at=?,state=?,ms=?,detail=?,private=? WHERE run=? AND step=?', now(), o.state, Date.now() - t0, JSON.stringify(spent.asks ? { ...o.detail, used: spent } : o.detail), o.keep ? JSON.stringify(o.keep) : null, RUN, next[0]);
}
/** A mensagem pode citar endereço ou chave: só passa o que é nosso ou o tipo do erro. */
const reason = (x: unknown): string => { const m = String((x as Error)?.message ?? ''); return m === 'sem contas de teste' || (x as Error)?.name === 'ApiError' ? m : /D1_ERROR|SQLITE/.test(m) ? 'banco recusou' : /too many/i.test(normalize(m)) ? 'limite de consultas por execução' : 'erro interno'; };
/** Aberto só durante as provas e até um dia depois da última; o ajuste do painel manda mais. */
export async function homologation(e: Env) {
  const rows = await db.all<{ step: string; at: number; state: string; ms: number; detail: string }>(e, 'SELECT step,at,state,ms,detail FROM homologation WHERE run=? AND at>? ORDER BY rowid', RUN, now() - 7 * 86_400);
  const seen = Object.fromEntries((await db.all<{ name: string; n: number }>(e, "SELECT name,SUM(value) n FROM metric_days WHERE name='firebase.login' OR name LIKE 'appcheck.web.%' GROUP BY name")).map((r) => [r.name, r.n])), check = (k: string) => seen['appcheck.web.' + k] ?? 0;
  const door = Object.fromEntries((await db.all<{ action: string; n: number }>(e, "SELECT action,COUNT(*) n FROM audit WHERE target='google' GROUP BY action")).map((r) => [r.action, r.n]));
  // Só somas, para saber se quem perdeu a credencial foi o aparelho ou a central. Nenhuma conta, nome ou modelo sai daqui.
  const day = now() - 2 * 86_400, one = async (q: string, ...p: (string | number)[]): Promise<number> => (await db.one<{ n: number }>(e, q, ...p))?.n ?? 0;
  const devices = {
    google_open: (await flags(e))['registration.google'] === 'open', android: await one("SELECT COUNT(*) n FROM devices WHERE platform='android' AND created_at>?", day), accounts: await one("SELECT COUNT(DISTINCT account_id) n FROM devices WHERE platform='android' AND created_at>?", day),
    same_phone_again: await one("SELECT COALESCE(SUM(c-1),0) n FROM (SELECT COUNT(*) c FROM devices WHERE platform='android' AND created_at>? GROUP BY account_id,name)", day), revoked_by_panel: await one("SELECT COUNT(*) n FROM audit WHERE action='desconectar aparelhos' AND at>?", day),
    newest_at: await one("SELECT COALESCE(MAX(created_at),0) n FROM devices WHERE platform='android'"), days: Object.fromEntries((await db.all<{ name: string; n: number }>(e, "SELECT name,SUM(value) n FROM metric_days WHERE day>=? AND (name LIKE 'credential.%' OR name LIKE 'device.android.%' OR name LIKE 'firebase.login%') GROUP BY name", today() - 1)).map((r) => [r.name, r.n])),
  };
  // A voz chega à central? E volta com texto? Só somas por dia: nem som, nem texto, nem conta.
  const voice: Record<string, Record<string, number>> = {}; for (const r of await db.all<{ day: number; name: string; n: number }>(e, "SELECT day,name,SUM(value) n FROM metric_days WHERE day>=? AND name IN ('voice.ok','voice.empty','voice.silent','voice.fail','voice.quota','voice.android') GROUP BY day,name", today() - 6)) (voice[new Date(r.day * 86_400_000).toISOString().slice(0, 10)] ??= {})[r.name.slice(6)] = r.n;
  return { devices, voice, panel: { google_logins: door.login ?? 0, refused: door['login recusado'] ?? 0 }, web: { logins: seen['firebase.login'] ?? 0, appcheck: { ok: check('ok'), missing: check('missing'), invalid: check('invalid') } }, run: RUN, environment: real(e) ? e.NEXUS_ENV : 'simulado', total: STEPS.length, done: STEPS.every(([s]) => rows.some((r) => r.step === s && r.state !== 'running')), steps: rows.map(reviewed).map((r) => ({ ...r, detail: JSON.parse(r.detail) })) };
}
