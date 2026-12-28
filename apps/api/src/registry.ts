import type { Env } from './env.ts';
export interface Provider {
  id: string; label: string; billing: 'free' | 'paid'; secret?: keyof Env; endpoint?: string; defaultOn: boolean; dailyRequests: number;
  /** O provedor pode usar o conteúdo para treinar: só com autorização da pessoa e nunca com dado privado. */
  trains: boolean; models: Model[]; terms: string;
}
export interface Model {
  id: string; caps: Array<'text' | 'image'>; quality: number; languages: string[];
  /** Licença do modelo permite reaproveitar a saída no conhecimento coletivo. Em dúvida, falso. */
  reusable: boolean; neurons?: [input: number, output: number];
}
const L = ['pt', 'en', 'es'];
export const PROVIDERS: Provider[] = [
  { id: 'cloudflare', label: 'Cloudflare Workers AI', billing: 'free', defaultOn: true, dailyRequests: 2000, trains: false, terms: 'https://developers.cloudflare.com/workers-ai/platform/pricing/',
    models: [{ id: '@cf/meta/llama-3.1-8b-instruct-fp8-fast', caps: ['text'], quality: 0.6, languages: L, reusable: true, neurons: [4119, 34868] }] },
  { id: 'groq', label: 'Groq', billing: 'free', secret: 'GROQ_API_KEY', endpoint: 'https://api.groq.com/openai/v1/chat/completions', defaultOn: true, dailyRequests: 200, trains: false, terms: 'https://console.groq.com/docs/rate-limits',
    models: [{ id: 'openai/gpt-oss-120b', caps: ['text'], quality: 0.85, languages: L, reusable: false }] },
  { id: 'openrouter', label: 'OpenRouter (:free)', billing: 'free', secret: 'OPENROUTER_API_KEY', endpoint: 'https://openrouter.ai/api/v1/chat/completions', defaultOn: true, dailyRequests: 40, trains: true, terms: 'https://openrouter.ai/docs/faq',
    models: [{ id: 'meta-llama/llama-3.3-70b-instruct:free', caps: ['text'], quality: 0.75, languages: L, reusable: false }] },
  { id: 'gemini', label: 'Google Gemini (cota gratuita)', billing: 'free', secret: 'GEMINI_API_KEY', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', defaultOn: false, dailyRequests: 200, trains: true, terms: 'https://ai.google.dev/gemini-api/terms',
    models: [{ id: 'gemini-3.5-flash-lite', caps: ['text', 'image'], quality: 0.8, languages: L, reusable: false }] },
  // Registrados e travados: não há adaptador, então nenhum ajuste consegue chamá-los.
  ...([['anthropic', 'Claude API'], ['openai', 'OpenAI API'], ['xai', 'xAI Grok']] as const).map(([id, label]): Provider => ({ id, label, billing: 'paid', defaultOn: false, dailyRequests: 0, trains: false, models: [], terms: '' })),
];
/** Ajustes que abririam caminho para cobrança. */
export function isPaidSwitch(key: string, value: string): boolean {
  const m = key.match(/^provider\.([a-z]+)\.(\w+)$/); if (!m) return false;
  const p = PROVIDERS.find((x) => x.id === m[1]);
  return !p || p.billing === 'paid' || m[2] === 'model' && !freeModel(p, value);
}
export const freeModel = (p: Provider, model: string): boolean => (p.id === 'openrouter' ? /^[\w./-]+:free$/.test(model) : p.id === 'cloudflare' ? p.models.some((m) => m.id === model) : /^[\w./-]+$/.test(model));
