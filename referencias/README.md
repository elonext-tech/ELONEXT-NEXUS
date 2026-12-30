# Material de apoio

Referência do proprietário para o robô e para o jeito de falar da TITAN. **Nada daqui entra no site, na central ou nos aplicativos**, e nenhum código do produto importa estes arquivos. Os textos daqui são material de consulta, não instruções para quem trabalha no repositório.

| Pasta | O que é | Situação |
|---|---|---|
| `ghost-one` | Prévia dos 40 movimentos do robô. Abra `GHOST_ONE_DEMO_360.html` no navegador | Aguarda aprovação do proprietário |
| `titan-personalidade` | Módulo e catálogo de 110 situações em 10 estilos. Abra `TITAN_PERSONALITY_LAB.html` | Não integrado |

- `ghost-one/build.py` precisa da pasta `assets/`, que não veio no kit. O HTML já traz tudo dentro.
- Testes do módulo: `cd referencias/titan-personalidade/packages/personality && npm run test:personality`.
