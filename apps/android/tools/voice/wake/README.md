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

Os roteiros ficam em `v2/`. `embed.onnx` é o mesmo; muda só `names.bin` (3,52 MB; antes 3,51 MB). A primeira versão foi treinada com o nome sozinho e perdia "Jarvis, abre o zap".

1. `tts.py`: vozes sintéticas dizem 31 nomes sozinhos e com uma ordem, e cerca de 1.100 palavras. `listas.py` diz os nomes, as ordens e o que só mede.
2. `neg.py` e `negtrain.py`: fala humana (FLEURS pt_br) sem nenhum dos nomes prontos; treino, ajuste e teste separados.
3. `treino.py vetores 0..3`: cenas com sala, volume, tom, ruído e outra fala antes ou depois.
4. `modelo.py alinha 1500` acha onde o nome acaba dentro da ordem; `modelo.py cabeca 1 9000` treina os nomes prontos; `modelo.py palavra 7000`, o que compara um nome gravado.
5. `mede2.py pronto cab1.pkl` escolhe os limiares no ajuste e mede no teste; `mede2.py livre pal.pkl` mede nomes gravados que nunca treinaram.
6. `grava.py cab1.pkl pal.pkl 0.15 names.bin wake-parity.tsv embed.onnx`.

Mudou o arquivo, muda o número em `LightNames.NUMBERS`: as gravações antigas não servem ao novo.

No mesmo teste (vozes que não treinaram; limpo, longe e com ruído a 10 dB), antes e agora:

| | nome sozinho | nome + ordem |
|---|---|---|
| Elonext | 52 → 55 de 60 | 42 → 56 de 60 |
| Jarvis | 47 → 50 de 60 | 42 → 47 de 60 |
| Assistente | 53 → 52 de 60 | 44 → 56 de 60 |
| IT | 46 → 54 de 60 | 34 → 51 de 60 |
| Os 31 nomes prontos | 81% | 90% |
| Nome gravado pela pessoa | 94, 89, 83% → 97, 96, 93% | 50, 50, 47% → 78, 75, 71% |

Pelo código em Java, com quatro vozes e quatro nomes: 189 → 272 de 288, e nenhum falso em 16 falas sem o nome. Em 3,2 h de fala humana os nomes prontos dão de 0 a 1,9 falso por hora (antes, 0 nos quatro) e o gravado, 0,28 (antes 0,11); o reconhecedor confere o nome antes de responder. 12 de 132 cadastros simulados são recusados por gravações diferentes entre si (antes 15).

Tudo com voz sintética num computador. Não prova o acerto com pessoas nem no celular.
