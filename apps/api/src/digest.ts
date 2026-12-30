/**
 * SHA-256 que para e continua: o Worker gratuito tem 10 ms de processador por pedido, e somar um pacote inteiro de uma vez não cabe.
 * O estado entre um pedido e outro são só os oito números da soma; cada trecho, menos o último, tem tamanho múltiplo de 64.
 */
const K = new Int32Array(64), START = new Int32Array(8);
for (let n = 2, i = 0; i < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (!prime) continue; if (i < 8) START[i] = (Math.sqrt(n) % 1) * 2 ** 32; K[i++] = (Math.cbrt(n) % 1) * 2 ** 32; }
const W = new Int32Array(64);
function blocks(s: Int32Array, v: DataView, count: number): void {
  for (let at = 0; count--; at += 64) {
    for (let i = 0; i < 16; i++) W[i] = v.getInt32(at + i * 4);
    for (let i = 16; i < 64; i++) { const x = W[i - 15]!, y = W[i - 2]!; W[i] = W[i - 16]! + W[i - 7]! + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10); }
    let a = s[0]!, b = s[1]!, c = s[2]!, d = s[3]!, e = s[4]!, f = s[5]!, g = s[6]!, h = s[7]!;
    for (let i = 0; i < 64; i++) {
      const t = h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i]! + W[i]! | 0, u = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
      h = g; g = f; f = e; e = d + t | 0; d = c; c = b; b = a; a = t + u | 0;
    }
    s[0]! += a; s[1]! += b; s[2]! += c; s[3]! += d; s[4]! += e; s[5]! += f; s[6]! += g; s[7]! += h;
  }
}
/** {@code state}: o que a etapa anterior devolveu, ou nada no começo. {@code total}: o tamanho do arquivo inteiro, só na última etapa; então sai a soma final em hexadecimal. */
export function digestStep(state: number[] | null, b: Uint8Array, total?: number): number[] | string {
  const s = Int32Array.from(state ?? START), whole = b.length >> 6; if (total === undefined && b.length & 63) throw new Error('trecho fora de medida');
  blocks(s, new DataView(b.buffer, b.byteOffset, b.byteLength), whole); if (total === undefined) return [...s];
  const rest = b.subarray(whole << 6), end = new Uint8Array(rest.length < 56 ? 64 : 128), v = new DataView(end.buffer); end.set(rest); end[rest.length] = 0x80; v.setUint32(end.length - 8, Math.floor(total / 2 ** 29)); v.setUint32(end.length - 4, total * 8 >>> 0); blocks(s, v, end.length >> 6);
  return [...s].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
