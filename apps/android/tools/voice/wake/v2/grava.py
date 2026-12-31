"""python grava.py cab1.pkl pal.pkl 0.15 0.05 names.bin gabarito.tsv embed.onnx — formato EWK3, lido por WakeHeads.java"""
import struct
from mede2 import *;from feat import session,logmel;import feat
p,mu,sd=pickle.load(open(sys.argv[1],'rb'));q,qm,qs,co=pickle.load(open(sys.argv[2],'rb'));th=json.load(open('th2.json'));th=[[max(s,.8),d] for s,d in zip(*th)]
p=[x.astype(np.float32) for x in p];p[-2]=p[-2][:,FICA];p[-1]=p[-1][FICA];q=[x.astype(np.float32) for x in q]
def net(f,p,m,s):
    f.write(struct.pack('>II',W,96)+m[:96].astype('>f4').tobytes()+s[:96].astype('>f4').tobytes()+struct.pack('>I',len(p)//2))
    for w,b in zip(p[::2],p[1::2]):f.write(struct.pack('>II',*w.shape)+w.astype('>f4').tobytes()+b.astype('>f4').tobytes())
with open(sys.argv[5],'wb') as f:
    f.write(struct.pack('>II',0x45574B33,len(NM)))
    for n,t in zip(NM,th):b=n.encode();f.write(struct.pack('>H',len(b))+b+struct.pack('>ff',*t))
    net(f,p,mu,sd);net(f,q,qm,qs);f.write(struct.pack('>ffI',float(sys.argv[3]),float(sys.argv[4]),len(co))+np.round(co*127).astype(np.int8).tobytes())
i=np.arange(32000);x=(.2*np.sin(i*(.05+i*2e-6))+.1*np.sin(i*(.31-i*3e-6))).astype(np.float32);x[24000:]=0
v=feat.embed(session(sys.argv[7]),x);m=logmel(x);w=v[10:20].reshape(1,-1).astype(np.float32);u=rede(q).fwd((w-qm)/qs)[0];u/=np.linalg.norm(u);z=rede(p).fwd((w-mu)/sd)[0]
with open(sys.argv[6],'w') as f:
    f.write('# Gabarito feito em Python por tools/voice/wake/grava.py\n')
    for n,r in(('mel50',m[50]),('mel197',m[197]),('som19',v[19]),('nomes',z),('palavra',u)):f.write(n+'\t'+' '.join('%.6g'%k for k in r)+'\n')
