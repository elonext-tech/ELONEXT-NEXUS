/** Lê de um APK só o necessário para decidir se ele pode ser publicado, sem confiar no nome do arquivo nem no que alguém digitou. */
export interface ApkInfo { package: string; version_code: number; version_name: string; min_sdk: number; abis: string[]; debuggable: boolean; /** SHA-256 do certificado de cada assinante; vazio quando não há assinatura v2 ou v3. */ certs: string[] }
type Read = (at: number, length: number) => Promise<Uint8Array<ArrayBuffer>>;
const bad = (why: string): Error => new Error('APK inválido: ' + why + '.'), MB = 1 << 20;
const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Isto identifica quem assinou. Conferir a assinatura contra o conteúdo é do Android na instalação e do apksigner antes de publicar. */
export async function readApk(read: Read, size: number): Promise<ApkInfo> {
  try { return await parse(read, size); } catch (x) { throw x instanceof Error && x.message.startsWith('APK') ? x : bad('estrutura quebrada'); }
}
async function parse(read: Read, size: number): Promise<ApkInfo> {
  const get = async (at: number, n: number, max: number): Promise<Uint8Array<ArrayBuffer>> => { if (at < 0 || n < 0 || n > max || at + n > size) throw bad('medidas impossíveis'); const b = await read(at, n); if (b.length !== n) throw bad('arquivo cortado'); return b; };
  if (size < 22) throw bad('não é um aplicativo');
  const n = Math.min(size, 22 + 65_535), tail = await get(size - n, n, n), t = view(tail); let e = n - 22;
  while (e >= 0 && !(t.getUint32(e, true) === 0x06054b50 && t.getUint16(e + 20, true) === n - e - 22)) e--;
  if (e < 0) throw bad('não é um aplicativo');
  const cdSize = t.getUint32(e + 12, true), cdAt = t.getUint32(e + 16, true), cd = await get(cdAt, cdSize, 8 * MB), c = view(cd), text = new TextDecoder(), abis = new Set<string>(); let entry: { at: number; packed: number; method: number } | undefined;
  for (let p = 0; p + 46 <= cd.length && c.getUint32(p, true) === 0x02014b50;) {
    const name = c.getUint16(p + 28, true), file = text.decode(cd.subarray(p + 46, p + 46 + name)), lib = /^lib\/([\w-]{1,20})\/[^/]+\.so$/.exec(file); if (lib) abis.add(lib[1]!);
    if (file === 'AndroidManifest.xml') { if (entry) throw bad('dois manifestos'); entry = { at: c.getUint32(p + 42, true), packed: c.getUint32(p + 20, true), method: c.getUint16(p + 10, true) }; }
    p += 46 + name + c.getUint16(p + 30, true) + c.getUint16(p + 32, true);
  }
  if (!entry) throw bad('sem manifesto');
  const l = view(await get(entry.at, 30, 30)); if (l.getUint32(0, true) !== 0x04034b50) throw bad('manifesto fora do lugar');
  const raw = await get(entry.at + 30 + l.getUint16(26, true) + l.getUint16(28, true), entry.packed, 2 * MB), m = manifest(entry.method === 8 ? await inflate(raw, 4 * MB) : raw);
  if (!/^[A-Za-z]\w*(?:\.[A-Za-z]\w*)+$/.test(m.package) || !m.version_code) throw bad('sem pacote ou versão');
  return { ...m, abis: [...abis].sort(), certs: await signers(get, cdAt) };
}
async function inflate(b: Uint8Array<ArrayBuffer>, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; if ((n += value.length) > max) { await r.cancel(); throw bad('manifesto grande demais'); } parts.push(value); }
  const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all;
}

