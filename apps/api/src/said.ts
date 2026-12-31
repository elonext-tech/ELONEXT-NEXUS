/**
 * O jeito de falar vira o pedido que as ferramentas já entendem: "qnto ta o tempo em floripa" é "clima em Florianópolis". São regras fixas, sem modelo.
 * Só muda a frase quando tem certeza do pedido; na dúvida devolve null e a pergunta segue como a pessoa escreveu.
 */
import { normalize, topicOfSearch } from '@nexus/core';
import { UF } from './offices.ts';
import { place, placeNear } from './weather.ts';

/** Palavras de conversa que não mudam o pedido. "ai" só no fim: no meio pode ser "inteligência artificial" em inglês. */
const CHAT = '(?:mano|mana|cara|brother|bro|parca|parceiro|velho|vei|meu|slk|slc|tlgd|ta ligado|po|pow|poxa|tipo|entao|ae|ai|viu|ne|k{2,}|(?:ha|he|rs)+|rapidao|rapidinho|por favor|titan)';
const START = new RegExp(`^(?:${CHAT} |e |sera que |(?:me )?(?:diz|diga|fala|fale|conta|ve|veja|mostra|manda) (?:ai |para mim )?(?=(?:o|a|as|os|como|qual|quem|se|que|quanto) )|se (?=(?:vai|esta|faz) ))+`), END = new RegExp(`(?: ${CHAT}| para mim)+$`);
const bare = (q: string): string => { let n = normalize(topicOfSearch(q)); for (let i = 0; i < 3; i++) n = n.replace(START, '').replace(END, '').trim(); return n.replace(/\besta (?:tendo|dando)\b/g, 'esta'); };

const NICK: Record<string, string> = {
  floripa: 'Florianópolis', sampa: 'São Paulo', sp: 'São Paulo', rj: 'Rio de Janeiro', rio: 'Rio de Janeiro', bh: 'Belo Horizonte', beaga: 'Belo Horizonte', poa: 'Porto Alegre', bc: 'Balneário Camboriú', balneario: 'Balneário Camboriú',
  df: 'Brasília', bsb: 'Brasília', cwb: 'Curitiba', ssa: 'Salvador', sjc: 'São José dos Campos', foz: 'Foz do Iguaçu', jampa: 'João Pessoa', sanca: 'São Carlos', jgs: 'Jaraguá do Sul',
};
const HERE = /^(?:(?:la |ai |aqui )?fora|(?:por )?aqui|(?:por )?ai|na (?:rua|minha cidade)|hoje em dia)$/, STATES = new Map(Object.entries(UF).flatMap(([k, v]) => [[k, v], [normalize(v), v]]));
/** O nome da cidade; vazio, quando a pessoa não disse ou disse só o estado (e a central pergunta qual é); null, quando não é lugar. */
function city(said: string, near: boolean): string | null {
  const s = said.trim(); if (!s || HERE.test(s)) return ''; if (Object.hasOwn(NICK, s)) return NICK[s]!;
  const p = place(s); if (p) return / [a-z]{2}$/.test(s) && UF[s.slice(-2)] ? `${p.name} ${p.uf}` : p.name;
  if (STATES.has(s) || s === 'brasil') return ''; return (near && placeNear(s)?.name) || null;
}
const DAY = '(?: (?:para |de )?(hoje|agora|amanha|de manha|a tarde|a noite|a tardinha|de madrugada))?', WHERE = `${DAY}(?: (em|no|na|de|do|da|para|aqui em))?(?: (.{2,40}?))??${DAY}`;
const SKY = new RegExp(`^(?:(?:como|quanto|qual|quais|que)(?: (?:que|e))?(?: (?:esta|vai estar|vai ficar|fica|vai ser|anda))? )?(?:(?:o|a|os|as) )?(previsao do tempo|previsao|tempo|clima|temperatura|graus)(?: (?:esta|vai estar|vai ficar|vai ser))?${WHERE}$`);
const FEEL = new RegExp(`^(?:esta|vai|faz|fez|tem|vai (?:estar|fazer|ter|dar|cair)|esta fazendo|da) ?(?:muito |mais |um |uma |bastante )?(?:frio|friozinho|calor|calorzao|quente|sol|chuva|chovendo|chover|chove|nublado|abafado|ventando|vento|esquentar|esfriar|temporal|garoando)(?: (?:muito|mesmo))?${WHERE}$`);
function weather(n: string): string | null {
  const feel = n.match(FEEL), m = feel ?? n.match(SKY); if (!m) return null; const [d1, prep, where, d2] = m.slice(feel ? 1 : 2), day = d1 ?? d2, c = city(where ?? '', prep === 'em'); if (c === null || prep && !where) return null;
  // "Tempo" e "graus" sozinhos são de muita coisa: só com lugar, dia ou a pergunta inteira.
  if (!feel && /^(?:tempo|graus|previsao|temperatura)$/.test(m[1]!) && !c && !day && !HERE.test(where ?? '') && !/^(?:como|quanto) (?:que )?esta /.test(n)) return null;
  return `clima${day === 'amanha' ? ' amanhã' : ''}${c ? ' em ' + c : ''}`;
}

