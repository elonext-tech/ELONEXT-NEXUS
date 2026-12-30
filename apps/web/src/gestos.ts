import type { Answer, Command } from '@nexus/sdk-js';
import type { Gesture } from '@nexus/design/ghost';
import { fold } from '@nexus/core';
/** O canal leva o gesto à cápsula do computador, que é outra janela da mesma página. */
const here = new Set<(g: Gesture) => void>(), away = '__TAURI__' in globalThis && 'BroadcastChannel' in globalThis ? new BroadcastChannel('nexus-gesto') : null;
away?.addEventListener('message', (e: MessageEvent) => here.forEach((f) => f(e.data as Gesture)));
export const onGesture = (f: (g: Gesture) => void): (() => void) => { here.add(f); return () => { here.delete(f); }; };
export const gesture = (g: Gesture | null): void => { if (!g) return; here.forEach((f) => f(g)); away?.postMessage(g); };
/** Pelo que a pessoa disse. Só o tom da conversa: nenhum destes autoriza nem executa nada. */
export function tone(q: string): Gesture | null {
  const n = fold(q).toLowerCase().replace(/[.!?,]+/g, ' ').trim();
  if (/^(?:tchau|ate (?:logo|mais|amanha|ja|depois)|boa noite|falou|fui)\b.{0,20}$/.test(n)) return 'bye'; if (/\b(?:k{3,}|(?:ha){2,}h?|(?:rs){2,}|hehe+)\b/.test(n)) return 'laugh';
  if (/^(?:muito )?(?:obrigad[oa]|valeu|brigad[oa]|parabens)\b.{0,30}$|\bvoce e (?:demais|incrivel|lind[oa]|o melhor|a melhor|muito bo[am]|fofo)\b/.test(n)) return 'shy'; return /^(?:uau|nossa|caramba|eita|serio|nao acredito)\b.{0,20}$/.test(n) ? 'surprise' : null;
}
/** Pelo que a central respondeu. Descoberta é só para o que veio com fonte conferida. */
export function reply(a: Pick<Answer, 'notice' | 'verified' | 'citations' | 'text' | 'kind'>): Gesture | null {
  if (a.notice === 'clarify') return 'curious'; if (a.kind !== 'answer') return null; if (a.verified && a.citations.length) return 'found'; const n = fold(a.text).toLowerCase().trim(); return /^sim\b/.test(n) ? 'yes' : /^nao\b/.test(n) ? 'no' : null;
}
/** Pelo que acabou de ser feito neste aparelho. */
export const deed = (c: Pick<Command, 'name' | 'args'>): Gesture | null => (c.name === 'create_note' || c.name === 'create_event' ? 'remember' : c.name === 'media' && c.args.action !== 'pause' ? 'music' : null);
