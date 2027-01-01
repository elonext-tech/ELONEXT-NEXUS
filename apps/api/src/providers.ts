import { db, now, type Env } from './env.ts';
import { note, refund } from './ledger.ts';
import { count, incident, latencyBucket, limitOf, setFlag } from './limits.ts';
import { egress } from './http.ts';
import { maskCredentials, protectJob, protectedStream, secretValues } from './dlp.ts';
import type { Trace } from './live.ts';
import { rank, signals, windowOf, type Skill } from './router.ts';
import { FREE_NEURONS, PROVIDERS, type Model, type Provider } from './registry.ts';

export interface Message { role: 'system' | 'user' | 'assistant'; content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> }
export interface Job { /** O pedido leva trechos de fonte pública: endereço de museu ou nome de autor neles não torna o pedido privado. A pergunta é classificada por quem chama. */ sourced?: boolean; /** De quem é o pedido e quantas chamadas por dia ela pode: conta cada uma que sai, e não a que foi cancelada antes. */ account?: { id: string; limit: number; /** Alcança o provedor que só pode ser usado em teste. */ trial?: boolean }; /** Recebe por que cada provedor ficou de fora. */ steps?: string[]; /** Só este provedor: para conferir se ele responde. */ only?: string; messages: Message[]; maxTokens: number; needs: 'text' | 'image'; privateData: boolean; allowTraining: boolean; hard: boolean; /** Para que serve: só desempata. */ skill?: Skill | null; /** Só modelos cuja licença deixa guardar o texto no conhecimento coletivo. */ reusable?: boolean; signal?: AbortSignal; onDelta?: (text: string) => void; onReset?: () => void; trace?: Trace }
export interface Generated { text: string; provider: string; model: string; reusable: boolean; /** Informado pelo provedor; zero quando ele não informa. */ tokens: number }
export type NoModel = 'no_provider' | 'quota_exhausted' | 'provider_failed';
class ProviderError extends Error { readonly status: number; readonly retryAfter: number; /** A cota é de todos os modelos da borda, não só deste. */ readonly shared: boolean; /** Qual cota acabou, quando o provedor diz. */ readonly per: string; /** Vale para todos os modelos do provedor: chave, conta ou cota somada. */ readonly account: boolean; constructor(status: number, retryAfter = 0, shared = false, per = '', account = status === 401 || status === 403) { super('provedor ' + status); this.status = status; this.retryAfter = retryAfter; this.shared = shared; this.per = per; this.account = account; } }
/** Segundos até a cota diária do Google voltar: meia-noite na Califórnia. */
const untilPacific = (): number => { const [h, m, s] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now() * 1000).split(':').map(Number); return 86_400 - (h! * 3600 + m! * 60 + s!); };
/** O Google diz qual cota acabou e quanto esperar só no corpo do erro, sem cabeçalho. Lê o nome da cota e o prazo; o resto do texto não sai daqui. */
export function refused(status: number, body: string, retryAfter = 0): ProviderError {
  if (status === 404) return new ProviderError(404, retryAfter, false, '', /data policy|guardrail/i.test(body));
  if (status !== 429) return new ProviderError(status, retryAfter);
  if (/PerDay|free-models-per-day/i.test(body)) return new ProviderError(429, Math.max(retryAfter, /PerDay/.test(body) ? untilPacific() : 86_400 - (now() % 86_400)), false, ' por dia', /free-models-per-day/i.test(body));
  const wait = Number(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body)?.[1] ?? 0); return new ProviderError(429, retryAfter || Math.min(3600, wait), false, /PerMinute/i.test(body) ? ' por minuto' : '');
}

