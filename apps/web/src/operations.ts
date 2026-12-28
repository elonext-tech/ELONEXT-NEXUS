import type { NexusClient, Operation } from '@nexus/sdk-js';
import { NexusError } from '@nexus/sdk-js';
type Client = Pick<NexusClient, 'operations' | 'createOperation' | 'changeOperation'>;
export const LABEL: Record<Operation['state'], string> = { queued: 'Na fila', running: 'Em andamento', waiting: 'Esperando autorização', paused: 'Pausada', done: 'Concluída', failed: 'Não deu certo', canceled: 'Cancelada', expired: 'Venceu' };
const OPEN = ['queued', 'running', 'waiting', 'paused'];
/** O que os aparelhos da conta estão fazendo. Só guarda o que a central confirmou: nada aparece como feito por suposição. */
export class Operations {
  private all = new Map<string, Operation>(); private rev = 0; private c: Client;
  constructor(c: Client) { this.c = c; }
  async refresh(): Promise<void> { for (;;) { const r = await this.c.operations(this.rev); for (const o of r.items) this.all.set(o.id, o); this.rev = r.rev; if (!r.more) return; } }
  list = (): Operation[] => [...this.all.values()].sort((a, b) => b.updated_at - a.updated_at || b.rev - a.rev);
  open = (): Operation[] => this.list().filter((o) => OPEN.includes(o.state));
  /** Pedidos que este aparelho pode executar: feitos em outro, para ele ou para qualquer um. */
  incoming = (me: string, can: (command: string) => boolean): Operation[] => this.open().filter((o) => o.state === 'queued' && o.origin !== me && (!o.target || o.target === me) && can(o.command.name));
  async send(title: string, command: Operation['command'], target?: string, id: string = crypto.randomUUID()): Promise<Operation> {
    const body = { id, title, command, ...(target ? { target } : {}) }; let o: Operation;
    try { o = await this.c.createOperation(body); } catch (x) { if (!(x instanceof NexusError) || x.status && x.status < 500) throw x; o = await this.c.createOperation(body); }   // mesmo id: a resposta perdida não vira pedido repetido
    this.all.set(o.id, o); return o;
  }
  private async change(o: Operation, b: Parameters<Client['changeOperation']>[1]): Promise<Operation> { const n = await this.c.changeOperation(o.id, b); this.all.set(n.id, n); return n; }
  /** Pega, executa e conta o que aconteceu de verdade. Se outro aparelho pegou antes, não executa. */
  async execute(o: Operation, run: () => Promise<string | null>): Promise<Operation> {
    const { lease = '' } = await this.change(o, { state: 'claim' }); let end: { state: 'done' | 'failed'; code: string; result: string };
    try { const text = await run(); end = text === null ? { state: 'failed', code: 'unsupported', result: 'Este aparelho não executa isso.' } : { state: 'done', code: 'ok', result: text.slice(0, 1000) }; } catch (x) { end = { state: 'failed', code: 'error', result: (typeof x === 'string' ? x : x instanceof Error ? x.message : 'Não funcionou.').slice(0, 1000) }; }
    return this.change(o, { ...end, lease });
  }
  cancel = (o: Operation) => this.change(o, { state: 'canceled' });
  retry = (o: Operation) => this.change(o, { state: 'queued' });
  /** "O que você estava fazendo?", "cancela", "tenta novamente" e "continua trabalhando". Com mais de uma possível, pergunta. */
  async speak(action: string): Promise<string> {
    await this.refresh(); const open = this.open(), name = (o: Operation): string => o.title.replace(/[.!]+$/, ''), which = (l: Operation[], verb: string): string => `Qual você quer ${verb}?\n` + l.slice(0, 5).map((o) => '- ' + name(o)).join('\n');
    if (action === 'status') { if (open.length) return open.slice(0, 5).map((o) => `- ${name(o)}: ${LABEL[o.state].toLowerCase()}${o.progress ? `, ${o.progress}%` : ''}`).join('\n'); const last = this.list()[0]; return last ? `Nada em andamento. A última foi ${name(last)}: ${LABEL[last.state].toLowerCase()}.` : 'Nada em andamento.'; }
    if (action === 'cancel') { if (!open.length) return 'Não há nada em andamento para cancelar.'; if (open.length > 1) return which(open, 'cancelar'); return `Cancelada: ${name(await this.cancel(open[0]!))}.`; }
    const again = this.list().filter((o) => o.state === 'paused' || action === 'retry' && ['failed', 'expired'].includes(o.state)); if (!again.length) return open.length ? `Já está em andamento: ${name(open[0]!)}.` : action === 'retry' ? 'Não há nada que tenha falhado para tentar de novo.' : 'Não há nada parado para continuar.';
    if (again.length > 1 && action === 'resume') return which(again, 'continuar'); return `De volta à fila: ${name(await this.retry(again[0]!))}.`;
  }
}
