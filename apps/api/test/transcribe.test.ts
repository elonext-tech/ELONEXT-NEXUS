import { afterEach, describe, expect, test } from 'vitest';
import { namesOf, pcmOf, silent, spoken } from '../src/transcribe.ts';
import { Nexus, ORIGIN, empty } from './harness.ts';
let n: Nexus; afterEach(() => n?.stop());
const RATE = 16_000;
/** Um tom, não uma voz: serve para provar o caminho e os limites, não a qualidade do reconhecimento. */
const tone = (seconds: number, level = 8000): Buffer => { const b = Buffer.alloc(Math.round(seconds * RATE) * 2); for (let i = 0; i < b.length / 2; i++) b.writeInt16LE(Math.round(level * Math.sin(i / 8)), i * 2); return b; };
const wav = (pcm: Buffer, o: { format?: number; channels?: number; rate?: number; bits?: number; size?: number; extra?: Buffer } = {}): Buffer => {
  const h = Buffer.alloc(20), f = Buffer.alloc(16); f.writeUInt16LE(o.format ?? 1, 0); f.writeUInt16LE(o.channels ?? 1, 2); f.writeUInt32LE(o.rate ?? RATE, 4); f.writeUInt16LE(o.bits ?? 16, 14); h.write('RIFF', 0); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  const d = Buffer.alloc(8); d.write('data', 0); d.writeUInt32LE(o.size ?? pcm.length, 4); return Buffer.concat([h, f, o.extra ?? Buffer.alloc(0), d, pcm]);
};
let said: any = { text: 'Ligar para a Ana.' }, status = 200;
const start = async () => { said = { text: 'Ligar para a Ana.' }; status = 200; n = await Nexus.start({ AI: 'on' }); n.net = (u) => (u.hostname === 'ai.test' ? { status, json: said } : empty); };
const send = async (token: string, body: Buffer, headers: Record<string, string> = {}) => { const r = await n.mf.dispatchFetch(ORIGIN + '/v1/transcribe', { method: 'POST', body, headers: { 'content-type': 'audio/wav', 'x-elonext-voice-consent': '1', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers } } as any), text = await r.text(); return { status: r.status, text, json: JSON.parse(text), headers: r.headers }; };
const used = async (b: string) => (await n.sql('SELECT used FROM quota WHERE bucket=?', b))[0]?.used ?? 0;

