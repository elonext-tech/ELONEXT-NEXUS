/* GHOST ONE local preview: narrow glTF 2.0 renderer for the verified, textureless original GLB.
   Supports its indexed triangle meshes, TRS nodes, linear animation channels, original PBR factors. */
"use strict";
(() => {
const I=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const mul=(a,b)=>{let o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[r+4]*b[c*4+1]+a[r+8]*b[c*4+2]+a[r+12]*b[c*4+3];return o};
const tr=(t,q,s)=>{let [x,y,z,w]=q,[a,b,c]=s,m=I();m[0]=(1-2*(y*y+z*z))*a;m[1]=2*(x*y+z*w)*a;m[2]=2*(x*z-y*w)*a;m[4]=2*(x*y-z*w)*b;m[5]=(1-2*(x*x+z*z))*b;m[6]=2*(y*z+x*w)*b;m[8]=2*(x*z+y*w)*c;m[9]=2*(y*z-x*w)*c;m[10]=(1-2*(x*x+y*y))*c;m[12]=t[0];m[13]=t[1];m[14]=t[2];return m};
const rot=(x,y,z)=>{let a=x/2,b=y/2,c=z/2;return [Math.sin(a)*Math.cos(b)*Math.cos(c)+Math.cos(a)*Math.sin(b)*Math.sin(c), Math.cos(a)*Math.sin(b)*Math.cos(c)-Math.sin(a)*Math.cos(b)*Math.sin(c),Math.cos(a)*Math.cos(b)*Math.sin(c)+Math.sin(a)*Math.sin(b)*Math.cos(c),Math.cos(a)*Math.cos(b)*Math.cos(c)-Math.sin(a)*Math.sin(b)*Math.sin(c)]};
const qmix=(a,b,t)=>{let dot=a.reduce((s,x,i)=>s+x*b[i],0);let r=a.map((x,i)=>x+(b[i]*(dot<0?-1:1)-x)*t);let l=Math.hypot(...r);return r.map(x=>x/l)};
const norm=m=>{ // inverse transpose for TRS (including scaled LED groups)
  let o=new Float32Array(9);for(let c=0;c<3;c++){let i=4*c,n=m[i]**2+m[i+1]**2+m[i+2]**2;for(let r=0;r<3;r++)o[c*3+r]=m[i+r]/Math.max(n,1e-12)}return o};
const VS=`#version 300 es
precision highp float;
in vec3 pos;in vec3 normal;uniform mat4 model,projection;uniform mat3 normalMatrix;
out vec3 P,N;
void main(){vec4 p=model*vec4(pos,1.);P=p.xyz;N=normalize(normalMatrix*normal);gl_Position=projection*p;}`;
const FS=`#version 300 es
precision highp float;
in vec3 P,N;out vec4 frag;uniform vec3 base,emit;uniform float metal,rough,coat,brightness;
float softbox(vec3 r,vec3 axis,vec3 right,vec3 up,float w,float h,float blur){float z=dot(r,axis);if(z<.05)return 0.;float x=abs(dot(r,right)/z);float y=abs(dot(r,up)/z);return (1.-smoothstep(w,w+blur,x))*(1.-smoothstep(h,h+blur,y));}
vec3 env(vec3 r,float blur){
 vec3 e=mix(vec3(.045,.052,.065),vec3(.28,.32,.38),smoothstep(-.65,.8,r.y)); 
 vec3 a=normalize(vec3(-.56,.67,.56)),b=normalize(vec3(.9,.2,.45)),c=normalize(vec3(.05,.8,-.6));
 e+=vec3(2.8,2.77,2.6)*softbox(r,a,normalize(cross(vec3(0,1,0),a)),normalize(cross(a,normalize(cross(vec3(0,1,0),a)))),.38,.52,blur);
 e+=vec3(1.8,2.,2.35)*softbox(r,b,normalize(cross(vec3(0,1,0),b)),normalize(cross(b,normalize(cross(vec3(0,1,0),b)))),.19,.78,blur);
 e+=vec3(1.4,1.55,1.9)*pow(max(dot(r,c),0.),12.);
 e+=vec3(.58,.48,.37)*pow(max(dot(r,normalize(vec3(.1,-.8,.7))),0.),18.);
 return e;
}
void main(){
 vec3 n=normalize(N),v=normalize(vec3(0,0,7)-P),r=reflect(-v,n);
 float nv=max(dot(n,v),0.);vec3 f0=mix(vec3(.04+coat*.055),base,metal);
 vec3 f=f0+(1.-f0)*pow(1.-nv,5.);
 float diffuse=.22+.45*max(dot(n,normalize(vec3(-.55,.76,.62))),0.)+.17*max(dot(n,normalize(vec3(.85,.15,.5))),0.);
 vec3 col=base*(1.-metal)*diffuse+env(r,.055+rough*.6)*f*(1.0-rough*.35)+emit*brightness;
 col=max(col,vec3(0));col=col/(1.+col*.62);col=pow(clamp(col,0.,1.),vec3(1./2.2));
 frag=vec4(col,1.);
}`;
class GhostRenderer{
 constructor(canvas,bytes){this.canvas=canvas;this.gl=canvas.getContext("webgl2",{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:true});if(!this.gl)throw Error("WebGL2 indisponível");
 const view=new DataView(bytes);if(view.getUint32(0,true)!==0x46546c67)throw Error("GLB inválido");
 const len=view.getUint32(12,true);this.g=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len)));this.bytes=bytes;this.bin=28+len;
 const g=this.g,gl=this.gl;const compile=(type,s)=>{let x=gl.createShader(type);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(x));return x};
 const prog=gl.createProgram();gl.attachShader(prog,compile(gl.VERTEX_SHADER,VS));gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);this.program=prog;
 this.u=Object.fromEntries(["model","projection","normalMatrix","base","emit","metal","rough","coat","brightness"].map(x=>[x,gl.getUniformLocation(prog,x)]));
 this.mesh=g.meshes.map(m=>m.primitives.map(p=>{const vao=gl.createVertexArray();gl.bindVertexArray(vao);
 for(const [a,name] of [["POSITION","pos"],["NORMAL","normal"]]){let b=gl.createBuffer(),loc=gl.getAttribLocation(prog,name);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,this.acc(p.attributes[a]),gl.STATIC_DRAW);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0)}
 let b=gl.createBuffer(),idx=this.acc(p.indices);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);
 return {vao,count:idx.length,type:idx instanceof Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,mat:g.materials[p.material]}}));
 gl.bindVertexArray(null);gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
 this.clips=Object.fromEntries(g.animations.map(a=>[a.name,a.channels.map(c=>{let s=a.samplers[c.sampler];return {node:c.target.node,path:c.target.path,t:this.acc(s.input),v:this.acc(s.output),stride:c.target.path==="rotation"?4:3}})]));
 this.names=Object.fromEntries(g.nodes.map((n,i)=>[n.name,i]));this.root=this.names.ELONEXT_Root;
 }
 acc(i){const a=this.g.accessors[i],b=this.g.bufferViews[a.bufferView],T={5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];return new T(this.bytes,this.bin+(b.byteOffset||0)+(a.byteOffset||0),a.count*({SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type]))}
 sample(clip,time){const g=this.g,channels=this.clips[clip]||this.clips.IDLE;let pose=g.nodes.map(n=>({translation:n.translation||[0,0,0],rotation:n.rotation||[0,0,0,1],scale:n.scale||[1,1,1]}));for(const c of channels){
 const last=c.t.length-1, t=Math.max(0,Math.min(time,c.t[last]));let lo=0,hi=last;while(hi-lo>1){let m=(lo+hi)>>1;if(c.t[m]<=t)lo=m;else hi=m}let u=hi===lo?0:(t-c.t[lo])/(c.t[hi]-c.t[lo]);let A=Array.from(c.v.subarray(lo*c.stride,(lo+1)*c.stride)),B=Array.from(c.v.subarray(hi*c.stride,(hi+1)*c.stride));pose[c.node][c.path]=c.path==="rotation"?qmix(A,B,u):A.map((x,i)=>x+(B[i]-x)*u)}
 return pose}
 duration(name){const c=this.clips[name]||this.clips.IDLE;return c[0].t[c[0].t.length-1]}
 render(pose,opt={}){const {gl,canvas,g,u}=this;gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);if(opt.hide)return;
 const size=Math.min(canvas.width,canvas.height),half=opt.half||1.87,w=half*canvas.width/size,h=half*canvas.height/size;
 const proj=new Float32Array([1/w,0,0,0,0,1/h,0,0,0,0,-.1,0,0,0,0,1]);gl.useProgram(this.program);gl.uniformMatrix4fv(u.projection,false,proj);gl.uniform1f(u.brightness,opt.brightness??1);
 let outer=tr([opt.x||0,opt.y||0,0],rot(opt.pitch||0,opt.yaw||0,opt.roll||0),[opt.scale||1,opt.scale||1,opt.scale||1]);
 const draw=(idx,parent)=>{const n=g.nodes[idx],p=pose[idx];if(Math.max(...p.scale)<.006)return;let m=mul(parent,tr(p.translation,p.rotation,p.scale));if(n.mesh!==undefined){gl.uniformMatrix4fv(u.model,false,m);gl.uniformMatrix3fv(u.normalMatrix,false,norm(m));for(const prim of this.mesh[n.mesh]){
 const mat=prim.mat,pr=mat.pbrMetallicRoughness||{}, strength=mat.extensions?.KHR_materials_emissive_strength?.emissiveStrength||1;
 gl.uniform3fv(u.base,(pr.baseColorFactor||[1,1,1,1]).slice(0,3));gl.uniform3fv(u.emit,(mat.emissiveFactor||[0,0,0]).map(x=>x*strength));gl.uniform1f(u.metal,pr.metallicFactor??1);gl.uniform1f(u.rough,pr.roughnessFactor??1);gl.uniform1f(u.coat,mat.extensions?.KHR_materials_clearcoat?.clearcoatFactor||0);gl.bindVertexArray(prim.vao);gl.drawElements(gl.TRIANGLES,prim.count,prim.type,0);
 }}for(const j of n.children||[])draw(j,m)};
 for(const idx of g.scenes[g.scene||0].nodes)draw(idx,outer);gl.bindVertexArray(null);
 }
}
window.GhostRenderer=GhostRenderer;window.GhostMath={I,mul,tr,rot,qmix};
})();
