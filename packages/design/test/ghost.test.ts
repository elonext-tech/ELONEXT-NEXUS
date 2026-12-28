import { expect, test } from 'vitest';
import { identity, type RobotState } from '../src/index.ts';
import { POSES, step, spring } from '../src/ghost.ts';
const all: RobotState[] = ['idle', 'listening', 'thinking', 'speaking', 'confirm', 'done', 'error', 'offline'];
test('cada estado muda a forma ou a postura, não só a cor', () => { const shape = (s: RobotState) => JSON.stringify({ ...POSES[s], col: 0, br: 0, og: 0, rate: 0 }); expect(new Set(all.map(shape)).size).toBe(all.length); });
test('repouso, confirmação, conclusão, erro e sem rede não gastam quadros', () => { for (const s of ['idle', 'confirm', 'done', 'error', 'offline'] as const) expect(POSES[s].rate, s).toBe(0); });
test('a mola chega ao destino e para', () => { const s = spring(0, [380, 0.8]); s.to = 1; let n = 0; while (step(s, 16) && n < 200) n++; expect(s.x).toBe(1); expect(n).toBeLessThan(90); expect(step(s, 16)).toBe(false); });
test('o robô oficial está ligado, com imagem parada', () => { expect(identity.robot?.poster).toBe('/ghost.png'); });
