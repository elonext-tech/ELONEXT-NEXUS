import { db, now, type Env } from './env.ts';
import { count, incident, latencyBucket, limitOf, setFlag, takeAll } from './limits.ts';
import { egress } from './http.ts';
import type { Trace } from './live.ts';
import { rank, signals, spentToday, untilMidnight, type Skill } from './router.ts';
import { FREE_NEURONS, PROVIDERS, type Model, type Provider } from './registry.ts';

export interface Message { role: 'system' | 'user' | 'assistant'; content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> }
export interface Job { messages: Message[]; maxTokens: number; needs: 'text' | 'image'; privateData: boolean; allowTraining: boolean; hard: boolean; skill?: Skill | null; /** Só modelos cuja licença deixa guardar o texto no conhecimento coletivo. */ reusable?: boolean; signal?: AbortSignal; onDelta?: (text: string) => void; onReset?: () => void; trace?: Trace }
export interface Generated { text: string; provider: string; model: string; reusable: boolean; /** Informado pelo provedor; zero quando ele não informa. */ tokens: number }
export type NoModel = 'no_provider' | 'quota_exhausted' | 'provider_failed';
class ProviderError extends Error { readonly status: number; readonly retryAfter: number; constructor(status: number, retryAfter = 0) { super('provedor ' + status); this.status = status; this.retryAfter = retryAfter; } }

export interface Usage { cost?: unknown; total_tokens?: unknown; prompt_tokens?: unknown; completion_tokens?: unknown }
/** Consumo informado pelo provedor. O raciocínio do modelo só aparece no total, então conta como saída. Sem divisão informada, nada é estimado. */
export function tokensIn(u: Usage | undefined): { in: number; out: number; undivided: number; total: number } {
  const n = (x: unknown): number => Math.max(0, Math.round(Number(x)) || 0), i = n(u?.prompt_tokens), o = n(u?.completion_tokens), t = n(u?.total_tokens); if (!i && !o) return { in: 0, out: 0, undivided: t, total: t };
  const out = Math.max(o, t - i); return { in: i, out, undivided: 0, total: i + out };
}
/** Uma chamada no contador do provedor. "ok" quer dizer que a API respondeu, não que a resposta está certa. */
export async function tally(e: Env, id: string, ok: boolean, u: Usage | undefined, more: string[] = []): Promise<void> {
  const t = tokensIn(u); await count(e, [`provider.${id}.${ok ? 'ok' : 'fail'}`, ...(t.total ? [`provider.${id}.metered`] : []), ...more], { [`provider.${id}.tokens_in`]: t.in, [`provider.${id}.tokens_out`]: t.out, [`provider.${id}.tokens_undivided`]: t.undivided });
}
const OPEN_AFTER = 3, REST = 300, FIRST_MS = 6000;
/** Chave recusada, conta sem permissão ou modelo indisponível: insistir não resolve, então o provedor descansa uma hora, um dia se repetir, e os outros seguem. */
const SETUP = new Set([401, 403, 404]);
export const usable = (e: Env, f: Record<string, string>, p: Provider): boolean =>
  p.billing === 'free' && f['models.enabled'] !== 'off' && (f[`provider.${p.id}.enabled`] ?? (p.defaultOn ? 'on' : 'off')) === 'on' && (p.edge ? !!e.AI : !!(p.secret && e[p.secret]));
/** O modelo escolhido, se estiver na lista. Nome desconhecido desliga o provedor em vez de cair num padrão. */
export function modelOf(f: Record<string, string>, p: Provider): Model | null { const chosen = f[`provider.${p.id}.model`]; return (chosen ? p.models.find((m) => m.id === chosen) : p.models[0]) ?? null; }
/** Cobrança onde deveria ser zero: desliga o provedor até alguém olhar. */
export async function charged(e: Env, p: Provider, usage: { cost?: unknown } | undefined): Promise<boolean> {
  if (!(Number(usage?.cost) > 0)) return false;
  await setFlag(e, `provider.${p.id}.enabled`, 'off'); await incident(e, 'custo', `${p.label} informou custo diferente de zero e foi desligado`); return true;
}

