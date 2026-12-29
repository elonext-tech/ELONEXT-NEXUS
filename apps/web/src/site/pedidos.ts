/** A demonstração do site: regras fixas, no navegador, sem rede. O que só existe no aplicativo é dito como tal. */
export interface Answer { ok: boolean; text: string; /** Avisar daqui a tantos milissegundos. */ after?: { ms: number; text: string } }
const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), number = (s: string): number => Number(s.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')), show = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
const N = '(\\d+(?:[.,]\\d+)*)', UNIT: Record<string, number> = { segundo: 1000, minuto: 60_000, hora: 3_600_000 }, GREET = (h: number): string => (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');
export function answer(said: string, notes: string[], at = new Date()): Answer {
  const t = plain(said).replace(/^(?:ei |oi |ola )?elonext[, ]+/, '').replace(/[?!.]+$/, ''); let m: RegExpMatchArray | null;
  if (!t) return { ok: false, text: 'Escreva um pedido, como "que horas são".' };
  if ((m = t.match(new RegExp(`${N}\\s*(?:%|por cento)\\s*(?:de|do|da)\\s*${N}`)))) return { ok: true, text: `${m[1]}% de ${m[2]} é ${show(number(m[1]!) / 100 * number(m[2]!))}.` };
  if ((m = t.match(new RegExp(`${N}\\s*(\\+|mais|-|menos|\\*|x|vezes|/|dividido por)\\s*${N}`)))) {
    const a = number(m[1]!), b = number(m[3]!), op = m[2]!, div = op === '/' || op === 'dividido por'; if (div && b === 0) return { ok: false, text: 'Não dá para dividir por zero.' };
    return { ok: true, text: `Dá ${show(op === '+' || op === 'mais' ? a + b : op === '-' || op === 'menos' ? a - b : div ? a / b : a * b)}.` };
  }
  if ((m = t.match(/^(?:me )?(?:lembr\w+|avis\w+)(?: me)?(?: (?:de|que|para))? (.+?) (?:em|daqui a) (\d+) (segundo|minuto|hora)s?$/))) {
    const what = said.trim().match(/(?:de|que|para)\s+(.+?)\s+(?:em|daqui a)\s+\d+/i)?.[1] ?? m[1]!, ms = Number(m[2]) * UNIT[m[3]!]!;
    return ms > 600_000 ? { ok: true, text: `No aplicativo eu aviso mesmo com ele fechado. Aqui no site, só até 10 minutos.` } : { ok: true, text: `Certo. Aviso daqui a ${m[2]} ${m[3]}${m[2] === '1' ? '' : 's'}.`, after: { ms, text: `Hora de ${what}.` } };
  }
  if ((m = said.trim().match(/^\s*(?:anot\w*|escrev\w*)\s*:?\s+(.{1,120})$/i))) { notes.push(m[1]!); return { ok: true, text: `Anotado: ${m[1]}. ${notes.length === 1 ? 'É a sua primeira nota' : `São ${notes.length} notas`} nesta demonstração.` }; }
  if (/\b(?:minhas )?(?:notas|anotacoes)\b/.test(t)) return { ok: true, text: notes.length ? `Suas notas: ${notes.join('; ')}.` : 'Nenhuma nota ainda. Peça "anota" e o que quiser guardar.' };
  if (/\bque dia\b|\bdata\b|\bdia (?:e )?hoje\b/.test(t)) return { ok: true, text: `Hoje é ${at.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.` };
  if (/\bhoras?\b/.test(t)) return { ok: true, text: `São ${at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.` };
  if ((m = t.match(/^(?:abr\w+|inici\w+) (?:o |a |os |as )?(.{2,40})$/))) return { ok: true, text: `No celular eu abro ${said.trim().replace(/[?!.]+$/, '').split(/\s+/).slice(1).join(' ')} na hora. No computador, abro sites e alguns programas do sistema. O navegador não deixa um site abrir seus aplicativos.` };
  if (/\b(?:o que (?:voce|vc) (?:faz|sabe)|ajuda)\b/.test(t)) return { ok: true, text: 'Aqui eu digo a hora e a data, faço contas, anoto e lembro. No aplicativo eu também abro programas, cuido da agenda e ouço a sua voz.' };
  if (/^(?:oi|ola|bom dia|boa tarde|boa noite|e ai)\b/.test(t)) return { ok: true, text: `${GREET(at.getHours())}! O que você precisa?` };
  return { ok: false, text: 'Isto eu só respondo no aplicativo. Aqui você pode pedir a hora, uma conta, uma nota ou um lembrete.' };
}
