# Integração com o Android (ELONEXT AI UNIVERSAL)

Nada foi alterado no repositório POCO. Este documento é a instrução para o agente que cuida do Android. Conferido em 28/12/2026 contra a `main` do POCO, commit `8c828b8` (aplicativo 0.16.0), com `integration/poco/check.sh` (12 verificações).

O aplicativo 0.16.0 já usa a central: conta por convite ou código, perguntas, sincronização e revisão de resposta errada. **Ele continua funcionando sem nenhuma mudança.** O que segue é a atualização seguinte.

| O que entregar ao agente | Valor |
|---|---|
| Commit do NEXUS a copiar | `a44a987` |
| Contrato | v1, `packages/contracts/openapi.json`. Só cresceu: o `feedback` aceita também `unhelpful` |
| Endereço da central | `https://elonext-nexus.junhodorval649.workers.dev` |
| Segredo no aplicativo | Nenhum. Os identificadores do Firebase são públicos |
| Testes de contrato | `sdk/java`: `./gradlew test` (18). Adaptador: `integration/poco/check.sh <clone> <revisão>` (12) |
| Prova cruzada | `NexusLiveTest` do próprio POCO contra esta central, em cópia local: 30 de 30 com o SDK atual do aplicativo e 32 de 32 com o novo. Nenhum aparelho foi usado |

## O que muda para o aplicativo

Copie de novo, sem editar, `sdk/java/src/main/java/tech/elonext/nexus/`. O adaptador `NexusCentral` daqui já é igual ao do aplicativo.

| Novo no SDK | Para quê |
|---|---|
| `proof(fornecedor)` | A mudança proposta em `nexus-sdk-app-check.patch`. Envia a prova só no cadastro e nas perguntas; se o fornecedor falhar, o pedido segue sem ela |
| `registerGoogle(versão, aparelho, idToken)` | Entrar com Google sem convite nem código |
| `linkGoogle(idToken)` | Juntar uma conta feita por convite à do Google, sem perder o que foi sincronizado |
| `signOut()` | Tirar o aparelho da conta e apagar a credencial. Hoje "Desconectar" só apaga no celular, e o aparelho continua listado na conta |
| `feedback(id, "unhelpful")` | "Não foi útil" sem dizer que está errada: registra e não abre revisão. Para erro, continue usando `wrong` |

## Voz: transcrição e pacotes

Contrato v1, só com acréscimos. Ainda não publicado.

- `transcribe(wav, autorizado, nomes)`: WAV de 16 kHz, até 15 segundos. Peça consentimento antes. A central exige `X-Elonext-Voice-Consent: 1` em cada envio; sem ele responde 403 `consent_required`. Envie também a prova do aplicativo (`X-Firebase-AppCheck`), como nas perguntas. São até 150 tentativas por conta e por dia, contando silêncio. A central não guarda o áudio nem o texto. Resposta 429 é cota do dia: use o reconhecimento do aparelho; as perguntas continuam funcionando. Nomes de contato em `x-nexus-names` são opcionais e também pedem consentimento.
- `packs()` e `downloadPack(...)`: lista com tamanho e download que continua de onde parou. Fixe no aplicativo a soma SHA-256 de cada pacote e confira o arquivo inteiro antes de usar.

## Operação final: atualização, aparelhos e diagnóstico

Contrato v1, só com acréscimos. O aplicativo 0.17.0 continua funcionando sem mudar nada. A coordenação entre os dois agentes está na issue 7 do repositório POCO.

### Atualização do aplicativo

1. `update(pacote, versionCode, SDK_INT, SUPPORTED_ABIS, "stable")` devolve a versão mais nova que serve no aparelho, ou null. Consulte ao abrir, no máximo uma vez a cada seis horas, e no botão "Procurar atualização".
2. Mostre `versionName`, `size` e `notes`. Baixe só depois do toque, e em rede medida avise antes.
3. `download(versão, arquivo, progresso)` continua de onde parou, inclusive depois de fechar o aplicativo, e só entrega o arquivo com a soma certa.
4. **Antes de instalar, confira no arquivo baixado:** pacote igual, `versionCode` maior e certificado igual ao do aplicativo instalado (`GET_SIGNING_CERTIFICATES` nos dois). A central já recusa APK de outro certificado, mas ela nunca é a única garantia.
5. Instale com `PackageInstaller`. O Android sempre pede a confirmação; a permissão é `REQUEST_INSTALL_PACKAGES`. Não existe atualização silenciosa.

