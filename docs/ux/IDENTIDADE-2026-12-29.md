# Uma só identidade no Android, no computador e no site, 29/12/2026

O Android e o site já usavam a identidade oficial. O programa do computador, a conversa pela Web, a entrada e o painel ainda usavam a paleta provisória, verde, com a letra do sistema. O robô, as funções e o aplicativo Android não mudaram.

![Antes em cima, depois embaixo](identidade-2026-12-29.png)

## O que mudou

| Ponto | Antes | Agora |
|---|---|---|
| Cores | Verde e cinza azulado provisórios | As de `Palette.java`, nos temas escuro e claro |
| Certo e atenção no painel | Verde e âmbar da paleta provisória | Verde e laranja oficiais, conferidos por teste para nunca ficarem iguais |
| Letra | A do sistema | Manrope nos títulos e Inter no resto, guardadas no próprio site |
| Logotipo e ícones | Só texto | O logotipo com o X laranja e os ícones do Android |
| Abas no celular | Só texto | Ícone sobre o nome, como no Android; as quatro cabem de 320 px em diante |
| Ouvir, Correta e Errada | Na cor de destaque | Discretas, como no Android; o destaque fica com Enviar |
| `/baixar` | O conteúdo pulava quando as versões chegavam: 0,13 | 0 sem versão publicada e 0,073 com versão, no celular |
| `/novidades` com versão publicada | 0,13 | 0 |

Um teste novo compara as cores do painel com as do site e falha se elas se separarem.

## Conferências

Tudo neste computador, com servidor local. **Nada foi conferido num celular nem num Windows.**

| O quê | Resultado |
|---|---|
| Contraste do texto, transbordo e alvo de toque, medidos na página | 68 combinações de tela, tema e largura, de 320 a 1440 px: nenhuma falha |
| GHOST ONE | Nove estados distintos. Com movimento reduzido fica parado; só as barras seguem o som |
| Quadros por segundo da cápsula | De 0 a 21, conforme o estado |
| Lighthouse no Chrome DevTools, `/` e `/baixar` | 100 em acessibilidade, boas práticas e busca |
| Lighthouse, `/app` | 100, 96 e 54. O 96 é o aviso de quem ainda não entrou; o 54 é de propósito, a conversa não deve ser indexada |
| LCP com processador 4 vezes mais lento e 4G lento | `/app` 834 ms, `/` 1.518 ms, `/baixar` 1.366 ms, uma medida de cada |
| `vitest`, Web no Chromium, entrada com Google simulado, programa Linux real | 476, 24, 11 e 10, todos aprovados |

## Skills

| Skill | Onde entrou |
|---|---|
| design-system | Cores por função em um só pacote e teste que impede a separação |
| typography-engineering | Fontes no próprio domínio, troca sem esconder o texto |
| advanced-ui-ux | Estado de espera em `/baixar` com o que vai aparecer |
| mobile-accessibility | Alvos, contraste, e sinal além da cor nas abas |
| chat-design | Só como conferência: confirmação e resultado real já estavam certos |
| motion-design e motion-performance | Estados da cápsula, movimento reduzido e contagem de quadros |
| visual-regression | Capturas por largura, tema e estado, comparadas a olho; sem limiar automático |
| Frontend Design | Uma cor de destaque por tela |
| Web Design Guidelines e Chrome DevTools | Lighthouse, LCP e mudança de layout |

Lidas e **não** aplicadas: premium-web-design, brand-voice, ux-writing, visual-benchmarking e skeletal-animation. Não havia o que mudar: o site e os textos estão aprovados, não houve comparação com outros produtos, e a cápsula usa quadros prontos do modelo 3D, sem esqueleto.
