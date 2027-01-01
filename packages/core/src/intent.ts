import { readWhen } from './when.ts';
import { calculate } from './math.ts';
import { solve } from './logic.ts';
import { smallTalk } from './conversation.ts';
import { fact } from './memory.ts';
import { fold, normalize, tokens } from './text.ts';
export type IntentType = 'command' | 'math' | 'logic' | 'chat' | 'personal' | 'creative' | 'translate' | 'code' | 'clarify' | 'knowledge';
/** Lista fechada: o servidor só devolve estes nomes e o cliente decide se pode executar. Nunca há comando livre. */
export const COMMANDS = ['open_app', 'open_site', 'set_alarm', 'set_timer', 'media', 'flashlight', 'volume', 'show_time', 'create_note', 'create_task', 'create_event', 'search_files', 'send_message', 'call', 'forget', 'operation'] as const;
export type CommandName = (typeof COMMANDS)[number];
export interface Command { name: CommandName; args: Record<string, string | number | boolean>; confirm: boolean }
export interface Intent { type: IntentType; command?: Command; value?: number; /** Pergunta a fazer quando o pedido está incompleto. */ ask?: string; /** Resposta exata, já pronta. */ text?: string }

const cmd = (name: CommandName, args: Command['args'] = {}, confirm = false): Intent => ({ type: 'command', command: { name, args, confirm } });
const note = (text: string): Intent => { const f = fact(text); return cmd('create_note', { text, ...(f ? { about: f.about } : {}) }); };
/** Apelidos que no Brasil só têm um sentido depois de "abre". Sozinho, "FF" continua ambíguo e recebe uma pergunta. */
const APPS: Record<string, string> = { ff: 'free fire', zap: 'whatsapp', zapzap: 'whatsapp', whats: 'whatsapp', wpp: 'whatsapp', insta: 'instagram', face: 'facebook', yt: 'youtube' };
/** O nome do assistente e a cortesia não fazem parte do pedido. */
const CALLED = /^(?:(?:ei|ok|oi),? )?(?:(?:it|elonext)\b[,:]? ?|por favor,? )+/i, called = (s: string): string => s.replace(CALLED, '').trim();
/** Alguém ou algo que a frase sozinha não diz qual é: agir seria adivinhar. */
const WHO = /^(?:el[ae]s?|ess[ae]|est[ae]|aquel[ae]|voce)(?: (?:pessoa|contato|numero|cara))?$/;
const QUESTION = /^(?:o que|que|qual|quais|quem|quando|onde|como|por que|quant)\b/;

/** A hora e a data de agora, do jeito que se fala. Quem responde é o relógio do aparelho, no fuso dele; "que horas abre o banco" é outra pergunta. */
const CLOCK = /^(?:(?:e|entao|oi|ola) )?(?:(?:(?:voce|vc|tu) )?(?:pode|poderia|consegue|sabe|saberia) )?(?:(?:me|mim) )?(?:(?:dizer|falar|informar|diz|diga|fala|fale|ve|ver|olha) )?(?:que horas?(?: que)?(?: (?:sao|e|eh|ta|esta|tem))?|quantas horas(?: sao)?|(?:qual|quais) (?:(?:e|eh|sao) )?(?:(?:a|o|as) )?(?:horas?|horario|data)(?: (?:de hoje|atual|certa))?|as horas|a (?:hora|data)(?: (?:de hoje|atual|certa))?|(?:hoje (?:e|eh) )?(?:que dia|dia quanto)(?: (?:da semana|do mes))?(?: (?:e|eh|estamos))?|que data (?:e|eh)|(?:em )?que (?:ano|mes|dia) (?:(?:nos |a gente )?(?:estamos|esta|ta)|e|eh))(?: (?:e|eh|hoje|agora|ai|aqui|mesmo|por favor|neste momento|nesse momento))*$/;
/** Pedaços que sozinhos falam de outra coisa: "que dia?" depois de combinar um encontro. */
const BARE = /^(?:(?:e|entao) )?(?:que (?:horas?|dia)|as horas|a (?:hora|data))$/;
/**
 * "Pesquisa onde fica o Brasil" pergunta onde fica o Brasil: a ordem de pesquisar não faz parte do assunto. "Pesquisa" e "busca" também são coisas
 * ("pesquisa de mercado"), então só saem quando o que vem depois é mesmo a pergunta.
 */
