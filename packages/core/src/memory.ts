import { clip, normalize, tokens } from './text.ts';
/** Memória pessoal: o que a pessoa pede para guardar, como fato dela. Roda igual no aparelho e na central, sempre só com os itens da própria conta. */
export interface Fact { about: string; value: string }
const ASKING = /^(?:meu|minha|meus|minhas|seu|sua|quem|quando|onde|como|anotei|disse|falei|guardei|guardado|salvei|lembrar?|lembra|lembre|sabe|saber|nota|notas?|anotacao|mim|sobre|mesmo|tenho)$/;
const about = (s: string): string => tokens(s).filter((w) => !ASKING.test(w)).join(' ');
/** "meu nome de teste é Atlas" → assunto "nome teste". Um segundo pedido sobre o mesmo assunto corrige o primeiro. */
export function fact(text: string): Fact | null {
  if (text.length > 500) return null;   // texto longo é nota, não fato
  const t = text.trim().replace(/[.!]+$/, ''), name = t.match(/^(?:eu )?me chamo (.{1,80})$/i); if (name) return { about: 'nome', value: name[1]! };
  const m = t.match(/^(?:(?:o|a|os|as) )?(?:meu|minha|meus|minhas) (.{2,60}?) (?:é|eh|são|fica|está) (.{1,300})$/i) ?? t.match(/^(?:meu|minha) (\S+(?: de \S+)?) e (?!(?:o|a|os|as|meu|minha|um|uma) )(\S+)$/i);
  const a = m && about(m[1]!); return a ? { about: a, value: m[2]! } : null;
}
const TURN: Array<[RegExp, string]> = [[/\bmeus\b/gi, 'seus'], [/\bminhas\b/gi, 'suas'], [/\bmeu\b/gi, 'seu'], [/\bminha\b/gi, 'sua'], [/^(?:eu )?me chamo /i, 'você se chama '], [/^(?:eu )?sou /i, 'você é '], [/^(?:eu )?moro /i, 'você mora '], [/^(?:eu )?gosto /i, 'você gosta '], [/^(?:eu )?tenho /i, 'você tem '], [/^(?:eu )?trabalho /i, 'você trabalha ']];
/** Devolve à pessoa o que é dela: "meu nome é Ana" vira "Seu nome é Ana." */
export function yours(text: string): string {
  const t = clip(text.trim(), 600); if (!/^(?:(?:o|a|os|as) )?(?:meus?|minhas?)\b|^(?:eu )?(?:me chamo|sou|moro|gosto|tenho|trabalho) /i.test(t)) return 'Você guardou: ' + t;
  const s = TURN.reduce((x, [re, to]) => x.replace(re, to), t); return s[0]!.toUpperCase() + s.slice(1) + (/[.!?…]$/.test(s) ? '' : '.');
}
export interface Kept { id: string; text: string }
/** Do mais certo para o menos. Vazio quando nada cobre a pergunta: um parecido não serve. */
export function recall<T extends Kept>(question: string, items: T[]): T[] {
  const n = normalize(question), q = [...new Set(tokens(n).filter((w) => !ASKING.test(w)))];
  if (!q.length) return /\b(?:mim|guardei|anotei|disse|falei|minhas? (?:notas?|memorias?))\b/.test(n) ? items.slice(0, 5) : [];
  return items.map((i) => { const have = tokens(i.text), key = fact(i.text)?.about.split(' ') ?? have, set = new Set(have); return { i, c: q.filter((w) => set.has(w)).length / q.length, extra: key.filter((w) => !q.includes(w)).length }; })
    .filter((x) => x.c >= 0.6).sort((a, b) => b.c - a.c || a.extra - b.extra).map((x) => x.i);
}
