import { expect, test } from 'vitest';
import { REST, TRAVEL, ago, figures, layout, measured, merge, settle, pace, plays, start, step, week } from '../src/live-data.ts';
import { WAYS, node, nodes, trace, view } from './live-sim.ts';
const NOW = 1_800_000_000_000, wide = layout(nodes(NOW), 848), slim = layout(nodes(NOW), 328);
/** Anda de 16 em 16 ms e devolve a ordem dos pontos visitados e quanto durou. */
const walk = (t: ReturnType<typeof trace>, max = 60_000) => { const r = start(t, 0), order: string[] = []; for (let ms = 0; ms < max; ms += 16) { const at = step(r, ms, wide); if (!at) return { order, ms }; if (order.at(-1) !== at.at) order.push(at.at); } return { order, ms: Infinity }; };

test('o ponto passa pelos lugares do pedido, na ordem gravada, e some no fim', () => { for (const way of WAYS) { const w = walk(trace(1, NOW, way)); expect(w.order).toEqual(way); expect(w.ms).toBeLessThan(20_000); expect(w.ms).toBeGreaterThan(REST + TRAVEL); } });
test('pedido em andamento espera no último ponto conhecido e só segue quando a central diz para onde', () => {
  const r = start(trace(1, NOW, ['user', 'nexus', 'cache'], 'running'), 0); let at = step(r, 30_000, wide)!; expect([at.at, at.waiting, at.ended]).toEqual(['cache', true, false]); expect(step(r, 60_000, wide)!.point).toEqual(at.point);
  r.trace = trace(2, NOW, ['user', 'nexus', 'cache', 'p-gemini']); at = step(r, 60_010, wide)!; expect(at.lit).toContain('p-gemini'); let last = at; for (let ms = 60_010; ms < 70_000; ms += 16) { const s = step(r, ms, wide); if (!s) break; last = s; } expect([last.at, last.ended]).toEqual(['p-gemini', true]);
});
test('sem percurso ou só com pontos desconhecidos, nada se move', () => { expect(step(start(trace(1, NOW, []), 0), 100, wide)).toBeNull(); expect(step(start(trace(1, NOW, ['x', 'y']), 0), 100, wide)).toBeNull(); expect(plays(trace(1, NOW, []), NOW)).toBe(false); });
test('ponto desconhecido no meio é pulado no mapa, sem quebrar a ordem', () => expect(walk(trace(1, NOW, ['user', 'nexus', 'novo', 'cache'])).order).toEqual(['user', 'nexus', 'cache']));
test('concluído há pouco pode ser mostrado; antigo, não', () => { expect(plays(trace(1, NOW - 9000, WAYS[1]!), NOW)).toBe(true); expect(plays(trace(1, NOW - 300_000, WAYS[1]!), NOW)).toBe(false); expect(plays(trace(1, NOW - 300_000, WAYS[1]!, 'running'), NOW)).toBe(true); });
test('ritmo: 3 s, 10 s depois de um minuto parado, recuo em erro com teto', () => { expect([pace(0, 0), pace(59_999, 0), pace(60_000, 0), pace(0, 1), pace(0, 2), pace(0, 9)]).toEqual([3000, 3000, 10_000, 6000, 12_000, 60_000]); });
test('junção: a versão mais nova do pedido vale, a lista não cresce sem fim e quem está em andamento fica', () => {
  const a = trace(1, NOW, WAYS[1]!, 'running'), b = { ...trace(1, NOW, WAYS[1]!), seq: 5 }; expect(merge([a], [b])).toEqual([b]); expect(merge([b], [a])).toEqual([b]);
  const many = Array.from({ length: 100 }, (_, i) => trace(i + 10, NOW + i, WAYS[0]!)); const all = merge([a], many); expect(all).toHaveLength(61); expect(all).toContain(a);
});
test('nenhum cartão encosta em outro nem sai do mapa, no anel e no tronco', () => {
  for (const [l, w] of [[wide, 848], [slim, 328], [layout(nodes(NOW), 788), 788], [layout(nodes(NOW), 740), 740], [layout(nodes(NOW), 680), 680], [layout(nodes(NOW), 1048), 1048], [layout([...nodes(NOW), ...Array.from({ length: 20 }, (_, i) => node('p-' + i, 'provider', 'x'))], 848), 848]] as const) {
    const p = [...l.places]; for (const [i, [a, x]] of p.entries()) { expect(x.x - x.w / 2, a).toBeGreaterThanOrEqual(0); expect(x.x + x.w / 2, a).toBeLessThanOrEqual(w); expect(x.y - x.h / 2, a).toBeGreaterThanOrEqual(0); expect(x.y + x.h / 2, a).toBeLessThanOrEqual(l.height); for (const [b, y] of p.slice(i + 1)) expect(Math.abs(x.x - y.x) >= (x.w + y.w) / 2 || Math.abs(x.y - y.y) >= (x.h + y.h) / 2, `${w}: ${a} e ${b}`).toBe(true); }
  }
  expect([wide.shape, slim.shape]).toEqual(['orbit', 'trunk']); expect(layout([], 848).places.size).toBe(0);
});
test('número sem medição diz que não há registro; economia é sempre estimativa', () => {
  const t = view(NOW, [], 0).totals, of = (x: typeof t) => Object.fromEntries(figures(x).map(([k, v, n]) => [k, n ? `${v} ${n}` : v])); expect(of(t)['Latência p99']).toBe('não registrado'); expect(of(t)['Tokens poupados']).toBe('61.400 estimativa'); expect(of({ ...t, tokens_today: 0 })['Tokens hoje']).toBe('não registrado'); expect(of({ ...t, tokens_today: 0, asks_today: 0 })['Tokens hoje']).toBe('0'); expect(of({ ...t, tokens_saved_estimate: null })['Tokens poupados']).toBe('não registrado'); expect(measured(0)).toBe('não registrado'); expect(ago(4200)).toBe('há 4 s');
});
test('dia que a central não registrou aparece vazio, não como zero', () => { const w = week([{ day: '2026-12-26', ok: 3, fail: 0, tokens: 9 }, { day: '2026-12-28', ok: 1, fail: 1, tokens: 2 }]); expect(w.map((d) => [d.day, d.row?.ok ?? null])).toEqual([['2026-12-26', 3], ['2026-12-27', null], ['2026-12-28', 1]]); });

test('pedido que se perdeu na central não fica andando para sempre', () => { const t = trace(1, NOW, WAYS[1]!, 'running'); expect(settle([t], NOW + 59_000)[0]!.state).toBe('running'); const [x] = settle([t], NOW + 61_000); expect(x!.state).toBe('failed'); expect(x!.hops.some((h) => h.state === 'running')).toBe(false); });
test('tela aberta há dez minutos lê menos', () => { expect([pace(0, 0, 599_999), pace(0, 0, 600_000)]).toEqual([3000, 10_000]); });
