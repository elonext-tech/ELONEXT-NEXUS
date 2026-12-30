import { readFileSync, readdirSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions, Request as MfRequest, Response as MfResponse } from 'miniflare';

const root = new URL('../', import.meta.url);
let bundle: Promise<string> | undefined;
const code = () => (bundle ??= build({ entryPoints: [new URL('src/worker.ts', root).pathname], bundle: true, format: 'esm', target: 'es2022', write: false }).then((r) => r.outputFiles[0]!.text));

/** Com `AI: 'on'`, o binding do Workers AI vira uma chamada a https://ai.test, que o teste responde. */
let withAi: Promise<string> | undefined;
const aiCode = () => (withAi ??= build({ stdin: { contents: `import w from './src/worker.ts'; const AI = { run: async (model, input) => { const r = await fetch('https://ai.test/run', { method: 'POST', body: JSON.stringify({ model, input }) }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; } }; const kept = new WeakMap(); const on = (e) => { let x = kept.get(e); if (!x) kept.set(e, x = { ...e, AI }); return x; }; export default { fetch: (r, e, c) => w.fetch(r, on(e), c) };`, resolveDir: new URL('.', root).pathname, loader: 'js' }, bundle: true, format: 'esm', target: 'es2022', write: false }).then((r) => r.outputFiles[0]!.text));

/** `FRENTE=1 npx vitest run apps/api` roda tudo pelo endereço público pages.dev: o mesmo repasse de functions/, na frente da mesma central. */
export const ORIGIN = process.env.FRENTE ? 'https://elonext-nexus.pages.dev' : 'https://nexus.test';
export function front(mf: Miniflare): Miniflare {
  const gate = new Miniflare(convertV4MiniflareOptions({
    modules: true, compatibilityDate: '2026-12-01', serviceBindings: { NEXUS: (r: any) => mf.dispatchFetch(r.url, new MfRequest(r, { redirect: 'manual' }) as any) },
    script: readFileSync(new URL('../../functions/v1/[[path]].js', root), 'utf8') + '\nexport default { fetch: (request, env) => onRequest({ request, env }) };',
  } as any));
  return new Proxy(mf, { get: (t, k) => (k === 'dispatchFetch' ? gate.dispatchFetch.bind(gate) : k === 'dispose' ? async () => { await gate.dispose(); await t.dispose(); } : typeof (t as any)[k] === 'function' ? (t as any)[k].bind(t) : (t as any)[k]) });
}
export const SECRETS = { INVITE_CODE: 'convite-de-teste', ADMIN_TOKEN: 'segredo-do-painel-com-32-caracteres!', ADMIN_TOTP_SECRET: 'JBSWY3DPEHPK3PXP', ADMIN_RECOVERY: 'on' };
type Net = (url: URL, body: any, headers: Headers) => { status?: number; json?: unknown; text?: string; sse?: unknown[]; headers?: Record<string, string>; delay?: number } | undefined;

