/** Normalização de linguagem: idioma, gírias, abreviações e a assinatura que decide se duas perguntas são a mesma. */
const SLANG: Record<string, string> = {
  vc: 'voce', vcs: 'voces', ce: 'voce', q: 'que', oq: 'o que', oque: 'o que', pq: 'por que', porque: 'por que', porq: 'por que', tb: 'tambem', tbm: 'tambem',
  hj: 'hoje', amh: 'amanha', msm: 'mesmo', qnd: 'quando', qdo: 'quando', qto: 'quanto', qnt: 'quanto', qnto: 'quanto', qts: 'quantos', cmg: 'comigo',
  n: 'nao', nn: 'nao', eh: 'e', ta: 'esta', to: 'estou', td: 'tudo', blz: 'beleza', vlw: 'valeu', obg: 'obrigado', pfv: '', pf: '', pfvr: '',
  mt: 'muito', mto: 'muito', dps: 'depois', agr: 'agora', ngm: 'ninguem', eua: 'estados unidos', km: 'quilometro', zap: 'whatsapp', wpp: 'whatsapp',
  qm: 'quem', ql: 'qual', qlqr: 'qualquer', pra: 'para', pro: 'para o', pras: 'para as', pros: 'para os', tava: 'estava', vdd: 'verdade', ctz: 'certeza', msg: 'mensagem', cel: 'celular', fzr: 'fazer', dnv: 'de novo', kd: 'cade', num: 'em um', numa: 'em uma', nd: 'nada', tds: 'todos', mds: '',
};
const COURTESY = /^(?:(?:ei|oi|ola|elonext|entao|bom|por favor|me (?:diz|diga|fala|fale|explica|explique|conta|conte|responde)|(?:voce )?(?:sabe|sabia)(?: me)?(?: dizer)?|(?:voce )?(?:pode|poderia|consegue) me (?:dizer|falar|explicar)|(?:eu )?(?:quero|queria|gostaria de) saber|sera que)\s+)+/;

export const fold = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Palavras cujo acento muda o sentido são marcadas antes de o acento sair. */
const keepSense = (s: string): string => s.toLowerCase().normalize('NFC')
  .replace(/(?<!\p{L})av[ôõ]s?(?!\p{L})/gu, 'avomasc').replace(/(?<!\p{L})avós?(?!\p{L})/gu, 'avofem').replace(/(?<!\p{L})cocô(?!\p{L})/gu, 'fezes');

