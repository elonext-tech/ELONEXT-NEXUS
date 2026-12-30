import { inspectPcm16, voiceHint } from '@nexus/core/essentials/voice/index';
import { plain } from '@nexus/core';
import { RATE, Take } from './take.ts';
/** Voz do navegador, quando existe. Alguns navegadores enviam o áudio ao fabricante: a tela avisa antes do primeiro uso. */
type Rec = { lang: string; interimResults: boolean; start(): void; abort(): void; onresult: ((e: any) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; onaudiostart: (() => void) | null };
const make = (): Rec | null => { const C = (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition; return C ? new C() : null; };
export const canListen = (): boolean => !!((globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition);
export const canSpeak = (): boolean => 'speechSynthesis' in globalThis;
type Heard = (level: number) => void;
const ears = new Set<Heard>(); let talkers: ((on: boolean) => void)[] = [];
/**
 * O navegador não entrega o volume, e abrir outro microfone só para desenhar seria errado. O sinal que existe é cada palavra
 * reconhecida ou falada: as barras sobem com ela e descem no silêncio.
 */
export const onSound = (f: Heard): (() => void) => { ears.add(f); return () => { ears.delete(f); }; };
export const onTalk = (f: (on: boolean) => void): (() => void) => { talkers.push(f); return () => { talkers = talkers.filter((x) => x !== f); }; };
const sound = (v: number): void => ears.forEach((f) => f(v)), talk = (on: boolean): void => talkers.forEach((f) => f(on));
const WHY: Record<string, string> = { 'not-allowed': 'O microfone não foi autorizado.', 'service-not-allowed': 'O microfone não foi autorizado.', 'no-speech': 'Não ouvi nada.', network: 'O reconhecimento de voz precisa de internet.', 'audio-capture': 'Não encontrei um microfone.' };
/** Devolve como parar. Só escuta depois de um toque, uma frase por vez. */
export function listen(on: { /** O microfone abriu de verdade. */ start?(): void; text(t: string, final: boolean): void; end(problem?: string): void }): () => void {
  const r = make(); if (!r) { on.end('Este navegador não tem reconhecimento de voz.'); return () => {}; }
  let problem: string | undefined; r.lang = 'pt-BR'; r.interimResults = true;
  r.onresult = (e) => { const last = e.results[e.results.length - 1]; sound(0.55 + last[0].transcript.length % 5 / 10); on.text(last[0].transcript, last.isFinal); }; r.onerror = (e) => { if (e.error !== 'aborted') problem = WHY[e.error] ?? 'A voz não funcionou agora.'; }; r.onend = () => on.end(problem); r.onaudiostart = () => on.start?.(); r.start(); return () => r.abort();
}
/**
 * No Windows o motor da janela não reconhece fala: grava uma frase e a central escreve. O microfone só abre depois da escolha e do toque, e fecha antes do envio.
 * `write` manda o som e devolve o texto.
 */
type On = { start?(): void; wait?(): void; text(t: string, final: boolean): void; end(problem?: string): void };
type Write = (wav: Uint8Array, signal: AbortSignal) => Promise<string>;
function capture(on: On, write: Write): () => void {
  const off = new AbortController(); let stream: MediaStream | undefined, ctx: AudioContext | undefined, over = false, clock: ReturnType<typeof setTimeout> | undefined;
  const free = () => { clearTimeout(clock); stream?.getTracks().forEach((t) => t.stop()); stream = undefined; void ctx?.close().catch(() => {}); ctx = undefined; }, hidden = () => { if (document.hidden) off.abort(); };
  const finish = (problem?: string) => { if (over) return; over = true; document.removeEventListener('visibilitychange', hidden); free(); on.end(problem); };
  // Parou, saiu da conversa ou escondeu a janela: o microfone fecha e o que foi gravado é descartado.
  off.signal.addEventListener('abort', () => finish()); document.addEventListener('visibilitychange', hidden);
  void (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); if (over) return free();
      // Um segundo além da frase mais longa: se o som não chegar a ser processado, o microfone não fica aberto.
      clock = setTimeout(() => finish('Não consegui ouvir. Toque em Falar de novo.'), 16_000);
      ctx = new AudioContext({ sampleRate: RATE }); await ctx.resume(); if (over) return free();
      const from = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(2048, 1, 1), take = new Take();
      // Microfone arrancado, ou desligado pela cápsula, no meio da frase.
      stream.getAudioTracks()[0]?.addEventListener('ended', () => { if (stream) finish('O microfone foi desligado.'); });
      tap.onaudioprocess = (e) => {
        if (over || !stream) return; if (stream.getAudioTracks().every((t) => t.readyState === 'ended')) return finish('O microfone foi desligado.');
        const { said, level } = take.push(e.inputBuffer.getChannelData(0)); sound(level); if (said === 'more') return; free(); if (said === 'nothing') return finish('Não ouvi nada.');
        on.wait?.(); const wav = take.wav(); write(wav, off.signal).then((t) => { if (over) return; if (!t) return finish(voiceHint(inspectPcm16(wav.subarray(44))) ?? 'Não entendi. Fale de novo, mais perto do microfone.'); finish(); on.text(t, true); }, (x) => finish(x instanceof Error ? x.message : 'A voz não funcionou agora.'));
      };
      from.connect(tap); tap.connect(ctx.destination); on.start?.();
    } catch (x) { const n = (x as { name?: string } | null)?.name; finish(n === 'NotAllowedError' ? WHY['not-allowed'] : n === 'NotFoundError' ? WHY['audio-capture'] : 'Não consegui abrir o microfone.'); }
  })();
  return () => off.abort();
}
/** Voz do próprio Windows, quando o programa tem. O número diz qual pedido parar, mesmo que ele ainda não tenha começado. */
type Core = { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>; Channel?: new () => { onmessage: (m: unknown) => void } };
const native = (): Core | undefined => { const c = (globalThis as any).__TAURI__?.core as Core | undefined; return c?.Channel ? c : undefined; };
let last = 0; const ticket = (): number => last = Math.max(Date.now(), last + 1);
const ways = (c: Core): Promise<{ hear?: boolean; say?: boolean } | null> => c.invoke<{ hear?: boolean; say?: boolean } | null>('voice_ways').catch(() => null);
/**
 * Ouve uma frase. O reconhecimento do Windows só entra se a pessoa o ligou no menu perto do relógio, porque manda o áudio à Microsoft;
 * sem isso, ou se ele não abrir, a frase é gravada e quem escreve é a central.
 */