/** Bloco de assinatura, logo antes do índice do ZIP. A v3 vale mais que a v2, como no Android. */
async function signers(get: (at: number, n: number, max: number) => Promise<Uint8Array<ArrayBuffer>>, cdAt: number): Promise<string[]> {
  if (cdAt < 32) return []; const foot = await get(cdAt - 24, 24, 24); if (new TextDecoder().decode(foot.subarray(8)) !== 'APK Sig Block 42') return [];
  const size = Number(view(foot).getBigUint64(0, true)), block = await get(cdAt - size, size - 24, 4 * MB), v = view(block), found = new Map<number, Uint8Array<ArrayBuffer>>();
  for (let p = 0; p + 12 <= block.length;) { const len = Number(v.getBigUint64(p, true)); if (len < 4 || p + 8 + len > block.length) throw bad('assinatura quebrada'); found.set(v.getUint32(p + 8, true), block.subarray(p + 12, p + 8 + len)); p += 8 + len; }
  const out: string[] = [];
  for (const id of [0x1b93ad61, 0xf05368c0, 0x7109871a]) {
    const s = found.get(id); if (!s) continue;
    for (const signer of list(part(s, 0))) { const signed = part(signer, 0), digests = part(signed, 0), certs = list(part(signed, 4 + digests.length)); if (!certs[0]) throw bad('assinante sem certificado'); out.push(hex(await crypto.subtle.digest('SHA-256', certs[0]))); }
    if (!out.length) throw bad('assinatura vazia');
    return id === 0x7109871a ? out : [...new Set(out)];   // na v3, o mesmo certificado pode aparecer para faixas de Android diferentes
  }
  return [];
}
/** Pedaço precedido pelo próprio tamanho. */
function part(b: Uint8Array<ArrayBuffer>, at: number): Uint8Array<ArrayBuffer> { if (at + 4 > b.length) throw bad('assinatura quebrada'); const n = view(b).getUint32(at, true); if (at + 4 + n > b.length) throw bad('assinatura quebrada'); return b.subarray(at + 4, at + 4 + n); }
function list(b: Uint8Array<ArrayBuffer>): Array<Uint8Array<ArrayBuffer>> { const out: Array<Uint8Array<ArrayBuffer>> = []; for (let p = 0; p < b.length;) { const x = part(b, p); out.push(x); p += 4 + x.length; if (out.length > 32) throw bad('assinantes demais'); } return out; }

/** XML binário do Android. Os atributos são reconhecidos pelo número oficial, porque o nome pode ser trocado por quem encolhe o aplicativo. */
function manifest(b: Uint8Array): Omit<ApkInfo, 'abis' | 'certs'> {
  const v = view(b), out = { package: '', version_code: 0, version_name: '', min_sdk: 1, debuggable: false }; if (v.getUint16(0, true) !== 3) throw bad('manifesto ilegível');
  let str = (_: number): string => '', ids: number[] = [];
  for (let p = v.getUint16(2, true); p + 8 <= b.length;) {
    const type = v.getUint16(p, true), head = v.getUint16(p + 2, true), size = v.getUint32(p + 4, true); if (size < 8 || p + size > b.length) throw bad('manifesto ilegível');
    if (type === 1) str = strings(b, p); else if (type === 0x180) ids = Array.from({ length: Math.min(4096, (size - head) >> 2) }, (_, i) => v.getUint32(p + head + 4 * i, true));
    else if (type === 0x102) {
      const x = p + head, tag = str(v.getUint32(x + 4, true)), start = x + v.getUint16(x + 8, true), step = v.getUint16(x + 10, true), n = v.getUint16(x + 12, true); if (step < 20 && n) throw bad('manifesto ilegível');
      for (let i = 0; i < n; i++) {
        const a = start + i * step, name = v.getUint32(a + 4, true), id = ids[name], kind = v.getUint8(a + 15), value = v.getUint32(a + 16, true);
        if (tag === 'manifest') { if (id === 0x0101021b) out.version_code = value; else if (id === 0x0101021c) out.version_name = kind === 3 ? str(value).slice(0, 40) : ''; else if (!id && str(name) === 'package') out.package = str(value); }
        else if (tag === 'uses-sdk' && id === 0x0101020c && kind === 0x10) out.min_sdk = value; else if (tag === 'application' && id === 0x0101000f) out.debuggable = value !== 0;
      }
    }
    p += size;
  }
  return out;
}
function strings(b: Uint8Array, p: number): (i: number) => string {
  const v = view(b), count = v.getUint32(p + 8, true), utf8 = !!(v.getUint32(p + 16, true) & 0x100), base = p + v.getUint32(p + 20, true), table = p + v.getUint16(p + 2, true);
  return (i) => {
    if (i >= count) return ''; let at = base + v.getUint32(table + 4 * i, true);
    if (utf8) { at += v.getUint8(at) & 0x80 ? 2 : 1; let n = v.getUint8(at++); if (n & 0x80) n = (n & 0x7f) << 8 | v.getUint8(at++); return new TextDecoder().decode(b.subarray(at, at + n)); }
    let n = v.getUint16(at, true); at += 2; if (n & 0x8000) { n = (n & 0x7fff) << 16 | v.getUint16(at, true); at += 2; } return new TextDecoder('utf-16le').decode(b.subarray(at, at + 2 * n));
  };
}
