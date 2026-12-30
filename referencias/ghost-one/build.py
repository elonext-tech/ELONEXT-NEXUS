from pathlib import Path
import json,base64
p=Path(__file__).resolve().parent
t=p.joinpath('template.html').read_text()
data=p.joinpath('assets/catalog.json').read_text()
asset=lambda n:base64.b64encode(p.joinpath('assets',n).read_bytes()).decode()
bootstrap='window.GHOST_CATALOG='+data+';window.GHOST_GLB="'+asset('robot.glb')+'";window.GHOST_FALLBACK="data:image/png;base64,'+asset('original.png')+'";'
for k,v in {'__CSS__':p.joinpath('demo.css').read_text(),'__RENDERER__':p.joinpath('renderer.js').read_text(),'__MOTION__':p.joinpath('motion.js').read_text(),'__APP__':bootstrap+p.joinpath('app.js').read_text()}.items():t=t.replace(k,v)
p.joinpath('GHOST_ONE_DEMO_360.html').write_text(t)
