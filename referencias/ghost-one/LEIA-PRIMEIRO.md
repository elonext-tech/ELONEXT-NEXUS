# GHOST ONE 360° — Motion V3 | prévia para aprovação

1. Abra GHOST_ONE_DEMO_360.html no Chrome/Edge ou navegador com WebGL 2.
2. Escolha Windows ou Celular no topo. Selecione qualquer um dos 40 estados, repita, ou reproduza a sequência inteira.
3. Arraste diretamente a esfera para rotacionar e inclinar (também há controles de ângulo e um giro completo).
4. Se o navegador não oferecer WebGL 2 ou não abrir HTML local, use os MP4. Cada vídeo tem o giro inicial 360° e a sequência dos 40 comportamentos. O passeio é exclusivo da prévia Windows.
5. Não há voz, microfone, rede, API, permissões, instalação ou alteração de dados: tudo é simulado. As expressões de fala e escuta representam animações; descanso, foco, economia e outros gatilhos são representados em segundos para revisão.

## Integridade e decisão de projeto
O GLB oficial foi copiado byte a byte, sem mudar geometria, proporções, materiais, hierarquia ou clips. SHA-256:
1c4a8865aae0ec8e7afb9d3d96f686780a93f62a62bd0c60204f54383c48b942

9 clips originais + 31 variações/estados compostos, totalizando 40 comportamentos do catálogo proposto para estudo. Um renderizador de demonstração específico para este GLB aplica movimentos rígidos e a animação de nós; iluminação de estúdio aproximada, diferente do renderer de produção. O HTML isolado contém os recursos para abrir offline; NÃO incorporar seu conteúdo no HTML do site ELONEXT.

## Verificação
- 40 comportamentos em cada plataforma, 400 avaliações de cena usando Node e WebGL simulado.
- Renderização dos 1.256 quadros com OpenGL ES real em Mesa (software); shader compilado, sem erros GL.
- Teste de navegador real não concluído, pois o executor não possui um binário funcional de Chromium.
- Os vídeos são previews visuais, não Windows/Android nativos; sem medição física de desempenho.
- Não alterei nenhum repositório nem publiquei nenhum site.
- Para integrar posteriormente, usar apenas o repositório autorizado ELONEXT-NEXUS e conservar seu renderer existente. POCO suspenso.

## Fontes do protótipo
renderer.js, motion.js, app.js, demo.css, template.html e assets/ são os módulos de estudo. GHOST_ONE_DEMO_360.html é a cópia portátil já empacotada para aprovação. Não substituir os módulos de produção automaticamente.
