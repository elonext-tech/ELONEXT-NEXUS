# Progresso

Atualizado em 30/12/2026. Detalhes dos testes em [TEST_REPORT.md](TEST_REPORT.md).

## Concluído

- 30/12/2026, auditoria das áreas: com a memória sincronizada cheia ainda dá para editar e apagar (tetos: 5.000 itens vivos, 20.000 linhas com os apagados; mudança em conflito não abre vaga). No Windows, tocar e pausar usam o controle de mídia do sistema, com prazo e leitura do estado; a prova com um programa de música aberto ainda depende de um computador real. Site: o robô mede o próprio ritmo e desenha menor ou para (PR 35).
- 30/12/2026, computador: organizar janelas e desfazer, modo silencioso, abrir programas conhecidos, voz ao tocar em Falar, estados do robô iguais aos do celular e cápsula que volta quando um monitor some. Provado no Windows do GitHub (execução 52692269615: 40 testes e 11 provas de instalação). Falta um computador real: microfone, som, troca de monitor e escala. Ainda não atende pelo nome.
- 30/12/2026, revisão independente da voz e dos pacotes: teto diário de tentativas antes de ler o áudio, consentimento exigido em cada envio, prova do aplicativo com a mesma regra das perguntas, soma do arquivo inteiro conferida em etapas (`verify`) antes de publicar, falhas do provedor numa janela de até uma hora, chaves de repetição antigas aceitas por 24 horas e contadores apagados com a conta. Falta nova revisão.

- 30/12/2026, publicado (PR 32): transcrição de voz (`POST /v1/transcribe`, nada é guardado), pacotes de voz (`/v1/packs`), escolha do modelo pelo que foi medido no dia, resposta com fonte frase a frase depois de conferida e estado da central no painel. Exige as migrações `0009` e `0010`, só com acréscimos. Falta: publicação, transcrição com voz real em português e revisão independente.

- 29/12/2026, computador: a cápsula some em tela cheia, pode ser arrastada e lembra o lugar; desligar o microfone para a captura; monitor de CPU, memória e disco; limpeza de temporários com prévia e confirmação. Testado em Linux e, no Windows, pelo `versao-computador.yml`; falta a conferência num computador real.
- 29/12/2026, conversa: desabafo, conselho e pedido de ideias vão para a conversa livre, sem procurar fonte. "Ouvindo" só aparece depois que o microfone abre.
- 29/12/2026, painel ao vivo: mapa com o caminho real de cada pedido, por código, sem conteúdo de conversa; estado, latência, cota e histórico de cada ponto; contas com bloqueio e encerramento de acessos. Prova: `apps/api/test/live.test.ts`, `apps/web/test/live.mjs` (central simulada) e `apps/web/test/live-real.mjs` (Worker e D1 locais). Exige a migração `0008_live.sql`, aplicada pela publicação antes do código.
- 29/12/2026, inteligência gratuita: Gemma (texto e imagem), Mistral e Qwen na cota da Cloudflare, conferidos por chamada real. Claude, OpenAI, Grok e DeepSeek continuam travados, porque são pagos.
- 29/12/2026, capacidade ([docs/CAPACIDADE.md](docs/CAPACIDADE.md)): 1.000 pedidos simultâneos em laboratório; pesquisa lê 101 linhas em vez de 20 mil; mil perguntas iguais fazem uma chamada à IA; falta de cota de remoção no KV não derruba mais a resposta. Um milhão de usuários **não** cabe no plano gratuito.
- 29/12/2026, no branch, sem merge: teste e produção separados. No Android, `tech.elonext.ai` só entra no Stable e `tech.elonext.ai.homologacao` (ELONEXT TESTE), só no Beta; a central recusa o contrário e não promove o de teste. O site e `/v1/downloads` mostram só Stable; o Beta sai pelo painel ou para aparelho com conta. Campos novos: `package` em cada compilação que espera assinatura e `last_codes` em `/v1/downloads`. Certificado de teste trocado para `fbadd5b3…`. Arquivos sempre `ELONEXT.apk`, `ELONEXT-TESTE.apk`, `ELONEXT.exe`. Versão e SHA-256 recolhidos, textos revistos.
- 29/12/2026, no branch, sem merge, da auditoria de segurança: teto de downloads cobrado só depois de conferir a versão e o endereço; IPv6 limitado por rede /64; fila de pareamento cheia troca o pedido mais antigo; o assinador só publica programa de computador que o GitHub entregou para o mesmo canal e versão; um incidente por janela.
- 29/12/2026, site oficial em `/`, separado da central (`/app`), do login (`/entrar`) e do painel (`/admin`): robô 3D original ao vivo, demonstração sem conta que não usa a rede, downloads com tamanho, data e SHA-256 vindos de `/v1/downloads`, novidades, suporte, privacidade, sitemap e imagem de compartilhamento. Só as cinco páginas públicas podem ser indexadas. Fontes, cores e robô em `packages/design/site`.
- 29/12/2026, publicação automática: o Actions compila, testa e entrega o pacote com prova de origem (OIDC, sem segredo); o computador do proprietário assina com a chave que já está nele e publica. `main` vira Estável, a branch de trabalho vira Beta. O painel promove, retira do ar e autoriza ou revoga o computador que assina, em Versões. O aplicativo baixa só as partes que mudaram.
- 29/12/2026, computador: avisa da versão nova e leva à página oficial. Atualização sem passar pelo instalador exigiria uma segunda chave de assinatura, não autorizada. O instalador do Windows sai do `versao-computador.yml`, ainda sem certificado de editor.