export class Nexus {
  calls: string[] = [];
  bodies: any[] = [];
  net: Net = () => undefined;
  /** Só o ensaio com provedor de verdade (benchmarks/gemini.ts) usa: devolve a resposta real, aos poucos. */
  real?: (url: URL, body: string) => Promise<Response> | undefined;
  mf!: Miniflare;
  static async start({ AI, ...vars }: Record<string, string> = {}): Promise<Nexus> {
    const n = new Nexus();
    n.mf = new Miniflare(convertV4MiniflareOptions({
      modules: true, script: await (AI ? aiCode() : code()), compatibilityDate: '2026-12-01', d1Databases: ['DB'], kvNamespaces: ['HOT'],
      bindings: { ...SECRETS, FLAGS_TTL_MS: '0', ...vars },
      outboundService: async (req: any) => {
        const url = new URL(req.url); n.calls.push(url.hostname);
        const text = await req.text(); let body: any; try { body = JSON.parse(text); } catch { body = text; }
        n.bodies.push(body);
        const live = await n.real?.(url, text); if (live) return new MfResponse(live.body as any, { status: live.status, headers: { 'content-type': live.headers.get('content-type') ?? '', 'retry-after': live.headers.get('retry-after') ?? '' } });
        const r = n.net(url, body, req.headers);
        if (!r) return new MfResponse('sem simulação', { status: 599 });
        if (r.delay) await new Promise((ok) => setTimeout(ok, r.delay));
        if (r.sse) return new MfResponse(r.sse.map((x) => `data: ${typeof x === 'string' ? x : JSON.stringify(x)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
        if (r.text !== undefined) return new MfResponse(r.text, { headers: { 'content-type': 'application/xml' } });
        return new MfResponse(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json', ...r.headers } });
      },
    }));
    if (process.env.FRENTE) n.mf = front(n.mf);
    const db = await n.mf.getD1Database('DB');
    for (const f of readdirSync(new URL('migrations/', root)).sort()) for (const s of split(readFileSync(new URL('migrations/' + f, root), 'utf8'))) await db.prepare(s).run();
    return n;
  }
  sql = async (q: string, ...p: unknown[]): Promise<any[]> => (await (await this.mf.getD1Database('DB')).prepare(q).bind(...p).all()).results;
  async call(method: string, path: string, body?: unknown, o: { token?: string; headers?: Record<string, string> } = {}) {
    const r = await this.mf.dispatchFetch(ORIGIN + path, {
      method, redirect: 'manual', headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(o.token ? { authorization: 'Bearer ' + o.token } : {}), ...o.headers },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
    const text = await r.text(); let json: any; try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: r.status, json, text, headers: r.headers };
  }
  async device(extra: object = {}): Promise<{ token: string; account_id: string; device_id: string }> {
    const r = await this.call('POST', '/v1/devices/register', { platform: 'android', invite: SECRETS.INVITE_CODE, ...extra }, { headers: { 'cf-connecting-ip': `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
    if (r.status !== 200) throw new Error(r.text);
    return r.json;
  }
  ask = async (token: string, question: string, extra: object = {}, headers = {}) => (await this.call('POST', '/v1/ask', { question, ...extra }, { token, headers }));
  async admin(): Promise<Record<string, string>> {
    const r = await this.call('POST', '/admin/v1/login', { token: SECRETS.ADMIN_TOKEN, totp: totp(SECRETS.ADMIN_TOTP_SECRET) }, { headers: { origin: ORIGIN } });
    if (r.status !== 200) throw new Error(r.text);
    return { cookie: r.headers.get('set-cookie')!.split(';')[0]!, origin: ORIGIN };
  }
  stop = () => this.mf.dispose();
}
/** Separa as instruções respeitando BEGIN…END dos gatilhos. */
export const split = (sql: string): string[] => sql.replace(/^\s*--.*$/gm, '').split(/;\s*\n(?![^]*?^END;)|(?<=^END);\s*\n/m).reduce<string[]>((a, s) => {
  const last = a[a.length - 1]; if (last && /CREATE TRIGGER/.test(last) && !/END\s*$/.test(last)) a[a.length - 1] = last + ';\n' + s; else a.push(s); return a;
}, []).map((s) => s.trim().replace(/;$/, '')).filter(Boolean);

export function totp(secret: string, at = Date.now()): string {
  const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of secret) bits += a.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2))), t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac('sha1', key).update(t).digest(), o = h[19]! & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

export const wiki = (title: string, extract: string, lang = 'pt') => ({ json: { query: { pages: [{ pageid: 1, index: 1, title, extract, touched: '2026-10-02T10:00:00Z', fullurl: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}` }] } } });
export const empty = { json: { query: { pages: [] }, search: [] } };
export const chat = (text: string) => ({ json: { choices: [{ message: { content: text } }], usage: { prompt_tokens: 50, completion_tokens: 20 } } });
