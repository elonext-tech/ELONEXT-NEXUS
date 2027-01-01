# Estado do ciclo

- **Estado:** AGUARDANDO_QA. A central compatível está no ar e o candidato 0.23.11 foi emitido pela sessão do PR 58, com os mesmos 39 testes. Falta o notebook baixar, assinar, instalar e testar. Os 12 testes da central ainda precisam da conta conectada no ELONEXT TESTE.
- **Último candidato:** jobId `53179304146-1`, 0.23.10 (2310), 39 testes, commit `80e93bb`. Rodada concluída; não repetir.
- **Central no ar:** `757fe70`, desde 01/01/2027, 20:54 UTC, com o mesmo código deste ramo. Autoteste ok. A prova do conhecimento entre contas passou nos seis passos, na central real, com contas temporárias apagadas no fim. Volta atrás: `f8f0f0e`.
- **Contrato em vigor:** o de `README.md`, que segue o `DANTE-QA-AUTO-LOCAL.ps1`: três arquivos, testes instrumentados e `AUTO_ACK.json` como última ação depois de cada resultado. Onde a instrução da rotina disser outra coisa (dois arquivos, APK já assinado, `DANTE_QA_WORKER.ps1`), vale o `README.md`.
- **Escritor:** só a rotina DANTE QA AUTO escreve neste ramo, desde o primeiro `DANTE_QA_RESULT`.
- **Candidato em emissão:** 0.23.11 (2311), com as correções de entendimento e a P03 que diz quanta memória mediu. Substitui a 0.23.10.
- **Publicação da central:** feita. O PR 58 entrou na `main` depois de `Executor.RodadaAnteriorTerminadaUTC` (20:04:33 UTC) e do CI do `0a705a6` aprovado.
- **Executor do notebook:** assinou, instalou, testou e devolveu o resultado em aparelho real. Falta provar o segundo passo do ciclo: pegar sozinho um candidato novo depois do `AUTO_ACK.json`.
- **Rodada `53179304146-1`:** 01/01/2027, 20:34 a 20:36 UTC. 26 aprovados, 12 pendentes, 1 reprovado. Versão, commit, IDs e somas do APK conferidos com o artefato.
  - Os 26 aprovados valem para a 0.23.10 no ELONEXT TESTE, só no que o teste prova (ver `README.md`).
  - P03 reprovada: memória acima de 400 MiB. Valor desconhecido, causa não provada. Tarefa `53179304146-1/P03_MEMORIA`.
  - 12 pendentes: `QA_NEXUS` e os 11 que dependem dela. A causa indicada pelo teste é conta não conectada. Tarefa `53179304146-1/CONTA_TESTE`.
- **Snapshots e resultados recebidos:** um resultado, `53179304146-1`. Nenhum snapshot. O registro completo não entrou no Drive, que recusou por falta de espaço.
