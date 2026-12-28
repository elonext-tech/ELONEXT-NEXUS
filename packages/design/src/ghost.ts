/**
 * Ghost Signature, o robô oficial aprovado em 28/12/2026. Um shader pequeno, sem biblioteca: só desenha quando algo muda.
 * O shader é GLSL ES 1.00, o mesmo do Android e do WebView do computador.
 */
import type { RobotState } from './index.ts';
export interface Spring { x: number; v: number; to: number; k: number; c: number }
/** Rigidez e amortecimento: MOVE pode passar um pouco do ponto; FADE, usada em forma e cor, não. */
const MOVE: [number, number] = [380, 0.8], FADE: [number, number] = [800, 1], TURN: [number, number] = [150, 0.85];
export const spring = (x: number, [k, z]: [number, number]): Spring => ({ x, v: 0, to: x, k, c: 2 * z * Math.sqrt(k) });
/** Avança a mola. Devolve false quando ela parou no destino. */
export function step(s: Spring, ms: number): boolean {
  const n = Math.max(1, Math.ceil(ms / 4)), h = ms / 1000 / n; for (let i = 0; i < n; i++) { s.v += (s.k * (s.to - s.x) - s.c * s.v) * h; s.x += s.v * h; }
  if (Math.abs(s.to - s.x) < 0.0008 && Math.abs(s.v) < 0.008) { s.x = s.to; s.v = 0; return false; } return true;
}
type Color = [number, number, number]; const BLUE: Color = [0.32, 0.7, 1], GREEN: Color = [0.2, 0.82, 0.5], AMBER: Color = [1, 0.5, 0.14], STEEL: Color = [0.55, 0.6, 0.65];
/** w, l, r: largura e altura dos olhos; c: curva; t: inclinação; gx, gy: olhar; ho: só contorno; br: brilho; yaw, pit, rol, y, s: postura; or, og: posição e brilho da órbita; rate: quadros por segundo enquanto o estado dura. */
const REST = { w: 0.165, l: 0.055, r: 0.055, c: 0, t: 0, gx: 0, gy: 0, ho: 0, br: 1, yaw: 0, pit: 0, rol: 0, y: 0, s: 1, or: 0.5, og: 0.35 };
type Key = keyof typeof REST; export type Pose = typeof REST & { col: Color; rate: number };
const pose = (p: Partial<Pose>): Pose => ({ ...REST, col: BLUE, rate: 0, ...p });
export const POSES: Record<RobotState, Pose> = {
  idle: pose({}), listening: pose({ l: 0.14, r: 0.14, w: 0.115, rol: 0.1, yaw: 0.16, og: 0.6, rate: 60 }), thinking: pose({ l: 0.1, r: 0.05, w: 0.13, gx: -0.09, gy: 0.11, rol: -0.13, yaw: -0.22, pit: -0.12, og: 1, rate: 30 }),
  speaking: pose({ l: 0.09, r: 0.09, w: 0.14, og: 0.7, rate: 30 }), confirm: pose({ l: 0.15, r: 0.15, w: 0.12, pit: 0.06, s: 1.05, og: 1.1 }), done: pose({ l: 0.062, r: 0.062, c: 1.25, pit: 0.02, col: GREEN }),
  error: pose({ w: 0.15, l: 0.05, r: 0.1, t: 0.38, rol: 0.14, col: AMBER }), offline: pose({ w: 0.15, l: 0.1, r: 0.1, ho: 1, br: 0.8, pit: 0.14, og: 0, col: STEEL }),
};
const SHADER = `precision highp float;uniform float PX;uniform mat3 M;uniform vec4 E,F,G;uniform vec3 C;uniform vec2 O;
const vec3 N=vec3(.1,.9923,.0745);
float smx(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
float bx(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float b2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float vis(vec3 p){vec2 q=p.xy-vec2(0.,.03);return b2(q*vec2(1.+q.y*.1,1.),vec2(.745,.38),.25);}
vec2 mp(vec3 p){float x=abs(p.x),h=bx(p,vec3(.97,.87,.78),.4),o=vis(p);h=smx(h,x*.68+p.y*.733-1.03,.2);h=smx(h,x*.9-p.y*.436-1.,.2);h=smx(h,p.y*.5+p.z*.866-.92,.2);
 float a=max(h,-max(max(o,-h-.2),-p.z)),g=abs(dot(p,N)-.665)-.017;a=max(a,-max(g,-h-.05));
 float l=max(max(h+.055,o+.012),-p.z+.1);return l<a?vec2(l,2.):vec2(a,1.);}
vec3 env(vec3 d,float r){return mix(vec3(.035,.04,.045),vec3(.3,.32,.34),smoothstep(-.7-r,1.+r,d.y))+vec3(1.12,1.1,1.07)*smoothstep(.62-r,.78+r*.6,dot(d,vec3(-.4956,.7137,.4956)))
 +vec3(.825,1.045,1.265)*(1.-smoothstep(.02,.2+r,abs(d.x-.8)))*smoothstep(-.8,.2,d.y)+vec3(.08,.053,.032)*smoothstep(.5-r,1.,dot(d,vec3(.3563,-.8145,.4581)));}
float eye(vec2 e,float s,float h){vec2 c=e-vec2(s*.33,.03)-F.xy;float a=E.w*s,k=cos(a),n=sin(a);c=mat2(k,-n,n,k)*c;c.y+=E.z*(min(c.x*c.x,E.x*E.x)*4.6-.075);vec2 b=vec2(E.x,max(h,.012));return b2(c,b,min(b.x,b.y));}
void main(){vec2 uv=gl_FragCoord.xy*PX-1.;vec3 o=vec3(0,0,7),w=normalize(vec3(uv*1.27,0)-o),ro=(o-vec3(0,G.z,0))*M/G.x,rd=w*M,p,col;
 float L=length(ro),t=L-2.,md=9.,q=PX*1.27/G.x,bt=t;vec2 h;bool ok=false;
 for(int i=0;i<64;i++){h=mp(ro+rd*t);if(h.x<md){md=h.x;bt=t;}if(h.x<.0012){ok=true;break;}t+=h.x*.92;if(t>L+2.)break;}
 float al=ok?1.:1.-smoothstep(0.,q*1.2,md);if(al<.01){gl_FragColor=vec4(0);return;}
 p=ro+rd*(ok?t:bt);h=mp(p);vec2 e=vec2(.0015,0);
 vec3 n=normalize(vec3(mp(p+e.xyy).x-mp(p-e.xyy).x,mp(p+e.yxy).x-mp(p-e.yxy).x,mp(p+e.yyx).x-mp(p-e.yyx).x)),W=M*n,r=reflect(w,W);
 float ao=clamp(.35+.65*mp(p+n*.14).x/.14,0.,1.),fr=pow(1.-max(dot(-w,W),0.),5.);
 if(h.y==2.){vec3 f=refract(rd,n,.72),y=p+f*(.17/max(-f.z,.3));float d=min(eye(y.xy,-1.,E.y),eye(y.xy,1.,F.z)),px=q*1.1;if(F.w>.01)d=mix(d,abs(d)-.016,F.w);
  col=vec3(.004,.006,.009)+C*G.y*(.95*(1.-smoothstep(-px,px,d))+.13*exp(-max(d,0.)*13.));col=col*(1.-smoothstep(-.02,.0,vis(vec3(y.xy,1.))))+env(r,.02)*(.035+.6*fr);}
 else{vec3 gf=vec3(.05,.055,.06)*env(W,.9)+(.028+.22*fr)*env(r,.45),ti=vec3(.58,.576,.563)*env(r,.28)+.05*env(W,.9);col=(p.z<-.08?gf:p.z>0.&&vis(p)<.03?gf*.6:ti)*ao;
  if(abs(dot(p,N)-.665)<.0185){float a=abs(mod(atan(p.x,p.z)-O.x+3.1416,6.2832)-3.1416);col=vec3(.012)+vec3(1.5,.75,.195)*(1.-smoothstep(.2,.42,a))*(.55+O.y);}}
 col=col/(col*.55+.62);gl_FragColor=vec4(pow(max(col,0.),vec3(.4545)),1.)*al;}`;
