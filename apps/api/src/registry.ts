import type { Env } from './env.ts';
import type { Skill } from './router.ts';
export interface Provider {
  id: string; label: string; billing: 'free' | 'paid'; secret?: keyof Env; endpoint?: string; defaultOn: boolean; dailyRequests: number;
  /** O provedor pode usar o conteúdo para treinar: só com autorização da pessoa e nunca com dado privado. */
  /** Ligado e aceito para o pedido, vem antes dos outros. */ prefer?: true;
  trains: boolean; models: Model[]; terms: string;
  /** Roda na própria Cloudflare, sem chave: divide a mesma cota gratuita de neurônios. */
  edge?: boolean;
}
export interface Model {
  id: string; caps: Array<'text' | 'image'>; quality: number; languages: string[];
  /** Licença do modelo permite reaproveitar a saída no conhecimento coletivo. Em dúvida, falso. */
  reusable: boolean; /** Pede resposta direta, sem gastar a cota pensando. */ direct?: boolean; /** Para que o fornecedor o apresenta. Só desempata: não é medição nossa. */ good?: Skill[]; neurons?: [input: number, output: number];
  /** Quando e onde a gratuidade foi conferida. Sem isto, o modelo não entra. */
  checked: string; evidence: string;
}
const L = ['pt', 'en', 'es'];
const EDGE = 'https://developers.cloudflare.com/workers-ai/platform/pricing/';
/** Conferidos por chamada real na conta gratuita, em português, em 2026-12-29. Os três têm licença Apache 2.0. */
const edge = (id: string, label: string, model: string, quality: number, neurons: [number, number], caps: Model['caps'], direct: boolean, good: Skill[]): Provider => ({ id, label, billing: 'free', edge: true, defaultOn: true, dailyRequests: 2000, trains: false, terms: EDGE,
  models: [{ id: model, caps, quality, languages: L, reusable: true, neurons, checked: '2026-12-29', evidence: EDGE, good, ...(direct ? { direct } : {}) }] });
export const PROVIDERS: Provider[] = [
  edge('gemma', 'Gemma, do Google', '@cf/google/gemma-4-26b-a4b-it', 0.75, [9091, 27273], ['text', 'image'], true, ['image', 'sources']),
  { id: 'cloudflare', label: 'Llama, na Cloudflare', billing: 'free', edge: true, defaultOn: true, dailyRequests: 2000, trains: false, terms: 'https://developers.cloudflare.com/workers-ai/platform/pricing/',
    models: [{ id: '@cf/meta/llama-3.1-8b-instruct-fp8-fast', caps: ['text'], quality: 0.6, languages: L, reusable: true, neurons: [4119, 34868], checked: '2026-12-28', evidence: 'https://developers.cloudflare.com/workers-ai/platform/pricing/' }] },
  edge('mistral', 'Mistral', '@cf/mistralai/mistral-small-3.1-24b-instruct', 0.72, [31876, 50488], ['text'], false, ['write']),
  // Por último de propósito: cada resposta reserva sete vezes a cota do Gemma, e a cota é a mesma para todos.
  edge('qwen', 'Qwen', '@cf/qwen/qwen3.8-27b', 0.58, [40909, 290909], ['text'], true, ['code']),
  { id: 'groq', label: 'Groq', billing: 'free', secret: 'GROQ_API_KEY', endpoint: 'https://api.groq.com/openai/v1/chat/completions', defaultOn: true, dailyRequests: 90, trains: false, terms: 'https://console.groq.com/docs/rate-limits',
    models: ([['openai/gpt-oss-120b', 0.85], ['openai/gpt-oss-20b', 0.7]] as const).map(([id, quality]): Model => ({ id, caps: ['text'], quality, languages: L, reusable: false, checked: '2026-12-28', evidence: 'https://console.groq.com/docs/rate-limits', good: ['reason', 'code'] })) },
  { id: 'openrouter', label: 'OpenRouter (:free)', billing: 'free', secret: 'OPENROUTER_API_KEY', endpoint: 'https://openrouter.ai/api/v1/chat/completions', defaultOn: true, dailyRequests: 40, trains: true, terms: 'https://openrouter.ai/docs/faq',
    models: ([['nvidia/nemotron-3-ultra-550b-a55b:free', 0.8], ['google/gemma-4-26b-a4b-it:free', 0.65]] as const).map(([id, quality]): Model => ({ id, caps: ['text'], quality, languages: L, reusable: false, checked: '2026-12-28', evidence: 'https://openrouter.ai/openrouter/free' })) },
  { id: 'gemini', label: 'Google Gemini (cota gratuita)', billing: 'free', secret: 'GEMINI_API_KEY', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', defaultOn: false, prefer: true, dailyRequests: 200, trains: true, terms: 'https://ai.google.dev/gemini-api/terms',
    models: [{ id: 'gemini-3.5-flash-lite', caps: ['text', 'image'], quality: 0.8, languages: L, reusable: false, checked: '2026-12-28', evidence: 'https://ai.google.dev/gemini-api/docs/pricing' }] },
  // Registrados e travados: não há adaptador, então nenhum ajuste consegue chamá-los.
  ...([['anthropic', 'Claude API'], ['openai', 'OpenAI API'], ['xai', 'xAI Grok'], ['deepseek', 'DeepSeek']] as const).map(([id, label]): Provider => ({ id, label, billing: 'paid', defaultOn: false, dailyRequests: 0, trains: false, models: [], terms: '' })),
];
/** Lista fechada: só estes identificadores exatos podem ser chamados. Incluir um modelo é mudança de código revisada, com data e fonte. */
export const ALLOWED_MODELS: Record<string, string[]> = Object.fromEntries(PROVIDERS.map((p) => [p.id, p.billing === 'free' ? p.models.map((m) => m.id) : []]));
export const FREE_NEURONS = 10_000;
/** Ajustes que abririam caminho para cobrança: provedor pago, modelo fora da lista ou teto acima da cota gratuita. */
export function isPaidSwitch(key: string, value: string): boolean {
  if (key === 'limits.neurons_per_day') return Number(value) > FREE_NEURONS;
  const m = key.match(/^provider\.([a-z]+)\.(\w+)$/); if (!m) return false;
  const p = PROVIDERS.find((x) => x.id === m[1]);
  return !p || p.billing === 'paid' || m[2] === 'model' && !ALLOWED_MODELS[p.id]!.includes(value) || m[2] === 'daily_requests' && Number(value) > p.dailyRequests;
}
