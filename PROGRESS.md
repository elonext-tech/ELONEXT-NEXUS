# Progresso

Atualizado em 28/12/2026. Detalhes dos testes em [TEST_REPORT.md](TEST_REPORT.md).

## Em revisão — acesso Google

- PR isolado: login Google em destaque no acesso comum e ADM, usando a marca oficial; o convite continua disponível no cadastro. Nenhum fluxo, segredo ou regra de segurança alterado. Build e E2E ainda pendentes; não publicado.

## Concluído

- Central: conversa com fontes, conhecimento coletivo, quarentena, validade, limites, memória sincronizada, exportação e exclusão.
- Lista fechada de modelos, tetos diários e corte automático se houver custo.
- Contrato v1, SDK JavaScript, SDK Java e adaptador do POCO.
- Web instalável com modo sem rede, e painel administrativo com diagnóstico por serviço.
- Aplicativo Linux: lista fechada de ações, arquivos autorizados, cofre do sistema.
- Assistente de configuração, publicação por botão, testes reais separados dos simulados.
- Cópia no Supabase, reserva no Turso e recuperação, ensaiadas com simulação.
- Central publicada em homologação privada, testada por fora: 30 verificações.
- Homologação real com credenciais: 24 passos executados, 19 provados. Detalhes em TEST_REPORT.md, seção 4.
- Login com Google e App Check na Web, na página `/entrar`; testados com os servidores do Google simulados.
- Inteligência (PR 8): relevância da fonte, comparação, sentidos, gíria, pedido incompleto, continuação, resposta com as próprias palavras e aviso quando não há fonte.
- Memória pessoal pela conversa: guardar, corrigir, lembrar, apagar com confirmação. Provada na tela em dois aparelhos simulados.
- Avaliação "Errada" tira a resposta do cache e abre revisão no painel, aba Revisão. Nada é promovido sozinho.
- Markdown desenhado como elementos, sem interpretar HTML.
- Proteções do Security Shield e relatório dos 80 critérios, publicados.
- Contrato do design system.
- Imagens do Wikimedia Commons, com autor e licença de cada arquivo.

## Em execução

- Aceite do PR 8. Depois dele, a central repete sozinha o roteiro `2026-12-28.2`, com 35 passos, em cerca de 70 minutos: perguntas que falharam, memória, revisão, recuperação com dados fictícios e medições, com os serviços reais.

## Bloqueado

| Item | Depende de |
|---|---|
| OpenRouter | Causa do 404 provada: a conta não permite modelos gratuitos que usam o conteúdo. O proprietário decide em openrouter.ai/settings/privacy ou deixa parado |
| Imagem pelo Gemini | O proprietário confirmar no AI Studio que o projeto está no Free tier e ligar no painel |
| Login real pelo Firebase | A central ainda não vê `FIREBASE_APP_ID` e `RECAPTCHA_SITE_KEY`; gravar no Worker, e uma pessoa entrar com Google em `/entrar`. Só depois ligar `appcheck.web` no painel |
| Verificação automática e instaladores pelo GitHub | O GitHub não inicia execuções: pagamento pendente ou limite de gasto na conta da organização |
| Robô, Logotipo A, ícones C e animações | Design oficial ([docs/DESIGN_HANDOFF.md](docs/DESIGN_HANDOFF.md)) |
| Android usando a central | Autorização para o agente do POCO seguir [INTEGRATION_POCO.md](INTEGRATION_POCO.md) |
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
