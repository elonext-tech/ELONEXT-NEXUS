# Segurança e privacidade

## Proteções e a prova de cada uma

| Risco | Proteção | Prova |
|---|---|---|
| Acesso indevido | Entrada com Google ou convite, credencial por aparelho guardada só como resumo, revogação | `account.test.ts` |
| Conta de outra pessoa | Toda consulta pessoal filtra pela conta | `account.test.ts` |
| Painel | Só a conta Google do proprietário, com e-mail verificado e UID fixo; entrada por segredo e código fechada, só para emergência; sessão de 1 hora, limite de tentativas, tudo registrado | `account.test.ts` |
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
| Sessão do painel roubada | Exportar, restaurar, publicar e mudar ajustes pedem um código novo depois de cinco minutos; "Sair de todos" encerra as outras | `security.test.ts`, `e2e.mjs` |
| Registro de alterações adulterado | O banco recusa mudar ou apagar | `security.test.ts` |
| Rajada e contas em massa | Freio por endereço e aparelho antes do banco; teto de contas novas por dia | `security.test.ts` |
| Arquivo disfarçado | O conteúdo decide o tipo; só texto, PNG, JPEG e WebP | `security.test.ts` |
| Login do Firebase roubado | Só entra ou vincula com login de até dez minutos; o Google confirma se a conta foi desativada ou a sessão revogada | `security.test.ts`, `firebase.test.ts` |
| Código do Google na página | Só `/entrar` o carrega. O login vive na memória e termina ao ser conferido; a sessão é o cookie HttpOnly da central | `entrar.mjs` |
| Diagnóstico exposto | Rotas do painel fora do contrato público. A homologação fecha um dia depois da última prova; `homologation.public` manda mais | `security.test.ts` |
| Dependência ou ação trocada | Lockfiles e ações presas por commit | `deploy.test.ts` |

Os 80 critérios, com situação e prova, estão em [SECURITY_REPORT.md](SECURITY_REPORT.md).

## Por quanto tempo os dados ficam

| Dado | Prazo |
|---|---|
| Aparelho sem uso | 365 dias |
| Conta sem login, sem aparelho e sem código pendente, com memória e avaliações | Apagada na manutenção diária |
| Conta com login do Firebase | Até a pessoa apagar |
| Incidentes | 1 ano |
| Sessão do painel | 1 hora |

## Limites conhecidos

- O filtro de dado pessoal usa padrões. Pega CPF, cartão, telefone, e-mail e parecidos; pode deixar passar um nome próprio numa frase incomum. Por isso contribuir vem desligado.
- Não há cifra de ponta a ponta: quem administra a conta Cloudflare consegue ler a memória sincronizada. Conversas só sincronizam se a pessoa ligar.
- O endereço `workers.dev` é acessível na internet. A tela de entrada aparece para quem tiver o endereço, mas nada funciona sem entrar com Google ou convite. Cadastro público com Google é uma chave do painel.
- O freio de rajada é aproximado: cada servidor da Cloudflare conta o seu. Os tetos diários são exatos.
- Três contas do mesmo convite conseguem pôr um conhecimento em quarentena. É reversível no painel.
- O registro de alterações é protegido contra a central, não contra quem administra a conta Cloudflare.
- Ao pedir imagens, o aparelho busca a miniatura direto na Wikimedia, que vê o endereço de rede da pessoa, mas não a página de origem.
- Reconhecimento de voz do navegador pode enviar o áudio ao fabricante. A tela avisa.
- Instaladores do computador saem sem assinatura; Windows e macOS vão alertar.
- Não houve teste de invasão externo.

## Se algo vazar

Veja "Chave vazada" em [docs/RECOVERY.md](docs/RECOVERY.md). Aparelho perdido: Ajustes, Aparelhos, Retirar.
