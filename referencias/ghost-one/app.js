"use strict";
(() => {
const E=id=>document.getElementById(id);
const data=window.GHOST_CATALOG;let renderer,device=innerWidth<700?"phone":"windows",id=1,start=performance.now(),playing=false,auto=false,spinning=false,orbit=0,tilt=0,spinStart=0,frameAt=0,manual=false;
const canvas=E("canvas"),stage=E("stage"),list=E("list");
const catalog=data.states;
for(const state of catalog){const b=document.createElement("button");b.className="item";b.dataset.id=state.id;const num=document.createElement("em");num.textContent=String(state.id).padStart(2,"0");b.append(num,document.createTextNode(state.name));b.addEventListener("click",()=>select(state.id,true));list.append(b)}
function select(n,play=true){id=(n+39)%40+1;const state=catalog[id-1];E("number").textContent=String(id).padStart(2,"0")+" / 40";E("name").textContent=state.name;E("movement").textContent=state.movement;E("trigger").textContent=state.trigger;for(const b of list.children){const yes=Number(b.dataset.id)===id;b.classList.toggle("active",yes);b.setAttribute("aria-pressed",String(yes))}start=performance.now();playing=play;render(0);}
function setDevice(mode){device=mode;E("left").classList.toggle("mobile",mode==="phone");E("win").setAttribute("aria-pressed",String(mode==="windows"));E("phone").setAttribute("aria-pressed",String(mode==="phone"));E("platform").textContent=mode==="phone"?"Prévia Android · celular":"Prévia Windows · desktop";resize();}
function resize(){let r=stage.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,1.5),w=Math.max(2,Math.round(r.width*dpr)),h=Math.max(2,Math.round(r.height*dpr));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;} render(playing?(performance.now()-start)/1000:0);}
function render(t){if(!renderer)return;const state=catalog[id-1],v={yaw:orbit*Math.PI/180,pitch:tilt*Math.PI/180,device,roamSpan:Math.max(.4,1.7*canvas.width/Math.min(canvas.width,canvas.height)-.95)};
 const f=GhostMotion.frame(renderer,state,t,v);if(device==="phone"){f.opts.half=2.0;}else{f.opts.half=1.8;}if(id===39)f.opts.half*=1+.25*Math.min(1,t/.3);
 renderer.render(f.pose,f.opts);
 E("caption").textContent=f.caption||((state.id===3||state.id===4)?"Repouso simulado · sem uso do microfone":"");
 E("sleep").classList.toggle("visible",Boolean(f.effect)&&!f.opts.hide);
 E("sleep").style.opacity=f.effect?String(.3+.7*Math.sin(Math.PI*f.t)**2):"0";
 E("angle").textContent=Math.round(orbit)+"° • "+Math.round(tilt)+"°";
 E("progress").style.width=100*Math.min(1,t/GhostMotion.dwell(id))+"%";
}
function tick(now){requestAnimationFrame(tick);if(manual||document.hidden||!renderer||now-frameAt<32)return;frameAt=now;let dirty=playing||spinning;if(spinning){let p=(now-spinStart)/2400;orbit=((p*360+180)%360)-180;E("yaw").value=Math.round(orbit);if(p>=1){spinning=false;orbit=0;E("yaw").value=0}}let t=(now-start)/1000;
 if(playing&&t>GhostMotion.dwell(id)){if(auto&&id<40){select(id+1,true);t=0;}else{resetAuto();playing=false;t=GhostMotion.lengths[id-1];}}
 if(dirty)render(t);
}
function resetAuto(){auto=false;E("play").textContent="Reproduzir os 40";}
E("play").onclick=()=>{if(auto){resetAuto();playing=false;return}auto=true;E("play").textContent="Pausar sequência";select(1,true)};
E("repeat").onclick=()=>{resetAuto();select(id,true)};
E("prev").onclick=()=>{resetAuto();select(id-1,true)};
E("next").onclick=()=>{resetAuto();select(id+1,true)};
E("spin").onclick=()=>{spinning=true;spinStart=performance.now();orbit=0;};
E("reset").onclick=()=>{spinning=false;orbit=tilt=0;E("yaw").value=0;E("pitch").value=0;render(playing?(performance.now()-start)/1000:0)};
E("yaw").oninput=e=>{spinning=false;orbit=Number(e.target.value);render(playing?(performance.now()-start)/1000:0)};
E("pitch").oninput=e=>{tilt=Number(e.target.value);render(playing?(performance.now()-start)/1000:0)};
E("win").onclick=()=>setDevice("windows");E("phone").onclick=()=>setDevice("phone");
let drag=null;stage.addEventListener("pointerdown",e=>{stage.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,orbit,tilt];spinning=false});stage.addEventListener("pointermove",e=>{if(!drag)return;orbit=((drag[2]+(e.clientX-drag[0])*.7+180)%360+360)%360-180;tilt=Math.max(-90,Math.min(90,drag[3]+(e.clientY-drag[1])*.5));E("yaw").value=Math.round(orbit);E("pitch").value=Math.round(tilt);render(playing?(performance.now()-start)/1000:0)});stage.addEventListener("pointerup",()=>drag=null);stage.addEventListener("pointercancel",()=>drag=null);
try{const bytes=Uint8Array.from(atob(window.GHOST_GLB),x=>x.charCodeAt(0)).buffer;renderer=new GhostRenderer(canvas,bytes);E("status").textContent="Modelo 3D original carregado · demonstração offline";window.GHOST_GLB=null;}catch(err){E("status").textContent="3D indisponível neste navegador. Use os vídeos de demonstração.";E("status").classList.add("error");E("fallback").src=window.GHOST_FALLBACK;E("fallback").classList.add("show");console.error(err)}
new ResizeObserver(resize).observe(stage);setDevice(device);select(1,!matchMedia("(prefers-reduced-motion: reduce)").matches);requestAnimationFrame(tick);
// Deterministic capture hook: preview only, no platform capabilities.
window.ghostPreview={setDevice,draw(n,t,y=0,p=0){manual=true;resetAuto();playing=false;spinning=false;orbit=y;tilt=p;if(id!==n)select(n,false);render(t);return !!renderer},ready:!!renderer,dwell:GhostMotion.dwell,renderer};
})();
