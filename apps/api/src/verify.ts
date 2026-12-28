import { tokens } from '@nexus/core';
const numbers = (t: string): string[] => (t.replace(/\[\d+\]/g, ' ').replace(/(\d)[.\s](?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2').match(/\d+(?:\.\d+)?/g) ?? []).map((x) => String(Number(x)));
export interface Verdict { ok: boolean; reason?: 'sem citação' | 'citação inexistente' | 'número fora da fonte' | 'afirmação fora da fonte'; cited: number[] }
/** Verification + Citation: cada número tem de estar nas fontes citadas, e a maior parte do conteúdo também. Não substitui leitura humana. */
export function verify(answer: string, evidence: string[], question: string): Verdict {
  const cited = [...new Set([...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])))];
  if (!cited.length) return { ok: false, reason: 'sem citação', cited };
  if (cited.some((n) => n < 1 || n > evidence.length)) return { ok: false, reason: 'citação inexistente', cited: [] };
  const base = cited.map((n) => evidence[n - 1]!).join(' ') + ' ' + question, known = new Set(numbers(base));
  if (numbers(answer).some((n) => !known.has(n))) return { ok: false, reason: 'número fora da fonte', cited };
  const have = new Set(tokens(base)), said = tokens(answer.replace(/\[\d+\]/g, ' ')).filter((w) => w.length > 3);
  if (said.length && said.filter((w) => have.has(w)).length / said.length < 0.5) return { ok: false, reason: 'afirmação fora da fonte', cited };
  return { ok: true, cited };
}
