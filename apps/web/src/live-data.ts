/**
 * Área "Ao vivo" do painel: o contrato lido da central e as contas puras (junção, ritmo, traçado e percurso). Nada aqui toca na tela.
 * Regra que vale para o arquivo todo: só existe percurso se existe pedido registrado, e ele passa pelos pontos na ordem em que a central os gravou.
 */
export type NodeState = 'available' | 'processing' | 'waiting' | 'limit' | 'degraded' | 'unavailable' | 'disconnected' | 'unknown';
export type RunState = 'running' | 'done' | 'failed';
export interface LiveNode { id: string; kind: 'core' | 'user' | 'provider' | 'service'; label: string; state: NodeState; detail: string | null; ok: number; fail: number; p95_ms: number | null; used: number | null; limit: number | null; running: number; last_at: number | null; tokens: number }
export interface Hop { node: string; at: number; ms: number | null; state: RunState }
export interface Trace { seq: number; id: string; at: number; ended: number | null; platform: string; route: string | null; state: RunState; hops: Hop[] }
export interface Totals { accounts: number; devices: number; active_accounts_5m: number; active_accounts_today: number; active_devices_today: number; first_p50_ms: number | null; first_p95_ms: number | null; running: number; asks_today: number; saved_calls: number; tokens_today: number; tokens_saved_estimate: number | null; p50_ms: number | null; p95_ms: number | null; p99_ms: number | null; errors_today: number }
export interface Alert { node: string; label: string; used: number; limit: number; level: 'warn' | 'critical' }
export interface Role { id: string; label: string; state: 'working' | 'available' | 'off'; working: number; today: number }
export interface System {
  roles: Role[]; platforms: Array<{ platform: string; total: number; active: number }>; queues: { same_question: number; operations: Record<string, number>; reviews: number; uploads: number; builds: number };
  database: { written: number; written_limit: number; read: number; read_limit: number; size: number | null; size_limit: number; answered_ms: number };
  versions: Array<{ platform: string; channel: string; version_name: string; version_code: number; size: number; downloads: number; published_at: number }>; packs: { items: Array<{ name: string; version: number; channel: string; size: number; downloads: number }>; reads: number; reads_limit: number };
  health: { errors: number; incidents_24h: number; resting: string[]; backup: { at: number; ok: number } | null; maintenance: string | null };
}
export interface LiveView { system?: System; now: number; nodes: LiveNode[]; traces: Trace[]; seq: number; totals: Totals; alerts: Alert[] }
export interface Day { day: string; ok: number; fail: number; tokens: number }
export interface NodeDetail { node: LiveNode; days: Day[]; recent: Trace[]; models: Array<{ id: string; calls: number }> }
export interface Account { id: string; devices: number; created_at: number; last_seen_day: string | null; blocked: boolean; google: boolean; /** Um por aparelho, do mais recente ao mais antigo. */ apps?: Array<{ platform: string; version: string | null; last_seen_day: string | null }> }
export type Api = <T = any>(method: string, path: string, body?: unknown) => Promise<T>;
export type Span = '15m' | '1h' | '24h' | '7d';
export const SPANS: ReadonlyArray<readonly [Span, string]> = [['15m', '15 min'], ['1h', '1 h'], ['24h', '24 h'], ['7d', '7 dias']];
interface Stats { n: number; p50_ms: number | null; p95_ms: number | null }
export interface WindowView { window: Span; from: number; to: number; source: 'requests' | 'days'; covered_from: number | null; days_recorded: number | null; truncated: boolean; asks: number; answered: number; failed: number | null; running: number | null; errors: number | null; reused: number; accounts: number | null; voice: { n: number; failed: number }; latency: Stats; exact: boolean; first: Stats | null; platforms: Array<{ platform: string; asks: number }> | null; providers: Array<{ id: string; label: string; ok: number; fail: number } & Stats> }
interface VoiceSum { ok: number; silent: number; fail: number; quota: number; seconds: number; neurons: number; latency: Stats }
export interface VoiceView { central: { state: string; resting_until: number | null }; today: VoiceSum; days14: VoiceSum; days_recorded: number; quotas: Record<'neurons' | 'tries', { used: number; limit: number }>; platforms_24h: Array<{ platform: string; n: number; failed: number }>; packs: { items: Array<{ id: string; name: string; version: number; channel: string; size: number; status: string; downloads: number }> }; agents: Array<{ n: number; id: string; status: 'implemented' | 'partial' | 'pending'; note?: string }> }

