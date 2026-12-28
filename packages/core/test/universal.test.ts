import { describe, expect, test } from 'vitest';
import { detectIntent } from '../src/index.ts';
describe('comandos naturais pedidos pelo proprietário', () => {
  test.each<[string, string, object, boolean]>([
    ['IT, abre FF.', 'open_app', { app: 'free fire' }, false], ['it abre o ff', 'open_app', { app: 'free fire' }, false], ['Abre o Zap.', 'open_app', { app: 'whatsapp' }, false], ['IT, abre o zap', 'open_app', { app: 'whatsapp' }, false], ['abre o insta', 'open_app', { app: 'instagram' }, false],
    ['Liga para minha mãe.', 'call', { to: 'minha mãe' }, true], ['IT, liga pra minha mãe', 'call', { to: 'minha mãe' }, true],
    ['Manda mensagem para Polly dizendo que cheguei', 'send_message', { to: 'Polly', text: 'cheguei' }, true], ['Coloca uma música.', 'media', { action: 'play' }, false], ['toca uma música', 'media', { action: 'play' }, false],
    ['Continua trabalhando.', 'operation', { action: 'resume' }, false], ['O que você estava fazendo?', 'operation', { action: 'status' }, false], ['o que vc ta fazendo', 'operation', { action: 'status' }, false], ['Cancela.', 'operation', { action: 'cancel' }, false], ['cancela isso', 'operation', { action: 'cancel' }, false], ['Tenta novamente.', 'operation', { action: 'retry' }, false], ['IT, tenta de novo', 'operation', { action: 'retry' }, false],
  ])('%s', (q, name, args, confirm) => expect(detectIntent(q).command).toEqual({ name, args, confirm }));
  test.each([['Manda mensagem para Polly.', 'Polly'], ['Cria um compromisso amanhã.', 'compromisso'], ['Me lembra disso.', 'lembre'], ['Abre aquele aplicativo.', 'aplicativo'], ['liga para ela', 'Para quem'], ['manda uma mensagem para ele dizendo oi', 'Para quem']])('%s pede o que falta em vez de adivinhar', (q, has) => { const i = detectIntent(q, true); expect(i.command).toBeUndefined(); expect(i.type).toBe('clarify'); expect(i.ask).toContain(has); expect(i.ask!.length).toBeLessThan(90); });
  test.each(['o que é FF?', 'it é um filme de terror?', 'como cancelar uma assinatura', 'o que você faz?', 'por que o app cancela sozinho?'])('%s não vira comando', (q) => expect(detectIntent(q).command).toBeUndefined());
});
