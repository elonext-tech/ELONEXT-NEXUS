// ADM service adapter. Mount behind NEXUS verified account-owner authentication.
// No free-text system prompt, secret editing, executable download or direct provider calls.
import { DEFAULT_CONFIG, validateConfig, preview, getCatalogSummary } from './index.mjs';
export class AdminError extends Error {
 constructor(code,message){super(message);this.name='AdminError';this.code=code;}
}
const requireRevision=r=>{if(!Number.isSafeInteger(r)||r<0)throw new AdminError('invalid_revision','Revisão inválida');return r};
function safeRecord(record){
 if(!record||!Number.isSafeInteger(record.revision)||record.revision<0)throw new AdminError('invalid_store','Configuração persistida inválida');
 return {revision:record.revision,config:validateConfig(record.config)};
}
/*
 Required host dependencies:
 authorize(context) -> {owner:true, accountId:string, recent:boolean} derived from verified NEXUS session.
 readCurrent() -> {revision, config} | null.
 readRevision(revision) -> {revision, config} | null.
 commitAtomic({expectedRevision, nextRevision, config, actorId, operation, rollbackOf})
   -> true iff compare-and-swap AND revision history/audit were saved in a single atomic transaction.
 No client-supplied role or account id is accepted; no client-supplied raw prompt.
*/
export function createAdminController(deps){
 if(!deps||['authorize','readCurrent','readRevision','commitAtomic'].some(k=>typeof deps[k]!=='function'))throw new TypeError('Adaptadores obrigatórios');
 const auth=async(ctx,write)=>{
   const who=await deps.authorize(ctx);
   if(!who||who.owner!==true||typeof who.accountId!=='string'||!who.accountId)throw new AdminError('forbidden','Acesso restrito ao proprietário');
   if(write&&who.recent!==true)throw new AdminError('reauth_required','Confirme novamente sua identidade');
   return who;
 };
 const read=async()=>{const v=await deps.readCurrent();return v?safeRecord(v):{revision:0,config:DEFAULT_CONFIG}};
 const persist=async(who,expected,config,operation,rollbackOf=null)=>{
   requireRevision(expected);
   const current=await read();
   if(current.revision!==expected)throw new AdminError('conflict','Configuração mudou. Atualize a tela antes de continuar.');
   if(current.revision>=Number.MAX_SAFE_INTEGER-1)throw new AdminError('invalid_revision','Limite de revisões');
   const nextRevision=expected+1;
   if(!await deps.commitAtomic({expectedRevision:expected,nextRevision,config,actorId:who.accountId,operation,rollbackOf}))throw new AdminError('conflict','Configuração mudou. Atualize a tela.');
   return {revision:nextRevision,config};
 };
 return Object.freeze({
  async read(ctx){await auth(ctx,false);return {...await read(),catalog:getCatalogSummary()}},
  async preview(ctx,args){await auth(ctx,false);return preview(args)},
  async update(ctx,args){
   const who=await auth(ctx,true);
   if(!args||typeof args!=='object'||Object.keys(args).some(k=>!['expectedRevision','config'].includes(k)))throw new AdminError('invalid_request','Campos inválidos');
   let cfg;try{cfg=validateConfig(args.config)}catch{throw new AdminError('invalid_config','Apenas opções permitidas podem ser editadas')}
   return persist(who,args.expectedRevision,cfg,'publish');
  },
  async rollback(ctx,args){
   const who=await auth(ctx,true);
   if(!args||typeof args!=='object'||Object.keys(args).some(k=>!['expectedRevision','targetRevision'].includes(k)))throw new AdminError('invalid_request','Campos inválidos');
   requireRevision(args.expectedRevision);requireRevision(args.targetRevision);
   if(args.targetRevision>=args.expectedRevision)throw new AdminError('invalid_revision','Escolha uma revisão anterior');
   const old=await deps.readRevision(args.targetRevision);
   if(!old)throw new AdminError('not_found','Revisão não encontrada');
   return persist(who,args.expectedRevision,safeRecord(old).config,'rollback',args.targetRevision);
  }
 });
}
// Cache per central runtime, not per-user, bounded and replace-on-success.
// For strict instant revocation use ttlMs=0 and wire existing flag invalidation.
export function createPolicyReader(load,{ttlMs=30000,clock=Date.now}={}){
 if(typeof load!=='function'||!Number.isInteger(ttlMs)||ttlMs<0||ttlMs>60000)throw new TypeError('Cache inválido');
 let current=null,expires=0,pending=null,generation=0;
 return Object.freeze({
  async read(){
   if(current&&clock()<expires)return current;
   if(!pending){
    const token=generation;
    const work=(async()=>{
      try{
       const v=await load(),record=v?safeRecord(v):{revision:0,config:DEFAULT_CONFIG};
       if(token!==generation)return {revision:0,config:{...DEFAULT_CONFIG,enabled:false}};
       current=record;expires=clock()+ttlMs;return record;
      }catch{
       // On failure use existing baseline/VOICE, not an unvalidated or possibly revoked config.
       if(token===generation){current=null;expires=0;}
       return {revision:0,config:{...DEFAULT_CONFIG,enabled:false}};
      }
    })();
    pending=work;
    work.finally(()=>{if(pending===work)pending=null;});
   }
   return pending;
  },
  invalidate(){generation++;current=null;expires=0;pending=null;}
 });
}
