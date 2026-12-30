/**
 * GHOST ONE: a mesma cápsula do Android, com o robô original. Os quadros saem do modelo 3D uma única vez (POCO, tools/ghost/quadros.mjs);
 * aqui só se escolhe o quadro da hora. Medidas, tempos e cores são os de GhostPill.java e GhostClip.java: mude nos dois lugares.
 */
import type { RobotState } from './index.ts';
export interface Clip { frames: number; levels: number; ms: number; once?: true }
/** Escuta e fala têm cinco alturas de barras: quem escolhe é o som, ou o sinal que o navegador dá dele. */
export const CLIPS = {
  idle: { frames: 32, levels: 1, ms: 3200 }, listening: { frames: 16, levels: 5, ms: 1600 }, thinking: { frames: 48, levels: 1, ms: 2400 }, speaking: { frames: 16, levels: 5, ms: 1600 },
  executing: { frames: 32, levels: 1, ms: 1600 }, success: { frames: 24, levels: 1, ms: 1200, once: true }, warning: { frames: 27, levels: 1, ms: 1350, once: true }, error: { frames: 27, levels: 1, ms: 1350, once: true }, silent: { frames: 32, levels: 1, ms: 3200 },
} satisfies Record<string, Clip>;
export type ClipName = keyof typeof CLIPS;
const BLUE = '#A0CCEF', ORANGE = '#FF973F', GREEN = '#9ED0B1', ROSE = '#F19986', ASH = '#A3AFA9';
export const LOOK: Record<RobotState, { clip: ClipName; light: string; open: boolean }> = {
  idle: { clip: 'idle', light: GREEN, open: false }, waking: { clip: 'idle', light: BLUE, open: true }, listening: { clip: 'listening', light: BLUE, open: true }, thinking: { clip: 'thinking', light: BLUE, open: true }, executing: { clip: 'executing', light: BLUE, open: true },
  speaking: { clip: 'speaking', light: ORANGE, open: true }, confirm: { clip: 'warning', light: ORANGE, open: true }, done: { clip: 'success', light: GREEN, open: true }, error: { clip: 'error', light: ROSE, open: true }, offline: { clip: 'silent', light: ASH, open: false },
};
/** O quadro de um momento. Resultado toca uma vez e fica no último. */
export function frame(c: Clip, ms: number, level = 0): number {
  const n = Math.floor(Math.max(0, ms) * c.frames / c.ms), l = level > 0 ? Math.min(1, level) : 0;
  return (c.once ? Math.min(n, c.frames - 1) : n % c.frames) + c.frames * Math.round(l * (c.levels - 1));
}
export const BREATH = 3200, AWAKE = 28_800, PAUSE = 6400;
/** Em repouso ele respira: sem pausa logo depois de algo acontecer, depois um fôlego de vez em quando. `next`: quando redesenhar. */
export function breath(ms: number): { rise: number; next: number } {
  const t = Math.max(0, ms), at = t < AWAKE ? t % BREATH : (t - AWAKE) % (PAUSE + BREATH) - PAUSE;
  return at < 0 ? { rise: 0, next: -at } : { rise: 0.5 - 0.5 * Math.cos(2 * Math.PI * at / BREATH), next: 100 };
}
const SIDE = 96, COLS = 8, TALL = 34, BOT = 28, AROUND = 8, SIGN = 38, OPEN = 320, FADE = 180, PULSE = 620;
/** Tamanho da cápsula em pixels de tela, com a folga do pulso. */
export const SIZE = { width: TALL + SIGN + 2 * AROUND, height: TALL + 2 * AROUND };
const sheets = new Map<ClipName, HTMLImageElement>();
const sheet = (n: ClipName, ready: () => void): HTMLImageElement => { let i = sheets.get(n); if (!i) { i = new Image(); i.decoding = 'async'; i.src = `/ghost/${n}.webp`; sheets.set(n, i); } if (!i.complete) i.addEventListener('load', ready, { once: true }); return i; };
const ease = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
export interface Ghost { state(s: RobotState): void; level(v: number): void; stop(): void }
export function mount(cv: HTMLCanvasElement): Ghost {
  const g = cv.getContext('2d')!, k = Math.min(3, Math.max(1, devicePixelRatio)), calm = matchMedia('(prefers-reduced-motion:reduce)'); cv.width = Math.round(SIZE.width * k); cv.height = Math.round(SIZE.height * k);
  let now: RobotState = 'idle', before: ClipName | null = null, since = performance.now(), turned = -1e4, pulse = -1e4, open = 0, from = 0, heard = 0, heardAt = -1e4, level = 0, raf = 0, timer = 0, dead = false;
  const again = () => { clearTimeout(timer); if (!raf && !dead) raf = requestAnimationFrame(draw); }, later = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(again, ms); };
  const line = (c: string, w: number, a = 1) => { g.strokeStyle = c; g.fillStyle = c; g.lineWidth = w; g.globalAlpha = a; g.lineCap = g.lineJoin = 'round'; };
  const seg = (...p: number[]) => { g.beginPath(); g.moveTo(p[0]!, p[1]!); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.stroke(); };
  const cell = (n: ClipName, f: number, x: number, y: number, s: number, a: number): boolean => { const i = sheet(n, again); if (!i.complete || !i.naturalWidth) return false; g.globalAlpha = a; g.drawImage(i, f % COLS * SIDE, Math.floor(f / COLS) * SIDE, SIDE, SIDE, x - s / 2, y - s / 2, s, s); return true; };
  function sign(x: number, y: number, t: number, moves: boolean, c: string, a: number): void {
    line(c, 3, a);
    if (now === 'listening' || now === 'speaking') for (let i = 0; i < 5; i++) { const h = Math.max(0.4, 8.5 * level * (1 - 0.22 * Math.abs(i - 2)) * (moves ? 0.72 + 0.28 * Math.sin(t / 95 + i * 1.7) : 1)), at = x + (i - 2) * 5.6; seg(at, y - h, at, y + h); }
    else if (now === 'waking') { const p = moves ? ease(t / OPEN) : 1; line(c, 2.4, a); g.beginPath(); g.arc(x, y, 2 + 5.5 * p, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }   // abriu, mas ainda não ouve
    else if (now === 'thinking') for (let i = 0; i < 3; i++) { const p = moves ? 0.5 - 0.5 * Math.cos(2 * Math.PI * (t / 1100 - i * 0.18)) : 1; g.globalAlpha = a * (0.35 + 0.65 * p); g.beginPath(); g.arc(x + (i - 1) * 8.5, y - 2.5 * p, 2.4, 0, 7); g.fill(); }
    else if (now === 'executing') { line(c, 2.6, a * 0.25); g.beginPath(); g.arc(x, y, 7.5, 0, 7); g.stroke(); const s = moves ? t * 0.36 * Math.PI / 180 : -Math.PI / 2; line(ORANGE, 2.6, a); g.beginPath(); g.arc(x, y, 7.5, s, s + 1.92); g.stroke(); }
    else if (now === 'done') { const p = moves ? Math.min(1, t / 420) : 1, q = Math.min(1, p * 2.5), b = Math.max(0, (p - 0.4) / 0.6); seg(x - 6, y, x - 6 + 4 * q, y + 4 * q, ...(b ? [x - 2 + 8 * b, y + 4 - 9 * b] : [])); }
    else if (now === 'error') { line(c, 2.4, a); g.beginPath(); g.arc(x, y, 6.5, 0.35, 4.92); g.stroke(); g.beginPath(); g.moveTo(x + 6.4, y - 5.4); g.lineTo(x + 0.6, y - 10); g.lineTo(x + 0.4, y - 2.8); g.fill(); }
    else { seg(x, y - 6.5, x, y + 1.5); seg(x, y + 6.8, x + 0.01, y + 6.8); }
  }
  function draw(ms: number): void {
    raf = 0; if (dead) return; const t = ms - since, look = LOOK[now], clip: Clip = CLIPS[look.clip], moves = !calm.matches, to = look.open ? 1 : 0, o = moves ? ease((ms - turned) / OPEN) : 1; open = from + (to - from) * o;
    const target = ms - heardAt < 400 && (now === 'listening' || now === 'speaking') ? heard : 0; level += (target - level) * (target > level ? 0.55 : 0.22);
    const air = breath(t), rise = moves && now === 'idle' ? air.rise : 0, ring = moves ? (ms - pulse) / PULSE : 1, cx = SIZE.width / 2, cy = SIZE.height / 2, r = TALL / 2, half = (TALL + SIGN * open) / 2, left = cx - half;
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, SIZE.width, SIZE.height);
    const box = (grow: number) => { g.beginPath(); g.roundRect(left - grow, cy - r - grow, 2 * (half + grow), 2 * (r + grow), r + grow); };
    if (ring < 1) { line(look.light, 2 * (1 - ring) + 0.4, 0.86 * (1 - ring)); box(ease(ring) * (AROUND - 1)); g.stroke(); }
    const skin = g.createLinearGradient(0, cy - r, 0, cy + r); skin.addColorStop(0, '#26312E'); skin.addColorStop(1, '#101615'); g.globalAlpha = 1; g.fillStyle = skin; box(0); g.fill(); line(look.open ? look.light : '#45524E', 1, look.open ? 0.6 : 1); box(-0.5); g.stroke();
    const size = BOT * (1 + 0.06 * rise + (ring < 1 ? 0.1 * Math.sin(Math.PI * ring) : 0) + (now === 'speaking' ? 0.06 * level : 0)), change = before && moves ? Math.min(1, (ms - turned) / FADE) : 1, still = Math.round(clip.frames * 0.37);
    if (change < 1) cell(before!, Math.round(CLIPS[before!].frames * 0.37), left + r, cy, size, 1); else before = null;
    cell(look.clip, !moves ? still + clip.frames * Math.round(level * (clip.levels - 1)) : now === 'idle' && !rise ? 0 : frame(clip, t, level), left + r, cy, size, change);
    if (open > 0.35 && look.open) { g.save(); box(0); g.clip(); sign(left + TALL + (SIGN - 6) / 2, cy, t, moves, look.light, Math.min(1, (open - 0.35) / 0.5)); g.restore(); }
    g.globalAlpha = 1; if (document.hidden) return;
    if (o < 1 || ring < 1 || change < 1) again(); else if (clip.levels > 1 && (moves || level > 0.01 || ms - heardAt < 400)) later(33); else if (!moves) return; else if (now === 'idle') later(air.next); else if (now === 'thinking' || now === 'executing' || clip.once && t < clip.ms) later(33);
  }
  const seen = () => { if (!document.hidden) again(); }; document.addEventListener('visibilitychange', seen); again();
  return {
    state(s) { if (s === now) return; const ms = performance.now(), was = LOOK[now].open; if (LOOK[s].open && !was || ['done', 'confirm', 'error'].includes(s)) pulse = ms; from = open; turned = since = ms; before = LOOK[now].clip; now = s; level = heard = 0; again(); },
    level(v) { if (v >= 0) { heard = Math.min(1, v); heardAt = performance.now(); if (calm.matches && CLIPS[LOOK[now].clip].levels > 1) again(); } },
    stop() { dead = true; cancelAnimationFrame(raf); clearTimeout(timer); document.removeEventListener('visibilitychange', seen); },
  };
}
