export interface Env {
  DB: D1; HOT?: KV; AI?: { run(model: string, input: unknown): Promise<any> }; VECTORS?: Vectorize; ASSETS?: { fetch(r: Request): Promise<Response> };
  INVITE_CODE?: string; ADMIN_TOKEN?: string; ADMIN_TOTP_SECRET?: string; /** Troca a conta Google do painel sem publicar código. */ ADMIN_EMAIL?: string; /** Nomes vistos na última publicação, sem valores. */ DEPLOY_SEEN?: string; /** Troca a conta de teste do canal Beta sem publicar código. */ BETA_EMAIL?: string; /** 'on' reabre a entrada de emergência por segredo e código. */ ADMIN_RECOVERY?: string; FIREBASE_PROJECT_ID?: string; /** Aplicativos Android aceitos no App Check, separados por vírgula. */ FIREBASE_ANDROID_APP_IDS?: string; /** Públicos no Firebase; firebase.ts aceita outros nomes e deduz o que falta. */ FIREBASE_PROJECT_NUMBER?: string; FIREBASE_WEB_API_KEY?: string; FIREBASE_APP_ID?: string; FIREBASE_AUTH_DOMAIN?: string; RECAPTCHA_SITE_KEY?: string;
  /** Troca os certificados aceitos na publicação: pacote=sha256, separados por vírgula. */ ANDROID_CERTS?: string;
  GROQ_API_KEY?: string; GEMINI_API_KEY?: string; OPENROUTER_API_KEY?: string; NVIDIA_API_KEY?: string;
  SUPABASE_URL?: string; SUPABASE_SERVICE_KEY?: string; /** 'homologacao' ou 'producao' na central publicada. Sem isto, todo diagnóstico é marcado como simulado. */ NEXUS_ENV?: string; DATABASE?: string; TURSO_URL?: string; TURSO_TOKEN?: string; FLAGS_TTL_MS?: string; HTTP_USER_AGENT?: string; APP_VERSION?: string; /** Revisão do repositório que está no ar. */ DEPLOY_COMMIT?: string;
}
export type Param = string | number | null;
export interface Statement { bind(...p: Param[]): Statement; all<T = Record<string, any>>(): Promise<{ results: T[]; meta?: { changes?: number; rows_written?: number; rows_read?: number; size_after?: number } }>; run(): Promise<{ meta?: { changes?: number; rows_written?: number; rows_read?: number; size_after?: number } }>; first<T = Record<string, any>>(): Promise<T | null> }
/** O que a central usa do banco. D1 já tem esta forma; o Turso entra por turso.ts. */
export interface D1 { prepare(sql: string): Statement; batch<T = Record<string, any>>(s: Statement[]): Promise<Array<{ results: T[]; meta?: { changes?: number; rows_written?: number; rows_read?: number; size_after?: number } }>> }
export interface KV { get(k: string): Promise<string | null>; get(k: string, o: { type: 'arrayBuffer' }): Promise<ArrayBuffer | null>; put(k: string, v: string | ArrayBuffer, o?: { expirationTtl?: number }): Promise<void>; delete(k: string): Promise<void> }
export interface Vectorize { query(v: number[], o: { topK: number }): Promise<{ matches: Array<{ id: string; score: number }> }>; upsert(v: Array<{ id: string; values: number[] }>): Promise<unknown>; deleteByIds(ids: string[]): Promise<unknown> }
/** Linhas que o D1 disse ter gravado e lido desde a última contagem. São cotas diárias do plano gratuito, então a central mede em vez de estimar. */
let written = 0, rowsRead = 0, size = 0;
/** Tamanho do banco, como o próprio D1 informou por último; zero se ainda não informou. */
export const databaseSize = (): number => size;
export const takeRows = (): Record<string, number> => { const n = { 'd1.written': written, 'd1.read': rowsRead }; written = rowsRead = 0; return n; };
export function metered(DB: D1): D1 {
  const raw = new WeakMap<Statement, Statement>(), note = <R extends { meta?: { rows_written?: number; rows_read?: number; size_after?: number } }>(r: R): R => { written += r.meta?.rows_written ?? 0; rowsRead += r.meta?.rows_read ?? 0; size = r.meta?.size_after ?? size; return r; };
  const wrap = (s: Statement): Statement => { const w: Statement = { bind: (...p) => wrap(s.bind(...p)), all: async <T>() => note(await s.all<T>()), run: async () => note(await s.run()), first: <T>() => s.first<T>() }; raw.set(w, s); return w; };
  return { prepare: (sql) => wrap(DB.prepare(sql)), batch: async <T>(l: Statement[]) => (await DB.batch<T>(l.map((s) => raw.get(s) ?? s))).map(note) };
}
export interface Ctx { waitUntil(p: Promise<unknown>): void }

export const now = (): number => Math.floor(Date.now() / 1000);
export const today = (): number => Math.floor(Date.now() / 86_400_000);
export const db = {
  all: async <T = Record<string, any>>(e: Env, sql: string, ...p: Param[]): Promise<T[]> => (await e.DB.prepare(sql).bind(...p).all<T>()).results,
  one: async <T = Record<string, any>>(e: Env, sql: string, ...p: Param[]): Promise<T | null> => (await e.DB.prepare(sql).bind(...p).all<T>()).results[0] ?? null,
  run: async (e: Env, sql: string, ...p: Param[]): Promise<number> => (await e.DB.prepare(sql).bind(...p).run()).meta?.changes ?? 0,
  st: (e: Env, sql: string, ...p: Param[]): Statement => e.DB.prepare(sql).bind(...p),
};
