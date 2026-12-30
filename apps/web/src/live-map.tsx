import { CLIPS, LOOK, frame, type Clip } from '@nexus/design/ghost';
import type { RobotState } from '@nexus/design';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CROWD, ago, free, layout, type Box, plays, start, step, type Layout, type LiveNode, type NodeState, type RunState, type Runner, type Trace } from './live-data.ts';

export const SAY: Record<NodeState | 'done' | 'failed', string> = { available: 'Disponível', processing: 'Processando', waiting: 'Aguardando', limit: 'Limite atingido', degraded: 'Degradado', unavailable: 'Indisponível', disconnected: 'Desconectado', unknown: 'Sem evidência', done: 'Concluído', failed: 'Falhou' };
/** Cada estado tem um desenho próprio: dá para distinguir sem ver a cor. */
const MARK: Record<string, string> = { available: 'M8 5.4a2.6 2.6 0 1 0 0 5.2a2.6 2.6 0 1 0 0-5.2', processing: 'M8 2.5a5.5 5.5 0 1 1-5.5 5.5M8 8h.01', waiting: 'M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M8 5v3.2l2 1.3', limit: 'M2.5 13V9.5M6.2 13V7M9.8 13V4.5M13.5 13V2.5M2 15h12', degraded: 'M8 2.5L14 13.5H2zM8 6.5v3M8 11.6h.01', unknown: 'M5.8 6a2.2 2.2 0 1 1 3.3 1.9c-.8.5-1.1.9-1.1 1.8M8 12.4h.01', unavailable: 'M4 4l8 8M12 4l-8 8', disconnected: 'M6.5 4.5H5a3.5 3.5 0 0 0 0 7h1.5M9.5 4.5H11a3.5 3.5 0 0 1 0 7H9.5M8 2v2M8 12v2', replay: 'M3 8a5 5 0 1 0 1.6-3.7M3 2.5v3h3', done: 'M3 8.5l3.3 3.3L13 5', failed: 'M4 4l8 8M12 4l-8 8' };
export const Mark = ({ state }: { state: string }) => <svg class="mark" data-state={state} viewBox="0 0 16 16" aria-hidden="true"><path d={MARK[state] ?? MARK.waiting} /></svg>;
export const runMark = (s: RunState): keyof typeof SAY => s === 'running' ? 'processing' : s;
const calm = (): boolean => matchMedia('(prefers-reduced-motion:reduce)').matches;

/** GHOST ONE, os mesmos quadros da cápsula, no tamanho em que foram desenhados. Acorda só na hora do próximo quadro, e nem isso quando não está à vista. */
function Ghost({ state }: { state: RobotState }) {
  const el = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = el.current?.getContext('2d'); if (!g) return; const name = LOOK[state].clip, c: Clip = CLIPS[name], img = new Image(); let raf = 0, timer = 0, shown = -1, t0 = 0, near = true;
    const wake = () => { clearTimeout(timer); if (!raf && img.naturalWidth && near && !document.hidden) raf = requestAnimationFrame(draw); }, draw = (now: number) => { raf = 0; t0 ||= now; const f = calm() ? Math.round(c.frames * 0.37) : frame(c, now - t0, 0); if (f !== shown) { shown = f; g.clearRect(0, 0, 96, 96); g.drawImage(img, f % 8 * 96, Math.floor(f / 8) * 96, 96, 96, 0, 0, 96, 96); } if (!calm()) timer = window.setTimeout(wake, c.ms / c.frames - (now - t0) % (c.ms / c.frames)); };
    const see = new IntersectionObserver(([e]) => { near = !!e?.isIntersecting; wake(); }); see.observe(el.current!); document.addEventListener('visibilitychange', wake);
    img.onload = wake; img.src = `/ghost/${name}.webp`; return () => { img.onload = null; see.disconnect(); document.removeEventListener('visibilitychange', wake); clearTimeout(timer); cancelAnimationFrame(raf); near = false; };
  }, [state]);
  return <canvas ref={el} width={96} height={96} aria-hidden="true" />;
}

