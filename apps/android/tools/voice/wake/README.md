# Detector leve de nomes: como refazer

Arquivos do aplicativo: `app/src/main/assets/wake/embed.onnx` (descreve o som) e `names.bin` (nomes treinados aqui). Código: `LightWakeSpotter`.

Numa pasta de trabalho vazia, crie ligações: `work` (esta pasta), `modelos` (Kokoro e Supertonic 3), `voz` (Common Voice pt em `cv/`, FLEURS em `multi/pt_br`, ruído do DEMAND em `corpus/noise`), `tsv` (listas do Common Voice), `corpus-projeto` (`reports/voice/corpus`) e `noise` (outros ruídos do DEMAND em 16 kHz). Em `gse` ponha o `model.onnx` original. Crie também `tts` e `cv`. Python com numpy, scipy, soundfile, onnx, onnxruntime, sherpa-onnx, phonemizer-fork e espeakng-loader.

1. `export_embed.py`: tira do modelo do Google só a parte que recebe o log-mel.
2. `gen.py super|kokoro` e `gen2.py 1|2 1300` (misturas das vozes de treino do Kokoro): vozes sintéticas. `lists.py` diz que voz treina, ajusta e testa.
3. `cvload.py train 14`, `cvload.py dev 10` e `negstream.py dev`, `cvload.py test 10`: fala sem os nomes, com locutores separados. Os locutores das listas finais do projeto ficam fora.
4. `build.py` e `build.py train kokoro 12`, `super 9`, `mix1 10` e `mix2 10`: exemplos com sala, volume, tom e ruído sorteados.
5. `run_heads.py` três vezes (`96,48 10 6000 a 1`, `128,64 10 7000 b 1`, `96,48 10 6000 c 3`), `ens.py final a b c` junta, `run_eval.py final .1 kokoro,super` escolhe os limiares no ajuste e mede no teste.
6. `run_custom.py kokoro,super treina`: nome gravado pela pessoa.
7. `export.py`: grava `names.bin` e o gabarito que o teste em Java confere.

`pk.py` e `Julga.java` medem o reconhecedor completo nos mesmos sons.

As vozes que dizem os nomes são sintéticas. O resultado não prova o acerto com pessoas nem no celular.

Medida da versão 0.22.0 a 0.22.3, em 65 falas de vozes que não treinaram, sem ruído / ruído a 10 dB: Elonext 100% / 98%, Jarvis 88% / 92%, Assistente 97% / 95%, IT 69% / 68% (nome curto acerta menos; a gravação de quem usa soma ao pronto). A versão anterior acertava Jarvis limpo em 92%: esta erra 3 falas a mais em 65. Falsos dos três nomes prontos em 12,3 h de fala: 0,24 por hora. Parte das falas de teste veio de duas vozes de outro sintetizador, usadas só para medir e que não estão nestes roteiros.

## Versão 2 (0.22.4): nome e ordem juntos, 31 nomes prontos

Os roteiros ficam em `v2/`. `embed.onnx` é o mesmo; muda só `names.bin` (3,53 MB; antes 3,51 MB). A primeira versão foi treinada com o nome sozinho e perdia "Jarvis, abre o zap".

1. `tts.py`: vozes sintéticas dizem 31 nomes sozinhos e com uma ordem, e cerca de 1.100 palavras. `listas.py` diz os nomes, as ordens e o que só mede.
2. `neg.py` e `negtrain.py`: fala humana (FLEURS pt_br) sem nenhum dos nomes prontos; treino, ajuste e teste separados.
3. `treino.py vetores 0..3`: cenas com sala, volume, tom, ruído e outra fala antes ou depois.
4. `modelo.py alinha 1500` acha onde o nome acaba dentro da ordem; `modelo.py cabeca 1 9000` treina os nomes prontos; `modelo.py palavra 7000`, o que compara um nome gravado.
5. `mede2.py pronto cab1.pkl` escolhe os limiares no ajuste e mede no teste; `mede2.py livre pal.pkl` mede nomes gravados que nunca treinaram.
6. `nivel.py cab1.pkl` escolhe dois limiares por nome: **certeza** abre a conversa na hora; **dúvida** só abre se um reconhecedor deste celular escrever a fala e o nome estiver nela. Sem reconhecedor local, a dúvida é descartada e nada sai do aparelho.
7. `grava.py cab1.pkl pal.pkl 0.15 0.05 names.bin wake-parity.tsv embed.onnx` (formato EWK3; as duas margens são do nome gravado).

Mudou o arquivo, muda o número em `LightNames.NUMBERS`: as gravações antigas não servem ao novo.

Vozes que não treinaram; limpo, longe e com ruído a 10 dB:

| | nome sozinho | nome + ordem | falso por hora de fala humana (3,2 h) |
|---|---|---|---|
| 31 nomes prontos, certeza | 76% | 87% | média 0,18, pior 0,93 |
| 31 nomes prontos, com a dúvida | até 86% | até 95% | média 1,0, conferida pelo texto |
| Nome gravado, versão anterior | 94, 89, 83% | 50, 50, 47% | 0,11 |
| Nome gravado, certeza | 97, 96, 93% | 78, 75, 71% | 0,28 |
| Nome gravado, com a dúvida | até 99, 99, 98% | até 89, 85, 82% | 3,1, conferida pelo texto |

O limiar de certeza tem piso 0,8 (`grava.py`). O piso foi escolhido entre quatro valores olhando estas mesmas falas de teste, então a primeira linha da tabela pode estar um pouco otimista. Sem o piso, a certeza media 78% e 88%, com pior caso de 1,85 falso por hora. Um limiar só, como era antes de haver dúvida, media 81% e 90%, com o mesmo pior caso.

"Até": é o que o detector entrega ao reconhecedor. O acerto final também depende de ele escrever o nome.

Pelo código em Java, só com a certeza, quatro vozes e quatro nomes: 189 → 263 de 288, e nenhum falso em 16 falas sem o nome. 12 de 132 cadastros simulados são recusados por gravações diferentes entre si (antes 15).

Tudo com voz sintética num computador. Não prova o acerto com pessoas nem no celular.
