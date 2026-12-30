import { expect, test } from 'vitest';
import { desk } from '../src/desk.ts';
const said = (q: string) => { const c = desk(q); return c && [c.name, Object.values(c.args)[0]]; };
test('pastas conhecidas, e só elas', () => {
  expect(said('Abre a pasta Downloads')).toEqual(['open_folder', 'downloads']); expect(said('abrir meus documentos')).toEqual(['open_folder', 'documents']); expect(said('abra a pasta de músicas, por favor')).toEqual(['open_folder', 'music']); expect(said('mostra a área de trabalho')).toEqual(['open_folder', 'desktop']);
  for (const q of ['abre a pasta C:\\Windows', 'abre a pasta secreta', 'abre as fotos', 'abre a calculadora', 'abre o site documentos.com']) expect(desk(q), q).toBeNull();
});
test('janelas: esquerda, direita, lado a lado, maximizar, minimizar, outro monitor e desfazer', () => {
  for (const [q, to] of [['coloca a janela na esquerda', 'left'], ['janela para a direita', 'right'], ['põe a janela no lado direito', 'right'], ['deixa as duas janelas lado a lado', 'pair'], ['divide a tela', 'pair'], ['maximiza a janela', 'full'], ['minimize essa janela.', 'min'], ['passa a janela para o outro monitor', 'next'], ['desfaz as janelas', 'undo']] as const) expect(said(q), q).toEqual(['window', to]);
  for (const q of ['fecha a janela', 'fecha todas as janelas', 'o que é uma janela na programação', 'como coloco a janela na esquerda?', 'esquerda']) expect(desk(q), q).toBeNull();
});
test('silencioso liga e desliga', () => {
  for (const q of ['modo silencioso', 'ativa o modo silencioso', 'desliga o som', 'Tire o som do computador']) expect(said(q), q).toEqual(['mute', true]);
  for (const q of ['desativa o modo silencioso', 'liga o som', 'volta o som', 'tira do silencioso', 'sai do modo silencioso']) expect(said(q), q).toEqual(['mute', false]);
  for (const q of ['o som do mar', 'liga o alarme', 'toca um som']) expect(desk(q), q).toBeNull();
});
