import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { record } from '../src/voice.ts';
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
