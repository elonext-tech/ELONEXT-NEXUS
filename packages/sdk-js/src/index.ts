/** Cliente da central para navegador e computador. Sem dependências. */
export interface Citation { n: number; title: string; excerpt: string; url: string; source: string; license: string; author?: string; date?: string }
export interface Command { name: string; args: Record<string, unknown>; confirm: boolean }
export interface Answer { id: string; kind: 'answer' | 'command' | 'unavailable'; text: string; language: string; route: string; confidence: number; verified: boolean; direct: boolean; citations: Citation[]; command?: Command; model?: string; learned: boolean; notice?: string; latency_ms: number; /** Só no canal que tem o cartão. */ weather?: Weather }
export interface WeatherHour { at: string; currentC?: number | null; condition?: string | null; precipitationMm?: number | null; rainProbabilityPct?: number | null }
/** Estimativa da previsão; o que a fonte não informa vem nulo. */
export interface Weather extends WeatherHour { version: number; place: string; day: 'today' | 'tomorrow'; sky?: string; feelsLikeC?: number | null; minC: number; maxC: number; humidityPct?: number | null; windKmh?: number | null; updatedAt: string; fetchedAt: string; stale: boolean; source: string; nextHours?: WeatherHour[] }
export interface Question { question: string; language?: 'pt' | 'en' | 'es'; history?: Array<{ role: 'user' | 'assistant'; text: string }>; attachments?: Array<{ type: 'text' | 'image'; name?: string; mime?: string; data: string }>; mode?: 'auto' | 'stored_only'; share?: boolean }
/** Operação que um aparelho pede e outro da mesma conta executa ou acompanha. */
export interface Operation { id: string; title: string; command: { name: string; args: Record<string, unknown> }; origin: string; target?: string; executor?: string; state: 'queued' | 'running' | 'waiting' | 'paused' | 'done' | 'failed' | 'canceled' | 'expired'; code?: string; progress?: number; result?: string; attempts: number; rev: number; created_at: number; updated_at: number; lease?: string }
export interface Release { id: string; platform: string; package: string; channel: string; version_code: number; version_name: string; size: number; sha256: string; cert_sha256: string; notes: string; published_at: number; path: string }
export interface Transcript { text: string; language: string; seconds: number; /** no_speech: não havia fala. */ notice?: 'no_speech'; latency_ms: number }
export interface Pack { id: string; name: string; version: number; channel: string; size: number; sha256: string; license: string; notes: string; published_at: number; path: string }
export interface Settings { sync_conversations?: boolean; sync_operations?: boolean; share_default?: boolean; allow_training_providers?: boolean; /** Como o TITAN conversa com esta conta. Objeto vazio volta ao padrão. */ personality?: { style?: string; humor?: number; vocative?: string; name?: string; vocative_consent?: boolean } }
export interface Change { collection: string; id: string; base_rev: number; deleted?: boolean; data?: Record<string, unknown> }
export interface SyncItem { collection: string; id: string; rev: number; deleted: boolean; data?: Record<string, any>; updated_at: number }
export interface SyncResult { rev: number; more: boolean; items: SyncItem[]; conflicts: SyncItem[]; rejected: Array<{ id: string; reason: string }> }
export interface Hit { id: number; title: string; excerpt: string; url?: string; source?: string; license?: string; topic?: string; confidence?: number }
export interface Live { status?(text: string): void; delta?(text: string): void; /** Troca tudo o que já foi mostrado. */ replace?(text: string): void }
export interface WebConfig { firebase: { apiKey: string; authDomain: string; projectId: string; appId?: string; messagingSenderId?: string } | null; recaptcha_site_key: string | null }
/** Onde a credencial fica. Sem isto, vale o cookie HttpOnly do navegador, que o código da página não lê. */
export interface TokenStore { load(): Promise<string | null>; save(token: string | null): Promise<void> }
export const memoryToken = (t: string | null = null): TokenStore => ({ load: async () => t, save: async (v) => { t = v; } });

