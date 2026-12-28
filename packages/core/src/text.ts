/** Normalização de linguagem: idioma, gírias, abreviações e a assinatura que decide se duas perguntas são a mesma. */
const SLANG: Record<string, string> = {
  vc: 'voce', vcs: 'voces', ce: 'voce', q: 'que', oq: 'o que', oque: 'o que', pq: 'por que', porque: 'por que', porq: 'por que', tb: 'tambem', tbm: 'tambem',
  hj: 'hoje', amh: 'amanha', msm: 'mesmo', qnd: 'quando', qdo: 'quando', qto: 'quanto', qnt: 'quanto', qnto: 'quanto', qts: 'quantos', cmg: 'comigo',
  n: 'nao', nn: 'nao', eh: 'e', ta: 'esta', to: 'estou', td: 'tudo', blz: 'beleza', vlw: 'valeu', obg: 'obrigado', pfv: '', pf: '', pfvr: '',
  mt: 'muito', mto: 'muito', dps: 'depois', agr: 'agora', ngm: 'ninguem', eua: 'estados unidos', km: 'quilometro', zap: 'whatsapp', wpp: 'whatsapp',
};
const COURTESY = /^(?:(?:ei|oi|ola|elonext|entao|bom|por favor|me (?:diz|diga|fala|fale|explica|explique|conta|conte|responde)|(?:voce )?(?:sabe|sabia)(?: me)?(?: dizer)?|(?:voce )?(?:pode|poderia|consegue) me (?:dizer|falar|explicar)|(?:eu )?(?:quero|queria|gostaria de) saber|sera que)\s+)+/;

export const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Palavras cujo acento muda o sentido são marcadas antes de o acento sair. */
const keepSense = (s: string): string => s.toLowerCase().normalize('NFC')
  .replace(/(?<!\p{L})av[ôõ]s?(?!\p{L})/gu, 'avomasc').replace(/(?<!\p{L})avós?(?!\p{L})/gu, 'avofem').replace(/(?<!\p{L})cocô(?!\p{L})/gu, 'fezes');

