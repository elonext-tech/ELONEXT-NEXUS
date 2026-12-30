import { expect, test } from 'vitest';
import { pcmOf, silent } from '../../api/src/transcribe.ts';
import { RATE, Take, type Said } from '../src/take.ts';
const tone = (v: number): Float32Array => Float32Array.from({ length: 2048 }, (_, i) => v * Math.sin(i / 4)), run = (t: Take, v: number, s: number): Said => { let r: Said = 'more'; for (let n = 0; n < s * RATE && r === 'more'; n += 2048) r = t.push(tone(v)).said; return r; };
test('acaba depois da fala, não no meio de uma pausa curta', () => { const t = new Take(); expect(run(t, 0.001, 1)).toBe('more'); expect(run(t, 0.2, 1)).toBe('more'); expect(run(t, 0.001, 0.5)).toBe('more'); expect(run(t, 0.2, 1)).toBe('more'); expect(run(t, 0.001, 2)).toBe('done'); });
test('sem fala, desiste e nada é enviado; ruído constante não vira fala sem fim', () => { expect(run(new Take(), 0.001, 20)).toBe('nothing'); const t = new Take(); run(t, 0.3, 40); expect(t.wav().length).toBeLessThanOrEqual(44 + 15 * RATE * 2); });
test('a central aceita o arquivo e ouve o que foi dito', () => { const t = new Take(); run(t, 0.2, 1); const pcm = pcmOf(t.wav(), true); expect(pcm.length).toBeGreaterThanOrEqual(RATE * 2); expect(silent(pcm)).toBe(false); });
test('o volume mostrado é o do microfone', () => { const t = new Take(); expect(t.push(tone(0)).level).toBe(0); expect(t.push(tone(0.1)).level).toBeGreaterThan(0.3); });
