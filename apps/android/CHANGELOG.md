# Histórico de versões

## Aplicativo ELONEXT AI UNIVERSAL 0.23.12

Conferidas em teste automático; falta repetir no celular.

- "Muda o lembrete do remédio pras 9" muda o que já existe. Antes criava um segundo lembrete.
- "Às 8 e às 20" cria os dois horários.
- "Quais são meus lembretes" mostra a lista mesmo depois de uma conversa sobre lembretes.
- "Muda pro modo silencioso" e "divide a conta de 120 pra 4" são resolvidos no celular.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.11

Conferidas em teste automático; falta repetir no celular.

- "Não me lembra de nada hoje" e "não me lembro do nome dele" não criam mais lembrete.
- "Não liga a lanterna" é respondido na hora, sem ir à central.
- Plural falado ("quais lembrete eu tenho"), duas coisas numa ordem ("liga a lanterna e o bluetooth"), "qual o dobro de 37" e "2 kilos e meio".
- "O que eu anotei sobre leite" procura nas anotações do aparelho.
- "Tô sem internet?", "bota o modo escuro" e "mostra meus alarmes" usam o que o celular já tem.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.10

Conferidas em teste automático; falta repetir no celular.

- Pedido indireto: "dá um jeito de abrir a calculadora", "me empresta a lanterna", "preciso da câmera agora".
- "Tenho 3 notas de 20 e 2 de 5, quanto eu tenho?" soma o dinheiro; "5 km por dia, quantos em 2 semanas?" converte a semana em dias.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.9

Achadas por um laboratório que inventa frases e confere o sentido. Conferidas em teste automático; falta repetir no celular.

- Ordem dita de qualquer jeito: "preciso que você abaixe o som, tá?", "dá um jeito de desligar a lanterna", "aumenta o volume que não tô ouvindo", com erro de digitação, e as mais comuns em espanhol e inglês.
- "Abre a câmera, aliás, a calculadora" faz o que foi dito por último.
- Contar que alguém ligou a lanterna, ou perguntar sobre isso, não executa nada.
- "Resuma: ...", "corrige: ..." e "repita: ..." trabalham o texto e nunca executam o que está nele.
- Contas contadas em história: quem tinha, ganhou, perdeu, desceu, subiu; troco, divisão e idade. Dão o passo a passo, sem internet.
- "Se hoje é quinta, que dia é daqui a 10 dias?" responde pela hipótese, não pelo relógio.
- SMS pode levar o texto pronto. O envio continua sendo o seu toque.
- Telefone com DDD, sem o +55, também é retirado antes de qualquer pedido sair do celular.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.8

Correções achadas no reteste da 0.23.7 no celular. Conferidas em teste automático; falta repetir no celular.

- Traduzir, resumir e escrever vão direto para a central. Com a busca na internet ligada, o aplicativo pedia antes para procurar o pedido na Wikipédia, com Confirmar e Cancelar.
- Falar de livros em geral ("quem escreveu...", "quantos livros sobraram") não é mais tomado como pergunta sobre os seus documentos. "Meu livro" e "no livro" continuam só no celular.
- "Quantos sobraram?" leva junto a frase de antes.
- "Soletre casa" responde na hora, sem internet.
- "A capital do Brasil é Buenos Aires?" é corrigida na hora, sem internet.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.7

Correções do que falhou nos testes feitos no celular com a 0.23.4. Conferidas em teste automático; falta repetir no celular.

- Conta em sequência por extenso: "multiplica esse resultado por 3", "divide por 2", "soma 8 nesse resultado".
- "Responda só a palavra X" e "repita a palavra X" respondem só a palavra, no próprio celular.
- O que você diz que vale "nesta conversa" é lembrado até a conversa acabar, só na memória do celular.
- "Explique a frase abra a calculadora" é pergunta, não ordem.
- Ano bissexto tem 366 dias, e dividir por zero é explicado com clareza.
- "Abre mensagens" abre o aplicativo Mensagens.
- "Cria uma lista: ..." e "minhas listas" funcionam.
- Com a escuta ligada, a voz TITAN sai da memória depois de 5 minutos sem uso, e o reconhecimento de voz depois de 10 minutos sem ouvir ninguém, mesmo com o aplicativo aberto. Voltam quando alguém fala.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.6

