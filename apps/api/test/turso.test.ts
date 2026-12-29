import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Nexus, empty, wiki } from './harness.ts';
/** Protocolo HTTP do Turso (v2/pipeline) sobre SQLite de verdade: o SQL roda, só a rede é simulada. */
class Hrana {
  db = new DatabaseSync(':memory:'); auth: string[] = []; down = false;
  constructor() { for (const f of ['0001_init', '0002_checks', '0003_homologation', '0004_security', '0005_review', '0008_live']) this.db.exec(readFileSync(new URL(`../migrations/${f}.sql`, import.meta.url), 'utf8')); }
  private run(stmt: any) {
    const p = this.db.prepare(stmt.sql), args = (stmt.args ?? []).map((a: any) => a.type === 'null' ? null : a.type === 'integer' ? BigInt(a.value) : a.value), before = Number(this.db.prepare('SELECT total_changes() n').get()!.n);
    const cols = p.columns(), rows = p.all(...args) as any[], changes = Number(this.db.prepare('SELECT total_changes() n').get()!.n) - before;
    const v = (x: unknown) => x === null ? { type: 'null' } : typeof x === 'string' ? { type: 'text', value: x } : Number.isInteger(x) ? { type: 'integer', value: String(x) } : { type: 'float', value: x };
    return { cols: cols.map((c) => ({ name: c.name })), rows: rows.map((r) => cols.map((c) => v(r[c.name!]))), affected_row_count: changes, last_insert_rowid: null };
  }
  handle(body: any, headers: Headers) {
    this.auth.push(headers.get('authorization') ?? ''); if (this.down) return { status: 503 };
    return { json: { baton: null, base_url: null, results: body.requests.map((q: any) => {
      if (q.type === 'close') return { type: 'ok', response: { type: 'close' } };
      if (q.type === 'execute') try { return { type: 'ok', response: { type: 'execute', result: this.run(q.stmt) } }; } catch (x) { return { type: 'error', error: { message: String(x), code: 'SQLITE_ERROR' } }; }
      const res: any[] = [], err: any[] = [], ok = (c: any): boolean => !c || (c.type === 'not' ? !ok(c.cond) : c.type === 'ok' && !!res[c.step]);
      q.batch.steps.forEach((s: any, i: number) => { res[i] = err[i] = null; if (!ok(s.condition)) return; try { res[i] = this.run(s.stmt); } catch (x) { err[i] = { message: String(x), code: 'SQLITE_ERROR' }; } });
      return { type: 'ok', response: { type: 'batch', result: { step_results: res, step_errors: err } } };
    }) } };
  }
}
let n: Nexus, h: Hrana;
beforeAll(async () => { h = new Hrana(); n = await Nexus.start({ DATABASE: 'turso', TURSO_URL: 'https://nexus-teste.aws-us-east-1.turso.io', TURSO_TOKEN: 'token-turso' });
  n.net = (u, b, head) => u.hostname.endsWith('turso.io') ? h.handle(b, head) : u.hostname === 'pt.wikipedia.org' ? wiki('Fotossíntese', 'A fotossíntese é o processo pelo qual plantas convertem luz em energia química.') : empty; });
afterAll(() => n.stop());
describe('Turso como banco de reserva', () => {
  test('o mesmo serviço funciona: cadastro, pesquisa, aprendizado, reuso e sincronização', async () => {
    const { token } = await n.device(), a = await n.ask(token, 'o que é fotossíntese?'); expect(a.json.route).toBe('research'); expect((await n.ask(token, 'o que é fotossíntese')).json.route).toMatch(/cache|knowledge/);
    expect(h.db.prepare("SELECT COUNT(*) n FROM knowledge WHERE status='active'").get()!.n).toBe(1); expect(await n.sql('SELECT COUNT(*) n FROM knowledge')).toEqual([{ n: 0 }]);
    const put = (base_rev: number, text: string) => n.call('POST', '/v1/sync', { since: 0, changes: [{ collection: 'note', id: 'a', base_rev, data: { text, peso: 1.5 } }] }, { token });
    const first = await put(0, 'um'); expect(first.json.items[0]).toMatchObject({ rev: 1, data: { text: 'um', peso: 1.5 } }); expect((await put(0, 'dois')).json.conflicts).toHaveLength(1);
    expect(h.auth.every((x) => x === 'Bearer token-turso')).toBe(true);
  });
  test('falha no meio do lote desfaz tudo', async () => {
    const { turso } = await import('../src/turso.ts'), real = globalThis.fetch;
    globalThis.fetch = (async (_: unknown, i: RequestInit) => { const r = h.handle(JSON.parse(i.body as string), new Headers(i.headers)); return new Response(JSON.stringify(r.json), { status: r.status ?? 200 }); }) as typeof fetch;
    try { const d = turso('https://x-y.turso.io', 't'); await expect(d.batch([d.prepare("INSERT INTO flags VALUES('lote','1')"), d.prepare('INSERT INTO nao_existe VALUES(1)')])).rejects.toThrow(/SQLITE/); expect((await d.prepare("SELECT * FROM flags WHERE key='lote'").all()).results).toEqual([]);
      expect((await d.prepare("INSERT INTO flags VALUES(?,?)").bind('um', '1').run()).meta?.changes).toBe(1); } finally { globalThis.fetch = real; }
  });
  test('banco fora do ar vira 503, sem detalhe interno', async () => { h.down = true; const r = await n.call('GET', '/v1/account', undefined, { token: 'nxd_' + 'a'.repeat(43) }); h.down = false; expect(r.status).toBe(503); expect(r.text).not.toContain('turso'); });
});
