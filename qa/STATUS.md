# Estado do ciclo

- **Estado:** BLOQUEADO para novo candidato. A primeira rodada física automática terminou, e o resultado chegou à rotina. Faltam a central compatível no ar e a conta conectada no ELONEXT TESTE. O notebook não tem candidato novo para instalar.
- **Último candidato:** jobId `53179304146-1`, 0.23.10 (2310), 39 testes, commit `80e93bb`. Rodada concluída; não repetir.
- **Central no ar:** `f8f0f0e`, lida de novo em 01/01/2027, com código diferente do candidato. Os 12 testes que usam a central ficaram pendentes.
- **Contrato em vigor:** o de `README.md`, que segue o `DANTE-QA-AUTO-LOCAL.ps1`: três arquivos, testes instrumentados e `AUTO_ACK.json` como última ação depois de cada resultado. Onde a instrução da rotina disser outra coisa (dois arquivos, APK já assinado, `DANTE_QA_WORKER.ps1`), vale o `README.md`.
- **Escritor:** só a rotina DANTE QA AUTO escreve neste ramo, desde o primeiro `DANTE_QA_RESULT`.
- **Código novo neste ramo, ainda fora de candidato:** a 0.23.11, com o PR 58 até `0a705a6` e as correções de entendimento (lembrete negado ou lembrança contada não cria lembrete; ordem negada, plural falado e conta simples resolvidos no celular). O código da central é igual ao do PR. O marcador `qa/jobs/NEXT.json` não mudou de propósito: o candidato da 0.23.11 só sai depois da central publicada e substitui o `53179304146-1`.
- **Publicação da central:** autorizada pelo proprietário em 01/01/2027, com condições. O CI do `0a705a6` passou. Cabe à sessão do PR 58 conferir o fim da rodada anterior em `Executor.RodadaAnteriorTerminadaUTC`, no `QA_STATUS.json`. Esta rotina não publica. Volta atrás: `f8f0f0e`.
- **Executor do notebook:** assinou, instalou, testou e devolveu o resultado em aparelho real. Falta provar o segundo passo do ciclo: pegar sozinho um candidato novo depois do `AUTO_ACK.json`.
- **Rodada `53179304146-1`:** 01/01/2027, 20:34 a 20:36 UTC. 26 aprovados, 12 pendentes, 1 reprovado. Versão, commit, IDs e somas do APK conferidos com o artefato.
  - Os 26 aprovados valem para a 0.23.10 no ELONEXT TESTE, só no que o teste prova (ver `README.md`).
  - P03 reprovada: memória acima de 400 MiB. Valor desconhecido, causa não provada. Tarefa `53179304146-1/P03_MEMORIA`.
  - 12 pendentes: `QA_NEXUS` e os 11 que dependem dela. A causa indicada pelo teste é conta não conectada. Tarefa `53179304146-1/CONTA_TESTE`.
- **Snapshots e resultados recebidos:** um resultado, `53179304146-1`. Nenhum snapshot. O registro completo não entrou no Drive, que recusou por falta de espaço.
