import { db, now, today, type Env } from './env.ts';
import { sha256 } from './crypto.ts';
import { ApiError, egress } from './http.ts';
import { IDLE_DAYS } from './auth.ts';
import { audit, incident } from './limits.ts';
import { licenseOk } from './sources.ts';

const FIELDS = ['hash', 'title', 'body', 'lang', 'topic', 'source', 'url', 'license', 'author', 'published_at', 'confidence', 'status', 'reason', 'version', 'verified_at', 'expires_at', 'created_at'] as const;
/** Formato aberto: uma linha JSON por item. */
export async function exportPage(e: Env, after: number, limit = 200): Promise<{ ndjson: string; next: number | null; sha256: string; items: number }> {
  const rows = await db.all(e, `SELECT id,${FIELDS.join(',')},(SELECT json_group_array(json_object('subject',subject,'predicate',predicate,'object',object)) FROM edges WHERE knowledge_id=knowledge.id) edges FROM knowledge WHERE id>? ORDER BY id LIMIT ?`, after, limit);
  const ndjson = rows.map(({ id: _, edges, ...r }) => JSON.stringify({ ...r, edges: JSON.parse(edges) })).join('\n') + (rows.length ? '\n' : '');
  return { ndjson, next: rows.length === limit ? rows.at(-1)!.id : null, sha256: await sha256(ndjson), items: rows.length };
}
/** Repetir a restauração não duplica nada: a identidade de cada item é a mesma do original. */
export async function restore(e: Env, ndjson: string, sum: string | undefined, actor: string): Promise<{ restored: number; skipped: number }> {
  if (sum && sum !== await sha256(ndjson)) throw new ApiError('invalid_request', 'A soma de verificação não confere.');
  let rows: any[]; try { rows = ndjson.split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { throw new ApiError('invalid_request', 'Linha inválida no arquivo.'); }
  const good = rows.filter((r) => /^[0-9a-f]{64}$/.test(r.hash) && typeof r.title === 'string' && typeof r.body === 'string' && licenseOk(String(r.license)) && ['active', 'quarantine', 'rejected', 'archived'].includes(r.status)), j = JSON.stringify(good);
  const r = await e.DB.batch<any>([
    db.st(e, `INSERT INTO knowledge(${FIELDS.join(',')}) SELECT ${FIELDS.map((f) => `json_extract(value,'$.${f}')`).join(',')} FROM json_each(?) WHERE true ON CONFLICT(hash) DO NOTHING RETURNING id`, j),
    db.st(e, `INSERT OR IGNORE INTO edges(subject,predicate,object,knowledge_id) SELECT json_extract(x.value,'$.subject'),json_extract(x.value,'$.predicate'),json_extract(x.value,'$.object'),k.id FROM json_each(?) i JOIN knowledge k ON k.hash=json_extract(i.value,'$.hash') JOIN json_each(json_extract(i.value,'$.edges')) x`, j),
  ]);
  const restored = r[0]!.results.length; await audit(e, actor, 'restaurar', '', `${restored} de ${rows.length}`);
  return { restored, skipped: rows.length - restored };
}

const YEAR = 365 * 86_400;
/** Maintenance Agent: limpeza curta e repetível. Nada de conhecimento é apagado: o muito antigo é arquivado. */
export async function maintain(e: Env): Promise<Record<string, number | string>> {
  const t = now(), r = await e.DB.batch<any>([
    db.st(e, 'DELETE FROM quota WHERE expires_at<? RETURNING 1', t), db.st(e, 'DELETE FROM idempotency WHERE expires_at<? RETURNING 1', t), db.st(e, 'DELETE FROM leases WHERE until<? RETURNING 1', t), db.st(e, 'DELETE FROM link_codes WHERE expires_at<? RETURNING 1', t),
    db.st(e, 'DELETE FROM admin_sessions WHERE expires_at<? RETURNING 1', t), db.st(e, 'DELETE FROM answers WHERE expires_at<? RETURNING 1', t), db.st(e, 'DELETE FROM metrics WHERE day<? RETURNING 1', today() - 90),
    db.st(e, "UPDATE knowledge SET status='archived',reason='vencido há mais de um ano' WHERE status='active' AND expires_at<? RETURNING 1", t - YEAR),
    db.st(e, 'DELETE FROM answer_refs WHERE rowid IN (SELECT r.rowid FROM answer_refs r LEFT JOIN answers a ON a.id=r.answer_id LEFT JOIN feedback f ON f.answer_id=r.answer_id WHERE a.id IS NULL AND f.answer_id IS NULL LIMIT 2000) RETURNING 1'),
    db.st(e, 'DELETE FROM incidents WHERE at<? RETURNING 1', t - YEAR), db.st(e, 'DELETE FROM devices WHERE last_seen_day<? RETURNING 1', today() - IDLE_DAYS),
    // Sem aparelho, sem login e sem código pendente, ninguém mais alcança a conta: guardar os dados dela não tem finalidade.
    db.st(e, 'DELETE FROM accounts WHERE firebase_uid IS NULL AND id NOT IN (SELECT account_id FROM devices) AND id NOT IN (SELECT account_id FROM link_codes) RETURNING 1'),
    ...['sync_items', 'feedback', 'knowledge_reports'].map((x) => db.st(e, `DELETE FROM ${x} WHERE account_id NOT IN (SELECT id FROM accounts) RETURNING 1`)),
  ]), names = ['cotas', 'repeticoes', 'filas', 'codigos', 'sessoes', 'respostas', 'metricas', 'arquivados', 'referencias', 'incidentes', 'aparelhos', 'contas', 'memorias', 'avaliacoes', 'avisos'];
  const out: Record<string, number | string> = Object.fromEntries(names.map((n, i) => [n, r[i]!.results.length]));
  out.copia = await backup(e); return out;
}
/** Chave nova (sb_secret_) não é JWT e vai só em apikey; a antiga precisa ir também em Authorization. O endereço vale mesmo colado com barra ou /rest/v1. */
export function supabase(e: Env, path: string, init: RequestInit = {}): Promise<Response> {
  const key = e.SUPABASE_SERVICE_KEY!.trim(); return egress(new URL(e.SUPABASE_URL!.trim()).origin + '/rest/v1/nexus_backup' + path, { ...init, timeoutMs: 10_000, headers: { apikey: key, ...(key.startsWith('eyJ') ? { authorization: 'Bearer ' + key } : {}), ...init.headers as Record<string, string> } });
}
/** A cópia mais recente, como está guardada lá fora. */
export async function readBackup(e: Env): Promise<{ items: number; sha256: string; ndjson: string } | null> { const r = await supabase(e, '?select=items,sha256,ndjson&order=saved_at.desc&limit=1'); if (!r.ok) { await r.body?.cancel(); throw new ApiError('unavailable', 'HTTP ' + r.status); } return ((await r.json()) as any[])[0] ?? null; }
/** Cópia fora da Cloudflare, no Supabase, uma página por dia de semana corrida: cabe em qualquer cota gratuita e mantém o projeto ativo. */
export async function backup(e: Env): Promise<string> {
  if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY) return 'desligada';
  let after = Number((await db.one<{ detail: string }>(e, 'SELECT detail FROM backups WHERE ok=1 ORDER BY id DESC LIMIT 1'))?.detail ?? 0) || 0;
  const p = await exportPage(e, after); let ok = false;
  try {
    const r = await supabase(e, '?on_conflict=first_after', { method: 'POST', headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ first_after: after, saved_at: new Date().toISOString(), items: p.items, sha256: p.sha256, ndjson: p.ndjson }) });
    ok = r.ok; await r.body?.cancel();
  } catch { /* registrado abaixo */ }
  after = p.next ?? 0;
  await db.run(e, "INSERT INTO backups(at,destination,items,sha256,ok,detail) VALUES(?,'supabase',?,?,?,?)", now(), p.items, p.sha256, ok ? 1 : 0, ok ? String(after) : 'falhou');
  if (!ok) await incident(e, 'copia', 'a cópia para o Supabase falhou'); return ok ? 'feita' : 'falhou';
}
