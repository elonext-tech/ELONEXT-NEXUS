# Estado do ciclo

- **Estado:** PREPARANDO_CANDIDATO. A rodada `53199833926-1` foi tratada. Falta a prova no Android emulado (execução 53203484105, commit `35bfc5d`) para emitir o próximo candidato, que mede a memória em faixas. Os 12 testes da central ainda precisam da conta conectada no ELONEXT TESTE.
- **Último candidato:** jobId `53199833926-1`, 0.23.11 (2311), 39 testes, commit `2b2c467`. Rodada concluída; não repetir.
- **Central no ar:** `757fe70`, desde 01/01/2027, 20:54 UTC, com o mesmo código deste ramo. Autoteste ok. A prova do conhecimento entre contas passou nos seis passos, na central real, com contas temporárias apagadas no fim. Volta atrás: `f8f0f0e`.
- **Contrato em vigor:** o de `README.md`, que segue o `DANTE-QA-AUTO-LOCAL.ps1`: três arquivos, testes instrumentados e `AUTO_ACK.json` como última ação depois de cada resultado. Onde a instrução da rotina disser outra coisa (dois arquivos, APK já assinado, `DANTE_QA_WORKER.ps1`), vale o `README.md`.
- **Escritor:** só a rotina DANTE QA AUTO escreve neste ramo, desde o primeiro `DANTE_QA_RESULT`.
- **Candidato em emissão:** 0.23.12 (2312), ainda sem marcador. Leva os mesmos 39 testes, os nove `QA_M` (ver `README.md`) e as correções de lembrete da sessão principal, já com a versão trocada e a bateria local aprovada. Falta só a rotina mudar o `NEXT.json` depois da prova no Android emulado.
- **Publicação da central:** feita. O PR 58 entrou na `main` depois de `Executor.RodadaAnteriorTerminadaUTC` (20:04:33 UTC) e do CI do `0a705a6` aprovado.
- **Executor do notebook:** pegou sozinho a 0.23.11 depois do `AUTO_ACK.json` da rodada anterior, assinou, instalou, testou e devolveu o resultado, que abriu esta sessão.
- **Rodada `53199833926-1`:** 01/01/2027, 21:27 a 21:35 UTC. 26 aprovados, 12 pendentes, 1 reprovado: os mesmos IDs da rodada anterior. Versão, commit, IDs e somas conferidos com o artefato; central `757fe70` do começo ao fim, com o mesmo código.
  - P03 reprovada de novo, ainda sem valor: o resultado só traz códigos. Causa não provada. Tarefa `53179304146-1/P03_MEMORIA`, com a rotina.
  - Os 12 pendentes continuam na tarefa `53179304146-1/CONTA_TESTE`, do proprietário.
- **Rodada `53179304146-1`:** 01/01/2027, 20:34 a 20:36 UTC. 26 aprovados, 12 pendentes, 1 reprovado. Versão, commit, IDs e somas do APK conferidos com o artefato.
  - Os 26 aprovados valem para a 0.23.10 no ELONEXT TESTE, só no que o teste prova (ver `README.md`).
  - P03 reprovada: memória acima de 400 MiB. Valor desconhecido, causa não provada. Tarefa `53179304146-1/P03_MEMORIA`.
  - 12 pendentes: `QA_NEXUS` e os 11 que dependem dela. A causa indicada pelo teste é conta não conectada. Tarefa `53179304146-1/CONTA_TESTE`.
- **Snapshots e resultados recebidos:** dois resultados, `53179304146-1` e `53199833926-1`. Nenhum snapshot. Os registros completos não entraram no Drive, que recusou por falta de espaço.
