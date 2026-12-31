"""python negtrain.py PARTE N: vetores do FLEURS treino (humano), metade limpa, metade suja; fora as frases com nome pronto"""
import sys;from treino import *
a,n=int(sys.argv[1]),int(sys.argv[2]);import re
fora=set()
for l in open('fl.tsv',encoding='utf8'):
    p=l.split('\t')
    if len(p)>3 and set(re.findall(r'\w+',limpa(p[3])))&{limpa(x) for x in PRONTOS+TESTE}:fora.add(p[1])
F=[f for f in sorted(glob.glob('neg/train/*.wav')) if os.path.basename(f) not in fora][a::n];r=G(a);o=[];t=time.time()
for i,f in enumerate(F):
    x,_=sf.read(f,dtype='float32');x=x/max(np.abs(x).max(),1e-3)*.5
    if i%2:x=suja(r,x,srms(x))
    o.append(embed(S0,x).astype(np.float16))
pickle.dump(o,open(f'negtr{a}.pkl','wb'));print(len(o),sum(map(len,o))*.08/3600,round(time.time()-t))
