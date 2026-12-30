/** ASR hints restricted to an exact application name, never the whole transcript.
 * Only the caller with a final pt-BR ASR result may use them. Raw speech stays intact. */
import { fold } from '../../text.ts';
const ASR_NAMES: Readonly<Record<string,string>> = Object.freeze({
  'efe efe':'free fire', 'efeefe':'free fire',
  'fri faire':'free fire', 'frifaire':'free fire',
  'uatsap':'whatsapp', 'uats app':'whatsapp', 'uatis api':'whatsapp',
  'iutube':'youtube', 'iu tube':'youtube', 'spotifai':'spotify',
});
export const voiceAppAlias = (name: string): string | undefined => {
  if(typeof name!=='string'||name.length>48)return undefined;
  const key=fold(name).trim().replace(/\s+/g,' ');
  return Object.hasOwn(ASR_NAMES,key) ? ASR_NAMES[key] : undefined;
};
export interface VoiceQuality {
  status:'limited_sample'|'normal'|'very_quiet'|'clipped';
  samples:number; rms:number; clippedRatio:number;
}
/** Only inspect at most 4096 PCM samples after the existing pcmOf validation.
 * Advisory, not VAD/ASR or an audio filter; never suppress or alter speech. */
export function inspectPcm16(pcm: Uint8Array): VoiceQuality {
  const n=Math.floor(pcm.byteLength/2);
  if(n<1600||pcm.byteLength%2!==0)return {status:'limited_sample',samples:0,rms:0,clippedRatio:0};
  const count=Math.min(n,4096), v=new DataView(pcm.buffer,pcm.byteOffset,pcm.byteLength);
  let sum=0,clipped=0;
  for(let i=0;i<count;i++){
    const s=v.getInt16(Math.floor(i*n/count)*2,true)/32768;
    sum+=s*s;if(Math.abs(s)>=0.98)clipped++;
  }
  const rms=Math.sqrt(sum/count), clippedRatio=clipped/count;
  return {status:clippedRatio>=0.05?'clipped':rms<0.008?'very_quiet':'normal',samples:count,rms,clippedRatio};
}
export const voiceHint = (q: VoiceQuality): string | undefined =>
  q.status==='clipped'?'O áudio parece saturado. Se a fala não foi entendida, afaste um pouco o microfone.':
  q.status==='very_quiet'?'O áudio está muito baixo. Se necessário, repita mais perto do microfone.':undefined;
