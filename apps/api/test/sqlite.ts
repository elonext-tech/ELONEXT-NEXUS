import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import type { D1, Env, Param, Statement } from '../src/env.ts';
/** O D1 sobre SQLite na memória, contando as idas. Serve para testar a central em processo, com IA simulada, sem o Miniflare. */
export class Lab implements D1 {
  db = new DatabaseSync(':memory:'); trips = 0;
  constructor() { const dir = new URL('../migrations/', import.meta.url); for (const f of readdirSync(dir).sort()) this.db.exec(readFileSync(new URL(f, dir), 'utf8')); }
  private go(sql: string, p: Param[]) { const st = this.db.prepare(sql), n = (): number => Number(this.db.prepare('SELECT total_changes() n').get()!.n), before = n(), results = st.all(...p) as any[]; return { results: results.map((r) => ({ ...r })), meta: { changes: n() - before, rows_written: 0 } }; }
  prepare = (sql: string, p: Param[] = []): Statement & { run_(): any } => { const all = async () => { this.trips++; await this.far(); return this.go(sql, p) as any; }; return { run_: () => this.go(sql, p), bind: (...v) => this.prepare(sql, v), all, run: all, first: async () => (await all()).results[0] ?? null }; };
  batch = async (list: Statement[]): Promise<any[]> => { this.trips++; await this.far(); this.db.exec('BEGIN'); try { const r = list.map((s) => (s as any).run_()); this.db.exec('COMMIT'); return r; } catch (x) { this.db.exec('ROLLBACK'); throw x; } };
  /** O banco fica longe: sem esta espera, nada se sobrepõe. */
  private far = (): Promise<void> => new Promise((ok) => setTimeout(ok, 2));
  rows = (sql: string, ...p: Param[]): any[] => this.go(sql, p).results;
}
export const lab = (more: Partial<Env> = {}): { db: Lab; e: Env } => { const db = new Lab(); return { db, e: { DB: db, FLAGS_TTL_MS: '0', ...more } }; };
