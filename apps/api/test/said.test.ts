import { afterEach, expect, test } from 'vitest';
import { FEATURES } from '../src/channels.ts';
import { holidayAsked } from '../src/holidays.ts';
import { newsAbout } from '../src/news.ts';
import { officeAsked } from '../src/offices.ts';
import { meant, ownAgenda } from '../src/said.ts';
import { weatherAsked } from '../src/weather.ts';
import { Nexus, ORIGIN, empty } from './harness.ts';
let n: Nexus; afterEach(() => n?.stop());
const beta = () => n.sql("INSERT INTO flags(key,value) VALUES('channel.stable',?)", JSON.stringify({ revision: 1, features: Object.keys(FEATURES) }));

test('clima dito de qualquer jeito vira a cidade e o dia certos', () => {
  for (const [q, city, tomorrow] of [['qnto ta o tempo em itajai', 'Itajaí', false], ['clima itajaí amanhã', 'Itajaí', true], ['como q ta o clima em sp', 'São Paulo', false], ['faz frio em joinville hj?', 'Joinville', false], ['ta chovendo em curitiba', 'Curitiba', false], ['vai chover amanha em floripa?', 'Florianópolis', true], ['tempo itajai', 'Itajaí', false], ['ta calor em itajai?', 'Itajaí', false], ['mano como ta o tempo ai', '', false], ['ta frio la fora?', '', false], ['previsão pra amanhã em sc', '', true], ['clima em itajahi', 'Itajaí', false]] as const) {
    const w = weatherAsked(meant(q) ?? ''); expect(w, q).not.toBeNull(); expect([w!.city, w!.tomorrow], q).toEqual([city.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), tomorrow]);
  }
});
test('cargo, notícia, Gemini e conversa curta também', () => {
  for (const [q, subject] of [['me fala quem manda no brasil hj', 'brasil'], ['qm é o presidente do br', 'brasil'], ['quem é o presidente', 'brasil'], ['quem governa santa catarina', 'santa catarina'], ['quem ta de presidente dos eua', 'estados unidos']]) expect(officeAsked(meant(q!) ?? '')?.subject.toLowerCase(), q).toBe(subject);
  for (const q of ['me atualiza das noticias', 'oq ta acontecendo no brasil hj', 'o que ta rolando no mundo']) expect(newsAbout(meant(q) ?? ''), q).not.toBeNull();
  for (const q of ['gemini ta on?', 'vc tá usando o gemini?', 'o gemini está funcionando?']) expect(meant(q), q).toBe('testar gemini');
  expect([meant('eae'), meant('tmj'), meant('to de boa e tu')]).toEqual(['oi', 'valeu', 'tudo bem?']); expect(ownAgenda('oq eu tenho hj')).toBe(true);
});
test('feriado sai do calendário, não da memória de um modelo', () => {
  const now = Date.parse('2026-12-31T12:00:00Z'); expect(holidayAsked('quando é o próximo feriado', now)).toBe('O próximo feriado nacional é Ano Novo: sexta-feira, 1 de janeiro de 2027, amanhã.');
  expect(holidayAsked('q dia cai o carnaval de 2027', now)).toContain('9 de fevereiro de 2027'); expect(holidayAsked('quando é a páscoa', now)).toContain('28 de março de 2027'); expect(holidayAsked('quando é o dia das mães', now)).toContain('domingo, 9 de maio de 2027'); expect(holidayAsked('quando vai ser o carnaval de 2028', now)).toContain('29 de fevereiro de 2028');
  for (const q of ['quando o flamengo joga', 'o que é o carnaval', 'qual o melhor carnaval', 'quando foi o descobrimento do brasil']) expect(holidayAsked(q, now), q).toBeNull();
});
test('na dúvida, a pergunta fica como a pessoa escreveu', () => {
  for (const q of ['quanto tempo leva pra cozinhar arroz', 'o tempo passa rápido', 'o que é clima', 'clima do Brasil no século passado', 'qual a temperatura do sol', 'tempo de gestação de um elefante', 'o que é o gemini', 'como usar o gemini', 'qual o melhor gemini ou gpt', 'quem manda em casa', 'presidente do Flamengo', 'quem foi o presidente em 1990', 'o que rolou na segunda guerra', 'tem sol na lua', 'ta frio o café', 'por que faz frio no inverno', 'previsão do dólar', 'qual a previsão do brasileirão', 'me conta as novidades do iphone', 'abre o whatsapp', 'liga pra ana', 'quem é o vice presidente do brasil', 'me conta uma piada']) expect(meant(q), q).toBeNull();
});
test('só quem está no Beta recebe; no Android a agenda aponta para o celular', async () => {
  n = await Nexus.start(); n.net = () => empty; const { token } = await n.device();
  expect((await n.ask(token, 'como ta o tempo ai')).json.text).not.toContain('De qual cidade?'); await beta();
  const a = (await n.ask(token, 'como ta o tempo ai')).json; expect(a.text).toContain('De qual cidade?'); expect(n.calls).not.toContain('generativelanguage.googleapis.com');
  expect((await n.ask(token, 'oq eu tenho hj')).json).toMatchObject({ kind: 'answer', route: 'local', text: expect.stringContaining('na agenda hoje') });
  n.calls = []; await n.ask(token, 'itajaí', { history: [{ role: 'user', text: 'vai chover amanha?' }, { role: 'assistant', text: a.text }] }); expect(n.calls).toEqual(['api.met.no']);
});

