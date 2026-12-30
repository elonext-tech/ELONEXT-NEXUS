import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { css, type RobotState } from '../src/index.ts';
import { alone, AWAKE, BREATH, breath, CLIPS, DEEP, frame, GESTURES, LOOK, NAP, PAUSE, SLEEP, SIZE, type Clip, type ClipName, type Gesture } from '../src/ghost.ts';
const all: RobotState[] = ['idle', 'listening', 'thinking', 'executing', 'speaking', 'confirm', 'done', 'error', 'offline'];
test('cada estado tem o seu movimento, e a folha de quadros existe no tamanho certo', () => {
  expect(new Set(all.map((s) => LOOK[s].clip)).size).toBe(all.length);
  for (const [name, c] of Object.entries(CLIPS)) { const b = readFileSync(new URL(`../../../apps/web/public/ghost/${name}.webp`, import.meta.url)); expect([b.toString('latin1', 12, 16), 1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)], name).toEqual(['VP8X', 768, Math.ceil(c.frames * c.levels / 8) * 96]); }
});
test('o que se repete dá a volta; o resultado para no último quadro', () => { expect(frame(CLIPS.thinking, 2400)).toBe(0); expect(frame(CLIPS.thinking, 50)).toBe(1); expect(frame(CLIPS.success, 1e6)).toBe(23); });
test('só o som escolhe a altura das barras', () => { const c: Clip = CLIPS.listening; expect([0, 0.5, 9, NaN].map((v) => frame(c, 0, v) / c.frames)).toEqual([0, 2, 4, 0]); });
test('em repouso respira e depois descansa entre os fôlegos', () => { expect(breath(BREATH / 2).rise).toBeCloseTo(1); expect(breath(AWAKE + 100)).toEqual({ rise: 0, next: PAUSE - 100 }); expect(breath(AWAKE + PAUSE + BREATH / 2).rise).toBeCloseTo(1); });
test('a cápsula tem no Web a medida que ela desenha', () => { expect(css()).toContain(`width:${SIZE.width}px;height:${SIZE.height}px`); });
test('ativação abre a cápsula com luz própria, sem usar o quadro de quem já está ouvindo', () => { expect(LOOK.waking.open).toBe(true); expect(LOOK.waking.clip).not.toBe(LOOK.listening.clip); });
test('cada gesto tem a folha de quadros no tamanho certo', () => {
  for (const [name, [frames]] of Object.entries(GESTURES)) { const b = readFileSync(new URL(`../../../apps/web/public/ghost/gesto_${name}.webp`, import.meta.url)); expect([b.toString('latin1', 12, 16), 1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)], name).toEqual(['VP8X', 768, Math.ceil(frames / 8) * 96]); }
});
test('sozinho, só descansa depois de uma hora e só se concentra quando o trabalho demora; nunca enquanto ouve', () => {
  expect([alone('idle', NAP - 1), alone('idle', NAP), alone('idle', SLEEP), alone('thinking', DEEP - 1), alone('thinking', DEEP), alone('listening', SLEEP), alone('confirm', SLEEP), alone('offline', SLEEP)]).toEqual([null, 'nap', 'sleep', null, 'deep', null, null, null]);
});

/** Os 40 movimentos pedidos e quem faz cada um. O que não é quadro de animação aponta o código que o faz. */
const MOVES: Array<ClipName | Gesture | [file: string, has: string]> = [
  'idle', 'welcome', 'nap', 'sleep', 'wake', 'listening', 'thinking', 'speaking', 'message', 'curious', 'warning', 'executing', 'success', 'music',
  ['apps/android/app/src/main/java/tech/elonext/ai/app/GhostOverlay.java', 'boolean still()'], ['packages/design/src/ghost.ts', "offline: { clip: 'silent'"], 'error', 'silent', ['apps/desktop/src-tauri/src/capsule.rs', 'fn ghost_stroll'], ['apps/desktop/src-tauri/src/capsule.rs', 'fullscreen()'],
  'blink', 'stretch', 'yes', 'no', 'surprise', 'laugh', 'shy', 'proud', 'deep', 'search', 'found', 'remember', 'sync', 'back', 'reminder', ['apps/web/src/main.tsx', 'role="timer"'], ['apps/web/src/main.tsx', 'hush.current'], 'privacy', ['packages/design/src/ghost.ts', 'OPEN = 320'], 'bye',
];
test('os 40 movimentos do GHOST ONE têm quem os faça', () => {
  expect(MOVES).toHaveLength(40);
  for (const [i, m] of MOVES.entries()) expect(typeof m === 'string' ? m in CLIPS || m in GESTURES : readFileSync(new URL('../../../' + m[0], import.meta.url), 'utf8').includes(m[1]), `${i + 1}: ${m}`).toBe(true);
});