/** Provider Router + Recovery Agent: um provedor por vez, no máximo três tentativas, sempre dentro da cota gratuita. */
export async function generate(e: Env, f: Record<string, string>, job: Job): Promise<Generated | NoModel> {
  const [resting, seen] = await Promise.all([db.all<{ provider: string; open_until: number; failures: number }>(e, 'SELECT provider,open_until,failures FROM breakers'), signals(e, PROVIDERS.map((p) => p.id))]), open = new Map(resting.map((b) => [b.provider, b]));
  const candidates = rank(PROVIDERS.flatMap((p) => { const m = usable(e, f, p) ? modelOf(f, p) : null; return m && m.caps.includes(job.needs) ? [{ p, m }] : []; })
    .filter(({ p, m }) => (!p.trains || job.allowTraining && !job.privateData) && (!job.reusable || m.reusable)), job.hard, job.skill ?? null, seen);
  if (!candidates.length) return 'no_provider';
  let why: NoModel = 'quota_exhausted', attempts = 0;
  for (const [i, { p, m }] of candidates.entries()) {
    if ((open.get(p.id)?.open_until ?? 0) > now()) { why = 'provider_failed'; continue; }
    for (let again = 0; again < 2 && attempts < 3; again++) {
      const own: [string, number, number] = [`provider:${p.id}`, Math.min(p.dailyRequests, Number(f[`provider.${p.id}.daily_requests`] ?? p.dailyRequests)), 1];
      const need: Array<[string, number, number]> = m.neurons ? [['neurons', Math.min(FREE_NEURONS, limitOf(f, 'neurons_per_day')), Math.ceil((size(job.messages) * m.neurons[0] + job.maxTokens * m.neurons[1]) / 1e6)], own] : [own];
      if (await takeAll(e, need) < need.length) break;
      attempts++;
      const t0 = Date.now(), end = job.trace?.hop('p-' + p.id); let sent = false, first = 0, usage: Usage | undefined; const spent = (u: Usage | undefined): void => { usage = u ?? usage; };
      // Calado por {@code FIRST_MS} com outro na fila: troca, em vez de deixar a pessoa olhando para nada.
      const cut = new AbortController(), other = attempts < 3 && candidates.slice(i + 1).some((c) => (open.get(c.p.id)?.open_until ?? 0) <= now()), timer = job.onDelta && other ? setTimeout(() => cut.abort(new ProviderError(504)), FIRST_MS) : undefined;
      const delta = job.onDelta && ((t: string) => { if (!first) { first = Date.now() - t0; clearTimeout(timer); } sent = true; job.onDelta!(t); }), signal = job.signal ? AbortSignal.any([job.signal, cut.signal]) : cut.signal;
      try {
        const text = (p.edge ? await workersAi(e, m, job, spent, signal, delta) : await openAiStyle(e, p, m, job, spent, signal, delta)).trim();
        if (!text) throw new ProviderError(502); end?.();
        if (open.has(p.id)) await db.run(e, 'DELETE FROM breakers WHERE provider=?', p.id);
        await tally(e, p.id, true, usage, [`model.${m.id}`, `provider.${p.id}.ms.${Math.min(60_000, Math.ceil((Date.now() - t0) / 500) * 500)}`, ...(first ? [`provider.${p.id}.first.${latencyBucket(first)}`] : [])]);
        return { text, provider: p.id, model: m.id, reusable: m.reusable, tokens: tokensIn(usage).total };
      } catch (raw) {
        const x = cut.signal.aborted && !job.signal?.aborted ? cut.signal.reason : p.edge && spentToday(raw) ? new ProviderError(429, untilMidnight()) : raw;
        end?.(false); if (job.signal?.aborted) throw x;
        if (sent) job.onReset?.();
        const status = x instanceof ProviderError ? x.status : 0, retry = x instanceof ProviderError ? x.retryAfter : 0; why = 'provider_failed';
        const failures = (open.get(p.id)?.failures ?? 0) + 1, trip = status === 429 || SETUP.has(status) || failures >= OPEN_AFTER;
        const until = trip ? now() + (retry || (SETUP.has(status) ? (failures > 1 ? 86_400 : 3600) : REST)) : 0;
        open.set(p.id, { provider: p.id, failures, open_until: until });
        await db.run(e, 'INSERT INTO breakers(provider,failures,open_until,last_error) VALUES(?1,?2,?3,?4) ON CONFLICT(provider) DO UPDATE SET failures=?2,open_until=?3,last_error=?4', p.id, failures, until, status ? `HTTP ${status}` : 'sem resposta');
        await tally(e, p.id, false, usage);
        if (p.edge && spentToday(raw)) for (const c of candidates) if (c.p.edge) open.set(c.p.id, { provider: c.p.id, failures, open_until: until });   // a cota é uma só para todos os da borda
        if (trip || status >= 400 && status < 500) break;
        await new Promise((ok) => setTimeout(ok, 150 + Math.random() * 350));
      } finally { clearTimeout(timer); }
    }
  }
  return why;
}
const size = (m: Message[]): number => Math.ceil(m.reduce((a, x) => a + (typeof x.content === 'string' ? x.content.length : 4000), 0) / 3);

