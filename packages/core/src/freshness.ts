import { normalize } from './text.ts';
export type Volatility = 'realtime' | 'volatile' | 'stable';
const REALTIME = /\b(?:agora|neste momento|hoje|ontem|amanha|cotacao|bolsa de valores|previsao (?:do tempo|para|da semana)|vai chover|vai fazer (?:sol|frio|calor)|temperatura (?:em|de|atual)|placar|quem ganhou o jogo|transito|noticias?|ultimas)\b/;
const VOLATILE = /\b(?:atual(?:mente)?|president[ea]|ministr[oa]|governador|prefeit[oa]|papa|ceo|dono|precos?|custa|salario|taxa|selic|inflacao|juros|ranking|campeao|recorde|mais (?:rico|recente|novo|popular)|ultim[oa]|versao|populacao|habitantes?|lei|prazo|calendario)\b/;
export function volatility(question: string): Volatility { const n = normalize(question); return REALTIME.test(n) ? 'realtime' : VOLATILE.test(n) ? 'volatile' : 'stable'; }
const DAY = 86_400;
export const ttlSeconds = (v: Volatility): number => (v === 'realtime' ? 0 : v === 'volatile' ? 7 * DAY : 180 * DAY);
