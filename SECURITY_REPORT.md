# Relatório de segurança: ELONEXT Security Shield

28/12/2026. Escopo: este repositório e o POCO (branch do PR 3, `c290102d`, só leitura). Não houve teste de invasão externo, e nada foi testado em aparelho físico. Este relatório não declara segurança total.

As proteções deste relatório estão publicadas desde o PR 3. As do PR 8 também.

## Resumo

Nenhuma vulnerabilidade crítica ou alta foi comprovada. As quatro médias e as sete baixas deste repositório foram corrigidas, com teste que falhava antes e passa agora.

| Situação | Critérios |
|---|---|
| Atendido | 60 |
| Parcial | 15 |
| Pendente | 5 |

A homologação real da central, com credenciais de verdade, terminou: resultados em [TEST_REPORT.md](TEST_REPORT.md), seção 4.

## Vulnerabilidades encontradas

| Nº | Gravidade | Achado | Situação |
|---|---|---|---|
| V1 | Média | Uma sessão do painel roubada podia exportar, restaurar, publicar ou desligar proteções durante uma hora, sem novo código | Corrigido: código de 6 dígitos a cada cinco minutos |
| V2 | Média | Um login do Firebase antigo, mas ainda válido, servia para vincular uma conta. Conta desativada ou sessão revogada também passavam | Corrigido: login de até dez minutos. A consulta de revogação exige `FIREBASE_WEB_API_KEY` |
| V3 | Média | Um convite vazado criava contas sem teto diário | Corrigido: 50 por dia, ajustável no painel |
| V4 | Média | Um só endereço podia gastar a cota gratuita do banco, porque todo pedido chegava ao D1 | Corrigido: freio por endereço e por aparelho antes do banco. É aproximado |
| V5 | Baixa | O registro de alterações podia ser reescrito ou apagado pela própria central | Corrigido: o banco recusa |
| V6 | Baixa | O resultado da homologação e a lista de rotas do painel eram públicos, sem segredo neles | Corrigido: rotas do painel fora do contrato público; a homologação fecha um dia depois da última prova |
| V7 | Baixa | O tipo do anexo era aceito como declarado | Corrigido: os primeiros bytes decidem |
| V8 | Baixa | O nome do arquivo ia ao provedor sem filtro de dado pessoal | Corrigido |
| V9 | Baixa | Uma chave de assinatura inventada fazia a central buscar as chaves do Google a cada pedido | Corrigido: no máximo uma busca por minuto |
| V10 | Baixa | A credencial de um aparelho abandonado nunca vencia | Corrigido: 365 dias sem uso |
| V11 | Baixa | Milhares de algarismos ou pontos seguidos gastavam até 72 ms de processador, e o plano gratuito dá 10 ms. Só o próprio pedido falhava | Corrigido: limite antes das expressões |
| P1 | Baixa | POCO: R8 desligado (`minifyEnabled = false`) | Recomendação ao agente do POCO |
| P2 | Baixa | POCO: outro aplicativo em primeiro plano pode colocar texto na conversa por `ShareEntry`, sem confirmação. O texto é filtrado, cortado, vence em dez minutos e não executa nada | Recomendação: mostrar e confirmar |
| P3 | Baixa | POCO: `health()`, `status()` e `contract()` da ponte respondem a cliente ainda não aprovado, e revelam os modelos instalados | Recomendação: exigir aprovação |

Informativo: o `Cargo.lock` cita `zbus` 4.4.0, com o aviso RUSTSEC-2026-0724 (negação de serviço local). `cargo tree --target all` mostra que ele não é compilado em nenhum sistema. O OSV-Scanner também cita `zvariant` e `zbus_names`, sem manutenção, sem falha conhecida; vêm do Tauri.

## Conferência do PR 8