async function workersAi(e: Env, m: Model, job: Job, spent: (u: Usage | undefined) => void, signal: AbortSignal, delta?: (t: string) => void): Promise<string> {
  const run = e.AI!.run(m.id, { messages: job.messages, max_tokens: job.maxTokens, stream: !!delta, ...(m.direct ? { chat_template_kwargs: { enable_thinking: false } } : {}) });
  let timer: ReturnType<typeof setTimeout> | undefined; const r = await Promise.race([run, new Promise<never>((_, no) => { timer = setTimeout(() => no(new ProviderError(504)), 25_000); signal.addEventListener('abort', () => no(signal.reason), { once: true }); })]).finally(() => clearTimeout(timer));
  spent(r?.usage); return delta && r instanceof ReadableStream ? readSse(r, delta, async (u) => spent(u), signal) : String(r.response ?? r.choices?.[0]?.message?.content ?? '');
}
export const payload = (p: Provider, m: Model, messages: Message[], max_tokens: number, stream: boolean) => ({ model: m.id, messages, max_tokens, temperature: 0.2, stream,
  // Sem este pedido, a resposta ao vivo chega sem o consumo.
  ...(stream ? { stream_options: { include_usage: true } } : {}),
  ...(p.id === 'groq' ? { reasoning_effort: 'low', include_reasoning: false } : {}), ...(p.id === 'gemini' ? { reasoning_effort: 'low' } : {}), ...(p.id === 'openrouter' ? { provider: { max_price: { prompt: 0, completion: 0 } } } : {}) });
async function openAiStyle(e: Env, p: Provider, m: Model, job: Job, spent: (u: Usage | undefined) => void, signal: AbortSignal, delta?: (t: string) => void): Promise<string> {
  const r = await egress(p.endpoint!, {
    method: 'POST', timeoutMs: 25_000, signal, headers: { authorization: 'Bearer ' + String(e[p.secret!]), 'content-type': 'application/json' },
    body: JSON.stringify(payload(p, m, job.messages, job.maxTokens, !!delta)),
  });
  if (!r.ok) { await r.body?.cancel(); throw new ProviderError(r.status, Math.min(86_400, Number(r.headers.get('retry-after')) || 0)); }
  if (delta && r.body && /event-stream/.test(r.headers.get('content-type') ?? '')) return readSse(r.body, delta, (u) => { spent(u); return charged(e, p, u); }, signal);
  const j = await r.json() as { choices?: Array<{ message?: { content?: string } }>; usage?: Usage }; spent(j.usage); await charged(e, p, j.usage); return j.choices?.[0]?.message?.content ?? '';
}
export async function readSse(body: ReadableStream<Uint8Array>, delta: (t: string) => void, usage?: (u: Usage) => Promise<unknown>, signal?: AbortSignal): Promise<string> {
  const reader = body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader(); let rest = '', out = '';
  // Quem cancela aqui solta também o modelo: a leitura presa termina na hora.
  const gone = new Promise<never>((_, no) => { const stop = (): void => { void reader.cancel().catch(() => {}); no(signal!.reason); }; if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true }); }); gone.catch(() => {});
  for (;;) {
    const { done, value } = await Promise.race([reader.read(), gone]); rest += value ?? '';
    const lines = rest.split('\n'); rest = done ? '' : lines.pop()!;
    for (const l of lines) {
      if (!l.startsWith('data:')) continue; const d = l.slice(5).trim(); if (!d || d === '[DONE]') continue;
      let j: any; try { j = JSON.parse(d); } catch { continue; }
      const spent = j.usage ?? j.x_groq?.usage; if (spent && usage) await usage(spent);
      const t = j.choices?.[0]?.delta?.content ?? j.response; if (typeof t === 'string' && t) { out += t; delta(t); if (out.length > 20_000) { await reader.cancel(); return out; } }
    }
    if (done) return out;
  }
}