const LOOK = /^(?:(?:elonext|it|por favor|voc[eê]|vc),? )*(?:(?:pode|consegue) )?(?:(?:me )?(?:pesquise|pesquisar|procure|procurar?|busque|buscar)(?: (?:(?:para|pra) mim|na internet|na web|na net))*(?: (?:sobre|por))?|(?:pesquisa|busca)(?: (?:(?:para|pra) mim|na internet|na web|na net))*(?:(?: (?:sobre|por))|(?= (?:o que|que|qual|quais|quem|quando|onde|como|por que|quant[oa]s?|[oa]s?) )))[:,]? (?=\S)/iu;
/** "Fala um pouco sobre X", "explique X pra mim": o pedido é X. O que aponta para a conversa ("explica melhor", "fala sobre isso") fica como foi dito. */
const TALKS = /(?:(?:(?:pra|para) )?mim|n[oó]s|voc[eê]s?|si|ele|ela|eles|elas|iss[oa]|ist[oa]|ess[ea]s?|est[ea]s?|aquil[oa]|aquel[ea]s?|melhor|mais|menos|de novo|outra vez|direito|tudo|com|em|passo)(?!\p{L})/u.source;
const FRAME = new RegExp(`^(?:(?:me )?(?:fal[ae]|dig[ao]|diz|cont[ae]|expli(?:ca|que)|ensin[ae])(?: (?:me|(?:pra|para) mim))?|(?:eu )?(?:quero|queria|gostaria de) (?:saber|aprender))(?: (?:um (?:pouco|pouquinho)|mais|tudo|algo|alguma coisa))*(?: um pouco)? sobre (?!(?:[oa]s? )?${TALKS})(?=\\S)|^(?:me )?(?:expli(?:ca|que)|defin[ae])(?: (?:pra|para) mim)? (?!${TALKS})(?=\\S)`, 'iu');
export const topicOfSearch = (q: string): string => { const said = q.trim().replace(LOOK, ''), bare = said.replace(FRAME, ''); return bare === said ? said : bare.replace(/ (?:pra|para) mim(?=[?.! ]*$)/i, ''); };

/** "Pesquisa X no Google" abre o Google com X, no navegador de quem pediu. A central não lê o Google. */
const VERB = '(?:pesquis[ae]r?|busc[ae]r?|busque|procur[ae]r?)', GOOGLE = new RegExp(`^(?:(?:abr[ea]|abrir) (?:o )?google e ${VERB} (?:por |sobre )?(.{2,200})|${VERB} no google (?:por |sobre )?(.{2,200})|${VERB} (?:por |sobre )?(.{2,200}?) no google)$`, 'i');

