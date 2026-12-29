# Auditoria de interface e experiência, 29/12/2026

Web, painel, entrada, GHOST ONE e computador, que usa a mesma interface. A identidade não mudou: cores, letra e robô continuam os de `packages/design`. Tudo rodou neste computador; nenhum celular foi usado.

![Antes em cima, depois embaixo](antes-depois-2026-12-29.png)

## Falhas e correções

| Falha | Gravidade | Correção |
|---|---|---|
| "Apagar" e "Retirar" apareciam verdes, como ação comum, e agiam no primeiro toque, sem volta | Alta | Vermelhos. Memória e conversas têm Desfazer; retirar aparelho pede o segundo toque |
| Anexar e Restaurar não recebiam foco: quem usa teclado não conseguia escolher arquivo | Alta | Recebem foco, com contorno visível |
| Aviso de falha ficava no topo; quem tinha rolado a tela não via | Média | O aviso acompanha a rolagem e pode ser fechado |
| Falha ao avaliar uma resposta não dizia nada | Média | Avisa e deixa tentar de novo |
| Telas em branco enquanto carregavam; Google desligado até 8 s sem explicação | Média | "Carregando", "Procurando…", "Preparando a entrada segura…" |
| Abas do painel cortadas no celular, sem sinal de que havia mais | Média | A aba atual sempre aparece, e uma sombra mostra que há mais |
| Texto de exemplo dos campos com contraste 3,69 no tema escuro; o mínimo é 4,5 | Média | 6,57 no escuro e 7,47 no claro |
| Texto chegando puxava para o fim quem tinha voltado para ler | Média | Só acompanha quem já está no fim |
| Todas as telas com o mesmo título | Baixa | Título por tela |
| Aparelho com nome técnico ("web"); campo de mensagem de uma linha só; editar tirava o foco | Baixa | Nome legível, campo que cresce, foco no campo |

## Medições no Chrome DevTools

Servidor local. LCP com processador 4 vezes mais lento e 4G lento simulado.

| Medida | Antes | Depois |
|---|---|---|
| Lighthouse, acessibilidade e boas práticas | 100 e 100 | 100 e 100 |
| Lighthouse, busca | 50 | 50, de propósito: o site não deve ser indexado |
| LCP | 906 ms | 979 ms |
| Mudança de layout (CLS) | 0 | 0 |
| Memória ao abrir e após 40 trocas de tela | 2.037 e 2.374 kB | 2.044 e 2.402 kB |
| Elementos na página após 40 trocas | 43, sem crescer | 43, sem crescer |
| Quadros pedidos em 6 s parado, com o robô | 8 | 14 |
| Erros no console, dentro do aplicativo | 0 | 0 |

LCP e quadros são uma medida só de cada lado: a diferença não prova melhora nem piora. O robô continua quase parado em repouso; uma animação contínua pediria cerca de 360 quadros.

Fica como está: a caixa de marcar tem 22 px, mas a linha inteira aceita o toque.

## Ferramentas

| Ferramenta | Situação real |
|---|---|
| Frontend Design 1.1.1 | Ativa e usada como critério |
| Web Design Guidelines | Instalada, lida antes e usada na revisão |
| Chrome DevTools MCP 1.17.0 | Instalada e usada. A configuração padrão não abre o Chrome aqui; funciona sem janela |
| 21st MCP | Registrada, não usada. O endereço foi liberado e responde, mas exige uma chave de conta do 21st.dev (resposta 401) |
| Shadcn UI MCP | Não registrada: ferramentas de tema executam código baixado de outro repositório sem conferência. Os componentes também não servem a esta interface, feita sem Tailwind |
| AI LABS | `motion-design` e `security-audit` |

## Android

Interface nativa, sem tecnologia Web. Revisão do código e das 30 telas da 0.17.0; não foi aberta em emulador nem em celular nesta rodada. Nomes para leitor de tela, títulos, avisos lidos em voz alta e movimento reduzido já existiam. Falha corrigida na branch do POCO: apagar cadastro de voz, apagar aprendizado e remover plugin agiam no primeiro toque; agora pedem confirmação. Sem teste automático próprio.

## Falta

Leitor de tela real, Safari e Firefox, uso por pessoas, Windows e macOS, e o aplicativo no celular.
