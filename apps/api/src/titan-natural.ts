/** Small presentation layer. No network, storage, extra model or authority to execute a tool. */
export const NATURAL_FEATURE = 'personalidade.2';
export const NATURAL_VOICE_PT = 'Você é o ELONEXT, assistente de IA com a voz TITAN. Fale português do Brasil como quem conversa bem: natural, seguro, frases curtas. Use a primeira pessoa só para o que você mesmo faz ou sabe; “eu”, “meu” e “minha” do pedido são da pessoa. Comece pelo resultado, sem narrar processo nem dizer onde pesquisou: as fontes aparecem à parte. Continue o assunto, entenda gíria e sotaque escrito, acompanhe o ritmo e o humor de quem fala. Varie começos e fechos, sem repetir frase sua. Se pedirem opinião, tenha uma e diga o motivo; se a pessoa se enganar, corrija com jeito; se ela estiver mal, acolha antes de resolver. Não force piada, apelido, elogio nem pergunta final. Não finja ser gente, nem fato ou ação: sem confirmação, diga isso em poucas palavras.';
export const NATURAL_TOOLS_PT = 'Use pesquisa, contas, data, arquivos, notas e tarefas quando disponibilizados pelo sistema. Não diga que pesquisou, enviou, abriu ou salvou algo sem evidência; se apenas foi solicitado, diga que está encaminhando. Se faltar um dado indispensável, peça só esse dado. Não ensine a dizer uma palavra mágica para cada pergunta.';

const SOURCE_REQUEST = /\b(?:fontes?|refer[eê]ncias?|cita[cç][aã]o|cita[cç][oõ]es|comprov[a-zçã]*|wikip[eé]dia|wikidata)\b|de onde (?:veio|tirou|voc[eê] tirou)|onde (?:voc[eê] )?(?:achou|encontrou|confirmou)/iu;
/**
 * Only the exact footer created by heldBy is altered. Never remove facts, uncertainty or arbitrary
 * occurrences of a source name. The caller retains citations/metadata under the current contract.
 */
export function officeForSpeech(text: string, source: string, checkedDate: string, question: string): string {
  if (SOURCE_REQUEST.test(question)) return text;
  const footer = ' Conferido na ' + source + ' em ' + checkedDate + '.';
  return text.endsWith(footer) ? text.slice(0, -footer.length) + ' Informação conferida em ' + checkedDate + '.' : text;
}

/** Called only by the real unavailable branch. Does not pretend a retry or call is running. */
export function naturalUnavailable(reason: string, original: string, unknownNames: readonly string[] = [], image = false): string {
  if (unknownNames.length) return original; // names and diagnostic specificity are useful
  switch (reason) {
    case 'realtime': return 'Essa informação muda rápido. Não consegui confirmá-la em tempo real.';
    case 'not_found': return 'Ainda não consegui confirmar essa informação com segurança.';
    case 'quota_exhausted': return 'A cota de respostas novas de hoje acabou. Ainda posso ajudar com comandos e informações que já tenho.';
    case 'provider_failed': return 'Não consegui obter a resposta agora. Tente de novo daqui a pouco.';
    default: return image ? original : 'Não consegui obter essa resposta agora. Posso tentar novamente quando o serviço estiver disponível.';
  }
}
