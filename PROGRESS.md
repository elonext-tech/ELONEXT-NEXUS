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
- Contrato do design system.
- Imagens do Wikimedia Commons, com autor e licença de cada arquivo.

## Em execução

- Revisão do PR de entrada na `main`.

## Bloqueado

| Item | Depende de |
|---|---|
| Colocar a homologação no ar e testar com credenciais reais | O token está no GitHub, que não inicia execuções. Montar pela Cloudflare, etapa 5 de [docs/SETUP.md](docs/SETUP.md) |
| Verificação automática e instaladores pelo GitHub | O GitHub não inicia execuções: pagamento pendente ou limite de gasto na conta da organização |
| Robô, Logotipo A, ícones C e animações | Design oficial ([docs/DESIGN_HANDOFF.md](docs/DESIGN_HANDOFF.md)) |
| Android usando a central | Autorização para o agente do POCO seguir [INTEGRATION_POCO.md](INTEGRATION_POCO.md) |
| Windows e macOS homologados | Central publicada, instalador gerado e teste em cada sistema |

## Depois

- Captura de tela e área de transferência no computador, com autorização.
- Busca por vetores em produção, se o plano gratuito for confirmado.
- Agenda externa, sincronização de arquivos e leitura do conteúdo de documentos.