O pacote de teste `tech.elonext.ai.homologacao` (ELONEXT TESTE) sai só no canal Beta e o oficial, só no Stable; a central recusa o contrário. No aplicativo de teste, consulte com `package=tech.elonext.ai.homologacao&channel=beta`. Essa consulta e o download em `/v1/updates/{id}` exigem a credencial do aparelho: sem conta, a versão de teste não existe, nem em `/v1/downloads`, que lista só o Stable. Por isso `NexusReleases`, que não usa conta, serve só ao aplicativo oficial.

| Rota, com `Authorization: Bearer <credencial nxd_ do aparelho>` | Devolve |
|---|---|
| `GET /v1/updates?platform=android&package=tech.elonext.ai.homologacao&channel=beta&version_code=N&sdk=N&abi=arm64-v8a` | `{"update": {...}}` ou `{"update": null}` |
| `GET /v1/updates/{id}/pieces` | `{"size", "sha256", "part_size", "hashes"}` |
| `GET /v1/updates/{id}`, com `Range: bytes=a-b` | O arquivo ou o pedaço, `206` |

Quem escolhe o número da próxima compilação lê `last_codes` em `/v1/downloads`: `{"tech.elonext.ai": 1900, "tech.elonext.ai.homologacao": 1901}`, o maior `version_code` já usado por pacote, em qualquer canal e mesmo que retirado. Quem assina lê `package` em cada item de `builds`, em `/v1/publisher`, e escolhe a chave por ele.

### Operações entre aparelhos

Exige a permissão `sync_operations`, ligada pela pessoa.

| Passo | Chamada | Cuidado |
|---|---|---|
| Pedir | `createOperation(id, título, comando, argumentos, alvo)` | Grave o `id` antes de enviar. Repetir com o mesmo não duplica |
| Receber | `operations(rev)` | Ao abrir, ao voltar a rede e junto da sincronização. Nunca em laço |
| Executar | `claimOperation(id)` | 409: outro aparelho pegou. Não execute. Ação sensível ainda pede a confirmação da pessoa aqui |
| Andamento | `changeOperation(id, "running", lease, …)` | Antes de dois minutos sem notícia. 409: foi cancelada, então pare |
| Encerrar | `"done"` ou `"failed"` | Só `done` depois de conferir o resultado real |

Quem some por mais de dois minutos deixa a operação pausada. Ninguém a refaz sozinho: a ação pode ter acontecido antes da queda. A pessoa decide em "Tentar de novo".

A lista de comandos ganhou `operation`, com `action` igual a `status`, `cancel`, `retry` ou `resume`: "o que você estava fazendo?", "cancela", "tenta novamente", "continua trabalhando".

### Relatório de diagnóstico

`report(corpo)` envia só depois de a pessoa ver o conteúdo e tocar em enviar. A central aceita códigos em minúsculas e números, e recusa texto livre. Mostre o número devolvido: é por ele que o painel acha o relatório. Exemplo em `apps/api/test/universal.test.ts`.

### Ghost One no Android

O shader aprovado é GLSL ES 1.00 e está em `packages/design/src/ghost.ts`, com as posturas em `POSES`. Os estados têm os mesmos nomes. Duas posturas só do Android, do protótipo aprovado: segundo plano (`w .16, l .048, r .048, c -1.1, pit .16, br .7, og .1`) e jogo (igual ao repouso, com metade do tamanho e 90% recolhido na borda). Em repouso não desenhe quadros.

## Entrar com Google dentro do aplicativo

1. O aplicativo faz o login com o Firebase Authentication e obtém o `idToken` do Firebase, não o do Google.
2. Chama `registerGoogle` em até dez minutos depois do login. A central confere assinatura, projeto, e-mail verificado e se a conta foi revogada.
3. A central devolve a credencial do aparelho, que fica no Android Keystore. O `idToken` não é guardado, e o uso diário não pede nada.

