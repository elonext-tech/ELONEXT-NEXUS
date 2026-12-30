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
export function record(on: { start?(): void; wait?(): void; text(t: string, final: boolean): void; end(problem?: string): void }, write: (wav: Uint8Array, signal: AbortSignal) => Promise<string>): () => void {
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
        on.wait?.(); write(take.wav(), off.signal).then((t) => { if (over) return; if (!t) return finish('Não entendi. Fale de novo, mais perto do microfone.'); finish(); on.text(t, true); }, (x) => finish(x instanceof Error ? x.message : 'A voz não funcionou agora.'));
      };
      from.connect(tap); tap.connect(ctx.destination); on.start?.();
    } catch (x) { const n = (x as { name?: string } | null)?.name; finish(n === 'NotAllowedError' ? WHY['not-allowed'] : n === 'NotFoundError' ? WHY['audio-capture'] : 'Não consegui abrir o microfone.'); }
  })();
  return () => off.abort();
}
export function speak(text: string): void { if (!canSpeak()) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(plain(text).replace(/\[\d+\]/g, '')); u.lang = 'pt-BR'; const v = speechSynthesis.getVoices().find((x) => x.lang === 'pt-BR' && x.localService); if (v) u.voice = v; u.onstart = () => talk(true); u.onend = u.onerror = () => talk(false); u.onboundary = (e) => sound(0.5 + (e.charLength || 4) % 6 / 10); speechSynthesis.speak(u); }
export const silence = (): void => { if (canSpeak()) { speechSynthesis.cancel(); talk(false); } };