function command(raw: string): Intent | null {
  if (raw.length > 700) return null;   // o maior comando tem 500 caracteres de texto
  const f = fold(raw).replace(/[?!]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[ .]+$/, ''), n = called(f);
  let m: RegExpMatchArray | null;
  if (CLOCK.test(n.replace(/,/g, '')) && !BARE.test(n)) return cmd('show_time');
  if ((m = called(raw.trim()).replace(/[?!.]+$/, '').match(GOOGLE))) return cmd('open_site', { url: 'https://www.google.com/search?q=' + encodeURIComponent((m[1] ?? m[2] ?? m[3])!.trim()) });
  if (/^(?:o )?que (?:e que )?(?:voce|vc|tu) (?:(?:esta|ta|tava|estava) fazendo|fazia)(?: agora| ai)?$/.test(n)) return cmd('operation', { action: 'status' });
  if (QUESTION.test(n)) return null;
  if (/^(?:cancela|cancele|cancelar)(?: (?:isso|tudo|a operacao|essa operacao|a tarefa))?$/.test(n)) return cmd('operation', { action: 'cancel' });
  if (/^(?:tent[ae]r?|faz|faca) (?:de novo|novamente|outra vez)$/.test(n)) return cmd('operation', { action: 'retry' });
  if (/^continu(?:a|e|ar) (?:trabalhando|a operacao|o que (?:voce|vc) (?:estava|tava) fazendo|de onde parou)$/.test(n)) return cmd('operation', { action: 'resume' });
  if ((m = n.match(/^(?:abr[aei]r?|acess[ae]r?|entr[ae]r?) (?:n?o site (?:d[aeo] )?)?((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|gov|edu|br|io|dev|app|tech|tv)(?:\.br)?(?:\/\S*)?)$/))) return cmd('open_site', { url: m[1]!.startsWith('http') ? m[1]! : 'https://' + m[1] });
  if ((m = n.match(/^(?:abre|abra|abrir|inicia|inicie|abrir o aplicativo|abre o aplicativo) (?:o |a |meu |minha )?(?:app |aplicativo )?([a-z0-9+ ]{2,30})$/))) { const app = m[1]!.trim(); if (!/^(?:aquele|esse|este|aplicativo|app)\b/.test(app)) return cmd('open_app', { app: APPS[app] ?? app }); }
  if ((m = n.match(/\b(?:alarme|despertador|me acord[ae])\b.*?\b(\d{1,2})(?:[:h](\d{2})?)?\b/)) && Number(m[1]) < 24 && Number(m[2] ?? 0) < 60) return cmd('set_alarm', { time: `${m[1]!.padStart(2, '0')}:${m[2] ?? '00'}` });
  if ((m = n.match(/\b(?:timer|temporizador|cronometro)\b.*?(\d+) ?(segundo|minuto|hora|min|seg|h)/))) return cmd('set_timer', { seconds: Number(m[1]) * (m[2]!.startsWith('s') ? 1 : m[2]!.startsWith('m') ? 60 : 3600) });
  if (/^(?:coloca|coloque|bota|toca|toque|poe) (?:uma |alguma |a |um )?(?:musica|som)$/.test(n)) return cmd('media', { action: 'play' });
  if ((m = n.match(/^(pausa|pause|pausar|para|parar|toca|tocar|toque|continua|continuar|proxima|pula|pular|anterior|volta)\b(?: (?:de tocar )?(?:a |o |essa |esta )?(?:musica|faixa|som|video|podcast))?$/)) && (n.includes(' ') || /^(?:paus|pul|toc)/.test(n))) {
    const a = m[1]!; return cmd('media', { action: /^pa/.test(a) ? 'pause' : /^(?:to|co)/.test(a) ? 'play' : /^(?:pr|pu)/.test(a) ? 'next' : 'previous' });
  }
  if ((m = n.match(/^(liga|ligar|ligue|acende|acenda|desliga|desligar|desligue|apaga|apague) a lanterna$/))) return cmd('flashlight', { on: /^(?:lig|ac)/.test(m[1]!) });
  if ((m = n.match(/^(aumenta|aumente|abaixa|abaixe|diminui|diminua|coloca|coloque) o volume(?: (?:em|para|no) (\d{1,3}))?/))) return cmd('volume', m[2] ? { level: Math.min(100, Number(m[2])) } : { step: m[1]!.startsWith('au') ? 10 : -10 });
  const text = called(raw.trim()).replace(/[.!]+$/, '');
  if ((m = text.match(/^(?:anota|anote|anotar|cria uma nota|crie uma nota|nova nota)(?:\s*:|\s+que|\s+a[ií])?\s+(.{2,500})$/i))) return note(m[1]!);
  if ((m = text.match(/^(?:(?:por favor,? |quero que (?:você |vc |voce )?)?(?:guard[ae]|memoriz[ae]|anot[ae]|n[ãa]o (?:se )?esque[cç]a|lembr[ae](?:-se)?|(?:grav|salv)[ae]|registr[ae])(?: isso| a[ií]| na mem[óo]ria)?(?: de)?(?:\s*:\s*|\s+que\s+)|(?:guard[ae]|memoriz[ae])\s+)(.{2,500})$/i))) return note(m[1]!);
  if ((m = text.match(/^(?:apag|exclu|delet|remov|esque[cç])\S*\s+(?:(?:a|as|minha|minhas|essa) )?(?:nota|anota[cç][ãa]o|lembran[cç]a|mem[óo]ria|o que (?:eu )?(?:guardei|anotei|disse|falei|salvei))\s+(?:de que |que |sobre |de |do |da )?(.{2,200})$/i) ?? text.match(/^(?:apag|exclu|delet|remov|tir)\S*\s+(.{2,200}?) da (?:sua |minha )?mem[óo]ria$/i) ?? text.match(/^esque[cç]\S*\s+(?:de\s+)?(?:que\s+|sobre\s+)?(?!(?:isso|isto|tudo|nada|disso)\b)(.{2,200})$/i))) return cmd('forget', { query: m[1]! }, true);
  if ((m = text.match(/^(?:cancel|desmar[cq]|apag|exclu|delet|remov|tir)\S*\s+(?:(?:o|a|meu|minha|esse|essa) )?(?:lembrete|tarefa|compromisso|evento|alarme) (?:de que |que |de |do |da |das |dos |para )?(.{2,200})$/i))) return cmd('forget', { query: m[1]! }, true);
  // A hora no começo ("me lembra amanhã às 8 de pagar a luz") vai para o fim: o pedido é um só, e quem o executa lê a hora no próprio relógio.
  if ((m = text.match(/^(?:me (?:lembr|avis)[ae]r?|(?:cri[ae]|coloc[ae]|coloque|p[oõ]e|bot[ae]|adicion[ae]) um lembrete)\s+(.{4,400})$/i) ?? text.match(/^(.{3,80}?),? me (?:lembr|avis)[ae]r? (?=de |que |para |pra )(.{4,400})$/i))) { const w = readWhen(m[2] ? `${m[2]} ${m[1]}` : m[1]!); if (w?.text && !(m[2] && readWhen(m[1]!)?.text)) return cmd('create_task', { text: `${w.text} ${w.phrase}` }); }
  if ((m = text.match(/^(?:me lembr[ae]r? (?:de|que)|(?:cri[ae]|coloc[ae]|coloque) um lembrete (?:de|para|pra)|lembrete[: ]+|cria uma tarefa[: ]+|crie uma tarefa[: ]+|nova tarefa[: ]+|adiciona (?:à|a) (?:minha )?lista[: ]+)\s*(.{2,500})$/i))) return cmd('create_task', { text: m[1]! });
  if ((m = text.match(/^(?:marca|marque|agenda|agende|cria um evento|crie um evento)[: ]+(.{3,300})$/i))) return cmd('create_event', { text: m[1]! });
  if ((m = text.match(/^(?:procura|procure|busca|busque|acha|ache) (?:o |os |um |meus? )?(?:arquivos?|documentos?|pdfs?|planilhas?)\s+(?:de |do |da |sobre |chamado )?(.{2,100})$/i))) return cmd('search_files', { query: m[1]! });
  if ((m = text.match(/^(?:manda|mande|envia|envie|enviar|mandar) (?:uma )?mensagem (?:para|pra|pro) (?:o |a )?(.{1,60}?)(?: dizendo| falando|:)(?: que)?\s+(.{1,500})$/i)) && !WHO.test(fold(m[1]!))) return cmd('send_message', { to: m[1]!, text: m[2]! }, true);
  if ((m = text.match(/^(?:liga|ligue|ligar) (?:para|pra|pro) (?:o |a )?(.{1,60})$/i)) && !WHO.test(fold(m[1]!))) return cmd('call', { to: m[1]! }, true);
  return null;
}

