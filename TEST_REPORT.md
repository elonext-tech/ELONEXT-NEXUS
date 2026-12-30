# Relatório de testes

30/12/2026, commit `fe0fccf`, neste computador com servidor local: 607 testes simulados, nenhum pulado; 24 etapas em Chromium; 11 de login com o Google simulado; 15 do painel ao vivo com central simulada; 30 do SDK Java. Nada rodou na Cloudflare real nem em aparelho.

29/12/2026, revisão deste commit. Cada linha diz onde rodou. Os serviços com credencial real foram provados pela própria central; resultados na seção 4. Nada foi testado em emulador Android nem em aparelho físico.

## 0. Site, publicação automática e computador (29/12/2026)

Neste computador, com servidor local: 472 testes simulados, 24 etapas em Chromium real (uma delas cobre o site: indexação, larguras de celular, demonstração sem rede e sem cookie), 11 etapas de login com o SDK real e o Google simulado, 10 etapas do aplicativo Linux e 8 regras nativas. O assinador passou num Windows real do Actions com uma chave de teste. Não provado ainda: assinatura com a chave oficial, instalador do Windows e atualização em aparelho físico.

Identidade única, no mesmo dia: 476 testes, 24, 11 e 10 etapas. Medidas em [docs/ux/IDENTIDADE-2026-12-29.md](docs/ux/IDENTIDADE-2026-12-29.md).

Teste separado do oficial e achados da auditoria, no mesmo dia, neste computador com servidor local: 487 testes simulados, 24 etapas em Chromium, 11 de login com o Google simulado e 8 regras nativas. Os cinco testes dos achados falharam antes da correção. Nada disso rodou na Cloudflare real, em Windows ou em aparelho.

## 1. Simulados (serviços externos falsos, servidor local)

`npx vitest run`: 450 de 450, nenhum pulado. A central roda no `workerd`, o mesmo motor da Cloudflare, com D1 e KV locais. Provedores de IA, Wikimedia, Supabase, Firebase e Turso são simulados.

A verificação do GitHub (`ci.yml`) voltou a rodar em 28/12/2026 e passou em `d7751e6`, `28ab24d` e `fbdbc3d`: tipos, testes, Chromium, SDK Java e auditoria de dependências, numa máquina limpa.

## 2. Reais neste computador (Linux x86)

| O quê | Resultado |
|---|---|
| Web em Chromium, 393 px e 1280 px, `apps/web/test/e2e.mjs` | 23 de 23 etapas: robô, apagar com volta, teclado, avisos, entrada, conversa, fontes, memória, Markdown, revisão, dois aparelhos, sem rede, painel, confirmação, exclusão |
| Entrada com Google, `apps/web/test/entrar.mjs`. SDK oficial e política de segurança reais; servidores do Google **simulados** | 11 de 11 etapas: login, prova do App Check, recusa de assinatura falsa, vínculo, janela fechada, reCAPTCHA bloqueado |
| Aplicativo Linux compilado, em tela virtual, `apps/desktop/e2e.mjs` | 9 de 9 etapas, com cofre do sistema e recusa de comandos fora da lista |
| Regras nativas do computador, `cargo test --lib` | 8 de 8 |
| Scripts reais do Google em `/entrar`, no Chromium, com chaves falsas | reCAPTCHA e login carregam sem bloqueio da política de segurança; o Google recusa as chaves falsas |
| SDK Java | 18 de 18 |
| Adaptador contra a `main` do POCO (`8c828b8`) | 12 de 12 |
| Código do aplicativo 0.16.0 (mesma revisão, sem mudança) falando com esta central em execução local; rede externa **simulada** | 30 de 30, nenhum pulado: cadastro, pergunta, resposta contestada, dois aparelhos, sincronização, revogação |
| O mesmo, com o SDK novo no lugar do antigo, numa cópia temporária | 32 de 32, nenhum pulado |
| Esquema do Supabase em PostgreSQL 16 local | A chave de serviço lê e grava; anônimo e autenticado são recusados |
| Publicação, `wrangler deploy --dry-run` | Monta: 85 KB comprimidos |
| `npm audit` | 0 vulnerabilidades conhecidas |
| ZAP, Semgrep, ESLint, Gitleaks, OSV-Scanner e emulador do Firebase | [SECURITY_REPORT.md](SECURITY_REPORT.md), seção Ferramentas |
| Chrome DevTools: contraste, memória, desempenho, Lighthouse | [Auditoria de interface](docs/ux/AUDITORIA-2026-12-29.md) |
| Varredura de chaves no repositório | Só valores fictícios dos testes |
| Código do Windows, `cargo check` para `x86_64-pc-windows-gnu` | Sem erros. Só verificação de tipos: não gerou nem abriu instalador |

