export type AgentStatus = 'implemented' | 'partial' | 'pending';
/** Os 40 papéis pedidos. "implemented" exige módulo e teste existentes (agents.test.ts confere os arquivos). São funções, não processos nem modelos. */
export interface Agent { n: number; id: string; status: AgentStatus; module: string; test: string; note?: string }
const A = 'apps/api/src/', T = 'apps/api/test/', C = 'packages/core/src/', CT = 'packages/core/test/core.test.ts', W = 'apps/web/src/', WT = 'apps/web/test/offline.test.ts', D = 'apps/desktop/src-tauri/src/';
const g = (n: number, id: string, status: AgentStatus, module: string, test: string, note?: string): Agent => ({ n, id, status, module, test, ...(note ? { note } : {}) });
export const AGENTS: Agent[] = [
  g(1, 'nexus_orchestrator', 'implemented', A + 'ask.ts', T + 'ask.test.ts'), g(2, 'intent', 'implemented', C + 'intent.ts', CT), g(3, 'task_planner', 'implemented', A + 'ask.ts', T + 'ask.test.ts', 'Divide até três perguntas; não planeja projetos longos.'),
  g(4, 'provider_router', 'implemented', A + 'providers.ts', T + 'providers.test.ts'), g(5, 'capability', 'implemented', A + 'admin.ts', T + 'account.test.ts'), g(6, 'context', 'implemented', A + 'ask.ts', T + 'ask.test.ts'),
  g(7, 'knowledge', 'implemented', A + 'knowledge.ts', T + 'ask.test.ts'), g(8, 'semantic', 'partial', A + 'knowledge.ts', T + 'units.test.ts', 'Equivalência por sentido e busca textual prontas; vetores testados só com simulação.'),
  g(9, 'research', 'implemented', A + 'research.ts', T + 'ask.test.ts', 'Testado com respostas simuladas; falta exercitar as fontes reais.'), g(10, 'source', 'implemented', A + 'sources.ts', T + 'account.test.ts'), g(11, 'verification', 'implemented', A + 'verify.ts', T + 'units.test.ts'),
  g(12, 'learning', 'implemented', A + 'knowledge.ts', T + 'ask.test.ts'), g(13, 'deduplication', 'implemented', A + 'knowledge.ts', T + 'ask.test.ts', 'Pela identidade da fonte; não junta textos parecidos de fontes diferentes.'), g(14, 'freshness', 'implemented', C + 'freshness.ts', T + 'ask.test.ts'),
  g(15, 'knowledge_graph', 'partial', A + 'research.ts', T + 'ask.test.ts', 'Relações diretas (sujeito, relação, valor); sem caminhos de vários passos.'), g(16, 'citation', 'implemented', A + 'verify.ts', T + 'units.test.ts'),
  g(17, 'conversation', 'implemented', C + 'conversation.ts', CT), g(18, 'language', 'implemented', C + 'text.ts', CT, 'Gírias e abreviações em texto. Sotaque depende do reconhecimento de voz de cada aparelho.'),
  g(19, 'voice', 'partial', W + 'voice.ts', '', 'Usa a voz do navegador quando existe. No Android, a voz é a do aplicativo POCO.'), g(20, 'vision', 'partial', A + 'providers.ts', T + 'providers.test.ts', 'Precisa de um provedor com imagem ligado (Gemini).'),
  g(21, 'personal_memory', 'implemented', A + 'sync.ts', T + 'account.test.ts'), g(22, 'calendar', 'partial', W + 'store.ts', WT, 'Agenda própria sincronizada; sem agenda externa.'), g(23, 'productivity', 'implemented', W + 'store.ts', WT),
  g(24, 'music', 'partial', D + 'commands.rs', D + 'commands.rs', 'Só tocar, pausar e trocar faixa.'), g(25, 'app_control', 'partial', D + 'commands.rs', D + 'commands.rs', 'Lista fechada no computador; no Android, o aplicativo POCO.'),
  g(26, 'android', 'partial', 'sdk/java/src/main/java/tech/elonext/nexus/NexusClient.java', 'sdk/java/src/test/java/tech/elonext/nexus/NexusClientTest.java', 'SDK pronto; a integração é do projeto POCO.'),
  g(27, 'desktop', 'partial', D + 'lib.rs', D + 'commands.rs', 'Compilado e testado só em Linux.'), g(28, 'web', 'implemented', W + 'main.tsx', 'apps/web/test/e2e.mjs'), g(29, 'file', 'partial', D + 'files.rs', D + 'files.rs', 'Busca por nome em pastas autorizadas.'),
  g(30, 'sync', 'implemented', A + 'sync.ts', T + 'account.test.ts'), g(31, 'offline', 'implemented', W + 'offline.ts', WT), g(32, 'budget', 'implemented', A + 'limits.ts', T + 'providers.test.ts'),
  g(33, 'security', 'implemented', C + 'injection.ts', T + 'account.test.ts'), g(34, 'privacy', 'implemented', C + 'privacy.ts', CT), g(35, 'performance', 'implemented', A + 'limits.ts', T + 'account.test.ts'),
  g(36, 'recovery', 'implemented', A + 'maintenance.ts', T + 'account.test.ts'), g(37, 'audit', 'implemented', A + 'limits.ts', T + 'account.test.ts'), g(38, 'quality', 'implemented', A + 'feedback.ts', T + 'ask.test.ts'),
  g(39, 'maintenance', 'implemented', A + 'maintenance.ts', T + 'units.test.ts'), g(40, 'testing', 'partial', 'vitest.config.ts', T + 'agents.test.ts', 'Testes automáticos por comando; não cria testes sozinho.'),
];
