# Capacidade da central

Medido em 29 e 30/12/2026 com `node scripts/carga.ts`. A primeira seção é a medida mais nova; as tabelas de "Resultados" em diante são a primeira medição, do commit `197c770`, salvo quando dizem outra coisa.

**O que está demonstrado:** num computador, a central respondeu a 1.000 pedidos simultâneos sem erro HTTP, com espera de 8 a 14 segundos nos tipos comuns e de quase 2 minutos em pesquisa nova. **O que não está:** nenhuma medição foi feita na Cloudflare, com IA real, na rede ou em celular, e 1 milhão de usuários é conta feita no papel. No plano gratuito, a central atende centenas de pessoas ativas por dia, não 1 milhão.

## Menos linhas gravadas (medida mais nova)

Medido em 30/12/2026. Antes é o commit `214d942`, com os números da seção seguinte; depois, a união `fe0fccf`. Só as contagens são comparáveis: a máquina fazia outros trabalhos pesados, e os tempos podem mudar bastante numa nova medição.

| Por pedido, um de cada vez | Idas ao D1 | Linhas gravadas | Linhas lidas |
|---|---|---|---|
| Conta ou comando | 3,0 → 3,0 | 10,1 → **7,1** | 27 → 41 |
| Resposta pronta | 5,0 → 5,0 | 13,1 → **9,1** | 32 → 52 |
| Conhecimento guardado | 6,0 → 6,0 | 18,1 → **14,1** | 35 → 58 |
| Texto pela IA | 5,3 → 5,3 | 22,3 → **10,6** | 64 → 100 |
| Pesquisa nova + IA | 10,2 → 10,3 | 55,0 → **31,8** | 129 → 154 |
| Pergunta complexa | 11,5 | **31,8** | 379 |
| Mistura | 4,3 → 4,4 | 15,7 → **10,6** | 39 → 93 |

| p50 / p95 / p99, ms | 1 | 10 | 50 | 100 | 500 | 1.000 |
|---|---|---|---|---|---|---|
| Conta ou comando | 8 / 13 / 17 | 50 / 73 / 75 | 173 / 212 / 215 | 166 / 216 / 220 | 1.142 / 1.148 / 1.148 | 2.370 / 2.394 / 2.395 |
| Resposta pronta | 10 / 17 / 18 | 55 / 95 / 96 | 153 / 212 / 214 | 289 / 328 / 332 | 1.510 / 1.518 / 1.519 | 3.390 / 3.403 / 3.404 |
| Conhecimento guardado | 10 / 18 / 21 | 75 / 117 / 125 | 268 / 357 / 384 | 406 / 496 / 499 | 2.052 / 2.061 / 2.061 | 4.397 / 4.428 / 4.430 |
| Texto pela IA | 784 / 1.501 / 1.501 | 920 / 1.833 / 3.012 | 938 / 2.190 / 3.013 | 1.018 / 2.226 / 3.161 | 1.807 / 2.872 / 3.491 | 2.977 / 4.271 / 5.097 |
| Pesquisa nova + IA | 1.478 / 2.297 / 2.297 | 1.221 / 2.394 / 3.003 | 1.383 / 2.660 / 3.520 | 1.312 / 2.489 / 3.338 | 3.821 / 5.007 / 5.957 | 8.587 / 9.486 / 10.162 |
| Pergunta complexa | 1.345 / 3.262 / 3.262 | 1.304 / 2.593 / 3.237 | 1.309 / 2.608 / 3.406 | 1.768 / 3.276 / 3.734 | 6.685 / 7.891 / 8.736 | 16.776 / 17.146 / 17.644 |
| Mistura | 12 / 1.505 / 3.271 | 24 / 1.367 / 2.077 | 96 / 1.373 / 2.158 | 285 / 2.058 / 2.714 | 1.162 / 2.595 / 3.529 | 2.418 / 4.220 / 5.017 |

