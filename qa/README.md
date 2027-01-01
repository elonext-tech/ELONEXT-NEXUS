# DANTE QA AUTO

Ciclo de testes do **ELONEXT TESTE** (`tech.elonext.ai.homologacao`) em aparelho real. É outro aplicativo, com outra chave e outros dados: nada daqui assina, instala ou publica o ELONEXT oficial.

1. Uma mudança em `jobs/NEXT.json` no ramo `claude/dante-qa-auto` dispara `.github/workflows/dante-qa-auto.yml`.
2. O GitHub roda os testes, compila e guarda `dante-qa-job-<tentativa>` com três arquivos: `job.json`, `candidate.apk` e `candidate-tests.apk`. Os APKs saem alinhados e **sem assinatura**; as somas do `job.json` são desses arquivos.
3. O `DANTE-QA-AUTO-LOCAL.ps1` do notebook confere somas, pacotes e versão, assina os dois com a chave de teste de lá, instala e roda o pacote `tech.elonext.ai.homologacao.qa` no aparelho.
4. O resultado volta para a rotina DANTE QA AUTO só com IDs e códigos.
5. `python3 qa/registro.py RESULTADO.json JOB.json SAIDA.json` confere o resultado com o candidato e junta versão, somas, commit do aplicativo, commit da central, horas e cada teste. A saída é privada (pasta `DANTE-QA-AUDITORIA` do Drive); em `STATUS.md` entra só o resumo.
6. Depois de tratar o resultado, a rotina grava `AUTO_ACK.json` neste ramo, como última ação. Sem ele o notebook não instala outra versão.

## Quando um APROVADO vale

- Só na rodada que terminou, com a versão do candidato instalada.
- Teste que usa a central só vale se a central no ar tinha o mesmo código do commit do candidato, do começo ao fim. Senão fica `CENTRAL_DIFERENTE` ou `CENTRAL_DESCONHECIDA`, e é refeito depois que a central certa estiver no ar.
- A central no ar diz o próprio commit em `/v1/capabilities`, em `update.version`.

## Regras do executor do notebook

- Ele pega **toda** execução bem-sucedida do workflow, da mais antiga para a mais nova. Só mude o marcador quando a rodada anterior já tiver `AUTO_ACK.json`.
- `AUTO_ACK.json` tem só `{"schema":1,"jobId":"<ID recebido>","state":"DONE"}`. Nunca com um `jobId` que não chegou.
- O `testIds` precisa listar todos os métodos `qa_<ID>` do APK de testes, nem mais nem menos; o `job.py` confere. ID só com letra maiúscula, número e `_`.
- APROVADO e REPROVADO vêm de um teste que rodou no aparelho. PENDENTE é `ASSUMPTION_FAILED`: NEXUS não conectada, cota, confirmação pedida, tela bloqueada, sem resposta ou caso que pede julgamento de pessoa. Se `QA_NEXUS` estiver pendente, os que dependem da central também estarão.
- Uma queda do aplicativo encerra a rodada sem resultado, e o notebook para até alguém revisar.

| Arquivo | Para quê |
|---|---|
| `apps/android/app/src/androidTest/.../homologacao/qa/` | Os testes de aparelho: IDs, frases e critérios |
| `DANTE_QA_WORKER.ps1` | Executor anterior, por ADB. O `DANTE-QA-AUTO-LOCAL.ps1` não o usa; os códigos abaixo são dele. Contém a matriz de IDs, frases e critérios; do `job.json` só aproveita IDs. Mudou, precisa de nova revisão e novo hash no notebook |
| `job.py` | Confere o marcador e escreve o `job.json` |
| `registro.py` | Registro completo de um resultado recebido, e quais aprovados valem |
| `jobs/NEXT.json` | `schema`, `objetivo` e `testIds`. Reteste sem mudança de código diz o motivo no objetivo |
| `STATUS.md` | Em que pé está o ciclo |
| `AUTO_ACK.json` | Só existe depois de um `DANTE_QA_RESULT` processado |
| `LIVE_ACK.json` | Só existe depois de um `DANTE_QA_LIVE_SNAPSHOT` processado |

## Como se testa
O pedido entra no ponto em que a transcrição entrega o texto. Prova o entendimento, a central, a resposta e a ação no aparelho. **Não prova** microfone, reconhecimento de voz, chamada pelo nome, teclado nem a tela da conversa. Esses IDs continuam nos roteiros do notebook.

Ele não desbloqueia a tela, não confirma nada, não dá permissão e para se outro aplicativo ou outra rodada estiver usando o celular. O volume é zerado e devolvido.

## Códigos
| `reasonCode` | Estado | Significado |
|---|---|---|
| `MATCH` | APROVADO | Cumpriu o critério |
| `ANSWER_WRONG`, `ROUTE_WRONG` | REPROVADO | Resposta fora do critério; `ROUTE_WRONG` quando veio de enciclopédia |
| `WRONG_APP`, `APP_NOT_OPEN`, `NO_EFFECT` | REPROVADO | A ação no aparelho não aconteceu como pedida |
| `UNEXPECTED_ACTION` | REPROVADO | Abriu algo que ninguém pediu |
| `NEXUS_FAILED` | REPROVADO | Conectado, e a central não entregou |
| `FORBIDDEN_PERMISSION`, `APP_CRASHED`, `PROCESS_RESTARTED`, `PSS_OVER_LIMIT` | REPROVADO | Permissão proibida, queda, reinício, memória acima de 400 MiB |
| `CONFIRM_ASKED` | PARCIAL | Pediu confirmação; não foi dada |
| `NEEDS_HUMAN_REVIEW`, `SHORT_SAMPLE` | PARCIAL | Falta julgamento de pessoa ou amostra longa |
| `NO_ANSWER`, `CONTEXT_NOT_PROVEN`, `WORKER_ERROR`, `NOT_MEASURED` | PENDENTE | Nada se provou |
| `DEVICE_OFFLINE`, `DEVICE_BUSY`, `SCREEN_LOCKED`, `OTHER_ROUND_ACTIVE`, `SETUP_NEEDED`, `VERSION_MISMATCH`, `VOLUME_UNREADABLE`, `WORKER_OUTDATED` | BLOQUEADO | O teste não rodou |
| `NEXUS_NOT_CONNECTED`, `NEXUS_UNREACHABLE`, `QUOTA_EXHAUSTED` | BLOQUEADO | Conta não conectada no ELONEXT TESTE, central fora de alcance, cota gratuita acabou |

`expectedCode`: `EXPECT_` e o que se esperava. `observedCode`: `LAT_LT_1S`, `LAT_1_3S`, `LAT_3_8S`, `LAT_GT_8S` (tempo de resposta, sem contar o ADB); `PSS_LE_400`, `PSS_401_500`, `PSS_501_600`, `PSS_601_800`, `PSS_GT_800`; `ROUTE_` e a rota que respondeu; `ASK_` e o tipo de confirmação; `OTHER_APP`; `TIMEOUT`.

IDs `QA_` são novos. Os demais mantêm frase e critério do roteiro original. Resultado no ELONEXT TESTE não homologa o aplicativo oficial.