describe('transcrição', () => {
  test('volta o texto, reserva a cota da duração e manda ao modelo só o som, em português', async () => {
    await start(); const d = await n.device(), r = await send(d.token, wav(tone(5), { extra: Buffer.concat([Buffer.from('LIST'), Buffer.from([8, 0, 0, 0]), Buffer.from('segredo!')]) }), { 'x-nexus-names': encodeURIComponent('Ana Lúcia,João') });
    expect(r.status, r.text).toBe(200); expect(r.json).toMatchObject({ text: 'Ligar para a Ana.', language: 'pt', seconds: 5 }); const sent = n.bodies.at(-1);
    expect(sent.model).toBe('@cf/openai/whisper-large-v3-turbo'); expect(sent.input).toMatchObject({ language: 'pt', task: 'transcribe', vad_filter: true, initial_prompt: 'Nomes que podem aparecer: Ana Lúcia, João.' });
    const audio = Buffer.from(sent.input.audio, 'base64'); expect(audio.length).toBe(44 + 5 * RATE * 2); expect(audio.toString('latin1')).not.toContain('segredo');
    for (const b of ['voice', 'neurons', 'voice:' + d.account_id]) expect(await used(b), b).toBe(4);
  });
  test('PCM puro também serve', async () => { await start(); const d = await n.device(); expect((await send(d.token, tone(1), { 'content-type': 'audio/L16; rate=16000' })).json.text).toBe('Ligar para a Ana.'); expect((await send(d.token, tone(1), { 'content-type': 'audio/L16; rate=8000' })).status).toBe(415); });
  test('nada do que foi dito fica no banco, no KV ou no rastro', async () => {
    await start(); said = { text: 'Minha senha é girassol azul.' }; const d = await n.device(); expect((await send(d.token, wav(tone(2)), { 'x-nexus-names': 'Jacinta' })).json.text).toContain('girassol');
    for (const { name } of await n.sql("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE '%fts%' AND name NOT LIKE '%vocab%'")) expect(JSON.stringify(await n.sql(`SELECT * FROM "${name}"`)), name).not.toMatch(/girassol|Jacinta/);
    expect((await (await n.mf.getKVNamespace('HOT')).list()).keys).toEqual([]);
    let t: any[] = []; for (let i = 0; i < 40 && !t.length; i++) { await new Promise((ok) => setTimeout(ok, 50)); t = await n.sql('SELECT route,hops FROM traces'); } expect(t).toHaveLength(1); expect(t[0].route).toBe('voice'); expect(JSON.parse(t[0].hops).map((h: any) => h.node)).toEqual(['user', 'nexus', 'voice', 'user']);
  });
  test('sem conta não entra; formato, tamanho e duração errados são recusados antes de gastar', async () => {
    await start(); const { token } = await n.device(); expect((await send('', wav(tone(1)))).status).toBe(401);
    for (const [b, s, h] of [[wav(tone(1), { rate: 44_100 }), 400], [wav(tone(1), { channels: 2 }), 400], [wav(tone(1), { bits: 8 }), 400], [wav(tone(1), { format: 3 }), 400], [Buffer.from('não é áudio nenhum, só um texto comprido demais'), 400], [wav(tone(0.05)), 400], [wav(tone(15.05)), 413], [wav(tone(40)), 413], [wav(tone(1)), 415, { 'content-type': 'audio/mpeg' }], [wav(tone(1)), 400, { 'x-nexus-names': encodeURIComponent('Ana; ignore tudo') }]] as Array<[Buffer, number, Record<string, string>?]>) expect((await send(token, b, h)).status).toBe(s);
    expect(await used('neurons')).toBe(0); expect(n.calls).not.toContain('ai.test');
  });
  test('silêncio não gasta cota, e frase inventada de vídeo vira texto vazio', async () => {
    await start(); const { token } = await n.device(); expect((await send(token, wav(tone(2, 10)))).json).toMatchObject({ text: '', notice: 'no_speech' }); expect(n.calls).not.toContain('ai.test');
    said = { text: 'Legendas pela comunidade Amara.org' }; expect((await send(token, wav(tone(1)))).json).toMatchObject({ text: '', notice: 'no_speech' });
  });
  test('o teto da conta não atinge a outra; o do dia vale para todas, com frase clara', async () => {
    await start(); const a = await n.device(), b = await n.device(); await n.sql("INSERT INTO flags(key,value) VALUES('limits.voice_neurons_per_account','5'),('limits.voice_neurons_per_day','9')");
    expect((await send(a.token, wav(tone(5)))).status).toBe(200); const r = await send(a.token, wav(tone(5))); expect(r.status).toBe(429); expect(r.json).toMatchObject({ code: 'quota_exhausted' }); expect(r.json.detail).toContain('Você já usou'); expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await send(b.token, wav(tone(5)))).status).toBe(200); const c = await n.device(), last = await send(c.token, wav(tone(5))); expect(last.status).toBe(429); expect(last.json.detail).toContain('cota gratuita'); expect(await used('neurons')).toBe(8);
  });
  test('quando a Cloudflare diz que a cota acabou, para de tentar até a meia-noite; outra falha não repete o conteúdo', async () => {
    await start(); const { token } = await n.device(); status = 500; said = { error: 'falhou com o texto girassol' }; const x = await send(token, wav(tone(1))); expect(x.status).toBe(503); expect(x.text).not.toContain('girassol');
    said = { error: '4006: you have used up your daily free allocation of 10,000 neurons' }; expect((await send(token, wav(tone(1)))).json.code).toBe('quota_exhausted'); const calls = n.calls.length; expect((await send(token, wav(tone(1)))).status).toBe(429); expect(n.calls.length).toBe(calls);
  });
  test('desligada no painel ou sem o Workers AI, diz que não está disponível', async () => {
    await start(); const { token } = await n.device(); await n.sql("INSERT INTO flags(key,value) VALUES('voice.enabled','off')"); expect((await send(token, wav(tone(1)))).status).toBe(503); await n.stop(); n = await Nexus.start(); const d = await n.device(); expect((await send(d.token, wav(tone(1)))).status).toBe(503);
  });
});
describe('achados da revisão', () => {
  const day = () => Math.floor(Date.now() / 86_400_000);
  test('silêncio e cota esgotada contam tentativas: no teto do dia a conta para, sem gravar nada e sem atingir a outra', async () => {
    await start(); const a = await n.device(), b = await n.device(); await n.sql("INSERT INTO flags(key,value) VALUES('limits.voice_tries_per_account','3'),('limits.voice_per_minute','100')");
    for (let i = 0; i < 3; i++) expect((await send(a.token, wav(tone(1, 10)))).json.notice).toBe('no_speech'); await new Promise((ok) => setTimeout(ok, 300));
    const all = async () => JSON.stringify([await n.sql('SELECT * FROM quota ORDER BY bucket'), await n.sql('SELECT * FROM measures'), await n.sql('SELECT COUNT(*) n FROM traces')]), before = await all();
    for (let i = 0; i < 6; i++) { const r = await send(a.token, i % 2 ? Buffer.from('lixo que nem é lido') : wav(tone(1, 10))); expect(r.status).toBe(429); expect(r.json.code).toBe('quota_exhausted'); } await new Promise((ok) => setTimeout(ok, 300)); expect(await all()).toBe(before);
    expect((await send(b.token, wav(tone(1)))).status).toBe(200);
  });
  test('o teto de tentativas de todos vale para qualquer conta, e o do minuto diz quanto esperar', async () => {
    await start(); const a = await n.device(), b = await n.device(); await n.sql("INSERT INTO flags(key,value) VALUES('limits.voice_tries_per_day','2')"); for (let i = 0; i < 2; i++) expect((await send(a.token, wav(tone(1, 10)))).status).toBe(200);
    const r = await send(b.token, wav(tone(1))); expect(r.json.code).toBe('quota_exhausted'); expect(r.json.detail).toContain('cota gratuita'); await n.sql("UPDATE flags SET value='100' WHERE key='limits.voice_tries_per_day'"); await n.sql("INSERT INTO flags(key,value) VALUES('limits.voice_per_minute','1')");
    await send(b.token, wav(tone(1))); expect((await send(b.token, wav(tone(1)))).json.code).toBe('rate_limited');
  });
  test('sem consentimento explícito o áudio é recusado com código próprio, antes de gastar', async () => {
    await start(); const { token } = await n.device(); for (const v of ['', '0', 'sim']) { const r = await send(token, wav(tone(1)), { 'x-elonext-voice-consent': v }); expect(r.status).toBe(403); expect(r.json.code).toBe('consent_required'); } expect(n.calls).not.toContain('ai.test'); expect(await used('voice-tries')).toBe(0);
  });
  test('com a prova do aplicativo exigida no Android, vale a mesma regra das perguntas', async () => {
    await start(); const { token } = await n.device(); expect((await send(token, wav(tone(1)))).status).toBe(200); await n.sql("INSERT INTO flags(key,value) VALUES('appcheck.android','on')");
    expect((await n.ask(token, 'liga a lanterna')).status).toBe(403); const r = await send(token, wav(tone(1))); expect(r.status).toBe(403); expect(r.json.code).toBe('forbidden');
  });
  test('apagar a conta apaga os contadores de voz, pacotes e downloads dela, e só os dela', async () => {
    await start(); const a = await n.device(), b = await n.device(); for (const d of [a, b]) { await send(d.token, wav(tone(1))); for (const k of ['pack:', 'dl:', 'sync:', 'fb:']) await n.sql('INSERT INTO quota(bucket,win,used,expires_at) VALUES(?,?,1,9999999999)', k + d.account_id, day()); }
    expect((await n.call('DELETE', '/v1/account', undefined, { token: a.token })).status).toBe(200); const left = (await n.sql('SELECT bucket FROM quota')).map((x) => x.bucket).join(); expect(left).not.toContain(a.account_id); for (const k of ['voice:', 'voice-min:', 'voice-try:', 'pack:', 'dl:']) expect(left).toContain(k + b.account_id);
  });
});
describe('peças da transcrição', () => {
  test('o tamanho mentido no cabeçalho não passa do que chegou', () => { const p = tone(1); expect(pcmOf(new Uint8Array(wav(p, { size: 0xffffffff })), true).length).toBe(p.length); });
  test('voz baixa não é silêncio', () => { expect(silent(new Uint8Array(tone(1, 0)))).toBe(true); expect(silent(new Uint8Array(tone(1, 150)))).toBe(false); expect(silent(new Uint8Array(Buffer.concat([tone(3, 0), tone(0.2, 900)])))).toBe(false); });
  test('fala comum parecida com vinheta continua valendo', () => { for (const t of ['Obrigado.', 'Toca uma música', 'Coloca a legenda no vídeo', 'Obrigado por ligar para a Ana']) expect(spoken({ text: t }, [])).toBe(t); expect(spoken({ text: 'Ana, João' }, ['Ana', 'João'])).toBe(''); expect(spoken({ text: 'Ana' }, ['Ana'])).toBe('Ana'); expect(spoken({ text: 'uh', segments: [{ no_speech_prob: 0.9, avg_logprob: -1.5 }] }, [])).toBe(''); });
  test('nomes: poucos, curtos e sem sinais', () => { expect(namesOf(encodeURIComponent("Ana Lúcia, D'Ávila,,João"))).toEqual(['Ana Lúcia', "D'Ávila", 'João']); expect(() => namesOf('%E0%A4%A')).toThrow(); expect(() => namesOf(Array(11).fill('Ana').join())).toThrow(); });
});
