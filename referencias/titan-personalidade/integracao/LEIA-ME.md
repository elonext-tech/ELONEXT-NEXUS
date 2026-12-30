# TITAN PERSONALITY ENGINE — integração ao ELONEXT NEXUS

**Status:** pacote independente, validado localmente. Não publicado. Nenhum repositório alterado.

## 1. Identidade

TITAN é a voz/persona do ELONEXT, não um novo produto, novo modelo, nem uma nova voz de síntese. Inteligência e conhecimento continuam com os provedores/roteador existentes. A personalidade controla *como* responder, nunca o que é verdadeiro, que ferramentas existem, ou se uma ação foi concluída.

110 situações × 10 estilos = 1.100 combinações normativas. Contextos sensíveis forçam tom calmo, críticos forçam comunicação direta; essa convergência é intencional. As 1.100 não são 1.100 IAs independentes, nem respostas fixas. A lista completa está em catalogo/TITAN_1100_COMPORTAMENTOS.csv e JSON. A matriz é para revisão, não vai ao prompt nem precisa ser baixada pelo usuário.

Tratamentos opcionais: meu rei, meu bem, minha rainha, princesa, senhor, senhora, amigo, amiga, chefe, campeão, campeã e nome escolhido. Só se escolhidos e consentidos pelo usuário; padrão neutro. Não presume gênero, idade, renda, cultura, nacionalidade, religião, condição de saúde ou tipo de relacionamento. Sem romance simulado, dependência, intimidade automática, pressão ou bajulação.

## 2. Planta de integração incremental

```
                         ADM (proprietário)
                   configuração por campos permitidos
                    preview / revisão / rollback / audit
                                  |
                          Config versão N
                         cache curto no servidor
                                  |
 Android / Windows / Web --> central NEXUS --> roteador e segurança existentes
       preferência da conta       |                     |
                        TITAN Personality Engine        |
                          contexto + estilo             |
                          plano curto de tom --------> Gemini / fallback existente
                          resposta local simples (sem modelo)
                          gesto candidato (evento confirmado) --> GHOST ONE existente
```

- Copiar somente `packages/personality/` para o NEXUS, em **um PR existente** após concluir MASTERKIT e obter aprovação.
- Não criar outro repositório. POCO permanece somente fonte de recuperação conforme decisão do proprietário.
- Não carregar a matriz inteira no APK, no HTML principal nem nos prompts. Pacote fonte separável e compilado com Worker; catálogo efetivo tem 110 regras-base + 10 perfis.
- ADM controla configuração *de dados* via API protegida e armazenamento existente. Não baixar JavaScript arbitrário, carregar prompt livre ou instalar DLL/plugin remoto.
- Sistema Android atual só recebe estilos do servidor em conversas que passam pela central. Mudanças em código nativo, voz, autenticação, permissão, renderer ou UI ainda podem exigir nova versão assinada; alterações de preferências/limites do servidor não exigem assinar novamente um APK que já consome a central.

## 3. Pontos reais consultados (PR 42, branch verificável no momento da leitura)

A implementação atual separa rotas locais, cache, conhecimento e modelo, em `apps/api/src/ask.ts`. A constante VOICE define o tom e MANNER a forma da resposta; `write` cria o system prompt e chama os provedores; `finish` escreve respostas com fontes; `smallTalk` de `packages/core/src/conversation.ts` trata conversa rápida; `remembered` preserva contexto de até 12 falas com redução de dados pessoais. O repo já usa workspaces `packages/*`, e `apps/web/src/admin.tsx` é o ADM.

Integração recomendada (reconfira os caminhos na ponta atual, não sobrescreva o trabalho do Claude):

1. Registrar workspace `@nexus/personality` nos dependentes necessários; atualizar lockfile apenas uma vez. Não há dependência de npm adicional.
2. No servidor, carregar política e preferências validadas a partir do mecanismo de flags/configurações e conta existentes. Não criar outra memória. Mapear somente preferências explícitas. Revogação deve ser aplicada antes da próxima resposta.
3. No ramo existente `intent.type === 'chat'`, experimentar `localReply({ text, language, turnIndex, lastVocativeTurn }, config, prefs)`. Quando nulo, manter `smallTalk` original.
4. Em `write`, incorporar `resolvePersonality(...).instruction` apenas nas respostas conversacionais livres/não compartilháveis. Manter VOICE como fallback e **preservar as regras de segurança, evidência, privacidade e capacidade reais**. Em respostas com fonte/trecho, cache compartilhado ou resposta reutilizável, use `grounded:true` ou `sharedAnswer:true`, e preserve resposta neutra. Não inserir o nome/apelido no conteúdo salvo ou enviado ao provedor. Não duplicar system prompts inteiros.
5. Eventos de execução vêm exclusivamente dos retornos internos confiáveis. Não mapear campos arbitrários enviados pelo cliente para trustedEvent, outcomeVerified ou safetyLevel. MotionSuggestion é apenas um candidato; o renderer deve aceitar só IDs presentes e eventos validados, preservar as prioridades de segurança do GHOST ONE.
6. Respeitar a função `instant`, streaming/reset/cancelamento, `privacy.ts`, `shareable`, política de treinamento, cotas, fontes, verificação e desligamento do microfone. Não alterar seleção de Gemini ou fallback.
7. Para apelidos durante a conversa, por enquanto a saída local de saudações/despedidas/agradecimentos é suportada. A extensão para TTS/streaming conversacional depende da revisão de segurança e implementação da camada de apresentação. Não colocar nome pessoal na instrução do modelo, nem rasurar/duplicar frases no streaming. Não inventar entrega de memória persistente, dado pessoal ou reação.