### Operação final (28/12/2026), neste computador

| Verificação | Resultado |
|---|---|
| Leitor de APK contra o APK 0.1.0 assinado com a chave oficial | Pacote, versão, Android mínimo, processador e certificado `83d622d4…79a5` corretos |
| SDK Java contra a central em execução local, com esse mesmo APK | Oferta, download interrompido, retomada, arquivo idêntico, segundo executor recusado, relatório aceito |
| APK sem assinatura, de outro certificado, com dois assinantes, de outro pacote, de depuração ou com versão menor | Todos recusados |
| Ponta a ponta no Chromium | 22 etapas, com publicação pelo painel e um pedido passando entre dois aparelhos simulados |
| Automáticos | Vitest 443, SDK Java 23, adaptador contra o POCO `bf8b6ac` compatível |

Não provado: publicar e baixar na central publicada, instalar por cima num celular, Windows. O APK de 0.1.0 serviu só de amostra e não foi publicado.

## 3. Reais, contra a central publicada, sem credencial

28/12/2026, revisão `7de2f43`, a partir de um servidor em nuvem. Não representa a rede de um celular no Brasil.

| O quê | Resultado |
|---|---|
| Disponibilidade e leitura do D1 (`/v1/health`) | No ar, banco `ok` |
| Acesso sem credencial ou com credencial falsa: API, painel, diagnóstico, exportação | 14 de 14 recusados |
| Login errado, login de outra origem, convite errado | Recusados; painel e convite estão configurados |
| Entradas inválidas, rota e método errados | 400, 404 e 405 |
| CORS | Desktop aceito na API e negado no painel; site estranho negado |
| Arquivos internos (`.env`, segredos, configuração) | 404 |
| Página em Chromium, 393 e 1280 px | Abre, sem corte, modo sem rede registrado |
| `/v1/health`, 25 pedidos | p50 72 ms, p95 127 ms |
| `/v1/version`, 25 pedidos | p50 48 ms, p95 81 ms |

Repetido em 28/12/2026, 22:30 UTC, na revisão `6e1225f`: 30 de 30 verificações. O login antigo por segredo agora é recusado para todos; só a conta Google entra no painel.

Repetido em 29/12/2026, 00:01 UTC, depois do PR 21 (`976e83c`): 30 de 30.

| Operação final, central publicada | Resultado |
|---|---|
| Migração 0007 no D1 real | Aplicada; tabelas novas presentes, contas e conhecimento preservados |
| Atualização, operações, diagnóstico, versões e relatórios do painel, sem credencial | Todos 401 |
| Contrato publicado | Traz as rotas novas e nenhuma rota do painel |
| Instalador Windows, numa máquina Windows do GitHub | Instalou e abriu com janela. Sem login, sem assinatura |
| Páginas no Chromium, 393 e 1280 px | Início, entrada e painel abrem sem corte; sem rede, o início abre |

Não provado na central publicada: publicar um APK, baixar com conta e passar uma operação entre dois aparelhos. Nenhuma versão foi publicada ainda.

## 4. Reais, com credenciais, executados pela própria central

28/12/2026, 16:10 a 16:56 UTC, revisão `7de2f43`. 24 passos: 19 provados, 1 sem valor, 1 falha e 3 pendentes. Os tempos são medidos dentro da central.