/** Põe o robô no lugar da imagem parada. Sem WebGL, a imagem fica e o texto ao lado continua dizendo o estado. */
export function mount(el: HTMLElement): { state(s: RobotState): void; stop(): void } {
  const none = { state() {}, stop() {} }, cv = document.createElement('canvas'), still = el.querySelector('img'), n = Math.round((el.clientWidth || 44) * Math.min(3, Math.max(1, devicePixelRatio)) * 1.5); cv.width = cv.height = n;
  const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' }); if (!gl) return none;
  const pr = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'], [gl.FRAGMENT_SHADER, SHADER]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); }
  gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return none; gl.useProgram(pr); gl.viewport(0, 0, n, n);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const at = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['PX', 'M', 'E', 'F', 'G', 'C', 'O'].map((k) => [k, gl.getUniformLocation(pr, k)])) as Record<string, WebGLUniformLocation | null>;
  const P = Object.fromEntries((Object.keys(REST) as Key[]).map((k) => [k, spring(REST[k], ['yaw', 'pit', 'rol', 'y', 's'].includes(k) ? MOVE : k === 'or' ? TURN : FADE)])) as Record<Key, Spring>, C = BLUE.map((c) => spring(c, FADE)), lid = spring(1, [1400, 0.9]);
  let now: RobotState = 'idle', raf = 0, timer = 0, blink = 0, last = 0, dead = false;
  const draw = (ms: number) => {
    const t = ms / 1000, b = Math.max(0.06, lid.x); let l = P.l.x, r = P.r.x, gx = P.gx.x, rol = P.rol.x, or = P.or.x;
    if (now === 'listening' || now === 'speaking') { const a = 0.7 + 0.75 * Math.abs(Math.sin(t * 7.1) * Math.sin(t * 3.3 + 1) + 0.3 * Math.sin(t * 17)); l *= a; r *= a; } if (now === 'thinking') { gx += Math.sin(t * 2.1) * 0.05; rol += Math.sin(t * 1.4) * 0.03; or = t * 2; }
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(P.yaw.x), Math.sin(P.yaw.x), Math.cos(P.pit.x), Math.sin(P.pit.x), Math.cos(rol), Math.sin(rol)] as [number, number, number, number, number, number], big = 1.22;
    gl.uniform1f(u.PX!, 2 / n); gl.uniformMatrix3fv(u.M!, false, [cr * cy, sr * cy, -sy, cr * sy * sp - sr * cp, sr * sy * sp + cr * cp, cy * sp, cr * sy * cp + sr * sp, sr * sy * cp - cr * sp, cy * cp]);
    gl.uniform4f(u.E!, P.w.x * big, l * b * big, P.c.x, P.t.x); gl.uniform4f(u.F!, gx, P.gy.x, r * b * big, P.ho.x); gl.uniform4f(u.G!, P.s.x, P.br.x, P.y.x, 0); gl.uniform3f(u.C!, C[0]!.x, C[1]!.x, C[2]!.x); gl.uniform2f(u.O!, or, P.og.x); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const tick = (ms: number) => { raf = 0; if (dead) return; const dt = last ? Math.min(40, ms - last) : 16; last = ms; let moving = false; for (const s of [...Object.values(P), ...C, lid]) moving = step(s, dt) || moving; draw(ms); const rate = POSES[now].rate; if (document.hidden) return; if (moving || rate > 30) raf = requestAnimationFrame(tick); else if (rate) timer = window.setTimeout(kick, 1000 / rate - 8); else last = 0; };
  const kick = () => { clearTimeout(timer); if (!raf && !dead) raf = requestAnimationFrame(tick); };
  const wink = () => { blink = window.setTimeout(() => { if (!document.hidden && (now === 'idle' || now === 'confirm')) { lid.x = 0.06; kick(); } wink(); }, 3800 + Math.random() * 4200); };
  const seen = () => { if (!document.hidden) { last = 0; kick(); } }, api = {
    state(s: RobotState) { now = s; const p = POSES[s]; for (const k of Object.keys(REST) as Key[]) P[k].to = p[k]; p.col.forEach((c, i) => { C[i]!.to = c; }); if (s === 'done') P.pit.v = 5; if (s === 'error') P.yaw.v = 9; kick(); },
    stop() { dead = true; cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(blink); document.removeEventListener('visibilitychange', seen); cv.remove(); if (still) still.hidden = false; gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  cv.setAttribute('aria-hidden', 'true'); cv.addEventListener('webglcontextlost', () => { if (!dead) api.stop(); }); document.addEventListener('visibilitychange', seen); draw(0); if (still) still.hidden = true; el.append(cv); wink(); kick(); return api;
}