| Pedidos por segundo | 1 | 10 | 50 | 100 | 500 | 1.000 |
|---|---|---|---|---|---|---|
| Conta ou comando | 123 | 204 | 289 | 567 | 435 | 417 |
| Resposta pronta | 95 | 171 | 312 | 347 | 328 | 294 |
| Conhecimento guardado | 90 | 131 | 178 | 243 | 243 | 209 |
| Texto pela IA | 1 | 9 | 35 | 51 | 110 | 129 |
| Pesquisa nova + IA | 1 | 7 | 28 | 42 | 84 | 84 |
| Pergunta complexa | 1 | 7 | 31 | 36 | 52 | 49 |
| Mistura | 4 | 23 | 79 | 73 | 112 | 143 |

Os 15.550 pedidos foram respondidos, sem erro. Tokens por pedido na IA simulada: 106 no texto, 326 na pesquisa, 433 na complexa e 31 na mistura. O KV lê uma vez por pergunta de conhecimento e quase não grava.

- **Uma linha para os contadores do dia:** dez contadores custavam dez linhas e agora custam uma.
- **Pesquisa nova:** guarda três artigos em vez de seis, mais os títulos exatos.
- **Custo da troca:** mais linhas lidas nas perguntas simples. A pergunta complexa lê cerca de 2.100 linhas com movimento, porque procura cada palavra importante.

### O que cabe no plano gratuito

- **Gravação no D1 (100 mil linhas por dia):** cerca de 9.400 perguntas da mistura. O teto da central continua em 4.500 por dia, que gasta umas 48 mil.
- **Leitura no D1 (5 milhões por dia):** cerca de 2.300 perguntas complexas. Um dia só com elas esgotaria a leitura antes da gravação.
- **Voz:** 46,63 neurônios por minuto de áudio. O teto de 2.500 por dia dá uns 600 comandos de cinco segundos para todos, e 240 por conta, uns 60. A cota da conta Cloudflare é de 10 mil neurônios por dia, dividida com o texto.
- **Pacotes de voz no KV:** dividem os 850 MB com as versões do aplicativo. O APK atual (394 MB) e os pacotes previstos (333 MB) somam 727 MB. Uma segunda versão inteira do APK não cabe junto; só cabe se repetir a maior parte dos pedaços.
- **Um milhão de contas:** com dez perguntas por pessoa ativa, 4.500 por dia atendem 450 pessoas ativas. Se 10% de um milhão usarem no dia, são um milhão de perguntas e 10,6 milhões de linhas, 106 vezes a cota gratuita. Mil pedidos simultâneos em laboratório não mudam essa conta.

**Não medido:** Cloudflare real, IA real, qualidade da transcrição em português, rede e celular.

## Menos idas ao banco (medida anterior, 29/12/2026)

Antes é o commit `8857507`; depois, este. As duas versões rodaram em seguida, na mesma máquina, com a mesma carga. As contagens não dependem da máquina; os tempos, sim.

| Por pedido, um de cada vez | Idas ao D1 | Linhas gravadas | Linhas lidas |
|---|---|---|---|
| Conta ou comando | 8 → **3** | 14,1 → 10,1 | 18 → 27 |
| Resposta pronta | 9 → **5** | 16,1 → 13,1 | 22 → 32 |
| Conhecimento guardado | 12 → **6** | 21,1 → 18,1 | 25 → 35 |
| Texto pela IA | 13,3 → **5,3** | 27,1 → 22,3 | 39 → 64 |
| Pesquisa nova + IA | 20,2 → **10,2** | 59,2 → 55,0 | 101 → 129 |
| Mistura | 10,0 → **4,3** | 19,6 → 15,7 | 27 → 39 |

| 100 ao mesmo tempo | Idas ao D1 | Linhas gravadas | p50, ms | p95, ms | Pedidos por segundo |
|---|---|---|---|---|---|
| Conta ou comando | 8 → 2,1 | 14,0 → 7,2 | 634 → 219 | 711 → 401 | 167 → 380 |
| Resposta pronta | 8,4 → 3,4 | 14,7 → 8,6 | 523 → 407 | 697 → 532 | 185 → 246 |
| Conhecimento guardado | 12 → 5,1 | 21,0 → 14,2 | 702 → 463 | 760 → 534 | 143 → 224 |
| Texto pela IA | 13,3 → 5,0 | 25,0 → 19,3 | 1.190 → 1.049 | 2.694 → 2.173 | 52 → 54 |
| Pesquisa nova + IA | 20,2 → 10,0 | 57,8 → 52,3 | 1.826 → 1.506 | 3.272 → 2.847 | 34 → 42 |
| Mistura | 9,8 → 3,4 | 18,9 → 12,7 | 483 → 242 | 1.872 → 1.701 | 65 → 88 |