| Passo | Resultado |
|---|---|
| D1, gravar e ler | Provado, 356 ms |
| KV, gravar e ler | Provado, 272 ms |
| Workers AI | Provado, 168 ms, 5 neurônios |
| Groq | Provado, 353 ms; 99 de 100 pedidos do dia restantes |
| Supabase, gravar a cópia | Provado, 1.188 ms |
| Convite: errado recusado, duas contas criadas | Provado |
| Painel: login errado e origem estranha recusados | Provado; nenhum login do proprietário até a prova |
| Agentes locais: conta e comando sem rede | Provado |
| Troca de provedor | Provado: chave inválida no Groq, OpenRouter falhou, Workers AI respondeu em 2.084 ms |
| Custo zero | Provado: 3 de 3 provedores pagos bloqueados, 24 de 8.000 neurônios no dia, nenhum custo |
| Isolamento | Provado: a outra conta não encontra a nota, e nenhuma cópia foi ao coletivo |
| Limpeza | Provado: contas de teste apagadas |
| Recuperação da cópia | **Sem valor**: a cópia tinha 0 itens. O passo foi corrigido para exigir itens |
| OpenRouter | **Falhou**: HTTP 404. Causa não provada: modelo fora do catálogo ou conta sem permissão para modelos gratuitos |
| Gemini | Pendente: a chave conecta; gerar espera a confirmação do plano gratuito |
| Firebase, dois passos | Pendente: `FIREBASE_PROJECT_ID` não está no cofre da central |

### Repetição depois do PR 3 (28/12/2026, 18:35 UTC, `d8fe53c`)

| Passo | Resultado |
|---|---|
| Login falso do Firebase | Provado: recusado |
| Recuperação da cópia | Provado: 9 itens na cópia, soma confere, nenhum precisou voltar porque todos já existiam |
| OpenRouter | **Falhou**, com a causa provada: a conta não permite modelos gratuitos que usam o conteúdo |
| Firebase | Conecta; falta a prova de login |
| Login e App Check na Web | Pendente: `FIREBASE_APP_ID` e `RECAPTCHA_SITE_KEY` não chegam à central |

### Conhecimento coletivo entre duas contas

| Pergunta | Conta | Caminho | Tempo | Chamadas externas | Tokens |
|---|---|---|---|---|---|
| O que é osmose? | A | Wikipédia | 1.610 ms | 1 | 0 |
| A mesma | B | Cache | 143 ms | 0 | 0 |
| Com outras palavras | B | Cache | 133 ms | 0 | 0 |
| Com IA e pesquisa desligadas | B | Cache | 161 ms | 0 | 0 |
| Para que serve o baço? | A | Wikipédia e modelo | 2.576 ms | 2 | 1.234 |
| A mesma | B | Cache | 131 ms | 0 | 0 |

A repetição foi de 11 a 20 vezes mais rápida e não gastou chamada nem token. O item ficou guardado com fonte, licença e validade. São duas perguntas: provam o mecanismo, não a economia média de uso.

### Roteiro 2026-12-28.2 (28/12/2026, até 20:40 UTC, publicado em `fdd938b`)

40 passos: 35 aprovados, 1 falha e 4 pendentes. Dos 40, 8 conferem o conteúdo da resposta, todos certos; os outros 32 provam só que o serviço funciona. 7.079 tokens registrados.

| Passo | Resultado |
|---|---|
| Gemini gratuito, cor de uma imagem | Provado: "Vermelho.", certo; 1.100 tokens de entrada, 3 de saída, 2.088 ms |
| Groq, conta com resposta conhecida | Provado: 42, certo; 87 de entrada, 16 de saída |
| Workers AI, a mesma conta | Provado: 42, certo; 52 de entrada, 2 de saída |
| Ajustes do proprietário depois de publicar | Provado: 2 salvos antes da publicação, 2 iguais depois |
| Troca de provedor | Provado: Groq com chave inválida, Gemini respondeu, OpenRouter não foi chamado |
| Perguntas que falhavam, memória, agentes locais | Provado: 8 de 8 |
| Resposta contestada e revisão | Provado |
| Recuperação da cópia no Supabase | Provado: 54 itens, soma confere; ensaio fictício perdeu 3 e recuperou 3 |
| Custo zero | Provado: 3 de 3 pagos bloqueados, 356 de 8.000 neurônios, nenhum custo |
| Tempo | 11 perguntas: p50 559 ms, p95 1.990 ms; reaproveitadas, p50 158 ms |
| Login do painel com Google | 1 login real aceito, 0 recusas reais. A recusa de outra conta foi provada só com Google simulado |
| OpenRouter | **Falhou**: a conta não permite modelos gratuitos. Parado até um teste aprovado |
| App Check | Pendente naquele momento; provado depois, na seção seguinte |
| Gemini e Firebase, primeiras tentativas | Pendentes no registro, porque rodaram antes de o Gemini ser ligado e do login no painel |