const LAND = /^(?:br|brasil|pais|nosso pais)$/;
function office(n: string): string | null {
  if (/^(?:(?:quem|qual) (?:e|esta|esta de|esta como|esta sendo) )?(?:o )?(?:atual )?president[ea](?: atual)?(?: (?:do|no) br)?(?: (?:hoje|agora|atualmente|atual))*$/.test(n)) return 'quem é o presidente do Brasil';
  const as = n.match(/^quem (?:que )?(?:esta (?:de|como|sendo|na cadeira de)|virou|e agora) (?:o |a )?(president[ea]|governadora?|prefeit[oa]|primeir[oa] ministr[oa]) (d[aeo]s? .{2,40}?)(?: (?:hoje|agora|atualmente))*$/); if (as) return `quem é o ${as[1]} ${as[2]!.replace(/^d[aeo]s? br$/, 'do Brasil')}`;
  const br = n.match(/^((?:quem|qual) .*president[ea]) (?:do|no) br(?: (?:hoje|agora))?$/); if (br) return 'quem é o presidente do Brasil';
  const rule = n.match(/^quem (?:que |e que )?(?:esta )?(manda|governa|comanda|preside|administra|mandando|governando|comandando)(?: (?:hoje|agora))? (?:em |n[ao]s? |[oa]s? )?(.{2,40}?)(?: (?:hoje|agora|atualmente|hoje em dia))*$/); if (!rule) return null;
  const at = rule[2]!.replace(/^(?:estado|cidade|municipio|prefeitura) d[aeo] /, ''); if (LAND.test(at)) return 'quem é o presidente do Brasil';
  if (/^(?:estados unidos|usa|franca|argentina|portugal|china|russia|mexico|chile|colombia|uruguai|paraguai|venezuela|ucrania|turquia)$/.test(at)) return `quem é o presidente de ${at}`;
  const state = STATES.get(at); if (state) return `quem é o governador de ${state}`; const town = place(at); return town ? `quem é o prefeito de ${town.name}` : null;
}

function news(n: string): string | null {
  const m = n.match(/^(?:o )?que (?:que )?(?:esta |anda |ta )?(?:rolando|acontecendo|pegando|rolou|aconteceu|tem de novo|tem de novidade|ha de novo)(?: de (?:bom|novo|importante))?((?: (?:hoje|agora|no mundo|no brasil|pelo mundo|por ai|no pais))*)$/)
    ?? n.match(/^(?:me )?(?:atualiza|atualize|informa|deixa por dentro|poe a par|bota a par|resume|da|passa|conta|fala)(?: (?:me|ai))? (?:d?as |sobre as |com as )?(?:ultimas )?(?:noticias?|novidades|novas|manchetes)((?: (?:do dia|de hoje|hoje|agora|do mundo|do brasil))*)$/)
    ?? n.match(/^(?:quais |tem |alguma |as )*(?:novidades?|ultimas)((?: (?:do dia|de hoje|hoje|agora|do mundo|do brasil))*)$/);
  return m ? `notícias de hoje${/mundo/.test(m[1] ?? '') ? ' sobre mundo' : ''}` : null;
}

const GEMINI = /^(?=.*\bgemini\b)(?=.*\b(?:on|off|online|offline|ativ[oa]|ligad[oa]|desligad[oa]|funciona(?:ndo)?|conectad[oa]|respondendo|responde|pegando|rodando|usando|usa|caiu|voltou|vivo|testar?|status|ok)\b)(?!.*\b(?:como|por que|quem|o que e|quanto|quando|melhor|criou|baixar|instalar|api|diferenca)\b)/;
const TALK: Array<[RegExp, string]> = [
  [/^(?:eae+|eai|e ai|iae|fala (?:tu|ai|comigo|meu)|coe|qual (?:e )?a boa|salve)$/, 'oi'], [/^(?:tmj|estamos juntos|e nois|fechou|demorou|show|massa|top|valeu demais|brigadao|brigado)$/, 'valeu'],
  [/^(?:(?:estou |tudo )?(?:de boa|suave|tranquilo|na paz)(?: e (?:tu|voce))?|suave na nave|como (?:voce |tu )?(?:anda|esta(?: indo)?))$/, 'tudo bem?'],
  [/^(?:me (?:motiva|motive|anima|anime|inspira|da (?:uma )?(?:motivacao|forca|moral|animo)))$/, 'escreve uma frase curta de motivação para mim'],
];
/** O pedido em palavras que a central conhece, ou null. */
export function meant(question: string): string | null {
  if (question.length > 160 || /\n/.test(question)) return null; const n = bare(question); if (!n) return null;
  if (GEMINI.test(n) && n.split(' ').length <= 8) return 'testar gemini';
  return TALK.find(([re]) => re.test(n))?.[1] ?? weather(n) ?? office(n) ?? news(n);
}
/** A agenda está no celular, não na central. No Android, a frase que o próprio aplicativo entende resolve na hora. */
export const ownAgenda = (question: string): boolean => /^(?:o )?que (?:que )?(?:eu )?(?:tenho|vou fazer|tem)(?: (?:para|de))?(?: fazer)? (?:hoje|amanha|essa semana)$/.test(bare(question));
