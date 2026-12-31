/** Previsão do tempo do MET Norway, gratuita e sem chave. Só as coordenadas da cidade saem daqui; sem previsão recente, isso é dito e nada é inventado. */
import { fold, normalize } from '@nexus/core';
import { CITIES } from './cities.ts';
import type { Env } from './env.ts';
import { AGENT, egress, readText } from './http.ts';

export interface Place { name: string; uf: string; lat: string; lon: string }
export interface Forecast { place: Place; tomorrow: boolean; sky: string; min: number; max: number; rain: number; from: number | null; updated: number }
const DAY = '(hoje|agora|amanha)', ASK = '(?:(?:me )?(?:fal[ae]|diz|diga|mostr[ae]|ve|veja|quero saber)(?: me)? )?';
const IN = new RegExp(`^${ASK}(?:(?:qual|como)(?: e| esta| vai estar| vai ficar| fica| ta)? (?:a |o )?(?:previsao(?: do tempo)?|tempo|clima)|(?:a )?previsao(?: do tempo)?|(?:o )?clima(?: do tempo)?|(?:o )?tempo(?= (?:(?:para|de) )?(?:hoje|agora|amanha|em)\\b)|(?:sera que )?vai chover|vai fazer (?:sol|frio|calor)|(?:qual )?(?:e )?(?:a )?temperatura)(?: (?:para|pra|de))?(?: ${DAY})?(?: (?:em|no|na) (.{2,40}?))?(?: ${DAY})?$`);
const OF = new RegExp(`^${ASK}(?:qual (?:e )?)?(?:a |o )?(?:clima(?: do tempo)?|previsao do tempo)(?: ${DAY})? (?:de|para|pra) (.{2,40}?)(?: ${DAY})?$`);
/** "clima do tempo em Itajaí": Itajaí, hoje. Null: não é pedido de previsão ("o que é clima", "clima do Brasil no século passado"). */
export function weatherAsked(question: string): { city: string; tomorrow: boolean; /** Sem dúvida é previsão: se a cidade não existe, vale dizer. "Clima no deserto" segue como pergunta comum. */ sure: boolean } | null {
  const n = normalize(question), m = n.match(IN) ?? n.match(OF); return m ? { city: m[2] ?? '', tomorrow: m[1] === 'amanha' || m[3] === 'amanha', sure: /previsao|chover|tempo|hoje|agora|amanha/.test(n) } : null;
}
const flat = (s: string): string => fold(s).replace(/[^a-z0-9]+/g, ' ').trim();
let cities: Map<string, Place> | undefined;
/** "Bom Jesus PI" escolhe entre cidades de mesmo nome; sem o estado, a capital vem primeiro. */
export function place(said: string): Place | null {
  if (!cities) { cities = new Map(); for (const l of CITIES.split('\n')) { const [name, uf, lat, lon] = l.split(';') as [string, string, string, string], p = { name, uf, lat, lon }, k = flat(name); if (!cities.has(k)) cities.set(k, p); cities.set(`${k} ${uf.toLowerCase()}`, p); } }
  return cities.get(flat(said)) ?? null;
}
/** Uma letra de diferença, como a voz e a pressa escrevem ("itajahi"). Só quando existe uma única cidade assim. */
export function placeNear(said: string): Place | null {
  const w = flat(said); if (w.length < 6 || place(said)) return place(said); const found = new Map<string, Place>();
  for (const [k, p] of cities!) if (Math.abs(k.length - w.length) <= 1 && k === flat(p.name) && oneApart(k, w)) found.set(k, p); return found.size === 1 ? [...found.values()][0]! : null;
}
function oneApart(a: string, b: string): boolean {
  let i = 0; while (i < a.length && a[i] === b[i]) i++; let x = a.length - 1, y = b.length - 1; while (x >= i && y >= i && a[x] === b[y]) { x--; y--; } return x - i < 1 && y - i < 1;
}
const ZONE: Record<string, string> = { AC: 'America/Rio_Branco', AM: 'America/Manaus', MT: 'America/Manaus', MS: 'America/Manaus', RO: 'America/Manaus', RR: 'America/Manaus' };
const zoneOf = (p: Place): string => ZONE[p.uf] ?? 'America/Sao_Paulo';
const local = (t: number, zone: string): { day: string; hour: number } => { const s = new Date(t).toLocaleString('sv-SE', { timeZone: zone }); return { day: s.slice(0, 10), hour: Number(s.slice(11, 13)) }; };
const SKY: Array<[RegExp, string]> = [[/thunder/, 'possibilidade de trovoadas'], [/^heavyrain/, 'chuva forte'], [/^lightrain/, 'chuva fraca'], [/^rain/, 'chuva'], [/snow|sleet/, 'neve'], [/^clearsky/, 'céu limpo'], [/^fair/, 'poucas nuvens'], [/^partlycloudy/, 'sol entre nuvens'], [/^cloudy/, 'nublado'], [/^fog/, 'neblina']];
const H = 3_600_000, FRESH = 30 * 60_000, OLD = 48 * H, kept = new Map<string, { at: number; body: any }>();