export function record(on: On, write: Write): () => void {
  const c = native(); if (!c) return capture(on, write);
  const id = ticket(); let over = false, web: (() => void) | undefined;
  const finish = (problem?: string) => { if (over) return; over = true; document.removeEventListener('visibilitychange', hidden); on.end(problem); };
  const off = () => { if (web) return web(); if (over) return; void c.invoke('voice_stop', { id }).catch(() => {}); finish(); }, hidden = () => { if (document.hidden) off(); };
  const other = () => { if (over) return; document.removeEventListener('visibilitychange', hidden); web = capture(on, write); };
  document.addEventListener('visibilitychange', hidden);
  void (async () => {
    if (!(await ways(c))?.hear) return other(); if (over) return;
    const signs = new c.Channel!(); signs.onmessage = (m) => { if (!over && m === 'open') { on.start?.(); sound(0.5); } };
    const h = await c.invoke<{ text: string | null; problem: string | null; other: boolean }>('voice_hear', { id, on: signs }).catch(() => ({ text: null, problem: 'A voz não funcionou agora.', other: false }));
    if (over) return; if (h.other) return other(); finish(h.problem ?? undefined); if (h.text) on.text(h.text, true);
  })();
  return off;
}
const local = (): SpeechSynthesisVoice | undefined => canSpeak() ? speechSynthesis.getVoices().find((x) => x.lang === 'pt-BR' && x.localService) : undefined;
let saying = 0;
/** A voz em português que a janela já tem mexe a boca do robô com cada palavra: ela vem primeiro. Sem ela, a do Windows; por fim, a que houver. */
export function speak(text: string, /** Terminou sozinha: não vale para quem foi interrompida. */ done?: () => void): void {
  silence(); const c = native(); if (!c || local()) return utter(text, done);
  const id = saying = ticket(), signs = new c.Channel!(); signs.onmessage = (m) => { if (saying === id && m === 'open') { talk(true); sound(0.6); } };
  void c.invoke<boolean>('voice_say', { id, text: plain(text).replace(/\[\d+\]/g, ''), on: signs }).catch(() => false).then((ok) => { if (saying !== id) return; saying = 0; talk(false); if (ok !== true) utter(text, done); else done?.(); });
}
let uttered = 0;
function utter(text: string, done?: () => void): void { if (!canSpeak()) return; speechSynthesis.cancel(); const mine = ++uttered, u = new SpeechSynthesisUtterance(plain(text).replace(/\[\d+\]/g, '')); u.lang = 'pt-BR'; const v = local(); if (v) u.voice = v; u.onstart = () => talk(true); u.onend = () => { if (mine !== uttered) return; talk(false); done?.(); }; u.onerror = () => { if (mine === uttered) talk(false); }; u.onboundary = (e) => sound(0.5 + (e.charLength || 4) % 6 / 10); speechSynthesis.speak(u); }
export const silence = (): void => { if (saying) { const id = saying; saying = 0; void native()?.invoke('voice_hush', { id }).catch(() => {}); talk(false); } if (canSpeak()) { uttered++; speechSynthesis.cancel(); talk(false); } };