- A voz TITAN mantém o tom. O motor sorteava a melodia de cada frase, e uma em cada três saía longe do tom e parecia outra pessoa. Agora cada frase é medida antes de tocar e refeita se fugir. Medido no computador; no celular ainda falta ouvir.
- Depois que a TITAN começa uma resposta, a voz do celular só assume se ela falhar de verdade ou ficar muito tempo parada.
- Segunda leitura do pedido: "ei", "aí", "pra mim", letras esticadas, tudo em maiúsculas e dedo que escorrega ("liga a latnerna") não atrapalham mais. Nomes e textos para enviar ficam como você escreveu.
- "Cancela o alarme" abre o Relógio e diz que o alarme continua marcado. Antes respondia "cancelado" sem cancelar.
- "mais", "mais ainda" e "menos" logo depois de mexer no volume ou no brilho continuam o ajuste. Antes, "mais" cancelava.
- Um emoji sozinho não vira pergunta. "Que dia você foi criado" e "q é seu dono" são respondidos sobre o próprio assistente.
- Conta que não fecha, como vender 3 tendo 1, é avisada em vez de ganhar um resultado inventado.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.5

- WhatsApp: "abre o zap e manda mensagem pro João perguntando se ele já dormiu" vale como um pedido só.
- "no zap" depois do nome não entra mais no nome da pessoa.
- A agenda é procurada também pelo som e pelo começo do nome: "Polly" acha Poli, Poly e Pollyana. O nome achado aparece antes do seu sim.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.4

- Ao falar com a NEXUS, o celular pede ao Google uma confirmação de que o aplicativo é o original. Nada do que você diz ou guarda vai junto, e ninguém é bloqueado: por enquanto a central só conta.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.3

- Conversas, memórias, lembretes e anotações ficam num banco cifrado pelo próprio aplicativo, além da criptografia do Android. A passagem acontece sozinha na primeira abertura: o banco cifrado é conferido linha por linha antes de valer, e o antigo só sai depois que o novo abre de novo.
- A chave fica no cofre do celular e não sai dele. Antes de atualizar, faça uma cópia com frase em Ajustes: é ela que volta se o celular perder a chave.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.2

- Foto borrada: avisa quando a imagem ficou tremida ou fora de foco. Em 200 fotos tremidas de verdade, de um conjunto público, avisou em todas e não acusou nenhuma das 200 nítidas. Muito ruído ou só o centro fora de foco ainda passam.
- Perguntas sobre os seus documentos: quando eles não trazem a resposta, diz que não encontrou em vez de mostrar outro trecho.
- "Afirmativo", "concordo", "confirmada", "errada" e "discordo" também valem como sim ou não.
- O diagnóstico conta quantas vezes o aplicativo fechou sozinho pelo mesmo motivo nas últimas 24 horas.
- Chaves privadas, tokens e chaves da AWS são escondidos nos registros.

## Aplicativo ELONEXT AI UNIVERSAL 0.23.1