No nível 10 as contagens ficam entre as duas tabelas, e os tempos não mudaram de forma clara. Processador por pedido na mistura, nível 100: 6,6 → 4,0 ms.

- **Entrada numa transação:** minuto e dia da conta, total do dia e chave de repetição são conferidos e somados juntos, tudo ou nada. Pedido recusado não conta em nenhum deles.
- **Conta e comando:** a resposta é calculada antes e entra já pronta com a chave. São duas idas antes da resposta, em vez de seis.
- **Saída:** o que foi aprendido, a vez de quem espera e a chave de repetição vão num lote só. Falhar em aprender não derruba mais a resposta.
- **Depois da resposta:** trajeto e medidas vão juntos, e quem termina na mesma hora divide a ida. Por isso o ganho cresce com o movimento. Com pouco movimento, vale a primeira tabela.
- **Custo da troca:** mais linhas lidas. A cota de leitura ainda cobre 20 vezes mais pedidos que a de gravação. O que mais grava continua sendo a pesquisa nova, que guarda até seis artigos.
- No dia da publicação, a contagem diária de cada conta recomeça uma vez, porque mudou de linha. O total do dia não recomeça.

**Não medido:** o ganho em tempo na Cloudflare. Cada ida a menos poupa a distância até o banco, que aqui é quase zero.

### Provedor que recusa ou falha

| Caso, pedidos ao mesmo tempo | Chamadas ao provedor que recusa | p50 | p95 |
|---|---|---|---|
| 429, 10 | 10 → **2** | 1.368 → 930 ms | 2.040 → 1.738 ms |
| 429, 100 | 100 → **2** | 2.406 → 1.246 ms | 3.518 → 2.661 ms |
| 429, 1.000 | 1 → 2 | 22,7 → 4,5 s | 25,5 → 5,4 s |

Os tempos de antes foram colhidos com a máquina mais ocupada e exageram o ganho; as chamadas, não. Todos os pedidos foram atendidos pela IA seguinte. O limite de duas chamadas vale por instância da central: com várias instâncias, cada uma pode fazer as suas duas até a pausa chegar ao banco. Com 2% de falhas na IA e 1.000 pedidos juntos, os 3.000 foram respondidos.

## Depois das primeiras correções (mesmo dia, nível 100)

| Medida | Antes | Depois |
|---|---|---|
| Linhas lidas por pesquisa nova | 20.369 | 101 |
| Pesquisa nova, p95 | 8.419 ms | 3.531 ms |
| Pesquisas novas por segundo | 14 | 32 |
| 1.000 perguntas iguais, chamadas à IA | 999 | 1 |
| 100 perguntas iguais com IA de 4,5 s, chamadas à IA | 100 | 1 |
| Remoções no KV por resposta guardada | 1 | 0, salvo se ela tinha subido |
| Linhas gravadas por pedido, na mistura | 16,8 | 18,9 |

A gravação subiu porque cada pedido agora deixa um trajeto para o painel ao vivo. Por isso o teto global padrão caiu de 7.000 para 4.500 perguntas por dia, dentro das 100 mil linhas gratuitas. Com as 15,7 linhas de agora, 4.500 gastam 71 mil por dia; o teto não foi mexido. As tabelas abaixo são da medição anterior às correções.

## Como foi medido

- Worker real em workerd, com D1 e KV locais (Miniflare), em 4 núcleos de 2,3 GHz. O gerador de carga e outros trabalhos usavam a mesma máquina, então os tempos são aproximados. As contagens por pedido não dependem disso.
- IA simulada: mediana de 900 ms, máximo de 3 s, 2% de falhas. Enciclopédia simulada: 150 a 450 ms, seis artigos por busca.
- Cada pedido veio de uma conta e de um endereço diferentes. O limite por pessoa não barrou ninguém.
- 2.000 itens de conhecimento no início. As pesquisas acrescentam outros durante o teste.
- Os tetos diários foram levantados só no teste, para medir o mecanismo. Com os tetos reais, veja "Quando o limite barra".
- Mistura: 60% conta ou comando local, 25% já guardado (12 de resposta pronta e 13 de conhecimento), 15% IA (8 de texto criativo e 7 de pesquisa nova).

