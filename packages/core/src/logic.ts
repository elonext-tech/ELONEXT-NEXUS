import { fold } from './text.ts';
import { formatNumber } from './math.ts';
/** Raciocínio que tem uma resposta exata: sai daqui, sem modelo e sem rede. Na dúvida devolve null, e a pergunta segue o caminho normal. */
export const solve = (text: string): string | null => (text.length > 300 ? null : sequence(fold(text)) ?? weigh(fold(text)));

const join = (l: string[]): string => (l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l.at(-1) : l[0]!);
function sequence(t: string): string | null {
  if (!/\bsequencia\b|\bproximos? (?:\d )?(?:numeros?|termos?)\b|\bque numero vem\b/.test(t)) return null;
  const many = Math.min(5, Number(t.match(/\bproximos (\d) (?:numeros|termos)\b/)?.[1] ?? 1)) || 1, rest = t.replace(/\bproximos \d (?:numeros|termos)\b/, ' ');
  if (/\d[.,]\d+\s*;|\d\/\d/.test(rest)) return null;   // decimais e frações: melhor não adivinhar
  const n = (rest.match(/(?<![\w-])-?\d+(?!\w)/g) ?? []).map(Number); if (n.length < 3 || n.length > 30 || n.some((x) => Math.abs(x) > 1e9)) return null;
  const same = (l: number[]): boolean => l.every((x) => x === l[0]), diff = (l: number[]): number[] => l.slice(1).map((x, i) => x - l[i]!), d = diff(n), last = n.at(-1)!;
  let rule = '', next = (_: number[]): number => 0;
  if (same(d)) { rule = d[0] === 0 ? 'o número se repete' : `${d[0]! > 0 ? 'soma' : 'subtrai'} ${Math.abs(d[0]!)} a cada passo`; next = (l) => l.at(-1)! + d[0]!; }
  else if (n.every((x) => x !== 0) && n.slice(1).every((x, i) => x * n[0]! === n[i]! * n[1]!)) { const up = Math.abs(n[1]!) > Math.abs(n[0]!), r = up ? n[1]! / n[0]! : n[0]! / n[1]!; if (!Number.isInteger(r)) return null; rule = `${up ? 'multiplica' : 'divide'} por ${r} a cada passo`; next = (l) => (up ? l.at(-1)! * r : l.at(-1)! / r); }
  else if (n.length >= 4 && n.slice(2).every((x, i) => x === n[i]! + n[i + 1]!)) { rule = 'cada número é a soma dos dois anteriores'; next = (l) => l.at(-1)! + l.at(-2)!; }
  else if (n.length >= 4 && same(diff(d))) { const g = diff(d)[0]!; rule = `a diferença entre os números muda ${Math.abs(g)} a cada passo`; next = (l) => 2 * l.at(-1)! - l.at(-2)! + g; }
  else return null;
  const l = [...n]; for (let i = 0; i < many; i++) l.push(next(l)); const got = l.slice(n.length).map((x) => formatNumber(x)); if (!Number.isFinite(l.at(-1)!) || Math.abs(last) > 1e9) return null;
  return `${join(got)}. Regra: ${rule}.`;
}

const COUNT: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, meio: 0.5, meia: 0.5 }, GRAMS: Array<[RegExp, number]> = [[/^mg|^miligrama/, 0.001], [/^g/, 1], [/^k|^qu/, 1000], [/^t/, 1e6]];
/** Ferro e algodão: a mesma massa pesa o mesmo; o que muda é o volume. */
function weigh(t: string): string | null {
  const light = /\b(?:mais leve|pesa menos)\b/.test(t); if (!light && !/\b(?:pesa mais|mais pesad[oa])\b/.test(t)) return null;
  const found = [...t.matchAll(/(?<![\w.,])(\d+(?:[.,]\d+)?|uma?|dois|duas|tres|mei[oa]) ?(mg|miligramas?|kg|kgs|quilos?|kilos?|quilogramas?|g|gramas?|toneladas?|t) (?:de|do|da) ([a-z]+(?: [a-z]+)?)(?= ou |[?!.]|$| e )/g)]; if (found.length !== 2) return null;
  const [a, b] = found.map((m) => ({ of: m[3]!, g: (COUNT[m[1]!] ?? Number(m[1]!.replace(',', '.'))) * GRAMS.find(([re]) => re.test(m[2]!))![1], as: `${m[1]} ${m[2]} de ${m[3]}`.replace('algodao', 'algodão').replace(/^tres/, 'três') })) as [{ of: string; g: number; as: string }, { of: string; g: number; as: string }];
  if (Math.abs(a.g - b.g) < 1e-9 * Math.max(a.g, b.g)) return `Os dois pesam o mesmo: a massa é igual. O que muda é o volume, porque o material menos denso ocupa mais espaço.`;
  const [win, other] = (a.g > b.g) !== light ? [a, b] : [b, a]; return `${win.as} ${light ? 'é mais leve' : 'pesa mais'} que ${other.as}. A quantidade decide, não o material.`;
}
