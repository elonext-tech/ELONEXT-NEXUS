/**
 * Dois canais sobre a mesma central: Beta, só para a conta de teste, e Estável, para todos. Uma revisão é a lista exata de recursos ligados, e promover é
 * apontar o Estável para ela, sem recompilar nada. Regra para quem programa: o que muda para a pessoa entra em FEATURES e passa por {@link on}; mudou um
 * recurso já promovido? Ele ganha outro id (clima.2), e o antigo continua valendo no Estável até a promoção.
 */
import type { Principal } from './auth.ts';
import { randomId, sha256 } from './crypto.ts';
import { db, now, type Env } from './env.ts';
import { ApiError } from './http.ts';
import { dropFlags, take } from './limits.ts';
import { protectReport } from './dlp.ts';

export const FEATURES: Record<string, string> = { 'clima.1': 'Previsão do tempo das cidades do Brasil', 'clima.2': 'Cartão do clima, com os números da mesma previsão', 'cargos.1': 'Quem é o presidente, governador ou prefeito de hoje, pela Wikidata', 'pesquisa.1': 'Pesquisa não mostra mais texto que não responde à pergunta', 'gemini.1': 'Gemini também nas respostas com fonte, e “o Gemini está funcionando?” testa na hora', 'linguagem.1': 'Entende gíria, abreviação e jeitos diferentes de pedir clima, cargo, notícia e Gemini', 'conversa.1': 'Entende quando a frase é conversa: “tô desanimado hoje”, “agora em inglês”, “quanto custa por mês?” seguem o assunto', 'voz.1': 'Voz fraca também é transcrita, com mais frases por dia, e uma falha da voz não para mais a conversa no celular', 'personalidade.2': 'Conversa natural, confirmações honestas e respostas mais diretas' };
export type Channel = 'beta' | 'stable';
interface Pointer { revision: number; features: string[] }
export interface Revision { revision: number; features: string[]; update: string; at: number; checks: Array<{ name: string; ok: boolean; error?: string }>; tested?: { ok: boolean; note: string; at: number }; stable_at?: number }
const REV = 'revision.', NONE: Pointer = { revision: 0, features: [] };
const pointer = (v?: string): Pointer => { if (!v) return NONE; try { return JSON.parse(v) as Pointer; } catch { return NONE; } };

// ---- quem testa. É só uma lista de recursos: não abre o painel, e o painel não dá acesso a ela.
const KEY = 'beta.uid', uidOf = (f: Record<string, string>): string => (f[KEY] ?? '').slice(17);
/** {@code email} já veio de um login Google verificado pelo Firebase. O primeiro UID fica fixo: depois dele, o mesmo e-mail com outro UID não entra. */
export async function meet(e: Env, uid: string, emailHash: string | null): Promise<void> {
  const email = typeof e.BETA_EMAIL === 'string' ? e.BETA_EMAIL.trim().toLowerCase() : ''; if (!email) return;
  const tester = await sha256(email), tag = tester.slice(0, 16); if (emailHash !== tester) return;
  const made = await db.all(e, 'INSERT INTO flags(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=?2 WHERE substr(value,1,16)<>?3 RETURNING key', KEY, `${tag}:${uid}`, tag); if (!made.length) return;
  dropFlags(); await db.run(e, 'INSERT INTO audit(at,actor,action,target,detail) VALUES(?,?,?,?,?)', now(), 'central', 'conta de teste', 'reconhecida', 'Google verificado, UID fixado');
}
export const channelOf = (f: Record<string, string>, who: Pick<Principal, 'uid'>): Channel => (who.uid && f['beta.enabled'] !== 'off' && uidOf(f) === who.uid ? 'beta' : 'stable');
export const revisionOf = (f: Record<string, string>, c: Channel): Pointer => pointer(f['channel.' + c]);
export const on = (f: Record<string, string>, who: Pick<Principal, 'uid'>, feature: string): boolean => revisionOf(f, channelOf(f, who)).features.includes(feature);
/** O que a própria pessoa vê da sua conta. */
export const mine = (f: Record<string, string>, who: Principal) => { const c = channelOf(f, who), p = revisionOf(f, c); return { channel: c, revision: p.revision, ...(c === 'beta' ? { features: p.features.map((x) => FEATURES[x] ?? x) } : {}) }; };

