import { FREE_NEURONS, PROVIDERS } from './registry.ts';
import { INTEGRATIONS, SECRETS_PAGE, type Integration } from './integrations.ts';
import { backup, supabase } from './maintenance.ts';
import { charged, modelOf, payload, tally, tokensIn, type Usage } from './providers.ts';
import { ApiError, egress } from './http.ts';
import { db, now, type Env } from './env.ts';
import { audit, limitOf, take, used } from './limits.ts';
import { turso } from './turso.ts';

export interface Quota { used?: number; limit: number; remaining: number; unit: string; /** Quem conta: o próprio provedor ou só o contador da central. */ source: 'provedor' | 'central' }
type State = 'unused' | 'not_configured' | 'configured' | 'connected' | 'tested' | 'simulated' | 'error';
interface Check { at: number; simulated: number; connected: number; tested: number; ms: number; quota: string | null; error: string | null; answer: string | null }
/** O que o modelo respondeu a uma pergunta de resposta conhecida: responder não é acertar. */
export interface Proof { right: boolean; text: string; model: string; tokens_in: number; tokens_out: number; tokens_undivided: number }
const SUM = 'Quanto é 17 + 25? Responda só com o número.', prove = (text: string, right: RegExp, model: string, u: Usage | undefined): Proof => { const t = tokensIn(u); return { right: right.test(text), text: text.trim().slice(0, 80), model, tokens_in: t.in, tokens_out: t.out, tokens_undivided: t.undivided }; };
/** Quadrado vermelho de 32 px: prova a leitura de imagem com o menor envio possível. */
const RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAJ0lEQVR42u3NsQkAAAjAsP7/tF7hIASyp6lTCQQCgUAgEAgEgi/BAjLD/C5w/SM9AAAAAElFTkSuQmCC';
class Bad extends Error {}
interface Probe { connect(): Promise<unknown>; /** Ausente: não há como provar daqui sem ação da pessoa. */ test?(): Promise<Quota | void | false>; answer?: Proof }

export const real = (e: Env): boolean => e.NEXUS_ENV === 'homologacao' || e.NEXUS_ENV === 'producao';
const missing = (e: Env, i: Integration): string[] => i.id === 'd1' ? [] : i.id === 'kv' ? (e.HOT ? [] : ['ligação HOT']) : i.id === 'workers_ai' ? (e.AI ? [] : ['ligação AI']) : i.secrets.filter((k) => !e[k as keyof Env]);
/** Só o código e o significado: o corpo do erro pode repetir a chave. */
const status = (s: number): string => `HTTP ${s}: ${s === 401 || s === 403 ? 'credencial recusada' : s === 404 ? 'recurso não encontrado' : s === 429 ? 'cota esgotada' : s >= 500 ? 'serviço fora do ar' : 'pedido recusado'}`;
const checked = async (p: Promise<Response>): Promise<Response> => { const r = await p; if (!r.ok) { await r.body?.cancel(); throw new Bad(status(r.status)); } return r; };
const call = (url: string, init: RequestInit = {}): Promise<Response> => checked(egress(url, { ...init, timeoutMs: 15_000 }));