const MAKE = /^(?:me )?(?:(cri[ae]r?|ger[ae]r?|mont[ae]r?|cadastr[ae]r?)(?: (?:um|uma|uns|umas|o|a|meu|minha))?|(?:faz|faca|fazer) (?:um|uma|uns|umas|a|meu|minha))(?: (.+))?$/;
const MISSING: Array<[RegExp, string]> = [
  [/^(?:anot\w+|guard[ae]r?|memoriz\w+|lembr[ae]|me lembr[ae]|lembrete)$/, 'O que você quer que eu guarde?'], [/^(?:abr[aei]r?|inici[ae]r?)$/, 'O que você quer abrir?'], [/^(?:procur\w+|busc\w+|busque|pesquis\w+)$/, 'O que você quer que eu procure?'],
  [/^(?:traduz\w*)$/, 'O que você quer traduzir, e para qual idioma?'], [/^(?:mand[ae]r?|envi[ae]r?)(?: uma)?(?: mensagem)?$/, 'Para quem é a mensagem, e o que ela deve dizer?'], [/^(?:escrev\w+|redij\w+)$/, 'O que você quer que eu escreva?'], [/^(?:calcul\w+)$/, 'Qual é a conta?'],
];
/** Pedido sobre o texto que já está na conversa ou veio junto. "Resuma a segunda guerra" é pergunta e fica de fora. */
const REWRITE = /^(?:(?:pode |voce pode )?(?:reformul|reescrev|parafrase)\w*|(?:resum|simplifi|encurt|melhor|corrij|corrig)\w*(?= (?:isso|isto|(?:a|essa|esta|sua) resposta|(?:o|esse|este) texto)\b)|(?:me )?explica\w*(?: isso)? (?:(?:de novo|melhor|mais simples|de (?:outro|um) jeito(?: mais simples)?|de outra forma)$)|(?:eu )?nao entendi(?: nada| direito)?$)/;
export const rewrites = (text: string): boolean => REWRITE.test(fold(text).replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim());
/** Pedido sem o que fazer: pergunta o que falta em vez de adivinhar. Com conversa em andamento, "faz um resumo" se refere a ela. */
export function clarify(text: string, talking = false): string | null {
  if (/^(?:o )?que (?:e|significa|quer dizer) ff$/.test(normalize(text).replace(/ (?:a|o) (?=ff$)/, ' '))) return '“FF” pode ser mais de uma coisa: Free Fire (jogo), Final Fantasy (jogo) ou “fast forward” (avançar um vídeo). Qual delas?';
  if (!talking && rewrites(text) && !/[:\n]/.test(text)) return 'Qual texto você quer que eu explique ou reescreva? Cole ele aqui.';
  if (/\?\s*$/.test(text) || QUESTION.test(fold(text).trim())) return null;
  const plain = called(text.slice(0, 300).trim()).replace(/[.!]+$/, ''), f = fold(plain), to = /^(?:manda|mande|envia|envie|enviar|mandar) (?:uma )?mensagem (?:para|pra|pro) (?:o |a )?(.{1,60})$/i.exec(plain)?.[1];
  if (/^(?:lig|mand|envi)\w* (?:uma )?(?:mensagem )?(?:para|pra|pro) /.test(f) && WHO.test(f.replace(/^.*? (?:para|pra|pro) (?:o |a )?/, '').replace(/ (?:dizendo|falando)\b.*$/, ''))) return 'Para quem?';
  if (to) return `O que a mensagem para ${to} deve dizer?`; if (/^(?:abr|inici)\w* (?:aquele|esse|este) (?:app|aplicativo|jogo)\b/.test(f)) return 'Qual aplicativo você quer abrir?';
  if (/^(?:me )?lembr[ae](?:-me)? (?:disso|disto|isso)$/.test(f)) return 'O que você quer que eu lembre, e quando?'; if (/^(?:cri[ae]|marc[ae]|agend[ae]|marque|agende)r? (?:um |o )?(?:compromisso|evento|reuniao)(?: (?:para )?(?:hoje|amanha|depois de amanha|(?:n[ao] )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira| feira)?))?$/.test(f)) return 'Qual é o compromisso, e a que horas?';
  const n = normalize(text), bare = MISSING.find(([re]) => re.test(n)); if (bare) return bare[1];
  const m = n.match(MAKE); if (!m) return null; const what = (m[2] ?? '').trim();
  if (!what) return 'O que você quer criar?'; if (tokens(what).length > 1) return null;
  if (/^contas?$/.test(what)) return 'O que você quer criar: um cadastro em algum serviço, uma conta de matemática ou um conto? Diga também para que é.';
  if (/^(?:nota|anotacao|lembrete)$/.test(what)) return 'O que você quer que eu guarde?'; if (what === 'tarefa') return 'Qual é a tarefa?'; if (/^(?:evento|compromisso)$/.test(what)) return 'Qual é o compromisso, e em que dia e hora?';
  if (/^(?:poema|historia|conto|musica|letra|carta|piada|frase|codigo|script|programa|funcao)s?$/.test(what) || talking) return null;
  return `Que tipo de ${text.trim().replace(/[.!]+$/, '').split(/\s+/).at(-1)!.toLowerCase()} você quer, e sobre o quê?`;
}