| O quê | Resultado |
|---|---|
| Segredos no que chega ao cliente: HTML, JavaScript, service worker e respostas públicas do site no ar | Nenhum. Os mapas de código respondem 404 |
| Arquivos internos no site no ar (`.env`, `.dev.vars`, `.git/config`, `wrangler.jsonc`) | 404 |
| Histórico Git, Gitleaks em 24 commits | Um alerta: valor fictício de `security.test.ts` |
| APK | Este repositório não gera APK. O adaptador não carrega chave; o APK do POCO não foi analisado |
| XSS no Markdown | Texto vira elemento, nunca HTML; só `https` vira link. Provado no Chromium com `<img onerror>` e `javascript:` |
| Rotas de revisão | Só com sessão do painel; decidir exige o código recente. Aparelho recebe 401 |
| Abuso da avaliação | Achado e corrigido nesta revisão: uma conta podia contestar qualquer pergunta para todos, e trocar a pergunta mostrada ao administrador |
| Dado pessoal na revisão | Pergunta ou resposta com dado pessoal não entra; a fila não guarda a conta |
| Texto malicioso contra as regras novas | Nada acima de 20 ms com 4.000 caracteres repetidos |
| `npm audit` | 0 vulnerabilidades conhecidas. O OSV-Scanner não rodou: o servidor dele é bloqueado aqui |

## Conferência da operação final

| Risco | Proteção | Prova |
|---|---|---|
| APK adulterado ou de outra chave no canal oficial | Certificado lido do arquivo e comparado com o oficial; publicação exige login recente do proprietário | Testes de recusa e ponta a ponta |
| Rebaixar para versão antiga | A versão precisa ser maior, conferida na mesma instrução que publica | Teste |
| Arquivo trocado no caminho | O aparelho confere tamanho e soma; o endereço da central é o único aceito, para a credencial não ir a outro servidor | SDK Java |
| Duas execuções do mesmo pedido | Um executor por vez, id do cliente e credencial de dois minutos | Pedidos simultâneos |
| Conta alheia ver ou cancelar um pedido | Toda consulta leva a conta | Teste |
| Comando livre vindo de outro aparelho | Lista fechada; na Web e no computador, executar exige um toque | Teste |
| Dado pessoal no diagnóstico | Só códigos e números; o painel não vê a conta | Teste |

| Visita ou chamada por `http://` | Achado em 29/12/2026 na central publicada: as páginas abriam sem cifra e sem HSTS. Agora mandam HSTS e passam para https; a API responde 308 | Teste e navegador; na central, depois da publicação |

Limite: quem controlar a conta Google do proprietário pode publicar, mas só um APK assinado com a chave oficial, que não está na central.

## Portão de pré-lançamento: 30 requisitos

29/12/2026. Vale para a central, a Web, o computador e o POCO na branch de voz. **Aprovado** aqui quer dizer provado por teste automático, leitura do código ou consulta ao serviço real, como está escrito. Nada é homologação em celular, e este quadro não declara o produto seguro.

Resultado: 21 aprovados, 4 corrigidos, 3 pendentes, 2 não aplicáveis. Os corrigidos só valem na central depois de publicados. Repetido agora: 2, 4 (Firebase), 8, 19, 20, 21, 25, 29 e 30. O resto não mudou desde a última prova.

