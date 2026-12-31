"""python treino.py vetores PARTE N | cabeca SEMENTE | palavra"""
import sys,pickle,numpy as np,glob,scipy.signal as ss,random,time
from base import *;from listas import *
sys.path.insert(0,os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W=10;G=np.random.default_rng
def srms(x):
    f=x[:len(x)//320*320].reshape(-1,320);p=(f**2).mean(1);return float(np.sqrt(p[p>=p.max()/1000].mean()))+1e-4
def cor(r,n):
    k=r.integers(4)
    if k==0: z=r.standard_normal(n)                                   # chiado
    else: z=ss.lfilter([1],[1,-r.uniform(.5,.98)],r.standard_normal(n))
    if k==2: z=z*(1+.9*np.sin(np.arange(n)*2*np.pi*r.uniform(1,7)/16000))
    if k==3:                                                             # zumbido de motor/ventilador
        f=r.uniform(50,240);z=z/z.std()+sum(np.sin(np.arange(n)*2*np.pi*f*h/16000+r.uniform(0,6))/h for h in range(1,9))
    return (z/z.std()).astype(np.float32)
def sala(r,x):
    n=int(r.uniform(.1,.5)*16000);h=r.standard_normal(n)*10**(-3*np.arange(n)/n);h[:int(r.uniform(16,80))]=0;h*=r.uniform(.15,1.)/np.sqrt((h**2).sum());h[0]=1;return ss.fftconvolve(x,h)[:len(x)].astype(np.float32)
def suja(r,x,rms,babble=None):
    if r.random()<.5:x=sala(r,x)
    if r.random()<.35:x=ss.sosfilt(ss.butter(2,[r.uniform(80,300),r.uniform(3400,7600)],'band',fs=16000,output='sos'),x).astype(np.float32)
    if r.random()<.65:
        z=babble if babble is not None and r.random()<.35 else cor(r,len(x));z=np.resize(z,len(x));x=x+z*(rms/10**(r.uniform(3,25)/20)/(np.sqrt((z**2).mean())+1e-9))
    else:x=x+r.standard_normal(len(x)).astype(np.float32)*10**(r.uniform(-75,-55)/20)
    return np.clip(x*10**(r.uniform(-24,3)/20),-1,1).astype(np.float32)
def tom(r,x):
    return x if r.random()<.4 else ss.resample_poly(x,int(r.integers(82,121)),100).astype(np.float32)
FL=[]
def outro(r):
    x,_=sf.read(FL[r.integers(len(FL))],dtype='float32');return x/max(np.abs(x).max(),1e-3)*.5
def cena(r,x,cmd):
    """áudio e fim do nome (None quando a ordem veio junta e o fim é estimado depois)"""
    g=lambda a,b:np.zeros(int(r.uniform(a,b)*16000),np.float32);q=srms(x);sc=lambda y:y*min(30,q/srms(y))*10**(r.uniform(-4,4)/20)
    pre=g(.3,1.2);p2=None
    if r.random()<.3:c=outro(r);a=r.integers(max(1,len(c)-20000));pre=np.concatenate([sc(c[a:a+20000]),g(.05,.6)])
    post=g(.5,.9)
    if not cmd and r.random()<.5:c=outro(r);a=r.integers(max(1,len(c)-12000));post=np.concatenate([g(0,.25),sc(c[a:a+9000]),g(.4,.5)])
    y=np.concatenate([pre,x,post]);b=outro(r) if r.random()<.35 else None
    return suja(r,y,q,b),len(pre)
def vetores(a,n):
    global FL
    FL=sorted(glob.glob('neg/train/*.wav'))
    O=pickle.load(open(f'tts/{a}.pkl','rb'));r=G(100+a);out=[];t=time.time()
    for i,((e,d,k,nome,c,v,sp),x) in enumerate(O):
        x=x.astype(np.float32)/32768
        if d=='treino':
            for _ in range(2 if k=='palavra' else 4 if e=='s' else 5):
                z=tom(r,x);y,i0=cena(r,z,k=='cmd');out.append((d,k,nome,e,v,len(c),i0,len(z),embed(S0,y).astype(np.float16)))
        else:
            r2=G(i*7+a)
            for m in(('limpo','longe','ruido')):
                z=np.concatenate([np.zeros(24000,np.float32),x,np.zeros(14000,np.float32)])*.7;q=srms(x)*.7
                if m=='longe':z=sala(r2,z)*.12
                z=z+r2.standard_normal(len(z)).astype(np.float32)*8e-4
                if m=='ruido':z=z+cor(r2,len(z))*q/10**.5
                out.append((d,k,nome,e,v,m,24000,len(x),embed(S0,z.astype(np.float32)).astype(np.float16)))
        if i%400==0:print(i,len(O),round(time.time()-t),flush=True)
    pickle.dump(out,open(f'vet{a}.pkl','wb'));print('fim',len(out))
if __name__=='__main__' and sys.argv[1]=='vetores':vetores(int(sys.argv[2]),4)
