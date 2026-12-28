# Segurança e privacidade

## Proteções e a prova de cada uma

| Risco | Proteção | Prova |
|---|---|---|
| Acesso indevido | Cadastro por convite, credencial por aparelho guardada só como resumo, revogação | `account.test.ts` |
| Conta de outra pessoa | Toda consulta pessoal filtra pela conta | `account.test.ts` |
| Painel | Segredo longo, código de 6 dígitos sem reuso, sessão de 1 hora, limite de tentativas, tudo registrado | `account.test.ts` |
| Roubo da credencial por script | Cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`; política de conteúdo sem código externo | `e2e.mjs` |
| CSRF | Conferência de origem em toda escrita por cookie | `account.test.ts` |
| Texto malicioso em nota ou fonte | A interface escreve texto, nunca HTML | `e2e.mjs`, com uma nota contendo HTML |
| Ordem embutida em fonte (injeção) | Detecção, quarentena e fonte tratada como dado | `core.test.ts`, `account.test.ts` |
| Saída para endereço livre (SSRF) | Só os hosts listados em `http.ts` | `units.test.ts` |
| Dado pessoal no conhecimento coletivo | Filtro na pergunta, no item e na resposta; contribuição só com autorização | `core.test.ts`, `ask.test.ts` |
| Dado pessoal em provedor que treina | Bloqueado mesmo com autorização | `providers.test.ts` |
| Gasto | Lista de modelos, teto diário, desligamento se houver custo, pagos sem adaptador | `providers.test.ts`, `diagnostics.test.ts` |
| Dado pessoal no cache do navegador | O service worker guarda só a casca do aplicativo | `e2e.mjs` |
| Comando perigoso no computador | Lista fechada validada em Rust, sem shell; nenhum plugin exposto à página | `commands.rs`, `apps/desktop/e2e.mjs` |
| Arquivo fora da pasta autorizada | Caminho real conferido na hora de abrir; executáveis recusados | `files.rs` |
| Chave no repositório | Segredos só no cofre do Worker, ou no do GitHub se ele for usado; a publicação não imprime valor | `deploy.test.ts` |
| Dependência ou ação trocada | Lockfiles e ações presas por commit | `deploy.test.ts` |

## Limites conhecidos

- O filtro de dado pessoal usa padrões. Pega CPF, cartão, telefone, e-mail e parecidos; pode deixar passar um nome próprio numa frase incomum. Por isso contribuir vem desligado.
- Não há cifra de ponta a ponta: quem administra a conta Cloudflare consegue ler a memória sincronizada. Conversas só sincronizam se a pessoa ligar.
- O endereço `workers.dev` é acessível na internet. A tela de entrada aparece para quem tiver o endereço, mas nada funciona sem convite.
- `/v1/homologation` é público por sete dias depois de cada roteiro. Mostra estado, tempo e cota dos serviços; nunca segredo, conta ou texto de pessoa. Não aceita comando: só o agendador da Cloudflare avança o roteiro.
- Ao pedir imagens, o aparelho busca a miniatura direto na Wikimedia, que vê o endereço de rede da pessoa, mas não a página de origem.
- Reconhecimento de voz do navegador pode enviar o áudio ao fabricante. A tela avisa.
- Instaladores do computador saem sem assinatura; Windows e macOS vão alertar.
- Não houve teste de invasão externo.

## Se algo vazar

Veja "Chave vazada" em [docs/RECOVERY.md](docs/RECOVERY.md). Aparelho perdido: Ajustes, Aparelhos, Retirar.