| Nº | Requisito | Antes e falha encontrada | Gravidade | Correção | Teste e evidência | Situação |
|---|---|---|---|---|---|---|
| 1 | Chaves de API só no servidor | Já estavam no cofre do Worker. Sem falha | | | `secrets.ts` na suíte; a API da Cloudflare mostra os segredos só como `secret_text` | Aprovado |
| 2 | Histórico do Git | Sem segredo real | | | Gitleaks 8.28.0: 54 commits aqui, 1 marcação (valor fictício de teste); 235 no POCO, 580 marcações em nomes de teste, hashes e evidências | Aprovado |
| 3 | Trocar credencial comprometida | Nenhuma comprometida foi encontrada | | Nada foi trocado | Requisitos 2 e 29 | Não aplicável |
| 4 | Acesso direto ao banco | D1 e KV não têm endereço público | | | Leitura anônima real no Firestore: 403. Storage: não existe. Realtime Database: não verificado, endereço bloqueado neste ambiente | Aprovado |
| 5 | Isolamento por usuário | Toda consulta pessoal leva a conta. O Firebase só faz login; não guarda dado | | | `account.test.ts`; regras do Firebase negam tudo, 21 de 21 no emulador oficial | Aprovado |
| 6 | Cifra | HTTPS e AES-256 em repouso no D1; credencial guardada só como resumo; Android usa o Keystore | | | Leitura do código. Não há cifra de ponta a ponta | Aprovado |
| 7 | Autenticação e autorização no servidor | Sem falha | | | `security.test.ts` testa toda rota do painel com credencial de aparelho | Aprovado |
| 8 | Registros sem dado pessoal | O registro automático da Cloudflare guardava IP, cidade, coordenadas aproximadas e CEP em 10% dos acessos. Credencial e cookie já saíam mascarados. Só quem administra a conta Cloudflare via | Média | `invocation_logs` desligado e endereço sem parâmetros; ficam só os erros da central | Consulta aos registros reais, lendo só nomes de campos; teste que falhava antes | Corrigido, falta publicar |
| 9 | Campos adulterados e privilégio | Contrato fechado recusa campo a mais; conta não tem papel | | | `account`, `security` | Aprovado |
| 10 | Cookies e sessões | `__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`; painel dura uma hora | | | `e2e.mjs` | Aprovado |
| 11 | Hash de senhas | Não existe senha própria; o login é do Google | | | Leitura do código | Não aplicável |
| 12 | Limite de tentativas e de uso | Freio por endereço, conta e aparelho | | | `security.test.ts`. O freio de rajada é aproximado; os tetos diários são exatos | Aprovado |
| 13 | Robôs | App Check com reCAPTCHA só mede; ainda não barra | Média | Nenhuma: exigir antes de provar o Android derrubaria usuários | A prova real da Web foi aceita em 28/12/2026 | Pendente: registrar o Android no Firebase e decidir exigir |
| 14 | SQL parametrizado | Sem falha | | | `db.ts` só aceita parâmetros; ZAP e Semgrep (rodada anterior) sem injeção de SQL | Aprovado |
| 15 | Entradas | Sem falha | | | Todo corpo passa pelo contrato, com tamanho máximo | Aprovado |
| 16 | Endereços e conteúdo escapados | Sem falha | | | Nota com `<img onerror>` continua texto em `e2e.mjs` | Aprovado |
| 17 | Envio de arquivos | O conteúdo decide o tipo; tamanho limitado | | | `security.test.ts`; versões conferem tamanho e soma por pedaço | Aprovado |
| 18 | Respostas mínimas | `/v1/config` só traz a configuração pública do Firebase | | | Consulta ao site no ar | Aprovado |
| 19 | Cabeçalhos | Páginas sem HSTS | Média | HSTS nas páginas | Teste e navegador. No ar, as páginas ainda estão sem ele | Corrigido, falta publicar |
| 20 | HTTPS | `http://` abria sem cifra | Média | Página passa para https; API responde 308 | Teste que falhava antes | Corrigido, falta publicar |
| 21 | Dependências | 0 conhecidas no que é entregue. `zbus` está no `Cargo.lock`, mas não é compilado | Baixa | Nenhuma necessária | `npm audit`: 0. Base OSV: 0 em 60 componentes do APK, com um componente falho de controle detectado | Aprovado |
| 22 | Injeção de instruções | Fonte é dado, não ordem; o comando sai de regra fixa, nunca do texto do modelo | | | `core`, `ask`, `e2e.mjs`. Nenhum filtro pega tudo | Aprovado |
| 23 | Atualização do APK | Pacote, certificado, versão maior e soma conferidos | | | `releases.test.ts` e ponta a ponta com APK de teste. Nenhum APK oficial foi publicado ainda | Pendente: provar com o APK oficial |
| 24 | Memória, conversas e gravações | Conversa só sincroniza se a pessoa ligar; o app não guarda áudio por padrão e apaga o diagnóstico de voz com o histórico | | | `account`; testes do núcleo do POCO | Aprovado |
| 25 | Permissões e componentes do Android | 8 componentes abertos: 3 exigem permissão do sistema; os outros conferem quem chama ou só abrem tela | | | `OtherAppsTest`, 8 execuções; retirar as proteções faz as 8 falharem | Aprovado |
| 26 | Comando remoto | Só aparelho da conta, lista fechada e toque para executar | | | `operations`, `commands.rs` | Aprovado |
| 27 | Repetição de comando | Um executor por vez, id único e credencial de dois minutos; executor sumido vira pausa | | | Pedidos simultâneos em teste | Aprovado |
| 28 | Rotas do painel | Só a conta Google do proprietário; ação sensível pede login recente | | | Toda rota testada sem credencial | Aprovado |
| 29 | Segredo dentro do APK | O APK de teste não tem: 1 marcação, texto do ONNX Runtime | | | Gitleaks e busca por formatos conhecidos em código, bibliotecas e recursos | Pendente: repetir no APK oficial assinado |
| 30 | Indexação | Páginas e painel já tinham `noindex`; as respostas da API não | Baixa | `X-Robots-Tag: noindex` em toda resposta da API | Teste que falhava antes | Corrigido, falta publicar |

