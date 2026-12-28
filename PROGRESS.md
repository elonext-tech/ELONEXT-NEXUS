# Progresso

Atualizado em 28/12/2026. Detalhes dos testes em [TEST_REPORT.md](TEST_REPORT.md).

## Concluído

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
- Login com Google e App Check na Web, na página `/entrar`. App Check provado com o Google real em 28/12/2026; falta o login de uma pessoa.
- Cadastro com Google sem convite: só a conta principal. O cadastro público está pronto e desligado, em Resumo, Funções.
- Issue 15: App Check por aplicativo, raciocínio exato, nome desconhecido, avaliação sem repetir, "não foi útil", painel sem zero falso e SDK Java com Google, prova e saída.
- Inteligência (PR 8): relevância da fonte, comparação, sentidos, gíria, pedido incompleto, continuação, resposta com as próprias palavras e aviso quando não há fonte.
- Memória pessoal pela conversa: guardar, corrigir, lembrar, apagar com confirmação. Provada na tela em dois aparelhos simulados.
- Avaliação "Errada" tira a resposta do cache e abre revisão no painel, aba Revisão. Nada é promovido sozinho.
- Markdown desenhado como elementos, sem interpretar HTML.
- Proteções do Security Shield e relatório dos 80 critérios, publicados.
- Contrato do design system.
- Imagens do Wikimedia Commons, com autor e licença de cada arquivo.

## Em execução

Duas perguntas repetidas com as fontes reais, `entende.cerebro.2` e `entende.ram.2`. Rodam sozinhas até cinco minutos depois da publicação; resultado em `/v1/homologation`.

## Bloqueado

| Item | Depende de |
|---|---|
| OpenRouter | Causa do 404 provada: a conta não permite modelos gratuitos que usam o conteúdo. O proprietário decide em openrouter.ai/settings/privacy ou deixa parado |
| Exigir App Check e abrir o cadastro público | Decisão do proprietário, depois de um login real em `/entrar`. Até lá a central só mede |
| App Check e Google no Android | O proprietário registra os aplicativos `tech.elonext.ai` e `tech.elonext.ai.homologacao` no Firebase, com o SHA-256 do certificado e o Play Integrity |
| Verificação automática e instaladores pelo GitHub | O GitHub não inicia execuções: pagamento pendente ou limite de gasto na conta da organização |
| Robô, Logotipo A, ícones C e animações | Design oficial ([docs/DESIGN_HANDOFF.md](docs/DESIGN_HANDOFF.md)) |
| Android com o SDK novo | O agente do POCO seguir [INTEGRATION_POCO.md](INTEGRATION_POCO.md). O aplicativo 0.16.0 já usa a central com o SDK anterior |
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