// ---- revisões
const list = async (e: Env): Promise<Revision[]> => (await db.all<{ value: string }>(e, `SELECT value FROM flags WHERE key LIKE '${REV}%' ORDER BY CAST(substr(key,${REV.length + 1}) AS INTEGER) DESC LIMIT 50`)).map((r) => JSON.parse(r.value));
const log = (e: Env, actor: string, action: string, target: string, detail = '') => db.st(e, 'INSERT INTO audit(at,actor,action,target,detail) VALUES(?,?,?,?,?)', now(), actor, action, target, detail.slice(0, 1000));
const point = (e: Env, c: Channel, r: Pointer) => db.st(e, 'INSERT INTO flags(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=?2', 'channel.' + c, JSON.stringify({ revision: r.revision, features: r.features }));
export async function publishBeta(e: Env, features: string[], update: string, checks: Revision['checks'], actor: string): Promise<Revision> {
  if (features.some((x) => !Object.hasOwn(FEATURES, x))) throw new ApiError('invalid_request', 'Recurso desconhecido.');
  const r: Revision = { revision: ((await list(e))[0]?.revision ?? 0) + 1, features: [...new Set(features)].sort(), update, at: now(), checks };
  // A chave única é a trava: duas publicações ao mesmo tempo não viram a mesma revisão.
  try { await e.DB.batch([db.st(e, 'INSERT INTO flags(key,value) VALUES(?,?)', REV + r.revision, JSON.stringify(r)), point(e, 'beta', r), log(e, actor, 'publicar no Beta', `revisão ${r.revision}`, r.features.join(', '))]); } catch (x) { if (/UNIQUE|constraint/i.test(String((x as Error).message))) throw new ApiError('conflict', 'Outra revisão acabou de ser publicada.'); throw x; }
  dropFlags(); return r;
}
/** Publicação nova da central: o Beta recebe sozinho tudo o que existe. O Estável não muda. */
export async function autoBeta(e: Env, update: string, checks: Revision['checks']): Promise<void> { if (!(await list(e)).some((r) => r.update === update)) await publishBeta(e, Object.keys(FEATURES), update, checks, 'central'); }

