# Planos gratuitos

Consultado em 28/12/2026 na documentação dos fornecedores, por busca e pelo Context7; várias páginas não abriram direto desta sessão. Planos mudam: confira no painel antes de publicar. Os limites da central ficam abaixo dos do fornecedor. Nenhuma conta foi acessada.

| Serviço | Uso | Franquia | Ao passar do limite | Cartão | Pausa por inatividade | Uso do conteúdo | Uso comercial e território |
|---|---|---|---|---|---|---|---|
| Cloudflare Workers | Central, site, painel | 100 mil pedidos/dia, 10 ms de CPU | Falha até o dia seguinte | Não | Não | Dados seus | Permitido |
| Cloudflare D1 | Fonte da verdade | 5 mi de linhas lidas e 100 mil gravadas/dia; 500 MB por banco, 5 GB no total | Falha, sem cobrar | Não | Não | Dados seus | Permitido |
| Cloudflare KV | Respostas quentes e versões do aplicativo (três por canal, cerca de 30 MB cada) | 100 mil leituras e 1 mil gravações/dia, 1 GB | Falha | Não | Não | Dados seus | Permitido |
| Cloudflare Workers AI | Modelo padrão | 10 mil neurônios/dia; a central para em 8 mil | Falha no plano Free | Não | Não | Não informado aqui; confira os termos | Licença de cada modelo |
| Cloudflare Vectorize | Não usado | Documentação divergente | | | | | |
| Groq | Perguntas difíceis | A documentação mostra 100 ou 1.000 pedidos/dia; a central usa 90 | Erro 429 | Não | Não | Confira os termos | Confira os termos |
| OpenRouter `:free` | Terceira opção | 50 pedidos/dia sem créditos, 20/minuto; a central usa 40 | Erro 429 | Não | Não | Alguns provedores treinam: só com autorização | Varia por modelo |
| Google Gemini | Imagem, desligado | Sem cobrança em projeto sem faturamento | Erro 429 | Não | Não | O Google usa para melhorar produtos: só com autorização | Europa, Reino Unido e Suíça exigem plano pago |
| Supabase | Cópia externa | 500 MB, 2 projetos, 5 GB de saída | Projeto restringido | Não | Uma semana; a cópia diária evita | Dados seus | Permitido |
| Firebase Auth | Login opcional | As fontes divergem: 50 mil por mês ou 3 mil por dia | Bloqueio no Spark | Não | Não | Dados seus | Permitido |
| reCAPTCHA Enterprise (App Check) | Prova do aplicativo em `/entrar` | 10 mil verificações por mês, somadas em toda a organização | Sem faturamento: erro até o mês seguinte. **Com faturamento: US$ 8 ao passar** | Não | Não | Dados seus | Permitido só sem faturamento no projeto |
| Turso | Reserva | 100 bancos, 5 GB, 500 mi de leituras e 10 mi de gravações/mês | Bloqueio com excedente desligado | Não | Não confirmado | Dados seus | Permitido |
| Neon | Não usado | 100 projetos, 1 GB | | | | | |
| Upstash | Não usado | 500 mil comandos/mês, 250 MB | | | | | |
| Claude, OpenAI, xAI, DeepSeek | Registrados e bloqueados | Sem franquia de API considerada | Não existe código que os chame | | | | |

"Permitido" resume o que as páginas de preço indicam. Não é parecer jurídico.

## Modelos autorizados

Só estes nomes exatos, em `apps/api/src/registry.ts`, com data e fonte: `@cf/google/gemma-4-26b-a4b-it` (texto e imagem), `@cf/meta/llama-3.1-8b-instruct-fp8-fast`, `@cf/mistralai/mistral-small-3.1-24b-instruct`, `@cf/qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `nvidia/nemotron-3-ultra-550b-a55b:free`, `google/gemma-4-26b-a4b-it:free`, `gemini-3.5-flash-lite`. O painel não aceita outro nome, nem teto acima do gratuito.

Os quatro primeiros rodam na própria Cloudflare e dividem a mesma cota de neurônios. Foram conferidos por chamada real, em português, em 29/12/2026. O Qwen gasta cerca de sete vezes mais que o Gemma e por isso fica por último.

## Quanto cabe por dia

O teto global é de 4.500 perguntas por dia. Contas, comandos e respostas já guardadas no aparelho não gastam nada.

## Fontes

[reCAPTCHA](https://docs.cloud.google.com/recaptcha/docs/billing-information), [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/limits/), [limite do D1 gratuito](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Vectorize](https://developers.cloudflare.com/vectorize/platform/limits/), [Groq](https://console.groq.com/docs/rate-limits), [OpenRouter](https://openrouter.ai/docs/faq), [Gemini](https://ai.google.dev/gemini-api/terms), [Supabase](https://supabase.com/pricing), [pausa do Supabase](https://supabase.com/kb/faqs/platform/free-project-pausing), [Firebase](https://firebase.google.com/pricing), [Turso](https://turso.tech/pricing), [Neon](https://neon.com/faqs/free-plan-limits-and-quotas), [Upstash](https://upstash.com/pricing/redis).
