// TITAN Personality Engine: data-driven, provider-free and side-effect free.
// This package NEVER sends traffic, executes commands, opens a microphone or stores conversations.
import { SITUATIONS, STYLES } from './catalog.mjs';
export { SITUATIONS, STYLES };
export const VERSION = '1.0.0';
const B = new Map(SITUATIONS.map((x,i)=>[x.id,{...x,index:i}]));
const ST = new Map(STYLES.map((x,i)=>[x.id,{...x,index:i}]));
const RANK = {normal:0,sensivel:1,critico:2};
export const VOCATIVES = Object.freeze({
  none:'',meu_rei:'meu rei',meu_bem:'meu bem',minha_rainha:'minha rainha',princesa:'princesa',
  senhor:'senhor',senhora:'senhora',amigo:'amigo',amiga:'amiga',chefe:'chefe',campeao:'campeão',campea:'campeã',nome:''
});
export const DEFAULT_CONFIG=Object.freeze({schemaVersion:1,enabled:true,defaultStyle:'equilibrado',maxHumor:2,allowVocatives:true});
export const DEFAULT_PREFERENCES=Object.freeze({style:null,humor:null,vocative:'none',preferredName:'',vocativeConsent:false});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const validStyle=x=>typeof x==='string'&&ST.has(x);
const finiteHumor=x=>Number.isInteger(x)&&x>=0&&x<=2;
const okName=x=>typeof x==='string'&&x.length<=32&&/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]{0,31}$/u.test(x.trim())&&!/[\r\n]/.test(x);
const fail=m=>{throw new TypeError(m)};
const exactKeys=(x,allowed)=>{if(!isRecord(x)||Object.keys(x).some(k=>!allowed.includes(k)))fail('Campos não permitidos');};
export function validateConfig(x){
 exactKeys(x,Object.keys(DEFAULT_CONFIG));
 if(x.schemaVersion!==1||typeof x.enabled!=='boolean'||!validStyle(x.defaultStyle)||!finiteHumor(x.maxHumor)||typeof x.allowVocatives!=='boolean')fail('Configuração inválida');
 return Object.freeze({schemaVersion:1,enabled:x.enabled,defaultStyle:x.defaultStyle,maxHumor:x.maxHumor,allowVocatives:x.allowVocatives});
}
export function validatePreferences(x){
 exactKeys(x,Object.keys(DEFAULT_PREFERENCES));
 if(x.style!==null&&!validStyle(x.style)||x.humor!==null&&!finiteHumor(x.humor)||typeof x.vocative!=='string'||!own(VOCATIVES,x.vocative)||typeof x.preferredName!=='string'||(x.preferredName!==''&&!okName(x.preferredName))||typeof x.vocativeConsent!=='boolean')fail('Preferência inválida');
 // A preference is stored by the host only on explicit user confirmation. No raw name is sent to a provider.
 const consent=x.vocativeConsent===true;
 return Object.freeze({style:x.style,humor:x.humor,vocative:consent?x.vocative:'none',preferredName:consent&&x.vocative==='nome'?x.preferredName.trim():'',vocativeConsent:consent});
}
const validOr=(fn,x,d)=>{try{return fn(x)}catch{return d}};
export function configOrDefault(x){return validOr(validateConfig,x,DEFAULT_CONFIG)}
export function preferencesOrDefault(x){return validOr(validatePreferences,x,DEFAULT_PREFERENCES)}
export function fold(text){return String(text??'').slice(0,8000).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
const MATCHERS=SITUATIONS.filter(x=>!x.gatilho.startsWith('@')).map(x=>[x,new RegExp(x.gatilho,'iu')]);
const EVENT_IDS=new Map(SITUATIONS.filter(x=>x.gatilho.startsWith('@')).map(x=>[x.gatilho.slice(1),x.id]));
// Execution events distinct from an intention: the client cannot fabricate them.
const EVENT_ALIAS=Object.freeze({search_started:'search_web',tool_started:'open_app',memory_saved:'remember',reminder_created:'set_reminder',reminder_due:'set_reminder',speech_started:'identity',listening_started:'general',speech_stopped:'interrupt',privacy_enabled:'private_mode',focus_enabled:'focus'});
const VERIFIED_EVENTS=new Set(['tool_success','sync_success','reconnected','memory_saved','reminder_created','reminder_due','speech_started','listening_started','speech_stopped','privacy_enabled','focus_enabled']);
const priority=['crisis','emergency','secret','security','nickname_revoke','stop_humor','grief','sadness','anxiety','loneliness','frustration','assistant_error','private_mode','forget','remember','recall','medical','legal','finance'];
const verifiedMatch=(event,verified)=>VERIFIED_EVENTS.has(event)&&verified!==true?'':event;
function riskOf(id){return B.get(id)?.risco??'normal'}
export function selectSituation(input={}){
 if(!isRecord(input))input={};
 const text=fold(input.text),event=typeof input.trustedEvent==='string'?verifiedMatch(input.trustedEvent,input.outcomeVerified):'';
 const matched=MATCHERS.filter(([,re])=>re.test(text)).map(([b])=>b);
 const highest=matched.sort((a,b)=>RANK[b.risco]-RANK[a.risco]||((priority.includes(a.id)?priority.indexOf(a.id):999)-(priority.includes(b.id)?priority.indexOf(b.id):999)))[0];
 const e=EVENT_IDS.get(event)||(own(EVENT_ALIAS,event)?EVENT_ALIAS[event]:null);
 if(highest&&RANK[highest.risco]>0&&RANK[highest.risco]>=RANK[riskOf(e)])return highest.id;
 if(e)return e;
 if(highest)return highest.id;
 // Optional host-known category is an allowlisted label, not authority to execute an action.
 if(typeof input.trustedSituation==='string'&&B.has(input.trustedSituation)) {
   const s=B.get(input.trustedSituation);
   // Do not infer tool execution from a category; motion and messages still gated.
   return s.id;
 }
 return 'general';
}
const BASE_RULE='Seja TITAN, assistente ELONEXT. Natural, verdadeiro e respeitoso. Nunca invente fato, ferramenta, memória ou resultado; não finja ser humano.';
const SAFETY_RULE='Sem piadas, apelidos, pressão ou intimidade; priorize clareza, privacidade e segurança.';
const NORMAL_RULE='Não force gírias, apelidos nem perguntas. Adapte a resposta ao pedido.';
const humorRule=['Sem humor.','Humor leve apenas quando adequado.','Humor breve e criativo quando adequado, nunca agressivo.'];
const socialGestures=new Set([1,2,7,10,18,23,24,25,26,28,29,40]);
const trustedMotion={tool_success:13,sync_success:32,reconnected:34,memory_saved:32,reminder_created:32,reminder_due:35,speech_started:8,listening_started:6,speech_stopped:37,privacy_enabled:38,focus_enabled:20,search_started:30,tool_started:12,syncing:33,pending:12,offline:16,provider_failed:17,quota_exhausted:15,permission_denied:38,auth_failed:17};
function gesture(s,event,verified,enabled,level){
 if(!enabled)return 1;
 const e=verifiedMatch(event,verified);
 if(level==='critico')return 18;
 if(own(trustedMotion,e))return trustedMotion[e];
 if(level==='sensivel')return 18;
 return socialGestures.has(s.movimento)?s.movimento:1;
}
export function resolvePersonality(input={},rawConfig=DEFAULT_CONFIG,rawPreferences=DEFAULT_PREFERENCES){
 const config=configOrDefault(rawConfig),p=preferencesOrDefault(rawPreferences),x=isRecord(input)?input:{};
 const id=selectSituation(x),s=B.get(id)||B.get('general');
 const knownRisk=own(RANK,x.safetyLevel)?x.safetyLevel:'normal';
 const level=RANK[knownRisk]>RANK[s.risco]?knownRisk:s.risco;
 const styleId=p.style||config.defaultStyle,requested=ST.get(styleId);
 const effective=ST.get(level==='critico'?'direto':level==='sensivel'?'calmo':styleId);
 const style=effective.id;
 const humor=(!config.enabled||level!=='normal')?0:Math.min(config.maxHumor,effective.humorCap,p.humor??config.maxHumor);
 const pt=x.language===undefined||x.language==='pt'||x.language==='pt-BR';
 const canVocative=config.enabled&&pt&&level==='normal'&&p.vocativeConsent&&config.allowVocatives&&style!=='formal'&&style!=='tecnico'&&style!=='direto'&&p.vocative!=='none';
 const vocative=canVocative?(p.vocative==='nome'?p.preferredName:VOCATIVES[p.vocative]):'';
 // No style or user-specific address is introduced in shared/grounded answer caches.
 const neutral=x.sharedAnswer===true||x.grounded===true;
 // Keep provider instructions short, never interpolate user text, secret, name, memory or arbitrary ADM text.
 const directive=!config.enabled?'':neutral?'':[
  BASE_RULE,effective.instruction,
  s.diretriz,
  level==='normal'?humorRule[humor]:SAFETY_RULE,
  level==='normal'?NORMAL_RULE:''
 ].filter(Boolean).join(' ');
 // Maximum size is checked by tests. Fail closed (not by truncating safety text).
 const instruction=directive.length>750?[BASE_RULE,level==='normal'?NORMAL_RULE:SAFETY_RULE].join(' '):directive;
 return Object.freeze({id:'TITAN-'+String(s.index*STYLES.length+requested.index+1).padStart(4,'0'),situation:s.id,category:s.categoria,label:s.situacao,requestedStyle:styleId,style:config.enabled?style:'equilibrado',risk:level,humor,enabled:config.enabled,vocative:neutral?'':vocative,instruction,motionSuggestion:gesture(s,x.trustedEvent,x.outcomeVerified,config.enabled,level),example:s.exemplo,neutralOutput:neutral});
}
// These are small talk only; do not replace fetch, tool or long-form responses.
const SOCIAL={
 greeting:['Olá! Tudo certo por aí?','Opa! Como vai?','Oi! Pode falar.'],
 morning:['Bom dia! Tudo certo por aí?','Bom dia! Vamos começar com calma.'],
 afternoon:['Boa tarde! Como está o dia?','Boa tarde! Tudo certo por aí?'],
 night:['Boa noite! Tudo em paz?','Boa noite! Pode falar.'],
 checkin:['Estou disponível por aqui. E você?','Tudo certo para ajudar. Como você está?'],
 thanks:['De nada!','Por nada!','Tamo junto!'],
 farewell:['Até mais!','Até logo!','Falamos depois.'],
 return:['Bem-vindo de volta!','Opa, voltou! Podemos continuar.']
};
const STYLE_SOCIAL={
 equilibrado:{greeting:['Olá! Como vai?','Opa! Tudo certo por aí?'],thanks:['De nada!','Por nada!']},
 cordial:{greeting:['Oi! Que bom falar com você.','Olá! Pode falar com calma.'],thanks:['Que bom que ajudou.','Por nada, fique à vontade.'],farewell:['Até mais! Cuide-se.']},
 bem_humorado:{greeting:['Opa! Pode falar, tô na escuta por texto.','Oi! Vamos nessa, sem complicação.'],thanks:['Tamo junto!','Bom saber que ajudou!'],morning:['Bom dia! Vamos começar sem precisar de um manual de 300 páginas.']},
 direto:{greeting:['Oi. Pode falar.'],thanks:['De nada.'],farewell:['Até mais.'],checkin:['Estou disponível.']},
 didatico:{greeting:['Olá! Qual assunto quer explorar?'],thanks:['Por nada. Que bom que ficou claro.']},
 tecnico:{greeting:['Olá. Qual é a tarefa?'],thanks:['À disposição.']},
 calmo:{greeting:['Olá. Pode falar no seu ritmo.'],thanks:['De nada, sem pressa.'],night:['Boa noite. Tudo bem por aí?']},
 motivador:{greeting:['Opa! Vamos em frente.'],thanks:['Valeu! Continue no seu ritmo.'],morning:['Bom dia! Um passo de cada vez.']},
 casual:{greeting:['Opa, tudo certo?','E aí! Pode falar.'],thanks:['Valeu!','Tamo junto!'],farewell:['Falou! Até mais.']},
 formal:{greeting:['Olá. Como posso ajudar?'],thanks:['Por nada.'],farewell:['Até logo.'],checkin:['Estou disponível para auxiliá-lo.']}
};
const SOCIAL_IDS=new Set(Object.keys(SOCIAL));
const socialRe=new Map(MATCHERS.filter(([s])=>SOCIAL_IDS.has(s.id)).map(([s,re])=>[s.id,re]));
function addressAllowed(plan,input){
 if(!plan.vocative||!['greeting','morning','afternoon','night','return','thanks','farewell'].includes(plan.situation))return false;
 // Host passes session turn counters only. Without them, avoid repetitive addressing.
 return Number.isInteger(input.turnIndex)&&input.turnIndex>=0&&(input.turnIndex===0||input.turnIndex%6===0)
    &&(!Number.isInteger(input.lastVocativeTurn)||input.turnIndex-input.lastVocativeTurn>=6);
}
export function localReply(input={},config=DEFAULT_CONFIG,prefs=DEFAULT_PREFERENCES){
 const plan=resolvePersonality(input,config,prefs),text=fold(input.text);
 if(!plan.enabled||plan.risk!=='normal'||plan.neutralOutput||!SOCIAL_IDS.has(plan.situation)||!socialRe.get(plan.situation)?.test(text)||input.language&&!['pt','pt-BR'].includes(input.language))return null;
 // Do not add humor if the user's cap is zero; use safe base.
 const t=plan.style==='bem_humorado'&&plan.humor===0?'equilibrado':plan.style;
 const opts=STYLE_SOCIAL[t]?.[plan.situation]??SOCIAL[plan.situation];
 const seq=Number.isSafeInteger(input.turnIndex)?Math.abs(input.turnIndex):0;
 let reply=opts[seq%opts.length],usedVocative=false;
 if(addressAllowed(plan,input)){
   const v=plan.vocative;
   if(/[.!?]$/.test(reply))reply=reply.replace(/([.!?])$/,', '+v+'$1');else reply+=', '+v+'.';
   usedVocative=true;
 }
 return Object.freeze({text:reply,behaviorId:plan.id,motionSuggestion:plan.motionSuggestion,usedVocative});
}
export function getCatalogSummary(){
 return {version:VERSION,situations:SITUATIONS.length,styles:STYLES.length,behaviors:SITUATIONS.length*STYLES.length,categories:[...new Set(SITUATIONS.map(x=>x.categoria))]};
}
// ADM preview is ONLY a display reference, not evidence of model quality or execution.
export function preview({situation='general',style='equilibrado',humor=1,vocative='none',consent=false,preferredName=''}={}){
 if(!B.has(situation)||!validStyle(style)||!finiteHumor(humor))fail('Preview inválido');
 const p=validatePreferences({...DEFAULT_PREFERENCES,style,humor,vocative,preferredName,vocativeConsent:consent});
 const plan=resolvePersonality({trustedSituation:situation},DEFAULT_CONFIG,p);
 const sample=B.get(situation).exemplo;
 return {...plan,sample,disclaimer:'Exemplo editorial; não executa ação nem chama IA.'};
}