export const KEEP = 60, FRESH = 60_000, CROWD = 40;
/** Junta a leitura nova à anterior. O mesmo pedido chega de novo quando muda; vale o de maior `seq`. */
export function merge(old: Trace[], fresh: Trace[]): Trace[] {
  const all = new Map(old.map((t) => [t.id, t])); for (const t of fresh) { const was = all.get(t.id); if (!was || t.seq >= was.seq) all.set(t.id, t); }
  const list = [...all.values()].sort((a, b) => b.at - a.at || b.seq - a.seq); let n = 0; return list.filter((t) => t.state === 'running' || n++ < KEEP);
}
/** Um pedido vive no máximo um minuto. Se a central não contou o fim dele, a execução se perdeu: é falha, não trabalho. */
export const settle = (list: Trace[], now: number): Trace[] => list.map((t) => (t.state === 'running' && now - t.at > 60_000 ? { ...t, state: 'failed', hops: t.hops.map((h) => (h.state === 'running' ? { ...h, state: 'failed' } : h)) } : t));
/** Em andamento, sempre se mostra. Concluído, só se acabou há pouco: o que é antigo fica na lista e não se move sozinho. */
export const plays = (t: Trace, now: number): boolean => t.hops.length > 0 && (t.state === 'running' || now - (t.ended ?? t.at) <= FRESH);
/** 3 s com movimento; 10 s depois de um minuto parado ou de dez minutos de tela aberta, porque cada leitura gasta a cota do banco; e recuo dobrado até 60 s quando a central não responde. */
export const pace = (quietMs: number, failures: number, openMs = 0): number => failures ? Math.min(60_000, 3000 * 2 ** failures) : quietMs >= 60_000 || openMs >= 600_000 ? 10_000 : 3000;

