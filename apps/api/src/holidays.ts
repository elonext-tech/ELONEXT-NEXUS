/** Feriados nacionais e datas móveis, por conta e não por memória de modelo. Leis 662/1949, 6.802/1980 e 14.759/2023; a Páscoa é a do calendário gregoriano. */
import { normalize } from '@nexus/core';
const DAY = 86_400_000, WEEK = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const at = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d);
function easter(y: number): number { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7, f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114; return at(y, Math.floor(f / 31), (f % 31) + 1); }
/** O n-ésimo domingo do mês. */
const sunday = (y: number, m: number, n: number): number => { const first = at(y, m, 1); return first + ((7 - new Date(first).getUTCDay()) % 7 + 7 * (n - 1)) * DAY; };
const DATES: Array<[name: string, said: RegExp, holiday: boolean, on: (y: number) => number]> = [
  ['Ano Novo', /^(?:ano novo|virada do ano|reveillon)$/, true, (y) => at(y, 1, 1)], ['Carnaval (terça-feira)', /^carnaval$/, false, (y) => easter(y) - 47 * DAY], ['Sexta-feira Santa', /^sexta(?: feira)? santa$/, true, (y) => easter(y) - 2 * DAY], ['Páscoa', /^pascoa$/, false, easter],
  ['Tiradentes', /^tiradentes$/, true, (y) => at(y, 4, 21)], ['Dia do Trabalho', /^dia do trabalh(?:o|ador)$/, true, (y) => at(y, 5, 1)], ['Dia das Mães', /^dia das maes$/, false, (y) => sunday(y, 5, 2)], ['Corpus Christi', /^corpus christi$/, false, (y) => easter(y) + 60 * DAY], ['Dia dos Namorados', /^dia dos namorados$/, false, (y) => at(y, 6, 12)],
  ['Dia dos Pais', /^dia dos pais$/, false, (y) => sunday(y, 8, 2)], ['Independência do Brasil', /^(?:dia da )?independencia(?: do brasil)?$/, true, (y) => at(y, 9, 7)], ['Nossa Senhora Aparecida', /^(?:dia de )?nossa senhora(?: aparecida)?$/, true, (y) => at(y, 10, 12)], ['Dia das Crianças', /^dia das criancas$/, false, (y) => at(y, 10, 12)], ['Finados', /^(?:dia de )?finados$/, true, (y) => at(y, 11, 2)],
  ['Proclamação da República', /^proclamacao da republica$/, true, (y) => at(y, 11, 15)], ['Dia da Consciência Negra', /^(?:dia da )?consciencia negra$/, true, (y) => at(y, 11, 20)], ['Natal', /^natal$/, true, (y) => at(y, 12, 25)],
];
const ASK = /^(?:(?:quando|(?:em )?que dia(?: da semana)?|qual (?:e )?(?:o dia|a data)(?: d[aeo])?)(?: (?:e|cai|vai ser|sera|que e|que cai))? (?:o |a )?|qual (?:e )?o )(.{4,40}?)(?: (?:de |em )?(20\d\d))?(?: (?:agora|nacional|no brasil|deste ano|esse ano))*$/;
/** Null: não é pergunta sobre uma data destas. */
export function holidayAsked(question: string, now = Date.now()): string | null {
  const m = normalize(question).match(ASK); if (!m) return null; const [y, mo, d] = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).split('-').map(Number) as [number, number, number], today = at(y, mo, d);
  const say = (name: string, t: number): string => { const x = new Date(t), left = Math.round((t - today) / DAY); return `${name}: ${WEEK[x.getUTCDay()]}, ${x.toLocaleDateString('pt-BR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })}${left === 0 ? ', hoje' : left === 1 ? ', amanhã' : left > 1 ? `, daqui a ${left} dias` : ''}.`; };
  if (/^(?:proximo )?feriado$/.test(m[1]!) && !m[2]) { const next = [y, y + 1].flatMap((k) => DATES.filter((x) => x[2]).map((x) => ({ name: x[0], t: x[3](k) }))).filter((x) => x.t > today).sort((a, b) => a.t - b.t)[0]!; return 'O próximo feriado nacional é ' + say(next.name, next.t); }
  const one = DATES.find((x) => x[1].test(m[1]!)); if (!one) return null; if (m[2]) return say(one[0], one[3](Number(m[2]))); const t = one[3](y); return say(one[0], t < today ? one[3](y + 1) : t);
}
