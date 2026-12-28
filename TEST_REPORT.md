# Relatório de testes

28/12/2026, revisão deste commit. Cada linha diz onde rodou. Nada foi testado com credencial real, em emulador Android nem em aparelho físico.

## 1. Simulados (serviços externos falsos, servidor local)

`npx vitest run`: 190 de 190, nenhum pulado. A central roda no `workerd`, o mesmo motor da Cloudflare, com D1 e KV locais. Provedores de IA, Wikimedia, Supabase, Firebase e Turso são simulados.

## 2. Reais neste computador (Linux x86)

| O quê | Resultado |
|---|---|
| Web em Chromium, 393 px e 1280 px, `apps/web/test/e2e.mjs` | 14 de 14 etapas: entrada, conversa, fontes, dois aparelhos, sem rede, painel, exclusão |
| Aplicativo Linux compilado, em tela virtual, `apps/desktop/e2e.mjs` | 9 de 9 etapas, com cofre do sistema e recusa de comandos fora da lista |
| Regras nativas do computador, `cargo test --lib` | 8 de 8 |
| SDK Java | 15 de 15 |
| Adaptador contra o PR 3 do POCO (`ac21df7`) | 12 de 12 |
| Esquema do Supabase em PostgreSQL 16 local | A chave de serviço lê e grava; anônimo e autenticado são recusados |
| Publicação, `wrangler deploy --dry-run` | Monta: 48 KB comprimidos |
| `npm audit` | 0 vulnerabilidades conhecidas |
| Varredura de chaves no repositório | Só valores fictícios dos testes |
| Código do Windows, `cargo check` para `x86_64-pc-windows-gnu` | Sem erros. Só verificação de tipos: não gerou nem abriu instalador |

## 3. Não executados

| O quê | Falta |
|---|---|
| Verificação no GitHub (`ci.yml`) | A máquina não iniciou: pagamento pendente ou limite de gasto na conta da organização |
| Cloudflare, Groq, OpenRouter, Gemini, Supabase, Firebase e Turso reais | Credenciais do proprietário. Depois, `publicar.yml` roda `scripts/live.ts` |
| Pesquisa nas fontes reais | A rede desta sessão bloqueia a Wikimedia |
| Android em emulador e aparelho | Integração no projeto POCO |
| Windows e macOS abertos de verdade | Rodar `desktop.yml` e instalar nos sistemas |
| Voz no navegador, leitor de tela | Teste humano |
| Carga na borda e 10 ms de CPU do plano gratuito | Central publicada |

## 4. Medições

`node benchmarks/run.ts`, resultado em `benchmarks/result.json`. Servidor e banco locais, sem rede, 5.000 itens sintéticos, 4 núcleos Xeon 2,60 GHz. Não vale como desempenho da Cloudflare nem de celular.

| Medida | p50 | p95 |
|---|---|---|
| Resposta pronta reaproveitada (alvo 300 ms) | 9,6 ms | 12,1 ms |
| Conhecimento guardado, primeira vez (alvo 2 s) | 16,9 ms | 20,7 ms |
| Busca | 13,9 ms | 19,4 ms |
| Sincronizar 20 itens | 8,3 ms | 11,8 ms |
| 200 perguntas ao mesmo tempo | 1.924 ms | 2.074 ms |

A primeira execução foi descartada: media limites de uso e um endereço errado. O programa agora reprova quando isso acontece.

## 5. Defeitos encontrados pelos testes e corrigidos

- Modelos aceitos pelo formato do nome, e não por lista.
- "O que é fotossíntese?" herdava o assunto da mensagem anterior.
- O painel mostrava a lista do filtro antigo depois de incluir um item.
- O ícone do computador impedia a compilação.

## 6. Qualidade por área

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
| Android | 2 de 5: SDK, adaptador | Integração, emulador, aparelho |
| Web | 4 de 5: funções, sem rede, responsivo, segurança | Teste humano e em outros navegadores |
| Desktop | 2 de 4: regras, Linux | Windows, macOS |
| Design | 1 de 2: contrato pronto | Design oficial |
| Manutenção | 3 de 3: tipos, testes, fluxos | |
| Documentação | 3 de 3: uso, recuperação, integração | |
