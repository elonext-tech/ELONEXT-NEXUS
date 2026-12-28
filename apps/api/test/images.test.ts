import { afterEach, expect, test } from 'vitest';
import { Nexus, empty } from './harness.ts';
import { imageSubject } from '../src/research.ts';
let n: Nexus; afterEach(() => n?.stop());
const file = (index: number, title: string, license: string, artist = '<a href="//x">Ana Prado</a>') => ({ index, title: 'File:' + title, imageinfo: [{ mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:' + title.replace(/ /g, '_'), extmetadata: { LicenseShortName: { value: license }, Artist: { value: artist } } }] });
test('só pedido de imagem vira busca de imagem', () => {
  for (const [q, s] of [['mostra imagens de capivara', 'capivara'], ['foto da torre Eiffel', 'torre eiffel'], ['quero ver fotos de gatos', 'gatos']] as const) expect(imageSubject(q)).toBe(s);
  for (const q of ['como tirar foto de gato', 'o que é imagem de satélite', 'quem inventou a foto']) expect(imageSubject(q), q).toBeNull();
});
test('imagens trazem autor e licença; licença restrita fica fora; a segunda vez não pesquisa', async () => {
  n = await Nexus.start(); n.net = (u) => u.hostname === 'commons.wikimedia.org' ? { json: { query: { pages: [file(2, 'Capivara 2.jpg', 'CC BY-NC 2.0'), file(1, 'Capivara 1.jpg', 'CC BY-SA 4.0'), file(3, 'Capivara 3.jpg', 'Public domain')] } } } : empty; const { token } = await n.device();
  const a = (await n.ask(token, 'mostra imagens de capivara')).json; expect(a.kind).toBe('answer'); expect(a.citations.map((c: any) => [c.title, c.license, c.author])).toEqual([['Capivara 1.jpg', 'CC BY-SA 4.0', 'Ana Prado'], ['Capivara 3.jpg', 'Public domain', 'Ana Prado']]); expect(a.citations[0].url).toBe('https://commons.wikimedia.org/wiki/File:Capivara_1.jpg');
  n.calls = []; const b = (await n.ask(token, 'mostra imagens de capivara')).json; expect(b.route).toMatch(/cache/); expect(n.calls).toEqual([]);
  n.net = () => empty; const c = (await n.ask(token, 'o que é capivara?')).json; expect(JSON.stringify(c.citations)).not.toContain('commons');   // imagem não vira explicação
});
test('sem imagem liberada, diz que não encontrou', async () => { n = await Nexus.start(); n.net = () => ({ json: { query: { pages: [file(1, 'X.jpg', 'Fair use')] } } }); const { token } = await n.device(); expect((await n.ask(token, 'imagens de capivara')).json.kind).toBe('unavailable'); });
