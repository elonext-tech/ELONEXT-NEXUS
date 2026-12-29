# O design oficial

As telas da web, do computador e do painel usam só nomes. O design fica em um lugar: `packages/design/src/index.ts`. Desde 29/12/2026 ele é o oficial, com os valores do aplicativo Android.

| Peça oficial | Onde entra | Hoje |
|---|---|---|
| Paleta | `themes.dark` e `themes.light`, com os mesmos onze nomes | `Palette.java` do Android |
| Tipografia, raios, tempos | `scale` e `packages/design/site/fontes.css` | Manrope e Inter, raios 22 e 13 |
| Logotipo A | `identity.logo` e a cor em `css()` | `apps/web/public/logo.svg` |
| Ícones C | `identity.icons`: `conversa`, `pesquisa`, `memoria`, `ajustes`, `attach`, `mic`, `send` | Os traços de `res/drawable` do Android |
| Robô original | `identity.robot`: `load()` devolve `mount(canvas)` com `state('idle' \| 'listening' \| 'thinking' \| 'executing' \| 'speaking' \| 'confirm' \| 'done' \| 'error' \| 'offline')`, `level(0 a 1)` e `stop()` | A cápsula do Android, em `packages/design/src/ghost.ts`, com os quadros do modelo 3D em `apps/web/public/ghost/` (gerados no POCO por `tools/ghost/quadros.mjs`) |
| Ícone do aplicativo | `apps/web/public/icon-192.png` e `icon-512.png`; no computador, `npx tauri icon` | Marca que já existe no Android |

Passos: trocar os valores, rodar `npx vitest run packages/design` (reprova contraste abaixo de 4,5), `npm run build` e `node apps/web/test/e2e.mjs <pasta>` para comparar as imagens.

Regras já aplicadas: o robô só carrega depois da tela, para quando ela está escondida e fica em imagem fixa com movimento reduzido; os tempos viram zero com movimento reduzido; a política de segurança só aceita arquivos do próprio site.
