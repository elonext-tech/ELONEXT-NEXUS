/** O robô original em 3D no navegador: o mesmo modelo, as mesmas animações e a mesma luz do aplicativo (Robot3D.java), sem biblioteca. */
import vert from './robot.vert?raw';
import frag from './robot.frag?raw';
import file from './robot.bin?url';
export type Clip = 'IDLE' | 'LISTENING' | 'THINKING' | 'SPEAKING' | 'EXECUTING' | 'SUCCESS' | 'WARNING' | 'ERROR' | 'SILENT';
interface Node { n: string; p: number; r: number[]; m: [number, number, number[], number[], number[]][] }
interface Head { scale: number; v: number; i: number; k: number; nodes: Node[]; clips: Record<string, [number, number, number, number][]> }
export interface Robo { play(clip: Clip, once?: boolean): void; level(v: number): void; look(x: number, y: number): void; stop(): void }
const HALF = 1.46, EYE = [-4.25, 0.85, 7.2], AT = [0, -0.04, 0], CLOSE = 90, OPEN = 150, STATE = 320, STILL = 0.37;
const FACE = /^(?:(?:Smile|Think|Listen|Speak|Progress|Error|Silent)_.*|Success|Warning|Mute)$/;

const unit = (v: number[]): number[] => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (a: number[], b: number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const times = (a: ArrayLike<number>, b: ArrayLike<number>, out: Float32Array): void => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!; };
const turn = (a: number[], b: ArrayLike<number>, i: number): number[] => { const [x, y, z, w] = a as [number, number, number, number], X = b[i]!, Y = b[i + 1]!, Z = b[i + 2]!, W = b[i + 3]!; return [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z]; };

/**
 * Quem não tem placa de vídeo para o 3D não pode ficar com a página travada. Recebe quanto demorou a volta seguinte a cada desenho e diz o que fazer: seguir, desenhar menor ou, se
 * nem isso resolve ou a demora é extrema, parar numa
 * pose. As primeiras voltas não contam (a página ainda está abrindo).
 */
export function folego(): (gap: number) => 'segue' | 'menor' | 'para' {
  let skip = 3, cuts = 0, gaps: number[] = [];
  return (gap) => {
    if (skip > 0) { skip--; return 'segue'; } if (gaps.push(gap) < 5) return 'segue';
    const usual = gaps.sort((a, b) => a - b)[2]!; gaps = []; if (usual <= 45) { cuts = 0; return 'segue'; }   // a do meio: um travamento isolado não conta
    skip = 2; return usual > 150 || ++cuts > 2 ? 'para' : 'menor';
  };
}