**Ferramentas desta rodada**

| Ferramenta | Situação |
|---|---|
| Cloudflare, por conector | Usada só para leitura. Achou o requisito 8 |
| Context7 | Usada: confirmou a opção oficial dos registros |
| Sentry | Conectado, com 0 projetos: não há dado para analisar |
| Serena | Projeto ativado; a busca de referências passou de 60 s e foi abandonada |
| Security Guidance e Session Report | Não instalados aqui. No lugar: Gitleaks, base OSV, `npm audit`, leitura do código |
| Semgrep | Não instalado nesta sessão. Vale a rodada anterior, abaixo |

## Matriz dos 80 critérios

**Situação.** Atendido: implementado e com evidência. Parcial: há proteção, mas falta uma parte, que está escrita. Pendente: depende de alguém fora deste repositório.

**Prova.** S: teste automático com serviços simulados. R: verificação contra a central publicada ou o GitHub. C: leitura do código. D: documentação do fornecedor.

`security`, `account` e os demais nomes são arquivos em `apps/api/test/`.

### Firebase e autenticação

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 1 | Firebase com validação no servidor | Parcial | S | `jwt.ts`, `firebase`, `entrar.mjs`. A Web entra e vincula com Google. Falta um login real |
| 2 | App Check | Parcial | S | `appcheck.ts`, `firebase`, `entrar.mjs`. A Web envia a prova ao entrar e ao vincular. A prova real da Web foi aceita em 28/12/2026. Falta o Android enviar a dele |
| 3 | Play Integrity | Pendente | D | Configuração escrita em [INTEGRATION_POCO.md](INTEGRATION_POCO.md); depende de autorizar a integração |
| 4 | reCAPTCHA Enterprise na Web | Pendente | D | Só em projeto Spark, sem faturamento. Com faturamento, cobra acima de 10.000 por mês |
| 5 | Proteção no computador | Atendido | S | O Firebase não oferece prova para computador. Valem credencial por aparelho no cofre do sistema e limites. Nenhuma credencial de administrador no aplicativo |
| 6 | Assinatura, emissor, público, validade, revogação | Parcial | S | Todos testados. A revogação só é consultada com `FIREBASE_WEB_API_KEY` |
| 7 | Negar tudo em bancos sem uso | Parcial | S | 21 de 21 acessos negados no emulador oficial: anônimo, quem entrou e quem diz ser administrador (`rules.test.mjs`). Falta publicar as regras |
| 8 | Ninguém se torna administrador | Atendido | S | Conta não tem papel. O painel usa outra credencial; `security` testa cada rota com credencial de aparelho |
| 9 | Isolamento entre contas | Atendido | S | `account`: "uma conta nunca vê a outra" |
| 10 | Medir App Check antes de exigir | Atendido | S | Só conta `ok`, `missing` e `invalid` até ser ligado no painel |