- Só responde quando é chamado pelo nome. Depois de cada ordem a conversa fecha; vozes da sala, música, vídeo e a própria voz do assistente não abrem outra.
- Quando ele faz uma pergunta, você responde sem repetir o nome. Fala que não responde à pergunta é ignorada.
- "Sim", "não", "confirma", "pode mandar", "cancela", "troca a mensagem" e "volta" valem como os botões da tela.
- Com "Ignorar outras vozes" ligado, o "sim" curto vale na mesma conversa em que a sua voz já foi conferida. Se não deu para conferir, ele pede uma frase inteira ou o toque.
- "Sai da tela", "fecha", "desaparece", "pode descansar" ou "fica em silêncio": o robô some na hora, para de falar e larga o que estava perguntando. Lembrete, aviso ou resposta atrasada não o trazem de volta.
- "Desliga o microfone" continua valendo depois de o Android reiniciar a escuta, até você tocar em Retomar.
- WhatsApp pela voz, opcional, em Ajustes › Privacidade e permissões › Aplicativos conectados: abre a conversa da pessoa certa, aceita apelidos e favoritos, pessoal ou Business. Dois nomes iguais: pergunta uma vez e guarda a sua escolha.
- Contatos, números e apelidos ficam no celular. A permissão de contatos só é pedida se você ligar, e desligar apaga os apelidos.
- A mensagem fica escrita na conversa certa e o toque em enviar é seu: o WhatsApp não permite que outro aplicativo envie. O assistente diz "preparada", nunca "enviada".

## Aplicativo ELONEXT AI UNIVERSAL 0.23.0

- Visual novo. Início limpo, com o robô, um botão para falar e um campo para escrever. A barra tem três abas: Início, Conversa e Ajustes.
- O que ficava em Capacidades está em Ajustes › Recursos. Nenhuma tela saiu; os nomes antigos continuam abrindo o lugar certo.
- Listas simples no lugar dos cartões, e a resposta da conversa direto na página, ao lado do robô.
- O assistente passa a se chamar Dante. Quem já escolheu outro nome fica com ele. Elonext, IT, Jarvis e Javis continuam chamando.
- "Dante" ainda não vem pronto no detector de nomes: onde o celular não o reconhece sozinho, o aplicativo pede três gravações, uma vez.
- Primeira configuração em três passos. Cidade e clima do "Bom dia" agora ficam em Ajustes › Recursos › Documentos e pesquisa.

## Aplicativo ELONEXT AI UNIVERSAL 0.22.5

- GHOST ONE em vidro: a resposta, o rascunho e a confirmação aparecem num painel com o robô, sobre o aplicativo aberto, sem passar de um quinto da altura da tela. O desfoque do fundo só existe onde o Android oferece; nos outros o painel é quase sólido.
- Mensagens: "quem falou comigo?", "lê a do fulano", "responde que já vou" e "abre a conversa" seguem o mesmo assunto. O texto pode ser mudado antes, e nada sai sem confirmação.
- Ler e responder pelas notificações existe só na edição com essa permissão, declarada à parte. A edição normal abre o aplicativo com o texto pronto, e diz isso.
- Previsão do tempo em cartão, com a fonte e a hora. O que a fonte não informa aparece como "—".
- Aplicativo menor: quatro modelos guardados em cerca de um quarto do tamanho, medidos contra os originais, e código sem uso retirado. As funções são as mesmas.

## Aplicativo ELONEXT AI UNIVERSAL 0.22.4

- Chamar pelo nome fora do aplicativo: o detector de nomes foi treinado de novo, com o nome e a ordem ditos juntos ("Jarvis, abre o zap").
- 31 nomes já vêm prontos, sem gravar. Qualquer outro nome continua aprendido com três gravações, e todo nome pode ser gravado para acertar mais com a sua voz.
- Na dúvida entre o nome e uma palavra parecida, ele confere a fala no próprio celular antes de responder. Nada disso sai do aparelho.
- As gravações antigas não servem ao detector novo: se o seu nome não vem pronto, grave as três amostras de novo, uma vez.
- GHOST ONE obedece pelo nome que você escolheu: "<nome>, acorda" ou "ativa" abre a conversa; "fecha", "sai da tela" ou "pode descansar" encerra a conversa e tira o robô da tela, e o microfone segue esperando o nome.
- "<nome>, desliga o microfone" é outra coisa: fecha o microfone de verdade, até você tocar em Retomar.
- O TITAN conta o que está fazendo sem falar do sistema ("Abrindo o YouTube."), e só diz que fez quando dá para comprovar.
- A fonte continua escrita na resposta e não é mais lida em voz alta.
- Um nome novo ainda sem gravação não desliga mais a escuta dos outros nomes.
- Microfone que trava ou é tomado por outro aplicativo é percebido e reaberto. Com o assistente ativado, as tentativas seguem por cerca de 16 minutos antes de desistir.
- Sala silenciosa não aparece mais como "microfone mudo".
- O aviso "Diga …" mostra só os nomes que despertam de verdade.
- Entende "cê abre o zap pra mim?", "tá abre o ff", "liga a lanterna pra mim, tá" e "cê me acorda às 6?". Nome de pessoa com "zap" fica como foi dito.

