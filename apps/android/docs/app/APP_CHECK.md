# App Check com Play Integrity

**Situação: o aplicativo oficial envia a prova desde a 0.23.4, e a central apenas mede.** Nada bloqueia o aplicativo.

O APK não leva biblioteca do Firebase. `AppCheck.java` faz os mesmos três passos dela pela API pública (desafio, Play Integrity, troca) e `AppProof.java` usa só a biblioteca Play Integrity do Google. A chave pública do projeto vem da central, não do APK. Sem Play Services, sem rede ou sem a prova, o pedido segue sem ela; a espera é de no máximo 1,5 s, e um celular que não conseguiu só tenta de novo depois de 10 minutos.

O que vai ao Google: o pedido de verificação do aparelho e do aplicativo. Nada do que a pessoa escreve, diz ou guarda.

Verificado: a troca em teste com servidor local; o cadastro do aplicativo, porque o Firebase respondeu ao pedido de desafio. **Nenhuma prova real foi emitida**: só um celular com o APK assinado consegue.

## Configuração para um app instalado fora da Google Play

| Opção no Firebase › App Check › Play Integrity | Valor | Motivo |
|---|---|---|
| `PLAY_RECOGNIZED` | **não exigir** | vem ligado de fábrica, e um APK instalado por arquivo nunca o recebe: todos seriam recusados |
| `LICENSED` | **não exigir** | só existe para quem instalou pela Play |
| Integridade do aparelho | `MEETS_DEVICE_INTEGRITY` | é a recomendada pelo Google para distribuição só fora da Play |
| Integridade básica ou forte | não usar | no Android 13 ou mais novo, quem instala fora da Play não recebe esses sinais |

Fonte: [documentação do Firebase](https://firebase.google.com/docs/app-check/android/play-integrity-provider).

## Ordem para ligar

1. Feito pelo proprietário: cadastro de `tech.elonext.ai` no Firebase com o certificado oficial e Play Integrity.
2. Gravar o ID público do aplicativo em `FIREBASE_ANDROID_APP_IDS`, nos segredos do repositório, e publicar a central.
3. Usar no POCO X8 Pro e olhar as contagens `ok`, `missing` e `invalid` da central.
4. Só com os aparelhos reais em `ok`, o proprietário liga a exigência no painel (`appcheck.android`). Se algo falhar, desligar lá vale na hora.

A edição de teste (`tech.elonext.ai.homologacao`) não envia prova.