const NUM = (n: number): string => n.toLocaleString('pt-BR'), NONE = 'não registrado';
export const measured = (n: number | null | undefined, unit = ''): string => n ? NUM(n) + unit : NONE;
export const time = (ms: number | null | undefined): string => !ms ? NONE : ms < 1000 ? `${NUM(Math.round(ms))} ms` : `${(ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`;
export const megabytes = (n: number): string => n < 1e6 ? '< 1 MB' : `${NUM(Math.round(n / 1e6))} MB`;
export const ago = (ms: number): string => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `há ${s} s` : s < 3600 ? `há ${Math.round(s / 60)} min` : s < 86_400 ? `há ${Math.round(s / 3600)} h` : `há ${Math.round(s / 86_400)} d`; };
/** Os números do dia. Zero só aparece como zero quando houve medição; o resto diz que não há registro. */
export const figures = (t: Totals): Array<[string, string, string?]> => [
  ['Em andamento', NUM(t.running)], ['Perguntas hoje', NUM(t.asks_today)], ['Contas ativas em 5 min', NUM(t.active_accounts_5m)], ['Contas ativas hoje', NUM(t.active_accounts_today)], ['Aparelhos ativos hoje', NUM(t.active_devices_today)], ['Erros hoje', NUM(t.errors_today)],
  ['Latência p50', time(t.p50_ms)], ['Latência p95', time(t.p95_ms)], ['Latência p99', time(t.p99_ms)], ['Primeiro texto p50', time(t.first_p50_ms)], ['Primeiro texto p95', time(t.first_p95_ms)], ['Tokens hoje', t.asks_today ? measured(t.tokens_today) : NUM(t.tokens_today)],
  ['Chamadas evitadas', NUM(t.saved_calls)], ['Tokens poupados', t.tokens_saved_estimate === null ? NONE : NUM(t.tokens_saved_estimate), t.tokens_saved_estimate === null ? undefined : 'estimativa'], ['Contas', NUM(t.accounts)], ['Aparelhos', NUM(t.devices)],
].map(([a, b, c]) => c ? [a!, b!, c] : [a!, b!]);
const NO = 'Sem dados', share = (n: number, all: number): string => all ? `${NUM(n)} (${(100 * n / all).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)` : NO, hour = (ms: number): string => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(', ', ' às ');
/** Uma janela em texto. Sem amostra não há número, e cada limite do registro é dito. */
export function inWindow(v: WindowView): { figures: Array<[string, string, string?]>; notes: string[] } {
  const some = v.asks > 0, days = v.source === 'days', band = v.exact ? undefined : 'topo da faixa', ms = (n: number, x: number | null): string => n ? time(x) : NO, notes: string[] = [];
  const figures: Array<[string, string, string?]> = [['Pedidos respondidos', some ? NUM(v.answered) : NO], ...(v.running === null ? [] : [['Em andamento', NUM(v.running)] as [string, string]]), v.failed === null ? ['Erros da central', days && v.days_recorded ? NUM(v.errors ?? 0) : NO] : ['Com falha', some ? share(v.failed, v.asks) : NO],
    ['Tempo p50', ms(v.latency.n, v.latency.p50_ms), ...(v.latency.n && band ? [band] : [])] as [string, string, string?], ['Tempo p95', ms(v.latency.n, v.latency.p95_ms), ...(v.latency.n && band ? [band] : [])] as [string, string, string?], ['Medições de tempo', v.latency.n ? NUM(v.latency.n) : NO],
    ['Primeiro texto p95', v.first?.n ? time(v.first.p95_ms) : NO, ...(v.first?.n ? [`${NUM(v.first.n)} medições`] : [])] as [string, string, string?], ['Reaproveitados', v.answered ? share(v.reused, v.answered) : NO], ['Contas ativas', v.accounts === null || !v.accounts ? NO : NUM(v.accounts)], ['Transcrições de voz', v.voice.n ? `${NUM(v.voice.n)}${v.voice.failed ? `, ${NUM(v.voice.failed)} com falha` : ''}` : NO]];
  for (const p of v.platforms ?? []) figures.push([`Pedidos: ${{ android: 'Android', windows: 'Windows', web: 'Navegador', linux: 'Linux', macos: 'macOS' }[p.platform] ?? p.platform}`, NUM(p.asks)]);
  if (days) notes.push(`Totais por dia, de ${new Date(v.from).toISOString().slice(5, 10).split('-').reverse().join('/')} até agora: há registro em ${NUM(v.days_recorded ?? 0)} de 7 dias. O dia vira às 21h de Brasília. O caminho de cada pedido fica guardado só dois dias, por isso o tempo aqui é o topo da faixa.`);
  else { notes.push('Contado pedido a pedido. Quem foi recusado por limite antes de começar não entra.'); if (!some && !v.voice.n) notes.unshift('Nenhum pedido registrado neste período.'); if (v.covered_from !== null) notes.push(`O pedido mais antigo guardado é de ${hour(v.covered_from)}; antes disso não há registro.`); if (v.truncated) notes.push('Pedidos demais para ler de uma vez: os números valem só para os mais recentes.'); if (v.accounts === null) notes.push('Contas: o código que as distingue muda às 21h de Brasília, então este período não pode ser somado sem contar alguém duas vezes.'); notes.push('Primeiro texto só é somado por dia: veja em 7 dias.'); }
  return { figures, notes };
}
/** Quanto a pessoa esperou: até a resposta sair, sem o que a central grava depois. */
export const took = (t: Trace): number | null => { const out = t.hops.at(-1); return t.state === 'done' && t.hops.length > 1 && out?.node === 'user' ? out.at : t.ended === null ? null : t.ended - t.at; };
export interface Box { x: number; y: number; w: number; h: number }
/** Lugares possíveis para o código ao lado do ponto: direita, esquerda, embaixo, em cima. */
const SPOTS = [['start', 12, 4], ['end', -12, 4], ['middle', 0, 22], ['middle', 0, -14]] as const;
/** O primeiro lugar em que o código cabe sem cobrir nem ficar atrás de um cartão ou de outro código. Sem lugar, ele não aparece: está no cartão e na lista. */
export function free(l: Layout, at: Point, w: number, taken: Box[], last = 0): { i: number; anchor: string; dx: number; dy: number; box: Box } | null {
  const hit = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, cards = [...l.places.values()].map((p): Box => ({ x: p.x - p.w / 2 - 2, y: p.y - p.h / 2 - 2, w: p.w + 4, h: p.h + 4 }));
  for (const i of [last, 0, 1, 2, 3]) { const [anchor, dx, dy] = SPOTS[i] ?? SPOTS[0], x = at.x + dx - (anchor === 'end' ? w : anchor === 'middle' ? w / 2 : 0), box = { x, y: at.y + dy - 11, w, h: 14 }; if (x >= 0 && x + w <= l.width && box.y >= 0 && box.y + 14 <= l.height && ![...cards, ...taken].some((c) => hit(box, c))) return { i, anchor, dx, dy, box }; }
  return null;
}
export const nameOf = (nodes: LiveNode[], id: string): string => nodes.find((n) => n.id === id)?.label ?? id.replace(/^p-/, '');
/** Os últimos `n` dias corridos até o mais recente. Dia sem linha na central vira `null`, não zero. */
export function week(days: Day[], n = 14): Array<{ day: string; row: Day | null }> {
  if (!days.length) return []; const by = new Map(days.map((d) => [d.day, d])), all = [...by.keys()].sort(), first = all[0]!, end = Date.parse(all.at(-1)! + 'T00:00:00Z');
  return Array.from({ length: n }, (_, i) => new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10)).filter((d) => d >= first).map((day) => ({ day, row: by.get(day) ?? null }));
}

