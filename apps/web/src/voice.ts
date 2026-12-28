import { plain } from '@nexus/core';
/** Voz do navegador, quando existe. Alguns navegadores enviam o áudio ao fabricante: a tela avisa antes do primeiro uso. */
type Rec = { lang: string; interimResults: boolean; start(): void; abort(): void; onresult: ((e: any) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
const make = (): Rec | null => { const C = (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition; return C ? new C() : null; };
export const canListen = (): boolean => !!((globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition);
export const canSpeak = (): boolean => 'speechSynthesis' in globalThis;
const WHY: Record<string, string> = { 'not-allowed': 'O microfone não foi autorizado.', 'service-not-allowed': 'O microfone não foi autorizado.', 'no-speech': 'Não ouvi nada.', network: 'O reconhecimento de voz precisa de internet.', 'audio-capture': 'Não encontrei um microfone.' };
/** Devolve como parar. Só escuta depois de um toque, uma frase por vez. */
export function listen(on: { text(t: string, final: boolean): void; end(problem?: string): void }): () => void {
  const r = make(); if (!r) { on.end('Este navegador não tem reconhecimento de voz.'); return () => {}; }
  let problem: string | undefined; r.lang = 'pt-BR'; r.interimResults = true;
  r.onresult = (e) => { const last = e.results[e.results.length - 1]; on.text(last[0].transcript, last.isFinal); }; r.onerror = (e) => { if (e.error !== 'aborted') problem = WHY[e.error] ?? 'A voz não funcionou agora.'; }; r.onend = () => on.end(problem); r.start(); return () => r.abort();
}
export function speak(text: string): void { if (!canSpeak()) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(plain(text).replace(/\[\d+\]/g, '')); u.lang = 'pt-BR'; const v = speechSynthesis.getVoices().find((x) => x.lang === 'pt-BR' && x.localService); if (v) u.voice = v; speechSynthesis.speak(u); }
export const silence = (): void => { if (canSpeak()) speechSynthesis.cancel(); };
