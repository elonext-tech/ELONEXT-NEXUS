import { now, today, type Env } from './env.ts';
import { measured, percentile } from './limits.ts';
import type { Model, Provider } from './registry.ts';
/** O que o pedido pede do modelo. Sai da forma do pedido, nunca de quem pediu. */
export type Skill = 'code' | 'reason' | 'write' | 'sources' | 'image';
export interface Signal { calls: number; fail: number; /** Tempo até o primeiro texto; sem ele, até a resposta inteira. */ ms: number | null }
export interface Candidate { p: Provider; m: Model }

/** Os sinais do dia, lidos uma vez a cada 30 segundos: são os mesmos contadores do painel. */
let kept: { at: number; for: Env; v: Map<string, Signal> } | undefined;
export async function signals(e: Env, ids: string[]): Promise<Map<string, Signal>> {
  if (kept && kept.for === e && Date.now() - kept.at < (e.FLAGS_TTL_MS === '0' ? 0 : 30_000)) return kept.v;
  const m = await measured(e, today()).catch(() => []), v = new Map<string, Signal>();
  for (const id of ids) {
    const at = `provider.${id}.`, n = (k: string): number => m.find((x) => x.name === at + k)?.value ?? 0, mid = (k: string): number => percentile(m.filter((x) => x.name.startsWith(at + k)).map((x) => ({ le: Number(x.name.slice(at.length + k.length)), n: x.value })), 0.5);
    v.set(id, { calls: n('ok') + n('fail'), fail: n('fail'), ms: mid('first.') || mid('ms.') || null });
  }
  kept = { at: Date.now(), for: e, v }; return v;
}
/** Menos de cinco chamadas não dizem nada sobre um provedor: ele vale pelo que o registro diz. */
const ENOUGH = 5;
/**
 * A nota de um modelo para um pedido. Fácil: a própria borda, o mais barato em cota. Difícil: o melhor. Nos dois casos, o que se mediu hoje (demora e falha) e a
 * especialidade mudam a ordem. Quem é pago nem chega aqui.
 */
export function score({ p, m }: Candidate, hard: boolean, skill: Skill | null, s: Signal | undefined): number {
  const base = hard ? m.quality : Number(!!p.edge) + m.quality * 0.01 - (m.neurons?.[1] ?? 0) / 1e6, good = skill && m.good?.includes(skill) ? 0.05 : 0;
  if (!s || s.calls < ENOUGH) return base + good; return base + good - Math.min(0.15, Math.max(0, (s.ms ?? 0) - 1000) / 1000 * 0.03) - 0.6 * (s.fail / s.calls);
}
export const rank = (list: Candidate[], hard: boolean, skill: Skill | null, s: Map<string, Signal>): Candidate[] => list.map((c) => ({ c, n: score(c, hard, skill, s.get(c.p.id)) })).sort((a, b) => b.n - a.n).map((x) => x.c);

export function skillOf(question: string, o: { image?: boolean; sources?: boolean; creative?: boolean } = {}): Skill | null {
  if (o.image) return 'image'; if (/```|\b(?:c[oó]digo|programa(?:r|[cç][aã]o)|fun[cç][aã]o em|javascript|typescript|python|java|sql|html|css|regex|script|bug|compilar)\b/i.test(question)) return 'code';
  if (/\b(?:por ?qu[eê]|compar\w+|diferen[cç]a|vantage\w+|analis\w+|calcul\w+|prov[ae]|passo a passo|planej\w+)\b/i.test(question)) return 'reason'; return o.sources ? 'sources' : o.creative ? 'write' : null;
}
/** A cota gratuita da Cloudflare acabou na conta, contada por ela: nenhum modelo da borda responde até a meia-noite UTC. */
export const spentToday = (x: unknown): boolean => /\b4006\b|daily free allocation|used up your/i.test(x instanceof Error ? x.message : String(x));
export const untilMidnight = (): number => 86_400 - (now() % 86_400);
