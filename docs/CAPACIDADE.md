# Capacidade da central

Medido em 29/12/2026 com `node scripts/carga.ts`, sobre o commit `197c770`.

**O que está demonstrado:** num computador, a central respondeu a 1.000 pedidos simultâneos sem erro HTTP, com espera de 8 a 14 segundos nos tipos comuns e de quase 2 minutos em pesquisa nova. **O que não está:** nenhuma medição foi feita na Cloudflare, com IA real, na rede ou em celular, e 1 milhão de usuários é conta feita no papel. No plano gratuito, a central atende centenas de pessoas ativas por dia, não 1 milhão.

## Depois das correções (mesmo dia, nível 100)

| Medida | Antes | Depois |
|---|---|---|
| Linhas lidas por pesquisa nova | 20.369 | 101 |
| Pesquisa nova, p95 | 8.419 ms | 3.531 ms |
| Pesquisas novas por segundo | 14 | 32 |
| 1.000 perguntas iguais, chamadas à IA | 999 | 1 |
| 100 perguntas iguais com IA de 4,5 s, chamadas à IA | 100 | 1 |
| Remoções no KV por resposta guardada | 1 | 0, salvo se ela tinha subido |
| Linhas gravadas por pedido, na mistura | 16,8 | 18,9 |

A gravação subiu porque cada pedido agora deixa um trajeto para o painel ao vivo. Por isso o teto global padrão caiu de 7.000 para 4.500 perguntas por dia, dentro das 100 mil linhas gratuitas. As tabelas abaixo são da medição anterior às correções. Juntar as gravações de cada pedido em menos idas continua pendente.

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

Provedor recusando com 429: no pior caso, 10 de 10 pedidos ainda o chamaram antes de ele ser pausado; nos demais níveis, 1 ou 2. Todos foram atendidos pela IA seguinte.

Onde o dia gratuito acaba, na mistura acima:

| Cota gratuita por dia | Pedidos por dia | Ativos com 5 pedidos | Ativos com 15 |
|---|---|---|---|
| D1, 5 milhões de linhas lidas, com 10 mil itens, **sem** a correção | 890 | 178 | 59 |
| Workers AI, 8 mil neurônios (teto da central) | 2.300 | 460 | 153 |
| D1, linhas lidas, com 2 mil itens, sem a correção | 4.300 | 860 | 287 |
| KV, 1 mil remoções | 5.000 | 1.000 | 333 |
| D1, 100 mil linhas gravadas | 5.950 | 1.190 | 397 |
| Teto global da central | 7.000 | 1.400 | 467 |
| Worker, 100 mil pedidos (só perguntas) | 100.000 | 20.000 | 6.667 |
| D1, linhas lidas, **com** a correção | 227.000 | 45.000 | 15.000 |
| KV, 100 mil leituras | 312.000 | 62.000 | 21.000 |

As gravações no KV têm teto próprio de 800 por dia. Groq (90 por dia) e OpenRouter (40) somam só 130 respostas; esses limites vêm de `FREE_TIER_MATRIX.md` e não foram conferidos de novo. Quando os neurônios acabam, contas, comandos e respostas guardadas continuam.

**Tamanho do D1:** 395 bytes por conta com um aparelho e 1.384 bytes por item de conhecimento. Um milhão de contas vazias ocupa cerca de 0,4 GB, quase todo o limite de 500 MB do banco gratuito, sem contar notas, histórico e respostas, que não foram medidos.

## Projeção para 1 milhão de cadastrados

Supõe a mistura acima, a leitura já corrigida, 30 dias, pico de 10% do dia em uma hora e 10 ms de processador por pedido. O custo da IA usa a reserva máxima, então tende a ser menor.

| Ativos por dia | Pedidos por pessoa | Pedidos por dia | Pico por segundo | Custo mensal sem IA | Com Workers AI |
|---|---|---|---|---|---|
| 1% (10 mil) | 5 | 50 mil | 1,4 | US$ 5 | US$ 59 |
| 1% | 15 | 150 mil | 4,2 | US$ 31 | US$ 201 |
| 5% (50 mil) | 5 | 250 mil | 6,9 | US$ 84 | US$ 370 |
| 5% | 15 | 750 mil | 21 | US$ 358 | US$ 1.221 |
| 20% (200 mil) | 5 | 1 milhão | 28 | US$ 495 | US$ 1.647 |
| 20% | 15 | 3 milhões | 83 | US$ 1.603 | US$ 5.064 |

Todos os cenários passam do plano gratuito. O armazenamento extra (US$ 0,75 por GB) fica de fora. Sem a correção e com 50 mil itens, só a leitura do D1 custaria de US$ 17 a US$ 2.497 por mês. O código atual impede gasto pago com IA: chegar a esses volumes exige decisão do proprietário e mudança revisada.

**Vazão do D1.** Um banco faz uma consulta por vez. Com 8,8 idas por pedido, o teto teórico é de 114 pedidos por segundo se cada ida levar 1 ms, e de 23 se levar 5 ms. O tempo real na Cloudflare não foi medido. Portanto, um banco só pode não aguentar a partir de 5% de ativos com 15 pedidos.

## O que precisa crescer, em ordem

1. **Sem custo:** corrigir a leitura ao gravar pesquisas; juntar as gravações de cada pedido em menos idas (cada linha a menos por pedido poupa cerca de US$ 90 por mês no maior cenário); fazer a escrita pela IA também esperar o primeiro pedido; só remover do KV o que foi gravado nele.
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