## Resultados

Tempo em milissegundos, p50 / p95 / p99, e pedidos por segundo.

| Simultâneos | Conta local | Resposta pronta | Conhecimento guardado | Texto pela IA | Pesquisa nova + IA | Mistura |
|---|---|---|---|---|---|---|
| 1 | 9 / 13 / 22 · 106/s | 11 / 15 / 17 · 93/s | 13 / 18 / 22 · 72/s | 964 / 1.624 / 1.624 · 1/s | 1.229 / 1.793 / 1.793 · 1/s | 10 / 1.289 / 1.314 · 5/s |
| 10 | 63 / 99 / 101 · 166/s | 60 / 112 / 116 · 157/s | 91 / 116 / 116 · 113/s | 855 / 2.623 / 3.019 · 9/s | 1.342 / 2.894 / 3.154 · 6/s | 36 / 1.549 / 2.055 · 29/s |
| 50 | 205 / 374 / 379 · 206/s | 257 / 333 / 338 · 181/s | 358 / 459 / 474 · 138/s | 952 / 2.090 / 3.020 · 36/s | 3.527 / 4.921 / 6.257 · 12/s | 271 / 1.759 / 2.688 · 59/s |
| 100 | 461 / 531 / 534 · 223/s | 459 / 622 / 626 · 217/s | 636 / 676 / 679 · 155/s | 1.126 / 2.250 / 3.226 · 53/s | 6.015 / 8.419 / 9.100 · 14/s | 591 / 2.350 / 3.652 · 57/s |
| 500 | 3.465 / 3.473 / 3.474 · 144/s | 4.223 / 4.236 / 4.244 · 118/s | 4.577 / 4.627 / 4.628 · 108/s | 3.695 / 4.956 / 5.655 · 75/s | 39.007 / 39.556 / 39.841 · 12/s | 2.410 / 6.997 / 8.126 · 58/s |
| 1.000 | 9.441 / 9.456 / 9.458 · 106/s | 11.239 / 11.273 / 11.283 · 89/s | 13.520 / 13.546 / 13.550 · 74/s | 10.261 / 11.061 / 11.664 · 78/s | 117.771 / 118.796 / 118.862 · 8/s | 8.420 / 21.539 / 22.755 · 42/s |

Amostras por célula: 30 no nível 1 (10 nos tipos com IA), 100 no nível 10, 300 em 50 e 100, e o próprio nível em 500 e 1.000. Com 10 a 100 amostras, o p99 é só o pior ou o segundo pior caso. Todos os pedidos voltaram com status 200; um, no nível 50, voltou sem resposta porque a IA simulada falhou duas vezes. Os níveis 500 e 1.000 rodaram na pasta de trabalho, com as mesmas contagens por pedido do commit. A pesquisa em 1.000 levou cerca de 2 minutos, acima do alvo de 1 minuto por nível.

### Gasto por pedido (nível 100)

| Tipo | Idas ao D1 | Linhas lidas | Linhas gravadas | Leituras / remoções no KV | Chamadas à IA |
|---|---|---|---|---|---|
| Conta local | 7 | 12 | 12 | 0 / 0 | 0 |
| Resposta pronta | 7,4 | 15 | 13 | 1 / 0 | 0 |
| Conhecimento guardado | 11 | 19 | 19 | 1 / 1 | 0 |
| Texto pela IA | 12,2 | 31 | 21 | 0 / 0 | 1,02 |
| Pesquisa nova + IA | 19,2 | **20.369** | 55 | 1 / 1 | 1,02 |
| Mistura | 8,8 | 1.912 | 16,8 | 0,32 / 0,2 | 0,15 |

### Perguntas iguais ao mesmo tempo

| Caso | 10 iguais | 100 iguais | 1.000 iguais |
|---|---|---|---|
| Pergunta geral, IA em 0,9 s | 1 chamada | 1 | **999** |
| Pergunta geral, IA em 4,5 s | **10** | **100** | 1 |
| Texto criativo igual | 10 | 100 | 1.000 |

