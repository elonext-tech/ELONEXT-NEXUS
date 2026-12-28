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
- Homologação real automática, pronta e testada com simulação.
- Contrato do design system.
- Imagens do Wikimedia Commons, com autor e licença de cada arquivo.

## Em execução

- Provas com credenciais reais: começam sozinhas quando este PR entrar na `main`.

## Bloqueado

| Item | Depende de |
|---|---|
| Provas com credenciais reais | Aceite do PR da homologação automática. Depois, cerca de 50 minutos e leitura de `/v1/homologation` |
| Imagem pelo Gemini | O proprietário confirmar no AI Studio que o projeto está no Free tier e ligar no painel |
| Login real pelo Firebase | Uma conta de teste entrar com o Google; a central já recusa login falso |
| Verificação automática e instaladores pelo GitHub | O GitHub não inicia execuções: pagamento pendente ou limite de gasto na conta da organização |
| Robô, Logotipo A, ícones C e animações | Design oficial ([docs/DESIGN_HANDOFF.md](docs/DESIGN_HANDOFF.md)) |
| Android usando a central | Autorização para o agente do POCO seguir [INTEGRATION_POCO.md](INTEGRATION_POCO.md) |
| Windows e macOS homologados | Instalador gerado e teste em cada sistema |

## Depois

- Captura de tela e área de transferência no computador, com autorização.
- Busca por vetores em produção, se o plano gratuito for confirmado.
- Agenda externa, sincronização de arquivos e leitura do conteúdo de documentos.
