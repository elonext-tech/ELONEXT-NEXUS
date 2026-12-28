# Receber o design oficial

As telas da web, do computador e do painel usam só nomes. O design entra em um lugar: `packages/design/src/index.ts`. Nenhuma arte provisória foi criada. O robô já é o oficial.

| Peça oficial | Onde entra | Hoje |
|---|---|---|
| Paleta | `themes.dark` e `themes.light`, com os mesmos dez nomes | Valores do Titanium já aprovado no ELONEXT AI ULTRA |
| Tipografia, raios, tempos | `scale` | Titanium, com a fonte do sistema |
| Logotipo A | `identity.logo`, endereço de um SVG em `apps/web/public/` | Nome em texto |
| Ícones C | `identity.icons`: `conversa`, `pesquisa`, `memoria`, `ajustes`, `attach`, `mic`, `send` | Só o texto do botão |
| Robô oficial | `identity.robot`: imagem parada e `load()`, que devolve `mount(el)` com `state('idle' \| 'listening' \| 'thinking' \| 'speaking' \| 'error' \| 'confirm' \| 'done' \| 'offline')` e `stop()` | Ghost Signature, em `packages/design/src/ghost.ts`; imagem parada em `apps/web/public/ghost.png` |
| Ícone do aplicativo | `apps/web/public/icon-192.png` e `icon-512.png`; no computador, `npx tauri icon` | Marca que já existe no Android |

Passos: trocar os valores, rodar `npx vitest run packages/design` (reprova contraste abaixo de 4,5), `npm run build` e `node apps/web/test/e2e.mjs <pasta>` para comparar as imagens.

Regras já aplicadas: o robô só carrega depois da tela, quando está visível, e nunca com movimento reduzido; os tempos viram zero com movimento reduzido; a política de segurança só aceita arquivos do próprio site.
