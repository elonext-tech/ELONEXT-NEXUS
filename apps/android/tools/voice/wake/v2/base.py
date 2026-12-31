import struct,numpy as np,sys,glob,os,soundfile as sf
sys.path.insert(0,os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from feat import embed,session
A=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../../app/src/main/assets/wake/')
class Bin:
    def __init__(s,path):
        b=open(path,'rb').read();s.p=0
        def I(): v=struct.unpack('>i',b[s.p:s.p+4])[0];s.p+=4;return v
        def F(n): v=np.frombuffer(b,'>f4',n,s.p).astype(np.float32);s.p+=4*n;return v
        I();s.names=[];s.th=[]
        for _ in range(I()):
            n=struct.unpack('>H',b[s.p:s.p+2])[0];s.p+=2;s.names.append(b[s.p:s.p+n].decode());s.p+=n;s.th.append(F(1)[0]);s.p+=1
        def net():
            q,z=I(),I();m,sc=F(z),F(z);L=[]
            for _ in range(I()): r,c=I(),I();L.append((F(r*c).reshape(r,c),F(c)))
            return q,z,m,sc,L
        s.ready=net();s.word=net();s.margin=float(F(1)[0]);n=I();o=s.word[4][-1][1].size;s.others=np.frombuffer(b,'i1',n*o,s.p).reshape(n,o)/127.;s.th=np.array(s.th)
S0=session(A+'embed.onnx');SIL=embed(S0,np.zeros(1280,np.float32))
unit=lambda v:v/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-9)
def run(net,V):
    q,z,m,sc,L=net;V=np.concatenate([np.repeat(SIL,q-1,0),V]);X=np.lib.stride_tricks.sliding_window_view((V-m)/sc,(q,z))[:,0].reshape(-1,q*z).astype(np.float32)
    for i,(w,b) in enumerate(L):
        X=X@w+b
        if i<len(L)-1:X=np.maximum(X,0)
    return X
def ready(b,V):
    q=1/(1+np.exp(-run(b.ready,V)));r=q.copy();r[1:]=(q[1:]+q[:-1])/2;return r
def ev(q,t,gap=15):
    m=0;l=-99
    for i in np.nonzero(q>=t)[0]:
        if i-l>gap:m+=1;l=i
    return m
def e_wav(w):
    x,_=sf.read(w,dtype='float32');x=x/max(np.abs(x).max(),1e-3)*.5;return embed(S0,np.concatenate([x,np.zeros(8000,np.float32)])),len(x)/16000
