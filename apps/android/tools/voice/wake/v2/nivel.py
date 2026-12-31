"""python nivel.py cab1.pkl — dois limiares por nome: certeza (0 falso no ajuste) e dúvida (até 2/h, só com transcrição)"""
from mede2 import *
C=[pickle.load(open(sys.argv[1],'rb'))];N,h=neg('dev');Q=[notas(C,v) for v in N];A=[x for x in carrega('ajuste') if x[2] in NM];QA=[notas(C,x[8]) for x in A]
G_=np.concatenate([np.linspace(.05,.98,94),1-np.geomspace(.018,.0005,12)]);S=[];D=[]
for i,n in enumerate(NM):
    f=np.array([sum(ev(q[:,i],t) for q in Q)/h for t in G_]);p=np.array([q[15:,i].max() for x,q in zip(A,QA) if x[2]==n])
    z=[t for t,x in zip(G_,f) if x==0];s=min(z) if z else G_[-1];s=max(s,min(.9,np.quantile(p,.05)))       # entre os que não erram, o mais alto que ainda pega 95% do ajuste
    d=min([t for t,x in zip(G_,f) if x<=2]+[s]);S.append(float(s));D.append(float(max(d,.1)))
json.dump([S,D],open('th2.json','w'))
N2,h2=neg('test');Q2=[notas(C,v) for v in N2];T=[x for x in carrega('teste') if x[2] in NM];QT=[notas(C,x[8]) for x in T]
print('horas ajuste/teste',round(h,2),round(h2,2))
for nm,th in(('antes',json.load(open('th.json'))),('certeza',S),('duvida',D)):
    t=tabela(T,QT,th);F=[sum(ev(q[:,i],th[i]) for q in Q2)/h2 for i in range(len(NM))]
    print(nm,{k:f"{100*t[k,'tudo'][0]/t[k,'tudo'][1]:.0f}%" for k in('so','cmd')},'falsos/h médio %.2f pior %.2f'%(np.mean(F),max(F)),{n:round(f,2) for n,f in zip(NM,F) if f>.4},flush=True)
for i,n in enumerate(NM):print(n,round(S[i],3),round(D[i],3),end=' | ')
