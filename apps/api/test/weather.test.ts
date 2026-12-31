/** O clima pedido no aparelho real em 30/12/2026, com a fala exata. Fonte simulada. */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { CITIES } from '../src/cities.ts';
import { place, weatherAsked } from '../src/weather.ts';
import { Nexus } from './harness.ts';
let n: Nexus, t: string; const H = 3_600_000;
/** Duas madrugadas de previsão hora a hora: 20 graus, 30 às 23h locais, chuva às 23h. */
const met = (updated = Date.now()) => { const hour = (x: number) => Number(new Date(x).toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(11, 13)), start = Math.floor(Date.now() / H) * H;
  return { json: { properties: { meta: { updated_at: new Date(updated).toISOString() }, timeseries: Array.from({ length: 60 }, (_, i) => ({ time: new Date(start + i * H).toISOString(), data: { instant: { details: { air_temperature: hour(start + i * H) === 23 ? 30 : 20 } }, next_1_hours: { summary: { symbol_code: 'partlycloudy_day' }, details: { precipitation_amount: hour(start + i * H) === 23 ? 2 : 0 } } } })) } } }; };
beforeAll(async () => { n = await Nexus.start({ GROQ_API_KEY: 'gsk_teste' }); await n.sql("INSERT INTO flags(key,value) VALUES('channel.stable','{\"revision\":1,\"features\":[\"clima.1\"]}')"); }); afterAll(() => n.stop());
beforeEach(async () => { t = (await n.device()).token; n.calls = []; n.net = () => ({ status: 503 }); });

test('"Clima do tempo em Itajaí" vem da fonte, com hora, sem modelo e sem guardar', async () => {
  let asked: URL | undefined; n.net = (u) => { if (u.hostname === 'api.met.no') { asked = u; return met(); } return { status: 503 }; };
  const a = (await n.ask(t, 'Clima do tempo em Itajaí')).json; expect(a, JSON.stringify(a)).toMatchObject({ kind: 'answer', verified: true, route: 'research' });
  expect(a.text).toMatch(/^Hoje em Itajaí \(SC\): sol entre nuvens, (?:de 20 a )?30 graus, chuva prevista a partir das 23h\. Fonte: MET Norway, previsão de \d{2}\/\d{2} às \d{2}:\d{2}\.$/);
  expect(a.citations[0]).toMatchObject({ source: 'MET Norway', license: 'CC BY 4.0' }); expect([...asked!.searchParams.keys()]).toEqual(['lat', 'lon']);
  expect(n.calls.some((c) => JSON.stringify(c).includes('groq'))).toBe(false); expect(await n.sql('SELECT COUNT(*) n FROM answers')).toEqual([{ n: 0 }]);
  n.calls = []; expect((await n.ask(t, 'vai chover amanhã em Itajaí?')).json.text).toMatch(/^Amanhã em Itajaí \(SC\): .*de 20 a 30 graus/); expect(n.calls).toEqual([]);
});
test('sem cidade pergunta; cidade desconhecida, fonte fora e previsão velha são ditas', async () => {
  expect((await n.ask(t, 'como está o clima hoje?')).json.text).toContain('De qual cidade?'); expect((await n.ask(t, 'previsão do tempo em Xyzlândia')).json.text).toContain('Não achei a cidade'); expect(n.calls).toEqual([]);
  expect((await n.ask(t, 'clima em Recife')).json).toMatchObject({ kind: 'unavailable', notice: 'provider_failed' });
  n.net = () => met(Date.now() - 72 * H); expect((await n.ask(t, 'clima em Natal')).json).toMatchObject({ kind: 'unavailable', notice: 'provider_failed' });
});
test('o painel desliga a previsão', async () => {
  await n.sql("INSERT INTO flags(key,value) VALUES('weather.enabled','off')"); n.net = (u) => (u.hostname === 'api.met.no' ? met() : { status: 503 }); await n.ask(t, 'clima em Curitiba'); expect(JSON.stringify(n.calls)).not.toContain('met.no'); await n.sql("DELETE FROM flags WHERE key='weather.enabled'");
});
test('entende os jeitos de pedir, e só eles', () => {
  for (const q of ['clima em Itajaí', 'tempo em Itajaí', 'clima de Itajaí', 'o clima de hoje em Itajaí', 'como está o clima em Itajaí agora?', 'me fala o clima em Itajaí', 'previsão do tempo para Itajaí', 'previsão para hoje em Itajaí', 'temperatura em Itajaí', 'qual a previsão do tempo em Itajaí?', 'vai chover em Itajaí hoje']) expect(weatherAsked(q), q).toMatchObject({ city: 'itajai', tomorrow: false });
  expect(weatherAsked('clima de Itajaí amanhã')).toMatchObject({ city: 'itajai', tomorrow: true });
  for (const q of ['o que é clima', 'quanto tempo leva a viagem para Itajaí', 'tempo de cozimento do arroz', 'temperatura de ebulição da água', 'tempo', 'mudanças do clima', 'qual o tempo verbal']) expect(weatherAsked(q), q).toBeNull();
  expect(weatherAsked('clima no deserto')).toMatchObject({ sure: false });
});
test('as cidades são as mesmas do aplicativo, e o estado desempata', () => {
  expect(CITIES).toBe(readFileSync(new URL('../../android/assistant/intelligence-core/src/main/resources/tech/elonext/ai/knowledge/municipios.txt', import.meta.url), 'utf8').trim());
  expect(place('São Paulo')?.uf).toBe('SP'); expect(place('bom jesus pi')?.uf).toBe('PI'); expect(place('Atlântida Perdida')).toBeNull();
});
test('o cartão leva os números da mesma resposta, só para quem está no Beta, e não inventa o que falta', async () => {
  let asked = 0; const body = met(); body.json.properties.timeseries.forEach((x: any) => Object.assign(x.data.instant.details, { relative_humidity: 82, wind_speed: 5 })); n.net = (u) => (u.hostname === 'api.met.no' ? (asked++, body) : { status: 503 });
  expect((await n.ask(t, 'clima em Blumenau')).json.weather).toBeUndefined();
  await n.sql("UPDATE flags SET value='{\"revision\":2,\"features\":[\"clima.1\",\"clima.2\"]}' WHERE key='channel.stable'");
  const a = (await n.ask(t, 'clima em Blumenau')).json, w = a.weather; expect(asked).toBe(1);
  expect(w, JSON.stringify(a)).toMatchObject({ version: 1, place: 'Blumenau (SC)', day: 'today', sky: 'sol entre nuvens', maxC: 30, humidityPct: 82, windKmh: 18, feelsLikeC: null, rainProbabilityPct: null, stale: false, source: 'MET Norway' });
  expect(typeof w.currentC).toBe('number'); expect(w.nextHours).toHaveLength(3); expect(Date.parse(w.nextHours[0].at)).toBeGreaterThan(Date.parse(w.at)); expect(a.text).toContain(`${w.maxC} graus`); expect(JSON.stringify(a)).not.toMatch(/-26\.|-49\./);
  expect((await n.ask(t, 'clima em Blumenau amanhã')).json.weather).toMatchObject({ day: 'tomorrow', minC: 20, maxC: 30 });
  n.net = () => met(Date.now() - 8 * H); expect((await n.ask(t, 'clima em Joinville')).json.weather).toMatchObject({ stale: true, humidityPct: null, windKmh: null });
  n.net = () => ({ status: 503 }); expect((await n.ask(t, 'clima em Lages')).json.weather).toBeUndefined();
});
