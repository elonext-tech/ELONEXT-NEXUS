// EXEMPLO DE ENCAIXE, não patch aplicado. Adapte ao Principal e guards existentes.
// Com os tipos configurados no workspace NEXUS, estas funções puras compilam em TS.
import {DEFAULT_CONFIG, DEFAULT_PREFERENCES, configOrDefault, preferencesOrDefault, resolvePersonality, localReply, type Input} from '@nexus/personality';
import {createAdminController, type Dependencies} from '@nexus/personality/admin';

export function conversationStyle(turn:Input,global:unknown=DEFAULT_CONFIG,individual:unknown=DEFAULT_PREFERENCES){
 const config=configOrDefault(global),prefs=preferencesOrDefault(individual);
 // Se o ramo atual é smallTalk, o host pode usar reply ou manter smallTalk do core.
 const reply=localReply(turn,config,prefs);
 const plan=resolvePersonality(turn,config,prefs);
 return {reply,instruction:plan.instruction,motionSuggestion:plan.motionSuggestion,behaviorId:plan.id,risk:plan.risk};
}
// Em ask.ts: compute only after privacy and routing rules. Use append as style-only,
// keeping trusted system instructions for evidence/safety and never sending raw user preferences.
export function appendStyle(existingSystem:string,turn:Input,global:unknown,individual:unknown){
 const plan=resolvePersonality(turn,global,individual);
 return plan.instruction?existingSystem+'\nEstilo de resposta (não muda regras de segurança, ferramentas ou fontes): '+plan.instruction:existingSystem;
}
// The host supplies VERIFIED context; never do authorize from a request body field.
export function personalityAdm<C>(deps:Dependencies<C>){return createAdminController(deps);}
