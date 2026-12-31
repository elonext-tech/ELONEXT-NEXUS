"""python tts.py PARTE DE N"""
import os,sys,random,numpy as np,time,pickle,scipy.signal as ss,onnxruntime as ort
from math import gcd
sys.path[:0]=['.',os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from listas import *;import lists as V;from ph import ph
D='modelos/';K=D+'kokoro-int8-multi-lang-v1_0/'
def so():
    o=ort.SessionOptions();o.intra_op_num_threads=1;o.inter_op_num_threads=1;return o
def r16(x,sr): g=gcd(sr,16000);return ss.resample_poly(x,16000//g,sr//g).astype(np.float32)
def trim(x,db=-38):
    f=len(x)//160;e=np.sqrt((x[:f*160].reshape(f,160)**2).mean(1)+1e-12);on=np.nonzero(20*np.log10(e/e.max())>db)[0];return x[max(0,on[0]-2)*160:(on[-1]+3)*160]
T={}
for l in open(K+'tokens.txt',encoding='utf8'):
    l=l.rstrip('\n');i=l.rfind(' ');T[l[:i]]=int(l[i+1:])
IPA={"Elonext":V.PT['elonext'],"Nexus":V.PT['nexus'],"Jarvis":V.PT['jarvis'],"Assistente":V.PT['assistente'],"IT":V.PT['it'],"Titan":["titˈɐ̃","tˈaɪtɐ̃"],"Max":["mˈaks","mˈakis"],"Thor":["tˈoɾ","tˈoh"]}
TX={"Elonext":["Elonext","Elo Next","Elonéxti"],"Jarvis":["Jarvis","Járvis","Djárvis"],"IT":["ai ti","Ai Ti","I tê"],"Nexus":["Nexus","Néxus"],"Titan":["Titan","Titã"]}
kt=[v for v in range(54) if v not in V.KT+V.KA];st=[0,2,4,6,7,9]
R=random.Random(9);J=[]     # motor,divisão,tipo,nome,ordem,voz,velocidade
sp=lambda:R.uniform(.82,1.3)
for w in palavras(1100):
    if w in PRONTOS: continue
    for v in R.sample(st,4): J.append(('s','treino','palavra',w,'',v,sp()))
    for v in R.sample(kt,2): J.append(('k','treino','palavra',w,'',v,sp()))
for n in PRONTOS:
    for v in st:
        for _ in range(4): J.append(('s','treino','so',n,'',v,sp()))
        for _ in range(5): J.append(('s','treino','cmd',n,R.choice(CMD),v,sp()))
    for v in R.sample(kt,25): J.append(('k','treino','so',n,'',v,sp()))
    for v in R.sample(kt,15): J.append(('k','treino','cmd',n,R.choice(CMD),v,sp()))
    for e,vs,q in(('s',[1],2),('k',V.KA,1)):
        for v in vs:
            for _ in range(q): J+=[(e,'ajuste','so',n,'',v,sp()),(e,'ajuste','cmd',n,R.choice(CMD),v,sp())]
    for e,vs,q in(('s',V.ST[:3],2),('k',V.KT,1),('p',["faber","jeff","cadu"],2)):
        for v in vs:
            for _ in range(q): J+=[(e,'teste','so',n,'',v,sp()),(e,'teste','cmd',n,R.choice(CMD),v,sp())]
for n in TESTE:
    for e,vs in(('s',[3,8,5,1]),('k',V.KT[:4]),('p',["faber","jeff","cadu"])):
        for v in vs:
            for s in(.95,1.,1.05,1.1,.9): J.append((e,'livre','so',n,'',v,s))
            for _ in range(3): J.append((e,'livre','cmd',n,R.choice(CMD),v,1.))
R.shuffle(J)
if __name__=='__main__':
    a,b=int(sys.argv[1]),int(sys.argv[2]);J=J[a::b];lim=float(sys.argv[3]) if len(sys.argv)>3 else 1e9
    import sherpa_onnx as o;m='m/assets/modelos/supertonic-3-compacto.d/'
    s=o.OfflineTts(o.OfflineTtsConfig(model=o.OfflineTtsModelConfig(supertonic=o.OfflineTtsSupertonicModelConfig(duration_predictor=m+'duration_predictor.int8.onnx',text_encoder=m+'text_encoder.int8.onnx',vector_estimator=m+'vector_estimator.int8.onnx',vocoder=m+'vocoder.int8.onnx',tts_json=m+'tts.json',unicode_indexer=m+'unicode_indexer.bin',voice_style=m+'voice.bin'),num_threads=1)))
    k=ort.InferenceSession(K+'model.int8.onnx',so());vs=np.fromfile(K+'voices.bin',np.float32).reshape(54,-1,1,256);pv={}
    from piper import PiperVoice,SynthesisConfig
    C={};t0=time.time();O=[];tm={}
    def fala(e,n,c,v,sp):
        q=R.random;r=random.Random(repr((n,c,v,sp)))
        if e=='s':
            g=o.GenerationConfig();g.sid=v;g.speed=sp;g.num_steps=4;g.extra={'lang':'pt'};x=s.generate(r.choice(TX.get(n,[n]))+(', '+c if c else r.choice('.!')),g);return r16(np.array(x.samples,np.float32),x.sample_rate)
        if e=='k':
            for z in(n,c):
                if z and z not in C:C[z]=ph([z])[0]
            i=r.choice(IPA.get(n,[C[n]]))+(r.choice([', ',' ',', '])+C[c] if c else '.');d=[T[z] for z in i if z in T]
            return r16(k.run(None,dict(zip([z.name for z in k.get_inputs()],[np.array([[0]+d+[0]],np.int64),vs[v][len(d)],np.array([sp],np.float32)])))[0].ravel(),24000)
        if v not in pv:pv[v]=PiperVoice.load(D+f'pt_BR-{v}-medium.onnx')
        x=np.concatenate([z.audio_float_array for z in pv[v].synthesize(r.choice(TX.get(n,[n]))+(', '+c if c else '.'),SynthesisConfig(length_scale=1/sp))]);return r16(x.astype(np.float32),pv[v].config.sample_rate)
    for i,j in enumerate(J):
        t=time.time()
        try:x=trim(fala(j[0],*j[3:]));O.append((j,(x/np.abs(x).max()*.7*32767).astype(np.int16)))
        except Exception as x:print('falhou',j,repr(x)[:200],flush=True)
        q=tm.setdefault(j[0],[0,0]);q[0]+=time.time()-t;q[1]+=1
        if i%100==0:print(i,len(J),round(time.time()-t0),{z:round(p/y,3) for z,(p,y) in tm.items()},flush=True)
        if time.time()-t0>lim:break
    pickle.dump(O,open(f'tts/{a}.pkl','wb'));print('fim',len(O),flush=True)
