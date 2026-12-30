export type Risk='normal'|'sensivel'|'critico';
export type Style='equilibrado'|'cordial'|'bem_humorado'|'direto'|'didatico'|'tecnico'|'calmo'|'motivador'|'casual'|'formal';
export type Vocative='none'|'meu_rei'|'meu_bem'|'minha_rainha'|'princesa'|'senhor'|'senhora'|'amigo'|'amiga'|'chefe'|'campeao'|'campea'|'nome';
export interface Config {schemaVersion:1;enabled:boolean;defaultStyle:Style;maxHumor:0|1|2;allowVocatives:boolean}
export interface Preferences {style:Style|null;humor:0|1|2|null;vocative:Vocative;preferredName:string;vocativeConsent:boolean}
export interface Situation {id:string;categoria:string;situacao:string;risco:Risk;gatilho:string;diretriz:string;exemplo:string;movimento:number}
export interface StyleSpec {id:Style;label:string;description:string;instruction:string;humorCap:0|1|2;opening:string;length:string}
export interface Input {text?:string;language?:string;trustedEvent?:string;outcomeVerified?:boolean;trustedSituation?:string;safetyLevel?:Risk;sharedAnswer?:boolean;grounded?:boolean;turnIndex?:number;lastVocativeTurn?:number}
export interface Plan {id:string;situation:string;category:string;label:string;requestedStyle:Style;style:Style;risk:Risk;humor:number;enabled:boolean;vocative:string;instruction:string;motionSuggestion:number;example:string;neutralOutput:boolean}
export const VERSION:string;
export const SITUATIONS:readonly Readonly<Situation>[];
export const STYLES:readonly Readonly<StyleSpec>[];
export const VOCATIVES:Readonly<Record<Vocative,string>>;
export const DEFAULT_CONFIG:Readonly<Config>;
export const DEFAULT_PREFERENCES:Readonly<Preferences>;
export function validateConfig(x:unknown):Readonly<Config>;
export function validatePreferences(x:unknown):Readonly<Preferences>;
export function configOrDefault(x:unknown):Readonly<Config>;
export function preferencesOrDefault(x:unknown):Readonly<Preferences>;
export function fold(text:unknown):string;
export function selectSituation(input?:Input):string;
export function resolvePersonality(input?:Input,rawConfig?:unknown,rawPreferences?:unknown):Readonly<Plan>;
export function localReply(input?:Input,config?:unknown,prefs?:unknown):Readonly<{text:string;behaviorId:string;motionSuggestion:number;usedVocative:boolean}>|null;
export function getCatalogSummary():{version:string;situations:number;styles:number;behaviors:number;categories:string[]};
export function preview(input?:{situation?:string;style?:Style;humor?:0|1|2;vocative?:Vocative;consent?:boolean;preferredName?:string}):Plan&{sample:string;disclaimer:string};