export async function channelsView(e: Env, f: Record<string, string>) {
  const all = await list(e), tester = uidOf(f) ? await db.one<{ id: string; apps: string }>(e, "SELECT a.id,(SELECT json_group_array(DISTINCT platform||' '||COALESCE(app_version,'')) FROM devices WHERE account_id=a.id) apps FROM accounts a WHERE firebase_uid=?", uidOf(f)) : null;
  const reports = await db.all<{ id: string; at: number; body: string }>(e, "SELECT id,at,body FROM client_reports WHERE json_extract(body,'$.kind')='beta' ORDER BY at DESC LIMIT 30");
  return { features: FEATURES, beta: revisionOf(f, 'beta'), stable: revisionOf(f, 'stable'), beta_enabled: f['beta.enabled'] !== 'off', tester: { known: !!uidOf(f), account: tester?.id ?? null, apps: tester ? JSON.parse(tester.apps) : [] }, revisions: all, reports: reports.map((r) => { const b = protectReport(e, JSON.parse(r.body)); return { id: r.id, at: r.at, revision: b.revision, text: b.text }; }) };
}
interface Change { action: 'publish' | 'result' | 'promote' | 'restore'; revision?: number; features?: string[]; ok?: boolean; note?: string; expected_stable?: number }
export async function changeChannel(e: Env, f: Record<string, string>, b: Change): Promise<{ ok: true; revision: number }> {
  if (b.action === 'publish') return { ok: true, revision: (await publishBeta(e, b.features ?? [], 'pelo painel', [], 'administrador')).revision };
  const all = await list(e), r = b.action === 'restore' && b.revision === 0 ? { ...NONE, stable_at: 1 } as Revision : all.find((x) => x.revision === b.revision); if (!r) throw new ApiError('not_found', 'Revisão não encontrada.');
  const save = (more: Partial<Revision>) => db.st(e, 'UPDATE flags SET value=json_patch(value,?) WHERE key=?', JSON.stringify(more), REV + r.revision), target = `revisão ${r.revision}`;
  if (b.action === 'result') { const note = protectReport(e, b.note ?? ''); await e.DB.batch([save({ tested: { ok: b.ok === true, note, at: now() } }), log(e, 'administrador', b.ok ? 'teste aprovado' : 'teste reprovado', target, note)]); return { ok: true, revision: r.revision }; }
  const from = revisionOf(f, 'stable').revision; if (b.expected_stable !== from) throw new ApiError('conflict', 'O canal Estável mudou. Confira e tente de novo.');
  if (b.action === 'promote' && !r.tested?.ok) throw new ApiError('conflict', 'Aprove o teste desta revisão antes de promover.');
  if (b.action === 'restore' && !r.stable_at) throw new ApiError('conflict', 'Só volta uma revisão que já foi estável.');
  if (r.features.some((x) => !Object.hasOwn(FEATURES, x))) throw new ApiError('conflict', 'Esta revisão usa um recurso que a central atual não tem mais.');
  await e.DB.batch([point(e, 'stable', r), ...(r.revision ? [save({ stable_at: now() })] : []), log(e, 'administrador', b.action === 'promote' ? 'promover ao Estável' : 'restaurar Estável', target, `antes: revisão ${from}`)]); dropFlags(); return { ok: true, revision: r.revision };
}

// ---- pela conversa, para testar no aplicativo que já está instalado
const ABOUT = /^(?:(?:qual (?:e )?)?(?:o )?(?:meu )?canal(?: beta)?|(?:atualizar|sincronizar|novidades d[oa]|o que mudou n[oa]) (?:canal )?beta|(?:qual (?:e )?)?(?:a )?(?:revisao|versao) (?:beta|da central))[.?! ]*$/i, REPORT = /^\s*(?:reportar|relatar) (?:um )?(?:erro|problema|bug)\s*[:,-]?\s+([\s\S]{4,1000})$/i;
/** Só para a conta de teste. Null: é uma pergunta comum. */
export async function betaTalk(e: Env, f: Record<string, string>, who: Principal, question: string): Promise<string | null> {
  if (channelOf(f, who) !== 'beta') return null; const p = revisionOf(f, 'beta'), said = question.match(REPORT)?.[1];
  if (said) { if (!(await take(e, 'betareport:' + who.accountId, 30))) return 'Já recebi 30 relatos hoje. Tente amanhã.'; await db.run(e, 'INSERT INTO client_reports(id,account_id,platform,body,at) VALUES(?,?,?,?,?)', randomId('rp_', 6), who.accountId, who.platform, JSON.stringify({ kind: 'beta', revision: p.revision, text: protectReport(e, said.trim()), checks: [] }), now()); return `Anotei o erro na revisão ${p.revision} do Beta. Ele já aparece no painel, em Canais.`; }
  if (!ABOUT.test(question.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim())) return null;
  return p.revision ? `Você está no canal Beta, revisão ${p.revision}, já atualizada. Em teste: ${p.features.map((x) => FEATURES[x] ?? x).join('; ') || 'nada novo'}. Para avisar de um problema, diga “reportar erro” e o que aconteceu.` : 'Você está no canal Beta, e ainda não há revisão publicada.';
}
