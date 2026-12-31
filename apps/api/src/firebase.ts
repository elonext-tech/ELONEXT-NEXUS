import type { Env } from './env.ts';
import { egress } from './http.ts';
/**
 * Valores públicos do Firebase e do reCAPTCHA. O console mostra os mesmos valores com nomes diferentes, então vários nomes servem; o que não tem a
 * forma esperada, ou parece segredo, é ignorado. Nada daqui é credencial: a proteção vem das regras, do domínio autorizado e da conferência no servidor.
 */
const NAMES: Array<[string, RegExp, RegExp]> = [
  ['FIREBASE_PROJECT_ID', /^FIREBASE_PROJECT_?ID$/, /^[a-z0-9-]{1,40}$/],
  ['FIREBASE_PROJECT_NUMBER', /^FIREBASE_(?:PROJECT_NUMBER|(?:MESSAGING_)?SENDER_ID)$/, /^\d{1,20}$/],
  ['FIREBASE_WEB_API_KEY', /^FIREBASE_(?:WEB_)?API_?KEY$/, /^AIza[\w-]{35}$/],
  ['FIREBASE_APP_ID', /^FIREBASE_(?:WEB_)?APP_?ID$/, /^1:\d+:web:[0-9a-f]+$/],
  ['FIREBASE_ANDROID_APP_IDS', /^FIREBASE_ANDROID_APP_?IDS?$/, /^1:\d+:android:[0-9a-f]+(?:\s*,\s*1:\d+:android:[0-9a-f]+){0,9}$/],
  ['FIREBASE_AUTH_DOMAIN', /^FIREBASE_AUTH_?DOMAIN$/, /^[a-z0-9-]+\.(?:firebaseapp\.com|web\.app)$/],
  ['RECAPTCHA_SITE_KEY', /^(?:FIREBASE_)?(?:RECAPTCHA|APP_?CHECK)[A-Z_]*KEY(?:_ID)?$/, /^6L[\w-]{38}$/],
];
const ABOUT = /FIREBASE|CAPTCHA|APP_?CHECK/i;
const clear = (v: string): string => v.replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim().replace(/^\w+\s*[:=]\s*(?=["'`])/, '').replace(/[,;]$/, '').replace(/^(["'`])(.*)\1$/, '$2').trim();
/** Só nomes, nunca valores: o que foi gravado e não serviu, para dizer o que corrigir em vez de pedir tudo de novo. */
export const firebaseIgnored = (vars: object): string[] => Object.entries(vars).filter(([k, v]) => ABOUT.test(k) && k !== 'DEPLOY_SEEN' && !(typeof v === 'string' && (!v.trim() || Object.values(firebaseNames(vars)).includes(clear(v))))).map(([k]) => k.slice(0, 60)).sort();
/** O Secrets Store da Cloudflare entrega um objeto com get(), não o texto. Quem não pode ser lido fica como está e aparece em firebaseIgnored. */
export async function stored<T extends object>(vars: T): Promise<T> {
  const far = Object.entries(vars).filter(([k, v]) => (ABOUT.test(k) || k === 'ADMIN_EMAIL' || k === 'BETA_EMAIL') && typeof (v as { get?: unknown } | null)?.get === 'function'); if (!far.length) return vars;
  return { ...vars, ...Object.fromEntries(await Promise.all(far.map(async ([k, v]) => [k, await (v as { get(): Promise<string> }).get().catch(() => v)]))) };
}
export function firebaseNames(vars: object): Record<string, string> {
  const out: Record<string, string> = {}, all = Object.entries(vars).filter((x): x is [string, string] => typeof x[1] === 'string').map(([k, v]) => [k.trim().toUpperCase().replace(/[\s-]+/g, '_').replace(/^(?:VITE|NEXT_PUBLIC|REACT_APP|PUBLIC)_/, ''), clear(v), k] as const);
  for (const [name, accepts, shape] of NAMES) {
    const found = all.filter(([k, v]) => accepts.test(k) && !/SECRET|PRIVATE/.test(k) && shape.test(v)), best = found.find(([, , k]) => k === name) ?? found[0]; if (best) out[name] = best[1];
  }
  // O formato do App ID é só dele e o valor é público: serve com qualquer nome, se for do mesmo projeto e o único. Com dois aplicativos, escolher seria adivinhar.
  const apps = [...new Set(all.filter(([, v]) => /^1:\d+:web:[0-9a-f]+$/.test(v) && (!out.FIREBASE_PROJECT_NUMBER || v.split(':')[1] === out.FIREBASE_PROJECT_NUMBER)).map(([, v]) => v))]; if (apps.length === 1) out.FIREBASE_APP_ID ??= apps[0]!;
  const number = out.FIREBASE_APP_ID?.split(':')[1]; if (number) out.FIREBASE_PROJECT_NUMBER ??= number;
  const id = out.FIREBASE_AUTH_DOMAIN?.match(/^(.+)\.firebaseapp\.com$/)?.[1]; if (id) out.FIREBASE_PROJECT_ID ??= id; if (out.FIREBASE_PROJECT_ID && out.FIREBASE_WEB_API_KEY) out.FIREBASE_AUTH_DOMAIN ??= out.FIREBASE_PROJECT_ID + '.firebaseapp.com';
  return out;
}
const missed = new Map<string, number>();
/** Por que a última busca não serviu. */
export let appIdProblem: string | null = null;
/** O App ID é público e o Firebase o publica em cada projeto. Se a variável não chegou, a central lê de lá, confere que é do mesmo projeto e guarda por um dia. A variável, quando existe, vale mais. */
export async function withAppId(e: Env): Promise<Env> {
  const id = e.FIREBASE_PROJECT_ID, key = 'fb:app:' + id; if (e.FIREBASE_APP_ID || !id || !e.FIREBASE_WEB_API_KEY || (missed.get(id) ?? 0) > Date.now()) return e;
  const kept = await e.HOT?.get(key); if (kept) return { ...e, FIREBASE_APP_ID: kept };
  try {
    const r = await egress(`https://${id}.firebaseapp.com/__/firebase/init.json`, { timeoutMs: 4000 }), j = r.ok ? await r.json() as { projectId?: string; appId?: string } : (await r.body?.cancel(), {}), app = String(j.appId ?? '');
    if (j.projectId === id && /^1:\d+:web:[0-9a-f]+$/.test(app) && (!e.FIREBASE_PROJECT_NUMBER || app.split(':')[1] === e.FIREBASE_PROJECT_NUMBER)) { await e.HOT?.put(key, app, { expirationTtl: 86_400 }); return { ...e, FIREBASE_APP_ID: app }; }
    appIdProblem = !r.ok ? `o Firebase respondeu ${r.status}` : j.projectId !== id ? 'resposta de outro projeto' : app ? 'App ID de outro projeto' : 'o Firebase não publica o App ID deste projeto';
  } catch (x) { appIdProblem = 'sem resposta do Firebase: ' + (x as Error)?.name; }
  missed.set(id, Date.now() + 600_000); return e;
}
export interface WebConfig { firebase: { apiKey: string; authDomain: string; projectId: string; appId?: string; messagingSenderId?: string } | null; recaptcha_site_key: string | null }
/** O que a página de entrada precisa. O login do Google só usa chave, domínio e projeto; o App Check precisa também do aplicativo. Incompleto vale como desligado: o convite continua funcionando. */
export function webConfig(e: Partial<Record<'FIREBASE_WEB_API_KEY' | 'FIREBASE_AUTH_DOMAIN' | 'FIREBASE_PROJECT_ID' | 'FIREBASE_APP_ID' | 'FIREBASE_PROJECT_NUMBER' | 'RECAPTCHA_SITE_KEY', string>>): WebConfig {
  const { FIREBASE_WEB_API_KEY: apiKey, FIREBASE_AUTH_DOMAIN: authDomain, FIREBASE_PROJECT_ID: projectId, FIREBASE_APP_ID: appId, FIREBASE_PROJECT_NUMBER: messagingSenderId } = e, on = apiKey && authDomain && projectId;
  return { firebase: on ? { apiKey, authDomain, projectId, ...(appId ? { appId } : {}), ...(messagingSenderId ? { messagingSenderId } : {}) } : null, recaptcha_site_key: (on && appId && e.RECAPTCHA_SITE_KEY) || null };
}