export function normalize(text: string): string {
  const flat = fold(keepSense(text)).replace(/(\d)[.](?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^\p{L}\p{N}.%+#]+/gu, ' ').replace(/\.(?!\d)|(?<!\d)\./g, ' ').trim();
  const words = flat.split(/\s+/).map((w) => (Object.hasOwn(SLANG, w) ? SLANG[w]! : w)).filter(Boolean).join(' ');
  return words.replace(COURTESY, '').replace(/ (?:por favor|obrigado|obrigada)$/, '').trim();
}

const STOP = new Set(('a o as os um uma uns umas de da do das dos em no na nos nas ao aos e que qual quais se por pelo pela pelos pelas com me ' +
  'eu voce ele ela isso isto esse essa este esta tem ter ha seja sao ser esta estao fica ficam existe entre ate the of is are what which').split(' '));
const SYNONYM: Record<string, string> = {
  habitante: 'populacao', inventaram: 'inventar', inventou: 'inventar', inventor: 'inventar', criou: 'criar', criador: 'criar', descobriu: 'descobrir', descobridor: 'descobrir',
  escreveu: 'escrever', autor: 'escrever', nasceu: 'nascer', nascimento: 'nascer', morreu: 'morrer', morte: 'morrer', faleceu: 'morrer',
  significa: 'significado', definicao: 'significado', defina: 'significado', conceito: 'significado', carro: 'automovel', cidadezinha: 'cidade', nacao: 'pais',
};
const ASK: Array<[RegExp, string]> = [
  [/\b(?:em )?(?:que|qual) (?:o )?(?:ano|dia|data|epoca)\b|\bquando\b|\bqual a data\b|\bwhen\b/, '#quando'],
  [/\bquem\b|\bwho\b/, '#quem'], [/\b(?:onde|em que lugar|where)\b/, '#onde'], [/\bquant[oa]s?\b|\bhow (?:many|much)\b/, '#quanto'],
  [/\bpor que\b|\bwhy\b/, '#porque'], [/\bcomo\b|\bhow\b/, '#como'],
];

export function singular(w: string): string {
  if (w.length <= 3 || !w.endsWith('s') || /(?:ss|us|is)$/.test(w) && !/(?:ais|eis|ois)$/.test(w) || w === 'pais') return w;
  if (w.endsWith('oes') || w.endsWith('aes')) return w.slice(0, -3) + 'ao';
  if (w === 'leis' || w === 'reis') return w.slice(0, -1);
  if (/[aeo]is$/.test(w)) return w.length > 4 ? w.slice(0, -2) + 'l' : w;
  if (w.endsWith('ns')) return w.slice(0, -2) + 'm';
  if (/(?:r|z|s)es$/.test(w)) return w.slice(0, -2);
  return w.slice(0, -1);
}

/** "O que significa X", "defina X" e "o que é X" são o mesmo pedido quando X é um termo só. Com mais termos o significado pode ser outra coisa. */
export function tokens(text: string): string[] {
  const w = content(text); return w.length === 2 && w.includes('significado') ? w.filter((x) => x !== 'significado') : w;
}
function content(text: string): string[] {
  return normalize(text).split(' ').filter((w) => w && !STOP.has(w)).map((w) => (/^\d/.test(w) ? w : singular(w))).map((w) => (Object.hasOwn(SYNONYM, w) ? SYNONYM[w]! : w));
}

/**
 * Chave de equivalência. Só reaproveita uma resposta pronta quando sobra exatamente o mesmo conteúdo: a pergunta parecida
 * que muda uma palavra ("capital da França"/"da Alemanha") vira evidência na busca, nunca resposta pronta.
 */
export function signature(text: string): string {
  let n = normalize(text), ask = '';
  for (const [re, tag] of ASK) if (re.test(n)) { ask = tag; n = n.replace(re, ' '); break; }
  const w = tokens(n).filter((x) => !/^(?:foi|era|foram|eram)$/.test(x) );
  const past = /\b(?:era|foi|foram|eram)\b/.test(n) && /\b(?:president|ministr|governador|prefeit|rei|rainha|papa|campe|dono|lider|tecnico)/.test(n) ? '#passado' : '';
  if (ask === '#quanto' && w.includes('populacao')) ask = '';
  // A ordem importa ("dólar para real"); só dois termos sem direção podem trocar de lugar.
  const body = w.length === 2 && !w.some((x) => /^(?:para|contra|sem|nao)$/.test(x)) ? [...w].sort() : w;
  return [ask, past, ...body].filter(Boolean).join(' ');
}

const LANGS: Record<string, Set<string>> = {
  pt: new Set('o a os as e do da em um uma que qual quem nao para com por voce mais como onde quando sao dos das foi isso meu minha'.split(' ')),
  en: new Set('the is are what who how when where why of in and to a an do does you my it this that with for'.split(' ')),
  es: new Set('el la los las es y del en un una que cual quien no para con por usted mas como donde cuando son fue mi muy ciudad'.split(' ')),
};
export function detectLanguage(text: string): 'pt' | 'en' | 'es' {
  if (/[ãõç]/i.test(text)) return 'pt';
  if (/[¿¡ñ]/i.test(text)) return 'es';
  const w = fold(text).split(/[^a-z]+/).filter(Boolean);
  let best: 'pt' | 'en' | 'es' = 'pt', top = 0;
  for (const l of ['pt', 'en', 'es'] as const) { const s = w.filter((x) => LANGS[l]!.has(x)).length; if (s > top) { top = s; best = l; } }
  return best;
}

export const clip = (s: string, n: number): string => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');
export const sentences = (s: string): string[] => s.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[\p{Lu}\d"“])/u).filter(Boolean);