Durante a homologação, só a conta principal cria cadastro com Google. As outras recebem 403 até o proprietário abrir o cadastro no painel. Quem já tem conta vinculada entra normalmente.

Sem o login dentro do aplicativo, o caminho atual continua valendo: abrir `/entrar` no navegador e digitar o código.

## App Check no Android

A central já confere a prova e, por enquanto, só mede. **É outra configuração, diferente da Web:** a Web usa reCAPTCHA Enterprise e o App ID `1:…:web:…`; o Android usa Play Integrity e um App ID `1:…:android:…` para cada pacote. A prova de um não vale no outro.

- Cabeçalho: `X-Firebase-AppCheck`, no cadastro e nas perguntas.
- Os App IDs Android aceitos ficam em `FIREBASE_ANDROID_APP_IDS`, na Cloudflare, separados por vírgula. Se a exigência for ligada sem eles, a central recusa todos, em vez de aceitar qualquer aplicativo do projeto.
- O aplicativo é distribuído fora da Google Play: **não exija** `PLAY_RECOGNIZED` nem `LICENSED`, só a integridade do aparelho.
- O limite gratuito é de 10.000 verificações por dia. Reaproveite a prova até ela vencer.
- A exigência (`appcheck.android`) só é ligada no painel depois que aparelhos reais aparecerem em `ok`.

## Todas as marcas

Nada no contrato, no SDK ou na central depende da marca. O que muda entre aparelhos:

| Situação | O que acontece |
|---|---|
| Android 8.1 ou mais novo, processador ARM de 64 bits | É o que o aplicativo 0.16.0 aceita (`minSdk 27`, `arm64-v8a`). Aparelho só de 32 bits não instala |
| Xiaomi, POCO, Samsung, Motorola, Realme, Oppo, Vivo e outras com serviços Google | Mesmo caminho para todas |
| Sem serviços Google, como Huawei recentes | Sem login Google nativo e sem prova do App Check. Entra pelo navegador ou com código, e funciona enquanto a exigência do Android estiver desligada |
| Fabricante que restringe segundo plano | A sincronização pode atrasar; perguntas não são afetadas |

Para o agente do Android, os três achados de segurança estão em [SECURITY_REPORT.md](SECURITY_REPORT.md), P1 a P3.

## Como se comporta

| Assunto | Comportamento |
|---|---|
| Modos | Offline: nunca chama. Híbrido: local primeiro, central quando falta. Online: a mesma cadeia, decidida pela política que o POCO já tem |
| Tempo limite e pausa | Configuráveis em `timeouts`; depois de falha ou limite, `ready()` fica falso até a hora de tentar de novo |
| Cancelamento | Interromper a thread fecha a conexão |
| Respostas em partes | O SDK entrega; o adaptador não repassa, porque a central pode trocar o texto depois de conferir e o aplicativo atual não desfaz o que mostrou |
| Cache | 50 MB por padrão, configurável, só de resposta com fonte; as mais antigas saem primeiro |
| Sincronização | Por revisão, só o que mudou, repetição sem duplicar; quem agenda é o aplicativo (WorkManager, com rede e bateria) |
| Comandos | Comando vindo da rede é ignorado. Quem executa é a lista do próprio aplicativo |

## Matriz de compatibilidade

| Item | Estado |
|---|---|
| Java 8, sem dependência | Testado no computador, 18 testes |
| Fontes da `main` do POCO (`8c828b8`) | Compila e passa em 12 verificações no computador |
| `NexusTokenStore` com a API 35 | Compila; não foi executado |
| Android 8.1 (API 27) ao 15 (API 35) | Usa só APIs presentes desde a 23; não testado em emulador nem aparelho |
| POCO X8 Pro com HyperOS | Não testado |
| Samsung, Motorola, Xiaomi e outros | Não testado. Economia de bateria do fabricante pode adiar a sincronização |
| Streaming, cancelamento e troca de rede no aparelho | Não testado |

Os exemplos de `packages/contracts/fixtures` são os mesmos nos testes de TypeScript, Java e do adaptador. O contrato está em `packages/contracts/openapi.json`.
