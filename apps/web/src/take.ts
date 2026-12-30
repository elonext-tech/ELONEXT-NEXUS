/** Uma fala gravada no computador: decide quando acabou e monta o WAV que a central aceita. Sem microfone aqui, só contas. */
export const RATE = 16_000;
const MAX = 15 * RATE - 2048, QUIET = 0.9 * RATE, NOTHING = 6 * RATE, FLOOR = 0.008;
export type Said = 'more' | 'done' | 'nothing';
export class Take {
  private parts: Float32Array[] = []; private n = 0; private last = 0; private noise = FLOOR; heard = false;
  /** `level`: o volume de verdade deste pedaço, de 0 a 1. */
  push(x: Float32Array): { said: Said; level: number } {
    let sum = 0; for (const v of x) sum += v * v; const loud = Math.sqrt(sum / (x.length || 1));
    this.parts.push(x.slice()); this.n += x.length;
    // O ruído da sala sobe devagar e desce na hora; fala fica bem acima dele.
    const voice = loud > Math.max(FLOOR, this.noise * 3); if (!voice) this.noise = Math.max(FLOOR / 2, Math.min(loud, this.noise * 1.05 + 1e-5));
    if (voice) { this.heard = true; this.last = this.n; }
    const said: Said = this.n >= MAX ? this.heard ? 'done' : 'nothing' : this.heard ? this.n - this.last >= QUIET ? 'done' : 'more' : this.n >= NOTHING ? 'nothing' : 'more';
    return { said, level: Math.min(1, loud * 6) };
  }
  wav(): Uint8Array {
    const out = new Uint8Array(44 + this.n * 2), v = new DataView(out.buffer), tag = (at: number, s: string) => { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i); };
    tag(0, 'RIFF'); v.setUint32(4, 36 + this.n * 2, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, this.n * 2, true);
    let at = 44; for (const p of this.parts) for (const s of p) { v.setInt16(at, Math.round(Math.max(-1, Math.min(1, s)) * 32767), true); at += 2; } return out;
  }
}
