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
- Homologação real com credenciais: 24 passos executados, 19 provados. Detalhes em TEST_REPORT.md, seção 4.
- Login com Google e App Check na Web, na página `/entrar`; testados com os servidores do Google simulados.
- Proteções do Security Shield e relatório dos 80 critérios, na branch deste PR.
- Contrato do design system.
- Imagens do Wikimedia Commons, com autor e licença de cada arquivo.

## Em execução

- Aceite do PR do Security Shield. Depois dele, a central repete sozinha OpenRouter, Firebase e recuperação da cópia, em cerca de 10 minutos.

## Bloqueado

| Item | Depende de |
|---|---|
| OpenRouter | Descobrir a causa do 404 pelo diagnóstico novo |
| Imagem pelo Gemini | O proprietário confirmar no AI Studio que o projeto está no Free tier e ligar no painel |
| Login real pelo Firebase | Aceite do PR e uma pessoa entrar com Google em `/entrar`. Só depois ligar `appcheck.web` no painel |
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
