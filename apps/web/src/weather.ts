import type { Weather } from '@nexus/sdk-js';
/** O cartão do clima em palavras: o mesmo na conversa e no painel do computador. O que a fonte não informa vira travessão. */
export type { Weather };
export interface Sky { place: string; when: string; degrees: string; sky: string; range: string; air: string; hours: string[]; source: string }
const n = (x: number | null | undefined, unit = ''): string => typeof x === 'number' && Number.isFinite(x) ? Math.round(x) + unit : '—';
const clock = (at: string, o: Intl.DateTimeFormatOptions): string => { const d = new Date(at); return Number.isNaN(+d) ? '—' : d.toLocaleTimeString('pt-BR', o); };
export function told(w: Weather): Sky {
  const sky = w.sky || 'Sem descrição do céu', now = typeof w.currentC === 'number';
  return { place: w.place, when: (w.day === 'tomorrow' ? 'Previsão de amanhã' : 'Previsão de hoje') + (w.stale ? ' · pode estar desatualizada' : ''), degrees: n(now ? w.currentC : w.maxC, '°'), sky: sky[0]!.toUpperCase() + sky.slice(1), range: `Mín. ${n(w.minC, '°')}  Máx. ${n(w.maxC, '°')}`,
    air: `Umidade ${n(w.humidityPct, '%')}   Vento ${n(w.windKmh, ' km/h')}`, hours: (w.nextHours ?? []).slice(0, 3).map((h) => `${clock(h.at, { hour: '2-digit' }).replace(/\D/g, '')}h ${n(h.currentC, '°')}`), source: `${w.source}, ${clock(w.updatedAt, { hour: '2-digit', minute: '2-digit' })}` };
}
