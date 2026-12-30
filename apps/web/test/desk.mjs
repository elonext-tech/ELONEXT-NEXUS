/** A janela do computador em Chromium, com o lado nativo e a central de mentira e um microfone falso de verdade. Prova a voz por escolha e os estados. Uso: node apps/web/test/desk.mjs (depois de compilar o site) */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { RATE, Take } from '../src/take.ts';
const { chromium } = createRequire(import.meta.url)('playwright'), dist = new URL('../dist/', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'nexus-voz-')), TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2' };
const take = new Take(); for (let i = 0; i < 80; i++) take.push(Float32Array.from({ length: 2048 }, (_, k) => i < 12 ? 0.3 * Math.sin(k / 6) : 0)); writeFileSync(join(dir, 'fala.wav'), take.wav());
const sent = [], server = createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname;
  if (path === '/v1/transcribe') { const b = []; q.on('data', (d) => b.push(d)).on('end', () => { sent.push({ bytes: Buffer.concat(b).length, consent: q.headers['x-elonext-voice-consent'] }); setTimeout(() => r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ text: 'Coloca a janela na esquerda', language: 'pt', seconds: 2, latency_ms: 1 })), 400); }); return; }
  if (path.startsWith('/v1/')) return void r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(path === '/v1/sync' ? { rev: 0, more: false, items: [], conflicts: [], rejected: [] } : { settings: {}, items: [], current: 'a' }));
  const f = join(dist, path); if (!existsSync(f)) return void r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${join(dir, 'fala.wav')}%noloop`] });
try {
  const page = await browser.newPage({ locale: 'pt-BR' }), problems = []; page.on('pageerror', (e) => problems.push(String(e)));
  await page.addInitScript((server) => {
    const log = window.log = { faces: [], opens: 0, live: 0, commands: [] }, get = MediaDevices.prototype.getUserMedia;
    MediaDevices.prototype.getUserMedia = async function (w) { log.opens++; const s = await get.call(this, w); log.live++; for (const t of s.getTracks()) { const stop = t.stop; t.stop = () => { if (t.readyState === 'live') log.live--; stop.call(t); }; } return s; };
    const answers = { platform_info: { version: '1.0.0', os: 'windows', server, commands: ['open_site', 'open_app', 'open_folder', 'set_timer', 'volume', 'media', 'mute', 'window'] }, load_token: 'aparelho', folders: [], background: null };
    window.__TAURI__ = { core: { invoke: async (n, a) => { if (n === 'ghost') { if (a.state !== log.faces.at(-1)) log.faces.push(a.state); return; } if (n === 'run_command') { log.commands.push(a.command); await new Promise((r) => setTimeout(r, 150)); return 'Janela na metade esquerda.'; } return answers[n] ?? null; } }, event: { listen: async () => () => {} } };
  }, base);
  await page.goto(base + '/app.html'); await page.getByText('Pergunte algo').waitFor(); const log = () => page.evaluate(() => window.log);
  await page.getByRole('button', { name: 'Falar' }).click(); await page.getByRole('alertdialog').waitFor(); assert.equal((await log()).opens, 0); console.log('ok  sem a escolha, o microfone não abre');
  await page.getByRole('button', { name: 'Agora não' }).click(); assert.equal((await log()).opens, 0); assert.equal(await page.evaluate(() => localStorage.getItem('nexus-voice')), null); console.log('ok  recusar não grava nada');
  await page.getByRole('button', { name: 'Falar' }).click(); await page.getByRole('button', { name: 'Usar a voz' }).click();
  await page.waitForFunction(() => window.log.commands.length === 1, null, { timeout: 25_000 }); await page.getByText('Janela na metade esquerda.').waitFor(); const l = await log();
  assert.deepEqual(l.commands, [{ name: 'window', args: { to: 'left' } }]); assert.equal(l.opens, 1); assert.equal(l.live, 0, 'o microfone fechou'); assert.equal(sent.length, 1); assert.equal(sent[0].consent, '1'); assert.ok(sent[0].bytes > RATE && sent[0].bytes < 15 * RATE * 2 + 4096); console.log(`ok  uma frase, um envio (${sent[0].bytes} bytes), microfone fechado`);
  const at = ['waking', 'listening', 'thinking', 'executing'].map((s) => l.faces.indexOf(s)); assert.ok(at.every((v, i) => v >= 0 && (!i || v > at[i - 1])), l.faces.join(' ')); console.log('ok  estados na ordem do que aconteceu: ' + l.faces.join(' '));
  // Sair da Conversa no meio da frase: o microfone fecha e nada é enviado nem executado.
  await page.getByRole('button', { name: 'Falar' }).click(); await page.waitForFunction(() => window.log.live === 1); await page.waitForTimeout(700); await page.evaluate(() => { location.hash = 'ajustes'; }); await page.getByText('Falar com o ELONEXT').waitFor(); await page.waitForTimeout(300);
  assert.equal((await log()).live, 0, 'o microfone ficou aberto fora da conversa'); await page.waitForTimeout(5000); assert.equal(sent.length, 1, 'a frase foi enviada'); assert.equal((await log()).commands.length, 1); console.log('ok  sair da conversa fecha o microfone e descarta a frase');
  assert.deepEqual(problems, []);
} finally { await browser.close(); server.close(); rmSync(dir, { recursive: true, force: true }); }
