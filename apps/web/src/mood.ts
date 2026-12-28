import type { RobotState } from '@nexus/design';
/** O estado do robô vem do que aconteceu na conversa. `fresh`: o resultado acabou de chegar; depois ele recolhe sozinho. */
export function mood(c: { ears: boolean; busy: boolean; online: boolean; fresh: boolean; pending: boolean; problem: boolean }): { state: RobotState; label: string } {
  if (c.ears) return { state: 'listening', label: 'Pode falar' }; if (c.busy) return { state: 'thinking', label: 'Pensando' }; if (c.pending) return { state: 'confirm', label: 'Aguardo você' };
  if (c.fresh) return c.problem ? { state: 'error', label: 'Não deu certo' } : { state: 'done', label: 'Pronto' }; return { state: c.online ? 'idle' : 'offline', label: '' };
}
