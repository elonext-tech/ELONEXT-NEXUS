"""python mede2.py limiar|teste|exporta  — limiar no ajuste (vozes de ajuste + FLEURS dev), teste em vozes e fala nunca usadas"""
from treino import *;from train import Net,sig;import json
from modelo import prever,Base,W
FICA=[i for i,n in enumerate(PRONTOS) if n!='Zeca'];NM=[PRONTOS[i] for i in FICA]
def rede(p):
    n=Net([p[0].shape[0]]+[w.shape[1] for w in p[::2]],G(0));n.p=p;return n
def notas(c,V):
    B=Base([V.astype(np.float32)]);q=np.mean([sig(prever(rede(p),B,B.i[0],mu,sd)) for p,mu,sd in c],0)[:,FICA];r=q.copy();r[1:]=(q[1:]+q[:-1])/2;return r
def desc(c,V): B=Base([V.astype(np.float32)]);p,mu,sd,_=c;return unit(prever(rede(p),B,B.i[0],mu,sd))
def ruido(x,snr,r):
    if snr is None:return x
    z=ss.lfilter([1],[1,-.9],r.standard_normal(len(x)));return (x+z*(srms(x)/np.sqrt((z**2).mean())/10**(snr/20))).astype(np.float32)
def aprende(c,x):
    x=np.concatenate([np.zeros(8000,np.float32),x*.6,np.zeros(8000,np.float32)]);f=(len(x)-8000)//1280+1;r=G(5);return unit(sum(desc(c,embed(S0,ruido(x,s,r)))[f:f+2].sum(0) for s in(None,15,8)))
def carrega(d): return [x for a in range(4) for x in pickle.load(open(f'vet{a}.pkl','rb')) if x[0]==d]
def neg(s):
    n=pickle.load(open(f'neg_{s}.pkl','rb'));return n[0],n[1]
def tabela(P,T,th):
    t={}
    for x,q in zip(P,T):
        i=NM.index(x[2]);ok=q[15:,i].max()>=th[i]
        for k in((x[1],x[5]),(x[1],'tudo'),(x[2],x[1])):
            a=t.setdefault(k,[0,0]);a[0]+=ok;a[1]+=1
    return t
if __name__=='__main__':
    C=[pickle.load(open(f,'rb')) for f in sys.argv[2].split(',')]
    if sys.argv[1]=='pronto':
        N,h=neg('dev');Q=[notas(C,v) for v in N];A=[x for x in carrega('ajuste') if x[2] in NM];QA=[notas(C,x[8]) for x in A];th=[]
        for i,n in enumerate(NM):
            c=[t for t in np.linspace(.2,.98,79) if sum(ev(q[:,i],t) for q in Q)/h<=.3];t=min(c) if c else .98
            p=np.array([q[15:,i].max() for x,q in zip(A,QA) if x[2]==n]);th.append(float(max(t,min(.6,np.quantile(p,.02)))))   # folga: não desce mais que o preciso
        json.dump(th,open('th.json','w'));t=tabela(A,QA,th);print('AJUSTE',{f'{a} {b}':f'{o}/{m}' for (a,b),(o,m) in t.items() if a in('so','cmd')})
        N2,h2=neg('test');Q2=[notas(C,v) for v in N2];T=[x for x in carrega('teste') if x[2] in NM];QT=[notas(C,x[8]) for x in T];t=tabela(T,QT,th)
        print('TESTE',{f'{a} {b}':f'{o}/{m}={100*o/m:.0f}%' for (a,b),(o,m) in t.items() if a in('so','cmd')})
        for i,n in enumerate(NM): print(f'{n:12s} lim {th[i]:.2f} so {t[n,"so"][0]}/{t[n,"so"][1]} cmd {t[n,"cmd"][0]}/{t[n,"cmd"][1]} falsos/h {sum(ev(q[:,i],th[i]) for q in Q2)/h2:.2f}')
    if sys.argv[1]=='livre':
        c=C[0];co=np.round(c[3]*127)/127;au={}
        for a in range(4):
            for (j,x) in pickle.load(open(f'tts/{a}.pkl','rb')):
                if j[1]=='livre' and j[2]=='so':au.setdefault((j[0],j[5],j[3]),[]).append((j[6],x.astype(np.float32)/32768))
        L=carrega('livre');D={}
        for x in L:D.setdefault((x[3],x[4],x[2]),[]).append((x[1],x[5],desc(c,x[8])[15:]))
        ND={s:[desc(c,v) for v in neg(s)[0]] for s in('dev','test')};H={s:neg(s)[1] for s in ND};rows=[];rec=0
        for k,v in au.items():
            v=sorted(v,key=lambda z:abs(z[0]-1));T=[aprende(c,x) for _,x in v[:3]];m=min(float(T[a]@T[b]) for a in range(3) for b in range(a));e=unit(np.sum(T,0));top=np.sort(co@e)[-20:].mean();rows.append((k,m,e,top))
        print('cadastros',len(rows),'menor semelhança',np.round(np.percentile([r[1] for r in rows],[0,5,10,25,50]),2),'recusados a 0,5:',sum(r[1]<.5 for r in rows))
        for mg in(.02,.05,.08,.1,.12,.15,.18,.22):
            f={s:np.mean([sum(ev(q@r[2],r[3]+mg) for q in ND[s])/H[s] for r in rows]) for s in ND};p={s:max(sum(ev(q@r[2],r[3]+mg) for q in ND[s])/H[s] for r in rows) for s in ND};t={}
            for r in rows:
                for kd,m,q in D.get(r[0],[]):a=t.setdefault((kd,m),[0,0]);a[0]+=(q@r[2]).max()>=r[3]+mg;a[1]+=1
            print(mg,'falsos/h',{s:(round(f[s],2),round(p[s],1)) for s in f},{f'{a} {b}':f'{100*o/n:.0f}%' for (a,b),(o,n) in sorted(t.items())},flush=True)
