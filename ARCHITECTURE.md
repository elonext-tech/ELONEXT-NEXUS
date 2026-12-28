# Arquitetura

```
Android (POCO)      Web / PWA       Windows, Linux, macOS (Tauri 2)
 sdk/java           sdk-js + apps/web (a mesma interface)
      \                |                /
       +------ /v1, um só contrato ----+
                       |
        Worker único: API, painel, site (apps/api)
   intenção > privacidade > resposta pronta > conhecimento > pesquisa > modelo
        |            |              |                 |
       D1           KV       Wikimedia, Wikidata   Workers AI, Groq,
  fonte da verdade  respostas    e outras          OpenRouter, Gemini
        |           quentes
   Supabase (cópia diária do conhecimento)     Turso (reserva manual)
```

## Pastas

| Pasta | Papel |
|---|---|
| `packages/core` | Regras puras: intenção, privacidade, ordem embutida, assinatura da pergunta, validade, conversa |
| `packages/contracts` | Contrato v1: esquemas, `openapi.json` e exemplos usados pelos testes de TypeScript e Java |
| `packages/sdk-js`, `sdk/java` | Clientes. O Java é bytecode 8, sem dependência |
| `packages/design` | Contrato do design system ([docs/DESIGN_HANDOFF.md](docs/DESIGN_HANDOFF.md)) |
| `apps/api` | Central: gateway, agentes, conhecimento, memória, custos, painel, diagnóstico |
| `apps/web`, `apps/desktop` | Interface única; no computador, com comandos nativos em lista fechada |
| `integration/poco` | Adaptador pronto para o aplicativo Android |
| `infra`, `scripts`, `benchmarks` | Regras dos serviços, publicação, recuperação e medições |

## Caminho de uma pergunta

1. O aparelho resolve sozinho conta, comando, conversa curta e o que já guardou.
2. A central aplica limite, reconhece a intenção e procura dado pessoal. Pergunta pessoal só lê a memória da própria conta.
3. Resposta pronta só vale para a mesma pergunta normalizada. Pergunta parecida serve como evidência, não como resposta.
4. Busca no conhecimento por texto e por equivalência de sentido.
5. Se faltar, pesquisa em fontes com licença aberta e guarda com origem, autor, licença e validade.
6. Só então usa um modelo, da lista autorizada, e confere cada citação. Resposta de modelo não vira conhecimento.
7. Sem nada confiável, diz que não encontrou.

## Os 40 agentes

São funções do mesmo Worker, não processos separados nem 40 chamadas de modelo. A lista com arquivo, teste e estado está em `apps/api/src/agents.ts`; um teste impede declarar pronto o que não tem código e teste. São 29 implementados e 11 parciais, e cada parcial diz o que falta.

## Papel de cada serviço

Um papel por serviço, sem dado duplicado como verdade: [FREE_TIER_MATRIX.md](FREE_TIER_MATRIX.md). Os motivos estão em [DECISIONS.md](DECISIONS.md).
