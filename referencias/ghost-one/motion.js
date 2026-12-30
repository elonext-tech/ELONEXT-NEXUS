"use strict";
(() => {
const PI=Math.PI,rad=x=>x*PI/180,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ease=x=>x*x*(3-2*x),bump=x=>Math.sin(PI*clamp(x,0,1))**2;
const lengths=[3.2,1.2,5,6,1.3,2.4,2.4,2.4,.85,1.25,2.2,2.2,1.05,2.55,2,2,1.35,2,4.5,1.6,.24,1.1,.7,.7,.65,1.1,.8,1,2.4,1.2,.75,.65,1.6,.9,.85,2.5,1.5,.3,.3,.8];
const dwell=id=>Math.max(lengths[id-1]+.6,1.8);
function frame(renderer,state,elapsed,view){
 const id=state.id,d=lengths[id-1],t=clamp(elapsed/d,0,1),s=bump(t),w=Math.sin(2*PI*t),osc=n=>Math.sin(n*2*PI*t)*s;
 let clip=state.base_clip==="HIDE"?"IDLE":state.base_clip,ct=elapsed,pose,opts={yaw:view.yaw,pitch:view.pitch,roll:0,x:0,y:0,scale:1,brightness:1,hide:false},effect="",caption="";
 if(id===37){clip=t<.42?"SPEAKING":"LISTENING";ct=t<.42?elapsed:elapsed-.42*d;caption=t<.42?"Falando (simulação)":"Interrompido → escuta (simulação)"}
 if([3,4,15,16,18,29,38,40].includes(id))ct=0;
 if([5,13,28,31,32,34,39].includes(id))ct=elapsed/d*renderer.duration(clip);
 pose=renderer.sample(clip,Math.min(Math.max(ct,0),renderer.duration(clip)));
 // Preserve source facial animation; layer a rigid body gesture around its canonical pivot.
 const root=pose[renderer.root];
 if(![1,6,7,8,12].includes(id)){root.translation=[0,0,0];root.rotation=[0,0,0,1]}
 const adjust=(name,f)=>{let idx=renderer.names[name];if(idx!==undefined)pose[idx].scale=pose[idx].scale.map((x,i)=>x*(Array.isArray(f)?f[i]:f))};
 const eyes=f=>["Smile_L","Smile_R"].forEach(n=>adjust(n,f));
 switch(id){
 case 1:opts.y=.025*Math.sin(elapsed*2*PI/3.2);break;
 case 2:opts.pitch=rad(-9*s);opts.yaw+=rad(15*s);opts.roll=rad(-6*s);break;
 case 3:opts.pitch=rad(9*s);opts.roll=rad(5*s);opts.y=-.06*s;effect="sleep";break;
 case 4:opts.pitch=rad(12);opts.roll=rad(7);opts.y=-.1;effect="sleep-deep";opts.brightness=.64;break;
 case 5:opts.y=.34*s;opts.yaw+=2*PI*ease(t);opts.pitch=rad(-12*Math.sin(2*PI*t));break;
 case 6:opts.pitch=rad(-3*s);caption="Nível de escuta simulado";break;
 case 7:opts.pitch=rad(9*s);opts.yaw+=rad(8*s);break;
 case 8:caption="Nível de fala TITAN simulado";break;
 case 9:opts.roll=rad(-10*s);opts.yaw+=rad(12*s);break;
 case 10:opts.roll=rad(12*s);opts.pitch=rad(-6*s);break;
 case 11:opts.pitch=rad(-4*s);caption="Aguardando autorização · exemplo";break;
 case 12:caption="Atividade simulada, sem percentual fictício";break;
 case 13:opts.y=.29*s;opts.pitch=rad(-8*s);break;
 case 14:opts.roll=rad(10*osc(3));opts.y=.08*Math.abs(osc(3));break;
 case 15:opts.brightness=.4;caption="Economia · repouso estático";break;
 case 16:opts.brightness=.7;opts.pitch=rad(4);caption="Offline · exemplo";break;
 case 17:opts.yaw+=rad(10*osc(2));opts.roll=rad(-5*s);break;
 case 18:opts.brightness=.75;caption="Sem escuta nem fala";break;
 case 19:if(view.device==="windows"){opts.x=view.roamSpan*Math.sin(2*PI*ease(t));opts.y=.12*Math.sin(4*PI*t);opts.yaw+=2*PI*ease(t);opts.scale=.78+.17*Math.cos(2*PI*t);caption="Trajeto dentro da prévia Windows"}else{caption="Reservado ao Windows · celular permanece fixo"}break;
 case 20:opts.hide=t>.13&&t<.94;opts.scale=1-.04*s;caption=opts.hide?"Foco · assistente oculto":"Foco · retorno";break;
 case 21:eyes([1,Math.max(.06,1-.94*s),1]);break;
 case 22:opts.pitch=rad(-15*s);opts.roll=rad(12*osc(1));opts.scale=1+.035*s;break;
 case 23:opts.pitch=rad(12*osc(2));break;
 case 24:opts.yaw+=rad(12*osc(2));break;
 case 25:opts.y=-.12*s;opts.pitch=rad(-10*s);opts.scale=1+.035*s;eyes([1,1+.2*s,1]);break;
 case 26:opts.y=.13*Math.abs(osc(3));opts.roll=rad(8*osc(3));break;
 case 27:opts.pitch=rad(13*s);opts.roll=rad(-7*s);opts.y=-.08*s;break;
 case 28:opts.y=.18*s;opts.pitch=rad(-12*s);break;
 case 29:opts.pitch=rad(9);opts.brightness=.8;break;
 case 30:opts.yaw+=rad(18*osc(1));opts.roll=rad(5*osc(1));break;
 case 31:opts.y=.2*s;opts.brightness=1+.4*s;break;
 case 32:opts.brightness=1+.6*s;opts.pitch=rad(5*s);break;
 case 33:opts.yaw+=2*PI*ease(t);break;
 case 34:opts.brightness=.45+.55*ease(t);opts.y=.23*s;break;
 case 35:opts.roll=rad(11*osc(2));break;
 case 36:caption="Timer demonstrativo · "+Math.max(0,Math.ceil(3*(1-t)))+" s";break;
 case 37:opts.pitch=rad(t>.42?-5*bump((t-.42)/.58):0);break;
 case 38:opts.brightness=1-.65*ease(t);["Silent_L","Silent_R"].forEach(n=>adjust(n,[1,1-.8*ease(t),1]));caption="Microfone desligado · demonstração";break;
 case 39:opts.scale=1-.04*ease(t);caption="Cápsula reduzida (sem deformar o modelo)";break;
 case 40:opts.pitch=rad(15*s);opts.y=-.08*s;break;
 }
 return {pose,opts,effect,caption,t,d};
}
window.GhostMotion={frame,dwell,lengths};
})();
