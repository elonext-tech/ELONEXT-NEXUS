import '@nexus/design/site/fontes.css';
import 'virtual:tokens.css';
import './base.css';
import { NexusClient, NexusError, type WebConfig } from '@nexus/sdk-js';
import { initializeApp } from 'firebase/app';
import { ReCaptchaEnterpriseProvider, getToken, initializeAppCheck } from 'firebase/app-check';
import { GoogleAuthProvider, browserPopupRedirectResolver, inMemoryPersistence, initializeAuth, signInWithPopup, signOut } from 'firebase/auth';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Brand, Field, Loading } from './ui.tsx';
/**
 * Entrada pela Web: convite, código ou conta Google. É a única página com código do Google, e a única que o libera na política de segurança.
 * O login do Google vive só na memória e termina assim que a central o confere; o acesso continua no cookie da central, que a página não lê.
 */
const ERRORS: Record<string, string> = {
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere e tente de novo.', 'auth/network-request-failed': 'Sem conexão com o Google.', 'auth/unauthorized-domain': 'A entrada com Google não funciona neste endereço. Use o site oficial.',
  'auth/operation-not-allowed': 'A entrada com Google está desligada no momento.', 'auth/user-disabled': 'Esta conta foi desativada.', 'auth/too-many-requests': 'Muitas tentativas. Espere um pouco.',
};
const CANCELLED = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']);
const say = (x: unknown): string => { const code = (x as { code?: string })?.code ?? ''; return CANCELLED.has(code) ? '' : code.startsWith('auth/') ? ERRORS[code] ?? `O Google recusou a entrada (${code}).` : x instanceof NexusError ? x.message : 'Algo não funcionou. Tente de novo.'; };

function google(c: WebConfig) {
  if (!c.firebase) return null; const app = initializeApp(c.firebase);
  // App Check antes do login: assim o próprio Firebase também recebe a prova.
  const check = c.recaptcha_site_key ? initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(c.recaptcha_site_key), isTokenAutoRefreshEnabled: false }) : null, auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver }); auth.languageCode = 'pt-BR';
  return {
    /** Sem prova, segue sem ela: quem decide se é obrigatória é a central. */
    proof: async (): Promise<string> => check ? Promise.race([getToken(check).then((r) => r.token), new Promise<string>((ok) => setTimeout(ok, 8000, ''))]).catch(() => '') : '',
    login: async (): Promise<string> => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); const { user } = await signInWithPopup(auth, p); try { return await user.getIdToken(); } finally { await signOut(auth); } },
  };
}
type Google = ReturnType<typeof google>;

/** Porta do painel. Fica aqui porque só esta página libera o código do Google; a do painel continua fechada a ele. */
function Painel() {
  const [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), again = location.hash === '#adm-confirmar', [done, setDone] = useState(false), [ready, setReady] = useState(false);
  useEffect(() => { void g?.proof().then(() => setReady(true)); }, []);
  const enter = async () => { setBusy(true); setProblem(''); try { const id_token = await g!.login(), r = await fetch('/admin/v1/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id_token }) }); if (!r.ok) throw new NexusError(r.status, '', (await r.json().catch(() => ({}))).detail ?? 'A entrada foi recusada.');
    if (again) { new BroadcastChannel('nexus-adm').postMessage('ok'); setDone(true); close(); } else location.replace('/admin'); } catch (x) { setProblem(say(x)); } setBusy(false); };
  return <main><div class="column"><Brand title="ELONEXT NEXUS ADMIN" />{done ? <p role="status">Confirmado. Volte à aba do painel.</p> : <>{again && <p>Esta ação precisa de um login recente.</p>}{g ? <button type="button" class="google-login" disabled={busy || !ready} onClick={enter}>Entrar com Google</button> : <p class="danger" role="alert">A entrada com Google não está configurada.</p>}</>}{g && !done && (!ready || busy) && <Loading>{ready ? 'Continue na janela do Google.' : 'Preparando a entrada segura…'}</Loading>}{problem && <p class="danger" role="alert">{problem}</p>}</div></main>;
}
function Entrar({ client, g, account }: { client: NexusClient; g: Google; account: { google?: boolean } | null }) {
  const [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), [code, setCode] = useState(''), [linked, setLinked] = useState(!!account?.google), [ready, setReady] = useState(false);
  useEffect(() => { void g?.proof().then(() => setReady(true)); }, []);   // a prova vem antes do toque: esperar por ela depois faria o navegador bloquear a janela
  const run = async (f: () => Promise<void>) => { setBusy(true); setProblem(''); try { await f(); } catch (x) { setProblem(say(x)); } setBusy(false); }, home = () => location.assign('/app');
  const invite = (e: Event) => { e.preventDefault(); const v = code.trim(); void run(async () => { await client.register({ platform: 'web', ...(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}$/.test(v) ? { link_code: v } : { invite: v }) }); home(); }); };
  const withGoogle = () => run(async () => { const id_token = await g!.login(); if (account) { await client.linkGoogle(id_token); setLinked(true); } else { await client.register({ platform: 'web', id_token }); home(); } });
  const note = problem && <p class="danger" role="alert">{problem}</p>;
  if (account) return <main><div class="column"><Brand title="Conta Google" /><p role="status">{linked ? 'Conta vinculada. Em outro aparelho, entre com a mesma conta Google.' : 'Vincule para recuperar seus dados ao trocar de aparelho.'}</p>{!linked && g && <button type="button" class="google-login" disabled={busy || !ready} onClick={withGoogle}>Vincular conta Google</button>}{!linked && g && !ready && <Loading>Preparando a entrada segura…</Loading>}{note}<a href="/app#ajustes">Voltar</a></div></main>;
  return <main><form class="column" onSubmit={invite}><Brand title="ELONEXT" /><p>Entre na sua conta para continuar.</p>
    {g && <><div class="google-entry"><button type="button" class="google-login" disabled={busy || !ready} onClick={withGoogle}>Entrar com Google</button><p class="soft" role="status">{!ready ? 'Preparando a entrada segura…' : busy ? 'Continue na janela do Google.' : 'Sem senha e sem convite.'}</p></div><p class="entry-divider">ou use um convite ou código</p></>}{note}
    <Field label="Convite ou código"><input name="code" required autocomplete="off" autocapitalize="none" value={code} onInput={(e) => setCode(e.currentTarget.value)} /></Field><button class="primary" disabled={busy}>Entrar</button></form></main>;
}

const root = document.getElementById('app')!, plain = new NexusClient(), config = await plain.config().catch((): WebConfig => ({ firebase: null, recaptcha_site_key: null })), g = google(config);
const client = new NexusClient({ fetch: async (url, init) => { const token = init?.method === 'POST' && g ? await g.proof() : ''; return fetch(url, { ...init, headers: { ...init?.headers as Record<string, string>, ...(token ? { 'x-firebase-appcheck': token } : {}) } }); } });
function Page() {
  const [account, setAccount] = useState<{ google?: boolean } | null | undefined>(undefined); useEffect(() => { plain.account().then(setAccount, () => setAccount(null)); }, []);
  return account === undefined ? <main><div class="column"><Loading>Abrindo…</Loading></div></main> : <Entrar client={client} g={g} account={account} />;
}
render(/^#adm/.test(location.hash) ? <Painel /> : <Page />, root);
