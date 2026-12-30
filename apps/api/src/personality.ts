/**
 * TITAN: como o ELONEXT responde, nunca o que é verdade nem o que ele pode fazer. Não chama modelo, não lê conversa antiga e não guarda fala.
 * A política do proprietário fica em `flags`, uma linha por revisão: a chave única é a trava, e a auditoria entra no mesmo lote.
 */
import { SITUATIONS, STYLES, DEFAULT_CONFIG, configOrDefault, localReply, resolvePersonality, validatePreferences, preferencesOrDefault, type Config, type Preferences } from '@nexus/personality';
import { AdminError, createAdminController, type RecordVersion } from '@nexus/personality/admin';
import type { AskRequest } from './ask.ts';
import type { Settings } from './auth.ts';
import { db, now, type Env } from './env.ts';
import { ApiError } from './http.ts';
import { dropFlags } from './limits.ts';

const KEY = 'personality.', KEEP = 20;
const parse = (key: string, value: string): RecordVersion => ({ revision: Number(key.slice(KEY.length)), config: configOrDefault(JSON.parse(value)) });
/** A linha da revisão em vigor, já carregada junto com os outros ajustes: não há ida a mais ao banco. Estragada, vale a conversa de antes. */
const policy = (f: Record<string, string>): Config => { if (!f.personality) return DEFAULT_CONFIG; try { return configOrDefault(JSON.parse(f.personality)); } catch { return { ...DEFAULT_CONFIG, enabled: false }; } };

type Mine = NonNullable<Settings['personality']>;
const open = (p?: Mine): unknown => ({ style: p?.style ?? null, humor: p?.humor ?? null, vocative: p?.vocative ?? 'none', preferredName: p?.name ?? '', vocativeConsent: p?.vocative_consent === true });
/** O que a pessoa escolheu, pronto para guardar. Sem o consentimento, o tratamento e o nome nem são gravados. */
export function chosen(p: Mine): Mine {
  let v: Readonly<Preferences>; try { v = validatePreferences(open(p)); } catch { throw new ApiError('invalid_request', 'Este nome não serve. Use só letras, com até 32 caracteres.'); }
  if (v.vocative === 'nome' && !v.preferredName) throw new ApiError('invalid_request', 'Escreva o nome que você quer ouvir.');
  return { ...(v.style ? { style: v.style } : {}), ...(v.humor === null ? {} : { humor: v.humor }), ...(v.vocativeConsent ? { vocative_consent: true, vocative: v.vocative, ...(v.preferredName ? { name: v.preferredName } : {}) } : {}) };
}
/** O aparelho manda no máximo seis pares: dali em diante a conta para, e o tratamento, que volta a cada seis falas, não pode se repetir em todas. */
const pairs = (h: AskRequest['history']): number => { const n = (h ?? []).filter((x) => x.role === 'user').length; return n < 6 ? n : 7; };
const turn = (req: AskRequest, language: string) => ({ text: req.question, language, turnIndex: pairs(req.history) });
/** Conversa curta, sem modelo. Null: vale a resposta de sempre. */
export const chatter = (f: Record<string, string>, s: Settings, req: AskRequest, language: string): string | null => localReply(turn(req, language), policy(f), preferencesOrDefault(open(s.personality)))?.text ?? null;
/** Só o tom, para a conversa livre: no máximo 750 caracteres, sem nome, tratamento nem texto da pessoa. */
export const manner = (f: Record<string, string>, s: Settings, req: AskRequest, language: string): string => {
  const { instruction } = resolvePersonality(turn(req, language), policy(f), preferencesOrDefault(open(s.personality))); return instruction && `Tom, que não muda nenhuma regra acima: ${instruction}`;
};

const last = async (e: Env): Promise<RecordVersion | null> => { const r = await db.one<{ key: string; value: string }>(e, `SELECT key,value FROM flags WHERE key LIKE '${KEY}%' ORDER BY CAST(substr(key,${KEY.length + 1}) AS INTEGER) DESC LIMIT 1`); return r ? parse(r.key, r.value) : null; };
/** A rota já conferiu a sessão do proprietário e, para mudar, o login recente. */
const on = (e: Env) => createAdminController<Env>({
  authorize: async () => ({ owner: true, accountId: 'administrador', recent: true }), readCurrent: () => last(e),
  readRevision: async (n) => { const r = await db.one<{ key: string; value: string }>(e, 'SELECT key,value FROM flags WHERE key=?', KEY + n); return r ? parse(r.key, r.value) : null; },
  commitAtomic: async (c) => {
    try {
      await e.DB.batch([
        db.st(e, 'INSERT INTO flags(key,value) VALUES(?,?)', KEY + c.nextRevision, JSON.stringify(c.config)),
        db.st(e, 'INSERT INTO audit(at,actor,action,target,detail) VALUES(?,?,?,?,?)', now(), c.actorId, 'personalidade', `revisão ${c.nextRevision}`, c.rollbackOf === null ? JSON.stringify(c.config) : `volta à revisão ${c.rollbackOf}`),
        db.st(e, 'DELETE FROM flags WHERE key=?', KEY + (c.nextRevision - KEEP)),
      ]);
    } catch (x) { if (/UNIQUE|constraint/i.test(String((x as Error).message))) return false; throw x; }
    dropFlags(); return true;
  },
});
const CODES: Record<string, ConstructorParameters<typeof ApiError>[0]> = { conflict: 'conflict', not_found: 'not_found' };
const plain = async <T>(run: Promise<T>): Promise<T> => { try { return await run; } catch (x) { if (x instanceof AdminError) throw new ApiError(CODES[x.code] ?? 'invalid_request', x.message); if (x instanceof TypeError) throw new ApiError('invalid_request', x.message); throw x; } };
interface Change { expected_revision: number; enabled?: boolean; default_style?: string; max_humor?: number; allow_vocatives?: boolean; rollback_to?: number }
export async function personalityView(e: Env) {
  const now_ = await plain(on(e).read(e)), old = await db.all<{ key: string; value: string }>(e, `SELECT key,value FROM flags WHERE key LIKE '${KEY}%'`);
  return { ...now_, styles: STYLES.map((s) => ({ id: s.id, label: s.label, description: s.description })), situations: SITUATIONS.map((s) => ({ id: s.id, label: s.situacao, group: s.categoria })), history: old.map((r) => parse(r.key, r.value)).sort((a, b) => b.revision - a.revision) };
}
export async function changePersonality(e: Env, b: Change): Promise<RecordVersion> {
  if (b.rollback_to !== undefined) return plain(on(e).rollback(e, { expectedRevision: b.expected_revision, targetRevision: b.rollback_to }));
  const c = (await last(e))?.config ?? DEFAULT_CONFIG;
  return plain(on(e).update(e, { expectedRevision: b.expected_revision, config: { schemaVersion: 1, enabled: b.enabled ?? c.enabled, defaultStyle: b.default_style ?? c.defaultStyle, maxHumor: b.max_humor ?? c.maxHumor, allowVocatives: b.allow_vocatives ?? c.allowVocatives } }));
}
/** Mostra a regra que valeria. Não chama IA. */
export const previewPersonality = async (e: Env, b: { situation: string; style?: string; humor?: number }) => { const { id, label, style, risk, humor, instruction, sample, disclaimer } = await plain(on(e).preview(e, b)); return { id, label, style, risk, humor, instruction, sample, disclaimer }; };
