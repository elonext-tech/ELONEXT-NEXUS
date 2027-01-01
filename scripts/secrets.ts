/** Procura credenciais. Uso: node scripts/secrets.ts [--staged | pasta]. Diz arquivo, linha e tipo; nunca mostra o valor. Roda antes de cada commit (.githooks/pre-commit). */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const FILES = /(?:^|\/)(?:keystore\.properties|\.dev\.vars|\.secrets\.json|service-?account[\w-]*\.json|google-services\.json|id_(?:rsa|ed25519))$|\.(?:jks|keystore|p12|pfx|key)$|(?:^|\/)\.env(?!\.example)[\w.]*$/i;
// AWS: Yelp/detect-secrets (Apache-2.0); npm, Hugging Face e Stripe: gitleaks (MIT). Adaptados; ver THIRD_PARTY_NOTICES.md.
const RULES: Array<[string, RegExp]> = [
  ['chave privada', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/], ['Groq', /\bgsk_[A-Za-z0-9]{20,}/], ['GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,})/], ['Google', /\bAIza[\w-]{33,}/], ['Supabase', /\bsb_secret_[\w-]{16,}/],
  ['OpenAI, OpenRouter ou Anthropic', /\bsk-(?:proj-|or-v1-|ant-)?[A-Za-z0-9_-]{24,}/], ['AWS', /\b(?:A3T[A-Z0-9]|ABIA|ACCA|AKIA|ASIA)[A-Z0-9]{16}\b/], ['Slack', /\bxox[abprs]-[\w-]{10,}/], ['JWT', /\beyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{20,}/], ['npm', /\bnpm_[A-Za-z0-9]{36}\b/], ['Hugging Face', /\bhf_[A-Za-z]{34}\b/], ['Stripe', /\b[sr]k_(?:test|live|prod)_[A-Za-z0-9]{10,99}\b/], ['credencial do NEXUS', /\bnx[dap]_[\w-]{40,}/],
  ['identidade pessoal', /\b(?:const\s+)?(?:OWNER|TESTER)\s*=\s*['"][a-f0-9]{64}['"]/i],
  ['valor de segredo do NEXUS', /\b(?:CLOUDFLARE_API_TOKEN|ADMIN_TOKEN|ADMIN_TOTP_SECRET|SUPABASE_SERVICE_KEY|TURSO_TOKEN)\s*=\s*["']?[A-Za-z0-9_-]{16,}/],
];
export function findSecrets(file: string, text: string): string[] {
  const out = FILES.test(file) ? [`${file}: arquivo de credencial`] : [];
  const fixture = /(?:^|\/)(?:tests?|fixtures)(?:\/|$)|\.test\.[cm]?[jt]sx?$/.test(file);
  text.split('\n').forEach((line, i) => {
    for (const [kind, re] of RULES) if (re.test(line)) out.push(`${file}:${i + 1}: ${kind}`);
    if (!fixture && /\b[A-Za-z0-9._+%-]+@(?:gmail|hotmail|outlook|yahoo)\.[A-Za-z]{2,}\b/i.test(line)) out.push(`${file}:${i + 1}: e-mail pessoal`);
  }); return out;
}
if (process.argv[1] === import.meta.filename) {
  const arg = process.argv[2], git = (...a: string[]) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }), staged = arg === '--staged';
  const files = staged ? git('diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR').split('\0') : arg ? readdirSync(arg, { recursive: true, withFileTypes: true }).filter((x) => x.isFile()).map((x) => join(x.parentPath, x.name)) : git('ls-files', '-z').split('\0');
  const bad = files.filter(Boolean).flatMap((f) => { try { return findSecrets(f, staged ? git('show', ':' + f) : readFileSync(f, 'utf8')); } catch (x) { if ((x as NodeJS.ErrnoException).code !== 'ENOENT' && (x as NodeJS.ErrnoException).code !== 'EISDIR') throw x; return findSecrets(f, ''); } });
  if (staged) for (const who of ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT']) {
    const ident = git('var', who);
    if (/<[^<>]+@(?:gmail|hotmail|outlook|yahoo)\.[A-Za-z]{2,}>/i.test(ident)) bad.push(who + ': configure um endereço de commit profissional ou noreply');
  }
  if (bad.length) { console.error('Credencial encontrada; nada foi enviado:\n' + bad.join('\n')); process.exitCode = 1; } else console.log(`${files.filter(Boolean).length} arquivos sem credencial`);
}