export interface Usage { cost?: unknown; total_tokens?: unknown; prompt_tokens?: unknown; completion_tokens?: unknown }
/** Consumo informado pelo provedor. O raciocínio do modelo só aparece no total, então conta como saída. Sem divisão informada, nada é estimado. */
export function tokensIn(u: Usage | undefined): { in: number; out: number; undivided: number; total: number } {
  const n = (x: unknown): number => Math.max(0, Math.round(Number(x)) || 0), i = n(u?.prompt_tokens), o = n(u?.completion_tokens), t = n(u?.total_tokens); if (!i && !o) return { in: 0, out: 0, undivided: t, total: t };
  const out = Math.max(o, t - i); return { in: i, out, undivided: 0, total: i + out };
}
/** Uma chamada no contador do provedor. "ok" quer dizer que a API respondeu, não que a resposta está certa. */
export async function tally(e: Env, id: string, ok: boolean, u: Usage | undefined, more: string[] = []): Promise<void> {
  await count(e, ...used(id, ok, u, more));
}
function used(id: string, ok: boolean, u: Usage | undefined, more: string[] = []): [string[], Record<string, number>] {
  const t = tokensIn(u); return [[`provider.${id}.${ok ? 'ok' : 'fail'}`, `now.${id}.${windowOf()}.${ok ? 'ok' : 'fail'}`, ...(t.total ? [`provider.${id}.metered`] : []), ...more], { [`provider.${id}.tokens_in`]: t.in, [`provider.${id}.tokens_out`]: t.out, [`provider.${id}.tokens_undivided`]: t.undivided }];
}
const OPEN_AFTER = 3, REST = 300;
/** Chave recusada, conta sem permissão ou modelo indisponível: insistir não resolve, então o provedor descansa uma hora, um dia se repetir, e os outros seguem. */
const SETUP = new Set([401, 403, 404]);
export const usable = (e: Env, f: Record<string, string>, p: Provider): boolean =>
  p.billing === 'free' && f['models.enabled'] !== 'off' && (f[`provider.${p.id}.enabled`] ?? (p.defaultOn ? 'on' : 'off')) === 'on' && (p.edge ? !!e.AI : !!(p.secret && e[p.secret]));
/** Os modelos que podem ser chamados: todos os da lista ou, com um escolhido no painel, só ele. Nome desconhecido desliga o provedor em vez de cair num padrão. */
export function modelsOf(f: Record<string, string>, p: Provider): Model[] { const chosen = f[`provider.${p.id}.model`]; return chosen ? p.models.filter((m) => m.id === chosen) : p.models; }
export const modelOf = (f: Record<string, string>, p: Provider): Model | null => modelsOf(f, p)[0] ?? null;
/** A pausa de um modelo só, para os irmãos dele continuarem. */
export const pauseKey = (p: Provider, m: Model): string => `${p.id}/${m.id}`;
/** Cobrança onde deveria ser zero: desliga o provedor até alguém olhar. */
export async function charged(e: Env, p: Provider, usage: { cost?: unknown } | undefined): Promise<boolean> {
  if (!(Number(usage?.cost) > 0)) return false;
  await setFlag(e, `provider.${p.id}.enabled`, 'off'); await incident(e, 'custo', `${p.label} informou custo diferente de zero e foi desligado`); return true;
}

/** Os aplicativos desistem de ler em 25 segundos: o total fica abaixo disso, para a segunda tentativa ainda chegar a alguém. Enquanto o texto chega aos poucos, só o silêncio é demora. */
const PATIENCE = (tokens: number): number => (tokens > 600 ? 16_000 : 12_000), TOTAL = 20_000, IDLE = 10_000, LEAST = 3000, /** Ao vivo e com outro modelo na fila, calado por este tempo já é demora. */ FIRST = 7000;
/**
 * Conta externa gratuita aceita poucas chamadas por minuto. Duas de cada vez por instância: quando ela recusa, no máximo duas pessoas esperam à toa,
 * e as outras já foram para o modelo seguinte. A pausa gravada no banco vale para todas as instâncias.
 */
const AT_ONCE = 2, flying = new Map<string, number>(), /** Com falha recente nesta instância, ainda sem acerto depois. */ failing = new Set<string>();
const busy = (p: Provider): boolean => !p.edge && (flying.get(p.id) ?? 0) >= AT_ONCE;
/** Pausa depois de recusa: o tempo que o provedor pediu ou, sem isso, cada vez mais longa. */
const pause = (status: number, retry: number, failures: number): number => (retry ? Math.max(5, Math.ceil(retry)) : SETUP.has(status) ? (failures > 1 ? 86_400 : 3600) : Math.min(3600, 60 * 4 ** Math.min(3, failures - 1)));