A pesquisa externa quase sempre foi uma só (exceção: 10 e 3 com a IA lenta). A escrita pela IA não tem a mesma garantia: o resultado depende do instante em que cada pedido chega, e por isso varia entre execuções. Texto criativo não é reaproveitado por escolha do projeto.

## Gargalos por nível

| Nível | O que segura | Evidência |
|---|---|---|
| 1 e 10 | A espera pela IA | Conta local em até 0,1 s; com IA, cerca de 1 s |
| 50 e 100 | O banco, na pesquisa nova | 44 a 47 ms de SQL por pesquisa, contra 0,2 a 0,5 ms nos outros tipos |
| 500 e 1.000, pesquisa | O banco, sozinho | 62 e 96 ms de SQL por pesquisa num banco que faz uma consulta por vez: 12 e 8 por segundo |
| 500 e 1.000, demais tipos | Processamento da única instância local | 6 a 12 ms de processador por pedido e só 0,2 a 0,4 ms de SQL. A Cloudflare abre várias instâncias; o banco continua sendo um |

**Leitura que cresce com o acervo.** Ao gravar uma pesquisa, uma consulta percorre todo o conhecimento ativo: 14 mil linhas com 2 mil itens, 70 mil com 10 mil e 351 mil com 50 mil (quase 1 s de banco). A mesma consulta com a ordem corrigida, testada numa cópia, leu **94 linhas em vez de 20.369** e subiu de 14 para 40 pesquisas por segundo no nível 100, e de 12 para 63 no nível 500. A busca por palavra muito comum também cresce com o acervo, cerca de 3 linhas por item.

## Quando o limite barra

Com os tetos reais e 1.000 textos pela IA: **234 respondidos**, 758 recusados por cota e 8 por falha. A central reserva cerca de 33 neurônios por texto e para em 8 mil por dia.

Onde o dia gratuito acaba, na mistura acima:

| Cota gratuita por dia | Pedidos por dia | Ativos com 5 pedidos | Ativos com 15 |
|---|---|---|---|
| D1, 5 milhões de linhas lidas, com 10 mil itens, **sem** a correção | 890 | 178 | 59 |
| Workers AI, 8 mil neurônios (teto da central) | 2.300 | 460 | 153 |
| D1, linhas lidas, com 2 mil itens, sem a correção | 4.300 | 860 | 287 |
| D1, 100 mil linhas gravadas, com 15,7 por pedido | 6.370 | 1.270 | 425 |
| Teto global da central | 4.500 | 900 | 300 |
| Worker, 100 mil pedidos (só perguntas) | 100.000 | 20.000 | 6.667 |
| D1, linhas lidas, com a correção e 39 por pedido | 128.000 | 25.600 | 8.500 |
| KV, 100 mil leituras | 312.000 | 62.000 | 21.000 |

As gravações no KV têm teto próprio de 800 por dia. Groq (90 por dia) e OpenRouter (40) somam só 130 respostas; esses limites vêm de `FREE_TIER_MATRIX.md` e não foram conferidos de novo. Quando os neurônios acabam, contas, comandos e respostas guardadas continuam.

**Tamanho do D1:** 395 bytes por conta com um aparelho e 1.384 bytes por item de conhecimento. Um milhão de contas vazias ocupa cerca de 0,4 GB, quase todo o limite de 500 MB do banco gratuito, sem contar notas, histórico e respostas, que não foram medidos.

## Projeção para 1 milhão de cadastrados

Supõe a mistura acima, 15,7 linhas gravadas por pedido (sem contar com o ganho do movimento), 30 dias, pico de 10% do dia em uma hora e 10 ms de processador por pedido. O custo da IA usa a reserva máxima, então tende a ser menor.

| Ativos por dia | Pedidos por pessoa | Pedidos por dia | Pico por segundo | Custo mensal sem IA, antes → agora | Com Workers AI |
|---|---|---|---|---|---|
| 1% (10 mil) | 5 | 50 mil | 1,4 | US$ 5 → 5 | US$ 59 |
| 1% | 15 | 150 mil | 4,2 | US$ 44 → 26 | US$ 196 |
| 5% (50 mil) | 5 | 250 mil | 6,9 | US$ 103 → 74 | US$ 360 |
| 5% | 15 | 750 mil | 21 | US$ 404 → 316 | US$ 1.179 |
| 20% (200 mil) | 5 | 1 milhão | 28 | US$ 554 → 437 | US$ 1.589 |
| 20% | 15 | 3 milhões | 83 | US$ 1.770 → 1.419 | US$ 4.880 |