function probe(e: Env, f: Record<string, string>, id: string): Probe | null {
  const p = PROVIDERS.find((x) => x.id === (id === 'workers_ai' ? 'cloudflare' : id) && x.billing === 'free');
  if (p && id !== 'workers_ai') {
    const key = { authorization: 'Bearer ' + String(e[p.secret!]) }, base = p.endpoint!.replace('/chat/completions', ''), m = modelOf(f, p); let quota: Quota | undefined;
    const me: Probe = {
      async connect() {
        if (!m) throw new Bad('o modelo escolhido não está na lista autorizada');
        if (id === 'openrouter') {
          const d = ((await (await call(base + '/key', { headers: key })).json()) as any).data ?? {}, q = d.free_model_daily_requests;
          if (d.is_free_tier === false) throw new Bad('esta conta já comprou créditos; use uma conta sem créditos para garantir custo zero');
          if (q) quota = { used: q.used, limit: q.limit, remaining: q.remaining, unit: 'pedidos por dia', source: 'provedor' };
          const r = await egress(`${base}/models/${m.id}/endpoints`, { headers: key, timeoutMs: 15_000 }), live = r.ok && ((await r.json()) as any).data?.endpoints?.length; if (r.status === 404 || r.ok && !live) throw new Bad(`o OpenRouter não oferece mais o modelo ${m.id}`);
          if (!r.ok) throw new Bad(status(r.status)); return;
        }
        const list = ((await (await call(base + '/models', { headers: key })).json()) as any).data as Array<{ id: string }> | undefined;
        if (!list?.some((x) => x.id.replace(/^models\//, '') === m.id)) throw new Bad(`o modelo autorizado ${m.id} não aparece no catálogo da conta`);
      },
      async test() {
        // A API do Gemini não informa se o projeto tem faturamento: quem confere é o proprietário. Desligado no painel, nada é gerado.
        if (id === 'gemini' && f['provider.gemini.enabled'] === 'off') return false;
        if (!(await take(e, 'provider:' + p.id, p.dailyRequests))) throw new Bad('a cota diária da central para este provedor acabou');
        const r = await egress(p.endpoint!, { timeoutMs: 15_000, method: 'POST', headers: { ...key, 'content-type': 'application/json' }, body: JSON.stringify(payload(p, m!, [{ role: 'user', content: id === 'gemini' ? [{ type: 'text', text: 'Qual é a cor desta imagem? Uma palavra.' }, { type: 'image_url', image_url: { url: RED } }] : SUM }], 256, false)) }); await checked(Promise.resolve(r)).catch((x) => { throw id === 'openrouter' && r.status === 404 ? new Bad('a conta não permite modelos gratuitos que usam o conteúdo: veja openrouter.ai/settings/privacy') : x; }); const j = await r.json() as any;
        const said = String(j.choices?.[0]?.message?.content ?? ''); await tally(e, p.id, !!said.trim(), j.usage); if (await charged(e, p, j.usage)) throw new Bad('o provedor informou custo diferente de zero e foi desligado'); if (!said.trim()) throw new Bad('resposta sem conteúdo'); me.answer = prove(said, id === 'gemini' ? /vermelh/i : /\b42\b/, m!.id, j.usage);
        const limit = Number(r.headers.get('x-ratelimit-limit-requests')), left = Number(r.headers.get('x-ratelimit-remaining-requests')); if (limit) quota = { limit, remaining: left, unit: 'pedidos por dia', source: 'provedor' };
        return quota;
      },
    }; return me;
  }
  switch (id) {
    case 'workers_ai': { const me: Probe = { connect: async () => {}, async test() { const m = modelOf(f, p!); if (!m) throw new Bad('modelo fora da lista autorizada'); if (!(await take(e, 'neurons', Math.min(FREE_NEURONS, limitOf(f, 'neurons_per_day')), 5))) throw new Bad('a cota diária de neurônios acabou'); const r = await e.AI!.run(m.id, { messages: [{ role: 'user', content: SUM }], max_tokens: 16 }), said = String(r?.response ?? r?.choices?.[0]?.message?.content ?? ''); await tally(e, 'cloudflare', !!said.trim(), r?.usage); if (!said.trim()) throw new Bad('resposta vazia'); me.answer = prove(said, /\b42\b/, m.id, r.usage); } }; return me; }
    case 'd1': return { connect: () => db.one(e, 'SELECT 1'), async test() { const k = 'diagnostico:' + crypto.randomUUID(); await db.run(e, 'INSERT INTO leases(key,until) VALUES(?,?)', k, now()); const back = await db.all(e, 'DELETE FROM leases WHERE key=? RETURNING key', k); if (back.length !== 1) throw new Bad('gravou, mas não leu de volta'); } };
    case 'kv': return { connect: () => e.HOT!.get('diagnostico'), async test() { const v = String(now()); await e.HOT!.put('diagnostico', v, { expirationTtl: 60 }); if ((await e.HOT!.get('diagnostico')) === null) throw new Bad('gravou, mas não leu de volta'); } };
    case 'supabase': return { connect: () => checked(supabase(e, '?select=first_after&limit=1')).catch((x) => { throw x instanceof Bad && x.message.startsWith('HTTP 404') ? new Bad('tabela nexus_backup ausente: rode infra/supabase/schema.sql') : x; }), async test() { if ((await backup(e)) !== 'feita') throw new Bad('conectou, mas a cópia não foi gravada'); } };
    case 'turso': { const d = turso(e.TURSO_URL!, e.TURSO_TOKEN!); return { connect: () => d.prepare('SELECT 1').all(), async test() { try { await d.prepare('SELECT COUNT(*) n FROM checks').all(); } catch (x) { throw /no such table/.test(String(x)) ? new Bad('conectou, mas falta aplicar o esquema (docs/RECOVERY.md)') : x; } } }; }
    case 'firebase': return { connect: () => call('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'), async test() { return (await db.one(e, 'SELECT 1 FROM accounts WHERE firebase_uid IS NOT NULL LIMIT 1')) || (await db.one(e, "SELECT 1 FROM audit WHERE action='login' AND target='google' LIMIT 1")) ? undefined : false; } };
    default: return null;
  }
}
async function ownQuota(e: Env, f: Record<string, string>, id: string): Promise<Quota | null> {
  const make = async (bucket: string, limit: number, unit: string): Promise<Quota> => { const u = await used(e, bucket); return { used: u, limit, remaining: Math.max(0, limit - u), unit, source: 'central' }; };
  if (id === 'workers_ai') return make('neurons', Math.min(FREE_NEURONS, limitOf(f, 'neurons_per_day')), 'neurônios por dia'); if (id === 'd1') return make('global', limitOf(f, 'global_per_day'), 'perguntas por dia');
  const p = PROVIDERS.find((x) => x.id === id); return p ? make('provider:' + id, Math.min(p.dailyRequests, Number(f[`provider.${id}.daily_requests`] ?? p.dailyRequests)), 'pedidos por dia') : null;
}
async function view(e: Env, f: Record<string, string>, i: Integration, c: Check | undefined) {
  const lack = missing(e, i), configured = !lack.length, ok = c && configured ? c : undefined, sim = !!ok?.simulated, at = ok?.at, fresh = ok?.quota && now() - ok.at < 86_400 ? JSON.parse(ok.quota) as Quota : null;
  const state: State = i.need === 'não usar' ? 'unused' : !configured ? 'not_configured' : !ok ? 'configured' : ok.error ? 'error' : sim ? 'simulated' : ok.tested ? 'tested' : 'connected';
  return {
    id: i.id, label: i.label, need: i.need, role: i.role, free: i.free, panel: i.panel, steps: i.steps, secrets: i.secrets, links: i.links ?? [], state, configured, missing: lack,
    connected: ok && !sim ? { ok: !!ok.connected, at } : null, tested: ok && !sim && ok.tested ? { ok: true, at, ms: ok.ms } : null, simulated: sim ? { ok: !ok!.error, at } : null, answer: ok?.answer ? JSON.parse(ok.answer) as Proof : null,
    quota: configured && i.need !== 'não usar' ? fresh ?? await ownQuota(e, f, i.id) : null, error: ok?.error ? { at, detail: ok.error } : null,
  };
}
export async function diagnostics(e: Env, f: Record<string, string>) {
  const rows = new Map((await db.all<Check & { service: string }>(e, 'SELECT * FROM checks')).map((r) => [r.service, r]));
  return { environment: real(e) ? e.NEXUS_ENV : 'simulado', secrets_page: SECRETS_PAGE, services: await Promise.all(INTEGRATIONS.map((i) => view(e, f, i, rows.get(i.id)))) };
}
/** Conecta e faz a menor operação que prova o serviço. Dez por dia para cada um. */
export async function diagnose(e: Env, f: Record<string, string>, id: string) {
  const i = INTEGRATIONS.find((x) => x.id === id); if (!i || i.need === 'não usar') throw new ApiError('not_found');
  const environment = real(e) ? e.NEXUS_ENV : 'simulado'; if (missing(e, i).length) return { environment, ...(await view(e, f, i, undefined)) };
  if (!(await take(e, 'diag:' + id, 10))) throw new ApiError('rate_limited', 'Este serviço já foi testado dez vezes hoje.', 3600);
  const c: Check = { at: now(), simulated: real(e) ? 0 : 1, connected: 0, tested: 0, ms: 0, quota: null, error: null, answer: null }, t0 = Date.now(), p = probe(e, f, id)!;
  try { await p.connect(); c.connected = 1; const q = await p.test?.(); c.tested = q === false ? 0 : 1; if (q) c.quota = JSON.stringify(q); if (p.answer) c.answer = JSON.stringify(p.answer); }
  catch (x) { c.error = x instanceof Bad ? x.message : /HTTP (\d{3})/.exec(String(x)) ? status(Number(/HTTP (\d{3})/.exec(String(x))![1])) : 'sem resposta do serviço'; }
  c.ms = Date.now() - t0;
  await db.run(e, 'INSERT OR REPLACE INTO checks(service,at,simulated,connected,tested,ms,quota,error,answer) VALUES(?,?,?,?,?,?,?,?,?)', id, c.at, c.simulated, c.connected, c.tested, c.ms, c.quota, c.error, c.answer);
  // Teste aprovado solta o provedor; recusa de conta o segura até o próximo teste aprovado, em vez de insistir a cada pergunta.
  const provider = PROVIDERS.find((x) => x.id === (id === 'workers_ai' ? 'cloudflare' : id))?.id;
  if (provider && c.tested) await db.run(e, "DELETE FROM breakers WHERE provider=?1 OR provider LIKE ?1||'/%'", provider);
  else if (provider && /^HTTP 40[134]|não permite|não oferece/.test(c.error ?? '')) await db.run(e, 'INSERT OR REPLACE INTO breakers(provider,failures,open_until,last_error) VALUES(?,2,?,?)', provider, now() + 30 * 86_400, c.error);
  await audit(e, 'administrador', 'diagnóstico', id, c.error ?? 'ok');
  return { environment, ...(await view(e, f, i, c)) };
}