interface Budget { room: boolean; /** O dia da reserva. */ win: number; open: Map<string, { open_until: number; failures: number; last_error: string | null }>; used: Map<string, number> }
/** Reserva tudo o que a chamada gasta ou nada, e só se o provedor não estiver em pausa neste instante. Na mesma ida vem o estado dos outros. */
async function reserve(e: Env, p: Provider, m: Model, costs: Array<[bucket: string, amount: number, limit: number]>, watch: string[]): Promise<Budget> {
  const win = Math.floor(now() / 86_400), j = JSON.stringify(costs), F = (n: number, from = 'value'): string => `json_extract(${from},'$[${n}]')`;
  const r = await e.DB.batch<any>([
    db.st(e, 'SELECT provider,open_until,failures,last_error FROM breakers'), db.st(e, 'SELECT bucket,used FROM quota WHERE bucket IN (SELECT value FROM json_each(?)) AND win=?', JSON.stringify(watch), win),
    db.st(e, `INSERT INTO quota(bucket,win,used,expires_at) SELECT ${F(0)},?2,${F(1)},?3 FROM json_each(?1)
      WHERE NOT EXISTS(SELECT 1 FROM json_each(?1) j LEFT JOIN quota q ON q.bucket=${F(0, 'j.value')} AND q.win=?2 WHERE COALESCE(q.used,0)+${F(1, 'j.value')}>${F(2, 'j.value')}) AND NOT EXISTS(SELECT 1 FROM breakers WHERE provider IN (?4,?6) AND open_until>?5)
      ON CONFLICT(bucket,win) DO UPDATE SET used=used+excluded.used RETURNING bucket`, j, win, (win + 2) * 86_400, p.id, now(), pauseKey(p, m)),
  ]);
  return { win, room: r[2]!.results.length > 0, open: new Map(r[0]!.results.map((b) => [b.provider, b])), used: new Map(r[1]!.results.map((q) => [q.bucket, q.used])) };
}
/** Provider Router + Recovery Agent: um modelo por vez, no máximo três tentativas, sempre dentro da cota gratuita. Falhou, passa ao seguinte, de outro provedor; cota de um modelo esgotada, ao irmão dele. Só repete o mesmo se não houver outro. */
export async function generate(e: Env, f: Record<string, string>, job: Job): Promise<Generated | NoModel> {
  job = protectJob(e, job);
  const protectedValues = secretValues(e);
  const can = PROVIDERS.flatMap((p) => usable(e, f, p) ? modelsOf(f, p).slice(0, job.only ? 1 : undefined).filter((m) => m.caps.includes(job.needs)).map((m) => ({ p, m })) : [])
    .filter(({ p, m }) => (!job.only || p.id === job.only) && (!p.trial || (job.account?.trial || job.only === p.id) && !job.privateData) && (!p.trains || job.allowTraining && !job.privateData) && (!job.reusable || m.reusable));
  // Pergunta fácil fica no modelo barato da própria borda; difícil começa pelo melhor. O que se mediu hoje muda a ordem.
  const line = (can.length < 2 ? can : rank(can, job.hard, job.skill ?? null, await signals(e, PROVIDERS.map((p) => p.id)))).map((x) => ({ ...x, again: false }));
  if (!line.length) return 'no_provider';
  const start = Date.now(), left = (): number => start + TOTAL - Date.now(), costs = (p: Provider, m: Model): Array<[string, number, number]> => [
    ...(m.neurons ? [['neurons', Math.ceil((size(job.messages) * m.neurons[0] + job.maxTokens * m.neurons[1]) / 1e6), Math.min(FREE_NEURONS, limitOf(f, 'neurons_per_day'))] as [string, number, number]] : []), [`provider:${p.id}`, 1, Math.min(p.dailyRequests, Number(f[`provider.${p.id}.daily_requests`] ?? p.dailyRequests))], ...(m.daily ? [[`model:${pauseKey(p, m)}`, 1, m.daily] as [string, number, number]] : []),
    ...(job.account ? [['models:' + job.account.id, 1, job.account.limit] as [string, number, number]] : [])];
  const watch = ['neurons', ...(job.account ? ['models:' + job.account.id] : []), ...new Set(line.flatMap((x) => ['provider:' + x.p.id, ...(x.m.daily ? ['model:' + pauseKey(x.p, x.m)] : [])]))]; let why: NoModel = 'quota_exhausted', attempts = 0, sends = 0;
  const resting = (b: Budget, x: { p: Provider; m: Model }) => [b.open.get(x.p.id), b.open.get(pauseKey(x.p, x.m))].find((o) => (o?.open_until ?? 0) > now());
  /** Quem ficou de fora e por quê, para o painel. Diz se o limite é da NEXUS ou do provedor. */
  const out: string[] = [], skip = (x: { p: Provider; m: Model }, b: Budget): void => { const o = resting(b, x), full = costs(x.p, x.m).find(([k, n, max]) => (b.used.get(k) ?? 0) + n > max)?.[0] ?? '', [code, text] = o ? ['pausa', `em pausa depois de ${o.last_error ?? 'falha'}`] : full === 'neurons' ? ['neuronios', 'limite diário de neurônios da NEXUS'] : full.startsWith('models:') ? ['conta', 'limite diário desta conta na NEXUS'] : full.startsWith('model:') ? ['modelo', 'limite diário da NEXUS para este modelo'] : ['provedor', 'limite diário da NEXUS para este provedor'], tag = code === 'modelo' || o && o !== b.open.get(x.p.id) ? `${x.p.id} (${x.m.id})` : x.p.id; if (!out.some((t) => t.startsWith(tag + ':'))) { out.push(`${tag}: ${text}`); note(e, [`provider.${x.p.id}.skip.${code}`]); job.steps?.push(`limite:${code}:${x.p.id}`); } };
  while (line.length && attempts < 3 && sends < 6 && left() > LEAST) {
    let at = line.findIndex((x) => !busy(x.p)); if (at < 0) { if (left() > TOTAL - 6000) { await sleep(100); if (job.signal?.aborted) throw job.signal.reason; continue; } at = 0; }   // só resta quem está ocupado: espera a vez
    const { p, m, again } = line.splice(at, 1)[0]!; flying.set(p.id, (flying.get(p.id) ?? 0) + 1);
    try {
      const b = await reserve(e, p, m, costs(p, m), watch);
      if (!b.room) {
        // Quem está em pausa ou sem cota sai da fila agora, sem gastar uma ida cada.
        skip({ p, m }, b); if (resting(b, { p, m })) why = 'provider_failed';
        for (let i = line.length; i--;) { const x = line[i]!; if (resting(b, x)) why = 'provider_failed'; else if (!costs(x.p, x.m).some(([k, n, max]) => (b.used.get(k) ?? 0) + n > max)) continue; skip(x, b); line.splice(i, 1); }
        continue;
      }
      // Cancelado entre a reserva e o envio: nada saiu daqui, então nada foi gasto.
      if (job.signal?.aborted) { refund(e, b.win, costs(p, m).map(([k, n]) => [k, n])); throw job.signal.reason; }
      attempts++; sends++;
      const t0 = Date.now(), end = job.trace?.hop('p-' + p.id, m.id), wait = Math.min(PATIENCE(job.maxTokens), left(), job.onDelta && line.length ? (p.prefer ? 3000 : FIRST) : TOTAL); let sent = false, first = 0, over = false, usage: Usage | undefined; const spent = (u: Usage | undefined): void => { usage = u ?? usage; };
      const guard = job.onDelta && protectedStream(protectedValues, (t) => { if (over) return; first ||= Math.max(1, Date.now() - t0); sent = true; job.onDelta!(t); }, job.onReset);
      const delta = guard && ((t: string) => { if (!over) guard.push(t); });   // o que chega depois da desistência não se mistura à próxima resposta
      try {
        const raw = (p.edge ? await workersAi(e, m, job, wait, spent, delta) : await openAiStyle(e, p, m, job, wait, spent, delta)).trim();
        const text = guard ? guard.finish(raw) : maskCredentials(raw, protectedValues);
        if (!text) throw new ProviderError(502); end?.(true, out.join('; '));
        // A contagem é de falhas seguidas: um acerto a zera, mesmo que a falha seja de outro pedido que corria junto. Pausa em vigor fica: outro pode ter levado um 429 enquanto este esperava.
        const key = pauseKey(p, m); if (b.open.has(p.id) || b.open.has(key) || failing.has(p.id)) { failing.delete(p.id); await db.run(e, 'DELETE FROM breakers WHERE provider IN (?,?) AND open_until<=?', p.id, key, now()); }
        // A reserva é pelo pior caso; o que o modelo não gastou volta para os próximos.
        const real = tokensIn(usage); if (m.neurons && real.in && real.out) refund(e, b.win, [['neurons', costs(p, m)[0]![1] - Math.ceil((real.in * m.neurons[0] + real.out * m.neurons[1]) / 1e6)]]);
        note(e, ...used(p.id, true, usage, [`model.${m.id}`, `provider.${p.id}.ms.${Math.min(60_000, Math.ceil((Date.now() - t0) / 500) * 500)}`, ...(first ? [`provider.${p.id}.first.${latencyBucket(first)}`] : [])]));
        return { text, provider: p.id, model: m.id, reusable: m.reusable, tokens: tokensIn(usage).total };
      } catch (x) {
        over = true; if (job.signal?.aborted) { end?.(false, 'cancelado pela pessoa'); note(e, [`provider.${p.id}.cancelled`]); throw x; }
        if (sent) job.onReset?.();
        const known = x instanceof ProviderError ? x : null, status = known?.status ?? (/timeout/i.test((x as Error)?.name ?? '') ? 504 : 0), said = status === 504 ? 'demorou demais' : status ? `HTTP ${status}${known?.per ?? ''}` : 'sem resposta'; why = 'provider_failed'; end?.(false, said); out.push(`${p.id}: ${said}`); job.steps?.push(`falha:${p.id}:${said}`); note(e, ...used(p.id, false, usage, [`provider.${p.id}.error.${said}`]));
        // A borda recusou antes de rodar o modelo: nenhum neurônio foi gasto.
        if (m.neurons && (status === 429 || status === 404)) refund(e, b.win, [['neurons', costs(p, m)[0]![1]]]);
        if (status === 413) continue;   // o texto não cabe neste modelo: o defeito é do pedido, e os outros continuam podendo usá-lo
        // Recusa por cota ou modelo retirado é só daquele modelo; chave recusada e cota somada são do provedor inteiro. Recusa não gasta tentativa: ninguém esperou.
        const many = modelsOf(f, p).length > 1, trip = status === 429 || SETUP.has(status), alone = many && trip && !known?.account, key = alone ? pauseKey(p, m) : p.id; if (trip) attempts--;
        failing.add(p.id); const failures = (b.open.get(key)?.failures ?? 0) + 1, whole = known?.shared ? PROVIDERS.filter((o) => o.edge).map((o) => o.id) : [key], others = line.length > 0, save = `INSERT INTO breakers(provider,failures,open_until,last_error) SELECT value,1,?2,?4 FROM json_each(?1) WHERE true
          ON CONFLICT(provider) DO UPDATE SET failures=failures+1,open_until=max(open_until,CASE WHEN ?2=0 AND failures+1>=${OPEN_AFTER} THEN ?3 ELSE ?2 END),last_error=?4`;
        await db.run(e, save, JSON.stringify(whole), trip ? now() + pause(status, known?.retryAfter ?? 0, failures) : 0, now() + REST, said);
        // Falha passageira: este modelo descansa já, porque os irmãos respondem no lugar; o provedor, só depois de três seguidas.
        if (many && !trip && others) await db.run(e, save, JSON.stringify([pauseKey(p, m)]), now() + REST, 0, said);
        if (known?.shared) for (let i = line.length; i--;) if (line[i]!.p.edge) line.splice(i, 1);
        if (!alone) { const kin = line.filter((x) => x.p === p), rest = line.filter((x) => x.p !== p); if (kin.length) line.splice(0, line.length, ...rest, ...(trip ? [] : kin)); }
        // Falha passageira merece outra chance, depois dos demais. Quem demorou demais, não: a pessoa já esperou.
        if (!trip && !again && status !== 504 && !(status >= 400 && status < 500) && !(many && others)) { if (!line.length) await sleep(150 + Math.random() * 350); line.push({ p, m, again: true }); }
      }
    } finally { flying.set(p.id, flying.get(p.id)! - 1); }
  }
  return why;
}
const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));
const size = (m: Message[]): number => Math.ceil(m.reduce((a, x) => a + (typeof x.content === 'string' ? x.content.length : 4000), 0) / 3);