const path = (p: Array<{ x: number; y: number }>): string => 'M' + p.map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join('L'), DOTS = Array.from({ length: CROWD }, (_, i) => i), TAGS = 3;
const PAID = 'Bloqueado: pago', /** O motivo cabe no cartão; "desconectado" sozinho não diz o que fazer. */ WHY: Record<string, string> = { [PAID]: PAID, 'Sem chave configurada': 'Sem credencial', 'Desligado no painel': 'Desativado', 'Desligada no painel': 'Desativada', 'Todos os modelos estão desligados': 'Desativado' }, stateText = (n: LiveNode): string => n.state === 'disconnected' && WHY[n.detail ?? ''] || SAY[n.state] || n.state;
/** O que a segunda linha do cartão diz. Um pedido só aparece pelo código dele. Quem está bem não pede atenção: fica só o sinal. */
const under = (n: LiveNode, traces: Trace[]): string => n.running === 1 ? `${traces.find((t) => t.state === 'running' && t.hops.some((h) => h.node === n.id && h.state === 'running'))?.id ?? '1'} em curso` : n.running > 0 ? `${n.running} em curso` : n.state === 'available' ? '' : stateText(n);
export interface Replay { trace: Trace; turn: number }
export function LiveMap({ nodes, traces, clock, online, chosen, replay, onNode, onTrace, onPlaying }: { nodes: LiveNode[]; traces: Trace[]; /** Hora da central agora. */ clock(): number; online: boolean; chosen: Trace | undefined; replay: Replay | undefined; onNode(id: string): void; onTrace(id: string): void; onPlaying(n: number, hidden: number, /** O pedido antigo que o dono mandou repetir. */ replay: string): void }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0), shape = nodes.map((n) => n.id + n.kind).join(), l = useMemo<Layout | null>(() => width ? layout(nodes, width) : null, [shape, width]);
  const run = useRef(new Map<string, Runner>()), seen = useRef(new Set<string>()), now = useRef({ l, clock, chosen, online, onPlaying }), wake = useRef<() => void>(() => {}); now.current = { l, clock, chosen, online, onPlaying };
  useLayoutEffect(() => { const e = box.current!, fit = () => setWidth(Math.round(e.clientWidth)); fit(); const o = new ResizeObserver(fit); o.observe(e); return () => o.disconnect(); }, []);

  /* Pedido novo entra no mapa uma única vez; o que mudou só atualiza quem já está andando. */
  useEffect(() => { let late = 0; for (const t of traces) { const r = run.current.get(t.id); if (r) r.trace = t; else if (!seen.current.has(t.id) && plays(t, clock())) run.current.set(t.id, start(t, performance.now() + 70 * late++)); seen.current.add(t.id); } wake.current(); }, [traces]);
  useEffect(() => { if (replay) { run.current.set(replay.trace.id, start(replay.trace, performance.now(), true)); wake.current(); } }, [replay]);
  useEffect(() => wake.current(), [l, chosen, online]);

  useEffect(() => {
    const root = box.current!; let raf = 0, told = '', timer = 0;
    const draw = (ms: number) => {
      raf = 0; const { l, clock, chosen, online, onPlaying } = now.current; if (!l) return; const lit = new Set<string>(chosen?.hops.map((h) => h.node)), still = calm(), dots = root.querySelectorAll<SVGGElement>('.dot'), crowd = new Map<string, number>(), taken: Box[] = []; let i = 0, moving = false;
      for (const [id, r] of run.current) {
        const at = step(r, ms, l); if (!at) { run.current.delete(id); continue; } if (i >= dots.length) { i++; continue; }
        moving ||= !at.waiting; (still ? r.trace.hops.map((h) => h.node) : at.lit).forEach((n) => lit.add(n)); const d = dots[i++]!; d.dataset.id = id;
        let { x, y } = at.point; if (!r.moving) { const n = crowd.get(at.at) ?? 0; crowd.set(at.at, n + 1); const way = l.spokes.get(at.at), lane = (n % 5 % 2 ? 1 : -1) * Math.ceil((n % 5) / 2), row = Math.floor(n / 5); if (l.shape === 'orbit' && way) { const e = way.at(-1)!, f = way.at(-8)!, d = Math.hypot(e.x - f.x, e.y - f.y) || 1, ux = (e.x - f.x) / d, uy = (e.y - f.y) / d; x += -uy * lane * 11 - ux * row * 11; y += ux * lane * 11 - uy * row * 11; } else y += lane * 9; }
        const look = at.ended ? r.trace.state : r.trace.state === 'running' ? 'running' : 'replay'; if (d.dataset.look !== look) d.dataset.look = look; if (d.dataset.wait !== String(at.waiting)) d.dataset.wait = String(at.waiting);
        d.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; d.style.opacity = still ? '0' : '1';
        const tag = d.querySelector('text')!, words = Math.hypot(x - l.core.x, y - l.core.y) < l.core.r + 4 || run.current.size > TAGS && chosen?.id !== id ? '' : r.trace.state === 'running' ? r.trace.id : `${r.trace.id}, ${ago(clock() - (r.trace.ended ?? r.trace.at))}`;
        const spot = words ? free(l, { x, y }, words.length * 6.6, taken, Number(tag.dataset.spot ?? 0)) : null, shown = spot ? words : ''; if (tag.textContent !== shown) tag.textContent = shown;
        if (spot) { taken.push(spot.box); if (tag.dataset.spot !== String(spot.i)) { tag.dataset.spot = String(spot.i); tag.setAttribute('text-anchor', spot.anchor); tag.setAttribute('x', String(spot.dx)); tag.setAttribute('y', String(spot.dy)); } }
      }
      for (let k = Math.min(i, dots.length); k < dots.length; k++) if (dots[k]!.style.opacity !== '0') { dots[k]!.style.opacity = '0'; delete dots[k]!.dataset.id; delete dots[k]!.dataset.look; }
      if (lit.size) for (const [id] of l.places) if (nodes0().get(id) === 'core') lit.add(id);
      root.querySelectorAll<HTMLElement>('[data-node]').forEach((e) => { const on = String(lit.has(e.dataset.node!)); if (e.dataset.lit !== on) e.dataset.lit = on; });
      const full = String(run.current.size > 12); if (root.dataset.full !== full) root.dataset.full = full;
      const old = [...run.current.values()].find((r) => r.replay)?.trace.id ?? '', say = `${run.current.size} ${Math.max(0, i - dots.length)} ${old}`; if (say !== told) { told = say; onPlaying(run.current.size, Math.max(0, i - dots.length), old); }
      /* Todos à espera da próxima leitura: parar de desenhar até ela chegar. */
      if (moving && online) { if (still) { clearTimeout(timer); timer = window.setTimeout(wake.current, 200); } else raf = requestAnimationFrame(draw); }
    };
    const nodes0 = () => new Map([...root.querySelectorAll<HTMLElement>('button[data-node]')].map((e) => [e.dataset.node!, e.dataset.kind!]));
    wake.current = () => { if (!raf) raf = requestAnimationFrame(draw); }; wake.current(); return () => { cancelAnimationFrame(raf); clearTimeout(timer); raf = -1; };
  }, []);

  const busy = nodes.some((n) => n.running > 0) || traces.some((t) => t.state === 'running');
  return <div class="map" ref={box} data-shape={l?.shape} data-online={online} style={{ height: l ? l.height + 'px' : '520px' }}>{l && <>
    <svg width={l.width} height={l.height} aria-hidden="true">
      {l.rings.map((r) => <ellipse class="orbit" cx={l.core.x} cy={l.core.y} rx={r.rx} ry={r.ry} />)}
      {[...l.spokes].map(([id, p]) => <path key={'-' + id} class="spoke" d={path(p)} />)}
      {[...l.spokes].map(([id, p]) => <path key={id} class="spoke on" data-node={id} data-lit="false" d={path(p)} />)}
      <g class="dots">{DOTS.map((i) => <g class="dot" key={i} onClick={(e) => { const id = e.currentTarget.dataset.id; if (id) onTrace(id); }}><circle class="halo" r="9" /><circle class="bead" r="5" /><path class="broke" d="M-3.5-3.5l7 7M3.5-3.5l-7 7" /><text x="12" y="4" /></g>)}</g>
    </svg>
    {l.columns.map((c) => <p class="soft side" key={c.label} style={{ left: c.x + 'px', top: c.y + 'px', width: c.w + 'px' }}>{c.label}</p>)}
    {nodes.map((n) => { const p = l.places.get(n.id); if (!p) return null; const more = under(n, traces); return <button type="button" key={n.id} class={n.kind === 'core' ? 'node core' : 'node'} data-node={n.id} data-kind={n.kind} data-lit="false" data-state={n.state} title={n.label} aria-label={`${n.label}: ${stateText(n)}${n.running ? `, ${n.running} em andamento` : ''}. Ver detalhes`} onClick={() => onNode(n.id)} style={{ left: p.x - p.w / 2 + 'px', top: p.y - p.h / 2 + 'px', width: p.w + 'px', height: p.h + 'px' }}>
      {n.kind === 'core' ? <Ghost state={!online ? 'offline' : n.state === 'unavailable' ? 'error' : busy ? 'executing' : 'idle'} /> : <><Mark state={n.state} /><span class="name" data-long={n.label.length > 12}><span>{n.label}</span>{more && <small>{more}</small>}</span></>}</button>; })}
  </>}</div>;
}