export class NexusError extends Error {
  readonly status: number; readonly code: string; readonly retryAfter: number;
  constructor(status: number, code: string, message: string, retryAfter = 0) { super(message); this.name = 'NexusError'; this.status = status; this.code = code; this.retryAfter = retryAfter; }
}
export interface Options { base?: string; token?: TokenStore; fetch?: typeof fetch; signedOut?(): void }

export class NexusClient {
  private o: Options;
  constructor(o: Options = {}) { this.o = o; }

  private async send(method: string, path: string, body?: unknown, signal?: AbortSignal, headers: Record<string, string> = {}): Promise<Response> {
    const token = await this.o.token?.load(); let r: Response;
    try {
      r = await (this.o.fetch ?? fetch)((this.o.base ?? '') + path, { method, credentials: this.o.token ? 'omit' : 'same-origin', ...(signal ? { signal } : {}),
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, ...(body === undefined ? {} : { body: body instanceof Blob ? body : JSON.stringify(body) }) });
    } catch { throw signal?.aborted ? new NexusError(0, 'cancelled', 'Cancelado.') : new NexusError(0, 'offline', 'Sem conexão. Confira a internet e tente de novo.'); }
    if (r.ok) return r;
    const p = await r.json().catch(() => ({})) as { code?: string; title?: string; detail?: string; retry_after?: number };
    if (r.status === 401) { await this.o.token?.save(null); this.o.signedOut?.(); }
    throw new NexusError(r.status, p.code ?? 'http_' + r.status, p.detail ?? p.title ?? `Não consegui concluir o pedido (${r.status}).`, p.retry_after ?? 0);
  }
  private json = async <T = any>(method: string, path: string, body?: unknown, signal?: AbortSignal, headers?: Record<string, string>): Promise<T> => (await this.send(method, path, body, signal, headers)).json() as Promise<T>;