### APIs

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 11 | Negar por padrão | Atendido | S, R | Rota fora da tabela dá 404; 14 de 14 acessos sem credencial recusados na central publicada |
| 12 | Validar entradas | Atendido | S, R | Contrato fechado: campo a mais é recusado |
| 13 | SQL parametrizado | Atendido | S, C | `db.ts` só usa parâmetros; a busca não aceita operadores (`units`) |
| 14 | XSS | Atendido | S | A interface escreve texto, nunca HTML; política de conteúdo sem código externo; nota com HTML em `e2e.mjs` |
| 15 | CSRF | Atendido | S, R | Origem conferida em toda escrita por cookie, e `SameSite=Strict` |
| 16 | IDOR e BOLA | Atendido | S | Toda consulta pessoal filtra pela conta da credencial |
| 17 | SSRF, com redirecionamento | Atendido | S | Lista fechada de destinos, só HTTPS (`units`) |
| 18 | Limite por endereço, conta, aparelho e operação | Atendido | S | `limits.ts`, `security`. O freio de rajada é aproximado; os tetos diários são exatos |
| 19 | Spam e esgotamento | Parcial | S | Tetos por dia e corte automático. Ataque distribuído ainda pode gastar os 100 mil pedidos diários gratuitos: a central para, não cobra |
| 20 | Não repetir operação sensível | Atendido | S | Chave de repetição em `account` |
| 21 | CORS restrito | Atendido | S, R | Só o aplicativo de computador, e nunca no painel |
| 22 | Arquivo perigoso ou grande | Atendido | S | Só texto, PNG, JPEG e WebP, conferidos pelo conteúdo; tamanho limitado |
| 23 | Validação no servidor | Atendido | S | Os testes chamam a API direto, sem a interface |
| 24 | Erro sem detalhe interno | Atendido | S, R | Formato único de erro, sem pilha nem corpo do provedor |

### Inspeção de código

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 25 | Auditar o que é distribuído | Parcial | S, C | Web varrida; código do computador e do POCO lidos. Nenhum APK final foi descompilado |
| 26 | Sem segredo na interface | Atendido | S | 14 arquivos distribuídos sem credencial |
| 27 | Sem mapa de código | Atendido | C | Nenhum `.map` em `apps/web/dist` |
| 28 | Minificação e R8 | Parcial | C | Web minificada. R8 desligado no POCO (P1) |
| 29 | Sem credencial administrativa embutida | Atendido | S, C | `scripts/secrets.ts` na Web; leitura do código nos demais |
| 30 | Keystore e cofre do sistema | Parcial | C | Computador testado no Linux. `NexusTokenStore` compila, mas não rodou em aparelho |
| 31 | Sem credencial em `localStorage` | Atendido | S | Só preferências. A credencial é cookie `HttpOnly` |
| 32 | Endereço conhecido não dá acesso | Atendido | R | 14 de 14 recusados |

### Painel administrativo

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 33 | Manter o segundo fator | Atendido | S, R | Código de uso único |
| 34 | Avaliar Cloudflare Access | Atendido | D | Avaliação abaixo. Não foi ativado |
| 35 | Separar administração de uso comum | Atendido | S | Credencial, cookie e tabela próprios |
| 36 | Expiração, revogação e renovação | Atendido | S | Painel: uma hora, com "Sair de todos". Aparelho: retirada, 365 dias sem uso, cookie renovado no uso |
| 37 | Confirmar ação destrutiva | Atendido | S | V1; `security` e `e2e.mjs` |
| 38 | Registro protegido | Atendido | S | V5. Quem administra a conta Cloudflare ainda pode alterar o banco |
| 39 | Fechar o diagnóstico público | Atendido | S | V6. Fecha sozinho um dia depois da última prova, e o painel pode fechar antes. Só mostra estado, tempo e cota |
| 40 | Cópias, métricas e registros fechados | Atendido | S, R | Toda rota do painel testada sem credencial |