### App Check, Google, Gemini e raciocínio (28/12/2026, 22:00 a 22:26 UTC, publicado em `6e1225f`)

Oito passos novos: 3 técnicos, todos aprovados, e 5 de conteúdo, 4 certos e 1 errado. 8 perguntas, 6.150 tokens. Os números do roteiro anterior não foram somados a estes.

| Verificação | Resultado |
|---|---|
| App ID da Web | Provado: vem da variável `FIREBASE_APP_ID` e é do mesmo projeto das outras |
| App Check verdadeiro | Provado 2 vezes: um Chromium real em `/entrar` obteve o reCAPTCHA Enterprise, o Firebase emitiu a prova, válida por uma hora, e a central a aceitou |
| Sem prova, prova falsa e prova malformada | Provado: recusadas, com a exigência ligada só dentro do teste. O Firebase também recusou um pedido falso |
| Provedor Google e domínio da central | Provado: ligado e autorizado |
| Login do painel com Google | 2 logins reais aceitos, 0 recusados |
| Login de uma pessoa em `/entrar` | Nenhum até 22:26 UTC; provado depois, abaixo |
| Gemini gratuito | Provado de novo: "Vermelho.", certo; 1.100 tokens de entrada, 3 de saída, 5.119 ms |
| Ferro e algodão, sequência, "FF", previsão do tempo | Certas: 4 respostas locais, 0 token |
| "Como funciona a energia solar?" e "O que é memória RAM?" | Certas, com fonte. A segunda terminava com uma pergunta sem sentido, corrigida |
| Tecnologia inventada ("Zorblax 9000") | Certa: disse que não encontrou, 0 token |
| "Como funciona o cérebro humano?" | **Errada**: o programa aprovou, mas a resposta falava de um instituto de pesquisa. Corrigida; ver a repetição abaixo |

Às 22:30 UTC, a contagem da Web mostra 2 provas aceitas, 14 entradas sem prova e 3 inválidas. As inválidas e parte das sem prova são testes. A exigência continua desligada.

### Repetição depois do PR 18 (28/12/2026, 22:34 a 22:38 UTC, publicado em `edd2d19`)

| Verificação | Resultado |
|---|---|
| "Como funciona o cérebro humano?" | Certa: fala do cérebro, com a página "Cérebro" como fonte; 1.766 tokens |
| "O que é memória RAM?" | Certa no conteúdo, com fonte; 1.635 tokens. O acabamento ficou ruim: "[1]" solto no começo e o rótulo "Explicação:". Corrigido no PR 19 |
| A resposta antiga sobre o cérebro | Conta como errada na página e no painel |
| Verificações externas | 30 de 30 |
| App Check verdadeiro | Terceira prova aceita |

### Depois do PR 19 (28/12/2026, 23:14 UTC, publicado em `f62064e`)

| Verificação | Resultado |
|---|---|
| Login de uma pessoa em `/entrar` | Provado: 1 login real com Google. As provas válidas do App Check subiram de 3 para 4, e as entradas sem prova não mudaram |
| "O que é memória RAM?" | Certa, com fonte, sem "[1]" solto nem rótulo; 1.621 tokens. A frase começa com "Diz que", estilo do modelo pequeno |
| Verificações externas | 30 de 30 |

## 5. Não executados

| O quê | Falta |
|---|---|
| Prova verdadeira de outro aplicativo contra a central publicada | Um segundo projeto do Firebase. A recusa foi provada só com assinatura simulada |
| App Check e login do Google no Android | Registro do aplicativo Android no Firebase, SDK novo no aplicativo e um aparelho |
| Turso | Adiado pelo proprietário |
| Pesquisa nas fontes reais a partir desta sessão | A Wikipédia recusou com 429, por excesso de pedidos do endereço compartilhado. A prova fica com a central |
| Android em emulador e aparelho | Aparelhos de marcas diferentes. O código do aplicativo 0.16.0 já usa a central |
| Windows e macOS abertos de verdade | Rodar `desktop.yml` e instalar nos sistemas |
| Voz no navegador, leitor de tela | Teste humano |
| Limite de 10 ms de CPU do plano gratuito nas perguntas | A homologação automática acusa passo interrompido |

