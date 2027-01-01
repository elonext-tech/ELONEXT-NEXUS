import { normalize, fold } from './text.ts';
const REPLIES: Array<[RegExp, string]> = [
  [/^(?:(?:oi|ola|opa|e ai|eai|salve|hey|hello|hi)\b ?)?(?:tudo (?:bem|bom|certo)|como (?:voce )?(?:vai|esta)|beleza)(?: com voce)?$/, 'Tudo certo por aqui. E com você?'],
  [/^(?:oi|ola|opa|e ai|eai|salve|hey|hello|hi)(?: elonext)?$/, 'Oi! O que você precisa?'],
  [/^bom dia$/, 'Bom dia!'], [/^boa tarde$/, 'Boa tarde!'], [/^boa noite$/, 'Boa noite!'],
  [/^(?:muito )?(?:obrigad[oa]|valeu|agradeco)(?: elonext)?$/, 'De nada!'], [/^(?:tchau|ate logo|ate mais|falou)$/, 'Até logo!'],
  // Agradecer e se despedir juntos: "beleza, obrigado, até mais". Não gasta modelo.
  [/^(?=.*\b(?:ate (?:logo|mais|amanha|ja|depois)|tchau|falou)\b)(?:(?:beleza|blz|ok|certo|ta bom|show|legal|entao|muito|obrigad[oa]|brigad[oa]|valeu|elonext|tchau|falou|ate (?:logo|mais|amanha|ja|depois))\b ?){2,}$/, 'De nada! Até mais.'],
  [/^(?:(?:beleza|blz|ok|certo|ta bom|show|legal|entao|muito|obrigad[oa]|brigad[oa]|valeu|elonext)\b ?){2,}$/, 'De nada!'],
  [/^(?:quem e voce|o que e voce|qual (?:e )?o? ?seu nome)$/, 'Sou o ELONEXT, seu assistente. Tiro dúvidas, pesquiso, faço contas e guardo o que você pedir. Quando não souber, eu falo.'],
  // O que ele diz que faz é o que existe: pesquisa em `sources.ts`, comandos em `intent.ts`, memória e arquivos. Um modelo, perguntado, nega ou inventa.
  [/^(?:(?:e )?(?:voce|vc|tu) )?(?:pode|consegue|sabe|tem (?:acesso|como)) (?:a |ao |de |para |pra )?(?:(?:pesquisar|buscar|procurar|usar|acessar)(?: (?:alguma coisa|algo|coisas))? )?(?:no |o )?google(?: (?:para|pra) mim)?$/, 'O Google, não. Mas pesquiso em fontes abertas, como Wikipédia, IBGE, Banco Mundial e Agência Brasil, e mostro de onde veio. O que você quer saber?'],
  [/^(?:(?:e )?(?:voce|vc|tu) )?(?:pode|consegue|sabe|faz|e capaz de|tem (?:acesso|como|permissao|ferramentas?|capacidade)) ?(?:a |de |para |pra )?(?:fazer )?(?:pesquisar?|pesquisas|buscas?|buscar|procurar|(?:acessar )?(?:a )?internet)(?: (?:alguma coisa|algo|coisas|uma coisa|informac(?:ao|oes)|na internet|na web|na net|para mim|pra mim))*$/, 'Consigo, sim. Pesquiso em fontes abertas, como Wikipédia, IBGE, Banco Mundial e Agência Brasil, e mostro de onde veio. O que você quer saber?'],
  [/^(?:(?:e )?o que (?:e que )?(?:voce|vc|tu) (?:faz|sabe fazer|consegue fazer|pode fazer)|(?:quais|que|qual) (?:sao |e )?(?:as |os |a )?(?:suas?|tuas?|seus) (?:ferramentas?|funcoes|funcao|habilidades|capacidades|recursos)|(?:quais|que) (?:ferramentas|funcoes|recursos) (?:voce|vc|tu) tem|ajuda|help)$/, 'Pesquiso e mostro as fontes, faço contas, digo a hora e a data, traduzo, escrevo textos, leio arquivos que você enviar e guardo notas, tarefas e lembretes com hora. No aplicativo do celular e do computador, também abro programas e controlo som e música.'],
];
export function smallTalk(text: string): string | null {
  const raw = fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), n = normalize(text);
  for (const [re, answer] of REPLIES) if (re.test(raw) || re.test(n)) return answer;
  // Quem diz o próprio nome está falando de si, não do assistente.
  const name = text.trim().match(/^(?:o? ?meu nome (?:é|e|eh)|(?:eu )?me chamo|pode me chamar de) ((?:\p{L}+[ .'’-]?){1,3})[.!]*$/iu)?.[1]?.trim();
  if (name) return `Prazer, ${name}! Se quiser que eu lembre, diga: guarde que meu nome é ${name}.`;
  const rest = text.replace(/^\s*(?:oi|ol[aá]|opa|ei)[\s,!.]+(?=\p{L})/iu, '');   // "oi, bom dia!": dois cumprimentos são um só
  return rest === text ? null : smallTalk(rest);
}