## Aplicativo ELONEXT AI UNIVERSAL 0.22.3

- "Quinze para as oito" marca 7h45; antes marcava 15h. "Meio-dia e meia" marca 12h30.
- GHOST ONE ganhou 24 movimentos novos na cápsula sobre os outros aplicativos: pisca, comemora a resposta com fonte, avisa lembrete e volta da rede, descansa depois de uma hora sem uso. Cada um segue algo que aconteceu; microfone, fala, confirmação e erro continuam aparecendo na hora.
- "Ver todas as animações" mostra os estados e os movimentos novos.
- Voz: quando o reconhecimento do celular ouve e não entende nada, o mesmo pedido passa ao próximo, até a NEXUS (se você permitiu). Antes parava em "Não entendi. Pode repetir?".
- Depois de dois pedidos sem entender, o aplicativo oferece a transcrição pela NEXUS.
- Quem é o presidente, tempo, preço e notícia são perguntados à NEXUS primeiro, e a resposta não fica guardada como se valesse para sempre.
- "Quantos app tenho no celular" conta os aplicativos.
- A tela só diz "Pronto. É só chamar" quando o nome escolhido pode mesmo ser ouvido; senão, diz que falta gravar o nome.
- Voz: o som captado vai primeiro a quem pode entendê-lo, inclusive a NEXUS. Antes, quando só ela podia ouvir, o microfone era entregue ao Android e a fala se perdia. Quem devolve vazio duas vezes passa para o fim da fila por um dia.
- Fala com mais de 15 segundos não é mais jogada fora: os 15 primeiros são transcritos.
- Nome escolhido: ao ativar o assistente ou trocar o nome, o aplicativo já leva à gravação das três amostras quando o nome precisa delas.
- Entende "alarme pra daqui 10 minutos", "manda oi pra Maria no zap", "toca Zé Neto", "tira do silencioso", "tá quanto minha bateria", "onde eu estou", "o que chegou aí", "responde ele que eu já vou" e "me chamo Ana".
- O que o Android não permite (bloquear a tela, apagar avisos de outros aplicativos) é dito, com o caminho para fazer.
- "Boa noite" é respondido com boa noite a qualquer hora.
- Conta: uma falha passageira do cofre de chaves do Android não desconecta mais o celular da NEXUS.
- Atualização: a versão nova chega primeiro à conta de teste e aparece no próprio aplicativo.

## Aplicativo ELONEXT AI UNIVERSAL 0.22.2

- Entrada com Google: quando o Google recusa a entrada, o aplicativo diz isso e oferece o navegador, em vez de avisar que você cancelou.
- A resposta da NEXUS aparece enquanto é escrita. Cancelar encerra a escrita na hora.
- Conversas mais longas mantêm o assunto.
- TITAN é a única voz do ELONEXT. Quem usava outra passa para ela, sem perder nenhum ajuste. Enquanto TITAN não está no celular, quem fala é a voz do Android, e a tela diz isso.
- Pedido cancelado ou trocado não fala nem age depois.
- Lembretes: "todo dia", "de segunda a sexta" e "toda segunda" se repetem; "dia 5 às 10" e a hora por extenso são entendidos; repetir o pedido não cria outro igual; horário que já passou é perguntado.
- Avisos com código de acesso, senha ou mensagem de banco são barrados também quando não trazem a palavra "código".

