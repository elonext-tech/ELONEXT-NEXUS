# Integração com o POCO

Nada foi alterado no repositório POCO. Este documento é a instrução para o agente que cuida do Android. Conferido em 28/12/2026 contra a `main` do POCO, commit `17d04824`, com `integration/poco/check.sh` (12 verificações).

| O que entregar ao agente | Valor |
|---|---|
| Commit do NEXUS a copiar | `aba493d` (SDK Java e adaptador) |
| Contrato | v1, `packages/contracts/openapi.json`. Os campos novos do `feedback` são opcionais: aplicativo antigo continua funcionando |
| Endereço da central | `https://elonext-nexus.junhodorval649.workers.dev` |
| Segredo no aplicativo | Nenhum. Só o convite, digitado pela pessoa, e a credencial do aparelho no Keystore |
| Testes de contrato | `sdk/java`: `./gradlew test` (16). Adaptador: `integration/poco/check.sh <clone> <revisão>` (12) |
| Pendente | Autorização do proprietário; emulador, aparelho e App Check com Play Integrity |

## Instrução para o agente do POCO

Pré-condição: autorização do proprietário e a central publicada em homologação. Trabalhe em uma branch própria, com PR, sem mexer em robô, telas ou modo offline.

1. Copie, sem editar: `sdk/java/src/main/java/tech/elonext/nexus/` e `integration/poco/src/tech/elonext/ai/nexus/` para `assistant/intelligence-core/src/main/java/`; `integration/poco/android/NexusTokenStore.java` para o pacote `tech.elonext.ai.app`. Anote no commit a revisão do NEXUS copiada.
2. Crie o cliente uma vez, junto da central atual em `Core.java`:
   `nexus = new NexusClient(ENDERECO_DA_CENTRAL, new NexusTokenStore(context), new AnswerCache(pasta privada, 50 MB), relógio)`
3. Troque a linha 122, `ai.setCentral(central.client);`, por:
   `ai.setCentral(new CentralChain(central.client, new NexusCentral(nexus, () -> nexusLigado)));`
   A central atual continua primeiro. Se uma falha, a outra responde; se as duas falham, vale o caminho local de hoje.
4. Em Configurações, uma opção desligada de início, "Central ELONEXT NEXUS", com campo para convite ou código. O cadastro chama `nexus.register(versão, nome do aparelho, convite, código)` fora da thread principal.
5. Endereço da central em configuração de compilação. Nenhuma chave de provedor vai no aplicativo: o aparelho só guarda a própria credencial, no Android Keystore.
6. No botão de resposta errada, chame `nexus.feedback(id, "wrong", pergunta, resposta)`: abre a revisão na central e tira a cópia do aparelho. A resposta com `notice` igual a `unsourced`, `stale` ou `under_review` precisa mostrar a dúvida; `clarify` e `ambiguous` são perguntas de volta.
7. Rode os testes do POCO e, neste repositório, `integration/poco/check.sh <clone> <revisão>`.

Aceite no aparelho: com a opção desligada, nenhuma conexão com a central; em modo avião, tudo o que funcionava continua; ligada, uma pergunta de conhecimento traz fonte; cancelar interrompe na hora; "apagar conta" limpa o cache e a credencial.

## App Check, quando a integração for autorizada

A central já confere o App Check e, por enquanto, só mede. O aplicativo envia a prova no cabeçalho `X-Firebase-AppCheck`, no cadastro e nas perguntas.

- Use o provedor Play Integrity. O aplicativo é distribuído fora da Google Play, então **não exija** `PLAY_RECOGNIZED` nem `LICENSED`: exija só a integridade do aparelho. Caso contrário, todo aparelho de homologação é recusado.
- O limite gratuito é de 10.000 verificações por dia. Reaproveite a prova até ela vencer.
- Sem Play Services ou sem a prova, o aplicativo continua no modo local.
- A exigência só é ligada no painel (`appcheck.android`) depois que as medidas mostrarem os aparelhos reais passando.

Para o agente do POCO, os três achados de segurança do Android estão em [SECURITY_REPORT.md](SECURITY_REPORT.md), P1 a P3.

## Como se comporta

| Assunto | Comportamento |
|---|---|
| Modos | Offline: nunca chama. Híbrido: local primeiro, central quando falta. Online: a mesma cadeia, decidida pela política que o POCO já tem |
| Tempo limite e pausa | Configuráveis em `timeouts`; depois de falha ou limite, `ready()` fica falso até a hora de tentar de novo |
| Cancelamento | Interromper a thread fecha a conexão |
| Respostas em partes | O SDK entrega; o adaptador não repassa, porque a central pode trocar o texto depois de conferir e o aplicativo atual não desfaz o que mostrou |
| Cache | 50 MB por padrão, configurável, só de resposta com fonte; as mais antigas saem primeiro |
| Sincronização | Por revisão, só o que mudou, repetição sem duplicar; quem agenda é o aplicativo (WorkManager, com rede e bateria) |
| Comandos | Comando vindo da rede é ignorado. Quem executa é a lista do próprio aplicativo |

## Matriz de compatibilidade

| Item | Estado |
|---|---|
| Java 8, sem dependência | Testado no computador, 16 testes |
| Fontes da `main` do POCO (`17d04824`) | Compila e passa em 12 verificações no computador |
| `NexusTokenStore` com a API 35 | Compila; não foi executado |
| Android 8.1 (API 27) ao 15 (API 35) | Usa só APIs presentes desde a 23; não testado em emulador nem aparelho |
| POCO X8 Pro com HyperOS | Não testado |
| Samsung, Motorola, Xiaomi e outros | Não testado. Economia de bateria do fabricante pode adiar a sincronização |
| Streaming, cancelamento e troca de rede no aparelho | Não testado |

Os exemplos de `packages/contracts/fixtures` são os mesmos nos testes de TypeScript, Java e do adaptador. O contrato está em `packages/contracts/openapi.json`.
