import { fold } from './text.ts';
export type PrivateKind = 'cpf' | 'cnpj' | 'card' | 'email' | 'phone' | 'secret' | 'location' | 'key';
export interface Scan { kinds: PrivateKind[]; personal: boolean; spans: Array<[number, number]> }

const digits = (s: string): string => s.replace(/\D/g, '');
function check(d: string, weights: number[]): number { let s = 0; weights.forEach((w, i) => { s += w * Number(d[i]); }); const r = s % 11; return r < 2 ? 0 : 11 - r; }
function cpf(s: string): boolean {
  const d = digits(s); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  return check(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[9]) && check(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[10]);
}
function cnpj(s: string): boolean {
  const d = digits(s); if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  return check(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && check(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
}
function luhn(s: string): boolean {
  const d = digits(s); if (d.length < 13 || d.length > 19 || /^(\d)\1+$/.test(d)) return false;
  let sum = 0; for (let i = 0; i < d.length; i++) { let x = Number(d[d.length - 1 - i]); if (i % 2) { x *= 2; if (x > 9) x -= 9; } sum += x; } return sum % 10 === 0;
}
const RULES: Array<[PrivateKind, RegExp, ((s: string) => boolean)?]> = [
  ['cnpj', /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, cnpj],
  ['cpf', /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, cpf],
  ['card', /\b\d(?:[ -]?\d){12,18}\b/g, luhn],
  ['email', /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{2,63}){1,4}/g],
  ['phone', /(?:\+?55[\s-]?)?\(\d{2}\)\s?9?\d{4}[\s-]?\d{4}|\b(?:\+?55[\s-]?)?\d{2}\s9\d{4}[\s-]?\d{4}\b|\b9\d{4}-\d{4}\b|\+\d{1,3}[\s-]?\d{6,12}\b/g],
  ['secret', /\b(?:sk|pk|ghp|gho|github_pat|gsk|xox[abp]|AIza)[-_]?[A-Za-z0-9_-]{16,}/g],
  ['secret', /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g],
  ['secret', /(?:senha|password|c[oó]digo de verifica[cç][aã]o|pin|token|cvv)\s*(?:é|e|eh|is|:|=)\s*\S+/gi],
  ['key', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi],
  ['location', /-?\d{1,2}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}/g],
];
/** Em português a pessoa quase nunca diz "eu": "sou diabética e tomo metformina" fala dela do mesmo jeito. */
const PERSONAL = /\b(?:sou|tenho|tomo(?! \d)|sofro|me sinto|fui (?:demitid|diagnosticad|assaltad|internad)[oa]|engravidei|meu|minha|meus|minhas|eu (?:sou|estou|tenho|moro|trabalho|fui|vou|tomo|devo|ganho)|estou|moro|me chamo|meu nome|nosso|nossa|my|i am|i'm|i have|mi|mis)\b/;

export function scan(text: string): Scan {
  const kinds = new Set<PrivateKind>(), spans: Array<[number, number]> = [];
  for (const [kind, re, ok] of RULES) for (const m of text.matchAll(re)) {
    if (ok && !ok(m[0])) continue;
    kinds.add(kind); spans.push([m.index, m.index + m[0].length]);
  }
  return { kinds: [...kinds], personal: PERSONAL.test(fold(text)), spans };
}
export function redact(text: string): string {
  const spans = scan(text).spans.sort((a, b) => a[0] - b[0]);
  let out = '', at = 0;
  for (const [s, e] of spans) { if (s >= at) out += text.slice(at, s) + '[removido]'; at = Math.max(at, e); }
  return out + text.slice(at);
}
/** Só vira conhecimento coletivo o que não tem dado privado nem fala da pessoa. */
export const shareable = (text: string): boolean => { const s = scan(text); return s.kinds.length === 0 && !s.personal; };
