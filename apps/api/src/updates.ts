/**
 * Registro do que cada publicação da central mudou. O recurso novo entra sozinho no canal Beta; os outros só recebem quando o proprietário promove (channels.ts).
 * Ao entrar no ar, a central confere sozinha o que mudou e grava uma linha na auditoria. Mudou o que as pessoas percebem? Troque UPDATE.
 */
import { db, now, type Env } from './env.ts';
import { autoBeta } from './channels.ts';
import { audit } from './limits.ts';
import { news } from './news.ts';
import { holder, officeAsked } from './offices.ts';
import { forecast, place } from './weather.ts';

export const UPDATE = { id: '2026-12-31.4', resources: ['Senha, chave e cartão são retirados antes de ir a um modelo ou a um relatório, mesmo quando chegam partidos na resposta', 'A central recebe o aplicativo oficial completo, com as vozes dentro', 'Lembrete entende “quinze para as oito”, “daqui a um mês” e “último dia do mês”', 'O aplicativo oficial novo chega só à conta de teste até ser liberado para todos', 'Beta: entende gíria, abreviação e jeitos diferentes de pedir clima, cargo, notícia e Gemini', 'Beta: voz fraca também é transcrita, com mais frases por dia', 'Beta: uma falha da voz não para mais a conversa no celular'] };
const ACTION = 'atualização', name = (e: Env): string => UPDATE.id + (e.DEPLOY_COMMIT ? ' ' + e.DEPLOY_COMMIT.slice(0, 7) : '');
const CHECKS: Array<[string, (e: Env) => Promise<unknown>]> = [['banco', (e) => db.one(e, 'SELECT 1')], ['previsão do tempo', (e) => forecast(e, place('Brasília')!, false)], ['notícias', (e) => news(e, '')], ['cargos públicos', async (e) => { if (!(await holder(e, officeAsked('presidente do Brasil')!))) throw new Error('sem resposta da Wikidata'); }]];
export interface Update { version: string; at: number; ok: boolean; back: boolean; resources: string[]; checks: Array<{ name: string; ok: boolean; error?: string }> }

/** Uma vez por publicação; nas outras, uma leitura. Voltar a uma versão anterior também é registrado. */
export async function recordUpdate(e: Env): Promise<void> {
  const version = name(e), seen = await db.all<{ target: string }>(e, 'SELECT target FROM audit WHERE action=? ORDER BY id DESC LIMIT 50', ACTION); if (seen[0]?.target === version) return;
  const checks = await Promise.all(CHECKS.map(async ([n, run]) => { try { await run(e); return { name: n, ok: true }; } catch (x) { return { name: n, ok: false, error: (x instanceof Error ? x.message : 'falhou').slice(0, 80) }; } }));
  await audit(e, 'central', ACTION, version, JSON.stringify({ resources: UPDATE.resources, checks, back: seen.some((s) => s.target === version) }));
  await autoBeta(e, UPDATE.id, checks);
}
export async function updates(e: Env, limit = 20): Promise<Update[]> {
  return (await db.all<{ at: number; target: string; detail: string }>(e, 'SELECT at,target,detail FROM audit WHERE action=? ORDER BY id DESC LIMIT ?', ACTION, limit)).map((r) => { const d = JSON.parse(r.detail) as Omit<Update, 'version' | 'at' | 'ok'>; return { version: r.target, at: r.at, ok: d.checks.every((c) => c.ok), back: d.back, resources: d.resources, checks: d.checks }; });
}
let kept: { for: Env['DB']; until: number; v: unknown } | undefined;
/** O que qualquer aplicativo pode saber: qual versão está no ar, desde quando e se passou na conferência. */
export async function current(e: Env): Promise<unknown> {
  if (kept && kept.for === e.DB && kept.until > now()) return kept.v; const u = (await updates(e, 1))[0], v = u ? { version: u.version, at: u.at, ok: u.ok, checks: u.checks.map((c) => ({ name: c.name, ok: c.ok })) } : null; kept = { for: e.DB, until: now() + 60, v }; return v;
}