export async function forecast(e: Env, p: Place, tomorrow: boolean, signal?: AbortSignal, now = Date.now()): Promise<Forecast> {
  const key = `lat=${Number(p.lat).toFixed(2)}&lon=${Number(p.lon).toFixed(2)}`, old = kept.get(key); let body = old && now - old.at < FRESH ? old.body : null;
  if (!body) {
    // A fonte pede um nome que a identifique e um endereço de contato: é o do site público, nunca o de uma pessoa.
    const r = await egress('https://api.met.no/weatherapi/locationforecast/2.0/compact?' + key, { headers: { 'user-agent': e.HTTP_USER_AGENT ?? AGENT, accept: 'application/json' }, timeoutMs: 5000, ...(signal ? { signal } : {}) });
    if (r.status !== 200) { await r.body?.cancel(); throw new Error('fonte respondeu ' + r.status); } body = JSON.parse(await readText(r, 1_000_000)); if (kept.size > 200) kept.clear(); kept.set(key, { at: now, body });
  }
  const zone = zoneOf(p), want = local(now + (tomorrow ? 24 * H : 0), zone).day, updated = Date.parse(body?.properties?.meta?.updated_at); if (!(updated > now - OLD)) throw new Error('previsão antiga ou sem data');
  let min = Infinity, max = -Infinity, rain = 0, from: number | null = null, until = 0, sky = '', far = 99;
  for (const x of (Array.isArray(body.properties.timeseries) ? body.properties.timeseries : []) as any[]) {
    const t = Date.parse(x?.time), c = x?.data?.instant?.details?.air_temperature; if (!Number.isFinite(t) || typeof c !== 'number' || t < now - H) continue;
    const { day, hour } = local(t, zone); if (day !== want) continue; min = Math.min(min, c); max = Math.max(max, c);
    const one = x.data.next_1_hours, next = one ?? x.data.next_6_hours, mm = Number(next?.details?.precipitation_amount) || 0, code = next?.summary?.symbol_code;
    // As horas distantes vêm em blocos de seis: a mesma chuva não é somada duas vezes.
    if (t >= until) { rain += mm; until = t + (one ? 1 : 6) * H; if (mm >= 0.3 && from === null) from = hour; }
    if (typeof code === 'string' && Math.abs(hour - 14) < far) { far = Math.abs(hour - 14); sky = SKY.find(([re]) => re.test(code))?.[1] ?? 'tempo variável'; }
  }
  if (min > max) throw new Error('sem previsão para esse dia');
  return { place: p, tomorrow, sky, min: Math.round(min), max: Math.round(max), rain, from, updated };
}
export function told(w: Forecast): string {
  const rain = w.rain < 0.5 ? 'sem chuva prevista' : `chuva prevista${w.from === null ? '' : ` a partir das ${w.from}h`}${w.rain >= 10 ? ', forte' : ''}`, at = new Date(w.updated).toLocaleString('pt-BR', { timeZone: zoneOf(w.place), day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');
  return `${w.tomorrow ? 'Amanhã' : 'Hoje'} em ${w.place.name} (${w.place.uf}): ${w.sky ? w.sky + ', ' : ''}${w.min === w.max ? `${w.min} graus` : `de ${w.min} a ${w.max} graus`}, ${rain}. Fonte: MET Norway, previsão de ${at}.`;
}
