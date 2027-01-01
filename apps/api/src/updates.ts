/**
 * Registro do que cada publicação da central mudou. O recurso novo entra sozinho no canal Beta; os outros só recebem quando o proprietário promove (channels.ts).
 * Ao entrar no ar, a central confere sozinha o que mudou e grava uma linha na auditoria. Mudou o que as pessoas percebem? Troque UPDATE.
 */
import { db, now, type Env } from './env.ts';
import { autoBeta } from './channels.ts';
import { audit, flags } from './limits.ts';
import { sharedProof } from './homologation.ts';
import { news } from './news.ts';
import { holder, officeAsked } from './offices.ts';
import { generate } from './providers.ts';
import { forecast, place } from './weather.ts';

export const UPDATE = { id: '2027-01-01.3', resources: ['O que já foi pesquisado por alguém responde a todos sem gastar IA', 'Mais modelos gratuitos por provedor: acabou a cota de um, outro responde', 'Respostas do Gemini não voltam cortadas', 'Quando o limite de respostas novas acaba, a mensagem diz de quem é o limite e a que horas ele volta', 'Quando o Google recusa por cota, a central respeita o prazo dele e outra IA responde', 'O teste do Gemini diz se quem limitou foi o Google ou a própria NEXUS', 'Traduzir, corrigir, resumir e escrever são entendidos com “por favor”, “você pode” e outros começos, sem virar pesquisa na Wikipédia'] };
const ACTION = 'atualização', name = (e: Env): string => UPDATE.id + (e.DEPLOY_COMMIT ? ' ' + e.DEPLOY_COMMIT.slice(0, 7) : '');
const CHECKS: Array<[string, (e: Env) => Promise<unknown>]> = [['banco', (e) => db.one(e, 'SELECT 1')], ['previsão do tempo', (e) => forecast(e, place('Brasília')!, false)], ['notícias', (e) => news(e, '')], ['cargos públicos', async (e) => { if (!(await holder(e, officeAsked('presidente do Brasil')!))) throw new Error('sem resposta da Wikidata'); }]];
/** Chamada real e mínima, uma por publicação, pelo mesmo caminho das respostas: chave guardada não é prova de que responde. */
const gemini = async (e: Env): Promise<void> => { const g = await generate(e, await flags(e), { only: 'gemini', messages: [{ role: 'user', content: 'Responda só com o número: quanto é 6 vezes 7?' }], maxTokens: 200, needs: 'text', privateData: false, allowTraining: true, hard: false }); if (typeof g === 'string' || !/\b42\b/.test(g.text)) throw new Error(typeof g !== 'string' ? 'errou a conta' : g === 'provider_failed' ? (await db.one<{ last_error: string }>(e, "SELECT last_error FROM breakers WHERE provider='gemini' OR provider LIKE 'gemini/%' ORDER BY open_until DESC"))?.last_error ?? 'sem resposta' : g === 'quota_exhausted' ? 'limite diário da central' : 'desligado'); };
/** O motivo que pode ser público: só frase pronta ou código HTTP, nunca texto de fora. */
const REASON = /^(?:HTTP \d{3}(?: por (?:dia|minuto))?|sem resposta|errou a conta|cota do dia|limite diário da central|desligado)$/;
export interface Update { version: string; at: number; ok: boolean; back: boolean; resources: string[]; checks: Array<{ name: string; ok: boolean; error?: string }> }

/** Uma vez por publicação; nas outras, uma leitura. Voltar a uma versão anterior também é registrado. */
export async function recordUpdate(e: Env): Promise<void> {
  const version = name(e), seen = await db.all<{ target: string }>(e, 'SELECT target FROM audit WHERE action=? ORDER BY id DESC LIMIT 50', ACTION); if (seen[0]?.target === version) return;
  const checks = await Promise.all([...CHECKS, ...(e.GEMINI_API_KEY ? [['Gemini', gemini] as typeof CHECKS[number]] : [])].map(async ([n, run]) => { try { await run(e); return { name: n, ok: true }; } catch (x) { return { name: n, ok: false, error: (x instanceof Error ? x.message : 'falhou').slice(0, 80) }; } }));
  await audit(e, 'central', ACTION, version, JSON.stringify({ resources: UPDATE.resources, checks, back: seen.some((s) => s.target === version) }));
  await autoBeta(e, UPDATE.id, checks);
}
export async function updates(e: Env, limit = 20): Promise<Update[]> {
  return (await db.all<{ at: number; target: string; detail: string }>(e, 'SELECT at,target,detail FROM audit WHERE action=? ORDER BY id DESC LIMIT ?', ACTION, limit)).map((r) => { const d = JSON.parse(r.detail) as Omit<Update, 'version' | 'at' | 'ok'>; return { version: r.target, at: r.at, ok: d.checks.every((c) => c.ok), back: d.back, resources: d.resources, checks: d.checks }; });
}
let kept: { for: Env['DB']; until: number; v: unknown } | undefined;
/** O que qualquer aplicativo pode saber: qual versão está no ar, desde quando e se passou na conferência. */
export async function current(e: Env): Promise<unknown> {
  if (kept && kept.for === e.DB && kept.until > now()) return kept.v; const u = (await updates(e, 1))[0], v = u ? { version: u.version, at: u.at, ok: u.ok, checks: u.checks.map((c) => ({ name: c.name, ok: c.ok, ...(c.error && REASON.test(c.error) ? { why: c.error } : {}) })), shared: await sharedProof(e) } : null; kept = { for: e.DB, until: now() + 60, v }; return v;
}