const RATE = 16_000, wav = (seconds: number, level: number): Buffer => { const b = Buffer.alloc(44 + seconds * RATE * 2); b.write('RIFF', 0); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40); for (let i = 0; i < seconds * RATE; i++) b.writeInt16LE(Math.round(level * Math.sin(i / 8)), 44 + i * 2); return b; };
const hear = async (token: string, body: Buffer) => { const r = await n.mf.dispatchFetch(ORIGIN + '/v1/transcribe', { method: 'POST', body, headers: { 'content-type': 'audio/wav', 'x-elonext-voice-consent': '1', authorization: 'Bearer ' + token } }); return { status: r.status, retry: r.headers.get('retry-after'), json: (await r.json()) as any }; };
test('a voz que falha não para a conversa do Android: a espera é de um segundo; na Web continua a verdadeira', async () => {
  n = await Nexus.start({ AI: 'on' }); let status = 200; n.net = (u) => (u.hostname === 'ai.test' ? { status, json: status === 200 ? { text: 'Abrir WhatsApp.' } : { error: 'x' } } : empty); await beta();
  const phone = await n.device(), web = await n.device({ platform: 'web' }); await n.sql("INSERT INTO flags(key,value) VALUES('limits.voice_neurons_per_account','2')");
  expect((await hear(phone.token, wav(2, 40))).json.text).toContain('WhatsApp');   // voz fraca: antes nem chegava ao modelo
  const full = await hear(phone.token, wav(2, 8000)); expect([full.status, full.retry, full.json.code]).toEqual([429, '1', 'quota_exhausted']);
  await hear(web.token, wav(2, 8000)); expect(Number((await hear(web.token, wav(2, 8000))).retry)).toBeGreaterThan(1);
  await n.sql("UPDATE flags SET value='100' WHERE key='limits.voice_neurons_per_account'"); status = 500; const broke = await hear(phone.token, wav(2, 8000)); expect([broke.status, broke.retry]).toEqual([503, '1']);
});
test('a página pública conta a voz por dia, sem som, texto nem conta', async () => {
  n = await Nexus.start({ AI: 'on' }); n.net = (u) => (u.hostname === 'ai.test' ? { json: { text: 'segredo girassol' } } : empty); const d = await n.device(); await hear(d.token, wav(1, 8000));
  await n.sql("INSERT INTO flags(key,value) VALUES('homologation.public','on')"); let v: any = {}; for (let i = 0; i < 40 && !Object.keys(v).length; i++) { await new Promise((ok) => setTimeout(ok, 50)); v = (await n.call('GET', '/v1/homologation')).json.voice; }
  expect(Object.values(v)).toEqual([{ ok: 1, android: 1 }]); expect(JSON.stringify(v)).not.toContain('girassol');
});