### Privacidade

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 41 | Pessoal separado do coletivo | Atendido | S | Tabelas separadas; `ask` e `account` |
| 42 | Sem partilha entre pessoas | Atendido | S | `account` |
| 43 | Sem dado sensível a provedor externo | Atendido | S | Redigido antes do envio; provedor que treina só com autorização, e nunca com dado pessoal |
| 44 | Minimização | Atendido | S | Cadastro sem nome nem e-mail. O filtro usa padrões e pode deixar passar um nome próprio |
| 45 | Cifra | Atendido | D, C | HTTPS em trânsito e AES-256 em repouso no D1. Ponta a ponta avaliada abaixo; não implementada |
| 46 | Exportar e apagar | Atendido | S | `account`: "exportar e apagar tudo" |
| 47 | Prazos de guarda | Atendido | S | `maintenance.ts`; prazos em [SECURITY.md](SECURITY.md) |
| 48 | Cópia protegida e recuperação | Parcial | S, R | A central publicada gravou e leu a cópia real no Supabase, mas ela estava vazia, e isso não prova recuperação. Ensaio com 450 itens simulados aprovado. A prova corrigida roda sozinha depois do aceite |
| 49 | Registros sem conteúdo pessoal | Atendido | C | Só contadores e ações; nenhum texto de pergunta |
| 50 | LGPD | Parcial | C | Consentimento, acesso, exclusão, prazos e finalidade existem. Faltam política de privacidade, encarregado e revisão jurídica |

### Inteligência artificial

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 51 | Injeção direta e indireta | Atendido | S | Detecção e quarentena em `core.test.ts` e `ask`. Nenhum filtro pega tudo; por isso o modelo não tem poder de agir |
| 52 | Conteúdo externo não confiável | Atendido | S | Vai ao modelo entre marcas, como dado |
| 53 | Resposta não executa comando | Atendido | S | O comando sai de regras fixas sobre o pedido da pessoa, nunca do texto do modelo |
| 54 | Agentes isolados | Atendido | C | Etapas sem ferramenta, sem banco e sem segredo |
| 55 | Confirmação de ação sensível | Atendido | S | `core.test.ts` e `e2e.mjs` |
| 56 | Envenenamento do conhecimento | Parcial | S | Fonte obrigatória e quarentena. Três contas do mesmo convite conseguem pôr um item em quarentena; é reversível no painel |
| 57 | Fonte, validade e origem | Atendido | S | Todo item tem fonte, licença e prazo |
| 58 | Agente não revela outra conta | Atendido | S | O modelo só recebe notas da própria conta |

### Infraestrutura

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 59 | Tokens com menor privilégio | Pendente | | O alcance do token da Cloudflare só aparece para o proprietário |
| 60 | Colaboradores e integrações | Pendente | | Esta sessão não pode ler essa lista |
| 61 | Proteger a `main` | Pendente | R | O GitHub responde 403: exige plano pago em repositório privado. O orçamento é zero |
| 62 | Dependências | Atendido | R | `npm audit`: 0. OSV-Scanner: 712 pacotes, nenhuma vulnerabilidade no que é compilado. Dependabot configurado; vale depois do aceite |
| 63 | Histórico do Git | Atendido | R | Varredura própria e Gitleaks em todo o histórico dos dois repositórios. Aqui, uma marcação: valor fictício de teste. No POCO, 580: hashes de evidência, commits e nomes de teste |
| 64 | Trocar só o comprometido | Atendido | R | Nada vazou no que foi examinado; nada foi trocado |
| 65 | Detectar segredo em commits novos | Atendido | S | `.githooks/pre-commit`, teste da suíte e `ci.yml` |
| 66 | Homologação separada da produção | Parcial | C | Só existe homologação. A produção precisa de banco e segredos próprios antes do lançamento |
| 67 | Sem gasto automático | Atendido | S | Provedor pago não tem endereço nem modelo; corte se houver custo |

