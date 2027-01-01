/** Light, local advisory quality checks, NOT object recognition/OCR or a new camera engine.
 * Sample a bounded 32x32 grid from RGBA; never return/store/upload pixels. */
export type VisionIssue='low_light'|'overexposed'|'low_contrast'|'blurry'|'small_image';
export interface VisionQuality { state:'assessed'|'not_assessed'; samples:number; issues:VisionIssue[]; mean:number; darkRatio:number; brightRatio:number; contrast:number }
const unknown=():VisionQuality=>({state:'not_assessed',samples:0,issues:[],mean:0,darkRatio:0,brightRatio:0,contrast:0});
export function inspectRgba(pixels:Uint8Array|Uint8ClampedArray,width:number,height:number):VisionQuality {
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>32_000_000||pixels.length!==width*height*4)return unknown();
  const sx=Math.min(width,32),sy=Math.min(height,32);
  let n=0,dark=0,bright=0,sum=0,squares=0;
  for(let y=0;y<sy;y++)for(let x=0;x<sx;x++){
    const i=(Math.floor((y+.5)*height/sy)*width+Math.floor((x+.5)*width/sx))*4;
    if(pixels[i+3]!<250)continue;
    const l=(54*pixels[i]!+183*pixels[i+1]!+19*pixels[i+2]!)/256;
    n++;sum+=l;squares+=l*l;if(l<32)dark++;if(l>245)bright++;
  }
  return sharpness(metrics(n,sum,squares,dark,bright,width,height),pixels,width,height);
}
/** blur_effect of scikit-image (BSD-3-Clause) with the variance of the Laplacian (Welford) of iZenrix/blur-check (MIT): see
 * THIRD_PARTY_NOTICES.md. The same rule and limits as CaptureQuality.java: no real edge, no verdict. */
function sharpness(q:VisionQuality,pixels:Uint8Array|Uint8ClampedArray,width:number,height:number):VisionQuality{
  const k=Math.min(1,384/Math.max(width,height)),w=Math.round(width*k),h=Math.round(height*k);
  if(q.state!=='assessed'||q.issues.some(i=>i!=='small_image')||w<64||h<64)return q;
  const g=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let l=0;
    for(let j=1;j<4;j+=2)for(let i=1;i<4;i+=2){
      const p=(Math.min(height-1,Math.floor((y+j/4)*height/h))*width+Math.min(width-1,Math.floor((x+i/4)*width/w)))*4;
      l+=pixels[p+3]!<250?NaN:(54*pixels[p]!+183*pixels[p+1]!+19*pixels[p+2]!)/1024;
    }
    g[y*w+x]=l;
  }
  let n=0,edges=0,mean=0,m2=0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const p=y*w+x,l=g[p-w]!+g[p-1]!-4*g[p]!+g[p+1]!+g[p+w]!,d=l-mean;
    if(Number.isNaN(l))continue;
    mean+=d/++n;m2+=d*(l-mean);
    if(Math.hypot(g[p+1]!-g[p-1]!,g[p+w]!-g[p-w]!)>=16)edges++;
  }
  if(n<(w-2)*(h-2)/2||edges<n*.002)return q;
  const left=Math.max(spread(g,w,h,1,w),spread(g,w,h,w,1));
  if(left>=.6||left>=.45&&m2/n<300)q.issues.push('blurry');
  return q;
}
/** The share of the edges along one axis that is still there after a mean of 11 along it. */
function spread(g:Float32Array,w:number,h:number,along:number,across:number):number{
  const soft=new Float32Array(g.length);
  for(let y=5;y<h-5;y++)for(let x=5;x<w-5;x++){const p=y*w+x;let t=0;for(let i=-5;i<=5;i++)t+=g[p+i*along]!;soft[p]=t/11;}
  const sobel=(v:Float32Array,p:number)=>Math.abs(v[p+along-across]!-v[p-along-across]!+2*(v[p+along]!-v[p-along]!)+v[p+along+across]!-v[p-along+across]!);
  let all=0,left=0;
  for(let y=6;y<h-6;y++)for(let x=6;x<w-6;x++){const p=y*w+x,a=sobel(g,p),b=sobel(soft,p);if(Number.isNaN(a+b))continue;all+=a;left+=Math.min(a,b);}
  return all?left/all:0;
}
/** Shared with the native reference implementation; thresholds are advisory and must be calibrated on devices. */
function metrics(n:number,sum:number,squares:number,dark:number,bright:number,w:number,h:number):VisionQuality{
  if(n<64)return unknown();
  const mean=sum/n,darkRatio=dark/n,brightRatio=bright/n,contrast=Math.sqrt(Math.max(0,squares/n-mean*mean)),issues:VisionIssue[]=[];
  if(mean<45&&darkRatio>=.65)issues.push('low_light');
  else if(mean>220&&brightRatio>=.65)issues.push('overexposed');
  else if(contrast<12)issues.push('low_contrast');
  if(Math.min(w,h)<160)issues.push('small_image');
  return {state:'assessed',samples:n,issues,mean,darkRatio,brightRatio,contrast};
}
/** Use after drawing the already-selected image on the existing canvas. No second decode,
 * no larger upload, no automatic recapture. Skip screenshots/intentional dark images as desired. */
export function inspectCanvas(source:HTMLCanvasElement):VisionQuality {
  if(!source.width||!source.height||source.width*source.height>32_000_000)return unknown();
  try{
    const c=document.createElement('canvas');c.width=c.height=32;
    const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)return unknown();
    // Use nearest-neighbor sampling rather than averaging out dark/bright regions.
    ctx.imageSmoothingEnabled=false;ctx.drawImage(source,0,0,32,32);
    const q=inspectRgba(ctx.getImageData(0,0,32,32).data,32,32);
    if(q.state==='assessed'){
      const issues:VisionIssue[]=q.issues.filter(i=>i!=='small_image');
      if(Math.min(source.width,source.height)<160)issues.push('small_image');
      q.issues=issues;
    }
    if(q.state==='assessed'&&!q.issues.length){
      // The 32x32 copy keeps no edge: sharpness needs its own, still bounded.
      const k=Math.min(1,384/Math.max(source.width,source.height));c.width=Math.round(source.width*k);c.height=Math.round(source.height*k);
      ctx.drawImage(source,0,0,c.width,c.height);sharpness(q,ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
    }
    c.width=c.height=0;return q;
  }catch{return unknown();}
}
export function captureHint(q:VisionQuality):string|undefined{
  if(q.state!=='assessed')return undefined;
  if(q.issues.includes('low_light'))return 'A imagem parece escura. Se precisar ler detalhes, tente mais luz.';
  if(q.issues.includes('overexposed'))return 'A imagem parece muito clara. Evite reflexos ou luz direta.';
  if(q.issues.includes('small_image'))return 'A imagem é pequena. Se precisar ler texto, aproxime ou faça um recorte.';
  if(q.issues.includes('low_contrast'))return 'Há pouco contraste. Se os detalhes não aparecerem, tente outro ângulo.';
  if(q.issues.includes('blurry'))return 'A imagem parece desfocada. Para ler os detalhes, segure o celular firme e tire outra foto.';
  return undefined;
}
