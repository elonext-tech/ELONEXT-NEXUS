/** Adds narrowly-scoped app aliases AFTER the existing intent parser has decided that
 * this is an open_app request. No new tool, shell, permissions or action execution. */
import { detectIntent, type Intent } from '../../intent.ts';
import { fold } from '../../text.ts';
import { voiceAppAlias } from '../voice/index.ts';
const APP_ALIASES: Readonly<Record<string,string>> = Object.freeze({
  'zap zap':'whatsapp', 'whats app':'whatsapp', 'wats app':'whatsapp',
  'freefire':'free fire', 'you tube':'youtube', 'yt music':'youtube music',
  'youtube music':'youtube music', 'insta gram':'instagram',
});
const keyOf=(s:string):string=>fold(s).trim().replace(/\s+/g,' ');
export interface Origin { input:'typed'|'asr'; final?:boolean; language?:string }
/** Original intent and confirmation retained; returns same object when nothing changes. */
export function refineAppIntent(intent: Intent, origin: Origin = {input:'typed'}, installed?: readonly InstalledApp[]): Intent {
  const c=intent.command, app=c?.args.app;
  if(intent.type!=='command'||c?.name!=='open_app'||typeof app!=='string'||app.length>48)return intent;
  if(origin.input==='asr' && origin.final!==true)return intent;
  if(installed && exactInstalledApp(app,installed).state!=='not_found')return intent;
  const key=keyOf(app);
  const alias=Object.hasOwn(APP_ALIASES,key)?APP_ALIASES[key]:undefined;
  const corrected=alias??(origin.input==='asr' && origin.final===true && /^pt(?:-BR)?$/i.test(origin.language??'')?voiceAppAlias(app):undefined);
  if(!corrected||corrected===app)return intent;
  return {...intent,command:{...c,args:{...c.args,app:corrected}}};
}
export interface InstalledApp { id:string; label:string }
export type AppMatch={state:'unique';id:string}|{state:'ambiguous'|'not_found'};
/** Optional helper ONLY if the current platform resolver does not already handle ambiguity.
 * IDs come from a trusted local catalog, never an IA or remote configuration. Exact matching;
 * no fuzzy guessing or fallthrough to launching a guessed package. Existing native checks remain. */
export function exactInstalledApp(request:string, installed:readonly InstalledApp[]):AppMatch {
  if(typeof request!=='string'||request.length>128||!request.trim()||installed.length>2048)return {state:'not_found'};
  const key=keyOf(request), ids=new Set<string>();
  for(const a of installed){
    if(typeof a?.label==='string'&&typeof a?.id==='string'&&a.id.length>0&&a.id.length<=512&&a.label.length<=128&&keyOf(a.label)===key)ids.add(a.id);
    if(ids.size>1)return {state:'ambiguous'};
  }
  return ids.size===1?{state:'unique',id:[...ids][0]!}:{state:'not_found'};
}

/** Central ASR has a real final pt result and can correct the transcription returned to old
 * clients without adding a field to /v1/transcribe. Only an explicit short open-app command
 * with a known phonetic target changes. Conversational text and other tool arguments stay verbatim. */
export function refineFinalTranscript(text:string):string {
  if(text.length>80||! /^(?:(?:it|elonext),? +)?(?:abre|abra|abrir|inicia|inicie) +/i.test(text.trim()))return text;
  const original=detectIntent(text), corrected=refineAppIntent(original,{input:'asr',final:true,language:'pt-BR'});
  if(original===corrected||corrected.command?.name!=='open_app')return text;
  return 'abre '+String(corrected.command.args.app);
}
