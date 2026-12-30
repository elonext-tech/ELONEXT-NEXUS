import type { Config, Plan } from './index.d.ts';
export class AdminError extends Error { code:string;constructor(code:string,message:string); }
export interface RecordVersion {revision:number;config:Readonly<Config>}
export interface AdminIdentity {owner:boolean;accountId:string;recent:boolean}
export interface Commit {expectedRevision:number;nextRevision:number;config:Readonly<Config>;actorId:string;operation:'publish'|'rollback';rollbackOf:number|null}
export interface Dependencies<C> {authorize(ctx:C):Promise<AdminIdentity|null>;readCurrent():Promise<RecordVersion|null>;readRevision(revision:number):Promise<RecordVersion|null>;commitAtomic(request:Commit):Promise<boolean>}
export function createAdminController<C>(deps:Dependencies<C>):{
 read(ctx:C):Promise<RecordVersion&{catalog:unknown}>;
 preview(ctx:C,args:unknown):Promise<Plan&{sample:string;disclaimer:string}>;
 update(ctx:C,args:{expectedRevision:number;config:unknown}):Promise<RecordVersion>;
 rollback(ctx:C,args:{expectedRevision:number;targetRevision:number}):Promise<RecordVersion>;
};
export function createPolicyReader(load:()=>Promise<RecordVersion|null>,opts?:{ttlMs?:number;clock?:()=>number}):{read():Promise<RecordVersion>;invalidate():void};
