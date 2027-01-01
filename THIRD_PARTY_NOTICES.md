# Avisos de código de terceiros

Trechos adaptados de outros projetos. Todos foram alterados em relação ao original. As bibliotecas do aplicativo estão em `apps/android/THIRD_PARTY_LICENSES.md`; os textos completos das licenças acompanham o aplicativo em `apps/android/app/src/main/assets/licenses` e aparecem em Licenças.

| Projeto | Commit | Arquivo de origem | Licença | Onde foi usado |
|---|---|---|---|---|
| [OpenVoiceOS/ovos-YesNo-plugin](https://github.com/OpenVoiceOS/ovos-YesNo-plugin) | `04bec7dc069aad3391ccb63c28cc8715d7b09337` | `ovos_yes_no/locale/pt-BR/yesno.json` | Apache-2.0 | Asked.java: palavras de sim e de não |
| [iZenrix/blur-check](https://github.com/iZenrix/blur-check) | `0bf29c0bb0d8ba1239e1641d6d4ba09821b9baaf` | `lib/src/metrics/laplacian_variance.dart` | MIT | CaptureQuality.java e vision/index.ts: variância do Laplaciano, passada de Dart para Java e TypeScript, com limites próprios |
| [scikit-image/scikit-image](https://github.com/scikit-image/scikit-image) | `52119f7c079d200725812d32f4c8cfe7be1d2d74` | `skimage/measure/_blur_effect.py` | BSD-3-Clause | CaptureQuality.java e vision/index.ts: medida de desfoque, passada de Python para Java e TypeScript |
| [gitleaks/gitleaks](https://github.com/gitleaks/gitleaks) | `5f6ec56cfa6f8c67648d863582c7ae2f206d5c1c` | `config/gitleaks.toml` | MIT | scripts/secrets.ts e Redactor.java: formatos npm, Hugging Face, Stripe e chave privada |
| [Yelp/detect-secrets](https://github.com/Yelp/detect-secrets) | `5e141933554a0b74e7341841f318be21e895339c` | `detect_secrets/plugins/aws.py e jwt.py` | Apache-2.0 | scripts/secrets.ts e Redactor.java: prefixos da AWS e forma do JWT; a verificação pela rede ficou de fora |
| [ACRA/acra](https://github.com/ACRA/acra) | `fc20a41090cde31290a7f6e5cd881a4896a4bbb1` | `acra-limiter/…/LimitingReportAdministrator.kt` | Apache-2.0 | ProcessEnd.java: contagem por tipo dentro de uma janela, passada de Kotlin para Java |
| [google/Accessibility-Test-Framework-for-Android](https://github.com/google/Accessibility-Test-Framework-for-Android) | `c65cab02b2a845c29c3da100d6adefd345a144e3` | `checks/TextContrastCheck.java e SpeakableTextPresentCheck.java` | Apache-2.0 | ScreensTest.kt, só em teste: nome dos controles e contraste dos textos, refeitos em Kotlin |
| [AmenRa/ranx](https://github.com/AmenRa/ranx) | `7363db0c35e92e90d6fa6fe73907b760678f765e` | `ranx/metrics/ndcg.py` | MIT | Bench.java, só em teste: nDCG, passado de Python para Java |
| [google/libphonenumber](https://github.com/google/libphonenumber) | `ab26fc93529a2ed465456ea565f01aeeeca11bb4` | `PhoneNumberUtilTest.java` | Apache-2.0 | WhatsAppTest.kt, só em teste: número brasileiro de exemplo |
| [sqlcipher/sqlcipher-android](https://github.com/sqlcipher/sqlcipher-android) | `3645fc3dd799365fffa611a16132887f479a0631` | `ImportUnencryptedDatabaseTest.java` | BSD-3-Clause | CipherDb.java: passagem do banco aberto para o cifrado (`ImportUnencryptedDatabaseTest.java`); a biblioteca 4.22.0 acompanha o aplicativo, com a LibTomCrypt (domínio público) dentro |

O limite para demoras acima da última faixa (`apps/api/src/limits.ts`) segue a ideia do HdrHistogram, sem trecho copiado.

## Avisos

### sqlcipher-android

```
Copyright (c) 2008-2023, ZETETIC LLC
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:
    * Redistributions of source code must retain the above copyright
      notice, this list of conditions and the following disclaimer.
    * Redistributions in binary form must reproduce the above copyright
      notice, this list of conditions and the following disclaimer in the
      documentation and/or other materials provided with the distribution.
    * Neither the name of the ZETETIC LLC nor the
      names of its contributors may be used to endorse or promote products
      derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY ZETETIC LLC ''AS IS'' AND ANY
EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL ZETETIC LLC BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### blur-check

```
MIT License

Copyright (c) 2026 iZenrix

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### scikit-image

```
Copyright (c) 2009-2022 the scikit-image team

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:
1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.
3. Neither the name of the University nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
``AS IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE HOLDERS OR
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### gitleaks

```
MIT License

Copyright (c) 2019 Zachary Rice

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### ACRA (NOTICE)

```
Application Crash Reporting for Android
Copyright (c) 2013 Kevin Gaudin
http://acra.ch

This product is licensed under the terms of the Apache Software License 2.0. See the LICENSE file for the full license text.
```

### ranx

```
MIT License

Copyright (c) 2020 Elias Bassani

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