  async register(b: { platform: 'web' | 'windows' | 'linux' | 'macos'; app_version?: string; name?: string; invite?: string; link_code?: string; id_token?: string }): Promise<void> {
    const r = await this.json<{ token?: string }>('POST', '/v1/devices/register', { ...b, ...(this.o.token ? {} : { cookie: true }) }); if (this.o.token) await this.o.token.save(r.token ?? null);
  }
  async ask(q: Question, live: Live = {}, signal?: AbortSignal): Promise<Answer> {
    const r = await this.send('POST', '/v1/ask/stream', q, signal, { accept: 'text/event-stream' }), reader = r.body!.pipeThrough(new TextDecoderStream() as any).getReader() as ReadableStreamDefaultReader<string>; let buf = '';
    try {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break; buf += value;
        for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) {
          const event = /^event: (.*)$/m.exec(buf.slice(0, i))?.[1], data = JSON.parse(/^data: (.*)$/m.exec(buf.slice(0, i))?.[1] ?? '{}');
          if (event === 'status') live.status?.(data.text); else if (event === 'delta') live.delta?.(data.text); else if (event === 'replace') live.replace?.(data.text);
          else if (event === 'done') return data as Answer; else if (event === 'error') throw new NexusError(data.status, data.code, data.title);
        }
      }
    } catch (x) { if (x instanceof NexusError) throw x; throw signal?.aborted ? new NexusError(0, 'cancelled', 'Cancelado.') : new NexusError(0, 'incomplete', 'A resposta parou antes do fim.'); } finally { reader.cancel().catch(() => {}); }
    throw new NexusError(0, 'incomplete', 'A resposta parou antes do fim.');
  }
  async sync(since: number, changes: Change[] = []): Promise<SyncResult> {
    const key = crypto.randomUUID(), run = () => this.json<SyncResult>('POST', '/v1/sync', { since, ...(changes.length ? { changes } : {}) }, undefined, { 'idempotency-key': key });
    try { return await run(); } catch (x) { if (x instanceof NexusError && (x.status === 0 || x.status >= 500)) return run(); throw x; }   // mesma chave: não repete o efeito
  }
  /** Voz em texto, em português: WAV PCM de 16 bits, mono, 16 kHz, até 15 s. O áudio não é guardado. `consented`: a pessoa autorizou o envio da voz; sem isso nada sai daqui. `names`: até 10 nomes que ajudam a grafia. */
  transcribe = async (wav: Uint8Array | ArrayBuffer | Blob, consented: boolean, names: string[] = [], signal?: AbortSignal): Promise<Transcript> => { if (!consented) throw new Error('Falta a autorização para enviar a voz.'); return (await this.send('POST', '/v1/transcribe', wav instanceof Blob ? wav : new Blob([wav as BlobPart]), signal, { 'content-type': 'audio/wav', 'x-elonext-voice-consent': '1', ...(names.length ? { 'x-nexus-names': encodeURIComponent(names.join(',')) } : {}) })).json() as Promise<Transcript>; };
  packs = () => this.json<{ part_size: number; items: Pack[] }>('GET', '/v1/packs');
  search = (query: string, cursor?: string) => this.json<{ items: Hit[]; next_cursor?: string }>('POST', '/v1/search', { query, ...(cursor ? { cursor } : {}) });
  feedback = (answer_id: string, verdict: 'good' | 'wrong' | 'outdated' | 'unsafe', comment?: string, asked?: { question: string; text: string }) => this.json('POST', '/v1/feedback', { answer_id, verdict, ...(comment ? { comment } : {}), ...(asked ? { question: asked.question.slice(0, 4000), text: asked.text.slice(0, 20_000) } : {}) });
  config = () => this.json<WebConfig>('GET', '/v1/config');
  /** Versão mais nova para a plataforma. O arquivo sai de `path`, com a mesma conta. */
  update = async (platform: 'android' | 'windows' | 'linux' | 'macos', versionCode = 0) => (await this.json<{ update: Release | null }>('GET', `/v1/updates?platform=${platform}&channel=stable&version_code=${versionCode}`)).update;
  operations = (since = 0) => this.json<{ rev: number; more: boolean; items: Operation[] }>('GET', '/v1/operations?since=' + since);
  /** O id é criado antes do envio: se a resposta se perder, repetir com o mesmo id não duplica. */
  createOperation = (o: { id: string; title: string; command: Operation['command']; target?: string }) => this.json<Operation>('POST', '/v1/operations', o);
  changeOperation = (id: string, b: { state: 'claim' | 'queued' | 'running' | 'waiting' | 'paused' | 'done' | 'failed' | 'canceled'; lease?: string; code?: string; progress?: number; result?: string }) => this.json<Operation>('POST', '/v1/operations/' + id, b);
  report = (b: { consent: true; checks: Array<{ id: string; state: 'ok' | 'warn' | 'fail' | 'unknown'; code?: string; value?: number }>; events?: Array<{ code: string; count: number }>; app_version?: string }) => this.json<{ id: string; expires_at: number }>('POST', '/v1/diagnostics', b);
  linkGoogle = (id_token: string) => this.json<{ account_id: string }>('POST', '/v1/account/firebase', { id_token });
  account = () => this.json<{ id: string; device_id: string; google?: boolean; settings: Settings; channel?: 'beta' | 'stable'; revision?: number; features?: string[] }>('GET', '/v1/account');
  settings = (s: Settings) => this.json<{ id: string; settings: Settings }>('PATCH', '/v1/account', s);
  devices = () => this.json<{ current: string; items: Array<{ id: string; platform: string; name: string | null; created_at: number }> }>('GET', '/v1/devices');
  removeDevice = (id: string) => this.json('DELETE', '/v1/devices/' + id);
  link = () => this.json<{ code: string; expires_at: number }>('POST', '/v1/devices/link');
  capabilities = () => this.json('GET', '/v1/capabilities');
  exportAccount = async () => (await this.send('GET', '/v1/account/export')).blob();
  async deleteAccount(): Promise<void> { await this.json('DELETE', '/v1/account'); await this.o.token?.save(null); }
}
