# Configuração pelo celular

> Gerado por `scripts/setup-page.ts`. Não edite à mão.

Regras de segurança:
- Ordem: primeiro o token da Cloudflare e a publicação (etapa 5); só então existe o cofre onde ficam as outras chaves.
- Grave as chaves só no [cofre da central](https://dash.cloudflare.com/?to=/:account/workers/services/view/elonext-nexus/production/settings): **Variables and Secrets**, **Add**, tipo **Secret**, **Deploy**. Depois de salvas, ninguém as lê de novo.
- Não envie chave por conversa, e-mail, captura de tela ou commit. Se uma vazar, revogue no painel do serviço e crie outra.
- Não informe cartão em nenhum serviço. Nada aqui precisa de plano pago.

## 1. Segredos da própria central

Gere num terminal:

| Nome | Para que serve | Como gerar |
| --- | --- | --- |
| `INVITE_CODE` | Convite que cada aparelho usa para se cadastrar. | `openssl rand -hex 12` |
| `ADMIN_TOKEN` | Segredo de entrada do painel. Guarde também no seu gerenciador de senhas. | `openssl rand -hex 32` |
| `ADMIN_TOTP_SECRET` | Semente do código de 6 dígitos. Abra no aplicativo autenticador antes de gravar. | `openssl rand 20 \| base32` |

## 2. Obrigatório

### Cloudflare (Workers, D1 e KV)

Hospeda a central e guarda os dados: é a única fonte da verdade.

- **Painel:** <https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_kv_storage%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&accountId=%2A&zoneId=all&name=ELONEXT%20NEXUS>
- **Credenciais:** nenhuma
- **Custo:** Plano Workers Free: ao passar do limite, os pedidos falham até o dia seguinte e nada é cobrado. Não assine o Workers Paid.

1. Abra o painel: as permissões já vêm preenchidas. Confira se aparecem Workers Scripts, Workers KV Storage e D1.
2. Em Account Resources, escolha só a sua conta. Toque em Continue to summary e em Create Token.
3. Copie o token. Ele será colado na própria Cloudflare, como variável de montagem secreta, ou no formulário seguro do Claude. Nunca na conversa.
4. O banco e o KV são criados sozinhos na primeira publicação.

### Cloudflare KV

Guarda as respostas mais pedidas perto de quem pergunta.

- **Painel:** <https://dash.cloudflare.com/?to=/:account/workers/kv/namespaces>
- **Credenciais:** nenhuma
- **Custo:** Incluído no Workers Free: 1.000 gravações por dia; a central só grava o que já foi pedido várias vezes.

1. Nada a fazer: é criado na primeira publicação.

## 3. Recomendado

### Cloudflare Workers AI

Modelo padrão da central, na própria borda, sem chave extra.

- **Painel:** <https://dash.cloudflare.com/?to=/:account/ai/workers-ai>
- **Credenciais:** nenhuma
- **Custo:** Cota diária gratuita de neurônios. No Workers Free, o excedente falha em vez de ser cobrado. A central para antes, em 8.000.

1. Nada a fazer: é ligado junto com a publicação.

### Groq

Modelo maior, para perguntas difíceis.

- **Painel:** <https://console.groq.com/keys>
- **Conferir o plano:** <https://console.groq.com/settings/billing/plans>
- **Seus limites:** <https://console.groq.com/settings/limits>
- **Credenciais:** `GROQ_API_KEY`
- **Custo:** Plano Free sem cartão: acima do limite responde 429. Não mude para o Developer, que é cobrado.

1. Toque em Create API Key, com o nome elonext-nexus.
2. Copie a chave, que aparece uma vez só, e grave como GROQ_API_KEY.

### Supabase

Cópia do conhecimento coletivo fora da Cloudflare. Não recebe dado pessoal.

- **Painel:** <https://supabase.com/dashboard/project/_/sql/new>
- **Script do banco:** <https://github.com/elonext-tech/ELONEXT-NEXUS/blob/main/infra/supabase/schema.sql>
- **Project URL:** <https://supabase.com/dashboard/project/_/settings/api>
- **API Keys:** <https://supabase.com/dashboard/project/_/settings/api-keys>
- **Credenciais:** `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`
- **Custo:** Plano Free sem cartão: ao passar do limite, o projeto é restringido. Pausa após uma semana parado; a cópia diária evita isso.

1. Crie o projeto elonext-nexus, se ainda não existe.
2. No SQL Editor, cole o conteúdo de infra/supabase/schema.sql e toque em Run.
3. Em Data API, copie a Project URL e grave como SUPABASE_URL.
4. Em API Keys, crie ou copie uma Secret key e grave como SUPABASE_SERVICE_KEY. Nunca use essa chave em aplicativo.

## 4. Opcional

### Firebase

Login com conta Google, para recuperar os dados ao trocar de aparelho. O cadastro por convite funciona sem ele.

- **Painel:** <https://console.firebase.google.com/project/_/authentication/providers>
- **ID do projeto:** <https://console.firebase.google.com/project/_/settings/general>
- **Credenciais:** `FIREBASE_PROJECT_ID`
- **Custo:** Plano Spark, sem cartão. Não mude para o Blaze. O reCAPTCHA dá 10 mil verificações por mês e só para sozinho sem faturamento no projeto.

1. Crie o projeto elonext-nexus no plano Spark.
2. Em Authentication, ative o provedor Google.
3. Em Configurações do projeto, copie o ID do projeto e grave como FIREBASE_PROJECT_ID.
4. Para o login na Web, grave também FIREBASE_WEB_API_KEY, FIREBASE_APP_ID e RECAPTCHA_SITE_KEY. São valores públicos.
5. Em Authentication, Settings, autorize o domínio público, `elonext-nexus.pages.dev`, e mantenha os que já estão na lista.

### Turso

Banco de reserva, com o mesmo esquema, para quando a Cloudflare falhar.

- **Painel:** <https://app.turso.tech/>
- **Credenciais:** `TURSO_URL`, `TURSO_TOKEN`
- **Custo:** Plano Free sem cartão. Deixe os excedentes (overages) desligados.

1. Crie o banco elonext-nexus.
2. Em Connect, copie a URL e grave como TURSO_URL.
3. Crie um token de leitura e escrita e grave como TURSO_TOKEN.

### OpenRouter

Terceira opção de modelo, só com os modelos gratuitos da lista autorizada.

- **Painel:** <https://openrouter.ai/settings/keys>
- **Credenciais:** `OPENROUTER_API_KEY`
- **Custo:** Sem créditos comprados: 50 pedidos por dia. A central recusa a chave se a conta tiver comprado créditos.

1. Se o cadastro continuar com problema, pule: nada depende dele.
2. Crie a chave elonext-nexus com limite de crédito 0 e grave como OPENROUTER_API_KEY.
3. Se o diagnóstico disser que a conta não permite os modelos gratuitos, decida em openrouter.ai/settings/privacy. Permitir significa que alguns provedores gratuitos podem treinar com o que recebem; a central só manda para eles perguntas sem dado pessoal, de quem autorizou. Sem permitir, o OpenRouter fica parado e os outros seguem.

### Google Gemini

Análise de imagens. Fica desligado até você ligar no painel.

- **Painel:** <https://aistudio.google.com/apikey>
- **Conferir faturamento:** <https://aistudio.google.com/usage>
- **Credenciais:** `GEMINI_API_KEY`
- **Custo:** Só é gratuito em projeto sem faturamento. A central não consegue ver se há faturamento: confira antes de ligar. O Google pode usar o conteúdo da cota gratuita.

1. Crie a chave num projeto novo, que mostre Free tier na lista. Não use o projeto do Firebase se ele estiver no Blaze.
2. Grave como GEMINI_API_KEY.
3. Depois de conferir o Free tier, ligue o Gemini no painel da central.

## Contas que podem ficar paradas

### Neon

Postgres repetiria o papel do Supabase. Fica de fora para haver uma só cópia.

- **Painel:** <https://console.neon.tech/>
- **Credenciais:** nenhuma
- **Custo:** Plano Free sem cobrança. A conta pode ficar parada.

1. Nada a fazer.

### Upstash

Redis repetiria o papel do KV e do D1. Fica de fora para reduzir pontos de falha.

- **Painel:** <https://console.upstash.com/>
- **Credenciais:** nenhuma
- **Custo:** Plano Free sem cobrança. A conta pode ficar parada.

1. Nada a fazer.

## 5. Publicar e conferir

1. Aceite o [PR 1](https://github.com/elonext-tech/ELONEXT-NEXUS/pull/1): a Cloudflare publica a partir da `main`.
2. Abra [Criar Worker](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create), escolha **Import a repository** e autorize só o ELONEXT-NEXUS.
3. Preencha: nome `elonext-nexus`; build command `npm ci && npm run build`; deploy command `node scripts/deploy.ts --parcial`; desligue as montagens de outras branches.
4. Em variáveis de montagem, crie `CLOUDFLARE_API_TOKEN` com o token, marcada como secreta. Toque em **Deploy**.
5. Grave os segredos e chaves no cofre da central.
6. Entre em `/admin`, abra **Diagnóstico** e toque em **Testar** em cada serviço configurado.

São 3.000 minutos de montagem grátis por mês no plano Free. Os nomes dos botões podem variar um pouco no painel.

Outros caminhos: o formulário seguro do Claude, ou [Publicar homologação](https://github.com/elonext-tech/ELONEXT-NEXUS/actions/workflows/publicar.yml) no GitHub, que hoje não inicia por cobrança na conta da organização.

## Windows: Loja e assinatura

O aviso "O Windows protegeu o computador" aparece porque o instalador baixado da internet não tem assinatura digital nem histórico de uso. O caminho sem custo é a Microsoft Store: lá o pacote é assinado pela Microsoft.

1. Crie a conta de desenvolvedor individual em https://storedeveloper.microsoft.com. A Microsoft pede documento e selfie, e não cobra.
2. No Partner Center, reserve o nome ELONEXT e abra Identidade do produto.
3. No GitHub, em Settings, Secrets and variables, Actions, aba Variables, crie `LOJA_NOME` (Package/Identity/Name), `LOJA_EDITOR` (Package/Identity/Publisher, começa com `CN=`) e `LOJA_EDITOR_NOME` (PublisherDisplayName).
4. Rode "Versão para computador". O arquivo `loja` traz o `ELONEXT.msix` para enviar no Partner Center.

O instalador do site (`ELONEXT.exe`) só é entregue com assinatura digital válida. Com um certificado de assinatura de código, crie em Settings, Environments o ambiente `assinatura`, limitado aos ramos `main` e `homologacao` e com a sua aprovação, e guarde nele os segredos `ASSINATURA_PFX` e `ASSINATURA_SENHA`. Não os crie como segredos do repositório: qualquer ramo poderia lê-los. A variável `ASSINATURA_EDITOR` é do repositório. Mesmo assinado, um instalador novo ainda pode mostrar o aviso até ganhar histórico. O `ELONEXT-TESTE.exe` é outro programa, com pasta e dados próprios, e só sai para aparelhos ligados a uma conta.