/** A ligação com a Workers AI não devolve código HTTP, só um texto. Sem lê-lo, cota esgotada parecia falha passageira e cada pedido insistia nos quatro modelos. */
export function edgeError(x: unknown): ProviderError {
  if (x instanceof ProviderError) return x; const t = String((x as Error)?.message ?? x);
  if (/daily free allocation|neurons/i.test(t)) return new ProviderError(429, 86_400 - (now() % 86_400), true);
  if (/capacity|too many requests|rate limit|\b429\b/i.test(t)) return new ProviderError(429, 30); if (/no such model|model not found/i.test(t)) return new ProviderError(404); return new ProviderError(0);
}
async function workersAi(e: Env, m: Model, job: Job, wait: number, spent: (u: Usage | undefined) => void, delta?: (t: string) => void): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined, stop: (() => void) | undefined; let arm = (_: number): void => {};
  const late = new Promise<never>((_, no) => { arm = (ms) => { clearTimeout(timer); timer = setTimeout(() => no(new ProviderError(504)), ms); }; arm(wait); stop = () => no(job.signal!.reason); job.signal?.addEventListener('abort', stop); });
  const work = async (): Promise<string> => { const r = await e.AI!.run(m.id, { messages: job.messages, max_tokens: job.maxTokens, stream: !!delta, ...(m.direct ? { chat_template_kwargs: { enable_thinking: false } } : {}) }); spent(r?.usage); return delta && r instanceof ReadableStream ? readSse(r, (t) => { arm(IDLE); delta(t); }, async (u) => spent(u)) : String(r.response ?? r.choices?.[0]?.message?.content ?? ''); };
  try { return await Promise.race([work(), late]); } catch (x) { if (job.signal?.aborted) throw x; throw edgeError(x); } finally { clearTimeout(timer); job.signal?.removeEventListener('abort', stop!); }
}
export const payload = (p: Provider, m: Model, messages: Message[], max_tokens: number, stream: boolean) => ({ model: m.id, messages, max_tokens: max_tokens + (m.think ?? 0), temperature: 0.2, stream,
  // Sem este pedido, a resposta ao vivo chega sem o consumo.
  ...(stream ? { stream_options: { include_usage: true } } : {}),
  ...(p.id === 'groq' ? m.id.startsWith('openai/') ? { reasoning_effort: 'low', include_reasoning: false } : { reasoning_effort: 'none' } : {}), ...(p.id === 'gemini' ? { reasoning_effort: 'low' } : {}), ...(p.id === 'openrouter' ? { provider: { max_price: { prompt: 0, completion: 0 } } } : {}) });