**Um milhão de contas não cabe no plano gratuito.** Nem o menor cenário: 50 mil pedidos por dia gravam 785 mil linhas, quase 8 vezes a cota, e pedem 20 vezes os neurônios. O que muda agora é a conta de quem pagar, não esse limite.

Todos os cenários passam do plano gratuito. O armazenamento extra (US$ 0,75 por GB) fica de fora. Sem a correção e com 50 mil itens, só a leitura do D1 custaria de US$ 17 a US$ 2.497 por mês. O código atual impede gasto pago com IA: chegar a esses volumes exige decisão do proprietário e mudança revisada.

**Vazão do D1.** Um banco faz uma consulta por vez. Com 4,3 idas por pedido, o teto teórico é de 230 pedidos por segundo se cada ida levar 1 ms, e de 46 se levar 5 ms; com as 10 de antes, eram 100 e 20. Um lote ocupa o banco por mais tempo que uma consulta simples, então o ganho real é menor. O tempo na Cloudflare não foi medido. No caso lento, um banco só pode não aguentar 20% de ativos com 15 pedidos.

## O que precisa crescer, em ordem

1. **Sem custo, feito:** leitura ao gravar pesquisas; menos idas e linhas por pedido (cada linha a menos poupa cerca de US$ 90 por mês no maior cenário); escrita pela IA esperando o primeiro pedido; KV só remove o que gravou. **A fazer:** guardar menos artigos por pesquisa. Ela grava 37 linhas a mais que uma pergunta já respondida pelo acervo, e boa parte vem deles.
2. **Perto de 2 mil pedidos por dia:** a IA gratuita acaba. Workers pago, US$ 5 por mês no mínimo, mais US$ 0,011 por mil neurônios.
3. **Perto de 6 mil pedidos por dia:** as gravações do D1 acabam. O mesmo plano inclui 50 milhões por mês e cobra US$ 1 por milhão extra.
4. **Pico acima de 20 pedidos por segundo ou banco perto de 5 GB:** dividir o D1.

## Plano de divisão do D1 (não implementado)

| Parte | Conteúdo | Chave | Quando |
|---|---|---|---|
| Conhecimento | Itens, busca, relações, respostas prontas e filas | Um banco só; réplicas de leitura antes de dividir | Primeira separação, ao passar de 20 pedidos por segundo |
| Pessoas | Contas, aparelhos, notas, operações, repetições e limites da pessoa | Resumo do identificador da conta, em 16 partes | Pico acima de 20 por segundo ou banco acima de 5 GB |
| Medidas | Contadores e totais globais | Dia | Junto com Pessoas |

- **Por que por conta:** quase toda gravação de um pedido comum é da própria pessoa. Com 83 pedidos por segundo, 16 partes recebem cerca de 5 cada, abaixo dos 23 do caso lento.
- **Por que não dividir o conhecimento:** a resposta aproveitada por todos precisa estar num lugar só, e as consultas de busca teriam de passar por todas as partes.
- **O que muda antes:** a credencial do aparelho e o login precisam indicar a parte, porque hoje a busca é feita pela credencial. As credenciais atuais ficam na parte zero. O total global vira soma aproximada das partes.
- **Custo:** o plano pago inclui 100 mil bancos. O gratuito permite 10, mas a cota diária é da conta inteira, então dividir não aumenta a cota gratuita.

## Fontes

Documentação da Cloudflare, consultada em 29/12/2026: [Workers, preços](https://developers.cloudflare.com/workers/platform/pricing/) e [limites](https://developers.cloudflare.com/workers/platform/limits/); [D1, preços](https://developers.cloudflare.com/d1/platform/pricing/) e [limites](https://developers.cloudflare.com/d1/platform/limits/); [KV, preços](https://developers.cloudflare.com/kv/platform/pricing/); [Workers AI, preços](https://developers.cloudflare.com/workers-ai/platform/pricing/). **Não confirmado:** duração real de cada ida ao D1, processador por pedido na Cloudflare (o gratuito permite 10 ms) e limites atuais de Groq e OpenRouter.
