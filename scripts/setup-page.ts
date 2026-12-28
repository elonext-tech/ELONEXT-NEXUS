/** Gera docs/SETUP.md, apps/web/public/setup.html e setup.js a partir de apps/api/src/integrations.ts. Com um caminho, grava também a versão em arquivo único. */
import { readFileSync, writeFileSync } from 'node:fs';
import { INTEGRATIONS, SECRETS_PAGE } from '../apps/api/src/integrations.ts';
const at = (p: string) => new URL('../' + p, import.meta.url), esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const REPO = 'https://github.com/elonext-tech/ELONEXT-NEXUS', PUBLISH = REPO + '/actions/workflows/publicar.yml', CREATE = 'https://dash.cloudflare.com/?to=/:account/workers-and-pages/create', BUILD = 'npm ci && npm run build', DEPLOY = 'node scripts/deploy.ts --parcial', sql = readFileSync(at('infra/supabase/schema.sql'), 'utf8');
const OWN: Array<[string, string]> = [['INVITE_CODE', 'Convite que cada aparelho usa para se cadastrar.'], ['ADMIN_TOKEN', 'Segredo de entrada do painel. Guarde também no seu gerenciador de senhas.'], ['ADMIN_TOTP_SECRET', 'Semente do código de 6 dígitos. Abra no aplicativo autenticador antes de gravar.']];
const groups = (['obrigatório', 'recomendado', 'opcional', 'não usar'] as const).map((need) => [need, INTEGRATIONS.filter((i) => i.need === need)] as const);
const title = { obrigatório: 'Obrigatório', recomendado: 'Recomendado', opcional: 'Opcional', 'não usar': 'Contas que podem ficar paradas' };

const md = `# Configuração pelo celular

> Gerado por \`scripts/setup-page.ts\`. Não edite à mão.

Regras de segurança:
- Ordem: primeiro o token da Cloudflare e a publicação (etapa 5); só então existe o cofre onde ficam as outras chaves.
- Grave as chaves só no [cofre da central](${SECRETS_PAGE}): **Variables and Secrets**, **Add**, tipo **Secret**, **Deploy**. Depois de salvas, ninguém as lê de novo.
- Não envie chave por conversa, e-mail, captura de tela ou commit. Se uma vazar, revogue no painel do serviço e crie outra.
- Não informe cartão em nenhum serviço. Nada aqui precisa de plano pago.

## 1. Segredos da própria central

Gere pela página \`/setup.html\` ou num terminal:

| Nome | Para que serve | Como gerar |
| --- | --- | --- |
| \`INVITE_CODE\` | ${OWN[0]![1]} | \`openssl rand -hex 12\` |
| \`ADMIN_TOKEN\` | ${OWN[1]![1]} | \`openssl rand -hex 32\` |
| \`ADMIN_TOTP_SECRET\` | ${OWN[2]![1]} | \`openssl rand 20 \\| base32\` |

${groups.map(([need, list]) => `## ${need === 'obrigatório' ? '2. ' : need === 'recomendado' ? '3. ' : need === 'opcional' ? '4. ' : ''}${title[need]}\n\n${list.map((i) => `### ${i.label}\n\n${i.role}\n\n- **Painel:** <${i.panel}>${(i.links ?? []).map(([l, u]) => `\n- **${l}:** <${u}>`).join('')}\n- **Credenciais:** ${i.secrets.length ? i.secrets.map((s) => '`' + s + '`').join(', ') : 'nenhuma'}\n- **Custo:** ${i.free}\n\n${i.steps.map((s, n) => `${n + 1}. ${s}`).join('\n')}`).join('\n\n')}`).join('\n\n')}

## 5. Publicar e conferir

1. Aceite o [PR 1](${REPO}/pull/1): a Cloudflare publica a partir da \`main\`.
2. Abra [Criar Worker](${CREATE}), escolha **Import a repository** e autorize só o ELONEXT-NEXUS.
3. Preencha: nome \`elonext-nexus\`; build command \`${BUILD}\`; deploy command \`${DEPLOY}\`; desligue as montagens de outras branches.
4. Em variáveis de montagem, crie \`CLOUDFLARE_API_TOKEN\` com o token, marcada como secreta. Toque em **Deploy**.
5. Grave os segredos e chaves no cofre da central.
6. Entre em \`/admin\`, abra **Diagnóstico** e toque em **Testar** em cada serviço configurado.

São 3.000 minutos de montagem grátis por mês no plano Free. Os nomes dos botões podem variar um pouco no painel.

Outros caminhos: o formulário seguro do Claude, ou [Publicar homologação](${PUBLISH}) no GitHub, que hoje não inicia por cobrança na conta da organização.
`;

