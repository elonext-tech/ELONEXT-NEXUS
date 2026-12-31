import { fold } from './text.ts';
/** Data e hora ditas em português, no relógio e no fuso de quem chama. Sem adivinhar: o que não casar devolve null. */
export type Repeat = 'day' | 'weekdays' | 'week' | 'month' | 'year';
export interface When { /** O pedido sem a parte da hora. */ text: string; /** Só a parte da hora, como foi dita. */ phrase: string; at: number; repeat?: Repeat; /** A pessoa disse o dia e não a hora: vale 9h. */ guessed?: true }
const WORDS = ['zero', 'uma', 'duas', 'tres', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove', 'vinte'];
const MORE: Record<string, number> = { um: 1, dois: 2, trinta: 30, quarenta: 40, cinquenta: 50 }, value = (w: string): number => /^\d+$/.test(w) ? Number(w) : MORE[w] ?? WORDS.indexOf(w);
const N = `(?:\\d{1,3}|${WORDS.slice(1).reverse().join('|')}|um|dois|trinta|quarenta|cinquenta)`, DAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'], MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DAY = `(${DAYS.join('|')})s?(?:[- ]feiras?)?`, PART = '(?:,? (?:d[ae]|a|pela) (manha|tarde|noite|madrugada))', re = (s: string): RegExp => new RegExp(s);
const RELATIVE = re(`\\b(?:em|daqui(?: a)?|dentro de) (${N}|meia) (minutos?|min|horas?|h|dias?|semanas?|mes(?:es)?|anos?)(?: e (meia|${N} minutos?|${N}(?=\\s*(?:$|[,.;]))))?\\b`);
/** Repetição que o lembrete não sabe fazer: melhor perguntar do que marcar uma vez só, ou só um dos dias. */
const BEYOND = [re(`\\bde ${N} em ${N} (?:minutos?|horas?|dias?|semanas?|mes(?:es)?)\\b`), re(`\\btod[oa]s?(?: [oa]s)? (?:${DAYS.join('|')})s?(?:[- ]feiras?)?(?:,| e) (?:(?:tod[oa]|n?[oa]) )?(?:${DAYS.join('|')})`)];
/** "Quinze para as oito": a hora dita é a que ainda vai chegar. */
const TO = re(`\\b(?:(?:as|aos?|faltando|quando faltar(?:em)?) )?(${N})(?: minutos?)? (?:pr[ao]s?|para (?:as?|o)) (${N}|meio[- ]dia|meia[- ]noite)(?: horas?)?${PART}?(?=\\s*(?:$|[,.;]|\\b(?:de|do|que|para|pra|hoje|amanha|depois|dia|n[ao])\\b))`);
const REPEATS: Array<[RegExp, Repeat]> = [[/\b(?:de segunda a sexta(?:[- ]feira)?|(?:nos |todos os )?dias uteis|todo dia util)\b/, 'weekdays'], [/\btod[oa]s?(?: [oa]s)? (?=dias? \d)/, 'month'], [/\b(?:todos os dias|todo (?:santo )?dia|diariamente)\b/, 'day'], [/\b(?:toda semana|todas as semanas|semanalmente)\b/, 'week'], [/\b(?:todo mes|todos os meses|mensalmente)\b/, 'month'], [/\b(?:todo ano|todos os anos|anualmente)\b/, 'year'], [re(`\\btod[oa]s?(?: [oa]s)? (?=${DAY}\\b)`), 'week']];
const TIMES = [
  re(`\\b(?:(?:para |pra |ate |la |pel)?as? )?(\\d{1,2})(?::|h)(\\d{2})(?: ?h(?:oras)?)?\\b${PART}?`),
  re(`\\b(?:para |pra |ate |la |pel)?as (${N})(?: ?h\\b| horas?\\b)?(?: e (meia|${N})(?: minutos?)?)?${PART}?(?=$|[ ,.;]*(?:$|[,;]|\\b(?:de|do|da|que|para|pra|tod[oa]s?|hoje|amanha|depois|dia|em|n[ao]|me)\\b))`),
  re(`\\b(?:a|as) (uma)(?: hora)?(?: e (meia|${N}))?${PART}`), re(`\\b(?:(?:para |pra |ate |la |pel)?as )?(\\d{1,2}) ?h(?:oras?)?\\b(?: e (meia|${N}))?${PART}?`),
];
const NOON = /\b(?:ao |a |as |para o |para a )?(meio[- ]dia|meia[- ]noite)(?: e (meia))?\b/, HOURS: Record<string, number> = { madrugada: 5, manha: 9, tarde: 15, noite: 20 };
/** O mesmo dia, tantos meses depois; 31 vira o último dia do mês curto. */
const months = (at: number, n: number): number => { const d = new Date(at), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d.getTime(); };
const moved = (at: number, f: (d: Date) => void): number => { const d = new Date(at); f(d); return d.getTime(); };
/** A primeira vez depois de `after`. O relógio local manda: 8h continua 8h, e o dia 31 vira o último dia do mês curto. */
export function occurrence(at: number, repeat: Repeat | undefined, after: number): number {
  if (!repeat || at > after) return at; const from = new Date(at), to = new Date(after);
  if (repeat === 'month' || repeat === 'year') {
    const step = repeat === 'year' ? 12 : 1; let k = Math.max(0, Math.floor(((to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth()) / step) - 1);
    for (;; k++) { const d = new Date(at), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + k * step); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); if (d.getTime() > after) return d.getTime(); }
  }
  const step = repeat === 'week' ? 7 : 1; let k = Math.max(0, Math.floor((after - at) / 86_400_000 / step) - 1);
  for (;; k++) { const t = moved(at, (d) => d.setDate(d.getDate() + k * step)); if (t > after && (repeat !== 'weekdays' || ![0, 6].includes(new Date(t).getDay()))) return t; }
}
/** "pagar a luz amanhã às 8 da noite" → o texto, a hora e a repetição. Null: não há data nem hora, ou ela não existe. */
export function readWhen(raw: string, now = Date.now()): When | null {
  let left = raw.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 500), f = [...left].map((c) => fold(c)[0] ?? ' ').join(''); left = [...left].join(''); if (f.length !== left.length) return null;
  const parts: string[] = []; let m: RegExpMatchArray | null;
  const cut = (r: RegExp, ok: (m: RegExpMatchArray) => boolean = () => true): RegExpMatchArray | null => { const x = f.match(r); if (!x || !ok(x)) return null; const i = x.index!, n = x[0].length; parts.push(left.slice(i, i + n).trim()); left = left.slice(0, i) + ' ' + left.slice(i + n); f = f.slice(0, i) + ' ' + f.slice(i + n); return x; };
  const day = new Date(now), done = (at: number, repeat?: Repeat, guessed?: boolean): When | null => {
    if (!Number.isFinite(at)) return null; const edge = /^(?:[\s,;:.-]+|(?:de|do|da|que|para|pra|e|me lembr[ae]r?|me avis[ae]r?)\s+)+|(?:[\s,;:.-]+|\s+(?:de|que|para|pra|e|no|na|em))+$/gi; let text = left.replace(/\s+/g, ' ').trim(); for (let i = 0; i < 3; i++) text = text.replace(edge, '').trim();
    return { text, phrase: parts.join(' '), at, ...(repeat ? { repeat } : {}), ...(guessed ? { guessed: true as const } : {}) }; };
  if (BEYOND.some((r) => r.test(f))) return null;
  if ((m = cut(RELATIVE))) {
    const n = m[1] === 'meia' ? 0.5 : value(m[1]!), u = m[2]!, more = m[3] ? m[3] === 'meia' ? 0.5 : value(m[3].split(' ')[0]!) / 60 : 0; if (n <= 0) return null;
    if (/^(?:mes|ano)/.test(u)) return n % 1 ? null : done(months(now, u.startsWith('ano') ? 12 * n : n));
    return done(u.startsWith('d') || u.startsWith('s') ? moved(now, (d) => { d.setDate(d.getDate() + n * (u.startsWith('s') ? 7 : 1)); }) : now + Math.round((n * (u.startsWith('h') ? 60 : 1) + more * (u.startsWith('h') ? 60 : 1)) * 60_000));
  }
  let repeat: Repeat | undefined; for (const [r, k] of REPEATS) if (cut(r)) { repeat = k; break; }
  let h = -1, min = 0, part = '';
  if ((m = cut(TO, (x) => value(x[1]!) < 60 && (/^mei/.test(x[2]!) || value(x[2]!) < 25)))) { const to = m[2]!.startsWith('meio') ? 12 : m[2]!.startsWith('meia') ? 24 : value(m[2]!); h = to === 0 ? 23 : to - 1; min = 60 - value(m[1]!); part = m[3] ?? ''; }
  else if ((m = cut(NOON))) { h = m[1]!.startsWith('meio') ? 12 : 0; min = m[2] ? 30 : 0; }
  else for (const r of TIMES) if ((m = cut(r, (x) => value(x[1]!) < 25))) { h = value(m[1]!); min = !m[2] ? 0 : m[2] === 'meia' ? 30 : value(m[2]); part = m[3] ?? ''; break; }
  let named = false, today = false, weekday = -1; const set = (y: number, mo: number, d: number): boolean => { day.setFullYear(y, mo, d); return day.getMonth() === mo && day.getDate() === d; };
  const year = day.getFullYear(), future = (y: string | undefined, mo: number, d: number): boolean => { const at = y ? Number(y) + (y.length === 2 ? 2000 : 0) : year; if (!set(at, mo, d) && !(y === undefined && set(at + 1, mo, d))) return false; if (!y && day.getTime() < now - 86_400_000) return set(at + 1, mo, d); return true; };
  if (cut(/\bdepois de amanha\b/)) { day.setDate(day.getDate() + 2); named = true; } else if (cut(/\bamanha(?: (?:bem )?cedo)?\b/)) { day.setDate(day.getDate() + 1); named = true; } else if (cut(/\bhoje\b/)) { today = true; }
  else if ((m = cut(re(`\\b(?:n?o |para o )?(?:dia )?(\\d{1,2}|primeiro) de (${MONTHS.join('|')})(?: de (\\d{4}))?\\b`)))) { if (!future(m[3], MONTHS.indexOf(m[2]!), m[1] === 'primeiro' ? 1 : Number(m[1]))) return null; named = true; }
  else if ((m = cut(/\b(?:n?o |para o )?(?:dia |em )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/))) { if (!future(m[3], Number(m[2]) - 1, Number(m[1]))) return null; named = true; }
  else if ((m = cut(/\b(?:n?o |para o )?(?:dia (\d{1,2}|primeiro)|(ultimo dia)) d[oe] (?:proximo mes|mes que vem|(este|esse) mes|mes)\b/))) {
    const next = /proximo|vem/.test(m[0]) ? 1 : 0, d = m[2] ? 0 : m[1] === 'primeiro' ? 1 : Number(m[1]), mo = day.getMonth() + next + (d ? 0 : 1); if (!m[2] && (d < 1 || d > 31)) return null;
    day.setDate(1); day.setMonth(mo, d); if (d && day.getDate() !== d) return null; named = true; }
  else if ((m = cut(/\b(?:n?o |para o )?dia (\d{1,2}|primeiro)\b/))) { const d = m[1] === 'primeiro' ? 1 : Number(m[1]); if (d < 1 || d > 31) return null; let i = day.getMonth() + (d < day.getDate() ? 1 : 0); while (!set(year, 0, 1) || !(day.setMonth(i, d), day.getDate() === d)) i++; named = true; }
  else if ((m = cut(re(`(?:\\b(n[ao]|nest[ea]|ess[ea]|pr[ao]|para(?: [ao])?|proxim[ao]|ate) (?:proxim[ao] )?)?\\b${DAY}(?: que vem)?(?=$|[ ,.;])`), (x) => repeat === 'week' || !!x[1] || /feira/.test(x[0]) || h >= 0 && !/\b(?:[ao]|su[ao]|minha|meu|d[ao])\s*$/.test(f.slice(0, x.index))))) { weekday = DAYS.indexOf(m[2]!); day.setDate(day.getDate() + (weekday - day.getDay() + 7) % 7); }
  if (!part && (m = cut(/\b(?:d[ae]|a|pela|esta|hoje a) (manha|tarde|noite|madrugada)\b/, () => h >= 0 || named || today || weekday >= 0 || !!repeat))) part = m[1]!;
  if (h < 0 && !named && weekday < 0 && !repeat && !part) return null;
  const guessed = h < 0; if (guessed) h = HOURS[part] ?? 9; else if ((part === 'tarde' || part === 'noite') && h < 12) h += 12; else if (part === 'noite' && h === 12 || h === 24) { h = 0; if (!today || h === 0) day.setDate(day.getDate() + (named || weekday >= 0 || today ? 1 : 0)); } else if ((part === 'manha' || part === 'madrugada') && h === 12) h = 0;
  if (h > 23 || min > 59 || min < 0) return null; day.setHours(h, min, 0, 0); let at = day.getTime();
  if (at <= now) { if (repeat) at = occurrence(at, repeat, now); else if (weekday >= 0) at = moved(at, (d) => { d.setDate(d.getDate() + 7); }); else if (today && !part && h < 12 && at + 43_200_000 > now) at += 43_200_000; else if (!named && !today) at = moved(at, (d) => { d.setDate(d.getDate() + 1); }); else return null; }
  if (repeat === 'weekdays') at = occurrence(at, repeat, at - 1);
  if (repeat === 'weekdays' && [0, 6].includes(new Date(at).getDay())) at = occurrence(at, repeat, at);
  return done(at, repeat, guessed);
}
const EVERY: Record<Repeat, (d: Date) => string> = { day: () => 'todo dia', weekdays: () => 'de segunda a sexta', week: (d) => `${[0, 6].includes(d.getDay()) ? 'todo' : 'toda'} ${d.toLocaleDateString('pt-BR', { weekday: 'long' })}`, month: (d) => `todo dia ${d.getDate()}`, year: (d) => `todo ano, em ${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}` };
export const hourOf = (d: Date): string => `${d.getHours() < 2 ? 'à' : 'às'} ${d.getHours()}h${d.getMinutes() ? String(d.getMinutes()).padStart(2, '0') : ''}`;
/** "amanhã às 8h", "toda segunda-feira às 7h30". */
export function sayWhen(at: number, repeat?: Repeat, now = Date.now()): string {
  const d = new Date(at), days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000), hour = hourOf(d); if (repeat) return `${EVERY[repeat](d)} ${hour}`;
  return `${days === 0 ? 'hoje' : days === 1 ? 'amanhã' : d.toLocaleDateString('pt-BR', { ...(days < 7 && days > 0 ? { weekday: 'long' } : {}), day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) })} ${hour}`;
}