- 29/12/2026, PR 28, publicado: o computador, a conversa pela Web, a entrada e o painel usam a mesma identidade do Android e do site ([o que mudou](docs/ux/IDENTIDADE-2026-12-29.md)).
- 29/12/2026, PR 27, publicado: o limite por aplicativo sobe de 400 para 640 MB. O envio já era em pedaços de 2 MB e pedaço repetido entre versões é guardado uma vez só; o teto total gratuito continua em 850 MB. O APK atual tem 394 MB.
- 29/12/2026, PR 23, publicado: a central aceita APK de até 400 MB, guardado inteiro no KV gratuito. Antes de receber uma versão nova, apaga a mais antiga se as versões passarem de 850 MB; a publicada mais nova nunca sai. Ficam 2 versões por canal. O painel soma o arquivo aos poucos e tem o botão Conferir entrega. Sem migração.
- 29/12/2026: o merge na `main` já publica pela Cloudflare. O botão "Publicar homologação" do GitHub não é necessário: foi usado uma vez, reenviou `INVITE_CODE`, `ADMIN_TOKEN` e `ADMIN_TOTP_SECRET` do GitHub, e os testes reais dele pararam no login (403), porque o painel só aceita a conta Google. A versão 35 do Worker tem o mesmo código com os segredos anteriores.
- 29/12/2026, PR 22, publicado: HTTPS e HSTS, registros sem IP nem localização, API fora do Google, interface revista ([auditoria](docs/ux/AUDITORIA-2026-12-29.md)) e portão de 30 requisitos ([relatório](SECURITY_REPORT.md)).
- Central: conversa com fontes, conhecimento coletivo, quarentena, validade, limites, memória sincronizada, exportação e exclusão.
- Lista fechada de modelos, tetos diários e corte automático se houver custo.
- Contrato v1, SDK JavaScript, SDK Java e adaptador do POCO.
- Web instalável com modo sem rede, e painel administrativo com diagnóstico por serviço.
- Aplicativo Linux: lista fechada de ações, arquivos autorizados, cofre do sistema.
- Assistente de configuração, publicação por botão, testes reais separados dos simulados.
- Cópia no Supabase, reserva no Turso e recuperação, ensaiadas com simulação.
- Central publicada em homologação privada, testada por fora: 30 verificações.
- Homologação real com credenciais: 40 passos, 35 aprovados, 1 falha (OpenRouter), 4 pendentes. Detalhes em TEST_REPORT.md, seção 4.
- Painel só com a conta Google do proprietário, com um login real registrado. Consumo e resultado por provedor.
- Gemini gratuito gerando, só para quem autoriza provedores que usam o conteúdo.
- Login com Google e App Check na Web, na página `/entrar`. App Check e um login de pessoa provados com o Google real em 28/12/2026.
- Cadastro com Google sem convite: só a conta principal. O cadastro público está pronto e desligado, em Resumo, Funções.
- Issue 15: App Check por aplicativo, raciocínio exato, nome desconhecido, avaliação sem repetir, "não foi útil", painel sem zero falso e SDK Java com Google, prova e saída.
- Inteligência (PR 8): relevância da fonte, comparação, sentidos, gíria, pedido incompleto, continuação, resposta com as próprias palavras e aviso quando não há fonte.
- Memória pessoal pela conversa: guardar, corrigir, lembrar, apagar com confirmação. Provada na tela em dois aparelhos simulados.
- Avaliação "Errada" tira a resposta do cache e abre revisão no painel, aba Revisão. Nada é promovido sozinho.
- Markdown desenhado como elementos, sem interpretar HTML.
- Proteções do Security Shield e relatório dos 80 critérios, publicados.
- Verificação automática no GitHub (`ci.yml`), aprovada nos PRs 17 e 18.
- Contrato do design system.
- GHOST ONE igual ao do Android, no lugar do Ghost Signature: o robô original em quadros, com respiração, escuta, processamento, execução, fala, confirmação e erro. No computador, a cápsula aparece sobre os outros programas quando a janela sai da frente; desliga em Ajustes. Provado no Chromium e no aplicativo Linux em tela virtual; Windows e macOS, não. Publicado.
- Operação final, lado da central: versões oficiais com publicação pelo painel e download retomável, operações entre aparelhos com um executor por vez, relatório de diagnóstico, comandos naturais pedidos e SDK Java. Provado no computador; nenhum aparelho físico.
- Imagens do Wikimedia Commons, com autor e licença de cada arquivo.

