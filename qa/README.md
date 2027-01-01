# DANTE QA AUTO

Ciclo de testes do **ELONEXT TESTE** (`tech.elonext.ai.homologacao`) em aparelho real. É outro aplicativo, com outra chave e outros dados: nada daqui assina, instala ou publica o ELONEXT oficial.

1. Uma mudança em `jobs/NEXT.json` no ramo `claude/dante-qa-auto` dispara `.github/workflows/dante-qa-auto.yml`.
2. O GitHub roda os testes, compila e guarda `dante-qa-job-<tentativa>` com três arquivos: `job.json`, `candidate.apk` e `candidate-tests.apk`. Os APKs saem alinhados e **sem assinatura**; as somas do `job.json` são desses arquivos.
3. O `DANTE-QA-AUTO-LOCAL.ps1` do notebook confere somas, pacotes e versão, assina os dois com a chave de teste de lá, instala e roda o pacote `tech.elonext.ai.homologacao.qa` no aparelho.
4. O resultado volta para a rotina DANTE QA AUTO só com IDs e códigos.
5. `python3 qa/registro.py RESULTADO.json JOB.json SAIDA.json` confere o resultado com o candidato e junta versão, somas, commit do aplicativo, commit da central, horas e cada teste. A saída é privada (pasta `DANTE-QA-AUDITORIA` do Drive); em `STATUS.md` entra só o resumo.
6. A rotina encaminha as falhas: uma tarefa `PR58` em `fila.json` por causa, com os IDs, e nunca por teste. Se corrigir neste ramo, diz isso na tarefa. `NEXT.json` só muda quando a central do candidato estiver no ar.
7. Depois de tratar o resultado, a rotina grava `AUTO_ACK.json` neste ramo, como última ação. Sem ele o notebook não instala outra versão.

## Quem escreve onde

- Ramo do PR 58: só a sessão de desenvolvimento. Ramo `claude/dante-qa-auto`: o escritor indicado em `STATUS.md`. A exceção é ordem direta do proprietário.
- A trava é o próprio git: busque o ramo antes de escrever e nunca force o envio. Envio recusado quer dizer que outro escreveu: junte e confira de novo.
- Cada sessão lê `STATUS.md` e `fila.json` ao começar. 
- Tarefa que passa a `ABERTA` acorda quem responde por ela, por `.github/workflows/dante-fila.yml`: `QA` e `DESENVOLVIMENTO` abrem **uma** sessão da rotina; `PR58` recebe um comentário no PR. Resultado físico continua vindo do notebook direto para a rotina: não crie tarefa `QA` para o mesmo resultado.
- Antes de trabalhar, mude a tarefa para `EM_CURSO` e envie. Se o envio for recusado, busque de novo: outra sessão pode ter pegado a tarefa, e então pare. Tarefa `EM_CURSO` sem commit no ramo há 6 horas pode ser retomada.
- Não abra tarefa por falha que já tem tarefa aberta, nem reabra a mesma sem código novo.

## Quando um APROVADO vale

- Só na rodada que terminou, com a versão do candidato instalada.
- Só com o APK comprovado: o resultado traz `sourceApkSha256` (o baixado, igual ao `apkSha256` do `job.json`), `signedApkSha256` (o assinado no notebook) e `installedApkSha256` (o `base.apk` lido do aparelho), e os dois últimos são iguais. Senão fica `APK_NAO_COMPROVADO`.
- Teste que usa a central só vale se a central no ar tinha o mesmo código do commit do candidato, do começo ao fim. Senão fica `CENTRAL_DIFERENTE` ou `CENTRAL_DESCONHECIDA`, e é refeito depois que a central certa estiver no ar.
- A central no ar diz o próprio commit em `/v1/capabilities`, em `update.version`.

## Regras do executor do notebook

- Ele pega só a execução bem-sucedida **mais nova** do workflow; as anteriores ficam substituídas. Só mude o marcador quando a rodada anterior já tiver `AUTO_ACK.json`.
- `AUTO_ACK.json` tem só `{"schema":1,"jobId":"<ID recebido>","state":"DONE"}`. Nunca com um `jobId` que não chegou.
- O `testIds` precisa listar todos os métodos `qa_<ID>` do APK de testes, nem mais nem menos; o `job.py` confere. ID só com letra maiúscula, número e `_`.
- APROVADO e REPROVADO vêm de um teste que rodou no aparelho. PENDENTE é `ASSUMPTION_FAILED`: NEXUS não conectada, cota, confirmação pedida, tela bloqueada, sem resposta ou caso que pede julgamento de pessoa. Se `QA_NEXUS` estiver pendente, os que dependem da central também estarão.
- `QA_M...` mede, não aprova: o resultado não traz números, então o pico da rodada volta em faixas. Em `QA_M500`, `QA_M600` e `QA_M800`, APROVADO é pico até esse total em MiB e PENDENTE é acima. Em `QA_M_CODE`, `QA_M_GRAPHICS`, `QA_M_JAVA`, `QA_M_NATIVE` e `QA_M_OTHER`, APROVADO é até 100 MiB daquele tipo no pico. `QA_M_VOICE` solta os modelos de voz e mede de novo: REPROVADO é acima de 400 MiB mesmo sem eles. Quem decide o critério continua sendo a P03.
- Uma queda do aplicativo encerra a rodada com `APP_CRASHED`: o teste que estava aberto sai REPROVADO e os que não rodaram, PENDENTE. Nenhum aprovado dessa rodada vale.
- Falta de internet, cabo solto, tela bloqueada ou instalação recusada não gastam o candidato: ele continua na fila. `ARTIFACT_INVALID` só depois de 20 downloads falhos ou de conteúdo que não confere.
- O executor grava o que está fazendo em `AUTO_STATUS.json`, no notebook. Ele espera o `LIVE_ACK.json` da ponte LIVE por no máximo 30 minutos.
- Resultado sem resposta clara da API pode chegar duas vezes com o mesmo `jobId`: trate uma vez só e grave o `AUTO_ACK.json`.

| Arquivo | Para quê |
|---|---|
| `apps/android/app/src/androidTest/.../homologacao/qa/` | Os testes de aparelho: IDs, frases e critérios |
| `DANTE_QA_WORKER.ps1` | Executor anterior, por ADB. O `DANTE-QA-AUTO-LOCAL.ps1` não o usa; os códigos abaixo são dele. Contém a matriz de IDs, frases e critérios; do `job.json` só aproveita IDs. Mudou, precisa de nova revisão e novo hash no notebook |
| `job.py` | Confere o marcador e escreve o `job.json` |
| `avisar.py` | Acorda quem tem tarefa nova na fila |
| `registro.py` | Registro completo de um resultado recebido, e quais aprovados valem |
| `jobs/NEXT.json` | `schema`, `objetivo` e `testIds`. Reteste sem mudança de código diz o motivo no objetivo |
| `fila.json` | Recados entre as sessões, que não compartilham memória. Cada item tem `id` único (`jobId/ASSUNTO`), commit e versão. Quem recebe muda o `estado` para `FEITA` no mesmo commit que resolve; item não se apaga nem se repete |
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
