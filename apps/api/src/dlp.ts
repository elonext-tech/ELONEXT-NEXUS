/** A última barreira da central: não envia credenciais para modelos nem as registra em diagnósticos. */
import type { Env } from './env.ts';
import { credentials, exposed, redact, shareable } from './privacy.ts';
import type { Job, Message } from './providers.ts';

const MASK = '[dado protegido]';
// Apenas valores de segredos do servidor. Identificadores públicos do Firebase e chaves de configuração não entram aqui.
const KEYS = ['INVITE_CODE', 'ADMIN_TOKEN', 'ADMIN_TOTP_SECRET', 'GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'NVIDIA_API_KEY', 'SUPABASE_SERVICE_KEY', 'TURSO_TOKEN'] as const;
// Endereços não são senha: saem do que vai a modelo ou relatório, mas a pessoa pode perguntar com o dela e guardá-lo nas próprias notas.
const PEOPLE = ['ADMIN_EMAIL', 'BETA_EMAIL'] as const;
const valuesOf = (e: Env, keys: readonly (typeof KEYS[number] | typeof PEOPLE[number])[]): string[] => [...new Set(keys.map((k) => e[k]?.trim()).filter((v): v is string => !!v && v.length >= 8))].sort((a, b) => b.length - a.length);
export const secretValues = (e: Env): string[] => valuesOf(e, [...KEYS, ...PEOPLE]);
export const hasKnownSecret = (e: Env, text: string): boolean => valuesOf(e, KEYS).some((v) => text.includes(v));

/** Reusa as classificações da central; compara também segredos reais, sem guardar o valor em log. */
export function maskCredentials(text: string, values: string[]): string {
  const spans: Array<[number, number]> = credentials(text);
  for (const value of values) {
    for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + value.length)) spans.push([i, i + value.length]);
  }
  let out = '', at = 0;
  for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) { if (a >= at) out += text.slice(at, a) + MASK; at = Math.max(at, b); }
  return out + text.slice(at);
}

/** Não depende só da classificação feita pelo chamador. Imagens não analisadas e dados privados nunca vão a um modelo que treina. */
export function protectJob(e: Env, job: Job): Job {
  const values = secretValues(e);
  let privateData = job.privateData;
  const text = (s: string, role: Message['role']): string => {
    const safe = maskCredentials(s, values);
    if (safe !== s || s.includes(MASK) || (role !== 'system' && (job.sourced ? exposed(s) : !shareable(s)))) privateData = true;
    return role === 'system' ? safe : redact(safe);
  };
  const messages: Message[] = job.messages.map((m) => ({ ...m, content: typeof m.content === 'string' ? text(m.content, m.role) : m.content.map((x) => {
    if (x.type === 'text') return { ...x, text: text(x.text, m.role) };
    privateData = true; return x;
  }) }));
  return { ...job, messages, privateData };
}

/** Depois do primeiro trecho, de quantos em quantos caracteres o fluxo é conferido e solto. */
const STEP = 96;
/** Retém uma janela e a palavra inacabada: nunca transmite um fragmento de credencial antes de classificá-lo.
 * Uma resposta curta pode sair de uma vez ao terminar. Uma resposta maior continua em fluxo.
 * Se o modelo devolver uma credencial, os trechos restantes são filtrados antes de sair.
 */
export function protectedStream(values: string[], emit: (t: string) => void, reset?: () => void) {
  const lag = Math.max(128, ...values.map((v) => v.length + 8));
  let raw = '', emitted = 0, held = false, next = 0;
  const ends: number[] = [];
  // Preserva as fronteiras dos fragmentos para o verificador de fontes, que valida frase a frase.
  const release = (at: number): void => {
    while (next < ends.length && ends[next]! <= at) {
      const end = ends[next++]!;
      if (end > emitted) { emit(raw.slice(emitted, end)); emitted = end; }
    }
    if (at > emitted) { emit(raw.slice(emitted, at)); emitted = at; }
  };
  return {
    push(t: string) {
      raw += t; ends.push(raw.length);
      if (held) return;
      const limit = raw.length - lag;
      if (limit <= emitted || emitted && limit < emitted + STEP) return;
      // Não parte uma palavra/token. A janela também cobre os rótulos dos códigos e chaves.
      let at = limit;
      while (at > emitted && !/\s/.test(raw[at - 1]!)) at--;
      if (at > emitted) {
        // Só o que ainda não saiu, com folga para trás: reler tudo a cada pedaço estouraria a CPU do plano gratuito numa resposta longa.
        const part = raw.slice(Math.max(0, emitted - lag)); if (maskCredentials(part, values) !== part) { held = true; return; }
        release(at);
      }
    },
    finish(result: string): string {
      const safe = maskCredentials(result, values);
      if (!raw) return safe;
      const safeRaw = maskCredentials(raw, values);
      if (safeRaw !== raw || safe !== result) {
        if (emitted) reset?.();
        // O reset é obrigatório para corrigir uma saída já enviada. Sem ele, não reenvia o prefixo.
        emit(emitted && !reset ? safe.slice(emitted) : safe);
      } else if (emitted < raw.length) release(raw.length);
      return safe;
    },
  };
}

/** O nome do campo também pode trazer credencial; o número evita que dois campos ocultos virem um. Diagnóstico conserva números e estrutura, não os identificadores/credenciais que possam vir nos campos textuais. */
export function protectReport<T>(e: Env, body: T): T {
  const values = secretValues(e);
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return redact(maskCredentials(v, values), true);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, value], i) => { const safe = maskCredentials(k, values); return [safe === k ? k : `${safe} ${i + 1}`, walk(value)]; }));
    return v;
  };
  return walk(body) as T;
}