## 6. Medições

`node benchmarks/run.ts`, resultado em `benchmarks/result.json`. Servidor e banco locais, sem rede, 5.000 itens sintéticos, 4 núcleos Xeon 2,60 GHz. Não vale como desempenho da Cloudflare nem de celular.

| Medida | p50 | p95 |
|---|---|---|
| Resposta pronta reaproveitada (alvo 300 ms) | 8,6 ms | 11,0 ms |
| Conhecimento guardado, primeira vez (alvo 2 s) | 18,0 ms | 21,2 ms |
| Busca | 13,7 ms | 15,9 ms |
| Sincronizar 20 itens | 8,7 ms | 10,9 ms |
| 200 perguntas ao mesmo tempo | 2.108 ms | 2.252 ms |

A primeira execução foi descartada: media limites de uso e um endereço errado. O programa agora reprova quando isso acontece.

## 7. Defeitos encontrados pelos testes e corrigidos

- Modelos aceitos pelo formato do nome, e não por lista.
- "O que é fotossíntese?" herdava o assunto da mensagem anterior.
- O painel mostrava a lista do filtro antigo depois de incluir um item.
- A chave nova do Supabase ia também em `Authorization`, contra a documentação dele.
- "Me explica o que significa osmose" pesquisava de novo em vez de reaproveitar "O que é osmose?".
- O teste do Gemini gerava conteúdo antes da confirmação da cota gratuita.
- O ícone do computador impedia a compilação.
- Dos testes manuais do proprietário, todos com teste que falhava antes: homônimo como resposta, WiMAX no lugar da comparação, "q q é ia", "cria um conta", nome da pessoa confundido com o do assistente, Markdown cru e certeza sem fonte.
- Uma conta sozinha podia marcar qualquer pergunta como contestada para todos, e trocar a pergunta que o administrador via.
- Resposta sem fonte mantinha uma citação "[1]" que não existia.
- A quinta aba do painel estourava a largura do celular.
- Textos com milhares de espaços gastavam até 300 ms na leitura do título; agora ficam abaixo de 20 ms.
- "Como funciona X?" achava o artigo certo, descartava-o e respondia sem fonte.
- Tecnologia inventada na pergunta era descrita pelo modelo como se existisse.
- Repetir "errada" na mesma resposta somava outra denúncia.
- Com a exigência do App Check ligada, um aplicativo Android qualquer do projeto passaria.
- O painel mostrava 0 ms e 0 tokens onde nada tinha sido medido.
- A página de um instituto com "cérebro" no nome virava fonte no lugar da página do cérebro, e a conferência automática aceitava.
- O modelo pequeno deixava "[1] e [2]" numa linha solta ou devolvia a pergunta no fim da resposta. Também abria com "[1]" solto e escrevia rótulos como "Explicação:".

## 8. Qualidade por área

Não atribuo nota 9 sem prova. A coluna conta critérios com evidência; a área só fecha com todos.

| Área | Com evidência | O que falta |
|---|---|---|
| Arquitetura | 4 de 4: contrato único, módulos, dois bancos, decisões registradas | |
| Segurança | 4 de 5: acesso, isolamento, lista fechada, segredos | Revisão externa |
| Privacidade | 4 de 4: consentimento, exclusão, exportação, separação pessoal e coletivo | |
| Memória | 3 de 3: sincronização, conflito, sem rede | |
| Precisão | 2 de 3: fonte obrigatória, recusa sem prova | Medir com fontes e modelos reais |
| Desempenho | 1 de 3: medição local | Borda e aparelho |
| Economia | 3 de 4: lista, tetos, corte por custo | Confirmar no uso real |
| Estabilidade | 3 de 4: disjuntor, reserva, recuperação ensaiada | Tempo em operação |
| Android | 3 de 5: SDK, adaptador, integração no código do aplicativo | Emulador, aparelho |
| Web | 4 de 5: funções, sem rede, responsivo, segurança | Teste humano e em outros navegadores |
| Desktop | 2 de 4: regras, Linux | Windows, macOS |
| Design | 1 de 2: contrato pronto | Design oficial |
| Manutenção | 3 de 3: tipos, testes, fluxos | |
| Documentação | 3 de 3: uso, recuperação, integração | |
