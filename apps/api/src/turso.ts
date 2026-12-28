import type { D1, Statement, Param } from './env.ts';
import { egress } from './http.ts';
/** Turso com a forma do D1, pelo protocolo HTTP v2/pipeline. Um lote é uma transação: ou entra inteiro, ou nada entra. */
interface Result { cols: Array<{ name: string }>; rows: Array<Array<{ type: string; value?: string | number }>>; affected_row_count: number }
type Stmt = { sql: string; args: Array<{ type: string; value?: string | number }> };
const arg = (p: Param) => p === null ? { type: 'null' } : typeof p === 'string' ? { type: 'text', value: p } : Number.isInteger(p) ? { type: 'integer', value: String(p) } : { type: 'float', value: p };
const shape = <T>(r: Result) => ({ results: r.rows.map((row) => Object.fromEntries(row.map((v, i) => [r.cols[i]!.name, v.type === 'null' ? null : v.type === 'integer' ? Number(v.value) : v.value]))) as T[], meta: { changes: r.affected_row_count } });
const fail = (x?: { message?: string }): never => { throw new Error('SQLITE: ' + (x?.message ?? 'sem resposta')); };

export function turso(url: string, token: string): D1 {
  const send = async (request: unknown): Promise<any> => {
    const r = await egress(url.replace(/^libsql:/, 'https:').replace(/\/$/, '') + '/v2/pipeline', { method: 'POST', timeoutMs: 8000, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ requests: [request, { type: 'close' }] }) });
    if (!r.ok) { await r.body?.cancel(); fail({ message: 'HTTP ' + r.status }); }
    const x = ((await r.json()) as any).results?.[0]; return x?.type === 'ok' ? x.response.result : fail(x?.error);
  };
  const make = (sql: string, p: Param[]): Statement & { stmt: Stmt } => {
    const stmt = { sql, args: p.map(arg) }, all = async <T>() => shape<T>(await send({ type: 'execute', stmt }));
    return { stmt, bind: (...v) => make(sql, v), all, run: all, first: async <T>() => (await all<T>()).results[0] ?? null };
  };
  return {
    prepare: (sql) => make(sql, []),
    async batch<T>(list: Statement[]) {
      const n = list.length, ok = (step: number) => ({ type: 'ok', step }), plain = (sql: string) => ({ sql, args: [] });
      const steps = [{ stmt: plain('BEGIN IMMEDIATE') }, ...list.map((s, i) => ({ condition: ok(i), stmt: (s as unknown as { stmt: Stmt }).stmt })), { condition: ok(n), stmt: plain('COMMIT') }, { condition: { type: 'not', cond: ok(n + 1) }, stmt: plain('ROLLBACK') }];
      const r = await send({ type: 'batch', batch: { steps } }) as { step_results: Array<Result | null>; step_errors: Array<{ message: string } | null> };
      if (!r.step_results[n + 1]) fail(r.step_errors.find(Boolean) ?? undefined);
      return r.step_results.slice(1, n + 1).map((x) => shape<T>(x!));
    },
  };
}
