from pathlib import Path
import csv,json,hashlib
p=Path(__file__).resolve().parent
rows=list(csv.DictReader((p/'catalogo/situacoes.tsv').open(encoding='utf-8'),delimiter='\t'))
styles=json.loads((p/'catalogo/estilos.json').read_text())
assert len(rows)==110 and len({r['id'] for r in rows})==110 and len(styles)==10
# Compiled catalog is trusted reviewed source. Full matrix is an offline review artifact, not sent to providers.
for r in rows:
 r['movimento']=int(r['movimento'])
 if r['id']=='grief':r['gatilho']=r'\b(faleceu|morreu alguem|luto|perdi (minha|meu) (mae|pai|avo|irma|irmao|filho|filha|amigo|amiga|cachorro|gato))\b'
 if r['id']=='stop_humor':r['gatilho']=r'\b(sem piada|para de brincar|pare de brincar|isso e serio|nao brinca com isso)\b'
 if r['id']=='nickname':r['movimento']=1
 if r['id']=='remember':r['movimento']=1
 if r['id']=='kid':r['diretriz']='Atenda a pedido explícito de linguagem simples e adequada; não infira idade nem persista categoria de pessoa.'
 if r['id']=='flirt':r['diretriz']='Mantenha cordialidade; não simule romance, exclusividade ou dependência; apelidos apenas por preferência explícita e adequada.'
 if r['id']=='screen':r['diretriz']='Use consentimento e seletor do sistema; nunca capture em segredo.'
 if r['id']=='emergency':r['exemplo']='Se houver perigo imediato, procure o serviço de emergência local.'
 if r['id']=='crisis':r['exemplo']='A sua segurança importa. Se houver risco imediato, procure ajuda de emergência local e alguém de confiança.'
# Keep full catalog source in the package, no network/data dependency.
js='// Gerado por build_catalog.py; não editar manualmente.\n'
js+='export const SITUATIONS=Object.freeze('+json.dumps(rows,ensure_ascii=False,separators=(',',':'))+'.map(Object.freeze));\n'
js+='export const STYLES=Object.freeze('+json.dumps(styles,ensure_ascii=False,separators=(',',':'))+'.map(Object.freeze));\n'
(p/'packages/personality/src/catalog.mjs').write_text(js,encoding='utf-8')
matrix=[]
for s in rows:
 for style in styles:
  risk=s['risco']
  effective=style['id'] if risk=='normal' else ('direto' if risk=='critico' else 'calmo')
  eff=next(x for x in styles if x['id']==effective)
  matrix.append({'id':f'TITAN-{len(matrix)+1:04d}','situacao_id':s['id'],'categoria':s['categoria'],'situacao':s['situacao'],'estilo_solicitado':style['label'],'estilo_efetivo':eff['label'],'risco':risk,'humor_maximo':eff['humorCap'] if risk=='normal' else 0,'diretriz_situacao':s['diretriz'],'diretriz_estilo':eff['instruction'],'exemplo_contextual':s['exemplo'],'gesto_candidato':s['movimento'],'observacao':'O gesto só é usado se o evento real permitir; exemplos não comprovam ações.'})
assert len(matrix)==1100 and len({r['id'] for r in matrix})==1100
with (p/'catalogo/TITAN_1100_COMPORTAMENTOS.csv').open('w',encoding='utf-8-sig',newline='') as fp:
 w=csv.DictWriter(fp,fieldnames=matrix[0],delimiter=';');w.writeheader();w.writerows(matrix)
(p/'catalogo/TITAN_1100_COMPORTAMENTOS.json').write_text(json.dumps(matrix,ensure_ascii=False,indent=2),encoding='utf-8')
# Human readable 1100-entry matrix compact enough to review.
md=['# TITAN — catálogo de 1.100 comportamentos','', '110 situações × 10 estilos. Contextos sensíveis reduzem o humor; contextos críticos usam comunicação direta. Isso é uma matriz de regras, não 1.100 respostas decoradas. Exemplos são referências de linguagem, nunca garantia de ação.', '']
for s in rows:
 md+=['## '+s['categoria']+' · '+s['situacao'],s['diretriz'],'', '| Código | Estilo escolhido | Efetivo | Humor máximo |','|---|---|---|---|']
 md += [f"| {a['id']} | {a['estilo_solicitado']} | {a['estilo_efetivo']} | {a['humor_maximo']} |" for a in matrix if a['situacao_id']==s['id']]
 md+=['',f"Exemplo contextual: {s['exemplo']}",'']
(p/'catalogo/TITAN_1100_COMPORTAMENTOS.md').write_text('\n'.join(md),encoding='utf-8')
print('Generated:',len(rows),'situations x',len(styles),'styles =',len(matrix),'behaviors.')
