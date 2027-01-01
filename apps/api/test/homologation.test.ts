import { afterEach, expect, test } from 'vitest';
import { Nexus, SECRETS, chat, empty, wiki } from './harness.ts';
import { STEPS } from '../src/homologation.ts';
let n: Nexus; afterEach(() => n?.stop());
const SB = { SUPABASE_URL: 'https://projetoteste1.supabase.co/rest/v1/ ', SUPABASE_SERVICE_KEY: 'sb_secret_abc' };
const ALL = { NEXUS_ENV: 'homologacao', GROQ_API_KEY: 'gsk_boa', OPENROUTER_API_KEY: 'or', GEMINI_API_KEY: 'gm', FIREBASE_PROJECT_ID: 'p', ...SB };
const tick = async (): Promise<void> => { await (await n.mf.getWorker()).scheduled({ cron: '*/2 * * * *' } as any); };
const sessions = new WeakMap<Nexus, Record<string, string>>();
const adminHeaders = async () => { let h = sessions.get(n); if (!h) { h = await n.admin(); sessions.set(n, h); } return h; };
const view = async (): Promise<any> => (await n.call('GET', '/v1/homologation', undefined, { headers: await adminHeaders() })).json;
const run = async (): Promise<any> => { for (let i = 0; i < STEPS.length; i++) await tick(); return (await view()); };
const WIKI: Record<string, string[][]> = {
  ceu: [['Céu Azul', 'Céu Azul é um município brasileiro do estado do Paraná.'], ['Dispersão de Rayleigh', 'Dispersão de Rayleigh é o espalhamento da luz por partículas pequenas, e por isso o céu é azul.']],
  wifi: [['WiMAX', 'WiMAX é uma interface sem fio para redes metropolitanas.'], ['Wi-Fi', 'Wi-Fi é uma rede sem fio local.']], bluetooth: [['Bluetooth', 'Bluetooth é uma tecnologia sem fio de curto alcance.']],
  'inteligencia artificial': [['Inteligência artificial', 'Inteligência artificial é a capacidade de máquinas imitarem a inteligência humana.']],
  cerebro: [['Cérebro humano', 'O cérebro humano é o órgão central do sistema nervoso, formado por neurônios.']], ram: [['Memória RAM', 'Memória RAM é uma memória volátil de acesso aleatório.']], solar: [['Energia solar', 'Energia solar é a energia do Sol, usada para gerar eletricidade e calor.']], zorblax: [['Computação quântica', 'Computação quântica usa qubits.']],
  fotoss: [['Fotossíntese', 'Fotossíntese é o processo pelo qual as plantas transformam luz em energia química.']],
  mercurio: [['Mercúrio (planeta)', 'Mercúrio é o menor planeta do Sistema Solar.'], ['Mercúrio (elemento químico)', 'Mercúrio é um elemento químico, um metal líquido.']] };