export interface Point { x: number; y: number }
export interface Place extends Point { w: number; h: number }
export interface Layout { shape: 'orbit' | 'trunk'; width: number; height: number; core: Point & { r: number }; places: Map<string, Place>; /** Do centro até a borda de cada ponto, em passos iguais. */ spokes: Map<string, Point[]>; rings: Array<{ rx: number; ry: number }>; columns: Array<{ x: number; y: number; w: number; label: string }> }
const STEPS = 160;
/** Reparte uma linha em passos do mesmo comprimento: o ponto anda em velocidade constante, sem acelerar nas curvas. */
function even(raw: Point[]): Point[] {
  const at = [0]; for (let i = 1; i < raw.length; i++) at.push(at[i - 1]! + Math.hypot(raw[i]!.x - raw[i - 1]!.x, raw[i]!.y - raw[i - 1]!.y)); const all = at.at(-1)!; let j = 1;
  return Array.from({ length: STEPS + 1 }, (_, i) => { const d = all * i / STEPS; while (j < raw.length - 1 && at[j]! < d) j++; const a = raw[j - 1]!, b = raw[j]!, k = (d - at[j - 1]!) / (at[j]! - at[j - 1]! || 1); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; });
}
/** Ângulos de uma elipse a partir da esquerda, medidos em cartões: na horizontal cabem menos do que na vertical. */
function ring(rx: number, ry: number, w: number, h: number): { room: number; angle(share: number): number } {
  const N = 720, sum = [0]; for (let i = 1; i <= N; i++) { const a = Math.PI + (i - 1) * 2 * Math.PI / N, b = Math.PI + i * 2 * Math.PI / N; sum.push(sum[i - 1]! + Math.max(Math.abs(Math.cos(b) - Math.cos(a)) * rx / w, Math.abs(Math.sin(b) - Math.sin(a)) * ry / h)); }
  return { room: sum[N]!, angle: (share) => { const d = share * sum[N]!; let i = 0; while (i < N && sum[i]! < d) i++; return Math.PI + i * 2 * Math.PI / N; } };
}
export function layout(nodes: LiveNode[], width: number): Layout {
  const core = nodes.find((n) => n.kind === 'core')?.id, user = nodes.filter((n) => n.kind === 'user'), inner = nodes.filter((n) => n.kind !== 'core' && n.kind !== 'user' && n.kind !== 'provider'), outer = nodes.filter((n) => n.kind === 'provider');
  const places = new Map<string, Place>(), spokes = new Map<string, Point[]>(), out = (l: Omit<Layout, 'width' | 'places' | 'spokes'>): Layout => { if (core) places.set(core, { x: l.core.x, y: l.core.y, w: l.core.r * 2, h: l.core.r * 2 }); return { ...l, width, places, spokes }; };
  if (width >= 780) {
    const height = Math.round(Math.min(580, Math.max(520, width * 0.68))), c = { x: width / 2, y: height / 2 }, W = 136, w = 137, h = 48, rx = width / 2 - W / 2 - 1, ry = height / 2 - h / 2 - 1, ix = rx * 0.54, iy = ry * 0.54, big = ring(rx, ry, W + 8, h + 12), small = ring(ix, iy, w + 2, h + 6);
    if (outer.length + user.length <= big.room && inner.length <= small.room) {
      const on = (a: number, x: number, y: number): Point => ({ x: c.x + Math.cos(a) * x, y: c.y + Math.sin(a) * y }), n = Math.max(1, inner.length), gaps = Array.from({ length: n }, (_, i) => small.angle(i / n)), slots = [...user, ...outer];
      const link = (id: string, p: Place, a: number) => {   // o caminho dos provedores passa pelos vãos do anel de dentro, nunca por trás de um serviço
        const u = on(a, ix * 0.8, iy * 0.8), v = on(a, ix * 1.3, iy * 1.3), dx = v.x - p.x, dy = v.y - p.y, k = Math.min((p.w / 2 + 12) / Math.abs(dx || 1e-6), (p.h / 2 + 12) / Math.abs(dy || 1e-6)), e = { x: p.x + dx * k, y: p.y + dy * k };
        spokes.set(id, even(Array.from({ length: 41 }, (_, i) => { const t = i / 40, s = 1 - t; return { x: s ** 3 * c.x + 3 * s * s * t * u.x + 3 * s * t * t * v.x + t ** 3 * e.x, y: s ** 3 * c.y + 3 * s * s * t * u.y + 3 * s * t * t * v.y + t ** 3 * e.y }; })));
      };
      slots.forEach((s, i) => { const a = big.angle(i / slots.length), p = { ...on(a, rx, ry), w: W, h }; places.set(s.id, p); const far = (g: number) => Math.abs(Math.atan2(Math.sin(g - a), Math.cos(g - a))); link(s.id, p, gaps.reduce((x, g) => far(g) < far(x) ? g : x)); });
      inner.forEach((s, i) => { const a = small.angle((i + 0.5) / n), p = { ...on(a, ix, iy), w, h }; places.set(s.id, p); const dx = c.x - p.x, dy = c.y - p.y, k = Math.min((w / 2 + 12) / Math.abs(dx || 1e-6), (h / 2 + 12) / Math.abs(dy || 1e-6)); spokes.set(s.id, even([c, { x: p.x + dx * k, y: p.y + dy * k }])); });
      return out({ shape: 'orbit', height, core: { ...c, r: 54 }, rings: [{ rx: ix, ry: iy }, { rx, ry }], columns: [] });
    }
  }
  /* Celular, ou gente demais para o anel: um tronco desce do orquestrador e cada linha sai dele. */
  const x = width / 2, r = 46, h = 48, w = Math.min(240, (width - 44) / 2), up = user.length ? h + 26 : 0, c = { x, y: up + r + 1 }, top = c.y + r + 48;
  user.forEach((s, i) => { const uw = 137, px = x + (i - (user.length - 1) / 2) * (uw + 8); places.set(s.id, { x: px, y: h / 2 + 1, w: uw, h }); spokes.set(s.id, even([c, { x: px, y: h + 8 }])); });
  [inner, outer].forEach((list, side) => list.forEach((s, i) => { const d = side ? 1 : -1, y = top + h / 2 + i * (h + 8), e = x + d * 14; places.set(s.id, { x: x + d * (22 + w / 2), y, w, h }); spokes.set(s.id, even([c, { x, y: y - 12 }, ...Array.from({ length: 8 }, (_, k) => { const t = (k + 1) / 8; return { x: x + d * 11 * t * t, y: y - 12 + 12 * (2 * t - t * t) }; }), { x: e, y }])); }));
  return out({ shape: 'trunk', height: top + Math.max(inner.length, outer.length, 1) * (h + 8), core: { ...c, r }, rings: [], columns: [{ x: x - 22 - w, y: top - 30, w, label: 'Serviços' }, { x: x + 22, y: top - 30, w, label: 'Provedores' }] });
}