export async function robo(canvas: HTMLCanvasElement, o: { still?: boolean; yaw?: number } = {}): Promise<Robo> {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' }); if (!gl) throw new Error('sem WebGL 2');
  const packed = await fetch(file); if (!packed.ok || !packed.body) throw new Error('modelo indisponível');
  const raw = await new Response(packed.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), size = new DataView(raw).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Head;
  let at = 4 + size; const keys = new Float32Array(raw, at, h.k); at += h.k * 4; const pos = new Int16Array(raw, at, h.v * 4); at += h.v * 8; const nor = new Int8Array(raw, at, h.v * 4); at += h.v * 4; const idx = new Uint16Array(raw, at, h.i);
  const program = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? 'shader'); gl.attachShader(program, x); }
  gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('programa gráfico'); gl.useProgram(program);
  const u = (n: string): WebGLUniformLocation | null => gl.getUniformLocation(program, n), uModel = u('uModel'), uNormal = u('uNormal'), uBase = u('uBase'), uGlow = u('uGlow'), uSurface = u('uSurface');
  const buffer = (kind: number, data: ArrayBufferView<ArrayBuffer>): void => { gl.bindBuffer(kind, gl.createBuffer()); gl.bufferData(kind, data, gl.STATIC_DRAW); };
  buffer(gl.ARRAY_BUFFER, pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 8, 0); buffer(gl.ARRAY_BUFFER, nor); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0); buffer(gl.ELEMENT_ARRAY_BUFFER, idx);
  const away = EYE.map((v, i) => v - AT[i]!), far = Math.hypot(...away), z = unit(away), x = unit(cross([0, 1, 0], z)), y = cross(z, x), both = new Float32Array(16);
  times([1 / HALF, 0, 0, 0, 0, 1 / HALF, 0, 0, 0, 0, -1 / 3, 0, 0, 0, -far / 3, 1], [x[0]!, y[0]!, z[0]!, 0, x[1]!, y[1]!, z[1]!, 0, x[2]!, y[2]!, z[2]!, 0, -dot(x, EYE), -dot(y, EYE), -dot(z, EYE), 1], both);
  gl.uniformMatrix4fv(u('uViewProj'), false, both); gl.uniform3fv(u('uEye'), z); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);

  const n = h.nodes.length, pose = new Float32Array(n * 10), world = new Float32Array(n * 16), local = new Float32Array(16), sized = new Float32Array(16), normal = new Float32Array(9), seen = new Uint8Array(n), rest = new Float32Array(h.nodes.flatMap((v) => v.r));
  const order: number[] = [], add = (i: number): void => { if (order.includes(i)) return; const p = h.nodes[i]!.p; if (p >= 0) add(p); order.push(i); }; for (let i = 0; i < n; i++) add(i);
  const root = h.nodes.findIndex((v) => v.n === 'ELONEXT_Root'), face = h.nodes.map((v) => FACE.test(v.n)), bars = { LISTENING: h.nodes.flatMap((v, i) => (v.n.startsWith('Listen_') ? [i] : [])), SPEAKING: h.nodes.flatMap((v, i) => (v.n.startsWith('Speak_') ? [i] : [])) }, seconds: Record<string, number> = {};
  for (const [name, tracks] of Object.entries(h.clips)) seconds[name] = Math.max(...tracks.map(([, , c, k]) => keys[k + c - 1]!));
  const fill = (clip: Clip, t: number): void => {
    pose.set(rest);
    for (const [node, to, count, k] of h.clips[clip]!) {
      let a = 0; while (a < count - 2 && keys[k + a + 1]! <= t) a++; const b = Math.min(a + 1, count - 1), w = to === 3 ? 4 : 3, v = k + count, span = keys[k + b]! - keys[k + a]!, f = span <= 0 ? 0 : Math.min(1, Math.max(0, (t - keys[k + a]!) / span)); let sign = 1, sum = 0;
      if (w === 4) { for (let c = 0; c < 4; c++) sum += keys[v + a * 4 + c]! * keys[v + b * 4 + c]!; if (sum < 0) sign = -1; sum = 0; }
      const p = node * 10 + to; for (let c = 0; c < w; c++) { const q = keys[v + a * w + c]! * (1 - f) + sign * keys[v + b * w + c]! * f; pose[p + c] = q; sum += q * q; } if (w === 4 && sum > 0) for (let c = 0; c < 4; c++) pose[p + c]! /= Math.sqrt(sum);
    }
  };
  let clip: Clip = 'IDLE', after: Clip | null = null, once = false, leaving: Clip | null = null, leftAt = 0, started = performance.now(), last = 0, timer = 0, visible = true, dead = false, side = 0, target = 0, heard = 0, aim = [0, 0], head = [0, 0]; const height = new Float32Array(7), from = new Float32Array(7), body = new Float32Array(7);
  let stirred = started, sharp = 1, beat = 0; const breath = folego(); const moment = (t: number): number => (t <= 0 ? 0 : once ? Math.min(t, seconds[clip]!) : t % seconds[clip]!);
  const begin = (c: Clip, one: boolean, now: number): void => { from.set(body); leaving = o.still ? null : clip; leftAt = moment((now - started) / 1000); clip = c; once = one; started = o.still ? now : now + CLOSE; height.fill(0); };

  function draw(now: number): void {
    const px = Math.round(Math.min(canvas.clientWidth, canvas.clientHeight) * Math.min(2, devicePixelRatio) * sharp); if (!px) return; if (px !== side) { side = canvas.width = canvas.height = px; gl!.viewport(0, 0, px, px); }
    let t = (now - started) / 1000; if (once && after && t >= seconds[clip]!) { const next = after; after = null; begin(next, false, now); t = (now - started) / 1000; }
    const closing = !!leaving && t < 0; if (closing) fill(leaving!, leftAt); else { fill(clip, o.still ? seconds[clip]! * STILL : moment(t)); if (t * 1000 >= OPEN) leaving = null; }
    if (leaving) { const lid = Math.max(0.05, closing ? -t * 1000 / CLOSE : t * 1000 / OPEN); if (lid < 1) for (let i = 0; i < n; i++) if (face[i]) pose[i * 10 + 8]! *= lid; }
    const r = root * 10, k = Math.min(1, Math.max(0, t * 1000 / STATE)), e = k * k * (3 - 2 * k); if (!o.still && k < 1) for (let i = 0; i < 7; i++) pose[r + i] = from[i]! + (pose[r + i]! - from[i]!) * e; body.set(pose.subarray(r, r + 7));
    const passed = Math.min(100, now - last); last = now; const ease = 1 - Math.exp(-passed / 160); head = head.map((v, i) => v + (aim[i]! - v) * (o.still ? 1 : ease));
    const yaw = (o.yaw ?? 0) + head[0]! * 0.42, pitch = head[1]! * 0.2, look = turn([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)], 0); pose.set(turn(look, pose, r + 3), r + 3);
    const list = clip === 'LISTENING' || clip === 'SPEAKING' ? bars[clip] : [], goal = now - heard < 400 ? target : 0;
    if (!closing && !o.still) list.forEach((node, i) => { const b = Math.min(i, 6), slow = (goal > height[b]! ? 35 : 110) * (1 + 0.45 * Math.abs(b - (list.length >> 1))); height[b]! += (goal - height[b]!) * (1 - Math.exp(-passed / slow)); pose[node * 10 + 8]! *= 0.22 + 0.98 * height[b]!; });
    for (const i of order) {
      const p = i * 10, [qx, qy, qz, w, a, b, c] = pose.subarray(p + 3, p + 10) as unknown as [number, number, number, number, number, number, number], up = h.nodes[i]!.p;
      local.set([(1 - 2 * (qy * qy + qz * qz)) * a, 2 * (qx * qy + qz * w) * a, 2 * (qx * qz - qy * w) * a, 0, 2 * (qx * qy - qz * w) * b, (1 - 2 * (qx * qx + qz * qz)) * b, 2 * (qy * qz + qx * w) * b, 0, 2 * (qx * qz + qy * w) * c, 2 * (qy * qz - qx * w) * c, (1 - 2 * (qx * qx + qy * qy)) * c, 0, pose[p]!, pose[p + 1]!, pose[p + 2]!, 1]);
      const m = world.subarray(i * 16, i * 16 + 16); if (up < 0) m.set(local); else times(world.subarray(up * 16, up * 16 + 16), local, m); seen[i] = Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) > 0.01 && (up < 0 || seen[up]) ? 1 : 0;
    }
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    for (let i = 0; i < n; i++) { if (!seen[i] || !h.nodes[i]!.m.length) continue; const m = world.subarray(i * 16, i * 16 + 16);
      for (let c = 0; c < 3; c++) { const s = Math.max(1e-8, m[c * 4]! ** 2 + m[c * 4 + 1]! ** 2 + m[c * 4 + 2]! ** 2); for (let q = 0; q < 3; q++) normal[c * 3 + q] = m[c * 4 + q]! / s; }
      sized.set(m); for (let q = 0; q < 12; q++) sized[q]! *= h.scale; gl!.uniformMatrix4fv(uModel, false, sized); gl!.uniformMatrix3fv(uNormal, false, normal);
      for (const [first, count, base, glow, surface] of h.nodes[i]!.m) { gl!.uniform4fv(uBase, base); gl!.uniform4fv(uGlow, glow); gl!.uniform4fv(uSurface, surface); gl!.drawElements(gl!.TRIANGLES, count, gl!.UNSIGNED_SHORT, first * 2); } }
  }
  /** Trinta quadros por segundo; doze depois de vinte segundos só respirando, sem ninguém mexer; e nenhum quando o robô não está à vista. */
  /** Daqui em diante só poses, como para quem pede menos movimento: sem ficar no meio de uma troca de rosto nem de um gesto. */
  const settle = (now: number): void => { o = { ...o, still: true }; leaving = null; if (after) { clip = after; after = null; once = false; } started = now; last = 0; };
  const frame = (now: number): void => { timer = 0; if (dead || !visible || document.hidden) { beat = 0; return; } if (beat && !o.still) { const w = breath(now - beat); if (w === 'menor') sharp = Math.max(0.36, sharp * 0.6); else if (w === 'para') settle(now); } beat = 0; if (now - last > (clip === 'IDLE' && now - stirred > 20_000 ? 78 : 30)) { draw(now); beat = now; } if (!o.still) timer = requestAnimationFrame(frame); }, wake = (): void => { if (!timer && !dead) timer = requestAnimationFrame(frame); };
  new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; beat = 0; wake(); }).observe(canvas); new ResizeObserver(wake).observe(canvas); document.addEventListener('visibilitychange', () => { beat = 0; wake(); }); canvas.addEventListener('webglcontextlost', () => { dead = true; canvas.dispatchEvent(new Event('parado')); });
  last = performance.now() - 40; draw(performance.now()); wake();
  return { play(c, one = false) { if (c === clip && !one) return; after = one ? 'IDLE' : null; stirred = performance.now(); begin(c, one, stirred); last = 0; wake(); }, level(v) { target = Math.min(1, v); heard = performance.now(); }, look(a, b) { stirred = performance.now(); aim = [Math.max(-1, Math.min(1, a)), Math.max(-1, Math.min(1, b))]; wake(); }, stop() { dead = true; } };
}
