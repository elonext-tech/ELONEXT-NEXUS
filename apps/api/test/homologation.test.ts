import { afterEach, expect, test } from 'vitest';
import { Nexus, SECRETS, chat, empty, wiki } from './harness.ts';
import { STEPS } from '../src/homologation.ts';
let n: Nexus; afterEach(() => n?.stop());
const SB = { SUPABASE_URL: 'https://projetoteste1.supabase.co/rest/v1/ ', SUPABASE_SERVICE_KEY: 'sb_secret_abc' };
const ALL = { NEXUS_ENV: 'homologacao', GROQ_API_KEY: 'gsk_boa', OPENROUTER_API_KEY: 'or', GEMINI_API_KEY: 'gm', FIREBASE_PROJECT_ID: 'p', ...SB };
const tick = async (): Promise<void> => { await (await n.mf.getWorker()).scheduled({ cron: '*/2 * * * *' } as any); };
const view = async (): Promise<any> => { await n.sql("INSERT OR REPLACE INTO flags(key,value) VALUES('homologation.public','on')"); return (await n.call('GET', '/v1/homologation')).json; };
const run = async (): Promise<any> => { for (let i = 0; i < STEPS.length; i++) await tick(); return (await view()); };
let saved: any; const auth: Array<string | null> = [];
const net = (u: URL, b: any, h: Headers): any => {
  if (u.hostname.endsWith('supabase.co')) { auth.push(h.get('authorization')); if (u.pathname !== '/rest/v1/nexus_backup') return { status: 404 }; if (b?.ndjson !== undefined) saved = b; return { json: saved ? [saved] : [] }; }
  if (u.hostname === 'www.googleapis.com') return { json: { keys: [] } };
  if (u.hostname === 'api.groq.com') { if (h.get('authorization') !== 'Bearer gsk_boa') return { status: 401 }; return u.pathname.endsWith('/models') ? { json: { data: [{ id: 'openai/gpt-oss-120b' }] } } : { json: { choices: [{ message: { content: 'O baço filtra o sangue [1].' } }], usage: { total_tokens: 321 } } }; }
  if (u.hostname === 'openrouter.ai') return u.pathname.endsWith('/key') ? { json: { data: { is_free_tier: true } } } : u.pathname.endsWith('/endpoints') ? { json: { data: { endpoints: [{}] } } } : chat('ok');
  if (u.hostname.startsWith('generativelanguage')) return { json: { data: [{ id: 'models/gemini-3.5-flash-lite' }] } };
  if (/wikipedia/.test(u.hostname)) return /ba.o/i.test(decodeURIComponent(u.search)) ? wiki('Baço', 'O baço é um órgão do corpo humano que filtra o sangue e serve para a defesa.') : wiki('Osmose', 'Osmose é a passagem de água por uma membrana semipermeável.');
  return empty;
};
test('o roteiro roda uma vez, passo a passo, e só mostra resultado', async () => {
  n = await Nexus.start(ALL); saved = undefined; auth.length = 0; n.net = net; const r = await run(), by = Object.fromEntries(r.steps.map((s: any) => [s.step, s]));
  expect(r.done).toBe(true); expect(r.steps.filter((s: any) => s.state === 'failed')).toEqual([]);
  expect(by['coletivo.primeira'].detail).toMatchObject({ route: 'research' }); expect(by['coletivo.repetida'].detail).toMatchObject({ route: 'cache', external: 0, tokens: 0 }); expect(by['coletivo.reformulada'].detail.external).toBe(0); expect(by['coletivo.sem_ia'].detail.external).toBe(0);
  expect(by['coletivo.persistencia'].detail).toMatchObject({ source: 'Wikipédia' }); expect(by['provedores.troca'].detail.provider).not.toBe('groq'); expect(by['servico.gemini'].state).toBe('pending'); expect(by['servico.supabase'].state).toBe('ok');
  const text = JSON.stringify(r); for (const s of [SECRETS.INVITE_CODE, SECRETS.ADMIN_TOKEN, SECRETS.ADMIN_TOTP_SECRET, 'gsk_boa', 'sb_secret', 'ac_', 'nxd_']) expect(text).not.toContain(s);
  for (const t of ['accounts', 'devices', 'sync_items']) expect(await n.sql(`SELECT * FROM ${t}`), t).toEqual([]); expect(await n.sql('SELECT * FROM breakers')).toEqual([]);
  expect(n.bodies.filter((b) => /gemini/.test(b?.model ?? ''))).toEqual([]);   // sem cota confirmada, nenhuma geração
  n.calls = []; await tick(); expect(n.calls).toEqual([]);
});
test('chave nova do Supabase vai só em apikey; a antiga, que é JWT, também em Authorization', async () => {
  for (const [key, want] of [['sb_secret_abc', null], ['eyJabc.def.ghi', 'Bearer eyJabc.def.ghi']] as const) {
    n = await Nexus.start({ ...ALL, SUPABASE_SERVICE_KEY: key }); saved = undefined; auth.length = 0; n.net = net; expect((await n.call('POST', '/admin/v1/diagnostics/supabase', undefined, { headers: await n.admin() })).json.state).toBe('tested'); expect(new Set(auth)).toEqual(new Set([want])); await n.stop();
  }
});
test('passo interrompido vira falha e não trava os outros; fora de ambiente real nada roda', async () => {
  n = await Nexus.start({ NEXUS_ENV: 'homologacao' }); n.net = net; await tick(); await n.sql("UPDATE homologation SET state='running', at=at-600"); await tick();
  const r = (await view()); expect(r.steps[0]).toMatchObject({ state: 'failed', detail: { error: 'interrompido pelo limite do servidor' } }); expect(r.steps).toHaveLength(2); expect(r.done).toBe(false); await n.stop();
  n = await Nexus.start(); await tick(); expect((await view()).steps).toEqual([]);
});
test('o resultado sai do ar depois de sete dias', async () => { n = await Nexus.start({ NEXUS_ENV: 'homologacao' }); await tick(); await n.sql('UPDATE homologation SET at=at-8*86400'); expect((await view()).steps).toEqual([]); });
test('cópia vazia não prova recuperação; a prova copia de novo e exige itens', async () => {
  n = await Nexus.start(ALL); saved = undefined; n.net = net; const r = await run(), by = Object.fromEntries(r.steps.map((s: any) => [s.step, s])), c = by['copia.recuperacao_com_itens']; expect(c.state).toBe('ok'); expect(c.detail.items).toBeGreaterThan(0); expect(c.detail.already_present).toBe(c.detail.items);
  const again = async () => { await n.sql("DELETE FROM homologation WHERE step='copia.recuperacao_com_itens'"); await n.sql('DELETE FROM knowledge'); await tick(); return (await view()).steps.find((s: any) => s.step === 'copia.recuperacao_com_itens'); };
  const lost = await again(); expect(lost.state).toBe('ok'); expect(lost.detail.restored).toBe(lost.detail.items);   // conhecimento perdido: volta da cópia
  saved = undefined; expect(await again()).toMatchObject({ state: 'failed', detail: { items: 0 } });
});
test('login da Web: confere a configuração real sem criar conta, e a contagem de logins aparece', async () => {
  const seen: string[] = [], google = (over: Record<string, any> = {}) => (u: URL, b: any, h: Headers) => { if (!/identitytoolkit|firebaseappcheck/.test(u.hostname)) return net(u, b, h); const k = u.pathname.split('/').pop()!; seen.push(k); return over[k] ?? ({ projects: { json: { projectId: '123', authorizedDomains: ['localhost', 'x.workers.dev'] } }, 'accounts:createAuthUri': { json: { authUri: 'https://accounts.google.com/x' } } } as Record<string, any>)[k] ?? { status: 403, json: { error: { status: 'PERMISSION_DENIED', message: 'App attestation failed.' } } }; };
  const vars = { ...ALL, FIREBASE_WEB_API_KEY: 'AIza' + 'a'.repeat(35), FIREBASE_APP_ID: '1:123:web:abc', RECAPTCHA_SITE_KEY: '6L' + 'b'.repeat(38) }, step = async () => { await n.sql("DELETE FROM homologation WHERE step='firebase.web'"); await tick(); return (await view()).steps.find((s: any) => s.step === 'firebase.web'); };
  n = await Nexus.start(vars); saved = undefined; n.net = google(); await run(); expect((await view()).steps.find((s: any) => s.step === 'firebase.web')).toMatchObject({ state: 'ok', detail: { google_login_enabled: true, workers_domain_authorized: true, forged_app_refused: true } });
  n.net = google({ 'accounts:createAuthUri': { status: 400, json: { error: { message: 'OPERATION_NOT_ALLOWED' } } } }); expect(await step()).toMatchObject({ state: 'failed', detail: { google_login_enabled: false, login_error: 'OPERATION_NOT_ALLOWED' } });
  await n.sql("INSERT INTO metrics(day,name,value) VALUES(1,'firebase.login',2),(2,'appcheck.web.ok',3)"); expect((await view()).web).toMatchObject({ logins: 2, appcheck: { ok: 3 } }); expect((await n.call('GET', '/v1/homologation')).text).not.toContain('AIza');
});
