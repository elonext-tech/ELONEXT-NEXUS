/**
 * Entrada pela Web no Chromium, com o SDK oficial do Firebase e a política de segurança real da página. SIMULADO: os servidores do Google
 * (janela de login, reCAPTCHA, troca de tokens). Prova a integração da página, não o login real. Uso: npm run build && node apps/web/test/entrar.mjs [pasta]
 */
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const api = new URL('../../api/', import.meta.url).pathname, bin = new URL('../../../node_modules/.bin/wrangler', import.meta.url).pathname, dir = mkdtempSync(join(tmpdir(), 'nexus-entrar-')), port = 8798, URL0 = `http://localhost:${port}`, shots = process.argv[2], env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CI: '1' };
const vars = { INVITE_CODE: 'convite-local', VITE_FIREBASE_API_KEY: 'AIza' + 'a'.repeat(35), VITE_FIREBASE_PROJECT_ID: 'p1', VITE_FIREBASE_APP_ID: '1:123:web:abc', VITE_RECAPTCHA_SITE_KEY: '6L' + 'b'.repeat(38) };
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url'), t = Math.floor(Date.now() / 1000), fake = (c) => `${b64({ alg: 'RS256', typ: 'JWT', kid: 'falsa' })}.${b64({ iat: t, exp: t + 3600, ...c })}.AAAA`;
const ID = fake({ iss: 'https://securetoken.google.com/p1', aud: 'p1', sub: 'u1', user_id: 'u1', auth_time: t }), CHECK = fake({ iss: 'https://firebaseappcheck.googleapis.com/123', aud: ['projects/123'], sub: '1:123:web:abc' });
const GAPI = `window.gapi={load:(_,o)=>o.callback(),iframes:{CROSS_ORIGIN_IFRAMES_FILTER:1,getContext:()=>({open:(o,cb)=>{const i={restyle:async()=>{},ping:(f)=>{f();return Promise.resolve()},register:(n,f)=>{window.fire=(id)=>f({authEvent:{type:'signInViaPopup',eventId:id,urlResponse:'http://localhost/?code=x',sessionId:'s',tenantId:null,postBody:null}})},send:(n,m,f)=>setTimeout(()=>{try{f([{webStorageSupport:true}])}catch{}},0)};return cb(i)}})}};const s=new URL(document.currentScript.src).searchParams.get('onload');s&&window[s]&&window[s]();`;
const CAPTCHA = `window.grecaptcha={enterprise:{ready:(f)=>f(),render(c,o){this.done=o.callback;return 0},async execute(){this.done();return 'resposta'}}};`;
let ok = 0; const step = async (name, f) => { let t; await Promise.race([f(), new Promise((_, no) => { t = setTimeout(() => no(new Error('a etapa passou de 60 s: ' + name)), 60_000); })]); clearTimeout(t); ok++; console.log('ok  ' + name); };
execFileSync(bin, ['d1', 'migrations', 'apply', 'DB', '--local', '-c', 'wrangler.local.jsonc', '--persist-to', dir], { cwd: api, env, stdio: 'pipe' });
const server = spawn(bin, ['dev', '-c', 'wrangler.local.jsonc', '--persist-to', dir, '--port', String(port), '--inspector-port', '9331', '--show-interactive-dev-session=false', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: api, env, stdio: 'pipe', detached: true }); let log = ''; server.stdout.on('data', (d) => (log += d)); server.stderr.on('data', (d) => (log += d));
const browser = await chromium.launch(), problems = [];
try {
  for (let i = 0; ; i++) { try { if ((await fetch(URL0 + '/v1/health')).ok) break; } catch { /* ainda subindo */ } if (i > 100) throw new Error('o servidor não subiu\n' + log); await new Promise((r) => setTimeout(r, 200)); }
  const open = async ({ captcha = true, popup = true } = {}) => {
    const c = await browser.newContext({ viewport: { width: 393, height: 851 }, colorScheme: 'dark', deviceScaleFactor: 2 }), sent = []; c.setDefaultTimeout(8000); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    await c.route((u) => u.hostname !== 'localhost', (r) => {
      const u = new URL(r.request().url()); sent.push({ to: u.hostname + u.pathname, headers: r.request().headers() }); const js = (body) => r.fulfill({ contentType: 'text/javascript', body }), json = (j) => r.fulfill({ json: j, headers: cors }); if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      if (u.hostname === 'apis.google.com') return js(GAPI); if (u.pathname === '/recaptcha/enterprise.js') return captcha ? js(CAPTCHA) : r.abort(); if (u.pathname.endsWith('exchangeRecaptchaEnterpriseToken')) return json({ token: CHECK, ttl: '3600s' });
      if (u.pathname === '/v1/projects') return json({ projectId: '123', authorizedDomains: ['localhost'] }); if (u.pathname.endsWith('signInWithIdp')) return json({ idToken: ID, refreshToken: 'r', expiresIn: '3600', localId: 'u1', providerId: 'google.com' }); if (u.pathname.endsWith('accounts:lookup')) return json({ users: [{ localId: 'u1', providerUserInfo: [] }] });
      if (u.pathname === '/__/auth/handler') return r.fulfill({ contentType: 'text/html', body: 'janela do Google' }); return json({});
    });
    const p = await c.newPage(); p.on('pageerror', (e) => problems.push(String(e))); p.on('console', (m) => { if (/Content Security Policy|Refused/.test(m.text())) problems.push(m.text()); });
    const google = async (name) => { const [w] = await Promise.all([p.waitForEvent('popup'), p.getByRole('button', { name }).click()]); if (!popup) { await w.waitForURL(/__\/auth\/handler/); return w.close(); } await w.waitForURL(/__\/auth\/handler/).catch(async (x) => { throw new Error([x.message.split('\n')[0], await p.getByRole('alert').textContent({ timeout: 500 }).catch(() => 'sem aviso'), ...sent.map((s) => s.to)].join('\n')); }); await p.evaluate((id) => window.fire(id), new URL(w.url()).searchParams.get('eventId')); }; return { c, p, sent, google };
  };
  const a = await open(), field = (p) => p.getByLabel('Convite ou código');
  await step('só a entrada libera endereços do Google; a conversa e o painel continuam fechados', async () => { const csp = async (x) => (await fetch(URL0 + x)).headers; const e = await csp('/entrar'); assert.match(e.get('content-security-policy'), /^default-src 'none'; script-src 'self' https:\/\/apis\.google\.com/); assert.equal(e.get('cross-origin-opener-policy'), 'same-origin-allow-popups'); for (const x of ['/', '/admin']) { const h = await csp(x); assert.match(h.get('content-security-policy'), /script-src 'self';/); assert.doesNotMatch(h.get('content-security-policy'), /google\.com|unsafe/); assert.equal(h.get('cross-origin-opener-policy'), 'same-origin'); } });
  await step('quem não entrou é levado à página de entrada', async () => { await a.p.goto(URL0 + '/app'); await a.p.waitForURL(/\/entrar$/); await a.p.getByRole('button', { name: 'Entrar com Google' }).waitFor(); assert.ok(await a.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (shots) await a.p.screenshot({ path: `${shots}/entrar.png` }); });
  await step('o SDK oficial faz o login, e a central recusa a assinatura falsa', async () => {
    const [req] = await Promise.all([a.p.waitForRequest('**/v1/devices/register'), a.google('Entrar com Google')]); assert.equal(req.postDataJSON().id_token, ID); assert.equal(req.headers()['x-firebase-appcheck'], CHECK); await a.p.getByText('Login inválido ou antigo. Entre de novo.').waitFor();
    assert.equal(a.sent.find((s) => s.to.endsWith('signInWithIdp')).headers['x-firebase-appcheck'], CHECK);   // o Firebase também recebe a prova
  });
  await step('nada do login do Google fica guardado no navegador', async () => assert.ok(!(await a.p.evaluate(async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, (await indexedDB.databases()).map((d) => d.name)]))).includes('firebaseLocalStorageDb')));
  await step('com a prova só em medição, o convite entra e a sessão chega à conversa', async () => { await field(a.p).fill(vars.INVITE_CODE); await a.p.getByRole('button', { name: 'Entrar', exact: true }).click(); await a.p.getByLabel('Mensagem').waitFor(); assert.ok((await a.c.cookies()).some((c) => c.name === '__Host-nexus' && c.httpOnly)); });
  await step('Ajustes leva a vincular a conta Google', async () => { await a.p.getByRole('link', { name: 'Ajustes' }).click(); await a.p.getByRole('link', { name: 'Abrir' }).click(); await a.p.getByRole('button', { name: 'Vincular conta Google' }).waitFor(); await a.p.route('**/v1/account/firebase', (r) => r.fulfill({ json: { account_id: 'x' } })); const [req] = await Promise.all([a.p.waitForRequest('**/v1/account/firebase'), a.google('Vincular conta Google')]); assert.equal(req.postDataJSON().id_token, ID); await a.p.getByText('Conta vinculada.').waitFor(); if (shots) await a.p.screenshot({ path: `${shots}/vincular.png` }); });
  await step('com Google não se pede convite: a central decide e a mensagem explica', async () => {
    const x = await open(); await x.p.goto(URL0 + '/entrar'); await field(x.p).fill('qualquer'); await x.p.route('**/v1/devices/register', (r) => r.fulfill({ status: 403, contentType: 'application/problem+json', json: { code: 'forbidden', title: 'Não permitido.', status: 403, detail: 'O cadastro com Google ainda não está aberto.' } }));
    const [req] = await Promise.all([x.p.waitForRequest('**/v1/devices/register'), x.google('Entrar com Google')]); assert.equal(req.postDataJSON().invite, undefined); await x.p.getByText('ainda não está aberto').waitFor(); await x.c.close();
  });
  const b = await open({ captcha: false, popup: false });
  await step('fechar a janela do Google não mostra erro', async () => { await b.p.goto(URL0 + '/entrar'); await b.google('Entrar com Google'); await b.p.waitForFunction(() => !document.querySelector('button[disabled]'), null, { timeout: 15000 }); assert.equal(await b.p.getByRole('alert').count(), 0); });
  await step('com o reCAPTCHA bloqueado, o convite ainda entra', async () => { await field(b.p).fill(vars.INVITE_CODE); await b.p.getByRole('button', { name: 'Entrar', exact: true }).click(); await b.p.getByLabel('Mensagem').waitFor({ timeout: 15000 }); });
  const d = await open();
  await step('painel: /admin mostra só o botão do Google, e a central recusa a assinatura falsa', async () => {
    await d.p.goto(URL0 + '/admin'); await d.p.waitForURL(/\/entrar#adm$/); assert.equal(await d.p.locator('input').count(), 0); if (shots) await d.p.screenshot({ path: `${shots}/adm.png` });
    const [req] = await Promise.all([d.p.waitForRequest('**/admin/v1/google'), d.google('Entrar com Google')]); assert.equal(req.postDataJSON().id_token, ID); await d.p.getByText('Login inválido ou antigo').waitFor(); assert.ok(!(await d.c.cookies()).some((c) => c.name.includes('admin')));
  });
  await step('nenhum erro de página nem bloqueio de segurança', async () => assert.deepEqual(problems, []));
  console.log(`${ok} etapas aprovadas`);
} catch (x) { console.error(x.message, problems, log.slice(-1200)); process.exitCode = 1; } finally { await browser.close(); try { process.kill(-server.pid); } catch { /* já saiu */ } rmSync(dir, { recursive: true, force: true }); }
