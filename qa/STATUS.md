# Estado do ciclo

- **Estado:** CANDIDATO EM COMPILAÇÃO. Nenhuma rodada física automática aconteceu. No Android emulado a rodada termina e devolve os 39 IDs (25 passaram, 13 pendentes, 1 reprovou porque a imagem não tem calculadora; sem o aplicativo instalado o teste agora fica pendente). Isso não é homologação física.
- **Candidato:** 0.23.10 (2310), sem assinatura; o notebook assina com a chave de teste.
- **Contrato em vigor:** o de `README.md`, que segue o `DANTE-QA-AUTO-LOCAL.ps1`: três arquivos, testes instrumentados e `AUTO_ACK.json` como última ação depois de cada resultado. Onde a instrução da rotina disser outra coisa (dois arquivos, APK já assinado, `DANTE_QA_WORKER.ps1`), vale o `README.md`.
- **Escritor:** a sessão que montou o circuito, até o primeiro `DANTE_QA_RESULT` chegar. A partir dele, só a rotina DANTE QA AUTO escreve neste ramo.
- **Snapshots e resultados recebidos:** nenhum.
