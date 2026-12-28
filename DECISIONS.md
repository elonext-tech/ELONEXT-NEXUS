# Decisões

| # | Decisão | Motivo | Custo aceito |
|---|---|---|---|
| 1 | Um Worker para API, site e painel | Um endereço, uma publicação, sem chamada interna que gaste cota | Tudo sai do ar junto |
| 2 | D1 é a única fonte da verdade | Plano gratuito falha ao passar do limite, sem cobrar | Escrita limitada por dia |
| 3 | KV só para respostas muito pedidas | São mil gravações por dia | Ganho só no que se repete |
| 4 | Vectorize fora | A documentação diverge sobre o plano gratuito | Busca por texto e equivalência de sentido, sem vetores em produção |
| 5 | Supabase só como cópia | Outra empresa, formato aberto | Cópia de 200 itens por dia |
| 6 | Turso como reserva manual | Troca automática dividiria os dados | Alguém precisa decidir |
| 7 | Firebase só para login; Firestore negado | Evita um segundo banco de dados pessoais | Sem o login do Google, a conta vive nos aparelhos |
| 8 | Neon e Upstash sem uso | Repetiriam Supabase, KV e D1 | Contas paradas |
| 9 | Modelos por lista fechada de nomes exatos, com data e prova | O final `:free` ou o nome não prova que é gratuito | Modelo novo exige revisão |
| 10 | Custo maior que zero desliga o provedor | Última barreira contra cobrança | Pode parar por engano do provedor |
| 11 | Gemini desligado de início | Não há como a central ver se o projeto tem faturamento | Imagem depende de conferência humana |
| 12 | Resposta de modelo não vira conhecimento | Termos dos provedores e risco de erro repetido | Mais pesquisa em fonte aberta |
| 13 | Resposta pronta só com pergunta igual | Parecido não é igual: "capital da Austrália" e "da Áustria" | Menos reaproveitamento |
| 14 | Tauri 2 com a mesma interface web | Uma tela para manter; binário pequeno | Depende do WebView do sistema |
| 15 | No computador, lista fechada de ações, sem shell | Texto de modelo não pode virar comando | Aplicativo novo exige código |
| 16 | Cofre do sistema para o acesso; sem ele, só até fechar | Nada de credencial em arquivo aberto | Entrar de novo em alguns Linux |
| 17 | Publicação pela montagem da própria Cloudflare (Workers Builds), só da `main`; sessão do Claude ou GitHub como alternativas | O GitHub Actions da organização está parado por cobrança, e o orçamento é zero | Depende de aceitar o PR na `main` |
| 18 | Design por contrato, sem arte provisória | O design oficial está em outro projeto | Interface sóbria até ele chegar |
| 19 | Homologação real feita pela própria central, por agendamento, com resultado público por sete dias | Só ela tem os segredos; assim ninguém precisa mostrá-los nem abrir o painel | Quem tiver o endereço vê quais serviços funcionam |
| 20 | Resultado da homologação fecha um dia depois da última prova; muda a decisão 19 | Terminadas as provas, não há motivo para ficar aberto | Para mostrar depois, é preciso ligar `homologation.public` |
| 21 | Freio de rajada na memória, e não o limitador da Cloudflare | Não há confirmação de que o limitador seja gratuito | O freio é aproximado; os tetos diários seguram o resto |
| 22 | App Check mede antes de exigir | Exigir de início derrubaria aparelhos legítimos | A proteção só vale quando for ligada |
| 23 | Aparelho sem uso por 365 dias perde o acesso, e conta inalcançável é apagada | Guardar dado sem finalidade contraria a LGPD | Quem não vinculou o Google perde a memória depois de um ano parado |
| 24 | Login com Google numa página só dele, `/entrar` | O código do Google e a política de segurança mais aberta ficam fora da conversa e do painel | Mais uma página; a prova do App Check na Web vale para entrar e vincular, não para cada pergunta |
| 25 | Publicar mantém as variáveis comuns do painel da Cloudflare (`keep_vars`) | Sem isso, cada publicação apagaria o que foi gravado lá | Tirar uma variável exige apagar no painel |
| 26 | Nome próprio composto só responde quando aparece inteiro na pergunta | "Por que o céu é azul?" trazia a cidade de Céu Azul | Uma pergunta escrita muito diferente do título pode ir ao modelo sem necessidade |
| 27 | Sem trecho que responda, o modelo pode responder, marcado "sem fonte", com confiança de até 40% e sem ser guardado; muda a regra de só responder com fonte | Recusar pergunta comum era pior que avisar a dúvida | Pode errar; por isso o aviso fica junto do texto. O que muda com o tempo continua recusado |
| 28 | Uma avaliação ruim marca a resposta como contestada só quando ela saiu de fonte guardada na central | Uma conta sozinha não pode marcar qualquer pergunta para todos | A contestação de resposta sem fonte só aparece no painel |
| 29 | A definição é reescrita pelo modelo da borda, conferida contra o trecho; reprovada, sai o trecho limpo | Texto copiado da enciclopédia lia mal; só essa licença permite guardar a reescrita | Gasta neurônios na primeira vez de cada assunto |
| 30 | Painel só com a conta Google do proprietário; muda a regra do segredo com código | Pedido do proprietário: entrar sem senha adicional nem código | Quem controla essa conta Google controla o painel: ela precisa de verificação em duas etapas. A entrada antiga fica fechada e só reabre com `ADMIN_RECOVERY=on` na Cloudflare |
| 31 | Resposta certa só conta com conteúdo conferido; API que respondeu é outro número | O painel somava os dois como "certos" | Tokens por provedor valem a partir desta versão; antes só havia o total das provas |
| 32 | OpenRouter reprovado no teste fica parado 30 dias ou até um teste aprovado no painel | Pedido do proprietário: não chamar enquanto houver erro | O ajuste "Ligado" não muda; o painel mostra o motivo da parada |
| 33 | Cadastro com Google não usa convite: só a conta principal, até o painel abrir ao público | Pedido do proprietário | Com o público aberto, valem 50 contas novas por dia e o limite por endereço; sem App Check, robôs podem gastar essa cota |
| 34 | App Check aceita só o aplicativo esperado. Exigir sem ele configurado recusa todos | Outro aplicativo do mesmo projeto também recebe prova válida do Firebase | `FIREBASE_ANDROID_APP_IDS` precisa ser gravada antes de ligar a exigência do Android |
| 35 | "Não foi útil" só registra: não abre revisão nem tira a resposta do cache | Não ajudar é diferente de estar errado | O aplicativo 0.16.0 ainda envia "errada", depois de confirmar com a pessoa |
| 36 | Sequências e comparação de massa saem de regra local | São exatas, imediatas e sem custo | Cobre só os formatos testados; o resto segue para fonte ou modelo |
| 37 | Nome próprio que nenhuma fonte conhece não vai para o modelo | O modelo descrevia como real uma tecnologia que não existe | Um nome real, mas muito novo, também recebe "não encontrei" |
| 38 | O painel mostra "Não registrado" quando ninguém mediu | Zero parecia resultado | "Perguntas sem avaliação" não aparece: apagar a conta apaga as avaliações dela, e a diferença seria estimativa |
| 39 | Instituição com o nome do assunto sai das fontes quando a página do próprio assunto foi encontrada | "Instituto Allen para Ciência do Cérebro" respondia por "cérebro" | Sem a página do assunto, a instituição continua valendo; quem pergunta por ela a encontra |
| 40 | O robô é um shader próprio de 6,6 KB, carregado depois da tela, com imagem parada de reserva | Versão C aprovada pelo proprietário; sem biblioteca 3D e sem gastar quadros em repouso | Azul e âmbar entram só no robô; o esmeralda continua como destaque da interface |
| 41 | O APK oficial fica em pedaços de 2 MB no KV da própria central | O repositório do aplicativo é privado: a pessoa não baixaria de lá. O R2 pede cartão. Pedaços cabem na cota e no tempo de processamento gratuitos | A soma do arquivo inteiro é calculada no navegador de quem publica; a central confere cada pedaço, e o aparelho confere o total |
| 42 | Versão, pacote e certificado saem do APK, nunca do que foi digitado | Um erro de digitação publicaria uma atualização que não instala | A central identifica quem assinou; a assinatura completa é conferida pelo Android e pelo apksigner |
| 43 | Operação com executor sumido vira pausa, não volta à fila | Repetir uma mensagem ou ligação é pior que perguntar | A pessoa precisa tocar em "Tentar de novo" |
| 44 | Relatório de diagnóstico só aceita códigos e números | Texto livre acabaria levando conversa ou contato | Um defeito novo precisa de um código novo no aplicativo |
