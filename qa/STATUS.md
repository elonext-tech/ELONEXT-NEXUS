# Estado do ciclo

- **Estado:** AGUARDANDO_QA. O candidato compilou e está no artefato `dante-qa-job-1` da execução 53179304146, conferido: três arquivos, somas iguais às do `job.json`, APKs sem assinatura. Falta o notebook assinar, instalar e testar quando a rodada física atual terminar. Nenhuma rodada física automática aconteceu. O Android emulado passou no mesmo commit; isso não é homologação física.
- **Candidato:** jobId `53179304146-1`, 0.23.10 (2310), 39 testes, commit `80e93bb`, sem assinatura; o notebook assina com a chave de teste.
- **Central no ar:** `f8f0f0e`, de 31/12/2026, com código diferente do candidato. Nesta rodada, os 12 testes que usam a central (E24, E25, E26, E35, E37, E39, E46, E47, E54, Q19, Q23 e QA_NEXUS) não homologam nada, mesmo aprovados. Os outros 27 valem. A central nova está pronta no PR 58 e depende de autorização do proprietário.
- **Contrato em vigor:** o de `README.md`, que segue o `DANTE-QA-AUTO-LOCAL.ps1`: três arquivos, testes instrumentados e `AUTO_ACK.json` como última ação depois de cada resultado. Onde a instrução da rotina disser outra coisa (dois arquivos, APK já assinado, `DANTE_QA_WORKER.ps1`), vale o `README.md`.
- **Escritor:** a sessão que montou o circuito, até o primeiro `DANTE_QA_RESULT` chegar. A partir dele, só a rotina DANTE QA AUTO escreve neste ramo.
- **Código novo neste ramo, ainda fora de candidato:** as melhorias da central do PR 58 até `31fb4cc`. O marcador não mudou, então nenhum APK novo saiu e o candidato acima continua o mesmo.
- **Snapshots e resultados recebidos:** nenhum.
