/** O painel de verdade contra a central de verdade (Worker e D1 locais; só os provedores são simulados). Uso: npm run build -w apps/web && node --experimental-strip-types apps/web/test/live-real.mjs [pasta] */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { createRequire } from 'node:module';
import { Nexus, ORIGIN, chat } from '../../api/test/harness.ts';
const { chromium } = createRequire(import.meta.url)('playwright'), dist = new URL('../dist/', import.meta.url), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png' }, shots = process.argv[2];
const n = await Nexus.start({ GROQ_API_KEY: 'a' }), h = await n.admin(), { token } = await n.device(), browser = await chromium.launch(), problems = [];
try {
  n.net = (u) => (u.hostname === 'api.groq.com' ? { ...chat('Mar.'), delay: 6000 } : { json: {} });
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', locale: 'pt-BR' }); p.on('pageerror', (e) => problems.push(String(e)));
  await p.route('**/*', async (r) => { const u = new URL(r.request().url()), at = u.pathname;
    if (/^\/(admin\/)?v1\//.test(at)) { const x = await n.call(r.request().method(), at + u.search, r.request().postData() ?? undefined, { headers: { ...h, ...(r.request().postData() ? { 'content-type': 'application/json' } : {}) } }); return r.fulfill({ status: x.status, body: x.text, headers: { 'content-type': x.headers.get('content-type') ?? 'application/json' } }); }
    const file = at === '/admin' ? 'admin.html' : at.slice(1); try { return await r.fulfill({ body: readFileSync(new URL(file, dist)), headers: { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream' } }); } catch { return r.fulfill({ status: 404 }); } });
  await p.goto(ORIGIN + '/admin'); await p.getByText('Sem atividade agora').waitFor(); assert.equal(await p.locator('.node[data-node=p-groq]').count(), 1); if (shots) await p.screenshot({ path: shots + '/real-parado.png' });
  const asking = n.ask(token, 'escreve um poema sobre o mar'); await p.getByText('1 pedido em andamento').waitFor({ timeout: 8000 }); if (shots) await p.screenshot({ path: shots + '/real-andando.png' });
  await asking; await p.getByText('Sem atividade agora').waitFor({ timeout: 15000 }); await p.locator('.node[data-node=p-groq]').click(); await p.getByRole('dialog', { name: 'Groq' }).getByText('openai/gpt-oss-120b').first().waitFor(); if (shots) await p.screenshot({ path: shots + '/real-detalhe.png' });
  await p.keyboard.press('Escape'); const box = p.getByRole('region', { name: 'Números por período' }); await box.getByRole('button', { name: '15 min' }).click(); await box.locator('[data-span="15m"]').waitFor(); await box.getByRole('row', { name: /^Groq 1 0/ }).waitFor();
  await p.getByRole('link', { name: 'Provedores' }).click(); await p.locator('[data-provider=groq][data-state=available]').getByText(/^Certa, há/).waitFor(); await p.locator('[data-provider=gemini][data-state=no_credential]').waitFor(); await p.getByRole('link', { name: 'Voz', exact: true }).click(); await p.getByText('Sem ligação com a IA').waitFor();
  await p.getByRole('link', { name: 'Contas' }).click(); await p.getByRole('listitem', { name: /^Conta ac_/ }).waitFor(); if (shots) { await p.setViewportSize({ width: 1440, height: 2600 }); await p.waitForTimeout(400); await p.screenshot({ path: shots + '/real-inteiro.png' }); }
  assert.deepEqual(problems, []); console.log('painel e central reais conversam: parado, andando, concluído, detalhe, período, provedores, voz e contas');
} finally { await browser.close(); await n.stop(); }
