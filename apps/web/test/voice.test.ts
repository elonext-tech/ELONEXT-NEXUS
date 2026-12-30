import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { onTalk, record, silence, speak } from '../src/voice.ts';
let live = 0, tap: { onaudioprocess?: (e: unknown) => void }, doc: EventTarget & { hidden: boolean }, resume: () => Promise<void>;
beforeEach(() => {
  vi.useFakeTimers(); live = 0; tap = {}; resume = async () => {}; doc = Object.assign(new EventTarget(), { hidden: false }); vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => { live++; const t = Object.assign(new EventTarget(), { readyState: 'live', stop() { if (t.readyState === 'live') live--; t.readyState = 'ended'; } }); return { getTracks: () => [t], getAudioTracks: () => [t] }; } } });
  vi.stubGlobal('AudioContext', class { destination = {}; resume = () => resume(); close = async () => {}; createMediaStreamSource = () => ({ connect() {} }); createScriptProcessor = () => Object.assign(tap, { connect() {} }); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const start = () => { const ends: Array<string | undefined> = [], texts: string[] = []; let sent = 0, answer = (_: string): void => {}; const off = record({ text: (t) => { texts.push(t); }, end: (p) => { ends.push(p); } }, () => { sent++; return new Promise<string>((r) => { answer = r; }); }); return { off, ends, texts, sent: () => sent, answer: (t: string) => answer(t) }; };
const feed = (v: number, n: number) => { for (let i = 0; i < n; i++) tap.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(v) } }); }, settle = () => vi.advanceTimersByTimeAsync(1);
test('sem nenhum áudio processado, o relógio fecha o microfone', async () => { const r = start(); await settle(); expect(live).toBe(1); await vi.advanceTimersByTimeAsync(17_000); expect([live, r.ends.length, r.sent()]).toEqual([0, 1, 0]); });
test('o relógio vale mesmo se o motor de som nunca começar', async () => { resume = () => new Promise(() => {}); const r = start(); await settle(); expect(live).toBe(1); await vi.advanceTimersByTimeAsync(17_000); expect([live, r.ends.length]).toEqual([0, 1]); });
test('esconder a janela fecha o microfone e descarta a frase', async () => { const r = start(); await settle(); feed(0.3, 10); doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); expect(live).toBe(0); feed(0, 20); await settle(); expect([r.sent(), r.texts.length, r.ends.length]).toEqual([0, 0, 1]); });
test('parar durante o envio descarta o texto que chegar', async () => { const r = start(); await settle(); feed(0.3, 10); feed(0, 10); expect([r.sent(), live]).toEqual([1, 0]); r.off(); r.answer('abre a pasta downloads'); await settle(); expect(r.texts).toEqual([]); });
test('uma frase normal segue até o fim', async () => { const r = start(); await settle(); feed(0.3, 10); feed(0, 10); r.answer('oi'); await settle(); await vi.advanceTimersByTimeAsync(20_000); expect([r.texts, r.ends]).toEqual([['oi'], [undefined]]); });

/** O lado nativo do Windows, de mentira: cada resposta é decidida pelo teste. */
const windows = (ways: unknown, heard?: unknown) => {
  const calls: Array<[string, any]> = [], done: Record<string, (v: unknown) => void> = {};
  vi.stubGlobal('__TAURI__', { core: { Channel: class { onmessage = (_: unknown): void => {}; }, invoke: (n: string, a?: any) => { calls.push([n, a]); if (n === 'voice_ways') return Promise.resolve(ways); if (n === 'voice_hear' && heard) return Promise.resolve(heard); return new Promise((r) => { done[n] = r; }); } } });
  return { calls, done, names: () => calls.map(([n]) => n) };
};
test('sem o sim da pessoa, o reconhecimento do Windows nem é chamado', async () => { const w = windows({ hear: false, say: true }), r = start(); await settle(); expect([w.names(), live]).toEqual([['voice_ways'], 1]); r.off(); expect([live, r.ends.length]).toEqual([0, 1]); });
test('ligado, a frase vem do Windows e a página não abre outro microfone', async () => { const w = windows({ hear: true }), r = start(); await settle(); expect(live).toBe(0); w.done.voice_hear!({ text: 'abre o word', problem: null, other: false }); await settle(); expect([r.texts, r.ends, r.sent(), live]).toEqual([['abre o word'], [undefined], 0, 0]); });
test('se o Windows não abrir, segue o caminho de sempre', async () => { windows({ hear: true }, { text: null, problem: null, other: true }); const r = start(); await settle(); expect([live, r.ends.length]).toEqual([1, 0]); feed(0.3, 10); feed(0, 10); r.answer('oi'); await settle(); expect(r.texts).toEqual(['oi']); });
test('parar avisa o Windows e descarta o texto que chegar', async () => { const w = windows({ hear: true }), r = start(); await settle(); const id = w.calls.at(-1)![1].id; r.off(); expect(w.calls.at(-1)).toEqual(['voice_stop', { id }]); w.done.voice_hear!({ text: 'apaga tudo', problem: null, other: false }); await settle(); expect([r.texts, r.ends.length, live]).toEqual([[], 1, 0]); });
test('parar antes da resposta do Windows não abre nada', async () => { windows({ hear: true }); const r = start(); r.off(); await settle(); expect([live, r.ends.length]).toEqual([0, 1]); });
test('uma fala nova cala a anterior, e calar vale na hora', async () => {
  const w = windows({ say: true }), talks: boolean[] = [], off = onTalk((v) => { talks.push(v); }); speak('um [1]'); const [, a] = w.calls[0]!; expect(a.text).toBe('um '); a.on.onmessage('open'); speak('dois'); expect(w.calls[1]).toEqual(['voice_hush', { id: a.id }]);
  const b = w.calls[2]![1]; expect(b.id).toBeGreaterThan(a.id); a.on.onmessage('open'); b.on.onmessage('open'); silence(); expect(w.calls.at(-1)).toEqual(['voice_hush', { id: b.id }]); expect(talks).toEqual([true, false, true, false]); off();
});