/** Quem percorre o mapa por um pedido. `hop` é o índice, entre os pontos conhecidos, de onde ele está ou de onde saiu. */
export interface Runner { trace: Trace; hop: number; moving: boolean; since: number; over: number | null; replay: boolean }
export const TRAVEL = 340, REST = 1100;
export const start = (trace: Trace, now: number, replay = false): Runner => ({ trace, hop: 0, moving: false, since: now, over: null, replay });
const known = (t: Trace, l: Layout): Hop[] => t.hops.filter((h) => l.places.has(h.node));
const legs = (a: string, b: string, l: Layout): Array<[string, boolean]> => a === b ? [] : [...(l.spokes.has(a) ? [[a, false] as [string, boolean]] : []), ...(l.spokes.has(b) ? [[b, true] as [string, boolean]] : [])];
const stay = (h: Hop): number => Math.min(500, Math.max(120, h.ms ?? 0));
/**
 * Avança até `now` e diz onde o ponto está. Em pedido em andamento, ele espera no último ponto gravado: não adivinha o próximo.
 * Volta `null` quando acabou.
 */
export function step(r: Runner, now: number, l: Layout): { point: Point; at: string; lit: string[]; ended: boolean; waiting: boolean } | null {
  const hops = known(r.trace, l); if (!hops.length) return null; if (r.hop >= hops.length) r.hop = hops.length - 1; now = Math.max(now, r.since);
  for (;;) {
    const here = hops[r.hop]!, next = hops[r.hop + 1];
    if (r.moving && next) {
      const way = legs(here.node, next.node, l), span = way.length * TRAVEL; if (now - r.since >= span) { r.since += span; r.moving = false; r.hop++; continue; }
      const f = (now - r.since) / TRAVEL, [id, outward] = way[Math.min(way.length - 1, Math.floor(f))]!, k = f % 1, e = k * k * (3 - 2 * k), line = l.spokes.get(id)!, d = (outward ? e : 1 - e) * STEPS, i = Math.min(STEPS - 1, Math.floor(d)), a = line[i]!, b = line[i + 1]!;
      return { point: { x: a.x + (b.x - a.x) * (d - i), y: a.y + (b.y - a.y) * (d - i) }, at: here.node, lit: trail(hops, r.hop + 1), ended: false, waiting: false };
    }
    if (next && now - r.since >= stay(here)) { r.since += stay(here); r.moving = true; continue; }
    const last = !next, ended = last && r.trace.state !== 'running' && now - r.since >= stay(here); if (ended) { r.over ??= now; if (now - r.over >= REST) return null; }
    return { point: l.spokes.get(here.node)?.at(-1) ?? l.core, at: here.node, lit: trail(hops, r.hop), ended, waiting: last && r.trace.state === 'running' };
  }
}
const trail = (hops: Hop[], to: number): string[] => [...new Set(hops.slice(0, to + 1).map((h) => h.node))];
