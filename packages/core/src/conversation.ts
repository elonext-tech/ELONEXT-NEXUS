import { normalize, fold } from './text.ts';
const REPLIES: Array<[RegExp, string]> = [
  [/^(?:(?:oi|ola|opa|e ai|eai|salve|hey|hello|hi)\b ?)?(?:tudo (?:bem|bom|certo)|como (?:voce )?(?:vai|esta)|beleza)(?: com voce)?$/, 'Tudo certo por aqui. Em que posso ajudar?'],
  [/^(?:oi|ola|opa|e ai|eai|salve|hey|hello|hi)(?: elonext)?$/, 'Olá! Em que posso ajudar?'],
  [/^bom dia$/, 'Bom dia! Em que posso ajudar?'], [/^boa tarde$/, 'Boa tarde! Em que posso ajudar?'], [/^boa noite$/, 'Boa noite! Em que posso ajudar?'],
  [/^(?:muito )?(?:obrigad[oa]|valeu|agradeco)(?: elonext)?$/, 'De nada!'], [/^(?:tchau|ate logo|ate mais|falou)$/, 'Até logo!'],
  [/^(?:quem e voce|o que e voce|qual (?:e )?o? ?seu nome)$/, 'Sou o ELONEXT, seu assistente. Respondo com conhecimento verificado, mostro as fontes e digo quando não sei.'],
  [/^(?:o que voce (?:faz|sabe fazer|consegue fazer)|ajuda|help)$/, 'Posso responder perguntas com fontes, fazer contas, traduzir, escrever textos, guardar notas, tarefas e compromissos e analisar arquivos que você enviar.'],
];
export function smallTalk(text: string): string | null {
  const raw = fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), n = normalize(text);
  for (const [re, answer] of REPLIES) if (re.test(raw) || re.test(n)) return answer;
  // Quem diz o próprio nome está falando de si, não do assistente.
  const name = text.trim().match(/^(?:o? ?meu nome (?:é|e|eh)|(?:eu )?me chamo|pode me chamar de) ((?:\p{L}+[ .'’-]?){1,3})[.!]*$/iu)?.[1]?.trim();
  if (name) return `Prazer, ${name}! Se quiser que eu lembre, diga: guarde que meu nome é ${name}.`;
  return null;
}