export function normalize(text: string): string {
  const flat = fold(keepSense(spell(text))).replace(/(\d)[.](?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^\p{L}\p{N}.%+#]+/gu, ' ').replace(/\.(?!\d)|(?<!\d)\./g, ' ').trim();
  const words = flat.split(/\s+/).map((w) => (Object.hasOwn(SLANG, w) ? SLANG[w]! : w)).filter(Boolean).join(' ');
  return words.replace(COURTESY, '').replace(/ (?:por favor|obrigado|obrigada)$/, '')
    .replace(/^(?:o )?que (?:que )?(?=(?:e|sao|significa) )/, 'o que ').replace(AI, '$1inteligencia artificial').trim();
}
/** "ia" também é verbo ("eu ia"): só é a sigla depois de artigo, preposição ou "o que é". */
const AI = /((?:^| )(?:o que (?:e|sao|significa)(?: (?:a|uma))?|uma?|a|de|da|com|sobre|na|essa|esta|usar|usando) )ia(?= |$)/g;
/** Sigla em maiúsculas é sigla; letra repetida é ênfase, menos em número romano. */
const spell = (s: string): string => (/\p{Ll}/u.test(s) ? s.replace(/(?<!\p{L})IA(?!\p{L})/gu, 'inteligência artificial') : s).replace(/\p{L}+/gu, (w) => (/^(?:[ivxlcdm]+|w+)$/i.test(w) ? w : w.replace(/(\p{L})\1{2,}/gu, '$1')));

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
  if (/(?:os|[^a]is|[^g]as)es$/.test(w)) return w.slice(0, -1);   // doses, crises e bases, mas países, gases e meses
  if (/(?:r|z|s)es$/.test(w)) return w.slice(0, -2);
  return w.slice(0, -1);
}

/** "O que significa X", "defina X" e "o que é X" são o mesmo pedido quando X é um termo só. Com mais termos o significado pode ser outra coisa. */
export function tokens(text: string): string[] {
  const w = content(text); return w.length === 2 && w.includes('significado') ? w.filter((x) => x !== 'significado') : w;
}
function content(text: string): string[] {
  return normalize(text).replace(/\bwi fi\b/g, 'wifi').split(' ').filter((w) => w && !STOP.has(w)).map((w) => (/^\d/.test(w) ? w : singular(w))).map((w) => (Object.hasOwn(SYNONYM, w) ? SYNONYM[w]! : w));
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
  pt: new Set('o a os as e do da em um uma que qual quem nao para com por voce mais como onde quando sao dos das foi isso meu minha no na nos nas eu ele ela seu sua tem pra pro ate ou se'.split(' ')),
  en: new Set('the is are what who how when where why of in and to a an do does you my it this that with for'.split(' ')),
  es: new Set('el la los las es y del en un una que cual quien no para con por usted mas como donde cuando son fue mi muy ciudad yo si pero esta tiene hay'.split(' ')),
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

const LINK = new Set('de da do das dos o a os as of the'.split(' ')), bare = (s: string): string[] => normalize(s).split(' ').filter((w) => w && !LINK.has(w));
/** O assunto sem o complemento entre parênteses: "Mercúrio (planeta)". */
export const subjectOf = (title: string): string => title.replace(/ ?\([^()]{0,200}\)/g, '').trim();
/** "Céu Azul" é uma cidade; "o céu é azul" não fala dela. Nome próprio composto só serve quando aparece inteiro na pergunta. */
export function fits(question: string, title: string): boolean {
  const base = subjectOf(title), named = base.split(/\s+/).filter((w) => !LINK.has(fold(w))); if (named.length < 2 || !named.every((w) => /^[\p{Lu}\d]/u.test(w))) return true;
  const q = bare(question), t = bare(base), have = new Set(tokens(question)); if (!tokens(base).every((w) => have.has(w))) return true;
  return q.some((_, i) => t.every((w, k) => singular(q[i + k] ?? '') === singular(w)));
}
/** O título é o próprio assunto da pergunta, sem outra palavra: "Cérebro" para "como funciona o cérebro humano". */
export const isAbout = (question: string, title: string): boolean => { const q = new Set(tokens(question)), t = tokens(subjectOf(title)); return t.length > 0 && t.every((w) => q.has(w)); };
const BODY = /^(?:institut[oe]|fundacao|foundation|associacao|association|museu|museum|hospital|universidade|university|faculdade|academia|federacao|confederacao|ministerio|premio|revista|editora|laboratorio|simposio|campeonato|torneio|festival)$/, ASKS_WHO = /\b(?:quem|onde|orgaos?|entidades?|instituic(?:ao|oes)|organizac(?:ao|oes))\b/;
/** Instituto, museu ou prêmio que leva o nome do assunto não o explica. Só interessa a quem pergunta por ele, ou por quem cuida do tema. */
export function namesake(question: string, title: string): boolean {
  const q = normalize(question), said = new Set(q.split(' ')), have = new Set(tokens(question));
  return !ASKS_WHO.test(q) && bare(subjectOf(title)).some((w) => BODY.test(w) && !said.has(w)) && tokens(title).some((w) => have.has(w));
}
/** "diferença entre A e B", "A vs B", "compare A com B": os dois assuntos, ou null. */
export function comparison(question: string): [string, string] | null {
  const n = normalize(question), art = '(?:(?:o|a|os|as|um|uma) )?', a = '(.{1,60}?)', b = '(.{1,60})';
  const m = n.match(new RegExp(`\\bdiferencas? entre ${art}${a} (?:e|ou|para|x|vs|versus) ${art}${b}$`)) ?? n.match(new RegExp(`\\bdiferencas? d(?:e|o|a|os|as) ${a} (?:para|e|com) ${art}${b}$`)) ?? n.match(new RegExp(`^compar\\w* ${art}${a} (?:e|com|ao|a|x|versus) ${art}${b}$`))
    ?? n.match(new RegExp(`^(?:qual|o que) (?:e |sao )?(?:o |a )?melhor ${art}${a} ou ${art}${b}$`)) ?? n.match(/^(.{1,60}?) (?:x|vs|versus) (.{1,60})$/);
  return m && tokens(m[1]!).length && tokens(m[2]!).length && !/^\d+$/.test(m[1]!) ? [m[1]!, m[2]!] : null;
}
/** Tira as marcas de Markdown para quem mostra ou fala texto simples. */
export const plain = (s: string): string => s.replace(/^```.*$/gm, '').replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '').replace(/^([ \t]*)[-*+][ \t]+/gm, '$1• ').replace(/\[([^[\]\n]{1,300})\]\([^)\s]{0,500}\)/g, '$1').replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2').replace(/(?<![\w*])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![\w*])/g, '$1').replace(/`([^`\n]+)`/g, '$1').trim();
