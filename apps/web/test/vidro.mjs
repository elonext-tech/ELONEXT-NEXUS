/** O cartão em vidro do computador, desenhado de verdade em Chromium, com o lado nativo de mentira. Uso: node apps/web/test/vidro.mjs [pasta das fotos] (depois de compilar o site) */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright'), dist = new URL('../dist/', import.meta.url).pathname, shots = process.argv[2], TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2' };
const now = Date.now(), at = (h) => new Date(now + h * 3_600_000).toISOString(), SKY = { version: 1, place: 'Itajaí (SC)', day: 'today', sky: 'sol entre nuvens', at: at(0), currentC: 24.2, minC: 20, maxC: 30, humidityPct: 82, windKmh: null, updatedAt: at(-1), fetchedAt: at(0), stale: false, source: 'MET Norway', nextHours: [1, 2, 3].map((h) => ({ at: at(h), currentC: 24 - h })) };
const answer = (q) => ({ id: 'r1', kind: 'answer', text: q.includes('tempo') ? 'Hoje em Itajaí (SC): sol entre nuvens.' : 'Resposta de teste.', language: 'pt', route: 'live', confidence: 1, verified: true, direct: false, citations: [], learned: false, latency_ms: 1, ...(q.includes('tempo') ? { weather: SKY } : {}) });
const server = createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname, json = (o) => void r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o));
  if (path === '/v1/ask/stream') { const b = []; return void q.on('data', (d) => b.push(d)).on('end', () => { const a = answer(JSON.parse(Buffer.concat(b)).question); if (!/event-stream/.test(q.headers.accept ?? '')) return json(a); r.writeHead(200, { 'content-type': 'text/event-stream' }).end(`event: delta\ndata: ${JSON.stringify({ text: a.text })}\n\nevent: done\ndata: ${JSON.stringify(a)}\n\n`); }); }
  if (path.startsWith('/v1/')) return json(path === '/v1/sync' ? { rev: 0, more: false, items: [], conflicts: [], rejected: [] } : { settings: {}, items: [], current: 'a' });
  const f = join(dist, path); if (!existsSync(f)) return void r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}`, ok = (s) => console.log('ok  ' + s);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined) }), problems = [];
try {
  // 1. A janela flutuante, no menor tamanho que o lado nativo dá (420 x 145) e no maior (620 x 196).
  for (const [width, height, colorScheme] of [[420, 145, 'light'], [620, 196, 'dark']]) {
    const page = await browser.newPage({ locale: 'pt-BR', viewport: { width, height }, deviceScaleFactor: 2, colorScheme }); page.on('pageerror', (e) => problems.push(String(e)));
    await page.addInitScript(() => { const on = {}; window.calls = []; window.tell = (n, payload) => on[n]({ payload }); window.__TAURI__ = { core: { invoke: async (n, a) => { window.calls.push([n, a ?? null]); return null; } }, event: { listen: async (n, f) => { on[n] = f; return () => {}; } } }; });
    await page.goto(base + '/ghost.html'); await page.waitForFunction(() => window.calls.some(([n]) => n === 'ghost_ready')); await page.evaluate(() => { document.documentElement.style.background = '#5a788c'; });
    const draw = async (card, name) => { await page.evaluate((card) => window.tell('card', { card, at: [8, 6] }), card); await page.waitForTimeout(350); if (shots) await page.screenshot({ path: join(shots, `vidro-${name}-${width}.png`) }); }, calls = (n) => page.evaluate((n) => window.calls.filter(([x]) => x === n).map(([, a]) => a), n);
    const inside = async () => { for (const b of await page.locator('#card button:visible').all()) { const r = await b.boundingBox(); assert.ok(r.height >= 40 && r.y >= 0 && r.y + r.height <= height && r.x >= 0 && r.x + r.width <= width, await b.innerText()); } };
    // As letras contra o vidro de verdade, no tema do sistema: o vidro é escuro nos dois.
    const legible = async () => assert.ok(await page.evaluate(() => { const l = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v = v / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }, back = l(getComputedStyle(document.getElementById('card')).backgroundColor); return ['title', 'under', 'body'].every((i) => (l(getComputedStyle(document.getElementById(i)).color) + .05) / (back + .05) >= 7); }), 'letra some no vidro com o tema ' + colorScheme);
    await page.evaluate(() => window.tell('ghost', { state: 'confirm', level: 0 }));
    const long = 'Texto de teste. '.repeat(60).trim();
    await draw({ id: 1, title: 'Enviar para Contato A', under: 'WhatsApp · você confere e envia por lá', text: long, ask: { yes: 'Abrir', no: 'Cancelar' } }, 'rascunho'); await inside(); await legible();
    assert.equal(await page.evaluate(() => document.elementFromPoint(40, 30).closest('button')?.id), 'capsule', 'o robô fica na frente do vidro');
    assert.equal(await page.locator('#body').innerText(), long); assert.ok(await page.locator('#body').evaluate((e) => e.clientHeight >= 20 && e.scrollHeight > e.clientHeight), 'o texto inteiro rola');
    await page.locator('#yes').dblclick({ delay: 5 }).catch(() => {}); assert.deepEqual(await calls('ghost_answer'), [{ id: 1, yes: true }]); assert.equal(await page.locator('#body').innerText().catch(() => ''), ''); 
    await draw({ id: 2, title: 'Confirmar', text: 'abrir o aplicativo calculadora', ask: { yes: 'Confirmar', no: 'Cancelar' } }, 'confirmar'); await page.keyboard.press('Escape'); assert.deepEqual((await calls('ghost_answer')).at(-1), { id: 2, yes: false });
    await draw({ id: 3, title: '<img src=x onerror=alert(1)>', text: '<b>x</b>' }, 'texto'); assert.equal(await page.locator('#card img, #card b').count(), 0, 'texto é texto');
    await draw({ id: 4, title: 'x', weather: SKY, text: 'x' }, 'clima'); await inside(); const t = await page.locator('#card').innerText(); for (const w of ['Itajaí (SC)', '24°', 'Mín. 20°', 'Máx. 30°', 'Umidade 82%', 'Vento —', 'MET Norway']) assert.ok(t.includes(w), w + ' em ' + t); assert.ok(!/Sensação|null|NaN/.test(t));
    await page.locator('#shut').click(); assert.deepEqual((await calls('ghost_answer')).at(-1), { id: 4, yes: null }); await page.close(); ok(`cartão ${width} x ${height}: tudo cabe, uma resposta por pergunta, Escape cancela`);
  }
  // 2. A janela principal: pergunta e resposta viram cartão, e o sim que volta vale uma vez.
  const page = await browser.newPage({ locale: 'pt-BR' }); page.on('pageerror', (e) => problems.push(String(e)));
  await page.addInitScript((server) => { const log = window.log = { cards: [], commands: [] }, answers = { platform_info: { version: '1.0.0', os: 'windows', server, commands: ['open_site', 'open_app'] }, load_token: 'aparelho', folders: [], background: null }; window.__TAURI__ = { core: { invoke: async (n, a) => { if (n === 'ghost_card') return void log.cards.push(a.card); if (n === 'run_command') { log.commands.push(a.command); return 'Abri.'; } return answers[n] ?? null; } }, event: { listen: async () => () => {} } }; }, base);
  await page.goto(base + '/app.html'); await page.getByText('Pergunte algo').waitFor(); const ask = async (q) => { await page.getByLabel('Mensagem').fill(q); await page.keyboard.press('Enter'); }, cards = () => page.evaluate(() => window.log.cards.filter(Boolean));
  await ask('como está o tempo em Itajaí?'); if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: join(shots, 'conversa.png') }); } await page.locator('.sky').waitFor({ timeout: 5000 }); await page.waitForFunction(() => window.log.cards.some((c) => c?.weather)); if (shots) await page.screenshot({ path: join(shots, 'clima-conversa.png') }); assert.equal((await cards()).at(-1).weather.place, 'Itajaí (SC)'); ok('o clima vira cartão na conversa e no painel');
  await ask('abre o whatsapp'); await page.getByRole('alertdialog').waitFor(); await page.waitForFunction(() => window.log.cards.at(-1)?.ask); const c = (await cards()).at(-1); assert.ok(c.text.includes('abrir o aplicativo'), c.text);
  await page.evaluate((id) => { window.__elonextAnswer(id - 1, true); }, c.id); assert.equal(await page.evaluate(() => window.log.commands.length), 0, 'resposta de outra pergunta');
  await page.evaluate((id) => { window.__elonextAnswer(id, true); window.__elonextAnswer(id, true); }, c.id); await page.getByText('Abri.').waitFor(); assert.deepEqual(await page.evaluate(() => window.log.commands.map((c) => c.name)), ['open_app']); ok('o sim do painel executa uma vez, e só a pergunta da tela');
  assert.deepEqual(problems, []);
} finally { await browser.close(); server.close(); }
