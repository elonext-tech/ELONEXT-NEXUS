import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
/** APK mínimo, só com o que a central lê. Não instala em aparelho nenhum. */
export interface Fake { pkg?: string; code?: number; name?: string; minSdk?: number; abis?: string[]; certs?: Buffer[]; debuggable?: boolean; padding?: number; scheme?: number }
export const CERT = Buffer.from('certificado-de-teste'), sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }, u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; }, lp = (b: Buffer) => Buffer.concat([u32(b.length), b]);

function manifest(f: Required<Fake>): Buffer {
  const strings = ['versionCode', 'versionName', 'minSdkVersion', 'debuggable', 'package', 'manifest', 'uses-sdk', 'application', f.pkg, f.name], ids = [0x0101021b, 0x0101021c, 0x0101020c, 0x0101000f];
  const raw = strings.map((s) => Buffer.concat([u16(s.length), Buffer.from(s, 'utf16le'), u16(0)])); let at = 0; const offsets = raw.map((b) => { const o = at; at += b.length; return u32(o); });
  let body = Buffer.concat(raw); if (body.length % 4) body = Buffer.concat([body, Buffer.alloc(4 - body.length % 4)]);
  const chunk = (type: number, head: Buffer, data: Buffer) => Buffer.concat([u16(type), u16(8 + head.length), u32(8 + head.length + data.length), head, data]);
  const pool = chunk(1, Buffer.concat([u32(strings.length), u32(0), u32(0), u32(28 + 4 * strings.length), u32(0)]), Buffer.concat([...offsets, body])), map = chunk(0x180, Buffer.alloc(0), Buffer.concat(ids.map(u32)));
  const attr = (name: number, type: number, value: number) => Buffer.concat([u32(0xffffffff), u32(name), u32(type === 3 ? value : 0xffffffff), u16(8), Buffer.from([0, type]), u32(value)]);
  const el = (name: number, attrs: Buffer[]) => chunk(0x102, Buffer.concat([u32(1), u32(0xffffffff)]), Buffer.concat([u32(0xffffffff), u32(name), u16(20), u16(20), u16(attrs.length), u16(0), u16(0), u16(0), ...attrs]));
  return chunk(3, Buffer.alloc(0), Buffer.concat([pool, map, el(5, [attr(0, 0x10, f.code), attr(1, 3, 9), attr(4, 3, 8)]), el(6, [attr(2, 0x10, f.minSdk)]), el(7, f.debuggable ? [attr(3, 0x12, 0xffffffff)] : [])]));
}
export function apk(o: Fake = {}): Buffer {
  const f: Required<Fake> = { pkg: 'tech.elonext.ai', code: 1700, name: '0.17.0', minSdk: 27, abis: ['arm64-v8a'], certs: [CERT], debuggable: false, padding: 0, scheme: 0x7109871a, ...o };
  const files: Array<[string, Buffer, boolean]> = [['AndroidManifest.xml', manifest(f), true], ...f.abis.map((a): [string, Buffer, boolean] => [`lib/${a}/libx.so`, Buffer.alloc(16 + f.padding, 7), false])];
  const locals: Buffer[] = [], central: Buffer[] = []; let at = 0;
  for (const [name, data, pack] of files) {
    const n = Buffer.from(name), z = pack ? deflateRawSync(data) : data, common = Buffer.concat([u16(20), u16(0), u16(pack ? 8 : 0), u32(0), u32(0), u32(z.length), u32(data.length), u16(n.length), u16(0)]);
    const local = Buffer.concat([u32(0x04034b50), common, n, z]); locals.push(local);
    central.push(Buffer.concat([u32(0x02014b50), u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(at), n])); at += local.length;
  }
  let block = Buffer.alloc(0);
  if (f.certs.length) {
    const signer = (c: Buffer) => lp(Buffer.concat([lp(Buffer.concat([lp(Buffer.alloc(0)), lp(lp(c)), lp(Buffer.alloc(0))])), lp(Buffer.alloc(0)), lp(Buffer.alloc(0))])), v = lp(Buffer.concat(f.certs.map(signer)));
    const size = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; }, pair = Buffer.concat([size(4 + v.length), u32(f.scheme), v]), total = size(pair.length + 24);
    block = Buffer.concat([total, pair, total, Buffer.from('APK Sig Block 42')]);
  }
  const cd = Buffer.concat(central), end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cd.length), u32(at + block.length), u16(0)]);
  return Buffer.concat([...locals, block, cd, end]);
}