## Em execução

Operação final, com o agente do POCO. Contratos e resultados na issue 7 do repositório POCO.

## Bloqueado

| Item | Depende de |
|---|---|
| OpenRouter | Causa do 404 provada: a conta não permite modelos gratuitos que usam o conteúdo. O proprietário decide em openrouter.ai/settings/privacy ou deixa parado |
| Exigir App Check e abrir o cadastro público | Decisão do proprietário. Até lá a central só mede |
| App Check e Google no Android | O proprietário registra os aplicativos `tech.elonext.ai` e `tech.elonext.ai.homologacao` no Firebase, com o SHA-256 do certificado e o Play Integrity |
| Logotipo A e ícones C | Design oficial ([docs/DESIGN_HANDOFF.md](docs/DESIGN_HANDOFF.md)) |
| Android com o SDK novo | O agente do POCO seguir [INTEGRATION_POCO.md](INTEGRATION_POCO.md). O aplicativo 0.16.0 já usa a central com o SDK anterior |
| Número da compilação do Android | `tools/release/versao.py` do POCO passar a ler `last_codes`. Sem isso, ele não vê o Beta e repete o número, e a central ignora a compilação |
| Atualização dentro do ELONEXT TESTE | O POCO consultar `/v1/updates` com a credencial do aparelho. A 0.19.0 usa `/v1/downloads`, sem conta, e não procura atualização na edição de teste |
| Tirar do código o resumo do e-mail do proprietário (`OWNER`, em `auth.ts`) | O proprietário cadastrar o segredo `ADMIN_EMAIL` antes. Sem ele, a troca o trancaria fora do painel |
| `zbus` 4.4.0 no aplicativo Linux | Versão nova do `keyring`. A linha 5 foi atualizada no `Cargo.lock` |
| Primeira versão assinada automaticamente | O proprietário roda uma vez o assinador no computador que tem a chave e autoriza o código em Painel, Versões |
| Windows e macOS homologados | Instalador gerado e teste em cada sistema |

## Depois

- Captura de tela e área de transferência no computador, com autorização.
- Busca por vetores em produção, se o plano gratuito for confirmado.
- Agenda externa, sincronização de arquivos e leitura do conteúdo de documentos.

## Para continuar daqui

1. Ler `AGENTS.md`, se existir, este arquivo e SECURITY_REPORT.md.
2. Não repetir as provas da seção 4 do TEST_REPORT: os passos aprovados não rodam de novo. Para repetir um só, mude o nome dele em `homologation.ts`.
3. Depois do aceite, ler `/v1/homologation` em até um dia; depois, só pelo painel.
4. Não alterar o POCO sem autorização. Os achados dele são P1 a P3.

## Badges institucionais — 30/12/2026

30/12/2026 — Padronização de badges dos READMEs. Escopo exclusivamente documental; metadados e workflows foram conferidos pela API do GitHub. Sem alteração de código, assinatura ou publicação. Testes de aplicação não executados; revisão dos links e do diff documental, além de aprovação do mantenedor, permanecem no PR.