async function openAiStyle(e: Env, p: Provider, m: Model, job: Job, wait: number, spent: (u: Usage | undefined) => void, delta?: (t: string) => void): Promise<string> {
  const stop = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined; const arm = (ms: number): void => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new DOMException('demorou', 'TimeoutError')), ms); }; arm(wait);
  try {
    const r = await egress(p.endpoint!, {
      method: 'POST', timeoutMs: 90_000, signal: job.signal ? AbortSignal.any([job.signal, stop.signal]) : stop.signal, headers: { authorization: 'Bearer ' + String(e[p.secret!]), 'content-type': 'application/json' },
      body: JSON.stringify(payload(p, m, job.messages, job.maxTokens, !!delta)),
    });
    if (!r.ok) throw refused(r.status, r.status === 429 || r.status === 404 ? (await r.text().catch(() => '')).slice(0, 8000) : (await r.body?.cancel(), ''), Math.min(86_400, Number(r.headers.get('retry-after')) || 0));
    if (delta && r.body && /event-stream/.test(r.headers.get('content-type') ?? '')) return await readSse(r.body, (t) => { arm(IDLE); delta(t); }, (u) => { spent(u); return charged(e, p, u); });
    const j = await r.json() as { choices?: Array<{ message?: { content?: string } }>; usage?: Usage }; spent(j.usage); await charged(e, p, j.usage); return j.choices?.[0]?.message?.content ?? '';
  } finally { clearTimeout(timer); }
}
const whole = (t: string): string => /^[^]*[.!?…:](?=\s|$)/.exec(t.trimEnd())?.[0] ?? t;
export async function readSse(body: ReadableStream<Uint8Array>, delta: (t: string) => void, usage?: (u: Usage) => Promise<unknown>): Promise<string> {
  const reader = body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader(); let rest = '', out = '', ended = false, cut = false;
  for (;;) {
    const { done, value } = await reader.read(); rest += value ?? '';
    const lines = rest.split('\n'); rest = done ? '' : lines.pop()!;
    for (const l of lines) {
      if (!l.startsWith('data:')) continue; const d = l.slice(5).trim(); if (d === '[DONE]') ended = true; if (!d || d === '[DONE]') continue;
      let j: any; try { j = JSON.parse(d); } catch { continue; }
      if (j.error) throw refused(Number(j.error.code) || 502, d.slice(0, 8000));
      const why = j.choices?.[0]?.finish_reason; if (why) { ended = true; cut = why === 'length'; }
      const spent = j.usage ?? j.x_groq?.usage; if (spent && usage) await usage(spent);
      const t = j.choices?.[0]?.delta?.content ?? j.response; if (typeof t === 'string' && t) { out += t; delta(t); if (out.length > 20_000) { await reader.cancel(); return out; } }
    }
    // Conexão que cai no meio não é fim de resposta: outro modelo escreve de novo. Texto que bateu no limite para na última frase inteira.
    if (done) { if (!ended) throw new ProviderError(502); return cut ? whole(out) : out; }
  }
}