/** Cortesia em volta do pedido: "oi, você pode traduzir…", "preciso que você resuma…". Ela não muda o que foi pedido. */
const POLITE = /^\s*(?:(?:oi|ei|ol[aá]|opa|mano|cara|ent[aã]o|a[ií]|bom(?=\s*,)|por favor|pfv?|por gentileza|me ajuda|it|elonext|dante)\s*[,:!]?\s+|(?:(?:voc[eê]|vc|c[eê]|tu)\s+)?(?:pode(?:ria)?|consegue|d[aá]\s+(?:pra|para)|tem\s+como)\s+(?:me\s+)?(?=\p{L}+r(?!\p{L}))|(?:eu\s+)?(?:preciso|quero|queria|gostaria)\s+(?:de\s+)?que\s+(?:voc[eê]|vc|c[eê]|tu)\s+(?:me\s+)?|me\s+(?:fal[ae]|diz|diga)\s+(?=quanto))+/iu, THANKS = /[\s,]+(?:por favor|por gentileza|pfv?|valeu|vlw|obrigad[oa]|mano|cara)[\s.!?]*$/iu;
const bare = (text: string): string => text.replace(/[^\S\n]+/g, ' ').replace(POLITE, '').replace(THANKS, '').trim() || text;
const TONGUE = '(?:ingles|espanhol|frances|italiano|alemao|japones|chines|mandarim|coreano|russo|arabe|latim|portugues|hebraico|grego|holandes|turco|hindi|polones|ucraniano|sueco)';
/** O texto veio junto, depois de dois pontos ou entre aspas: é para trabalhar nele, diga ele o que disser. */
const WORK = /^(?:me )?(?:resum|corri[gj]|reescrev|reformul|parafrase|simplifi|encurt|melhor|revis)\w*(?:\s+\w+){0,6}\s*[:\n"“]\s*\S/, GIVEN = /^(?!o que |que |qual|quais|quem|quando|onde|como|quant|por que |explic|pesquis|procur|busc)[^:?]{2,60}\b(?:textos?|frases?|paragrafos?|redacao|e-?mail|mensagem|portugues|erros|ortografia|lista|topicos|tabela|(?:d|n)?isso|(?:d|n)?isto)\b[^:?]{0,20}:\s*\S/;
/** Idioma citado com sinal de tradução, em qualquer ordem: "passa pro espanhol", "a tradução de saudade em inglês", "bom dia em francês como é". */
const SAYS = new RegExp(`^(?:me )?(?:traduz|vert[ea]|translate)|^(?:qual (?:e )?)?(?:a )?traducao (?:de|da|do) .+ (?:em|para|pra|pro) (?:o )?${TONGUE}$|^(?:me )?(?:pass|coloc|coloq|poe|bot|vir|mud)\\w* .*\\b(?:para|pra|pro|para o|em) (?:o )?${TONGUE}\\b|^como (?:e que )?(?:se diz|se fala|se escreve|fica|eu falo|eu digo|falar|dizer) .+ em ${TONGUE}$|^.+ em ${TONGUE} (?:como (?:e|fica|se diz|se fala|que fala)|e como|fica como)$`);

export function detectIntent(said: string, talking = false): Intent {
  const text = bare(said), c = command(said) ?? (text === said ? null : command(text)); if (c) return c;
  const value = calculate(text); if (value !== null) return { type: 'math', value };
  const exact = solve(text); if (exact) return { type: 'logic', text: exact };
  if (smallTalk(said)) return { type: 'chat' };
  const ask = clarify(text, talking); if (ask) return { type: 'clarify', ask };
  const n = normalize(text);
  if (/^como se diz\b/.test(n) || SAYS.test(n)) return { type: 'translate' };
  if (rewrites(text) || WORK.test(fold(text)) || GIVEN.test(fold(text))) return { type: 'creative' };
  if (/\b(?:funcao|codigo|script|programa|classe|regex|consulta sql|algoritmo)\b/.test(n) && /\b(?:escrev|cri[ae]|fa[cz]|ger[ae]|corrig|implement)/.test(n)) return { type: 'code' };
  if (/^(?:me )?(?:escrev|cri[ae]|invent[ae]|fa[cz]a?|compon|ger[ae]|redi[jg]|bol[ae]|mont[ae]|elabor|prepar|suger|sugir)\w*\b.*\b(?:poema|historia|conto|textos?|musica|letra|carta|e ?mail|mensagem|convite|redacao|legendas?|roteiro|piada|frases?|bilhete|titulos?|resumo|discurso|resposta|cardapio|lista)\b/.test(n) || /^(?:eu )?(?:quero|queria|preciso de) (?:um|uma|uns|umas) (?:poema|historia|conto|textos?|carta|e ?mail|mensagem|convite|redacao|legendas?|roteiro|piada|frases?|bilhete|titulos?|discurso)\b/.test(n)) return { type: 'creative' };
  // Desabafo e ideia de presente não afirmam fato, então não há fonte a procurar. A frase inteira precisa caber aqui:
  // qualquer coisa a mais ("estou com dengue, posso tomar...") continua passando pela checagem.
  if (/^(?:(?:hoje|ultimamente) )?(?:eu )?(?:estou|to|ando|fiquei|me sinto) (?:(?:muito|meio|bem|tao|super|um pouco|bastante) )?(?:cansad[oa]|triste|feliz|animad[oa]|desanimad[oa]|ansios[oa]|nervos[oa]|estressad[oa]|entediad[oa]|sozinh[oa]|chatead[oa]|com sono|com tedio|com preguica)(?: (?:hoje|agora|ultimamente|demais))?$/.test(n)
    || /^(?:eu )?tive um dia (?:muito )?(?:bom|otimo|ruim|dificil|pesado|cansativo|longo)(?: hoje)?$/.test(n) || /^(?:vamos|quero|queria|preciso) (?:so )?(?:conversar|bater (?:um )?papo|desabafar)(?: (?:um pouco|com voce))?$/.test(n)
    || /^(?:me )?(?:da|de|sugere|sugira) (?:umas? |algumas? )?(?:ideias?|sugest(?:ao|oes)) (?:de|para|pra) (?:um |uma )?(?:presentes?|nomes?|festa|brincadeiras?|decoracao|surpresa|legendas?)(?: (?:de|do|da|para|pra|pro) (?:(?:o |a |um |uma )?(?:meu |minha )?(?:mae|pai|filh[oa]s?|irma|irmao|namorad[oa]|espos[oa]|marido|avo|amig[oa]s?|professora?|gat[oa]|cachorr[oa]|aniversario|casamento|natal|festa|sala|quarto|foto)))?$/.test(n)) return { type: 'creative' };
  const general = /\b(?:meus|minhas) (?:direitos|deveres|opcoes|chances|obrigacoes)\b/.test(n), asking = /^(?:o que|que|qual|quais|quem|quando|onde|como|quant\w+|(?:voce )?(?:se )?lembra)\b/.test(n);
  if (asking && !general && /\b(?:meu|minha|meus|minhas)\b/.test(n) || /^(?:que|qual) .{2,60} eu (?:tenho|guardei|anotei)(?: mesmo)?$/.test(n) || /^(?:como (?:e que )?(?:eu )?me chamo|quem (?:sou eu|eu sou)|onde (?:e que )?eu moro)$/.test(n)
    || /\b(?:o que (?:que )?eu (?:te )?(?:disse|falei|anotei|guardei|salvei)|(?:lembra|sabe) (?:de|sobre) mim)\b/.test(n)) return { type: 'personal' };
  return { type: 'knowledge' };
}
