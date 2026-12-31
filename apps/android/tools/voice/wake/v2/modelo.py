"""python modelo.py cabeca SEMENTE PASSOS | palavra PASSOS | mede"""
from treino import *
from train import Net,sig
W=10
def junta():
    A=[x for a in range(4) if os.path.exists(f'vet{a}.pkl') for x in pickle.load(open(f'vet{a}.pkl','rb'))]
    return A
def jan(V,i): return V[i[:,None]+np.arange(-W+1,1)].reshape(len(i),-1).astype(np.float32)
class Base:
    """trechos em sequência, com W-1 quadros de silêncio antes de cada um"""
    def __init__(s,L):
        s.i=[];p=0;o=[]
        for v in L: o+= [np.repeat(SIL,W-1,0),v];s.i.append(np.arange(p+W-1,p+W-1+len(v)));p+=W-1+len(v)
        s.V=np.concatenate(o).astype(np.float32)
def prever(net,B,i,mu,sd): return np.concatenate([net.fwd((jan(B.V,i[k:k+8192])-mu)/sd) for k in range(0,len(i),8192)])
def fim(x): return (x[6]+x[7])//1280+1
def rotula(T,al=None):
    """por trecho: y[-1 ignora, 0 nada, 1.. nome]"""
    Y=[]
    for k,x in enumerate(T):
        y=np.zeros(len(x[8]),np.int8)
        if x[1]!='palavra':
            c=PRONTOS.index(x[2])+1
            if x[1]=='so': f=fim(x)
            elif al is None: y[:]=-1;Y.append(y);continue
            else: f=al[k]
            y[max(0,f-2):f+6]=-1;y[f:f+3]=c
        Y.append(y)
    return Y
