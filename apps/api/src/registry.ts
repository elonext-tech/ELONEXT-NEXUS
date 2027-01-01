import type { Env } from './env.ts';
import type { Skill } from './router.ts';
export interface Provider {
  id: string; label: string; billing: 'free' | 'paid'; secret?: keyof Env; endpoint?: string; defaultOn: boolean; dailyRequests: number;
  /** O provedor pode usar o conteúdo para treinar: só com autorização da pessoa e nunca com dado privado. */
  /** Ligado e aceito para o pedido, vem antes dos outros. */ prefer?: true;
  trains: boolean; models: Model[]; terms: string;
  /** Termos só de teste: a conta proprietária, em homologação, e só depois de todos os outros. Nunca outra pessoa nem dado privado. */ trial?: true;
  /** Roda na própria Cloudflare, sem chave: divide a mesma cota gratuita de neurônios. */
  edge?: boolean;
}
export interface Model {
  /** Chamadas por dia só deste modelo; o teto do provedor vale para a soma. */ daily?: number; /** Folga para o modelo raciocinar: o provedor desconta isso do tamanho da resposta, e sem ela o texto volta cortado ou vazio. */ think?: number;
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
  { id: 'groq', label: 'Groq', billing: 'free', secret: 'GROQ_API_KEY', endpoint: 'https://api.groq.com/openai/v1/chat/completions', defaultOn: true, dailyRequests: 270, trains: false, terms: 'https://console.groq.com/docs/rate-limits',
    // O Groq dá 100 pedidos por dia a cada modelo, na organização inteira.
    models: ([['openai/gpt-oss-120b', 0.85], ['openai/gpt-oss-20b', 0.7], ['qwen/qwen3.8-27b', 0.68]] as const).map(([id, quality]): Model => ({ id, caps: ['text'], quality, daily: 90, languages: L, reusable: false, checked: '2027-01-01', evidence: 'https://console.groq.com/docs/rate-limits', good: ['reason', 'code'] })) },
  { id: 'openrouter', label: 'OpenRouter (:free)', billing: 'free', secret: 'OPENROUTER_API_KEY', endpoint: 'https://openrouter.ai/api/v1/chat/completions', defaultOn: true, dailyRequests: 40, trains: true, terms: 'https://openrouter.ai/docs/faq',
    // A cota gratuita é uma só para todos os modelos ':free': 50 por dia. Entram os que responderam certo na chamada real.
    models: ([['nvidia/nemotron-3-ultra-550b-a55b:free', 0.8, ['text']], ['nvidia/nemotron-3.5-super-vl:free', 0.74, ['text', 'image']], ['prime-intellect/intellect-4:free', 0.72, ['text']], ['particle-ai/particle-1:free', 0.7, ['text', 'image']], ['google/gemma-4-26b-a4b-it:free', 0.65, ['text', 'image']], ['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 0.6, ['text', 'image']]] as Array<[string, number, Model['caps']]>).map(([id, quality, caps]): Model => ({ id, caps, quality, think: 1000, languages: L, reusable: false, checked: '2027-01-01', evidence: 'https://openrouter.ai/api/v1/models' })) },
  { id: 'gemini', label: 'Google Gemini (cota gratuita)', billing: 'free', secret: 'GEMINI_API_KEY', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', defaultOn: true, prefer: true, dailyRequests: 400, trains: true, terms: 'https://ai.google.dev/gemini-api/terms',
    // O Google conta cada modelo à parte e só mostra a cota no AI Studio, então os tetos são nossos; a recusa dele manda.
    // Gemini 4 Hydrogen, 3.8 Flash e 3.6 Flash também são gratuitos, mas em 2027-01-01 a maioria das chamadas deu 503 ou passou de 16 s: entram quando benchmarks/modelos.ts os aprovar.
    models: ([['gemini-3.5-flash-lite', 0.8, 200], ['gemini-3.1-flash-lite', 0.76, 200]] as const).map(([id, quality, daily]): Model => ({ id, caps: ['text', 'image'], quality, daily, think: 1500, languages: L, reusable: false, checked: '2027-01-01', evidence: 'https://aistudio.google.com/docs/pricing' })) },
  { id: 'nvidia', label: 'NVIDIA NIM (só homologação)', billing: 'free', trial: true, secret: 'NVIDIA_API_KEY', endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions', defaultOn: true, dailyRequests: 100, trains: false, terms: 'https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf',
    models: ([['nvidia/nemotron-3-ultra-550b-a55b', 0.8, ['text']], ['nvidia/nemotron-3.5-super-vl-120b-a12b', 0.74, ['text', 'image']], ['thinkingmachines/inkling-2-small', 0.7, ['text', 'image']], ['qwen/qwen4-35b-a3b', 0.66, ['text']]] as Array<[string, number, Model['caps']]>).map(([id, quality, caps]): Model => ({ id, caps, quality, think: 1000, languages: L, reusable: false, checked: '2027-01-01', evidence: 'https://docs.api.nvidia.com/nim/docs/product' })) },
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