let saved: any, trial: any; const auth: Array<string | null> = [];
const net = (u: URL, b: any, h: Headers): any => {
  if (u.hostname.endsWith('supabase.co')) { auth.push(h.get('authorization')); if (u.pathname !== '/rest/v1/nexus_backup') return { status: 404 }; if (b?.first_after > 1e15) { trial = b; return { json: [b] }; } if (/eq\.9\d{15}/.test(u.search)) return { json: trial ? [trial] : [] }; if (b?.ndjson !== undefined) saved = b; return { json: saved ? [saved] : [] }; }
  if (u.hostname === 'www.googleapis.com') return { json: { keys: [] } };
  if (u.hostname === 'api.groq.com') { if (h.get('authorization') !== 'Bearer gsk_boa') return { status: 401 }; if (/17 \+ 25/.test(JSON.stringify(b))) return chat('42'); return u.pathname.endsWith('/models') ? { json: { data: [{ id: 'openai/gpt-oss-120b' }] } } : { json: { choices: [{ message: { content: /baço/i.test(JSON.stringify(b)) ? 'O baço filtra o sangue [1].' : /diferença/i.test(JSON.stringify(b)) ? 'Wi-Fi é uma rede sem fio local [1]. Bluetooth é uma tecnologia sem fio de curto alcance [2].' : 'O céu é azul por causa do espalhamento da luz por partículas pequenas [1].' } }], usage: { total_tokens: 321 } } }; }
  if (u.hostname === 'openrouter.ai') return u.pathname.endsWith('/key') ? { json: { data: { is_free_tier: true } } } : u.pathname.endsWith('/endpoints') ? { json: { data: { endpoints: [{}] } } } : chat('42');
  if (u.hostname.startsWith('generativelanguage') && u.pathname.endsWith('/chat/completions')) return { json: { choices: [{ message: { content: 'Vermelho.' } }], usage: { prompt_tokens: 270, completion_tokens: 2, total_tokens: 280 } } };
  if (u.hostname.startsWith('generativelanguage')) return { json: { data: [{ id: 'models/gemini-3.5-flash-lite' }] } };
  if (/wikipedia/.test(u.hostname)) { const q = decodeURIComponent(u.search).replaceAll('+', ' ').toLowerCase(), hit = Object.entries(WIKI).filter(([k]) => q.includes(k)).flatMap(([, v]) => v); if (hit.length) return { json: { query: { pages: hit.map(([title, extract], i) => ({ title, extract, index: i + 1, pageid: i + 1, fullurl: 'https://pt.wikipedia.org/wiki/' + encodeURIComponent(title!) })) } } }; }
  if (/wikipedia/.test(u.hostname)) return /ba.o/i.test(decodeURIComponent(u.search)) ? wiki('Baço', 'O baço é um órgão do corpo humano que filtra o sangue e serve para a defesa.') : wiki('Osmose', 'Osmose é a passagem de água por uma membrana semipermeável.');
  return empty;
};
test('o roteiro roda uma vez, passo a passo, e só mostra resultado', async () => {
  n = await Nexus.start(ALL); saved = undefined; auth.length = 0; n.net = net; const r = await run(), by = Object.fromEntries(r.steps.map((s: any) => [s.step, s]));
  expect(r.done).toBe(true); expect(r.steps.filter((s: any) => s.state === 'failed')).toEqual([]);
  expect(by['coletivo.primeira'].detail).toMatchObject({ route: 'research' }); expect(by['coletivo.repetida'].detail).toMatchObject({ route: 'cache', external: 0, tokens: 0 }); expect(by['coletivo.reformulada'].detail.external).toBe(0); expect(by['coletivo.sem_ia'].detail.external).toBe(0);
  expect(by['coletivo.persistencia'].detail).toMatchObject({ source: 'Wikipédia' }); expect(by['provedores.troca'].detail.provider).not.toBe('groq'); expect(by['servico.gemini.5'].state).toBe('ok'); expect(by['servico.groq.3'].detail.answer).toMatchObject({ right: true, tokens_in: 50 }); expect(by['ajustes.persistem'].state).toBe('pending'); expect(by['servico.supabase'].state).toBe('ok');
  expect(by['copia.ensaio_ficticio'].detail).toMatchObject({ items: 3, restored: 3, production_changed: false }); expect(by.desempenho.detail).toMatchObject({ right: by.desempenho.detail.judged }); expect(by.desempenho.detail.questions).toBeGreaterThan(8); expect(await n.sql("SELECT * FROM reviews WHERE status='open'")).toEqual([]);
  const text = JSON.stringify(r); for (const s of [SECRETS.INVITE_CODE, SECRETS.ADMIN_TOKEN, SECRETS.ADMIN_TOTP_SECRET, 'gsk_boa', 'sb_secret', 'ac_', 'nxd_']) expect(text).not.toContain(s);
  for (const t of ['accounts', 'devices', 'sync_items']) expect(await n.sql(`SELECT * FROM ${t}`), t).toEqual([]); expect(await n.sql('SELECT * FROM breakers')).toEqual([]);
  expect(n.bodies.filter((b) => /gemini/.test(b?.model ?? ''))).toHaveLength(3);   // a conferência da publicação, a prova do serviço e a troca de provedor, com frase fixa: as contas de teste não autorizaram treino
  n.calls = []; await tick(); expect(n.calls).toEqual([]);
});
test('com o Gemini ligado pelo proprietário: geração real, resposta conferida, ajuste preservado, e o painel separa certo de respondido', async () => {
  n = await Nexus.start(ALL); saved = undefined; const h = await adminHeaders(); let color = 'Vermelho.'; n.net = (u, b, x) => (u.hostname.startsWith('generativelanguage') && b?.model ? { json: { choices: [{ message: { content: color } }], usage: { prompt_tokens: 270, completion_tokens: 2, total_tokens: 280 } } } : net(u, b, x));
  await n.call('POST', '/admin/v1/flags', { key: 'provider.gemini.enabled', value: 'on' }, { headers: h }); const r = await run(), by = Object.fromEntries(r.steps.map((s: any) => [s.step, s]));
  expect(by['servico.gemini.5']).toMatchObject({ state: 'ok', detail: { answer: { right: true, text: 'Vermelho.', tokens_in: 270, tokens_out: 10 } } }); expect(by['ajustes.persistem']).toMatchObject({ state: 'ok', detail: { saved: 1, kept: 1, providers: { gemini: true } } });
  const [t] = (await n.call('GET', '/admin/v1/overview', undefined, { headers: h })).json.tests; expect(t).toMatchObject({ right: 13, wrong: 0, checks_failed: 0 }); expect(t.questions).toBeGreaterThan(20); expect(t.tokens).toBe(t.steps.reduce((a: number, s: any) => a + (s.step === 'desempenho' ? 0 : s.tokens), 0)); expect(t.providers.find((p: any) => p.id === 'groq').calls).toBeGreaterThan(0);
  color = 'Azul.'; await n.sql("DELETE FROM homologation WHERE step='servico.gemini.5'"); await tick(); expect((await view()).steps.find((s: any) => s.step === 'servico.gemini.5').state).toBe('failed');
});
test('chave nova do Supabase vai só em apikey; a antiga, que é JWT, também em Authorization', async () => {
  for (const [key, want] of [['sb_secret_abc', null], ['eyJabc.def.ghi', 'Bearer eyJabc.def.ghi']] as const) {
    n = await Nexus.start({ ...ALL, SUPABASE_SERVICE_KEY: key }); saved = undefined; auth.length = 0; n.net = net; expect((await n.call('POST', '/admin/v1/diagnostics/supabase', undefined, { headers: await adminHeaders() })).json.state).toBe('tested'); expect(new Set(auth)).toEqual(new Set([want])); await n.stop();
  }
});
test('passo interrompido vira falha e não trava os outros; fora de ambiente real nada roda', async () => {
  n = await Nexus.start({ NEXUS_ENV: 'homologacao' }); n.net = net; await tick(); await n.sql("UPDATE homologation SET state='running', at=at-600"); await tick();
  const r = (await view()); expect(r.steps[0]).toMatchObject({ state: 'failed', detail: { error: 'interrompido pelo limite do servidor' } }); expect(r.steps).toHaveLength(2); expect(r.done).toBe(false); await n.stop();
  n = await Nexus.start(); await tick(); expect((await view()).steps).toEqual([]);
});
test('resposta aprovada pelo programa e reprovada na leitura conta como errada, na página e no painel', async () => {
  n = await Nexus.start(ALL); n.net = net; const h = await adminHeaders(); await n.sql("INSERT INTO homologation(run,step,at,state,ms,detail) VALUES('2026-12-28.2','entende.cerebro',unixepoch(),'ok',1,?)", JSON.stringify({ question: 'Como funciona o cérebro humano?', text: 'O Instituto Allen…' }));
  expect((await view()).steps.find((s: any) => s.step === 'entende.cerebro')).toMatchObject({ state: 'failed', detail: { error: expect.stringContaining('instituto') } }); const [r] = (await n.call('GET', '/admin/v1/overview', undefined, { headers: h })).json.tests; expect(r).toMatchObject({ right: 0, wrong: 1 });
});
test('a prova do acervo de todos aparece para qualquer um, só com o nome do passo, e reprova se o acervo não respondeu sozinho', async () => {
  n = await Nexus.start(ALL); saved = undefined; n.net = net; await run(); const shared = async () => (await (await import('../src/homologation.ts')).sharedProof({ DB: await n.mf.getD1Database('DB') } as any)), ok = ['contas', 'primeira', 'outra_conta', 'so_guardado', 'dado_pessoal', 'limpeza'];
  expect(Object.fromEntries((await shared()).map((s) => [s.name, s.ok]))).toEqual(Object.fromEntries(ok.map((k) => [k, true]))); expect(Object.keys((await shared())[0]!)).toEqual(['name', 'ok', 'at']);
  expect((await n.sql('SELECT COUNT(*) n FROM accounts') as any[])[0].n, 'as contas de teste foram apagadas').toBe(0); const pub = await fetch_(); expect(JSON.stringify(pub)).not.toMatch(/fotoss|zq[0-9a-f]{8}/);
  await n.sql("DELETE FROM homologation WHERE step LIKE 'acervo.%' AND step NOT LIKE '%.primeira'"); await n.sql('DELETE FROM answers'); await n.sql('DELETE FROM knowledge'); for (let i = 0; i < 5; i++) await tick(); expect((await shared()).find((s) => s.name === 'outra_conta')!.ok).toBe(false); await n.stop();
});
const fetch_ = async () => (await n.call('GET', '/v1/capabilities')).json.update.shared;
test('o resultado sai do ar depois de sete dias', async () => { n = await Nexus.start({ NEXUS_ENV: 'homologacao' }); await tick(); await n.sql('UPDATE homologation SET at=at-8*86400'); expect((await view()).steps).toEqual([]); });
test('cópia vazia não prova recuperação; a prova copia de novo e exige itens', async () => {
  n = await Nexus.start(ALL); saved = undefined; n.net = net; const r = await run(), by = Object.fromEntries(r.steps.map((s: any) => [s.step, s])), c = by['copia.recuperacao_com_itens']; expect(c.state).toBe('ok'); expect(c.detail.items).toBeGreaterThan(0); expect(c.detail.already_present).toBe(c.detail.items);
  const again = async () => { await n.sql("DELETE FROM homologation WHERE step='copia.recuperacao_com_itens'"); await n.sql('DELETE FROM knowledge'); await tick(); return (await view()).steps.find((s: any) => s.step === 'copia.recuperacao_com_itens'); };
  const lost = await again(); expect(lost.state).toBe('ok'); expect(lost.detail.restored).toBe(lost.detail.items);   // conhecimento perdido: volta da cópia
  saved = undefined; expect(await again()).toMatchObject({ state: 'failed', detail: { items: 0 } });
});
test('login da Web: confere a configuração real sem criar conta, e a contagem de logins aparece', async () => {
  const seen: string[] = [], google = (over: Record<string, any> = {}) => (u: URL, b: any, h: Headers) => { if (!/identitytoolkit|firebaseappcheck/.test(u.hostname)) return net(u, b, h); const k = u.pathname.split('/').pop()!; seen.push(k); return over[k] ?? ({ projects: { json: { projectId: '123', authorizedDomains: ['localhost', 'x.workers.dev'] } }, 'accounts:createAuthUri': { json: { authUri: 'https://accounts.google.com/x' } } } as Record<string, any>)[k] ?? { status: 403, json: { error: { status: 'PERMISSION_DENIED', message: 'App attestation failed.' } } }; };
  const vars = { ...ALL, FIREBASE_WEB_API_KEY: 'AIza' + 'a'.repeat(35), FIREBASE_APP_ID: '1:123:web:abc', RECAPTCHA_SITE_KEY: '6L' + 'b'.repeat(38) }, step = async () => { await n.sql("DELETE FROM homologation WHERE step='firebase.web.6'"); await tick(); return (await view()).steps.find((s: any) => s.step === 'firebase.web.6'); };
  n = await Nexus.start(vars); saved = undefined; n.net = google(); await run(); expect((await view()).steps.find((s: any) => s.step === 'firebase.web.6')).toMatchObject({ state: 'ok', detail: { google_login_enabled: true, workers_domain_authorized: true, forged_app_refused: true } });
  n.net = google({ 'accounts:createAuthUri': { status: 400, json: { error: { message: 'OPERATION_NOT_ALLOWED' } } } }); expect(await step()).toMatchObject({ state: 'failed', detail: { google_login_enabled: false, login_error: 'OPERATION_NOT_ALLOWED' } });
  await n.sql("INSERT INTO metrics(day,name,value) VALUES(1,'firebase.login',2),(2,'appcheck.web.ok',3)"); expect((await view()).web).toMatchObject({ logins: 2, appcheck: { ok: 3 } }); expect((await n.call('GET', '/v1/homologation')).text).not.toContain('AIza');
});
