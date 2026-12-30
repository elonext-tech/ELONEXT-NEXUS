import { fold, tokens } from '@nexus/core';
const numbers = (t: string): string[] => (t.replace(/\[\d+\]/g, ' ').replace(/(\d)[.\s](?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2').match(/\d+(?:\.\d+)?/g) ?? []).map((x) => String(Number(x)));
export interface Verdict { ok: boolean; reason?: 'sem citação' | 'citação inexistente' | 'número fora da fonte' | 'afirmação fora da fonte'; cited: number[] }
/** Verification + Citation: cada número tem de estar nas fontes citadas, e a maior parte do conteúdo também. Não substitui leitura humana. */
export function verify(answer: string, evidence: string[], question: string, need = 0.5): Verdict {
  const cited = [...new Set([...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])))];
  if (!cited.length) return { ok: false, reason: 'sem citação', cited };
  if (cited.some((n) => n < 1 || n > evidence.length)) return { ok: false, reason: 'citação inexistente', cited: [] };
  const base = cited.map((n) => evidence[n - 1]!).join(' ') + ' ' + question, known = new Set(numbers(base));
  if (numbers(answer).some((n) => !known.has(n))) return { ok: false, reason: 'número fora da fonte', cited };
  const have = new Set(tokens(base)), said = tokens(answer.replace(/\[\d+\]/g, ' ')).filter((w) => w.length > 3);
  if (said.length && said.filter((w) => have.has(w)).length / said.length < need) return { ok: false, reason: 'afirmação fora da fonte', cited };
  return { ok: true, cited };
}

const LABEL = /(^|\n)[ \t]{0,3}(?:\*\*)?(?:resposta(?: direta| curta)?|explica[cç][aã]o|motivo|o porqu[eê]|porque [eé] assim)(?:\*\*)?:(?:\*\*)?\s{0,3}(\S)/gi, HEAD = /^(?:\[\d{1,2}\]\s{0,3}(?:(?:[,;]|e(?=\s{0,3}\[))\s{0,3})?){1,10}(?=\S)/, cites = (t: string): string[] => t.match(/\[\d{1,2}\]/g) ?? [];
const PRAISE = /^(?:(?:claro|com certeza|certamente|sem d[uú]vida|perfeito|entendido|[oó]tima pergunta|[oó]tima quest[aã]o|excelente pergunta|boa pergunta|que pergunta interessante)(?: que sim)?[!,.:]\s*){1,3}/i, HERE = /^(?:aqui (?:est[aá]|vai|v[aã]o|est[aã]o)|segue(?:m)?)(?!\p{L})[^\n:.!?]{0,80}:\s*/iu;
const OFFER = /(?:^|(?<=[.!?\]"”])\s+|\n\s*)(?:espero (?:que (?:isso )?(?:tenha ajudado|ajude)|ter ajudado)|(?:se|caso) (?:voc[eê] )?(?:quiser|precisar|desejar|queira|precise|deseje|tiver)(?: de)? (?:mais |alguma? |outr[ao] |que eu |saber mais|ajuda|ajustar|posso)|(?:estou|fico) (?:aqui )?(?:[aà] disposi[cç][aã]o|para ajudar)|posso ajudar (?:com|em) mais|h[aá] mais alguma coisa)[^.!?\n]{0,160}[.!?]*\s*$/i;
/** O modelo pequeno insiste em fórmulas de atendimento mesmo quando a instrução proíbe. {@code made}: num texto encomendado, a despedida só sai se estiver num parágrafo à parte, porque pode ser da carta. */
export function plainly(answer: string, made = false): string {
  let t = answer.trim(); const open = t.replace(PRAISE, '').replace(HERE, '').trim(); if (open && open !== t) t = open.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  for (let i = 0; i < 2; i++) { const m = t.match(OFFER); if (!m || !m.index || made && !m[0].startsWith('\n')) break; t = t.slice(0, m.index).trimEnd(); } return t;
}
/** Escrito de memória: número de citação e endereço apontariam para uma fonte que ninguém consultou. */
export function unsourced(raw: string): string {
  const t = raw.replace(/ \[\d{1,2}\](?=[\s.,;:!?]|$)/g, '').replace(/https?:\/\/[^\s)]{1,500}[^\s).,;:!?]/g, '\u0001'); if (!t.includes('\u0001')) return t.trim();
  const kept = t.split(/(?<=[.!?]\s)|(?<=\n)/).filter((x) => !x.includes('\u0001')).join('').trim();   // a frase que só leva ao endereço sai inteira
  return kept.length >= 20 ? kept : t.replace(/\s?\(?\u0001\)?/g, '').trim();
}
/** Acabamento: citações soltas antes da primeira frase ou depois da última ficam junto dela; rótulo ("Explicação:") e pergunta devolvida no fim saem. */
export function polish(answer: string): string {
  let t = plainly(answer); const head = t.match(HEAD)?.[0]; if (head) { t = t.slice(head.length); const lost = cites(head).filter((c) => !t.includes(c)), end = t.search(/\n\s*\n/); if (lost.length) t = `${end < 0 ? t : t.slice(0, end).trimEnd()} ${lost.join(' ')}${end < 0 ? '' : t.slice(end)}`; }
  t = t.replace(LABEL, (_, start: string, first: string) => start + first.toUpperCase()); const echo = t.match(/(?:\n|(?<=[.!\]]) )[^.!?\n\]]{3,160}\?$/); if (echo && echo.index! >= 40) t = t.slice(0, echo.index).trimEnd();
  const loose = t.match(/(?:\[\d{1,2}\][\s,;.e]{0,4}){1,10}$/); if (!loose) return t;
  const before = t.slice(0, loose.index), body = before.trimEnd().replace(/(?:fontes?|refer[eê]ncias?):?$/i, '').trimEnd();
  return body && (/[.!?]$/.test(body) || before.trimEnd() !== before && before.slice(body.length).includes('\n')) ? `${body} ${cites(loose[0]).join(' ')}` : t;
}
/** O modelo pequeno às vezes escreve certo e esquece a citação: ela aponta o trecho que mais cobre o texto. A conferência continua a mesma. */
export function attribute(raw: string, evidence: string[]): string {
  const answer = polish(raw); if (/\[\d{1,2}\]/.test(answer) || !evidence.length) return answer;
  const said = tokens(answer), score = evidence.map((e) => { const have = new Set(tokens(e)); return said.filter((w) => have.has(w)).length; });
  return `${answer.trimEnd()} [${score.indexOf(Math.max(...score)) + 1}]`;
}

/** Nomes próprios da pergunta, quando nenhum deles aparece no que a pesquisa trouxe. Texto todo em maiúsculas não diz o que é nome. */
export function unknownNames(question: string, seen: string): string[] {
  if (!/\p{Ll}/u.test(question)) return []; const have = fold(seen), names = [...question.matchAll(/(?<=[\p{L}\d,] )\p{Lu}[\p{L}\d]{3,}/gu)].map((m) => m[0]);
  return names.some((x) => have.includes(fold(x))) ? [] : [...new Set(names)].slice(0, 3);
}
