import { refineFinalTranscript } from '@nexus/core/essentials/commands/index';
import { normalize } from '@nexus/core';
import { db, now, type Env } from './env.ts';
import { ApiError, readBytes } from './http.ts';
import { appCheck } from './appcheck.ts';
import { on } from './channels.ts';
import { note } from './ledger.ts';
import { latencyBucket, limitOf, takeAll } from './limits.ts';
import { FREE_NEURONS } from './registry.ts';
import { edgeError } from './providers.ts';
import type { Principal } from './auth.ts';
/**
 * Voz em texto, em português. O áudio existe só na memória deste pedido: não é guardado, não vai para o rastro nem para o log, e o texto só volta para quem mandou.
 * Whisper turbo no Workers AI, 46,63 neurônios por minuto, dentro da cota gratuita: https://developers.cloudflare.com/workers-ai/platform/pricing/
 */
const MODEL = '@cf/openai/whisper-large-v3-turbo', PER_MINUTE = 46.63, RATE = 16_000, MAX_SECONDS = 15, MAX_BYTES = MAX_SECONDS * RATE * 2 + 4096, TIMEOUT = 20_000;
export interface Transcript { text: string; language: 'pt'; seconds: number; notice?: 'no_speech'; latency_ms: number }

/** WAV PCM de 16 bits, mono, 16 kHz. O tamanho anunciado pode mentir (gravação ao vivo): vale o que chegou. */
export function pcmOf(b: Uint8Array, wav: boolean): Uint8Array {
  const bad = (why: string): never => { throw new ApiError('invalid_request', why); }; let pcm = b;
  if (wav) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (at: number): string => String.fromCharCode(...b.subarray(at, at + 4)); let ok = false, at = 12; pcm = b.subarray(0, 0);
    if (b.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') bad('O áudio não é um WAV.');
    while (at + 8 <= b.length) {
      const name = tag(at), size = v.getUint32(at + 4, true), from = at + 8;
      if (name === 'fmt ' && size >= 16 && from + 16 <= b.length) { ok = v.getUint16(from, true) === 1 && v.getUint16(from + 2, true) === 1 && v.getUint32(from + 4, true) === RATE && v.getUint16(from + 14, true) === 16; if (!ok) bad('Envie WAV PCM de 16 bits, mono, 16 kHz.'); }
      if (name === 'data') { pcm = b.subarray(from, Math.min(b.length, from + size)); break; }
      at = from + size + (size & 1);
    }
    if (!ok) bad('O WAV não diz o formato do áudio.');
  }
  pcm = pcm.subarray(0, pcm.length & ~1); if (pcm.length < RATE / 5) bad('O áudio é curto demais.'); if (pcm.length > MAX_SECONDS * RATE * 2) throw new ApiError('payload_too_large', `O áudio passa de ${MAX_SECONDS} segundos.`); return pcm;
}
/** Nem o trecho mais alto tem som de voz. Perguntar ao modelo gastaria cota para ele inventar uma frase. */
export function silent(pcm: Uint8Array, floor = 50): boolean {
  const v = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength), n = pcm.length >> 1, step = RATE / 20;
  for (let at = 0; at < n; at += step) { let sum = 0, k = 0; for (let i = at; i < Math.min(n, at + step); i += 2, k++) { const x = v.getInt16(i * 2, true); sum += x * x; } if (Math.sqrt(sum / k) > floor) return false; } return true;
}
/** O cabeçalho é refeito aqui: o que segue para o modelo é só o som, sem nada que o arquivo trouxesse junto. */
function wavOf(pcm: Uint8Array): Uint8Array {
  const out = new Uint8Array(44 + pcm.length), v = new DataView(out.buffer), put = (at: number, s: string): void => { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); v.setUint32(4, 36 + pcm.length, true); put(8, 'WAVE'); put(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, pcm.length, true); out.set(pcm, 44); return out;
}
const base64 = (b: Uint8Array): string => { const own = (b as { toBase64?: () => string }).toBase64; if (own) return own.call(b); const out: string[] = []; for (let i = 0; i < b.length; i += 0x6000) out.push(btoa(String.fromCharCode(...b.subarray(i, i + 0x6000)))); return out.join(''); };
/** Nomes que a pessoa costuma dizer (contatos, aplicativos): só letras, poucos e curtos. Ajudam a grafia e não ficam em lugar nenhum. */
export function namesOf(raw: string | null): string[] {
  if (!raw) return []; let text: string; try { text = decodeURIComponent(raw); } catch { throw new ApiError('invalid_request', 'x-nexus-names inválido.'); }
  const list = text.split(',').map((x) => x.trim()).filter(Boolean); if (raw.length > 2000 || list.length > 10 || list.some((x) => x.length > 40 || !/^[\p{L}\p{M}\d][\p{L}\p{M}\d '.-]*$/u.test(x))) throw new ApiError('invalid_request', 'x-nexus-names aceita até 10 nomes, só com letras e números.'); return list;
}
/** O que este tipo de modelo escreve quando ninguém falou: legendas e despedidas de vídeo. Só vale quando é o texto inteiro. */
const GHOST = /^(?:legendas? (?:pela|por|da) .{0,40}|.{0,30}amara org.{0,10}|(?:obrigad[oa] (?:por|pela) (?:assistir|audiencia|ver)).{0,20}|(?:inscreva se|se inscreva) no canal.{0,30}|musica|aplausos|silencio)$/;
export function spoken(r: { text?: unknown; segments?: unknown }, names: string[]): string {
  const text = String(r.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000), n = normalize(text); if (!/[\p{L}\d]/u.test(text) || GHOST.test(n)) return '';
  if (names.length > 1 && n === normalize(names.join(', ')) || n.startsWith(normalize(HINT))) return '';
  const seg = (Array.isArray(r.segments) ? r.segments : []) as Array<{ no_speech_prob?: number; avg_logprob?: number }>;
  return seg.length && seg.every((s) => (s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -1) ? '' : refineFinalTranscript(text);
}
const untilMidnight = (): number => 86_400 - (now() % 86_400);
const HINT = 'Nomes que podem aparecer:';

/**
 * O aplicativo Android usa um cliente só para voz e conversa: qualquer 429 ou 503 daqui põe os dois em descanso pelo tempo do retry-after, até uma hora
 * (NexusClient.failed). A voz que falha não pode calar a conversa, então para ele a espera é de um segundo; quem segura a insistência são os tetos daqui.
 */
export async function transcribe(e: Env, f: Record<string, string>, who: Principal, r: Request): Promise<Transcript> {
  try { return await hear(e, f, who, r); } catch (x) {
    if (x instanceof ApiError && who.platform === 'android' && on(f, who, 'voz.1') && /^(?:quota_exhausted|rate_limited|unavailable)$/.test(x.code)) throw new ApiError(x.code, x.message, 1); throw x;
  }
}
/** Voz de longe chega fraca. Medido com fala sintética e ruído: em 25 o modelo ainda entende, e só ruído volta vazio. */
const FAINT = 20, /** Cerca de 200 frases curtas por dia, dentro do teto da casa. */ ROOM = 600;
async function hear(e: Env, f: Record<string, string>, who: Principal, r: Request): Promise<Transcript> {
  // Quem guarda a autorização é o aplicativo; aqui ela precisa ser dita em cada envio, para nenhum cliente mandar voz por engano.
  if (r.headers.get('x-elonext-voice-consent') !== '1') throw new ApiError('consent_required', 'Para transcrever pela central, a pessoa precisa autorizar o envio da voz.');
  const t0 = Date.now(), type = (r.headers.get('content-type') ?? '').toLowerCase().replace(/\s/g, ''), wav = /^audio\/(?:wav|x-wav|wave|vnd\.wave)(?:;|$)/.test(type);
  if (!wav && !/^audio\/l16;rate=16000(?:;channels=1)?$/.test(type)) throw new ApiError('unsupported_media', 'Envie audio/wav, ou audio/L16;rate=16000 (mono, 16 bits, do byte menor para o maior).');
  if (f['voice.enabled'] === 'off' || !e.AI) throw new ApiError('unavailable', 'A transcrição pela central não está disponível.');
  const names = namesOf(r.headers.get('x-nexus-names'));
  // Primeiro o dia, depois o minuto: assim nem a insistência barrada no minuto grava sem fim. Conta no teto do dia não grava mais nada.
  const tries = await takeAll(e, [['voice-try:' + who.accountId, limitOf(f, 'voice_tries_per_account'), 1], ['voice-tries', limitOf(f, 'voice_tries_per_day'), 1], ['voice-min:' + who.accountId, limitOf(f, 'voice_per_minute'), 1, 60]]);
  if (tries < 2) throw new ApiError('quota_exhausted', tries ? ALL : MINE, untilMidnight()); if (tries < 3) throw new ApiError('rate_limited', '', 60 - (now() % 60));
  if (who.platform !== 'web') await appCheck(e, f, r, who.platform);   // a mesma regra das perguntas; depois do teto, porque grava medida
  const pcm = pcmOf(await readBytes(r, MAX_BYTES), wav), seconds = Math.round(pcm.length / RATE / 2 * 10) / 10, end = who.trace?.hop('voice'), better = on(f, who, 'voz.1');
  const done = (text: string): Transcript => { end?.(); return { text, language: 'pt', seconds, ...(text ? {} : { notice: 'no_speech' as const }), latency_ms: Date.now() - t0 }; };
  if (silent(pcm, better ? FAINT : 50)) { note(e, ['voice.silent']); return done(''); }
  const cost = Math.max(1, Math.ceil(seconds / 60 * PER_MINUTE)), over = (why: string): never => { end?.(false); throw new ApiError('quota_exhausted', why, untilMidnight()); };
  const rest = await db.one<{ open_until: number }>(e, "SELECT open_until FROM breakers WHERE provider='whisper'"); if (rest && rest.open_until > now()) { note(e, ['voice.quota']); over(ALL); }
  const passed = await takeAll(e, [['voice:' + who.accountId, better && f['limits.voice_neurons_per_account'] === '240' ? ROOM : limitOf(f, 'voice_neurons_per_account'), cost], ['voice', limitOf(f, 'voice_neurons_per_day'), cost], ['neurons', Math.min(FREE_NEURONS, limitOf(f, 'neurons_per_day')), cost]]);
  if (passed < 3) { note(e, ['voice.quota']); over(passed ? ALL : MINE); }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const input = { audio: base64(wavOf(pcm)), task: 'transcribe', language: 'pt', vad_filter: true, condition_on_previous_text: false, ...(names.length ? { initial_prompt: `${HINT} ${names.join(', ')}.` } : {}) };
    const x = await Promise.race([e.AI.run(MODEL, input), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('tempo')), TIMEOUT); })]);
    const text = spoken(x, names); note(e, ['voice.ok', ...(text ? [] : ['voice.empty']), ...(who.platform === 'android' ? ['voice.android'] : []), 'voice.ms.' + latencyBucket(Date.now() - t0), 'role.voice'], { 'voice.neurons': cost, 'voice.tenths': Math.round(seconds * 10) }); return done(text);
  } catch (x) {
    // O erro do modelo pode repetir parte da entrada: daqui só sai a classe dele.
    note(e, ['voice.fail']); if (edgeError(x).shared) { await db.run(e, "INSERT INTO breakers(provider,failures,open_until,last_error) VALUES('whisper',1,?1,'HTTP 429') ON CONFLICT(provider) DO UPDATE SET open_until=?1,last_error='HTTP 429'", now() + untilMidnight()); over(ALL); }
    end?.(false); throw new ApiError('unavailable', 'A transcrição falhou agora. Tente de novo ou use o reconhecimento do aparelho.');
  } finally { clearTimeout(timer); }
}
const MINE = 'Você já usou a transcrição de hoje. Ela volta amanhã; o reconhecimento do aparelho continua funcionando.';
const ALL = 'A cota gratuita de transcrição de hoje acabou. Ela volta amanhã; o reconhecimento do aparelho continua funcionando.';
