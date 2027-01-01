import { fold } from './text.ts';
/** Conta escrita em números ou por extenso. Null quando não é uma conta completa. Sem eval. */
export function calculate(text: string): number | null {
  if (text.length > 400) return null;   // antes das expressões: o custo delas cresce com o quadrado do texto
  let s = ' ' + fold(text).replace(/[?\s]+/g, ' ') + ' ';
  s = s.replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\b(?:quanto (?:que )?(?:e|da|sao|fica|vale)|calcul[ae]r?|qual (?:e )?o (?:resultado|valor) d[ea]|qual (?:e )?a|resultado de|how much is|what is)\b/g, ' ')
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|por cento)\s*de\b/g, '$1/100*').replace(/raiz quadrada de|raiz de/g, ' r ')
    .replace(/\bvezes\b|(?<=\d)\s*x\s*(?=\d)|×/g, '*').replace(/\bdividido por\b|\bsobre\b|÷/g, '/').replace(/\bmais\b/g, '+').replace(/\bmenos\b|−/g, '-').replace(/\belevado a\b|\*\*/g, '^')
    .replace(/\s+/g, ' ').trim();
  if (!/^[\d.+\-*/^()r\s%]+$/.test(s) || !/[+\-*/^r]/.test(s.slice(1)) && !s.startsWith('r') || s.length > 200) return null;
  const t = s.match(/\d+(?:\.\d+)?|[+\-*/^()r]/g) ?? [];
  let i = 0, depth = 0;
  const fail = (): never => { throw new Error('conta'); };
  const atom = (): number => {
    if (++depth > 60) fail();
    const x = t[i++];
    try {
      if (x === '(') { const v = sum(); if (t[i++] !== ')') fail(); return v; }
      if (x === '-') return -atom();
      if (x === 'r') return Math.sqrt(atom());
      return x !== undefined && /^\d/.test(x) ? Number(x) : fail();
    } finally { depth--; }
  };
  const pow = (): number => { const a = atom(); return t[i] === '^' ? (i++, a ** pow()) : a; };
  const mul = (): number => { let a = pow(); while (t[i] === '*' || t[i] === '/') a = t[i++] === '*' ? a * pow() : a / pow(); return a; };
  const sum = (): number => { let a = mul(); while (t[i] === '+' || t[i] === '-') a = t[i++] === '+' ? a + mul() : a - mul(); return a; };
  try { const v = sum(); return i === t.length && Number.isFinite(v) ? Math.round(v * 1e10) / 1e10 : null; } catch { return null; }
}
export const formatNumber = (v: number, lang = 'pt'): string => new Intl.NumberFormat(lang === 'en' ? 'en-US' : lang === 'es' ? 'es-ES' : 'pt-BR', { maximumFractionDigits: 10 }).format(v);
