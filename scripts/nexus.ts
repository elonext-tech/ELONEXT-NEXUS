/**
 * Operação da central pela linha de comando.
 *   node scripts/nexus.ts export <arquivo.ndjson>    salva todo o conhecimento, com soma de verificação
 *   node scripts/nexus.ts restore <arquivo.ndjson>   devolve à central; repetir não duplica
 *   node scripts/nexus.ts from-supabase <arquivo>    junta as páginas da cópia externa num arquivo
 *   node scripts/nexus.ts verify <arquivo.ndjson>    confere um arquivo sem rede
 * Ambiente: NEXUS_URL, ADMIN_TOKEN e ADMIN_TOTP_SECRET; para o Supabase, SUPABASE_URL e SUPABASE_SERVICE_KEY.
 */
import { createHash, createHmac } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const sha = (s: string) => createHash('sha256').update(s).digest('hex'), need = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`Falta ${k} no ambiente.`); return v; };
export function totp(secret: string, at = Date.now()): string {
  let bits = ''; for (const c of secret.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
  const t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(at / 30_000))); const h = createHmac('sha1', Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))).update(t).digest(), o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export class Admin {
  base: string; cookie = ''; secret = '';
  constructor(base: string) { this.base = new URL(base).origin; }
  async call(method: string, path: string, body?: unknown): Promise<Response> {
    const r = await fetch(this.base + path, { method, headers: { origin: this.base, 'content-type': 'application/json', cookie: this.cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (r.ok) return r; const x = (await r.json().catch(() => ({}))) as any;
    if (x.code === 'reauth_required' && this.secret) { await this.confirm(); return this.call(method, path, body); }
    throw new Error(`${path}: ${r.status} ${x.title ?? ''}`);
  }
  /** Cópias longas passam dos cinco minutos da confirmação. Cada código vale uma vez; se o atual já foi usado, a central aceita o seguinte. */
  async confirm(): Promise<void> {
    const code = (at: number) => this.call('POST', '/admin/v1/confirm', { totp: totp(this.secret, at) }); await code(Date.now()).catch(() => code(Date.now() + 30_000));
  }
  async login(token: string, secret: string): Promise<this> { this.secret = secret; this.cookie = (await this.call('POST', '/admin/v1/login', { token, totp: totp(secret) })).headers.get('set-cookie')!.split(';')[0]!; return this; }
  async json(method: string, path: string, body?: unknown): Promise<any> { return (await this.call(method, '/admin/v1/' + path, body)).json(); }
  async export(): Promise<string> {
    let all = '', after = '0';
    for (;;) { const r = await this.call('GET', '/admin/v1/export?after=' + after), page = await r.text(); if (sha(page) !== r.headers.get('x-sha256')) throw new Error('Página corrompida no caminho.'); all += page; const next = r.headers.get('x-next'); if (!next) return all; after = next; }
  }
  async restore(ndjson: string): Promise<{ restored: number; skipped: number }> {
    const lines = ndjson.split('\n').filter(Boolean), sum = { restored: 0, skipped: 0 };
    for (let i = 0; i < lines.length; ) { let page = ''; while (i < lines.length && page.length + lines[i]!.length < 500_000) page += lines[i++] + '\n'; if (!page) throw new Error('Linha grande demais.'); const r = await (await this.call('POST', '/admin/v1/restore', { ndjson: page, sha256: sha(page) })).json() as typeof sum; sum.restored += r.restored; sum.skipped += r.skipped; }
    return sum;
  }
}
export function verify(ndjson: string): number { const seen = new Set<string>(); for (const l of ndjson.split('\n').filter(Boolean)) { const x = JSON.parse(l); if (!/^[0-9a-f]{64}$/.test(x.hash) || !x.title || !x.body || !x.license) throw new Error('Item incompleto: ' + (x.title ?? '?')); seen.add(x.hash); } return seen.size; }
export async function fromSupabase(url: string, key: string, get: typeof fetch = fetch): Promise<string> {
  const pages: Array<{ first_after: number; ndjson: string; sha256: string }> = [];
  for (let at = 0; ; at += 20) { const r = await get(`${url}/rest/v1/nexus_backup?select=first_after,ndjson,sha256&order=first_after&limit=20&offset=${at}`, { headers: { apikey: key, authorization: 'Bearer ' + key } }); if (!r.ok) throw new Error('Supabase respondeu ' + r.status); const p = await r.json() as typeof pages; pages.push(...p); if (p.length < 20) break; }
  for (const p of pages) if (sha(p.ndjson) !== p.sha256) throw new Error(`A página ${p.first_after} está corrompida.`);
  return pages.map((p) => p.ndjson).join('');
}
if (import.meta.main ?? process.argv[1]?.endsWith('scripts/nexus.ts')) {
  const [cmd, file] = process.argv.slice(2), save = (s: string) => { writeFileSync(file!, s, { mode: 0o600 }); console.log(`${verify(s)} itens em ${file}\nsha256 ${sha(s)}`); };
  const admin = () => new Admin(need('NEXUS_URL')).login(need('ADMIN_TOKEN'), need('ADMIN_TOTP_SECRET'));
  try {
    if (!file) throw new Error('Uso: node scripts/nexus.ts export|restore|from-supabase|verify <arquivo>');
    if (cmd === 'export') save(await (await admin()).export()); else if (cmd === 'from-supabase') save(await fromSupabase(need('SUPABASE_URL'), need('SUPABASE_SERVICE_KEY')));
    else if (cmd === 'verify') console.log(`${verify(readFileSync(file, 'utf8'))} itens íntegros`); else if (cmd === 'restore') { const s = readFileSync(file, 'utf8'); verify(s); console.log(await (await admin()).restore(s)); } else throw new Error('Comando desconhecido: ' + cmd);
  } catch (x) { console.error((x as Error).message); process.exitCode = 1; }
}
