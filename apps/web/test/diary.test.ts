import { beforeEach, expect, test } from 'vitest';
import { Diary, coming } from '../src/diary.ts';
import { Store } from '../src/store.ts';
const memory = () => { const m = new Map<string, unknown>(); return { all: async () => [...m], set: async (l: [string, unknown][], gone: string[] = []) => { for (const [k, v] of l) m.set(k, v); for (const k of gone) m.delete(k); }, clear: async () => m.clear() } as any; };
const box = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as any; };
let s: Store, d: Diary; const now = Date.now(), MIN = 60_000;
beforeEach(async () => { s = await Store.open(memory(), {} as any); d = new Diary(s, box()); });
test('lembrete toca uma vez, na hora, e não muda o item sincronizado', async () => {
  expect(await d.remind('beber água em 10 minutos')).toMatch(/^Lembrete marcado: beber água, (?:hoje|amanhã) à?s? ?/); const before = JSON.stringify(s.list('event'));
  expect(d.due(now + 9 * MIN)).toEqual([]); expect(d.due(now + 11 * MIN)).toMatchObject([{ text: 'beber água', late: false }]); expect(d.due(now + 12 * MIN)).toEqual([]); expect(JSON.stringify(s.list('event'))).toBe(before);
});
test('fechado na hora: avisa ao abrir, uma vez; o que veio de outro aparelho não volta horas depois', async () => {
  await d.remind('sair em 10 minutos'); expect(d.due(now + 180 * MIN)).toMatchObject([{ text: 'sair', late: true }]); expect(d.due(now + 181 * MIN)).toEqual([]);
  await s.put('event', { text: 'do celular', at: now + MIN }); expect(d.due(now + 60 * MIN)).toEqual([]); await s.put('event', { text: 'do celular agora', at: now + 60 * MIN }); expect(d.due(now + 61 * MIN)).toHaveLength(1);
});
test('repetido: dias fechado viram um aviso só, e a próxima vez continua marcada', async () => {
  await d.add('remédio', now + MIN, 'day'); expect(d.due(now + 2 * MIN)).toHaveLength(1); expect(d.due(now + 3 * 1440 * MIN)).toHaveLength(1); expect(d.due(now + 3 * 1440 * MIN + MIN / 2)).toEqual([]); expect(d.due(now + 3 * 1440 * MIN + 2 * MIN)).toHaveLength(1);
  expect(coming(s, now + 10 * 1440 * MIN)).toHaveLength(1);
});
test('apagado não toca; sem hora não vira lembrete', async () => { const id = await d.add('x', now + MIN); await s.remove('event', id); expect(d.due(now + 2 * MIN)).toEqual([]); expect(await d.remind('comprar pão')).toBeNull(); });
test('consulta, muda e conclui pela conversa', async () => {
  const t = new Date(2026, 11, 30, 10).getTime(); expect(await d.speak('quais são meus lembretes?', t)).toBe('Nada marcado.');
  await d.remind('dentista na sexta às 14h', t); await d.remind('tomar remédio todo dia às 8', t); expect(await d.speak('meus lembretes', t)).toBe('Você tem:\n- tomar remédio, todo dia às 8h\n- dentista, 1 de janeiro de 2027 às 14h'.replace('1 de janeiro', 'sexta-feira, 1 de janeiro'));
  expect(await d.speak('o que eu tenho amanhã?', t)).toBe('Você tem amanhã:\n- tomar remédio, todo dia às 8h'); expect(await d.speak('minha agenda de hoje', t)).toBe('Nada marcado hoje.');
  expect(await d.speak('muda o lembrete do dentista para as 16h30', t)).toMatch(/^Mudei: dentista, sexta-feira, 1 de janeiro de 2027 às 16h30\.$/); expect(await d.speak('muda o lembrete do remédio para as 9h', t)).toBe('Mudei: tomar remédio, todo dia às 9h.'); expect(s.list('event')).toHaveLength(2);
  expect(await d.speak('muda o lembrete do futebol para as 9h', t)).toBe('Não encontrei esse lembrete.'); await s.put('task', { text: 'pagar a luz', done: false }); expect(await d.speak('conclui a tarefa pagar a luz')).toBe('Pronto: pagar a luz.'); expect(await d.speak('minhas tarefas')).toBe('Você não tem tarefa aberta.');
  for (const q of ['o que é agenda 2030', 'qual a capital da França', 'tarefa', 'oi']) expect(await d.speak(q), q).toBeNull();
});