**Cuidado com cache:** fatos reutilizados continuam neutros. Nunca salvar resposta personalizada num cache compartilhado; evitar qualquer reestilização que modifique citações, números, verificação ou o status confirmado de uma ferramenta.

## 4. ADM — uma seção Personalidade

- status habilitado/desligado e versão do catálogo;
- padrão global selecionável (10 estilos);
- humor máximo (0/1/2);
- permitir tratamentos opcionais (sim/não);
- simulador de situações; exemplo editorial e regra real selecionada;
- salvar revisão, comparar diffs de campos e restaurar revisão anterior;
- histórico e auditoria com ator, revisão, evento e instante; nunca registrar falas, apelidos pessoais, chaves ou prompts completos;
- não editar perfis particulares de outras pessoas; elas controlam seu próprio tratamento em Ajustes.

Use o controlador `@nexus/personality/admin`. O adapter exige verificação de sessão de proprietário produzida no servidor e login recente para mutações. Reuse guardas existentes de CSRF, origem, limite de requisição e autenticação; o pacote não cria sessões, não lê segredos e não publica rotas. Persistência deve efetuar CAS e auditoria atomically no armazenamento já usado, com reversão versionada. A função de cache na Central é opcional, com invalidação e fallback seguro para VOICE existente se a leitura falhar.

A proposta de contrato está em `integracao/contratos-adm.json`. Os exemplos são pseudoadaptação TypeScript, não um patch aplicado: validar a implementação de persistência, tipos de principal e guarda de rotas existentes antes de conectar.

## 5. Preferência individual e memória

Só gravar preferências mediante seleção explícita via conta autenticada (ou preferência local quando sem login). Consentimento para vocativo separado de consentimento de sincronização e compartilhamento de dados. Alterações de humor e tom são enumerações de dados; não há prompt livre do usuário no ADM. Revogação: limpar tratamento e nome preferido, invalidar caches de sessão; não transformar conversa em perfil psicológico permanente. A proteção e exclusão existentes devem se aplicar à nova preferência.

## 6. Verificação antes de integrar

- Local: `cd packages/personality && npm run test:personality` ou `node --test test/engine.test.mjs test/admin.test.mjs`.
- 28 testes automatizados isolados aprovados; 1.100 combinações examinadas dentro do teste de matriz. Contagem não equivale a 1.100 conversas produzidas pelo Gemini.
- Validar adaptação no modelo Gemini real, outro provedor configurado, fluxo offline, cache neutro, latência e tokens reais, sessão do ADM e persistência real. Testar língua e gênero de tratamento sem inferência. Comparar precisão de fatos antes/depois.
- Repetir regressão da NEXUS/Android/Windows e validar no aparelho. Nenhuma chamada real a Gemini, Cloudflare, Firebase, nenhum APK ou assinatura nesta fase.
- Não publicar o arquivo de demonstração nem os catálogos extensos no site; entregar somente código revisado, módulo e configuração no repositório.

## 7. Critérios de aceitação (não declarar atingidos antes da prova)

- Nenhuma nova chamada de IA somente para classificar o estilo.
- Prompt de personalidade <=750 caracteres (medir tokens reais com provedor; não prometer um número).
- 1.100 regras com ID único e comportamento sensível sobrepondo humor.
- Nenhum tratamento íntimo sem consentimento; nenhum apelido/nome no cache compartilhado ou instrução do provedor.
- Nenhum comando, áudio, rede ou memória inventados pela personalidade.
- Preferências do usuário revogáveis, a política global tem revisão/rollback; ADM apenas proprietário, mutação com autenticação recente.
- Nenhuma falha de regressão e prova física da conversa natural com TITAN por voz.
