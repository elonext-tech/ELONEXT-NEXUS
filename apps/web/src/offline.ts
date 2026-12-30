import { refineAppIntent, type Origin } from '@nexus/core/essentials/commands/index';
import { calculate, detectIntent, detectLanguage, formatNumber, normalize, smallTalk } from '@nexus/core';
import type { Answer } from '@nexus/sdk-js';
import type { Kv } from './kv.ts';
/** O que responde sem rede: conta, conversa curta, comando e respostas já conferidas. O resto não é adivinhado: devolve null. */
interface Kept { at: number; answer: Answer }
const DAYS_30 = 30 * 86_400_000;
export class Offline {
  private m = new Map<string, Kept>(); private kv: Kv; private max: number; private now: () => number; size = 0;
  private constructor(kv: Kv, o: { maxChars?: number; now?: () => number }) { this.kv = kv; this.max = o.maxChars ?? 20_000_000; this.now = o.now ?? Date.now; }
  static async open(kv: Kv, o: { maxChars?: number; now?: () => number } = {}): Promise<Offline> { const s = new Offline(kv, o); for (const [k, v] of (await kv.all()).sort((a, b) => (a[1] as Kept).at - (b[1] as Kept).at)) { s.m.set(k, v as Kept); s.size += JSON.stringify(v).length; } return s; }
  /** Só resposta conferida contra fontes entra; nada pessoal. */
  async remember(question: string, answer: Answer): Promise<void> {
    if (!answer.verified || answer.kind !== 'answer') return;
    const k = normalize(question), v: Kept = { at: this.now(), answer }, gone: string[] = [], size = JSON.stringify(v).length; if (size > this.max / 2) return;
    const old = this.m.get(k); if (old) { this.size -= JSON.stringify(old).length; this.m.delete(k); }
    this.m.set(k, v); this.size += size;
    for (const [x, y] of this.m) { if (this.size <= this.max) break; this.m.delete(x); this.size -= JSON.stringify(y).length; gone.push(x); }
    await this.kv.set([[k, v]], gone);
  }
  answer(question: string, talking = false, origin?: Origin): Answer | null {
    const i = refineAppIntent(detectIntent(question, talking), origin), lang = detectLanguage(question), make = (o: Partial<Answer>): Answer => ({ id: 'local', kind: 'answer', text: '', language: lang, route: 'local', confidence: 1, verified: false, direct: true, citations: [], learned: false, latency_ms: 0, ...o });
    if (i.command) return make({ kind: 'command', command: i.command });
    if (i.type === 'math') { const v = i.value ?? calculate(question); if (v !== null) return make({ text: formatNumber(v, lang) }); }
    if (i.type === 'logic') return make({ text: i.text! });
    if (i.type === 'chat') { const t = smallTalk(question); if (t) return make({ text: t }); }
    if (i.ask) return make({ text: i.ask, confidence: 0, direct: false });
    const k = this.m.get(normalize(question)); return k && this.now() - k.at < DAYS_30 ? { ...k.answer, notice: 'Guardada neste aparelho.' } : null;
  }
  /** A pessoa disse que está errada: não volta daqui. */
  async forget(question: string): Promise<void> { const k = normalize(question), old = this.m.get(k); if (!old) return; this.m.delete(k); this.size -= JSON.stringify(old).length; await this.kv.set([], [k]); }
  async clear(): Promise<void> { this.m.clear(); this.size = 0; await this.kv.clear(); }
}