### Android e computador

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 68 | Componentes exportados, serviços e ponte | Atendido | C | POCO: P2 e P3; o restante é fechado ou guardado por permissão do sistema |
| 69 | Certificado de quem usa a ponte | Atendido | C | Pacote e certificado conferidos; exige aprovação do proprietário |
| 70 | Microfone, câmera, arquivos e tela | Atendido | C | Permissões do sistema; telas sensíveis com `FLAG_SECURE` |
| 71 | Proteções nativas ligadas | Atendido | C | Nada desliga ou contorna o Play Protect |
| 72 | Comandos do computador | Atendido | S | Lista fechada em Rust, sem shell; `e2e.mjs` do computador |
| 73 | Pastas autorizadas | Atendido | S | `files.rs`, inclusive atalho que aponta para fora |
| 74 | Instalador íntegro | Parcial | C | `SHA256SUMS` no `desktop.yml`, que ainda não rodou. Sem assinatura: o certificado é pago |

### Homologação

| Nº | Critério | Situação | Prova | Evidência e pendência |
|---|---|---|---|---|
| 75 | OWASP | Parcial | C | Mapa abaixo. Não é uma verificação completa de ASVS nem de MASVS |
| 76 | Análise estática, dependências e testes dinâmicos | Atendido | S, R | Ferramentas na seção abaixo e 30 verificações externas. Falta teste de invasão por terceiros |
| 77 | Sem credencial, vencida e sem privilégio | Atendido | S, R | `account` e `security` |
| 78 | Acesso direto ao painel | Atendido | S, R | `security`: toda rota do painel |
| 79 | Distribuído sem credencial | Parcial | S | Web comprovada. Falta repetir em um APK e em um instalador final |
| 80 | Corrigir e repetir | Atendido | S | V1 a V11 corrigidos; suíte completa repetida |

## Mapa OWASP

| Referência | Critérios |
|---|---|
| API1 autorização por objeto | 9, 16, 42 |
| API2 autenticação | 1, 6, 33, 36, 77 |
| API3 propriedades do objeto | 12, 44 |
| API4 consumo de recursos | 18, 19, 22, 67 |
| API5 autorização por função | 8, 11, 35, 78 |
| API6 fluxos sensíveis | 2, 20, 37, 55 |
| API7 SSRF | 17 |
| API8 configuração | 21, 24, 27, 39 |
| API9 inventário | 32, 39, 66 |
| API10 consumo de APIs externas | 43, 52, 57 |
| ASVS, por tema | Autenticação, sessão, acesso, entrada, erro e registro, proteção de dados |
| MASVS, leitura do código | Armazenamento (30), rede (45), plataforma (68, 69), código (28), privacidade (70) |

## Testes

| O quê | Resultado |
|---|---|
| Suíte da central e do núcleo | 243 de 243, nenhum pulado |
| Testes novos de segurança | 27 em `security`, e outros em `recovery`, `diagnostics` e `core.test.ts`; os de correção falhavam antes |
| Web em Chromium | 15 de 15, com a confirmação do painel e "Sair de todos" |
| Entrada com Google em Chromium, SDK oficial, servidores do Google simulados | 9 de 9 |
| Regras nativas do computador | 8 de 8 |
| SDK Java e adaptador contra o PR 3 do POCO | Aprovados |
| Regras do Firebase, no emulador oficial | 21 de 21 acessos negados |
| RLS do Supabase, em PostgreSQL 16 local | A chave de serviço grava e lê; anônimo e autenticado não leem |
| Contrato público contra a `main` | Nenhuma rota ou esquema mudou para aplicativos; só `/v1/homologation` passou a exigir o painel depois das provas |
| Varredura de credenciais | Repositório inteiro e 14 arquivos distribuídos, nenhuma |
| Central publicada, por fora, antes destas mudanças | 30 de 30 |

## Ferramentas