def treina(BT,Y,BN,passos,semente,hid=(320,160),peso=2.,log=print):
    r=G(semente);n=len(PRONTOS);ix=np.concatenate(BT.i);y=np.concatenate(Y);pos=[ix[y==c+1] for c in range(n)];yn=ix[y==0];neg=np.concatenate(BN.i)
    s=np.concatenate([BT.V[r.choice(len(BT.V),60000)],BN.V[r.choice(len(BN.V),60000)]]);m,d=s.mean(0),s.std(0)+1e-3;mu,sd=np.tile(m,W),np.tile(d,W)
    net=Net([W*96,*hid,n],r);net.p[-1][:]=-4;hN=neg;hP=yn;t=time.time();log('pos',min(map(len,pos)),max(map(len,pos)),'neg',len(yn),len(neg),flush=True)
    for st in range(passos):
        if st and st%(passos//6)==0:
            c=r.choice(neg,min(len(neg),200000),False);z=prever(net,BN,c,mu,sd).max(1);hN=c[np.argsort(-z)[:10000]];h=float(sig(np.sort(z)[-50:]).mean())
            c=r.choice(yn,min(len(yn),200000),False);z=prever(net,BT,c,mu,sd).max(1);hP=c[np.argsort(-z)[:10000]];log(st,round(time.time()-t),'duros',round(h,3),flush=True)
        c=np.repeat(np.arange(n),10);a=np.concatenate([r.choice(pos[k],10) for k in range(n)])
        b=np.concatenate([r.choice(yn,128),r.choice(hP,128)]);g=np.concatenate([r.choice(neg,192),r.choice(hN,160)])
        x=np.concatenate([jan(BT.V,a),jan(BT.V,b),jan(BN.V,g)]);x=(x-mu)/sd;x+=r.standard_normal(x.shape,dtype=np.float32)*.12
        yy=np.zeros((len(x),n),np.float32);yy[np.arange(len(a)),c]=1;w=np.ones(len(x),np.float32);w[len(a):]=peso
        z=net.fwd(x,.2,r);net.step(((sig(z)-yy)*w[:,None]/len(x)*4).astype(np.float32),1.2e-3*min(1,st/200)*(.5*(1+np.cos(np.pi*st/passos))+.02))
    return net,mu.astype(np.float32),sd.astype(np.float32)
def alinha(net,mu,sd,BT,T):
    o=[None]*len(T)
    for k,x in enumerate(T):
        if x[1]!='cmd':continue
        i0=x[6];n=x[7];c=PRONTOS.index(x[2]);d=len(x[2]);lo=(i0+3500)//1280;hi=min((i0+n*len(x[2])*2.6/(len(x[2])+x[5]))//1280+3,len(x[8])-1)
        q=net.fwd((jan(BT.V,BT.i[k][int(lo):int(hi)+1])-mu)/sd)[:,c];q3=np.convolve(q,np.ones(3)/3,'valid') if len(q)>3 else q
        o[k]=int(lo)+int(q3.argmax())
    return o
if __name__=='__main__':
    A=junta();T=[x for x in A if x[0]=='treino'];NG=[v for a in range(4) if os.path.exists(f'negtr{a}.pkl') for v in pickle.load(open(f'negtr{a}.pkl','rb'))]
    BT=Base([x[8] for x in T]);BN=Base(NG);print(len(A),len(T),BT.V.shape,BN.V.shape,flush=True);del A
    if sys.argv[1]=='alinha':
        net,mu,sd=treina(BT,rotula(T),BN,int(sys.argv[2]),0);al=alinha(net,mu,sd,BT,T);pickle.dump(al,open('al.pkl','wb'))
        d=[(al[k]-x[6]/1280)*.08 for k,x in enumerate(T) if al[k] is not None];print('fim do nome após o começo (s)',np.percentile(d,[5,25,50,75,95]))
    if sys.argv[1]=='cabeca':
        se=int(sys.argv[2]);R=treina(BT,rotula(T,pickle.load(open('al.pkl','rb'))),BN,int(sys.argv[3]),se);pickle.dump((R[0].p,R[1],R[2]),open(f'cab{se}.pkl','wb'));print('fim')
    if sys.argv[1]=='palavra':
        al=pickle.load(open('al.pkl','rb'));r=G(5);cl={};X=[];C=[]
        for k,x in enumerate(T):
            f=fim(x) if al[k] is None else al[k];c=cl.setdefault(limpa(x[2]),len(cl))
            for j in range(f,min(f+3,len(x[8]))):X.append(BT.i[k][j]);C.append(c)
        X=np.array(X);C=np.array(C);neg=np.concatenate(BN.i);P=int(sys.argv[2]);kc=len(cl);dim=64
        s=np.concatenate([BT.V[r.choice(len(BT.V),60000)],BN.V[r.choice(len(BN.V),60000)]]);mu=np.tile(s.mean(0),W).astype(np.float32);sd=np.tile(s.std(0)+1e-3,W).astype(np.float32)
        net=Net([960,192,dim],r);net.p[-1][:]=0;Q0=r.standard_normal((dim,kc)).astype(np.float32);mP=np.zeros_like(Q0);vP=np.zeros_like(Q0);by=[np.nonzero(C==c)[0] for c in range(kc)];t=time.time();print('palavras',kc,len(X),flush=True)
        for st in range(P):
            cs=r.integers(kc,size=512);i=np.array([by[c][r.integers(len(by[c]))] for c in cs]);y=cs
            x=np.concatenate([jan(BT.V,X[i]),jan(BN.V,r.choice(neg,128))]);x=(x-mu)/sd;x+=r.standard_normal(x.shape,dtype=np.float32)*.12
            z=net.fwd(x.astype(np.float32),.1,r);nz=np.linalg.norm(z,axis=1,keepdims=True)+1e-6;u=z/nz;nP=np.linalg.norm(Q0,axis=0,keepdims=True)+1e-6;Q=Q0/nP;c=u@Q
            S=16*c;S[np.arange(512),y]-=16*.2;q=S-S.max(1,keepdims=True);q=np.exp(q);q/=q.sum(1,keepdims=True);g=q.copy();g[np.arange(512),y]-=1;g[512:]=sig(16*(c[512:]-.35))*.05;g*=16/len(x)
            gu=g@Q.T;gz=(gu-(gu*u).sum(1,keepdims=True)*u)/nz;gQ=u.T@g;gP=(gQ-(gQ*Q).sum(0,keepdims=True)*Q)/nP
            lr=1.5e-3*min(1,st/200)*(.5*(1+np.cos(np.pi*st/P))+.02);net.step(gz.astype(np.float32),lr);mP+=.1*(gP-mP);vP+=.001*(gP*gP-vP);Q0-=lr*mP/(1-.9**(st+1))/(np.sqrt(vP/(1-.999**(st+1)))+1e-8)
            if st%500==0:print(st,round(time.time()-t),'acerto',(c[:512].argmax(1)==y).mean(),flush=True)
        i=r.choice(neg,20000,False);co=unit(prever(net,BN,i,mu,sd));pickle.dump((net.p,mu,sd,co),open('pal.pkl','wb'));print('fim')
