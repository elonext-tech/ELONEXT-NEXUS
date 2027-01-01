import { detectIntent, type Intent } from './intent.ts';
import { fold, normalize, tokens } from './text.ts';
/** Como se começa a falar antes do pedido: "valeu! agora escreve…", "então, …". Não muda o que foi pedido. */
const OPENING = /^(?:(?:valeu|obrigad[oa]|obg|brigad[oa]|beleza|blz|ok(?:ay)?|certo|legal|show|massa|perfeito|boa|ta(?: bom| certo)?|entendi|hum+|ah|bom|bem|agora|entao|dai|por favor)\b[\s,.!;:-]*)+/;
/** O jeito do texto que já está na conversa: "agora em inglês", "mais informal", "mais curto". */
const RESTYLE = /^(?:(?:e|deixa|deixe|faz|faca|coloca|poe|passa|bota|quero)\s+)*(?:(?:isso|ele|ela|o texto|a mensagem)\s+)?(?:(?:em|para o|pro|no|para|pra)\s+(?:ingles|espanhol|portugues|frances|italiano|alemao)|(?:(?:bem|um pouco|muito)\s+)?(?:mais|menos)\s+(?:curt[oa]|long[oa]|informal|formal|simples|engracad[oa]|seri[oa]|carinhos[oa]|educad[oa]|diret[oa]|detalhad[oa]|resumid[oa]|bonit[oa]|animad[oa]))$/;
/** A pessoa conta algo dela. Só no começo da frase: "a bolsa caiu, vou vender?" continua sendo pergunta. */
const SELF = /^(?:(?:nao|sim|mas|e|ah|entao|tipo|olha|na verdade|e que|hoje|ontem|amanha|agora|ultimamente)[\s,]+)*(?:eu|a gente|(?:o |a )?(?:meu|minha)|nos|to|tou|estou|ando|tava|estava|fiquei|fico|moro|trabalho|estudo|gosto|gostei|adoro|adorei|amo|odeio|prefiro|quero|queria|quis|acho|achei|tenho|tinha|tive|fui|fiz|faco|vou|comprei|preciso|sou|era|acordei|sai|cheguei|consegui|perdi|ganhei|me sinto|me senti|pensei|estou pensando)\b/;
/** Quer um fato, e não conversa: o caminho da fonte e da conferência continua valendo. */
const FACT = /\b(?:o que|quem|qual|quais|quando|onde|quant\w+|como|por que|saber|sabe|pesquis\w*|procur\w*|busc\w*|noticias?|previsao|cotacao|dolar|euro|bitcoin|placar|resultado|jogos?|clima|temperatura|chove\w*|precos?|horario|significado|definicao)\b/;
/** Corpo e saúde não viram bate-papo sem aviso. */
const HEALTH = /\b(?:remedio|tomar|dose|comprimido|febre|dor(?:es)?|sintoma\w*|doente|doenca|gravid\w*|sangr\w*|alergi\w*|infecc\w*|pressao|diabet\w*|dengue|covid|suic\w*|morrer|me matar|me cort\w*)\b/;
/** Pede a opinião dele sobre o que se está falando. */
const ADVICE = /\b(?:(?:voce|vc|tu) (?:me )?(?:indica|recomenda|sugere|acha|faria|escolheria|prefere)|me (?:indica|recomenda|sugere|ajuda)|(?:eu )?(?:compro|escolho|faco|comeco) primeiro|gostou)\b/;
/** Palavras que não dizem de que se fala: "quanto custa por mês?" só tem sentido com o que veio antes. */
const EMPTY = new Set('ou meno custa custam custo gasto gasta gastar preco valor mes ano dia dias semana hora horas minuto minutos vez vezes demora leva dura tempo precisa preciso fica serve funciona faz fazer posso pode mais menos melhor pior primeiro depois antes media total mesmo certo tamanho cor tipo jeito lugar comeco comecar inteiro'.split(' '));
/** Estimativa, e não o preço de hoje. */
export const roughly = (text: string): boolean => /\b(?:mais ou menos|em media|por (?:mes|ano|semana|dia)|aproximadamente|cerca de|uma nocao|uma ideia)\b/.test(normalize(text));
/** A pergunta não traz assunto próprio: vale o da conversa. */
export function leansOnTalk(text: string): boolean { const f = fold(text); if (/\b(?:hoje|agora|ontem|amanha)\b/.test(f)) return false; const t = tokens(text); return t.length > 0 && t.length <= 6 && t.every((w) => EMPTY.has(w) || /^(?:\d+|quant\w+|qual|quais|como|onde|quando|que)$/.test(w)); }
/**
 * Conversa que parecia pergunta de enciclopédia. Devolve o que a frase é de verdade, ou null para seguir como estava.
 * Só é chamada quando o caminho seria procurar uma fonte: comando, conta e memória já foram reconhecidos.
 */
export function inTalk(text: string, talking: boolean): Intent | null {
  const f = fold(text).replace(/[!.…]+\s*$/, '').trim(), open = OPENING.exec(f)?.[0] ?? '', rest = f.slice(open.length).trim(), plain = rest.replace(/[?!.,;]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\p{Extended_Pictographic}/u.test(text) && !/[\p{L}\p{N}]/u.test(text)) return { type: 'creative' };   // só um emoji não é pergunta
  if (talking && RESTYLE.test(plain)) return { type: 'creative' };
  if (open && rest) { const said = detectIntent(text.slice(open.length).trim(), talking); if (['creative', 'translate', 'code'].includes(said.type)) return said; }
  if (HEALTH.test(f)) return null;
  if (talking && ADVICE.test(plain) && !/\b(?:hoje|agora|ontem|amanha)\b/.test(plain)) return { type: 'creative' };
  return !/\?/.test(text) && SELF.test(plain) && !FACT.test(plain) && tokens(plain).length > 0 ? { type: 'creative' } : null;
}