| Ferramenta | Uso | Resultado |
|---|---|---|
| OWASP ZAP 2.17.1 | Varredura ativa autenticada de 35 endereços do contrato, numa cópia local sem limite de pedidos: 12.579 pedidos | Nenhum alerta médio ou alto. Um baixo é a data de criação dos próprios dados. Não rodaram as provas de DOM XSS e Log4Shell; o painel foi testado sem sessão |
| Semgrep 1.190.0 | 430 regras em 145 arquivos | 137 marcações, nenhuma vulnerabilidade. Um erro: `shell` no Windows, em programa de montagem que só o mantenedor roda |
| ESLint com regras de segurança | 75 arquivos | Nenhum erro. As expressões marcadas foram medidas com entradas hostis e levaram a V11 |
| Gitleaks | Histórico dos dois repositórios | Critério 63 |
| OSV-Scanner | `package-lock.json` e `Cargo.lock` | Critério 62 |
| Emulador do Firebase 16.0.1 | Regras | Critério 7 |
| Revisão de código do Claude Code | Este PR inteiro | Seis defeitos nas próprias mudanças, todos reproduzidos por teste e corrigidos antes do aceite: detector que pulava arquivo com acento, dado pessoal cortado ao meio no anexo, gravação sem limite antes do cadastro, base64 do Android recusado, Google fora do ar tratado como login inválido, exportação longa interrompida |
| Context7 | Documentação de Firebase, Cloudflare e OpenRouter | Fontes das decisões |

As ferramentas rodaram fora do repositório, sem virar dependência. O servidor MCP do Firebase, o da Cloudflare e o do GitHub não foram conectados: exigem o login do proprietário. O Security Guidance não está instalado nesta sessão.

**Skills do AI-LABS consultadas:** `security-audit`, `security-testing-pipeline`, `abuse-rate-limiting`, `security-logging-detection`, `browser-security-headers` e `database-security`. As outras da lista existem no laboratório, mas não foram abertas, para economizar tokens.

## Como voltar atrás

- **Central:** `npx wrangler rollback`, ou publique o commit anterior. As migrações 0004 e 0005 só acrescentam (coluna, gatilhos e as tabelas `reviews` e `restore_drill`), e a versão anterior funciona com elas. Não apague nada no banco para voltar.
- **App Check:** desligue `appcheck.android` ou `appcheck.web` no painel; vale na hora.
- **Homologação pública:** `homologation.public` ligado abre, desligado fecha na hora.
- **Firebase:** antes de publicar as regras, copie as atuais. O console guarda o histórico e permite restaurar.

## Avaliações

- **Cloudflare Access na frente do painel.** Recomendado. O plano gratuito cobre até 50 pessoas e protege só `/admin`. Precisa ser ativado pelo proprietário e não substitui o segundo fator. Se a Cloudflare pedir cartão, não ative.
- **Cifra de ponta a ponta na memória.** Viável, porque a central não precisa ler as notas para sincronizar. O custo é real: perder todos os aparelhos significa perder os dados, e a central deixa de usar as notas nas respostas. Fica como decisão do proprietário.
- **Limitador nativo da Cloudflare.** Não usado: não achei confirmação de que seja gratuito.

## Pendências que dependem do proprietário

1. Registrar os aplicativos Android no Firebase, com Play Integrity.
2. Decidir quando exigir o App Check e quando abrir o cadastro público. Os dois continuam desligados.
3. Conferir colaboradores do GitHub e o alcance do token da Cloudflare.
4. Decidir sobre Cloudflare Access e cifra de ponta a ponta.
5. Concordar ou não com o prazo de 365 dias. Depois dele, uma conta sem login do Google e sem aparelho ativo é apagada.
6. Antes do lançamento: política de privacidade, ambiente de produção separado, assinatura dos instaladores e teste de invasão.

## Arquivos alterados

- **Central:** `auth.ts`, `worker.ts`, `limits.ts`, `jwt.ts`, `appcheck.ts`, `ask.ts`, `sync.ts`, `maintenance.ts`, `diagnostics.ts`, `env.ts`, `http.ts`, `migrations/0004_security.sql`.
- **Contrato e painel:** `packages/contracts`, `apps/web/src/admin.tsx`.
- **Firebase:** `infra/firebase/`.
- **Núcleo:** `math.ts` e `intent.ts`.
- **Repositório:** `scripts/secrets.ts`, `scripts/deploy.ts`, `.githooks/pre-commit`, `ci.yml`, `desktop.yml`, `publicar.yml`, `dependabot.yml`.
- **Testes:** `security.test.ts`, `diagnostics.test.ts`, `homologation.test.ts`, `core.test.ts`, `e2e.mjs`.

Nada foi alterado no POCO.
