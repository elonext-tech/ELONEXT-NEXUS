const K = new Uint32Array(64), H = new Uint32Array(8);
for (let n = 2, i = 0; i < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (!p) continue; if (i < 8) H[i] = (Math.sqrt(n) % 1) * 2 ** 32; K[i++] = (Math.cbrt(n) % 1) * 2 ** 32; }
/** SHA-256 em fluxo: a do navegador exige o arquivo inteiro na memória, e o APK completo tem centenas de MB. */
export class Sha256 {
  private h = H.slice(); private w = new Uint32Array(64); private rest = new Uint8Array(64); private held = 0; private total = 0;
  update(b: Uint8Array): this {
    this.total += b.length; let i = 0;
    if (this.held) { i = Math.min(64 - this.held, b.length); this.rest.set(b.subarray(0, i), this.held); this.held += i; if (this.held < 64) return this; this.block(this.rest, 0); this.held = 0; }
    for (; i + 64 <= b.length; i += 64) this.block(b, i);
    this.rest.set(b.subarray(i)); this.held = b.length - i; return this;
  }
  hex(): string {
    const n = this.total, end = new Uint8Array((this.held < 56 ? 64 : 128) - this.held), v = new DataView(end.buffer); end[0] = 0x80; v.setUint32(end.length - 8, Math.floor(n / 2 ** 29)); v.setUint32(end.length - 4, (n * 8) >>> 0); this.update(end);
    return [...this.h].map((x) => x.toString(16).padStart(8, '0')).join('');
  }
  private block(b: Uint8Array, p: number): void {
    const w = this.w, h = this.h; for (let i = 0; i < 16; i++, p += 4) w[i] = b[p]! << 24 | b[p + 1]! << 16 | b[p + 2]! << 8 | b[p + 3]!;
    for (let i = 16; i < 64; i++) { const x = w[i - 15]!, y = w[i - 2]!; w[i] = w[i - 16]! + w[i - 7]! + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0; }
    let a = h[0]! | 0, c = h[1]! | 0, d = h[2]! | 0, e = h[3]! | 0, f = h[4]! | 0, g = h[5]! | 0, j = h[6]! | 0, k = h[7]! | 0;
    for (let i = 0; i < 64; i++) {
      const s = k + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + (f & g ^ ~f & j) + K[i]! + w[i]! | 0, t = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & c ^ a & d ^ c & d) | 0;
      k = j; j = g; g = f; f = e + s | 0; e = d; d = c; c = a; a = s + t | 0;
    }
    h[0]! += a; h[1]! += c; h[2]! += d; h[3]! += e; h[4]! += f; h[5]! += g; h[6]! += j; h[7]! += k;
  }
}
