import type { RobotState } from '@nexus/design';
/** O estado do robô vem do que aconteceu na conversa. `fresh`: o resultado acabou de chegar; depois ele recolhe sozinho. */
export function mood(c: { ears: boolean; busy: boolean; doing: boolean; talking: boolean; online: boolean; fresh: boolean; pending: boolean; problem: boolean }): RobotState {
  if (c.ears) return 'listening'; if (c.doing) return 'executing'; if (c.busy) return 'thinking'; if (c.pending) return 'confirm'; if (c.talking) return 'speaking';
  if (c.fresh) return c.problem ? 'error' : 'done'; return c.online ? 'idle' : 'offline';
}