const card = (i: (typeof INTEGRATIONS)[number]) => `<details class="card" data-id="${i.id}"><summary><span>${esc(i.label)}</span><span class="state"></span></summary>
<p>${esc(i.role)}</p><p class="free">${esc(i.free)}</p>
<p class="links"><a class="button" href="${esc(i.panel)}" target="_blank" rel="noopener noreferrer">Abrir painel</a>${(i.links ?? []).map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(l)}</a>`).join('')}</p>
<ol>${i.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
${i.id === 'supabase' ? `<button type="button" data-copy="${esc(sql)}">Copiar o script do banco</button>` : ''}
${i.secrets.map((s) => `<div class="secret"><code>${s}</code><button type="button" data-copy="${s}">Copiar nome</button><a href="${SECRETS_PAGE}" target="_blank" rel="noopener noreferrer">Gravar na Cloudflare</a></div>`).join('')}
${i.need === 'não usar' ? '' : '<label class="done"><input type="checkbox"> Feito</label>'}</details>`;
const css = `:root{color-scheme:light dark;--bg:#F1F3F4;--surface:#FFF;--line:#D3D8DC;--text:#0C0F12;--soft:#4E565D;--accent:#1F6B55;--on:#FFF}@media(prefers-color-scheme:dark){:root{--bg:#0C0F12;--surface:#181D20;--line:#343940;--text:#DFE2E5;--soft:#9AA2A9;--accent:#55D6A2;--on:#0C0F12}}
:root[data-theme=dark]{color-scheme:dark;--bg:#0C0F12;--surface:#181D20;--line:#343940;--text:#DFE2E5;--soft:#9AA2A9;--accent:#55D6A2;--on:#0C0F12}:root[data-theme=light]{color-scheme:light;--bg:#F1F3F4;--surface:#FFF;--line:#D3D8DC;--text:#0C0F12;--soft:#4E565D;--accent:#1F6B55;--on:#FFF}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,sans-serif}main{max-width:680px;margin:0 auto;padding:24px 16px 64px}h1{font-size:26px;line-height:1.2;margin:0 0 8px;text-wrap:balance}h2{font-size:20px;margin:32px 0 12px}p{margin:8px 0}.free,.note{color:var(--soft);font-size:15px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;margin:0 0 8px;padding:0 16px}.card[open]{padding-bottom:16px}summary{display:flex;justify-content:space-between;gap:12px;align-items:center;min-height:56px;cursor:pointer;font-weight:600}.state{color:var(--accent);font-weight:400;font-size:15px}
a{color:var(--accent)}button,.button{display:inline-flex;align-items:center;min-height:48px;padding:0 16px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--text);font:inherit;cursor:pointer;text-decoration:none}.button{background:var(--accent);border-color:var(--accent);color:var(--on)}.links{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.secret{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;border-top:1px solid var(--line);padding:12px 0}.secret code{flex:1 1 100%}code{font-size:15px;overflow-wrap:anywhere}ol{padding-left:22px}li{margin:6px 0}.done{display:flex;align-items:center;gap:12px;min-height:48px}input[type=checkbox]{width:22px;height:22px;accent-color:var(--accent)}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}`;
const js = `const $=(q,r=document)=>[...r.querySelectorAll(q)];
const store={get(){try{return JSON.parse(localStorage.getItem('nexus-setup')||'{}')}catch{return{}}},set(v){try{localStorage.setItem('nexus-setup',JSON.stringify(v))}catch{}}};
const done=store.get();
function draw(){let n=0;const all=$('.card').filter(c=>c.querySelector('input'));for(const c of all){const on=!!done[c.dataset.id];c.querySelector('input').checked=on;c.querySelector('.state').textContent=on?'Feito':'';n+=on}document.getElementById('progress').textContent=n+' de '+all.length+' etapas marcadas neste aparelho'}
$('.card input').forEach(i=>i.addEventListener('change',()=>{done[i.closest('.card').dataset.id]=i.checked;store.set(done);draw()}));
async function copy(b,text){const old=b.textContent;try{await navigator.clipboard.writeText(text);b.textContent='Copiado'}catch{b.textContent='Não foi possível copiar'}setTimeout(()=>{b.textContent=old},2000)}
$('[data-copy]').forEach(b=>b.addEventListener('click',()=>copy(b,b.dataset.copy)));
const secret={};
const pick=(abc,n)=>{let s='';while(s.length<n){for(const x of crypto.getRandomValues(new Uint8Array(64)))if(x<256-256%abc.length&&s.length<n)s+=abc[x%abc.length]}return s};
document.getElementById('make').addEventListener('click',()=>{const abc='abcdefghijkmnpqrstuvwxyz23456789';secret.INVITE_CODE=pick(abc,20);secret.ADMIN_TOKEN=pick(abc,48);secret.ADMIN_TOTP_SECRET=pick('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',32);
document.getElementById('own').hidden=false;document.getElementById('otp').href='otpauth://totp/ELONEXT%20NEXUS?secret='+secret.ADMIN_TOTP_SECRET+'&issuer=ELONEXT';document.getElementById('make').textContent='Gerar outros'});
$('[data-secret]').forEach(b=>b.addEventListener('click',()=>copy(b,secret[b.dataset.secret]||'')));
draw();`;
const body = `<main><h1>Configurar as integrações</h1><p id="progress" class="note"></p>
<p>As chaves vão direto do painel de cada serviço para o cofre da central, na Cloudflare: Variables and Secrets, Add, tipo Secret. Não envie nenhuma por conversa, e-mail ou captura de tela. Nada aqui precisa de cartão.</p>
<h2>Ordem</h2><ol><li>Crie o token da Cloudflare.</li><li>Publique a central, abaixo. Só então existe o cofre dela.</li><li>Grave no cofre os três segredos e as chaves dos outros serviços.</li></ol>
<h2>Publicar a central</h2><details class="card" data-id="deploy"><summary><span>Montar pela Cloudflare</span><span class="state"></span></summary><p class="free">3.000 minutos de montagem grátis por mês no plano Free. Os nomes dos botões podem variar um pouco.</p><p class="links"><a class="button" href="${CREATE}" target="_blank" rel="noopener noreferrer">Criar Worker</a><a href="${REPO}/pull/1" target="_blank" rel="noopener noreferrer">PR 1</a></p><ol><li>Aceite o PR 1: a Cloudflare publica a partir da main.</li><li>Em Criar Worker, escolha Import a repository e autorize só o ELONEXT-NEXUS.</li><li>Cole o nome e os dois comandos abaixo. Desligue as montagens de outras branches.</li><li>Em variáveis de montagem, crie CLOUDFLARE_API_TOKEN com o token, marcada como secreta.</li><li>Toque em Deploy. O endereço aparece no fim.</li></ol>
${[['Nome', 'elonext-nexus'], ['Build command', BUILD], ['Deploy command', DEPLOY], ['Variável', 'CLOUDFLARE_API_TOKEN']].map(([l, v]) => `<div class="secret"><span class="note">${l}</span><code>${esc(v!)}</code><button type="button" data-copy="${esc(v!)}">Copiar</button></div>`).join('')}<label class="done"><input type="checkbox"> Feito</label></details>
<h2>Segredos da central</h2><details class="card" data-id="own" open><summary><span>Criar os três segredos</span><span class="state"></span></summary><p>São criados neste aparelho, não são enviados e somem quando a página fecha.</p><button type="button" id="make">Gerar segredos</button>
<div id="own" hidden>${OWN.map(([k, d]) => `<div class="secret"><code>${k}</code><span class="note">${esc(d)}</span><button type="button" data-copy="${k}">Copiar nome</button><button type="button" data-secret="${k}">Copiar valor</button>${k === 'ADMIN_TOTP_SECRET' ? '<a id="otp" href="#">Abrir no autenticador</a>' : ''}<a href="${SECRETS_PAGE}" target="_blank" rel="noopener noreferrer">Gravar na Cloudflare</a></div>`).join('')}</div><label class="done"><input type="checkbox"> Feito</label></details>
${groups.map(([need, list]) => `<h2>${title[need]}</h2>${list.map(card).join('')}`).join('')}
<h2>Conferir</h2><details class="card" data-id="publish"><summary><span>Testar cada serviço</span><span class="state"></span></summary><ol><li>Entre em /admin no endereço da central.</li><li>Abra Diagnóstico e toque em Testar em cada serviço configurado.</li></ol><label class="done"><input type="checkbox"> Feito</label></details></main>`;
const page = (style: string, script: string) => `<!DOCTYPE html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Configurar o ELONEXT NEXUS</title><meta name="claude:search" content="Assistente de configuração das integrações da central ELONEXT NEXUS. Lista cada serviço com link do painel, passos, nome da credencial e custo; gera segredos no próprio aparelho e marca etapas feitas.">${style}</head><body>${body}${script}</body></html>\n`;
writeFileSync(at('docs/SETUP.md'), md); writeFileSync(at('apps/web/public/setup.html'), page('<link rel="stylesheet" href="/setup.css">', '<script src="/setup.js"></script>')); writeFileSync(at('apps/web/public/setup.css'), css + '\n'); writeFileSync(at('apps/web/public/setup.js'), js + '\n');
if (process.argv[2]) writeFileSync(process.argv[2], page(`<style>${css}</style>`, `<script>${js}</script>`));
