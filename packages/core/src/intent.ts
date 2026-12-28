import { calculate } from './math.ts';
import { smallTalk } from './conversation.ts';
import { fold, normalize } from './text.ts';
export type IntentType = 'command' | 'math' | 'chat' | 'personal' | 'creative' | 'translate' | 'code' | 'knowledge';
/** Lista fechada: o servidor só devolve estes nomes e o cliente decide se pode executar. Nunca há comando livre. */
export const COMMANDS = ['open_app', 'open_site', 'set_alarm', 'set_timer', 'media', 'flashlight', 'volume', 'show_time', 'create_note', 'create_task', 'create_event', 'search_files', 'send_message', 'call'] as const;
export type CommandName = (typeof COMMANDS)[number];
export interface Command { name: CommandName; args: Record<string, string | number | boolean>; confirm: boolean }
export interface Intent { type: IntentType; command?: Command; value?: number }

const cmd = (name: CommandName, args: Command['args'] = {}, confirm = false): Intent => ({ type: 'command', command: { name, args, confirm } });
const QUESTION = /^(?:o que|que|qual|quais|quem|quando|onde|como|por que|quant)\b/;

function command(raw: string): Intent | null {
  if (raw.length > 700) return null;   // o maior comando tem 500 caracteres de texto
  const f = fold(raw).replace(/[?!]+/g, ' ').replace(/\s+/g, ' ').trim(), n = f.replace(/^(?:elonext,? |por favor,? )+/, '');
  let m: RegExpMatchArray | null;
  if (/^(?:que horas (?:sao|e)|que dia e hoje|qual a (?:hora|data)(?: de hoje)?)$/.test(n)) return cmd('show_time');
  if (QUESTION.test(n)) return null;
  if ((m = n.match(/^(?:abr[aei]r?|acess[ae]r?|entr[ae]r?) (?:n?o site (?:d[aeo] )?)?((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|gov|edu|br|io|dev|app|tech|tv)(?:\.br)?(?:\/\S*)?)$/))) return cmd('open_site', { url: m[1]!.startsWith('http') ? m[1]! : 'https://' + m[1] });
  if ((m = n.match(/^(?:abre|abra|abrir|inicia|inicie|abrir o aplicativo|abre o aplicativo) (?:o |a |meu |minha )?(?:app |aplicativo )?([a-z0-9+ ]{2,30})$/))) return cmd('open_app', { app: m[1]!.trim() });
  if ((m = n.match(/\b(?:alarme|despertador|me acord[ae])\b.*?\b(\d{1,2})(?:[:h](\d{2})?)?\b/)) && Number(m[1]) < 24 && Number(m[2] ?? 0) < 60) return cmd('set_alarm', { time: `${m[1]!.padStart(2, '0')}:${m[2] ?? '00'}` });
  if ((m = n.match(/\b(?:timer|temporizador|cronometro)\b.*?(\d+) ?(segundo|minuto|hora|min|seg|h)/))) return cmd('set_timer', { seconds: Number(m[1]) * (m[2]!.startsWith('s') ? 1 : m[2]!.startsWith('m') ? 60 : 3600) });
  if ((m = n.match(/^(pausa|pause|pausar|para|parar|toca|tocar|toque|continua|continuar|proxima|pula|pular|anterior|volta)\b(?: (?:de tocar )?(?:a |o |essa |esta )?(?:musica|faixa|som|video|podcast))?$/)) && (n.includes(' ') || /^(?:paus|pul|toc)/.test(n))) {
    const a = m[1]!; return cmd('media', { action: /^pa/.test(a) ? 'pause' : /^(?:to|co)/.test(a) ? 'play' : /^(?:pr|pu)/.test(a) ? 'next' : 'previous' });
  }
  if ((m = n.match(/^(liga|ligar|ligue|acende|acenda|desliga|desligar|desligue|apaga|apague) a lanterna$/))) return cmd('flashlight', { on: /^(?:lig|ac)/.test(m[1]!) });
  if ((m = n.match(/^(aumenta|aumente|abaixa|abaixe|diminui|diminua|coloca|coloque) o volume(?: (?:em|para|no) (\d{1,3}))?/))) return cmd('volume', m[2] ? { level: Math.min(100, Number(m[2])) } : { step: m[1]!.startsWith('au') ? 10 : -10 });
  const text = raw.trim().replace(/[.!]+$/, '');
  if ((m = text.match(/^(?:anota|anote|anotar|cria uma nota|crie uma nota|nova nota)(?:\s*:|\s+que|\s+a[ií])?\s+(.{2,500})$/i))) return cmd('create_note', { text: m[1]! });
  if ((m = text.match(/^(?:me lembr[ae]r? (?:de|que)|lembrete[: ]+|cria uma tarefa[: ]+|crie uma tarefa[: ]+|nova tarefa[: ]+|adiciona (?:à|a) (?:minha )?lista[: ]+)\s*(.{2,500})$/i))) return cmd('create_task', { text: m[1]! });
  if ((m = text.match(/^(?:marca|marque|agenda|agende|cria um evento|crie um evento)[: ]+(.{3,300})$/i))) return cmd('create_event', { text: m[1]! });
  if ((m = text.match(/^(?:procura|procure|busca|busque|acha|ache) (?:o |os |um |meus? )?(?:arquivos?|documentos?|pdfs?|planilhas?)\s+(?:de |do |da |sobre |chamado )?(.{2,100})$/i))) return cmd('search_files', { query: m[1]! });
  if ((m = text.match(/^(?:manda|mande|envia|envie|enviar|mandar) (?:uma )?mensagem (?:para|pra|pro) (?:o |a )?(.{1,60}?)(?: dizendo| falando|:)(?: que)?\s+(.{1,500})$/i))) return cmd('send_message', { to: m[1]!, text: m[2]! }, true);
  if ((m = text.match(/^(?:liga|ligue|ligar) (?:para|pra|pro) (?:o |a )?(.{1,60})$/i))) return cmd('call', { to: m[1]! }, true);
  return null;
}

export function detectIntent(text: string): Intent {
  const c = command(text); if (c) return c;
  const value = calculate(text); if (value !== null) return { type: 'math', value };
  if (smallTalk(text)) return { type: 'chat' };
  const n = normalize(text);
  if (/^(?:traduz|traduza|traduzir|como se diz|translate)\b/.test(n)) return { type: 'translate' };
  if (/\b(?:funcao|codigo|script|programa|classe|regex|consulta sql|algoritmo)\b/.test(n) && /\b(?:escrev|cri[ae]|fa[cz]|ger[ae]|corrig|implement)/.test(n)) return { type: 'code' };
  if (/^(?:escrev|cri[ae]|invent[ae]|fa[cz]a?|compon|ger[ae]|redij)\w*\b.*\b(?:poema|historia|conto|texto|musica|letra|carta|email|mensagem|redacao|legenda|roteiro|piada|frase)/.test(n)) return { type: 'creative' };
  if (/^(?:o que|qual|quais|quem|quando|onde|quant\w+)\b.*\b(?:meu|minha|meus|minhas)\b/.test(n) || /\b(?:o que eu (?:disse|falei|anotei)|voce lembra de mim)\b/.test(n)) return { type: 'personal' };
  return { type: 'knowledge' };
}
