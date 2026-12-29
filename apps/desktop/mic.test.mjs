/** A trava do microfone (src/mic.js) contra um reconhecimento de voz de mentira. Uso: node --test apps/desktop/mic.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const code = readFileSync(new URL('./src-tauri/src/mic.js', import.meta.url), 'utf8'), tick = () => new Promise((r) => setTimeout(r, 0));
function setup(muted, label = 'main') {
  const calls = [];
  class Rec extends EventTarget { began = 0; start() { this.began++; } abort() { this.dispatchEvent(new Event('audioend')); this.dispatchEvent(new Event('end')); } }
  class Track extends EventTarget { stopped = false; stop() { this.stopped = true; } }
  class MediaDevices { async getUserMedia() { const t = new Track(); return { t, getTracks: () => [t], getAudioTracks: () => [t] }; } }
  const g = { EventTarget, Event, DOMException, queueMicrotask, webkitSpeechRecognition: Rec, MediaDevices, __TAURI_INTERNALS__: { metadata: { currentWindow: { label } }, invoke: async (c, a) => { calls.push(a ? [c, a.capturing] : [c]); return muted; } } };
  vm.runInNewContext(code, g); return { g, calls, Rec, media: new MediaDevices() };
}
test('desligar para a captura e só então conta que parou', async () => {
  const { g, calls, Rec } = setup(false); await tick(); const r = new Rec(); r.start();
  assert.deepEqual(calls, [['mic_state', false]], 'iniciar ainda não é ouvir');
  r.dispatchEvent(new Event('audiostart')); assert.deepEqual(calls.at(-1), ['mic_state', true]);
  g.__elonextMic(true); assert.deepEqual(calls.at(-1), ['mic_state', false]);
  r.start(); assert.equal(r.began, 1);
});
test('desligado, nada começa e a página recebe o fim', async () => {
  const { g, calls, Rec, media } = setup(true); await tick(); const r = new Rec(), seen = [];
  r.addEventListener('error', (e) => seen.push(e.error)); r.addEventListener('end', () => seen.push('end')); r.start(); await tick();
  assert.equal(r.began, 0); assert.deepEqual(seen, ['aborted', 'end']); assert.ok(calls.some(([c]) => c === 'mic_blocked'));
  await assert.rejects(media.getUserMedia({ audio: true }), { name: 'NotAllowedError' }); await media.getUserMedia({ video: true });
  g.__elonextMic(false); r.start(); assert.equal(r.began, 1);
});
test('microfone aberto direto também para', async () => {
  const { g, calls, media } = setup(false); await tick(); const { t } = await media.getUserMedia({ audio: true });
  assert.deepEqual(calls.at(-1), ['mic_state', true]); g.__elonextMic(true); assert.equal(t.stopped, true); assert.deepEqual(calls.at(-1), ['mic_state', false]);
});
test('desligar entre o pedido e a captura também vale', async () => {
  const { g, calls, Rec } = setup(false); await tick(); const r = new Rec(); r.start(); g.__elonextMic(true);
  r.dispatchEvent(new Event('audiostart')); assert.notDeepEqual(calls.at(-1), ['mic_state', true]);
});
test('fora da janela principal não mexe em nada', async () => { const { calls } = setup(false, 'ghost'); await tick(); assert.deepEqual(calls, []); });
